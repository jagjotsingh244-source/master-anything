// T1B: the agreed UI design is written down and covers every screen.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const doc = readFileSync(new URL('../docs/DESIGN.md', import.meta.url), 'utf8');

test('DESIGN.md covers every screen', () => {
  for (const s of ['New goal', 'Probe question', 'Plan', 'Teach chat', 'Final project', 'CLI connection status'])
    assert.match(doc, new RegExp(`^### \\d\\. ${s}`, 'm'), s);
});

test('DESIGN.md fixes layout, colours, type and components', () => {
  for (const h of ['Layout', 'Colour tokens', 'Type', 'Components'])
    assert.match(doc, new RegExp(`^## ${h}$`, 'm'), h);
});

test('probe design keeps the AC-2 controls', () => {
  for (const w of ["I don't know", 'slider', 'Reasoning'])
    assert.ok(doc.includes(w), w);
});
