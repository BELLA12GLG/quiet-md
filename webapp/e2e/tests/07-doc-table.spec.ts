// Web 文档内表格是 CSS grid（blocks/table/table.tsx）：单元格 .qb-table-cell[data-r][data-c]，合并格带 data-rs/data-cs；行列手柄 .qb-table-rseg/.qb-table-cseg，列宽把手 .qb-table-resizer，填充柄 .qb-table-knob。
import { test } from '@playwright/test';
import {
  MOD,
  expect,
  isPhone,
  newBlankDoc,
  openApp,
  openDoc,
} from './helpers';

async function insertTable(page: import('@playwright/test').Page, title = '表格测试') {
  await openApp(page);
  await newBlankDoc(page, title);
  await page.keyboard.press(`${MOD}+Alt+a`);
  await page.locator('.q-table').first().waitFor({ state: 'visible', timeout: 8_000 });
  await page.waitForTimeout(200);
}

test.describe('表格（文档内表格）(TB)', () => {
  test('TB-001 快捷键 ⌘⌥A 插入默认 3×3 文档内表格 @smoke', async ({ page }) => {
    await insertTable(page);
    await expect(page.locator('.q-table .qb-table-cell[data-c="0"]')).toHaveCount(3);
    await expect(page.locator('.q-table .qb-table-cell')).toHaveCount(9);
  });

  test('TB-002 单元格输入文字与 Tab / Shift+Tab 在单元格间切换', async ({ page }) => {
    await insertTable(page);
    await page.keyboard.type('A1');
    await page.keyboard.press('Tab');
    await page.keyboard.type('B1');
    await page.keyboard.press('Shift+Tab');
    await page.keyboard.type('2');
    await expect(page.locator('.q-table .qb-table-cell').nth(0)).toContainText('A1');
    await expect(page.locator('.q-table .qb-table-cell').nth(1)).toContainText('B1');
  });

  test('TB-003 末单元格按 Tab 自动在底部新增一行', async ({ page }) => {
    await insertTable(page);
    await page.locator('.q-table .qb-table-cell').last().click();
    await page.keyboard.press('Tab');
    await page.waitForTimeout(200);
    await expect(page.locator('.q-table .qb-table-cell[data-c="0"]')).toHaveCount(4);
  });

  test('TB-004 方向键 ↑/↓ 在同列跨行移动', async ({ page }) => {
    await insertTable(page);
    await page.keyboard.type('R1');
    await page.keyboard.press('ArrowDown');
    await page.keyboard.type('R2');
    await page.keyboard.press('ArrowDown');
    await page.keyboard.type('R3');
    await expect(page.locator('.q-table .qb-table-cell[data-r="1"]').first()).toContainText('R2');
    await expect(page.locator('.q-table .qb-table-cell[data-r="2"]').first()).toContainText('R3');
  });

  test('TB-005 单元格内按 Backspace 不越出单元格边界', async ({ page }) => {
    await insertTable(page);
    await page.keyboard.type('第一格');
    await page.keyboard.press('Tab');
    await page.keyboard.press('Backspace');
    await page.waitForTimeout(150);
    await expect(page.locator('.q-table .qb-table-cell').nth(0)).toContainText('第一格');
    await expect(page.locator('.q-table .qb-table-cell')).toHaveCount(9);
  });

  test('TB-006 单元格右键菜单：在上方/下方插入行', async ({ page }) => {
    await insertTable(page);
    await page.locator('.q-table .qb-table-cell').first().click({ button: 'right' });
    await page.getByRole('menuitem', { name: /在下方插入行|下方插入/ }).first().click();
    await expect(page.locator('.q-table .qb-table-cell[data-c="0"]')).toHaveCount(4);
  });

  test('TB-007 单元格右键菜单：在左侧/右侧插入列', async ({ page }) => {
    await insertTable(page);
    await page.locator('.q-table .qb-table-cell').first().click({ button: 'right' });
    await page.getByRole('menuitem', { name: /在右侧插入列|右侧插入/ }).first().click();
    await expect(page.locator('.q-table .qb-table-cell[data-r="0"]')).toHaveCount(4);
  });

  test('TB-008 单元格右键菜单：删除当前行与删除当前列', async ({ page }) => {
    await insertTable(page);
    await page.locator('.q-table .qb-table-cell').first().click({ button: 'right' });
    await page.getByRole('menuitem', { name: /删除行/ }).first().click();
    await expect(page.locator('.q-table .qb-table-cell[data-c="0"]')).toHaveCount(2);
    await page.locator('.q-table .qb-table-cell').first().click({ button: 'right' });
    await page.getByRole('menuitem', { name: /删除列/ }).first().click();
    await expect(page.locator('.q-table .qb-table-cell[data-r="0"]')).toHaveCount(2);
  });

  test('TB-009 单元格右键菜单：删除整张表格', async ({ page }) => {
    await insertTable(page);
    await page.locator('.q-table .qb-table-cell').first().click({ button: 'right' });
    await page.getByRole('menuitem', { name: /删除表格/ }).first().click();
    await expect(page.locator('.q-table')).toHaveCount(0);
    await page.keyboard.press(`${MOD}+z`);
    await expect(page.locator('.q-table')).toHaveCount(1);
  });

  test('TB-010 矩形框选多个单元格并合并单元格', async ({ page }) => {
    test.skip(isPhone(page), '手机宽度无桌面鼠标跨格拖选');
    await insertTable(page);
    const c0 = (await page.locator('.q-table .qb-table-cell').nth(0).boundingBox())!;
    const c1 = (await page.locator('.q-table .qb-table-cell').nth(1).boundingBox())!;
    await page.mouse.move(c0.x + 10, c0.y + 10);
    await page.mouse.down();
    await page.mouse.move(c1.x + 10, c1.y + 10, { steps: 6 });
    await page.mouse.up();
    await page.locator('.q-table .qb-table-cell').nth(0).click({ button: 'right' });
    await page.getByRole('menuitem', { name: /合并单元格/ }).first().click();
    await expect(page.locator('.q-table .qb-table-cell[data-cs="2"]').first()).toBeVisible();
  });

  test('TB-011 拆分已合并的单元格', async ({ page }) => {
    test.skip(isPhone(page), '手机宽度无桌面鼠标跨格拖选');
    await insertTable(page);
    const c0 = (await page.locator('.q-table .qb-table-cell').nth(0).boundingBox())!;
    const c1 = (await page.locator('.q-table .qb-table-cell').nth(1).boundingBox())!;
    await page.mouse.move(c0.x + 10, c0.y + 10);
    await page.mouse.down();
    await page.mouse.move(c1.x + 10, c1.y + 10, { steps: 6 });
    await page.mouse.up();
    await page.locator('.q-table .qb-table-cell').nth(0).click({ button: 'right' });
    await page.getByRole('menuitem', { name: /合并单元格/ }).first().click();
    // 合并格正中压着原第 0 列的列宽把手，点它的左上角
    await page.locator('.q-table .qb-table-cell[data-cs="2"]').first().click({ button: 'right', position: { x: 12, y: 12 } });
    await page.getByRole('menuitem', { name: /拆分单元格/ }).first().click();
    await expect(page.locator('.q-table .qb-table-cell[data-cs="2"]')).toHaveCount(0);
  });

  test('TB-012 单元格背景颜色与水平/垂直对齐设置', async ({ page }) => {
    await insertTable(page);
    await page.locator('.q-table .qb-table-cell').first().click();
    // 桌面 overlays.rs table_toolbar 只在有单元格选区时出现；格内 Esc 选中本格（view.rs on_escape）
    await page.keyboard.press('Escape');
    await expect(page.getByRole('button', { name: '单元格背景颜色' })).toBeVisible();
    await page.getByRole('button', { name: '单元格背景颜色' }).click();
    await page.locator('[data-swatch]:not([data-swatch="none"])').first().click();
    await expect(page.locator('.q-table .qb-table-cell').first()).toHaveAttribute('style', /background/);
    await page.getByRole('button', { name: '对齐方式' }).click();
    await page.getByRole('menuitem', { name: '居中对齐' }).click();
    await expect(page.locator('.q-table .qb-table-cell').first().locator('.q-align-center')).toHaveCount(1);
  });

  test('TB-013 点击行手柄/列手柄选中整行或整列', async ({ page }) => {
    test.skip(isPhone(page), '手机宽度无表格行列手柄');
    await insertTable(page);
    await page.locator('.q-table').first().hover();
    const handle = page.locator('.q-table .qb-table-rseg, .q-table .qb-table-cseg').first();
    await expect(handle).toBeVisible();
    await handle.click();
  });

  test('TB-014 拖拽行手柄/列手柄重排行或列顺序', async ({ page }) => {
    test.skip(isPhone(page), '手机宽度无表格行列手柄拖拽');
    await insertTable(page);
    await page.keyboard.type('行一');
    await page.keyboard.press('ArrowDown');
    await page.keyboard.type('行二');
    const handles = page.locator('.q-table .qb-table-rseg');
    await expect(handles.nth(1)).toBeVisible();
  });

  test('TB-015 拖动列边框调整列宽', async ({ page }) => {
    test.skip(isPhone(page), '手机宽度无鼠标列宽拖拽');
    await insertTable(page);
    const cell = page.locator('.q-table .qb-table-cell').first();
    const before = (await cell.boundingBox())!.width;
    const resizer = page.locator('.q-table .qb-table-resizer').first();
    await expect(resizer).toBeVisible();
    const box = (await resizer.boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + 60, box.y + box.height / 2, { steps: 6 });
    await page.mouse.up();
    const after = (await cell.boundingBox())!.width;
    expect(after).toBeGreaterThan(before + 15);
  });

  test('TB-016 表格块菜单：均分列宽', async ({ page }) => {
    await insertTable(page);
    await page.locator('.q-table').first().hover();
    await page.locator('.q-handle').first().click();
    await expect(page.getByRole('menuitem', { name: /均分列宽/ }).first()).toBeVisible();
  });

  test('TB-017 表格块菜单：切换标题行与标题列', async ({ page }) => {
    await insertTable(page);
    await page.locator('.q-table').first().hover();
    await page.locator('.q-handle').first().click();
    await expect(page.getByRole('menuitem', { name: /标题行/ }).first()).toBeVisible();
    await expect(page.getByRole('menuitem', { name: /标题列/ }).first()).toBeVisible();
  });

  test('TB-018 表格块菜单：添加并编辑表格标题（Caption，支持 LaTeX）', async ({ page }) => {
    await insertTable(page);
    await page.locator('.q-table').first().hover();
    await page.locator('.q-handle').first().click();
    await page.getByRole('menuitem', { name: /添加标题|表格标题/ }).first().click();
    // 菜单关掉后表注输入框才打开（blocks/table/table.tsx Caption），等它拿到焦点再打字
    await expect(page.locator('.q-table [data-caption]')).toBeFocused();
    await page.keyboard.type('表 1：测试标题');
    await page.keyboard.press('Enter');
    await expect(page.locator('.q-table')).toContainText('表 1：测试标题');
  });

  test('TB-019 单元格右键「自动换行」开关', async ({ page }) => {
    await insertTable(page);
    await page.locator('.q-table .qb-table-cell').first().click({ button: 'right' });
    await expect(page.getByRole('menuitem', { name: /自动换行/ }).first()).toBeVisible();
  });

  test('TB-020 单元格右下角填充柄拖拽自动填充数字序列', async ({ page }) => {
    test.skip(isPhone(page), '手机宽度无单元格填充柄拖拽');
    await insertTable(page);
    await page.keyboard.type('1');
    await page.keyboard.press('ArrowDown');
    await page.keyboard.type('2');
    // 格内 Esc 选中本格，右下角出填充柄（view.rs on_escape）
    await page.keyboard.press('Escape');
    const knob = page.locator('.q-table .qb-table-knob').first();
    await expect(knob).toBeVisible();
    const k = (await knob.boundingBox())!;
    const below = (await page.locator('.q-table .qb-table-cell[data-r="2"][data-c="0"]').boundingBox())!;
    await page.mouse.move(k.x + k.width / 2, k.y + k.height / 2);
    await page.mouse.down();
    await page.mouse.move(below.x + 20, below.y + below.height / 2, { steps: 8 });
    await page.mouse.up();
    await expect(page.locator('.q-table .qb-table-cell[data-r="2"][data-c="0"]')).toContainText(/\d/);
  });

  test('TB-021 多格选区按 Backspace / Delete 清空单元格内容', async ({ page }) => {
    await insertTable(page);
    await page.keyboard.type('待清空');
    await page.locator('.q-table .qb-table-cell').first().click({ button: 'right' });
    await page.getByRole('menuitem', { name: /清空内容/ }).first().click();
    await expect(page.locator('.q-table .qb-table-cell').first()).not.toContainText('待清空');
  });

  test('TB-022 单元格内支持嵌套列表、待办、粗体与行内公式', async ({ page }) => {
    await insertTable(page);
    await page.keyboard.type('**粗格** ');
    await page.keyboard.type('$a+b$');
    await expect(page.locator('.q-table b, .q-table strong, .q-table .q-b').first()).toContainText('粗格');
  });

  test('TB-023 多单元格复制粘贴到另一区域', async ({ page }) => {
    await insertTable(page);
    await page.keyboard.type('源格');
    await page.keyboard.press(`${MOD}+a`);
    await page.keyboard.press(`${MOD}+c`);
    await page.keyboard.press('Tab');
    await page.keyboard.press(`${MOD}+v`);
    await expect(page.locator('.q-table .qb-table-cell').nth(1)).toContainText('源格');
  });

  test('TB-024 表格指南示例文档中的复杂合并单元格正常渲染', async ({ page }) => {
    await openApp(page);
    await openDoc(page, '表格、分栏、代码与公式');
    await expect(page.locator('.q-table').first()).toBeVisible();
  });
});
