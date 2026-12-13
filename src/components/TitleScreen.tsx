import React from 'react';
import { Play, Volume2, VolumeX, Wrench } from 'lucide-react';
import { GameMode, SavedProgress } from '../game/types';

interface TitleScreenProps {
  mode: GameMode;
  progress: SavedProgress;
  muted: boolean;
  onSelectMode: (mode: GameMode) => void;
  onStart: () => void;
  onOpenShop: () => void;
  onToggleMute: () => void;
}

export const TitleScreen: React.FC<TitleScreenProps> = ({
  mode,
  progress,
  muted,
  onSelectMode,
  onStart,
  onOpenShop,
  onToggleMute,
}) => {
  return (
    <div className="fixed inset-0 z-20 pointer-events-none flex flex-col justify-between p-6 sm:p-10">
      {/* Subtle top-left radial readability scrim leaving the glowing alpine town wide open */}
      <div
        className="fixed inset-0 pointer-events-none"
        style={{
          background:
            'radial-gradient(circle at 18% 28%, rgba(16, 25, 40, 0.72) 0%, rgba(16, 25, 40, 0.34) 44%, rgba(16, 25, 40, 0.08) 100%)',
        }}
      />

      {/* Top row: quiet progress stats + audio toggle */}
      <div className="relative z-10 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3 text-xs font-medium text-[#D8E6F5]">
          <span className="font-mono-num">Shift {progress.shift}</span>
          <span aria-hidden="true" className="text-[#7E97B4]">·</span>
          <span className="font-mono-num">{progress.coins.toLocaleString()} Coins</span>
          {progress.bestCombo > 1 && (
            <>
              <span aria-hidden="true" className="text-[#7E97B4]">·</span>
              <span className="font-mono-num">Best Drift {progress.bestCombo.toFixed(1)}x</span>
            </>
          )}
        </div>

        <button
          type="button"
          onClick={onToggleMute}
          className="pointer-events-auto inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold text-[#F4F7FB] bg-[#162234]/90 border border-[#324663] hover:bg-[#1E2E46] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          aria-label={muted ? 'Unmute audio' : 'Mute audio'}
        >
          {muted ? <VolumeX className="w-4 h-4 text-[#9FB3C8]" /> : <Volume2 className="w-4 h-4 text-[#F59E0B]" />}
          <span>{muted ? 'Sound Off' : 'Sound On'}</span>
        </button>
      </div>

      {/* Main title lockup anchored in left negative space so center-right town shines */}
      <div className="relative z-10 max-w-md my-auto">
        {/* Bespoke inline SVG alpine emblem + title lockup */}
        <svg
          viewBox="0 0 420 132"
          className="w-full max-w-[390px] h-auto mb-3 drop-shadow-[0_6px_18px_rgba(8,14,24,0.6)]"
          role="img"
          aria-label="Pinecrest Plow"
        >
          {/* Snow-capped mountain crest + pine silhouette */}
          <g transform="translate(4, 6)">
            <polygon points="34,42 58,8 82,42" fill="#2A405C" />
            <polygon points="58,8 48,22 55,20 58,25 63,20 68,22" fill="#F4F8FF" />
            <polygon points="6,42 26,16 46,42" fill="#1F334B" />
            <polygon points="26,16 19,26 24,25 27,28 33,25" fill="#E6F0FC" />
            {/* Curved yellow plow blade emblem bar */}
            <path
              d="M2 46 Q46 38 92 46 L88 53 Q46 46 6 53 Z"
              fill="#F59E0B"
            />
            <rect x="6" y="53" width="82" height="3" rx="1.5" fill="#FDE68A" />
          </g>

          <text
            x="108"
            y="47"
            fill="#F8FAFC"
            fontFamily="Bricolage Grotesque, sans-serif"
            fontWeight="800"
            fontSize="40"
            letterSpacing="-0.8"
          >
            PINECREST
          </text>
          <text
            x="109"
            y="95"
            fill="#FBBF24"
            fontFamily="Bricolage Grotesque, sans-serif"
            fontWeight="800"
            fontSize="48"
            letterSpacing="1.2"
          >
            PLOW
          </text>
          <line x1="109" y1="108" x2="262" y2="108" stroke="#60A5FA" strokeWidth="2.5" strokeLinecap="round" opacity="0.8" />
          <text
            x="109"
            y="125"
            fill="#D8E6F5"
            fontFamily="Plus Jakarta Sans, sans-serif"
            fontWeight="600"
            fontSize="13"
            letterSpacing="0.6"
          >
            Cozy Alpine Snow-Clearing
          </text>
        </svg>

        <p className="text-sm leading-relaxed text-[#E3EDF7] mb-5 max-w-sm">
          Carve clean streets through mountain snowdrifts, chain power-drift combos around the town square, and upgrade your rig at the timber garage.
        </p>

        {/* Functional mode selector */}
        <div className="pointer-events-auto inline-flex items-center gap-1 p-1 rounded-lg bg-[#141F30]/92 border border-[#2C3F59] mb-5">
          <button
            type="button"
            onClick={() => onSelectMode('shift')}
            className={`px-3.5 py-2 rounded-md text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              mode === 'shift'
                ? 'bg-[#F59E0B] text-[#111827]'
                : 'text-[#C5D5E8] hover:text-white'
            }`}
          >
            Shift Challenge
          </button>
          <button
            type="button"
            onClick={() => onSelectMode('cozy')}
            className={`px-3.5 py-2 rounded-md text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              mode === 'cozy'
                ? 'bg-[#38BDF8] text-[#0F172A]'
                : 'text-[#C5D5E8] hover:text-white'
            }`}
          >
            Cozy Free Plow
          </button>
        </div>

        {/* Primary CTA + Secondary Workshop button */}
        <div className="pointer-events-auto flex items-center gap-3">
          <button
            type="button"
            onClick={onStart}
            className="inline-flex items-center gap-2.5 px-6 py-3 rounded-xl text-sm font-bold text-[#111827] bg-[#F59E0B] hover:bg-[#FBBF24] active:scale-[0.98] transition-all shadow-[0_8px_24px_rgba(245,158,11,0.35)] whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Play className="w-4 h-4 fill-current" />
            <span>Start Clearing</span>
          </button>

          <button
            type="button"
            onClick={onOpenShop}
            className="inline-flex items-center gap-2 px-4 py-3 rounded-xl text-sm font-semibold text-[#F4F7FB] bg-[#162234]/92 border border-[#324663] hover:bg-[#21334E] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Wrench className="w-4 h-4 text-[#FBBF24]" />
            <span>Workshop</span>
          </button>
        </div>
      </div>

      {/* Single flat control-hint line */}
      <div className="relative z-10 flex items-center justify-between gap-4">
        <p className="text-xs font-medium text-[#D6E4F3] bg-[#131E2E]/88 border border-[#2B3E57] rounded-lg px-3.5 py-2">
          WASD / Arrows Drive · Space Power Drift · Shift Turbo Boost · B Workshop · H Horn · Esc Pause
        </p>
      </div>
    </div>
  );
};
