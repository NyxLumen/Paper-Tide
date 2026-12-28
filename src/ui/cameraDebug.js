/**
 * Lightweight, zero-dependency camera debug panel for Paper Tide.
 * Syncs bidirectionally with OrbitControls and copies camera settings
 * in the exact CAMERA_PRESETS format used by src/scene/constants.js.
 */

const STYLE_ID = 'paper-tide-camera-debug-styles';

function round3(n) {
  return Number(n.toFixed(3));
}

function round2(n) {
  return Number(n.toFixed(2));
}

function formatSnippet(camera, target, presetName = 'hero') {
  const px = round3(camera.position.x);
  const py = round3(camera.position.y);
  const pz = round3(camera.position.z);
  const tx = round3(target.x);
  const ty = round3(target.y);
  const tz = round3(target.z);
  const fov = round2(camera.fov);

  return [
    `${presetName}: {`,
    `  name: '${presetName}',`,
    `  fov: ${fov},`,
    `  position: new THREE.Vector3(${px}, ${py}, ${pz}),`,
    `  target: new THREE.Vector3(${tx}, ${ty}, ${tz}),`,
    `},`,
  ].join('\n');
}

function formatJSON(camera, target, presetName = 'hero') {
  return JSON.stringify(
    {
      name: presetName,
      fov: round2(camera.fov),
      position: {
        x: round3(camera.position.x),
        y: round3(camera.position.y),
        z: round3(camera.position.z),
      },
      target: {
        x: round3(target.x),
        y: round3(target.y),
        z: round3(target.z),
      },
    },
    null,
    2,
  );
}

async function copyText(text) {
  if (navigator.clipboard && window.isSecureContext) {
    await navigator.clipboard.writeText(text);
    return;
  }
  const textarea = document.createElement('textarea');
  textarea.value = text;
  textarea.setAttribute('readonly', '');
  textarea.style.position = 'fixed';
  textarea.style.top = '-9999px';
  textarea.style.opacity = '0';
  document.body.appendChild(textarea);
  textarea.select();
  const ok = document.execCommand('copy');
  textarea.remove();
  if (!ok) {
    throw new Error('Clipboard copy failed');
  }
}

function injectStyles() {
  if (document.getElementById(STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = `
    .pt-cam-debug {
      position: fixed;
      top: 14px;
      right: 14px;
      z-index: 100;
      width: 268px;
      font-family: 'Inter', -apple-system, BlinkMacSystemFont, sans-serif;
      font-size: 11px;
      color: #f1f5f9;
      user-select: none;
    }

    .pt-cam-debug.is-collapsed {
      width: auto;
    }

    .pt-cam-toggle-pill {
      display: none;
      align-items: center;
      gap: 6px;
      padding: 6px 11px;
      border-radius: 999px;
      border: 1px solid rgba(255, 255, 255, 0.22);
      background: rgba(12, 24, 36, 0.72);
      backdrop-filter: blur(10px);
      -webkit-backdrop-filter: blur(10px);
      color: #f1f5f9;
      font-size: 11px;
      font-weight: 500;
      letter-spacing: 0.04em;
      cursor: pointer;
    }

    .pt-cam-toggle-pill:hover {
      background: rgba(18, 36, 54, 0.88);
    }

    .pt-cam-debug.is-collapsed .pt-cam-toggle-pill {
      display: inline-flex;
    }

    .pt-cam-panel {
      border-radius: 10px;
      border: 1px solid rgba(255, 255, 255, 0.16);
      background: rgba(10, 20, 32, 0.78);
      backdrop-filter: blur(12px);
      -webkit-backdrop-filter: blur(12px);
      box-shadow: 0 12px 32px rgba(0, 0, 0, 0.34);
      overflow: hidden;
    }

    .pt-cam-debug.is-collapsed .pt-cam-panel {
      display: none;
    }

    .pt-cam-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 8px 10px;
      border-bottom: 1px solid rgba(255, 255, 255, 0.1);
    }

    .pt-cam-title {
      font-size: 11px;
      font-weight: 600;
      letter-spacing: 0.06em;
      text-transform: uppercase;
      color: #e2e8f0;
    }

    .pt-cam-hint {
      font-size: 10px;
      color: rgba(226, 232, 240, 0.55);
      margin-left: 6px;
    }

    .pt-cam-close {
      border: none;
      background: transparent;
      color: rgba(226, 232, 240, 0.72);
      font-size: 15px;
      line-height: 1;
      padding: 0 3px;
      cursor: pointer;
    }

    .pt-cam-close:hover {
      color: #fff;
    }

    .pt-cam-body {
      padding: 9px 10px 10px;
      display: flex;
      flex-direction: column;
      gap: 9px;
    }

    .pt-cam-group-label {
      display: flex;
      align-items: center;
      justify-content: space-between;
      font-size: 10px;
      font-weight: 500;
      letter-spacing: 0.05em;
      text-transform: uppercase;
      color: rgba(203, 213, 225, 0.72);
      margin-bottom: 4px;
    }

    .pt-cam-rows {
      display: flex;
      flex-direction: column;
      gap: 4px;
    }

    .pt-cam-row {
      display: grid;
      grid-template-columns: 18px 1fr 56px;
      align-items: center;
      gap: 6px;
    }

    .pt-cam-axis {
      font-size: 10px;
      font-weight: 600;
      color: #94a3b8;
      text-align: center;
    }

    .pt-cam-slider {
      width: 100%;
      accent-color: #58b4e3;
      cursor: pointer;
      height: 14px;
    }

    .pt-cam-num {
      width: 100%;
      padding: 2px 4px;
      border-radius: 4px;
      border: 1px solid rgba(255, 255, 255, 0.14);
      background: rgba(255, 255, 255, 0.07);
      color: #f8fafc;
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      font-size: 10.5px;
      text-align: right;
      user-select: text;
    }

    .pt-cam-num:focus {
      outline: none;
      border-color: #58b4e3;
      background: rgba(255, 255, 255, 0.12);
    }

    .pt-cam-presets {
      display: grid;
      grid-template-columns: repeat(4, 1fr);
      gap: 4px;
    }

    .pt-cam-btn {
      padding: 5px 6px;
      border-radius: 5px;
      border: 1px solid rgba(255, 255, 255, 0.14);
      background: rgba(255, 255, 255, 0.07);
      color: #e2e8f0;
      font-size: 10px;
      font-weight: 500;
      cursor: pointer;
      transition: background 120ms ease, border-color 120ms ease;
    }

    .pt-cam-btn:hover {
      background: rgba(255, 255, 255, 0.16);
      border-color: rgba(255, 255, 255, 0.28);
    }

    .pt-cam-btn.is-primary {
      background: rgba(56, 152, 204, 0.85);
      border-color: rgba(125, 211, 252, 0.45);
      color: #fff;
      font-weight: 600;
      padding: 7px 8px;
      font-size: 11px;
    }

    .pt-cam-btn.is-primary:hover {
      background: rgba(56, 152, 204, 1);
    }

    .pt-cam-btn.is-copied {
      background: rgba(22, 163, 74, 0.9);
      border-color: rgba(134, 239, 172, 0.5);
    }

    .pt-cam-actions {
      display: grid;
      grid-template-columns: 1fr auto;
      gap: 5px;
    }

    .pt-cam-meta {
      display: flex;
      align-items: center;
      justify-content: space-between;
      font-size: 10px;
      color: rgba(203, 213, 225, 0.72);
      padding-top: 2px;
      border-top: 1px solid rgba(255, 255, 255, 0.08);
    }

    .pt-cam-check {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      cursor: pointer;
      color: #cbd5e1;
    }

    .pt-cam-check input {
      accent-color: #58b4e3;
      cursor: pointer;
    }

    .pt-cam-preview {
      margin: 0;
      padding: 6px 7px;
      border-radius: 5px;
      border: 1px solid rgba(255, 255, 255, 0.08);
      background: rgba(0, 0, 0, 0.28);
      color: #cbd5e1;
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      font-size: 9.5px;
      line-height: 1.38;
      white-space: pre;
      overflow-x: auto;
      user-select: text;
    }
  `;
  document.head.appendChild(style);
}

export function createCameraDebugPanel({
  cameraRig,
  controls,
  initialOpen = true,
  onParallaxChange,
  onUpdate,
}) {
  injectStyles();

  const root = document.createElement('aside');
  root.className = initialOpen ? 'pt-cam-debug' : 'pt-cam-debug is-collapsed';
  root.setAttribute('aria-label', 'Camera debug menu');

  // Stop OrbitControls from receiving pointer/wheel/key events inside the panel
  for (const evt of ['pointerdown', 'pointerup', 'wheel', 'mousedown', 'touchstart']) {
    root.addEventListener(evt, (e) => e.stopPropagation());
  }

  const pill = document.createElement('button');
  pill.type = 'button';
  pill.className = 'pt-cam-toggle-pill';
  pill.textContent = 'Camera';

  const panel = document.createElement('div');
  panel.className = 'pt-cam-panel';

  const header = document.createElement('div');
  header.className = 'pt-cam-header';
  const titleWrap = document.createElement('div');
  titleWrap.innerHTML = `<span class="pt-cam-title">Camera</span><span class="pt-cam-hint">[D]</span>`;
  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'pt-cam-close';
  closeBtn.title = 'Collapse (D)';
  closeBtn.textContent = '×';
  header.append(titleWrap, closeBtn);

  const body = document.createElement('div');
  body.className = 'pt-cam-body';

  const inputs = {
    pos: {},
    target: {},
    fov: null,
  };

  function makeAxisRow(label, min, max, step, onChange) {
    const row = document.createElement('div');
    row.className = 'pt-cam-row';

    const axis = document.createElement('span');
    axis.className = 'pt-cam-axis';
    axis.textContent = label;

    const slider = document.createElement('input');
    slider.type = 'range';
    slider.className = 'pt-cam-slider';
    slider.min = String(min);
    slider.max = String(max);
    slider.step = String(step);

    const num = document.createElement('input');
    num.type = 'number';
    num.className = 'pt-cam-num';
    num.step = String(step);

    const emit = (raw) => {
      const val = Number(raw);
      if (!Number.isFinite(val)) return;
      onChange(val);
    };

    slider.addEventListener('input', () => {
      num.value = String(round3(Number(slider.value)));
      emit(slider.value);
    });

    num.addEventListener('input', () => emit(num.value));
    num.addEventListener('keydown', (e) => e.stopPropagation());

    row.append(axis, slider, num);
    return { row, slider, num };
  }

  function applyCameraChange() {
    cameraRig.position.copy(cameraRig.camera.position);
    cameraRig.target.copy(controls.target);
    cameraRig.camera.updateProjectionMatrix();
    controls.update();
    if (onUpdate) onUpdate();
  }

  // Position group
  const posGroup = document.createElement('div');
  const posLabel = document.createElement('div');
  posLabel.className = 'pt-cam-group-label';
  const distSpan = document.createElement('span');
  distSpan.textContent = 'dist: 0.00';
  posLabel.innerHTML = '<span>Position</span>';
  posLabel.appendChild(distSpan);
  const posRows = document.createElement('div');
  posRows.className = 'pt-cam-rows';

  for (const [axis, min, max] of [
    ['X', -25, 25],
    ['Y', -2, 20],
    ['Z', -25, 25],
  ]) {
    const key = axis.toLowerCase();
    const ctrl = makeAxisRow(axis, min, max, 0.01, (val) => {
      cameraRig.camera.position[key] = val;
      applyCameraChange();
    });
    inputs.pos[key] = ctrl;
    posRows.appendChild(ctrl.row);
  }
  posGroup.append(posLabel, posRows);

  // Target group
  const targetGroup = document.createElement('div');
  const targetLabel = document.createElement('div');
  targetLabel.className = 'pt-cam-group-label';
  targetLabel.textContent = 'Target';
  const targetRows = document.createElement('div');
  targetRows.className = 'pt-cam-rows';

  for (const [axis, min, max] of [
    ['X', -10, 10],
    ['Y', -4, 8],
    ['Z', -10, 10],
  ]) {
    const key = axis.toLowerCase();
    const ctrl = makeAxisRow(axis, min, max, 0.01, (val) => {
      controls.target[key] = val;
      applyCameraChange();
    });
    inputs.target[key] = ctrl;
    targetRows.appendChild(ctrl.row);
  }
  targetGroup.append(targetLabel, targetRows);

  // FOV group
  const fovGroup = document.createElement('div');
  const fovLabel = document.createElement('div');
  fovLabel.className = 'pt-cam-group-label';
  fovLabel.textContent = 'Lens';
  const fovCtrl = makeAxisRow('FOV', 10, 90, 0.5, (val) => {
    cameraRig.camera.fov = Math.max(5, Math.min(120, val));
    applyCameraChange();
  });
  inputs.fov = fovCtrl;
  fovGroup.append(fovLabel, fovCtrl.row);

  // Presets
  const presetGroup = document.createElement('div');
  const presetLabel = document.createElement('div');
  presetLabel.className = 'pt-cam-group-label';
  presetLabel.textContent = 'Presets';
  const presetsWrap = document.createElement('div');
  presetsWrap.className = 'pt-cam-presets';
  let activePresetName = 'hero';

  for (const name of Object.keys(cameraRig.presets)) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'pt-cam-btn';
    btn.textContent = name;
    btn.addEventListener('click', () => {
      activePresetName = name;
      cameraRig.applyPreset(name);
      controls.target.copy(cameraRig.target);
      controls.update();
      if (onUpdate) onUpdate();
      syncUI(true);
    });
    presetsWrap.appendChild(btn);
  }
  presetGroup.append(presetLabel, presetsWrap);

  // Copy actions
  const actions = document.createElement('div');
  actions.className = 'pt-cam-actions';

  const copyBtn = document.createElement('button');
  copyBtn.type = 'button';
  copyBtn.className = 'pt-cam-btn is-primary';
  copyBtn.textContent = 'Copy Camera Settings';

  const jsonBtn = document.createElement('button');
  jsonBtn.type = 'button';
  jsonBtn.className = 'pt-cam-btn';
  jsonBtn.title = 'Copy as JSON';
  jsonBtn.textContent = 'JSON';

  let copyTimer = 0;
  async function handleCopy(mode, btn, label) {
    const text =
      mode === 'json'
        ? formatJSON(cameraRig.camera, controls.target, activePresetName)
        : formatSnippet(cameraRig.camera, controls.target, activePresetName);
    try {
      await copyText(text);
      const prev = label;
      btn.textContent = 'Copied!';
      btn.classList.add('is-copied');
      clearTimeout(copyTimer);
      copyTimer = setTimeout(() => {
        btn.textContent = prev;
        btn.classList.remove('is-copied');
      }, 1400);
    } catch {
      btn.textContent = 'Failed';
      clearTimeout(copyTimer);
      copyTimer = setTimeout(() => {
        btn.textContent = label;
      }, 1400);
    }
  }

  copyBtn.addEventListener('click', () => handleCopy('js', copyBtn, 'Copy Camera Settings'));
  jsonBtn.addEventListener('click', () => handleCopy('json', jsonBtn, 'JSON'));
  actions.append(copyBtn, jsonBtn);

  // Live preview block
  const preview = document.createElement('pre');
  preview.className = 'pt-cam-preview';

  // Meta row (parallax toggle)
  const meta = document.createElement('div');
  meta.className = 'pt-cam-meta';
  const parallaxLabel = document.createElement('label');
  parallaxLabel.className = 'pt-cam-check';
  const parallaxInput = document.createElement('input');
  parallaxInput.type = 'checkbox';
  parallaxInput.checked = true;
  parallaxInput.addEventListener('change', () => {
    if (onParallaxChange) onParallaxChange(parallaxInput.checked);
  });
  parallaxLabel.append(parallaxInput, document.createTextNode('Mouse parallax'));
  const resetLink = document.createElement('button');
  resetLink.type = 'button';
  resetLink.className = 'pt-cam-btn';
  resetLink.textContent = 'Reset';
  resetLink.addEventListener('click', () => {
    activePresetName = 'hero';
    cameraRig.applyPreset('hero');
    controls.target.copy(cameraRig.target);
    controls.update();
    if (onUpdate) onUpdate();
    syncUI(true);
  });
  meta.append(parallaxLabel, resetLink);

  body.append(posGroup, targetGroup, fovGroup, presetGroup, actions, preview, meta);
  panel.append(header, body);
  root.append(pill, panel);
  document.body.appendChild(root);

  function setOpen(open) {
    root.classList.toggle('is-collapsed', !open);
  }

  function isOpen() {
    return !root.classList.contains('is-collapsed');
  }

  pill.addEventListener('click', () => setOpen(true));
  closeBtn.addEventListener('click', () => setOpen(false));

  const onKeyDown = (e) => {
    const tag = e.target && e.target.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    if (e.key === 'd' || e.key === 'D') {
      setOpen(!isOpen());
    }
  };
  window.addEventListener('keydown', onKeyDown);

  let lastSignature = '';
  function syncUI(force = false) {
    const cam = cameraRig.camera;
    const tgt = controls.target;
    const sig = `${round3(cam.position.x)},${round3(cam.position.y)},${round3(cam.position.z)}|${round3(tgt.x)},${round3(tgt.y)},${round3(tgt.z)}|${round2(cam.fov)}|${activePresetName}`;
    if (!force && sig === lastSignature) return;
    lastSignature = sig;

    const active = document.activeElement;
    for (const key of ['x', 'y', 'z']) {
      const pCtrl = inputs.pos[key];
      const pv = round3(cam.position[key]);
      if (active !== pCtrl.slider) pCtrl.slider.value = String(pv);
      if (active !== pCtrl.num) pCtrl.num.value = String(pv);

      const tCtrl = inputs.target[key];
      const tv = round3(tgt[key]);
      if (active !== tCtrl.slider) tCtrl.slider.value = String(tv);
      if (active !== tCtrl.num) tCtrl.num.value = String(tv);
    }

    const fv = round2(cam.fov);
    if (active !== inputs.fov.slider) inputs.fov.slider.value = String(fv);
    if (active !== inputs.fov.num) inputs.fov.num.value = String(fv);

    distSpan.textContent = `dist: ${cam.position.distanceTo(tgt).toFixed(2)}`;
    preview.textContent = formatSnippet(cam, tgt, activePresetName);
  }

  syncUI(true);

  return {
    el: root,
    sync: syncUI,
    setOpen,
    isOpen,
    setVisible(visible) {
      root.style.display = visible ? '' : 'none';
    },
    getSettings() {
      return {
        name: activePresetName,
        fov: round2(cameraRig.camera.fov),
        position: {
          x: round3(cameraRig.camera.position.x),
          y: round3(cameraRig.camera.position.y),
          z: round3(cameraRig.camera.position.z),
        },
        target: {
          x: round3(controls.target.x),
          y: round3(controls.target.y),
          z: round3(controls.target.z),
        },
      };
    },
    getSnippet() {
      return formatSnippet(cameraRig.camera, controls.target, activePresetName);
    },
    destroy() {
      clearTimeout(copyTimer);
      window.removeEventListener('keydown', onKeyDown);
      root.remove();
    },
  };
}
