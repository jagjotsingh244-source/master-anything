// Teach phase: the story -> question -> correction loop, skip, the bounded
// per-concept context, preferences and web images (FR-9 – FR-12, FR-14,
// AC-4, AC-5). Uses a fake CLI (test/fake.ts), so no tokens are spent.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { addMessage, createGoal, openGoal, saveGoal } from '../src/main/storage/index.ts';
import { recordAnswer, writeProbe } from '../src/main/probe/index.ts';
import { parsePlan, planMd, readPlan } from '../src/main/plan/index.ts';
import { context, localiseImages, parseReply, prefs, publicHost, saveImage, skip, start, teach, waiting } from '../src/main/teach/index.ts';
import { fakeCli, questions } from './fake.ts';

const prompts = join(import.meta.dirname, '..', 'prompts');
const fake = fakeCli();

const plan = `# Plan: Recursion for tree problems

- [x] Functions calling functions: you traced a call stack correctly (already known)
- [ ] Base case: how a recursive function knows when to stop
- [ ] Recursive case: how each call makes the problem smaller
`;

// A goal that has finished probe and plan, as the real phases leave it.
async function goal(cli: 'claude' | 'codex' | 'agy' = 'claude') {
  const root = mkdtempSync(join(tmpdir(), 'ma-teach-'));
  const slug = createGoal(root, 'Recursion for tree problems');
  const g = { root, slug, cli, prompts };
  addMessage(root, slug, 'tutor', 'Where will you use recursion?');
  addMessage(root, slug, 'learner', 'Interview tree questions');
  fake.replies({ questions: questions(5, ['Functions calling functions', 'Base case', 'Recursive case']) });
  await writeProbe(g);
  recordAnswer(root, slug, { choice: 'B', confidence: 'Certain', reasoning: 'Each call waits for the next.' });
  recordAnswer(root, slug, { choice: 'A', confidence: 'Unsure', reasoning: 'It stops when memory runs out.' });
  for (let i = 0; i < 3; i++) recordAnswer(root, slug, { choice: 'idk', confidence: 'Guessing', reasoning: '' });
  writeFileSync(join(root, slug, 'plan.md'), plan);
  saveGoal(root, slug, { ...openGoal(root, slug).goal, phase: 'plan' });
  fake.reset();
  return g;
}
const tools = (argv: string[]) => argv.slice(argv.indexOf('--tools'));
const teachChat = (g: { root: string; slug: string }) => openGoal(g.root, g.slug).chat.filter((m) => m.phase === 'teach');

test('the teach prompts are the agreed story.md and teach.md, each with Open and Reply sections', () => {
  for (const f of ['story.md', 'teach.md']) {
    const md = readFileSync(join(prompts, f), 'utf8');
    assert.match(md, /^status: agreed with the owner/m, f);
    assert.match(md, /\n## Open\n/, f);
    assert.match(md, /\n## Reply\n/, f);
  }
});

test('plan.md keeps a (skipped) tag next to (already known)', () => {
  const p = parsePlan(plan.replace('- [ ] Base case: how a recursive function knows when to stop',
    '- [x] Base case: how a recursive function knows when to stop (skipped)'));
  assert.deepEqual(p.concepts[1], { name: 'Base case', why: 'how a recursive function knows when to stop', done: true, known: false, skipped: true, after: [] });
  assert.equal(planMd(p), plan.replace('- [ ] Base case: how a recursive function knows when to stop',
    '- [x] Base case: how a recursive function knows when to stop (skipped)'));
});

test('the hidden last lines are read and removed, even inside a code fence', () => {
  assert.deepEqual(parseReply('Close, but…\n\nWhat happens if…?\n\nAnswer: wrong'),
    { text: 'Close, but…\n\nWhat happens if…?', answer: 'wrong', note: undefined });
  assert.deepEqual(parseReply('Yes!\n```\nAnswer: right\n```\n```\nNote: use cricket examples where they fit\n```\n'),
    { text: 'Yes!', answer: 'right', note: 'use cricket examples where they fit' });
  assert.equal(parseReply('**Answer:** skip').answer, 'skip');
  assert.equal(parseReply('No marker at all.').answer, 'none'); // the loop just goes on
  // A "Note that…" sentence in the body is teaching, not a preference (review finding).
  assert.deepEqual(parseReply('Yes.\n\nNote that Python stops at about 1000 calls.\n\nAnswer: right'),
    { text: 'Yes.\n\nNote that Python stops at about 1000 calls.', answer: 'right', note: undefined });
  assert.equal(parseReply('Note: shorter answers\nAnswer: wrong').note, undefined, 'a Note above the Answer line is body text');
});

test('a side question or "I don\'t know" in the story stage does not count; only right reasoning ends it', async () => {
  const g = await goal();
  start(g);
  fake.replies({ open: 'Story.\n\nWhat happens, and what would you choose?' });
  await teach(g);
  const storyCall = fake.calls().find((c) => !/planning how to teach/.test(c.input))!; // the outline runs alongside
  assert.deepEqual(tools(storyCall.argv), ['--tools', ''], 'story calls are offline');
  addMessage(g.root, g.slug, 'learner', "What's a stack frame?", 1);
  fake.replies({ story: 'A plate on a pile…\n\nSo, what happens in the story?\n\nAnswer: none' });
  await teach(g);
  addMessage(g.root, g.slug, 'learner', "I don't know", 1);
  fake.replies({ story: 'Notice the pile.\n\nSo, what happens?\n\nAnswer: none' });
  await teach(g);
  assert.equal(waiting(g), false, 'still on the story question');
  assert.match(fake.calls().at(-1)!.input, /If the answer is wrong: twist\n/);
  assert.deepEqual(teachChat(g).filter((m) => m.role === 'tutor').map((m) => m.answer), [undefined, 'none', 'none']);
});

test('AC-4: the story loops until the reasoning is right, the lesson opens by itself, a right technical answer finishes the concept', async () => {
  const g = await goal();
  assert.equal(waiting(g), false, 'nothing runs before the learner starts');
  start(g);
  assert.equal(openGoal(g.root, g.slug).goal.phase, 'teach');

  fake.replies({ open: 'Your phone keeps asking "Are you sure?" forever…\n\nWhat will happen, and what would you choose? "I don\'t know" is a fine answer.' });
  const seen: string[] = [];
  await teach({ ...g, onText: (t) => seen.push(t) });
  assert.equal(seen.length, 2, 'the story shows as it is written (NFR-7)');
  assert.equal(seen[1], teachChat(g)[0].text);
  assert.equal(teachChat(g)[0].concept, 1, 'skips the already-known concept');
  assert.equal(waiting(g), false, 'now the learner answers');

  // Wrong reasoning: fixed and asked again with a twist; the second miss brings a fresh story.
  addMessage(g.root, g.slug, 'learner', 'It answers itself', 1);
  fake.replies({ story: 'You are right that it keeps going, but…\n\nNow suppose…?\n\nAnswer: wrong' });
  await teach(g);
  assert.match(fake.calls().at(-1)!.input, /If the answer is wrong: twist\n/);
  addMessage(g.root, g.slug, 'learner', 'It stops by luck', 1);
  fake.replies({ story: 'Not quite…\n\nA new story…?\n\nAnswer: wrong' });
  await teach(g);
  assert.match(fake.calls().at(-1)!.input, /If the answer is wrong: new story\n/);
  addMessage(g.root, g.slug, 'learner', 'Still luck', 1);
  fake.replies({ story: 'Not quite…\n\nNow suppose…?\n\nAnswer: wrong' });
  await teach(g);
  assert.match(fake.calls().at(-1)!.input, /If the answer is wrong: twist\n/, 'the third miss is a twist again');
  assert.equal(readPlan(g)!.concepts[1].done, false);

  // Right reasoning: confirmed, and the technical lesson waits to open by itself.
  addMessage(g.root, g.slug, 'learner', 'It never stops, because nothing tells it to', 1);
  fake.replies({ story: 'Exactly: nothing tells it to stop.\n\nAnswer: right' });
  await teach(g);
  assert.equal(readPlan(g)!.concepts[1].done, false, 'right story reasoning never finishes the concept');
  assert.equal(waiting(g), true, 'the lesson opens straight away');
  fake.replies({ lesson: 'That is a base case…\n\nWhat does this code print?' });
  await teach(g);
  const open = fake.calls().at(-1)!;
  assert.deepEqual(tools(open.argv), ['--tools', 'WebSearch,WebFetch', '--allowedTools', 'WebSearch,WebFetch']);
  assert.match(open.input, /Story chat on this concept:\nTutor: Your phone[\s\S]*Learner: It never stops, because nothing tells it to\n\nTutor: Exactly: nothing tells it to stop\.\n\nYou are a patient tutor/);
  assert.match(open.input, /\*\*Every technical question:\*\*[\s\S]*\*\*Visuals\.\*\*/, 'the lesson gets the rules for questions and visuals');
  assert.equal(waiting(g), false);

  // Technical answer, wrong: fixed and asked again; the technical chat is kept apart.
  addMessage(g.root, g.slug, 'learner', 'It prints zero', 1, undefined, undefined, 'Certain');
  fake.replies({ reply: 'Close, but…\n\nWhat would you change…?\n\nAnswer: wrong' });
  await teach(g);
  assert.match(fake.calls().at(-1)!.input, /Technical chat on this concept so far:\nTutor: That is a base case…[\s\S]*Learner \(certain\): It prints zero\n\nYou are a patient tutor/,
    'how sure the learner said they were goes with their answer');
  assert.equal(readPlan(g)!.concepts[1].done, false);

  // Technical answer, right: done, ticked, and the next story opens straight away.
  addMessage(g.root, g.slug, 'learner', 'Add a stop when the list is empty', 1);
  fake.replies({ reply: 'Yes. One more thing: …\n\nAnswer: right' });
  await teach(g);
  assert.equal(readPlan(g)!.concepts[1].done, true);
  assert.equal(readPlan(g)!.concepts[1].skipped, false);
  assert.equal(waiting(g), true, 'the next concept is waiting for its story');
  fake.replies({ open: 'A story about stairs.\n\nWhat would you do?' });
  await teach(g);
  assert.equal(teachChat(g).at(-1)!.concept, 2);
});

test('AC-4: skip moves on, by button or by asking in chat, and ticks (skipped)', async () => {
  const g = await goal();
  start(g);
  fake.replies({ open: 'Story.\n\nWhat happens?' });
  await teach(g);
  skip(g); // the Skip concept button
  assert.deepEqual([readPlan(g)!.concepts[1].done, readPlan(g)!.concepts[1].skipped], [true, true]);
  await teach(g); // next story
  addMessage(g.root, g.slug, 'learner', 'skip this one please', 2);
  fake.replies({ story: 'Moving on.\n\nAnswer: skip' });
  await teach(g);
  assert.match(readFileSync(join(g.root, g.slug, 'plan.md'), 'utf8'), /- \[x\] Recursive case: .* \(skipped\)/);
  const { goal: done, chat } = openGoal(g.root, g.slug);
  assert.equal(done.phase, 'teachback', 'after the last concept TeachBack is next');
  assert.match(chat.at(-1)!.text, /every concept in your plan/);
});

test('AC-5: each call gets only this concept\'s chat plus plan progress, quiz answer and preferences', async () => {
  const g = await goal('claude');
  start(g);
  fake.replies({ open: 'Story one.\n\nWhat happens?' });
  await teach(g);
  addMessage(g.root, g.slug, 'learner', 'SECRET-FROM-CONCEPT-ONE', 1);
  fake.replies({ story: 'Not quite.\n\nNow suppose?\n\nAnswer: wrong\nNote: use cricket examples where they fit' });
  await teach(g);
  skip(g);
  fake.replies({ open: 'Story two.\n\nWhat would you do?' });
  await teach(g);
  addMessage(g.root, g.slug, 'learner', 'My answer on concept two', 2);
  fake.replies({ story: 'Fix.\n\nAgain?\n\nAnswer: wrong' });
  await teach(g);

  const call = fake.calls().at(-1)!;
  assert.deepEqual(tools(call.argv), ['--tools', '']);
  assert.ok(!call.argv.includes('--add-dir'), 'no learner files');
  assert.equal(call.input.split('\n\nYou are a patient tutor')[0],
    'Goal: Recursion for tree problems\nClarifying question: Where will you use recursion?\nLearner\'s answer: Interview tree questions\n\n' +
    'Plan:\n- Functions calling functions: already known\n- Base case: skipped\n- Recursive case: now\n\n' +
    'Concept now: Recursive case: how each call makes the problem smaller\n\n' +
    'Quiz answer on this concept: ' + JSON.stringify({ question: 'Question 3?', options: { A: 'a', B: 'b', C: 'c', D: 'd' },
      correct: 'B', choice: "I don't know", right: false, confidence: 'Guessing', reasoning: '' }, null, 2) + '\n\n' +
    'Teaching preferences:\n- use cricket examples where they fit\n\n' +
    'Story chat on this concept:\nTutor: Story two.\n\nWhat would you do?\n\nLearner: My answer on concept two\n\nIf the answer is wrong: twist');
  assert.ok(!fake.calls().some((c, i) => i > 1 && c.input.includes('SECRET-FROM-CONCEPT-ONE') && c.input.includes('Concept now: Recursive case')),
    'another concept\'s chat never reaches the model');
  assert.deepEqual(prefs(g), ['use cricket examples where they fit']);
  assert.match(readFileSync(join(g.root, g.slug, 'teaching.md'), 'utf8'), /^# How to teach me\n\n- use cricket examples where they fit\n$/);
  assert.match(fake.calls().find((c) => c.input.includes('Write a short story'))!.input, /Concept now: Base case[\s\S]*"reasoning": "It stops when memory runs out\."/, 'the quiz answer is aimed at');
});

// Fake web responses for the image guards.
const png = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex');
const web = (body: Uint8Array | string, init: { status?: number; location?: string; type?: string } = {}) => (async () =>
  new Response(body as BodyInit, { status: init.status ?? 200,
    headers: { 'content-type': init.type ?? 'image/png', ...(init.location ? { location: init.location } : {}) } })) as unknown as typeof fetch;
const pub = async () => true; // no DNS in tests; publicHost is tested on its own

test('web images: only real https PNG/JPG/GIF/WebP up to 5 MB, saved once into the goal folder', async () => {
  const dir = join(mkdtempSync(join(tmpdir(), 'ma-img-')), 'images');
  const name = await saveImage('https://upload.wikimedia.org/x.png', dir, web(png), pub);
  assert.match(name, /^[0-9a-f]{16}\.png$/);
  assert.ok(existsSync(join(dir, name)));
  await assert.rejects(saveImage('http://example.com/x.png', dir, web(png), pub), /not https/);
  await assert.rejects(saveImage('https://example.com/x.svg', dir, web('<svg onload="alert(1)"/>', { type: 'image/png' }), pub), /not a PNG/);
  await assert.rejects(saveImage('https://example.com/x.png', dir, web(png, { status: 404 }), pub), /bad response/);
  await assert.rejects(saveImage('https://example.com/x.png', dir, web(png, { status: 302, location: 'http://evil.example/x.png' }), pub), /not https/);
  await assert.rejects(saveImage('https://example.com/x.png', dir, web(png, { status: 302, location: 'https://example.com/again' }), pub), /too many redirects/);
  // No Content-Length: the stream is cut at 5 MB rather than read whole.
  const endless = (async () => new Response(new ReadableStream({ pull: (c) => c.enqueue(new Uint8Array(1024 * 1024)) }))) as unknown as typeof fetch;
  await assert.rejects(saveImage('https://example.com/x.png', dir, endless, pub), /too big/);
  await assert.rejects(saveImage('https://192.168.1.1/x.png', dir, web(png)), /not a public host/);
});

test('web images: never from the learner\'s own machine or network', async () => {
  for (const h of ['localhost', 'printer.local', '127.0.0.1', '10.0.0.5', '172.20.1.1', '192.168.0.1', '169.254.169.254', '[::1]', '::ffff:127.0.0.1', 'fd00::1']) {
    assert.equal(await publicHost(h), false, h);
  }
  assert.equal(await publicHost('93.184.216.34'), true);
});

test('web images: the reply points at the saved copy with its source; a failed image is left out', async () => {
  const dir = join(mkdtempSync(join(tmpdir(), 'ma-img-')), 'images');
  const text = 'Look at the valve.\n\n![A heart valve](https://upload.wikimedia.org/v.png)\nSource: https://commons.wikimedia.org/wiki/File:V.png\n\nWhat happens next?';
  const out = await localiseImages(text, dir, web(png), pub);
  assert.match(out, /^Look at the valve\.\n\n!\[A heart valve\]\(images\/[0-9a-f]{16}\.png "https:\/\/commons\.wikimedia\.org\/wiki\/File:V\.png"\)\n\nWhat happens next\?$/);
  assert.equal(await localiseImages(text, dir, web('nope'), pub), 'Look at the valve.\n\nWhat happens next?');
  assert.equal(readdirSync(dir).length, 1);
  const two = await localiseImages('![one](https://a.org/1.png)\n\n![two](https://a.org/2.png)\n\nEnd.', dir, web(png), pub);
  assert.match(two, /^!\[one\]\(images\/[0-9a-f]{16}\.png\)\n\nEnd\.$/, 'one web image per reply');
});

test('a lesson may bring back one earlier concept: those it builds on, and where the learner was unsure or wrong', async () => {
  const g = await goal();
  writeFileSync(join(g.root, g.slug, 'plan.md'), plan
    .replace('- [ ] Base case: how a recursive function knows when to stop', '- [x] Base case: how a recursive function knows when to stop')
    .replace('- [ ] Recursive case: how each call makes the problem smaller', '- [ ] Recursive case: how each call makes the problem smaller (builds on: Base case)'));
  saveGoal(g.root, g.slug, { ...openGoal(g.root, g.slug).goal, phase: 'teach' });
  addMessage(g.root, g.slug, 'tutor', 'A story', 1);
  addMessage(g.root, g.slug, 'learner', 'It stops at the end', 1, undefined, undefined, 'Unsure');
  addMessage(g.root, g.slug, 'tutor', 'Not quite', 1, 'wrong');
  const lesson = await context(g, 2, 'lesson');
  assert.match(lesson, /Earlier concepts a question may bring back:\n- Base case \(concept 2\): this concept builds on it; teaching needed corrections; the learner was unsure; the opening quiz showed a gap/);
  assert.doesNotMatch(lesson, /- Functions calling functions \(concept 1\)/, 'an already known concept is not brought back');
  assert.match(await context(g, 2, 'technical'), /Earlier concepts a question may bring back/);
  assert.doesNotMatch(await context(g, 2), /Earlier concepts/, 'the story stage stays on the concept now');
  assert.doesNotMatch(await context(g, 1, 'lesson'), /Earlier concepts/, 'none before it: no line');
  assert.match(readFileSync(join(prompts, 'teach.md'), 'utf8'), /\*\*Earlier concepts\.\*\*[\s\S]*at most one of them/);
});
