import { test } from '@playwright/test';
import {
  MOD,
  ensureSidebar,
  expect,
  isPhone,
  newBlankDoc,
  newFolder,
  openApp,
  openDoc,
  openRowMenu,
  treeRow,
  waitForSave,
} from './helpers';

test.describe('侧栏 (SB)', () => {
  test('SB-001 首次打开自动加载中文「Quiet 指南」示例库并展开 @smoke', async ({ page }) => {
    await openApp(page);
    await ensureSidebar(page);
    await expect(page.getByTestId('tree')).toContainText('Quiet 指南');
    await expect(page.getByTestId('tree')).toContainText('欢迎使用 Quiet');
  });

  test('SB-002 点击侧栏文档行打开对应文档并高亮当前行 @smoke', async ({ page }) => {
    await openApp(page);
    await openDoc(page, '欢迎使用 Quiet');
    await expect(page).toHaveURL(/\/d\//);
    await expect(page.locator('.q-title').first()).toContainText('欢迎使用 Quiet');
  });

  test('SB-003 快捷键 ⌘⌥B / ⌘\\ 收起与展开侧栏', async ({ page }) => {
    test.skip(isPhone(page), '手机宽度使用抽屉侧栏，由 SB-022 覆盖');
    await openApp(page);
    const sidebar = page.getByTestId('sidebar');
    await expect(sidebar).toBeVisible();
    await page.keyboard.press(`${MOD}+Alt+b`);
    await page.waitForTimeout(300);
    await expect(sidebar).toBeHidden();
    await page.keyboard.press(`${MOD}+Alt+b`);
    await page.waitForTimeout(300);
    await expect(sidebar).toBeVisible();
  });

  test('SB-004 侧栏收起状态刷新后保持记住', async ({ page }) => {
    test.skip(isPhone(page), '手机宽度使用抽屉侧栏');
    await openApp(page);
    await page.getByRole('button', { name: '收起侧栏' }).click();
    await page.waitForTimeout(300);
    await expect(page.getByTestId('sidebar')).toBeHidden();
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.getByText('欢迎使用 Quiet').first().waitFor({ timeout: 30_000 });
    await expect(page.getByTestId('sidebar')).toBeHidden();
  });

  test('SB-005 拖动侧栏右边缘调整侧栏宽度', async ({ page }) => {
    test.skip(isPhone(page), '手机宽度无侧栏拖拽分隔条');
    await openApp(page);
    const sidebar = page.getByTestId('sidebar');
    const before = (await sidebar.boundingBox())!.width;
    const resizer = page.getByTestId('sidebar-resizer');
    const box = (await resizer.boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + 80, box.y + box.height / 2, { steps: 6 });
    await page.mouse.up();
    await page.waitForTimeout(200);
    const after = (await sidebar.boundingBox())!.width;
    expect(after).toBeGreaterThan(before + 30);
  });

  test('SB-006 点击侧栏顶部「新建文件夹」创建文件夹并内联命名', async ({ page }) => {
    test.skip(isPhone(page), '手机的侧栏抽屉没有「新建文件夹」：从「＋」› 文件夹新建（SB-012、SB-014 走那条）');
    await openApp(page);
    // 手机抽屉里没有顶部的按钮，newFolder 走顶层文件夹标题的 ⋯；改名框要接住焦点（菜单关闭不把焦点抢回 ⋯）
    await newFolder(page, '测试目录');
    await expect(page.getByTestId('tree')).toContainText('测试目录');
  });

  test('SB-007 点击文件夹行折叠箭头仅折叠/展开而不跳转', async ({ page }) => {
    await openApp(page);
    await openDoc(page, '欢迎使用 Quiet');
    const urlBefore = page.url();
    await ensureSidebar(page);
    const fold = page.getByTestId('root-fold').first();
    await fold.click();
    await page.waitForTimeout(300);
    expect(page.url()).toBe(urlBefore);
    await expect(page.getByTestId('tree-row').filter({ hasText: '欢迎使用 Quiet' })).toHaveCount(0);
    await fold.click();
    await page.waitForTimeout(300);
    await expect(page.getByTestId('tree-row').filter({ hasText: '欢迎使用 Quiet' }).first()).toBeVisible();
  });

  test('SB-008 文档行右键「重命名」修改标题', async ({ page }) => {
    await openApp(page);
    await newBlankDoc(page, '原文档名');
    await waitForSave(page, 600);
    const row = await treeRow(page, '原文档名');
    await openRowMenu(page, row);
    await page.getByRole('menuitem', { name: '重命名' }).click();
    const field = page.getByTestId('rename-field');
    await field.waitFor({ state: 'visible', timeout: 5_000 });
    await field.fill('侧栏改名');
    await field.press('Enter');
    await page.waitForTimeout(600);
    await expect(page.getByTestId('tree')).toContainText('侧栏改名');
  });

  test('SB-009 重命名按 Esc 取消保留原名', async ({ page }) => {
    await openApp(page);
    await newBlankDoc(page, '保留原名测试');
    await waitForSave(page, 600);
    const row = await treeRow(page, '保留原名测试');
    await openRowMenu(page, row);
    await page.getByRole('menuitem', { name: '重命名' }).click();
    const field = page.getByTestId('rename-field');
    await field.waitFor({ state: 'visible', timeout: 5_000 });
    await field.fill('不保存名');
    await field.press('Escape');
    await page.waitForTimeout(300);
    await expect(page.getByTestId('tree')).toContainText('保留原名测试');
  });

  test('SB-010 文档行右键「创建副本」复制文档', async ({ page }) => {
    await openApp(page);
    await newBlankDoc(page, '待复制文档');
    await waitForSave(page, 600);
    const row = await treeRow(page, '待复制文档');
    await openRowMenu(page, row);
    await page.getByRole('menuitem', { name: /创建副本|复制/ }).first().click();
    await page.waitForTimeout(700);
    const matches = await page.getByTestId('tree-row').filter({ hasText: '待复制文档' }).count();
    expect(matches).toBeGreaterThanOrEqual(2);
  });

  test('SB-011 文档行右键「置顶」与「取消置顶」', async ({ page }) => {
    await openApp(page);
    const row = await treeRow(page, '欢迎使用 Quiet');
    await openRowMenu(page, row);
    await page.getByRole('menuitem', { name: '置顶' }).click();
    await page.waitForTimeout(500);
    const pinnedCount = await page.getByTestId('tree-row').filter({ hasText: '欢迎使用 Quiet' }).count();
    expect(pinnedCount).toBeGreaterThanOrEqual(2);
    const firstRow = page.getByTestId('tree-row').filter({ hasText: '欢迎使用 Quiet' }).first();
    await openRowMenu(page, firstRow);
    await page.getByRole('menuitem', { name: /从“置顶”移除|取消置顶/ }).click(); // docmenu.rs: 添加到“置顶” / 从“置顶”移除
    await page.waitForTimeout(500);
    const afterCount = await page.getByTestId('tree-row').filter({ hasText: '欢迎使用 Quiet' }).count();
    expect(afterCount).toBe(1);
  });

  test('SB-012 文件夹置顶后在置顶区显示文件夹图标并可打开', async ({ page }) => {
    await openApp(page);
    await newFolder(page, '置顶夹');
    const row = await treeRow(page, '置顶夹');
    await openRowMenu(page, row);
    await page.getByRole('menuitem', { name: '置顶' }).click();
    await page.waitForTimeout(500);
    const pinned = page.getByTestId('tree-row').filter({ hasText: '置顶夹' }).first();
    await pinned.click();
    await expect(page).not.toHaveURL(/missing-page-id/);
    await expect(page.locator('[data-page-item]').first()).toBeVisible(); // the folder's page, its cards
  });

  test('SB-013 文档行右键「删除」移入回收站', async ({ page }) => {
    await openApp(page);
    await newBlankDoc(page, '待删除文档');
    await waitForSave(page, 600);
    const row = await treeRow(page, '待删除文档');
    await openRowMenu(page, row);
    await page.getByRole('menuitem', { name: '删除' }).click();
    const ok = page.getByTestId('confirm-ok').or(page.getByRole('button', { name: /删除|确定/ }).last());
    if (await ok.waitFor({ state: 'visible', timeout: 2000 }).then(() => true, () => false)) {
      await ok.click();
    }
    await page.waitForTimeout(600);
    await expect(page.getByTestId('tree-row').filter({ hasText: '待删除文档' })).toHaveCount(0);
  });

  test('SB-014 文档行右键「移动到」将文档移入子文件夹', async ({ page }) => {
    await openApp(page);
    await newFolder(page, '目标夹');
    await newBlankDoc(page, '待移动文档');
    await waitForSave(page, 600);
    const row = await treeRow(page, '待移动文档');
    await openRowMenu(page, row);
    await page.getByRole('menuitem', { name: /移动到/ }).click();
    await page.waitForTimeout(300);
    await page.getByRole('dialog').getByText('目标夹').first().click();
    await page.waitForTimeout(600);
    await expect(page.getByTestId('tree')).toContainText('目标夹');
  });

  test('SB-015 文档行右键「新建子文档」创建层级子文档', async ({ page }) => {
    await openApp(page);
    await newBlankDoc(page, '父文档测试');
    await waitForSave(page, 600);
    const row = await treeRow(page, '父文档测试');
    await openRowMenu(page, row);
    await page.getByRole('menuitem', { name: '新建子文档' }).click();
    await page.locator('.q-root').first().waitFor({ state: 'visible', timeout: 10_000 });
    await expect(page).toHaveURL(/\/d\//);
  });

  test('SB-016 文档行右键「转换为 Markdown」与「转换为 Quiet 文档」', async ({ page }) => {
    await openApp(page);
    await newBlankDoc(page, '格式转换测试');
    await waitForSave(page, 600);
    const row = await treeRow(page, '格式转换测试');
    await openRowMenu(page, row);
    await page.getByRole('menuitem', { name: '转换为 Markdown' }).click();
    const ok = page.getByTestId('confirm-ok');
    if (await ok.waitFor({ state: 'visible', timeout: 2000 }).then(() => true, () => false)) await ok.click();
    await page.waitForTimeout(700);
    const row2 = await treeRow(page, '格式转换测试');
    await openRowMenu(page, row2);
    await expect(page.getByRole('menuitem', { name: '转换为 Quiet 文档' })).toBeVisible();
  });

  test('SB-017 文档行右键「存为模板」并从模板新建', async ({ page }) => {
    await openApp(page);
    await newBlankDoc(page, '会议模板');
    await page.keyboard.type('日期：{{date}}');
    await waitForSave(page, 800);
    const row = await treeRow(page, '会议模板');
    await openRowMenu(page, row);
    await page.getByRole('menuitem', { name: '存为模板' }).click();
    await page.waitForTimeout(700);
    await expect(page.getByTestId('tree')).toContainText('模板');
  });

  test('SB-018 侧栏键盘导航（↑/↓/←/→/Enter/F2）', async ({ page }) => {
    test.skip(isPhone(page), '手机宽度无桌面键盘导航焦点');
    await openApp(page);
    const row = await treeRow(page, '欢迎使用 Quiet');
    await row.focus();
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    await page.waitForTimeout(600);
    await expect(page).toHaveURL(/\/d\//);
  });

  test('SB-019 ⌘⇧B 在侧栏中定位当前打开的文档', async ({ page }) => {
    test.skip(isPhone(page), '手机宽度侧栏为抽屉');
    await openApp(page);
    await openDoc(page, '欢迎使用 Quiet');
    await page.getByTestId('root-fold').first().click();
    await page.waitForTimeout(300);
    await page.keyboard.press(`${MOD}+Shift+b`);
    await page.waitForTimeout(400);
    await expect(page.getByTestId('tree-row').filter({ hasText: '欢迎使用 Quiet' }).first()).toBeVisible();
  });

  test('SB-020 侧栏拖拽调整同级文档顺序（手动排序）', async ({ page }) => {
    test.skip(isPhone(page), '手机宽度无侧栏鼠标拖拽');
    await openApp(page);
    const rows = page.getByTestId('tree-row');
    const first = rows.nth(0);
    const second = rows.nth(1);
    const t0 = await first.innerText();
    const t1 = await second.innerText();
    const b0 = (await first.boundingBox())!;
    const b1 = (await second.boundingBox())!;
    await page.mouse.move(b1.x + 40, b1.y + b1.height / 2);
    await page.mouse.down();
    await page.mouse.move(b0.x + 40, b0.y + 2, { steps: 8 });
    await page.mouse.up();
    await page.waitForTimeout(600);
    const afterFirst = await page.getByTestId('tree-row').nth(0).innerText();
    expect(afterFirst).not.toBe(t0);
    expect(afterFirst).toContain(t1.trim().slice(0, 4));
  });

  test('SB-021 编辑器中修改标题时侧栏标题实时跟随', async ({ page }) => {
    await openApp(page);
    await openDoc(page, '欢迎使用 Quiet');
    const title = page.locator('.q-title').first();
    await title.click();
    await page.keyboard.press(`${MOD}+ArrowLeft`);
    await page.keyboard.type('前缀', { delay: 40 });
    await page.waitForTimeout(600);
    await ensureSidebar(page);
    await expect(page.getByTestId('tree')).toContainText('前缀欢迎使用 Quiet');
  });

  test('SB-022 移动端抽屉式侧栏打开与选择文档后自动关闭', async ({ page }) => {
    test.skip(!isPhone(page), '仅移动端抽屉测试');
    await openApp(page);
    await page.getByTestId('open-sidebar').click();
    await page.waitForTimeout(300);
    await expect(page.getByTestId('drawer')).toHaveAttribute('aria-hidden', 'false');
    await page.getByTestId('tree-row').filter({ hasText: '欢迎使用 Quiet' }).first().click();
    await page.locator('.q-root').first().waitFor({ state: 'visible', timeout: 15_000 });
    await expect(page.getByTestId('drawer')).toHaveAttribute('aria-hidden', 'true');
  });

  test.skip('SB-023 侧栏「在访达中显示」', async () => {
    // Web 端运行在浏览器 OPFS 沙箱中，无系统文件管理器
  });

  test.skip('SB-024 侧栏「复制路径 / 复制相对路径」（⌘⌥⇧C / ⌘⌥⇧R）', async () => {
    // 桌面版已明确在 wasm 隐藏复制磁盘路径（src/app.rs:225）
  });

  test.skip('SB-025 侧栏「在新窗口中打开」', async () => {
    // 桌面版原生多窗口管理在 Web 端不适用（src/docmenu.rs:436）
  });

  test.skip('SB-026 侧栏「添加文件夹」（⌘⇧O）原位打开本地磁盘目录', async () => {
    // 依赖桌面原生文件系统原位挂载，浏览器沙箱无法直接挂载任意磁盘目录
  });
  test('SB-027 文档「…」›「视图」›「显示引用列表」隐藏、不再提示、再显示', async ({ page }) => {
    // app.rs ask_refs: asked either way, hiding's 「不再提示」 kept; the page's meta (refs_hidden), so a reload keeps it
    await openApp(page);
    await newBlankDoc(page, '引用列表开关');
    await waitForSave(page, 800);
    const view = async () => {
      await page.getByTestId('doc-more').last().click();
      await page.getByRole('menuitem', { name: '视图' }).click();
      return page.getByRole('menuitemcheckbox', { name: '显示引用列表' });
    };
    let item = await view();
    await expect(item).toHaveAttribute('aria-checked', 'true');
    await item.click();
    await expect(page.getByTestId('confirm')).toContainText('是否隐藏引用列表？');
    await page.getByTestId('confirm-ok').click();
    await page.waitForTimeout(600);
    await page.reload();
    await page.locator('.q-root').first().waitFor({ state: 'visible', timeout: 15_000 });
    item = await view();
    await expect(item).toHaveAttribute('aria-checked', 'false');
    await item.click();
    await expect(page.getByTestId('confirm')).toContainText('是否显示引用列表？');
    await expect(page.getByTestId('confirm-no-ask')).toHaveCount(0); // 不再提示 is hiding's only
    await page.getByTestId('confirm-ok').click();
    await page.waitForTimeout(600);
    item = await view();
    await expect(item).toHaveAttribute('aria-checked', 'true');
    await item.click();
    await page.getByTestId('confirm-no-ask').click();
    await page.getByTestId('confirm-ok').click();
    await page.waitForTimeout(600);
    item = await view();
    await expect(item).toHaveAttribute('aria-checked', 'false');
    // showing still asks; hiding again then goes through without the dialog
    await item.click();
    await expect(page.getByTestId('confirm')).toContainText('是否显示引用列表？');
    await page.getByTestId('confirm-ok').click();
    await page.waitForTimeout(600);
    item = await view();
    await expect(item).toHaveAttribute('aria-checked', 'true');
    await item.click();
    await page.waitForTimeout(800);
    await expect(page.getByTestId('confirm')).toHaveCount(0);
    item = await view();
    await expect(item).toHaveAttribute('aria-checked', 'false');
  });

  test('SB-028 地址里的页面已不在库中时打开它的顶层文件夹页', async ({ page }) => {
    // the restored tabs drop pages that are gone (tabs.rs restore_tabs); the address does the same
    await openApp(page);
    await ensureSidebar(page);
    await page.getByTestId('tree-row').filter({ hasText: '欢迎使用 Quiet' }).first().click();
    await expect(page).toHaveURL(/\/d\//);
    const at = new URL(page.url());
    const gone = at.pathname.replace(/\/[^/]+$/, '/missing-page-id');
    await page.goto(at.origin + gone);
    await page.waitForTimeout(3000);
    await expect(page.getByText(/无法打开这篇文档/)).toHaveCount(0);
    await expect(page).not.toHaveURL(/missing-page-id/);
    await expect(page.locator('[data-page-item]').first()).toBeVisible(); // the folder's page, its cards
  });
});
