// UI polish (Burn The Chat): WCAG 2.2 AA contrast for the token pairs the polished views put text on, read from the
// :root block of styles.css, so a token edit that drops a pair below 4.5:1 (text) or 3:1 (UI parts) fails here.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const css = readFileSync(join(import.meta.dirname, '..', 'src', 'styles.css'), 'utf8');
const root = /:root\s*\{([\s\S]*?)\n\}/.exec(css)?.[1] ?? '';
const token = (name: string): string => {
  const v = new RegExp(`--${name}:\\s*(#[0-9a-fA-F]{6})\\s*;`).exec(root)?.[1];
  if (!v) throw new Error(`--${name} is not a six-digit hex token in :root`);
  return v;
};
const hex = (name: string): string => (name.startsWith('#') ? name : token(name));

function luminance(color: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(color.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}
function contrast(a: string, b: string): number {
  const [x, y] = [luminance(hex(a)), luminance(hex(b))].sort((p, q) => q - p);
  return (x! + 0.05) / (y! + 0.05);
}

const TEXT_PAIRS: [fg: string, bg: string][] = [
  ['ink', 'canvas'],
  ['ink', 'sheet'],
  ['ink', 'sheet-sunken'],
  ['steel', 'canvas'],
  ['steel', 'sheet'],
  ['steel', 'sheet-sunken'],
  ['signal', 'sheet'],
  ['signal-strong', 'signal-tint'],
  ['#ffffff', 'signal'],
  ['plate-text', 'plate'],
  ['plate-muted', 'plate'],
  ['plate-text', 'plate-well'],
  ['plate-muted', 'plate-well'],
  ['focus-on-dark', 'plate'],
  ['action-text', 'action-fill'],
  ['warning-text', 'sheet'],
  ['warning-text', 'warning-fill'],
  ['info-text', 'info-fill'],
  ['critical-text', 'critical-fill'],
  ['healthy-text', 'healthy-fill'],
  ['unknown-text', 'unknown-fill'],
];
const UI_PAIRS: [fg: string, bg: string][] = [
  ['rime-strong', 'sheet'],
  ['action-line', 'action-fill'],
  ['focus', 'canvas'],
  ['focus-on-dark', 'plate'],
];

describe('UI polish token contrast (WCAG 2.2 AA)', () => {
  for (const [fg, bg] of TEXT_PAIRS)
    it(`text ${fg} on ${bg} is at least 4.5:1`, () => {
      expect(contrast(fg, bg)).toBeGreaterThanOrEqual(4.5);
    });
  for (const [fg, bg] of UI_PAIRS)
    it(`control ${fg} on ${bg} is at least 3:1`, () => {
      expect(contrast(fg, bg)).toBeGreaterThanOrEqual(3);
    });
});
