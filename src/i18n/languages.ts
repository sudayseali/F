export type BotLang =
  | "en"
  | "so"
  | "ar"
  | "ru"
  | "es"
  | "pt"
  | "hi"
  | "id"
  | "tr"
  | "fr";

export interface AppLanguageMeta {
  code: BotLang;
  flag: string;
  nativeLabel: string;
  englishLabel: string;
  dir: "ltr" | "rtl";
}

export const SUPPORTED_LANGUAGES: readonly AppLanguageMeta[] = [
  { code: "en", flag: "🇺🇸", nativeLabel: "English", englishLabel: "English", dir: "ltr" },
  { code: "so", flag: "🇸🇴", nativeLabel: "Af-Soomaali", englishLabel: "Somali", dir: "ltr" },
  { code: "ar", flag: "🇸🇦", nativeLabel: "العربية", englishLabel: "Arabic", dir: "rtl" },
  { code: "ru", flag: "🇷🇺", nativeLabel: "Русский", englishLabel: "Russian", dir: "ltr" },
  { code: "es", flag: "🇪🇸", nativeLabel: "Español", englishLabel: "Spanish", dir: "ltr" },
  { code: "pt", flag: "🇧🇷", nativeLabel: "Português", englishLabel: "Portuguese", dir: "ltr" },
  { code: "hi", flag: "🇮🇳", nativeLabel: "हिन्दी", englishLabel: "Hindi", dir: "ltr" },
  { code: "id", flag: "🇮🇩", nativeLabel: "Bahasa Indonesia", englishLabel: "Indonesian", dir: "ltr" },
  { code: "tr", flag: "🇹🇷", nativeLabel: "Türkçe", englishLabel: "Turkish", dir: "ltr" },
  { code: "fr", flag: "🇫🇷", nativeLabel: "Français", englishLabel: "French", dir: "ltr" },
] as const;

const VALID_LANG_SET = new Set<string>(SUPPORTED_LANGUAGES.map((l) => l.code));

export const LANG_STORAGE_KEY = "payvora_bot_lang";
export const URL_LANG_SESSION_KEY = "payvora_url_lang";

export function isSupportedLang(raw: unknown): raw is BotLang {
  return typeof raw === "string" && VALID_LANG_SET.has(raw.trim().toLowerCase());
}

export function resolveAppLanguage(rawCode?: unknown): BotLang {
  if (typeof rawCode !== "string") return "en";
  const clean = rawCode.trim().toLowerCase();
  if (!clean) return "en";
  if (VALID_LANG_SET.has(clean)) return clean as BotLang;

  const base = clean.split(/[-_]/)[0];
  if (base === "in") return "id";
  if (VALID_LANG_SET.has(base)) return base as BotLang;
  return "en";
}

export function getLanguageMeta(lang: BotLang): AppLanguageMeta {
  return SUPPORTED_LANGUAGES.find((l) => l.code === lang) || SUPPORTED_LANGUAGES[0];
}

export function resolveUrlLangParam(): BotLang | null {
  try {
    if (typeof window === "undefined") return null;
    const params = new URLSearchParams(window.location.search);
    const raw = (params.get("lang") || "").trim().toLowerCase();
    if (isSupportedLang(raw)) {
      try {
        sessionStorage.setItem(URL_LANG_SESSION_KEY, raw);
      } catch {}
      return raw;
    }
    const cached = (sessionStorage.getItem(URL_LANG_SESSION_KEY) || "").trim().toLowerCase();
    return isSupportedLang(cached) ? cached : null;
  } catch {
    return null;
  }
}

export function readStoredLanguage(): BotLang | null {
  try {
    if (typeof window === "undefined") return null;
    const stored = (localStorage.getItem(LANG_STORAGE_KEY) || "").trim().toLowerCase();
    return isSupportedLang(stored) ? stored : null;
  } catch {
    return null;
  }
}

export function persistStoredLanguage(lang: BotLang): void {
  try {
    if (typeof window !== "undefined") {
      localStorage.setItem(LANG_STORAGE_KEY, lang);
    }
  } catch {}
}

export function resolveInitialAppLanguage(): BotLang {
  const fromUrl = resolveUrlLangParam();
  if (fromUrl) return fromUrl;

  const stored = readStoredLanguage();
  if (stored) return stored;

  try {
    const tgLang = (window as any)?.Telegram?.WebApp?.initDataUnsafe?.user?.language_code;
    if (tgLang) return resolveAppLanguage(tgLang);
  } catch {}

  try {
    if (typeof navigator !== "undefined" && navigator.language) {
      return resolveAppLanguage(navigator.language);
    }
  } catch {}

  return "en";
}

export function applyDocumentLanguageAttributes(lang: BotLang): void {
  if (typeof document === "undefined") return;
  const meta = getLanguageMeta(lang);
  document.documentElement.lang = lang;
  document.documentElement.dir = meta.dir;
}
