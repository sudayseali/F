import React from 'react';

interface LogoProps {
  className?: string;
  iconClassName?: string;
}

export function Logo({
  className = 'w-9 h-9',
  iconClassName = 'w-5 h-5',
}: LogoProps) {
  return (
    <div
      className={`rounded-xl bg-gradient-to-br from-[#0284c7] via-[#1e40af] to-[#4c1d95] border border-white/15 shadow-[0_8px_22px_rgba(2,132,199,0.38)] flex items-center justify-center shrink-0 ${className}`}
    >
      <svg className={`text-white ${iconClassName}`} viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <path
          d="M7 18V6h6.2a4.3 4.3 0 0 1 0 8.6H7"
          stroke="currentColor"
          strokeWidth="2.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M11 10.3h2.2a1.8 1.8 0 0 1 0 3.6H11"
          stroke="#38bdf8"
          strokeWidth="2"
          strokeLinecap="round"
        />
      </svg>
    </div>
  );
}
