// The Second Brain's sky, drawn as particles on one canvas. Each goal is a tilted galaxy of a few thousand
// points that turns slowly and drifts about the window. Open a goal and it settles in the middle, smaller,
// while its subjects come out of it as planets: spheres of points that turn and breathe, sized by how many
// concepts you know in them. Open a planet and everything else fades while it glides left and grows; its
// next concepts glow round it as moons. Every move eases toward where it should be, so opening and closing
// play the same motion forwards and back. Names are HTML buttons laid over the canvas, so they read crisply
// and take the keyboard.

// A label's counts, "N next" set apart so the next step stands out.
const subText = (el: Element, sub: string) => el.replaceChildren(...sub.split(/(\d+ next)/).filter(Boolean).map((t) => {
  if (!/^\d+ next$/.test(t)) return document.createTextNode(t);
  const e = document.createElement('em'); e.textContent = t; return e;
}));
export type Body = { id: string; name: string; sub: string; n: number; color: string };
export type World = Body & { moons: { name: string; shared: boolean }[] };
export type Hand = { goal(id: string): void; planet(subject: string): void; empty(): void; right(): number };

const TAU = Math.PI * 2;
const hash = (s: string) => { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; };
function rng(seed: number) { // mulberry32
  return () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const rgb = (hex: string): [number, number, number] => [parseInt(hex.slice(1, 3), 16) / 255, parseInt(hex.slice(3, 5), 16) / 255, parseInt(hex.slice(5, 7), 16) / 255];
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));

type Pose = { x: number; y: number; s: number; a: number };
type Thing = { c: Pose; t: Pose; alive: boolean; el: HTMLButtonElement };
type Galaxy = Body & Thing & { pts: Float32Array; incl: number; roll: number; spin: number; wx: number; wy: number; vx: number; vy: number; wob: number; tint: [number, number, number] };
type Planet = World & Thing & { pts: Float32Array; seed: number; ang: number; tint: [number, number, number]; goal: string; moonEls: HTMLSpanElement[] };

// A galaxy as in the reference: one broad, dense disk of fine speckles from a dark core out to a soft
// edge, a little denser along two faint arms and a ring two thirds out, with loose stars round it. Each
// point keeps six numbers: radius, angle, height, brightness, colour (0 white to 1 blue-violet), twinkle.
function galaxyPts(n: number, seed: number) {
  const r = rng(seed), g = () => (r() + r() + r() + r() - 2) / 2, a = new Float32Array(n * 6);
  for (let i = 0; i < n; i++) {
    const u = r();
    let rad: number, th = r() * TAU;
    if (u < .9) {
      rad = .2 + .86 * r() ** .72; // a broad disk with a small dark core
      if (r() < .2) rad = .62 + g() * .14; // a ring two thirds out
      if (r() < .22) th = Math.floor(r() * 2) * Math.PI + Math.log(rad + .05) * 2.6 + g() * .5; // two faint arms
      rad += g() * .05;
    } else rad = .25 + r() * 1.25; // loose stars
    a[i * 6] = Math.max(.12, rad);
    a[i * 6 + 1] = th;
    a[i * 6 + 2] = g() * (.035 + .05 * Math.max(0, 1 - rad)) + (u >= .9 ? g() * .12 : 0);
    a[i * 6 + 3] = (.3 + .7 * r() ** 1.8) * (rad > 1.05 ? .7 : 1);
    a[i * 6 + 4] = r() < .22 ? .45 + .55 * r() : r() * .2;
    a[i * 6 + 5] = r() * TAU;
  }
  return a;
}
// A planet as in the reference: points spread evenly over a sphere, one in ten larger.
function planetPts(n: number, seed: number) {
  const r = rng(seed), a = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) {
    const y = 1 - 2 * (i + .5) / n, rad = Math.sqrt(1 - y * y), p = i * 2.399963 + (r() - .5) * .25;
    a[i * 4] = Math.cos(p) * rad; a[i * 4 + 1] = y; a[i * 4 + 2] = Math.sin(p) * rad;
    a[i * 4 + 3] = r() < .1 ? -(.7 + .3 * r()) : .45 + .55 * r(); // negative: a large point
  }
  return a;
}

export function makeCosmos(box: HTMLElement, hand: Hand) {
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const cv = document.createElement('canvas'), layer = document.createElement('div');
  cv.className = 'cosmos-sky'; layer.className = 'cosmos-names';
  box.append(cv, layer);
  const ctx = cv.getContext('2d')!;
  let w = 0, h = 0, dpr = 1, W = 0, H = 0, img: ImageData, acc = new Float32Array(0), mark = new Uint8Array(0);
  let touched = new Int32Array(0), nt = 0, drawn = new Int32Array(0), nd = 0;
  const galaxies = new Map<string, Galaxy>(), planets = new Map<string, Planet>();
  let focus: string | undefined, open: string | undefined, hover: Planet | undefined;
  let T = 0, orbit = 0, moonSpin = 0, last = performance.now(), raf = 0, first = true;

  const size = () => {
    dpr = Math.min(devicePixelRatio || 1, 2);
    w = box.clientWidth; h = box.clientHeight;
    W = Math.max(1, Math.round(w * dpr)); H = Math.max(1, Math.round(h * dpr));
    cv.width = W; cv.height = H;
    img = ctx.createImageData(W, H);
    acc = new Float32Array(W * H * 3); mark = new Uint8Array(W * H);
    touched = new Int32Array(W * H); drawn = new Int32Array(W * H); nt = nd = 0;
  };
  // The sky behind: small stars that twinkle, and now and then a falling star (owner, 2026-12-13).
  const sr = rng(7), stars: number[][] = [];
  for (let i = 0; i < 420; i++) { // x, y (0 to 1), radius, brightness, twinkle speed, phase, warmth
    const big = sr() < .06;
    stars.push([sr(), sr(), big ? .75 + sr() * .3 : .35 + sr() * .35, big ? .9 + sr() * .3 : .42 + sr() * .4, .4 + sr() * 1.6, sr() * 6.28, sr()]);
  }
  type Fall = { x: number; y: number; vx: number; vy: number; t: number; life: number; len: number };
  const falls: Fall[] = [];
  let nextFall = 2.2;
  const ro = new ResizeObserver(() => { size(); settle(); });
  ro.observe(box); size();

  // Light added into the buffer, one pixel shared between four so slow motion stays smooth.
  const add = (i: number, r: number, g: number, b: number) => {
    if (!mark[i]) { mark[i] = 1; touched[nt++] = i; }
    acc[i * 3] += r; acc[i * 3 + 1] += g; acc[i * 3 + 2] += b;
  };
  const dot = (x: number, y: number, rad: number, r: number, g: number, b: number) => {
    x *= dpr; y *= dpr; rad *= dpr;
    if (rad <= .8) {
      const x0 = Math.floor(x - .5), y0 = Math.floor(y - .5), fx = x - .5 - x0, fy = y - .5 - y0;
      if (x0 < 0 || y0 < 0 || x0 + 1 >= W || y0 + 1 >= H) return;
      const k = rad / .8 * 1.25, i = y0 * W + x0;
      add(i, r * k * (1 - fx) * (1 - fy), g * k * (1 - fx) * (1 - fy), b * k * (1 - fx) * (1 - fy));
      add(i + 1, r * k * fx * (1 - fy), g * k * fx * (1 - fy), b * k * fx * (1 - fy));
      add(i + W, r * k * (1 - fx) * fy, g * k * (1 - fx) * fy, b * k * (1 - fx) * fy);
      add(i + W + 1, r * k * fx * fy, g * k * fx * fy, b * k * fx * fy);
      return;
    }
    const x0 = Math.max(0, Math.floor(x - rad - 1)), x1 = Math.min(W - 1, Math.ceil(x + rad + 1));
    const y0 = Math.max(0, Math.floor(y - rad - 1)), y1 = Math.min(H - 1, Math.ceil(y + rad + 1));
    for (let py = y0; py <= y1; py++) for (let px = x0; px <= x1; px++) {
      const c = clamp(rad + .5 - Math.hypot(px + .5 - x, py + .5 - y), 0, 1);
      if (c > 0) add(py * W + px, r * c, g * c, b * c);
    }
  };
  const glow = (x: number, y: number, rad: number, r: number, g: number, b: number) => {
    const X = x * dpr, Y = y * dpr, R = rad * dpr;
    const x0 = Math.max(0, Math.floor(X - R)), x1 = Math.min(W - 1, Math.ceil(X + R)), y0 = Math.max(0, Math.floor(Y - R)), y1 = Math.min(H - 1, Math.ceil(Y + R));
    for (let py = y0; py <= y1; py++) for (let px = x0; px <= x1; px++) {
      const d = Math.hypot(px + .5 - X, py + .5 - Y) / R;
      if (d < 1) { const c = (1 - d) ** 2.2; add(py * W + px, r * c, g * c, b * c); }
    }
  };
  const flush = () => {
    const d = img.data;
    for (let j = 0; j < nd; j++) d[drawn[j] * 4 + 3] = 0; // last frame's light
    for (let j = 0; j < nt; j++) {
      const i = touched[j], r = acc[i * 3], g = acc[i * 3 + 1], b = acc[i * 3 + 2], a = Math.min(1, Math.max(r, g, b));
      if (a > .002) { d[i * 4] = Math.min(255, r / a * 255); d[i * 4 + 1] = Math.min(255, g / a * 255); d[i * 4 + 2] = Math.min(255, b / a * 255); d[i * 4 + 3] = a * 255; }
      acc[i * 3] = acc[i * 3 + 1] = acc[i * 3 + 2] = 0; mark[i] = 0;
    }
    [drawn, touched] = [touched, drawn]; nd = nt; nt = 0;
    ctx.putImageData(img, 0, 0);
  };

  const label = (cls: string, onClick: () => void) => {
    const el = document.createElement('button');
    el.className = 'cosmos-name ' + cls; el.innerHTML = '<b></b><span></span>';
    el.addEventListener('click', (e) => { e.stopPropagation(); onClick(); });
    layer.append(el);
    return el;
  };
  const scale = () => clamp(Math.min(w - 40, h) / 820, .62, 1.15);
  let room = 1; // shrinks the galaxies when the window can't hold them all
  const galaxyR = (g: Body) => Math.min(200, 112 + 16 * Math.sqrt(g.n)) * scale() * room;
  const planetR = (p: Body) => Math.min(92, 28 + 11 * Math.sqrt(p.n)) * scale();

  // Where everything wants to be, worked out every frame; the poses ease toward it.
  function aim(dt: number) {
    const right = hand.right(), A = w - right, cx = A / 2, cy = h / 2 + 30;
    const list = [...galaxies.values()].filter((g) => g.alive);
    // Galaxies wander the whole window, keep their room and turn back from its edges.
    for (const g of list) {
      const R = galaxyR(g);
      if (!reduced) {
        g.wob += dt * (.15 + (hash(g.id) % 100) / 900);
        g.vx += Math.cos(g.wob * 1.3 + g.incl * 7) * 5 * dt; g.vy += Math.sin(g.wob + g.roll * 5) * 4 * dt;
        for (const o of list) {
          if (o === g) continue;
          const dx = g.wx - o.wx, dy = (g.wy - o.wy) * 1.45, d = Math.hypot(dx, dy) || 1, room = R + galaxyR(o) + 60;
          if (d < room) { g.vx += dx / d * (room - d) * .9 * dt; g.vy += dy / d * (room - d) * .6 * dt; }
        }
        const mx = R * .9 + 20;
        if (g.wx < mx) g.vx += (mx - g.wx) * .6 * dt; if (g.wx > w - mx) g.vx -= (g.wx - w + mx) * .6 * dt;
        const top = R * .5 + 50, bottom = h - R * .62 - 80;
        if (g.wy < top) g.vy += (top - g.wy) * .6 * dt; if (g.wy > bottom) g.vy -= (g.wy - bottom) * .9 * dt;
        const v = Math.hypot(g.vx, g.vy), fast = 11;
        if (v > fast) { g.vx *= fast / v; g.vy *= fast / v; }
        g.wx += g.vx * dt; g.wy += g.vy * dt;
      }
      if (!focus) g.t = { x: g.wx, y: g.wy, s: 1, a: 1 };
      else if (g.id === focus) g.t = { x: cx, y: cy, s: open ? 1.4 : .7, a: 0 }; // it gives way to its planets
      else { const dx = g.wx - cx, dy = g.wy - cy, d = Math.hypot(dx, dy) || 1; g.t = { x: g.wx + dx / d * 260, y: g.wy + dy / d * 160, s: .7, a: 0 }; }
    }
    // Planets orbit the goal in focus on flattened circles, the subject with most lessons nearest.
    const ps = [...planets.values()].filter((p) => p.alive), n = ps.length;
    const fit = Math.min(A * .36, (h * .36) / .6);
    ps.forEach((p, i) => {
      const r = fit * (n === 1 ? .62 : .42 + .58 * i / (n - 1)), a = p.ang + orbit * .15 * Math.pow(180 / r, 1.2);
      const x = cx + Math.cos(a) * r, y = cy + Math.sin(a) * r * .6;
      if (!open) p.t = { x, y, s: 1, a: 1 };
      else if (p.id === open) { const big = clamp(Math.min(A * .3, h * .33), 120, 300); p.t = { x: cx, y: cy, s: big / planetR(p), a: 1 }; }
      else p.t = { x: cx + (x - cx) * 1.5, y: cy + (y - cy) * 1.5, s: .4, a: 0 };
    });
    for (const p of planets.values()) if (!p.alive) { const g = galaxies.get(p.goal); p.t = { x: g?.c.x ?? p.c.x, y: g?.c.y ?? p.c.y, s: .05, a: 0 }; }
  }

  // New galaxies start apart: their room is made by pushing, before any is seen.
  function settle() {
    const list = [...galaxies.values()].filter((g) => g.alive);
    room = 1;
    const need = list.reduce((t, g) => t + (2 * galaxyR(g) + 60) * (galaxyR(g) * 1.3 + 80), 0);
    room = clamp(Math.sqrt((w - 60) * (h - 150) * .62 / Math.max(need, 1)), .55, 1);
    for (let it = 0; it < 240; it++) for (const g of list) {
      const R = galaxyR(g);
      for (const o of list) {
        if (o === g) continue;
        const dx = g.wx - o.wx, dy = (g.wy - o.wy) * 1.45, d = Math.hypot(dx, dy) || 1, room = R + galaxyR(o) + 60;
        if (d < room) { g.wx += dx / d * (room - d) * .05; g.wy += dy / d * (room - d) * .04; }
      }
      g.wx = clamp(g.wx, R * .9 + 20, w - R * .9 - 20); g.wy = clamp(g.wy, R * .5 + 50, h - R * .62 - 80);
    }
    for (const g of list) if (g.c.a === 0) { g.c.x = g.wx; g.c.y = g.wy; }
  }

  function ease(t: Thing, k: number) {
    t.c.x += (t.t.x - t.c.x) * k; t.c.y += (t.t.y - t.c.y) * k; t.c.s += (t.t.s - t.c.s) * k; t.c.a += (t.t.a - t.c.a) * k;
  }

  function sky(dt: number) {
    const n = Math.min(stars.length, Math.round(w * h / 2600)); // about the same density at any size
    for (let i = 0; i < n; i++) {
      const [x, y, rad, b, sp, ph, warm] = stars[i];
      const tw = reduced ? 1 : .65 + .35 * Math.sin(T * sp + ph);
      const k = b * tw;
      dot(x * w, y * h, rad, k * (.88 + .12 * warm), k * .92, k * (1 - .1 * warm));
    }
    if (reduced) return;
    nextFall -= dt;
    if (nextFall <= 0) { // from the upper part, falling down and to the left or right
      nextFall = 3 + Math.random() * 5;
      const dir = Math.random() < .5 ? -1 : 1, a = (.32 + Math.random() * .3), v = 520 + Math.random() * 380;
      falls.push({ x: w * (.15 + Math.random() * .7), y: h * Math.random() * .4, vx: dir * Math.cos(a) * v, vy: Math.sin(a) * v,
        t: 0, life: .75 + Math.random() * .5, len: 110 + Math.random() * 110 });
    }
    for (let i = falls.length - 1; i >= 0; i--) {
      const f = falls[i];
      f.t += dt; f.x += f.vx * dt; f.y += f.vy * dt;
      if (f.t > f.life) { falls.splice(i, 1); continue; }
      const u = f.t / f.life, fade = Math.min(1, u * 6) * (1 - u) ** 1.5, v = Math.hypot(f.vx, f.vy), ux = f.vx / v, uy = f.vy / v;
      const steps = Math.ceil(f.len / .7);
      for (let j = 0; j < steps; j++) { // the trail thins and dims behind the head
        const q = j / steps, x = f.x - ux * f.len * q, y = f.y - uy * f.len * q, c = fade * .75 * (1 - q) ** 1.8;
        dot(x, y, .75 * (1 - q) + .3, c * .95, c * .97, c);
      }
      dot(f.x, f.y, 1.1, fade, fade, fade);
      glow(f.x, f.y, 9, fade * .45, fade * .48, fade * .6);
    }
  }
  function paint() {
    for (const g of galaxies.values()) {
      const { x: cx, y: cy, s, a } = g.c;
      if (a < .004) continue;
      const R = galaxyR(g) * s, ci = Math.cos(g.incl), si = Math.sin(g.incl), cr = Math.cos(g.roll), sr = Math.sin(g.roll), pts = g.pts;
      const [tr, tg, tb] = g.tint, grow = clamp(.85 + .15 * s, .7, 1.3);
      for (let i = 0; i < pts.length; i += 6) {
        const rad = pts[i], th = pts[i + 1] + g.spin * (.6 / (rad + .3)), X = rad * Math.cos(th), Z = rad * Math.sin(th), Y = pts[i + 2];
        const y1 = Y * ci - Z * si, z1 = Y * si + Z * ci;
        const sx = X * cr - y1 * sr, sy = X * sr + y1 * cr;
        const b = pts[i + 3], blue = pts[i + 4], tw = .62 + .38 * Math.sin(T * (1.2 + b * 2.5) + pts[i + 5]);
        const k = b * tw * a * (.75 + .18 * z1) * .95;
        // white speckles with blue and violet among them, as in the reference
        const cr_ = tr * (1 - blue) + .5 * blue, cg = tg * (1 - blue) + .52 * blue, cb = tb * (1 - blue) + 1 * blue;
        dot(cx + sx * R, cy + sy * R, (b > .8 ? 1.05 : .62) * grow, cr_ * k, cg * k, cb * k);
      }
    }
    for (const p of planets.values()) {
      const { x: cx, y: cy, s, a } = p.c;
      if (a < .004) continue;
      const R = planetR(p) * s, rot = T * .32 + p.seed * TAU, cR = Math.cos(rot), sR = Math.sin(rot), ct = Math.cos(.38), st = Math.sin(.38);
      const breathe = 1 + .03 * Math.sin(T * .9 + p.seed * 9), pts = p.pts, grow = clamp(Math.sqrt(R / 40), .85, 2.1);
      const [tr, tg, tb] = p.tint;
      for (let i = 0; i < pts.length; i += 4) {
        const x = pts[i], y = pts[i + 1], z = pts[i + 2], b = pts[i + 3];
        const wv = breathe * (1 + .05 * Math.sin(x * 3.1 + T * 1.3 + p.seed * 7) * Math.sin(y * 2.7 - T * .9) + .025 * Math.sin(z * 4 + T * 1.7));
        const x1 = x * cR - z * sR, z1 = x * sR + z * cR, y2 = y * ct - z1 * st, z2 = y * st + z1 * ct;
        const d = (z2 + 1) / 2, big = b < 0, k = (.14 + .86 * d * d) * Math.abs(b) * a;
        dot(cx + x1 * R * wv, cy + y2 * R * wv, (big ? .95 + .75 * d : .5 + .35 * d) * grow, tr * k, tg * k, tb * k);
      }
      // Moons: the next concepts, glowing round an opened planet.
      const on = p.id === open && p.alive, m = p.moons.length;
      const show = on ? clamp((p.c.s - 1) / Math.max(.01, p.t.s - 1), 0, 1) ** 3 * a : 0;
      p.moonEls.forEach((el, j) => {
        const aa = -Math.PI / 2 + j * TAU / Math.max(m, 1) + moonSpin, rr = R * 1.22 + 14;
        const mx = cx + Math.cos(aa) * rr, my = cy + Math.sin(aa) * rr * .86;
        if (show > .01) {
          glow(mx, my, 16, .5 * show, .3 * show, .16 * show);
          dot(mx, my, 2.6, 1.6 * show, 1.15 * show, .8 * show);
          if (p.moons[j].shared) for (let q = 0; q < 36; q++) dot(mx + Math.cos(q / 36 * TAU) * 7, my + Math.sin(q / 36 * TAU) * 7, .5, .55 * show, .42 * show, .3 * show);
        }
        const side = Math.cos(aa);
        el.style.opacity = String(show);
        el.style.transform = `translate(${mx + side * 14}px, ${my}px) translate(${side > .3 ? '0' : side < -.3 ? '-100%' : '-50%'}, -50%)`;
      });
    }
  }

  function names() {
    for (const g of galaxies.values()) {
      const R = galaxyR(g) * g.c.s;
      g.el.style.opacity = String(clamp(g.c.a * (focus ? 0 : 1) * 1.2, 0, 1));
      g.el.style.transform = `translate(${g.c.x}px, ${g.c.y + R * .62 + 14}px) translate(-50%, 0)`;
      g.el.tabIndex = focus ? -1 : 0;
    }
    for (const p of planets.values()) {
      const R = planetR(p) * p.c.s, vis = p.alive && (!open || p.id !== open) ? p.c.a : 0;
      p.el.style.opacity = String(open ? Math.min(vis, 1 - clamp(p.c.s - 1, 0, 1)) : vis);
      p.el.style.transform = `translate(${p.c.x}px, ${p.c.y + R + 12}px) translate(-50%, 0)`;
      p.el.tabIndex = p.alive && !open ? 0 : -1;
    }
  }

  function frame(now: number) {
    const dt = Math.min(.05, (now - last) / 1000);
    last = now;
    if (!reduced) {
      T += dt; moonSpin += dt * .03;
      for (const g of galaxies.values()) g.spin += dt * .5; // a visible turn, the core faster than the edge
      if (!hover && !open) orbit += dt;
    }
    aim(dt);
    const k = first || reduced ? 1 : 1 - Math.exp(-dt * 3.4);
    first = false;
    for (const g of galaxies.values()) ease(g, k);
    for (const p of planets.values()) ease(p, k);
    for (const [id, g] of galaxies) if (!g.alive && g.c.a < .005) { g.el.remove(); galaxies.delete(id); }
    for (const [id, p] of planets) if (!p.alive && p.c.a < .005) { p.el.remove(); p.moonEls.forEach((e) => e.remove()); planets.delete(id); }
    sky(dt); paint(); flush(); names();
    raf = requestAnimationFrame(frame);
  }

  // Pointer: a planet or a galaxy under it, by its shape; hovering a planet holds the orbits still.
  const hit = (x: number, y: number): { g?: Galaxy; p?: Planet } => {
    for (const p of planets.values()) if (p.alive && p.c.a > .5 && Math.hypot(x - p.c.x, y - p.c.y) < planetR(p) * p.c.s + 8) return { p };
    if (!focus) for (const g of galaxies.values()) {
      if (!g.alive || g.c.a < .5) continue;
      const R = galaxyR(g) * g.c.s, dx = x - g.c.x, dy = y - g.c.y, u = dx * Math.cos(g.roll) + dy * Math.sin(g.roll), v = -dx * Math.sin(g.roll) + dy * Math.cos(g.roll);
      if ((u / (R * 1.05)) ** 2 + (v / (R * (Math.sin(g.incl) + .14))) ** 2 < 1) return { g };
    }
    return {};
  };
  const at = (e: PointerEvent | MouseEvent) => { const r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top] as const; };
  cv.addEventListener('pointermove', (e) => {
    const { g, p } = hit(...at(e));
    hover = p && !open ? p : undefined;
    cv.style.cursor = (p && p.id !== open) || g ? 'pointer' : 'default';
  });
  cv.addEventListener('pointerleave', () => { hover = undefined; });
  cv.addEventListener('click', (e) => {
    const { g, p } = hit(...at(e));
    if (p) { if (p.id !== open) hand.planet(p.id); }
    else if (g) hand.goal(g.id);
    else hand.empty();
  });

  raf = requestAnimationFrame(frame);
  return {
    set(goals: Body[], worlds: World[], f?: string, o?: string) {
      focus = f; open = o;
      const ids = new Set(goals.map((g) => g.id));
      for (const g of galaxies.values()) if (!ids.has(g.id)) { g.alive = false; g.t.a = 0; }
      goals.forEach((b, i) => {
        let g = galaxies.get(b.id);
        if (!g) {
          const r = rng(hash(b.id)), ga = i * 2.399963, rr = Math.sqrt(i + .5) / Math.sqrt(goals.length + .5);
          const wx = w / 2 + Math.cos(ga) * rr * w * .34, wy = h / 2 + 20 + Math.sin(ga) * rr * h * .3;
          g = { ...b, pts: galaxyPts(Math.round(clamp(9000 + 300 * b.n, 9000, 14000)), hash(b.id)), incl: .44 + r() * .06, roll: -.34 - r() * .1,
            spin: r() * TAU, wx, wy, vx: (r() - .5) * 8, vy: (r() - .5) * 6, wob: r() * 9, tint: [0, 0, 0], alive: true,
            c: { x: wx, y: wy, s: .85, a: 0 }, t: { x: wx, y: wy, s: 1, a: 1 }, el: label('galaxy-name', () => hand.goal(b.id)) };
          galaxies.set(b.id, g);
        }
        Object.assign(g, b, { alive: true });
        const [r, gg, bb] = rgb(b.color); // a bluish white, touched with the goal's colour
        g.tint = [.86 + .1 * r, .88 + .08 * gg, .95 + .05 * bb];
        g.el.querySelector('b')!.textContent = b.name; subText(g.el.querySelector('span')!, b.sub);
        g.el.setAttribute('aria-label', `${b.name}, ${b.sub}`);
      });
      if (goals.some((b) => galaxies.get(b.id)?.c.a === 0)) settle();
      const key = (s: string) => (f ?? '') + '\n' + s;
      const keep = new Set(worlds.map((x) => key(x.id)));
      for (const [id, p] of planets) if (!keep.has(id)) p.alive = false;
      const hub = f ? galaxies.get(f) : undefined;
      worlds.forEach((b, i) => {
        let p = planets.get(key(b.id));
        if (!p) {
          const seed = (hash(b.id) % 1000) / 1000, sx = hub?.c.x ?? w / 2, sy = hub?.c.y ?? h / 2;
          p = { ...b, goal: f!, pts: planetPts(Math.round(clamp(260 + 60 * Math.sqrt(b.n), 260, 620)), hash(b.id)), seed, ang: i * 2.399963 + seed,
            tint: [1, 1, 1], alive: true, c: { x: sx, y: sy, s: .05, a: 0 }, t: { x: sx, y: sy, s: 1, a: 1 },
            el: label('planet-name', () => hand.planet(b.id)), moonEls: [] };
          planets.set(key(b.id), p);
        }
        Object.assign(p, b, { alive: true });
        const [r, gg, bb] = rgb(b.color);
        p.tint = [.82 + .18 * r, .82 + .18 * gg, .82 + .18 * bb];
        p.el.querySelector('b')!.textContent = b.name; subText(p.el.querySelector('span')!, b.sub);
        p.el.setAttribute('aria-label', `${b.name}, ${b.sub}`);
        if (p.moonEls.map((e) => e.textContent).join('\n') !== b.moons.map((m) => m.name).join('\n')) {
          p.moonEls.forEach((e) => e.remove());
          p.moonEls = b.moons.map((m) => { const e = document.createElement('span'); e.className = 'cosmos-moon'; e.textContent = m.name; layer.append(e); return e; });
        }
      });
      // keep the planets of the goal in focus in orbit order
      const order = worlds.map((x) => key(x.id));
      const sorted = [...planets.entries()].sort(([a], [b]) => (order.indexOf(a) + 1 || 1e3) - (order.indexOf(b) + 1 || 1e3));
      planets.clear(); for (const [k, v] of sorted) planets.set(k, v);
    },
    stop() { cancelAnimationFrame(raf); ro.disconnect(); cv.remove(); layer.remove(); },
  };
}
