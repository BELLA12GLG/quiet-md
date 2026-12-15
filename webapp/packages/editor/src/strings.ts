// UI strings, keyed by the Chinese source string like src/l10n. The shell passes the engine's
// table for the reader's language (`Engine.strings`); without one the Chinese source shows.
let table: Record<string, string> = {};
export function setStrings(s: Record<string, string>) { table = s }
export function t(zh: string): string { return table[zh] ?? zh }
