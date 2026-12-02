#!/usr/bin/env node
// Calls one SERV graph by its gr_ id (Graph Sharding): POST /v1/responses with the graph id as the model and the run
// input in `instructions`. The key is read from a 0600 file and never printed.
//   node graphs/call-graph.mjs <gr_id> <input.json> [--out <file>]
import { readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';

const [graphId, inputFile] = process.argv.slice(2);
const outIdx = process.argv.indexOf('--out');
if (!/^gr_[A-Za-z0-9]{6,64}$/.test(graphId ?? '') || !inputFile) {
  console.error('usage: call-graph.mjs <gr_id> <input.json> [--out <file>]');
  process.exit(2);
}
const key = readFileSync(
  process.env.SERV_KEY_FILE ?? path.join(homedir(), '.config/uptimebuyer/serv.key'),
  'utf8',
).trim();
const input = JSON.parse(readFileSync(inputFile, 'utf8'));
const started = Date.now();
const res = await fetch('https://inference-api.openserv.ai/v1/responses', {
  method: 'POST',
  headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
  body: JSON.stringify({ model: graphId, instructions: JSON.stringify(input) }),
  redirect: 'error',
});
const text = await res.text();
let body;
try {
  body = JSON.parse(text);
} catch {
  body = { raw: text.slice(0, 2000) };
}
const record = {
  graphId,
  httpStatus: res.status,
  requestId: res.headers.get('x-openserv-request-id'),
  latencyMs: Date.now() - started,
  input,
  response: body,
};
if (outIdx > 0) writeFileSync(process.argv[outIdx + 1], `${JSON.stringify(record, null, 2)}\n`);
console.log(JSON.stringify(record, null, 2));
// A failed request is a failed command: the record is still printed, the exit status says so.
if (!res.ok) process.exitCode = 1;
