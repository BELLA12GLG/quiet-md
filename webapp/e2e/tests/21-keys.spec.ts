import { test, type Page } from '@playwright/test';
import { MOD, ensureSidebar, expect, focusBody, isPhone, leaveSettings, newBlankDoc, openApp, openDoc, openRowMenu, openSettings, settingsPage, treeRow, waitForSave } from './helpers';

// 快捷键 as the desktop's web build binds them (app.rs bind_keys, shortcuts.rs NEW_DOC, zoom.rs, focus.rs,
// file_history.rs): parity.md 65–76.

// drawn dark now (data-theme, or the system's when none is set: 跟随系统 the first time)
const theme = (page: Page) => page.evaluate(() => { const t = document.documentElement.dataset.theme; return t ? t === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches; });
const textSize = (page: Page) => page.locator('.q-root .q-blocks .q-text').first().evaluate((el) => parseFloat(getComputedStyle(el).fontSize));

test.describe('快捷键 (KP)', () => {
  test('KP-065 ⌥⌘N 新建文档，光标在正文里也生效', async ({ page }) => {
    test.skip(isPhone(page), '手机没有键盘快捷键');
    await openApp(page);
    await openDoc(page, '欢迎使用 Quiet');
    await focusBody(page);
    const before = page.url();
    await page.keyboard.press(`${MOD}+Alt+KeyN`);
    await page.waitForURL((u) => u.href !== before && u.pathname.startsWith('/d/'), { timeout: 15_000 });
    await expect(page.locator('.q-title').first()).not.toContainText('欢迎使用 Quiet');
  });

  test('KP-066 光标在正文时 ⌘[ ⌘] 后退前进、⇧⌘D 深浅色照常可用（068 ⇧⌘D）', async ({ page }) => {
    test.skip(isPhone(page), '手机没有键盘快捷键');
    await openApp(page);
    await newBlankDoc(page, '快捷键甲');
    const a = page.url();
    await newBlankDoc(page, '快捷键乙');
    const b = page.url();
    await focusBody(page);
    await page.keyboard.press(`${MOD}+BracketLeft`);
    await expect(page).toHaveURL(a);
    await focusBody(page);
    await page.keyboard.press(`${MOD}+BracketRight`);
    await expect(page).toHaveURL(b);
    await focusBody(page);
    const was = await theme(page);
    await page.keyboard.press(`${MOD}+Shift+KeyD`);
    await expect.poll(() => theme(page)).not.toBe(was);
    await page.keyboard.press(`${MOD}+Shift+KeyD`);
    await expect.poll(() => theme(page)).toBe(was);
  });

  test('KP-067 ⌘\\ 收起与展开侧栏，不分屏', async ({ page }) => {
    test.skip(isPhone(page), '手机宽度使用抽屉侧栏');
    await openApp(page);
    await openDoc(page, '欢迎使用 Quiet');
    const sidebar = page.getByTestId('sidebar');
    await expect(sidebar).toBeVisible();
    await focusBody(page);
    await page.keyboard.press(`${MOD}+Backslash`);
    await expect(sidebar).toBeHidden();
    await page.keyboard.press(`${MOD}+Backslash`);
    await expect(sidebar).toBeVisible();
    await expect(page.getByTestId('pane')).toHaveCount(1);
  });

  test('KP-069 ⌘= ⌘- ⌘0 只缩放正文', async ({ page }) => {
    test.skip(isPhone(page), '手机没有键盘快捷键');
    await openApp(page);
    await openDoc(page, '欢迎使用 Quiet');
    const base = await textSize(page);
    const ui = await page.getByTestId('sidebar').evaluate((el) => getComputedStyle(el).fontSize);
    await focusBody(page);
    await page.keyboard.press(`${MOD}+Equal`);
    await expect.poll(() => textSize(page)).toBeGreaterThan(base);
    await expect(page.getByText(/^\d+%$/).first()).toBeVisible();
    await page.keyboard.press(`${MOD}+Minus`);
    await page.keyboard.press(`${MOD}+Minus`);
    await expect.poll(() => textSize(page)).toBeLessThan(base);
    await page.keyboard.press(`${MOD}+Digit0`);
    await expect.poll(() => textSize(page)).toBe(base);
    // the sidebar keeps its size: the browser's own zoom didn't run
    expect(await page.getByTestId('sidebar').evaluate((el) => getComputedStyle(el).fontSize)).toBe(ui);
    expect(await page.evaluate(() => window.visualViewport?.scale ?? 1)).toBe(1);
  });

  test('KP-070 ⌘⇧O 新建文件夹：命名对话框，回车新建，Esc 取消', async ({ page }) => {
    test.skip(isPhone(page), '手机没有键盘快捷键');
    await openApp(page);
    await ensureSidebar(page);
    await page.keyboard.press(`${MOD}+Shift+KeyO`);
    const dlg = page.getByTestId('confirm');
    await expect(dlg).toContainText('新建文件夹');
    await expect(dlg).toContainText(/文件夹只保存在这个浏览器里|文件夹在云端/);
    await page.keyboard.press('Escape');
    await expect(dlg).toBeHidden();
    await page.keyboard.press(`${MOD}+Shift+KeyO`);
    await page.getByTestId('confirm-field').fill('键盘新建夹');
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('tree')).toContainText('键盘新建夹');
  });

  test('KP-071 文档外 ⌘Z / ⇧⌘Z 撤销、重做删除与重命名', async ({ page }) => {
    test.skip(isPhone(page), '手机没有键盘快捷键');
    await openApp(page);
    await newBlankDoc(page, '撤销删除甲');
    await waitForSave(page, 600);
    await openRowMenu(page, await treeRow(page, '撤销删除甲'));
    await page.getByRole('menuitem', { name: '删除' }).click();
    await page.getByTestId('confirm-ok').click();
    await expect(page.getByTestId('tree')).not.toContainText('撤销删除甲');
    // the keys not in a page or a field
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    await page.keyboard.press(`${MOD}+KeyZ`);
    await expect(page.getByText('已撤销：删除')).toBeVisible();
    await expect(page.getByTestId('tree')).toContainText('撤销删除甲');
    await page.keyboard.press(`${MOD}+Shift+KeyZ`);
    await expect(page.getByText('已重做：删除')).toBeVisible();
    await expect(page.getByTestId('tree')).not.toContainText('撤销删除甲');
    await page.keyboard.press(`${MOD}+KeyZ`);
    await expect(page.getByTestId('tree')).toContainText('撤销删除甲');
    // in the page ⌘Z is the page's own: the files stay
    await openDoc(page, '撤销删除甲');
    await focusBody(page);
    await page.keyboard.press(`${MOD}+KeyZ`);
    await expect(page.getByTestId('tree')).toContainText('撤销删除甲');
  });

  test('KP-076 设置 › 快捷键：录制新键位、冲突解绑、移除、恢复默认', async ({ page }) => {
    test.skip(isPhone(page), '手机没有键盘快捷键');
    await openApp(page);
    await openSettings(page);
    await settingsPage(page, 'shortcuts');
    const row = page.getByTestId('shortcut-search');
    // 搜索文档 (⌘J) recorded as ⌥⌘K, then as ⌘, (打开设置's)
    await row.getByTestId('shortcut-key').click();
    await expect(row.getByTestId('shortcut-recorder')).toContainText('按下组合键，回车保存');
    // no ⌘ ⌃ ⌥: refused
    await page.keyboard.press('KeyK');
    await expect(row.getByTestId('shortcut-error')).toBeVisible();
    await page.keyboard.press(`${MOD}+Alt+KeyK`);
    await page.keyboard.press('Enter');
    await expect(row.getByTestId('shortcut-recorder')).toHaveCount(0);
    await expect(row.getByTestId('shortcut-reset')).toBeVisible();
    await expect(page.getByTestId('shortcuts-reset-all')).toBeVisible();
    // taking 打开设置's ⌘, says so, and leaves it with none
    const settingsRow = page.getByTestId('shortcut-settings');
    await row.getByTestId('shortcut-key').click();
    await page.keyboard.press(`${MOD}+Comma`);
    await expect(row.getByTestId('shortcut-taken')).toContainText('打开设置');
    await page.keyboard.press('Enter');
    await expect(settingsRow.getByTestId('shortcut-key')).toContainText('未设置');
    // the new key works, the old one doesn't
    await leaveSettings(page);
    await page.keyboard.press(`${MOD}+KeyJ`);
    await page.waitForTimeout(300);
    await expect(page.getByTestId('search-dialog')).toHaveCount(0);
    // ⌘, is 搜索文档's now, not 打开设置's
    await page.keyboard.press(`${MOD}+Comma`);
    await expect(page.getByTestId('search-dialog')).toBeVisible();
    await expect(page).not.toHaveURL(/settings/);
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('search-dialog')).toHaveCount(0);
    // kept after a reload; 全部恢复默认 brings ⌘J and ⌘, back
    // by its address (routes.ts /settings/<page>): signed out on a wider window the helper's way in is ⌘,,
    // which is 搜索文档's by now
    await page.goto(new URL('/settings/shortcuts', page.url()).href);
    await page.getByTestId('shortcut-search').waitFor({ timeout: 30_000 });
    await expect(page.getByTestId('shortcut-search').getByTestId('shortcut-key')).toContainText(',');
    await page.getByTestId('shortcuts-reset-all').click();
    await expect(page.getByTestId('shortcut-search').getByTestId('shortcut-key')).toContainText('J');
    // 移除: none
    await page.getByTestId('shortcut-search').getByTestId('shortcut-key').hover();
    await expect(page.getByTestId('shortcut-search').getByTestId('shortcut-clear')).toBeVisible();
    await page.getByTestId('shortcut-search').getByTestId('shortcut-clear').click();
    await expect(page.getByTestId('shortcut-search').getByTestId('shortcut-key')).toContainText('未设置');
    await page.getByTestId('shortcut-search').getByTestId('shortcut-reset').click();
    await expect(page.getByTestId('shortcut-search').getByTestId('shortcut-key')).toContainText('J');
  });

  test('KP-072 F6 / ⇧F6 在侧栏、顶栏、正文间循环', async ({ page }) => {
    test.skip(isPhone(page), '手机没有键盘快捷键');
    await openApp(page);
    await openDoc(page, '欢迎使用 Quiet');
    await focusBody(page);
    const where = () => page.evaluate(() => { const a = document.activeElement; return a?.closest('[data-testid=sidebar]') ? 'sidebar' : a?.closest('[data-testid=top-bar]') ? 'bar' : a?.closest('[contenteditable=true]') ? 'page' : 'other'; });
    await page.keyboard.press('F6');
    await expect.poll(where).toBe('sidebar');
    await page.keyboard.press('F6');
    await expect.poll(where).toBe('bar');
    await page.keyboard.press('F6');
    await expect.poll(where).toBe('page');
    await page.keyboard.press('Shift+F6');
    await expect.poll(where).toBe('bar');
  });

  test('KP-073 侧栏树里 ⇧F10 打开当前行菜单', async ({ page }) => {
    test.skip(isPhone(page), '手机没有键盘快捷键');
    await openApp(page);
    await openDoc(page, '欢迎使用 Quiet');
    await page.keyboard.press('F6');
    await page.keyboard.press('Shift+F10');
    await expect(page.getByRole('menuitem', { name: '重命名' }).first()).toBeVisible();
    await page.keyboard.press('Escape');
  });

  test('KP-074 ⌘J 再按一次关闭搜索', async ({ page }) => {
    test.skip(isPhone(page), '手机没有键盘快捷键');
    await openApp(page);
    await page.keyboard.press(`${MOD}+KeyJ`);
    await expect(page.getByTestId('search-dialog')).toBeVisible();
    await page.keyboard.press(`${MOD}+KeyJ`);
    await expect(page.getByTestId('search-dialog')).toHaveCount(0);
  });

  test('KP-075 ⌃⇧↩ 进入与退出专注模式', async ({ page }) => {
    test.skip(isPhone(page), '手机没有键盘快捷键');
    await openApp(page);
    await openDoc(page, '欢迎使用 Quiet');
    await page.keyboard.press('Control+Shift+Enter');
    await expect(page.getByTestId('focus-strip')).toBeAttached();
    await page.keyboard.press('Control+Shift+Enter');
    await expect(page.getByTestId('focus-strip')).toHaveCount(0);
  });
});
