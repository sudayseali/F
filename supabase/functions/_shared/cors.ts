// Strict CORS allowlist for Payvora Telegram WebApp and production frontend.
const DEFAULT_ALLOWED_ORIGINS = [
  'https://web.telegram.org',
  'https://webk.telegram.org',
  'https://webz.telegram.org',
  'https://t.me',
  'https://payvora-tan.vercel.app',
  'https://f-ozuz8j4yk-guul-s-projects.vercel.app',
  'https://f-qwy8lo3e9-guul-s-projects.vercel.app',
  'https://f-guul-s-projects.vercel.app',
  'https://f-steel-eight.vercel.app',
  'http://localhost:3000',
  'http://localhost:5173',
  'http://127.0.0.1:3000',
];

export function isOriginAllowed(origin: string | null): boolean {
  if (!origin) return false;
  const normalized = origin.trim().replace(/\/$/, '').toLowerCase();

  // Reject opaque 'null' origins (e.g., sandboxed iframe cross-origin abuse)
  if (normalized === 'null') return false;

  const frontendUrl = (Deno.env.get('FRONTEND_URL') || '').trim().replace(/\/$/, '').toLowerCase();
  const envOrigins = (Deno.env.get('ALLOWED_ORIGINS') || '')
    .split(',')
    .map((value) => value.trim().replace(/\/$/, '').toLowerCase())
    .filter(Boolean);
  const adminOrigins = (Deno.env.get('ADMIN_ALLOWED_ORIGINS') ?? '')
    .split(',')
    .map((origin) => origin.trim().replace(/\/$/, '').toLowerCase())
    .filter(Boolean);

  if (
    DEFAULT_ALLOWED_ORIGINS.includes(normalized) ||
    envOrigins.includes(normalized) ||
    adminOrigins.includes(normalized) ||
    (frontendUrl && normalized === frontendUrl)
  ) {
    return true;
  }

  // Only allow local development hosts and Payvora's own AI Studio preview origins
  try {
    const url = new URL(normalized);
    const host = url.hostname;
    const configuredAppletIds = (Deno.env.get('ALLOWED_AISTUDIO_APPLET_IDS') || '6ubfwgaqyjrl5xcwok4d43')
      .split(',')
      .map((id) => id.trim().toLowerCase())
      .filter((id) => /^[a-z0-9]{10,40}$/.test(id));
    const matchesPayvoraAiStudio = configuredAppletIds.some((appletId) =>
      new RegExp(`^ais-(dev|pre)-${appletId}-[a-z0-9-]+\\.[a-z0-9-]+\\.run\\.app$`, 'i').test(host)
    );
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      matchesPayvoraAiStudio
    ) {
      return true;
    }
  } catch {
    // Malformed url
  }

  return false;
}

export function getCorsHeaders(req?: Request): Record<string, string> {
  const origin = req?.headers.get('Origin') || req?.headers.get('origin');
  const allowed = origin ? isOriginAllowed(origin) : false;
  const headers: Record<string, string> = {
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-telegram-init-data',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Max-Age': '86400',
    'Vary': 'Origin',
  };
  if (origin && allowed) {
    headers['Access-Control-Allow-Origin'] = origin;
  }
  return headers;
}

export const corsHeaders: Record<string, string> = {
  'Access-Control-Allow-Origin': 'https://payvora-tan.vercel.app',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-telegram-init-data',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Max-Age': '86400',
  'Vary': 'Origin',
};

export function handleCors(req: Request): Response | null {
  const origin = req.headers.get('Origin') || req.headers.get('origin');
  if (origin && !isOriginAllowed(origin)) {
    return new Response(JSON.stringify({ success: false, error: 'Origin not allowed', code: 'CORS_ORIGIN_DENIED' }), {
      status: 403,
      headers: { 'Content-Type': 'application/json', 'Vary': 'Origin' },
    });
  }
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: getCorsHeaders(req) });
  }
  return null;
}
