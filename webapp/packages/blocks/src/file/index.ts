import type { Registry } from "../host";
import { FileBlock, FileChip } from "./file";

export function register(r: Registry) {
  r.registerBlock("file", FileBlock);
  r.registerInline("file", FileChip);
}
