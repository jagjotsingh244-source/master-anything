// Generates the Master Anything moon logo: a cratered moon inside a drop of liquid glass.
// Usage: node docs/brand/moon.mjs docs/brand  (writes moon-icon.svg, moon-mark.svg, moon-icon-small.svg and
// moon-app.svg and moon-app-small.svg, the app icon on the macOS grid; copy them to build/icon.svg and
// build/icon-small.svg, then run node scripts/icon.mjs)
import { writeFileSync } from 'node:fs';
const out = process.argv[2] ?? '.';
function rng(seed) { let x = seed; return () => (x = (x * 16807) % 2147483647) / 2147483647; }
function blob(cx, cy, r, wobble, n, seed, rot = 0) {
  const rand = rng(seed), pts = [];
  for (let i = 0; i < n; i++) { const a = rot + (i / n) * Math.PI * 2, k = r * (1 + (rand() - .5) * 2 * wobble); pts.push([cx + k * Math.cos(a), cy + k * Math.sin(a)]); }
  let d = `M${pts[0].map((v) => v.toFixed(1))}`;
  for (let i = 0; i < n; i++) {
    const p0 = pts[(i - 1 + n) % n], p1 = pts[i], p2 = pts[(i + 1) % n], p3 = pts[(i + 2) % n];
    d += ` C${[p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6].map((v) => v.toFixed(1))} ${[p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6].map((v) => v.toFixed(1))} ${p2.map((v) => v.toFixed(1))}`;
  }
  return d + 'Z';
}
const C = 512, MR = 250;                       // moon centre and radius
const glass = blob(C, C + 4, 352, .035, 9, 17, .3);
// Craters: [dx, dy, r] relative to the moon's centre, in moon radii.
const craters = [[-.36, -.3, .17], [.3, -.08, .12], [.16, .44, .15], [-.46, .26, .09], [.04, -.5, .07], [-.06, .1, .045], [.5, -.4, .05]];

function svg({ bg = true, small = false, grid = false } = {}) {
  const cr = craters.filter((c) => !small || c[2] >= .11);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024" width="1024" height="1024">
<defs>
  <radialGradient id="bg" cx=".5" cy=".42" r=".8"><stop offset="0" stop-color="#1B1A22"/><stop offset="1" stop-color="#08080B"/></radialGradient>
  <radialGradient id="moon" cx=".36" cy=".32" r=".78">
    <stop offset="0" stop-color="#F4F1EC"/><stop offset=".5" stop-color="#CFCAC3"/><stop offset=".85" stop-color="#8F8A84"/><stop offset="1" stop-color="#6A6560"/>
  </radialGradient>
  <!-- the night side: lit from the upper left -->
  <radialGradient id="night" cx=".95" cy=".95" r="1.05">
    <stop offset="0" stop-color="#0B0B11" stop-opacity=".95"/><stop offset=".42" stop-color="#0B0B11" stop-opacity=".7"/><stop offset=".72" stop-color="#0B0B11" stop-opacity="0"/>
  </radialGradient>
  <radialGradient id="crater" cx=".58" cy=".6" r=".6">
    <stop offset="0" stop-color="#7C766F"/><stop offset=".7" stop-color="#9E978F"/><stop offset=".92" stop-color="#C9C3BB"/><stop offset="1" stop-color="#E8E3DC" stop-opacity="0"/>
  </radialGradient>
  <radialGradient id="glassFill" cx=".5" cy=".5" r=".5">
    <stop offset=".7" stop-color="#fff" stop-opacity=".02"/><stop offset=".92" stop-color="#C8D4E6" stop-opacity=".10"/><stop offset="1" stop-color="#E6EEF8" stop-opacity=".22"/>
  </radialGradient>
  <linearGradient id="edge" x1=".1" y1="0" x2=".9" y2="1">
    <stop offset="0" stop-color="#fff" stop-opacity=".95"/><stop offset=".35" stop-color="#fff" stop-opacity=".25"/>
    <stop offset=".65" stop-color="#fff" stop-opacity=".1"/><stop offset="1" stop-color="#FFD7B5" stop-opacity=".8"/>
  </linearGradient>
  <linearGradient id="edgeIn" x1=".9" y1="1" x2=".1" y2="0">
    <stop offset="0" stop-color="#fff" stop-opacity=".8"/><stop offset=".4" stop-color="#fff" stop-opacity=".12"/><stop offset="1" stop-color="#fff" stop-opacity="0"/>
  </linearGradient>
  <linearGradient id="spec" x1="0" y1="0" x2="1" y2="1">
    <stop offset="0" stop-color="#fff" stop-opacity=".9"/><stop offset="1" stop-color="#fff" stop-opacity="0"/>
  </linearGradient>
  <radialGradient id="caustic" cx=".5" cy=".5" r=".5">
    <stop offset="0" stop-color="#FFB27A" stop-opacity=".85"/><stop offset=".4" stop-color="#E58D64" stop-opacity=".35"/><stop offset="1" stop-color="#A4502E" stop-opacity="0"/>
  </radialGradient>
  <radialGradient id="halo" cx=".5" cy=".5" r=".5"><stop offset=".55" stop-color="#9FB4D8" stop-opacity=".12"/><stop offset="1" stop-color="#9FB4D8" stop-opacity="0"/></radialGradient>
  <clipPath id="moonClip"><circle cx="${C}" cy="${C}" r="${MR}"/></clipPath>
  <clipPath id="glassClip"><path d="${glass}"/></clipPath>
  <filter id="dust" x="0" y="0" width="100%" height="100%">
    <feTurbulence type="fractalNoise" baseFrequency=".012" numOctaves="4" seed="5" result="n"/>
    <feColorMatrix in="n" type="matrix" values="0 0 0 0 .35  0 0 0 0 .33  0 0 0 0 .31  0 -3 0 0 1.6"/>
    <feGaussianBlur stdDeviation="4"/>
  </filter>
  <filter id="maria" x="0" y="0" width="100%" height="100%">
    <feTurbulence type="fractalNoise" baseFrequency=".0045" numOctaves="3" seed="12" result="n"/>
    <feColorMatrix in="n" type="matrix" values="0 0 0 0 .40  0 0 0 0 .38  0 0 0 0 .37  0 0 -4.6 0 2.35"/>
    <feGaussianBlur stdDeviation="10"/>
  </filter>
  <filter id="b2" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="2"/></filter>
  <filter id="b8" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="8"/></filter>
  <filter id="b20" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="20"/></filter>
</defs>
${grid ? `<filter id="drop" x="-10%" y="-10%" width="120%" height="125%"><feGaussianBlur stdDeviation="12"/></filter>
<rect x="100" y="110" width="824" height="824" rx="185" fill="#000" opacity=".3" filter="url(#drop)"/>
<rect x="100" y="100" width="824" height="824" rx="185" fill="url(#bg)"/>
<g transform="translate(512 512) scale(.805) translate(-512 -512)">` : bg ? '<rect width="1024" height="1024" rx="228" fill="url(#bg)"/>' : ''}
<circle cx="${C}" cy="${C}" r="430" fill="url(#halo)"/>
<!-- moon -->
<circle cx="${C}" cy="${C}" r="${MR}" fill="url(#moon)"/>
<g clip-path="url(#moonClip)">
  ${small ? '' : '<rect width="1024" height="1024" filter="url(#maria)" opacity="1"/><rect width="1024" height="1024" filter="url(#dust)" opacity=".5"/>'}
  ${cr.map(([x, y, r]) => `<circle cx="${(C + x * MR).toFixed(1)}" cy="${(C + y * MR).toFixed(1)}" r="${(r * MR).toFixed(1)}" fill="url(#crater)" opacity=".6"/>
  <path d="M${(C + x * MR - r * MR * .8).toFixed(1)},${(C + y * MR + r * MR * .55).toFixed(1)} A${(r * MR).toFixed(1)},${(r * MR).toFixed(1)} 0 0 0 ${(C + x * MR + r * MR * .55).toFixed(1)},${(C + y * MR + r * MR * .8).toFixed(1)}" fill="none" stroke="#F4F0EA" stroke-opacity=".55" stroke-width="${small ? 5 : 3}" filter="url(#b2)"/>`).join('\n  ')}
  <circle cx="${C}" cy="${C}" r="${MR}" fill="url(#night)"/>
</g>
<!-- liquid glass -->
<path d="${glass}" fill="url(#glassFill)"/>
<g clip-path="url(#glassClip)">
  <path d="${glass}" fill="none" stroke="#9FB4D8" stroke-opacity=".16" stroke-width="80" filter="url(#b20)"/>
  <path d="${glass}" fill="none" stroke="#fff" stroke-opacity=".14" stroke-width="30" filter="url(#b8)"/>
  <path d="${glass}" transform="translate(${C} ${C}) scale(.915) translate(${-C} ${-C - 4})" fill="none" stroke="url(#edgeIn)" stroke-width="${small ? 6 : 2.5}" opacity=".8"/>
  <ellipse cx="${C + 135}" cy="${C + 268}" rx="140" ry="48" fill="url(#caustic)" filter="url(#b20)" transform="rotate(-28 ${C + 120} ${C + 255})"/>
  <path d="M${C - 290},${C - 40} C${C - 300},${C - 220} ${C - 170},${C - 320} ${C + 10},${C - 318} C${C - 140},${C - 290} ${C - 240},${C - 200} ${C - 290},${C - 40}Z" fill="url(#spec)" filter="url(#b2)" opacity=".8"/>
  <circle cx="${C - 205}" cy="${C - 215}" r="${small ? 16 : 11}" fill="#fff" opacity=".9" filter="url(#b2)"/>
</g>
<path d="${glass}" fill="none" stroke="url(#edge)" stroke-width="${small ? 9 : 4.5}"/>
<path d="${glass}" fill="none" stroke="#fff" stroke-opacity=".25" stroke-width="14" filter="url(#b8)"/>
${grid ? '</g>' : ''}</svg>`;
}
writeFileSync(`${out}/moon-icon.svg`, svg());
writeFileSync(`${out}/moon-mark.svg`, svg({ bg: false }));
writeFileSync(`${out}/moon-icon-small.svg`, svg({ small: true }));
writeFileSync(`${out}/moon-app-small.svg`, svg({ grid: true, small: true }));
writeFileSync(`${out}/moon-app.svg`, svg({ grid: true }).replace('<defs>', '<!-- Master Anything app icon (DECISION-moon-logo): a moon in a drop of liquid glass, on a black tile.\n     macOS icon grid: an 824px rounded square on a 1024px canvas. Made by docs/brand/moon.mjs. -->\n<defs>'));
