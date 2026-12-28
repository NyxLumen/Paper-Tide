import * as THREE from 'three';

/**
 * Shared lighting, atmospheric palette, and camera presets for Paper Tide.
 * Round 12 visual reset:
 *   - Painted Ghibli/Shinkai 2D sky-and-cumulus texture mapped onto the 3D sky dome
 *   - Sleeker 3/4 origami boat angled away toward upper-left matching ref.jpg
 *   - Soft warm off-white (#F2F4F7) boat highlights & cool slate-blue (#5C738A) shadows
 *   - Clean glassy mirror water with organic falloff ripples & liquid cloud ribbons
 */

// Upper-left sun direction (front-left) matching ref.jpg
export const SUN_DIRECTION = new THREE.Vector3(-0.72, 0.50, 0.48).normalize();

export const PALETTE = {
  skyZenith: 0x3a7ca3,
  skyHorizon: 0xafc6d0,

  // Paper boat shading & shadows (explicitly calibrated to prompt values!)
  paperBase: 0xf2f4f7,
  shadowSlate: 0x5c738a,

  // Glossy mirror water deepening toward rich serene marine blue at bottom foreground
  waterDeep: 0x113654,
  waterMid: 0x3b779b,
  waterHorizon: 0xafc6d0,
  fogColor: 0xafc6d0,
};

/**
 * Named camera rig presets.
 * Hero camera frames the horizon near ~51.5% down, boat in lower-middle third (~64%),
 * leaving wide glassy water below for the long rippling white cloud reflection.
 */
export const CAMERA_PRESETS = {
  hero: {
    name: 'hero',
    fov: 30,
    position: new THREE.Vector3(1.611, 1.05, 5.327),
    target: new THREE.Vector3(0.016, 0.752, -0.002),
  },
  front34: {
    name: 'front34',
    fov: 36,
    position: new THREE.Vector3(2.2, 0.86, 3.85),
    target: new THREE.Vector3(0, 0.36, 0),
  },
  sideClose: {
    name: 'sideClose',
    fov: 34,
    position: new THREE.Vector3(3.15, 0.72, 1.78),
    target: new THREE.Vector3(0.03, 0.38, 0),
  },
  rear34: {
    name: 'rear34',
    fov: 36,
    position: new THREE.Vector3(-2.85, 0.96, -3.35),
    target: new THREE.Vector3(0, 0.35, 0),
  },
};

export const BOAT_CONFIG = {
  // Slightly submerged waterline so hull meets its reflection cleanly with zero floating gap
  position: new THREE.Vector3(0, -0.042, 0),
  // Boat length runs along local X (-X = left bow, +X = right stern).
  // Negative Y yaw (-0.56 rad / ~-32°) swings left bow AWAY to back-left (-Z)
  // and right stern CLOSER to front-right (+Z), revealing the inner folded pocket.
  rotationY: -0.56,
  // Subtle buoyant tilt on X and Z (~3.4° / ~3.1°) so boat feels alive in water
  rotationX: 0.06,
  rotationZ: -0.055,
  // ~18% smaller than previous 0.62 for delicate monumental scale
  scale: 0.51,
};
