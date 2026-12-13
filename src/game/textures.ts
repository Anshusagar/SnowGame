import * as THREE from 'three';

export interface ProceduralTextureSet {
  snowAlbedo: THREE.CanvasTexture;
  snowBump: THREE.CanvasTexture;
  roadAlbedo: THREE.CanvasTexture;
  roadRoughness: THREE.CanvasTexture;
  cobbleAlbedo: THREE.CanvasTexture;
  timberAlbedo: THREE.CanvasTexture;
  stoneAlbedo: THREE.CanvasTexture;
  contactShadow: THREE.CanvasTexture;
  garagePad: THREE.CanvasTexture;
  dispose: () => void;
}

function makeCanvas(size: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

function configureTexture(
  canvas: HTMLCanvasElement,
  anisotropy: number,
  isColor: boolean,
  repeatX = 1,
  repeatY = 1
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = anisotropy;
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export function createProceduralTextures(renderer: THREE.WebGLRenderer): ProceduralTextureSet {
  const maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());

  // 1. Crisp Snow Albedo with subtle cool shadow grain & crystalline glints
  const [snowCanvas, sCtx] = makeCanvas(512);
  sCtx.fillStyle = '#F2F7FF';
  sCtx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 4200; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const r = 1 + Math.random() * 3.5;
    sCtx.fillStyle = Math.random() > 0.45 ? 'rgba(210, 228, 250, 0.28)' : 'rgba(255, 255, 255, 0.72)';
    sCtx.beginPath();
    sCtx.arc(x, y, r, 0, Math.PI * 2);
    sCtx.fill();
  }
  // Subtle wind-swept snow ripples
  sCtx.strokeStyle = 'rgba(205, 222, 245, 0.22)';
  sCtx.lineWidth = 4;
  for (let y = 16; y < 512; y += 32) {
    sCtx.beginPath();
    for (let x = 0; x <= 512; x += 32) {
      const wy = y + Math.sin(x * 0.04 + y * 0.1) * 5;
      if (x === 0) sCtx.moveTo(x, wy);
      else sCtx.lineTo(x, wy);
    }
    sCtx.stroke();
  }
  const snowAlbedo = configureTexture(snowCanvas, maxAniso, true, 12, 12);

  // 2. Snow Bump Map (linear)
  const [bumpCanvas, bCtx] = makeCanvas(256);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 2400; i++) {
    const x = Math.random() * 256;
    const y = Math.random() * 256;
    const v = Math.floor(105 + Math.random() * 50);
    bCtx.fillStyle = `rgb(${v},${v},${v})`;
    bCtx.fillRect(x, y, 2 + Math.random() * 4, 2 + Math.random() * 4);
  }
  const snowBump = configureTexture(bumpCanvas, maxAniso, false, 14, 14);

  // 3. Cleared Winter Asphalt Road Texture
  const [roadCanvas, rCtx] = makeCanvas(512);
  rCtx.fillStyle = '#333C4B';
  rCtx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 6000; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const shade = 40 + Math.floor(Math.random() * 34);
    rCtx.fillStyle = `rgba(${shade}, ${shade + 6}, ${shade + 16}, 0.45)`;
    rCtx.fillRect(x, y, 2, 2);
  }
  // Subtle frost flecks along cleared winter pavement
  for (let i = 0; i < 500; i++) {
    rCtx.fillStyle = 'rgba(215, 232, 255, 0.14)';
    rCtx.fillRect(Math.random() * 512, Math.random() * 512, 3, 2);
  }
  const roadAlbedo = configureTexture(roadCanvas, maxAniso, true, 18, 18);

  // 4. Road Roughness Map (wet glistening winter patches)
  const [rrCanvas, rrCtx] = makeCanvas(256);
  rrCtx.fillStyle = '#B8B8B8';
  rrCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 80; i++) {
    const x = Math.random() * 256;
    const y = Math.random() * 256;
    const rad = 10 + Math.random() * 28;
    const grad = rrCtx.createRadialGradient(x, y, 2, x, y, rad);
    grad.addColorStop(0, 'rgba(95, 95, 95, 0.55)');
    grad.addColorStop(1, 'rgba(184, 184, 184, 0)');
    rrCtx.fillStyle = grad;
    rrCtx.beginPath();
    rrCtx.arc(x, y, rad, 0, Math.PI * 2);
    rrCtx.fill();
  }
  const roadRoughness = configureTexture(rrCanvas, maxAniso, false, 14, 14);

  // 5. Warm Alpine Cobblestone Plaza Texture
  const [cobCanvas, cCtx] = makeCanvas(512);
  cCtx.fillStyle = '#4B5260';
  cCtx.fillRect(0, 0, 512, 512);
  const rows = 16;
  const cols = 12;
  const rowH = 512 / rows;
  const colW = 512 / cols;
  for (let r = 0; r < rows; r++) {
    const offset = (r % 2) * (colW * 0.5);
    for (let c = -1; c <= cols; c++) {
      const x = c * colW + offset + 2;
      const y = r * rowH + 2;
      const tone = 82 + Math.floor(Math.random() * 34);
      const warm = Math.floor(Math.random() * 14);
      cCtx.fillStyle = `rgb(${tone + warm}, ${tone + 4}, ${tone})`;
      cCtx.beginPath();
      cCtx.roundRect(x, y, colW - 4, rowH - 4, 5);
      cCtx.fill();
      cCtx.fillStyle = 'rgba(255,248,238,0.12)';
      cCtx.fillRect(x + 3, y + 3, colW - 12, 3);
    }
  }
  const cobbleAlbedo = configureTexture(cobCanvas, maxAniso, true, 6, 6);

  // 6. Cozy Timber Plank Texture for Alpine Chalets
  const [timbCanvas, tCtx] = makeCanvas(512);
  tCtx.fillStyle = '#7C4B2A';
  tCtx.fillRect(0, 0, 512, 512);
  const planks = 12;
  const plankH = 512 / planks;
  for (let p = 0; p < planks; p++) {
    const y = p * plankH;
    const delta = (p % 3 - 1) * 10 + (Math.random() - 0.5) * 14;
    tCtx.fillStyle = `rgb(${124 + delta}, ${74 + delta * 0.6}, ${44 + delta * 0.4})`;
    tCtx.fillRect(0, y, 512, plankH - 2);
    // Wood grain streaks
    tCtx.strokeStyle = 'rgba(42, 22, 10, 0.22)';
    tCtx.lineWidth = 1.5;
    for (let g = 0; g < 6; g++) {
      tCtx.beginPath();
      const gy = y + 4 + Math.random() * (plankH - 10);
      tCtx.moveTo(0, gy);
      tCtx.bezierCurveTo(170, gy + (Math.random() - 0.5) * 5, 340, gy + (Math.random() - 0.5) * 5, 512, gy);
      tCtx.stroke();
    }
    // Seam shadow
    tCtx.fillStyle = 'rgba(34, 16, 8, 0.55)';
    tCtx.fillRect(0, y + plankH - 2, 512, 2);
  }
  const timberAlbedo = configureTexture(timbCanvas, maxAniso, true, 2, 2);

  // 7. Alpine Stone Masonry Texture
  const [stoneCanvas, stCtx] = makeCanvas(256);
  stCtx.fillStyle = '#6B7280';
  stCtx.fillRect(0, 0, 256, 256);
  for (let r = 0; r < 8; r++) {
    const off = (r % 2) * 20;
    for (let c = -1; c < 7; c++) {
      const v = 110 + Math.floor(Math.random() * 44);
      stCtx.fillStyle = `rgb(${v + 4}, ${v + 2}, ${v - 2})`;
      stCtx.beginPath();
      stCtx.roundRect(c * 42 + off + 2, r * 32 + 2, 38, 28, 4);
      stCtx.fill();
    }
  }
  const stoneAlbedo = configureTexture(stoneCanvas, maxAniso, true, 2, 1);

  // 8. Soft Radial Contact Shadow Texture
  const [shadCanvas, shCtx] = makeCanvas(128);
  const shGrad = shCtx.createRadialGradient(64, 64, 10, 64, 64, 60);
  shGrad.addColorStop(0, 'rgba(15, 23, 42, 0.62)');
  shGrad.addColorStop(0.55, 'rgba(15, 23, 42, 0.28)');
  shGrad.addColorStop(1, 'rgba(15, 23, 42, 0)');
  shCtx.fillStyle = shGrad;
  shCtx.fillRect(0, 0, 128, 128);
  const contactShadow = configureTexture(shadCanvas, maxAniso, false, 1, 1);
  contactShadow.wrapS = THREE.ClampToEdgeWrapping;
  contactShadow.wrapT = THREE.ClampToEdgeWrapping;

  // 9. Glowing Workshop Garage Bay Apron Texture
  const [padCanvas, pCtx] = makeCanvas(256);
  pCtx.fillStyle = 'rgba(245, 158, 11, 0.14)';
  pCtx.fillRect(0, 0, 256, 256);
  pCtx.strokeStyle = '#F59E0B';
  pCtx.lineWidth = 10;
  pCtx.strokeRect(10, 10, 236, 236);
  // Diagonal safety stripes top & bottom
  pCtx.fillStyle = 'rgba(245, 158, 11, 0.55)';
  for (let x = -256; x < 512; x += 36) {
    pCtx.beginPath();
    pCtx.moveTo(x, 10);
    pCtx.lineTo(x + 16, 10);
    pCtx.lineTo(x + 2, 32);
    pCtx.lineTo(x - 14, 32);
    pCtx.closePath();
    pCtx.fill();
  }
  // Center wrench-chevron glyph
  pCtx.strokeStyle = 'rgba(254, 243, 199, 0.85)';
  pCtx.lineWidth = 8;
  pCtx.lineCap = 'round';
  pCtx.lineJoin = 'round';
  pCtx.beginPath();
  pCtx.moveTo(86, 155);
  pCtx.lineTo(128, 110);
  pCtx.lineTo(170, 155);
  pCtx.stroke();
  pCtx.beginPath();
  pCtx.moveTo(96, 185);
  pCtx.lineTo(128, 150);
  pCtx.lineTo(160, 185);
  pCtx.stroke();

  const garagePad = configureTexture(padCanvas, maxAniso, true, 1, 1);
  garagePad.wrapS = THREE.ClampToEdgeWrapping;
  garagePad.wrapT = THREE.ClampToEdgeWrapping;

  return {
    snowAlbedo,
    snowBump,
    roadAlbedo,
    roadRoughness,
    cobbleAlbedo,
    timberAlbedo,
    stoneAlbedo,
    contactShadow,
    garagePad,
    dispose: () => {
      snowAlbedo.dispose();
      snowBump.dispose();
      roadAlbedo.dispose();
      roadRoughness.dispose();
      cobbleAlbedo.dispose();
      timberAlbedo.dispose();
      stoneAlbedo.dispose();
      contactShadow.dispose();
      garagePad.dispose();
    },
  };
}
