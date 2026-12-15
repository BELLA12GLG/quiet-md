// The format round trips, in the browser with the real Excalidraw: every board of the fixtures goes
// the way an opened board goes (our scene → official JSON → Excalidraw's `restore` as its
// initialData does → `serializeAsJSON` → our scene) and must come back byte for byte; the document
// holding it must then serialize byte for byte as it was; a `.excalidraw` file must come back as
// the desktop writes it (`Board::file_json`); pictures pasted as data URLs go to `.assets` and come
// back the same picture.
import { restoreAppState, restoreElements, serializeAsJSON } from "@excalidraw/excalidraw";
import { loadEngine } from "@quiet/core/engine";
import type { Backend } from "@quiet/backend";
import { dataBytes, fileJson, fileToScene, fromExcalidraw, toExcalidraw, type AssetHost } from "../src/convert";

type Result = { name: string; ok: boolean; detail?: string };

function memBackend(): Backend {
  const assets = new Map<string, Uint8Array>();
  return {
    async assetUrl(_d: string, src: string) { const b = assets.get(src); if (!b) throw new Error(src); return URL.createObjectURL(new Blob([b as BlobPart])) },
    async putAsset(_d: string, name: string, bytes: Uint8Array) { const p = `.assets/${name}`; assets.set(p, bytes); return p },
  } as unknown as Backend;
}

/** One opening: scene → Excalidraw → scene. */
async function through(scene: string, host: AssetHost, isFile = false) {
  const { data, records } = await toExcalidraw(scene, host, isFile);
  // as App.initializeScene restores initialData
  const elements = restoreElements(data.elements, null, { repairBindings: true, deleteInvisibleElements: true });
  const appState = restoreAppState(data.appState as any, null);
  const json = serializeAsJSON(elements, appState, {}, "local");
  return { scene: await fromExcalidraw(json, data.files, records, host), files: data.files as Record<string, { dataURL: string }> };
}

function firstDiff(a: string, b: string) {
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  return `at ${i}: «${a.slice(Math.max(0, i - 80), i + 80)}» vs «${b.slice(Math.max(0, i - 80), i + 80)}»`;
}

export async function roundtrip({ docs, files }: { docs: Record<string, string>; files: Record<string, string> }) {
  const engine = await loadEngine();
  const out: Result[] = [];
  const check = (name: string, a: string, b: string) => out.push(a === b ? { name, ok: true } : { name, ok: false, detail: firstDiff(a, b) });
  const none: AssetHost = { backend: null, docPath: null };

  // boards in documents: each scene, then the whole document with every board written back
  for (const [name, xml] of Object.entries(docs)) {
    const bytes = new TextEncoder().encode(xml);
    const s = engine.open(bytes, "xml", name);
    const original = new TextDecoder().decode(s.serialize());
    const walk = (ids: number[]): number[] => ids.flatMap(id => [id, ...walk(s.block(id).children)]);
    let n = 0;
    for (const id of walk(s.roots())) {
      const k = s.block(id).kind;
      if (k.t !== "board") continue;
      const back = await through(k.scene, none);
      check(`${name} board ${++n}`, back.scene, k.scene);
      s.exec({ op: "setBlock", block: id, kind: { t: "board", height: k.height, scene: back.scene } });
    }
    check(`${name} (document, ${n} boards written back)`, new TextDecoder().decode(s.serialize()), original);
    s.dispose();
  }

  // .excalidraw files: as the desktop writes them
  for (const [name, text] of Object.entries(files)) {
    const desktop = await fileJson(await fileToScene(text));
    const back = await through(text, none, true);
    check(`${name}.excalidraw`, await fileJson(back.scene), desktop);
    // and again from what we wrote: stable
    const again = await through(await fileJson(back.scene), none, true);
    check(`${name}.excalidraw (second save)`, again.scene, back.scene);
  }

  // pictures: data URLs (a pasted excalidraw.com board) into .assets and back
  for (const [name, text] of Object.entries(files)) {
    const scene = await fileToScene(text);
    if (!/"dataURL"/.test(scene)) continue;
    const host: AssetHost = { backend: memBackend(), docPath: "doc.xml" };
    const before = (await toExcalidraw(scene, none)).data.files;
    const first = await through(scene, host);
    const parsed = JSON.parse(first.scene);
    const paths = Object.values<any>(parsed.files).map(f => f.path);
    out.push({ name: `${name}: pictures stored in .assets`, ok: paths.length > 0 && paths.every(p => typeof p === "string" && p.startsWith(".assets/")) && !first.scene.includes("dataURL"), detail: JSON.stringify(paths) });
    const second = await through(first.scene, host);
    check(`${name}: stored board reopens unchanged`, second.scene, first.scene);
    const bytes = (u?: string) => { const b = u ? dataBytes(u) : null; return b ? Array.from(b).join(",") : null };
    const same = Object.entries(before).every(([id, f]) => second.files[id] && bytes(second.files[id]!.dataURL) === bytes(f.dataURL) && second.files[id]!.dataURL.startsWith(`data:${f.mimeType}`));
    out.push({ name: `${name}: same pictures back`, ok: same });
  }
  return { ok: out.every(r => r.ok), passed: out.filter(r => r.ok).length, failed: out.filter(r => !r.ok), all: out.map(r => `${r.ok ? "✓" : "✗"} ${r.name}`) };
}
