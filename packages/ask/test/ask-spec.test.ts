// ASK-01 spec (Burn The Chat "Ask the cold room"): one renderer-free OpenUI vocabulary shared by the API (prompt,
// parser, validator) and the web app (renderers). Each component takes references only, never a figure.
import { describe, expect, it } from 'vitest';
import {
  ACTION_NAMES,
  COMPONENT_NAMES,
  askSpec,
  closeoutGateProps,
  costBreakdownProps,
  faultEvidenceProps,
  incidentHeaderProps,
  noteProps,
  openSectionAction,
  recoveryPlanProps,
  stockSafetyProps,
  telemetryChartProps,
} from '../src/spec.js';

describe('ASK-01 OpenUI spec', () => {
  it('declares the card components plus Answer and Note, and one navigation-only action', () => {
    expect([...COMPONENT_NAMES].sort()).toEqual(
      [
        'Answer',
        'Note',
        'IncidentHeader',
        'StockSafety',
        'FaultEvidence',
        'RecoveryPlanCard',
        'CostBreakdown',
        'CloseoutGate',
        'TelemetryChart',
      ].sort(),
    );
    expect(ACTION_NAMES).toEqual(['OpenSection']);
    expect(Object.keys(askSpec.components).sort()).toEqual([...COMPONENT_NAMES].sort());
    expect(askSpec.root).toBe('Answer');
  });

  it('each component schema parses a valid fixture and rejects a bad one', () => {
    const cases: [string, { safeParse: (v: unknown) => { success: boolean } }, unknown, unknown][] = [
      ['IncidentHeader', incidentHeaderProps, { incidentId: 'inc_a' }, { incidentId: 7 }],
      ['StockSafety', stockSafetyProps, { stockId: 'stock:inc_a' }, {}],
      ['FaultEvidence', faultEvidenceProps, { evidenceId: 'evidence:inc_a' }, { evidenceId: null }],
      ['RecoveryPlanCard', recoveryPlanProps, { planId: 'pln_a' }, { planId: ['pln_a'] }],
      ['CostBreakdown', costBreakdownProps, { actionIds: ['pla_a', 'pla_b'] }, { actionIds: 'pla_a' }],
      ['CloseoutGate', closeoutGateProps, { gateId: 'gate:inc_a' }, { gateId: 1 }],
      ['TelemetryChart', telemetryChartProps, { telemetryId: 'telemetry:ast_a' }, {}],
      ['Note', noteProps, { text: 'Follow the pinned procedure.', tone: 'warn' }, { text: 'x', tone: 'loud' }],
    ];
    for (const [name, schema, good, bad] of cases) {
      expect(schema.safeParse(good).success, `${name} valid`).toBe(true);
      expect(schema.safeParse(bad).success, `${name} invalid`).toBe(false);
    }
  });

  it('OpenSection only names an existing incident section', () => {
    const params = openSectionAction.params;
    expect(params.safeParse({ section: 'verification' }).success).toBe(true);
    for (const bad of ['approve', 'pay', 'https://example.com', ''])
      expect(params.safeParse({ section: bad }).success, bad).toBe(false);
  });
});
