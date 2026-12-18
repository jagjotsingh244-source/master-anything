// TeachBack: the learner teaches one curious beginner, round by round; hints until the reasoning is
// right or "Skip it"; concepts explained or skipped; the app-owned verdict, the goal report, New
// TeachBack, goals moved from the old final challenge, and explanations as Atlas's "In your words".
// Uses a fake CLI (test/fake.ts), so no tokens are spent.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { addMessage, createGoal, listGoals, openGoal, readJson, saveGoal } from '../src/main/storage/index.ts';
import { parsePlan } from '../src/main/plan/index.ts';
import { again, begin, now, parseReply, parseRounds, reached, readAttempt, results, teachback, waiting, words } from '../src/main/teachback/index.ts';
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
const rounds = (extra = '') => JSON.stringify({ beginner: { name: 'Sam', who: 'Your new cashier, who has never saved for anything.' }, rounds: [
  { opening: `Why does the bank pay more if I leave money longer${extra}?`, concepts: ['Simple interest', 'Compounding'] },
  { opening: 'If prices go up, is my savings account losing money?', concepts: ['Inflation', 'Risk and return', 'Liquidity'] },
] });

// A goal that has finished teaching: every concept ticked, phase teachback.
function goal(cli: 'claude' | 'codex' | 'agy' = 'claude') {
  const root = mkdtempSync(join(tmpdir(), 'ma-tb-'));
  const slug = createGoal(root, 'Save for a second oven');
  const g = { root, slug, cli, prompts };
  addMessage(root, slug, 'tutor', 'What will you use the savings for?');
  addMessage(root, slug, 'learner', 'A second oven for my bakery in 3 years');
  writeFileSync(join(root, slug, 'plan.md'), planMd);
  writeFileSync(join(root, slug, 'teaching.md'), '# How to teach me\n\n- use bakery examples\n');
  saveGoal(root, slug, { ...openGoal(root, slug).goal, phase: 'teach' });
  addMessage(root, slug, 'tutor', 'SECRET-TEACH-STORY', 1);
  addMessage(root, slug, 'tutor', 'Not quite…', 1, 'wrong'); // Compounding needed corrections
  saveGoal(root, slug, { ...openGoal(root, slug).goal, phase: 'teachback' });
  fake.reset();
  return g;
}
const tbChat = (g: { root: string; slug: string }) => openGoal(g.root, g.slug).chat.filter((m) => m.phase === 'teachback');
const say = (g: { root: string; slug: string }, text: string, sure?: string) =>
  addMessage(g.root, g.slug, 'learner', text, now(g).round, undefined, now(g).attempt, sure);
const plan = parsePlan(planMd);
const marks = (xs: string[], r = 'explained') => xs.map((n) => `Mark: ${n} = ${r}`).join('\n');

test('the TeachBack prompt is the agreed teachback.md, with Rounds, Beginner and Report sections', () => {
  const md = readFileSync(join(prompts, 'teachback.md'), 'utf8');
  assert.match(md, /^status: agreed with the owner/m);
  for (const s of ['Rounds', 'Beginner', 'Report']) assert.match(md, new RegExp(`\\n## ${s}\\n`));
  assert.match(md, /There is no limit: keep going until the\s+reasoning is right or the learner skips/);
  assert.match(md, /"Why is that\?", "How does that happen\?"/);
  assert.doesNotMatch(md, /solid|shaky/i, 'a concept is explained or skipped, never solid or shaky');
  assert.ok(!existsSync(join(prompts, 'final.md')), 'the final challenge is gone');
});

test('results and verdict: explained or skipped, hints add up; reached, almost (a quarter, rounded up), not yet', () => {
  const a = (skipped: string[]) => ({ beginner: { name: 'S', who: 'w' }, rounds: [], hinting: 0,
    marks: [Object.fromEntries(names.map((n) => [n, { result: skipped.includes(n) ? 'skipped' : 'explained', hints: 1 }]))] }) as never;
  assert.equal(results(plan, a([])).verdict, 'Goal reached');
  assert.equal(results(plan, a(['Inflation', 'Liquidity'])).verdict, 'Almost there'); // 2 <= ceil(5/4)
  assert.equal(results(plan, a(['Inflation', 'Liquidity', 'Compounding'])).verdict, 'Not yet');
  assert.deepEqual(results(plan, a(['Inflation'])).results.Inflation, { result: 'skipped', hints: 1 });
});

test('rounds in the wrong shape never reach the learner; any number of rounds is fine', () => {
  assert.equal(parseRounds('```json\n' + rounds() + '\n```', plan).rounds.length, 2);
  const many = JSON.parse(rounds());
  many.rounds = names.map((n) => ({ opening: `About ${n}?`, concepts: [n, n] }));
  assert.deepEqual(parseRounds(JSON.stringify(many), plan).rounds.map((r) => r.concepts.length), [1, 1, 1, 1, 1], 'no cap, and no repeats');
  const bad = (f: (p: { beginner: Record<string, unknown>; rounds: Record<string, unknown>[] }) => void) => {
    const p = JSON.parse(rounds()); f(p); return () => parseRounds(JSON.stringify(p), plan);
  };
  assert.throws(bad((p) => p.rounds.splice(1, 1)), /wrong shape/); // a concept never taught back
  assert.throws(bad((p) => { p.rounds[0].concepts = ['Budgeting', 'Simple interest', 'Compounding']; }), /wrong shape/);
  assert.throws(bad((p) => { p.rounds[1].opening = ''; }), /wrong shape/);
  assert.throws(bad((p) => { p.beginner.name = ''; }), /wrong shape/);
  assert.throws(() => parseRounds('Sorry, no JSON', plan), /wrong shape/);
});

test('a reply\'s Hint, Mark and Words lines are read and removed; words only for explained concepts', () => {
  const c = ['Compounding', 'Liquidity'];
  assert.deepEqual(parseReply('Wait, but why?\n\nHint: yes', c), { text: 'Wait, but why?', hint: true, marks: {}, words: {} });
  assert.deepEqual(parseReply('Got it!\n```\nHint: no\nMark: **compounding = explained**\nWords: Compounding = Interest earns interest.\nMark: Liquidity = skipped\nWords: Liquidity = no\n```', c),
    { text: 'Got it!', hint: false, marks: { Compounding: 'explained', Liquidity: 'skipped' }, words: { Compounding: 'Interest earns interest.' } });
  assert.deepEqual(parseReply('Hmm.\n\nMark: Budgeting = explained', c).marks, {}, 'not this round\'s concept');
  assert.equal(parseReply('Ok.\n\nHint: yes\nMark: Liquidity = explained', c).hint, false, 'a mark ends the hinting');
});

test('AC-7: rounds planned, the learner starts, hints until right, skip, next round, then the report', async () => {
  const g = goal();
  fake.replies({ rounds: rounds(), report: 'You can explain it.' });
  assert.ok(waiting(g));
  await teachback(g);
  assert.ok(existsSync(join(g.root, g.slug, 'teachback', 'attempt-1.json')));
  assert.deepEqual(tbChat(g), [], 'nothing shows before Start round 1: the rounds stay hidden');
  assert.equal(waiting(g), false);
  assert.deepEqual(now(g), { attempt: 1, rounds: 2, round: 0, started: false, reported: false, beginner: { name: 'Sam', who: 'Your new cashier, who has never saved for anything.' }, hinting: false });

  // The Rounds call: offline, with the agreed context and no teaching chat.
  const [c1] = fake.calls();
  assert.equal(c1.argv[c1.argv.indexOf('--tools') + 1], '', 'offline: no tools');
  assert.match(c1.input, /You are planning TeachBack rounds/);
  assert.match(c1.input, /Learner's answer: A second oven for my bakery in 3 years/);
  assert.match(c1.input, /- use bakery examples/);
  assert.match(c1.input, /- Compounding: interest earning interest \(status: done; teaching needed corrections: yes\)/);
  assert.match(c1.input, /Situations from earlier TeachBacks:\nnone/);
  assert.doesNotMatch(c1.input, /SECRET-TEACH-STORY/);

  begin(g);
  begin(g); // twice is once
  assert.deepEqual(tbChat(g).map((m) => [m.role, m.text, m.concept]), [['tutor', 'Why does the bank pay more if I leave money longer?', 0]]);

  // A gap: hints, each counted, until the reasoning is right.
  fake.reset();
  fake.replies({ beginner: 'But why would leaving it longer change the rate?\n\nHint: yes' });
  say(g, 'Because the bank likes you', 'Certain');
  assert.ok(waiting(g));
  await teachback(g);
  const c2 = fake.calls()[0].input;
  assert.match(c2, /You are a curious beginner in a TeachBack round/);
  assert.match(c2, /You are: Sam. Your new cashier/);
  assert.match(c2, /This round's concepts:\n- Simple interest\n- Compounding/);
  assert.match(c2, /Hints in a row so far: 0/);
  assert.match(c2, /Chat in this round:\nBeginner: Why does the bank pay more[^\n]*\n\nLearner \(certain\): Because the bank likes you/);
  assert.doesNotMatch(c2, /SECRET-TEACH-STORY|status:/);
  assert.equal(tbChat(g).at(-1)!.hint, 1);
  assert.equal(now(g).hinting, true, 'Skip it shows while a hint is open');
  fake.replies({ beginner: 'So last year\'s interest…?\n\nHint: yes' });
  say(g, 'Not sure');
  await teachback(g);
  assert.equal(tbChat(g).at(-1)!.hint, 2);
  fake.replies({ beginner: 'Oh! Why does that happen though?\n\nHint: no\nMark: Simple interest = explained\nWords: Simple interest = Interest only on what you put in.' });
  say(g, 'Simple interest pays only on the start; longer just means more years of it');
  await teachback(g);
  assert.equal(tbChat(g).at(-1)!.hint, undefined);
  assert.deepEqual(readAttempt(g)!.marks[0], { 'Simple interest': { result: 'explained', hints: 2 } });
  assert.equal(readAttempt(g)!.hinting, 0);
  fake.replies({ beginner: 'It earns on itself! Thanks.\n\nHint: no\nMark: Compounding = explained\nWords: Compounding = Last year\'s interest earns interest too.' });
  say(g, 'With compounding the interest is added, then earns interest itself');
  await teachback(g);
  assert.deepEqual(tbChat(g).slice(-2).map((m) => [m.text, m.concept]), [['It earns on itself! Thanks.', 0], ['If prices go up, is my savings account losing money?', 1]], 'the next round opens by itself');
  assert.deepEqual(words(g), { 'Simple interest': 'Interest only on what you put in.', Compounding: 'Last year\'s interest earns interest too.' });

  // Skip it: the concept is skipped; the rest of the round, then the report with the app's verdict.
  fake.replies({ beginner: 'Ah, I looked it up: prices rise faster than the rate.\n\nHint: no\nMark: Inflation = skipped' });
  say(g, 'Skip it');
  await teachback(g);
  fake.reset();
  fake.replies({ beginner: 'Thanks!\n\nHint: no\n' + marks(['Risk and return', 'Liquidity']), report: 'You can explain it.\n\nRevisit Inflation.' });
  say(g, 'A savings account is safe and quick to use but grows slowly');
  await teachback(g);
  const [, report] = fake.calls();
  assert.match(report.input, /You are writing the goal report/);
  assert.match(report.input, /- Simple interest: explained, 2 hints\n- Compounding: explained, 0 hints/);
  assert.match(report.input, /- Inflation: skipped, 0 hints/);
  assert.match(report.input, /The learner's explanations:\n- Simple interest: Interest only on what you put in\./);
  assert.match(report.input, /Verdict: Almost there/);
  assert.equal(tbChat(g).at(-1)!.text, '## Almost there\n\nYou can explain it.\n\nRevisit Inflation.');
  assert.match(readFileSync(join(g.root, g.slug, 'teachback', 'report-1.md'), 'utf8'), /^# Goal report, TeachBack 1\n\n## Almost there/);
  assert.equal(now(g).reported, true);
  assert.equal(waiting(g), false);
});

test('a failed report call is retried; the saved marks are not asked for again', async () => {
  const g = goal('codex');
  fake.replies({ rounds: rounds(), beginner: 'ok\n\nHint: no\n' + marks(names) }); // no report reply: the fake fails
  await teachback(g);
  begin(g);
  say(g, 'answer 1');
  await teachback(g);
  say(g, 'answer 2');
  await assert.rejects(teachback(g), /codex exited 1/);
  assert.equal(now(g).round, -1, 'the last marks were saved before the report call');
  assert.ok(waiting(g), 'the report is still due');
  fake.reset();
  fake.replies({ report: 'All explained.' });
  await teachback(g);
  assert.deepEqual(fake.calls().map((c) => /goal report/.test(c.input)), [true], 'only the report call runs');
  assert.equal(tbChat(g).at(-1)!.text, '## Goal reached\n\nAll explained.');
});

test('New TeachBack: fresh rounds after the report, which know the earlier situations', async () => {
  const g = goal();
  fake.replies({ rounds: rounds(), beginner: 'ok\n\nHint: no\n' + marks(names), report: 'done' });
  await teachback(g);
  await again(g);
  assert.equal(now(g).attempt, 1, 'no new TeachBack before the report');
  begin(g);
  for (let i = 0; i < 2; i++) { say(g, `answer ${i}`); await teachback(g); }
  fake.reset();
  fake.replies({ rounds: rounds(' at the bakery') });
  await again(g);
  assert.deepEqual([now(g).attempt, now(g).started, now(g).round], [2, false, 0]);
  assert.match(fake.calls()[0].input, /Situations from earlier TeachBacks:\n- Why does the bank pay more if I leave money longer\?/);
  begin(g);
  assert.equal(tbChat(g).at(-1)!.attempt, 2);
  assert.ok(existsSync(join(g.root, g.slug, 'teachback', 'report-1.md')), 'the earlier report stays');
});

test('a goal left in the old final challenge moves to TeachBack and starts it fresh; old reports still count', async () => {
  const root = mkdtempSync(join(tmpdir(), 'ma-move-'));
  const slug = createGoal(root, 'Save for a second oven');
  writeFileSync(join(root, slug, 'goal.json'), JSON.stringify({ ...readJson(join(root, slug, 'goal.json')), phase: 'final' }));
  assert.equal(listGoals(root)[0].goal.phase, 'teachback');
  assert.equal(readJson(join(root, slug, 'goal.json')).phase, 'teachback', 'saved, so it moves once');
  const g = { root, slug };
  assert.equal(reached(g), false);
  const dir = join(root, slug, 'final');
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'report-1.md'), '# Goal report, attempt 1\n\n## Goal reached\n\nText.\n');
  assert.equal(reached(g), true, 'a goal reached in the old challenge stays reached');
  assert.equal(now(g).attempt, 0, 'TeachBack starts fresh');
});

test('a goal counts as reached once any TeachBack report says Goal reached', () => {
  const root = mkdtempSync(join(tmpdir(), 'ma-reached-'));
  const slug = createGoal(root, 'Save for a second oven');
  const g = { root, slug }, dir = join(root, slug, 'teachback');
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'report-1.md'), '# Goal report, TeachBack 1\n\n## Almost there\n\nText.\n');
  assert.equal(reached(g), false);
  writeFileSync(join(dir, 'report-2.md'), '# Goal report, TeachBack 2\n\n## Goal reached\n\nText.\n');
  assert.equal(reached(g), true);
});
