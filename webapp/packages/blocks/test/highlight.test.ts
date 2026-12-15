// The engine's highlighter (fdl_core::highlight in wasm, as src/code/highlight.ts gets it) against
// what the desktop's src/highlight.rs does (its own tests, plus cases read off its rules).
// Needs the wasm built (webapp/packages/core: npm run dev:wasm). node --experimental-strip-types test/highlight.test.ts
import { spans, setHighlighter } from "../src/code/highlight.ts";
// @ts-ignore: a Node helper of @quiet/core's tests
import { engine } from "../../core/test/load.mjs";
setHighlighter(engine.highlight);

let failed = 0;
const kinds = (lang: string, text: string) => spans(lang, text).map(s => [text.slice(s.from, s.to), s.cls]);
function eq(name: string, got: unknown, want: unknown) {
  const [g, w] = [JSON.stringify(got), JSON.stringify(want)];
  if (g === w) return;
  failed++;
  console.error(`✗ ${name}\n  got  ${g}\n  want ${w}`);
}
/** Every listed word has that class (the rest are free). */
function has(name: string, lang: string, text: string, want: [string, string][]) {
  const m = new Map(kinds(lang, text) as [string, string][]);
  for (const [wd, c] of want) if (m.get(wd) !== c) { failed++; console.error(`✗ ${name}: ${wd} is ${m.get(wd)}, want ${c}`) }
}

// highlight.rs `rust`
eq("rust", kinds("Rust", "fn main() {\n    println!(\"hi\"); // x\n    let n: u8 = 3;\n}"), [
  ["fn", "keyword"], ["main", "title"], ["println!", "builtin"], ["\"hi\"", "string"], ["// x", "comment"], ["let", "keyword"], ["u8", "type"], ["3", "number"],
]);
// Rust quotes only with " (its lifetime rule never fires): 'a and 'x' stay plain
eq("rust quotes", kinds("Rust", "fn f<'a>(x: &'a str) -> char { 'x' }"), [
  ["fn", "keyword"], ["f", "title"], ["str", "type"], ["char", "type"],
]);
eq("rust block comment, struct", kinds("Rust", "/* a\nb */ pub struct P(Option<i32>); Some(1.5e3)"), [
  ["/* a\nb */", "comment"], ["pub", "keyword"], ["struct", "keyword"], ["P", "title"], ["Option", "type"], ["i32", "type"], ["Some", "literal"], ["1.5e3", "number"],
]);
// UTF-16 offsets: a CJK name and an emoji (a surrogate pair) before a string
eq("rust utf-16", spans("Rust", "let 名字 = \"😀\"; // é").map(s => ({ from: s.from, to: s.to, cls: s.cls })), [
  { from: 0, to: 3, cls: "keyword" }, { from: 9, to: 13, cls: "string" }, { from: 15, to: 19, cls: "comment" },
]);

// TypeScript / JavaScript
eq("typescript", kinds("TypeScript", "export interface Foo { a: string }\nconst x = `t\n${y}`; // c\nclass B extends Array {}"), [
  ["export", "keyword"], ["interface", "keyword"], ["Foo", "title"], ["string", "type"], ["const", "keyword"], ["`t\n${y}`", "string"], ["// c", "comment"],
  ["class", "keyword"], ["B", "title"], ["extends", "keyword"], ["Array", "builtin"],
]);
eq("javascript", kinds("JavaScript", "function go() { console.log('a\\'b', null, NaN) }"), [
  ["function", "keyword"], ["go", "title"], ["console", "builtin"], ["'a\\'b'", "string"], ["null", "literal"], ["NaN", "literal"],
]);
eq("json", kinds("JSON", "{\"a\": 1, \"b\": [true, null], \"c\": -2.5}"), [
  ["\"a\"", "string"], ["1", "number"], ["\"b\"", "string"], ["true", "literal"], ["null", "literal"], ["\"c\"", "string"], ["2.5", "number"],
]);
// an unterminated string stops at the line's end
eq("unterminated", kinds("JavaScript", "'abc\nlet"), [["'abc", "string"], ["let", "keyword"]]);

// highlight.rs `python_strings`
eq("python strings", kinds("Python", "x = f\"a{b}\"\n\"\"\"l1\nl2\"\"\""), [["f\"a{b}\"", "string"], ["\"\"\"l1\nl2\"\"\"", "string"]]);
eq("python", kinds("Python", "def f(self): # hi\n    return None if rb'x' else len(1)"), [
  ["def", "keyword"], ["f", "title"], ["self", "builtin"], ["# hi", "comment"], ["return", "keyword"], ["None", "literal"], ["if", "keyword"], ["rb'x'", "string"],
  ["else", "keyword"], ["len", "builtin"], ["1", "number"],
]);

// Bash: $vars and ${…} are types, # comments
eq("bash", kinds("Bash", "if [ -f \"$HOME\" ]; then\n  echo ${X:-1} $y # done\nfi"), [
  ["if", "keyword"], ["\"$HOME\"", "string"], ["then", "keyword"], ["echo", "builtin"], ["${X:-1}", "type"], ["$y", "type"], ["# done", "comment"], ["fi", "keyword"],
]);
// SQL is case-insensitive
eq("sql", kinds("SQL", "SELECT count(*) FROM t WHERE a = 'x' -- c"), [
  ["SELECT", "keyword"], ["count", "builtin"], ["FROM", "keyword"], ["WHERE", "keyword"], ["'x'", "string"], ["-- c", "comment"],
]);
// Go and the C family
eq("go", kinds("Go", "func main() { var s string = nil }"), [["func", "keyword"], ["main", "title"], ["var", "keyword"], ["string", "type"], ["nil", "literal"]]);
eq("php", kinds("PHP", "echo $name;"), [["echo", "keyword"], ["$name", "type"]]);
eq("ruby", kinds("Ruby", "def go\n  @x = Foo.new\nend"), [["def", "keyword"], ["go", "title"], ["@x", "type"], ["Foo", "type"], ["end", "keyword"]]);

// highlight.rs `markup_tags`
eq("html", kinds("HTML", "<a href=\"x\">t</a>"), [["a", "tag"], ["href", "attr"], ["\"x\"", "string"], ["a", "tag"]]);
eq("html comment, doctype", kinds("HTML", "<!DOCTYPE html><!-- c --><div data-x='1' hidden>"), [
  ["DOCTYPE", "tag"], ["html", "attr"], ["<!-- c -->", "comment"], ["div", "tag"], ["data-x", "attr"], ["'1'", "string"], ["hidden", "attr"],
]);

// CSS: selectors by sign outside braces, property names olive, values numbers
eq("css", kinds("CSS", ".a #b div { color: #fff; margin: 0 4px; background: url(\"x.png\") } @media /* c */"), [
  [".a", "type"], ["#b", "title"], ["div", "tag"], ["color", "builtin"], ["#fff", "number"], ["margin", "builtin"], ["0", "number"], ["4px", "number"],
  ["background", "builtin"], ["url", "builtin"], ["\"x.png\"", "string"], ["@media", "keyword"], ["/* c */", "comment"],
]);
eq("scss", kinds("SCSS", "$w: 1px; // c"), [["$w", "type"], ["1px", "number"], ["// c", "comment"]]);

// Markdown: heading lines, list and quote marks
eq("markdown", kinds("Markdown", "# T\n- a\n  > q\ntext *b*"), [["# T", "tag"], ["-", "title"], [">", "title"]]);
// Diff: whole lines
eq("diff", kinds("Diff", "@@ -1 +1 @@\n-a\n+b\n c"), [["@@ -1 +1 @@", "title"], ["-a", "tag"], ["+b", "string"]]);

// highlight.rs `objective_c`
has("objective-c", "Objective-C", "#import \"Loggin.h\"\n#import <Foundation/Foundation.h>\n@protocol Loggin <NSObject>\n- (void)log;\n@end\n@interface Animal : NSObject <Loggin>\n@property (nonatomic, copy) NSString *name;\n@end\n- (id)init { self = [super init]; NSLog(@\"hi %@\", self.name); return self ? self : nil; } // x\nBOOL ok = YES;", [
  ["#import", "keyword"], ["\"Loggin.h\"", "string"], ["<Foundation/Foundation.h>", "string"], ["@protocol", "keyword"], ["@end", "keyword"], ["@interface", "keyword"],
  ["Animal", "title"], ["NSObject", "type"], ["@property", "keyword"], ["nonatomic", "keyword"], ["copy", "keyword"], ["NSString", "type"], ["void", "type"], ["id", "type"],
  ["self", "keyword"], ["super", "keyword"], ["NSLog", "builtin"], ["@\"hi %@\"", "string"], ["nil", "literal"], ["YES", "literal"], ["BOOL", "type"], ["// x", "comment"],
]);
// highlight.rs `plain_is_uncoloured`, and languages without rules
eq("plain", spans("Plain Text", "fn main() {}"), []);
eq("mermaid", spans("Mermaid", "flowchart LR"), []);

if (failed) { console.error(`${failed} failed`); process.exit(1) }
console.log("highlight: all passed");
