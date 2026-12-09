// The only bridge the page gets: four storage calls, no Node access.
import { contextBridge, ipcRenderer } from 'electron';

const api = {
  state: () => ipcRenderer.invoke('state'),
  create: (title: string) => ipcRenderer.invoke('create', title),
  open: (slug: string) => ipcRenderer.invoke('open', slug),
  send: (slug: string, text: string) => ipcRenderer.invoke('send', slug, text),
};
contextBridge.exposeInMainWorld('api', api);
export type Api = typeof api;
