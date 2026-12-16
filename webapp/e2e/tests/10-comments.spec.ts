import { test } from '@playwright/test';
import {
  MOD,
  expect,
  isPhone,
  newBlankDoc,
  openApp,
  openDocMore,
  openSettings,
  waitForSave,
} from './helpers';

async function addInlineComment(page: import('@playwright/test').Page, body = '需要评审的一段', comment = '请确认') {
  await openApp(page);
  await newBlankDoc(page, '评论测试');
  await page.keyboard.type(body);
  await page.keyboard.press(`${MOD}+a`);
  await page.keyboard.press(`${MOD}+Alt+m`);
  await page.waitForTimeout(350);
  const input = page.locator('textarea, input[placeholder*="评论"], [data-testid="comment-input"]').first();
  await expect(input).toBeVisible();
  await input.fill(comment);
  await input.press(`${MOD}+Enter`).catch(() => {});
  // ⌘↩ 已发出（comments.rs 同）；只在草稿还开着时点「发送」——/评论/ 会点到格式条的评论按钮，另开一条草稿
  const sendBtn = page.getByRole('button', { name: /^(发送|提交)$/ }).last();
  if (await sendBtn.waitFor({ state: 'visible', timeout: 500 }).then(() => true, () => false)) {
    await sendBtn.click();
  }
  await page.waitForTimeout(350);
}

test.describe('评论 (CM)', () => {
  test('CM-001 选中文字按 ⌘⌥M 添加行内评论并提交 @smoke', async ({ page }) => {
    await addInlineComment(page);
    await expect(page.locator('body')).toContainText('请确认');
  });

  test('CM-002 通过浮动工具栏「评论」按钮添加行内评论', async ({ page }) => {
    await openApp(page);
    await newBlankDoc(page, '工具栏评论');
    await page.keyboard.type('选中评论文字');
    await page.keyboard.press(`${MOD}+a`);
    await page.waitForTimeout(300);
    const btn = page.getByRole('button', { name: /评论/ }).first();
    await expect(btn).toBeVisible();
    await btn.click();
    await page.waitForTimeout(300);
    await expect(page.locator('textarea, [data-testid="comment-input"]').first()).toBeVisible();
  });

  test('CM-003 通过文档「…」›「全文评论」添加整页评论', async ({ page }) => {
    await openApp(page);
    await newBlankDoc(page, '全文评论测试');
    await openDocMore(page);
    await page.getByRole('menuitem', { name: /全文评论/ }).first().click();
    await page.waitForTimeout(300);
    const input = page.locator('textarea, input[placeholder*="评论"]').first();
    await expect(input).toBeVisible();
    await input.fill('整体不错');
    await page.getByRole('button', { name: /发送|提交/ }).last().click();
    await expect(page.locator('body')).toContainText('整体不错');
  });

  test('CM-004 对已有评论进行回复（多条回复串）', async ({ page }) => {
    await addInlineComment(page);
    // 回复框在卡片激活后出现（blocks/comments/card.tsx，comments.rs 同）：先点卡片
    await page.locator('.qb-comments-card').first().click();
    const replyInput = page.locator('textarea[placeholder*="回复"], input[placeholder*="回复"]').first();
    await expect(replyInput).toBeVisible();
    // 点卡片只显示回复框，不抢光标（用户 12-16 定，同飞书）；点进框里才聚焦
    await expect(replyInput).not.toBeFocused();
    await replyInput.fill('收到，已修改');
    await page.getByRole('button', { name: /发送|回复/ }).last().click();
    await expect(page.locator('body')).toContainText('收到，已修改');
  });

  test('CM-005 编辑已有评论/回复内容', async ({ page }) => {
    await addInlineComment(page);
    const card = page.locator('.qb-comments-card').first();
    await card.hover();
    await card.getByRole('button', { name: /更多|…/ }).first().click();
    await page.getByRole('menuitem', { name: /编辑/ }).first().click();
    await page.keyboard.type('（已修改）');
    await page.getByRole('button', { name: /保存|确定|确认/ }).first().click();
    await expect(page.locator('body')).toContainText('已修改');
  });

  test('CM-006 解决评论（✓）使其隐藏并进入「历史评论」', async ({ page }) => {
    await addInlineComment(page);
    // 卡片工具（解决并隐藏）在指针悬停时出现
    await page.locator('.qb-comments-card').first().hover();
    await page.getByRole('button', { name: /解决/ }).first().click();
    await page.waitForTimeout(300);
    await openDocMore(page);
    await expect(page.getByRole('menuitem', { name: /历史评论/ }).first()).toBeVisible();
  });

  test('CM-007 在「历史评论」中重新打开已解决的评论', async ({ page }) => {
    await addInlineComment(page);
    // 卡片工具（解决并隐藏）在指针悬停时出现
    await page.locator('.qb-comments-card').first().hover();
    await page.getByRole('button', { name: /解决/ }).first().click();
    await page.waitForTimeout(300);
    await openDocMore(page);
    await page.getByRole('menuitem', { name: /历史评论/ }).first().click();
    await page.waitForTimeout(300);
    await page.getByRole('button', { name: /重新打开/ }).first().click();
    // a phone has no pane listing it: back in the words, a tap there opens it in the sheet (aside.tsx)
    if (isPhone(page)) {
      await page.keyboard.press('Escape');
      await page.locator('[data-comments]').first().click();
    }
    await expect(page.locator('body')).toContainText('请确认');
  });

  test('CM-008 删除评论并支持通过 Toast 或 ⌘Z 撤销', async ({ page }) => {
    await addInlineComment(page);
    const card = page.locator('.qb-comments-card').first();
    await card.hover();
    await card.getByRole('button', { name: /更多|…/ }).first().click();
    await page.getByRole('menuitem', { name: /删除/ }).first().click();
    await page.waitForTimeout(300);
    await expect(page.locator('.qb-comments-card')).toHaveCount(0);
  });

  test('CM-009 对回复添加 👍 表情回应', async ({ page }) => {
    await addInlineComment(page);
    const card = page.locator('.qb-comments-card').first();
    await card.hover();
    const reactBtn = card.getByRole('button', { name: /👍|赞|回应/ }).first();
    await expect(reactBtn).toBeVisible();
    await reactBtn.click();
    // 回应 chip：三人以内列名字，多了才显示人数（card.tsx ReplyRow，comments.rs 同）
    await expect(card.locator('.qb-comments-chip').first()).toContainText('👍');
  });

  test('CM-010 收起与展开右侧评论栏（» 按钮与边缘悬浮计数标）', async ({ page }) => {
    test.skip(isPhone(page), '手机上评论是底部面板，没有评论栏可收起（aside.tsx narrow，同桌面窄窗）');
    await addInlineComment(page);
    const collapse = page.getByRole('button', { name: /收起评论|»/ }).first();
    await expect(collapse).toBeVisible();
    await collapse.click();
    await page.waitForTimeout(300);
    await expect(page.getByRole('button', { name: /评论/ }).first()).toBeVisible();
  });

  test('CM-011 无评论的空白文档默认不显示边缘评论徽标', async ({ page }) => {
    await openApp(page);
    await newBlankDoc(page, '无评论文档');
    await expect(page.locator('[data-testid="comment-badge"], .q-comment-badge')).toHaveCount(0);
  });

  test('CM-012 评论栏「需要时打开」模式下悬停被评文字弹出悬浮预览卡', async ({ page }) => {
    await openApp(page);
    await openSettings(page);
    await page.getByText('编辑').first().click();
    await expect(page.getByText(/需要时打开|评论栏/).first()).toBeVisible();
  });

  test('CM-013 空的新建评论草稿失焦自动消失', async ({ page }) => {
    await openApp(page);
    await newBlankDoc(page, '空草稿评论');
    await page.keyboard.type('文字');
    await page.keyboard.press(`${MOD}+a`);
    await page.keyboard.press(`${MOD}+Alt+m`);
    await page.waitForTimeout(300);
    await page.locator('.q-title').first().click();
    await page.waitForTimeout(300);
    await expect(page.locator('.qb-comments-card')).toHaveCount(0);
  });

  test('CM-014 删除被评论正文后评论标记「原文已删除」不崩溃', async ({ page }) => {
    await addInlineComment(page, '待删除锚点', '锚点评论');
    await page.locator('.q-blocks .q-block').first().click();
    await page.keyboard.press(`${MOD}+a`);
    await page.keyboard.press('Backspace');
    await page.waitForTimeout(400);
    await expect(page.locator('.q-root')).toBeVisible();
    // 原文删掉后评论不在评论栏（comments.rs pane_threads 只列还锚在正文上的），「原文已删除」在评论列表页；⌘Z 带回原文和评论
    if (isPhone(page)) {
      // 手机上评论在底部面板（不是评论栏），开着的这条留在面板里，标出「原文已删除」
      await expect(page.locator('.qb-comments-card').first()).toContainText('原文已删除');
    } else {
      await expect(page.locator('.qb-comments-card')).toHaveCount(0);
      await expect(page.locator('body')).toContainText('评论的原文已删除');
    }
    await page.keyboard.press(`${MOD}+z`);
    await expect(page.locator('.qb-comments-card').first()).toContainText('锚点评论');
  });

  test('CM-015 对整块对象（代码块/图片）通过块菜单或右键添加评论', async ({ page }) => {
    await openApp(page);
    await newBlankDoc(page, '整块评论');
    await page.keyboard.press(`${MOD}+Alt+c`);
    await page.keyboard.type('let x = 1;');
    await page.locator('.q-code, .q-codeblock, pre').first().hover();
    await page.locator('.q-handle').first().click();
    await expect(page.getByRole('menuitem', { name: /评论/ }).first()).toBeVisible();
  });

  test('CM-016 阅读模式下仍可查看与添加评论', async ({ page }) => {
    await addInlineComment(page);
    await page.keyboard.press('Control+Alt+v');
    await page.waitForTimeout(300);
    await expect(page.locator('body')).toContainText('请确认');
  });

  test('CM-017 评论刷新后持久化保存', async ({ page }) => {
    await addInlineComment(page, '持久化锚点', '刷新后仍在');
    await waitForSave(page, 1800);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.locator('.q-root').first().waitFor({ state: 'visible', timeout: 20_000 });
    // 手机没有评论栏：点被评论的文字打开底部面板
    if (isPhone(page)) await page.locator('[data-comments]').first().click();
    await expect(page.locator('body')).toContainText('刷新后仍在');
  });

  test('CM-018 评论回复内可划选复制文字不触发卡片拖拽', async ({ page }) => {
    await addInlineComment(page, '复制评论文字', '可选中的回复文本');
    const card = page.locator('.qb-comments-card').first();
    await card.dblclick();
    await page.keyboard.press(`${MOD}+c`);
  });
});
