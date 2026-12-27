import * as THREE from 'three';
import { CAMERA_PRESETS } from './constants.js';

/**
 * Named camera rig ready for Pass 2 GSAP ScrollTrigger animations.
 * Pass 1 remains locked at `hero` (scroll = 0), while exposing a clean API
 * to switch presets deterministically for visual verification or scroll tweening.
 */
export function createCameraRig(aspect) {
  const hero = CAMERA_PRESETS.hero;
  const camera = new THREE.PerspectiveCamera(hero.fov, aspect, 0.1, 1800);

  const rig = {
    name: 'HeroCameraRig',
    camera,
    position: hero.position.clone(),
    target: hero.target.clone(),
    presets: CAMERA_PRESETS,

    applyPreset(presetName) {
      const preset = CAMERA_PRESETS[presetName];
      if (!preset) return;
      this.position.copy(preset.position);
      this.target.copy(preset.target);
      this.camera.fov = preset.fov;
      this.camera.updateProjectionMatrix();
      this.sync();
    },

    setState(pos, target, fov) {
      this.position.set(pos.x, pos.y, pos.z);
      this.target.set(target.x, target.y, target.z);
      if (fov !== undefined) {
        this.camera.fov = fov;
        this.camera.updateProjectionMatrix();
      }
      this.sync();
    },

    sync() {
      this.camera.position.copy(this.position);
      this.camera.lookAt(this.target);
    },

    resize(width, height) {
      this.camera.aspect = width / height;
      this.camera.updateProjectionMatrix();
    },
  };

  rig.sync();
  return rig;
}
