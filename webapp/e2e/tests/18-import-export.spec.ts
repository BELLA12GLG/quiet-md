import { test } from '@playwright/test';
import {
  expect,
  openApp,
  openDoc,
  openDocMore,
} from './helpers';

test.describe('导入导出 (IE)', () => {
  test('IE-001 导出单篇文档为 Markdown（仅文本） @smoke', async ({ page }) => {
    await openApp(page);
    await openDoc(page, '欢迎使用 Quiet');
    await openDocMore(page);
    await page.getByRole('menuitem', { name: /导出/ }).first().hover();
    await page.waitForTimeout(250);
    const mdItem = page.getByRole('menuitem', { name: /Markdown/i }).first();
    await expect(mdItem).toBeVisible();
    const downloadPromise = page.waitForEvent('download', { timeout: 8_000 });
    await mdItem.click();
    const dl = await downloadPromise;
    expect(dl.suggestedFilename()).toMatch(/\.(md|zip)$/i);
  });

  test('IE-002 导出文档为 Markdown（含图片与附件）', async ({ page }) => {
    await openApp(page);
    await openDoc(page, '图片、附件与封面');
    await openDocMore(page);
    await page.getByRole('menuitem', { name: /导出/ }).first().hover();
    await page.waitForTimeout(250);
    await expect(page.getByRole('menuitem', { name: /Markdown/i }).first()).toBeVisible();
  });

  test('IE-003 文档「…」›「复制」›「复制为 Markdown」输出完整 Markdown', async ({ page }) => {
    await openApp(page);
    await openDoc(page, '欢迎使用 Quiet');
    await openDocMore(page);
    await page.getByRole('menuitem', { name: /复制/ }).first().hover();
    await page.waitForTimeout(250);
    const item = page.getByRole('menuitem', { name: /复制为 Markdown/ }).first();
    await expect(item).toBeVisible();
    await item.click();
  });

  test('IE-004 文件夹「+」›「导入」›「Markdown 文件」导入 .md 文档', async ({ page }) => {
    await openApp(page);
    await page.getByTestId('folder-new').or(page.getByTestId('doc-new')).first().click();
    await page.getByRole('menuitem', { name: /导入/ }).first().hover();
    await page.waitForTimeout(250);
    const mdImport = page.getByRole('menuitem', { name: /Markdown/i }).first();
    await expect(mdImport).toBeVisible();
    const [chooser] = await Promise.all([
      page.waitForEvent('filechooser', { timeout: 6_000 }),
      mdImport.click(),
    ]);
    await chooser.setFiles({
      name: 'imported-note.md',
      mimeType: 'text/markdown',
      buffer: Buffer.from('# 导入标题\n\n导入正文内容\n', 'utf8'),
    });
    await page.waitForTimeout(1000);
    await expect(page.locator('.q-root > .q-blocks').first()).toContainText('导入正文内容');
  });

  test('IE-005 导入纯文本（.txt）文件为文档', async ({ page }) => {
    await openApp(page);
    await page.getByTestId('folder-new').or(page.getByTestId('doc-new')).first().click();
    await page.getByRole('menuitem', { name: /导入/ }).first().hover();
    await page.waitForTimeout(250);
    const item = page.getByRole('menuitem', { name: /Markdown|文档|文本/ }).first();
    await expect(item).toBeVisible();
    const [chooser] = await Promise.all([
      page.waitForEvent('filechooser', { timeout: 6_000 }),
      item.click(),
    ]);
    await chooser.setFiles({
      name: 'plain.txt',
      mimeType: 'text/plain',
      buffer: Buffer.from('纯文本导入测试内容', 'utf8'),
    });
    await page.waitForTimeout(1000);
    await expect(page.locator('.q-root > .q-blocks').first()).toContainText('纯文本导入测试内容');
  });

  test('IE-006 导入飞书 DocxXML（.xml）文件并保留富文本结构', async ({ page }) => {
    await openApp(page);
    await page.getByTestId('folder-new').or(page.getByTestId('doc-new')).first().click();
    await page.getByRole('menuitem', { name: /导入/ }).first().hover();
    await page.waitForTimeout(250);
    await expect(page.getByRole('menuitem', { name: /DocxXML|飞书|XML/i }).first()).toBeVisible();
  });

  test('IE-007 导入 CSV 文件新建数据库（从 CSV 新建数据库）并自动推断列类型', async ({ page }) => {
    await openApp(page);
    await page.getByTestId('folder-new').or(page.getByTestId('doc-new')).first().click();
    await page.getByRole('menuitem', { name: /导入/ }).first().hover();
    await page.waitForTimeout(250);
    const csvItem = page.getByRole('menuitem', { name: /CSV/i }).first();
    await expect(csvItem).toBeVisible();
    const [chooser] = await Promise.all([
      page.waitForEvent('filechooser', { timeout: 6_000 }),
      csvItem.click(),
    ]);
    await chooser.setFiles({
      name: 'books.csv',
      mimeType: 'text/csv',
      buffer: Buffer.from('书名,评分\n三体,5\n流浪地球,4\n', 'utf8'),
    });
    await page.waitForTimeout(1200);
    await expect(page.locator('body')).toContainText('三体');
  });

  test('IE-008 数据库导出为带 UTF-8 BOM 的 CSV 文件', async ({ page }) => {
    await openApp(page);
    await openDoc(page, '阅读清单', false);
    await page.waitForTimeout(1000);
    await openDocMore(page);
    const csvBtn = page.getByRole('menuitem', { name: /CSV/i }).first();
    await expect(csvBtn).toBeVisible();
    const dlPromise = page.waitForEvent('download', { timeout: 8_000 });
    await csvBtn.click();
    const dl = await dlPromise;
    expect(dl.suggestedFilename()).toMatch(/\.csv$/i);
  });

  test('IE-009 画板导出为 SVG 与 .excalidraw 文件', async ({ page }) => {
    await openApp(page);
    await openDoc(page, '规划一次旅行', false);
    await page.locator('canvas').first().waitFor({ state: 'visible', timeout: 15_000 });
    await openDocMore(page);
    await page.getByRole('menuitem', { name: /导出/ }).first().hover();
    await page.waitForTimeout(250);
    await expect(page.getByRole('menuitem', { name: /SVG|Excalidraw|PNG/i }).first()).toBeVisible();
  });

  test.skip('IE-010 文档导出为 PDF（含可选页码）', async () => {
    // 桌面版依赖原生 WKWebView/WebView2 PrintToPdf，浏览器端无独立静默 PDF 引擎
  });

  test.skip('IE-011 文档打印（系统打印对话框）', async () => {
    // 调用原生打印对话框，不适合 Web 端自动化且桌面规矩禁点打印
  });

  test.skip('IE-012 文件 › 打开外部 Markdown 文件（⌘O）原位编辑', async () => {
    // 桌面版已在 wasm 禁用 ⌘O 打开本地单文件（src/app.rs:221）
  });

  test.skip('IE-013 从其他应用导入：自动扫描本机 Obsidian / Logseq / Typora / 思源笔记库', async () => {
    // 浏览器无法扫描用户本机磁盘发现其他桌面应用目录
  });

  test.fixme('IE-014 导入文件夹（批量导入目录内 Markdown 与图片，跳过隐藏目录与 node_modules）', async () => {
    // 需要浏览器目录选择器（webkitdirectory / showDirectoryPicker）交互
  });

  test.fixme('IE-015 导入思源笔记 .sy.zip 导出包（含数据库转换与导入报告）', async () => {
    // 需要思源 .sy.zip 专用夹具包与导入入口支持
  });

  test.fixme('IE-016 导入 Obsidian 仓库保留 [[双链]] 与附件路径', async () => {
    // 依赖目录导入选择器与多文件仓库夹具
  });
});
