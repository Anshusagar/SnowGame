// Deterministic cozy alpine mountain town layout for Pinecrest Plow

export const WORLD_SIZE = 88;
export const HALF_WORLD = WORLD_SIZE / 2; // 44
export const PLAYABLE_BOUND = 35.5;
export const GRID_RES = 84; // 84x84 snowfield cells (~1.05m per cell)

export interface BuildingPlacement {
  id: string;
  kind: 'chalet' | 'lodge' | 'bakery' | 'garage';
  x: number;
  z: number;
  rotationY: number;
  width: number;
  depth: number;
  roofColor: number;
  wallColor: number;
  hasDriveway?: boolean;
  drivewayX?: number;
  drivewayZ?: number;
}

export interface DrivewayZone {
  id: string;
  name: string;
  x: number;
  z: number;
  radius: number;
  cleared: boolean;
}

export interface ColliderBox {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  label: string;
}

export interface ColliderCircle {
  x: number;
  z: number;
  radius: number;
  label: string;
}

export interface LampPlacement {
  x: number;
  z: number;
  rotationY: number;
}

export interface SnowmanSpawn {
  x: number;
  z: number;
  rotationY: number;
}

export interface DriftMoundSpawn {
  x: number;
  z: number;
  radius: number;
  height: number;
}

export interface PineTreePlacement {
  x: number;
  z: number;
  scale: number;
  rotationY: number;
  tint: number;
}

export interface TownLayout {
  buildings: BuildingPlacement[];
  driveways: DrivewayZone[];
  collidersBox: ColliderBox[];
  collidersCircle: ColliderCircle[];
  lamps: LampPlacement[];
  snowmen: SnowmanSpawn[];
  driftMounds: DriftMoundSpawn[];
  trees: PineTreePlacement[];
  garageZone: { x: number; z: number; radius: number };
  gazeboCenter: { x: number; z: number; radius: number };
}

// Road geometry constants:
// - Central Cobble Plaza: circle radius 10.6 around (0, 0), minus gazebo center island radius 2.85
// - Main Cross Roads: |x| < 4.2 for |z| <= 27.5, and |z| < 4.2 for |x| <= 27.5
// - Outer Scenic Loop: square ring at center ±24.0 with road half-width 3.8 (from 20.2 to 27.8)
// - Plus 6 cozy chalet driveways connecting off the roads
export const ROAD_LOOP_CENTER = 24.0;
export const ROAD_LOOP_HALF_W = 3.8;
export const ROAD_CROSS_HALF_W = 4.1;
export const PLAZA_RADIUS = 10.6;
export const GAZEBO_RADIUS = 2.95;

export function isPointOnRoad(x: number, z: number, driveways: DrivewayZone[]): boolean {
  const distSq = x * x + z * z;
  // Center gazebo island is not road
  if (distSq < (GAZEBO_RADIUS + 0.35) * (GAZEBO_RADIUS + 0.35)) {
    return false;
  }
  // Central cobblestone plaza
  if (distSq <= PLAZA_RADIUS * PLAZA_RADIUS) {
    return true;
  }

  const ax = Math.abs(x);
  const az = Math.abs(z);

  // Main N-S and E-W avenues connecting plaza to outer loop
  const maxExt = ROAD_LOOP_CENTER + ROAD_LOOP_HALF_W;
  if (ax <= ROAD_CROSS_HALF_W && az <= maxExt) {
    return true;
  }
  if (az <= ROAD_CROSS_HALF_W && ax <= maxExt) {
    return true;
  }

  // Outer Scenic Loop with nicely rounded outer corners
  const innerEdge = ROAD_LOOP_CENTER - ROAD_LOOP_HALF_W; // 20.2
  const outerEdge = ROAD_LOOP_CENTER + ROAD_LOOP_HALF_W; // 27.8
  if (ax <= outerEdge && az <= outerEdge) {
    // Round the very outer corners slightly for cozy alpine look
    const cornerR = 4.2;
    const cx = outerEdge - cornerR;
    const cz = outerEdge - cornerR;
    if (ax > cx && az > cz) {
      const dx = ax - cx;
      const dz = az - cz;
      if (dx * dx + dz * dz > cornerR * cornerR) {
        return false;
      }
    }
    if (ax >= innerEdge || az >= innerEdge) {
      return true;
    }
  }

  // Chalet driveways & garage apron
  for (let i = 0; i < driveways.length; i++) {
    const d = driveways[i];
    const dx = x - d.x;
    const dz = z - d.z;
    if (dx * dx + dz * dz <= d.radius * d.radius) {
      return true;
    }
  }

  return false;
}

export function isPointOnPlaza(x: number, z: number): boolean {
  const d2 = x * x + z * z;
  return d2 <= PLAZA_RADIUS * PLAZA_RADIUS && d2 >= GAZEBO_RADIUS * GAZEBO_RADIUS;
}

// Seeded PRNG so the cozy town is consistently well-composed
function mulberry32(seed: number): () => number {
  let t = seed >>> 0;
  return () => {
    t += 0x6d2b79f5;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

export function createTownLayout(): TownLayout {
  const rand = mulberry32(20261212);

  // 4 interior quadrants sit between ~7.5 and ~18.5 in both |x| and |z|,
  // plus outer scenic lots beyond ~31.0
  const buildings: BuildingPlacement[] = [
    // SW Quadrant: Red Timber Upgrade Garage facing East toward Main Street
    {
      id: 'garage',
      kind: 'garage',
      x: -13.4,
      z: 13.0,
      rotationY: Math.PI / 2,
      width: 6.4,
      depth: 5.4,
      roofColor: 0x3b4859,
      wallColor: 0xb63b31,
    },
    // NW Quadrant: Alpine Bakery & Cocoa Cafe facing South
    {
      id: 'bakery',
      kind: 'bakery',
      x: -13.2,
      z: -13.4,
      rotationY: 0,
      width: 6.0,
      depth: 5.0,
      roofColor: 0x5c3a28,
      wallColor: 0xc98a52,
      hasDriveway: true,
      drivewayX: -13.2,
      drivewayZ: -8.0,
    },
    // NE Quadrant: Pinecrest Timber Lodge facing West
    {
      id: 'lodge',
      kind: 'lodge',
      x: 13.6,
      z: -13.4,
      rotationY: -Math.PI / 2,
      width: 6.6,
      depth: 5.2,
      roofColor: 0x2c4237,
      wallColor: 0x8d5836,
      hasDriveway: true,
      drivewayX: 8.2,
      drivewayZ: -13.4,
    },
    // SE Quadrant: Maple Chalet facing North
    {
      id: 'chalet_se',
      kind: 'chalet',
      x: 13.4,
      z: 13.5,
      rotationY: Math.PI,
      width: 5.4,
      depth: 4.8,
      roofColor: 0x6b2f2a,
      wallColor: 0xb88658,
      hasDriveway: true,
      drivewayX: 13.4,
      drivewayZ: 8.2,
    },
    // Outer North Chalets (facing South toward north loop road)
    {
      id: 'chalet_n1',
      kind: 'chalet',
      x: -12.5,
      z: -33.2,
      rotationY: 0,
      width: 5.6,
      depth: 4.8,
      roofColor: 0x35495e,
      wallColor: 0xa66a42,
      hasDriveway: true,
      drivewayX: -12.5,
      drivewayZ: -28.6,
    },
    {
      id: 'chalet_n2',
      kind: 'chalet',
      x: 13.0,
      z: -33.0,
      rotationY: 0,
      width: 5.8,
      depth: 4.8,
      roofColor: 0x5b3b2c,
      wallColor: 0xc79263,
      hasDriveway: true,
      drivewayX: 13.0,
      drivewayZ: -28.5,
    },
    // Outer East Chalet (facing West)
    {
      id: 'chalet_e1',
      kind: 'chalet',
      x: 33.4,
      z: 10.5,
      rotationY: -Math.PI / 2,
      width: 5.4,
      depth: 4.6,
      roofColor: 0x2e4a41,
      wallColor: 0x9b643c,
      hasDriveway: true,
      drivewayX: 28.8,
      drivewayZ: 10.5,
    },
    // Outer West Chalet (facing East)
    {
      id: 'chalet_w1',
      kind: 'chalet',
      x: -33.4,
      z: -10.0,
      rotationY: Math.PI / 2,
      width: 5.4,
      depth: 4.6,
      roofColor: 0x6b322e,
      wallColor: 0xbb8252,
    },
    // Outer South Chalet (facing North)
    {
      id: 'chalet_s1',
      kind: 'chalet',
      x: 10.5,
      z: 33.4,
      rotationY: Math.PI,
      width: 5.6,
      depth: 4.8,
      roofColor: 0x384658,
      wallColor: 0xa86f46,
    },
  ];

  const garageZone = { x: -7.4, z: 13.0, radius: 3.8 };

  const driveways: DrivewayZone[] = [
    { id: 'dw_bakery', name: 'Cocoa Bakery Driveway', x: -13.2, z: -7.6, radius: 3.4, cleared: false },
    { id: 'dw_lodge', name: 'Timber Lodge Entry', x: 7.7, z: -13.4, radius: 3.4, cleared: false },
    { id: 'dw_maple', name: 'Maple Chalet Drive', x: 13.4, z: 7.7, radius: 3.4, cleared: false },
    { id: 'dw_north1', name: 'Summit Cabin North', x: -12.5, z: -28.4, radius: 3.3, cleared: false },
    { id: 'dw_north2', name: 'Spruce Cabin North', x: 13.0, z: -28.4, radius: 3.3, cleared: false },
    { id: 'dw_east1', name: 'Overlook Chalet', x: 28.6, z: 10.5, radius: 3.3, cleared: false },
    // Include garage apron as paved road surface (not counted as a chalet driveway objective)
  ];

  const allRoadDriveways: DrivewayZone[] = [
    ...driveways,
    { id: 'dw_garage', name: 'Garage Apron', x: garageZone.x, z: garageZone.z, radius: 3.8, cleared: true },
  ];

  // Building collision boxes (padded slightly for clean bounce)
  const collidersBox: ColliderBox[] = buildings.map((b) => {
    const isRotated = Math.abs(Math.sin(b.rotationY)) > 0.7;
    const hw = (isRotated ? b.depth : b.width) * 0.52;
    const hd = (isRotated ? b.width : b.depth) * 0.52;
    return {
      minX: b.x - hw,
      maxX: b.x + hw,
      minZ: b.z - hd,
      maxZ: b.z + hd,
      label: b.id,
    };
  });

  const collidersCircle: ColliderCircle[] = [
    { x: 0, z: 0, radius: GAZEBO_RADIUS, label: 'gazebo' },
  ];

  // Cozy warm alpine streetlamps at plaza corners & outer loop bends
  const lamps: LampPlacement[] = [
    { x: -8.6, z: -8.6, rotationY: Math.PI * 0.25 },
    { x: 8.6, z: -8.6, rotationY: -Math.PI * 0.25 },
    { x: -8.6, z: 8.6, rotationY: Math.PI * 0.75 },
    { x: 8.6, z: 8.6, rotationY: -Math.PI * 0.75 },
    { x: -19.2, z: -19.2, rotationY: Math.PI * 0.25 },
    { x: 19.2, z: -19.2, rotationY: -Math.PI * 0.25 },
    { x: -19.2, z: 19.2, rotationY: Math.PI * 0.75 },
    { x: 19.2, z: 19.2, rotationY: -Math.PI * 0.75 },
    { x: -5.4, z: -29.0, rotationY: 0 },
    { x: 5.4, z: 29.0, rotationY: Math.PI },
    { x: -29.0, z: 5.4, rotationY: Math.PI / 2 },
    { x: 29.0, z: -5.4, rotationY: -Math.PI / 2 },
  ];

  // Playful snowmen near corners & yards (can be bonked!)
  const snowmen: SnowmanSpawn[] = [
    { x: -6.8, z: -16.5, rotationY: 0.4 },
    { x: 17.8, z: -7.0, rotationY: -0.9 },
    { x: 6.8, z: 17.5, rotationY: 2.3 },
    { x: -18.2, z: 6.4, rotationY: 1.1 },
    { x: 0, z: -20.0, rotationY: 0 },
    { x: 20.0, z: 0, rotationY: -1.5 },
    { x: -20.0, z: -2.0, rotationY: 1.4 },
    { x: -2.2, z: 20.2, rotationY: 3.0 },
  ];

  // Sculpted bonus powder drift mounds along roads
  const driftMounds: DriftMoundSpawn[] = [
    { x: 0, z: -15.5, radius: 2.6, height: 0.85 },
    { x: 0, z: 16.0, radius: 2.6, height: 0.85 },
    { x: -15.5, z: 0, radius: 2.6, height: 0.85 },
    { x: 15.5, z: 0, radius: 2.6, height: 0.85 },
    { x: -24.0, z: -12.0, radius: 2.8, height: 0.9 },
    { x: 24.0, z: 12.0, radius: 2.8, height: 0.9 },
    { x: 12.0, z: -24.0, radius: 2.8, height: 0.9 },
    { x: -12.0, z: 24.0, radius: 2.8, height: 0.9 },
    { x: 24.0, z: -24.0, radius: 3.0, height: 0.95 },
    { x: -24.0, z: 24.0, radius: 3.0, height: 0.95 },
  ];

  // Dense alpine pine forest framing the valley perimeter + scattered courtyard evergreens
  const trees: PineTreePlacement[] = [];

  const isNearBuildingOrRoad = (tx: number, tz: number, minPad: number): boolean => {
    if (isPointOnRoad(tx, tz, allRoadDriveways)) return true;
    // Check slightly offset points so pines stay cleanly off road shoulders
    const offsets = [
      [minPad, 0], [-minPad, 0], [0, minPad], [0, -minPad],
    ];
    for (const [ox, oz] of offsets) {
      if (isPointOnRoad(tx + ox, tz + oz, allRoadDriveways)) return true;
    }
    for (const b of collidersBox) {
      if (
        tx >= b.minX - minPad &&
        tx <= b.maxX + minPad &&
        tz >= b.minZ - minPad &&
        tz <= b.maxZ + minPad
      ) {
        return true;
      }
    }
    if (tx * tx + tz * tz < (PLAZA_RADIUS + minPad) * (PLAZA_RADIUS + minPad)) {
      return true;
    }
    return false;
  };

  // Perimeter forest ring (radius 31 to 62)
  for (let i = 0; i < 195; i++) {
    const angle = rand() * Math.PI * 2;
    const ring = 31.5 + Math.pow(rand(), 0.72) * 32;
    const tx = Math.cos(angle) * ring * (0.95 + rand() * 0.12);
    const tz = Math.sin(angle) * ring * (0.95 + rand() * 0.12);

    if (Math.abs(tx) < 30 && Math.abs(tz) < 30) continue;
    if (isNearBuildingOrRoad(tx, tz, 2.3)) continue;

    // Avoid overlapping existing trees
    let tooClose = false;
    for (const other of trees) {
      const dx = other.x - tx;
      const dz = other.z - tz;
      if (dx * dx + dz * dz < 6.8) {
        tooClose = true;
        break;
      }
    }
    if (tooClose) continue;

    const tintPalette = [0x1f4b3a, 0x265843, 0x1a3f32, 0x2c614b, 0x215044];
    trees.push({
      x: tx,
      z: tz,
      scale: 0.85 + rand() * 0.65,
      rotationY: rand() * Math.PI * 2,
      tint: tintPalette[Math.floor(rand() * tintPalette.length)],
    });

    // Only inner perimeter trees need colliders
    if (Math.abs(tx) < PLAYABLE_BOUND + 2 && Math.abs(tz) < PLAYABLE_BOUND + 2) {
      collidersCircle.push({ x: tx, z: tz, radius: 0.95, label: 'pine' });
    }
  }

  // A few cozy decorative pines inside town yards (kept strictly away from roads & buildings)
  const yardSpots: [number, number][] = [
    [-18.0, -17.8],
    [18.0, -18.0],
    [17.8, 17.8],
    [-17.8, 17.8],
    [-10.2, -17.5],
    [17.5, -9.2],
    [9.4, 17.8],
    [-17.6, 8.8],
  ];
  for (const [yx, yz] of yardSpots) {
    if (!isNearBuildingOrRoad(yx, yz, 1.4)) {
      trees.push({
        x: yx,
        z: yz,
        scale: 0.78 + rand() * 0.28,
        rotationY: rand() * Math.PI * 2,
        tint: 0x245642,
      });
      collidersCircle.push({ x: yx, z: yz, radius: 0.8, label: 'yard_pine' });
    }
  }

  return {
    buildings,
    driveways,
    collidersBox,
    collidersCircle,
    lamps,
    snowmen,
    driftMounds,
    trees,
    garageZone,
    gazeboCenter: { x: 0, z: 0, radius: GAZEBO_RADIUS },
  };
}
