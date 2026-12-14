// Teach phase (FR-9 – FR-12, FR-14, AC-4, AC-5), in two stages agreed with the
// owner (DECISION-4ec04257, -65cc00df). prompts/story.md checks the concept's
// logic with an everyday story until the reasoning is right; then
// prompts/teach.md opens the technical lesson straight away and checks it with
// technical questions. Each reply is marked right, wrong, skip or none. The app
// owns the flow (DECISION-2a1e435c), read from the concept's chat: the first
// `right` ends the story stage, the next one ends the concept, and the next
// concept's story opens straight away.
// Each call gets only this concept's chat, plan progress and the passages from
// the learner's files that best match the concept (DECISION-5d1312c7, -b30df902).
import { createHash } from 'node:crypto';
import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { ask } from '../cli/index.ts';
import { addMessage, openGoal, saveGoal, type Message } from '../storage/index.ts';
import { type Call, clarifier, readProbe, section } from '../probe/index.ts';
import { type Plan, readPlan, tick } from '../plan/index.ts';
import { best, block, docs } from '../docs/index.ts';

type G = { root: string; slug: string };
export type Verdict = 'right' | 'wrong' | 'skip' | 'none';

// ---- teaching.md: the learner's lasting style preferences ----
const prefsFile = ({ root, slug }: G) => join(root, slug, 'teaching.md');
export const prefs = (g: G): string[] => existsSync(prefsFile(g))
  ? readFileSync(prefsFile(g), 'utf8').split('\n').filter((l) => l.startsWith('- ')).map((l) => l.slice(2)) : [];
function addPref(g: G, note: string) {
  if (!existsSync(prefsFile(g))) writeFileSync(prefsFile(g), '# How to teach me\n\n');
  appendFileSync(prefsFile(g), `- ${note.replace(/\s+/g, ' ').trim().slice(0, 120)}\n`); // a few words, per teach.md
}

// ---- where the learner is ----
export const current = (plan?: Plan) => plan ? plan.concepts.findIndex((k) => !k.done) : -1;
export const conceptChat = (chat: Message[], i: number) => chat.filter((m) => m.phase === 'teach' && m.concept === i);

// Where the story stage ended: the first reply marked right, or -1 while it goes on.
export const storyEnd = (mine: Message[]) => mine.findIndex((m) => m.role === 'tutor' && m.answer === 'right');

// Does the goal wait on a teach call? (no story yet, the story stage just
// ended so the lesson opens, or the learner has answered)
export function waiting(g: G): boolean {
  const { goal, chat } = openGoal(g.root, g.slug);
  const i = current(readPlan(g));
  if (goal.phase !== 'teach' || i < 0) return false;
  const mine = conceptChat(chat, i);
  return !mine.length || mine.at(-1)!.role === 'learner' || storyEnd(mine) === mine.length - 1;
}

// ---- the reply's hidden last lines ----
// Strips the trailing `Answer:` line, and a `Note:` line only when it sits
// below it (teach.md order), plus any code fence the model wrapped them in.
// Scanning stops at the Answer line, so a "Note that…" sentence in the body
// is never taken as a preference. No Answer line counts as `none`: the loop goes on.
export function parseReply(reply: string): { text: string; answer: Verdict; note?: string } {
  const lines = reply.trimEnd().split('\n');
  let note: string | undefined;
  for (let i = lines.length - 1; i >= 0; i--) {
    const l = lines[i].trim().replace(/\*\*/g, '');
    const a = l.match(/^Answer:\s*(right|wrong|skip|none)\.?$/i);
    if (a) {
      const text = lines.slice(0, i).join('\n').replace(/\n```\w*\s*$/, '').trim();
      return { text, answer: a[1].toLowerCase() as Verdict, note };
    }
    const n = l.match(/^Note:\s*(.+)$/);
    if (n && note === undefined) note = n[1].trim();
    else if (l !== '' && !/^```\w*$/.test(l)) break;
  }
  return { text: reply.trim(), answer: 'none' };
}

// ---- web images: saved once into <goal>/images (DECISION-b4cf24df) ----
const cap = 5 * 1024 * 1024;

// Only public internet hosts: never loopback, private, link-local or local names,
// so a web page cannot steer the app into fetching from the learner's network.
function privateIp(ip: string): boolean {
  if (isIP(ip) === 6) {
    const v = ip.toLowerCase();
    if (v.startsWith('::ffff:')) return privateIp(v.slice(7));
    return v === '::' || v === '::1' || /^f[cd]|^fe[89ab]/.test(v);
  }
  const [a, b] = ip.split('.').map(Number);
  return a === 0 || a === 10 || a === 127 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224;
}
export async function publicHost(host: string): Promise<boolean> {
  const h = host.replace(/^\[|\]$/g, '');
  if (/^localhost$|\.(localhost|local|internal|lan|home)$/i.test(h)) return false;
  if (isIP(h)) return !privateIp(h);
  try { return (await lookup(h, { all: true })).every((r) => !privateIp(r.address)); } catch { return false; }
}

// Reads at most cap bytes, then gives up, so a huge or endless response never fills memory.
async function capped(res: Response): Promise<Uint8Array> {
  const reader = res.body?.getReader();
  if (!reader) throw new Error('empty response');
  const parts: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > cap) { await reader.cancel(); throw new Error('too big'); }
    parts.push(value);
  }
  return Buffer.concat(parts);
}
function imageType(b: Uint8Array): string | undefined {
  const hex = Buffer.from(b.subarray(0, 12)).toString('hex');
  if (hex.startsWith('89504e470d0a1a0a')) return 'png';
  if (hex.startsWith('ffd8ff')) return 'jpg';
  if (hex.startsWith('474946383')) return 'gif';
  if (hex.startsWith('52494646') && hex.slice(16, 24) === '57454250') return 'webp';
}

export async function saveImage(url: string, dir: string, get: typeof fetch = fetch, isPublic = publicHost): Promise<string> {
  const signal = AbortSignal.timeout(20_000);
  let res: Response | undefined;
  for (let hop = 0; hop < 4; hop++) { // each redirect is checked like the first address
    const u = new URL(url);
    if (u.protocol !== 'https:') throw new Error('not https');
    if (!(await isPublic(u.hostname))) throw new Error('not a public host');
    res = await get(u, { redirect: 'manual', signal });
    const next = res.status >= 300 && res.status < 400 ? res.headers.get('location') : null;
    if (!next) break;
    url = new URL(next, u).toString();
    res = undefined;
  }
  if (!res?.ok) throw new Error(`bad response ${res?.status ?? 'too many redirects'}`);
  if (Number(res.headers.get('content-length') ?? 0) > cap) throw new Error('too big');
  const bytes = await capped(res);
  const type = imageType(bytes); // the bytes decide, not the server's label; never SVG
  if (!type) throw new Error('not a PNG, JPG, GIF or WebP image');
  const name = createHash('sha256').update(bytes).digest('hex').slice(0, 16) + '.' + type;
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, name), bytes);
  return name;
}

// `![caption](https://…)` + `Source: <page>` becomes `![caption](images/x.png "<page>")`.
// An image that cannot be saved is quietly left out; the text stands without it.
// One web image per reply (teach.md): any after the first are left out unfetched.
export async function localiseImages(text: string, dir: string, get: typeof fetch = fetch, isPublic = publicHost): Promise<string> {
  const found = /!\[([^\]\n]*)\]\(\s*<?(\S+?)>?\s*\)[ \t]*(?:\n[ \t]*Source:[ \t]*<?(\S+?)>?[ \t]*(?=\n|$))?/g;
  let out = '';
  let last = 0;
  let first = true;
  for (const m of text.matchAll(found)) {
    out += text.slice(last, m.index);
    last = m.index + m[0].length;
    if (!first) continue;
    first = false;
    try {
      const name = await saveImage(m[2], dir, get, isPublic);
      const source = m[3]?.replace(/^\[.*?\]\((.*)\)$/, '$1');
      out += `![${m[1]}](images/${name}${source && /^https:\/\//i.test(source) ? ` "${source.replace(/"/g, '%22')}"` : ''})`;
    } catch { /* left out */ }
  }
  return (out + text.slice(last)).replace(/\n{3,}/g, '\n\n').trim();
}

// ---- what each call receives (prompts/teach.md "What each call receives") ----
// stage: none for the story's Open; `story` for a story answer; `lesson` for the
// technical Open; `technical` for a technical answer.
export async function context(c: Call, i: number, stage?: 'story' | 'lesson' | 'technical'): Promise<string> {
  const { goal, chat } = openGoal(c.root, c.slug);
  const plan = readPlan(c)!;
  const k = plan.concepts[i];
  const status = (j: number) => j === i ? 'now' : plan.concepts[j].known ? 'already known'
    : plan.concepts[j].skipped ? 'skipped' : plan.concepts[j].done ? 'done' : 'to come';
  const cl = clarifier(c.root, c.slug);
  const probe = readProbe(c);
  const q = probe?.questions.findIndex((x) => x.concept.toLowerCase() === k.name.toLowerCase()) ?? -1;
  const a = q >= 0 ? probe!.answers[q] : undefined;
  const quiz = a ? JSON.stringify({ question: probe!.questions[q].question, options: probe!.questions[q].options,
    correct: probe!.questions[q].answer, choice: a.choice === 'idk' ? "I don't know" : a.choice, right: a.right,
    confidence: a.confidence, reasoning: a.reasoning }, null, 2) : 'none';
  const p = prefs(c);
  const passages = best((await docs(c)).passages, `${k.name} ${k.why}`);
  let out = `Goal: ${goal.title}\nClarifying question: ${cl.question}\nLearner's answer: ${cl.answer}\n\n` +
    `Plan:\n${plan.concepts.map((x, j) => `- ${x.name}: ${status(j)}`).join('\n')}\n\n` +
    `Concept now: ${k.name}: ${k.why}\n\nQuiz answer on this concept: ${quiz}\n\n` +
    `Teaching preferences:\n${p.length ? p.map((x) => `- ${x}`).join('\n') : 'none'}\n\n` +
    `Passages from the learner's files on this concept:\n${passages.length ? block(passages) : 'none'}`;
  if (!stage) return out;
  const mine = conceptChat(chat, i);
  const end = storyEnd(mine);
  const said = (ms: Message[]) => ms.map((m) => `${m.role === 'tutor' ? 'Tutor' : `Learner${m.sure ? ` (${m.sure.toLowerCase()})` : ''}`}: ${m.text}`).join('\n\n');
  out += `\n\nStory chat on this concept:\n${said(end < 0 ? mine : mine.slice(0, end + 1))}`;
  if (stage === 'technical') out += `\n\nTechnical chat on this concept so far:\n${said(mine.slice(end + 1))}`;
  if (stage === 'story') { // every second miss on the story brings a fresh one (story.md)
    const misses = mine.filter((m) => m.role === 'tutor' && m.answer === 'wrong').length;
    out += `\n\nIf the answer is wrong: ${misses % 2 ? 'new story' : 'twist'}`;
  }
  return out;
}

// ---- the flow ----
// plan -> teach, when the learner starts learning.
export function start(g: G): void {
  const { goal } = openGoal(g.root, g.slug);
  if (goal.phase === 'plan') saveGoal(g.root, g.slug, { ...goal, phase: 'teach' });
}

// The Skip concept button: tick the current concept as skipped.
export function skip(g: G): void {
  const i = current(readPlan(g));
  if (openGoal(g.root, g.slug).goal.phase === 'teach' && i >= 0) { tick(g, i, true); finishIfDone(g); }
}

function finishIfDone(g: G) {
  if (current(readPlan(g)) >= 0) return;
  const { goal } = openGoal(g.root, g.slug);
  saveGoal(g.root, g.slug, { ...goal, phase: 'final' }); // src/main/final takes it from here
  addMessage(g.root, g.slug, 'tutor', "That's every concept in your plan. Now a final challenge: a few real situations that use them together.");
}

// Runs the teach call the goal is waiting on, if any: the story, the lesson or one reply.
// Story calls are offline; the technical stage may use the web (teach.md).
export async function teach(c: Call): Promise<void> {
  if (!waiting(c)) return;
  const i = current(readPlan(c));
  const mine = conceptChat(openGoal(c.root, c.slug).chat, i);
  const story = join(c.prompts, 'story.md');
  const lesson = join(c.prompts, 'teach.md');
  const images = join(c.root, c.slug, 'images');
  if (!mine.length) {
    const text = await ask({ cli: c.cli, prompt: section(story, 'Open'), context: await context(c, i), onText: c.onText });
    addMessage(c.root, c.slug, 'tutor', parseReply(text).text, i);
    return;
  }
  const end = storyEnd(mine);
  if (end === mine.length - 1) {
    // The lesson's Open also gets Reply's rules for questions, words, files, visuals and the web,
    // since it is the reply that first teaches the concept.
    const reply = section(lesson, 'Reply');
    const prompt = `${section(lesson, 'Open')}\n\n${reply.slice(reply.indexOf('**Every technical question:**'))}`;
    const text = await ask({ cli: c.cli, prompt, context: await context(c, i, 'lesson'), web: true, onText: c.onText });
    addMessage(c.root, c.slug, 'tutor', await localiseImages(parseReply(text).text, images), i);
    return;
  }
  const technical = end >= 0;
  const r = parseReply(await ask({ cli: c.cli, prompt: section(technical ? lesson : story, 'Reply'),
    context: await context(c, i, technical ? 'technical' : 'story'), web: technical, onText: c.onText }));
  if (r.note && r.answer !== 'skip') addPref(c, r.note);
  const text = await localiseImages(r.text, images);
  const finished = r.answer === 'skip' || (r.answer === 'right' && technical);
  if (finished) tick(c, i, r.answer === 'skip'); // before the message: a crash between them never strands a finished concept
  addMessage(c.root, c.slug, 'tutor', text, i, r.answer);
  if (finished) finishIfDone(c);
}
