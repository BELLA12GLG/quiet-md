// The board itself: the official @excalidraw/excalidraw (0.18, MIT), loaded only when a board is
// opened (BoardEditor imports this module lazily, so Excalidraw and its CSS stay out of the page's
// first bundle). What it shows comes from fdl_core (convert.ts); what it changes goes back the same
// way, debounced, and only when the scene really changed (selection, scrolling and the tool don't
// write). Chrome: Excalidraw's own, in the desktop board's arrangement (src/board/chrome:
// the main menu's items and order, no collaboration / AI / socials, the welcome column without
// logo or arrows) and looks (styles.css: the app's design tokens, Nucleo's icons).
import "@excalidraw/excalidraw/index.css";
import "./excalidraw.css";
import { Excalidraw, MainMenu, WelcomeScreen, serializeAsJSON, convertToExcalidrawElements, CaptureUpdateAction } from "@excalidraw/excalidraw";
import type { ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { fromExcalidraw, toExcalidraw, type AssetHost, type ExScene, type FileData, type FileRecords } from "./convert";
import { installFonts } from "./assets";
import { fontsFor, widenTexts } from "./preview";
import { MermaidDialog } from "./mermaid";
import { t, excalidrawLang } from "./strings";

export interface ExcalidrawViewProps {
  /** The compact scene (a block's), or a `.excalidraw` file's text when `isFile`. */
  scene: string;
  isFile?: boolean;
  host: AssetHost;
  dark: boolean;
  /** The app's interface language (zh, en, ja…). */
  lang?: string;
  readOnly?: boolean;
  /** A changed scene, compact (`boardScene`), the desktop's way. */
  onScene(scene: string): void;
  /** Esc with nothing selected (`BoardAction::Close` on the desktop), the main menu's 关闭. */
  onClose?(): void;
  /** For tests and the host: the API once Excalidraw is up. */
  onApi?(api: ExcalidrawImperativeAPI): void;
  /** Phones: Excalidraw's mobile layout (tools at the foot, panels as sheets). */
  phone?: boolean;
}

/** What a change has to differ in to be worth a save: elements' versions, the saved appState, the pictures. */
function sceneKey(elements: readonly any[], appState: any, files: Record<string, unknown>): string {
  let v = elements.length;
  for (const e of elements) v = (Math.imul(v, 31) + (e.version ^ e.versionNonce)) | 0;
  return `${v}|${appState.viewBackgroundColor}|${appState.gridSize}|${appState.gridStep}|${appState.gridModeEnabled}|${JSON.stringify(appState.lockedMultiSelections ?? {})}|${Object.keys(files).length}`;
}

export default function ExcalidrawView(p: ExcalidrawViewProps) {
  // the extra tools' "Generate", written into Excalidraw (vite.ts swaps it for this), as the desktop's toolbar.rs
  (globalThis as { __quietBoardGenerate?: string }).__quietBoardGenerate = t(p.lang, "生成", "Generate");
  const [api, setApi] = useState<ExcalidrawImperativeAPI | null>(null);
  const records = useRef<FileRecords>(new Map());
  const last = useRef<string | null>(null);
  const lastKey = useRef<string | null>(null);
  const pending = useRef<{ els: readonly any[]; app: any; files: Record<string, FileData> } | null>(null);
  const timer = useRef<number | null>(null);
  const saving = useRef<Promise<void>>(Promise.resolve());
  const props = useRef(p);
  props.current = p;
  const [mermaid, setMermaid] = useState(false);
  installFonts();

  // The scene as Excalidraw takes it; what we were given is the first "last written".
  // Once their fonts are in, texts too narrow for their words are widened (widenTexts), or
  // Excalidraw would clip them; the desktop draws them whole, wrapped as saved.
  const initial = useMemo<Promise<ExScene>>(() => toExcalidraw(p.scene, p.host, p.isFile).then(async ({ data, records: r }) => {
    records.current = r;
    await fontsFor(data.elements as any[]);
    data = { ...data, elements: widenTexts(data.elements as any[]) as any };
    return { ...data, appState: { ...data.appState, theme: p.dark ? "dark" : "light" }, scrollToContent: true } as ExScene;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }), []);
  useEffect(() => { void initial.then(async d => { last.current = await fromExcalidraw(serializeAsJSON(d.elements, d.appState as any, {}, "local"), d.files, records.current, p.host) }) }, [initial]);

  const flush = useCallback(() => {
    if (timer.current != null) { clearTimeout(timer.current); timer.current = null }
    const now = pending.current;
    pending.current = null;
    if (!now) return saving.current;
    saving.current = saving.current.then(async () => {
      const json = serializeAsJSON(now.els as any, now.app, {}, "local");
      const scene = await fromExcalidraw(json, now.files, records.current, props.current.host);
      if (last.current === null) await initial;
      if (scene !== last.current) { last.current = scene; props.current.onScene(scene) }
    }).catch(e => console.error("board save", e));
    return saving.current;
  }, [initial]);

  const [zoom, setZoom] = useState(1);
  const onChange = useCallback((els: readonly any[], app: any, files: any) => {
    setZoom(app.zoom.value);
    if (props.current.readOnly) return;
    const key = sceneKey(els, app, files);
    if (key === lastKey.current) return;
    const first = lastKey.current === null;
    lastKey.current = key;
    if (first) return;
    pending.current = { els, app, files };
    if (timer.current != null) clearTimeout(timer.current);
    // while a pointer is down the scene changes every frame: write after it settles
    timer.current = window.setTimeout(flush, 400);
  }, [flush]);

  // closing (or leaving the page) writes what is pending
  useEffect(() => {
    const out = () => { void flush() };
    window.addEventListener("pagehide", out);
    return () => { window.removeEventListener("pagehide", out); void flush() };
  }, [flush]);

  // a phone opens on the whole board, scaled down to fit (scrollToContent only centres it)
  useEffect(() => {
    if (!api || !props.current.phone) return;
    void initial.then(() => setTimeout(() => {
      const els = api.getSceneElements();
      if (!els.length) return;
      let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
      for (const e of els) { x0 = Math.min(x0, e.x, e.x + e.width); y0 = Math.min(y0, e.y, e.y + e.height); x1 = Math.max(x1, e.x, e.x + e.width); y1 = Math.max(y1, e.y, e.y + e.height) }
      const s = api.getAppState(), pad = 24;
      const z = Math.max(0.1, Math.min(1, (s.width - pad * 2) / (x1 - x0 || 1), (s.height - 160) / (y1 - y0 || 1)));
      api.updateScene({ appState: { zoom: { value: z as any }, scrollX: s.width / 2 / z - (x0 + x1) / 2, scrollY: s.height / 2 / z - (y0 + y1) / 2 }, captureUpdate: CaptureUpdateAction.NEVER });
    }, 50));
  }, [api, initial]);
  // the API on the root element too, for tests and tools that only have the DOM
  useEffect(() => { if (api) { props.current.onApi?.(api); if (root.current) (root.current as any).__api = api } }, [api]);
  useEffect(() => { api?.updateScene({ appState: { theme: p.dark ? "dark" : "light" }, captureUpdate: CaptureUpdateAction.NEVER }) }, [api, p.dark]);

  // Esc on an empty selection closes the board (the desktop's way back, besides the breadcrumb)
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = root.current;
    if (!el || !p.onClose) return;
    const key = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || !api) return;
      const s = api.getAppState();
      const busy = Object.keys(s.selectedElementIds).length || s.editingTextElement || s.openDialog || s.openMenu || s.openPopup || s.newElement || s.multiElement || document.querySelector(".excalidraw .dropdown-menu, .excalidraw .Island.popover, .qb-dialog");
      if (busy) return;
      e.preventDefault();
      void flush().then(() => props.current.onClose?.());
    };
    el.addEventListener("keydown", key);
    return () => el.removeEventListener("keydown", key);
  }, [api, flush, p.onClose]);

  // "Mermaid to Excalidraw" in the more-tools menu opens our dialog (fdl_core's parser, as the desktop) instead of upstream's
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const click = (e: MouseEvent) => {
      const item = (e.target as HTMLElement).closest?.('[data-testid="toolbar-embeddable"] ~ *, .dropdown-menu-item');
      if (!item || !/Mermaid/i.test(item.textContent ?? "")) return;
      e.preventDefault(); e.stopPropagation();
      setMermaid(true);
      api?.updateScene({ appState: { openMenu: null, openPopup: null }, captureUpdate: CaptureUpdateAction.NEVER });
      (document.activeElement as HTMLElement | null)?.blur?.();
    };
    el.addEventListener("click", click, true);
    return () => el.removeEventListener("click", click, true);
  }, [api]);

  const insertMermaid = useCallback((skeletons: any[], files: Record<string, FileData>) => {
    if (!api) return;
    const els = convertToExcalidrawElements(skeletons, { regenerateIds: true });
    if (Object.keys(files).length) api.addFiles(Object.values(files) as any);
    // at the view's centre, selected, the view fit to them if they don't fit (`insertToEditor`, fit: scale-down)
    const s = api.getAppState();
    let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
    for (const e of els) { x0 = Math.min(x0, e.x); y0 = Math.min(y0, e.y); x1 = Math.max(x1, e.x + e.width); y1 = Math.max(y1, e.y + e.height) }
    const cx = -s.scrollX + s.width / 2 / s.zoom.value, cy = -s.scrollY + s.height / 2 / s.zoom.value;
    const dx = cx - (x0 + x1) / 2, dy = cy - (y0 + y1) / 2;
    const moved = els.map(e => ({ ...e, x: e.x + dx, y: e.y + dy }));
    api.updateScene({ elements: [...api.getSceneElementsIncludingDeleted(), ...moved], appState: { selectedElementIds: Object.fromEntries(moved.map(e => [e.id, true])) }, captureUpdate: CaptureUpdateAction.IMMEDIATELY });
    api.setViewport({ target: moved, fit: "scale-down" });
    setMermaid(false);
  }, [api]);

  // the footer's − 100% + (the desktop's ZoomBar), in place of upstream's zoom menu
  const [slot, setSlot] = useState<Element | null>(null);
  useEffect(() => {
    if (!api || !root.current) return;
    const find = () => { const z = root.current?.querySelector(".zoom-actions") ?? null; setSlot(s => s === z ? s : z) };
    find();
    const o = new MutationObserver(find);
    o.observe(root.current, { childList: true, subtree: true });
    return () => o.disconnect();
  }, [api]);
  const zoomTo = useCallback((v: number) => {
    if (!api) return;
    const s = api.getAppState();
    const z = Math.min(30, Math.max(0.1, Math.round(v * 10) / 10));
    // about the view's centre, as upstream's zoom actions
    const cx = s.width / 2, cy = s.height / 2;
    const sx = cx / s.zoom.value - s.scrollX, sy = cy / s.zoom.value - s.scrollY;
    api.updateScene({ appState: { zoom: { value: z as any }, scrollX: cx / z - sx, scrollY: cy / z - sy }, captureUpdate: CaptureUpdateAction.NEVER });
  }, [api]);
  // into Excalidraw's own footer (its chrome, not one of ours: no popover, no @quiet/ui)
  const zoomBar = slot && createPortal(
    <div className="qb-zoom">
      <button type="button" aria-label={t(p.lang, "缩小", "Zoom out")} title={t(p.lang, "缩小", "Zoom out")} disabled={zoom <= 0.1} onClick={() => zoomTo(zoom - 0.1)}><span className="qb-board-icon" style={{ ["--qb-i" as any]: "var(--qbi-minus)" }} /></button>
      <button type="button" className="qb-zoom-reset" title={t(p.lang, "重置缩放", "Reset zoom")} onClick={() => zoomTo(1)}>{Math.round(zoom * 100)}%</button>
      <button type="button" aria-label={t(p.lang, "放大", "Zoom in")} title={t(p.lang, "放大", "Zoom in")} disabled={zoom >= 30} onClick={() => zoomTo(zoom + 0.1)}><span className="qb-board-icon" style={{ ["--qb-i" as any]: "var(--qbi-plus)" }} /></button>
    </div>, slot);

  return (
    <div ref={root} className={`qb-excalidraw${p.dark ? " qb-dark" : ""}${p.phone ? " qb-phone" : ""}`} data-board-editor="">
      <Excalidraw
        onExcalidrawAPI={setApi}
        initialData={initial as any}
        onChange={onChange}
        theme={p.dark ? "dark" : "light"}
        langCode={excalidrawLang(p.lang)}
        viewModeEnabled={p.readOnly}
        aiEnabled={false}
        isCollaborating={false}
        handleKeyboardGlobally={false}
        // the keys are the board's once it opens (a page, or a block opened to edit), as the desktop's BoardView takes focus
        autoFocus
        detectScroll
        UIOptions={{ canvasActions: { toggleTheme: false, saveToActiveFile: false, saveAsImage: true, export: { saveFileToDisk: true }, loadScene: true, clearCanvas: true, changeViewBackgroundColor: true }, tools: { image: true } }}
      >
        <MainMenu>
          <MainMenu.DefaultItems.LoadScene />
          <MainMenu.DefaultItems.Export />
          <MainMenu.DefaultItems.SaveAsImage />
          <MainMenu.DefaultItems.CommandPalette />
          <MainMenu.DefaultItems.SearchMenu />
          <MainMenu.DefaultItems.Help />
          <MainMenu.DefaultItems.ClearCanvas />
          <MainMenu.Separator />
          <MainMenu.DefaultItems.ChangeCanvasBackground />
        </MainMenu>
        <WelcomeScreen>
          <WelcomeScreen.Center>
            <WelcomeScreen.Center.Heading>{t(p.lang, "图，化繁为简。", "Diagrams. Made. Simple.")}</WelcomeScreen.Center.Heading>
            <div className="qb-welcome-hint">{t(p.lang, "选择工具并开始绘图！", "Pick a tool & Start drawing!")}</div>
            <WelcomeScreen.Center.Menu>
              <WelcomeScreen.Center.MenuItemHelp />
            </WelcomeScreen.Center.Menu>
          </WelcomeScreen.Center>
        </WelcomeScreen>
      </Excalidraw>
      {zoomBar}
      {mermaid && <MermaidDialog lang={p.lang} dark={p.dark} onInsert={insertMermaid} onClose={() => setMermaid(false)} />}
    </div>
  );
}
