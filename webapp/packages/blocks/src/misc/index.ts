// Misc blocks (L3): 倒计时, 子页面列表, and blocks this client keeps but can't show (`raw`).
import type { Registry } from "../host";
import { CountdownBlock } from "./countdown";
import { RawBlock, SubPageList } from "./simple";

export function register(r: Registry) {
  r.registerBlock("countdown", CountdownBlock);
  r.registerBlock("subPageList", SubPageList);
  r.registerBlock("raw", RawBlock);
}
