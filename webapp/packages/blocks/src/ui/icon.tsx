// The desktop's icons (assets/icons: Nucleo UI Outline 18 and project artwork; assets/editor-icons),
// the same files, drawn in currentColor. <Icon name="copy" /> or <Icon name="editor/xxx" />.
const app = import.meta.glob("../../../../../assets/icons/*.svg", { query: "?raw", import: "default", eager: true }) as Record<string, string>;
const editor = import.meta.glob("../../../../../assets/editor-icons/*.svg", { query: "?raw", import: "default", eager: true }) as Record<string, string>;
const svgs = new Map<string, string>();
for (const [k, v] of Object.entries(app)) svgs.set(k.split("/").pop()!.replace(/\.svg$/, ""), v);
for (const [k, v] of Object.entries(editor)) svgs.set("editor/" + k.split("/").pop()!.replace(/\.svg$/, ""), v);

export function Icon({ name, size = 16, className }: { name: string; size?: number; className?: string }) {
  const svg = svgs.get(name);
  if (!svg) return null;
  const html = svg.replace(/view-box=/g, "viewBox=").replace(/<svg\b/, `<svg width="${size}" height="${size}"`).replace(/(stroke|fill)="(#000|#000000|black|#212121|#1f2225)"/gi, '$1="currentColor"');
  return <span className={"qb-icon " + (className ?? "")} style={{ width: size, height: size }} dangerouslySetInnerHTML={{ __html: html }} />;
}
export const iconNames = () => [...svgs.keys()];
