// supabase/functions/_shared/auth.ts
// Standard user JWT authentication verification + scoped suspended-support verification

import * as jose from 'https://esm.sh/jose@4.15.9';
import { AppError } from './errors.ts';
import { getSupabaseAdmin } from './supabase-admin.ts';

export interface VerifiedUser {
  id: string; // Internal UUID
  telegramId?: number;
  walletBalance?: number;
  status?: string;
  suspensionType?: string | null;
  suspensionCaseId?: string | null;
  suspensionReason?: string | null;
  suspensionNotes?: string | null;
  suspendedAt?: string | null;
  suspendedUntil?: string | null;
  suspensionAppealAllowed?: boolean;
  isSuspendedSupport?: boolean;
}

function parseBearerToken(req: Request): { token: string; jwtSecret: string } {
  const authHeader = req.headers.get('Authorization') || req.headers.get('authorization');

  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    throw new AppError('Unauthorized: Missing or malformed Authorization header', 401, 'UNAUTHORIZED');
  }

  const token = authHeader.replace(/^Bearer\s+/i, '').trim();
  const jwtSecret =
    Deno.env.get('JWT_SECRET') ||
    Deno.env.get('SUPABASE_JWT_SECRET') ||
    Deno.env.get('CUSTOM_JWT_SECRET') ||
    '';

  if (!jwtSecret) {
    throw new AppError('Server configuration missing for authentication', 500, 'CONFIG_ERROR');
  }

  return { token, jwtSecret };
}

export async function verifyUserRequest(req: Request): Promise<VerifiedUser> {
  const { token, jwtSecret } = parseBearerToken(req);

  let payload: jose.JWTPayload;
  try {
    const secret = new TextEncoder().encode(jwtSecret);
    const { payload: verifiedPayload } = await jose.jwtVerify(token, secret, {
      algorithms: ['HS256'],
      audience: 'authenticated',
    });
    payload = verifiedPayload;
  } catch {
    throw new AppError('Invalid or expired session.', 401, 'INVALID_SESSION');
  }

  if (payload.role !== 'authenticated') {
    throw new AppError('Invalid token role', 401, 'INVALID_SESSION');
  }

  const userId = payload.sub;
  if (!userId || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(userId)) {
    throw new AppError('Invalid token subject', 401, 'INVALID_SESSION');
  }

  const supabaseAdmin = getSupabaseAdmin();
  let user: any = null;
  let userError: any = null;

  const primaryRes = await supabaseAdmin
    .from('users')
    .select('id, telegram_id, wallet_balance, status, token_version')
    .eq('id', userId)
    .maybeSingle();

  if (primaryRes.error && /token_version/i.test(String(primaryRes.error.message || ''))) {
    console.warn('[AUTH_TOKEN_VERSION_COL_MISSING] Falling back without token_version column check; apply latest migrations.');
    const fallbackRes = await supabaseAdmin
      .from('users')
      .select('id, telegram_id, wallet_balance, status')
      .eq('id', userId)
      .maybeSingle();
    user = fallbackRes.data;
    userError = fallbackRes.error;
  } else {
    user = primaryRes.data;
    userError = primaryRes.error;
  }

  if (userError || !user) {
    throw new AppError('User account not found', 404, 'USER_NOT_FOUND');
  }

  if (user.status === 'suspended' || user.status === 'under_review') {
    throw new AppError('Account is suspended. Please contact support.', 403, 'ACCOUNT_SUSPENDED');
  }

  if (user.token_version !== undefined && user.token_version !== null) {
    if (payload.tv === undefined || payload.tv === null || Number(payload.tv) !== Number(user.token_version)) {
      throw new AppError('Session has been revoked. Please reopen Payvora.', 401, 'INVALID_SESSION');
    }
  }

  return {
    id: user.id,
    telegramId: user.telegram_id,
    walletBalance: Number(user.wallet_balance || 0),
    status: user.status,
  };
}

// Scoped authentication strictly for suspended / under_review accounts accessing their own Support & Appeal tickets
export async function verifySuspendedSupportRequest(req: Request): Promise<VerifiedUser> {
  const { token, jwtSecret } = parseBearerToken(req);

  let payload: jose.JWTPayload;
  try {
    const secret = new TextEncoder().encode(jwtSecret);
    const { payload: verifiedPayload } = await jose.jwtVerify(token, secret, {
      algorithms: ['HS256'],
      audience: 'payvora_suspended_support',
    });
    payload = verifiedPayload;
  } catch {
    throw new AppError('Invalid or expired support session.', 401, 'INVALID_SESSION');
  }

  if (payload.role !== 'suspended_support') {
    throw new AppError('Invalid support token role', 401, 'INVALID_SESSION');
  }

  const userId = payload.sub;
  if (!userId || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(userId)) {
    throw new AppError('Invalid token subject', 401, 'INVALID_SESSION');
  }

  const supabaseAdmin = getSupabaseAdmin();
  let user: any = null;
  let userError: any = null;

  const fullRes = await supabaseAdmin
    .from('users')
    .select(
      'id, telegram_id, wallet_balance, status, token_version, suspension_type, suspension_reason, suspension_case_id, suspended_at, suspended_until, suspension_appeal_allowed, suspension_notes'
    )
    .eq('id', userId)
    .maybeSingle();

  if (fullRes.error && /column .* does not exist|could not find the/i.test(String(fullRes.error.message || ''))) {
    const fallbackRes = await supabaseAdmin
      .from('users')
      .select('id, telegram_id, wallet_balance, status, token_version')
      .eq('id', userId)
      .maybeSingle();
    user = fallbackRes.data;
    userError = fallbackRes.error;
  } else {
    user = fullRes.data;
    userError = fullRes.error;
  }

  if (userError || !user) {
    throw new AppError('User account not found', 404, 'USER_NOT_FOUND');
  }

  if (user.status !== 'suspended' && user.status !== 'under_review') {
    throw new AppError('Support session is no longer valid. Please reopen Payvora.', 401, 'INVALID_SESSION');
  }

  if (user.token_version !== undefined && user.token_version !== null) {
    if (payload.tv === undefined || payload.tv === null || Number(payload.tv) !== Number(user.token_version)) {
      throw new AppError('Support session expired. Please reopen Payvora.', 401, 'INVALID_SESSION');
    }
  }

  const fallbackCaseId = `PV-${String(user.id || '').replace(/-/g, '').slice(0, 5).toUpperCase() || '00000'}`;

  return {
    id: user.id,
    telegramId: user.telegram_id,
    walletBalance: Number(user.wallet_balance || 0),
    status: user.status,
    suspensionType: user.suspension_type || (user.status === 'under_review' ? 'under_review' : user.suspended_until ? 'temporary' : 'permanent'),
    suspensionCaseId: user.suspension_case_id || fallbackCaseId,
    suspensionReason: user.suspension_reason || null,
    suspensionNotes: user.suspension_notes || null,
    suspendedAt: user.suspended_at || null,
    suspendedUntil: user.suspended_until || null,
    suspensionAppealAllowed: user.suspension_appeal_allowed !== false,
    isSuspendedSupport: true,
  };
}
