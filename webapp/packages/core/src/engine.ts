// The contract (./index.ts) over the wasm build of crates/web-core (scripts/build-wasm.sh). JSON
// crosses the boundary; ids are plain numbers (fdl_core counts them up from 1, far below 2^53).
// Offsets are UTF-16 on this side: the Rust side converts every one.
import init, * as w from "#core";
import type { BlockId, Change, Copied, DocSession, Engine, Extra, Op, RenderBlock, Selection, Span } from "./index";

/** 设置 › 编辑: how typing behaves (`editor::core::Typing`). */
export interface Typing {
  mdShortcuts?: boolean; autoPair?: boolean; smartPunct?: boolean; calc?: boolean;
  /** 2 or 4 spaces, or 0 for a tab, in code blocks. */
  codeIndent?: 0 | 2 | 4;
  backspaceToTitle?: boolean;
  /** 中英文之间自动加空格. */
  cjkSpacing?: boolean;
}

/** What a session offers beyond the contract (proposed to L0 for index.ts). */
export interface DocSessionExt extends DocSession {
  /** The front matter's YAML (属性), null when the page has no say. */
  props(): string | null;
  extra(): Extra;
  setTyping(t: Typing): void;
  /** The word round `offset` (double-click), in UTF-16 offsets; UAX #29, so a run of 汉字 is
   *  one word a character: use `wordAt` from ./segment for Chinese and Japanese. */
  wordAt(block: BlockId, offset: number): [number, number] | null;
  /** The document as DocxXML whatever its file is: what `Library.saveDoc` takes. */
  docxml(): string;
}

export interface EngineExt extends Engine {
  open(bytes: Uint8Array, kind: "xml" | "md", name: string): DocSessionExt;
  /** Fetch a language's strings for `strings` (zh needs none: the keys are its text). */
  loadStrings(lang: string): Promise<Record<string, string>>;
  /** The raw bindings: the library (in a Worker), boards, exports, 数据表. */
  readonly wasm: typeof w;
}

class Session implements DocSessionExt {
  private s: w.DocSession;
  constructor(s: w.DocSession) { this.s = s }
  title(): Span[] { return JSON.parse(this.s.title()) }
  icon(): string | null { return this.s.icon() ?? null }
  cover(): string | null { const c = JSON.parse(this.s.cover()); return c ? c.src : null }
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
  /** 评论: the threads (L3 proposal for the contract). */
  threads(): unknown[] { return JSON.parse(this.s.threads()) }
  units(): BlockId[] { return Array.from(this.s.units()) }
  generation(): number { return this.s.generation() }
  serialize(): Uint8Array { return this.s.serialize() }
  docxml(): string { return this.s.docxml() }
  receive(bytes: Uint8Array): Change { return JSON.parse(this.s.receive(bytes)) }
  setTyping(t: Typing): void { this.s.setTyping(JSON.stringify(t)) }
  wordAt(block: BlockId, offset: number): [number, number] | null { return JSON.parse(this.s.wordAt(block, offset)) }
  dispose(): void { this.s.free() }
}

const strings = new Map<string, Record<string, string>>([["zh", {}]]);

export interface LoadOptions {
  /** The wasm: a URL, its bytes or a compiled module (Node, tests); default: beside the glue. */
  wasm?: URL | string | BufferSource | WebAssembly.Module;
  /** Where `<lang>.json` are (scripts/l10n.py), or how to get one; default: wasm/l10n/ beside the glue. */
  l10n?: URL | string | ((lang: string) => Promise<Record<string, string>>);
  /** A language to have ready for `strings` from the start. */
  lang?: string;
}

let ready: Promise<unknown> | null = null;

export async function loadEngine(opts: LoadOptions = {}): Promise<EngineExt> {
  ready ??= opts.wasm ? init({ module_or_path: opts.wasm }) : init();
  await ready;
  const base = opts.l10n ?? new URL("../wasm/l10n/", import.meta.url);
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
    wasm: w,
  };
  if (opts.lang) await engine.loadStrings(opts.lang);
  return engine;
}

/** `strings` looked up with the desktop's fallback: the language, then English, then the key. */
export function tr(table: Record<string, string>, zh: string, en?: Record<string, string>): string {
  return table[zh] ?? en?.[zh] ?? zh;
}
