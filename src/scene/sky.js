import * as THREE from 'three';
import { PALETTE } from './constants.js';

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
    // Exact measured top edge mean of /sky-360.jpg (#337aa4)
    uBeltTop: { value: new THREE.Color(0x337aa4) },
    uZenith: { value: new THREE.Color(0x28678f) },
    // Match exact hero camera view azimuth: atan2(target.x - pos.x, -(target.z - pos.z))
    uCenterAz: { value: Math.atan2(0 - 2.738, -(0 - 9.097)) },
    // Vertical span of the 360° horizon belt (radians -> sin(el))
    // Tall monumental proportions so clouds tower upward across the full 360° horizon.
    uVMax: { value: 0.37 },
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
    uniform vec3 uBeltTop;
    uniform vec3 uZenith;
    uniform float uCenterAz;
    uniform float uVMax;

    const float PI = 3.14159265359;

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

      // Soft atmospheric horizon mist melting sky seamlessly into the 3D water plane
      float mist = exp(-max(rd.y, 0.0) * 28.0);
      col = mix(col, uHorizon, mist * 0.52);

      // Below horizon: mirror horizon mist smoothly so grazing reflections stay seamless
      if (rd.y < 0.0) {
        col = mix(uHorizon, uBeltTop * 0.72, clamp(-rd.y * 4.5, 0.0, 1.0));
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
