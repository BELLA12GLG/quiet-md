// The engine's demo: all-blocks.xml opened in the wasm engine and drawn from RenderBlocks, rough on
// purpose (the real view is L2's). Typing (an input method too, through a hidden textarea), Enter,
// ⇧Enter, Backspace, Delete, Tab, arrows, ⌘Z / ⇧⌘Z, ⌘B / ⌘I / ⌘U, ⌘A go to the engine as Ops;
// each Change is logged beside the page and the page redrawn from the engine.
import init, { openDoc } from "../wasm/quiet_core.js";

const $ = (id) => document.getElementById(id);
const docEl = $("doc"), ime = $("ime"), log = $("log");
const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

await init();
const t0 = performance.now();
const xml = new Uint8Array(await (await fetch("/fixture.xml")).arrayBuffer());
const params = new URLSearchParams(location.search);
const s = openDoc(xml, "xml", "all-blocks");
const opened = performance.now() - t0;
const J = (x) => JSON.parse(x);
const block = (id) => J(s.block(id));

function exec(op) {
  const c = J(s.exec(JSON.stringify(op)));
  const line = document.createElement("pre");
  line.textContent = `${op.op}${op.text ? ` ${JSON.stringify(op.text)}` : ""} → ${JSON.stringify({ blocks: c.blocks, removed: c.removed, structure: c.structure, head: c.selection.head, gen: c.generation })}`;
  log.prepend(line);
  while (log.childNodes.length > 12) log.lastChild.remove();
  render();
  return c;
}

// ---- drawing

const units = () => Array.from(s.units());
function ordered(sel) {
  const us = units(), a = us.indexOf(sel.anchor.block), h = us.indexOf(sel.head.block);
  return a < h || (a === h && sel.anchor.offset <= sel.head.offset) ? [sel.anchor, sel.head, a, h] : [sel.head, sel.anchor, h, a];
}

function spansHtml(id, spans, sel, ord) {
  const us = units(), ui = us.indexOf(id);
  const collapsed = sel.anchor.block === sel.head.block && sel.anchor.offset === sel.head.offset;
  let [from, to] = [0, 0];
  if (!collapsed && ui >= ord[2] && ui <= ord[3]) { from = ui === ord[2] ? ord[0].offset : 0; to = ui === ord[3] ? ord[1].offset : 1e9; }
  const caret = collapsed && sel.head.block === id ? sel.head.offset : -1;
  let out = "", at = 0;
  const piece = (text, m, o) => {
    if (m.inline) {
      const i = m.inline;
      const label = i.t === "equation" ? `<span class="eq">${esc(i.latex)}</span>` : i.t === "button" ? `<span class="chip">⏵ ${esc(i.text)}</span>` : i.t === "reminder" ? `<span class="chip">⏰ ${new Date(i.expire).toLocaleDateString()}</span>`
        : i.t === "docLink" ? `<span class="chip">@${esc(i.title)}</span>` : i.t === "file" ? `<span class="chip">📎 ${esc(i.file.name)}</span>` : i.t === "footnote" ? `<sup>[${esc(i.id)}]</sup>` : `<span class="chip">${esc(i.tag)}</span>`;
      return `<span data-o="${o}" data-len="1">${label}</span>`;
    }
    let h = esc(text);
    if (m.code) h = `<code class="ic">${h}</code>`;
    if (m.bold) h = `<b>${h}</b>`; if (m.italic) h = `<i>${h}</i>`; if (m.underline) h = `<u>${h}</u>`; if (m.strike) h = `<s>${h}</s>`;
    const cls = [m.color && `c-${m.color.replace(/^(light|medium|deep)-/, "")}`, m.bg && `bg-${m.bg}`].filter(Boolean).join(" ");
    if (cls) h = `<span class="${cls}">${h}</span>`;
    if (m.link) h = `<a href="${esc(m.link)}" onclick="return false">${h}</a>`;
    return `<span data-o="${o}">${h}</span>`;
  };
  for (const sp of spans) {
    const len = sp.text.length;
    // Cut the span where the caret or the selection's ends fall.
    const cuts = [0, len, caret - at, from - at, to - at].filter((x) => x > 0 && x < len).sort((a, b) => a - b);
    const bounds = [0, ...new Set(cuts), len];
    for (let k = 0; k + 1 < bounds.length; k++) {
      const [a, b] = [bounds[k], bounds[k + 1]];
      if (at + a === caret) out += `<span class="caret"></span>`;
      const p = piece(sp.text.slice(a, b), sp.marks, at + a);
      out += at + a >= from && at + b <= to && from < to ? `<span class="sel">${p}</span>` : p;
    }
    at += len;
  }
  if (caret === at) out += `<span class="caret"></span>`;
  return out || "&#8203;";
}

function draw(id, sel, ord, depth, num) {
  const b = block(id), k = b.kind, t = k.t;
  const text = () => `<span class="t" data-id="${id}">${spansHtml(id, b.spans, sel, ord)}</span>`;
  const kids = () => b.children.length && !b.folded ? `<div class="kids">${list(b.children, sel, ord, depth + 1)}</div>` : "";
  const style = `${b.align !== "left" ? `text-align:${b.align};` : ""}`;
  const extra = J(s.extra());
  const bsel = extra && extra.blocks && extra.blocks.includes(id) ? " bsel" : "";
  const wrap = (cls, inner) => `<div class="b ${cls}${bsel}${b.bg ? ` bg-${b.bg}` : ""}" style="${style}" data-block="${id}">${inner}</div>`;
  switch (t) {
    case "text": return wrap("p", text()) + kids();
    case "heading": return wrap(`h${k.level}`, text()) + kids();
    case "bullet": return wrap("li", `<span class="mark">${["•", "◦", "▪"][depth % 3]}</span>${text()}`) + kids();
    case "ordered": return wrap("li", `<span class="mark">${num}.</span>${text()}`) + kids();
    case "todo": return wrap(`todo${k.done ? " done" : ""}`, `<span class="mark">${k.done ? "☑" : "☐"}</span>${text()}`) + kids();
    case "code": return wrap("code", text());
    case "quote": return wrap("quote", list(b.children, sel, ord, depth));
    case "callout": return wrap("callout", `<span class="emoji">${esc(k.emoji)}</span>${list(b.children, sel, ord, depth)}`);
    case "divider": return `<hr data-block="${id}">`;
    case "grid": return wrap("grid", b.children.map((c) => `<div class="col">${list(block(c).children, sel, ord, depth)}</div>`).join(""));
    case "table": return `<table data-block="${id}">${k.rows.map((r) => `<tr>${r.filter((c) => c.colspan).map((c) => `<td colspan="${c.colspan}" rowspan="${c.rowspan}">${list(c.blocks, sel, ord, depth)}</td>`).join("")}</tr>`).join("")}</table>`;
    case "image": return wrap("atom", `🖼 图片 ${esc(k.src)}${k.caption ? ` · ${esc(k.caption)}` : ""}`);
    case "board": return wrap("atom", `🎨 画板 · ${JSON.parse(k.scene).elements.length} 个元素 · 高 ${k.height}`);
    case "dataTable": return wrap("atom", `▦ 数据表 ${esc(k.src)}`);
    case "file": return wrap("atom", `📎 ${esc(k.file.name)}`);
    case "countdown": return wrap("atom", `⏱ 倒计时`);
    case "subPageList": return wrap("atom", `子页面列表`);
    default: return wrap("atom", `‹${esc(k.tag ?? t)}› ${esc(k.summary ?? "")}`);
  }
}

function list(ids, sel, ord, depth) {
  let n = 0;
  return ids.map((id) => { const t = block(id).kind; n = t.t === "ordered" ? (t.seq ?? n + 1) : 0; return draw(id, sel, ord, depth, n); }).join("");
}

function render() {
  const sel = J(s.selection()), ord = ordered(sel);
  docEl.innerHTML = `<h1 class="title b" data-block="0"><span class="t" data-id="0">${spansHtml(0, J(s.title()), sel, ord)}</span></h1>` + list(Array.from(s.roots()), sel, ord, 0);
  $("gen").textContent = `generation ${s.generation()}`;
}

// ---- input

const caretAt = (id, offset) => exec({ op: "select", selection: { anchor: { block: id, offset }, head: { block: id, offset } } });

docEl.addEventListener("mousedown", (e) => {
  e.preventDefault();
  ime.focus({ preventScroll: true });
  const r = document.caretRangeFromPoint(e.clientX, e.clientY);
  let el = r && (r.startContainer.nodeType === 3 ? r.startContainer.parentElement : r.startContainer);
  const seg = el && el.closest("[data-o]"), host = el && el.closest("[data-id]");
  if (host && seg) {
    const o = Number(seg.dataset.o) + (seg.dataset.len ? (r.startOffset > 0 ? 1 : 0) : r.startOffset);
    caretAt(Number(host.dataset.id), o);
  } else if (host) caretAt(Number(host.dataset.id), 0);
  else {
    const b = el && el.closest("[data-block]");
    if (b) exec({ op: "select", selection: J(s.selection()), extra: { blocks: [Number(b.dataset.block)] } });
  }
});

const seg = new Intl.Segmenter(undefined, { granularity: "grapheme" });
const textOf = (id) => block(id).spans.map((x) => x.text).join("");
function arrow(dir) {
  const sel = J(s.selection()), h = sel.head, us = units(), i = us.indexOf(h.block);
  const t = h.block === 0 ? J(s.title()).map((x) => x.text).join("") : textOf(h.block);
  if (dir === "left") {
    if (h.offset > 0) { let at = 0; for (const g of seg.segment(t)) { if (g.index >= h.offset) break; at = g.index; } return caretAt(h.block, at); }
    if (i > 0) { const p = us[i - 1]; return caretAt(p, p === 0 ? 0 : textOf(p).length); }
  } else if (dir === "right") {
    if (h.offset < t.length) { for (const g of seg.segment(t)) if (g.index + g.segment.length > h.offset) return caretAt(h.block, g.index + g.segment.length); }
    if (i + 1 < us.length) return caretAt(us[i + 1], 0);
  } else {
    const j = dir === "up" ? i - 1 : i + 1;
    if (j >= 0 && j < us.length) { const n = us[j]; return caretAt(n, Math.min(h.offset, n === 0 ? 0 : textOf(n).length)); }
  }
}

ime.addEventListener("keydown", (e) => {
  if (e.isComposing) return;
  const mod = e.metaKey || e.ctrlKey;
  const k = e.key;
  let op = null;
  if (k === "Enter") op = { op: e.shiftKey ? "softBreak" : "enter" };
  else if (k === "Backspace") op = { op: e.altKey ? "deleteWordBack" : mod ? "deleteToStart" : "backspace" };
  else if (k === "Delete") op = { op: "deleteForward" };
  else if (k === "Tab") op = { op: e.shiftKey ? "outdent" : "indent" };
  else if (mod && k.toLowerCase() === "z") op = { op: e.shiftKey ? "redo" : "undo" };
  else if (mod && k === "b") op = { op: "toggleMark", mark: "bold" };
  else if (mod && k === "i") op = { op: "toggleMark", mark: "italic" };
  else if (mod && k === "u") op = { op: "toggleMark", mark: "underline" };
  else if (mod && k === "a") op = { op: "selectAll" };
  else if (k.startsWith("Arrow")) { e.preventDefault(); return arrow(k.slice(5).toLowerCase()); }
  if (op) { e.preventDefault(); exec(op); }
});
ime.addEventListener("input", (e) => { if (e.isComposing) return; if (ime.value) exec({ op: "insertText", text: ime.value }); ime.value = ""; });
ime.addEventListener("compositionend", (e) => { if (e.data) exec({ op: "insertText", text: e.data }); ime.value = ""; });
docEl.addEventListener("focus", () => ime.focus({ preventScroll: true }));

render();
$("info").textContent = `all-blocks.xml · ${document.querySelectorAll("[data-block]").length} 个块 · 打开 ${opened.toFixed(1)} ms`;
window.engine = { s, exec, render };
if (params.has("focus")) ime.focus();
