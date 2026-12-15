// The platform specs' own steps (16 sync, 17 auth, 18 import-export, 19 offline): 设置 › 同步 on a
// computer and a phone, and a test sign-in (cloud/web `/auth/test`): `dev:<email>` against a local
// cloud (`wrangler dev`, DEV_AUTH), `test:<secret>:<email>` on staging with QUIET_TEST_TOKEN set to
// `test:<secret>:` (the secret is the keychain's quiet-cloud-test-secret; never in the repo).
import { test, type Browser, type Page } from '@playwright/test';
import { ensureSidebar, expect, isPhone } from './helpers';

const local = (page: Page) => /\/\/(localhost|127\.0\.0\.1)(:|\/|$)/.test(page.url() || process.env.QUIET_WEB_URL || '');
const token = (page: Page) => process.env.QUIET_TEST_TOKEN ?? (local(page) ? 'dev:' : null);

/** Skips the test where no test sign-in works (staging without QUIET_TEST_TOKEN). */
export function needsSignIn(page: Page) {
  test.skip(!token(page), 'QUIET_TEST_TOKEN（test:<secret>:）没设，预览站上无法测试登录');
}

/** An address no other test shares: each test its own account. */
export function freshEmail(tag = 'e2e') { return `${tag}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}@example.com`; }

/** Signs this page's browser in as `email` (the session cookie lands on the site), then reloads and
 *  waits for the account to show in 设置 › 同步's terms: SyncState signed in. */
export async function signIn(page: Page, email: string) {
  const t = token(page);
  if (!t) throw new Error('no test sign-in here');
  // a form post from the site itself (cloud/web refuses a POST from elsewhere)
  const r = await page.request.post('/auth/test', { form: { id_token: `${t}${email}`, next: '/' }, maxRedirects: 0, headers: { origin: new URL(page.url()).origin } });
  expect(r.status(), 'test sign-in').toBeLessThan(400);
  expect(r.headers()['location'] ?? '', 'test sign-in').not.toContain('error');
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.getByText('欢迎使用 Quiet').first().waitFor({ state: 'visible', timeout: 30_000 }).catch(() => {});
  await ensureSidebar(page);
  await expect(page.getByTestId('account')).toBeVisible({ timeout: 20_000 });
  await closeDrawer(page);
}

/** A second device: a fresh context (its own OPFS) on the same site, signed in as `email`. */
export async function secondDevice(browser: Browser, page: Page, email: string): Promise<Page> {
  const ctx = await browser.newContext({ baseURL: new URL(page.url()).origin, viewport: page.viewportSize() ?? undefined, locale: 'zh-CN', isMobile: isPhone(page), hasTouch: isPhone(page) });
  const p = await ctx.newPage();
  await p.goto('/', { waitUntil: 'domcontentloaded' });
  await p.getByText('欢迎使用 Quiet').first().waitFor({ state: 'visible', timeout: 30_000 });
  await signIn(p, email);
  return p;
}

/** A phone's drawer shut again (it covers the page). */
export async function closeDrawer(page: Page) {
  if (!isPhone(page)) return;
  const d = page.getByTestId('drawer');
  if ((await d.getAttribute('aria-hidden').catch(() => 'true')) !== 'true') {
    const w = page.viewportSize()?.width ?? 390;
    await page.getByTestId('drawer-scrim').click({ position: { x: w - 10, y: 200 } });
    await page.waitForTimeout(300);
  }
}

/** 设置 › 同步: 设置 from the sidebar's foot, then 同步 among its pages (on a phone they are in the drawer). */
export async function openSyncSettings(page: Page) {
  await openSettingsPage(page, 'sync');
  await expect(page.getByTestId('sync-settings')).toBeVisible({ timeout: 15_000 });
}

/** One of 设置's pages: 设置 at the sidebar's foot, then the page in the list that takes the tree's
 *  place (a phone: in the drawer, opened again). */
export async function openSettingsPage(page: Page, id: string) {
  const item = page.getByTestId(`settings-${id}`);
  if (!(await item.isVisible().catch(() => false))) {
    await ensureSidebar(page);
    await page.getByTestId('open-settings').waitFor({ state: 'visible', timeout: 20_000 });
    await page.getByTestId('open-settings').click();
    await page.waitForTimeout(300);
  }
  // a phone: the list is in the drawer, which closes once a page opens (off-screen, still "visible")
  if (isPhone(page) && (await page.getByTestId('drawer').getAttribute('aria-hidden').catch(() => 'true')) === 'true') {
    await page.getByTestId('open-sidebar').click();
    await page.waitForTimeout(350);
  }
  await item.waitFor({ state: 'visible', timeout: 10_000 });
  await item.click();
}

/** Signed out (退出登录, 全部退出, the session ended elsewhere): the page starts over at / ; waits for it. */
export async function afterSignOut(page: Page) {
  await page.waitForURL((u) => u.pathname === '/', { timeout: 20_000 });
  await page.getByText('欢迎使用 Quiet').first().waitFor({ state: 'visible', timeout: 30_000 });
  await expect(page.getByTestId('account')).toHaveCount(0, { timeout: 20_000 });
}

/** The sidebar's tree again: out of 设置's list (返回), the drawer open on a phone. */
export async function showTree(page: Page) {
  if (isPhone(page) && (await page.getByTestId('drawer').getAttribute('aria-hidden').catch(() => 'true')) === 'true') {
    await page.getByTestId('open-sidebar').click();
    await page.waitForTimeout(300);
  }
  const back = page.getByTestId('settings-back');
  if (await back.isVisible().catch(() => false)) { await back.click(); await page.waitForTimeout(300); }
  await ensureSidebar(page);
}

/** A new cloud folder made from 设置 › 同步 (新建云端文件夹); waits for it in the sidebar. */
export async function newCloudFolder(page: Page, name: string) {
  await openSyncSettings(page);
  await page.getByTestId('sync-new-folder').click();
  await page.getByTestId('sync-new-folder-name').fill(name);
  await page.getByTestId('sync-new-folder-name').press('Enter');
  await expect(page.getByTestId('folder-row').filter({ hasText: name })).toBeVisible({ timeout: 20_000 });
}

/** The answer to 设置 › 同步's confirmation (ask.tsx). */
export async function confirmAsk(page: Page) {
  await expect(page.getByTestId('sync-ask')).toBeVisible();
  await page.getByTestId('sync-ask-ok').click();
}
