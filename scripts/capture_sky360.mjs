import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';

const outDir = resolve('cook/stills/sky360');
mkdirSync(outDir, { recursive: true });

const CHROME_PATHS = [
  join(homedir(), '.cache/ms-playwright/chromium-1255/chrome-linux64/chrome'),
  join(homedir(), '.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell'),
];
const chromeBin = CHROME_PATHS.find((p) => existsSync(p));
if (!chromeBin) {
  console.error('No cached Chromium binary found.');
  process.exit(1);
}

const port = 4181;
const server = spawn('npx', ['vite', 'preview', '--port', String(port), '--host', '127.0.0.1', '--strictPort'], {
  stdio: ['ignore', 'pipe', 'pipe'],
});

await new Promise((res, rej) => {
  const timeout = setTimeout(() => rej(new Error('vite preview startup timeout')), 10000);
  server.stdout.on('data', (chunk) => {
    if (chunk.toString().includes(String(port))) {
      clearTimeout(timeout);
      res();
    }
  });
  server.stderr.on('data', () => {});
  server.on('exit', (code) => rej(new Error(`vite preview exited ${code}`)));
});

const debugPort = 9339;
const browser = spawn(
  chromeBin,
  [
    '--headless=new',
    '--no-sandbox',
    '--disable-setuid-sandbox',
    '--disable-dev-shm-usage',
    '--disable-gpu-sandbox',
    '--enable-webgl',
    '--ignore-gpu-blocklist',
    '--use-gl=angle',
    '--use-angle=swiftshader',
    '--enable-unsafe-swiftshader',
    `--remote-debugging-port=${debugPort}`,
    '--window-size=1280,720',
    'about:blank',
  ],
  { stdio: ['ignore', 'pipe', 'pipe'] },
);

let wsUrl = null;
for (let i = 0; i < 60; i++) {
  try {
    const r = await fetch(`http://127.0.0.1:${debugPort}/json/list`);
    if (r.ok) {
      const list = await r.json();
      const page = list.find((t) => t.type === 'page') || list[0];
      if (page?.webSocketDebuggerUrl) {
        wsUrl = page.webSocketDebuggerUrl;
        break;
      }
    }
  } catch {}
  await new Promise((r) => setTimeout(r, 150));
}
if (!wsUrl) {
  browser.kill();
  server.kill();
  throw new Error('Could not connect to Chromium CDP');
}

const ws = new WebSocket(wsUrl);
await new Promise((res, rej) => {
  ws.addEventListener('open', res, { once: true });
  ws.addEventListener('error', rej, { once: true });
});

let idCounter = 1;
const pending = new Map();
const consoleErrors = [];

ws.addEventListener('message', (ev) => {
  const msg = JSON.parse(ev.data.toString());
  if (msg.id && pending.has(msg.id)) {
    const { resolve, reject } = pending.get(msg.id);
    pending.delete(msg.id);
    if (msg.error) reject(new Error(JSON.stringify(msg.error)));
    else resolve(msg.result);
  } else if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') {
    consoleErrors.push(msg.params.args.map((a) => a.value ?? a.description).join(' '));
  } else if (msg.method === 'Runtime.exceptionThrown') {
    consoleErrors.push(msg.params.exceptionDetails?.text || 'exception');
  }
});

function cdp(method, params = {}) {
  const id = idCounter++;
  ws.send(JSON.stringify({ id, method, params }));
  return new Promise((resolve, reject) => pending.set(id, { resolve, reject }));
}

await cdp('Page.enable');
await cdp('Runtime.enable');
await cdp('Emulation.setDeviceMetricsOverride', {
  width: 1280,
  height: 720,
  deviceScaleFactor: 1,
  mobile: false,
});

await cdp('Page.navigate', { url: `http://127.0.0.1:${port}/` });
await cdp('Runtime.evaluate', {
  awaitPromise: true,
  expression: `new Promise(r => {
    const check = () => {
      if (window.PAPER_TIDE && window.PAPER_TIDE.ready) {
        document.fonts.ready.then(() => {
          window.PAPER_TIDE.setTime(0);
          requestAnimationFrame(() => requestAnimationFrame(() => r('ready')));
        });
      } else {
        setTimeout(check, 80);
      }
    };
    check();
  })`,
});

async function snap(name, expr = null) {
  if (expr) {
    await cdp('Runtime.evaluate', { expression: expr });
  }
  await new Promise((r) => setTimeout(r, 260));
  const { data } = await cdp('Page.captureScreenshot', { format: 'png' });
  const filePath = join(outDir, `${name}.png`);
  writeFileSync(filePath, Buffer.from(data, 'base64'));
  console.log(`captured ${filePath}`);
}

try {
  // 1. Hero frame with UI
  await snap('hero');

  // 2. Clean 360° orbit shots around boat target (0, 1.07, 0) at r=9.5, y=1.15
  await snap('orbit_0', `(() => {
    window.PAPER_TIDE.setUI(false);
    window.PAPER_TIDE.setTime(0);
    const p = window.PAPER_TIDE.cameraRig.camera.position;
    p.set(2.738, 1.145, 9.097);
    window.PAPER_TIDE.controls.target.set(0, 1.07, 0);
    window.PAPER_TIDE.controls.update();
    window.PAPER_TIDE.renderFrame();
  })()`);

  for (const deg of [90, 180, 270]) {
    const rad = (deg * Math.PI) / 180;
    const x = Math.sin(rad) * 9.5;
    const z = Math.cos(rad) * 9.5;
    await snap(`orbit_${deg}`, `(() => {
      window.PAPER_TIDE.setTime(0);
      window.PAPER_TIDE.cameraRig.camera.position.set(${x.toFixed(3)}, 1.25, ${z.toFixed(3)});
      window.PAPER_TIDE.controls.target.set(0, 1.07, 0);
      window.PAPER_TIDE.controls.update();
      window.PAPER_TIDE.renderFrame();
    })()`);
  }

  // 3. Hero frame at t=12s to verify drifting clouds visibly glide right inside the initial view
  await snap('hero_t12', `(() => {
    window.PAPER_TIDE.setUI(true);
    window.PAPER_TIDE.setTime(12);
    window.PAPER_TIDE.cameraRig.camera.position.set(2.738, 1.145, 9.097);
    window.PAPER_TIDE.controls.target.set(0, 1.07, 0);
    window.PAPER_TIDE.controls.update();
    window.PAPER_TIDE.renderFrame();
  })()`);

  // 4. Same 90° angle at t=12s to verify slow drifting clouds moved smoothly
  await snap('orbit_90_t12', `(() => {
    window.PAPER_TIDE.setUI(false);
    window.PAPER_TIDE.setTime(12);
    window.PAPER_TIDE.cameraRig.camera.position.set(9.5, 1.25, 0);
    window.PAPER_TIDE.controls.target.set(0, 1.07, 0);
    window.PAPER_TIDE.controls.update();
    window.PAPER_TIDE.renderFrame();
  })()`);
} finally {
  ws.close();
  browser.kill();
  server.kill();
}

if (consoleErrors.length) {
  console.error('CONSOLE ERRORS:', consoleErrors);
  process.exitCode = 1;
} else {
  console.log('Zero console/WebGL errors!');
}
