// Plan phase (FR-7, FR-8, AC-3), driven by the owner-agreed prompts/plan.md.
// One call turns the probe results into <goal>/plan.md: a checklist whose
// ticked boxes are the only record of progress. advance() runs whichever
// model call the goal is waiting on, so a crash or restart resumes there.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { ask } from '../cli/index.ts';
import { addMessage, openGoal, saveGoal } from '../storage/index.ts';
import { type Answer, type Call, type Probe, clarifier, clarify, files, readProbe, section, writeProbe } from '../probe/index.ts';
import { covers, words } from '../words.ts';

// known: ticked by the plan call; skipped: ticked when the learner skipped it in teaching.
// probe: the learner's answer on this concept, added for the window only (evidence()).
// after: the concepts on the plan it builds on directly, by index, always earlier ones; none means it
// hangs from the goal. The plan is drawn as that graph, top to bottom.
// pages: where the learner's files teach it, as the plan call wrote it ("notes.pdf 4–7; rag.md Retrieval").
export interface Concept { name: string; why: string; done: boolean; known: boolean; skipped: boolean; after: number[]; pages?: string; probe?: Pick<Answer, 'choice' | 'confidence' | 'right'> }
// depth: how deeply the goal needs each concept understood (the plan's `Depth:` line).
// left: concepts the learner showed they already know, left out of the plan, each with what they showed
// (`## Left out`). reasons: why the plan is as it is, one decision a line (`## Why`). A plan made before
// 0.10.1 has neither: its known concepts are ticked lines marked "(already known)".
export interface Left { name: string; why: string }
export interface Plan { title: string; depth?: string; concepts: Concept[]; left?: Left[]; reasons?: string[] }

const line = /^- \[( |x)\] (.+?): (.+)$/;
const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

// Throws unless every line is the title, the `Depth:` line or "- [ ] Name: why" / "- [x] Name: why", each
// maybe ending "(pages: …)", then "(builds on: A; B)", then "(already known)" or "(skipped)". A name it builds on that isn't an
// earlier concept on the plan is dropped, so the graph only ever points back.
// map: the probe's concept names. A name may hold ": " itself ("Attention: query, key and
// value"), so a line that starts with one of them, then ": ", keeps that whole name.
export function parsePlan(md: string, map: string[] = []): Plan {
  const lines = md.replace(/^[\s\S]*?(?=^# Plan:)/m, '').replace(/```\s*$/, '').trim().split('\n');
  const title = lines[0]?.match(/^# Plan: (.+)$/)?.[1];
  const concepts: Concept[] = [];
  const left: Left[] = [];
  const reasons: string[] = [];
  let depth: string | undefined;
  let part: 'plan' | 'left' | 'why' = 'plan';
  for (const l of lines.slice(1).map((l) => l.trim()).filter(Boolean)) {
    const d = !concepts.length && part === 'plan' && l.match(/^Depth:\s*(.+)$/);
    if (d) { depth = d[1].trim(); continue; }
    const h = l.match(/^##\s+(Left out|Why)\b/i);
    if (h) { part = h[1].toLowerCase() === 'why' ? 'why' : 'left'; continue; }
    if (part !== 'plan') {
      const b = l.match(/^[-*]\s+(.+)$/);
      if (!b) continue; // prose around the lists is not kept
      if (part === 'why') { reasons.push(b[1].trim()); continue; }
      const long = map.find((n) => b[1].startsWith(n + ': '));
      const at = long ? long.length : b[1].indexOf(': ');
      if (at > 0) left.push({ name: b[1].slice(0, at).trim(), why: b[1].slice(at + 2).trim() });
      continue;
    }
    const m = l.match(line);
    if (!m) throw new Error(`The plan came back in the wrong shape ("${l}"). Try again.`);
    const long = map.find((n) => n.length > m[2].length && `${m[2]}: ${m[3]}`.startsWith(n + ': '));
    let [name, why] = long ? [long, `${m[2]}: ${m[3]}`.slice(long.length + 2)] : [m[2], m[3]];
    const tag = m[1] === 'x' ? why.match(/\s*\((already known|skipped)\)$/) : null;
    if (tag) why = why.slice(0, tag.index);
    const on = why.match(/\s*\(builds on: ([^)]*)\)$/);
    if (on) why = why.slice(0, on.index);
    const pages = why.match(/\s*\(pages: ([^)]*)\)$/);
    if (pages) why = why.slice(0, pages.index);
    const after = [...new Set((on?.[1].split(';') ?? []).map((n) => concepts.findIndex((k) => same(k.name, n))).filter((i) => i >= 0))];
    concepts.push({ name, why, done: m[1] === 'x', known: tag?.[1] === 'already known', skipped: tag?.[1] === 'skipped', after,
      ...(pages?.[1].trim() ? { pages: pages[1].trim() } : {}) });
  }
  if (!title || !concepts.length) throw new Error('The plan came back in the wrong shape. Try again.');
  return { title, ...(depth ? { depth } : {}), concepts, ...(left.length ? { left } : {}), ...(reasons.length ? { reasons } : {}) };
}

const planFile = ({ root, slug }: { root: string; slug: string }) => join(root, slug, 'plan.md');
export const planMd = (plan: Plan) => `# Plan: ${plan.title}\n\n${plan.depth ? `Depth: ${plan.depth}\n\n` : ''}` + plan.concepts.map((k) =>
  `- [${k.done ? 'x' : ' '}] ${k.name}: ${k.why}${k.pages ? ` (pages: ${k.pages})` : ''}${k.after?.length ? ` (builds on: ${k.after.map((i) => plan.concepts[i].name).join('; ')})` : ''}` +
  `${k.known ? ' (already known)' : k.skipped ? ' (skipped)' : ''}`).join('\n') + '\n' +
  (plan.left?.length ? `\n## Left out\n\n${plan.left.map((k) => `- ${k.name}: ${k.why}`).join('\n')}\n` : '') +
  (plan.reasons?.length ? `\n## Why\n\n${plan.reasons.map((r) => `- ${r}`).join('\n')}\n` : '');

// Tick concept i as learned or skipped: the only progress record (FR-8).
export function tick(g: { root: string; slug: string }, i: number, skipped = false): Plan {
  const plan = readPlan(g)!;
  plan.concepts[i] = { ...plan.concepts[i], done: true, skipped };
  writeFileSync(planFile(g), planMd(plan));
  return plan;
}
export const readPlan = (g: { root: string; slug: string }): Plan | undefined =>
  existsSync(planFile(g)) ? parsePlan(readFileSync(planFile(g), 'utf8'), readProbe(g)?.concepts) : undefined;

// What the plan's calls receive (prompts/plan.md "What the call receives").
async function planContext(c: Call): Promise<{ context: string; concepts: string[] }> {
  const probe = readProbe(c);
  if (!probe || probe.answers.length < probe.questions.length) throw new Error('The probe is not finished yet.');
  const results = probe.questions.map((q, i) => {
    const a = probe.answers[i];
    return { concept: q.concept, question: q.question, options: q.options, correct: q.answer,
      choice: a.choice === 'idk' ? "I don't know" : a.choice, right: a.right, confidence: a.confidence, reasoning: a.reasoning };
  });
  const title = openGoal(c.root, c.slug).goal.title;
  const context = `Goal: ${title}\nClarifying question: ${probe.clarifier.question}\n` +
    `Learner's answer: ${probe.clarifier.answer}\n${await files(c, `${title} ${probe.clarifier.answer} ${probe.concepts.join(' ')}`)}\n\n` +
    `Concept map, in order: ${probe.concepts.join('; ')}\n\nProbe results:\n${JSON.stringify(results, null, 2)}`;
  return { context, concepts: probe.concepts };
}

export async function writePlan(c: Call): Promise<Plan> {
  const { context, concepts } = await planContext(c);
  const reply = await ask({ cli: c.cli, prompt: section(join(c.prompts, 'plan.md'), 'Prompt'), context, light: true, onStep: c.onStep });
  const plan = parsePlan(reply, concepts);
  writeFileSync(planFile(c), planMd(plan));
  return plan;
}

// ---- review, before learning starts (plan.md "Review") ----
const reviewing = (g: { root: string; slug: string }) => {
  if (openGoal(g.root, g.slug).goal.phase !== 'plan') throw new Error('The plan can only change before learning starts.');
};

// The learner's typed change: one Change call rewrites the whole plan.
export async function changePlan(c: Call, request: string): Promise<Plan> {
  reviewing(c);
  const want = request.trim();
  if (!want) throw new Error('Say what to change.');
  addMessage(c.root, c.slug, 'learner', want);
  const { context, concepts } = await planContext(c);
  const reply = await ask({ cli: c.cli, prompt: section(join(c.prompts, 'plan.md'), 'Change'),
    context: `${context}\n\nThe plan as it stands:\n${planMd(readPlan(c)!)}\nWhat the learner asked to change: ${want}`, light: true, onStep: c.onStep });
  const plan = parsePlan(reply, concepts);
  writeFileSync(planFile(c), planMd(plan));
  addMessage(c.root, c.slug, 'tutor', `Done. Your plan now has ${plan.concepts.length} concepts. Anything else to change?`);
  return plan;
}

// Why each concept is in the path or left out, in the probe's own terms: the answer to
// the question on it. The plan starts from the probe's concept map, so names match closely;
// a concept is matched only when a question's concept holds most of its key words.
export function evidence(plan: Plan, probe: Pick<Probe, 'questions' | 'answers'>): Plan {
  return { ...plan, concepts: plan.concepts.map((k) => {
    const w = words(k.name);
    let best = -1, top = 0;
    probe.answers.forEach((_, i) => { const s = covers(w, words(probe.questions[i].concept)); if (s > top) { top = s; best = i; } });
    if (best < 0 || top < 0.6) return k;
    const { choice, confidence, right } = probe.answers[best];
    return { ...k, probe: { choice, confidence, right } };
  }) };
}

export const reviewAsk = 'Do you want to change or remove anything before you start? Type what to change.';

// The goal's next model call, if it is waiting on one; otherwise nothing.
export async function advance(c: Call): Promise<void> {
  const { goal, chat } = openGoal(c.root, c.slug);
  if (goal.phase !== 'probe') return;
  if (!chat.some((m) => m.role === 'tutor')) { addMessage(c.root, c.slug, 'tutor', await clarify(c)); return; }
  if (clarifier(c.root, c.slug).answer === undefined) return; // the learner answers the clarifier
  const probe = readProbe(c);
  if (!probe) { await writeProbe(c); return; }
  if (probe.answers.length < probe.questions.length) return; // the learner is answering
  const plan = existsSync(planFile(c)) ? readPlan(c)! : await writePlan(c);
  saveGoal(c.root, c.slug, { ...goal, phase: 'plan' });
  const known = (plan.left?.length ?? 0) + plan.concepts.filter((k) => k.known).length;
  addMessage(c.root, c.slug, 'tutor', `Your plan is ready: ${plan.concepts.length} concepts` +
    (known ? `, with ${known} you already know left out.` : '.') + ' ' + reviewAsk);
}
