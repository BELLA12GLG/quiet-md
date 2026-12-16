// What the three parts of the browser backend say to each other (docs/design/web-stack.md L6):
//
//   page (main thread)  ── WebBackend: the `Backend` the views use, the account and sign-in
//     │  rpc + events                    │ control (hello, focus, keys, sign_out, req…)
//     ▼                                  ▼
//   library worker  ◀── lib port ──▶  sync worker
//   L1's `Library` (fdl_core Store)    crates/web-sync (QuietSync): OPFS, the service, E2EE
//   over its own in-memory vfs         over its own in-memory vfs
//
// The library worker is what the GPUI page was to the sync worker (cloud-sync.md §12.3): it holds
// the same folders, sends what the library wrote (`edits`, each with the generation of the file it
// was made on) and takes what the sync worker wrote (`files`, with theirs), acking each batch. The
// sync worker blocks on synchronous requests for seconds at a time; the library worker never does.

/** A file between the two workers: `bytes` null when gone, `dir` for a folder, `lazy`: a picture kept in OPFS only. */
export interface WireFile { path: string; gen: number; bytes: Uint8Array | null; dir?: boolean; lazy?: boolean; from?: string }

/** A library open in this browser (crates/web-sync `Opened`). */
export interface OpenedLib { id: string; name: string; path: string }

export interface User { id: string; email: string; name: string; picture?: string | null; plan?: string }
export interface Usage { used: number; quota: number; [k: string]: unknown }
export interface CloudLibrary { id: string; name: string; bytes?: number; encrypted?: boolean; [k: string]: unknown }

/** fdl_core `SyncState`, as the engine serializes it. */
export type EngineState =
  | { state: "off" }
  | { state: "synced"; at?: number; [k: string]: unknown }
  | { state: "syncing"; phase?: string; done: number; total: number; bytes?: [number, number] | null }
  | { state: "offline"; [k: string]: unknown }
  | { state: "error"; message?: string; [k: string]: unknown }
  | { state: string; [k: string]: unknown };

/** crates/web-sync `Unlock`, or why it couldn't be asked. */
export type Unlock =
  | { state: "off" } | { state: "needs_app" } | { state: "ready" }
  | { state: "asking"; pairing: string; digits: string | null }
  | { state: "error"; kind: string; message: string };

/** sync worker → library worker. */
export type ToLib =
  | { t: "files"; files: WireFile[] }
  | { t: "renamed"; id: string; from: string; to: string }
  | { t: "folders"; opened: OpenedLib[]; listed: string[]; device?: { id: string; name: string }; signedIn: boolean | null;
      /** The files kept in this browser (OPFS) have all been sent: till then, a folder not there yet may only not be read yet. */
      loaded?: boolean };
/** library worker → sync worker. */
export type FromLib = { t: "edits"; files: WireFile[] } | { t: "ack"; gen: number };

/** sync worker → page (strings are JSON, as crates/web-sync gives them). */
export type SyncToPage =
  | { t: "ready"; early: boolean; signed_out: boolean; user: string | null; usage: string | null; libraries: string | null; opened: string; listed: string; states: string; device: string; server: string | null; persistent: boolean }
  | { t: "status"; states: string; opened: string; listed: string; user?: string; usage?: string; libraries?: string; signed_out?: boolean }
  | { t: "state"; id: string; state: string }
  | { t: "e2ee"; unlock: string }
  | { t: "recovered"; error: string | null }
  | { t: "res"; id: number; ok: boolean; value?: unknown; error?: string }
  | { t: "fetching"; ids: string[] } | { t: "fetched"; id: string }
  | { t: "signed_out" } | { t: "forgotten" } | { t: "stale"; files: string[] }
  | { t: "download"; url: string; name: string } | { t: "fatal"; message: string }
  | { t: "renamed"; id: string; from: string; to: string };

/** page → sync worker. */
export type PageToSync =
  | { t: "hello"; library: string | null; lib: MessagePort; wasm?: string }
  | { t: "now"; id?: string } | { t: "focus" } | { t: "account" } | { t: "keys" }
  | { t: "recover"; text: string; password: boolean }
  | { t: "open"; library: string; made?: string } | { t: "close"; id: string }
  | { t: "sign_out" } | { t: "export_unsynced" }
  | { t: "req"; id: number; op: "history" | "version" | "version_at" | "connect" | "remove"; args: unknown[] }
  | { t: "rename"; id: string; to: string; name: string }
  | { t: "online" };

/** page ↔ library worker: calls, answered by id, and events. */
export interface Call { id: number; m: string; a: unknown[] }
export interface Reply { id: number; ok: boolean; v?: unknown; e?: string }
export type LibEvent =
  | { ev: "change"; paths: string[] }
  | { ev: "roots" }
  | { ev: "unsynced"; n: number }
  | { ev: "warn"; text: string };

/** Where things are in each worker's in-memory file system (crates/web-sync's). */
export const CLOUD = "/Cloud", LOCAL = "/Local", DEVICE = "/Device";
/** fdl_core `store::local_data_dir()` in wasm: the device's id, the conflict records. */
export const DATA = "/tmp/quiet-md";
/** The sync worker's folder in OPFS. */
export const OPFS_ROOT = "quiet";

/** This browser as a device of the account ("Chrome on macOS"): the sync worker's, and the library
 *  worker's when it names the device itself on a first visit. */
export function deviceName() {
  const ua = navigator.userAgent;
  const browser = /Edg\//.test(ua) ? "Edge" : /Firefox\//.test(ua) ? "Firefox" : /Chrome\//.test(ua) ? "Chrome" : /Safari\//.test(ua) ? "Safari" : "Browser";
  const os = /iPhone|iPad/.test(ua) ? "iOS" : /Android/.test(ua) ? "Android" : /Mac OS X/.test(ua) ? "macOS" : /Windows/.test(ua) ? "Windows" : /Linux/.test(ua) ? "Linux" : "";
  return os ? `${browser} on ${os}` : browser;
}
