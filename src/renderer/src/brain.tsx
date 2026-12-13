// Second Brain (v0.8, docs/SECOND-BRAIN.md): every goal is a slowly turning galaxy whose stars are the
// concepts its chat taught; related galaxies sit close, joined by faint bridges. Click a galaxy and the
// others fade while its subjects orbit as planets, the subject most of its lessons are in closest, each
// sized by how many concepts you know in it. Click a planet and the orbits stop: its known concepts sit
// on it and its next concepts glow just outside as moons. Dark space, inside Second Brain only (decision
// 8). The look will be redesigned with the rest of the app; the behaviour here is what was agreed. The
// main process judges nothing new here: it sends what the AI judged and what the app counted.
import { useEffect, useRef, useState } from 'react';
import * as d3 from 'd3';
import { IconCopy, IconDownload, IconFileText, IconSearch, IconX } from '@tabler/icons-react';
import type { Idea, Knowledge, Next, Result } from '../../main/knowledge/index.ts';

type Hand = { idea(id: string): void; goal(slug: string): void; planet(goal: string, subject: string): void; empty(): void; right(): number; hover(on: boolean): void };
type Card = { kind: 'idea'; id: string } | { kind: 'goal'; goal: string } | { kind: 'planet'; goal: string; subject: string }
  | { kind: 'quiz'; goal: string; subject: string; names: string[]; i: number; answers: string[] }
  | { kind: 'checking'; goal: string; subject: string } | { kind: 'results'; goal: string; subject: string; results: Result[]; error?: string };
type Planet = { subject: string; known: number; mine: number; next: Next[]; coming: number; color: string };

const loose = (x: string) => x.trim().toLowerCase().replace(/\s+/g, ' ').replace(/(?<!s)s$/, '');
const alike = (a: string, b: string) => loose(a) === loose(b);
const question = (name: string, goal: string) => `Explain ${name} as if to a friend, and say how it builds on what you learned in “${goal}”.`;
const listed = (xs: string[]) => (xs.length > 1 ? xs.slice(0, -1).join(', ') + ' and ' + xs.at(-1) : xs[0] ?? '');
const home = (k: Knowledge, n: Idea) => n.from.find((f) => k.sources.some((s) => s.id === f)) ?? n.from[0];
const hash = (s: string) => { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return (h >>> 0) / 4294967296; };
// A planet's colour comes from its subject's name, so a subject looks the same in every galaxy.
const PLANETS = ['#8FB6FF', '#E3A86B', '#C97B63', '#9CD3C2', '#D9C27A', '#B49AE0', '#7FA7C9', '#E08F9E'];
const planetColor = (subject: string) => PLANETS[Math.floor(hash(subject.toLowerCase()) * PLANETS.length)];
const removedFor = (k: Knowledge, goal: string, name: string) => k.removed.some((x) => (x.goal === goal || x.goal === '*') && alike(x.name, name));
// Next concepts listed under two or more goals: learn once, helps more than one goal (decision 10).
const helps = (k: Knowledge, name: string) => [...new Set(k.next.filter((n) => alike(n.name, name)).map((n) => n.goal))];

// One goal's planets: every subject it has ideas, next concepts or plan concepts in, the subject most of
// its lessons are in first (closest orbit). Size counts what you know in the subject, from every goal.
export function planetsOf(k: Knowledge, goal: string): Planet[] {
  const mine = k.ideas.filter((n) => n.from.includes(goal) && n.blob);
  const subs = [...new Set([...mine.map((n) => n.blob!), ...k.next.filter((n) => n.goal === goal).map((n) => n.subject),
    ...k.coming.filter((c) => c.goal === goal && c.subject).map((c) => c.subject!)])];
  return subs.map((subject) => ({ subject, color: planetColor(subject),
    known: k.ideas.filter((n) => n.blob && alike(n.blob, subject)).length,
    mine: mine.filter((n) => alike(n.blob!, subject)).length,
    next: k.next.filter((n) => n.goal === goal && alike(n.subject, subject)),
    coming: k.coming.filter((c) => c.goal === goal && c.subject && alike(c.subject, subject)).length,
  })).sort((a, b) => b.mine - a.mine || b.known - a.known);
}
const planetR = (p: Planet) => 9 + 4.2 * Math.sqrt(p.known);

// The map, drawn with d3 into the svg: React keeps the cards, d3 the moving picture.
function makeMap(svg: SVGSVGElement, hand: Hand) {
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const s = d3.select(svg);
  s.append('defs').html(`
    <radialGradient id="sb-core"><stop offset="0" stop-color="#fff" stop-opacity=".95"/><stop offset=".25" stop-color="#ffe9c9" stop-opacity=".55"/><stop offset="1" stop-color="#ffe9c9" stop-opacity="0"/></radialGradient>
    <radialGradient id="sb-moon"><stop offset="0" stop-color="#fff"/><stop offset=".45" stop-color="#ffd9b0" stop-opacity=".9"/><stop offset="1" stop-color="#ffb27a" stop-opacity="0"/></radialGradient>
    <radialGradient id="sb-shade" cx=".3" cy=".3" r=".9"><stop offset="0" stop-color="#fff" stop-opacity=".35"/><stop offset=".55" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".7"/></radialGradient>`);
  const root = s.append('g'), gB = root.append('g'), gG = root.append('g'), gP = root.append('g');
  const zoom = d3.zoom<SVGSVGElement, unknown>().scaleExtent([0.15, 6]).on('zoom', (e) => root.attr('transform', e.transform.toString()));
  s.call(zoom).on('dblclick.zoom', null).on('click', () => hand.empty());
  let k: Knowledge, focus: string | undefined, open: string | undefined, anchors = new Map<string, [number, number]>(), placed = '';
  let size = new Map<string, number>(), ties: [string, string][] = [], planets: Planet[] = [];
  let paused = false, spin = 0, orbit = 0, last = performance.now(), raf = 0;
  const color = (id: string) => k.sources.find((x) => x.id === id)?.color ?? '#8A857A';

  // Goals that share ideas or reasoning sit closer; unrelated goals drift apart. Placed once per set of goals.
  function place(goals: string[]) {
    const pairs = new Set<string>();
    for (const c of k.chains) for (const p of c.premises) {
      const a = k.ideas.find((n) => n.id === p), b = k.ideas.find((n) => n.id === c.conclusion);
      if (a && b && home(k, a) !== home(k, b)) pairs.add([home(k, a), home(k, b)].sort().join('\n'));
    }
    for (const n of k.ideas) for (const f of n.from) if (f !== home(k, n) && goals.includes(f)) pairs.add([home(k, n), f].sort().join('\n'));
    size = new Map(goals.map((g) => [g, 70 + 26 * Math.sqrt(k.ideas.filter((n) => home(k, n) === g).length)]));
    ties = [...pairs].map((p) => p.split('\n') as [string, string]).filter(([a, b]) => goals.includes(a) && goals.includes(b));
    const g = goals.map((id, i) => ({ id, x: Math.cos(i * 2.4) * 260 * Math.sqrt(i), y: Math.sin(i * 2.4) * 200 * Math.sqrt(i) } as d3.SimulationNodeDatum & { id: string }));
    d3.forceSimulation(g).force('charge', d3.forceManyBody().strength(-3000))
      .force('collide', d3.forceCollide<d3.SimulationNodeDatum & { id: string }>((d) => size.get(d.id)! + 120))
      .force('link', d3.forceLink<d3.SimulationNodeDatum & { id: string }, { source: string; target: string }>(ties.map(([source, target]) => ({ source, target })))
        .id((d) => d.id).distance(420).strength(0.4))
      .force('x', d3.forceX(0).strength(0.04)).force('y', d3.forceY(0).strength(0.04)).stop().tick(300);
    anchors = new Map(g.map((n) => [n.id, [n.x!, n.y!]]));
  }
  // A concept's place in its galaxy: on one of two arms of a spiral, nearer the core the earlier it was learned.
  const star = (i: number, n: number, R: number, id: string): [number, number] => {
    const t = Math.sqrt((i + 0.5) / Math.max(n, 1)), arm = i % 2, a = arm * Math.PI + t * 4.2 + (hash(id) - 0.5) * 0.5;
    const r = R * (0.16 + 0.78 * t) * (0.92 + hash(id + 'r') * 0.16);
    return [Math.cos(a) * r, Math.sin(a) * r * 0.62];
  };

  function draw() {
    if (!k) return;
    const goals = [...anchors.keys()];
    // Bridges between related galaxies.
    const b = gB.selectAll<SVGLineElement, [string, string]>('line').data(ties, (d) => d.join('>'));
    b.enter().append('line').attr('class', 'bridge arrive');
    b.exit().remove();
    gB.selectAll<SVGLineElement, [string, string]>('line').each(function ([a, c]) {
      const [x1, y1] = anchors.get(a)!, [x2, y2] = anchors.get(c)!;
      d3.select(this).attr('x1', x1).attr('y1', y1).attr('x2', x2).attr('y2', y2).classed('gone', !!focus);
    });
    // Galaxies.
    const g = gG.selectAll<SVGGElement, string>('g.galaxy').data(goals, (d) => d);
    const ge = g.enter().append('g').attr('class', 'galaxy arrive').attr('tabindex', 0).attr('role', 'button')
      .on('click', (e, d) => { e.stopPropagation(); hand.goal(d); })
      .on('keydown', (e: KeyboardEvent, d) => { if (e.key === 'Enter') hand.goal(d); });
    ge.append('ellipse').attr('class', 'halo');
    ge.append('g').attr('class', 'disc');
    ge.append('circle').attr('class', 'core').attr('fill', 'url(#sb-core)');
    ge.append('text').attr('class', 'galaxy-name');
    ge.append('text').attr('class', 'galaxy-sub');
    g.exit().remove();
    gG.selectAll<SVGGElement, string>('g.galaxy').each(function (id) {
      const [x, y] = anchors.get(id)!, R = size.get(id)!, el = d3.select(this), c = color(id);
      const f = focus === id, other = !!focus && !f;
      el.classed('gone', other).classed('sun', f).attr('transform', `translate(${x},${y}) scale(${f ? 0.45 : 1})`)
        .attr('aria-label', k.sources.find((s) => s.id === id)?.name ?? 'A deleted goal');
      el.select('.halo').attr('rx', R * 1.25).attr('ry', R * 0.8).attr('fill', c);
      el.select('.core').attr('r', R * 0.42);
      const ideas = k.ideas.filter((n) => home(k, n) === id && !removedFor(k, id, n.name));
      const st = el.select('.disc').attr('transform', `rotate(${(spin * (0.6 + hash(id) * 0.8)) % 360})`)
        .selectAll<SVGGElement, Idea>('g.star').data(ideas, (d) => d.id);
      const se = st.enter().append('g').attr('class', 'star')
        .on('click', (e, d) => { e.stopPropagation(); hand.idea(d.id); });
      se.append('circle');
      se.append('text').attr('y', -7);
      st.exit().remove();
      el.select('.disc').selectAll<SVGGElement, Idea>('g.star').each(function (d, i) {
        const [sx, sy] = star(i, ideas.length, R, d.id), e = d3.select(this);
        e.attr('transform', `translate(${sx},${sy}) rotate(${-(spin * (0.6 + hash(id) * 0.8)) % 360})`).classed('shared', d.from.length > 1);
        e.select('circle').attr('r', d.from.length > 1 ? 3 : 2.2);
        e.select('text').text(d.name);
      });
      const src = k.sources.find((s) => s.id === id), next = k.next.filter((n) => n.goal === id).length;
      el.select('.galaxy-name').attr('y', R * 0.95 + 26).text((src?.name ?? 'A deleted goal') + (src?.deleted ? ' · deleted' : '')).classed('gone', f);
      el.select('.galaxy-sub').attr('y', R * 0.95 + 44).classed('gone', f)
        .text(`${ideas.length} learned${k.ready && !src?.deleted ? ` · ${next} next` : ''}`);
    });
    // Planets around the goal in focus. No orbit lines: they move on circles you can only see in their motion.
    const ps = gP.selectAll<SVGGElement, Planet>('g.planet').data(focus ? planets : [], (d) => d.subject);
    const pe = ps.enter().append('g').attr('class', 'planet arrive').attr('tabindex', 0).attr('role', 'button')
      .on('click', (e, d) => { e.stopPropagation(); hand.planet(focus!, d.subject); })
      .on('keydown', (e: KeyboardEvent, d) => { if (e.key === 'Enter') hand.planet(focus!, d.subject); })
      .on('mouseenter', () => hand.hover(true)).on('mouseleave', () => hand.hover(false));
    pe.append('circle').attr('class', 'atmo');
    pe.append('circle').attr('class', 'body');
    pe.append('circle').attr('class', 'shade').attr('fill', 'url(#sb-shade)');
    pe.append('circle').attr('class', 'ring');
    pe.append('g').attr('class', 'known');
    pe.append('g').attr('class', 'moons');
    pe.append('text').attr('class', 'planet-name');
    pe.append('text').attr('class', 'planet-sub');
    ps.exit().remove();
    const [fx, fy] = focus ? anchors.get(focus) ?? [0, 0] : [0, 0], inner = focus ? size.get(focus)! * 0.45 + 60 : 0;
    gP.selectAll<SVGGElement, Planet>('g.planet').each(function (p, i) {
      const r = inner + 40 + i * 62, speed = 14 / Math.pow(r, 1.1), a = hash(p.subject) * 6.283 + orbit * speed;
      const R = planetR(p), on = open === p.subject, el = d3.select(this);
      el.attr('transform', `translate(${fx + Math.cos(a) * r},${fy + Math.sin(a) * r * 0.78})`).classed('gone', !!open && !on).classed('open', on)
        .attr('aria-label', `${p.subject}, ${p.known} known`);
      el.select('.atmo').attr('r', R + 3).attr('stroke', p.color);
      el.select('.body').attr('r', R).attr('fill', p.color);
      el.select('.shade').attr('r', R);
      el.select('.ring').attr('r', R + 7).classed('gone', !p.next.some((n) => helps(k, n.name).length > 1));
      el.select('.planet-name').attr('y', R + 17).text(p.subject);
      el.select('.planet-sub').attr('y', R + 31).text(`${p.known} known${p.next.length ? ` · ${p.next.length} next` : ''}`);
      // Opened: known concepts as solid dots on it, next concepts as glowing moons just outside.
      const known = on ? k.ideas.filter((n) => n.blob && alike(n.blob, p.subject)) : [];
      const kd = el.select('.known').selectAll<SVGCircleElement, Idea>('circle').data(known, (d) => d.id);
      kd.enter().append('circle').attr('r', 1.4).on('click', (e, d) => { e.stopPropagation(); hand.idea(d.id); }).append('title');
      kd.exit().remove();
      el.select('.known').selectAll<SVGCircleElement, Idea>('circle').each(function (d, j) {
        const t = (j + 0.5) / known.length, rr = R * 0.72 * Math.sqrt(t), aa = j * 2.4;
        d3.select(this).attr('cx', Math.cos(aa) * rr).attr('cy', Math.sin(aa) * rr).select('title').text(d.name);
      });
      const moons = on ? p.next : [];
      const md = el.select('.moons').selectAll<SVGGElement, Next>('g.moon').data(moons, (d) => d.name);
      const me = md.enter().append('g').attr('class', 'moon');
      me.append('circle').attr('class', 'glow').attr('fill', 'url(#sb-moon)');
      me.append('circle').attr('class', 'shared');
      me.append('text');
      md.exit().remove();
      el.select('.moons').selectAll<SVGGElement, Next>('g.moon').each(function (d, j) {
        const aa = -Math.PI / 2 + (j - (moons.length - 1) / 2) * 0.75, rr = R + 9;
        const e = d3.select(this).attr('transform', `translate(${Math.cos(aa) * rr},${Math.sin(aa) * rr})`);
        e.select('.glow').attr('r', 3.2);
        e.select('.shared').attr('r', 4.6).classed('gone', helps(k, d.name).length < 2);
        e.select('text').attr('x', Math.cos(aa) * 7).attr('y', Math.sin(aa) * 7 - 1).attr('text-anchor', Math.cos(aa) > 0.3 ? 'start' : Math.cos(aa) < -0.3 ? 'end' : 'middle').text(d.name);
      });
    });
  }
  function loop(now: number) {
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    if (!reduced) {
      spin += dt * 2.2; // degrees a second: slow (decision 4)
      if (!paused && !open) orbit += dt;
    }
    draw();
    raf = requestAnimationFrame(loop);
  }
  function fit() {
    if (!svg.clientWidth || !anchors.size) return;
    const w = svg.clientWidth - hand.right(), h = svg.clientHeight;
    let x0: number, x1: number, y0: number, y1: number;
    if (focus && open) {
      const el = gP.selectAll<SVGGElement, Planet>('g.planet').filter((p) => p.subject === open).node();
      const m = el?.getAttribute('transform')?.match(/translate\(([-\d.]+),([-\d.]+)\)/);
      const p = planets.find((x) => x.subject === open);
      if (!m || !p) return;
      const R = planetR(p) + 60;
      [x0, x1, y0, y1] = [+m[1] - R, +m[1] + R, +m[2] - R, +m[2] + R];
    } else if (focus) {
      const [x, y] = anchors.get(focus) ?? [0, 0], r = size.get(focus)! * 0.45 + 100 + planets.length * 62;
      [x0, x1, y0, y1] = [x - r, x + r, y - r * 0.78, y + r * 0.78];
    } else {
      const xs = [...anchors].map(([id, [x]]) => [x - size.get(id)! * 1.3, x + size.get(id)! * 1.3]).flat();
      const ys = [...anchors].map(([id, [, y]]) => [y - size.get(id)!, y + size.get(id)! + 60]).flat();
      [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    }
    const z = Math.min(open ? 4 : 1.8, 0.9 * Math.min(w / (x1 - x0), (h - 60) / (y1 - y0)));
    s.transition().duration(900).ease(d3.easeCubicInOut)
      .call(zoom.transform, d3.zoomIdentity.translate(w / 2 - (z * (x0 + x1)) / 2, h / 2 + 10 - (z * (y0 + y1)) / 2).scale(z));
  }
  raf = requestAnimationFrame(loop);
  return {
    set(next: Knowledge, f?: string, o?: string) {
      const refocus = f !== focus || o !== open;
      k = next; focus = f; open = o;
      const goals = [...new Set(k.ideas.map((n) => home(k, n)))];
      const key = goals.join() + '|' + k.ideas.length;
      const first = !placed;
      if (key !== placed) { place(goals); placed = key; }
      planets = focus ? planetsOf(k, focus) : [];
      draw();
      if (first || refocus) setTimeout(fit, first ? 100 : 30);
    },
    fit,
    pause(on: boolean) { paused = on; },
    zoomBy(f: number) { s.transition().call(zoom.scaleBy, f); },
    stop() { cancelAnimationFrame(raf); s.selectAll('*').remove(); s.on('.zoom', null); },
  };
}

type Props = { goals: string; cli: string; onOpen(slug: string, concept?: number): void; onLearn(text: string): void };
export function SecondBrain({ goals, cli, onOpen, onLearn }: Props) {
  const [k, setK] = useState<Knowledge>();
  const [focus, setFocus] = useState<string>();
  const [open, setOpen] = useState<string>(); // the planet opened, in the goal in focus
  const [card, setCard] = useState<Card>();
  const [query, setQuery] = useState('');
  const [draft, setDraft] = useState('');
  const [later, setLater] = useState(false); // Not now, until Second Brain is opened again
  const [sure, setSure] = useState(false); // removing a deleted goal's ideas asks once more
  const [sheet, setSheet] = useState<{ name: string; md: string; copied?: boolean }>(); // View .md
  const svg = useRef<SVGSVGElement>(null);
  const map = useRef<ReturnType<typeof makeMap>>(undefined);
  const hand = useRef<Hand>(undefined);
  const back = () => { if (open) { setOpen(undefined); setCard(focus ? { kind: 'goal', goal: focus } : undefined); } else if (card && card.kind !== 'goal') setCard(focus ? { kind: 'goal', goal: focus } : undefined); else { setCard(undefined); setFocus(undefined); } };
  hand.current = {
    idea: (id) => setCard({ kind: 'idea', id }),
    goal: (slug) => { setOpen(undefined); setFocus(slug); setCard({ kind: 'goal', goal: slug }); },
    planet: (goal, subject) => { setFocus(goal); setOpen(subject); setCard({ kind: 'planet', goal, subject }); },
    empty: back,
    right: () => (card ? 400 : 0),
    hover: (on) => map.current?.pause(on), // hovering a planet pauses the orbits (decision 4)
  };
  useEffect(() => {
    const load = () => window.api.knowledge().then(setK);
    load();
    setCard(undefined); setFocus(undefined); setOpen(undefined);
    return window.api.onGraph(load); // each lesson appears as Update adds it
  }, [goals]);
  const has = !!k?.ideas.length;
  useEffect(() => {
    if (!has || !svg.current) return;
    map.current = makeMap(svg.current, { idea: (id) => hand.current!.idea(id), goal: (g) => hand.current!.goal(g), planet: (g, s) => hand.current!.planet(g, s),
      empty: () => hand.current!.empty(), right: () => hand.current!.right(), hover: (on) => hand.current!.hover(on) });
    let t: ReturnType<typeof setTimeout>;
    const fit = () => { clearTimeout(t); t = setTimeout(() => map.current?.fit(), 150); };
    addEventListener('resize', fit);
    return () => { removeEventListener('resize', fit); map.current?.stop(); map.current = undefined; };
  }, [has]);
  useEffect(() => { if (k && map.current) map.current.set(k, focus, open); }, [k, focus, open, has]);
  useEffect(() => setSure(false), [card]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || sheet || (e.target as HTMLElement).tagName === 'TEXTAREA') return;
      hand.current!.empty();
    };
    addEventListener('keydown', key);
    return () => removeEventListener('keydown', key);
  }, [card, sheet, open, focus]);
  if (!k) return <main className="page brain" />;

  const source = (id: string) => k.sources.find((x) => x.id === id) ?? { id, name: 'A deleted goal', color: '#8A857A', deleted: true };
  const name = (id: string) => k.ideas.find((n) => n.id === id)?.name ?? '';
  const update = async () => { setLater(false); setK(await window.api.update()); };
  const learnNext = (goal: string, names: string[]) => onLearn(`Learn ${listed(names)}, next after ${source(goal).name}`);
  const nextIn = (goal: string, subject: string) => k.next.filter((n) => n.goal === goal && alike(n.subject, subject));
  const go = (id: string) => <button key={id} className="link" onClick={() => setCard({ kind: 'idea', id })}>{name(id)}</button>;
  const q = query.trim().toLowerCase();
  const hits = q ? k.ideas.filter((n) => [n.name, ...n.aliases].some((a) => a.toLowerCase().includes(q))).slice(0, 8) : [];
  const ahead = q ? [...new Map(k.next.filter((n) => n.name.toLowerCase().includes(q)).map((n) => [loose(n.name) + n.goal, n])).values()].slice(0, 5) : [];
  const lessons = (n: number) => `${n} ${n === 1 ? 'lesson' : 'lessons'}`;
  const shared = [...new Map(k.next.filter((n) => helps(k, n.name).length > 1).map((n) => [loose(n.name), n])).values()];

  const detail = () => {
    if (!card) return null;
    if (card.kind === 'idea') {
      const n = k.ideas.find((x) => x.id === card.id);
      if (!n) return null;
      const homes = n.from.map(source), live = homes.some((x) => !x.deleted);
      const from = k.chains.filter((c) => c.conclusion === n.id), to = [...new Set(k.chains.filter((c) => c.premises.includes(n.id)).map((c) => c.conclusion))];
      const words = n.notes?.filter((x) => x.words) ?? [], first = n.notes?.filter((x) => x.atFirst) ?? [];
      const tag = (x: { goal: string; concept: number }) => ((n.notes?.length ?? 0) > 1 ? <span className="soft">{source(x.goal).name}, concept {x.concept + 1}: </span> : null);
      const here = focus && n.from.includes(focus) ? focus : undefined;
      return (<>
        <span className="kicker">{homes.map((x) => x.name).join(' · ')}{n.blob ? ` · ${n.blob}` : ''}{n.by === 'test' ? ' · passed a test' : n.by === 'said' ? ' · you said you knew it' : ''}</span>
        <h2>{n.name}</h2>
        <p className="statement">{n.statement}</p>
        <h4>In your words</h4>
        {words.length || n.mine ? <>{words.map((x, i) => <p key={i} className="words">{tag(x)}{x.words}</p>)}{n.mine && <p className="words">{n.mine}</p>}</>
          : <p className="soft">You haven’t explained this one in your own words yet.</p>}
        {first.length > 0 && first.map((x, i) => <p key={i} className="first">At first you thought: {tag(x)}{x.atFirst}</p>)}
        {from.length > 0 && <><h4>Rests on</h4><p>{from.map((c, i) => <span key={i}>{i ? '; or ' : ''}{c.premises.map((p, j) => <span key={p}>{j ? ' and ' : ''}{go(p)}</span>)}</span>)}</p></>}
        {to.length > 0 && <><h4>Leads to</h4><p>{to.map((id, i) => <span key={id}>{i ? ', ' : ''}{go(id)}</span>)}</p></>}
        <div className="row">
          {(n.notes ?? []).filter((x) => !source(x.goal).deleted).slice(0, 1).map((x) =>
            <button key="go" className="primary" onClick={() => onOpen(x.goal, x.concept)}>Go to chat</button>)}
          {!n.notes?.length && live && <button className="primary" onClick={() => onOpen(homes.find((x) => !x.deleted)!.id)}>Go to chat</button>}
          <button className="secondary" onClick={async () => setSheet({ name: n.name, md: await window.api.note(n.id) })}><IconFileText size={15} stroke={1.75} />View .md</button>
          <button className="secondary" onClick={() => window.api.saveNote(n.id, n.name)}><IconDownload size={15} stroke={1.75} />.md</button>
        </div>
        {(n.notes?.length ?? 0) > 1 && <p className="soft where">Also learned in {n.notes!.slice(1).map((x) => <button key={x.goal + x.concept} className="link" onClick={() => onOpen(x.goal, x.concept)}>{source(x.goal).name}</button>)}</p>}
        {here && <p className="quiet"><button className="link" onClick={async () => { setK(await window.api.removeConcept(here, n.name)); back(); }}>Remove from this goal</button></p>}
        {!live && (!sure ? <button className="secondary" onClick={() => setSure(true)}>Remove from Second Brain…</button>
          : <div className="row"><p className="soft">Remove the ideas only “{homes[0].name}” taught from your Second Brain?</p>
            <button className="secondary" autoFocus onClick={() => setSure(false)}>Cancel</button>
            <button className="primary danger" onClick={async () => { setK(await window.api.forget(homes[0].id)); setCard(undefined); }}>Remove</button></div>)}
      </>);
    }
    const goalName = source(card.goal).name;
    if (card.kind === 'goal') {
      // Every concept learned in this goal, by subject: what the galaxy's stars are.
      const ps = planetsOf(k, card.goal), mine = k.ideas.filter((n) => home(k, n) === card.goal && !removedFor(k, card.goal, n.name));
      const loose_ = mine.filter((n) => !n.blob), next = k.next.filter((n) => n.goal === card.goal), coming = k.coming.filter((c) => c.goal === card.goal).length;
      return (<>
        <span className="kicker">Galaxy</span>
        <h2>{goalName}</h2>
        <p className="soft">{mine.length} learned · {ps.length} {ps.length === 1 ? 'subject' : 'subjects'}{k.ready ? ` · ${next.length} next` : ''}</p>
        {!source(card.goal).deleted && <div className="row"><button className="secondary" onClick={() => onOpen(card.goal)}>Go to chat</button></div>}
        {ps.filter((p) => p.mine || p.next.length).map((p) => (
          <div key={p.subject} className="subject">
            <button className="planet-link" onClick={() => hand.current!.planet(card.goal, p.subject)}>
              <span className="dot" style={{ background: p.color }} />{p.subject}<span className="soft">{p.mine} here{p.next.length ? ` · ${p.next.length} next` : ''} ›</span></button>
            <div className="chips">{mine.filter((n) => n.blob && alike(n.blob, p.subject)).map((n) => <button key={n.id} onClick={() => setCard({ kind: 'idea', id: n.id })}>{n.name}</button>)}</div>
          </div>))}
        {loose_.length > 0 && <div className="subject"><span className="soft">Not sorted yet</span>
          <div className="chips">{loose_.map((n) => <button key={n.id} onClick={() => setCard({ kind: 'idea', id: n.id })}>{n.name}</button>)}</div></div>}
        {coming > 0 && <p className="soft small">{coming} more coming up in your chat.</p>}
        {next.length > 0 && <div className="row"><button className="primary" onClick={() => learnNext(card.goal, [...new Set(next.map((n) => n.name))])}>Learn next</button></div>}
      </>);
    }
    if (card.kind === 'planet') {
      const p = planetsOf(k, card.goal).find((x) => alike(x.subject, card.subject));
      const known = k.ideas.filter((n) => n.blob && alike(n.blob, card.subject));
      const next = nextIn(card.goal, card.subject);
      const coming = k.coming.filter((c) => c.goal === card.goal && c.subject && alike(c.subject, card.subject)).length;
      const removed = k.removed.filter((x) => x.goal === card.goal || x.goal === '*');
      const shown = known.filter((n) => !(n.from.includes(card.goal) && removedFor(k, card.goal, n.name)));
      return (<>
        <span className="kicker">{card.subject} · for {goalName}</span>
        <h2>{card.subject}</h2>
        <p className="soft">You know {known.length} {known.length === 1 ? 'concept' : 'concepts'} in {card.subject}, from all your goals.</p>
        {coming > 0 && <p className="soft">{coming} more coming up in your chat · <button className="link" onClick={() => onOpen(card.goal)}>Go to chat</button></p>}
        {next.length > 0 && <><h4>Next</h4><ul className="needs">{next.map((n) => {
          const also = helps(k, n.name).filter((g) => g !== card.goal);
          return (<li key={n.name}><b className="next">{n.name}{also.length > 0 && <span className="helps">helps {also.length + 1} goals</span>}</b>
            <span className="soft">{n.why}</span>
            <span className="quiet">
              <button className="link" onClick={async () => setK(await window.api.know(card.goal, n.name))}>I know this</button>
              <button className="link" onClick={async () => setK(await window.api.removeConcept(card.goal, n.name))}>Remove from this goal</button></span>
          </li>);
        })}</ul>
        <div className="row">
          <button className="primary" onClick={() => { setDraft(''); setCard({ kind: 'quiz', goal: card.goal, subject: card.subject, names: next.map((n) => n.name), i: 0, answers: [] }); }}>Test next</button>
          <button className="secondary" onClick={() => learnNext(card.goal, next.map((n) => n.name))}>Learn next</button>
        </div>
        <p className="soft small">Test next asks one question on each, answered in your own words. Each one you pass becomes known and the planet grows. Checking uses a little of your {cli} usage.</p></>}
        {!next.length && k.ready && <p className="soft">Nothing next here for this goal yet.</p>}
        <h4>Known</h4>
        <ul className="needs">{shown.map((n) => (
          <li key={n.id}><button className="link plain" onClick={() => setCard({ kind: 'idea', id: n.id })}><b>{n.name}</b></button>
            <span className="soft">{n.from.map((f) => source(f).name).join(' · ')}</span>
            {n.from.includes(card.goal) && <span className="quiet"><button className="link" onClick={async () => setK(await window.api.removeConcept(card.goal, n.name))}>Remove from this goal</button></span>}
          </li>))}</ul>
        {!shown.length && <p className="soft">None yet.</p>}
        {removed.length > 0 && <><h4>Removed from this goal</h4><p className="soft">{removed.map((x) => <span key={x.goal + x.name} className="put">{x.name} <button className="link" onClick={async () => setK(await window.api.removeConcept(card.goal, x.name, true))}>Put back</button></span>)}</p></>}
        {p && <p className="soft small">The planet’s size counts the concepts you know in it. It isn’t a score.</p>}
      </>);
    }
    if (card.kind === 'quiz') {
      const n = card.names[card.i], last = card.i + 1 === card.names.length;
      const step = async () => {
        const answers = [...card.answers, draft.trim()];
        setDraft('');
        if (!last) return setCard({ ...card, i: card.i + 1, answers });
        setCard({ kind: 'checking', goal: card.goal, subject: card.subject });
        try {
          const r = await window.api.test(card.goal, card.names.map((name, i) => ({ name, question: question(name, goalName), answer: answers[i] })));
          setK(r.k);
          setCard({ kind: 'results', goal: card.goal, subject: card.subject, results: r.results });
        } catch (e) {
          setCard({ kind: 'results', goal: card.goal, subject: card.subject, results: [], error: String((e as Error).message ?? e).replace(/^Error invoking remote method '[^']+': (Error: )?/, '') });
        }
      };
      return (<>
        <span className="kicker">Test next · {card.i + 1} of {card.names.length}</span>
        <h2>{n}</h2>
        <div className="bar"><i style={{ width: `${(card.i / card.names.length) * 100}%` }} /></div>
        <p className="q">{question(n, goalName)}</p>
        <textarea autoFocus value={draft} placeholder="Answer in your own words" onChange={(e) => setDraft(e.target.value)} />
        <div className="row"><button className="primary" onClick={step}>{last ? 'Check my answers' : 'Next'}</button>
          <button className="secondary" onClick={() => setCard({ kind: 'planet', goal: card.goal, subject: card.subject })}>Stop</button></div>
      </>);
    }
    if (card.kind === 'checking') return <><span className="kicker">Test next</span><h2>Checking your answers…</h2><div className="bar"><i style={{ width: '100%' }} /></div></>;
    const passed = card.results.filter((r) => r.pass), rest = card.results.filter((r) => !r.pass).map((r) => r.name);
    return (<>
      <span className="kicker">Test next · results</span>
      <h2>{card.error ? 'Not checked' : `${passed.length} of ${card.results.length} passed`}</h2>
      {card.error ? <p className="soft">{card.error}</p> : <ul className="needs">{card.results.map((r) =>
        <li key={r.name}><b><span className={r.pass ? 'pass' : 'not'}>{r.pass ? '✓ Passed' : 'Not yet'}</span> · {r.name}</b><span className="soft">{r.why}</span></li>)}</ul>}
      {passed.length > 0 && <p className="soft small">{listed(passed.map((r) => r.name))} {passed.length === 1 ? 'is' : 'are'} now known in {goalName}.</p>}
      <div className="row"><button className="primary" onClick={() => setCard({ kind: 'planet', goal: card.goal, subject: card.subject })}>Done</button>
        {rest.length > 0 && <button className="secondary" onClick={() => learnNext(card.goal, rest)}>Learn the rest</button>}</div>
    </>);
  };

  return (
    <main className="page brain">
      {!has ? (
        <div className="empty"><h1>Nothing here <i>yet</i></h1>
          <p>Each goal you learn becomes a galaxy of what you learned. Open one and its subjects orbit as planets, with a few concepts one step past your goal.</p></div>
      ) : <svg ref={svg} aria-label="Your Second Brain" />}
      <div className="side">
        {has && <div className="float search"><IconSearch size={15} stroke={1.75} />
          <input value={query} placeholder="Find a concept…" aria-label="Find a concept" spellCheck={false}
            onChange={(e) => setQuery(e.target.value)} onKeyDown={(e) => { if (e.key === 'Escape') setQuery(''); }} /></div>}
        {q && <div className="float results">
          {hits.map((n) => <button key={n.id} onClick={() => { setQuery(''); setOpen(undefined); setFocus(home(k, n)); setCard({ kind: 'idea', id: n.id }); }}>
            <span className="dot" style={{ background: source(home(k, n)).color }} />{n.name}<span className="soft">{source(home(k, n)).name}</span></button>)}
          {ahead.map((n) => <button key={'next' + n.goal + n.name} onClick={() => { setQuery(''); hand.current!.planet(n.goal, n.subject); }}>
            <span className="hollow" />{n.name}<span className="soft">next · {source(n.goal).name}</span></button>)}
          {!hits.length && !ahead.length && <p className="soft">You haven’t learned “{query.trim()}” yet.</p>}
        </div>}
        {has && <p className="crumbs">{focus ? <><button className="link" onClick={() => { setCard(undefined); setOpen(undefined); setFocus(undefined); }}>All goals</button> ›{' '}
          {open ? <><button className="link" onClick={() => hand.current!.goal(focus)}>{source(focus).name}</button> › <b>{open}</b></> : <b>{source(focus).name}</b>}</>
          : <><b>All goals</b> · {new Set(k.ideas.map((n) => home(k, n))).size} goals, {k.ideas.length} concepts</>}
          {' · '}<button className="link" onClick={() => window.api.saveNote(undefined, 'Second Brain')}>Download all</button></p>}
        {k.adding ? <p className="float note">{k.adding}</p>
          : k.pending > 0 && !later ? <div className="float note">
            <p>{lessons(k.pending)} since your last update.</p>
            <p className="soft">Updating uses some of your {cli} usage.</p>
            <div className="row"><button className="primary" onClick={update}>Update</button><button className="secondary" onClick={() => setLater(true)}>Not now</button></div></div>
          : k.pending > 0 ? <p className="float note">{lessons(k.pending)} not added · <button className="link" onClick={update}>Update</button></p>
          : has && !k.ready ? <div className="float note"><p>Work out where each goal can go next.</p><p className="soft">Uses some of your {cli} usage.</p>
            <div className="row"><button className="primary" onClick={update}>Update</button></div></div> : null}
        {has && !focus && shared.length > 0 && <div className="float note shared">
          <h4>Learn once, helps more than one goal</h4>
          {shared.map((n) => <button key={n.name} className="planet-link" onClick={() => hand.current!.planet(n.goal, n.subject)}>
            <span className="hollow" />{n.name}<span className="soft">helps {helps(k, n.name).length} goals</span></button>)}
        </div>}
      </div>
      {has && <p className="hint">{open ? 'Glowing moons are next: one step past this goal · Escape to go back'
        : focus ? 'Planets are this goal’s subjects, sized by what you know · click one to open it'
        : 'Each galaxy is a goal · click one to see its subjects'}</p>}
      {has && <div className="float zoom"><button aria-label="Zoom in" onClick={() => map.current?.zoomBy(1.3)}>＋</button>
        <button aria-label="Zoom out" onClick={() => map.current?.zoomBy(1 / 1.3)}>−</button><button onClick={() => map.current?.fit()}>Fit</button></div>}
      {card && <aside className="float card">
        <button className="close" aria-label="Close" onClick={back}><IconX size={15} /></button>
        {detail()}</aside>}
      {sheet && <div className="sheet-back" onClick={() => setSheet(undefined)} onKeyDown={(e) => { if (e.key === 'Escape') setSheet(undefined); }}>
        <div className="sheet" role="dialog" aria-label={`${sheet.name}.md`} onClick={(e) => e.stopPropagation()}>
          <header><span>{sheet.name}.md</span>
            <button className="secondary" onClick={async () => { await navigator.clipboard.writeText(sheet.md); setSheet({ ...sheet, copied: true }); }}>
              <IconCopy size={15} stroke={1.75} />{sheet.copied ? 'Copied' : 'Copy'}</button>
            <button className="close" aria-label="Close" autoFocus onClick={() => setSheet(undefined)}><IconX size={16} /></button></header>
          <pre>{sheet.md}</pre>
        </div>
      </div>}
    </main>
  );
}
