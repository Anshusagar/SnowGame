import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  ChevronDown,
  ChevronUp,
  Coins,
  Flag,
  Flame,
  Megaphone,
  Pause,
  Volume2,
  VolumeX,
  Wrench,
} from 'lucide-react';
import { HudSnapshot } from '../game/types';

interface GameHudProps {
  hud: HudSnapshot;
  muted: boolean;
  onBindMinimap: (canvas: HTMLCanvasElement | null) => void;
  onOpenShop: () => void;
  onPause: () => void;
  onToggleMute: () => void;
  onCycleCamera: () => void;
  onHonk: () => void;
  onFinishShiftEarly: () => void;
}

function formatTime(sec: number): string {
  const s = Math.max(0, Math.ceil(sec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}:${rem.toString().padStart(2, '0')}`;
}

export const GameHud: React.FC<GameHudProps> = ({
  hud,
  muted,
  onBindMinimap,
  onOpenShop,
  onPause,
  onToggleMute,
  onCycleCamera,
  onHonk,
  onFinishShiftEarly,
}) => {
  const minimapRef = useRef<HTMLCanvasElement | null>(null);
  const [dockOpen, setDockOpen] = useState(true);

  useEffect(() => {
    onBindMinimap(dockOpen ? minimapRef.current : null);
    return () => onBindMinimap(null);
  }, [dockOpen, onBindMinimap]);

  const canFinishEarly = hud.mode === 'shift' && hud.clearPercent >= hud.targetPercent;
  const lowTime = hud.mode === 'shift' && hud.timeRemaining <= 20;

  return (
    <div className="fixed inset-0 z-10 pointer-events-none flex flex-col justify-between p-4">
      {/* TOP PERIMETER CLUSTER */}
      <div className="flex items-start justify-between gap-4">
        {/* Top-Left: Town Snow Clear Progress + Shift Info */}
        <div className="pointer-events-auto bg-[#141F30]/92 border border-[#2C405C] rounded-xl px-4 py-3 min-w-[248px] shadow-[0_8px_22px_rgba(8,14,24,0.45)]">
          <div className="flex items-baseline justify-between gap-4 mb-1.5">
            <span className="text-xs font-semibold text-[#9EC2E6]">
              Shift {hud.shift} · {hud.shiftName}
            </span>
            <span
              className={`font-mono-num text-sm font-bold ${
                lowTime ? 'text-[#F87171]' : 'text-[#F8FAFC]'
              }`}
            >
              {hud.mode === 'shift' ? formatTime(hud.timeRemaining) : 'Free Plow'}
            </span>
          </div>

          <div className="flex items-baseline justify-between gap-3 mb-1.5">
            <span className="text-xs text-[#C7D7E8]">Town Cleared</span>
            <span className="font-mono-num text-base font-bold text-[#F8FAFC]">
              {hud.clearPercent}%
              <span className="text-xs font-medium text-[#89A5C4] ml-1">
                / {hud.targetPercent}%
              </span>
            </span>
          </div>

          {/* Progress bar with 85% target notch */}
          <div className="relative h-2.5 w-full rounded-full bg-[#24344B] overflow-hidden mb-2">
            <div
              className="h-full rounded-full transition-[width] duration-150"
              style={{
                width: `${hud.clearPercent}%`,
                backgroundColor: canFinishEarly ? '#34D399' : '#38BDF8',
              }}
            />
            <div
              className="absolute top-0 bottom-0 w-0.5 bg-[#FBBF24]"
              style={{ left: `${hud.targetPercent}%` }}
              title={`${hud.targetPercent}% goal`}
            />
          </div>

          <div className="flex items-center justify-between gap-3 text-xs text-[#A9C1DB]">
            <span className="font-mono-num">
              Driveways {hud.drivewaysCleared}/{hud.drivewaysTotal}
            </span>
            {canFinishEarly && (
              <button
                type="button"
                onClick={onFinishShiftEarly}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-bold bg-[#34D399] text-[#0B1914] hover:bg-[#6EE7B7] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Flag className="w-3.5 h-3.5" />
                <span>Finish Shift</span>
              </button>
            )}
          </div>
        </div>

        {/* Top-Center: Dynamic Drift Combo & Event Toast */}
        <div className="flex flex-col items-center gap-2">
          {hud.comboCount > 0 && (
            <div className="bg-[#1B1F2E]/94 border border-[#F59E0B] rounded-xl px-5 py-2.5 text-center shadow-[0_8px_24px_rgba(245,158,11,0.28)]">
              <div className="flex items-center justify-center gap-2.5">
                <Flame className="w-4 h-4 text-[#FBBF24]" />
                <span className="font-display text-lg font-extrabold tracking-tight text-[#FDE68A]">
                  Drift Combo
                </span>
                <span className="font-mono-num text-xl font-bold text-[#F59E0B]">
                  x{hud.comboMultiplier.toFixed(1)}
                </span>
                <span className="font-mono-num text-sm font-bold text-[#F8FAFC]">
                  +{hud.comboBankValue}
                </span>
              </div>
              <div className="mt-1.5 h-1.5 w-48 mx-auto rounded-full bg-[#2C354A] overflow-hidden">
                <div
                  className="h-full bg-[#F59E0B]"
                  style={{ width: `${Math.round(hud.comboTimerRatio * 100)}%` }}
                />
              </div>
            </div>
          )}

          {hud.toastText && (
            <div
              className={`px-4 py-1.5 rounded-lg text-xs font-bold border shadow-md ${
                hud.toastTone === 'gold'
                  ? 'bg-[#292114]/94 border-[#F59E0B] text-[#FDE68A]'
                  : hud.toastTone === 'warm'
                  ? 'bg-[#2A1A1A]/94 border-[#F87171] text-[#FECACA]'
                  : 'bg-[#142438]/94 border-[#38BDF8] text-[#E0F2FE]'
              }`}
            >
              {hud.toastText}
            </div>
          )}

          {hud.nearGarage && (
            <button
              type="button"
              onClick={onOpenShop}
              className="pointer-events-auto inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-bold bg-[#F59E0B] text-[#111827] hover:bg-[#FBBF24] shadow-[0_6px_18px_rgba(245,158,11,0.4)] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Wrench className="w-3.5 h-3.5" />
              <span>At Timber Garage — Press B for Upgrades</span>
            </button>
          )}
        </div>

        {/* Top-Right: Coins + Action Buttons */}
        <div className="pointer-events-auto flex items-center gap-2">
          <div className="flex items-center gap-2 bg-[#141F30]/92 border border-[#2C405C] rounded-xl px-3.5 py-2.5">
            <Coins className="w-4 h-4 text-[#FBBF24]" />
            <span className="font-mono-num text-sm font-bold text-[#F8FAFC]">
              {hud.coins.toLocaleString()}
            </span>
          </div>

          <button
            type="button"
            onClick={onOpenShop}
            className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl text-xs font-bold text-[#111827] bg-[#F59E0B] hover:bg-[#FBBF24] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            title="Open Timber Workshop (B)"
          >
            <Wrench className="w-4 h-4" />
            <span>Shop</span>
          </button>

          <button
            type="button"
            onClick={onToggleMute}
            className="inline-flex items-center justify-center w-10 h-10 rounded-xl bg-[#141F30]/92 border border-[#2C405C] text-[#D8E6F5] hover:bg-[#1E2E46] transition-colors cursor-pointer"
            aria-label={muted ? 'Unmute sound' : 'Mute sound'}
            title="Toggle Sound (M)"
          >
            {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4 text-[#FBBF24]" />}
          </button>

          <button
            type="button"
            onClick={onPause}
            className="inline-flex items-center justify-center w-10 h-10 rounded-xl bg-[#141F30]/92 border border-[#2C405C] text-[#D8E6F5] hover:bg-[#1E2E46] transition-colors cursor-pointer"
            aria-label="Pause game"
            title="Pause (Esc)"
          >
            <Pause className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* BOTTOM COLLAPSIBLE INSTRUMENT & RADAR DOCK */}
      <div className="flex flex-col items-center">
        <button
          type="button"
          onClick={() => setDockOpen((v) => !v)}
          className="pointer-events-auto inline-flex items-center gap-1.5 px-3 py-1 rounded-t-lg text-[11px] font-semibold text-[#C5D8EB] bg-[#141F30]/92 border border-b-0 border-[#2C405C] hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          {dockOpen ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronUp className="w-3.5 h-3.5" />}
          <span>{dockOpen ? 'Hide Instruments' : 'Show Instruments'}</span>
        </button>

        {dockOpen && (
          <div className="pointer-events-auto flex items-center gap-4 bg-[#141F30]/94 border border-[#2C405C] rounded-2xl px-4 py-2.5 shadow-[0_10px_28px_rgba(8,14,24,0.5)] max-w-[94vw]">
            {/* Live Town Snow Radar Mini-Map */}
            <div className="relative rounded-lg overflow-hidden border border-[#344B6B] shrink-0">
              <canvas
                ref={minimapRef}
                width={96}
                height={96}
                className="block w-[84px] h-[84px]"
              />
            </div>

            {/* Speed & Boost Gauges */}
            <div className="flex flex-col gap-2 min-w-[165px]">
              <div className="flex items-baseline justify-between gap-3">
                <span className="text-xs text-[#9BB4CF]">Speed</span>
                <span className="font-mono-num text-lg font-bold text-[#F8FAFC]">
                  {hud.speedKmh} <span className="text-[11px] font-medium text-[#89A5C4]">km/h</span>
                </span>
              </div>

              <div>
                <div className="flex items-center justify-between text-[11px] mb-1">
                  <span className="text-[#9BB4CF]">Turbo Boost (Shift)</span>
                  <span className="font-mono-num font-bold text-[#FBBF24]">
                    {Math.round(hud.boostCharge * 100)}%
                  </span>
                </div>
                <div className="h-2 w-full rounded-full bg-[#24344B] overflow-hidden">
                  <div
                    className="h-full rounded-full transition-[width] duration-75"
                    style={{
                      width: `${Math.round(hud.boostCharge * 100)}%`,
                      backgroundColor: hud.isBoosting ? '#F97316' : '#F59E0B',
                    }}
                  />
                </div>
              </div>

              <div className="text-[11px] text-[#8DA6C2]">
                {hud.isDrifting ? 'Power Drifting · Keep Clearing!' : 'Hold Space + Turn to Drift'}
              </div>
            </div>

            <div className="h-14 w-px bg-[#293B54] hidden sm:block" />

            {/* Quick action toggles */}
            <div className="hidden sm:flex items-center gap-2">
              <button
                type="button"
                onClick={onCycleCamera}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold text-[#D8E6F5] bg-[#1E2E45] hover:bg-[#273B58] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                title="Cycle Isometric Camera Zoom (C)"
              >
                <Camera className="w-3.5 h-3.5 text-[#7DD3FC]" />
                <span className="capitalize">{hud.cameraZoom}</span>
              </button>

              <button
                type="button"
                onClick={onHonk}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold text-[#D8E6F5] bg-[#1E2E45] hover:bg-[#273B58] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                title="Honk Truck Horn (H)"
              >
                <Megaphone className="w-3.5 h-3.5 text-[#FBBF24]" />
                <span>Horn</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
