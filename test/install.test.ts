// T6: the pasted install link (FR-1, FR-2, NFR-3, AC-1), the README (AC-8, NFR-6).
// AC-1 itself is proven by hand on clean machines; these check the text it runs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { appCli, appCliPath } from '../src/main/storage/index.ts';

const read = (f: string) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
const doc = read('INSTALL.md');
const readme = read('README.md');
const { version } = JSON.parse(read('package.json'));
const blocks = [...doc.matchAll(/```(\w*)\n([\s\S]*?)```/g)].map(([, lang, code]) => ({ lang, code }));
const block = (lang: string, has: string) => blocks.find((b) => b.lang === lang && b.code.includes(has))!.code;

test('the agent asks for consent before any command (NFR-3)', () => {
  const ask = doc.indexOf('(yes/no)');
  assert.ok(ask > 0 && ask < doc.indexOf('```'));
  assert.match(doc, /If the answer is not yes, stop/);
});

test('every command block is for macOS (sh) or Windows (powershell)', () => {
  assert.deepEqual([...new Set(blocks.map((b) => b.lang))].sort(), ['powershell', 'sh']);
  assert.equal(blocks.length, 4); // install + connect per system
});

test('downloads are pinned to this version and checked against the hash in the Files table', () => {
  const urls = doc.match(/https:\/\/github\.com\/\S+?\.zip/g)!;
  for (const u of urls) assert.match(u, new RegExp(`/releases/download/v${version}/Master-Anything-${version}-(mac|win)\\.zip$`));
  for (const [os, lang] of [['mac', 'sh'], ['win', 'powershell']]) {
    const sha = doc.match(new RegExp(`-${os}\\.zip.*?([0-9a-f]{64})`))![1];
    assert.ok(block(lang, 'curl').includes(sha), `${os} block checks the table's hash`);
  }
});

test('an older copy is moved aside, never force-deleted (Codex refuses rm -rf, AC-1 run 2026-12-09)', () => {
  assert.doesNotMatch(doc, /rm -rf|Remove-Item/);
});

test('connect only names the CLIs the app supports', () => {
  assert.match(read('src/main/cli/index.ts'), /type Cli = 'claude' \| 'codex' \| 'agy';/);
  assert.match(doc, /`claude` \(Claude Code\), `codex` \(Codex\) or `agy` \(Antigravity\)/);
});

test('the macOS connect block writes cli and cliPath and keeps lastGoal', { skip: process.platform !== 'darwin' }, () => {
  const home = mkdtempSync(join(tmpdir(), 'ma-install-'));
  const root = join(home, 'Documents', 'Master Anything');
  mkdirSync(root, { recursive: true });
  writeFileSync(join(root, 'app.json'), '{"lastGoal":"ru"}');
  const code = block('sh', 'plutil').replace(/^open .*$/m, '').replace('cli=claude', 'cli=sh'); // sh stands in for a CLI
  execFileSync('sh', ['-c', code], { env: { ...process.env, HOME: home } });
  assert.equal(appCli(root), 'sh');
  assert.equal(appCliPath(root), execFileSync('sh', ['-c', 'command -v sh'], { encoding: 'utf8' }).trim());
  assert.equal(JSON.parse(readFileSync(join(root, 'app.json'), 'utf8')).lastGoal, 'ru');
});

test('README covers install, workflow and design choices, and links the pinned INSTALL.md (AC-8, NFR-6)', () => {
  // Workflow under How it works, one section per step; design choices under Engineering decisions.
  for (const h of ['How it works', 'Engineering decisions', 'Install and develop', 'Credits']) assert.match(readme, new RegExp(`^## ${h}$`, 'm'), h);
  for (const h of ['Install', '1. Probe', '2. Plan', '3. Teaching', '4. Final challenge', '5. Second Brain', 'Why a CLI', 'Context engineering'])
    assert.match(readme, new RegExp(`^### ${h}`, 'm'), h);
  assert.ok(readme.includes(`https://raw.githubusercontent.com/jagjotsingh244-source/master-anything/v${version}/INSTALL.md`));
  assert.match(readme, /learnharness/);
});

test('README shows the probe, teaching and final challenge, and every image it shows exists (AC-8)', () => {
  const images = [...readme.matchAll(/!\[[^\]]*\]\(([^)\s]+)\)|<img src="([^"]+)"/g)].map((m) => m[1] ?? m[2]);
  for (const shot of ['probe', 'teach', 'final']) assert.ok(images.some((i) => i.startsWith(`docs/screenshots/${shot}`)), shot);
  for (const i of images) assert.ok(existsSync(new URL(`../${i}`, import.meta.url)), i);
});
