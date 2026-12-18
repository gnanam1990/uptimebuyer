// The "Ask the cold room" answer: replay mode (the default, no key, no network) returns the code-built screen; live mode
// makes one bounded, streaming OpenAI-compatible chat completion (Thesys by default) and keeps the model's program only
// when it validates against these facts. Anything else falls back to the code-built screen, labelled with the reason.
// Raw model text never leaves this module: the caller only ever sees a validated program.
import { createHash } from 'node:crypto';
import type { AskFacts } from './facts.js';
import {
  MAX_PROGRAM_CHARS,
  classifyIntent,
  extractProgram,
  modelInput,
  replayProgram,
  systemPrompt,
  validateProgram,
  type Intent,
} from './program.js';

export const DEFAULT_MODEL_BASE_URL = 'https://api.thesys.dev/v1';

export interface ReplayConfig {
  mode: 'replay';
}
export interface LiveConfig {
  mode: 'live';
  baseUrl: string;
  model: string;
  apiKey: string;
  timeoutMs: number;
  fetch: typeof fetch;
}
export type AskConfig = ReplayConfig | LiveConfig;

export type FallbackReason = 'REPLAY_MODE' | 'MODEL_PROGRAM_INVALID' | 'PROVIDER_UNAVAILABLE';

export interface AskAnswer {
  mode: 'live' | 'replay';
  reason: FallbackReason | null;
  intent: Intent;
  program: string;
  facts: AskFacts;
  factsDigest: string;
}

const MAX_STREAM_CHARS = MAX_PROGRAM_CHARS * 2;
/** Raw bytes kept between newlines; a provider that never sends one is cut off here, not at the timeout. */
const MAX_BUFFER_CHARS = MAX_STREAM_CHARS * 2;
/** Output-token bound on the provider side, so an injected "write a long answer" cannot run up cost. */
const MAX_OUTPUT_TOKENS = 1500;

export class ProviderError extends Error {
  override name = 'ProviderError';
}

const DONE = Symbol('done');

function deltaOf(line: string): string | typeof DONE | null {
  if (!line.startsWith('data:')) return null;
  const payload = line.slice(5).trim();
  if (payload === '[DONE]') return DONE;
  if (!payload) return null;
  try {
    const json = JSON.parse(payload) as { choices?: { delta?: { content?: unknown } }[] };
    const content = json.choices?.[0]?.delta?.content;
    return typeof content === 'string' ? content : null;
  } catch {
    throw new ProviderError('provider sent a malformed stream event');
  }
}

/** One streamed completion, bounded in time and size; the upstream stream is cancelled on any early exit. */
export async function completeOnce(c: LiveConfig, system: string, user: string, signal?: AbortSignal): Promise<string> {
  const timeout = AbortSignal.timeout(c.timeoutMs);
  const endpoint = new URL(c.baseUrl);
  endpoint.pathname = `${endpoint.pathname.replace(/\/$/, '')}/chat/completions`;
  const res = await c.fetch(endpoint.toString(), {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${c.apiKey}` },
    body: JSON.stringify({
      model: c.model,
      stream: true,
      max_tokens: MAX_OUTPUT_TOKENS,
      temperature: 0,
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: user },
      ],
    }),
    redirect: 'error',
    signal: signal ? AbortSignal.any([timeout, signal]) : timeout,
  });
  if (!res.ok || !res.body) {
    await res.body?.cancel().catch(() => undefined);
    throw new ProviderError(`provider status ${res.status}`);
  }
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let text = '';
  let finished = false;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      buffer += decoder.decode(value, { stream: !done });
      const lines = buffer.split('\n');
      buffer = done ? '' : (lines.pop() ?? '');
      if (buffer.length > MAX_BUFFER_CHARS) throw new ProviderError('provider response too large');
      for (const line of lines) {
        const piece = deltaOf(line.trim());
        // [DONE] completes the answer; the finally block releases whatever the provider still holds open.
        if (piece === DONE) return text;
        if (!piece) continue;
        text += piece;
        if (text.length > MAX_STREAM_CHARS) throw new ProviderError('provider response too large');
      }
      if (done) {
        finished = true;
        return text;
      }
    }
  } finally {
    if (!finished) await reader.cancel().catch(() => undefined);
  }
}

/** A stable digest of the facts an answer was built from (sent as X-Facts-Digest). */
export function factsDigest(facts: AskFacts): string {
  return `sha256:${createHash('sha256').update(JSON.stringify(facts)).digest('hex')}`;
}

export async function answerQuestion(input: {
  question: string;
  facts: AskFacts;
  config: AskConfig;
  signal?: AbortSignal;
}): Promise<AskAnswer> {
  const { question, facts, config } = input;
  const intent = classifyIntent(question);
  const digest = factsDigest(facts);
  const replay = (reason: FallbackReason): AskAnswer => ({
    mode: 'replay',
    reason,
    intent,
    program: replayProgram(intent, facts),
    facts,
    factsDigest: digest,
  });
  if (config.mode !== 'live') return replay('REPLAY_MODE');
  let content: string;
  try {
    content = await completeOnce(config, systemPrompt(), modelInput(question, intent, facts), input.signal);
  } catch {
    // Provider errors carry no secret, but they are never echoed to the browser either: the reason code is enough.
    return replay('PROVIDER_UNAVAILABLE');
  }
  const program = extractProgram(content);
  if (!validateProgram(program, facts).ok) return replay('MODEL_PROGRAM_INVALID');
  return { mode: 'live', reason: null, intent, program, facts, factsDigest: digest };
}
