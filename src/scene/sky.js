import * as THREE from 'three';
import { PALETTE } from './constants.js';

/**
 * Curved 3D sky dome (radius 900) mapped with the hand-painted Ghibli/Shinkai
 * sky-and-cumulus texture (`/sky-cumulus.jpg`) across the front panoramic arc,
 * seamlessly fading around 360° into matching cerulean gradient + horizon mist
 * (#afc6d0) so Pass 2 camera orbits never reveal a seam or hard edge.
 *
 * Returns { mesh, ready } where `ready` resolves once the sky texture is loaded.
 */
export function createSkyDome() {
  const geometry = new THREE.SphereGeometry(900, 64, 48);

  const loader = new THREE.TextureLoader();
  let resolveReady;
  const ready = new Promise((res) => { resolveReady = res; });

  const texture = loader.load(
    '/sky-cumulus.jpg',
    (tex) => {
      tex.needsUpdate = true;
      resolveReady(tex);
    },
    undefined,
    () => resolveReady(null),
  );
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.MirroredRepeatWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = false;

  const uniforms = {
    uSkyTex: { value: texture },
    uHorizon: { value: new THREE.Color(PALETTE.skyHorizon) },
    uZenithLeft: { value: new THREE.Color(0x639bb7) },
    uZenithRight: { value: new THREE.Color(0x4183a8) },
    uMidSky: { value: new THREE.Color(0x6ea3be) },
    // Match exact hero camera view azimuth: atan2(target.x - pos.x, -(target.z - pos.z))
    uCenterAz: { value: Math.atan2(0 - 2.738, -(0 - 9.097)) },
    uHalfArc: { value: 0.50 },
    uVMax: { value: 0.235 },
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
    uniform vec3 uZenithLeft;
    uniform vec3 uZenithRight;
    uniform vec3 uMidSky;
    uniform float uCenterAz;
    uniform float uHalfArc;
    uniform float uVMax;

    void main() {
      vec3 rd = normalize(vWorldDir);

      // Wrap azimuth cleanly around the hero camera's exact view direction (uCenterAz)
      // so the towering painted cumulus stays centered right behind the boat!
      float rawAz = atan(rd.x, -rd.z) - uCenterAz;
      float az = mod(rawAz + 3.14159265, 6.28318530) - 3.14159265;
      float u = az / (2.0 * uHalfArc) + 0.5;

      // Vertical mapping matched to fov=30° so the cloud peak frames cleanly right below "PAPER TIDE"
      float v = clamp(rd.y / uVMax, 0.0, 1.0);

      // Use mirrored repeat cleanly outside front arc so orbiting 360° has ZERO hard vertical seam
      vec3 painted = texture2D(uSkyTex, vec2(u, v)).rgb;

      // Seamless cerulean gradient matching top edge of sky-cumulus.jpg behind "PAPER TIDE"
      float h = clamp(rd.y, 0.0, 1.0);
      float lr = clamp(az * 0.8 + 0.5, 0.0, 1.0);
      vec3 topGrad = mix(uZenithLeft, uZenithRight, lr);
      vec3 bgGrad = mix(uHorizon, uMidSky, smoothstep(0.0, 0.14, h));
      bgGrad = mix(bgGrad, topGrad, smoothstep(0.11, 0.34, h));

      // Blend smoothly into pure cerulean gradient above painted top & behind camera
      float frontFade = 1.0 - smoothstep(uHalfArc * 0.88, uHalfArc * 1.42, abs(az));
      float topFade = 1.0 - smoothstep(uVMax * 0.86, uVMax * 1.06, rd.y);
      vec3 col = mix(bgGrad, painted, frontFade * topFade);

      // Soft atmospheric horizon mist melting sky seamlessly into the 3D water plane
      float mist = exp(-max(rd.y, 0.0) * 28.0);
      col = mix(col, uHorizon, mist * 0.58);

      // Below horizon: mirror horizon mist smoothly so grazing reflections never see a seam
      if (rd.y < 0.0) {
        col = mix(uHorizon, uMidSky * 0.88, clamp(-rd.y * 5.0, 0.0, 1.0));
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
