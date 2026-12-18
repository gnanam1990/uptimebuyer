// ASK-09 "Ask the cold room" render-error notice: react-lang's <Renderer> calls onError with [] when a program renders
// cleanly and may report warnings for programs that still render. Only a real error may raise the "could not be
// shown" notice (it used to appear under every answer).
import { describe, expect, it } from 'vitest';
import { renderFailedFrom } from '../src/views/incident/ask/renderErrors.js';

describe('ASK-09 ask render error reporting', () => {
  it('a clean render ([]) is not a failure', () => {
    expect(renderFailedFrom([])).toBe(false);
  });

  it('warnings alone are not a failure', () => {
    expect(renderFailedFrom([{ severity: 'warning' }, { severity: 'warning' }])).toBe(false);
  });

  it('any error without warning severity is a failure', () => {
    expect(renderFailedFrom([{}])).toBe(true);
    expect(renderFailedFrom([{ severity: 'warning' }, {}])).toBe(true);
  });
});
