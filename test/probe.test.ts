// Probe phase: prompt sections, what each call receives, the question format
// and answer rules (FR-3 – FR-6, AC-2, AC-9). Uses a fake CLI (test/fake.ts).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { addMessage, createGoal, openGoal } from '../src/main/storage/index.ts';
import { files, parseProbe, readProbe, recordAnswer, section } from '../src/main/probe/index.ts';
import { advance } from '../src/main/plan/index.ts';
import { fakeCli, questions } from './fake.ts';

const prompts = join(import.meta.dirname, '..', 'prompts');
const fake = fakeCli();
const goal = (title = 'Kubernetes for my new job') => {
  const root = mkdtempSync(join(tmpdir(), 'ma-probe-'));
  return { root, slug: createGoal(root, title) };
};

// A one-page PDF whose only text is "Pods restart on crash".
const pdf = `%PDF-1.4
1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj
2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj
3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 300 100]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>endobj
4 0 obj<</Length 50>>stream
BT /F1 12 Tf 20 50 Td (Pods restart on crash) Tj ET
endstream endobj
5 0 obj<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>endobj
trailer<</Root 1 0 R>>
%%EOF`;

test('each call gets only its own section of the agreed probe.md', () => {
  const clarify = section(join(prompts, 'probe.md'), 'Call 1: Clarify');
  const write = section(join(prompts, 'probe.md'), 'Call 2: Questions');
  assert.match(clarify, /Ask them one question/);
  assert.doesNotMatch(clarify, /map the concepts|## /);
  assert.match(write, /map the concepts/);
  assert.match(write, /"answer": "C"/);
  assert.throws(() => section(join(prompts, 'probe.md'), 'Missing'), /no "## Missing" section/);
});

test('claude and codex read the resources folder themselves; agy gets file text pasted, capped', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'ma-files-'));
  assert.equal(await files(dir, 'agy'), 'Files: none');
  writeFileSync(join(dir, 'notes.md'), '# Pods\nA pod wraps containers.');
  writeFileSync(join(dir, 'talk.vtt'), 'x'.repeat(60_000));
  writeFileSync(join(dir, 'slides.pdf'), pdf);
  assert.equal(await files(dir, 'claude'), 'Files (in the current folder, read them): notes.md, slides.pdf, talk.vtt');
  const agy = await files(dir, 'agy');
  assert.match(agy, /### File: notes.md\n# Pods\nA pod wraps containers\./);
  assert.match(agy, /### File: slides.pdf\nPods restart on crash/);
  assert.match(agy, /### File: talk.vtt\nx{50000}\n\[cut short\]$/);
});

test('goal, clarifier, then questions: each call receives exactly the agreed context', async () => {
  const g = goal();
  writeFileSync(join(g.root, g.slug, 'resources', 'notes.md'), 'pods');
  fake.replies({ clarify: 'What will you run on Kubernetes?', questions: '```json\n' + questions(6) + '\n```' });
  fake.reset();

  await advance({ ...g, cli: 'claude', prompts });
  assert.deepEqual(openGoal(g.root, g.slug).chat.map((m) => [m.role, m.text]), [['tutor', 'What will you run on Kubernetes?']]);
  const [c1] = fake.calls();
  assert.match(c1.input, /^Goal: Kubernetes for my new job\nFiles \(in the current folder, read them\): notes.md\n\nYou are helping/);
  assert.deepEqual(c1.argv.slice(-4), ['--tools', 'Read', '--add-dir', join(g.root, g.slug, 'resources')]);

  await advance({ ...g, cli: 'claude', prompts }); // waits for the learner: no call
  assert.equal(fake.calls().length, 1);
  addMessage(g.root, g.slug, 'learner', 'Web apps at work');
  await advance({ ...g, cli: 'claude', prompts });
  const c2 = fake.calls()[1];
  assert.match(c2.input, /^Goal: Kubernetes for my new job\nClarifying question: What will you run on Kubernetes\?\nLearner's answer: Web apps at work\nFiles/);
  assert.match(c2.input, /map the concepts/);
  const probe = readProbe(g)!;
  assert.equal(probe.questions.length, 6);
  assert.deepEqual(probe.clarifier, { question: 'What will you run on Kubernetes?', answer: 'Web apps at work' });
  assert.deepEqual(probe.answers, []);
});

test('a reply in the wrong shape is refused', () => {
  const bad = (p: object) => assert.throws(() => parseProbe(JSON.stringify(p)), /wrong shape/);
  const ok = JSON.parse(questions(5));
  assert.equal(parseProbe('Here you go:\n' + questions(5)).questions.length, 5);
  bad({ ...ok, questions: ok.questions.slice(0, 4) }); // fewer than 5
  bad({ ...ok, questions: [...ok.questions, ...ok.questions, ok.questions[0]] }); // more than 10
  bad({ ...ok, questions: [{ ...ok.questions[0], answer: 'E' }, ...ok.questions.slice(1)] });
  bad({ ...ok, questions: [{ ...ok.questions[0], concept: 'Not on the map' }, ...ok.questions.slice(1)] });
  bad({ ...ok, questions: [{ ...ok.questions[0], options: { A: 'a', B: 'b', C: 'c' } }, ...ok.questions.slice(1)] });
  assert.throws(() => parseProbe('not json'), /wrong shape/);
});

test('AC-2: reasoning may be empty only after "I don\'t know"; right or wrong is recorded', async () => {
  const g = goal();
  fake.replies({ clarify: 'Why?', questions: questions(5) });
  await advance({ ...g, cli: 'codex', prompts });
  addMessage(g.root, g.slug, 'learner', 'Work');
  await advance({ ...g, cli: 'codex', prompts });

  assert.throws(() => recordAnswer(g.root, g.slug, { choice: 'B', confidence: 'Certain', reasoning: ' ' }), /Say why/);
  assert.throws(() => recordAnswer(g.root, g.slug, { choice: 'E', confidence: 'Certain', reasoning: 'x' }), /Pick an option/);
  assert.throws(() => recordAnswer(g.root, g.slug, { choice: 'B', confidence: 'Very', reasoning: 'x' }), /how sure/);
  recordAnswer(g.root, g.slug, { choice: 'B', confidence: 'Certain', reasoning: 'Because.' });
  recordAnswer(g.root, g.slug, { choice: 'A', confidence: 'Unsure', reasoning: 'Guess.' });
  recordAnswer(g.root, g.slug, { choice: 'idk', confidence: 'Guessing', reasoning: '' });
  assert.deepEqual(readProbe(g)!.answers.map((a) => [a.choice, a.right]), [['B', true], ['A', false], ['idk', false]]);
  recordAnswer(g.root, g.slug, { choice: 'B', confidence: 'Unsure', reasoning: 'x' });
  recordAnswer(g.root, g.slug, { choice: 'B', confidence: 'Unsure', reasoning: 'x' });
  assert.throws(() => recordAnswer(g.root, g.slug, { choice: 'B', confidence: 'Unsure', reasoning: 'x' }), /no question waiting/);
});
