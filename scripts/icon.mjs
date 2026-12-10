// Builds the app icons from build/icon.svg (DECISION-92cf5c46): icon.png (1024px,
// the dock icon in development), icon.icns (macOS) and icon.ico (Windows).
// macOS only (sips, iconutil): `node scripts/icon.mjs`, then commit build/.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const build = join(import.meta.dirname, '../build');
const tmp = mkdtempSync(join(tmpdir(), 'icon-'));
const png = (size, out) => execFileSync('sips', ['-s', 'format', 'png', '-z', String(size), String(size), join(build, 'icon.svg'), '--out', out], { stdio: 'ignore' });

png(1024, join(build, 'icon.png'));

const set = join(tmp, 'icon.iconset');
execFileSync('mkdir', [set]);
for (const s of [16, 32, 128, 256, 512]) { png(s, join(set, `icon_${s}x${s}.png`)); png(s * 2, join(set, `icon_${s}x${s}@2x.png`)); }
execFileSync('iconutil', ['-c', 'icns', set, '-o', join(build, 'icon.icns')]);

// .ico: a 6-byte header, one 16-byte entry per size, then each image as a PNG (Windows Vista and later).
const sizes = [16, 24, 32, 48, 64, 256];
const images = sizes.map((s) => { const f = join(tmp, `${s}.png`); png(s, f); return readFileSync(f); });
const head = Buffer.alloc(6 + 16 * sizes.length);
head.writeUInt16LE(1, 2); head.writeUInt16LE(sizes.length, 4);
let offset = head.length;
sizes.forEach((s, i) => {
  const e = 6 + 16 * i;
  head.writeUInt8(s % 256, e); head.writeUInt8(s % 256, e + 1); // 0 means 256
  head.writeUInt16LE(1, e + 4); head.writeUInt16LE(32, e + 6);
  head.writeUInt32LE(images[i].length, e + 8); head.writeUInt32LE(offset, e + 12);
  offset += images[i].length;
});
writeFileSync(join(build, 'icon.ico'), Buffer.concat([head, ...images]));
rmSync(tmp, { recursive: true });
