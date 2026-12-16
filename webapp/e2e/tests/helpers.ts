import { expect, type Locator, type Page } from '@playwright/test';

export const MOD = process.platform === 'darwin' ? 'Meta' : 'Control';

export function isPhone(page: Page): boolean {
  const vp = page.viewportSize();
  return !!vp && vp.width < 700;
}

/** Open the app in a fresh browser context (OPFS isolated) and wait for the Chinese guide library to seed. */
export async function openApp(page: Page, path = '/'): Promise<void> {
  await page.goto(path, { waitUntil: 'domcontentloaded' });
  await page.getByText('欢迎使用 Quiet').first().waitFor({ state: 'visible', timeout: 30_000 });
  await page.waitForTimeout(400);
}

/** Ensure the sidebar tree is visible (opens drawer on phone). */
export async function ensureSidebar(page: Page): Promise<void> {
  const openBtn = page.getByTestId('open-sidebar');
  if (await openBtn.isVisible().catch(() => false)) {
    const drawer = page.getByTestId('drawer');
    const hidden = await drawer.getAttribute('aria-hidden').catch(() => 'true');
    if (hidden === 'true' || !(await page.getByTestId('tree').isVisible().catch(() => false))) {
      await openBtn.click();
      await page.getByTestId('tree').waitFor({ state: 'visible', timeout: 8_000 });
      await page.waitForTimeout(250);
    }
  } else {
    await page.getByTestId('tree').waitFor({ state: 'visible', timeout: 10_000 });
  }
}

/** Find a sidebar tree row, expanding collapsed folders if needed. */
export async function treeRow(page: Page, text: string | RegExp): Promise<Locator> {
  await ensureSidebar(page);
  const loc = page.getByTestId('tree-row').filter({ hasText: text }).first();
  if ((await loc.count()) === 0) {
    const folds = page.getByTestId('row-fold');
    const n = await folds.count();
    for (let i = 0; i < n; i++) {
      await folds.nth(i).click().catch(() => {});
      await page.waitForTimeout(100);
      if ((await loc.count()) > 0) break;
    }
  }
  return loc;
}

/** Open a document by its title in the sidebar and wait for editor mount. */
export async function openDoc(page: Page, title: string, waitForEditor = true): Promise<void> {
  const row = await treeRow(page, title);
  await row.click();
  if (waitForEditor) {
    await page.locator('.q-root').first().waitFor({ state: 'visible', timeout: 15_000 });
    await page.waitForTimeout(250);
  } else {
    await page.waitForTimeout(500);
  }
}

/** Create a new blank rich document and wait for its .q-root to mount. */
/** A phone's drawer put away (a tap on the scrim beside it): open, it covers the page's top bar and 新建. */
export async function closeDrawer(page: Page): Promise<void> {
  if (!isPhone(page)) return;
  const d = page.getByTestId('drawer');
  if ((await d.getAttribute('aria-hidden').catch(() => 'true')) !== 'true') {
    // going somewhere from the drawer shuts it by itself: then its scrim is fading and takes no tap
    if (await expect(d).toHaveAttribute('aria-hidden', 'true', { timeout: 500 }).then(() => true, () => false)) return;
    const w = page.viewportSize()?.width ?? 390;
    await page.getByTestId('drawer-scrim').click({ position: { x: w - 10, y: 200 } });
    await page.waitForTimeout(300);
  }
}

export async function newBlankDoc(page: Page, title?: string): Promise<void> {
  // the new page's address: until it is open, the page in front (and its title line) is the last one
  const before = page.url();
  if (isPhone(page)) {
    await closeDrawer(page);
    const phoneNew = page.getByTestId('phone-new');
    if (await phoneNew.isVisible().catch(() => false)) {
      await phoneNew.click();
      await page.waitForTimeout(250);
      const docBtn = page
        .getByRole('menuitem', { name: /^(新建)?文档$/ })
        .or(page.getByRole('button', { name: /^文档$/ }))
        .first();
      if (await docBtn.waitFor({ state: 'visible', timeout: 3000 }).then(() => true, () => false)) {
        await docBtn.click();
      }
    } else {
      await page.getByTestId('doc-new').or(page.getByTestId('folder-new')).first().click();
      const docItem = page
        .getByRole('menuitem', { name: /^(新建)?文档$/ })
        .or(page.getByRole('button', { name: /^文档$/ }))
        .first();
      if (await docItem.waitFor({ state: 'visible', timeout: 2000 }).then(() => true, () => false)) {
        await docItem.click();
      }
    }
  } else {
    // ⌥⌘N (shortcuts.rs NEW_DOC on the web), from the page too
    await page.keyboard.press(`${MOD}+Alt+KeyN`);
  }
  await page.waitForURL((u) => u.href !== before && u.pathname.startsWith('/d/'), { timeout: 15_000 }).catch(() => {});
  await page.locator('.q-root').first().waitFor({ state: 'visible', timeout: 15_000 });
  await page.waitForTimeout(300);
  if (title) {
    // Empty .q-title has width 0; click .q-title-row to focus the title reliably.
    const titleRow = page.locator('.q-title-row').first();
    await titleRow.click();
    await page.waitForTimeout(100);
    await page.keyboard.type(title);
    await page.keyboard.press('Enter');
    await page.waitForTimeout(200);
  }
}

/** Click into the first body block inside .q-root. */
export async function focusBody(page: Page): Promise<Locator> {
  const block = page.locator('.q-root > .q-blocks .q-block').first();
  await block.waitFor({ state: 'visible', timeout: 10_000 });
  await block.click();
  await page.waitForTimeout(150);
  return block;
}

/** Top-level body blocks container (avoids strict-mode collisions with nested .q-blocks). */
export function bodyBlocks(page: Page): Locator {
  return page.locator('.q-root > .q-blocks').first();
}

/** Into 设置 as a person gets there: a phone's 设置 row (over the account); a wider window, 设置 in the
 *  account's menu (sidebar.rs footer: who is signed in, NavUser), or ⌘, where no one is signed in. */
export async function toSettings(page: Page): Promise<void> {
  const row = page.getByTestId('open-settings');
  if (await row.isVisible().catch(() => false)) return row.click();
  const account = page.getByTestId('account');
  if (await account.isVisible().catch(() => false)) {
    await account.click();
    await page.getByTestId('am-settings').click();
    return;
  }
  await page.keyboard.press('ControlOrMeta+Comma');
}

/** Open Settings page via the sidebar's foot. */
export async function openSettings(page: Page): Promise<void> {
  await ensureSidebar(page);
  await toSettings(page);
  await page.waitForTimeout(400);
  // a phone opens on 设置's list (settings.rs render_settings_index): into 通用, where a wider window opens
  if (isPhone(page) && await page.getByTestId('settings-index').count()) { await page.getByTestId('settings-index-general').click(); await page.waitForTimeout(300); }
}

/** 设置's list of pages in sight: beside the page on a wide screen; on a phone the page 设置 opens on
 *  (settings.rs render_settings_index), its pages' 返回 going back to it. */
export async function settingsList(page: Page): Promise<void> {
  if (!isPhone(page)) return;
  if (await page.getByTestId('settings-index').count()) return;
  if (await page.getByTestId('settings-back').count()) { await page.getByTestId('settings-back').click(); await page.waitForTimeout(300); }
}

/** One of 设置's pages, by its id (settings-pages.ts), from its list. A phone's lists no 快捷键 or Agent
 *  (no keyboard, no terminal): those by their address, as a link to them would. */
export async function settingsPage(page: Page, id: string): Promise<void> {
  await settingsList(page);
  const row = page.getByTestId(isPhone(page) ? `settings-index-${id}` : `settings-${id}`);
  if (isPhone(page) && !(await row.count())) {
    await page.evaluate((x) => { history.pushState(null, '', `/settings/${x}`); dispatchEvent(new PopStateEvent('popstate')); }, id);
  } else await row.click();
  await page.waitForTimeout(300);
}

/** Out of 设置: 返回 at the top of its list; a phone goes back past its pages. */
export async function leaveSettings(page: Page): Promise<void> {
  if (isPhone(page)) {
    for (let i = 0; i < 8 && /\/(settings|trash)\b/.test(new URL(page.url()).pathname); i++) { await page.goBack(); await page.waitForTimeout(250); }
    return;
  }
  await settingsList(page);
  await page.getByTestId('settings-back').click();
}

/** 新建文件夹 from the sidebar, named `name` in its field: the button at the sidebar's top on a wide
 *  screen; a phone's drawer has none (sidebar.tsx `!drawer`), so the top-level folder heading's "+"
 *  (its "…" only manages it, local_folders.rs `create`). */
export async function newFolder(page: Page, name: string): Promise<void> {
  await ensureSidebar(page);
  if (isPhone(page)) {
    await page.getByTestId('root-heading').first().getByTestId('row-add').click();
    await page.getByRole('menuitem', { name: '文件夹', exact: true }).click();
  } else {
    // the sidebar's 新建文件夹 (⌘⇧O) asks for the name (local_folders.rs new_folder_dialog)
    await page.getByTestId('new-folder').click();
    const named = page.getByTestId('confirm-field');
    await expect(named).toBeVisible();
    await named.fill(name);
    await named.press('Enter');
    await page.waitForTimeout(400);
    return;
  }
  const field = page.getByTestId('rename-field');
  await expect(field).toBeVisible();
  await field.fill(name);
  await field.press('Enter');
  await page.waitForTimeout(400);
}

/** A top-level folder's page from its heading (the first, or the one named `name`). Its name folds it as it
 *  opens the page, as every folder's does (sidebar_drag.rs folder_click): unfolded again, so its rows stay. */
export async function openRootPage(page: Page, name?: string): Promise<void> {
  await ensureSidebar(page);
  const head = (name ? page.getByTestId('root-heading').filter({ hasText: name }) : page.getByTestId('root-heading')).first();
  await head.click();
  await page.getByTestId('folder-page').waitFor({ state: 'visible', timeout: 15_000 });
  if ((await head.getAttribute('data-row-open')) === '0') {
    if (isPhone(page) && (await page.getByTestId('drawer').getAttribute('aria-hidden').catch(() => 'true')) === 'true') await ensureSidebar(page);
    await head.getByTestId('root-fold').click();
  }
  if (isPhone(page)) await closeDrawer(page);
  await page.waitForTimeout(300);
}

/** Open the document "…" menu. */
export async function openDocMore(page: Page): Promise<void> {
  await page.getByTestId('doc-more').first().click();
  await page.waitForTimeout(250);
}

/** Right-click a sidebar row (works on desktop; on phone uses the row's more button if needed). */
export async function openRowMenu(page: Page, row: Locator): Promise<void> {
  if (isPhone(page)) {
    const more = row.getByTestId('row-more');
    if (await more.isVisible().catch(() => false)) {
      await more.click();
    } else {
      await row.click({ button: 'right' });
    }
  } else {
    await row.click({ button: 'right' });
  }
  await page.waitForTimeout(250);
}

/** Wait for OPFS auto-save debounce (500ms + worker flush). */
export async function waitForSave(page: Page, ms = 1400): Promise<void> {
  await page.waitForTimeout(ms);
}

/** 1x1 red PNG as base64 for synthetic image paste / drop tests. */
export const TINY_PNG_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

/** Dispatch a synthetic ClipboardEvent('paste') on the active editor without touching system clipboard. */
export async function dispatchPaste(
  page: Page,
  opts: { text?: string; html?: string; pngBase64?: string },
): Promise<void> {
  await page.evaluate(({ text, html, pngBase64 }) => {
    const target = (document.activeElement as HTMLElement) || document.querySelector('.q-root');
    if (!target) throw new Error('No paste target');
    const dt = new DataTransfer();
    if (text !== undefined) dt.setData('text/plain', text);
    if (html !== undefined) dt.setData('text/html', html);
    if (pngBase64) {
      const bin = atob(pngBase64);
      const arr = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
      const file = new File([arr], 'pasted.png', { type: 'image/png' });
      dt.items.add(file);
    }
    const ev = new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true });
    target.dispatchEvent(ev);
  }, opts);
  await page.waitForTimeout(400);
}

/** Expect no uncaught pageerrors during a test. */
export function collectPageErrors(page: Page): string[] {
  const errs: string[] = [];
  page.on('pageerror', (e) => errs.push(e.message));
  return errs;
}

export { expect };

/** A menu row's submenu (导出, 复制, 导入…): hovered open on a computer; on a phone (menus.tsx
 *  `InlineSub`) a tap folds it open under the row, as the desktop's phone sheet does. */
export async function openSubmenu(page: Page, name: string | RegExp): Promise<void> {
  const row = page.getByRole('menuitem', { name }).first();
  await row.waitFor({ state: 'visible', timeout: 6_000 });
  // a phone's submenu opens in place (menus.tsx InlineSub), a tap toggling it: one left open stays open
  if (isPhone(page)) { if ((await row.getAttribute('aria-expanded')) !== 'true') await row.click(); } else await row.hover();
  await page.waitForTimeout(250);
}
