import { test } from '@playwright/test';
import {
  ensureSidebar,
  expect,
  newBlankDoc,
  openApp,
  waitForSave,
} from './helpers';
import { closeDrawer, confirmAsk, freshEmail, needsSignIn, newCloudFolder, openSyncSettings, secondDevice, showTree, signIn, afterSignOut } from './platform';

// 设置 › 同步 follows the desktop's page (src/cloud/ui/page.rs, its web branches); signed in, the
// tests sign in with the site's test sign-in (platform.ts), each its own account.
test.describe('同步和 E2EE (SY)', () => {
  test('SY-001 未登录时「设置 › 同步」展示 Quiet 账号与自建服务器入口 @smoke', async ({ page }) => {
    await openApp(page);
    await openSyncSettings(page);
    // page.rs signed out: what signing in gives, Google / Apple / 邮箱, and a server of one's own (own.rs)
    await expect(page.getByTestId('sync-signed-out')).toContainText('在你的所有设备上使用这些文件夹');
    await expect(page.getByTestId('sync-sign-in')).toBeVisible();
    await expect(page.getByTestId('sync-own-entry')).toBeVisible();
  });

  test('SY-002 未登录时本地 OPFS 文件夹正常编辑并提示仅存于本浏览器', async ({ page }) => {
    test.setTimeout(70_000);
    await openApp(page);
    await newBlankDoc(page, 'OPFS本地文档');
    await page.keyboard.type('仅存于本浏览器');
    await waitForSave(page, 1500);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.locator('.q-root').first().waitFor({ state: 'visible', timeout: 40_000 });
    await expect(page.locator('.q-root > .q-blocks').first()).toContainText('仅存于本浏览器');
    // and 设置 › 同步 lists the folder as this browser's (page.rs folder rows: 只在这个浏览器里，不同步)
    await openSyncSettings(page);
    await expect(page.getByTestId('folder-row').first()).toContainText('只在这个浏览器里');
  });

  test('SY-003 自建服务器连接入口：粘贴配对链接校验格式', async ({ page }) => {
    await openApp(page);
    await openSyncSettings(page);
    await page.getByTestId('sync-own-entry').click();
    await page.getByTestId('sync-own-link').fill('这不是链接');
    await page.getByTestId('sync-own-connect').click();
    // own.rs: the link's form is checked before anything is fetched
    await expect(page.getByTestId('sync-own-error')).toContainText('这不是连接链接');
    await expect(page.getByTestId('sync-settings')).toBeVisible();
  });

  test('SY-004 登录后新建云端文件夹并在多端同步', async ({ page, browser }) => {
    test.setTimeout(120_000);
    await openApp(page);
    needsSignIn(page);
    const email = freshEmail('sy4');
    await signIn(page, email);
    await newCloudFolder(page, '云端同步夹');
    const b = await secondDevice(browser, page, email);
    await openSyncSettings(b);
    // the other device opens the account's folders as it signs in; one it hasn't is among the cloud's
    // other folders, opened here from there (page.rs elsewhere_row)
    const fold = b.getByTestId('sync-fold-elsewhere');
    if (await fold.isVisible({ timeout: 3000 }).catch(() => false)) {
      await fold.click();
      await b.getByTestId('elsewhere-row').filter({ hasText: '云端同步夹' }).getByTestId('elsewhere-open').click();
    }
    await expect(b.getByTestId('folder-row').filter({ hasText: '云端同步夹' })).toBeVisible({ timeout: 30_000 });
    await showTree(b);
    await expect(b.getByTestId('tree')).toContainText('云端同步夹');
    await b.context().close();
  });

  test.fixme('SY-005 多端实时同步（Live Feed）：A 端编辑实时推送到 B 端打开的页面', async () => {
    // 双端登录已能自动化（platform.ts）；还差在云端文件夹里建文档并两端同时打开的步骤，下一轮补
  });

  test.fixme('SY-006 并发编辑同段冲突解决横幅（保留本地 / 用对方的 / 都保留）', async () => {
    // 「待确认的改动」页已有（sync-conflicts.tsx，按钮 conflict-mine / conflict-theirs / conflict-both）；
    // 造冲突要两端离线改同一段再先后上线，下一轮补
  });

  test('SY-007 同步设置 ›「云端空间」查看用量与清理旧历史/回收站', async ({ page }) => {
    test.setTimeout(90_000);
    await openApp(page);
    needsSignIn(page);
    await signIn(page, freshEmail('sy7'));
    await newCloudFolder(page, '空间测试夹');
    await page.getByTestId('sync-account-manage').click();
    // space.rs: the account's bar, 快速释放, each folder in the cloud
    await expect(page.getByTestId('sync-settings')).toHaveAttribute('data-sub', 'space');
    await expect(page.getByTestId('usage')).toBeVisible();
    await expect(page.getByTestId('sync-space-quick')).toBeVisible();
    await expect(page.getByTestId('space-folder').filter({ hasText: '空间测试夹' })).toBeVisible({ timeout: 20_000 });
    await page.getByTestId('space-folder').filter({ hasText: '空间测试夹' }).getByText('空间测试夹').click();
    await expect(page.getByTestId('space-list')).toBeVisible();
  });

  test('SY-008 同步设置 ›「已登录设备」查看与全部退出登录', async ({ page }) => {
    test.setTimeout(90_000);
    await openApp(page);
    needsSignIn(page);
    await signIn(page, freshEmail('sy8'));
    await openSyncSettings(page);
    await page.getByTestId('sync-go-devices').click();
    await expect(page.locator('[data-testid="device-row"][data-current]')).toBeVisible({ timeout: 15_000 });
    await page.getByTestId('sync-sign-out-everywhere').click();
    await confirmAsk(page);
    await afterSignOut(page);
    await openSyncSettings(page);
    await expect(page.getByTestId('sync-signed-out')).toBeVisible();
  });

  test('SY-009 同步设置 ›「导出云端数据」打包下载全部云端笔记', async ({ page }) => {
    test.setTimeout(90_000);
    await openApp(page);
    needsSignIn(page);
    await signIn(page, freshEmail('sy9'));
    await newCloudFolder(page, '导出测试夹');
    await page.getByTestId('sync-go-export').click();
    await expect(page.getByTestId('sync-export-state')).toContainText('打包成一个 zip');
    await page.getByTestId('sync-export-false').click();
    // page.rs data(): packing, then 下载 (the server's job may take its time)
    await expect(page.getByTestId('sync-export-state')).not.toContainText('打包成一个 zip', { timeout: 20_000 });
  });

  test('SY-010 E2EE 端到端加密：查看加密状态与恢复码', async ({ page }) => {
    test.setTimeout(90_000);
    await openApp(page);
    needsSignIn(page);
    await signIn(page, freshEmail('sy10'));
    await openSyncSettings(page);
    const link = page.getByTestId('sync-go-e2ee');
    // the web client holds no keys of its own first: its page says what E2EE is and which folders are
    // encrypted; the recovery code and the devices are the app's (e2ee.rs, its web status)
    test.skip(!(await link.isVisible().catch(() => false)), '这个账号没开端到端加密');
    await link.click();
    await expect(page.getByTestId('sync-e2ee-about')).toBeVisible();
    await expect(page.getByTestId('e2ee-state')).toBeVisible();
  });

  test.fixme('SY-011 E2EE 新设备配对：4 位 SAS 验证码确认与 180 秒超时', async () => {
    // 网页端不能允许新设备（src/cloud/e2ee.rs hold 是 cfg(not wasm)），要桌面端在场
  });

  test.fixme('SY-012 E2EE 使用恢复码或恢复密码在新设备恢复密钥', async () => {
    // 需要已开启 E2EE 的账号与有效恢复码（恢复码只在桌面端生成）
  });

  test('SY-013 侧栏同步状态指示器（同步中旋转 / 离线云斜线 / 需处理黄点）', async ({ page, context }) => {
    test.setTimeout(90_000);
    await openApp(page);
    needsSignIn(page);
    await signIn(page, freshEmail('sy13'));
    await newCloudFolder(page, '指示器测试夹');
    await showTree(page);
    const heading = page.getByTestId('root-heading').filter({ hasText: '指示器测试夹' });
    // sidebar.rs: up to date, no mark
    await expect(heading.getByTestId('sync-mark')).toHaveCount(0, { timeout: 20_000 });
    await context.setOffline(true);
    await page.evaluate(() => window.dispatchEvent(new Event('offline')));
    await expect(heading.getByTestId('sync-mark')).toHaveAttribute('data-state', 'offline', { timeout: 15_000 });
    await context.setOffline(false);
    await page.evaluate(() => window.dispatchEvent(new Event('online')));
    await expect(heading.getByTestId('sync-mark')).toHaveCount(0, { timeout: 30_000 });
    await closeDrawer(page);
  });

  test.skip('SY-014 桌面端「镜像到 Git 仓库」单向推送（带钥匙串令牌）', async () => {
    // 桌面专用功能，依赖系统钥匙串存储 Git Token 且浏览器受 CORS/本地 Git 限制
  });
});
