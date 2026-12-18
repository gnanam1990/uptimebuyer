// ASK-06 typed client for "Ask the cold room" (Burn The Chat): the question is posted with the strict body schema (a
// smuggled field never leaves the client) and the answer is decoded against the shared contract, so a facts payload
// that does not match is a contract error, never rendered.
import { describe, expect, it } from 'vitest';
import { ApiContractError, createApiClient } from '../src/index.js';

// Assembled at runtime so no token-shaped literal sits in the source (AGENTS.md).
const TEST_TOKEN = ['synthetic', 'token'].join('-');
const at = '2026-12-18T09:00:00.000Z';
const ANSWER = {
  mode: 'replay',
  reason: 'REPLAY_MODE',
  intent: 'close',
  program: 'root = Answer("Can this incident close", [main])\nmain = Note("Not yet.", "warn")',
  factsDigest: `sha256:${'a'.repeat(64)}`,
  facts: {
    incident: {
      ref: 'inc_demo-0001',
      state: 'EXECUTING',
      urgency: 'CRITICAL',
      faultFamily: 'COMPRESSOR_FAILURE',
      triggerKind: 'TELEMETRY_RULE',
      triggerInputOrigin: 'SIMULATED_INPUT',
      simulated: true,
      signalState: 'LIVE',
      openedAt: at,
      currentResponseDeadlineAt: at,
      deadlineStatus: 'RUNNING',
      deadlineOverdue: false,
    },
    telemetry: null,
    stock: {
      ref: 'stock:inc_demo-0001',
      label: 'ADVISORY',
      verdict: 'UNKNOWN',
      reasonCodes: ['NO_TELEMETRY'],
      samplesBeyond: 0,
      samplesTotal: 0,
      firstBeyondAt: null,
      worstInt: null,
      thresholdInt: null,
      comparator: null,
      simulated: true,
    },
    evidence: null,
    plan: null,
    gate: null,
  },
};

function fake(json: unknown) {
  const seen: { url: string; init: RequestInit }[] = [];
  const fetch = (async (url: string, init: RequestInit) => {
    seen.push({ url, init });
    return new Response(JSON.stringify(json), { status: 200, headers: { 'content-type': 'application/json' } });
  }) as unknown as typeof globalThis.fetch;
  return { seen, client: createApiClient({ getAccessToken: () => TEST_TOKEN, fetch }) };
}

describe('ASK-06 api-client ask', () => {
  it('posts the question to the incident ask route and decodes the answer', async () => {
    const { seen, client } = fake(ANSWER);
    const a = await client.ask('inc_demo-0001', 'Can we close?');
    expect(a.mode).toBe('replay');
    expect(a.facts.stock.label).toBe('ADVISORY');
    expect(seen[0]!.url).toBe('/v1/incidents/inc_demo-0001/ask');
    expect(seen[0]!.init.method).toBe('POST');
    expect(JSON.parse(String(seen[0]!.init.body))).toEqual({ question: 'Can we close?' });
  });

  it('refuses an empty or oversized question before sending', async () => {
    const { seen, client } = fake(ANSWER);
    await expect(client.ask('inc_demo-0001', '   ')).rejects.toThrow();
    await expect(client.ask('inc_demo-0001', 'x'.repeat(501))).rejects.toThrow();
    expect(seen).toHaveLength(0);
  });

  it('treats a facts payload that breaks the contract as a contract error', async () => {
    const bad = { ...ANSWER, facts: { ...ANSWER.facts, stock: { ...ANSWER.facts.stock, label: 'SAFE' } } };
    const { client } = fake(bad);
    await expect(client.ask('inc_demo-0001', 'Is the stock safe?')).rejects.toBeInstanceOf(ApiContractError);
  });
});
