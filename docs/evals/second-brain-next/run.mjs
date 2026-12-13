import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { context } from './data.mjs';
// Usage, from this folder: node run.mjs <out.json> <sonnet|opus> [saved-reply.json]   (P=next-v1.md to run the first draft)
const [, , out, model, savedFile] = process.argv;
const saved = savedFile ? JSON.parse(readFileSync(savedFile, 'utf8')).goals.flatMap((g) => g.next.map(({ name, subject }) => ({ chat: g.chat, name, subject }))) : [];
const input = `${context(saved)}\n\n${readFileSync(new URL(process.env.P || 'next.md', import.meta.url), 'utf8')}`;
const t = Date.now();
const r = spawnSync('claude', ['-p', '--output-format', 'text', '--no-session-persistence', '--strict-mcp-config', '--tools', '', '--model', model], { input, encoding: 'utf8', cwd: '/tmp', timeout: 300000 });
const txt = r.stdout.trim(); const j = JSON.parse(txt.replace(/^```(json)?\s*|```\s*$/g, ''));
writeFileSync(out, JSON.stringify(j, null, 1));
console.log(out, model, ((Date.now() - t) / 1000).toFixed(0) + 's', r.stderr.slice(0, 200));
