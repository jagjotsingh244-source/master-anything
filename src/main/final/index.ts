// Final challenge (FR-13, AC-7), driven by the owner-agreed prompts/final.md.
// Challenge writes case studies, then approach questions on the learner's own
// goal, then the whole-goal question (DECISION-fd502795). Feedback answers each
// learner message and marks the question's concepts, Report writes the goal
// report. The app owns the flow, the count, the results and the verdict.
// All calls are offline. Each attempt lives in <goal>/final/:
//   attempt-N.json  { questions, marks }  marks[i] is null until question i is answered
//   report-N.md     the goal report with its verdict
// Chat messages carry the attempt and, in `concept`, the question index.
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { ask } from '../cli/index.ts';
import { addMessage, openGoal, readJson, writeJson, type Message } from '../storage/index.ts';
import { type Call, clarifier, section } from '../probe/index.ts';
import { type Plan, readPlan } from '../plan/index.ts';
import { prefs } from '../teach/index.ts';

type G = { root: string; slug: string };
export const kinds = ['predict', 'decide', 'diagnose', 'judge'] as const;
export interface Question { kind: (typeof kinds)[number] | 'approach' | 'goal'; concepts: string[]; case: string; question: string }
export type Mark = 'solid' | 'shaky';
export interface Attempt { questions: Question[]; marks: (Record<string, Mark> | null)[] }
export type Verdict = 'Goal reached' | 'Almost there' | 'Not yet';

const dir = ({ root, slug }: G) => join(root, slug, 'final');
const attemptFile = (g: G, n: number) => join(dir(g), `attempt-${n}.json`);
const reportFile = (g: G, n: number) => join(dir(g), `report-${n}.md`);

// The latest attempt number; 0 before the first challenge.
export const attempts = (g: G) => existsSync(dir(g))
  ? readdirSync(dir(g)).filter((f) => /^attempt-\d+\.json$/.test(f)).length : 0;
export const readAttempt = (g: G, n = attempts(g)): Attempt | undefined =>
  n > 0 ? readJson(attemptFile(g, n)) : undefined;
export const reported = (g: G, n = attempts(g)) => n > 0 && existsSync(reportFile(g, n));
// Has any report reached the goal? The sidebar lists such goals under Goal reached.
export const reached = (g: G) => Array.from({ length: attempts(g) }, (_, i) => reportFile(g, i + 1))
  .some((f) => existsSync(f) && /^## Goal reached$/m.test(readFileSync(f, 'utf8')));

// Case studies, one for every three concepts, 2 or 3; approach questions, 1, or 2
// past 8 concepts; then the goal question: 4 to 6 in all (final.md workflow).
export const count = (concepts: number) =>
  ({ cases: Math.min(3, Math.max(2, Math.round(concepts / 3))), approach: concepts > 8 ? 2 : 1 });
const total = (k: ReturnType<typeof count>) => k.cases + k.approach + 1;

// Shaky if any question marked it shaky; the verdict follows final.md exactly.
export function results(plan: Plan, a: Attempt): { results: Record<string, Mark>; verdict: Verdict } {
  const out: Record<string, Mark> = {};
  for (const k of plan.concepts) out[k.name] = a.marks.some((m) => m?.[k.name] === 'shaky') ? 'shaky' : 'solid';
  const shaky = Object.values(out).filter((m) => m === 'shaky').length;
  return { results: out, verdict: !shaky ? 'Goal reached' : shaky <= Math.ceil(plan.concepts.length / 4) ? 'Almost there' : 'Not yet' };
}

// Throws unless the reply is the agreed shape, so a bad set never reaches the learner.
export function parseChallenge(reply: string, plan: Plan, k: ReturnType<typeof count>): Question[] {
  const n = total(k);
  let p;
  try { p = JSON.parse(reply.slice(reply.indexOf('{'), reply.lastIndexOf('}') + 1)); } catch { p = undefined; }
  const names = plan.concepts.map((k) => k.name);
  const qs: Question[] | undefined = p?.questions;
  const ok = Array.isArray(qs) && qs.length === n && qs.every((q, i) =>
    typeof q?.question === 'string' && q.question.trim() && typeof q.case === 'string' &&
    Array.isArray(q.concepts) && q.concepts.length > 0 && q.concepts.every((c) => names.includes(c)) &&
    (i === n - 1 ? q.kind === 'goal' : i >= k.cases ? q.kind === 'approach'
      : kinds.includes(q.kind as never) && q.case.trim() !== '')) &&
    names.every((c) => qs.some((q) => q.concepts.includes(c))); // every plan concept at least once
  if (!ok) throw new Error('The challenge came back in the wrong shape. Try again.');
  return qs.map(({ kind, concepts, case: c, question }) => ({ kind, concepts: [...new Set(concepts)], case: c.trim(), question: question.trim() }));
}

// The trailing `Mark: Name = solid|shaky` lines, or `Mark: none`. No Mark line counts as none.
// ponytail: a concept of the question the model left unmarked counts shaky, so a gap is never hidden.
export function parseFeedback(reply: string, q: Question): { text: string; marks: Record<string, Mark> | null } {
  const lines = reply.trimEnd().split('\n');
  const found: Record<string, Mark> = {};
  let i = lines.length - 1;
  let none = false;
  for (; i >= 0; i--) {
    const l = lines[i].trim().replace(/\*\*/g, '');
    if (l === '' || /^```\w*$/.test(l)) continue;
    const m = l.match(/^Mark:\s*(.+?)\s*=\s*(solid|shaky)\.?$/i);
    if (m) { found[m[1]] = m[2].toLowerCase() as Mark; continue; }
    if (/^Mark:\s*none\.?$/i.test(l)) { none = true; continue; }
    break;
  }
  const text = lines.slice(0, i + 1).join('\n').replace(/\n```\w*\s*$/, '').trim();
  if (none || !Object.keys(found).length) return { text, marks: null };
  const lower = Object.fromEntries(Object.entries(found).map(([k, v]) => [k.toLowerCase(), v]));
  return { text, marks: Object.fromEntries(q.concepts.map((c) => [c, lower[c.toLowerCase()] ?? 'shaky'])) };
}

// ---- what each call receives (prompts/final.md "What each call receives") ----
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
const show = (q: Question) => `Kind: ${q.kind}\nConcepts: ${q.concepts.join(', ')}\nCase: ${q.case || 'none'}\nQuestion: ${q.question}`;
export const questionChat = (chat: Message[], n: number, i: number) =>
  chat.filter((m) => m.phase === 'final' && m.attempt === n && m.concept === i);

export function context(g: G, call: 'Challenge' | 'Feedback' | 'Report'): string {
  const plan = readPlan(g)!;
  const n = attempts(g);
  if (call === 'Challenge') {
    const earlier = Array.from({ length: n }, (_, j) => readAttempt(g, j + 1)!.questions)
      .flat().map((q) => `- ${q.case ? q.case + ' ' : ''}${q.question}`);
    const k = count(plan.concepts.length);
    return `${base(g, plan, true)}\n\nHow many questions of each kind to write: ${k.cases} case studies, ` +
      `${k.approach} approach question${k.approach > 1 ? 's' : ''}, then 1 goal question (${total(k)} in all)\n\n` +
      `Questions from earlier attempts:\n${earlier.length ? earlier.join('\n') : 'none'}`;
  }
  const a = readAttempt(g)!;
  const { chat } = openGoal(g.root, g.slug);
  if (call === 'Feedback') {
    const i = a.marks.indexOf(null);
    return `${base(g, plan, false)}\n\nThis question:\n${show(a.questions[i])}\n\nChat on this question:\n` +
      questionChat(chat, n, i).slice(1).map((m) => `${m.role === 'tutor' ? 'Tutor' : `Learner${m.sure ? ` (${m.sure.toLowerCase()})` : ''}`}: ${m.text}`).join('\n\n');
  }
  const r = results(plan, a);
  const answered = a.questions.map((q, i) => `${show(q)}\nLearner's answer: ${
    questionChat(chat, n, i).filter((m) => m.role === 'learner').at(-1)?.text ?? ''}\nMarks: ${
    Object.entries(a.marks[i] ?? {}).map(([c, m]) => `${c} = ${m}`).join('; ')}`);
  return `${base(g, plan, true)}\n\nQuestions and answers:\n\n${answered.join('\n\n')}\n\nResults:\n` +
    Object.entries(r.results).map(([c, m]) => `- ${c}: ${m}`).join('\n') + `\n\nVerdict: ${r.verdict}`;
}

// ---- the flow ----
const say = (g: G, text: string, i?: number) => addMessage(g.root, g.slug, 'tutor', text, i, undefined, attempts(g));
const ask1 = (a: Attempt, i: number) => `**Question ${i + 1} of ${a.questions.length}**\n\n` +
  `${a.questions[i].case ? a.questions[i].case + '\n\n' : ''}**${a.questions[i].question}**`;

// Does the goal wait on a final call? (no challenge yet, an answer to read, or a report to write)
export function waiting(g: G): boolean {
  if (openGoal(g.root, g.slug).goal.phase !== 'final') return false;
  const a = readAttempt(g);
  if (!a) return true;
  const i = a.marks.indexOf(null);
  if (i < 0) return !reported(g);
  return questionChat(openGoal(g.root, g.slug).chat, attempts(g), i).at(-1)?.role === 'learner';
}

// The question the learner is on, for the window: -1 when none.
export function now(g: G): { question: number; total: number; attempt: number; reported: boolean } {
  const a = readAttempt(g);
  return { question: a ? a.marks.indexOf(null) : -1, total: a?.questions.length ?? 0, attempt: attempts(g), reported: reported(g) };
}

async function challenge(c: Call): Promise<void> {
  const plan = readPlan(c)!;
  const reply = await ask({ cli: c.cli, prompt: section(join(c.prompts, 'final.md'), 'Challenge'), context: context(c, 'Challenge'), onStep: c.onStep });
  const questions = parseChallenge(reply, plan, count(plan.concepts.length));
  mkdirSync(dir(c), { recursive: true });
  const a: Attempt = { questions, marks: questions.map(() => null) };
  writeJson(attemptFile(c, attempts(c) + 1), a);
  say(c, ask1(a, 0), 0);
}

// Runs the final call the goal is waiting on, if any: Challenge, one Feedback, or Report.
export async function final(c: Call): Promise<void> {
  if (!waiting(c)) return;
  const a = readAttempt(c);
  if (!a) return challenge(c);
  const file = join(c.prompts, 'final.md');
  const i = a.marks.indexOf(null);
  if (i >= 0) {
    const f = parseFeedback(await ask({ cli: c.cli, prompt: section(file, 'Feedback'), context: context(c, 'Feedback'), onText: c.onText, onStep: c.onStep }), a.questions[i]);
    if (f.marks) { a.marks[i] = f.marks; writeJson(attemptFile(c, attempts(c)), a); } // before the message, as in teach
    say(c, f.text, i);
    if (f.marks && i + 1 < a.questions.length) say(c, ask1(a, i + 1), i + 1);
    if (!f.marks || i + 1 < a.questions.length) return;
  }
  const { verdict } = results(readPlan(c)!, a);
  const body = await ask({ cli: c.cli, prompt: section(file, 'Report'), context: context(c, 'Report'), onText: c.onText, onStep: c.onStep });
  const report = `## ${verdict}\n\n${body.trim()}`;
  writeFileSync(reportFile(c, attempts(c)), `# Goal report, attempt ${attempts(c)}\n\n${report}\n`);
  say(c, report);
}

// The New challenge button: a fresh set, once the last attempt has its report.
export async function retake(c: Call): Promise<void> {
  if (openGoal(c.root, c.slug).goal.phase === 'final' && reported(c)) await challenge(c);
}
