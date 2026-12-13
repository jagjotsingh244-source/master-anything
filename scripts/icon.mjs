// Builds the app icons from build/icon.svg (DECISION-moon-logo): icon.png (1024px, the dock icon in
// development), icon.icns (macOS) and icon.ico (Windows), from build/icon-small.svg at 64px and below. The icon uses SVG filters (glass, moon
// dust) that only a browser draws well, so it renders with Chromium through Playwright and writes
// .icns and .ico itself: `node scripts/icon.mjs` on any OS with Playwright's Chromium, then commit build/.
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';

const build = join(import.meta.dirname, '../build');
const svg = readFileSync(join(build, 'icon.svg'), 'utf8');
// 64px and smaller use icon-small.svg: fewer craters and thicker edges, so the moon stays crisp.
const svgSmall = readFileSync(join(build, 'icon-small.svg'), 'utf8');
let chromium;
try { ({ chromium } = createRequire(import.meta.url)('playwright')); } catch {
  console.error('Needs Playwright with its Chromium: npm i -g playwright && npx playwright install chromium'); process.exit(1);
}
const browser = await chromium.launch();
const page = await browser.newPage();
const cache = new Map();
async function png(size) {
  if (cache.has(size)) return cache.get(size);
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(`<body style="margin:0">${(size <= 64 ? svgSmall : svg).replace(/width="1024" height="1024"/, `width="${size}" height="${size}"`)}</body>`);
  const buf = await page.screenshot({ omitBackground: true, clip: { x: 0, y: 0, width: size, height: size } });
  cache.set(size, buf);
  return buf;
}

writeFileSync(join(build, 'icon.png'), await png(1024));

// .icns: 'icns' and the file length, then one entry per size: a type, its length, and a PNG.
const types = [['icp4', 16], ['icp5', 32], ['icp6', 64], ['ic07', 128], ['ic08', 256], ['ic09', 512], ['ic10', 1024],
  ['ic11', 32], ['ic12', 64], ['ic13', 256], ['ic14', 512]];
const entries = [];
for (const [type, size] of types) {
  const data = await png(size), head = Buffer.alloc(8);
  head.write(type, 0, 'ascii'); head.writeUInt32BE(data.length + 8, 4);
  entries.push(head, data);
}
const body = Buffer.concat(entries), top = Buffer.alloc(8);
top.write('icns', 0, 'ascii'); top.writeUInt32BE(body.length + 8, 4);
writeFileSync(join(build, 'icon.icns'), Buffer.concat([top, body]));

// .ico: a 6-byte header, one 16-byte entry per size, then each image as a PNG (Windows Vista and later).
const sizes = [16, 24, 32, 48, 64, 256];
const images = [];
for (const s of sizes) images.push(await png(s));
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
await browser.close();
