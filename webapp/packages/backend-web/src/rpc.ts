// Calls to the library worker, answered by id (protocol.ts `Call` / `Reply`), and its events.
import type { Call, LibEvent, Reply } from "./protocol";

export class Rpc {
  private next = 1;
  private waiting = new Map<number, { ok: (v: any) => void; no: (e: Error) => void }>();
  constructor(private port: Worker, onEvent: (e: LibEvent) => void) {
    port.addEventListener("message", (e: MessageEvent<Reply | LibEvent>) => {
      const d = e.data;
      if ("ev" in d) return onEvent(d);
      const w = this.waiting.get(d.id);
      if (!w) return;
      this.waiting.delete(d.id);
      if (d.ok) w.ok(d.v); else w.no(new Error(d.e));
    });
  }
  call<T = unknown>(m: string, ...a: unknown[]): Promise<T> {
    const id = this.next++;
    return new Promise<T>((ok, no) => {
      this.waiting.set(id, { ok, no });
      const t = a.filter((x): x is MessagePort => x instanceof MessagePort);
      this.port.postMessage({ id, m, a } satisfies Call, t);
    });
  }
  /** The worker is gone (signing out): every call waiting fails. */
  fail(why: string) { for (const w of this.waiting.values()) w.no(new Error(why)); this.waiting.clear(); }
}
