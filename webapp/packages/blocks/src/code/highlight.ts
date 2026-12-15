// Code block syntax colouring: src/highlight.rs ported rule for rule (same languages, word lists
// and lexers), so a block colours the same on the web as on the desktop. Ranges are UTF-16 offsets
// (the Rust works in UTF-8 bytes; every rule steps by whole characters, so the cuts are the same).
// Unknown languages (and Plain Text) stay uncoloured. No imports: the test runs it under plain node.

/** A token class; `cls` of a range. The colours are `--doc-syntax-*` (CLASS_VAR). */
export type Tok = "comment" | "keyword" | "literal" | "string" | "number" | "builtin" | "type" | "title" | "tag" | "attr";
export interface HlSpan { from: number; to: number; cls: Tok }

/** The theme's `syntax.*` colour of each class (src/highlight.rs `color`): built-ins and
 *  definition names share the function colour. */
export const CLASS_VAR: Record<Tok, string> = {
  comment: "--doc-syntax-comment", keyword: "--doc-syntax-keyword", tag: "--doc-syntax-tag", literal: "--doc-syntax-literal",
  number: "--doc-syntax-number", string: "--doc-syntax-string", type: "--doc-syntax-type", attr: "--doc-syntax-attr",
  builtin: "--doc-syntax-function", title: "--doc-syntax-function",
};

interface Syntax {
  lineComments: string[];
  blockComment?: [string, string];
  quotes: string;
  keywords: string[];
  literals: string[];
  builtins: string[];
  types: string[];
  /** Keywords whose following identifier is a definition name (title). */
  defs: string[];
  /** `name!` is a macro (Rust). */
  bangMacros: boolean;
  /** `$var` / `@var` style variables. */
  sigilVars: string;
  /** Capitalised identifiers are types. */
  capsTypes: boolean;
  caseInsensitive: boolean;
  /** Python-style `f"…"` prefixes and `"""…"""` strings. */
  pyStrings: boolean;
  /** Objective-C: `@interface`, `#import` one keyword, `@"…"` strings, `#import <…>` a string. */
  directives: boolean;
}

const base: Syntax = { lineComments: [], quotes: "", keywords: [], literals: [], builtins: [], types: [], defs: [], bangMacros: false, sigilVars: "", capsTypes: false, caseInsensitive: false, pyStrings: false, directives: false };
const w = (s: string) => s.split(" ");
const C_LIKE_LITERALS = w("true false null nullptr NULL undefined nil None True False");

function syntax(lang: string): Syntax | null {
  switch (lang) {
    case "Rust": return { ...base, lineComments: ["//"], blockComment: ["/*", "*/"], quotes: "\"",
      keywords: w("as async await break const continue crate dyn else enum extern fn for if impl in let loop match mod move mut pub ref return self Self static struct super trait type unsafe use where while union macro_rules"),
      literals: w("true false Some None Ok Err"),
      types: w("i8 i16 i32 i64 i128 isize u8 u16 u32 u64 u128 usize f32 f64 str char bool Box Option Result String Vec"),
      defs: w("fn struct enum trait mod type union"), bangMacros: true };
    case "JavaScript": case "TypeScript": case "CoffeeScript": case "JSON": return { ...base, lineComments: ["//"], blockComment: ["/*", "*/"], quotes: "\"'`",
      keywords: w("as async await break case catch class const continue debugger default delete do else enum export extends finally for from function get if implements import in instanceof interface let new of private protected public readonly return set static super switch this throw try type typeof var void while with yield declare namespace abstract keyof"),
      literals: w("true false null undefined NaN Infinity"),
      builtins: w("console window document Math JSON Promise Object Array String Number Boolean Symbol Map Set Date Error RegExp require module exports parseInt parseFloat"),
      types: w("string number boolean any unknown never object bigint"),
      defs: w("function class interface") };
    case "Python": return { ...base, lineComments: ["#"], quotes: "\"'",
      keywords: w("and as assert async await break class continue def del elif else except finally for from global if import in is lambda nonlocal not or pass raise return try while with yield match case"),
      literals: w("True False None"),
      builtins: w("print len range int str float list dict set tuple open super isinstance enumerate zip map filter sorted sum min max abs type object self"),
      defs: w("def class"), pyStrings: true };
    case "Go": return { ...base, lineComments: ["//"], blockComment: ["/*", "*/"], quotes: "\"'`",
      keywords: w("break case chan const continue default defer else fallthrough for func go goto if import interface map package range return select struct switch type var"),
      literals: w("true false nil iota"),
      builtins: w("append cap close copy delete len make new panic print println recover"),
      types: w("bool byte error float32 float64 int int8 int16 int32 int64 rune string uint uint8 uint16 uint32 uint64 uintptr any"),
      defs: ["func"] };
    case "Objective-C": return { ...base, lineComments: ["//"], blockComment: ["/*", "*/"], quotes: "\"'",
      keywords: w("auto break case const continue default do else enum extern for goto if inline register return sizeof static struct switch typedef union volatile while self super in out inout bycopy byref oneway nonatomic atomic strong weak copy assign retain readonly readwrite nullable nonnull getter setter __weak __strong __block __unsafe_unretained __kindof typeof"),
      literals: w("YES NO nil Nil NULL true false"),
      types: w("void int long short char float double unsigned signed bool BOOL id instancetype SEL IMP Class size_t uint8_t uint32_t int32_t int64_t uint64_t"),
      builtins: w("NSLog NSAssert NSLocalizedString NSStringFromClass NSStringFromSelector dispatch_async dispatch_once"),
      defs: w("@interface @implementation @protocol @class"), capsTypes: true, directives: true };
    case "Java": case "Kotlin": case "C#": case "C": case "C++": case "Swift": case "Dart": case "Scala": case "Groovy": case "D": case "Apex":
    case "Solidity": case "OpenGL Shading Language": case "ProtoBuf": case "Thrift": case "PHP": return { ...base, lineComments: ["//"], blockComment: ["/*", "*/"], quotes: "\"'",
      keywords: w("abstract auto break case catch class const continue default delete do else enum explicit export extends extern final finally for fun func function goto if implements import include inline interface internal let namespace new object operator override package private protected public return sealed sizeof static struct switch template this throw throws try typedef typename union using val var virtual volatile while when yield async await guard in is as self super message service rpc returns contract pragma echo"),
      literals: C_LIKE_LITERALS,
      types: w("int long short char float double void bool boolean byte unsigned signed string String Int Double Float Bool Unit size_t uint8_t uint32_t int32_t int64_t uint64_t vec2 vec3 vec4 mat4 int32 int64 uint32 uint64"),
      defs: w("class struct interface enum fun func function message service contract"), sigilVars: lang === "PHP" ? "$" : "" };
    case "Bash": case "Shell": case "PowerShell": case "Dockerfile": case "Makefile": case "CMake": case "Nginx": case "Apache": case "Perl": return { ...base, lineComments: ["#"], quotes: "\"'",
      keywords: w("if then else elif fi for while until do done case esac in function return local export select FROM RUN CMD COPY ADD ENV ARG WORKDIR EXPOSE ENTRYPOINT USER VOLUME LABEL sub my use"),
      literals: w("true false"),
      builtins: w("echo cd ls cat grep sed awk rm cp mv mkdir export source set unset printf read exit sudo chmod chown git npm curl"),
      sigilVars: "$" };
    case "SQL": return { ...base, lineComments: ["--"], blockComment: ["/*", "*/"], quotes: "'\"`",
      keywords: w("select from where and or not insert into values update set delete create table drop alter add index join left right inner outer on group by order having limit offset as distinct union all case when then else end in is like between exists primary key foreign references default asc desc with"),
      literals: w("null true false"),
      builtins: w("count sum avg min max coalesce now concat"),
      types: w("int integer varchar text char date datetime timestamp boolean decimal float bigint"), caseInsensitive: true };
    case "Ruby": return { ...base, lineComments: ["#"], quotes: "\"'",
      keywords: w("alias and begin break case class def defined? do else elsif end ensure for if in module next not or redo rescue retry return self super then undef unless until when while yield require attr_accessor"),
      literals: w("true false nil"), builtins: w("puts print p"), defs: w("def class module"), sigilVars: "@$", capsTypes: true };
    case "Lua": return { ...base, lineComments: ["--"], quotes: "\"'",
      keywords: w("and break do else elseif end for function goto if in local not or repeat return then until while"),
      literals: w("true false nil"), builtins: w("print pairs ipairs require table string math type tostring tonumber"), defs: ["function"] };
    case "YAML": case "TOML": case "Properties": return { ...base, lineComments: ["#"], quotes: "\"'", literals: w("true false null yes no ~") };
    case "R": case "Julia": case "MATLAB": case "Haskell": case "Erlang": case "Elixir": case "Lisp": case "Scheme": case "Fortran": case "SAS": case "VBScript":
    case "Visual Basic": case "Delphi": case "Ada": case "COBOL": case "Prolog": case "VHDL": case "Verilog": case "GraphQL": case "ABAP": {
      const lc = ({ MATLAB: "%", Erlang: "%", Prolog: "%", Haskell: "--", Ada: "--", VHDL: "--", Lisp: ";", Scheme: ";", Fortran: "!", VBScript: "'", "Visual Basic": "'", Verilog: "//", Delphi: "//" } as Record<string, string>)[lang] ?? "#";
      return { ...base, lineComments: [lc], quotes: "\"",
        keywords: w("function end if else elseif for while return in do then module let where case of import begin procedure program var const type begin query mutation fragment Dim Sub Function End If Then Else For Next entity architecture signal process always assign wire reg input output define lambda"),
        literals: w("true false TRUE FALSE NULL nothing Nothing nil #t #f") };
    }
    default: return null;
  }
}

// Rust's char classes: `is_alphabetic`, `is_alphanumeric`, `is_uppercase`, `is_whitespace`.
const ALPHA = /^\p{Alphabetic}$/u, ALNUM = /^[\p{Alphabetic}\p{N}]$/u, UPPER = /^\p{Uppercase}$/u, SPACE = /^\s$/u;
const isIdentStart = (c: string) => c === "_" || ALPHA.test(c);
const isIdent = (c: string) => c === "_" || ALNUM.test(c);
/** The whole character at `i` (a surrogate pair stays one). */
const charAt = (t: string, i: number) => i < t.length ? String.fromCodePoint(t.codePointAt(i)!) : "";
const asciiAlnum = (c: string | undefined) => c !== undefined && /^[A-Za-z0-9]$/.test(c);
const asciiLower = (s: string) => s.replace(/[A-Z]/g, c => c.toLowerCase());

/** End of the identifier (by `ok`) starting at `j`. */
function identEnd(t: string, j: number, ok: (c: string) => boolean) {
  for (let c = charAt(t, j); c && ok(c); c = charAt(t, j)) j += c.length;
  return j;
}

export function spans(lang: string, text: string): HlSpan[] {
  switch (lang) {
    case "HTML": case "XML": case "HTMLBars": case "Django": return markup(text);
    case "CSS": case "SCSS": return css(text);
    case "Diff": return diff(text);
    case "Markdown": return markdown(text);
  }
  const s = syntax(lang);
  return s ? code(s, text) : [];
}

function push(out: HlSpan[], from: number, to: number, cls: Tok) {
  if (from < to) out.push({ from, to, cls });
}

/** End of a quoted string starting at `i` (backslash escapes; an unterminated one runs to the
 *  end of the line, a template literal past it). */
function stringEnd(t: string, i: number, q: string) {
  let esc = false;
  for (let at = i + q.length; at < t.length;) {
    const ch = charAt(t, at);
    if (esc) esc = false;
    else if (ch === "\\") esc = true;
    else if (ch === q) return at + ch.length;
    else if (ch === "\n" && q !== "`") return at;
    at += ch.length;
  }
  return t.length;
}

function numberEnd(t: string, i: number) {
  let j = i;
  while (j < t.length && (asciiAlnum(t[j]) || t[j] === "_" || (t[j] === "." && j + 1 < t.length && /[0-9]/.test(t[j + 1]!)))) j++;
  return j;
}

function code(s: Syntax, text: string): HlSpan[] {
  const out: HlSpan[] = [];
  let i = 0;
  let prev: string | null = null;
  const has = (list: string[], wd: string) => s.caseInsensitive ? list.some(k => asciiLower(k) === asciiLower(wd)) : list.includes(wd);
  while (i < text.length) {
    const rest = text.slice(i);
    const ch = charAt(text, i);
    if (s.lineComments.some(lc => rest.startsWith(lc))) {
      const k = rest.indexOf("\n");
      const end = k < 0 ? text.length : i + k;
      push(out, i, end, "comment"); i = end; continue;
    }
    if (s.blockComment && rest.startsWith(s.blockComment[0])) {
      const [open, close] = s.blockComment;
      const k = rest.indexOf(close, open.length);
      const end = k < 0 ? text.length : i + k + close.length;
      push(out, i, end, "comment"); i = end; continue;
    }
    if (s.directives && (ch === "@" || ch === "#")) {
      if (ch === "@" && rest[1] === "\"") {
        const end = stringEnd(text, i + 1, "\"");
        push(out, i, end, "string"); i = end; prev = null; continue;
      }
      const j = identEnd(text, i + 1, isIdent);
      if (j > i + 1) {
        const wd = text.slice(i, j);
        push(out, i, j, "keyword"); i = j;
        // `#import <Foundation/Foundation.h>`: the header's name.
        if (wd === "#import" || wd === "#include") {
          let g = i; while (text[g] === " " || text[g] === "\t") g++;
          if (text[g] === "<") {
            const m = /[>\n]/.exec(text.slice(g));
            if (m && m[0] === ">") { push(out, g, g + m.index + 1, "string"); i = g + m.index + 1 }
          }
        }
        prev = wd; continue;
      }
    }
    if (s.pyStrings && s.quotes.includes(ch)) {
      const triple = ch.repeat(3);
      if (rest.startsWith(triple)) {
        const k = rest.indexOf(triple, 3);
        const end = k < 0 ? text.length : i + k + 3;
        push(out, i, end, "string"); i = end; prev = null; continue;
      }
    }
    if (s.quotes.includes(ch)) {
      // Rust lifetimes ('a) are not strings: 'a' and '\n' are.
      const lifetime = ch === "'" && s.bangMacros && charAt(text, i + 1 + charAt(text, i + 1).length) !== "'" && rest[1] !== "\\";
      if (!lifetime) {
        const end = stringEnd(text, i, ch);
        push(out, i, end, "string"); i = end; prev = null; continue;
      }
    }
    if (s.sigilVars && s.sigilVars.includes(ch)) {
      let j = i + ch.length;
      if (text[j] === "{") { const k = text.indexOf("}", j); j = k < 0 ? text.length : k + 1 }
      else j = identEnd(text, j, isIdent);
      if (j > i + 1) { push(out, i, j, "type"); i = j; continue }
    }
    if (/^[0-9]$/.test(ch)) {
      const end = numberEnd(text, i);
      push(out, i, end, "number"); i = end; prev = null; continue;
    }
    if (isIdentStart(ch)) {
      let j = identEnd(text, i, isIdent);
      const wd = text.slice(i, j);
      const next = charAt(text, j);
      if (s.pyStrings && wd.length <= 2 && [...wd].every(c => "fFrRbBuU".includes(c)) && next && s.quotes.includes(next)) {
        const end = stringEnd(text, j, next);
        push(out, i, end, "string"); i = end; prev = null; continue;
      }
      let tok: Tok | null = null;
      if (prev !== null && has(s.defs, prev)) tok = "title";
      else if (s.bangMacros && next === "!") { j += 1; tok = "builtin" }
      else if (has(s.keywords, wd)) tok = "keyword";
      else if (has(s.literals, wd)) tok = "literal";
      else if (has(s.types, wd)) tok = "type";
      else if (has(s.builtins, wd)) tok = "builtin";
      else if (s.capsTypes && UPPER.test(charAt(wd, 0))) tok = "type";
      if (tok) push(out, i, j, tok);
      prev = wd; i = j; continue;
    }
    if (!SPACE.test(ch)) prev = null;
    i += ch.length;
  }
  return out;
}

function markup(text: string): HlSpan[] {
  const out: HlSpan[] = [];
  let i = 0;
  while (i < text.length) {
    const rest = text.slice(i);
    if (rest.startsWith("<!--")) {
      const k = rest.indexOf("-->");
      const end = k < 0 ? text.length : i + k + 3;
      push(out, i, end, "comment"); i = end; continue;
    }
    if (rest[0] === "<") {
      let j = i + 1;
      if (text[j] === "/" || text[j] === "!" || text[j] === "?") j++;
      const name = j;
      j = identEnd(text, j, c => isIdent(c) || c === "-" || c === ":" || c === ".");
      push(out, name, j, "tag");
      // Attributes until the closing '>'.
      while (j < text.length && text[j] !== ">") {
        const c2 = charAt(text, j);
        if (c2 === "\"" || c2 === "'") { const end = stringEnd(text, j, c2); push(out, j, end, "string"); j = end }
        else if (isIdentStart(c2)) { const a = j; j = identEnd(text, j, c => isIdent(c) || c === "-" || c === ":"); push(out, a, j, "attr") }
        else j += c2.length;
      }
      i = j; continue;
    }
    i += charAt(text, i).length;
  }
  return out;
}

function css(text: string): HlSpan[] {
  const out: HlSpan[] = [];
  let i = 0, depth = 0;
  while (i < text.length) {
    const rest = text.slice(i);
    const ch = charAt(text, i);
    if (rest.startsWith("/*")) {
      const k = rest.indexOf("*/", 2);
      const end = k < 0 ? text.length : i + k + 2;
      push(out, i, end, "comment"); i = end; continue;
    }
    if (rest.startsWith("//")) {
      const k = rest.indexOf("\n");
      const end = k < 0 ? text.length : i + k;
      push(out, i, end, "comment"); i = end; continue;
    }
    if (ch === "{") depth++;
    else if (ch === "}") depth--;
    else if (ch === "\"" || ch === "'") { const end = stringEnd(text, i, ch); push(out, i, end, "string"); i = end; continue }
    if (/^[0-9]$/.test(ch) || (ch === "#" && depth > 0)) {
      let j = i + 1;
      while (j < text.length && (asciiAlnum(text[j]) || text[j] === "." || text[j] === "%")) j++;
      push(out, i, j, "number"); i = j; continue;
    }
    if (isIdentStart(ch) || ch === "-" || ch === "." || ch === "#" || ch === "@" || ch === "$") {
      const j = identEnd(text, i + ch.length, c => isIdent(c) || c === "-");
      let a = j; while (text[a] === " " || text[a] === "\t") a++;
      const after = text[a];
      let tok: Tok;
      if (ch === "@") tok = "keyword";
      else if (ch === "$") tok = "type";
      // Property names and `url(…)` and friends: olive in the palette (Attr shown as BuiltIn).
      else if (depth > 0 && (after === ":" || after === "(")) tok = "builtin";
      else if (depth === 0) tok = ch === "." ? "type" : ch === "#" ? "title" : "tag";
      else { i = j; continue }
      push(out, i, j, tok); i = j; continue;
    }
    i += ch.length;
  }
  return out;
}

function diff(text: string): HlSpan[] {
  const out: HlSpan[] = [];
  let at = 0;
  for (const line of text.split("\n")) {
    const e = at + line.length;
    if (line.startsWith("+")) push(out, at, e, "string");
    else if (line.startsWith("-")) push(out, at, e, "tag");
    else if (line.startsWith("@@")) push(out, at, e, "title");
    at = e + 1;
  }
  return out;
}

function markdown(text: string): HlSpan[] {
  const out: HlSpan[] = [];
  let at = 0;
  for (const line of text.split("\n")) {
    // Rust's `trim_start`: Unicode white space.
    const t = line.replace(/^\s+/u, "");
    if (t.startsWith("#")) push(out, at, at + line.length, "tag");
    else if (t.startsWith("- ") || t.startsWith("* ") || t.startsWith("> ")) { const lead = line.length - t.length; push(out, at + lead, at + lead + 1, "title") }
    at += line.length + 1;
  }
  return out;
}
