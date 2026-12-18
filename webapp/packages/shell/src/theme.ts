// Light or dark as the shell shows it now: the page's data-theme, or the system's where none is set.
export function isDarkNow() {
  const th = document.documentElement.dataset.theme;
  return th === "dark" || (th !== "light" && matchMedia("(prefers-color-scheme: dark)").matches);
}
