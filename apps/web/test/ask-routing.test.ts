// ASK-08 "Ask the cold room" action routing in the browser: the only action an answer can raise opens one of the fixed
// incident sections; any other action type, an unknown section, Spend & orders, or a crafted path never navigates.
import { describe, expect, it } from 'vitest';
import { SECTION_LABEL, sectionOf, sectionPath } from '../src/views/incident/ask/routing.js';

describe('ASK-08 ask action routing', () => {
  it('maps OpenSection to the fixed section paths', () => {
    expect(sectionOf({ type: 'OpenSection', params: { section: 'verification' } })).toBe('verification');
    expect(sectionPath('inc_demo-0001', 'verification')).toBe('/incidents/inc_demo-0001/verification');
    expect(sectionPath('inc_demo-0001', 'overview')).toBe('/incidents/inc_demo-0001');
    expect(SECTION_LABEL.plan).toBe('Recovery plan');
  });

  it('never navigates for other actions, Spend & orders or crafted sections', () => {
    expect(sectionOf({ type: 'OpenUrl', params: { url: 'https://example.test' } })).toBeNull();
    expect(sectionOf({ type: 'ToAssistant', params: { section: 'plan' } })).toBeNull();
    expect(sectionOf({ type: 'OpenSection', params: { section: 'spend' } })).toBeNull();
    expect(sectionOf({ type: 'OpenSection', params: { section: '../../admin' } })).toBeNull();
    expect(sectionOf({ type: 'OpenSection', params: {} })).toBeNull();
    expect(sectionOf({ type: 'OpenSection' })).toBeNull();
  });
});
