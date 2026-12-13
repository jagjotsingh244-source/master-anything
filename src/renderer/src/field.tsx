// The window's backdrop: a silver page with fine film grain, the dark sidebar's edge
// dissolving into it along an uneven curve, and a flock of black birds drawn in
// characters over the silver side. Everything is drawn here, with no image files:
// the grain is random noise made once on a canvas, the edge is an SVG path with a
// blur-and-grain filter, and the birds are a small flocking simulation.
// Birds keep clear of anything marked [data-clear] and of the reading column, scatter
// from the pointer, rest while Second Brain is open, and hold still for reduced motion.
import { useEffect, useRef, useState } from 'react';

const SIDE = 232; // sidebar width, as in styles.css

// ---- grain: one tile of random specks, used as a repeating background ----
function grainTile(dark: boolean, size = 320): string {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const x = c.getContext('2d')!;
  const img = x.createImageData(size, size);
  const v = dark ? 0 : 255;
  for (let i = 0; i < img.data.length; i += 4) {
    const r = Math.random();
    img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
    img.data[i + 3] = r > 0.6 ? Math.round(((r - 0.6) / 0.4) ** 2.6 * (dark ? 95 : 120)) : 0;
  }
  x.putImageData(img, 0, 0);
  return `url(${c.toDataURL()})`;
}

// ---- the edge: where the dark side meets the silver, never a straight line ----
// A sum of slow waves with random phases, plus two wide swells, in pixels from the sidebar's edge.
function edgePath(h: number, seed: number[]): string {
  const at = (y: number) => {
    const t = y / Math.max(h, 1);
    return 10 * Math.sin(t * 5.1 + seed[0]) + 6 * Math.sin(t * 11.7 + seed[1]) + 3 * Math.sin(t * 23 + seed[2]) +
      16 * Math.exp(-(((t - seed[3]) / 0.09) ** 2)) - 10 * Math.exp(-(((t - seed[4]) / 0.12) ** 2));
  };
  let d = `M0 -40 L${SIDE + 6 + at(0)} -40`;
  for (let y = 0; y <= h + 40; y += 8) d += ` L${(SIDE + 6 + at(y)).toFixed(1)} ${y}`;
  return d + ` L0 ${h + 40} Z`;
}

// ---- birds ----
interface Bird { x: number; y: number; vx: number; vy: number; s: number; phase: number; rate: number; glide: number; hide: number }
const RAMP = " .'`:;~o%8X#@";
const CW = 6, CH = 8; // a character cell, in CSS pixels, for a bird at scale 1
const UNIT = 5.4; // CSS pixels per bird unit at scale 1

function makeBirds(w: number, h: number): Bird[] {
  return Array.from({ length: 9 }, () => {
    const s = 0.75 + Math.random() * 0.75;
    return { x: SIDE + Math.random() * (w - SIDE), y: 40 + Math.random() * (h - 80), vx: 18 + Math.random() * 16, vy: (Math.random() - 0.5) * 8,
      s, phase: Math.random() * 6.28, rate: 4.5 + Math.random() * 2.5, glide: Math.random() * 3, hide: 0 };
  });
}

// How much ink a point holds: two wings bent like a gull's, meeting at a small body.
function ink(px: number, py: number, flap: number): number {
  const half = 9.5, lift = flap * 5.6; // wing span and how far the tips rise (negative: down)
  let best = 9;
  for (const side of [-1, 1]) {
    // shoulder (0,0) -> elbow -> tip, with the elbow raised less than the tip
    const ex = side * half * 0.45, ey = -lift * 0.55 - 0.6, tx = side * half, ty = -lift + 0.8;
    best = Math.min(best, seg(px, py, 0, 0, ex, ey), seg(px, py, ex, ey, tx, ty) + 0.25 + 0.09 * Math.abs(px)); // thinner toward the tips
  }
  best = Math.min(best, Math.hypot(px * 0.9, (py - 0.5) * 1.1) - 0.9); // body
  return Math.max(0, Math.min(1, 1.55 - best * 0.62));
}
function seg(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax, dy = by - ay;
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(px - ax - t * dx, py - ay - t * dy);
}

export function Field() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [h, setH] = useState(window.innerHeight);
  const [seed] = useState(() => [0, 0, 0].map(() => Math.random() * 6.28).concat(0.2 + Math.random() * 0.25, 0.6 + Math.random() * 0.25));

  useEffect(() => { // the grain tiles, made once
    const root = document.documentElement.style;
    root.setProperty('--grain-dark', grainTile(true));
    root.setProperty('--grain-light', grainTile(false));
  }, []);

  useEffect(() => {
    const cv = canvas.current!;
    const g = cv.getContext('2d')!;
    let w = 0, hh = 0, birds: Bird[] = [], raf = 0, last = performance.now();
    const still = matchMedia('(prefers-reduced-motion: reduce)');
    const pointer = { x: -1e4, y: -1e4 };
    const size = () => {
      const dpr = devicePixelRatio || 1;
      w = innerWidth; hh = innerHeight; setH(hh);
      cv.width = w * dpr; cv.height = hh * dpr; g.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (!birds.length) birds = makeBirds(w, hh);
    };
    // Text that sits straight on the silver: birds steer round it and fade as they pass behind it.
    // Cards (messages, the composer) are opaque, so birds simply fly behind them.
    const clear = () => [...document.querySelectorAll('[data-clear], .print, .top, .concept-head, .chat > .note')]
      .map((e) => e.getBoundingClientRect()).filter((r) => r.width && r.height);

    const step = (dt: number, rects: DOMRect[]) => {
      for (const b of birds) {
        let ax = 0, ay = 0;
        for (const o of birds) {
          if (o === b) continue;
          const dx = b.x - o.x, dy = b.y - o.y, d = Math.hypot(dx, dy);
          if (d < 70 && d > 0) { ax += (dx / d) * (70 - d) * 0.9; ay += (dy / d) * (70 - d) * 0.9; } // room of their own
          else if (d < 220) { ax += (o.vx - b.vx) * 0.03 + (o.x - b.x) * 0.002; ay += (o.vy - b.vy) * 0.03 + (o.y - b.y) * 0.002; } // flock
        }
        const pd = Math.hypot(b.x - pointer.x, b.y - pointer.y);
        if (pd < 140) { ax += ((b.x - pointer.x) / pd) * 900 / Math.max(pd, 20); ay += ((b.y - pointer.y) / pd) * 900 / Math.max(pd, 20); }
        let behind = 0;
        for (const r of rects) { // steer round the text, above or below, whichever is nearer
          const pad = 46 * b.s + 24;
          const ahead = b.x + b.vx * 1.2; // look a little ahead, so the turn starts early
          if (ahead > r.left - pad && b.x < r.right + pad && b.y > r.top - pad * 1.6 && b.y < r.bottom + pad * 1.6) ay += (b.y < (r.top + r.bottom) / 2 ? -1 : 1) * 120;
          const dx = Math.max(r.left - b.x, 0, b.x - r.right), dy = Math.max(r.top - b.y, 0, b.y - r.bottom);
          behind = Math.max(behind, 1 - Math.min(1, Math.hypot(dx, dy) / (pad + 10)));
          if (b.x > r.left - pad && b.x < r.right + pad && b.y > r.top - pad && b.y < r.bottom + pad) {
            const up = b.y < (r.top + r.bottom) / 2;
            ay += (up ? -1 : 1) * 520;
            if (b.y > r.top - 6 && b.y < r.bottom + 6) b.y += (up ? -1 : 1) * 60 * dt; // already over the text: slip out
          }
        }
        b.hide += (behind - b.hide) * Math.min(1, dt * 6); // fades behind text it can't avoid
        if (b.y < 30) ay += 40; if (b.y > hh - 30) ay -= 40;
        ay += Math.sin(b.phase * 0.07 + b.x * 0.004) * 6; // a little wander
        b.vx += ax * dt; b.vy += ay * dt;
        b.vx = Math.max(14, Math.min(64, b.vx)); // always onward, never racing
        b.vy = Math.max(-80, Math.min(80, b.vy)) * 0.985;
        b.x += b.vx * dt * b.s; b.y += b.vy * dt * b.s;
        if (b.x > w + 80) { b.x = SIDE - 80; b.y = 40 + Math.random() * (hh - 80); } // out at the right, back behind the dark side
        b.glide -= dt;
        if (b.glide < -1.6) b.glide = 1.5 + Math.random() * 4; // flap for a while, then glide
        b.phase += dt * b.rate * (b.glide > 0 ? 1 : 0.18);
      }
    };

    const draw = () => {
      g.clearRect(0, 0, w, hh);
      g.textBaseline = 'top';
      for (const b of [...birds].sort((a, c) => a.s - c.s)) {
        if (b.hide > 0.97) continue; // far birds first, small and faint
        const flap = b.glide > 0 ? Math.sin(b.phase) : 0.35;
        // The bird is drawn in its own units (wings 9 each side), one cell per UNIT;
        // a near bird has bigger cells and characters, not more of them.
        g.font = `${Math.round(8.5 * b.s + 1)}px ui-monospace, SFMono-Regular, Menlo, monospace`;
        const cw = CW * b.s, ch = CH * b.s, tilt = Math.atan2(b.vy, b.vx) * 0.6;
        const cos = Math.cos(tilt), sin = Math.sin(tilt);
        for (let gy = -8; gy <= 6; gy++) for (let gx = -13; gx <= 13; gx++) {
          const ux = (gx * CW) / UNIT, uy = (gy * CH) / UNIT;
          const lx = ux * cos + uy * sin, ly = -ux * sin + uy * cos;
          const a = ink(lx, ly, flap);
          if (a < 0.1) continue;
          const px = b.x + gx * cw, py = b.y + gy * ch, depth = (0.55 + 0.45 * Math.min(1, b.s)) * (1 - b.hide);
          const c = RAMP[Math.min(RAMP.length - 1, Math.round(a * (RAMP.length - 1)))];
          if (a > 0.74) { // the dense core: a black cell with a pale character cut into it
            g.fillStyle = `rgba(8,8,9,${(0.55 + 0.45 * a) * depth})`;
            g.fillRect(px - 0.5, py - 1, cw + 1, ch + 1);
            g.fillStyle = `rgba(200,200,195,${0.5 * depth})`;
          } else g.fillStyle = `rgba(8,8,9,${(0.4 + 0.6 * a) * depth})`;
          g.fillText(c, px, py);
        }
      }
    };

    const frame = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000); last = now;
      if (!document.querySelector('.brain')) { step(dt, clear()); draw(); }
      raf = requestAnimationFrame(frame);
    };
    const move = (e: PointerEvent) => { pointer.x = e.clientX; pointer.y = e.clientY; };
    const leave = () => { pointer.x = pointer.y = -1e4; };
    const start = () => {
      cancelAnimationFrame(raf);
      if (still.matches) { for (let i = 0; i < 60; i++) step(1 / 30, clear()); draw(); return; }
      last = performance.now(); raf = requestAnimationFrame(frame);
    };
    size(); start();
    addEventListener('resize', size); addEventListener('pointermove', move); document.addEventListener('pointerleave', leave);
    still.addEventListener('change', start);
    return () => {
      cancelAnimationFrame(raf); removeEventListener('resize', size); removeEventListener('pointermove', move);
      document.removeEventListener('pointerleave', leave); still.removeEventListener('change', start);
    };
  }, []);

  return (
    <div className="field" aria-hidden="true">
      <canvas ref={canvas} className="birds" />
      <svg className="edge" width={SIDE + 80} height={h}>
        <defs>
          {/* Blur the shape, then keep each pixel only where its ink beats a speck of noise: a dithered edge, like silver grain. */}
          <filter id="dissolve" x="-10%" y="0" width="130%" height="100%" colorInterpolationFilters="sRGB">
            <feGaussianBlur in="SourceAlpha" stdDeviation="15" result="soft" />
            <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="7" result="noise" />
            <feComposite in="soft" in2="noise" operator="arithmetic" k2="1.15" k3="-0.85" k4="0.12" result="diff" />
            <feComponentTransfer in="diff" result="mask"><feFuncA type="linear" slope="9" intercept="-0.2" /></feComponentTransfer>
            <feFlood floodColor="#0B0B0C" />
            <feComposite in2="mask" operator="in" />
          </filter>
        </defs>
        <path d={edgePath(h, seed)} filter="url(#dissolve)" />
      </svg>
      <div className="grain" />
      <div className="grain light" />
    </div>
  );
}
