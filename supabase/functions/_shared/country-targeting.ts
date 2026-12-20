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

/**
 * Resolves `allowed_countries` into uppercase ISO-2 codes for DB filtering.
 * Returns:
 *   - `null` when the task is global / unrestricted (all countries allowed).
 *   - `string[]` (possibly empty if entries were unrecognized) when restricted.
 */
export function resolveAllowedCountryCodes(allowedCountries: unknown): string[] | null {
  const cleaned = normalizeEntries(allowedCountries);
  if (cleaned.length === 0) return null;

  const lowerList = cleaned.map((c) => c.toLowerCase());
  if (lowerList.some((c) => GLOBAL_TOKENS.has(c))) {
    return null;
  }

  const codes = new Set<string>();
  for (const item of lowerList) {
    const continentCodes = CONTINENT_COUNTRY_CODES[item];
    if (continentCodes) {
      for (const c of continentCodes) codes.add(c);
      continue;
    }

    const alias = COUNTRY_ALIASES[item];
    if (alias) {
      codes.add(alias);
      continue;
    }

    if (/^[a-z]{2}$/i.test(item)) {
      codes.add(item.toUpperCase());
      continue;
    }

    const byName = COUNTRY_NAME_TO_ISO.get(item);
    if (byName) {
      codes.add(byName);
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
  if (!/^[A-Z]{2}$/.test(code)) {
    return Boolean(options?.failOpen);
  }

  return targetCodes.includes(code);
}

export function formatAllowedCountriesLabel(allowedCountries: unknown): string | null {
  const cleaned = normalizeEntries(allowedCountries);
  if (cleaned.length === 0) return null;
  if (cleaned.some((c) => GLOBAL_TOKENS.has(c.toLowerCase()))) return null;

  if (cleaned.length <= 4) {
    return cleaned
      .map((c) => (/^[a-z]{2}$/i.test(c) ? c.toUpperCase() : c))
      .join(", ");
  }

  const preview = cleaned
    .slice(0, 3)
    .map((c) => (/^[a-z]{2}$/i.test(c) ? c.toUpperCase() : c))
    .join(", ");
  return `${preview} +${cleaned.length - 3} more`;
}
