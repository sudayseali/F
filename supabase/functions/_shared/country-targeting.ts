// supabase/functions/_shared/country-targeting.ts
// Shared server-side country/continent targeting helper used by task submission
// enforcement and country-scoped Telegram Bot task drop notifications.

const REGION_DISPLAY =
  typeof Intl !== "undefined" && typeof Intl.DisplayNames === "function"
    ? new Intl.DisplayNames(["en"], { type: "region" })
    : null;

export const CONTINENT_COUNTRY_CODES: Record<string, string[]> = {
  africa: [
    "DZ", "AO", "BJ", "BW", "BF", "BI", "CV", "CM", "CF", "TD", "KM", "CG", "CD", "CI", "DJ",
    "EG", "GQ", "ER", "SZ", "ET", "GA", "GM", "GH", "GN", "GW", "KE", "LS", "LR", "LY", "MG",
    "MW", "ML", "MR", "MU", "MA", "MZ", "NA", "NE", "NG", "RW", "ST", "SN", "SC", "SL", "SO",
    "ZA", "SS", "SD", "TZ", "TG", "TN", "UG", "ZM", "ZW",
  ],
  asia: [
    "AF", "AM", "AZ", "BH", "BD", "BT", "BN", "KH", "CN", "CY", "GE", "IN", "ID", "IR", "IQ",
    "IL", "JP", "JO", "KZ", "KW", "KG", "LA", "LB", "MY", "MV", "MN", "MM", "NP", "KP", "OM",
    "PK", "PS", "PH", "QA", "SA", "SG", "KR", "LK", "SY", "TW", "TJ", "TH", "TL", "TR", "TM",
    "AE", "UZ", "VN", "YE",
  ],
  europe: [
    "AL", "AD", "AT", "BY", "BE", "BA", "BG", "HR", "CZ", "DK", "EE", "FI", "FR", "DE", "GR",
    "HU", "IS", "IE", "IT", "XK", "LV", "LI", "LT", "LU", "MT", "MD", "MC", "ME", "NL", "MK",
    "NO", "PL", "PT", "RO", "RU", "SM", "RS", "SK", "SI", "ES", "SE", "CH", "UA", "GB", "VA",
  ],
  "north america": [
    "AG", "BS", "BB", "BZ", "CA", "CR", "CU", "DM", "DO", "SV", "GD", "GT", "HT", "HN", "JM",
    "MX", "NI", "PA", "KN", "LC", "VC", "TT", "US",
  ],
  "south america": [
    "AR", "BO", "BR", "CL", "CO", "EC", "GY", "PY", "PE", "SR", "UY", "VE",
  ],
  oceania: [
    "AU", "FJ", "KI", "MH", "FM", "NR", "NZ", "PW", "PG", "WS", "SB", "TO", "TV", "VU",
  ],
  australia: ["AU"],
};

const GLOBAL_TOKENS = new Set(["international", "all", "global", "worldwide", "any", "every"]);

const EXCLUDED_COUNTRY_CODES = new Set([
  "XX", "T1", "ZZ", "EU", "UN", "XA", "XB", "QO",
  "AC", "CP", "CQ", "DG", "EA", "EZ", "IC", "TA",
]);

export function isValidCountryIso2(code: unknown): code is string {
  if (typeof code !== "string") return false;
  const upper = code.trim().toUpperCase();
  return /^[A-Z]{2}$/.test(upper) && !EXCLUDED_COUNTRY_CODES.has(upper);
}

export function isGlobalCountryToken(token: string): boolean {
  return GLOBAL_TOKENS.has(token.trim().toLowerCase());
}

const COUNTRY_ALIASES: Record<string, string> = {
  uk: "GB",
  "great britain": "GB",
  usa: "US",
  "united states of america": "US",
  uae: "AE",
  "united arab emirates": "AE",
  "south korea": "KR",
  russia: "RU",
  "ivory coast": "CI",
};

const ALL_KNOWN_ISO_CODES: Set<string> = (() => {
  const set = new Set<string>();
  for (const codes of Object.values(CONTINENT_COUNTRY_CODES)) {
    for (const c of codes) set.add(c);
  }
  return set;
})();

const COUNTRY_NAME_TO_ISO: Map<string, string> = (() => {
  const map = new Map<string, string>();
  if (REGION_DISPLAY) {
    for (const code of ALL_KNOWN_ISO_CODES) {
      try {
        const name = REGION_DISPLAY.of(code);
        if (name && name.toUpperCase() !== code) {
          map.set(name.trim().toLowerCase(), code);
        }
      } catch {
        // Ignore unmapped codes cleanly
      }
    }
  }
  return map;
})();

function normalizeEntries(allowedCountries: unknown): string[] {
  if (!Array.isArray(allowedCountries)) return [];
  return allowedCountries
    .map((c) => String(c || "").trim())
    .filter(Boolean);
}

function resolveSingleCountryToken(rawItem: string): string[] | null {
  const item = rawItem.trim().toLowerCase();
  if (!item) return null;

  const continentCodes = CONTINENT_COUNTRY_CODES[item];
  if (continentCodes) {
    return continentCodes.filter((c) => isValidCountryIso2(c));
  }

  const alias = COUNTRY_ALIASES[item];
  if (alias && isValidCountryIso2(alias)) {
    return [alias];
  }

  if (/^[a-z]{2}$/i.test(item)) {
    const upper = item.toUpperCase();
    return isValidCountryIso2(upper) ? [upper] : null;
  }

  const byName = COUNTRY_NAME_TO_ISO.get(item);
  if (byName && isValidCountryIso2(byName)) {
    return [byName];
  }

  return null;
}

/**
 * Strictly validates and normalizes admin-supplied `allowedCountries`.
 * - Empty/null/undefined or sole global token ("International") -> `["International"]`
 * - Mixed global token + specific countries -> rejected (prevents accidental worldwide broadcast)
 * - Unrecognized country names/codes or pseudo-codes (e.g. "XX", "T1") -> rejected (never coerced to International)
 * - Valid ISO-2 codes, aliases, country names, or continents -> sorted uppercase ISO-2 codes
 */
export function parseStrictAllowedCountries(
  raw: unknown
): { ok: true; countries: string[] } | { ok: false; error: string } {
  let tokens: string[];
  if (raw === null || raw === undefined) {
    return { ok: true, countries: ["International"] };
  } else if (Array.isArray(raw)) {
    tokens = raw.map((item) => String(item ?? "").trim()).filter(Boolean);
  } else if (typeof raw === "string") {
    const trimmed = raw.trim();
    if (!trimmed) return { ok: true, countries: ["International"] };
    tokens = trimmed.split(",").map((t) => t.trim()).filter(Boolean);
  } else {
    return {
      ok: false,
      error: "allowedCountries must be 'International' or a list of valid 2-letter ISO country codes (e.g. US, SO, KE).",
    };
  }

  if (tokens.length === 0) {
    return { ok: true, countries: ["International"] };
  }

  const hasGlobal = tokens.some((t) => isGlobalCountryToken(t));
  const nonGlobal = tokens.filter((t) => !isGlobalCountryToken(t));
  if (hasGlobal) {
    if (nonGlobal.length > 0) {
      return {
        ok: false,
        error: "Cannot mix 'International' with specific countries. Choose either International or specific target countries.",
      };
    }
    return { ok: true, countries: ["International"] };
  }

  const resolved = new Set<string>();
  const invalid: string[] = [];
  for (const token of nonGlobal) {
    const mapped = resolveSingleCountryToken(token);
    if (!mapped || mapped.length === 0) {
      invalid.push(token);
    } else {
      for (const code of mapped) resolved.add(code);
    }
  }

  if (invalid.length > 0) {
    return {
      ok: false,
      error: `Invalid or unrecognized country code(s): ${invalid.slice(0, 5).join(", ")}. Use valid 2-letter ISO codes (e.g. SO, US, GB).`,
    };
  }

  const list = Array.from(resolved).sort();
  if (list.length === 0) {
    return {
      ok: false,
      error: "At least one valid country code or 'International' is required.",
    };
  }

  return { ok: true, countries: list };
}

/**
 * Resolves `allowed_countries` into uppercase ISO-2 codes for DB filtering.
 * Returns:
 *   - `null` when the task is global / unrestricted (all countries allowed).
 *   - `string[]` (possibly empty if entries were unrecognized) when restricted.
 */
export function resolveAllowedCountryCodes(allowedCountries: unknown): string[] | null {
  const cleaned = normalizeEntries(allowedCountries);
  if (cleaned.length === 0) return null;

  const hasGlobal = cleaned.some((c) => isGlobalCountryToken(c));
  const nonGlobal = cleaned.filter((c) => !isGlobalCountryToken(c));
  // Pure global list -> unrestricted; mixed list stays strictly restricted to the explicit countries
  if (hasGlobal && nonGlobal.length === 0) {
    return null;
  }

  const codes = new Set<string>();
  for (const item of nonGlobal) {
    const mapped = resolveSingleCountryToken(item);
    if (mapped) {
      for (const c of mapped) codes.add(c);
    }
  }

  return Array.from(codes).sort();
}

export function isCountryEligible(
  allowedCountries: unknown,
  userCountryCode: string | null | undefined,
  options?: { failOpen?: boolean }
): boolean {
  const targetCodes = resolveAllowedCountryCodes(allowedCountries);
  if (targetCodes === null) return true;

  const code = String(userCountryCode || "").trim().toUpperCase();
  if (!isValidCountryIso2(code)) {
    return Boolean(options?.failOpen);
  }

  return targetCodes.includes(code);
}

export function formatAllowedCountriesLabel(allowedCountries: unknown): string | null {
  const cleaned = normalizeEntries(allowedCountries);
  if (cleaned.length === 0) return null;
  const nonGlobal = cleaned.filter((c) => !isGlobalCountryToken(c));
  if (nonGlobal.length === 0) return null;

  if (nonGlobal.length <= 4) {
    return nonGlobal
      .map((c) => (/^[a-z]{2}$/i.test(c) ? c.toUpperCase() : c))
      .join(", ");
  }

  const preview = nonGlobal
    .slice(0, 3)
    .map((c) => (/^[a-z]{2}$/i.test(c) ? c.toUpperCase() : c))
    .join(", ");
  return `${preview} +${nonGlobal.length - 3} more`;
}
