// The GPUI build's behaviour where the web had drifted from it (web-stack-shots/navuser-1216/parity.md):
// each case names its item there, and asserts what src/ does.
import { test, type Page } from '@playwright/test';
import { closeDrawer, ensureSidebar, expect, focusBody, isPhone, newBlankDoc, openApp, openDocMore, openRootPage, openRowMenu, openSettings, openSubmenu, leaveSettings, settingsPage, treeRow, waitForSave } from './helpers';

/** The first top-level folder's page. */
const rootPage = (page: Page) => openRootPage(page);

/** 新建 › `kind` from the folder page in front. */
async function fromNew(page: Page, kind: string | RegExp) {
  if (isPhone(page)) await closeDrawer(page);
  await page.getByTestId('folder-new').or(page.getByTestId('phone-new')).first().click();
  await page.waitForTimeout(250);
  await page.getByRole('menuitem', { name: kind, exact: typeof kind === 'string' }).first().click();
  await page.waitForTimeout(600);
}

/** The selected row in the tree: the page in front. */
const selectedRow = (page: Page) => page.locator('[data-testid=tree-row][data-selected=true]').first();

test.describe('GPUI 行为对照 (PR)', () => {
  test('PR-002 批量操作在侧栏里：顶层文件夹菜单进入，行前复选框，已选 N 项，底部工具栏，批量右键菜单', async ({ page }) => {
    await openApp(page);
    await ensureSidebar(page);
    const at = page.url();
    const head = page.getByTestId('root-heading').first();
    await openRowMenu(page, head);
    await page.getByTestId('rr-batch').click();
    await page.waitForTimeout(300);
    await ensureSidebar(page);
    // in the sidebar, the page stays (local_folders.rs rr-batch: no folder page)
    await expect(page.getByTestId('sb-batch')).toBeVisible();
    expect(page.url()).toBe(at);
    await expect(page.getByTestId('sb-batch-count')).toHaveText('已选 0 项');
    await expect(page.getByTestId('sb-batch-tools')).toBeVisible();
    await expect(page.getByTestId('account').or(page.getByTestId('sign-in'))).toHaveCount(0);
    await expect(page.getByTestId('bt-delete')).toBeDisabled();
    // a click checks a row (a folder too) instead of opening it
    const welcome = page.getByTestId('tree-row').filter({ hasText: '欢迎使用 Quiet' }).first();
    const folder = page.locator('[data-testid=tree-row][data-title="画板"]').first();
    await welcome.click();
    await folder.click();
    await expect(welcome).toHaveAttribute('data-checked', 'true');
    await expect(folder).toHaveAttribute('data-checked', 'true');
    await expect(page.getByTestId('sb-batch-count')).toHaveText('已选 2 项');
    expect(page.url()).toBe(at);
    await folder.click();
    await expect(page.getByTestId('sb-batch-count')).toHaveText('已选 1 项');
    // 全选 then none
    await page.getByTestId('sb-batch-all').click();
    const all = Number((await page.getByTestId('sb-batch-count').innerText()).match(/\d+/)![0]);
    expect(all).toBeGreaterThan(2);
    expect(all).toBeLessThanOrEqual(50);
    await page.getByTestId('sb-batch-all').click();
    await expect(page.getByTestId('sb-batch-count')).toHaveText('已选 0 项');
    // 删除 from the footer's toolbar
    await welcome.click();
    await page.getByTestId('bt-delete').click();
    await page.getByTestId('confirm-ok').click();
    await expect(page.getByTestId('tree-row').filter({ hasText: '欢迎使用 Quiet' })).toHaveCount(0);
    await expect(page.getByTestId('sb-batch-count')).toHaveText('已选 0 项');
    await page.getByTestId('sb-batch-exit').click();
    await expect(page.getByTestId('sb-batch')).toHaveCount(0);
    await expect(page.getByTestId('row-check')).toHaveCount(0);
    if (isPhone(page)) return;
    // Shift-click starts it with that row; a right-click checks the row and opens the batch's menu
    const rows = page.locator('[data-testid=tree-row][data-depth="1"]');
    const first = await rows.nth(0).getAttribute('data-title');
    const second = await rows.nth(1).getAttribute('data-title');
    await rows.nth(0).click({ modifiers: ['Shift'] });
    await expect(page.getByTestId('sb-batch-count')).toHaveText('已选 1 项');
    await rows.nth(1).click({ button: 'right' });
    const menu = page.getByRole('menu');
    await expect(menu).toContainText('已选 2 项');
    for (const name of ['创建副本', '移动到', '移到最前', '移到最后', '删除']) await expect(menu.getByRole('menuitem', { name, exact: true })).toBeVisible();
    await menu.getByRole('menuitem', { name: '移到最后', exact: true }).click();
    const titles = await page.locator('[data-testid=tree-row][data-depth="1"]').evaluateAll((els) => els.map((e) => e.getAttribute('data-title')));
    expect(titles.slice(-2), '移到最后: the two at the end, in their order').toEqual([first, second]);
    await expect(page.getByRole('menu')).toHaveCount(0);
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('sb-batch'), 'Esc leaves it').toHaveCount(0);
  });

  test('PR-003 点文件夹名：打开它的页面，每点一次展开或收起；关掉「点击文件夹名时展开」后只打开', async ({ page }) => {
    await openApp(page);
    await ensureSidebar(page);
    const row = page.locator('[data-testid=tree-row][data-title="画板"]').first();
    await expect(row).toHaveAttribute('data-row-open', '0');
    await row.click();
    await page.waitForURL((u) => u.pathname.startsWith('/f/'), { timeout: 15_000 });
    const at = page.url();
    await ensureSidebar(page);
    await expect(row, 'the first click opens its page and unfolds it').toHaveAttribute('data-row-open', '1');
    await row.click();
    await expect(row, 'a second click folds it (folder_click: every click flips the fold)').toHaveAttribute('data-row-open', '0');
    expect(page.url(), 'and stays on its page').toBe(at);
    // the heading folds as its page opens too
    const head = page.getByTestId('root-heading').first();
    await head.click();
    await page.waitForURL((u) => u.href !== at, { timeout: 15_000 });
    await ensureSidebar(page);
    await expect(head).toHaveAttribute('data-row-open', '0');
    await head.getByTestId('root-fold').click();
    // 设置 › 通用 › 点击文件夹名时展开 off: the name only opens the page
    await openSettings(page);
    if (isPhone(page)) await closeDrawer(page);
    await page.getByTestId('pref-folder-name-unfolds').click();
    await leaveSettings(page);
    await ensureSidebar(page);
    await row.click();
    await page.waitForURL((u) => u.href === at, { timeout: 15_000 });
    await ensureSidebar(page);
    await expect(row, 'off: the name leaves the fold alone').toHaveAttribute('data-row-open', '0');
    await row.getByTestId('row-fold').click();
    await expect(row, 'its arrow still unfolds it').toHaveAttribute('data-row-open', '1');
  });

  test('PR-008 「置顶」里的行可以拖动调整顺序，刷新后保持', async ({ page }) => {
    test.skip(isPhone(page), '手机上置顶靠长按菜单，不拖动（sidebar.rs pin_drag 只在指针设备上）');
    await openApp(page);
    for (const name of ['欢迎使用 Quiet', '画板']) {
      await openRowMenu(page, page.locator(`[data-testid=tree-row][data-title="${name}"]`).first());
      await page.getByRole('menuitem', { name: /置顶/ }).first().click();
      await page.waitForTimeout(400);
    }
    const pins = page.locator('[data-pin-path]');
    await expect(pins).toHaveCount(2);
    const was = await pins.evaluateAll((els) => els.map((e) => e.getAttribute('data-title')));
    const a = (await pins.nth(1).boundingBox())!, b = (await pins.nth(0).boundingBox())!;
    await page.mouse.move(a.x + 60, a.y + a.height / 2);
    await page.mouse.down();
    await page.mouse.move(a.x + 60, a.y + a.height / 2 - 8, { steps: 3 });
    await page.mouse.move(b.x + 60, b.y + 4, { steps: 8 });
    await page.mouse.up();
    await page.waitForTimeout(400);
    const now = await pins.evaluateAll((els) => els.map((e) => e.getAttribute('data-title')));
    expect(now).toEqual([was[1], was[0]]);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.locator('[data-pin-path]').nth(1).waitFor({ timeout: 30_000 });
    expect(await page.locator('[data-pin-path]').evaluateAll((els) => els.map((e) => e.getAttribute('data-title')))).toEqual(now);
    // in the library, as the desktop keeps it (pins.rs pin_order), not this browser's prefs: they go, the order stays
    await page.evaluate(() => { for (const k of Object.keys(localStorage)) if (k.includes('prefs')) { const v = JSON.parse(localStorage.getItem(k)!); delete v.pinOrder; localStorage.setItem(k, JSON.stringify(v)); } });
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.locator('[data-pin-path]').nth(1).waitFor({ timeout: 30_000 });
    expect(await page.locator('[data-pin-path]').evaluateAll((els) => els.map((e) => e.getAttribute('data-title')))).toEqual(now);
    // a new pin goes on top (app.rs toggle_pin, pins.rs top_key)
    await openRowMenu(page, page.locator(`[data-testid=tree-row][data-title="数据库"]`).first());
    await page.getByRole('menuitem', { name: /置顶/ }).first().click();
    await expect(page.locator('[data-pin-path]')).toHaveCount(3);
    expect(await page.locator('[data-pin-path]').evaluateAll((els) => els.map((e) => e.getAttribute('data-title')))).toEqual(['数据库', ...now]);
  });

  test('PR-009 自动排序时只改同级顺序的拖动弹回原位，并提示「当前按自动顺序排列」', async ({ page }) => {
    test.skip(isPhone(page), '手机上侧栏的行不拖动');
    await openApp(page);
    await rootPage(page);
    await page.getByTestId('folder-view').click();
    await page.getByRole('menuitemcheckbox', { name: /^标题/ }).first().click();
    await page.keyboard.press('Escape');
    await page.waitForTimeout(400);
    const rows = page.locator('[data-testid=tree-row][data-depth="1"]');
    const was = await rows.evaluateAll((els) => els.map((e) => e.getAttribute('data-title')));
    const a = (await rows.last().boundingBox())!, b = (await rows.first().boundingBox())!;
    await page.mouse.move(a.x + 60, a.y + a.height / 2);
    await page.mouse.down();
    await page.mouse.move(a.x + 60, a.y + a.height / 2 - 8, { steps: 3 });
    await page.mouse.move(b.x + 60, b.y + 3, { steps: 10 });
    await page.mouse.up();
    await expect(page.getByText('当前按自动顺序排列')).toBeVisible();
    await page.waitForTimeout(400);
    expect(await rows.evaluateAll((els) => els.map((e) => e.getAttribute('data-title')))).toEqual(was);
  });

  test('PR-010/044 顶层文件夹的「…」只管理它（新建在「+」），重命名带说明，有展开的才给「全部折叠」；它页面的「…」是页面版', async ({ page }) => {
    await openApp(page);
    await ensureSidebar(page);
    const head = page.getByTestId('root-heading').first();
    const menu = page.getByRole('menu');
    // its "…": no 新建 (local_folders.rs `create`), 批量管理 first
    await head.hover();
    await head.getByTestId('row-more').click();
    await expect(menu.getByRole('menuitem').first()).toHaveText(/批量管理/);
    await expect(menu.getByRole('menuitem', { name: /新建/ })).toHaveCount(0);
    await expect(page.getByTestId('rr-rename')).toContainText(/改的是磁盘上的文件夹|这个文件夹保持原名/);
    await expect(page.getByTestId('rr-collapse')).toHaveCount(0);
    await page.keyboard.press('Escape');
    await expect(menu).toHaveCount(0);
    // a folder opened inside it: 全部折叠 folds it, the top-level folder itself stays open
    const folder = page.locator('[data-testid=tree-row][data-title="画板"]').first();
    await folder.hover();
    await folder.getByTestId('row-fold').click();
    await expect(folder).toHaveAttribute('data-row-open', '1');
    await head.hover();
    await head.getByTestId('row-more').click();
    await page.getByTestId('rr-collapse').click();
    await expect(folder).toHaveAttribute('data-row-open', '0');
    await expect(folder).toBeVisible();
    // its page's "…": 批量管理 over the page, 模板, no 排序 (显示 › 仅此文件夹 is the same) and no tab / side
    await openRootPage(page);
    await page.getByTestId('folder-more').click();
    await expect(page.getByTestId('batch-start')).toBeVisible();
    await expect(menu.getByRole('menuitem', { name: '模板', exact: true })).toBeVisible();
    await expect(menu.getByRole('menuitem', { name: /排序|在新标签页中打开/ })).toHaveCount(0);
    await page.keyboard.press('Escape');
  });

  test('PR-card 批量管理时卡片的复选框在标题第一行，标题让开不被压住', async ({ page }) => {
    await openApp(page);
    await openRootPage(page);
    await page.getByTestId('folder-more').click();
    await page.getByTestId('batch-start').click();
    const card = page.getByTestId('doc-card').filter({ hasText: '欢迎使用 Quiet' }).first();
    const box = await card.getByTestId('pick').boundingBox();
    const title = await card.locator('.q-thumb > div').first().locator('span.min-w-0').boundingBox();
    expect(box && title).toBeTruthy();
    // beside the title, not over it, on its first line
    expect(box!.x + box!.width).toBeLessThanOrEqual(title!.x);
    expect(Math.abs(box!.y + box!.height / 2 - (title!.y + 10))).toBeLessThanOrEqual(3);
    await page.keyboard.press('Escape');
  });

  test('PR-058 「移动到」：从「来源」移动到，被移动的项不在目标树里，搜不到写「无搜索结果」，确定后「移动成功」', async ({ page }) => {
    await openApp(page);
    await ensureSidebar(page);
    await openRowMenu(page, page.locator('[data-testid=tree-row][data-title="画板"]').first());
    await page.getByRole('menuitem', { name: '移动到', exact: true }).click();
    const dlg = page.getByTestId('move-dialog');
    const top = (await page.getByTestId('root-heading').first().innerText()).trim().split('\n')[0];
    await expect(dlg.getByRole('heading')).toHaveText(`从「${top}」移动到`);
    // the folder moved (and what is under it) is not a place to go
    await expect(dlg.locator('[data-testid=move-target][data-title="数据库"]')).toHaveCount(1);
    await expect(dlg.locator('[data-testid=move-target][data-title="画板"]')).toHaveCount(0);
    await page.getByTestId('move-search').fill('没有这个文件夹');
    await expect(page.getByTestId('move-none')).toHaveText('无搜索结果');
    await page.getByTestId('move-search').fill('数据');
    await dlg.locator('[data-testid=move-target][data-title="数据库"]').click();
    await expect(page.getByTestId('move-ok')).toHaveText('确定');
    await page.getByTestId('move-ok').click();
    await expect(page.getByText('移动成功').first()).toBeVisible();
  });

  // settings.rs NAV: Agent after 编辑, its three cards (agent_connect.rs); a phone lists it not (no terminal)
  test('PR-017 设置里有「Agent」页：安装 Skill、让 Agent 帮你安装、CLI 三张卡片', async ({ page }) => {
    await openApp(page);
    await openSettings(page);
    await settingsPage(page, 'agents');
    await expect(page.getByTestId('agents-skill')).toContainText('npx skills add s1dashu/quiet-md');
    await expect(page.getByTestId('agents-ask')).toContainText('AGENT_INSTALL.md');
    await expect(page.getByTestId('agents-cli')).toContainText('quiet ls');
    if (!isPhone(page)) {
      const names = await page.locator('[data-testid^=settings-]').evaluateAll((xs) => xs.map((x) => x.getAttribute('data-testid')));
      expect(names.indexOf('settings-agents')).toBe(names.indexOf('settings-editing') + 1);
    }
  });

  // settings.rs render_settings_index: a phone's 设置 is iOS's grouped list, a page's 返回 comes back to it
  test('PR-018 手机上设置先是分组列表，不列快捷键和 Agent，点进去的页左上角「返回」回到列表', async ({ page }) => {
    test.skip(!isPhone(page), 'a phone\'s');
    await openApp(page);
    await ensureSidebar(page);
    await page.getByTestId('open-settings').click();
    const index = page.getByTestId('settings-index');
    await expect(index).toBeVisible();
    for (const id of ['general', 'appearance', 'editing', 'sync', 'privacy', 'trash', 'changelog', 'about']) await expect(page.getByTestId(`settings-index-${id}`)).toBeVisible();
    await expect(page.getByTestId('settings-index-shortcuts')).toHaveCount(0);
    await expect(page.getByTestId('settings-index-agents')).toHaveCount(0);
    await page.getByTestId('settings-index-appearance').click();
    await expect(page.getByTestId('settings-page-appearance')).toBeVisible();
    await page.getByTestId('settings-back').click();
    await expect(index).toBeVisible();
    // the drawer keeps the documents' tree in 设置
    await page.getByTestId('open-sidebar').click();
    await expect(page.getByTestId('tree')).toBeVisible();
  });

  // settings.rs sample_page: under 文档主题, a page of the theme that follows it and 外观 › 文档 as they change
  test('PR-025 外观页「文档主题」下有预览页，切主题、改正文字号时实时跟着变', async ({ page }) => {
    await openApp(page);
    await openSettings(page);
    await settingsPage(page, 'appearance');
    const preview = page.getByTestId('theme-preview');
    await preview.scrollIntoViewIfNeeded();
    await expect(preview.locator('.q-editor')).toHaveClass(/q-look-feishu/);
    await expect(preview).toContainText('开始指南');
    expect((await preview.boundingBox())!.height).toBeCloseTo(640, 0);
    const body = () => preview.locator('.q-editor').evaluate((el) => getComputedStyle(el).getPropertyValue('--q-body').trim());
    const before = await body();
    await page.getByTestId('doc-size').getByText('大', { exact: true }).click();
    await expect.poll(body).not.toBe(before);
    await page.getByRole('combobox').filter({ hasText: '飞书' }).click();
    await page.getByRole('option', { name: 'Notion' }).click();
    await expect(preview.locator('.q-editor')).toHaveClass(/q-look-notion/);
  });

  // settings.rs arrange / font_row: 恢复默认, 收藏, 最近使用, a heading per class, 其他语言和符号 folded, each row its
  // sample in its own face and a star; a search is flat and finds a Chinese name by its pinyin
  test('PR-026 字体列表：恢复默认、按类分组、样字、收藏和最近使用、拼音搜索、未安装说明', async ({ page }) => {
    await openApp(page);
    await openSettings(page);
    await settingsPage(page, 'appearance');
    const open = async () => { await page.getByTestId('doc-font-picker').click(); await expect(page.getByTestId('doc-font-list')).toBeVisible(); };
    await open();
    const list = page.getByTestId('doc-font-list');
    await expect(list.getByTestId('font-reset')).toContainText('恢复默认');
    const heads = await list.getByTestId('font-head').allInnerTexts();
    expect(heads.length, 'a heading per class').toBeGreaterThan(1);
    const first = list.getByTestId('font-row').first();
    await expect(first).toContainText('永和九年 The quick brown fox');
    const family = (await first.getAttribute('data-family'))!;
    // a star keeps it in 收藏; picking it puts it in 最近使用
    await first.getByTestId('font-star').click();
    await expect(list.getByTestId('font-head').first()).toHaveText('收藏');
    await list.locator(`[data-testid=font-row][data-family="${family}"]`).first().click();
    await expect(page.getByTestId('doc-font-picker')).toContainText(family);
    await open();
    await expect(list.getByTestId('font-head').nth(1)).toHaveText('最近使用');
    // a search: every match flat
    await list.getByRole('combobox').or(list.locator('input')).first().fill(family.slice(0, 4));
    await expect(list.getByTestId('font-head')).toHaveCount(0);
    await expect(list.locator(`[data-testid=font-row][data-family="${family}"]`)).toHaveCount(1);
    await page.keyboard.press('Escape');
  });

  test('PR-026b 拼音搜字体，没装的字体说明用默认字体代替', async ({ page }) => {
    await page.addInitScript(() => {
      // this machine draws only 思源黑体 and Georgia, and 文档字体 was set to one it hasn't
      const k = 'quiet.shell.prefs'; const p = JSON.parse(localStorage.getItem(k) ?? '{}'); p.docFont = 'Nope Sans 9'; localStorage.setItem(k, JSON.stringify(p));
      const real = CanvasRenderingContext2D.prototype.measureText;
      CanvasRenderingContext2D.prototype.measureText = function (t: string) { const m = real.call(this, t); const f = this.font; return /Noto Sans SC|Georgia/.test(f) ? { ...m, width: m.width + 1 } as TextMetrics : m; };
    });
    await openApp(page);
    await openSettings(page);
    await settingsPage(page, 'appearance');
    await expect(page.getByText('这个字体没有安装，暂时用默认字体显示。')).toBeVisible();
    await page.getByTestId('doc-font-picker').click();
    const list = page.getByTestId('doc-font-list');
    await list.locator('input').fill('syht');
    await expect(list.getByTestId('font-row')).toHaveCount(1);
    await expect(list.getByTestId('font-row')).toHaveAttribute('data-family', 'Noto Sans SC');
    await list.locator('input').fill('siyuan');
    await expect(list.getByTestId('font-row')).toHaveCount(1);
    await page.keyboard.press('Escape');
  });

  // dialog.rs on a phone: a destructive ask rises from the bottom as an action sheet (the red action in its card, 取消
  // in its own), beside it closes it
  test('PR-052 手机上的删除确认是底部动作表单，点空白处取消', async ({ page }) => {
    test.skip(!isPhone(page), 'a phone\'s');
    await openApp(page);
    await newBlankDoc(page, '表单甲');
    await waitForSave(page, 400);
    const dialog = page.getByRole('alertdialog');
    await openRowMenu(page, await treeRow(page, '表单甲'));
    await page.getByRole('menuitem', { name: '删除', exact: true }).click();
    await expect(dialog).toHaveAttribute('data-sheet', '');
    const box = (await page.getByTestId('confirm-cancel').boundingBox())!;
    expect(box.y + box.height).toBeGreaterThan((page.viewportSize()!.height) - 60);
    await expect(page.getByTestId('confirm-ok')).toHaveText('删除');
    await page.mouse.click(page.viewportSize()!.width / 2, 60);
    await expect(dialog).toBeHidden();
    await expect(await treeRow(page, '表单甲')).toBeVisible();
  });

  test('PR-053/055/056/057 删除、恢复、彻底删除、清空回收站的确认框照 GPUI 的措辞', async ({ page }) => {
    await openApp(page);
    await newBlankDoc(page, '措辞甲');
    await waitForSave(page, 400);
    await newBlankDoc(page, '措辞乙');
    await waitForSave(page, 400);
    const dialog = page.getByRole('alertdialog');
    // 53: 是否删除：{标题}？
    await openRowMenu(page, await treeRow(page, '措辞甲'));
    await page.getByRole('menuitem', { name: '删除', exact: true }).click();
    await expect(dialog).toContainText('是否删除：措辞甲？');
    await page.getByTestId('confirm-ok').click();
    await openRowMenu(page, await treeRow(page, '措辞乙'));
    await page.getByRole('menuitem', { name: '删除', exact: true }).click();
    await page.getByTestId('confirm-ok').click();
    // the page it was on goes, and a phone's drawer shuts after it: settle before 设置
    await expect(dialog).toBeHidden();
    await page.waitForTimeout(500);
    await openSettings(page);
    await settingsPage(page, 'trash');
    if (isPhone(page)) await closeDrawer(page);
    const row = page.getByTestId('trash-row').filter({ hasText: '措辞甲' }).first();
    await row.waitFor({ timeout: 15_000 });
    // 55: 恢复 asks first
    await row.click({ button: 'right' });
    await page.getByRole('menuitem', { name: '恢复' }).click();
    await expect(dialog).toContainText('确认恢复？');
    await expect(dialog).toContainText('确认后将恢复至原位置');
    await expect(page.getByTestId('confirm-ok')).toHaveText('恢复');
    await page.getByTestId('confirm-cancel').click();
    await expect(row).toBeVisible();
    // 56: 确认彻底删除？
    await row.click({ button: 'right' });
    await page.getByRole('menuitem', { name: '彻底删除' }).click();
    await expect(dialog).toContainText('确认彻底删除？');
    await expect(dialog).toContainText('彻底删除后，该页面及其子页面将无法恢复');
    await expect(page.getByTestId('confirm-ok')).toHaveText('删除');
    await page.getByTestId('confirm-cancel').click();
    // 56 for real on 措辞乙: 彻底删除 is the row's, whatever is left
    await page.getByTestId('trash-row').filter({ hasText: '措辞乙' }).first().click({ button: 'right' });
    await page.getByRole('menuitem', { name: '彻底删除' }).click();
    await expect(dialog).toContainText('确认彻底删除？');
    await page.getByTestId('confirm-ok').click();
    await expect(page.getByTestId('trash-row').filter({ hasText: '措辞乙' })).toHaveCount(0);
    // 57: 清空回收站 is the button's, one page left or many (trash.rs Confirm::EmptyTrash), and the count
    const n = await page.getByTestId('trash-row').count();
    await page.getByTestId('trash-empty').click();
    await expect(dialog).toContainText('确认清空回收站？');
    await expect(dialog).toContainText(`回收站中的 ${n} 项将被彻底删除，无法恢复`);
    await page.getByTestId('confirm-cancel').click();
  });

  test('PR-037b 从模板新建经 core 填好占位符，创建副本叫「<标题> 副本」', async ({ page }) => {
    await openApp(page);
    await newBlankDoc(page, '日报 {{date}}');
    await waitForSave(page);
    const src = page.locator('[data-testid=tree-row][data-title="日报 {{date}}"]').first();
    await ensureSidebar(page);
    await openRowMenu(page, src);
    await page.getByRole('menuitem', { name: '存为模板' }).click();
    await expect(page.getByText(/已存为模板/).first()).toBeVisible();
    await openRowMenu(page, src);
    await page.getByRole('menuitem', { name: /创建副本/ }).click();
    await expect(page.locator('[data-testid=tree-row][data-title="日报 {{date}} 副本"]')).toHaveCount(1);
    await rootPage(page);
    if (isPhone(page)) await closeDrawer(page);
    await page.getByTestId('folder-new').or(page.getByTestId('phone-new')).first().click();
    await openSubmenu(page, '从模板新建');
    await page.getByRole('menuitem', { name: '日报 {{date}}' }).click();
    await page.waitForURL((u) => u.pathname.startsWith('/d/'), { timeout: 15_000 });
    // fdl_core template::fill: {{date}} is today's date in the new page's name
    const y = String(new Date().getFullYear());
    await expect(page.locator('.q-title-row').first()).toContainText(`日报 ${y}`);
    await expect(page.locator('.q-title-row').first()).not.toContainText('{{');
  });

  test('PR-036 「新建子文档」只给 Quiet 文档，不给 Markdown（行菜单和文档「…」）', async ({ page }) => {
    await openApp(page);
    await newBlankDoc(page, '对照 Quiet 文档');
    await waitForSave(page);
    await openDocMore(page);
    await expect(page.getByRole('menuitem', { name: '新建子文档' })).toHaveCount(1);
    await page.keyboard.press('Escape');
    await rootPage(page);
    await fromNew(page, 'Markdown');
    await page.waitForURL((u) => u.pathname.startsWith('/d/'), { timeout: 15_000 });
    await page.waitForTimeout(800);
    await openDocMore(page);
    await expect(page.getByRole('menuitem', { name: '复制' }).first()).toBeVisible();
    await expect(page.getByRole('menuitem', { name: '新建子文档' }), 'a Markdown page takes no child page (tree.rs takes_children)').toHaveCount(0);
    await page.keyboard.press('Escape');
    await ensureSidebar(page);
    await openRowMenu(page, selectedRow(page));
    await expect(page.getByRole('menuitem', { name: '创建副本' }).first()).toBeVisible();
    await expect(page.getByRole('menuitem', { name: '新建子文档' })).toHaveCount(0);
  });

  test('PR-035 行菜单「下载」是子菜单，Markdown 打开导出对话框', async ({ page }) => {
    await openApp(page);
    await newBlankDoc(page, '对照下载');
    await waitForSave(page);
    const row = await treeRow(page, '对照下载');
    await openRowMenu(page, row);
    await openSubmenu(page, '下载');
    await page.getByRole('menuitem', { name: 'Markdown', exact: true }).click();
    await expect(page.getByTestId('export-md'), 'sidebar.rs rm-md → open_export_md').toBeVisible();
  });

  test('PR-037 文件夹「存为模板」存的是整个文件夹，从模板新建一次建出来（PR-038 列出文件夹模板）', async ({ page }) => {
    await openApp(page);
    await rootPage(page);
    await fromNew(page, '文件夹');
    const field = page.getByTestId('rename-field');
    // the new folder's name field (make → rename); where it has already gone, 重命名 from its row
    if (!(await field.waitFor({ state: 'visible', timeout: 3000 }).then(() => true, () => false))) {
      await openRowMenu(page, await treeRow(page, '新建文件夹'));
      await page.getByRole('menuitem', { name: '重命名' }).click();
    }
    await expect(field).toBeVisible();
    await field.fill('模板源组');
    await field.press('Enter');
    await page.waitForTimeout(600);
    const folder = await treeRow(page, '模板源组');
    await folder.click();
    await page.getByTestId('folder-page').waitFor();
    await page.waitForTimeout(300);
    await fromNew(page, '文档');
    await page.keyboard.type('组内一页');
    await page.keyboard.press('Enter');
    await waitForSave(page);
    await openRowMenu(page, await treeRow(page, '模板源组'));
    await page.getByRole('menuitem', { name: '存为模板' }).click();
    await expect(page.getByText(/已存为模板/).first()).toBeVisible();
    await rootPage(page);
    if (isPhone(page)) await closeDrawer(page);
    await page.getByTestId('folder-new').or(page.getByTestId('phone-new')).first().click();
    await openSubmenu(page, '从模板新建');
    const made = page.getByRole('menuitem', { name: '模板源组' });
    await expect(made, 'templates.rs lists a folder template').toHaveCount(1);
    await made.click();
    // the copy is a folder, its page in it: opened as a folder page with the page as a card
    await page.waitForURL((u) => u.pathname.startsWith('/f/'), { timeout: 15_000 });
    await expect(page.getByTestId('folder-page')).toBeVisible();
    await expect(page.locator('[data-page-item]').filter({ hasText: '组内一页' })).toHaveCount(1);
  });

  test('PR-051 非破坏性确认框回车执行，破坏性的回车取消', async ({ page }) => {
    await openApp(page);
    await newBlankDoc(page, '对照回车');
    await waitForSave(page);
    // destructive (删除): 取消 has the focus, so ↩ keeps the page
    await openRowMenu(page, await treeRow(page, '对照回车'));
    await page.getByRole('menuitem', { name: '删除' }).click();
    const dialog = page.getByTestId('confirm');
    await expect(dialog).toBeVisible();
    await expect(page.getByTestId('confirm-cancel')).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(dialog).toBeHidden();
    await expect(page.getByTestId('tree-row').filter({ hasText: '对照回车' })).toHaveCount(1);
    // not destructive (版本历史 › 恢复到此版本): the action has it, and ↩ restores
    if (isPhone(page)) await closeDrawer(page);
    await focusBody(page);
    await page.keyboard.type('第一版');
    await waitForSave(page);
    await openDocMore(page);
    await page.getByRole('menuitem', { name: /版本历史/ }).first().click();
    await page.waitForTimeout(500);
    // 保存当前版本: the page as it is now beside the one made when it was created
    const save = page.getByRole('button', { name: /保存.*版本/ }).first();
    if (await save.isVisible().catch(() => false)) { await save.click(); await page.waitForTimeout(500); }
    const rows = page.getByTestId('history-row');
    test.skip((await rows.count()) < 2, 'one version only on this backend');
    await rows.last().click();
    await page.getByTestId('history-restore').click();
    await expect(page.getByTestId('confirm-ok')).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(dialog).toBeHidden();
  });
});
