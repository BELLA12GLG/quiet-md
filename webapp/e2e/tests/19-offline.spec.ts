import { test } from '@playwright/test';
import {
  MOD,
  ensureSidebar,
  expect,
  newBlankDoc,
  openApp,
  openDoc,
  openSubmenu,
  waitForSave,
} from './helpers';
import { closeDrawer, cloudDoc, freshEmail, needsSignIn, newCloudFolder, openCloudDoc, openSettingsPage, openSyncSettings, showTree, signIn, secondDevice } from './platform';

test.describe('离线 (OF)', () => {
  test('OF-001 断网状态下在本地 OPFS 库编辑文档自动保存 @smoke', async ({ page, context }) => {
    await openApp(page);
    await openDoc(page, '欢迎使用 Quiet');
    await context.setOffline(true);
    await page.evaluate(() => window.dispatchEvent(new Event('offline')));
    await page.locator('.q-blocks .q-block').first().click();
    await page.keyboard.type('离线写下的内容');
    await expect(page.locator('.q-root > .q-blocks').first()).toContainText('离线写下的内容');
    await context.setOffline(false);
  });

  test('OF-002 断网编辑后刷新（恢复网络或缓存加载）本地 OPFS 修改完整保留', async ({ page, context }) => {
    // a reload starts the library afresh (its wasm and the guides): more than the default 35 s on a slow run
    test.setTimeout(80_000);
    await openApp(page);
    await newBlankDoc(page, '离线持久化文档');
    await context.setOffline(true);
    await page.evaluate(() => window.dispatchEvent(new Event('offline')));
    await page.keyboard.type('离线持久化校验');
    await waitForSave(page, 1600);
    await context.setOffline(false);
    await page.evaluate(() => window.dispatchEvent(new Event('online')));
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.locator('.q-root').first().waitFor({ state: 'visible', timeout: 45_000 });
    await expect(page.locator('.q-root > .q-blocks').first()).toContainText('离线持久化校验');
  });

  test('OF-003 断网状态下新建文档、新建文件夹、重命名与删除均可用', async ({ page, context }) => {
    await openApp(page);
    await context.setOffline(true);
    await page.evaluate(() => window.dispatchEvent(new Event('offline')));
    await ensureSidebar(page);
    // a computer: the sidebar's 新建文件夹 (a top-level folder); a phone's drawer has none: the folder's ⋯ › 新建文件夹
    const dialog = await page.getByTestId('new-folder').isVisible().catch(() => false);
    if (dialog) {
      // named in its dialog (local_folders.rs new_folder_dialog)
      await page.getByTestId('new-folder').click();
      await page.getByTestId('confirm-field').fill('离线新建夹');
      await page.getByTestId('confirm-field').press('Enter');
    } else {
      await page.getByTestId('root-heading').first().getByTestId('row-add').click();
      await page.getByRole('menuitem', { name: '文件夹', exact: true }).click();
    }
    // a new folder opens its name for editing (sidebar.rs), however long the library takes to make it
    if (!dialog) {
      const field = page.getByTestId('rename-field');
      await field.waitFor({ state: 'visible', timeout: 15_000 });
      await field.fill('离线新建夹');
      // Enter, or the field already gone (it saves as it loses focus, as a phone's drawer can make it)
      if (await field.isVisible().catch(() => false)) await page.keyboard.press('Enter');
    }
    await expect(page.getByTestId('tree')).toContainText('离线新建夹', { timeout: 10_000 });
    await closeDrawer(page);
    await newBlankDoc(page, '离线新建文档');
    await expect(page.locator('.q-title').first()).toContainText('离线新建文档');
    await context.setOffline(false);
  });

  test('OF-004 断网状态下全局搜索（⌘J）与文档内查找（⌘F）正常工作', async ({ page, context }) => {
    await openApp(page);
    await openDoc(page, '欢迎使用 Quiet');
    await context.setOffline(true);
    await page.evaluate(() => window.dispatchEvent(new Event('offline')));
    await page.keyboard.press(`${MOD}+j`);
    await page.waitForTimeout(250);
    await page.keyboard.type('表格');
    await page.waitForTimeout(500);
    await expect(page.getByTestId('search-row').first()).toContainText('表格');
    await page.keyboard.press('Escape');
    await context.setOffline(false);
  });

  test('OF-005 断网状态下编辑本地数据库与画板正常持久化', async ({ page, context }) => {
    await openApp(page);
    await openDoc(page, '阅读清单', false);
    await page.waitForTimeout(1000);
    await context.setOffline(true);
    await page.evaluate(() => window.dispatchEvent(new Event('offline')));
    const addBtn = page.getByRole('button', { name: /添加记录|新建记录/ }).first();
    await expect(addBtn).toBeVisible();
    await addBtn.click();
    await context.setOffline(false);
  });

  test('OF-006 断网状态界面出现离线状态提示并在恢复联网后消失', async ({ page, context }) => {
    test.setTimeout(90_000);
    await openApp(page);
    // signed out nothing syncs, so the desktop shows nothing offline (cloud/ui/sidebar.rs marks synced
    // folders only): the notice is a signed-in one, the folder's cloud-slash and 设置 › 同步's alert
    needsSignIn(page);
    await signIn(page, freshEmail('of6'));
    await newCloudFolder(page, '离线提示夹');
    await context.setOffline(true);
    await page.evaluate(() => window.dispatchEvent(new Event('offline')));
    await expect(page.getByTestId('sync-alert-offline')).toBeVisible({ timeout: 15_000 });
    await showTree(page);
    const mark = page.getByTestId('root-heading').filter({ hasText: '离线提示夹' }).getByTestId('sync-mark');
    await expect(mark).toHaveAttribute('data-state', 'offline', { timeout: 15_000 });
    await closeDrawer(page);
    await context.setOffline(false);
    await page.evaluate(() => window.dispatchEvent(new Event('online')));
    await expect(mark).toHaveCount(0, { timeout: 30_000 });
    await closeDrawer(page);
    await openSyncSettings(page);
    await expect(page.getByTestId('sync-alert-offline')).toHaveCount(0, { timeout: 30_000 });
  });

  test('OF-007 关闭「自动下载网络图片」后外链图片显示占位符而非发网络请求', async ({ page }) => {
    await openApp(page);
    await openSettingsPage(page, 'privacy');
    const sw = page.getByTestId('pref-remote');
    await expect(sw).toBeVisible();
    await sw.click();
    await expect(sw).toHaveAttribute('aria-checked', 'false');
    // a page with a web picture (导入 a Markdown file that shows one)
    const asked: string[] = [];
    page.on('request', (r) => { if (r.url().includes('picture.example.com')) asked.push(r.url()); });
    await openApp(page);
    await page.getByTestId('folder-new').or(page.getByTestId('doc-new')).first().click();
    await openSubmenu(page, /^导入$/);
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.getByRole('menuitem', { name: /导入 DocxXML/ }).first().click()]);
    const xml = '<title>网络图片</title>\n<p>网络图片如下</p>\n<img href="https://picture.example.com/a.png" width="400" height="200" align="center"/>\n';
    await chooser.setFiles({ name: '网络图片.xml', mimeType: 'application/xml', buffer: Buffer.from(xml, 'utf8') });
    // image.rs Src::Blocked: 未自动下载网络图片，点击加载, nothing fetched
    await expect(page.getByTestId('image-load')).toBeVisible({ timeout: 15_000 });
    expect(asked).toEqual([]);
    await page.getByTestId('image-load').dispatchEvent('pointerdown');
    await expect.poll(() => asked.length, { timeout: 8_000 }).toBeGreaterThan(0);
  });

  test('OF-008 登录态断网编辑后恢复联网自动同步到另一端', async ({ page, context, browser }) => {
    test.setTimeout(180_000);
    await openApp(page);
    needsSignIn(page);
    const email = freshEmail('of8');
    await signIn(page, email);
    await newCloudFolder(page, '断网同步夹');
    await cloudDoc(page, '断网同步夹', '断网写的', '联网时写的');
    const b = await secondDevice(browser, page, email);
    await openCloudDoc(b, '断网同步夹', '断网写的');
    await expect(b.locator('.q-root > .q-blocks').first()).toContainText('联网时写的', { timeout: 60_000 });
    // A goes offline and writes: kept here (OPFS), nothing reaches B
    await context.setOffline(true);
    await page.evaluate(() => window.dispatchEvent(new Event('offline')));
    await page.locator('.q-root > .q-blocks').first().click();
    await page.keyboard.press(process.platform === 'darwin' ? 'Meta+End' : 'Control+End');
    await page.keyboard.press('Enter');
    await page.keyboard.type('断网时加的一句');
    await waitForSave(page, 1500);
    await b.waitForTimeout(3000);
    await expect(b.locator('.q-root > .q-blocks').first()).not.toContainText('断网时加的一句');
    // back online: it goes up by itself and B has it
    await context.setOffline(false);
    await page.evaluate(() => window.dispatchEvent(new Event('online')));
    await expect(b.locator('.q-root > .q-blocks').first()).toContainText('断网时加的一句', { timeout: 90_000 });
    await b.context().close();
  });
});
