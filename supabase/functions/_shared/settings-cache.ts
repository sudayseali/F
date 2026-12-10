// supabase/functions/_shared/settings-cache.ts
// Safe isolate-level short-TTL cache & single-flight deduplication for public/operational app_settings
// NEVER stores per-user balances, suspension state, or session revocation tokens.

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

const DEFAULT_SETTINGS_TTL_MS = 45_000;
const MAX_FLIGHT_ENTRIES = 500;

// Scoped by client object reference so singleton production clients share caches across requests,
// while isolated unit-test mock clients never collide.
const clientSettingsCaches = new WeakMap<object, Map<string, CacheEntry<any>>>();
const clientInflightSettings = new WeakMap<object, Map<string, Promise<any>>>();
const sharedFlightCache = new Map<string, CacheEntry<any>>();
const sharedInflight = new Map<string, Promise<any>>();

function getClientMap<V>(wm: WeakMap<object, Map<string, V>>, client: object): Map<string, V> {
  let m = wm.get(client);
  if (!m) {
    m = new Map<string, V>();
    wm.set(client, m);
  }
  return m;
}

export async function getCachedSettings(
  supabaseAdmin: any,
  keys: string[],
  ttlMs = DEFAULT_SETTINGS_TTL_MS
): Promise<Map<string, any>> {
  const result = new Map<string, any>();
  if (!supabaseAdmin || typeof supabaseAdmin !== "object" || keys.length === 0) {
    return result;
  }

  const now = Date.now();
  const cache = getClientMap<CacheEntry<any>>(clientSettingsCaches, supabaseAdmin);
  const missingKeys: string[] = [];

  for (const key of keys) {
    const hit = cache.get(key);
    if (hit && now < hit.expiresAt) {
      result.set(key, hit.value);
    } else {
      missingKeys.push(key);
    }
  }

  if (missingKeys.length === 0) {
    return result;
  }

  const sortedMissing = [...new Set(missingKeys)].sort();
  const flightKey = sortedMissing.join("|");
  const inflightMap = getClientMap<Promise<Map<string, any>>>(clientInflightSettings, supabaseAdmin);

  let promise = inflightMap.get(flightKey);
  if (!promise) {
    promise = (async () => {
      const fetched = new Map<string, any>();
      try {
        const { data, error } = await supabaseAdmin
          .from("app_settings")
          .select("key, value")
          .in("key", sortedMissing);

        if (!error && Array.isArray(data)) {
          const foundKeys = new Set<string>();
          const exp = Date.now() + ttlMs;
          for (const row of data) {
            if (row?.key) {
              foundKeys.add(row.key);
              cache.set(row.key, { value: row.value, expiresAt: exp });
              fetched.set(row.key, row.value);
            }
          }
          // Cache misses briefly (15s) to prevent stampedes on unseeded optional keys
          const missExp = Date.now() + Math.min(ttlMs, 15_000);
          for (const k of sortedMissing) {
            if (!foundKeys.has(k)) {
              cache.set(k, { value: null, expiresAt: missExp });
              fetched.set(k, null);
            }
          }
        }
      } catch {
        // Non-fatal fallback; return empty map for uncached keys
      } finally {
        inflightMap.delete(flightKey);
      }
      return fetched;
    })();
    inflightMap.set(flightKey, promise);
  }

  const loaded = await promise;
  for (const [k, v] of loaded.entries()) {
    result.set(k, v);
  }
  return result;
}

export async function getCachedSetting(
  supabaseAdmin: any,
  key: string,
  ttlMs = DEFAULT_SETTINGS_TTL_MS
): Promise<any> {
  const map = await getCachedSettings(supabaseAdmin, [key], ttlMs);
  return map.get(key) ?? null;
}

export async function singleFlight<T>(
  cacheKey: string,
  ttlMs: number,
  loader: () => Promise<T>
): Promise<T> {
  const now = Date.now();
  const cached = sharedFlightCache.get(cacheKey);
  if (cached && now < cached.expiresAt) {
    return cached.value as T;
  }

  const inflight = sharedInflight.get(cacheKey);
  if (inflight) {
    return (await inflight) as T;
  }

  const p = (async () => {
    try {
      const value = await loader();
      if (sharedFlightCache.size >= MAX_FLIGHT_ENTRIES && !sharedFlightCache.has(cacheKey)) {
        const t = Date.now();
        for (const [k, v] of sharedFlightCache.entries()) {
          if (v.expiresAt <= t) sharedFlightCache.delete(k);
        }
        if (sharedFlightCache.size >= MAX_FLIGHT_ENTRIES) {
          const oldest = sharedFlightCache.keys().next().value;
          if (oldest !== undefined) sharedFlightCache.delete(oldest);
        }
      }
      sharedFlightCache.set(cacheKey, { value, expiresAt: Date.now() + ttlMs });
      return value;
    } finally {
      sharedInflight.delete(cacheKey);
    }
  })();

  sharedInflight.set(cacheKey, p);
  return await p;
}

export function clearSharedFlightCaches(): void {
  sharedFlightCache.clear();
  sharedInflight.clear();
}
