// Synthetic, wire-shaped reads for the "Ask the cold room" tests: one simulated cold-room excursion with an advisory
// plan and a closeout gate that is not recovered. Every value is invented; no tenant, person or device is real.
import type { AskReads } from '../src/facts.js';

const at = (minute: number) => new Date(Date.UTC(2026, 11, 18, 9, minute, 0)).toISOString();

export const INCIDENT_ID = 'inc_demo-0001';
export const PLAN_ID = 'pln_demo-0001';
export const EVIDENCE_REV = 'evr_demo-0001';

export function reads(): AskReads {
  return {
    incident: {
      incidentId: INCIDENT_ID,
      siteId: 'sit_demo-0001',
      assetId: 'ast_demo-0001',
      state: 'EXECUTING',
      urgency: 'CRITICAL',
      faultFamily: 'COMPRESSOR_FAILURE',
      triggerKind: 'TELEMETRY_RULE',
      triggerInputOrigin: 'SIMULATED_INPUT',
      signalState: 'LIVE',
      openedAt: at(1),
      currentResponseDeadlineAt: at(46),
      deadlineStatus: 'RUNNING',
      deadlineOverdue: false,
    },
    telemetry: {
      asOf: at(30),
      windowStart: at(0),
      threshold: { comparator: 'ABOVE', thresholdInt: 8000, unit: 'MILLI_CELSIUS' },
      devices: [
        {
          inputClass: 'SIMULATOR',
          freshness: 'FRESH',
          series: [
            { kind: 'DOOR', samples: [] },
            {
              kind: 'TEMPERATURE',
              samples: [
                { eventAt: at(0), valueInt: 4200, inputOrigin: 'SIMULATED_INPUT' },
                { eventAt: at(5), valueInt: 7900, inputOrigin: 'SIMULATED_INPUT' },
                { eventAt: at(10), valueInt: 9100, inputOrigin: 'SIMULATED_INPUT' },
                { eventAt: at(15), valueInt: 11300, inputOrigin: 'SIMULATED_INPUT' },
                { eventAt: at(20), valueInt: 10400, inputOrigin: 'SIMULATED_INPUT' },
              ],
            },
          ],
        },
      ],
    },
    evidence: {
      evidenceRevision: { evidenceRevisionId: EVIDENCE_REV, revision: 2, current: true },
      retrieval: {
        documents: [{ documentId: 'doc_a' }, { documentId: 'doc_b' }],
        facts: [
          {
            factKey: 'compressor.model',
            status: 'CORROBORATED',
            values: [{ value: 'CMP-200', sources: [{ title: 'Service manual' }, { title: 'Nameplate photo' }] }],
          },
          {
            factKey: 'refrigerant.type',
            status: 'CONFLICT',
            values: [
              { value: 'R-404A', sources: [{ title: 'Service manual' }] },
              { value: 'R-448A', sources: [{ title: 'Retrofit note' }] },
            ],
          },
        ],
      },
      proposals: [{ lifecycle: 'CURRENT' }],
    },
    decisions: [
      {
        compatibilityDecisionId: 'cmp_demo-0001',
        decision: 'ALLOW',
        lifecycle: 'CURRENT',
        safetyClass: 'STANDARD',
        reasonCodes: ['EXACT_PART_MATCH'],
        blockingReasons: [],
        missingFields: [],
      },
      {
        compatibilityDecisionId: 'cmp_demo-0002',
        decision: 'HOLD',
        lifecycle: 'CURRENT',
        safetyClass: 'REFRIGERANT',
        reasonCodes: ['REFRIGERANT_CONFLICT'],
        blockingReasons: ['REFRIGERANT_CONFLICT'],
        missingFields: ['refrigerant.type'],
      },
      {
        compatibilityDecisionId: 'cmp_demo-0000',
        decision: 'REJECT',
        lifecycle: 'SUPERSEDED',
        safetyClass: 'STANDARD',
        reasonCodes: ['OLD'],
        blockingReasons: [],
        missingFields: [],
      },
    ],
    plans: [
      { planId: 'pln_demo-0000', revision: 1, outcome: 'SUPERSEDED', incomplete: true, holdReasons: [], actions: [] },
      {
        planId: PLAN_ID,
        revision: 2,
        outcome: 'RANKED',
        incomplete: false,
        holdReasons: [],
        actions: [
          {
            planActionId: 'pla_demo-0002',
            actionKind: 'TECHNICIAN_VISIT',
            disposition: 'RANKED',
            ordinal: 2,
            amount: { amountMinor: '42000', currency: 'USD' },
            expectedCostMinor: '61500',
            deadlineFit: 'MISSES_DEADLINE',
            recoveryEtaAt: at(58),
            components: [{ key: 'callout', unit: 'USD', displayMinor: '42000' }],
          },
          {
            planActionId: 'pla_demo-0001',
            actionKind: 'PART_ORDER',
            disposition: 'RANKED',
            ordinal: 1,
            amount: { amountMinor: '18950', currency: 'USD' },
            expectedCostMinor: '23800',
            deadlineFit: 'FITS',
            recoveryEtaAt: at(40),
            components: [
              { key: 'part', unit: 'USD', displayMinor: '18950' },
              { key: 'shipping', unit: 'USD', displayMinor: '4850' },
            ],
          },
          {
            planActionId: 'pla_demo-0003',
            actionKind: 'RENTAL_UNIT',
            disposition: 'HELD',
            ordinal: null,
            amount: null,
            expectedCostMinor: null,
            deadlineFit: null,
            recoveryEtaAt: null,
            components: [],
          },
        ],
      },
    ],
    recovery: {
      evaluations: [{ state: 'OBSERVING', stateReason: null }],
      gate: { recovered: false, closeoutId: null, reasons: ['INCIDENT_NOT_RECOVERED'] },
    },
  };
}
