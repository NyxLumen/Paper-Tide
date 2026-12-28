/**
 * Single source of truth for realistic multi-directional Gerstner ocean waves
 * shared identically between:
 *   1. JavaScript 4-point boat buoyancy (`getWaveHeight` / `createBoatBuoyancy`)
 *   2. GLSL vertex displacement & exact analytical surface normals (`buildWaveGLSL`)
 *
 * Uses trochoidal/Gerstner crest sharpening so crests pinch naturally while
 * troughs stay broad and glossy — far more realistic than plain sine waves.
 */

const RAW_WAVES = [
  // Primary ocean swell (broad sweeping rolling waves)
  { x: 0.85, z: 0.52, amp: 0.145, freq: 0.66, steep: 0.36, speed: 1.05, phase: 0.0 },
  // Cross swell creating natural 3D interference peaks
  { x: -0.45, z: 0.89, amp: 0.105, freq: 0.87, steep: 0.32, speed: 0.92, phase: 1.8 },
  // Mid-scale rolling chop
  { x: 0.30, z: -0.95, amp: 0.068, freq: 1.36, steep: 0.28, speed: 1.28, phase: 3.1 },
  // Secondary cross chop
  { x: -0.91, z: -0.41, amp: 0.045, freq: 2.02, steep: 0.24, speed: 1.54, phase: 4.4 },
  // Fine surface wavelets for real ocean movement
  { x: 0.62, z: -0.78, amp: 0.024, freq: 3.10, steep: 0.20, speed: 1.85, phase: 5.2 },
];

export const OCEAN_WAVES = RAW_WAVES.map((w) => {
  const len = Math.hypot(w.x, w.z);
  return {
    dx: w.x / len,
    dz: w.z / len,
    amp: w.amp,
    freq: w.freq,
    steep: w.steep,
    speed: w.speed,
    phase: w.phase,
  };
});

/**
 * Smooth horizon attenuation so far-distant waves settle cleanly into the
 * misty horizon while foreground & mid-ground waves stay full physical strength.
 */
export function getWaveAttenuation(x, z) {
  const r = Math.hypot(x, z);
  const t = Math.max(0, Math.min(1, (r - 28.0) / 115.0));
  const s = t * t * (3.0 - 2.0 * t);
  return 1.0 - s;
}

/**
 * Smooth low-frequency domain warp & macro amplitude modulation shared identically
 * between JS buoyancy and GLSL water/dune shaders. Breaks straight repeating wave
 * lattices into organic, curving swells and irregular desert dunes.
 */
function warpWaveXZ(x, z) {
  return {
    wx: x + Math.sin(z * 0.17 + x * 0.09) * 1.45 + Math.cos(z * 0.07 - x * 0.13) * 1.85,
    wz: z + Math.cos(x * 0.15 - z * 0.11) * 1.45 + Math.sin(x * 0.08 + z * 0.14) * 1.85,
  };
}

function getMacroAmp(x, z) {
  return 0.94 + 0.28 * Math.sin(x * 0.085 + z * 0.062 + 0.4) * Math.cos(x * 0.053 - z * 0.091 + 1.1);
}

/**
 * Evaluates vertical Gerstner displacement at world (x, z, time).
 * Matches `evalOceanWaves(xz, time).disp.y` in GLSL identically!
 */
export function getWaveHeight(x, z, time) {
  const att = getWaveAttenuation(x, z) * getMacroAmp(x, z);
  const { wx, wz } = warpWaveXZ(x, z);
  let y = 0.0;
  for (let i = 0; i < OCEAN_WAVES.length; i++) {
    const w = OCEAN_WAVES[i];
    const theta = (w.dx * wx + w.dz * wz) * w.freq - time * w.speed + w.phase;
    // Slight trochoidal crest lift: sin + subtle 0.12*cos(2*theta) equivalent via (sin + steep*sin^2)
    const s = Math.sin(theta);
    y += w.amp * (s + 0.16 * (s * s - 0.5));
  }
  return y * att;
}

/**
 * Generates the exact matching GLSL Gerstner displacement + analytical tangent/normal
 * + crest height factor (for subsurface scattering & sunlit crest highlights!).
 */
export function buildWaveGLSL() {
  const dispLines = OCEAN_WAVES.map((w, i) => {
    const dx = w.dx.toFixed(6);
    const dz = w.dz.toFixed(6);
    const amp = w.amp.toFixed(6);
    const freq = w.freq.toFixed(6);
    const steep = w.steep.toFixed(6);
    const speed = w.speed.toFixed(6);
    const phase = w.phase.toFixed(6);
    return `
  {
    float theta = (${dx} * xz.x + ${dz} * xz.y) * ${freq} - time * ${speed} + ${phase};
    float s = sin(theta);
    float c = cos(theta);
    float q = ${steep} / (${freq} * ${amp} * 5.0);
    float hW = ${amp} * (s + 0.16 * (s * s - 0.5));
    disp.x += q * ${amp} * ${dx} * c;
    disp.z += q * ${amp} * ${dz} * c;
    disp.y += hW;
    // Analytical vertical slope derivative
    float dh = ${amp} * ${freq} * c * (1.0 + 0.32 * s);
    dhdx += dh * ${dx};
    dhdz += dh * ${dz};
    // Horizontal Jacobian compression pinches crests slightly
    jac -= q * ${amp} * ${freq} * s;
  }`;
  }).join('\n');

  return /* glsl */ `
struct WaveSample {
  vec3 disp;
  vec3 normal;
  float crest;
};

float waveAttenuation(vec2 xz) {
  float r = length(xz);
  float t = clamp((r - 28.0) / 115.0, 0.0, 1.0);
  float s = t * t * (3.0 - 2.0 * t);
  return 1.0 - s;
}

WaveSample evalOceanWaves(vec2 xzRaw, float time) {
  // Domain-warp XZ & modulate macro amplitude to break periodic ridge lattices
  vec2 xz = vec2(
    xzRaw.x + sin(xzRaw.y * 0.17 + xzRaw.x * 0.09) * 1.45 + cos(xzRaw.y * 0.07 - xzRaw.x * 0.13) * 1.85,
    xzRaw.y + cos(xzRaw.x * 0.15 - xzRaw.y * 0.11) * 1.45 + sin(xzRaw.x * 0.08 + xzRaw.y * 0.14) * 1.85
  );
  float macroAmp = 0.94 + 0.28 * sin(xzRaw.x * 0.085 + xzRaw.y * 0.062 + 0.4) * cos(xzRaw.x * 0.053 - xzRaw.y * 0.091 + 1.1);
  vec3 disp = vec3(0.0);
  float dhdx = 0.0;
  float dhdz = 0.0;
  float jac = 1.0;
${dispLines}
  float att = waveAttenuation(xzRaw) * macroAmp;
  WaveSample ws;
  ws.disp = disp * att;
  ws.normal = normalize(vec3(-dhdx * att, 1.0, -dhdz * att));
  ws.crest = clamp((disp.y * 2.2 + (1.0 - jac) * 0.85) * att, 0.0, 1.5);
  return ws;
}
`;
}

/**
 * Responsive 4-point hull buoyancy controller synced identically to `getWaveHeight`.
 * Slightly faster smoothing keeps the lightweight paper boat riding cleanly over
 * stronger Gerstner wave crests without ever sinking under or lagging behind.
 */
export function createBoatBuoyancy(boat, baseConfig) {
  const halfLength = 1.48 * baseConfig.scale;
  const halfWidth = 0.48 * baseConfig.scale;
  const baseY = baseConfig.position.y;
  const cosY = Math.cos(baseConfig.rotationY);
  const sinY = Math.sin(baseConfig.rotationY);

  function localToWorldXZ(lx, lz) {
    return {
      x: baseConfig.position.x + lx * cosY + lz * sinY,
      z: baseConfig.position.z - lx * sinY + lz * cosY,
    };
  }

  const state = {
    y: baseY,
    pitchX: baseConfig.rotationX,
    rollZ: baseConfig.rotationZ,
  };

  function sampleTargets(time) {
    const bow = localToWorldXZ(-halfLength, 0);
    const stern = localToWorldXZ(halfLength, 0);
    const port = localToWorldXZ(0, -halfWidth);
    const starboard = localToWorldXZ(0, halfWidth);

    const hBow = getWaveHeight(bow.x, bow.z, time);
    const hStern = getWaveHeight(stern.x, stern.z, time);
    const hPort = getWaveHeight(port.x, port.z, time);
    const hStarboard = getWaveHeight(starboard.x, starboard.z, time);

    const targetY = (hBow + hStern + hPort + hStarboard) * 0.25 + baseY;
    // Clamp extreme instantaneous tilt softly so paper boat always stays dignified
    const maxTilt = 0.28; // ~16°
    const rollSlope = Math.max(-maxTilt, Math.min(maxTilt, Math.atan2(hStern - hBow, halfLength * 2.0)));
    const pitchSlope = Math.max(-maxTilt, Math.min(maxTilt, -Math.atan2(hStarboard - hPort, halfWidth * 2.0)));

    return {
      targetY,
      targetRollZ: baseConfig.rotationZ + rollSlope,
      targetPitchX: baseConfig.rotationX + pitchSlope,
    };
  }

  function applyState() {
    boat.position.set(baseConfig.position.x, state.y, baseConfig.position.z);
    boat.rotation.set(state.pitchX, baseConfig.rotationY, state.rollZ);
  }

  return {
    snap(time) {
      const t = sampleTargets(time);
      state.y = t.targetY;
      state.pitchX = t.targetPitchX;
      state.rollZ = t.targetRollZ;
      applyState();
    },

    update(time, delta) {
      const t = sampleTargets(time);
      // Responsive lightweight paper damping tracks taller crests cleanly with zero jitter
      const alpha = 1.0 - Math.exp(-Math.min(delta, 0.05) * 10.5);
      state.y += (t.targetY - state.y) * alpha;
      state.pitchX += (t.targetPitchX - state.pitchX) * alpha;
      state.rollZ += (t.targetRollZ - state.rollZ) * alpha;
      applyState();
    },

    state,
  };
}
