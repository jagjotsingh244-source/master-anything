// Electron main process: one window, and IPC over the goal-folder storage
// and the probe and plan phases.
import { app, BrowserWindow, dialog, ipcMain } from 'electron';
import { copyFileSync } from 'node:fs';
import { basename, extname, join } from 'node:path';
import { addMessage, appCli, createGoal, lastGoal, listGoals, openGoal, setLastGoal, defaultRoot as root } from './storage/index.ts';
import { readProbe, readable, recordAnswer } from './probe/index.ts';
import { advance, readPlan } from './plan/index.ts';

// ponytail: prompts/ is read from the repo next to out/; T6 packaging must ship it beside the app.
const prompts = join(__dirname, '../../prompts');
const busy = new Set<string>(); // goals with a model call running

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
  };
}

ipcMain.handle('state', () => state());
ipcMain.handle('pick', async () => (await dialog.showOpenDialog({ properties: ['openFile', 'multiSelections'] })).filePaths);
ipcMain.handle('create', (_e, title: string, files: string[] = []) => {
  const bad = appCli(root) === 'agy' ? files.filter((f) => !readable.includes(extname(f).toLowerCase())) : [];
  if (bad.length) throw new Error(`Antigravity can't read ${bad.map((f) => basename(f)).join(', ')}. Add Markdown, text, transcript or PDF files.`);
  const slug = createGoal(root, String(title).trim());
  for (const f of files) copyFileSync(f, join(root, slug, 'resources', basename(f)));
  return state(slug);
});
ipcMain.handle('open', (_e, slug: string) => { setLastGoal(root, slug); return state(slug); });
ipcMain.handle('send', (_e, slug: string, text: string) => addMessage(root, slug, 'learner', String(text)));
ipcMain.handle('answer', (_e, slug: string, a) => { recordAnswer(root, slug, a); return state(slug); });
ipcMain.handle('advance', async (_e, slug: string) => {
  if (busy.has(slug)) return state(slug);
  busy.add(slug);
  try { await advance({ root, slug, cli: appCli(root), prompts }); } finally { busy.delete(slug); }
  return state(slug);
});

app.whenReady().then(() => {
  const win = new BrowserWindow({
    width: 1100, height: 720, minWidth: 720, minHeight: 480, title: 'Master Anything',
    titleBarStyle: 'hiddenInset', trafficLightPosition: { x: 18, y: 18 },
    backgroundColor: '#FFFEFB', // no white flash on open
    webPreferences: { preload: join(__dirname, '../preload/index.js') },
  });
  if (process.env.ELECTRON_RENDERER_URL) win.loadURL(process.env.ELECTRON_RENDERER_URL);
  else win.loadFile(join(__dirname, '../renderer/index.html'));
});
app.on('window-all-closed', () => app.quit());
