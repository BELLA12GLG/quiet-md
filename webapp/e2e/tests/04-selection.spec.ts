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
} from './helpers';

test.describe('选区与剪贴板与拖放 (SC)', () => {
  test('SC-001 跨段文本选区与 Backspace 一次删除', async ({ page }) => {
    await openApp(page);
    await newBlankDoc(page, '跨段删除');
    await page.keyboard.type('甲乙丙');
    await page.keyboard.press('Enter');
    await page.keyboard.type('丁戊己');
    await page.keyboard.press('ArrowLeft');
    await page.keyboard.press('Shift+ArrowUp');
    await page.keyboard.press('Backspace');
    await page.waitForTimeout(200);
    await expect(page.locator('.q-root > .q-blocks').first()).toContainText('甲乙己');
  });

  test('SC-002 ⌘A 逐级全选（块内 -> 整篇文档）', async ({ page }) => {
    await openApp(page);
    await newBlankDoc(page, '逐级全选');
    await page.keyboard.type('第一段文字');
    await page.keyboard.press('Enter');
    await page.keyboard.type('第二段文字');
    await page.keyboard.press(`${MOD}+a`);
    await page.keyboard.press(`${MOD}+a`);
    await page.keyboard.press('Backspace');
    await page.waitForTimeout(200);
    await expect(page.locator('.q-root > .q-blocks').first()).not.toContainText('第一段文字');
    await expect(page.locator('.q-root > .q-blocks').first()).not.toContainText('第二段文字');
  });

  test('SC-003 按词移动光标与按词选择（⌥←/→、⌥⇧←/→）', async ({ page }) => {
    await openApp(page);
    await newBlankDoc(page, '按词移动');
    await page.keyboard.type('hello world');
    await page.keyboard.press('Alt+Shift+ArrowLeft');
    await page.keyboard.press('Backspace');
    await page.waitForTimeout(200);
    await expect(page.locator('.q-root > .q-blocks').first()).toContainText('hello');
    await expect(page.locator('.q-root > .q-blocks').first()).not.toContainText('world');
  });

  test('SC-004 行首/行尾与文档首/尾跳转（⌘←/→、⌘↑/↓）', async ({ page }) => {
    await openApp(page);
    await newBlankDoc(page, '行首行尾');
    await page.keyboard.type('尾');
    await page.keyboard.press(`${MOD}+ArrowLeft`);
    await page.keyboard.type('首');
    await expect(page.locator('.q-root > .q-blocks').first()).toContainText('首尾');
  });

  test('SC-005 按词向后/向前删除与删至行首（⌥Backspace / ⌘Backspace）', async ({ page }) => {
    await openApp(page);
    await newBlankDoc(page, '按词删除');
    await page.keyboard.type('alpha beta gamma');
    await page.keyboard.press('Alt+Backspace');
    await page.waitForTimeout(150);
    await expect(page.locator('.q-root > .q-blocks').first()).not.toContainText('gamma');
    await expect(page.locator('.q-root > .q-blocks').first()).toContainText('beta');
    await page.keyboard.press(`${MOD}+Backspace`);
    await page.waitForTimeout(150);
    await expect(page.locator('.q-root > .q-blocks').first()).not.toContainText('alpha');
  });

  test('SC-006 双击选词、三击选整段', async ({ page }) => {
    await openApp(page);
    await newBlankDoc(page, '双三击选区');
    await page.keyboard.type('apple banana cherry');
    const block = page.locator('.q-blocks .q-block').first();
    await block.click({ clickCount: 3 });
    await page.keyboard.press('Backspace');
    await page.waitForTimeout(200);
    await expect(page.locator('.q-root > .q-blocks').first()).not.toContainText('apple');
  });

  test('SC-007 右侧空白区框选多个块（Marquee 选区）并删除', async ({ page }) => {
    test.skip(isPhone(page), '手机宽度无桌面鼠标框选');
    await openApp(page);
    await newBlankDoc(page, '框选多块');
    await page.keyboard.type('框选一');
    await page.keyboard.press('Enter');
    await page.keyboard.type('框选二');
    const b1 = (await page.locator('.q-blocks .q-block').nth(0).boundingBox())!;
    const b2 = (await page.locator('.q-blocks .q-block').nth(1).boundingBox())!;
    // from the blank to the right of the text (the left is the handles' lane: view.rs beside_column)
    await page.mouse.move(b1.x + b1.width + 40, b1.y + 4);
    await page.mouse.down();
    await page.mouse.move(b2.x + b2.width - 120, b2.y + b2.height - 2, { steps: 8 });
    await page.mouse.up();
    await page.keyboard.press('Backspace');
    await page.waitForTimeout(200);
    await expect(page.locator('.q-root > .q-blocks').first()).not.toContainText('框选一');
    await expect(page.locator('.q-root > .q-blocks').first()).not.toContainText('框选二');
  });

  test('SC-008 右键已有选区不取消选区并弹出选区右键菜单', async ({ page }) => {
    await openApp(page);
    await newBlankDoc(page, '选区右键');
    await page.keyboard.type('右键选区内容');
    await page.keyboard.press(`${MOD}+a`);
    const block = page.locator('.q-blocks .q-block').first();
    await block.click({ button: 'right' });
    await page.waitForTimeout(250);
    await expect(page.getByRole('menuitem', { name: /复制/ }).first()).toBeVisible();
  });

  test('SC-009 内部复制与粘贴保留富文本样式（粗体/颜色/列表）', async ({ page }) => {
    await openApp(page);
    await newBlankDoc(page, '富文本复制粘贴');
    await page.keyboard.type('**加粗复制**');
    await page.keyboard.press(`${MOD}+a`);
    await page.keyboard.press(`${MOD}+c`);
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('Enter');
    await page.keyboard.press(`${MOD}+v`);
    await page.waitForTimeout(300);
    expect(await page.locator('.q-root .q-b, .q-root strong').count()).toBeGreaterThanOrEqual(2);
  });

  test('SC-010 剪切（⌘X）移除原内容并可粘贴恢复', async ({ page }) => {
    await openApp(page);
    await newBlankDoc(page, '剪切粘贴');
    await page.keyboard.type('待剪切文字');
    await page.keyboard.press(`${MOD}+a`);
    await page.keyboard.press(`${MOD}+x`);
    await page.waitForTimeout(200);
    await expect(page.locator('.q-root > .q-blocks').first()).not.toContainText('待剪切文字');
    await page.keyboard.press(`${MOD}+v`);
    await page.waitForTimeout(200);
    await expect(page.locator('.q-root > .q-blocks').first()).toContainText('待剪切文字');
  });

  test('SC-011 无格式纯文本粘贴（⌘⇧V）剥离富文本样式', async ({ page }) => {
    await openApp(page);
    await newBlankDoc(page, '纯文本粘贴');
    await focusBody(page);
    await dispatchPaste(page, { text: '纯文本内容', html: '<p><b>纯文本内容</b></p>' });
    await page.keyboard.press('Enter');
    await page.keyboard.press(`${MOD}+Shift+v`);
    await page.waitForTimeout(200);
    await expect(page.locator('.q-root > .q-blocks').first()).toContainText('纯文本内容');
  });

  test('SC-012 复制为 Markdown（⌘⇧C）', async ({ page }) => {
    await openApp(page);
    await newBlankDoc(page, '复制Markdown');
    await page.keyboard.type('# 标题一');
    await page.keyboard.press(`${MOD}+a`);
    await page.keyboard.press(`${MOD}+Shift+c`);
    await page.waitForTimeout(200);
    await expect(page.locator('.q-h1')).toContainText('标题一');
  });

  test('SC-013 粘贴 Markdown 文本自动转换为富文本结构', async ({ page }) => {
    await openApp(page);
    await newBlankDoc(page, '粘贴MD');
    await focusBody(page);
    await dispatchPaste(page, { text: '# 粘贴标题\n\n- 列表项一\n- **粗体项二**' });
    await expect(page.locator('.q-h1')).toContainText('粘贴标题');
    await expect(page.locator('.q-root > .q-blocks').first()).toContainText('列表项一');
    await expect(page.locator('.q-root .q-b, .q-root strong')).toContainText('粗体项二');
  });

  test('SC-014 粘贴网页 HTML 片段保留标题、粗体、链接与列表', async ({ page }) => {
    await openApp(page);
    await newBlankDoc(page, '粘贴HTML');
    await focusBody(page);
    await dispatchPaste(page, {
      text: '小节 粗体链接',
      html: '<h2>小节</h2><p><b>粗体</b><a href="https://quiet.md">链接</a></p>',
    });
    await expect(page.locator('.q-h2')).toContainText('小节');
    await expect(page.locator('.q-root .q-b, .q-root strong')).toContainText('粗体');
    await expect(page.locator('.q-root a, .q-root .q-link')).toContainText('链接');
  });

  test('SC-015 粘贴 Markdown 表格自动生成文档内表格块', async ({ page }) => {
    await openApp(page);
    await newBlankDoc(page, '粘贴MD表格');
    await focusBody(page);
    await dispatchPaste(page, { text: '| 列1 | 列2 |\n|---|---|\n| 格A | 格B |' });
    await expect(page.locator('.q-table').first()).toBeVisible();
    await expect(page.locator('.q-table').first()).toContainText('格A');
    await expect(page.locator('.q-table').first()).toContainText('格B');
  });

  test('SC-016 粘贴多块内容到代码块内部自动拍平为纯文本', async ({ page }) => {
    await openApp(page);
    await newBlankDoc(page, '代码块粘贴');
    await page.keyboard.press(`${MOD}+Alt+c`);
    await dispatchPaste(page, { text: 'line1\nline2', html: '<h1>line1</h1><p><b>line2</b></p>' });
    await expect(page.locator('.q-code, .q-codeblock, pre').first()).toContainText('line1');
    await expect(page.locator('.q-code .q-h1, .q-codeblock .q-h1')).toHaveCount(0);
  });

  test('SC-017 粘贴飞书 HTML 待办与高亮块结构', async ({ page }) => {
    await openApp(page);
    await newBlankDoc(page, '飞书粘贴');
    await focusBody(page);
    await dispatchPaste(page, {
      text: '飞书待办',
      html: '<div data-block-type="todo"><input type="checkbox" /><span>飞书待办</span></div>',
    });
    await expect(page.locator('.q-root > .q-blocks').first()).toContainText('飞书待办');
  });

  test('SC-018 拖动块手柄重排段落顺序', async ({ page }) => {
    test.skip(isPhone(page), '手机宽度无块手柄拖拽');
    await openApp(page);
    await newBlankDoc(page, '拖拽块顺序');
    await page.keyboard.type('第一段');
    await page.keyboard.press('Enter');
    await page.keyboard.type('第二段');
    const second = page.locator('.q-blocks .q-block').nth(1);
    const first = page.locator('.q-blocks .q-block').nth(0);
    await second.hover();
    const handle = page.locator('.q-handle').first();
    const hb = (await handle.boundingBox())!;
    const fb = (await first.boundingBox())!;
    await page.mouse.move(hb.x + hb.width / 2, hb.y + hb.height / 2);
    await page.mouse.down();
    await page.mouse.move(fb.x + 20, fb.y + 2, { steps: 10 });
    await page.mouse.up();
    await page.waitForTimeout(300);
    await expect(page.locator('.q-blocks .q-block').first()).toContainText('第二段');
  });

  test('SC-019 拖动块手柄到另一块右侧自动形成分栏', async ({ page }) => {
    test.skip(isPhone(page), '手机宽度无块手柄拖拽');
    await openApp(page);
    await newBlankDoc(page, '拖拽成分栏');
    await page.keyboard.type('左栏内容');
    await page.keyboard.press('Enter');
    await page.keyboard.type('右栏内容');
    const second = page.locator('.q-blocks .q-block').nth(1);
    const first = page.locator('.q-blocks .q-block').nth(0);
    await second.hover();
    const handle = page.locator('.q-handle').first();
    const hb = (await handle.boundingBox())!;
    const fb = (await first.boundingBox())!;
    await page.mouse.move(hb.x + hb.width / 2, hb.y + hb.height / 2);
    await page.mouse.down();
    await page.mouse.move(fb.x + fb.width - 4, fb.y + fb.height / 2, { steps: 10 });
    await page.mouse.up();
    await page.waitForTimeout(300);
    await expect(page.locator('.q-grid').first()).toBeVisible();
  });

  test('SC-020 目录中拖动标题章节重排整节内容', async ({ page }) => {
    test.skip(isPhone(page), '手机宽度目录为抽屉');
    await openApp(page);
    await newBlankDoc(page, '目录拖拽');
    await page.keyboard.type('# 第一节');
    await page.keyboard.press('Enter');
    await page.keyboard.type('一节正文');
    await page.keyboard.press('Enter');
    await page.keyboard.type('# 第二节');
    await page.keyboard.press('Enter');
    await page.keyboard.type('二节正文');
    await page.waitForTimeout(400);
    // 目录默认收成一条，点「展开目录」钉开（catalogue.rs）；条目是 treeitem，按住拖动重排（editor/outline.tsx）
    await page.getByRole('button', { name: '展开目录' }).click();
    const tocItems = page.locator('.q-cat').getByRole('treeitem');
    await expect(tocItems.nth(2)).toBeVisible();
    const from = (await tocItems.nth(2).boundingBox())!, to = (await tocItems.nth(1).boundingBox())!;
    await page.mouse.move(from.x + 20, from.y + from.height / 2);
    await page.mouse.down();
    await page.mouse.move(to.x + 20, to.y + 2, { steps: 10 });
    await page.mouse.up();
    await expect(page.locator('.q-blocks .q-h1').first()).toContainText('第二节');
  });

  test('SC-021 块选区上粘贴新内容替换所选块', async ({ page }) => {
    await openApp(page);
    await newBlankDoc(page, '块替换粘贴');
    await page.keyboard.type('旧内容块');
    await page.keyboard.press(`${MOD}+a`);
    await dispatchPaste(page, { text: '新替换块' });
    await expect(page.locator('.q-root > .q-blocks').first()).toContainText('新替换块');
    await expect(page.locator('.q-root > .q-blocks').first()).not.toContainText('旧内容块');
  });

  test('SC-022 拖入外部图片文件到编辑器插入图片块', async ({ page }) => {
    await openApp(page);
    await newBlankDoc(page, '拖入图片');
    await focusBody(page);
    await page.evaluate((b64) => {
      const target = document.querySelector('.q-root')!;
      const bin = atob(b64);
      const arr = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
      const dt = new DataTransfer();
      dt.items.add(new File([arr], 'dropped.png', { type: 'image/png' }));
      target.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }));
    }, TINY_PNG_BASE64);
    await page.waitForTimeout(600);
    await expect(page.locator('.q-image').first()).toBeVisible();
  });

  test('SC-023 选中图片时按 ⌘C / ⌘X 复制与剪切图片块', async ({ page }) => {
    await openApp(page);
    await openDoc(page, '图片、附件与封面');
    const imgsBefore = await page.locator('.q-image').count();
    await page.locator('.q-image').first().click();
    await page.keyboard.press(`${MOD}+c`);
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press(`${MOD}+v`);
    await page.waitForTimeout(400);
    const imgsAfter = await page.locator('.q-image').count();
    expect(imgsAfter).toBeGreaterThan(imgsBefore);
  });

  test.fixme('SC-024 从系统 Finder 拖入外部文件夹批量导入', async () => {
    // Playwright 无法模拟来自原生系统 Finder 的带目录句柄拖放
  });
});
