/// <reference types="vite/client" />
// Every language's UI strings (wasm/l10n, src/l10n's catalogues) bundled into the app that imports this,
// for an engine with no server to fetch them from (the panel): `loadEngine({ l10n: bundledStrings })`. A Vite build only.
const strings = import.meta.glob<Record<string, string>>("../wasm/l10n/*.json", { import: "default" });

export const bundledStrings = async (lang: string): Promise<Record<string, string>> => (await strings[`../wasm/l10n/${lang}.json`]?.()) ?? {};
