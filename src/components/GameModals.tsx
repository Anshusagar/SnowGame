import React from 'react';
import { ArrowRight, Play, RotateCcw, Trophy, Wrench } from 'lucide-react';
import { GameMode, HudSnapshot } from '../game/types';

interface PauseModalProps {
  mode: GameMode;
  onResume: () => void;
  onOpenShop: () => void;
  onRestartShift: () => void;
  onToggleMode: (mode: GameMode) => void;
  onBackToTitle: () => void;
}

export const PauseModal: React.FC<PauseModalProps> = ({
  mode,
  onResume,
  onOpenShop,
  onRestartShift,
  onToggleMode,
  onBackToTitle,
}) => {
  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center p-4 bg-[#0B121E]/76">
      <div className="w-full max-w-sm rounded-2xl bg-[#152031] border border-[#324866] shadow-[0_24px_64px_rgba(4,9,18,0.75)] p-6">
        <h2 className="font-display text-2xl font-extrabold text-[#F8FAFC] mb-1">
          Shift Paused
        </h2>
        <p className="text-xs text-[#9BB4CF] mb-5">
          Take a warm cocoa break or fine-tune your snowplow.
        </p>

        <div className="flex flex-col gap-2.5">
          <button
            type="button"
            onClick={onResume}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl text-sm font-bold text-[#111827] bg-[#F59E0B] hover:bg-[#FBBF24] transition-colors cursor-pointer"
          >
            <Play className="w-4 h-4 fill-current" />
            <span>Resume Plowing</span>
          </button>

          <button
            type="button"
            onClick={onOpenShop}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold text-[#F8FAFC] bg-[#1E2E44] border border-[#324866] hover:bg-[#283D5A] transition-colors cursor-pointer"
          >
            <Wrench className="w-4 h-4 text-[#FBBF24]" />
            <span>Timber Workshop</span>
          </button>

          <button
            type="button"
            onClick={onRestartShift}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold text-[#D8E6F5] bg-[#1B2A3E] hover:bg-[#243752] transition-colors cursor-pointer"
          >
            <RotateCcw className="w-4 h-4" />
            <span>Reset Fresh Snow</span>
          </button>

          <button
            type="button"
            onClick={() => onToggleMode(mode === 'shift' ? 'cozy' : 'shift')}
            className="w-full px-4 py-2.5 rounded-xl text-xs font-semibold text-[#7DD3FC] bg-[#18263A] hover:bg-[#21334D] transition-colors cursor-pointer"
          >
            {mode === 'shift' ? 'Switch to Cozy Free Plow (No Timer)' : 'Switch to Shift Challenge (Timed)'}
          </button>

          <button
            type="button"
            onClick={onBackToTitle}
            className="w-full px-4 py-2 rounded-xl text-xs font-medium text-[#9BB4CF] hover:text-white transition-colors cursor-pointer mt-1"
          >
            Return to Title Screen
          </button>
        </div>
      </div>
    </div>
  );
};

interface VictoryModalProps {
  hud: HudSnapshot;
  onNextShift: () => void;
  onOpenShop: () => void;
}

export const VictoryModal: React.FC<VictoryModalProps> = ({
  hud,
  onNextShift,
  onOpenShop,
}) => {
  const s = hud.lastShiftSummary;
  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center p-4 bg-[#0B121E]/78">
      <div className="w-full max-w-md rounded-2xl bg-[#152031] border border-[#F59E0B]/70 shadow-[0_24px_64px_rgba(4,9,18,0.8)] p-6">
        <div className="flex items-center gap-3 mb-2">
          <div className="w-10 h-10 rounded-xl bg-[#F59E0B]/18 border border-[#F59E0B]/50 flex items-center justify-center">
            <Trophy className="w-5 h-5 text-[#FBBF24]" />
          </div>
          <div>
            <h2 className="font-display text-2xl font-extrabold text-[#F8FAFC]">
              Shift {hud.shift} Complete!
            </h2>
            <p className="text-xs text-[#9BB4CF]">
              Pinecrest roads are clear and ready for morning cocoa runs.
            </p>
          </div>
        </div>

        {s && (
          <div className="my-5 divide-y divide-[#25364D] rounded-xl bg-[#1B2A3F] border border-[#2B405D] px-4">
            <div className="flex items-center justify-between py-2.5 text-sm">
              <span className="text-[#A8C0D9]">Roads Cleared</span>
              <span className="font-mono-num font-bold text-[#34D399]">{s.clearPercent}%</span>
            </div>
            <div className="flex items-center justify-between py-2.5 text-sm">
              <span className="text-[#A8C0D9]">Peak Drift Combo</span>
              <span className="font-mono-num font-bold text-[#FBBF24]">x{s.maxCombo.toFixed(1)}</span>
            </div>
            <div className="flex items-center justify-between py-2.5 text-sm">
              <span className="text-[#A8C0D9]">Time Bonus</span>
              <span className="font-mono-num font-bold text-[#F8FAFC]">+{s.timeBonus} Coins</span>
            </div>
            {s.spotlessBonus > 0 && (
              <div className="flex items-center justify-between py-2.5 text-sm">
                <span className="text-[#A8C0D9]">Spotless Town Bonus</span>
                <span className="font-mono-num font-bold text-[#7DD3FC]">+{s.spotlessBonus} Coins</span>
              </div>
            )}
            <div className="flex items-center justify-between py-3 text-base">
              <span className="font-semibold text-[#F8FAFC]">Shift Earnings</span>
              <span className="font-mono-num font-bold text-[#FBBF24]">+{s.shiftCoins} Coins</span>
            </div>
          </div>
        )}

        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onOpenShop}
            className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl text-sm font-semibold text-[#F8FAFC] bg-[#1E2E44] border border-[#324866] hover:bg-[#283D5A] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Wrench className="w-4 h-4 text-[#FBBF24]" />
            <span>Upgrade Rig</span>
          </button>

          <button
            type="button"
            onClick={onNextShift}
            className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl text-sm font-bold text-[#111827] bg-[#F59E0B] hover:bg-[#FBBF24] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <span>Next Shift</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
};

interface GameOverModalProps {
  hud: HudSnapshot;
  onRetry: () => void;
  onOpenShop: () => void;
  onSwitchCozy: () => void;
}

export const GameOverModal: React.FC<GameOverModalProps> = ({
  hud,
  onRetry,
  onOpenShop,
  onSwitchCozy,
}) => {
  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center p-4 bg-[#0B121E]/78">
      <div className="w-full max-w-md rounded-2xl bg-[#152031] border border-[#324866] shadow-[0_24px_64px_rgba(4,9,18,0.8)] p-6">
        <h2 className="font-display text-2xl font-extrabold text-[#F8FAFC] mb-1">
          Snowstorm Won This Round
        </h2>
        <p className="text-sm text-[#A8C0D9] mb-4">
          You cleared <span className="font-mono-num font-bold text-[#F8FAFC]">{hud.clearPercent}%</span> of Pinecrest (goal: {hud.targetPercent}%). You kept all{' '}
          <span className="font-mono-num font-bold text-[#FBBF24]">{hud.shiftEarnedCoins} Coins</span> earned this shift!
        </p>

        <div className="flex flex-col gap-2.5">
          <button
            type="button"
            onClick={onRetry}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl text-sm font-bold text-[#111827] bg-[#F59E0B] hover:bg-[#FBBF24] transition-colors cursor-pointer"
          >
            <RotateCcw className="w-4 h-4" />
            <span>Retry Shift {hud.shift}</span>
          </button>

          <button
            type="button"
            onClick={onOpenShop}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold text-[#F8FAFC] bg-[#1E2E44] border border-[#324866] hover:bg-[#283D5A] transition-colors cursor-pointer"
          >
            <Wrench className="w-4 h-4 text-[#FBBF24]" />
            <span>Spend Coins at Workshop</span>
          </button>

          <button
            type="button"
            onClick={onSwitchCozy}
            className="w-full px-4 py-2 rounded-xl text-xs font-semibold text-[#7DD3FC] hover:text-white transition-colors cursor-pointer"
          >
            Try Cozy Free Plow Mode (No Timer)
          </button>
        </div>
      </div>
    </div>
  );
};
