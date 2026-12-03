import React, { useEffect } from 'react';
import nekoIcon from '../assets/neko-icon.png';

const BURST_STARS = [
  { size: 22, tx: '-112px', ty: '-76px', rot: '65deg', delay: '0.28', color: '#38bdf8' },
  { size: 18, tx: '118px', ty: '-68px', rot: '-80deg', delay: '0.30', color: '#fbbf24' },
  { size: 16, tx: '-134px', ty: '18px', rot: '45deg', delay: '0.32', color: '#a78bfa' },
  { size: 20, tx: '132px', ty: '28px', rot: '90deg', delay: '0.29', color: '#60a5fa' },
  { size: 15, tx: '-38px', ty: '-124px', rot: '-50deg', delay: '0.31', color: '#fbbf24' },
  { size: 17, tx: '48px', ty: '-120px', rot: '70deg', delay: '0.33', color: '#38bdf8' },
  { size: 14, tx: '-94px', ty: '84px', rot: '-60deg', delay: '0.34', color: '#fbbf24' },
  { size: 16, tx: '96px', ty: '88px', rot: '55deg', delay: '0.32', color: '#a78bfa' },
];

const TWINKLE_STARS = [
  { size: 20, tx: '82px', ty: '-82px', delay: '0.38', color: '#fbbf24' },
  { size: 15, tx: '-86px', ty: '-38px', delay: '0.42', color: '#38bdf8' },
  { size: 14, tx: '90px', ty: '54px', delay: '0.44', color: '#a78bfa' },
];

export const IntroSplash: React.FC<{ onDone: () => void }> = ({ onDone }) => {
  useEffect(() => {
    const timer = setTimeout(onDone, 2120);
    return () => clearTimeout(timer);
  }, [onDone]);

  return (
    <div className="fixed inset-0 top-10 z-50 flex flex-col items-center justify-center pointer-events-none neko-intro-overlay">
      <div className="relative w-[380px] h-[310px] flex items-center justify-center">
        <div
          className="absolute w-60 h-60 blur-[36px] opacity-0 neko-aurora-blob-1"
          style={{ borderRadius: '46% 54% 62% 38% / 44% 52% 48% 56%' }}
        />
        <div
          className="absolute w-60 h-60 blur-[36px] opacity-0 neko-aurora-blob-2"
          style={{ borderRadius: '46% 54% 62% 38% / 44% 52% 48% 56%' }}
        />
        <div className="absolute w-36 h-36 rounded-full opacity-0 scale-75 neko-ripple-1" />
        <div className="absolute w-36 h-36 rounded-full opacity-0 scale-75 neko-ripple-2" />

        {/* Sparkling Stars */}
        <div className="absolute inset-0 z-10 pointer-events-none">
          {BURST_STARS.map((s, idx) => (
            <svg
              key={`b-${idx}`}
              width={s.size}
              height={s.size}
              viewBox="0 0 24 24"
              className="absolute left-1/2 top-1/2 opacity-0 neko-star-burst"
              style={
                {
                  '--tx': s.tx,
                  '--ty': s.ty,
                  '--rot': s.rot,
                  '--delay': `calc(var(--intro-dur) * ${s.delay})`,
                  color: s.color,
                } as React.CSSProperties
              }
            >
              <path
                fill="currentColor"
                d="M12 1L14.8 9.2L23 12L14.8 14.8L12 23L9.2 14.8L1 12L9.2 9.2Z"
              />
            </svg>
          ))}
          {TWINKLE_STARS.map((s, idx) => (
            <svg
              key={`t-${idx}`}
              width={s.size}
              height={s.size}
              viewBox="0 0 24 24"
              className="absolute left-1/2 top-1/2 opacity-0 neko-star-twinkle"
              style={
                {
                  '--tx': s.tx,
                  '--ty': s.ty,
                  '--delay': `calc(var(--intro-dur) * ${s.delay})`,
                  color: s.color,
                } as React.CSSProperties
              }
            >
              <path
                fill="currentColor"
                d="M12 1L14.8 9.2L23 12L14.8 14.8L12 23L9.2 14.8L1 12L9.2 9.2Z"
              />
            </svg>
          ))}
        </div>

        <div className="relative z-10 w-32 h-32 rounded-[32px] p-1.5 bg-white/80 dark:bg-white/14 border border-white dark:border-white/24 shadow-[0_18px_46px_rgba(56,189,248,0.28)] overflow-hidden opacity-0 scale-[0.68] neko-intro-badge">
          <img
            src={nekoIcon}
            alt="Neko HUB"
            className="w-full h-full rounded-[26px] block object-cover"
          />
        </div>
      </div>

      <div className="mt-2 text-center opacity-0 translate-y-3 neko-intro-wordmark">
        <div className="text-[32px] font-bold tracking-[0.18em] text-[var(--fluent-text)] neko-intro-title">
          Neko HUB
        </div>
        <div className="mt-1.5 text-sm text-[var(--fluent-text-muted)]">
          外设统一驱动中心
        </div>
      </div>
    </div>
  );
};
