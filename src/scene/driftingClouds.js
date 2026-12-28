import * as THREE from 'three';
import { PALETTE, SUN_DIRECTION } from './constants.js';

/**
 * 6 subtle, layered painterly cloud cards distributed around the 360° horizon
 * at varying distances (210–380) to give gentle atmospheric drift and real
 * depth parallax when the camera orbits or moves.
 *
 * Uses a ShaderMaterial with the EXACT same selective desert cloud grading
 * as sky.js so floating clouds blend seamlessly in both ocean and desert modes
 * (no muddy multiply tint against the warm sunlit sky dome!).
 *
 * Returns { group, ready, update(time, desertProgress, skyWarmth, horizonHaze) }.
 */
export function createDriftingClouds() {
  const group = new THREE.Group();
  group.name = 'DriftingClouds';

  const loader = new THREE.TextureLoader();
  const sources = ['/cloud-drift-1.png', '/cloud-drift-2.png', '/cloud-drift-3.png'];
  const textures = [];
  const loadPromises = sources.map(
    (url) =>
      new Promise((resolve) => {
        const tex = loader.load(
          url,
          (loaded) => {
            loaded.needsUpdate = true;
            resolve(loaded);
          },
          undefined,
          () => resolve(null),
        );
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.minFilter = THREE.LinearFilter;
        tex.magFilter = THREE.LinearFilter;
        tex.generateMipmaps = false;
        textures.push(tex);
      }),
  );

  // Align relative to hero camera view azimuth so front-flank cards frame the hero cloud gracefully
  const centerAz = Math.atan2(0 - 2.738, -(0 - 9.097));

  // { texIndex, azOffset (rad from hero center), radius, y, width, height, opacity, speed (rad/s), haze }
  const specs = [
    // Subtle soft wisps framing the flanks without crowding the hero cumulus tower
    { texIndex: 1, azOffset: -0.52, radius: 290, y: 36, width: 92, height: 46, opacity: 0.42, speed: 0.0038, haze: 0.22 },
    { texIndex: 0, azOffset: 0.56, radius: 320, y: 38, width: 100, height: 52, opacity: 0.40, speed: 0.0032, haze: 0.24 },
    // Left side horizon (soft parallax on orbit)
    { texIndex: 2, azOffset: -1.42, radius: 245, y: 30, width: 94, height: 47, opacity: 0.50, speed: 0.0048, haze: 0.18 },
    // Right side horizon
    { texIndex: 1, azOffset: 1.48, radius: 225, y: 27, width: 86, height: 43, opacity: 0.48, speed: 0.0052, haze: 0.16 },
    // Rear-left horizon
    { texIndex: 0, azOffset: -2.42, radius: 300, y: 36, width: 106, height: 56, opacity: 0.46, speed: 0.0036, haze: 0.22 },
    // Rear-right horizon
    { texIndex: 2, azOffset: 2.50, radius: 350, y: 42, width: 116, height: 58, opacity: 0.38, speed: 0.0030, haze: 0.28 },
  ];

  const vertexShader = /* glsl */ `
    varying vec2 vUv;
    varying vec3 vWorldDir;
    void main() {
      vUv = uv;
      vec4 worldPos = modelMatrix * vec4(position, 1.0);
      vWorldDir = normalize(worldPos.xyz);
      gl_Position = projectionMatrix * viewMatrix * worldPos;
    }
  `;

  const fragmentShader = /* glsl */ `
    precision highp float;

    varying vec2 vUv;
    varying vec3 vWorldDir;

    uniform sampler2D uMap;
    uniform vec3 uOceanColor;
    uniform float uOpacity;
    uniform vec3 uSunDir;
    uniform float uDesertProgress;
    uniform float uSkyWarmth;
    uniform float uHorizonHaze;

    // Exact same linear-space cloud constants as sky.js for seamless matching!
    const vec3 D_CLOUD_TOP    = vec3(1.000, 0.879, 0.672); // #FFF1D6
    const vec3 D_CLOUD_CREAM  = vec3(0.896, 0.737, 0.533); // #F3DFC1
    const vec3 D_CLOUD_MID    = vec3(0.391, 0.337, 0.270); // #A89D8E
    const vec3 D_CLOUD_SHADOW = vec3(0.258, 0.231, 0.195); // #8B847A
    const vec3 D_MIST         = vec3(0.681, 0.595, 0.456);

    void main() {
      vec4 texel = texture2D(uMap, vUv);
      float alpha = texel.a * uOpacity;
      if (alpha < 0.004) discard;

      // Exact ocean-mode look when uDesertProgress == 0
      vec3 col = texel.rgb * uOceanColor;

      if (uDesertProgress > 0.001) {
        float dp = uDesertProgress;
        vec3 rd = normalize(vWorldDir);
        float lum = dot(texel.rgb, vec3(0.299, 0.587, 0.114));

        // Exact same luminance-preserving grading as sky.js (zero muddy multiply!)
        float cloudT = smoothstep(0.14, 0.88, lum);
        float highlightT = smoothstep(0.56, 0.96, lum);
        vec3 cloudShaded = mix(D_CLOUD_SHADOW, D_CLOUD_MID, smoothstep(0.0, 0.48, cloudT));
        cloudShaded = mix(cloudShaded, D_CLOUD_CREAM, smoothstep(0.38, 0.82, cloudT));
        cloudShaded = mix(cloudShaded, D_CLOUD_TOP, highlightT * clamp(0.65 * uSkyWarmth, 0.0, 1.0));

        float sunDot = max(dot(rd, normalize(uSunDir)), 0.0);
        float sunGlow = pow(sunDot, 3.5) * 0.12 * smoothstep(0.05, 0.45, lum);
        cloudShaded += D_CLOUD_TOP * (highlightT * 0.11 + sunGlow) * uSkyWarmth;

        float warmthMix = clamp(dp * (0.58 + 0.34 * uSkyWarmth), 0.0, 0.96);
        vec3 desertCloud = mix(col, cloudShaded, warmthMix);

        // Match sky.js low horizon mist band so bases dissolve seamlessly into the desert haze
        float hazeHeight = max(0.045, 0.11 * uHorizonHaze);
        float lowMist = (1.0 - smoothstep(0.0, hazeHeight, max(rd.y, 0.0))) * clamp(0.88 * uHorizonHaze, 0.0, 1.0);
        desertCloud = mix(desertCloud, D_MIST, lowMist * dp);

        col = mix(col, desertCloud, dp);
      }

      gl_FragColor = vec4(col, alpha);
      #include <colorspace_fragment>
    }
  `;

  const hazeColor = new THREE.Color(PALETTE.skyHorizon);
  const items = specs.map((spec, idx) => {
    const geom = new THREE.PlaneGeometry(spec.width, spec.height);
    const oceanColor = new THREE.Color(0xffffff).lerp(hazeColor, spec.haze);
    const uniforms = {
      uMap: { value: textures[spec.texIndex] },
      uOceanColor: { value: oceanColor },
      uOpacity: { value: spec.opacity },
      uSunDir: { value: SUN_DIRECTION.clone() },
      uDesertProgress: { value: 0.0 },
      uSkyWarmth: { value: 1.0 },
      uHorizonHaze: { value: 1.0 },
    };
    const mat = new THREE.ShaderMaterial({
      uniforms,
      vertexShader,
      fragmentShader,
      transparent: true,
      depthWrite: false,
      fog: false,
      side: THREE.DoubleSide,
    });
    const mesh = new THREE.Mesh(geom, mat);
    mesh.name = `DriftingCloud_${idx + 1}`;
    mesh.renderOrder = 1;
    group.add(mesh);

    return {
      mesh,
      uniforms,
      baseAz: centerAz + spec.azOffset,
      radius: spec.radius,
      baseY: spec.y,
      speed: spec.speed,
    };
  });

  function update(time, desertProgress = 0.0, skyWarmth = 1.0, horizonHaze = 1.0) {
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      const az = it.baseAz + time * it.speed;
      // Forward is (sin(az), 0, -cos(az)), matching sky.js atan(rd.x, -rd.z)
      const x = Math.sin(az) * it.radius;
      const z = -Math.cos(az) * it.radius;
      it.mesh.position.set(x, it.baseY, z);
      it.mesh.lookAt(0, it.baseY, 0);

      it.uniforms.uDesertProgress.value = desertProgress;
      it.uniforms.uSkyWarmth.value = skyWarmth;
      it.uniforms.uHorizonHaze.value = horizonHaze;
    }
  }

  update(0);

  const ready = Promise.all(loadPromises);
  return { group, ready, update };
}
