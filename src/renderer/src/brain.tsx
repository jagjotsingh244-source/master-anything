// Second Brain (v0.8, docs/SECOND-BRAIN.md): every goal is a particle galaxy drifting about the window
// with its name beneath. Click one and it settles in the middle while its subjects come out of it as
// planets, spheres of points sized by how many concepts you know in them, the subject most of its lessons
// are in nearest. Click a planet and only it stays: it glides left and grows, its next concepts glow round
// it as moons, and its card opens on the right. The sky is drawn by cosmos.ts. The main process judges
// nothing new here: it sends what the AI judged and what the app counted.
import { useEffect, useRef, useState } from 'react';
import { makeCosmos } from './cosmos.ts';
import { IconCheck, IconCopy, IconDownload, IconFileText, IconList, IconPlanet, IconSearch, IconX } from '@tabler/icons-react';
import type { Idea, Knowledge, Next, Result } from '../../main/knowledge/index.ts';

type Hand = { idea(id: string): void; goal(slug: string): void; planet(goal: string, subject: string): void; empty(): void; right(): number };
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
  const [mode, setMode] = useState<'sky' | 'list'>('sky'); // List: the same goals, subjects and concepts as rows
  const sky = useRef<HTMLDivElement>(null);
  const map = useRef<ReturnType<typeof makeCosmos>>(undefined);
  const [leaving, setLeaving] = useState<Card>(); // the card just closed, kept a moment to slide out
  const was = useRef<Card>(undefined);
  const hand = useRef<Hand>(undefined);
  // Back one step: from a concept to its planet, from a planet to its goal's orbits, then to every goal.
  const back = () => {
    if (open && card && card.kind !== 'planet' && focus) setCard({ kind: 'planet', goal: focus, subject: open });
    else if (open) { setOpen(undefined); setCard(undefined); }
    else if (card) setCard(undefined);
    else setFocus(undefined);
  };
  hand.current = {
    idea: (id) => setCard({ kind: 'idea', id }),
    goal: (slug) => { setOpen(undefined); setFocus(slug); setCard(undefined); },
    planet: (goal, subject) => { setFocus(goal); setOpen(subject); setCard({ kind: 'planet', goal, subject }); },
    empty: back,
    right: () => (card ? 400 : 0),
  };
  useEffect(() => {
    const load = () => window.api.knowledge().then(setK);
    load();
    setCard(undefined); setFocus(undefined); setOpen(undefined);
    return window.api.onGraph(load); // each lesson appears as Update adds it
  }, [goals]);
  const has = !!k?.ideas.length;
  useEffect(() => {
    if (!has || !sky.current) return;
    map.current = makeCosmos(sky.current, { goal: (g) => hand.current!.goal(g), planet: (s) => hand.current!.planet(focusRef.current!, s),
      empty: () => hand.current!.empty(), right: () => hand.current!.right() });
    return () => { map.current?.stop(); map.current = undefined; };
  }, [has]);
  const focusRef = useRef(focus);
  focusRef.current = focus;
  useEffect(() => {
    if (!k || !map.current) return;
    const goals = [...new Set(k.ideas.map((n) => home(k, n)))].map((id) => {
      const src = k.sources.find((x) => x.id === id), n = k.ideas.filter((x) => home(k, x) === id && !removedFor(k, id, x.name)).length;
      const next = k.next.filter((x) => x.goal === id).length;
      return { id, name: (src?.name ?? 'A deleted goal') + (src?.deleted ? ' · deleted' : ''), n, color: src?.color ?? '#8A857A',
        sub: `${n} learned${k.ready && !src?.deleted ? ` · ${next} next` : ''}` };
    });
    const worlds = focus ? planetsOf(k, focus).map((p) => ({ id: p.subject, name: p.subject, n: p.known, color: p.color,
      sub: `${p.known} known${p.next.length ? ` · ${p.next.length} next` : ''}`,
      moons: p.next.map((x) => ({ name: x.name, shared: helps(k, x.name).length > 1 })) })) : [];
    map.current.set(goals, worlds, focus, open);
  }, [k, focus, open, has]);
  useEffect(() => { // a closed card slides out before it goes
    if (!card && was.current) { setLeaving(was.current); const t = setTimeout(() => setLeaving(undefined), 320); was.current = card; return () => clearTimeout(t); }
    if (card) setLeaving(undefined);
    was.current = card;
  }, [card]);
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

  const detail = (card?: Card) => {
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
      // The goal in focus, small and to the side: its planets are on the sky, so this keeps only the counts,
      // the way back to its chat, Learn next, and any concept not sorted into a subject yet.
      const ps = planetsOf(k, card.goal), mine = k.ideas.filter((n) => home(k, n) === card.goal && !removedFor(k, card.goal, n.name));
      const loose_ = mine.filter((n) => !n.blob), next = k.next.filter((n) => n.goal === card.goal), coming = k.coming.filter((c) => c.goal === card.goal).length;
      // Lead with the one thing to do next (owner, 2026-12-13); the counts follow as one quiet line.
      const first = next[0], others = new Set(next.slice(1).map((n) => loose(n.name)).filter((x) => !first || x !== loose(first.name))).size;
      const counts = `${mine.length} learned · ${ps.length} ${ps.length === 1 ? 'subject' : 'subjects'}${others ? ` · ${others} more next` : ''}${coming > 0 ? ` · ${coming} coming up` : ''}`;
      return (<>
        <h3>{goalName}</h3>
        {first ? <div className="up">
          <span className="soft">Next up</span>
          <button className="link plain up-name" onClick={() => hand.current!.planet(card.goal, first.subject)}>{first.name}</button>
          {first.why && <p className="soft">{first.why.charAt(0).toUpperCase() + first.why.slice(1)}</p>}
        </div> : <p className="soft">{counts}</p>}
        {loose_.length > 0 && <div className="subject"><span className="soft">Not sorted yet</span>
          <div className="chips">{loose_.map((n) => <button key={n.id} onClick={() => setCard({ kind: 'idea', id: n.id })}>{n.name}</button>)}</div></div>}
        <div className="row">
          {first && <button className="primary" onClick={() => learnNext(card.goal, [first.name])}>Learn it</button>}
          {!source(card.goal).deleted && <button className="secondary" onClick={() => onOpen(card.goal)}>Go to chat</button>}</div>
        {first && <p className="soft counts">{counts}</p>}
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

  // List: what the sky shows, as rows you can scan, search and reach with Tab. All goals are columns of
  // subjects; a goal in focus has a column per subject, next concepts first, then what you know.
  const listView = () => {
    if (!focus) {
      const ids = [...new Set(k.ideas.map((n) => home(k, n)))];
      return ids.map((id) => {
        const ps = planetsOf(k, id), n = k.ideas.filter((x) => home(k, x) === id && !removedFor(k, id, x.name)).length;
        return (<section key={id} className="col">
          <h3><button className="link plain" onClick={() => hand.current!.goal(id)}><span className="dot" style={{ background: source(id).color }} />{source(id).name}</button>
            <small>{n} learned</small></h3>
          {ps.map((p) => <button key={p.subject} className="r" onClick={() => hand.current!.planet(id, p.subject)}>
            <span className="name">{p.subject}</span><span className="soft">{p.known} known{p.next.length ? <> · <em>{p.next.length} next</em></> : ''}</span></button>)}
        </section>);
      });
    }
    const cols = planetsOf(k, focus).map((p) => ({ subject: p.subject, next: p.next.map((x) => x.name),
      coming: k.coming.filter((c) => c.goal === focus && c.subject && alike(c.subject, p.subject)).map((c) => c.name),
      known: k.ideas.filter((n) => n.blob && alike(n.blob, p.subject) && !(n.from.includes(focus) && removedFor(k, focus, n.name))) }));
    const loose_ = k.ideas.filter((n) => home(k, n) === focus && !n.blob && !removedFor(k, focus, n.name));
    if (loose_.length) cols.push({ subject: 'Not sorted yet', next: [], coming: [], known: loose_ });
    return cols.map((c) => {
      const all = c.known.length + c.next.length + c.coming.length;
      return (<section key={c.subject} className="col">
        <h3><span>{c.subject}</span><small>{c.known.length} known{c.next.length + c.coming.length ? ` · ${c.next.length + c.coming.length} to go` : ''}</small></h3>
        {all > 0 && <div className="fill"><i style={{ width: `${(c.known.length / all) * 100}%` }} /></div>}
        {c.next.map((n) => <button key={'n' + n} className="r next" onClick={() => setCard({ kind: 'planet', goal: focus, subject: c.subject })}>
          <i /><span className="name">{n}</span><em>next</em></button>)}
        {c.coming.map((n) => <button key={'c' + n} className="r next" onClick={() => onOpen(focus)}><i /><span className="name">{n}</span><em>coming up</em></button>)}
        {(c.next.length > 0 || c.coming.length > 0) && c.known.length > 0 && <p className="sep">Learned</p>}
        {c.known.map((n) => <button key={n.id} className="r" onClick={() => setCard({ kind: 'idea', id: n.id })}>
          <IconCheck size={15} stroke={2} /><span className="name">{n.name}</span></button>)}
      </section>);
    });
  };

  return (
    <main className={'page brain' + (mode === 'list' && has ? ' listing' : '') + (card ? ' carded' : '')}>
      {!has ? (
        <div className="empty"><h1>Nothing here <i>yet</i></h1>
          <p>Each goal you learn becomes a galaxy of what you learned. Open one and its subjects orbit as planets, with a few concepts one step past your goal.</p></div>
      ) : <div ref={sky} className="cosmos" role="group" aria-label="Your Second Brain" aria-hidden={mode === 'list'} />}
      {has && mode === 'list' && <div className="list">{listView()}</div>}
      <div className="side">
        {has && <div className="toprow"><div className="float search"><IconSearch size={15} stroke={1.75} />
          <input value={query} placeholder="Find a concept…" aria-label="Find a concept" spellCheck={false}
            onChange={(e) => setQuery(e.target.value)} onKeyDown={(e) => { if (e.key === 'Escape') setQuery(''); }} /></div>
          <div className="float seg" role="radiogroup" aria-label="Show as">
            <button role="radio" aria-checked={mode === 'sky'} className={mode === 'sky' ? 'on' : ''} onClick={() => setMode('sky')}><IconPlanet size={15} stroke={1.75} />Sky</button>
            <button role="radio" aria-checked={mode === 'list'} className={mode === 'list' ? 'on' : ''} onClick={() => setMode('list')}><IconList size={15} stroke={1.75} />List</button>
          </div></div>}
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
        {focus && mode === 'sky' && <div className={'float note goal' + (open ? ' away' : '')} key={focus}>{detail({ kind: 'goal', goal: focus })}</div>}
        {has && !focus && mode === 'sky' && shared.length > 0 && <div className="float note shared">
          <h4>Learn once, helps more than one goal</h4>
          {shared.map((n) => <button key={n.name} className="planet-link" onClick={() => hand.current!.planet(n.goal, n.subject)}>
            <span className="hollow" />{n.name}<span className="soft">helps {helps(k, n.name).length} goals</span></button>)}
        </div>}
      </div>
      {has && mode === 'sky' && <p className="hint">{open ? 'The glowing points are next: one step past this goal · Escape to go back'
        : focus ? 'Planets are this goal’s subjects, sized by what you know · click one to open it'
        : 'Each galaxy is a goal · click one to see its subjects'}</p>}
      {(card ?? leaving) && <aside className={'float card' + (card ? '' : ' leaving')}>
        <button className="close" aria-label="Close" onClick={back}><IconX size={15} /></button>
        <div className="card-body" key={card ? card.kind + ('id' in card ? card.id : '') : 'gone'}>{detail(card ?? leaving)}</div></aside>}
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
