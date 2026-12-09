// Probe phase (FR-3 – FR-6, AC-2, AC-9), driven by the owner-agreed
// prompts/probe.md. Call 1 asks one clarifying question; call 2 writes the
// concept map and 5-10 questions into <goal>/probe.json, where answers are
// added one by one. The probe only measures: right or wrong, no explanation.
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { extname, join } from 'node:path';
import { ask, type Cli } from '../cli/index.ts';
import { openGoal, readJson, writeJson } from '../storage/index.ts';

export const letters = ['A', 'B', 'C', 'D'] as const;
export const confidences = ['Guessing', 'Unsure', 'Fairly sure', 'Certain'] as const;
type Letter = (typeof letters)[number];
export interface Question { concept: string; question: string; options: Record<Letter, string>; answer: Letter }
export interface Answer { choice: Letter | 'idk'; confidence: (typeof confidences)[number]; reasoning: string; right: boolean }
export interface Probe { clarifier: { question: string; answer: string }; concepts: string[]; questions: Question[]; answers: Answer[] }

// Files the app can turn into text for agy (DECISION-2f95e553).
export const readable = ['.md', '.markdown', '.txt', '.vtt', '.srt', '.pdf'];
const cap = 50_000; // characters per pasted file

// The text under one "## heading" of a prompt file, up to the next "## ".
export function section(file: string, heading: string): string {
  const md = readFileSync(file, 'utf8');
  const start = md.indexOf(`\n## ${heading}\n`);
  if (start < 0) throw new Error(`${file} has no "## ${heading}" section`);
  const body = md.slice(start + heading.length + 5);
  const end = body.search(/^## /m);
  return (end < 0 ? body : body.slice(0, end)).trim();
}

async function pdfText(file: string): Promise<string> {
  const { extractText, getDocumentProxy } = await import('unpdf');
  const { text } = await extractText(await getDocumentProxy(new Uint8Array(readFileSync(file))), { mergePages: true });
  return text;
}

// The files part of a call's context. claude and codex read the folder
// themselves; for agy the app pastes each file's text (DECISION-d65d2a60).
export async function files(folder: string, cli: Cli): Promise<string> {
  const names = existsSync(folder) ? readdirSync(folder).filter((n) => !n.startsWith('.')).sort() : [];
  if (!names.length) return 'Files: none';
  if (cli !== 'agy') return `Files (in the current folder, read them): ${names.join(', ')}`;
  const parts: string[] = [];
  for (const n of names) {
    const ext = extname(n).toLowerCase();
    if (!readable.includes(ext)) continue; // refused when added; skip anything else
    let text = ext === '.pdf' ? await pdfText(join(folder, n)) : readFileSync(join(folder, n), 'utf8');
    if (text.length > cap) text = text.slice(0, cap) + '\n[cut short]';
    parts.push(`### File: ${n}\n${text}`);
  }
  return `Files: ${names.join(', ')}\n\n${parts.join('\n\n')}`;
}

export interface Call { root: string; slug: string; cli: Cli; prompts: string }
const folder = ({ root, slug }: Call) => join(root, slug, 'resources');
export const probeFile = ({ root, slug }: { root: string; slug: string }) => join(root, slug, 'probe.json');

// The clarifier is the first tutor message; the learner's reply is the next one.
export function clarifier(root: string, slug: string) {
  const chat = openGoal(root, slug).chat;
  const q = chat.findIndex((m) => m.role === 'tutor');
  const a = chat.findIndex((m, i) => i > q && m.role === 'learner');
  return { question: chat[q]?.text, answer: q < 0 || a < 0 ? undefined : chat[a].text };
}

export async function clarify(c: Call): Promise<string> {
  const context = `Goal: ${openGoal(c.root, c.slug).goal.title}\n${await files(folder(c), c.cli)}`;
  const prompt = section(join(c.prompts, 'probe.md'), 'Call 1: Clarify');
  return ask({ cli: c.cli, prompt, context, folder: folder(c) });
}

// Throws unless the reply is exactly the agreed shape, so a bad reply never
// reaches the screen; the learner retries.
export function parseProbe(reply: string): Pick<Probe, 'concepts' | 'questions'> {
  let p;
  try { p = JSON.parse(reply.slice(reply.indexOf('{'), reply.lastIndexOf('}') + 1)); } catch { p = undefined; }
  const ok = Array.isArray(p?.concepts) && p.concepts.every((c: unknown) => typeof c === 'string' && c) &&
    Array.isArray(p.questions) && p.questions.length >= 5 && p.questions.length <= 10 &&
    p.questions.every((q: Question) => typeof q?.question === 'string' && q.question && p.concepts.includes(q.concept) &&
      letters.every((l) => typeof q.options?.[l] === 'string' && q.options[l]) && letters.includes(q.answer));
  if (!ok) throw new Error('The questions came back in the wrong shape. Try again.');
  return { concepts: p.concepts, questions: p.questions.map(({ concept, question, options, answer }: Question) =>
    ({ concept, question, options: { A: options.A, B: options.B, C: options.C, D: options.D }, answer })) };
}

export async function writeProbe(c: Call): Promise<Probe> {
  const { question, answer } = clarifier(c.root, c.slug);
  if (!question || answer === undefined) throw new Error('The clarifying question has no answer yet.');
  const context = `Goal: ${openGoal(c.root, c.slug).goal.title}\nClarifying question: ${question}\n` +
    `Learner's answer: ${answer}\n${await files(folder(c), c.cli)}`;
  const prompt = section(join(c.prompts, 'probe.md'), 'Call 2: Questions');
  const probe: Probe = { clarifier: { question, answer }, ...parseProbe(await ask({ cli: c.cli, prompt, context, folder: folder(c) })), answers: [] };
  writeJson(probeFile(c), probe);
  return probe;
}

export const readProbe = (g: { root: string; slug: string }): Probe | undefined =>
  existsSync(probeFile(g)) ? readJson(probeFile(g)) : undefined;

// Saves the answer to the next unanswered question (AC-2: reasoning may be
// empty only after "I don't know").
export function recordAnswer(root: string, slug: string, a: { choice: string; confidence: string; reasoning?: string }): Probe {
  const probe = readProbe({ root, slug });
  const q = probe?.questions[probe.answers.length];
  if (!probe || !q) throw new Error('There is no question waiting for an answer.');
  const choice = a.choice as Answer['choice'];
  const confidence = a.confidence as Answer['confidence'];
  if (choice !== 'idk' && !letters.includes(choice)) throw new Error('Pick an option or "I don\'t know".');
  if (!confidences.includes(confidence)) throw new Error('Set how sure you are.');
  const reasoning = String(a.reasoning ?? '').trim();
  if (choice !== 'idk' && !reasoning) throw new Error('Say why you picked it. One sentence is enough.');
  probe.answers.push({ choice, confidence, reasoning, right: choice === q.answer });
  writeJson(probeFile({ root, slug }), probe);
  return probe;
}
