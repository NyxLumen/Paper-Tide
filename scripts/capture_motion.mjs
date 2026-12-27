import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';

const outDir = resolve('cook/stills/motion_check');
mkdirSync(outDir, { recursive: true });

const CHROME_PATHS = [
  join(homedir(), '.cache/ms-playwright/chromium-1255/chrome-linux64/chrome'),
  join(homedir(), '.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell'),
];
const chromeBin = CHROME_PATHS.find((p) => existsSync(p));
if (!chromeBin) throw new Error('No cached Chromium binary found.');

const port = 4181;
const server = spawn('npx', ['vite', 'preview', '--port', String(port), '--host', '127.0.0.1', '--strictPort'], {
  stdio: ['ignore', 'pipe', 'pipe'],
});
await new Promise((res, rej) => {
  const timeout = setTimeout(() => rej(new Error('vite preview timeout')), 10000);
  server.stdout.on('data', (c) => {
    if (c.toString().includes(String(port))) {
      clearTimeout(timeout);
      res();
    }
  });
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
await cdp('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });

const times = [0.0, 2.8, 5.6, 8.4];
try {
  await cdp('Page.navigate', { url: `http://127.0.0.1:${port}/?t=0` });
  await cdp('Runtime.evaluate', {
    awaitPromise: true,
    expression: `new Promise(r => {
      const check = () => {
        if (window.PAPER_TIDE && window.PAPER_TIDE.ready) {
          document.fonts.ready.then(() => r('ok'));
        } else setTimeout(check, 80);
      };
      check();
    })`,
  });

  for (const t of times) {
    const { result } = await cdp('Runtime.evaluate', {
      returnByValue: true,
      expression: `(() => {
        window.PAPER_TIDE.setTime(${t});
        const b = window.PAPER_TIDE.boat;
        const h = window.PAPER_TIDE.getWaveHeight(0, 0, ${t});
        return {
          t: ${t},
          waveH0: +h.toFixed(4),
          boatY: +b.position.y.toFixed(4),
          pitchX_deg: +(b.rotation.x * 180 / Math.PI).toFixed(2),
          yawY_deg: +(b.rotation.y * 180 / Math.PI).toFixed(2),
          rollZ_deg: +(b.rotation.z * 180 / Math.PI).toFixed(2),
        };
      })()`,
    });
    await new Promise((r) => setTimeout(r, 250));
    const { data } = await cdp('Page.captureScreenshot', { format: 'png' });
    const file = join(outDir, `t_${t.toFixed(1).replace('.', '_')}.png`);
    writeFileSync(file, Buffer.from(data, 'base64'));
    console.log('FRAME', JSON.stringify(result.value), '->', file);
  }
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
