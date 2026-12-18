// Where an "Ask the cold room" answer may send the operator: one of the fixed, read-only incident sections. Spend &
// orders is not in ASK_SECTIONS, and an action other than OpenSection never navigates.
import { ASK_SECTIONS, type AskSection } from '@uptimebuyer/ask/spec';

export const SECTION_LABEL: Record<AskSection, string> = {
  overview: 'Overview',
  evidence: 'Evidence',
  plan: 'Recovery plan',
  verification: 'Verification',
  timeline: 'Timeline',
};

export function sectionPath(incidentId: string, section: AskSection): string {
  return section === 'overview' ? `/incidents/${incidentId}` : `/incidents/${incidentId}/${section}`;
}

/** The section an OpenSection event names, or null for anything else. */
export function sectionOf(event: { type: string; params?: Record<string, unknown> }): AskSection | null {
  if (event.type !== 'OpenSection') return null;
  const s = event.params?.section;
  return typeof s === 'string' && (ASK_SECTIONS as readonly string[]).includes(s) ? (s as AskSection) : null;
}
