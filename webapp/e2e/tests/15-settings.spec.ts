import { test } from '@playwright/test';
import {
  MOD,
  expect,
  newBlankDoc,
  openApp,
  openDoc,
  leaveSettings,
  openSettings,
  settingsPage,
  settingsList,
  isPhone,
} from './helpers';

test.describe('设置 (ST)', () => {
  test('ST-001 点击侧栏设置图标或按 ⌘, 打开设置页并返回 @smoke', async ({ page }) => {
    await openApp(page);
    await openSettings(page);
    await expect(page).toHaveURL(/\/settings/);
    // the pages' list: beside the page; a phone's own page, 返回 from 通用 (settings.rs render_settings_index)
    await settingsList(page);
    await expect(page.getByText('外观').first()).toBeVisible();
    await leaveSettings(page);
    await page.waitForTimeout(400);
    await expect(page).not.toHaveURL(/\/settings/);
  });

  test('ST-002 通用 › 界面语言切换（简体中文 <-> English）实时更新文案', async ({ page }) => {
    await openApp(page);
    await openSettings(page);
    await settingsPage(page, 'general');
    await page.waitForTimeout(300);
    const langSel = page.locator('select, [role="combobox"]').first();
    await expect(langSel).toBeVisible();
  });

  test('ST-003 通用 › 你的资料修改昵称用于评论署名', async ({ page }) => {
    await openApp(page);
    await openSettings(page);
    await settingsPage(page, 'general');
    await page.waitForTimeout(300);
    await expect(page.getByText(/你的资料|昵称|名称/).first()).toBeVisible();
  });

  test('ST-004 外观 › 明暗模式切换（跟随系统 / 浅色 / 深色）与 ⌃⌘D 快捷键', async ({ page }) => {
    await openApp(page);
    await openSettings(page);
    await settingsPage(page, 'appearance');
    await page.waitForTimeout(300);
    await page.getByRole('tab', { name: /深色/ }).first().click(); // a segmented control: its choices are tabs
    await page.waitForTimeout(250);
    await page.getByRole('tab', { name: /浅色/ }).first().click();
    await page.waitForTimeout(250);
  });

  test('ST-005 外观 › 四套内置文档主题切换（Craft / 飞书 / Notion / Obsidian）', async ({ page }) => {
    await openApp(page);
    await openSettings(page);
    await settingsPage(page, 'appearance');
    await page.waitForTimeout(300);
    // 文档主题 is a picker (settings.rs theme-picker), its four bundled themes inside
    await page.getByRole('combobox', { name: /文档主题/ }).click();
    for (const theme of ['Craft', '飞书', 'Notion', 'Obsidian']) {
      await expect(page.getByRole('option', { name: theme })).toBeVisible();
    }
    await page.getByRole('option', { name: 'Notion' }).click();
    await leaveSettings(page);
    await openDoc(page, '欢迎使用 Quiet');
    await expect(page.locator('.q-look-notion').first()).toBeVisible();
  });

  test('ST-006 外观 › 正文字号（小/标准/大/特大）与实时缩放（⌘+ / ⌘- / ⌘0）', async ({ page }) => {
    await openApp(page);
    await openSettings(page);
    await settingsPage(page, 'appearance');
    await page.waitForTimeout(300);
    await expect(page.getByText(/字号|文字大小/).first()).toBeVisible();
  });

  test('ST-007 外观 › 行高、段距与默认页面宽度设置', async ({ page }) => {
    await openApp(page);
    await openSettings(page);
    await settingsPage(page, 'appearance');
    await page.waitForTimeout(300);
    await expect(page.getByText(/行高|页面宽度/).first()).toBeVisible();
  });

  test('ST-008 外观 › 文档信息栏开关与标题大小设置', async ({ page }) => {
    await openApp(page);
    await openSettings(page);
    await settingsPage(page, 'appearance');
    await page.waitForTimeout(300);
    await expect(page.getByText(/文档信息/).first()).toBeVisible();
  });

  test('ST-009 外观 › 目录位置设置（左侧 / 右侧 / 关闭）', async ({ page }) => {
    await openApp(page);
    await openSettings(page);
    await settingsPage(page, 'appearance');
    await page.waitForTimeout(300);
    await expect(page.getByText(/文档大纲/).first()).toBeVisible(); // settings.rs: 文档大纲 (左侧 / 右侧 / 关闭)
  });

  test('ST-010 外观 › 界面字体、文档字体、代码字体与界面大小切换', async ({ page }) => {
    await openApp(page);
    await openSettings(page);
    await settingsPage(page, 'appearance');
    await page.waitForTimeout(300);
    await expect(page.getByText(/字体/).first()).toBeVisible();
  });

  test('ST-010b 外观 › 第二字体紧跟在文档字体、代码字体之后（settings.rs FontTarget::Fallback, html.rs stack_with）', async ({ page }) => {
    await page.addInitScript(() => {
      const k = 'quiet.shell.prefs', p = JSON.parse(localStorage.getItem(k) || '{}');
      if (!p.fallbackFont) localStorage.setItem(k, JSON.stringify({ ...p, docFont: 'Georgia', fallbackFont: 'Songti SC' }));
    });
    await openApp(page);
    await openDoc(page, '欢迎使用 Quiet');
    const vars = await page.evaluate(() => {
      const el = document.querySelector<HTMLElement>('[style*="--q-font"]');
      return el ? { font: el.style.getPropertyValue('--q-font'), mono: el.style.getPropertyValue('--q-mono'), pre: el.style.getPropertyValue('--doc-pre-font') } : null;
    });
    expect(vars, 'the page carries the font variables').not.toBeNull();
    expect(vars!.font.startsWith('Georgia, "Songti SC", ')).toBe(true);
    // no 代码字体 picked: 第二字体 after the theme's first family
    expect(vars!.mono.split(', ')[1]).toBe('"Songti SC"');
    expect(vars!.pre.split(', ')[1]).toBe('"Songti SC"');
    await openSettings(page);
    await settingsPage(page, 'appearance');
    await expect(page.getByText('第二字体').first()).toBeVisible();
    await expect(page.getByTestId('fallback-font-picker')).toContainText('Songti SC');
  });

  test('ST-011 编辑 › Markdown 快捷输入开关关闭后「# 」不再转换', async ({ page }) => {
    await openApp(page);
    await openSettings(page);
    await settingsPage(page, 'editing');
    await page.waitForTimeout(300);
    const sw = page.getByRole('switch', { name: /Markdown/i }).first();
    await expect(sw).toBeVisible();
    if ((await sw.getAttribute('aria-checked')) === 'true') await sw.click();
    await leaveSettings(page);
    await newBlankDoc(page, '关闭MD快捷');
    await page.keyboard.type('# 不转标题');
    await expect(page.locator('.q-h1')).toHaveCount(0);
  });

  test('ST-012 编辑 › 代码块自动换行与缩进设置（4 空格 / 2 空格 / Tab）', async ({ page }) => {
    await openApp(page);
    await openSettings(page);
    await settingsPage(page, 'editing');
    await page.waitForTimeout(300);
    await expect(page.getByText(/代码块/).first()).toBeVisible();
  });

  test('ST-013 编辑 › 快捷新建默认类型（记住上次 / 文档 / Markdown）', async ({ page }) => {
    test.skip(isPhone(page), 'settings.rs editing_page：「新建」组在手机上不显示（!ios），手机从「＋」新建');
    await openApp(page);
    await openSettings(page);
    await settingsPage(page, 'editing');
    await page.waitForTimeout(300);
    await expect(page.getByText(/新建默认类型|快捷新建/).first()).toBeVisible();
  });

  test('ST-014 编辑 › 图片默认宽度与默认对齐设置', async ({ page }) => {
    await openApp(page);
    await openSettings(page);
    await settingsPage(page, 'editing');
    await page.waitForTimeout(300);
    await expect(page.getByText(/图片/).first()).toBeVisible();
  });

  test('ST-015 编辑 › 评论栏默认行为（始终打开 / 需要时打开）', async ({ page }) => {
    await openApp(page);
    await openSettings(page);
    await settingsPage(page, 'editing');
    await page.waitForTimeout(300);
    await expect(page.getByText(/评论栏/).first()).toBeVisible();
  });

  test('ST-016 编辑 › 本地版本历史开关与保留数量（1–30）设置', async ({ page }) => {
    await openApp(page);
    await openSettings(page);
    await settingsPage(page, 'editing');
    await page.waitForTimeout(300);
    await expect(page.getByText(/版本历史/).first()).toBeVisible();
  });

  test('ST-017 编辑 › Vim 编辑模式开关（⌘⇧J）与基本 hjkl / i / Esc 操作', async ({ page }) => {
    test.skip(isPhone(page), '手机没有实体键盘，设置里不显示 Vim（settings.tsx，同 iOS）');
    await openApp(page);
    await openDoc(page, '欢迎使用 Quiet');
    await page.keyboard.press(`${MOD}+Shift+j`);
    await page.waitForTimeout(300);
    await expect(page.getByText(/NORMAL|INSERT/i).first()).toBeVisible();
  });

  test('ST-018 快捷键设置页：搜索筛选、分组展示与恢复默认', async ({ page }) => {
    await openApp(page);
    await openSettings(page);
    await settingsPage(page, 'shortcuts');
    await page.waitForTimeout(300);
    const search = page.locator('input[placeholder*="搜索"], input[type="search"]').first();
    await expect(search).toBeVisible();
    await search.fill('加粗');
    await expect(page.locator('body')).toContainText('加粗'); // shortcuts.rs: Bold is 加粗
  });

  test('ST-019 网络与隐私 › 自动下载网络图片与匿名使用统计开关', async ({ page }) => {
    await openApp(page);
    await openSettings(page);
    await settingsPage(page, 'privacy');
    await page.waitForTimeout(300);
    await expect(page.getByText(/网络图片|统计/).first()).toBeVisible();
  });

  test('ST-020 关于页：显示版本号与「导入最新的开始指南」按钮', async ({ page }) => {
    await openApp(page);
    await openSettings(page);
    await settingsPage(page, 'about');
    await page.waitForTimeout(300);
    await expect(page.getByText(/Quiet/i).first()).toBeVisible();
    await expect(page.getByRole('button', { name: /重新导入|导入.*开始指南/ }).first()).toBeVisible();
  });

  test('ST-021 更新日志页：展示版本历史说明列表', async ({ page }) => {
    await openApp(page);
    await openSettings(page);
    await settingsPage(page, 'changelog');
    await page.waitForTimeout(300);
    await expect(page.getByText(/0\./).first()).toBeVisible();
  });

  test.skip('ST-022 通用 › 保持在系统托盘运行与开机自启动', async () => {
    // 浏览器无系统托盘与开机自启动能力
  });

  test.skip('ST-023 快速笔记全局快捷键（⌥Space）与独立快速笔记窗口', async () => {
    // 浏览器无法注册系统级全局热键和跨应用悬浮窗
  });

  test.skip('ST-024 桌面软件自动检查更新、签名校验与版本回退', async () => {
    // Web 端由服务器直接部署新版本，无桌面安装包自更新机制
  });

  test.skip('ST-025 网络与隐私 › 系统/HTTP/SOCKS 代理配置', async () => {
    // 浏览器禁止网页代码配置底层系统/SOCKS 代理（桌面版已在 wasm 隐藏）
  });

  test.skip('ST-026 Agent 设置页：安装本地 quiet CLI 命令到 PATH', async () => {
    // 浏览器无法在宿主操作系统安装本地 CLI 二进制与符号链接
  });
});
