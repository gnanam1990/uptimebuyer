// "Ask the cold room" vocabulary without renderers (Burn The Chat). The API (prompt, parser, validator) and the web app
// (React renderers in apps/web/src/views/incident/ask/library.tsx) both import this one file, so the model, the
// validator and the browser share one contract.
//
// Programs carry references only (an incident id, a plan id, a plan-action id, a fixed "gate:" or "stock:" reference).
// Every figure is looked up by the host in facts that code built from the existing read models. No action approves,
// pays, orders or changes a setting: the only action opens an existing, fixed incident section.
import { action, createLibrary, defineAction, defineComponent } from '@openuidev/lang-core';
import { z } from 'zod';

/** Incident sections an answer may link to. Spend & orders is left out: it holds authority-bearing commands. */
export const ASK_SECTIONS = ['overview', 'evidence', 'plan', 'verification', 'timeline'] as const;
export type AskSection = (typeof ASK_SECTIONS)[number];

export const openSectionAction = defineAction({
  name: 'OpenSection',
  description: 'Open one existing incident section to read more. Never approves, pays, orders or changes anything.',
  params: z.object({ section: z.enum(ASK_SECTIONS).describe('The section the block names in its description') }),
});

export const ASK_ACTIONS = [openSectionAction];
export const ACTION_NAMES = ['OpenSection'] as const;

export const NOTE_TONES = ['info', 'warn', 'ok'] as const;
export type NoteTone = (typeof NOTE_TONES)[number];

export const MAX_NOTE_CHARS = 160;
export const MAX_TITLE_CHARS = 80;
export const MAX_BLOCKS = 5;

const ref = (what: string) => z.string().min(1).max(120).describe(`The ${what} reference from the request`);
const open = (section: AskSection) => action().optional().describe(`@OpenSection("${section}") to read more`);

export const noteProps = z.object({
  text: z
    .string()
    .describe('One plain sentence for the operator, at most 160 characters, with no digits, amounts, times or links'),
  tone: z.enum(NOTE_TONES).optional().describe('info, warn or ok'),
});
export const incidentHeaderProps = z.object({ incidentId: ref('incident'), onOpen: open('timeline') });
export const stockSafetyProps = z.object({ stockId: ref('stock safety') });
export const faultEvidenceProps = z.object({ evidenceId: ref('evidence'), onOpen: open('evidence') });
export const recoveryPlanProps = z.object({ planId: ref('plan'), onOpen: open('plan') });
export const costBreakdownProps = z.object({
  actionIds: z.array(ref('priced plan action')).describe('Priced plan-action references, in the plan rank order'),
});
export const closeoutGateProps = z.object({ gateId: ref('closeout gate'), onOpen: open('verification') });
export const telemetryChartProps = z.object({ telemetryId: ref('telemetry'), onOpen: open('overview') });

/** Which section each component may open; a component missing here takes no action at all. */
export const ACTION_SECTION: Readonly<Record<string, AskSection>> = Object.freeze({
  IncidentHeader: 'timeline',
  FaultEvidence: 'evidence',
  RecoveryPlanCard: 'plan',
  CloseoutGate: 'verification',
  TelemetryChart: 'overview',
});

export const DESCRIPTIONS = {
  Answer: 'The single root of an answer. Holds one to five blocks, the most useful one first.',
  Note: 'One short sentence of guidance for the operator. Never repeats figures.',
  IncidentHeader: 'The incident state, urgency, fault family, trigger origin and response deadline.',
  StockSafety:
    'ADVISORY reading of the loaded temperature samples against the pinned threshold. Not a product-safety decision.',
  FaultEvidence: 'Retrieved evidence facts with their sources and the current compatibility decisions.',
  RecoveryPlanCard: 'The ADVISORY RANKING of recovery actions with deadline fit. It approves nothing.',
  CostBreakdown: 'The computed cost components of priced plan actions. The host supplies every amount.',
  CloseoutGate: 'Whether the canonical closeout gate reads recovered, and why not.',
  TelemetryChart: 'The temperature trend of the loaded window against the pinned threshold.',
} as const;

export type ComponentName = keyof typeof DESCRIPTIONS;
export const COMPONENT_NAMES = Object.keys(DESCRIPTIONS) as ComponentName[];

const spec = <P extends z.ZodObject>(name: ComponentName, props: P) =>
  defineComponent({ name, description: DESCRIPTIONS[name], props, component: null });

const NoteSpec = spec('Note', noteProps);
const IncidentHeaderSpec = spec('IncidentHeader', incidentHeaderProps);
const StockSafetySpec = spec('StockSafety', stockSafetyProps);
const FaultEvidenceSpec = spec('FaultEvidence', faultEvidenceProps);
const RecoveryPlanSpec = spec('RecoveryPlanCard', recoveryPlanProps);
const CostBreakdownSpec = spec('CostBreakdown', costBreakdownProps);
const CloseoutGateSpec = spec('CloseoutGate', closeoutGateProps);
const TelemetryChartSpec = spec('TelemetryChart', telemetryChartProps);

export const answerProps = z.object({
  title: z.string().describe('A short heading that answers the question, with no digits, amounts or names'),
  blocks: z
    .array(
      z.union([
        NoteSpec.ref,
        IncidentHeaderSpec.ref,
        StockSafetySpec.ref,
        FaultEvidenceSpec.ref,
        RecoveryPlanSpec.ref,
        CostBreakdownSpec.ref,
        CloseoutGateSpec.ref,
        TelemetryChartSpec.ref,
      ]),
    )
    .describe('One to five blocks in reading order, the most useful first'),
});

const AnswerSpec = spec('Answer', answerProps);

/** Renderer-free library: prompt generation and the JSON schema for the parser. */
export const askSpec = createLibrary({
  root: 'Answer',
  components: [
    AnswerSpec,
    NoteSpec,
    IncidentHeaderSpec,
    StockSafetySpec,
    FaultEvidenceSpec,
    RecoveryPlanSpec,
    CostBreakdownSpec,
    CloseoutGateSpec,
    TelemetryChartSpec,
  ],
  actions: ASK_ACTIONS,
});
