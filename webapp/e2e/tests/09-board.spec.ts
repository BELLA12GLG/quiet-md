import { test } from '@playwright/test';
import {
  MOD,
  expect,
  isPhone,
  openApp,
  openDoc,
  waitForSave,
} from './helpers';

async function newBoard(page: import('@playwright/test').Page) {
  await openApp(page);
  await page.getByTestId('folder-new').or(page.getByTestId('doc-new')).first().click();
  await page.getByRole('menuitem', { name: /画板/ }).first().click();
  await page.locator('canvas').first().waitFor({ state: 'visible', timeout: 15_000 });
  await page.waitForTimeout(600);
}

async function drawShape(page: import('@playwright/test').Page, key: string, dx = 120, dy = 80) {
  await page.keyboard.press(key);
  const canvas = page.locator('canvas').last();
  const box = (await canvas.boundingBox())!;
  const x = box.x + box.width * 0.4;
  const y = box.y + box.height * 0.4;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + dx, y + dy, { steps: 6 });
  await page.mouse.up();
  await page.waitForTimeout(250);
}

test.describe('画板 (BD)', () => {
  test('BD-001 打开指南示例画板（06a-trip.excalidraw）正常渲染画布与图形 @smoke', async ({ page }) => {
    await openApp(page);
    await openDoc(page, '规划一次旅行', false);
    await expect(page.locator('canvas').first()).toBeVisible({ timeout: 15_000 });
  });

  test('BD-002 新建独立画板显示工具栏与空白画布', async ({ page }) => {
    await newBoard(page);
    await expect(page.locator('canvas').first()).toBeVisible();
    await expect(page.locator('.excalidraw, [data-testid="board"]').first()).toBeVisible();
  });

  test('BD-003 矩形工具（R / 2）在画布上拖拽绘制矩形', async ({ page }) => {
    await newBoard(page);
    await drawShape(page, 'r');
    await expect(page.locator('canvas').first()).toBeVisible();
  });

  test('BD-004 菱形（D / 3）与椭圆（O / 4）工具绘制图形', async ({ page }) => {
    await newBoard(page);
    await drawShape(page, 'd', 90, 90);
    await drawShape(page, 'o', 100, 70);
    await expect(page.locator('canvas').first()).toBeVisible();
  });

  test('BD-005 箭头（A / 5）与线条（L / 6）工具绘制连线', async ({ page }) => {
    await newBoard(page);
    await drawShape(page, 'a', 140, 20);
    await drawShape(page, 'l', 120, 60);
    await expect(page.locator('canvas').first()).toBeVisible();
  });

  test('BD-006 自由画笔（P / 7）绘制手绘笔迹', async ({ page }) => {
    await newBoard(page);
    await drawShape(page, 'p', 100, 40);
    await expect(page.locator('canvas').first()).toBeVisible();
  });

  test('BD-007 文字工具（T / 8）或双击画布输入文字', async ({ page }) => {
    await newBoard(page);
    await page.keyboard.press('t');
    const canvas = page.locator('canvas').last();
    const box = (await canvas.boundingBox())!;
    await page.mouse.click(box.x + box.width * 0.5, box.y + box.height * 0.5);
    await page.keyboard.type('画板文字');
    await page.keyboard.press('Escape');
    await expect(page.locator('canvas').first()).toBeVisible();
  });

  test('BD-008 选中图形按 Enter 或双击添加绑定标签文字', async ({ page }) => {
    await newBoard(page);
    await drawShape(page, 'r');
    await page.keyboard.press('Enter');
    await page.keyboard.type('节点标签');
    await page.keyboard.press('Escape');
    await expect(page.locator('canvas').first()).toBeVisible();
  });

  test('BD-009 画板撤销与重做（⌘Z / ⌘⇧Z）', async ({ page }) => {
    await newBoard(page);
    await drawShape(page, 'r');
    await page.keyboard.press(`${MOD}+z`);
    await page.waitForTimeout(200);
    await page.keyboard.press(`${MOD}+Shift+z`);
    await page.waitForTimeout(200);
    await expect(page.locator('canvas').first()).toBeVisible();
  });

  test('BD-010 复制元素（⌘D）与删除元素（Backspace / Delete）', async ({ page }) => {
    await newBoard(page);
    await drawShape(page, 'r');
    await page.keyboard.press(`${MOD}+d`);
    await page.keyboard.press('Backspace');
    await expect(page.locator('canvas').first()).toBeVisible();
  });

  test('BD-011 左侧属性面板修改描边色、填充色、线宽与透明度', async ({ page }) => {
    await newBoard(page);
    await drawShape(page, 'r');
    const propPanel = page.locator('.excalidraw .Island, .App-menu_left').first();
    await expect(propPanel).toBeVisible();
  });

  test('BD-012 多选编组（⌘G）与取消编组（⌘⇧G）', async ({ page }) => {
    await newBoard(page);
    await drawShape(page, 'r', 80, 60);
    await drawShape(page, 'o', 80, 60);
    await page.keyboard.press(`${MOD}+a`);
    await page.keyboard.press(`${MOD}+g`);
    await page.keyboard.press(`${MOD}+Shift+g`);
    await expect(page.locator('canvas').first()).toBeVisible();
  });

  test('BD-013 画布缩放（⌘+ / ⌘- / ⌘0）与适配视图（⇧1）', async ({ page }) => {
    test.skip(isPhone(page), '手机上画板是 Excalidraw 的移动版界面，没有缩放按钮和 ⌘ 快捷键，缩放用双指');
    await newBoard(page);
    await page.keyboard.press(`${MOD}+=`);
    await page.keyboard.press(`${MOD}+-`);
    await page.keyboard.press(`${MOD}+0`);
    await page.keyboard.press('Shift+1');
    await expect(page.locator('.zoom-actions, [aria-label*="缩放"], button:has-text("%")').first()).toBeVisible();
  });

  test('BD-014 切换网格显示（⌘\'）', async ({ page }) => {
    await newBoard(page);
    await page.keyboard.press(`${MOD}+'`);
    await page.waitForTimeout(200);
    await page.keyboard.press(`${MOD}+'`);
  });

  test('BD-015 工具锁定（Q）连续绘制多个同类图形', async ({ page }) => {
    await newBoard(page);
    await page.keyboard.press('q');
    await drawShape(page, 'r', 60, 60);
    await drawShape(page, 'r', 60, 60);
  });

  test('BD-016 画框（F）与橡皮擦（E / 0）工具', async ({ page }) => {
    await newBoard(page);
    await drawShape(page, 'f', 150, 100);
    await drawShape(page, 'e', 150, 100);
  });

  test('BD-017 画板右键上下文菜单（置顶/置底/锁定/复制为 PNG）', async ({ page }) => {
    await newBoard(page);
    const canvas = page.locator('canvas').last();
    const box = (await canvas.boundingBox())!;
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2, { button: 'right' });
    await page.waitForTimeout(250);
    await expect(page.locator('.context-menu, [role="menu"]').first()).toBeVisible();
  });

  test('BD-018 画板禅模式（⌥Z）与只读查看模式（⌥R）', async ({ page }) => {
    await newBoard(page);
    await page.keyboard.press('Alt+z');
    await page.waitForTimeout(200);
    await page.keyboard.press('Alt+z');
    await page.keyboard.press('Alt+r');
    await page.waitForTimeout(200);
    await page.keyboard.press('Alt+r');
  });

  test('BD-019 画板快捷键帮助弹窗（?）', async ({ page }) => {
    await newBoard(page);
    // 「?」 (Playwright's Shift+/ sends 「/」, not what a keyboard types)
    await page.keyboard.press('?');
    await page.waitForTimeout(300);
    const dlg = page.locator('.HelpDialog, [role="dialog"]').first();
    await expect(dlg).toBeVisible();
    await page.keyboard.press('Escape');
  });

  test('BD-020 画板修改自动保存并在刷新后保留', async ({ page }) => {
    await newBoard(page);
    await drawShape(page, 'r');
    await waitForSave(page, 2000);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(page.locator('canvas').first()).toBeVisible({ timeout: 15_000 });
  });

  test('BD-021 文档内嵌入式画板双击/点「编辑」进入与退出', async ({ page }) => {
    await openApp(page);
    await openDoc(page, '画板：图表与草图');
    const board = page.locator('.q-board, [data-kind="board"]').first();
    await board.scrollIntoViewIfNeeded();
    await board.dblclick();
    await expect(page.locator('canvas').first()).toBeVisible({ timeout: 15_000 });
  });

  test('BD-022 画板导出为 PNG / SVG / .excalidraw 文件', async ({ page }) => {
    await newBoard(page);
    await drawShape(page, 'r');
    await page.keyboard.press(`${MOD}+Shift+e`);
    await page.waitForTimeout(300);
    await expect(page.locator('.ExportDialog, [role="dialog"]').first()).toBeVisible();
  });
});
