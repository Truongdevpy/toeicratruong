import { test, expect } from '@playwright/test';

test.describe('TopBar and Settings Modal Theme Toggle', () => {
  test('toggles dark and light mode from TopBar button directly', async ({ page }) => {
    await page.goto('/');
    await page.waitForLoadState('domcontentloaded');

    const html = page.locator('html');
    const themeBtn = page.getByTestId('theme-toggle-btn');
    await expect(themeBtn).toBeVisible();

    // Ensure initial light state
    if (await html.evaluate(el => el.classList.contains('dark'))) {
      await themeBtn.click();
      await expect(html).not.toHaveClass(/dark/);
    }

    // Click to toggle to dark mode
    await themeBtn.click();
    await expect(html).toHaveClass(/dark/);

    // Verify localStorage persistence
    const savedSettings = await page.evaluate(() => {
      return JSON.parse(localStorage.getItem('toeic_global_app_settings_v1') || '{}');
    });
    expect(savedSettings.theme).toBe('dark');

    // Click again to toggle back to light mode
    await themeBtn.click();
    await expect(html).not.toHaveClass(/dark/);
    const savedSettings2 = await page.evaluate(() => {
      return JSON.parse(localStorage.getItem('toeic_global_app_settings_v1') || '{}');
    });
    expect(savedSettings2.theme).toBe('light');
  });

  test('toggles theme from General Settings Modal', async ({ page }) => {
    await page.goto('/');
    await page.waitForLoadState('domcontentloaded');

    // Open settings modal via gear button
    const settingsBtn = page.getByRole('button', { name: /Cài đặt hệ thống|System Settings/i });
    await settingsBtn.click();

    // Verify modal is open and has theme buttons
    const darkBtn = page.getByTestId('theme-dark-btn');
    const lightBtn = page.getByTestId('theme-light-btn');
    await expect(darkBtn).toBeVisible();
    await expect(lightBtn).toBeVisible();

    // Click Dark Mode button
    await darkBtn.click();
    const html = page.locator('html');
    await expect(html).toHaveClass(/dark/);

    // Click Light Mode button
    await lightBtn.click();
    await expect(html).not.toHaveClass(/dark/);
  });
});
