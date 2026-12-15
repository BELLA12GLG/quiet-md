// The board's own words, as the desktop's board writes them (`tr(中文, English)`: Chinese for
// zh / zh-TW, English otherwise), and the app language as Excalidraw's `langCode`.
export function t(lang: string | undefined, zh: string, en: string): string { return lang?.startsWith("zh") ? zh : en }

const EX: Record<string, string> = { zh: "zh-CN", "zh-TW": "zh-TW", en: "en", ja: "ja-JP", ko: "ko-KR", fr: "fr-FR", es: "es-ES", ar: "ar-SA", tr: "tr-TR", vi: "vi-VN", de: "de-DE", it: "it-IT", pt: "pt-BR", ru: "ru-RU" };
/** An app language (@quiet/ui's LANGS) as one of Excalidraw's locales. */
export function excalidrawLang(lang?: string): string { return (lang && (EX[lang] ?? EX[lang.split("-")[0]!])) || "en" }
