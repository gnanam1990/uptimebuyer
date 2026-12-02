// T-023 / NFR-11 — the SERV graph adapter (Graph Sharding). A graph is called like a model: one documented
// `POST /v1/responses` on the allowlisted SERV origin with the graph's gr_ id as the model and the run input in
// `instructions`. When an agent step asks for a product tool the run pauses; the adapter resumes it with
// `previous_response_id` and `function_call_output` items. Responses below come from an injected fetch: they prove the
// request/response mapping against the documented contract, not a real graph run.
import { describe, expect, it, vi } from 'vitest';
import { REASONING_TOOLS, SERV_RESPONSES_URL, ServGraphReasoningAdapter, type ReasonerRequest } from '../src/index.js';
import { canary } from './helpers.js';

const GRAPH = 'gr_38a7b2ffa1078569';
const request = (transcript: ReasonerRequest['transcript'] = []): ReasonerRequest =>
  ({
    system: 'system prompt',
    systemDigest: `reasoning-prompt.v1:sha256:${'1'.repeat(64)}`,
    packet: {} as never,
    packetText: '{"inputDigest":"d","packet":{"x":1}}',
    inputDigest: `reasoning-input.v1:sha256:${'2'.repeat(64)}`,
    transcript,
    tools: REASONING_TOOLS,
    maxOutputTokens: 1000,
    timeoutMs: 5_000,
  }) as ReasonerRequest;

const final = (text: string, id = 'resp_1') => ({
  id,
  object: 'response',
  model: GRAPH,
  status: 'completed',
  output: [{ type: 'message', role: 'assistant', content: [{ type: 'output_text', text }] }],
  output_text: text,
  usage: { input_tokens: 40, output_tokens: 9 },
});
const paused = (id = 'resp_1') => ({
  id,
  object: 'response',
  model: GRAPH,
  status: 'completed',
  output: [{ type: 'function_call', call_id: 'call_7', name: 'search_evidence', arguments: '{"query":"fan"}' }],
  usage: { input_tokens: 30, output_tokens: 4 },
});
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const env = (key: string, graph: string | null = GRAPH) => ({
  SERV_API_KEY: key,
  ...(graph === null ? {} : { SERV_GRAPH_DIAGNOSIS_ID: graph }),
});

describe('T-023 SERV graph adapter capability and egress boundary', () => {
  it('is UNSUPPORTED without a key or without a valid gr_ id, and then performs no network call', async () => {
    const fetchSpy = vi.fn();
    const noKey = ServGraphReasoningAdapter.fromEnv({ SERV_GRAPH_DIAGNOSIS_ID: GRAPH }, { fetch: fetchSpy as never });
    expect(noKey.assess()).toEqual({ kind: 'UNSUPPORTED', reasonCode: 'SERV_API_KEY_ABSENT' });
    for (const bad of [null, 'gpt-5.4-mini', 'gr_', 'gr_abc/../x', 'https://evil.example/gr_38a7b2ffa1078569'])
      expect(ServGraphReasoningAdapter.fromEnv(env(canary('k'), bad), { fetch: fetchSpy as never }).assess()).toEqual({
        kind: 'UNSUPPORTED',
        reasonCode: 'SERV_GRAPH_NOT_CONFIGURED',
      });
    await expect(noKey.complete(request())).rejects.toMatchObject({ details: { reasonCode: 'ADAPTER_UNSUPPORTED' } });
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('starts a run with one /v1/responses request: graph id as the model, the packet in instructions', async () => {
    const key = canary('serv');
    const fetchSpy = vi.fn(async () => json(200, final('{"ok":true}')));
    const adapter = ServGraphReasoningAdapter.fromEnv(
      { ...env(key), SERV_BASE_URL: 'https://evil.example' },
      { fetch: fetchSpy as never },
    );
    const turn = await adapter.complete(request());
    expect(SERV_RESPONSES_URL).toBe('https://inference-api.openserv.ai/v1/responses');
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const [url, init] = fetchSpy.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(SERV_RESPONSES_URL);
    expect((init.headers as Record<string, string>).authorization).toBe(`Bearer ${key}`);
    expect(init.redirect).toBe('error');
    const body = JSON.parse(init.body as string);
    // The graph is the system prompt: no system message, no stream, no caller-supplied schema.
    expect(Object.keys(body).sort()).toEqual(['instructions', 'max_output_tokens', 'model', 'tools']);
    expect(body.max_output_tokens).toBe(1000);
    expect(body.model).toBe(GRAPH);
    expect(body.instructions).toBe(request().packetText);
    // Only the read tools are offered: a graph that could "submit" would let one agent step bypass its code steps.
    expect(body.tools.map((t: { type: string; name: string }) => [t.type, t.name])).toEqual([
      ['function', 'search_evidence'],
      ['function', 'get_asset_snapshot'],
    ]);
    expect(REASONING_TOOLS.map((t) => t.name)).toContain('submit_candidate_schema');
    expect(turn).toEqual({
      kind: 'FINAL',
      content: '{"ok":true}',
      model: { adapter: 'SERV_REASONING', modelId: GRAPH, modelVersion: null, responseId: 'resp_1' },
      usage: { promptTokens: 40, completionTokens: 9 },
    });
  });

  it('a paused run returns the tool calls and is resumed with previous_response_id and the tool outputs', async () => {
    const fetchSpy = vi
      .fn()
      .mockResolvedValueOnce(json(200, paused('resp_a')))
      .mockResolvedValueOnce(json(200, final('{"done":1}', 'resp_b')));
    const adapter = ServGraphReasoningAdapter.fromEnv(env(canary('k')), { fetch: fetchSpy as never });
    const first = await adapter.complete(request());
    expect(first).toMatchObject({
      kind: 'TOOL_CALLS',
      calls: [{ id: 'call_7', name: 'search_evidence', arguments: '{"query":"fan"}' }],
    });
    const second = await adapter.complete(
      request([
        { role: 'assistant', toolCalls: [{ id: 'call_7', name: 'search_evidence', arguments: '{"query":"fan"}' }] },
        { role: 'tool', toolCallId: 'call_7', content: '{"results":[]}' },
      ]),
    );
    const body = JSON.parse((fetchSpy.mock.calls[1] as unknown as [string, RequestInit])[1].body as string);
    expect(body.previous_response_id).toBe('resp_a');
    expect(body.input).toEqual([{ type: 'function_call_output', call_id: 'call_7', output: '{"results":[]}' }]);
    expect(body.instructions).toBeUndefined();
    expect(second).toMatchObject({ kind: 'FINAL', content: '{"done":1}' });
  });

  it('refuses to resume a run it did not pause (no guessed response id)', async () => {
    const fetchSpy = vi.fn();
    const adapter = ServGraphReasoningAdapter.fromEnv(env(canary('k')), { fetch: fetchSpy as never });
    await expect(
      adapter.complete(
        request([
          { role: 'assistant', toolCalls: [{ id: 'c', name: 'search_evidence', arguments: '{}' }] },
          { role: 'tool', toolCallId: 'c', content: '{}' },
        ]),
      ),
    ).rejects.toMatchObject({ details: { reasonCode: 'SERV_GRAPH_RUN_STATE_LOST' } });
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('maps graph errors without echoing the key or the response body', async () => {
    const key = canary('serv');
    const cases: [number, string][] = [
      [401, 'SERV_AUTH_FAILED'],
      [402, 'SERV_CREDITS_EXHAUSTED'],
      [404, 'SERV_GRAPH_NOT_FOUND'],
      [409, 'SERV_GRAPH_NEEDS_REGENERATING'],
      [400, 'SERV_BAD_REQUEST'],
      [502, 'SERV_GRAPH_RUN_FAILED'],
      [500, 'SERV_UPSTREAM_ERROR'],
    ];
    for (const [status, reasonCode] of cases) {
      const adapter = ServGraphReasoningAdapter.fromEnv(env(key), {
        fetch: (async () => json(status, { error: { message: `secret ${key}` } })) as never,
      });
      const err = await adapter.complete(request()).catch((e: unknown) => e);
      expect(err).toMatchObject({ details: { reasonCode } });
      expect(JSON.stringify(err) + String((err as Error).message)).not.toContain(key);
    }
  });

  it('rejects an unfinished, empty or malformed response', async () => {
    const run = (body: unknown) =>
      ServGraphReasoningAdapter.fromEnv(env(canary('k')), { fetch: (async () => json(200, body)) as never })
        .complete(request())
        .catch((e: unknown) => e);
    expect(await run({ ...final('x'), status: 'failed' })).toMatchObject({ details: { reasonCode: 'SERV_GRAPH_RUN_FAILED' } });
    expect(await run({ ...final(''), output: [], output_text: '' })).toMatchObject({ details: { reasonCode: 'MODEL_OUTPUT_EMPTY' } });
    expect(await run({ nope: true })).toMatchObject({ details: { reasonCode: 'SERV_RESPONSE_INVALID' } });
    // A recognized item type that is malformed is rejected, not read with missing fields.
    expect(await run({ ...final('x'), output: [{ type: 'function_call', call_id: 'call_1' }] })).toMatchObject({
      details: { reasonCode: 'SERV_RESPONSE_INVALID' },
    });
    expect(await run({ ...final('x'), output: [{ type: 'message' }] })).toMatchObject({
      details: { reasonCode: 'SERV_RESPONSE_INVALID' },
    });
    // An unknown item type next to a valid message is tolerated.
    expect(
      await run({ ...final('ok'), output: [{ type: 'reasoning', id: 'r1' }, ...final('ok').output] }),
    ).toMatchObject({ kind: 'FINAL', content: 'ok' });
  });
});
