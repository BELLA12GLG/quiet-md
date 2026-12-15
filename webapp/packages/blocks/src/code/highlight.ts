// Code block syntax colouring: fdl_core::highlight (crates/core/src/highlight.rs, the desktop's
// lexer) through the engine (`Engine.highlight`, wasm): UTF-16 ranges and a token class. `install`
// hands it the engine's; without one (a mock session) code stays uncoloured.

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

let impl: ((code: string, lang: string) => { from: number; to: number; cls: string }[]) | null = null;

/** The engine's highlighter (`Engine.highlight`). */
export function setHighlighter(h: typeof impl) { impl = h }

export function spans(lang: string, text: string): HlSpan[] {
  return impl ? impl(text, lang) as HlSpan[] : [];
}
