// Words for the caret (⌥← / ⌥→, ⌥⌫, double-click). fdl_core finds Chinese and Japanese words with
// ICU's dictionary on the desktop, which the web build leaves out (its dictionaries are megabytes):
// the browser's own Intl.Segmenter has them. Offsets are UTF-16, as everywhere on this side.

const segmenters = new Map<string, Intl.Segmenter>();
function segmenter(locale?: string): Intl.Segmenter {
  const key = locale ?? "";
  let s = segmenters.get(key);
  if (!s) { s = new Intl.Segmenter(locale, { granularity: "word" }); segmenters.set(key, s); }
  return s;
}

function words(text: string, locale?: string) {
  return Array.from(segmenter(locale).segment(text), (s) => ({ start: s.index, end: s.index + s.segment.length, word: s.isWordLike === true }));
}

/** The word round `offset` (a double-click): its UTF-16 range, or an empty one at `offset` in spaces. */
export function wordAt(text: string, offset: number, locale?: string): [number, number] {
  for (const w of words(text, locale)) {
    if (offset >= w.start && offset < w.end) return w.word || !/^\s+$/u.test(text.slice(w.start, w.end)) ? [w.start, w.end] : [offset, offset];
  }
  return [offset, offset];
}

/** Where ⌥← lands: the start of the word before `offset`, spaces and punctuation skipped. */
export function prevWord(text: string, offset: number, locale?: string): number {
  let at = 0;
  for (const w of words(text, locale)) {
    if (w.start >= offset) break;
    if (w.word) at = w.start;
  }
  return at;
}

/** Where ⌥→ lands: the end of the next word after `offset`. */
export function nextWord(text: string, offset: number, locale?: string): number {
  for (const w of words(text, locale)) if (w.end > offset && w.word) return w.end;
  return text.length;
}

const graphemes = new Intl.Segmenter(undefined, { granularity: "grapheme" });

/** The grapheme before `offset` starts here (← and ⌫ take an emoji or a ZWJ sequence whole). */
export function prevGrapheme(text: string, offset: number): number {
  let at = 0;
  for (const g of graphemes.segment(text)) { if (g.index >= offset) break; at = g.index }
  return at;
}

/** The grapheme at `offset` ends here. */
export function nextGrapheme(text: string, offset: number): number {
  for (const g of graphemes.segment(text)) if (g.index + g.segment.length > offset) return g.index + g.segment.length;
  return text.length;
}
