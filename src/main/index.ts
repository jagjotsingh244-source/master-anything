// Electron main process: one window, and IPC over the goal-folder storage.
import { app, BrowserWindow, ipcMain, nativeTheme } from 'electron';
import { join } from 'node:path';
import { addMessage, createGoal, lastGoal, listGoals, openGoal, setLastGoal, defaultRoot as root } from './storage/index.ts';

// Everything the window needs to draw itself; `current` undefined = "new goal" screen.
function state(current = lastGoal(root)) {
  return { goals: listGoals(root), current, ...(current ? openGoal(root, current) : {}) };
}

ipcMain.handle('state', () => state());
ipcMain.handle('create', (_e, title: string) => state(createGoal(root, String(title).trim())));
ipcMain.handle('open', (_e, slug: string) => { setLastGoal(root, slug); return state(slug); });
ipcMain.handle('send', (_e, slug: string, text: string) => addMessage(root, slug, 'learner', String(text)));

app.whenReady().then(() => {
  const win = new BrowserWindow({
    width: 1100, height: 720, minWidth: 720, minHeight: 480, title: 'Master Anything',
    titleBarStyle: 'hiddenInset', trafficLightPosition: { x: 18, y: 18 },
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#22211E' : '#FFFEFB', // no white flash on open
    webPreferences: { preload: join(__dirname, '../preload/index.js') },
  });
  if (process.env.ELECTRON_RENDERER_URL) win.loadURL(process.env.ELECTRON_RENDERER_URL);
  else win.loadFile(join(__dirname, '../renderer/index.html'));
});
app.on('window-all-closed', () => app.quit());
