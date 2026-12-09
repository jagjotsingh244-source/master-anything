// Uses a fake CLI on PATH so tests spend no subscription tokens.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, realpathSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, delimiter } from 'node:path';
import { ask } from '../src/main/cli/index.ts';

// Echoes argv, cwd and stdin back; "agy" answers in stream-json; FAIL / HANG misbehave.
const fake = `#!/usr/bin/env node
const name = require('path').basename(process.argv[1]);
let input = '';
process.stdin.on('data', (d) => (input += d)).on('end', () => {
  if (input.includes('FAIL')) { process.stderr.write('boom'); process.exit(3); }
  if (input.includes('HANG')) return setInterval(() => {}, 1000);
  const echo = JSON.stringify({ argv: process.argv.slice(2), cwd: process.cwd(), input });
  if (name !== 'agy') return process.stdout.write(echo + '\\n');
  console.log(JSON.stringify({ event: 'init' }));
  console.log(JSON.stringify({ event: 'result', result: { status: 'SUCCESS', response: echo + '\\n' } }));
});
`;

before(() => {
  const bin = mkdtempSync(join(tmpdir(), 'fake-cli-'));
  for (const n of ['claude', 'codex', 'agy']) writeFileSync(join(bin, n), fake, { mode: 0o755 });
  process.env.PATH = bin + delimiter + process.env.PATH;
});

const call = async (o: Parameters<typeof ask>[0]) => JSON.parse(await ask(o));

test('claude: text only, prompt and context on stdin', async () => {
  const r = await call({ cli: 'claude', prompt: 'Q', context: 'CTX' });
  assert.deepEqual(r.argv, ['-p', '--output-format', 'text', '--no-session-persistence', '--strict-mcp-config', '--tools', '']);
  assert.equal(r.input, 'CTX\n\nQ');
});

test("codex: reads system paths only, ignores the learner's config, prompt from stdin", async () => {
  const r = await call({ cli: 'codex', prompt: 'Q' });
  assert.deepEqual(r.argv, ['exec', '--skip-git-repo-check', '--ephemeral', '--ignore-user-config', '-c', 'features.apps=false', '-c', "default_permissions='goal'",
    '-c', "permissions.goal.filesystem={':minimal'='read'}", '-']);
  assert.equal(r.input, 'Q');
});

test('agy: stream-json in, result event parsed out', async () => {
  const r = await call({ cli: 'agy', prompt: 'Q', context: 'CTX' });
  assert.equal(r.argv.at(-1), '-p=');
  const deny = JSON.parse(r.argv[r.argv.indexOf('--settings') + 1]).permissions.deny;
  for (const r of ['read_file(*)', 'write_file(*)', 'command(*)', 'read_url(*)', 'execute_url(*)', 'download_url(*)']) {
    assert.ok(deny.includes(r), r);
  }
  assert.deepEqual(JSON.parse(r.input), { event: 'user', message: { role: 'user', content: 'CTX\n\nQ' } });
});

test('folder: claude and codex may read only it; agy stays text only', async () => {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'goal-')));
  const c = await call({ cli: 'claude', prompt: 'Q', folder: dir });
  assert.deepEqual(c.argv.slice(5), ['--tools', 'Read', '--add-dir', dir]);
  assert.equal(c.cwd, dir);
  const x = await call({ cli: 'codex', prompt: 'Q', folder: dir });
  assert.deepEqual(x.argv.slice(-4), [`permissions.goal.filesystem={':minimal'='read','${dir}'='read'}`, '-C', dir, '-']);
  const a = await call({ cli: 'agy', prompt: 'Q', folder: dir });
  assert.ok(a.argv.join(' ').includes('read_file(*)') && !a.argv.includes(dir), 'agy never reads files');
  assert.equal(a.cwd, dir);
});

test('web: claude and codex search and read pages, agy only searches; still no writes, commands or downloads', async () => {
  const c = await call({ cli: 'claude', prompt: 'Q', web: true });
  assert.deepEqual(c.argv.slice(5), ['--tools', 'WebSearch,WebFetch', '--allowedTools', 'WebSearch,WebFetch']);
  const x = await call({ cli: 'codex', prompt: 'Q', web: true });
  assert.deepEqual(x.argv.slice(0, 2), ['--search', 'exec']);
  const a = await call({ cli: 'agy', prompt: 'Q', web: true });
  const deny = JSON.parse(a.argv[a.argv.indexOf('--settings') + 1]).permissions.deny;
  for (const r of ['read_file(*)', 'write_file(*)', 'command(*)', 'read_url(*)', 'execute_url(*)', 'download_url(*)']) assert.ok(deny.includes(r), r);
});

test('non-zero exit rejects with stderr', async () => {
  await assert.rejects(ask({ cli: 'codex', prompt: 'FAIL' }), /codex exited 3: boom/);
});

test('a hung CLI is killed at the timeout', async () => {
  await assert.rejects(ask({ cli: 'agy', prompt: 'HANG', timeoutMs: 300 }), /stopped/);
});
