// The window's backdrop, after the Silver Hound texture (HorizonX, licensed by the owner):
// soft-focus shapes in black and silver, then fine film grain over all of it. One WebGL
// layer draws the whole window in two steps, as the texture is made:
//   1. tone: silver, lighter towards the middle and darker in the corners; the dark side
//      with an uneven, soft edge; and soft-focus black birds;
//   2. grain: every pixel moves by a random amount that is strongest in the mid-greys and
//      fades to nothing in white and black (measured from the texture: about ±4% in the
//      light silver, ±17% in mid-grey), so edges dissolve into speckle and the birds are
//      made of the same silver as the page.
// The birds move after the Lumen dashboard's moths (HorizonX, licensed by the owner): they
// drift and gather, one darts away now and then, and they scatter from the pointer. They
// stay on the silver side; text sits on frosted glass above them (styles.css). They rest
// while Second Brain is open and hold still with reduced motion.
import { useEffect, useRef } from 'react';

const SIDE = 232; // sidebar width, as in styles.css
const MAX = 18;

const VERT = `#version 300 es
in vec2 p; void main() { gl_Position = vec4(p, 0., 1.); }`;

const FRAG = `#version 300 es
precision highp float;
uniform vec2 uRes; uniform float uDpr; uniform float uSide; uniform float uInv;
uniform vec4 uSeed; uniform vec4 uSeed2;
uniform int uN; uniform vec4 uB[${MAX}]; uniform vec4 uC[${MAX}];
out vec4 o;

uint pcg(uint v) { uint s = v * 747796405u + 2891336453u; uint w = ((s >> ((s >> 28u) + 4u)) ^ s) * 277803737u; return (w >> 22u) ^ w; }
float rnd(vec2 p) { uvec2 q = uvec2(ivec2(p) + ivec2(8192)); return float(pcg(q.x + pcg(q.y))) / 4294967295.; }
float vn2(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(rnd(i), rnd(i + vec2(1, 0)), f.x), mix(rnd(i + vec2(0, 1)), rnd(i + 1.), f.x), f.y); }
float vn(float x) { float i = floor(x), f = fract(x); f = f * f * (3. - 2. * f); return mix(rnd(vec2(i, 17.)), rnd(vec2(i + 1., 17.)), f); }

// Where the dark side ends at height y: slow waves, two wide swells and small imperfections.
float edgeX(float y) {
  float t = y / uRes.y;
  return uSide + 24. + 10. * sin(t * 5.1 + uSeed.x) + 6. * sin(t * 11.7 + uSeed.y) + 3. * sin(t * 23. + uSeed.z)
    + 16. * exp(-pow((t - uSeed.w) / .09, 2.)) - 10. * exp(-pow((t - uSeed2.x) / .12, 2.))
    + 7. * (vn(y / 37.) - .5) + 3. * (vn(y / 11.) - .5);
}

float seg(vec2 p, vec2 a, vec2 b, float ra, float rb) {
  vec2 pa = p - a, ba = b - a;
  float h = clamp(dot(pa, ba) / dot(ba, ba), 0., 1.);
  return length(pa - ba * h) - mix(ra, rb, h);
}
// A bird seen from below, heading +x, in its own units (wingspan about 20).
// span: how far the wings reach (they shorten as they beat); sweep: how far back they bend.
float bird(vec2 q, float span, float sweep) {
  float d = seg(q, vec2(-3., 0.), vec2(3., 0.), 1.15, .85);
  d = min(d, length(q - vec2(3.75, 0.)) - .8);
  d = min(d, seg(q, vec2(-2.8, 0.), vec2(-6.2, 0.), .75, 1.35));
  for (int s = -1; s <= 1; s += 2) {
    float k = float(s);
    vec2 sh = vec2(.9, k * .8), el = vec2(.2 - sweep * .6, k * 5. * span), tip = vec2(-2.6 - sweep, k * 10.2 * span);
    d = min(d, seg(q, sh, el, 1.9, 1.2));
    d = min(d, seg(q, el, tip, 1.2, .25));
  }
  return d;
}

void main() {
  vec2 p = vec2(gl_FragCoord.x, uRes.y * uDpr - gl_FragCoord.y) / uDpr; // CSS pixels, y down
  // 1. tone
  vec2 c = vec2(uSide + (uRes.x - uSide) * .56, uRes.y * .4);
  float r = length((p - c) / vec2(uRes.x * .78, uRes.y * .86));
  float t = mix(.9, .6, smoothstep(.35, 1.25, r));
  t = mix(t, t - .07, smoothstep(.55, 1., p.y / uRes.y) * smoothstep(.6, .0, (p.x - uSide) / (uRes.x - uSide))); // a haze low on the left, as in the texture
  for (int i = 0; i < ${MAX}; i++) {
    if (i >= uN) break;
    vec4 b = uB[i], k = uC[i];
    vec2 q = (p - b.xy) / b.z;
    if (dot(q, q) > 196.) continue;
    float cs = cos(b.w), sn = sin(b.w);
    q = vec2(cs * q.x + sn * q.y, -sn * q.x + cs * q.y);
    float a = 1. - smoothstep(-k.y, k.y, bird(q, k.x, k.w));
    float vis = floor(k.z) / 100., near = fract(k.z); // packed: how visible (fading behind bare text), how near
    t = mix(t, mix(.34, .015, near), a * vis * (1. - uInv)); // far birds are paler, as through haze
  }
  // The meeting of dark and silver: a wide soft blend with smoky wisps reaching into the silver.
  float ex = edgeX(p.y);
  float w = 46. + 16. * sin(p.y * .006 + uSeed2.y) + 16. * (vn(p.y / 53.) - .5);
  float dark = 1. - smoothstep(ex - w * 1.2, ex + w, p.x);
  float wisp = vn2(vec2(p.x / 70., p.y / 34.) + uSeed.xy) * vn2(p / 19. + uSeed.zw);
  dark = max(dark, (1. - smoothstep(ex - 20., ex + 150. + 60. * vn(p.y / 90.), p.x)) * (.35 + .5 * wisp) * .75);
  dark = max(dark, step(p.x, uSide - 6.));
  float silver = t;
  t = mix(t, .025, dark);
  // Second Brain: the window turns over, silver on the left and black on the right, in a grainy sweep from the left.
  // uInv is eased already (0 -> 1). The front runs left to right with ink-like fingers that change as
  // it travels, and a faint shadow runs just ahead of it; the grain below dithers both.
  float fingers = .06 * (vn2(vec2(p.y / 75., uInv * 1.6)) - .5) + .025 * (vn2(vec2(p.y / 28., uInv * 2.4 + 3.)) - .5)
    + .025 * sin(p.y * .008 + uSeed.x + uInv * 1.5);
  float front = uInv * 1.4 - .14 - p.x / uRes.x + fingers * smoothstep(0., .15, uInv);
  float sweep = smoothstep(-.07, .07, front); // a soft ink bleed; the grain below dithers it
  t *= 1. - .25 * smoothstep(-.3, 0., front) * (1. - sweep) * step(.001, uInv) * step(uInv, .999); // a shadow just ahead
  // Turned over, the meeting is tighter: a narrow soft edge with only a little smoke, and the silver side is clean.
  float tight = 1. - smoothstep(ex - 10., ex + 12. + 8. * vn(p.y / 40.), p.x);
  tight = max(tight, (1. - smoothstep(ex, ex + 34., p.x)) * wisp * .45);
  tight = max(tight, step(p.x, uSide - 6.));
  float inv = mix(.02, .85 - .03 * smoothstep(.3, 1., p.y / uRes.y), tight);
  t = mix(t, inv, sweep);
  dark = mix(dark, 1. - tight, sweep);
  float clean = sweep * tight; // where the grain eases off
  // 2. grain, per device pixel
  float n = rnd(floor(gl_FragCoord.xy / max(1., uDpr * .75)) + uSeed2.zw);
  float amp = .59 * pow(clamp(4. * t * (1. - t), 0., 1.), 1.77);
  amp *= 1. - .72 * clean; // a fine, quiet grain on the turned-over silver
  amp = max(amp, .09 * dark); // the dark side keeps a faint silver grain
  o = vec4(vec3(clamp(t + (n - .5) * amp, 0., 1.)), 1.);
}`;

interface Bird { x: number; y: number; vx: number; vy: number; s: number; phase: number; rate: number; glide: number; dart: number; heading: number; hide: number }

function shader(g: WebGL2RenderingContext, type: number, src: string) {
  const s = g.createShader(type)!;
  g.shaderSource(s, src); g.compileShader(s);
  if (!g.getShaderParameter(s, g.COMPILE_STATUS)) throw new Error(g.getShaderInfoLog(s) ?? 'shader');
  return s;
}

export function Field({ inverted = false }: { inverted?: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const want = useRef(inverted);
  want.current = inverted;
  const kick = useRef<() => void>(undefined);
  useEffect(() => { kick.current?.(); }, [inverted]); // with reduced motion, redraw at once

  useEffect(() => {
    const cv = ref.current!;
    const g = cv.getContext('webgl2', { antialias: false, alpha: false, preserveDrawingBuffer: false });
    if (!g) { document.body.classList.add('no-field'); return; } // CSS falls back to a flat silver
    const prog = g.createProgram()!;
    g.attachShader(prog, shader(g, g.VERTEX_SHADER, VERT)); g.attachShader(prog, shader(g, g.FRAGMENT_SHADER, FRAG));
    g.linkProgram(prog); g.useProgram(prog);
    g.bindBuffer(g.ARRAY_BUFFER, g.createBuffer());
    g.bufferData(g.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), g.STATIC_DRAW);
    const loc = g.getAttribLocation(prog, 'p');
    g.enableVertexAttribArray(loc); g.vertexAttribPointer(loc, 2, g.FLOAT, false, 0, 0);
    const u = (n: string) => g.getUniformLocation(prog, n);
    const R = Math.random;
    g.uniform4f(u('uSeed'), R() * 6.28, R() * 6.28, R() * 6.28, .18 + R() * .25);
    g.uniform4f(u('uSeed2'), .6 + R() * .25, R() * 6.28, Math.floor(R() * 999), Math.floor(R() * 999));
    g.uniform1f(u('uSide'), SIDE);

    let w = 0, h = 0, raf = 0, last = performance.now(), inv = want.current ? 1 : 0;
    const pointer = { x: -1e4, y: -1e4 };
    const birds: Bird[] = [];
    const size = () => {
      const dpr = Math.min(devicePixelRatio || 1, 2);
      w = innerWidth; h = innerHeight;
      cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
      g.viewport(0, 0, cv.width, cv.height);
      g.uniform2f(u('uRes'), w, h); g.uniform1f(u('uDpr'), dpr);
      if (!birds.length) for (let i = 0; i < 16; i++) {
        const s = .38 + R() * .72;
        birds.push({ x: SIDE + 80 + R() * (w - SIDE - 160), y: 60 + R() * (h - 120), vx: (R() - .5) * 40, vy: (R() - .5) * 40,
          s, phase: R() * 6.28, rate: 5 + R() * 3, glide: R() * 2, dart: 0, heading: 0, hide: 0 });
      }
    };

    // Lumen's moths, as birds: each wanders, keeps its room, drifts with the others and
    // round a slowly moving point near the middle; one darts off now and then; all scatter
    // from the pointer; the silver side's edges turn them back.
    // Text that sits straight on the silver, and the tutor's boxes (owner, 2026-12-14): birds steer round it, and fade if they can't.
    const bare = () => [...document.querySelectorAll('.page h1, .sub, .print, .top, .concept-head, .tutor, .learner, .composer, .csure, .chat > .probe, [data-clear]')]
      .map((e) => e.getBoundingClientRect()).filter((r) => r.width && r.height && r.bottom > 0 && r.top < innerHeight);
    const step = (dt: number, now: number) => {
      const rects = bare();
      const lamp = { x: SIDE + (w - SIDE) * (.5 + .18 * Math.sin(now / 9000)), y: h * (.45 + .15 * Math.cos(now / 11000)) };
      for (const b of birds) {
        let ax = (lamp.x - b.x) * .02, ay = (lamp.y - b.y) * .02;
        ax += Math.cos(now / 2300 + b.phase * 3) * 14; ay += Math.sin(now / 2900 + b.phase * 5) * 14; // wander
        for (const o of birds) {
          if (o === b) continue;
          const dx = b.x - o.x, dy = b.y - o.y, d = Math.hypot(dx, dy) || 1;
          if (d < 90 * b.s) { ax += dx / d * 60; ay += dy / d * 60; }
          else if (d < 260) { ax += (o.vx - b.vx) * .05; ay += (o.vy - b.vy) * .05; }
        }
        const pd = Math.hypot(b.x - pointer.x, b.y - pointer.y) || 1;
        if (pd < 180) { ax += (b.x - pointer.x) / pd * 2600 / Math.max(pd, 30); ay += (b.y - pointer.y) / pd * 2600 / Math.max(pd, 30); }
        let behind = 0;
        for (const r of rects) {
          const pad = 40 * b.s + 20, dx = Math.max(r.left - b.x, 0, b.x - r.right), dy = Math.max(r.top - b.y, 0, b.y - r.bottom);
          const d = Math.hypot(dx, dy);
          if (d < pad * 1.8) ay += (b.y < (r.top + r.bottom) / 2 ? -1 : 1) * 140 * (1 - d / (pad * 1.8));
          behind = Math.max(behind, 1 - Math.min(1, d / pad));
        }
        b.hide += (behind - b.hide) * Math.min(1, dt * 5);
        if (b.x < SIDE + 70) ax += 80; if (b.x > w - 50) ax -= 80; if (b.y < 50) ay += 80; if (b.y > h - 50) ay -= 80;
        if (b.dart <= 0 && R() < dt * .03) { b.dart = 1.1; const a = R() * 6.28; b.vx += Math.cos(a) * 90; b.vy += Math.sin(a) * 90; }
        b.dart -= dt;
        b.vx += ax * dt; b.vy += ay * dt;
        const v = Math.hypot(b.vx, b.vy), top = b.dart > 0 || pd < 180 ? 150 : 48, low = 16;
        const f = v > top ? top / v : v < low ? low / (v || 1) : 1;
        b.vx *= f; b.vy *= f;
        b.x += b.vx * dt; b.y += b.vy * dt;
        const want = Math.atan2(b.vy, b.vx);
        b.heading += Math.atan2(Math.sin(want - b.heading), Math.cos(want - b.heading)) * Math.min(1, dt * 3);
        b.glide -= dt;
        if (b.glide < -1.4) b.glide = 1 + R() * 3.5; // beat for a while, then glide
        b.phase += dt * b.rate * (b.glide > 0 && b.dart <= 0 && pd > 180 ? .25 : 1);
      }
    };
    const B = new Float32Array(MAX * 4), C = new Float32Array(MAX * 4);
    const draw = () => {
      const order = [...birds].sort((a, b) => a.s - b.s); // far birds first
      order.forEach((b, i) => {
        const near = Math.min(1, (b.s - .55) / .8);
        const beat = b.glide > 0 && b.dart <= 0 ? 0 : 1;
        const span = beat ? .5 + .5 * (.5 + .5 * Math.cos(b.phase)) : .97;
        B.set([b.x, b.y, 4.4 * b.s, b.heading], i * 4);
        C.set([span, .85 / b.s + .55, Math.round((1 - b.hide) * 100) + Math.min(.999, .5 + .5 * near), beat ? .4 + .4 * Math.sin(b.phase) : .15], i * 4);
      });
      const e = inv < .5 ? 2 * inv * inv : 1 - (-2 * inv + 2) ** 2 / 2; // a gentle ease in and out
      g.uniform1f(u('uInv'), e);
      // how far the wave has crossed the sidebar's text, for the CSS: the text turns dark as the silver reaches it
      const f = Math.min(1, Math.max(0, (e * 1.4 - .14 - 165 / Math.max(w, 1) + .05) / .1));
      document.documentElement.style.setProperty('--turn', (f * f * (3 - 2 * f)).toFixed(3));
      g.uniform1i(u('uN'), birds.length); g.uniform4fv(u('uB'), B); g.uniform4fv(u('uC'), C);
      g.drawArrays(g.TRIANGLES, 0, 3);
    };
    const still = matchMedia('(prefers-reduced-motion: reduce)');
    const frame = (now: number) => {
      const dt = Math.min(.05, (now - last) / 1000); last = now;
      const to = want.current ? 1 : 0;
      inv += Math.sign(to - inv) * Math.min(Math.abs(to - inv), dt / 1.1); // turns over in about a second
      if (inv < 1) step(dt, now);
      draw();
      raf = requestAnimationFrame(frame);
    };
    const start = () => {
      cancelAnimationFrame(raf);
      if (still.matches) { inv = want.current ? 1 : 0; for (let i = 0; i < 90; i++) step(1 / 30, i * 33); draw(); return; }
      last = performance.now(); raf = requestAnimationFrame(frame);
    };
    const resize = () => { size(); if (still.matches) draw(); };
    const move = (e: PointerEvent) => { pointer.x = e.clientX; pointer.y = e.clientY; };
    const leave = () => { pointer.x = pointer.y = -1e4; };
    size(); start();
    kick.current = () => { if (still.matches) start(); };
    addEventListener('resize', resize); addEventListener('pointermove', move); document.addEventListener('pointerleave', leave);
    still.addEventListener('change', start);
    return () => {
      cancelAnimationFrame(raf); removeEventListener('resize', resize); removeEventListener('pointermove', move);
      document.removeEventListener('pointerleave', leave); still.removeEventListener('change', start);
    };
  }, []);

  return <canvas ref={ref} className="field" aria-hidden="true" />;
}
