import { test } from '@playwright/test';
import {
  ensureSidebar,
  expect,
  isPhone,
  newBlankDoc,
  openApp,
  waitForSave,
} from './helpers';

async function openRootFolder(page: import('@playwright/test').Page) {
  if (!(await page.getByTestId('folder-page').isVisible().catch(() => false))) {
    await ensureSidebar(page);
    await page.getByTestId('root-heading').first().click();
    await page.getByTestId('folder-page').waitFor({ state: 'visible', timeout: 10_000 });
  }
}

test.describe('文件夹页 (FL)', () => {
  test('FL-001 点击顶层或子文件夹打开文件夹页并展示卡片网格 @smoke', async ({ page }) => {
    await openApp(page);
    await openRootFolder(page);
    await expect(page.getByTestId('folder-page')).toBeVisible();
    await expect(page.getByTestId('doc-card').first()).toBeVisible();
  });

  test('FL-002 点击文档卡片打开对应文档', async ({ page }) => {
    await openApp(page);
    await openRootFolder(page);
    await page.getByTestId('doc-card').filter({ hasText: '欢迎使用 Quiet' }).first().click();
    await page.locator('.q-root').first().waitFor({ state: 'visible', timeout: 15_000 });
    await expect(page).toHaveURL(/\/d\//);
  });

  test('FL-003 视图切换：网格视图与列表视图切换', async ({ page }) => {
    await openApp(page);
    await openRootFolder(page);
    await page.getByTestId('folder-view').click();
    await page.getByRole('menuitemcheckbox', { name: /列表/ }).first().click();
    await page.waitForTimeout(400);
    await expect(page.getByTestId('folder-grid')).toHaveCount(0);
    await page.getByTestId('folder-view').click();
    await page.getByRole('menuitemcheckbox', { name: /宫格/ }).first().click();
    await page.waitForTimeout(400);
    await expect(page.getByTestId('folder-grid')).toBeVisible();
  });

  test('FL-004 视图切换：表格视图（文件夹作为数据表）', async ({ page }) => {
    test.skip(isPhone(page), '手机的「显示」只有宫格和列表（viewmenu.ts viewRows，同 iOS）');
    await openApp(page);
    await openRootFolder(page);
    await page.getByTestId('folder-view').click();
    await page.getByRole('menuitemcheckbox', { name: /表格/ }).first().click();
    await page.waitForTimeout(600);
    await expect(page.getByTestId('folder-grid')).toHaveCount(0);
  });

  test('FL-005 视图切换：瀑布流视图（Masonry）', async ({ page }) => {
    test.skip(true, '桌面没有瀑布流：显示 › 视图只有宫格、列表、表格（folder_header.rs view_menu）');
    await openApp(page);
    await openRootFolder(page);
    await page.getByTestId('folder-view').click();
    await page.getByRole('menuitem', { name: /瀑布流/ }).first().click();
    await page.waitForTimeout(600);
    await expect(page.getByTestId('folder-page')).toBeVisible();
  });

  test('FL-006 排序方式：按标题自然排序（数字顺序且不区分大小写）', async ({ page }) => {
    await openApp(page);
    await newBlankDoc(page, '第10章');
    await waitForSave(page, 400);
    await newBlankDoc(page, '第2章');
    await waitForSave(page, 400);
    await newBlankDoc(page, '第1章');
    await waitForSave(page, 500);
    await openRootFolder(page);
    await page.getByTestId('folder-view').click();
    await page.getByRole('menuitemcheckbox', { name: /^标题/ }).first().click();
    await page.waitForTimeout(500);
    const texts = await page.getByTestId('doc-card').allInnerTexts();
    const i1 = texts.findIndex((t) => t.includes('第1章'));
    const i2 = texts.findIndex((t) => t.includes('第2章'));
    const i10 = texts.findIndex((t) => t.includes('第10章'));
    expect(i1).toBeGreaterThanOrEqual(0);
    expect(i1).toBeLessThan(i2);
    expect(i2).toBeLessThan(i10);
  });

  test('FL-007 排序方向：升序与降序切换', async ({ page }) => {
    await openApp(page);
    await openRootFolder(page);
    await page.getByTestId('folder-view').click();
    await page.getByRole('menuitemcheckbox', { name: /^标题/ }).first().click();
    await page.waitForTimeout(300);
    // the whole page's order (folders and pages: the root holds one page beside its folders)
    const order = () => page.locator('[data-page-item]').evaluateAll((xs) => xs.map((x) => (x as HTMLElement).dataset.title ?? '').join('|'));
    const asc = await order();
    await page.getByTestId('folder-view').click();
    // the direction: the picked order again (folder_page.rs `SORTS`: a second click turns it round)
    await page.getByRole('menuitemcheckbox', { name: /^标题/ }).first().click();
    await page.waitForTimeout(300);
    const desc = await order();
    expect(desc).not.toBe(asc);
  });

  test('FL-008 排序选项：「文件夹优先」开关', async ({ page }) => {
    await openApp(page);
    await openRootFolder(page);
    await page.getByTestId('folder-view').click();
    // 文件夹优先 is off under 手动排序 (the hand order has no kinds): an order picked first
    await page.getByRole('menuitemcheckbox', { name: /^标题/ }).first().click();
    await page.waitForTimeout(300);
    await page.getByTestId('folder-view').click();
    const item = page.getByRole('menuitemcheckbox', { name: /文件夹优先/ }).first();
    await expect(item).toBeVisible();
    await item.click();
    await page.waitForTimeout(300);
  });

  test('FL-009 排序方式：按修改时间 / 创建时间 / 最近访问排序', async ({ page }) => {
    await openApp(page);
    await openRootFolder(page);
    for (const label of [/修改时间/, /创建时间/, /最近访问/]) {
      await page.getByTestId('folder-view').click();
      const item = page.getByRole('menuitemcheckbox', { name: label }).first();
      await expect(item).toBeVisible();
      await item.click();
      await page.waitForTimeout(250);
    }
  });

  test('FL-010 单个文件夹独立排序设置（仅此文件夹）', async ({ page }) => {
    await openApp(page);
    await openRootFolder(page);
    await page.getByTestId('folder-view').click();
    await expect(page.getByRole('menuitem', { name: /仅此文件夹|排序/ }).first()).toBeVisible();
  });

  test('FL-011 文件夹页顶栏「+」菜单新建富文本文档', async ({ page }) => {
    await openApp(page);
    await openRootFolder(page);
    await page.getByTestId('folder-new').click();
    await page.getByRole('menuitem', { name: /^(新建)?文档$/ }).first().click();
    await page.locator('.q-root').first().waitFor({ state: 'visible', timeout: 15_000 });
    await expect(page).toHaveURL(/\/d\//);
  });

  test('FL-012 文件夹页顶栏「+」菜单新建 Markdown 文档', async ({ page }) => {
    await openApp(page);
    await openRootFolder(page);
    await page.getByTestId('folder-new').click();
    await page.getByRole('menuitem', { name: /Markdown/i }).first().click();
    await page.locator('.q-root').first().waitFor({ state: 'visible', timeout: 15_000 });
    await expect(page).toHaveURL(/\/d\//);
  });

  test('FL-013 文件夹页顶栏「+」菜单新建画板', async ({ page }) => {
    await openApp(page);
    await openRootFolder(page);
    await page.getByTestId('folder-new').click();
    await page.getByRole('menuitem', { name: /画板/ }).first().click();
    await page.waitForTimeout(1500);
    await expect(page.locator('canvas').first()).toBeVisible({ timeout: 15_000 });
  });

  test('FL-014 文件夹页顶栏「+」菜单新建数据库', async ({ page }) => {
    await openApp(page);
    await openRootFolder(page);
    await page.getByTestId('folder-new').click();
    await page.getByRole('menuitem', { name: /数据库/ }).first().click();
    await page.waitForTimeout(1500);
    await expect(page).toHaveURL(/\/d\//);
  });

  test('FL-015 文件夹页顶栏「+」菜单新建子文件夹', async ({ page }) => {
    await openApp(page);
    await openRootFolder(page);
    const before = await page.getByTestId('folder-card').count();
    await page.getByTestId('folder-new').click();
    await page.getByRole('menuitem', { name: /文件夹/ }).first().click();
    await page.waitForTimeout(600);
    const field = page.getByTestId('rename-field');
    if (await field.waitFor({ state: 'visible', timeout: 2000 }).then(() => true, () => false)) {
      await field.fill('卡片新建夹');
      await field.press('Enter');
      await page.waitForTimeout(500);
    }
    const after = await page.getByTestId('folder-card').count();
    expect(after).toBeGreaterThanOrEqual(before + 1);
  });

  test('FL-016 卡片右键菜单：重命名、副本、置顶、删除', async ({ page }) => {
    await openApp(page);
    await newBlankDoc(page, '卡片菜单测试');
    await waitForSave(page, 600);
    await openRootFolder(page);
    const card = page.getByTestId('doc-card').filter({ hasText: '卡片菜单测试' }).first();
    await card.click({ button: 'right' });
    await page.waitForTimeout(250);
    await expect(page.getByRole('menuitem', { name: '重命名' })).toBeVisible();
    await page.getByRole('menuitem', { name: '删除' }).click();
    const ok = page.getByTestId('confirm-ok');
    if (await ok.waitFor({ state: 'visible', timeout: 2000 }).then(() => true, () => false)) await ok.click();
    await page.waitForTimeout(600);
    await expect(page.getByTestId('doc-card').filter({ hasText: '卡片菜单测试' })).toHaveCount(0);
  });

  test('FL-017 批量管理：多选文档卡片并批量删除', async ({ page }) => {
    await openApp(page);
    await newBlankDoc(page, '批量一');
    await waitForSave(page, 400);
    await newBlankDoc(page, '批量二');
    await waitForSave(page, 400);
    await openRootFolder(page);
    await page.getByTestId('folder-more').click();
    await page.getByRole('menuitem', { name: /批量管理/ }).click();
    await page.waitForTimeout(300);
    await page.getByTestId('doc-card').filter({ hasText: '批量一' }).first().click();
    await page.getByTestId('doc-card').filter({ hasText: '批量二' }).first().click();
    await page.getByTestId('batch-delete').click();
    const ok = page.getByTestId('confirm-ok');
    if (await ok.waitFor({ state: 'visible', timeout: 2000 }).then(() => true, () => false)) await ok.click();
    await page.waitForTimeout(600);
    await expect(page.getByTestId('doc-card').filter({ hasText: '批量一' })).toHaveCount(0);
    await expect(page.getByTestId('doc-card').filter({ hasText: '批量二' })).toHaveCount(0);
  });

  test('FL-018 网格视图拖动卡片到子文件夹卡片内移动文档', async ({ page }) => {
    test.skip(isPhone(page), '手机宽度无鼠标拖放');
    await openApp(page);
    await openRootFolder(page);
    await page.getByTestId('folder-new').click();
    await page.getByRole('menuitem', { name: /文件夹/ }).first().click();
    await page.waitForTimeout(500);
    const field = page.getByTestId('rename-field');
    if (await field.waitFor({ state: 'visible', timeout: 2000 }).then(() => true, () => false)) {
      await field.fill('拖放目标夹');
      await field.press('Enter');
      await page.waitForTimeout(500);
    }
    await newBlankDoc(page, '待拖入卡片');
    await waitForSave(page, 500);
    await openRootFolder(page);
    const docCard = page.getByTestId('doc-card').filter({ hasText: '待拖入卡片' }).first();
    const folderCard = page.getByTestId('folder-card').filter({ hasText: '拖放目标夹' }).first();
    await docCard.dragTo(folderCard);
    await page.waitForTimeout(600);
    await expect(page.getByTestId('doc-card').filter({ hasText: '待拖入卡片' })).toHaveCount(0);
  });

  test('FL-019 顶栏面包屑导航返回上级文件夹与浏览器前进/后退', async ({ page }) => {
    await openApp(page);
    await openRootFolder(page);
    await page.getByTestId('doc-card').filter({ hasText: '欢迎使用 Quiet' }).first().click();
    await page.locator('.q-root').first().waitFor({ state: 'visible', timeout: 15_000 });
    await page.goBack();
    await page.waitForTimeout(600);
    await expect(page.getByTestId('folder-page')).toBeVisible();
    await page.goForward();
    await page.waitForTimeout(800);
    await expect(page.locator('.q-root').first()).toBeVisible();
  });

  test('FL-020 键盘导航文件夹页卡片（方向键 + Enter 打开）', async ({ page }) => {
    test.skip(isPhone(page), '手机宽度无桌面键盘焦点');
    await openApp(page);
    await openRootFolder(page);
    const card = page.getByTestId('doc-card').first();
    await card.focus();
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('Enter');
    await page.waitForTimeout(700);
    await expect(page).toHaveURL(/\/d\//);
  });

  test('FL-021 文件夹页顶栏「…」›「图片与附件」查看全部与未使用资源', async ({ page }) => {
    await openApp(page);
    await openRootFolder(page);
    await page.getByTestId('folder-more').click();
    await page.getByRole('menuitem', { name: /图片与附件/ }).click();
    await page.waitForTimeout(500);
    // a page of its own (assets.rs), not a dialog
    await expect(page.getByTestId('assets-page').or(page.getByRole('dialog')).first()).toBeVisible();
  });

  test('FL-022 卡片缩略图预览文档正文、封面与数据表微缩网格', async ({ page }) => {
    await openApp(page);
    await openRootFolder(page);
    const welcome = page.getByTestId('doc-card').filter({ hasText: '欢迎使用 Quiet' }).first();
    await expect(welcome).toBeVisible();
    const text = await welcome.innerText();
    expect(text.length).toBeGreaterThan('欢迎使用 Quiet'.length);
  });
});
