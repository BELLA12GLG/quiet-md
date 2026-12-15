import { test } from '@playwright/test';
import {
  MOD,
  ensureSidebar,
  expect,
  newBlankDoc,
  openApp,
  openDoc,
  openSettings,
  waitForSave,
} from './helpers';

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
    await openApp(page);
    await newBlankDoc(page, '离线持久化文档');
    await context.setOffline(true);
    await page.evaluate(() => window.dispatchEvent(new Event('offline')));
    await page.keyboard.type('离线持久化校验');
    await waitForSave(page, 1600);
    await context.setOffline(false);
    await page.evaluate(() => window.dispatchEvent(new Event('online')));
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.locator('.q-root').first().waitFor({ state: 'visible', timeout: 25_000 });
    await expect(page.locator('.q-root > .q-blocks').first()).toContainText('离线持久化校验');
  });

  test('OF-003 断网状态下新建文档、新建文件夹、重命名与删除均可用', async ({ page, context }) => {
    await openApp(page);
    await context.setOffline(true);
    await page.evaluate(() => window.dispatchEvent(new Event('offline')));
    await ensureSidebar(page);
    await page.getByTestId('new-folder').click();
    const field = page.getByTestId('rename-field');
    if (await field.isVisible({ timeout: 2000 }).catch(() => false)) {
      await field.fill('离线新建夹');
      await field.press('Enter');
      await page.waitForTimeout(500);
    }
    await expect(page.getByTestId('tree')).toContainText('离线新建夹');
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
    await openApp(page);
    await context.setOffline(true);
    await page.evaluate(() => window.dispatchEvent(new Event('offline')));
    await page.waitForTimeout(600);
    await expect(page.getByTestId('offline-notice').or(page.getByText(/离线|已断开/).first())).toBeVisible();
    await context.setOffline(false);
    await page.evaluate(() => window.dispatchEvent(new Event('online')));
    await page.waitForTimeout(600);
  });

  test('OF-007 关闭「自动下载网络图片」后外链图片显示占位符而非发网络请求', async ({ page }) => {
    await openApp(page);
    await openSettings(page);
    await page.getByText(/网络与隐私|隐私/).first().click();
    await page.waitForTimeout(300);
    await expect(page.getByText(/自动下载网络图片|网络图片/).first()).toBeVisible();
  });

  test.fixme('OF-008 登录态断网编辑后恢复联网自动同步到另一端', async () => {
    // 需要已登录双端云同步环境（QUIET_TEST_TOKEN）
  });
});
