// Inline objects (L3): 按钮, 日期提醒, @文档, footnote references and unknown inline elements. The
// equation and the inline attachment are the math and file lines'.
import type { Registry } from "../host";
import { ButtonObject } from "./button";
import { ReminderObject } from "./reminder";
import { DocLinkObject, FootnoteObject, OtherObject } from "./links";

export function register(r: Registry) {
  r.registerInline("button", ButtonObject);
  r.registerInline("reminder", ReminderObject);
  r.registerInline("docLink", DocLinkObject);
  r.registerInline("footnote", FootnoteObject);
  r.registerInline("other", OtherObject);
}
