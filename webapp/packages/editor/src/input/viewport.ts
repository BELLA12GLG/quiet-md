// The on-screen keyboard and the caret. iOS Safari never resizes the layout viewport for the keyboard
// (it pans the visual viewport over it); Android Chrome resizes it only with
// `<meta name="viewport" content="…, interactive-widget=resizes-content">`. Both report the keyboard
// through `visualViewport`, so the keyboard's height is taken from there and published on <html> as
// `--keyboard-inset` (px, the editor pads its bottom by it) and `--visual-bottom` (px from the layout
// viewport's top to the visible area's bottom: the keyboard bar's `top` hangs off it), with
// `data-keyboard="up"` while it is up. The keyboard is `layout height − visual height × scale`, not
// `layout − (visual height + offsetTop)`: iOS 26 Safari grows `offsetTop` with the page's scroll while
// the keyboard is up (measured: 714 − (377 + 333)), which would read as no keyboard at all. After every change and caret move the caret is
// scrolled into the part of the page the keyboard and the bar leave visible, as Feishu keeps it.

export interface KeyboardState { inset: number; up: boolean; viewportHeight: number; viewportTop: number; /** offsetTop + height */ bottom: number }

/** Below this a difference between layout and visual viewport is a URL bar sliding, not a keyboard. */
const MIN_KEYBOARD = 120;

export function watchKeyboard(onChange?: (s: KeyboardState) => void): () => void {
  const vv = window.visualViewport;
  const html = document.documentElement;
  let last = "";
  const update = () => {
    const h = vv ? vv.height : window.innerHeight;
    const top = vv ? vv.offsetTop : 0;
    const scale = vv ? vv.scale : 1;
    // Layout viewport bottom minus visual viewport bottom: the keyboard (iOS) or 0 once the layout
    // viewport itself shrank (Android with resizes-content). A virtualKeyboard API answer wins.
    const vk = (navigator as Navigator & { virtualKeyboard?: { boundingRect: DOMRect } }).virtualKeyboard;
    const layout = document.documentElement.clientHeight;
    let inset = Math.max(0, Math.round(layout - h * scale));
    if (vk && vk.boundingRect.height > 0) inset = Math.round(vk.boundingRect.height);
    const up = inset >= MIN_KEYBOARD || (focusedEditable() && matchMedia("(pointer: coarse)").matches && layout < screenHeight() * 0.7);
    const bottom = Math.round(top + h);
    // Left and width too: a page that overflows sideways widens the layout viewport (and with it a
    // `left:0;right:0` fixed bar) past the screen on Chrome for Android; the bar spans what is seen.
    const left = vv ? Math.round(vv.offsetLeft) : 0, width = vv ? Math.round(vv.width) : window.innerWidth;
    const key = `${inset}/${bottom}/${up}/${left}/${width}`;
    if (key !== last) {
      last = key;
      html.style.setProperty("--keyboard-inset", `${up ? inset : 0}px`);
      html.style.setProperty("--visual-bottom", `${up ? bottom : layout}px`);
      html.style.setProperty("--visual-height", `${Math.round(h)}px`);
      html.style.setProperty("--visual-top", `${Math.round(top)}px`);
      html.style.setProperty("--visual-left", `${left}px`);
      html.style.setProperty("--visual-width", `${width}px`);
    }
    if (up) html.dataset.keyboard = "up"; else delete html.dataset.keyboard;
    onChange?.({ inset: up ? inset : 0, up, viewportHeight: h, viewportTop: top, bottom });
  };
  update();
  vv?.addEventListener("resize", update);
  vv?.addEventListener("scroll", update);
  window.addEventListener("resize", update);
  document.addEventListener("focusin", update);
  document.addEventListener("focusout", update);
  return () => {
    vv?.removeEventListener("resize", update);
    vv?.removeEventListener("scroll", update);
    window.removeEventListener("resize", update);
    document.removeEventListener("focusin", update);
    document.removeEventListener("focusout", update);
  };
}

const screenHeight = () => Math.max(window.screen?.height ?? 0, window.outerHeight || 0);
function focusedEditable(): boolean {
  const a = document.activeElement as HTMLElement | null;
  return !!a && (a.isContentEditable || a.tagName === "INPUT" || a.tagName === "TEXTAREA");
}

/** The caret's rectangle on screen, or the start of its block's line when the range has none
 *  (a caret in an empty line has no client rects in WebKit). */
export function caretRect(): DOMRect | null {
  const s = document.getSelection();
  if (!s || !s.rangeCount) return null;
  const r = s.getRangeAt(0).cloneRange();
  r.collapse(s.focusNode === r.endContainer && s.focusOffset === r.endOffset ? false : true);
  const rects = r.getClientRects();
  if (rects.length) return rects[rects.length - 1]!;
  const n = r.startContainer;
  const el = (n.nodeType === Node.ELEMENT_NODE ? n : n.parentElement) as HTMLElement | null;
  if (!el) return null;
  const child = el.childNodes[r.startOffset];
  const box = (child instanceof HTMLElement ? child : el).getBoundingClientRect();
  return new DOMRect(box.left, box.top, 1, Math.max(box.height, 16));
}

function scroller(el: HTMLElement): HTMLElement {
  for (let n: HTMLElement | null = el; n; n = n.parentElement) {
    const o = getComputedStyle(n).overflowY;
    if ((o === "auto" || o === "scroll") && n.scrollHeight > n.clientHeight) return n;
  }
  return (document.scrollingElement as HTMLElement) ?? document.documentElement;
}

/** Where the visible area is in client (getBoundingClientRect) coordinates. Per the spec it is
 *  [offsetTop, offsetTop + height]; iOS 26 Safari with the keyboard up reports an offsetTop that has
 *  grown with the page's scroll while client coordinates already start at the visible top, and puts
 *  position: fixed boxes that much higher. A fixed probe at top 0 tells the two apart: the visible top
 *  is the probe's client top plus offsetTop in both. */
let probe: HTMLElement | null = null;
export function visibleBand(): { top: number; bottom: number } {
  const vv = window.visualViewport;
  if (!vv) return { top: 0, bottom: window.innerHeight };
  if (!probe || !probe.isConnected) {
    probe = document.createElement("div");
    probe.setAttribute("aria-hidden", "true");
    probe.style.cssText = "position:fixed;top:0;left:0;width:0;height:0;pointer-events:none;visibility:hidden";
    document.body.appendChild(probe);
  }
  const top = probe.getBoundingClientRect().top + vv.offsetTop;
  return { top, bottom: top + vv.height };
}

/** Scroll so the caret sits at least `margin` px clear of the keyboard bar's top (`bottomReserve`:
 *  the bar's height) and of the visible top. Only scrolls when it is out of that band. */
export function keepCaretVisible(root: HTMLElement, bottomReserve = 0, margin = 24): void {
  const r = caretRect();
  if (!r) return;
  const band = visibleBand();
  const top = band.top;
  const bottom = band.bottom - bottomReserve;
  const sc = scroller(root);
  const scTop = sc === document.scrollingElement ? top : Math.max(top, sc.getBoundingClientRect().top);
  let dy = 0;
  if (r.bottom + margin > bottom) dy = r.bottom + margin - bottom;
  else if (r.top - margin < scTop) dy = r.top - margin - scTop;
  if (Math.abs(dy) < 1) return;
  if (sc === document.scrollingElement) window.scrollBy({ top: dy, behavior: "instant" as ScrollBehavior });
  else sc.scrollTop += dy;
}

/** The selection brought to the middle of the page's scroller (a 搜索 hit opened: search.rs reveal_body_hit
 *  scrolls it to the centre); false when there is no selection drawn in `root`. */
export function centerSelection(root: HTMLElement): boolean {
  const s = getSelection();
  if (!s?.rangeCount || !root.contains(s.anchorNode)) return false;
  const r = s.getRangeAt(0).getBoundingClientRect();
  if (!r.width && !r.height) return false;
  const band = visibleBand(), sc = scroller(root);
  const top = sc === document.scrollingElement ? band.top : Math.max(band.top, sc.getBoundingClientRect().top);
  const bottom = sc === document.scrollingElement ? band.bottom : Math.min(band.bottom, sc.getBoundingClientRect().bottom);
  const dy = r.top + r.height / 2 - (top + bottom) / 2;
  if (Math.abs(dy) < 1) return true;
  if (sc === document.scrollingElement) window.scrollBy({ top: dy, behavior: "instant" as ScrollBehavior });
  else sc.scrollTop += dy;
  return true;
}
