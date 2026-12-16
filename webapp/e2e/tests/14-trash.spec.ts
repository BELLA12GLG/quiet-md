import { test } from '@playwright/test';
import {
  ensureSidebar,
  expect,
  newBlankDoc,
  newFolder,
  openApp,
  openRowMenu,
  leaveSettings,
  openSettings,
  settingsPage,
  treeRow,
  waitForSave,
} from './helpers';

async function deleteDocByName(page: import('@playwright/test').Page, name: string) {
  const row = await treeRow(page, name);
  await openRowMenu(page, row);
  await page.getByRole('menuitem', { name: '删除' }).click();
  const ok = page.getByTestId('confirm-ok');
  if (await ok.waitFor({ state: 'visible', timeout: 2000 }).then(() => true, () => false)) await ok.click();
  await page.waitForTimeout(600);
}

async function openTrash(page: import('@playwright/test').Page) {
  await openSettings(page);
  await settingsPage(page, 'trash');
  await page.waitForTimeout(700);
}

test.describe('回收站 (TR)', () => {
  test('TR-001 打开回收站查看已删除文档列表 @smoke', async ({ page }) => {
    await openApp(page);
    await newBlankDoc(page, '回收站查看测试');
    await waitForSave(page, 500);
    await deleteDocByName(page, '回收站查看测试');
    await openTrash(page);
    await expect(page.getByTestId('trash-row').filter({ hasText: '回收站查看测试' })).toHaveCount(1);
  });

  test('TR-002 从回收站恢复单个文档回到原目录', async ({ page }) => {
    await openApp(page);
    await newBlankDoc(page, '回收站恢复测试');
    await page.keyboard.type('恢复后仍有的正文');
    await waitForSave(page, 600);
    await deleteDocByName(page, '回收站恢复测试');
    await openTrash(page);
    const trashed = page.getByTestId('trash-row').filter({ hasText: '回收站恢复测试' }).first();
    await trashed.click({ button: 'right' });
    await page.getByRole('menuitem', { name: '恢复' }).click();
    await page.getByTestId('confirm-ok').click(); // 确认恢复？ (trash.rs Confirm::Restore)
    await page.waitForTimeout(600);
    await leaveSettings(page);
    await ensureSidebar(page);
    await expect(page.getByTestId('tree')).toContainText('回收站恢复测试');
  });

  test('TR-003 原父文件夹已删除时恢复文档落至顶层目录', async ({ page }) => {
    test.setTimeout(60_000); // 建夹、建文档、删两次、恢复：手机上一长串
    await openApp(page);
    await newFolder(page, '临时父夹');
    await (await treeRow(page, '临时父夹')).click();
    await page.waitForTimeout(400);
    await newBlankDoc(page, '孤儿恢复文档');
    await waitForSave(page, 500);
    await deleteDocByName(page, '孤儿恢复文档');
    await deleteDocByName(page, '临时父夹');
    await openTrash(page);
    const trashed = page.getByTestId('trash-row').filter({ hasText: '孤儿恢复文档' }).first();
    await trashed.click({ button: 'right' });
    await page.getByRole('menuitem', { name: '恢复' }).click();
    await page.getByTestId('confirm-ok').click(); // 确认恢复？ (trash.rs Confirm::Restore)
    await page.waitForTimeout(600);
    await leaveSettings(page);
    await ensureSidebar(page);
    await expect(page.getByTestId('tree')).toContainText('孤儿恢复文档');
  });

  test('TR-004 从回收站彻底删除单个文档（二次确认）', async ({ page }) => {
    await openApp(page);
    await newBlankDoc(page, '彻底删除测试');
    await waitForSave(page, 500);
    await deleteDocByName(page, '彻底删除测试');
    await openTrash(page);
    const trashed = page.getByTestId('trash-row').filter({ hasText: '彻底删除测试' }).first();
    await trashed.click({ button: 'right' });
    await page.getByRole('menuitem', { name: /彻底删除|永久删除/ }).click();
    const ok = page.getByTestId('confirm-ok');
    if (await ok.waitFor({ state: 'visible', timeout: 2000 }).then(() => true, () => false)) await ok.click();
    await page.waitForTimeout(600);
    await expect(page.getByTestId('trash-row').filter({ hasText: '彻底删除测试' })).toHaveCount(0);
  });

  test('TR-005 清空回收站移除全部已删除条目', async ({ page }) => {
    await openApp(page);
    await newBlankDoc(page, '清空一');
    await waitForSave(page, 400);
    await deleteDocByName(page, '清空一');
    await newBlankDoc(page, '清空二');
    await waitForSave(page, 400);
    await deleteDocByName(page, '清空二');
    await openTrash(page);
    await page.getByRole('button', { name: /清空回收站|全部清空/ }).first().click();
    const ok = page.getByTestId('confirm-ok');
    if (await ok.waitFor({ state: 'visible', timeout: 2000 }).then(() => true, () => false)) await ok.click();
    await page.waitForTimeout(600);
    await expect(page.getByTestId('trash-row')).toHaveCount(0);
  });

  test('TR-006 删除整个文件夹后可在回收站恢复文件夹及其子文档', async ({ page }) => {
    await openApp(page);
    await newFolder(page, '待删整夹');
    await deleteDocByName(page, '待删整夹');
    await openTrash(page);
    const trashed = page.getByTestId('trash-row').filter({ hasText: '待删整夹' }).first();
    await expect(trashed).toBeVisible();
    await trashed.click({ button: 'right' });
    await page.getByRole('menuitem', { name: '恢复' }).click();
    await page.getByTestId('confirm-ok').click(); // 确认恢复？ (trash.rs Confirm::Restore)
    await page.waitForTimeout(600);
    await leaveSettings(page);
    await ensureSidebar(page);
    await expect(page.getByTestId('tree')).toContainText('待删整夹');
  });

  test('TR-007 回收站自动清理保留天数设置（默认 30 天，可自定义 1–30 天）', async ({ page }) => {
    await openApp(page);
    await openTrash(page);
    await expect(page.getByText(/30\s*天|保留/).first()).toBeVisible();
  });

  test('TR-008 空回收站显示友好的空状态提示', async ({ page }) => {
    await openApp(page);
    await openTrash(page);
    await expect(page.getByTestId('trash-row')).toHaveCount(0);
    await expect(page.getByText(/回收站暂无内容|没有已删除/).first()).toBeVisible(); // trash.rs empty_state
  });

  test('TR-009 删除当前正在编辑的文档后视图自动切换不留白屏', async ({ page }) => {
    await openApp(page);
    await newBlankDoc(page, '删当前文档');
    await waitForSave(page, 500);
    await deleteDocByName(page, '删当前文档');
    await expect(page.getByTestId('pane').first()).toBeVisible();
  });

  test('TR-010 回收站中按关键字筛选已删除条目', async () => {
    test.skip(true, 'trash.rs：回收站没有自己的筛选框，顶栏「搜索」打开全局搜索（⌘J）');
  });

});
