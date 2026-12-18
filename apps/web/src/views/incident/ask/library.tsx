// React renderers for the "Ask the cold room" vocabulary (@uptimebuyer/ask/spec). A generated program carries
// references only; every component looks its figures up in AskFactsContext, which the API built in code from the
// existing read models (telemetry, evidence, plans, recovery). No component approves, pays, orders, holds or changes a
// setting: the only control opens an existing incident section through the OpenSection action.
import './privateRenderer';
import { createContext, useContext, type ReactNode } from 'react';
import { createLibrary, defineComponent, useTriggerAction } from '@openuidev/react-lang';
import {
  ASK_ACTIONS,
  DESCRIPTIONS,
  answerProps,
  closeoutGateProps,
  costBreakdownProps,
  faultEvidenceProps,
  incidentHeaderProps,
  noteProps,
  recoveryPlanProps,
  stockSafetyProps,
  telemetryChartProps,
  type AskSection,
  type NoteTone,
} from '@uptimebuyer/ask/spec';
import type { AskFactsWire } from '@uptimebuyer/api-client';
import { AxisBadge } from '../../../components/AxisBadge';
import { formatMilliCelsius, formatMinor, formatMoney, formatUtc, humanize } from '../../../format';
import { Code } from '../../common';
import { SECTION_LABEL, sectionPath } from './routing';

export const AskFactsContext = createContext<AskFactsWire | null>(null);
const useFacts = () => useContext(AskFactsContext);

/** Host context for the answer hero: the question as asked and the answer mode (set by AskTab, never by the model). */
export interface AskMeta {
  question: string;
  mode: 'live' | 'replay';
  modeText: string;
}
export const AskMetaContext = createContext<AskMeta | null>(null);

const NOTE_CLASS: Record<NoteTone, string> = { info: 'notice-info', warn: 'notice-warning', ok: 'notice-info' };

/** Detail blocks take the wide main column; summary blocks sit in the narrow side column beside them. */
const SIDE_COMPONENTS = new Set(['IncidentHeader', 'CloseoutGate']);

function Block({ name, label, children }: { name: string; label: string; children: ReactNode }) {
  return (
    <section className="ask-block" data-ask-component={name} aria-label={label}>
      <h4>{label}</h4>
      {children}
    </section>
  );
}

const typeOf = (node: unknown): string | null =>
  node && typeof node === 'object' && 'typeName' in node && typeof node.typeName === 'string' ? node.typeName : null;

/** The answer's first block: the question, the heading, the mode badge and the incident's own state, all from code. */
function AnswerHero({ title }: { title: string }) {
  const meta = useContext(AskMetaContext);
  const facts = useFacts();
  const latest = facts?.telemetry?.latest ?? null;
  return (
    <header className="ask-hero">
      <div className="ask-hero-main">
        {meta ? (
          <p className="ask-asked">
            You asked: <q>{meta.question}</q>
          </p>
        ) : null}
        <h3 className="ask-title">{title}</h3>
        {facts ? (
          <p className="ask-hero-tags">
            <AxisBadge axis="incident-state" value={facts.incident.state} />
            <AxisBadge axis="urgency" value={facts.incident.urgency} />
          </p>
        ) : null}
      </div>
      {latest && facts?.telemetry ? (
        <div className="ask-readout">
          <p className="ask-readout-label">
            {facts.telemetry.simulated ? 'Latest simulated reading' : 'Latest reading'}
          </p>
          <p className="ask-readout-value">{formatMilliCelsius(latest.valueInt)}</p>
          <p className="ask-readout-tag">
            <AxisBadge axis="freshness" value={facts.telemetry.freshness} />
          </p>
          <p className="ask-readout-meta">
            {facts.telemetry.threshold
              ? `Pinned threshold ${formatMilliCelsius(facts.telemetry.threshold.thresholdInt)}`
              : 'No pinned threshold'}
          </p>
        </div>
      ) : null}
      {meta ? (
        <p className="ask-mode" role="status" aria-label="Answer mode" data-mode={meta.mode}>
          <strong className="ask-mode-badge">{meta.mode === 'live' ? 'LIVE' : 'REPLAY'}</strong>
          <span>{meta.modeText}</span>
          {facts?.incident.simulated ? <span className="label-sim">SIMULATED</span> : null}
        </p>
      ) : null}
    </header>
  );
}

function SimulatedLabel({ simulated }: { simulated: boolean }) {
  return simulated ? (
    <span className="label-sim" title="Synthetic simulator input, not a live operational reading">
      SIMULATED_INPUT
    </span>
  ) : null;
}

/** The single control any answer offers: a link to an existing section, routed through the OpenSection action. */
function OpenSectionLink({ action, section }: { action: unknown; section: AskSection }) {
  const trigger = useTriggerAction();
  const facts = useFacts();
  if (!action || !facts) return null;
  return (
    <p className="ask-open">
      <a
        className="btn btn-link"
        href={sectionPath(facts.incident.ref, section)}
        onClick={(e) => {
          if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
          e.preventDefault();
          void trigger(`Open ${SECTION_LABEL[section]}`, undefined, action as Parameters<typeof trigger>[2]);
        }}
      >
        Open {SECTION_LABEL[section]}
      </a>
    </p>
  );
}

const Answer = defineComponent({
  name: 'Answer',
  description: DESCRIPTIONS.Answer,
  props: answerProps,
  component: function AnswerView({ props, renderNode }) {
    // Layout only: notes sit right under the hero, detail blocks in the main column, summaries beside them. The
    // program's own order is kept inside each group.
    const blocks: unknown[] = Array.isArray(props.blocks) ? props.blocks : [];
    const notes = blocks.filter((b) => typeOf(b) === 'Note');
    const main = blocks.filter((b) => typeOf(b) !== 'Note' && !SIDE_COMPONENTS.has(typeOf(b) ?? ''));
    const side = blocks.filter((b) => SIDE_COMPONENTS.has(typeOf(b) ?? ''));
    return (
      <div className="ask-answer">
        <AnswerHero title={props.title} />
        {notes.length > 0 ? <div className="ask-notes">{renderNode(notes)}</div> : null}
        {main.length > 0 && side.length > 0 ? (
          <div className="ask-columns">
            <div className="ask-col">{renderNode(main)}</div>
            <div className="ask-col ask-col-side">{renderNode(side)}</div>
          </div>
        ) : main.length + side.length > 0 ? (
          <div className="ask-even" data-count={main.length + side.length}>
            {renderNode([...main, ...side])}
          </div>
        ) : null}
      </div>
    );
  },
});

const Note = defineComponent({
  name: 'Note',
  description: DESCRIPTIONS.Note,
  props: noteProps,
  component: function NoteView({ props }) {
    return (
      <p className={`notice ${NOTE_CLASS[props.tone ?? 'info']}`} data-ask-component="Note">
        {props.text}
      </p>
    );
  },
});

const IncidentHeader = defineComponent({
  name: 'IncidentHeader',
  description: DESCRIPTIONS.IncidentHeader,
  props: incidentHeaderProps,
  component: function IncidentHeaderView({ props }) {
    const i = useFacts()?.incident;
    if (!i || i.ref !== props.incidentId) return null;
    return (
      <Block name="IncidentHeader" label="Incident">
        <dl className="kv">
          <div>
            <dt>State</dt>
            <dd>
              <AxisBadge axis="incident-state" value={i.state} />
            </dd>
          </div>
          <div>
            <dt>Urgency</dt>
            <dd>
              <AxisBadge axis="urgency" value={i.urgency} />
            </dd>
          </div>
          <div>
            <dt>Fault family</dt>
            <dd>{humanize(i.faultFamily)}</dd>
          </div>
          <div>
            <dt>Trigger</dt>
            <dd>
              {humanize(i.triggerKind)} from <Code>{i.triggerInputOrigin}</Code>{' '}
              <SimulatedLabel simulated={i.simulated} />
            </dd>
          </div>
          <div>
            <dt>Response deadline</dt>
            <dd>
              {formatUtc(i.currentResponseDeadlineAt)} <AxisBadge axis="deadline" value={i.deadlineStatus} />
            </dd>
          </div>
        </dl>
        <OpenSectionLink action={props.onOpen} section="timeline" />
      </Block>
    );
  },
});

const VERDICT_TEXT = {
  NO_EXCURSION_SEEN: 'No sample beyond the pinned threshold in the loaded window',
  EXCURSION_SEEN: 'Samples beyond the pinned threshold in the loaded window',
  UNKNOWN: 'Unknown: the loaded data cannot say',
} as const;

const StockSafety = defineComponent({
  name: 'StockSafety',
  description: DESCRIPTIONS.StockSafety,
  props: stockSafetyProps,
  component: function StockSafetyView({ props }) {
    const s = useFacts()?.stock;
    if (!s || s.ref !== props.stockId) return null;
    const side = s.comparator === 'BELOW' ? 'below' : s.comparator === 'ABOVE' ? 'above' : 'beyond';
    return (
      <Block name="StockSafety" label="Stock safety (advisory)">
        <p>
          <span className="label-advisory">{s.label}</span> <SimulatedLabel simulated={s.simulated} />
        </p>
        <p className="ask-verdict" data-verdict={s.verdict}>
          {VERDICT_TEXT[s.verdict]}.
        </p>
        <dl className="kv">
          <div>
            <dt>Samples {side} threshold</dt>
            <dd>
              {s.samplesBeyond} of {s.samplesTotal}
            </dd>
          </div>
          <div>
            <dt>Pinned threshold</dt>
            <dd>{s.thresholdInt === null ? 'Not pinned' : `${side} ${formatMilliCelsius(s.thresholdInt)}`}</dd>
          </div>
          <div>
            <dt>Worst reading</dt>
            <dd>{s.worstInt === null ? 'Not reported' : formatMilliCelsius(s.worstInt)}</dd>
          </div>
          <div>
            <dt>First beyond threshold</dt>
            <dd>{formatUtc(s.firstBeyondAt)}</dd>
          </div>
        </dl>
        {s.reasonCodes.length > 0 ? <p className="muted">Why: {s.reasonCodes.map(humanize).join('; ')}.</p> : null}
        <p className="muted">
          Advisory reading of the loaded temperature samples only. It is not a product-safety or disposal decision.
        </p>
      </Block>
    );
  },
});

const FaultEvidence = defineComponent({
  name: 'FaultEvidence',
  description: DESCRIPTIONS.FaultEvidence,
  props: faultEvidenceProps,
  component: function FaultEvidenceView({ props }) {
    const e = useFacts()?.evidence;
    if (!e || e.ref !== props.evidenceId) return null;
    return (
      <Block name="FaultEvidence" label="Fault evidence">
        <p className="muted">
          {e.revision === null ? 'No evidence revision yet' : `Evidence revision ${e.revision}`}
          {e.current ? '' : ' (not current)'} · {e.documentCount} documents · {e.conflicts} conflicts
        </p>
        {e.facts.length > 0 ? (
          <ul className="ask-list">
            {e.facts.map((f) => (
              <li key={f.factKey}>
                <strong>{humanize(f.factKey)}</strong> ({humanize(f.status)}):{' '}
                {f.values.map((v) => `${v.value} (${v.sourceCount} sources)`).join('; ') || 'no value'}
              </li>
            ))}
          </ul>
        ) : (
          <p>No retrieved facts yet.</p>
        )}
        {e.decisions.length > 0 ? (
          <ul className="ask-list">
            {e.decisions.map((d) => (
              <li key={d.ref}>
                <AxisBadge axis="compatibility" value={d.decision} /> {humanize(d.safetyClass)}
                {d.blockingReasons.length > 0 ? ` — ${d.blockingReasons.map(humanize).join('; ')}` : ''}
              </li>
            ))}
          </ul>
        ) : null}
        <OpenSectionLink action={props.onOpen} section="evidence" />
      </Block>
    );
  },
});

const RecoveryPlanCard = defineComponent({
  name: 'RecoveryPlanCard',
  description: DESCRIPTIONS.RecoveryPlanCard,
  props: recoveryPlanProps,
  component: function RecoveryPlanView({ props }) {
    const p = useFacts()?.plan;
    if (!p || p.ref !== props.planId) return null;
    return (
      <Block name="RecoveryPlanCard" label="Recovery plan (advisory ranking)">
        <p>
          <span className="label-advisory">{p.label}</span> Revision {p.revision} · {humanize(p.outcome)}
          {p.incomplete ? ' · incomplete' : ''}
        </p>
        <ul className="ask-list">
          {p.actions.map((a) => (
            <li key={a.ref}>
              <span className="ask-rank">{a.ordinal === null ? 'Unranked' : `Rank ${a.ordinal}`}</span> ·{' '}
              {humanize(a.actionKind)} <AxisBadge axis="plan-disposition" value={a.disposition} /> ·{' '}
              {formatMoney(a.amount)}
              {a.deadlineFit ? ` · deadline fit ${humanize(a.deadlineFit)}` : ''}
              {a.recoveryEtaAt ? ` · recovery by ${formatUtc(a.recoveryEtaAt)}` : ''}
            </li>
          ))}
        </ul>
        {p.holdReasons.length > 0 ? <p className="muted">Held: {p.holdReasons.map(humanize).join('; ')}.</p> : null}
        <p className="muted">This ranking approves nothing. Approval needs your own authority in Recovery plan.</p>
        <OpenSectionLink action={props.onOpen} section="plan" />
      </Block>
    );
  },
});

const CostBreakdown = defineComponent({
  name: 'CostBreakdown',
  description: DESCRIPTIONS.CostBreakdown,
  props: costBreakdownProps,
  component: function CostBreakdownView({ props }) {
    const p = useFacts()?.plan;
    if (!p) return null;
    const actions = props.actionIds
      .map((id) => p.actions.find((a) => a.ref === id))
      .filter((a): a is NonNullable<typeof a> => !!a);
    if (actions.length === 0) return null;
    return (
      <Block name="CostBreakdown" label="Cost breakdown">
        {actions.map((a) => {
          const currency = a.amount?.currency ?? null;
          const minor = (v: string) => (currency ? formatMinor(v, currency) : `${v} minor units`);
          return (
            <div
              key={a.ref}
              className="ask-cost"
              data-scroll-region
              role="region"
              tabIndex={0}
              aria-label={`Cost components: ${humanize(a.actionKind)}`}
            >
              <table>
                <caption>
                  {humanize(a.actionKind)}: {formatMoney(a.amount)}
                </caption>
                <thead>
                  <tr>
                    <th scope="col">Component</th>
                    <th scope="col">Amount</th>
                  </tr>
                </thead>
                <tbody>
                  {a.components.map((c) => (
                    <tr key={c.key}>
                      <th scope="row">{humanize(c.key)}</th>
                      <td>{minor(c.displayMinor)}</td>
                    </tr>
                  ))}
                  {a.expectedCostMinor !== null ? (
                    <tr>
                      <th scope="row">Expected cost (exact)</th>
                      <td>{minor(a.expectedCostMinor)}</td>
                    </tr>
                  ) : null}
                </tbody>
              </table>
            </div>
          );
        })}
        <p className="muted">Components are display-rounded; the expected cost is computed exactly, not summed.</p>
      </Block>
    );
  },
});

const CloseoutGate = defineComponent({
  name: 'CloseoutGate',
  description: DESCRIPTIONS.CloseoutGate,
  props: closeoutGateProps,
  component: function CloseoutGateView({ props }) {
    const g = useFacts()?.gate;
    if (!g || g.ref !== props.gateId) return null;
    return (
      <Block name="CloseoutGate" label="Closeout gate">
        <p>
          <AxisBadge axis="recovery" value={g.recovered ? 'RECOVERED' : 'NOT_RECOVERED'} />{' '}
          {g.recovered ? (
            <>
              closeout <Code>{g.closeoutId}</Code>
            </>
          ) : (
            <>Reasons: {g.reasons.map(humanize).join('; ') || 'none reported'}.</>
          )}
        </p>
        {g.evaluationState ? (
          <p className="muted">
            Latest evaluation: <AxisBadge axis="recovery-evaluation" value={g.evaluationState} />
          </p>
        ) : null}
        <OpenSectionLink action={props.onOpen} section="verification" />
      </Block>
    );
  },
});

const CHART_W = 320;
const CHART_H = 120;
const CHART_PAD = 8;

const TelemetryChart = defineComponent({
  name: 'TelemetryChart',
  description: DESCRIPTIONS.TelemetryChart,
  props: telemetryChartProps,
  component: function TelemetryChartView({ props }) {
    const t = useFacts()?.telemetry;
    if (!t || t.ref !== props.telemetryId) return null;
    const values = t.points.map((p) => p.valueInt);
    const all = t.threshold ? [...values, t.threshold.thresholdInt] : values;
    const lo = Math.min(...all);
    const hi = Math.max(...all);
    const span = hi - lo || 1;
    const x = (i: number) =>
      CHART_PAD + (values.length < 2 ? 0 : (i * (CHART_W - 2 * CHART_PAD)) / (values.length - 1));
    const y = (v: number) => CHART_H - CHART_PAD - ((v - lo) * (CHART_H - 2 * CHART_PAD)) / span;
    const line = values.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ');
    const summary =
      values.length === 0
        ? 'No samples in the loaded window.'
        : `Latest ${t.latest ? formatMilliCelsius(t.latest.valueInt) : 'not reported'}, peak ${
            t.peakInt === null ? 'not reported' : formatMilliCelsius(t.peakInt)
          }, threshold ${t.threshold ? formatMilliCelsius(t.threshold.thresholdInt) : 'not pinned'}.`;
    return (
      <Block name="TelemetryChart" label="Temperature trend">
        <p>
          <AxisBadge axis="freshness" value={t.freshness} /> <SimulatedLabel simulated={t.simulated} />
        </p>
        {values.length > 0 ? (
          <svg
            className="ask-chart"
            viewBox={`0 0 ${CHART_W} ${CHART_H}`}
            role="img"
            aria-label={`Temperature trend. ${summary}`}
          >
            {t.threshold ? (
              <line
                className="ask-chart-threshold"
                x1={CHART_PAD}
                x2={CHART_W - CHART_PAD}
                y1={y(t.threshold.thresholdInt)}
                y2={y(t.threshold.thresholdInt)}
              />
            ) : null}
            <polyline className="ask-chart-line" points={line} />
          </svg>
        ) : null}
        <p className="muted">
          {summary} As of {formatUtc(t.asOf)}.
        </p>
        <OpenSectionLink action={props.onOpen} section="overview" />
      </Block>
    );
  },
});

export const askLibrary = createLibrary({
  root: 'Answer',
  components: [
    Answer,
    Note,
    IncidentHeader,
    StockSafety,
    FaultEvidence,
    RecoveryPlanCard,
    CostBreakdown,
    CloseoutGate,
    TelemetryChart,
  ],
  actions: ASK_ACTIONS,
});
