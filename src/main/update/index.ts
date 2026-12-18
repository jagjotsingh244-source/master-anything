// Updates (owner, 2026-12-18): when a newer release is out, the window asks "Update" or "Cancel".
// The app asks GitHub for the latest release (no account, nothing about the learner), downloads the
// zip for this system, checks its SHA-256 against the one the release notes list, unpacks it, and
// after the app quits a small script swaps the new copy in, as INSTALL.md does, and opens it. The
// old copy is moved to a temporary folder, not deleted. Goals live in Documents/Orbit and stay.
import { createHash } from 'node:crypto';
import { execFile, spawn } from 'node:child_process';
import { createWriteStream, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

export const repo = 'jagjotsingh244-source/orbit';
export interface Release { version: string; headline: string; url: string; sha: string; size: number }

// Is a newer than b? Versions are x.y.z.
export function newer(a: string, b: string): boolean {
  const p = (v: string) => v.replace(/^v/, '').split(/[.-]/).slice(0, 3).map((n) => parseInt(n, 10) || 0);
  const [x, y] = [p(a), p(b)];
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i];
  return false;
}

// The zip this system installs from: the mac zip on macOS, the win zip on Windows; none elsewhere.
export const zipName = (version: string, platform: NodeJS.Platform) =>
  platform === 'darwin' ? `Orbit-${version}-mac.zip` : platform === 'win32' ? `Orbit-${version}-win.zip` : undefined;

// GitHub's latest release, as this system can use it; undefined if it lacks this system's zip or the
// notes don't list that zip's SHA-256 (docs/releases/v<version>.md, filled in by the release workflow).
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function readRelease(j: any, platform: NodeJS.Platform): Release | undefined {
  const version = String(j?.tag_name ?? '').replace(/^v/, '');
  const name = zipName(version, platform);
  if (!/^\d+\.\d+\.\d+$/.test(version) || !name || j.draft || j.prerelease) return undefined;
  const asset = (Array.isArray(j.assets) ? j.assets : []).find((a: { name?: string }) => a?.name === name);
  const body = String(j.body ?? '');
  const sha = body.match(new RegExp(`${name.replace(/\./g, '\\.')}[^\\n]*?\`([0-9a-f]{64})\``))?.[1];
  const url = String(asset?.browser_download_url ?? '');
  if (!sha || !url.startsWith(`https://github.com/${repo}/releases/download/`)) return undefined;
  const headline = body.split('\n').find((l) => l.trim())?.trim() ?? '';
  return { version, headline: headline.length > 240 ? headline.slice(0, 239) + '…' : headline, url, sha, size: Number(asset.size) || 0 };
}

export async function latest(current: string, platform = process.platform): Promise<Release | undefined> {
  const r = await fetch(`https://api.github.com/repos/${repo}/releases/latest`,
    { headers: { accept: 'application/vnd.github+json', 'user-agent': 'Orbit' }, signal: AbortSignal.timeout(15_000) });
  if (!r.ok) return undefined;
  const rel = readRelease(await r.json(), platform);
  return rel && newer(rel.version, current) ? rel : undefined;
}

// Downloads the zip, checks its SHA-256, and unpacks it into a new temporary folder. Throws on any mismatch.
export async function fetchRelease(rel: Release, onProgress: (share: number) => void): Promise<string> {
  const dir = mkdtempSync(join(tmpdir(), 'orbit-update-'));
  const zip = join(dir, 'app.zip');
  try {
    const r = await fetch(rel.url, { headers: { 'user-agent': 'Orbit' }, redirect: 'follow' });
    if (!r.ok || !r.body) throw new Error(`The download failed (${r.status}).`);
    const total = Number(r.headers.get('content-length')) || rel.size;
    const hash = createHash('sha256');
    const out = createWriteStream(zip);
    let got = 0;
    for await (const chunk of r.body as unknown as AsyncIterable<Uint8Array>) {
      hash.update(chunk);
      got += chunk.length;
      if (!out.write(chunk)) await new Promise((ok) => out.once('drain', ok));
      if (total) onProgress(Math.min(1, got / total));
    }
    await new Promise<void>((ok, bad) => out.end((e?: Error | null) => (e ? bad(e) : ok())));
    if (hash.digest('hex') !== rel.sha) throw new Error("The download doesn't match its fingerprint, so it wasn't installed.");
    const into = join(dir, 'new');
    await run(...unpack(zip, into));
    return into;
  } catch (e) {
    rmSync(dir, { recursive: true, force: true });
    throw e;
  }
}
const run = (cmd: string, args: string[]) => new Promise<void>((ok, bad) =>
  execFile(cmd, args, { timeout: 300_000 }, (e) => (e ? bad(new Error('The new version could not be unpacked.')) : ok())));
const unpack = (zip: string, into: string): [string, string[]] => process.platform === 'win32'
  ? ['powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', `Expand-Archive -LiteralPath ${ps(zip)} -DestinationPath ${ps(into)}`]]
  : ['/usr/bin/ditto', ['-x', '-k', zip, into]];

const sh = (s: string) => `'${s.replace(/'/g, `'\\''`)}'`;
const ps = (s: string) => `'${s.replace(/'/g, "''")}'`;

// Where the running app lives: the .app bundle on macOS, the folder with Orbit.exe on Windows.
export const home = (exe: string, platform: NodeJS.Platform) => platform === 'darwin' ? dirname(dirname(dirname(exe))) : dirname(exe);

// The script that runs once the app has quit: wait for it, move the old copy aside, put the new one in
// its place (putting the old one back if that fails), clear the downloaded-file mark, and open it.
export function swapScript(platform: NodeJS.Platform, pid: number, target: string, unpacked: string): string {
  if (platform === 'darwin') {
    const fresh = join(unpacked, 'Orbit.app');
    return [`while kill -0 ${pid} 2>/dev/null; do sleep 0.3; done`,
      `old="$(mktemp -d)"`,
      `mv ${sh(target)} "$old/" || exit 1`,
      `if mv ${sh(fresh)} ${sh(target)}; then xattr -dr com.apple.quarantine ${sh(target)} 2>/dev/null || true; else mv "$old/$(basename ${sh(target)})" ${sh(target)}; fi`,
      `open ${sh(target)}`].join('\n');
  }
  const fresh = join(unpacked, 'Orbit');
  return [`try { Wait-Process -Id ${pid} -Timeout 60 -ErrorAction SilentlyContinue } catch {}`,
    'Start-Sleep -Milliseconds 500',
    `$dir = ${ps(target)}`,
    `$old = Join-Path $env:TEMP ("Orbit old " + (Get-Date -Format yyyyMMddHHmmss))`,
    'Move-Item -LiteralPath $dir $old',
    `try { Move-Item -LiteralPath ${ps(fresh)} $dir -ErrorAction Stop; Get-ChildItem -Recurse $dir | Unblock-File } catch { Move-Item -LiteralPath $old $dir }`,
    'Start-Process (Join-Path $dir "Orbit.exe")'].join('\n');
}

// Starts the swap, detached so it outlives the app; the caller quits the app straight after.
export function startSwap(unpacked: string): void {
  const target = home(process.execPath, process.platform);
  const script = swapScript(process.platform, process.pid, target, unpacked);
  const child = process.platform === 'win32'
    ? spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-WindowStyle', 'Hidden', '-Command', script], { detached: true, stdio: 'ignore', windowsHide: true })
    : spawn('/bin/bash', ['-c', script], { detached: true, stdio: 'ignore' });
  child.unref();
}
