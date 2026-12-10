// Window text rules (T9): what a streaming reply shows, model habits tidied
// before display, and which dollar signs are formulas (NFR-7, AC-11, FR-10).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { blockMath, inlineMath, streaming, tidy } from '../src/renderer/src/text.ts';

test('a streaming reply never shows the hidden last lines, even half written', () => {
  assert.equal(streaming('Close, but…\n\nWhat happens if…?\n\nAnswer: wro'), 'Close, but…\n\nWhat happens if…?');
  assert.equal(streaming('What happens if…?\n\nAns'), 'What happens if…?', 'a line that may become Answer: waits');
  assert.equal(streaming('What happens if…?\n\n```\nAnswer: right\n```\nNote: use cricket'), 'What happens if…?', 'and its code fence');
  assert.equal(streaming('Good outline.\n\nMark: Liquidity = solid\nMark: Infl'), 'Good outline.');
  assert.equal(streaming('Good outline.\n\n**Mark'), 'Good outline.');
  assert.equal(streaming('A pod wraps containers.\n\nAn'), 'A pod wraps containers.', '"An" may still become Answer:');
  assert.equal(streaming('A pod wraps containers.\n\nAnd'), 'A pod wraps containers.\n\nAnd', '"And" cannot');
  assert.equal(streaming('Note that Python stops at 1000 calls.'), 'Note that Python stops at 1000 calls.');
});

test('a fenced quote is unwrapped into a real quote; other code blocks stay', () => {
  const fenced = 'Priya put it well:\n\n```\n> Think of a phone book.\n> — team-call.vtt\n```\n\nSo…';
  assert.equal(tidy(fenced), 'Priya put it well:\n\n> Think of a phone book.\n> — team-call.vtt\n\n\nSo…');
  assert.equal(tidy('```\n> A quote\n```\nSo…'), '> A quote\n\nSo…', 'the next line never joins the quote');
  assert.equal(tidy('Priya said:\n\n```\n> The scan'), 'Priya said:\n\n> The scan', 'a quote still being written');
  assert.equal(tidy('Look:\n\n```sql\nSELECT'), 'Look:\n\n```sql\nSELECT', 'code still being written stays code');
  const code = '```sql\nSELECT 1;\n```';
  assert.equal(tidy(code), code);
  assert.equal(tidy('```\nLimit (rows=20)\n  -> Sort\n— slow-queries.md, The orders page\n```\n\nNext'),
    '```\nLimit (rows=20)\n  -> Sort\n```\n\n— slow-queries.md, The orders page\n\nNext', 'the source line becomes a caption');
  const explore = '```explore\n<p>Drag the slider</p>\n— still the explorable\n```';
  assert.equal(tidy(explore), explore, 'never inside a visual');
  assert.equal(tidy('```\na\n```\ntext\n— not a caption\n```\nb\n```'), '```\na\n```\ntext\n— not a caption\n```\nb\n```', 'never across fences');
  assert.equal(tidy('```mermaid\nflowchart BTW\n    A --> B\n```'), '```mermaid\nflowchart BT\n    A --> B\n```');
  assert.equal(tidy('```mermaid\nflowchart LR\n    A --> B\n```'), '```mermaid\nflowchart LR\n    A --> B\n```');
});

test('formulas: $…$ and $$…$$ are maths, money is not', () => {
  const inline = (s: string) => { const m = s.match(inlineMath); return m && (m[1] ?? m[2]); };
  assert.equal(inline('$A = P(1 + r)^n$ grows'), 'A = P(1 + r)^n');
  assert.equal(inline('$$\\frac{a}{b}$$ here'), '\\frac{a}{b}');
  assert.equal(inline('$5 and $10 a month'), null, 'two prices');
  assert.equal(inline('$ x $'), null, 'spaces inside the dollars');
  assert.equal(inline('$5 to $6$'), null, 'a space before the closing dollar means money');
  assert.equal(inline('$x$5'), null, 'a digit right after the closing dollar means money');
  assert.equal(inline('$\\$5$'), '\\$5', 'an escaped dollar inside a formula');
  assert.equal('$$\nE = mc^2\n$$\n'.match(blockMath)?.[1].trim(), 'E = mc^2');
});
