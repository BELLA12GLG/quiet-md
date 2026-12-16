import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test, type Locator, type Page, type TestInfo } from '@playwright/test';
import {
  MOD,
  ensureSidebar,
  expect,
  isPhone,
  newBlankDoc,
  openApp,
  openDoc,
  openDocMore,
  openRowMenu,
  openSettings,
  treeRow,
  closeDrawer,
} from './helpers';

test.use({ trace: 'off' });

const SHOTS_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '../shots/geometry');
mkdirSync(SHOTS_DIR, { recursive: true });

interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

function rectsOverlap(a: Box, b: Box, eps = 0.5): boolean {
  return !(
    a.x + a.width <= b.x + eps ||
    b.x + b.width <= a.x + eps ||
    a.y + a.height <= b.y + eps ||
    b.y + b.height <= a.y + eps
  );
}

/** Assert element lies completely inside viewport with >= pad px margin on all 4 sides. */
function assertInViewport(box: Box, vp: { width: number; height: number }, label: string, pad = 4): void {
  expect(box.width, `${label} width > 0`).toBeGreaterThan(0);
  expect(box.height, `${label} height > 0`).toBeGreaterThan(0);
  expect(box.x, `${label} left (${box.x.toFixed(1)}) >= ${pad}`).toBeGreaterThanOrEqual(pad - 0.5);
  expect(box.y, `${label} top (${box.y.toFixed(1)}) >= ${pad}`).toBeGreaterThanOrEqual(pad - 0.5);
  expect(
    box.x + box.width,
    `${label} right (${(box.x + box.width).toFixed(1)}) <= ${vp.width - pad}`,
  ).toBeLessThanOrEqual(vp.width - pad + 0.5);
  expect(
    box.y + box.height,
    `${label} bottom (${(box.y + box.height).toFixed(1)}) <= ${vp.height - pad}`,
  ).toBeLessThanOrEqual(vp.height - pad + 0.5);
}

/** Assert submenu does not intersect parent menu and has horizontal gap >= 2px. */
function assertSubmenuDisjoint(parent: Box, sub: Box, label: string, minGap = 2): void {
  expect(
    rectsOverlap(parent, sub),
    `${label} submenu ${JSON.stringify(sub)} must not overlap parent ${JSON.stringify(parent)}`,
  ).toBe(false);
  const gapRight = sub.x - (parent.x + parent.width);
  const gapLeft = parent.x - (sub.x + sub.width);
  const hGap = Math.max(gapRight, gapLeft);
  expect(
    hGap,
    `${label} horizontal gap (${hGap.toFixed(1)}px) >= ${minGap}px (parent x=${parent.x.toFixed(1)}..${(parent.x + parent.width).toFixed(1)}, sub x=${sub.x.toFixed(1)}..${(sub.x + sub.width).toFixed(1)})`,
  ).toBeGreaterThanOrEqual(minGap - 0.5);
}

/** Assert a Base UI submenu hangs on its trigger row as shadcn's (sideOffset 0, alignOffset -3): its
 *  near edge on the row's end, so it laps the parent menu by the menu's padding (4, ±1.5), either side;
 *  its top 3 above the row's. */
function assertSubmenuOnRow(parent: Box, sub: Box, row: Box, label: string, lap = 4): void {
  const right = parent.x + parent.width - sub.x;
  const left = sub.x + sub.width - parent.x;
  const onRight = sub.x > parent.x;
  const got = onRight ? right : left;
  expect(got, `${label} laps its menu by ${got.toFixed(1)}px, expected ${lap}±1.5 (${onRight ? 'right' : 'left'})`).toBeGreaterThanOrEqual(lap - 1.5);
  expect(got, `${label} laps its menu by ${got.toFixed(1)}px, expected ${lap}±1.5 (${onRight ? 'right' : 'left'})`).toBeLessThanOrEqual(lap + 1.5);
  const rise = row.y - sub.y;
  // 3 above, or more where the window's foot pushed it up
  expect(rise, `${label} top ${rise.toFixed(1)}px above its row, expected at least 3 (−1.5)`).toBeGreaterThanOrEqual(1.5);
}

/** Assert popover does not cover its trigger element. */
function assertDoesNotCoverTrigger(pop: Box, trig: Box, label: string): void {
  expect(
    rectsOverlap(pop, trig),
    `${label} popover ${JSON.stringify(pop)} must not cover trigger ${JSON.stringify(trig)}`,
  ).toBe(false);
}

/** Assert popover sits adjacent to its trigger with gap ~= 4px (±2px, Radix/shadcn sideOffset 4). */
function assertAdjacentToTrigger(pop: Box, trig: Box, label: string, target = 4, tol = 2.5): void {
  const below = pop.y - (trig.y + trig.height);
  const above = trig.y - (pop.y + pop.height);
  const right = pop.x - (trig.x + trig.width);
  const left = trig.x - (pop.x + pop.width);
  const candidates = [below, above, right, left].filter((g) => g >= -1);
  const gap = candidates.length ? Math.min(...candidates) : Math.max(below, above, right, left);
  expect(
    gap,
    `${label} sideOffset gap (${gap.toFixed(1)}px) expected ${target}±${tol}px`,
  ).toBeGreaterThanOrEqual(target - tol);
  expect(
    gap,
    `${label} sideOffset gap (${gap.toFixed(1)}px) expected ${target}±${tol}px`,
  ).toBeLessThanOrEqual(target + tol);
}

async function getBox(loc: Locator, label: string): Promise<Box> {
  await expect(loc, `${label} visible`).toBeVisible();
  const box = await loc.boundingBox();
  expect(box, `${label} boundingBox`).not.toBeNull();
  return box!;
}

async function shot(page: Page, info: TestInfo, tag: string): Promise<void> {
  const safe = `${tag}-${info.project.name}`.replace(/[^a-zA-Z0-9_-]/g, '_');
  await page.screenshot({ path: resolve(SHOTS_DIR, `${safe}.png`) });
}

test.describe('弹层几何 (GM)', () => {
  test('GM-001 文档「…」菜单及其子菜单（复制 ›）几何位置与内容校验', async ({ page }, info) => {
    await openApp(page);
    await openDoc(page, '欢迎使用 Quiet');
    const vp = page.viewportSize()!;
    const trig = page.getByTestId('doc-more').first();
    const trigBox = await getBox(trig, 'doc-more trigger');
    await openDocMore(page);

    const parentMenu = page.locator('[role="menu"]').first();
    const parentBox = await getBox(parentMenu, 'doc-more menu');
    assertInViewport(parentBox, vp, 'doc-more menu (right edge)');
    assertDoesNotCoverTrigger(parentBox, trigBox, 'doc-more menu');
    assertAdjacentToTrigger(parentBox, trigBox, 'doc-more menu');
    await shot(page, info, 'GM-001-doc-more-right');

    // Open 「复制」 submenu and check geometry + items
    const copyItem = parentMenu.getByRole('menuitem', { name: /^复制/ }).first();
    await expect(copyItem).toBeVisible();
    if (isPhone(page)) {
      await copyItem.click();
    } else {
      await copyItem.hover();
    }
    await page.waitForTimeout(350);

    const menus = page.locator('[role="menu"]');
    const count = await menus.count();
    expect(count, '复制 submenu opened').toBeGreaterThanOrEqual(isPhone(page) ? 1 : 2);
    if (count >= 2) {
      const subMenu = menus.nth(1);
      const subBox = await getBox(subMenu, '复制 submenu');
      assertInViewport(subBox, vp, '复制 submenu (right edge)');
      assertSubmenuOnRow(parentBox, subBox, await getBox(copyItem, '复制 row'), '复制 submenu');
      const items = (await subMenu.getByRole('menuitem').allInnerTexts()).map((s) => s.replace(/\s+/g, ' ').trim());
      expect(items.some((t) => t.includes('复制为 Markdown'))).toBe(true);
    } else {
      const subBox = await getBox(menus.first(), '复制 submenu (phone)');
      assertInViewport(subBox, vp, '复制 submenu (phone)');
    }
    await shot(page, info, 'GM-001-doc-copy-sub-right');

    // Narrow viewport so trigger moves closer to left/small width and re-check
    if (!isPhone(page)) {
      // Esc shuts the topmost menu (Base UI, shadcn's): the 复制 submenu, then its menu
      for (let i = 0; i < 3 && await page.locator('[role="menu"]').count(); i++) { await page.keyboard.press('Escape'); await page.waitForTimeout(150); }
      await page.setViewportSize({ width: 760, height: 640 });
      await page.waitForTimeout(250);
      const narrowVp = page.viewportSize()!;
      const trig2 = page.getByTestId('doc-more').first();
      const trigBox2 = await getBox(trig2, 'doc-more trigger (narrow)');
      await trig2.click();
      await page.waitForTimeout(250);
      const m2 = page.locator('[role="menu"]').first();
      const m2Box = await getBox(m2, 'doc-more menu (narrow)');
      assertInViewport(m2Box, narrowVp, 'doc-more menu (narrow)');
      assertDoesNotCoverTrigger(m2Box, trigBox2, 'doc-more menu (narrow)');
      await shot(page, info, 'GM-001-doc-more-left-narrow');
    }
  });

  test('GM-002 侧栏行「⋯」菜单与右键菜单（靠左边缘与靠下边缘）', async ({ page }, info) => {
    await openApp(page);
    await ensureSidebar(page);
    const vp = page.viewportSize()!;

    // Left edge: top row 「⋯」 menu
    const firstRow = await treeRow(page, '欢迎使用 Quiet');
    await firstRow.hover();
    const moreBtn = firstRow.getByTestId('row-more').first();
    const hasMore = await moreBtn.isVisible().catch(() => false);
    if (hasMore) {
      const trigBox = await getBox(moreBtn, 'sidebar row-more');
      await moreBtn.click();
      await page.waitForTimeout(250);
      const menu = page.locator('[role="menu"]').first();
      const menuBox = await getBox(menu, 'sidebar row-more menu');
      assertInViewport(menuBox, vp, 'sidebar row-more menu (left)');
      assertDoesNotCoverTrigger(menuBox, trigBox, 'sidebar row-more menu');
      assertAdjacentToTrigger(menuBox, trigBox, 'sidebar row-more menu');
      await shot(page, info, 'GM-002-sidebar-more-left');
      await page.keyboard.press('Escape');
    }

    // Bottom edge: last visible row right-click menu
    const lastRow = page.getByTestId('tree-row').last();
    await lastRow.scrollIntoViewIfNeeded();
    await openRowMenu(page, lastRow);
    const ctxMenu = page.locator('[role="menu"]').first();
    const ctxBox = await getBox(ctxMenu, 'sidebar context menu');
    assertInViewport(ctxBox, vp, 'sidebar context menu (bottom-left)');
    await shot(page, info, 'GM-002-sidebar-ctx-bottom');
  });

  test('GM-003 新建（+）菜单及子菜单几何位置', async ({ page }, info) => {
    await openApp(page);
    const vp = page.viewportSize()!;
    const trig = isPhone(page)
      ? page.getByTestId('phone-new').or(page.getByTestId('folder-new')).first()
      : page.getByTestId('folder-new').or(page.getByTestId('doc-new')).first();
    const trigBox = await getBox(trig, 'new (+) trigger');
    await trig.click();
    await page.waitForTimeout(300);

    const menu = page.locator('[role="menu"], [role="dialog"]').first();
    const menuBox = await getBox(menu, 'new (+) menu');
    assertInViewport(menuBox, vp, 'new (+) menu (right)');
    if (!isPhone(page)) {
      assertDoesNotCoverTrigger(menuBox, trigBox, 'new (+) menu');
      assertAdjacentToTrigger(menuBox, trigBox, 'new (+) menu');
    }
    await shot(page, info, 'GM-003-new-menu-right');

    // Also test sidebar row-add (+) near left edge on desktop
    if (!isPhone(page)) {
      await page.keyboard.press('Escape');
      await page.waitForTimeout(200);
      const folderRow = await treeRow(page, '文档');
      await folderRow.hover();
      const rowAdd = folderRow.getByTestId('row-add').first();
      if (await rowAdd.isVisible().catch(() => false)) {
        const addBox = await getBox(rowAdd, 'sidebar row-add');
        await rowAdd.click();
        await page.waitForTimeout(250);
        const addMenu = page.locator('[role="menu"]').first();
        if (await addMenu.isVisible().catch(() => false)) {
          const addMenuBox = await getBox(addMenu, 'sidebar row-add menu');
          assertInViewport(addMenuBox, vp, 'sidebar row-add menu (left)');
          assertDoesNotCoverTrigger(addMenuBox, addBox, 'sidebar row-add menu');
          assertAdjacentToTrigger(addMenuBox, addBox, 'sidebar row-add menu');
          await shot(page, info, 'GM-003-new-menu-left');
        }
      }
    }
  });

  test('GM-004 文件夹页卡片右键菜单（靠左卡片与靠右/靠下卡片）', async ({ page }, info) => {
    await openApp(page);
    const vp = page.viewportSize()!;
    const cards = page.getByTestId('doc-card');
    const n = await cards.count();
    expect(n).toBeGreaterThan(0);

    // First (leftmost) card
    const firstCard = cards.first();
    await firstCard.click({ button: 'right' });
    await page.waitForTimeout(250);
    const m1 = page.locator('[role="menu"]').first();
    const b1 = await getBox(m1, 'folder card ctx menu (left)');
    assertInViewport(b1, vp, 'folder card ctx menu (left)');
    await shot(page, info, 'GM-004-card-ctx-left');
    await page.keyboard.press('Escape');
    await page.waitForTimeout(150);

    // Rightmost / last card
    const lastCard = cards.last();
    await lastCard.scrollIntoViewIfNeeded();
    await lastCard.click({ button: 'right' });
    await page.waitForTimeout(250);
    const m2 = page.locator('[role="menu"]').first();
    const b2 = await getBox(m2, 'folder card ctx menu (right/bottom)');
    assertInViewport(b2, vp, 'folder card ctx menu (right/bottom)');
    await shot(page, info, 'GM-004-card-ctx-right');
  });

  test('GM-005 编辑器斜杠菜单（/）在顶部与底部边缘的几何位置', async ({ page }, info) => {
    await openApp(page);
    await newBlankDoc(page, '斜杠几何');
    const vp = page.viewportSize()!;

    // Near top-left
    await page.keyboard.type('/');
    await page.waitForTimeout(300);
    const slash1 = page.locator('.q-slash, [role="menu"], [role="listbox"]').first();
    const s1 = await getBox(slash1, 'slash menu (top)');
    assertInViewport(s1, vp, 'slash menu (top)');
    await shot(page, info, 'GM-005-slash-left');
    await page.keyboard.press('Escape');
    await page.keyboard.press('Backspace');

    // Push caret near bottom edge with empty lines and reopen slash menu
    for (let i = 0; i < 24; i++) await page.keyboard.press('Enter');
    await page.keyboard.type('/');
    await page.waitForTimeout(300);
    const slash2 = page.locator('.q-slash, [role="menu"], [role="listbox"]').first();
    const s2 = await getBox(slash2, 'slash menu (bottom)');
    assertInViewport(s2, vp, 'slash menu (bottom)');
    await shot(page, info, 'GM-005-slash-bottom');
  });

  test('GM-006 编辑器块菜单（左侧把手）及其子菜单几何位置', async ({ page }, info) => {
    test.skip(isPhone(page), '手机宽度无悬停左侧块把手');
    await openApp(page);
    await newBlankDoc(page, '块菜单几何');
    await page.keyboard.type('测试块菜单定位');
    const vp = page.viewportSize()!;

    const block = page.locator('.q-root > .q-blocks .q-block').first();
    await block.hover();
    await page.waitForTimeout(200);
    const handle = page.locator('.q-handle, [data-testid="block-handle"]').first();
    const trigBox = await getBox(handle, 'block handle');
    await handle.click();
    await page.waitForTimeout(250);

    const menu = page.locator('.q-pop, [role="menu"]').first();
    const menuBox = await getBox(menu, 'block menu');
    assertInViewport(menuBox, vp, 'block menu (left)');
    assertDoesNotCoverTrigger(menuBox, trigBox, 'block menu');
    assertAdjacentToTrigger(menuBox, trigBox, 'block menu');
    await shot(page, info, 'GM-006-block-menu-left');

    // Open a submenu if present (e.g. 颜色 / 缩进和对齐)
    const subTrig = menu.getByRole('menuitem', { name: /颜色|缩进|对齐|转换为/ }).first();
    if (await subTrig.isVisible().catch(() => false)) {
      await subTrig.hover();
      await page.waitForTimeout(350);
      const sub = page.locator('.q-sub-pop').first();
      if (await sub.isVisible().catch(() => false)) {
        const subBox = await getBox(sub, 'block submenu');
        assertInViewport(subBox, vp, 'block submenu');
        assertSubmenuDisjoint(menuBox, subBox, 'block submenu');
        await shot(page, info, 'GM-006-block-submenu-right');
      }
    }
  });

  test('GM-007 编辑器悬浮格式工具栏不遮挡选中文字且在视口内', async ({ page }, info) => {
    await openApp(page);
    await newBlankDoc(page, '悬浮工具栏几何');
    await page.keyboard.type('选中这段文字检查悬浮工具栏几何位置');
    const vp = page.viewportSize()!;

    // Inline range selection (Shift+ArrowLeft) triggers floating format toolbar
    for (let i = 0; i < 8; i++) await page.keyboard.press('Shift+ArrowLeft');
    await page.waitForTimeout(350);
    const blockBox = await getBox(page.locator('.q-root > .q-blocks .q-block').first(), 'selected block');
    const bar = page.locator('.q-toolbar, [role="toolbar"]').first();
    const barBox = await getBox(bar, 'floating format toolbar');
    assertInViewport(barBox, vp, 'floating format toolbar');
    assertDoesNotCoverTrigger(barBox, blockBox, 'floating format toolbar vs selected text');
    // narrower than the bar (phone): it keeps 8 from each side and scrolls inside, never off the screen
    const keep = async (what: string) => {
      const b = await getBox(bar, what);
      expect(b.x, `${what} left`).toBeGreaterThanOrEqual(8 - 1);
      expect(b.x + b.width, `${what} right`).toBeLessThanOrEqual(vp.width - 8 + 1);
    };
    await keep('floating format toolbar');
    // a button past the edge scrolls the bar (the 颜色 menu's opener), the bar itself stays put
    const color = page.getByRole('button', { name: '颜色', exact: true }).first();
    if (await color.count()) {
      await color.click();
      await page.waitForTimeout(250);
      await keep('floating format toolbar, its 颜色 open');
      await expect(color).toBeInViewport({ ratio: 1 });
      await page.keyboard.press('Escape');
    }
    await shot(page, info, 'GM-007-format-bar-left');
  });

  test('GM-008 编辑器链接弹层（⌘K）贴近锚点且在视口内', async ({ page }, info) => {
    await openApp(page);
    await newBlankDoc(page, '链接弹层几何');
    await page.keyboard.type('链接文字');
    for (let i = 0; i < 4; i++) await page.keyboard.press('Shift+ArrowLeft');
    await page.keyboard.press(`${MOD}+k`);
    await page.waitForTimeout(350);
    const vp = page.viewportSize()!;

    const pop = page.locator('.q-pop:has(.q-link-form), .q-link-form').first();
    const popBox = await getBox(pop, 'link popover');
    assertInViewport(popBox, vp, 'link popover');
    await shot(page, info, 'GM-008-link-popover-left');
  });

  test('GM-009 文档内表格的行列菜单 / 单元格菜单几何位置', async ({ page }, info) => {
    await openApp(page);
    await openDoc(page, '表格、分栏、代码与公式');
    const vp = page.viewportSize()!;

    const table = page.locator('.q-tbl, .q-table-wrap, .q-table').first();
    await table.scrollIntoViewIfNeeded();
    await page.waitForTimeout(300);
    // L3 的表格是 CSS grid：格子 .qb-table-cell（blocks/table/table.tsx）
    const firstCell = table.locator('.qb-table-cell').first();
    await firstCell.click();
    await page.waitForTimeout(300);
    await firstCell.click({ button: 'right' });
    await page.waitForTimeout(300);

    const menu = page.locator('.q-pop, [role="menu"], .q-toolbar').first();
    const box = await getBox(menu, 'table cell menu');
    assertInViewport(box, vp, 'table cell menu');
    await shot(page, info, 'GM-009-table-menu-left');
  });

  test('GM-010 数据库列菜单（靠左列头与靠右列头）几何位置', async ({ page }, info) => {
    await openApp(page);
    await openDoc(page, '阅读清单', false);
    await page.waitForTimeout(1200);
    const vp = page.viewportSize()!;

    const headers = page.locator('.qt-hc');
    const n = await headers.count();
    expect(n, 'database column headers found').toBeGreaterThan(0);

    // As the desktop's head (table/grid.rs): the ▾ shows on hover, or on a selected column; on a phone,
    // with no hover, a tap selects the column and shows it (right-clicking the head opens the same menu)
    const reveal = async (h: Locator) => {
      if (isPhone(page)) await h.click({ position: { x: (await h.boundingBox())!.width / 2, y: 8 } });
      else await h.hover();
    };
    // Leftmost column header menu button
    const leftH = headers.first();
    await reveal(leftH);
    const leftTrigBtn = leftH.locator('.qt-hc-menu').first();
    const leftTrig = await getBox(leftTrigBtn, 'db left col menu trigger');
    await leftTrigBtn.click();
    await page.waitForTimeout(300);
    const leftMenu = page.locator('[role="menu"], [data-radix-popper-content-wrapper]').first();
    const leftBox = await getBox(leftMenu, 'db left col menu');
    assertInViewport(leftBox, vp, 'db left col menu');
    assertDoesNotCoverTrigger(leftBox, leftTrig, 'db left col menu');
    await shot(page, info, 'GM-010-db-col-left');
    await page.keyboard.press('Escape');
    await page.waitForTimeout(150);

    // Rightmost visible column header menu button
    const rightH = headers.nth(Math.min(n - 1, isPhone(page) ? 1 : 4));
    await rightH.scrollIntoViewIfNeeded();
    await reveal(rightH);
    const rightTrigBtn = rightH.locator('.qt-hc-menu').first();
    await rightTrigBtn.click();
    await page.waitForTimeout(300);
    const rightMenu = page.locator('[role="menu"], [data-radix-popper-content-wrapper]').first();
    const rightBox = await getBox(rightMenu, 'db right col menu');
    assertInViewport(rightBox, vp, 'db right col menu');
    await shot(page, info, 'GM-010-db-col-right');
  });

  test('GM-011 数据库筛选 / 排序 / 分组弹层几何位置', async ({ page }, info) => {
    await openApp(page);
    await openDoc(page, '阅读清单', false);
    await page.waitForTimeout(1200);
    const vp = page.viewportSize()!;

    for (const [label, tag] of [
      [/筛选/, 'filter'],
      [/排序/, 'sort'],
      [/分组/, 'group'],
    ] as const) {
      const btn = page.getByRole('button', { name: label }).first();
      const trigBox = await getBox(btn, `db ${tag} button`);
      await btn.click();
      await page.waitForTimeout(300);
      const pop = page.locator('[role="dialog"], [role="menu"], [data-radix-popper-content-wrapper]').first();
      const popBox = await getBox(pop, `db ${tag} popover`);
      assertInViewport(popBox, vp, `db ${tag} popover`);
      assertDoesNotCoverTrigger(popBox, trigBox, `db ${tag} popover`);
      assertAdjacentToTrigger(popBox, trigBox, `db ${tag} popover`);
      await shot(page, info, `GM-011-db-${tag}`);
      await page.keyboard.press('Escape');
      await page.waitForTimeout(150);
    }
  });

  test('GM-012 设置页下拉选择弹层几何位置', async ({ page }, info) => {
    await openApp(page);
    await openSettings(page);
    await closeDrawer(page); // a phone's openSettings leaves its list in the drawer, over the page
    const vp = page.viewportSize()!;

    const trigger = page.locator('button[role="combobox"], [data-slot="select-trigger"]').first();
    const trigBox = await getBox(trigger, 'settings select trigger');
    await trigger.click();
    await page.waitForTimeout(300);
    const pop = page.locator('[role="listbox"], [data-slot="select-content"]').first();
    const popBox = await getBox(pop, 'settings select popover');
    assertInViewport(popBox, vp, 'settings select popover');
    assertDoesNotCoverTrigger(popBox, trigBox, 'settings select popover');
    assertAdjacentToTrigger(popBox, trigBox, 'settings select popover');
    await shot(page, info, 'GM-012-settings-select-right');
  });

  test('GM-013 搜索面板（⌘J）在视口内且四周留白 ≥ 4px', async ({ page }, info) => {
    await openApp(page);
    const vp = page.viewportSize()!;
    await page.getByTestId('open-search').first().click();
    await page.waitForTimeout(300);

    // a phone searches on a page of its own (search.tsx `search-page`, as the iOS app), a desktop in a dialog
    const dlg = page.getByTestId('search-dialog').or(page.getByTestId('search-page')).or(page.getByRole('dialog')).first();
    const box = await getBox(dlg, 'search dialog');
    if (isPhone(page)) {
      // the phone's search is the whole screen (no margins to keep)
      expect(Math.round(box.x), 'search page left').toBe(0);
      expect(Math.round(box.width), 'search page width').toBe(vp.width);
    } else assertInViewport(box, vp, 'search dialog');
    await shot(page, info, 'GM-013-search-dialog');
  });

  // a tooltip hangs 4 off its trigger as shadcn's Base UI one, the arrow reaching past that (src/ui.rs
  // TIP_GAP; @quiet/ui tooltip.tsx sideOffset 4)
  const TIP_GAP = 4;
  test('GM-014 Tooltip 贴近触发元素、不遮挡触发元素且在视口内', async ({ page }, info) => {
    test.skip(isPhone(page), '手机触屏无 hover Tooltip');
    await openApp(page);
    const vp = page.viewportSize()!;

    // Left edge tooltip (sidebar button)
    const leftTrig = page.getByTestId('sidebar').locator('[data-slot="tooltip-trigger"]').first();
    const leftTrigBox = await getBox(leftTrig, 'left tooltip trigger');
    await leftTrig.hover();
    await page.waitForTimeout(600);
    const leftTip = page.locator('[role="tooltip"], [data-slot="tooltip-content"]').first();
    const leftTipBox = await getBox(leftTip, 'left tooltip');
    assertInViewport(leftTipBox, vp, 'left tooltip');
    assertDoesNotCoverTrigger(leftTipBox, leftTrigBox, 'left tooltip');
    assertAdjacentToTrigger(leftTipBox, leftTrigBox, 'left tooltip', TIP_GAP);
    await shot(page, info, 'GM-014-tooltip-left');

    // Right edge tooltip (top-bar right button)
    const rightTrig = page.getByTestId('top-bar').locator('[data-slot="tooltip-trigger"]').last();
    const rightTrigBox = await getBox(rightTrig, 'right tooltip trigger');
    await rightTrig.hover();
    await page.waitForTimeout(600);
    const rightTip = page.locator('[role="tooltip"], [data-slot="tooltip-content"]').first();
    const rightTipBox = await getBox(rightTip, 'right tooltip');
    assertInViewport(rightTipBox, vp, 'right tooltip');
    assertDoesNotCoverTrigger(rightTipBox, rightTrigBox, 'right tooltip');
    assertAdjacentToTrigger(rightTipBox, rightTrigBox, 'right tooltip', TIP_GAP);
    await shot(page, info, 'GM-014-tooltip-right');
  });
});
