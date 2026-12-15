// 笔记 cells (src/table/notes.rs; docs/design/DATA_TABLE_DIRECTION.md 3.5): a cell is one note, a document
// of the library, and holds its path relative to the table file (`noteHref`, fdl_core field::note_href).
// Here, over the views' Backend (any host): what a cell shows (the note's title, 空笔记, 找不到笔记), making a
// note for an empty cell in the folder 「<表名> · 笔记」 beside the table, pointing a cell at a note there
// already is, the note itself edited in 记录详情 (the editor, saved through the backend like any page), cells
// following a note renamed or moved, the notes that go to the 回收站 with their records or column (asked
// first) and come back with undo. Only a table that is a file of the library (a page of its own, not one
// kept inside a page) can have 笔记 columns.
import * as React from "react";
import type { Backend, Entry } from "@quiet/backend";
import type { DocSession } from "@quiet/core";
import {
  Button, Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList, Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
  Popover, PopoverAnchor, PopoverContent, Tip,
} from "@quiet/ui";
import { ChevronRightIcon, DocIcon, LinkIcon, MaximizeIcon, PlusIcon, XIcon } from "@quiet/ui/icons";
import { t } from "@quiet/ui/i18n";
import type { TableSession } from "./engine";
import type { Id } from "./types";

/** What of the Backend the notes use. */
export type NotesBackend = Pick<Backend, "roots" | "list" | "create" | "open" | "save" | "trash"> & Partial<Pick<Backend, "restore" | "onChange">>;

export interface NoteInfo { path: string; title: string; empty: boolean }
type Cell = [Id, Id, string];
const key = (r: Id, f: Id) => `${r}:${f}`;

// ---- paths (fdl_core layout::relative / resolve, field::note_href / note_rel)

const folderOf = (rel: string) => rel.includes("/") ? rel.slice(0, rel.lastIndexOf("/")) : "";
const baseName = (rel: string) => rel.slice(rel.lastIndexOf("/") + 1);
function relative(from: string, to: string): string {
  const a = from.split("/").filter(Boolean), b = to.split("/").filter(Boolean);
  let common = 0; while (common < a.length && common < b.length && a[common] === b[common]) common++;
  return [...Array(a.length - common).fill(".."), ...b.slice(common)].join("/");
}
function resolve(from: string, href: string): string | null {
  if (!href || href.startsWith("/") || href.startsWith("\\") || href.includes("://") || href.startsWith("#")) return null;
  const parts = from.split("/").filter(Boolean);
  for (const p of href.split(/[#?]/)[0]!.split(/[/\\]/)) {
    if (p === "" || p === ".") continue;
    if (p === "..") { if (!parts.length) return null; parts.pop() } else parts.push(p);
  }
  return parts.length ? parts.join("/") : null;
}
export const noteHref = (table: string, note: string) => relative(folderOf(table), note);
export const noteRel = (table: string, href: string) => resolve(folderOf(table), href);
/** The folder a table's notes go in: 「书单 · 笔记」 beside `书单.sqlite`; the table's own folder when it is
 *  the 正文 of one named as it is (`书单/书单.sqlite`, an older build's way). */
export function notesDir(rel: string): string {
  const dir = folderOf(rel), file = baseName(rel), stem = file.includes(".") ? file.slice(0, file.lastIndexOf(".")) : file;
  if (dir.split("/").pop() === stem) return dir;
  const name = `${stem} · ${t("笔记", "Notes")}`;
  return dir ? `${dir}/${name}` : name;
}
const hidden = (rel: string) => rel.split("/").some(p => p.startsWith("."));
const titleOf = (n: NoteInfo) => n.title.trim() || t("未命名文档", "Untitled");

/** The table's notes: what its cells point at, where new ones go, which are its own. */
export class Notes {
  /** Documents of the table's top-level folder by their file (relative to it). */
  index = new Map<string, NoteInfo>();
  /** The table's file from its top-level folder; null: no notes here (a table inside a page, not listed). */
  rel: string | null = null;
  private root: string | null = null;
  private tableParent: string | null = null;
  dir = "";
  private folder: string | null = null;
  /** Notes this view made or sent to the 回收站, by path: where they were. */
  mine = new Map<string, string>();
  gone = new Set<string>();
  /** What each cell pointed at when last seen (a note renamed elsewhere is still found). */
  ids = new Map<string, string>();
  private empty = new Set<string>();
  version = 0;
  private ls = new Set<() => void>();
  /** The library changed here (a note or its folder made, trashed or back): the host's sidebar looks again. */
  onLibrary?: () => void;
  constructor(readonly backend: NotesBackend, readonly path: string) {}
  subscribe(l: () => void) { this.ls.add(l); return () => void this.ls.delete(l) }
  private bump() { this.version++; for (const l of this.ls) l() }
  get allowed() { return this.rel !== null }

  /** Look at the library again: the documents a cell can point at; cells whose note was renamed or moved
   *  follow it (returned for the caller to write). */
  async refresh(cells: Cell[]): Promise<[Id, Id, string][]> {
    // a host without folders (a page's own tables, the playground) has no notes
    const roots = (await this.backend.roots().catch(() => null)) ?? [];
    const root = roots.map(r => r.path).filter(r => this.path === r || this.path.startsWith(r + "#") || this.path.startsWith(r + "/")).sort((a, b) => b.length - a.length)[0] ?? null;
    const entries: Entry[] = (root ? await this.backend.list(root).catch(() => null) : null) ?? [];
    const me = entries.find(e => e.path === this.path);
    if (!root || !me?.file || hidden(me.file)) { if (this.rel !== null) { this.rel = null; this.bump() } return [] }
    this.root = root; this.rel = me.file; this.tableParent = me.parent;
    const index = new Map<string, NoteInfo>();
    for (const e of entries) if (e.kind === "doc" && e.file && !hidden(e.file)) index.set(e.file, { path: e.path, title: e.title, empty: this.empty.has(e.path) });
    // the notes folder as it is now: where the table's notes are already (a table renamed keeps using the
    // folder its notes are in), else beside it by its name
    const suffix = ` · ${t("笔记", "Notes")}`;
    const ownDir = (n: string) => { const d = folderOf(n); return d.endsWith(suffix) ? d : null };
    this.dir = [...this.mine.values()].map(ownDir).find(Boolean)
      ?? cells.map(([, , h]) => noteRel(me.file!, h)).map(n => n && ownDir(n)).find(Boolean)
      ?? notesDir(me.file);
    this.folder = entries.find(e => e.kind === "folder" && e.file === this.dir)?.path ?? null;
    const byPath = new Map([...index].map(([rel, n]) => [n.path, rel]));
    for (const [p, rel] of this.mine) { const now = byPath.get(p); if (now && now !== rel) this.mine.set(p, now) }
    const moved: [Id, Id, string][] = [], ids = new Map<string, string>();
    for (const [r, f, h] of cells) {
      const at = noteRel(me.file, h), n = at ? index.get(at) : undefined;
      if (n) { ids.set(key(r, f), n.path); continue }
      // not where the cell says: where the document it was is now
      const was = this.ids.get(key(r, f)), now = was ? byPath.get(was) : undefined;
      if (was && now) { ids.set(key(r, f), was); moved.push([r, f, noteHref(me.file, now)]) }
    }
    this.ids = ids;
    this.index = index;
    this.bump();
    return moved;
  }
  /** What a cell points at; null: nothing where it says (找不到笔记). */
  info(href: string): NoteInfo | null { const rel = this.rel !== null ? noteRel(this.rel, href) : null; return rel ? this.index.get(rel) ?? null : null }
  hrefOf(path: string): string | null { for (const [rel, n] of this.index) if (n.path === path) return noteHref(this.rel!, rel); return null }
  /** The picker's rows for what is typed: notes whose titles have it, by title. */
  choices(query: string): [string, NoteInfo][] {
    const q = query.trim().toLowerCase();
    return [...this.index].filter(([, n]) => !q || n.title.toLowerCase().includes(q))
      .sort((a, b) => a[1].title.localeCompare(b[1].title, "zh") || a[0].localeCompare(b[0])).slice(0, 200);
  }

  /** A new note beside the table, titled as its record is: the notes folder made first when it isn't there. */
  async create(title: string): Promise<{ path: string; href: string } | null> {
    if (this.rel === null || !this.root) return null;
    if (!this.folder) {
      const made = await this.backend.create(this.tableParent ?? this.root, baseName(this.dir), "folder");
      this.folder = made.path;
      if (made.file) this.dir = made.file;
    }
    const e = await this.backend.create(this.folder, title.trim() || t("未命名文档", "Untitled"), "doc");
    const rel = e.file ?? `${this.dir}/${e.title}.xml`;
    this.empty.add(e.path);
    this.index.set(rel, { path: e.path, title: e.title, empty: true });
    this.mine.set(e.path, rel);
    this.bump();
    this.onLibrary?.();
    return { path: e.path, href: noteHref(this.rel, rel) };
  }
  /** The note was saved: its title (its file follows it) and whether anything is written in it. */
  saved(path: string, title: string, empty: boolean) {
    if (empty) this.empty.add(path); else this.empty.delete(path);
    for (const n of this.index.values()) if (n.path === path) { n.title = title; n.empty = empty }
    this.bump();
  }
  /** The table's own notes (in its notes folder) among these cells. */
  owned(cells: Cell[]): NoteInfo[] {
    if (this.rel === null) return [];
    const out: NoteInfo[] = [];
    for (const [, , h] of cells) {
      const rel = noteRel(this.rel, h);
      if (!rel || folderOf(rel) !== this.dir) continue;
      const n = this.index.get(rel);
      if (n && !out.some(o => o.path === n.path)) out.push(n);
    }
    return out;
  }
  async trash(paths: string[]) {
    if (!paths.length) return;
    await this.backend.trash(paths);
    for (const p of paths) for (const [rel, n] of this.index) if (n.path === p) { this.index.delete(rel); this.mine.set(p, rel); this.gone.add(p) }
    this.bump();
    this.onLibrary?.();
  }
  /** The documents the cells point at now, by path: the one at their path; else the one last seen there;
   *  else a note of ours in the 回收站 that was there. */
  pointed(cells: Cell[]): Set<string> {
    const out = new Set<string>();
    if (this.rel === null || !this.mine.size) return out;
    for (const [r, f, h] of cells) {
      const rel = noteRel(this.rel, h);
      const p = (rel && this.index.get(rel)?.path) ?? this.ids.get(key(r, f)) ?? (rel ? [...this.mine].find(([p, at]) => at === rel && this.gone.has(p))?.[0] : undefined);
      if (p) out.add(p);
    }
    return out;
  }
  /** After undo or redo: a note this view made or sent away goes to the 回收站 with the step that takes its
   *  last cell off it, and comes back with the one that points a cell at it again. */
  async afterHistory(before: Set<string>, after: Set<string>): Promise<boolean> {
    let changed = false;
    for (const p of this.mine.keys()) {
      const [b, a, g] = [before.has(p), after.has(p), this.gone.has(p)];
      // restore's answer is whether it went to the top (its folder gone), not whether it came back
      if (!b && a && g && this.backend.restore) { if (await this.backend.restore(p).then(() => true, () => false)) { this.gone.delete(p); changed = true } }
      else if (b && !a && !g) { await this.backend.trash([p]).catch(() => {}); this.gone.add(p); changed = true }
    }
    if (changed) this.onLibrary?.();
    return changed;
  }
}

export const NotesContext = React.createContext<Notes | null>(null);
export function useNotes(n: Notes | null) {
  React.useSyncExternalStore(React.useCallback(l => n ? n.subscribe(l) : () => {}, [n]), () => n?.version ?? 0);
  return n;
}

/** A 笔记 cell as the grid and 记录详情 show it: the note's title (and 空笔记 while nothing is written in it), or 找不到笔记. */
export function NoteCell({ href, fallback }: { href: string; fallback: string }) {
  const notes = useNotes(React.useContext(NotesContext));
  if (!href) return null;
  if (!notes?.allowed) return <span className="qt-note"><DocIcon className="size-3.5 shrink-0" /><span className="qt-text">{fallback}</span></span>;
  const n = notes.info(href);
  if (!n) return <span className="qt-note text-destructive/70" data-testid="note-missing"><DocIcon className="size-3.5 shrink-0" /><span className="qt-text">{t("找不到笔记", "Note not found")}</span></span>;
  return <span className="qt-note" data-testid="note-cell"><DocIcon className="size-3.5 shrink-0" /><span className="qt-text">{titleOf(n)}</span>
    {n.empty && <span className="shrink-0 text-placeholder">{t("空笔记", "Empty note")}</span>}</span>;
}

/** 指向已有笔记 (and, from an empty cell, 新建笔记 first): the library's documents narrowed by what is typed.
 *  Enter takes the first note found, or with nothing typed 新建笔记; Esc or a click away makes nothing. */
export function NotePicker({ notes, at, isNew, onNew, onPick, onClose }: {
  notes: Notes; at: { left: number; top: number }; isNew: boolean; onNew: () => void; onPick: (path: string) => void; onClose: () => void;
}) {
  useNotes(notes);
  const [q, setQ] = React.useState("");
  const rows = notes.choices(q);
  const typed = q.trim() !== "";
  const first = typed ? rows[0]?.[1].path : isNew ? "\u0000new" : undefined;
  return (
    <Popover open onOpenChange={o => { if (!o) onClose() }}>
      <PopoverAnchor asChild><span style={{ position: "fixed", left: at.left, top: at.top, width: 1, height: 1 }} /></PopoverAnchor>
      <PopoverContent align="start" padded={false} className="w-80" data-testid="note-picker" onKeyDown={e => e.stopPropagation()}>
        <Command shouldFilter={false} value={first ?? ""} onKeyDown={e => {
          if (e.key === "Enter" && !e.nativeEvent.isComposing) { e.preventDefault(); if (first === "\u0000new") onNew(); else if (first) onPick(first) }
        }}>
          {!isNew && <div className="px-3 pt-2 text-xs text-muted-foreground">{t("指向已有笔记", "Point at a note")}</div>}
          <CommandInput autoFocus value={q} onValueChange={setQ} placeholder={t("搜索笔记", "Search notes")} />
          <CommandList className="max-h-80">
            {isNew && <CommandGroup><CommandItem value={"\u0000new"} onSelect={onNew} data-testid="note-new"><PlusIcon />{t("新建笔记", "New note")}</CommandItem></CommandGroup>}
            {rows.length > 0 ? <CommandGroup>
              {rows.map(([rel, n]) => (
                <CommandItem key={n.path} value={n.path} onSelect={() => onPick(n.path)}>
                  <DocIcon /><span className="min-w-0 flex-1 truncate">{titleOf(n)}</span>
                  {rel.includes("/") && <span className="max-w-[120px] shrink-0 truncate text-xs text-placeholder">{folderOf(rel)}</span>}
                </CommandItem>
              ))}
            </CommandGroup> : <CommandEmpty>{t("没有笔记", "No notes")}</CommandEmpty>}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}

/** The panel a 笔记 cell opens: the note alone, its head the table › the note's title, 指向已有笔记, 整页打开
 *  and close. The note is read and written through the backend, saved a moment after the last change; a
 *  page's `Editor` is given by the caller (the table package doesn't draw documents itself). */
export function NotePane({ notes, path, tableName, editor, openSession, onPoint, onFull, onClose, onSaved }: {
  notes: Notes; path: string; tableName: string;
  editor: (session: DocSession, path: string, onChange: () => void) => React.ReactNode;
  openSession: (bytes: Uint8Array, kind: "xml" | "md", path: string) => Promise<DocSession>;
  onPoint: (at: { left: number; top: number }) => void; onFull?: () => void; onClose: () => void; onSaved: () => void;
}) {
  const [doc, setDoc] = React.useState<{ session: DocSession; gen: number } | null>(null);
  const [title, setTitle] = React.useState("");
  const st = React.useRef<{ session: DocSession; gen: number; dirty: boolean; timer: number; saving: Promise<void> | null } | null>(null);
  const save = React.useCallback(async () => {
    const s = st.current;
    if (!s || !s.dirty) return;
    clearTimeout(s.timer); s.dirty = false;
    const done = (async () => {
      try { s.gen = await notes.backend.save(path, new TextEncoder().encode(s.session.docxml()), s.gen) }
      catch (e) { const c = (e as { conflict?: { bytes: Uint8Array; gen: number } }).conflict; if (c) { s.session.receive(c.bytes); s.gen = c.gen } else console.error("笔记保存失败", path, e) }
      const text = s.session.title().map(x => x.text).join("");
      const empty = s.session.roots().every(id => s.session.block(id).spans.every(x => !x.text.trim()));
      notes.saved(path, text, empty);
      onSaved();
    })();
    s.saving = done; await done; s.saving = null;
  }, [notes, path, onSaved]);
  React.useEffect(() => {
    let live = true, session: DocSession | null = null;
    void (async () => {
      const o = await notes.backend.open(path);
      session = await openSession(o.bytes, o.kind, path);
      if (!live) { session.dispose(); return }
      st.current = { session, gen: o.gen, dirty: false, timer: 0, saving: null };
      setDoc({ session, gen: o.gen });
      setTitle(session.title().map(x => x.text).join(""));
    })().catch(e => console.error("笔记打不开", path, e));
    return () => { live = false; const s = st.current; st.current = null; if (s) { const end = () => s.session.dispose(); if (s.dirty) { st.current = s; void save().then(() => { st.current = null; end() }) } else void (s.saving ?? Promise.resolve()).then(end) } };
  }, [path]);
  const changed = () => {
    const s = st.current; if (!s) return;
    s.dirty = true; setTitle(s.session.title().map(x => x.text).join(""));
    clearTimeout(s.timer); s.timer = setTimeout(() => void save(), 800) as unknown as number;
  };
  // the editor drawn once per document: a redraw from above (the title in the head changes on each key)
  // would write its text again under the caret
  const latest = React.useRef(changed); latest.current = changed;
  const onEdit = React.useCallback(() => latest.current(), []);
  const body = React.useMemo(() => doc && editor(doc.session, path, onEdit), [doc]);
  return (
    <div className="flex min-h-0 flex-1 flex-col" data-testid="note-pane">
      <div className="flex h-11 shrink-0 items-center gap-1 pl-4 pr-2">
        <button className="max-w-[200px] shrink-0 truncate rounded px-1 text-sm text-muted-foreground hover:text-foreground" onClick={onClose}>{tableName}</button>
        <ChevronRightIcon className="size-3 shrink-0 text-muted-foreground" />
        <span className="min-w-0 flex-1 truncate text-sm font-semibold" data-testid="note-title">{title.trim() || t("未命名文档", "Untitled")}</span>
        <Tip label={t("指向已有笔记", "Point at a note")}><Button variant="ghost" size="icon-sm" aria-label={t("指向已有笔记", "Point at a note")} data-testid="note-point"
          onClick={e => { const r = e.currentTarget.getBoundingClientRect(); onPoint({ left: r.right - 320, top: r.bottom + 4 }) }}><LinkIcon /></Button></Tip>
        {onFull && <Tip label={t("整页打开", "Open as page")}><Button variant="ghost" size="icon-sm" aria-label={t("整页打开", "Open as page")} data-testid="note-full" onClick={() => { void save(); onFull() }}><MaximizeIcon /></Button></Tip>}
        <Tip label={t("关闭", "Close")}><Button variant="ghost" size="icon-sm" aria-label={t("关闭", "Close")} onClick={onClose}><XIcon /></Button></Tip>
      </div>
      <div className="min-h-0 flex-1 overflow-auto" data-testid="note-editor">{body}</div>
    </div>
  );
}

/** 「删除字段/列」 with what goes (the field's data in so many records), and 「同时删除笔记？」 when the records or
 *  fields about to go have notes of the table's own: 取消, 删除 (no notes), or 保留笔记 / 一起删除. */
export function DeleteAsk({ fields, records, total, notes, onCancel, onDelete }: {
  fields: number; records: number; total: number; notes: NoteInfo[]; onCancel: () => void; onDelete: (withNotes: boolean) => void;
}) {
  const data = fields > 0 && total > 0 ? (fields === 1
    ? t("将删除该字段在 {n} 条记录中的数据。", "{n|one:This deletes the field’s data in 1 record.|other:This deletes the field’s data in # records.}", { n: total })
    : t("将删除这 {k} 个字段在 {n} 条记录中的数据。", "This deletes the data of {k} fields in {n} records.", { k: fields, n: total })) : "";
  const then = notes.length === 0 ? t("撤销可以恢复。", "Undo brings it back.")
    : notes.length === 1 ? t("同时把笔记「{name}」移进回收站？撤销可以恢复。", "Also move the note “{name}” to the Trash? Undo brings it back.", { name: titleOf(notes[0]!) })
    : t("同时把这 {n} 篇笔记移进回收站？撤销可以恢复。", "Also move these {n} notes to the Trash? Undo brings them back.", { n: notes.length });
  const zh = /^zh|^ja/.test(document.documentElement.lang || navigator.language);
  return (
    <Dialog open onOpenChange={o => { if (!o) onCancel() }}>
      <DialogContent closable={false} className="w-[420px]" data-testid="delete-ask" onPointerDownOutside={e => e.preventDefault()}>
        <DialogHeader>
          <DialogTitle>{fields > 0 ? t("删除字段/列", "Delete field") : t("删除记录", "Delete record")}</DialogTitle>
          <DialogDescription>{data ? data + (zh ? "" : " ") : ""}{then}</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" onClick={onCancel}>{t("取消", "Cancel")}</Button>
          {notes.length === 0
            ? <Button variant="destructive" autoFocus onClick={() => onDelete(false)}>{t("删除", "Delete")}</Button>
            : <><Button variant="outline" onClick={() => onDelete(false)}>{t("保留笔记", "Keep notes")}</Button>
              <Button variant="destructive" autoFocus onClick={() => onDelete(true)}>{t("一起删除", "Delete them too")}</Button></>}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
