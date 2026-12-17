// 0.10: lessons as deep as the learner's files, concepts in parts, the plan review before
// learning, and pages with pictures or handwriting looked at through the learner's CLI
// (prompts/plan.md, outline.md, look.md, story.md, teach.md). Uses a fake CLI (test/fake.ts).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { addMessage, createGoal, openGoal, saveGoal } from '../src/main/storage/index.ts';
import { recordAnswer, writeProbe } from '../src/main/probe/index.ts';
import { changePlan, parsePlan, planMd, readPlan } from '../src/main/plan/index.ts';
import { docs, filesNow, lessonPassages, lookFor, lookingNow, ofPages, parseLook, setEyes, type Passage } from '../src/main/docs/index.ts';
import { outlinesDone, parseOutline, partsNow, showFigures, start, teach, waiting } from '../src/main/teach/index.ts';
import { args, ask } from '../src/main/cli/index.ts';
import { fakeCli, pdf, questions } from './fake.ts';

const prompts = join(import.meta.dirname, '..', 'prompts');
const fake = fakeCli();

const plan = `# Plan: Attention for my NLP exam

Depth: exam level: derive and use each formula, as the syllabus in course-guide.pdf asks

- [x] Word vectors: you explained what a vector of a word holds (already known)
- [ ] Attention: how a word takes meaning from the others (pages: notes.pdf 2–3; course-guide.pdf Week 4) (builds on: Word vectors)
- [ ] Transformers: stacking attention into a model (builds on: Attention)
`;

async function goal(cli: 'claude' | 'codex' | 'agy' = 'claude') {
  const root = mkdtempSync(join(tmpdir(), 'ma-depth-'));
  const slug = createGoal(root, 'Attention for my NLP exam');
  const g = { root, slug, cli, prompts };
  addMessage(root, slug, 'tutor', 'What is the exam like?');
  addMessage(root, slug, 'learner', 'Derivations and short questions');
  fake.replies({ questions: questions(5, ['Word vectors', 'Attention', 'Transformers']) });
  await writeProbe(g);
  for (let i = 0; i < 5; i++) recordAnswer(root, slug, { choice: 'B', confidence: 'Certain', reasoning: 'Because.' });
  writeFileSync(join(root, slug, 'plan.md'), plan);
  saveGoal(root, slug, { ...openGoal(root, slug).goal, phase: 'plan' });
  fake.reset();
  return g;
}

test('the plan says how deep to go and which pages teach each concept, and writes them back the same', () => {
  const p = parsePlan(plan);
  assert.equal(p.depth, 'exam level: derive and use each formula, as the syllabus in course-guide.pdf asks');
  assert.deepEqual(p.concepts[1], { name: 'Attention', why: 'how a word takes meaning from the others', done: false, known: false, skipped: false,
    after: [0], pages: 'notes.pdf 2–3; course-guide.pdf Week 4' });
  assert.equal(p.concepts[2].pages, undefined, 'a concept the files do not cover has no pages');
  assert.equal(planMd(p), plan);
  assert.equal(parsePlan('# Plan: X\n\n- [ ] A: b\n').depth, undefined, 'a plan from before 0.10 still reads');
});

test('the prompts carry the agreed wording', () => {
  const md = (f: string) => readFileSync(join(prompts, f), 'utf8');
  assert.match(md('plan.md'), /\*\*Say where it comes from\.\*\*[\s\S]*\*\*Say how deep to go\.\*\*/);
  assert.match(md('plan.md'), /\n## Change\n[\s\S]*Reply with the whole plan/);
  assert.match(md('outline.md'), /\*\*Split the technical teaching only where it has separate pieces\.\*\*[\s\S]*at most 4/);
  assert.match(md('look.md'), /\*\*Copy out the text\*\*[\s\S]*`Box: left, top, width, height`/);
  assert.match(md('teach.md'), /\*\*Parts\.\*\* The story covered the whole concept's logic once\./);
  assert.match(md('teach.md'), /Write for someone meeting this concept for the first time/);
  assert.match(md('story.md'), /one\n?\s*story stage per concept/);
  assert.match(md('teach.md'), /\*\*Their diagrams\.\*\*[\s\S]*`\[figure: <its name>\]`/);
});

test("a concept's own pages come first in its lessons, then the best of the rest, up to about 30,000 characters", () => {
  const ps: Passage[] = [
    { file: 'notes.pdf', where: 'page 1', text: 'Intro to the course.' },
    { file: 'notes.pdf', where: 'page 2', text: 'Query and key vectors.' },
    { file: 'notes.pdf', where: 'page 3', text: 'Softmax of the scores.' },
    { file: 'notes.pdf', where: 'page 12', text: 'Attention again, in transformers.' },
    { file: 'course-guide.pdf', where: 'Week 4: attention', text: 'Derive the scaled dot product.' },
    { file: 'other.md', where: 'Attention', text: 'Attention heads in practice.' },
  ];
  assert.deepEqual(ofPages(ps, 'notes.pdf 2–3; course-guide.pdf Week 4').map((p) => p.where), ['page 2', 'page 3', 'Week 4: attention']);
  assert.deepEqual(ofPages(ps, 'notes.pdf pages 2, 12').map((p) => p.where), ['page 2', 'page 12']);
  assert.deepEqual(ofPages(ps, 'other.md').map((p) => p.file), ['other.md'], 'a file alone is the whole file');
  assert.deepEqual(ofPages(ps, 'missing.pdf 1'), []);
  const l = lessonPassages(ps, 'notes.pdf 2–3', 'Attention');
  assert.deepEqual(l.slice(0, 2).map((p) => p.where), ['page 2', 'page 3'], 'its own pages first');
  assert.ok(l.some((p) => p.file === 'other.md'), 'then the best matches from the rest');
  assert.ok(!l.some((p) => p.where === 'page 1'), 'not what does not match');
  const big = Array.from({ length: 40 }, (_, i) => ({ file: 'book.pdf', where: `page ${i + 1}`, text: 'attention '.repeat(100) }));
  assert.equal(lessonPassages(big, 'book.pdf 1-40', 'attention').length, 30, 'about 30,000 characters');
});

test('the outline is read into 1 to 4 parts with their points; any other shape is one part', () => {
  const md = '## Part 1: Why a word looks at other words\n- "it" needs another word (page 4)\n## Part 2: Scores from query and key\n' +
    '- score = q · k / √d_k (page 5)\n- why divide by √d_k (beyond your files)\n';
  assert.deepEqual(parseOutline(md, 'Attention'), [
    { name: 'Why a word looks at other words', points: ['"it" needs another word (page 4)'] },
    { name: 'Scores from query and key', points: ['score = q · k / √d_k (page 5)', 'why divide by √d_k (beyond your files)'] }]);
  const six = Array.from({ length: 6 }, (_, i) => `## Part ${i + 1}: P${i + 1}\n- point ${i + 1}`).join('\n');
  const four = parseOutline(six, 'X');
  assert.equal(four.length, 4, 'at most 4 parts');
  assert.deepEqual(four[3].points, ['point 4', 'point 5', 'point 6'], 'nothing to cover is lost');
  assert.deepEqual(parseOutline('Sure!\n- a\n- b', 'Attention'), [{ name: 'Attention', points: ['a', 'b'] }]);
  assert.deepEqual(parseOutline('', 'Attention'), [{ name: 'Attention', points: [] }]);
});

test('one story per concept, then a lesson for each technical part, done after the last', async () => {
  const g = await goal();
  start(g);
  writeFileSync(join(g.root, g.slug, 'resources', 'notes.pdf'), pdf(['Intro to the course and its weeks', 'BM25 scores keywords',
    'Vectors find meaning']));
  fake.replies({ outline: '## Part 1: Keyword search with BM25\n- BM25 scores (page 2)\n## Part 2: Vector search\n- embeddings (page 3)',
    open: 'Story one.\n\nWhat happens?' });
  await teach(g);
  await outlinesDone(); // the outline is written alongside the story
  const outline = fake.calls().find((c) => /planning how to teach/.test(c.input))!;
  const story = fake.calls().find((c) => c !== outline)!;
  assert.equal(fake.calls().length, 2);
  assert.match(outline.input, /Depth: exam level[\s\S]*Concept: Attention: how a word takes meaning[\s\S]*### notes.pdf, page 2\nBM25 scores/);
  assert.deepEqual(outline.argv.slice(outline.argv.indexOf('--tools'), outline.argv.indexOf('--tools') + 2), ['--tools', ''], 'the outline call is offline');
  assert.doesNotMatch(story.input, /Part now/, 'the story covers the whole concept');
  assert.match(story.input, /Depth: exam level/);
  assert.match(story.input, /its own pages first:\n### notes.pdf, page 2\nBM25 scores keywords\n\n### notes.pdf, page 3/);
  assert.ok(existsSync(join(g.root, g.slug, 'outlines', '1.md')));
  assert.deepEqual(partsNow(g), { names: ['Keyword search with BM25', 'Vector search'], now: 0 });

  const say = async (text: string, reply: Record<string, string>) => { addMessage(g.root, g.slug, 'learner', text, 1); fake.replies(reply); await teach(g); };
  await say('It picks the closest', { story: 'Right.\n\nAnswer: right' });
  assert.doesNotMatch(fake.calls().at(-1)!.input, /Passages from the learner's files/, 'a story reply carries no pages (0.10.1)');
  fake.replies({ lesson: 'Lesson one.\n\nQuestion?' });
  await teach(g);
  assert.match(fake.calls().at(-1)!.input, /Part now: part 1 of 2: Keyword search with BM25\nPoints to cover in this part:\n- BM25 scores \(page 2\)\nParts before it: none/);
  await say('Rare words count more', { reply: 'Yes.\n\nAnswer: right' });
  const reply = fake.calls().at(-1)!;
  assert.match(reply.input, /Passages from the learner's files that best match this part:\n### notes.pdf, page 2\nBM25 scores/);
  assert.ok(reply.input.split('best match this part:')[1].split('\n\nStory chat')[0].length <= 6_200, 'about 6,000 characters of pages');
  assert.deepEqual(reply.argv.slice(reply.argv.indexOf('--tools'), reply.argv.indexOf('--tools') + 2), ['--tools', ''], 'replies stay offline');
  assert.equal(readPlan(g)!.concepts[1].done, false, 'a part done is not the concept done');
  assert.equal(waiting(g), true, 'the next part opens by itself');
  assert.deepEqual(partsNow(g)!.now, 1);
  fake.replies({ open: 'NOT A STORY', lesson: 'Lesson two.\n\nQuestion?' });
  await teach(g);
  const lesson2 = fake.calls().at(-1)!.input;
  assert.match(lesson2, /reasoned correctly about an everyday story/, 'the next part goes straight to its lesson, with no new story');
  assert.match(lesson2, /Part now: part 2 of 2: Vector search\nPoints to cover in this part:\n- embeddings \(page 3\)\nParts before it: part 1: Keyword search with BM25 \(learned\)/);
  assert.match(lesson2, /Story chat on this concept:\nTutor: Story one\./, 'the one story is the bridge for every part');
  const chat = openGoal(g.root, g.slug).chat.filter((m) => m.phase === 'teach');
  assert.equal(chat.at(-1)!.part, 1);
  assert.equal(chat[0].part, undefined, 'part 1 is part 0, stored as nothing');

  addMessage(g.root, g.slug, 'learner', 'Wrong idea', 1);
  fake.replies({ reply: 'Not quite.\n\nAgain?\n\nAnswer: wrong' });
  await teach(g);
  const last = fake.calls().at(-1)!.input;
  assert.match(last, /Technical chat on this part so far:\nTutor: Lesson two\.[\s\S]*Learner: Wrong idea\n\nYou are a patient tutor/, 'only this part\'s technical chat');
  assert.doesNotMatch(last.split('Technical chat on this part so far:')[1], /Lesson one\./);
  await say('Close meanings sit close', { reply: 'Yes.\n\nAnswer: right' });
  assert.equal(readPlan(g)!.concepts[1].done, true, 'done after its last part');
});

test('a concept with one technical piece is one story and one lesson, as before', async () => {
  const g = await goal();
  start(g);
  fake.replies({ outline: '## Part 1: Attention\n- scores', open: 'Story.\n\nWhat happens?' });
  await teach(g);
  addMessage(g.root, g.slug, 'learner', 'Because', 1);
  fake.replies({ story: 'Right.\n\nAnswer: right' });
  await teach(g);
  fake.replies({ lesson: 'Lesson.\n\nQuestion?' });
  await teach(g);
  addMessage(g.root, g.slug, 'learner', 'Answer', 1);
  fake.replies({ reply: 'Yes.\n\nAnswer: right' });
  await teach(g);
  assert.equal(readPlan(g)!.concepts[1].done, true);
});

test('before learning, the learner types a change and the plan is rewritten', async () => {
  const g = await goal();
  fake.replies({ change: plan.replace('- [ ] Transformers', '- [ ] Multi-head attention: several views at once (builds on: Attention)\n- [ ] Transformers') });
  const next = await changePlan(g, 'Add multi-head attention');
  const call = fake.calls().at(-1)!;
  assert.match(call.input, /The plan as it stands:\n# Plan: Attention for my NLP exam[\s\S]*What the learner asked to change: Add multi-head attention\n\nYou are changing a learning plan/);
  assert.equal(next.concepts[2].name, 'Multi-head attention');
  assert.equal(readPlan(g)!.concepts.length, 4);
  const chat = openGoal(g.root, g.slug).chat;
  assert.deepEqual(chat.slice(-2).map((m) => [m.role, m.phase]), [['learner', 'plan'], ['tutor', 'plan']]);
  start(g);
  await assert.rejects(changePlan(g, 'more'), /before learning starts/);
});

test('pictures go to claude in its stream-json message and to codex as -i; agy says it cannot', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'ma-pic-'));
  const png = join(dir, 'page.png');
  writeFileSync(png, Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex'));
  assert.deepEqual(args('claude', false, {}, [png]).slice(0, 3), ['-p', '--input-format', 'stream-json']);
  assert.ok(!args('claude', false, {}).includes('--input-format'), 'plain stdin without pictures');
  assert.deepEqual(args('codex', false, {}, [png]).slice(-3), ['-i', png, '-']);
  fake.replies({ look: 'Hello' });
  fake.reset();
  assert.equal(await ask({ cli: 'claude', prompt: "You are reading one page from a learner's study files", images: [png] }), 'Hello');
  assert.equal(fake.calls()[0].images, 1);
  assert.equal(await ask({ cli: 'codex', prompt: "You are reading one page from a learner's study files", images: [png] }), 'Hello');
  await assert.rejects(ask({ cli: 'agy', prompt: 'x', images: [png] }), /agy can't look at pictures/);
});

test("the look's reply keeps the text and names each figure, with its box", () => {
  const r = parseLook('## Transcription\nscore = q · k\n\n### Figure: Three word boxes\nThe, cat, sat joined by a curve.\n\nBox: 10.7, 29.5, 65.5, 11.5\n');
  assert.deepEqual(r.figures, [{ name: 'Three word boxes', box: [10.7, 29.5, 65.5, 11.5] }]);
  assert.equal(r.text, '## Transcription\nscore = q · k\n\nFigure: Three word boxes\nThe, cat, sat joined by a curve.');
});

test('pages with pictures or handwriting are looked at once, become passages and figures, and lessons can show the figures', async () => {
  const g = await goal();
  const res = (n: string, b: string | Buffer) => writeFileSync(join(g.root, g.slug, 'resources', n), b);
  res('notes.pdf', pdf(['']));
  res('typed.md', '# Typed\nQueries, keys and values.');
  res('board.jpg', Buffer.from('ffd8ffe000104a464946000101', 'hex'));
  const looked: string[] = [];
  setEyes({
    render: async (_pdf, page) => Buffer.from(`89504e470d0a1a0a${page.toString(16).padStart(2, '0')}`, 'hex'),
    look: async (pic) => { looked.push(pic); return looked.length === 1 ? 'Photo text: QKV\n\n### Figure: Whiteboard\nArrows.\nBox: 0, 0, 50, 50'
      : 'Handwritten: softmax\n\n### Figure: Heatmap\nA grid.\nBox: 10, 10, 80, 40'; },
    crop: (png, box) => Buffer.concat([Buffer.from(png), Buffer.from(box.join(','))]),
  });
  try {
    const d = await docs(g);
    assert.deepEqual(d.toLook, [{ file: 'board.jpg' }, { file: 'notes.pdf', page: 1 }]);
    assert.deepEqual(d.empty, [], 'a photo is not a file with no text');
    await lookingNow(g);
    const after = await docs(g);
    assert.equal(looked.length, 2);
    assert.deepEqual(after.toLook, []);
    assert.deepEqual(after.passages.map((p) => [p.file, p.where, p.text.split('\n')[0]]), [
      ['board.jpg', '', 'Photo text: QKV'],
      ['notes.pdf', 'page 1', 'Handwritten: softmax'],
      ['typed.md', 'Typed', 'Queries, keys and values.']]);
    assert.deepEqual(after.figures!.map((f) => [f.name, f.file, f.where]), [['Whiteboard', 'board.jpg', ''], ['Heatmap', 'notes.pdf', 'page 1']]);
    assert.equal(readdirSync(join(g.root, g.slug, 'images')).length, 2);
    assert.match(readFileSync(join(g.root, g.slug, 'images', after.figures![1].image), 'utf8'), /8,8,84,44$/, 'cut out with a little margin');
    assert.equal(filesNow(g).looking, 0);

    const shown = showFigures('See it:\n\n[figure: heatmap]\n\n[figure: Nope]\n\nWhat next?', after.figures);
    assert.equal(shown, `See it:\n\n![Your diagram: Heatmap · notes.pdf, page 1](images/${after.figures![1].image})\n\nWhat next?`);

    res('more.md', '# More\nText.');
    await docs(g);
    await lookingNow(g);
    assert.equal(looked.length, 2, 'a page already looked at is not looked at again');
  } finally { setEyes(undefined); }
});

test("a CLI that can't look at pictures leaves the pages as text and says why", async () => {
  const g = await goal('agy');
  writeFileSync(join(g.root, g.slug, 'resources', 'board.png'), Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex'));
  setEyes({ render: async () => new Uint8Array(), look: (pic) => ask({ cli: 'agy', prompt: 'x', images: [pic] }), crop: (p) => p });
  try {
    await docs(g);
    await lookingNow(g);
    assert.match(filesNow(g).notLooked!, /read the text only of 1 pages[\s\S]*agy can't look at pictures/);
  } finally { setEyes(undefined); }
});

test('a picture page with its own text waits until a concept that names it is taught (0.10.1)', async () => {
  const g = await goal();
  writeFileSync(join(g.root, g.slug, 'resources', 'notes.pdf'), pdf(['A page with a chart and enough words to stand without a look at it.', '']));
  const looked: string[] = [];
  setEyes({ render: async (_pdf, page) => Buffer.from(`89504e470d0a1a0a${page.toString(16).padStart(2, '0')}`, 'hex'),
    look: async (pic) => { looked.push(pic); return 'Chart text'; }, crop: (p) => p });
  try {
    const file = join(g.root, g.slug, 'docs.json');
    await docs(g);
    await lookingNow(g);
    const d = JSON.parse(readFileSync(file, 'utf8'));
    writeFileSync(file, JSON.stringify({ ...d, toLook: [{ file: 'notes.pdf', page: 1, later: true }] })); // as inspectPages marks a chart page
    await docs(g);
    await lookingNow(g);
    const n = looked.length;
    assert.equal(filesNow(g).looking, 0, 'not counted as waiting');
    await lookFor(g, 'notes.pdf 3–4');
    assert.equal(looked.length, n, 'a concept on other pages does not look at it');
    await lookFor(g, 'notes.pdf 1');
    assert.equal(looked.length, n + 1, 'looked at once its concept comes');
    assert.deepEqual(JSON.parse(readFileSync(file, 'utf8')).toLook, []);
  } finally { setEyes(undefined); }
});
