// The keyboard bar's icons: the desktop's editor icons (assets/editor-icons, Nucleo UI Outline 18 and
// Lucide; licences and counts in THIRD_PARTY.md), inlined as SVG text so they take `currentColor`.
const raw = import.meta.glob("../../../../../assets/editor-icons/{bold,italic,underline,strikethrough,code,link,type,heading-1,heading-2,heading-3,list,list-ordered,todo,quote,braces,plus,grip-vertical,image,indent-increase,indent-decrease,undo,redo,keyboard}.svg", { query: "?raw", import: "default", eager: true }) as Record<string, string>;
const get = (n: string) => raw[`../../../../../assets/editor-icons/${n}.svg`] ?? "";

export const icons = {
  bold: get("bold"), italic: get("italic"), underline: get("underline"), strikethrough: get("strikethrough"),
  code: get("code"), link: get("link"), type: get("type"),
  heading1: get("heading-1"), heading2: get("heading-2"), heading3: get("heading-3"),
  list: get("list"), listOrdered: get("list-ordered"), todo: get("todo"), quote: get("quote"), braces: get("braces"),
  plus: get("plus"), grip: get("grip-vertical"), image: get("image"),
  indent: get("indent-increase"), outdent: get("indent-decrease"), undo: get("undo"), redo: get("redo"), keyboard: get("keyboard"),
};
