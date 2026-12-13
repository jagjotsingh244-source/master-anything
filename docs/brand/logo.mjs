// Generates the Master Anything orb logo as SVG: a wobbly glass shell around a marbled core with a warm spark.
// Usage: node docs/brand/logo.mjs docs/brand  (writes logo-icon.svg, logo-mark.svg, logo-icon-small.svg)
import { writeFileSync } from 'node:fs';
const out = process.argv[2];
function rng(seed) { let x = seed; return () => (x = (x * 16807) % 2147483647) / 2147483647; }
// A closed, smooth blob: points round a circle with gentle radial wobble, joined by Catmull-Rom curves.
function blob(cx, cy, r, wobble, n, seed, rot = 0) {
  const rand = rng(seed), pts = [];
  for (let i = 0; i < n; i++) {
    const a = rot + (i / n) * Math.PI * 2, k = r * (1 + (rand() - .5) * 2 * wobble);
    pts.push([cx + k * Math.cos(a), cy + k * Math.sin(a)]);
  }
  let d = `M${pts[0][0].toFixed(1)},${pts[0][1].toFixed(1)}`;
  for (let i = 0; i < n; i++) {
    const p0 = pts[(i - 1 + n) % n], p1 = pts[i], p2 = pts[(i + 1) % n], p3 = pts[(i + 2) % n];
    const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6], c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
    d += ` C${c1.map((v) => v.toFixed(1))} ${c2.map((v) => v.toFixed(1))} ${p2.map((v) => v.toFixed(1))}`;
  }
  return d + 'Z';
}
const C = 512;
const shell = blob(C, C + 6, 338, .055, 13, 7, .2);
const core = blob(C + 8, C, 282, .05, 11, 31, .5);
const fine = blob(C + 4, C + 2, 262, .045, 11, 53, .9);

function svg({ bg = true, small = false } = {}) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024" width="1024" height="1024">
<defs>
  <radialGradient id="shellFill" cx=".4" cy=".36" r=".75">
    <stop offset="0" stop-color="#9A9694" stop-opacity=".5"/>
    <stop offset=".72" stop-color="#3F3C3B" stop-opacity=".78"/>
    <stop offset="1" stop-color="#262424" stop-opacity=".95"/>
  </radialGradient>
  <radialGradient id="coreFill" cx=".36" cy=".3" r=".85">
    <stop offset="0" stop-color="#CFC6C2"/>
    <stop offset=".45" stop-color="#A2958F"/>
    <stop offset=".8" stop-color="#6F625D"/>
    <stop offset="1" stop-color="#4A403D"/>
  </radialGradient>
  <radialGradient id="shade" cx=".78" cy=".82" r=".75">
    <stop offset="0" stop-color="#1B1514" stop-opacity=".8"/>
    <stop offset="1" stop-color="#1B1514" stop-opacity="0"/>
  </radialGradient>
  <radialGradient id="warm" cx=".5" cy=".5" r=".5">
    <stop offset="0" stop-color="#FF9A4D" stop-opacity=".95"/>
    <stop offset=".18" stop-color="#E0683A" stop-opacity=".5"/>
    <stop offset=".55" stop-color="#A4502E" stop-opacity=".22"/>
    <stop offset="1" stop-color="#A4502E" stop-opacity="0"/>
  </radialGradient>
  <radialGradient id="spark" cx=".5" cy=".5" r=".5">
    <stop offset="0" stop-color="#FFFBEA"/>
    <stop offset=".35" stop-color="#FFD58A"/>
    <stop offset=".7" stop-color="#FF8A3D" stop-opacity=".6"/>
    <stop offset="1" stop-color="#FF8A3D" stop-opacity="0"/>
  </radialGradient>
  <linearGradient id="rim" x1="0" y1=".2" x2="1" y2=".8">
    <stop offset="0" stop-color="#fff" stop-opacity=".9"/>
    <stop offset=".3" stop-color="#fff" stop-opacity=".25"/>
    <stop offset=".6" stop-color="#fff" stop-opacity=".08"/>
    <stop offset="1" stop-color="#fff" stop-opacity=".75"/>
  </linearGradient>
  <radialGradient id="halo" cx=".5" cy=".5" r=".5">
    <stop offset=".6" stop-color="#fff" stop-opacity=".10"/>
    <stop offset="1" stop-color="#fff" stop-opacity="0"/>
  </radialGradient>
  <radialGradient id="bgFill" cx=".5" cy=".45" r=".75">
    <stop offset="0" stop-color="#1A1918"/>
    <stop offset="1" stop-color="#0B0B0B"/>
  </radialGradient>
  <clipPath id="clipShell"><path d="${shell}"/></clipPath>
  <clipPath id="clipCore"><path d="${core}"/></clipPath>
  <filter id="marble" x="0" y="0" width="100%" height="100%">
    <feTurbulence type="turbulence" baseFrequency=".0042 .0058" numOctaves="4" seed="9" result="n"/>
    <feColorMatrix in="n" type="matrix" values="0 0 0 0 .20  0 0 0 0 .17  0 0 0 0 .16  -5.5 0 0 0 1.05" result="veins"/>
    <feGaussianBlur in="veins" stdDeviation="3.2"/>
  </filter>
  <filter id="patches" x="0" y="0" width="100%" height="100%">
    <feTurbulence type="fractalNoise" baseFrequency=".0065" numOctaves="3" seed="21" result="n"/>
    <feColorMatrix in="n" type="matrix" values="0 0 0 0 .22  0 0 0 0 .18  0 0 0 0 .17  0 0 -3.6 0 2.05"/>
    <feGaussianBlur stdDeviation="9"/>
  </filter>
  <filter id="cloud" x="0" y="0" width="100%" height="100%">
    <feTurbulence type="fractalNoise" baseFrequency=".009" numOctaves="4" seed="11" result="n"/>
    <feColorMatrix in="n" type="matrix" values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 0 0 -2.2 1.35"/>
    <feGaussianBlur stdDeviation="6"/>
  </filter>
  <filter id="wob" x="-10%" y="-10%" width="120%" height="120%">
    <feTurbulence type="fractalNoise" baseFrequency=".012" numOctaves="2" seed="3" result="t"/>
    <feDisplacementMap in="SourceGraphic" in2="t" scale="${small ? 0 : 14}" xChannelSelector="R" yChannelSelector="G"/>
  </filter>
  <filter id="hair" x="-5%" y="-5%" width="110%" height="110%"><feGaussianBlur stdDeviation="1.2"/></filter>
  <filter id="soft" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="5"/></filter>
  <filter id="glow" x="-100%" y="-100%" width="300%" height="300%"><feGaussianBlur stdDeviation="${small ? 10 : 7}"/></filter>
  <filter id="inner" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="16"/></filter>
</defs>
${bg ? '<rect width="1024" height="1024" rx="228" fill="url(#bgFill)"/>' : ''}
<circle cx="${C}" cy="${C}" r="420" fill="url(#halo)"/>
<g filter="url(#wob)">
  <!-- glass shell -->
  <path d="${shell}" fill="url(#shellFill)"/>
  ${small ? '' : `<g clip-path="url(#clipShell)" opacity=".35"><rect width="1024" height="1024" filter="url(#marble)"/></g>`}
  <!-- the shell's inner dark band, where the glass is thickest -->
  <path d="${shell}" fill="none" stroke="#141313" stroke-opacity=".55" stroke-width="54" clip-path="url(#clipShell)" filter="url(#inner)"/>
  <!-- marbled core -->
  <path d="${core}" fill="url(#coreFill)" opacity=".92"/>
  ${small ? '' : `<g clip-path="url(#clipCore)"><rect width="1024" height="1024" filter="url(#patches)" opacity=".95"/><rect width="1024" height="1024" filter="url(#marble)" opacity="1"/><rect width="1024" height="1024" filter="url(#cloud)" opacity=".18"/></g>`}
  <path d="${core}" fill="url(#shade)"/>
  <path d="${core}" fill="none" stroke="#2A2626" stroke-opacity=".5" stroke-width="30" clip-path="url(#clipCore)" filter="url(#inner)"/>
  <path d="${fine}" fill="none" stroke="#fff" stroke-opacity=".22" stroke-width="3" filter="url(#soft)"/>
  <path d="${core}" fill="none" stroke="url(#rim)" stroke-width="3" opacity=".55" filter="url(#hair)"/>
  <!-- rim light on the shell -->
  <path d="${shell}" fill="none" stroke="url(#rim)" stroke-width="${small ? 10 : 4}" opacity=".9" filter="url(#hair)"/>
  <path d="${shell}" fill="none" stroke="#fff" stroke-opacity=".35" stroke-width="18" filter="url(#soft)" clip-path="url(#clipShell)"/>
</g>
<!-- warm light inside, and the spark -->
<circle cx="${C - 22}" cy="${C + 10}" r="${small ? 240 : 290}" fill="url(#warm)" style="mix-blend-mode:screen"/>
<ellipse cx="${C - 26}" cy="${C - 14}" rx="${small ? 34 : 26}" ry="${small ? 40 : 32}" fill="url(#spark)" filter="url(#glow)"/>
<ellipse cx="${C - 26}" cy="${C - 14}" rx="${small ? 14 : 9}" ry="${small ? 17 : 12}" fill="#FFF6DD"/>
</svg>`;
}
writeFileSync(`${out}/logo-icon.svg`, svg());
writeFileSync(`${out}/logo-mark.svg`, svg({ bg: false }));
writeFileSync(`${out}/logo-icon-small.svg`, svg({ small: true }));
