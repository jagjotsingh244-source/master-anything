// Second Brain (v0.7, docs/SECOND-BRAIN.md), on learnharness's knowledge-graph mechanism
// (github.com/amosblomqvist/learnharness, used with its authors' permission; owner, 2026-12-10).
// It holds the ideas the tutor taught, grouped by the goal that taught them, the reasoning
// between them (chains: premises that together give a conclusion), the learner's own notes on
// each idea, and what each goal still needs: what it rests on that the learner hasn't learned,
// by subject, down to what they know. Nothing runs after a lesson. update() (the learner's
// click) runs, for each lesson taught since the last one, Extract (core ideas, chains, each
// idea's subject and the learner's notes) and Match (which new ideas the brain already has:
// how goals join), the fixed merge, then Needs once. Test me sends the learner's answers to
// Test; a concept passed joins the goal. The AI judges; this code only counts (DECISION-SB-P02).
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
// deleted and its ideas kept. An idea lives while any goal in from does. by: learned without a
// lesson, by passing Test me ('test', with the learner's answer in mine) or by I know this ('said').
export interface Idea { id: string; name: string; statement: string; aliases: string[]; from: string[]; blob?: string; notes?: Note[]; by?: 'test' | 'said'; mine?: string }
export interface Chain { premises: string[]; conclusion: string; from: string[] }
// What a goal still needs, as Needs gave it: restsOn names other needs of the same goal (basics
// first), for the goal's ideas that rest on it directly.
export interface Need { goal: string; name: string; subject: string; why: string; restsOn: string[]; for: string[] }
// covered: the concepts (plan indexes) already added, per goal. kept: deleted goals' names.
// needs: Needs' last reply (none until the first update of v0.7). skip: the topics the learner
// said Not for me to, by name. A graph.json from before v0.6 has no version.
export interface Store {
  version?: number; ideas: Idea[]; chains: Chain[]; covered: Record<string, number[]>;
  kept: Record<string, { name: string; color: string }>; needs?: Need[]; skip?: string[];
}
export interface Source { id: string; name: string; color: string; deleted?: boolean }
// pending: lessons taught but not in the brain yet. adding: what Update is doing now. needs:
// what each goal still needs, less what the learner has; ready: Needs has run.
export interface Knowledge {
  sources: Source[]; ideas: Idea[]; chains: Chain[]; pending: number; adding?: string; needs: Need[]; ready: boolean; skip: string[];
}
export interface Result { name: string; pass: boolean; why: string }
// What Extract replies: new ideas with local ids p1, p2…; chain ends are those or existing ids.
export interface Found {
  ideas: { id: string; name: string; statement: string; blob?: string; words?: string; atFirst?: string }[];
  chains: { premises: string[]; conclusion: string }[];
}
export interface Link { id: string; linkTo: string }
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
  delete s.needs;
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
// (DECISION-SB-KNOWN), so Needs never sends the learner to learn them.
const knownConcepts = (root: string) => listGoals(root).flatMap(({ slug }) => (readPlan({ root, slug })?.concepts ?? []).filter((k) => k.known).map((k) => k.name));

// Update, the learner's click (FR-25): the lessons since the last update one at a time, then
// Needs once. A lesson whose call fails stays pending for the next Update.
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
      if (jobs.length || !read(c.root).needs) {
        adding = 'Working out what your goals need…';
        changed();
        try { await think(c); } catch (e) { console.error('Second Brain: needs:', e); }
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

// Needs' reply: each need of a goal the learner has, its links kept to what this reply and the brain hold.
export function parseNeeds(reply: string, goals: string[], ideas: Set<string>): Need[] {
  const j = json(reply);
  if (!Array.isArray(j?.goals)) throw new Error("The Needs reply wasn't the JSON asked for.");
  return j.goals.flatMap((g: Record<string, unknown>) => goals.includes(g?.chat as string) ? list(g.needs).flatMap((n) => {
    const name = text(n?.name, 120), subject = text(n?.subject, 80);
    return name && subject ? [{ goal: g.chat as string, name, subject, why: text(n?.why, 300),
      restsOn: list(n.restsOn).map((x) => text(x, 120)).filter(Boolean), for: list(n.for).filter((id) => ideas.has(id)) }] : [];
  }).slice(0, 60) : []); // ponytail: no fixed number is asked for; a runaway list is cut, not rejected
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
  // Every subject it uses: of ideas and of needs, so one subject keeps one name.
  const blobs = subjects(s);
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

const subjects = (s: Store) => [...new Set([...s.ideas.flatMap((n) => (n.blob ? [n.blob] : [])), ...(s.needs ?? []).map((n) => n.subject)])];
const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
const skipped = (s: Store, name: string) => (s.skip ?? []).some((x) => same(x, name));

// Not for me on a need (no model call): it leaves what every goal needs. back puts it back.
export function notForMe(root: string, name: string, back = false): void {
  const s = read(root);
  s.skip = [...(s.skip ?? []).filter((x) => !same(x, name)), ...(back ? [] : [name.slice(0, 120)])];
  write(root, s);
}

// A need becomes an idea of its goal without a lesson: passed in Test me, or I know this.
function learn(s: Store, n: Need, statement: string, by: 'test' | 'said', mine?: string): void {
  if (s.ideas.some((x) => same(x.name, n.name))) return;
  const id = newId(s);
  s.ideas.push({ id, name: n.name, statement, aliases: [], from: [n.goal], blob: n.subject, by, ...(mine ? { mine } : {}) });
  for (const to of n.for) s.chains.push({ premises: [id], conclusion: to, from: [n.goal] });
}
export function know(root: string, goal: string, name: string): void {
  const s = read(root), n = s.needs?.find((x) => x.goal === goal && same(x.name, name));
  if (!n) return;
  learn(s, n, n.why ? `${n.name}: ${n.why}.` : n.name, 'said');
  write(root, s);
}

// What the learner already knew, what is still waiting and what they said Not for me to, for Needs.
function aside(root: string, s: Store): string {
  const names = new Map(listGoals(root).map(({ slug, goal }) => [slug, label(goal)]));
  const waiting = pendingNow(root, s).map((p) => `- ${names.get(p.slug)}: ${p.name}`);
  return `Concepts the learner already knew:\n${knownConcepts(root).map((k) => `- ${k}`).join('\n') || '(none)'}\n\n` +
    `Lessons taught but not added to the brain yet:\n${waiting.join('\n') || '(none)'}\n\n` +
    `Topics the learner said they don't want to learn:\n${(s.skip ?? []).map((k) => `- ${k}`).join('\n') || '(none)'}`;
}

// Needs: what each goal still rests on, by subject, down to what the learner knows.
async function think(c: Ctx): Promise<void> {
  const s = read(c.root);
  if (!s.ideas.length) return;
  const goals = listGoals(c.root).map(({ slug, goal }) => ({ slug, goal, plan: readPlan({ root: c.root, slug }) }));
  const chats = goals.map(({ slug, goal, plan }) => `Chat ${slug}: ${goal.title}\n` + (plan?.concepts ?? []).map((k, i) =>
    `  ${i + 1}. ${k.name} (${k.known ? 'already known' : k.skipped ? 'skipped' : k.done ? 'taught' : 'not taught yet'})`).join('\n') +
    `\n  Ideas it taught: ${s.ideas.filter((n) => n.from.includes(slug)).map((n) => `${n.id} ${n.name}`).join('; ') || '(none yet)'}`).join('\n\n');
  const saved = (s.needs ?? []).map(({ goal, name, subject, restsOn }) => ({ chat: goal, name, subject, restsOn }));
  const reply = await ask({ cli: c.cli, prompt: section(join(c.prompts, 'graph.md'), 'Needs'),
    context: `The learner's goals:\n${chats || '(none)'}\n\n${ideasText(s)}\n\n${aside(c.root, s)}\n\n` +
      `Subjects already in use: ${subjects(s).join(', ') || '(none yet)'}\n\nNeeds saved last time:\n${JSON.stringify(saved)}` });
  const now = read(c.root); // goals may have been deleted while the call ran
  now.needs = parseNeeds(reply, listGoals(c.root).map((g) => g.slug), new Set(now.ideas.map((n) => n.id)));
  write(c.root, now);
}

// Test me (FR-27): the learner's answers to the app's questions, one Test call; each concept
// passed joins the goal as learned, with the learner's answer as their words.
export async function test(c: Ctx, goal: string, answers: { name: string; question: string; answer: string }[]): Promise<Result[]> {
  const s = read(c.root), g = listGoals(c.root).find((x) => x.slug === goal);
  const left = needsOf(c.root, s), needs = answers.map((a) => left.find((n) => n.goal === goal && same(n.name, a.name)));
  if (!g || needs.some((n) => !n)) throw new Error('Those concepts are no longer needed. Update and try again.');
  const j = json(await ask({ cli: c.cli, prompt: section(join(c.prompts, 'graph.md'), 'Test'),
    context: `Goal: ${g.goal.title}\nIdeas it taught: ${s.ideas.filter((n) => n.from.includes(goal)).map((n) => n.name).join('; ') || '(none yet)'}\n\n` +
      answers.map((a, i) => `## ${a.name}\nWhy the goal needs it: ${needs[i]!.why}\nQuestion: ${a.question}\nAnswer: ${a.answer.trim().slice(0, 2000) || '(no answer)'}`).join('\n\n') }));
  if (!Array.isArray(j?.results)) throw new Error("The test couldn't be marked. Try again.");
  const now = read(c.root);
  const results = answers.map((a) => {
    const r = j.results.find((x: Record<string, unknown>) => typeof x?.name === 'string' && same(x.name, a.name));
    const n = needsOf(c.root, now).find((x) => x.goal === goal && same(x.name, a.name));
    const pass = r?.pass === true && !!a.answer.trim() && !!n;
    if (pass) learn(now, n!, text(r.statement, 1000) || a.name, 'test', text(r.inYourWords, 600) || a.answer.slice(0, 600));
    return { name: a.name, pass, why: text(r?.why, 300) || (pass ? 'Passed.' : 'Not yet.') };
  });
  write(c.root, now);
  return results;
}

// Delete a goal: its folder goes to the Trash (trash), and what it taught stays in the brain
// unless the learner said otherwise. Read before the folder goes, written after.
export async function removeGoal(root: string, slug: string, keepIdeas: boolean, trash: (dir: string) => Promise<void>): Promise<void> {
  const dir = goalDir(root, slug);
  const goal = readJson(join(dir, 'goal.json')) as Goal;
  await trash(dir);
  const s = read(root);
  delete s.covered[slug];
  s.needs = s.needs?.filter((n) => n.goal !== slug);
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

// What each goal still needs, less what the learner has: an idea of that name in any goal, a
// concept they already knew, or Not for me. Counted here, with no model call, so a test passed or
// a goal deleted shows at once. Links to needs gone or ideas gone are dropped.
export function needsOf(root: string, s: Store): Need[] {
  const live = new Set(s.ideas.map((n) => n.id)), goals = new Set(listGoals(root).map((g) => g.slug));
  const had = [...s.ideas.flatMap((n) => [n.name, ...n.aliases]), ...knownConcepts(root)];
  const left = (s.needs ?? []).filter((n) => goals.has(n.goal) && !skipped(s, n.name) && !had.some((h) => same(h, n.name)));
  return left.map((n) => ({ ...n, for: n.for.filter((id) => live.has(id)),
    restsOn: n.restsOn.filter((r) => left.some((m) => m.goal === n.goal && same(m.name, r))) }));
}

export function knowledge(root: string): Knowledge {
  const s = read(root);
  const sources = [...listGoals(root).map(({ slug, goal }) => ({ id: slug, name: label(goal), color: goal.color })),
    ...Object.entries(s.kept).map(([id, k]) => ({ id, ...k, deleted: true }))];
  return { sources, ideas: s.ideas, chains: s.chains, pending: pendingNow(root, s).length, adding, needs: needsOf(root, s), ready: !!s.needs, skip: s.skip ?? [] };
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
    const how = n.by === 'test' ? ' (passed a test)' : n.by === 'said' ? ' (you said you knew it)' : '';
    const where = notes.length ? notes.map((x) => `${names.get(x.goal) ?? 'a deleted goal'}, concept ${x.concept + 1}`)
      : n.from.map((g) => (names.get(g) ?? 'a deleted goal') + how);
    const tag = (x: Note) => (notes.length > 1 ? `(${names.get(x.goal) ?? 'a deleted goal'}, concept ${x.concept + 1}) ` : '');
    const part = (title: string, lines: string[]) => (lines.length ? `\n\n${h}# ${title}\n${lines.join('\n')}` : '');
    const head = h === '#' ? `---\nidea: ${JSON.stringify(n.name)}\nblob: ${JSON.stringify(n.blob ?? '')}\nlearned in: ${JSON.stringify(where.join('; '))}\n---\n# ${n.name}`
      : `${h} ${n.name}\n\n*${[n.blob, `learned in ${where.join('; ')}`].filter(Boolean).join(' · ')}*`;
    return head + `\n\n${n.statement}` +
      part('In your words', [...notes.filter((x) => x.words).map((x) => tag(x) + x.words), ...(n.mine ? [n.mine] : [])]) +
      part('At first you thought', notes.filter((x) => x.atFirst).map((x) => tag(x) + x.atFirst)) +
      part('Follows from', s.chains.filter((c) => c.conclusion === n.id).map((c) => '- ' + c.premises.map((p) => `[[${name(p)}]]`).join(' and '))) +
      part('Leads to', [...new Set(s.chains.filter((c) => c.premises.includes(n.id)).map((c) => c.conclusion))].map((x) => `- [[${name(x)}]]`));
  };
  if (id !== undefined) { const n = s.ideas.find((x) => x.id === id); return n ? one(n, '#') + '\n' : ''; }
  return `# My Second Brain\n\n${s.ideas.length} ideas, exported from Master Anything.\n\n` + s.ideas.map((n) => one(n, '##')).join('\n\n') + '\n';
}
