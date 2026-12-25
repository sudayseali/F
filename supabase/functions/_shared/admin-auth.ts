// supabase/functions/_shared/admin-auth.ts
// Strict administrator authentication & authorization verification

import * as jose from 'https://esm.sh/jose@4.15.9';
import { AppError } from './errors.ts';
import { AdminRole, AdminPermission, hasPermission } from './permissions.ts';
import { isValidUuid } from './validation.ts';
import { getSupabaseAdmin } from './supabase-admin.ts';
import {
  AdminSessionPolicy,
  DEFAULT_ADMIN_SESSION_POLICY,
  evaluateSessionActivity,
  normalizeSessionPolicySafe,
  resolveIdleTimeoutMinutes,
  sanitizeSessionId,
} from './admin-session-policy.ts';

export interface VerifiedAdmin {
  id: string;
  authUserId: string;
  email: string;
  role: AdminRole;
  fullName?: string;
  aal: string;
  sessionId?: string;
  idleTimeoutMinutes: number;
}

export interface VerifyAdminOptions {
  touchActivity?: boolean;
}

const SESSION_POLICY_CACHE_TTL_MS = 30_000;
let cachedSessionPolicy: AdminSessionPolicy | null = null;
let cachedSessionPolicyAt = 0;

export function invalidateAdminSessionPolicyCache(): void {
  cachedSessionPolicy = null;
  cachedSessionPolicyAt = 0;
}

export async function getAdminSessionPolicy(
  supabaseAdmin = getSupabaseAdmin(),
): Promise<AdminSessionPolicy> {
  const now = Date.now();
  if (cachedSessionPolicy && now - cachedSessionPolicyAt < SESSION_POLICY_CACHE_TTL_MS) {
    return cachedSessionPolicy;
  }
  try {
    const { data, error } = await supabaseAdmin
      .from('app_settings')
      .select('value')
      .eq('key', 'admin_session_policy')
      .maybeSingle();

    if (error || !data?.value) {
      cachedSessionPolicy = { ...DEFAULT_ADMIN_SESSION_POLICY, role_overrides: {} };
    } else {
      cachedSessionPolicy = normalizeSessionPolicySafe(data.value);
    }
    cachedSessionPolicyAt = now;
    return cachedSessionPolicy;
  } catch {
    return { ...DEFAULT_ADMIN_SESSION_POLICY, role_overrides: {} };
  }
}

function extractVerifiedTokenClaim(token: string, claim: string): string {
  try {
    const decoded = jose.decodeJwt(token);
    return String(decoded[claim] || '').trim();
  } catch {
    return '';
  }
}

function extractVerifiedTokenAal(token: string): string {
  return extractVerifiedTokenClaim(token, 'aal').toLowerCase();
}

const ASYMMETRIC_ALGS = new Set(['ES256', 'RS256', 'EdDSA']);
let cachedJwksUrl = '';
let cachedJwks: ReturnType<typeof jose.createRemoteJWKSet> | null = null;

function getSupabaseJwks(supabaseUrl: string) {
  const jwksUrl = `${supabaseUrl.replace(/\/$/, '')}/auth/v1/.well-known/jwks.json`;
  if (!cachedJwks || cachedJwksUrl !== jwksUrl) {
    cachedJwksUrl = jwksUrl;
    cachedJwks = jose.createRemoteJWKSet(new URL(jwksUrl));
  }
  return cachedJwks;
}

/**
 * Validates request Bearer JWT and checks administrator database authorization
 * @param req Incoming HTTP Request
 * @param requiredPermission Optional specific permission to enforce
 */
export async function verifyAdminRequest(
  req: Request,
  requiredPermission?: AdminPermission,
  options?: VerifyAdminOptions,
): Promise<VerifiedAdmin> {
  const authHeader = req.headers.get('Authorization') || req.headers.get('authorization');

  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    throw new AppError('Unauthorized: Missing or malformed Authorization Bearer header.', 401, 'UNAUTHORIZED');
  }

  const token = authHeader.replace(/^Bearer\s+/i, '').trim();
  const SUPABASE_URL = Deno.env.get('SUPABASE_URL');
  // Security boundary: Admin HS256 JWTs must verify ONLY against SUPABASE_JWT_SECRET
  // (or authoritative GoTrue getUser() fallback), never against custom Telegram JWT_SECRET.
  const supabaseJwtSecret = (Deno.env.get('SUPABASE_JWT_SECRET') || '').trim();
  const hsSecrets = supabaseJwtSecret ? [supabaseJwtSecret] : [];

  if (!SUPABASE_URL) {
    throw new AppError('Server configuration missing for authentication.', 500, 'CONFIG_ERROR');
  }

  const supabaseAdmin = getSupabaseAdmin();

  // 1. Inspect JWT algorithm safely (reject 'none' and algorithm confusion)
  let alg = '';
  try {
    const header = jose.decodeProtectedHeader(token);
    alg = String(header.alg || '').trim();
  } catch {
    throw new AppError('Invalid or expired administrator session: Malformed token header.', 401, 'INVALID_TOKEN');
  }

  if (alg !== 'HS256' && !ASYMMETRIC_ALGS.has(alg)) {
    throw new AppError(`Invalid or expired administrator session: Unsupported algorithm '${alg || 'unknown'}'.`, 401, 'INVALID_TOKEN');
  }

  // 2. Cryptographic JWT Verification (Asymmetric JWKS for ES256/RS256/EdDSA, Secret for HS256, GoTrue fallback for managed keys)
  let authUserId: string | undefined;
  let tokenEmail = '';
  let tokenAal = '';
  let tokenSessionId = '';

  if (ASYMMETRIC_ALGS.has(alg)) {
    try {
      const jwks = getSupabaseJwks(SUPABASE_URL);
      const { payload } = await jose.jwtVerify(token, jwks, {
        algorithms: [alg],
        audience: 'authenticated',
      });
      authUserId = payload.sub;
      tokenEmail = String(payload.email || '');
      tokenAal = String(payload.aal || '').trim().toLowerCase();
      tokenSessionId = sanitizeSessionId(payload.session_id);
    } catch (jwksErr: any) {
      // Fallback to authoritative GoTrue verification (handles key rotation / custom auth domains)
      const { data: userData, error: userErr } = await supabaseAdmin.auth.getUser(token);
      if (userErr || !userData?.user) {
        throw new AppError(
          `Invalid or expired administrator session: ${jwksErr?.message || userErr?.message || 'Verification failed'}`,
          401,
          'INVALID_TOKEN'
        );
      }
      authUserId = userData.user.id;
      tokenEmail = String(userData.user.email || '');
      tokenAal = extractVerifiedTokenAal(token);
      tokenSessionId = sanitizeSessionId(extractVerifiedTokenClaim(token, 'session_id'));
    }
  } else {
    let verified = false;
    let lastErr: any = null;
    for (const rawSecret of hsSecrets) {
      try {
        const secret = new TextEncoder().encode(rawSecret);
        const { payload } = await jose.jwtVerify(token, secret, {
          algorithms: ['HS256'],
          audience: 'authenticated',
        });
        authUserId = payload.sub;
        tokenEmail = String(payload.email || '');
        tokenAal = String(payload.aal || '').trim().toLowerCase();
        tokenSessionId = sanitizeSessionId(payload.session_id);
        verified = true;
        break;
      } catch (err: any) {
        lastErr = err;
      }
    }

    if (!verified) {
      // If JWT_SECRET was customized for Telegram tokens while Supabase Auth uses its managed HS256 key, verify via GoTrue
      const { data: userData, error: userErr } = await supabaseAdmin.auth.getUser(token);
      if (userErr || !userData?.user) {
        throw new AppError(
          `Invalid or expired administrator session: ${lastErr?.message || userErr?.message || 'Verification failed'}`,
          401,
          'INVALID_TOKEN'
        );
      }
      authUserId = userData.user.id;
      tokenEmail = String(userData.user.email || '');
      tokenAal = extractVerifiedTokenAal(token);
      tokenSessionId = sanitizeSessionId(extractVerifiedTokenClaim(token, 'session_id'));
    }
  }

  if (!authUserId || !isValidUuid(authUserId)) {
    throw new AppError('Token subject identifier is missing or invalid.', 401, 'INVALID_TOKEN');
  }

  // Explicitly reject standard Telegram user tokens from accessing admin routes
  if (tokenEmail.endsWith('@telegram.local')) {
    throw new AppError('Forbidden: Standard Telegram user credentials cannot access administrator endpoints.', 403, 'FORBIDDEN_USER_TOKEN');
  }

  // 3. Query Database for Administrator Record by verified Auth User ID
  // Security rule: NEVER fallback to unverified email lookups

  let hasSessionActivityColumn = true;
  let { data: adminRecord, error: dbError } = await supabaseAdmin
    .from('admin_users')
    .select('id, auth_user_id, email, role, status, full_name, session_activity')
    .or(`auth_user_id.eq.${authUserId},id.eq.${authUserId}`)
    .maybeSingle();

  // Backward-compatible fallback if migration adding session_activity has not run yet on live DB
  if (
    dbError &&
    (dbError.code === '42703' ||
      dbError.code === 'PGRST204' ||
      String(dbError.message || '').includes('session_activity'))
  ) {
    hasSessionActivityColumn = false;
    const fallback = await supabaseAdmin
      .from('admin_users')
      .select('id, auth_user_id, email, role, status, full_name')
      .or(`auth_user_id.eq.${authUserId},id.eq.${authUserId}`)
      .maybeSingle();
    adminRecord = fallback.data as any;
    dbError = fallback.error;
  }

  if (dbError) {
    console.error('[ADMIN_AUTH_DB_ERROR]', dbError);
    throw new AppError('Database error validating administrator credentials.', 500, 'DB_ERROR');
  }

  if (!adminRecord) {
    throw new AppError('Access Denied: You do not have administrator privileges.', 403, 'FORBIDDEN_NOT_ADMIN');
  }

  // Verify administrator status is active (reject suspended or revoked admins)
  if (adminRecord.status !== 'active') {
    throw new AppError('Access Denied: Administrator account is suspended or revoked.', 403, 'FORBIDDEN_INACTIVE_ADMIN');
  }

  const role = (adminRecord.role || 'moderator') as AdminRole;

  // 4. Enforce server-side MFA (AAL2) verification
  // - Always required for super_admin
  // - Always required when ADMIN_REQUIRE_AAL2_ALL=true
  // - Always required for any admin role that has a verified MFA factor enrolled
  // - Fails closed if factor lookup errors
  if (tokenAal !== 'aal2') {
    const requireAllAal2 = (Deno.env.get('ADMIN_REQUIRE_AAL2_ALL') || '').trim().toLowerCase() === 'true';

    if (requireAllAal2 || role === 'super_admin') {
      throw new AppError(
        'Access Denied: Two-factor authentication (AAL2) verification is required.',
        403,
        'FORBIDDEN_MFA_REQUIRED'
      );
    }

    try {
      const { data: mfaData, error: mfaErr } = await supabaseAdmin.auth.admin.mfa.listFactors({
        userId: authUserId,
      });

      if (mfaErr) {
        console.error('[ADMIN_AUTH_MFA_LOOKUP_ERROR]', mfaErr);
        throw new AppError(
          'Access Denied: Unable to verify administrator MFA assurance status.',
          403,
          'FORBIDDEN_MFA_REQUIRED'
        );
      }

      const factors = Array.isArray(mfaData?.factors) ? mfaData.factors : [];
      const hasVerifiedFactor = factors.some((f: any) => f?.status === 'verified');

      if (hasVerifiedFactor) {
        throw new AppError(
          'Access Denied: Two-factor authentication (AAL2) verification is required for your account.',
          403,
          'FORBIDDEN_MFA_REQUIRED'
        );
      }
    } catch (err) {
      if (err instanceof AppError) {
        throw err;
      }
      console.error('[ADMIN_AUTH_MFA_CHECK_ERROR]', err);
      throw new AppError(
        'Access Denied: Unable to verify administrator MFA assurance status.',
        403,
        'FORBIDDEN_MFA_REQUIRED'
      );
    }
  }

  // 5. Enforce Configurable Server-Side Idle Session Timeout (per-role)
  const sessionPolicy = await getAdminSessionPolicy(supabaseAdmin);
  const idleTimeoutMinutes = resolveIdleTimeoutMinutes(role, sessionPolicy);

  if (hasSessionActivityColumn && tokenSessionId) {
    const evalResult = evaluateSessionActivity(
      (adminRecord as any).session_activity,
      tokenSessionId,
      Date.now(),
      idleTimeoutMinutes,
      options?.touchActivity !== false,
    );

    if (evalResult.expired) {
      throw new AppError(
        `Session expired after ${idleTimeoutMinutes} minutes of inactivity. Please sign in again.`,
        401,
        'SESSION_IDLE_TIMEOUT',
      );
    }

    if (evalResult.shouldPersist) {
      const { error: updateActivityErr } = await supabaseAdmin
        .from('admin_users')
        .update({ session_activity: evalResult.nextMap })
        .eq('id', adminRecord.id);
      if (updateActivityErr) {
        console.error('[ADMIN_SESSION_ACTIVITY_UPDATE_ERROR]', updateActivityErr);
      }
    }
  }

  // 6. Enforce Specific Server-Side Permission
  if (requiredPermission && !hasPermission(role, requiredPermission)) {
    throw new AppError(
      `Permission Denied: Your administrator role (${role}) lacks the required '${requiredPermission}' privilege.`,
      403,
      'FORBIDDEN_INSUFFICIENT_PERMISSIONS'
    );
  }

  return {
    id: adminRecord.id,
    authUserId: adminRecord.auth_user_id || authUserId,
    email: adminRecord.email,
    role,
    fullName: adminRecord.full_name,
    aal: tokenAal,
    sessionId: tokenSessionId || undefined,
    idleTimeoutMinutes,
  };
}
