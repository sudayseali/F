export function Logo({ className = "w-9 h-9", iconClassName = "w-5 h-5" }: { className?: string; iconClassName?: string }) {
  return (
    <div
      className={`${className} payvora-logo-mark rounded-xl bg-white border border-[#DCE8FF] shadow-[0_3px_12px_rgba(13,91,255,0.12)] flex items-center justify-center shrink-0`}
      aria-hidden="true"
    >
      <svg
        viewBox="0 0 24 24"
        fill="none"
        className={iconClassName}
        xmlns="http://www.w3.org/2000/svg"
      >
        <path
          d="M7.5 18.5V6h5.7a4.2 4.2 0 0 1 0 8.4H7.5"
          stroke="#0D5BFF"
          strokeWidth="3"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <circle cx="16.2" cy="17.2" r="2" fill="#0D5BFF" />
      </svg>
    </div>
  );
}
