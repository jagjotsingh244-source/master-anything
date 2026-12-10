// Goal rename and delete, the plan's evidence from the probe, and the knowledge graph on
// learnharness's mechanism (owner's requests, 2026-12-10). Graph calls use the fake CLI.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { addMessage, createGoal, listGoals, openGoal, renameGoal, saveGoal } from '../src/main/storage/index.ts';
import { evidence, parsePlan } from '../src/main/plan/index.ts';
import { build, forget, idle, knowledge, merge, parseFound, removeGoal, simplify, type Store } from '../src/main/knowledge/index.ts';
import { fakeCli } from './fake.ts';

const fake = fakeCli();
const prompts = join(import.meta.dirname, '..', 'prompts');

const root = () => mkdtempSync(join(tmpdir(), 'ma-knowledge-'));
let made = 0;
const goal = (r: string, title: string, plan: string) => {
  const slug = createGoal(r, title);
  writeFileSync(join(r, slug, 'plan.md'), plan);
  // Goals list by creation time; two made in the same millisecond would tie.
  saveGoal(r, slug, { ...openGoal(r, slug).goal, createdAt: new Date(Date.UTC(2026, 0, 1, 0, 0, made++)).toISOString() });
  return slug;
};
const postgres = `# Plan: Speed up my Postgres queries

- [x] What a Seq Scan means: you explained that the whole table was read (already known)
- [x] How a B-tree index speeds lookups: jump straight to one customer's rows
- [x] Write cost of indexes: what each insert pays (skipped)
- [ ] Expression indexes: why lower(email) needs its own index
`;
const health = `# Plan: Keep our database healthy

- [x] Vacuum and dead rows: why deleted rows still take space
- [x] B-tree index bloat: how an index grows past its rows
- [ ] Reading pg_stat views: where Postgres keeps its counters
`;

test('rename changes only the label; empty or the goal itself goes back; other folders are refused', () => {
  const r = root();
  const slug = createGoal(r, 'Speed up the slow queries in my Postgres app');
  renameGoal(r, slug, '  Postgres   speed ');
  assert.equal(openGoal(r, slug).goal.name, 'Postgres speed');
  assert.equal(openGoal(r, slug).goal.title, 'Speed up the slow queries in my Postgres app', 'calls still get the goal');
  renameGoal(r, slug, '');
  assert.equal(openGoal(r, slug).goal.name, undefined);
  renameGoal(r, slug, 'Speed up the slow queries in my Postgres app');
  assert.equal(openGoal(r, slug).goal.name, undefined);
  assert.throws(() => renameGoal(r, '../elsewhere', 'x'), /not there/);
  assert.throws(() => renameGoal(r, 'no-such-goal', 'x'), /not there/);
});

test("the plan's evidence: each concept gets the probe answer on it, matched by name, or none", () => {
  const plan = parsePlan(postgres);
  const ask = (concept: string) => ({ concept, question: '', options: { A: '', B: '', C: '', D: '' }, answer: 'A' as const });
  const shown = evidence(plan, {
    questions: [ask('What a Seq Scan means'), ask('Expression indexes for functions like lower()'), ask('CREATE INDEX CONCURRENTLY')],
    answers: [{ choice: 'C', confidence: 'Certain', reasoning: 'r', right: true }, { choice: 'idk', confidence: 'Guessing', reasoning: '', right: false },
      { choice: 'B', confidence: 'Unsure', reasoning: 'r', right: false }],
  });
  assert.deepEqual(shown.concepts.map((k) => k.probe), [
    { choice: 'C', confidence: 'Certain', right: true }, undefined, undefined, { choice: 'idk', confidence: 'Guessing', right: false }]);
});

// A goal in teaching whose first concept was taught: the tutor's messages, a learner reply between them.
function taught(r: string, title: string, plan: string, teaching: string[]) {
  const slug = goal(r, title, plan);
  saveGoal(r, slug, { ...openGoal(r, slug).goal, phase: 'teach' });
  teaching.forEach((t, i) => { if (i) addMessage(r, slug, 'learner', 'My answer is B.', 0); addMessage(r, slug, 'tutor', t, 0, i ? 'right' : undefined); });
  return slug;
}
const llm = `# Plan: Understand how LLMs work

- [x] Tokens: what the model reads
- [x] Embeddings: words as points in space (already known)
- [x] Sampling: how a reply is picked (skipped)
- [ ] Attention: how words look at each other
`;
const store = (r: string) => JSON.parse(readFileSync(join(r, 'graph.json'), 'utf8')) as Store;
const found = (ideas: [string, string][], chains: [string[], string][] = []) => ({
  ideas: ideas.map(([id, name]) => ({ id, name, statement: `${name}, stated.` })), chains: chains.map(([premises, conclusion]) => ({ premises, conclusion })) });

test('merge: new ideas get ids, chain ends resolve or drop, and a redundant chain gives its goal to the one that covers it', () => {
  const s: Store = { ideas: [], chains: [], covered: {}, kept: {} };
  merge(s, 'a', found([['p1', 'A'], ['p2', 'B'], ['p3', 'C'], ['p4', 'X'], ['p5', 'Y']],
    [[['p1', 'p2'], 'p4'], [['p4', 'p3'], 'p5'], [['p9'], 'p5'], [['p5'], 'p5'], [['p1'], 'p9']]), []);
  const id = (name: string) => s.ideas.find((n) => n.name === name)!.id;
  assert.ok(s.ideas.every((n) => /^n_[0-9a-f]{6}$/.test(n.id)) && new Set(s.ideas.map((n) => n.id)).size === 5);
  assert.deepEqual(s.chains.map((c) => c.premises.map((p) => s.ideas.find((n) => n.id === p)!.name).join('+') + '>' + s.ideas.find((n) => n.id === c.conclusion)!.name),
    ['A+B>X', 'X+C>Y'], 'unknown ends and a premise that is its own conclusion leave nothing to argue from');
  // [A,B]>X and [X,C]>Y already give Y from A, B and C; [Y]>Z beats [X,Y]>Z with fewer premises.
  merge(s, 'b', { ideas: [{ id: 'p1', name: 'Z', statement: 'Z, stated.' }],
    chains: [{ premises: [id('A'), id('B'), id('C')], conclusion: id('Y') }, { premises: [id('X'), id('Y')], conclusion: 'p1' }, { premises: [id('Y')], conclusion: 'p1' }] }, []);
  assert.deepEqual(s.chains.map((c) => c.from), [['a'], ['a', 'b'], ['b']], 'goal b now also stands behind [X,C]>Y');
  assert.equal(simplify(s.chains).length, 3);
  // A matched idea is the same node: the new wording joins it, and the goal joins its sources.
  merge(s, 'c', { ideas: [{ id: 'p1', name: 'Ex', statement: 'X, put another way.' }], chains: [] }, [{ id: 'p1', linkTo: id('X') }]);
  const x = s.ideas.find((n) => n.name === 'X')!;
  assert.deepEqual([x.from, x.aliases, s.ideas.length], [['a', 'c'], ['Ex', 'X, put another way.'], 6]);
});

test("build: after teaching, Extract sees only the tutor's words; Match joins goals through ideas the graph already has", async () => {
  const r = root();
  const a = taught(r, 'Understand how LLMs work', llm, ['A token is a piece of a word.', 'Right. ```explore\n<script>big()</script>\n``` Tokens fill the context window.']);
  assert.equal(knowledge(r).pending, 1, 'the known concept and the skipped one were never taught');
  fake.replies({ extract: JSON.stringify({ ideas: [{ id: 'p1', name: 'Token', statement: 'An LLM reads text as tokens, pieces of words.' },
    { id: 'p2', name: 'Context window', statement: 'A model attends to a fixed number of tokens at once.' }], chains: [{ premises: ['p1'], conclusion: 'p2' }] }) });
  fake.reset();
  const changes: number[] = [];
  build({ root: r, cli: 'claude', prompts }, a, () => changes.push(1));
  build({ root: r, cli: 'claude', prompts }, a, () => changes.push(1)); // already queued: no second job
  await idle();
  const calls = fake.calls();
  assert.equal(calls.length, 1, 'one goal in the graph: nothing to match against');
  assert.match(calls[0].input, /You are building a knowledge graph from a lesson/);
  assert.match(calls[0].input, /Concept just taught: Tokens/);
  assert.match(calls[0].input, /A token is a piece of a word\.[\s\S]*\[an interactive explorable\] Tokens fill/);
  assert.doesNotMatch(calls[0].input, /My answer is B|big\(\)/);
  assert.equal(changes.length, 2);
  let s = store(r);
  const ctx = s.ideas.find((n) => n.name === 'Context window')!;
  assert.deepEqual([s.ideas.length, s.chains.length, s.covered], [2, 1, { [a]: [0] }]);
  assert.equal(knowledge(r).pending, 0);

  const b = taught(r, 'Build my first AI agent', '# Plan: Build my first AI agent\n\n- [x] The agent loop: model, tool, repeat\n', ['An agent calls the model in a loop.']);
  fake.replies({ extract: JSON.stringify({ ideas: [{ id: 'p1', name: 'Context limit', statement: 'A model attends to only a fixed number of tokens at once.' },
    { id: 'p2', name: 'Agent loop', statement: 'An agent calls the model, runs the tool it asks for, and repeats.' }], chains: [{ premises: ['p1'], conclusion: 'p2' }] }),
    match: JSON.stringify({ links: [{ id: 'p1', linkTo: ctx.id }, { id: 'p2', linkTo: 'n_000000' }] }) });
  fake.reset();
  build({ root: r, cli: 'claude', prompts }, undefined, () => {});
  await idle();
  const [extract, match] = fake.calls();
  assert.match(extract.input, /The graph so far from this goal:\nIdeas:\n\(none yet\)/);
  assert.match(match.input, /You are merging new ideas/);
  assert.ok(match.input.includes(`- ${ctx.id}: Context window: A model attends`), 'the candidates are the other goal\'s ideas, by id');
  s = store(r);
  const joined = s.ideas.find((n) => n.id === ctx.id)!;
  assert.deepEqual(joined.from, [a, b], 'the matched idea is now taught by both goals');
  assert.ok(joined.aliases.includes('Context limit'));
  const loop = s.ideas.find((n) => n.name === 'Agent loop')!;
  assert.deepEqual(loop.from, [b], 'a link to an idea that was not a candidate is ignored');
  assert.ok(s.chains.some((c) => c.premises[0] === ctx.id && c.conclusion === loop.id && c.from[0] === b), 'the chain runs across goals');
});

test('delete: the folder goes to the trash; its ideas stay only if kept, and ideas another goal taught always stay', async () => {
  const r = root();
  const a = goal(r, 'Understand how LLMs work', llm);
  const b = goal(r, 'Build my first AI agent', '# Plan: Agents\n\n- [x] Loop: x\n');
  const idea = (id: string, ...from: string[]) => ({ id, name: id, statement: id, aliases: [], from });
  writeFileSync(join(r, 'graph.json'), JSON.stringify({ ideas: [idea('n_a', a), idea('n_ab', a, b), idea('n_b', b)],
    chains: [{ premises: ['n_a'], conclusion: 'n_ab', from: [a] }, { premises: ['n_ab'], conclusion: 'n_b', from: [b] }], covered: { [a]: [0], [b]: [0] }, kept: {} }));
  const trashed: string[] = [];
  const trash = async (dir: string) => { trashed.push(dir); rmSync(dir, { recursive: true }); };
  renameGoal(r, a, 'LLMs');
  await removeGoal(r, a, true, trash);
  assert.deepEqual(trashed, [join(r, a)]);
  assert.deepEqual(listGoals(r).map((g) => g.slug), [b]);
  let k = knowledge(r);
  const kept = k.sources.find((g) => g.deleted)!;
  assert.deepEqual([kept.name, k.ideas.length, k.chains.length], ['LLMs', 3, 2]);
  assert.deepEqual(k.ideas.find((n) => n.id === 'n_ab')!.from, [kept.id, b]);
  assert.equal(store(r).covered[a], undefined);
  assert.equal(openGoal(r, createGoal(r, 'Learn Rust')).goal.color, '#A4502E', "a new goal takes the deleted goal's color, not one still in use");
  await removeGoal(r, b, false, trash);
  k = knowledge(r);
  assert.deepEqual([k.ideas.map((n) => n.id), k.chains.length], [['n_a', 'n_ab'], 1], "only b's own idea and chain go");
  await assert.rejects(removeGoal(r, '../x', true, trash), /not there/);
  forget(r, kept.id);
  assert.deepEqual(knowledge(r), { sources: [{ id: listGoals(r)[0].slug, name: 'Learn Rust', color: '#A4502E' }], ideas: [], chains: [], pending: 0, adding: undefined },
    'a kept goal can leave the graph later');
});

test("v0.3's kept concepts (knowledge.json) carry over as ideas of their deleted goal", () => {
  const r = root();
  writeFileSync(join(r, 'knowledge.json'), JSON.stringify({ goals: [{ id: 'kept:pg:1', name: 'Postgres', color: '#5E7D6A', deleted: true }],
    concepts: [{ goal: 'kept:pg:1', name: 'B-tree index', why: 'jump straight to the rows', known: false }] }));
  const k = knowledge(r);
  assert.deepEqual(k.sources, [{ id: 'kept:pg:1', name: 'Postgres', color: '#5E7D6A', deleted: true }]);
  assert.deepEqual(k.ideas.map((n) => [n.name, n.statement, n.from]), [['B-tree index', 'jump straight to the rows', ['kept:pg:1']]]);
  forget(r, 'kept:pg:1');
  assert.deepEqual([knowledge(r).sources, knowledge(r).ideas], [[], []], 'and can leave it');
});

test('a bad Extract reply leaves the concept pending, to be tried again', async () => {
  assert.throws(() => parseFound('Sorry, no JSON here'), /wasn't the JSON/);
  assert.deepEqual(parseFound('```json\n{"ideas": [{"id": "p1", "name": " Token ", "statement": "x"}, {"id": "p2", "name": ""}], "chains": [{"premises": "p1"}]}\n```'),
    { ideas: [{ id: 'p1', name: 'Token', statement: 'x' }], chains: [] });
  const r = root();
  taught(r, 'Understand how LLMs work', llm, ['A token is a piece of a word.']);
  fake.replies({ extract: 'I could not do that.' });
  build({ root: r, cli: 'claude', prompts }, undefined, () => {});
  await idle();
  assert.equal(knowledge(r).pending, 1);
  assert.equal(existsSync(join(r, 'graph.json')), false);
});
