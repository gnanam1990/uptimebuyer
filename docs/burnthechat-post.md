# Burn The Chat entry: UptimeBuyer "Ask the cold room"

> Draft only. Nothing here has been posted. Post only after the owner's OK.

- **Name:** UptimeBuyer: Ask the cold room
- **One-liner:** Ask a failing cold room a plain question and OpenUI builds a small read-only screen from facts the
  incident engine already computed: what failed, whether the stock is safe (advisory), what recovery will cost, and why
  it cannot close yet.
- **Track:** Application
- **Repo:** https://github.com/gnanam1990/uptimebuyer
- **Video:** _to fill in_
- **Teammates:** _to fill in (name and tag each teammate)_

## What OpenUI does

UptimeBuyer's code computes every fact from its existing read models: telemetry against the pinned threshold,
retrieved evidence and compatibility decisions, the ranked recovery plan with exact costs, and the canonical closeout
gate. OpenUI only picks and orders read-only components (IncidentHeader, StockSafety, FaultEvidence, RecoveryPlanCard,
CostBreakdown, CloseoutGate, TelemetryChart) by reference. The API validates every program (size, depth, references,
no digits or links in model text, one navigate-only action) before the browser renders it with `<Renderer>`.
Without a key, a code-built replay screen answers instead, labelled REPLAY.

## Run steps

```sh
corepack enable
pnpm install --frozen-lockfile
docker compose -f infra/docker-compose.yml up -d
export DATABASE_URL="$(grep '^DATABASE_URL=' .env.example | cut -d= -f2-)"
pnpm db:migrate && pnpm db:seed
pnpm build
pnpm --filter @uptimebuyer/web exec playwright install chromium
pnpm --filter @uptimebuyer/web exec playwright test e2e/ask-cold-room.spec.ts --headed
```

The browser test starts the seeded stack, signs in, opens an incident, chooses **Ask** and asks the four questions.
Replay mode needs no key. There is no long-running local console command; the stack stops when the test ends.

## Video script (about 1 minute, synthetic seeded data only)

| Time    | Screen                                               | Voice-over                                                                                              |
| ------- | ---------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| 0–6 s   | Incident workspace, SIMULATED_INPUT on the faceplate | "A cold room is warming. The operator has five tabs of evidence and two minutes."                       |
| 6–18 s  | Ask tab, press **What failed?**                      | "So they just ask. The fault evidence comes first, then the incident and the temperature trend."        |
| 18–28 s | Press **Is the stock safe?**                         | "A different question, a different screen: an ADVISORY stock reading against the pinned threshold."     |
| 28–40 s | Press **What will it cost?**                         | "The ranked recovery plan and its cost breakdown. Every amount comes from code, never from the model."  |
| 40–52 s | Press **Can we close?**, then **Open Verification**  | "Can we close? No: the closeout gate is not recovered. The only button opens the Verification section." |
| 52–60 s | Zoom on the REPLAY badge and View OpenUI Lang        | "No approve, pay or order buttons in any answer. OpenUI does the layout; UptimeBuyer does the facts."   |

Record only the seeded synthetic stack. Live model mode is NOT_RUN; record it only after it has been tested.

## Before posting

- [ ] Video recorded with the synthetic stack.
- [ ] Teammates named and tagged.
- [ ] The owner's OK given for the post.
