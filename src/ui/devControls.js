/**
 * Compact temporary dev controls panel for dialing in the scroll camera move,
 * inspecting the scene with OrbitControls, and toggling Depth of Field.
 */

const STYLE_ID = 'paper-tide-dev-controls-styles';

function injectStyles() {
  if (document.getElementById(STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = `
    .pt-dev {
      position: fixed;
      top: 14px;
      right: 14px;
      z-index: 100;
      width: 244px;
      font-family: 'Inter', -apple-system, BlinkMacSystemFont, sans-serif;
      font-size: 11px;
      color: #f1f5f9;
      user-select: none;
    }

    .pt-dev.is-collapsed {
      width: auto;
    }

    .pt-dev-pill {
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

    .pt-dev.is-collapsed .pt-dev-pill {
      display: inline-flex;
    }

    .pt-dev-panel {
      border-radius: 10px;
      border: 1px solid rgba(255, 255, 255, 0.16);
      background: rgba(10, 20, 32, 0.78);
      backdrop-filter: blur(12px);
      -webkit-backdrop-filter: blur(12px);
      box-shadow: 0 12px 32px rgba(0, 0, 0, 0.34);
      overflow: hidden;
    }

    .pt-dev.is-collapsed .pt-dev-panel {
      display: none;
    }

    .pt-dev-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 8px 10px;
      border-bottom: 1px solid rgba(255, 255, 255, 0.1);
    }

    .pt-dev-title {
      font-size: 10.5px;
      font-weight: 600;
      letter-spacing: 0.06em;
      text-transform: uppercase;
      color: #e2e8f0;
    }

    .pt-dev-hint {
      font-size: 10px;
      color: rgba(226, 232, 240, 0.52);
      margin-left: 6px;
    }

    .pt-dev-close {
      border: none;
      background: transparent;
      color: rgba(226, 232, 240, 0.72);
      font-size: 15px;
      line-height: 1;
      padding: 0 3px;
      cursor: pointer;
    }

    .pt-dev-close:hover {
      color: #fff;
    }

    .pt-dev-body {
      padding: 9px 10px 10px;
      display: flex;
      flex-direction: column;
      gap: 9px;
    }

    .pt-dev-row-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      font-size: 10px;
      color: rgba(203, 213, 225, 0.8);
      margin-bottom: 4px;
    }

    .pt-dev-slider {
      width: 100%;
      accent-color: #58b4e3;
      cursor: pointer;
    }

    .pt-dev-readout {
      padding: 6px 7px;
      border-radius: 5px;
      border: 1px solid rgba(255, 255, 255, 0.08);
      background: rgba(0, 0, 0, 0.28);
      color: #cbd5e1;
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      font-size: 10px;
      line-height: 1.48;
      white-space: pre;
      user-select: text;
    }

    .pt-dev-toggles {
      display: flex;
      flex-direction: column;
      gap: 6px;
      padding-top: 2px;
      border-top: 1px solid rgba(255, 255, 255, 0.08);
    }

    .pt-dev-check {
      display: flex;
      align-items: center;
      justify-content: space-between;
      cursor: pointer;
      color: #e2e8f0;
      font-size: 11px;
    }

    .pt-dev-check-left {
      display: inline-flex;
      align-items: center;
      gap: 6px;
    }

    .pt-dev-check input {
      accent-color: #58b4e3;
      cursor: pointer;
    }

    .pt-dev-fps {
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      font-size: 10px;
      color: rgba(148, 163, 184, 0.9);
    }
  `;
  document.head.appendChild(style);
}

export function createDevControls({
  initialOpen = true,
  initialDofEnabled = true,
  initialParallaxEnabled = true,
  initialIdleOrbitEnabled = true,
  lookDev = null,
  desertState = null,
  onProgressScrub,
  onOrbitToggle,
  onDofToggle,
  onParallaxToggle,
  onIdleOrbitToggle,
  onLookDevChange,
  onDesertChange,
}) {
  injectStyles();

  const root = document.createElement('aside');
  root.className = initialOpen ? 'pt-dev' : 'pt-dev is-collapsed';
  root.setAttribute('aria-label', 'Scroll camera dev controls');

  for (const evt of ['pointerdown', 'pointerup', 'wheel', 'mousedown', 'touchstart']) {
    root.addEventListener(evt, (e) => e.stopPropagation());
  }

  const pill = document.createElement('button');
  pill.type = 'button';
  pill.className = 'pt-dev-pill';
  pill.textContent = 'Controls';

  const panel = document.createElement('div');
  panel.className = 'pt-dev-panel';

  const header = document.createElement('div');
  header.className = 'pt-dev-header';
  const titleWrap = document.createElement('div');
  titleWrap.innerHTML = `<span class="pt-dev-title">Controls</span><span class="pt-dev-hint">[D]</span>`;
  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'pt-dev-close';
  closeBtn.title = 'Collapse (D)';
  closeBtn.textContent = '×';
  header.append(titleWrap, closeBtn);

  const body = document.createElement('div');
  body.className = 'pt-dev-body';

  // Progress scrubber
  const progWrap = document.createElement('div');
  const progHead = document.createElement('div');
  progHead.className = 'pt-dev-row-head';
  const progLabel = document.createElement('span');
  progLabel.textContent = 'PROGRESS';
  const progVal = document.createElement('span');
  progVal.textContent = '0.000';
  progVal.style.fontFamily = 'ui-monospace, SFMono-Regular, Menlo, monospace';
  progHead.append(progLabel, progVal);

  const slider = document.createElement('input');
  slider.type = 'range';
  slider.className = 'pt-dev-slider';
  slider.min = '0';
  slider.max = '1';
  slider.step = '0.001';
  slider.value = '0';
  slider.addEventListener('input', () => {
    const val = Number(slider.value);
    progVal.textContent = val.toFixed(3);
    if (onProgressScrub) onProgressScrub(val);
  });
  progWrap.append(progHead, slider);

  // Live readout
  const readout = document.createElement('pre');
  readout.className = 'pt-dev-readout';
  readout.textContent = 'progress: 0.000\npos:      0.00, 0.00, 0.00\nlookAt:   0.00, 0.00, 0.00';

  // Toggles
  const toggles = document.createElement('div');
  toggles.className = 'pt-dev-toggles';

  const orbitLabel = document.createElement('label');
  orbitLabel.className = 'pt-dev-check';
  const orbitLeft = document.createElement('span');
  orbitLeft.className = 'pt-dev-check-left';
  const orbitInput = document.createElement('input');
  orbitInput.type = 'checkbox';
  orbitInput.checked = false;
  orbitInput.addEventListener('change', () => {
    if (onOrbitToggle) onOrbitToggle(orbitInput.checked);
  });
  orbitLeft.append(orbitInput, document.createTextNode('OrbitControls'));
  orbitLabel.append(orbitLeft);

  const dofLabel = document.createElement('label');
  dofLabel.className = 'pt-dev-check';
  const dofLeft = document.createElement('span');
  dofLeft.className = 'pt-dev-check-left';
  const dofInput = document.createElement('input');
  dofInput.type = 'checkbox';
  dofInput.checked = initialDofEnabled;
  dofInput.addEventListener('change', () => {
    if (onDofToggle) onDofToggle(dofInput.checked);
  });
  const fpsSpan = document.createElement('span');
  fpsSpan.className = 'pt-dev-fps';
  fpsSpan.textContent = '-- fps';
  dofLeft.append(dofInput, document.createTextNode('Depth of Field'));
  dofLabel.append(dofLeft, fpsSpan);

  const parallaxLabel = document.createElement('label');
  parallaxLabel.className = 'pt-dev-check';
  const parallaxLeft = document.createElement('span');
  parallaxLeft.className = 'pt-dev-check-left';
  const parallaxInput = document.createElement('input');
  parallaxInput.type = 'checkbox';
  parallaxInput.checked = initialParallaxEnabled;
  parallaxInput.addEventListener('change', () => {
    if (onParallaxToggle) onParallaxToggle(parallaxInput.checked);
  });
  parallaxLeft.append(parallaxInput, document.createTextNode('Mouse parallax'));
  parallaxLabel.append(parallaxLeft);

  const idleLabel = document.createElement('label');
  idleLabel.className = 'pt-dev-check';
  const idleLeft = document.createElement('span');
  idleLeft.className = 'pt-dev-check-left';
  const idleInput = document.createElement('input');
  idleInput.type = 'checkbox';
  idleInput.checked = initialIdleOrbitEnabled;
  idleInput.addEventListener('change', () => {
    if (onIdleOrbitToggle) onIdleOrbitToggle(idleInput.checked);
  });
  idleLeft.append(idleInput, document.createTextNode('Idle orbit loop'));
  idleLabel.append(idleLeft);

  toggles.append(orbitLabel, dofLabel, parallaxLabel, idleLabel);

  body.append(progWrap, readout, toggles);

  // Look-Dev live tuning sliders
  if (lookDev) {
    const ldSection = document.createElement('div');
    ldSection.style.display = 'flex';
    ldSection.style.flexDirection = 'column';
    ldSection.style.gap = '6px';
    ldSection.style.paddingTop = '6px';
    ldSection.style.borderTop = '1px solid rgba(255, 255, 255, 0.08)';

    const ldSpecs = [
      ['reflectionDistortion', 'reflectionDistortion', 0, 2.5, 0.05, 2],
      ['paperGrain', 'paperGrain', 0, 0.08, 0.002, 3],
      ['creaseAO', 'creaseAO', 0, 2.0, 0.05, 2],
      ['waterlineWear', 'waterlineWear', 0, 2.0, 0.05, 2],
    ];

    for (const [key, label, min, max, step, digits] of ldSpecs) {
      const wrap = document.createElement('div');
      const head = document.createElement('div');
      head.className = 'pt-dev-row-head';
      head.style.marginBottom = '2px';
      const nameEl = document.createElement('span');
      nameEl.textContent = label;
      const valEl = document.createElement('span');
      valEl.style.fontFamily = 'ui-monospace, SFMono-Regular, Menlo, monospace';
      valEl.textContent = Number(lookDev[key]).toFixed(digits);
      head.append(nameEl, valEl);

      const s = document.createElement('input');
      s.type = 'range';
      s.className = 'pt-dev-slider';
      s.min = String(min);
      s.max = String(max);
      s.step = String(step);
      s.value = String(lookDev[key]);
      s.addEventListener('input', () => {
        const v = Number(s.value);
        lookDev[key] = v;
        valEl.textContent = v.toFixed(digits);
        if (onLookDevChange) onLookDevChange(key, v);
      });

      wrap.append(head, s);
      ldSection.appendChild(wrap);
    }

    body.appendChild(ldSection);
  }

  // Beat 3: Desert morph override + tuning sliders
  if (desertState) {
    const dSection = document.createElement('div');
    dSection.style.display = 'flex';
    dSection.style.flexDirection = 'column';
    dSection.style.gap = '6px';
    dSection.style.paddingTop = '6px';
    dSection.style.borderTop = '1px solid rgba(255, 255, 255, 0.08)';

    const ovLabel = document.createElement('label');
    ovLabel.className = 'pt-dev-check';
    const ovLeft = document.createElement('span');
    ovLeft.className = 'pt-dev-check-left';
    const ovInput = document.createElement('input');
    ovInput.type = 'checkbox';
    ovInput.checked = Boolean(desertState.override);
    ovLeft.append(ovInput, document.createTextNode('desertOverride'));
    const ovVal = document.createElement('span');
    ovVal.className = 'pt-dev-fps';
    ovVal.textContent = Number(desertState.overrideValue).toFixed(2);
    ovLabel.append(ovLeft, ovVal);

    const ovSlider = document.createElement('input');
    ovSlider.type = 'range';
    ovSlider.className = 'pt-dev-slider';
    ovSlider.min = '0';
    ovSlider.max = '1';
    ovSlider.step = '0.01';
    ovSlider.value = String(desertState.overrideValue);
    ovSlider.disabled = !desertState.override;

    ovInput.addEventListener('change', () => {
      desertState.override = ovInput.checked;
      ovSlider.disabled = !ovInput.checked;
      if (onDesertChange) onDesertChange('override', ovInput.checked);
    });
    ovSlider.addEventListener('input', () => {
      const v = Number(ovSlider.value);
      desertState.overrideValue = v;
      ovVal.textContent = v.toFixed(2);
      if (onDesertChange) onDesertChange('overrideValue', v);
    });
    dSection.append(ovLabel, ovSlider);

    const dSpecs = [
      ['sandRippleStrength', 'sandRippleStrength', 0, 2.5, 0.05, 2],
      ['sandGrain', 'sandGrain', 0, 2.5, 0.05, 2],
      ['dustOpacity', 'dustOpacity', 0, 2.0, 0.05, 2],
      ['skyWarmth', 'skyWarmth', 0, 2.0, 0.05, 2],
      ['horizonHaze', 'horizonHaze', 0, 2.0, 0.05, 2],
    ];
    for (const [key, label, min, max, step, digits] of dSpecs) {
      const wrap = document.createElement('div');
      const head = document.createElement('div');
      head.className = 'pt-dev-row-head';
      head.style.marginBottom = '2px';
      const nameEl = document.createElement('span');
      nameEl.textContent = label;
      const valEl = document.createElement('span');
      valEl.style.fontFamily = 'ui-monospace, SFMono-Regular, Menlo, monospace';
      valEl.textContent = Number(desertState[key]).toFixed(digits);
      head.append(nameEl, valEl);

      const s = document.createElement('input');
      s.type = 'range';
      s.className = 'pt-dev-slider';
      s.min = String(min);
      s.max = String(max);
      s.step = String(step);
      s.value = String(desertState[key]);
      s.addEventListener('input', () => {
        const v = Number(s.value);
        desertState[key] = v;
        valEl.textContent = v.toFixed(digits);
        if (onDesertChange) onDesertChange(key, v);
      });

      wrap.append(head, s);
      dSection.appendChild(wrap);
    }

    body.appendChild(dSection);
  }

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

  let frameCount = 0;
  let lastFpsTime = performance.now();

  function update({ progress, position, lookAt }) {
    if (document.activeElement !== slider) {
      slider.value = progress.toFixed(3);
    }
    progVal.textContent = progress.toFixed(3);

    const fmt = (v) =>
      `${v.x.toFixed(2).padStart(5)}, ${v.y.toFixed(2).padStart(5)}, ${v.z.toFixed(2).padStart(5)}`;
    readout.textContent =
      `progress: ${progress.toFixed(3)}\n` +
      `pos:    ${fmt(position)}\n` +
      `lookAt: ${fmt(lookAt)}`;

    frameCount += 1;
    const now = performance.now();
    if (now - lastFpsTime >= 400) {
      const fps = Math.round((frameCount * 1000) / (now - lastFpsTime));
      fpsSpan.textContent = `${fps} fps`;
      frameCount = 0;
      lastFpsTime = now;
    }
  }

  return {
    el: root,
    update,
    setOpen,
    isOpen,
    setVisible(visible) {
      root.style.display = visible ? '' : 'none';
    },
    destroy() {
      window.removeEventListener('keydown', onKeyDown);
      root.remove();
    },
  };
}
