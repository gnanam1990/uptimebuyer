// UI polish (Burn The Chat) layout checks over the seeded SIMULATED stack, replay mode, at 1280x800 and 375x812:
// the page never scrolls sideways; stat and queue tiles in one row have equal heights; an Ask answer leads with its
// hero (question, heading, incident state, mode badge), the code-built note sits right under it and before any detail
// block; and an empty question shows an alert while the ask bar stays usable.
import { expect, test, type Locator, type Page } from '@playwright/test';
import { manifest, signIn } from './support/fixtures.js';

const SIZES = [
  { label: '1280', width: 1280, height: 800 },
  { label: '375', width: 375, height: 812 },
];

async function noSidewaysScroll(page: Page, context: string) {
  const o = await page.evaluate(() => ({
    scroll: document.documentElement.scrollWidth,
    client: document.documentElement.clientWidth,
  }));
  expect(o.scroll, `${context}: page scrollWidth`).toBeLessThanOrEqual(o.client);
}

/** Tiles that share a row (same top within 1 px) have the same height within 1 px. */
async function equalRows(tiles: Locator, context: string) {
  const boxes = (await tiles.evaluateAll((els) =>
    els.map((el) => {
      const r = el.getBoundingClientRect();
      return { top: Math.round(r.top), height: r.height };
    }),
  )) as { top: number; height: number }[];
  expect(boxes.length, `${context}: tiles`).toBeGreaterThan(1);
  const rows = new Map<number, number[]>();
  for (const b of boxes) {
    const key = [...rows.keys()].find((t) => Math.abs(t - b.top) <= 1) ?? b.top;
    rows.set(key, [...(rows.get(key) ?? []), b.height]);
  }
  for (const [top, heights] of rows)
    expect(Math.max(...heights) - Math.min(...heights), `${context}: row at ${top}`).toBeLessThanOrEqual(1);
}

async function top(l: Locator): Promise<number> {
  return (await l.boundingBox())!.y;
}

test('UI-01 polished layout: no sideways scroll, even tiles, answer first', async ({ browser }) => {
  test.setTimeout(240_000);
  const inc = manifest().incidents.approval!;
  for (const s of SIZES) {
    const ctx = `${s.label}px`;
    const context = await browser.newContext({ viewport: { width: s.width, height: s.height } });
    const page = await context.newPage();
    await signIn(page, 'operator');
    await expect(page.getByTestId('count-assetsFresh')).toBeVisible();
    await expect(page.getByRole('main')).not.toContainText(/loading/i, { timeout: 30_000 });
    await noSidewaysScroll(page, `${ctx} command center`);
    await equalRows(page.locator('.fleet .stat'), `${ctx} fleet stats`);
    await equalRows(page.locator('.queue-item'), `${ctx} action queue`);

    await page
      .getByRole('link', { name: `Open incident ${inc.incidentId}` })
      .first()
      .click();
    await page.getByRole('navigation', { name: 'Incident sections' }).getByRole('link', { name: 'Ask' }).click();
    const panel = page.getByRole('region', { name: 'Ask the cold room' });
    await expect(panel).toBeVisible();
    const answer = page.getByRole('region', { name: 'Answer' });
    await expect(answer).toContainText('Pick a question above');

    await page.getByRole('button', { name: 'Ask', exact: true }).click();
    await expect(answer.getByRole('alert')).toContainText('Type a question first.');
    await expect(page.getByRole('textbox', { name: 'Question about this incident' })).toBeEnabled();

    for (const q of ['What failed?', 'Is the stock safe?', 'What will it cost?', 'Can we close?']) {
      await page.getByRole('button', { name: q }).click();
      await expect(answer).toHaveAttribute('aria-busy', 'false');
      const hero = answer.locator('.ask-hero');
      await expect(hero).toContainText(`You asked: ${q}`);
      await expect(hero.getByRole('status', { name: 'Answer mode' })).toContainText('REPLAY');
      const note = answer.locator('[data-ask-component="Note"]').first();
      const detail = answer.locator('[data-ask-component]:not([data-ask-component="Note"])').first();
      await expect(detail).toBeVisible();
      expect(await top(hero), `${ctx} ${q}: hero before note`).toBeLessThan(await top(note));
      expect(await top(note), `${ctx} ${q}: note before detail`).toBeLessThan(await top(detail));
      await expect(answer).not.toContainText('could not be shown');
      await noSidewaysScroll(page, `${ctx} ask ${q}`);
    }
    await context.close();
  }
});
