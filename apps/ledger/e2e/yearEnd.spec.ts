import { expect, test } from '@playwright/test';

test('the year-end season: set up, planned, a step set by hand, kept after a reload, and shown on the client', async ({ page }) => {
  await page.goto('/year-end');
  await expect(page.getByRole('heading', { name: /^Set up årsoppgjøret for \d{4}$/ })).toBeVisible();
  // Last season's notes come back when the new one is set up.
  await expect(page.getByText(/Husk: Ny CNC-maskin/)).toBeVisible();

  await page.getByLabel('Include Vestheim Arkitekter AS').uncheck();
  await page.getByRole('button', { name: /^Start the \d{4} season/ }).click();
  await expect(page.getByRole('region', { name: 'How far the season has come' })).toBeVisible();
  await page.getByRole('tab', { name: /^Clients/ }).click();
  const matrix = page.getByRole('region', { name: 'Clients and steps' });
  await expect(matrix).toBeVisible();
  await expect(matrix.getByRole('button', { name: /^Vestheim/ })).toHaveCount(0);
  await expect(page.getByText(/Left out of this season: Vestheim Arkitekter AS/)).toBeVisible();

  await page.getByRole('button', { name: 'Plan the season' }).click();
  await expect(page.getByText(/^Planned \d+ clients/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Plan the season' })).toHaveCount(0);

  await matrix.getByRole('button', { name: 'Nordvik Snekkeri AS, Aksjonærregisteroppgave levert: To do' }).click();
  await page.getByRole('radiogroup', { name: 'State' }).getByRole('radio', { name: 'Done' }).click();
  await expect(matrix.getByRole('button', { name: 'Nordvik Snekkeri AS, Aksjonærregisteroppgave levert: Done' })).toBeVisible();
  await page.keyboard.press('Escape');

  await matrix.getByRole('button', { name: /Nordvik Snekkeri AS AS \d+ of \d+/ }).click();
  const panel = page.getByRole('dialog', { name: /Årsoppgjør \d{4}: Nordvik Snekkeri AS/ });
  await expect(panel.getByText('Husk fra i fjor')).toBeVisible();
  await expect(panel.getByText(/Ny CNC-maskin kjøpt i november/)).toBeVisible();
  // A note is kept however the panel is closed, also with the cursor still in it.
  await panel.getByLabel('This season').fill('Spør om leasing av varebil');
  await page.keyboard.press('Escape');
  await expect(panel).toHaveCount(0);
  await matrix.getByRole('button', { name: /Nordvik Snekkeri AS AS \d+ of \d+/ }).click();
  await expect(panel.getByLabel('This season')).toHaveValue('Spør om leasing av varebil');
  await page.keyboard.press('Escape');

  await page.reload();
  await expect(page.getByRole('region', { name: 'Clients and steps' }).getByRole('button', { name: 'Nordvik Snekkeri AS, Aksjonærregisteroppgave levert: Done' })).toBeVisible();

  await page.goto('/clients/client-1');
  await page.getByRole('tab', { name: 'Årsoppgjør' }).click();
  await expect(page.getByRole('link', { name: 'See the whole season' })).toBeVisible();
  await expect(page.getByText('Aksjonærregisteroppgave levert')).toBeVisible();
});

test('a client left out of the season can be added back from its page', async ({ page }) => {
  await page.goto('/year-end');
  await page.getByLabel('Include Vestheim Arkitekter AS').uncheck();
  await page.getByRole('button', { name: /^Start the \d{4} season/ }).click();
  await expect(page.getByRole('region', { name: 'Needs you now' })).toBeVisible();
  const id = await page.evaluate(() => (JSON.parse(localStorage.getItem('ledger-demo-v1')!) as { clients: { id: string; name: string }[] }).clients.find((c) => c.name === 'Vestheim Arkitekter AS')!.id);
  await page.goto(`/clients/${id}`);
  await page.getByRole('tab', { name: 'Årsoppgjør' }).click();
  await expect(page.getByText(/^Left out of the \d{4} season$/)).toBeVisible();
  await page.getByRole('button', { name: /^Add to the \d{4} season$/ }).click();
  await expect(page.getByRole('link', { name: 'See the whole season' })).toBeVisible();
});

test('the season’s tabs: deadlines in date order, clients as cards, the checklist by phase, notes and insights', async ({ page }) => {
  await page.goto('/year-end');
  await page.getByRole('button', { name: /^Start the \d{4} season/ }).click();
  await expect(page.getByRole('region', { name: 'Step by step' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Coming up' })).toBeVisible();

  // Deadlines: each step with who is left; a client opens its panel, and a step leads to the client list.
  await page.getByRole('tab', { name: /^Deadlines/ }).click();
  await expect(page.getByRole('group', { name: 'The season so far' })).toBeVisible();
  const deadlines = page.getByRole('region', { name: 'Deadlines' });
  const shareholders = deadlines.getByRole('article', { name: 'Aksjonærregisteroppgave levert' });
  await shareholders.getByRole('button', { name: 'Bergsli Elektro AS' }).click();
  await expect(page.getByRole('dialog', { name: /Årsoppgjør \d{4}: Bergsli Elektro AS/ })).toBeVisible();
  await page.keyboard.press('Escape');
  await shareholders.getByRole('button', { name: 'Show in the client list' }).click();
  await expect(page.getByRole('tab', { name: /^Clients/, selected: true })).toBeVisible();
  await expect(page.getByText(/Sorted by who still has\s+Aksjonær\s+left/)).toBeVisible();

  // Clients as cards, remembered.
  await page.getByRole('radio', { name: 'Cards' }).click();
  await expect(page.getByRole('region', { name: 'Clients and steps' }).getByRole('button', { name: /^Nordvik Snekkeri AS: \d+ of \d+ steps/ })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('radio', { name: 'Cards' })).toHaveAttribute('aria-checked', 'true');
  await page.getByRole('radio', { name: 'Table' }).click();

  // The checklist across clients: a phase cell opens the client, where ticking an item shows in the cell.
  await page.getByRole('tab', { name: /^Checklist/ }).click();
  const grid = page.getByRole('region', { name: 'Checklist by phase' });
  await grid.getByRole('button', { name: /^Nordvik Snekkeri AS, Planlegging: 0 of \d+ ticked$/ }).click();
  const sheet = page.getByRole('dialog', { name: /Årsoppgjør \d{4}: Nordvik Snekkeri AS/ });
  await sheet.getByRole('checkbox', { name: 'Oppdragsavtalen er gjennomgått' }).click();
  await page.keyboard.press('Escape');
  await expect(grid.getByRole('button', { name: /^Nordvik Snekkeri AS, Planlegging: 1 of \d+ ticked$/ })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Most often open' })).toBeVisible();

  // Notes: what last season said to remember.
  await page.getByRole('tab', { name: /^Notes/ }).click();
  await expect(page.getByRole('region', { name: 'From last year' })).toContainText('Ny CNC-maskin kjøpt i november');
  await page.getByLabel('Search the notes').fill('nothing like this');
  await expect(page.getByRole('region', { name: 'From last year' })).toContainText('Nothing matches.');

  // Insights: the pace against last season, with a table for screen readers.
  await page.getByRole('tab', { name: /^Insights/ }).click();
  await expect(page.getByRole('region', { name: 'Pace' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Against this day last year' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'By company form' })).toContainText('AS');
});

test('document lists: from the standard list or a pasted one, ticked off, asked for by email, and seen across clients', async ({ page }) => {
  // The email opens in the mail program: record the link instead.
  await page.addInitScript(() => {
    const click = HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click = function () { if (this.href.startsWith('mailto:')) (window as unknown as { mail: string }).mail = this.href; else click.call(this); };
  });
  await page.goto('/year-end');
  await page.getByRole('button', { name: /^Start the \d{4} season/ }).click();
  await page.getByRole('tab', { name: /^Documents/ }).click();
  const docs = page.getByRole('region', { name: 'Documents' });

  // A client with last year's list starts from it; one without starts from the standard list.
  await expect(docs.getByRole('button', { name: /^Nordvik Snekkeri AS: 0 of \d+ in$/ })).toBeVisible();
  await docs.getByRole('button', { name: /^Åsgard Helse AS: 0 of 0 in$/ }).click();
  await docs.getByRole('button', { name: /^Standard list \(\d+\)$/ }).click();
  await expect(page.getByText(/^Added \d+ documents from the standard list$/)).toBeVisible();
  const bank = docs.getByRole('checkbox', { name: /^Mark as in: Kontoutskrift eller saldobekreftelse/ });
  await bank.click();
  await expect(docs.getByRole('checkbox', { name: /^Mark as not in: Kontoutskrift eller saldobekreftelse/ })).toBeVisible();
  await expect(docs.getByText(/^1 of \d+ in place/)).toBeVisible();

  // What to ask for, from Tripletex's assistant: its list becomes the client's list. Your own work in its answer is
  // left out unless you tick it, and a line can be reworded before it goes on the list.
  await docs.getByRole('button', { name: 'Add documents' }).click();
  await page.getByRole('menuitem', { name: /From Tripletex’s assistant/ }).click();
  const dialog = page.getByRole('dialog', { name: 'What to ask Åsgard Helse AS for' });
  await expect(dialog.getByLabel('The question')).toContainText(/Jeg skal gjøre årsoppgjøret for \d{4}/);
  await dialog.getByLabel('The list').fill([
    'Her er dokumentasjonen du trenger for årsoppgjøret:',
    '',
    '| Konto | Kontonavn | Dokumentasjon | Hvem | Område |',
    '|---|---|---|---|---|',
    '| 2050 | Annen egenkapital | Avstemming av egenkapitalen | Regnskapsfører | Egenkapital |',
    '| 7140 | Reisekostnad | Reiseregninger for desember | Kunde | |',
    '| 1920 | Bankinnskudd | Be kunden om kontoutskrift per 31.12 (saldo 245 310,00) | | |',
  ].join('\n'));
  await expect(dialog.getByText(/^2 to ask for$/)).toBeVisible();
  await expect(dialog.getByRole('textbox', { name: 'Document 2' })).toHaveValue('Bankinnskudd: Kontoutskrift per 31.12');
  await dialog.getByRole('textbox', { name: 'Document 2' }).fill('Kontoutskrift for driftskontoen per 31.12');
  await dialog.getByText(/^Left out: 1 that looks like your own work/).click();
  await dialog.getByRole('checkbox', { name: 'Include: Annen egenkapital: Avstemming av egenkapitalen' }).check();
  await expect(dialog.getByText(/^2 to ask for · 1 of your own$/)).toBeVisible();
  // It takes the place of the standard list: the bank statement stands for the ticked-off one, and keeps its tick;
  // the rest of the standard list is taken off, unless you keep it.
  await expect(dialog.getByRole('radio', { name: 'Replace it' })).toBeChecked();
  await expect(dialog.getByText(/^Replaces “Kontoutskrift eller saldobekreftelse for alle bankkontoer per 31\.12\.\d{4}”, ticked off as in$/)).toBeVisible();
  await dialog.getByText(/^Not in the new list: \d+, all taken off$/).click();
  await dialog.getByRole('checkbox', { name: /^Keep: Protokoller fra styremøter/ }).check();
  await expect(dialog.getByText(/^2 to ask for · 1 of your own · 1 kept$/)).toBeVisible();
  await dialog.getByRole('button', { name: 'Replace the list' }).click();
  await expect(page.getByText('Åsgard Helse AS’s list is now these 3 documents, and 1 kept from before')).toBeVisible();
  // The account name and the documentation are read together; your own work is kept as yours.
  await expect(docs.getByText('Reisekostnad: Reiseregninger for desember')).toBeVisible();
  await expect(docs.getByRole('checkbox', { name: 'Mark as not in: Kontoutskrift for driftskontoen per 31.12' })).toBeVisible();
  await expect(docs.getByText('Saldo 245 310,00')).toBeVisible();
  await expect(docs.getByText('Annen egenkapital: Avstemming av egenkapitalen')).toBeVisible();
  await expect(docs.getByText(/^Protokoller fra styremøter/)).toBeVisible();
  await expect(docs.getByText(/^Kontoutskrift eller saldobekreftelse/)).toHaveCount(0);
  await expect(docs.getByText(/^Kundereskontro/)).toHaveCount(0);
  await expect(docs.getByText(/^1 of 4 in place/)).toBeVisible();

  // Asked for by email: the client's part of the list goes in the email, and each item is marked as asked.
  await docs.getByRole('button', { name: 'Ask by email' }).click();
  const wizard = page.getByRole('dialog', { name: 'Ask for the year-end documents' });
  await expect(wizard.getByLabel('Subject')).toHaveValue(/Årsoppgjøret for \d{4} – Åsgard Helse AS/);
  await expect(wizard.getByLabel('Email')).toHaveValue(/Reiseregninger for desember/);
  await expect(wizard.getByLabel('Email')).toHaveValue(/Protokoller fra styremøter/);
  await expect(wizard.getByLabel('Email')).not.toHaveValue(/Kontoutskrift for driftskontoen/);
  await expect(wizard.getByLabel('Email')).not.toHaveValue(/Avstemming av egenkapitalen/);
  await wizard.getByRole('button', { name: /^Open email/ }).click();
  await expect(wizard.getByText('Asked 1 client')).toBeVisible();
  expect(await page.evaluate(() => (window as unknown as { mail: string }).mail)).toMatch(/^mailto:.*Reiseregninger/);
  await wizard.getByText('Close', { exact: true }).click();
  await expect(docs.getByText(/^Waiting for \d+ · due \d+ \w+ \d{4}$/)).toBeVisible();

  // Every client without a list gets one in one go.
  await page.getByRole('button', { name: /^Make \d+ lists$/ }).click();
  await expect(page.getByText(/^Made document lists for \d+ clients$/)).toBeVisible();
  await expect(page.getByRole('radio', { name: /^No list 0$/ })).toBeVisible();

  // What's missing, across clients: ticking a client there marks its item as in, and it is kept after a reload.
  await page.getByRole('radio', { name: 'What’s missing' }).click();
  await page.getByLabel('Search the documents').fill('Reiseregninger');
  await docs.getByRole('checkbox', { name: 'Mark as in: Reisekostnad: Reiseregninger for desember, Åsgard Helse AS' }).click();
  await expect(page.getByText('In: Reisekostnad: Reiseregninger for desember · Åsgard Helse AS')).toBeVisible();
  await expect(docs.getByText('Nothing missing here.')).toBeVisible();
  await page.reload();
  await page.getByRole('radio', { name: 'By client' }).click();
  await docs.getByRole('button', { name: /^Åsgard Helse AS: 2 of \d+ in$/ }).click();
  await expect(docs.getByRole('checkbox', { name: 'Mark as not in: Reisekostnad: Reiseregninger for desember' })).toBeVisible();
});

test('a document deadline: two weeks or a date of your own, a follow-up task that reminds you, moves with the date and is done by itself', async ({ page }) => {
  await page.addInitScript(() => {
    const click = HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click = function () { if (!this.href.startsWith('mailto:')) click.call(this); };
  });
  type Snap = { clients: { id: string; name: string }[]; occurrences: { title: string; dueDate: string; status: string; clientId: string }[]; yearEnds: { clientId: string; year: number; data: { docsDueBy?: string; docsTaskId?: string } }[] };
  const snap = () => page.evaluate(() => JSON.parse(localStorage.getItem('ledger-demo-v1')!) as Snap);
  const task = async () => (await snap()).occurrences.find((o) => o.title === 'Follow up: year-end documents from Kystlys Regnskapsdata AS');

  await page.goto('/year-end');
  await page.getByRole('button', { name: /^Start the \d{4} season/ }).click();
  const year = Number((await page.getByRole('heading', { name: /^Årsoppgjør \d{4}$/ }).textContent())!.slice(-4));
  // Two Wednesdays that are still to come whenever this runs: well after 1 January, or after today once that has passed.
  const [own, later] = await page.evaluate((january) => {
    const day = 86_400_000;
    let at = Math.max(Date.parse(january), Date.now()) + 14 * day;
    while (new Date(at).getUTCDay() !== 3) at += day;
    return [at, at + 7 * day].map((t) => new Date(t).toISOString().slice(0, 10));
  }, `${year + 1}-01-01`);
  const shown = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
  await page.getByRole('tab', { name: /^Documents/ }).click();
  const docs = page.getByRole('region', { name: 'Documents' });
  await docs.getByRole('button', { name: /^Kystlys Regnskapsdata AS:/ }).click();
  await docs.getByRole('button', { name: /^From Tripletex’s assistant/ }).click();
  const importer = page.getByRole('dialog', { name: 'What to ask Kystlys Regnskapsdata AS for' });
  await importer.getByLabel('The list').fill('- Kontoutskrift per 31.12\n- Saldo på lånet per 31.12');
  await importer.getByRole('button', { name: 'Add and ask by email' }).click();

  // Asking: two weeks by default (from 1 January when asked before the year ends), or a date of your own.
  const wizard = page.getByRole('dialog', { name: 'Ask for the year-end documents' });
  const deadline = wizard.getByLabel('Deadline');
  expect(await deadline.inputValue()).toMatch(new RegExp(`^${year + 1}-`));
  await deadline.fill(own);
  await expect(wizard.getByRole('checkbox', { name: `Remind me on ${shown(own)} if anything is still missing` })).toBeChecked();
  await expect(wizard.getByLabel('Email')).toHaveValue(new RegExp(new Date(own).toLocaleDateString('nb-NO', { day: 'numeric', month: 'long', timeZone: 'UTC' })));
  await wizard.getByRole('button', { name: /^Open email/ }).click();
  await wizard.getByText('Close', { exact: true }).click();

  const due = docs.getByRole('group', { name: 'Deadline for the documents' });
  await expect(due).toContainText(`Due ${shown(own)}`);
  await expect(due.getByRole('button', { name: /^Reminder/ })).toBeVisible();
  await expect.poll(async () => (await task())?.dueDate).toBe(own);
  await expect(docs.getByText(`Waiting for 2 · due ${shown(own)}`)).toBeVisible();

  // A new date moves the reminder with it.
  await due.getByRole('button', { name: 'Change' }).click();
  await due.getByLabel('Deadline').fill(later);
  await due.getByRole('button', { name: 'Save' }).click();
  await expect(due).toContainText(`Due ${shown(later)}`);
  await expect.poll(async () => (await task())?.dueDate).toBe(later);

  // The reminder is a task like any other, and is done by itself once everything has come in.
  await due.getByRole('button', { name: /^Reminder/ }).click();
  await expect(page.getByRole('dialog').getByRole('textbox', { name: 'Title' })).toHaveValue('Follow up: year-end documents from Kystlys Regnskapsdata AS');
  await page.keyboard.press('Escape');
  await docs.getByRole('checkbox', { name: 'Mark as in: Kontoutskrift per 31.12' }).click();
  await docs.getByRole('checkbox', { name: 'Mark as in: Saldo på lånet per 31.12' }).click();
  await expect(page.getByText('Everything is in from Kystlys Regnskapsdata AS. Its follow-up task is done.')).toBeVisible();
  await expect.poll(async () => (await task())?.status).toBe('done');
  await expect(docs.getByRole('group', { name: 'Deadline for the documents' })).toHaveCount(0);
});


test('the saldobalanse: each account with a balance is matched to the list, and what nothing documents is added or marked as needing nothing', async ({ page }) => {
  await page.goto('/year-end');
  await page.getByRole('button', { name: /^Start the \d{4} season/ }).click();
  await page.getByRole('tab', { name: /^Documents/ }).click();
  const docs = page.getByRole('region', { name: 'Documents' });
  await docs.getByRole('button', { name: /^Fjellbris Kafé AS:/ }).click();
  await docs.getByRole('button', { name: 'Check the saldobalanse…' }).click();

  // A table copied from Tripletex: income and costs are left out, and so is an account at zero.
  const dialog = page.getByRole('dialog', { name: 'Saldobalanse for Fjellbris Kafé AS' });
  await dialog.getByLabel('The saldobalanse').fill([
    'Konto\tNavn\tInngående saldo\tUtgående saldo',
    '1460\tVarelager\t50 000,00\t64 000,00',
    '1920\tBankinnskudd\t120 000,00\t245 310,00',
    '1950\tSkattetrekkskonto\t3 000,00\t0,00',
    '2050\tAnnen egenkapital\t-200 000,00\t-250 000,00',
    '2220\tLån Sparebanken\t-150 000,00\t-120 000,00',
    '3000\tSalgsinntekt\t0,00\t-1 250 000,00',
  ].join('\n'));
  await expect(dialog.getByText(/^4 balance-sheet accounts with a balance · left out: 1 income and cost, 1 at zero$/)).toBeVisible();
  await dialog.getByRole('button', { name: 'Check 4 accounts' }).click();

  // The bank and the loan are on the standard list already; stock and equity are not.
  await expect(dialog.getByText(/^2 of 4 accounts with a balance covered$/)).toBeVisible();
  const without = dialog.getByRole('region', { name: 'Without documentation' });
  await expect(without.getByRole('listitem')).toHaveCount(2);
  await without.getByRole('listitem').filter({ hasText: 'Annen egenkapital' }).getByRole('button', { name: 'Needs nothing' }).click();
  await expect(page.getByText('2050 Annen egenkapital: needs nothing')).toBeVisible();
  await expect(dialog.getByRole('textbox', { name: 'Document for 1460' })).toHaveValue(/^Varetelling per 31\.12\.\d{4} for varelager/);
  await dialog.getByRole('textbox', { name: 'Document for 1460' }).fill('Varetelling per 31.12 med innkjøpspriser');
  await dialog.getByRole('button', { name: 'Add 1 to the list' }).click();
  await expect(dialog.getByText('Every account with a balance is documented or needs nothing.')).toBeVisible();
  await dialog.getByRole('button', { name: 'Close' }).last().click();

  // The list shows where the saldobalanse stands, kept after a reload; the new document is asked of the client.
  const strip = docs.getByRole('group', { name: 'Saldobalanse' });
  await expect(strip).toContainText('Every account with a balance is documented');
  await expect(docs.getByRole('checkbox', { name: 'Mark as in: Varetelling per 31.12 med innkjøpspriser' })).toBeVisible();
  await page.reload();
  await page.getByRole('radio', { name: 'By client' }).click();
  await expect(page.getByRole('radio', { name: /^Accounts without documents 0$/ })).toBeVisible();

  // Taking back "needs nothing" puts the account back among those without documentation, here and across clients.
  await docs.getByRole('button', { name: /^Fjellbris Kafé AS:/ }).click();
  await docs.getByRole('group', { name: 'Saldobalanse' }).getByRole('button', { name: 'Open' }).click();
  await dialog.getByText(/^Needs nothing \(1\)/).click();
  await dialog.getByRole('button', { name: 'Undo needs nothing: 2050' }).click();
  await expect(dialog.getByText(/^3 of 4 accounts with a balance covered$/)).toBeVisible();
  await dialog.getByRole('button', { name: 'Close' }).last().click();
  await expect(docs.getByRole('group', { name: 'Saldobalanse' })).toContainText('1 account with a balance but nothing on the list');
  await expect(page.getByRole('radio', { name: /^Accounts without documents 1$/ })).toBeVisible();
});

test('the ready-to-start queue: clients with everything in, most urgent first, started from the queue or the client', async ({ page }) => {
  // In January, when nobody's books are closed: in the summer the demo has clients whose accounts are done already.
  await page.clock.install({ time: new Date('2027-01-18T09:00:00') });
  await page.goto('/year-end');
  await page.getByRole('button', { name: /^Start the \d{4} season/ }).click();
  const queue = page.getByRole('region', { name: 'Ready to start' });
  await expect(queue.getByText(/^No client has everything in yet/)).toBeVisible();

  // Everything in from two clients: the audited one has the earlier closing target, so it comes first.
  await page.getByRole('tab', { name: /^Clients/ }).click();
  const matrix = page.getByRole('region', { name: 'Clients and steps' });
  for (const name of ['Nordvik Snekkeri AS', 'Brattli Transport AS']) {
    await matrix.getByRole('button', { name: `${name}, Dokumentasjon mottatt: To do` }).click();
    await page.getByRole('radiogroup', { name: 'State' }).getByRole('radio', { name: 'Done' }).click();
    await expect(matrix.getByRole('button', { name: `${name}, Dokumentasjon mottatt: Done` })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('radiogroup', { name: 'State' })).toHaveCount(0);
  }
  await expect(page.getByRole('radio', { name: /^Ready to start 2$/ })).toBeVisible();

  await page.getByRole('tab', { name: /^Overview/ }).click();
  const items = queue.getByRole('list', { name: 'Queue' }).getByRole('listitem');
  await expect(items).toHaveCount(2);
  await expect(items.nth(0)).toContainText('Brattli Transport AS');
  await expect(items.nth(0)).toContainText(/Closing target 15 Mar/);
  await expect(items.nth(1)).toContainText('Nordvik Snekkeri AS');

  // Started: out of the queue, and back with undo.
  await queue.getByRole('button', { name: 'Start Brattli Transport AS' }).click();
  await expect(page.getByText('Started Brattli Transport AS: the closing work is in progress')).toBeVisible();
  await expect(items).toHaveCount(1);
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(items).toHaveCount(2);
  await queue.getByRole('button', { name: 'Start Brattli Transport AS' }).click();
  await expect(items).toHaveCount(1);

  // The client's own season says where it is in the queue, and starts it too.
  await queue.getByRole('button', { name: 'Nordvik Snekkeri AS', exact: true }).click();
  const panel = page.getByRole('dialog', { name: /Årsoppgjør \d{4}: Nordvik Snekkeri AS/ });
  const banner = panel.getByRole('group', { name: 'Ready to start' });
  await expect(banner).toContainText('First in the queue of 1');
  await banner.getByRole('button', { name: 'Start the closing' }).click();
  await expect(banner).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(queue.getByText(/^No client has everything in yet/)).toBeVisible();

  // Kept after a reload: the closing step is in progress for both.
  await page.reload();
  await page.getByRole('tab', { name: /^Clients/ }).click();
  await expect(matrix.getByRole('button', { name: 'Brattli Transport AS, Regnskapet avsluttet: In progress' })).toBeVisible();
  await expect(matrix.getByRole('button', { name: 'Nordvik Snekkeri AS, Regnskapet avsluttet: In progress' })).toBeVisible();
});
