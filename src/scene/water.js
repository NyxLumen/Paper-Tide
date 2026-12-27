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
 * Realistic ocean shader with toggleable layers so each visual upgrade can be
 * compared live:
 *   - uUseNormals: seamless periodic mipmapped dual ocean normal map
 *   - uUseFoam: crisp hull-hugging meniscus ribbon + delicate lacy crest foam
 *   - uUseSheen: 2 broad silky low-frequency sheen swells
 *   - uUseGlints: bright HDR (>1.0) specular path feeding UnrealBloomPass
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
      uTime: { value: 0.0 },
      // Live comparison toggles
      uUseNormals: { value: 1.0 },
      uUseFoam: { value: 1.0 },
      uUseSheen: { value: 1.0 },
      uUseGlints: { value: 1.0 },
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

        vec3 displaced = vec3(
          position.x + ws.disp.x,
          position.y - ws.disp.z,
          position.z + ws.disp.y
        );
        vec4 worldPos = modelMatrix * vec4(displaced, 1.0);
        vWorldPos = worldPos.xyz;

        vReflUv = textureMatrix * vec4(position, 1.0);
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
      uniform float uTime;

      uniform float uUseNormals;
      uniform float uUseFoam;
      uniform float uUseSheen;
      uniform float uUseGlints;

      varying vec4 vReflUv;
      varying vec3 vWorldPos;
      varying vec2 vFlatXZ;
      varying float vCrest;

      ${waveGLSL}

      float sampleNoise(vec2 p) {
        return texture2D(uNoiseTex, p).r;
      }

      float fbmSmooth(vec2 p) {
        float v = 0.0;
        float a = 0.52;
        for (int i = 0; i < 3; i++) {
          v += a * sampleNoise(p);
          p = p * 2.04 + vec2(0.19, 0.37);
          a *= 0.46;
        }
        return v;
      }

      // 1. Dual-scrolling mipmapped periodic ocean normal map — visibly crisp liquid ocean facets!
      vec3 sampleDualOceanNormal(vec2 xz, float time, float distFade) {
        vec2 uv1 = xz * 0.14 + vec2(time * 0.028, -time * 0.019);
        vec2 uv2 = mat2(0.74, -0.67, 0.67, 0.74) * (xz * 0.28) + vec2(-time * 0.036, time * 0.028);

        vec3 n1 = texture2D(uOceanNormalMap, uv1).rgb * 2.0 - 1.0;
        vec3 n2 = texture2D(uOceanNormalMap, uv2).rgb * 2.0 - 1.0;

        float detailW = 0.35 + 0.65 * distFade;
        vec2 slope = (n1.xy * 0.64 + n2.xy * 0.36 * detailW) * (0.35 + 0.65 * distFade);
        return vec3(-slope.x * 0.48, 0.0, -slope.y * 0.48);
      }

      // 2. Two broad, silky low-frequency light-sheen swells (visibly sculpts rolling wave faces!)
      vec3 broadSheenNormal(vec2 xz, float time, float distFade) {
        vec2 d1 = normalize(vec2(0.78, 0.62));
        vec2 d2 = normalize(vec2(-0.54, 0.84));
        float p1 = dot(xz, d1) * 1.15 - time * 1.25 + sin(xz.y * 0.42 + time * 0.25) * 0.55;
        float p2 = dot(xz, d2) * 1.75 - time * 1.55 + cos(xz.x * 0.36 - time * 0.20) * 0.45;
        vec2 g = d1 * cos(p1) * 0.135 + d2 * cos(p2) * 0.090;
        g *= 0.32 + 0.68 * distFade;
        return vec3(-g.x, 0.0, -g.y);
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

        WaveSample ws = evalOceanWaves(xz, uTime);
        vec3 dualN = sampleDualOceanNormal(xz, uTime, distFade) * uUseNormals;
        vec3 sheenN = broadSheenNormal(xz, uTime, distFade) * uUseSheen;
        vec3 N = normalize(ws.normal + dualN + sheenN);

        float NdotV = clamp(dot(N, viewDir), 0.001, 1.0);

        // === Real-time planar reflection warped by wave slopes + dual normal map ===
        vec2 reflProj = vReflUv.xy / max(vReflUv.w, 0.0001);
        float waveDistortAmp = mix(0.055, 0.20, distFade);
        vec2 distort = vec2(N.x, N.z * 0.90) * waveDistortAmp;
        float stretchY = smoothstep(0.4, 7.2, xz.y) * 0.045;
        vec2 uvSample = clamp(reflProj + distort + vec2(0.0, stretchY), vec2(0.002), vec2(0.998));
        vec3 reflColor = texture2D(tDiffuse, uvSample).rgb;

        // === Volumetric water body: velvety navy troughs vs turquoise backlit crests ===
        float angleDepth = smoothstep(0.02, 0.34, viewDir.y);
        vec3 baseWater = mix(uWaterMid, uWaterDeep, angleDepth);

        float NdotL = clamp(dot(N, uSunDir), 0.0, 1.0);
        float troughShadow = smoothstep(0.35, -0.55, ws.disp.y / 0.28);
        vec3 shadowTint = vec3(0.025, 0.115, 0.21);
        vec3 litBody = mix(shadowTint, baseWater * (0.78 + 0.58 * NdotL), 1.0 - troughShadow * 0.42);

        float backLight = pow(clamp(dot(viewDir, -uSunDir + N * 0.50), 0.0, 1.0), 2.8);
        float crestPeak = pow(clamp(ws.crest, 0.0, 1.35), 1.65);
        float sssFactor = clamp(crestPeak * (0.45 + 0.55 * backLight), 0.0, 1.0) * smoothstep(0.02, 0.40, N.y) * distFade;
        vec3 waterBody = litBody + uWaterSSS * sssFactor * 0.72;

        // Schlick Fresnel
        float F0 = 0.04;
        float fresnel = F0 + (1.0 - F0) * pow(1.0 - NdotV, 4.0);
        fresnel = clamp(fresnel * (0.86 + 0.14 * (1.0 - troughShadow)), 0.05, 0.94);

        vec3 col = mix(waterBody, reflColor, fresnel);

        // === Silky GGX sun path + visible HDR specular glints feeding UnrealBloomPass ===
        // Place specular sun reflection slightly forward-left so glints dance visibly across waves!
        vec3 glintSunDir = normalize(vec3(-0.34, 0.30, -0.89));
        float specSharp = ggxSpecular(N, viewDir, glintSunDir, 0.055);
        float specBroad = ggxSpecular(N, viewDir, uSunDir, 0.22);
        vec3 baseSheen = vec3(1.0, 0.96, 0.90) * specBroad * 0.22;
        vec3 hdrGlint = vec3(1.0, 0.96, 0.88) * min(specSharp * 2.2, 4.5) * uUseGlints;
        col += (baseSheen + hdrGlint) * (0.40 + 0.60 * distFade);

        // Subtle crisp dark contact occlusion directly under the bobbing paper boat hull
        vec2 shRel = (xz - (uBoatPos + vec2(0.04, 0.06))) * vec2(1.05, 3.1);
        float shMask = smoothstep(1.30, 0.18, length(shRel));
        col = mix(col, vec3(0.04, 0.13, 0.22), shMask * 0.62);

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
  reflector.material.uniforms.uOceanNormalMap.value = oceanNormalMap;

  return reflector;
}
