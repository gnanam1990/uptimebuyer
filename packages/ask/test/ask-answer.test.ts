// ASK-04 answer flow (Burn The Chat "Ask the cold room"): replay is the default and needs no key; live mode calls one
// OpenAI-compatible chat completion and keeps the model's program only when it validates; anything else falls back to
// the labelled code-built screen. Uses a fake provider: no network, no key, no spend.
import { describe, expect, it } from 'vitest';
import { AskResponseSchema } from '@uptimebuyer/contracts/api';
import { answerQuestion, type LiveConfig } from '../src/answer.js';
import { buildAskFacts } from '../src/facts.js';
import { replayProgram } from '../src/program.js';
import { INCIDENT_ID, reads } from './fixtures.js';

// Assembled at runtime so no key-shaped literal sits in the source (AGENTS.md).
const TEST_KEY = ['synthetic', 'test', 'key'].join('-');
const facts = () => buildAskFacts(reads());

const MODEL_PROGRAM = [
  'root = Answer("Can this incident close", [main, header])',
  `main = CloseoutGate("gate:${INCIDENT_ID}", @OpenSection("verification"))`,
  `header = IncidentHeader("${INCIDENT_ID}", @OpenSection("timeline"))`,
].join('\n');

function sse(text: string): Response {
  const chunks = [text.slice(0, 20), text.slice(20)].map(
    (c) => `data: ${JSON.stringify({ choices: [{ delta: { content: c } }] })}\n\n`,
  );
  return new Response(chunks.join('') + 'data: [DONE]\n\n', { status: 200 });
}

function live(respond: (url: string, init: RequestInit) => Response | Promise<Response>) {
  const calls: { url: string; init: RequestInit }[] = [];
  const config: LiveConfig = {
    mode: 'live',
    baseUrl: 'https://model.example.test/v1',
    model: 'test-model',
    apiKey: TEST_KEY,
    timeoutMs: 2_000,
    fetch: (async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      return respond(url, init);
    }) as typeof fetch,
  };
  return { config, calls };
}

describe('ASK-04 answer flow', () => {
  it('finishes at [DONE] even when the provider keeps the connection open', async () => {
    const { config } = live(() => {
      const body = `data: ${JSON.stringify({ choices: [{ delta: { content: MODEL_PROGRAM } }] })}\n\ndata: [DONE]\n\n`;
      const stream = new ReadableStream<Uint8Array>({
        start(c) {
          c.enqueue(new TextEncoder().encode(body)); // and never close
        },
      });
      return new Response(stream, { status: 200 });
    });
    const a = await answerQuestion({ question: 'Can we close?', facts: facts(), config });
    expect(a).toMatchObject({ mode: 'live', reason: null, program: MODEL_PROGRAM });
  });

  it('appends the completion path to the base path, keeping any query', async () => {
    const { config, calls } = live(() => sse(MODEL_PROGRAM));
    await answerQuestion({
      question: 'Can we close?',
      facts: facts(),
      config: { ...config, baseUrl: 'https://model.example.test/v1/?version=preview' },
    });
    expect(calls[0]!.url).toBe('https://model.example.test/v1/chat/completions?version=preview');
  });

  it('replay is the default: no provider call, the labelled code-built screen', async () => {
    const a = await answerQuestion({ question: 'Can we close?', facts: facts(), config: { mode: 'replay' } });
    expect(a).toMatchObject({ mode: 'replay', reason: 'REPLAY_MODE', intent: 'close' });
    expect(a.program).toBe(replayProgram('close', a.facts));
    expect(a.factsDigest).toMatch(/^sha256:[0-9a-f]{64}$/);
  });

  it('live mode keeps a valid model program and calls the provider once with the bearer key', async () => {
    const { config, calls } = live(() => sse(MODEL_PROGRAM));
    const a = await answerQuestion({ question: 'Can we close?', facts: facts(), config });
    expect(a).toMatchObject({ mode: 'live', reason: null, intent: 'close', program: MODEL_PROGRAM });
    expect(calls).toHaveLength(1);
    expect(calls[0]!.url).toBe('https://model.example.test/v1/chat/completions');
    expect((calls[0]!.init.headers as Record<string, string>).authorization).toBe(`Bearer ${TEST_KEY}`);
    const body = JSON.parse(String(calls[0]!.init.body)) as { model: string; stream: boolean; messages: unknown[] };
    expect(body).toMatchObject({ model: 'test-model', stream: true });
    expect(JSON.stringify(body.messages)).not.toContain('23800');
  });

  it('falls back to the replay screen when the model program names something outside the facts', async () => {
    const bad = MODEL_PROGRAM.replace(`gate:${INCIDENT_ID}`, 'gate:inc_other');
    const { config } = live(() => sse(bad));
    const a = await answerQuestion({ question: 'Can we close?', facts: facts(), config });
    expect(a).toMatchObject({ mode: 'replay', reason: 'MODEL_PROGRAM_INVALID' });
    expect(a.program).toBe(replayProgram('close', a.facts));
  });

  it('falls back when the provider fails or answers with an error status', async () => {
    for (const respond of [
      () => new Response('nope', { status: 503 }),
      () => {
        throw new Error('network down');
      },
    ]) {
      const { config } = live(respond);
      const a = await answerQuestion({ question: 'What failed?', facts: facts(), config });
      expect(a).toMatchObject({ mode: 'replay', reason: 'PROVIDER_UNAVAILABLE', intent: 'failed' });
    }
  });

  it('produces a response the web client decodes', async () => {
    const a = await answerQuestion({ question: 'Is the stock safe?', facts: facts(), config: { mode: 'replay' } });
    expect(AskResponseSchema.parse(JSON.parse(JSON.stringify(a)))).toEqual(a);
  });
});
