// A cell as the grid shows it (src/table/grid.rs `cell_view`): text clipped or wrapped, numbers on
// the right in tabular figures, options as chips, ticks, stars, a bar for 进度, links and files as
// tags. What a cell says comes from the engine (`Cell.d`, the desktop's display text).
import { NoteCell } from "./notes";
import * as React from "react";
import { Badge, Checkbox } from "@quiet/ui";
import {
  FtAttachIcon, FtCheckIcon, FtDateIcon, FtLinkIcon, FtLockIcon, FtMultiIcon, FtNumberIcon, FtPersonIcon, FtSelectIcon, FtTextIcon,
  DocIcon, LinkIcon, SearchIcon, SigmaIcon, StarIcon,
} from "@quiet/ui/icons";
import type { Cell, Field, FieldType, Id, Value } from "./types";
import { valueOf } from "./types";

/** The glyph a field's header shows (style.rs `field_glyph`). */
export function FieldGlyph({ ty, primary, className = "size-4 shrink-0 text-muted-foreground" }: { ty: FieldType; primary?: boolean; className?: string }) {
  if (primary) return <FtLockIcon className={className} />;
  const I = glyphOf(ty);
  return <I className={className} />;
}
export function glyphOf(ty: FieldType) {
  switch (ty) {
    case "single_select": return FtSelectIcon;
    case "multi_select": return FtMultiIcon;
    case "checkbox": return FtCheckIcon;
    case "number": case "currency": case "auto_number": case "progress": return FtNumberIcon;
    case "formula": return SigmaIcon;
    case "rating": return StarIcon;
    case "date": case "created_time": case "modified_time": return FtDateIcon;
    case "url": return FtLinkIcon;
    case "link": return LinkIcon;
    case "lookup": return SearchIcon;
    case "attachment": return FtAttachIcon;
    case "person": return FtPersonIcon;
    case "note": return DocIcon;
    default: return FtTextIcon;
  }
}

export const isNumeric = (f: Field) => ["number", "currency", "auto_number", "progress"].includes(f.ty) || (f.ty === "formula" && false);

export function optionOf(f: Field, id: Id) { return f.opts.options?.find(o => o.id === id) }

/** 评分: the field's stars, picked ones lit (click sets, the same star again clears). */
export function Stars({ n, max, onPick }: { n: number; max: number; onPick?: (n: number) => void }) {
  return (
    <span className="qt-stars" onMouseDown={onPick ? e => e.stopPropagation() : undefined}>
      {Array.from({ length: max }, (_, i) => (
        <span key={i} data-off={i >= n || undefined} onClick={onPick ? () => onPick(i + 1 === n ? 0 : i + 1) : undefined} style={{ cursor: onPick ? "pointer" : undefined }}>
          <StarIcon size={15} />
        </span>
      ))}
    </span>
  );
}

function initials(name: string) { const s = name.trim(); return s ? [...s][0]!.toUpperCase() : "?" }
function hash(s: string) { let h = 0; for (const c of s) h = (h * 31 + c.charCodeAt(0)) | 0; return Math.abs(h) }

export function Person({ name }: { name: string }) {
  const slot = hash(name) % 10;
  return (
    <span className="qt-person" style={{ "--chip-bg": `var(--p-chip-${slot})`, "--chip-fg": `var(--p-chip-${slot}-text)` } as React.CSSProperties}>
      <b>{initials(name)}</b>{name}
    </span>
  );
}

const split = (d: string) => d.split(/[,，、]\s*/).map(s => s.trim()).filter(Boolean);

/** One cell's content. `onToggle` / `onRate` edit in place (a checkbox, stars), as the desktop does. */
export function CellContent({ field, cell, wrap, onToggle, onRate, onOpenLink }: {
  field: Field; cell: Cell | undefined; wrap: boolean;
  onToggle?: (on: boolean) => void; onRate?: (n: number) => void; onOpenLink?: (rec: Id) => void;
}) {
  const v: Value = cell?.v ?? "Empty";
  const d = cell?.d ?? "";
  const err = valueOf.error(v);
  if (err !== null) return <span className="qt-text text-destructive" title={err}>#{err}</span>;
  switch (field.ty) {
    case "checkbox":
      return <Checkbox checked={valueOf.bool(v)} onPointerDown={e => { e.preventDefault(); e.stopPropagation() }} onMouseDown={e => e.preventDefault()} onCheckedChange={c => onToggle?.(c === true)} disabled={!onToggle} aria-label={field.name} />;
    case "single_select": case "multi_select": {
      const ids = valueOf.select(v);
      return <span className="qt-chips">{ids.map(id => { const o = optionOf(field, id); return o ? <Badge key={id} chip={o.color}>{o.name}</Badge> : null })}</span>;
    }
    case "rating": {
      const n = valueOf.num(v) ?? 0;
      return <Stars n={n} max={field.opts.max ?? 5} onPick={onRate} />;
    }
    case "progress": {
      const n = valueOf.num(v);
      if (n === null) return null;
      return <><span className="qt-progress"><i style={{ width: `${Math.max(0, Math.min(1, n)) * 100}%` }} /></span><span className="text-xs text-muted-foreground tabular-nums w-10 text-right">{d}</span></>;
    }
    case "person": return <span className="qt-chips">{split(d).map((n, i) => <Person key={i} name={n} />)}</span>;
    case "link": {
      const l = cell?.l ?? [];
      return <span className="qt-chips">{l.map(([id, title]) => <Badge key={id} variant="secondary" className="cursor-pointer" onMouseDown={e => { if (onOpenLink) { e.stopPropagation() } }} onClick={() => onOpenLink?.(id)}>{title || "未命名记录"}</Badge>)}</span>;
    }
    case "attachment": return <span className="qt-chips">{valueOf.files(v).map((f, i) => <span key={i} className="qt-file" title={f.path}><FtAttachIcon className="size-3 shrink-0" />{f.name}</span>)}</span>;
    case "url": return d ? <a className="qt-link qt-text" href={/^[a-z]+:/i.test(d) ? d : `https://${d}`} target="_blank" rel="noreferrer" onMouseDown={e => e.stopPropagation()} onClick={e => { if (!(e.metaKey || e.ctrlKey)) e.preventDefault() }} title="⌘ 点按打开">{d}</a> : null;
    case "email": return d ? <span className="qt-text qt-link">{d}</span> : null;
    case "note": return <NoteCell href={valueOf.text(v) ?? ""} fallback={cell?.note ?? d} />;
    case "lookup": case "formula":
      if (typeof v === "object" && "List" in v && v.List.every(x => typeof x === "object" && "Select" in x)) return <span className="qt-text">{d}</span>;
      return <span className="qt-text">{d}</span>;
    default:
      return <span className="qt-text" style={wrap ? undefined : undefined}>{d}</span>;
  }
}

/** Whether the field's cells sit on the right (numbers). */
export function rightAligned(f: Field, meta: { numeric: boolean } | undefined) {
  return !!meta?.numeric && f.ty !== "rating" && f.ty !== "progress";
}
