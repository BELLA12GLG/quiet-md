// The contract (./index.ts) over the wasm build of crates/web-core (scripts/build-wasm.sh). JSON
// crosses the boundary; ids are plain numbers (fdl_core counts them up from 1, far below 2^53).
// Offsets are UTF-16 on this side: the Rust side converts every one.
import init, * as w from "#core";
import type { BlockId, Change, Copied, DocSession, Engine, Extra, Op, RenderBlock, Selection, Span, Thread, Typing } from "./index";

export type { Typing } from "./index";

/** The contract's session and engine; the engine also hands out the raw bindings (the library in a
 *  Worker, boards, exports, 数据表). */
export type DocSessionExt = DocSession;
export interface EngineExt extends Engine {
  readonly wasm: typeof w;
}

class Session implements DocSession {
  private s: w.DocSession;
  constructor(s: w.DocSession) { this.s = s }
  title(): Span[] { return JSON.parse(this.s.title()) }
  icon(): string | null { return this.s.icon() ?? null }
  cover(): string | null { const c = JSON.parse(this.s.cover()); return c ? c.src : null }
  coverAt(): { src: string; x: number; y: number } | null { return JSON.parse(this.s.cover()) }
  props(): string | null { return this.s.props() ?? null }
  roots(): BlockId[] { return Array.from(this.s.roots()) }
  block(id: BlockId): RenderBlock {
    const b = JSON.parse(this.s.block(id));
    if (!b) throw new Error(`no block ${id}`);
    return b;
  }
  selection(): Selection { return JSON.parse(this.s.selection()) }
  extra(): Extra { return JSON.parse(this.s.extra()) }
  exec(op: Op): Change { return JSON.parse(this.s.exec(JSON.stringify(op))) }
  copy(): Copied | null { return JSON.parse(this.s.copy()) }
  threads(): Thread[] { return JSON.parse(this.s.threads()) }
  units(): BlockId[] { return Array.from(this.s.units()) }
  generation(): number { return this.s.generation() }
  serialize(): Uint8Array { return this.s.serialize() }
  docxml(): string { return this.s.docxml() }
  saved(xml: string): void { this.s.saved(xml) }
  stats() { return JSON.parse(this.s.stats()) }
  bodyHit(term: string, line?: string | null, nth = 0) { return JSON.parse(this.s.bodyHit(term, line ?? "", nth)) }
  receive(bytes: Uint8Array): Change { return JSON.parse(this.s.receive(bytes)) }
  setTyping(t: Typing): void { this.s.setTyping(JSON.stringify(t)) }
  wordAt(block: BlockId, offset: number): [number, number] | null { return JSON.parse(this.s.wordAt(block, offset)) }
  vimVisualRange(block: BlockId): [number, number] | null { return JSON.parse(this.s.vimVisualRange(block)) }
  dispose(): void { this.s.free() }
}

const strings = new Map<string, Record<string, string>>([["zh", {}]]);

export interface LoadOptions {
  /** The wasm: a URL, its bytes or a compiled module (Node, tests); default: beside the glue. */
  wasm?: URL | string | BufferSource | WebAssembly.Module;
  /** A language's strings: a function (the app passes @quiet/ui/i18n's `strings`), or a URL of
   *  `<lang>.json` files; default: none (every language shows the Chinese source). */
  l10n?: URL | string | ((lang: string) => Promise<Record<string, string>>);
  /** A language to have ready for `strings` from the start. */
  lang?: string;
}

let ready: Promise<unknown> | null = null;

export async function loadEngine(opts: LoadOptions = {}): Promise<EngineExt> {
  ready ??= opts.wasm ? init({ module_or_path: opts.wasm }) : init();
  await ready;
  const base = opts.l10n ?? (async () => ({}));
  const engine: EngineExt = {
    open(bytes, kind, name) { return new Session(w.openDoc(bytes, kind, name)) },
    strings(lang) {
      const s = strings.get(lang);
      if (!s) throw new Error(`strings for ${lang} not loaded: await loadStrings("${lang}") first`);
      return s;
    },
    async loadStrings(lang) {
      const have = strings.get(lang);
      if (have) return have;
      let s: Record<string, string>;
      if (typeof base === "function") s = await base(lang);
      else {
        const r = await fetch(new URL(`${lang}.json`, base));
        if (!r.ok) throw new Error(`strings for ${lang}: ${r.status}`);
        s = await r.json();
      }
      strings.set(lang, s);
      return s;
    },
    highlight(code, lang) { return JSON.parse(w.highlight(code, lang)) },
    colorPalette() { return JSON.parse(w.colorPalette()) },
    customColor(input) { return w.customColor(input) ?? null },
    propsParse(yaml) { return JSON.parse(w.propsParse(yaml)) },
    propsSet(yaml, key, value) { return w.propsSet(yaml, key, JSON.stringify(value)) },
    propsRemove(yaml, key) { return w.propsRemove(yaml, key) },
    propsRename(yaml, from, to) { return w.propsRename(yaml, from, to) },
    propsMove(yaml, key, to) { return w.propsMove(yaml, key, to) },
    propsFreeKey(yaml, base) { return w.propsFreeKey(yaml, base) },
    toMarkdown(bytes, kind, name) { return w.toMarkdown(bytes, kind, name) },
    exportMarkdown(bytes, kind, name, assets, library) { return JSON.parse(w.exportMarkdown(bytes, kind, name, assets, library)) },
    markdownToDocxml(md) { return w.markdownToDocxml(md) },
    wasm: w,
  };
  if (opts.lang) await engine.loadStrings(opts.lang);
  return engine;
}

/** `strings` looked up with the desktop's fallback: the language, then English, then the key. */
export function tr(table: Record<string, string>, zh: string, en?: Record<string, string>): string {
  return table[zh] ?? en?.[zh] ?? zh;
}
