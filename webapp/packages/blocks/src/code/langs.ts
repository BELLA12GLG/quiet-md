// Code block languages in menu order (crates/core/src/lang.rs LANGS: the display names the model keeps).
export const LANGS = ["Plain Text", "ABAP", "Ada", "Apache", "Apex", "Assembly language", "Bash", "C#", "C++", "C", "CMake", "COBOL", "CSS", "CoffeeScript", "D", "Dart", "Delphi", "Diff", "Django", "Dockerfile", "Erlang", "Fortran", "Gherkin", "Go", "GraphQL", "Groovy", "HTML", "HTMLBars", "HTTP", "Haskell", "JSON", "Java", "JavaScript", "Julia", "Kotlin", "LaTeX", "Lisp", "Lua", "MATLAB", "Makefile", "Markdown", "Mermaid", "Nginx", "Objective-C", "OpenGL Shading Language", "PHP", "Perl", "PowerShell", "Prolog", "Properties", "ProtoBuf", "Python", "R", "Ruby", "Rust", "SAS", "SCSS", "SQL", "Scala", "Scheme", "Shell", "Solidity", "Swift", "TOML", "Thrift", "TypeScript", "VBScript", "VHDL", "Verilog", "Visual Basic", "XML", "YAML"];

/** The language list filtered by `q` (src/editor/menus.rs filter_languages): names starting with it
 *  first, then the ones containing it. */
export function filterLanguages(q: string): string[] {
  q = q.trim().toLowerCase();
  if (!q) return LANGS;
  const pre = LANGS.filter(l => l.toLowerCase().startsWith(q));
  return [...pre, ...LANGS.filter(l => !l.toLowerCase().startsWith(q) && l.toLowerCase().includes(q))];
}
