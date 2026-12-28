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

  // Layer A + B: Fine organic tooth + subtle low-frequency paper warp/crinkle
  // so sunlight breaks softly across flat triangles instead of reading plastic.
  const cImg = cCtx.getImageData(0, 0, size, size);
  const bImg = bCtx.getImageData(0, 0, size, size);
  const rImg = rCtx.getImageData(0, 0, size, size);
  const twoPi = Math.PI * 2;
  const invSize = 1 / size;

  for (let y = 0; y < size; y++) {
    const v = y * invSize;
    for (let x = 0; x < size; x++) {
      const u = x * invSize;
      // Periodic broad paper undulation (zero tile seams)
      const warp =
        Math.sin(twoPi * (u * 2.0 + v * 1.0)) * 0.42 +
        Math.cos(twoPi * (u * 1.0 - v * 2.0 + 0.35)) * 0.36 +
        Math.sin(twoPi * (u * 3.0 + v * 3.0 + 0.18)) * 0.22;

      const n = (rand() - 0.5) * 14;
      const o = (y * size + x) * 4;
      cImg.data[o] = Math.min(255, Math.max(0, cImg.data[o] + n * 0.48 + warp * 1.6));
      cImg.data[o + 1] = Math.min(255, Math.max(0, cImg.data[o + 1] + n * 0.45 + warp * 1.5));
      cImg.data[o + 2] = Math.min(255, Math.max(0, cImg.data[o + 2] + n * 0.40 + warp * 1.3));

      // Combine broad warp into bumpMap so flat facets catch soft organic light breaks
      const bv = Math.min(255, Math.max(0, 128 + n * 2.5 + warp * 24.0));
      bImg.data[o] = bv;
      bImg.data[o + 1] = bv;
      bImg.data[o + 2] = bv;

      // High matte cotton roughness (~0.86..0.96) with organic grain variation
      const rv = Math.min(255, Math.max(0, 232 + n * 2.2 - warp * 6.0));
      rImg.data[o] = rv;
      rImg.data[o + 1] = rv;
      rImg.data[o + 2] = rv;
    }
  }

  cCtx.putImageData(cImg, 0, 0);
  bCtx.putImageData(bImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);

  // Fine organic cotton fibers (color + bump + subtle micro-roughness variation)
  for (let i = 0; i < 720; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const len = 6 + rand() * 20;
    const angle = rand() * Math.PI * 2;
    const cx = x + Math.cos(angle + 0.35) * len * 0.5;
    const cy = y + Math.sin(angle + 0.35) * len * 0.5;
    const ex = x + Math.cos(angle) * len;
    const ey = y + Math.sin(angle) * len;
    const isLight = rand() > 0.5;
    const shade = isLight ? 'rgba(255,253,248,0.18)' : 'rgba(168,160,148,0.16)';
    const bShade = isLight ? 'rgba(182,182,182,0.26)' : 'rgba(84,84,84,0.24)';
    const rShade = isLight ? 'rgba(244,244,244,0.26)' : 'rgba(198,198,198,0.22)';

    cCtx.strokeStyle = shade;
    cCtx.lineWidth = 0.7;
    cCtx.beginPath();
    cCtx.moveTo(x, y);
    cCtx.quadraticCurveTo(cx, cy, ex, ey);
    cCtx.stroke();

    bCtx.strokeStyle = bShade;
    bCtx.lineWidth = 0.75;
    bCtx.beginPath();
    bCtx.moveTo(x, y);
    bCtx.quadraticCurveTo(cx, cy, ex, ey);
    bCtx.stroke();

    rCtx.strokeStyle = rShade;
    rCtx.lineWidth = 0.8;
    rCtx.beginPath();
    rCtx.moveTo(x, y);
    rCtx.quadraticCurveTo(cx, cy, ex, ey);
    rCtx.stroke();
  }

  // Tiny subtle darker paper fiber flecks (reads like uncoated handmade cotton stock up close)
  for (let i = 0; i < 240; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 0.45 + rand() * 0.85;
    cCtx.fillStyle = rand() > 0.4 ? 'rgba(138,128,116,0.22)' : 'rgba(112,106,98,0.18)';
    cCtx.beginPath();
    cCtx.arc(x, y, r, 0, Math.PI * 2);
    cCtx.fill();

    bCtx.fillStyle = 'rgba(92,92,92,0.22)';
    bCtx.beginPath();
    bCtx.arc(x, y, r * 1.1, 0, Math.PI * 2);
    bCtx.fill();

    rCtx.fillStyle = 'rgba(246,246,246,0.28)';
    rCtx.beginPath();
    rCtx.arc(x, y, r * 1.1, 0, Math.PI * 2);
    rCtx.fill();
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

/**
 * Generates a truly seamless, periodic 512x512 tangent-space ocean normal map
 * using integer-frequency 2D harmonic wave superposition (guarantees zero tile
 * seams mathematically!) with subtle trochoidal crest sharpening.
 * Mipmapped + anisotropic filtering prevents gravel/aliasing at every distance.
 */
export function createOceanNormalMap(size = 512, maxAnisotropy = 8) {
  const rand = mulberry32(55109);

  // Build 32 integer-frequency periodic directional waves spanning low -> medium scales
  const waves = [];
  for (let i = 0; i < 32; i++) {
    const tier = i < 8 ? 1 : i < 18 ? 2 : 3;
    const maxK = tier === 1 ? 3 : tier === 2 ? 7 : 13;
    const minK = tier === 1 ? 1 : tier === 2 ? 3 : 6;
    let kx = Math.floor(minK + rand() * (maxK - minK));
    let ky = Math.floor(rand() * (maxK + 1));
    if (rand() > 0.5) kx = -kx;
    if (rand() > 0.5) ky = -ky;
    const kLen = Math.hypot(kx, ky) || 1;
    // Steepness decays smoothly as frequency rises (silk-smooth, zero static!)
    const amp = (tier === 1 ? 0.52 : tier === 2 ? 0.22 : 0.085) / Math.pow(kLen, 0.92);
    const phase = rand() * Math.PI * 2;
    waves.push({ kx, ky, amp, phase });
  }

  // Evaluate analytical height gradients dh/du and dh/dv across the periodic grid
  const heights = new Float32Array(size * size);
  const twoPi = Math.PI * 2;
  const invSize = 1 / size;

  for (let y = 0; y < size; y++) {
    const v = y * invSize;
    for (let x = 0; x < size; x++) {
      const u = x * invSize;
      let h = 0;
      for (let i = 0; i < waves.length; i++) {
        const w = waves[i];
        const th = twoPi * (w.kx * u + w.ky * v) + w.phase;
        const s = Math.sin(th);
        // Subtle trochoidal wave peaking (sharper crests, broader rounded troughs)
        h += w.amp * (s + 0.14 * s * s);
      }
      heights[y * size + x] = h;
    }
  }

  // Pack smooth central-difference normals (wraps seamlessly at edges!)
  const data = new Uint8Array(size * size * 4);
  const strength = 4.5;

  for (let y = 0; y < size; y++) {
    const ym = (y - 1 + size) % size;
    const yp = (y + 1) % size;
    for (let x = 0; x < size; x++) {
      const xm = (x - 1 + size) % size;
      const xp = (x + 1) % size;

      const hL = heights[y * size + xm];
      const hR = heights[y * size + xp];
      const hD = heights[ym * size + x];
      const hU = heights[yp * size + x];

      let nx = (hL - hR) * strength * (size / 512);
      let ny = (hD - hU) * strength * (size / 512);
      let nz = 1.0;
      const invLen = 1 / Math.hypot(nx, ny, nz);
      nx *= invLen;
      ny *= invLen;
      nz *= invLen;

      const o = (y * size + x) * 4;
      data[o] = Math.max(0, Math.min(255, Math.round((nx * 0.5 + 0.5) * 255)));
      data[o + 1] = Math.max(0, Math.min(255, Math.round((ny * 0.5 + 0.5) * 255)));
      data[o + 2] = Math.max(0, Math.min(255, Math.round((nz * 0.5 + 0.5) * 255)));
      data[o + 3] = 255;
    }
  }

  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = Math.min(8, maxAnisotropy);
  tex.colorSpace = THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}
