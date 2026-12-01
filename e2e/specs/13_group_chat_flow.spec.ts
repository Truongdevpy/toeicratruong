import { test, expect } from '@playwright/test';

test.describe('Study Groups and Group Chat Flow', () => {
  test('opens chat modal, navigates to Nhóm học tab, browses groups, and enters group chat', async ({ page }) => {
    await page.goto('/');
    await page.waitForLoadState('domcontentloaded');

    // Dismiss announcement modal if present
    const closeNoticeBtn = page.locator('button:has-text("Đóng"), button[aria-label="Đóng thông báo"]').first();
    if (await closeNoticeBtn.isVisible({ timeout: 3500 }).catch(() => false)) {
      await closeNoticeBtn.click();
      await page.waitForTimeout(300);
    }

    // 1. Open Floating Chat button
    const supportBtn = page.getByRole('button', { name: /Mở trợ lý và tin nhắn|Mở tin nhắn toàn hệ thống/i });
    await expect(supportBtn).toBeVisible();
    await supportBtn.click();

    // If sub-menu opened, click "Tin nhắn cộng đồng"
    const communityChatBtn = page.getByRole('button', { name: /Tin nhắn cộng đồng/i });
    if (await communityChatBtn.isVisible({ timeout: 2000 }).catch(() => false)) {
      await communityChatBtn.click();
    }

    // 2. Verify ChatModal is open with 3 tabs
    const chatModal = page.getByRole('complementary', { name: /Cửa sổ Chat cộng đồng/i });
    await expect(chatModal).toBeVisible();

    const commTab = page.getByTestId('chat-tab-community');
    const groupsTab = page.getByTestId('chat-tab-groups');
    const friendsTab = page.getByTestId('chat-tab-friends');

    await expect(commTab).toBeVisible();
    await expect(groupsTab).toBeVisible();
    await expect(friendsTab).toBeVisible();

    // 3. Click on "Nhóm học" tab
    await groupsTab.click();

    // 4. Verify Group List view
    const searchInput = page.getByTestId('group-search-input');
    await expect(searchInput).toBeVisible();

    // Wait for groups to load from API
    const groupCards = page.locator('[data-testid^="study-group-card-"]');
    await expect(groupCards.first()).toBeVisible({ timeout: 10000 });
    const count = await groupCards.count();
    expect(count).toBeGreaterThan(0);

    // Verify online count is NOT shown on group cards
    const firstCard = groupCards.first();
    await expect(firstCard.locator('text=/\\d+\\s+online/i')).toHaveCount(0);

    // 5. Click to enter the first group chat
    const enterChatBtn = firstCard.getByRole('button', { name: /Vào chat nhóm|Xem trước/i });
    await expect(enterChatBtn).toBeVisible();
    await enterChatBtn.click();

    // 6. Verify inside Group Chat Room
    // Back button should appear in the header
    const backBtn = page.getByRole('button', { name: /Quay lại danh sách nhóm/i });
    await expect(backBtn).toBeVisible();

    // Messages area should be visible
    const messageBody = page.getByTestId('group-chat-messages');
    await expect(messageBody).toBeVisible();

    // Verify room header has no online count
    await expect(chatModal.locator('text=/\\d+\\s+online/i')).toHaveCount(0);

    // 7. Click Back button to return to Group List
    await backBtn.click();
    await expect(searchInput).toBeVisible();
  });
});
