import { expect, test } from '@playwright/test';

const SHOT_DIR = '../../docs/screenshots';

test.describe('InsureCore Comprehensive Multi-Role E2E Journeys', () => {
  test('01. Public landing, about & products detail catalog load real backend data', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByText('Policy Issuance, Underwriting & Claims Orchestration')).toBeVisible();
    await page.screenshot({ path: `${SHOT_DIR}/01-landing.png`, fullPage: false });

    await page.goto('/about');
    await expect(page.getByText('About InsureCore')).toBeVisible();

    await page.goto('/products');
    await expect(page.getByText('Auto Shield Comprehensive')).toBeVisible();
    await page.getByRole('button', { name: 'View Coverages & Exclusions' }).first().click();
    await expect(page.getByText('Included & Optional Coverages')).toBeVisible();
    await expect(page.getByText('Policy Exclusions')).toBeVisible();
  });

  test('02. Policyholder signs in, explores quote wizard, policies, endorsements & claims', async ({ page }) => {
    await page.goto('/login');
    await page.getByRole('button', { name: 'Policyholder' }).click();
    await page.getByRole('button', { name: 'Sign In' }).click();

    await expect(page).toHaveURL(/\/dashboard/);
    await expect(page.getByText('Active Policies')).toBeVisible();
    await page.screenshot({ path: `${SHOT_DIR}/02-policyholder-dashboard.png`, fullPage: false });

    await page.goto('/portal/quotes');
    await expect(page.getByText('QT-2026-0001')).toBeVisible();

    await page.goto('/portal/policies');
    await expect(page.getByText('POL-2026-10001')).toBeVisible();

    await page.goto('/portal/claims');
    await expect(page.getByText('CLM-2026-0001')).toBeVisible();

    await page.goto('/portal/settlements');
    await expect(page.getByText('STL-2026-0001')).toBeVisible();
  });

  test('03. Agent workspace displays assigned customers and registration form', async ({ page }) => {
    await page.goto('/login');
    await page.getByRole('button', { name: 'Agent' }).click();
    await page.getByRole('button', { name: 'Sign In' }).click();
    await expect(page).toHaveURL(/\/dashboard/);

    await page.goto('/agent');
    await expect(page.getByText('Register & Assign New Customer')).toBeVisible();
    await expect(page.getByText('CUST-10001')).toBeVisible();
  });

  test('04. Underwriter queue displays applications and pending endorsements', async ({ page }) => {
    await page.goto('/login');
    await page.getByRole('button', { name: 'Underwriter' }).click();
    await page.getByRole('button', { name: 'Sign In' }).click();
    await expect(page).toHaveURL(/\/dashboard/);

    await page.goto('/underwriter');
    await expect(page.getByText('Underwriting Review Queue')).toBeVisible();
    await expect(page.getByText('Pending Policy Endorsements')).toBeVisible();
    await page.screenshot({ path: `${SHOT_DIR}/03-underwriter-portal.png`, fullPage: false });
  });

  test('05. Claims Officer workbench & Finance Officer portal load live queues', async ({ page }) => {
    await page.goto('/login');
    await page.getByRole('button', { name: 'Claims Officer' }).click();
    await page.getByRole('button', { name: 'Sign In' }).click();
    await expect(page).toHaveURL(/\/dashboard/);

    await page.goto('/claims-officer');
    await expect(page.getByText('Claims Officer Workbench')).toBeVisible();
    await expect(page.getByText('CLM-2026-0001')).toBeVisible();
    await page.screenshot({ path: `${SHOT_DIR}/04-claims-officer-workbench.png`, fullPage: false });

    await page.getByRole('button', { name: 'Sign Out' }).click();
    await expect(page).toHaveURL(/\/login/);

    await page.getByRole('button', { name: 'Finance Officer' }).click();
    await page.getByRole('button', { name: 'Sign In' }).click();
    await expect(page).toHaveURL(/\/dashboard/);

    await page.goto('/finance');
    await expect(page.getByText('Settlement Queue')).toBeVisible();
    await expect(page.getByText('Payment Ledger & Reconciliation')).toBeVisible();
  });

  test('06. Admin dashboard displays analytics charts, product/coverage governance & audit trail', async ({ page }) => {
    await page.goto('/login');
    await page.getByRole('button', { name: 'Admin' }).click();
    await page.getByRole('button', { name: 'Sign In' }).click();
    await expect(page).toHaveURL(/\/dashboard/);

    await page.goto('/admin');
    await expect(page.getByText('Claims Distribution by Status')).toBeVisible();
    await expect(page.getByText('Insurance Product Management')).toBeVisible();
    await expect(page.getByText('Coverage Definitions')).toBeVisible();
    await expect(page.getByText('User & Role Governance')).toBeVisible();
    await expect(page.getByText('Immutable Audit Trail')).toBeVisible();
    await page.screenshot({ path: `${SHOT_DIR}/05-admin-governance.png`, fullPage: false });
  });
});
