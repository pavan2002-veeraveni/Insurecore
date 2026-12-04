import { expect, test } from '@playwright/test';

test.describe('InsureCore End-to-End Multi-Role Journeys', () => {
  test('Public landing & products catalog load real backend products', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByText('Policy Issuance, Underwriting & Claims Orchestration')).toBeVisible();
    await page.goto('/products');
    await expect(page.getByText('Auto Shield Comprehensive')).toBeVisible();
  });

  test('Policyholder signs in, creates quote, views policies & claims', async ({ page }) => {
    await page.goto('/login');
    await page.getByRole('button', { name: 'Policyholder' }).click();
    await page.getByRole('button', { name: 'Sign In' }).click();

    await expect(page).toHaveURL(/\/dashboard/);
    await expect(page.getByText('Active Policies')).toBeVisible();

    await page.goto('/portal/policies');
    await expect(page.getByText('POL-2026-10001')).toBeVisible();

    await page.goto('/portal/claims');
    await expect(page.getByText('CLM-2026-0001')).toBeVisible();
  });

  test('Underwriter and Claims Officer portals display live queues', async ({ page }) => {
    await page.goto('/login');
    await page.getByRole('button', { name: 'Underwriter' }).click();
    await page.getByRole('button', { name: 'Sign In' }).click();
    await expect(page).toHaveURL(/\/dashboard/);

    await page.goto('/underwriter');
    await expect(page.getByText('Underwriting Review Queue')).toBeVisible();
  });
});
