// Learner files (FR-4, FR-14, AC-9, DECISION-b30df902). The app reads them
// itself, the same way for every CLI; no CLI opens a file. Each file's text
// is extracted once, in the background from the moment the goal is created,
// split into passages of about 1,000 characters headed with the file and its
// page (PDF) or nearest heading (Markdown), and saved in <goal>/docs.json.
// Calls get passages picked with a BM25 keyword search (prompts/probe.md,
// "Learner files").
import { closeSync, existsSync, openSync, readFileSync, readSync, readdirSync } from 'node:fs';
import { extname, join } from 'node:path';
import { readJson, writeJson } from '../storage/index.ts';

type G = { root: string; slug: string };
export interface Passage { file: string; where: string; text: string }
// files: what was read, to spot a changed folder; empty: files with no text to use.
export interface Docs { files: string[]; empty: string[]; passages: Passage[] }

const size = 1000; // characters per passage

// ---- which files count (FR-4): PDFs and UTF-8 text, decided by the bytes, not the name ----
// `cut`: more bytes follow, so a character split at the end is not an error.
function kind(b: Uint8Array, cut = false): 'pdf' | 'text' | undefined {
  if (Buffer.from(b.subarray(0, 5)).toString('latin1') === '%PDF-') return 'pdf';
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
// A file's text in sections: one per PDF page or Markdown heading, else one.
async function sections(file: string): Promise<{ where: string; text: string }[]> {
  const bytes = readFileSync(file);
  const k = kind(bytes);
  if (k === 'pdf') {
    const { extractText, getDocumentProxy } = await import('unpdf');
    const { text } = await extractText(await getDocumentProxy(new Uint8Array(bytes)), { mergePages: false });
    return text.map((t, i) => ({ where: `page ${i + 1}`, text: t }));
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
  const d: Docs = { files, empty: [], passages: [] };
  for (const file of files) {
    let found: Passage[] = [];
    try {
      found = (await sections(join(g.root, g.slug, 'resources', file)))
        .flatMap((s) => pack(s.text).map((text) => ({ file, where: s.where, text })));
    } catch { /* a broken file: reported like one with no text */ }
    if (!found.length) d.empty.push(file);
    d.passages.push(...found);
  }
  writeJson(docsFile(g), d);
  return d;
}

// The goal's passages. The first call (when the goal is created) starts the
// extraction; later calls wait on that same run, or read docs.json.
const running = new Map<string, Promise<Docs>>();
export function docs(g: G): Promise<Docs> {
  const key = join(g.root, g.slug);
  const files = fileNames(g);
  if (!running.has(key) && existsSync(docsFile(g))) {
    const d: Docs = readJson(docsFile(g));
    if (d.files.join('\n') === files.join('\n')) return Promise.resolve(d);
  }
  if (!running.has(key)) running.set(key, extract(g, files).finally(() => running.delete(key)));
  return running.get(key)!;
}
export const reading = (g: G) => running.has(join(g.root, g.slug));

// For the window: the goal's files, those with no text to use, and whether they are still being read.
export function filesNow(g: G): { names: string[]; empty: string[]; reading: boolean } {
  const names = fileNames(g);
  const d: Docs | undefined = existsSync(docsFile(g)) ? readJson(docsFile(g)) : undefined;
  return { names, empty: d?.empty.filter((f) => names.includes(f)) ?? [], reading: reading(g) };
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
