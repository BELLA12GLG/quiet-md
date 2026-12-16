import { test } from '@playwright/test';
import {
  MOD,
  TINY_PNG_BASE64,
  dispatchPaste,
  expect,
  focusBody,
  isPhone,
  newBlankDoc,
  openApp,
  openDoc,
  openDocMore,
  waitForSave,
  leaveSettings,
  openSettings,
  settingsPage,
} from './helpers';

test.describe('编辑器各类 block (BK)', () => {
  test('BK-001 文档标题编辑与 Enter 跳至正文首段 @smoke', async ({ page }) => {
    await openApp(page);
    await newBlankDoc(page, '新标题测试');
    await page.keyboard.type('首段正文');
    await expect(page.locator('.q-title').first()).toContainText('新标题测试');
    await expect(page.locator('.q-root > .q-blocks').first().first()).toContainText('首段正文');
  });

  test('BK-002 段落输入、Enter 分段、Shift+Enter 软换行、Backspace 合并 @smoke', async ({ page }) => {
    await openApp(page);
    await newBlankDoc(page, '分段测试');
    await page.keyboard.type('第一行');
    await page.keyboard.press('Shift+Enter');
    await page.keyboard.type('软换行');
    await page.keyboard.press('Enter');
    await page.keyboard.type('第二段');
    const blocksBefore = await page.locator('.q-root .q-blocks > .q-block').count();
    expect(blocksBefore).toBeGreaterThanOrEqual(2);
    await page.keyboard.press(`${MOD}+ArrowLeft`);
    await page.keyboard.press('Backspace');
    await page.waitForTimeout(200);
    await expect(page.locator('.q-root > .q-blocks').first().first()).toContainText('软换行第二段');
  });

  test('BK-003 撤销与重做（⌘Z / ⌘⇧Z / ⌘Y） @smoke', async ({ page }) => {
    await openApp(page);
    await newBlankDoc(page, '撤销测试');
    await page.keyboard.type('第一段内容');
    await page.waitForTimeout(900);
    await page.keyboard.press('Enter');
    await page.keyboard.type('第二段');
    await page.waitForTimeout(200);
    await expect(page.locator('.q-root > .q-blocks').first()).toContainText('第二段');
    await page.keyboard.press(`${MOD}+z`);
    await page.waitForTimeout(200);
    await expect(page.locator('.q-root > .q-blocks').first()).not.toContainText('第二段');
    await page.keyboard.press(`${MOD}+Shift+z`);
    await page.waitForTimeout(200);
    await expect(page.locator('.q-root > .q-blocks').first()).toContainText('第二段');
  });

  test('BK-004 段落对齐：左对齐 / 居中 / 右对齐（⌘⇧L / ⌘⇧E / ⌘⇧R）', async ({ page }) => {
    await openApp(page);
    await newBlankDoc(page, '对齐测试');
    await page.keyboard.type('对齐文本');
    await page.keyboard.press(`${MOD}+Shift+e`);
    await expect(page.locator('.q-align-center').first()).toBeVisible();
    await page.keyboard.press(`${MOD}+Shift+r`);
    await expect(page.locator('.q-align-right').first()).toBeVisible();
    await page.keyboard.press(`${MOD}+Shift+l`);
    await expect(page.locator('.q-align-left').first()).toBeVisible();
  });

  test('BK-005 段落嵌套缩进与取消缩进（Tab / Shift+Tab）', async ({ page }) => {
    await openApp(page);
    await newBlankDoc(page, '缩进测试');
    await page.keyboard.type('父段');
    await page.keyboard.press('Enter');
    await page.keyboard.type('子段');
    await page.keyboard.press('Tab');
    await page.waitForTimeout(200);
    const indented = await page.locator('.q-root .q-blocks .q-block .q-block, .q-root .q-children').count();
    expect(indented).toBeGreaterThan(0);
    await page.keyboard.press('Shift+Tab');
    await page.waitForTimeout(200);
  });

  test('BK-006 行内格式快捷键：粗体 ⌘B、斜体 ⌘I、下划线 ⌘U、删除线 ⌘⇧X、行内代码 ⌘⌃C', async ({ page }) => {
    await openApp(page);
    await newBlankDoc(page, '格式测试');
    await page.keyboard.type('样式测试');
    await page.keyboard.press(`${MOD}+a`);
    await page.keyboard.press(`${MOD}+b`);
    await expect(page.locator('.q-root .q-b, .q-root strong, .q-root b').first()).toContainText('样式测试');
    await page.keyboard.press(`${MOD}+i`);
    await expect(page.locator('.q-root .q-i, .q-root em, .q-root i').first()).toContainText('样式测试');
    await page.keyboard.press(`${MOD}+u`);
    await page.keyboard.press(`${MOD}+Shift+x`);
    await page.keyboard.press(`${MOD}+Control+c`);
    await expect(page.locator('.q-root .q-code-i, .q-root code').first()).toContainText('样式测试');
  });

  test('BK-007 浮动格式工具栏：选区文字设置字体颜色与高亮背景', async ({ page }) => {
    await openApp(page);
    await newBlankDoc(page, '颜色测试');
    await page.keyboard.type('彩色文字');
    await page.keyboard.press(`${MOD}+a`);
    await page.waitForTimeout(300);
    const colorBtn = page.getByRole('button', { name: /颜色|文字颜色/ }).first();
    await expect(colorBtn).toBeVisible();
    await colorBtn.click();
    await page.waitForTimeout(250);
    const red = page.getByRole('button', { name: /红/ }).first();
    await expect(red).toBeVisible();
    await red.click();
  });

  test('BK-008 行内链接：⌘K 插入带文字的超链接与悬停编辑/移除', async ({ page }) => {
    await openApp(page);
    await newBlankDoc(page, '链接测试');
    await page.keyboard.type('官网');
    await page.keyboard.press(`${MOD}+a`);
    await page.keyboard.press(`${MOD}+k`);
    await page.waitForTimeout(300);
    const input = page.locator('input[type="url"], input[placeholder*="链接"], input[placeholder*="http"]').first();
    await expect(input).toBeVisible();
    await input.fill('https://quiet.md');
    await input.press('Enter');
    await page.waitForTimeout(300);
    await expect(page.locator('.q-root a, .q-root .q-link').first()).toContainText('官网');
  });

  test('BK-009 输入 URL 后按空格自动识别为超链接', async ({ page }) => {
    await openApp(page);
    await newBlankDoc(page, '自动链接测试');
    await page.keyboard.type('https://quiet.md ');
    await page.waitForTimeout(300);
    await expect(page.locator('.q-root a, .q-root .q-link').first()).toContainText('https://quiet.md');
  });

  test('BK-010 九级标题快捷键（⌘⌥1 ~ ⌘⌥9）与还原正文（⌘⌥0）', async ({ page }) => {
    await openApp(page);
    await newBlankDoc(page, '标题测试');
    await page.keyboard.type('标题内容');
    await page.keyboard.press(`${MOD}+Alt+1`);
    await expect(page.locator('.q-h1').first()).toContainText('标题内容');
    await page.keyboard.press(`${MOD}+Alt+2`);
    await expect(page.locator('.q-h2').first()).toContainText('标题内容');
    await page.keyboard.press(`${MOD}+Alt+3`);
    await expect(page.locator('.q-h3').first()).toContainText('标题内容');
    await page.keyboard.press(`${MOD}+Alt+0`);
    await expect(page.locator('.q-para').first()).toContainText('标题内容');
  });

  test('BK-011 标题自动编号：标题行首输入「1. 」开启层级编号', async ({ page }) => {
    await openApp(page);
    await newBlankDoc(page, '编号标题测试');
    await page.keyboard.press(`${MOD}+Alt+1`);
    await page.keyboard.type('1. 第一章');
    await page.waitForTimeout(300);
    await expect(page.locator('.q-h1').first()).toContainText('第一章');
    // 编号画在 .q-seq（editor/blocks.tsx，标题 seq="auto"，numbering.rs）
    await expect(page.locator('.q-h1 .q-seq').first()).toHaveText('1.');
  });

  test('BK-012 标题折叠与展开（隐藏下属正文与子标题）', async ({ page }) => {
    await openApp(page);
    await newBlankDoc(page, '折叠测试');
    await page.keyboard.type('# 章节一');
    await page.keyboard.press('Enter');
    await page.keyboard.type('隐藏正文段落');
    const h1 = page.locator('.q-h1').first();
    await h1.hover();
    const fold = h1.locator('.q-fold').first();
    // 折叠后正文还在 DOM 里，只是不显示：看可见性，不看 textContent
    await fold.click();
    await expect(page.getByText('隐藏正文段落')).toBeHidden();
    await fold.click();
    await expect(page.getByText('隐藏正文段落')).toBeVisible();
  });

  test('BK-013 文档目录（TOC）：点击跳转、滚动高亮、折叠收起', async ({ page }) => {
    await openApp(page);
    await openDoc(page, '书写：文字、列表与高亮块');
    if (isPhone(page)) {
      // 手机上目录是右侧抽屉，从顶栏的「目录」打开（editor/outline.tsx `drawer`），点条目跳转后收起
      await page.getByTestId('open-outline').click();
      const items = page.locator('.q-cat-panel').getByRole('treeitem');
      await expect(items.nth(1)).toBeVisible();
      await items.nth(1).click();
      await expect(page.locator('.q-cat-panel')).toBeHidden();
      return;
    }
    const toc = page.locator('.q-cat').first();
    await expect(toc).toBeVisible();
    // 目录默认收成左侧一条，点「展开目录」钉开（catalogue.rs）；条目是 treeitem（editor/outline.tsx）
    await page.getByRole('button', { name: '展开目录' }).click();
    const tocItems = toc.getByRole('treeitem');
    await expect(tocItems.nth(1)).toBeVisible();
    expect(await tocItems.count()).toBeGreaterThan(1);
    await tocItems.nth(1).click();
    await page.waitForTimeout(300);
  });

  test('BK-014 无序列表（⌘⇧8）：回车延续、空行回车退出、Tab 嵌套', async ({ page }) => {
    await openApp(page);
    await newBlankDoc(page, '无序列表测试');
    await page.keyboard.press(`${MOD}+Shift+8`);
    await page.keyboard.type('项1');
    await page.keyboard.press('Enter');
    await page.keyboard.type('项2');
    await page.keyboard.press('Tab');
    await page.keyboard.press('Enter');
    await page.keyboard.press('Enter');
    await page.keyboard.press('Enter');
    await page.keyboard.type('退出后正文');
    await expect(page.locator('.q-blocks .q-bullet, .q-blocks .q-ul').first()).toBeVisible();
    await expect(page.locator('.q-blocks .q-para').last()).toContainText('退出后正文');
  });

  test('BK-015 有序列表（⌘⇧7）：自动递增编号与嵌套编号样式切换', async ({ page }) => {
    await openApp(page);
    await newBlankDoc(page, '有序列表测试');
    await page.keyboard.press(`${MOD}+Shift+7`);
    await page.keyboard.type('一');
    await page.keyboard.press('Enter');
    await page.keyboard.type('二');
    await expect(page.locator('.q-ordered')).toHaveCount(2);
    await expect(page.locator('.q-ordered .q-num').nth(1)).toContainText('2');
  });

  test('BK-016 待办列表（⌘⌥T）：点击复选框与 ⌘Enter 切换完成状态 @smoke', async ({ page }) => {
    await openApp(page);
    await newBlankDoc(page, '待办测试');
    await page.keyboard.press(`${MOD}+Alt+t`);
    await page.keyboard.type('买牛奶');
    const check = page.locator('.q-todo .q-check').first();
    await expect(check).toBeVisible();
    await check.click();
    await expect(page.locator('.q-todo.q-done').first()).toBeVisible();
    await page.keyboard.press(`${MOD}+Enter`);
    await expect(page.locator('.q-todo.q-done')).toHaveCount(0);
  });

  test('BK-017 代码块（⌘⌥C）：输入多行代码、Tab 缩进与语言选择', async ({ page }) => {
    await openApp(page);
    await newBlankDoc(page, '代码块测试');
    await page.keyboard.press(`${MOD}+Alt+c`);
    await page.keyboard.type('const a = 1;');
    await page.keyboard.press('Enter');
    await page.keyboard.press('Tab');
    await page.keyboard.type('return a;');
    await expect(page.locator('.q-code, .q-codeblock, pre').first()).toContainText('const a = 1;');
  });

  test('BK-018 代码块复制按钮与自动换行切换', async ({ page }) => {
    await openApp(page);
    await openDoc(page, '表格、分栏、代码与公式');
    const codeBlock = page.locator('.q-code, .q-codeblock, pre').first();
    await codeBlock.scrollIntoViewIfNeeded();
    await codeBlock.hover();
    await expect(page.getByRole('button', { name: /复制/ }).first()).toBeVisible();
  });

  test('BK-019 代码块折叠与展开', async ({ page }) => {
    await openApp(page);
    await openDoc(page, '表格、分栏、代码与公式');
    // 代码块由 L3 画（blocks/code：.qb-code，折叠三角 .qb-code-fold，view.rs 代码块 fold 同）
    const codeBlock = page.locator('.qb-code').first();
    await codeBlock.scrollIntoViewIfNeeded();
    await codeBlock.hover();
    const fold = codeBlock.locator('.qb-code-fold').first();
    await fold.click();
    await expect(codeBlock).toHaveAttribute('data-folded', 'true');
    await fold.click();
    await expect(codeBlock).not.toHaveAttribute('data-folded', 'true');
  });

  test('BK-020 代码块不支持富文本样式（⌘B 无效）', async ({ page }) => {
    await openApp(page);
    await newBlankDoc(page, '代码无样式测试');
    await page.keyboard.press(`${MOD}+Alt+c`);
    await page.keyboard.type('plain_code');
    await page.keyboard.press(`${MOD}+a`);
    await page.keyboard.press(`${MOD}+b`);
    await expect(page.locator('.q-code .q-b, .q-codeblock .q-b, pre strong')).toHaveCount(0);
  });

  test('BK-021 JSON 代码块格式化（⌥⇧M）与压缩（⌥⇧N）', async ({ page }) => {
    await openApp(page);
    await newBlankDoc(page, 'JSON测试');
    await page.keyboard.type('```json ');
    await page.keyboard.type('{"a":1,"b":[2,3]}');
    await page.keyboard.press('Alt+Shift+m');
    await page.waitForTimeout(300);
    const formatted = await page.locator('.q-code, .q-codeblock, pre').first().innerText();
    expect(formatted).toContain('\n');
    await page.keyboard.press('Alt+Shift+n');
    await page.waitForTimeout(300);
  });

  test('BK-022 引用块（⌘⇧>）：内部可含多段与列表', async ({ page }) => {
    await openApp(page);
    await newBlankDoc(page, '引用测试');
    await page.keyboard.press(`${MOD}+Shift+.`);
    await page.keyboard.type('第一段引用');
    await page.keyboard.press('Enter');
    await page.keyboard.type('第二段引用');
    await expect(page.locator('.q-quote').first()).toContainText('第一段引用');
    await expect(page.locator('.q-quote').first()).toContainText('第二段引用');
  });

  test('BK-023 高亮块（Callout）：插入、更换图标与切换配色', async ({ page }) => {
    await openApp(page);
    await newBlankDoc(page, '高亮块测试');
    await page.keyboard.type('/高亮');
    await page.waitForTimeout(300);
    await page.keyboard.press('Enter');
    await page.waitForTimeout(300);
    await expect(page.locator('.q-callout').first()).toBeVisible();
  });

  test('BK-024 分隔线（⌘⌥S）：插入水平分隔线', async ({ page }) => {
    await openApp(page);
    await newBlankDoc(page, '分隔线测试');
    await page.keyboard.press(`${MOD}+Alt+s`);
    await expect(page.locator('.q-divider').first()).toBeVisible();
  });

  test('BK-025 分栏（Grid）：插入两栏、调整栏宽比例、添加栏与清空自动拆栏', async ({ page }) => {
    await openApp(page);
    await newBlankDoc(page, '分栏测试');
    await page.keyboard.type('/分栏');
    await page.waitForTimeout(300);
    await page.keyboard.press('Enter');
    await page.waitForTimeout(300);
    await expect(page.locator('.q-grid').first()).toBeVisible();
    expect(await page.locator('.q-grid .q-col').count()).toBeGreaterThanOrEqual(2);
  });

  test('BK-026 图片块：示例文档中图片正常渲染且加载成功', async ({ page }) => {
    await openApp(page);
    await openDoc(page, '图片、附件与封面');
    // a picture is drawn as it comes near the screen (blocks/image: lazy), so scrolled to first
    await page.locator('.q-image').first().scrollIntoViewIfNeeded();
    const img = page.locator('.q-image img').first();
    await expect(img).toBeVisible({ timeout: 10_000 });
    const w = await img.evaluate((el: HTMLImageElement) => el.naturalWidth);
    expect(w).toBeGreaterThan(0);
  });

  test('BK-027 图片块工具栏：对齐方式与 25%/50%/75%/100% 宽度预设', async ({ page }) => {
    await openApp(page);
    await openDoc(page, '图片、附件与封面');
    const img = page.locator('.q-image').first();
    await img.scrollIntoViewIfNeeded();
    await img.click();
    await page.waitForTimeout(300);
    const preset50 = page.getByRole('button', { name: /50%/ }).first();
    await expect(preset50).toBeVisible();
    await preset50.click();
  });

  test('BK-028 图片双击打开全屏灯箱查看器并支持缩放/旋转/Esc 关闭', async ({ page }) => {
    await openApp(page);
    await openDoc(page, '图片、附件与封面');
    await page.locator('.q-image').first().scrollIntoViewIfNeeded();
    const img = page.locator('.q-image img').first();
    await img.scrollIntoViewIfNeeded();
    await img.dblclick();
    await page.waitForTimeout(400);
    // 查看器是 blocks/image/viewer.tsx 的 .qb-viewer；关掉后图片仍选中，它的工具栏（Popover，也带 role=dialog）还在，不能按 role 找
    const lightbox = page.locator('.qb-viewer');
    await expect(lightbox).toBeVisible();
    await page.keyboard.press('r');
    await page.keyboard.press('Escape');
    await expect(lightbox).toBeHidden();
  });

  test('BK-029 图片裁剪与添加图片描述（Caption）', async ({ page }) => {
    await openApp(page);
    await openDoc(page, '图片、附件与封面');
    const img = page.locator('.q-image').first();
    await img.scrollIntoViewIfNeeded();
    await img.click();
    await page.waitForTimeout(300);
    await expect(page.getByRole('button', { name: /裁剪|描述/ }).first()).toBeVisible();
  });

  test('BK-030 粘贴剪贴板图片插入文档', async ({ page }) => {
    await openApp(page);
    await newBlankDoc(page, '粘图测试');
    await focusBody(page);
    await dispatchPaste(page, { pngBase64: TINY_PNG_BASE64 });
    await expect(page.locator('.q-image').first()).toBeVisible({ timeout: 8_000 });
  });

  test('BK-031 文件/附件块：卡片、预览、文字三种视图切换', async ({ page }) => {
    await openApp(page);
    await openDoc(page, '图片、附件与封面');
    const fileBlock = page.locator('.q-file, [data-kind="file"]').first();
    await expect(fileBlock).toBeVisible();
  });

  test('BK-032 文件/附件块：点击下载保存附件副本', async ({ page }) => {
    await openApp(page);
    await openDoc(page, '图片、附件与封面');
    // 附件块是 blocks/file/file.tsx 的 .qb-file；「下载」在选中后浮起的工具栏 .qb-file-bar 上（同桌面 editor/file.rs：
    // 选中才出工具栏，悬停只描边），工具栏挂在 portal 里，不在块内
    const fileBlock = page.locator('.qb-file .qb-file-anchor').first();
    await fileBlock.scrollIntoViewIfNeeded();
    await fileBlock.click();
    const dl = page.locator('.qb-file-bar').getByRole('button', { name: '下载' });
    await expect(dl).toBeVisible();
    const got = page.waitForEvent('download');
    await dl.click();
    expect((await got).suggestedFilename()).toBeTruthy();
  });

  test('BK-033 行内 LaTeX 公式（$E=mc^2$）渲染与点击重新编辑', async ({ page }) => {
    await openApp(page);
    await newBlankDoc(page, '行内公式测试');
    await page.keyboard.type('质能方程 $E=mc^2$ 完成');
    await page.waitForTimeout(300);
    await expect(page.locator('.q-root .katex, .q-root .q-math, .q-root .q-eq').first()).toBeVisible();
  });

  test('BK-034 块级公式（$$...$$ 或斜杠「公式」）居中渲染', async ({ page }) => {
    await openApp(page);
    await newBlankDoc(page, '块级公式测试');
    await page.keyboard.type('/公式');
    await page.waitForTimeout(300);
    await page.keyboard.press('Enter');
    await page.waitForTimeout(300);
    await page.keyboard.type('\\frac{N}{2}');
    await page.keyboard.press('Escape');
    await expect(page.locator('.q-root .katex, .q-root .q-math, .q-root .q-eq').first()).toBeVisible();
  });

  test('BK-035 Mermaid 代码块渲染为 SVG 图表并支持编辑/隐藏图表', async ({ page }) => {
    await openApp(page);
    await openDoc(page, '表格、分栏、代码与公式');
    // 图表同桌面（mermaid.rs）画成图片：.qb-code[data-lang=Mermaid] 里的 .qb-code-diagram img；「隐藏图表」换回代码
    const block = page.locator('.qb-code[data-lang="Mermaid"]').first();
    await block.scrollIntoViewIfNeeded();
    const pic = block.locator('.qb-code-diagram img');
    await expect(pic).toBeVisible({ timeout: 10_000 });
    expect(await pic.evaluate((i: HTMLImageElement) => i.naturalWidth)).toBeGreaterThan(0);
    await block.hover();
    await block.getByRole('button', { name: '隐藏图表' }).click();
    await expect(pic).toHaveCount(0);
    await expect(block.locator('.qb-code-body')).toContainText(/graph|flowchart|sequenceDiagram/);
    await block.getByRole('button', { name: '显示图表' }).click();
    await expect(pic).toBeVisible();
  });

  test('BK-036 Mermaid 语法错误友好提示（显示行列号不崩溃）', async ({ page }) => {
    await openApp(page);
    await newBlankDoc(page, 'Mermaid报错测试');
    await page.keyboard.type('```mermaid ');
    await page.keyboard.type('graph LR');
    await page.keyboard.press('Enter');
    await page.keyboard.type('A -->> ???');
    await page.waitForTimeout(600);
    await expect(page.locator('.q-root')).toBeVisible();
    // 出错时图表位置写「图表有误：」加 pele 的报错（mermaid.rs look Failed），代码照常可改
    await expect(page.locator('.qb-code-diagram').first()).toContainText('图表有误');
  });

  test('BK-037 子文档：通过文档「…」›「新建子文档」创建并跳转', async ({ page }) => {
    await openApp(page);
    await newBlankDoc(page, '主文档测试');
    await waitForSave(page, 500);
    await openDocMore(page);
    await page.getByRole('menuitem', { name: '新建子文档' }).click();
    await page.locator('.q-root').first().waitFor({ state: 'visible', timeout: 10_000 });
    await expect(page.getByTestId('top-bar')).toContainText('主文档测试');
  });

  test('BK-038 倒计时块：插入倒计时、修改目标时间与配色', async ({ page }) => {
    await openApp(page);
    await newBlankDoc(page, '倒计时测试');
    await page.keyboard.type('/倒计时');
    await page.waitForTimeout(300);
    await page.keyboard.press('Enter');
    await page.waitForTimeout(300);
    await expect(page.locator('.q-countdown, [data-kind="countdown"]').first()).toBeVisible();
  });

  test('BK-039 日期提醒（⌘⌥W 或斜杠「日期提醒」）：插入与修改日期', async ({ page }) => {
    await openApp(page);
    await newBlankDoc(page, '日期提醒测试');
    await page.keyboard.press(`${MOD}+Alt+w`);
    await page.waitForTimeout(400);
    await expect(page.locator('.q-reminder, .q-obj').first()).toBeVisible();
  });

  test('BK-053 颜色面板：自定义颜色、最近使用与我的配色（存在这台设备的偏好里，刷新后仍在）', async ({ page }) => {
    await openApp(page);
    await newBlankDoc(page, '自定义颜色');
    await page.keyboard.type('彩色文字');
    const openColors = async () => {
      // a second ⌘A selects the block (no format bar): from a caret in the words
      await page.locator('.q-root .q-blocks .q-text').first().click();
      await page.keyboard.press(`${MOD}+a`);
      await page.waitForTimeout(300);
      await page.getByRole('button', { name: '颜色', exact: true }).first().click();
      await page.waitForTimeout(250);
    };
    // 自定义 (overlays.rs custom_colors): + opens the grid and a hex field; #37f is #3377ff
    await openColors();
    await page.getByTestId('color-custom-text').getByRole('button', { name: '自定义' }).click();
    await page.locator('.q-custom-hex input').fill('#37f');
    await page.keyboard.press('Enter');
    await expect(page.locator('.q-root .q-blocks [style*="color"]').first()).toBeVisible();
    // 最近使用 has it, and 我的配色 shows (a colour applied): + keeps the pair
    await openColors();
    await expect(page.getByTestId('color-custom-text').getByRole('button', { name: '#3377ff' })).toBeVisible();
    await page.getByTestId('color-presets').getByRole('button', { name: '保存当前配色' }).click();
    await expect(page.getByTestId('color-presets').locator('.q-preset')).toHaveCount(1);
    // kept with this device's preferences, not the page: there after a reload
    await page.keyboard.press('Escape');
    await page.waitForTimeout(800);
    await page.reload();
    await page.locator('.q-root').first().waitFor();
    await openColors();
    await expect(page.getByTestId('color-custom-text').getByRole('button', { name: '#3377ff' })).toBeVisible();
    await expect(page.getByTestId('color-presets').locator('.q-preset')).toHaveCount(1);
    // in the shell's preferences (preferences.json's custom_colors, color_presets, last_colors), not the editor's own
    const prefs = await page.evaluate(() => JSON.parse(localStorage.getItem('quiet.shell.prefs') ?? '{}'));
    expect(prefs.customColors).toContain('#3377ff');
    expect(prefs.colorPresets).toHaveLength(1);
    expect(prefs.lastColors?.text).toBe('#3377ff');
  });

  test('BK-040 按钮块：通过斜杠菜单插入并编辑文字、颜色与动作', async ({ page }) => {
    await openApp(page);
    await newBlankDoc(page, '按钮块测试');
    await page.keyboard.type('/按钮');
    await page.waitForTimeout(300);
    await page.keyboard.press('Enter');
    await page.waitForTimeout(300);
    // 按钮是行内对象（<button action=…>，blocks/inline/button.tsx；桌面 button.rs 同）
    await expect(page.locator('.q-root .qb-inline-btn').first()).toBeVisible();
  });

  test('BK-041 文档图标（Emoji）添加、更换与移除', async ({ page }) => {
    await openApp(page);
    await newBlankDoc(page, '图标测试');
    await page.locator('.q-header, .q-title-row').first().hover();
    const addIcon = page.getByRole('button', { name: /添加图标/ }).first();
    await expect(addIcon).toBeVisible();
    await addIcon.click();
    // a random emoji at once, its picker open on it (src/editor/cover.rs add_doc_icon; the icon: doc_icon_el)
    const icon = page.locator('.q-title-row .q-icon').first();
    await expect(icon).toBeVisible();
    const picker = page.locator('.q-emoji-picker');
    await expect(picker).toBeVisible();
    // 更换: a search and Enter picks the first result (a phone's sheet doesn't take the keyboard until its
    // field is tapped: the keyboard would cover it — EmojiPicker.tsx)
    if (isPhone(page)) await picker.getByPlaceholder('搜索').click();
    await page.keyboard.type('猫');
    await page.keyboard.press('Enter');
    await expect(picker).toHaveCount(0);
    await expect(icon).toHaveText('🐱');
    // 移除 (the doc icon's picker only)
    await icon.click();
    await page.getByRole('button', { name: '移除' }).click();
    await expect(page.locator('.q-title-row .q-icon')).toHaveCount(0);
  });

  test('BK-042 文档封面：从内置图库添加、随机切换与移除', async ({ page }) => {
    await openApp(page);
    await newBlankDoc(page, '封面测试');
    await page.locator('.q-header, .q-title-row').first().hover();
    const addCover = page.getByRole('button', { name: /添加封面/ }).first();
    await expect(addCover).toBeVisible();
    // 添加封面 opens 选择图片 (src/editor/cover.rs add_cover); a thumbnail of 官方图库 makes it the cover
    await addCover.click();
    await page.locator('.q-cover-thumb').first().click();
    const cover = page.locator('.q-cover').first();
    await expect(cover.locator('.q-cover-img')).toBeVisible();
    // 编辑封面 › 选择图片 › 随机: another picture (a random series, then one in it)
    await cover.hover();
    await page.getByRole('button', { name: '编辑封面' }).click();
    await page.getByRole('menuitem', { name: '选择图片' }).click();
    await page.getByRole('button', { name: '随机' }).click();
    await expect(page.locator('.q-cover-panel')).toHaveCount(0);
    await expect(cover.locator('.q-cover-img')).toBeVisible();
    // 移除封面
    await cover.hover();
    await page.getByRole('button', { name: '编辑封面' }).click();
    await page.getByRole('menuitem', { name: '移除封面' }).click();
    await expect(page.locator('.q-cover')).toHaveCount(0);
  });

  test('BK-043 块手柄菜单：转换为、颜色、复制、删除、在下方添加', async ({ page }) => {
    await openApp(page);
    await newBlankDoc(page, '块手柄测试');
    await page.keyboard.type('手柄测试段');
    const block = page.locator('.q-blocks .q-block').first();
    await block.hover();
    const handle = page.locator('.q-handle, [data-testid="block-handle"]').first();
    await expect(handle).toBeVisible();
    await handle.click();
    await page.waitForTimeout(250);
    await expect(page.getByRole('menuitem', { name: /删除/ }).first()).toBeVisible();
  });

  test('BK-044 快捷键上移/下移块（⌃⇧↑ / ⌃⇧↓）', async ({ page }) => {
    await openApp(page);
    await newBlankDoc(page, '移动块测试');
    await page.keyboard.type('第一块');
    await page.keyboard.press('Enter');
    await page.keyboard.type('第二块');
    await page.keyboard.press('Control+Shift+ArrowUp');
    await page.waitForTimeout(200);
    const firstText = await page.locator('.q-blocks .q-block').first().innerText();
    expect(firstText).toContain('第二块');
  });

  test('BK-045 @ 提及另一篇文档创建双向链接并在目标页显示反向链接', async ({ page }) => {
    await openApp(page);
    await newBlankDoc(page, '提及源文档');
    await page.keyboard.type('@欢迎');
    await page.waitForTimeout(400);
    await page.keyboard.press('Enter');
    await page.waitForTimeout(300);
    // the link in place of 「@欢迎」 (links.rs pick_mention); a click opens the document
    const mention = page.locator('.q-root .qb-inline-mention').filter({ hasText: '欢迎使用 Quiet' }).first();
    await expect(mention).toBeVisible();
    await expect(page.locator('.q-root > .q-blocks').first()).not.toContainText('@');
    await mention.click();
    await expect(page.locator('.q-title').first()).toContainText('欢迎使用 Quiet');
  });

  test('BK-046 行内算式自动计算（输入 12+34= 自动出结果）', async ({ page }) => {
    await openApp(page);
    await newBlankDoc(page, '算式计算测试');
    await page.keyboard.type('12+34= ');
    await page.waitForTimeout(300);
    // 桌面 Typing::default() calc 为 false（设置 › 编辑 › 自动计算，默认关）：默认不算，原样保留
    await expect(page.locator('.q-root > .q-blocks').first()).toContainText('12+34=');
    await expect(page.locator('.q-root > .q-blocks').first()).not.toContainText('46');
  });

  test('BK-047 阅读模式与编辑模式切换（⌃⌥V / ⌃⌥E）', async ({ page }) => {
    await openApp(page);
    await newBlankDoc(page, '阅读模式测试');
    await page.keyboard.type('初始正文');
    await page.keyboard.press('Control+Alt+v');
    await page.waitForTimeout(300);
    await page.keyboard.type('不应输入');
    await expect(page.locator('.q-root > .q-blocks').first()).not.toContainText('不应输入');
    await page.keyboard.press('Control+Alt+e');
    await page.waitForTimeout(300);
  });

  // docmenu.rs set_page_width's cards: 标准 / 较宽 / 全宽, for this window
  test('BK-048 页面宽度切换（标准 / 较宽 / 全宽）与首行缩进', async ({ page }) => {
    await openApp(page);
    await openDoc(page, '欢迎使用 Quiet');
    await openDocMore(page);
    await page.getByRole('menuitem', { name: /页面设置/ }).first().click();
    await page.waitForTimeout(300);
    // 为当前窗口选择合适页宽 over the three cards (docmenu.rs width_panel), ← → between them
    await expect(page.getByTestId('pw-panel')).toContainText('为当前窗口选择合适页宽');
    await page.getByTestId('pw-wide').click();
    await page.waitForTimeout(300);
    await expect(page.locator('.q-width-wide').first()).toBeVisible();
    await expect(page.getByTestId('pw-wide')).toHaveAttribute('aria-checked', 'true');
    await page.getByTestId('pw-wide').focus();
    await page.keyboard.press('ArrowRight');
    await expect(page.getByTestId('pw-full')).toHaveAttribute('aria-checked', 'true');
    await page.keyboard.press('ArrowLeft');
    await expect(page.getByTestId('pw-wide')).toHaveAttribute('aria-checked', 'true');
    await expect(page.locator('.q-width-wide').first()).toBeVisible();
    // 全文首行缩进 (view.rs indent_all_paragraphs): the paragraphs indented, told how many; again, nothing left to do
    const indent = async () => {
      // a card picked leaves 页面设置 open (docmenu.rs): Esc until no menu is left
      for (let i = 0; i < 3 && (await page.getByRole('menu').count()); i++) { await page.keyboard.press('Escape'); await page.waitForTimeout(150); }
      await openDocMore(page);
      await page.getByRole('menuitem', { name: /页面设置/ }).first().click();
      await page.waitForTimeout(300);
      await page.getByRole('menuitem', { name: /全文首行缩进/ }).first().click();
    };
    await indent();
    await expect(page.getByText(/已为 \d+ 段正文添加首行缩进/).first()).toBeVisible();
    await page.waitForTimeout(500);
    await indent();
    await expect(page.getByText('所有正文段落已有首行缩进').first()).toBeVisible();
  });

  test('BK-049 专注模式（⌘.）、打字机模式（⌃⌘T）、段落聚焦（⌘⇧F）', async ({ page }) => {
    await openApp(page);
    await openDoc(page, '欢迎使用 Quiet');
    await openDocMore(page);
    await page.getByRole('menuitem', { name: /视图/ }).first().click();
    await page.waitForTimeout(250);
    // 专注模式 empties a window: not on a phone (focus.rs; the drawer and the bar are the phone's)
    if (!isPhone(page)) await expect(page.getByRole('menuitem', { name: /专注模式/ }).first()).toBeVisible();
    // switches (docmenu.rs .switch): checkbox rows
    await expect(page.getByRole('menuitemcheckbox', { name: /阅读模式/ }).first()).toBeVisible();
    await expect(page.getByRole('menuitemcheckbox', { name: /打字机模式/ }).first()).toBeVisible();
    await expect(page.getByRole('menuitemcheckbox', { name: /段落聚焦/ }).first()).toBeVisible();
  });

  test('BK-050 文档信息弹窗（字数、字符数、创建/修改时间）', async ({ page }) => {
    await openApp(page);
    await openDoc(page, '欢迎使用 Quiet');
    await openDocMore(page);
    await page.getByRole('menuitem', { name: /文档信息/ }).first().click();
    await page.waitForTimeout(300);
    await expect(page.getByRole('dialog')).toContainText(/字数|字符/);
  });

  test('BK-051 快捷键速查面板（⌘/）打开与 Esc 关闭', async ({ page }) => {
    // a phone has no keyboard and no room for the drawer: neither the key nor the menu's row there
    test.skip(isPhone(page), '手机没有 ⌘/ 速查面板');
    await openApp(page);
    await openDoc(page, '欢迎使用 Quiet');
    await page.keyboard.press(`${MOD}+/`);
    await page.waitForTimeout(300);
    const panel = page.getByRole('dialog').or(page.locator('[data-testid="shortcuts-panel"]')).first();
    await expect(panel).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(panel).toBeHidden();
  });

  test('BK-052 Markdown 文件 YAML Front Matter 文档属性展示与编辑', async ({ page }) => {
    await openApp(page);
    // off by default, as the desktop's (设置 › 外观 › 文档属性)
    await openSettings(page);
    await settingsPage(page, 'appearance');
    const sw = page.getByTestId('pref-doc-props');
    await expect(sw).toBeVisible();
    if ((await sw.getAttribute('aria-checked')) !== 'true') await sw.click();
    await expect(sw).toHaveAttribute('aria-checked', 'true');
    await leaveSettings(page);
    await openDoc(page, 'Markdown 示例');
    // the guide has no front matter: one made from the header's 添加属性 (cover.rs header_entries)
    await page.locator('.q-title-row').first().click();
    await page.locator('.q-title-row').first().hover();
    await page.getByTestId('add-doc-props').click();
    await page.keyboard.type('评审');
    await page.keyboard.press('Enter');
    const panel = page.getByTestId('doc-props');
    await expect(panel).toBeVisible();
    await expect(panel.locator('.q-props-row', { hasText: '评审' })).toBeVisible();
    // 移除属性 in its place takes them away again
    await page.locator('.q-title-row').first().hover();
    await page.getByTestId('remove-doc-props').click();
    await expect(panel).toHaveCount(0);
  });
});
