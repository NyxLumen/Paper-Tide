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
    // Ocean -> desert atmospheric warmth morph
    uDesertProgress: { value: 0.0 },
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

    const float PI = 3.14159265359;

    // Precomputed linear-space desert sky constants (zero per-pixel pow() cost)
    const vec3 D_CLOUD_LO = vec3(0.612, 0.531, 0.401);
    const vec3 D_CLOUD_HI = vec3(0.893, 0.793, 0.612);
    const vec3 D_SKY_LO   = vec3(0.375, 0.501, 0.547);
    const vec3 D_SKY_HI   = vec3(0.486, 0.612, 0.646);
    const vec3 D_MIST     = vec3(0.681, 0.595, 0.456);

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

      // === Desert atmospheric warmth morph (matching desert.png) ===
      if (uDesertProgress > 0.001) {
        float lum = dot(col, vec3(0.299, 0.587, 0.114));
        float cloudMask = smoothstep(0.42, 0.78, lum);
        vec3 warmCloud = mix(D_CLOUD_LO, D_CLOUD_HI, smoothstep(0.48, 0.95, lum));
        vec3 dustySky = mix(D_SKY_LO, D_SKY_HI, smoothstep(0.18, 0.65, rd.y));
        vec3 desertSky = mix(dustySky, warmCloud, cloudMask * 0.86);
        desertSky = mix(desertSky, D_MIST, exp(-abs(rd.y) * 16.0) * 0.58);
        col = mix(col, desertSky, uDesertProgress * 0.84);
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
