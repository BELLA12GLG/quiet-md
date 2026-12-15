// A QR code (qrcode-generator) for 扫码加入: black on white whatever the theme, which every camera reads
// (a light-on-dark code fails on many phones), so these two colours are not tokens.
import qrcode from "qrcode-generator";
import { useMemo } from "react";

export function QrCode({ text, size = 168, className }: { text: string; size?: number; className?: string }) {
  const { d, n } = useMemo(() => {
    const q = qrcode(0, "M");
    q.addData(text);
    q.make();
    const n = q.getModuleCount();
    let d = "";
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (q.isDark(y, x)) d += `M${x} ${y}h1v1h-1z`;
    return { d, n };
  }, [text]);
  return (
    <svg viewBox={`-2 -2 ${n + 4} ${n + 4}`} width={size} height={size} className={className} role="img" aria-label={text} shapeRendering="crispEdges">
      <rect x={-2} y={-2} width={n + 4} height={n + 4} fill="#fff" rx={1.5} />
      <path d={d} fill="#000" />
    </svg>
  );
}
