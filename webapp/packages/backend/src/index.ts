// Where files live and how they sync, one implementation per host: the browser (L6: the sync
// Worker over OPFS, fdl_core's Store and sync in wasm), the phone (L9: Tauri, fdl_core natively on
// real files) and the agent panel (L10: MCP tools/call to the local `quiet` CLI). The views only
// know this interface. Changing it goes through the lead session (L0).

export type Path = string;

export interface Root { path: Path; name: string; kind: "cloud" | "local" | "device"; locked?: boolean }

export interface Entry {
  path: Path;
  title: string;
  kind: "doc" | "md" | "board" | "table" | "folder" | "file";
  /** The folder a document is the 正文 of, or the parent page. */
  parent: Path | null;
  modified: number;
  created: number;
  pinned: boolean;
  icon: string | null;
  /** The file's generation: a save carries the one it was read at (cloud-sync.md §12.3). */
  gen: number;
}

export interface Opened { bytes: Uint8Array; gen: number; kind: "xml" | "md" }

export interface SyncState {
  signedIn: boolean;
  account: { email: string; name: string } | null;
  status: "idle" | "syncing" | "offline" | "error" | "locked";
  message?: string;
  unsynced: number;
}

export interface Version { id: string; at: number; device: string; size: number }

export interface Backend {
  readonly host: "web" | "mobile" | "panel";
  ready(): Promise<void>;
  roots(): Promise<Root[]>;
  list(root: Path): Promise<Entry[]>;
  open(path: Path): Promise<Opened>;
  /** Write a document; resolves with the new gen, or rejects with `{ conflict: Opened }` to merge. */
  save(path: Path, bytes: Uint8Array, baseGen: number): Promise<number>;
  create(folder: Path, title: string, kind: Entry["kind"]): Promise<Entry>;
  rename(path: Path, title: string): Promise<Path>;
  move(paths: Path[], to: Path, before?: Path): Promise<void>;
  trash(paths: Path[]): Promise<void>;
  pin(path: Path, on: boolean): Promise<void>;
  /** A picture or attachment as a URL the page can show (blob: on the web). */
  assetUrl(doc: Path, src: string): Promise<string>;
  putAsset(doc: Path, name: string, bytes: Uint8Array): Promise<string>;
  search(query: string, limit?: number): Promise<{ path: Path; title: string; snippet: string; block?: string }[]>;
  versions(path: Path): Promise<Version[]>;
  version(path: Path, id: string): Promise<Opened>;
  /** Changes made elsewhere (sync, another tab, the desktop app, an agent). */
  onChange(cb: (paths: Path[]) => void): () => void;
  sync(): SyncState;
  onSync(cb: (s: SyncState) => void): () => void;
  /** 数据库: the table engine's calls (fdl_core `table`), bytes in and out. */
  table(call: string, args: unknown): Promise<unknown>;
}
