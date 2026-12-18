// Facts for "Ask the cold room": a pure projection of the read models the incident workspace already loads (incident,
// telemetry, evidence, compatibility, plans, recovery). Code computes every figure here or upstream; the model only
// ever sees references and kinds (program.ts modelInput), and the browser renders these facts by reference.
//
// The chart uses the faceplate's first device and its TEMPERATURE series (apps/web/src/views/incident/readout.ts).
// Stock safety is ADVISORY and stricter: it counts every device's unflagged TEMPERATURE samples, "beyond" means
// strictly past this incident's pinned threshold in its own direction, and it says NO_EXCURSION_SEEN only when every
// device is fresh and the window reaches back to when the incident opened. It is never a product-safety or disposal
// decision. The plan is the newest revision with its ADVISORY RANKING label.
import type { AskFactsWire } from '@uptimebuyer/contracts/api';

export type AskFacts = AskFactsWire;

type Comparator = 'ABOVE' | 'BELOW';
type Money = { amountMinor: string; currency: string };

/** The subset of each wire read model the facts need (structural, so a route can pass the decoded reads as they are). */
export interface AskReads {
  incident: {
    incidentId: string;
    assetId: string;
    state: AskFacts['incident']['state'];
    urgency: string;
    faultFamily: string;
    triggerKind: string;
    triggerInputOrigin: string;
    signalState: string;
    openedAt: string;
    currentResponseDeadlineAt: string;
    deadlineStatus: string;
    deadlineOverdue: boolean;
    [k: string]: unknown;
  };
  telemetry: {
    asOf: string;
    windowStart?: string;
    /** The most samples one series page holds; a full page may have cut off the rest of the window. */
    sampleLimit?: number;
    threshold: { comparator: string; thresholdInt: number; [k: string]: unknown } | null;
    devices: {
      inputClass?: string;
      freshness?: string;
      series: { kind: string; samples: { eventAt: string; valueInt: number; [k: string]: unknown }[] }[];
      [k: string]: unknown;
    }[];
  } | null;
  evidence: {
    evidenceRevision: { evidenceRevisionId: string; revision: number; current: boolean } | null;
    retrieval: {
      documents: unknown[];
      facts: { factKey: string; status: string; values: { value: string; sources: unknown[] }[] }[];
    } | null;
    proposals: { lifecycle: string }[];
  } | null;
  decisions: {
    compatibilityDecisionId: string;
    decision: 'ALLOW' | 'HOLD' | 'REJECT';
    lifecycle: string;
    safetyClass: string;
    reasonCodes: string[];
    blockingReasons: string[];
    missingFields: string[];
  }[];
  plans: {
    planId: string;
    revision: number;
    outcome: string;
    incomplete: boolean;
    holdReasons: string[];
    actions: {
      planActionId: string;
      actionKind: string;
      disposition: string;
      ordinal: number | null;
      amount: Money | null;
      expectedCostMinor: string | null;
      deadlineFit: string | null;
      recoveryEtaAt: string | null;
      components: { key: string; unit: string; displayMinor: string }[];
    }[];
  }[];
  recovery: {
    evaluations: { state: string; stateReason: string | null }[];
    gate: { recovered: boolean; closeoutId: string | null; reasons: string[] };
  } | null;
}

/** Chart points kept per answer: enough for a trend, small enough to bound the response. */
export const MAX_CHART_POINTS = 60;
/** Evidence facts listed per answer (the Evidence section shows all of them). */
export const MAX_EVIDENCE_FACTS = 8;

const isComparator = (c: unknown): c is Comparator => c === 'ABOVE' || c === 'BELOW';
/** The pinned rule as a temperature threshold, or null when it watches another channel (current, power, door). */
function temperatureThreshold(t: NonNullable<AskReads['telemetry']>) {
  const thr = t.threshold;
  return thr && isComparator(thr.comparator) && thr.unit === 'MILLI_CELSIUS'
    ? { comparator: thr.comparator, thresholdInt: thr.thresholdInt }
    : null;
}
const simulatedOrigin = (s: { [k: string]: unknown }) => s.inputOrigin === 'SIMULATED_INPUT';

function downsample<T>(items: readonly T[], max: number): T[] {
  if (items.length <= max) return [...items];
  const step = (items.length - 1) / (max - 1);
  return Array.from({ length: max }, (_, i) => items[Math.round(i * step)]!);
}

function selectSamples(t: NonNullable<AskReads['telemetry']>) {
  const device = t.devices[0] ?? null;
  const series = device?.series.find((s) => s.kind === 'TEMPERATURE') ?? null;
  return { device, samples: series?.samples ?? [] };
}

function telemetryFacts(r: AskReads): AskFacts['telemetry'] {
  const t = r.telemetry;
  if (!t) return null;
  const { device, samples } = selectSamples(t);
  const threshold = temperatureThreshold(t);
  const last = samples.at(-1);
  const below = threshold?.comparator === 'BELOW';
  const values = samples.map((s) => s.valueInt);
  return {
    ref: `telemetry:${r.incident.assetId}`,
    asOf: t.asOf,
    simulated: device?.inputClass === 'SIMULATOR' || samples.some(simulatedOrigin),
    freshness: device?.freshness ?? null,
    threshold,
    latest: last ? { eventAt: last.eventAt, valueInt: last.valueInt } : null,
    peakInt: values.length ? (below ? Math.min(...values) : Math.max(...values)) : null,
    points: downsample(samples, MAX_CHART_POINTS).map((s) => ({ eventAt: s.eventAt, valueInt: s.valueInt })),
  };
}

function stockFacts(r: AskReads, simulatedIncident: boolean): AskFacts['stock'] {
  const base = {
    ref: `stock:${r.incident.incidentId}`,
    label: 'ADVISORY' as const,
    samplesBeyond: 0,
    samplesTotal: 0,
    firstBeyondAt: null,
    worstInt: null,
    thresholdInt: null,
    comparator: null,
    simulated: simulatedIncident,
  };
  const t = r.telemetry;
  if (!t) return { ...base, verdict: 'UNKNOWN', reasonCodes: ['NO_TELEMETRY'] };
  // Every temperature series of every device counts (an excursion seen by any device is an excursion); samples carrying a
  // quality flag (for example a sensor fault) are left out of the verdict and reported as excluded.
  const all = temperatureSamples(t);
  const samples = all.filter((s) => !flagged(s));
  const excluded = all.length - samples.length > 0 ? ['FLAGGED_SAMPLES_EXCLUDED'] : [];
  const simulated =
    simulatedIncident || t.devices.some((d) => d.inputClass === 'SIMULATOR') || all.some(simulatedOrigin);
  if (!t.threshold) return { ...base, simulated, verdict: 'UNKNOWN', reasonCodes: ['NO_PINNED_THRESHOLD'] };
  const thr = temperatureThreshold(t);
  if (!thr) return { ...base, simulated, verdict: 'UNKNOWN', reasonCodes: ['THRESHOLD_NOT_TEMPERATURE'] };
  if (samples.length === 0) return { ...base, simulated, verdict: 'UNKNOWN', reasonCodes: ['NO_SAMPLES', ...excluded] };
  const comparator = thr.comparator;
  const past = (v: number) => (comparator === 'ABOVE' ? v > thr.thresholdInt : v < thr.thresholdInt);
  const beyond = samples.filter((s) => past(s.valueInt));
  const worse = (a: number, b: number) => (comparator === 'ABOVE' ? Math.max(a, b) : Math.min(a, b));
  const common = {
    ...base,
    simulated,
    samplesBeyond: beyond.length,
    samplesTotal: samples.length,
    firstBeyondAt: beyond[0]?.eventAt ?? null,
    worstInt: beyond.length ? beyond.map((s) => s.valueInt).reduce(worse) : null,
    thresholdInt: thr.thresholdInt,
    comparator,
  };
  if (beyond.length > 0)
    return { ...common, verdict: 'EXCURSION_SEEN', reasonCodes: ['SAMPLES_BEYOND_THRESHOLD', ...excluded] };
  // A full sample page may have cut off later readings, so a quiet page is not a quiet window.
  const limit = t.sampleLimit;
  const truncated =
    limit !== undefined &&
    t.devices.some((d) => d.series.some((s) => s.kind === 'TEMPERATURE' && s.samples.length >= limit));
  if (truncated) return { ...common, verdict: 'UNKNOWN', reasonCodes: ['WINDOW_TRUNCATED', ...excluded] };
  // A quiet window from a signal that is not fresh proves nothing about the stock now.
  if (!t.devices.every((d) => d.freshness === 'FRESH'))
    return { ...common, verdict: 'UNKNOWN', reasonCodes: ['SIGNAL_NOT_FRESH', ...excluded] };
  // A quiet window that starts after the incident opened has not loaded the readings that opened it.
  const start = t.windowStart ? Date.parse(t.windowStart) : Number.NaN;
  if (!(start <= Date.parse(r.incident.openedAt)))
    return { ...common, verdict: 'UNKNOWN', reasonCodes: ['WINDOW_DOES_NOT_COVER_INCIDENT', ...excluded] };
  return {
    ...common,
    verdict: 'NO_EXCURSION_SEEN',
    reasonCodes: ['NO_SAMPLE_BEYOND_THRESHOLD_IN_WINDOW', ...excluded],
  };
}

function temperatureSamples(t: NonNullable<AskReads['telemetry']>) {
  return t.devices
    .flatMap((d) => d.series.filter((s) => s.kind === 'TEMPERATURE').flatMap((s) => s.samples))
    .slice()
    .sort((a, b) => Date.parse(a.eventAt) - Date.parse(b.eventAt));
}

const flagged = (s: { [k: string]: unknown }) => Array.isArray(s.qualityFlags) && s.qualityFlags.length > 0;

function evidenceFacts(r: AskReads): AskFacts['evidence'] {
  const decisions = r.decisions
    .filter((d) => d.lifecycle === 'CURRENT')
    .map((d) => ({
      ref: d.compatibilityDecisionId,
      decision: d.decision,
      safetyClass: d.safetyClass,
      reasonCodes: [...d.reasonCodes],
      blockingReasons: [...d.blockingReasons],
      missingFields: [...d.missingFields],
    }));
  const e = r.evidence;
  if (!e?.retrieval && decisions.length === 0) return null;
  const facts = e?.retrieval?.facts ?? [];
  return {
    ref: `evidence:${r.incident.incidentId}`,
    evidenceRevisionId: e?.evidenceRevision?.evidenceRevisionId ?? null,
    revision: e?.evidenceRevision?.revision ?? null,
    current: e?.evidenceRevision?.current ?? false,
    documentCount: e?.retrieval?.documents.length ?? 0,
    proposalCount: (e?.proposals ?? []).filter((p) => p.lifecycle === 'CURRENT').length,
    conflicts: facts.filter((f) => f.status === 'CONFLICT').length,
    facts: facts.slice(0, MAX_EVIDENCE_FACTS).map((f) => ({
      factKey: f.factKey,
      status: f.status,
      values: f.values.map((v) => ({ value: v.value, sourceCount: v.sources.length })),
    })),
    decisions,
  };
}

const byOrdinal = (a: { ordinal: number | null }, b: { ordinal: number | null }) =>
  (a.ordinal ?? Number.MAX_SAFE_INTEGER) - (b.ordinal ?? Number.MAX_SAFE_INTEGER);

function planFacts(r: AskReads): AskFacts['plan'] {
  const plan = [...r.plans].sort((a, b) => b.revision - a.revision)[0];
  if (!plan) return null;
  return {
    ref: plan.planId,
    revision: plan.revision,
    outcome: plan.outcome,
    incomplete: plan.incomplete,
    holdReasons: [...plan.holdReasons],
    label: 'ADVISORY RANKING',
    approved: false,
    actions: [...plan.actions].sort(byOrdinal).map((a) => ({
      ref: a.planActionId,
      actionKind: a.actionKind,
      disposition: a.disposition,
      ordinal: a.ordinal,
      amount: a.amount ? { amountMinor: a.amount.amountMinor, currency: a.amount.currency } : null,
      expectedCostMinor: a.expectedCostMinor,
      deadlineFit: a.deadlineFit,
      recoveryEtaAt: a.recoveryEtaAt,
      components: a.components.map((c) => ({ key: c.key, unit: c.unit, displayMinor: c.displayMinor })),
    })),
  };
}

function gateFacts(r: AskReads): AskFacts['gate'] {
  if (!r.recovery) return null;
  const g = r.recovery.gate;
  return {
    ref: `gate:${r.incident.incidentId}`,
    recovered: g.recovered,
    closeoutId: g.closeoutId,
    reasons: [...g.reasons],
    evaluationState: r.recovery.evaluations.at(-1)?.state ?? null,
  };
}

export function buildAskFacts(r: AskReads): AskFacts {
  const i = r.incident;
  const simulated = i.triggerInputOrigin === 'SIMULATED_INPUT';
  return {
    incident: {
      ref: i.incidentId,
      state: i.state,
      urgency: i.urgency,
      faultFamily: i.faultFamily,
      triggerKind: i.triggerKind,
      triggerInputOrigin: i.triggerInputOrigin,
      simulated,
      signalState: i.signalState,
      openedAt: i.openedAt,
      currentResponseDeadlineAt: i.currentResponseDeadlineAt,
      deadlineStatus: i.deadlineStatus,
      deadlineOverdue: i.deadlineOverdue,
    },
    telemetry: telemetryFacts(r),
    stock: stockFacts(r, simulated),
    evidence: evidenceFacts(r),
    plan: planFacts(r),
    gate: gateFacts(r),
  };
}

/** Plan actions the cost breakdown may show: priced ones (an amount or an expected cost), in rank order. */
export function pricedActionRefs(f: AskFacts): string[] {
  return (f.plan?.actions ?? []).filter((a) => a.amount !== null || a.expectedCostMinor !== null).map((a) => a.ref);
}
