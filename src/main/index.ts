// Electron main process: one window, and IPC over the goal-folder storage
// and the probe, plan, teach and final phases.
import { app, BrowserWindow, dialog, ipcMain, net, protocol, shell, type IpcMainInvokeEvent } from 'electron';
import { copyFileSync } from 'node:fs';
import { basename, delimiter, dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { addMessage, appCli, appCliPath, createGoal, lastGoal, listGoals, openGoal, setLastGoal, defaultRoot as root } from './storage/index.ts';
import { type Call, readProbe, recordAnswer } from './probe/index.ts';
import { docs, filesNow, readable } from './docs/index.ts';
import { advance, readPlan } from './plan/index.ts';
import { current, skip, start, teach, waiting } from './teach/index.ts';
import { attempts, final, now, retake, waiting as finalWaiting } from './final/index.ts';

// prompts/ ships inside the packaged app beside out/ (scripts/release.mjs).
const prompts = join(__dirname, '../../prompts');
const busy = new Set<string>(); // goals with a model call running
// The CLI's folder goes first on PATH; it usually holds node too, which npm-installed CLIs need.
const cliPath = appCliPath(root);
if (cliPath) process.env.PATH = dirname(cliPath) + delimiter + process.env.PATH;

// Everything the window needs to draw itself; `current` undefined = "new goal" screen.
// The probe's correct answers are sent only for questions already answered.
function state(current = lastGoal(root)) {
  const probe = current ? readProbe({ root, slug: current }) : undefined;
  return {
    goals: listGoals(root), current, cli: appCli(root), busy: current ? busy.has(current) : false,
    ...(current ? openGoal(root, current) : {}),
    probe: probe && { total: probe.questions.length, answers: probe.answers,
      questions: probe.questions.map((q, i) => (i < probe.answers.length ? q : { ...q, answer: undefined })) },
    plan: current ? readPlan({ root, slug: current }) : undefined,
    teach: current ? { concept: conceptNow(current), waiting: waiting({ root, slug: current }) } : undefined,
    final: current ? { ...now({ root, slug: current }), waiting: finalWaiting({ root, slug: current }) } : undefined,
    files: current ? filesNow({ root, slug: current }) : undefined,
  };
}
const conceptNow = (slug: string) => current(readPlan({ root, slug }));

ipcMain.handle('state', () => state());
ipcMain.handle('pick', async () => (await dialog.showOpenDialog({ properties: ['openFile', 'multiSelections'] })).filePaths);
// Text files and PDFs only, for every CLI (FR-4); their text is read in the
// background from here on, so the clarifying question never waits for it.
ipcMain.handle('create', (_e, title: string, files: string[] = []) => {
  const bad = files.filter((f) => !readable(f));
  if (bad.length) throw new Error(`Can't read ${bad.map((f) => basename(f)).join(', ')}. Add text files (Markdown, notes, transcripts, code) or PDFs.`);
  const slug = createGoal(root, String(title).trim());
  for (const f of files) copyFileSync(f, join(root, slug, 'resources', basename(f)));
  docs({ root, slug }).catch(() => {}); // a failed read is retried by the call that needs it
  return state(slug);
});
ipcMain.handle('open', (_e, slug: string) => { setLastGoal(root, slug); return state(slug); });
// A learner message in teaching belongs to the concept being taught (FR-14),
// and in the final challenge to the question being answered.
ipcMain.handle('send', (_e, slug: string, text: string) => {
  const g = { root, slug };
  if (openGoal(root, slug).goal.phase === 'final') {
    const q = now(g).question;
    return addMessage(root, slug, 'learner', String(text), q >= 0 ? q : undefined, undefined, attempts(g));
  }
  const i = openGoal(root, slug).goal.phase === 'teach' ? conceptNow(slug) : -1;
  return addMessage(root, slug, 'learner', String(text), i >= 0 ? i : undefined);
});
ipcMain.handle('start', (_e, slug: string) => { start({ root, slug }); return state(slug); });
ipcMain.handle('skip', (_e, slug: string) => { if (!busy.has(slug)) skip({ root, slug }); return state(slug); });
ipcMain.handle('answer', (_e, slug: string, a) => { recordAnswer(root, slug, a); return state(slug); });
// One model call at a time per goal: whichever the goal waits on, or a New challenge.
// The reply so far goes to the window as it is written (NFR-7).
const call = (run: (c: Call) => Promise<void>) =>
  async (e: IpcMainInvokeEvent, slug: string) => {
    if (busy.has(slug)) return state(slug);
    busy.add(slug);
    const onText = (text: string) => { if (!e.sender.isDestroyed()) e.sender.send('partial', slug, text); };
    try { await run({ root, slug, cli: appCli(root), prompts, onText }); } finally { busy.delete(slug); }
    return state(slug);
  };
ipcMain.handle('advance', call(async (c) => { await advance(c); await teach(c); await final(c); }));
ipcMain.handle('retake', call(retake));

// Saved web images: ma-image://goal/<goal>/<file>, served only from that goal's images/ folder.
// (A fixed host: Chromium would rewrite an all-digit goal name used as the host into an IP.)
protocol.registerSchemesAsPrivileged([{ scheme: 'ma-image', privileges: { standard: true, secure: true } }]);

app.whenReady().then(() => {
  // The packaged app takes its icon from build/icon.icns; in development, set the dock's.
  if (!app.isPackaged && process.platform === 'darwin') app.dock?.setIcon(join(__dirname, '../../build/icon.png'));
  protocol.handle('ma-image', (req) => {
    const [, slug, file, ...rest] = new URL(req.url).pathname.split('/').map(decodeURIComponent);
    if (rest.length || !listGoals(root).some((g) => g.slug === slug) || !/^[0-9a-f]{16}\.(png|jpg|gif|webp)$/.test(file ?? '')) {
      return new Response('Not found', { status: 404 });
    }
    return net.fetch(pathToFileURL(join(root, slug, 'images', file)).toString());
  });
  const win = new BrowserWindow({
    width: 1100, height: 720, minWidth: 720, minHeight: 480, title: 'Master Anything',
    titleBarStyle: 'hiddenInset', trafficLightPosition: { x: 18, y: 18 },
    backgroundColor: '#FFFEFB', // no white flash on open
    webPreferences: { preload: join(__dirname, '../preload/index.js') },
  });
  // Links in tutor replies (Sources) open in the learner's browser; the window never navigates away.
  const external = (url: string) => { if (/^https:\/\//i.test(url)) shell.openExternal(url); };
  win.webContents.setWindowOpenHandler(({ url }) => { external(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (e, url) => { if (url !== win.webContents.getURL()) { e.preventDefault(); external(url); } });
  if (process.env.ELECTRON_RENDERER_URL) win.loadURL(process.env.ELECTRON_RENDERER_URL);
  else win.loadFile(join(__dirname, '../renderer/index.html'));
});
app.on('window-all-closed', () => app.quit());
