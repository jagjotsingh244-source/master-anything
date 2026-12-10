// Goal rename and delete, the plan's evidence from the probe, and Second Brain (v0.6, on
// learnharness's mechanism; docs/SECOND-BRAIN.md). Its calls use the fake CLI.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { addMessage, createGoal, listGoals, openGoal, renameGoal, saveGoal } from '../src/main/storage/index.ts';
import { evidence, parsePlan } from '../src/main/plan/index.ts';
import { brain, forget, idle, knowledge, lookup, markdown, merge, parseFound, removeGoal, simplify, type Store, update } from '../src/main/knowledge/index.ts';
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

const none = JSON.stringify({ directions: [] });
const nothing = JSON.stringify({ topics: [], next: [], blobs: [] });
const brainCtx = (r: string) => ({ root: r, cli: 'claude' as const, prompts });

test("update: nothing runs after a lesson; Update reads the lesson with the learner's replies, keeps their notes, joins goals, then checks directions once", async () => {
  const r = root();
  const a = taught(r, 'Understand how LLMs work', llm, ['A token is a piece of a word.', 'Right. ```explore\n<script>big()</script>\n``` Tokens fill the context window.']);
  assert.equal(knowledge(r).pending, 1, 'the known concept and the skipped one were never taught');
  fake.replies({ extract: JSON.stringify({ ideas: [{ id: 'p1', name: 'Token', statement: 'An LLM reads text as tokens, pieces of words.', blob: 'Machine learning',
      inYourWords: 'Text gets cut into tokens before the model sees it.', atFirst: 'Thought a token was a whole word; it is often a piece of one.' },
    { id: 'p2', name: 'Context window', statement: 'A model attends to a fixed number of tokens at once.', blob: 'Machine learning', inYourWords: '' }],
    chains: [{ premises: ['p1'], conclusion: 'p2' }] }), directions: none, check: nothing });
  fake.reset();
  const changes: string[] = [];
  update(brainCtx(r), () => changes.push(knowledge(r).adding ?? 'done'));
  update(brainCtx(r), () => changes.push('again')); // already running: no second run
  await idle();
  const calls = fake.calls();
  assert.deepEqual(calls.map((c) => c.input.match(/You are (\w+ \w+)/)![1]), ['building a', 'working out', 'checking a'],
    "one Extract, nothing to match against, then Directions and Check once");
  assert.match(calls[0].input, /Concept just taught: Tokens/);
  assert.match(calls[0].input, /Tutor: A token is a piece of a word\.[\s\S]*Learner: My answer is B\.[\s\S]*Tutor: Right\. \[an interactive explorable\] Tokens fill/);
  assert.doesNotMatch(calls[0].input, /big\(\)/);
  assert.deepEqual(changes, ['Adding “Tokens”… 1 of 1', 'Checking your directions…', 'done']);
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
  assert.match(markdown(r), /^# My Second Brain\n\n2 ideas[\s\S]*## Token[\s\S]*## Context window/, 'Download all: every note in one file');

  const b = taught(r, 'Build my first AI agent', '# Plan: Build my first AI agent\n\n- [x] The agent loop: model, tool, repeat\n', ['An agent calls the model in a loop.']);
  fake.replies({ extract: JSON.stringify({ ideas: [{ id: 'p1', name: 'Context limit', statement: 'A model attends to only a fixed number of tokens at once.', inYourWords: 'It can only look at so much.' },
    { id: 'p2', name: 'Agent loop', statement: 'An agent calls the model, runs the tool it asks for, and repeats.' }], chains: [{ premises: ['p1'], conclusion: 'p2' }] }),
    match: JSON.stringify({ links: [{ id: 'p1', linkTo: ctx.id }, { id: 'p2', linkTo: 'n_000000' }] }), directions: none, check: nothing });
  fake.reset();
  update(brainCtx(r), () => {});
  await idle();
  const [extract, match] = fake.calls();
  assert.match(extract.input, /Blobs Second Brain already has: Machine learning/);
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
  assert.equal(fake.calls().length, 0, 'nothing new: Update makes no call once directions are saved');
});

test('the first update after upgrading redoes the lessons already in the brain; kept ideas stay', async () => {
  const r = root();
  const a = taught(r, 'Understand how LLMs work', llm, ['A token is a piece of a word.']);
  const idea = (id: string, ...from: string[]) => ({ id, name: id, statement: id, aliases: [], from });
  writeFileSync(join(r, 'graph.json'), JSON.stringify({ ideas: [idea('n_a', a), idea('n_k', 'kept:pg:1')], chains: [], covered: { [a]: [0] },
    kept: { 'kept:pg:1': { name: 'Postgres', color: '#5E7D6A' } } }));
  assert.deepEqual([knowledge(r).pending, knowledge(r).ideas.length], [1, 2], 'until Update, the old picture stays and the lesson counts as not added');
  fake.replies({ extract: JSON.stringify({ ideas: [{ id: 'p1', name: 'Token', statement: 'An LLM reads text as tokens.', blob: 'Machine learning' }], chains: [] }),
    directions: none, check: JSON.stringify({ topics: [], next: [], blobs: [{ id: 'n_k', blob: 'Databases' }, { id: 'n_zz', blob: 'X' }] }) });
  update(brainCtx(r), () => {});
  await idle();
  const s = store(r);
  assert.deepEqual(s.ideas.map((n) => [n.name, n.blob]), [['n_k', 'Databases'], ['Token', 'Machine learning']], 'Check gives the kept idea its blob');
});

// Two unrelated directions over one brain: AI needs Math and Machine learning; Car engines needs Physics and Math.
function twoWays(r: string) {
  const ai = goal(r, 'Learn RAG', '# Plan: Learn RAG\n\n- [x] Tokens: x\n- [x] Vectors: x (already known)\n- [ ] Embeddings: x\n- [ ] Probability: x\n');
  const car = goal(r, 'How car engines work', '# Plan: Engines\n\n- [x] Four-stroke cycle: x\n');
  const idea = (id: string, blob: string, from: string) => ({ id, name: id, statement: id, aliases: [], from: [from], blob });
  const s: Store = { version: 2, covered: {}, kept: {},
    ideas: [idea('n_tok', 'Machine learning', ai), idea('n_ctx', 'Machine learning', ai), idea('n_4s', 'Car engines', car), idea('n_ratio', 'Math', car)],
    chains: [{ premises: ['n_ratio'], conclusion: 'n_4s', from: [car] }],
    directions: [
      { name: 'AI', links: [['Machine learning', 'Math']], next: [{ topic: 'Vectors', why: 'already known: never offered' }, { topic: 'Embeddings', why: 'your Context window rests on it' }, { topic: 'Probability', why: 'sampling rests on it' }],
        topics: [{ name: 'Tokens', blob: 'Machine learning', restsOn: [], ideas: ['n_tok'], covered: true }, { name: 'Context window', blob: 'Machine learning', restsOn: ['Tokens'], ideas: ['n_ctx'], covered: true },
          { name: 'Embeddings', blob: 'Machine learning', restsOn: ['Vectors'], plan: { goal: ai, concept: 2 }, ideas: [], covered: false },
          { name: 'Vectors', blob: 'Math', restsOn: [], ideas: [], covered: true }, { name: 'Probability', blob: 'Math', restsOn: [], plan: { goal: ai, concept: 3 }, ideas: [], covered: false }] },
      { name: 'Car engines', links: [['Car engines', 'Math']], next: [],
        topics: [{ name: 'Four-stroke cycle', blob: 'Car engines', restsOn: ['Ratios'], ideas: ['n_4s'], covered: true }, { name: 'Ratios', blob: 'Math', restsOn: [], ideas: ['n_ratio'], covered: true }] },
      { name: 'Cooking', links: [], next: [], topics: [{ name: 'Knife skills', blob: 'Cooking', restsOn: [], ideas: [], covered: false }] },
    ] };
  return { ai, car, s };
}

test('strength: the app counts what the AI judged, per direction; a shared blob shows each and the weaker; gaps are ghost dots', () => {
  const r = root();
  const { ai, s } = twoWays(r);
  const b = brain(r, s);
  assert.deepEqual(b.directions.map((d) => d.name), ['AI', 'Car engines'], 'a direction with no ideas in its blobs is hidden');
  const of = (name: string) => b.blobs.find((x) => x.name === name)!;
  assert.deepEqual(of('Machine learning').strength, [{ direction: 'AI', known: 2, needed: 3 }]);
  assert.deepEqual(of('Math').strength, [{ direction: 'AI', known: 1, needed: 2 }, { direction: 'Car engines', known: 1, needed: 1 }],
    'Math is needed by both directions, each counting only what it needs; Vectors counts because it was already known');
  assert.deepEqual(b.ghosts.map((g) => [g.name, g.blob]), [['Embeddings', 'Machine learning'], ['Probability', 'Math']]);
  assert.deepEqual(b.directions[0].links, [{ from: 'Machine learning', to: 'Math', solid: false }]);
  assert.deepEqual(b.directions[1].links, [{ from: 'Car engines', to: 'Math', solid: true }], 'a chain between the two blobs makes the link solid');
  assert.deepEqual(b.directions[0].next.map((n) => [n.topic, n.blob, n.coming?.goal]), [['Embeddings', 'Machine learning', ai], ['Probability', 'Math', ai]],
    'a known concept is never Learn next; a plan concept not taught yet is Coming up');
  // Deleting a goal recounts at once, with no update.
  s.ideas = s.ideas.filter((n) => n.id !== 'n_ctx');
  assert.deepEqual(brain(r, s).blobs.find((x) => x.name === 'Machine learning')!.strength, [{ direction: 'AI', known: 1, needed: 3 }]);
});

test('Directions and Check: what they read and how their replies land', async () => {
  const r = root();
  const a = taught(r, 'Understand how LLMs work', llm, ['A token is a piece of a word.']);
  fake.replies({ extract: JSON.stringify({ ideas: [{ id: 'p1', name: 'Token', statement: 'An LLM reads text as tokens.', blob: 'Machine learning' }], chains: [] }),
    directions: JSON.stringify({ directions: [{ name: 'AI', links: [['Machine learning', 'Math'], ['Math', 'Math']],
      topics: [{ name: 'Tokens', blob: 'Machine learning', restsOn: [], plan: { chat: a, concept: 1 } }, { name: 'Embeddings', blob: 'Machine learning', restsOn: ['Vectors'], plan: { chat: a, concept: 2 } },
        { name: 'Attention', blob: 'Machine learning', restsOn: [], plan: { chat: 'not-a-chat', concept: 4 } }, { name: 'Vectors', blob: 'Math', restsOn: [] }, { name: '', blob: 'Math' }] }] }),
    check: JSON.stringify({ topics: [{ direction: 'AI', topic: 'Tokens', ideas: ['IDEA'], known: false }, { direction: 'AI', topic: 'Embeddings', ideas: ['n_000000'], known: true },
      { direction: 'AI', topic: 'Vectors', ideas: [], known: false }],
      next: [{ direction: 'AI', topic: 'Embeddings', why: 'known: never offered' }, { direction: 'AI', topic: 'Vectors', why: 'your Embeddings rest on it' }, { direction: 'AI', topic: 'Nope', why: 'x' }] }) });
  update(brainCtx(r), () => {});
  await idle();
  const [, dirs, check] = fake.calls().slice(-3);
  assert.match(dirs.input, /Chat [^\n]+: Understand how LLMs work\n  1\. Tokens \(taught\)\n  2\. Embeddings \(already known\)\n  3\. Sampling \(skipped\)\n  4\. Attention \(not taught yet\)/);
  assert.match(dirs.input, /Directions saved last time:\n\[\]/);
  assert.match(check.input, /Concepts the learner already knew:\n- Embeddings/);
  const s = store(r);
  const d = s.directions![0];
  assert.deepEqual(d.topics.map((t) => [t.name, t.plan?.concept, t.covered]), [['Tokens', 0, false], ['Embeddings', 1, true], ['Attention', undefined, undefined], ['Vectors', undefined, false]],
    'a plan reference must name one of the chats; Embeddings is known with no ideas');
  assert.deepEqual(d.links, [['Machine learning', 'Math']]);
  assert.deepEqual(d.next.map((n) => n.topic), ['Embeddings', 'Vectors']);
  assert.deepEqual(knowledge(r).directions[0].next.map((n) => n.topic), ['Vectors'], 'known topics are filtered out of Learn next');
  assert.deepEqual(s.news, ['AI'], 'a new direction is announced');
});

test('Do I know…? one Ask call on Enter, answered from the brain, with Coming up when a plan teaches it', async () => {
  const r = root();
  const { ai, s } = twoWays(r);
  writeFileSync(join(r, 'graph.json'), JSON.stringify(s));
  fake.replies({ ask: JSON.stringify({ answer: 'partly', ideas: ['n_tok', 'n_nope'], why: 'You know Tokens, which it rests on.', plan: { chat: ai, concept: 3 } }) });
  fake.reset();
  const a = await lookup(brainCtx(r), 'Do I know embeddings?');
  assert.deepEqual(a, { answer: 'partly', ideas: ['n_tok'], why: 'You know Tokens, which it rests on.', coming: { goal: ai, name: 'Learn RAG' } });
  const [call] = fake.calls();
  assert.match(call.input, /The learner's question: Do I know embeddings\?/);
  assert.match(call.input, /- n_tok: n_tok \[Machine learning\]: n_tok/);
  assert.match(call.input, /Concepts the learner already knew:\n- Vectors/);
  fake.replies({ ask: 'no idea' });
  await assert.rejects(lookup(brainCtx(r), 'x'), /didn't come back as asked/);
});

test('the probe, plan, teaching and final never read Second Brain, and finishing a lesson calls nothing', () => {
  const src = (f: string) => readFileSync(join(import.meta.dirname, '..', 'src', 'main', f), 'utf8');
  for (const f of ['probe/index.ts', 'plan/index.ts', 'teach/index.ts', 'final/index.ts', 'docs/index.ts', 'cli/index.ts'])
    assert.doesNotMatch(src(f), /knowledge|graph\.json/, `${f} must not read Second Brain`);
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
    news: [], blobs: [], ghosts: [], directions: [] },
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
