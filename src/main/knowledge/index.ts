// Atlas (v0.8, docs/ATLAS.md).
// It holds the ideas the tutor taught, grouped by the goal that taught them, the reasoning
// between them (chains: premises that together give a conclusion), the learner's own notes on
// each idea, and where each goal can go next: a few medium steps one past it, built on what the
// learner knows, by subject (the planets). Nothing runs after a lesson. update() (the learner's
// click) runs, for each lesson taught since the last one, Extract (core ideas, chains, each
// idea's subject and the learner's notes) and Match (which new ideas the brain already has:
// how goals join), the fixed merge, then Next once. Test next sends the learner's answers to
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
// Where a goal can go next, as Next gave it: one step past the goal, built on the learner's ideas.
export interface Next { goal: string; name: string; subject: string; why: string; buildsOn: string[] }
// A concept a goal's plan will still teach, with the subject Next gave it (none: not named yet).
export interface Coming { goal: string; name: string; subject?: string }
// Remove from this goal: hidden in that goal only; goal '*' is every goal (v0.7's Not for me).
export interface Removed { goal: string; name: string }
// covered: the concepts (plan indexes) already added, per goal. kept: deleted goals' names.
// next: Next's last reply (none until the first update of v0.8); subjects: the subjects Next gave
// the plans' concepts not taught yet, by name. removed: Remove from this goal. needs and skip are
// v0.7's: needs is no longer read, skip loads as removed from every goal. A graph.json from
// before v0.6 has no version.
export interface Store {
  version?: number; ideas: Idea[]; chains: Chain[]; covered: Record<string, number[]>;
  kept: Record<string, { name: string; color: string }>; next?: Next[]; subjects?: Record<string, string>;
  removed?: Removed[]; needs?: unknown[]; skip?: string[];
}
export interface Source { id: string; name: string; color: string; deleted?: boolean }
// pending: lessons taught but not in the brain yet. adding: what Update is doing now. next:
// where each goal can go, less what the learner has or set aside. coming: what each plan still
// teaches (the chat's job: a planet only counts it). ready: Next has run.
export interface Knowledge {
  sources: Source[]; ideas: Idea[]; chains: Chain[]; pending: number; adding?: string;
  next: Next[]; coming: Coming[]; removed: Removed[]; ready: boolean;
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
  if (existsSync(file(root))) {
    const s: Store = readJson(file(root));
    if (s.skip?.length) s.removed = [...(s.removed ?? []), ...s.skip.map((name) => ({ goal: '*', name }))]; // v0.7's Not for me
    delete s.skip;
    return s;
  }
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

// Chain simplification: per conclusion, fewest premises first, a chain goes when a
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

// The fixed merge: a matched idea gains the new wording as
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
  delete s.next;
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
// (DECISION-SB-KNOWN), so Next never sends the learner to learn them.
const knownConcepts = (root: string) => listGoals(root).flatMap(({ slug }) => {
  const plan = readPlan({ root, slug });
  return [...(plan?.concepts ?? []).filter((k) => k.known).map((k) => k.name), ...(plan?.left ?? []).map((k) => k.name)];
});

// Update, the learner's click (FR-25): the lessons since the last update one at a time, then
// Next once. A lesson whose call fails stays pending for the next Update.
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
        try { await add(c, p.slug, p.i); } catch (e) { console.error(`Atlas: ${p.slug} concept ${p.i + 1}:`, e); }
      }
      if (jobs.length || !read(c.root).next) {
        adding = 'Working out where each goal can go next…';
        changed();
        try { await ahead(c); } catch (e) { console.error('Atlas: next:', e); }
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

// Next's reply: each goal's next concepts, once each, their links kept to ideas the brain holds; and
// the subjects of the plans' concepts not taught yet.
export function parseNext(reply: string, goals: string[], ideas: Set<string>): { next: Next[]; subjects: Record<string, string> } {
  const j = json(reply);
  if (!Array.isArray(j?.goals)) throw new Error("The Next reply wasn't the JSON asked for.");
  const next: Next[] = [], subjects: Record<string, string> = {};
  for (const g of j.goals) {
    if (!goals.includes(g?.chat as string)) continue;
    const mine: Next[] = [];
    for (const n of list(g.next)) {
      const name = text(n?.name, 120), subject = text(n?.subject, 80);
      if (!name || !subject || mine.length >= 30 || mine.some((m) => alike(m.name, name))) continue; // a runaway list is cut, not rejected
      mine.push({ goal: g.chat, name, subject, why: text(n?.why, 300), buildsOn: list(n.buildsOn).filter((id) => ideas.has(id)) });
    }
    next.push(...mine);
    for (const u of list(g.upcoming)) { const name = text(u?.name, 120), subject = text(u?.subject, 80); if (name && subject) subjects[name.toLowerCase()] = subject; }
  }
  return { next, subjects };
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
  // Every subject it uses: of ideas and of next concepts, so one subject keeps one name.
  const blobs = subjects(s);
  const context = `Goal: ${goal.title}\nConcept just taught: ${readPlan({ root: c.root, slug })!.concepts[i].name}\n\n` +
    `Blobs Atlas already has: ${blobs.join(', ') || '(none yet)'}\n\n` +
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

const subjects = (s: Store) => [...new Set([...s.ideas.flatMap((n) => (n.blob ? [n.blob] : [])), ...(s.next ?? []).map((n) => n.subject)])];
const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
// Names compared loosely (case, spacing, a plural s), so "Partial derivatives" is not a second concept.
const loose = (x: string) => x.trim().toLowerCase().replace(/\s+/g, ' ').replace(/(?<!s)s$/, '');
export const alike = (a: string, b: string) => loose(a) === loose(b);
const gone = (s: Store, goal: string, name: string) => (s.removed ?? []).some((x) => (x.goal === goal || x.goal === '*') && alike(x.name, name));

// Remove from this goal (decision 5, no model call): the concept is hidden in this goal only; an
// idea stays known and stays in the learner's other goals. back puts it back.
export function remove(root: string, goal: string, name: string, back = false): void {
  const s = read(root);
  s.removed = (s.removed ?? []).filter((x) => !((x.goal === goal || (back && x.goal === '*')) && alike(x.name, name)));
  if (!back) s.removed.push({ goal, name: name.slice(0, 120) });
  write(root, s);
}

// A next concept becomes an idea of its goal without a lesson: passed in Test next, or I know
// this. It follows from the ideas it builds on.
function learn(s: Store, n: Next, statement: string, by: 'test' | 'said', mine?: string): void {
  if (s.ideas.some((x) => alike(x.name, n.name))) return;
  const id = newId(s);
  s.ideas.push({ id, name: n.name, statement, aliases: [], from: [n.goal], blob: n.subject, by, ...(mine ? { mine } : {}) });
  const premises = n.buildsOn.filter((p) => s.ideas.some((x) => x.id === p));
  if (premises.length) s.chains.push({ premises, conclusion: id, from: [n.goal] });
}
export function know(root: string, goal: string, name: string): void {
  const s = read(root), n = nextOf(root, s).find((x) => x.goal === goal && alike(x.name, name));
  if (!n) return;
  learn(s, n, n.why ? `${n.name}: ${n.why}.` : n.name, 'said');
  write(root, s);
}

// What the learner already knew, what is still waiting and what they removed, for Next.
function aside(root: string, s: Store): string {
  const names = new Map(listGoals(root).map(({ slug, goal }) => [slug, label(goal)]));
  const waiting = pendingNow(root, s).map((p) => `- ${names.get(p.slug)}: ${p.name}`);
  const removed = (s.removed ?? []).map((x) => `- ${x.name}${x.goal === '*' ? '' : ` (for ${names.get(x.goal) ?? x.goal})`}`);
  return `Concepts the learner already knew:\n${knownConcepts(root).map((k) => `- ${k}`).join('\n') || '(none)'}\n\n` +
    `Lessons taught but not added to the brain yet:\n${waiting.join('\n') || '(none)'}\n\n` +
    `Topics the learner said they don't want to learn:\n${removed.join('\n') || '(none)'}`;
}

// Next: where each goal can go one step past itself, built on what the learner knows.
async function ahead(c: Ctx): Promise<void> {
  const s = read(c.root);
  if (!s.ideas.length) return;
  const goals = listGoals(c.root).map(({ slug, goal }) => ({ slug, goal, plan: readPlan({ root: c.root, slug }) }));
  const chats = goals.map(({ slug, goal, plan }) => `Chat ${slug}: ${goal.title}\n` + (plan?.concepts ?? []).map((k, i) =>
    `  ${i + 1}. ${k.name} (${k.known ? 'already known' : k.skipped ? 'skipped' : k.done ? 'taught' : 'not taught yet'})`).join('\n') +
    `\n  Ideas it taught: ${s.ideas.filter((n) => n.from.includes(slug)).map((n) => `${n.id} ${n.name}`).join('; ') || '(none yet)'}`).join('\n\n');
  const saved = (s.next ?? []).map(({ goal, name, subject }) => ({ chat: goal, name, subject }));
  const reply = await ask({ cli: c.cli, prompt: section(join(c.prompts, 'graph.md'), 'Next'),
    context: `The learner's goals:\n${chats || '(none)'}\n\n${ideasText(s)}\n\n${aside(c.root, s)}\n\n` +
      `Subjects already in use: ${subjects(s).join(', ') || '(none yet)'}\n\nNext concepts saved last time:\n${JSON.stringify(saved)}` });
  const now = read(c.root); // goals may have been deleted while the call ran
  const got = parseNext(reply, listGoals(c.root).map((g) => g.slug), new Set(now.ideas.map((n) => n.id)));
  now.next = got.next;
  now.subjects = got.subjects;
  delete now.needs;
  write(c.root, now);
}

// Test next (FR-27): the learner's answers to the app's questions, one Test call; each concept
// passed joins the goal as learned, with the learner's answer as their words. A miss stays next.
export async function test(c: Ctx, goal: string, answers: { name: string; question: string; answer: string }[]): Promise<Result[]> {
  const s = read(c.root), g = listGoals(c.root).find((x) => x.slug === goal);
  const left = nextOf(c.root, s), needs = answers.map((a) => left.find((n) => n.goal === goal && alike(n.name, a.name)));
  if (!g || needs.some((n) => !n)) throw new Error('Those concepts are no longer next for this goal. Update and try again.');
  const j = json(await ask({ cli: c.cli, prompt: section(join(c.prompts, 'graph.md'), 'Test'),
    context: `Goal: ${g.goal.title}\nIdeas it taught: ${s.ideas.filter((n) => n.from.includes(goal)).map((n) => n.name).join('; ') || '(none yet)'}\n\n` +
      answers.map((a, i) => `## ${a.name}\nWhat it builds on: ${needs[i]!.why}\nQuestion: ${a.question}\nAnswer: ${a.answer.trim().slice(0, 2000) || '(no answer)'}`).join('\n\n') }));
  if (!Array.isArray(j?.results)) throw new Error("The test couldn't be marked. Try again.");
  const now = read(c.root);
  const results = answers.map((a) => {
    const r = j.results.find((x: Record<string, unknown>) => typeof x?.name === 'string' && alike(x.name, a.name));
    const n = nextOf(c.root, now).find((x) => x.goal === goal && alike(x.name, a.name));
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
  s.next = s.next?.filter((n) => n.goal !== slug);
  s.removed = s.removed?.filter((x) => x.goal !== slug);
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

// Where each goal can go next, less what the learner has or will get: an idea of that name in any
// goal, any concept in any goal's plan (taught, known or still to come), or one removed from this goal.
// Counted here, with no model call, so a test passed or a goal deleted shows at once.
export function nextOf(root: string, s: Store): Next[] {
  const live = new Set(s.ideas.map((n) => n.id)), goals = listGoals(root).map((g) => g.slug);
  const had = [...s.ideas.flatMap((n) => [n.name, ...n.aliases]), ...goals.flatMap((slug) => (readPlan({ root, slug })?.concepts ?? []).map((k) => k.name))];
  const out: Next[] = [];
  for (const n of s.next ?? []) {
    if (!goals.includes(n.goal) || gone(s, n.goal, n.name) || had.some((h) => alike(h, n.name))) continue;
    const mine = out.filter((m) => m.goal === n.goal); // at most 3 per subject and 6 per goal (decision 3)
    if (mine.length >= 6 || mine.filter((m) => same(m.subject, n.subject)).length >= 3) continue;
    out.push({ ...n, buildsOn: n.buildsOn.filter((id) => live.has(id)) });
  }
  return out;
}

// What each goal's plan still teaches: the chat's job, so a planet only counts it (decision 10).
function comingOf(root: string, s: Store): Coming[] {
  return listGoals(root).flatMap(({ slug }) => (readPlan({ root, slug })?.concepts ?? []).filter((k) => !k.done && !k.known && !k.skipped)
    .map((k) => { const subject = s.subjects?.[k.name.toLowerCase()]; return { goal: slug, name: k.name, ...(subject ? { subject } : {}) }; }));
}

// How many ideas Atlas holds, for the sidebar count; cheap, so every state() can ask.
export const ideaCount = (root: string) => read(root).ideas.length;

// TeachBack's explanations (src/main/teachback, words.json) are each idea's "In your words" for that
// goal's concept, in place of the lesson's (owner, 2026-12-18). Read when shown, never stored here.
function taughtBack(root: string, s: Store): Store {
  const said = new Map<string, Record<string, string>>();
  const of = (slug: string) => {
    if (!said.has(slug)) {
      const f = join(root, slug, 'teachback', 'words.json');
      let w: Record<string, string> = {};
      try { if (existsSync(f)) w = readJson(f); } catch { /* a torn file: the lessons' words stay */ }
      said.set(slug, w);
    }
    return said.get(slug)!;
  };
  const names = new Map<string, string[]>();
  const name = (slug: string, i: number) => {
    if (!names.has(slug)) names.set(slug, existsSync(join(root, slug, 'goal.json')) ? (readPlan({ root, slug })?.concepts ?? []).map((k) => k.name) : []);
    return names.get(slug)![i];
  };
  return { ...s, ideas: s.ideas.map((n) => !n.notes ? n : { ...n, notes: n.notes.map((x) => {
    const w = of(x.goal)[name(x.goal, x.concept) ?? ''];
    return typeof w === 'string' && w.trim() ? { ...x, words: w.trim().slice(0, 600) } : x;
  }) }) };
}

export function knowledge(root: string): Knowledge {
  const s = taughtBack(root, read(root));
  const sources = [...listGoals(root).map(({ slug, goal }) => ({ id: slug, name: label(goal), color: goal.color })),
    ...Object.entries(s.kept).map(([id, k]) => ({ id, ...k, deleted: true }))];
  return { sources, ideas: s.ideas, chains: s.chains, pending: pendingNow(root, s).length, adding,
    next: nextOf(root, s), coming: comingOf(root, s), removed: s.removed ?? [], ready: !!s.next };
}

// Notes as Markdown, made from graph.json when asked (DECISION-SB-P05): one note with front
// matter for View .md and Download .md, or every note in one file for Download all.
export function markdown(root: string, id?: string): string {
  const s = taughtBack(root, read(root));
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
  return `# My Atlas\n\n${s.ideas.length} ideas, exported from Orbit.\n\n` + s.ideas.map((n) => one(n, '##')).join('\n\n') + '\n';
}
