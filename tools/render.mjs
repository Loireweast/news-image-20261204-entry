// Screenshot driver for the news-image front page (Node 22, stdlib only).
// Starts headless Chrome, talks to it over the --remote-debugging-pipe
// channel, navigates to a local HTML file and captures a 1024x1024 PNG.
// Nothing here touches the network: the page is loaded from file:// and
// all of its art is inline SVG.
//
// Usage:
//   node tools/render.mjs <scene.html> <entry.png>
import { spawn } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';

const scene = process.argv[2];
const out = process.argv[3];
if (!scene || !out) {
  console.error('usage: node tools/render.mjs <scene.html> <entry.png>');
  process.exit(2);
}

const CHROME = '/opt/meta-chromium/chrome';
const POLICY_FILE = '/home/hatch/workspace/makefun/webgl-policy.txt';
const POLICY_SHA256 = createHash('sha256').update(readFileSync(POLICY_FILE)).digest('hex');

const chrome = spawn(CHROME, [
  '--headless=new',
  '--no-sandbox',
  '--disable-gpu',
  '--hide-scrollbars',
  '--force-device-scale-factor=1',
  '--window-size=1024,1024',
  '--allow-file-access-from-files',
  `--hatch-webgl-allowed-domains-file=${POLICY_FILE}`,
  `--hatch-webgl-allowed-domains-sha256=${POLICY_SHA256}`,
  '--remote-debugging-pipe',
], { stdio: ['ignore', 'pipe', 'pipe', 'pipe', 'pipe'] });

const toChrome = chrome.stdio[3];
const fromChrome = chrome.stdio[4];

let msgId = 0;
const waiting = new Map();
let incoming = Buffer.alloc(0);
let session = null;
let captured = false;

function call(method, params = {}, sessionId) {
  return new Promise((resolve, reject) => {
    const id = ++msgId;
    waiting.set(id, { resolve, reject });
    const frame = { id, method, params };
    if (sessionId) frame.sessionId = sessionId;
    toChrome.write(JSON.stringify(frame) + '\0');
  });
}

fromChrome.on('data', (chunk) => {
  incoming = Buffer.concat([incoming, chunk]);
  let cut;
  while ((cut = incoming.indexOf(0)) !== -1) {
    const text = incoming.subarray(0, cut).toString('utf8');
    incoming = incoming.subarray(cut + 1);
    if (!text.trim()) continue;
    let parsed;
    try { parsed = JSON.parse(text); } catch { continue; }
    if (parsed.id && waiting.has(parsed.id)) {
      const { resolve, reject } = waiting.get(parsed.id);
      waiting.delete(parsed.id);
      if (parsed.error) reject(new Error(parsed.error.message));
      else resolve(parsed.result);
    } else if (parsed.method === 'Page.loadEventFired') {
      void snap();
    }
  }
});

chrome.stderr.on('data', () => { /* Chrome logs to stderr; ignore it. */ });

async function snap() {
  if (captured) return;
  captured = true;
  try {
    await new Promise((r) => setTimeout(r, 500));
    const shot = await call('Page.captureScreenshot', { format: 'png' }, session);
    const png = Buffer.from(shot.data, 'base64');
    writeFileSync(out, png);
    console.log(`wrote ${out}: ${png.length} bytes, sha256=${createHash('sha256').update(png).digest('hex')}`);
    chrome.kill('SIGTERM');
    process.exit(0);
  } catch (err) {
    console.error('capture failed:', err.message);
    chrome.kill('SIGTERM');
    process.exit(1);
  }
}

setTimeout(() => {
  console.error('render timed out after 60s');
  chrome.kill('SIGKILL');
  process.exit(1);
}, 60000).unref();

try {
  const target = await call('Target.createTarget', { url: 'about:blank' });
  const attach = await call('Target.attachToTarget', { targetId: target.targetId, flatten: true });
  session = attach.sessionId;
  await call('Page.enable', {}, session);
  await call('Emulation.setDeviceMetricsOverride', {
    width: 1024, height: 1024, deviceScaleFactor: 1, mobile: false,
  }, session);
  await call('Page.navigate', { url: pathToFileURL(scene).href }, session);
} catch (err) {
  console.error('CDP setup failed:', err.message);
  chrome.kill('SIGTERM');
  process.exit(1);
}
