import { expect, test } from '@playwright/test';

test('a new owner can create a tenant and an agent', async ({ page }) => {
  const suffix = Date.now().toString(36);

  await page.goto('/register');
  await page.getByLabel('Your name').fill('E2E Owner');
  await page.getByLabel('Work email').fill(`e2e-${suffix}@example.test`);
  await page.getByLabel('Organization name').fill(`E2E Organization ${suffix}`);
  await page.getByLabel('Password', { exact: true }).fill('CorrectHorse9!');
  await page.getByLabel('Confirm password').fill('CorrectHorse9!');
  await page.getByRole('button', { name: 'Create workspace' }).click();

  await expect(page).toHaveURL(/\/app$/);
  await expect(page.getByRole('heading', { name: 'Workspace overview' })).toBeVisible();

  await page.getByRole('navigation').getByRole('link', { name: 'Agents', exact: true }).click();
  await expect(page).toHaveURL(/\/app\/agents$/);
  await expect(page.getByRole('heading', { name: 'Agents' })).toBeVisible();
  await page.getByRole('button', { name: 'New agent' }).first().click();
  await page.getByLabel('Agent name').fill('E2E Support Agent');
  await page.getByRole('button', { name: 'Create agent' }).click();

  await expect(page.getByRole('heading', { name: 'E2E Support Agent' })).toBeVisible();
  await expect(page.getByText('Next: v2')).toBeVisible();
});
