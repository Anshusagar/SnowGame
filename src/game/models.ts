import * as THREE from 'three';
import { BuildingPlacement } from './townLayout';
import { ProceduralTextureSet } from './textures';
import { TRUCK_PAINTS, TruckPaintId } from './types';

export interface SnowplowTruckRig {
  root: THREE.Group;
  bodyTiltGroup: THREE.Group;
  plowGroup: THREE.Group;
  plowBladeMesh: THREE.Mesh;
  plowMarkerLeft: THREE.Mesh;
  plowMarkerRight: THREE.Mesh;
  beaconGroup: THREE.Group;
  frontWheelLeftPivot: THREE.Group;
  frontWheelRightPivot: THREE.Group;
  wheelMeshes: THREE.Object3D[];
  tailLightMat: THREE.MeshStandardMaterial;
  cabBodyMat: THREE.MeshStandardMaterial;
  plowPaintMat: THREE.MeshStandardMaterial;
  saltGlowMat: THREE.MeshStandardMaterial;
  setBladeLevel: (level: number) => void;
  setPaint: (paintId: TruckPaintId) => void;
  setSaltLevel: (level: number) => void;
}

export interface SnowmanRig {
  root: THREE.Group;
  topGroup: THREE.Group;
  hatMesh: THREE.Mesh;
  baseX: number;
  baseZ: number;
  knocked: boolean;
  knockTimer: number;
  velX: number;
  velZ: number;
}

function createExtrudedPlowBladeGeometry(): THREE.ExtrudeGeometry {
  // Concave J-curve side profile of a heavy hydraulic snowplow blade
  const shape = new THREE.Shape();
  shape.moveTo(0, 0);
  shape.lineTo(0.14, 0);
  shape.quadraticCurveTo(0.32, 0.34, 0.14, 0.78);
  shape.lineTo(0.02, 0.82);
  shape.quadraticCurveTo(0.16, 0.36, -0.02, 0.06);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 2.6,
    bevelEnabled: true,
    bevelThickness: 0.04,
    bevelSize: 0.03,
    bevelSegments: 2,
    curveSegments: 10,
  });
  // Center along Z, then rotate so blade spans X axis and scoops forward (+Z)
  geo.translate(0, 0, -1.3);
  geo.rotateY(Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

function createCabExtrudeGeometry(): THREE.ExtrudeGeometry {
  // Side profile of cozy vintage alpine snowplow cab
  const shape = new THREE.Shape();
  shape.moveTo(-0.75, 0);
  shape.lineTo(0.85, 0);
  shape.lineTo(0.85, 0.56);
  shape.lineTo(0.35, 0.62); // hood line
  shape.lineTo(0.12, 1.18); // windshield rake
  shape.lineTo(-0.68, 1.18); // roof
  shape.lineTo(-0.75, 0.56);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 1.56,
    bevelEnabled: true,
    bevelThickness: 0.06,
    bevelSize: 0.05,
    bevelSegments: 2,
  });
  geo.translate(0, 0, -0.78);
  geo.rotateY(-Math.PI / 2); // +X profile becomes +Z forward
  geo.computeVertexNormals();
  return geo;
}

export function createSnowplowTruck(textures: ProceduralTextureSet): SnowplowTruckRig {
  const root = new THREE.Group();
  const bodyTiltGroup = new THREE.Group();
  root.add(bodyTiltGroup);

  // Soft radial contact shadow flush on the ground
  const shadowPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(3.6, 5.1),
    new THREE.MeshBasicMaterial({
      map: textures.contactShadow,
      transparent: true,
      depthWrite: false,
      opacity: 0.55,
    })
  );
  shadowPlane.rotation.x = -Math.PI / 2;
  shadowPlane.position.y = 0.04;
  root.add(shadowPlane);

  // Materials with deliberate roughness/metalness contrast
  const chassisMat = new THREE.MeshStandardMaterial({
    color: 0x262d38,
    roughness: 0.65,
    metalness: 0.55,
  });
  const cabBodyMat = new THREE.MeshStandardMaterial({
    color: 0xc8372d,
    roughness: 0.28,
    metalness: 0.32,
  });
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x1e334a,
    roughness: 0.08,
    metalness: 0.88,
  });
  const chromeMat = new THREE.MeshStandardMaterial({
    color: 0xdde5ef,
    roughness: 0.14,
    metalness: 0.94,
  });
  const timberBedMat = new THREE.MeshStandardMaterial({
    map: textures.timberAlbedo,
    color: 0xc48f5a,
    roughness: 0.86,
    metalness: 0.04,
  });
  const rubberMat = new THREE.MeshStandardMaterial({
    color: 0x1d2026,
    roughness: 0.92,
    metalness: 0.05,
  });
  const plowPaintMat = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    roughness: 0.34,
    metalness: 0.42,
  });
  const headlightMat = new THREE.MeshStandardMaterial({
    color: 0xfff8dc,
    emissive: 0xffd27d,
    emissiveIntensity: 2.2,
    roughness: 0.15,
  });
  const tailLightMat = new THREE.MeshStandardMaterial({
    color: 0xef4444,
    emissive: 0xdc2626,
    emissiveIntensity: 0.9,
    roughness: 0.25,
  });
  const beaconMat = new THREE.MeshStandardMaterial({
    color: 0xfbbf24,
    emissive: 0xf59e0b,
    emissiveIntensity: 2.4,
    roughness: 0.15,
  });
  const saltGlowMat = new THREE.MeshStandardMaterial({
    color: 0xe0f2fe,
    emissive: 0x38bdf8,
    emissiveIntensity: 0.15,
    roughness: 0.72,
    metalness: 0.05,
  });

  // 1. Heavy steel chassis frame
  const chassis = new THREE.Mesh(new THREE.BoxGeometry(1.52, 0.34, 3.6), chassisMat);
  chassis.position.set(0, 0.56, -0.1);
  chassis.castShadow = true;
  chassis.receiveShadow = true;
  bodyTiltGroup.add(chassis);

  // 2. Sculpted extruded cab body
  const cab = new THREE.Mesh(createCabExtrudeGeometry(), cabBodyMat);
  cab.position.set(0, 0.72, 0.65);
  cab.castShadow = true;
  cab.receiveShadow = true;
  bodyTiltGroup.add(cab);

  // 3. Recessed windshield & side window trim
  const windshield = new THREE.Mesh(new THREE.BoxGeometry(1.44, 0.48, 0.16), glassMat);
  windshield.position.set(0, 1.54, 0.92);
  windshield.rotation.x = -0.36;
  bodyTiltGroup.add(windshield);

  const sideWindows = new THREE.Mesh(new THREE.BoxGeometry(1.69, 0.42, 0.72), glassMat);
  sideWindows.position.set(0, 1.52, 0.34);
  bodyTiltGroup.add(sideWindows);

  // 4. Chrome front radiator grille & bumper
  const grille = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.42, 0.12), chromeMat);
  grille.position.set(0, 0.98, 1.54);
  bodyTiltGroup.add(grille);

  const frontBumper = new THREE.Mesh(new THREE.BoxGeometry(1.74, 0.22, 0.24), chassisMat);
  frontBumper.position.set(0, 0.54, 1.66);
  frontBumper.castShadow = true;
  bodyTiltGroup.add(frontBumper);

  // 5. Timber-slatted cargo bed + heated salt hopper
  const bedBase = new THREE.Mesh(new THREE.BoxGeometry(1.72, 0.56, 1.85), timberBedMat);
  bedBase.position.set(0, 0.98, -1.04);
  bedBase.castShadow = true;
  bedBase.receiveShadow = true;
  bodyTiltGroup.add(bedBase);

  const saltPile = new THREE.Mesh(new THREE.ConeGeometry(0.76, 0.46, 8), saltGlowMat);
  saltPile.position.set(0, 1.44, -1.04);
  saltPile.scale.set(1.0, 0.75, 1.25);
  bodyTiltGroup.add(saltPile);

  // Rear salt spreader chute
  const spreader = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.32, 0.34, 8), chassisMat);
  spreader.position.set(0, 0.56, -2.02);
  bodyTiltGroup.add(spreader);

  // 6. Dual chrome exhaust stacks behind cab
  const stackGeo = new THREE.CylinderGeometry(0.065, 0.075, 1.38, 10);
  const stackL = new THREE.Mesh(stackGeo, chromeMat);
  stackL.position.set(-0.88, 1.48, -0.06);
  stackL.castShadow = true;
  const stackR = new THREE.Mesh(stackGeo, chromeMat);
  stackR.position.set(0.88, 1.48, -0.06);
  stackR.castShadow = true;
  bodyTiltGroup.add(stackL, stackR);

  // 7. Warm headlights & red taillights
  const lampGeo = new THREE.CylinderGeometry(0.13, 0.13, 0.1, 12);
  lampGeo.rotateX(Math.PI / 2);
  const hlL = new THREE.Mesh(lampGeo, headlightMat);
  hlL.position.set(-0.62, 1.0, 1.56);
  const hlR = new THREE.Mesh(lampGeo, headlightMat);
  hlR.position.set(0.62, 1.0, 1.56);
  bodyTiltGroup.add(hlL, hlR);

  const tailGeo = new THREE.BoxGeometry(0.32, 0.14, 0.1);
  const tlL = new THREE.Mesh(tailGeo, tailLightMat);
  tlL.position.set(-0.62, 0.76, -1.97);
  const tlR = new THREE.Mesh(tailGeo, tailLightMat);
  tlR.position.set(0.62, 0.76, -1.97);
  bodyTiltGroup.add(tlL, tlR);

  // 8. Rotating amber roof beacon
  const beaconGroup = new THREE.Group();
  beaconGroup.position.set(0, 1.98, 0.4);
  const beaconBase = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.2, 0.1, 10), chassisMat);
  const beaconDome = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.14, 0.2, 10), beaconMat);
  beaconDome.position.y = 0.14;
  beaconGroup.add(beaconBase, beaconDome);
  bodyTiltGroup.add(beaconGroup);

  // 9. Curved Hydraulic Steel Plow Blade Assembly
  const plowGroup = new THREE.Group();
  plowGroup.position.set(0, 0.16, 2.15);

  const armGeo = new THREE.BoxGeometry(0.14, 0.14, 0.85);
  const armL = new THREE.Mesh(armGeo, chassisMat);
  armL.position.set(-0.56, 0.28, -0.34);
  const armR = new THREE.Mesh(armGeo, chassisMat);
  armR.position.set(0.56, 0.28, -0.34);
  plowGroup.add(armL, armR);

  const plowBladeMesh = new THREE.Mesh(createExtrudedPlowBladeGeometry(), plowPaintMat);
  plowBladeMesh.castShadow = true;
  plowBladeMesh.receiveShadow = true;
  plowGroup.add(plowBladeMesh);

  // Safety orange guide wands on left & right tips of the plow blade
  const markerGeo = new THREE.CylinderGeometry(0.032, 0.032, 0.52, 8);
  const markerMat = new THREE.MeshStandardMaterial({
    color: 0xff5a1f,
    emissive: 0xff4500,
    emissiveIntensity: 0.4,
    roughness: 0.4,
  });
  const plowMarkerLeft = new THREE.Mesh(markerGeo, markerMat);
  plowMarkerLeft.position.set(-1.32, 0.96, 0.06);
  const plowMarkerRight = new THREE.Mesh(markerGeo, markerMat);
  plowMarkerRight.position.set(1.32, 0.96, 0.06);
  plowGroup.add(plowMarkerLeft, plowMarkerRight);

  bodyTiltGroup.add(plowGroup);

  // 10. Four chunky treaded wheels + steel rims
  const wheelMeshes: THREE.Object3D[] = [];
  const createWheel = (): THREE.Group => {
    const wg = new THREE.Group();
    const tire = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, 0.36, 16), rubberMat);
    tire.rotation.z = Math.PI / 2;
    tire.castShadow = true;
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.39, 10), chromeMat);
    hub.rotation.z = Math.PI / 2;
    // Lug bar so wheel rotation is visibly readable
    const lug = new THREE.Mesh(new THREE.BoxGeometry(0.41, 0.08, 0.34), chassisMat);
    wg.add(tire, hub, lug);
    wheelMeshes.push(wg);
    return wg;
  };

  const frontWheelLeftPivot = new THREE.Group();
  frontWheelLeftPivot.position.set(-0.92, 0.45, 1.05);
  frontWheelLeftPivot.add(createWheel());

  const frontWheelRightPivot = new THREE.Group();
  frontWheelRightPivot.position.set(0.92, 0.45, 1.05);
  frontWheelRightPivot.add(createWheel());

  const rearWheelLeft = createWheel();
  rearWheelLeft.position.set(-0.92, 0.45, -1.12);

  const rearWheelRight = createWheel();
  rearWheelRight.position.set(0.92, 0.45, -1.12);

  root.add(frontWheelLeftPivot, frontWheelRightPivot, rearWheelLeft, rearWheelRight);

  const setBladeLevel = (level: number) => {
    const scaleX = 1.0 + level * 0.19;
    plowBladeMesh.scale.set(scaleX, 1 + level * 0.04, 1);
    const tipX = 1.32 * scaleX;
    plowMarkerLeft.position.x = -tipX;
    plowMarkerRight.position.x = tipX;
  };

  const setPaint = (paintId: TruckPaintId) => {
    const opt = TRUCK_PAINTS.find((p) => p.id === paintId) ?? TRUCK_PAINTS[0];
    cabBodyMat.color.set(opt.bodyHex);
    plowPaintMat.color.set(opt.accentHex);
  };

  const setSaltLevel = (level: number) => {
    saltGlowMat.emissiveIntensity = 0.12 + level * 0.18;
  };

  return {
    root,
    bodyTiltGroup,
    plowGroup,
    plowBladeMesh,
    plowMarkerLeft,
    plowMarkerRight,
    beaconGroup,
    frontWheelLeftPivot,
    frontWheelRightPivot,
    wheelMeshes,
    tailLightMat,
    cabBodyMat,
    plowPaintMat,
    saltGlowMat,
    setBladeLevel,
    setPaint,
    setSaltLevel,
  };
}

export function createBuildingMesh(
  spec: BuildingPlacement,
  textures: ProceduralTextureSet
): THREE.Group {
  const group = new THREE.Group();
  group.position.set(spec.x, 0, spec.z);
  group.rotation.y = spec.rotationY;

  const w = spec.width;
  const d = spec.depth;
  const wallH = spec.kind === 'lodge' ? 3.5 : spec.kind === 'garage' ? 3.2 : 2.9;

  const stoneMat = new THREE.MeshStandardMaterial({
    map: textures.stoneAlbedo,
    color: 0xb7bec7,
    roughness: 0.9,
    metalness: 0.04,
  });
  const wallMat = new THREE.MeshStandardMaterial({
    map: textures.timberAlbedo,
    color: spec.wallColor,
    roughness: 0.84,
    metalness: 0.05,
  });
  const roofMat = new THREE.MeshStandardMaterial({
    color: spec.roofColor,
    roughness: 0.72,
    metalness: 0.08,
  });
  const snowRoofMat = new THREE.MeshStandardMaterial({
    map: textures.snowAlbedo,
    color: 0xf4f8ff,
    roughness: 0.88,
    metalness: 0.02,
  });
  const trimMat = new THREE.MeshStandardMaterial({
    color: 0x3b2619,
    roughness: 0.85,
  });
  const windowGlowMat = new THREE.MeshStandardMaterial({
    color: 0xffe4a3,
    emissive: 0xffb347,
    emissiveIntensity: 1.55,
    roughness: 0.18,
  });

  // Ground contact shadow
  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(w + 2.4, d + 2.4),
    new THREE.MeshBasicMaterial({
      map: textures.contactShadow,
      transparent: true,
      depthWrite: false,
      opacity: 0.42,
    })
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.03;
  group.add(shadow);

  // 1. Stone Foundation
  const foundation = new THREE.Mesh(new THREE.BoxGeometry(w + 0.25, 0.65, d + 0.25), stoneMat);
  foundation.position.y = 0.325;
  foundation.castShadow = true;
  foundation.receiveShadow = true;
  group.add(foundation);

  // 2. Main Timber Walls
  const walls = new THREE.Mesh(new THREE.BoxGeometry(w, wallH, d), wallMat);
  walls.position.y = 0.65 + wallH * 0.5;
  walls.castShadow = true;
  walls.receiveShadow = true;
  group.add(walls);

  // 3. Corner Timber Posts
  const postGeo = new THREE.BoxGeometry(0.26, wallH + 0.1, 0.26);
  const corners: [number, number][] = [
    [-w / 2, -d / 2],
    [w / 2, -d / 2],
    [-w / 2, d / 2],
    [w / 2, d / 2],
  ];
  for (const [cx, cz] of corners) {
    const post = new THREE.Mesh(postGeo, trimMat);
    post.position.set(cx, 0.65 + wallH * 0.5, cz);
    group.add(post);
  }

  // 4. Extruded Pitched Gable Roof + Snow Cap
  const roofH = spec.kind === 'lodge' ? 2.5 : 2.15;
  const overhangX = 0.6;
  const overhangZ = 0.55;
  const roofShape = new THREE.Shape();
  roofShape.moveTo(-(w / 2 + overhangX), 0);
  roofShape.lineTo(0, roofH);
  roofShape.lineTo(w / 2 + overhangX, 0);
  roofShape.lineTo(w / 2 + overhangX - 0.25, -0.18);
  roofShape.lineTo(0, roofH - 0.34);
  roofShape.lineTo(-(w / 2 + overhangX - 0.25), -0.18);
  roofShape.closePath();

  const roofGeo = new THREE.ExtrudeGeometry(roofShape, {
    depth: d + overhangZ * 2,
    bevelEnabled: true,
    bevelThickness: 0.06,
    bevelSize: 0.04,
    bevelSegments: 2,
  });
  roofGeo.translate(0, 0, -(d / 2 + overhangZ));
  const roof = new THREE.Mesh(roofGeo, roofMat);
  roof.position.y = 0.65 + wallH - 0.06;
  roof.castShadow = true;
  roof.receiveShadow = true;
  group.add(roof);

  // Gable triangle wall fill
  const gableShape = new THREE.Shape();
  gableShape.moveTo(-w / 2, 0);
  gableShape.lineTo(0, roofH - 0.25);
  gableShape.lineTo(w / 2, 0);
  gableShape.closePath();
  const gableGeo = new THREE.ExtrudeGeometry(gableShape, { depth: d - 0.06, bevelEnabled: false });
  gableGeo.translate(0, 0, -(d - 0.06) / 2);
  const gable = new THREE.Mesh(gableGeo, wallMat);
  gable.position.y = 0.65 + wallH;
  gable.castShadow = true;
  group.add(gable);

  // Thick fluffy snow cap atop the pitched roof
  const snowShape = new THREE.Shape();
  snowShape.moveTo(-(w / 2 + overhangX + 0.05), 0.04);
  snowShape.lineTo(0, roofH + 0.26);
  snowShape.lineTo(w / 2 + overhangX + 0.05, 0.04);
  snowShape.lineTo(w / 2 + overhangX - 0.06, -0.05);
  snowShape.lineTo(0, roofH - 0.02);
  snowShape.lineTo(-(w / 2 + overhangX - 0.06), -0.05);
  snowShape.closePath();
  const snowRoofGeo = new THREE.ExtrudeGeometry(snowShape, {
    depth: d + overhangZ * 2 + 0.08,
    bevelEnabled: true,
    bevelThickness: 0.08,
    bevelSize: 0.06,
    bevelSegments: 2,
  });
  snowRoofGeo.translate(0, 0, -(d / 2 + overhangZ + 0.04));
  const snowCap = new THREE.Mesh(snowRoofGeo, snowRoofMat);
  snowCap.position.y = 0.65 + wallH + 0.02;
  snowCap.receiveShadow = true;
  group.add(snowCap);

  // 5. Stone Chimney with snow lip
  const chimney = new THREE.Mesh(new THREE.BoxGeometry(0.82, 2.3, 0.82), stoneMat);
  chimney.position.set(w * 0.26, 0.65 + wallH + roofH * 0.58, -d * 0.18);
  chimney.castShadow = true;
  group.add(chimney);

  const chimneyRim = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.16, 0.96), snowRoofMat);
  chimneyRim.position.set(w * 0.26, 0.65 + wallH + roofH * 0.58 + 1.15, -d * 0.18);
  group.add(chimneyRim);

  // 6. Front facade details (Workshop Bay vs Cozy Chalet Door & Glowing Windows)
  const frontZ = d / 2 + 0.06;
  if (spec.kind === 'garage') {
    // Wide glowing timber workshop bay door
    const bayFrame = new THREE.Mesh(new THREE.BoxGeometry(3.4, 2.4, 0.22), trimMat);
    bayFrame.position.set(0, 1.55, frontZ);
    group.add(bayFrame);

    const bayGlow = new THREE.Mesh(
      new THREE.BoxGeometry(2.96, 2.1, 0.12),
      new THREE.MeshStandardMaterial({
        color: 0xffd27d,
        emissive: 0xf59e0b,
        emissiveIntensity: 1.7,
        roughness: 0.25,
      })
    );
    bayGlow.position.set(0, 1.52, frontZ + 0.07);
    group.add(bayGlow);

    // Warm workshop sign board above bay
    const signBoard = new THREE.Mesh(
      new THREE.BoxGeometry(3.6, 0.56, 0.18),
      new THREE.MeshStandardMaterial({
        color: 0x1e293b,
        roughness: 0.6,
      })
    );
    signBoard.position.set(0, 3.12, frontZ + 0.14);
    group.add(signBoard);

    const signStripe = new THREE.Mesh(
      new THREE.BoxGeometry(3.2, 0.16, 0.08),
      new THREE.MeshStandardMaterial({
        color: 0xfbbf24,
        emissive: 0xf59e0b,
        emissiveIntensity: 1.8,
      })
    );
    signStripe.position.set(0, 3.12, frontZ + 0.22);
    group.add(signStripe);
  } else {
    // Cozy front door + awning porch
    const door = new THREE.Mesh(new THREE.BoxGeometry(1.05, 1.85, 0.14), trimMat);
    door.position.set(0, 1.48, frontZ);
    group.add(door);

    const awning = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.16, 0.95), roofMat);
    awning.position.set(0, 2.52, frontZ + 0.36);
    awning.rotation.x = 0.22;
    group.add(awning);

    // Warm glowing front windows
    const winGeo = new THREE.BoxGeometry(0.95, 0.95, 0.12);
    const frameGeo = new THREE.BoxGeometry(1.12, 1.12, 0.1);
    const winOffsets = [-w * 0.3, w * 0.3];
    for (const wx of winOffsets) {
      const f = new THREE.Mesh(frameGeo, trimMat);
      f.position.set(wx, 1.92, frontZ);
      const g = new THREE.Mesh(winGeo, windowGlowMat);
      g.position.set(wx, 1.92, frontZ + 0.04);
      group.add(f, g);
    }

    // Attic gable glowing round/square window
    const atticWin = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.85, 0.12), windowGlowMat);
    atticWin.position.set(0, 0.65 + wallH + roofH * 0.36, frontZ + 0.02);
    group.add(atticWin);
  }

  // Side windows so buildings glow warmly from every isometric angle
  const sideWinGeo = new THREE.BoxGeometry(0.12, 0.95, 1.15);
  for (const side of [-1, 1]) {
    const sw = new THREE.Mesh(sideWinGeo, windowGlowMat);
    sw.position.set(side * (w / 2 + 0.04), 1.95, 0);
    group.add(sw);
  }

  return group;
}

export function createTownGazebo(textures: ProceduralTextureSet): THREE.Group {
  const group = new THREE.Group();

  const stoneMat = new THREE.MeshStandardMaterial({
    map: textures.stoneAlbedo,
    color: 0xc2c8d2,
    roughness: 0.88,
  });
  const woodMat = new THREE.MeshStandardMaterial({
    map: textures.timberAlbedo,
    color: 0x6f4328,
    roughness: 0.82,
  });
  const roofMat = new THREE.MeshStandardMaterial({
    color: 0x26443a,
    roughness: 0.68,
    metalness: 0.1,
  });
  const snowMat = new THREE.MeshStandardMaterial({
    map: textures.snowAlbedo,
    color: 0xf4f8ff,
    roughness: 0.86,
  });
  const lanternMat = new THREE.MeshStandardMaterial({
    color: 0xfff3c4,
    emissive: 0xffb74d,
    emissiveIntensity: 2.3,
    roughness: 0.15,
  });

  // Octagonal stone base plinth
  const plinth = new THREE.Mesh(new THREE.CylinderGeometry(2.65, 2.9, 0.65, 8), stoneMat);
  plinth.position.y = 0.325;
  plinth.castShadow = true;
  plinth.receiveShadow = true;
  group.add(plinth);

  const deck = new THREE.Mesh(new THREE.CylinderGeometry(2.45, 2.55, 0.18, 8), woodMat);
  deck.position.y = 0.72;
  group.add(deck);

  // 8 timber pillars
  const pillarGeo = new THREE.CylinderGeometry(0.11, 0.13, 2.6, 8);
  for (let i = 0; i < 8; i++) {
    const ang = (i / 8) * Math.PI * 2 + Math.PI / 8;
    const p = new THREE.Mesh(pillarGeo, woodMat);
    p.position.set(Math.cos(ang) * 2.05, 2.05, Math.sin(ang) * 2.05);
    p.castShadow = true;
    group.add(p);
  }

  // Festive hanging lantern in center
  const lantern = new THREE.Mesh(new THREE.OctahedronGeometry(0.42, 0), lanternMat);
  lantern.position.y = 2.65;
  group.add(lantern);

  // Octagonal alpine roof + snow cone + spire
  const roof = new THREE.Mesh(new THREE.ConeGeometry(3.25, 2.0, 8), roofMat);
  roof.position.y = 4.25;
  roof.castShadow = true;
  group.add(roof);

  const snowCap = new THREE.Mesh(new THREE.ConeGeometry(3.15, 1.85, 8), snowMat);
  snowCap.position.y = 4.46;
  group.add(snowCap);

  const spire = new THREE.Mesh(
    new THREE.CylinderGeometry(0.05, 0.12, 0.9, 8),
    new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.3, metalness: 0.75 })
  );
  spire.position.y = 5.65;
  group.add(spire);

  return group;
}

export function createStreetlamp(x: number, z: number, rotY: number): THREE.Group {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  g.rotation.y = rotY;

  const ironMat = new THREE.MeshStandardMaterial({
    color: 0x252e3a,
    roughness: 0.48,
    metalness: 0.72,
  });
  const glowMat = new THREE.MeshStandardMaterial({
    color: 0xfff3c4,
    emissive: 0xffba52,
    emissiveIntensity: 2.5,
    roughness: 0.15,
  });

  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.24, 0.45, 8), ironMat);
  base.position.y = 0.225;
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.09, 3.6, 8), ironMat);
  pole.position.y = 2.1;
  pole.castShadow = true;
  const arm = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 0.65), ironMat);
  arm.position.set(0, 3.85, 0.28);
  const lantern = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.12, 0.38, 6), glowMat);
  lantern.position.set(0, 3.62, 0.55);
  const cap = new THREE.Mesh(new THREE.ConeGeometry(0.26, 0.22, 6), ironMat);
  cap.position.set(0, 3.9, 0.55);

  g.add(base, pole, arm, lantern, cap);
  return g;
}

export function createSnowman(x: number, z: number, rotY: number): SnowmanRig {
  const root = new THREE.Group();
  root.position.set(x, 0, z);
  root.rotation.y = rotY;

  const snowMat = new THREE.MeshStandardMaterial({
    color: 0xf4f8ff,
    roughness: 0.85,
    metalness: 0.02,
  });
  const scarfMat = new THREE.MeshStandardMaterial({
    color: 0xdc2626,
    roughness: 0.88,
  });
  const hatMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    roughness: 0.65,
  });
  const carrotMat = new THREE.MeshStandardMaterial({
    color: 0xf97316,
    roughness: 0.6,
  });

  // Bottom sphere
  const bottom = new THREE.Mesh(new THREE.SphereGeometry(0.56, 12, 10), snowMat);
  bottom.position.y = 0.48;
  bottom.castShadow = true;
  root.add(bottom);

  const topGroup = new THREE.Group();
  root.add(topGroup);

  const mid = new THREE.Mesh(new THREE.SphereGeometry(0.4, 12, 10), snowMat);
  mid.position.y = 1.15;
  mid.castShadow = true;
  const scarf = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.075, 8, 14), scarfMat);
  scarf.rotation.x = Math.PI / 2;
  scarf.position.y = 1.44;
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.28, 12, 10), snowMat);
  head.position.y = 1.68;
  head.castShadow = true;
  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.28, 8), carrotMat);
  nose.rotation.x = Math.PI / 2;
  nose.position.set(0, 1.68, 0.34);

  const hatMesh = new THREE.Group() as unknown as THREE.Mesh;
  const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.05, 12), hatMat);
  const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.22, 0.32, 12), hatMat);
  crown.position.y = 0.17;
  hatMesh.add(brim, crown);
  hatMesh.position.y = 1.92;

  topGroup.add(mid, scarf, head, nose, hatMesh);

  return {
    root,
    topGroup,
    hatMesh,
    baseX: x,
    baseZ: z,
    knocked: false,
    knockTimer: 0,
    velX: 0,
    velZ: 0,
  };
}
