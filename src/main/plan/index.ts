// Plan phase (FR-7, FR-8, AC-3), driven by the owner-agreed prompts/plan.md.
// One call turns the probe results into <goal>/plan.md: a checklist whose
// ticked boxes are the only record of progress. advance() runs whichever
// model call the goal is waiting on, so a crash or restart resumes there.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { ask } from '../cli/index.ts';
import { addMessage, openGoal, saveGoal } from '../storage/index.ts';
import { type Call, clarifier, clarify, files, readProbe, section, writeProbe } from '../probe/index.ts';

// known: ticked by the plan call; skipped: ticked when the learner skipped it in teaching.
export interface Concept { name: string; why: string; done: boolean; known: boolean; skipped: boolean }
export interface Plan { title: string; concepts: Concept[] }

const line = /^- \[( |x)\] (.+?): (.+)$/;

// Throws unless every line is the title or "- [ ] Name: why" / "- [x] Name: why".
export function parsePlan(md: string): Plan {
  const lines = md.replace(/^[\s\S]*?(?=^# Plan:)/m, '').replace(/```\s*$/, '').trim().split('\n');
  const title = lines[0]?.match(/^# Plan: (.+)$/)?.[1];
  const concepts: Concept[] = [];
  for (const l of lines.slice(1).map((l) => l.trim()).filter(Boolean)) {
    const m = l.match(line);
    if (!m) throw new Error(`The plan came back in the wrong shape ("${l}"). Try again.`);
    const tag = m[1] === 'x' ? m[3].match(/\s*\((already known|skipped)\)$/) : null;
    concepts.push({ name: m[2], why: tag ? m[3].slice(0, tag.index) : m[3], done: m[1] === 'x',
      known: tag?.[1] === 'already known', skipped: tag?.[1] === 'skipped' });
  }
  if (!title || !concepts.length) throw new Error('The plan came back in the wrong shape. Try again.');
  return { title, concepts };
}

const planFile = ({ root, slug }: { root: string; slug: string }) => join(root, slug, 'plan.md');
export const planMd = (plan: Plan) => `# Plan: ${plan.title}\n\n` + plan.concepts.map((k) =>
  `- [${k.done ? 'x' : ' '}] ${k.name}: ${k.why}${k.known ? ' (already known)' : k.skipped ? ' (skipped)' : ''}`).join('\n') + '\n';

// Tick concept i as learned or skipped: the only progress record (FR-8).
export function tick(g: { root: string; slug: string }, i: number, skipped = false): Plan {
  const plan = readPlan(g)!;
  plan.concepts[i] = { ...plan.concepts[i], done: true, skipped };
  writeFileSync(planFile(g), planMd(plan));
  return plan;
}
export const readPlan = (g: { root: string; slug: string }): Plan | undefined =>
  existsSync(planFile(g)) ? parsePlan(readFileSync(planFile(g), 'utf8')) : undefined;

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
  const plan = parsePlan(reply);
  writeFileSync(planFile(c), planMd(plan));
  return plan;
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
