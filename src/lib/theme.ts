import { useCallback, useEffect, useState } from "react";

export type AppTheme = "light" | "dark";

const THEME_STORAGE_KEY = "payvora_theme";
const LEGACY_THEME_KEY = "theme";
const THEME_CHANGE_EVENT = "payvora-theme-change";

export const THEME_COLORS = {
  light: {
    canvas: "#F5F8FF",
    header: "#F5F8FF",
    bottomBar: "#FFFFFF",
  },
  dark: {
    canvas: "#0B1120",
    header: "#0B1120",
    bottomBar: "#0D1426",
  },
} as const;

export function getSavedTheme(): AppTheme {
  if (typeof window === "undefined") return "light";
  try {
    const raw =
      window.localStorage.getItem(THEME_STORAGE_KEY) ||
      window.localStorage.getItem(LEGACY_THEME_KEY);
    return raw === "dark" ? "dark" : "light";
  } catch {
    return "light";
  }
}

export function syncTelegramThemeColors(theme: AppTheme, tgInstance?: any): void {
  if (typeof window === "undefined") return;
  const colors = THEME_COLORS[theme];
  const tg = tgInstance ?? (window as any)?.Telegram?.WebApp;
  if (!tg) return;
  try {
    tg.setHeaderColor?.(colors.header);
    tg.setBackgroundColor?.(colors.canvas);
    tg.setBottomBarColor?.(colors.bottomBar);
  } catch {
    // Ignore unsupported WebApp color methods on older Telegram clients
  }
}

export function applyTheme(theme: AppTheme, persist = true): void {
  if (typeof document === "undefined") return;
  const isDark = theme === "dark";
  const root = document.documentElement;
  const colors = THEME_COLORS[theme];

  root.classList.toggle("dark", isDark);
  root.dataset.theme = theme;
  root.style.colorScheme = theme;
  root.style.backgroundColor = colors.canvas;
  if (document.body) {
    document.body.style.backgroundColor = colors.canvas;
  }

  const metaTheme = document.querySelector('meta[name="theme-color"]');
  if (metaTheme) metaTheme.setAttribute("content", colors.canvas);

  const metaScheme = document.querySelector('meta[name="color-scheme"]');
  if (metaScheme) metaScheme.setAttribute("content", theme);

  syncTelegramThemeColors(theme);

  if (persist && typeof window !== "undefined") {
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, theme);
      window.localStorage.setItem(LEGACY_THEME_KEY, theme);
    } catch {
      // Ignore storage quota or restricted WebView errors
    }
    window.dispatchEvent(new CustomEvent<AppTheme>(THEME_CHANGE_EVENT, { detail: theme }));
  }
}

export function useTheme(): {
  theme: AppTheme;
  isDark: boolean;
  setTheme: (next: AppTheme) => void;
  toggleTheme: () => void;
} {
  const [theme, setThemeState] = useState<AppTheme>(() => getSavedTheme());

  useEffect(() => {
    const sync = () => {
      setThemeState(getSavedTheme());
    };
    const onCustom = (ev: Event) => {
      const detail = (ev as CustomEvent<AppTheme>).detail;
      if (detail === "dark" || detail === "light") {
        setThemeState(detail);
      } else {
        sync();
      }
    };
    const onStorage = (ev: StorageEvent) => {
      if (ev.key === THEME_STORAGE_KEY || ev.key === LEGACY_THEME_KEY) {
        const next = getSavedTheme();
        applyTheme(next, false);
        setThemeState(next);
      }
    };

    window.addEventListener(THEME_CHANGE_EVENT, onCustom as EventListener);
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener(THEME_CHANGE_EVENT, onCustom as EventListener);
      window.removeEventListener("storage", onStorage);
    };
  }, []);

  const setTheme = useCallback((next: AppTheme) => {
    applyTheme(next, true);
    setThemeState(next);
  }, []);

  const toggleTheme = useCallback(() => {
    const next: AppTheme = getSavedTheme() === "dark" ? "light" : "dark";
    applyTheme(next, true);
    setThemeState(next);
  }, []);

  return {
    theme,
    isDark: theme === "dark",
    setTheme,
    toggleTheme,
  };
}
