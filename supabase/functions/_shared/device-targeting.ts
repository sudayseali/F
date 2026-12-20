// supabase/functions/_shared/device-targeting.ts
// Shared server-authoritative device targeting & normalization helpers
// Supports: all, android, ios (Apple), mobile (android + ios), desktop (Windows/macOS/Linux/ChromeOS)

export type AllowedDeviceToken = "all" | "android" | "ios" | "mobile" | "desktop";
export type DetectedDevice = "android" | "ios" | "desktop" | "all";
export type ConcreteDevice = "android" | "ios" | "desktop";

const CONCRETE_DEVICES = new Set<ConcreteDevice>(["android", "ios", "desktop"]);

const VALID_ALLOWED_DEVICES = new Set<AllowedDeviceToken>([
  "all",
  "android",
  "ios",
  "mobile",
  "desktop",
]);

const DEVICE_SYNONYMS: Record<string, AllowedDeviceToken> = {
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
  "mobile_all": "mobile",
  desktop: "desktop",
  pc: "desktop",
  computer: "desktop",
  web: "desktop",
  windows: "desktop",
  mac: "desktop",
  macos: "desktop",
  linux: "desktop",
};

/**
 * Normalizes an array or comma-separated string of device targets into clean,
 * deduplicated canonical tokens. Defaults to ["all"] when empty or invalid.
 */
export function normalizeAllowedDevices(input: unknown): AllowedDeviceToken[] {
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

  const normalized = new Set<AllowedDeviceToken>();
  for (const item of rawItems) {
    const key = String(item ?? "")
      .trim()
      .toLowerCase();
    if (!key) continue;
    const mapped = DEVICE_SYNONYMS[key];
    if (mapped && VALID_ALLOWED_DEVICES.has(mapped)) {
      if (mapped === "all") return ["all"];
      normalized.add(mapped);
    }
  }

  if (normalized.size === 0) return ["all"];

  // Keep canonical display order
  const ordered: AllowedDeviceToken[] = [];
  for (const candidate of ["mobile", "android", "ios", "desktop"] as AllowedDeviceToken[]) {
    if (normalized.has(candidate)) ordered.push(candidate);
  }
  return ordered;
}

/**
 * Expands allowed device tokens into concrete DB values ('android' | 'ios' | 'desktop').
 * Returns null when the task allows all devices (no restriction).
 * Expands 'mobile' into both 'android' and 'ios'.
 */
export function resolveAllowedDeviceValues(allowedDevices: unknown): ConcreteDevice[] | null {
  const allowed = normalizeAllowedDevices(allowedDevices);
  if (allowed.includes("all")) return null;

  const set = new Set<ConcreteDevice>();
  for (const token of allowed) {
    if (token === "mobile") {
      set.add("android");
      set.add("ios");
    } else if (token === "android" || token === "ios" || token === "desktop") {
      set.add(token);
    }
  }

  const ordered: ConcreteDevice[] = [];
  for (const d of ["android", "ios", "desktop"] as ConcreteDevice[]) {
    if (set.has(d)) ordered.push(d);
  }
  return ordered.length > 0 ? ordered : null;
}

/**
 * Detects the client device strictly from server-observed HTTP headers.
 * Checks Sec-CH-UA-Platform client hint (reduced-UA safe) first, then User-Agent
 * including iPadOS desktop-mode Safari heuristics and Linux/ChromeOS desktop.
 */
export function detectDeviceFromHeaders(
  userAgent: string | null | undefined,
  secChUaPlatform?: string | null | undefined
): DetectedDevice {
  const hint = String(secChUaPlatform ?? "")
    .replace(/"/g, "")
    .trim()
    .toLowerCase();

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

  const ua = String(userAgent ?? "").toLowerCase();
  if (!ua) return "all";

  if (ua.includes("android")) return "android";
  if (ua.includes("iphone") || ua.includes("ipad") || ua.includes("ipod")) return "ios";
  // iPadOS Safari / iOS Chrome desktop-mode UA fallback
  if (ua.includes("macintosh") && (ua.includes("mobile") || ua.includes("crios") || ua.includes("fxios"))) {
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

  return "all";
}

/**
 * Detects client device strictly from an incoming Request's headers.
 */
export function detectServerDevice(req: Request): DetectedDevice {
  return detectDeviceFromHeaders(
    req.headers.get("user-agent"),
    req.headers.get("sec-ch-ua-platform")
  );
}

/**
 * Highest-accuracy server-authoritative device resolver for storing users.last_device:
 * 1. Server HTTP headers (Sec-CH-UA-Platform -> User-Agent) are always primary.
 * 2. Safe iPadOS desktop-mode exception: only when headers resolve to "desktop" solely
 *    from a Macintosh UA (with NO desktop Client Hint and NO Windows/Linux/CrOS/X11 UA)
 *    AND the client explicitly signals isIpadOs === true (without contradicting clientDevice).
 * 3. Stripped-UA fallback: only when server headers return "all", accept clientDevice
 *    strictly if it is "android" | "ios" | "desktop" (ignoring "web"/"weba"/"webk").
 * 4. Otherwise returns null (unknown) — never guesses.
 */
export function resolveAuthoritativeDevice(
  req: Request,
  clientDevice?: unknown,
  isIpadOs?: unknown
): ConcreteDevice | null {
  const rawHint = String(req.headers.get("sec-ch-ua-platform") ?? "")
    .replace(/"/g, "")
    .trim()
    .toLowerCase();
  const ua = String(req.headers.get("user-agent") ?? "").toLowerCase();
  const serverDevice = detectDeviceFromHeaders(ua, rawHint);

  const normalizedClient =
    typeof clientDevice === "string"
      ? (clientDevice.trim().toLowerCase() as ConcreteDevice)
      : null;
  const validClientDevice =
    normalizedClient && CONCRETE_DEVICES.has(normalizedClient) ? normalizedClient : null;

  const isExplicitDesktopHint =
    rawHint === "windows" ||
    rawHint === "macos" ||
    rawHint === "linux" ||
    rawHint === "chrome os" ||
    rawHint === "chromium os";
  const isNonMacDesktopUa =
    ua.includes("windows") ||
    ua.includes("linux") ||
    ua.includes("cros") ||
    ua.includes("x11");

  if (
    serverDevice === "desktop" &&
    !isExplicitDesktopHint &&
    !isNonMacDesktopUa &&
    ua.includes("macintosh") &&
    isIpadOs === true &&
    (validClientDevice === null || validClientDevice === "ios")
  ) {
    return "ios";
  }

  if (serverDevice === "android" || serverDevice === "ios" || serverDevice === "desktop") {
    return serverDevice;
  }

  // Only trust client fallback when server headers give zero signal ("all")
  return validClientDevice;
}

/**
 * Evaluates whether a detected client device satisfies the allowed device list.
 * - "all" allowed matches every device.
 * - "mobile" allowed matches both "android" and "ios".
 * - "all" (undetected UA) stays lenient so stripped-UA proxies don't falsely lock out users.
 */
export function isDeviceEligible(
  allowedDevices: unknown,
  clientDevice: DetectedDevice
): boolean {
  const allowed = normalizeAllowedDevices(allowedDevices);
  if (allowed.includes("all")) return true;
  if (clientDevice === "all") return true;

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

const DEVICE_LABELS: Record<AllowedDeviceToken, string> = {
  all: "All Devices",
  android: "Android",
  ios: "Apple (iOS)",
  mobile: "Mobile (Android & iOS)",
  desktop: "Desktop",
};

export function formatAllowedDevicesLabel(allowedDevices: unknown): string {
  const normalized = normalizeAllowedDevices(allowedDevices);
  return normalized.map((d) => DEVICE_LABELS[d] || d).join(" or ");
}
