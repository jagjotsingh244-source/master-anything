// Final challenge: case studies, approach questions and the goal question, feedback with marks, the app-owned
// verdict, the goal report and retakes (FR-13, AC-7), per prompts/final.md.
// Uses a fake CLI (test/fake.ts), so no tokens are spent.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { addMessage, createGoal, openGoal, saveGoal } from '../src/main/storage/index.ts';
import { parsePlan } from '../src/main/plan/index.ts';
import { count, final, now, parseChallenge, parseFeedback, reached, readAttempt, results, retake, waiting } from '../src/main/final/index.ts';
import { fakeCli } from './fake.ts';

const prompts = join(import.meta.dirname, '..', 'prompts');
const fake = fakeCli();

const planMd = `# Plan: Save for a second oven

- [x] Simple interest: interest on the starting sum only (already known)
- [x] Compounding: interest earning interest
- [x] Inflation: prices rising over time (skipped)
- [x] Risk and return: higher return comes with more risk
- [x] Liquidity: how fast money can be used
`;
const names = ['Simple interest', 'Compounding', 'Inflation', 'Risk and return', 'Liquidity'];
const set = (extra = '') => JSON.stringify({ questions: [
  { kind: 'decide', concepts: ['Compounding', 'Liquidity'], case: `Riya has ₹2 lakh${extra}...`, question: 'FD or savings account?' },
  { kind: 'predict', concepts: ['Inflation', 'Risk and return'], case: 'Prices jump 8%...', question: 'What happens to her plan?' },
  { kind: 'approach', concepts: ['Liquidity', 'Inflation'], case: '', question: 'Outline how you would approach keeping cash for oven repairs in your real situation.' },
  { kind: 'goal', concepts: names, case: '', question: 'Walk me through your own savings plan.' },
] });

// A goal that has finished teaching, as T4 leaves it: every concept ticked, phase final.
function goal(cli: 'claude' | 'codex' | 'agy' = 'claude') {
  const root = mkdtempSync(join(tmpdir(), 'ma-final-'));
  const slug = createGoal(root, 'Save for a second oven');
  const g = { root, slug, cli, prompts };
  addMessage(root, slug, 'tutor', 'What will you use the savings for?');
  addMessage(root, slug, 'learner', 'A second oven for my bakery in 3 years');
  writeFileSync(join(root, slug, 'plan.md'), planMd);
  writeFileSync(join(root, slug, 'teaching.md'), '# How to teach me\n\n- use bakery examples\n');
  saveGoal(root, slug, { ...openGoal(root, slug).goal, phase: 'teach' });
  addMessage(root, slug, 'tutor', 'SECRET-TEACH-STORY', 1);
  addMessage(root, slug, 'tutor', 'Not quite…', 1, 'wrong'); // Compounding needed corrections
  saveGoal(root, slug, { ...openGoal(root, slug).goal, phase: 'final' });
  fake.reset();
  return g;
}
const finalChat = (g: { root: string; slug: string }) => openGoal(g.root, g.slug).chat.filter((m) => m.phase === 'final');
const answer = (g: { root: string; slug: string }, text: string, sure?: string) =>
  addMessage(g.root, g.slug, 'learner', text, now(g).question, undefined, now(g).attempt, sure);
const plan = parsePlan(planMd);

test('the final prompt is the agreed final.md, with Challenge, Feedback and Report sections', () => {
  const md = readFileSync(join(prompts, 'final.md'), 'utf8');
  assert.match(md, /^status: agreed with the owner/m);
  for (const s of ['Challenge', 'Feedback', 'Report']) assert.match(md, new RegExp(`\\n## ${s}\\n`));
});

test('the app picks 2 or 3 case studies, 1 or 2 approach questions and the goal question: 4 to 6 in all', () => {
  const two = { cases: 2, approach: 1 }, three = { cases: 3, approach: 1 }, most = { cases: 3, approach: 2 };
  assert.deepEqual([1, 5, 7, 8, 9, 13, 30].map(count), [two, two, two, three, most, most, most]);
});

test('results and verdict follow final.md: reached, almost (a quarter, rounded up), not yet', () => {
  const marks = (shaky: string[]) => ({ questions: [], marks: [Object.fromEntries(names.map((n) => [n, shaky.includes(n) ? 'shaky' : 'solid']))] }) as never;
  assert.equal(results(plan, marks([])).verdict, 'Goal reached');
  assert.equal(results(plan, marks(['Inflation', 'Liquidity'])).verdict, 'Almost there'); // 2 <= ceil(5/4)
  assert.equal(results(plan, marks(['Inflation', 'Liquidity', 'Compounding'])).verdict, 'Not yet');
  assert.equal(results(plan, marks(['Inflation'])).results.Inflation, 'shaky');
});

test('a challenge in the wrong shape never reaches the learner', () => {
  assert.equal(parseChallenge('```json\n' + set() + '\n```', plan, count(5)).length, 4);
  const bad = (f: (q: { questions: Record<string, unknown>[] }) => void) => {
    const p = JSON.parse(set()); f(p); return () => parseChallenge(JSON.stringify(p), plan, count(5));
  };
  assert.throws(bad((p) => p.questions.splice(1, 1)), /wrong shape/); // wrong count
  assert.throws(bad((p) => { p.questions[3].kind = 'decide'; }), /wrong shape/); // last is not the goal
  assert.throws(bad((p) => { p.questions[2].kind = 'judge'; }), /wrong shape/); // an approach question is missing
  assert.throws(bad((p) => { p.questions[1].kind = 'approach'; }), /wrong shape/); // approach before the case studies end
  assert.throws(bad((p) => { p.questions[3].concepts = ['Compounding']; }), /wrong shape/); // a concept never asked
  assert.throws(bad((p) => { p.questions[0].concepts = ['Budgeting']; }), /wrong shape/); // not a plan concept
  assert.throws(bad((p) => { p.questions[1].case = ''; }), /wrong shape/); // a case question needs its case
  assert.throws(bad((p) => { p.questions[0].kind = 'define'; }), /wrong shape/);
  assert.throws(() => parseChallenge('Sorry, no JSON', plan, count(5)), /wrong shape/);
});

test('feedback marks are read and removed; an unmarked concept counts shaky; none and no marks mean unanswered', () => {
  const q = { kind: 'decide' as const, concepts: ['Compounding', 'Liquidity'], case: 'c', question: 'q' };
  assert.deepEqual(parseFeedback('Right on FD.\n\nMark: Compounding = solid\nMark: **Liquidity = shaky**', q),
    { text: 'Right on FD.', marks: { Compounding: 'solid', Liquidity: 'shaky' } });
  assert.deepEqual(parseFeedback('Good.\n```\nMark: compounding = solid.\n```', q), { text: 'Good.', marks: { Compounding: 'solid', Liquidity: 'shaky' } });
  assert.deepEqual(parseFeedback('It means a fixed deposit.\n\nMark: none', q), { text: 'It means a fixed deposit.', marks: null });
  assert.equal(parseFeedback('No marks at all', q).marks, null);
});

test('AC-7: challenge offered, each answer gets feedback, the report names concepts to revisit', async () => {
  const g = goal();
  fake.replies({ challenge: set(), feedback: 'Q: what is an FD?\n\nMark: none', report: 'You can plan it.\n\nRevisit Inflation.' });
  assert.ok(waiting(g));
  await final(g);
  assert.ok(existsSync(join(g.root, g.slug, 'final', 'attempt-1.json')));
  assert.match(finalChat(g).at(-1)!.text, /^\*\*Question 1 of 4\*\*\n\nRiya has ₹2 lakh\.\.\.\n\n\*\*FD or savings account\?\*\*$/);
  assert.equal(waiting(g), false, 'the learner answers next');

  // The challenge call: offline, with the agreed context and no teaching chat.
  const [c1] = fake.calls();
  assert.equal(c1.argv[c1.argv.indexOf('--tools') + 1], '', 'offline: no tools');
  assert.ok(!c1.argv.includes('--add-dir'));
  assert.match(c1.input, /Learner's answer: A second oven for my bakery in 3 years/);
  assert.match(c1.input, /- use bakery examples/);
  assert.match(c1.input, /- Simple interest: interest on the starting sum only \(status: already known; teaching needed corrections: no\)/);
  assert.match(c1.input, /- Compounding: interest earning interest \(status: done; teaching needed corrections: yes\)/);
  assert.match(c1.input, /- Inflation: .*\(status: skipped;/);
  assert.match(c1.input, /How many questions of each kind to write: 2 case studies, 1 approach question, then 1 goal question \(4 in all\)/);
  assert.match(c1.input, /Questions from earlier attempts:\nnone/);
  assert.doesNotMatch(c1.input, /SECRET-TEACH-STORY/);

  // A question about the case is answered, nothing is marked, the question stays open.
  answer(g, 'What is an FD?');
  await final(g);
  assert.equal(now(g).question, 0);
  assert.equal(finalChat(g).at(-1)!.text, 'Q: what is an FD?');

  fake.replies({ challenge: set(), feedback: 'Right.\n\nMark: Compounding = solid\nMark: Liquidity = solid', report: 'r' });
  answer(g, 'FD-1-ANSWER: the FD, it compounds and she will not need it soon');
  await final(g);
  assert.deepEqual(readAttempt(g)!.marks[0], { Compounding: 'solid', Liquidity: 'solid' });
  assert.equal(now(g).question, 1);
  assert.match(finalChat(g).at(-1)!.text, /^\*\*Question 2 of 4\*\*/);

  // Feedback gets only this question and its chat.
  fake.reset();
  fake.replies({ feedback: 'Inflation eats it.\n\nMark: Inflation = shaky\nMark: Risk and return = solid' });
  answer(g, 'She is fine', 'Certain');
  await final(g);
  const c2 = fake.calls()[0].input;
  assert.match(c2, /This question:\nKind: predict\nConcepts: Inflation, Risk and return\nCase: Prices jump 8%\.\.\.\nQuestion: What happens to her plan\?/);
  assert.match(c2, /Chat on this question:\nLearner \(certain\): She is fine/, 'how sure the learner was goes with the answer');
  assert.doesNotMatch(c2, /FD-1-ANSWER|What is an FD|SECRET-TEACH-STORY|status:/);

  // An approach question has no case: just the question on the learner's own goal.
  assert.equal(finalChat(g).at(-1)!.text, '**Question 3 of 4**\n\n**Outline how you would approach keeping cash for oven repairs in your real situation.**');
  fake.reset();
  fake.replies({ feedback: 'Good order.\n\nMark: Liquidity = solid\nMark: Inflation = solid' });
  answer(g, 'First keep three months of costs in savings, then...');
  await final(g);
  assert.match(fake.calls()[0].input, /This question:\nKind: approach\nConcepts: Liquidity, Inflation\nCase: none\nQuestion: Outline how/);
  assert.match(finalChat(g).at(-1)!.text, /^\*\*Question 4 of 4\*\*\n\n\*\*Walk me through your own savings plan\.\*\*$/);

  // The last answer brings the report, with the app's results and verdict.
  fake.reset();
  fake.replies({ feedback: 'Solid plan.\n\nMark: ' + names.join(' = solid\nMark: ') + ' = solid', report: 'You can plan it.\n\nRevisit Inflation.' });
  answer(g, 'Put 2 lakh in an FD...');
  await final(g);
  const [feedback, report] = fake.calls();
  assert.match(feedback.input, /You are giving feedback on one answer/);
  assert.match(report.input, /You are writing the goal report/);
  assert.match(report.input, /Learner's answer: She is fine\nMarks: Inflation = shaky; Risk and return = solid/);
  assert.match(report.input, /Results:\n- Simple interest: solid\n- Compounding: solid\n- Inflation: shaky/);
  assert.match(report.input, /Verdict: Almost there/);
  assert.equal(finalChat(g).at(-1)!.text, '## Almost there\n\nYou can plan it.\n\nRevisit Inflation.');
  assert.match(readFileSync(join(g.root, g.slug, 'final', 'report-1.md'), 'utf8'), /^# Goal report, attempt 1\n\n## Almost there/);
  assert.deepEqual(now(g), { question: -1, total: 4, attempt: 1, reported: true });
  assert.equal(waiting(g), false);
});

test('a failed report call is retried; the saved marks are not asked for again', async () => {
  const g = goal('codex');
  fake.replies({ challenge: set(), feedback: 'ok\n\nMark: ' + names.join(' = solid\nMark: ') + ' = solid' }); // no report reply: the fake fails
  await final(g);
  for (let i = 0; i < 3; i++) { answer(g, `answer ${i}`); await final(g); }
  answer(g, 'answer 3');
  await assert.rejects(final(g), /codex exited 1/);
  assert.ok(readAttempt(g)!.marks.every(Boolean), 'the last marks were saved before the report call');
  assert.ok(waiting(g), 'the report is still due');
  fake.reset();
  fake.replies({ report: 'All solid.' });
  await final(g);
  assert.deepEqual(fake.calls().map((c) => /goal report/.test(c.input)), [true], 'only the report call runs');
  assert.equal(finalChat(g).at(-1)!.text, '## Goal reached\n\nAll solid.');
});

test('New challenge: a fresh set after the report, which knows the earlier questions', async () => {
  const g = goal();
  fake.replies({ challenge: set(), feedback: 'ok\n\nMark: ' + names.join(' = solid\nMark: ') + ' = solid', report: 'done' });
  await final(g);
  await retake(g);
  assert.equal(now(g).attempt, 1, 'no retake before the report');
  for (let i = 0; i < 4; i++) { answer(g, `answer ${i}`); await final(g); }
  fake.reset();
  fake.replies({ challenge: set(' and a bakery loan'), feedback: 'f', report: 'r' });
  await retake(g);
  assert.deepEqual(now(g), { question: 0, total: 4, attempt: 2, reported: false });
  assert.match(fake.calls()[0].input, /Questions from earlier attempts:\n- Riya has ₹2 lakh\.\.\. FD or savings account\?/);
  assert.equal(finalChat(g).at(-1)!.attempt, 2);
  assert.ok(existsSync(join(g.root, g.slug, 'final', 'report-1.md')), 'the earlier report stays');
});

test('a goal counts as reached once any report says Goal reached, for the sidebar', () => {
  const root = mkdtempSync(join(tmpdir(), 'ma-reached-'));
  const slug = createGoal(root, 'Save for a second oven');
  const g = { root, slug }, dir = join(root, slug, 'final');
  assert.equal(reached(g), false);
  mkdirSync(dir, { recursive: true });
  const attempt = (n: number, verdict: string) => {
    writeFileSync(join(dir, `attempt-${n}.json`), '{"questions":[],"marks":[]}');
    writeFileSync(join(dir, `report-${n}.md`), `# Goal report, attempt ${n}\n\n## ${verdict}\n\nText.\n`);
  };
  attempt(1, 'Almost there');
  assert.equal(reached(g), false);
  attempt(2, 'Goal reached');
  assert.equal(reached(g), true);
});
