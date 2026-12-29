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
      className={`rounded-xl bg-[#F5F7FA] flex items-center justify-center shrink-0 ${className}`}
    >
      <svg className={iconClassName} viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <path
          d="M7.5 18.5V6h5.7a4.2 4.2 0 0 1 0 8.4H7.5"
          stroke="#0B0D10"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <circle cx="16.5" cy="17.2" r="2" fill="#2563EB" />
      </svg>
    </div>
  );
}
