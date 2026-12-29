import React, { useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import {
  Users,
  ExternalLink,
  CheckCircle2,
  ShieldCheck,
  AlertCircle,
  Loader2,
  ArrowRight,
} from 'lucide-react';
import { openTgLink, tgHaptics } from '../lib/telegram';
import { Logo } from './Logo';
import { useI18n } from '../i18n';

interface ChannelJoinGateProps {
  channelUrl: string;
  channelUsername: string;
  verificationError?: string | null;
  isVerifying: boolean;
  onVerify: () => void;
}

export function ChannelJoinGate({
  channelUrl,
  channelUsername,
  verificationError,
  isVerifying,
  onVerify,
}: ChannelJoinGateProps) {
  const { t } = useI18n();
  const prefersReducedMotion = useReducedMotion();
  const [hasOpenedChannel, setHasOpenedChannel] = useState(false);

  const normalizedHandle = channelUsername.replace(/^@/, '') || 'PayvoraCommunity';
  const safeChannelUrl = channelUrl || `https://t.me/${normalizedHandle}`;

  const handleJoinChannel = () => {
    tgHaptics.impact('light');
    setHasOpenedChannel(true);
    openTgLink(safeChannelUrl);
  };

  const handleVerifyClick = () => {
    if (isVerifying) return;
    tgHaptics.impact('medium');
    onVerify();
  };

  return (
    <div className="min-h-[100dvh] w-full bg-[#F5F8FF] text-[#0B1528] flex flex-col items-center justify-center px-5 py-8">
      <motion.div
        initial={prefersReducedMotion ? false : { opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: prefersReducedMotion ? 0 : 0.32, ease: [0.16, 1, 0.3, 1] }}
        className="w-full max-w-md flex flex-col items-center"
      >
        {/* Clean Brand Header */}
        <div className="flex items-center gap-2.5 mb-7">
          <Logo className="w-8 h-8" iconClassName="w-4 h-4" />
          <span
            className="text-xl font-semibold tracking-tight text-[#0B1528]"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            Payvora
          </span>
        </div>

        {/* Main Matte Gate Surface */}
        <div className="w-full surface-card p-6 space-y-6">
          <div className="flex flex-col items-center text-center space-y-3.5">
            <div className="w-14 h-14 rounded-2xl bg-[#EEF4FF] border border-[#E3ECFA] flex items-center justify-center">
              <Users className="w-6 h-6 text-[#0B1528]" strokeWidth={1.8} />
            </div>

            <div className="space-y-1.5">
              <h1
                className="text-xl font-semibold text-[#0B1528] tracking-tight"
                style={{ fontFamily: 'var(--font-display)' }}
              >
                {t.gates.joinChannelTitle}
              </h1>
              <p className="text-xs text-[#5B6B84] leading-relaxed max-w-xs mx-auto">
                {t.gates.joinChannelBody}
              </p>
            </div>
          </div>

          {/* 2-Step Hairline Verification Guide */}
          <div className="rounded-xl bg-[#F5F8FF] border border-[#EEF3FC] divide-y divide-[#EEF3FC]">
            <div className="flex items-center gap-3 px-4 py-3.5">
              <div
                className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 text-xs font-semibold tabular-nums border ${
                  hasOpenedChannel
                    ? 'bg-[#059669]/10 text-[#059669] border-[#059669]/25'
                    : 'bg-[#EEF4FF] text-[#0B1528] border-[#E3ECFA]'
                }`}
              >
                {hasOpenedChannel ? <CheckCircle2 className="w-4 h-4" /> : '1'}
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-xs font-medium text-[#0B1528] truncate">
                  {t.gates.joinHandle(normalizedHandle)}
                </p>
                <p className="text-[11px] text-[#5B6B84] truncate mt-0.5">
                  {t.gates.step1Desc}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-3 px-4 py-3.5">
              <div className="w-7 h-7 rounded-lg bg-[#EEF4FF] text-[#5B6B84] border border-[#E3ECFA] flex items-center justify-center shrink-0 text-xs font-semibold tabular-nums">
                2
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-xs font-medium text-[#0B1528] truncate">
                  {t.gates.verifyMembership}
                </p>
                <p className="text-[11px] text-[#5B6B84] truncate mt-0.5">
                  {t.gates.step2Desc}
                </p>
              </div>
            </div>
          </div>

          {/* Inline Verification Error Banner */}
          {verificationError && (
            <div
              role="alert"
              className="flex items-start gap-2.5 p-3 rounded-xl bg-[#D97706]/[0.08] border border-[#D97706]/25 text-[#D97706] text-xs leading-relaxed"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{verificationError}</span>
            </div>
          )}

          {/* Action Buttons (>= 48px touch targets) */}
          <div className="space-y-2.5">
            <button
              type="button"
              onClick={handleJoinChannel}
              className="btn-secondary w-full min-h-[48px] px-4 py-3 text-sm font-medium flex items-center justify-center gap-2 cursor-pointer"
            >
              <Users className="w-4 h-4 text-[#5B6B84] shrink-0" />
              <span>{t.gates.joinHandle(normalizedHandle)}</span>
              <ExternalLink className="w-3.5 h-3.5 text-[#8A99B0] shrink-0" />
            </button>

            <button
              type="button"
              onClick={handleVerifyClick}
              disabled={isVerifying}
              className="btn-primary w-full min-h-[48px] px-4 py-3 text-sm font-semibold flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
            >
              {isVerifying ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                  <span>{t.gates.verifyingMembership}</span>
                </>
              ) : (
                <>
                  <span>{t.gates.verifyContinue}</span>
                  <ArrowRight className="w-4 h-4 shrink-0 rtl:rotate-180" />
                </>
              )}
            </button>
          </div>
        </div>

        {/* Quiet Security Footer */}
        <div className="mt-5 flex items-center justify-center gap-1.5 text-[11px] text-[#8A99B0]">
          <ShieldCheck className="w-3.5 h-3.5 text-[#0D5BFF] shrink-0" />
          <span>{t.gates.verifiedFooter}</span>
        </div>
      </motion.div>
    </div>
  );
}
