import { createContext, useContext, useEffect, useState, useCallback, useRef, ReactNode } from 'react';
import { AnimatePresence } from 'motion/react';
import {
  supabase,
  setSupabaseToken,
  getSupabaseToken,
  clearSupabaseToken,
  decodeJwtPayload,
  isTokenExpired,
  registerTokenRefreshHandler,
  invokeEdgeFunction,
} from '../lib/supabase';
import {
  classifyAuthResponse,
  runWithTransientRetry,
  type AuthAttemptOutcome,
  type AccountSuspensionInfo,
} from '../lib/telegramAuth';
import { SplashScreen, type StartupStage } from '../components/SplashScreen';
import { ChannelJoinGate } from '../components/ChannelJoinGate';
import { AccountSuspendedScreen } from '../components/AccountSuspendedScreen';
import { APP_CONFIG } from '../config/appConfig';
import { detectClientDevice } from '../lib/taskLifecycle';
import { syncTelegramSafeAreas } from '../lib/telegram';
import {
  type BotLang,
  SUPPORTED_LANGUAGES,
  URL_LANG_SESSION_KEY,
  isSupportedLang,
  getLanguageMeta,
  resolveUrlLangParam,
  persistStoredLanguage,
  resolveInitialAppLanguage,
  applyDocumentLanguageAttributes,
} from '../i18n/languages';
import { APP_TRANSLATIONS, type AppTranslations } from '../i18n/translations';

// Real user context with server-verified UUID and data
interface TelegramUser {
  id: number;
  username?: string;
  first_name?: string;
  last_name?: string;
  uuid?: string;
  balance?: number;
  status?: string;
  channel_joined?: boolean;
  preferred_language?: BotLang | null;
}

export interface RuntimeAppConfig {
  minWithdrawalUsd: number;
  withdrawalsEnabled: boolean;
  supportedMethods: string[];
  referralBonusPercent: number;
  referralActive: boolean;
  dailyCheckInUsd: number;
  dailyCheckInPoints: number;
  dailyCheckInEnabled: boolean;
  maintenanceMode: boolean;
  maintenanceMessage: string | null;
}

export const DEFAULT_RUNTIME_CONFIG: RuntimeAppConfig = {
  minWithdrawalUsd: APP_CONFIG.payouts.minWithdrawalUsd,
  withdrawalsEnabled: true,
  supportedMethods: APP_CONFIG.payouts.supportedMethods.map((m) => m.id),
  referralBonusPercent: APP_CONFIG.rewards.referralBonusPercent,
  referralActive: true,
  dailyCheckInUsd: APP_CONFIG.rewards.dailyCheckInPoints / APP_CONFIG.pointsRatio,
  dailyCheckInPoints: APP_CONFIG.rewards.dailyCheckInPoints,
  dailyCheckInEnabled: true,
  maintenanceMode: false,
  maintenanceMessage: null,
};

export interface LocationData {
  ip: string;
  country: string;
  countryCode: string;
  continent: string;
  continentCode: string;
  isVpn: boolean;
}

interface ChannelGateState {
  url: string;
  username: string;
  error?: string | null;
}

interface TelegramContextType {
  user: TelegramUser | null;
  location: LocationData | null;
  runtimeConfig: RuntimeAppConfig;
  authError: string | null;
  refreshUser: () => Promise<void>;
  lang: BotLang;
  dir: "ltr" | "rtl";
  t: AppTranslations;
  isUpdatingLanguage: boolean;
  setLanguage: (nextLang: BotLang) => Promise<{ persisted: boolean }>;
}

const DEFAULT_LANG: BotLang = "en";

const TelegramContext = createContext<TelegramContextType>({
  user: null,
  location: null,
  runtimeConfig: DEFAULT_RUNTIME_CONFIG,
  authError: null,
  refreshUser: async () => {},
  lang: DEFAULT_LANG,
  dir: SUPPORTED_LANGUAGES[0].dir,
  t: APP_TRANSLATIONS[DEFAULT_LANG],
  isUpdatingLanguage: false,
  setLanguage: async () => ({ persisted: false }),
});

export const useTelegram = () => useContext(TelegramContext);

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function waitForTelegramWebApp(maxWaitMs = 250): Promise<any> {
  const existing = (window as any).Telegram?.WebApp;
  if (existing) return existing;

  const start = Date.now();
  while (Date.now() - start < maxWaitMs) {
    await new Promise((resolve) => setTimeout(resolve, 50));
    const ready = (window as any).Telegram?.WebApp;
    if (ready) return ready;
  }
  return (window as any).Telegram?.WebApp;
}

const START_PARAM_STORAGE_KEY = "payvora_pending_start_param";
const COUNTRY_STORAGE_KEY = "payvora_user_country_code";

function resolveCountryLocation(countryCode: unknown): LocationData | null {
  const code = typeof countryCode === "string" ? countryCode.trim().toUpperCase() : "";
  if (!/^[A-Z]{2}$/.test(code)) return null;
  let countryName = code;
  try {
    if (typeof Intl !== "undefined" && typeof Intl.DisplayNames === "function") {
      countryName = new Intl.DisplayNames(["en"], { type: "region" }).of(code) || code;
    }
  } catch {
    countryName = code;
  }
  return {
    ip: "",
    country: countryName,
    countryCode: code,
    continent: "",
    continentCode: "",
    isVpn: false,
  };
}

function resolveStartParam(tg: any): string | undefined {
  const fromTg = typeof tg?.initDataUnsafe?.start_param === "string"
    ? tg.initDataUnsafe.start_param.trim()
    : "";
  if (fromTg) {
    try { sessionStorage.setItem(START_PARAM_STORAGE_KEY, fromTg); } catch {}
    return fromTg;
  }

  try {
    const params = new URLSearchParams(window.location.search);
    const fromUrl = (
      params.get("start_param") ||
      params.get("tgWebAppStartParam") ||
      params.get("startapp") ||
      ""
    ).trim();
    if (fromUrl) {
      sessionStorage.setItem(START_PARAM_STORAGE_KEY, fromUrl);
      return fromUrl;
    }
    const cached = (sessionStorage.getItem(START_PARAM_STORAGE_KEY) || "").trim();
    return cached || undefined;
  } catch {
    return undefined;
  }
}

export function TelegramProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<TelegramUser | null>(null);
  const [location, setLocation] = useState<LocationData | null>(() => {
    try {
      return resolveCountryLocation(sessionStorage.getItem(COUNTRY_STORAGE_KEY));
    } catch {
      return null;
    }
  });
  const [runtimeConfig, setRuntimeConfig] = useState<RuntimeAppConfig>(DEFAULT_RUNTIME_CONFIG);
  const [authError, setAuthError] = useState<string | null>(null);
  const [channelGate, setChannelGate] = useState<ChannelGateState | null>(null);
  const [suspendedAccount, setSuspendedAccount] = useState<AccountSuspensionInfo | null>(null);
  const [suspendedSupportToken, setSuspendedSupportToken] = useState<string | null>(null);
  const [isVerifyingChannel, setIsVerifyingChannel] = useState(false);
  const [isRetryingAuth, setIsRetryingAuth] = useState(false);
  const [isVpnBlock, setIsVpnBlock] = useState(false);
  const [isTelegramInitDone, setIsTelegramInitDone] = useState(false);
  const [isSplashMinDone, setIsSplashMinDone] = useState(false);
  const [startupStage, setStartupStage] = useState<StartupStage>('telegram');
  const [isInsideTelegram, setIsInsideTelegram] = useState(false);
  const [lang, setLangState] = useState<BotLang>(() => resolveInitialAppLanguage());
  const [isUpdatingLanguage, setIsUpdatingLanguage] = useState(false);
  const langRef = useRef<BotLang>(lang);
  const inFlightInitRef = useRef<Promise<void> | null>(null);

  useEffect(() => {
    langRef.current = lang;
    applyDocumentLanguageAttributes(lang);
  }, [lang]);

  const applyServerLanguage = useCallback((candidate: unknown) => {
    if (isSupportedLang(candidate)) {
      setLangState(candidate);
      persistStoredLanguage(candidate);
      return candidate;
    }
    return null;
  }, []);

  // Secure user profile refresh using authenticated session (RLS enforces auth.uid() = id)
  const fetchUserData = useCallback(async (userUuid: string): Promise<TelegramUser | null> => {
    try {
      let data: any = null;
      let error: any = null;

      const primary = await supabase
        .from('users')
        .select('id, telegram_id, username, first_name, last_name, wallet_balance, status, channel_joined, preferred_language')
        .eq('id', userUuid)
        .maybeSingle();

      data = primary.data;
      error = primary.error;

      if (error && String(error.message || "").toLowerCase().includes("preferred_language")) {
        const fallback = await supabase
          .from('users')
          .select('id, telegram_id, username, first_name, last_name, wallet_balance, status, channel_joined')
          .eq('id', userUuid)
          .maybeSingle();
        data = fallback.data;
        error = fallback.error;
      }

      if (data && !error && data.status !== 'suspended' && data.status !== 'under_review') {
        const serverLang = applyServerLanguage(data.preferred_language);
        const mapped: TelegramUser = {
          id: data.telegram_id,
          uuid: data.id,
          username: data.username || undefined,
          first_name: data.first_name || undefined,
          last_name: data.last_name || undefined,
          balance: Number(data.wallet_balance || 0),
          status: data.status || 'active',
          channel_joined: Boolean(data.channel_joined ?? true),
          preferred_language: serverLang,
        };
        setUser(mapped);
        return mapped;
      }
    } catch (err) {
      console.error("Error refreshing user profile:", err);
    }
    return null;
  }, [applyServerLanguage]);

  const refreshUser = useCallback(async () => {
    if (user?.uuid) {
      await fetchUserData(user.uuid);
    }
  }, [user?.uuid, fetchUserData]);

  const setLanguage = useCallback(async (nextLang: BotLang): Promise<{ persisted: boolean }> => {
    if (!isSupportedLang(nextLang)) {
      return { persisted: false };
    }
    const prevLang = langRef.current;
    setLangState(nextLang);
    persistStoredLanguage(nextLang);
    try {
      sessionStorage.setItem(URL_LANG_SESSION_KEY, nextLang);
    } catch {}
    setUser((prev) => (prev ? { ...prev, preferred_language: nextLang } : prev));

    if (!user?.uuid) {
      return { persisted: false };
    }

    setIsUpdatingLanguage(true);
    try {
      const res = await invokeEdgeFunction<{ language?: string; persisted?: boolean }>("alerts", {
        action: "set_language",
        language: nextLang,
      });
      return { persisted: res?.persisted !== false };
    } catch (err) {
      setLangState(prevLang);
      persistStoredLanguage(prevLang);
      setUser((prev) => (prev ? { ...prev, preferred_language: prevLang } : prev));
      throw err;
    } finally {
      setIsUpdatingLanguage(false);
    }
  }, [user?.uuid]);

  const executeAuthOnce = useCallback(async (tg: any): Promise<AuthAttemptOutcome> => {
    const startParam = resolveStartParam(tg);
    const urlLang = resolveUrlLangParam();
    const detectedClientDevice = detectClientDevice();
    const clientDevicePayload =
      detectedClientDevice === 'android' ||
      detectedClientDevice === 'ios' ||
      detectedClientDevice === 'desktop'
        ? detectedClientDevice
        : undefined;
    const nav = typeof window !== 'undefined' ? window.navigator : undefined;
    const uaLower = String(nav?.userAgent || '').toLowerCase();
    const tgPlatform = String(tg?.platform || '').trim().toLowerCase();
    const isIpadOs =
      uaLower.includes('macintosh') &&
      ((typeof nav?.maxTouchPoints === 'number' && nav.maxTouchPoints > 1) || tgPlatform === 'ios');

    const authBody = {
      initData: tg.initData,
      start_param: startParam,
      ...(urlLang ? { preferred_language: urlLang } : {}),
      ...(clientDevicePayload ? { client_device: clientDevicePayload } : {}),
      ...(isIpadOs ? { is_ipad_os: true } : {}),
    };

    const { data: authResponse, error: invokeErr } = await supabase.functions.invoke('auth', {
      body: authBody,
    });

    let effectiveData = authResponse;
    const ctx = (invokeErr as any)?.context;
    let httpStatus: number | undefined = typeof ctx?.status === 'number' ? ctx.status : undefined;

    if (invokeErr || (!authResponse?.success && !authResponse?.data && !authResponse?.access_token)) {
      if (ctx && typeof ctx.clone === 'function') {
        const ctxJson = await ctx.clone().json().catch(() => null);
        if (ctxJson) {
          effectiveData = ctxJson;
        } else {
          const ctxText = await ctx.clone().text().catch(() => '');
          if (ctxText) effectiveData = { error: ctxText };
        }
      }

      if (!effectiveData?.error && !effectiveData?.success) {
        const baseUrl = import.meta.env.VITE_SUPABASE_URL?.replace(/\/$/, '');
        const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;
        if (baseUrl && anonKey) {
          const directRes = await fetch(`${baseUrl}/functions/v1/auth`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'apikey': anonKey,
              'Authorization': `Bearer ${anonKey}`
            },
            body: JSON.stringify(authBody),
          });
          httpStatus = directRes.status;
          const directData = await directRes.json().catch(() => null);
          if (directData) {
            effectiveData = directData;
          }
        }
      }
    }

    return classifyAuthResponse(httpStatus, effectiveData, invokeErr?.message);
  }, []);

  const initTelegram = useCallback((options?: { isChannelRetry?: boolean }) => {
    // Deduplicate concurrent init/retry calls (e.g., React StrictMode double-mount or rapid taps)
    if (inFlightInitRef.current) {
      return inFlightInitRef.current;
    }

    const promise = (async () => {
      const isChannelRetry = Boolean(options?.isChannelRetry);
      if (isChannelRetry) {
        setIsVerifyingChannel(true);
      } else {
        setIsRetryingAuth(true);
        setStartupStage('telegram');
      }

      const tg = await waitForTelegramWebApp();

      // Discard expired local token before attempting authentication or restoration
      const existingToken = getSupabaseToken();
      if (existingToken && isTokenExpired(existingToken)) {
        clearSupabaseToken();
      }

      if (tg && tg.initData) {
        setIsInsideTelegram(true);
        setStartupStage('auth');
        tg.ready?.();
        tg.expand?.();
        tg.setHeaderColor?.(
          document.documentElement.classList.contains('dark') ? '#0B1120' : '#F5F8FF'
        );
        tg.setBackgroundColor?.(
          document.documentElement.classList.contains('dark') ? '#0B1120' : '#F5F8FF'
        );
        tg.setBottomBarColor?.(
          document.documentElement.classList.contains('dark') ? '#0D1426' : '#FFFFFF'
        );
        syncTelegramSafeAreas(tg);
        tg.enableClosingConfirmation?.();

        // Always clear any stale local JWT before re-authenticating via fresh Telegram initData
        clearSupabaseToken();

        try {
          const outcome = await runWithTransientRetry(
            () => executeAuthOnce(tg),
            { maxRetries: 2, baseDelayMs: 400 }
          );

          if (outcome.kind === 'vpn_blocked') {
            clearSupabaseToken();
            setUser(null);
            setChannelGate(null);
            setSuspendedAccount(null);
            setSuspendedSupportToken(null);
            setIsVpnBlock(true);
            return;
          }

          if (outcome.kind === 'channel_gate') {
            const payloadData = outcome.data;
            clearSupabaseToken();
            setUser(null);
            setAuthError(null);
            setSuspendedAccount(null);
            setSuspendedSupportToken(null);
            setIsVpnBlock(false);

            const cleanHandle = (payloadData.channel_username || 'PayvoraCommunity').replace(/^@/, '');
            const gateError =
              payloadData.verification_error ||
              (isChannelRetry
                ? APP_TRANSLATIONS[langRef.current].gates.notConfirmedErr(cleanHandle)
                : null);

            setChannelGate({
              url: payloadData.channel_url || 'https://t.me/PayvoraCommunity',
              username: cleanHandle,
              error: gateError,
            });
            return;
          }

          if (outcome.kind === 'success') {
            setStartupStage('sync');
            setChannelGate(null);
            setSuspendedAccount(null);
            setSuspendedSupportToken(null);
            setIsVpnBlock(false);
            const payloadData = outcome.data;
            const token = payloadData?.access_token;
            const verifiedProfile = payloadData?.user;
            const verifiedUuid = payloadData?.user_uuid;
            const detectedLoc = resolveCountryLocation(payloadData?.country_code);
            if (detectedLoc) {
              setLocation(detectedLoc);
              try { sessionStorage.setItem(COUNTRY_STORAGE_KEY, detectedLoc.countryCode); } catch {}
            }
            try { sessionStorage.removeItem(START_PARAM_STORAGE_KEY); } catch {}

            if (token) {
              setSupabaseToken(token);
            }

            if (payloadData?.config && typeof payloadData.config === 'object') {
              const cfg = payloadData.config;
              setRuntimeConfig({
                minWithdrawalUsd: Number(cfg.minWithdrawalUsd) || DEFAULT_RUNTIME_CONFIG.minWithdrawalUsd,
                withdrawalsEnabled: cfg.withdrawalsEnabled !== false,
                supportedMethods: Array.isArray(cfg.supportedMethods) && cfg.supportedMethods.length > 0
                  ? cfg.supportedMethods
                  : DEFAULT_RUNTIME_CONFIG.supportedMethods,
                referralBonusPercent: Number.isFinite(Number(cfg.referralBonusPercent))
                  ? Number(cfg.referralBonusPercent)
                  : DEFAULT_RUNTIME_CONFIG.referralBonusPercent,
                referralActive: cfg.referralActive !== false,
                dailyCheckInUsd: Number.isFinite(Number(cfg.dailyCheckInUsd))
                  ? Number(cfg.dailyCheckInUsd)
                  : DEFAULT_RUNTIME_CONFIG.dailyCheckInUsd,
                dailyCheckInPoints: Number.isFinite(Number(cfg.dailyCheckInPoints))
                  ? Number(cfg.dailyCheckInPoints)
                  : DEFAULT_RUNTIME_CONFIG.dailyCheckInPoints,
                dailyCheckInEnabled: cfg.dailyCheckInEnabled !== false,
                maintenanceMode: Boolean(cfg.maintenanceMode),
                maintenanceMessage: typeof cfg.maintenanceMessage === 'string' ? cfg.maintenanceMessage : null,
              });
            }

            if (verifiedProfile) {
              const serverLang =
                applyServerLanguage(verifiedProfile.preferred_language) ||
                applyServerLanguage(verifiedProfile.resolved_language);

              setUser({
                id: verifiedProfile.telegram_id,
                uuid: verifiedProfile.id,
                username: verifiedProfile.username,
                first_name: verifiedProfile.first_name,
                last_name: verifiedProfile.last_name,
                balance: Number(verifiedProfile.wallet_balance || 0),
                status: verifiedProfile.status || 'active',
                channel_joined: Boolean(verifiedProfile.channel_joined ?? true),
                preferred_language: serverLang,
              });
            } else if (verifiedUuid) {
              await fetchUserData(verifiedUuid);
            }
            setAuthError(null);
          } else {
            const rawPayload = outcome.data;
            const isSuspendedOutcome =
              outcome.kind === 'fatal' &&
              (outcome.code === 'ACCOUNT_SUSPENDED' ||
                outcome.code === 'ACCOUNT_UNDER_REVIEW' ||
                rawPayload?.account_restricted === true);

            if (isSuspendedOutcome) {
              const rawSusp = rawPayload?.suspension;
              const resolvedType: AccountSuspensionInfo['suspension_type'] =
                rawSusp?.suspension_type === 'temporary' ||
                rawSusp?.suspension_type === 'under_review' ||
                rawSusp?.suspension_type === 'permanent'
                  ? rawSusp.suspension_type
                  : outcome.code === 'ACCOUNT_UNDER_REVIEW' || rawSusp?.status === 'under_review'
                  ? 'under_review'
                  : rawSusp?.suspended_until
                  ? 'temporary'
                  : 'permanent';

              if (rawSusp?.preferred_language) {
                applyServerLanguage(rawSusp.preferred_language);
              }

              clearSupabaseToken();
              setUser(null);
              setChannelGate(null);
              setIsVpnBlock(false);
              setAuthError(null);
              setSuspendedSupportToken(
                typeof rawPayload?.support_token === 'string' ? rawPayload.support_token : null
              );
              setSuspendedAccount({
                status: rawSusp?.status || (resolvedType === 'under_review' ? 'under_review' : 'suspended'),
                suspension_type: resolvedType,
                reason: rawSusp?.reason || 'Policy Violation',
                notes: rawSusp?.notes || null,
                case_id: rawSusp?.case_id || 'PV-10482',
                suspended_at: rawSusp?.suspended_at || null,
                suspended_until: rawSusp?.suspended_until || null,
                appeal_allowed: rawSusp?.appeal_allowed !== false,
                preferred_language: rawSusp?.preferred_language || null,
                tickets: Array.isArray(rawSusp?.tickets) ? rawSusp.tickets : [],
              });
              return;
            }

            const errorMsg = outcome.error || "Failed to authenticate session with server.";
            console.warn("Telegram authentication failed:", {
              kind: outcome.kind,
              code: outcome.code,
              status: outcome.status,
              error: errorMsg,
            });
            clearSupabaseToken();
            setUser(null);
            setChannelGate(null);
            setSuspendedAccount(null);
            setSuspendedSupportToken(null);
            setIsVpnBlock(false);
            setAuthError(errorMsg);
          }
        } catch (e: any) {
          console.error("Server authentication failed:", e);
          clearSupabaseToken();
          setUser(null);
          setChannelGate(null);
          setSuspendedAccount(null);
          setSuspendedSupportToken(null);
          setAuthError(e?.message || "Authentication error");
        }
      } else {
        setIsInsideTelegram(false);
        setSuspendedAccount(null);
        setSuspendedSupportToken(null);
        setStartupStage('sync');
        // Outside Telegram WebApp: ONLY restore if a valid non-expired signed JWT exists for the owner.
        const validToken = getSupabaseToken();
        const payload = validToken && !isTokenExpired(validToken) ? decodeJwtPayload(validToken) : null;
        if (payload?.sub && UUID_REGEX.test(payload.sub)) {
          const restored = await fetchUserData(payload.sub);
          if (!restored) {
            clearSupabaseToken();
            setUser(null);
          }
        } else {
          clearSupabaseToken();
          setUser(null);
        }
      }
    })().finally(() => {
      inFlightInitRef.current = null;
      setIsVerifyingChannel(false);
      setIsRetryingAuth(false);
      setStartupStage('ready');
      setIsTelegramInitDone(true);
    });

    inFlightInitRef.current = promise;
    return promise;
  }, [executeAuthOnce, fetchUserData, applyServerLanguage]);

  useEffect(() => {
    const tg = (window as any).Telegram?.WebApp;
    const cleanupSafeAreas = syncTelegramSafeAreas(tg);
    return () => cleanupSafeAreas();
  }, []);

  useEffect(() => {
    registerTokenRefreshHandler(async () => {
      const tg = (window as any).Telegram?.WebApp;
      if (!tg?.initData) return null;
      try {
        const outcome = await executeAuthOnce(tg);
        if (outcome.kind === 'success' && outcome.data?.access_token) {
          setSupabaseToken(outcome.data.access_token);
          return outcome.data.access_token;
        }
      } catch {
        // Silent fallback if refresh fails
      }
      return null;
    });
    return () => registerTokenRefreshHandler(null);
  }, [executeAuthOnce]);

  useEffect(() => {
    initTelegram();
  }, [initTelegram]);

  const handleSplashRetry = useCallback(() => {
    inFlightInitRef.current = null;
    setAuthError(null);
    setStartupStage('telegram');
    setIsTelegramInitDone(false);
    initTelegram();
  }, [initTelegram]);

  const showSplash = !isTelegramInitDone || !isSplashMinDone;
  const t = APP_TRANSLATIONS[lang];
  const dir = getLanguageMeta(lang).dir;

  let mainView: ReactNode;
  if (!isTelegramInitDone) {
    mainView = null;
  } else if (isVpnBlock) {
    mainView = (
      <div className="min-h-[100dvh] flex flex-col items-center justify-center p-6 bg-[#F5F8FF] text-center">
        <div className="w-14 h-14 bg-red-50 text-red-600 rounded-2xl flex items-center justify-center mb-5 border border-red-200">
          <svg className="w-7 h-7" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
          </svg>
        </div>
        <h1 className="text-lg font-bold text-[#0B1528] tracking-tight mb-2" style={{ fontFamily: 'var(--font-display)' }}>
          {t.gates.vpnTitle}
        </h1>
        <p className="text-[#5B6B84] text-sm max-w-xs leading-relaxed">
          {t.gates.vpnBody}
        </p>
      </div>
    );
  } else if (channelGate) {
    mainView = (
      <ChannelJoinGate
        channelUrl={channelGate.url}
        channelUsername={channelGate.username}
        verificationError={channelGate.error}
        isVerifying={isVerifyingChannel}
        onVerify={() => initTelegram({ isChannelRetry: true })}
      />
    );
  } else if (suspendedAccount) {
    mainView = (
      <AccountSuspendedScreen
        suspension={suspendedAccount}
        supportToken={suspendedSupportToken}
        onRefreshStatus={async () => {
          await initTelegram();
        }}
      />
    );
  } else if (!user) {
    mainView = (
      <div className="min-h-[100dvh] flex flex-col items-center justify-center p-6 bg-[#F5F8FF] text-center">
        <div className="w-14 h-14 bg-[#EEF4FF] text-[#0D5BFF] rounded-2xl flex items-center justify-center mb-5 border border-[#DCE8FF]">
          <svg className="w-7 h-7" fill="currentColor" viewBox="0 0 24 24">
            <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm4.64 6.8c-.15 1.58-.8 5.42-1.13 7.19-.14.75-.42 1-.68 1.03-.58.05-1.02-.38-1.58-.75-.88-.58-1.38-.94-2.23-1.5-.99-.65-.35-1.01.22-1.59.15-.15 2.71-2.48 2.76-2.69.01-.03.01-.14-.07-.19-.08-.05-.19-.02-.27 0-.11.03-1.84 1.15-5.06 3.28-.47.33-.89.49-1.27.48-.41-.01-1.21-.24-1.8-.43-.49-.16-.88-.24-.85-.51.02-.14.22-.29.62-.46 2.44-1.06 4.07-1.74 4.88-2.07 2.32-.97 2.8-1.14 3.12-1.15.07 0 .22.02.3.09.07.06.09.14.1.23-.01.07-.01.12-.02.21z" />
          </svg>
        </div>

        <h1 className="text-lg font-bold text-[#0B1528] tracking-tight mb-2" style={{ fontFamily: 'var(--font-display)' }}>
          {isInsideTelegram && authError ? t.gates.authFailedTitle : t.gates.openAppTitle}
        </h1>

        <p className="text-[#5B6B84] text-xs max-w-xs mb-6 leading-relaxed">
          {isInsideTelegram && authError
            ? authError
            : t.gates.openAppBody}
        </p>

        <div className="flex flex-col gap-2.5 w-full max-w-xs">
          {isInsideTelegram && (
            <button
              disabled={isRetryingAuth}
              onClick={() => {
                setAuthError(null);
                setStartupStage('telegram');
                setIsSplashMinDone(false);
                setIsTelegramInitDone(false);
                initTelegram();
              }}
              className="btn-secondary w-full min-h-[46px] py-3 rounded-xl text-xs font-semibold disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
            >
              {isRetryingAuth ? t.gates.verifying : t.gates.retryVerification}
            </button>
          )}

          <a
            href={APP_CONFIG.telegram.botUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="btn-primary w-full min-h-[46px] py-3 rounded-xl text-xs font-semibold flex items-center justify-center gap-2"
          >
            <span>{t.gates.openInBot(APP_CONFIG.telegram.botUsername)}</span>
          </a>
        </div>
      </div>
    );
  } else {
    mainView = children;
  }

  return (
    <TelegramContext.Provider
      value={{
        user,
        location,
        runtimeConfig,
        authError,
        refreshUser,
        lang,
        dir,
        t,
        isUpdatingLanguage,
        setLanguage,
      }}
    >
      {mainView}
      <AnimatePresence>
        {showSplash && (
          <SplashScreen
            stage={startupStage}
            isReady={isTelegramInitDone}
            minDuration={650}
            onComplete={() => setIsSplashMinDone(true)}
            onRetry={handleSplashRetry}
          />
        )}
      </AnimatePresence>
    </TelegramContext.Provider>
  );
}
