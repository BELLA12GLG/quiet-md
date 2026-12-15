import { readFileSync } from "node:fs";
import { engine } from "../../core/test/load.mjs";
const f = process.argv[2];
const s = engine.open(readFileSync(f), "xml", "x.xml");
const walk = (ids, d) => { for (const id of ids) { const b = s.block(id); const k = { ...b.kind }; if (k.t === "board") k.scene = "…"; console.log("  ".repeat(d) + id, JSON.stringify(k), JSON.stringify(b.spans).slice(0, 300), b.comments.length ? "C" + b.comments : ""); walk(b.children, d + 1); if (b.kind.t === "table") for (const r of b.kind.rows) for (const c of r) walk(c.blocks, d + 2) } };
walk(s.roots(), 0);
