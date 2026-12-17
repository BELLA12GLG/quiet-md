// The platform specs' own steps (16 sync, 17 auth, 18 import-export, 19 offline): 设置 › 同步 on a
// computer and a phone, and a test sign-in (cloud/web `/auth/test`): `dev:<email>` against a local
// cloud (`wrangler dev`, DEV_AUTH), `test:<secret>:<email>` on staging with QUIET_TEST_TOKEN set to
// `test:<secret>:` (the secret is the keychain's quiet-cloud-test-secret; never in the repo).
import { test, type Browser, type Page } from '@playwright/test';
import { spawn, spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { closeDrawer, ensureSidebar, expect, isPhone, openRootPage, toSettings } from './helpers';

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
  await signedIn(page);
}

/** The page come back signed in (after a sign-in of any kind): the account in the sidebar. */
export async function signedIn(page: Page) {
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
export { closeDrawer };

/** 设置 › 同步: 设置 from the sidebar's foot, then 同步 among its pages (on a phone they are in the drawer). */
export async function openSyncSettings(page: Page) {
  await openSettingsPage(page, 'sync');
  await expect(page.getByTestId('sync-settings')).toBeVisible({ timeout: 15_000 });
}

/** One of 设置's pages: 设置 from the sidebar's foot (`toSettings`), then the page in the list that takes the tree's
 *  place (a phone: the list 设置 opens on, settings.rs render_settings_index). */
export async function openSettingsPage(page: Page, id: string) {
  if (isPhone(page)) {
    const row = page.getByTestId(`settings-index-${id}`);
    if (!(await row.isVisible().catch(() => false))) {
      if (await page.getByTestId('settings-back').isVisible().catch(() => false)) await page.getByTestId('settings-back').click();
      else {
        await ensureSidebar(page);
        await page.getByTestId('tree').or(page.getByTestId('account')).or(page.getByTestId('sign-in')).first().waitFor({ state: 'visible', timeout: 20_000 });
        await toSettings(page);
      }
      await page.waitForTimeout(300);
    }
    await row.waitFor({ state: 'visible', timeout: 10_000 });
    await row.click();
    return;
  }
  const item = page.getByTestId(`settings-${id}`);
  if (!(await item.isVisible().catch(() => false))) {
    await ensureSidebar(page);
    await page.getByTestId('tree').or(page.getByTestId('account')).or(page.getByTestId('sign-in')).first().waitFor({ state: 'visible', timeout: 20_000 });
    await toSettings(page);
    await page.waitForTimeout(300);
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
  // a phone's 设置 page (同步, 通用…) has 返回 where the sidebar's button was: back to 设置's list first
  if (isPhone(page)) for (let i = 0; i < 2 && await page.getByTestId('settings-back').isVisible().catch(() => false); i++) { await page.getByTestId('settings-back').click(); await page.waitForTimeout(300); }
  if (isPhone(page) && (await page.getByTestId('drawer').getAttribute('aria-hidden').catch(() => 'true')) === 'true') {
    await page.getByTestId('open-sidebar').click();
    await page.waitForTimeout(300);
  }
  // a phone's drawer holds the tree in 设置 too; a wide one's list gives way to it through 返回
  const back = page.getByTestId('settings-back');
  if (!isPhone(page) && await back.isVisible().catch(() => false)) { await back.click(); await page.waitForTimeout(300); }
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

/** A page in the cloud folder `folder`: its page opened, 新建 › 文档 there, the title and a first line. */
export async function cloudDoc(page: Page, folder: string, title: string, body: string) {
  await showTree(page);
  await openRootPage(page, folder);
  await closeDrawer(page);
  await page.getByTestId('folder-new').or(page.getByTestId('doc-new')).first().click();
  await page.getByRole('menuitem', { name: /^(新建)?文档$/ }).first().click();
  await page.locator('.q-root').first().waitFor({ state: 'visible', timeout: 15_000 });
  await page.locator('.q-title-row').first().click();
  await page.keyboard.type(title);
  await page.keyboard.press('Enter');
  await page.keyboard.type(body);
  await expect(page.locator('.q-root > .q-blocks').first()).toContainText(body);
}

/** The page `title` of the cloud folder `folder` open, once it has come down to this device. */
export async function openCloudDoc(page: Page, folder: string, title: string) {
  await showTree(page);
  const row = page.getByTestId('tree-row').filter({ hasText: title }).first();
  await expect(async () => {
    if (!(await row.isVisible().catch(() => false))) {
      const head = page.getByTestId('root-heading').filter({ hasText: folder }).first();
      const fold = head.getByTestId('root-fold');
      if ((await fold.getAttribute('aria-label').catch(() => '')) === '点击展开') await fold.click();
    }
    await expect(row).toBeVisible({ timeout: 3000 });
  }).toPass({ timeout: 60_000 });
  await row.click();
  await closeDrawer(page);
  await page.locator('.q-root').first().waitFor({ state: 'visible', timeout: 15_000 });
}

/** The answer to 设置 › 同步's confirmation (ask.tsx). */
export async function confirmAsk(page: Page) {
  await expect(page.getByTestId('sync-ask')).toBeVisible();
  await page.getByTestId('sync-ask-ok').click();
}

/** Where a local cloud (`wrangler dev`) leaves the emails it "sends" (miniflare's send_email: one text
 *  file each); QUIET_DEV_MAIL to point elsewhere. Null where none is (staging sends real ones). */
export function devMailDir(page: Page): string | null {
  if (!local(page)) return null;
  // run from webapp/e2e, the repository's cloud/ two up
  return process.env.QUIET_DEV_MAIL ?? join(process.cwd(), '../../cloud/api/.wrangler/tmp/email');
}

/** `fn` (asking for a code, then reading it) with no other worker's in between: the local cloud's
 *  emails don't say whom they went to, so the newest one is only ours while we hold this. */
export async function mailTurn<T>(fn: () => Promise<T>): Promise<T> {
  const lock = join(tmpdir(), 'quiet-e2e-mail.lock');
  for (;;) {
    try { mkdirSync(lock); break; } catch {
      try { if (Date.now() - statSync(lock).mtimeMs > 60_000) rmSync(lock, { recursive: true, force: true }); } catch { /* gone already */ }
      await new Promise((r) => setTimeout(r, 200));
    }
  }
  try { return await fn(); } finally { rmSync(lock, { recursive: true, force: true }); }
}

/** The 6-digit code in the newest email written under `dir` since `after` (ms). */
export async function devMailCode(dir: string, after: number): Promise<string> {
  const walk = (d: string): string[] => !existsSync(d) ? [] : readdirSync(d, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? walk(join(d, e.name)) : e.name.endsWith('.txt') && d.endsWith('email-text') ? [join(d, e.name)] : []);
  let code: string | null = null;
  await expect.poll(() => {
    const f = walk(dir).map((p) => ({ p, t: statSync(p).mtimeMs })).filter((x) => x.t >= after - 50).sort((a, b) => b.t - a.t)[0];
    code = f ? readFileSync(f.p, 'utf8').match(/\b(\d{6})\b/)?.[1] ?? null : null;
    return code;
  }, { timeout: 20_000, message: 'no code emailed (is the local cloud running?)' }).not.toBeNull();
  return code!;
}

/** The `quiet` CLI this checkout built (`cargo build --profile quick -p quiet_cli`), or QUIET_CLI. */
const cliBin = () => process.env.QUIET_CLI ?? join(process.cwd(), '../../target/quick/quiet');

/** A device that has the account's end-to-end keys, as the desktop would be: the `quiet` CLI signed in
 *  as `email` with the site's test sign-in (`POST /v1/auth/google` with `dev:` / `test:<secret>:`, as
 *  core's `sign_in` sends it; no email, so no rate limit) and `quiet sync e2ee setup` run, in a temporary
 *  QUIET_CLOUD_HOME (so no keychain). Skips without the CLI or a test sign-in. */
export async function cliDevice(page: Page, email: string) {
  const t = token(page);
  test.skip(!t || !existsSync(cliBin()), '要测试登录和这个仓库编出的 quiet 命令行（target/quick/quiet 或 QUIET_CLI）扮演有密钥的桌面');
  const origin = new URL(page.url()).origin;
  const home = mkdtempSync(join(tmpdir(), 'quiet-e2e-cli-'));
  const device = randomUUID();
  const r = await page.request.post(`${origin}/v1/auth/google`, { headers: { 'Quiet-Protocol': '3' }, data: { id_token: `${t}${email}`, device_id: device, device_name: 'e2e 命令行', platform: 'macos' } });
  expect(r.status(), 'CLI test sign-in').toBe(200);
  const signed = await r.json() as { token: string; user: unknown };
  // where core keeps a home's sign-in under QUIET_CLOUD_HOME (local.rs `Home::dir`: cloud/<host, ':' → '_'>)
  const dir = join(home, 'cloud', 'cloud', new URL(origin).host.replace(':', '_'));
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'session'), signed.token, { mode: 0o600 });
  writeFileSync(join(dir, 'config.json'), JSON.stringify({ device_id: device, user: signed.user, expired: false, folders: [], former: {} }));
  const env = { ...process.env, QUIET_CLOUD_API: origin, QUIET_CLOUD_HOME: join(home, 'cloud'), QUIET_MD_HOME: join(home, 'lib') };
  const run = (args: string[]) => spawnSync(cliBin(), args, { env, encoding: 'utf8', timeout: 60_000 });
  const setup = run(['sync', 'e2ee', 'setup', '--json']);
  const code = JSON.parse(setup.stdout || '{}').recovery_key as string;
  expect(code, `recovery code (${setup.stderr.slice(0, 200)})`).toMatch(/^[A-Z0-9]{4}(-[A-Z0-9]{4})+$/);
  return {
    code,
    /** `quiet sync e2ee allow --wait 60`: lets in the browser that asks, once `digits` (its four, as the
     *  browser shows them) say the two screens agree; what it printed. */
    allow(digits: () => Promise<string>) {
      return new Promise<string>((done) => {
        const p = spawn(cliBin(), ['sync', 'e2ee', 'allow', '--wait', '60'], { env });
        let out = '';
        const read = (b: Buffer) => {
          out += b.toString();
          const m = out.match(/Both screens show (\d{4})\?/);
          if (m && !out.includes('[answered]')) { out += '[answered]'; void digits().then((d) => p.stdin.write(d === m[1] ? 'y\n' : 'n\n')); }
        };
        p.stdout.on('data', read); p.stderr.on('data', read);
        p.on('close', () => done(out));
      });
    },
    done() { rmSync(home, { recursive: true, force: true }); },
  };
}
