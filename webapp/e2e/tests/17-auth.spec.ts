import { test, type Page } from '@playwright/test';
import { expect, openApp } from './helpers';
import { afterSignOut, confirmAsk, devMailCode, devMailDir, freshEmail, mailTurn, needsSignIn, newCloudFolder, openSyncSettings, secondDevice, signIn, signedIn } from './platform';

test.describe('登录 (AU)', () => {
  test('AU-001 未登录状态打开登录入口展示 Google / Apple / 邮箱登录方式 @smoke', async ({ page }) => {
    await openApp(page);
    await openSyncSettings(page);
    const card = page.getByTestId('sync-signed-out');
    await expect(card.getByRole('button', { name: /Google/ })).toBeVisible();
    await expect(card.getByRole('button', { name: /Apple/ })).toBeVisible();
    await expect(card.getByRole('button', { name: /邮箱/ })).toBeVisible();
  });

  test('AU-002 邮箱登录：输入非法邮箱格式提示校验错误', async ({ page }) => {
    await openApp(page);
    await openSyncSettings(page);
    // 用邮箱登录 goes straight to the address (email.rs); a bad one is said under the field, nothing sent
    await page.getByTestId('sync-sign-in-email').click();
    const input = page.getByTestId('email-address');
    await expect(input).toBeVisible({ timeout: 15_000 });
    await input.fill('not-an-email');
    await page.getByTestId('email-send').click();
    await expect(page.getByTestId('email-error')).toContainText('这不像是一个邮箱地址');
  });

  test('AU-003 邮箱 OTP 6 位验证码登录流程', async ({ page }) => {
    test.setTimeout(60_000);
    await openApp(page);
    // the code is read where a local cloud leaves its mail (miniflare); staging sends real email
    const mail = devMailDir(page);
    test.skip(!mail, '只在本地 cloud 上能读到验证码邮件');
    const email = freshEmail('au3');
    await openSyncSettings(page);
    await page.getByTestId('sync-sign-in-email').click();
    await page.getByTestId('email-address').fill(email);
    const field = page.getByTestId('email-code');
    const code = await mailTurn(async () => {
      const sent = Date.now();
      await page.getByTestId('email-send').click();
      const limited = page.getByText('发送得太频繁了');
      await expect(field.or(limited)).toBeVisible({ timeout: 15_000 });
      // cloud/api email.ts: 每个 IP 每小时 10 封（本地所有测试同一个 IP）
      test.skip(await limited.isVisible(), '本地云每个 IP 每小时只发 10 封验证码，这一小时已经发满');
      return devMailCode(mail!, sent);
    });
    // a wrong code is said, the form stays (cloud-sync.md §4.6)
    await field.fill('000000');
    await page.getByTestId('email-verify').click();
    await expect(page.getByTestId('email-code-error')).toBeVisible({ timeout: 15_000 });
    await field.fill(code);
    await page.getByTestId('email-verify').click();
    await page.waitForURL((u) => u.pathname === '/', { timeout: 30_000 });
    await signedIn(page);
    await openSyncSettings(page);
    await expect(page.getByTestId('sync-account')).toContainText(email, { timeout: 30_000 });
  });

  /** 用 Google / Apple 登录 sends the browser to the provider's page with what the cloud's callback
   *  checks (cloud/web `googleStart` / `appleStart`); the provider's own page is not ours to drive. */
  async function startsOAuth(page: Page, name: RegExp, provider: string, host: string, check: (q: URLSearchParams) => void) {
    await openApp(page);
    // the cloud's answer to /auth/<provider> is read, not followed (a redirect isn't routed on)
    let to: URL | null = null;
    await page.route(`**/auth/${provider}?*`, async (r) => {
      const res = await r.fetch({ maxRedirects: 0 });
      to = new URL(res.headers()['location'] ?? '/', r.request().url());
      await r.fulfill({ status: 200, contentType: 'text/html', body: '<p>provider</p>' });
    });
    await openSyncSettings(page);
    await page.getByTestId('sync-signed-out').getByRole('button', { name }).click();
    await expect.poll(() => to !== null, { timeout: 20_000 }).toBe(true);
    const at = to as unknown as URL;
    test.skip(at.searchParams.get('error') === 'not_configured', '这个 cloud 没配这家登录');
    expect(at.host).toBe(host);
    const q = at.searchParams;
    expect(q.get('state')).toBeTruthy();
    check(q);
  }

  test('AU-004 Google OAuth 登录流程', async ({ page }) => {
    await startsOAuth(page, /Google/, 'google', 'accounts.google.com', (q) => {
      expect(q.get('client_id')).toBeTruthy();
      expect(q.get('redirect_uri')).toMatch(/\/auth\/google\/callback$/);
      expect(q.get('code_challenge_method')).toBe('S256');
      expect(q.get('scope')).toContain('email');
    });
  });

  test('AU-005 Apple Sign-In 登录流程', async ({ page }) => {
    await startsOAuth(page, /Apple/, 'apple', 'appleid.apple.com', (q) => {
      expect(q.get('client_id')).toBeTruthy();
      expect(q.get('redirect_uri')).toMatch(/\/auth\/apple\/callback$/);
      expect(q.get('scope') ?? '').toContain('email');
    });
  });

  test('AU-006 退出登录清理云会话并提示未同步的本地改动', async ({ page }) => {
    test.setTimeout(90_000);
    await openApp(page);
    needsSignIn(page);
    await signIn(page, freshEmail('au6'));
    await newCloudFolder(page, '退出测试夹');
    // web.rs sign_out: this browser's copies go and the session ends, without a question (what hadn't
    // reached the cloud is asked about when the session ends elsewhere: AU-008's 登录已失效)
    await page.getByTestId('sync-sign-out').click();
    await afterSignOut(page);
    await expect(page.getByTestId('tree')).not.toContainText('退出测试夹');
    await openSyncSettings(page);
    await expect(page.getByTestId('sync-signed-out')).toBeVisible();
  });

  test('AU-007 设置 › 同步 ›「登录方式」绑定额外登录方式与注销账号入口', async ({ page }) => {
    test.setTimeout(90_000);
    await openApp(page);
    needsSignIn(page);
    await signIn(page, freshEmail('au7'));
    await openSyncSettings(page);
    await page.getByTestId('sync-go-signins').click();
    await expect(page.getByTestId('sync-sign-ins')).toBeVisible();
    await expect(page.getByTestId('sign-in-method-google')).toBeVisible();
    await expect(page.getByTestId('sign-in-add-email')).toBeVisible();
    await page.getByTestId('sync-delete-account').click();
    await expect(page.getByTestId('sync-ask')).toContainText('注销账号');
    await page.keyboard.press('Escape');
  });

  test('AU-008 会话过期后自动停止同步并提示重新登录', async ({ page, browser }) => {
    test.setTimeout(120_000);
    await openApp(page);
    needsSignIn(page);
    const email = freshEmail('au8');
    await signIn(page, email);
    // another device signs every device out: this browser's session ends, its next call is refused
    const b = await secondDevice(browser, page, email);
    await openSyncSettings(b);
    await b.getByTestId('sync-go-devices').click();
    await b.getByTestId('sync-sign-out-everywhere').click();
    // the service has ended the sessions before B goes (closed at once, its request may never have left)
    const ended = b.waitForResponse((r) => r.request().method() === 'DELETE' && new URL(r.url()).pathname === '/v1/sessions', { timeout: 20_000 });
    await confirmAsk(b);
    expect((await ended).ok()).toBe(true);
    await b.context().close();
    // A's next call is refused: its copies go and the page says it was signed out elsewhere (web.rs `sign_out_now`)
    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(page.getByText('这个浏览器已在别处退出登录')).toBeVisible({ timeout: 40_000 });
    await openSyncSettings(page);
    await expect(page.getByTestId('sync-signed-out')).toBeVisible();
  });
});
