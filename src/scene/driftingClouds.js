import * as THREE from 'three';
import { PALETTE } from './constants.js';

/**
 * 6 subtle, layered painterly cloud cards distributed around the 360° horizon
 * at varying distances (210–380) to give gentle atmospheric drift and real
 * depth parallax when the camera orbits or moves.
 *
 * - Pure alpha-feathered planes (zero raymarching, zero perf hit).
 * - Leaves the central hero cumulus tower unobstructed.
 * - Faces inward toward the scene origin so silhouettes stay clean from any angle.
 *
 * Returns { group, ready, update(time) }.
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

  const hazeColor = new THREE.Color(PALETTE.skyHorizon);
  const items = specs.map((spec, idx) => {
    const geom = new THREE.PlaneGeometry(spec.width, spec.height);
    const mat = new THREE.MeshBasicMaterial({
      map: textures[spec.texIndex],
      color: new THREE.Color(0xffffff).lerp(hazeColor, spec.haze),
      transparent: true,
      opacity: spec.opacity,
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
      baseAz: centerAz + spec.azOffset,
      radius: spec.radius,
      baseY: spec.y,
      speed: spec.speed,
    };
  });

  function update(time) {
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      const az = it.baseAz + time * it.speed;
      // Forward is (sin(az), 0, -cos(az)), matching sky.js atan(rd.x, -rd.z)
      const x = Math.sin(az) * it.radius;
      const z = -Math.cos(az) * it.radius;
      it.mesh.position.set(x, it.baseY, z);
      it.mesh.lookAt(0, it.baseY, 0);
    }
  }

  update(0);

  const ready = Promise.all(loadPromises);
  return { group, ready, update };
}
