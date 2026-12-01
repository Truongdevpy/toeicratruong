import { test, expect } from '@playwright/test';
import { loginAuditRole } from './auditLogin';


test.describe('Mock Tests Listening Transcript Guard @mock', () => {
  test('Part 1 and Part 2 do not expose spoken transcript during test taking', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await loginAuditRole(page, 'vip');

    await page.goto('/mock-tests?test=dau_crack-toeic-vol-3-test-04&mode=parts&parts=1%2C2%2C3%2C4%2C5%2C6%2C7');

    // Close any announcement modal if visible
    await page.waitForTimeout(1000);
    const closeBtn = page.locator('button:has-text("Đóng")').first();
    if (await closeBtn.isVisible().catch(() => false)) {
      await closeBtn.click();
      await page.waitForTimeout(300);
    }

    // Wait for Question 1 (Part 1)
    const card1 = await page.waitForSelector('#mock-question-card-1', { timeout: 15000 });
    expect(card1).toBeTruthy();

    const card1Text = await card1.innerText();
    expect(card1Text).not.toContain("skiing down the side of a mountain");
    expect(card1Text).not.toContain("hiking up a hill in the snow");
    expect(card1Text).not.toContain("gathering some wood for a fire");
    expect(card1Text).not.toContain("riding a bike on a path");
    expect(card1Text).toContain('(A)');
    expect(card1Text).toContain('(B)');
    expect(card1Text).toContain('(C)');
    expect(card1Text).toContain('(D)');

    // Navigate to Question 7 (Part 2)
    for (let i = 1; i < 7; i++) {
      const nextBtn = page.locator('button:has-text("Câu tiếp theo")');
      if (await nextBtn.isVisible()) {
        await nextBtn.click();
        await page.waitForTimeout(300);
      }
    }

    // Wait for Question 7 card (Part 2)
    const card7 = await page.waitForSelector('#mock-question-card-7', { timeout: 10000 });
    expect(card7).toBeTruthy();

    const card7Text = await card7.innerText();
    expect(card7Text).not.toContain("Why are you driving");
    expect(card7Text).not.toContain("Probably a rental car");
    expect(card7Text).not.toContain("attend a trade show");
    expect(card7Text).not.toContain("Around six in the morning");
    expect(card7Text).toContain('(A)');
    expect(card7Text).toContain('(B)');
    expect(card7Text).toContain('(C)');
  });
});
