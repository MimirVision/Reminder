import { expect, test, type Page } from '@playwright/test';

async function startSeason(page: Page) {
  await page.goto('/year-end');
  await page.getByRole('button', { name: /^Start the \d{4} season/ }).click();
  await expect(page.getByRole('region', { name: 'Needs you now' })).toBeVisible();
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
  await expect(page.getByText(/^Week 51 · 14–20 Dec/)).toBeVisible();

  const slipped = page.getByRole('list', { name: 'Due this week' });
  const first = slipped.getByRole('listitem').first();
  const move = first.getByRole('button', { name: /^Move .* to Mon 21 Dec$/ });
  const title = (await move.getAttribute('aria-label'))!.replace(/^Move (.*) to Mon 21 Dec$/, '$1');
  await move.click();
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

test('the register against the recurring work: add a VAT schedule, hide a suggestion, end VAT when the register says so', async ({ page }) => {
  // Brønnøysundregistrene, faked with a fictional company: VAT registered, 7 employees; later out of the VAT register.
  let vat = true;
  await page.route('https://data.brreg.no/**', (route) => {
    if (route.request().url().endsWith('/roller')) return route.fulfill({ json: { rollegrupper: [] } });
    return route.fulfill({ json: { navn: 'TINDE BYGG OG BÅT AS', organisasjonsform: { kode: 'AS', beskrivelse: 'Aksjeselskap' }, registrertIMvaregisteret: vat,
      harRegistrertAntallAnsatte: true, antallAnsatte: 7, sisteInnsendteAarsregnskap: '2025', konkurs: false } });
  });
  await page.goto('/clients');
  await page.getByRole('button', { name: /New client|Add client/ }).first().click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Organisasjonsnummer').fill('812 345 672');
  await dialog.getByRole('button', { name: 'Look up' }).click();
  await expect(dialog.getByLabel('Name', { exact: true })).toHaveValue('Tinde Bygg og Båt AS');
  await dialog.getByRole('button', { name: 'Add client' }).click();
  await page.waitForURL(/\/clients\//);

  const card = page.getByRole('region', { name: 'Register and recurring work' });
  await expect(card).toContainText('Registered for VAT, but no VAT return is scheduled.');
  await expect(card).toContainText('7 employees registered, but no a-melding is scheduled.');
  await card.getByRole('button', { name: 'Add MVA-melding' }).click();
  await expect(page.getByText('Added MVA-melding for Tinde Bygg og Båt AS')).toBeVisible();
  await expect(card).not.toContainText('VAT return');
  await expect(page.getByRole('tab', { name: 'Recurring 1' })).toBeVisible();

  await card.getByRole('button', { name: 'Not needed' }).click();
  const hidden = page.getByText('Suggestion hidden for this client');
  await expect(card).toHaveCount(0);
  await hidden.locator('..').getByRole('button', { name: 'Undo' }).click();
  await expect(card).toContainText('no a-melding is scheduled');

  vat = false;
  await page.getByRole('button', { name: 'Refresh' }).click();
  await expect(card).toContainText('Not in Merverdiavgiftsregisteret, but “MVA-melding” still runs.');
  await card.getByRole('button', { name: 'End it today' }).click();
  await expect(page.getByText(/^Ended “MVA-melding” for Tinde Bygg og Båt AS\./)).toBeVisible();
  await expect(card).not.toContainText('MVA-melding');
  await expect(card).toContainText('no a-melding is scheduled');

  // Hidden for good: a refresh from the register keeps it hidden.
  await card.getByRole('button', { name: 'Not needed' }).click();
  await expect(card).toHaveCount(0);
  await page.getByRole('button', { name: 'Refresh' }).click();
  await expect(page.getByText('Updated from Enhetsregisteret')).toBeVisible();
  await expect(card).toHaveCount(0);
});

test('a profile change offers to cancel the tasks already made for steps that no longer apply', async ({ page }) => {
  await startSeason(page);
  await page.getByRole('button', { name: 'More season actions' }).click();
  await page.getByRole('menuitem', { name: 'Create tasks for the steps…' }).click();
  await page.getByRole('dialog').getByRole('button', { name: /^Create \d+ tasks$/ }).click();
  await expect(page.getByText(/^Created \d+ tasks for \d+ clients$/)).toBeVisible();

  await page.goto('/year-end?client=client-15');
  const sheet = page.getByRole('dialog');
  await expect(sheet).toContainText('Bergsli Elektro AS');
  const employees = sheet.getByRole('switch', { name: 'Ansatte' });
  await expect(employees).toHaveAttribute('aria-checked', 'true');
  await employees.click();
  const stray = sheet.getByRole('region', { name: 'Tasks for steps that no longer apply' });
  await expect(stray).toContainText('Sammenstillingsoppgaver');
  await expect(stray).toContainText('Lønn, no employees');
  await stray.getByRole('button', { name: 'Cancel it' }).click();
  const cancelled = page.getByText('Cancelled 1 task for steps that no longer apply');
  await expect(cancelled).toBeVisible();
  await expect(stray).toHaveCount(0);
  // Undo on the toast leaves the panel open.
  await cancelled.locator('..').getByRole('button', { name: 'Undo' }).click();
  await expect(stray).toBeVisible();
  await stray.getByRole('button', { name: 'Keep it' }).click();
  await expect(page.getByText(/^Kept 1 task\./)).toBeVisible();
  await expect(stray).toHaveCount(0);
});
