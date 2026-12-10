// Goal rename and delete, the plan's evidence from the probe, and the knowledge graph
// (owner's requests, 2026-12-10).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createGoal, listGoals, openGoal, renameGoal, saveGoal } from '../src/main/storage/index.ts';
import { evidence, parsePlan } from '../src/main/plan/index.ts';
import { forget, knowledge, removeGoal } from '../src/main/knowledge/index.ts';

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

test('knowledge graph: learned and known concepts of every goal, in plan order, linked across goals by key words', () => {
  const r = root();
  const a = goal(r, 'Speed up my Postgres queries', postgres);
  const b = goal(r, 'Keep our database healthy', health);
  const k = knowledge(r);
  assert.deepEqual(k.goals.map((g) => g.id), [a, b]);
  assert.deepEqual(k.concepts.map((c) => `${c.goal === a ? 'A' : 'B'} ${c.name}${c.known ? ' (known)' : ''}`), [
    'A What a Seq Scan means (known)', 'A How a B-tree index speeds lookups', 'B Vacuum and dead rows', 'B B-tree index bloat']);
  assert.deepEqual(k.links, [{ a: 0, b: 1, kind: 'path' }, { a: 2, b: 3, kind: 'path' }, { a: 1, b: 3, kind: 'shared' }],
    'skipped and unlearned concepts are left out; the two B-tree concepts link across goals');
});

test('delete: the folder goes to the trash; its concepts stay in the graph only if kept', async () => {
  const r = root();
  const a = goal(r, 'Speed up my Postgres queries', postgres);
  const b = goal(r, 'Keep our database healthy', health);
  const trashed: string[] = [];
  const trash = async (dir: string) => { trashed.push(dir); rmSync(dir, { recursive: true }); };
  renameGoal(r, a, 'Postgres speed');
  await removeGoal(r, a, true, trash);
  assert.deepEqual(trashed, [join(r, a)]);
  assert.deepEqual(listGoals(r).map((g) => g.slug), [b]);
  let k = knowledge(r);
  const kept = k.goals.find((g) => g.deleted)!;
  assert.equal(kept.name, 'Postgres speed');
  assert.equal(k.concepts.filter((c) => c.goal === kept.id).length, 2);
  assert.ok(k.links.some((l) => l.kind === 'shared'), 'kept concepts still link to the other goals');
  assert.equal(openGoal(r, createGoal(r, 'Learn Rust')).goal.color, '#A4502E', "a new goal takes the deleted goal's color, not one still in use");
  await removeGoal(r, b, false, trash);
  k = knowledge(r);
  assert.deepEqual(k.concepts.map((c) => c.name), ['What a Seq Scan means', 'How a B-tree index speeds lookups']);
  await assert.rejects(removeGoal(r, '../x', true, trash), /not there/);
  forget(r, kept.id);
  assert.deepEqual(knowledge(r), { goals: [{ id: listGoals(r)[0].slug, name: 'Learn Rust', color: '#A4502E' }], concepts: [], links: [] },
    'a kept goal can leave the graph later');
});

test('shared-word links: two key words, or one word that is half of each name', () => {
  const r = root();
  goal(r, 'Indexes', '# Plan: Indexes\n\n- [x] Expression indexes: a\n- [x] Planner statistics and ANALYZE: b\n' +
    '- [x] Write cost of indexes: c\n- [x] Verifying and monitoring: d\n');
  goal(r, 'Health', '# Plan: Health\n\n- [x] Planner statistics and autovacuum: e\n- [x] Vacuum and dead rows: f\n- [x] Monitoring autovacuum: g\n');
  const k = knowledge(r);
  const shared = k.links.filter((l) => l.kind === 'shared').map((l) => [k.concepts[l.a].name, k.concepts[l.b].name].sort().join(' ~ ')).sort();
  assert.deepEqual(shared, ['Monitoring autovacuum ~ Verifying and monitoring', 'Planner statistics and ANALYZE ~ Planner statistics and autovacuum'],
    '"Expression indexes" and "Write cost of indexes" share only "index", a third of one name');
});
