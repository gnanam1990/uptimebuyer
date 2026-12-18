// ASK-02 facts (Burn The Chat "Ask the cold room"): the facts an answer may show are built by code from the same read
// models the incident workspace already loads. The model never computes a figure; these tests pin the numbers.
import { describe, expect, it } from 'vitest';
import { AskFactsWireSchema } from '@uptimebuyer/contracts/api';
import { buildAskFacts, MAX_CHART_POINTS } from '../src/facts.js';
import { EVIDENCE_REV, INCIDENT_ID, PLAN_ID, reads } from './fixtures.js';

const at = (minute: number) => new Date(Date.UTC(2026, 11, 18, 9, minute, 0)).toISOString();

describe('ASK-02 facts from the existing read models', () => {
  it('carries the incident header as read, with the simulated-input origin visible', () => {
    const f = buildAskFacts(reads());
    expect(f.incident).toMatchObject({
      ref: INCIDENT_ID,
      state: 'EXECUTING',
      urgency: 'CRITICAL',
      faultFamily: 'COMPRESSOR_FAILURE',
      triggerInputOrigin: 'SIMULATED_INPUT',
      simulated: true,
      deadlineStatus: 'RUNNING',
      currentResponseDeadlineAt: at(46),
    });
  });

  it('uses the faceplate selection rule: the first device and its TEMPERATURE series', () => {
    const t = buildAskFacts(reads()).telemetry!;
    expect(t.ref).toBe('telemetry:ast_demo-0001');
    expect(t.latest).toEqual({ eventAt: at(20), valueInt: 10400 });
    expect(t.peakInt).toBe(11300);
    expect(t.threshold).toEqual({ comparator: 'ABOVE', thresholdInt: 8000 });
    expect(t.points).toHaveLength(5);
    expect(t.simulated).toBe(true);
    expect(t.freshness).toBe('FRESH');
  });

  it('bounds the chart to a fixed number of points and always keeps the newest one', () => {
    const r = reads();
    const series = r.telemetry!.devices[0]!.series[1]!;
    series.samples = Array.from({ length: 500 }, (_, i) => ({
      eventAt: new Date(Date.UTC(2026, 11, 18, 0, 0, i)).toISOString(),
      valueInt: 4000 + i,
      inputOrigin: 'SIMULATED_INPUT',
    }));
    const t = buildAskFacts(r).telemetry!;
    expect(t.points.length).toBeLessThanOrEqual(MAX_CHART_POINTS);
    expect(t.points.at(-1)).toEqual({ eventAt: series.samples.at(-1)!.eventAt, valueInt: 4499 });
    expect(t.peakInt).toBe(4499);
  });

  it('labels stock safety ADVISORY and counts the loaded samples beyond the pinned threshold', () => {
    const s = buildAskFacts(reads()).stock;
    expect(s).toMatchObject({
      ref: `stock:${INCIDENT_ID}`,
      label: 'ADVISORY',
      verdict: 'EXCURSION_SEEN',
      samplesBeyond: 3,
      samplesTotal: 5,
      firstBeyondAt: at(10),
      worstInt: 11300,
      thresholdInt: 8000,
      comparator: 'ABOVE',
      simulated: true,
    });
  });

  it('reads BELOW thresholds in their own direction', () => {
    const r = reads();
    r.telemetry!.threshold = { comparator: 'BELOW', thresholdInt: 5000, unit: 'MILLI_CELSIUS' };
    const s = buildAskFacts(r).stock;
    expect(s.samplesBeyond).toBe(1);
    expect(s.worstInt).toBe(4200);
  });

  it('never says no excursion from a signal that is not fresh, and is UNKNOWN without telemetry', () => {
    const r = reads();
    r.telemetry!.threshold = { comparator: 'ABOVE', thresholdInt: 20000, unit: 'MILLI_CELSIUS' };
    expect(buildAskFacts(r).stock.verdict).toBe('NO_EXCURSION_SEEN');
    r.telemetry!.devices[0]!.freshness = 'STALE';
    expect(buildAskFacts(r).stock).toMatchObject({ verdict: 'UNKNOWN', reasonCodes: ['SIGNAL_NOT_FRESH'] });
    r.telemetry = null;
    expect(buildAskFacts(r).stock).toMatchObject({ verdict: 'UNKNOWN', reasonCodes: ['NO_TELEMETRY'] });
    expect(buildAskFacts(r).telemetry).toBeNull();
  });

  it('never says no excursion when the loaded window starts after the incident opened', () => {
    const r = reads();
    r.telemetry!.threshold = { comparator: 'ABOVE', thresholdInt: 20000, unit: 'MILLI_CELSIUS' };
    // The window begins a minute after the incident opened: the readings that opened it are not loaded.
    r.telemetry!.windowStart = new Date(Date.parse(r.incident.openedAt) + 60_000).toISOString();
    expect(buildAskFacts(r).stock).toMatchObject({
      verdict: 'UNKNOWN',
      reasonCodes: ['WINDOW_DOES_NOT_COVER_INCIDENT'],
    });
  });

  it('counts every device and needs every device fresh before saying no excursion', () => {
    const r = reads();
    const second = structuredClone(r.telemetry!.devices[0]!);
    second.series = [
      {
        kind: 'TEMPERATURE',
        samples: [{ eventAt: r.telemetry!.asOf, valueInt: 25000, inputOrigin: 'SIMULATED_INPUT' }],
      },
    ];
    r.telemetry!.devices.push(second);
    r.telemetry!.threshold = { comparator: 'ABOVE', thresholdInt: 20000, unit: 'MILLI_CELSIUS' };
    expect(buildAskFacts(r).stock).toMatchObject({ verdict: 'EXCURSION_SEEN', samplesBeyond: 1, samplesTotal: 6 });
    second.series[0]!.samples[0]!.valueInt = 3000;
    second.freshness = 'STALE';
    expect(buildAskFacts(r).stock).toMatchObject({ verdict: 'UNKNOWN', reasonCodes: ['SIGNAL_NOT_FRESH'] });
  });

  it('leaves quality-flagged samples out of the verdict and says so', () => {
    const r = reads();
    const samples = r.telemetry!.devices[0]!.series[1]!.samples;
    for (const s of samples) if (s.valueInt > 8000) s.qualityFlags = ['SENSOR_FAULT'];
    const s = buildAskFacts(r).stock;
    expect(s.samplesBeyond).toBe(0);
    expect(s.samplesTotal).toBe(2);
    expect(s.reasonCodes).toContain('FLAGGED_SAMPLES_EXCLUDED');
  });

  it('counts every temperature channel of a device, not just the first', () => {
    const r = reads();
    const series = r.telemetry!.devices[0]!.series;
    for (const s of series[1]!.samples) s.valueInt = 4000;
    series.push({ kind: 'TEMPERATURE', samples: [{ eventAt: at(12), valueInt: 9500 }] });
    expect(buildAskFacts(r).stock).toMatchObject({ verdict: 'EXCURSION_SEEN', samplesBeyond: 1, samplesTotal: 6 });
  });

  it('never compares temperatures with a threshold pinned on another channel', () => {
    const r = reads();
    r.telemetry!.threshold = { comparator: 'ABOVE', thresholdInt: 1000, unit: 'CURRENT' };
    const f = buildAskFacts(r);
    expect(f.stock).toMatchObject({ verdict: 'UNKNOWN', reasonCodes: ['THRESHOLD_NOT_TEMPERATURE'] });
    expect(f.telemetry!.threshold).toBeNull();
  });

  it('will not call a truncated sample page a quiet window', () => {
    const r = reads();
    for (const s of r.telemetry!.devices[0]!.series[1]!.samples) s.valueInt = 4000;
    r.telemetry!.sampleLimit = r.telemetry!.devices[0]!.series[1]!.samples.length;
    expect(buildAskFacts(r).stock).toMatchObject({ verdict: 'UNKNOWN', reasonCodes: ['WINDOW_TRUNCATED'] });
  });

  it('charts only a temperature series, never another channel in degrees', () => {
    const r = reads();
    r.telemetry!.devices[0]!.series = [{ kind: 'CURRENT', samples: [{ eventAt: at(1), valueInt: 1000 }] }];
    const t = buildAskFacts(r).telemetry!;
    expect(t.points).toEqual([]);
    expect(t.latest).toBeNull();
  });

  it('labels a physical device simulated when its readings carry a simulated origin', () => {
    const r = reads();
    r.incident.triggerInputOrigin = 'DEVICE';
    r.telemetry!.devices[0]!.inputClass = 'PHYSICAL';
    const f = buildAskFacts(r);
    expect(f.stock.simulated).toBe(true);
    expect(f.telemetry!.simulated).toBe(true);
  });

  it('is UNKNOWN when no threshold is pinned', () => {
    const r = reads();
    r.telemetry!.threshold = null;
    expect(buildAskFacts(r).stock).toMatchObject({ verdict: 'UNKNOWN', reasonCodes: ['NO_PINNED_THRESHOLD'] });
  });

  it('takes the newest plan revision, keeps its ADVISORY RANKING label and copies every figure verbatim', () => {
    const p = buildAskFacts(reads()).plan!;
    expect(p).toMatchObject({ ref: PLAN_ID, revision: 2, label: 'ADVISORY RANKING', approved: false });
    expect(p.actions.map((a) => a.ref)).toEqual(['pla_demo-0001', 'pla_demo-0002', 'pla_demo-0003']);
    expect(p.actions[0]).toMatchObject({
      actionKind: 'PART_ORDER',
      amount: { amountMinor: '18950', currency: 'USD' },
      expectedCostMinor: '23800',
      deadlineFit: 'FITS',
      components: [
        { key: 'part', unit: 'USD', displayMinor: '18950' },
        { key: 'shipping', unit: 'USD', displayMinor: '4850' },
      ],
    });
    expect(p.actions[2]).toMatchObject({ disposition: 'HELD', amount: null, expectedCostMinor: null });
  });

  it('keeps only current compatibility decisions and counts evidence conflicts', () => {
    const e = buildAskFacts(reads()).evidence!;
    expect(e.ref).toBe(`evidence:${INCIDENT_ID}`);
    expect(e.evidenceRevisionId).toBe(EVIDENCE_REV);
    expect(e.documentCount).toBe(2);
    expect(e.proposalCount).toBe(1);
    expect(e.conflicts).toBe(1);
    expect(e.decisions.map((d) => d.decision)).toEqual(['ALLOW', 'HOLD']);
    expect(e.facts[1]).toEqual({
      factKey: 'refrigerant.type',
      status: 'CONFLICT',
      values: [
        { value: 'R-404A', sourceCount: 1 },
        { value: 'R-448A', sourceCount: 1 },
      ],
    });
  });

  it('carries the canonical closeout gate as read', () => {
    expect(buildAskFacts(reads()).gate).toEqual({
      ref: `gate:${INCIDENT_ID}`,
      recovered: false,
      closeoutId: null,
      reasons: ['INCIDENT_NOT_RECOVERED'],
      evaluationState: 'OBSERVING',
    });
  });

  it('has null sections when a read model is absent', () => {
    const r = reads();
    r.evidence = null;
    r.decisions = [];
    r.plans = [];
    r.recovery = null;
    const f = buildAskFacts(r);
    expect(f.evidence).toBeNull();
    expect(f.plan).toBeNull();
    expect(f.gate).toBeNull();
  });

  it('matches the wire contract the web client decodes', () => {
    const f = buildAskFacts(reads());
    expect(AskFactsWireSchema.parse(JSON.parse(JSON.stringify(f)))).toEqual(f);
  });
});
