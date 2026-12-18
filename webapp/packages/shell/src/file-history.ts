// 撤销 / 重做 of what was done to files (file_history.rs): ⌘Z / ⇧⌘Z / ⌘Y while the keys aren't a page's
// or a field's undo the last 新建, 重命名, 移动 or 删除 and redo it, with 「已撤销：移动」/「已重做：移动」. One
// history for the window (the desktop's Workspace), newest last; a new step drops what could be redone.
import { toast } from "@quiet/ui";
import { t } from "@quiet/ui/i18n";
import type { ShellCtx } from "./ctx";

export interface FileStep { label: string; undo(): Promise<void>; redo(): Promise<void> }
interface History { undo: FileStep[]; redo: FileStep[]; busy: Promise<void> }

const LIMIT = 100;
const all = new WeakMap<object, History>();
function of(c: ShellCtx): History {
  let h = all.get(c.store);
  if (!h) all.set(c.store, h = { undo: [], redo: [], busy: Promise.resolve() });
  return h;
}

export function remember(c: ShellCtx, step: FileStep) {
  const h = of(c);
  h.undo.push(step);
  if (h.undo.length > LIMIT) h.undo.shift();
  h.redo.length = 0;
}

/** The newest step undone (`redo`: the newest undone one done again); one at a time, in the order asked. */
export function fileHistory(c: ShellCtx, redo: boolean, only?: FileStep): Promise<void> {
  const h = of(c);
  h.busy = h.busy.then(async () => {
    const from = redo ? h.redo : h.undo, to = redo ? h.undo : h.redo;
    const step = from.at(-1);
    if (!step || (only && step !== only)) return;
    from.pop();
    try {
      await (redo ? step.redo() : step.undo());
      to.push(step);
      toast.success(`${redo ? t("已重做：", "Redone: ") : t("已撤销：", "Undone: ")}${step.label}`);
    } catch (e) {
      // the files moved on (another device, the step's page gone): the rest can't follow it
      h.undo.length = 0; h.redo.length = 0;
      toast(String((e as Error)?.message ?? e), {}, "error");
    }
    await c.store.refresh();
  });
  return h.busy;
}
