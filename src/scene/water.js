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

      varying vec4 vReflUv;
      varying vec3 vWorldPos;
      varying vec2 vFlatXZ;
      varying float vCrest;

      ${waveGLSL}

      // 1. Dual-scrolling mipmapped periodic ocean normal map
      vec3 sampleDualOceanNormal(vec2 xz, float time, float distFade) {
        vec2 uv1 = xz * 0.14 + vec2(time * 0.028, -time * 0.019);
        vec2 uv2 = mat2(0.74, -0.67, 0.67, 0.74) * (xz * 0.28) + vec2(-time * 0.036, time * 0.028);

        vec3 n1 = texture2D(uOceanNormalMap, uv1).rgb * 2.0 - 1.0;
        vec3 n2 = texture2D(uOceanNormalMap, uv2).rgb * 2.0 - 1.0;

        float detailW = 0.35 + 0.65 * distFade;
        vec2 slope = (n1.xy * 0.64 + n2.xy * 0.36 * detailW) * (0.35 + 0.65 * distFade);
        return vec3(-slope.x * 0.48, 0.0, -slope.y * 0.48);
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
        col = mix(col, vec3(0.02, 0.09, 0.17), aoStrength);

        // Seamless horizon atmospheric fade melting water smoothly into the pale misty sky band
        vec3 mistyHorizon = mix(uHorizonColor, vec3(0.749, 0.824, 0.855), 0.55);
        float fogFactor = 1.0 - exp(-pow(max(dist - 36.0, 0.0) * 0.0024, 1.38));
        fogFactor = clamp(fogFactor, 0.0, 0.97);
        col = mix(col, mistyHorizon, fogFactor);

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
