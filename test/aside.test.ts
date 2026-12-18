// Side questions (prompts/aside.md): a side chat about one message, kept apart from the lesson.
// Uses a fake CLI (test/fake.ts), so no tokens are spent.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { addMessage, createGoal, openGoal, saveGoal } from '../src/main/storage/index.ts';
import { askable, sideAsk, sideChat } from '../src/main/aside/index.ts';
import { section } from '../src/main/probe/index.ts';
import { fakeCli } from './fake.ts';

const prompts = join(import.meta.dirname, '..', 'prompts');
const fake = fakeCli();

test('the side question prompt is agreed and offline', () => {
  const md = readFileSync(join(prompts, 'aside.md'), 'utf8');
  assert.match(md, /status: agreed with the owner/);
  const p = section(join(prompts, 'aside.md'), 'Side question');
  assert.match(p, /^You are answering a side question/);
  assert.match(p, /Don't give away the answer/);
});

test('a side question answers about one message and stays out of the lesson', async () => {
  const root = mkdtempSync(join(tmpdir(), 'ma-aside-'));
  const slug = createGoal(root, 'Understand embeddings');
  saveGoal(root, slug, { ...openGoal(root, slug).goal, phase: 'plan' });
  addMessage(root, slug, 'tutor', 'Your plan has one concept. Anything to change?'); // 0, plan review
  writeFileSync(join(root, slug, 'plan.md'), '# Plan: Understand embeddings\n\n- [ ] Embeddings: words as points\n');
  saveGoal(root, slug, { ...openGoal(root, slug).goal, phase: 'teach' });
  addMessage(root, slug, 'tutor', 'A record shop files albums by feel. Why side by side?', 0); // 1
  addMessage(root, slug, 'learner', 'Same feel', 0); // 2
  saveGoal(root, slug, { ...openGoal(root, slug).goal, phase: 'probe' });
  addMessage(root, slug, 'tutor', 'A quiz question', undefined); // 3, probe
  saveGoal(root, slug, { ...openGoal(root, slug).goal, phase: 'teach' });
  const g = { root, slug, cli: 'claude' as const, prompts };

  assert.equal(askable(g, 0), true);
  assert.equal(askable(g, 1), true);
  assert.equal(askable(g, 2), false); // the learner's own message
  assert.equal(askable(g, 3), false); // the opening quiz tests the learner
  await assert.rejects(sideAsk(g, 3, 'What is the answer?'), /can't be asked about/);
  await assert.rejects(sideAsk(g, 1, '   '), /Type a question/);

  fake.reset();
  fake.replies({ aside: 'By mood, not by genre.' });
  const before = openGoal(root, slug).chat.length;
  let streamed = '';
  const turns = await sideAsk({ ...g, onText: (t) => { streamed = t; } }, 1, 'What does "by feel" mean?');
  assert.deepEqual(turns, [{ q: 'What does "by feel" mean?', a: 'By mood, not by genre.' }]);
  assert.equal(streamed, 'By mood, not by genre.');
  const input = fake.calls()[0].input;
  assert.match(input, /Goal: Understand embeddings/);
  assert.match(input, /Concept: Embeddings \(concept 1\)/);
  assert.match(input, /The message:\nA record shop files albums by feel/);
  assert.match(input, /The learner's side question:\nWhat does "by feel" mean\?/);

  fake.reset();
  fake.replies({ aside: 'One long wall, yes.' });
  await sideAsk(g, 1, 'So the wall is one dimension?');
  assert.match(fake.calls()[0].input, /Side chat about it so far:\nLearner: What does "by feel" mean\?\nYou: By mood, not by genre\./);
  assert.equal(sideChat(g, 1).length, 2);
  assert.ok(existsSync(join(root, slug, 'aside', '1.json')));
  assert.equal(openGoal(root, slug).chat.length, before); // nothing reached the lesson chat
  assert.deepEqual(sideChat(g, 0), []);
});
