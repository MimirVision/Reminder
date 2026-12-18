import { expect, test, type Page } from '@playwright/test';

type Occ = { id: string; title: string; status: string; dueDate: string };
const occurrences = (page: Page) => page.evaluate(() => (JSON.parse(localStorage.getItem('ledger-demo-v1')!) as { occurrences: Occ[] }).occurrences);
const todayIn = (page: Page) => page.evaluate(() => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Oslo' }));
const open = (o: Occ) => o.status === 'todo' || o.status === 'in_progress' || o.status === 'waiting';

test('catch up goes through overdue work one key at a time, Back undoes, and the rest can be spread out', async ({ page }) => {
  await page.goto('/');
  const today = await todayIn(page);
  const overdue = (await occurrences(page)).filter((o) => open(o) && o.dueDate < today);
  expect(overdue.length).toBeGreaterThan(4);

  await page.getByRole('button', { name: 'Catch up' }).click();
  const dialog = page.getByRole('dialog', { name: 'Catch up' });
  await expect(dialog.getByText(`1 of ${overdue.length}`)).toBeVisible();
  const title = async () => (await dialog.locator('p.font-semibold').first().textContent())!;

  // D: done, with a message that can undo it.
  const first = await title();
  await page.keyboard.press('d');
  await expect(page.getByText(`Done: ${first}`)).toBeVisible();
  await expect(dialog.getByText(`2 of ${overdue.length}`)).toBeVisible();
  // Titles repeat across clients, so look at the overdue tasks that share it.
  const ids = new Set(overdue.filter((o) => o.title === first).map((o) => o.id));
  const mine = async () => (await occurrences(page)).filter((o) => ids.has(o.id));
  await expect.poll(async () => (await mine()).filter((o) => o.status === 'done').length).toBe(1);

  // Back puts it back and shows it again.
  await page.keyboard.press('ArrowLeft');
  await expect(dialog.getByText(`1 of ${overdue.length}`)).toBeVisible();
  await expect.poll(title).toBe(first);
  await expect.poll(async () => (await mine()).every(open)).toBe(true);

  // N: the next working day.
  await page.keyboard.press('n');
  await expect(page.getByText(/^Moved to /)).toBeVisible();
  await expect.poll(async () => (await mine()).filter((o) => o.dueDate > today).length).toBe(1);

  // S: skip, left as it was.
  const skipped = await title();
  await page.keyboard.press('s');
  await expect(dialog.getByText(`3 of ${overdue.length}`)).toBeVisible();

  // The rest is spread over the next working days.
  await dialog.getByRole('button', { name: `Spread the ${overdue.length - 2} left over 5 working days` }).click();
  await expect(dialog.getByRole('status')).toContainText('Gone through');
  await expect(dialog.getByRole('status')).toContainText(`${overdue.length - 1} moved · 1 left as they were`);
  await expect(page.getByText(/tasks spread over/)).toBeVisible();
  await expect.poll(async () => (await occurrences(page)).filter((o) => open(o) && o.dueDate < today).map((o) => o.title)).toEqual([skipped]);
  await dialog.getByRole('button', { name: 'Close', exact: true }).last().click();
  await expect(dialog).toBeHidden();

  // It is also in the command palette.
  await page.keyboard.press('Control+k');
  await page.getByRole('combobox', { name: 'Search' }).fill('catch up');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('dialog', { name: 'Catch up' }).getByText('1 of 1')).toBeVisible();
});
