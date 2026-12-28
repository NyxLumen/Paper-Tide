import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import './style.css';
import { BOAT_CONFIG, PALETTE, SUN_DIRECTION } from './scene/constants.js';
import { createNoiseTexture, createOceanNormalMap } from './scene/noise.js';
import { createSkyDome } from './scene/sky.js';
import { createDriftingClouds } from './scene/driftingClouds.js';
import { createAtmosphereLife } from './scene/atmosphere.js';
import { createFilmicPass } from './scene/filmicPass.js';
import { createOrigamiBoat } from './scene/boat.js';
import { createWaterPlane } from './scene/water.js';
import { createCameraRig } from './scene/cameraRig.js';
import { createBoatBuoyancy, getWaveHeight } from './scene/waves.js';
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

// === Post-Processing Pipeline: HDR Bloom -> Output (ACES + sRGB) -> Filmic Grade & Subtle Vignette ===
const composerRT = new THREE.WebGLRenderTarget(
  Math.floor(window.innerWidth * dpr),
  Math.floor(window.innerHeight * dpr),
  { type: THREE.HalfFloatType, samples: 0 },
);
const composer = new EffectComposer(renderer, composerRT);
const renderPass = new RenderPass(scene, cameraRig.camera);
composer.addPass(renderPass);

const bloomPass = new UnrealBloomPass(
  new THREE.Vector2(window.innerWidth, window.innerHeight),
  0.38,
  0.62,
  0.88,
);
composer.addPass(bloomPass);

const outputPass = new OutputPass();
composer.addPass(outputPass);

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

// Interactive OrbitControls
const controls = new OrbitControls(cameraRig.camera, renderer.domElement);
controls.target.copy(cameraRig.target);
controls.enableDamping = true;
controls.dampingFactor = 0.06;
controls.enablePan = true;
controls.minDistance = 1.2;
controls.maxDistance = 40;
controls.maxPolarAngle = Math.PI * 0.65;
controls.update();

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
let lastTimestamp = performance.now();
let prevBoatY = boat.position.y;
let smoothedMotion = 0.0;

function syncScene(time, delta, snap = false) {
  if (snap) {
    buoyancy.snap(time);
    prevBoatY = boat.position.y;
    smoothedMotion = 0.0;
  } else {
    buoyancy.update(time, delta);
    const dy = Math.abs(boat.position.y - prevBoatY) / Math.max(delta, 0.001);
    prevBoatY = boat.position.y;
    const mAlpha = 1.0 - Math.exp(-Math.min(delta, 0.05) * 4.5);
    smoothedMotion += (Math.min(dy * 2.2, 1.0) - smoothedMotion) * mAlpha;
  }

  // Exact live waterline height under the boat so Reflector mirrors right across the hull seam!
  const waterlineY = buoyancy.state.y - BOAT_CONFIG.position.y;
  water.position.y = waterlineY;
  water.material.uniforms.uReflPlaneY.value = waterlineY;
  water.material.uniforms.uTime.value = time;
  water.material.uniforms.uBoatPos.value.set(boat.position.x, boat.position.z);
  water.material.uniforms.uBoatMotion.value = smoothedMotion;

  // Sync dynamic wet-edge waterline wicking on the paper boat shader
  if (boat.userData.wetUniforms) {
    boat.userData.wetUniforms.uWaterY.value = waterlineY;
  }

  driftingClouds.update(time);
  atmosphere.update(time);
}

function renderFrame() {
  // Temporarily shift camera slightly along its local right/up axes for smooth 3D parallax
  const cam = cameraRig.camera;
  const applyParallax = parallaxEnabled && (Math.abs(pointerCurrent.x) > 0.0005 || Math.abs(pointerCurrent.y) > 0.0005);

  if (applyParallax) {
    _savedCamPos.copy(cam.position);
    cam.getWorldDirection(_camForward);
    _camRight.crossVectors(_camForward, _worldUp).normalize();
    _camUp.crossVectors(_camRight, _camForward).normalize();
    cam.position.addScaledVector(_camRight, pointerCurrent.x * 0.28);
    cam.position.addScaledVector(_camUp, pointerCurrent.y * 0.14);
    cam.updateMatrixWorld();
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

syncScene(elapsedTime, 0, true);
renderFrame();

const debugParam = params.get('debug');
const showDebug = debugParam === '1' || (params.get('ui') !== '0' && debugParam !== '0');
const cameraDebug = createCameraDebugPanel({
  cameraRig,
  controls,
  initialOpen: debugParam !== '0',
  onParallaxChange(enabled) {
    parallaxEnabled = enabled;
    if (!enabled) {
      pointerCurrent.set(0, 0);
    }
    renderFrame();
  },
  onUpdate: renderFrame,
});
cameraDebug.setVisible(showDebug);

let isReady = false;
Promise.all([skyReady, driftingClouds.ready]).then(() => {
  isReady = true;
  window.PAPER_TIDE.ready = true;
  syncScene(elapsedTime, 0, true);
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
    syncScene(elapsedTime, delta, false);
  } else {
    syncScene(manualTime, 0, true);
  }

  controls.update();
  cameraRig.position.copy(cameraRig.camera.position);
  cameraRig.target.copy(controls.target);
  cameraDebug.sync();
  renderFrame();
}
rafId = requestAnimationFrame(animate);

window.addEventListener('resize', () => {
  const w = window.innerWidth;
  const h = window.innerHeight;
  cameraRig.resize(w, h);
  renderer.setSize(w, h);
  composer.setSize(w, h);
  bloomPass.resolution.set(w, h);
  resizeBirdsCanvas();
  renderFrame();
});

window.PAPER_TIDE = {
  ready: isReady,
  scene,
  renderer,
  composer,
  bloomPass,
  filmicPass,
  cameraRig,
  cameraDebug,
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
