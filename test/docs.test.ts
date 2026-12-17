// Learner files: which files count, passages, background reading into
// docs.json, picking passages, and AC-9 end to end for all three CLIs
// (FR-4, FR-14, AC-9). Uses a fake CLI (test/fake.ts).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { addMessage, createGoal, writeJson } from '../src/main/storage/index.ts';
import { best, docs, filesNow, pack, readable, reading, spread, type Passage } from '../src/main/docs/index.ts';
import { recordAnswer } from '../src/main/probe/index.ts';
import { advance } from '../src/main/plan/index.ts';
import { outlinesDone, start, teach } from '../src/main/teach/index.ts';
import { fakeCli, pdf, questions } from './fake.ts';

const prompts = join(import.meta.dirname, '..', 'prompts');
const fake = fakeCli();
const notes = '# Pods\nA pod wraps one or more containers.\n\n```bash\n# not a heading\nkubectl get pods\n```\n\n## Services\nA service gives pods a stable address.\n';
const vtt = 'WEBVTT\n\n1\n00:00:01.000 --> 00:00:04.000\nToday we look at pods.\n\n2\n00:00:04.000 --> 00:00:08.000\nA pod is the smallest unit.\n';
function goal(cli: 'claude' | 'codex' | 'agy' = 'claude') {
  const root = mkdtempSync(join(tmpdir(), 'ma-docs-'));
  const slug = createGoal(root, 'Kubernetes for my new job');
  const put = (name: string, body: string | Buffer) => writeFileSync(join(root, slug, 'resources', name), body);
  return { root, slug, cli, prompts, put };
}

test('which files count: text, PDFs and pictures (PNG, JPG), decided by the bytes, whatever the name', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ma-kind-'));
  const f = (name: string, body: string | Buffer) => { writeFileSync(join(dir, name), body); return join(dir, name); };
  for (const ok of [f('notes.md', '# Pods'), f('main.py', 'print("hi")'), f('slides.pdf', pdf(['x'])), f('cafe.txt', 'café ✓'), f('empty.txt', '')]) {
    assert.ok(readable(ok), ok);
  }
  assert.equal(readable(f('photo.png', Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex'))), true, 'a photo of notes is looked at');
  assert.equal(readable(f('board.dat', Buffer.from('ffd8ffe000104a464946', 'hex'))), true, 'a JPG, whatever its name');
  assert.equal(readable(f('report.docx', Buffer.from('504b030414000600', 'hex'))), false);
  assert.equal(readable(f('old.txt', Buffer.from([0x63, 0x61, 0x66, 0xe9]))), false, 'Latin-1, not UTF-8');
  assert.equal(readable(f('big.txt', '✓'.repeat(30_000))), true, 'a character split at the 64 KB mark is fine');
});

test('passages: about 1,000 characters, split at paragraphs, then sentences, then hard cuts, nothing lost', () => {
  const para = (n: number) => `Sentence ${n} is here. `.repeat(20).trim();
  const text = [para(1), para(2), para(3), 'x'.repeat(2500)].join('\n\n');
  const ps = pack(text);
  assert.equal(ps[0], `${para(1)}\n\n${para(2)}`, 'paragraphs that fit share a passage');
  assert.ok(ps.every((p) => p.length <= 1000));
  assert.equal(ps.join('').replace(/\s/g, ''), text.replace(/\s/g, ''));
  assert.deepEqual(pack(`${'Long sentence here. '.repeat(80)}`).map((p) => p.length <= 1000 && /here\.$/.test(p)), [true, true]);
});

test("a goal's files are read once into docs.json, in the background, by page, heading and transcript line", async () => {
  const g = goal();
  g.put('notes.md', notes);
  g.put('slides.pdf', pdf(['Pods restart on crash', 'Deployments roll out new versions']));
  g.put('talk.vtt', vtt);
  g.put('scan.pdf', pdf(['']));
  const run = docs(g);
  assert.equal(docs(g), run, 'a second caller waits on the same run');
  assert.ok(reading(g));
  assert.deepEqual(filesNow(g), { names: ['notes.md', 'scan.pdf', 'slides.pdf', 'talk.vtt'], empty: [], reading: true, looking: 0 });
  const d = await run;
  assert.equal(reading(g), false);
  assert.deepEqual(filesNow(g).empty, [], 'a scan waits to be looked at; it is not a file with no text');
  assert.deepEqual(d.files, ['notes.md', 'scan.pdf', 'slides.pdf', 'talk.vtt']);
  assert.deepEqual(d.empty, []);
  assert.deepEqual(d.toLook, [{ file: 'scan.pdf', page: 1 }, { file: 'slides.pdf', page: 1 }, { file: 'slides.pdf', page: 2 }],
    'pages with little text are looked at: scanned, handwritten or drawn');
  assert.deepEqual(d.passages.map((p) => [p.file, p.where]),
    [['notes.md', 'Pods'], ['notes.md', 'Services'], ['slides.pdf', 'page 1'], ['slides.pdf', 'page 2'], ['talk.vtt', '']]);
  assert.match(d.passages[0].text, /# not a heading/, 'a comment in a code block is not a heading');
  assert.equal(d.passages[4].text, 'Today we look at pods. A pod is the smallest unit.');

  writeJson(join(g.root, g.slug, 'docs.json'), { ...d, passages: [] });
  assert.deepEqual((await docs(g)).passages, [], 'read from docs.json, not extracted again');
  const { toLook: _, ...old } = d;
  writeJson(join(g.root, g.slug, 'docs.json'), { ...old, passages: [] });
  assert.equal((await docs(g)).passages.length, 5, 'a docs.json from before 0.10 is read again, to find pages to look at');
  g.put('more.md', 'Ingress routes outside traffic.');
  assert.equal((await docs(g)).passages.length, 6, 'a changed folder is read again');
});

test('picking: the best matches for a concept within the budget; the spread covers every stretch of every file', () => {
  const ps = (file: string, texts: string[]): Passage[] => texts.map((text) => ({ file, where: '', text }));
  const few = [...ps('a.md', ['Pods restart on crash.', 'Services route traffic.', 'Pasta needs salted water.']), ...ps('b.md', ['A pod holds containers.'])];
  assert.deepEqual(best(few, 'Pods: the unit your app runs in').map((p) => p.text), ['Pods restart on crash.', 'A pod holds containers.']);
  assert.equal(best(few, 'pods', 30).length, 1, 'stays within the budget');
  assert.deepEqual(best(few, 'Quantum gravity'), [], 'no match, no passages');
  assert.deepEqual(spread(few, 'anything'), few, 'everything, when it fits');

  const big = [...ps('a.md', Array.from({ length: 90 }, (_, i) => `${i % 9 ? 'filler' : 'pods'} ${'w '.repeat(480)}`)), ...ps('b.md', ['tiny note'])];
  const s = spread(big, 'pods', 10_000);
  assert.equal(s.length, 11);
  assert.ok(s.slice(0, 10).every((p) => p.file === 'a.md' && p.text.startsWith('pods')), 'the best match from each stretch');
  assert.equal(s[10].file, 'b.md', 'every file is represented');
  assert.deepEqual(s.slice(0, 10).map((p) => big.indexOf(p)), [0, 9, 18, 27, 36, 45, 54, 63, 72, 81], 'in file order');
});

test('AC-9: a PDF, a Markdown file and a transcript reach the probe, the plan and teaching, the same for every CLI', async () => {
  const plan = '# Plan: Kubernetes for my new job\n\n- [x] Containers: you know what one is (already known)\n' +
    '- [ ] Pods: the unit your app runs in\n- [ ] Deployments: how new versions roll out\n';
  const inputs: Record<string, string[]> = {};
  for (const cli of ['claude', 'codex', 'agy'] as const) {
    const g = goal(cli);
    g.put('notes.md', notes);
    g.put('slides.pdf', pdf(['Pods restart on crash', 'Deployments roll out new versions']));
    g.put('talk.vtt', vtt);
    fake.replies({ clarify: 'What will you run?', questions: questions(5), plan, open: 'Story.\n\nWhat happens?' });
    fake.reset();
    await advance(g); // clarify
    addMessage(g.root, g.slug, 'learner', 'Web apps');
    await advance(g); // questions
    for (let i = 0; i < 5; i++) recordAnswer(g.root, g.slug, { choice: 'idk', confidence: 'Guessing', reasoning: '' });
    await advance(g); // plan
    start(g);
    await teach(g); // the story for Pods, and its outline alongside
    await outlinesDone();
    // the outline and the story run at once, so they may finish in either order
    inputs[cli] = fake.calls().map((c) => c.input).sort((a, b) => Number(/planning how to teach/.test(b)) - Number(/planning how to teach/.test(a)));
  }
  const [outline, clarify, probe, planCall, story] = inputs.claude;
  assert.match(outline, /You are planning how to teach one concept/);
  assert.match(outline, /Concept: Pods: the unit your app runs in\n\nPages from the learner's files on this concept, its own pages first:\n### notes.md, Pods\n/);
  assert.equal(clarify.split('\n\n')[0], 'Goal: Kubernetes for my new job\nFiles: notes.md, slides.pdf, talk.vtt', 'clarify gets names only');
  for (const call of [probe, planCall]) {
    assert.match(call, /Files: notes.md, slides.pdf, talk.vtt\n\nPassages from the files:\n\n### notes.md, Pods\nA pod wraps/);
    assert.match(call, /### slides.pdf, page 1\nPods restart on crash\n\n### slides.pdf, page 2\nDeployments roll out/);
    assert.match(call, /### talk.vtt\nToday we look at pods\. A pod is the smallest unit\./);
  }
  assert.match(story, /Passages from the learner's files on this concept, its own pages first:\n### notes.md, Pods\n/);
  assert.match(story, /### slides.pdf, page 1\nPods restart on crash/);
  assert.match(story, /### talk.vtt\nToday we look at pods/);
  assert.doesNotMatch(story, /Deployments roll out/, 'only passages for this concept');
  assert.deepEqual(inputs.codex, inputs.claude);
  assert.deepEqual(inputs.agy, inputs.claude);
});
