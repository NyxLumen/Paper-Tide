import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';

const round = process.argv[2] || 'r01';
const outDir = resolve(`cook/stills/${round}`);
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

// Start vite preview server serving ./dist
const port = 4179;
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

// Launch headless Chromium with SwiftShader WebGL2 enabled
const debugPort = 9337;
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

// Wait for CDP endpoint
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

async function capture(name, url, width, height) {
  const t0 = Date.now();
  await cdp('Emulation.setDeviceMetricsOverride', {
    width,
    height,
    deviceScaleFactor: 1,
    mobile: false,
  });
  await cdp('Page.navigate', { url });
  // Wait for fonts + WebGL frame
  await cdp('Runtime.evaluate', {
    awaitPromise: true,
    expression: `new Promise(r => {
      const check = () => {
        if (window.PAPER_TIDE && window.PAPER_TIDE.ready) {
          document.fonts.ready.then(() => {
            window.PAPER_TIDE.renderFrame();
            requestAnimationFrame(() => requestAnimationFrame(() => r('ready')));
          });
        } else {
          setTimeout(check, 80);
        }
      };
      check();
    })`,
  });
  // Slight settle for SwiftShader texture flush
  await new Promise((r) => setTimeout(r, 350));
  const { data } = await cdp('Page.captureScreenshot', { format: 'png' });
  const filePath = join(outDir, `${name}.png`);
  writeFileSync(filePath, Buffer.from(data, 'base64'));
  console.log(`captured ${filePath} (${width}x${height}) in ${((Date.now() - t0) / 1000).toFixed(2)}s`);
}

const base = `http://127.0.0.1:${port}/`;
try {
  await capture('S01_hero', base, 1280, 720);
  await capture('S01_hero_no_ui', `${base}?ui=0`, 1280, 720);
  await capture('S02_front34', `${base}?preset=front34&ui=0`, 1280, 720);
  await capture('S02_sideClose', `${base}?preset=sideClose&ui=0`, 1280, 720);
  await capture('S02_rear34', `${base}?preset=rear34&ui=0`, 1280, 720);
  await capture('S03_portrait_match', `${base}?ui=0`, 640, 1280);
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
