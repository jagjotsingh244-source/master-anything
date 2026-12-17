// Uses a fake CLI on PATH so tests spend no subscription tokens.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, delimiter } from 'node:path';
import { args, ask, choose, lightChoice, stepOf } from '../src/main/cli/index.ts';

// Echoes argv, cwd and stdin back, in each CLI's own output format: claude and
// agy stream-json, codex plain text. FAIL / HANG / ERROR misbehave; SLOW streams
// "Hello world" in two parts 400 ms apart; TOOL writes a message, uses a tool and
// starts a new one (null marks the new message).
const fake = `#!/usr/bin/env node
const name = require('path').basename(process.argv[1]);
let input = '';
process.stdin.on('data', (d) => (input += d)).on('end', async () => {
  if (input.includes('FAIL')) { process.stderr.write('boom'); process.exit(3); }
  if (input.includes('HANG')) return setInterval(() => {}, 1000);
  const echo = JSON.stringify({ argv: process.argv.slice(2), cwd: process.cwd(), input });
  const parts = input.includes('SLOW') ? ['Hello', ' world'] : input.includes('TOOL') ? ['Let me check.', null, 'Answer.'] : [echo];
  const final = input.includes('SLOW') ? 'Hello world' : input.includes('TOOL') ? 'Answer.' : echo;
  if (name === 'codex') return process.stdout.write(final + '\\n');
  if (name === 'agy') console.log(JSON.stringify({ event: 'init' }));
  let step = 1;
  for (const p of parts) {
    if (p === null) step++;
    else if (name === 'claude') console.log(JSON.stringify({ type: 'stream_event', event: { type: 'content_block_delta', delta: { type: 'text_delta', text: p } } }));
    else console.log(JSON.stringify({ event: 'step_update', step_update: { step_index: step, step_type: 'agent_response', text_delta: p } }));
    if (p === null && name === 'claude') console.log(JSON.stringify({ type: 'stream_event', event: { type: 'message_start' } }));
    await new Promise((r) => setTimeout(r, input.includes('SLOW') ? 400 : 0));
  }
  if (name === 'agy') return console.log(JSON.stringify({ event: 'result', result: { status: 'SUCCESS', response: final + '\\n' } }));
  console.log(JSON.stringify(input.includes('ERROR') ? { type: 'result', subtype: 'success', is_error: true, result: 'Credit balance is too low' }
    : { type: 'result', subtype: 'success', is_error: false, result: final }));
});
`;

before(() => {
  const bin = mkdtempSync(join(tmpdir(), 'fake-cli-'));
  for (const n of ['claude', 'codex', 'agy']) writeFileSync(join(bin, n), fake, { mode: 0o755 });
  process.env.PATH = bin + delimiter + process.env.PATH;
});

const call = async (o: Parameters<typeof ask>[0]) => JSON.parse(await ask(o));
const tools = (argv: string[]) => argv.slice(argv.indexOf('--tools'));

test('claude: no tools, streamed JSON out, prompt and context on stdin', async () => {
  const r = await call({ cli: 'claude', prompt: 'Q', context: 'CTX' });
  assert.deepEqual(r.argv, ['-p', '--output-format', 'stream-json', '--include-partial-messages', '--verbose',
    '--no-session-persistence', '--strict-mcp-config', '--tools', '']);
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

test('web: claude and codex search and read pages, agy only searches; still no writes, commands or downloads', async () => {
  const c = await call({ cli: 'claude', prompt: 'Q', web: true });
  assert.deepEqual(tools(c.argv), ['--tools', 'WebSearch,WebFetch', '--allowedTools', 'WebSearch,WebFetch']);
  const x = await call({ cli: 'codex', prompt: 'Q', web: true });
  assert.deepEqual(x.argv.slice(0, 2), ['--search', 'exec']);
  const a = await call({ cli: 'agy', prompt: 'Q', web: true });
  const deny = JSON.parse(a.argv[a.argv.indexOf('--settings') + 1]).permissions.deny;
  for (const r of ['read_file(*)', 'write_file(*)', 'command(*)', 'read_url(*)', 'execute_url(*)', 'download_url(*)']) assert.ok(deny.includes(r), r);
});

test('AC-11: claude and agy replies show as they are written, before the call ends; codex comes whole', async () => {
  for (const cli of ['claude', 'agy'] as const) {
    const seen: [string, number][] = [];
    const text = await ask({ cli, prompt: 'SLOW', onText: (t) => seen.push([t, Date.now()]) });
    const end = Date.now();
    assert.equal(text, 'Hello world');
    assert.deepEqual(seen.map(([t]) => t), ['Hello', 'Hello world'], cli);
    assert.ok(end - seen[0][1] >= 300, `${cli}: the first words arrived well before the call ended`);
  }
  const seen: string[] = [];
  assert.equal(await ask({ cli: 'codex', prompt: 'SLOW', onText: (t) => seen.push(t) }), 'Hello world');
  assert.deepEqual(seen, [], 'codex exec has no stream to show');
});

test('a new message after a tool call starts the shown text over, as the reply is the last message', async () => {
  for (const cli of ['claude', 'agy'] as const) {
    const seen: string[] = [];
    assert.equal(await ask({ cli, prompt: 'TOOL', onText: (t) => seen.push(t) }), 'Answer.');
    assert.deepEqual(seen, ['Let me check.', 'Answer.'], cli);
  }
});

test('non-zero exit rejects with stderr; a claude error result rejects with its message', async () => {
  await assert.rejects(ask({ cli: 'codex', prompt: 'FAIL' }), /codex exited 3: boom/);
  await assert.rejects(ask({ cli: 'claude', prompt: 'ERROR' }), /claude: Credit balance is too low/);
});

test('a hung CLI is killed at the timeout', async () => {
  await assert.rejects(ask({ cli: 'agy', prompt: 'HANG', timeoutMs: 300 }), /stopped/);
});

test('settings: the chosen model and thinking level reach each CLI; unsafe names and unknown levels are dropped', () => {
  const pick = { model: 'opus', effort: 'high' as const };
  assert.deepEqual(args('claude', false, pick).slice(-4), ['--model', 'opus', '--effort', 'high']);
  assert.deepEqual(args('codex', false, pick).slice(-5), ['-m', 'opus', '-c', 'model_reasoning_effort="high"', '-']);
  assert.deepEqual(args('agy', false, pick).slice(-5), ['--model', 'opus', '--effort', 'high', '-p=']);
  choose({ model: 'x" & calc', effort: 'huge' as never });
  assert.deepEqual(args('claude').slice(-2), ['--tools', '']);
  choose({});
});

test('what the model is doing comes from Claude Code\'s stream events, so a wait never looks stuck', () => {
  const start = (content_block: object) => ({ type: 'stream_event', event: { type: 'content_block_start', content_block } });
  assert.equal(stepOf(start({ type: 'thinking' })), 'thinking');
  assert.equal(stepOf(start({ type: 'tool_use', name: 'WebSearch' })), 'searching');
  assert.equal(stepOf(start({ type: 'tool_use', name: 'WebFetch' })), 'reading');
  assert.equal(stepOf(start({ type: 'text' })), 'writing');
  assert.equal(stepOf({ type: 'stream_event', event: { type: 'content_block_delta' } }), undefined);
});

test('light jobs use a lighter model and think at most Medium (0.10.1)', () => {
  assert.deepEqual(lightChoice('claude', { model: 'opus', effort: 'max' }), { model: 'sonnet', effort: 'medium' }, 'Sonnet by default with Claude Code');
  assert.deepEqual(lightChoice('claude', { model: 'opus', effort: 'low', light: 'same' }), { model: 'opus', effort: 'low' });
  assert.deepEqual(lightChoice('claude', { model: 'opus', light: 'haiku' }), { model: 'haiku', effort: undefined });
  assert.deepEqual(lightChoice('codex', { model: 'gpt-5', effort: 'high' }), { model: 'gpt-5', effort: 'medium' }, 'the main model elsewhere, unless one is picked');
});
