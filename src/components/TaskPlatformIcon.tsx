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
  | "reddit"
  | "instagram"
  | "tiktok"
  | "facebook"
  | "linkedin"
  | "twitter"
  | "discord"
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
  if (
    host === "reddit.com" ||
    host.endsWith(".reddit.com") ||
    host === "redd.it" ||
    rawUrl.includes("reddit.com/") ||
    rawUrl.includes("redd.it/")
  ) {
    return "reddit";
  }
  if (
    host === "instagram.com" ||
    host.endsWith(".instagram.com") ||
    host === "instagr.am" ||
    rawUrl.includes("instagram.com/")
  ) {
    return "instagram";
  }
  if (
    host === "tiktok.com" ||
    host.endsWith(".tiktok.com") ||
    host === "vm.tiktok.com" ||
    host === "vt.tiktok.com" ||
    rawUrl.includes("tiktok.com/")
  ) {
    return "tiktok";
  }
  if (
    host === "facebook.com" ||
    host.endsWith(".facebook.com") ||
    host === "fb.com" ||
    host.endsWith(".fb.com") ||
    host === "fb.watch" ||
    rawUrl.includes("facebook.com/") ||
    rawUrl.includes("fb.com/")
  ) {
    return "facebook";
  }
  if (
    host === "linkedin.com" ||
    host.endsWith(".linkedin.com") ||
    host === "lnkd.in" ||
    rawUrl.includes("linkedin.com/") ||
    rawUrl.includes("lnkd.in/")
  ) {
    return "linkedin";
  }
  if (
    host === "x.com" ||
    host.endsWith(".x.com") ||
    host === "twitter.com" ||
    host.endsWith(".twitter.com") ||
    rawUrl.includes("x.com/") ||
    rawUrl.includes("twitter.com/")
  ) {
    return "twitter";
  }
  if (host === "discord.gg" || host === "discord.com" || host.endsWith(".discord.com")) {
    return "discord";
  }

  // 2. Explicit category detection (e.g. "YouTube", "Reddit", "Instagram", "TikTok", "Facebook", "LinkedIn", "X (Twitter)")
  if (cat.includes("youtube")) return "youtube";
  if (cat.includes("telegram")) return "telegram";
  if (cat.includes("reddit")) return "reddit";
  if (cat.includes("instagram")) return "instagram";
  if (cat.includes("tiktok")) return "tiktok";
  if (cat.includes("facebook")) return "facebook";
  if (cat.includes("linkedin")) return "linkedin";
  if (cat.includes("twitter") || cat === "x" || cat.startsWith("x (") || cat.startsWith("x/")) return "twitter";
  if (cat.includes("discord")) return "discord";
  if (cat.includes("website") || cat.includes("web") || cat.includes("visit")) return "website";
  if (cat.includes("review") || cat.includes("rating") || cat.includes("trustpilot")) return "reviews";
  if (cat.includes("app") || cat.includes("game") || cat.includes("install")) return "apps";
  if (cat.includes("sign up") || cat.includes("signup") || cat.includes("register")) return "signup";

  // 3. Title / description keyword fallback (if advertiser selected "Social" or "Other")
  if (/\byoutube\b|\byoutu\.be\b/i.test(textBlob)) return "youtube";
  if (/\btelegram\b|\bt\.me\b/i.test(textBlob)) return "telegram";
  if (/\breddit\b|\bsubreddit\b|\bredd\.it\b/i.test(textBlob)) return "reddit";
  if (/\binstagram\b|\binsta\b/i.test(textBlob)) return "instagram";
  if (/\btiktok\b/i.test(textBlob)) return "tiktok";
  if (/\bfacebook\b/i.test(textBlob)) return "facebook";
  if (/\blinkedin\b/i.test(textBlob)) return "linkedin";
  if (/\btwitter\b|\bx\.com\b|\bx\s*\(twitter\)/i.test(textBlob)) return "twitter";
  if (/\bdiscord\b/i.test(textBlob)) return "discord";
  if (cat.includes("social")) return "social";

  return "other";
}

export function YouTubeLogoIcon({ className = "w-5 h-5" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className}>
      <path
        d="M23.498 6.186a3.016 3.016 0 0 0-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 0 0 .502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 0 0 2.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 0 0 2.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814Z"
        fill="#FF0000"
      />
      <path d="M9.545 15.568V8.432L15.818 12l-6.273 3.568Z" fill="#FFFFFF" />
    </svg>
  );
}

export function RedditLogoIcon({ className = "w-5 h-5" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className}>
      <circle cx="12" cy="12" r="11" fill="#FF4500" />
      <path
        d="M18.67 12.24a1.46 1.46 0 0 0-2.48-1.04 7.15 7.15 0 0 0-3.83-1.21l.65-3.07 2.13.45a1.04 1.04 0 1 0 .15-.82l-2.46-.52a.42.42 0 0 0-.5.32l-.74 3.47a7.17 7.17 0 0 0-3.88 1.21 1.46 1.46 0 1 0-1.61 2.39 2.9 2.9 0 0 0-.04.45c0 2.28 2.66 4.13 5.95 4.13s5.95-1.85 5.95-4.13c0-.15-.01-.3-.04-.45.5-.26.75-.69.75-1.18ZM9.25 13.3a1.04 1.04 0 1 1 2.08 0 1.04 1.04 0 0 1-2.08 0Zm5.82 2.75a3.7 3.7 0 0 1-3.07.92 3.7 3.7 0 0 1-3.07-.92.38.38 0 0 1 .54-.54c.53.53 1.43.73 2.53.73s2-.2 2.53-.73a.38.38 0 0 1 .54.54Zm-.2-1.71a1.04 1.04 0 1 1 0-2.08 1.04 1.04 0 0 1 0 2.08Z"
        fill="#FFFFFF"
      />
    </svg>
  );
}

export function InstagramLogoIcon({ className = "w-5 h-5" }: { className?: string }) {
  const gradId = React.useId();
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className}>
      <defs>
        <linearGradient id={gradId} x1="2" y1="22" x2="22" y2="2" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#F58529" />
          <stop offset="45%" stopColor="#DD2A7B" />
          <stop offset="100%" stopColor="#8134AF" />
        </linearGradient>
      </defs>
      <rect x="2" y="2" width="20" height="20" rx="5.5" fill={`url(#${gradId})`} />
      <rect x="5.5" y="5.5" width="13" height="13" rx="3.8" stroke="#FFFFFF" strokeWidth="1.8" />
      <circle cx="12" cy="12" r="3.1" stroke="#FFFFFF" strokeWidth="1.8" />
      <circle cx="16.2" cy="7.8" r="1.1" fill="#FFFFFF" />
    </svg>
  );
}

export function TikTokLogoIcon({ className = "w-5 h-5" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className}>
      <path
        d="M19.59 6.69a4.83 4.83 0 0 1-3.77-4.25V2h-3.45v13.67a2.89 2.89 0 0 1-5.2 1.74 2.89 2.89 0 0 1 2.31-4.64 2.93 2.93 0 0 1 .88.13V9.4a6.84 6.84 0 0 0-1-.05A6.33 6.33 0 0 0 5 20.1a6.34 6.34 0 0 0 10.86-4.43v-7a8.16 8.16 0 0 0 4.77 1.52v-3.4a4.85 4.85 0 0 1-1-.1z"
        fill="#25F4EE"
        transform="translate(-0.7, -0.5)"
      />
      <path
        d="M19.59 6.69a4.83 4.83 0 0 1-3.77-4.25V2h-3.45v13.67a2.89 2.89 0 0 1-5.2 1.74 2.89 2.89 0 0 1 2.31-4.64 2.93 2.93 0 0 1 .88.13V9.4a6.84 6.84 0 0 0-1-.05A6.33 6.33 0 0 0 5 20.1a6.34 6.34 0 0 0 10.86-4.43v-7a8.16 8.16 0 0 0 4.77 1.52v-3.4a4.85 4.85 0 0 1-1-.1z"
        fill="#FE2C55"
        transform="translate(0.7, 0.5)"
      />
      <path
        d="M19.59 6.69a4.83 4.83 0 0 1-3.77-4.25V2h-3.45v13.67a2.89 2.89 0 0 1-5.2 1.74 2.89 2.89 0 0 1 2.31-4.64 2.93 2.93 0 0 1 .88.13V9.4a6.84 6.84 0 0 0-1-.05A6.33 6.33 0 0 0 5 20.1a6.34 6.34 0 0 0 10.86-4.43v-7a8.16 8.16 0 0 0 4.77 1.52v-3.4a4.85 4.85 0 0 1-1-.1z"
        fill="#FFFFFF"
      />
    </svg>
  );
}

export function FacebookLogoIcon({ className = "w-5 h-5" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className}>
      <circle cx="12" cy="12" r="11" fill="#1877F2" />
      <path
        d="M15.4 15.1 15.9 12h-3v-2c0-.85.42-1.68 1.76-1.68H16V5.69s-1.24-.21-2.42-.21c-2.47 0-4.08 1.5-4.08 4.21V12H6.75v3.1h2.75v7.5a11 11 0 0 0 3.4 0v-7.5h2.5Z"
        fill="#FFFFFF"
      />
    </svg>
  );
}

export function LinkedInLogoIcon({ className = "w-5 h-5" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className}>
      <rect x="2" y="2" width="20" height="20" rx="4.5" fill="#0A66C2" />
      <path
        d="M8.1 10.1v7.4H5.6v-7.4h2.5Zm.16-2.32a1.4 1.4 0 1 1-2.81 0 1.4 1.4 0 0 1 2.81 0ZM18.4 13.1v4.4h-2.5v-4.1c0-.98-.35-1.65-1.23-1.65-.67 0-1.07.45-1.25.89-.06.15-.08.37-.08.59v4.27h-2.5s.03-6.93 0-7.4h2.5v1.05c.33-.51.93-1.24 2.26-1.24 1.65 0 2.8 1.08 2.8 3.19Z"
        fill="#FFFFFF"
      />
    </svg>
  );
}

export function XTwitterLogoIcon({ className = "w-4 h-4" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
      <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
    </svg>
  );
}

export function PlatformInlineIcon({
  platform,
  className = "w-4 h-4",
}: {
  platform: TaskPlatform;
  className?: string;
}) {
  switch (platform) {
    case "youtube":
      return <YouTubeLogoIcon className={className} />;
    case "reddit":
      return <RedditLogoIcon className={className} />;
    case "instagram":
      return <InstagramLogoIcon className={className} />;
    case "tiktok":
      return <TikTokLogoIcon className={className} />;
    case "facebook":
      return <FacebookLogoIcon className={className} />;
    case "linkedin":
      return <LinkedInLogoIcon className={className} />;
    case "twitter":
      return <XTwitterLogoIcon className={className} />;
    case "telegram":
      return <Send className={className} />;
    default:
      return null;
  }
}

export function getTaskPlatformAccentClass(platform: TaskPlatform): string {
  switch (platform) {
    case "youtube":
      return "text-red-400";
    case "reddit":
      return "text-orange-400";
    case "instagram":
      return "text-pink-400";
    case "tiktok":
      return "text-cyan-300";
    case "facebook":
      return "text-blue-400";
    case "linkedin":
      return "text-sky-400";
    case "twitter":
      return "text-slate-200";
    default:
      return "text-[#38bdf8]";
  }
}

interface TaskPlatformBadgeProps extends TaskPlatformInput {
  size?: "sm" | "md" | "lg";
  className?: string;
}

const SIZE_STYLES = {
  sm: { box: "w-9 h-9 rounded-xl", icon: "w-4 h-4", brand: "w-5 h-5" },
  md: { box: "w-10 h-10 rounded-xl", icon: "w-4.5 h-4.5", brand: "w-6 h-6" },
  lg: { box: "w-11 h-11 rounded-2xl", icon: "w-5 h-5", brand: "w-7 h-7" },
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
        <YouTubeLogoIcon className={dims.brand} />
      </div>
    );
  }

  if (platform === "reddit") {
    return (
      <div
        data-task-platform="reddit"
        aria-label="Reddit"
        className={`${dims.box} bg-[#FF4500]/15 border border-[#FF4500]/35 flex items-center justify-center shrink-0 shadow-sm shadow-orange-950/30 ${className}`}
      >
        <RedditLogoIcon className={dims.brand} />
      </div>
    );
  }

  if (platform === "instagram") {
    return (
      <div
        data-task-platform="instagram"
        aria-label="Instagram"
        className={`${dims.box} bg-pink-500/15 border border-pink-500/35 flex items-center justify-center shrink-0 shadow-sm shadow-pink-950/30 ${className}`}
      >
        <InstagramLogoIcon className={dims.brand} />
      </div>
    );
  }

  if (platform === "tiktok") {
    return (
      <div
        data-task-platform="tiktok"
        aria-label="TikTok"
        className={`${dims.box} bg-slate-950/90 border border-cyan-400/35 flex items-center justify-center shrink-0 shadow-sm shadow-cyan-950/30 ${className}`}
      >
        <TikTokLogoIcon className={dims.brand} />
      </div>
    );
  }

  if (platform === "facebook") {
    return (
      <div
        data-task-platform="facebook"
        aria-label="Facebook"
        className={`${dims.box} bg-[#1877F2]/15 border border-[#1877F2]/35 flex items-center justify-center shrink-0 shadow-sm shadow-blue-950/30 ${className}`}
      >
        <FacebookLogoIcon className={dims.brand} />
      </div>
    );
  }

  if (platform === "linkedin") {
    return (
      <div
        data-task-platform="linkedin"
        aria-label="LinkedIn"
        className={`${dims.box} bg-[#0A66C2]/15 border border-[#0A66C2]/35 flex items-center justify-center shrink-0 shadow-sm shadow-blue-950/30 ${className}`}
      >
        <LinkedInLogoIcon className={dims.brand} />
      </div>
    );
  }

  if (platform === "twitter") {
    return (
      <div
        data-task-platform="twitter"
        aria-label="X (Twitter)"
        className={`${dims.box} bg-slate-900 border border-white/25 text-white flex items-center justify-center shrink-0 shadow-sm ${className}`}
      >
        <XTwitterLogoIcon className={dims.icon} />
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

  if (platform === "social" || platform === "discord") {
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
