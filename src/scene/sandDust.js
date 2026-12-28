import * as THREE from 'three';

function createSoftPlumeTexture(size = 128) {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  // Layered soft overlapping radial blobs for an organic wispy sand-dust puff
  ctx.clearRect(0, 0, size, size);
  const blobs = [
    [0.50, 0.52, 0.46, 0.24],
    [0.32, 0.56, 0.30, 0.16],
    [0.68, 0.48, 0.32, 0.15],
    [0.54, 0.42, 0.26, 0.12],
  ];
  for (const [cx, cy, r, a] of blobs) {
    const gx = cx * size;
    const gy = cy * size;
    const gr = r * size;
    const grad = ctx.createRadialGradient(gx, gy, 0, gx, gy, gr);
    grad.addColorStop(0.0, `rgba(232, 217, 188, ${a})`);
    grad.addColorStop(0.55, `rgba(218, 200, 168, ${a * 0.45})`);
    grad.addColorStop(1.0, 'rgba(218, 200, 168, 0.0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(gx, gy, gr, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Lightweight wispy sand-dust plumes skimming low off sunlit dune crests.
 * Opacity fades cleanly from 0 in ocean mode up to a subtle drift as uDesertProgress -> 1.
 */
export function createSandDustSystem() {
  const group = new THREE.Group();
  group.name = 'SandDustPlumes';

  const texture = createSoftPlumeTexture(128);
  const count = 26;
  const plumes = [];

  // Deterministic pseudo-random helper
  let seed = 42719;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  for (let i = 0; i < count; i++) {
    const mat = new THREE.SpriteMaterial({
      map: texture,
      color: new THREE.Color(0xe6d8be),
      transparent: true,
      opacity: 0.0,
      depthWrite: false,
      fog: true,
    });
    const sprite = new THREE.Sprite(mat);
    const baseScaleX = i < 8 ? 1.8 + rand() * 1.4 : 2.8 + rand() * 3.2;
    const baseScaleY = baseScaleX * (0.30 + rand() * 0.14);
    sprite.scale.set(baseScaleX, baseScaleY, 1);

    // First 8 plumes skim right behind/beside the boat ridge for foreground atmosphere
    const nearBoat = i < 8;
    const baseX = nearBoat ? -2.2 + rand() * 4.4 : -8.5 + rand() * 17.0;
    const baseZ = nearBoat ? -2.2 + rand() * 3.0 : -14.0 + rand() * 16.0;
    const baseY = nearBoat ? 0.08 + rand() * 0.24 : 0.16 + rand() * 0.45;
    const speed = 0.28 + rand() * 0.36;
    const phase = rand() * Math.PI * 2;
    const baseOpacity = nearBoat ? 0.22 + rand() * 0.14 : 0.16 + rand() * 0.14;
    const rangeX = nearBoat ? 6.5 : 19.0;

    sprite.position.set(baseX, baseY, baseZ);
    group.add(sprite);

    plumes.push({
      sprite,
      mat,
      baseX,
      baseY,
      baseZ,
      speed,
      phase,
      baseOpacity,
      rangeX,
      baseScaleX,
      baseScaleY,
    });
  }

  function update(time, desertProgress, dustOpacity = 1.0) {
    const fade = Math.max(0, Math.min(1, (desertProgress - 0.2) / 0.8));
    const smoothFade = fade * fade * (3 - 2 * fade);
    const master = smoothFade * dustOpacity;

    group.visible = master > 0.002;
    if (!group.visible) return;

    for (let i = 0; i < plumes.length; i++) {
      const p = plumes[i];
      // Drift gently from left to right (matching SUN_DIRECTION breeze) and wrap smoothly
      const drift = (p.baseX + time * p.speed + p.rangeX * 0.5) % p.rangeX;
      const wrappedX = drift - p.rangeX * 0.5;
      const edgeT = Math.abs(wrappedX) / (p.rangeX * 0.5);
      const edgeFade = 1.0 - Math.max(0, (edgeT - 0.65) / 0.35);

      p.sprite.position.x = wrappedX;
      p.sprite.position.y = p.baseY + Math.sin(time * 0.45 + p.phase) * 0.04;
      p.mat.opacity = p.baseOpacity * edgeFade * master;
    }
  }

  return { group, update };
}
