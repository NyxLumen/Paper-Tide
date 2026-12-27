import * as THREE from 'three';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';
import { PALETTE, SUN_DIRECTION } from './constants.js';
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
 * Physically-inspired realistic ocean shader running on Three.js Reflector:
 *   - Multi-directional Gerstner vertex displacement synced identically to boat buoyancy
 *   - Exact analytical wave normals + multi-octave drifting capillary micro-ripples
 *   - Real-time planar sky/cloud/boat reflection distorted naturally by curved wave slopes
 *   - Schlick Fresnel (F0 = 0.02), deep sapphire-teal ocean absorption, turquoise subsurface
 *     scattering (SSS) glowing softly through backlit crests, and GGX sun specular glitter
 *   - Subtle organic concentric wake ripples around the boat + dark grounded hull reflection
 */
export function createWaterPlane(noiseTexture, options = {}) {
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
      uSunDir: { value: SUN_DIRECTION.clone() },
      uWaterDeep: { value: new THREE.Color(0x092c46) },
      uWaterMid: { value: new THREE.Color(0x165175) },
      uWaterSSS: { value: new THREE.Color(0x2d92ad) },
      uHorizonColor: { value: new THREE.Color(PALETTE.waterHorizon) },
      uBoatPos: { value: new THREE.Vector2(0.0, 0.0) },
      uTime: { value: 0.0 },
    },
    vertexShader: /* glsl */ `
      uniform mat4 textureMatrix;
      uniform float uTime;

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

        // Displace local XY (horizontal pinch) & local +Z (world +Y height)
        vec3 displaced = vec3(
          position.x + ws.disp.x,
          position.y - ws.disp.z,
          position.z + ws.disp.y
        );
        vec4 worldPos = modelMatrix * vec4(displaced, 1.0);
        vWorldPos = worldPos.xyz;

        // Keep projective reflection anchored cleanly on the flat mirror plane
        vReflUv = textureMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: /* glsl */ `
      precision highp float;

      uniform sampler2D tDiffuse;
      uniform sampler2D uNoiseTex;
      uniform vec3 uSunDir;
      uniform vec3 uWaterDeep;
      uniform vec3 uWaterMid;
      uniform vec3 uWaterSSS;
      uniform vec3 uHorizonColor;
      uniform vec2 uBoatPos;
      uniform float uTime;

      varying vec4 vReflUv;
      varying vec3 vWorldPos;
      varying vec2 vFlatXZ;
      varying float vCrest;

      ${waveGLSL}

      float sampleNoise(vec2 p) {
        return texture2D(uNoiseTex, p).r;
      }

      // Smooth analytical multi-directional capillary ripples (ZERO raw-texel gravel noise!)
      vec3 capillaryNormal(vec2 xz, float time, float distFade) {
        vec2 g = vec2(0.0);
        // Layer 1: smooth medium wavelets
        vec2 d1 = normalize(vec2(0.76, 0.65));
        float c1 = cos(dot(xz, d1) * 2.8 - time * 1.9 + sin(xz.x * 0.7) * 0.8);
        g += d1 * c1 * 0.048;

        // Layer 2: cross wavelets
        vec2 d2 = normalize(vec2(-0.58, 0.81));
        float c2 = cos(dot(xz, d2) * 4.1 - time * 2.3 + cos(xz.y * 0.9) * 0.6);
        g += d2 * c2 * 0.036;

        // Layer 3: finer silk shimmer ripples (fades gently with distance)
        vec2 d3 = normalize(vec2(0.28, -0.96));
        float c3 = cos(dot(xz, d3) * 6.4 - time * 2.8 + sin(xz.y * 1.2) * 0.5);
        g += d3 * c3 * 0.024 * distFade;

        // Layer 4: subtle diagonal breeze ripples
        vec2 d4 = normalize(vec2(-0.92, -0.39));
        float c4 = cos(dot(xz, d4) * 9.2 - time * 3.1);
        g += d4 * c4 * 0.014 * distFade * distFade;

        // Soft broad organic phase breakups using smooth low-freq noise (never high-freq!)
        float softVar = 0.65 + 0.55 * sampleNoise(xz * 0.045 + vec2(time * 0.015, -time * 0.012));
        g *= softVar * (0.35 + 0.65 * distFade);
        return vec3(-g.x, 0.0, -g.y);
      }

      // Soft outward-propagating concentric wake ripples hugging the paper boat
      vec3 boatWakeNormal(vec2 xz, float time) {
        vec2 rel = xz - uBoatPos;
        vec2 ellip = vec2(rel.x * 0.72, rel.y * 1.15);
        float d = length(ellip);
        float mask = smoothstep(0.32, 0.72, d) * exp(-max(d - 0.65, 0.0) * 0.42);
        if (mask < 0.002) return vec3(0.0);

        float phase = d * 15.0 - time * 2.2;
        float dh = cos(phase) * 0.16 * mask;
        vec2 dir = ellip / max(d, 0.001);
        return vec3(-dir.x * dh, 0.0, -dir.y * dh);
      }

      // GGX / Trowbridge-Reitz microfacet specular for realistic glittering ocean sun path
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

        // Combine exact analytical Gerstner wave normal + smooth capillary ripples + boat wake
        WaveSample ws = evalOceanWaves(xz, uTime);
        vec3 capN = capillaryNormal(xz, uTime, distFade);
        vec3 wakeN = boatWakeNormal(xz, uTime);
        vec3 N = normalize(ws.normal + capN + wakeN);

        float NdotV = clamp(dot(N, viewDir), 0.001, 1.0);

        // === Real-time planar reflection distorted physically by curved wave normals ===
        vec2 reflProj = vReflUv.xy / max(vReflUv.w, 0.0001);

        // Physical wave-slope displacement bends the painted cloud smoothly across rolling swells
        float waveDistortAmp = mix(0.055, 0.18, distFade);
        vec2 distort = vec2(N.x, N.z * 0.90) * waveDistortAmp;

        // Slight subtle stretching along the reflection column for realistic vertical shimmer
        float stretchY = smoothstep(0.4, 7.2, xz.y) * 0.045;
        vec2 uvSample = clamp(reflProj + distort + vec2(0.0, stretchY), vec2(0.002), vec2(0.998));
        vec3 reflColor = texture2D(tDiffuse, uvSample).rgb;

        // === Physically-based water body color + depth absorption ===
        float angleDepth = smoothstep(0.02, 0.35, viewDir.y);
        vec3 baseWater = mix(uWaterMid, uWaterDeep, angleDepth);

        // Subtle sunlit crest subsurface scattering (turquoise-aqua translucent glow on wave peaks!)
        float backLight = pow(clamp(dot(viewDir, -uSunDir + N * 0.45), 0.0, 1.0), 2.5);
        float sssFactor = clamp(ws.crest * 0.55 + backLight * 0.45, 0.0, 1.0) * smoothstep(0.0, 0.35, N.y) * distFade;
        vec3 sssGlow = uWaterSSS * sssFactor * (0.28 + 0.45 * clamp(ws.crest, 0.0, 1.2));

        // Gentle diffuse shading across curved wave faces
        float NdotL = clamp(dot(N, uSunDir), 0.0, 1.0);
        vec3 waterBody = baseWater * (0.72 + 0.52 * NdotL) + sssGlow;

        // Physical Schlick Fresnel (F0 = 0.02 for clear seawater, slightly boosted for glossy hero sky)
        float F0 = 0.035;
        float fresnel = F0 + (1.0 - F0) * pow(1.0 - NdotV, 4.2);
        fresnel = clamp(fresnel, 0.06, 0.96);

        vec3 col = mix(waterBody, reflColor, fresnel);

        // === GGX Sun Specular Path (silky glittering sun sheen along curved wave faces!) ===
        float specSharp = ggxSpecular(N, viewDir, uSunDir, 0.085);
        float specBroad = ggxSpecular(N, viewDir, uSunDir, 0.26);
        col += vec3(1.0, 0.96, 0.90) * (specSharp * 0.42 + specBroad * 0.14) * (0.40 + 0.60 * distFade);

        // Crisp subtle dark contact occlusion directly under the bobbing paper boat hull
        vec2 shRel = (xz - (uBoatPos + vec2(0.04, 0.06))) * vec2(1.05, 3.1);
        float shMask = smoothstep(1.30, 0.18, length(shRel));
        col = mix(col, vec3(0.05, 0.14, 0.24), shMask * 0.62);

        // Delicate aerated crest highlight only on the very sharpest colliding wave peaks
        float crestFoam = smoothstep(0.95, 1.42, ws.crest) * smoothstep(0.35, 0.72, sampleNoise(xz * 0.28 + vec2(uTime * 0.03, -uTime * 0.02))) * distFade;
        col = mix(col, vec3(0.88, 0.94, 0.97), crestFoam * 0.30);

        // Seamless horizon atmospheric fade melting water smoothly into the painted sky mist
        float fogFactor = 1.0 - exp(-pow(max(dist - 46.0, 0.0) * 0.0020, 1.45));
        fogFactor = clamp(fogFactor, 0.0, 0.94);
        col = mix(col, uHorizonColor, fogFactor);

        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  };

  const reflector = new Reflector(geometry, {
    clipBias: 0.003,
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

  return reflector;
}
