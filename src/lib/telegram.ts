// Telegram WebApp SDK helper, Bot API 8.0+ safe-area sync, and haptic utilities

export interface TelegramWebAppUser {
  id: number;
  is_bot?: boolean;
  first_name: string;
  last_name?: string;
  username?: string;
  language_code?: string;
  photo_url?: string;
}

export const getTelegramWebApp = () => {
  if (typeof window !== 'undefined' && (window as any).Telegram?.WebApp) {
    return (window as any).Telegram.WebApp;
  }
  return null;
};

/**
 * Syncs Telegram hardware safeAreaInset & contentSafeAreaInset (Bot API 8.0+)
 * to CSS custom properties so notches, Dynamic Island, and gesture bars never
 * overlap interactive UI elements inside mobile WebViews.
 */
export function syncTelegramSafeAreas(tg: any): () => void {
  if (typeof document === 'undefined' || !tg) return () => {};

  const apply = () => {
    const root = document.documentElement;
    const safe = tg.safeAreaInset || {};
    const content = tg.contentSafeAreaInset || {};

    const toPx = (val: unknown) => {
      const n = Number(val);
      return Number.isFinite(n) && n > 0 ? `${Math.round(n)}px` : '0px';
    };

    root.style.setProperty('--tg-safe-top', toPx(safe.top));
    root.style.setProperty('--tg-safe-bottom', toPx(safe.bottom));
    root.style.setProperty('--tg-content-safe-top', toPx(content.top));
    root.style.setProperty('--tg-content-safe-bottom', toPx(content.bottom));
  };

  apply();

  try {
    tg.onEvent?.('safeAreaChanged', apply);
    tg.onEvent?.('contentSafeAreaChanged', apply);
  } catch {
    // Older clients ignore these events safely
  }

  return () => {
    try {
      tg.offEvent?.('safeAreaChanged', apply);
      tg.offEvent?.('contentSafeAreaChanged', apply);
    } catch {
      // Ignore cleanup errors
    }
  };
}

// Haptic feedback triggers
export const tgHaptics = {
  impact: (style: 'light' | 'medium' | 'heavy' | 'rigid' | 'soft' = 'light') => {
    try {
      const tg = getTelegramWebApp();
      tg?.HapticFeedback?.impactOccurred(style);
    } catch {
      // Ignore if not supported
    }
  },
  notification: (type: 'error' | 'success' | 'warning') => {
    try {
      const tg = getTelegramWebApp();
      tg?.HapticFeedback?.notificationOccurred(type);
    } catch {
      // Ignore if not supported
    }
  },
  selection: () => {
    try {
      const tg = getTelegramWebApp();
      tg?.HapticFeedback?.selectionChanged();
    } catch {
      // Ignore if not supported
    }
  }
};

// Telegram Back Button management
let activeBackCallback: (() => void) | null = null;

export const tgBackButton = {
  show: (onClick: () => void) => {
    try {
      const tg = getTelegramWebApp();
      if (tg?.BackButton) {
        if (activeBackCallback) {
          tg.BackButton.offClick(activeBackCallback);
        }
        activeBackCallback = onClick;
        tg.BackButton.show();
        tg.BackButton.onClick(onClick);
      }
    } catch {
      // Ignore
    }
  },
  hide: (callbackToRemove?: () => void) => {
    try {
      const tg = getTelegramWebApp();
      if (tg?.BackButton) {
        const toRemove = callbackToRemove || activeBackCallback;
        if (toRemove) {
          tg.BackButton.offClick(toRemove);
        }
        activeBackCallback = null;
        tg.BackButton.hide();
      }
    } catch {
      // Ignore
    }
  }
};

// Open external or telegram link safely (strictly https:/http: schemes only)
export const openTgLink = (url: string) => {
  if (!url || typeof url !== 'string') return;
  let parsed: URL;
  try {
    parsed = new URL(url.trim());
  } catch {
    return;
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return;
  }
  const safeUrl = parsed.toString();
  const isTelegramUrl =
    parsed.protocol === 'https:' &&
    (parsed.hostname === 't.me' || parsed.hostname === 'telegram.me');

  tgHaptics.impact('light');
  const tg = getTelegramWebApp();
  if (tg?.openTelegramLink && isTelegramUrl) {
    tg.openTelegramLink(safeUrl);
  } else if (tg?.openLink) {
    tg.openLink(safeUrl);
  } else {
    window.open(safeUrl, '_blank', 'noopener,noreferrer');
  }
};

/** Global helper to open the Support Chat bottom sheet from any screen without a floating button obstructing content. */
export const SUPPORT_CHAT_OPEN_EVENT = 'payvora:open-support-chat';

export function openSupportChat() {
  if (typeof window === 'undefined') return;
  tgHaptics.impact('light');
  window.dispatchEvent(new CustomEvent(SUPPORT_CHAT_OPEN_EVENT));
}

/** Shared localStorage key for fintech balance privacy toggle (show/hide balance). */
export const BALANCE_HIDDEN_STORAGE_KEY = 'payvora_hide_balance';
