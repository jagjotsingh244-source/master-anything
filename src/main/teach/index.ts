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
// Parts (0.10, prompts/outline.md): when a concept starts, one outline call (alongside the story) lists what
// it must cover and splits its technical teaching into 1 to 4 parts, only where it has
// separate technical pieces. The concept has one story; then each part gets its own
// lesson. A right technical answer ends the part, and the concept is done after its last. Messages carry their part (none = part 0). Lessons get the
// concept's own pages first, up to about 30,000 characters.
import { createHash } from 'node:crypto';
import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { ask } from '../cli/index.ts';
import { addMessage, openGoal, saveGoal, type Message } from '../storage/index.ts';
import { type Call, clarifier, readProbe, section } from '../probe/index.ts';
import { type Plan, readPlan, tick } from '../plan/index.ts';
import { best, block, docs, type Figure, lessonPassages, lookFor, ofPages } from '../docs/index.ts';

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

// ---- parts (prompts/outline.md) ----
export interface Part { name: string; points: string[] }
const outlineFile = ({ root, slug }: G, i: number) => join(root, slug, 'outlines', `${i}.md`);
// "## Part 1: name" then "- point" lines; at most 4 parts (the rest's points join the last).
// A reply in another shape is one part, named for the concept, with any "- " lines as its points.
export function parseOutline(md: string, concept: string): Part[] {
  const parts: Part[] = [];
  for (const l of md.replace(/```\w*/g, '').split('\n').map((l) => l.trim())) {
    const h = l.match(/^#{1,4}\s*Part\s*\d+\s*[:.–-]\s*(.+)$/i);
    if (h) parts.push({ name: h[1].trim(), points: [] });
    else if (/^[-*] /.test(l)) (parts.at(-1) ?? (parts.push({ name: concept, points: [] }), parts[0])).points.push(l.slice(2).trim());
  }
  if (!parts.length) return [{ name: concept, points: [] }];
  while (parts.length > 4) parts.at(-2)!.points.push(...parts.pop()!.points);
  return parts;
}
// A concept begun before 0.10 has no outline: it is taught as one part, as it was.
export const readOutline = (g: G, i: number, concept: string): Part[] | undefined =>
  existsSync(outlineFile(g, i)) ? parseOutline(readFileSync(outlineFile(g, i), 'utf8'), concept) : undefined;

export const partOf = (m: Message) => m.part ?? 0;
// Each message's part: a tutor message says; a learner message belongs to the part of the reply it answers.
export const partsOf = (mine: Message[]) => {
  let p = 0;
  return mine.map((m) => (m.role === 'tutor' || m.part !== undefined ? (p = partOf(m)) : p));
};
// The part being taught and its chat; where the story ended (part 0 only: a concept has one story,
// and a later part starts at its lesson); whether the part's lesson got a right answer.
export function partNow(mine: Message[]) {
  const at = partsOf(mine);
  const p = mine.length ? Math.max(...at) : 0;
  const chat = mine.filter((_, j) => at[j] === p);
  const end = p ? -1 : storyEnd(chat);
  const technical = p > 0 || end >= 0;
  const done = technical && chat.slice(end + 1).some((m) => m.role === 'tutor' && m.answer === 'right');
  return { p, chat, end, technical, done };
}

// Does the goal wait on a teach call? (no outline or story yet, a part just ended so the
// next part's lesson opens, the story stage just ended so the lesson opens, or the learner has answered)
export function waiting(g: G): boolean {
  const { goal, chat } = openGoal(g.root, g.slug);
  const i = current(readPlan(g));
  if (goal.phase !== 'teach' || i < 0) return false;
  const { chat: mine, end, done } = partNow(conceptChat(chat, i));
  return done || !mine.length || mine.at(-1)!.role === 'learner' || (end >= 0 && end === mine.length - 1);
}

// For the window: the current concept's parts and which is being taught.
export function partsNow(g: G): { names: string[]; now: number } | undefined {
  const plan = readPlan(g);
  const i = current(plan);
  if (i < 0) return undefined;
  const parts = readOutline(g, i, plan!.concepts[i].name);
  if (!parts) return undefined;
  const { p, done } = partNow(conceptChat(openGoal(g.root, g.slug).chat, i));
  return { names: parts.map((x) => x.name), now: Math.min(done ? p + 1 : p, parts.length - 1) };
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

// ---- the learner's own diagrams ----
// A line "[figure: name]" becomes that figure's picture, captioned with its file and page.
// A name the app has no picture for is left out.
export function showFigures(text: string, figures: Figure[] = []): string {
  return text.replace(/^[ \t]*\[figure:\s*(.+?)\s*\][ \t]*$/gim, (_, name: string) => {
    const f = figures.find((x) => x.name.toLowerCase() === name.toLowerCase());
    return f ? `![Your diagram: ${f.name.replace(/[[\]]/g, '')} · ${f.file}${f.where ? `, ${f.where}` : ''}](images/${f.image})` : '';
  }).replace(/\n{3,}/g, '\n\n').trim();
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
  const all = conceptChat(chat, i);
  const parts = readOutline(c, i, k.name);
  const { p: n, done } = partNow(all);
  const at = !stage ? 0 : stage === 'lesson' && done ? n + 1 : n; // a lesson's Open after a part's right answer starts the next part
  const part = stage === 'lesson' || stage === 'technical' ? parts?.[at] : undefined; // the story covers the whole concept
  // Pages go only where they are used (0.10.1): the lesson's Open teaches from the concept's pages, up to
  // about 30,000 characters; a technical reply gets the best 6,000 for its part, mostly from those pages; the
  // story's Open gets 4,000 to find an everyday situation in; a story reply, in everyday words, gets none.
  const pool = (await docs(c)).passages;
  const query = `${k.name} ${k.why} ${part ? `${part.name} ${part.points.join(' ')}` : ''}`;
  const own = ofPages(pool, k.pages);
  const passages = stage === 'story' ? [] : stage === 'lesson' ? lessonPassages(pool, k.pages, query)
    : stage === 'technical' ? best(own.length ? own : pool, query, 6_000) : lessonPassages(pool, k.pages, query, 4_000);
  const heading = stage === 'technical' ? `Passages from the learner's files that best match this ${part ? 'part' : 'concept'}`
    : "Passages from the learner's files on this concept, its own pages first";
  let out = `Goal: ${goal.title}\nClarifying question: ${cl.question}\nLearner's answer: ${cl.answer}\n\n` +
    `Plan:\n${plan.concepts.map((x, j) => `- ${x.name}: ${status(j)}`).join('\n')}\n\n` +
    (plan.left?.length ? `Already known, so left out of the plan: ${plan.left.map((x) => x.name).join('; ')}\n\n` : '') +
    (plan.depth ? `Depth: ${plan.depth}\n\n` : '') +
    `Concept now: ${k.name}: ${k.why}\n\n` +
    (parts && part ? `Part now: part ${at + 1} of ${parts.length}: ${part.name}\nPoints to cover in this part:\n` +
      `${part.points.length ? part.points.map((x) => `- ${x}`).join('\n') : 'none listed'}\n` +
      `Parts before it: ${at ? parts.slice(0, at).map((x, j) => `part ${j + 1}: ${x.name} (learned)`).join('; ') : 'none'}\n\n` : '') +
    `Quiz answer on this concept: ${quiz}\n\n` +
    (stage === 'lesson' || stage === 'technical' ? earlier(c, plan, chat, i) : '') +
    `Teaching preferences:\n${p.length ? p.map((x) => `- ${x}`).join('\n') : 'none'}\n\n` +
    (stage === 'story' ? '' : `${heading}:\n${passages.length ? block(passages) : 'none'}`);
  out = out.trimEnd();
  if (!stage) return out;
  const ps = partsOf(all);
  const first = all.filter((_, j) => ps[j] === 0); // the concept's one story is in part 0
  const end = storyEnd(first);
  const story = end < 0 ? first : first.slice(0, end + 1);
  const said = (ms: Message[]) => ms.map((m) => `${m.role === 'tutor' ? 'Tutor' : `Learner${m.sure ? ` (${m.sure.toLowerCase()})` : ''}`}: ${m.text}`).join('\n\n');
  out += `\n\nStory chat on this concept:\n${said(story)}`;
  if (stage === 'technical') {
    const mine = n ? all.filter((_, j) => ps[j] === n) : first.slice(end + 1);
    out += `\n\nTechnical chat on this ${parts && parts.length > 1 ? 'part' : 'concept'} so far:\n${said(mine)}`;
  }
  if (stage === 'story') { // every second miss on the story brings a fresh one (story.md)
    const misses = story.filter((m) => m.role === 'tutor' && m.answer === 'wrong').length;
    out += `\n\nIf the answer is wrong: ${misses % 2 ? 'new story' : 'twist'}`;
  }
  return out;
}

// Earlier concepts a technical question may bring back (teach.md "Earlier concepts"): the plan's concepts
// before this one, taught or skipped, that it builds on or the learner was unsure or wrong on; those it
// builds on first, then the weakest. At most five. Empty when there are none.
function earlier(c: Call, plan: Plan, chat: Message[], i: number): string {
  const probe = readProbe(c);
  const rows = plan.concepts.slice(0, i).flatMap((k, j) => {
    if (k.known || !k.done) return [];
    const q = probe?.questions.findIndex((x) => x.concept.toLowerCase() === k.name.toLowerCase()) ?? -1;
    const a = q >= 0 ? probe!.answers[q] : undefined;
    const mine = conceptChat(chat, j);
    const why = [
      plan.concepts[i].after.includes(j) && 'this concept builds on it',
      k.skipped && 'skipped',
      mine.some((m) => m.role === 'tutor' && m.answer === 'wrong') && 'teaching needed corrections',
      mine.some((m) => m.role === 'learner' && (m.sure === 'Guessing' || m.sure === 'Unsure')) && 'the learner was unsure',
      a && (!a.right || a.confidence === 'Guessing' || a.confidence === 'Unsure') && 'the opening quiz showed a gap',
    ].filter(Boolean) as string[];
    return why.length ? [{ j, why, on: plan.concepts[i].after.includes(j) }] : [];
  }).sort((x, y) => Number(y.on) - Number(x.on) || y.why.length - x.why.length).slice(0, 5);
  return rows.length ? `Earlier concepts a question may bring back:\n${rows.map((r) => `- ${plan.concepts[r.j].name} (concept ${r.j + 1}): ${r.why.join('; ')}`).join('\n')}\n\n` : '';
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
  saveGoal(g.root, g.slug, { ...goal, phase: 'teachback' }); // src/main/teachback takes it from here
  addMessage(g.root, g.slug, 'tutor', "That's every concept in your plan. Now TeachBack: you teach it all to a curious beginner.");
}

// The outline call's context (prompts/outline.md "What the call receives").
async function outlineContext(c: Call, i: number): Promise<string> {
  const { goal } = openGoal(c.root, c.slug);
  const plan = readPlan(c)!;
  const k = plan.concepts[i];
  const cl = clarifier(c.root, c.slug);
  const passages = lessonPassages((await docs(c)).passages, k.pages, `${k.name} ${k.why}`);
  return `Goal: ${goal.title}\nClarifying question: ${cl.question}\nLearner's answer: ${cl.answer}\n\n` +
    `Depth: ${plan.depth ?? 'not given: go as deep as the goal needs'}\n\nConcept: ${k.name}: ${k.why}\n\n` +
    `Pages from the learner's files on this concept, its own pages first:\n${passages.length ? block(passages) : 'none'}`;
}

// The concept's outline (prompts/outline.md), once: a call already running is waited on, not repeated.
const outlining = new Map<string, Promise<void>>();
function outline(c: Call, i: number): Promise<void> {
  const file = outlineFile(c, i);
  if (existsSync(file)) return Promise.resolve();
  let run = outlining.get(file);
  if (!run) {
    run = (async () => {
      await lookFor(c, readPlan(c)!.concepts[i].pages).catch(() => {}); // the pictures on its pages, read first
      const reply = await ask({ cli: c.cli, prompt: section(join(c.prompts, 'outline.md'), 'Prompt'), context: await outlineContext(c, i), light: true });
      mkdirSync(join(c.root, c.slug, 'outlines'), { recursive: true });
      writeFileSync(file, reply.trim() + '\n');
    })().finally(() => outlining.delete(file));
    outlining.set(file, run);
  }
  return run;
}

// Every outline still being written, for the tests.
export const outlinesDone = () => Promise.allSettled([...outlining.values()]).then(() => {});

// Runs the teach call the goal is waiting on, if any: the outline and the concept's story, a
// part's lesson, or one reply. Story and outline calls are offline; the technical
// stage may use the web (teach.md).
export async function teach(c: Call): Promise<void> {
  if (!waiting(c)) return;
  const i = current(readPlan(c));
  const k = readPlan(c)!.concepts[i];
  const all = conceptChat(openGoal(c.root, c.slug).chat, i);
  const { p, chat: mine, end, technical, done } = partNow(all);
  // The outline is only needed by the first lesson, so it is written while the story is: the
  // learner waits for one call, not two. A failed one is tried again before that lesson.
  if (!all.length) outline(c, i).catch(() => {});
  else if (!done && p === 0 && end === mine.length - 1) await outline(c, i);
  const parts = readOutline(c, i, k.name);
  const last = (parts?.length ?? 1) - 1;
  const story = join(c.prompts, 'story.md');
  const lesson = join(c.prompts, 'teach.md');
  const images = join(c.root, c.slug, 'images');
  const figures = async (text: string) => showFigures(await localiseImages(text, images), (await docs(c)).figures);
  if (!mine.length) { // the concept's one story
    const text = await ask({ cli: c.cli, prompt: section(story, 'Open'), context: await context(c, i), onText: c.onText, onStep: c.onStep });
    addMessage(c.root, c.slug, 'tutor', await figures(parseReply(text).text), i);
    return;
  }
  if (done || end === mine.length - 1) { // the first part's lesson, after the story, or the next part's
    const next = readPlan(c)!.concepts.findIndex((x, j) => j > i && !x.done);
    if (next >= 0) lookFor(c, readPlan(c)!.concepts[next].pages).catch(() => {}); // ready by the time it is taught
    // The lesson's Open also gets Reply's rules for questions, words, files, visuals and the web,
    // since it is the reply that first teaches the concept.
    const reply = section(lesson, 'Reply');
    const prompt = `${section(lesson, 'Open')}\n\n${reply.slice(reply.indexOf('**Every technical question:**'))}`;
    const text = await ask({ cli: c.cli, prompt, context: await context(c, i, 'lesson'), web: true, onText: c.onText, onStep: c.onStep });
    addMessage(c.root, c.slug, 'tutor', await figures(parseReply(text).text), i, undefined, undefined, undefined, done ? p + 1 : p);
    return;
  }
  const r = parseReply(await ask({ cli: c.cli, prompt: section(technical ? lesson : story, 'Reply'),
    context: await context(c, i, technical ? 'technical' : 'story'), onText: c.onText, onStep: c.onStep })); // replies stay offline (0.10.1)
  if (r.note && r.answer !== 'skip') addPref(c, r.note);
  const text = await figures(r.text);
  const finished = r.answer === 'skip' || (r.answer === 'right' && technical && p >= last);
  if (finished) tick(c, i, r.answer === 'skip'); // before the message: a crash between them never strands a finished concept
  addMessage(c.root, c.slug, 'tutor', text, i, r.answer, undefined, undefined, p);
  if (finished) finishIfDone(c);
}
