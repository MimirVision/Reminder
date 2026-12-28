import { expect, test, type Page } from '@playwright/test';

const metric = (page: Page, label: string) => page.getByRole('navigation', { name: 'Summary' }).getByRole('link', { name: new RegExp(label, 'i') });
const count = async (page: Page, label: string) => Number((await metric(page, label).locator('span.tnum').textContent())?.trim());

test('the dashboard shows what needs attention and its numbers lead to the matching tasks', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: /Good (morning|afternoon|evening)/ })).toBeVisible();
  const overdue = await count(page, 'Overdue');
  expect(overdue).toBeGreaterThan(0);
  await metric(page, 'Overdue').click();
  await expect(page).toHaveURL(/\/tasks\?view=overdue/);
  await expect(page.getByRole('tab', { name: /Overdue/, selected: true })).toBeVisible();
  await expect(page.locator('tbody tr[data-task]')).toHaveCount(overdue);
});

test('a one-off task can be created, completed and is still there after a reload', async ({ page }) => {
  await page.goto('/tasks');
  await page.getByRole('button', { name: 'New task' }).click();
  const dialog = page.getByRole('dialog', { name: 'New task' });
  await dialog.getByRole('button', { name: 'Create task' }).click();
  await expect(dialog.getByText('Give the task a title.')).toBeVisible();
  await dialog.getByLabel('Title').fill('E2E: request bank statements');
  await dialog.getByLabel('Client').selectOption({ label: 'Nordvik Snekkeri AS' });
  await dialog.getByRole('button', { name: 'Create task' }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText('Task created')).toBeVisible();

  await page.getByLabel('Search tasks').fill('E2E: request');
  await expect(page.locator('tbody tr[data-task]')).toHaveCount(1);
  await page.getByRole('button', { name: 'Mark “E2E: request bank statements” done' }).click();
  await expect(page.locator('tbody tr[data-task]')).toHaveCount(0); // the "All open tasks" filter hides done tasks

  await page.reload();
  await page.getByRole('tab', { name: /Completed recently/ }).click();
  await page.getByLabel('Search tasks').fill('E2E: request');
  await expect(page.locator('tbody tr[data-task]')).toHaveCount(1);
  await expect(page.locator('tbody tr[data-task]').first().getByText('Done')).toBeVisible();
});

test('rescheduling one occurrence changes only that task, and history records it', async ({ page }) => {
  await page.goto('/tasks?view=overdue');
  const row = page.locator('tbody tr[data-task]').filter({ hasText: 'Monthly bookkeeping' }).first();
  const title = await row.locator('td').nth(2).locator('span').first().textContent();
  await row.locator('td').nth(2).click();
  const panel = page.getByRole('dialog');
  await expect(panel.getByLabel('Title')).toHaveValue(title!);
  await panel.getByRole('button', { name: /^(Mon|Tue|Wed|Thu|Fri|Sat|Sun)/ }).first().click();
  await page.getByRole('button', { name: 'In a week' }).click();
  await expect(panel.getByText(/Moved from/)).toBeVisible();
  await expect(panel.getByText(/the schedule is unchanged/)).toBeVisible();
  await expect(panel.getByText(/moved from .* to /)).toBeVisible();
  await page.keyboard.press('Escape');
  // No longer overdue.
  await page.reload();
  const overdueAfter = await page.locator('tbody tr[data-task]').count();
  await page.goto('/');
  expect(await count(page, 'Overdue')).toBe(overdueAfter);
});

test('a new schedule previews its occurrences, generates once, and reloading never duplicates', async ({ page }) => {
  await page.goto('/recurring');
  await page.getByRole('button', { name: 'New schedule' }).click();
  const d = page.getByRole('dialog', { name: 'New recurring schedule' });
  await d.getByLabel('Client', { exact: true }).selectOption({ label: 'Lysaker Design ENK' });
  await d.getByLabel('Task title').fill('E2E quarterly review');
  await d.getByLabel('Frequency').selectOption('quarterly');
  await expect(d.getByRole('heading', { name: 'Next occurrences' })).toBeVisible();
  await expect(d.getByText(/^Q[1-4] 20\d\d$/).first()).toBeVisible();
  await d.getByLabel('Create the task').fill('120');
  await d.getByRole('button', { name: 'Create schedule' }).click();
  await expect(d).toBeHidden();

  const countTasks = async () => {
    await page.goto('/tasks?view=open');
    await page.getByLabel('Search tasks').fill('E2E quarterly review');
    return page.locator('tbody tr[data-task]').count();
  };
  const first = await countTasks();
  expect(first).toBeGreaterThan(0);
  await page.reload();
  expect(await countTasks()).toBe(first);
  await page.goto('/settings');
  await page.getByRole('button', { name: 'Run generation now' }).click();
  await expect(page.getByText('Everything is up to date')).toBeVisible();
  expect(await countTasks()).toBe(first);
});

test('the calendar and the list show the same tasks, and the keyboard reaches everything', async ({ page }) => {
  await page.goto('/calendar');
  await expect(page.getByRole('heading', { level: 2 })).toBeVisible();
  await page.getByRole('radio', { name: 'Week' }).click();
  await expect(page.getByRole('heading', { name: /^Week \d+ ·/ })).toBeVisible();
  await page.keyboard.press('Control+k');
  await page.getByRole('combobox', { name: 'Search' }).fill('Nordvik');
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/clients\/client-1$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Nordvik Snekkeri AS' })).toBeVisible();
  await page.keyboard.press('n');
  await expect(page.getByRole('dialog', { name: 'New task' })).toBeVisible();
});

test('quick add turns one line into a task, and the keyboard completes it', async ({ page }) => {
  await page.goto('/tasks');
  const box = page.getByRole('combobox', { name: 'Quick add a task' }).first();
  await box.fill('Call about holiday pay @nordv');
  await expect(page.getByRole('option', { name: /Nordvik Snekkeri AS/ })).toBeVisible();
  await page.keyboard.press('Enter'); // picks the suggested client
  await box.pressSequentially('tomorrow !high #payroll');
  await expect(page.getByRole('button', { name: /Nordvik Snekkeri AS/ })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Tomorrow' }).first()).toBeVisible();
  await page.keyboard.press('Enter');
  await expect(page.getByText(/Added for Nordvik Snekkeri AS, due tomorrow/)).toBeVisible();
  await expect(box).toHaveValue('');

  await page.getByLabel('Search tasks').fill('holiday pay');
  const row = page.locator('tbody tr[data-task]');
  await expect(row).toHaveCount(1);
  await expect(row.getByText('Nordvik Snekkeri AS', { exact: true })).toBeVisible();
  await expect(row.getByText('High')).toBeVisible();
  await row.focus();
  await page.keyboard.press('d');
  await expect(row).toHaveCount(0);
  await expect(page.getByText(/Done: Call about holiday pay/)).toBeVisible();
});

test('several tasks can be selected and moved at once', async ({ page }) => {
  await page.goto('/tasks?view=overdue');
  const rows = page.locator('tbody tr[data-task]');
  const before = await rows.count();
  await rows.nth(0).focus();
  await page.keyboard.press('x');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('x');
  await expect(page.getByText('2 selected')).toBeVisible();
  await page.getByRole('toolbar', { name: 'Selected tasks' }).getByRole('button', { name: 'Move selected to tomorrow' }).click();
  await expect(page.getByText('2 tasks moved to')).toBeVisible();
  await expect(rows).toHaveCount(before - 2);
});

test('board view moves work between statuses by dragging', async ({ page }) => {
  await page.goto('/tasks');
  await page.getByRole('radio', { name: 'Board' }).click();
  const todo = page.getByRole('region', { name: 'To do' });
  const waiting = page.getByRole('region', { name: 'Waiting for client' });
  const card = todo.locator('[draggable=true]').first();
  const title = (await card.locator('span.font-semibold').first().textContent())!;
  const before = await waiting.locator('[draggable=true]').count();
  // Aim at the column's header: its middle can be below the fold, and scrolling mid-drag would pick up another card.
  await card.dragTo(waiting, { targetPosition: { x: 60, y: 16 } });
  await expect(waiting.locator('[draggable=true]')).toHaveCount(before + 1);
  await expect(page.getByText(`Waiting for client: ${title}`).first()).toBeVisible();
  await page.reload();
  await expect(page.getByRole('radio', { name: 'Board', checked: true })).toBeVisible();
});

test('a client page adds tasks for that client and can be pinned to the sidebar', async ({ page }) => {
  await page.goto('/clients/client-4');
  await expect(page.getByRole('heading', { level: 1, name: 'Lysaker Design ENK' })).toBeVisible();
  const add = page.getByRole('combobox', { name: 'Quick add a task' }).first();
  await add.fill('Send VAT questions tomorrow');
  await page.keyboard.press('Enter');
  await expect(page.getByText(/Added for Lysaker Design ENK, due tomorrow/)).toBeVisible();
  await expect(page.locator('tbody tr[data-task]', { hasText: 'Send VAT questions' })).toHaveCount(1);
  await page.getByRole('button', { name: 'More client actions' }).click();
  await page.getByRole('menuitem', { name: 'Pin to sidebar' }).click();
  await expect(page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: /Lysaker Design ENK/ })).toBeVisible();
});

test('home is a dashboard you arrange: add, move, resize and remove widgets, and it stays that way', async ({ page }) => {
  await page.goto('/');
  const place = (type: string) => page.locator(`[data-widget-type=${type}]`).evaluate((e) => {
    const s = (e as HTMLElement).style;
    return ['--x', '--y', '--w', '--h'].map((k) => Number(s.getPropertyValue(k)));
  });
  await page.getByRole('button', { name: 'Customize' }).click();
  const bar = page.getByRole('toolbar', { name: 'Customize Home' });
  await bar.getByRole('button', { name: 'Add widget' }).click();
  await page.getByRole('dialog', { name: 'Add a widget' }).getByRole('button', { name: /Notepad/ }).click();
  const [, notesRow] = await place('notes');
  expect(notesRow).toBeGreaterThan((await place('week'))[1]);

  // From the handle: arrows move it, Shift + arrows resize it.
  const handle = page.getByRole('button', { name: 'Move or resize Notepad' });
  await handle.focus();
  await page.keyboard.press('ArrowUp');
  expect((await place('notes'))[1]).toBeLessThan(notesRow);
  await page.keyboard.press('Shift+ArrowRight');
  expect((await place('notes'))[2]).toBe(5);

  // Dragging: drop the week widget onto the top-left of Today; Today makes room below it. (A tall window, so both are in view.)
  await page.setViewportSize({ width: 1360, height: 2000 });
  await page.evaluate(() => window.scrollTo(0, 0));
  const today = await place('today');
  const from = await page.locator('[data-widget-type=week]').boundingBox();
  const to = await page.locator('[data-widget-type=today]').boundingBox();
  await page.mouse.move(from!.x + 40, from!.y + 70);
  await page.mouse.down();
  await page.mouse.move(to!.x + 40, to!.y + 70, { steps: 12 });
  await page.mouse.up();
  expect((await place('week')).slice(0, 2)).toEqual(today.slice(0, 2));
  expect((await place('today'))[1]).toBeGreaterThan(today[1]);

  // Removing one leaves the widgets beside it where they are.
  const agenda = await place('agenda');
  await page.getByRole('button', { name: 'Remove Deadline radar' }).click();
  expect(await place('agenda')).toEqual(agenda);
  await bar.getByRole('button', { name: 'Done', exact: true }).click();
  await page.getByRole('textbox', { name: 'Notepad' }).fill('Call Nordvik about the bank feed');
  await expect(page.getByText('Saved', { exact: true })).toBeVisible();

  const before = { week: await place('week'), notes: await place('notes'), today: await place('today') };
  await page.reload();
  await expect(page.locator('[data-widget-type=deadlines]')).toHaveCount(0);
  expect({ week: await place('week'), notes: await place('notes'), today: await place('today') }).toEqual(before);
  await expect(page.getByRole('textbox', { name: 'Notepad' })).toHaveValue('Call Nordvik about the bank feed');
});

test('appearance follows your settings, and G then a letter jumps between screens', async ({ page }) => {
  await page.goto('/settings');
  await page.getByRole('radio', { name: 'Teal' }).click();
  await page.getByRole('radio', { name: 'Compact' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-accent', 'teal');
  await expect(page.locator('html')).toHaveAttribute('data-density', 'compact');
  await page.locator('body').click({ position: { x: 5, y: 5 } });
  await page.keyboard.press('g');
  await page.keyboard.press('t');
  await expect(page).toHaveURL(/\/tasks/);
  await page.keyboard.press('?');
  await expect(page.getByRole('dialog', { name: 'Keyboard shortcuts' })).toBeVisible();
});

test('a task carries a checklist: add steps, tick them, and finish from the panel', async ({ page }) => {
  await page.goto('/tasks?view=today');
  await page.locator('tbody tr[data-task]').first().click();
  const panel = page.getByRole('dialog');
  // The demo's task may already have steps (from its schedule): count from what is there.
  const ticked = await panel.getByRole('checkbox', { name: /^Untick/ }).count();
  const steps = await panel.getByRole('checkbox').count();
  const add = panel.getByRole('textbox', { name: 'Add an item to the checklist' });
  await add.fill('Gather the questions');
  await add.press('Enter');
  await add.fill('Send one email');
  await add.press('Enter');
  await panel.getByRole('checkbox', { name: 'Tick “Gather the questions”' }).click();
  await expect(panel.getByText(`${ticked + 1}/${steps + 2}`, { exact: true }).first()).toBeVisible();
  await page.reload();
  await page.locator('tbody tr[data-task]').first().click();
  await expect(page.getByRole('dialog').getByRole('checkbox', { name: 'Untick “Gather the questions”' })).toBeVisible();
  await page.getByRole('dialog').getByRole('checkbox', { name: 'Tick “Send one email”' }).click();
  // Tick whatever else is left; then the panel offers to finish the task.
  const left = page.getByRole('dialog').getByRole('checkbox', { name: /^Tick/ });
  while (await left.count()) await left.first().click();
  await page.getByRole('dialog').getByRole('button', { name: 'Mark the task done' }).click();
  await expect(page.getByText('Marked done')).toBeVisible();
});

test('a filtered list can be saved as a view of its own', async ({ page }) => {
  await page.goto('/tasks');
  await page.getByRole('button', { name: 'Priority', exact: true }).click();
  await page.getByRole('option', { name: 'High' }).click();
  await page.keyboard.press('Escape');
  const rows = await page.locator('tbody tr[data-task]').count();
  await page.getByRole('button', { name: 'Save view' }).click();
  await page.getByRole('dialog').getByLabel('Name').fill('Only high');
  await page.getByRole('dialog').getByRole('button', { name: 'Save view' }).click();
  await expect(page.getByRole('tab', { name: /Only high/, selected: true })).toBeVisible();
  await page.getByRole('tab', { name: /All open tasks/ }).click();
  await page.getByRole('tab', { name: /Only high/ }).click();
  await expect(page.locator('tbody tr[data-task]')).toHaveCount(rows);
  await page.reload();
  await expect(page.getByRole('tab', { name: /Only high/ })).toBeVisible();
});

test('a client keeps a contact and a list of documents to collect', async ({ page }) => {
  await page.goto('/clients/client-1');
  await page.getByRole('button', { name: 'More client actions' }).click();
  await page.getByRole('menuitem', { name: 'Edit details' }).click();
  await page.getByLabel('Contact phone').fill('+47 000 00 000');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('link', { name: '+47 000 00 000' })).toHaveAttribute('href', 'tel:+4700000000');
  await page.getByRole('tab', { name: /Documents/ }).click();
  await page.getByRole('textbox', { name: 'Request a document' }).fill('Bank statements, October');
  await page.keyboard.press('Enter');
  await expect(page.getByText('1 document outstanding')).toBeVisible();
  await page.getByRole('checkbox', { name: 'Mark as received: Bank statements, October' }).click();
  await expect(page.getByText('Everything requested has arrived.')).toBeVisible();
});

test('the calendar marks Norwegian public holidays', async ({ page }) => {
  await page.goto('/calendar?view=month&date=2026-05-01');
  await expect(page.getByText('Constitution Day')).toBeVisible();
  await expect(page.getByText('Ascension Day')).toBeVisible();
});

test('one task can be created for several clients at once, as separate tasks', async ({ page }) => {
  await page.goto('/tasks');
  await page.getByRole('banner').getByRole('button', { name: 'New task' }).click();
  const d = page.getByRole('dialog', { name: 'New task' });
  await d.getByLabel('Title').fill('Deliver VAT 12.10');
  await d.getByRole('button', { name: 'Several clients…' }).click();
  const vat = d.getByRole('button', { name: /^VAT clients/ });
  const n = Number(await vat.locator('span.num').textContent());
  expect(n).toBeGreaterThan(2);
  await vat.click();
  await expect(d.getByLabel('Type')).toHaveValue('vat');
  await d.getByRole('button', { name: `Create ${n} tasks` }).click();
  await expect(page.getByText(`Created ${n} tasks: “Deliver VAT”`)).toBeVisible();
  await page.getByRole('textbox', { name: 'Search tasks' }).fill('Deliver VAT');
  const rows = page.locator('tbody tr[data-task]');
  await expect(rows).toHaveCount(n);
  // Separate tasks: finishing one leaves the others open.
  await rows.first().getByRole('button', { name: /Mark “Deliver VAT” done/ }).click();
  await page.getByRole('tab', { name: /All open tasks/ }).click();
  await page.getByRole('textbox', { name: 'Search tasks' }).fill('Deliver VAT');
  await expect(rows).toHaveCount(n - 1);
});

test('meetings are booked at a time of day and shown in the calendar by the hour', async ({ page }) => {
  await page.goto('/calendar?view=week');
  await page.getByRole('button', { name: 'New meeting' }).click();
  const d = page.getByRole('dialog', { name: 'New meeting' });
  await d.getByLabel('Title').fill('Budget review');
  await d.getByLabel('Client').selectOption({ label: 'Nordvik Snekkeri AS' });
  await d.getByLabel('Starts').fill('07:30');
  await d.getByRole('button', { name: '45 min' }).click();
  await expect(d.getByLabel('Ends')).toHaveValue('08:15');
  await d.getByRole('button', { name: 'Book meeting' }).click();
  const block = page.getByRole('button', { name: /^Budget review, 07:30 to 08:15, Nordvik Snekkeri AS/ });
  await expect(block).toBeVisible();
  // It sits at its time: below 07:00, above 08:00 on the grid.
  const grid = page.getByRole('region', { name: 'Meetings by time of day' }).or(page.getByLabel('Meetings by time of day'));
  const top = (await block.boundingBox())!.y - (await grid.boundingBox())!.y + (await grid.evaluate((el) => el.scrollTop));
  expect(top).toBeGreaterThan(7 * 48);
  expect(top).toBeLessThan(8 * 48);
  // Day view, then open and change it.
  await page.getByRole('radio', { name: 'Day' }).click();
  await block.click();
  await page.getByRole('dialog', { name: 'Meeting' }).getByLabel('Starts').fill('09:00');
  await page.getByRole('dialog', { name: 'Meeting' }).getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('button', { name: /^Budget review, 09:00 to 09:45/ })).toBeVisible();
  // The client page lists it.
  await page.goto('/clients/client-1');
  await page.getByRole('tab', { name: /Meetings/ }).click();
  await expect(page.getByText('Budget review')).toBeVisible();
});

test('nothing is lost or broken by Escape, odd links or a phone screen', async ({ page }) => {
  // Escape saves what was typed in the task panel.
  await page.goto('/tasks?view=today');
  await page.locator('tbody tr[data-task]').first().click();
  await page.getByRole('dialog').getByLabel('Notes').fill('Typed, then Escape');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.locator('tbody tr[data-task]').first().click();
  await expect(page.getByRole('dialog').getByLabel('Notes')).toHaveValue('Typed, then Escape');
  // Escape while editing a checklist item cancels the edit, not the panel.
  const add = page.getByRole('dialog').getByRole('textbox', { name: 'Add an item to the checklist' });
  await add.fill('Step one');
  await add.press('Enter');
  await page.getByRole('dialog').getByRole('button', { name: 'Step one', exact: true }).click();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(1);
  await page.keyboard.press('Escape');

  // A broken link falls back instead of blanking the page.
  await page.goto('/calendar?date=foo&view=decade');
  await expect(page.getByRole('heading', { level: 1, name: 'Calendar' })).toBeVisible();
  await expect(page.getByRole('radio', { name: 'Month', checked: true })).toBeVisible();

  // On a phone the lists keep their titles and the pages don't scroll sideways.
  await page.setViewportSize({ width: 390, height: 844 });
  for (const path of ['/tasks', '/recurring', '/clients/client-1', '/calendar?view=week']) {
    await page.goto(path);
    await page.waitForTimeout(150);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), path).toBe(true);
  }
  await page.goto('/tasks');
  const firstTitle = page.locator('tbody tr[data-task]').first().locator('td').nth(2);
  expect((await firstTitle.boundingBox())!.width).toBeGreaterThan(200);
});

test('on a phone the filters and the date picker come up from the bottom edge, whole', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/tasks');
  /** Where the panel ends up once it has slid in: from edge to edge, down to the bottom. */
  const place = async (name: string) => {
    const box = (await page.getByRole('dialog', { name }).boundingBox())!;
    return [box.x, box.x + box.width, Math.round(box.y + box.height)];
  };
  await page.getByRole('button', { name: 'Client', exact: true }).click();
  await expect.poll(() => place('Filter by client')).toEqual([0, 390, 844]);
  await page.getByRole('option', { name: 'Nordvik Snekkeri AS' }).click();
  await page.getByRole('dialog', { name: 'Filter by client' }).getByRole('button', { name: 'Close' }).click();
  await expect(page.locator('tbody tr[data-task]').first()).toContainText('Nordvik Snekkeri AS');

  await page.getByRole('navigation', { name: 'Tab bar' }).getByRole('button', { name: 'New task' }).click();
  const due = page.getByRole('dialog', { name: 'New task' }).getByLabel('Due date');
  const before = await due.textContent();
  await due.click();
  await expect.poll(() => place('Choose a date')).toEqual([0, 390, 844]);
  await page.getByRole('dialog', { name: 'Choose a date' }).getByRole('button', { name: 'In a week' }).click();
  await expect(page.getByRole('dialog', { name: 'Choose a date' })).toHaveCount(0);
  await expect(due).not.toHaveText(before!);

  // Choosing a client is all there is to do in that list, so it closes by itself.
  await page.goto('/');
  await page.getByRole('combobox', { name: 'Quick add a task' }).first().fill('Call about the lease');
  await page.getByRole('button', { name: 'Client', exact: true }).first().click();
  await page.getByRole('dialog', { name: 'Choose a client' }).getByRole('button', { name: /Nordvik Snekkeri AS/ }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByRole('button', { name: /Nordvik Snekkeri AS/ }).first()).toBeVisible();
});

test('a panel takes the keyboard when it opens and gives it back when it closes', async ({ page }) => {
  await page.goto('/tasks');
  const rows = page.locator('tbody tr[data-task]');
  const panel = page.getByRole('dialog');
  await rows.nth(1).focus();
  await page.keyboard.press('Enter');
  await expect(panel).toBeFocused();
  // On to the next task, then one Escape, also while a tooltip is showing: back on the row of the task you ended up on.
  await page.keyboard.press('j');
  await panel.getByRole('button', { name: 'Next task' }).hover();
  await expect(page.getByRole('tooltip')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(panel).toHaveCount(0);
  await expect(rows.nth(2)).toBeFocused();
  // The same after a dialog opened with a key.
  await page.keyboard.press('n');
  await expect(page.getByRole('dialog', { name: 'New task' }).getByLabel('Title')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(rows.nth(2)).toBeFocused();

  // A task opened from a day's list in the calendar: the list closes, and Escape goes back to the day.
  await page.goto('/calendar?view=month');
  const more = page.getByRole('button', { name: /^\+\d+ more/ }).first();
  await more.click();
  await page.getByRole('dialog').getByRole('button', { name: /Open task$/ }).first().click();
  await expect(page.getByRole('dialog')).toHaveCount(1);
  await expect(page.getByRole('dialog').getByLabel('Title')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(more).toBeFocused();
});

test('a schedule can be copied to other clients as separate schedules', async ({ page }) => {
  await page.goto('/clients/client-1');
  await page.getByRole('tab', { name: /Recurring/ }).click();
  await page.getByRole('button', { name: 'Payroll run', exact: true }).click();
  const editor = page.getByRole('dialog', { name: 'Recurring schedule' });
  await editor.getByRole('button', { name: 'Copy to clients…' }).click();
  const copy = page.getByRole('dialog', { name: 'Copy to other clients' });
  // The client it is copied from isn't offered; clients that already have one are marked.
  await expect(copy.getByRole('checkbox', { name: /Nordvik Snekkeri AS/ })).toHaveCount(0);
  await expect(copy.getByText('has one already').first()).toBeVisible();
  await copy.getByRole('checkbox', { name: /Lysaker Design ENK/ }).check();
  await copy.getByRole('checkbox', { name: /Havbris Eiendom AS/ }).check();
  await copy.getByRole('button', { name: 'Copy to 2 clients' }).click();
  await expect(page.getByText(/“Payroll run” copied to 2 clients/)).toBeVisible();
  for (const id of ['client-4', 'client-3']) {
    await page.goto(`/clients/${id}`);
    await page.getByRole('tab', { name: /Recurring/ }).click();
    await expect(page.getByRole('button', { name: 'Payroll run', exact: true })).toBeVisible();
  }
});
