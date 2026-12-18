// Side questions (FR-13c), driven by the owner-agreed prompts/aside.md. The "Ask about this"
// button under one of Orbit's messages opens a side window; each question there is one offline
// call. The side chat is kept apart from the lesson: it lives in <goal>/aside/<n>.json, keyed by
// the chat message's index n, and never reaches the chat, the plan, progress or Atlas.
import { existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { type Cli, ask } from '../cli/index.ts';
import { openGoal, readJson, writeJson } from '../storage/index.ts';
import { section } from '../probe/index.ts';
import { readPlan } from '../plan/index.ts';

type G = { root: string; slug: string };
export interface Turn { q: string; a: string }

const file = ({ root, slug }: G, at: number) => join(root, slug, 'aside', `${at}.json`);

export function sideChat(g: G, at: number): Turn[] {
  const f = file(g, at);
  return existsSync(f) ? readJson(f) as Turn[] : [];
}

// Only Orbit's messages in the plan, the stories and the lessons can be asked about:
// the opening quiz and TeachBack test the learner.
export function askable(g: G, at: number): boolean {
  const m = openGoal(g.root, g.slug).chat[at];
  return !!m && m.role === 'tutor' && (m.phase === 'plan' || m.phase === 'teach');
}

export function context(g: G, at: number, question: string): string {
  const { goal, chat } = openGoal(g.root, g.slug);
  const m = chat[at];
  const concept = m.concept === undefined ? undefined : readPlan(g)?.concepts[m.concept];
  const before = sideChat(g, at);
  return [
    `Goal: ${goal.title}`,
    concept ? `Concept: ${concept.name} (concept ${m.concept! + 1})` : `This message is from the plan, before learning starts.`,
    `The message:\n${m.text}`,
    before.length ? `Side chat about it so far:\n${before.map((t) => `Learner: ${t.q}\nYou: ${t.a}`).join('\n\n')}` : '',
    `The learner's side question:\n${question}`,
  ].filter(Boolean).join('\n\n');
}

export async function sideAsk(c: G & { cli: Cli; prompts: string; onText?: (t: string) => void }, at: number, question: string): Promise<Turn[]> {
  const q = question.trim();
  if (!q) throw new Error('Type a question first.');
  if (!askable(c, at)) throw new Error("This message can't be asked about.");
  const a = (await ask({ cli: c.cli, prompt: section(join(c.prompts, 'aside.md'), 'Side question'), context: context(c, at, q), onText: c.onText })).trim();
  const turns = [...sideChat(c, at), { q, a }];
  mkdirSync(join(c.root, c.slug, 'aside'), { recursive: true });
  writeJson(file(c, at), turns);
  return turns;
}
