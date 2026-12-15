// One-region text diff for reading a DOM edit back. The idea and the ambiguity rule come from
// ProseMirror's prosemirror-view (src/domchange.ts, findDiff; MIT, © Marijn Haverbeke): with a
// repeated character ("aa" → "aaa") several regions explain the change, and the one ending at the
// caret is the one the person typed.

export interface Diff { from: number; /** end in the old text */ toA: number; /** end in the new text */ toB: number }

const hi = (c: number) => c >= 0xd800 && c <= 0xdbff;
const lo = (c: number) => c >= 0xdc00 && c <= 0xdfff;

/** The region where `a` and `b` differ, or null when equal. `caret`: where the caret is in `b`
 *  after the edit, to pick among equally good regions. Never splits a surrogate pair. */
export function findDiff(a: string, b: string, caret?: number): Diff | null {
  if (a === b) return null;
  const min = Math.min(a.length, b.length);
  let start = 0;
  while (start < min && a.charCodeAt(start) === b.charCodeAt(start)) start++;
  let endA = a.length, endB = b.length;
  while (endA > start && endB > start && a.charCodeAt(endA - 1) === b.charCodeAt(endB - 1)) { endA--; endB-- }
  // `start` went as far as it could, which for a repeated character is past where the person typed:
  // move the region back to end at the caret when the text allows it.
  if (caret !== undefined && endB > caret && start < endB) {
    let move = Math.min(endB - caret, start);
    // Only by as much as the moved region still reads the same (the characters before repeat).
    while (move > 0 && a.slice(start - move, start) !== b.slice(endB - move, endB)) move--;
    if (move > 0 && b.slice(start - move, start) === b.slice(endB - move, endB)) { start -= move; endA -= move; endB -= move }
  }
  // Keep surrogate pairs whole.
  if (start > 0 && lo(b.charCodeAt(start)) && hi(b.charCodeAt(start - 1))) start--;
  else if (start > 0 && lo(a.charCodeAt(start)) && hi(a.charCodeAt(start - 1))) start--;
  if (endB < b.length && lo(b.charCodeAt(endB)) && hi(b.charCodeAt(endB - 1))) { endA++; endB++ }
  else if (endA < a.length && lo(a.charCodeAt(endA)) && hi(a.charCodeAt(endA - 1))) { endA++; endB++ }
  return { from: start, toA: endA, toB: endB };
}

/** Move a position in `a` through the edit `a` → `b` (for a remote change that arrived while a
 *  composition held its block: the composed edit is rebased over it). */
export function mapThrough(pos: number, a: string, b: string, assoc: -1 | 1 = 1): number {
  const d = findDiff(a, b);
  if (!d || pos < d.from) return pos;
  if (pos > d.toA || (pos === d.toA && assoc > 0 && d.toA > d.from)) return pos + (d.toB - d.toA);
  return assoc > 0 ? d.toB : d.from;
}
