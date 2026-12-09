// Goal folders, save-after-every-message and resume (FR-16, FR-17, NFR-2, AC-6).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { appendFileSync, existsSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { addMessage, createGoal, lastGoal, listGoals, openGoal, saveGoal } from '../src/main/storage/index.ts';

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

test('each message is on disk as soon as it is added, and resume restores goal, phase, concept and chat', () => {
  const root = fresh();
  const slug = createGoal(root, 'Recursion');
  createGoal(root, 'Other');
  const goal = openGoal(root, slug).goal;
  saveGoal(root, slug, { ...goal, phase: 'teach', concept: 3 });
  addMessage(root, slug, 'learner', 'What is a base case?');
  assert.match(readFileSync(join(root, slug, 'chat.jsonl'), 'utf8'), /base case/);
  addMessage(root, slug, 'tutor', 'The point where it stops.');

  // "Reopen": nothing held in memory, only the folder.
  const back = lastGoal(root)!;
  assert.equal(back, slug);
  const { goal: g, chat } = openGoal(root, back);
  assert.equal(g.phase, 'teach');
  assert.equal(g.concept, 3);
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
