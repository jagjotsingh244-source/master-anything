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
// depth: how far it sits under the goal (0 a main part of it, 1 a part of the concept above, at most 2).
export interface Concept { name: string; why: string; done: boolean; known: boolean; skipped: boolean; depth: number; probe?: Pick<Answer, 'choice' | 'confidence' | 'right'> }
export interface Plan { title: string; concepts: Concept[] }

const line = /^( *)- \[( |x)\] (.+?): (.+)$/;

// Throws unless every line is the title or "- [ ] Name: why" / "- [x] Name: why", indented two spaces
// for each level under the concept above it (a plan written before levels is all at the top).
// map: the probe's concept names. A name may hold ": " itself ("Attention: query, key and
// value"), so a line that starts with one of them, then ": ", keeps that whole name.
export function parsePlan(md: string, map: string[] = []): Plan {
  const lines = md.replace(/^[\s\S]*?(?=^# Plan:)/m, '').replace(/```\s*$/, '').trim().split('\n').map((l) => l.replace(/\s+$/, '').replace(/\t/g, '  '));
  const title = lines[0]?.match(/^# Plan: (.+)$/)?.[1];
  const concepts: Concept[] = [];
  for (const l of lines.slice(1).filter((l) => l.trim())) {
    const m = l.match(line);
    if (!m) throw new Error(`The plan came back in the wrong shape ("${l.trim()}"). Try again.`);
    const long = map.find((n) => n.length > m[3].length && `${m[3]}: ${m[4]}`.startsWith(n + ': '));
    const [name, why] = long ? [long, `${m[3]}: ${m[4]}`.slice(long.length + 2)] : [m[3], m[4]];
    const tag = m[2] === 'x' ? why.match(/\s*\((already known|skipped)\)$/) : null;
    // a level never jumps: a line can sit at most one under the line before it
    const depth = Math.min(Math.floor(m[1].length / 2), (concepts.at(-1)?.depth ?? -1) + 1, 2);
    concepts.push({ name, why: tag ? why.slice(0, tag.index) : why, done: m[2] === 'x',
      known: tag?.[1] === 'already known', skipped: tag?.[1] === 'skipped', depth });
  }
  if (!title || !concepts.length) throw new Error('The plan came back in the wrong shape. Try again.');
  return { title, concepts };
}

const planFile = ({ root, slug }: { root: string; slug: string }) => join(root, slug, 'plan.md');
export const planMd = (plan: Plan) => `# Plan: ${plan.title}\n\n` + plan.concepts.map((k) =>
  `${'  '.repeat(k.depth ?? 0)}- [${k.done ? 'x' : ' '}] ${k.name}: ${k.why}${k.known ? ' (already known)' : k.skipped ? ' (skipped)' : ''}`).join('\n') + '\n';

// Tick concept i as learned or skipped: the only progress record (FR-8).
export function tick(g: { root: string; slug: string }, i: number, skipped = false): Plan {
  const plan = readPlan(g)!;
  plan.concepts[i] = { ...plan.concepts[i], done: true, skipped };
  writeFileSync(planFile(g), planMd(plan));
  return plan;
}
export const readPlan = (g: { root: string; slug: string }): Plan | undefined =>
  existsSync(planFile(g)) ? parsePlan(readFileSync(planFile(g), 'utf8'), readProbe(g)?.concepts) : undefined;

export async function writePlan(c: Call): Promise<Plan> {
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
  const reply = await ask({ cli: c.cli, prompt: section(join(c.prompts, 'plan.md'), 'Prompt'), context });
  const plan = parsePlan(reply, probe.concepts);
  writeFileSync(planFile(c), planMd(plan));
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
  const known = plan.concepts.filter((k) => k.known).length;
  addMessage(c.root, c.slug, 'tutor', `Your plan is ready: ${plan.concepts.length} concepts` +
    (known ? `, ${known} of them already known.` : '.'));
}
