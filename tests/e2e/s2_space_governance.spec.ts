import { execSync } from 'node:child_process';
import { expect, test } from '@playwright/test';

const RUN_ID = Date.now();
const OWNER_USER = {
  username: `s2_owner_${RUN_ID}`,
  email: `s2_owner_${RUN_ID}@homelab.local`,
  password: 'Password!1234',
};
const MEMBER_USER = {
  username: `s2_mem_${RUN_ID}`,
  email: `s2_mem_${RUN_ID}@homelab.local`,
  password: 'Password!1234',
};
const SPACE_SLUG = `s2-gov-${RUN_ID}`;

test.describe('Wave S2 Space Governance, Visibility, Join Requests & Inline Mod E2E', () => {
  test.afterAll(() => {
    try {
      execSync(
        `podman exec acad-postgres psql -U postgres -d acad_dev -c "DELETE FROM threads WHERE space_id IN (SELECT id FROM spaces WHERE slug = '${SPACE_SLUG}'); DELETE FROM spaces WHERE slug = '${SPACE_SLUG}'; DELETE FROM users WHERE username IN ('${OWNER_USER.username}', '${MEMBER_USER.username}'); SELECT reconcile_platform_counters();" && if [ -f deploy/seeds/003_voting_redis_seed.sh ]; then bash deploy/seeds/003_voting_redis_seed.sh; fi`,
        { stdio: 'pipe' },
      );
    } catch {
      // Best-effort cleanup
    }
  });

  test('Blank Creator creates RESTRICTED Space -> configures Governance -> Blank User sends Join Request -> Approved -> Inline Mod Pin & Cleanup', async ({
    browser,
  }) => {
    const contextOwner = await browser.newContext();
    const pageOwner = await contextOwner.newPage();
    const contextMember = await browser.newContext();
    const pageMember = await contextMember.newPage();

    // 1. Register blank Owner and create RESTRICTED Space via LeftSidebar modal
    await pageOwner.goto('/register');
    await pageOwner.locator('input[name="username"]').fill(OWNER_USER.username);
    await pageOwner.locator('input[name="email"]').fill(OWNER_USER.email);
    await pageOwner.locator('input[name="password"]').fill(OWNER_USER.password);
    await pageOwner.getByRole('button', { name: 'Đăng ký ngay' }).click();
    await expect(pageOwner).toHaveURL(/\/($|\?)/);

    await pageOwner.getByRole('button', { name: 'Tạo Space mới' }).click();
    const createDialog = pageOwner.getByRole('dialog', { name: 'Tạo không gian thảo luận mới' });
    await expect(createDialog).toBeVisible();
    await createDialog.getByPlaceholder('Kubernetes Architecture').fill(`Gov Lab ${RUN_ID}`);
    await createDialog.getByPlaceholder('k8s-arch').fill(SPACE_SLUG);
    await createDialog.locator('select').selectOption('RESTRICTED');
    await createDialog.getByRole('button', { name: 'Tạo không gian' }).click();

    await expect(pageOwner).toHaveURL(new RegExp(`/s/${SPACE_SLUG}`));
    await expect(pageOwner.getByTestId('space-header-card')).toContainText('RESTRICTED');

    // 2. Owner opens Space Governance Panel and saves bannedKeywords
    await pageOwner.getByTestId('space-governance-btn').click();
    const govModal = pageOwner.getByTestId('space-governance-modal');
    await expect(govModal).toBeVisible();
    await govModal.getByTestId('gov-banned-keywords-input').fill('forbidden_s2_phrase');
    await govModal.getByTestId('gov-save-settings-btn').click();
    await govModal.getByRole('button', { name: 'Đóng' }).first().click();

    // 3. Register blank Member and visit RESTRICTED space -> sees "Xin gia nhập"
    await pageMember.goto('/register');
    await pageMember.locator('input[name="username"]').fill(MEMBER_USER.username);
    await pageMember.locator('input[name="email"]').fill(MEMBER_USER.email);
    await pageMember.locator('input[name="password"]').fill(MEMBER_USER.password);
    await pageMember.getByRole('button', { name: 'Đăng ký ngay' }).click();
    await expect(pageMember).toHaveURL(/\/($|\?)/);

    await pageMember.goto(`/s/${SPACE_SLUG}`);
    await expect(pageMember.getByTestId('space-join-btn')).toContainText('Xin gia nhập');
    await pageMember.getByTestId('space-join-btn').click();
    const jrForm = pageMember.getByTestId('join-request-form');
    await expect(jrForm).toBeVisible();
    await jrForm.locator('input').fill('I run production clusters');
    await jrForm.getByRole('button', { name: 'Gửi đơn xin gia nhập' }).click();
    await expect(pageMember.getByTestId('space-join-btn')).toContainText('Đang chờ duyệt');

    // 4. Owner approves Member's join request via Governance -> Đơn xin gia nhập tab
    await pageOwner.getByTestId('space-governance-btn').click();
    await pageOwner.getByTestId('gov-tab-requests').click();
    await expect(pageOwner.getByTestId(`gov-join-request-${MEMBER_USER.username}`)).toBeVisible();
    await pageOwner.getByTestId(`approve-join-req-${MEMBER_USER.username}`).click();
    await govModal.getByRole('button', { name: 'Đóng' }).first().click();

    // 5. Member reloads /s/[slug] -> sees "Đã tham gia" & submits valid thread in locked space
    await pageMember.reload();
    await expect(pageMember.getByTestId('space-join-btn')).toContainText('Đã tham gia');
    await pageMember
      .getByTestId('space-header-card')
      .locator(`a[href="/submit?space=${SPACE_SLUG}"]`)
      .click();
    await expect(pageMember).toHaveURL(new RegExp(`/submit\\?space=${SPACE_SLUG}`));
    await expect(pageMember.getByTestId('locked-space-badge')).toContainText(`s/${SPACE_SLUG}`);

    const threadTitle = `Governed Member Post ${RUN_ID}`;
    await pageMember.locator('input[name="title"]').fill(threadTitle);
    await pageMember.locator('textarea[name="contentText"]').fill('Verified approved member post.');
    await pageMember.getByRole('button', { name: 'Đăng bài viết' }).click();
    await expect(pageMember).toHaveURL(/\/threads\/[0-9a-f-]+/);

    // 6. Owner opens /s/[slug], verifies Wave S3 Reddit Space Rail & Search Scope Chip, and pins thread inline as Space Creator
    await pageOwner.reload();
    await expect(pageOwner.getByTestId('search-scope-chip')).toContainText(`s/${SPACE_SLUG}`);
    await expect(pageOwner.getByTestId('right-rail-space-card')).toContainText(`s/${SPACE_SLUG}`);
    const postCard = pageOwner.locator('article').filter({ hasText: threadTitle }).first();
    await expect(postCard).toBeVisible();
    await postCard.locator('[data-testid^="space-mod-pin-"]').click();
    await expect(postCard).toContainText('Bỏ ghim');

    await contextOwner.close();
    await contextMember.close();
  });
});
