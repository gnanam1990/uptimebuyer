# UptimeBuyer

From refrigeration failure to verified recovery, with bounded spending.

UptimeBuyer turns a commercial-refrigeration fault into an evidence-bound recovery plan, lets deterministic policy (not
a model) decide what is compatible and safe, spends only inside an explicitly approved, bounded authority through an
exclusive payment broker, and closes the incident only after independent telemetry plus CMMS or authorized-operator
evidence shows recovery.

## What is and is not proven

All evidence in this repository is local: unit and integration tests against a throwaway PostgreSQL database, browser
tests, and a production-like compose bring-up on one machine. Every local run uses SIMULATOR sensors (SIMULATED_INPUT),
a recorded-contract broker, contract-fake reasoning and CMMS, synthetic data and a local test identity provider.

Four journey records go beyond the local layer; the real-input journey as a whole is NOT_RUN. Two are over the published Dixell XR60CX manual:
j-2026-11-12-serv-document made one SERV Reasoning call (serv-mini, $0.027444) whose proposal the product rejected; the PDF font decoder was then fixed.
j-2026-11-12-serv-document-2 made one more call (serv-mini, $0.024365): the product accepted its cited proposal, so the journey gate reads reasoning PASS (the journey and T-058 stay NOT_RUN).
Two are Kite Passport payment attempts: j-2026-11-13-kite-payment made no payment (the session was never approved); j-2026-11-13-kite-payment-2 made one 0.01 USDC x402 payment to lionx402.com (HTTP 200, 7 results, no second charge on the duplicate), recorded UNKNOWN on settlement chain id 2366 and resolved CAPTURED by the owner, so payment, fulfillment and duplicate read PASS (the journey and T-058 stay NOT_RUN; chain 2366 is an open question).
Records: [evidence/journeys/j-2026-11-12-serv-document](evidence/journeys/j-2026-11-12-serv-document), [evidence/journeys/j-2026-11-12-serv-document-2](evidence/journeys/j-2026-11-12-serv-document-2), [evidence/journeys/j-2026-11-13-kite-payment-2](evidence/journeys/j-2026-11-13-kite-payment-2) and [COVERAGE.md](docs/coverage/COVERAGE.md).
The demo video and the submission drafts are in [docs/release](docs/release) (WRITEUP.md, SUBMISSION.md, X-DRAFT.md, RELEASE-NOTES-v1.0.0.md); its console part is SIMULATED.

| Claim                                                                                                                | Status                                                                                                                                         |
| -------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| Incident engine, evidence, compatibility, planning, bounded spending, reconciliation, recovery verification, console | local tests PASS <!-- C-001 C-004 C-005 C-007 C-008 C-009 -->                                                                                  |
| Worker schedules every runner; clean clone builds, migrates, starts and passes smoke checks in local compose         | local layer PASS <!-- C-010 C-011 -->                                                                                                          |
| Backup, restore and image rollback exercised locally                                                                 | local layer PASS <!-- C-012 -->                                                                                                                |
| Real authenticated physical sensor                                                                                   | **NOT_RUN** <!-- C-020 -->                                                                                                                     |
| Real SERV Reasoning (OpenServ) run with a validated cited proposal on a real document                                | **NOT_RUN** as a full journey (journey 2 on the published XR60CX manual: reasoning and document parts PASS) <!-- C-021 -->                     |
| Real bounded Kite-paid action with downstream fulfillment                                                            | **NOT_RUN** as a full journey (journey kite-payment-2: payment, fulfillment and duplicate parts PASS after a manual resolution) <!-- C-022 --> |
| Independent physical recovery evidence                                                                               | **NOT_RUN** <!-- C-023 -->                                                                                                                     |
| Hosted deployment                                                                                                    | **NOT_RUN** <!-- C-024 -->                                                                                                                     |
| Release v1.0.0 with the video, X post, hackathon submission (the repository itself is public)                        | Done; X post and form by the owner outside the release gates, so those gate records are **NOT_RUN** <!-- C-025 -->                             |
| Production load, SLOs, edge/WAF, enforced network policy, penetration test, SBOM                                     | **NOT_RUN** <!-- C-026 -->                                                                                                                     |

The full status of every requirement, invariant and test is in [docs/coverage/COVERAGE.md](docs/coverage/COVERAGE.md);
`status` there is the canonical result (external proof required for T-057..T-060), `localStatus` the local layer.

## Ask the cold room (OpenUI)

The incident workspace has an **Ask** tab. An operator types a plain question ("What failed?", "Is the stock safe?",
"What will it cost?", "Can we close?") and gets a small screen of read-only cards instead of a paragraph of text.

How it works:

- `POST /v1/incidents/:incidentId/ask` (same auth, scope and `sensitiveCommands` rate bucket as the other routes)
  reads the incident, telemetry, evidence, plans and recovery gate through the existing read models and builds a
  facts object in code. Every temperature, count, time and amount on the screen comes from there.
- The answer is an [OpenUI](packages/ask/src/spec.ts) Lang program that only picks and orders components:
  IncidentHeader, StockSafety (labelled ADVISORY), FaultEvidence, RecoveryPlanCard (ADVISORY RANKING, no approve
  button), CostBreakdown, CloseoutGate and TelemetryChart. Programs carry references, never figures.
- Every program is parsed and validated before it leaves the API: at most 12,000 characters, 40 nodes and depth 6;
  references must exist in the facts; a model program may not write notes, must use one of the code-owned titles and
  may not contain digits, number words, links, markup or verdict words; the only action allowed is `OpenSection`,
  which opens an existing section (never Spend & orders). An invalid program is replaced by the code-built screen and
  labelled as such.
- The web app renders the program with `<Renderer>` from `@openuidev/react-lang`
  ([AskTab.tsx](apps/web/src/views/incident/AskTab.tsx)). No generated component approves, pays, orders, holds or
  changes a setting.

Run it: replay mode is the default and needs no key or network. There is no long-running local console command; the
seeded stack starts inside a browser test run. With the quick-start database up, build the web app, install Chromium
and run the Ask browser test with a visible browser:

```sh
pnpm build
pnpm --filter @uptimebuyer/web exec playwright install chromium
pnpm --filter @uptimebuyer/web exec playwright test e2e/ask-cold-room.spec.ts --headed
```

It signs in, opens an incident, chooses **Ask** and asks the four questions. Every answer is labelled REPLAY.

Live mode (optional; the model only chooses the layout) reads its key from a file, like every other secret here:
`UB_ASK_MODE=live`, `UB_ASK_MODEL_NAME`, `UB_ASK_MODEL_KEY_FILE` (an absolute path to a 0600 file),
optionally `UB_ASK_MODEL_BASE_URL` (public https; defaults to the Thesys endpoint) and `UB_ASK_TIMEOUT_MS`.

Limits: the intent is picked by keywords in replay; answers are returned whole, not streamed; the stock card is an
advisory reading of loaded samples, not a product-safety decision; live mode against a real model is **NOT_RUN** (only
contract fakes are tested). Tests: ASK-01..ASK-06 (`packages/ask`, `apps/api/test/ask-config.test.ts`,
`packages/api-client/test/ask-client.test.ts`), ASK-07 (browser, `apps/web/e2e/ask-cold-room.spec.ts`) and ASK-08.

## Architecture

```text
apps/web            operator console (React SPA, served by apps/api)
apps/api            authenticated HTTP API: OIDC, server-derived tenant context, strict contracts
apps/worker         outbox consumers, jobs and sweeps with per-runner advisory locks (no paid egress)
apps/kite-broker    the only holder of the paid credential and the only paid egress (unix socket, signed references)
apps/sensor-gateway signed telemetry ingestion and freshness sweeps
packages/*          contracts, domain, data (migrations, tenancy, outbox), incidents, evidence, compatibility,
                    providers, planning, commerce, orders, recovery, observability, resilience, operations
infra/              Dockerfile, compose definition, reference network policies, runbooks
```

Diagrams: [docs/release/ARCHITECTURE.md](docs/release/ARCHITECTURE.md). Decisions: [docs/adr](docs/adr). Specification:
[docs/spec/START-HERE.md](docs/spec/START-HERE.md) (its invariants in `CORE-CONTRACT.md` are binding).

## Quick start (local)

Requirements: Node 22 (`.node-version`), pnpm 11 (corepack), Docker for the local PostgreSQL.

```sh
corepack enable
pnpm install --frozen-lockfile
docker compose -f infra/docker-compose.yml up -d
export DATABASE_URL="$(grep '^DATABASE_URL=' .env.example | cut -d= -f2-)"
pnpm db:migrate
pnpm db:seed
pnpm verify
```

Production-like local stack (fresh clone, fresh compose project and ports, throwaway secrets, torn down afterwards):

```sh
pnpm release:smoke
```

## Test and release commands

| Command                                                 | What it runs                                                                                                                    |
| ------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm verify`                                           | lint, security checks, format, typecheck, unit, integration, build, browser tests, pack check, release draft check, secret scan |
| `pnpm test` / `pnpm test:integration` / `pnpm test:e2e` | the individual suites (integration and browser tests need `DATABASE_URL`)                                                       |
| `pnpm release:smoke`                                    | T-057 local clean-environment bring-up; result in `docs/release/evidence/t057-release-smoke.json`                               |
| `pnpm demo:local`                                       | the SIMULATED demo walk-through and its screenshots (`docs/release/screenshots`)                                                |
| `pnpm release:check`                                    | claim, link and secret checks over the release drafts                                                                           |
| `pnpm release:video`                                    | rebuild the demo video (`docs/release/video/`) and `SUBTITLES.srt`: SIMULATED console recording plus the committed evidence     |
| `pnpm release:gates`                                    | status of the seven release gates (all REFUSED: nothing is authorized)                                                          |
| `pnpm release:journey`                                  | the real-input journey gate (NOT_RUN: no real journey exists)                                                                   |
| `pnpm coverage:report`                                  | regenerate `docs/coverage` from test result files                                                                               |

## Deployment

Definitions only: [infra/deploy/DEPLOYMENT.md](infra/deploy/DEPLOYMENT.md). Deploying anywhere requires the `DEPLOY`
release gate ([docs/release/RELEASE-GATES.md](docs/release/RELEASE-GATES.md)); no hosted deployment exists (NOT_RUN).

## License

MIT, see [LICENSE](LICENSE).
