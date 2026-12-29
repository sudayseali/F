export function PayvoraSpinner({
  size = "md",
  className = "",
}: {
  size?: "xs" | "sm" | "md" | "lg";
  className?: string;
}) {
  const dims =
    size === "xs"
      ? "w-3.5 h-3.5 border-[1.75px]"
      : size === "sm"
      ? "w-4 h-4 border-2"
      : size === "lg"
      ? "w-8 h-8 border-[2.5px]"
      : "w-6 h-6 border-2";

  return (
    <span
      role="status"
      aria-label="Loading"
      className={`inline-block rounded-full border-[#0D5BFF]/20 border-t-current animate-spin shrink-0 ${dims} ${className}`}
    />
  );
}

export function PayvoraLoadingState({
  message,
  size = "md",
  className = "",
}: {
  message?: string;
  size?: "sm" | "md" | "lg";
  className?: string;
}) {
  return (
    <div className={`flex flex-col items-center justify-center gap-3 text-center ${className}`}>
      <PayvoraSpinner size={size} className="text-[#0D5BFF]" />
      {message && (
        <p className="text-xs font-medium text-[#5B6B84]">{message}</p>
      )}
    </div>
  );
}
