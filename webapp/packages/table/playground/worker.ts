// The library Worker's table side, as L6 will mount it: SQLite in wasm (quiet_library's `tableCall`)
// over the in-memory file system, seeded with the guides' .sqlite files.
import { loadLibrary } from "@quiet/core/library";
import { answerTable, type RawTableCall } from "../src/worker";
import type { TableArgs } from "../src/types";

const ready = loadLibrary();
const ROOT = "/lib/";

self.onmessage = async (e: MessageEvent) => {
  const w = await ready;
  const { id, kind } = e.data;
  try {
    if (kind === "seed") {
      for (const [path, bytes] of e.data.files as [string, Uint8Array][]) w.vfsSeed(ROOT + path, bytes);
      self.postMessage({ id, ok: true });
    } else if (kind === "read") {
      const b = w.vfsRead(ROOT + e.data.path);
      self.postMessage({ id, ok: true, body: b ?? null });
    } else {
      const reply = answerTable(w.tableCall as RawTableCall, e.data.call, e.data.args as TableArgs, p => p.startsWith("/") ? p : ROOT + p);
      self.postMessage({ id, ok: true, reply }, reply.body ? [reply.body.buffer as ArrayBuffer] : []);
    }
  } catch (err) { self.postMessage({ id, ok: false, error: String(err) }) }
};
