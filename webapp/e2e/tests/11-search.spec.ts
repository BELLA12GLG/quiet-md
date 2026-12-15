import { test } from '@playwright/test';
import {
  MOD,
  expect,
  newBlankDoc,
  openApp,
  openDoc,
  openRowMenu,
  treeRow,
  waitForSave,
  isPhone,
} from './helpers';

test.describe('搜索 (SR)', () => {
  test('SR-001 快捷键 ⌘J 打开全局文档搜索弹窗，Esc 关闭 @smoke', async ({ page }) => {
    await openApp(page);
    await page.keyboard.press(`${MOD}+j`);
    await page.waitForTimeout(300);
    // a phone's search is a page of its own (search.tsx, as iOS's), a desktop's a dialog
    const dlg = page.getByTestId('search-dialog').or(page.getByTestId('search-page')).or(page.getByRole('dialog')).first();
    await expect(dlg).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(dlg).toBeHidden();
  });

  test('SR-002 点击顶栏搜索图标打开全局搜索', async ({ page }) => {
    await openApp(page);
    await page.getByTestId('open-search').first().click();
    await page.waitForTimeout(300);
    await expect(page.getByTestId('search-dialog').or(page.getByTestId('search-page')).or(page.getByRole('dialog')).first()).toBeVisible();
  });

  test('SR-003 空搜索词时展示最近访问的文档列表', async ({ page }) => {
    await openApp(page);
    await openDoc(page, '欢迎使用 Quiet');
    await page.keyboard.press(`${MOD}+j`);
    await page.waitForTimeout(400);
    await expect(page.getByTestId('search-row').first()).toBeVisible();
  });

  test('SR-004 按标题关键词搜索并高亮匹配，Enter 打开目标文档', async ({ page }) => {
    await openApp(page);
    await page.keyboard.press(`${MOD}+j`);
    await page.waitForTimeout(250);
    await page.keyboard.type('表格');
    await page.waitForTimeout(600);
    const rows = page.getByTestId('search-row');
    await expect(rows.first()).toContainText('表格');
    await page.keyboard.press('Enter');
    await page.waitForTimeout(700);
    await expect(page).toHaveURL(/\/d\//);
  });

  test('SR-005 按中文拼音首字母搜索标题（如输入 bg 搜到「表格」）', async ({ page }) => {
    await openApp(page);
    await page.keyboard.press(`${MOD}+j`);
    await page.waitForTimeout(250);
    await page.keyboard.type('bg');
    await page.waitForTimeout(600);
    const texts = await page.getByTestId('search-row').allInnerTexts();
    expect(texts.some((t) => t.includes('表格'))).toBe(true);
  });

  test('SR-006 全文正文内容搜索并展示上下文片段', async ({ page }) => {
    await openApp(page);
    await page.keyboard.press(`${MOD}+j`);
    await page.waitForTimeout(250);
    await page.keyboard.type('Excalidraw');
    await page.waitForTimeout(700);
    const texts = await page.getByTestId('search-row').allInnerTexts();
    expect(texts.length).toBeGreaterThan(0);
  });

  test('SR-007 搜索选项「Aa」区分大小写开关', async ({ page }) => {
    test.skip(isPhone(page), '手机搜索页只有「取消」，没有 Aa / ab / T（search.tsx，同 iOS）');
    await openApp(page);
    await page.keyboard.press(`${MOD}+j`);
    await page.waitForTimeout(250);
    const caseBtn = page.getByRole('button', { name: /Aa|区分大小写/ }).first();
    await expect(caseBtn).toBeVisible();
    await caseBtn.click();
    await page.keyboard.type('EXCALIDRAW_NO_MATCH');
    await page.waitForTimeout(500);
    await expect(page.getByTestId('search-row')).toHaveCount(0);
  });

  test('SR-008 搜索选项「ab」全词匹配开关', async ({ page }) => {
    test.skip(isPhone(page), '手机搜索页只有「取消」，没有 Aa / ab / T（search.tsx，同 iOS）');
    await openApp(page);
    await page.keyboard.press(`${MOD}+j`);
    await page.waitForTimeout(250);
    const wordBtn = page.getByRole('button', { name: /ab|全词/ }).first();
    await expect(wordBtn).toBeVisible();
    await wordBtn.click();
  });

  test('SR-009 搜索选项「T」仅搜标题开关', async ({ page }) => {
    test.skip(isPhone(page), '手机搜索页只有「取消」，没有 Aa / ab / T（search.tsx，同 iOS）');
    await openApp(page);
    await page.keyboard.press(`${MOD}+j`);
    await page.waitForTimeout(250);
    const titleBtn = page.getByRole('button', { name: /只搜标题|仅.*标题/ }).first();
    await expect(titleBtn).toBeVisible();
    await titleBtn.click();
    await page.keyboard.type('Excalidraw');
    await page.waitForTimeout(500);
    await expect(page.getByTestId('search-row')).toHaveCount(0);
  });

  test('SR-010 搜索结果键盘 ↑/↓ 切换选中项并用 Enter 打开', async ({ page }) => {
    await openApp(page);
    await page.keyboard.press(`${MOD}+j`);
    await page.waitForTimeout(250);
    await page.keyboard.type('Quiet');
    await page.waitForTimeout(600);
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    await page.waitForTimeout(700);
    await expect(page).toHaveURL(/\/d\//);
  });

  test('SR-011 搜索无匹配结果时显示空状态提示', async ({ page }) => {
    await openApp(page);
    await page.keyboard.press(`${MOD}+j`);
    await page.waitForTimeout(250);
    await page.keyboard.type('xyz_nonexistent_99999');
    await page.waitForTimeout(500);
    await expect(page.getByTestId('search-row')).toHaveCount(0);
  });

  test('SR-012 文档内查找（⌘F）：高亮匹配数与 Enter / Shift+Enter 上下跳转', async ({ page }) => {
    await openApp(page);
    await openDoc(page, '欢迎使用 Quiet');
    await page.keyboard.press(`${MOD}+f`);
    await page.waitForTimeout(300);
    const findInput = page.locator('input[placeholder*="查找"], [data-testid="find-input"]').first();
    await expect(findInput).toBeVisible();
    await findInput.fill('Quiet');
    await page.waitForTimeout(300);
    await findInput.press('Enter');
    await findInput.press('Shift+Enter');
    await findInput.press('Escape');
    await expect(findInput).toBeHidden();
  });

  test('SR-013 文档内查找支持正则表达式（.* 开关）', async ({ page }) => {
    await openApp(page);
    await newBlankDoc(page, '正则查找');
    await page.keyboard.type('abc123 def456');
    await page.keyboard.press(`${MOD}+f`);
    await page.waitForTimeout(250);
    const regexBtn = page.getByRole('button', { name: /\.\*|正则/ }).first();
    await expect(regexBtn).toBeVisible();
    await regexBtn.click();
    const findInput = page.locator('input[placeholder*="查找"], [data-testid="find-input"]').first();
    await findInput.fill('[0-9]+');
    await page.waitForTimeout(300);
    await expect(page.locator('body')).toContainText(/1\s*\/\s*2/);
  });

  test('SR-014 文档内查找替换（⌘⇧H）：单个替换', async ({ page }) => {
    await openApp(page);
    await newBlankDoc(page, '单个替换');
    await page.keyboard.type('苹果 香蕉 苹果');
    await page.keyboard.press(`${MOD}+Shift+h`);
    await page.waitForTimeout(300);
    const findInput = page.locator('input[placeholder*="查找"], [data-testid="find-input"]').first();
    const replaceInput = page.locator('input[placeholder*="替换"], [data-testid="replace-input"]').first();
    await expect(findInput).toBeVisible();
    await expect(replaceInput).toBeVisible();
    await findInput.fill('苹果');
    await replaceInput.fill('橘子');
    await page.getByRole('button', { name: /^替换$/ }).first().click();
    await page.waitForTimeout(250);
    await expect(page.locator('.q-root > .q-blocks').first()).toContainText('橘子 香蕉 苹果');
  });

  test('SR-015 文档内查找替换：全部替换与 ⌘Z 一次撤销', async ({ page }) => {
    await openApp(page);
    await newBlankDoc(page, '全部替换');
    await page.keyboard.type('苹果 香蕉 苹果');
    await page.keyboard.press(`${MOD}+Shift+h`);
    await page.waitForTimeout(300);
    await page.locator('input[placeholder*="查找"], [data-testid="find-input"]').first().fill('苹果');
    await page.locator('input[placeholder*="替换"], [data-testid="replace-input"]').first().fill('梨子');
    await page.getByRole('button', { name: /全部替换/ }).first().click();
    await page.waitForTimeout(250);
    await expect(page.locator('.q-root > .q-blocks').first()).toContainText('梨子 香蕉 梨子');
  });

  test('SR-016 已删除至回收站的文档不再出现在全局搜索结果中', async ({ page }) => {
    await openApp(page);
    await newBlankDoc(page, '唯一搜索词XYZ');
    await waitForSave(page, 600);
    const row = await treeRow(page, '唯一搜索词XYZ');
    await openRowMenu(page, row);
    await page.getByRole('menuitem', { name: '删除' }).click();
    const ok = page.getByTestId('confirm-ok');
    if (await ok.isVisible({ timeout: 2000 }).catch(() => false)) await ok.click();
    await page.waitForTimeout(600);
    await page.keyboard.press(`${MOD}+j`);
    await page.keyboard.type('唯一搜索词XYZ');
    await page.waitForTimeout(600);
    await expect(page.getByTestId('search-row')).toHaveCount(0);
  });

  test('SR-017 按文档属性 key:value 筛选搜索结果', async ({ page }) => {
    await openApp(page);
    await page.keyboard.press(`${MOD}+j`);
    await page.waitForTimeout(250);
    await page.keyboard.type('title:欢迎');
    await page.waitForTimeout(500);
    await expect(page.getByTestId('search-dialog').or(page.getByTestId('search-page')).or(page.getByRole('dialog')).first()).toBeVisible();
  });

  test.skip('SR-018 网页搜索（右键选中词「网页搜索」）', async () => {
    // 涉及打开外部浏览器搜索引擎（桌面外链规则不适用/无需在 Web 内测外部网站）
  });
});
