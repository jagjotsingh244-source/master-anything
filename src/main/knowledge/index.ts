// Second Brain (v0.6, docs/SECOND-BRAIN.md), on learnharness's knowledge-graph mechanism
// (github.com/amosblomqvist/learnharness, used with its authors' permission; owner, 2026-12-10).
// It holds the ideas the tutor taught, the reasoning between them (chains: premises that
// together give a conclusion), the learner's own notes on each idea, and the directions the
// learner is heading in. Being taught means learned: nothing grades understanding.
// Nothing runs after a lesson. update() (the learner's click) runs, for each lesson taught
// since the last one, Extract (core ideas, chains, each idea's blob and the learner's notes)
// and Match (which new ideas the brain already has: the only way goals join), the fixed
// merge, then Directions and Check once. The AI judges; this code only counts (DECISION-SB-P02).
// The probe, plan and teaching never read any of it (FR-26). prompts/graph.md has every call.
// All in <root>/graph.json.
import { existsSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { join } from 'node:path';
import { ask, type Cli } from '../cli/index.ts';
import { rank } from '../docs/index.ts';
import { readPlan } from '../plan/index.ts';
import { section } from '../probe/index.ts';
import { conceptChat } from '../teach/index.ts';
import { type Goal, goalDir, label, listGoals, openGoal, readJson, writeJson } from '../storage/index.ts';

// What one lesson (goal folder, plan index) left on an idea, in the learner's own words.
export interface Note { goal: string; concept: number; words?: string; atFirst?: string }
// from: the goals that taught it: folder names, or kept:<folder>:<time> once a goal is
// deleted and its ideas kept. An idea lives while any goal in from does.
export interface Idea { id: string; name: string; statement: string; aliases: string[]; from: string[]; blob?: string; notes?: Note[] }
export interface Chain { premises: string[]; conclusion: string; from: string[] }
// A direction's topic as Directions gave it (plan: the plan concept that teaches it);
// covered and ideas as Check judged them.
export interface Topic { name: string; blob: string; restsOn: string[]; plan?: { goal: string; concept: number }; covered?: boolean; ideas?: string[] }
// links: [a, b] means blob a rests on blob b.
export interface Direction { name: string; topics: Topic[]; links: [string, string][]; next: { topic: string; why: string }[] }
// covered: the concepts (plan indexes) already added, per goal. kept: deleted goals' names.
// news: directions the last update found. A graph.json from before v0.6 has no version.
export interface Store {
  version?: number; ideas: Idea[]; chains: Chain[]; covered: Record<string, number[]>;
  kept: Record<string, { name: string; color: string }>; directions?: Direction[]; news?: string[];
}
export interface Source { id: string; name: string; color: string; deleted?: boolean }
// What the window draws, counted here from what the AI judged.
export interface Strength { direction: string; known: number; needed: number }
export interface Blob { name: string; color: string; ideas: number; strength: Strength[] }
export interface Ghost { name: string; blob: string; direction: string; restsOn: string[] }
export interface Coming { goal: string; name: string }
export interface Next { topic: string; why: string; blob?: string; coming?: Coming }
export interface Way { name: string; blobs: string[]; links: { from: string; to: string; solid: boolean }[]; next: Next[] }
// pending: lessons taught but not in the brain yet. adding: what Update is doing now.
export interface Knowledge {
  sources: Source[]; ideas: Idea[]; chains: Chain[]; pending: number; adding?: string; news: string[];
  blobs: Blob[]; ghosts: Ghost[]; directions: Way[];
}
// What Extract replies: new ideas with local ids p1, p2…; chain ends are those or existing ids.
export interface Found {
  ideas: { id: string; name: string; statement: string; blob?: string; words?: string; atFirst?: string }[];
  chains: { premises: string[]; conclusion: string }[];
}
export interface Link { id: string; linkTo: string }
export interface Answer { answer: 'yes' | 'partly' | 'not yet'; ideas: string[]; why: string; coming?: Coming }
type Ctx = { root: string; cli: Cli; prompts: string };

const VERSION = 2;
const file = (root: string) => join(root, 'graph.json');
const write = (root: string, s: Store) => writeJson(file(root), s);
function read(root: string): Store {
  if (existsSync(file(root))) return readJson(file(root));
  const s: Store = { version: VERSION, ideas: [], chains: [], covered: {}, kept: {} };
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
// another phrasing, the goal in from and this lesson's note; any other idea is new. Chain ends
// resolve to this reply's ideas or to existing ids; a chain with nothing left to argue from is dropped.
export function merge(s: Store, source: string, found: Found, links: Link[], concept?: number): void {
  const byId = new Map(s.ideas.map((n) => [n.id, n]));
  const linkOf = new Map(links.map((l) => [l.id, l.linkTo]));
  const local = new Map<string, string>();
  const note = (n: Idea, p: Found['ideas'][0]) => {
    if (concept === undefined || n.notes?.some((x) => x.goal === source && x.concept === concept)) return;
    (n.notes ??= []).push({ goal: source, concept, ...(p.words ? { words: p.words } : {}), ...(p.atFirst ? { atFirst: p.atFirst } : {}) });
  };
  for (const p of found.ideas) {
    if (local.has(p.id)) continue;
    let n = byId.get(linkOf.get(p.id) ?? '');
    if (n) {
      for (const a of [p.name, p.statement]) if (a !== n.name && a !== n.statement && !n.aliases.includes(a)) n.aliases.push(a);
      if (!n.from.includes(source)) n.from.push(source);
      if (!n.blob && p.blob) n.blob = p.blob;
    } else {
      n = { id: newId(s), name: p.name, statement: p.statement, aliases: [], from: [source], ...(p.blob ? { blob: p.blob } : {}) };
      s.ideas.push(n);
      byId.set(n.id, n);
    }
    note(n, p);
    local.set(p.id, n.id);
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

// Take a goal out of the brain: what only it taught goes, and so do its notes and chains left
// without a goal or with an idea gone. Ideas other goals also taught stay.
function drop(s: Store, source: string): void {
  for (const x of [...s.ideas, ...s.chains]) x.from = x.from.filter((f) => f !== source);
  for (const n of s.ideas) if (n.notes) n.notes = n.notes.filter((x) => x.goal !== source);
  s.ideas = s.ideas.filter((n) => n.from.length);
  const live = new Set(s.ideas.map((n) => n.id));
  s.chains = s.chains.filter((c) => c.from.length && live.has(c.conclusion) && c.premises.every((p) => live.has(p)));
}

// The first update after upgrading redoes every lesson already in the brain, so each idea
// gets its blob and notes (DECISION-SB-P10). Ideas kept from deleted goals stay: their
// lessons are gone, so Check gives them a blob and they have no notes.
function redo(old: Store): Store {
  const s = structuredClone(old);
  for (const id of new Set([...Object.keys(s.covered), ...s.ideas.flatMap((n) => n.from)])) if (!id.startsWith('kept:')) drop(s, id);
  s.covered = {};
  delete s.directions;
  s.version = VERSION;
  return s;
}

// Concepts taught to the end (ticked, not skipped, with tutor messages) not in the brain yet.
// A known concept was never taught, so it adds nothing.
function pending(root: string, s: Store) {
  return listGoals(root).flatMap(({ slug }) => {
    const chat = openGoal(root, slug).chat;
    return (readPlan({ root, slug })?.concepts ?? []).flatMap((k, i) => k.done && !k.skipped && !s.covered[slug]?.includes(i) &&
      conceptChat(chat, i).some((m) => m.role === 'tutor') ? [{ slug, i, name: k.name }] : []);
  });
}
const pendingNow = (root: string, s: Store) => pending(root, s.version === VERSION ? s : redo(s));

// Concepts the opening questions showed the learner already knew: they count as known
// (DECISION-SB-KNOWN), so Check and Ask never send the learner to learn them.
const knownConcepts = (root: string) => listGoals(root).flatMap(({ slug }) => (readPlan({ root, slug })?.concepts ?? []).filter((k) => k.known).map((k) => k.name));

// Update, the learner's click (FR-25): the lessons since the last update one at a time, then
// Directions and Check once. A lesson whose call fails stays pending for the next Update.
let line: Promise<void> = Promise.resolve();
let running = false;
let adding: string | undefined;
export function update(c: Ctx, changed: () => void): void {
  if (running) return;
  running = true;
  line = (async () => {
    try {
      let s = read(c.root);
      if (s.version !== VERSION) { s = redo(s); write(c.root, s); }
      const jobs = pending(c.root, s);
      for (const [n, p] of jobs.entries()) {
        adding = `Adding “${p.name}”… ${n + 1} of ${jobs.length}`;
        changed();
        try { await add(c, p.slug, p.i); } catch (e) { console.error(`Second Brain: ${p.slug} concept ${p.i + 1}:`, e); }
      }
      if (jobs.length || !read(c.root).directions) {
        adding = 'Checking your directions…';
        changed();
        try { await think(c); } catch (e) { console.error('Second Brain: directions:', e); }
      }
    } finally {
      adding = undefined;
      running = false;
      changed();
    }
  })();
}
export const idle = () => line; // for tests

// A ```explore block is a whole web page: the brain needs only that one was there.
const prose = (text: string) => text.replace(/```explore[\s\S]*?(```|$)/g, '[an interactive explorable]');
const chainText = (c: { premises: string[]; conclusion: string }) => `${c.premises.join(' + ')} > ${c.conclusion}`;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function json(reply: string): any {
  try { return JSON.parse(reply.slice(reply.indexOf('{'), reply.lastIndexOf('}') + 1)); } catch { return undefined; }
}
const text = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const list = (v: unknown) => (Array.isArray(v) ? v : []);
const ideasText = (s: Store) => 'Ideas:\n' + (s.ideas.map((n) => `- ${n.id}: ${n.name} [${n.blob ?? 'no blob yet'}]: ${n.statement}`).join('\n') || '(none yet)');

export function parseFound(reply: string): Found {
  const j = json(reply);
  if (!Array.isArray(j?.ideas)) throw new Error("The graph reply wasn't the JSON asked for.");
  const ideas = j.ideas.map((p: Record<string, unknown>) => {
    const blob = text(p?.blob, 80), words = text(p?.inYourWords, 600), atFirst = text(p?.atFirst, 600);
    return { id: text(p?.id, 40), name: text(p?.name, 120), statement: text(p?.statement, 1000),
      ...(blob ? { blob } : {}), ...(words ? { words } : {}), ...(atFirst ? { atFirst } : {}) };
  }).filter((p: Found['ideas'][0]) => p.id && p.name && p.statement);
  const chains = list(j.chains).filter((c: Record<string, unknown>) =>
    Array.isArray(c?.premises) && c.premises.every((p) => typeof p === 'string') && typeof c?.conclusion === 'string');
  return { ideas, chains: chains.map((c: Found['chains'][0]) => ({ premises: c.premises, conclusion: c.conclusion })) };
}

// Directions' reply; a plan reference counts only for one of the learner's chats (1-based concept).
export function parseDirections(reply: string, chats: string[]): Direction[] {
  const j = json(reply);
  if (!Array.isArray(j?.directions)) throw new Error("The Directions reply wasn't the JSON asked for.");
  return j.directions.flatMap((d: Record<string, unknown>) => {
    const name = text(d?.name, 80);
    if (!name) return [];
    const topics = list(d.topics).flatMap((t) => {
      const name = text(t?.name, 120), blob = text(t?.blob, 80), n = Number(t?.plan?.concept);
      if (!name || !blob) return [];
      const plan = chats.includes(t?.plan?.chat) && Number.isInteger(n) && n >= 1 ? { goal: t.plan.chat as string, concept: n - 1 } : undefined;
      return [{ name, blob, restsOn: list(t.restsOn).map((x) => text(x, 120)).filter(Boolean), ...(plan ? { plan } : {}) }];
    }).slice(0, 40); // ponytail: about 20 asked for; a runaway list is cut, not rejected
    const links = list(d.links).filter((l) => Array.isArray(l) && l.length === 2)
      .map(([a, b]) => [text(a, 80), text(b, 80)] as [string, string]).filter(([a, b]) => a && b && a !== b);
    return [{ name, topics, links, next: [] }];
  });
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

async function add(c: Ctx, slug: string, i: number): Promise<void> {
  const { goal, chat } = openGoal(c.root, slug);
  const prompts = join(c.prompts, 'graph.md');
  let s = read(c.root);
  const mine = s.ideas.filter((n) => n.from.includes(slug));
  const ids = new Set(mine.map((n) => n.id));
  const so = s.chains.filter((x) => ids.has(x.conclusion) && x.premises.every((p) => ids.has(p)));
  const blobs = [...new Set(s.ideas.flatMap((n) => (n.blob ? [n.blob] : [])))];
  const context = `Goal: ${goal.title}\nConcept just taught: ${readPlan({ root: c.root, slug })!.concepts[i].name}\n\n` +
    `Blobs Second Brain already has: ${blobs.join(', ') || '(none yet)'}\n\n` +
    `The graph so far from this goal:\nIdeas:\n${mine.map((n) => `- ${n.id}: ${n.name} [${n.blob ?? 'no blob yet'}]: ${n.statement}`).join('\n') || '(none yet)'}\n` +
    `Chains:\n${so.map((x) => `- ${chainText(x)}`).join('\n') || '(none yet)'}\n\n` +
    `The lesson on this concept:\n\n${conceptChat(chat, i).map((m) => `${m.role === 'tutor' ? 'Tutor' : 'Learner'}: ${prose(m.text)}`).join('\n\n---\n\n')}`;
  const found = parseFound(await ask({ cli: c.cli, prompt: section(prompts, 'Extract'), context }));
  s = read(c.root);
  const near = candidates(s, slug, found);
  let links: Link[] = [];
  if (near.some((x) => x.length)) {
    const each = found.ideas.flatMap((p, j) => near[j].length ? [`## ${p.id}: ${p.name}\n${p.statement}\nCandidates:\n` +
      near[j].map((n) => `- ${n.id}: ${n.name}: ${n.statement}${n.aliases.length ? ` (also: ${n.aliases.join('; ')})` : ''}`).join('\n')] : []);
    const reply = json(await ask({ cli: c.cli, prompt: section(prompts, 'Match'), context: `New ideas, each with its candidates:\n\n${each.join('\n\n')}` }));
    links = list(reply?.links).filter((l: Link) =>
      found.ideas.some((p, j) => p.id === l?.id && near[j].some((n) => n.id === l?.linkTo)));
  }
  s = read(c.root); // the learner may have deleted goals while the calls ran
  if (!listGoals(c.root).some((g) => g.slug === slug)) return;
  merge(s, slug, found, links, i);
  (s.covered[slug] ??= []).push(i);
  write(c.root, s);
}

// What the learner already knew and what is still waiting, for Check and Ask.
function aside(root: string, s: Store): string {
  const names = new Map(listGoals(root).map(({ slug, goal }) => [slug, label(goal)]));
  const waiting = pendingNow(root, s).map((p) => `- ${names.get(p.slug)}: ${p.name}`);
  return `Concepts the learner already knew:\n${knownConcepts(root).map((k) => `- ${k}`).join('\n') || '(none)'}\n\n` +
    `Lessons taught but not added to the brain yet:\n${waiting.join('\n') || '(none)'}`;
}

// Directions, then Check: where the learner is heading, and what they know of it.
async function think(c: Ctx): Promise<void> {
  const prompts = join(c.prompts, 'graph.md');
  const s = read(c.root);
  if (!s.ideas.length) return;
  const goals = listGoals(c.root).map(({ slug, goal }) => ({ slug, goal, plan: readPlan({ root: c.root, slug }) }));
  const chats = goals.map(({ slug, goal, plan }) => `Chat ${slug}: ${goal.title}\n` + (plan?.concepts ?? []).map((k, i) =>
    `  ${i + 1}. ${k.name} (${k.known ? 'already known' : k.skipped ? 'skipped' : k.done ? 'taught' : 'not taught yet'})`).join('\n')).join('\n\n');
  const saved = (s.directions ?? []).map(({ name, topics, links }) => ({ name, links,
    topics: topics.map(({ name, blob, restsOn, plan }) => ({ name, blob, restsOn, plan: plan ? { chat: plan.goal, concept: plan.concept + 1 } : null })) }));
  const dirs = parseDirections(await ask({ cli: c.cli, prompt: section(prompts, 'Directions'),
    context: `${ideasText(s)}\n\nThe learner's chats:\n${chats || '(none)'}\n\nDirections saved last time:\n${JSON.stringify(saved)}` }), goals.map((g) => g.slug));
  const reply = json(await ask({ cli: c.cli, prompt: section(prompts, 'Check'),
    context: `Directions:\n${JSON.stringify(dirs.map((d) => ({ name: d.name, topics: d.topics.map((t) => ({ name: t.name, blob: t.blob })) })))}\n\n` +
      `${ideasText(s)}\n\n${aside(c.root, s)}\n\nIdeas with no blob yet: ${s.ideas.filter((n) => !n.blob).map((n) => n.id).join(', ') || '(none)'}` }));
  if (!Array.isArray(reply?.topics)) throw new Error("The Check reply wasn't the JSON asked for.");
  const now = read(c.root); // goals may have been deleted while the calls ran
  const ids = new Set(now.ideas.map((n) => n.id));
  const topic = (d: unknown, t: unknown) => dirs.find((x) => x.name === d)?.topics.find((x) => x.name === t);
  for (const t of reply.topics) {
    const to = topic(t?.direction, t?.topic);
    if (!to) continue;
    to.ideas = list(t.ideas).filter((id) => ids.has(id));
    to.covered = t.known === true || to.ideas.length > 0;
  }
  for (const n of list(reply.next)) {
    const d = dirs.find((x) => x.name === n?.direction);
    if (d && topic(d.name, n.topic) && d.next.length < 3) d.next.push({ topic: n.topic, why: text(n.why, 300) });
  }
  for (const b of list(reply.blobs)) {
    const n = now.ideas.find((x) => x.id === b?.id), blob = text(b?.blob, 80);
    if (n && !n.blob && blob) n.blob = blob;
  }
  now.news = dirs.map((d) => d.name).filter((name) => !(now.directions ?? []).some((o) => o.name === name));
  now.directions = dirs;
  write(c.root, now);
}

// Delete a goal: its folder goes to the Trash (trash), and what it taught stays in the brain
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
    for (const n of s.ideas) for (const x of n.notes ?? []) if (x.goal === slug) x.goal = id;
    s.kept[id] = { name: label(goal), color: goal.color };
  } else drop(s, slug);
  write(root, s);
}

// Take a deleted goal's kept ideas out of the brain (the learner changed their mind).
export function forget(root: string, id: string): void {
  const s = read(root);
  drop(s, id);
  delete s.kept[id];
  write(root, s);
}

const hues = ['#A4502E', '#5E7D6A', '#6A6A8E', '#8A6A3E', '#7A5C7A']; // the goal dot hues (docs/DESIGN.md), brightened by the window

// The counting (FR-22): a topic is known when an idea still in the brain covers it, or when
// Check found it among the concepts the learner already knew. Deleting a goal recounts here,
// with no update. A direction with no ideas left in its blobs disappears.
export function brain(root: string, s: Store): Pick<Knowledge, 'blobs' | 'ghosts' | 'directions'> {
  const live = new Set(s.ideas.map((n) => n.id));
  const blobOf = new Map(s.ideas.map((n) => [n.id, n.blob]));
  const known = (t: Topic) => (t.ideas ?? []).some((id) => live.has(id)) || (!!t.covered && !t.ideas?.length);
  const blobsOf = (d: Direction) => [...new Set([...d.topics.map((t) => t.blob), ...d.links.flat()])];
  const ways = (s.directions ?? []).filter((d) => s.ideas.some((n) => n.blob && blobsOf(d).includes(n.blob)));
  const names = [...new Set([...s.ideas.flatMap((n) => (n.blob ? [n.blob] : [])), ...ways.flatMap(blobsOf)])];
  const blobs = names.map((name, i) => ({ name, color: hues[i % hues.length], ideas: s.ideas.filter((n) => n.blob === name).length,
    strength: ways.flatMap((d) => {
      const needed = d.topics.filter((t) => t.blob === name);
      return needed.length ? [{ direction: d.name, known: needed.filter(known).length, needed: needed.length }] : [];
    }) }));
  const ghosts: Ghost[] = [];
  for (const d of ways) for (const t of d.topics) if (!known(t) && !ghosts.some((g) => g.blob === t.blob && g.name === t.name))
    ghosts.push({ name: t.name, blob: t.blob, direction: d.name, restsOn: t.restsOn });
  const already = new Set(knownConcepts(root).map((k) => k.toLowerCase()));
  const goals = new Map(listGoals(root).map(({ slug, goal }) => [slug, { name: label(goal), plan: readPlan({ root, slug }) }]));
  const coming = (t?: Topic): Coming | undefined => {
    const g = t?.plan && goals.get(t.plan.goal);
    const k = g && g.plan?.concepts[t!.plan!.concept];
    return g && k && !k.done ? { goal: t!.plan!.goal, name: g.name } : undefined;
  };
  // A link is solid once a chain joins ideas in its two blobs.
  const joined = (a: string, b: string) => s.chains.some((c) => {
    const to = blobOf.get(c.conclusion);
    return c.premises.some((p) => { const from = blobOf.get(p); return (from === a && to === b) || (from === b && to === a); });
  });
  const directions = ways.map((d) => ({ name: d.name, blobs: blobsOf(d),
    links: d.links.map(([from, to]) => ({ from, to, solid: joined(from, to) })),
    next: d.next.flatMap((n) => {
      const t = d.topics.find((x) => x.name === n.topic);
      return !t || known(t) || already.has(n.topic.toLowerCase()) ? [] : [{ ...n, blob: t.blob, ...(coming(t) ? { coming: coming(t) } : {}) }];
    }) }));
  return { blobs, ghosts, directions };
}

export function knowledge(root: string): Knowledge {
  const s = read(root);
  const sources = [...listGoals(root).map(({ slug, goal }) => ({ id: slug, name: label(goal), color: goal.color })),
    ...Object.entries(s.kept).map(([id, k]) => ({ id, ...k, deleted: true }))];
  return { sources, ideas: s.ideas, chains: s.chains, pending: pendingNow(root, s).length, adding, news: s.news ?? [], ...brain(root, s) };
}

// Notes as Markdown, made from graph.json when asked (DECISION-SB-P05): one note with front
// matter for View .md and Download .md, or every note in one file for Download all.
export function markdown(root: string, id?: string): string {
  const s = read(root);
  const names = new Map<string, string>(listGoals(root).map(({ slug, goal }) => [slug, label(goal)]));
  for (const [k, v] of Object.entries(s.kept)) names.set(k, v.name);
  const name = (id: string) => s.ideas.find((n) => n.id === id)?.name ?? id;
  const one = (n: Idea, h: string) => {
    const notes = n.notes ?? [];
    const where = notes.length ? notes.map((x) => `${names.get(x.goal) ?? 'a deleted goal'}, concept ${x.concept + 1}`)
      : n.from.map((g) => names.get(g) ?? 'a deleted goal');
    const tag = (x: Note) => (notes.length > 1 ? `(${names.get(x.goal) ?? 'a deleted goal'}, concept ${x.concept + 1}) ` : '');
    const part = (title: string, lines: string[]) => (lines.length ? `\n\n${h}# ${title}\n${lines.join('\n')}` : '');
    const head = h === '#' ? `---\nidea: ${JSON.stringify(n.name)}\nblob: ${JSON.stringify(n.blob ?? '')}\nlearned in: ${JSON.stringify(where.join('; '))}\n---\n# ${n.name}`
      : `${h} ${n.name}\n\n*${[n.blob, `learned in ${where.join('; ')}`].filter(Boolean).join(' · ')}*`;
    return head + `\n\n${n.statement}` +
      part('In your words', notes.filter((x) => x.words).map((x) => tag(x) + x.words)) +
      part('At first you thought', notes.filter((x) => x.atFirst).map((x) => tag(x) + x.atFirst)) +
      part('Follows from', s.chains.filter((c) => c.conclusion === n.id).map((c) => '- ' + c.premises.map((p) => `[[${name(p)}]]`).join(' and '))) +
      part('Leads to', [...new Set(s.chains.filter((c) => c.premises.includes(n.id)).map((c) => c.conclusion))].map((x) => `- [[${name(x)}]]`));
  };
  if (id !== undefined) { const n = s.ideas.find((x) => x.id === id); return n ? one(n, '#') + '\n' : ''; }
  return `# My Second Brain\n\n${s.ideas.length} ideas, exported from Master Anything.\n\n` + s.ideas.map((n) => one(n, '##')).join('\n\n') + '\n';
}

// "Do I know…?" (FR-24): one Ask call, only when the learner presses Enter.
export async function lookup(c: Ctx, question: string): Promise<Answer> {
  const s = read(c.root);
  const dirs = (s.directions ?? []).map((d) => ({ name: d.name,
    topics: d.topics.map((t) => ({ name: t.name, blob: t.blob, restsOn: t.restsOn, plan: t.plan ? { chat: t.plan.goal, concept: t.plan.concept + 1 } : null })) }));
  const j = json(await ask({ cli: c.cli, prompt: section(join(c.prompts, 'graph.md'), 'Ask'),
    context: `The learner's question: ${question.slice(0, 500)}\n\n${ideasText(s)}\n\nDirections:\n${JSON.stringify(dirs)}\n\n${aside(c.root, s)}` }));
  if (!['yes', 'partly', 'not yet'].includes(j?.answer)) throw new Error("The answer didn't come back as asked. Try again.");
  const ids = new Set(s.ideas.map((n) => n.id));
  const g = listGoals(c.root).find((x) => x.slug === j.plan?.chat);
  const k = g && readPlan({ root: c.root, slug: g.slug })?.concepts[Number(j.plan.concept) - 1];
  return { answer: j.answer, ideas: list(j.ideas).filter((id) => ids.has(id)), why: text(j.why, 400),
    ...(g && k && !k.done ? { coming: { goal: g.slug, name: label(g.goal) } } : {}) };
}
