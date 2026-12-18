// What the shell asks of a host beyond the contract (@quiet/backend), each optional: a host that
// has it (the browser's, L6; the mock) gets the whole interface, one that hasn't hides the parts
// that need it (回收站 without `listTrash`, 恢复 without `restoreVersion`). Proposed to L0 for the
// contract: `close`, `listTrash` / `restore` / `purge`, `restoreVersion`, and on Entry `order` and
// `note` (the manual order and a folder's 正文), which the sidebar and folder pages need.
import type { Backend, Entry, Opened, Path } from "@quiet/backend";

export interface ShellEntry extends Entry {
  /** The manual order among siblings (fdl_core `order`); absent: the host's list order. */
  order?: number;
  /** A folder's 正文: the page of its own name in it, opened with the folder. */
  note?: Path | null;
  tags?: string[];
  /** The file, relative to its top-level folder. */
  file?: string;
}

export interface Trashed { path: Path; title: string; icon: string | null; deleted: number; parent: Path | null }

export interface ShellBackend extends Backend {
  list(root: Path): Promise<ShellEntry[]>;
  create(folder: Path, title: string, kind: Entry["kind"]): Promise<ShellEntry>;
  close?(path: Path): Promise<void>;
  listTrash?(root: Path): Promise<Trashed[]>;
  restore?(path: Path): Promise<boolean>;
  purge?(path: Path): Promise<void>;
  restoreVersion?(path: Path, id: string): Promise<Opened>;
  /** A new top-level folder (the browser: one kept in this browser, L6's `newLocalFolder`). */
  newRoot?(name: string): Promise<Path>;
  renameRoot?(root: Path, name: string): Promise<void>;
  /** 从 CSV 新建: a free file for a new 数据库 named `name` in `folder`, and the page the table
   *  engine's file became once written there (L6's browser backend). */
  tableFile?(folder: Path, name: string): Promise<string>;
  adopt?(file: string): Promise<Path>;
}
