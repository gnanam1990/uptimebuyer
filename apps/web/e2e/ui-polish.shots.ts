// UI polish captures for docs/ui (before/after the Burn The Chat polish pass). Walks the main views and the Ask tab
// (empty state, the four demo questions, the empty-question error) at 1280x800 and 375x812 over the seeded SIMULATED
// harness in replay mode: no key, no model call. Navigation stays inside the app (the bearer token lives in memory
// only). Runs only through `playwright test -c playwright.shots.config.ts ui-polish`, never in `pnpm verify`.
import { mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { base, manifest, signIn } from './support/fixtures.js';

const repo = resolve(import.meta.dirname, '..', '..', '..');
const outDir = join(repo, 'docs', 'ui', process.env.UB_SHOTS_DIR ?? 'after');
const SIZES = [
  { label: '1280', width: 1280, height: 800 },
  { label: '375', width: 375, height: 812 },
];
const QUESTIONS = [
  ['21-ask-what-failed', 'What failed?'],
  ['22-ask-stock-safe', 'Is the stock safe?'],
  ['23-ask-cost', 'What will it cost?'],
  ['24-ask-can-close', 'Can we close?'],
] as const;

test.describe.configure({ mode: 'serial' });

async function settle(page: Page) {
  await expect(page.getByRole('main')).not.toContainText(/loading/i, { timeout: 30_000 });
  await page.waitForTimeout(400);
}

async function go(page: Page, path: string) {
  await page.evaluate((to) => {
    window.history.pushState({}, '', to);
    window.dispatchEvent(new PopStateEvent('popstate'));
  }, path);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await settle(page);
}

test('ui polish screenshots', async ({ browser }) => {
  test.setTimeout(600_000);
  mkdirSync(outDir, { recursive: true });
  const m = manifest();
  const approval = m.incidents.approval!;
  const recovered = m.incidents.recovered!;
  for (const s of SIZES) {
    const context = await browser.newContext({
      viewport: { width: s.width, height: s.height },
      reducedMotion: 'reduce',
    });
    const page = await context.newPage();
    const shot = async (name: string, fullPage = true) => {
      await page.screenshot({ path: join(outDir, `${name}-${s.label}.png`), fullPage, animations: 'disabled' });
    };

    await page.goto(base());
    await expect(page.getByRole('heading', { level: 1, name: 'Sign in to UptimeBuyer Operations' })).toBeVisible();
    await page.waitForTimeout(400);
    await shot('01-sign-in');

    await signIn(page, 'approver');
    await settle(page);
    await shot('02-command-center');
    await go(page, '/incidents');
    await shot('03-incident-register');
    await go(page, `/incidents/${approval.incidentId}`);
    await expect(page.getByRole('img', { name: /^Temperature chart/ })).toBeVisible();
    await shot('04-incident-overview');
    await go(page, `/incidents/${approval.incidentId}/evidence`);
    await shot('05-incident-evidence');
    await go(page, `/incidents/${approval.incidentId}/plan`);
    await shot('06-incident-plan');
    await go(page, `/incidents/${recovered.incidentId}/spend`);
    await shot('07-incident-spend');
    await go(page, `/incidents/${recovered.incidentId}/verification`);
    await shot('08-incident-verification');
    await go(page, `/incidents/${approval.incidentId}/timeline`);
    await shot('09-incident-timeline');
    await go(page, '/notifications');
    await shot('10-notifications');

    await go(page, `/incidents/${approval.incidentId}/ask`);
    await expect(page.getByRole('region', { name: 'Ask the cold room' })).toBeVisible();
    await shot('20-ask-empty');
    const box = page.getByRole('textbox', { name: 'Question about this incident' });
    for (const [name, q] of QUESTIONS) {
      await box.fill(q);
      await page.getByRole('button', { name: 'Ask', exact: true }).click();
      await expect(page.getByRole('region', { name: 'Answer' })).toHaveAttribute('aria-busy', 'false');
      await expect(page.locator('[data-ask-component]').first()).toBeVisible();
      await page.waitForTimeout(300);
      await shot(name);
    }
    await box.fill('   ');
    await page.getByRole('button', { name: 'Ask', exact: true }).click();
    await page.waitForTimeout(200);
    await shot('25-ask-error');

    await signIn(page, 'admin');
    await go(page, '/ledger');
    await shot('11-evidence-ledger');
    await go(page, '/policies');
    await shot('12-policies');
    await context.close();
  }
});
