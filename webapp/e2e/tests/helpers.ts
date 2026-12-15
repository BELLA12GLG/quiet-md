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
export async function newBlankDoc(page: Page, title?: string): Promise<void> {
  // the new page's address: until it is open, the page in front (and its title line) is the last one
  const before = page.url();
  if (isPhone(page)) {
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
    // ⌥N isn't taken from a field (on a Mac it types ñ, ã): out of the editor first
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    await page.keyboard.press('Alt+n');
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

/** Open Settings page via sidebar settings button. */
export async function openSettings(page: Page): Promise<void> {
  await ensureSidebar(page);
  await page.getByTestId('open-settings').click();
  await page.waitForTimeout(400);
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
  if (isPhone(page)) await row.click(); else await row.hover();
  await page.waitForTimeout(250);
}

/** A new folder at the top level, named `name` where the app asks for one; the name it has back.
 *  A desktop: the sidebar's 新建文件夹 and its inline name. A phone (the drawer has no such button):
 *  「＋」› 文件夹, which makes 「新建文件夹」 without asking. */
export async function newFolder(page: Page, name: string): Promise<string> {
  if (isPhone(page)) {
    await page.getByTestId('phone-new').click();
    await page.getByRole('menuitem', { name: /^文件夹$/ }).first().click();
    await page.waitForTimeout(600);
    return '新建文件夹';
  }
  await ensureSidebar(page);
  await page.getByTestId('new-folder').click();
  const field = page.getByTestId('rename-field');
  if (await field.waitFor({ state: 'visible', timeout: 3000 }).then(() => true, () => false)) {
    await field.fill(name);
    await field.press('Enter');
    await page.waitForTimeout(500);
    return name;
  }
  return '新建文件夹';
}

/** A settings page's nav row (or 返回): the sidebar's on a desktop; on a phone the nav lives in the
 *  drawer, as the tree does elsewhere, so the drawer is opened first. */
export async function settingsNav(page: Page, id: 'back' | 'general' | 'appearance' | 'editing' | 'shortcuts' | 'sync' | 'privacy' | 'trash' | 'changelog' | 'about'): Promise<void> {
  const row = page.getByTestId(`settings-${id}`);
  // a closed drawer is only moved off screen (isVisible still says yes): its aria-hidden tells
  if (isPhone(page) && (await page.getByTestId('drawer').getAttribute('aria-hidden').catch(() => 'true')) !== 'false') {
    await page.getByTestId('open-sidebar').click();
    await page.getByTestId('settings-nav').waitFor({ state: 'visible', timeout: 8_000 });
    await page.waitForTimeout(300);
  }
  await row.click();
  await page.waitForTimeout(400);
}
