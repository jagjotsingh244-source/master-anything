// Goal folders, save-after-every-message and resume (FR-16, FR-17, NFR-2, AC-6).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { addMessage, carryOver, createGoal, lastGoal, listGoals, openGoal, saveGoal } from '../src/main/storage/index.ts';

const fresh = () => mkdtempSync(join(tmpdir(), 'ma-storage-'));

test('creates one plain folder per goal with unique slugs', () => {
  const root = fresh();
  const a = createGoal(root, 'Learn Recursion!');
  const b = createGoal(root, 'learn recursion');
  assert.equal(a, 'learn-recursion');
  assert.equal(b, 'learn-recursion-2');
  assert.ok(existsSync(join(root, a, 'resources')));
  assert.deepEqual(listGoals(root).map((g) => g.slug), [a, b]);
  assert.notEqual(listGoals(root)[0].goal.color, listGoals(root)[1].goal.color);
});

test('each message is on disk as soon as it is added, and resume restores goal, phase and chat', () => {
  const root = fresh();
  const slug = createGoal(root, 'Recursion');
  createGoal(root, 'Other');
  const goal = openGoal(root, slug).goal;
  saveGoal(root, slug, { ...goal, phase: 'teach' });
  addMessage(root, slug, 'learner', 'What is a base case?');
  assert.match(readFileSync(join(root, slug, 'chat.jsonl'), 'utf8'), /base case/);
  addMessage(root, slug, 'tutor', 'The point where it stops.');

  // "Reopen": nothing held in memory, only the folder.
  const back = lastGoal(root)!;
  assert.equal(back, slug);
  const { goal: g, chat } = openGoal(root, back);
  assert.equal(g.phase, 'teach');
  assert.deepEqual(chat.map((m) => [m.role, m.text, m.phase]),
    [['learner', 'What is a base case?', 'teach'], ['tutor', 'The point where it stops.', 'teach']]);
});

test('a line torn by a crash mid-write does not block resume', () => {
  const root = fresh();
  const slug = createGoal(root, 'Torn');
  addMessage(root, slug, 'learner', 'kept');
  appendFileSync(join(root, slug, 'chat.jsonl'), '{"role":"lear');
  assert.deepEqual(openGoal(root, slug).chat.map((m) => m.text), ['kept']);
});

test('no goals yet means nothing to resume', () => {
  const root = fresh();
  assert.equal(lastGoal(root), undefined);
  assert.deepEqual(listGoals(join(root, 'missing')), []);
});

test('goals saved as Master Anything move to the Orbit folder; nothing is overwritten', () => {
  const home = fresh(), old = join(home, 'Master Anything'), root = join(home, 'Orbit');
  const a = createGoal(old, 'Learn recursion');
  writeFileSync(join(old, 'graph.json'), '{"ideas":[]}');
  writeFileSync(join(old, 'app.json'), JSON.stringify({ lastGoal: a, cli: 'codex', model: 'm' }));
  mkdirSync(root); // the install writes the CLI first
  writeFileSync(join(root, 'app.json'), JSON.stringify({ cli: 'claude', cliPath: '/bin/claude' }));
  carryOver(root, old);
  assert.deepEqual(listGoals(root).map((g) => g.slug), [a]);
  assert.ok(existsSync(join(root, 'graph.json')));
  assert.deepEqual(JSON.parse(readFileSync(join(root, 'app.json'), 'utf8')), { lastGoal: a, cli: 'claude', model: 'm', cliPath: '/bin/claude' });
  assert.equal(existsSync(old), false, 'the empty old folder goes');

  const again = join(home, 'Master Anything'); // a clash: both folders have the goal
  createGoal(again, 'Learn recursion');
  carryOver(root, again);
  assert.ok(existsSync(join(again, a)), 'a clashing entry stays where it was');
  carryOver(root, join(home, 'nothing here')); // no old folder: nothing happens
});
