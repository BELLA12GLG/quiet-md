// 视频或文件 (src/editor/file.rs): the file card, the preview (a video in the page's own player, the
// audio player, a picture, a document's first lines or pages), its toolbar (全屏 · 下载 | 文本视图 ·
// 卡片视图 · 预览视图) and the inline chip (text.rs `paint_file`) with its hover card. Files come
// through the backend (`assetUrl`); the views change by `setBlock` with the file's `view`.
import { useEffect, useRef, useState, type ReactNode } from "react";
import type { BlockHost, BlockProps, InlineProps } from "../host";
import { tr } from "../host";
import { Button, Popover, PopoverAnchor, PopoverContent, Tooltip } from "../ui/index";
import { Icon } from "../ui/icon";
import { download, touchFirst, useAsset, useNear } from "../image/asset";

export interface FileInfo { src: string; srcKind?: string; name: string; size?: number; mime?: string; view?: "card" | "preview" | "inline" }
type Kind = "pdf" | "word" | "excel" | "ppt" | "video" | "audio" | "image" | "zip" | "text" | "code" | "other";

const ext = (name: string) => (name.includes(".") ? name.split(".").pop()!.toLowerCase() : "");
const has = (list: string, e: string) => list.split(" ").includes(e);
export function kindOf(name: string): Kind {
  const e = ext(name);
  if (e === "pdf") return "pdf";
  if (has("doc docx rtf pages odt wps", e)) return "word";
  if (has("xls xlsx csv numbers ods et", e)) return "excel";
  if (has("ppt pptx key odp dps", e)) return "ppt";
  if (has("mp4 mov m4v avi mkv webm wmv flv 3gp mpg mpeg", e)) return "video";
  if (has("mp3 m4a wav aac flac aiff aif caf ogg opus wma amr", e)) return "audio";
  if (has("png jpg jpeg gif webp bmp heic tif tiff svg", e)) return "image";
  if (has("zip rar 7z tar gz tgz bz2 xz", e)) return "zip";
  if (has("txt md markdown log", e)) return "text";
  if (has("rs js ts tsx jsx py go java c cc cpp h hpp json html css sh swift kt rb php xml yaml yml toml sql", e)) return "code";
  return "other";
}
/** What 预览视图 can show here: what a browser plays or draws (file.rs `preview_of`, for the web). */
function previewOf(name: string): Kind | null {
  const k = kindOf(name), e = ext(name);
  if (k === "zip" || k === "other" || k === "word" || k === "excel" || k === "ppt") return null;
  if (k === "audio" && !has("mp3 m4a wav aac flac ogg opus", e)) return null;
  if (k === "video" && !has("mp4 mov m4v webm", e)) return null;
  if (k === "image" && has("heic tif tiff", e)) return null;
  return k;
}
export const previewable = (name: string) => previewOf(name) != null;

/** The type's colour (file.rs `kind_color`: the content palette, Tailwind v4 500 shades; PDF and
 *  slides craft::R400 #fb2c36 and O400 #ff6900), in either look as on the desktop. */
const COLOR: Record<Kind, string> = {
  pdf: "#fb2c36", word: "#2b7fff", code: "#2b7fff", excel: "#00bc7d", ppt: "#ff6900", video: "#8e51ff",
  audio: "#00b8db", image: "#00bba7", zip: "#fe9a00", text: "#9ea4aa", other: "#9ea4aa",
};
const GLYPH: Record<Kind, string> = { pdf: "pdf", word: "word", excel: "excel", ppt: "ppt", video: "video", audio: "audio", image: "image", zip: "zip", code: "code", text: "text", other: "text" };

/** The type icon: a page in the type's colour, its folded corner and a white glyph. */
export function TypeIcon({ kind, size }: { kind: Kind; size: number }) {
  return <span className="qb-file-type" style={{ width: size, height: size }}>
    <span style={{ color: COLOR[kind] }}><Icon name="editor/file-page" size={size} /></span>
    <span className="fold"><Icon name="editor/file-fold" size={size} /></span>
    <span className="glyph"><Icon name={"editor/file-g-" + GLYPH[kind]} size={size} /></span>
  </span>;
}

/** `512 B`, `1.50KB`, `12.30MB`. */
export function formatSize(n: number): string {
  if (n < 1024) return `${n} B`;
  let v = n / 1024, i = 0;
  const units = ["KB", "MB", "GB"];
  while (v >= 1024 && i < units.length - 1) { v /= 1024; i++ }
  return `${v.toFixed(2)}${units[i]}`;
}
const clock = (t: number) => { const s = Math.max(0, Math.round(t || 0)); return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}` };

/** The file's size: the response's length (HEAD), or the bytes of a data: / blob: address. Null:
 *  not known (the card then says nothing rather than guess). */
function useSize(url: string | null): number | null | undefined {
  const [n, setN] = useState<number | null | undefined>(undefined);
  useEffect(() => {
    if (!url) return;
    let live = true;
    (async () => {
      if (/^(data|blob):/.test(url)) return (await (await fetch(url)).blob()).size;
      const r = await fetch(url, { method: "HEAD" });
      if (!r.ok) throw new Error(String(r.status));
      const len = r.headers.get("content-length");
      return len ? +len : null;
    })().then(v => live && setN(v), () => live && setN(null));
    return () => { live = false };
  }, [url]);
  return n;
}

/** The first lines of a text file (the web build's stand-in for Quick Look). */
function useText(url: string | null, on: boolean): string | null {
  const [t, setT] = useState<string | null>(null);
  useEffect(() => {
    if (!url || !on) return;
    let live = true;
    fetch(url).then(r => r.text()).then(s => live && setT(s.slice(0, 4000)), () => {});
    return () => { live = false };
  }, [url, on]);
  return t;
}

const open = (url: string | null) => { if (url) window.open(url, "_blank", "noopener") };

function useActive(wrap: React.RefObject<HTMLElement | null>, selected: boolean, editor: BlockHost, id: number) {
  const [active, setActive] = useState(false);
  useEffect(() => {
    if (!active) return;
    const away = (e: PointerEvent) => { const t = e.target as Element | null; if (!wrap.current?.contains(t) && !t?.closest?.("[data-qb-file-keep]")) setActive(false) };
    document.addEventListener("pointerdown", away, true);
    return () => document.removeEventListener("pointerdown", away, true);
  }, [active, wrap]);
  const select = () => {
    setActive(true);
    try { editor.exec({ op: "select", selection: { anchor: { block: id, offset: 0 }, head: { block: id, offset: 0 } } }) } catch { /* not a unit in this view */ }
  };
  return { on: selected || active, select, clear: () => setActive(false) };
}

function Tool({ tip, icon, pressed, onPress }: { tip: string; icon: string; pressed?: boolean; onPress(): void }) {
  return <Tooltip label={tip}><span className="qb-file-tool-wrap">
    <Button size="sm" className={"qb-file-tool" + (pressed !== undefined ? " toggle" : "")} selected={pressed} aria-pressed={pressed} aria-label={tip}
      onPointerDown={e => e.preventDefault()} onClick={e => { e.stopPropagation(); onPress() }}><Icon name={icon} size={16} /></Button>
  </span></Tooltip>;
}

export function FileBlock({ block, editor, selected }: BlockProps) {
  const f = (block.kind as unknown as { file: FileInfo }).file;
  const id = block.id;
  const wrap = useRef<HTMLDivElement>(null);
  const near = useNear(wrap);
  const asset = useAsset(editor, f.src, f.srcKind, near);
  const size = useSize(asset.url);
  const kind = kindOf(f.name);
  const pk = previewOf(f.name);
  const { on, select } = useActive(wrap, selected, editor, id);
  const [hover, setHover] = useState(false);
  const missing = asset.failed || size === null && !asset.url;
  // 预览视图 once there is something to show (as the desktop's needs the file's size first)
  const preview = f.view === "preview" && pk && !asset.failed ? pk : null;
  const t = (s: string) => tr(editor, s);
  const video = useRef<HTMLVideoElement>(null);
  const ro = !!(editor as { readOnly?: boolean }).readOnly;

  // A click on the selected attachment opens it; the first selects it.
  const click = (e: React.MouseEvent) => { if ((e.target as Element).closest("video, .qb-file-audio, button")) return; if (on || ro) open(asset.url); else select() };
  const setView = (view: "card" | "preview") => editor.exec({ op: "setBlock", block: id, kind: { t: "file", file: { ...f, view } } as never });
  const toInline = () => {
    try { editor.exec({ op: "fileToInline", block: id } as never) } catch (err) { console.warn("fileToInline is not in the engine yet", err) }
  };
  const ring = on ? " on" : hover ? " hover" : "";

  let body: ReactNode;
  if (preview === "audio") body = <AudioPlayer url={asset.url} name={f.name} editor={editor} cls={ring} />;
  else if (preview) {
    let content: ReactNode;
    if (preview === "video") content = asset.url
      ? <video ref={video} className="qb-file-video" src={asset.url} controls playsInline preload="metadata" />
      : <div className="qb-file-blank dark" />;
    else if (preview === "image") content = asset.url ? <img className="qb-file-pic" src={asset.url} alt="" draggable={false} /> : <div className="qb-file-blank"><TypeIcon kind={kind} size={64} /></div>;
    // (a data: address that isn't a PDF — the gallery's stand-ins — would show as text)
    else if (preview === "pdf") content = asset.url && !/^data:(?!application\/pdf)/.test(asset.url) ? <iframe className="qb-file-pdf" src={asset.url + "#toolbar=0&view=FitH"} title={f.name} /> : <div className="qb-file-blank"><TypeIcon kind={kind} size={64} /></div>;
    else content = <TextPreview url={asset.url} code={preview === "code"} kind={kind} />;
    body = <div className={"qb-file-preview" + (preview === "video" ? " video" : "") + ring}>
      <div className="qb-file-preview-in">{content}
        <div className="qb-file-foot"><TypeIcon kind={kind} size={20} /><span className="qb-file-foot-name">{f.name}</span></div>
      </div>
    </div>;
  } else {
    const av = kind === "video" || kind === "audio";
    body = <div className={"qb-file-card" + ring}>
      <span className="qb-file-card-icon"><TypeIcon kind={kind} size={48} /></span>
      <span className="qb-file-card-text">
        <span className="qb-file-card-name">{f.name}</span>
        <span className={"qb-file-card-size" + (missing ? " missing" : "")}>{missing ? t("文件不存在") : size != null ? formatSize(size) : " "}</span>
      </span>
      <Tooltip label={av ? t("播放") : t("预览")}>
        <button type="button" className="qb-file-open" disabled={!asset.url} aria-label={av ? t("播放") : t("预览")} onClick={e => { e.stopPropagation(); open(asset.url) }}>
          <Icon name={av ? "editor/circle-play" : "editor/eye-open"} size={20} />
        </button>
      </Tooltip>
    </div>;
  }

  return <div ref={wrap} className="qb-file" data-align={block.align}>
    <Popover open={on && !ro}>
      <PopoverAnchor asChild>
        <div className="qb-file-anchor" onClick={click} onPointerEnter={e => e.pointerType === "mouse" && setHover(true)} onPointerLeave={() => setHover(false)}>{body}</div>
      </PopoverAnchor>
      <PopoverContent side="top" align="center" sideOffset={8} className="qb-file-bar" data-qb-file-keep=""
        onOpenAutoFocus={e => e.preventDefault()} onCloseAutoFocus={e => e.preventDefault()} onInteractOutside={e => e.preventDefault()}>
        <div className="qb-file-bar-row">
          {pk && pk !== "audio" && <Tool tip={t("全屏")} icon="editor/maximize" onPress={() => (preview === "video" && video.current ? void video.current.requestFullscreen?.() : open(asset.url))} />}
          <Tool tip={t("下载")} icon="editor/download" onPress={() => asset.url && download(asset.url, f.name)} />
          <span className="qb-file-sep" />
          <Tool tip={t("文本视图")} icon="editor/view-text" pressed={false} onPress={toInline} />
          <Tool tip={t("卡片视图")} icon="editor/view-card" pressed={f.view !== "preview" || !pk} onPress={() => setView("card")} />
          {pk && <Tool tip={t("预览视图")} icon="editor/view-preview" pressed={f.view === "preview"} onPress={() => setView("preview")} />}
        </div>
      </PopoverContent>
    </Popover>
  </div>;
}

function TextPreview({ url, code, kind }: { url: string | null; code: boolean; kind: Kind }) {
  const text = useText(url, true);
  return text == null ? <div className="qb-file-blank"><TypeIcon kind={kind} size={64} /></div> : <div className={"qb-file-text" + (code ? " code" : "")}>{text}</div>;
}

/** The audio player (file.rs): the name and the time over a bar — play, progress, mute — in the card rim. */
function AudioPlayer({ url, name, editor, cls }: { url: string | null; name: string; editor: BlockHost; cls: string }) {
  const a = useRef<HTMLAudioElement>(null);
  const [st, setSt] = useState({ t: 0, d: 0, playing: false, muted: false, ok: true });
  const sync = () => { const e = a.current; if (e) setSt({ t: e.currentTime, d: isFinite(e.duration) ? e.duration : 0, playing: !e.paused, muted: e.muted, ok: !e.error }) };
  const bar = useRef<HTMLDivElement>(null);
  const seek = (x: number) => { const e = a.current, r = bar.current?.getBoundingClientRect(); if (e && r && st.d > 0) { e.currentTime = Math.min(Math.max((x - r.left) / r.width, 0), 1) * st.d; sync() } };
  const t = (s: string) => tr(editor, s);
  const frac = st.d > 0 ? Math.min(Math.max(st.t / st.d, 0), 1) : 0;
  const ok = !!url && st.ok;
  return <div className="qb-file-audio-wrap">
    {url && <audio ref={a} src={url} preload="metadata" onLoadedMetadata={sync} onTimeUpdate={sync} onPlay={sync} onPause={sync} onEnded={sync} onVolumeChange={sync} onError={sync} />}
    <div className="qb-file-audio-title"><span className="name">{name}</span><span className="time">{ok ? `${clock(st.t)} / ${clock(st.d)}` : t("无法播放")}</span></div>
    <div className={"qb-file-audio" + cls}>
      <Tooltip label={st.playing ? t("暂停") : t("播放")}>
        <button type="button" className="qb-file-shell" disabled={!ok} aria-label={st.playing ? t("暂停") : t("播放")} onClick={e => { e.stopPropagation(); const el = a.current; if (el) void (el.paused ? el.play() : el.pause()) }}>
          <Icon name={st.playing ? "editor/pause-filled" : "editor/play-filled"} size={18} />
        </button>
      </Tooltip>
      <div ref={bar} className="qb-file-progress" onPointerDown={e => { e.stopPropagation(); (e.currentTarget as Element).setPointerCapture(e.pointerId); seek(e.clientX) }} onPointerMove={e => e.buttons && seek(e.clientX)}>
        <div className="track"><div className="done" style={{ width: `${frac * 100}%` }} /></div>
      </div>
      <Tooltip label={st.muted ? t("取消静音") : t("静音")}>
        <button type="button" className="qb-file-shell" disabled={!ok} aria-label={st.muted ? t("取消静音") : t("静音")} onClick={e => { e.stopPropagation(); if (a.current) a.current.muted = !a.current.muted }}>
          <Icon name={st.muted ? "editor/volume-x" : "editor/volume-2"} size={18} />
        </button>
      </Tooltip>
    </div>
  </div>;
}

/** The inline attachment: the type icon at 1.15em and the name in the link colour. A click opens it;
 *  under the pointer (a tap on a phone) its card: 下载 | 文本视图 · 卡片视图 · 预览视图. */
export function FileChip({ object, block, offset, editor }: InlineProps) {
  const f = (object as unknown as { file: FileInfo }).file;
  const ref = useRef<HTMLSpanElement>(null);
  const asset = useAsset(editor, f.src, f.srcKind, true);
  const [card, setCard] = useState(false);
  const timer = useRef(0);
  const t = (s: string) => tr(editor, s);
  const touch = touchFirst();
  const show = (v: boolean, delay: number) => { clearTimeout(timer.current); timer.current = window.setTimeout(() => setCard(v), delay) };
  useEffect(() => () => clearTimeout(timer.current), []);
  const toFile = (view: "card" | "preview") => {
    setCard(false);
    try { editor.exec({ op: "inlineToFile", at: { block, offset }, view } as never) } catch (err) { console.warn("inlineToFile is not in the engine yet", err) }
  };
  return <Popover open={card} onOpenChange={setCard}>
    <PopoverAnchor asChild>
      <span ref={ref} className="qb-file-chip" role="link" tabIndex={-1}
        onPointerEnter={e => e.pointerType === "mouse" && show(true, 300)} onPointerLeave={e => e.pointerType === "mouse" && show(false, 200)}
        onClick={e => { e.preventDefault(); if (touch) setCard(c => !c); else open(asset.url) }}>
        <TypeIcon kind={kindOf(f.name)} size={0} />
        <span className="qb-file-chip-name">{f.name}</span>
      </span>
    </PopoverAnchor>
    <PopoverContent side="top" align="center" sideOffset={4} className="qb-file-bar" onOpenAutoFocus={e => e.preventDefault()}
      onPointerEnter={() => clearTimeout(timer.current)} onPointerLeave={() => !touch && show(false, 200)}>
      <div className="qb-file-bar-row">
        {touch && <Tool tip={t("预览")} icon="editor/eye-open" onPress={() => { setCard(false); open(asset.url) }} />}
        <Tool tip={t("下载")} icon="editor/download" onPress={() => { setCard(false); if (asset.url) download(asset.url, f.name) }} />
        <span className="qb-file-sep" />
        <Tool tip={t("文本视图")} icon="editor/view-text" pressed onPress={() => setCard(false)} />
        <Tool tip={t("卡片视图")} icon="editor/view-card" pressed={false} onPress={() => toFile("card")} />
        {previewable(f.name) && <Tool tip={t("预览视图")} icon="editor/view-preview" pressed={false} onPress={() => toFile("preview")} />}
      </div>
    </PopoverContent>
  </Popover>;
}
