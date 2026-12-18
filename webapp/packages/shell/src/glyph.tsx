// Icons by the desktop's glyph names (`icon("folder-plus", …)` in src/), from @quiet/ui's Nucleo set
// (the shell's set first, the editor's where only it has one).
import * as I from "@quiet/ui/icons";

const pascal = (n: string) => n.replace(/(^|-)([a-z0-9])/g, (_m, _d, c: string) => c.toUpperCase());
const all = I as unknown as Record<string, I.IconComponent | undefined>;

export function Glyph({ name, size = 16, className, style }: { name: string; size?: number; className?: string; style?: React.CSSProperties }) {
  const key = `${pascal(name)}Icon`;
  const C = all[key] ?? all[`Editor${key}`];
  if (!C) return <span aria-hidden style={{ width: size, height: size, display: "inline-block", flex: "none" }} />;
  return <C size={size} className={className} style={style} />;
}
