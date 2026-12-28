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
import { createOrigamiBoat } from './scene/boat.js';
import { createWaterPlane } from './scene/water.js';
import { createCameraRig } from './scene/cameraRig.js';
import { createBoatBuoyancy, getWaveHeight } from './scene/waves.js';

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

// === Lighting (preserved identically from locked frame) ===
const sunLight = new THREE.DirectionalLight(0xfff6ee, 2.48);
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

const boat = createOrigamiBoat();
scene.add(boat);

const buoyancy = createBoatBuoyancy(boat, BOAT_CONFIG);

const water = createWaterPlane(noiseTexture, oceanNormalMap, {
  width: Math.min(1920, Math.floor(window.innerWidth * dpr)),
  height: Math.min(1080, Math.floor(window.innerHeight * dpr)),
});
scene.add(water);

const cameraRig = createCameraRig(window.innerWidth / window.innerHeight);

// === Post-Processing HDR Bloom Pipeline (high threshold so only sunlit water glints bloom!) ===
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
  0.38, // clearly visible cinematic sun-glint bloom
  0.62, // soft halo radius
  0.88, // catches bright sunlit wave glints cleanly
);
composer.addPass(bloomPass);

const outputPass = new OutputPass();
composer.addPass(outputPass);

// Live comparison effect states (wired to UI toggles + window.PAPER_TIDE.setEffects)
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

// Live HUD + Toggles
const hudPos = document.getElementById('cam-pos');
const hudTarget = document.getElementById('cam-target');
const hudDist = document.getElementById('cam-dist');
const hudAngles = document.getElementById('cam-angles');
const hudFov = document.getElementById('cam-fov');
const hudFovVal = document.getElementById('cam-fov-val');
const hudReset = document.getElementById('cam-reset');
const hudCopy = document.getElementById('cam-copy');

const togNormals = document.getElementById('tog-normals');
const togBloom = document.getElementById('tog-bloom');
const togSheen = document.getElementById('tog-sheen');

function bindToggle(el, key) {
  if (!el) return;
  el.checked = effects[key];
  el.addEventListener('change', () => {
    effects[key] = el.checked;
    applyEffects();
    renderFrame();
  });
}
bindToggle(togNormals, 'normals');
bindToggle(togBloom, 'bloom');
bindToggle(togSheen, 'sheen');

const _offset = new THREE.Vector3();
function fmt(n) {
  return Number(n).toFixed(2);
}

function updateCamHud() {
  if (!hudPos) return;
  const p = cameraRig.camera.position;
  const t = controls.target;
  _offset.subVectors(p, t);
  const dist = _offset.length();
  const az = THREE.MathUtils.radToDeg(Math.atan2(_offset.x, _offset.z));
  const el = THREE.MathUtils.radToDeg(Math.asin(THREE.MathUtils.clamp(_offset.y / Math.max(dist, 0.0001), -1, 1)));

  hudPos.textContent = `${fmt(p.x)}, ${fmt(p.y)}, ${fmt(p.z)}`;
  hudTarget.textContent = `${fmt(t.x)}, ${fmt(t.y)}, ${fmt(t.z)}`;
  hudDist.textContent = fmt(dist);
  hudAngles.textContent = `az ${az.toFixed(1)}° · el ${el.toFixed(1)}°`;
  if (hudFovVal) hudFovVal.textContent = `${cameraRig.camera.fov.toFixed(1)}°`;
  if (hudFov && document.activeElement !== hudFov) {
    hudFov.value = String(cameraRig.camera.fov);
  }
}

if (hudFov) {
  hudFov.addEventListener('input', () => {
    cameraRig.camera.fov = Number(hudFov.value);
    cameraRig.camera.updateProjectionMatrix();
    updateCamHud();
  });
}

if (hudReset) {
  hudReset.addEventListener('click', () => {
    cameraRig.applyPreset('hero');
    controls.target.copy(cameraRig.target);
    controls.update();
    updateCamHud();
  });
}

if (hudCopy) {
  hudCopy.addEventListener('click', async () => {
    const p = cameraRig.camera.position;
    const t = controls.target;
    const payload = JSON.stringify({
      fov: +cameraRig.camera.fov.toFixed(2),
      position: [+p.x.toFixed(3), +p.y.toFixed(3), +p.z.toFixed(3)],
      target: [+t.x.toFixed(3), +t.y.toFixed(3), +t.z.toFixed(3)],
      effects: { ...effects },
    }, null, 2);
    try {
      await navigator.clipboard.writeText(payload);
      hudCopy.textContent = 'Copied!';
      setTimeout(() => { hudCopy.textContent = 'Copy Coords'; }, 1200);
    } catch {
      console.log('CAMERA_COORDS', payload);
    }
  });
}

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
updateCamHud();

const forcedTimeParam = params.get('t');
let manualTime = forcedTimeParam !== null ? Number(forcedTimeParam) : null;
let elapsedTime = manualTime !== null ? manualTime : 0.0;
let lastTimestamp = performance.now();

function syncScene(time, delta, snap = false) {
  water.material.uniforms.uTime.value = time;
  water.material.uniforms.uBoatPos.value.set(boat.position.x, boat.position.z);
  driftingClouds.update(time);
  if (snap) {
    buoyancy.snap(time);
  } else {
    buoyancy.update(time, delta);
  }
}

function renderFrame() {
  composer.render();
}

syncScene(elapsedTime, 0, true);
renderFrame();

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

  if (manualTime === null) {
    elapsedTime += delta;
    syncScene(elapsedTime, delta, false);
  } else {
    syncScene(manualTime, 0, true);
  }
  controls.update();
  cameraRig.position.copy(cameraRig.camera.position);
  cameraRig.target.copy(controls.target);
  updateCamHud();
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
  renderFrame();
});

window.PAPER_TIDE = {
  ready: isReady,
  scene,
  renderer,
  composer,
  bloomPass,
  cameraRig,
  controls,
  boat,
  water,
  skyDome,
  driftingClouds,
  buoyancy,
  effects,
  getWaveHeight,
  renderFrame,
  setEffects(partial) {
    Object.assign(effects, partial);
    if (togNormals) togNormals.checked = effects.normals;
    if (togBloom) togBloom.checked = effects.bloom;
    if (togSheen) togSheen.checked = effects.sheen;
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
    updateCamHud();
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
