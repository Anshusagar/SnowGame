import { useCallback, useEffect, useRef, useState } from 'react';
import { SnowplowGameEngine } from './game/engine';
import {
  GameMode,
  GamePhase,
  getUpgradeCost,
  HudSnapshot,
  loadProgress,
  SavedProgress,
  saveProgress,
  SHIFT_NAMES,
  TRUCK_PAINTS,
  TruckPaintId,
  UPGRADE_SPECS,
  UpgradeKey,
} from './game/types';
import { TitleScreen } from './components/TitleScreen';
import { GameHud } from './components/GameHud';
import { ShopModal } from './components/ShopModal';
import { GameOverModal, PauseModal, VictoryModal } from './components/GameModals';

const INITIAL_HUD: HudSnapshot = {
  phase: 'title',
  mode: 'shift',
  shift: 1,
  shiftName: SHIFT_NAMES[0],
  coins: 0,
  shiftEarnedCoins: 0,
  score: 0,
  clearPercent: 0,
  targetPercent: 85,
  timeRemaining: 130,
  speedKmh: 0,
  boostCharge: 1,
  isBoosting: false,
  isDrifting: false,
  comboCount: 0,
  comboMultiplier: 1,
  comboBankValue: 0,
  comboTimerRatio: 0,
  nearGarage: false,
  cameraZoom: 'standard',
  toastText: null,
  toastTone: 'gold',
  drivewaysCleared: 0,
  drivewaysTotal: 6,
  lastShiftSummary: null,
};

export default function App() {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<SnowplowGameEngine | null>(null);
  const returnPhaseRef = useRef<GamePhase>('playing');

  const [progress, setProgress] = useState<SavedProgress>(() => loadProgress());
  const [hud, setHud] = useState<HudSnapshot>(() => ({
    ...INITIAL_HUD,
    coins: loadProgress().coins,
    shift: loadProgress().shift,
  }));
  const [muted, setMuted] = useState(false);

  const progressRef = useRef(progress);
  progressRef.current = progress;
  const hudPhaseRef = useRef(hud.phase);
  hudPhaseRef.current = hud.phase;

  const updateAndSaveProgress = useCallback((updater: (prev: SavedProgress) => SavedProgress) => {
    setProgress((prev) => {
      const next = updater(prev);
      saveProgress(next);
      return next;
    });
  }, []);

  // Mount Three.js engine once in isolated container ref
  useEffect(() => {
    const mount = canvasMountRef.current;
    if (!mount) return;

    const saved = loadProgress();
    const engine = new SnowplowGameEngine(
      mount,
      {
        coins: saved.coins,
        shift: saved.shift,
        upgrades: saved.upgrades,
        paint: saved.selectedPaint,
      },
      {
        onHudUpdate: (snapshot) => {
          setHud(snapshot);
        },
        onCoinsChange: (_delta, newTotal) => {
          updateAndSaveProgress((prev) => ({
            ...prev,
            coins: newTotal,
          }));
        },
        onShiftComplete: (summary) => {
          updateAndSaveProgress((prev) => ({
            ...prev,
            shift: Math.max(prev.shift, summary.shift),
            bestScore: Math.max(prev.bestScore, summary.score),
            bestCombo: Math.max(prev.bestCombo, summary.maxCombo),
          }));
        },
        onOpenShopRequest: () => {
          const curPhase = hudPhaseRef.current;
          if (curPhase === 'shop') {
            engine.setPhase(returnPhaseRef.current);
          } else {
            returnPhaseRef.current = curPhase === 'playing' ? 'playing' : 'title';
            engine.sound.playUiClick();
            engine.setPhase('shop');
          }
        },
        onTogglePauseRequest: () => {
          const curPhase = hudPhaseRef.current;
          if (curPhase === 'playing') {
            engine.sound.playUiClick();
            engine.setPhase('paused');
          } else if (curPhase === 'paused') {
            engine.sound.playUiClick();
            engine.setPhase('playing');
          } else if (curPhase === 'shop') {
            engine.sound.playUiClick();
            engine.setPhase(returnPhaseRef.current);
          }
        },
        onMuteChange: (nextMuted) => {
          setMuted(nextMuted);
        },
      }
    );

    engineRef.current = engine;
    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, [updateAndSaveProgress]);

  const handleSelectMode = useCallback((mode: GameMode) => {
    engineRef.current?.sound.unlock();
    engineRef.current?.sound.playUiClick();
    engineRef.current?.setMode(mode);
  }, []);

  const handleStart = useCallback(() => {
    engineRef.current?.startGame(hud.mode);
  }, [hud.mode]);

  const handleOpenShop = useCallback((returnTo: GamePhase) => {
    const eng = engineRef.current;
    if (!eng) return;
    eng.sound.unlock();
    eng.sound.playUiClick();
    returnPhaseRef.current = returnTo;
    eng.setPhase('shop');
  }, []);

  const handleCloseShop = useCallback(() => {
    const eng = engineRef.current;
    if (!eng) return;
    eng.sound.playUiClick();
    eng.setPhase(returnPhaseRef.current);
  }, []);

  const handleBuyUpgrade = useCallback(
    (key: UpgradeKey) => {
      const spec = UPGRADE_SPECS.find((s) => s.key === key);
      if (!spec) return;
      const cur = progressRef.current;
      const lvl = cur.upgrades[key];
      if (lvl >= spec.maxLevel) return;
      const cost = getUpgradeCost(spec, lvl);
      if (cur.coins < cost) return;

      const nextCoins = cur.coins - cost;
      const nextUpgrades = { ...cur.upgrades, [key]: lvl + 1 };
      updateAndSaveProgress((prev) => ({
        ...prev,
        coins: nextCoins,
        upgrades: nextUpgrades,
      }));
      engineRef.current?.syncUpgradesAndPaint(nextUpgrades, cur.selectedPaint, nextCoins);
      engineRef.current?.sound.playUpgradeBuy();
    },
    [updateAndSaveProgress]
  );

  const handleSelectOrBuyPaint = useCallback(
    (paintId: TruckPaintId) => {
      const paint = TRUCK_PAINTS.find((p) => p.id === paintId);
      if (!paint) return;
      const cur = progressRef.current;
      const unlocked = cur.unlockedPaints.includes(paintId);

      if (unlocked) {
        updateAndSaveProgress((prev) => ({
          ...prev,
          selectedPaint: paintId,
        }));
        engineRef.current?.syncUpgradesAndPaint(cur.upgrades, paintId, cur.coins);
        engineRef.current?.sound.playUiClick();
        return;
      }

      if (cur.coins < paint.cost) return;
      const nextCoins = cur.coins - paint.cost;
      const nextUnlocked = [...cur.unlockedPaints, paintId];
      updateAndSaveProgress((prev) => ({
        ...prev,
        coins: nextCoins,
        selectedPaint: paintId,
        unlockedPaints: nextUnlocked,
      }));
      engineRef.current?.syncUpgradesAndPaint(cur.upgrades, paintId, nextCoins);
      engineRef.current?.sound.playUpgradeBuy();
    },
    [updateAndSaveProgress]
  );

  const handleToggleMute = useCallback(() => {
    const eng = engineRef.current;
    if (!eng) return;
    eng.sound.unlock();
    setMuted(eng.sound.toggleMute());
  }, []);

  const handleBindMinimap = useCallback((canvas: HTMLCanvasElement | null) => {
    engineRef.current?.bindMinimapCanvas(canvas);
  }, []);

  const handleNextShift = useCallback(() => {
    const nextShift = hud.shift + 1;
    updateAndSaveProgress((prev) => ({
      ...prev,
      shift: Math.max(prev.shift, nextShift),
    }));
    engineRef.current?.startNextShift();
  }, [hud.shift, updateAndSaveProgress]);

  return (
    <main className="relative w-screen h-screen overflow-hidden bg-[#162133]">
      {/* Isolated WebGL canvas container (never re-rendered by HUD state changes) */}
      <div ref={canvasMountRef} className="fixed inset-0 w-full h-full" />

      {hud.phase === 'title' && (
        <TitleScreen
          mode={hud.mode}
          progress={progress}
          muted={muted}
          onSelectMode={handleSelectMode}
          onStart={handleStart}
          onOpenShop={() => handleOpenShop('title')}
          onToggleMute={handleToggleMute}
        />
      )}

      {hud.phase === 'playing' && (
        <GameHud
          hud={hud}
          muted={muted}
          onBindMinimap={handleBindMinimap}
          onOpenShop={() => handleOpenShop('playing')}
          onPause={() => {
            engineRef.current?.sound.playUiClick();
            engineRef.current?.setPhase('paused');
          }}
          onToggleMute={handleToggleMute}
          onCycleCamera={() => engineRef.current?.cycleCameraZoom()}
          onHonk={() => engineRef.current?.honkHorn()}
          onFinishShiftEarly={() => engineRef.current?.finishShiftEarly()}
        />
      )}

      {hud.phase === 'shop' && (
        <ShopModal
          progress={progress}
          onBuyUpgrade={handleBuyUpgrade}
          onSelectOrBuyPaint={handleSelectOrBuyPaint}
          onClose={handleCloseShop}
        />
      )}

      {hud.phase === 'paused' && (
        <PauseModal
          mode={hud.mode}
          onResume={() => {
            engineRef.current?.sound.playUiClick();
            engineRef.current?.setPhase('playing');
          }}
          onOpenShop={() => handleOpenShop('paused')}
          onRestartShift={() => engineRef.current?.restartCurrentShift()}
          onToggleMode={(nextMode) => {
            engineRef.current?.setMode(nextMode);
            engineRef.current?.sound.playUiClick();
          }}
          onBackToTitle={() => {
            engineRef.current?.sound.playUiClick();
            engineRef.current?.setPhase('title');
          }}
        />
      )}

      {hud.phase === 'victory' && (
        <VictoryModal
          hud={hud}
          onNextShift={handleNextShift}
          onOpenShop={() => handleOpenShop('victory')}
        />
      )}

      {hud.phase === 'gameover' && (
        <GameOverModal
          hud={hud}
          onRetry={() => engineRef.current?.restartCurrentShift()}
          onOpenShop={() => handleOpenShop('gameover')}
          onSwitchCozy={() => {
            engineRef.current?.setMode('cozy');
            engineRef.current?.restartCurrentShift();
          }}
        />
      )}
    </main>
  );
}
