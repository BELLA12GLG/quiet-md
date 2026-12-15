// A request the sync worker sends ahead of the engine (sync.worker.ts's ahead), read in whole, or
// given up once `stall` ms pass without a byte (headers or body): a stalled request would hold the
// whole step up. The same as web/ahead.js (the GPUI client's), typed.
export async function fetchAll(url: string, init: RequestInit, stall: number): Promise<Uint8Array | null> {
  const stop = new AbortController();
  let timer = setTimeout(() => stop.abort(), stall);
  const awake = () => { clearTimeout(timer); timer = setTimeout(() => stop.abort(), stall); };
  try {
    const r = await fetch(url, { ...init, signal: stop.signal });
    if (!r.ok || !r.body) return null;
    const parts: Uint8Array[] = [], read = r.body.getReader();
    let n = 0;
    for (let c; !(c = await read.read()).done; ) { awake(); parts.push(c.value); n += c.value.length; }
    const body = new Uint8Array(n);
    let o = 0;
    for (const p of parts) { body.set(p, o); o += p.length; }
    return body;
  } finally { clearTimeout(timer); }
}
