import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  CameraZoomMode,
  GameMode,
  GamePhase,
  HudSnapshot,
  SHIFT_NAMES,
  TruckPaintId,
  UpgradeLevels,
} from './types';
import { SoundEngine } from './sound';
import { createProceduralTextures, ProceduralTextureSet } from './textures';
import {
  createTownLayout,
  GRID_RES,
  HALF_WORLD,
  isPointOnPlaza,
  isPointOnRoad,
  PLAYABLE_BOUND,
  PLAZA_RADIUS,
  ROAD_CROSS_HALF_W,
  ROAD_LOOP_CENTER,
  ROAD_LOOP_HALF_W,
  TownLayout,
  WORLD_SIZE,
} from './townLayout';
import {
  createBuildingMesh,
  createSnowman,
  createSnowplowTruck,
  createStreetlamp,
  createTownGazebo,
  SnowmanRig,
  SnowplowTruckRig,
} from './models';

// Pre-allocated scratch helpers (zero GC in render loop)
const _mat4 = new THREE.Matrix4();
const _quat = new THREE.Quaternion();
const _pos = new THREE.Vector3();
const _scale = new THREE.Vector3();
const _euler = new THREE.Euler();
const _color = new THREE.Color();

interface Particle {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  size: number;
  kind: 'snow' | 'spark' | 'smoke' | 'gold';
}

interface DriftMoundState {
  x: number;
  z: number;
  radius: number;
  remaining: number;
  mesh: THREE.Mesh;
  cleared: boolean;
}

interface DrivewayVisual {
  zoneIndex: number;
  ringMesh: THREE.Mesh;
  beaconMesh: THREE.Mesh;
}

export interface EngineCallbacks {
  onHudUpdate: (snapshot: HudSnapshot) => void;
  onCoinsChange: (delta: number, newTotal: number) => void;
  onShiftComplete: (summary: {
    shift: number;
    clearPercent: number;
    timeBonus: number;
    spotlessBonus: number;
    shiftCoins: number;
    maxCombo: number;
    score: number;
  }) => void;
  onOpenShopRequest: () => void;
  onTogglePauseRequest: () => void;
  onMuteChange: (muted: boolean) => void;
}

const TARGET_CLEAR_PERCENT = 85;
const MAX_PARTICLES = 240;
const SNOWFALL_COUNT = 340;
const VERT_STRIDE = GRID_RES + 1;

function detectSoftwareGl(): boolean {
  try {
    const probe = document.createElement('canvas');
    const gl = probe.getContext('webgl2') || probe.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export class SnowplowGameEngine {
  private container: HTMLElement;
  private callbacks: EngineCallbacks;
  public readonly sound = new SoundEngine();

  private isSoftwareGl: boolean;
  private renderer!: THREE.WebGLRenderer;
  private scene!: THREE.Scene;
  private camera!: THREE.OrthographicCamera;
  private textures!: ProceduralTextureSet;
  private envRenderTarget: THREE.WebGLRenderTarget | null = null;
  private layout!: TownLayout;

  private truck!: SnowplowTruckRig;
  private snowmen: SnowmanRig[] = [];
  private driftMounds: DriftMoundState[] = [];
  private drivewayVisuals: DrivewayVisual[] = [];
  private garagePadMesh!: THREE.Mesh;

  // Dynamic snowfield grid (VERT_STRIDE x VERT_STRIDE)
  private snowGeometry!: THREE.PlaneGeometry;
  private snowDepth!: Float32Array; // 0 = cleared, 1 = standard snow, 1.5 = deep drift
  private snowBerm!: Float32Array; // displaced side snow bank push
  private isRoadVertex!: Uint8Array; // 1 = road/plaza/driveway target cell
  private isClearedRoadVertex!: Uint8Array; // 1 = counted cleared
  private totalRoadVertices = 1;
  private clearedRoadVertices = 0;

  // Pooled particles (InstancedMesh)
  private particles: Particle[] = [];
  private particleMesh!: THREE.InstancedMesh;
  private particleCursor = 0;

  // Falling snow Points
  private snowfallPoints!: THREE.Points;
  private snowfallPositions!: Float32Array;
  private snowfallSpeeds!: Float32Array;

  // Game state
  private phase: GamePhase = 'title';
  private mode: GameMode = 'shift';
  private shift = 1;
  private coins = 0;
  private shiftEarnedCoins = 0;
  private score = 0;
  private timeRemaining = 120;
  private upgrades: UpgradeLevels = { blade: 0, engine: 0, drift: 0, salt: 0, turbo: 0 };
  private selectedPaint: TruckPaintId = 'alpine_red';

  // Truck kinematics
  private truckX = 0;
  private truckZ = 14.5;
  private truckHeading = Math.PI; // Facing North (-Z) toward Town Square
  private vx = 0;
  private vz = 0;
  private steerVisual = 0;
  private wheelSpin = 0;
  private bodyPitch = 0;
  private bodyRoll = 0;
  private boostCharge = 1.0;
  private isBoosting = false;
  private isDrifting = false;
  private driftVisualAngle = 0;

  // Drift combo system
  private comboCount = 0;
  private comboMultiplier = 1;
  private comboBankValue = 0;
  private comboTimer = 0;
  private maxComboThisShift = 1;
  private driftAccumulator = 0;

  // Juice: hitstop & camera shake
  private hitstopTimer = 0;
  private shakeIntensity = 0;
  private cameraTarget = new THREE.Vector3(0, 0, 8);
  private cameraZoom: CameraZoomMode = 'standard';
  private currentFrustum = 29;
  private titleOrbitAngle = 0.65;
  private elapsed = 0;

  // Toast feedback
  private toastText: string | null = null;
  private toastTone: 'gold' | 'frost' | 'warm' = 'gold';
  private toastTimer = 0;

  private lastShiftSummary: HudSnapshot['lastShiftSummary'] = null;
  private shiftVictoryTriggered = false;

  // Input state (continuous held vs edge-triggered)
  private keys = new Set<string>();
  private hudEmitAccum = 0;
  private minimapAccum = 0;
  private minimapCanvas: HTMLCanvasElement | null = null;

  // Loop management
  private frameId = 0;
  private lastTimestamp = 0;
  private disposed = false;

  constructor(
    container: HTMLElement,
    initialData: {
      coins: number;
      shift: number;
      upgrades: UpgradeLevels;
      paint: TruckPaintId;
    },
    callbacks: EngineCallbacks
  ) {
    this.container = container;
    this.callbacks = callbacks;
    this.coins = initialData.coins;
    this.shift = initialData.shift;
    this.upgrades = { ...initialData.upgrades };
    this.selectedPaint = initialData.paint;

    this.isSoftwareGl = detectSoftwareGl();
    this.initScene();
    this.bindEvents();
    this.setupShift(this.shift, false);
    this.emitHud();

    this.lastTimestamp = performance.now();
    this.tick();
  }

  private initScene(): void {
    const width = Math.max(1, this.container.clientWidth);
    const height = Math.max(1, this.container.clientHeight);

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(width, height);
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const canvas = this.renderer.domElement;
    canvas.style.display = 'block';
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    this.container.appendChild(canvas);

    this.scene = new THREE.Scene();
    const skyColor = new THREE.Color(0x88acd4);
    this.scene.background = skyColor;
    this.scene.fog = new THREE.FogExp2(0x88acd4, 0.0076);

    // Mandatory studio environment map for metallic/glass PBR reflections
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.envRenderTarget = pmrem.fromScene(new RoomEnvironment(), 0.04);
    this.scene.environment = this.envRenderTarget.texture;
    pmrem.dispose();

    // True Isometric Orthographic Camera
    const aspect = width / height;
    const f = this.currentFrustum;
    this.camera = new THREE.OrthographicCamera(
      (-f * aspect) / 2,
      (f * aspect) / 2,
      f / 2,
      -f / 2,
      1,
      240
    );
    this.camera.position.set(42, 39, 42);
    this.camera.lookAt(0, 0, 0);

    // Warm/cool alpine golden-hour lighting rig
    const hemi = new THREE.HemisphereLight(0xb8dbff, 0x5c728a, 0.92);
    hemi.position.set(0, 50, 0);
    this.scene.add(hemi);

    const sun = new THREE.DirectionalLight(0xffe0ad, 2.15);
    sun.position.set(36, 52, 26);
    sun.castShadow = !this.isSoftwareGl;
    sun.shadow.mapSize.width = 2048;
    sun.shadow.mapSize.height = 2048;
    sun.shadow.camera.near = 10;
    sun.shadow.camera.far = 140;
    const d = 44;
    sun.shadow.camera.left = -d;
    sun.shadow.camera.right = d;
    sun.shadow.camera.top = d;
    sun.shadow.camera.bottom = -d;
    sun.shadow.bias = -0.0005;
    sun.shadow.normalBias = 0.025;
    this.scene.add(sun);

    const rimLight = new THREE.DirectionalLight(0x9bc4f5, 0.55);
    rimLight.position.set(-34, 24, -30);
    this.scene.add(rimLight);

    // Procedural textures & deterministic town layout
    this.textures = createProceduralTextures(this.renderer);
    this.layout = createTownLayout();

    // Cozy warm Town Square & Garage accent lights
    const gazeboLight = new THREE.PointLight(0xffb74d, 3.2, 22, 1.5);
    gazeboLight.position.set(0, 3.6, 0);
    this.scene.add(gazeboLight);

    const garageLight = new THREE.PointLight(0xffa93d, 3.4, 18, 1.5);
    garageLight.position.set(this.layout.garageZone.x, 3.2, this.layout.garageZone.z);
    this.scene.add(garageLight);

    this.buildTerrainAndRoads();
    this.buildSnowBlanket();
    this.buildTownStructures();
    this.buildInstancedPineForest();
    this.buildMountainHorizon();
    this.buildSnowplow();
    this.buildParticlesAndSnowfall();

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }
  }

  private buildTerrainAndRoads(): void {
    // Extended outer snowy valley floor so there is never an empty void edge
    const outerGround = new THREE.Mesh(
      new THREE.PlaneGeometry(260, 260),
      new THREE.MeshStandardMaterial({
        map: this.textures.snowAlbedo,
        color: 0xe6effb,
        roughness: 0.9,
        metalness: 0.02,
      })
    );
    outerGround.rotation.x = -Math.PI / 2;
    outerGround.position.y = -0.04;
    outerGround.receiveShadow = true;
    this.scene.add(outerGround);

    // Paved dark asphalt road network sits at y = 0.015 (snow clears down to y = -0.09)
    const roadMat = new THREE.MeshStandardMaterial({
      map: this.textures.roadAlbedo,
      roughnessMap: this.textures.roadRoughness,
      roughness: 0.85,
      metalness: 0.06,
    });

    const addRoadStrip = (w: number, d: number, x: number, z: number) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), roadMat);
      m.rotation.x = -Math.PI / 2;
      m.position.set(x, 0.015, z);
      m.receiveShadow = true;
      this.scene.add(m);
    };

    const outerSpan = (ROAD_LOOP_CENTER + ROAD_LOOP_HALF_W) * 2;
    const loopW = ROAD_LOOP_HALF_W * 2;
    // Cross avenues
    addRoadStrip(ROAD_CROSS_HALF_W * 2, outerSpan, 0, 0);
    addRoadStrip(outerSpan, ROAD_CROSS_HALF_W * 2, 0, 0);
    // Outer loop 4 sides
    addRoadStrip(outerSpan, loopW, 0, -ROAD_LOOP_CENTER);
    addRoadStrip(outerSpan, loopW, 0, ROAD_LOOP_CENTER);
    addRoadStrip(loopW, outerSpan, -ROAD_LOOP_CENTER, 0);
    addRoadStrip(loopW, outerSpan, ROAD_LOOP_CENTER, 0);

    // Subtle warm dashed road markings (polygonOffset prevents any Z-fighting)
    const dashMat = new THREE.MeshStandardMaterial({
      color: 0xe5b769,
      roughness: 0.75,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    const dashGeoNS = new THREE.PlaneGeometry(0.24, 1.8);
    const dashGeoEW = new THREE.PlaneGeometry(1.8, 0.24);

    for (let p = -22; p <= 22; p += 4.2) {
      if (Math.abs(p) < PLAZA_RADIUS + 1.2) continue;
      const d1 = new THREE.Mesh(dashGeoNS, dashMat);
      d1.rotation.x = -Math.PI / 2;
      d1.position.set(0, 0.022, p);
      this.scene.add(d1);

      const d2 = new THREE.Mesh(dashGeoEW, dashMat);
      d2.rotation.x = -Math.PI / 2;
      d2.position.set(p, 0.022, 0);
      this.scene.add(d2);
    }

    // Central Town Square Cobblestone Plaza
    const plaza = new THREE.Mesh(
      new THREE.CircleGeometry(PLAZA_RADIUS + 0.35, 40),
      new THREE.MeshStandardMaterial({
        map: this.textures.cobbleAlbedo,
        roughness: 0.86,
        metalness: 0.06,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      })
    );
    plaza.rotation.x = -Math.PI / 2;
    plaza.position.y = 0.025;
    plaza.receiveShadow = true;
    this.scene.add(plaza);

    // Chalet driveway pads + glowing objective rings
    const drivewayPadMat = new THREE.MeshStandardMaterial({
      map: this.textures.cobbleAlbedo,
      color: 0xcbd5e1,
      roughness: 0.85,
    });

    this.layout.driveways.forEach((dw, idx) => {
      const pad = new THREE.Mesh(new THREE.CircleGeometry(dw.radius, 20), drivewayPadMat);
      pad.rotation.x = -Math.PI / 2;
      pad.position.set(dw.x, 0.02, dw.z);
      pad.receiveShadow = true;
      this.scene.add(pad);

      // Subtle glowing amber marker ring showing driveway objective above snow
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(dw.radius - 0.36, dw.radius - 0.06, 28),
        new THREE.MeshBasicMaterial({
          color: 0xfbbf24,
          transparent: true,
          opacity: 0.72,
          side: THREE.DoubleSide,
          depthWrite: false,
        })
      );
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(dw.x, 0.39, dw.z);
      this.scene.add(ring);

      // Small floating frost/amber crystal marker at driveway edge
      const beacon = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.32, 0),
        new THREE.MeshStandardMaterial({
          color: 0xfde68a,
          emissive: 0xf59e0b,
          emissiveIntensity: 1.6,
          roughness: 0.2,
        })
      );
      beacon.position.set(dw.x, 1.35, dw.z);
      this.scene.add(beacon);

      this.drivewayVisuals.push({
        zoneIndex: idx,
        ringMesh: ring,
        beaconMesh: beacon,
      });
    });

    // Timber Garage Workshop Apron Pad
    const gz = this.layout.garageZone;
    const garageAsphalt = new THREE.Mesh(new THREE.PlaneGeometry(6.8, 6.2), roadMat);
    garageAsphalt.rotation.x = -Math.PI / 2;
    garageAsphalt.position.set(gz.x, 0.02, gz.z);
    garageAsphalt.receiveShadow = true;
    this.scene.add(garageAsphalt);

    this.garagePadMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(5.2, 5.2),
      new THREE.MeshBasicMaterial({
        map: this.textures.garagePad,
        transparent: true,
        opacity: 0.92,
        depthWrite: false,
      })
    );
    this.garagePadMesh.rotation.x = -Math.PI / 2;
    this.garagePadMesh.position.set(gz.x, 0.055, gz.z);
    this.scene.add(this.garagePadMesh);
  }

  private buildSnowBlanket(): void {
    const count = VERT_STRIDE * VERT_STRIDE;
    this.snowDepth = new Float32Array(count);
    this.snowBerm = new Float32Array(count);
    this.isRoadVertex = new Uint8Array(count);
    this.isClearedRoadVertex = new Uint8Array(count);

    this.snowGeometry = new THREE.PlaneGeometry(WORLD_SIZE, WORLD_SIZE, GRID_RES, GRID_RES);
    this.snowGeometry.rotateX(-Math.PI / 2);

    const colors = new Float32Array(count * 3);
    this.snowGeometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));

    const allDriveways = [
      ...this.layout.driveways,
      {
        id: 'garage',
        name: 'Garage',
        x: this.layout.garageZone.x,
        z: this.layout.garageZone.z,
        radius: this.layout.garageZone.radius,
        cleared: true,
      },
    ];

    const posAttr = this.snowGeometry.attributes.position as THREE.BufferAttribute;
    let roadVerts = 0;
    for (let iz = 0; iz < VERT_STRIDE; iz++) {
      for (let ix = 0; ix < VERT_STRIDE; ix++) {
        const idx = iz * VERT_STRIDE + ix;
        const wx = posAttr.getX(idx);
        const wz = posAttr.getZ(idx);
        const onRoad = isPointOnRoad(wx, wz, allDriveways);
        this.isRoadVertex[idx] = onRoad ? 1 : 0;
        if (onRoad) roadVerts++;
      }
    }
    this.totalRoadVertices = Math.max(1, roadVerts);

    const snowMat = new THREE.MeshStandardMaterial({
      map: this.textures.snowAlbedo,
      bumpMap: this.textures.snowBump,
      bumpScale: 0.08,
      vertexColors: true,
      roughness: 0.88,
      metalness: 0.03,
    });

    const snowMesh = new THREE.Mesh(this.snowGeometry, snowMat);
    snowMesh.receiveShadow = true;
    this.scene.add(snowMesh);
  }

  private buildTownStructures(): void {
    // Buildings
    for (const b of this.layout.buildings) {
      this.scene.add(createBuildingMesh(b, this.textures));
    }

    // Town Square Gazebo
    this.scene.add(createTownGazebo(this.textures));

    // Alpine Streetlamps
    for (const lamp of this.layout.lamps) {
      this.scene.add(createStreetlamp(lamp.x, lamp.z, lamp.rotationY));
    }

    // Playful Snowmen
    for (const sm of this.layout.snowmen) {
      const rig = createSnowman(sm.x, sm.z, sm.rotationY);
      this.snowmen.push(rig);
      this.scene.add(rig.root);
    }

    // Sculpted Powder Drift Mounds
    const moundGeo = new THREE.SphereGeometry(1, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.55);
    const moundMat = new THREE.MeshStandardMaterial({
      map: this.textures.snowAlbedo,
      color: 0xffffff,
      roughness: 0.84,
      metalness: 0.04,
    });
    for (const dm of this.layout.driftMounds) {
      const mesh = new THREE.Mesh(moundGeo, moundMat);
      mesh.position.set(dm.x, 0.02, dm.z);
      mesh.scale.set(dm.radius, dm.height, dm.radius * 0.86);
      mesh.rotation.y = (dm.x * 0.7 + dm.z * 0.3) % Math.PI;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      this.scene.add(mesh);
      this.driftMounds.push({
        x: dm.x,
        z: dm.z,
        radius: dm.radius,
        remaining: 1,
        mesh,
        cleared: false,
      });
    }

    // Cozy wooden split-rail fences along scenic bends
    const fenceMat = new THREE.MeshStandardMaterial({
      map: this.textures.timberAlbedo,
      color: 0x7b5234,
      roughness: 0.88,
    });
    const postGeo = new THREE.CylinderGeometry(0.08, 0.1, 0.95, 6);
    const railGeo = new THREE.BoxGeometry(2.5, 0.1, 0.08);
    const fenceLines: [number, number, number][] = [
      [-18.8, -28.8, 0],
      [-21.2, -28.8, 0],
      [18.8, -28.8, 0],
      [21.2, -28.8, 0],
      [-18.8, 28.8, 0],
      [18.8, 28.8, 0],
      [-28.8, -18.8, Math.PI / 2],
      [28.8, -18.8, Math.PI / 2],
    ];
    for (const [fx, fz, rot] of fenceLines) {
      const fg = new THREE.Group();
      fg.position.set(fx, 0, fz);
      fg.rotation.y = rot;
      const p1 = new THREE.Mesh(postGeo, fenceMat);
      p1.position.set(-1.15, 0.45, 0);
      const p2 = new THREE.Mesh(postGeo, fenceMat);
      p2.position.set(1.15, 0.45, 0);
      const r1 = new THREE.Mesh(railGeo, fenceMat);
      r1.position.set(0, 0.72, 0);
      const r2 = new THREE.Mesh(railGeo, fenceMat);
      r2.position.set(0, 0.38, 0);
      fg.add(p1, p2, r1, r2);
      this.scene.add(fg);
    }
  }

  private buildInstancedPineForest(): void {
    const count = this.layout.trees.length;
    if (count === 0) return;

    const trunkGeo = new THREE.CylinderGeometry(0.22, 0.34, 1.3, 7);
    trunkGeo.translate(0, 0.65, 0);
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x4e3222, roughness: 0.92 });

    const tier1Geo = new THREE.ConeGeometry(1.75, 2.3, 8);
    tier1Geo.translate(0, 2.0, 0);
    const tier2Geo = new THREE.ConeGeometry(1.38, 2.1, 8);
    tier2Geo.translate(0, 3.2, 0);
    const tier3Geo = new THREE.ConeGeometry(0.95, 1.85, 8);
    tier3Geo.translate(0, 4.35, 0);

    const snowCapGeo = new THREE.ConeGeometry(0.84, 1.15, 8);
    snowCapGeo.translate(0, 4.82, 0);

    const foliageMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.85,
      metalness: 0.02,
    });
    const snowCapMat = new THREE.MeshStandardMaterial({
      color: 0xf4f8ff,
      roughness: 0.86,
    });

    const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, count);
    const t1 = new THREE.InstancedMesh(tier1Geo, foliageMat, count);
    const t2 = new THREE.InstancedMesh(tier2Geo, foliageMat, count);
    const t3 = new THREE.InstancedMesh(tier3Geo, foliageMat, count);
    const caps = new THREE.InstancedMesh(snowCapGeo, snowCapMat, count);

    t1.castShadow = !this.isSoftwareGl;
    t2.castShadow = !this.isSoftwareGl;
    caps.receiveShadow = true;

    this.layout.trees.forEach((tree, i) => {
      _pos.set(tree.x, 0, tree.z);
      _euler.set(0, tree.rotationY, 0);
      _quat.setFromEuler(_euler);
      _scale.set(tree.scale, tree.scale * (0.94 + (i % 5) * 0.04), tree.scale);
      _mat4.compose(_pos, _quat, _scale);

      trunks.setMatrixAt(i, _mat4);
      t1.setMatrixAt(i, _mat4);
      t2.setMatrixAt(i, _mat4);
      t3.setMatrixAt(i, _mat4);
      caps.setMatrixAt(i, _mat4);

      _color.setHex(tree.tint);
      t1.setColorAt(i, _color);
      _color.offsetHSL(0, 0, 0.03);
      t2.setColorAt(i, _color);
      _color.offsetHSL(0, 0, 0.04);
      t3.setColorAt(i, _color);
    });

    for (const im of [trunks, t1, t2, t3, caps]) {
      im.instanceMatrix.needsUpdate = true;
      if (im.instanceColor) im.instanceColor.needsUpdate = true;
      im.computeBoundingSphere();
      this.scene.add(im);
    }
  }

  private buildMountainHorizon(): void {
    // Sculpted alpine snow-capped ridges ringing the distant valley beyond the forest
    const rockMat = new THREE.MeshStandardMaterial({
      color: 0x5c6f88,
      roughness: 0.92,
      flatShading: true,
    });
    const peakSnowMat = new THREE.MeshStandardMaterial({
      color: 0xedf4ff,
      roughness: 0.85,
      flatShading: true,
    });

    const peakCount = 26;
    for (let i = 0; i < peakCount; i++) {
      const ang = (i / peakCount) * Math.PI * 2 + 0.12;
      const dist = 68 + (i % 3) * 12;
      const h = 16 + ((i * 7) % 15);
      const r = 13 + ((i * 5) % 8);
      const mx = Math.cos(ang) * dist;
      const mz = Math.sin(ang) * dist;

      const peakGroup = new THREE.Group();
      peakGroup.position.set(mx, -0.5, mz);
      peakGroup.rotation.y = ang;

      const base = new THREE.Mesh(new THREE.ConeGeometry(r, h, 7), rockMat);
      base.position.y = h * 0.5;
      const cap = new THREE.Mesh(new THREE.ConeGeometry(r * 0.56, h * 0.54, 7), peakSnowMat);
      cap.position.y = h * 0.76;
      peakGroup.add(base, cap);
      this.scene.add(peakGroup);
    }
  }

  private buildSnowplow(): void {
    this.truck = createSnowplowTruck(this.textures);
    this.truck.setBladeLevel(this.upgrades.blade);
    this.truck.setPaint(this.selectedPaint);
    this.truck.setSaltLevel(this.upgrades.salt);
    this.scene.add(this.truck.root);
  }

  private buildParticlesAndSnowfall(): void {
    // Pooled 3D particle bursts (InstancedMesh)
    const pGeo = new THREE.DodecahedronGeometry(0.22, 0);
    const pMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.75,
      metalness: 0.05,
    });
    this.particleMesh = new THREE.InstancedMesh(pGeo, pMat, MAX_PARTICLES);
    this.particleMesh.frustumCulled = false;

    for (let i = 0; i < MAX_PARTICLES; i++) {
      this.particles.push({
        active: false,
        x: 0,
        y: -50,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        life: 0,
        maxLife: 1,
        size: 1,
        kind: 'snow',
      });
      _mat4.makeScale(0, 0, 0);
      this.particleMesh.setMatrixAt(i, _mat4);
      this.particleMesh.setColorAt(i, _color.setHex(0xffffff));
    }
    this.particleMesh.instanceMatrix.needsUpdate = true;
    if (this.particleMesh.instanceColor) this.particleMesh.instanceColor.needsUpdate = true;
    this.scene.add(this.particleMesh);

    // Gentle ambient alpine snowfall
    const sfGeo = new THREE.BufferGeometry();
    this.snowfallPositions = new Float32Array(SNOWFALL_COUNT * 3);
    this.snowfallSpeeds = new Float32Array(SNOWFALL_COUNT);
    for (let i = 0; i < SNOWFALL_COUNT; i++) {
      this.snowfallPositions[i * 3] = (Math.random() - 0.5) * 90;
      this.snowfallPositions[i * 3 + 1] = Math.random() * 26;
      this.snowfallPositions[i * 3 + 2] = (Math.random() - 0.5) * 90;
      this.snowfallSpeeds[i] = 1.6 + Math.random() * 1.9;
    }
    sfGeo.setAttribute('position', new THREE.BufferAttribute(this.snowfallPositions, 3));
    const sfMat = new THREE.PointsMaterial({
      color: 0xffffff,
      size: 0.24,
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
    });
    this.snowfallPoints = new THREE.Points(sfGeo, sfMat);
    this.snowfallPoints.frustumCulled = false;
    this.scene.add(this.snowfallPoints);
  }

  public setupShift(shiftNum: number, showToast = true): void {
    this.shift = shiftNum;
    this.shiftEarnedCoins = 0;
    this.shiftVictoryTriggered = false;
    this.lastShiftSummary = null;
    this.maxComboThisShift = 1;
    this.comboCount = 0;
    this.comboMultiplier = 1;
    this.comboBankValue = 0;
    this.comboTimer = 0;

    // Timer scales smoothly with storm intensity while staying cozy & fair
    this.timeRemaining = Math.max(90, 130 - (shiftNum - 1) * 5);

    // Reset truck right outside the Timber Garage on Main Street facing Town Square
    this.truckX = 0;
    this.truckZ = 14.5;
    this.truckHeading = Math.PI;
    this.vx = 0;
    this.vz = 0;
    this.boostCharge = 1;
    this.driftVisualAngle = 0;
    this.cameraTarget.set(this.truckX, 0, this.truckZ);

    // Reset driveways
    for (let i = 0; i < this.layout.driveways.length; i++) {
      this.layout.driveways[i].cleared = false;
      const vis = this.drivewayVisuals[i];
      if (vis) {
        vis.ringMesh.visible = true;
        (vis.ringMesh.material as THREE.MeshBasicMaterial).color.setHex(0xfbbf24);
        vis.beaconMesh.visible = true;
      }
    }

    // Reset snowmen upright
    for (const sm of this.snowmen) {
      sm.knocked = false;
      sm.knockTimer = 0;
      sm.topGroup.position.set(0, 0, 0);
      sm.topGroup.rotation.set(0, 0, 0);
      sm.hatMesh.position.set(0, 1.92, 0);
      sm.hatMesh.rotation.set(0, 0, 0);
    }

    // Reset drift mounds (deeper on higher shifts)
    const driftScale = 1 + Math.min(0.35, (shiftNum - 1) * 0.08);
    for (const dm of this.driftMounds) {
      dm.cleared = false;
      dm.remaining = 1;
      dm.mesh.visible = true;
      dm.mesh.scale.set(dm.radius, 0.88 * driftScale, dm.radius * 0.86);
    }

    // Refill snow blanket across town
    const posAttr = this.snowGeometry.attributes.position as THREE.BufferAttribute;
    const colAttr = this.snowGeometry.attributes.color as THREE.BufferAttribute;
    const baseDepth = 0.34 + Math.min(0.14, (shiftNum - 1) * 0.03);
    this.clearedRoadVertices = 0;

    for (let iz = 0; iz < VERT_STRIDE; iz++) {
      for (let ix = 0; ix < VERT_STRIDE; ix++) {
        const idx = iz * VERT_STRIDE + ix;
        const wx = posAttr.getX(idx);
        const wz = posAttr.getZ(idx);

        this.snowBerm[idx] = 0;
        this.isClearedRoadVertex[idx] = 0;

        // Keep immediate truck spawn & garage apron lightly cleared so truck sits cleanly on tarmac
        const distTruck = Math.hypot(wx - this.truckX, wz - this.truckZ);
        const distGarage = Math.hypot(wx - this.layout.garageZone.x, wz - this.layout.garageZone.z);

        if (this.isRoadVertex[idx] === 1) {
          if (distTruck < 2.2 || distGarage < 2.7) {
            this.snowDepth[idx] = 0;
            this.isClearedRoadVertex[idx] = 1;
            this.clearedRoadVertices++;
          } else {
            const ripple = Math.sin(wx * 0.25) * Math.cos(wz * 0.25) * 0.06;
            this.snowDepth[idx] = baseDepth + ripple;
          }
        } else {
          // Off-road snowbanks gently undulate
          const bankRipple = Math.sin(wx * 0.16 + wz * 0.12) * 0.14;
          const distEdge = Math.max(Math.abs(wx), Math.abs(wz));
          const outerSlope = distEdge > 31 ? (distEdge - 31) * 0.12 : 0;
          this.snowDepth[idx] = 0.48 + bankRipple + outerSlope;
        }

        this.applySnowVertexVisual(idx, posAttr, colAttr);
      }
    }

    posAttr.needsUpdate = true;
    colAttr.needsUpdate = true;
    this.snowGeometry.computeVertexNormals();

    if (showToast) {
      const name = SHIFT_NAMES[(shiftNum - 1) % SHIFT_NAMES.length];
      this.showToast(`Shift ${shiftNum}: ${name}`, 'frost');
    }
    this.emitHud();
  }

  private applySnowVertexVisual(
    idx: number,
    posAttr: THREE.BufferAttribute,
    colAttr: THREE.BufferAttribute
  ): void {
    const d = this.snowDepth[idx];
    const berm = this.snowBerm[idx];
    if (d <= 0.01 && this.isRoadVertex[idx] === 1) {
      // Drop below pavement so crisp asphalt/cobblestone shows through cleanly
      posAttr.setY(idx, -0.1);
      colAttr.setXYZ(idx, 0.72, 0.82, 0.94);
    } else {
      const y = Math.max(-0.08, d + berm);
      posAttr.setY(idx, y);
      // Warm sunlit snow tops vs cool alpine shadow crevices
      const shade = THREE.MathUtils.clamp(0.84 + y * 0.24, 0.78, 1.0);
      colAttr.setXYZ(idx, shade * 0.96, shade * 0.98, Math.min(1, shade * 1.03));
    }
  }

  public startGame(mode: GameMode): void {
    this.sound.unlock();
    this.sound.playUiClick();
    this.mode = mode;
    this.phase = 'playing';
    this.score = 0;
    this.setupShift(this.shift, true);
    this.emitHud();
  }

  public setPhase(next: GamePhase): void {
    this.phase = next;
    if (next !== 'playing') {
      this.keys.clear();
      this.sound.updateContinuous({
        active: false,
        speedRatio: 0,
        plowingIntensity: 0,
        driftingIntensity: 0,
        boosting: false,
      });
    }
    this.emitHud();
  }

  public setMode(mode: GameMode): void {
    this.mode = mode;
    this.emitHud();
  }

  public startNextShift(): void {
    this.sound.unlock();
    this.sound.playUiClick();
    this.phase = 'playing';
    this.setupShift(this.shift + 1, true);
  }

  public restartCurrentShift(): void {
    this.sound.unlock();
    this.sound.playUiClick();
    this.phase = 'playing';
    this.setupShift(this.shift, true);
  }

  public syncUpgradesAndPaint(upgrades: UpgradeLevels, paint: TruckPaintId, coins: number): void {
    this.upgrades = { ...upgrades };
    this.selectedPaint = paint;
    this.coins = coins;
    this.truck.setBladeLevel(upgrades.blade);
    this.truck.setPaint(paint);
    this.truck.setSaltLevel(upgrades.salt);
    this.emitHud();
  }

  public cycleCameraZoom(): CameraZoomMode {
    const order: CameraZoomMode[] = ['standard', 'close', 'overview'];
    const idx = order.indexOf(this.cameraZoom);
    this.cameraZoom = order[(idx + 1) % order.length];
    this.sound.playUiClick();
    this.emitHud();
    return this.cameraZoom;
  }

  public honkHorn(): void {
    this.sound.unlock();
    this.sound.playHorn();
    this.showToast('Honk! Honk!', 'warm');
  }

  public resetTruckPosition(): void {
    this.truckX = 0;
    this.truckZ = 14.5;
    this.truckHeading = Math.PI;
    this.vx = 0;
    this.vz = 0;
    this.showToast('Truck reset to Main Street', 'frost');
  }

  public bindMinimapCanvas(canvas: HTMLCanvasElement | null): void {
    this.minimapCanvas = canvas;
    if (canvas) this.renderMinimap();
  }

  private showToast(text: string, tone: 'gold' | 'frost' | 'warm'): void {
    this.toastText = text;
    this.toastTone = tone;
    this.toastTimer = 2.4;
  }

  private bindEvents(): void {
    window.addEventListener('resize', this.handleResize);
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.handleBlur);
    this.renderer.domElement.addEventListener('webglcontextlost', this.handleContextLost);
  }

  private handleResize = (): void => {
    if (this.disposed) return;
    const width = Math.max(1, this.container.clientWidth);
    const height = Math.max(1, this.container.clientHeight);
    this.renderer.setSize(width, height);
    this.updateCameraProjection(width, height);
  };

  private updateCameraProjection(width: number, height: number): void {
    const aspect = width / Math.max(1, height);
    const f = this.currentFrustum;
    this.camera.left = (-f * aspect) / 2;
    this.camera.right = (f * aspect) / 2;
    this.camera.top = f / 2;
    this.camera.bottom = -f / 2;
    this.camera.updateProjectionMatrix();
  }

  private handleKeyDown = (e: KeyboardEvent): void => {
    const code = e.code;
    if (
      code === 'Space' ||
      code === 'ArrowUp' ||
      code === 'ArrowDown' ||
      code === 'ArrowLeft' ||
      code === 'ArrowRight'
    ) {
      e.preventDefault();
    }

    if (e.repeat) return;

    this.sound.unlock();

    if (code === 'KeyM') {
      const nextMuted = this.sound.toggleMute();
      this.callbacks.onMuteChange(nextMuted);
      return;
    }

    if (this.phase === 'title') {
      if (code === 'Enter' || code === 'Space') {
        this.startGame(this.mode);
      }
      return;
    }

    if (code === 'Escape' || code === 'KeyP') {
      if (this.phase === 'playing' || this.phase === 'paused' || this.phase === 'shop') {
        this.callbacks.onTogglePauseRequest();
      }
      return;
    }

    if (code === 'KeyB' || code === 'Tab') {
      if (this.phase === 'playing' || this.phase === 'shop') {
        e.preventDefault();
        this.callbacks.onOpenShopRequest();
      }
      return;
    }

    if (this.phase !== 'playing') return;

    if (code === 'KeyH') {
      this.honkHorn();
    } else if (code === 'KeyC') {
      this.cycleCameraZoom();
    } else if (code === 'KeyR') {
      this.resetTruckPosition();
    } else if (code === 'ShiftLeft' || code === 'ShiftRight') {
      if (this.boostCharge > 0.18) {
        this.sound.playBoostBurst();
      }
    }

    this.keys.add(code);
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code);
  };

  private handleBlur = (): void => {
    this.keys.clear();
  };

  private handleContextLost = (e: Event): void => {
    e.preventDefault();
  };

  private spawnParticle(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    size: number,
    maxLife: number,
    kind: Particle['kind']
  ): void {
    const p = this.particles[this.particleCursor];
    this.particleCursor = (this.particleCursor + 1) % MAX_PARTICLES;
    p.active = true;
    p.x = x;
    p.y = y;
    p.z = z;
    p.vx = vx;
    p.vy = vy;
    p.vz = vz;
    p.life = maxLife;
    p.maxLife = maxLife;
    p.size = size;
    p.kind = kind;
  }

  private tick = (): void => {
    if (this.disposed) return;

    const now = performance.now();
    const rawDt = (now - this.lastTimestamp) / 1000;
    this.lastTimestamp = now;
    const dt = Math.min(Math.max(rawDt, 0.001), 0.05);

    this.elapsed += dt;
    this.stepSimulation(dt);
    this.renderer.render(this.scene, this.camera);

    if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  };

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (!gl || typeof gl.fenceSync !== 'function') {
      this.frameId = window.setTimeout(cb, 80);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private stepSimulation(dt: number): void {
    this.updateAmbientSnowfall(dt);
    this.updateParticles(dt);
    this.updateAnimatedProps(dt);

    if (this.toastTimer > 0) {
      this.toastTimer = Math.max(0, this.toastTimer - dt);
      if (this.toastTimer === 0) this.toastText = null;
    }

    if (this.phase === 'title') {
      this.titleOrbitAngle += dt * 0.14;
      const dist = 56;
      this.camera.position.set(
        Math.cos(this.titleOrbitAngle) * dist,
        42,
        Math.sin(this.titleOrbitAngle) * dist
      );
      this.camera.lookAt(0, 1.5, 0);
      const targetF = 34;
      if (Math.abs(this.currentFrustum - targetF) > 0.05) {
        this.currentFrustum = THREE.MathUtils.damp(this.currentFrustum, targetF, 4, dt);
        this.updateCameraProjection(this.container.clientWidth, this.container.clientHeight);
      }
      return;
    }

    if (this.phase !== 'playing') {
      return;
    }

    // Brief hitstop on heavy collision impacts
    if (this.hitstopTimer > 0) {
      this.hitstopTimer = Math.max(0, this.hitstopTimer - dt);
      this.updateCamera(dt);
      return;
    }

    // Countdown timer in Shift Challenge mode
    if (this.mode === 'shift') {
      this.timeRemaining = Math.max(0, this.timeRemaining - dt);
      if (this.timeRemaining <= 0 && !this.shiftVictoryTriggered) {
        const clearPct = this.getClearPercent();
        if (clearPct >= TARGET_CLEAR_PERCENT) {
          this.triggerShiftVictory();
        } else {
          this.phase = 'gameover';
          this.sound.updateContinuous({
            active: false,
            speedRatio: 0,
            plowingIntensity: 0,
            driftingIntensity: 0,
            boosting: false,
          });
          this.emitHud();
        }
        return;
      }
    }

    const clearedNow = this.stepTruckPhysics(dt);
    this.stepDriftMoundsAndSnowmen(dt);
    this.stepComboSystem(dt, clearedNow);
    this.updateCamera(dt);

    // Throttled HUD & Minimap updates
    this.hudEmitAccum += dt;
    if (this.hudEmitAccum >= 0.08) {
      this.hudEmitAccum = 0;
      this.emitHud();
    }

    this.minimapAccum += dt;
    if (this.minimapAccum >= 0.12) {
      this.minimapAccum = 0;
      this.renderMinimap();
    }
  }

  private stepTruckPhysics(dt: number): number {
    const accelInput =
      (this.keys.has('KeyW') || this.keys.has('ArrowUp') ? 1 : 0) -
      (this.keys.has('KeyS') || this.keys.has('ArrowDown') ? 1 : 0);
    const steerInput =
      (this.keys.has('KeyA') || this.keys.has('ArrowLeft') ? 1 : 0) -
      (this.keys.has('KeyD') || this.keys.has('ArrowRight') ? 1 : 0);
    const driftHeld = this.keys.has('Space');
    const boostHeld = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');

    // Upgrade-driven parameters
    const engineMult = 1 + this.upgrades.engine * 0.15;
    const turboDur = 2.6 + this.upgrades.turbo * 0.65;
    const turboRecharge = 0.24 + this.upgrades.turbo * 0.055;

    if (boostHeld && this.boostCharge > 0.04 && accelInput >= 0) {
      this.isBoosting = true;
      this.boostCharge = Math.max(0, this.boostCharge - dt / turboDur);
    } else {
      this.isBoosting = false;
      this.boostCharge = Math.min(1, this.boostCharge + dt * turboRecharge);
    }

    const fwdX = Math.sin(this.truckHeading);
    const fwdZ = Math.cos(this.truckHeading);
    const rightX = Math.cos(this.truckHeading);
    const rightZ = -Math.sin(this.truckHeading);

    // Decompose current velocity into forward & lateral components
    let forwardVel = this.vx * fwdX + this.vz * fwdZ;
    let lateralVel = this.vx * rightX + this.vz * rightZ;
    const speed = Math.hypot(this.vx, this.vz);

    // Determine if currently drifting (holding Space while turning at speed)
    const canDrift = driftHeld && speed > 4.2;
    this.isDrifting = canDrift && (Math.abs(steerInput) > 0.1 || Math.abs(lateralVel) > 2.2);

    // Acceleration & braking
    const maxSpeed = (14.5 * engineMult) * (this.isBoosting ? 1.42 : 1.0);
    const accelForce = (26.0 * engineMult) * (this.isBoosting ? 1.55 : 1.0);
    const reverseMax = 7.5 * engineMult;

    if (accelInput > 0) {
      forwardVel += accelForce * dt;
    } else if (accelInput < 0) {
      if (forwardVel > 1.2) {
        forwardVel -= 34 * dt; // Crisp winter brake
      } else {
        forwardVel -= 16 * engineMult * dt;
      }
    } else {
      // Natural rolling resistance on winter pavement/snow
      forwardVel *= Math.exp(-2.6 * dt);
    }

    forwardVel = THREE.MathUtils.clamp(forwardVel, -reverseMax, maxSpeed);

    // Steering responsiveness (snappier turn-in while drifting)
    const steerGripFactor = THREE.MathUtils.clamp(speed / 4.2, 0, 1);
    const reverseSign = forwardVel < -0.5 ? -1 : 1;
    const driftTurnBonus = this.isDrifting ? 1.42 + this.upgrades.drift * 0.05 : 1.0;
    const turnRate = (2.55 * driftTurnBonus) * steerGripFactor * reverseSign;
    this.truckHeading += steerInput * turnRate * dt;

    // Recompute basis after heading rotation
    const newFwdX = Math.sin(this.truckHeading);
    const newFwdZ = Math.cos(this.truckHeading);
    const newRightX = Math.cos(this.truckHeading);
    const newRightZ = -Math.sin(this.truckHeading);

    // Lateral friction: high grip when driving straight, silky controllable slide when drifting!
    const lateralDamping = this.isDrifting
      ? 1.55 - this.upgrades.drift * 0.06
      : 7.8;
    // Inject slight tail kick when initiating a drift
    if (this.isDrifting && Math.abs(steerInput) > 0.1) {
      lateralVel += -steerInput * 9.5 * dt;
    }
    lateralVel *= Math.exp(-lateralDamping * dt);
    lateralVel = THREE.MathUtils.clamp(lateralVel, -12, 12);

    this.vx = newFwdX * forwardVel + newRightX * lateralVel;
    this.vz = newFwdZ * forwardVel + newRightZ * lateralVel;

    // Integrate position
    let nextX = this.truckX + this.vx * dt;
    let nextZ = this.truckZ + this.vz * dt;

    // Soft valley perimeter boundary (snowy forest edge)
    if (Math.abs(nextX) > PLAYABLE_BOUND) {
      nextX = Math.sign(nextX) * PLAYABLE_BOUND;
      this.vx *= -0.35;
    }
    if (Math.abs(nextZ) > PLAYABLE_BOUND) {
      nextZ = Math.sign(nextZ) * PLAYABLE_BOUND;
      this.vz *= -0.35;
    }

    // Resolve collisions with chalets, gazebo, and pines
    const truckRadius = 1.25;
    let hitHard = false;

    for (const box of this.layout.collidersBox) {
      const closestX = THREE.MathUtils.clamp(nextX, box.minX, box.maxX);
      const closestZ = THREE.MathUtils.clamp(nextZ, box.minZ, box.maxZ);
      const dx = nextX - closestX;
      const dz = nextZ - closestZ;
      const distSq = dx * dx + dz * dz;
      if (distSq < truckRadius * truckRadius) {
        const dist = Math.sqrt(distSq) || 0.001;
        const nx = dx / dist;
        const nz = dz / dist;
        const overlap = truckRadius - dist;
        nextX += nx * overlap;
        nextZ += nz * overlap;
        const vn = this.vx * nx + this.vz * nz;
        if (vn < -4.2) hitHard = true;
        if (vn < 0) {
          this.vx -= 1.45 * vn * nx;
          this.vz -= 1.45 * vn * nz;
        }
      }
    }

    for (const c of this.layout.collidersCircle) {
      const dx = nextX - c.x;
      const dz = nextZ - c.z;
      const minD = truckRadius + c.radius;
      const distSq = dx * dx + dz * dz;
      if (distSq < minD * minD) {
        const dist = Math.sqrt(distSq) || 0.001;
        const nx = dx / dist;
        const nz = dz / dist;
        const overlap = minD - dist;
        nextX += nx * overlap;
        nextZ += nz * overlap;
        const vn = this.vx * nx + this.vz * nz;
        if (vn < -4.5) hitHard = true;
        if (vn < 0) {
          this.vx -= 1.45 * vn * nx;
          this.vz -= 1.45 * vn * nz;
        }
      }
    }

    if (hitHard) {
      this.hitstopTimer = 0.042;
      this.shakeIntensity = Math.min(1.0, this.shakeIntensity + 0.55);
      this.sound.playBumpThud();
      if (this.comboCount >= 2) {
        this.showToast('Bump! Drift combo lost', 'warm');
      }
      this.comboCount = 0;
      this.comboMultiplier = 1;
      this.comboBankValue = 0;
      this.comboTimer = 0;
    }

    this.truckX = nextX;
    this.truckZ = nextZ;

    // Sweep the curved steel plow blade through the snowfield!
    const clearedThisFrame = this.sweepSnowfield(newFwdX, newFwdZ, newRightX, newRightZ, speed);

    // Visual suspension, wheel spin, steering angle, beacon rotation & particles
    this.steerVisual = THREE.MathUtils.damp(this.steerVisual, steerInput * 0.45, 12, dt);
    this.wheelSpin += forwardVel * dt * 2.1;

    const targetDriftAngle = this.isDrifting ? -steerInput * 0.24 - lateralVel * 0.032 : -lateralVel * 0.025;
    this.driftVisualAngle = THREE.MathUtils.damp(this.driftVisualAngle, targetDriftAngle, 9, dt);

    const targetPitch = (accelInput > 0 ? -0.045 : accelInput < 0 ? 0.065 : 0) - (this.isBoosting ? 0.04 : 0);
    const targetRoll = THREE.MathUtils.clamp(-lateralVel * 0.02 + steerInput * 0.055, -0.15, 0.15);
    this.bodyPitch = THREE.MathUtils.damp(this.bodyPitch, targetPitch, 10, dt);
    this.bodyRoll = THREE.MathUtils.damp(this.bodyRoll, targetRoll, 10, dt);

    this.truck.root.position.set(this.truckX, 0, this.truckZ);
    this.truck.root.rotation.y = this.truckHeading + this.driftVisualAngle * 0.45;
    this.truck.bodyTiltGroup.rotation.x = this.bodyPitch;
    this.truck.bodyTiltGroup.rotation.z = this.bodyRoll;
    // Slight bounce over snow
    this.truck.bodyTiltGroup.position.y = Math.sin(this.elapsed * 22) * Math.min(0.035, speed * 0.0028);

    // Angle plow slightly into drift
    this.truck.plowGroup.rotation.y = THREE.MathUtils.clamp(-this.driftVisualAngle * 0.65, -0.22, 0.22);

    this.truck.frontWheelLeftPivot.rotation.y = this.steerVisual;
    this.truck.frontWheelRightPivot.rotation.y = this.steerVisual;
    for (const w of this.truck.wheelMeshes) {
      w.rotation.x = this.wheelSpin;
    }

    // Rotate amber roof warning beacon
    this.truck.beaconGroup.rotation.y += dt * 7.5;

    // Brighten red taillights on brake or power drift
    this.truck.tailLightMat.emissiveIntensity = accelInput < 0 || this.isDrifting ? 2.8 : 0.75;

    // Exhaust & turbo spark puffs
    if (this.isBoosting && Math.random() < 0.75) {
      this.spawnParticle(
        this.truckX - newFwdX * 0.35 + (Math.random() - 0.5) * 1.4,
        2.1,
        this.truckZ - newFwdZ * 0.35,
        -newFwdX * 2.5 + (Math.random() - 0.5) * 1.2,
        2.2 + Math.random() * 1.2,
        -newFwdZ * 2.5 + (Math.random() - 0.5) * 1.2,
        0.55,
        0.45,
        'spark'
      );
    } else if (speed > 2.5 && Math.random() < 0.22) {
      this.spawnParticle(
        this.truckX - newFwdX * 0.1 + newRightX * (Math.random() > 0.5 ? 0.85 : -0.85),
        2.15,
        this.truckZ - newFwdZ * 0.1 + newRightZ * (Math.random() > 0.5 ? 0.85 : -0.85),
        (Math.random() - 0.5) * 0.5,
        1.6 + Math.random() * 0.7,
        (Math.random() - 0.5) * 0.5,
        0.48,
        0.65,
        'smoke'
      );
    }

    // Drift snow spray roostertail from rear tires
    if (this.isDrifting && speed > 4.5 && Math.random() < 0.8) {
      const side = lateralVel > 0 ? -1 : 1;
      this.spawnParticle(
        this.truckX - newFwdX * 1.1 + newRightX * side * 0.9,
        0.3,
        this.truckZ - newFwdZ * 1.1 + newRightZ * side * 0.9,
        newRightX * side * 4.5 - newFwdX * 2.0,
        2.0 + Math.random() * 1.8,
        newRightZ * side * 4.5 - newFwdZ * 2.0,
        0.65 + Math.random() * 0.45,
        0.55,
        'snow'
      );
    }

    // Continuous procedural engine, snow scrape & drift swoosh audio
    this.sound.updateContinuous({
      active: true,
      speedRatio: speed / 15,
      plowingIntensity: Math.min(1, clearedThisFrame / 6),
      driftingIntensity: this.isDrifting ? Math.min(1, Math.abs(lateralVel) / 6.5) : 0,
      boosting: this.isBoosting,
    });

    return clearedThisFrame;
  }

  private sweepSnowfield(
    fwdX: number,
    fwdZ: number,
    rightX: number,
    rightZ: number,
    speed: number
  ): number {
    if (speed < 0.6) return 0;

    const bladeHalfWidth = (1.42 + this.upgrades.blade * 0.29) * (this.isDrifting ? 1.14 : 1.0);
    const bladeCenterX = this.truckX + fwdX * 2.15;
    const bladeCenterZ = this.truckZ + fwdZ * 2.15;

    const posAttr = this.snowGeometry.attributes.position as THREE.BufferAttribute;
    const colAttr = this.snowGeometry.attributes.color as THREE.BufferAttribute;

    let minIX = VERT_STRIDE;
    let maxIX = -1;
    let minIZ = VERT_STRIDE;
    let maxIZ = -1;
    let clearedCount = 0;

    const cellSize = WORLD_SIZE / GRID_RES;

    const clearAtPoint = (px: number, pz: number, radius: number, pushBerm: boolean) => {
      const cix = Math.round(((px + HALF_WORLD) / WORLD_SIZE) * GRID_RES);
      const ciz = Math.round(((pz + HALF_WORLD) / WORLD_SIZE) * GRID_RES);
      const rCells = Math.ceil(radius / cellSize) + 1;

      for (let dz = -rCells; dz <= rCells; dz++) {
        const iz = ciz + dz;
        if (iz < 0 || iz >= VERT_STRIDE) continue;
        for (let dx = -rCells; dx <= rCells; dx++) {
          const ix = cix + dx;
          if (ix < 0 || ix >= VERT_STRIDE) continue;
          const idx = iz * VERT_STRIDE + ix;
          const vx = posAttr.getX(idx);
          const vz = posAttr.getZ(idx);
          const dist = Math.hypot(vx - px, vz - pz);

          if (dist <= radius) {
            if (this.snowDepth[idx] > 0.03) {
              const wasRoadUnclear = this.isRoadVertex[idx] === 1 && this.isClearedRoadVertex[idx] === 0;
              this.snowDepth[idx] = 0;
              this.snowBerm[idx] = 0;
              this.applySnowVertexVisual(idx, posAttr, colAttr);
              minIX = Math.min(minIX, ix);
              maxIX = Math.max(maxIX, ix);
              minIZ = Math.min(minIZ, iz);
              maxIZ = Math.max(maxIZ, iz);

              if (wasRoadUnclear) {
                this.isClearedRoadVertex[idx] = 1;
                this.clearedRoadVertices++;
                clearedCount++;
              }
            }
          } else if (pushBerm && dist <= radius + 1.25 && this.snowDepth[idx] > 0.12) {
            // Gently push displaced snow into a cozy side berm
            const push = (1 - (dist - radius) / 1.25) * 0.06;
            if (this.snowBerm[idx] < 0.28) {
              this.snowBerm[idx] = Math.min(0.28, this.snowBerm[idx] + push);
              this.applySnowVertexVisual(idx, posAttr, colAttr);
              minIX = Math.min(minIX, ix);
              maxIX = Math.max(maxIX, ix);
              minIZ = Math.min(minIZ, iz);
              maxIZ = Math.max(maxIZ, iz);
            }
          }
        }
      }
    };

    // Sample 5 overlapping points across the curved steel blade
    const samples = 5;
    for (let s = 0; s < samples; s++) {
      const t = (s / (samples - 1)) * 2 - 1;
      const sx = bladeCenterX + rightX * (t * bladeHalfWidth);
      const sz = bladeCenterZ + rightZ * (t * bladeHalfWidth);
      clearAtPoint(sx, sz, 0.92, s === 0 || s === samples - 1);
    }

    // Heated Salt Spreader upgrade melts a bonus trail behind the rear hopper
    if (this.upgrades.salt > 0) {
      const saltRadius = 0.85 + this.upgrades.salt * 0.28;
      clearAtPoint(this.truckX - fwdX * 1.9, this.truckZ - fwdZ * 1.9, saltRadius, false);
    }

    if (maxIX >= minIX) {
      posAttr.needsUpdate = true;
      colAttr.needsUpdate = true;
      // Fast local normal update around dirty patch
      this.recomputeLocalNormals(
        Math.max(1, minIX - 1),
        Math.min(VERT_STRIDE - 2, maxIX + 1),
        Math.max(1, minIZ - 1),
        Math.min(VERT_STRIDE - 2, maxIZ + 1)
      );
    }

    if (clearedCount > 0) {
      // Spawn joyful snow spray chunks flying off the plow blade
      const burstCount = Math.min(6, Math.ceil(clearedCount * 0.8));
      for (let i = 0; i < burstCount; i++) {
        const side = Math.random() > 0.5 ? 1 : -1;
        this.spawnParticle(
          bladeCenterX + rightX * (Math.random() - 0.5) * bladeHalfWidth * 2,
          0.38,
          bladeCenterZ + rightZ * (Math.random() - 0.5) * bladeHalfWidth * 2,
          rightX * side * (2.6 + Math.random() * 2.8) + fwdX * (1.2 + speed * 0.18),
          2.2 + Math.random() * 2.4,
          rightZ * side * (2.6 + Math.random() * 2.8) + fwdZ * (1.2 + speed * 0.18),
          0.55 + Math.random() * 0.5,
          0.5 + Math.random() * 0.25,
          'snow'
        );
      }

      // Award coins & score
      const saltBonus = 1 + this.upgrades.salt * 0.25;
      const baseCoins = clearedCount * 0.72 * saltBonus;
      const earned = Math.max(1, Math.round(baseCoins));
      this.addCoins(earned);
      this.score += Math.round(clearedCount * 10 * this.comboMultiplier);

      if (this.comboCount > 0) {
        this.comboBankValue += clearedCount * 1.6 * saltBonus;
      }

      if (Math.random() < 0.35) {
        this.sound.playCoinBlip(Math.min(7, this.comboCount));
      }

      this.checkDrivewayObjectives();
      this.checkClearProgressVictory();
    }

    return clearedCount;
  }

  private recomputeLocalNormals(minIX: number, maxIX: number, minIZ: number, maxIZ: number): void {
    const posAttr = this.snowGeometry.attributes.position as THREE.BufferAttribute;
    const normAttr = this.snowGeometry.attributes.normal as THREE.BufferAttribute;
    const step = (WORLD_SIZE / GRID_RES) * 2;

    for (let iz = minIZ; iz <= maxIZ; iz++) {
      for (let ix = minIX; ix <= maxIX; ix++) {
        const idx = iz * VERT_STRIDE + ix;
        const hL = posAttr.getY(idx - 1);
        const hR = posAttr.getY(idx + 1);
        const hU = posAttr.getY(idx - VERT_STRIDE);
        const hD = posAttr.getY(idx + VERT_STRIDE);
        const nx = hL - hR;
        const ny = step;
        const nz = hU - hD;
        const inv = 1 / Math.hypot(nx, ny, nz);
        normAttr.setXYZ(idx, nx * inv, ny * inv, nz * inv);
      }
    }
    normAttr.needsUpdate = true;
  }

  private stepDriftMoundsAndSnowmen(dt: number): void {
    // Deep powder drift mounds
    for (const dm of this.driftMounds) {
      if (dm.cleared) continue;
      const dist = Math.hypot(this.truckX - dm.x, this.truckZ - dm.z);
      if (dist < dm.radius + 1.5) {
        dm.cleared = true;
        dm.mesh.visible = false;
        const bonus = Math.round((30 + this.upgrades.salt * 8) * Math.max(1, this.comboMultiplier * 0.5));
        this.addCoins(bonus);
        this.score += 180;
        if (!this.isBoosting) {
          this.vx *= 0.86;
          this.vz *= 0.86;
        }
        this.shakeIntensity = Math.min(0.6, this.shakeIntensity + 0.22);
        this.sound.playSnowdriftPop();
        this.showToast(`Powder Drift Burst! +${bonus}`, 'frost');

        for (let i = 0; i < 16; i++) {
          const ang = (i / 16) * Math.PI * 2;
          const spd = 3 + Math.random() * 4.5;
          this.spawnParticle(
            dm.x,
            0.5,
            dm.z,
            Math.cos(ang) * spd,
            3.2 + Math.random() * 2.8,
            Math.sin(ang) * spd,
            0.85 + Math.random() * 0.5,
            0.75,
            i % 4 === 0 ? 'gold' : 'snow'
          );
        }
      }
    }

    // Playful Snowmen bonks!
    for (const sm of this.snowmen) {
      if (!sm.knocked) {
        const dist = Math.hypot(this.truckX - sm.baseX, this.truckZ - sm.baseZ);
        if (dist < 1.95) {
          sm.knocked = true;
          sm.knockTimer = 0;
          sm.velX = this.vx * 0.5 + (sm.baseX - this.truckX) * 4;
          sm.velZ = this.vz * 0.5 + (sm.baseZ - this.truckZ) * 4;
          this.sound.playSnowmanBoing();
          this.addCoins(25);
          this.score += 125;
          this.showToast('Snowman Bonk! +25', 'gold');

          for (let i = 0; i < 12; i++) {
            const ang = Math.random() * Math.PI * 2;
            this.spawnParticle(
              sm.baseX,
              1.2,
              sm.baseZ,
              Math.cos(ang) * 4,
              3.5 + Math.random() * 2,
              Math.sin(ang) * 4,
              0.65,
              0.7,
              i % 3 === 0 ? 'gold' : 'snow'
            );
          }
        }
      } else if (sm.knockTimer < 1.6) {
        sm.knockTimer += dt;
        const t = sm.knockTimer;
        sm.topGroup.position.x = sm.velX * t * 0.25;
        sm.topGroup.position.z = sm.velZ * t * 0.25;
        sm.topGroup.position.y = Math.max(-0.55, 3.2 * t - 4.9 * t * t);
        sm.topGroup.rotation.x = t * 5.2;
        sm.topGroup.rotation.z = t * 3.8;
        sm.hatMesh.position.y = 1.92 + Math.max(-1.4, 4.4 * t - 4.9 * t * t);
        sm.hatMesh.rotation.z = -t * 7.0;
      }
    }
  }

  private stepComboSystem(dt: number, clearedThisFrame: number): void {
    const maxMult = 4 + this.upgrades.drift;
    const graceWindow = 2.0 + this.upgrades.drift * 0.3;

    if (this.isDrifting && clearedThisFrame > 0) {
      this.driftAccumulator += clearedThisFrame + dt * 5;
      this.comboTimer = graceWindow;

      if (this.driftAccumulator >= 4.5) {
        this.driftAccumulator = 0;
        this.comboCount++;
        const nextMult = Math.min(maxMult, Number((1 + this.comboCount * 0.5).toFixed(1)));
        if (nextMult > this.comboMultiplier) {
          this.comboMultiplier = nextMult;
          this.maxComboThisShift = Math.max(this.maxComboThisShift, this.comboMultiplier);
          this.sound.playDriftStep(this.comboCount - 1);
        }
      }
    } else if (this.comboCount > 0) {
      // Keep combo alive briefly if plowing straight between chained drifts
      if (clearedThisFrame > 0) {
        this.comboTimer = Math.min(graceWindow, this.comboTimer + dt * 0.45);
      } else {
        this.comboTimer -= dt;
      }

      if (this.comboTimer <= 0) {
        // Bank the Drift Combo!
        const payout = Math.max(12, Math.round(this.comboBankValue * this.comboMultiplier));
        this.addCoins(payout);
        this.score += Math.round(payout * 8);
        this.sound.playComboBank(this.comboMultiplier);
        this.showToast(`Drift Combo x${this.comboMultiplier.toFixed(1)} Banked! +${payout}`, 'gold');

        // Celebratory golden sparkle burst around truck
        for (let i = 0; i < 14; i++) {
          const ang = (i / 14) * Math.PI * 2;
          this.spawnParticle(
            this.truckX,
            1.4,
            this.truckZ,
            Math.cos(ang) * 3.8,
            3.2 + Math.random() * 1.8,
            Math.sin(ang) * 3.8,
            0.6,
            0.7,
            'gold'
          );
        }

        this.comboCount = 0;
        this.comboMultiplier = 1;
        this.comboBankValue = 0;
        this.comboTimer = 0;
        this.driftAccumulator = 0;
      }
    }
  }

  private checkDrivewayObjectives(): void {
    const posAttr = this.snowGeometry.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < this.layout.driveways.length; i++) {
      const dw = this.layout.driveways[i];
      if (dw.cleared) continue;

      // Sample snow cells inside driveway circle
      const cix = Math.round(((dw.x + HALF_WORLD) / WORLD_SIZE) * GRID_RES);
      const ciz = Math.round(((dw.z + HALF_WORLD) / WORLD_SIZE) * GRID_RES);
      let total = 0;
      let cleared = 0;

      for (let dz = -4; dz <= 4; dz++) {
        const iz = ciz + dz;
        if (iz < 0 || iz >= VERT_STRIDE) continue;
        for (let dx = -4; dx <= 4; dx++) {
          const ix = cix + dx;
          if (ix < 0 || ix >= VERT_STRIDE) continue;
          const idx = iz * VERT_STRIDE + ix;
          const vx = posAttr.getX(idx);
          const vz = posAttr.getZ(idx);
          if (Math.hypot(vx - dw.x, vz - dw.z) <= dw.radius - 0.25) {
            total++;
            if (this.snowDepth[idx] <= 0.05) cleared++;
          }
        }
      }

      if (total > 0 && cleared / total >= 0.72) {
        dw.cleared = true;
        const bonus = 55 + this.upgrades.salt * 15;
        this.addCoins(bonus);
        this.score += 350;
        this.sound.playDrivewayClear();
        this.showToast(`${dw.name} Cleared! +${bonus}`, 'gold');

        const vis = this.drivewayVisuals[i];
        if (vis) {
          vis.ringMesh.visible = false;
          vis.beaconMesh.visible = false;
        }
      }
    }
  }

  private checkClearProgressVictory(): void {
    if (this.shiftVictoryTriggered) return;
    const clearPct = this.getClearPercent();
    if (this.mode === 'shift' && clearPct >= 97) {
      this.triggerShiftVictory();
    } else if (this.mode === 'shift' && clearPct >= TARGET_CLEAR_PERCENT && this.timeRemaining < 1) {
      this.triggerShiftVictory();
    }
  }

  public finishShiftEarly(): void {
    if (this.getClearPercent() >= TARGET_CLEAR_PERCENT && !this.shiftVictoryTriggered) {
      this.triggerShiftVictory();
    }
  }

  private triggerShiftVictory(): void {
    this.shiftVictoryTriggered = true;
    const clearPct = this.getClearPercent();
    const timeBonus = this.mode === 'shift' ? Math.round(this.timeRemaining * 2.2) : 0;
    const spotlessBonus = clearPct >= 95 ? 140 : clearPct >= 90 ? 70 : 0;
    const bonusCoins = timeBonus + spotlessBonus;
    if (bonusCoins > 0) {
      this.addCoins(bonusCoins);
    }

    this.lastShiftSummary = {
      clearPercent: clearPct,
      timeBonus,
      spotlessBonus,
      shiftCoins: this.shiftEarnedCoins,
      maxCombo: this.maxComboThisShift,
    };

    this.sound.playShiftVictory();
    this.phase = 'victory';
    this.sound.updateContinuous({
      active: false,
      speedRatio: 0,
      plowingIntensity: 0,
      driftingIntensity: 0,
      boosting: false,
    });

    this.callbacks.onShiftComplete({
      shift: this.shift,
      clearPercent: clearPct,
      timeBonus,
      spotlessBonus,
      shiftCoins: this.shiftEarnedCoins,
      maxCombo: this.maxComboThisShift,
      score: this.score,
    });
    this.emitHud();
  }

  private addCoins(delta: number): void {
    if (delta <= 0) return;
    this.coins += delta;
    this.shiftEarnedCoins += delta;
    this.callbacks.onCoinsChange(delta, this.coins);
  }

  private updateCamera(dt: number): void {
    // Smooth exponential damping with subtle velocity look-ahead
    const lookAheadX = this.vx * 0.28;
    const lookAheadZ = this.vz * 0.28;
    const targetX = this.truckX + lookAheadX;
    const targetZ = this.truckZ + lookAheadZ;

    const k = 5.5;
    const alpha = 1 - Math.exp(-k * dt);
    this.cameraTarget.x += (targetX - this.cameraTarget.x) * alpha;
    this.cameraTarget.z += (targetZ - this.cameraTarget.z) * alpha;

    // Decaying camera shake
    let sx = 0;
    let sy = 0;
    if (this.shakeIntensity > 0.005) {
      sx = (Math.random() - 0.5) * this.shakeIntensity * 1.4;
      sy = (Math.random() - 0.5) * this.shakeIntensity * 1.4;
      this.shakeIntensity *= Math.exp(-10 * dt);
    } else {
      this.shakeIntensity = 0;
    }

    // Isometric offset (45 deg azimuth, ~35 deg elevation)
    this.camera.position.set(
      this.cameraTarget.x + 42 + sx,
      38 + sy,
      this.cameraTarget.z + 42
    );
    this.camera.lookAt(this.cameraTarget.x + sx * 0.3, 0.5, this.cameraTarget.z);

    // Smooth zoom transitions + subtle widen while turbo boosting
    const baseZoom =
      this.cameraZoom === 'close' ? 21 : this.cameraZoom === 'overview' ? 40 : 29;
    const targetFrustum = baseZoom + (this.isBoosting ? 2.2 : 0);
    if (Math.abs(this.currentFrustum - targetFrustum) > 0.02) {
      this.currentFrustum = THREE.MathUtils.damp(this.currentFrustum, targetFrustum, 5.5, dt);
      this.updateCameraProjection(this.container.clientWidth, this.container.clientHeight);
    }
  }

  private updateAnimatedProps(dt: number): void {
    for (const vis of this.drivewayVisuals) {
      if (!vis.beaconMesh.visible) continue;
      vis.beaconMesh.rotation.y += dt * 1.8;
      vis.beaconMesh.position.y = 1.32 + Math.sin(this.elapsed * 3.0 + vis.zoneIndex) * 0.16;
    }
    // Gentle breathing opacity on the Garage Workshop parking pad
    if (this.garagePadMesh) {
      const mat = this.garagePadMesh.material as THREE.MeshBasicMaterial;
      mat.opacity = 0.72 + Math.sin(this.elapsed * 2.5) * 0.16;
    }
  }

  private updateParticles(dt: number): void {
    let anyActive = false;
    for (let i = 0; i < MAX_PARTICLES; i++) {
      const p = this.particles[i];
      if (!p.active) continue;
      anyActive = true;
      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        _mat4.makeScale(0, 0, 0);
        this.particleMesh.setMatrixAt(i, _mat4);
        continue;
      }

      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      if (p.kind === 'snow' || p.kind === 'gold') {
        p.vy -= 9.5 * dt;
      } else {
        p.vy += 0.6 * dt;
      }

      const ratio = p.life / p.maxLife;
      const sc = p.size * (p.kind === 'smoke' ? 1.4 - ratio * 0.6 : ratio);
      _pos.set(p.x, Math.max(0.05, p.y), p.z);
      _euler.set(p.life * 4, p.life * 3, 0);
      _quat.setFromEuler(_euler);
      _scale.setScalar(Math.max(0.01, sc));
      _mat4.compose(_pos, _quat, _scale);
      this.particleMesh.setMatrixAt(i, _mat4);

      if (p.kind === 'gold') _color.setHex(0xfbbf24);
      else if (p.kind === 'spark') _color.setHex(0xf97316);
      else if (p.kind === 'smoke') _color.setHex(0xdce6f2);
      else _color.setHex(0xf6fbff);
      this.particleMesh.setColorAt(i, _color);
    }

    if (anyActive) {
      this.particleMesh.instanceMatrix.needsUpdate = true;
      if (this.particleMesh.instanceColor) this.particleMesh.instanceColor.needsUpdate = true;
    }
  }

  private updateAmbientSnowfall(dt: number): void {
    const pos = this.snowfallPositions;
    const cx = this.cameraTarget.x;
    const cz = this.cameraTarget.z;
    for (let i = 0; i < SNOWFALL_COUNT; i++) {
      const i3 = i * 3;
      pos[i3] += Math.sin(this.elapsed * 0.9 + i) * 0.6 * dt + 0.55 * dt;
      pos[i3 + 1] -= this.snowfallSpeeds[i] * dt;
      pos[i3 + 2] += 0.45 * dt;
      if (pos[i3 + 1] < 0) {
        pos[i3] = cx + (Math.random() - 0.5) * 84;
        pos[i3 + 1] = 22 + Math.random() * 6;
        pos[i3 + 2] = cz + (Math.random() - 0.5) * 84;
      }
    }
    (this.snowfallPoints.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
  }

  private getClearPercent(): number {
    return Math.min(100, Math.round((this.clearedRoadVertices / this.totalRoadVertices) * 100));
  }

  private renderMinimap(): void {
    const canvas = this.minimapCanvas;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const size = canvas.width;
    ctx.fillStyle = '#182436';
    ctx.fillRect(0, 0, size, size);

    const step = 2;
    const pxScale = size / GRID_RES;

    for (let iz = 0; iz < GRID_RES; iz += step) {
      for (let ix = 0; ix < GRID_RES; ix += step) {
        const idx = iz * VERT_STRIDE + ix;
        if (this.isRoadVertex[idx] !== 1) continue;
        const cleared = this.isClearedRoadVertex[idx] === 1;
        ctx.fillStyle = cleared ? '#3b4d66' : '#dcebff';
        ctx.fillRect(ix * pxScale, iz * pxScale, pxScale * step + 0.6, pxScale * step + 0.6);
      }
    }

    const toMap = (w: number) => ((w + HALF_WORLD) / WORLD_SIZE) * size;

    // Garage pad marker (warm gold square)
    const gx = toMap(this.layout.garageZone.x);
    const gz = toMap(this.layout.garageZone.z);
    ctx.fillStyle = '#f59e0b';
    ctx.fillRect(gx - 4, gz - 4, 8, 8);

    // Uncleared driveways (bright amber dots)
    for (const dw of this.layout.driveways) {
      if (dw.cleared) continue;
      ctx.fillStyle = '#fde047';
      ctx.beginPath();
      ctx.arc(toMap(dw.x), toMap(dw.z), 3, 0, Math.PI * 2);
      ctx.fill();
    }

    // Player snowplow arrow
    const px = toMap(this.truckX);
    const pz = toMap(this.truckZ);
    ctx.save();
    ctx.translate(px, pz);
    ctx.rotate(-this.truckHeading + Math.PI);
    ctx.fillStyle = '#ef4444';
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(0, -6);
    ctx.lineTo(4.5, 4.5);
    ctx.lineTo(-4.5, 4.5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  private emitHud(): void {
    const gz = this.layout.garageZone;
    const nearGarage = Math.hypot(this.truckX - gz.x, this.truckZ - gz.z) <= gz.radius + 1.4;
    const graceWindow = 2.0 + this.upgrades.drift * 0.3;
    const drivewaysCleared = this.layout.driveways.filter((d) => d.cleared).length;
    const speedKmh = Math.round(Math.hypot(this.vx, this.vz) * 3.6);

    this.callbacks.onHudUpdate({
      phase: this.phase,
      mode: this.mode,
      shift: this.shift,
      shiftName: SHIFT_NAMES[(this.shift - 1) % SHIFT_NAMES.length],
      coins: this.coins,
      shiftEarnedCoins: this.shiftEarnedCoins,
      score: this.score,
      clearPercent: this.getClearPercent(),
      targetPercent: TARGET_CLEAR_PERCENT,
      timeRemaining: this.timeRemaining,
      speedKmh,
      boostCharge: this.boostCharge,
      isBoosting: this.isBoosting,
      isDrifting: this.isDrifting,
      comboCount: this.comboCount,
      comboMultiplier: this.comboMultiplier,
      comboBankValue: Math.round(this.comboBankValue * this.comboMultiplier),
      comboTimerRatio: this.comboCount > 0 ? Math.max(0, Math.min(1, this.comboTimer / graceWindow)) : 0,
      nearGarage,
      cameraZoom: this.cameraZoom,
      toastText: this.toastText,
      toastTone: this.toastTone,
      drivewaysCleared,
      drivewaysTotal: this.layout.driveways.length,
      lastShiftSummary: this.lastShiftSummary,
    });
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('blur', this.handleBlur);
    this.renderer.domElement.removeEventListener('webglcontextlost', this.handleContextLost);

    this.sound.dispose();
    this.textures.dispose();
    this.envRenderTarget?.dispose();

    this.scene.traverse((obj) => {
      if (obj instanceof THREE.Mesh || obj instanceof THREE.InstancedMesh || obj instanceof THREE.Points) {
        obj.geometry?.dispose();
        if (Array.isArray(obj.material)) {
          obj.material.forEach((m) => m.dispose());
        } else {
          obj.material?.dispose();
        }
      }
    });

    this.renderer.dispose();
    if (this.renderer.domElement.parentElement === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}

// Keep unused export reference clean if needed elsewhere
export { isPointOnPlaza };
