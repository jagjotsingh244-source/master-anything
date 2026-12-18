// A fake claude/codex/agy on PATH for the probe, plan, teach, TeachBack and graph tests, so they spend
// no subscription tokens. It logs every call and answers by which prompt it got, in each
// CLI's own format: claude and agy stream the reply in two parts, codex prints it whole.
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';

const script = `#!/usr/bin/env node
const fs = require('fs');
const name = require('path').basename(process.argv[1]);
let input = '';
process.stdin.on('data', (d) => (input += d)).on('end', () => {
  if (name === 'agy') input = JSON.parse(input).message.content;
  let images = 0; // claude takes pictures in a stream-json message; codex as -i paths
  if (name === 'claude' && input.startsWith('{"type":"user"')) {
    const content = JSON.parse(input).message.content;
    images = content.filter((c) => c.type === 'image' && c.source.data).length;
    input = content.find((c) => c.type === 'text').text;
  }
  fs.appendFileSync(process.env.FAKE_LOG, JSON.stringify({ name, argv: process.argv.slice(2), cwd: process.cwd(), input, images }) + '\\n');
  const r = JSON.parse(fs.readFileSync(process.env.FAKE_REPLIES, 'utf8'));
  const out = input.includes('You are reading one page from a learner') ? r.look
    : input.includes('You are planning how to teach one concept') ? (r.outline ?? '## Part 1: The whole idea\\n- what it is')
    : input.includes('You are changing a learning plan') ? r.change
    : input.includes("You are building a learner's Atlas from a lesson") ? r.extract
    : input.includes('You are merging new ideas into a knowledge graph') ? r.match
    : input.includes("You are working out where each of a learner's goals can go next") ? r.next
    : input.includes('You are checking whether a learner understands') ? r.test
    : input.includes('You are planning TeachBack rounds') ? r.rounds
    : input.includes('You are a curious beginner in a TeachBack round') ? r.beginner
    : input.includes('You are writing the goal report') ? r.report
    : input.includes('You are answering a side question') ? r.aside
    : input.includes('Ask them one question') ? r.clarify : input.includes('map the concepts') ? r.questions
    : input.includes('Write a short story') ? r.open : input.includes("checking one learner's logic") ? r.story
    : input.includes('reasoned correctly about an everyday story') ? r.lesson : input.includes('the technical chat so far are below') ? r.reply : r.plan;
  if (name === 'codex') return process.stdout.write(out);
  const parts = [out.slice(0, out.length >> 1), out.slice(out.length >> 1)];
  for (const text of parts) console.log(JSON.stringify(name === 'claude'
    ? { type: 'stream_event', event: { type: 'content_block_delta', delta: { type: 'text_delta', text } } }
    : { event: 'step_update', step_update: { step_index: 1, step_type: 'agent_response', text_delta: text } }));
  console.log(JSON.stringify(name === 'claude' ? { type: 'result', subtype: 'success', is_error: false, result: out }
    : { event: 'result', result: { status: 'SUCCESS', response: out } }));
});
`;

export function fakeCli() {
  const dir = mkdtempSync(join(tmpdir(), 'fake-cli-'));
  for (const n of ['claude', 'codex', 'agy']) writeFileSync(join(dir, n), script, { mode: 0o755 });
  process.env.PATH = dir + delimiter + process.env.PATH;
  process.env.FAKE_LOG = join(dir, 'log.jsonl');
  process.env.FAKE_REPLIES = join(dir, 'replies.json');
  return {
    replies: (r: { clarify?: string; questions?: string; plan?: string; open?: string; story?: string; lesson?: string; reply?: string; rounds?: string; beginner?: string; report?: string;
      extract?: string; match?: string; next?: string; test?: string; outline?: string; look?: string; change?: string; aside?: string }) => writeFileSync(process.env.FAKE_REPLIES!, JSON.stringify(r)),
    calls: (): { name: string; argv: string[]; cwd: string; input: string; images: number }[] =>
      readFileSync(process.env.FAKE_LOG!, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)),
    reset: () => writeFileSync(process.env.FAKE_LOG!, ''),
  };
}

// A well-formed probe reply with n questions; the right answer is always B.
export const questions = (n = 5, concepts = ['Containers', 'Pods', 'Deployments']) => JSON.stringify({
  concepts,
  questions: Array.from({ length: n }, (_, i) => ({
    concept: concepts[i % concepts.length], question: `Question ${i + 1}?`,
    options: { A: 'a', B: 'b', C: 'c', D: 'd' }, answer: 'B',
  })),
});

// A PDF with one line of text per page ('' = a page with no text, like a scan).
export function pdf(pages: string[]): string {
  const objs = ['<</Type/Catalog/Pages 2 0 R>>', `<</Type/Pages/Kids[${pages.map((_, i) => `${4 + 2 * i} 0 R`).join(' ')}]/Count ${pages.length}>>`,
    '<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>'];
  pages.forEach((t, i) => {
    const s = `BT /F1 12 Tf 20 50 Td (${t}) Tj ET`;
    objs.push(`<</Type/Page/Parent 2 0 R/MediaBox[0 0 300 100]/Contents ${5 + 2 * i} 0 R/Resources<</Font<</F1 3 0 R>>>>>>`,
      `<</Length ${s.length}>>stream\n${s}\nendstream`);
  });
  return `%PDF-1.4\n${objs.map((o, i) => `${i + 1} 0 obj${o}\nendobj`).join('\n')}\ntrailer<</Root 1 0 R>>\n%%EOF`;
}
