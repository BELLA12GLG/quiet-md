import { test, type Page } from '@playwright/test';
import {
  ensureSidebar,
  expect,
  newBlankDoc,
  openApp,
  openDocMore,
  waitForSave,
} from './helpers';
import { closeDrawer, confirmAsk, freshEmail, needsSignIn, newCloudFolder, openSyncSettings, secondDevice, showTree, signIn, afterSignOut, cloudDoc, openCloudDoc, cliDevice } from './platform';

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
    if (await fold.waitFor({ state: 'visible', timeout: 3000 }).then(() => true, () => false)) {
      await fold.click();
      await b.getByTestId('elsewhere-row').filter({ hasText: '云端同步夹' }).getByTestId('elsewhere-open').click();
    }
    await expect(b.getByTestId('folder-row').filter({ hasText: '云端同步夹' })).toBeVisible({ timeout: 30_000 });
    await showTree(b);
    await expect(b.getByTestId('tree')).toContainText('云端同步夹');
    await b.context().close();
  });

  test('SY-005 多端实时同步（Live Feed）：A 端编辑实时推送到 B 端打开的页面', async ({ page, browser }) => {
    test.setTimeout(180_000);
    await openApp(page);
    needsSignIn(page);
    const email = freshEmail('sy5');
    await signIn(page, email);
    await newCloudFolder(page, '实时夹');
    await cloudDoc(page, '实时夹', '两端同看', '第一行');
    const b = await secondDevice(browser, page, email);
    await openCloudDoc(b, '实时夹', '两端同看');
    const bBody = b.locator('.q-root > .q-blocks').first();
    await expect(bBody).toContainText('第一行', { timeout: 60_000 });
    // A writes on; B, the page open, gets it without reopening (the account's live feed)
    await page.locator('.q-root > .q-blocks').first().click();
    await page.keyboard.press(process.platform === 'darwin' ? 'Meta+End' : 'Control+End');
    await page.keyboard.press('Enter');
    await page.keyboard.type('A 端新写的一句');
    await expect(bBody).toContainText('A 端新写的一句', { timeout: 60_000 });
    await b.context().close();
  });

  test('SY-006 并发编辑同段冲突：B 离线改的保留，两边各有一条记录', async ({ page, browser }) => {
    // web-sync tests.rs an_offline_edit_between_two_browsers_keeps_a_record, in two browsers: B keeps its
    // offline edit and has A's in a record; A is told its change was overwritten (reverse: 知道了 / 恢复我的).
    // Two browsers of one kind have one device name: told apart all the same (31354b39, 83aee4ef)
    test.setTimeout(240_000);
    await openApp(page);
    needsSignIn(page);
    const email = freshEmail('sy6');
    await signIn(page, email);
    await newCloudFolder(page, '冲突夹');
    await cloudDoc(page, '冲突夹', '冲突文档', '同一段原文');
    const b = await secondDevice(browser, page, email);
    await openCloudDoc(b, '冲突夹', '冲突文档');
    const aBody = page.locator('.q-root > .q-blocks').first();
    const bBody = b.locator('.q-root > .q-blocks').first();
    await expect(bBody).toContainText('同一段原文', { timeout: 60_000 });
    const append = async (p: Page, text: string) => {
      await p.locator('.q-root > .q-blocks').first().getByText('同一段原文').click();
      await p.keyboard.press('End');
      await p.keyboard.type(text);
    };
    // B offline edits the paragraph; A edits it online and that goes up
    await b.context().setOffline(true);
    await append(b, '，B 离线改');
    await b.waitForTimeout(2500);
    await append(page, '，A 在线改');
    await page.waitForTimeout(15_000);
    // B back online: it keeps its own, and A comes round to it
    await b.context().setOffline(false);
    await expect(bBody).toContainText('B 离线改', { timeout: 60_000 });
    // A's page, open all along, takes B's version in as it arrives (saved, its own was the base: docs.ts `saved`)
    await expect(aBody).toContainText('B 离线改', { timeout: 90_000 });
    await expect(aBody).not.toContainText('A 在线改');
    await expect(bBody).not.toContainText('A 在线改');
    // A's own version, written over by B's, kept in A's 版本历史 first (Store::keep_replaced, as the
    // desktop's objects::before_sync): a row there shows 「A 在线改」
    await openDocMore(page);
    await page.getByRole('menuitem', { name: /版本历史/ }).first().click();
    await expect(async () => {
      const rows = page.getByTestId('history-row');
      const n = await rows.count();
      let found = false;
      for (let i = 0; i < n && !found; i++) {
        await rows.nth(i).click();
        found = await page.getByTestId('history-view').getByText('A 在线改').first().isVisible().catch(() => false);
      }
      expect(found).toBe(true);
    }).toPass({ timeout: 30_000 });
    await page.getByTestId('history').getByRole('button', { name: '关闭' }).click();
    await expect(page.getByTestId('history')).toHaveCount(0, { timeout: 5_000 });
    // 设置 › 同步 › 待确认的改动: one record each, B's a pick (A's version waits), A's the reverse one
    const records = async (p: Page) => {
      await openSyncSettings(p);
      await expect(async () => {
        const go = p.getByTestId('sync-go-conflicts');
        if (!(await go.isVisible())) { await openSyncSettings(p); }
        await expect(go).toBeVisible({ timeout: 3_000 });
      }).toPass({ timeout: 60_000 });
      await p.getByTestId('sync-go-conflicts').click();
      const rows = p.getByTestId('conflict-row');
      await expect(rows).toHaveCount(1, { timeout: 15_000 });
      return rows.first();
    };
    const rb = await records(b);
    await expect(rb.getByTestId('conflict-mine')).toHaveText('保留这台设备的');
    await expect(rb.getByTestId('conflict-theirs')).toContainText(/^用 .+ 的$/);
    const ra = await records(page);
    await expect(ra.getByTestId('conflict-mine')).toHaveText('知道了');
    await expect(ra.getByTestId('conflict-theirs')).toHaveText('恢复我的');
    // the other side's version in B's record is A's: 用 <A> 的 puts it in the file
    await rb.getByTestId('conflict-theirs').click();
    await expect(b.getByTestId('conflict-row')).toHaveCount(0, { timeout: 15_000 });
    await openCloudDoc(b, '冲突夹', '冲突文档');
    await expect(bBody).toContainText('A 在线改', { timeout: 15_000 });
    await b.context().close();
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
    // staging is opt-in since 12-16 (as prod): an account is encrypted only once a device sets it up, so the
    // quiet CLI (cliDevice: `sync e2ee setup`) opts this one in first, as the desktop's 设置端到端加密 would
    await openApp(page);
    const email = freshEmail('sy10');
    const desk = await cliDevice(page, email);
    try {
      await signIn(page, email);
      await openSyncSettings(page);
      const link = page.getByTestId('sync-go-e2ee');
      // the web client holds no keys of its own first: its page says what E2EE is and which folders are
      // encrypted; the recovery code and the devices are the app's (e2ee.rs, its web status)
      await expect(link).toBeVisible({ timeout: 30_000 });
      await link.click();
      await expect(page.getByTestId('sync-e2ee-about')).toBeVisible();
      await expect(page.getByTestId('e2ee-state')).toBeVisible();
    } finally { desk.done(); }
  });

  test('SY-011 E2EE 新设备配对：4 位 SAS 验证码确认与 180 秒超时', async ({ page }) => {
    // 有密钥的「桌面」由 quiet 命令行扮演（cliDevice）；这个浏览器登录后自己请求加入，显示四位数，
    // 命令行 `allow` 显示同样四位、核对一致后允许。180 秒超时没测：要干等三分钟，由 crates/web-sync 的单测管
    test.setTimeout(150_000);
    await openApp(page);
    const email = freshEmail('sas');
    const desk = await cliDevice(page, email);
    try {
      await signIn(page, email);
      await openSyncSettings(page);
      const digits = page.getByTestId('e2ee-digits');
      const said = desk.allow(async () => { await expect(digits).toHaveText(/^\d{4}$/, { timeout: 60_000 }); return (await digits.textContent())!.trim(); });
      expect(await said).toContain('has the keys now');
      await expect(page.getByTestId('e2ee-asking')).toBeHidden({ timeout: 30_000 });
    } finally { desk.done(); }
  });

  test('SY-012 E2EE 使用恢复码或恢复密码在新设备恢复密钥', async ({ page }) => {
    // 恢复码由 quiet 命令行 `sync e2ee setup` 生成（同桌面「设置端到端加密」），这个浏览器用它找回密钥
    test.setTimeout(120_000);
    await openApp(page);
    const email = freshEmail('recover');
    const desk = await cliDevice(page, email);
    try {
      await signIn(page, email);
      await openSyncSettings(page);
      const card = page.getByTestId('e2ee-asking');
      await expect(card).toBeVisible({ timeout: 30_000 });
      await card.getByRole('button', { name: '输入恢复码…' }).click();
      // 错的先：「恢复码不对」
      await card.getByLabel('恢复码').fill('AAAA-BBBB-CCCC-DDDD-EEEE-FFFF-GGGG');
      await card.getByRole('button', { name: '找回' }).click();
      await expect(card).toContainText('恢复码不对', { timeout: 20_000 });
      await card.getByLabel('恢复码').fill(desk.code.toLowerCase().replace(/-/g, ' '));
      await card.getByRole('button', { name: '找回' }).click();
      await expect(card).toBeHidden({ timeout: 30_000 });
    } finally { desk.done(); }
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
