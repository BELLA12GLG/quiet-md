// 排序 (folder_page.rs `Order::cmp`, tree.rs `with_overrides`): the order a folder's children show in,
// on its page and in the sidebar's tree alike. The global 排序 (显示's), unless the folder or one it is
// in set its own (仅此文件夹), which the nearest of them gives. 降序 turns 升序 over whole, ties too;
// 文件夹优先 holds either way and not under 手动排序, which is the hand order (Store.children).
import type { Path } from "@quiet/backend";
import type { ShellEntry } from "./backend";
import type { Prefs, SortKey } from "./prefs";

export interface Order { sort: SortKey; desc: boolean; foldersFirst: boolean }

const isFolder = (e: ShellEntry) => e.kind === "folder";
/** 按类型: folders, documents, Markdown, 画板, then 数据表 (`kind_class`). */
const KIND: Record<ShellEntry["kind"], number> = { folder: 0, doc: 1, md: 2, board: 3, table: 4, file: 5 };
const natural = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });

/** `parent`'s order: its own or its nearest folder's that set one, else the global one. */
export function orderOf(p: Prefs, parent: Path, up: (p: Path) => Path | null): Order {
  const g = p.pageSort;
  if (g.sort !== "manual") for (let at: Path | null = parent, n = 0; at && n < 4096; at = up(at), n++) {
    const own = p.folders[at]?.own;
    if (own) return { sort: own.sort, desc: own.desc, foldersFirst: g.foldersFirst };
  }
  return { sort: g.sort, desc: g.desc, foldersFirst: g.foldersFirst };
}

/** `list` (in the hand order) in `o`. */
export function sortBy(list: ShellEntry[], o: Order, visited: Record<string, number>): ShellEntry[] {
  // 在文件夹内置顶 (folder_page.rs Order::cmp, #735): those first whatever the sort, each part in the sort
  const up = list.filter((e) => e.folderPinned);
  if (up.length && up.length < list.length) return [...sortBy(up, o, visited), ...sortBy(list.filter((e) => !e.folderPinned), o, visited)];
  if (o.sort === "manual") return list;
  const hand = new Map(list.map((e, i) => [e.path, i]));
  const by = (a: ShellEntry, b: ShellEntry): number => {
    switch (o.sort) {
      case "title": return natural.compare(a.title, b.title);
      case "visited": return (visited[a.path] ?? 0) - (visited[b.path] ?? 0);
      case "modified": return a.modified - b.modified;
      case "created": return a.created - b.created;
      case "kind": return KIND[a.kind] - KIND[b.kind] || natural.compare(a.title, b.title);
      default: return 0;
    }
  };
  return [...list].sort((a, b) => {
    const group = o.foldersFirst ? Number(isFolder(b)) - Number(isFolder(a)) : 0;
    const order = by(a, b) || hand.get(a.path)! - hand.get(b.path)!;
    return group || (o.desc ? -order : order);
  });
}
