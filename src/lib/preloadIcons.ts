/**
 * Preloads and decodes core UI PNG icons into the browser memory cache on startup
 * so Home, Tasks, Offers, Wallet, and the floating Support button render instantly
 * with zero pop-in or flicker inside Telegram WebViews.
 */
const CRITICAL_ICONS = [
  "/assets/icons3d/wallet_coins.png",
  "/assets/icons3d/calendar_check.png",
  "/assets/icons3d/gift_box.png",
  "/assets/aistudio/file_000000004e249208a12ef696059e2c9e_53cea317.png", // Support headset
  "/assets/aistudio/file_000000004e249208a12ef696059e2c9e_d768f1d4.png", // MyLead money bag
];

const SECONDARY_ICONS = [
  "/assets/aistudio/Hw_7c50b185.png", // USDT TRC20
  "/assets/aistudio/file_00000000856c9211a804dc0216f9c63e_b13aee52.png", // USDT BEP20
  "/assets/task-icons/youtube.png",
  "/assets/task-icons/telegram.png",
  "/assets/task-icons/tiktok.png",
  "/assets/task-icons/instagram.png",
  "/assets/task-icons/facebook.png",
  "/assets/task-icons/twitter.png",
  "/assets/task-icons/linkedin.png",
  "/assets/task-icons/reddit.png",
  "/assets/task-icons/snapchat.png",
  "/assets/task-icons/discord.png",
  "/assets/task-icons/github.png",
  "/assets/task-icons/reviews.png",
];

// Keep references so GC never evicts decoded bitmaps prematurely
const preloadedImages: HTMLImageElement[] = [];
let started = false;

function warmIcon(src: string, priority: "high" | "low"): void {
  const img = new Image();
  if ("fetchPriority" in img) {
    (img as HTMLImageElement & { fetchPriority?: string }).fetchPriority = priority;
  }
  img.decoding = "async";
  img.src = src;
  if (typeof img.decode === "function") {
    img.decode().catch(() => {
      // Non-blocking decode best effort
    });
  }
  preloadedImages.push(img);
}

export function preloadAppIcons(): void {
  if (started || typeof window === "undefined") return;
  started = true;

  for (const src of CRITICAL_ICONS) {
    warmIcon(src, "high");
  }

  const warmSecondary = () => {
    for (const src of SECONDARY_ICONS) {
      warmIcon(src, "low");
    }
  };

  const win = window as Window & {
    requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
  };
  if (typeof win.requestIdleCallback === "function") {
    win.requestIdleCallback(warmSecondary, { timeout: 600 });
  } else {
    window.setTimeout(warmSecondary, 120);
  }
}
