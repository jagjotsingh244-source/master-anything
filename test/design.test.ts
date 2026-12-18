// T1B: the agreed UI design is written down and covers every screen.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const doc = readFileSync(new URL('../docs/DESIGN.md', import.meta.url), 'utf8');

test('DESIGN.md covers every screen', () => {
  for (const s of ['New goal', 'Probe question', 'Plan', 'Teach chat', 'TeachBack', 'CLI connection status'])
    assert.match(doc, new RegExp(`^### \\d\\. ${s}`, 'm'), s);
});

test('DESIGN.md fixes layout, colours, type and components', () => {
  for (const h of ['Layout', 'Colour tokens', 'Type', 'Components'])
    assert.match(doc, new RegExp(`^## ${h}$`, 'm'), h);
});

test('the colour tokens in DESIGN.md are the ones the window uses', () => {
  const css = readFileSync(new URL('../src/renderer/src/styles.css', import.meta.url), 'utf8');
  const tokens = [...doc.matchAll(/^\| `([a-z0-9-]+)` \| `(#[0-9A-F]{6})` \|/gim)];
  assert.ok(tokens.length >= 15);
  for (const [, name, value] of tokens) {
    const used = css.match(new RegExp(`--${name}:\\s*(#[0-9A-F]{6})`, 'i'))?.[1];
    if (used) assert.equal(used.toUpperCase(), value.toUpperCase(), name);
  }
  assert.match(css, /--box:/, 'generated text sits in boxes (DECISION-0240f5b5)');
});

test('probe design keeps the AC-2 controls', () => {
  for (const w of ["I don't know", 'How sure are you?', 'Guessing', 'Certain', 'Reasoning'])
    assert.ok(doc.includes(w), w);
});

test('top-bar buttons sit above the window drag strip, so every part of them takes clicks', () => {
  const css = readFileSync(new URL('../src/renderer/src/styles.css', import.meta.url), 'utf8');
  const strip = Number(css.match(/\.app::before \{[^}]*-webkit-app-region: drag;[^}]*z-index: (\d+)/)?.[1]);
  const button = css.match(/\.top button \{([^}]*)\}/)?.[1] ?? '';
  assert.match(button, /-webkit-app-region: no-drag/);
  assert.ok(Number(button.match(/z-index: (\d+)/)?.[1]) > strip && /position: relative/.test(button));
});

test('Settings shows the running version (FR-13d)', () => {
  const read = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
  assert.match(read('src/main/index.ts'), /ipcMain\.handle\('app-version', \(\) => app\.getVersion\(\)\)/);
  assert.match(read('src/preload/index.ts'), /appVersion: \(\) => ipcRenderer\.invoke\('app-version'\)/);
  assert.match(read('src/renderer/src/main.tsx'), /<p className="app-version">Orbit \{appVersion\}<\/p>/);
  assert.match(doc, /\*\*Version\*\*/);
});
