import * as THREE from 'three';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';
import { BOAT_CONFIG, PALETTE, SUN_DIRECTION } from './constants.js';
import { buildWaveGLSL } from './waves.js';

/**
 * High-density polar radial disk geometry concentrated smoothly near the boat
 * and foreground water (ultra-fine rings near r = 0..25) extending out to 900.
 * Local plane lies on XY with +Z up (Reflector convention).
 */
function createAdaptiveWaterGeometry(maxRadius = 900, radialSegs = 128, ringSegs = 160) {
  const positions = [];
  const uvs = [];
  const indices = [];

  for (let r = 0; r <= ringSegs; r++) {
    const t = r / ringSegs;
    const radius = maxRadius * Math.pow(t, 2.8);
    for (let s = 0; s <= radialSegs; s++) {
      const phi = (s / radialSegs) * Math.PI * 2;
      const x = Math.cos(phi) * radius;
      const y = Math.sin(phi) * radius;
      positions.push(x, y, 0);
      uvs.push(x / (maxRadius * 2) + 0.5, y / (maxRadius * 2) + 0.5);
    }
  }

  const row = radialSegs + 1;
  for (let r = 0; r < ringSegs; r++) {
    for (let s = 0; s < radialSegs; s++) {
      const a = r * row + s;
      const b = a + 1;
      const c = a + row;
      const d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Realistic ocean shader with:
 *   - Wave-height-synced Reflector plane (`uReflPlaneY`) eliminating the floating gap
 *     between the bobbing boat and its reflection on wave crests & troughs
 *   - Delicate concentric ripples + soft trailing Kelvin V-wake behind the stern
 *   - Rotated hull-hugging contact AO grounding the boat solidly in bright cloud reflections
 *   - Seamless dual-scrolling ocean normal map, broad sheen swells, and HDR sun glint bloom
 */
export function createWaterPlane(noiseTexture, oceanNormalMap, options = {}) {
  const width = options.width || 1280;
  const height = options.height || 720;

  const geometry = createAdaptiveWaterGeometry(900, 128, 160);
  const waveGLSL = buildWaveGLSL();

  const waterShader = {
    name: 'PaperTideWaterShader',
    uniforms: {
      color: { value: null },
      tDiffuse: { value: null },
      textureMatrix: { value: null },
      uNoiseTex: { value: null },
      uOceanNormalMap: { value: null },
      uSunDir: { value: SUN_DIRECTION.clone() },
      uWaterDeep: { value: new THREE.Color(0x092c46) },
      uWaterMid: { value: new THREE.Color(0x165175) },
      uWaterSSS: { value: new THREE.Color(0x2d92ad) },
      uHorizonColor: { value: new THREE.Color(PALETTE.waterHorizon) },
      uBoatPos: { value: new THREE.Vector2(0.0, 0.0) },
      uBoatYaw: { value: BOAT_CONFIG.rotationY },
      uBoatScale: { value: BOAT_CONFIG.scale },
      uBoatMotion: { value: 0.0 },
      // Tracks reflector.position.y (live waterline height at boat) so world wave Y stays fixed
      uReflPlaneY: { value: 0.0 },
      uTime: { value: 0.0 },
      // Approved water layers
      uUseNormals: { value: 1.0 },
      uUseFoam: { value: 0.0 },
      uUseSheen: { value: 1.0 },
      uUseGlints: { value: 1.0 },
      // Live look-dev tuning sliders
      uReflectionDistortion: { value: 1.0 },
      uWaterlineWear: { value: 1.0 },
      // Beat 3: Ocean-to-Desert morph
      uDesertProgress: { value: 0.0 },
      uSandRippleStrength: { value: 1.0 },
      uSandGrain: { value: 1.0 },
    },
    vertexShader: /* glsl */ `
      uniform mat4 textureMatrix;
      uniform float uTime;
      uniform float uReflPlaneY;

      varying vec4 vReflUv;
      varying vec3 vWorldPos;
      varying vec2 vFlatXZ;
      varying float vCrest;

      ${waveGLSL}

      void main() {
        vec4 flatWorld = modelMatrix * vec4(position, 1.0);
        vFlatXZ = flatWorld.xz;

        WaveSample ws = evalOceanWaves(flatWorld.xz, uTime);
        vCrest = ws.crest;

        // Compensate local Z by -uReflPlaneY so world Y of every wave vertex stays locked
        // to exact Gerstner height while the Reflector mirror plane rides with the boat!
        vec3 displaced = vec3(
          position.x + ws.disp.x,
          position.y - ws.disp.z,
          position.z + ws.disp.y - uReflPlaneY
        );
        vec4 worldPos = modelMatrix * vec4(displaced, 1.0);
        vWorldPos = worldPos.xyz;

        // Project displaced horizontal coords onto the live mirror plane (z = 0 in reflector local space)
        vReflUv = textureMatrix * vec4(displaced.xy, 0.0, 1.0);
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: /* glsl */ `
      precision highp float;

      uniform sampler2D tDiffuse;
      uniform sampler2D uNoiseTex;
      uniform sampler2D uOceanNormalMap;
      uniform vec3 uSunDir;
      uniform vec3 uWaterDeep;
      uniform vec3 uWaterMid;
      uniform vec3 uWaterSSS;
      uniform vec3 uHorizonColor;
      uniform vec2 uBoatPos;
      uniform float uBoatYaw;
      uniform float uBoatScale;
      uniform float uBoatMotion;
      uniform float uTime;

      uniform float uUseNormals;
      uniform float uUseFoam;
      uniform float uUseSheen;
      uniform float uUseGlints;
      uniform float uReflectionDistortion;
      uniform float uWaterlineWear;
      uniform float uDesertProgress;
      uniform float uSandRippleStrength;
      uniform float uSandGrain;

      varying vec4 vReflUv;
      varying vec3 vWorldPos;
      varying vec2 vFlatXZ;
      varying float vCrest;

      ${waveGLSL}

      // 1. Non-harmonic 3-layer rotated scrolling periodic ocean normal map (zero tiling grid!)
      vec3 sampleDualOceanNormal(vec2 xz, float time, float distFade) {
        vec2 uv1 = xz * 0.137 + vec2(time * 0.026, -time * 0.017);
        vec2 uv2 = mat2(0.74, -0.67, 0.67, 0.74) * (xz * 0.229) + vec2(-time * 0.031, time * 0.023);
        vec2 uv3 = mat2(0.32, 0.947, -0.947, 0.32) * (xz * 0.371) + vec2(time * 0.019, time * 0.029);

        vec3 n1 = texture2D(uOceanNormalMap, uv1).rgb * 2.0 - 1.0;
        vec3 n2 = texture2D(uOceanNormalMap, uv2).rgb * 2.0 - 1.0;
        vec3 n3 = texture2D(uOceanNormalMap, uv3).rgb * 2.0 - 1.0;

        float detailW = 0.35 + 0.65 * distFade;
        vec2 slope = (n1.xy * 0.50 + n2.xy * 0.32 * detailW + n3.xy * 0.18 * detailW) * (0.35 + 0.65 * distFade);
        return vec3(-slope.x * 0.48, 0.0, -slope.y * 0.48);
      }

      // Fast procedural hash noise for tile-free close-up sand micro-grain
      float hash21(vec2 p) {
        p = fract(p * vec2(123.34, 456.21));
        p += dot(p, p + 45.32);
        return fract(p.x * p.y);
      }

      // 2. Two broad, silky low-frequency light-sheen swells
      vec3 broadSheenNormal(vec2 xz, float time, float distFade) {
        vec2 d1 = normalize(vec2(0.78, 0.62));
        vec2 d2 = normalize(vec2(-0.54, 0.84));
        float p1 = dot(xz, d1) * 1.15 - time * 1.25 + sin(xz.y * 0.42 + time * 0.25) * 0.55;
        float p2 = dot(xz, d2) * 1.75 - time * 1.55 + cos(xz.x * 0.36 - time * 0.20) * 0.45;
        vec2 g = d1 * cos(p1) * 0.135 + d2 * cos(p2) * 0.090;
        g *= 0.32 + 0.68 * distFade;
        return vec3(-g.x, 0.0, -g.y);
      }

      // 3. Soft organic concentric hull ripples + liquid normal-only trailing V-wake
      // (Purely normal-perturbed & gently wave-warped — zero straight painted white stripes!)
      vec4 evalBoatWake(vec2 xz, vec2 boatPos, float boatYaw, float scale, float motion, float time) {
        // Transform into boat-local XZ where -X = bow, +X = stern (matches Boat rotationY)
        float c = cos(boatYaw);
        float s = sin(boatYaw);
        vec2 d = xz - boatPos;
        vec2 local = vec2(d.x * c - d.y * s, d.x * s + d.y * c);

        // Soft elliptical hull distance so rings hug the boat's sleek shape
        vec2 ell = local / vec2(scale * 1.52, scale * 0.58);
        float hullR = length(ell);
        float rOuter = max(hullR - 0.88, 0.0);

        // Subtle organic warp so ripples curve organically with the swells (never rigid rings)
        float ang = atan(local.y, local.x);
        float warp = sin(ang * 3.0 + rOuter * 1.8 - time * 0.55) * 0.14
                   + sin(local.x * 2.4 - local.y * 3.1 + time * 0.7) * 0.08;
        float rWarped = max(rOuter + warp * smoothstep(0.0, 0.6, rOuter), 0.0);

        // Concentric breathing ripples radiating slowly outward, modulated softly by wave heave
        float energy = 0.62 + clamp(motion * 0.75, 0.0, 0.45);
        float ringEnv = smoothstep(0.0, 0.35, rOuter) * exp(-rOuter * 0.78) * energy;
        float phase = rWarped * 6.8 - time * 2.05;
        float ringSlope = cos(phase) * ringEnv * 0.095;
        vec2 radialDir = normalize(local + vec2(0.0001));
        vec2 wakeGradLocal = radialDir * ringSlope;

        // Soft, curved, wave-broken Kelvin V-wake (normal refraction ONLY — no chalky white rays!)
        float trailX = local.x - scale * 0.62;
        if (trailX > 0.0) {
          float bend = sin(trailX * 1.45 - time * 1.35) * 0.085 + cos(trailX * 2.6 - time * 0.9) * 0.035;
          float halfWidth = 0.16 + trailX * 0.32;
          float distToArm = abs(abs(local.y + bend) - halfWidth);
          float armBand = exp(-distToArm * distToArm / (0.048 + trailX * 0.065));
          float trailFade = smoothstep(0.0, 0.65, trailX) * exp(-trailX * 0.62);
          float armWave = cos(distToArm * 11.5 - time * 2.4 + trailX * 2.8);
          float armSlope = armWave * armBand * trailFade * 0.068;
          float sideSign = (local.y + bend) >= 0.0 ? 1.0 : -1.0;
          wakeGradLocal += vec2(-0.30, sideSign) * armSlope;
        }

        // Crisp hairline water-contact meniscus right where seawater kisses the paper keel (no milky fog)
        float keelKiss = exp(-pow(hullR - 0.96, 2.0) / 0.014) * 0.18;
        float wakeCrest = keelKiss * (0.65 + 0.35 * sin(time * 2.2 + ang * 2.0));

        // Rotate gradient back to world XZ
        vec2 gradWorld = vec2(
          wakeGradLocal.x * c + wakeGradLocal.y * s,
          -wakeGradLocal.x * s + wakeGradLocal.y * c
        );
        return vec4(-gradWorld.x, 0.0, -gradWorld.y, clamp(wakeCrest, 0.0, 0.25));
      }

      // GGX / Trowbridge-Reitz microfacet specular
      float ggxSpecular(vec3 N, vec3 V, vec3 L, float roughness) {
        vec3 H = normalize(L + V);
        float NdotH = max(dot(N, H), 0.0);
        float NdotV = max(dot(N, V), 0.001);
        float NdotL = max(dot(N, L), 0.0);
        float a = roughness * roughness;
        float a2 = a * a;
        float denom = (NdotH * NdotH * (a2 - 1.0) + 1.0);
        float D = a2 / (3.14159265 * denom * denom + 0.0001);
        float k = ((roughness + 1.0) * (roughness + 1.0)) * 0.125;
        float G = (NdotV / (NdotV * (1.0 - k) + k)) * (NdotL / (NdotL * (1.0 - k) + k));
        return D * G * 0.25;
      }

      void main() {
        vec2 xz = vFlatXZ;
        float dist = length(vWorldPos.xz - cameraPosition.xz);
        vec3 viewDir = normalize(cameraPosition - vWorldPos);
        float distFade = exp(-dist * 0.022);
        // Earlier far-field anti-aliasing fade so distant waves stay calm and glassy
        float nearDetailFade = smoothstep(88.0, 20.0, dist);

        WaveSample ws = evalOceanWaves(xz, uTime);
        vec3 dualN = sampleDualOceanNormal(xz, uTime, distFade) * uUseNormals * nearDetailFade;
        vec3 sheenN = broadSheenNormal(xz, uTime, distFade) * uUseSheen * (0.25 + 0.75 * nearDetailFade);
        vec4 wake = evalBoatWake(xz, uBoatPos, uBoatYaw, uBoatScale, uBoatMotion, uTime);
        vec3 N = normalize(ws.normal + dualN + sheenN + wake.xyz);

        float NdotV = clamp(dot(N, viewDir), 0.001, 1.0);

        // === Real-time planar reflection anchored cleanly at the boat's waterline ===
        // Perturb reflection UVs using the water's own wave slope + delicate higher-frequency
        // micro-ripples around the boat so reflected edges bend organically with the swells
        // instead of reading like a dead-flat mirror cutout.
        float boatDist = length(xz - uBoatPos);
        float nearBoatCalm = smoothstep(0.32, 2.05, boatDist);

        float microRipA = sin(xz.x * 11.5 - xz.y * 8.2 + uTime * 1.45);
        float microRipB = cos(xz.x * 7.8 + xz.y * 13.1 - uTime * 1.15);
        float microEnv = exp(-boatDist * 0.34) * nearDetailFade;
        vec2 microWobble = vec2(microRipA, microRipB) * 0.0085 * microEnv;

        vec2 reflProj = vReflUv.xy / max(vReflUv.w, 0.0001);
        float waveDistortAmp = mix(0.065, 0.215, distFade) * mix(0.34, 1.0, nearBoatCalm);
        vec2 distort = (vec2(N.x, N.z * 0.92) * waveDistortAmp + microWobble) * uReflectionDistortion;
        float stretchY = smoothstep(0.4, 7.2, xz.y) * 0.042 * nearBoatCalm * uReflectionDistortion;
        vec2 uvSample = clamp(reflProj + distort + vec2(0.0, stretchY), vec2(0.002), vec2(0.998));

        float troughShadow = smoothstep(0.35, -0.55, ws.disp.y / 0.28);

        // Subtle painterly 3-tap liquid softening along wave slope (stronger slightly deeper into troughs)
        vec2 blurStep = vec2(0.0018 + 0.0022 * abs(N.x), 0.0026 + 0.0032 * troughShadow) * uReflectionDistortion;
        vec3 reflCenter = texture2D(tDiffuse, uvSample).rgb;
        vec3 reflLo = texture2D(tDiffuse, clamp(uvSample + blurStep, vec2(0.002), vec2(0.998))).rgb;
        vec3 reflHi = texture2D(tDiffuse, clamp(uvSample - blurStep, vec2(0.002), vec2(0.998))).rgb;
        vec3 reflColor = reflCenter * 0.54 + (reflLo + reflHi) * 0.23;

        // === Volumetric water body: velvety navy troughs vs turquoise backlit crests ===
        float angleDepth = smoothstep(0.02, 0.34, viewDir.y);
        vec3 baseWater = mix(uWaterMid, uWaterDeep, angleDepth);

        float NdotL = clamp(dot(N, uSunDir), 0.0, 1.0);
        vec3 shadowTint = vec3(0.025, 0.115, 0.21);
        vec3 litBody = mix(shadowTint, baseWater * (0.78 + 0.58 * NdotL), 1.0 - troughShadow * 0.42);

        float backLight = pow(clamp(dot(viewDir, -uSunDir + N * 0.50), 0.0, 1.0), 2.8);
        float crestPeak = pow(clamp(ws.crest, 0.0, 1.35), 1.65);
        float sssFactor = clamp(crestPeak * (0.45 + 0.55 * backLight), 0.0, 1.0) * smoothstep(0.02, 0.40, N.y) * distFade;

        // Silky analytical underwater light-dapple glow (smooth liquid shimmer, zero blotches!)
        float caustA = 0.5 + 0.5 * sin(xz.x * 1.15 + xz.y * 0.85 - uTime * 1.1 + sin(xz.y * 0.65 + uTime * 0.4) * 1.1);
        float caustB = 0.5 + 0.5 * cos(xz.x * 0.90 - xz.y * 1.25 + uTime * 0.85 + cos(xz.x * 0.55 - uTime * 0.35) * 1.0);
        float caustVal = pow(caustA * caustB, 2.2);
        vec3 caustGlow = vec3(0.30, 0.78, 0.90) * caustVal * smoothstep(0.08, 0.65, NdotL) * nearDetailFade * 0.095;

        vec3 waterBody = litBody + uWaterSSS * sssFactor * 0.72 + caustGlow;

        // Gently absorb & soften reflection brightness/contrast with deep blue water color
        // as it extends away from the hull and into wave troughs.
        float reflAbsorb = clamp(0.10 + troughShadow * 0.22 + smoothstep(0.55, 3.8, boatDist) * 0.12, 0.0, 0.42);
        reflColor = mix(reflColor * (0.94 - troughShadow * 0.12), uWaterDeep * 1.18, reflAbsorb * 0.62);

        // Schlick Fresnel
        float F0 = 0.04;
        float fresnel = F0 + (1.0 - F0) * pow(1.0 - NdotV, 4.0);
        fresnel = clamp(fresnel * (0.84 + 0.16 * (1.0 - troughShadow)), 0.05, 0.90);

        vec3 col = mix(waterBody, reflColor, fresnel);

        // Quiet glassy waterline meniscus seam (minimal, delicate — NOT a chunky white foam ring)
        col = mix(col, vec3(0.80, 0.90, 0.95), wake.w * 0.26 * uWaterlineWear);

        // === Silky GGX sun path + visible HDR specular glints + delicate crest micro-sparkles ===
        vec3 glintSunDir = normalize(vec3(-0.34, 0.30, -0.89));
        float specSharp = ggxSpecular(N, viewDir, glintSunDir, 0.055);
        float specBroad = ggxSpecular(N, viewDir, uSunDir, 0.22);
        vec3 baseSheen = vec3(1.0, 0.96, 0.90) * specBroad * 0.22;
        vec3 hdrGlint = vec3(1.0, 0.96, 0.88) * min(specSharp * 2.2, 4.5) * uUseGlints;

        // Delicate sunlit crest sparkles dancing across mid-ground wave ridges
        vec3 Hcrest = normalize(glintSunDir + viewDir);
        float crestSpark = pow(max(dot(N, Hcrest), 0.0), 26.0) * smoothstep(0.45, 1.10, ws.crest);
        float sparkMask = texture2D(uNoiseTex, xz * 0.52 + vec2(uTime * 0.05, -uTime * 0.035)).r;
        vec3 microSpark = vec3(1.0, 0.97, 0.92) * crestSpark * smoothstep(0.68, 0.94, sparkMask) * nearDetailFade * 0.48 * uUseGlints;

        col += (baseSheen + hdrGlint + microSpark) * (0.40 + 0.60 * distFade);

        // Rotated crisp hull-hugging contact AO grounding the boat cleanly at the waterline
        float cy = cos(uBoatYaw);
        float sy = sin(uBoatYaw);
        vec2 sd = xz - (uBoatPos + vec2(0.02, 0.03));
        vec2 sLocal = vec2(sd.x * cy - sd.y * sy, sd.x * sy + sd.y * cy);
        float sEll = length(sLocal / vec2(uBoatScale * 1.82, uBoatScale * 0.78));
        float shMask = smoothstep(1.26, 0.16, sEll);
        // Tight extra contact shadow right along the hull seam
        float seamMask = smoothstep(1.06, 0.72, sEll);
        float aoStrength = clamp((shMask * 0.54 + seamMask * 0.34) * uWaterlineWear, 0.0, 0.85);
        col = mix(col, vec3(0.02, 0.09, 0.17), aoStrength * (1.0 - uDesertProgress));

        // === Beat 3: Ocean-to-Desert surface morph (matching desert.png) ===
        if (uDesertProgress > 0.001) {
          float dp = uDesertProgress;

          // Layer A: Organic directional wind ripples running across dune flanks
          // Stronger domain warp + local direction bend + patchy mask break up stripe tiling
          float angWarp = sin(xz.x * 0.19 - xz.y * 0.15) * 0.38
                        + cos(xz.x * 0.08 + xz.y * 0.23) * 0.26;
          float ca = cos(angWarp);
          float sa = sin(angWarp);
          vec2 baseRip = normalize(vec2(0.42, 0.91));
          vec2 ripDir = vec2(baseRip.x * ca - baseRip.y * sa, baseRip.x * sa + baseRip.y * ca);
          vec2 ripPerp = vec2(-ripDir.y, ripDir.x);

          float warpA = sin(xz.x * 0.71 - xz.y * 0.49) * 0.62
                      + sin(xz.x * 1.43 + xz.y * 1.11) * 0.34;
          float warpB = texture2D(uNoiseTex, mat2(0.86, -0.51, 0.51, 0.86) * (xz * 0.113)).r * 1.85;
          float ripPhase = dot(xz, ripDir) * 14.5 + warpA * 1.75 + warpB * 2.15;
          float ripPhase2 = dot(xz, ripDir + ripPerp * 0.17) * 23.7 - warpA * 1.15;
          float ripWave = sin(ripPhase) * 0.72 + sin(ripPhase2) * 0.28;
          float ripSlope = (cos(ripPhase) * 0.72 + cos(ripPhase2) * 0.28) * 0.34;

          // Patchy wind-swept mask so ripples live in organic pockets (not uniform stripes)
          float ripPatchRaw = texture2D(uNoiseTex, xz * 0.089).r * 0.6
                            + texture2D(uNoiseTex, mat2(0.62, 0.78, -0.78, 0.62) * (xz * 0.217)).r * 0.4;
          float ripPatch = smoothstep(0.32, 0.76, ripPatchRaw);

          // Ripples catch raking light most cleanly on mid-ground slopes and flanks
          float slopeMask = smoothstep(0.03, 0.30, length(ws.normal.xz));
          float ripFade = smoothstep(64.0, 4.0, dist) * (0.35 + 0.65 * slopeMask) * (0.28 + 0.72 * ripPatch);
          float ripAmt = ripFade * uSandRippleStrength;

          // Layer B: Tile-free matte granular sand grain (non-harmonic rotated scales + procedural hash)
          float grainTexA = texture2D(uNoiseTex, xz * 3.17).r;
          float grainTexB = texture2D(uNoiseTex, mat2(0.76, -0.65, 0.65, 0.76) * (xz * 7.43)).r;
          float grainTexC = texture2D(uNoiseTex, mat2(0.35, 0.936, -0.936, 0.35) * (xz * 16.81)).r;
          float microHash = hash21(floor(xz * 140.0));
          float grainH = (grainTexA * 0.34 + grainTexB * 0.26 + grainTexC * 0.18 + microHash * 0.22) - 0.5;
          float grainFade = smoothstep(14.0, 1.4, dist) * uSandGrain;

          // Combined matte sand normal (broad curved dunes + patchy wind ripples + sand grain)
          vec3 nRip = vec3(ripDir.x, 0.0, ripDir.y) * (ripSlope * ripAmt * 1.35);
          vec3 nGrain = vec3((grainTexA - 0.5) * 0.65 + (microHash - 0.5) * 0.35, 0.0, (grainTexB - 0.5)) * (0.48 * grainFade);
          vec3 sandN = normalize(ws.normal + nRip + nGrain);

          // Sunlit painterly desert palette converted from sRGB -> LINEAR HDR space
          // (prevents double-gamma washout when OutputPass applies ACES + sRGB!)
          vec3 dHighlight = pow(vec3(0.894, 0.835, 0.729), vec3(2.2)); // #E4D5BA
          vec3 dCrest     = pow(vec3(0.839, 0.765, 0.635), vec3(2.2)); // #D6C3A2
          vec3 dMid       = pow(vec3(0.741, 0.655, 0.522), vec3(2.2)); // #BDA785
          vec3 dLeeward   = pow(vec3(0.482, 0.447, 0.380), vec3(2.2)); // #7B7261
          vec3 dTrough    = pow(vec3(0.320, 0.295, 0.248), vec3(2.2)); // rich warm taupe shadow

          // Tighter matte directional shading for crisp sunlit-crest vs cool-leeward ridge contrast
          float sNdotL = dot(sandN, normalize(uSunDir));
          float wrapLight = clamp((sNdotL + 0.10) / 1.10, 0.0, 1.0);
          float crestBoost = smoothstep(0.22, 0.90, ws.crest);

          // Tone gradient across shadow trough -> leeward -> mid-slope -> sunlit crest
          vec3 sandCol = mix(dTrough, dLeeward, smoothstep(0.0, 0.30, wrapLight));
          sandCol = mix(sandCol, dMid, smoothstep(0.24, 0.62, wrapLight));
          sandCol = mix(sandCol, dCrest, smoothstep(0.54, 0.88, wrapLight));
          sandCol = mix(sandCol, dHighlight, clamp(crestBoost * 0.42 + smoothstep(0.78, 1.0, wrapLight) * 0.58, 0.0, 1.0));

          // Stronger tonal ripple relief & granular speckle variation
          sandCol *= 1.0 + ripWave * 0.115 * ripAmt;
          sandCol *= 1.0 + grainH * 0.16 * grainFade;

          // Whisper-subtle matte quartz micro-sparkle right around the foreground boat
          float sparkle = smoothstep(0.84, 0.98, grainTexC) * grainFade * max(sNdotL, 0.0);
          sandCol += pow(vec3(0.95, 0.89, 0.78), vec3(2.2)) * sparkle * 0.12;

          // Dry sand contact AO hugging the keel (linearized dark taupe, replaces blue wet shadow)
          float dryAO = clamp(shMask * 0.54 + seamMask * 0.48, 0.0, 0.82);
          sandCol = mix(sandCol, pow(vec3(0.22, 0.19, 0.15), vec3(2.2)), dryAO);

          // Elongated, soft-edged directional cast shadow opposite SUN_DIRECTION (linearized)
          vec2 sunOpp = normalize(-uSunDir.xz);
          vec2 sunPerp = vec2(-sunOpp.y, sunOpp.x);
          vec2 shOrigin = uBoatPos + sunOpp * (uBoatScale * 1.15);
          vec2 shRel = xz - shOrigin;
          float shAlong = dot(shRel, sunOpp);
          float shAcross = dot(shRel, sunPerp);
          float shLen = uBoatScale * 3.2;
          float shWid = uBoatScale * (0.70 + clamp(shAlong / shLen, 0.0, 1.0) * 0.48);
          float castEll = length(vec2(shAlong / shLen, shAcross / shWid));
          float castFade = smoothstep(1.18, 0.16, castEll) * smoothstep(-uBoatScale * 0.65, 0.20, dot(xz - uBoatPos, sunOpp));
          sandCol = mix(sandCol, pow(vec3(0.24, 0.21, 0.17), vec3(2.2)), castFade * 0.68);

          // Layer dry cream horizon haze starting further back so mid-ground dunes stack richly
          vec3 desertHaze = pow(vec3(0.84, 0.79, 0.70), vec3(2.2));
          float dFog = 1.0 - exp(-pow(max(dist - 32.0, 0.0) * 0.0072, 1.32));
          sandCol = mix(sandCol, desertHaze, clamp(dFog, 0.0, 0.88));

          // Morph cleanly from wet ocean -> dry matte desert (zero reflection/Fresnel left at dp = 1)
          col = mix(col, sandCol, dp);
        }

        // Seamless horizon atmospheric fade melting water smoothly into the pale misty sky band
        vec3 mistyHorizon = mix(uHorizonColor, vec3(0.749, 0.824, 0.855), 0.55);
        float fogFactor = 1.0 - exp(-pow(max(dist - 36.0, 0.0) * 0.0024, 1.38));
        fogFactor = clamp(fogFactor, 0.0, 0.97);
        col = mix(col, mistyHorizon, fogFactor * (1.0 - uDesertProgress));

        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  };

  const reflector = new Reflector(geometry, {
    clipBias: 0.002,
    textureWidth: width,
    textureHeight: height,
    color: 0xffffff,
    multisample: 0,
    shader: waterShader,
  });

  reflector.name = 'ReflectiveWater';
  reflector.rotation.x = -Math.PI / 2;
  reflector.position.y = 0.0;
  reflector.material.uniforms.uNoiseTex.value = noiseTexture;
  reflector.material.uniforms.uOceanNormalMap.value = oceanNormalMap;

  return reflector;
}
