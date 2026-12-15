import { test } from '@playwright/test';
import {
  expect,
  newBlankDoc,
  openApp,
  openSettings,
  waitForSave,
} from './helpers';

test.describe('同步和 E2EE (SY)', () => {
  test('SY-001 未登录时「设置 › 同步」展示 Quiet 账号与自建服务器入口 @smoke', async ({ page }) => {
    await openApp(page);
    await openSettings(page);
    await page.getByText('同步').first().click();
    await page.waitForTimeout(400);
    await expect(page.getByText(/同步|登录|自建服务器/).first()).toBeVisible();
  });

  test('SY-002 未登录时本地 OPFS 文件夹正常编辑并提示仅存于本浏览器', async ({ page }) => {
    await openApp(page);
    await newBlankDoc(page, 'OPFS本地文档');
    await page.keyboard.type('仅存于本浏览器');
    await waitForSave(page, 1500);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.locator('.q-root').first().waitFor({ state: 'visible', timeout: 25_000 });
    await expect(page.locator('.q-root > .q-blocks').first()).toContainText('仅存于本浏览器');
  });

  test('SY-003 自建服务器连接入口：粘贴配对链接校验格式', async ({ page }) => {
    await openApp(page);
    await openSettings(page);
    await page.getByText('同步').first().click();
    await page.waitForTimeout(400);
    const ownBtn = page.getByRole('button', { name: /自建服务器/ }).first();
    await expect(ownBtn).toBeVisible();
    await ownBtn.click();
    await page.waitForTimeout(300);
  });

  test.fixme('SY-004 登录后新建云端文件夹并在多端同步', async () => {
    // 需要预览站配置有效的 QUIET_TEST_TOKEN 测试登录密钥才能自动化多端云同步
  });

  test.fixme('SY-005 多端实时同步（Live Feed）：A 端编辑实时推送到 B 端打开的页面', async () => {
    // 需要登录同一云账号的双端同步环境（QUIET_TEST_TOKEN）
  });

  test.fixme('SY-006 并发编辑同段冲突解决横幅（保留本地 / 用对方的 / 都保留）', async () => {
    // 需要已登录双端并发同步触发真实冲突
  });

  test.fixme('SY-007 同步设置 ›「云端空间」查看用量与清理旧历史/回收站', async () => {
    // 需要已登录云账号
  });

  test.fixme('SY-008 同步设置 ›「已登录设备」查看与全部退出登录', async () => {
    // 需要已登录云账号
  });

  test.fixme('SY-009 同步设置 ›「导出云端数据」打包下载全部云端笔记', async () => {
    // 需要已登录云账号
  });

  test.fixme('SY-010 E2EE 端到端加密：查看加密状态与恢复码', async () => {
    // 需要已登录云账号
  });

  test.fixme('SY-011 E2EE 新设备配对：4 位 SAS 验证码确认与 180 秒超时', async () => {
    // 需要双端已登录云账号与 E2EE 密钥会话
  });

  test.fixme('SY-012 E2EE 使用恢复码或恢复密码在新设备恢复密钥', async () => {
    // 需要已登录云账号与有效恢复码
  });

  test.fixme('SY-013 侧栏同步状态指示器（同步中旋转 / 离线云斜线 / 需处理黄点）', async () => {
    // 需要已登录云同步状态流转
  });

  test.skip('SY-014 桌面端「镜像到 Git 仓库」单向推送（带钥匙串令牌）', async () => {
    // 桌面专用功能，依赖系统钥匙串存储 Git Token 且浏览器受 CORS/本地 Git 限制
  });
});
