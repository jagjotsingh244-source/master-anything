import { resolve } from 'node:path';
import { defineConfig } from 'electron-vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  main: {},
  preload: {},
  // render.html: the hidden window that draws PDF pages as pictures (src/main/index.ts).
  renderer: { plugins: [react()], build: { rollupOptions: { input: {
    index: resolve(__dirname, 'src/renderer/index.html'), render: resolve(__dirname, 'src/renderer/render.html') } } } },
});
