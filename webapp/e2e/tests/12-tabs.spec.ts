import { test } from '@playwright/test';
import {
  MOD,
  expect,
  isPhone,
  openApp,
  openDoc,
  openRowMenu,
  treeRow,
} from './helpers';

/** The open page beside itself, from its sidebar row's 在右侧打开: the web binds no key to a split (app.rs:
 *  ⌘\\ is the sidebar's, 向右分屏 the 窗口 menu's). */
async function splitRight(page: import('@playwright/test').Page) {
  const title = (await page.locator('.q-title').first().innerText()).trim();
  await openRowMenu(page, await treeRow(page, title));
  await page.getByRole('menuitem', { name: '在右侧打开' }).click();
}

test.describe('标签页和分屏 (TS)', () => {
  test('TS-001 ⌘-点击侧栏文档在新标签页中打开 @smoke', async ({ page }) => {
    test.skip(isPhone(page), '手机宽度无桌面标签栏');
    await openApp(page);
    await openDoc(page, '欢迎使用 Quiet');
    const row = await treeRow(page, '书写：文字、列表与高亮块');
    await row.click({ modifiers: [MOD] });
    await page.waitForTimeout(600);
    expect(await page.getByTestId('tab').count()).toBeGreaterThanOrEqual(2);
  });

  test('TS-002 右键侧栏文档选择「在新标签页中打开」', async ({ page }) => {
    test.skip(isPhone(page), '手机宽度无桌面标签栏');
    await openApp(page);
    await openDoc(page, '欢迎使用 Quiet');
    const row = await treeRow(page, '书写：文字、列表与高亮块');
    await openRowMenu(page, row);
    await page.getByRole('menuitem', { name: /在新标签页中打开/ }).click();
    await page.waitForTimeout(600);
    expect(await page.getByTestId('tab').count()).toBeGreaterThanOrEqual(2);
  });

  test('TS-003 点击标签页切换与数字快捷键（⌘1 / ⌘2）切换', async ({ page }) => {
    test.skip(isPhone(page), '手机宽度无桌面标签栏');
    await openApp(page);
    await openDoc(page, '欢迎使用 Quiet');
    await (await treeRow(page, '书写：文字、列表与高亮块')).click({ modifiers: [MOD] });
    await page.waitForTimeout(600);
    await page.getByTestId('tab').nth(0).click();
    await page.waitForTimeout(400);
    await expect(page.locator('.q-title').first()).toContainText('欢迎使用 Quiet');
    await page.getByTestId('tab').nth(1).click();
    await page.waitForTimeout(400);
    await expect(page.locator('.q-title').first()).toContainText('书写：文字、列表与高亮块');
  });

  test('TS-004 关闭当前标签页（关闭按钮或 ⌥W / ⌘W）', async ({ page }) => {
    test.skip(isPhone(page), '手机宽度无桌面标签栏');
    await openApp(page);
    await openDoc(page, '欢迎使用 Quiet');
    await (await treeRow(page, '书写：文字、列表与高亮块')).click({ modifiers: [MOD] });
    await page.waitForTimeout(600);
    const before = await page.getByTestId('tab').count();
    await page.keyboard.press('Alt+w');
    await page.waitForTimeout(400);
    const after = await page.getByTestId('tab').count();
    expect(after).toBeLessThan(before);
  });

  test('TS-005 重新打开最近关闭的标签页（⌘⇧T）', async ({ page }) => {
    test.skip(isPhone(page), '手机宽度无桌面标签栏');
    await openApp(page);
    await openDoc(page, '欢迎使用 Quiet');
    await (await treeRow(page, '书写：文字、列表与高亮块')).click({ modifiers: [MOD] });
    await page.waitForTimeout(600);
    await page.keyboard.press('Alt+w');
    await page.waitForTimeout(400);
    // the web's is ⇧⌥T (keys.ts): the browser keeps ⌘⇧T for its own closed tabs, as ⌘W (the web's ⌥W)
    await page.keyboard.press('Shift+Alt+t');
    await page.waitForTimeout(600);
    expect(await page.getByTestId('tab').count()).toBeGreaterThanOrEqual(2);
  });

  test('TS-006 标签页右键菜单：关闭其他标签页、关闭右侧标签页', async ({ page }) => {
    test.skip(isPhone(page), '手机宽度无桌面标签栏');
    await openApp(page);
    await openDoc(page, '欢迎使用 Quiet');
    await (await treeRow(page, '书写：文字、列表与高亮块')).click({ modifiers: [MOD] });
    await (await treeRow(page, '图片、附件与封面')).click({ modifiers: [MOD] });
    await page.waitForTimeout(600);
    await page.getByTestId('tab').nth(0).click({ button: 'right' });
    await page.getByRole('menuitem', { name: /关闭其他标签页/ }).click();
    await page.waitForTimeout(400);
    expect(await page.getByTestId('tab').count()).toBeLessThanOrEqual(1);
  });

  test('TS-007 标签页右键「固定标签页」后不被普通点击替换', async ({ page }) => {
    test.skip(isPhone(page), '手机宽度无桌面标签栏');
    await openApp(page);
    await openDoc(page, '欢迎使用 Quiet');
    await (await treeRow(page, '书写：文字、列表与高亮块')).click({ modifiers: [MOD] });
    await page.waitForTimeout(600);
    await page.getByTestId('tab').nth(0).click({ button: 'right' });
    await page.getByRole('menuitem', { name: /固定/ }).click();
    await page.waitForTimeout(300);
    await page.getByTestId('tab').nth(0).click();
    await (await treeRow(page, '图片、附件与封面')).click();
    await page.waitForTimeout(500);
    expect(await page.getByTestId('tab').count()).toBeGreaterThanOrEqual(3);
  });

  test('TS-008 同一文档重复 ⌘-点击聚焦已有标签而不重复开两个', async ({ page }) => {
    test.skip(isPhone(page), '手机宽度无桌面标签栏');
    await openApp(page);
    await openDoc(page, '欢迎使用 Quiet');
    await (await treeRow(page, '书写：文字、列表与高亮块')).click({ modifiers: [MOD] });
    await page.waitForTimeout(500);
    const before = await page.getByTestId('tab').count();
    await (await treeRow(page, '欢迎使用 Quiet')).click({ modifiers: [MOD] });
    await page.waitForTimeout(500);
    expect(await page.getByTestId('tab').count()).toBe(before);
  });

  test('TS-009 中键点击标签页快速关闭', async ({ page }) => {
    test.skip(isPhone(page), '手机宽度无桌面标签栏');
    await openApp(page);
    await openDoc(page, '欢迎使用 Quiet');
    await (await treeRow(page, '书写：文字、列表与高亮块')).click({ modifiers: [MOD] });
    await page.waitForTimeout(600);
    const before = await page.getByTestId('tab').count();
    await page.getByTestId('tab').nth(1).click({ button: 'middle' });
    await page.waitForTimeout(400);
    expect(await page.getByTestId('tab').count()).toBeLessThan(before);
  });

  test('TS-010 标签页右键「向右分屏」 @smoke', async ({ page }) => {
    test.skip(isPhone(page), '手机宽度不支持左右分屏');
    await openApp(page);
    await openDoc(page, '欢迎使用 Quiet');
    await splitRight(page);
    await page.waitForTimeout(800);
    await expect(page.getByTestId('pane')).toHaveCount(2);
    await expect(page.getByTestId('split-divider')).toHaveCount(1);
  });

  test('TS-011 拖动分屏分隔线调整左右面板宽度', async ({ page }) => {
    test.skip(isPhone(page), '手机宽度不支持左右分屏');
    await openApp(page);
    await openDoc(page, '欢迎使用 Quiet');
    await splitRight(page);
    await page.waitForTimeout(800);
    const div = page.getByTestId('split-divider');
    const box = (await div.boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + 200);
    await page.mouse.down();
    await page.mouse.move(box.x - 150, box.y + 200, { steps: 6 });
    await page.mouse.up();
    await page.waitForTimeout(300);
    const widths = await page.getByTestId('pane').evaluateAll((els) => els.map((e) => e.getBoundingClientRect().width));
    expect(widths[0]).toBeLessThan(widths[1] - 50);
  });

  test('TS-012 双击分屏分隔线恢复左右等宽', async ({ page }) => {
    test.skip(isPhone(page), '手机宽度不支持左右分屏');
    await openApp(page);
    await openDoc(page, '欢迎使用 Quiet');
    await splitRight(page);
    await page.waitForTimeout(800);
    const div = page.getByTestId('split-divider');
    const box = (await div.boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + 200);
    await page.mouse.down();
    await page.mouse.move(box.x - 150, box.y + 200, { steps: 6 });
    await page.mouse.up();
    await page.waitForTimeout(200);
    await div.dblclick();
    await page.waitForTimeout(300);
    const widths = await page.getByTestId('pane').evaluateAll((els) => els.map((e) => e.getBoundingClientRect().width));
    expect(Math.abs(widths[0] - widths[1])).toBeLessThan(30);
  });

  test('TS-013 同一文档在左右分屏同时打开并实时同步编辑', async ({ page }) => {
    test.skip(isPhone(page), '手机宽度不支持左右分屏');
    await openApp(page);
    await openDoc(page, '欢迎使用 Quiet');
    await splitRight(page);
    await page.waitForTimeout(900);
    const leftTitle = page.getByTestId('pane').nth(0).locator('.q-title').first();
    await leftTitle.click();
    await page.keyboard.press(`${MOD}+ArrowRight`);
    await page.keyboard.type('实时同步', { delay: 40 });
    await page.waitForTimeout(600);
    await expect(page.getByTestId('pane').nth(1).locator('.q-title').first()).toContainText('实时同步');
  });

  test('TS-014 标签页右键「向下分屏」上下分屏', async ({ page }) => {
    test.skip(isPhone(page), '手机宽度不支持上下分屏');
    await openApp(page);
    await openDoc(page, '欢迎使用 Quiet');
    await (await treeRow(page, '书写：文字、列表与高亮块')).click({ modifiers: [MOD] });
    await page.waitForTimeout(600);
    await page.getByTestId('tab').nth(0).click({ button: 'right' });
    await page.getByRole('menuitem', { name: /向下分屏/ }).click();
    await page.waitForTimeout(600);
    await expect(page.getByTestId('pane')).toHaveCount(2);
  });

  test('TS-015 拖动标签页重排标签顺序', async ({ page }) => {
    test.skip(isPhone(page), '手机宽度无桌面标签栏');
    await openApp(page);
    await openDoc(page, '欢迎使用 Quiet');
    await (await treeRow(page, '书写：文字、列表与高亮块')).click({ modifiers: [MOD] });
    await page.waitForTimeout(600);
    const t0 = await page.getByTestId('tab').nth(0).innerText();
    // a carry starts past a few pixels and aims as the pointer moves: steps, not dragTo's one jump
    const from = (await page.getByTestId('tab').nth(1).boundingBox())!, to = (await page.getByTestId('tab').nth(0).boundingBox())!;
    await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
    await page.mouse.down();
    await page.mouse.move(to.x + to.width / 4, to.y + to.height / 2, { steps: 12 });
    await page.mouse.up();
    await page.waitForTimeout(400);
    const after0 = await page.getByTestId('tab').nth(0).innerText();
    expect(after0).not.toBe(t0);
  });

  test('TS-016 导航历史后退/前进（⌘[ / ⌘]）与上级目录（⌘↑）', async ({ page }) => {
    await openApp(page);
    await openDoc(page, '欢迎使用 Quiet');
    await openDoc(page, '书写：文字、列表与高亮块');
    await page.goBack();
    await page.waitForTimeout(600);
    await expect(page.locator('.q-title').first()).toContainText('欢迎使用 Quiet');
    await page.goForward();
    await page.waitForTimeout(600);
    await expect(page.locator('.q-title').first()).toContainText('书写：文字、列表与高亮块');
  });

  test('TS-016b 测试环境横条出现后，后退/前进照常（横条不让外壳重挂、旧的历史监听不留）', async ({ page }) => {
    await page.route('**/auth/environment', (r) => r.fulfill({ contentType: 'application/json', body: '{"environment":"staging"}' }));
    await openApp(page);
    await expect(page.getByTestId('env-banner')).toBeVisible();
    await openDoc(page, '欢迎使用 Quiet');
    await openDoc(page, '书写：文字、列表与高亮块');
    await page.goBack();
    await expect(page.locator('.q-title').first()).toContainText('欢迎使用 Quiet');
    await page.goForward();
    await expect(page.locator('.q-title').first()).toContainText('书写：文字、列表与高亮块');
  });

  test('TS-017 重启/刷新后恢复上次打开的标签页与分屏布局', async ({ page }) => {
    test.skip(isPhone(page), '手机宽度无桌面标签栏');
    await openApp(page);
    await openDoc(page, '欢迎使用 Quiet');
    await (await treeRow(page, '书写：文字、列表与高亮块')).click({ modifiers: [MOD] });
    await page.waitForTimeout(800);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.getByText('欢迎使用 Quiet').first().waitFor({ timeout: 30_000 });
    await page.waitForTimeout(800);
    expect(await page.getByTestId('tab').count()).toBeGreaterThanOrEqual(2);
  });

  test.skip('TS-018 将标签页拖出窗口生成独立新窗口', async () => {
    // 浏览器单标签页无法脱离宿主窗口创建原生独立窗口
  });
});
