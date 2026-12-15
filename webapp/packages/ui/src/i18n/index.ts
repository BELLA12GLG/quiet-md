// The interface's words, as the desktop's `tr` / `localized_format!` (src/settings.rs, src/l10n.rs):
// the key is the Chinese text; English comes with the call (or from en.json, read out of the
// desktop's calls); the eight other languages from their tables (locales/<code>.json, fetched when
// the language is first used). A language without the string shows English.
//
//   t("重命名", "Rename")
//   t("已选 {n} 项", "{n|one:# item selected|other:# items selected}", { n })
//   t("删除「{}」？", "Delete “{}”?", [title])
//
// Placeholders are Rust's: `{}` in order, `{0}`, `{name}`, a width `{h:02}`; `{{` and `}}` are braces.
// A count that changes the wording is `{n|one:…|few:…|other:…}`: the CLDR category of the value
// (Intl.PluralRules) picks the form, `other` when none fits, and `#` stands for the value.
import { useSyncExternalStore } from "react";

/** The ten interface languages (frozen: no new ones), as the `language` preference stores them. */
export const LANGS = ["en", "zh", "zh-TW", "ja", "ko", "fr", "es", "ar", "tr", "vi"] as const;
export type Lang = (typeof LANGS)[number];
/** Each language's own name, as Settings lists it. */
export const LANG_NAMES: Record<Lang, string> = { zh: "简体中文", "zh-TW": "繁體中文", en: "English", ja: "日本語", ko: "한국어", fr: "Français", es: "Español", ar: "العربية", tr: "Türkçe", vi: "Tiếng Việt" };

type Plural = { one: string; other: string };
type Table = Record<string, string>;
const tables = new Map<Lang, Table>();
let english: Record<string, string | Plural> | null = null;
let lang: Lang = "zh";
const listeners = new Set<() => void>();
let version = 0;
const emit = () => { version++; listeners.forEach((l) => l()) };

const loaders = import.meta.glob<{ default: Record<string, string | Plural> }>("./locales/*.json");
const load = (code: string) => loaders[`./locales/${code}.json`]?.().then((m) => m.default);

/** One language's table as the engine takes it (`loadEngine({ l10n: strings })`): the single source of the
 *  web's strings (scripts/l10n.mjs), plural pairs as their "other" form; 简体中文 is the keys themselves. */
export async function strings(code: string): Promise<Record<string, string>> {
  const m = code === "zh" ? {} : await load(code);
  if (!m) throw new Error(`no strings for ${code}`);
  return Object.fromEntries(Object.entries(m).map(([k, v]) => [k, typeof v === "string" ? v : v.other]));
}

/** The language the browser asks for, among ours (English otherwise). */
export function preferredLang(list: readonly string[] = typeof navigator === "undefined" ? [] : navigator.languages): Lang {
  for (const l of list) {
    const low = l.toLowerCase();
    if (low.startsWith("zh")) return /tw|hk|mo|hant/.test(low) ? "zh-TW" : "zh";
    const two = low.slice(0, 2) as Lang;
    if ((LANGS as readonly string[]).includes(two)) return two;
  }
  return "en";
}

export function getLang(): Lang { return lang }
/** Writing direction: Arabic right to left. */
export function dirOf(l: Lang = lang): "rtl" | "ltr" { return l === "ar" ? "rtl" : "ltr" }

/** Switch the language; resolves once its strings are here (they are fetched the first time). */
export async function setLang(next: Lang): Promise<void> {
  await Promise.all([ensure(next), next !== "zh" && !english ? loadEnglish() : null]);
  lang = next;
  if (typeof document !== "undefined") { document.documentElement.lang = next; document.documentElement.dir = dirOf(next) }
  emit();
}
async function ensure(l: Lang) {
  if (l === "zh" || l === "en" || tables.has(l)) return;
  const t = await load(l);
  if (t) tables.set(l, t as Table);
}
async function loadEnglish() { english = (await load("en")) ?? {} }
/** Supply a table directly (tests, a host that ships its strings another way). */
export function registerLang(l: Lang, table: Table) { if (l === "en") english = table; else tables.set(l, table); emit() }

const rules = new Map<string, Intl.PluralRules>();
function category(l: Lang, n: number) {
  let r = rules.get(l);
  if (!r) { r = new Intl.PluralRules(l); rules.set(l, r) }
  return r.select(n);
}

export type Values = Record<string, unknown> | readonly unknown[];

/** `template` with its placeholders filled, the plural forms picked for `l`. */
export function fill(template: string, values: Values | undefined, l: Lang = lang): string {
  if (!template.includes("{") && !template.includes("}")) return template;
  let next = 0;
  const get = (key: string): unknown => {
    if (!values) return undefined;
    if (Array.isArray(values)) return values[key === "" ? next++ : Number(key)];
    if (key === "") { next++; return (values as Record<string, unknown>)[String(next - 1)] }
    return (values as Record<string, unknown>)[key];
  };
  let out = "";
  for (let i = 0; i < template.length; i++) {
    const c = template[i]!;
    if (c === "{" && template[i + 1] === "{") { out += "{"; i++; continue }
    if (c === "}" && template[i + 1] === "}") { out += "}"; i++; continue }
    if (c !== "{") { out += c; continue }
    const end = template.indexOf("}", i);
    if (end < 0) { out += template.slice(i); break }
    const inner = template.slice(i + 1, end);
    i = end;
    const bar = inner.indexOf("|");
    const head = bar < 0 ? inner : inner.slice(0, bar);
    const [name = "", spec] = head.split(":");
    const v = get(name.trim());
    if (bar >= 0) { out += plural(l, inner.slice(bar + 1), v); continue }
    let s = v === undefined ? "" : String(v);
    const pad = spec?.match(/^0(\d+)$/);
    if (pad) s = s.padStart(Number(pad[1]), "0");
    out += s;
  }
  return out;
}
function plural(l: Lang, forms: string, value: unknown): string {
  const s = String(value ?? ""), n = Number(s.trim());
  const cat = Number.isFinite(n) && s.trim() !== "" ? category(l, n) : null;
  let other: string | null = null;
  for (const f of forms.split("|")) {
    const c = f.indexOf(":");
    if (c < 0) continue;
    const name = f.slice(0, c).trim(), text = f.slice(c + 1);
    if (name === cat) return text.replaceAll("#", s);
    if (name === "other") other = text;
  }
  return (other ?? s).replaceAll("#", s);
}

/**
 * The interface text for `zh` in the language in use: the desktop's `tr(zh, en)` and, with
 * `values`, its `localized_format!(zh, en, …)`. `en` may be left out where en.json has the pair.
 */
export function t(zh: string, en?: string | Values, values?: Values): string {
  if (typeof en === "object") { values = en; en = undefined }
  const l = lang;
  if (l === "zh") return fill(zh, values, l);
  const eng = (): string => {
    if (en !== undefined) return en as string;
    const e = english?.[zh];
    if (typeof e === "string") return e;
    if (e) { const n = Number(firstValue(values)); return n === 1 ? e.one : e.other }
    return zh;
  };
  if (l === "en") return fill(eng(), values, "en");
  const own = tables.get(l)?.[zh];
  return own !== undefined ? fill(own, values, l) : fill(eng(), values, "en");
}
function firstValue(v: Values | undefined) { return Array.isArray(v) ? v[0] : v ? Object.values(v)[0] : undefined }

/** Re-renders the component when the language changes; returns `t` and the language. */
export function useT() {
  useSyncExternalStore((cb) => { listeners.add(cb); return () => listeners.delete(cb) }, () => version, () => version);
  return { t, lang, dir: dirOf(lang) };
}
