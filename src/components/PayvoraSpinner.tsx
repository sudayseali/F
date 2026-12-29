import React from 'react';
import { motion } from 'motion/react';

interface PayvoraSpinnerProps {
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  className?: string;
  glow?: boolean;
}

export function PayvoraSpinner({ size = 'md', className = '' }: PayvoraSpinnerProps) {
  const sizeMap = {
    xs: 'w-3.5 h-3.5 border-[1.75px]',
    sm: 'w-4 h-4 border-[2px]',
    md: 'w-5 h-5 border-[2px]',
    lg: 'w-7 h-7 border-[2.5px]',
    xl: 'w-10 h-10 border-[3px]',
  };

  return (
    <motion.div
      animate={{ rotate: 360 }}
      transition={{ duration: 0.75, repeat: Infinity, ease: 'linear' }}
      className={`rounded-full border-white/15 border-t-current shrink-0 ${sizeMap[size]} ${className}`}
      aria-hidden="true"
    />
  );
}

interface PayvoraLoadingStateProps {
  message?: string;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

export function PayvoraLoadingState({
  message = 'Loading...',
  size = 'md',
  className = 'py-10',
}: PayvoraLoadingStateProps) {
  return (
    <div className={`flex flex-col items-center justify-center gap-3 text-center ${className}`}>
      <PayvoraSpinner size={size} className="text-[#F5F7FA]" />
      {message && (
        <span className="text-xs font-medium text-[#98A2B3]">
          {message}
        </span>
      )}
    </div>
  );
}
