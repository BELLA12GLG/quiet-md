// All of the package's browser checks against a running playground (npm run playground):
// the format round trips (roundtrip.mjs) and editing end to end (edit.mjs).
import { spawnSync } from "node:child_process";
let bad = 0;
for (const t of ["roundtrip.mjs", "edit.mjs"]) bad += spawnSync(process.execPath, [new URL(t, import.meta.url).pathname, ...process.argv.slice(2)], { stdio: "inherit" }).status ? 1 : 0;
process.exit(bad ? 1 : 0);
