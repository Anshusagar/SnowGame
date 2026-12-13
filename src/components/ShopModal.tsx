import React from 'react';
import { Check, Coins, Palette, Wrench, X } from 'lucide-react';
import {
  getUpgradeCost,
  SavedProgress,
  TRUCK_PAINTS,
  TruckPaintId,
  UPGRADE_SPECS,
  UpgradeKey,
} from '../game/types';

interface ShopModalProps {
  progress: SavedProgress;
  onBuyUpgrade: (key: UpgradeKey) => void;
  onSelectOrBuyPaint: (paintId: TruckPaintId) => void;
  onClose: () => void;
}

export const ShopModal: React.FC<ShopModalProps> = ({
  progress,
  onBuyUpgrade,
  onSelectOrBuyPaint,
  onClose,
}) => {
  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center p-4 bg-[#0B121E]/78">
      <div className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-2xl bg-[#152031] border border-[#324866] shadow-[0_24px_64px_rgba(4,9,18,0.75)] p-6">
        {/* Header */}
        <div className="flex items-center justify-between gap-4 pb-4 border-b border-[#263850]">
          <div>
            <div className="flex items-center gap-2">
              <Wrench className="w-5 h-5 text-[#F59E0B]" />
              <h2 className="font-display text-2xl font-extrabold text-[#F8FAFC]">
                Pinecrest Timber Workshop
              </h2>
            </div>
            <p className="text-xs text-[#9BB4CF] mt-0.5">
              Upgrade your snowplow hardware and customize your cab finish.
            </p>
          </div>

          <div className="flex items-center gap-3">
            <div className="flex items-center gap-2 px-3.5 py-2 rounded-lg bg-[#1E2E44] border border-[#344B6A]">
              <Coins className="w-4 h-4 text-[#FBBF24]" />
              <span className="font-mono-num text-sm font-bold text-[#F8FAFC]">
                {progress.coins.toLocaleString()}
              </span>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="inline-flex items-center justify-center w-9 h-9 rounded-lg bg-[#1E2E44] text-[#C5D8EB] hover:bg-[#2A3F5D] hover:text-white transition-colors cursor-pointer"
              aria-label="Close workshop"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Mechanical Upgrades */}
        <div className="mt-5 grid grid-cols-1 sm:grid-cols-2 gap-3">
          {UPGRADE_SPECS.map((spec) => {
            const level = progress.upgrades[spec.key];
            const isMax = level >= spec.maxLevel;
            const cost = getUpgradeCost(spec, level);
            const canAfford = !isMax && progress.coins >= cost;

            return (
              <div
                key={spec.key}
                className="flex flex-col justify-between p-4 rounded-xl bg-[#1B2A3F] border border-[#2B405D]"
              >
                <div>
                  <div className="flex items-baseline justify-between gap-2">
                    <h3 className="font-display text-base font-bold text-[#F8FAFC]">
                      {spec.name}
                    </h3>
                    <span className="font-mono-num text-xs font-semibold text-[#7DD3FC]">
                      {spec.statLabel(level)}
                    </span>
                  </div>
                  <p className="text-xs text-[#A5BDD6] mt-1 leading-relaxed">
                    {spec.tagline}
                  </p>
                </div>

                <div className="mt-4 flex items-center justify-between gap-3">
                  {/* 5-step level indicator */}
                  <div className="flex items-center gap-1" aria-label={`Level ${level} of ${spec.maxLevel}`}>
                    {Array.from({ length: spec.maxLevel }).map((_, idx) => (
                      <span
                        key={idx}
                        className={`h-2 w-5 rounded-sm ${
                          idx < level ? 'bg-[#F59E0B]' : 'bg-[#2C3F59]'
                        }`}
                      />
                    ))}
                  </div>

                  <button
                    type="button"
                    disabled={isMax || !canAfford}
                    onClick={() => onBuyUpgrade(spec.key)}
                    className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-colors whitespace-nowrap shrink-0 font-mono-num ${
                      isMax
                        ? 'bg-[#263850] text-[#8EA8C5] cursor-default'
                        : canAfford
                        ? 'bg-[#F59E0B] text-[#111827] hover:bg-[#FBBF24] cursor-pointer'
                        : 'bg-[#23344A] text-[#7D95B0] cursor-not-allowed'
                    }`}
                  >
                    {isMax ? 'Maxed' : `${cost} Coins`}
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        {/* Paint Bay */}
        <div className="mt-5 pt-4 border-t border-[#263850]">
          <div className="flex items-center gap-2 mb-3">
            <Palette className="w-4 h-4 text-[#7DD3FC]" />
            <h3 className="font-display text-sm font-bold text-[#F8FAFC]">
              Cab Paint Finish
            </h3>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            {TRUCK_PAINTS.map((paint) => {
              const unlocked = progress.unlockedPaints.includes(paint.id);
              const selected = progress.selectedPaint === paint.id;
              const canBuy = !unlocked && progress.coins >= paint.cost;

              return (
                <button
                  key={paint.id}
                  type="button"
                  disabled={!unlocked && !canBuy}
                  onClick={() => onSelectOrBuyPaint(paint.id)}
                  className={`flex flex-col items-start gap-2 p-3 rounded-xl border text-left transition-colors ${
                    selected
                      ? 'bg-[#233650] border-[#F59E0B]'
                      : unlocked || canBuy
                      ? 'bg-[#1B2A3F] border-[#2B405D] hover:border-[#4B688F] cursor-pointer'
                      : 'bg-[#172335] border-[#24344B] opacity-65 cursor-not-allowed'
                  }`}
                >
                  <div className="flex items-center justify-between w-full">
                    <div className="flex items-center gap-1.5">
                      <span
                        className="w-5 h-5 rounded-full border border-white/25"
                        style={{ backgroundColor: paint.bodyHex }}
                      />
                      <span
                        className="w-3 h-3 rounded-full border border-white/25"
                        style={{ backgroundColor: paint.accentHex }}
                      />
                    </div>
                    {selected && <Check className="w-4 h-4 text-[#FBBF24]" />}
                  </div>
                  <div>
                    <div className="text-xs font-bold text-[#F8FAFC]">{paint.name}</div>
                    <div className="font-mono-num text-[11px] text-[#9BB4CF]">
                      {selected ? 'Equipped' : unlocked ? 'Owned' : `${paint.cost} Coins`}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Footer CTA */}
        <div className="mt-6 flex items-center justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2.5 rounded-xl text-sm font-bold text-[#111827] bg-[#F59E0B] hover:bg-[#FBBF24] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Back to Streets
          </button>
        </div>
      </div>
    </div>
  );
};
