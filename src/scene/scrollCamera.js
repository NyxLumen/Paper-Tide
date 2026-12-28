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
 * Extended 3-beat scroll-driven CatmullRomCurve3 camera path:
 *   0.00 -> Exact locked wide Hero view (CAMERA_PRESETS.hero)
 *   0.025..0.175 -> Fade out "PAPER TIDE" title and scroll cue
 *   0.00..0.50 -> Exact preserved Hero -> Side Close-Up move & DoF ramp
 *   0.50..1.00 -> Pull slightly back & higher so the boat sits perched on a
 *                 foreground dune crest with rolling ridges & wide horizon behind
 */
export function createScrollCameraController({ camera, heroUiEl }) {
  const hero = CAMERA_PRESETS.hero;

  const closeup = {
    fov: 22,
    position: new THREE.Vector3(-2.202, 0.837, 3.544),
    target: new THREE.Vector3(0.025, 0.325, 0.003),
  };

  const desert = {
    fov: 28,
    position: new THREE.Vector3(-2.48, 1.34, 4.92),
    target: new THREE.Vector3(0.04, 0.30, -0.32),
  };

  // Beat 1 -> Beat 2 splines (0.00 -> 0.50): exact preserved path
  const positionCurve1 = new THREE.CatmullRomCurve3(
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

  const targetCurve1 = new THREE.CatmullRomCurve3(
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

  // Beat 2 -> Beat 3 splines (0.50 -> 1.00): smooth pullback onto desert ridge
  const positionCurve2 = new THREE.CatmullRomCurve3(
    [
      closeup.position.clone(),
      new THREE.Vector3(-2.30, 1.02, 4.02),
      new THREE.Vector3(-2.41, 1.21, 4.52),
      desert.position.clone(),
    ],
    false,
    'catmullrom',
    0.5,
  );

  const targetCurve2 = new THREE.CatmullRomCurve3(
    [
      closeup.target.clone(),
      new THREE.Vector3(0.03, 0.32, -0.10),
      new THREE.Vector3(0.036, 0.31, -0.22),
      desert.target.clone(),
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
    // Remap original 0.05..0.35 onto 0.00..0.50 => 0.025..0.175
    const localP = p / 0.5;
    if (localP <= 0.05) {
      heroUiEl.style.opacity = '';
      heroUiEl.style.pointerEvents = '';
      return;
    }
    const fade = 1.0 - smoothstep(0.05, 0.35, localP);
    heroUiEl.style.opacity = fade.toFixed(4);
    heroUiEl.style.pointerEvents = 'none';
  }

  function update(delta, waveTime, boatY, snap = false) {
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
        desertProgress: smoothstep(0.55, 0.95, progress),
        position: camera.position,
        target: _target,
      };
    }

    // Exact Hero lock at progress = 0.0
    let targetFov = hero.fov;
    if (progress <= 0.00001) {
      _pos.copy(hero.position);
      _target.copy(hero.target);
      targetFov = hero.fov;
    } else if (progress <= 0.5) {
      const u = progress / 0.5;
      positionCurve1.getPoint(u, _pos);
      targetCurve1.getPoint(u, _target);
      targetFov = hero.fov + (closeup.fov - hero.fov) * smoothstep(0.0, 1.0, u);

      const trackWeight = smoothstep(0.35, 1.0, u);
      _pos.y += dampedBoatDeltaY * trackWeight * 0.85;
      _target.y += dampedBoatDeltaY * trackWeight * 0.55;
    } else {
      const v = (progress - 0.5) / 0.5;
      positionCurve2.getPoint(v, _pos);
      targetCurve2.getPoint(v, _target);
      targetFov = closeup.fov + (desert.fov - closeup.fov) * smoothstep(0.0, 1.0, v);

      // Keep vertical boat tracking gently locked through pullback
      const trackWeight = 1.0 - smoothstep(0.25, 0.95, v) * 0.45;
      _pos.y += dampedBoatDeltaY * trackWeight * 0.85;
      _target.y += dampedBoatDeltaY * trackWeight * 0.55;
    }

    if (progress > 0.00001) {
      // Softly clamp camera above the live wave/dune crest at (x, z) so surface never clips the lens
      const waveY = getWaveHeight(_pos.x, _pos.z, waveTime);
      const minClearY = waveY + 0.16;
      _pos.y = softClampMin(_pos.y, minClearY, 0.08);
    }

    camera.position.copy(_pos);
    camera.lookAt(_target);

    if (Math.abs(camera.fov - targetFov) > 0.0001) {
      camera.fov = targetFov;
      camera.updateProjectionMatrix();
    }

    return {
      progress,
      desertProgress: smoothstep(0.55, 0.95, progress),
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
    targetProgress = Math.max(0, Math.min(1, targetProgress + dy * 0.00052));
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
    targetProgress = Math.max(0, Math.min(1, targetProgress + dy * 0.0018));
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
    positionCurve: positionCurve1,
    targetCurve: targetCurve1,
    positionCurve2,
    targetCurve2,
    attach,
    update,
    getProgress: () => progress,
    getDesertProgress: () => smoothstep(0.55, 0.95, progress),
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
