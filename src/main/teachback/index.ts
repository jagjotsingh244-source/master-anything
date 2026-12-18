// TeachBack (FR-13, AC-7), driven by the owner-agreed prompts/teachback.md; it replaced the
// final challenge (owner, 2026-12-18). The learner teaches one curious beginner, round by round.
// Rounds plans the beginner and every round; Beginner answers each learner message, hinting
// until the reasoning is right or the learner says "Skip it", and marks concepts explained or
// skipped; Report writes the goal report. The app owns the flow, the hint count, the results
// and the verdict. All calls are offline. Each TeachBack lives in <goal>/teachback/:
//   attempt-N.json  { beginner, rounds, marks, hinting }  marks[i]: round i's concepts marked so far
//   report-N.md     the goal report with its verdict
//   words.json      the learner's latest explanation of each concept, Atlas's "In your words"
// Chat messages carry the TeachBack in `attempt`, the round in `concept` and a hint's number in `hint`.
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { ask } from '../cli/index.ts';
import { addMessage, openGoal, readJson, writeJson, type Message } from '../storage/index.ts';
import { type Call, clarifier, section } from '../probe/index.ts';
import { type Plan, readPlan } from '../plan/index.ts';
import { prefs } from '../teach/index.ts';

type G = { root: string; slug: string };
export interface Beginner { name: string; who: string }
export interface Round { opening: string; concepts: string[] }
export interface Settled { result: 'explained' | 'skipped'; hints: number }
export interface Attempt { beginner: Beginner; rounds: Round[]; marks: Record<string, Settled>[]; hinting: number }
export type Verdict = 'Goal reached' | 'Almost there' | 'Not yet';

const dir = ({ root, slug }: G) => join(root, slug, 'teachback');
const attemptFile = (g: G, n: number) => join(dir(g), `attempt-${n}.json`);
const reportFile = (g: G, n: number) => join(dir(g), `report-${n}.md`);
const wordsFile = (g: G) => join(dir(g), 'words.json');

// The latest TeachBack's number; 0 before the first.
export const attempts = (g: G) => existsSync(dir(g))
  ? readdirSync(dir(g)).filter((f) => /^attempt-\d+\.json$/.test(f)).length : 0;
export const readAttempt = (g: G, n = attempts(g)): Attempt | undefined =>
  n > 0 ? readJson(attemptFile(g, n)) : undefined;
export const reported = (g: G, n = attempts(g)) => n > 0 && existsSync(reportFile(g, n));
// Has any report reached the goal, TeachBack's or the old final challenge's? The sidebar lists such goals under Goal reached.
export function reached(g: G): boolean {
  return ['teachback', 'final'].some((d) => existsSync(join(g.root, g.slug, d)) &&
    readdirSync(join(g.root, g.slug, d)).filter((f) => /^report-\d+\.md$/.test(f))
      .some((f) => /^## Goal reached$/m.test(readFileSync(join(g.root, g.slug, d, f), 'utf8'))));
}
// The learner's latest explanation of each concept, by name.
export const words = (g: G): Record<string, string> => (existsSync(wordsFile(g)) ? readJson(wordsFile(g)) : {});

const done = (a: Attempt, i: number) => a.rounds[i].concepts.every((c) => a.marks[i]?.[c]);
// The round the learner is on: -1 when every round is done.
export const roundNow = (a: Attempt) => a.rounds.findIndex((_, i) => !done(a, i));

// Skipped if any round skipped it; the hints add up over rounds. The verdict follows teachback.md.
export function results(plan: Plan, a: Attempt): { results: Record<string, Settled>; verdict: Verdict } {
  const out: Record<string, Settled> = {};
  for (const k of plan.concepts) {
    const ms = a.marks.map((m) => m?.[k.name]).filter(Boolean) as Settled[];
    out[k.name] = { result: ms.some((m) => m.result === 'skipped') ? 'skipped' : 'explained', hints: ms.reduce((n, m) => n + m.hints, 0) };
  }
  const skipped = Object.values(out).filter((m) => m.result === 'skipped').length;
  return { results: out, verdict: !skipped ? 'Goal reached' : skipped <= Math.ceil(plan.concepts.length / 4) ? 'Almost there' : 'Not yet' };
}

// Throws unless the reply is the agreed shape, so a bad plan never reaches the learner.
export function parseRounds(reply: string, plan: Plan): Pick<Attempt, 'beginner' | 'rounds'> {
  let p;
  try { p = JSON.parse(reply.slice(reply.indexOf('{'), reply.lastIndexOf('}') + 1)); } catch { p = undefined; }
  const names = plan.concepts.map((k) => k.name);
  const str = (v: unknown) => typeof v === 'string' && v.trim() !== '';
  const rs: Round[] | undefined = p?.rounds;
  const ok = str(p?.beginner?.name) && str(p?.beginner?.who) && Array.isArray(rs) && rs.length > 0 &&
    rs.every((r) => str(r?.opening) && Array.isArray(r.concepts) && r.concepts.length > 0 && r.concepts.every((c) => names.includes(c))) &&
    names.every((c) => rs.some((r) => r.concepts.includes(c))); // every plan concept in some round
  if (!ok) throw new Error('TeachBack came back in the wrong shape. Try again.');
  return { beginner: { name: p.beginner.name.trim(), who: p.beginner.who.trim() },
    rounds: rs.map((r) => ({ opening: r.opening.trim(), concepts: [...new Set(r.concepts)] })) };
}

// The trailing Hint, Mark and Words lines. Marks and words count only for this round's concepts,
// and only concepts not marked yet. No Hint line counts as no hint.
export function parseReply(reply: string, concepts: string[]): { text: string; hint: boolean; marks: Record<string, Settled['result']>; words: Record<string, string> } {
  const lines = reply.trimEnd().split('\n');
  const name = (n: string) => concepts.find((c) => c.toLowerCase() === n.trim().toLowerCase());
  const marks: Record<string, Settled['result']> = {}, said: Record<string, string> = {};
  let hint = false, i = lines.length - 1;
  for (; i >= 0; i--) {
    const l = lines[i].trim().replace(/\*\*/g, '');
    if (l === '' || /^```\w*$/.test(l)) continue;
    const h = l.match(/^Hint:\s*(yes|no)\.?$/i);
    if (h) { hint ||= h[1].toLowerCase() === 'yes'; continue; }
    const m = l.match(/^Mark:\s*(.+?)\s*=\s*(explained|skipped)\.?$/i);
    if (m) { const c = name(m[1]); if (c) marks[c] = m[2].toLowerCase() as Settled['result']; continue; }
    const w = l.match(/^Words:\s*(.+?)\s*=\s*(.+)$/i);
    if (w) { const c = name(w[1]); if (c) said[c] = w[2].trim(); continue; }
    break;
  }
  const text = lines.slice(0, i + 1).join('\n').replace(/\n```\w*\s*$/, '').trim();
  return { text, hint: hint && !Object.keys(marks).length, marks, words: Object.fromEntries(Object.entries(said).filter(([c]) => marks[c] === 'explained')) };
}

// ---- what each call receives (prompts/teachback.md "What each call receives") ----
const corrected = (chat: Message[], i: number) =>
  chat.some((m) => m.phase === 'teach' && m.concept === i && m.role === 'tutor' && m.answer === 'wrong');
function base(g: G, plan: Plan, full: boolean): string {
  const { goal, chat } = openGoal(g.root, g.slug);
  const cl = clarifier(g.root, g.slug);
  const p = prefs(g);
  const concepts = plan.concepts.map((k, i) => full
    ? `- ${k.name}: ${k.why} (status: ${k.known ? 'already known' : k.skipped ? 'skipped' : 'done'}; ` +
      `teaching needed corrections: ${corrected(chat, i) ? 'yes' : 'no'})`
    : `- ${k.name}`).join('\n');
  return `Goal: ${goal.title}\nClarifying question: ${cl.question}\nLearner's answer: ${cl.answer}\n\n` +
    `Teaching preferences:\n${p.length ? p.map((x) => `- ${x}`).join('\n') : 'none'}\n\nPlan concepts:\n${concepts}`;
}
export const roundChat = (chat: Message[], n: number, i: number) =>
  chat.filter((m) => m.phase === 'teachback' && m.attempt === n && m.concept === i);
const said = (m: Message) => m.role === 'tutor' ? `Beginner: ${m.text}` : `Learner${m.sure ? ` (${m.sure.toLowerCase()})` : ''}: ${m.text}`;

export function context(g: G, call: 'Rounds' | 'Beginner' | 'Report'): string {
  const plan = readPlan(g)!;
  const n = attempts(g);
  if (call === 'Rounds') {
    const earlier = Array.from({ length: n }, (_, j) => readAttempt(g, j + 1)!.rounds).flat().map((r) => `- ${r.opening}`);
    return `${base(g, plan, true)}\n\nSituations from earlier TeachBacks:\n${earlier.length ? earlier.join('\n') : 'none'}`;
  }
  const a = readAttempt(g)!;
  const { chat } = openGoal(g.root, g.slug);
  if (call === 'Beginner') {
    const i = roundNow(a);
    const r = a.rounds[i];
    return `${base(g, plan, false)}\n\nYou are: ${a.beginner.name}. ${a.beginner.who}\n\nThis round's concepts:\n` +
      r.concepts.map((c) => `- ${c}${a.marks[i]?.[c] ? ` (already marked ${a.marks[i][c].result})` : ''}`).join('\n') +
      `\n\nHints in a row so far: ${a.hinting}\n\nChat in this round:\n` + roundChat(chat, n, i).map(said).join('\n\n');
  }
  const r = results(plan, a);
  const w = words(g);
  const rounds = a.rounds.map((x, i) => `Round ${i + 1}: ${x.opening}\n` + x.concepts.map((c) =>
    `- ${c}: ${a.marks[i]?.[c]?.result ?? 'skipped'}, ${a.marks[i]?.[c]?.hints ?? 0} hints`).join('\n'));
  return `${base(g, plan, true)}\n\nThe beginner: ${a.beginner.name}. ${a.beginner.who}\n\nRounds:\n\n${rounds.join('\n\n')}\n\n` +
    `The learner's explanations:\n${plan.concepts.filter((k) => w[k.name]).map((k) => `- ${k.name}: ${w[k.name]}`).join('\n') || 'none'}\n\nResults:\n` +
    Object.entries(r.results).map(([c, m]) => `- ${c}: ${m.result}, ${m.hints} hints`).join('\n') + `\n\nVerdict: ${r.verdict}`;
}

// ---- the flow ----
// Has this TeachBack started? (the learner pressed Start round 1)
const started = (g: G) => openGoal(g.root, g.slug).chat.some((m) => m.phase === 'teachback' && m.attempt === attempts(g));
const open = (g: G, a: Attempt, i: number) => addMessage(g.root, g.slug, 'tutor', a.rounds[i].opening, i, undefined, attempts(g));

// Does the goal wait on a TeachBack call? (no rounds yet, a learner message to answer, or a report to write)
export function waiting(g: G): boolean {
  if (openGoal(g.root, g.slug).goal.phase !== 'teachback') return false;
  const a = readAttempt(g);
  if (!a) return true;
  if (!started(g)) return false;
  const i = roundNow(a);
  if (i < 0) return !reported(g);
  return roundChat(openGoal(g.root, g.slug).chat, attempts(g), i).at(-1)?.role === 'learner';
}

// Where the learner is, for the window. round -1 when every round is done.
export function now(g: G) {
  const a = readAttempt(g);
  const chat = a ? roundChat(openGoal(g.root, g.slug).chat, attempts(g), Math.max(0, roundNow(a))) : [];
  return { attempt: attempts(g), rounds: a?.rounds.length ?? 0, round: a ? roundNow(a) : -1, started: a ? started(g) : false,
    reported: reported(g), beginner: a?.beginner, hinting: chat.at(-1)?.role === 'tutor' && !!chat.at(-1)?.hint };
}

// Start round 1: the beginner's first message, no model call.
export function begin(g: G): void {
  const a = readAttempt(g);
  if (openGoal(g.root, g.slug).goal.phase === 'teachback' && a && !started(g)) open(g, a, 0);
}

async function plan(c: Call): Promise<void> {
  const reply = await ask({ cli: c.cli, prompt: section(join(c.prompts, 'teachback.md'), 'Rounds'), context: context(c, 'Rounds'), onStep: c.onStep });
  const p = parseRounds(reply, readPlan(c)!);
  mkdirSync(dir(c), { recursive: true });
  writeJson(attemptFile(c, attempts(c) + 1), { ...p, marks: p.rounds.map(() => ({})), hinting: 0 } satisfies Attempt);
}

// Runs the TeachBack call the goal is waiting on, if any: Rounds, one Beginner reply, or Report.
export async function teachback(c: Call): Promise<void> {
  if (!waiting(c)) return;
  const a = readAttempt(c);
  if (!a) return plan(c);
  const file = join(c.prompts, 'teachback.md');
  const n = attempts(c);
  const i = roundNow(a);
  if (i >= 0) {
    const r = parseReply(await ask({ cli: c.cli, prompt: section(file, 'Beginner'), context: context(c, 'Beginner'), onText: c.onText, onStep: c.onStep }), a.rounds[i].concepts);
    const fresh = Object.entries(r.marks).filter(([k]) => !a.marks[i][k]);
    for (const [k, result] of fresh) a.marks[i][k] = { result, hints: a.hinting };
    a.hinting = r.hint ? a.hinting + 1 : fresh.length ? 0 : a.hinting;
    writeJson(attemptFile(c, n), a); // before the message, as in teach
    if (Object.keys(r.words).length) writeJson(wordsFile(c), { ...words(c), ...r.words });
    addMessage(c.root, c.slug, 'tutor', r.text, i, undefined, n, undefined, undefined, r.hint ? a.hinting : undefined);
    const next = roundNow(a);
    if (next === i) return;
    if (next >= 0) return void open(c, a, next);
  }
  const { verdict } = results(readPlan(c)!, a);
  const body = await ask({ cli: c.cli, prompt: section(file, 'Report'), context: context(c, 'Report'), onText: c.onText, onStep: c.onStep });
  const report = `## ${verdict}\n\n${body.trim()}`;
  writeFileSync(reportFile(c, n), `# Goal report, TeachBack ${n}\n\n${report}\n`);
  addMessage(c.root, c.slug, 'tutor', report, undefined, undefined, n);
}

// The New TeachBack button: fresh rounds, once the last TeachBack has its report.
export async function again(c: Call): Promise<void> {
  if (openGoal(c.root, c.slug).goal.phase === 'teachback' && reported(c)) await plan(c);
}
