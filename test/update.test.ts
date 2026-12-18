// Updates: the newest release found, its zip and SHA-256 for this system, and the swap that puts the new
// copy in place after the app quits (src/main/update). No network: GitHub's reply is made up here.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { home, newer, readRelease, repo, swapScript, zipName } from '../src/main/update/index.ts';

const mac = 'a'.repeat(64), win = 'b'.repeat(64);
const gh = (v = '0.12.0', extra = {}) => ({
  tag_name: `v${v}`, draft: false, prerelease: false,
  body: `Orbit ${v}: something new.\n\n## Files\n\n| File | System | SHA-256 |\n| --- | --- | --- |\n| Orbit-${v}-mac.zip | macOS | \`${mac}\` |\n| Orbit-${v}-win.zip | Windows (x64) | \`${win}\` |\n`,
  assets: ['mac', 'win'].map((s) => ({ name: `Orbit-${v}-${s}.zip`, size: 100, browser_download_url: `https://github.com/${repo}/releases/download/v${v}/Orbit-${v}-${s}.zip` })),
  ...extra,
});

test('newer compares x.y.z versions', () => {
  assert.equal(newer('0.11.0', '0.10.1'), true);
  assert.equal(newer('0.10.10', '0.10.9'), true);
  assert.equal(newer('1.0.0', '0.99.99'), true);
  assert.equal(newer('0.10.1', '0.10.1'), false);
  assert.equal(newer('v0.10.0', '0.10.1'), false);
});

test('a release gives this system\'s zip and the SHA-256 its notes list, or nothing', () => {
  assert.deepEqual(readRelease(gh(), 'darwin'), { version: '0.12.0', headline: 'Orbit 0.12.0: something new.', url: `https://github.com/${repo}/releases/download/v0.12.0/Orbit-0.12.0-mac.zip`, sha: mac, size: 100 });
  assert.equal(readRelease(gh(), 'win32')!.sha, win);
  assert.equal(readRelease(gh(), 'linux'), undefined, 'no zip for Linux');
  assert.equal(readRelease(gh('0.12.0', { draft: true }), 'darwin'), undefined);
  assert.equal(readRelease(gh('0.12.0', { body: 'no fingerprints' }), 'darwin'), undefined, 'no SHA-256: never installed');
  assert.equal(readRelease(gh('0.12.0', { assets: [{ name: 'Orbit-0.12.0-mac.zip', browser_download_url: 'https://evil.example/x.zip' }] }), 'darwin'), undefined, 'only from this repo\'s releases');
  assert.equal(zipName('0.12.0', 'win32'), 'Orbit-0.12.0-win.zip');
});

test('the app\'s home: the .app bundle on macOS, Orbit.exe\'s folder on Windows', () => {
  assert.equal(home('/Users/a/Applications/Orbit.app/Contents/MacOS/Orbit', 'darwin'), '/Users/a/Applications/Orbit.app');
  assert.equal(home('/x/Programs/Orbit/Orbit.exe', 'win32'), '/x/Programs/Orbit');
});

test('the macOS swap waits for the app to quit, moves the old copy aside and puts the new one in place', { skip: process.platform === 'win32' }, async () => {
  const d = mkdtempSync(join(tmpdir(), 'orbit-swap-'));
  const target = join(d, 'Applications', 'Orbit.app');
  mkdirSync(target, { recursive: true }); writeFileSync(join(target, 'v'), 'old');
  const unpacked = join(d, 'new');
  mkdirSync(join(unpacked, 'Orbit.app'), { recursive: true }); writeFileSync(join(unpacked, 'Orbit.app', 'v'), 'new');
  // The app is a 1-second sleep started by the same shell, so the shell reaps it when it ends.
  const script = swapScript('darwin', 999999, target, unpacked).replace('kill -0 999999', 'kill -0 $app').replace(/\nopen .*$/, '');
  const t0 = Date.now();
  execFileSync('/bin/bash', ['-c', `sleep 1 & app=$!\n${script}`], { timeout: 20_000 });
  assert.ok(Date.now() - t0 > 600, 'it waited for the app to quit');
  assert.equal(readFileSync(join(target, 'v'), 'utf8'), 'new');
  assert.ok(!existsSync(join(unpacked, 'Orbit.app')));
  assert.match(swapScript('darwin', 1, target, unpacked), /xattr -dr com\.apple\.quarantine[\s\S]*\nopen '/);
});

test('the Windows swap waits for the app, keeps the old copy, unblocks the new one and starts it', () => {
  const s = swapScript('win32', 42, 'C:\\Users\\a\\AppData\\Local\\Programs\\Orbit', 'C:\\Temp\\orbit-update-1\\new');
  assert.match(s, /^try \{ Wait-Process -Id 42 /);
  assert.match(s, /Move-Item -LiteralPath \$dir \$old/);
  assert.match(s, /Unblock-File \} catch \{ Move-Item -LiteralPath \$old \$dir \}/, 'a failed move puts the old copy back');
  assert.match(s, /Start-Process \(Join-Path \$dir "Orbit\.exe"\)$/);
});
