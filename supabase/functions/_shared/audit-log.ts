// supabase/functions/_shared/audit-log.ts
// Centralized security & financial audit logging

import { tryGetSupabaseAdmin } from './supabase-admin.ts';

export interface AuditLogEntry {
  actorId?: string;
  actorType: 'admin' | 'user' | 'system' | 'offerwall' | 'advertiser' | 'payment';
  action: string;
  targetType?: string;
  targetId?: string;
  details?: Record<string, any>;
  ipAddress?: string;
}

export async function logAuditEvent(entry: AuditLogEntry): Promise<void> {
  const supabase = tryGetSupabaseAdmin();
  if (!supabase) return;

  try {
    const { error } = await supabase.from('audit_logs').insert({
      actor_id: entry.actorId || null,
      actor_type: entry.actorType,
      action: entry.action,
      target_type: entry.targetType || null,
      target_id: entry.targetId || null,
      details: entry.details || {},
      ip_address: entry.ipAddress || null,
      created_at: new Date().toISOString(),
    });
    if (error) {
      console.warn('[AUDIT_LOG_WARN]', {
        action: entry.action,
        code: error.code ?? null,
        message: error.message ?? 'Audit insert error',
      });
    }
  } catch (err) {
    console.error('[AUDIT_LOG_FAILURE]', err);
  }
}
