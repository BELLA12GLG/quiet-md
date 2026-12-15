# Input layer (L12)

Turns what the person types, composes, dictates, corrects, formats or pastes in the editor's
`contenteditable` into contract `Op`s on a `DocSession`, and keeps the phone editing experience
(keyboard geometry, caret above the keyboard, the key bar) in one place. Rendering and the DOM↔position
mapping belong to the view (L2); this layer talks to it only through `InputHost` (host.ts).

```ts
const input = attachInput(host, { paste, trace });   // InputController
input.exec(op); input.flush(); input.destroy();
<KeyBar controller={input} session={session} root={host.root} onInsert={…} onBlockMenu={…} onImage={…} />  // phones
```

## Files

| file | what |
| --- | --- |
| host.ts | `InputHost` (what the view provides), `InputController`, `ApplyOptions` |
| dom.ts | the DOM convention: `[data-block=id] > [data-text]`, inline objects `[data-inline][contenteditable=false]` = U+FFFC, `<br>` = "\n" except the trailing filler; UTF-16 offsets |
| diff.ts | `findDiff` (one changed region, caret-disambiguated, surrogate pairs kept whole; after ProseMirror's findDiff, MIT) and `mapThrough` |
| pipeline.ts | `attachInput`: beforeinput / composition / MutationObserver → Ops |
| viewport.ts | `watchKeyboard` (CSS vars `--keyboard-inset --visual-bottom --visual-top --visual-left --visual-width`, `html[data-keyboard=up]`), `visibleBand`, `keepCaretVisible` |
| KeyBar.tsx | the keyboard bar after desktop `src/editor/touch.rs` `key_bar`, with the 格式 panel hung inside it |
| harness/ | the bench (mock `DocSession`, minimal view), Playwright tests, Android CDP driver, screenshot script |

## The pipeline (pipeline.ts has the rules at the top)

1. **Plain in-block text goes through the browser.** `insertText`, `insertReplacementText` and deletes
   inside one block's text with no inline object in range are not cancelled. A MutationObserver marks
   the block dirty; at `input` the block is read back, diffed against the core, sent as one
   `replaceInBlock` plus `select`, and the view re-applies only marks (`domCurrent`). Text nodes the IME,
   autocorrect and spellcheck hold are never replaced under them — this is what stops iOS Korean (#748),
   autocorrect and dictation from doubling text.
2. **Structure is ours.** Enter, Backspace at a block start, selections across blocks or over objects,
   marks (also the system 格式 menu's `formatBold` etc.), paste, undo/redo: `preventDefault` and the Op.
3. **Compositions are the browser's.** Between compositionstart and compositionend nothing is cancelled
   and the composing block is not redrawn. At compositionend (synchronously) the block is read back and
   committed. A selection across blocks or over an object is deleted through the core at
   compositionstart, before the IME writes.
4. **Android (non-cancelable beforeinput).** Rule 1 covers text; when the browser changed structure
   itself (split or merged blocks in the DOM), the block list is redrawn from the core and the announced
   intent replayed (insertParagraph → `enter`, deleteContentBackward → `backspace`). After ProseMirror's
   DOMObserver/readDOMChange and Lexical's beforeinput handling (both MIT).

### Keeping the core selection aligned with the DOM during a composition

- The core is not told about marked text. Its selection stays where the composition started
  (`compBase` = the block's core text at compositionstart); `selectionchange` while composing is ignored.
- If the core's text for that block changes meanwhile (another device), the change is accepted; at
  commit the composed region is diffed against `compBase` and rebased onto the new text with
  `mapThrough`, then the block is redrawn once, after the IME let go.
- At commit the DOM caret is read and sent as `select`, so the core caret equals what the person sees.
- The view must therefore: honour `domCurrent` / `keepSelection` in `apply`, never redraw the
  composing block (`InputController.composingBlock`), and on `structure` reconcile the block list
  against the real DOM (a browser may have split or merged blocks).

## Measured browser behaviour (2026-12)

- **iOS 26 Safari, Korean 2-set:** no composition events at all. Each jamo is `deleteContentBackward`
  of the syllable plus `insertText` of the new one (or `insertReplacementText`). Rule 1 handles it.
- **An IME that unmarks and re-sends (#748's analysis of the desktop app):** compositionend commits the
  syllable, then a plain non-composing `insertText` with the same text arrives at the same caret. The
  pipeline cancels that one insert (same block, same offset, same text, within 100 ms and before the
  next key or composition); a syllable composed again on purpose goes through a composition and is kept.
- **iOS 26 Safari, pinyin / kana:** `deleteCompositionText` and `insertFromComposition` arrive
  *before* compositionend with `isComposing` true; Return confirms kana without a paragraph.
- **iOS autocorrect** = `insertReplacementText`; a tapped spelling suggestion = `insertText` over a
  selection; the 格式 › 粗体 menu = `beforeinput formatBold`.
- **iOS keyboard geometry:** with the keyboard up `visualViewport.offsetTop` grows with page scroll
  while client rects already start at the visible top, and `position:fixed` boxes shift by
  −offsetTop. So keyboard = layout − vv.height × scale, the bar hangs off `offsetTop + height`, and the
  visible band comes from a fixed probe (`visibleBand`). Radix popovers (fixed) land wrong; the 格式
  panel is therefore absolutely positioned inside the bar.
- **Chrome for Android 133 + Gboard (English):** plain `insertText`, no composition. A page wider than
  the screen widens the layout viewport and a `left:0;right:0` fixed bar with it, so the bar spans
  `--visual-left/--visual-width`.
- **Chromium CDP `Input.imeSetComposition`** with a real Gboard attached: Gboard ends the composition
  after a step or two; disable Gboard (`adb shell ime disable …LatinIME`) for the CDP scenarios.

## Tests

```sh
cd harness && npm i
npx playwright test --project=chromium --project=webkit   # IME matrix (CDP compositions, scripted WebKit/Firefox/iOS 26 orders)
node tests/android.mjs http://10.0.2.2:5191 [name]        # emulator Chrome over adb forward tcp:9333
node tests/shots.mjs <dir>                                 # desktop/phone, light/dark
```
