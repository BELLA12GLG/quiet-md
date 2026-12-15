// The look (light / dark / the system's) and the density (touch on phones: 44px targets, 17px text,
// tokens.css `[data-density=touch]`), set on <html> or on any part of the page.
import * as React from "react";

export type Look = "light" | "dark" | "system";
/** The look on `el` (the whole page by default): `data-theme`, which tokens.css reads. */
export function setLook(look: Look, el: HTMLElement = document.documentElement) {
  if (look === "system") el.removeAttribute("data-theme"); else el.setAttribute("data-theme", look);
}
/** Whether the page draws dark now. */
export function isDark(el: HTMLElement = document.documentElement) {
  const t = el.closest("[data-theme]")?.getAttribute("data-theme");
  return t ? t === "dark" : matchMedia("(prefers-color-scheme: dark)").matches;
}
/** Touch density on a phone or tablet (a coarse pointer), else the desktop's. */
export function setDensity(touch = matchMedia("(pointer: coarse)").matches, el: HTMLElement = document.documentElement) {
  if (touch) el.setAttribute("data-density", "touch"); else el.removeAttribute("data-density");
}

const PortalBox = React.createContext<HTMLElement | null>(null);
/** Where popups open (menus, popovers, tooltips, dialogs): inside the nearest LookScope, so they take
 *  its look (a submenu its menu's), else the page's body (Base UI's default). */
export const usePortalBox = () => React.useContext(PortalBox) ?? undefined;

/** A part of the page in its own look (the gallery's side by side): `<Look look="dark">…</Look>`. */
export function LookScope({ look, style, children, ...props }: React.ComponentProps<"div"> & { look: "light" | "dark" }) {
  const [box, setBox] = React.useState<HTMLElement | null>(null);
  return (
    <div data-theme={look} style={{ background: "var(--background)", color: "var(--foreground)", ...style }} {...props}>
      <PortalBox.Provider value={box}>{children}</PortalBox.Provider>
      <div ref={setBox} data-slot="portal-box" data-theme={look} className="contents" />
    </div>
  );
}
