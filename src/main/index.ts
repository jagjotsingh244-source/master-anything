// Electron main process: one window, and IPC over the goal-folder storage
// and the probe, plan, teach and TeachBack phases.
import { app, BrowserWindow, dialog, ipcMain, nativeImage, net, protocol, session, shell, type IpcMainInvokeEvent } from 'electron';
import { createHash } from 'node:crypto';
import { execFile } from 'node:child_process';
import { copyFileSync, writeFileSync } from 'node:fs';
import { basename, delimiter, dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { Marked } from 'marked';
import { type Cli, ask, choose, clis, efforts, models, okModel, version } from './cli/index.ts';
import { addMessage, appChoice, appCli, appCliPath, carryOver, createGoal, saveSettings, lastGoal, listGoals, oldRoot, openGoal, renameGoal, setLastGoal, defaultRoot as root } from './storage/index.ts';
import { type Call, readProbe, recordAnswer, section } from './probe/index.ts';
import { docs, filesNow, readable, setEyes } from './docs/index.ts';
import { advance, changePlan, evidence, readPlan } from './plan/index.ts';
import { forget, ideaCount, know, knowledge, markdown, remove as removeConcept, removeGoal, test, update } from './knowledge/index.ts';
import { current, partsNow, readOutline, skip, start, teach, waiting } from './teach/index.ts';
import { again, attempts, begin, now, reached, teachback, waiting as backWaiting } from './teachback/index.ts';
import { type Release, fetchRelease, latest, startSwap } from './update/index.ts';
import { sideAsk, sideChat } from './aside/index.ts';

// prompts/ ships inside the packaged app beside out/ (scripts/release.mjs).
const prompts = join(__dirname, '../../prompts');
const busy = new Set<string>(); // goals with a model call running
// The CLI's folder goes first on PATH; it usually holds node too, which npm-installed CLIs need.
const cliPath = appCliPath(root);
const onPath = (p: string) => { process.env.PATH = dirname(p) + delimiter + process.env.PATH; };
if (cliPath) onPath(cliPath);
choose(appChoice(root));

// Settings (DECISION-4ec04257). On macOS and Linux the CLI's full path comes from the
// learner's own shell, as INSTALL.md does, since an app opened from the Dock has a bare PATH.
const cliName: Record<Cli, string> = { claude: 'Claude Code', codex: 'Codex', agy: 'Antigravity' };
const where = (cli: Cli) => new Promise<string | undefined>((resolve) => {
  if (process.platform === 'win32') return resolve(undefined);
  execFile(process.env.SHELL || '/bin/zsh', ['-ilc', `command -v ${cli}`], { timeout: 15_000 }, (_e, out) => {
    const p = String(out).trim().split('\n').at(-1)?.trim();
    resolve(p?.startsWith('/') ? p : undefined);
  });
});
ipcMain.handle('models', (_e, cli: Cli) => (clis.includes(cli) ? models(cli) : []));
ipcMain.handle('save-settings', async (_e, s: { cli: Cli; model?: string; effort?: string; light?: string }) => {
  if (!clis.includes(s.cli)) throw new Error('Pick Claude Code, Codex or Antigravity.');
  const model = String(s.model ?? '').trim();
  if (model && !okModel(model)) throw new Error('A model name has only letters, numbers and . - _ : / [ ]');
  const effort = efforts.find((x) => x === s.effort);
  const light = String(s.light ?? '').trim();
  if (light && light !== 'same' && !okModel(light)) throw new Error('A model name has only letters, numbers and . - _ : / [ ]');
  const path = await where(s.cli);
  if (path) onPath(path);
  try { await version(s.cli); } catch { throw new Error(`Can't run ${cliName[s.cli]}. Install it and sign in, then try again.`); }
  saveSettings(root, { cli: s.cli, cliPath: path, model: model || undefined, effort, light: light || undefined });
  choose(appChoice(root));
  return state();
});

// Everything the window needs to draw itself; `current` undefined = "new goal" screen.
// The probe's correct answers are sent only for questions already answered.
function state(current = lastGoal(root)) {
  const probe = current ? readProbe({ root, slug: current }) : undefined;
  const plan = current ? readPlan({ root, slug: current }) : undefined;
  return {
    goals: listGoals(root).map(({ slug, goal }) => ({ slug, goal, ...summary(slug) })), ideas: ideaCount(root), current, cli: appCli(root), ...appChoice(root), busy: current ? busy.has(current) : false,
    ...(current ? openGoal(root, current) : {}),
    probe: probe && { total: probe.questions.length, answers: probe.answers,
      questions: probe.questions.map((q, i) => (i < probe.answers.length ? q : { ...q, answer: undefined })) },
    plan: plan && probe ? evidence(plan, probe) : plan,
    // parts: the concept now's parts and which is taught; outlines: each concept's part names, once outlined.
    teach: current ? { concept: conceptNow(current), waiting: waiting({ root, slug: current }), parts: partsNow({ root, slug: current }),
      outlines: plan?.concepts.map((k, i) => readOutline({ root, slug: current }, i, k.name)?.map((p) => p.name) ?? null) ?? [] } : undefined,
    teachback: current ? { ...now({ root, slug: current }), waiting: backWaiting({ root, slug: current }) } : undefined,
    files: current ? filesNow({ root, slug: current }) : undefined,
  };
}
// The sidebar's orbit: concepts learned of the plan's, and whether a report reached the goal.
function summary(slug: string) {
  const concepts = readPlan({ root, slug })?.concepts ?? [];
  return { done: concepts.filter((k) => k.done).length, total: concepts.length, reached: reached({ root, slug }) };
}
const conceptNow = (slug: string) => current(readPlan({ root, slug }));

ipcMain.handle('state', () => state());
ipcMain.handle('pick', async () => (await dialog.showOpenDialog({ properties: ['openFile', 'multiSelections'] })).filePaths);
// Text files, PDFs and pictures (PNG, JPG), for every CLI (FR-4); their text is read in the
// background from here on, so the clarifying question never waits for it. Pages with
// pictures or handwriting are looked at after that (setEyes, below).
ipcMain.handle('create', (_e, title: string, files: string[] = []) => {
  const bad = files.filter((f) => !readable(f));
  if (bad.length) throw new Error(`Can't read ${bad.map((f) => basename(f)).join(', ')}. Add text files (Markdown, notes, transcripts, code), PDFs or pictures (PNG, JPG).`);
  const slug = createGoal(root, String(title).trim());
  for (const f of files) copyFileSync(f, join(root, slug, 'resources', basename(f)));
  docs({ root, slug }).catch(() => {}); // a failed read is retried by the call that needs it
  return state(slug);
});
ipcMain.handle('open', (_e, slug: string) => { setLastGoal(root, slug); return state(slug); });
// A learner message in teaching belongs to the concept being taught (FR-14),
// and in TeachBack to the round the learner is on.
const sures = ['Guessing', 'Unsure', 'Fairly sure', 'Certain'];
ipcMain.handle('send', (_e, slug: string, text: string, sure?: string) => {
  const g = { root, slug };
  if (openGoal(root, slug).goal.phase === 'teachback') {
    const r = now(g);
    if (r.round < 0 || !r.started) throw new Error('There is no TeachBack round open.');
    return addMessage(root, slug, 'learner', String(text), r.round, undefined, attempts(g),
      sures.includes(sure!) ? sure : undefined); // how sure, on an explanation
  }
  const i = openGoal(root, slug).goal.phase === 'teach' ? conceptNow(slug) : -1;
  return addMessage(root, slug, 'learner', String(text), i >= 0 ? i : undefined, undefined, undefined,
    i >= 0 && sures.includes(sure!) ? sure : undefined, i >= 0 ? partsNow(g)?.now : undefined); // how sure, on a lesson answer; its part
});
ipcMain.handle('start', (_e, slug: string) => { start({ root, slug }); return state(slug); });
ipcMain.handle('begin', (_e, slug: string) => { begin({ root, slug }); return state(slug); }); // Start round 1
ipcMain.handle('skip', (_e, slug: string) => { if (!busy.has(slug)) skip({ root, slug }); return state(slug); });
ipcMain.handle('answer', (_e, slug: string, a) => { recordAnswer(root, slug, a); return state(slug); });
ipcMain.handle('rename', (_e, slug: string, name: string) => { renameGoal(root, slug, name); return state(); });
// Delete moves the goal's folder to the Trash, so it can be put back.
// Its ideas leave Atlas with it, unless another goal taught them too (owner, 2026-12-17).
ipcMain.handle('remove', async (_e, slug: string) => {
  if (busy.has(slug)) throw new Error('Wait for the reply to finish, then delete this goal.');
  await removeGoal(root, slug, false, (dir) => shell.trashItem(dir));
  return state();
});
ipcMain.handle('knowledge', () => knowledge(root));
ipcMain.handle('forget', (_e, id: string) => { forget(root, String(id)); return knowledge(root); });
// Atlas (src/main/knowledge) changes only when the learner presses Update (FR-25):
// the window hears as each lesson goes in.
const changed = () => { for (const w of BrowserWindow.getAllWindows()) w.webContents.send('graph'); };
ipcMain.handle('update', () => { update({ root, cli: appCli(root), prompts }, changed); return knowledge(root); });
// Remove from this goal (and Put back) and I know this: counted at once, no model call. Test next: one Test call.
ipcMain.handle('remove-concept', (_e, goal: string, name: string, back?: boolean) => { removeConcept(root, String(goal), String(name), !!back); return knowledge(root); });
ipcMain.handle('know', (_e, goal: string, name: string) => { know(root, String(goal), String(name)); return knowledge(root); });
ipcMain.handle('test', async (_e, goal: string, answers: { name: string; question: string; answer: string }[]) => {
  const results = await test({ root, cli: appCli(root), prompts }, String(goal), Array.isArray(answers) ? answers.map((a) => ({ name: String(a?.name), question: String(a?.question), answer: String(a?.answer ?? '') })) : []);
  return { results, k: knowledge(root) };
});
// Notes are made from graph.json when asked (DECISION-SB-P05): one idea's, or all of them.
ipcMain.handle('note', (_e, id: string) => markdown(root, String(id)));
ipcMain.handle('save-note', async (e, id?: string, name?: string) => {
  const w = BrowserWindow.fromWebContents(e.sender)!;
  const file = (String(name ?? 'Atlas').replace(/[\\/:*?"<>|]/g, ' ').trim() || 'Note') + '.md';
  const r = await dialog.showSaveDialog(w, { defaultPath: join(app.getPath('downloads'), file), filters: [{ name: 'Markdown', extensions: ['md'] }] });
  if (!r.canceled && r.filePath) writeFileSync(r.filePath, markdown(root, id === undefined ? undefined : String(id)));
  return !r.canceled;
});
// One model call at a time per goal: whichever the goal waits on, or a New TeachBack.
// The reply so far goes to the window as it is written (NFR-7).
const call = (run: (c: Call) => Promise<void>) =>
  async (e: IpcMainInvokeEvent, slug: string) => {
    if (busy.has(slug)) return state(slug);
    busy.add(slug);
    const onText = (text: string) => { if (!e.sender.isDestroyed()) e.sender.send('partial', slug, text); };
    const onStep = (step: string) => { if (!e.sender.isDestroyed()) e.sender.send('step', slug, step); };
    try { await run({ root, slug, cli: appCli(root), prompts, onText, onStep }); } finally { busy.delete(slug); }
    return state(slug);
  };
ipcMain.handle('advance', call(async (c) => { await advance(c); await teach(c); await teachback(c); }));
ipcMain.handle('again', call(again));
// Side questions (src/main/aside, prompts/aside.md): apart from the lesson, so they don't wait on it
// or block it; one at a time per message. The answer so far streams as 'aside-partial'.
const asking = new Set<string>();
ipcMain.handle('side-chat', (_e, slug: string, at: number) => sideChat({ root, slug }, Number(at)));
ipcMain.handle('side-ask', async (e, slug: string, at: number, question: string) => {
  const key = `${slug}#${at}`;
  if (asking.has(key)) throw new Error('Wait for the answer to finish.');
  asking.add(key);
  const onText = (text: string) => { if (!e.sender.isDestroyed()) e.sender.send('aside-partial', slug, Number(at), text); };
  try { return await sideAsk({ root, slug, cli: appCli(root), prompts, onText }, Number(at), String(question)); } finally { asking.delete(key); }
});
// Plan review, before learning starts (prompts/plan.md "Review"): a typed change is one Change call.
ipcMain.handle('change-plan', (e, slug: string, text: string) => call((c) => changePlan(c, String(text)).then(() => {}))(e, slug));

// ---- a new version (src/main/update) ----
// The packaged app asks GitHub for the latest release once the window is up and every 12 hours.
// The window shows Update or Cancel; Cancel asks again next time the app opens.
let offer: Release | undefined;
const shown = (r: Release) => ({ version: r.version, headline: r.headline });
async function checkForUpdate(): Promise<void> {
  if (!app.isPackaged || offer) return;
  try { offer = await latest(app.getVersion()); } catch { return; } // offline: try again later
  if (offer) for (const w of BrowserWindow.getAllWindows()) w.webContents.send('new-version', shown(offer));
}
ipcMain.handle('app-version', () => app.getVersion()); // shown at the foot of Settings
ipcMain.handle('new-version', () => (offer ? shown(offer) : undefined));
let updating = false;
ipcMain.handle('install-update', async (e) => {
  if (!offer || updating) return;
  if (busy.size) throw new Error('Wait for the reply to finish, then update.');
  updating = true;
  try {
    const dir = await fetchRelease(offer, (share) => { if (!e.sender.isDestroyed()) e.sender.send('update-progress', share); });
    startSwap(dir);
  } catch (err) { updating = false; throw err; }
  setTimeout(() => app.quit(), 200); // the swap waits for this process to end, then opens the new version
});

// ---- looking at pages (src/main/docs, prompts/look.md) ----
// A hidden window draws PDF pages with the same PDF.js the app reads text with. It holds one
// document at a time and closes after a minute unused, or with the main window.
let drawer: Promise<BrowserWindow> | undefined;
let idle: NodeJS.Timeout | undefined;
function drawWindow(): Promise<BrowserWindow> {
  clearTimeout(idle);
  idle = setTimeout(() => { drawer?.then((w) => w.destroy()); drawer = undefined; }, 60_000);
  drawer ??= (async () => {
    const w = new BrowserWindow({ show: false, webPreferences: { sandbox: true } });
    w.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    w.webContents.on('will-navigate', (e) => e.preventDefault());
    if (process.env.ELECTRON_RENDERER_URL) await w.loadURL(`${process.env.ELECTRON_RENDERER_URL}/render.html`);
    else await w.loadFile(join(__dirname, '../renderer/render.html'));
    return w;
  })();
  return drawer;
}
setEyes({
  async render(pdf, page) {
    const w = await drawWindow();
    const id = createHash('sha256').update(pdf).digest('hex');
    if (!(await w.webContents.executeJavaScript(`hasPdf(${JSON.stringify(id)})`))) {
      await w.webContents.executeJavaScript(`loadPdf(${JSON.stringify(id)}, ${JSON.stringify(Buffer.from(pdf).toString('base64'))})`);
    }
    const url: string = await w.webContents.executeJavaScript(`drawPage(${JSON.stringify(id)}, ${Number(page)})`);
    return Buffer.from(url.slice(url.indexOf(',') + 1), 'base64');
  },
  look: (png) => ask({ cli: appCli(root), prompt: section(join(prompts, 'look.md'), 'Prompt'), images: [png], light: true }),
  crop(png, [l, t, w, h]) {
    const img = nativeImage.createFromBuffer(Buffer.from(png));
    const { width, height } = img.getSize();
    const x = Math.round(width * l / 100), y = Math.round(height * t / 100);
    const rect = { x, y, width: Math.min(width - x, Math.round(width * w / 100)), height: Math.min(height - y, Math.round(height * h / 100)) };
    if (rect.width < 8 || rect.height < 8) throw new Error('too small');
    return img.crop(rect).toPNG();
  },
});

// Saved web images: ma-image://goal/<goal>/<file>, served only from that goal's images/ folder.
// (A fixed host: Chromium would rewrite an all-digit goal name used as the host into an IP.)
// Explorables: ma-explore://goal/<goal>/<message>, below.
protocol.registerSchemesAsPrivileged(['ma-image', 'ma-explore'].map((scheme) => ({ scheme, privileges: { standard: true, secure: true } })));

// An explorable (NFR-8, AC-12) is the first ```explore block of a tutor message, found by
// the same Markdown parser the window uses. It is served as its own page, which the window
// shows in a frame sandboxed to a unique origin (no access to the app, no popups, no top
// navigation). Its policy allows inline script and style and nothing else (no fetches,
// files, framed addresses, workers or forms), it starts without WebRTC, and the window's
// own policy (frame-src ma-explore:, src/renderer/index.html) stops its frame loading
// anything else, even when the explorable navigates it.
const explorePolicy = "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; " +
  "form-action 'none'; base-uri 'none'; sandbox allow-scripts";
const noWebRTC = "for (const k of ['RTCPeerConnection', 'webkitRTCPeerConnection']) delete window[k];";
// Those are page rules, and an explorable can nest frames (srcdoc, javascript:) whose own
// scripts run outside them, so the browser itself keeps the window off the network. The
// window never needs it: it loads the app's files, and the tutor's web images come through
// the main process (Node's fetch, which none of this touches). No host name resolves, every
// request goes to a proxy that is not there (set when ready), and WebRTC never uses UDP or
// lists this computer's addresses, which would also raise macOS's local network prompt.
// In development the Vite server on localhost stays reachable.
const dev = !!process.env.ELECTRON_RENDERER_URL;
app.commandLine.appendSwitch('host-resolver-rules', dev ? 'MAP * ~NOTFOUND, EXCLUDE localhost' : 'MAP * ~NOTFOUND');
app.commandLine.appendSwitch('force-webrtc-ip-handling-policy', 'disable_non_proxied_udp');
function explorable(text: string): string | undefined {
  const md = new Marked();
  let html: string | undefined;
  md.walkTokens(md.lexer(text), (t) => { if (html === undefined && t.type === 'code' && t.lang === 'explore') html = t.text; });
  return html;
}

// Goals saved while the app was called Master Anything come along to the Orbit folder.
if (!process.env.MA_ROOT) try { carryOver(root, oldRoot); } catch (e) { console.error('Could not move the Master Anything folder:', e); }

app.whenReady().then(async () => {
  await session.defaultSession.setProxy({ proxyRules: 'http://127.0.0.1:9', proxyBypassRules: dev ? '' : '<-loopback>' });
  // The packaged app takes its icon from build/icon.icns; in development, set the dock's.
  if (!app.isPackaged && process.platform === 'darwin') app.dock?.setIcon(join(__dirname, '../../build/icon.png'));
  protocol.handle('ma-image', (req) => {
    const [, slug, file, ...rest] = new URL(req.url).pathname.split('/').map(decodeURIComponent);
    if (rest.length || !listGoals(root).some((g) => g.slug === slug) || !/^[0-9a-f]{16}\.(png|jpg|gif|webp)$/.test(file ?? '')) {
      return new Response('Not found', { status: 404 });
    }
    return net.fetch(pathToFileURL(join(root, slug, 'images', file)).toString());
  });
  protocol.handle('ma-explore', (req) => {
    const [, slug, n, ...rest] = new URL(req.url).pathname.split('/').map(decodeURIComponent);
    const m = !rest.length && /^\d+$/.test(n ?? '') && listGoals(root).some((g) => g.slug === slug) ? openGoal(root, slug).chat[+n] : undefined;
    const html = m?.role === 'tutor' ? explorable(m.text) : undefined;
    if (html === undefined) return new Response('Not found', { status: 404 });
    const page = `<!doctype html><meta charset="utf-8"><style>html{background:#fff;color:#33302B;font:15px/1.5 system-ui,sans-serif}body{margin:16px}</style>` +
      `<script>${noWebRTC}</script>${html}`;
    return new Response(page, { headers: { 'content-type': 'text/html; charset=utf-8', 'content-security-policy': explorePolicy } });
  });
  const win = new BrowserWindow({
    width: 1100, height: 720, minWidth: 720, minHeight: 480, title: 'Orbit',
    titleBarStyle: 'hiddenInset', trafficLightPosition: { x: 18, y: 18 },
    backgroundColor: '#FFFEFB', // no white flash on open
    webPreferences: { preload: join(__dirname, '../preload/index.js') },
  });
  // Links in tutor replies (Sources) open in the learner's browser; the window never navigates away.
  const external = (url: string) => { if (/^https:\/\//i.test(url)) shell.openExternal(url); };
  win.webContents.setWindowOpenHandler(({ url }) => { external(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (e, url) => { if (url !== win.webContents.getURL()) { e.preventDefault(); external(url); } });
  win.webContents.setWebRTCIPHandlingPolicy('disable_non_proxied_udp'); // as the switch above, for this window's own frames
  win.on('closed', () => { drawer?.then((w) => w.destroy()); drawer = undefined; clearTimeout(idle); });
  if (process.env.ELECTRON_RENDERER_URL) win.loadURL(process.env.ELECTRON_RENDERER_URL);
  else win.loadFile(join(__dirname, '../renderer/index.html'));
  win.webContents.once('did-finish-load', () => setTimeout(checkForUpdate, 3_000));
  setInterval(checkForUpdate, 12 * 60 * 60 * 1000);
});
app.on('window-all-closed', () => app.quit());
