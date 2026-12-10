// The knowledge graph (owner's request, 2026-12-10): every concept the learner learned
// or showed they already knew, from every goal's plan.md, plus the concepts of deleted
// goals they chose to keep (<root>/knowledge.json). No model call: concepts link in
// their plan's order (each comes after the ones it builds on), and concepts whose names
// share two key words, or one word that is half of each name, link across and within
// goals (src/main/words.ts).
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { type Goal, goalDir, label, listGoals, readJson, writeJson } from '../storage/index.ts';
import { readPlan } from '../plan/index.ts';
import { words } from '../words.ts';

// id: the goal's folder name, or kept:<folder>:<time> once the goal is deleted.
export interface Source { id: string; name: string; color: string; deleted?: boolean }
// known: shown in the probe; otherwise taught to the end.
export interface Learned { goal: string; name: string; why: string; known: boolean }
// a, b: indexes into concepts. path: next in its plan. shared: their names share key words.
export interface Knowledge { goals: Source[]; concepts: Learned[]; links: { a: number; b: number; kind: 'path' | 'shared' }[] }

const file = (root: string) => join(root, 'knowledge.json');
const kept = (root: string): Pick<Knowledge, 'goals' | 'concepts'> =>
  existsSync(file(root)) ? readJson(file(root)) : { goals: [], concepts: [] };

// Ticked and not skipped: learned in teaching, or known from the probe.
const learned = (root: string, slug: string, id = slug): Learned[] => (readPlan({ root, slug })?.concepts ?? [])
  .filter((k) => k.done && !k.skipped).map((k) => ({ goal: id, name: k.name, why: k.why, known: k.known }));

// Delete a goal: its folder goes to the Trash (trash), and what it taught stays in the
// graph unless the learner said otherwise. Read before the folder goes, written after.
export async function removeGoal(root: string, slug: string, keepConcepts: boolean, trash: (dir: string) => Promise<void>): Promise<void> {
  const dir = goalDir(root, slug);
  const goal = readJson(join(dir, 'goal.json')) as Goal;
  const id = `kept:${slug}:${Date.now()}`;
  const concepts = keepConcepts ? learned(root, slug, id) : [];
  await trash(dir);
  if (!concepts.length) return;
  const k = kept(root);
  writeJson(file(root), { goals: [...k.goals, { id, name: label(goal), color: goal.color, deleted: true }], concepts: [...k.concepts, ...concepts] });
}

// Take a deleted goal's kept concepts out of the graph (the learner changed their mind).
export function forget(root: string, id: string): void {
  const k = kept(root);
  writeJson(file(root), { goals: k.goals.filter((g) => g.id !== id), concepts: k.concepts.filter((c) => c.goal !== id) });
}

export function knowledge(root: string): Knowledge {
  const live = listGoals(root);
  const k = kept(root);
  const goals = [...live.map(({ slug, goal }) => ({ id: slug, name: label(goal), color: goal.color })), ...k.goals];
  const concepts = [...live.flatMap(({ slug }) => learned(root, slug)), ...k.concepts];
  const keys = concepts.map((c) => words(c.name));
  const links: Knowledge['links'] = [];
  concepts.forEach((c, b) => {
    const next = b > 0 && concepts[b - 1].goal === c.goal;
    if (next) links.push({ a: b - 1, b, kind: 'path' });
    for (let a = 0; a < (next ? b - 1 : b); a++) {
      const n = [...keys[a]].filter((w) => keys[b].has(w)).length;
      if (n >= 2 || (n && n * 2 >= Math.max(keys[a].size, keys[b].size))) links.push({ a, b, kind: 'shared' });
    }
  });
  return { goals, concepts, links };
}
