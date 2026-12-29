import React from 'react';
import { BrandShieldIcon } from './HudIcons';

interface NetShieldLoaderProps {
  message?: string;
  overlay?: boolean;
}

export const NetShieldLoader: React.FC<NetShieldLoaderProps> = ({
  message = 'Initializing NetShield AI...',
  overlay = false,
}) => {
  return (
    <div
      className={`${
        overlay ? 'fixed inset-0 z-[100] backdrop-blur-sm bg-[#010612]/95' : 'min-h-screen w-full cyber-bg'
      } flex flex-col items-center justify-center p-6 text-center select-none`}
      role="status"
      aria-live="polite"
    >
      <div className="relative flex items-center justify-center w-36 h-36 sm:w-44 sm:h-44">
        <svg
          className="ns-loader-ring-outer absolute inset-0 w-full h-full"
          viewBox="0 0 120 120"
          fill="none"
          aria-hidden="true"
        >
          <circle
            cx="60"
            cy="60"
            r="54"
            stroke="#00d9ff"
            strokeOpacity="0.45"
            strokeWidth="2"
            strokeDasharray="18 10 6 10"
            strokeLinecap="round"
          />
        </svg>

        <svg
          className="ns-loader-ring-inner absolute inset-3 w-[calc(100%-24px)] h-[calc(100%-24px)]"
          viewBox="0 0 120 120"
          fill="none"
          aria-hidden="true"
        >
          <circle
            cx="60"
            cy="60"
            r="50"
            stroke="#00ff88"
            strokeOpacity="0.6"
            strokeWidth="2"
            strokeDasharray="10 14"
            strokeLinecap="round"
          />
        </svg>

        <div className="ns-loader-pulse relative z-10 flex items-center justify-center">
          <BrandShieldIcon className="w-16 h-18 sm:w-20 sm:h-22 drop-shadow-[0_0_20px_rgba(0,217,255,0.6)]" />
        </div>
      </div>

      <div className="mt-5 space-y-1.5">
        <div className="font-display text-2xl sm:text-3xl font-bold tracking-[0.14em] text-[#24dcff] glow-text-cyan uppercase">
          NetShield AI
        </div>
        <div className="text-xs sm:text-sm font-mono text-[#8bc9ff]">{message}</div>
      </div>

      <div className="mt-5 w-56 sm:w-72 h-1.5 rounded-full bg-[#072042] border border-[#00d9ff]/30 overflow-hidden">
        <div className="ns-loader-sweep h-full w-2/5 rounded-full bg-gradient-to-r from-[#00d9ff] via-[#00ff88] to-[#00d9ff]" />
      </div>
    </div>
  );
};
