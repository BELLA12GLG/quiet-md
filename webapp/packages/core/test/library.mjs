// The library build (quiet_library) in Node, as the Worker runs it: a library in the in-memory
// file system, a page opened for the editor as DocxXML, edited in a session, saved back.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
const here = (p) => fileURLToPath(new URL(p, import.meta.url));
const { loadLibrary, Library } = await import("../src/library.ts");
const w = await loadLibrary(readFileSync(here("../wasm/quiet_library_bg.wasm")));

const lib = Library.open("/lib");
const id = lib.create("doc", "第一篇");
const opened = lib.openDoc(id);
assert.equal(opened.markdown, false);
const { engine } = await import("./load.mjs");
const s = engine.open(new TextEncoder().encode(opened.docxml), "xml", "第一篇");
const p = s.roots()[0];
s.exec({ op: "select", selection: { anchor: { block: p, offset: 0 }, head: { block: p, offset: 0 } } });
s.exec({ op: "insertText", text: "正文里的词😀" });
lib.saveDoc(id, s.docxml());
assert.equal(lib.search("正文")[0].id, id);
const md = lib.create("md", "笔记");
assert.equal(lib.openDoc(md).markdown, true);
const folder = lib.create("folder", "资料");
lib.move(id, folder);
lib.pin(id, true);
lib.rename(id, "改名了");
const e = lib.list().find((e) => e.id === id);
assert.equal(e.title, "改名了");
assert.equal(e.pinned, true);
// The files it wrote are in the in-memory file system, for the backend to put in OPFS.
const names = Library.readDir("/lib");
assert.ok(names.some((n) => n.endsWith(".md")), names.join(", "));
lib.trash(md);
assert.equal(lib.listTrash()[0].id, md);
lib.restore(md);
console.log(`library: ${lib.list().length} entries, create / open / save / search / move / pin / rename / trash / restore pass`);

// Files left in OPFS: read through quietRead when used, the key carried along by a move.
const stored = new Map([["/opfs-test/big.bin", new Uint8Array([1, 2, 3])]]);
globalThis.quietRead = (key) => stored.get(key) ?? null;
Library.setLoader();
Library.seedBacked("/opfs-test/big.bin", 3, Date.now());
assert.equal(Library.backingKey("/opfs-test/big.bin"), "/opfs-test/big.bin");
assert.deepEqual(Array.from(Library.read("/opfs-test/big.bin")), [1, 2, 3]);
Library.write("/opfs-test/mem.bin", new Uint8Array([9, 9]));
assert.equal(Library.evict("/opfs-test/mem.bin", 2), true);
assert.equal(Library.backingKey("/opfs-test/mem.bin"), "/opfs-test/mem.bin");
console.log("library: lazy files from OPFS pass");

// A drop reorders and numbers the top level; another top-level folder takes a page; 保存当前版本; 未命名.
const other = Library.open("/lib2");
const [a, b] = [lib.create("doc", "甲"), lib.create("doc", "乙")];
lib.move(b, null, a);
const top = lib.list().filter((e) => !e.parent && e.order > 0).sort((x, y) => x.order - y.order).map((e) => e.title);
assert.ok(top.indexOf("乙") < top.indexOf("甲"), top.join(","));
assert.ok(lib.list().find((e) => e.id === a).modified > 1e12, "milliseconds");
const inbox = other.create("folder", "收件");
lib.moveAcross(other, a, inbox);
assert.equal(other.list().find((e) => e.id === a)?.parent, inbox);
assert.ok(!lib.list().some((e) => e.id === a));
assert.equal(other.saveVersion(a), true);
assert.equal(other.saveVersion(a), false);
Library.setUntitled("Untitled");
const u = other.create("md", "");
assert.equal(other.list().find((e) => e.id === u).path, "Untitled.md");
Library.setUntitled("未命名文档");
console.log("library: reorder / move across top-level folders / saveVersion / untitled pass");

// 导入思源笔记 in the Worker as on the desktop: a database becomes a 数据表 (a .sqlite file through
// SQLite in wasm, which the table package then opens), not a static table. core's fixture
// notebook, packed as a .sy.zip the way the native test (web-core tests.rs) packs it.
{
  const { execFileSync } = await import("node:child_process");
  const { mkdtempSync, mkdirSync, cpSync, rmSync } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const data = here("../../../../crates/core/tests/fixtures/siyuan/data");
  const tmp = mkdtempSync(join(tmpdir(), "quiet-siyuan-"));
  const nb = join(tmp, "读书笔记");
  mkdirSync(nb);
  cpSync(join(data, "20240101000000-nbnotes"), nb, { recursive: true });
  cpSync(join(data, "assets"), join(nb, "assets"), { recursive: true });
  cpSync(join(data, "storage"), join(nb, "storage"), { recursive: true });
  execFileSync("zip", ["-qr", "x.sy.zip", "读书笔记"], { cwd: tmp });
  const zip = new Uint8Array(readFileSync(join(tmp, "x.sy.zip")));
  rmSync(tmp, { recursive: true, force: true });
  const sy = Library.open("/siyuan");
  const labels = { attributes: "思源笔记属性", block: "块", name: "属性", value: "值", document: "文档", query: "查询：", note: "文档", end: "（结束）", links: "（链接）" };
  const r = sy.importSiyuan(zip, "读书笔记.sy.zip", null, labels, "思源笔记");
  assert.equal(r.docs, 3, JSON.stringify(r));
  assert.equal(r.tables.length, 1, JSON.stringify(r));
  const walk = (d) => Library.readDir(d).flatMap((n) => n.endsWith("/") ? walk(d + "/" + n.slice(0, -1)) : [d + "/" + n]);
  const all = walk("/siyuan");
  const sheet = all.find((p) => p.endsWith(".sqlite"));
  assert.ok(sheet, all.join(", "));
  const loaded = w.tableCall("load", sheet, "{}", new Uint8Array());
  assert.equal(loaded.status, 200, JSON.stringify(loaded.error));
  assert.ok(loaded.body.length > 0);
  const pages = all.filter((p) => p.endsWith(".xml")).map((p) => new TextDecoder().decode(Library.read(p)));
  assert.ok(pages.some((x) => x.includes("<datatable ")), "a page shows the 数据表");
  console.log(`library: 思源 import with ${r.tables.length} 数据表 (${sheet.split("/").pop()}) pass`);
}

// 反向引用: by id through a rename, a line's titles as they are now (web-core tests.rs has the rest)
{
  const bl = Library.open("/backlinks");
  const target = bl.create("doc", "目标");
  const from = bl.create("doc", "引用方");
  bl.saveDoc(from, `<title>引用方</title><p>见 <cite type="doc" doc-id="${target}" file-type="docx">目标</cite></p>`);
  bl.rename(target, "新目标");
  const b = bl.backlinks(target);
  assert.equal(b.length, 1);
  assert.equal(b[0].id, from);
  assert.equal(b[0].snippet, "见 新目标");
  assert.deepEqual(b[0].lines[0].parts[1], { text: "新目标", link: target });
  assert.deepEqual(bl.backlinks(from), []);
  console.log("library: backlinks pass");
}

// 转换为 Markdown / 转换为 Quiet 文档 and 删除 a version (web-core tests.rs has the rest)
{
  const { CONVERT_LOSSES } = await import("../src/library.ts");
  const cv = Library.open("/convert");
  const id = cv.create("doc", "周报");
  cv.saveDoc(id, `<title icon="📝">周报</title><callout><p>提示</p></callout><p><span text-color="red">红</span></p>`);
  const losses = cv.convertLosses(id, true);
  assert.ok(losses.length >= 3, losses.join());
  for (const l of losses) assert.ok(l in CONVERT_LOSSES, `${l} has no words in CONVERT_LOSSES`);
  assert.deepEqual(cv.convert(id, true), { warnings: [] });
  assert.equal(cv.list().find((e) => e.id === id).path, "周报.md");
  cv.convert(id, false);
  const vs = cv.versions(id);
  cv.deleteVersion(id, vs[0].name);
  assert.equal(cv.versions(id).length, vs.length - 1);
  console.log("library: convert / deleteVersion pass");
}

// 设置 › 版本历史 and 导入最新的开始指南 (web-core tests.rs has the rest)
{
  const { readFileSync } = await import("node:fs");
  const h = Library.open("/history");
  assert.equal(h.keepsHistory(), true);
  assert.equal(h.historyLimit(), 20);
  assert.equal(h.setHistoryLimit(99), 30);
  const id = h.create("doc", "页");
  for (let i = 0; i < 5; i++) { h.saveDoc(id, `<title>页</title><p>第 ${i} 稿</p>`); h.saveVersion(id); }
  assert.ok(h.versions(id).length >= 4, JSON.stringify(h.versions(id)));
  assert.equal(h.setHistoryLimit(2), 2);
  assert.ok(h.versions(id).length <= 2, "trimmed at once");
  h.setKeepsHistory(false);
  assert.equal(h.keepsHistory(), false);
  h.setKeepsHistory(true);
  assert.ok(h.historyUsage().count > 0);
  h.clearHistory();
  assert.equal(h.historyUsage().count, 0);
  const bundle = readFileSync(new URL("../../../apps/web/public/guides/zh.bin", import.meta.url));
  const g = h.importGuides(new Uint8Array(bundle), "Quiet 指南");
  assert.equal(h.list().find((e) => e.id === g).title, "Quiet 指南");
  assert.ok(h.list().some((e) => e.parent === g && e.title === "文档"));
  console.log("library: history settings / importGuides pass");
}

// 显示引用列表: the page's refs_hidden
{
  const r = Library.open("/refs");
  const id = r.create("doc", "页");
  assert.equal(r.list().find((e) => e.id === id).refsHidden, false);
  r.setRefsHidden(id, true);
  assert.equal(r.list().find((e) => e.id === id).refsHidden, true);
  console.log("library: refsHidden pass");
}

// 文档信息: times, counts, size and the row's settings
{
  const r = Library.open("/info");
  const id = r.create("doc", "页");
  r.saveDoc(id, "<title>页</title><p>Hello world 你好</p>");
  const i = r.docInfo(id);
  assert.deepEqual([i.words, i.chars, i.row], [5, 13, { hidden: false, created: false, modified: true }]);
  assert.ok(i.size > 0 && i.created > 0 && i.modified > 0);
  r.setInfoRow(id, { hidden: true, created: true, modified: false });
  assert.deepEqual(r.list().find((e) => e.id === id).infoRow, { hidden: true, created: true, modified: false });
  console.log("library: docInfo / setInfoRow pass");
}

// What a sync writes over: kept as a version first (Store::keep_replaced)
{
  const r = Library.open("/synced");
  const id = r.create("doc", "页");
  r.saveDoc(id, "<title>页</title><p>A 在线改</p>");
  const path = "/synced/" + r.list().find((e) => e.id === id).path;
  const n = r.versions(id).length;
  const old = new TextDecoder().decode(Library.read(path));
  assert.equal(r.keepReplaced(path, old), true);
  assert.equal(r.versions(id).length, n + 1);
  assert.match(r.version(id, r.versions(id)[0].name), /A 在线改/);
  assert.equal(r.keepReplaced("/synced/nope.xml", "x"), false);
  console.log("library: keepReplaced pass");
}

// 创建副本, 存为模板, 从模板新建 (the core's folders.rs): a folder whole, links to the copies, placeholders filled
{
  const c = Library.open("/copies");
  const f = c.create("folder", "周报 {{date}}");
  const a = c.create("doc", "甲", f), b = c.create("doc", "乙", f);
  c.saveDoc(a, `<title>甲</title><p>见 <cite type="doc" doc-id="${b}" file-type="docx">乙</cite>，{{星期}}</p>`);
  const kids = (p) => c.list().filter((e) => e.parent === p);
  const d = c.duplicate(f, "周报 副本");
  assert.deepEqual(d.warnings, []);
  const [a2, b2] = ["甲", "乙"].map((t) => kids(d.id).find((e) => e.title === t).id);
  assert.match(c.openDoc(a2).docxml, new RegExp(`doc-id="${b2}"`));
  assert.equal(c.templatesFolder(), null);
  const t = c.saveAsTemplate(f, "模板").id;
  assert.ok(c.templatesFolder());
  assert.deepEqual(c.templates(), [t]);
  const made = c.fromTemplate(t, null, true).id;
  const day = new Date().toLocaleDateString("sv-SE");
  assert.equal(c.list().find((e) => e.id === made).title, `周报 ${day}`);
  const [a3, b3] = ["甲", "乙"].map((x) => kids(made).find((e) => e.title === x).id);
  const xml = c.openDoc(a3).docxml;
  assert.match(xml, new RegExp(`doc-id="${b3}"`));
  assert.match(xml, /星期[一二三四五六日]/);
  assert.throws(() => c.fromTemplate("nope", null, true));
  console.log("library: duplicate / templates pass");
}

// 置顶's order in the library (pins.rs): keys across top-level folders, written each in its own
{
  const p1 = Library.open("/pins1"), p2 = Library.open("/pins2");
  const a = p1.create("doc", "甲"), b = p2.create("doc", "乙");
  p1.pin(a, true);
  const ea = p1.list().find((e) => e.id === a);
  assert.equal(ea.pinOrder, null);
  assert.ok(ea.pinnedAt > 1.7e12, "ms");
  const top = Library.pinTopKey([null]);
  p2.setPinKey(b, top);
  assert.equal(p2.list().find((e) => e.id === b).pinOrder, top);
  const w = Library.pinKeysFor([[`/pins1#${a}`, null], [`/pins2#${b}`, top]]);
  assert.equal(w.length, 1);
  assert.equal(w[0][0], `/pins1#${a}`);
  assert.ok(w[0][1] < top);
  p1.setPinKey(a, w[0][1]);
  assert.equal(p1.list().find((e) => e.id === a).pinOrder, w[0][1]);
  assert.ok(Library.pinTopKey([w[0][1], top]) < w[0][1], "a new pin on top");
  console.log("library: pin order pass");
}

// 搜索 as the desktop's (fdl_core::search), 标签, 在文件夹内置顶
{
  const l = Library.open("/search");
  const a = l.create("doc", "苹果笔记"), b = l.create("md", "Notes");
  l.saveDoc(b, "<title>Notes</title><properties><property name=\"tags\" type=\"list\"><item>读书/科幻</item></property></properties><p>一个苹果</p><p>x</p><p>big 苹果</p>");
  const h = l.search("苹果");
  assert.deepEqual(h.map((x) => [x.id, x.in]), [[a, "title"], [b, "body"]]);
  assert.deepEqual(h[1].hits[0], [2, 4], "the summary runs on: big 苹果 is lit too");
  assert.equal(h[1].lines[0].text, "big 苹果");
  assert.deepEqual(h[1].lines[0].anchor, { term: "苹果", line: "big 苹果", nth: 0 });
  assert.equal(l.search("苹果", 50, { titleOnly: true }).length, 1);
  assert.equal(l.search("#读书")[0].id, b);
  const pages = l.pageTags();
  assert.deepEqual(Library.tagCounts(pages), [{ tag: "读书/科幻", count: 1 }]);
  assert.equal(Library.tagLine(pages, "").chips[0].tag, "读书");
  assert.equal(Library.tagLine(pages, "#科").chips[0].tag, "读书/科幻");
  assert.equal(Library.tagPrefix("#科"), "科");
  assert.equal(Library.tagPrefix("科 "), null);
  assert.equal(Library.pickTag("#科", "读书/科幻"), "tag:读书/科幻 ");
  assert.deepEqual(l.propKeys(), ["tags"]);
  l.setFolderPinned(a, true);
  assert.equal(l.list().find((e) => e.id === a).folderPinned, true);
  console.log("library: search / tags / folderPinned pass");
}

// 瀑布流's pictures: sizes from headers, one left in OPFS read only so far (quietReadHead)
{
  const m = Library.open("/masonry");
  const f = m.create("folder", "相册");
  const png = (w, h) => { const b = new Uint8Array(33); b.set([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]); const v = new DataView(b.buffer); v.setUint32(16, w); v.setUint32(20, h); return b; };
  Library.write("/masonry/相册/a.png", png(30, 10));
  const big = new Uint8Array(500_000); big.set(png(640, 480));
  stored.set("/masonry/相册/kept.png", big);
  const heads = [];
  globalThis.quietReadHead = (key, n) => { heads.push(n); const b = stored.get(key); return b ? b.slice(0, n) : null; };
  Library.setLoader();
  Library.seedBacked("/masonry/相册/kept.png", big.length, Date.now());
  const pics = m.pictures(f, false).sort((a, b) => a.name.localeCompare(b.name));
  assert.deepEqual(pics.map((p) => [p.path, p.w, p.h]), [["相册/a.png", 30, 10], ["相册/kept.png", 640, 480]]);
  assert.deepEqual(heads, [65536], "its head alone");
  assert.equal(Library.backingKey("/masonry/相册/kept.png"), "/masonry/相册/kept.png", "still in OPFS");
  m.pictures(f, false);
  assert.equal(heads.length, 1, "remembered by length and time");
  console.log("library: pictures pass");
}

// 斜杠菜单 › 数据库: a blank table in the assets, not a page
{
  const t = Library.open("/tableasset");
  const src = t.newTableAsset("未命名数据库", "文本");
  assert.match(src, /^\.assets\/[0-9a-f-]{36}\.sqlite$/);
  assert.ok(Library.read(`/tableasset/${src}`)?.length > 0, "written to the vfs");
  assert.equal(t.list().filter((e) => e.kind === "table").length, 0);
  const loaded = w.tableCall("load", `/tableasset/${src}`, "{}", new Uint8Array());
  assert.equal(loaded.status, 200, JSON.stringify(loaded.error));
  assert.ok(new TextDecoder().decode(loaded.body).includes("未命名数据库"));
  console.log("library: newTableAsset pass");
}
