// Builds the release zips on macOS and writes their SHA-256 into INSTALL.md.
// Run: npm run release. Then commit INSTALL.md, tag v<version> and upload
// dist/*.zip to that GitHub release (the owner does this; it publishes).
import { packager } from '@electron/packager';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';

const { version } = JSON.parse(readFileSync('package.json', 'utf8'));
const name = 'Master Anything';
const zip = (os) => `dist/Master-Anything-${version}-${os}.zip`;
// ditto keeps the .app's symlinks; the --no flags keep macOS metadata (._ files) out of the zips.
const ditto = (src, dest) => execFileSync('ditto', ['-c', '-k', '--norsrc', '--noextattr', '--noacl', '--noqtn', '--keepParent', src, dest]);

execFileSync('npm', ['run', 'build'], { stdio: 'inherit' });
rmSync('dist', { recursive: true, force: true });
// Ship only what the app runs (main loads unpdf from node_modules); other local files stay out.
const keep = /^\/(out|prompts|package\.json|node_modules(?!\/\.))(\/|$)/;
// icon: build/icon.icns on macOS, build/icon.ico on Windows (scripts/icon.mjs makes them).
const opts = { dir: '.', name, out: 'dist', asar: true, icon: 'build/icon', ignore: (p) => p !== '' && !keep.test(p) };

// packager leaves each binary ad-hoc signed (enough to run on Apple silicon) but the bundle
// unsealed, so macOS could not remember the learner's "Allow" for Documents and asked again on
// every file access (AC-1 run, 2026-12-09). A free ad-hoc seal gives the app a stable identity.
const [mac] = await packager({ ...opts, platform: 'darwin', arch: 'universal' });
execFileSync('codesign', ['--force', '--deep', '--sign', '-', `${mac}/${name}.app`]);
execFileSync('codesign', ['--verify', '--deep', '--strict', `${mac}/${name}.app`]);
ditto(`${mac}/${name}.app`, zip('mac'));
const [win] = await packager({ ...opts, platform: 'win32', arch: 'x64' });
renameSync(win, `dist/${name}`); // the zip unpacks to "Master Anything\"
ditto(`dist/${name}`, zip('win'));

// INSTALL.md is fetched at the v<version> tag, so its links and hashes must match this build.
// Each OS's old hash is read from its row in the Files table and replaced everywhere.
const pin = (f) => readFileSync(f, 'utf8').replace(/(v|Master-Anything-)\d+\.\d+\.\d+/g, `$1${version}`);
writeFileSync('README.md', pin('README.md'));
let doc = pin('INSTALL.md');
for (const os of ['mac', 'win']) {
  const sha = createHash('sha256').update(readFileSync(zip(os))).digest('hex');
  doc = doc.replaceAll(doc.match(new RegExp(`-${os}\\.zip.*?([0-9a-f]{64})`))[1], sha);
  console.log(`${zip(os)}  ${sha}  ${Math.round(statSync(zip(os)).size / 1e6)} MB`);
}
writeFileSync('INSTALL.md', doc);
