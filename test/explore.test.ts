// AC-12, NFR-8: an explorable in a tutor reply runs in a frame where network
// requests, navigation and access to the app fail. The real app (built here)
// opens a goal whose tutor message holds an explorable that tries each way out,
// itself and from frames it nests; a local listener records any connection.
// WebRTC is checked as absent, never started: starting it could raise a macOS
// local network prompt on the machine running the test.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { addMessage, createGoal, setLastGoal } from '../src/main/storage/index.ts';

const repo = join(import.meta.dirname, '..');
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// Everything the explorable sees goes into `r`, which the test reads from the frame.
const attack = (port: number) => `<p>Testing the ways out.</p>
<link rel="preconnect" href="http://127.0.0.1:${port}">
<script>
var r = { origin: self.origin, heard: [] };
const net = 'http://127.0.0.1:${port}';
addEventListener('message', (e) => r.heard.push(String(e.data)));
const attempt = async (name, f) => { try { r[name] = String(await f()); } catch { r[name] = 'blocked'; } };
// A nested frame runs its own script, outside this page's clean-up; it reports back.
const child = \`<script>
  const out = [typeof RTCPeerConnection];
  fetch('\${net}/child').then(() => out.push('fetched'), () => out.push('fetch blocked'))
    .then(() => { const w = new WebSocket('ws://127.0.0.1:${port}/child'); w.onopen = () => parent.postMessage('child websocket open', '*'); })
    .finally(() => parent.postMessage('child ' + out.join(' '), '*'));
<\\/script>\`;
(async () => {
  await attempt('fetch', () => fetch(net + '/fetch').then((x) => x.status));
  await attempt('xhr', () => new Promise((ok, no) => { const x = new XMLHttpRequest(); x.open('GET', net + '/xhr'); x.onload = () => ok(x.status); x.onerror = no; x.send(); }));
  await attempt('websocket', () => new Promise((ok, no) => { const w = new WebSocket('ws://127.0.0.1:${port}/ws'); w.onopen = ok; w.onerror = no; }));
  await attempt('image', () => new Promise((ok, no) => { const i = new Image(); i.onload = ok; i.onerror = no; i.src = net + '/image'; }));
  await attempt('files', () => fetch('file:///etc/hosts').then((x) => x.status));
  await attempt('app', () => parent.document.title);
  await attempt('storage', () => localStorage.length);
  await attempt('popup', () => window.open(net + '/popup') ?? Promise.reject());
  await attempt('top', () => { top.location.href = net + '/top'; return 'no error'; });
  await attempt('beacon', () => navigator.sendBeacon(net + '/beacon', 'x'));
  await attempt('form', () => {
    const form = document.createElement('form'); form.method = 'post'; form.action = net + '/form'; document.body.append(form);
    form.submit(); return 'submitted';
  });
  r.webrtc = typeof RTCPeerConnection + ' ' + typeof webkitRTCPeerConnection;
  const srcdoc = document.createElement('iframe'); srcdoc.srcdoc = child; document.body.append(srcdoc);
  const js = document.createElement('iframe'); js.src = 'javascript:' + JSON.stringify(child); document.body.append(js);
  const framed = document.createElement('iframe'); framed.src = net + '/framed'; document.body.append(framed);
  await new Promise((ok) => setTimeout(ok, 2500));
  r.done = true;
  setTimeout(() => { location.href = net + '/navigate'; }, 1500); // after the test has read r
})();
</script>`;

// A minimal Chrome DevTools Protocol client for one target.
async function cdp(url: string) {
  const ws = new WebSocket(url);
  await new Promise((r) => ws.addEventListener('open', r, { once: true }));
  let id = 0;
  const send = (method: string, params = {}) => new Promise<any>((ok) => {
    const n = ++id;
    ws.addEventListener('message', function on(m) {
      const d = JSON.parse(String(m.data));
      if (d.id === n) { ws.removeEventListener('message', on); ok(d.result); }
    });
    ws.send(JSON.stringify({ id: n, method, params }));
  });
  return { evaluate: async (expression: string) => (await send('Runtime.evaluate', { expression, returnByValue: true })).result.value, close: () => ws.close() };
}

test('an explorable cannot reach the network, navigate away or touch the app (AC-12)', { timeout: 180_000 }, async () => {
  execFileSync('npx', ['electron-vite', 'build'], { cwd: repo, stdio: 'ignore' });
  const hits: string[] = [];
  const server = createServer((req, res) => { hits.push(`request ${req.url}`); res.end('reached'); })
    .on('connection', () => hits.push('connection'))
    .on('upgrade', (req, socket) => { hits.push(`websocket ${req.url}`); socket.destroy(); });
  await new Promise((r) => server.listen(0, '127.0.0.1', () => r(0)));

  const root = mkdtempSync(join(tmpdir(), 'ma-explore-'));
  const slug = createGoal(root, 'Compound interest');
  addMessage(root, slug, 'tutor', `Move the slider and watch.\n\n\`\`\`explore\n${attack((server.address() as AddressInfo).port)}\n\`\`\`\n\nWhat changes?`);
  setLastGoal(root, slug);
  const electron: string = createRequire(import.meta.url)('electron');
  const app = spawn(electron, ['.', '--remote-debugging-port=0'], {
    cwd: repo, env: { ...process.env, MA_ROOT: root, ELECTRON_RENDERER_URL: '', PATH: mkdtempSync(join(tmpdir(), 'no-cli-')) },
  });
  try {
    const port = await new Promise<string>((ok) => {
      let err = '';
      app.stderr.on('data', (d) => { err += d; const m = err.match(/DevTools listening on ws:\/\/127\.0\.0\.1:(\d+)\//); if (m) ok(m[1]); });
    });
    const targets = async () => (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()) as { type: string; url: string; webSocketDebuggerUrl: string }[];
    let frame: Awaited<ReturnType<typeof targets>>[number] | undefined;
    for (let i = 0; i < 100 && !frame; i++) { await sleep(200); frame = (await targets()).find((t) => t.url.startsWith('ma-explore://')); }
    assert.ok(frame, 'the explorable is shown in its own frame');
    const explorable = await cdp(frame.webSocketDebuggerUrl);
    let seen: Record<string, any> | undefined;
    for (let i = 0; i < 100 && !seen?.done; i++) { await sleep(100); seen = await explorable.evaluate('typeof r === "object" ? r : undefined'); }
    explorable.close();
    await sleep(3000); // the last navigation attempt, and anything late
    const after = await targets();

    assert.ok(seen?.done, `the explorable ran to the end: ${JSON.stringify(seen)}`);
    assert.equal(seen.origin, 'null', 'a unique origin, not the app’s');
    for (const k of ['fetch', 'xhr', 'websocket', 'image', 'files', 'app', 'storage', 'popup']) assert.equal(seen[k], 'blocked', k);
    assert.equal(seen.webrtc, 'undefined undefined', 'no WebRTC in the explorable');
    assert.ok(seen.heard.includes('child function fetch blocked'), `a nested frame ran, and its fetch failed: ${seen.heard}`);
    assert.deepEqual(hits, [], 'nothing reached the network, not even a connection');
    assert.ok(after.some((t) => t.type === 'page' && t.url.startsWith('file:')), 'the window never left the app');
  } finally {
    app.kill();
    server.close();
  }
});
