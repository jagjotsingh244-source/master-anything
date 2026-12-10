// The knowledge graph, on learnharness's mechanism (github.com/amosblomqvist/learnharness,
// used with its authors' permission; owner, 2026-12-10). The graph holds the ideas the tutor
// taught and the reasoning between them, not how well the learner knows them. After a concept
// is taught, Extract lists its core ideas and chains (premises that together give a
// conclusion); Match, only when other goals hold similar ideas, says which new ideas the
// graph already has, which is the only way goals join; then a fixed merge adds them and drops
// chains a shorter one already gives. prompts/graph.md has both calls. All in <root>/graph.json.
import { existsSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { join } from 'node:path';
import { ask, type Cli } from '../cli/index.ts';
import { rank } from '../docs/index.ts';
import { readPlan } from '../plan/index.ts';
import { section } from '../probe/index.ts';
import { conceptChat } from '../teach/index.ts';
import { type Goal, goalDir, label, listGoals, openGoal, readJson, writeJson } from '../storage/index.ts';

// from: the goals that taught it: folder names, or kept:<folder>:<time> once a goal is
// deleted and its ideas kept. An idea lives while any goal in from does.
export interface Idea { id: string; name: string; statement: string; aliases: string[]; from: string[] }
export interface Chain { premises: string[]; conclusion: string; from: string[] }
// covered: the concepts (plan indexes) already added, per goal. kept: deleted goals' names.
export interface Store { ideas: Idea[]; chains: Chain[]; covered: Record<string, number[]>; kept: Record<string, { name: string; color: string }> }
export interface Source { id: string; name: string; color: string; deleted?: boolean }
// pending: concepts taught but not in the graph yet (a failed call, or taught before v0.4).
export interface Knowledge { sources: Source[]; ideas: Idea[]; chains: Chain[]; pending: number; adding?: string }
// What Extract replies: new ideas with local ids p1, p2…; chain ends are those or existing ids.
export interface Found { ideas: { id: string; name: string; statement: string }[]; chains: { premises: string[]; conclusion: string }[] }
export interface Link { id: string; linkTo: string }

const file = (root: string) => join(root, 'graph.json');
const write = (root: string, s: Store) => writeJson(file(root), s);
function read(root: string): Store {
  if (existsSync(file(root))) return readJson(file(root));
  const s: Store = { ideas: [], chains: [], covered: {}, kept: {} };
  // v0.3 kept a deleted goal's plan concepts in knowledge.json: each becomes an idea, its plan line the statement.
  const old = join(root, 'knowledge.json');
  if (!existsSync(old)) return s;
  const k = readJson(old) as { goals: Source[]; concepts: { goal: string; name: string; why: string }[] };
  for (const g of k.goals) s.kept[g.id] = { name: g.name, color: g.color };
  for (const c of k.concepts) s.ideas.push({ id: newId(s), name: c.name, statement: c.why, aliases: [], from: [c.goal] });
  return s;
}
function newId(s: Store): string {
  for (;;) { const id = 'n_' + randomBytes(3).toString('hex'); if (!s.ideas.some((n) => n.id === id)) return id; }
}
const key = (c: { premises: string[]; conclusion: string }) => [...c.premises].sort().join('+') + '>' + c.conclusion;

// Learnharness's simplification: per conclusion, fewest premises first, a chain goes when a
// kept one's premises are a subset of its own, or when every premise of its own is a kept
// chain's premise or lies behind one ([A,B]>X and [X,C]>Y make [A,B,C]>Y redundant).
// Its goals pass to the chain that made it redundant, so deleting that goal keeps the link.
export function simplify(chains: Chain[]): Chain[] {
  const memo = new Map<string, Set<string>>();
  const behind = (id: string, seen = new Set<string>()): Set<string> => {
    if (memo.has(id)) return memo.get(id)!;
    const out = new Set<string>();
    if (seen.has(id)) return out;
    seen.add(id);
    for (const c of chains) if (c.conclusion === id) for (const p of c.premises) { out.add(p); for (const a of behind(p, seen)) out.add(a); }
    seen.delete(id);
    memo.set(id, out);
    return out;
  };
  const dropped = new Set<Chain>();
  for (const end of new Set(chains.map((c) => c.conclusion))) {
    const kept: Chain[] = [];
    for (const c of chains.filter((x) => x.conclusion === end).sort((a, b) => a.premises.length - b.premises.length)) {
      const by = kept.find((k) => k.premises.every((p) => c.premises.includes(p)) ||
        c.premises.every((p) => k.premises.includes(p) || k.premises.some((q) => behind(q).has(p))));
      if (!by) { kept.push(c); continue; }
      dropped.add(c);
      for (const f of c.from) if (!by.from.includes(f)) by.from.push(f);
    }
  }
  return chains.filter((c) => !dropped.has(c));
}

// The fixed merge (learnharness's mergeFindings): a matched idea gains the new wording as
// another phrasing and the goal in from; any other idea is new. Chain ends resolve to this
// reply's ideas or to existing ids; a chain with nothing left to argue from is dropped.
export function merge(s: Store, source: string, found: Found, links: Link[]): void {
  const byId = new Map(s.ideas.map((n) => [n.id, n]));
  const linkOf = new Map(links.map((l) => [l.id, l.linkTo]));
  const local = new Map<string, string>();
  for (const p of found.ideas) {
    if (local.has(p.id)) continue;
    const hit = byId.get(linkOf.get(p.id) ?? '');
    if (hit) {
      for (const a of [p.name, p.statement]) if (a !== hit.name && a !== hit.statement && !hit.aliases.includes(a)) hit.aliases.push(a);
      if (!hit.from.includes(source)) hit.from.push(source);
      local.set(p.id, hit.id);
    } else {
      const n: Idea = { id: newId(s), name: p.name, statement: p.statement, aliases: [], from: [source] };
      s.ideas.push(n);
      byId.set(n.id, n);
      local.set(p.id, n.id);
    }
  }
  const resolve = (e: string) => local.get(e) ?? (byId.has(e) ? e : undefined);
  for (const c of found.chains) {
    const conclusion = resolve(c.conclusion);
    if (!conclusion) continue;
    const premises = [...new Set(c.premises.map(resolve))].filter((p): p is string => !!p && p !== conclusion);
    if (!premises.length) continue;
    const old = s.chains.find((x) => key(x) === key({ premises, conclusion }));
    if (!old) s.chains.push({ premises, conclusion, from: [source] });
    else if (!old.from.includes(source)) old.from.push(source);
  }
  s.chains = simplify(s.chains);
}

// Take a goal out of the graph: what only it taught goes, and so do chains left without a
// goal or with an idea gone. Ideas other goals also taught stay.
function drop(s: Store, source: string): void {
  for (const x of [...s.ideas, ...s.chains]) x.from = x.from.filter((f) => f !== source);
  s.ideas = s.ideas.filter((n) => n.from.length);
  const live = new Set(s.ideas.map((n) => n.id));
  s.chains = s.chains.filter((c) => c.from.length && live.has(c.conclusion) && c.premises.every((p) => live.has(p)));
}

// Concepts taught to the end (ticked, not skipped, with tutor messages) not in the graph yet.
// A known concept was never taught, so it adds nothing.
function pending(root: string, s: Store, only?: string) {
  return listGoals(root).filter(({ slug }) => !only || slug === only).flatMap(({ slug }) => {
    const chat = openGoal(root, slug).chat;
    return (readPlan({ root, slug })?.concepts ?? []).flatMap((k, i) => k.done && !k.skipped && !s.covered[slug]?.includes(i) &&
      conceptChat(chat, i).some((m) => m.role === 'tutor') ? [{ slug, i, name: k.name }] : []);
  });
}

// One graph job at a time, in order, beside the teaching. A failed job leaves its concept
// pending: the goal's next teach call, or the Add button, tries again.
let line = Promise.resolve();
const queued = new Set<string>();
let adding: string | undefined;
export function build(c: { root: string; cli: Cli; prompts: string }, only: string | undefined, changed: () => void): void {
  for (const p of pending(c.root, read(c.root), only)) {
    const k = `${p.slug}:${p.i}`;
    if (queued.has(k)) continue;
    queued.add(k);
    line = line.then(async () => {
      adding = p.name;
      changed();
      try { await add(c, p.slug, p.i); } catch (e) { console.error(`graph: ${p.slug} concept ${p.i + 1}:`, e); }
      queued.delete(k);
      adding = undefined;
      changed();
    });
  }
}
export const idle = () => line; // for tests

// A ```explore block is a whole web page: the graph needs only that one was there.
const prose = (text: string) => text.replace(/```explore[\s\S]*?(```|$)/g, '[an interactive explorable]');
const chainText = (c: { premises: string[]; conclusion: string }) => `${c.premises.join(' + ')} > ${c.conclusion}`;
function json(reply: string) {
  try { return JSON.parse(reply.slice(reply.indexOf('{'), reply.lastIndexOf('}') + 1)); } catch { return undefined; }
}
const text = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

export function parseFound(reply: string): Found {
  const j = json(reply);
  if (!Array.isArray(j?.ideas)) throw new Error("The graph reply wasn't the JSON asked for.");
  const ideas = j.ideas.map((p: Record<string, unknown>) => ({ id: text(p?.id, 40), name: text(p?.name, 120), statement: text(p?.statement, 1000) }))
    .filter((p: Found['ideas'][0]) => p.id && p.name && p.statement);
  const chains = (Array.isArray(j.chains) ? j.chains : []).filter((c: Record<string, unknown>) =>
    Array.isArray(c?.premises) && c.premises.every((p) => typeof p === 'string') && typeof c?.conclusion === 'string');
  return { ideas, chains: chains.map((c: Found['chains'][0]) => ({ premises: c.premises, conclusion: c.conclusion })) };
}

// The five ideas from other goals that share the most words with each new idea (BM25).
export function candidates(s: Store, source: string, found: Found): Idea[][] {
  const others = s.ideas.filter((n) => !n.from.includes(source));
  const ps = others.map((n) => ({ file: '', where: n.name, text: [n.statement, ...n.aliases].join(' ') }));
  return found.ideas.map((p) => {
    const score = rank(ps, `${p.name} ${p.statement}`);
    return others.map((n, i) => ({ n, s: score[i] })).filter((x) => x.s > 0).sort((a, b) => b.s - a.s).slice(0, 5).map((x) => x.n);
  });
}

async function add(c: { root: string; cli: Cli; prompts: string }, slug: string, i: number): Promise<void> {
  const { goal, chat } = openGoal(c.root, slug);
  const prompts = join(c.prompts, 'graph.md');
  let s = read(c.root);
  const mine = s.ideas.filter((n) => n.from.includes(slug));
  const ids = new Set(mine.map((n) => n.id));
  const so = s.chains.filter((x) => ids.has(x.conclusion) && x.premises.every((p) => ids.has(p)));
  const context = `Goal: ${goal.title}\nConcept just taught: ${readPlan({ root: c.root, slug })!.concepts[i].name}\n\n` +
    `The graph so far from this goal:\nIdeas:\n${mine.map((n) => `- ${n.id}: ${n.name}: ${n.statement}`).join('\n') || '(none yet)'}\n` +
    `Chains:\n${so.map((x) => `- ${chainText(x)}`).join('\n') || '(none yet)'}\n\n` +
    `The tutor's teaching of this concept:\n\n${conceptChat(chat, i).filter((m) => m.role === 'tutor').map((m) => prose(m.text)).join('\n\n---\n\n')}`;
  const found = parseFound(await ask({ cli: c.cli, prompt: section(prompts, 'Extract'), context }));
  s = read(c.root);
  const near = candidates(s, slug, found);
  let links: Link[] = [];
  if (near.some((x) => x.length)) {
    const each = found.ideas.flatMap((p, j) => near[j].length ? [`## ${p.id}: ${p.name}\n${p.statement}\nCandidates:\n` +
      near[j].map((n) => `- ${n.id}: ${n.name}: ${n.statement}${n.aliases.length ? ` (also: ${n.aliases.join('; ')})` : ''}`).join('\n')] : []);
    const reply = json(await ask({ cli: c.cli, prompt: section(prompts, 'Match'), context: `New ideas, each with its candidates:\n\n${each.join('\n\n')}` }));
    links = (Array.isArray(reply?.links) ? reply.links : []).filter((l: Link) =>
      found.ideas.some((p, j) => p.id === l?.id && near[j].some((n) => n.id === l?.linkTo)));
  }
  s = read(c.root); // the learner may have deleted goals while the calls ran
  if (!listGoals(c.root).some((g) => g.slug === slug)) return;
  merge(s, slug, found, links);
  (s.covered[slug] ??= []).push(i);
  write(c.root, s);
}

// Delete a goal: its folder goes to the Trash (trash), and what it taught stays in the graph
// unless the learner said otherwise. Read before the folder goes, written after.
export async function removeGoal(root: string, slug: string, keepIdeas: boolean, trash: (dir: string) => Promise<void>): Promise<void> {
  const dir = goalDir(root, slug);
  const goal = readJson(join(dir, 'goal.json')) as Goal;
  await trash(dir);
  const s = read(root);
  delete s.covered[slug];
  if (keepIdeas && s.ideas.some((n) => n.from.includes(slug))) {
    const id = `kept:${slug}:${Date.now()}`;
    for (const x of [...s.ideas, ...s.chains]) x.from = x.from.map((f) => (f === slug ? id : f));
    s.kept[id] = { name: label(goal), color: goal.color };
  } else drop(s, slug);
  write(root, s);
}

// Take a deleted goal's kept ideas out of the graph (the learner changed their mind).
export function forget(root: string, id: string): void {
  const s = read(root);
  drop(s, id);
  delete s.kept[id];
  write(root, s);
}

export function knowledge(root: string): Knowledge {
  const s = read(root);
  const sources = [...listGoals(root).map(({ slug, goal }) => ({ id: slug, name: label(goal), color: goal.color })),
    ...Object.entries(s.kept).map(([id, k]) => ({ id, ...k, deleted: true }))];
  const waiting = pending(root, s).filter((p) => !queued.has(`${p.slug}:${p.i}`)).length;
  return { sources, ideas: s.ideas, chains: s.chains, pending: waiting, adding };
}
