// The only bridge the page gets: storage and phase calls, no Node access.
import { contextBridge, ipcRenderer, webUtils } from 'electron';

const api = {
  state: () => ipcRenderer.invoke('state'),
  pick: (): Promise<string[]> => ipcRenderer.invoke('pick'),
  pathOf: (file: File) => webUtils.getPathForFile(file), // for files dropped on the page
  create: (title: string, files: string[]) => ipcRenderer.invoke('create', title, files),
  open: (slug: string) => ipcRenderer.invoke('open', slug),
  send: (slug: string, text: string, sure?: string) => ipcRenderer.invoke('send', slug, text, sure), // sure: how sure, on a lesson answer
  answer: (slug: string, a: { choice: string; confidence: string; reasoning: string }) => ipcRenderer.invoke('answer', slug, a),
  advance: (slug: string) => ipcRenderer.invoke('advance', slug),
  start: (slug: string) => ipcRenderer.invoke('start', slug),
  changePlan: (slug: string, text: string) => ipcRenderer.invoke('change-plan', slug, text), // plan review: a typed change
  skip: (slug: string) => ipcRenderer.invoke('skip', slug),
  again: (slug: string) => ipcRenderer.invoke('again', slug),
  begin: (slug: string) => ipcRenderer.invoke('begin', slug),
  rename: (slug: string, name: string) => ipcRenderer.invoke('rename', slug, name),
  remove: (slug: string) => ipcRenderer.invoke('remove', slug), // its ideas leave Atlas with it
  models: (cli: string): Promise<string[]> => ipcRenderer.invoke('models', cli),
  saveSettings: (s: { cli: string; model: string; effort: string }) => ipcRenderer.invoke('save-settings', s),
  knowledge: () => ipcRenderer.invoke('knowledge'),
  forget: (id: string) => ipcRenderer.invoke('forget', id), // a deleted goal's kept ideas
  update: () => ipcRenderer.invoke('update'), // add the lessons since the last update, then work out where each goal can go next
  removeConcept: (goal: string, name: string, back?: boolean) => ipcRenderer.invoke('remove-concept', goal, name, back), // Remove from this goal; back: put it back
  know: (goal: string, name: string) => ipcRenderer.invoke('know', goal, name), // I know this, on a next concept
  test: (goal: string, answers: { name: string; question: string; answer: string }[]) => ipcRenderer.invoke('test', goal, answers), // Test next
  note: (id: string): Promise<string> => ipcRenderer.invoke('note', id), // one idea's note as Markdown
  saveNote: (id?: string, name?: string): Promise<boolean> => ipcRenderer.invoke('save-note', id, name), // no id: every note
  onGraph: (f: () => void) => {
    const h = () => f();
    ipcRenderer.on('graph', h);
    return () => { ipcRenderer.off('graph', h); };
  },
  // The reply so far while a model call runs; returns a function that stops listening.
  onPartial: (f: (slug: string, text: string) => void) => {
    const h = (_e: unknown, slug: string, text: string) => f(slug, text);
    ipcRenderer.on('partial', h);
    return () => { ipcRenderer.off('partial', h); };
  },
  // What the model is doing meanwhile: thinking, searching the web, reading a page, writing.
  onStep: (f: (slug: string, step: string) => void) => {
    const h = (_e: unknown, slug: string, step: string) => f(slug, step);
    ipcRenderer.on('step', h);
    return () => { ipcRenderer.off('step', h); };
  },
  // A newer release (src/main/update): asked for on open, told as it is found; Update installs it and restarts.
  appVersion: () => ipcRenderer.invoke('app-version') as Promise<string>,
  newVersion: () => ipcRenderer.invoke('new-version'),
  onNewVersion: (f: (v: { version: string; headline: string }) => void) => {
    const h = (_e: unknown, v: { version: string; headline: string }) => f(v);
    ipcRenderer.on('new-version', h);
    return () => { ipcRenderer.off('new-version', h); };
  },
  installUpdate: () => ipcRenderer.invoke('install-update'),
  // Side questions about one message (prompts/aside.md)
  sideChat: (slug: string, at: number) => ipcRenderer.invoke('side-chat', slug, at),
  sideAsk: (slug: string, at: number, question: string) => ipcRenderer.invoke('side-ask', slug, at, question),
  onSidePartial: (f: (slug: string, at: number, text: string) => void) => {
    const h = (_e: unknown, slug: string, at: number, text: string) => f(slug, at, text);
    ipcRenderer.on('aside-partial', h);
    return () => { ipcRenderer.off('aside-partial', h); };
  },
  onUpdateProgress: (f: (share: number) => void) => {
    const h = (_e: unknown, share: number) => f(share);
    ipcRenderer.on('update-progress', h);
    return () => { ipcRenderer.off('update-progress', h); };
  },
};
contextBridge.exposeInMainWorld('api', api);
export type Api = typeof api;
