import { expect, test } from '@playwright/test';

test('the year-end season: set up, planned, a step set by hand, kept after a reload, and shown on the client', async ({ page }) => {
  await page.goto('/year-end');
  await expect(page.getByRole('heading', { name: /^Set up årsoppgjøret for \d{4}$/ })).toBeVisible();
  // Last season's notes come back when the new one is set up.
  await expect(page.getByText(/Husk: Ny CNC-maskin/)).toBeVisible();

  await page.getByLabel('Include Vestheim Arkitekter AS').uncheck();
  await page.getByRole('button', { name: /^Start the \d{4} season/ }).click();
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
  await expect(page.getByRole('region', { name: 'Clients and steps' })).toBeVisible();
  const id = await page.evaluate(() => (JSON.parse(localStorage.getItem('ledger-demo-v1')!) as { clients: { id: string; name: string }[] }).clients.find((c) => c.name === 'Vestheim Arkitekter AS')!.id);
  await page.goto(`/clients/${id}`);
  await page.getByRole('tab', { name: 'Årsoppgjør' }).click();
  await expect(page.getByText(/^Left out of the \d{4} season$/)).toBeVisible();
  await page.getByRole('button', { name: /^Add to the \d{4} season$/ }).click();
  await expect(page.getByRole('link', { name: 'See the whole season' })).toBeVisible();
});
