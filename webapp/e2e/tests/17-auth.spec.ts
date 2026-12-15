import { test } from '@playwright/test';
import {
  expect,
  openApp,
  openSettings,
} from './helpers';

test.describe('登录 (AU)', () => {
  test('AU-001 未登录状态打开登录入口展示 Google / Apple / 邮箱登录方式 @smoke', async ({ page }) => {
    await openApp(page);
    await openSettings(page);
    await page.getByText('同步').first().click();
    await page.waitForTimeout(400);
    const loginBtn = page.getByRole('button', { name: /登录|Google|邮箱/ }).first();
    await expect(loginBtn).toBeVisible();
  });

  test('AU-002 邮箱登录：输入非法邮箱格式提示校验错误', async ({ page }) => {
    await openApp(page);
    await openSettings(page);
    await page.getByText('同步').first().click();
    await page.waitForTimeout(400);
    const emailBtn = page.getByRole('button', { name: /邮箱/ }).first();
    await expect(emailBtn).toBeVisible();
    await emailBtn.click();
    await page.waitForTimeout(300);
    const input = page.locator('input[type="email"], input[placeholder*="邮箱"]').first();
    await expect(input).toBeVisible();
    await input.fill('not-an-email');
    await page.getByRole('button', { name: /继续|发送|下一步/ }).first().click();
    await page.waitForTimeout(300);
    await expect(page.getByText(/格式|有效|邮箱/).first()).toBeVisible();
  });

  test.fixme('AU-003 邮箱 OTP 6 位验证码登录流程', async () => {
    // 需要真实收信邮箱获取动态 6 位 OTP 验证码
  });

  test.fixme('AU-004 Google OAuth 登录流程', async () => {
    // 需要真实 Google 账号与 OAuth 交互，无法在无凭证 CI/headless 中自动完成
  });

  test.fixme('AU-005 Apple Sign-In 登录流程', async () => {
    // 需要真实 Apple ID 与 OAuth 交互
  });

  test.fixme('AU-006 退出登录清理云会话并提示未同步的本地改动', async () => {
    // 需要已登录账号状态
  });

  test.fixme('AU-007 设置 › 同步 ›「登录方式」绑定额外登录方式与注销账号入口', async () => {
    // 需要已登录账号状态
  });

  test.fixme('AU-008 会话过期后自动停止同步并提示重新登录', async () => {
    // 需要模拟真实云端 token 过期响应
  });
});
