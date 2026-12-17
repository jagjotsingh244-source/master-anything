// One headless call to the learner's coding-agent CLI (FR-2, NFR-5).
// Context and prompt go through stdin, so long contexts dodge the Windows
// command-line limit. No CLI reads files: the app gives each call the
// passages it needs from the learner's files (src/main/docs, DECISION-b30df902).
// `web` (teaching calls only, DECISION-66621f8b)
// lets claude and codex search the web and read pages. agy only searches: it
// has no headless page reader, and its browser stays blocked (DECISION in
// Genesis). No CLI may write, run commands, download or use the learner's MCP
// connectors. Known gap: agy's search_web has no CLI switch or permission, so
// agy can still send a search query to Google (its own provider) without `web`.
// `onText` gets the reply so far as it is written (NFR-7, DECISION-fdfca0d7):
// claude and agy stream; codex's headless mode only returns the whole reply.
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';

export type Cli = 'claude' | 'codex' | 'agy';
export const clis: Cli[] = ['claude', 'codex', 'agy'];

// The learner's model and thinking level (Settings, DECISION-4ec04257), one for every
// call; unset means the CLI's own default. All three CLIs take the same levels.
export const efforts = ['low', 'medium', 'high', 'xhigh', 'max'] as const;
export type Effort = typeof efforts[number];
// light: the model for light jobs (Ask.light): 'same' means the main model; unset means Sonnet with
// Claude Code, which reads pages and outlines well for much less of the learner's plan, and the main model elsewhere.
export interface Choice { model?: string; effort?: Effort; light?: string }
// A model name goes on the command line (through a shell on Windows): plain names only.
export const okModel = (m: string) => /^[\w.:/\[\]-]{1,80}$/.test(m);
let choice: Choice = {};
export function choose(c: Choice): void {
  choice = { model: c.model && okModel(c.model) ? c.model : undefined, effort: efforts.includes(c.effort!) ? c.effort : undefined,
    light: c.light && (c.light === 'same' || okModel(c.light)) ? c.light : undefined };
}
// A light job's model and thinking level: the light model, thinking at most Medium.
export function lightChoice(cli: Cli, c: Choice = choice): Choice {
  const model = c.light === 'same' ? c.model : c.light ?? (cli === 'claude' ? 'sonnet' : c.model);
  const effort = c.effort && efforts.indexOf(c.effort) > efforts.indexOf('medium') ? 'medium' : c.effort;
  return { model, effort };
}

export interface Ask {
  cli: Cli;
  prompt: string;
  context?: string;
  web?: boolean;
  images?: string[]; // PNG or JPG paths, for prompts/look.md: claude and codex only
  light?: boolean; // a light job (reading a picture, an outline, the plan): lightChoice()
  timeoutMs?: number;
  onText?: (text: string) => void;
  onStep?: (step: Step) => void;
}
// What the model is doing before and between the text the learner sees, so a long wait never looks stuck.
// Claude Code says (its stream-json events); the other CLIs do not.
export type Step = 'thinking' | 'searching' | 'reading' | 'writing';
export function stepOf(e: any): Step | undefined {
  if (e?.type !== 'stream_event' || e.event?.type !== 'content_block_start') return;
  const b = e.event.content_block;
  if (b?.type === 'thinking' || b?.type === 'redacted_thinking') return 'thinking';
  if (b?.type === 'text') return 'writing';
  if (/tool_use/.test(b?.type ?? '')) return /fetch/i.test(b.name ?? '') ? 'reading' : /search/i.test(b.name ?? '') ? 'searching' : 'thinking';
}

export function args(cli: Cli, web = false, { model, effort }: Choice = choice, images: string[] = []): string[] {
  const pick = cli === 'codex'
    ? [...(model ? ['-m', model] : []), ...(effort ? ['-c', `model_reasoning_effort="${effort}"`] : [])]
    : [...(model ? ['--model', model] : []), ...(effort ? ['--effort', effort] : [])];
  if (cli === 'claude') {
    const webTools = web ? ['WebSearch', 'WebFetch'] : [];
    // --strict-mcp-config with no --mcp-config loads none of the learner's MCP servers.
    // Pictures go in the stdin message itself (stdin()), which needs stream-json input.
    return ['-p', ...(images.length ? ['--input-format', 'stream-json'] : []), '--output-format', 'stream-json', '--include-partial-messages', '--verbose', '--no-session-persistence', '--strict-mcp-config',
      '--tools', webTools.join(','), ...(web ? ['--allowedTools', webTools.join(',')] : []), ...pick];
  }
  if (cli === 'codex') {
    // A permission profile: read only system paths (:minimal), write nothing.
    // --ignore-user-config skips the learner's ~/.codex/config.toml (its MCP
    // servers, plugins and any sandbox_mode); login still works. features.apps
    // is the ChatGPT account's connectors, which load even without that file.
    // --search (the hosted web_search tool) is a top-level flag: before `exec`.
    return [...(web ? ['--search'] : []), 'exec', '--skip-git-repo-check', '--ephemeral', '--ignore-user-config', '-c', 'features.apps=false', '-c', "default_permissions='goal'",
      '-c', "permissions.goal.filesystem={':minimal'='read'}", ...pick, ...images.flatMap((i) => ['-i', i]), '-'];
  }
  // agy does not read a plain prompt from stdin, only stream-json; '-p=' keeps
  // -p from swallowing the next flag. Deny rules are set per call because the
  // learner's agy settings may auto-approve writes (proven live). Its deny/ask
  // rules beat allow, so reads could never be limited to one folder (DECISION in Genesis).
  const deny = ['read_file(*)', 'write_file(*)', 'command(*)', 'mcp(*)', 'unsandboxed(*)',
    'read_url(*)', 'execute_url(*)', 'download_url(*)'];
  return ['--disable-slash-commands', '--sandbox', '--settings', JSON.stringify({ permissions: { deny } }),
    '--input-format', 'stream-json', '--output-format', 'stream-json', ...pick, '-p='];
}

export function stdin(cli: Cli, text: string, images: string[] = []): string {
  if (cli === 'claude' && images.length) {
    const content = [...images.map((i) => ({ type: 'image', source: { type: 'base64',
      media_type: /\.jpe?g$/i.test(i) ? 'image/jpeg' : 'image/png', data: readFileSync(i).toString('base64') } })), { type: 'text', text }];
    return JSON.stringify({ type: 'user', message: { role: 'user', content } }) + '\n';
  }
  if (cli !== 'agy') return text;
  return JSON.stringify({ event: 'user', message: { role: 'user', content: text } }) + '\n';
}
export const noPictures = "agy can't look at pictures, so pages with pictures or handwriting were read as text only. Claude Code or Codex can look at them.";

const events = (out: string) => out.split('\n').flatMap((l) => { try { return [JSON.parse(l)]; } catch { return []; } });

function reply(cli: Cli, out: string): string {
  if (cli === 'codex') return out.trim();
  if (cli === 'claude') {
    const r = events(out).find((e) => e.type === 'result');
    if (!r || r.is_error || typeof r.result !== 'string') throw new Error(`claude: ${r?.result || r?.subtype || 'no result event'}`);
    return r.result.trim();
  }
  const result = events(out).find((e) => e.event === 'result')?.result;
  if (result?.status !== 'SUCCESS') throw new Error(`agy: ${result?.error ?? 'no result event'}`);
  return result.response.trim();
}

// Adds one stream-json event's text to the reply so far; true when it grew. A new
// message (claude, after a tool call) or a new response step (agy) starts over,
// as the final reply is only the last one.
function grow(e: any, live: { text: string; step?: number }): boolean {
  if (e.type === 'stream_event') {
    if (e.event?.type === 'message_start') live.text = '';
    if (e.event?.type !== 'content_block_delta' || e.event.delta?.type !== 'text_delta') return false;
    live.text += e.event.delta.text;
    return true;
  }
  const s = e.event === 'step_update' ? e.step_update : undefined;
  if (s?.step_type !== 'agent_response' || !s.text_delta) return false;
  if (live.step !== s.step_index) live.text = '';
  live.step = s.step_index;
  live.text += s.text_delta;
  return true;
}

export function ask({ cli, prompt, context, web, images = [], light, timeoutMs = 600_000, onText, onStep }: Ask): Promise<string> {
  if (images.length && cli === 'agy') return Promise.reject(new Error(noPictures));
  // Windows npm installs of claude/codex are .cmd shims, which need a shell;
  // quote every arg (Windows paths cannot contain '"') so the empty
  // `--tools ""` survives. agy ships as an .exe and its JSON arg needs no shell.
  const win = process.platform === 'win32' && cli !== 'agy';
  const pick = light ? lightChoice(cli) : choice;
  const argv = win ? args(cli, web, pick, images).map((a) => `"${a}"`) : args(cli, web, pick, images);
  const child = spawn(cli, argv, { cwd: tmpdir(), shell: win, timeout: timeoutMs, windowsHide: true });
  let out = '';
  let err = '';
  let line = '';
  const live = { text: '' };
  child.stdout.setEncoding('utf8'); // a character split between chunks stays whole
  child.stdout.on('data', (d: string) => {
    out += d;
    if ((!onText && !onStep) || cli === 'codex') return;
    const lines = (line + d).split('\n');
    line = lines.pop()!;
    for (const e of events(lines.join('\n'))) {
      const step = stepOf(e);
      if (step) onStep?.(step);
      if (grow(e, live)) onText?.(live.text);
    }
  });
  child.stderr.on('data', (d) => (err += d));
  child.stdin.end(stdin(cli, context ? `${context}\n\n${prompt}` : prompt, images));
  return new Promise((resolve, reject) => {
    child.on('error', reject);
    child.on('close', (code, signal) => {
      if (signal) return reject(new Error(`${cli} stopped (${signal}) after ${timeoutMs} ms`));
      if (code !== 0) return reject(new Error(`${cli} exited ${code}: ${err.trim() || out.trim()}`));
      try { resolve(reply(cli, out)); } catch (e) { reject(e); }
    });
  });
}

// A short run of the CLI outside a learning call: its version, or its model list.
function run(cli: Cli, argv: string[]): Promise<string> {
  const win = process.platform === 'win32' && cli !== 'agy';
  return new Promise((resolve, reject) => {
    const child = spawn(cli, win ? argv.map((a) => `"${a}"`) : argv, { cwd: tmpdir(), shell: win, timeout: 30_000, windowsHide: true });
    let out = '';
    child.stdout.setEncoding('utf8').on('data', (d) => (out += d));
    child.stdin.end();
    child.on('error', reject);
    child.on('close', (code) => (code === 0 ? resolve(out) : reject(new Error(`${cli} exited ${code}`))));
  });
}
export const version = (cli: Cli) => run(cli, ['--version']).then((v) => v.trim());

// Models to suggest in Settings; any other name can be typed. Claude Code has no
// list command, so its aliases, which always mean the latest of each.
export async function models(cli: Cli): Promise<string[]> {
  if (cli === 'claude') return ['fable', 'opus', 'sonnet', 'haiku'];
  try {
    if (cli === 'agy') return (await run(cli, ['models'])).split('\n').filter((l) => l.includes('\t')).map((l) => l.split('\t')[0].trim()).filter(okModel);
    const out = await run(cli, ['debug', 'models']);
    return JSON.parse(out.slice(out.indexOf('{'))).models.filter((m: any) => m.visibility === 'list').map((m: any) => String(m.slug)).filter(okModel);
  } catch { return []; }
}
