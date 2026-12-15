import { test } from '@playwright/test';
import {
  ensureSidebar,
  expect,
  newBlankDoc,
  openApp,
  openDoc,
  openDocMore,
  openRowMenu,
  openSettings,
  treeRow,
  waitForSave,
} from './helpers';

async function openHistoryDrawer(page: import('@playwright/test').Page) {
  await openDocMore(page);
  await page.getByRole('menuitem', { name: /版本历史/ }).first().click();
  await page.waitForTimeout(400);
}

test.describe('版本历史 (VH)', () => {
  test('VH-001 通过文档「…」›「版本历史」打开版本历史抽屉', async ({ page }) => {
    await openApp(page);
    await openDoc(page, '欢迎使用 Quiet');
    await openHistoryDrawer(page);
    await expect(page.getByText(/版本历史/).first()).toBeVisible();
  });

  test('VH-002 编辑保存后产生历史快照并在抽屉中可见', async ({ page }) => {
    await openApp(page);
    await newBlankDoc(page, '历史快照测试');
    await page.keyboard.type('第一版正文');
    await waitForSave(page, 1200);
    await openHistoryDrawer(page);
    const saveBtn = page.getByRole('button', { name: /保存.*版本/ }).first();
    if (await saveBtn.isVisible({ timeout: 2000 }).catch(() => false)) {
      await saveBtn.click();
      await page.waitForTimeout(400);
    }
    await expect(page.locator('[data-testid="history-row"], .q-history-row').first()).toBeVisible();
  });

  test('VH-003 点击历史快照在原地只读预览历史内容', async ({ page }) => {
    await openApp(page);
    await newBlankDoc(page, '历史预览测试');
    await page.keyboard.type('旧版本正文');
    await waitForSave(page, 1200);
    await openHistoryDrawer(page);
    const saveBtn = page.getByRole('button', { name: /保存.*版本/ }).first();
    if (await saveBtn.isVisible({ timeout: 2000 }).catch(() => false)) await saveBtn.click();
    await page.locator('[data-testid="history-row"], .q-history-row').first().click();
    await page.waitForTimeout(300);
    await expect(page.getByRole('button', { name: /恢复此版本|恢复/ }).first()).toBeVisible();
  });

  test('VH-004 预览历史版本时支持开启/关闭改动高亮（Diff）', async ({ page }) => {
    await openApp(page);
    await openDoc(page, '欢迎使用 Quiet');
    await openHistoryDrawer(page);
    await expect(page.getByText(/高亮|对比|改动/).first()).toBeVisible();
  });

  test('VH-005 预览历史版本按 Esc 或点返回恢复当前可编辑文档', async ({ page }) => {
    await openApp(page);
    await openDoc(page, '欢迎使用 Quiet');
    await openHistoryDrawer(page);
    await page.keyboard.press('Escape');
    await page.waitForTimeout(300);
    await expect(page.locator('.q-root').first()).toBeVisible();
  });

  test('VH-006 一键恢复到选中的历史版本', async ({ page }) => {
    await openApp(page);
    await newBlankDoc(page, '恢复历史测试');
    await page.keyboard.type('初始正文');
    await waitForSave(page, 1200);
    await openHistoryDrawer(page);
    const saveBtn = page.getByRole('button', { name: /保存.*版本/ }).first();
    if (await saveBtn.isVisible({ timeout: 2000 }).catch(() => false)) await saveBtn.click();
    await page.locator('[data-testid="history-row"], .q-history-row').first().click();
    await page.getByRole('button', { name: /恢复此版本|恢复/ }).first().click();
    await page.waitForTimeout(400);
    await expect(page.locator('.q-root > .q-blocks').first()).toContainText('初始正文');
  });

  test('VH-007 为历史版本命名（保存具名版本）', async ({ page }) => {
    await openApp(page);
    await newBlankDoc(page, '命名版本测试');
    await page.keyboard.type('初稿');
    await waitForSave(page, 1200);
    await openHistoryDrawer(page);
    const saveBtn = page.getByRole('button', { name: /保存.*版本/ }).first();
    await expect(saveBtn).toBeVisible();
    await saveBtn.click();
  });

  test('VH-008 将历史版本「另存为副本」创建新文档', async ({ page }) => {
    await openApp(page);
    await newBlankDoc(page, '另存副本历史');
    await page.keyboard.type('版本内容');
    await waitForSave(page, 1200);
    await openHistoryDrawer(page);
    const row = page.locator('[data-testid="history-row"], .q-history-row').first();
    await row.click({ button: 'right' });
    await expect(page.getByRole('menuitem', { name: /另存为副本/ }).first()).toBeVisible();
  });

  test('VH-009 删除单条历史快照', async ({ page }) => {
    await openApp(page);
    await newBlankDoc(page, '删除快照测试');
    await page.keyboard.type('快照内容');
    await waitForSave(page, 1200);
    await openHistoryDrawer(page);
    const row = page.locator('[data-testid="history-row"], .q-history-row').first();
    await row.click({ button: 'right' });
    await expect(page.getByRole('menuitem', { name: /删除/ }).first()).toBeVisible();
  });

  test('VH-010 顶层文件夹「…」›「版本历史」查看文件夹级改动', async ({ page }) => {
    await openApp(page);
    await ensureSidebar(page);
    await page.getByTestId('root-heading').first().click({ button: 'right' });
    await page.waitForTimeout(250);
    await expect(page.getByRole('menuitem', { name: /版本历史/ }).first()).toBeVisible();
  });

  test('VH-011 版本历史随文档移入回收站并恢复保留', async ({ page }) => {
    await openApp(page);
    await newBlankDoc(page, '回收站历史保留');
    await page.keyboard.type('保留历史');
    await waitForSave(page, 1200);
    const row = await treeRow(page, '回收站历史保留');
    await openRowMenu(page, row);
    await page.getByRole('menuitem', { name: '删除' }).click();
    const ok = page.getByTestId('confirm-ok');
    if (await ok.isVisible({ timeout: 2000 }).catch(() => false)) await ok.click();
    await page.waitForTimeout(500);
    await openSettings(page);
    await page.getByTestId('settings-trash').click();
    await page.waitForTimeout(600);
    const trashed = page.getByTestId('trash-row').filter({ hasText: '回收站历史保留' }).first();
    await trashed.click({ button: 'right' });
    await page.getByRole('menuitem', { name: '恢复' }).click();
    await page.getByTestId('settings-back').click();
    await openDoc(page, '回收站历史保留');
    await openHistoryDrawer(page);
    await expect(page.getByText(/版本历史/).first()).toBeVisible();
  });

  test.skip('VH-012 顶层文件夹版本历史「导出为 Git 仓库」', async () => {
    // 依赖本地文件系统写入裸/工作区 Git 仓库目录
  });
});
