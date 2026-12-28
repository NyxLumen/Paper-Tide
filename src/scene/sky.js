import * as THREE from 'three';
import { PALETTE, SUN_DIRECTION } from './constants.js';

/**
 * Seamless 360° curved sky dome (radius 900) mapped with the stitched
 * painterly horizon panorama (`/sky-360.jpg`, 4096×640).
 *
 * - Hero cumulus tower sits dead-center at u = 0.5, aligned with the
 *   hero camera's exact view azimuth (`uCenterAz`).
 * - Above the panorama belt top (`uVMax`), blends smoothly into the
 *   matching cerulean zenith gradient (`#337aa4` fading gently deeper
 *   overhead) with zero horizontal seam.
 * - Below the horizon (`rd.y < 0`), melts cleanly into `#afc6d0` mist
 *   so grazing water reflections never see a seam.
 *
 * Returns { mesh, ready } where `ready` resolves once the texture loads.
 */
export function createSkyDome() {
  const geometry = new THREE.SphereGeometry(900, 64, 48);

  const loader = new THREE.TextureLoader();
  let resolveReady;
  const ready = new Promise((res) => { resolveReady = res; });

  const texture = loader.load(
    '/sky-360.jpg',
    (tex) => {
      tex.needsUpdate = true;
      resolveReady(tex);
    },
    undefined,
    () => resolveReady(null),
  );
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = false;

  const uniforms = {
    uSkyTex: { value: texture },
    uHorizon: { value: new THREE.Color(PALETTE.skyHorizon) },
    uMistBand: { value: new THREE.Color(0xbfd2da) },
    uSunDir: { value: SUN_DIRECTION.clone() },
    // Exact measured top edge mean of /sky-360.jpg (#337aa4)
    uBeltTop: { value: new THREE.Color(0x337aa4) },
    uZenith: { value: new THREE.Color(0x28678f) },
    // Match exact hero camera view azimuth: atan2(target.x - pos.x, -(target.z - pos.z))
    uCenterAz: { value: Math.atan2(0 - 2.738, -(0 - 9.097)) },
    // Vertical span of the 360° horizon belt (radians -> sin(el))
    // Tall monumental proportions so clouds tower upward across the full 360° horizon.
    uVMax: { value: 0.37 },
    // Ocean -> desert atmospheric warmth morph + live sky tuning sliders
    uDesertProgress: { value: 0.0 },
    uSkyWarmth: { value: 1.0 },
    uHorizonHaze: { value: 1.0 },
  };

  const vertexShader = /* glsl */ `
    varying vec3 vWorldDir;

    void main() {
      vec4 worldPos = modelMatrix * vec4(position, 1.0);
      vWorldDir = normalize(worldPos.xyz);
      gl_Position = projectionMatrix * viewMatrix * worldPos;
    }
  `;

  const fragmentShader = /* glsl */ `
    precision highp float;

    varying vec3 vWorldDir;

    uniform sampler2D uSkyTex;
    uniform vec3 uHorizon;
    uniform vec3 uMistBand;
    uniform vec3 uSunDir;
    uniform vec3 uBeltTop;
    uniform vec3 uZenith;
    uniform float uCenterAz;
    uniform float uVMax;
    uniform float uDesertProgress;
    uniform float uSkyWarmth;
    uniform float uHorizonHaze;

    const float PI = 3.14159265359;

    // Precomputed linear-space desert sky targets (zero per-pixel pow() cost)
    // Cloud tops: golden-ivory / sunlit cream (#FFF1D6 / #F3DFC1)
    const vec3 D_CLOUD_TOP    = vec3(1.000, 0.879, 0.672); // #FFF1D6
    const vec3 D_CLOUD_CREAM  = vec3(0.896, 0.737, 0.533); // #F3DFC1
    // Cloud undersides / mid-shadows: warm taupe-grey (#A89D8E / #8B847A)
    const vec3 D_CLOUD_MID    = vec3(0.391, 0.337, 0.270); // #A89D8E
    const vec3 D_CLOUD_SHADOW = vec3(0.258, 0.231, 0.195); // #8B847A
    // Open sky gaps: muted dusty pale sky-blue (#9BB6C2 / #B4C8D0)
    const vec3 D_SKY_BLUE_LO  = vec3(0.328, 0.468, 0.539); // #9BB6C2
    const vec3 D_SKY_BLUE_HI  = vec3(0.456, 0.578, 0.631); // #B4C8D0
    // Warm oat-cream horizon haze matched exactly to distant dune fog in water.js
    const vec3 D_MIST         = vec3(0.681, 0.595, 0.456);

    void main() {
      vec3 rd = normalize(vWorldDir);

      // Map full 360° azimuth seamlessly with hero cloud centered at u = 0.5
      float u = fract((atan(rd.x, -rd.z) - uCenterAz) / (2.0 * PI) + 0.5);

      // Map elevation into the horizon belt [0, uVMax]
      float v = clamp(rd.y / uVMax, 0.0, 1.0);
      vec3 painted = texture2D(uSkyTex, vec2(u, v)).rgb;

      // Seamless cerulean zenith gradient matching the exact top edge of /sky-360.jpg
      float zT = smoothstep(uVMax * 0.78, 0.62, rd.y);
      vec3 zenithGrad = mix(uBeltTop, uZenith, zT);

      // Feather top of the painted belt into the zenith gradient with zero hard seam
      float topFade = 1.0 - smoothstep(uVMax * 0.76, uVMax * 1.02, rd.y);
      vec3 col = mix(zenithGrad, painted, topFade);

      // Soft lower cumulus base fade toward pale aerial mist (#bfd2da) for distant depth
      float cloudBaseFade = (1.0 - smoothstep(0.0, 0.12, v)) * smoothstep(0.0, 0.015, rd.y);
      col = mix(col, uMistBand, cloudBaseFade * 0.42);

      // Subtle warm-cream Mie solar glow aligned with SUN_DIRECTION tying sky, boat, and sea together
      float sunDot = max(dot(rd, normalize(uSunDir)), 0.0);
      float mieGlow = pow(sunDot, 5.5) * 0.14 + pow(sunDot, 22.0) * 0.16;
      col += vec3(1.0, 0.94, 0.84) * mieGlow * smoothstep(-0.04, 0.12, rd.y);

      // Soft atmospheric aerial perspective band erasing any hard sea-to-sky seam line
      float bandMist = exp(-abs(rd.y) * 20.0);
      vec3 seamMist = mix(uHorizon, uMistBand, 0.55);
      col = mix(col, seamMist, bandMist * 0.64);

      // Below horizon: mirror horizon mist smoothly so grazing reflections stay seamless
      if (rd.y < 0.0) {
        col = mix(seamMist, uBeltTop * 0.72, clamp(-rd.y * 4.5, 0.0, 1.0));
      }

      // === Selective Desert Sky Grading (keeps cloud 3D volume & blue sky gaps alive) ===
      if (uDesertProgress > 0.001) {
        float dp = uDesertProgress;
        float lum = dot(col, vec3(0.299, 0.587, 0.114));

        // Separate open blue sky gaps from neutral/bright clouds using blue dominance
        // so shadows on clouds aren't accidentally misclassified as sky!
        float blueDominance = col.b - max(col.r, col.g * 0.96);
        float skyGapMask = smoothstep(0.03, 0.22, blueDominance) * smoothstep(0.04, 0.18, rd.y);

        // Preserve sculpted 3D cumulus volume: taupe-grey undersides -> sunlit golden-ivory tops
        float cloudT = smoothstep(0.14, 0.88, lum);
        float highlightT = smoothstep(0.56, 0.96, lum);
        vec3 cloudShaded = mix(D_CLOUD_SHADOW, D_CLOUD_MID, smoothstep(0.0, 0.48, cloudT));
        cloudShaded = mix(cloudShaded, D_CLOUD_CREAM, smoothstep(0.38, 0.82, cloudT));
        cloudShaded = mix(cloudShaded, D_CLOUD_TOP, highlightT * clamp(0.65 * uSkyWarmth, 0.0, 1.0));

        // Subtle golden-cream sunlit lift on bright cloud rims & solar side
        float sunGlow = pow(sunDot, 3.5) * 0.12 * smoothstep(0.05, 0.45, lum);
        cloudShaded += D_CLOUD_TOP * (highlightT * 0.11 + sunGlow) * uSkyWarmth;

        // Open sky gaps keep muted dusty pale sky-blue instead of turning beige
        vec3 dustyBlue = mix(D_SKY_BLUE_HI, D_SKY_BLUE_LO, smoothstep(0.12, 0.62, rd.y));

        // Blend original painted texture detail with the graded tones so crisp cloud edges remain intact
        vec3 graded = mix(cloudShaded, dustyBlue, skyGapMask);
        float warmthMix = clamp(dp * (0.58 + 0.34 * uSkyWarmth), 0.0, 0.96);
        vec3 desertSky = mix(col, graded, warmthMix);

        // Narrow low horizon haze band ONLY where distant dunes meet the sky
        // (fades cleanly to 0 above low elevation so clouds above stay crisp and sculpted!)
        float hazeHeight = max(0.045, 0.11 * uHorizonHaze);
        float lowMist = (1.0 - smoothstep(0.0, hazeHeight, max(rd.y, 0.0))) * clamp(0.88 * uHorizonHaze, 0.0, 1.0);
        if (rd.y < 0.0) {
          lowMist = 1.0;
        }
        desertSky = mix(desertSky, D_MIST, lowMist * dp);

        col = mix(col, desertSky, dp);
      }

      gl_FragColor = vec4(col, 1.0);
      #include <colorspace_fragment>
    }
  `;

  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader,
    fragmentShader,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
  });

  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'SkyDome';
  mesh.frustumCulled = false;
  return { mesh, ready };
}
