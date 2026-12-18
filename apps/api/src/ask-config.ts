// "Ask the cold room" configuration (Burn The Chat). Replay is the default and needs nothing. Live mode is opt-in:
//   UB_ASK_MODE=live
//   UB_ASK_MODEL_NAME       the model id (for example a Thesys C1 model)
//   UB_ASK_MODEL_KEY_FILE   absolute path of an owner-only file holding the API key (THESYS_API_KEY's value); like
//                           every other secret here, the key is read from a file reference, never from the environment
//   UB_ASK_MODEL_BASE_URL   optional, default https://api.thesys.dev/v1; a public https host only (SSRF rule of
//                           config.ts idpUrlAllowed, without the loopback exception)
//   UB_ASK_TIMEOUT_MS       optional, default 20000
// Errors name the variable and a reason, never a value.
import { readSecretFile, SecretFileError } from '@uptimebuyer/data';
import { DEFAULT_MODEL_BASE_URL, type AskConfig } from '@uptimebuyer/ask';
import { idpUrlAllowed } from './config.js';

export class AskConfigError extends Error {
  override name = 'AskConfigError';
}

const MODEL = /^[A-Za-z0-9][A-Za-z0-9._:/@-]{0,127}$/;
const KEY = /^[\x21-\x7e]{8,512}$/;
const DEFAULT_TIMEOUT_MS = 20_000;
const LOOPBACK = new Set(['localhost', '127.0.0.1', '[::1]']);

const fail = (name: string, reason: string) => new AskConfigError(`unusable ask setting ${name}: ${reason}`);

function publicHttps(raw: string): boolean {
  try {
    const url = new URL(raw);
    // A trailing dot names the same host ("localhost." is localhost), so drop it before the loopback check.
    const host = url.hostname.replace(/\.$/, '');
    return url.protocol === 'https:' && !LOOPBACK.has(host) && idpUrlAllowed(raw);
  } catch {
    return false;
  }
}

export function loadAskConfig(
  env: Record<string, string | undefined>,
  opts: { readKey?: (file: string) => Buffer; fetch?: typeof fetch } = {},
): AskConfig {
  const mode = env.UB_ASK_MODE ?? 'replay';
  if (mode === 'replay') return { mode: 'replay' };
  if (mode !== 'live') throw fail('UB_ASK_MODE', 'MUST_BE_REPLAY_OR_LIVE');
  const model = env.UB_ASK_MODEL_NAME;
  if (!model) throw fail('UB_ASK_MODEL_NAME', 'MISSING');
  if (!MODEL.test(model)) throw fail('UB_ASK_MODEL_NAME', 'INVALID');
  const baseUrl = env.UB_ASK_MODEL_BASE_URL ?? DEFAULT_MODEL_BASE_URL;
  if (!publicHttps(baseUrl)) throw fail('UB_ASK_MODEL_BASE_URL', 'PUBLIC_HTTPS_HOST_REQUIRED');
  const file = env.UB_ASK_MODEL_KEY_FILE;
  if (!file) throw fail('UB_ASK_MODEL_KEY_FILE', 'MISSING');
  const readKey = opts.readKey ?? ((f: string) => readSecretFile(f, { maxBytes: 4_096 }));
  let apiKey: string;
  try {
    apiKey = readKey(file).toString('utf8').trim();
  } catch (e) {
    throw fail('UB_ASK_MODEL_KEY_FILE', e instanceof SecretFileError ? e.reasonCode : 'UNREADABLE');
  }
  if (!KEY.test(apiKey)) throw fail('UB_ASK_MODEL_KEY_FILE', 'KEY_MALFORMED');
  const timeoutMs = env.UB_ASK_TIMEOUT_MS ? Number(env.UB_ASK_TIMEOUT_MS) : DEFAULT_TIMEOUT_MS;
  if (!Number.isInteger(timeoutMs) || timeoutMs < 1_000 || timeoutMs > 60_000)
    throw fail('UB_ASK_TIMEOUT_MS', 'OUT_OF_RANGE');
  return {
    mode: 'live',
    baseUrl,
    model,
    apiKey,
    timeoutMs,
    fetch: opts.fetch ?? globalThis.fetch.bind(globalThis),
  };
}
