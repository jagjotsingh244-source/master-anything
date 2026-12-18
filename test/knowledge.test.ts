// Goal rename and delete, the plan's evidence from the probe, and Atlas (v0.8,
// docs/ATLAS.md). Its calls use the fake CLI.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { addMessage, createGoal, listGoals, openGoal, renameGoal, saveGoal } from '../src/main/storage/index.ts';
import { evidence, parsePlan } from '../src/main/plan/index.ts';
import { forget, idle, know, knowledge, markdown, merge, parseFound, remove, removeGoal, simplify, type Store, test as testMe, update } from '../src/main/knowledge/index.ts';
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

const none = JSON.stringify({ goals: [] });
const brainCtx = (r: string) => ({ root: r, cli: 'claude' as const, prompts });

test("update: nothing runs after a lesson; Update reads the lesson with the learner's replies, keeps their notes, joins goals, then works out what's next once", async () => {
  const r = root();
  const a = taught(r, 'Understand how LLMs work', llm, ['A token is a piece of a word.', 'Right. ```explore\n<script>big()</script>\n``` Tokens fill the context window.']);
  assert.equal(knowledge(r).pending, 1, 'the known concept and the skipped one were never taught');
  fake.replies({ extract: JSON.stringify({ ideas: [{ id: 'p1', name: 'Token', statement: 'An LLM reads text as tokens, pieces of words.', blob: 'Machine learning',
      inYourWords: 'Text gets cut into tokens before the model sees it.', atFirst: 'Thought a token was a whole word; it is often a piece of one.' },
    { id: 'p2', name: 'Context window', statement: 'A model attends to a fixed number of tokens at once.', blob: 'Machine learning', inYourWords: '' }],
    chains: [{ premises: ['p1'], conclusion: 'p2' }] }), next: none });
  fake.reset();
  const changes: string[] = [];
  update(brainCtx(r), () => changes.push(knowledge(r).adding ?? 'done'));
  update(brainCtx(r), () => changes.push('again')); // already running: no second run
  await idle();
  const calls = fake.calls();
  assert.deepEqual(calls.map((c) => c.input.match(/You are (\w+ \w+)/)![1]), ['building a', 'working out'],
    'one Extract, nothing to match against, then Next once');
  assert.match(calls[0].input, /Concept just taught: Tokens/);
  assert.match(calls[0].input, /Tutor: A token is a piece of a word\.[\s\S]*Learner: My answer is B\.[\s\S]*Tutor: Right\. \[an interactive explorable\] Tokens fill/);
  assert.doesNotMatch(calls[0].input, /big\(\)/);
  assert.deepEqual(changes, ['Adding “Tokens”… 1 of 1', 'Working out where each goal can go next…', 'done']);
  let s = store(r);
  const ctx = s.ideas.find((n) => n.name === 'Context window')!;
  const tok = s.ideas.find((n) => n.name === 'Token')!;
  assert.deepEqual([s.version, s.ideas.length, s.chains.length, s.covered], [2, 2, 1, { [a]: [0] }]);
  assert.deepEqual(tok.notes, [{ goal: a, concept: 0, words: 'Text gets cut into tokens before the model sees it.', atFirst: 'Thought a token was a whole word; it is often a piece of one.' }]);
  assert.deepEqual([tok.blob, ctx.notes], ['Machine learning', [{ goal: a, concept: 0 }]], 'an empty note is left out');
  assert.equal(knowledge(r).pending, 0);

  // The note as Markdown, made when asked: front matter, the tutor's statement, the learner's words, the links.
  const md = markdown(r, tok.id);
  assert.match(md, /^---\nidea: "Token"\nblob: "Machine learning"\nlearned in: "Understand how LLMs work, concept 1"\n---\n# Token\n\nAn LLM reads text as tokens, pieces of words\./);
  assert.match(md, /## In your words\nText gets cut[\s\S]*## At first you thought\nThought a token[\s\S]*## Leads to\n- \[\[Context window\]\]/);
  assert.match(markdown(r, ctx.id), /## Follows from\n- \[\[Token\]\]/);
  assert.doesNotMatch(markdown(r, ctx.id), /In your words/);
  assert.match(markdown(r), /^# My Atlas\n\n2 ideas[\s\S]*## Token[\s\S]*## Context window/, 'Download all: every note in one file');

  // TeachBack's explanation of the concept is its ideas' "In your words", shown and exported; the store keeps the lesson's.
  mkdirSync(join(r, a, 'teachback'), { recursive: true });
  writeFileSync(join(r, a, 'teachback', 'words.json'), JSON.stringify({ Tokens: 'The model sees pieces of words, not words.' }));
  assert.equal(knowledge(r).ideas.find((n) => n.name === 'Token')!.notes![0].words, 'The model sees pieces of words, not words.');
  assert.match(markdown(r, tok.id), /## In your words\nThe model sees pieces of words, not words\./);
  assert.equal(store(r).ideas.find((n) => n.name === 'Token')!.notes![0].words, 'Text gets cut into tokens before the model sees it.');
  rmSync(join(r, a, 'teachback'), { recursive: true });

  const b = taught(r, 'Build my first AI agent', '# Plan: Build my first AI agent\n\n- [x] The agent loop: model, tool, repeat\n', ['An agent calls the model in a loop.']);
  fake.replies({ extract: JSON.stringify({ ideas: [{ id: 'p1', name: 'Context limit', statement: 'A model attends to only a fixed number of tokens at once.', inYourWords: 'It can only look at so much.' },
    { id: 'p2', name: 'Agent loop', statement: 'An agent calls the model, runs the tool it asks for, and repeats.' }], chains: [{ premises: ['p1'], conclusion: 'p2' }] }),
    match: JSON.stringify({ links: [{ id: 'p1', linkTo: ctx.id }, { id: 'p2', linkTo: 'n_000000' }] }), next: none });
  fake.reset();
  update(brainCtx(r), () => {});
  await idle();
  const [extract, match] = fake.calls();
  assert.match(extract.input, /Blobs Atlas already has: Machine learning/);
  assert.match(extract.input, /The graph so far from this goal:\nIdeas:\n\(none yet\)/);
  assert.match(match.input, /You are merging new ideas/);
  assert.ok(match.input.includes(`- ${ctx.id}: Context window: A model attends`), 'the candidates are the other goal\'s ideas, by id');
  s = store(r);
  const joined = s.ideas.find((n) => n.id === ctx.id)!;
  assert.deepEqual(joined.from, [a, b], 'the matched idea is now taught by both goals');
  assert.ok(joined.aliases.includes('Context limit'));
  assert.deepEqual(joined.notes!.map((x) => x.goal), [a, b], 'and keeps a note from each lesson');
  assert.match(markdown(r, ctx.id), /learned in: "Understand how LLMs work, concept 1; Build my first AI agent, concept 1"[\s\S]*## In your words\n\(Build my first AI agent, concept 1\) It can only look/);
  const loop = s.ideas.find((n) => n.name === 'Agent loop')!;
  assert.deepEqual(loop.from, [b], 'a link to an idea that was not a candidate is ignored');
  assert.ok(s.chains.some((c) => c.premises[0] === ctx.id && c.conclusion === loop.id && c.from[0] === b), 'the chain runs across goals');

  fake.reset();
  update(brainCtx(r), () => {});
  await idle();
  assert.equal(fake.calls().length, 0, 'nothing new: Update makes no call once the next concepts are saved');
});

test('the first update after upgrading redoes the lessons already in the brain; kept ideas stay', async () => {
  const r = root();
  const a = taught(r, 'Understand how LLMs work', llm, ['A token is a piece of a word.']);
  const idea = (id: string, ...from: string[]) => ({ id, name: id, statement: id, aliases: [], from });
  writeFileSync(join(r, 'graph.json'), JSON.stringify({ ideas: [idea('n_a', a), idea('n_k', 'kept:pg:1')], chains: [], covered: { [a]: [0] },
    kept: { 'kept:pg:1': { name: 'Postgres', color: '#5E7D6A' } } }));
  assert.deepEqual([knowledge(r).pending, knowledge(r).ideas.length], [1, 2], 'until Update, the old picture stays and the lesson counts as not added');
  fake.replies({ extract: JSON.stringify({ ideas: [{ id: 'p1', name: 'Token', statement: 'An LLM reads text as tokens.', blob: 'Machine learning' }], chains: [] }),
    next: none });
  update(brainCtx(r), () => {});
  await idle();
  const s = store(r);
  assert.deepEqual(s.ideas.map((n) => [n.name, n.blob]), [['n_k', undefined], ['Token', 'Machine learning']], 'the lesson is redone; the kept idea stays');
});

test('Next: what it reads, how its reply lands, and what the app takes away (known, learned, in a plan, removed, over the caps)', async () => {
  const r = root();
  const a = taught(r, 'Understand how LLMs work', llm, ['A token is a piece of a word.']);
  const n = (name: string, subject = 'Machine learning') => ({ name, subject, why: `builds on your Token: ${name}`, buildsOn: ['n_000000'] });
  fake.replies({ extract: JSON.stringify({ ideas: [{ id: 'p1', name: 'Token', statement: 'An LLM reads text as tokens.', blob: 'Machine learning' }], chains: [] }),
    next: JSON.stringify({ goals: [{ chat: a, next: [n('Positional encoding'), n('Embeddings'), n('Attention'), n('tokens'), n('Sampling'), n('Byte pair encoding'),
      n('Positional encodings'), n('Softmax', 'Math'), n('Tokenizer training'), n('Layer norm'), { name: '', subject: 'Math' }],
      upcoming: [{ name: 'Attention', subject: 'Machine learning' }] }, { chat: 'not-a-chat', next: [n('Elsewhere')] }] }) });
  update(brainCtx(r), () => {});
  await idle();
  const call = fake.calls().at(-1)!;
  assert.match(call.input, /You are working out where each of a learner's goals can go next/);
  assert.match(call.input, /Chat [^\n]+: Understand how LLMs work\n  1\. Tokens \(taught\)\n  2\. Embeddings \(already known\)\n  3\. Sampling \(skipped\)\n  4\. Attention \(not taught yet\)\n  Ideas it taught: n_\w+ Token/);
  assert.match(call.input, /Concepts the learner already knew:\n- Embeddings/);
  assert.match(call.input, /Subjects already in use: Machine learning\n\nNext concepts saved last time:\n\[\]/);
  assert.deepEqual(store(r).next!.map((x) => x.name).slice(0, 3), ['Positional encoding', 'Embeddings', 'Attention'], 'only the learner\'s goals; a plural of a name already given is the same concept');
  assert.ok(store(r).next!.every((x) => !x.buildsOn.length), 'a link to an idea the brain lacks is dropped');
  const names = () => knowledge(r).next.map((x) => x.name);
  assert.deepEqual(names(), ['Positional encoding', 'Byte pair encoding', 'Softmax', 'Tokenizer training'],
    'known, in a plan, or an idea (any case or plural) is taken away; then at most 3 per subject');
  assert.deepEqual(knowledge(r).coming, [{ goal: a, name: 'Attention', subject: 'Machine learning' }], 'what the plan still teaches, with the subject Next gave it');
  assert.equal(knowledge(r).ready, true);
  // Remove from this goal: gone at once, told to the next update; Put back returns it.
  remove(r, a, 'softmax');
  assert.deepEqual([names(), knowledge(r).removed], [['Positional encoding', 'Byte pair encoding', 'Tokenizer training'], [{ goal: a, name: 'softmax' }]]);
  // I know this: the next concept becomes an idea of its goal.
  know(r, a, 'positional encoding');
  const v = store(r).ideas.find((x) => x.name === 'Positional encoding')!;
  assert.deepEqual([v.from, v.by, v.blob], [[a], 'said', 'Machine learning']);
  assert.deepEqual(names(), ['Byte pair encoding', 'Tokenizer training', 'Layer norm'], 'and a concept over the cap moves up');
  assert.match(markdown(r, v.id), /you said you knew it/);
  taught(r, 'Learn linear algebra', '# Plan: Learn linear algebra\n\n- [x] Matrices: x\n', ['A matrix is a grid of numbers.']);
  fake.reset();
  update(brainCtx(r), () => {});
  await idle();
  const calls = fake.calls(), [extract, again] = [calls[0], calls.at(-1)!];
  assert.match(extract.input, /Blobs Atlas already has: Machine learning, Math\n/, "Extract is offered every subject, also the next concepts'");
  assert.match(again.input, /Topics the learner said they don't want to learn:\n- softmax \(for Understand how LLMs work\)/);
  assert.match(again.input, /Next concepts saved last time:\n\[\{"chat":/);
  remove(r, a, 'Softmax', true);
  assert.deepEqual(knowledge(r).removed, [], 'Put back');
});

test("v0.7's Not for me loads as removed from every goal, and Put back from any goal undoes it", () => {
  const r = root();
  const a = goal(r, 'Learn RAG', '# Plan: Learn RAG\n\n- [x] Tokens: x\n');
  writeFileSync(join(r, 'graph.json'), JSON.stringify({ version: 2, covered: {}, kept: {}, chains: [], ideas: [], skip: ['Probability'],
    next: [{ goal: a, name: 'Probability', subject: 'Math', why: 'x', buildsOn: [] }, { goal: a, name: 'Reranking', subject: 'Search', why: 'y', buildsOn: [] }] }));
  assert.deepEqual([knowledge(r).removed, knowledge(r).next.map((x) => x.name)], [[{ goal: '*', name: 'Probability' }], ['Reranking']]);
  remove(r, a, 'probability', true);
  assert.deepEqual(knowledge(r).next.map((x) => x.name), ['Probability', 'Reranking']);
});

test('Test next: one Test call marks the answers; a concept passed joins its goal, follows from what it builds on, and leaves every goal\'s next', async () => {
  const r = root();
  const a = goal(r, 'Learn RAG', '# Plan: Learn RAG\n\n- [x] Tokens: x\n'), b = goal(r, 'How networks learn', '# Plan: Nets\n\n- [x] Loss: x\n');
  const next = (goal: string, name: string) => ({ goal, name, subject: 'Math', why: `builds on your Token: ${name}`, buildsOn: ['n_tok'] });
  writeFileSync(join(r, 'graph.json'), JSON.stringify({ version: 2, covered: {}, kept: {}, chains: [],
    ideas: [{ id: 'n_tok', name: 'Token', statement: 'x', aliases: [], from: [a] }, { id: 'n_loss', name: 'Loss', statement: 'y', aliases: [], from: [b] }],
    next: [next(a, 'Matrices'), next(a, 'Probability'), next(b, 'Matrices')] }));
  assert.deepEqual(knowledge(r).next.filter((x) => x.name === 'Matrices').map((x) => x.goal), [a, b], 'a concept next for two goals: learn once, helps both');
  fake.replies({ test: JSON.stringify({ results: [{ name: 'matrices', pass: true, why: 'You explained what it does.', statement: 'A matrix maps vectors to vectors.', inYourWords: 'A grid that turns vectors into vectors.' },
    { name: 'Probability', pass: true, why: 'Empty.' }] }) });
  fake.reset();
  const results = await testMe(brainCtx(r), a, [{ name: 'Matrices', question: 'Q1?', answer: 'A grid of numbers that turns one vector into another.' },
    { name: 'Probability', question: 'Q2?', answer: ' ' }]);
  assert.deepEqual(results, [{ name: 'Matrices', pass: true, why: 'You explained what it does.' }, { name: 'Probability', pass: false, why: 'Empty.' }],
    'an empty answer never passes');
  const [call] = fake.calls();
  assert.match(call.input, /Goal: Learn RAG\nIdeas it taught: Token\n\n## Matrices\nWhat it builds on: builds on your Token: Matrices\nQuestion: Q1\?\nAnswer: A grid[\s\S]*Answer: \(no answer\)/);
  const m = store(r).ideas.find((x) => x.name === 'Matrices')!;
  assert.deepEqual([m.from, m.by, m.statement, m.mine, m.blob], [[a], 'test', 'A matrix maps vectors to vectors.', 'A grid that turns vectors into vectors.', 'Math']);
  assert.ok(store(r).chains.some((c) => c.premises[0] === 'n_tok' && c.conclusion === m.id), 'it follows from what it builds on');
  assert.deepEqual(knowledge(r).next.map((x) => [x.goal, x.name]), [[a, 'Probability']], "passed once, it leaves every goal's next; a miss stays next");
  assert.match(markdown(r, m.id), /passed a test[\s\S]*## In your words\nA grid that turns/);
  await assert.rejects(testMe(brainCtx(r), a, [{ name: 'Matrices', question: 'q', answer: 'x' }]), /no longer next/);
  fake.replies({ test: 'no idea' });
  await assert.rejects(testMe(brainCtx(r), a, [{ name: 'Probability', question: 'q', answer: 'x' }]), /couldn't be marked/);
});

test('the probe, plan, teaching and TeachBack never read Atlas, and finishing a lesson calls nothing', () => {
  const src = (f: string) => readFileSync(join(import.meta.dirname, '..', 'src', 'main', f), 'utf8');
  for (const f of ['probe/index.ts', 'plan/index.ts', 'teach/index.ts', 'teachback/index.ts', 'docs/index.ts', 'cli/index.ts'])
    assert.doesNotMatch(src(f), /knowledge|graph\.json/, `${f} must not read Atlas`);
  const advance = src('index.ts').match(/ipcMain\.handle\('advance'.*/)![0];
  assert.doesNotMatch(advance, /update|build|knowledge/);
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
  assert.deepEqual(knowledge(r), { sources: [{ id: listGoals(r)[0].slug, name: 'Learn Rust', color: '#A4502E' }], ideas: [], chains: [], pending: 0, adding: undefined,
    next: [], coming: [], removed: [], ready: false },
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
  update(brainCtx(r), () => {});
  await idle();
  assert.equal(knowledge(r).pending, 1);
  assert.equal(existsSync(join(r, 'graph.json')), false);
});
