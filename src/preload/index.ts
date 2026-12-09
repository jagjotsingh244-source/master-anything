// The only bridge the page gets: storage and phase calls, no Node access.
import { contextBridge, ipcRenderer, webUtils } from 'electron';

const api = {
  state: () => ipcRenderer.invoke('state'),
  pick: (): Promise<string[]> => ipcRenderer.invoke('pick'),
  pathOf: (file: File) => webUtils.getPathForFile(file), // for files dropped on the page
  create: (title: string, files: string[]) => ipcRenderer.invoke('create', title, files),
  open: (slug: string) => ipcRenderer.invoke('open', slug),
  send: (slug: string, text: string) => ipcRenderer.invoke('send', slug, text),
  answer: (slug: string, a: { choice: string; confidence: string; reasoning: string }) => ipcRenderer.invoke('answer', slug, a),
  advance: (slug: string) => ipcRenderer.invoke('advance', slug),
  start: (slug: string) => ipcRenderer.invoke('start', slug),
  skip: (slug: string) => ipcRenderer.invoke('skip', slug),
  retake: (slug: string) => ipcRenderer.invoke('retake', slug),
};
contextBridge.exposeInMainWorld('api', api);
export type Api = typeof api;
