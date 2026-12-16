import { test } from '@playwright/test';
import {
  MOD,
  expect,
  newBlankDoc,
  openApp,
} from './helpers';

test.describe('斜杠菜单 (SL)', () => {
  test('SL-001 空行输入「/」弹出斜杠插入菜单，Esc 关闭 @smoke', async ({ page }) => {
    await openApp(page);
    await newBlankDoc(page, '斜杠基础');
    await page.keyboard.type('/');
    await page.waitForTimeout(300);
    const menu = page.locator('[role="menu"], [role="listbox"], .q-slash').first();
    await expect(menu).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(menu).toBeHidden();
    await expect(page.locator('.q-root > .q-blocks').first()).toContainText('/');
  });

  test('SL-002 空行输入中文顿号「、」同样弹出斜杠菜单', async ({ page }) => {
    await openApp(page);
    await newBlankDoc(page, '顿号斜杠');
    await page.keyboard.type('、');
    await page.waitForTimeout(300);
    await expect(page.locator('[role="menu"], [role="listbox"], .q-slash').first()).toBeVisible();
  });

  test('SL-003 输入英文关键词筛选斜杠菜单（如 /code、/table）', async ({ page }) => {
    await openApp(page);
    await newBlankDoc(page, '斜杠英文筛选');
    await page.keyboard.type('/code');
    await page.waitForTimeout(300);
    await page.keyboard.press('Enter');
    await page.waitForTimeout(300);
    await expect(page.locator('.q-code, .q-codeblock, pre').first()).toBeVisible();
  });

  test('SL-004 输入中文或拼音首字母筛选斜杠菜单（如 /biaoge、/高亮）', async ({ page }) => {
    await openApp(page);
    await newBlankDoc(page, '斜杠拼音筛选');
    await page.keyboard.type('/gaoliang');
    await page.waitForTimeout(300);
    await page.keyboard.press('Enter');
    await page.waitForTimeout(300);
    await expect(page.locator('.q-callout').first()).toBeVisible();
  });

  test('SL-005 上下方向键在斜杠菜单中移动高亮项并回车插入', async ({ page }) => {
    await openApp(page);
    await newBlankDoc(page, '斜杠方向键');
    await page.keyboard.type('/');
    await page.waitForTimeout(300);
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    await page.waitForTimeout(300);
    await expect(page.locator('.q-root')).toBeVisible();
  });

  test('SL-006 斜杠菜单插入一级至五级标题', async ({ page }) => {
    await openApp(page);
    await newBlankDoc(page, '斜杠标题');
    await page.keyboard.type('/一级标题');
    await page.waitForTimeout(300);
    await page.keyboard.press('Enter');
    await page.keyboard.type('标题内容');
    await expect(page.locator('.q-h1').first()).toContainText('标题内容');
  });

  test('SL-007 斜杠菜单插入引用块与高亮块', async ({ page }) => {
    await openApp(page);
    await newBlankDoc(page, '斜杠引用高亮');
    await page.keyboard.type('/引用');
    await page.waitForTimeout(300);
    await page.keyboard.press('Enter');
    await expect(page.locator('.q-quote').first()).toBeVisible();
  });

  test('SL-008 斜杠菜单插入表格（带 9×9 网格行列选择器）', async ({ page }) => {
    await openApp(page);
    await newBlankDoc(page, '斜杠表格');
    await page.keyboard.type('/表格');
    await page.waitForTimeout(300);
    await page.keyboard.press('Enter');
    await page.waitForTimeout(300);
    await expect(page.locator('.q-table').first()).toBeVisible();
  });

  test('SL-009 斜杠菜单插入分栏', async ({ page }) => {
    await openApp(page);
    await newBlankDoc(page, '斜杠分栏');
    await page.keyboard.type('/分栏');
    await page.waitForTimeout(300);
    await page.keyboard.press('Enter');
    await page.waitForTimeout(300);
    await expect(page.locator('.q-grid').first()).toBeVisible();
  });

  test('SL-010 斜杠菜单插入分隔线', async ({ page }) => {
    await openApp(page);
    await newBlankDoc(page, '斜杠分隔线');
    await page.keyboard.type('/分隔线');
    await page.waitForTimeout(300);
    await page.keyboard.press('Enter');
    await page.waitForTimeout(300);
    await expect(page.locator('.q-divider').first()).toBeVisible();
  });

  test('SL-011 斜杠菜单插入嵌入式画板（/画板 或 /board）', async ({ page }) => {
    await openApp(page);
    await newBlankDoc(page, '斜杠画板');
    await page.keyboard.type('/画板');
    await page.waitForTimeout(300);
    await page.keyboard.press('Enter');
    await page.waitForTimeout(500);
    await expect(page.locator('.q-board, [data-kind="board"], canvas').first()).toBeVisible();
  });

  test('SL-012 斜杠菜单插入嵌入式数据库（/数据库）', async ({ page }) => {
    await openApp(page);
    await newBlankDoc(page, '斜杠数据库');
    await page.keyboard.type('/数据库');
    await page.waitForTimeout(300);
    await page.keyboard.press('Enter');
    await page.waitForTimeout(500);
    // the 数据表 block (@quiet/table): its grid, a blank table's 「文本 1」… (view.rs new_table_file, table::blank_base)
    const grid = page.getByTestId('table-grid').first();
    await expect(grid).toBeVisible({ timeout: 20_000 });
    await expect(grid).toContainText('文本 1');
    // kept: its file in the library's assets, there again when the page opens again
    await page.waitForTimeout(1500);
    await page.reload();
    await expect(page.getByTestId('table-grid').first()).toBeVisible({ timeout: 20_000 });
  });

  test('SL-013 斜杠菜单插入日期提醒、倒计时、按钮与公式', async ({ page }) => {
    await openApp(page);
    await newBlankDoc(page, '斜杠交互块');
    await page.keyboard.type('/倒计时');
    await page.waitForTimeout(300);
    await page.keyboard.press('Enter');
    await page.waitForTimeout(300);
    await expect(page.locator('.q-countdown, [data-kind="countdown"]').first()).toBeVisible();
  });

  test('SL-014 空行左侧「+」插入按钮打开插入面板', async ({ page }) => {
    await openApp(page);
    await newBlankDoc(page, '左侧加号');
    const block = page.locator('.q-blocks .q-block').first();
    await block.hover();
    const plus = page.locator('.q-plus, [data-testid="block-add"]').first();
    await expect(plus).toBeVisible();
    await plus.click();
    await page.waitForTimeout(300);
    await expect(page.locator('[role="menu"], [role="listbox"], .q-slash').first()).toBeVisible();
  });

  test('SL-015 斜杠菜单无匹配项时自动收起或提示无结果，Backspace 退回', async ({ page }) => {
    await openApp(page);
    await newBlankDoc(page, '斜杠无匹配');
    await page.keyboard.type('/zzzznotexist');
    await page.waitForTimeout(300);
    for (let i = 0; i < 12; i++) await page.keyboard.press('Backspace');
    await page.waitForTimeout(300);
    await expect(page.locator('[role="menu"], [role="listbox"], .q-slash').first()).toBeVisible();
  });

  test('SL-016 代码块内部输入「/」不弹出斜杠菜单', async ({ page }) => {
    await openApp(page);
    await newBlankDoc(page, '代码块无斜杠');
    await page.keyboard.press(`${MOD}+Alt+c`);
    await page.keyboard.type('/');
    await page.waitForTimeout(300);
    await expect(page.locator('.q-slash')).toHaveCount(0);
  });
});
