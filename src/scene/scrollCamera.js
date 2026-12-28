import * as THREE from 'three';
import { BOAT_CONFIG, CAMERA_PRESETS } from './constants.js';
import { getWaveHeight } from './waves.js';

function smoothstep(edge0, edge1, x) {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * Smooth lower-bound clamp so wave crests never clip the camera lens.
 */
function softClampMin(value, minValue, knee = 0.08) {
  const diff = value - minValue;
  if (diff >= knee) return value;
  if (diff <= -knee) return minValue + knee * 0.25;
  const t = (diff + knee) / (2 * knee);
  const blended = minValue + knee * 0.25 + (value - minValue) * t;
  return Math.max(minValue, blended);
}

/**
 * Scroll-driven CatmullRomCurve3 camera path:
 *   0.0 -> Exact locked wide Hero view (CAMERA_PRESETS.hero)
 *   0.05..0.35 -> Fade out "PAPER TIDE" title and scroll cue
 *   1.0 -> Low side-profile close-up beside the paper boat, framed on the left third
 *          so open sky and water breathe on the right.
 */
export function createScrollCameraController({ camera, heroUiEl }) {
  const hero = CAMERA_PRESETS.hero;

  const closeup = {
    fov: 22,
    position: new THREE.Vector3(-2.202, 0.837, 3.544),
    target: new THREE.Vector3(0.025, 0.325, 0.003),
  };

  // Dual splines: camera.position and camera.lookAt
  const positionCurve = new THREE.CatmullRomCurve3(
    [
      hero.position.clone(),
      new THREE.Vector3(0.62, 1.02, 4.98),
      new THREE.Vector3(-0.92, 0.92, 4.26),
      closeup.position.clone(),
    ],
    false,
    'catmullrom',
    0.5,
  );

  const targetCurve = new THREE.CatmullRomCurve3(
    [
      hero.target.clone(),
      new THREE.Vector3(0.02, 0.62, 0.0),
      new THREE.Vector3(0.023, 0.44, 0.002),
      closeup.target.clone(),
    ],
    false,
    'catmullrom',
    0.5,
  );

  const _pos = new THREE.Vector3();
  const _target = new THREE.Vector3();

  let targetProgress = 0.0;
  let progress = 0.0;
  let dampedBoatDeltaY = 0.0;
  let orbitMode = false;

  const baseBoatY = BOAT_CONFIG.position.y;

  function applyHeroFade(p) {
    if (!heroUiEl) return;
    if (p <= 0.05) {
      heroUiEl.style.opacity = '';
      heroUiEl.style.pointerEvents = '';
      return;
    }
    const fade = 1.0 - smoothstep(0.05, 0.35, p);
    heroUiEl.style.opacity = fade.toFixed(4);
    heroUiEl.style.pointerEvents = 'none';
  }

  function update(delta, time, boatY, snap = false) {
    if (snap) {
      progress = targetProgress;
      dampedBoatDeltaY = boatY - baseBoatY;
    } else {
      const pAlpha = 1.0 - Math.exp(-Math.min(delta, 0.05) * 5.2);
      progress += (targetProgress - progress) * pAlpha;
      if (Math.abs(targetProgress - progress) < 0.0001) {
        progress = targetProgress;
      }

      // Heavily damped vertical tracking so close-up follows swells without bouncing the horizon
      const bAlpha = 1.0 - Math.exp(-Math.min(delta, 0.05) * 1.15);
      const rawDeltaY = boatY - baseBoatY;
      dampedBoatDeltaY += (rawDeltaY - dampedBoatDeltaY) * bAlpha;
    }

    applyHeroFade(progress);

    if (orbitMode) {
      return {
        progress,
        position: camera.position,
        target: _target,
      };
    }

    // Exact Hero lock at progress = 0.0
    if (progress <= 0.00001) {
      _pos.copy(hero.position);
      _target.copy(hero.target);
    } else {
      positionCurve.getPoint(progress, _pos);
      targetCurve.getPoint(progress, _target);

      // Blend damped boat vertical tracking smoothly into the close-up
      const trackWeight = smoothstep(0.35, 1.0, progress);
      _pos.y += dampedBoatDeltaY * trackWeight * 0.85;
      _target.y += dampedBoatDeltaY * trackWeight * 0.55;

      // Softly clamp camera above the live wave crest at (x, z) so water never clips the lens
      const waveY = getWaveHeight(_pos.x, _pos.z, time);
      const minClearY = waveY + 0.16;
      _pos.y = softClampMin(_pos.y, minClearY, 0.08);
    }

    camera.position.copy(_pos);
    camera.lookAt(_target);

    const targetFov = progress <= 0.00001
      ? hero.fov
      : hero.fov + (closeup.fov - hero.fov) * smoothstep(0.0, 1.0, progress);

    if (Math.abs(camera.fov - targetFov) > 0.0001) {
      camera.fov = targetFov;
      camera.updateProjectionMatrix();
    }

    return {
      progress,
      position: _pos,
      target: _target,
    };
  }

  function onWheel(e) {
    if (orbitMode) return;
    let dy = e.deltaY;
    if (e.deltaMode === 1) dy *= 32;
    else if (e.deltaMode === 2) dy *= window.innerHeight;
    if (Math.abs(dy) < 0.1) return;

    e.preventDefault();
    targetProgress = Math.max(0, Math.min(1, targetProgress + dy * 0.00068));
  }

  let touchStartY = null;
  function onTouchStart(e) {
    if (orbitMode || e.touches.length !== 1) return;
    touchStartY = e.touches[0].clientY;
  }
  function onTouchMove(e) {
    if (orbitMode || touchStartY === null || e.touches.length !== 1) return;
    const y = e.touches[0].clientY;
    const dy = touchStartY - y;
    touchStartY = y;
    if (Math.abs(dy) < 0.5) return;
    e.preventDefault();
    targetProgress = Math.max(0, Math.min(1, targetProgress + dy * 0.0022));
  }
  function onTouchEnd() {
    touchStartY = null;
  }

  function attach(domElement) {
    domElement.addEventListener('wheel', onWheel, { passive: false });
    domElement.addEventListener('touchstart', onTouchStart, { passive: true });
    domElement.addEventListener('touchmove', onTouchMove, { passive: false });
    domElement.addEventListener('touchend', onTouchEnd, { passive: true });
    return () => {
      domElement.removeEventListener('wheel', onWheel);
      domElement.removeEventListener('touchstart', onTouchStart);
      domElement.removeEventListener('touchmove', onTouchMove);
      domElement.removeEventListener('touchend', onTouchEnd);
    };
  }

  return {
    positionCurve,
    targetCurve,
    attach,
    update,
    getProgress: () => progress,
    getTargetProgress: () => targetProgress,
    setProgress(p, immediate = false) {
      const clamped = Math.max(0, Math.min(1, Number(p) || 0));
      targetProgress = clamped;
      if (immediate) progress = clamped;
    },
    setOrbitMode(enabled) {
      orbitMode = Boolean(enabled);
    },
    isOrbitMode: () => orbitMode,
    getLookAt: () => _target,
  };
}
