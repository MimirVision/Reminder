import { expect, test, type Page } from '@playwright/test';

async function startSeason(page: Page) {
  await page.goto('/year-end');
  await page.getByRole('button', { name: /^Start the \d{4} season/ }).click();
  await expect(page.getByRole('region', { name: 'Clients and steps' })).toBeVisible();
}

test('the step board moves a client on with a tick, or several steps by dragging, and can undo', async ({ page }) => {
  await startSeason(page);
  await page.getByRole('tab', { name: 'Board' }).click();
  const board = page.getByRole('region', { name: 'Step board' });
  const columnOf = async (name: string) =>
    board.getByRole('group').filter({ has: page.getByText(name, { exact: true }) }).getAttribute('aria-label');

  const before = await columnOf('Bergsli Elektro AS');
  await board.getByRole('button', { name: /^Mark .* done for Bergsli Elektro AS$/ }).click();
  await expect(page.getByText(/^Bergsli Elektro AS: .* done$/)).toBeVisible();
  await expect.poll(() => columnOf('Bergsli Elektro AS')).not.toBe(before);

  const card = board.locator('li[draggable="true"]', { hasText: 'Granli Gartneri AS' });
  const start = await columnOf('Granli Gartneri AS');
  // Three columns on: the steps in between are marked done.
  await card.dragTo(board.getByRole('group', { name: /^Avsluttet:/ }));
  await expect(board.getByRole('group', { name: /^Avsluttet:/ }).getByText('Granli Gartneri AS')).toBeVisible();
  const toast = page.getByText(/^Granli Gartneri AS: .*, .* done$/);
  await expect(toast).toBeVisible();
  await toast.locator('..').getByRole('button', { name: 'Undo' }).click();
  await expect.poll(() => columnOf('Granli Gartneri AS')).toBe(start);
});

test('the wall screen shows the season without the app around it', async ({ page }) => {
  await startSeason(page);
  await page.goto('/year-end/wall');
  await expect(page.getByRole('heading', { name: /^Årsoppgjør \d{4}$/ })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Season progress' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Needs you now' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Where each client is' })).toContainText('Bergsli Elektro AS');
  await expect(page.getByRole('navigation', { name: 'Main' })).toHaveCount(0);
});

test('looking up an organisasjonsnummer sends only the number, fills in the client, and keeps no birth dates', async ({ page }) => {
  // Brønnøysundregistrene, faked with a fictional company.
  const asked: string[] = [];
  await page.route('https://data.brreg.no/**', (route) => {
    const url = route.request().url();
    asked.push(url);
    if (url.endsWith('/roller')) {
      return route.fulfill({ json: { rollegrupper: [
        { type: { kode: 'DAGL' }, roller: [{ type: { kode: 'DAGL' }, person: { fodselsdato: '1980-01-01', navn: { fornavn: 'Kari', etternavn: 'Fjell' } }, avregistrert: false }] },
        { type: { kode: 'STYR' }, roller: [{ type: { kode: 'LEDE' }, person: { fodselsdato: '1970-02-02', navn: { fornavn: 'Per', etternavn: 'Strand' } }, avregistrert: false }] },
      ] } });
    }
    return route.fulfill({ json: { navn: 'TINDE BYGG OG BÅT AS', organisasjonsform: { kode: 'AS', beskrivelse: 'Aksjeselskap' }, registrertIMvaregisteret: true,
      harRegistrertAntallAnsatte: true, antallAnsatte: 7, naeringskode1: { kode: '41.200', beskrivelse: 'Oppføring av bygninger' }, sisteInnsendteAarsregnskap: '2025', konkurs: false } });
  });
  await page.goto('/clients');
  await page.getByRole('button', { name: /New client|Add client/ }).first().click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Organisasjonsnummer').fill('812 345 672');
  await dialog.getByRole('button', { name: 'Look up' }).click();
  await expect(dialog.getByText('Kari Fjell')).toBeVisible();
  await expect(dialog.getByLabel('Name', { exact: true })).toHaveValue('Tinde Bygg og Båt AS');
  await dialog.getByRole('button', { name: 'Add client' }).click();
  await page.waitForURL(/\/clients\//);
  await expect(page.getByText('812 345 672')).toBeVisible();

  expect(asked.length).toBeGreaterThan(0);
  for (const url of asked) expect(url).toMatch(/^https:\/\/data\.brreg\.no\/enhetsregisteret\/api\/enheter\/812345672(\/roller)?$/);
  const saved = await page.evaluate(() => localStorage.getItem('ledger-demo-v1')!);
  expect(saved).not.toContain('1980-01-01');
  expect(saved).not.toContain('1970-02-02');
});

test('an invalid organisasjonsnummer is caught before anything is sent', async ({ page }) => {
  let asked = 0;
  await page.route('https://data.brreg.no/**', (route) => { asked++; return route.abort(); });
  await page.goto('/clients');
  await page.getByRole('button', { name: /New client|Add client/ }).first().click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Organisasjonsnummer').fill('812345678');
  await dialog.getByRole('button', { name: 'Look up' }).click();
  await expect(dialog.getByText(/valid organisasjonsnummer/)).toBeVisible();
  expect(asked).toBe(0);
});

test('the weekly review: prompted on Friday afternoon, slipped work moved to Monday, and the week marked reviewed', async ({ page }) => {
  await page.clock.install({ time: new Date('2026-12-18T14:00:00') });
  await page.goto('/');
  const prompt = page.getByRole('region', { name: 'Weekly review' });
  await expect(prompt).toContainText('Time for the weekly review');
  await prompt.getByRole('button', { name: 'Start review' }).click();
  await expect(page).toHaveURL(/\/review$/);
  await expect(page.getByRole('heading', { name: 'Weekly review', level: 1 })).toBeVisible();
  await expect(page.getByText(/^Week 51 · 14 Dec – 20 Dec/)).toBeVisible();

  const slipped = page.getByRole('list', { name: 'Due this week' });
  const first = slipped.getByRole('listitem').first();
  const title = (await first.getByRole('button').first().textContent())!.split(' · ')[0];
  await first.getByRole('button', { name: /^Move .* to Mon 21 Dec$/ }).click();
  await expect(page.getByText('Moved to Mon 21 Dec')).toBeVisible();
  await expect(page.getByRole('list', { name: 'Due next week' })).toContainText(title);

  await page.getByRole('button', { name: /^Move all \d+ to Mon 21 Dec$/ }).click();
  const moved = page.getByText(/^\d+ tasks? moved to Mon 21 Dec$/);
  await expect(moved).toBeVisible();
  await expect(page.getByText('Everything due this week is done.')).toBeVisible();
  await moved.locator('..').getByRole('button', { name: 'Undo' }).click();
  await expect(page.getByRole('list', { name: 'Due this week' })).toBeVisible();

  await page.getByRole('button', { name: 'Mark week 51 reviewed' }).click();
  await expect(page.getByText('Week 51 is reviewed.')).toBeVisible();
  await page.goto('/');
  await expect(page.getByRole('heading', { name: /Good (morning|afternoon|evening)/ })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Weekly review' })).toHaveCount(0);
});

test('G then W opens the weekly review, and older weeks can be looked back on', async ({ page }) => {
  await page.goto('/');
  await page.locator('body').click({ position: { x: 5, y: 5 } });
  await page.keyboard.press('g');
  await page.keyboard.press('w');
  await expect(page).toHaveURL(/\/review$/);
  await page.getByRole('button', { name: 'Previous week' }).click();
  await expect(page).toHaveURL(/\/review\?week=\d{4}-\d{2}-\d{2}$/);
  await expect(page.getByRole('button', { name: 'This week' })).toBeEnabled();
});
