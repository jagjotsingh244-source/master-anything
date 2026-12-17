// Learner files (FR-4, FR-14, AC-9, DECISION-b30df902). The app reads them
// itself, the same way for every CLI; no CLI opens a file. Each file's text
// is extracted once, in the background from the moment the goal is created,
// split into passages of about 1,000 characters headed with the file and its
// page (PDF) or nearest heading (Markdown), and saved in <goal>/docs.json.
// Calls get passages picked with a BM25 keyword search (prompts/probe.md,
// "Learner files").
// Pictures and handwriting (0.10): PDF pages with pictures or little text, and
// photos (PNG, JPG), are looked at once each through the learner's CLI
// (prompts/look.md), after the text is read, so calls never wait on them.
// Adding the files is the learner's permission: there is no extra question.
// What a look reads becomes passages with its page; each diagram it finds is
// cut out into <goal>/images, so a lesson can show it ([figure: name]).
import { createHash } from 'node:crypto';
import { closeSync, existsSync, mkdirSync, openSync, readFileSync, readSync, readdirSync, writeFileSync } from 'node:fs';
import { extname, join } from 'node:path';
import { readJson, writeJson } from '../storage/index.ts';

type G = { root: string; slug: string };
export interface Passage { file: string; where: string; text: string }
// A diagram cut out of a page: its name (as the look named it), where it is, and its picture in <goal>/images.
export interface Figure { name: string; file: string; where: string; image: string }
// A page to look at: a PDF page, or a whole picture file (no page). later: the page has text and
// pictures, so it is looked at only when a concept that names it is taught (lookFor), never up front.
export interface Page { file: string; page?: number; later?: true }
// files: what was read, to spot a changed folder; empty: files with no text to use.
// toLook: pages still to be looked at; notLooked: why looking stopped, for the window.
export interface Docs { files: string[]; empty: string[]; passages: Passage[]; figures?: Figure[]; toLook?: Page[]; notLooked?: string }

// How the app looks at pages, set by src/main (a hidden window draws PDF pages; the
// learner's CLI reads them). Unset, as in most tests, pages wait unlooked.
export interface Eyes {
  render(pdf: Uint8Array, page: number): Promise<Uint8Array>; // the page as a PNG
  look(png: string): Promise<string>; // prompts/look.md on the PNG at this path; throws when the CLI can't
  crop(png: Uint8Array, box: number[]): Uint8Array; // box: left, top, width, height in percent
}
let eyes: Eyes | undefined;
export const setEyes = (e?: Eyes) => { eyes = e; };
export const maxLooks = 40; // pages with no text looked at up front, per goal: a scanned book is read this far, and the window says so

const size = 1000; // characters per passage

// ---- which files count (FR-4): PDFs and UTF-8 text, decided by the bytes, not the name ----
// `cut`: more bytes follow, so a character split at the end is not an error.
function kind(b: Uint8Array, cut = false): 'pdf' | 'image' | 'text' | undefined {
  if (Buffer.from(b.subarray(0, 5)).toString('latin1') === '%PDF-') return 'pdf';
  const hex = Buffer.from(b.subarray(0, 8)).toString('hex');
  if (hex === '89504e470d0a1a0a' || hex.startsWith('ffd8ff')) return 'image'; // PNG, JPG
  if (b.includes(0)) return undefined; // binary, or UTF-16
  try { new TextDecoder('utf-8', { fatal: true }).decode(b, { stream: cut }); return 'text'; } catch { return undefined; }
}
// Checked when files are added, on the first 64 KB only, so a big file is not read twice.
export function readable(file: string): boolean {
  const fd = openSync(file, 'r');
  try {
    const b = Buffer.alloc(65_536);
    const n = readSync(fd, b);
    return kind(b.subarray(0, n), n === b.length) !== undefined;
  } finally { closeSync(fd); }
}

// ---- extraction ----
// Which PDF pages to look at: little text (scanned, handwritten, drawn) or a tenth or more in pictures.
export const needsLook = (p: { textLength: number; imageCoverage: number }) => p.textLength < 50 || p.imageCoverage >= 0.1;

// A file's text in sections: one per PDF page or Markdown heading, else one; and the pages to look at.
async function sections(file: string): Promise<{ where: string; text: string }[] & { look?: (number | undefined)[] }> {
  const bytes = readFileSync(file);
  const k = kind(bytes);
  if (k === 'image') return Object.assign([], { look: [undefined] });
  if (k === 'pdf') {
    const { extractText, getDocumentProxy, inspectPages } = await import('unpdf');
    const pdf = await getDocumentProxy(new Uint8Array(bytes));
    const { text } = await extractText(pdf, { mergePages: false });
    let look: number[] = [];
    try { look = (await inspectPages(pdf)).pages.flatMap((p, i) => (needsLook(p) ? [i + 1] : [])); } catch { /* text only */ }
    return Object.assign(text.map((t, i) => ({ where: `page ${i + 1}`, text: t })), { look });
  }
  if (!k) return [];
  const text = new TextDecoder().decode(bytes);
  const ext = extname(file).toLowerCase();
  if (ext === '.vtt' || ext === '.srt') { // cue numbers, timings and the WEBVTT line are not words anyone said
    const said = text.split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !/^(WEBVTT\b.*|\d+|\S*\d:\d\d\S*\s*-->.*)$/.test(l));
    return [{ where: '', text: said.join(' ') }];
  }
  if (!['.md', '.markdown', '.mdx'].includes(ext)) return [{ where: '', text }];
  const out = [{ where: '', text: '' }];
  let fence = false; // a "# comment" inside a code block is not a heading
  for (const l of text.split(/\r?\n/)) {
    if (/^\s*(```|~~~)/.test(l)) fence = !fence;
    const h = fence ? null : l.match(/^#{1,6}\s+(.+?)\s*#*\s*$/);
    if (h) out.push({ where: h[1], text: '' });
    else out.at(-1)!.text += l + '\n';
  }
  return out;
}

// Paragraphs, then sentences, then hard cuts, packed into passages of about `size` characters.
const cut = new RegExp(`[\\s\\S]{1,${size}}`, 'g');
export function pack(text: string): string[] {
  const units = text.split(/(?<=\n[ \t]*\n)/).flatMap((p) => p.length <= size ? [p]
    : (p.match(/[^.!?]*[.!?]+\s*|[^.!?]+/g) ?? []).flatMap((s) => s.match(cut) ?? []));
  const out: string[] = [];
  let cur = '';
  for (const u of units) {
    if (cur.trim() && cur.length + u.length > size) { out.push(cur.trim()); cur = ''; }
    cur += u;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}

const docsFile = ({ root, slug }: G) => join(root, slug, 'docs.json');
export function fileNames({ root, slug }: G): string[] {
  const dir = join(root, slug, 'resources');
  return existsSync(dir) ? readdirSync(dir).filter((n) => !n.startsWith('.')).sort() : [];
}

async function extract(g: G, files: string[]): Promise<Docs> {
  const d: Docs = { files, empty: [], passages: [], figures: [], toLook: [] };
  for (const file of files) {
    let found: Passage[] = [];
    let look: (number | undefined)[] = [];
    let s: Awaited<ReturnType<typeof sections>> = [];
    try {
      s = await sections(join(g.root, g.slug, 'resources', file));
      found = s.flatMap((x) => pack(x.text).map((text) => ({ file, where: x.where, text })));
      look = s.look ?? [];
    } catch { /* a broken file: reported like one with no text */ }
    if (!found.length && !look.length) d.empty.push(file);
    d.passages.push(...found);
    // A page with its own text waits for the concept that names it; one without is read now, or the probe and plan would miss it.
    const texty = (page?: number) => !!page && (s[page - 1]?.text.trim().length ?? 0) >= 50;
    d.toLook!.push(...look.map((page): Page => (page ? { file, page, ...(texty(page) ? { later: true as const } : {}) } : { file })));
  }
  const now = d.toLook!.filter((p) => !p.later);
  if (now.length > maxLooks) {
    d.notLooked = `Orbit looks at up to ${maxLooks} pages of handwriting or scans per goal; ${now.length - maxLooks} more were left out.`;
    const keep = new Set(now.slice(0, maxLooks));
    d.toLook = d.toLook!.filter((p) => p.later || keep.has(p));
  }
  writeJson(docsFile(g), d);
  return d;
}

// ---- looking at pages ----
// The look's reply: the text to keep (Box lines out, figure headings as "Figure: name") and each figure's box.
export function parseLook(reply: string): { text: string; figures: { name: string; box?: number[] }[] } {
  const figures: { name: string; box?: number[] }[] = [];
  const out: string[] = [];
  for (const l of reply.replace(/^```\w*\n|\n```\s*$/g, '').split('\n')) {
    const h = l.match(/^#{1,6}\s*Figure:\s*(.+?)\s*$/i);
    if (h) { figures.push({ name: h[1] }); out.push(`Figure: ${h[1]}`); continue; }
    const b = l.match(/^\s*\**Box:?\**:?\s*([\d.]+)%?\s*,\s*([\d.]+)%?\s*,\s*([\d.]+)%?\s*,\s*([\d.]+)%?/i);
    if (b) { if (figures.length) figures.at(-1)!.box = b.slice(1, 5).map(Number); continue; }
    out.push(l);
  }
  return { text: out.join('\n').replace(/\n{3,}/g, '\n\n').trim(), figures };
}

const same = (a: Page, b: Page) => a.file === b.file && a.page === b.page;
const looking = new Map<string, Promise<void>>();

// Looks at each waiting page in turn, saving after each, so a restart picks up where it stopped.
// A look the CLI can't make (agy takes no pictures) stops the run and says why, for the window.
async function lookAll(g: G): Promise<void> {
  for (;;) {
    const d: Docs = readJson(docsFile(g));
    const p = d.toLook?.find((x) => !x.later);
    if (!p || !eyes) return;
    const where = p.page ? `page ${p.page}` : '';
    let found: { text: string; figures: { name: string; box?: number[] }[] };
    let png: Uint8Array;
    try {
      const bytes = readFileSync(join(g.root, g.slug, 'resources', p.file));
      png = p.page ? await eyes.render(new Uint8Array(bytes), p.page) : new Uint8Array(bytes);
      const hash = createHash('sha256').update(png).digest('hex').slice(0, 16);
      const dir = join(g.root, g.slug, 'looks');
      mkdirSync(dir, { recursive: true });
      const seen = join(dir, `${hash}.md`); // the same page added again is not looked at twice
      if (!existsSync(seen)) {
        const ext = Buffer.from(png.subarray(0, 3)).toString('hex') === 'ffd8ff' ? 'jpg' : 'png';
        const pic = join(dir, `${hash}.${ext}`);
        writeFileSync(pic, png);
        writeFileSync(seen, await eyes.look(pic));
      }
      found = parseLook(readFileSync(seen, 'utf8'));
    } catch (e) {
      const now: Docs = readJson(docsFile(g));
      writeJson(docsFile(g), { ...now, notLooked: `Orbit read the text only of ${now.toLook?.length ?? 0} pages with pictures or handwriting: ${(e as Error).message}` });
      return;
    }
    const figures: Figure[] = [];
    for (const f of found.figures) {
      if (!f.box || f.box.some((n) => !(n >= 0 && n <= 100)) || f.box[2] < 2 || f.box[3] < 2) continue;
      try {
        const [l, t, w, h] = f.box; // 2% more on each side: the model's boxes run tight
        const cut = eyes.crop(png, [Math.max(0, l - 2), Math.max(0, t - 2), Math.min(100 - Math.max(0, l - 2), w + 4), Math.min(100 - Math.max(0, t - 2), h + 4)]);
        const image = createHash('sha256').update(cut).digest('hex').slice(0, 16) + '.png';
        mkdirSync(join(g.root, g.slug, 'images'), { recursive: true });
        writeFileSync(join(g.root, g.slug, 'images', image), cut);
        figures.push({ name: f.name, file: p.file, where, image });
      } catch { /* described, not shown */ }
    }
    const now: Docs = readJson(docsFile(g));
    if (!now.toLook?.some((x) => same(x, p))) continue; // the files changed meanwhile: this page is no longer wanted
    const names = new Set((now.figures ?? []).map((f) => f.name.toLowerCase()));
    for (const f of figures) { // names stay unique in the goal, so [figure: name] finds one picture
      if (names.has(f.name.toLowerCase())) f.name = `${f.name} (${p.file}${where ? `, ${where}` : ''})`;
      names.add(f.name.toLowerCase());
    }
    const read = pack(found.text).map((text) => ({ file: p.file, where, text }));
    // before the first passage of a later page or a later file, so file order holds
    const page = (x: Passage) => Number(x.where.match(/^page (\d+)$/)?.[1] ?? 0);
    const later = (x: Passage) => now.files.indexOf(x.file) > now.files.indexOf(p.file) || (x.file === p.file && !!p.page && page(x) > p.page);
    const at = now.passages.some(later) ? now.passages.findIndex(later) : now.passages.length;
    now.passages.splice(at, 0, ...read);
    if (read.length) now.empty = now.empty.filter((f) => f !== p.file);
    writeJson(docsFile(g), { ...now, figures: [...(now.figures ?? []), ...figures], toLook: now.toLook.filter((x) => !same(x, p)) });
  }
}
function startLooking(g: G) {
  const key = join(g.root, g.slug);
  if (!eyes || looking.has(key)) return;
  looking.set(key, lookAll(g).catch(() => {}).finally(() => looking.delete(key)));
}
// For tests and the window: the run looking at this goal's pages, if any.
export const lookingNow = (g: G) => looking.get(join(g.root, g.slug));

// A concept is about to be taught: look at the pictures on its pages (its plan line's `(pages: …)`),
// and wait for that. Pages no concept names are never looked at.
export async function lookFor(g: G, pages: string | undefined): Promise<void> {
  if (!pages || !existsSync(docsFile(g))) return;
  const d: Docs = readJson(docsFile(g));
  const named = pageTest(d.files, pages);
  if (!d.toLook?.some((p) => p.later && named(p.file, p.page ? `page ${p.page}` : ''))) return lookingNow(g);
  writeJson(docsFile(g), { ...d, toLook: d.toLook.map((p) => (p.later && named(p.file, p.page ? `page ${p.page}` : '') ? { file: p.file, page: p.page } : p)) });
  await lookingNow(g); // a run already going picks the pages up before it ends
  startLooking(g);
  return lookingNow(g);
}

// The goal's passages. The first call (when the goal is created) starts the
// extraction; later calls wait on that same run, or read docs.json.
const running = new Map<string, Promise<Docs>>();
export function docs(g: G): Promise<Docs> {
  const key = join(g.root, g.slug);
  const files = fileNames(g);
  if (!running.has(key) && existsSync(docsFile(g))) {
    const d: Docs = readJson(docsFile(g));
    // docs.json from before 0.10 has no toLook: read again once, to find the pages to look at
    if (d.files.join('\n') === files.join('\n') && d.toLook) {
      if (d.toLook?.length) startLooking(g);
      return Promise.resolve(d);
    }
  }
  if (!running.has(key)) running.set(key, extract(g, files).finally(() => running.delete(key)).then((d) => { startLooking(g); return d; }));
  return running.get(key)!;
}
export const reading = (g: G) => running.has(join(g.root, g.slug));

// For the window: the goal's files, those with no text to use, whether they are still being read,
// how many pages wait to be looked at, and why looking stopped.
export function filesNow(g: G): { names: string[]; empty: string[]; reading: boolean; looking: number; notLooked?: string } {
  const names = fileNames(g);
  const d: Docs | undefined = existsSync(docsFile(g)) ? readJson(docsFile(g)) : undefined;
  return { names, empty: d?.empty.filter((f) => names.includes(f) && !d.toLook?.some((p) => p.file === f)) ?? [], reading: reading(g),
    looking: looking.has(join(g.root, g.slug)) ? d?.toLook?.filter((p) => !p.later).length ?? 0 : 0, ...(d?.notLooked ? { notLooked: d.notLooked } : {}) };
}

// ---- picking passages ----
// ponytail: a trailing "s" is the only stemming (pods = pod); add a real stemmer if matches miss.
const words = (s: string) => (s.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [])
  .map((w) => (w.length > 3 && w.endsWith('s') && !w.endsWith('ss') ? w.slice(0, -1) : w));

// BM25 (k1 1.2, b 0.75): how well each passage, heading included, matches the query.
export function rank(ps: Passage[], query: string): number[] {
  const docs = ps.map((p) => words(`${p.where} ${p.text}`));
  const avg = docs.reduce((s, d) => s + d.length, 0) / (docs.length || 1);
  const q = [...new Set(words(query))];
  const idf = new Map(q.map((w) => {
    const n = docs.filter((d) => d.includes(w)).length;
    return [w, Math.log(1 + (docs.length - n + 0.5) / (n + 0.5))];
  }));
  return docs.map((d) => {
    const tf = new Map<string, number>();
    for (const w of d) tf.set(w, (tf.get(w) ?? 0) + 1);
    return q.reduce((s, w) => {
      const f = tf.get(w) ?? 0;
      return s + idf.get(w)! * (f * 2.2) / (f + 1.2 * (0.25 + 0.75 * d.length / (avg || 1)));
    }, 0);
  });
}

// Probe questions and plan: every passage when they fit in the budget;
// otherwise the best match from each stretch of each file, in file order.
// ponytail: at least one passage per file, so a hundred tiny files can pass the budget.
export function spread(ps: Passage[], query: string, budget = 40_000): Passage[] {
  const total = ps.reduce((s, p) => s + p.text.length, 0);
  if (total <= budget) return ps;
  const fit = Math.max(1, Math.floor(ps.length * budget / total)); // how many passages fit
  const score = rank(ps, query);
  const out: Passage[] = [];
  for (const file of new Set(ps.map((p) => p.file))) {
    const mine = ps.flatMap((p, i) => (p.file === file ? [i] : []));
    const k = Math.max(1, Math.round(fit * mine.length / ps.length));
    for (let s = 0; s < k; s++) {
      const stretch = mine.slice(Math.floor(s * mine.length / k), Math.floor((s + 1) * mine.length / k));
      out.push(ps[stretch.reduce((b, i) => (score[i] > score[b] ? i : b))]);
    }
  }
  return out;
}

// The passages a plan line's `(pages: …)` names: "notes.pdf 4–7; rag.md Retrieval".
// A file name, then page numbers and ranges, or a heading, or nothing for the whole file.
export function ofPages(ps: Passage[], pages: string | undefined): Passage[] {
  if (!pages) return [];
  const named = pageTest([...new Set(ps.map((p) => p.file))], pages);
  return ps.filter((p) => named(p.file, p.where));
}
// Whether a file's page or section ("page 4", a heading, or '' for a whole file) is one `pages` names.
function pageTest(files: string[], pages: string): (file: string, where: string) => boolean {
  const names = [...files].sort((a, b) => b.length - a.length);
  const wanted = pages.split(';').map((e) => e.trim()).flatMap((e) => {
    const file = names.find((n) => e.toLowerCase().startsWith(n.toLowerCase()));
    if (!file) return [];
    const ref = e.slice(file.length).replace(/^[\s,:]*(pages?|pp?\.)?\s*/i, '').trim();
    if (/^[\d\s,–—-]+$/.test(ref) && /\d/.test(ref)) {
      const nums = new Set(ref.split(',').flatMap((r) => {
        const [a, b] = r.split(/[–—-]/).map((x) => Number(x.trim()));
        return b >= a && b - a < 500 ? Array.from({ length: b - a + 1 }, (_, i) => a + i) : Number.isFinite(a) ? [a] : [];
      }));
      return [(p: Passage) => p.file === file && nums.has(Number(p.where.match(/^page (\d+)$/)?.[1]))];
    }
    return [(p: Passage) => p.file === file && (!ref || p.where.toLowerCase().includes(ref.toLowerCase()))];
  });
  return (file, where) => wanted.some((w) => w({ file, where, text: '' }));
}

// Lessons (0.10): the concept's own pages first, in file order, then the best of the rest, up to the budget.
export function lessonPassages(ps: Passage[], pages: string | undefined, query: string, budget = 30_000): Passage[] {
  const own: Passage[] = [];
  let used = 0;
  for (const p of ofPages(ps, pages)) if (used + p.text.length <= budget) { own.push(p); used += p.text.length; }
  return [...own, ...best(ps.filter((p) => !own.includes(p)), query, budget - used)];
}

// Teaching: the passages that best match the concept, up to the budget, in file order.
export function best(ps: Passage[], query: string, budget = 6_000): Passage[] {
  const score = rank(ps, query);
  const picked = new Set<number>();
  let used = 0;
  for (const i of ps.map((_, i) => i).filter((i) => score[i] > 0).sort((a, b) => score[b] - score[a])) {
    if (used + ps[i].text.length <= budget) { picked.add(i); used += ps[i].text.length; }
  }
  return ps.filter((_, i) => picked.has(i));
}

export const block = (ps: Passage[]) => ps.map((p) => `### ${p.file}${p.where ? `, ${p.where}` : ''}\n${p.text}`).join('\n\n');
