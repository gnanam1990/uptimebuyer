# UI polish pass (Burn The Chat)

Before and after captures of the operator console over the seeded SIMULATED harness, in replay mode (no key, no model
call), at 1280 x 800 and 375 x 812 CSS px. `before/` is `main` at 9bc2013; `after/` is the `ui/polish` branch. Both sets
come from `apps/web/e2e/ui-polish.shots.ts`:

```
pnpm build
UB_SHOTS_DIR=after DATABASE_URL=… pnpm --filter @uptimebuyer/web exec playwright test -c playwright.shots.config.ts ui-polish
```

The visual concept is unchanged: the cold-chain instrument from `docs/design/studio/BRIEF.md` (evaporator-blue cabinet,
cool steel canvas, backlit instruments). This pass fixes one bug and the card placement.

## What changed

- **Bug: false error under every Ask answer.** react-lang's `<Renderer>` calls `onError([])` when a program renders
  cleanly. The Ask tab treated any call as a failure, so "Part of this answer could not be shown" appeared under every
  answer. It now raises the notice only for a real error (`renderErrors.ts`, unit test ASK-09, e2e assertions).
- **Ask answers lead with the answer.** A small instrument plate (the hero) shows the question, the heading, the
  incident's own state and urgency, the latest reading and the REPLAY/LIVE badge. The code-built note sits directly
  under it. Detail blocks (evidence, stock safety, chart, plan, cost) fill the main column and summaries (incident,
  closeout gate) sit beside them at 1100 px and wider. Blocks are quiet sunken tiles, not cards inside the panel card.
- **Ask states.** A skeleton shaped like the answer while loading (`aria-busy`), a one-line empty state, an error
  `role="alert"` with Retry that keeps the last good answer, a character counter near the 500 limit. The input and
  the Ask button are the same 48 px height; the button stacks under the input on a phone. Example questions scroll
  inside their own row on a phone.
- **Command Center.** Fleet stat tiles are equal height in fixed columns (5 signal, 3 incident; 2 across on a phone)
  instead of wrapping one orphan tile per group. Active incidents and the action queue come before the asset table;
  at 1440 px the queue is a side column beside the incident table. The queue is four equal count tiles.
- **Long identifiers.** "Open incident" links show a middle-shortened id on one line (`inc_7be988ee…c1ae`); the full
  id stays in the accessible name and the tooltip. Freshness reason codes wrap at underscores, not between letters.
- **Forms.** Choice groups in command forms (for example the response deadline's event and reason) sit side by side
  at 1024 px and wider instead of leaving half the sheet empty.

## Checks

- `apps/web/e2e/ui-polish-layout.spec.ts` (UI-01): no sideways scroll at 1280 and 375, equal tile heights per row,
  hero before note before detail on all four demo questions, empty-question alert.
- `apps/web/test/ui-polish-tokens.test.ts`: WCAG AA contrast for the token pairs these views use.

## Not done

- No dark theme. The console is a deliberate single light theme (see `docs/design/REDESIGN.md`); a dark theme needs
  its own token pass and contrast review.
- The live-model path and its fallback badges were not captured: live mode needs a paid model key.
