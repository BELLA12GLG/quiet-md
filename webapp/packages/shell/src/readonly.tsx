// A page read-only, when the app hands the shell no editor (a host without one, the shell's own tests).
import type { DocSession } from "@quiet/core";
import type { ShellEntry } from "./backend";
import { ThumbPage } from "./thumb";
import { useCtx } from "./ctx";

export function ThumbBlockView({ path }: { session: DocSession; path: string }) {
  const c = useCtx();
  const e = c.store.entry(path) as ShellEntry | null;
  if (!e) return null;
  return <div className="mx-auto max-w-[820px] px-10 py-12 [&_.q-thumb-body]:text-[15px] [&_.q-thumb-body>*+*]:mt-3"><ThumbPage e={e} pad={0} /></div>;
}
