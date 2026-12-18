// ASK-07 "Ask the cold room" (Burn The Chat) in the browser, against the seeded synthetic stack in replay mode (the
// default: no key, no model call). Four questions give four different OpenUI screens rendered by <Renderer>; every
// figure on them is the API's own value; the answer is labelled REPLAY; it offers no approve, pay, order or hold
// control; and its only action opens an existing incident section.
import { expect, test, type Page } from '@playwright/test';
import { apiGet, expectAccessible, manifest, signIn } from './support/fixtures.js';

test.describe.configure({ mode: 'serial' });

async function openAsk(page: Page, incidentId: string) {
  await page.getByRole('navigation', { name: 'Primary' }).getByRole('link', { name: 'Incidents' }).click();
  await page
    .getByRole('link', { name: `Open incident ${incidentId}` })
    .first()
    .click();
  await page.getByRole('navigation', { name: 'Incident sections' }).getByRole('link', { name: 'Ask' }).click();
  await expect(page.getByRole('region', { name: 'Ask the cold room' })).toBeVisible();
}

async function ask(page: Page, question: string) {
  const box = page.getByRole('textbox', { name: 'Question about this incident' });
  await box.fill(question);
  await page.getByRole('button', { name: 'Ask', exact: true }).click();
  const answer = page.getByRole('region', { name: 'Answer' });
  await expect(answer).toHaveAttribute('aria-busy', 'false');
  return answer;
}

test('ASK-07 four questions give four screens over API facts, labelled replay, with no command controls', async ({
  page,
}) => {
  const m = manifest();
  const inc = m.incidents.approval!;
  await signIn(page, 'operator');
  await openAsk(page, inc.incidentId);

  const failed = await ask(page, 'What failed?');
  // The code-built note sits right under the hero; the program's first block leads the detail column.
  await expect(failed.locator('[data-ask-component]:not([data-ask-component="Note"])').first()).toHaveAttribute(
    'data-ask-component',
    'FaultEvidence',
  );
  await expect(page.getByRole('status', { name: 'Answer mode' })).toContainText('REPLAY');
  // A clean render raises no "could not be shown" notice (react-lang reports [] when nothing failed).
  await expect(failed).not.toContainText('could not be shown');

  const stock = await ask(page, 'Is the stock safe?');
  const stockCard = stock.locator('[data-ask-component="StockSafety"]');
  await expect(stockCard).toBeVisible();
  await expect(stockCard).toContainText('ADVISORY');
  await expect(stockCard).toContainText('SIMULATED_INPUT');
  await expect(stock).not.toContainText('could not be shown');

  const plans = await apiGet<{ plans: { revision: number; actions: { amount: { amountMinor: string } | null }[] }[] }>(
    'operator',
    `/v1/incidents/${inc.incidentId}/plans`,
  );
  const cost = await ask(page, 'What will it cost?');
  const planCard = cost.locator('[data-ask-component="RecoveryPlanCard"]');
  await expect(planCard).toContainText('ADVISORY RANKING');
  const newest = [...plans.plans].sort((a, b) => b.revision - a.revision)[0]!;
  const priced = newest.actions.find((a) => a.amount !== null);
  if (priced) {
    const minor = priced.amount!.amountMinor;
    const major = `${minor.slice(0, -2) || '0'}.${minor.slice(-2).padStart(2, '0')}`;
    await expect(cost.locator('[data-ask-component="CostBreakdown"]')).toContainText(major);
  }

  const recovery = await apiGet<{ gate: { recovered: boolean } }>(
    'operator',
    `/v1/incidents/${inc.incidentId}/recovery`,
  );
  const close = await ask(page, 'Can we close?');
  const gate = close.locator('[data-ask-component="CloseoutGate"]');
  await expect(gate).toBeVisible();
  expect(recovery.gate.recovered).toBe(false);
  await expect(gate).toContainText(/not recovered/i);
  await expect(close).toContainText(/cannot close/i);

  // Generated UI never carries a command: no approve, pay, order, hold or purchase control in any answer.
  await expect(close.getByRole('button', { name: /approve|pay|order|hold|purchase|authori[sz]e/i })).toHaveCount(0);
  await expectAccessible(page, 'ask the cold room');

  // The only action navigates to an existing, fixed section.
  await gate.getByRole('link', { name: 'Open Verification' }).click();
  await expect(page).toHaveURL(new RegExp(`/incidents/${inc.incidentId}/verification$`));
  await expect(page.getByRole('region', { name: 'Recovery verification' })).toBeVisible();
});
