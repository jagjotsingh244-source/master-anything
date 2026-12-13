// Plan phase: the plan.md format, what the call receives, and the probe to
// plan hand-off (FR-7, FR-8, AC-3). Uses a fake CLI (test/fake.ts).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { addMessage, createGoal, openGoal } from '../src/main/storage/index.ts';
import { recordAnswer } from '../src/main/probe/index.ts';
import { advance, parsePlan, planMd, readPlan } from '../src/main/plan/index.ts';
import { fakeCli, questions } from './fake.ts';

const prompts = join(import.meta.dirname, '..', 'prompts');
const fake = fakeCli();

const plan = `# Plan: Kubernetes for my new job

- [x] Containers: you explained why an app runs the same everywhere (already known)
- [ ] Pods: the unit your app runs in, and what happens when it crashes
- [ ] Deployments: how your team keeps apps running and rolls out new versions
`;

test('plan.md is read as done, known and remaining concepts', () => {
  assert.deepEqual(parsePlan(plan), { title: 'Kubernetes for my new job', concepts: [
    { name: 'Containers', why: 'you explained why an app runs the same everywhere', done: true, known: true, skipped: false, depth: 0 },
    { name: 'Pods', why: 'the unit your app runs in, and what happens when it crashes', done: false, known: false, skipped: false, depth: 0 },
    { name: 'Deployments', why: 'how your team keeps apps running and rolls out new versions', done: false, known: false, skipped: false, depth: 0 },
  ] });
  assert.equal(parsePlan('Sure, here it is:\n```markdown\n' + plan + '```').concepts.length, 3);
  assert.throws(() => parsePlan(plan + 'Good luck!\n'), /wrong shape \("Good luck!"\)/);
  assert.throws(() => parsePlan('# Plan: Empty\n'), /wrong shape/);
  assert.throws(() => parsePlan('- [ ] Pods: no title'), /wrong shape/);
  // A concept-map name with a colon in it stays whole (live run, 2026-12-10).
  const map = ['Attention: query, key and value', 'Tokens'];
  assert.deepEqual(parsePlan('# Plan: LLMs\n\n- [x] Tokens: pieces of text (already known)\n' +
    '- [ ] Attention: query, key and value: how "it" finds "animal"\n- [ ] Sampling: why: two colons\n', map).concepts.map((k) => [k.name, k.why]),
    [['Tokens', 'pieces of text'], ['Attention: query, key and value', 'how "it" finds "animal"'], ['Sampling', 'why: two colons']]);
});

test('plan.md levels: each concept sits under the one above it, as the plan is drawn', () => {
  const md = '# Plan: Machine learning\n\n- [ ] Supervised learning: learning from labelled examples\n' +
    '  - [ ] Linear regression: predicting a number\n  - [ ] Logistic regression: predicting a yes or no\n' +
    '- [ ] Unsupervised learning: finding structure without labels\n  - [ ] k-nearest neighbours: grouping by closeness\n';
  const p = parsePlan(md);
  assert.deepEqual(p.concepts.map((k) => [k.name, k.depth]), [['Supervised learning', 0], ['Linear regression', 1],
    ['Logistic regression', 1], ['Unsupervised learning', 0], ['k-nearest neighbours', 1]]);
  assert.equal(planMd(p), md, 'written back with the same levels');
  // a level never jumps, and never goes past three
  assert.deepEqual(parsePlan('# Plan: X\n\n    - [ ] A: a\n- [ ] B: b\n  - [ ] C: c\n    - [ ] D: d\n      - [ ] E: e\n').concepts.map((k) => k.depth), [0, 0, 1, 2, 2]);
});

test('the plan prompt is the agreed plan.md section', () => {
  const md = readFileSync(join(prompts, 'plan.md'), 'utf8');
  assert.match(md, /^status: agreed with the owner/m);
  assert.match(md, /Do not\nadd an overview at the start or the goal as a separate item at the end/);
});

test('AC-3: after the probe, plan.md exists, the call got every answer, and the goal moves to plan', async () => {
  const root = mkdtempSync(join(tmpdir(), 'ma-plan-'));
  const slug = createGoal(root, 'Kubernetes for my new job');
  const g = { root, slug, cli: 'agy' as const, prompts };
  writeFileSync(join(root, slug, 'resources', 'notes.md'), 'A pod wraps containers.');
  fake.replies({ clarify: 'What will you run?', questions: questions(5), plan });
  fake.reset();

  await advance(g);
  addMessage(root, slug, 'learner', 'Web apps');
  await advance(g);
  recordAnswer(root, slug, { choice: 'B', confidence: 'Certain', reasoning: 'Images are built once.' });
  for (let i = 0; i < 3; i++) recordAnswer(root, slug, { choice: 'A', confidence: 'Unsure', reasoning: 'Guess.' });
  await advance(g); // one question left: no plan yet
  assert.equal(readPlan(g), undefined);
  recordAnswer(root, slug, { choice: 'idk', confidence: 'Guessing', reasoning: '' });
  await advance(g);

  const call = fake.calls().at(-1)!;
  assert.match(call.input, /^Goal: Kubernetes for my new job\nClarifying question: What will you run\?\nLearner's answer: Web apps\nFiles: notes.md\n\nPassages from the files:\n\n### notes.md\nA pod wraps containers\./);
  assert.match(call.input, /Concept map, in order: Containers; Pods; Deployments/);
  const results = JSON.parse(call.input.match(/Probe results:\n(\[[\s\S]*?\n\])/)![1]);
  assert.equal(results.length, 5);
  assert.deepEqual(results[0], { concept: 'Containers', question: 'Question 1?', options: { A: 'a', B: 'b', C: 'c', D: 'd' },
    correct: 'B', choice: 'B', right: true, confidence: 'Certain', reasoning: 'Images are built once.' });
  assert.equal(results[4].choice, "I don't know");
  assert.match(call.input, /You are building a learning plan/);

  assert.equal(readFileSync(join(root, slug, 'plan.md'), 'utf8'), plan);
  const { goal, chat } = openGoal(root, slug);
  assert.equal(goal.phase, 'plan');
  assert.equal(chat.at(-1)!.text, 'Your plan is ready: 3 concepts, 1 of them already known.');
  const n = fake.calls().length;
  await advance(g); // nothing left to run
  assert.equal(fake.calls().length, n);
});
