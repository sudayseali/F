import type { TaskItem } from "../types";

export const MAX_TASK_RESUBMISSION_ATTEMPTS = 3;

export const TASK_CATEGORY_TABS = ["All", "Social", "Reviews", "Apps", "Sign Up", "Other"] as const;

const SOCIAL_CATEGORY_KEYWORDS = [
  "social",
  "telegram",
  "channel",
  "group",
  "follow",
  "subscribe",
  "community",
  "twitter",
  "x (twitter)",
  "youtube",
  "instagram",
  "tiktok",
  "reddit",
  "linkedin",
  "discord",
  "facebook",
];

const REVIEW_CATEGORY_KEYWORDS = [
  "review",
  "rating",
  "feedback",
  "trustpilot",
  "testimonial",
  "app store",
  "play store",
];

const APPS_CATEGORY_KEYWORDS = [
  "app",
  "download",
  "install",
  "game",
  "android",
  "ios",
  "mobile",
];

const SIGNUP_CATEGORY_KEYWORDS = [
  "sign up",
  "signup",
  "register",
  "registration",
  "account",
  "kyc",
  "onboarding",
];

const REGION_DISPLAY =
  typeof Intl !== "undefined" && typeof Intl.DisplayNames === "function"
    ? new Intl.DisplayNames(["en"], { type: "region" })
    : null;

const CONTINENT_COUNTRY_CODES: Record<string, Set<string>> = {
  africa: new Set([
    "DZ", "AO", "BJ", "BW", "BF", "BI", "CV", "CM", "CF", "TD", "KM", "CG", "CD", "CI", "DJ",
    "EG", "GQ", "ER", "SZ", "ET", "GA", "GM", "GH", "GN", "GW", "KE", "LS", "LR", "LY", "MG",
    "MW", "ML", "MR", "MU", "MA", "MZ", "NA", "NE", "NG", "RW", "ST", "SN", "SC", "SL", "SO",
    "ZA", "SS", "SD", "TZ", "TG", "TN", "UG", "ZM", "ZW",
  ]),
  asia: new Set([
    "AF", "AM", "AZ", "BH", "BD", "BT", "BN", "KH", "CN", "CY", "GE", "IN", "ID", "IR", "IQ",
    "IL", "JP", "JO", "KZ", "KW", "KG", "LA", "LB", "MY", "MV", "MN", "MM", "NP", "KP", "OM",
    "PK", "PS", "PH", "QA", "SA", "SG", "KR", "LK", "SY", "TW", "TJ", "TH", "TL", "TR", "TM",
    "AE", "UZ", "VN", "YE",
  ]),
  europe: new Set([
    "AL", "AD", "AT", "BY", "BE", "BA", "BG", "HR", "CZ", "DK", "EE", "FI", "FR", "DE", "GR",
    "HU", "IS", "IE", "IT", "XK", "LV", "LI", "LT", "LU", "MT", "MD", "MC", "ME", "NL", "MK",
    "NO", "PL", "PT", "RO", "RU", "SM", "RS", "SK", "SI", "ES", "SE", "CH", "UA", "GB", "VA",
  ]),
  "north america": new Set([
    "AG", "BS", "BB", "BZ", "CA", "CR", "CU", "DM", "DO", "SV", "GD", "GT", "HT", "HN", "JM",
    "MX", "NI", "PA", "KN", "LC", "VC", "TT", "US",
  ]),
  "south america": new Set([
    "AR", "BO", "BR", "CL", "CO", "EC", "GY", "PY", "PE", "SR", "UY", "VE",
  ]),
  oceania: new Set([
    "AU", "FJ", "KI", "MH", "FM", "NR", "NZ", "PW", "PG", "WS", "SB", "TO", "TV", "VU",
  ]),
  australia: new Set(["AU"]),
};

const GLOBAL_COUNTRY_TOKENS = new Set(["international", "all", "global", "worldwide", "any", "every"]);
const EXCLUDED_COUNTRY_CODES = new Set([
  "XX", "T1", "ZZ", "EU", "UN", "XA", "XB", "QO",
  "AC", "CP", "CQ", "DG", "EA", "EZ", "IC", "TA",
]);

export function isCountryEligibleForTask(
  allowedCountries: unknown,
  userCountryCode: string | null | undefined
): boolean {
  if (!Array.isArray(allowedCountries) || allowedCountries.length === 0) return true;
  const cleaned = allowedCountries
    .map((c) => String(c || "").trim())
    .filter(Boolean);
  if (cleaned.length === 0) return true;

  const lowerList = cleaned.map((c) => c.toLowerCase());
  const nonGlobal = lowerList.filter((c) => !GLOBAL_COUNTRY_TOKENS.has(c));
  if (nonGlobal.length === 0) {
    return true;
  }

  const codeUpper = String(userCountryCode || "").trim().toUpperCase();
  if (!/^[A-Z]{2}$/.test(codeUpper) || EXCLUDED_COUNTRY_CODES.has(codeUpper)) {
    return true;
  }

  const codeLower = codeUpper.toLowerCase();
  let fullCountryNameLower = "";
  try {
    fullCountryNameLower = (REGION_DISPLAY?.of(codeUpper) || "").toLowerCase();
  } catch {
    fullCountryNameLower = "";
  }

  const aliasMap: Record<string, string> = {
    uk: "gb",
    "great britain": "gb",
    usa: "us",
    "united states of america": "us",
    uae: "ae",
    "united arab emirates": "ae",
    "south korea": "kr",
    russia: "ru",
    "ivory coast": "ci",
  };

  for (const item of nonGlobal) {
    const continentSet = CONTINENT_COUNTRY_CODES[item];
    if (continentSet) {
      if (continentSet.has(codeUpper)) return true;
      continue;
    }
    const normalized = aliasMap[item] || item;
    if (normalized === codeLower) return true;
    if (fullCountryNameLower && normalized === fullCountryNameLower) return true;
  }

  return false;
}

export function matchesTaskCategoryTab(category: string, tab: string): boolean {
  if (!tab || tab === "All") return true;
  const cat = String(category || "").toLowerCase();
  const isSocial = SOCIAL_CATEGORY_KEYWORDS.some((kw) => cat.includes(kw));
  const isReview = REVIEW_CATEGORY_KEYWORDS.some((kw) => cat.includes(kw));
  const isApps = APPS_CATEGORY_KEYWORDS.some((kw) => cat.includes(kw));
  const isSignup = SIGNUP_CATEGORY_KEYWORDS.some((kw) => cat.includes(kw));

  if (tab === "Social") return isSocial;
  if (tab === "Reviews") return isReview;
  if (tab === "Apps") return isApps && !isReview;
  if (tab === "Sign Up") return isSignup;
  if (tab === "Other") return !isSocial && !isReview && !isApps && !isSignup;
  return true;
}

export interface SubmittedTaskLookupEntry {
  submission_status?: string;
  attempt_count?: number;
}

/**
 * Filters the "Available" task feed according to standard micro-task marketplace rules:
 *   1. Automatically remove any task with 0 remaining slots (`available <= 0`) or non-active status.
 *   2. Exclude tasks where the user already has a submission (`pending`, `approved`, or `rejected` —
 *      declined tasks stay consolidated in the Declined tab so cards never duplicate across tabs).
 *   3. Apply category tab & search query filters.
 */
export function filterAvailableTasks(
  jobs: TaskItem[],
  submittedTasks: Set<string> | Map<string, SubmittedTaskLookupEntry>,
  activeCategoryTab: string,
  searchQuery = ""
): TaskItem[] {
  const q = searchQuery.trim().toLowerCase();

  return jobs.filter((job) => {
    if (job.status && job.status !== "active") return false;
    const remainingSlots = Number(job.available || 0);
    if (remainingSlots <= 0) return false;

    if (submittedTasks instanceof Map) {
      if (submittedTasks.has(job.id)) return false;
    } else if (submittedTasks.has(job.id)) {
      return false;
    }

    if (!matchesTaskCategoryTab(job.category, activeCategoryTab)) return false;

    if (q) {
      const hayTitle = String(job.title || "").toLowerCase();
      const hayCat = String(job.category || "").toLowerCase();
      const hayDesc = String(job.description || "").toLowerCase();
      const hayUrl = String(job.targetUrl || "").toLowerCase();
      if (!hayTitle.includes(q) && !hayCat.includes(q) && !hayDesc.includes(q) && !hayUrl.includes(q)) return false;
    }

    return true;
  });
}

export function canResubmitDeclinedTask(
  submissionStatus: string | null | undefined,
  taskStatus: string | null | undefined,
  remainingSlots: number,
  attemptCount = 1
): boolean {
  if (submissionStatus !== "rejected") return false;
  if (taskStatus !== "active") return false;
  if (remainingSlots <= 0) return false;
  return Number(attemptCount || 1) < MAX_TASK_RESUBMISSION_ATTEMPTS;
}

export type TaskDeviceToken = "all" | "android" | "ios" | "mobile" | "desktop";
export type ClientDevice = "android" | "ios" | "desktop" | "unknown";

const DEVICE_SYNONYMS: Record<string, TaskDeviceToken> = {
  all: "all",
  any: "all",
  every: "all",
  everyone: "all",
  android: "android",
  "google play": "android",
  ios: "ios",
  apple: "ios",
  iphone: "ios",
  ipad: "ios",
  ipod: "ios",
  ipados: "ios",
  mobile: "mobile",
  phone: "mobile",
  smartphone: "mobile",
  tablet: "mobile",
  mobile_all: "mobile",
  desktop: "desktop",
  pc: "desktop",
  computer: "desktop",
  web: "desktop",
  windows: "desktop",
  mac: "desktop",
  macos: "desktop",
  linux: "desktop",
};

export function normalizeAllowedDevices(input: unknown): TaskDeviceToken[] {
  let rawItems: unknown[] = [];
  if (Array.isArray(input)) {
    rawItems = input;
  } else if (typeof input === "string") {
    const trimmed = input.trim();
    if (!trimmed) return ["all"];
    rawItems = trimmed.split(/[,;/|]+/);
  } else {
    return ["all"];
  }

  const found = new Set<TaskDeviceToken>();
  for (const item of rawItems) {
    const key = String(item ?? "").trim().toLowerCase();
    const mapped = DEVICE_SYNONYMS[key];
    if (!mapped) continue;
    if (mapped === "all") return ["all"];
    found.add(mapped);
  }

  if (found.size === 0) return ["all"];

  const ordered: TaskDeviceToken[] = [];
  for (const candidate of ["mobile", "android", "ios", "desktop"] as TaskDeviceToken[]) {
    if (found.has(candidate)) ordered.push(candidate);
  }
  return ordered;
}

export function detectClientDevice(): ClientDevice {
  if (typeof window === "undefined") return "unknown";

  const nav = window.navigator as Navigator & {
    userAgentData?: { platform?: string; mobile?: boolean };
  };

  // 1. Modern Client Hints platform (when available)
  const hint = String(nav?.userAgentData?.platform || "").trim().toLowerCase();
  if (hint) {
    if (hint === "android") return "android";
    if (hint === "ios") return "ios";
    if (
      hint === "windows" ||
      hint === "macos" ||
      hint === "linux" ||
      hint === "chrome os" ||
      hint === "chromium os"
    ) {
      return "desktop";
    }
  }

  // 2. Telegram WebApp platform hint
  const tgPlatform = String((window as any)?.Telegram?.WebApp?.platform || "")
    .trim()
    .toLowerCase();
  if (tgPlatform === "android" || tgPlatform === "android_x") return "android";
  if (tgPlatform === "ios") return "ios";
  if (tgPlatform === "tdesktop" || tgPlatform === "macos") return "desktop";

  // 3. User-Agent + iPadOS desktop-mode fallback
  const ua = String(nav?.userAgent || "").toLowerCase();
  if (ua.includes("android")) return "android";
  if (ua.includes("iphone") || ua.includes("ipad") || ua.includes("ipod")) return "ios";
  if (
    ua.includes("macintosh") &&
    ((typeof nav?.maxTouchPoints === "number" && nav.maxTouchPoints > 1) ||
      ua.includes("mobile") ||
      ua.includes("crios") ||
      ua.includes("fxios"))
  ) {
    return "ios";
  }
  if (
    ua.includes("windows") ||
    ua.includes("macintosh") ||
    ua.includes("linux") ||
    ua.includes("cros") ||
    ua.includes("x11")
  ) {
    return "desktop";
  }

  return "unknown";
}

export function isDeviceEligibleForTask(
  allowedDevices: unknown,
  clientDevice: ClientDevice
): boolean {
  const allowed = normalizeAllowedDevices(allowedDevices);
  if (allowed.includes("all")) return true;
  if (clientDevice === "unknown") return true;

  if (clientDevice === "android") {
    return allowed.includes("android") || allowed.includes("mobile");
  }
  if (clientDevice === "ios") {
    return allowed.includes("ios") || allowed.includes("mobile");
  }
  if (clientDevice === "desktop") {
    return allowed.includes("desktop");
  }

  return true;
}

export function getTaskDeviceBadges(allowedDevices: unknown): TaskDeviceToken[] {
  const normalized = normalizeAllowedDevices(allowedDevices);
  if (normalized.includes("all")) return [];
  return normalized;
}

export function formatDeviceLabel(token: TaskDeviceToken): string {
  switch (token) {
    case "android":
      return "Android";
    case "ios":
      return "iOS";
    case "mobile":
      return "Mobile";
    case "desktop":
      return "Desktop";
    default:
      return "All Devices";
  }
}

export function formatAllowedDevicesText(allowedDevices: unknown): string {
  const normalized = normalizeAllowedDevices(allowedDevices);
  return normalized
    .map((token) =>
      token === "ios"
        ? "Apple (iOS)"
        : token === "mobile"
        ? "Mobile (Android & iOS)"
        : formatDeviceLabel(token)
    )
    .join(" or ");
}
