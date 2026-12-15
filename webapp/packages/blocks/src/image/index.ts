import type { Registry } from "../host";
import { ImageBlock } from "./image";

export function register(r: Registry) {
  r.registerBlock("image", ImageBlock);
}
