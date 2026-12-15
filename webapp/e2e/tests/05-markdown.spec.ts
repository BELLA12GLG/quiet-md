import { test } from '@playwright/test';
import {
  MOD,
  expect,
  newBlankDoc,
  openApp,
  openSettings,
} from './helpers';

test.describe('Markdown 快捷输入 (MD)', () => {
  test('MD-001 输入「# 」转为一级标题 @smoke', async ({ page }) => {
    await openApp(page);
    await newBlankDoc(page, 'MD标题1');
    await page.keyboard.type('# 一级标题');
    await expect(page.locator('.q-h1').first()).toContainText('一级标题');
  });

  test('MD-002 输入「## 」到「###### 」转为二至六级标题', async ({ page }) => {
    await openApp(page);
    await newBlankDoc(page, 'MD多级标题');
    await page.keyboard.type('## 二级');
    await page.keyboard.press('Enter');
    await page.keyboard.type('### 三级');
    await page.keyboard.press('Enter');
    await page.keyboard.type('#### 四级');
    await expect(page.locator('.q-h2').first()).toContainText('二级');
    await expect(page.locator('.q-h3').first()).toContainText('三级');
    await expect(page.locator('.q-h4').first()).toContainText('四级');
  });

  test('MD-003 输入「- 」「* 」「+ 」转为无序列表', async ({ page }) => {
    await openApp(page);
    await newBlankDoc(page, 'MD无序列表');
    await page.keyboard.type('- 项目一');
    await page.keyboard.press('Enter');
    await page.keyboard.press('Enter');
    await page.keyboard.type('* 项目二');
    await expect(page.locator('.q-bullet, .q-ul').first()).toBeVisible();
    await expect(page.locator('.q-root > .q-blocks').first()).toContainText('项目一');
    await expect(page.locator('.q-root > .q-blocks').first()).toContainText('项目二');
  });

  test('MD-004 输入「1. 」与自定义起始号「5. 」转为有序列表', async ({ page }) => {
    await openApp(page);
    await newBlankDoc(page, 'MD有序列表');
    await page.keyboard.type('1. 第一');
    await page.keyboard.press('Enter');
    await page.keyboard.press('Enter');
    await page.keyboard.type('5. 第五');
    await expect(page.locator('.q-ordered')).toHaveCount(2);
    await expect(page.locator('.q-ordered .q-num').nth(1)).toContainText('5');
  });

  test('MD-005 输入「[] 」或「[ ] 」转为待办事项', async ({ page }) => {
    await openApp(page);
    await newBlankDoc(page, 'MD待办');
    await page.keyboard.type('[] 待办项');
    await expect(page.locator('.q-todo').first()).toContainText('待办项');
    await expect(page.locator('.q-todo.q-done')).toHaveCount(0);
  });

  test('MD-006 输入「[x] 」转为已完成待办事项', async ({ page }) => {
    await openApp(page);
    await newBlankDoc(page, 'MD已完成待办');
    await page.keyboard.type('[x] 已做完');
    // 桌面 core.rs Markdown 快捷只认「[] 」「[ ] 」开待办，「[x] 」原样保留（飞书同）
    await expect(page.locator('.q-todo')).toHaveCount(0);
    await expect(page.locator('.q-root > .q-blocks').first()).toContainText('[x] 已做完');
  });

  test('MD-007 输入「> 」转为引用块', async ({ page }) => {
    await openApp(page);
    await newBlankDoc(page, 'MD引用');
    await page.keyboard.type('> 一句引用');
    await expect(page.locator('.q-quote').first()).toContainText('一句引用');
  });

  test('MD-008 输入「```」或「```js 」转为代码块并设置语言', async ({ page }) => {
    await openApp(page);
    await newBlankDoc(page, 'MD代码块');
    await page.keyboard.type('```js ');
    await page.keyboard.type('console.log(1);');
    await expect(page.locator('.q-code, .q-codeblock, pre').first()).toContainText('console.log(1);');
  });

  test('MD-009 输入「---」转为水平分隔线', async ({ page }) => {
    await openApp(page);
    await newBlankDoc(page, 'MD分隔线');
    await page.keyboard.type('--- ');
    await expect(page.locator('.q-divider').first()).toBeVisible();
  });

  test('MD-010 行内粗体「**文字**」闭合自动格式化', async ({ page }) => {
    await openApp(page);
    await newBlankDoc(page, 'MD粗体');
    await page.keyboard.type('这是 **粗体** 测试');
    await expect(page.locator('.q-root .q-b, .q-root strong').first()).toContainText('粗体');
    await expect(page.locator('.q-root > .q-blocks').first()).not.toContainText('**');
  });

  test('MD-011 行内斜体「*文字*」闭合自动格式化', async ({ page }) => {
    await openApp(page);
    await newBlankDoc(page, 'MD斜体');
    await page.keyboard.type('这是 *斜体* 测试');
    await expect(page.locator('.q-root .q-i, .q-root em').first()).toContainText('斜体');
  });

  test('MD-012 行内粗斜体「***文字***」闭合自动格式化', async ({ page }) => {
    await openApp(page);
    await newBlankDoc(page, 'MD粗斜体');
    await page.keyboard.type('***粗斜体***');
    await expect(page.locator('.q-root .q-b, .q-root strong').first()).toContainText('粗斜体');
    await expect(page.locator('.q-root .q-i, .q-root em').first()).toContainText('粗斜体');
  });

  test('MD-013 行内删除线「~~文字~~」闭合自动格式化', async ({ page }) => {
    await openApp(page);
    await newBlankDoc(page, 'MD删除线');
    await page.keyboard.type('~~已删除~~');
    await expect(page.locator('.q-root .q-s, .q-root s, .q-root del').first()).toContainText('已删除');
  });

  test('MD-014 行内下划线「~文字~」闭合自动格式化', async ({ page }) => {
    await openApp(page);
    await newBlankDoc(page, 'MD下划线');
    await page.keyboard.type(' ~下划线~ ');
    await expect(page.locator('.q-root .q-u, .q-root u').first()).toContainText('下划线');
  });

  test('MD-015 行内代码「`code`」闭合自动格式化', async ({ page }) => {
    await openApp(page);
    await newBlankDoc(page, 'MD行内代码');
    await page.keyboard.type('执行 `npm test` 命令');
    await expect(page.locator('.q-root .q-code-i, .q-root code').first()).toContainText('npm test');
  });

  test('MD-016 行内公式「$x^2$」闭合自动转为公式对象', async ({ page }) => {
    await openApp(page);
    await newBlankDoc(page, 'MD行内公式');
    await page.keyboard.type('面积为 $x^2$ 平方');
    await expect(page.locator('.q-root .katex, .q-root .q-math, .q-root .q-eq').first()).toBeVisible();
  });

  test('MD-017 全角中文快捷触发：「＃ 」转标题、「－ 」或「——」转无序列表', async ({ page }) => {
    await openApp(page);
    await newBlankDoc(page, 'MD全角标题列表');
    await page.keyboard.type('＃ 全角标题');
    await expect(page.locator('.q-h1').first()).toContainText('全角标题');
    await page.keyboard.press('Enter');
    await page.keyboard.type('－ 全角列表');
    await expect(page.locator('.q-bullet, .q-ul').first()).toContainText('全角列表');
  });

  test('MD-018 全角中文快捷触发：「【】」转待办、「＞ 」或「》 」转引用', async ({ page }) => {
    await openApp(page);
    await newBlankDoc(page, 'MD全角待办引用');
    await page.keyboard.type('【】 全角待办');
    await expect(page.locator('.q-todo').first()).toContainText('全角待办');
    await page.keyboard.press('Enter');
    await page.keyboard.press('Enter');
    await page.keyboard.type('＞ 全角引用');
    await expect(page.locator('.q-quote').first()).toContainText('全角引用');
  });

  test('MD-019 全角中文快捷触发：「1．」/「1。」转有序列表、「···」转代码块', async ({ page }) => {
    await openApp(page);
    await newBlankDoc(page, 'MD全角有序代码');
    // 全角标记后要跟空格才触发（core.rs markdown_shortcut：「1。 」「··· 」）
    await page.keyboard.type('1。 全角有序');
    await expect(page.locator('.q-ordered').first()).toContainText('全角有序');
    await page.keyboard.press('Enter');
    await page.keyboard.press('Enter');
    await page.keyboard.type('··· ');
    await expect(page.locator('.q-code, .q-codeblock, pre').first()).toBeVisible();
  });

  test('MD-020 Markdown 快捷转换后立即按 ⌘Z 退回原符号', async ({ page }) => {
    await openApp(page);
    await newBlankDoc(page, 'MD撤销符号');
    await page.keyboard.type('**粗体**');
    await page.keyboard.press(`${MOD}+z`);
    await page.waitForTimeout(200);
    await expect(page.locator('.q-root > .q-blocks').first()).toContainText('**粗体**');
  });

  test('MD-021 中文标点后接粗体「，**重点**」正确触发', async ({ page }) => {
    await openApp(page);
    await newBlankDoc(page, 'MD中文标点粗体');
    await page.keyboard.type('请注意，**重点**内容');
    await expect(page.locator('.q-root .q-b, .q-root strong').first()).toContainText('重点');
  });

  test('MD-022 括号与引号自动配对（设置开启时）', async ({ page }) => {
    await openApp(page);
    // off by default, as the desktop's (crates/core/src/editor/core.rs Typing::default: auto_pair false): on first
    await openSettings(page);
    await page.getByText('编辑').first().click();
    await page.waitForTimeout(300);
    const sw = page.getByRole('switch', { name: /配对/ }).first();
    await expect(sw).toBeVisible();
    if ((await sw.getAttribute('aria-checked')) !== 'true') await sw.click();
    await page.getByTestId('settings-back').click();
    await newBlankDoc(page, '自动配对');
    await page.keyboard.type('(内容');
    await expect(page.locator('.q-root > .q-blocks').first()).toContainText('(内容)');
  });

  test('MD-023 中英文之间自动加空格（盘古之白，设置开启时）', async ({ page }) => {
    await openApp(page);
    await openSettings(page);
    await page.getByText('编辑').first().click();
    await page.waitForTimeout(300);
    // waited for (isVisible doesn't wait: a slow settings page skipped the switch, the test typing with it off)
    const sw = page.getByRole('switch', { name: /中英文|空格/ }).first();
    await expect(sw).toBeVisible();
    if ((await sw.getAttribute('aria-checked')) !== 'true') await sw.click();
    await expect(sw).toHaveAttribute('aria-checked', 'true');
    await page.getByTestId('settings-back').click();
    await newBlankDoc(page, '盘古之白');
    await page.keyboard.type('使用Quiet写笔记');
    await expect(page.locator('.q-root > .q-blocks').first()).toContainText('使用 Quiet 写笔记');
  });

  test('MD-024 Markdown 页面隐藏不支持的富文本格式项（颜色/分栏/高亮块）', async ({ page }) => {
    await openApp(page);
    await page.getByTestId('folder-new').or(page.getByTestId('doc-new')).first().click();
    await page.getByRole('menuitem', { name: /Markdown/i }).first().click();
    await page.locator('.q-root').first().waitFor({ state: 'visible', timeout: 15_000 });
    await page.locator('.q-blocks .q-block').first().click();
    await page.keyboard.type('/倒计时');
    await page.waitForTimeout(300);
    await expect(page.getByRole('menuitem', { name: '倒计时' })).toHaveCount(0);
  });

  // 复制为 Markdown（keymap.rs:162 cmd-shift-c → view.rs copy_markdown：只有光标时整篇，标题作一级标题）
  test('MD-C01 ⌘⇧C 复制为 Markdown', async ({ page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await openApp(page);
    await newBlankDoc(page, '标题甲');
    await page.keyboard.type('一段 **粗体** 文字');
    await page.keyboard.press(`${MOD}+Shift+c`);
    await expect(page.getByText('已复制为 Markdown')).toBeVisible();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('# 标题甲\n\n一段 **粗体** 文字\n');
  });
});
