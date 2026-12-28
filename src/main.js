import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { SMAAPass } from 'three/examples/jsm/postprocessing/SMAAPass.js';
import './style.css';
import { BOAT_CONFIG, PALETTE, SUN_DIRECTION } from './scene/constants.js';
import { createNoiseTexture, createOceanNormalMap } from './scene/noise.js';
import { createSkyDome } from './scene/sky.js';
import { createDriftingClouds } from './scene/driftingClouds.js';
import { createAtmosphereLife } from './scene/atmosphere.js';
import { createFilmicPass } from './scene/filmicPass.js';
import { createDoFPass } from './scene/dofPass.js';
import { createScrollCameraController } from './scene/scrollCamera.js';
import { createSandDustSystem } from './scene/sandDust.js';
import { createOrigamiBoat } from './scene/boat.js';
import { createWaterPlane } from './scene/water.js';
import { createCameraRig } from './scene/cameraRig.js';
import { createBoatBuoyancy, getWaveHeight } from './scene/waves.js';
import { createDevControls } from './ui/devControls.js';
import { createCameraDebugPanel } from './ui/cameraDebug.js';

const container = document.getElementById('canvas-wrap');

const renderer = new THREE.WebGLRenderer({
  antialias: true,
  powerPreference: 'high-performance',
  preserveDrawingBuffer: true,
});
const dpr = Math.min(window.devicePixelRatio || 1, 2);
renderer.setPixelRatio(dpr);
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
container.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(PALETTE.skyHorizon);
scene.fog = new THREE.FogExp2(PALETTE.fogColor, 0.0008);

// === Lighting ===
const sunLight = new THREE.DirectionalLight(0xfff1e2, 2.74);
sunLight.position.copy(SUN_DIRECTION).multiplyScalar(32);
sunLight.castShadow = true;
sunLight.shadow.mapSize.set(2048, 2048);
sunLight.shadow.camera.near = 1;
sunLight.shadow.camera.far = 80;
sunLight.shadow.camera.left = -5;
sunLight.shadow.camera.right = 5;
sunLight.shadow.camera.top = 5;
sunLight.shadow.camera.bottom = -5;
sunLight.shadow.bias = -0.0004;
sunLight.shadow.normalBias = 0.02;
scene.add(sunLight);

const hemiLight = new THREE.HemisphereLight(0xb6d6e9, 0x5c738a, 1.38);
scene.add(hemiLight);

const coolFill = new THREE.DirectionalLight(0x5c738a, 0.92);
coolFill.position.set(18, 9, 12);
scene.add(coolFill);

const bounceLight = new THREE.DirectionalLight(0xf2f4f7, 0.52);
bounceLight.position.set(-16, 4, -8);
scene.add(bounceLight);

const noiseTexture = createNoiseTexture(256);
const oceanNormalMap = createOceanNormalMap(512, renderer.capabilities.getMaxAnisotropy());

const { mesh: skyDome, ready: skyReady } = createSkyDome();
scene.add(skyDome);

const driftingClouds = createDriftingClouds();
scene.add(driftingClouds.group);

const atmosphere = createAtmosphereLife();
scene.add(atmosphere.group);

const sandDust = createSandDustSystem();
scene.add(sandDust.group);

const birdsCanvas = document.getElementById('birds-overlay');
const birdsCtx = birdsCanvas ? birdsCanvas.getContext('2d') : null;
function resizeBirdsCanvas() {
  if (!birdsCanvas || !birdsCtx) return;
  birdsCanvas.width = Math.floor(window.innerWidth * dpr);
  birdsCanvas.height = Math.floor(window.innerHeight * dpr);
}
resizeBirdsCanvas();

const boat = createOrigamiBoat();
scene.add(boat);

const buoyancy = createBoatBuoyancy(boat, BOAT_CONFIG);

const water = createWaterPlane(noiseTexture, oceanNormalMap, {
  width: Math.min(1920, Math.floor(window.innerWidth * dpr)),
  height: Math.min(1080, Math.floor(window.innerHeight * dpr)),
});
scene.add(water);

const cameraRig = createCameraRig(window.innerWidth / window.innerHeight);

// === Post-Processing Pipeline: Render -> Dynamic DoF (HDR) -> Bloom -> Output (ACES + sRGB) -> Filmic Grade ===
const rtWidth = Math.floor(window.innerWidth * dpr);
const rtHeight = Math.floor(window.innerHeight * dpr);
const depthTexture = new THREE.DepthTexture(rtWidth, rtHeight, THREE.UnsignedIntType);
const composerRT = new THREE.WebGLRenderTarget(
  rtWidth,
  rtHeight,
  {
    type: THREE.HalfFloatType,
    samples: 0,
    depthTexture,
  },
);
const composer = new EffectComposer(renderer, composerRT);
const renderPass = new RenderPass(scene, cameraRig.camera);
composer.addPass(renderPass);

const dofPass = createDoFPass({
  depthTexture,
  camera: cameraRig.camera,
  resolution: new THREE.Vector2(rtWidth, rtHeight),
});
composer.addPass(dofPass);

const bloomPass = new UnrealBloomPass(
  new THREE.Vector2(window.innerWidth, window.innerHeight),
  0.38,
  0.62,
  0.88,
);
composer.addPass(bloomPass);

const outputPass = new OutputPass();
composer.addPass(outputPass);

const smaaPass = new SMAAPass(rtWidth, rtHeight);
composer.addPass(smaaPass);

const filmicPass = createFilmicPass();
composer.addPass(filmicPass);

// Approved water settings baked on (still toggleable via window.PAPER_TIDE.setEffects)
const effects = {
  normals: true,
  bloom: true,
  sheen: true,
};

function applyEffects() {
  const u = water.material.uniforms;
  u.uUseNormals.value = effects.normals ? 1.0 : 0.0;
  u.uUseFoam.value = 0.0;
  u.uUseSheen.value = effects.sheen ? 1.0 : 0.0;
  u.uUseGlints.value = effects.bloom ? 1.0 : 0.0;
  bloomPass.enabled = effects.bloom;
}
applyEffects();

// Interactive OrbitControls (disabled by default; toggle in Dev Controls to inspect)
const controls = new OrbitControls(cameraRig.camera, renderer.domElement);
controls.target.copy(cameraRig.target);
controls.enableDamping = true;
controls.dampingFactor = 0.06;
controls.enablePan = true;
controls.minDistance = 1.0;
controls.maxDistance = 40;
controls.maxPolarAngle = Math.PI * 0.65;
controls.enabled = false;
controls.update();

const heroUiEl = document.getElementById('hero-ui');
const scrollCamera = createScrollCameraController({
  camera: cameraRig.camera,
  heroUiEl,
});
scrollCamera.attach(renderer.domElement);

let dofEnabled = true;

// === Gentle Mouse Parallax (offset applied purely during render so OrbitControls never drifts) ===
let parallaxEnabled = true;
const pointerTarget = new THREE.Vector2(0, 0);
const pointerCurrent = new THREE.Vector2(0, 0);
const _savedCamPos = new THREE.Vector3();
const _camForward = new THREE.Vector3();
const _camRight = new THREE.Vector3();
const _camUp = new THREE.Vector3();
const _worldUp = new THREE.Vector3(0, 1, 0);

window.addEventListener('pointermove', (ev) => {
  const nx = (ev.clientX / Math.max(window.innerWidth, 1)) * 2 - 1;
  const ny = (ev.clientY / Math.max(window.innerHeight, 1)) * 2 - 1;
  pointerTarget.set(nx, -ny);
});

window.addEventListener('pointerleave', () => {
  pointerTarget.set(0, 0);
});

const params = new URLSearchParams(window.location.search);
const presetParam = params.get('preset');
if (presetParam && cameraRig.presets[presetParam]) {
  cameraRig.applyPreset(presetParam);
  controls.target.copy(cameraRig.target);
  controls.update();
}
if (params.get('ui') === '0') {
  const ui = document.getElementById('hero-ui');
  if (ui) ui.style.display = 'none';
}

const forcedTimeParam = params.get('t');
let manualTime = forcedTimeParam !== null ? Number(forcedTimeParam) : null;
let elapsedTime = manualTime !== null ? manualTime : 0.0;
// True wave freeze: accumulate waveTime += delta * waveSpeed so waves NEVER rewind!
let waveTime = elapsedTime;
let waveSpeed = 1.0;
let lastTimestamp = performance.now();
let prevBoatY = boat.position.y;
let smoothedMotion = 0.0;

const _oceanSunColor = new THREE.Color(0xfff1e2);
const _desertSunColor = new THREE.Color(0xffebd0);
const _oceanHemiGround = new THREE.Color(0x5c738a);
const _desertHemiGround = new THREE.Color(0x9c8c73);
const _oceanFogColor = new THREE.Color(PALETTE.fogColor);
const _desertFogColor = new THREE.Color(0xddd2be);

const desertState = {
  override: false,
  overrideValue: 0.0,
  sandRippleStrength: 1.0,
  sandGrain: 1.0,
  dustOpacity: 1.0,
  skyWarmth: 1.0,
  horizonHaze: 1.0,
};

function getActiveDesertProgress() {
  if (desertState.override) return desertState.overrideValue;
  return scrollCamera.getDesertProgress();
}

function applyDesertAtmosphere(dp) {
  if (skyDome.material.uniforms) {
    const su = skyDome.material.uniforms;
    if (su.uDesertProgress) su.uDesertProgress.value = dp;
    if (su.uSkyWarmth) su.uSkyWarmth.value = desertState.skyWarmth;
    if (su.uHorizonHaze) su.uHorizonHaze.value = desertState.horizonHaze;
  }
  const wu = water.material.uniforms;
  if (wu.uDesertProgress) wu.uDesertProgress.value = dp;
  if (wu.uSandRippleStrength) wu.uSandRippleStrength.value = desertState.sandRippleStrength;
  if (wu.uSandGrain) wu.uSandGrain.value = desertState.sandGrain;
  if (boat.userData.wetUniforms && boat.userData.wetUniforms.uDesertProgress) {
    boat.userData.wetUniforms.uDesertProgress.value = dp;
  }
  sunLight.color.copy(_oceanSunColor).lerp(_desertSunColor, dp);
  hemiLight.groundColor.copy(_oceanHemiGround).lerp(_desertHemiGround, dp);
  scene.fog.color.copy(_oceanFogColor).lerp(_desertFogColor, dp);
}

function syncScene(animTime, wTime, delta, snap = false) {
  const dp = getActiveDesertProgress();
  applyDesertAtmosphere(dp);

  if (snap) {
    buoyancy.snap(wTime);
    prevBoatY = boat.position.y;
    smoothedMotion = 0.0;
  } else {
    buoyancy.update(wTime, delta);
    const dy = Math.abs(boat.position.y - prevBoatY) / Math.max(delta, 0.001);
    prevBoatY = boat.position.y;
    const mAlpha = 1.0 - Math.exp(-Math.min(delta, 0.05) * 4.5);
    smoothedMotion += (Math.min(dy * 2.2, 1.0) - smoothedMotion) * mAlpha;
  }

  // Slight settling offset so the paper keel nestles cleanly into the frozen dune crest
  const sandSettleY = -0.022 * dp;
  const waterlineY = buoyancy.state.y - BOAT_CONFIG.position.y;
  boat.position.y = buoyancy.state.y + sandSettleY;

  water.position.y = waterlineY;
  water.material.uniforms.uReflPlaneY.value = waterlineY;
  water.material.uniforms.uTime.value = wTime;
  water.material.uniforms.uBoatPos.value.set(boat.position.x, boat.position.z);
  water.material.uniforms.uBoatMotion.value = smoothedMotion;

  // Sync dynamic wet-edge / sandy dust waterline band on the paper boat shader
  if (boat.userData.wetUniforms) {
    boat.userData.wetUniforms.uWaterY.value = waterlineY;
  }

  driftingClouds.update(animTime, dp, desertState.skyWarmth, desertState.horizonHaze);
  atmosphere.update(animTime);
  sandDust.update(animTime, dp, desertState.dustOpacity);
}

function renderFrame() {
  // Temporarily shift camera slightly along its local right/up axes for smooth 3D parallax
  // (full parallax at Hero view, gently fades out for steady close-up & OrbitControls)
  const cam = cameraRig.camera;
  const p = scrollCamera.getProgress();
  // Keep gentle mouse parallax active across the whole scroll path (slightly tighter close-up)
  const parallaxScale = scrollCamera.isOrbitMode() ? 0 : 1.0 - p * 0.45;
  const applyParallax =
    parallaxEnabled &&
    parallaxScale > 0.001 &&
    (Math.abs(pointerCurrent.x) > 0.0005 || Math.abs(pointerCurrent.y) > 0.0005);

  if (applyParallax) {
    _savedCamPos.copy(cam.position);
    cam.getWorldDirection(_camForward);
    _camRight.crossVectors(_camForward, _worldUp).normalize();
    _camUp.crossVectors(_camRight, _camForward).normalize();
    cam.position.addScaledVector(_camRight, pointerCurrent.x * 0.28 * parallaxScale);
    cam.position.addScaledVector(_camUp, pointerCurrent.y * 0.14 * parallaxScale);
    cam.updateMatrixWorld();
  }

  // Dynamic Depth of Field:
  //   0.00 -> split: exact preserved Hero -> Side Close-Up ramp
  //   split -> 1.00: hold subtle softening on distant dunes & clouds while boat + near ripples stay crisp
  const split = scrollCamera.getSplit();
  let dofStrength = 0.0;
  if (p <= split) {
    const u = p / split;
    const dofT = Math.max(0, Math.min(1, (u - 0.15) / 0.85));
    dofStrength = dofT * dofT * (3 - 2 * dofT);
  } else {
    const v = (p - split) / (1.0 - split);
    dofStrength = 1.0 - v * 0.22;
  }
  // View-space Z distance to the boat's visual center so off-center thirds framing keeps the entire boat sharp
  cam.getWorldDirection(_camForward);
  const boatCenterY = boat.position.y + 0.28;
  const viewDist =
    (boat.position.x - cam.position.x) * _camForward.x +
    (boatCenterY - cam.position.y) * _camForward.y +
    (boat.position.z - cam.position.z) * _camForward.z;
  dofPass.uniforms.uFocusDistance.value = Math.max(0.5, viewDist);
  dofPass.uniforms.uStrength.value = dofEnabled ? dofStrength : 0.0;
  // Always ensure DoF samples the active readBuffer depthTexture
  if (composer.readBuffer && composer.readBuffer.depthTexture) {
    dofPass.uniforms.tDepth.value = composer.readBuffer.depthTexture;
  }

  composer.render();

  // Render live 3D-projected seabird flocks OVER the red PAPER TIDE headline for real depth!
  if (birdsCtx && birdsCanvas) {
    atmosphere.renderOverlay(birdsCtx, birdsCanvas.width, birdsCanvas.height, cam);
  }

  if (applyParallax) {
    cam.position.copy(_savedCamPos);
    cam.updateMatrixWorld();
  }
}

syncScene(elapsedTime, waveTime, 0, true);
scrollCamera.update(0, waveTime, boat.position.y, true);
renderFrame();

const cameraDebug = createCameraDebugPanel({
  cameraRig,
  controls,
  initialOpen: true,
  onParallaxChange(enabled) {
    parallaxEnabled = enabled;
    if (!enabled) {
      pointerCurrent.set(0, 0);
    }
    renderFrame();
  },
  onUpdate: renderFrame,
});
cameraDebug.setVisible(false);

const lookDev = {
  reflectionDistortion: 1.0,
  paperGrain: 0.024,
  creaseAO: 1.0,
  waterlineWear: 1.0,
};

function applyLookDev() {
  const wu = water.material.uniforms;
  if (wu.uReflectionDistortion) wu.uReflectionDistortion.value = lookDev.reflectionDistortion;
  if (wu.uWaterlineWear) wu.uWaterlineWear.value = lookDev.waterlineWear;

  if (boat.userData.material) {
    boat.userData.material.bumpScale = lookDev.paperGrain;
  }
  if (boat.userData.wetUniforms) {
    if (boat.userData.wetUniforms.uCreaseAO) {
      boat.userData.wetUniforms.uCreaseAO.value = lookDev.creaseAO;
    }
    if (boat.userData.wetUniforms.uWaterlineWear) {
      boat.userData.wetUniforms.uWaterlineWear.value = lookDev.waterlineWear;
    }
  }
}
applyLookDev();

const debugParam = params.get('debug');
const showDebug = debugParam === '1' || (params.get('ui') !== '0' && debugParam !== '0');
const devControls = createDevControls({
  initialOpen: debugParam !== '0',
  initialDofEnabled: dofEnabled,
  initialParallaxEnabled: parallaxEnabled,
  initialIdleOrbitEnabled: scrollCamera.isIdleOrbitEnabled(),
  lookDev,
  desertState,
  onProgressScrub(value) {
    scrollCamera.setProgress(value, true);
    if (!scrollCamera.isOrbitMode()) {
      scrollCamera.update(0, waveTime, boat.position.y, true);
    }
    syncScene(elapsedTime, waveTime, 0, true);
    renderFrame();
  },
  onOrbitToggle(enabled) {
    scrollCamera.setOrbitMode(enabled);
    controls.enabled = enabled;
    if (enabled) {
      controls.target.copy(scrollCamera.getLookAt());
      controls.update();
      cameraDebug.setVisible(showDebug);
      cameraDebug.setOpen(true);
      cameraDebug.sync(true);
    } else {
      cameraDebug.setVisible(false);
      scrollCamera.update(0, waveTime, boat.position.y, true);
    }
    renderFrame();
  },
  onDofToggle(enabled) {
    dofEnabled = enabled;
    renderFrame();
  },
  onParallaxToggle(enabled) {
    parallaxEnabled = enabled;
    if (!enabled) {
      pointerCurrent.set(0, 0);
    }
    renderFrame();
  },
  onIdleOrbitToggle(enabled) {
    scrollCamera.setIdleOrbitEnabled(enabled);
    renderFrame();
  },
  onLookDevChange() {
    applyLookDev();
    renderFrame();
  },
  onDesertChange() {
    syncScene(elapsedTime, waveTime, 0, true);
    renderFrame();
  },
});
devControls.setVisible(showDebug);

let isReady = false;
Promise.all([skyReady, driftingClouds.ready]).then(() => {
  isReady = true;
  window.PAPER_TIDE.ready = true;
  syncScene(elapsedTime, waveTime, 0, true);
  renderFrame();
});

let rafId = 0;
function animate(now) {
  rafId = requestAnimationFrame(animate);
  const delta = Math.min((now - lastTimestamp) * 0.001, 0.05);
  lastTimestamp = now;

  const pAlpha = 1.0 - Math.exp(-delta * 3.2);
  pointerCurrent.lerp(pointerTarget, pAlpha);

  if (manualTime === null) {
    elapsedTime += delta;
    // True wave freeze: lerp waveSpeed smoothly from 1.0 -> 0.0 as uDesertProgress goes 0.0 -> 0.5
    const dp = getActiveDesertProgress();
    const t = Math.max(0, Math.min(1, dp / 0.5));
    const targetWaveSpeed = 1.0 - t * t * (3.0 - 2.0 * t);
    const wsAlpha = 1.0 - Math.exp(-delta * 4.5);
    waveSpeed += (targetWaveSpeed - waveSpeed) * wsAlpha;
    if (waveSpeed < 0.001 && targetWaveSpeed === 0) waveSpeed = 0;
    waveTime += delta * waveSpeed;
    syncScene(elapsedTime, waveTime, delta, false);
  } else {
    syncScene(manualTime, manualTime, 0, true);
  }

  if (scrollCamera.isOrbitMode()) {
    controls.update();
    cameraRig.position.copy(cameraRig.camera.position);
    cameraRig.target.copy(controls.target);
    scrollCamera.update(delta, waveTime, boat.position.y, false);
    cameraDebug.sync();
    devControls.update({
      progress: scrollCamera.getProgress(),
      position: cameraRig.camera.position,
      lookAt: controls.target,
    });
  } else {
    const camState = scrollCamera.update(delta, waveTime, boat.position.y, false);
    cameraRig.position.copy(camState.position);
    cameraRig.target.copy(camState.target);
    controls.target.copy(camState.target);
    devControls.update({
      progress: camState.progress,
      position: cameraRig.camera.position,
      lookAt: camState.target,
    });
  }
  renderFrame();
}
rafId = requestAnimationFrame(animate);

window.addEventListener('resize', () => {
  const w = window.innerWidth;
  const h = window.innerHeight;
  cameraRig.resize(w, h);
  renderer.setSize(w, h);
  composer.setSize(w, h);
  dofPass.uniforms.uResolution.value.set(Math.floor(w * dpr), Math.floor(h * dpr));
  bloomPass.resolution.set(w, h);
  smaaPass.setSize(Math.floor(w * dpr), Math.floor(h * dpr));
  resizeBirdsCanvas();
  renderFrame();
});

window.PAPER_TIDE = {
  ready: isReady,
  scene,
  renderer,
  composer,
  dofPass,
  bloomPass,
  smaaPass,
  filmicPass,
  cameraRig,
  scrollCamera,
  devControls,
  controls,
  boat,
  water,
  skyDome,
  driftingClouds,
  atmosphere,
  buoyancy,
  effects,
  getWaveHeight,
  renderFrame,
  setEffects(partial) {
    Object.assign(effects, partial);
    applyEffects();
    renderFrame();
  },
  setTime(t) {
    manualTime = t;
    elapsedTime = t;
    syncScene(t, 0, true);
    renderFrame();
  },
  resumeTime() {
    manualTime = null;
    lastTimestamp = performance.now();
  },
  setPreset(name) {
    cameraRig.applyPreset(name);
    controls.target.copy(cameraRig.target);
    controls.update();
    renderFrame();
  },
  setUI(visible) {
    const ui = document.getElementById('hero-ui');
    if (ui) ui.style.display = visible ? '' : 'none';
  },
  stop() {
    cancelAnimationFrame(rafId);
  },
};
