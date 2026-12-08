// One headless call to the learner's coding-agent CLI (FR-2, NFR-5).
// Context and prompt go through stdin, so long contexts dodge the Windows
// command-line limit. Default is text only; `folder` grants read-only access
// to that goal folder so the CLI itself can read the learner's files.
import { spawn } from 'node:child_process';
import { tmpdir } from 'node:os';

export type Cli = 'claude' | 'codex' | 'agy';

export interface Ask {
  cli: Cli;
  prompt: string;
  context?: string;
  folder?: string;
  timeoutMs?: number;
}

export function args(cli: Cli, folder?: string): string[] {
  if (cli === 'claude') {
    return ['-p', '--output-format', 'text', '--no-session-persistence',
      '--tools', folder ? 'Read' : '', ...(folder ? ['--add-dir', folder] : [])];
  }
  if (cli === 'codex') {
    // ponytail: codex has no "no tools" switch; read-only sandbox is the floor.
    return ['exec', '--sandbox', 'read-only', '--skip-git-repo-check', '--ephemeral',
      ...(folder ? ['-C', folder] : []), '-'];
  }
  // agy does not read a plain prompt from stdin, only stream-json; '-p=' keeps
  // -p from swallowing the next flag. The learner's own agy settings may
  // auto-approve writes (proven live), so deny rules are set per call.
  const deny = ['write_file(*)', 'command(*)', 'mcp(*)', 'read_url(*)', ...(folder ? [] : ['read_file(*)'])];
  return ['--disable-slash-commands', '--sandbox', '--settings', JSON.stringify({ permissions: { deny } }),
    '--input-format', 'stream-json',
    '--output-format', 'stream-json', ...(folder ? ['--add-dir', folder] : []), '-p='];
}

function stdin(cli: Cli, text: string): string {
  if (cli !== 'agy') return text;
  return JSON.stringify({ event: 'user', message: { role: 'user', content: text } }) + '\n';
}

function reply(cli: Cli, out: string): string {
  if (cli !== 'agy') return out.trim();
  const result = out.split('\n').filter(Boolean).map((l) => JSON.parse(l)).find((e) => e.event === 'result')?.result;
  if (result?.status !== 'SUCCESS') throw new Error(`agy: ${result?.error ?? 'no result event'}`);
  return result.response.trim();
}

export function ask({ cli, prompt, context, folder, timeoutMs = 600_000 }: Ask): Promise<string> {
  // Windows npm installs of claude/codex are .cmd shims, which need a shell;
  // quote every arg (Windows paths cannot contain '"') so the empty
  // `--tools ""` survives. agy ships as an .exe and its JSON arg needs no shell.
  const win = process.platform === 'win32' && cli !== 'agy';
  const argv = win ? args(cli, folder).map((a) => `"${a}"`) : args(cli, folder);
  const child = spawn(cli, argv, { cwd: folder ?? tmpdir(), shell: win, timeout: timeoutMs, windowsHide: true });
  let out = '';
  let err = '';
  child.stdout.on('data', (d) => (out += d));
  child.stderr.on('data', (d) => (err += d));
  child.stdin.end(stdin(cli, context ? `${context}\n\n${prompt}` : prompt));
  return new Promise((resolve, reject) => {
    child.on('error', reject);
    child.on('close', (code, signal) => {
      if (signal) return reject(new Error(`${cli} stopped (${signal}) after ${timeoutMs} ms`));
      if (code !== 0) return reject(new Error(`${cli} exited ${code}: ${err.trim() || out.trim()}`));
      try { resolve(reply(cli, out)); } catch (e) { reject(e); }
    });
  });
}
