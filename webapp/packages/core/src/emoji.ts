// The emoji pickers' data and logic, as the desktop's (src/editor/emoji.rs): 分类, 搜索, 最近 (常用) and
// 随机, all off fdl_core's emoji.tsv. The data isn't in the engine's wasm: scripts/build-emoji.mjs turns
// the table into wasm/emoji.json beside it (build-wasm.sh does), a static file the bundler hashes, fetched
// the first time a picker opens:
//
//   import { loadEmoji, emojiState } from "@quiet/core/emoji";
//   const e = await loadEmoji();          // once; later calls give the same data
//   e.category(0); e.search("猫"); e.frequent(emojiState()); e.randomPick(); e.byId("heart")
//   e.addFrequent(emojiState(), "cat");   // a pick: 最近 remembers it (this browser's localStorage)
//
// No skin tones: the desktop's pickers have none. `hidden`: emoji this browser's fonts can't draw, left
// out as the desktop leaves out what its fonts lack (#687); the caller finds them, if it does.

export interface Emoji {
  /** Index into CATEGORIES. */
  cat: number;
  id: string;
  char: string;
  /** The tooltip's name (中文). */
  name: string;
  /** Its English name. */
  en: string;
  /** `,id,name words,keywords,emoticons`, lowercase. */
  search: string;
}

/** Picker sections after 最近, in this order (no flags). */
export const CATEGORIES = ["表情符号", "动物", "食物", "活动", "地点", "物件", "符号"] as const;
/** Emoji per row in the picker. */
export const PER_LINE = 11;
const MAX_RESULTS = 90;

/** The starting 最近 row, scored `PER_LINE - i` until something is picked. */
const DEFAULT_FREQUENT = ["+1", "grinning", "kissing_heart", "heart_eyes", "laughing", "stuck_out_tongue_winking_eye", "sweat_smile", "joy", "scream", "disappointed", "unamused", "weary", "sob", "sunglasses", "heart"];
/** `ccm_docx_random_pick_emoji_blocklist`: never drawn by 随机. */
const RANDOM_BLOCKLIST = new Set(["dizzy_face", "rage", "angry", "face_with_symbols_on_mouth", "mask", "nauseated_face", "face_vomiting", "smiling_imp", "imp", "japanese_ogre", "japanese_goblin", "skull_and_crossbones", "middle_finger", "anger", "bomb", "hocho", "crossed_swords", "gun", "coffin", "funeral_urn", "right_anger_bubble", "face_with_head_bandage", "face_with_thermometer", "persevere", "disappointed_relieved", "tired_face", "unamused", "sweat", "pensive", "confused", "white_frowning_face", "slightly_frowning_face", "disappointed", "worried", "triumph", "cry", "sob", "weary", "crying_cat_face", "-1", "broken_heart", "black_heart", "sos"]);

/** Where the data is: a file the bundler copies and hashes (vite: `new URL(…, import.meta.url)`). */
export const EMOJI_URL: string = new URL("../wasm/emoji.json", import.meta.url).href;

/** What 最近 remembers (the desktop's emoji.json beside the library; here this browser's). */
export interface EmojiState {
  /** Picks per emoji id; absent until the first pick. */
  frequently?: Record<string, number>;
  last?: string;
  /** A callout's last colours and emoji, for new callouts. */
  callout?: { bg?: string; border?: string; emoji?: string };
}

export class EmojiData {
  readonly all: Emoji[];
  private ranges: [number, number][];
  private ids: Map<string, number>;
  constructor(rows: [number, string, string, string, string, string][]) {
    this.all = rows.map(([cat, id, char, name, en, search]) => ({ cat, id, char, name, en, search }));
    this.ranges = CATEGORIES.map(() => [0, 0] as [number, number]);
    this.all.forEach((e, i) => { const r = this.ranges[e.cat]; if (!r) return; if (r[0] === r[1]) r[0] = i; r[1] = i + 1; });
    this.ids = new Map(this.all.map((e, i) => [e.id, i]));
  }
  byId(id: string): Emoji | null { const i = this.ids.get(id); return i === undefined ? null : this.all[i]! }
  /** Section `i` of CATEGORIES, in the picker's order. */
  category(i: number, hidden?: ReadonlySet<string>): Emoji[] {
    const [a, b] = this.ranges[i] ?? [0, 0];
    return this.all.slice(a, b).filter(e => !hidden?.has(e.id));
  }
  /** Every term (split on spaces, `|` and `,`) must start a word of the search string; score = summed
   *  positions (UTF-16, an exact id 0), ties by id, at most 90. */
  search(query: string, hidden?: ReadonlySet<string>): Emoji[] {
    const terms: string[] = [];
    for (const t of query.toLowerCase().split(/[\s|,]/u)) if (t && !terms.includes(t)) terms.push(t);
    if (!terms.length) return [];
    let pool = this.all.map((e, i) => [i, 0] as [number, number]).filter(([i]) => !hidden?.has(this.all[i]!.id));
    for (const t of terms) {
      const needle = "," + t;
      pool = pool.filter(p => {
        const e = this.all[p[0]]!, at = e.search.indexOf(needle);
        if (at < 0) return false;
        p[1] += e.id === t ? 0 : at + 1;
        return true;
      });
    }
    pool.sort((a, b) => a[1] - b[1] || localeCmp(this.all[a[0]]!.id, this.all[b[0]]!.id));
    return pool.slice(0, MAX_RESULTS).map(([i]) => this.all[i]!);
  }
  /** 随机: any emoji outside the blocklist. */
  randomPick(random: () => number = Math.random, hidden?: ReadonlySet<string>): Emoji {
    for (;;) {
      const e = this.all[Math.floor(random() * this.all.length)]!;
      if (!RANDOM_BLOCKLIST.has(e.id) && !hidden?.has(e.id)) return e;
    }
  }
  /** 最近, one row: most picked first (ties by id); the last pick always stays. Counts that fall out of
   *  the row are forgotten (written back through `save`). */
  frequent(state: EmojiState, save: (s: EmojiState) => void = saveEmojiState, hidden?: ReadonlySet<string>): Emoji[] {
    const f = state.frequently;
    const keep = (e: Emoji | null): e is Emoji => !!e && !hidden?.has(e.id);
    if (!f) return DEFAULT_FREQUENT.slice(0, PER_LINE).map(id => this.byId(id)).filter(keep);
    let ids = Object.keys(f).sort((a, b) => f[b]! - f[a]! || (a < b ? -1 : a > b ? 1 : 0));
    if (ids.length > PER_LINE) {
      for (const id of ids.slice(PER_LINE)) if (id !== state.last) delete f[id];
      ids = ids.slice(0, PER_LINE);
      if (state.last && !ids.includes(state.last)) { delete f[ids[ids.length - 1]!]; ids[ids.length - 1] = state.last }
      save(state);
    }
    return ids.map(id => this.byId(id)).filter(keep);
  }
  /** A pick: 最近 counts it, and it is the last. */
  addFrequent(state: EmojiState, id: string, save: (s: EmojiState) => void = saveEmojiState) {
    state.frequently ??= Object.fromEntries(DEFAULT_FREQUENT.slice(0, PER_LINE).map((id, i) => [id, PER_LINE - i]));
    state.frequently[id] = (state.frequently[id] ?? 0) + 1;
    state.last = id;
    save(state);
  }
}

/** Rust's order of the desktop's `locale_key`: punctuation, then digits, then letters (case folded). */
function localeCmp(a: string, b: string): number {
  const key = (c: string): [number, number] => /[0-9]/.test(c) ? [1, c.codePointAt(0)!] : /\p{Alphabetic}/u.test(c) ? [2, (c.length === 1 && c < "\u0080" ? c.toLowerCase() : c).codePointAt(0)!] : [0, c.codePointAt(0)!];
  const x = [...a], y = [...b];
  for (let i = 0; i < Math.min(x.length, y.length); i++) {
    const [p, q] = [key(x[i]!), key(y[i]!)];
    if (p[0] !== q[0]) return p[0] - q[0];
    if (p[1] !== q[1]) return p[1] - q[1];
  }
  return x.length - y.length;
}

let loading: Promise<EmojiData> | null = null;
/** The data, fetched once (from EMOJI_URL, or as `fetchRows` gets it: a test reads the file). */
export function loadEmoji(fetchRows?: () => Promise<[number, string, string, string, string, string][]>): Promise<EmojiData> {
  loading ??= (fetchRows ? fetchRows() : fetch(EMOJI_URL).then(r => { if (!r.ok) throw new Error(`emoji.json: ${r.status}`); return r.json() }))
    .then(rows => new EmojiData(rows), e => { loading = null; throw e });
  return loading;
}

const KEY = "quiet.emoji";
/** 最近 as this browser remembers it. */
export function emojiState(): EmojiState {
  try { return JSON.parse(globalThis.localStorage?.getItem(KEY) ?? "{}") as EmojiState } catch { return {} }
}
export function saveEmojiState(s: EmojiState) {
  try { globalThis.localStorage?.setItem(KEY, JSON.stringify(s)) } catch { /* private mode: not remembered */ }
}
/** Remember a callout's colours, and its emoji when one was just picked (`save_callout`). */
export function saveCallout(s: EmojiState, bg: string | null, border: string | null, emoji?: string | null, save: (s: EmojiState) => void = saveEmojiState) {
  s.callout = { ...s.callout, bg: bg ?? undefined, border: border ?? undefined };
  if (emoji) s.callout.emoji = emoji;
  save(s);
}
