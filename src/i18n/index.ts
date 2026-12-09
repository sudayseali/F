import { useTelegram } from "../contexts/TelegramContext";
import { getLanguageMeta } from "./languages";

export {
  SUPPORTED_LANGUAGES,
  LANG_STORAGE_KEY,
  URL_LANG_SESSION_KEY,
  isSupportedLang,
  resolveAppLanguage,
  getLanguageMeta,
  resolveUrlLangParam,
  readStoredLanguage,
  persistStoredLanguage,
  resolveInitialAppLanguage,
  applyDocumentLanguageAttributes,
  type BotLang,
  type AppLanguageMeta,
} from "./languages";

export {
  APP_TRANSLATIONS,
  type AppTranslations,
} from "./translations";

export function useI18n() {
  const { lang, dir, t, isUpdatingLanguage, setLanguage } = useTelegram();
  return {
    lang,
    dir,
    t,
    languageMeta: getLanguageMeta(lang),
    isUpdatingLanguage,
    setLanguage,
  };
}
