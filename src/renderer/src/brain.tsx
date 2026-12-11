// Second Brain (v0.7, docs/SECOND-BRAIN.md, docs/DESIGN.md screen 8): a cloud for each goal holding
// the ideas it taught, lines where goals meet, and, around the goal in focus, a dashed cloud for each
// subject it still needs, basics first. On the app's own page, with a slow drift, drag and hover that
// trace an idea's links (motion after Obsidian's graph view). The main process judges nothing new here:
// it sends what the AI judged and what the app counted (src/main/knowledge).
import { useEffect, useRef, useState } from 'react';
import * as d3 from 'd3';
import { IconCopy, IconDownload, IconFileText, IconSearch, IconX } from '@tabler/icons-react';
import type { Idea, Knowledge, Need, Result } from '../../main/knowledge/index.ts';

type Node = d3.SimulationNodeDatum & { id: string; name: string; cloud: string; goal: string; idea?: Idea; need?: Need; phase: number };
type Edge = { source: Node; target: Node; cross?: boolean; need?: boolean; basics?: boolean };
type Hand = { idea(id: string): void; need(goal: string, subject: string): void; goal(slug: string): void; empty(): void; right(): number };
type Card = { kind: 'idea'; id: string } | { kind: 'need'; goal: string; subject: string }
  | { kind: 'quiz'; goal: string; subject: string; names: string[]; i: number; answers: string[] }
  | { kind: 'checking'; goal: string; subject: string } | { kind: 'results'; goal: string; subject: string; results: Result[]; error?: string };

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
const question = (name: string, goal: string) => `Explain ${name} as if to a friend, and say how it connects to what you learned in “${goal}”.`;
const listed = (xs: string[]) => (xs.length > 1 ? xs.slice(0, -1).join(', ') + ' and ' + xs.at(-1) : xs[0] ?? '');
// Basics first: how many needs of the same goal sit under this one.
function depth(needs: Need[], n: Need, seen = new Set<string>()): number {
  const under = n.restsOn.map((r) => needs.find((m) => m.goal === n.goal && same(m.name, r))).filter((m): m is Need => !!m && !seen.has(m.name));
  return under.length ? 1 + Math.max(...under.map((m) => depth(needs, m, new Set([...seen, n.name])))) : 0;
}
const tint = (hex: string, a: number) => { const c = d3.color(hex)!; c.opacity = a; return c.toString(); };
const home = (k: Knowledge, n: Idea) => n.from.find((f) => k.sources.some((s) => s.id === f)) ?? n.from[0];

// The map, drawn with d3 straight into the svg: React keeps the cards, d3 the moving picture.
function makeMap(svg: SVGSVGElement, hand: Hand) {
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const s = d3.select(svg);
  s.append('defs').html('<marker id="brain-arrow" viewBox="0 0 10 10" refX="16" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path d="M0,1 L9,5 L0,9" fill="none" stroke="#8A857A" stroke-width="1.4"/></marker>');
  const root = s.append('g'), gC = root.append('g'), gL = root.append('g'), gN = root.append('g');
  const zoom = d3.zoom<SVGSVGElement, unknown>().scaleExtent([0.2, 4]).on('zoom', (e) => root.attr('transform', e.transform.toString()));
  s.call(zoom).on('dblclick.zoom', null).on('click', () => hand.empty());
  let k: Knowledge, focus: string | undefined, nodes: Node[] = [], edges: Edge[] = [], placed = '';
  let anchors = new Map<string, [number, number]>(), size = new Map<string, number>();
  const at = new Map<string, Node>(); // every node so far, so a change keeps positions and a passed concept glides
  const visible = (n: Node) => !focus || n.goal === focus;
  const needsOf = (g: string) => k.needs.filter((n) => n.goal === g);
  const subjects = (g: string) => [...new Set(needsOf(g).map((n) => n.subject))];
  const anchor = (n: Node): [number, number] => {
    const [x, y] = anchors.get(n.goal) ?? [0, 0];
    if (!n.need) return [x, y];
    const subs = subjects(n.goal), i = subs.indexOf(n.need.subject), out = Math.atan2(y, x) || -Math.PI / 2;
    const a = (anchors.size > 1 ? out : -Math.PI / 2) + (i - (subs.length - 1) / 2) * (subs.length > 4 ? 0.9 : 1.15);
    const r = (size.get(n.goal) ?? 100) + 230;
    return [x + Math.cos(a) * r, y + Math.sin(a) * r * 0.9];
  };
  // Goals that share ideas or reasoning sit closer; unrelated goals drift apart. Placed once per set of goals.
  function place(goals: string[]) {
    const pairs = new Set<string>();
    for (const c of k.chains) for (const p of c.premises) {
      const a = k.ideas.find((n) => n.id === p), b = k.ideas.find((n) => n.id === c.conclusion);
      if (a && b && home(k, a) !== home(k, b)) pairs.add([home(k, a), home(k, b)].sort().join('\n'));
    }
    for (const n of k.ideas) for (const f of n.from) if (f !== home(k, n) && goals.includes(f)) pairs.add([home(k, n), f].sort().join('\n'));
    size = new Map(goals.map((g) => [g, 60 + 34 * Math.sqrt(k.ideas.filter((n) => home(k, n) === g).length)]));
    const g = goals.map((id, i) => ({ id, x: Math.cos(i * 2.4) * 220 * Math.sqrt(i), y: Math.sin(i * 2.4) * 220 * Math.sqrt(i) } as d3.SimulationNodeDatum & { id: string }));
    const ties = [...pairs].map((p) => p.split('\n')).filter(([a, b]) => goals.includes(a) && goals.includes(b)).map(([source, target]) => ({ source, target }));
    d3.forceSimulation(g).force('charge', d3.forceManyBody().strength(-2500))
      .force('collide', d3.forceCollide<d3.SimulationNodeDatum & { id: string }>((d) => size.get(d.id)! + 90))
      .force('link', d3.forceLink<d3.SimulationNodeDatum & { id: string }, { source: string; target: string }>(ties).id((d) => d.id).distance(380).strength(0.4))
      .force('x', d3.forceX(0).strength(0.04)).force('y', d3.forceY(0).strength(0.04)).stop().tick(300);
    anchors = new Map(g.map((n) => [n.id, [n.x!, n.y!]]));
  }
  const sim = d3.forceSimulation<Node>()
    .force('charge', d3.forceManyBody<Node>().strength(-160).distanceMax(300))
    .force('collide', d3.forceCollide<Node>((n) => Math.max(26, n.name.length * 3.1)).strength(0.9)) // room for the name
    .force('x', d3.forceX<Node>((n) => anchor(n)[0]).strength((n) => (n.need ? 0.14 : 0.05)))
    .force('y', d3.forceY<Node>((n) => anchor(n)[1]).strength((n) => (n.need ? 0.14 : 0.05)))
    .force('drift', () => {
      if (reduced) return;
      const t = performance.now() / 1000;
      for (const n of nodes) { n.vx! += Math.sin(t * 0.5 + n.phase) * 0.012; n.vy! += Math.cos(t * 0.4 + n.phase) * 0.012; }
    })
    .alphaTarget(reduced ? 0 : 0.015).on('tick', draw);

  function hull(ns: Node[]) {
    const pts = ns.flatMap((n) => d3.range(10).map((i) => [n.x! + Math.cos(i * 0.628) * 30, n.y! + Math.sin(i * 0.628) * 30] as [number, number]));
    return d3.line().curve(d3.curveCatmullRomClosed.alpha(0.6))(d3.polygonHull(pts)!) ?? '';
  }
  function draw() {
    if (!k) return;
    const clouds = [...d3.group(nodes, (n) => n.cloud)].map(([id, ns]) => ({ id, ns, need: id.startsWith('need:') }));
    const c = gC.selectAll<SVGGElement, (typeof clouds)[0]>('g.cloud').data(clouds, (d) => d.id);
    const ce = c.enter().append('g').attr('class', (d) => 'cloud arrive' + (d.need ? ' need' : ''))
      .on('click', (e, d) => { e.stopPropagation(); if (d.need) hand.need(d.ns[0].goal, d.ns[0].need!.subject); else hand.goal(d.id); });
    ce.append('path');
    ce.append('text').attr('class', (d) => (d.need ? 'need-name' : 'cloud-name'));
    ce.filter((d) => !d.need).append('text').attr('class', 'cloud-sub');
    c.exit().remove();
    const all = ce.merge(c);
    all.classed('gone', (d) => !visible(d.ns[0]));
    all.select('path').attr('d', (d) => hull(d.ns))
      .attr('fill', (d) => (d.need ? 'rgba(243,239,230,.6)' : tint(color(d.id), 0.13)))
      .attr('stroke', (d) => (d.need ? '#C9C2B3' : tint(color(d.id), 0.3)));
    all.each(function (d) {
      const cx = d3.mean(d.ns, (n) => n.x!)!, top = d3.min(d.ns, (n) => n.y!)! - 44, g = d3.select(this);
      if (d.need) { g.select('.need-name').attr('x', cx).attr('y', top + 8).text(`${d.ns[0].need!.subject} · ${d.ns.length} to learn`); return; }
      const src = k.sources.find((x) => x.id === d.id), gaps = needsOf(d.id).length;
      g.select('.cloud-name').attr('x', cx).attr('y', top).text((src?.name ?? 'A deleted goal') + (src?.deleted ? ' · deleted' : ''));
      g.select('.cloud-sub').attr('x', cx).attr('y', top + 17).text(`${d.ns.length} learned` + (k.ready && !src?.deleted ? ` · ${gaps} still needed` : ''));
    });
    const l = gL.selectAll<SVGLineElement, Edge>('line').data(edges, (d) => d.source.id + '>' + d.target.id);
    l.enter().append('line').attr('class', (d) => 'edge arrive' + (d.cross ? ' cross' : '') + (d.need ? ' need' : '')).attr('marker-end', 'url(#brain-arrow)');
    l.exit().remove();
    gL.selectAll<SVGLineElement, Edge>('line').attr('x1', (d) => d.source.x!).attr('y1', (d) => d.source.y!)
      .attr('x2', (d) => d.target.x!).attr('y2', (d) => d.target.y!).classed('gone', (d) => !visible(d.source) || !visible(d.target));
    const n = gN.selectAll<SVGGElement, Node>('g.node').data(nodes, (d) => d.id);
    const ne = n.enter().append('g').attr('class', 'node arrive').attr('tabindex', 0).attr('role', 'button')
      .on('click', (e, d) => { e.stopPropagation(); if (d.need) hand.need(d.goal, d.need.subject); else hand.idea(d.id); })
      .on('keydown', (e: KeyboardEvent, d) => { if (e.key === 'Enter') { if (d.need) hand.need(d.goal, d.need.subject); else hand.idea(d.id); } })
      .on('mouseenter', (_e, d) => trace(d.id)).on('mouseleave', () => trace())
      .call(d3.drag<SVGGElement, Node>()
        .on('start', (_e, d) => { sim.alphaTarget(0.25).restart(); d.fx = d.x; d.fy = d.y; })
        .on('drag', (e, d) => { d.fx = e.x; d.fy = e.y; })
        .on('end', (_e, d) => { sim.alphaTarget(reduced ? 0 : 0.015); d.fx = d.fy = null; }));
    ne.append('circle').attr('class', 'ring');
    ne.append('circle').attr('class', 'dot').attr('r', 5);
    ne.append('text').attr('y', 18);
    n.exit().remove();
    gN.selectAll<SVGGElement, Node>('g.node').attr('transform', (d) => `translate(${d.x},${d.y})`)
      .classed('missing', (d) => !!d.need).classed('shared', (d) => (d.idea?.from.length ?? 0) > 1).classed('gone', (d) => !visible(d))
      .attr('aria-label', (d) => d.name).select('text').text((d) => d.name);
  }
  const color = (id: string) => k.sources.find((x) => x.id === id)?.color ?? '#8A857A';
  function trace(id?: string) {
    const near = new Set(id ? [id, ...edges.flatMap((e) => (e.source.id === id || e.target.id === id ? [e.source.id, e.target.id] : []))] : []);
    gN.selectAll<SVGGElement, Node>('g.node').classed('dim', (d) => !!id && !near.has(d.id));
    gL.selectAll<SVGLineElement, Edge>('line').classed('dim', (d) => !!id && d.source.id !== id && d.target.id !== id);
  }
  function fit() {
    const vs = nodes.filter(visible);
    if (!vs.length || !svg.clientWidth) return;
    const [x0, x1] = d3.extent(vs, (n) => n.x!) as [number, number], [y0, y1] = d3.extent(vs, (n) => n.y!) as [number, number];
    const w = svg.clientWidth - hand.right(), h = svg.clientHeight;
    const z = Math.min(1.6, 0.8 * Math.min(w / (x1 - x0 + 160), (h - 60) / (y1 - y0 + 200)));
    s.transition().duration(750).ease(d3.easeCubicInOut)
      .call(zoom.transform, d3.zoomIdentity.translate(w / 2 - (z * (x0 + x1)) / 2, h / 2 + 20 - (z * (y0 + y1)) / 2).scale(z));
  }
  return {
    set(next: Knowledge, f?: string) {
      const refocus = f !== focus;
      k = next; focus = f;
      const goals = [...new Set(k.ideas.map((n) => home(k, n)))];
      const key = goals.join() + '|' + k.ideas.length;
      const first = !placed;
      if (key !== placed) { place(goals); placed = key; }
      const node = (id: string, make: () => Node) => { const o = at.get(id), n = make(); if (o) { n.x = o.x; n.y = o.y; n.vx = o.vx; n.vy = o.vy; } at.set(id, n); return n; };
      nodes = k.ideas.map((idea) => node(idea.id, () => {
        const g = home(k, idea), was = at.get(`need:${g}:${idea.name.toLowerCase()}`), [x, y] = anchors.get(g) ?? [0, 0];
        return { id: idea.id, name: idea.name, cloud: g, goal: g, idea, phase: Math.random() * 6.28,
          x: was?.x ?? x + (Math.random() - 0.5) * 80, y: was?.y ?? y + (Math.random() - 0.5) * 80 };
      }));
      if (focus) for (const need of needsOf(focus)) {
        const id = `need:${focus}:${need.name.toLowerCase()}`, from = k.ideas.find((n) => need.for.includes(n.id));
        nodes.push(node(id, () => ({ id, name: need.name, cloud: `need:${focus}:${need.subject}`, goal: focus!, need, phase: Math.random() * 6.28,
          x: (from && at.get(from.id)?.x) ?? anchors.get(focus!)?.[0] ?? 0, y: (from && at.get(from.id)?.y) ?? anchors.get(focus!)?.[1] ?? 0 })));
      }
      const by = new Map(nodes.map((n) => [n.id, n]));
      edges = k.chains.flatMap((c) => c.premises.flatMap((p) => {
        const a = by.get(p), b = by.get(c.conclusion);
        return a && b ? [{ source: a, target: b, cross: a.goal !== b.goal }] : [];
      }));
      for (const n of nodes) if (n.need) {
        for (const r of n.need.restsOn) { const u = by.get(`need:${n.goal}:${r.toLowerCase()}`); if (u) edges.push({ source: u, target: n, need: true, basics: true }); }
        for (const id of n.need.for) { const t = by.get(id); if (t) edges.push({ source: n, target: t, need: true }); }
      }
      sim.nodes(nodes);
      sim.force('link', d3.forceLink<Node, Edge>(edges).distance((l) => (l.cross ? 140 : l.basics ? 60 : l.need ? 110 : 46))
        .strength((l) => (l.cross ? 0.015 : l.basics ? (l.source.cloud === l.target.cloud ? 0.3 : 0.01) : l.need ? 0.004 : 0.5)));
      sim.alpha(refocus || first ? 0.7 : 0.4).restart();
      draw();
      if (first) { setTimeout(fit, 700); setTimeout(fit, 2200); } else if (refocus) { setTimeout(fit, 650); setTimeout(fit, 1900); }
    },
    fit, trace,
    show(id: string) {
      const n = nodes.find((x) => x.id === id);
      if (!n) return;
      const w = svg.clientWidth - hand.right(), h = svg.clientHeight;
      s.transition().duration(750).call(zoom.transform, d3.zoomIdentity.translate(w / 2 - 1.8 * n.x!, h / 2 - 1.8 * n.y!).scale(1.8));
      trace(id); setTimeout(() => trace(), 1800);
    },
    zoomBy(f: number) { s.transition().call(zoom.scaleBy, f); },
    stop() { sim.stop(); s.selectAll('*').remove(); s.on('.zoom', null); },
  };
}

type Props = { goals: string; cli: string; onOpen(slug: string, concept?: number): void; onLearn(text: string): void };
export function SecondBrain({ goals, cli, onOpen, onLearn }: Props) {
  const [k, setK] = useState<Knowledge>();
  const [focus, setFocus] = useState<string>();
  const [card, setCard] = useState<Card>();
  const [query, setQuery] = useState('');
  const [draft, setDraft] = useState('');
  const [later, setLater] = useState(false); // Not now, until Second Brain is opened again
  const [sure, setSure] = useState(false); // removing a deleted goal's ideas asks once more
  const [sheet, setSheet] = useState<{ name: string; md: string; copied?: boolean }>(); // View .md
  const svg = useRef<SVGSVGElement>(null);
  const map = useRef<ReturnType<typeof makeMap>>(undefined);
  const hand = useRef<Hand>(undefined);
  hand.current = {
    idea: (id) => setCard({ kind: 'idea', id }),
    need: (goal, subject) => { setFocus(goal); setCard({ kind: 'need', goal, subject }); },
    goal: (slug) => { setCard(undefined); setFocus(slug); }, // a goal opens no card: the map is enough
    empty: () => { if (card) setCard(undefined); else setFocus(undefined); },
    right: () => (card ? 400 : 0),
  };
  useEffect(() => {
    const load = () => window.api.knowledge().then(setK);
    load();
    setCard(undefined); setFocus(undefined);
    return window.api.onGraph(load); // each lesson appears as Update adds it
  }, [goals]);
  const has = !!k?.ideas.length;
  useEffect(() => {
    if (!has || !svg.current) return;
    map.current = makeMap(svg.current, { idea: (id) => hand.current!.idea(id), need: (g, s) => hand.current!.need(g, s),
      goal: (g) => hand.current!.goal(g), empty: () => hand.current!.empty(), right: () => hand.current!.right() });
    let t: ReturnType<typeof setTimeout>;
    const fit = () => { clearTimeout(t); t = setTimeout(() => map.current?.fit(), 150); };
    addEventListener('resize', fit);
    return () => { removeEventListener('resize', fit); map.current?.stop(); map.current = undefined; };
  }, [has]);
  useEffect(() => { if (k && map.current) map.current.set(k, focus); }, [k, focus, has]);
  useEffect(() => setSure(false), [card]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || sheet || (e.target as HTMLElement).tagName === 'TEXTAREA') return;
      if (card) setCard(undefined); else setFocus(undefined);
    };
    addEventListener('keydown', key);
    return () => removeEventListener('keydown', key);
  }, [card, sheet]);
  if (!k) return <main className="page" />;

  const source = (id: string) => k.sources.find((x) => x.id === id) ?? { id, name: 'A deleted goal', color: '#8A857A', deleted: true };
  const name = (id: string) => k.ideas.find((n) => n.id === id)?.name ?? '';
  const missing = (goal: string, subject: string) => {
    const mine = k.needs.filter((n) => n.goal === goal);
    return mine.filter((n) => n.subject === subject).sort((a, b) => depth(mine, a) - depth(mine, b));
  };
  const update = async () => { setLater(false); setK(await window.api.update()); };
  const learnAll = (goal: string, names: string[]) => onLearn(`Learn ${listed(names)}, for ${source(goal).name}`);
  const go = (id: string) => <button key={id} className="link" onClick={() => { setCard({ kind: 'idea', id }); map.current?.show(id); }}>{name(id)}</button>;
  const q = query.trim().toLowerCase();
  const hits = q ? k.ideas.filter((n) => [n.name, ...n.aliases].some((a) => a.toLowerCase().includes(q))).slice(0, 8) : [];
  const gaps = q ? [...new Map(k.needs.filter((n) => n.name.toLowerCase().includes(q)).map((n) => [n.name.toLowerCase(), n])).values()].slice(0, 5) : [];
  const lessons = (n: number) => `${n} ${n === 1 ? 'lesson' : 'lessons'}`;

  const detail = () => {
    if (!card) return null;
    if (card.kind === 'idea') {
      const n = k.ideas.find((x) => x.id === card.id);
      if (!n) return null;
      const homes = n.from.map(source), live = homes.some((x) => !x.deleted);
      const from = k.chains.filter((c) => c.conclusion === n.id), to = [...new Set(k.chains.filter((c) => c.premises.includes(n.id)).map((c) => c.conclusion))];
      const words = n.notes?.filter((x) => x.words) ?? [], first = n.notes?.filter((x) => x.atFirst) ?? [];
      const tag = (x: { goal: string; concept: number }) => ((n.notes?.length ?? 0) > 1 ? <span className="soft">{source(x.goal).name}, concept {x.concept + 1}: </span> : null);
      return (<>
        <span className="kicker">{homes.map((x) => x.name).join(' · ')}{n.by === 'test' ? ' · passed a test' : n.by === 'said' ? ' · you said you knew it' : ''}</span>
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
        {!live && (!sure ? <button className="secondary" onClick={() => setSure(true)}>Remove from Second Brain…</button>
          : <div className="row"><p className="soft">Remove the ideas only “{homes[0].name}” taught from your Second Brain?</p>
            <button className="secondary" autoFocus onClick={() => setSure(false)}>Cancel</button>
            <button className="primary danger" onClick={async () => { setK(await window.api.forget(homes[0].id)); setCard(undefined); }}>Remove</button></div>)}
      </>);
    }
    const goalName = source(card.goal).name;
    if (card.kind === 'need') {
      const items = missing(card.goal, card.subject);
      if (!items.length) return <><span className="kicker">{card.subject} · for {goalName}</span><h2>{card.subject}</h2><p className="soft">Nothing left to learn here.</p></>;
      const ready = (n: Need) => !n.restsOn.some((r) => items.some((m) => same(m.name, r)));
      return (<>
        <span className="kicker">{card.subject} · for {goalName}</span>
        <h2>{card.subject}</h2>
        <p className="soft">{items.length} {items.length === 1 ? 'concept' : 'concepts'} this goal rests on that you haven’t learned yet, basics first.</p>
        <ul className="needs">{items.map((n) => (
          <li key={n.name}><b>{n.name}</b>
            <span className="soft">{n.why}{n.restsOn.length && !ready(n) ? ` · rests on ${listed(n.restsOn.filter((r) => items.some((m) => same(m.name, r))))}` : ' · ready to learn'}</span>
            <span className="quiet">
              <button className="link" onClick={async () => setK(await window.api.know(card.goal, n.name))}>I know this</button>
              <button className="link" onClick={async () => setK(await window.api.notForMe(n.name))}>Not for me</button></span>
          </li>))}</ul>
        <div className="row">
          <button className="primary" onClick={() => { setDraft(''); setCard({ kind: 'quiz', goal: card.goal, subject: card.subject, names: items.map((n) => n.name), i: 0, answers: [] }); }}>Test me</button>
          <button className="secondary" onClick={() => learnAll(card.goal, items.map((n) => n.name))}>Learn all</button>
        </div>
        <p className="soft small">Test me asks one question on each, answered in your own words. Each one you pass moves into your goal. Checking uses a little of your {cli} usage.</p>
        {k.skip.length > 0 && <><h4>Not for you</h4><p className="soft">{k.skip.map((x) => <span key={x} className="put">{x} <button className="link" onClick={async () => setK(await window.api.notForMe(x, true))}>Put back</button></span>)}</p></>}
      </>);
    }
    if (card.kind === 'quiz') {
      const n = card.names[card.i], last = card.i + 1 === card.names.length;
      const next = async () => {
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
        <span className="kicker">Test me · {card.i + 1} of {card.names.length}</span>
        <h2>{n}</h2>
        <div className="bar"><i style={{ width: `${(card.i / card.names.length) * 100}%` }} /></div>
        <p className="q">{question(n, goalName)}</p>
        <textarea autoFocus value={draft} placeholder="Answer in your own words" onChange={(e) => setDraft(e.target.value)} />
        <div className="row"><button className="primary" onClick={next}>{last ? 'Check my answers' : 'Next'}</button>
          <button className="secondary" onClick={() => setCard({ kind: 'need', goal: card.goal, subject: card.subject })}>Stop</button></div>
      </>);
    }
    if (card.kind === 'checking') return <><span className="kicker">Test me</span><h2>Checking your answers…</h2><div className="bar"><i style={{ width: '100%' }} /></div></>;
    const passed = card.results.filter((r) => r.pass), rest = card.results.filter((r) => !r.pass).map((r) => r.name);
    return (<>
      <span className="kicker">Test me · results</span>
      <h2>{card.error ? 'Not checked' : `${passed.length} of ${card.results.length} passed`}</h2>
      {card.error ? <p className="soft">{card.error}</p> : <ul className="needs">{card.results.map((r) =>
        <li key={r.name}><b><span className={r.pass ? 'pass' : 'not'}>{r.pass ? '✓ Passed' : 'Not yet'}</span> · {r.name}</b><span className="soft">{r.why}</span></li>)}</ul>}
      {passed.length > 0 && <p className="soft small">{listed(passed.map((r) => r.name))} {passed.length === 1 ? 'is' : 'are'} now in {goalName}.</p>}
      <div className="row"><button className="primary" onClick={() => setCard(missing(card.goal, card.subject).length ? { kind: 'need', goal: card.goal, subject: card.subject } : undefined)}>Done</button>
        {rest.length > 0 && <button className="secondary" onClick={() => learnAll(card.goal, rest)}>Learn the rest</button>}</div>
    </>);
  };

  return (
    <main className="page brain">
      {!has ? (
        <div className="empty"><h1>Nothing here <i>yet</i></h1>
          <p>Each goal you learn becomes a cloud of what you learned, in your own words. Around it, Second Brain shows what that goal still rests on, down to what you already know.</p></div>
      ) : <svg ref={svg} aria-label="Your Second Brain" />}
      <div className="side">
        {has && <div className="float search"><IconSearch size={15} stroke={1.75} />
          <input value={query} placeholder="Find a concept…" aria-label="Find a concept" spellCheck={false}
            onChange={(e) => setQuery(e.target.value)} onKeyDown={(e) => { if (e.key === 'Escape') setQuery(''); }} /></div>}
        {q && <div className="float results">
          {hits.map((n) => <button key={n.id} onClick={() => { setQuery(''); if (focus && focus !== home(k, n)) setFocus(undefined); setCard({ kind: 'idea', id: n.id }); setTimeout(() => map.current?.show(n.id), 50); }}>
            <span className="dot" style={{ background: source(home(k, n)).color }} />{n.name}<span className="soft">{source(home(k, n)).name}</span></button>)}
          {gaps.map((n) => <button key={'need' + n.name} onClick={() => { setQuery(''); setFocus(n.goal); setCard({ kind: 'need', goal: n.goal, subject: n.subject }); }}>
            <span className="hollow" />{n.name}<span className="soft">still needed · {n.subject}</span></button>)}
          {!hits.length && !gaps.length && <p className="soft">You haven’t learned “{query.trim()}” yet.</p>}
        </div>}
        {has && <p className="crumbs">{focus ? <><button className="link" onClick={() => { setCard(undefined); setFocus(undefined); }}>All goals</button> › <b>{source(focus).name}</b></>
          : <><b>All goals</b> · {new Set(k.ideas.map((n) => home(k, n))).size} goals, {k.ideas.length} concepts</>}
          {' · '}<button className="link" onClick={() => window.api.saveNote(undefined, 'Second Brain')}>Download all</button></p>}
        {k.adding ? <p className="float note">{k.adding}</p>
          : k.pending > 0 && !later ? <div className="float note">
            <p>{lessons(k.pending)} since your last update.</p>
            <p className="soft">Updating uses some of your {cli} usage.</p>
            <div className="row"><button className="primary" onClick={update}>Update</button><button className="secondary" onClick={() => setLater(true)}>Not now</button></div></div>
          : k.pending > 0 ? <p className="float note">{lessons(k.pending)} not added · <button className="link" onClick={update}>Update</button></p>
          : has && !k.ready ? <div className="float note"><p>Work out what each goal still needs.</p><p className="soft">Uses some of your {cli} usage.</p>
            <div className="row"><button className="primary" onClick={update}>Update</button></div></div> : null}
      </div>
      {has && <p className="hint">{focus ? 'Dashed clouds hold what this goal still needs · click one to test yourself or learn it'
        : 'Click a goal to see what it still needs · drag a concept · hover to trace its links'}</p>}
      {has && <div className="float zoom"><button aria-label="Zoom in" onClick={() => map.current?.zoomBy(1.3)}>＋</button>
        <button aria-label="Zoom out" onClick={() => map.current?.zoomBy(1 / 1.3)}>−</button><button onClick={() => map.current?.fit()}>Fit</button></div>}
      {card && <aside className="float card">
        <button className="close" aria-label="Close" onClick={() => setCard(undefined)}><IconX size={15} /></button>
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
