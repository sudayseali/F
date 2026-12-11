import React from "react";
import {
  Globe,
  Smartphone,
  Star,
  UserPlus,
  Share2,
  CheckSquare,
  Send,
} from "lucide-react";

export type TaskPlatform =
  | "youtube"
  | "telegram"
  | "instagram"
  | "tiktok"
  | "twitter"
  | "discord"
  | "facebook"
  | "website"
  | "reviews"
  | "apps"
  | "signup"
  | "social"
  | "other";

export interface TaskPlatformInput {
  category?: string | null;
  title?: string | null;
  description?: string | null;
  targetUrl?: string | null;
  verificationType?: string | null;
}

function extractUrlHost(rawUrl: string | null | undefined): string {
  if (!rawUrl || typeof rawUrl !== "string") return "";
  const trimmed = rawUrl.trim();
  if (!trimmed) return "";
  try {
    const parsed = new URL(trimmed.includes("://") ? trimmed : `https://${trimmed}`);
    return parsed.hostname.toLowerCase();
  } catch {
    return trimmed.toLowerCase();
  }
}

export function detectTaskPlatform(input: TaskPlatformInput): TaskPlatform {
  const cat = String(input.category || "").trim().toLowerCase();
  const title = String(input.title || "").trim().toLowerCase();
  const desc = String(input.description || "").trim().toLowerCase();
  const host = extractUrlHost(input.targetUrl);
  const rawUrl = String(input.targetUrl || "").trim().toLowerCase();
  const textBlob = `${title} ${desc}`.trim();

  // 1. Explicit URL host detection (most reliable for links entered by advertisers)
  if (
    host === "youtube.com" ||
    host.endsWith(".youtube.com") ||
    host === "youtu.be" ||
    host === "youtube-nocookie.com" ||
    host.endsWith(".youtube-nocookie.com") ||
    rawUrl.includes("youtube.com/") ||
    rawUrl.includes("youtu.be/")
  ) {
    return "youtube";
  }
  if (
    host === "t.me" ||
    host.endsWith(".t.me") ||
    host === "telegram.me" ||
    host === "telegram.dog" ||
    input.verificationType === "auto_telegram_join"
  ) {
    return "telegram";
  }
  if (host === "instagram.com" || host.endsWith(".instagram.com") || host === "instagr.am") {
    return "instagram";
  }
  if (host === "tiktok.com" || host.endsWith(".tiktok.com") || host === "vm.tiktok.com") {
    return "tiktok";
  }
  if (host === "x.com" || host.endsWith(".x.com") || host === "twitter.com" || host.endsWith(".twitter.com")) {
    return "twitter";
  }
  if (host === "discord.gg" || host === "discord.com" || host.endsWith(".discord.com")) {
    return "discord";
  }
  if (host === "facebook.com" || host.endsWith(".facebook.com") || host === "fb.com" || host === "fb.watch") {
    return "facebook";
  }

  // 2. Explicit category detection (e.g. "YouTube", "Telegram", "Website", "App", "Sign Up")
  if (cat.includes("youtube")) return "youtube";
  if (cat.includes("telegram")) return "telegram";
  if (cat.includes("instagram")) return "instagram";
  if (cat.includes("tiktok")) return "tiktok";
  if (cat.includes("twitter") || cat === "x") return "twitter";
  if (cat.includes("discord")) return "discord";
  if (cat.includes("facebook")) return "facebook";
  if (cat.includes("website") || cat.includes("web") || cat.includes("visit")) return "website";
  if (cat.includes("review") || cat.includes("rating") || cat.includes("trustpilot")) return "reviews";
  if (cat.includes("app") || cat.includes("game") || cat.includes("install")) return "apps";
  if (cat.includes("sign up") || cat.includes("signup") || cat.includes("register")) return "signup";

  // 3. Title / description keyword fallback (if advertiser selected "Social" or "Other")
  if (/\byoutube\b|\byoutu\.be\b/i.test(textBlob)) return "youtube";
  if (/\btelegram\b|\bt\.me\b/i.test(textBlob)) return "telegram";
  if (/\binstagram\b/i.test(textBlob)) return "instagram";
  if (/\btiktok\b/i.test(textBlob)) return "tiktok";
  if (/\btwitter\b|\bx\.com\b/i.test(textBlob)) return "twitter";
  if (/\bdiscord\b/i.test(textBlob)) return "discord";
  if (/\bfacebook\b/i.test(textBlob)) return "facebook";
  if (cat.includes("social")) return "social";

  return "other";
}

export function YouTubeLogoIcon({ className = "w-5 h-5" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <path
        d="M23.498 6.186a3.016 3.016 0 0 0-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 0 0 .502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 0 0 2.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 0 0 2.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814Z"
        fill="#FF0000"
      />
      <path d="M9.545 15.568V8.432L15.818 12l-6.273 3.568Z" fill="#FFFFFF" />
    </svg>
  );
}

function InstagramMiniIcon({ className = "w-4 h-4" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={className}>
      <rect width="20" height="20" x="2" y="2" rx="5" ry="5" />
      <path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z" />
      <line x1="17.5" x2="17.51" y1="6.5" y2="6.5" />
    </svg>
  );
}

function TikTokMiniIcon({ className = "w-4 h-4" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
      <path d="M19.59 6.69a4.83 4.83 0 0 1-3.77-4.25V2h-3.45v13.67a2.89 2.89 0 0 1-5.2 1.74 2.89 2.89 0 0 1 2.31-4.64 2.93 2.93 0 0 1 .88.13V9.4a6.84 6.84 0 0 0-1-.05A6.33 6.33 0 0 0 5 20.1a6.34 6.34 0 0 0 10.86-4.43v-7a8.16 8.16 0 0 0 4.77 1.52v-3.4a4.85 4.85 0 0 1-1-.1z" />
    </svg>
  );
}

function XTwitterMiniIcon({ className = "w-4 h-4" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
      <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
    </svg>
  );
}

interface TaskPlatformBadgeProps extends TaskPlatformInput {
  size?: "sm" | "md" | "lg";
  className?: string;
}

const SIZE_STYLES = {
  sm: { box: "w-9 h-9 rounded-xl", icon: "w-4 h-4", yt: "w-5 h-5" },
  md: { box: "w-10 h-10 rounded-xl", icon: "w-4.5 h-4.5", yt: "w-6 h-6" },
  lg: { box: "w-11 h-11 rounded-2xl", icon: "w-5 h-5", yt: "w-7 h-7" },
};

export function TaskPlatformBadge({
  category,
  title,
  description,
  targetUrl,
  verificationType,
  size = "md",
  className = "",
}: TaskPlatformBadgeProps) {
  const platform = detectTaskPlatform({
    category,
    title,
    description,
    targetUrl,
    verificationType,
  });
  const dims = SIZE_STYLES[size];

  if (platform === "youtube") {
    return (
      <div
        data-task-platform="youtube"
        aria-label="YouTube"
        className={`${dims.box} bg-[#FF0000]/15 border border-[#FF0000]/35 flex items-center justify-center shrink-0 shadow-sm shadow-red-950/30 ${className}`}
      >
        <YouTubeLogoIcon className={dims.yt} />
      </div>
    );
  }

  if (platform === "telegram") {
    return (
      <div
        data-task-platform="telegram"
        aria-label="Telegram"
        className={`${dims.box} bg-[#229ED9]/15 border border-[#229ED9]/35 text-[#38bdf8] flex items-center justify-center shrink-0 ${className}`}
      >
        <Send className={dims.icon} />
      </div>
    );
  }

  if (platform === "instagram") {
    return (
      <div
        data-task-platform="instagram"
        aria-label="Instagram"
        className={`${dims.box} bg-pink-500/15 border border-pink-500/35 text-pink-400 flex items-center justify-center shrink-0 ${className}`}
      >
        <InstagramMiniIcon className={dims.icon} />
      </div>
    );
  }

  if (platform === "tiktok") {
    return (
      <div
        data-task-platform="tiktok"
        aria-label="TikTok"
        className={`${dims.box} bg-cyan-500/15 border border-cyan-400/35 text-cyan-300 flex items-center justify-center shrink-0 ${className}`}
      >
        <TikTokMiniIcon className={dims.icon} />
      </div>
    );
  }

  if (platform === "twitter") {
    return (
      <div
        data-task-platform="twitter"
        aria-label="X"
        className={`${dims.box} bg-slate-200/10 border border-white/20 text-white flex items-center justify-center shrink-0 ${className}`}
      >
        <XTwitterMiniIcon className={dims.icon} />
      </div>
    );
  }

  if (platform === "website") {
    return (
      <div
        data-task-platform="website"
        aria-label="Website"
        className={`${dims.box} bg-indigo-500/15 border border-indigo-400/30 text-indigo-300 flex items-center justify-center shrink-0 ${className}`}
      >
        <Globe className={dims.icon} />
      </div>
    );
  }

  if (platform === "reviews") {
    return (
      <div
        data-task-platform="reviews"
        aria-label="Reviews"
        className={`${dims.box} bg-amber-500/15 border border-amber-400/30 text-amber-300 flex items-center justify-center shrink-0 ${className}`}
      >
        <Star className={dims.icon} />
      </div>
    );
  }

  if (platform === "apps") {
    return (
      <div
        data-task-platform="apps"
        aria-label="Apps"
        className={`${dims.box} bg-emerald-500/15 border border-emerald-400/30 text-emerald-300 flex items-center justify-center shrink-0 ${className}`}
      >
        <Smartphone className={dims.icon} />
      </div>
    );
  }

  if (platform === "signup") {
    return (
      <div
        data-task-platform="signup"
        aria-label="Sign Up"
        className={`${dims.box} bg-violet-500/15 border border-violet-400/30 text-violet-300 flex items-center justify-center shrink-0 ${className}`}
      >
        <UserPlus className={dims.icon} />
      </div>
    );
  }

  if (platform === "social" || platform === "discord" || platform === "facebook") {
    return (
      <div
        data-task-platform={platform}
        aria-label="Social"
        className={`${dims.box} bg-sky-500/15 border border-sky-400/30 text-sky-300 flex items-center justify-center shrink-0 ${className}`}
      >
        <Share2 className={dims.icon} />
      </div>
    );
  }

  return (
    <div
      data-task-platform="other"
      aria-label="Task"
      className={`${dims.box} bg-sky-500/15 border border-sky-400/25 text-sky-300 flex items-center justify-center shrink-0 ${className}`}
    >
      <CheckSquare className={dims.icon} />
    </div>
  );
}
