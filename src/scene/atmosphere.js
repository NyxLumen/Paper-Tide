import * as THREE from 'three';

/**
 * Lightweight atmospheric life at 60fps:
 *   1. 5 distant white seabirds (minimal animated flapping V-wing gulls)
 *      gliding in lazy arcs near the upper cloud flanks for instant scale.
 *   2. 64 whisper-soft sunlit sea-spray / air motes drifting gently above
 *      the ocean swells.
 *
 * Returns { group, update(time) }.
 */
export function createAtmosphereLife() {
  const group = new THREE.Group();
  group.name = 'AtmosphereLife';

  // === 1. Distant Seabird Flocks (3 organic V/echelon formations sharing 1 geo + 1 mat) ===
  const wingGeo = new THREE.BufferGeometry();
  const wingVerts = new Float32Array([
    0.0, 0.0, 0.08,
    0.65, 0.04, -0.05,
    0.0, 0.0, -0.10,

    0.65, 0.04, -0.05,
    1.18, -0.06, -0.22,
    0.32, 0.0, -0.08,
  ]);
  wingGeo.setAttribute('position', new THREE.BufferAttribute(wingVerts, 3));
  wingGeo.computeVertexNormals();

  const birdMat = new THREE.MeshBasicMaterial({
    color: 0xeef3f7,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.92,
    fog: true,
  });

  const centerAz = Math.atan2(0 - 2.738, -(0 - 9.097));

  // Each flock glides along a sweeping circular arc with per-bird V/echelon offsets
  // (azOff: angular lag/lead along path, rOff: radial depth offset, yOff: altitude offset)
  const flockDefs = [
    {
      name: 'FlockLeftHero',
      baseAz: centerAz - 0.27,
      radius: 52,
      baseY: 10.6,
      orbitSpeed: 0.028,
      bobAmp: 0.55,
      bobFreq: 0.52,
      members: [
        { azOff: 0.000, rOff: 0.0, yOff: 0.00, scale: 0.62, flapSpeed: 4.1, phase: 0.0 },   // lead
        { azOff: -0.026, rOff: -1.4, yOff: 0.42, scale: 0.54, flapSpeed: 4.4, phase: 1.1 },
        { azOff: -0.032, rOff: 1.5, yOff: -0.34, scale: 0.56, flapSpeed: 3.9, phase: 2.3 },
        { azOff: -0.056, rOff: -2.6, yOff: 0.72, scale: 0.48, flapSpeed: 4.6, phase: 3.5 },
        { azOff: -0.062, rOff: 2.8, yOff: -0.58, scale: 0.46, flapSpeed: 4.2, phase: 4.7 },
        { azOff: -0.088, rOff: -0.9, yOff: 0.18, scale: 0.42, flapSpeed: 4.5, phase: 5.4 },
      ],
    },
    {
      name: 'FlockRightHero',
      baseAz: centerAz + 0.30,
      radius: 62,
      baseY: 12.1,
      orbitSpeed: -0.022,
      bobAmp: 0.48,
      bobFreq: 0.44,
      members: [
        { azOff: 0.000, rOff: 0.0, yOff: 0.00, scale: 0.58, flapSpeed: 3.8, phase: 0.6 },   // lead
        { azOff: 0.024, rOff: -1.2, yOff: 0.38, scale: 0.50, flapSpeed: 4.2, phase: 1.9 },
        { azOff: 0.029, rOff: 1.6, yOff: -0.28, scale: 0.52, flapSpeed: 4.0, phase: 3.1 },
        { azOff: 0.052, rOff: -2.5, yOff: 0.60, scale: 0.45, flapSpeed: 4.3, phase: 4.2 },
        { azOff: 0.058, rOff: 2.9, yOff: -0.50, scale: 0.42, flapSpeed: 3.9, phase: 5.6 },
      ],
    },
    {
      name: 'FlockHorizonRear',
      baseAz: centerAz + 1.55,
      radius: 56,
      baseY: 11.2,
      orbitSpeed: 0.025,
      bobAmp: 0.50,
      bobFreq: 0.48,
      members: [
        { azOff: 0.000, rOff: 0.0, yOff: 0.00, scale: 0.60, flapSpeed: 4.0, phase: 0.4 },   // lead
        { azOff: -0.028, rOff: -1.5, yOff: 0.36, scale: 0.52, flapSpeed: 4.3, phase: 1.7 },
        { azOff: -0.032, rOff: 1.7, yOff: -0.32, scale: 0.50, flapSpeed: 3.9, phase: 2.9 },
        { azOff: -0.060, rOff: 0.6, yOff: 0.22, scale: 0.44, flapSpeed: 4.5, phase: 4.4 },
      ],
    },
  ];

  const birds = [];
  flockDefs.forEach((flock) => {
    flock.members.forEach((m, idx) => {
      const bird = new THREE.Group();
      bird.name = `${flock.name}_${idx + 1}`;
      bird.scale.setScalar(m.scale);

      const leftWing = new THREE.Mesh(wingGeo, birdMat);
      const rightWing = new THREE.Mesh(wingGeo, birdMat);
      rightWing.scale.x = -1;

      bird.add(leftWing, rightWing);
      group.add(bird);

      birds.push({
        bird,
        leftWing,
        rightWing,
        baseAz: flock.baseAz,
        radius: flock.radius,
        baseY: flock.baseY,
        orbitSpeed: flock.orbitSpeed,
        bobAmp: flock.bobAmp,
        bobFreq: flock.bobFreq,
        ...m,
      });
    });
  });

  // === 2. Subtle Sunlit Sea-Spray / Atmospheric Motes ===
  const moteCount = 64;
  const motePositions = new Float32Array(moteCount * 3);
  const moteSeeds = new Float32Array(moteCount * 4);

  // Deterministic PRNG for clean repeatable hero renders
  let seed = 4219;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  for (let i = 0; i < moteCount; i++) {
    const r = 3.0 + rand() * 14.0;
    const angle = rand() * Math.PI * 2;
    const y = 0.25 + rand() * 3.8;
    motePositions[i * 3 + 0] = Math.cos(angle) * r;
    motePositions[i * 3 + 1] = y;
    motePositions[i * 3 + 2] = Math.sin(angle) * r;

    moteSeeds[i * 4 + 0] = motePositions[i * 3 + 0];
    moteSeeds[i * 4 + 1] = y;
    moteSeeds[i * 4 + 2] = motePositions[i * 3 + 2];
    moteSeeds[i * 4 + 3] = rand() * Math.PI * 2;
  }

  const moteGeo = new THREE.BufferGeometry();
  moteGeo.setAttribute('position', new THREE.BufferAttribute(motePositions, 3));

  const moteCanvas = document.createElement('canvas');
  moteCanvas.width = 64;
  moteCanvas.height = 64;
  const mctx = moteCanvas.getContext('2d');
  const grad = mctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0.0, 'rgba(255, 250, 240, 0.95)');
  grad.addColorStop(0.35, 'rgba(244, 248, 252, 0.45)');
  grad.addColorStop(1.0, 'rgba(244, 248, 252, 0.0)');
  mctx.fillStyle = grad;
  mctx.fillRect(0, 0, 64, 64);

  const moteTex = new THREE.CanvasTexture(moteCanvas);
  const moteMat = new THREE.PointsMaterial({
    map: moteTex,
    size: 0.09,
    transparent: true,
    opacity: 0.34,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    sizeAttenuation: true,
  });

  const motes = new THREE.Points(moteGeo, moteMat);
  motes.name = 'SunlitMotes';
  group.add(motes);

  function update(time) {
    // Update gliding seabird flocks (shared flock arc + gentle individual sway)
    for (let i = 0; i < birds.length; i++) {
      const b = birds[i];
      const swayAz = Math.sin(time * 0.45 + b.phase) * 0.004;
      const swayY = Math.sin(time * 0.72 + b.phase * 1.4) * 0.22;
      const ang = b.baseAz + time * b.orbitSpeed + b.azOff + swayAz;
      const r = b.radius + b.rOff + Math.cos(time * 0.38 + b.phase) * 0.35;
      const x = Math.sin(ang) * r;
      const z = -Math.cos(ang) * r;
      const y = b.baseY + b.yOff + Math.sin(time * b.bobFreq) * b.bobAmp + swayY;
      b.bird.position.set(x, y, z);

      // Face tangent flight direction
      const dirSign = b.orbitSpeed >= 0 ? 1 : -1;
      const tx = Math.cos(ang) * dirSign;
      const tz = Math.sin(ang) * dirSign;
      b.bird.lookAt(x + tx, y, z + tz);

      // Natural lazy glide: staggered flap pulse followed by gentle soaring flatten
      const cycle = Math.sin(time * b.flapSpeed + b.phase);
      const glideMix = 0.5 + 0.5 * Math.sin(time * 0.42 + b.phase * 1.3);
      const flap = cycle * (0.28 + 0.24 * glideMix) + 0.08;
      b.leftWing.rotation.z = flap;
      b.rightWing.rotation.z = -flap;
    }

    // Gently drift sunlit motes upward and sideways
    const pos = moteGeo.attributes.position.array;
    for (let i = 0; i < moteCount; i++) {
      const bx = moteSeeds[i * 4 + 0];
      const by = moteSeeds[i * 4 + 1];
      const bz = moteSeeds[i * 4 + 2];
      const ph = moteSeeds[i * 4 + 3];
      pos[i * 3 + 0] = bx + Math.sin(time * 0.22 + ph) * 0.45 + Math.cos(time * 0.09 + ph) * 0.25;
      pos[i * 3 + 1] = by + Math.sin(time * 0.31 + ph * 1.7) * 0.22;
      pos[i * 3 + 2] = bz + Math.cos(time * 0.19 + ph) * 0.45;
    }
    moteGeo.attributes.position.needsUpdate = true;
  }

  update(0);
  return { group, update };
}
