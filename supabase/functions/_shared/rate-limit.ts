// supabase/functions/_shared/rate-limit.ts
// Dual-layer distributed and in-memory rate limiting for Supabase Edge Functions

const MAX_MEMORY_ENTRIES = 20000;
const memoryStore = new Map<string, { count: number; resetTime: number }>();

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  resetTime?: number;
}

function isValidIpLiteral(ip: string): boolean {
  return /^[a-fA-F0-9.:]{3,45}$/.test(ip) && !ip.includes("..");
}

function isPrivateOrLoopbackIp(ip: string): boolean {
  const lower = ip.toLowerCase().trim();
  if (
    lower === "::" ||
    lower === "::1" ||
    lower === "0:0:0:0:0:0:0:1" ||
    lower === "0:0:0:0:0:0:0:0" ||
    lower.startsWith("fc") ||
    lower.startsWith("fd") ||
    lower.startsWith("fe80:")
  ) {
    return true;
  }
  const normalized = lower.startsWith("::ffff:") ? lower.slice(7) : lower;
  const m = /^(\d{1,3})\.(\d{1,3})\.\d{1,3}\.\d{1,3}$/.exec(normalized);
  if (!m) return false;
  const a = Number(m[1]);
  const b = Number(m[2]);
  return (
    a === 10 ||
    a === 127 ||
    a === 0 ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 100 && b >= 64 && b <= 127)
  );
}

/**
 * Extracts and sanitizes client IP prioritizing edge-set single-IP headers,
 * and scanning X-Forwarded-For from rightmost hop to defeat client spoofing.
 */
export function getClientIp(req: Request): string {
  const cfIp = req.headers.get('cf-connecting-ip')?.trim();
  if (cfIp && isValidIpLiteral(cfIp) && !isPrivateOrLoopbackIp(cfIp)) {
    return cfIp;
  }

  const xff = req.headers.get('x-forwarded-for');
  if (xff) {
    const hops = xff.split(',').map((s) => s.trim()).filter((h) => Boolean(h) && isValidIpLiteral(h));
    for (let i = hops.length - 1; i >= 0; i--) {
      if (!isPrivateOrLoopbackIp(hops[i])) {
        return hops[i];
      }
    }
    if (hops.length > 0) {
      return hops[hops.length - 1];
    }
  }
  return 'unknown';
}

/**
 * Fast in-memory L1 sliding-window rate limit
 */
export function checkRateLimit(
  key: string,
  maxRequests = 30,
  windowMs = 60000
): RateLimitResult {
  const now = Date.now();
  const record = memoryStore.get(key);

  if (!record || now > record.resetTime) {
    if (memoryStore.size >= MAX_MEMORY_ENTRIES && !memoryStore.has(key)) {
      for (const [k, v] of memoryStore.entries()) {
        if (now > v.resetTime) {
          memoryStore.delete(k);
        }
      }
      if (memoryStore.size >= MAX_MEMORY_ENTRIES) {
        const oldestKey = memoryStore.keys().next().value;
        if (oldestKey !== undefined) {
          memoryStore.delete(oldestKey);
        }
      }
    }
    memoryStore.set(key, { count: 1, resetTime: now + windowMs });
    return { allowed: true, remaining: maxRequests - 1, resetTime: now + windowMs };
  }

  if (record.count >= maxRequests) {
    return { allowed: false, remaining: 0, resetTime: record.resetTime };
  }

  record.count += 1;
  return { allowed: true, remaining: maxRequests - record.count, resetTime: record.resetTime };
}

/**
 * Distributed L2 PostgreSQL rate limit check
 * Coordinates rate limits across all distributed Edge Function instances and regions
 */
export async function checkDistributedRateLimit(
  supabaseClient: any,
  key: string,
  maxRequests = 30,
  windowSeconds = 60
): Promise<RateLimitResult> {
  // First run fast L1 check
  const localCheck = checkRateLimit(key, maxRequests, windowSeconds * 1000);
  if (!localCheck.allowed) {
    return localCheck;
  }

  try {
    const { data, error } = await supabaseClient.rpc('check_distributed_rate_limit', {
      p_key: key,
      p_max_requests: maxRequests,
      p_window_seconds: windowSeconds,
    });

    if (error || !data) {
      // Graceful fallback to L1 in-memory check if table or RPC is not reachable
      console.warn('[RATE_LIMIT_DB_FALLBACK]', error?.message || 'RPC returned no data');
      return localCheck;
    }

    return {
      allowed: Boolean(data.allowed),
      remaining: typeof data.remaining === 'number' ? data.remaining : 0,
    };
  } catch (err: any) {
    console.warn('[RATE_LIMIT_EXCEPTION_FALLBACK]', err.message);
    return localCheck;
  }
}

// Clean up stale in-memory records every 5 minutes
const rateLimitCleanupTimer = setInterval(() => {
  const now = Date.now();
  for (const [key, value] of memoryStore.entries()) {
    if (now > value.resetTime) {
      memoryStore.delete(key);
    }
  }
}, 300000);
if (typeof (rateLimitCleanupTimer as any)?.unref === "function") {
  (rateLimitCleanupTimer as any).unref();
}
