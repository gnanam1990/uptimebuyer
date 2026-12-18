// "Ask the cold room" (Burn The Chat): POST /v1/incidents/{incidentId}/ask. Read-only. The question is answered with an
// OpenUI Lang program over facts that code builds from the same read models the incident workspace loads (incident,
// telemetry, evidence, compatibility, plans, recovery), each read through its own package function, which authorizes
// against the incident's site. A section the principal may not read is left out of the facts, never guessed.
//
// Replay mode (the default) needs no key. Live mode (UB_ASK_MODE=live, see apps/api/src/ask-config.ts) makes one
// bounded model call and keeps its program only when it validates; the response says which one the browser got
// (X-Mode, `mode`, `reason`). Nothing here approves, pays, orders or changes a setting. The per-principal bucket of
// authority commands bounds how often a principal can ask, since a live answer can spend model tokens.
import { DomainError } from '@uptimebuyer/contracts';
import {
  AskBodySchema,
  DecisionWireSchema,
  EvidenceSchema,
  IncidentWireSchema,
  PATH_IDS,
  PlanWireSchema,
  RecoverySchema,
  TelemetrySchema,
} from '@uptimebuyer/contracts/api';
import { answerQuestion, buildAskFacts, type AskReads } from '@uptimebuyer/ask';
import { listDecisions } from '@uptimebuyer/compatibility';
import type { TenantContext } from '@uptimebuyer/data';
import { getCurrentIncidentEvidenceRevision, listIncidentProposals, retrieveEvidence } from '@uptimebuyer/evidence';
import { getIncident } from '@uptimebuyer/incidents';
import { listIncidentPlans } from '@uptimebuyer/planning';
import { getRecoveryStatus } from '@uptimebuyer/recovery';
import type { FastifyInstance } from 'fastify';
import type { z } from 'zod';
import { ctxOf, spendSensitive, type RouteDeps } from '../app.js';
import { body, pathId, serialize } from '../http.js';
import { readAssetTelemetry } from './fleet.js';

/** The telemetry window an answer reads (the workspace's default window). */
const ASK_TELEMETRY_MINUTES = 30;

/** The same wire form the existing routes send, decoded with the contract the web client uses. */
const wire = <S extends z.ZodType>(schema: S, value: unknown): z.output<S> =>
  schema.parse(JSON.parse(serialize(value)));

/** A section the principal may not read is absent from the facts; any other failure still fails the request. */
async function readable<T>(read: () => Promise<T>): Promise<T | null> {
  try {
    return await read();
  } catch (e) {
    if (e instanceof DomainError && e.code === 'FORBIDDEN') return null;
    throw e;
  }
}

const PlanFactsSchema = PlanWireSchema.omit({ approvalRequests: true });

async function evidenceRead(deps: RouteDeps, ctx: TenantContext, incidentId: string) {
  const current = await getCurrentIncidentEvidenceRevision(deps.pool, ctx, incidentId);
  const retrieval = current
    ? await retrieveEvidence(deps.pool, ctx, { evidenceRevisionId: current.evidenceRevisionId })
    : null;
  const proposals = await listIncidentProposals(deps.pool, ctx, incidentId);
  return wire(EvidenceSchema, {
    incidentId,
    evidenceRevision: current ? { ...current, current: retrieval?.current ?? false } : null,
    retrieval,
    proposals,
  });
}

export async function readAskFacts(deps: RouteDeps, ctx: TenantContext, incidentId: string) {
  const incident = wire(IncidentWireSchema, await getIncident(deps.pool, ctx, incidentId));
  const telemetry = await readable(async () =>
    wire(
      TelemetrySchema,
      await readAssetTelemetry(deps, ctx, incident.assetId, ASK_TELEMETRY_MINUTES, incident.incidentId),
    ),
  );
  const evidence = await readable(() => evidenceRead(deps, ctx, incident.incidentId));
  const decisions = await readable(async () =>
    wire(DecisionWireSchema.array(), await listDecisions(deps.pool, ctx, { incidentId: incident.incidentId })),
  );
  const plans = await readable(async () =>
    wire(PlanFactsSchema.array(), await listIncidentPlans(deps.pool, ctx, incident.incidentId)),
  );
  const recovery = await readable(async () =>
    wire(RecoverySchema, await getRecoveryStatus(deps.pool, ctx, incident.incidentId)),
  );
  const reads: AskReads = {
    incident,
    telemetry,
    evidence,
    decisions: decisions ?? [],
    plans: plans ?? [],
    recovery,
  };
  return buildAskFacts(reads);
}

export function registerAskRoutes(app: FastifyInstance, deps: RouteDeps): void {
  app.post<{ Params: { incidentId: string } }>('/v1/incidents/:incidentId/ask', async (req, reply) => {
    const ctx = ctxOf(req);
    spendSensitive(deps, req);
    const { question } = body(req, AskBodySchema);
    const incidentId = pathId(req.params.incidentId, PATH_IDS.incidentId);
    // A client that leaves stops the upstream model call; listen first, so a disconnect while the facts load counts.
    const gone = new AbortController();
    reply.raw.once('close', () => gone.abort());
    const facts = await readAskFacts(deps, ctx, incidentId);
    const answer = await answerQuestion({
      question,
      facts,
      config: deps.ask ?? { mode: 'replay' },
      signal: gone.signal,
    });
    void reply.header('x-mode', answer.mode);
    void reply.header('x-facts-digest', answer.factsDigest);
    return answer;
  });
}
