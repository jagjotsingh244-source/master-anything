// Second Brain (v0.6, docs/SECOND-BRAIN.md, docs/DESIGN.md screen 8): every idea the tutor taught,
// grouped into subject blobs, with the directions the learner is heading in. Drawn the way
// learnharness draws its graph (a dark canvas, soft clouds, thin arrows for reasoning); blobs,
// directions, strength, ghost dots, notes and search are this project's. The main process
// judges nothing new here: it sends what the AI judged and what the app counted (src/main/knowledge).
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { IconCopy, IconDownload, IconFileText, IconSearch, IconX, IconZoomIn, IconZoomOut, IconZoomReset } from '@tabler/icons-react';
import { forceLink, forceManyBody, forceSimulation, forceX, forceY, type SimulationLinkDatum, type SimulationNodeDatum } from 'd3-force';
import type { Answer, Blob, Ghost, Idea, Knowledge } from '../../main/knowledge/index.ts';

type GNode = SimulationNodeDatum & { id: string; cluster: string; idea?: Idea; ghost?: Ghost };
type GEdge = { source: GNode; target: GNode; arrow: boolean; chain: number };
type View = { k: number; x: number; y: number }; // screen = world × k + (x, y)

// An idea's blob; one with none yet (a lesson from before v0.6, until Update) sits with its goal.
const clusterOf = (n: Idea) => n.blob ?? 'goal:' + n.from[0];

// Learnharness's force set, at its defaults: links 40 long (20 into a junction), charge −240, a
// pull of 0.12 to the middle and of 0.15 to the middle of each blob. Related blobs pull together
// (a spring 110 long between their middles), so unrelated directions drift apart. Ideas start in a
// sunflower spiral around their blob's spot, each direction's blobs side by side, so the same
// brain lays out the same way.
function layout(k: Knowledge) {
  const ties = [...new Map(k.directions.flatMap((d) => d.links).map((l) => [[l.from, l.to].sort().join('\n'), l])).values()];
  const clusters = [...new Set([...k.directions.flatMap((d) => d.blobs), ...k.ideas.map(clusterOf)])]
    .filter((c) => k.ideas.some((n) => clusterOf(n) === c) || k.ghosts.some((g) => g.blob === c));
  const placed = new Map<string, number>();
  const spot = (c: string) => {
    const i = clusters.indexOf(c), j = placed.get(c) ?? 0;
    placed.set(c, j + 1);
    const t = (2 * Math.PI * i) / clusters.length, r = clusters.length > 1 ? Math.max(150, 30 * clusters.length) : 0;
    return { x: Math.cos(t) * r + 14 * Math.sqrt(j) * Math.cos(j * 2.4), y: Math.sin(t) * r + 14 * Math.sqrt(j) * Math.sin(j * 2.4) };
  };
  const nodes: GNode[] = [
    ...k.ideas.map((idea) => ({ id: idea.id, cluster: clusterOf(idea), idea, ...spot(clusterOf(idea)) })),
    ...k.ghosts.filter((g) => clusters.includes(g.blob)).map((ghost, i) => ({ id: 'g' + i, cluster: ghost.blob, ghost, ...spot(ghost.blob) })),
  ];
  const at = new Map(nodes.map((n) => [n.id, n]));
  const edges: { source: string; target: string; arrow: boolean; chain: number }[] = [];
  k.chains.forEach((c, i) => {
    const to = at.get(c.conclusion);
    if (!to || c.premises.some((p) => !at.has(p))) return;
    if (c.premises.length === 1) { edges.push({ source: c.premises[0], target: c.conclusion, arrow: true, chain: i }); return; }
    // Premises that only give the conclusion together meet at a junction dot first.
    const ps = c.premises.map((p) => at.get(p)!);
    const j: GNode = { id: 'j' + i, cluster: to.cluster,
      x: (to.x! + ps.reduce((s, p) => s + p.x!, 0) / ps.length) / 2 + 3, y: (to.y! + ps.reduce((s, p) => s + p.y!, 0) / ps.length) / 2 + 3 };
    nodes.push(j);
    for (const p of c.premises) edges.push({ source: p, target: j.id, arrow: false, chain: i });
    edges.push({ source: j.id, target: c.conclusion, arrow: true, chain: i });
  });
  const middles = () => {
    const mid = new Map<string, { x: number; y: number; n: number }>();
    for (const n of nodes) { const m = mid.get(n.cluster) ?? { x: 0, y: 0, n: 0 }; m.x += n.x!; m.y += n.y!; m.n++; mid.set(n.cluster, m); }
    for (const m of mid.values()) { m.x /= m.n; m.y /= m.n; }
    return mid;
  };
  const pull = (alpha: number) => {
    const mid = middles();
    for (const n of nodes) {
      const m = mid.get(n.cluster)!;
      if (m.n > 1) { n.vx! += (m.x - n.x!) * 0.15 * alpha; n.vy! += (m.y - n.y!) * 0.15 * alpha; }
    }
    for (const t of ties) {
      const a = mid.get(t.from), b = mid.get(t.to);
      if (!a || !b) continue;
      const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 1, f = ((d - 110) / d) * 0.04 * alpha;
      for (const n of nodes) {
        if (n.cluster === t.from) { n.vx! += dx * f; n.vy! += dy * f; }
        if (n.cluster === t.to) { n.vx! -= dx * f; n.vy! -= dy * f; }
      }
    }
  };
  forceSimulation(nodes)
    .force('link', forceLink<GNode, SimulationLinkDatum<GNode>>(edges).id((d) => d.id)
      .distance((l) => ((l.source as GNode).idea && (l.target as GNode).idea ? 40 : 20)))
    .force('charge', forceManyBody<GNode>().strength((n) => (n.ghost ? -30 : -240))) // ghost dots stay close to their blob
    .force('x', forceX(0).strength(0.12)).force('y', forceY(0).strength(0.12))
    .force('cluster', pull)
    .stop().tick(300);
  const xs = nodes.map((n) => n.x!), ys = nodes.map((n) => n.y!);
  const box = { x: Math.min(...xs) - 60, y: Math.min(...ys) - 24, w: Math.max(...xs) - Math.min(...xs) + 120, h: Math.max(...ys) - Math.min(...ys) + 42 }; // room for blob names
  return { nodes, edges: edges as unknown as GEdge[], clusters, ties: ties.filter((t) => clusters.includes(t.from) && clusters.includes(t.to)), mid: middles(), box };
}

// A label in at most two short lines.
function lines(text: string, max: number): string[] {
  const out = [''];
  for (const w of text.split(' ')) {
    if (out.at(-1)!.length + w.length + 1 <= max || !out.at(-1)) out[out.length - 1] = (out.at(-1) + ' ' + w).trim();
    else if (out.length < 2) out.push(w);
    else { out[1] = out[1].replace(/[\s,.;:]*$/, '') + '…'; break; }
  }
  return out.map((l) => (l.length > max + 2 ? l.slice(0, max) + '…' : l));
}

// Learnharness's viewport rule: fully zoomed out is the fit, and there the view is centred,
// below the controls that float over the top of the canvas and, in a wide pane, left of the
// column of cards down the right.
const fitView = (b: { x: number; y: number; w: number; h: number }, pane: number, h: number): View => {
  const w = pane >= 760 ? pane - 320 : pane;
  const k = Math.min((w - 40) / b.w, (h - 110) / b.h, 6);
  return { k, x: (w - b.w * k) / 2 - b.x * k, y: 70 + (h - 110 - b.h * k) / 2 - b.y * k };
};
const LABEL = 3.2; // world units; labels fade in from 7 to 9px on screen, and blob names fade out

// A blob's strength for one direction, or the weaker of all (DECISION-SB-P11): its cloud's
// opacity runs from 8% (nothing needed known) to 32% (all of it); no direction needs it: 16%.
const weakest = (b: Blob | undefined, dir?: string) =>
  b?.strength.filter((s) => !dir || s.direction === dir).sort((x, y) => x.known / x.needed - y.known / y.needed)[0];
const opacity = (b: Blob | undefined, dir?: string) => { const s = weakest(b, dir); return s ? 0.08 + 0.24 * (s.known / s.needed) : 0.16; };

type Props = { goals: string; cli: string; onOpen(slug: string, concept?: number): void; onLearn(text: string): void };
export function SecondBrain({ goals, cli, onOpen, onLearn }: Props) {
  const [k, setK] = useState<Knowledge>();
  const [fresh, setFresh] = useState<Set<string>>(new Set()); // ideas the last update added: they fade in
  const seenIds = useRef<Set<string>>(undefined);
  const [pick, setPick] = useState<string>(); // an idea: its note card
  const [blob, setBlob] = useState<string>(); // a blob: its card
  const [hover, setHover] = useState<string>();
  const [dir, setDir] = useState<string>(); // a direction in focus
  const [sure, setSure] = useState(false); // removing a deleted goal's ideas asks once more
  const [sheet, setSheet] = useState<{ name: string; md: string; copied?: boolean }>(); // View .md
  const [query, setQuery] = useState('');
  const [answer, setAnswer] = useState<{ q: string; a?: Answer; error?: string }>();
  const [later, setLater] = useState(false); // Not now, until Second Brain is opened again
  const [ran, setRan] = useState(false); // Update was pressed here: say what it found
  const [size, setSize] = useState<{ w: number; h: number }>();
  const [view, setView] = useState<View>();
  const svg = useRef<SVGSVGElement>(null);
  const drag = useRef<{ x: number; y: number; moved: boolean }>(undefined);
  const watch = useRef<ResizeObserver>(undefined);
  useEffect(() => {
    const load = () => window.api.knowledge().then((n) => {
      const before = seenIds.current;
      setFresh(new Set(before ? n.ideas.filter((x) => !before.has(x.id)).map((x) => x.id) : []));
      seenIds.current = new Set(n.ideas.map((x) => x.id));
      setK(n);
    });
    load();
    setPick(undefined); setBlob(undefined);
    return window.api.onGraph(load); // each lesson appears as Update adds it
  }, [goals]);
  useEffect(() => setSure(false), [pick]);
  const g = useMemo(() => (k?.ideas.length ? layout(k) : undefined), [k]);
  const fit = g && size ? fitView(g.box, size.w, size.h) : undefined;
  useEffect(() => setView(fit), [fit?.k, fit?.x, fit?.y]); // a new map or window size starts at the fit
  const measure = useCallback((el: HTMLDivElement | null) => {
    watch.current?.disconnect();
    if (!el) return;
    watch.current = new ResizeObserver(([e]) => setSize({ w: e.contentRect.width, h: e.contentRect.height }));
    watch.current.observe(el);
  }, []);
  const zoom = useCallback((factor: number, at?: { x: number; y: number }) => setView((v) => {
    if (!v || !fit) return v;
    const z = Math.min(Math.max(v.k * factor, fit.k), fit.k * 8);
    if (z <= fit.k) return fit;
    const p = at ?? { x: size!.w / 2, y: size!.h / 2 };
    return { k: z, x: p.x - (p.x - v.x) * (z / v.k), y: p.y - (p.y - v.y) * (z / v.k) };
  }), [fit?.k, fit?.x, fit?.y, size?.w, size?.h]);
  useEffect(() => { // a wheel listener that may cancel scrolling (React's is passive)
    const el = svg.current;
    if (!el) return;
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      const r = el.getBoundingClientRect();
      zoom(Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.002)), { x: e.clientX - r.left, y: e.clientY - r.top });
    };
    el.addEventListener('wheel', wheel, { passive: false });
    return () => el.removeEventListener('wheel', wheel);
  }, [zoom, g]);
  if (!k) return <main className="page" />;

  const source = (id: string) => k.sources.find((x) => x.id === id) ?? { id, name: 'A deleted goal', color: '#8A857A', deleted: true };
  const blobInfo = (c: string) => k.blobs.find((b) => b.name === c);
  const blobName = (c: string) => (c.startsWith('goal:') ? source(c.slice(5)).name : c);
  const blobColor = (c: string) => (c.startsWith('goal:') ? source(c.slice(5)).color : blobInfo(c)?.color ?? '#8A857A');
  const only = (id: string) => k.ideas.filter((n) => n.from.length === 1 && n.from[0] === id).length;
  const name = (id: string) => k.ideas.find((n) => n.id === id)?.name ?? '';
  const v = view ?? fit;
  const focusDir = k.directions.find((d) => d.name === dir);
  const out = (c: string) => !!focusDir && !focusDir.blobs.includes(c); // outside the direction in focus
  // What the picked or hovered idea follows from and leads to: its chains, their ideas and junctions.
  const lit = pick ?? hover;
  const chains = lit ? k.chains.flatMap((c, i) => (c.conclusion === lit || c.premises.includes(lit) ? [i] : [])) : [];
  const near = new Set(lit ? [lit, ...chains.flatMap((i) => [k.chains[i].conclusion, ...k.chains[i].premises, 'j' + i])] : []);
  const chosen = k.ideas.find((n) => n.id === pick);
  const shownLabels = v ? Math.min(Math.max((LABEL * v.k - 7) / 2, 0), 1) : 1;
  const tap = (f: () => void) => () => { if (!drag.current?.moved) f(); };
  const q = query.trim().toLowerCase().replace(/^do i (really )?know\s*/, '').replace(/[?.!\s]+$/, ''); // the filter looks for the topic, not the question
  const seen = (n: GNode): boolean => !q || (n.idea ? (n.idea.name + ' ' + n.idea.statement).toLowerCase().includes(q) : n.ghost ? n.ghost.name.toLowerCase().includes(q) // a topic still needed matches by its name
    : g!.edges.every((e) => (e.target !== n || seen(e.source)) && (e.source !== n || seen(e.target))));
  const matches = q && g ? g.nodes.filter((n) => n.idea && seen(n)).length : 0;
  const openIdea = (id: string) => { setBlob(undefined); setPick(id); };
  const openBlob = (c: string) => { setPick(undefined); setBlob(c); };
  const go = (id: string) => <button className="link" onClick={() => openIdea(id)}>{name(id)}</button>;
  // Where I learned it: one link per lesson, opening that chat at its start.
  const where = (n: Idea) => n.notes?.length ? n.notes.map((x) => {
    const s = source(x.goal);
    return s.deleted ? <span key={x.goal + x.concept}>{s.name} · concept {x.concept + 1} (deleted)</span>
      : <button key={x.goal + x.concept} className="link" onClick={() => onOpen(x.goal, x.concept)}>{s.name} · concept {x.concept + 1}</button>;
  }) : n.from.map((id) => { const s = source(id); return s.deleted ? <span key={id}>{s.name} (deleted)</span>
    : <button key={id} className="link" onClick={() => onOpen(id)}>{s.name}</button>; });
  const learn = (topic: string, direction?: string) => <button className="secondary" onClick={() => onLearn(direction ? `Learn ${topic}, for ${direction}` : `Learn ${topic}`)}>Start learning this</button>;
  const coming = (c: { goal: string; name: string }) => <><span className="soft">Coming up in {c.name}</span>
    <button className="secondary" onClick={() => onOpen(c.goal)}>Open goal</button></>;
  const ask = async () => {
    const text = query.trim();
    if (!text) return;
    setAnswer({ q: text });
    try { const a = await window.api.ask(text); setAnswer((x) => (x?.q === text ? { q: text, a } : x)); }
    catch (e) { setAnswer((x) => (x?.q === text ? { q: text, error: String((e as Error).message ?? e).replace(/^Error invoking remote method '[^']+': (Error: )?/, '') } : x)); }
  };
  const update = async () => { setRan(true); setLater(false); setK(await window.api.update()); };
  const lessons = (n: number) => `${n} ${n === 1 ? 'lesson' : 'lessons'}`;

  return (
    <main className="page knowledge">
      <header className="top"><span>Second Brain</span>
        <span>
          {g && <span className="pill search"><IconSearch size={13} stroke={1.75} />
            <input value={query} placeholder="Do I know…?" aria-label="Do I know…?" spellCheck={false}
              onChange={(e) => { setQuery(e.target.value); setAnswer(undefined); }}
              onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); ask(); } if (e.key === 'Escape') { setQuery(''); setAnswer(undefined); } }} />
            {q && <span className="n">{matches ? matches : g.nodes.some((n) => n.ghost && seen(n)) ? 'Still needed' : 'No matching ideas'}</span>}</span>}
          <span className="pill">{k.ideas.length} {k.ideas.length === 1 ? 'idea' : 'ideas'} · {k.directions.length} {k.directions.length === 1 ? 'direction' : 'directions'}</span>
        </span></header>
      {!g ? (
        <div className="empty"><h1>Nothing here <i>yet</i></h1>
          <p>Each concept you finish adds its ideas here, with your own words on each, grouped by subject and by where you’re heading.</p></div>
      ) : (
        <div className="graph" ref={measure}>
          {v && <svg ref={svg} aria-label="Your Second Brain" className={fit && v.k > fit.k ? 'zoomed' : ''}
            onPointerDown={(e) => { if (e.button === 0) drag.current = { x: e.clientX, y: e.clientY, moved: false }; }}
            onPointerMove={(e) => {
              const d = drag.current;
              if (!d || !(e.buttons & 1) || !fit || v.k <= fit.k) return; // at the fit there is nothing to move
              if (!d.moved && Math.hypot(e.clientX - d.x, e.clientY - d.y) < 4) return;
              if (!d.moved) svg.current?.setPointerCapture(e.pointerId);
              d.moved = true;
              const dx = e.clientX - d.x, dy = e.clientY - d.y;
              setView((w) => w && { ...w, x: w.x + dx, y: w.y + dy });
              d.x = e.clientX; d.y = e.clientY;
            }}
            onPointerUp={() => setTimeout(() => (drag.current = undefined))}
            onClick={tap(() => { setPick(undefined); setBlob(undefined); setDir(undefined); })}>
            <defs>
              <filter id="cloud" filterUnits="userSpaceOnUse" x={g.box.x - 200} y={g.box.y - 200} width={g.box.w + 400} height={g.box.h + 400}>
                <feGaussianBlur stdDeviation="16" />
              </filter>
            </defs>
            <g transform={`translate(${v.x},${v.y}) scale(${v.k})`}>
              <g className="settle">
                <g className="clouds">{g.clusters.map((c) => (
                  <g key={c} filter="url(#cloud)" fill={blobColor(c)} stroke={blobColor(c)} className={out(c) ? 'faint' : ''}
                    style={{ opacity: out(c) ? undefined : opacity(blobInfo(c), dir) }}>
                    {g.nodes.filter((n) => n.cluster === c && !n.ghost).map((n) => <circle key={n.id} cx={n.x} cy={n.y} r={20} />)}
                    {g.edges.filter((e) => e.source.cluster === c && e.target.cluster === c).map((e, i) =>
                      <line key={i} x1={e.source.x} y1={e.source.y} x2={e.target.x} y2={e.target.y} strokeWidth={40} strokeLinecap="round" />)}
                  </g>))}
                </g>
                <g className="names" style={{ opacity: 1 - shownLabels }}>{g.clusters.map((c) => {
                  const m = g.mid.get(c)!, s = weakest(blobInfo(c), dir);
                  return <text key={c} fill={blobColor(c)} x={m.x} y={m.y} className={out(c) ? 'faint' : ''}
                    style={{ fontSize: 15 / v.k, strokeWidth: 4 / v.k, pointerEvents: shownLabels > 0.7 ? 'none' : 'auto' }}
                    onClick={(e) => { e.stopPropagation(); tap(() => openBlob(c))(); }}>
                    {blobName(c)}
                    {s && <tspan className="need" x={m.x} dy="1.3em" style={{ fontSize: 11 / v.k }}>{s.known} of {s.needed} needed</tspan>}
                  </text>;
                })}</g>
                {g.ties.map((t) => {
                  const a = g.mid.get(t.from)!, b = g.mid.get(t.to)!;
                  const solid = k.directions.some((d) => d.links.some((l) => l.from === t.from && l.to === t.to && l.solid));
                  return <line key={t.from + t.to} className={'tie' + (solid ? ' solid' : '') + (out(t.from) || out(t.to) ? ' faint' : '')} x1={a.x} y1={a.y} x2={b.x} y2={b.y} />;
                })}
                {g.edges.map((e, i) => {
                  const faint = (lit && !chains.includes(e.chain)) || out(e.target.cluster) ? ' faint' : '';
                  const dx = e.target.x! - e.source.x!, dy = e.target.y! - e.source.y!, len = Math.hypot(dx, dy) || 1;
                  const ux = dx / len, uy = dy / len, r = e.target.idea ? (e.target.idea.from.length > 1 ? 3.6 : 2) : 0.9;
                  const tx = e.target.x! - ux * (r + 0.4), ty = e.target.y! - uy * (r + 0.4);
                  return (<g key={i} className={'reason' + faint + (!seen(e.source) || !seen(e.target) ? ' hidden' : '')}>
                    <line x1={e.source.x} y1={e.source.y} x2={e.arrow ? tx - ux * 2 : e.target.x} y2={e.arrow ? ty - uy * 2 : e.target.y} />
                    {e.arrow && <path d={`M${tx},${ty}L${tx - ux * 2.6 - uy * 1.2},${ty - uy * 2.6 + ux * 1.2}L${tx - ux * 2.6 + uy * 1.2},${ty - uy * 2.6 - ux * 1.2}Z`} />}
                  </g>);
                })}
                {g.nodes.map((n) => {
                  const faint = (lit && !near.has(n.id)) || out(n.cluster) ? ' faint' : '';
                  if (n.ghost) return (
                    <g key={n.id} className={'ghost' + faint + (seen(n) ? '' : ' hidden')} transform={`translate(${n.x},${n.y})`}
                      onClick={(e) => { e.stopPropagation(); tap(() => openBlob(n.cluster))(); }}>
                      <title>{`${n.ghost.name}: ${n.ghost.direction} needs this`}</title>
                      <circle r={2} />
                      <text y={6.2} className="ilabel" style={{ fontSize: LABEL, opacity: shownLabels * 0.8 }}>
                        {lines(n.ghost.name, 18).map((t, i) => <tspan key={i} x={0} dy={i ? '1.15em' : 0}>{t}</tspan>)}
                      </text>
                    </g>);
                  if (!n.idea) return <circle key={n.id} className={'junction' + faint + (seen(n) ? '' : ' hidden')} cx={n.x} cy={n.y} r={0.9} />;
                  const shared = n.idea.from.length > 1;
                  return (
                    <g key={n.id} className={'idea' + faint + (pick === n.id ? ' picked' : '') + (shared ? ' shared' : '') + (fresh.has(n.id) ? ' arrive' : '') + (seen(n) ? '' : ' hidden')}
                      transform={`translate(${n.x},${n.y})`}
                      onClick={(e) => { e.stopPropagation(); tap(() => openIdea(n.id))(); }}
                      onMouseEnter={() => setHover(n.id)} onMouseLeave={() => setHover(undefined)}
                      tabIndex={0} role="button" aria-label={n.idea.name}
                      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openIdea(n.id); } }}>
                      <title>{n.idea.name}</title>
                      {shared && <circle className="ring" r={3.6} />}
                      <circle r={shared ? 2.4 : 2} />
                      <text y={shared ? 7.6 : 6.2} className="ilabel" style={{ fontSize: LABEL, opacity: shownLabels }}>
                        {lines(n.idea.name, 18).map((t, i) => <tspan key={i} x={0} dy={i ? '1.15em' : 0}>{t}</tspan>)}
                      </text>
                    </g>);
                })}
                <g className="ways">{k.directions.map((d) => {
                  const mine = g.nodes.filter((n) => d.blobs.includes(n.cluster));
                  if (!mine.length) return null;
                  const x = mine.reduce((s, n) => s + n.x!, 0) / mine.length, y = Math.min(...mine.map((n) => n.y!)) - 16 / v.k - 6;
                  return <text key={d.name} x={x} y={y} className={dir && dir !== d.name ? 'faint' : dir ? 'on' : ''} style={{ fontSize: 11 / v.k, strokeWidth: 4 / v.k }}
                    onClick={(e) => { e.stopPropagation(); tap(() => setDir(dir === d.name ? undefined : d.name))(); }}>{d.name.toUpperCase()}</text>;
                })}</g>
              </g>
            </g>
          </svg>}
          <div className="zoom">
            <button aria-label="Zoom in" onClick={() => zoom(1.5)}><IconZoomIn size={16} stroke={1.75} /></button>
            <button aria-label="Zoom out" onClick={() => zoom(1 / 1.5)}><IconZoomOut size={16} stroke={1.75} /></button>
            <button aria-label="Fit the map" title="Fit the map" onClick={() => setView(fit)}><IconZoomReset size={16} stroke={1.75} /></button>
          </div>
          {chosen && (() => {
            const home = chosen.from.map(source);
            const live = home.some((s) => !s.deleted);
            const from = k.chains.filter((c) => c.conclusion === chosen.id);
            const to = [...new Set(k.chains.filter((c) => c.premises.includes(chosen.id)).map((c) => c.conclusion))];
            const words = chosen.notes?.filter((x) => x.words) ?? [], first = chosen.notes?.filter((x) => x.atFirst) ?? [];
            const tag = (x: { goal: string; concept: number }) => ((chosen.notes?.length ?? 0) > 1 ? <span className="soft">{source(x.goal).name}, concept {x.concept + 1}: </span> : null);
            return (
              <aside className="detail">
                <span className="from">{chosen.blob && <span><span className="dot" style={{ background: blobColor(chosen.blob) }} />{chosen.blob}</span>}
                  {home.map((s) => <span key={s.id}>{s.name}{s.deleted ? ' · deleted goal' : ''}</span>)}</span>
                <h3>{chosen.name}</h3>
                <p className="statement">{chosen.statement}</p>
                <h4>In your words</h4>
                {words.length ? words.map((x, i) => <p key={i} className="mine">{tag(x)}{x.words}</p>)
                  : <p className="linked">You haven’t explained this one in your own words yet.</p>}
                {first.length > 0 && <><h4>At first you thought</h4>{first.map((x, i) => <p key={i} className="mine">{tag(x)}{x.atFirst}</p>)}</>}
                {from.length > 0 && <p className="linked">Follows from {from.map((c, i) => <span key={i}>{i ? '; or from ' : ''}
                  {c.premises.map((p, j) => <span key={p}>{j ? ' and ' : ''}{go(p)}</span>)}</span>)}.</p>}
                {to.length > 0 && <p className="linked">Leads to {to.map((id, i) => <span key={id}>{i ? ', ' : ''}{go(id)}</span>)}.</p>}
                <h4>Where I learned it</h4>
                <p className="where">{where(chosen)}</p>
                <div className="row">
                  <button className="secondary" onClick={async () => setSheet({ name: chosen.name, md: await window.api.note(chosen.id) })}><IconFileText size={15} stroke={1.75} />View .md</button>
                  <button className="secondary" onClick={() => window.api.saveNote(chosen.id, chosen.name)}><IconDownload size={15} stroke={1.75} />Download .md</button>
                </div>
                {!live && (!sure ? <button className="secondary" onClick={() => setSure(true)}>Remove from Second Brain…</button>
                  : <div className="row"><p className="ask">Remove the {only(home[0].id)} ideas only “{home[0].name}” taught from your Second Brain?</p>
                    <button className="secondary" autoFocus onClick={() => setSure(false)}>Cancel</button>
                    <button className="primary danger" onClick={async () => { setK(await window.api.forget(home[0].id)); setPick(undefined); }}>Remove</button>
                  </div>)}
              </aside>
            );
          })()}
          {blob && (() => {
            const info = blobInfo(blob);
            const ideas = k.ideas.filter((n) => clusterOf(n) === blob);
            const ghosts = k.ghosts.filter((x) => x.blob === blob);
            const why = (topic: string) => k.directions.flatMap((d) => d.next).find((n) => n.topic === topic)?.why;
            const next = k.directions.flatMap((d) => d.next.filter((n) => n.blob === blob).map((n) => ({ ...n, direction: d.name })));
            const restsOn = g.ties.filter((t) => t.from === blob).map((t) => t.to), neededBy = g.ties.filter((t) => t.to === blob).map((t) => t.from);
            const to = (c: string) => <button key={c} className="link" onClick={() => openBlob(c)}>{blobName(c)}</button>;
            const join = (xs: string[]) => xs.map((c, i) => <span key={c}>{i ? ', ' : ''}{to(c)}</span>);
            return (
              <aside className="detail">
                <span className="from"><span><span className="dot" style={{ background: blobColor(blob) }} />BLOB</span></span>
                <h3>{blobName(blob)}</h3>
                {info?.strength.length ? info.strength.map((s) => <p key={s.direction} className="statement">For {s.direction}: {s.known} of {s.needed} needed</p>)
                  : <p className="linked">No direction needs this yet.</p>}
                {ideas.length > 0 && <><h4>What’s in it</h4><ul className="list">{ideas.map((n) =>
                  <li key={n.id}>{go(n.id)} <span className="soft">· </span><span className="where">{where(n)}</span></li>)}</ul></>}
                {ghosts.length > 0 && <><h4>Still needed</h4><ul className="list">{ghosts.map((x) =>
                  <li key={x.direction + x.name}>{x.name} <span className="soft">· {why(x.name) ?? `${x.direction} needs it`}</span></li>)}</ul></>}
                {next.length > 0 && <><h4>Learn next</h4>{next.map((n) => (
                  <div key={n.direction + n.topic} className="next"><p><b>{n.topic}</b><span className="soft">, for {n.direction}: {n.why}</span></p>
                    <div className="row">{n.coming ? coming(n.coming) : learn(n.topic, n.direction)}</div></div>))}</>}
                {restsOn.length > 0 && <p className="linked">Rests on {join(restsOn)}.</p>}
                {neededBy.length > 0 && <p className="linked">Needed by {join(neededBy)}.</p>}
              </aside>
            );
          })()}
        </div>
      )}
      <div className="stack">
        {q && !answer && g && <p className="card hint">Press Enter to ask. Uses a little of your usage.</p>}
        {answer && <div className="card answer">
          <button className="close" aria-label="Close" onClick={() => setAnswer(undefined)}><IconX size={14} /></button>
          {!answer.a && !answer.error ? <p className="soft">Looking in your Second Brain…</p>
            : answer.error ? <p className="soft">{answer.error}</p> : (<>
              <h4 className={'verdict ' + answer.a!.answer.replace(' ', '-')}>{answer.a!.answer === 'yes' ? 'Yes' : answer.a!.answer === 'partly' ? 'Partly' : 'Not yet'}</h4>
              <p>{answer.a!.why}</p>
              {answer.a!.ideas.length > 0 && <p className="soft">{answer.a!.ideas.map((id, i) => <span key={id}>{i ? ', ' : ''}{go(id)}</span>)}</p>}
              {answer.a!.answer === 'yes' && answer.a!.ideas[0] && k.ideas.some((n) => n.id === answer.a!.ideas[0]) &&
                <p className="where"><span className="soft">Where I learned it: </span>{where(k.ideas.find((n) => n.id === answer.a!.ideas[0])!)}</p>}
              {answer.a!.answer !== 'yes' && <div className="row">{answer.a!.coming ? coming(answer.a!.coming) : learn(answer.q.replace(/^do i (really )?know\s*/i, '').replace(/[?.!\s]+$/, ''))}</div>}
            </>)}
        </div>}
        {k.adding ? <p className="card quiet">{k.adding}</p>
          : k.pending > 0 && !later ? <div className="card update">
            <p>{k.pending} new {k.pending === 1 ? 'lesson' : 'lessons'} since your last update.</p>
            <p className="soft">Updating uses some of your {cli} usage.</p>
            <div className="row"><button className="primary" onClick={update}>Update</button><button className="secondary" onClick={() => setLater(true)}>Not now</button></div>
          </div>
          : k.pending > 0 ? <p className="card quiet">{lessons(k.pending)} not added · <button className="link" onClick={update}>Update</button></p>
          : ran && k.news.length > 0 ? <p className="card quiet">New {k.news.length === 1 ? 'direction' : 'directions'}: {k.news.join(', ')}.</p> : null}
        {g && <ul className="card legend">
          {k.directions.map((d) => (<li key={d.name} className="way">
            <button className={'link' + (dir === d.name ? ' on' : '')} onClick={() => setDir(dir === d.name ? undefined : d.name)}>{d.name.toUpperCase()}</button>
            <ul>{d.blobs.filter((c) => g.clusters.includes(c)).map((c) => <li key={c}><button className="link" onClick={() => openBlob(c)}>
              <span className="dot" style={{ background: blobColor(c) }} />{c}</button>
              <span className="n">{(() => { const s = weakest(blobInfo(c), d.name); return s ? `${s.known} of ${s.needed}` : ''; })()}</span></li>)}</ul></li>))}
          {g.clusters.filter((c) => !k.directions.some((d) => d.blobs.includes(c))).map((c) => <li key={c}><button className="link" onClick={() => openBlob(c)}>
            <span className="dot" style={{ background: blobColor(c) }} />{blobName(c)}</button>
            <span className="n">{k.ideas.filter((n) => clusterOf(n) === c).length}</span></li>)}
          <li className="key"><span><span className="k arrow" />follows from</span><span><span className="k junction" />reasons together</span>
            <span><span className="k shared" />taught by 2+ goals</span><span><span className="k ghost" />still needed</span>
            <span><span className="k tie solid" />linked blobs</span><span><span className="k tie" />not linked yet</span></li>
          <li><button className="link all" onClick={() => window.api.saveNote(undefined, 'Second Brain')}><IconDownload size={13} stroke={1.75} />Download all</button></li>
        </ul>}
      </div>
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
