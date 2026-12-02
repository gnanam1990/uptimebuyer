// OpenServ SERV graph adapter (Graph Sharding). A graph is a system prompt that SERV has split into typed steps
// (agent, decision, script); it is called like a model: `POST /v1/responses` on https://inference-api.openserv.ai with
// the graph's gr_ id as `model` and the run input in `instructions` (user messages are ignored, streaming is refused).
// When an agent step asks for one of the caller's tools the run pauses and answers with `function_call` items; the
// caller resumes it with `previous_response_id` and `function_call_output` items. This adapter sends exactly those
// requests to the fixed origin and nothing else. The graph's answer is a MODEL PROPOSAL like any other: the product
// re-validates it against the proposal schema and re-opens every citation (run.ts); nothing here grants authority.
import { DomainError, type AdapterCapabilityAssessment } from '@uptimebuyer/contracts';
import { z } from 'zod';
import { REASONING_LIMITS } from '../limits.js';
import type { ReasonerPort, ReasonerRequest, ReasonerTurn } from './port.js';
import { SERV_ORIGIN, readBounded } from './serv-adapter.js';

export const SERV_RESPONSES_URL = `${SERV_ORIGIN}/v1/responses`;
/** A graph id as the console shows it. Anything else (a model name, a URL, a path) is not a graph. */
export const GRAPH_ID_PATTERN = /^gr_[A-Za-z0-9]{6,64}$/;

/** The one product tool a graph is never offered (see requestBody). */
export const GRAPH_WITHHELD_TOOL = 'submit_candidate_schema';

type FetchLike = (url: string, init: RequestInit) => Promise<Response>;

const failure = (reasonCode: string, message = 'The reasoning graph request failed.') =>
  new DomainError('DEPENDENCY_FAILED', message, { reasonCode });

const ResponseSchema = z.object({
  id: z.string().min(1).max(200),
  model: z.string().max(200).optional(),
  status: z.string().max(40),
  output: z
    .array(
      z.union([
        z.object({
          type: z.literal('function_call'),
          call_id: z.string().min(1).max(200),
          name: z.string().min(1).max(100),
          arguments: z.string().max(200_000),
        }),
        z.object({
          type: z.literal('message'),
          content: z.array(z.object({ type: z.string().max(40), text: z.string().optional() }).loose()).max(16),
        }),
        // Unknown item types pass through; a malformed function_call or message is rejected, never half-read.
        z
          .object({ type: z.string().max(40) })
          .loose()
          .refine((o) => o.type !== 'function_call' && o.type !== 'message'),
      ]),
    )
    .max(64),
  output_text: z.string().nullable().optional(),
  usage: z.object({ input_tokens: z.int().min(0).optional(), output_tokens: z.int().min(0).optional() }).optional(),
});

export interface ServGraphAdapterOptions {
  fetch?: FetchLike;
}

export class ServGraphReasoningAdapter implements ReasonerPort {
  readonly adapter = 'SERV_REASONING' as const;
  readonly #key: string | null;
  readonly #graphId: string | null;
  readonly #fetch: FetchLike;
  /** Paused runs by input digest: the response id a resume must name. Never guessed, dropped once the run finishes. */
  readonly #paused = new Map<string, string>();

  private constructor(key: string | null, graphId: string | null, fetchImpl: FetchLike) {
    this.#key = key;
    this.#graphId = graphId;
    this.#fetch = fetchImpl;
  }

  /**
   * `SERV_API_KEY` (alias `OPENSERV_API_KEY`) and `SERV_GRAPH_DIAGNOSIS_ID`, the gr_ id of the diagnosis graph in the
   * account's console. Any base-URL variable is ignored.
   */
  static fromEnv(env: Readonly<Record<string, string | undefined>> = process.env, opts: ServGraphAdapterOptions = {}) {
    const key = (env.SERV_API_KEY ?? env.OPENSERV_API_KEY ?? '').trim() || null;
    const graphId = (env.SERV_GRAPH_DIAGNOSIS_ID ?? '').trim();
    const fetchImpl: FetchLike = opts.fetch ?? ((url, init) => globalThis.fetch(url, init));
    return new ServGraphReasoningAdapter(key, GRAPH_ID_PATTERN.test(graphId) ? graphId : null, fetchImpl);
  }

  get graphId(): string | null {
    return this.#graphId;
  }

  assess(): AdapterCapabilityAssessment {
    const unsupported = (reasonCode: string) => ({ kind: 'UNSUPPORTED', reasonCode }) as AdapterCapabilityAssessment;
    if (!this.#key) return unsupported('SERV_API_KEY_ABSENT');
    if (!this.#graphId) return unsupported('SERV_GRAPH_NOT_CONFIGURED');
    return { kind: 'ELIGIBLE' };
  }

  /** The exact JSON body sent to SERV (exposed for contract tests). */
  requestBody(req: ReasonerRequest): Record<string, unknown> {
    // The graph's own final answer is the proposal (assembled by its script steps). The submit tool is withheld: offered
    // to a graph, an agent step in the middle of the run "submits" a proposal of its own, around the code steps that
    // verify citations and echo the binding (seen live: journey j-2026-12-02-serv-graph, rejected BINDING_MISMATCH).
    const tools = req.tools.filter((t) => t.name !== GRAPH_WITHHELD_TOOL).map((t) => ({
      type: 'function',
      name: t.name,
      description: t.description,
      parameters: t.parameters,
    }));
    // The product's output bound travels with every request (NFR-04). SERV accepts it; whether a graph run enforces
    // it per step is not documented, so the run budget in run.ts stays the control that is relied on.
    const bound = { max_output_tokens: req.maxOutputTokens };
    if (req.transcript.length === 0)
      return { model: this.#graphId, instructions: req.packetText, tools, ...bound };
    const previous = this.#paused.get(req.inputDigest);
    if (!previous)
      throw failure('SERV_GRAPH_RUN_STATE_LOST', 'The paused graph run to resume is not known to this adapter.');
    // Only the tool results after the last assistant turn answer the pause the graph is waiting on.
    const lastAssistant = req.transcript.map((t) => t.role).lastIndexOf('assistant');
    const input = req.transcript
      .slice(lastAssistant + 1)
      .flatMap((t) => (t.role === 'tool' ? [{ type: 'function_call_output', call_id: t.toolCallId, output: t.content }] : []));
    return { model: this.#graphId, previous_response_id: previous, input, tools, ...bound };
  }

  async complete(req: ReasonerRequest): Promise<ReasonerTurn> {
    if (this.assess().kind !== 'ELIGIBLE')
      throw new DomainError('POLICY_HOLD', 'The reasoning graph adapter is not configured.', {
        reasonCode: 'ADAPTER_UNSUPPORTED',
      });
    const body = this.requestBody(req);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(new Error('timeout')), req.timeoutMs);
    let res: Response;
    let raw: string;
    try {
      res = await this.#fetch(SERV_RESPONSES_URL, {
        method: 'POST',
        headers: {
          authorization: `Bearer ${this.#key}`,
          'content-type': 'application/json',
          accept: 'application/json',
        },
        body: JSON.stringify(body),
        redirect: 'error',
        signal: controller.signal,
      });
      raw = await readBounded(res, REASONING_LIMITS.maxResponseBytes, controller);
    } catch (e) {
      if (e instanceof DomainError) throw e;
      if (controller.signal.aborted) throw failure('MODEL_TIMEOUT', 'The reasoning graph did not answer in time.');
      throw failure('SERV_NETWORK_ERROR');
    } finally {
      clearTimeout(timer);
    }
    if (!res.ok) {
      const byStatus: Record<number, string> = {
        401: 'SERV_AUTH_FAILED',
        403: 'SERV_AUTH_FAILED',
        402: 'SERV_CREDITS_EXHAUSTED',
        404: 'SERV_GRAPH_NOT_FOUND',
        409: 'SERV_GRAPH_NEEDS_REGENERATING',
        429: 'SERV_RATE_LIMITED',
        502: 'SERV_GRAPH_RUN_FAILED',
      };
      throw failure(byStatus[res.status] ?? (res.status >= 500 ? 'SERV_UPSTREAM_ERROR' : 'SERV_BAD_REQUEST'));
    }
    let parsed: z.output<typeof ResponseSchema>;
    try {
      parsed = ResponseSchema.parse(JSON.parse(raw));
    } catch {
      throw failure('SERV_RESPONSE_INVALID');
    }
    if (parsed.status !== 'completed') throw failure('SERV_GRAPH_RUN_FAILED');
    const model = {
      adapter: 'SERV_REASONING' as const,
      modelId: this.#graphId!,
      modelVersion: null,
      responseId: parsed.id,
    };
    const usage = {
      promptTokens: parsed.usage?.input_tokens ?? null,
      completionTokens: parsed.usage?.output_tokens ?? null,
    };
    const calls = parsed.output.flatMap((o) =>
      o.type === 'function_call' && 'call_id' in o
        ? [{ id: o.call_id as string, name: o.name as string, arguments: o.arguments as string }]
        : [],
    );
    if (calls.length > 0) {
      this.#paused.set(req.inputDigest, parsed.id);
      return { kind: 'TOOL_CALLS', calls, model, usage };
    }
    this.#paused.delete(req.inputDigest);
    const text =
      parsed.output_text ??
      parsed.output
        .flatMap((o) => (o.type === 'message' && 'content' in o ? (o.content as { type: string; text?: string }[]) : []))
        .map((c) => (c.type === 'output_text' ? (c.text ?? '') : ''))
        .join('');
    if (text.length === 0) throw failure('MODEL_OUTPUT_EMPTY');
    return { kind: 'FINAL', content: text, model, usage };
  }
}
