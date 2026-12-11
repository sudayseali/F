// supabase/functions/auth/index.ts
// Secure Telegram WebApp Authentication, Referral Attribution, Channel Gate & Session Edge Function

import * as jose from "https://esm.sh/jose@4.15.9";
import { handleCors } from "../_shared/cors.ts";
import { verifyTelegramInitData } from "../_shared/telegram-verification.ts";
import { checkTelegramChannelMembership } from "../_shared/channel-check.ts";
import { checkDistributedRateLimit, getClientIp } from "../_shared/rate-limit.ts";
import { errorResponse, successResponse, AppError } from "../_shared/errors.ts";
import { logAuditEvent } from "../_shared/audit-log.ts";
import { sendUserAlert } from "../_shared/alerts.ts";
import { enforceVpnPolicy } from "../_shared/vpn-check.ts";
import { isSupportedBotLang, resolveBotLanguage } from "../_shared/bot-i18n.ts";
import { getSupabaseAdmin } from "../_shared/supabase-admin.ts";
import { getCachedSetting, getCachedSettings } from "../_shared/settings-cache.ts";

function isMissingColumnError(err: any, columnName?: string): boolean {
  if (!err || typeof err !== "object") return false;
  const code = String(err.code || "");
  const msg = String(err.message || "");
  if (code === "42703" || code === "PGRST204") {
    return columnName ? msg.toLowerCase().includes(columnName.toLowerCase()) : true;
  }
  return columnName
    ? new RegExp(`column .*${columnName}.* does not exist|could not find the '${columnName}' column`, "i").test(msg)
    : /column .* does not exist|could not find the '.*' column/i.test(msg);
}

Deno.serve(async (req: Request) => {
  const cors = handleCors(req);
  if (cors) return cors;

  const clientIp = getClientIp(req);

  try {
    if (req.method !== "POST") {
      throw new AppError("Method Not Allowed", 405, "METHOD_NOT_ALLOWED");
    }

    const supabaseAdmin = getSupabaseAdmin();

    // Distributed Rate Limiting: CGNAT-safe 120 auth attempts per minute per IP
    const rate = await checkDistributedRateLimit(supabaseAdmin, `auth_ip_${clientIp}`, 120, 60);
    if (!rate.allowed) {
      throw new AppError("Too many authentication attempts. Please try again later.", 429, "RATE_LIMIT_EXCEEDED");
    }

    const BOT_TOKEN = (Deno.env.get("TELEGRAM_BOT_TOKEN") || "").trim().replace(/^["']|["']$/g, '').trim();
    const JWT_SECRET = (Deno.env.get("JWT_SECRET") || Deno.env.get("SUPABASE_JWT_SECRET") || Deno.env.get("CUSTOM_JWT_SECRET") || "").trim().replace(/^["']|["']$/g, '').trim();

    const body = await req.json().catch(() => ({}));
    const { initData, start_param, preferred_language: rawPreferredLanguage } = body;

    if (!initData) {
      throw new AppError("Missing required Telegram initData parameter.", 400, "MISSING_INIT_DATA");
    }

    if (!BOT_TOKEN) {
      throw new AppError("Server configuration error: TELEGRAM_BOT_TOKEN is not set.", 500, "CONFIG_ERROR");
    }

    if (!JWT_SECRET) {
      throw new AppError("Server configuration error: JWT_SECRET is not set.", 500, "CONFIG_ERROR");
    }

    // 1. Cryptographic HMAC-SHA256 Verification with Clock Tolerance & Replay Check
    const verification = await verifyTelegramInitData(initData, BOT_TOKEN);
    if (!verification.valid || !verification.user) {
      await logAuditEvent({
        actorType: "system",
        action: "auth_failed_invalid_signature",
        details: { error: verification.error, errorCode: verification.errorCode },
        ipAddress: clientIp,
      });
      throw new AppError(
        verification.error || "Unauthorized: Cryptographic signature verification failed.",
        401,
        verification.errorCode || "INVALID_SIGNATURE"
      );
    }

    const tgUser = verification.user;

    // Per-account distributed rate limit after cryptographic verification
    const userAuthRate = await checkDistributedRateLimit(supabaseAdmin, `auth_tg_${tgUser.id}`, 15, 60);
    if (!userAuthRate.allowed) {
      throw new AppError("Too many login attempts for this account. Please wait a minute.", 429, "RATE_LIMIT_EXCEEDED");
    }

    // 2. Lookup existing user by telegram_id (resilient if channel_joined / token_version / preferred_language migrations are pending)
    let hasChannelJoinedCol = true;
    let hasTokenVersionCol = true;
    let hasPreferredLangCol = true;
    let existingUser: any = null;

    const lookupRes = await supabaseAdmin
      .from("users")
      .select("id, status, channel_joined, token_version, preferred_language, wallet_balance, total_earned, total_withdrawn")
      .eq("telegram_id", tgUser.id)
      .maybeSingle();

    if (lookupRes.error) {
      if (isMissingColumnError(lookupRes.error)) {
        hasChannelJoinedCol = !isMissingColumnError(lookupRes.error, "channel_joined");
        hasTokenVersionCol = !isMissingColumnError(lookupRes.error, "token_version");
        hasPreferredLangCol = !isMissingColumnError(lookupRes.error, "preferred_language");
        const fallbackCols = [
          "id",
          "status",
          ...(hasChannelJoinedCol ? ["channel_joined"] : []),
          ...(hasTokenVersionCol ? ["token_version"] : []),
          ...(hasPreferredLangCol ? ["preferred_language"] : []),
          "wallet_balance",
          "total_earned",
          "total_withdrawn",
        ].join(", ");
        const fallbackLookup = await supabaseAdmin
          .from("users")
          .select(fallbackCols)
          .eq("telegram_id", tgUser.id)
          .maybeSingle();

        if (fallbackLookup.error) {
          // Last-resort minimal schema lookup
          const minimalLookup = await supabaseAdmin
            .from("users")
            .select("id")
            .eq("telegram_id", tgUser.id)
            .maybeSingle();
          if (minimalLookup.error) throw minimalLookup.error;
          existingUser = minimalLookup.data;
        } else {
          existingUser = fallbackLookup.data;
        }
      } else {
        throw lookupRes.error;
      }
    } else {
      existingUser = lookupRes.data;
    }

    const isNewUser = !existingUser;

    // Check account status if existing
    if (existingUser && existingUser.status === "suspended") {
      await logAuditEvent({
        actorId: existingUser.id,
        actorType: "user",
        action: "auth_attempt_suspended_user",
        details: { telegram_id: tgUser.id },
        ipAddress: clientIp,
      });
      throw new AppError("This account has been suspended. Please contact support.", 403, "ACCOUNT_SUSPENDED");
    }

    // 3. Upsert User Profile securely via Server Admin Client (resilient across schema versions)
    const seededBotLang = isSupportedBotLang(rawPreferredLanguage)
      ? rawPreferredLanguage.trim().toLowerCase()
      : null;
    const existingDbLang =
      hasPreferredLangCol && isSupportedBotLang(existingUser?.preferred_language)
        ? existingUser.preferred_language.trim().toLowerCase()
        : null;

    const upsertPayload: Record<string, unknown> = {
      telegram_id: tgUser.id,
      username: tgUser.username ?? null,
      first_name: tgUser.first_name ?? "Telegram User",
      last_name: tgUser.last_name ?? null,
      last_active_at: new Date().toISOString(),
      ...(hasPreferredLangCol && !existingDbLang && seededBotLang
        ? { preferred_language: seededBotLang }
        : {}),
    };

    const selectCols = [
      "id",
      "telegram_id",
      "username",
      "first_name",
      "last_name",
      "wallet_balance",
      "total_earned",
      "total_withdrawn",
      "status",
      ...(hasChannelJoinedCol ? ["channel_joined"] : []),
      ...(hasTokenVersionCol ? ["token_version"] : []),
      ...(hasPreferredLangCol ? ["preferred_language"] : []),
      "created_at",
    ].join(", ");

    let userRow: any = null;
    const upsertRes = await supabaseAdmin
      .from("users")
      .upsert(upsertPayload, { onConflict: "telegram_id" })
      .select(selectCols)
      .single();

    if (upsertRes.error || !upsertRes.data) {
      if (upsertRes.error && isMissingColumnError(upsertRes.error)) {
        hasChannelJoinedCol = false;
        if (isMissingColumnError(upsertRes.error, "preferred_language")) {
          hasPreferredLangCol = false;
        }
        const {
          last_active_at: _omit,
          preferred_language: _omitLang,
          ...baseUpsertPayload
        } = upsertPayload;

        let fallbackUpsert = await supabaseAdmin
          .from("users")
          .upsert(
            isMissingColumnError(upsertRes.error, "last_active_at") ||
            isMissingColumnError(upsertRes.error, "preferred_language")
              ? baseUpsertPayload
              : upsertPayload,
            { onConflict: "telegram_id" }
          )
          .select("id, telegram_id, username, first_name, last_name")
          .single();

        if (fallbackUpsert.error && isMissingColumnError(fallbackUpsert.error)) {
          fallbackUpsert = await supabaseAdmin
            .from("users")
            .upsert(baseUpsertPayload, { onConflict: "telegram_id" })
            .select("id, telegram_id, username, first_name, last_name")
            .single();
        }

        if (fallbackUpsert.error || !fallbackUpsert.data) {
          throw fallbackUpsert.error || new Error("Failed to persist user profile");
        }
        userRow = {
          ...fallbackUpsert.data,
          wallet_balance: existingUser?.wallet_balance ?? 0,
          total_earned: existingUser?.total_earned ?? 0,
          total_withdrawn: existingUser?.total_withdrawn ?? 0,
          status: existingUser?.status ?? "active",
          preferred_language: existingDbLang || seededBotLang || null,
          channel_joined: false,
        };
      } else {
        throw upsertRes.error || new Error("Failed to persist user profile");
      }
    } else {
      userRow = upsertRes.data;
    }

    // 4. Handle Referrals for New Users (durable across channel-join gate delays, /language switches, or Menu Button launches)
    const createdAtMs = userRow.created_at ? new Date(userRow.created_at).getTime() : NaN;
    const isRecentlyCreatedUnattributedWindow =
      Number.isFinite(createdAtMs) && Date.now() - createdAtMs < 24 * 60 * 60 * 1000;
    const isUnverifiedChannelUser = hasChannelJoinedCol ? !Boolean(userRow.channel_joined) : isNewUser;
    const shouldCheckReferral = isNewUser || isUnverifiedChannelUser || isRecentlyCreatedUnattributedWindow;
    if (shouldCheckReferral) {
      try {
        let referrerTgId = start_param ? parseInt(String(start_param).replace(/^ref_/, ""), 10) : NaN;
        let usedPendingBotFallback = false;

        if (isNaN(referrerTgId) || referrerTgId <= 0) {
          try {
            const { data: pendingRef, error: pendingRefErr } = await supabaseAdmin
              .from("pending_bot_referrals")
              .select("referrer_telegram_id")
              .eq("telegram_id", tgUser.id)
              .maybeSingle();
            if (!pendingRefErr && pendingRef?.referrer_telegram_id) {
              const parsedPending = Number(pendingRef.referrer_telegram_id);
              if (Number.isSafeInteger(parsedPending) && parsedPending > 0) {
                referrerTgId = parsedPending;
                usedPendingBotFallback = true;
              }
            }
          } catch {
            // Non-blocking: pending_bot_referrals migration might not exist yet
          }
        }

        if (!isNaN(referrerTgId) && referrerTgId > 0 && referrerTgId !== tgUser.id) {
          const { data: existingRef } = await supabaseAdmin
            .from("referrals")
            .select("id")
            .eq("referred_user_id", userRow.id)
            .maybeSingle();

          if (!existingRef) {
            const { data: referrer } = await supabaseAdmin
              .from("users")
              .select("id")
              .eq("telegram_id", referrerTgId)
              .maybeSingle();

            if (referrer) {
              const { error: refInsertErr } = await supabaseAdmin.from("referrals").insert({
                referrer_id: referrer.id,
                referred_user_id: userRow.id,
              });
              if (refInsertErr) {
                if ((refInsertErr as any).code !== "23505") {
                  console.warn("[REFERRAL_INSERT_WARN]", {
                    code: (refInsertErr as any).code ?? null,
                    message: refInsertErr.message,
                  });
                }
              } else {
                await logAuditEvent({
                  actorId: userRow.id,
                  actorType: "user",
                  action: "referral_registered",
                  targetType: "user",
                  targetId: referrer.id,
                  details: {
                    referrerTelegramId: referrerTgId,
                    recoveredFromPendingBotRef: usedPendingBotFallback || undefined,
                  },
                  ipAddress: clientIp,
                });

                const inviteeLabel = tgUser.username
                  ? `@${tgUser.username}`
                  : tgUser.first_name || "A new friend";

                let refPct = 10;
                try {
                  const refCfg = await getCachedSetting(supabaseAdmin, "referral_config");
                  const pctNum = Number((refCfg as any)?.commission_percent);
                  if (Number.isFinite(pctNum) && pctNum >= 0 && pctNum <= 50) {
                    refPct = pctNum;
                  }
                } catch {
                  // fallback 10%
                }

                await sendUserAlert(supabaseAdmin, {
                  userId: referrer.id,
                  category: "referral",
                  eventKey: "referral_joined",
                  title: "New Referral Joined!",
                  message: `${inviteeLabel} joined Payvora using your link. You earn ${refPct}% of Payvora's profit in Coins as soon as they complete tasks or offers.`,
                  actionUrl: "/referrals",
                  ctaLabel: "🤝 View Referrals",
                  metadata: { referred_user_id: userRow.id, referred_telegram_id: tgUser.id },
                });
              }
            }
          }

          try {
            await supabaseAdmin
              .from("pending_bot_referrals")
              .delete()
              .eq("telegram_id", tgUser.id);
          } catch {
            // ignore cleanup errors if table not present
          }
        }
      } catch (refErr) {
        console.error("[REFERRAL_PROCESSING_ERROR]", refErr);
      }
    }

    // 5. Mandatory Official Channel Membership Verification for New / Unverified Users
    const alreadyVerifiedInDb = hasChannelJoinedCol ? Boolean(userRow.channel_joined) : !isNewUser;
    if (!alreadyVerifiedInDb) {
      const membership = await checkTelegramChannelMembership(BOT_TOKEN, tgUser.id);

      if (membership.ok && membership.isMember) {
        if (hasChannelJoinedCol) {
          const { error: chUpdErr } = await supabaseAdmin
            .from("users")
            .update({
              channel_joined: true,
              channel_verified_at: new Date().toISOString(),
            })
            .eq("id", userRow.id);
          if (chUpdErr) {
            console.warn("[CHANNEL_VERIFY_UPDATE_WARN]", {
              code: (chUpdErr as any).code ?? null,
              message: chUpdErr.message,
            });
          }
        }

        await logAuditEvent({
          actorId: userRow.id,
          actorType: "user",
          action: "channel_membership_verified",
          targetType: "channel",
          targetId: membership.channelUsername,
          details: { status: membership.status },
          ipAddress: clientIp,
        });
      } else {
        await logAuditEvent({
          actorId: userRow.id,
          actorType: "user",
          action: "channel_membership_required",
          targetType: "channel",
          targetId: membership.channelUsername,
          details: { status: membership.status || membership.errorCode },
          ipAddress: clientIp,
        });

        // Do NOT mint JWT until channel join is verified server-side
        return successResponse({
          requires_channel_join: true,
          channel_url: membership.channelUrl,
          channel_username: membership.channelUsername,
          verification_error: membership.errorMessage || null,
          member_status: membership.status || null,
          user_uuid: userRow.id,
        }, 200, req);
      }
    }

    // 6. Optional Auth-Level VPN Gate & Risk Signal
    const vpnCheck = await enforceVpnPolicy(supabaseAdmin, req, clientIp, "auth", userRow.id);
    const headerCountry = (req.headers.get("cf-ipcountry") || req.headers.get("x-vercel-ip-country") || "").trim().toUpperCase();
    const rawIpCountry = (vpnCheck.countryCode || "").trim().toUpperCase();
    const resolvedCountryCode = /^[A-Z]{2}$/.test(headerCountry)
      ? headerCountry
      : /^[A-Z]{2}$/.test(rawIpCountry)
      ? rawIpCountry
      : null;

    if (vpnCheck.ipHash || resolvedCountryCode) {
      try {
        const geoUpdate: Record<string, string | null> = {};
        if (vpnCheck.ipHash && /^[a-f0-9]{16,128}$/i.test(vpnCheck.ipHash)) {
          geoUpdate.last_ip_hash = vpnCheck.ipHash.toLowerCase();
        }
        if (resolvedCountryCode) {
          geoUpdate.last_country_code = resolvedCountryCode;
        }
        if (Object.keys(geoUpdate).length > 0) {
          const { error: geoErr } = await supabaseAdmin
            .from("users")
            .update(geoUpdate)
            .eq("id", userRow.id);
          if (geoErr && geoErr.code !== "42703" && geoErr.code !== "PGRST204") {
            console.warn("[AUTH_IP_HASH_UPDATE_WARN]", geoErr.message);
          }
        }
      } catch {
        // Non-blocking traceability signal
      }
    }

    // 7. Issue Cryptographically Signed User JWT (bound to revocable token_version `tv`)
    const secret = new TextEncoder().encode(JWT_SECRET);
    const tokenVersion = Number(userRow.token_version ?? 1);
    const jwt = await new jose.SignJWT({
      aud: "authenticated",
      role: "authenticated",
      sub: userRow.id,
      tv: Number.isFinite(tokenVersion) && tokenVersion >= 1 ? tokenVersion : 1,
      email: `${tgUser.id}@telegram.local`,
      app_metadata: { provider: "telegram" },
      user_metadata: { tg_id: tgUser.id, username: tgUser.username }
    })
      .setProtectedHeader({ alg: "HS256" })
      .setIssuedAt()
      .setExpirationTime("4h")
      .sign(secret);

    // 8. Load public runtime app_settings (isolate-cached) so User Mini App stays synced with Admin controls
    const rtMap = await getCachedSettings(supabaseAdmin, [
      "payout_config",
      "referral_config",
      "daily_checkin_config",
      "maintenance_mode",
    ]);

    const rawPayout = rtMap.get("payout_config") || {};
    const rawReferral = rtMap.get("referral_config") || {};
    const rawCheckin = rtMap.get("daily_checkin_config") || {};
    const rawMaint = rtMap.get("maintenance_mode") || {};

    const runtimeConfig = {
      minWithdrawalUsd: Math.max(0.01, Number(rawPayout.min_withdrawal ?? 1.00) || 1.00),
      withdrawalsEnabled: rawPayout.withdrawals_enabled !== false,
      supportedMethods: Array.isArray(rawPayout.supported_methods)
        ? rawPayout.supported_methods.map((m: unknown) => String(m).toLowerCase())
        : ["usdt", "usdt_bep20", "trx"],
      referralBonusPercent: Number.isFinite(Number(rawReferral.commission_percent))
        ? Number(rawReferral.commission_percent)
        : 10,
      referralActive: rawReferral.active !== false,
      dailyCheckInUsd: Number.isFinite(Number(rawCheckin.reward_usd))
        ? Number(rawCheckin.reward_usd)
        : 0.01,
      dailyCheckInPoints: Number.isFinite(Number(rawCheckin.points))
        ? Number(rawCheckin.points)
        : 10,
      dailyCheckInEnabled: rawCheckin.enabled !== false,
      maintenanceMode: rawMaint.enabled === true,
      maintenanceMessage: typeof rawMaint.message === "string" ? rawMaint.message : null,
    };

    const resolvedUserLanguage = isSupportedBotLang(userRow.preferred_language)
      ? userRow.preferred_language
      : seededBotLang || resolveBotLanguage(tgUser.language_code);

    // 9. Return Verified Session and Profile
    return successResponse({
      access_token: jwt,
      user_uuid: userRow.id,
      country_code: resolvedCountryCode,
      vpn_detected: Boolean(vpnCheck.isVpn || vpnCheck.isProxy || vpnCheck.isTor || vpnCheck.isHosting),
      config: runtimeConfig,
      user: {
        id: userRow.id,
        telegram_id: userRow.telegram_id,
        username: userRow.username,
        first_name: userRow.first_name,
        last_name: userRow.last_name,
        wallet_balance: Number(userRow.wallet_balance || 0),
        total_earned: Number(userRow.total_earned || 0),
        total_withdrawn: Number(userRow.total_withdrawn || 0),
        status: userRow.status,
        channel_joined: true,
        preferred_language: isSupportedBotLang(userRow.preferred_language)
          ? userRow.preferred_language
          : null,
        resolved_language: resolvedUserLanguage,
      }
    }, 200, req);

  } catch (err) {
    return errorResponse(err, req);
  }
});
