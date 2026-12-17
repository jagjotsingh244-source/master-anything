// Plan phase: the plan.md format, what the call receives, and the probe to
// plan hand-off (FR-7, FR-8, AC-3). Uses a fake CLI (test/fake.ts).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { addMessage, createGoal, openGoal } from '../src/main/storage/index.ts';
import { recordAnswer } from '../src/main/probe/index.ts';
import { advance, parsePlan, planMd, readPlan, reviewAsk } from '../src/main/plan/index.ts';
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
    { name: 'Containers', why: 'you explained why an app runs the same everywhere', done: true, known: true, skipped: false, after: [] },
    { name: 'Pods', why: 'the unit your app runs in, and what happens when it crashes', done: false, known: false, skipped: false, after: [] },
    { name: 'Deployments', why: 'how your team keeps apps running and rolls out new versions', done: false, known: false, skipped: false, after: [] },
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

test('plan.md says what each concept builds on, as the plan is drawn', () => {
  const md = '# Plan: Machine learning\n\n- [ ] Supervised learning: learning from labelled examples\n' +
    '- [ ] Linear regression: predicting a number (builds on: Supervised learning)\n' +
    '- [ ] Unsupervised learning: finding structure without labels\n' +
    '- [ ] Model evaluation: is the model any good (builds on: Supervised learning; Unsupervised learning)\n' +
    '- [x] Overfitting: learning the noise (builds on: Model evaluation) (already known)\n';
  const p = parsePlan(md);
  assert.deepEqual(p.concepts.map((k) => [k.name, k.why, k.after]), [['Supervised learning', 'learning from labelled examples', []],
    ['Linear regression', 'predicting a number', [0]], ['Unsupervised learning', 'finding structure without labels', []],
    ['Model evaluation', 'is the model any good', [0, 2]], ['Overfitting', 'learning the noise', [3]]]);
  assert.equal(p.concepts[4].known, true);
  assert.equal(planMd(p), md, 'written back the same');
  // names it builds on that are not earlier on the plan are dropped: the graph only points back
  assert.deepEqual(parsePlan('# Plan: X\n\n- [ ] A: a (builds on: B; Nothing)\n- [ ] B: b (builds on: a)\n').concepts.map((k) => k.after), [[], [0]]);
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
  assert.equal(chat.at(-1)!.text, 'Your plan is ready: 3 concepts, with 1 you already know left out. ' + reviewAsk);
  const n = fake.calls().length;
  await advance(g); // nothing left to run
  assert.equal(fake.calls().length, n);
});

test('known concepts are left out of the plan, and every decision has a reason (0.10.1)', () => {
  const md = '# Plan: Kubernetes\n\nDepth: working level\n\n- [ ] Pods: the unit your app runs in\n' +
    '- [ ] Deployments: keeping apps running (builds on: Pods)\n\n## Left out\n\n- Containers: you were certain and explained why\n' +
    '- Attention: query, key and value: you showed how a word weighs the others\n\n## Why\n\n- Pods: you chose "I don\'t know".\n- Order: follows k8s.pdf.\n';
  const plan = parsePlan(md, ['Attention: query, key and value']);
  assert.deepEqual(plan.concepts.map((k) => k.name), ['Pods', 'Deployments']);
  assert.deepEqual(plan.left, [{ name: 'Containers', why: 'you were certain and explained why' },
    { name: 'Attention: query, key and value', why: 'you showed how a word weighs the others' }], 'a name with a colon stays whole');
  assert.deepEqual(plan.reasons, ['Pods: you chose "I don\'t know".', 'Order: follows k8s.pdf.']);
  assert.deepEqual(parsePlan(planMd(plan), ['Attention: query, key and value']), plan, 'saved and read back the same');
  assert.equal(parsePlan('# Plan: X\n\n- [ ] A: why\n').left, undefined, 'nothing left out, no section');
});

test('the plan prompt leaves known concepts out and keeps unsure or slightly wrong ones', () => {
  const p = readFileSync(join(import.meta.dirname, '../prompts/plan.md'), 'utf8');
  assert.match(p, /Leave a known concept out of the plan: it gets no line\./);
  assert.match(p, /a right answer whose reasoning is weak or slightly\nwrong/);
  assert.match(p, /\*\*Explain every decision\.\*\* Under `## Why`/);
  assert.doesNotMatch(p, /- \[x\] Containers/);
});
