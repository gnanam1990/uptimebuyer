// ASK-05 "Ask the cold room" configuration (Burn The Chat): replay is the default and needs nothing; live mode needs a
// model name and a key FILE reference (never a key in the environment), and only calls a public https model host.
import { describe, expect, it } from 'vitest';
import { AskConfigError, loadAskConfig } from '../src/ask-config.js';

// Assembled at runtime so no key-shaped literal sits in the source (AGENTS.md).
const TEST_KEY = ['synthetic', 'test', 'key'].join('-');
const KEY_FILE = '/run/secrets/ask-model-key';
const readKey = (file: string) => {
  if (file !== KEY_FILE) throw new Error('unexpected file');
  return Buffer.from(`${TEST_KEY}\n`);
};

describe('ASK-05 ask configuration', () => {
  it('defaults to replay with no key and no model', () => {
    expect(loadAskConfig({})).toEqual({ mode: 'replay' });
    expect(loadAskConfig({ UB_ASK_MODE: 'replay', UB_ASK_MODEL_NAME: 'x' })).toEqual({ mode: 'replay' });
  });

  it('live mode reads the key from its file reference and defaults to the Thesys endpoint', () => {
    const c = loadAskConfig(
      { UB_ASK_MODE: 'live', UB_ASK_MODEL_NAME: 'c1/demo-model', UB_ASK_MODEL_KEY_FILE: KEY_FILE },
      { readKey },
    );
    expect(c).toMatchObject({
      mode: 'live',
      model: 'c1/demo-model',
      apiKey: TEST_KEY,
      baseUrl: 'https://api.thesys.dev/v1',
      timeoutMs: 20_000,
    });
  });

  it('refuses a live mode without a model or a key file, naming the variable and never a value', () => {
    expect(() => loadAskConfig({ UB_ASK_MODE: 'live', UB_ASK_MODEL_KEY_FILE: KEY_FILE }, { readKey })).toThrow(
      /UB_ASK_MODEL_NAME/,
    );
    expect(() => loadAskConfig({ UB_ASK_MODE: 'live', UB_ASK_MODEL_NAME: 'm' }, { readKey })).toThrow(
      /UB_ASK_MODEL_KEY_FILE/,
    );
    let message = '';
    try {
      loadAskConfig({ UB_ASK_MODE: 'live', UB_ASK_MODEL_NAME: 'm', UB_ASK_MODEL_KEY_FILE: 'sk-pasted-key' });
    } catch (e) {
      expect(e).toBeInstanceOf(AskConfigError);
      message = (e as Error).message;
    }
    expect(message).toMatch(/UB_ASK_MODEL_KEY_FILE/);
    expect(message).not.toContain('sk-pasted-key');
  });

  it('only calls a public https model host', () => {
    for (const url of [
      'http://api.example.com/v1',
      'https://169.254.169.254/v1',
      'https://metadata.internal/v1',
      'https://localhost./v1',
    ])
      expect(() =>
        loadAskConfig(
          { UB_ASK_MODE: 'live', UB_ASK_MODEL_NAME: 'm', UB_ASK_MODEL_KEY_FILE: KEY_FILE, UB_ASK_MODEL_BASE_URL: url },
          { readKey },
        ),
      ).toThrow(/UB_ASK_MODEL_BASE_URL/);
  });

  it('rejects an unknown mode', () => {
    expect(() => loadAskConfig({ UB_ASK_MODE: 'always-live' })).toThrow(/UB_ASK_MODE/);
  });
});
