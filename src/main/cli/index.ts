// One headless call to the learner's coding-agent CLI (FR-2, NFR-5).
// Context and prompt go through stdin, so long contexts dodge the Windows
// command-line limit. Default is text only; `folder` lets claude and codex
// read that goal folder and nothing else, so they read the learner's files
// themselves. agy never reads files. `web` (teaching calls only, DECISION-66621f8b)
// lets claude and codex search the web and read pages. agy only searches: it
// has no headless page reader, and its browser stays blocked (DECISION in
// Genesis). No CLI may write, run commands, download or use the learner's MCP
// connectors. Known gap: agy's search_web has no CLI switch or permission, so
// agy can still send a search query to Google (its own provider) without `web`.
import { spawn } from 'node:child_process';
import { tmpdir } from 'node:os';

export type Cli = 'claude' | 'codex' | 'agy';

export interface Ask {
  cli: Cli;
  prompt: string;
  context?: string;
  folder?: string;
  web?: boolean;
  timeoutMs?: number;
}

export function args(cli: Cli, folder?: string, web = false): string[] {
  if (cli === 'claude') {
    const webTools = web ? ['WebSearch', 'WebFetch'] : [];
    // --strict-mcp-config with no --mcp-config loads none of the learner's MCP servers.
    return ['-p', '--output-format', 'text', '--no-session-persistence', '--strict-mcp-config',
      '--tools', [...(folder ? ['Read'] : []), ...webTools].join(','),
      ...(web ? ['--allowedTools', webTools.join(',')] : []), ...(folder ? ['--add-dir', folder] : [])];
  }
  if (cli === 'codex') {
    // A permission profile: read only system paths (:minimal) and the folder,
    // write nothing. TOML literal strings keep Windows backslashes as-is.
    // --ignore-user-config skips the learner's ~/.codex/config.toml (its MCP
    // servers, plugins and any sandbox_mode); login still works. features.apps
    // is the ChatGPT account's connectors, which load even without that file.
    const fs = [':minimal', ...(folder ? [folder] : [])]
      .map((p) => `${p.includes("'") ? JSON.stringify(p) : `'${p}'`}='read'`).join(',');
    // --search (the hosted web_search tool) is a top-level flag: before `exec`.
    return [...(web ? ['--search'] : []), 'exec', '--skip-git-repo-check', '--ephemeral', '--ignore-user-config', '-c', 'features.apps=false', '-c', "default_permissions='goal'",
      '-c', `permissions.goal.filesystem={${fs}}`, ...(folder ? ['-C', folder] : []), '-'];
  }
  // agy does not read a plain prompt from stdin, only stream-json; '-p=' keeps
  // -p from swallowing the next flag. Deny rules are set per call because the
  // learner's agy settings may auto-approve writes (proven live). agy stays text
  // only even with a folder: its deny/ask rules beat allow, so reads cannot be
  // limited to one folder (DECISION in Genesis).
  const deny = ['read_file(*)', 'write_file(*)', 'command(*)', 'mcp(*)', 'unsandboxed(*)',
    'read_url(*)', 'execute_url(*)', 'download_url(*)'];
  return ['--disable-slash-commands', '--sandbox', '--settings', JSON.stringify({ permissions: { deny } }),
    '--input-format', 'stream-json', '--output-format', 'stream-json', '-p='];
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

export function ask({ cli, prompt, context, folder, web, timeoutMs = 600_000 }: Ask): Promise<string> {
  // Windows npm installs of claude/codex are .cmd shims, which need a shell;
  // quote every arg (Windows paths cannot contain '"') so the empty
  // `--tools ""` survives. agy ships as an .exe and its JSON arg needs no shell.
  const win = process.platform === 'win32' && cli !== 'agy';
  const argv = win ? args(cli, folder, web).map((a) => `"${a}"`) : args(cli, folder, web);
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
