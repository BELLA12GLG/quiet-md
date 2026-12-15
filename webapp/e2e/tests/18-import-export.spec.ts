import { test, type Page } from '@playwright/test';
import { mkdtempSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { crc32 } from 'node:zlib';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  TINY_PNG_BASE64,
  ensureSidebar,
  expect,
  isPhone,
  openApp,
  openDoc,
  openDocMore,
  openSubmenu,
} from './helpers';

/** The 新建 menu (the folder page's "+" or the page's): its 导入 row open (transfer.rs `import_list`). */
async function openImport(page: import('@playwright/test').Page) {
  await page.getByTestId('folder-new').or(page.getByTestId('doc-new')).first().click();
  await openSubmenu(page, /^导入$/);
}

/** A file picked through 导入's row `name`. */
async function importThrough(page: import('@playwright/test').Page, name: RegExp, files: Parameters<import('@playwright/test').FileChooser['setFiles']>[0]) {
  await openImport(page);
  const [chooser] = await Promise.all([page.waitForEvent('filechooser', { timeout: 8_000 }), page.getByRole('menuitem', { name }).first().click()]);
  await chooser.setFiles(files);
}

/** core's siyuan fixture as 导出 › SiYuan .sy.zip lays it out (siyuan/tests.rs `a_sy_zip_export_imports_like_its_notebook`):
 *  `读书笔记/` with the notebook's `.siyuan` and documents, `assets/` and `storage/`; stored, not deflated. */
function syZip(): Buffer {
  const data = join(dirname(fileURLToPath(import.meta.url)), '../../../crates/core/tests/fixtures/siyuan/data');
  const files: [string, Buffer][] = [];
  const add = (dir: string, rel: string) => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      const p = join(dir, e.name), r = `${rel}/${e.name}`;
      if (e.isDirectory()) add(p, r); else files.push([r, readFileSync(p)]);
    }
  };
  add(join(data, '20240101000000-nbnotes'), '读书笔记');
  add(join(data, 'assets'), '读书笔记/assets');
  add(join(data, 'storage'), '读书笔记/storage');
  const local: Buffer[] = [], central: Buffer[] = [];
  let at = 0;
  for (const [name, body] of files) {
    const n = Buffer.from(name), crc = crc32(body);
    const h = Buffer.alloc(30); h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt16LE(0x800, 6);
    h.writeUInt32LE(crc, 14); h.writeUInt32LE(body.length, 18); h.writeUInt32LE(body.length, 22); h.writeUInt16LE(n.length, 26);
    const c = Buffer.alloc(46); c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); c.writeUInt16LE(20, 6); c.writeUInt16LE(0x800, 8);
    c.writeUInt32LE(crc, 16); c.writeUInt32LE(body.length, 20); c.writeUInt32LE(body.length, 24); c.writeUInt16LE(n.length, 28); c.writeUInt32LE(at, 42);
    local.push(h, n, body); central.push(c, n);
    at += 30 + n.length + body.length;
  }
  const dir = Buffer.concat(central), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(dir.length, 12); end.writeUInt32LE(at, 16);
  return Buffer.concat([...local, dir, end]);
}

async function exportMarkdown(page: import('@playwright/test').Page, doc: string, all: boolean) {
  await openApp(page);
  await openDoc(page, doc);
  await openDocMore(page);
  await openSubmenu(page, /^导出$/);
  await page.getByRole('menuitem', { name: /^Markdown$/ }).first().click();
  // transfer.rs 导出 Markdown 设置: 仅文本 or 所有内容
  await expect(page.getByTestId('export-md')).toBeVisible();
  if (all) await page.getByTestId('export-md-all').click();
  const dl = page.waitForEvent('download', { timeout: 15_000 });
  await page.getByTestId('export-md-ok').click();
  return dl;
}

test.describe('导入导出 (IE)', () => {
  test('IE-001 导出单篇文档为 Markdown（仅文本） @smoke', async ({ page }) => {
    const dl = await exportMarkdown(page, '欢迎使用 Quiet', false);
    expect(dl.suggestedFilename()).toBe('欢迎使用 Quiet.md');
    const text = readFileSync(await dl.path(), 'utf8');
    expect(text).toContain('欢迎使用 Quiet');
    expect(text).toMatch(/^#{1,3} /m);
  });

  test('IE-002 导出文档为 Markdown（含图片与附件）', async ({ page }) => {
    const dl = await exportMarkdown(page, '图片、附件与封面', true);
    // the .md and `<name>.assets/` together: one zip, the browser's one download
    expect(dl.suggestedFilename()).toBe('图片、附件与封面.zip');
    const zip = readFileSync(await dl.path());
    expect(zip.subarray(0, 2).toString('latin1')).toBe('PK');
    const names = zip.toString('utf8');
    expect(names).toContain('图片、附件与封面.md');
    expect(names).toContain('图片、附件与封面.assets/');
  });

  test('IE-003 文档「…」›「复制」›「复制为 Markdown」输出完整 Markdown', async ({ page, context, browserName }) => {
    test.skip(browserName !== 'chromium', '读剪贴板只在 Chromium 能授权');
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await openApp(page);
    await openDoc(page, '欢迎使用 Quiet');
    await openDocMore(page);
    await openSubmenu(page, /^复制$/);
    await page.getByRole('menuitem', { name: /复制为 Markdown/ }).first().click();
    await expect.poll(() => page.evaluate(() => navigator.clipboard.readText()), { timeout: 8_000 }).toContain('欢迎使用 Quiet');
  });

  test('IE-004 文件夹「+」›「导入」›「Markdown 文件」导入 .md 文档', async ({ page }) => {
    await openApp(page);
    await importThrough(page, /导入 Markdown 文件/, { name: 'imported-note.md', mimeType: 'text/markdown', buffer: Buffer.from('# 导入标题\n\n导入正文内容\n', 'utf8') });
    await expect(page.locator('.q-root > .q-blocks').first()).toContainText('导入正文内容', { timeout: 15_000 });
    await ensureSidebar(page);
    await expect(page.getByTestId('tree')).toContainText('imported-note');
  });

  test('IE-005 导入纯文本（.txt）文件为文档', async ({ page }) => {
    await openApp(page);
    // transfer.rs: .txt is among the Markdown extensions, imported as a Markdown page
    await importThrough(page, /导入 Markdown 文件/, { name: 'plain.txt', mimeType: 'text/plain', buffer: Buffer.from('纯文本导入测试内容', 'utf8') });
    await expect(page.locator('.q-root > .q-blocks').first()).toContainText('纯文本导入测试内容', { timeout: 15_000 });
  });

  test('IE-006 导入飞书 DocxXML（.xml）文件并保留富文本结构', async ({ page }) => {
    await openApp(page);
    const xml = '<title>结构导入</title>\n<h1>一级标题</h1>\n<p>普通 <b>加粗</b> 段落</p>\n<ul><li>列表一</li><li>列表二</li></ul>\n<callout emoji="💡" background-color="light-orange" border-color="orange"><p>高亮块内容</p></callout>\n';
    await importThrough(page, /导入 DocxXML/, { name: '结构导入.xml', mimeType: 'application/xml', buffer: Buffer.from(xml, 'utf8') });
    const body = page.locator('.q-root > .q-blocks').first();
    await expect(body).toContainText('一级标题', { timeout: 15_000 });
    await expect(body).toContainText('列表二');
    await expect(body).toContainText('高亮块内容');
    await expect(body.locator('.q-b, b, strong').filter({ hasText: '加粗' }).first()).toBeVisible();
  });

  test('IE-007 导入 CSV 文件新建数据库（从 CSV 新建数据库）并自动推断列类型', async ({ page }) => {
    await openApp(page);
    await importThrough(page, /CSV/, { name: 'books.csv', mimeType: 'text/csv', buffer: Buffer.from('书名,评分\n三体,5\n流浪地球,4\n', 'utf8') });
    await expect(page.locator('body')).toContainText('三体', { timeout: 15_000 });
  });

  test('IE-008 数据库导出为带 UTF-8 BOM 的 CSV 文件', async ({ page }) => {
    await openApp(page);
    await openDoc(page, '阅读清单', false);
    // table/menus.rs more_menu: 导出为 CSV is the table's own "…" (its toolbar), not the page's
    const more = page.getByTestId('table-more').first();
    await expect(more).toBeVisible({ timeout: 15_000 });
    await more.click();
    const dl = page.waitForEvent('download', { timeout: 8_000 });
    await page.getByRole('menuitem', { name: /导出为 CSV/ }).first().click();
    const file = await dl;
    expect(file.suggestedFilename()).toMatch(/\.csv$/i);
    const bytes = readFileSync(await file.path());
    expect([...bytes.subarray(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
  });

  /** The board's ⋯ while Excalidraw is still settling (it takes the focus as it starts, closing a menu just opened): again until it stays. */
  async function boardMore(page: Page) {
    for (let i = 0; i < 4; i++) {
      await openDocMore(page);
      if (await page.getByRole('menuitem', { name: /^导出$/ }).first().waitFor({ state: 'visible', timeout: 1500 }).then(() => true, () => false)) return;
      await page.keyboard.press('Escape').catch(() => {});
    }
  }

  test('IE-009 画板导出为 SVG 与 .excalidraw 文件', async ({ page }) => {
    test.setTimeout(60_000);
    await openApp(page);
    await openDoc(page, '规划一次旅行', false);
    await page.locator('[data-board-editor] canvas').first().waitFor({ state: 'visible', timeout: 20_000 });
    await boardMore(page);
    await openSubmenu(page, /^导出$/);
    const dl = page.waitForEvent('download', { timeout: 8_000 });
    await page.getByRole('menuitem', { name: /^Excalidraw$/ }).first().click();
    const file = await dl;
    expect(file.suggestedFilename()).toBe('规划一次旅行.excalidraw');
    const scene = JSON.parse(readFileSync(await file.path(), 'utf8'));
    expect(scene.type).toBe('excalidraw');
    expect(scene.elements.length).toBeGreaterThan(0);
    // PNG / SVG…: Excalidraw's own 导出图片 (board/chrome/export.rs `open`)
    await boardMore(page);
    await openSubmenu(page, /^导出$/);
    await page.getByRole('menuitem', { name: /PNG \/ SVG/ }).first().click();
    await expect(page.locator('.ImageExportModal')).toBeVisible({ timeout: 8_000 });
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

  /** A vault-like folder on disk for 导入文件夹… (webkitdirectory). */
  function vault() {
    const root = join(mkdtempSync(join(tmpdir(), 'quiet-e2e-')), '导入仓库');
    for (const d of ['', 'sub', '.obsidian', 'node_modules/pkg']) mkdirSync(join(root, d), { recursive: true });
    writeFileSync(join(root, '首页.md'), '# 首页\n\n见 [[第二页]]。\n\n![[图.png]]\n');
    writeFileSync(join(root, 'sub', '第二页.md'), '第二页的内容\n');
    writeFileSync(join(root, '图.png'), Buffer.from(TINY_PNG_BASE64, 'base64'));
    writeFileSync(join(root, '.obsidian', '隐藏.md'), '不该导入\n');
    writeFileSync(join(root, 'node_modules', 'pkg', '依赖.md'), '不该导入\n');
    return root;
  }

  test('IE-014 导入文件夹（批量导入目录内 Markdown 与图片，跳过隐藏目录与 node_modules）', async ({ page }) => {
    test.skip(isPhone(page), '手机浏览器没有选文件夹');
    await openApp(page);
    await importThrough(page, /导入文件夹/, vault());
    await ensureSidebar(page);
    const tree = page.getByTestId('tree');
    await expect(tree).toContainText('导入仓库', { timeout: 20_000 });
    // transfer.rs opens the folder it made: its page lists what came in, the hidden and node_modules ones left out
    const main = page.getByRole('main');
    await expect(main).toContainText('首页', { timeout: 15_000 });
    await expect(main).not.toContainText('隐藏');
    await expect(main).not.toContainText('依赖');
  });

  test('IE-015 导入思源笔记 .sy.zip 导出包（含数据库转换与导入报告）', async ({ page }) => {
    await openApp(page);
    await importThrough(page, /思源笔记/, { name: '读书笔记.sy.zip', mimeType: 'application/zip', buffer: syZip() });
    // siyuan.rs: 一个笔记本成一个文件夹；有换了形式的内容就在里面建「思源笔记导入报告」并打开它
    await expect(page.getByText(/已复制 3 篇思源笔记文档/).first()).toBeVisible({ timeout: 30_000 });
    const main = page.getByRole('main');
    await expect(main).toContainText('思源笔记导入报告', { timeout: 15_000 });
    // 数据库：和桌面一样成数据表（库 Worker 里的 SQLite 写 .sqlite），不是静态表格
    await expect(main).toContainText('导入成数据表的数据库');
    await expect(main).not.toContainText('转成静态表格的数据库');
    await expect(main).toContainText('书单');
    await ensureSidebar(page);
    await expect(page.getByTestId('tree')).toContainText('读书笔记');
    // the page that showed it shows the 数据表 itself (the table package's grid, its file read back)
    await openDoc(page, '引用与嵌入');
    await expect(page.getByRole('main').getByTestId('table-grid').first()).toBeVisible({ timeout: 15_000 });
    await expect(page.getByRole('main').getByTestId('table-grid').first()).toContainText('三体');
  });

  test('IE-016 导入 Obsidian 仓库保留 [[双链]] 与附件路径', async ({ page }) => {
    test.skip(isPhone(page), '手机浏览器没有选文件夹');
    await openApp(page);
    await importThrough(page, /导入文件夹/, vault());
    // transfer.rs opens the folder it made: its page has 首页's card
    await page.getByRole('main').getByText('首页', { exact: true }).first().click();
    await page.locator('.q-root').first().waitFor({ state: 'visible', timeout: 15_000 });
    const body = page.locator('.q-root > .q-blocks').first();
    // the picture came along into the library (`![[图.png]]` → the page's own copy) and shows
    await expect(body.locator('img').first()).toBeVisible({ timeout: 15_000 });
    await expect(body).toContainText('第二页');
  });
});
