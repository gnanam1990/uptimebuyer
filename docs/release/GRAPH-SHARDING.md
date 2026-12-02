# Graph Sharding in UptimeBuyer (SERV Hackathon 02, Expansion Round)

UptimeBuyer's three model-facing operations each run as a SERV graph: a system prompt that SERV split into typed steps
(agent, decision, script) and that the product calls like a model, with the graph's `gr_` id as the model name on
`POST /v1/responses`. The prompts the graphs were generated from, their schemas, sample inputs and a small caller are in
[`graphs/`](../../graphs).

| Graph                 | Id                    | Steps                                      | What it does                                                                                           |
| --------------------- | --------------------- | ------------------------------------------ | ------------------------------------------------------------------------------------------------------ |
| Evidence Diagnosis v2 | `gr_f0f5b9ba65cde930` | 4 scripts, 4 agents, three evidence routes | Inventories the incident packet, extracts cited fields, verifies every quote in code, proposes actions |
| Spend Decision        | `gr_df5fd92e7c9b2443` | 3 scripts, 3 agents                        | Budget arithmetic and the ALLOW / HOLD / REJECT route in code; one agent writes the operator brief     |
| Recovery Verification | `gr_5f798d204bc22d14` | 3 scripts, 1 decision, 3 agents            | Stable-window arithmetic in code, a Jev decision on the evidence, one agent writes the closeout note   |

## How the work is split

- **Code where it can be code.** Citation checks (a quote must occur verbatim in its excerpt), budget and cap
  arithmetic, the stable-window computation, routing on those facts and the final JSON assembly are script steps: no
  model call, no cost, the same answer every time.
- **A decision where judgement is a yes/no.** Recovery asks Jev three booleans (stable window met, sign-off present,
  still breaching); a script turns them into the route.
- **Agents only where text is written.** Field extraction from manual excerpts, fault hypotheses and the operator
  briefs. Each agent sees only the fields wired into it.
- **A model per step.** Extraction and the briefs run on the graph's default model (GPT-6-Luna, the cheapest); the one
  step that ranks fault hypotheses from verified evidence (`propose_sufficient_triage`) is pinned to GPT-5.4 Mini;
  decisions run on Jev; scripts use no model. A dearer pin (GPT-6-Sol) was refused with HTTP 402: SERV estimates a
  run's worst-case cost before starting it, and that estimate exceeded the account balance although real runs cost
  about a cent.
- **One step fixed without regenerating.** The Spend graph's reject brief wrote minor units next to a currency code
  ("21,900 USD"); the goal of that one agent step was edited in the console and the same graph id now answers
  "USD 219.00 exceeds the cap of USD 185.00".

## What a graph may not do

A graph answer is a MODEL PROPOSAL with authority NONE, exactly like a single model call. The product re-validates the
diagnosis against the proposal schema, checks its binding to the incident and evidence revision, and re-opens every
citation against the stored document (`packages/evidence/src/reasoning/run.ts`). The Spend and Recovery graphs
recommend only: deterministic product code re-checks every number, a named human approves or signs off, and the
isolated broker stays the only process that can pay.

## Wiring

`ServGraphReasoningAdapter` (`packages/evidence/src/reasoning/serv-graph-adapter.ts`) implements the same reasoner port
as the chat-completions adapter: fixed SERV origin, the incident packet in `instructions`, a paused run resumed with
`previous_response_id` and `function_call_output` items. Graphs are offered only the read tools (`search_evidence`,
`get_asset_snapshot`).

## Recorded runs

- `evidence/journeys/j-2026-12-02-serv-graph-2/`: one real run of the diagnosis graph through the product's reasoning
  path over the published Dixell XR60CX manual. COMPLETED in one call; the product accepted the proposal; 3 citations
  re-opened and verified; journey gate document PASS and reasoning PASS. The other journey parts are NOT_RUN.
- `evidence/journeys/j-2026-12-02-serv-graph/`: the first attempt, REJECTED by the product (BINDING_MISMATCH). With the
  submit tool on offer, an agent step submitted a proposal of its own with placeholder ids, around the graph's code
  steps. Graphs are no longer offered that tool.
- The Spend and Recovery graphs were exercised with the sample inputs in `graphs/samples/` (every route) and, for
  Recovery, 24 simulated runs in the console. Their inputs are synthetic; they prove routing, not physical recovery.

## Known limits

- A citation that only `search_evidence` returned (not in the packet's excerpts) is dropped by the diagnosis graph's
  code steps, which inventory the packet only. That errs toward less evidence, never toward an unverified citation.
- The Recovery graph's telemetry script was corrected in the console after review (a single safe reading no longer
  counts as a stable window; samples later than `now` are ignored). `graphs/recovery.prompt.txt` states the corrected
  rule; the deployed step is the edited script, not a regeneration. With no usable sample the run fails closed (502).
- The prompt files are the text the graphs were generated from; steps edited in the console afterwards (one goal, one
  script, one model pin) are described here, and the console is the record of what is deployed.
- SERV accepts `max_output_tokens` on a graph run, but its pre-run cost estimate did not change with it.

An earlier generation of the diagnosis graph (`gr_38a7b2ffa1078569`) never ran: SERV inferred an untyped input schema
for it. The prompt now names the packet paths and the graph is generated with `graphs/diagnosis.input-schema.json`.
