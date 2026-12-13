export type GamePhase = 'title' | 'playing' | 'paused' | 'shop' | 'victory' | 'gameover';

export type GameMode = 'shift' | 'cozy';

export type CameraZoomMode = 'close' | 'standard' | 'overview';

export type UpgradeKey = 'blade' | 'engine' | 'drift' | 'salt' | 'turbo';

export type TruckPaintId = 'alpine_red' | 'pine_green' | 'glacier_blue' | 'amber_gold';

export interface UpgradeLevels {
  blade: number;
  engine: number;
  drift: number;
  salt: number;
  turbo: number;
}

export interface UpgradeSpec {
  key: UpgradeKey;
  name: string;
  tagline: string;
  maxLevel: number;
  baseCost: number;
  costMultiplier: number;
  statLabel: (level: number) => string;
}

export interface TruckPaintOption {
  id: TruckPaintId;
  name: string;
  bodyHex: string;
  accentHex: string;
  cost: number;
}

export interface SavedProgress {
  coins: number;
  shift: number;
  bestScore: number;
  bestCombo: number;
  totalTilesCleared: number;
  upgrades: UpgradeLevels;
  selectedPaint: TruckPaintId;
  unlockedPaints: TruckPaintId[];
}

export interface HudSnapshot {
  phase: GamePhase;
  mode: GameMode;
  shift: number;
  shiftName: string;
  coins: number;
  shiftEarnedCoins: number;
  score: number;
  clearPercent: number;
  targetPercent: number;
  timeRemaining: number;
  speedKmh: number;
  boostCharge: number; // 0..1
  isBoosting: boolean;
  isDrifting: boolean;
  comboCount: number;
  comboMultiplier: number;
  comboBankValue: number;
  comboTimerRatio: number; // 0..1
  nearGarage: boolean;
  cameraZoom: CameraZoomMode;
  toastText: string | null;
  toastTone: 'gold' | 'frost' | 'warm';
  drivewaysCleared: number;
  drivewaysTotal: number;
  lastShiftSummary: {
    clearPercent: number;
    timeBonus: number;
    spotlessBonus: number;
    shiftCoins: number;
    maxCombo: number;
  } | null;
}

export const UPGRADE_SPECS: UpgradeSpec[] = [
  {
    key: 'blade',
    name: 'Wide Steel Plow',
    tagline: 'Widens your curved plow blade to carve broader swaths per pass.',
    maxLevel: 5,
    baseCost: 90,
    costMultiplier: 1.75,
    statLabel: (lvl) => `${(2.8 + lvl * 0.55).toFixed(1)}m blade`,
  },
  {
    key: 'engine',
    name: 'Alpine V8 Torque',
    tagline: 'Boosts top speed, acceleration, and heavy snowdrift pushing power.',
    maxLevel: 5,
    baseCost: 85,
    costMultiplier: 1.7,
    statLabel: (lvl) => `${Math.round(100 + lvl * 18)}% torque`,
  },
  {
    key: 'drift',
    name: 'Winter Drift Chains',
    tagline: 'Sharper slides, faster multiplier build, and longer combo grace.',
    maxLevel: 5,
    baseCost: 110,
    costMultiplier: 1.8,
    statLabel: (lvl) => `Up to ${(4 + lvl * 1).toFixed(0)}x combo`,
  },
  {
    key: 'salt',
    name: 'Heated Salt Hopper',
    tagline: 'Melts trailing snow strips and boosts coin payout per cleared tile.',
    maxLevel: 5,
    baseCost: 120,
    costMultiplier: 1.8,
    statLabel: (lvl) => `+${lvl * 25}% payout`,
  },
  {
    key: 'turbo',
    name: 'Twin Turbo Tank',
    tagline: 'Larger boost reserve, quicker recharge, and faster drift recovery.',
    maxLevel: 5,
    baseCost: 100,
    costMultiplier: 1.75,
    statLabel: (lvl) => `${(2.6 + lvl * 0.65).toFixed(1)}s burst`,
  },
];

export const TRUCK_PAINTS: TruckPaintOption[] = [
  {
    id: 'alpine_red',
    name: 'Alpine Crimson',
    bodyHex: '#C8372D',
    accentHex: '#F59E0B',
    cost: 0,
  },
  {
    id: 'pine_green',
    name: 'Evergreen Spruce',
    bodyHex: '#25694B',
    accentHex: '#FBBF24',
    cost: 160,
  },
  {
    id: 'glacier_blue',
    name: 'Glacier Cobalt',
    bodyHex: '#2563A8',
    accentHex: '#F59E0B',
    cost: 220,
  },
  {
    id: 'amber_gold',
    name: 'Summit Gold',
    bodyHex: '#D97706',
    accentHex: '#FEF3C7',
    cost: 320,
  },
];

export const SHIFT_NAMES = [
  'Morning Flurry',
  'Timberline Squall',
  'Powder Drift',
  'Alpine Blizzard',
  'Glacier Gale',
  'Summit Whiteout',
];

export function getUpgradeCost(spec: UpgradeSpec, currentLevel: number): number {
  return Math.round(spec.baseCost * Math.pow(spec.costMultiplier, currentLevel));
}

export const DEFAULT_PROGRESS: SavedProgress = {
  coins: 0,
  shift: 1,
  bestScore: 0,
  bestCombo: 1,
  totalTilesCleared: 0,
  upgrades: {
    blade: 0,
    engine: 0,
    drift: 0,
    salt: 0,
    turbo: 0,
  },
  selectedPaint: 'alpine_red',
  unlockedPaints: ['alpine_red'],
};

const STORAGE_KEY = 'pinecrest_plow_save_v1';

export function loadProgress(): SavedProgress {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_PROGRESS, upgrades: { ...DEFAULT_PROGRESS.upgrades }, unlockedPaints: ['alpine_red'] };
    const parsed = JSON.parse(raw) as Partial<SavedProgress>;
    return {
      coins: typeof parsed.coins === 'number' && Number.isFinite(parsed.coins) ? Math.max(0, Math.floor(parsed.coins)) : 0,
      shift: typeof parsed.shift === 'number' && parsed.shift >= 1 ? Math.floor(parsed.shift) : 1,
      bestScore: typeof parsed.bestScore === 'number' ? Math.max(0, Math.floor(parsed.bestScore)) : 0,
      bestCombo: typeof parsed.bestCombo === 'number' ? Math.max(1, parsed.bestCombo) : 1,
      totalTilesCleared: typeof parsed.totalTilesCleared === 'number' ? Math.max(0, Math.floor(parsed.totalTilesCleared)) : 0,
      upgrades: {
        blade: clampLevel(parsed.upgrades?.blade),
        engine: clampLevel(parsed.upgrades?.engine),
        drift: clampLevel(parsed.upgrades?.drift),
        salt: clampLevel(parsed.upgrades?.salt),
        turbo: clampLevel(parsed.upgrades?.turbo),
      },
      selectedPaint: parsed.selectedPaint && TRUCK_PAINTS.some((p) => p.id === parsed.selectedPaint)
        ? parsed.selectedPaint
        : 'alpine_red',
      unlockedPaints: Array.isArray(parsed.unlockedPaints) && parsed.unlockedPaints.length > 0
        ? Array.from(new Set(['alpine_red', ...parsed.unlockedPaints])) as TruckPaintId[]
        : ['alpine_red'],
    };
  } catch {
    return { ...DEFAULT_PROGRESS, upgrades: { ...DEFAULT_PROGRESS.upgrades }, unlockedPaints: ['alpine_red'] };
  }
}

export function saveProgress(data: SavedProgress): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch {
    // Ignore storage quota errors in private browsing
  }
}

function clampLevel(val: unknown): number {
  if (typeof val !== 'number' || !Number.isFinite(val)) return 0;
  return Math.max(0, Math.min(5, Math.floor(val)));
}
