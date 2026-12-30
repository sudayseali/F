import React, { useState } from "react";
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
  | "snapchat"
  | "github"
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

/**
 * Sliced 3D social/platform icon assets provided by the user (/public/assets/task-icons/).
 */
export const TASK_PLATFORM_ICON_PATHS: Partial<Record<TaskPlatform, string>> = {
  youtube: "/assets/task-icons/youtube.png",
  facebook: "/assets/task-icons/facebook.png",
  twitter: "/assets/task-icons/twitter.png",
  linkedin: "/assets/task-icons/linkedin.png",
  snapchat: "/assets/task-icons/snapchat.png",
  instagram: "/assets/task-icons/instagram.png",
  reviews: "/assets/task-icons/reviews.png",
  reddit: "/assets/task-icons/reddit.png",
  telegram: "/assets/task-icons/telegram.png",
  github: "/assets/task-icons/github.png",
  tiktok: "/assets/task-icons/tiktok.png",
  discord: "/assets/task-icons/discord.png",
};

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
  if (
    host === "snapchat.com" ||
    host.endsWith(".snapchat.com") ||
    rawUrl.includes("snapchat.com/")
  ) {
    return "snapchat";
  }
  if (
    host === "github.com" ||
    host.endsWith(".github.com") ||
    rawUrl.includes("github.com/")
  ) {
    return "github";
  }
  if (host === "discord.gg" || host === "discord.com" || host.endsWith(".discord.com")) {
    return "discord";
  }
  if (host === "trustpilot.com" || host.endsWith(".trustpilot.com")) {
    return "reviews";
  }

  // 2. Explicit category detection
  if (cat.includes("youtube")) return "youtube";
  if (cat.includes("telegram")) return "telegram";
  if (cat.includes("reddit")) return "reddit";
  if (cat.includes("instagram")) return "instagram";
  if (cat.includes("tiktok")) return "tiktok";
  if (cat.includes("facebook")) return "facebook";
  if (cat.includes("linkedin")) return "linkedin";
  if (cat.includes("twitter") || cat === "x" || cat.startsWith("x (") || cat.startsWith("x/")) return "twitter";
  if (cat.includes("snapchat") || cat === "snap") return "snapchat";
  if (cat.includes("github")) return "github";
  if (cat.includes("discord")) return "discord";
  if (cat.includes("website") || cat.includes("web") || cat.includes("visit")) return "website";
  if (cat.includes("review") || cat.includes("rating") || cat.includes("trustpilot")) return "reviews";
  if (cat.includes("app") || cat.includes("game") || cat.includes("install")) return "apps";
  if (cat.includes("sign up") || cat.includes("signup") || cat.includes("register")) return "signup";

  // 3. Title / description keyword fallback
  if (/\byoutube\b|\byoutu\.be\b/i.test(textBlob)) return "youtube";
  if (/\btelegram\b|\bt\.me\b/i.test(textBlob)) return "telegram";
  if (/\breddit\b|\bsubreddit\b|\bredd\.it\b/i.test(textBlob)) return "reddit";
  if (/\binstagram\b|\binsta\b/i.test(textBlob)) return "instagram";
  if (/\btiktok\b/i.test(textBlob)) return "tiktok";
  if (/\bfacebook\b/i.test(textBlob)) return "facebook";
  if (/\blinkedin\b/i.test(textBlob)) return "linkedin";
  if (/\btwitter\b|\bx\.com\b|\bx\s*\(twitter\)/i.test(textBlob)) return "twitter";
  if (/\bsnapchat\b/i.test(textBlob)) return "snapchat";
  if (/\bgithub\b/i.test(textBlob)) return "github";
  if (/\bdiscord\b/i.test(textBlob)) return "discord";
  if (/\btrustpilot\b/i.test(textBlob)) return "reviews";
  if (cat.includes("social")) return "social";

  return "other";
}

export function YouTubeLogoIcon({ className = "w-5 h-5" }: { className?: string }) {
  return (
    <img
      src="/assets/task-icons/youtube.png"
      alt="YouTube"
      className={`${className} object-contain`}
    />
  );
}

export function RedditLogoIcon({ className = "w-5 h-5" }: { className?: string }) {
  return (
    <img
      src="/assets/task-icons/reddit.png"
      alt="Reddit"
      className={`${className} object-contain`}
    />
  );
}

export function InstagramLogoIcon({ className = "w-5 h-5" }: { className?: string }) {
  return (
    <img
      src="/assets/task-icons/instagram.png"
      alt="Instagram"
      className={`${className} object-contain`}
    />
  );
}

export function TikTokLogoIcon({ className = "w-5 h-5" }: { className?: string }) {
  return (
    <img
      src="/assets/task-icons/tiktok.png"
      alt="TikTok"
      className={`${className} object-contain`}
    />
  );
}

export function FacebookLogoIcon({ className = "w-5 h-5" }: { className?: string }) {
  return (
    <img
      src="/assets/task-icons/facebook.png"
      alt="Facebook"
      className={`${className} object-contain`}
    />
  );
}

export function LinkedInLogoIcon({ className = "w-5 h-5" }: { className?: string }) {
  return (
    <img
      src="/assets/task-icons/linkedin.png"
      alt="LinkedIn"
      className={`${className} object-contain`}
    />
  );
}

export function XTwitterLogoIcon({ className = "w-4 h-4" }: { className?: string }) {
  return (
    <img
      src="/assets/task-icons/twitter.png"
      alt="X"
      className={`${className} object-contain`}
    />
  );
}

export function PlatformInlineIcon({
  platform,
  className = "w-4 h-4",
}: {
  platform: TaskPlatform;
  className?: string;
}) {
  const src = TASK_PLATFORM_ICON_PATHS[platform];
  if (src) {
    return (
      <img
        src={src}
        alt={platform}
        loading="eager"
        decoding="sync"
        className={`${className} object-contain shrink-0`}
      />
    );
  }
  if (platform === "telegram") {
    return <Send className={className} />;
  }
  return null;
}

export function getTaskPlatformAccentClass(platform: TaskPlatform): string {
  switch (platform) {
    case "youtube":
      return "text-[#FF0000]";
    case "reddit":
      return "text-orange-600";
    case "instagram":
      return "text-pink-600";
    case "tiktok":
      return "text-[#0B1528]";
    case "facebook":
      return "text-blue-600";
    case "linkedin":
      return "text-sky-700";
    case "twitter":
      return "text-[#0B1528]";
    case "snapchat":
      return "text-amber-600";
    case "github":
      return "text-[#0B1528]";
    case "discord":
      return "text-indigo-600";
    case "reviews":
      return "text-emerald-600";
    default:
      return "text-[#0D5BFF]";
  }
}

interface TaskPlatformBadgeProps extends TaskPlatformInput {
  size?: "sm" | "md" | "lg";
  className?: string;
}

const SIZE_STYLES = {
  sm: { box: "w-10 h-10 rounded-xl", icon: "w-4.5 h-4.5", img: "w-9 h-9" },
  md: { box: "w-11 h-11 rounded-2xl", icon: "w-5 h-5", img: "w-10 h-10" },
  lg: { box: "w-14 h-14 rounded-2xl", icon: "w-6 h-6", img: "w-12 h-12" },
};

const PLATFORM_LABELS: Record<TaskPlatform, string> = {
  youtube: "YouTube",
  telegram: "Telegram",
  reddit: "Reddit",
  instagram: "Instagram",
  tiktok: "TikTok",
  facebook: "Facebook",
  linkedin: "LinkedIn",
  twitter: "X (Twitter)",
  snapchat: "Snapchat",
  github: "GitHub",
  discord: "Discord",
  website: "Website",
  reviews: "Reviews",
  apps: "Apps",
  signup: "Sign Up",
  social: "Social",
  other: "Task",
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
  const [imgFailed, setImgFailed] = useState(false);

  const platform = detectTaskPlatform({
    category,
    title,
    description,
    targetUrl,
    verificationType,
  });
  const dims = SIZE_STYLES[size];
  const iconSrc = TASK_PLATFORM_ICON_PATHS[platform];

  if (iconSrc && !imgFailed) {
    return (
      <div
        data-task-platform={platform}
        aria-label={PLATFORM_LABELS[platform]}
        className={`${dims.box} flex items-center justify-center shrink-0 ${className}`}
      >
        <img
          src={iconSrc}
          alt={PLATFORM_LABELS[platform]}
          loading="eager"
          decoding="sync"
          onError={() => setImgFailed(true)}
          className={`${dims.img} object-contain`}
        />
      </div>
    );
  }

  if (platform === "website") {
    return (
      <div
        data-task-platform="website"
        aria-label="Website"
        className={`${dims.box} bg-[#EEF4FF] border border-[#DCE7FF] text-[#0D5BFF] flex items-center justify-center shrink-0 ${className}`}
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
        className={`${dims.box} bg-emerald-50 border border-emerald-200 text-emerald-600 flex items-center justify-center shrink-0 ${className}`}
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
        className={`${dims.box} bg-emerald-50 border border-emerald-200 text-emerald-600 flex items-center justify-center shrink-0 ${className}`}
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
        className={`${dims.box} bg-[#EEF4FF] border border-[#DCE7FF] text-[#0D5BFF] flex items-center justify-center shrink-0 ${className}`}
      >
        <UserPlus className={dims.icon} />
      </div>
    );
  }

  if (platform === "social") {
    return (
      <div
        data-task-platform="social"
        aria-label="Social"
        className={`${dims.box} bg-[#EEF4FF] border border-[#DCE7FF] text-[#0D5BFF] flex items-center justify-center shrink-0 ${className}`}
      >
        <Share2 className={dims.icon} />
      </div>
    );
  }

  if (platform === "telegram") {
    return (
      <div
        data-task-platform="telegram"
        aria-label="Telegram"
        className={`${dims.box} bg-sky-50 border border-sky-200 text-sky-600 flex items-center justify-center shrink-0 ${className}`}
      >
        <Send className={dims.icon} />
      </div>
    );
  }

  return (
    <div
      data-task-platform="other"
      aria-label="Task"
      className={`${dims.box} bg-[#EEF4FF] border border-[#DCE7FF] text-[#0D5BFF] flex items-center justify-center shrink-0 ${className}`}
    >
      <CheckSquare className={dims.icon} />
    </div>
  );
}
