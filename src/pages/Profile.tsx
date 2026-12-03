import React from "react";
import { useTelegram } from "../contexts/TelegramContext";
import { useAlerts } from "../contexts/AlertsContext";
import { ChevronRight, Check } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { tgHaptics, openTgLink } from "../lib/telegram";

import { ASSETS_3D } from "../lib/assets";
import { APP_CONFIG } from "../config/appConfig";
import { formatUsd, formatCoins } from "../lib/utils";

export function Profile() {
  const { user, runtimeConfig } = useTelegram();
  const { openAlertsDrawer, unreadCount } = useAlerts();
  const navigate = useNavigate();
  const displayName = user?.first_name 
    ? `${user.first_name} ${user.last_name || ""}`.trim() 
    : (user?.username ? `@${user.username}` : "Payvora Member");
  const initial = displayName.charAt(0).toUpperCase() || "P";

  const isActiveUser = (user?.status || "active") === "active";
  const isChannelVerified = user?.channel_joined !== false;

  const menuItems = [
    {
      label: "Invite Friends & Earn",
      subtitle: runtimeConfig.referralActive
        ? `Get ${runtimeConfig.referralBonusPercent}% commission on referrals`
        : "Referral program updates & history",
      icon3D: ASSETS_3D.giftBox,
      iconColor: "bg-purple-500/15",
      badgeCount: 0,
      action: () => navigate("/referrals")
    },
    {
      label: "Withdrawal History",
      subtitle: "View transactions and receipts",
      icon3D: ASSETS_3D.walletCoins,
      iconColor: "bg-amber-500/15",
      badgeCount: 0,
      action: () => navigate("/wallet")
    },
    {
      label: "Join Telegram Community",
      subtitle: "Get latest updates and bonuses",
      icon3D: ASSETS_3D.rocket,
      iconColor: "bg-sky-500/15",
      badgeCount: 0,
      action: () => openTgLink(APP_CONFIG.telegram.communityUrl)
    },
    {
      label: "Bot Chat Notifications",
      subtitle: `Manage alerts sent to @${APP_CONFIG.telegram.botUsername} chat`,
      icon3D: ASSETS_3D.bellNotification,
      iconColor: "bg-cyan-500/15",
      badgeCount: unreadCount,
      action: () => {
        openAlertsDrawer(unreadCount > 0 ? "inbox" : "prefs");
      }
    },
    {
      label: "Help & Support",
      subtitle: "Message admins privately",
      icon3D: ASSETS_3D.supportHeadset,
      iconColor: "bg-blue-500/15",
      badgeCount: 0,
      action: () => navigate("/support")
    }
  ];

  return (
    <div className="space-y-4 pb-6">
      {/* Profile Card */}
      <div className="card-glass-dark p-6 text-center relative overflow-hidden">
        <div className="absolute top-0 right-1/2 translate-x-1/2 w-40 h-40 bg-sky-500/15 rounded-full blur-3xl pointer-events-none" />

        <div className="relative inline-block mx-auto mb-3">
          <div className="w-16 h-16 rounded-full bg-gradient-to-tr from-[#0284c7] via-[#0088cc] to-[#38bdf8] flex items-center justify-center text-white text-2xl font-black shadow-xl ring-4 ring-white/10">
            {initial}
          </div>
          {isChannelVerified && (
            <div className="absolute -bottom-0.5 -right-0.5 w-5 h-5 rounded-full bg-[#0088cc] border-2 border-[#030712] flex items-center justify-center text-white shadow-sm">
              <Check className="w-2.5 h-2.5 stroke-[3.5]" />
            </div>
          )}
        </div>

        <div className="flex items-center justify-center gap-1.5 mb-1">
          <h2 className="text-lg font-bold text-white tracking-tight">{displayName}</h2>
        </div>

        <p className="text-xs text-slate-400 mb-2 tabular-nums">
          Telegram ID: {user?.id ? user.id.toString() : "Not Connected"}
        </p>

        <div
          className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-md text-xs font-bold shadow-sm border ${
            isActiveUser && isChannelVerified
              ? "bg-emerald-500/15 border-emerald-500/30 text-emerald-400"
              : "bg-amber-500/15 border-amber-500/30 text-amber-300"
          }`}
        >
          <span className="capitalize">{user?.status || "Active"}</span>
          <span>·</span>
          <span>{isChannelVerified ? "Channel Verified" : "Verification Pending"}</span>
        </div>
      </div>

      {/* Account Info Stats */}
      <div className="grid grid-cols-2 gap-2.5">
        <div className="card-glass-dark p-3.5 rounded-2xl">
          <div className="text-[11px] text-slate-400 font-medium mb-0.5">Account ID</div>
          <div className="text-sm font-mono font-bold text-white truncate tabular-nums">
            {user?.id ? user.id.toString() : "—"}
          </div>
        </div>

        <div className="card-glass-dark p-3.5 rounded-2xl">
          <div className="text-[11px] text-slate-400 font-medium mb-0.5">Wallet Balance</div>
          <div className="text-sm font-bold text-emerald-400 tabular-nums">
            ${formatUsd(user?.balance || 0)}
          </div>
          <div className="text-[11px] font-semibold text-amber-300/90 tabular-nums mt-0.5">
            ≈ {formatCoins(user?.balance || 0)}
          </div>
        </div>
      </div>

      {/* Menu Items List */}
      <div className="card-glass-dark divide-y divide-white/5 overflow-hidden rounded-2xl">
        {menuItems.map((item) => {
          return (
            <button
              key={item.label}
              type="button"
              onClick={() => {
                tgHaptics.impact("light");
                item.action();
              }}
              className="w-full min-h-[56px] p-4 flex items-center justify-between text-left hover:bg-white/5 transition active:bg-white/10"
            >
              <div className="flex items-center gap-3 min-w-0 pr-2">
                <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${item.iconColor} border border-white/5 overflow-hidden`}>
                  <img
                    src={item.icon3D}
                    alt={item.label}
                    className="w-7 h-7 object-contain drop-shadow-sm"
                  />
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-bold text-white flex items-center gap-2">
                    <span>{item.label}</span>
                    {item.badgeCount > 0 && (
                      <span className="px-1.5 py-0.5 rounded-md bg-sky-500 text-white text-[10px] font-extrabold tabular-nums">
                        {item.badgeCount > 99 ? "99+" : item.badgeCount}
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] text-slate-400 truncate">{item.subtitle}</div>
                </div>
              </div>
              <ChevronRight className="w-4 h-4 text-slate-500 shrink-0" />
            </button>
          );
        })}
      </div>
    </div>
  );
}
