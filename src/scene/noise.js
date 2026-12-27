import * as THREE from 'three';

/**
 * Deterministic PRNG (Mulberry32) so Pass 1 renders are identical every run.
 */
function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Generates a tileable 256x256 RGBA value-noise DataTexture for ultra-fast
 * GPU 3D FBM lookups inside the raymarched cloud shader and water ripples.
 * Channel layout mimics Inigo Quilez's offset-noise trick:
 *   R = base value noise
 *   G = value noise shifted by (37, 17)
 *   B, A = independent high-frequency noise for wisps/micro-breakup
 */
export function createNoiseTexture(size = 256) {
  const rand = mulberry32(42071);
  const grid = new Float32Array(size * size);
  const grid2 = new Float32Array(size * size);
  for (let i = 0; i < size * size; i++) {
    grid[i] = rand();
    grid2[i] = rand();
  }

  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = y * size + x;
      const r = grid[idx];
      const gx = (x + 37) % size;
      const gy = (y + 17) % size;
      const g = grid[gy * size + gx];
      const b = grid2[idx];
      const ax = (x + 113) % size;
      const ay = (y + 73) % size;
      const a = grid2[ay * size + ax];

      const o = idx * 4;
      data[o] = Math.floor(r * 255);
      data[o + 1] = Math.floor(g * 255);
      data[o + 2] = Math.floor(b * 255);
      data[o + 3] = Math.floor(a * 255);
    }
  }

  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates procedural cotton-rag paper albedo, bump, and roughness textures
 * so close-ups in Pass 2 feel tactile and fibrous without any external images.
 */
export function createPaperTextures(size = 512) {
  const rand = mulberry32(91827);

  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const cCtx = colorCanvas.getContext('2d');

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext('2d');

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rCtx = roughCanvas.getContext('2d');

  // Base warm-white cotton paper
  cCtx.fillStyle = '#f8f4ef';
  cCtx.fillRect(0, 0, size, size);

  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);

  // Matte paper roughness around 0.84 (214/255)
  rCtx.fillStyle = 'rgb(218, 218, 218)';
  rCtx.fillRect(0, 0, size, size);

  // Subtle tooth / speck grain
  const cImg = cCtx.getImageData(0, 0, size, size);
  const bImg = bCtx.getImageData(0, 0, size, size);
  const rImg = rCtx.getImageData(0, 0, size, size);

  for (let i = 0; i < size * size; i++) {
    const n = (rand() - 0.5) * 10;
    const o = i * 4;
    cImg.data[o] = Math.min(255, Math.max(0, cImg.data[o] + n * 0.45));
    cImg.data[o + 1] = Math.min(255, Math.max(0, cImg.data[o + 1] + n * 0.42));
    cImg.data[o + 2] = Math.min(255, Math.max(0, cImg.data[o + 2] + n * 0.35));

    const bv = Math.min(255, Math.max(0, 128 + n * 2.2));
    bImg.data[o] = bv;
    bImg.data[o + 1] = bv;
    bImg.data[o + 2] = bv;

    const rv = Math.min(255, Math.max(0, 216 + n * 1.9));
    rImg.data[o] = rv;
    rImg.data[o + 1] = rv;
    rImg.data[o + 2] = rv;
  }

  cCtx.putImageData(cImg, 0, 0);
  bCtx.putImageData(bImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);

  // Fine organic cotton fibers
  for (let i = 0; i < 650; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const len = 6 + rand() * 20;
    const angle = rand() * Math.PI * 2;
    const cx = x + Math.cos(angle + 0.35) * len * 0.5;
    const cy = y + Math.sin(angle + 0.35) * len * 0.5;
    const ex = x + Math.cos(angle) * len;
    const ey = y + Math.sin(angle) * len;
    const shade = rand() > 0.5 ? 'rgba(255,253,248,0.16)' : 'rgba(182,175,165,0.12)';
    const bShade = rand() > 0.5 ? 'rgba(170,170,170,0.22)' : 'rgba(95,95,95,0.18)';

    cCtx.strokeStyle = shade;
    cCtx.lineWidth = 0.7;
    cCtx.beginPath();
    cCtx.moveTo(x, y);
    cCtx.quadraticCurveTo(cx, cy, ex, ey);
    cCtx.stroke();

    bCtx.strokeStyle = bShade;
    bCtx.lineWidth = 0.7;
    bCtx.beginPath();
    bCtx.moveTo(x, y);
    bCtx.quadraticCurveTo(cx, cy, ex, ey);
    bCtx.stroke();
  }

  const configure = (canvas, isColor) => {
    const t = new THREE.CanvasTexture(canvas);
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(2.2, 2.2);
    t.anisotropy = 4;
    if (isColor) t.colorSpace = THREE.SRGBColorSpace;
    t.needsUpdate = true;
    return t;
  };

  return {
    map: configure(colorCanvas, true),
    bumpMap: configure(bumpCanvas, false),
    roughnessMap: configure(roughCanvas, false),
  };
}
