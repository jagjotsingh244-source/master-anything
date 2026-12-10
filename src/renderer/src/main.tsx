// The app window: goal list (rename and delete on right-click or double-click),
// one conversation per goal (probe questions and the plan stay in it), the plan
// panel, the teach chat, the final challenge and the knowledge graph. Matches the
// Editorial design (docs/DESIGN.md).
import { useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { IconAffiliate, IconArrowUp, IconCheck, IconFile, IconHelpCircle, IconPaperclip, IconPencil, IconPlus, IconTrash, IconX } from '@tabler/icons-react';
import { forceCollide, forceLink, forceManyBody, forceSimulation, forceX, forceY, type SimulationNodeDatum } from 'd3-force';
import '@fontsource/instrument-serif/400.css';
import '@fontsource/instrument-serif/400-italic.css';
import '@fontsource-variable/newsreader';
import '@fontsource-variable/newsreader/opsz-italic.css';
import '@fontsource-variable/inter';
import 'katex/dist/katex.min.css';
import type { Goal, Message, Phase } from '../../main/storage/index.ts';
import type { Answer, Question } from '../../main/probe/index.ts';
import type { Concept, Plan } from '../../main/plan/index.ts';
import type { Knowledge } from '../../main/knowledge/index.ts';
import { Rich } from './rich.tsx';
import { streaming } from './text.ts';
import './styles.css';

type Shown = Omit<Question, 'answer'> & { answer?: Question['answer'] };
interface State {
  goals: { slug: string; goal: Goal }[]; current?: string; goal?: Goal; chat?: Message[];
  probe?: { total: number; answers: Answer[]; questions: Shown[] }; plan?: Plan;
  teach?: { concept: number; waiting: boolean }; // concept: plan index being taught, -1 when none
  final?: { question: number; total: number; attempt: number; reported: boolean; waiting: boolean }; // question -1: none open
  files?: { names: string[]; empty: string[]; reading: boolean };
}
declare global {
  interface Window { api: {
    state(): Promise<State>; pick(): Promise<string[]>; pathOf(f: File): string;
    create(title: string, files: string[]): Promise<State>; open(slug: string): Promise<State>;
    send(slug: string, text: string): Promise<Message>; advance(slug: string): Promise<State>;
    answer(slug: string, a: { choice: string; confidence: string; reasoning: string }): Promise<State>;
    start(slug: string): Promise<State>; skip(slug: string): Promise<State>; retake(slug: string): Promise<State>;
    rename(slug: string, name: string): Promise<State>; remove(slug: string, keep: boolean): Promise<State>; knowledge(): Promise<Knowledge>;
    forget(id: string): Promise<Knowledge>;
    onPartial(f: (slug: string, text: string) => void): () => void;
  } }
}

const phaseLabel: Record<Phase, string> = {
  probe: 'Finding where you are', plan: 'Your plan', teach: 'Learning', final: 'Final challenge',
};
const letters = ['A', 'B', 'C', 'D'] as const;
const confidences = ['Guessing', 'Unsure', 'Fairly sure', 'Certain'];
const name = (path: string) => path.split(/[\\/]/).pop()!;
const list = (xs: string[]) => xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs.at(-1)}`;
// IPC errors arrive as "Error invoking remote method 'x': Error: <message>".
const message = (e: unknown) => String((e as Error).message ?? e).replace(/^Error invoking remote method '[^']+': (Error: )?/, '');

// Has the learner answered the clarifying question (the first tutor message)?
const clarified = (chat: Message[]) => {
  const q = chat.findIndex((m) => m.role === 'tutor');
  return q >= 0 && chat.slice(q + 1).some((m) => m.role === 'learner');
};

// The app's mark: five plan dots joined into an M; three done, the current one
// ringed in the accent, the goal still open (DECISION-92cf5c46, build/icon.svg).
function Mark({ size = 22 }: { size?: number }) {
  return (
    <svg className="mark-logo" width={size} height={size} viewBox="0 0 100 100" aria-hidden="true">
      <path d="M22 74V26l28 32 28-32" fill="none" stroke="#1C1B19" strokeWidth="7" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="78" cy="47.8" r="3.5" fill="#B9B2A3" /><circle cx="78" cy="55.6" r="3.5" fill="#B9B2A3" />
      <circle cx="22" cy="74" r="8.5" fill="#1C1B19" /><circle cx="22" cy="26" r="8.5" fill="#1C1B19" /><circle cx="50" cy="58" r="8.5" fill="#1C1B19" />
      <circle cx="78" cy="26" r="11" fill="#FFFEFB" stroke="#A4502E" strokeWidth="6" />
      <circle cx="78" cy="74" r="8.5" fill="#FFFEFB" stroke="#1C1B19" strokeWidth="4.5" />
    </svg>
  );
}

function App() {
  const [s, setS] = useState<State>();
  const [draft, setDraft] = useState('');
  const [files, setFiles] = useState<string[]>([]);
  const [error, setError] = useState<string>();
  const [working, setWorking] = useState(false);
  const [shown, setShown] = useState<number>(); // answered probe question whose result is on screen with Continue
  const [planOpen, setPlanOpen] = useState(false);
  const [view, setView] = useState<'goal' | 'knowledge'>('goal');
  const [menu, setMenu] = useState<{ slug: string; x: number; y: number }>(); // the goal menu, at the pointer
  const [renaming, setRenaming] = useState<{ slug: string; text: string }>();
  const [live, setLive] = useState<{ slug: string; text: string }>(); // the reply being written (NFR-7)
  const end = useRef<HTMLDivElement>(null);
  const card = useRef<HTMLElement>(null);
  const planCard = useRef<HTMLElement>(null);
  useEffect(() => { window.api.state().then(setS); }, []);
  useEffect(() => window.api.onPartial((slug, text) => setLive({ slug, text })), []);
  useEffect(() => { setPlanOpen(false); }, [s?.current]); // the plan itself is in the chat

  // Run the model call the goal is waiting on, if any (see advance() in src/main/plan).
  const chat = s?.chat ?? [];
  const probe = s?.probe;
  const teaching = s?.goal?.phase === 'teach';
  const finale = s?.goal?.phase === 'final';
  const waiting = !!s?.current && ((s.goal?.phase === 'probe' && (
    !chat.some((m) => m.role === 'tutor') || (!probe && clarified(chat)) ||
    (!!probe && probe.answers.length === probe.total && shown === undefined))) || (teaching && !!s.teach?.waiting) || (finale && !!s.final?.waiting));
  useEffect(() => {
    if (!waiting || working || error) return;
    const slug = s!.current!;
    setWorking(true);
    window.api.advance(slug)
      .then((n) => setS((cur) => (cur?.current === slug ? n : cur)))
      .catch((e) => setError(message(e)))
      .finally(() => { setWorking(false); setLive(undefined); });
  }, [waiting, working, error, s?.current]);
  const asking = !!probe && s?.goal?.phase === 'probe' && probe.answers.length < probe.total && shown === undefined;
  const liveText = working && live?.slug === s?.current ? streaming(live!.text) : '';
  // The open probe question and a new plan show from their top; otherwise the newest message.
  const planNew = s?.goal?.phase === 'plan' && !working;
  useEffect(() => {
    if (asking || shown !== undefined) card.current?.scrollIntoView({ block: 'start' });
    else if (planNew && planCard.current) planCard.current.scrollIntoView({ block: 'start' });
    else end.current?.scrollIntoView();
  }, [chat.length, s?.current, working, asking, shown, probe?.answers.length, planNew, view]);
  // While a reply is written, follow it only if the learner has not scrolled up to read.
  useEffect(() => {
    const box = end.current?.parentElement;
    if (box && liveText && box.scrollHeight - box.scrollTop - box.clientHeight < 160) end.current!.scrollIntoView();
  }, [liveText]);
  if (!s) return null;

  const fail = (e: unknown) => setError(message(e));
  const open = async (slug?: string) => {
    setError(undefined); setShown(undefined); setDraft(''); setView('goal');
    setS(slug ? await window.api.open(slug) : { goals: s.goals });
  };
  const submit = async (text = draft.trim()) => {
    if (!text) return;
    try {
      if (!s.current) { setS(await window.api.create(text, files)); setFiles([]); setDraft(''); return; }
      setDraft('');
      const m = await window.api.send(s.current, text);
      setS(teaching || finale ? await window.api.open(s.current) : { ...s, chat: [...chat, m] }); // the reply is now due
    } catch (e) { fail(e); }
  };
  const keys = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); submit(); }
  };
  const addFiles = (paths: string[]) => setFiles((f) => [...f, ...paths.filter((p) => p && !f.includes(p))]);
  const showMenu = (e: React.MouseEvent, slug: string) => {
    e.preventDefault();
    const r = e.currentTarget.getBoundingClientRect(); // the keyboard's menu key has no pointer: open under the goal
    setMenu({ slug, x: e.clientX || r.left + 24, y: e.clientY || r.bottom });
  };
  // After a rename or delete, stay where the learner is: the same goal, or the new goal screen.
  const stay = (n: State) => setS(n.current === s.current ? n : { goals: n.goals });
  const saveName = async () => {
    const r = renaming!;
    setRenaming(undefined);
    try { stay(await window.api.rename(r.slug, r.text)); } catch (e) { fail(e); }
  };

  const plan = s.plan;
  const done = plan?.concepts.filter((k) => k.done).length ?? 0;
  const progress = plan ? done / plan.concepts.length : probe ? probe.answers.length / probe.total : 0;
  const concept = s.teach?.concept ?? -1;
  const composer = (s.goal?.phase === 'probe' && chat.some((m) => m.role === 'tutor') && !clarified(chat)) ||
    (teaching && concept >= 0 && !s.teach!.waiting) || (finale && s.final!.question >= 0 && !s.final!.waiting);
  const thinking = finale ? (!s.final!.total || s.final!.reported ? 'Writing your challenge…'
      : s.final!.question < 0 ? 'Writing your report…' : 'Reading your answer…')
    : teaching ? (chat.some((m) => m.phase === 'teach' && m.concept === concept) ? 'Thinking…' : 'Writing your story…')
    : !chat.some((m) => m.role === 'tutor') ? 'Thinking…'
    : !probe ? (s.files?.reading ? 'Reading your files…' : 'Writing your questions…') : 'Building your plan…';
  const act = (f: (slug: string) => Promise<State>) => async () => {
    setError(undefined); setPlanOpen(false);
    try { setS(await f(s.current!)); } catch (e) { fail(e); }
  };
  const startLearning = act(window.api.start);
  const newChallenge = async () => { setWorking(true); await act(window.api.retake)(); setWorking(false); };
  const lastTutor = chat.findLastIndex((m) => m.role === 'tutor');
  const head = (i: number) => plan && <p className="concept-head"><span className="kicker">CONCEPT {i + 1} OF {plan.concepts.length}</span>
    <span className="concept-name">{plan.concepts[i]?.name}</span></p>;

  // One saved message. Every tutor message sits in a box (owner, DECISION-0240f5b5).
  const say = (m: Message, i: number) => {
    if (m.role === 'learner') return <p key={i} className="learner">{m.text}</p>;
    if (m.phase === 'plan' && plan) return <PlanCard key={i} plan={plan} goal={s.goal!.title} now={teaching ? concept : -1} anchor={planCard} />;
    const turn = composer && !working && i === lastTutor;
    if (m.phase === 'final') {
      const kind = /^\*\*Question \d+ of \d+\*\*/.test(m.text) ? ' challenge' : /^## (Goal reached|Almost there|Not yet)\n/.test(m.text) ? ' report' : '';
      return <Rich key={i} text={m.text} slug={s.current!} className={'tutor rich' + kind} turn={turn} at={i} />;
    }
    if (m.phase !== 'teach') return <Rich key={i} text={m.text} slug={s.current!} className="tutor rich" turn={turn} at={i} />;
    const first = m.concept !== undefined && chat.findIndex((x) => x.phase === 'teach' && x.concept === m.concept) === i;
    return (<div key={i} className="turn">
      {first && head(m.concept!)}
      <Rich text={m.text} slug={s.current!} className={'tutor rich' + (first ? ' story' : '')} turn={turn} at={i} />
    </div>);
  };

  return (
    <div className="app">
      <aside className="sidebar">
        <div className="logo"><Mark /><span>Master <i>Anything</i></span></div>
        <button className={'item new' + (!s.current && view === 'goal' ? ' selected' : '')} onClick={() => open()}>
          <IconPlus size={16} stroke={1.75} />New goal
        </button>
        <button className={'item new' + (view === 'knowledge' ? ' selected' : '')} onClick={() => setView('knowledge')}>
          <IconAffiliate size={16} stroke={1.75} />Knowledge
        </button>
        {s.goals.length > 0 && <div className="label">GOALS</div>}
        {s.goals.map(({ slug, goal }) => renaming?.slug === slug ? (
          <input key={slug} className="item rename" autoFocus value={renaming.text} aria-label="Goal name" maxLength={120}
            onFocus={(e) => e.target.select()} onChange={(e) => setRenaming({ slug, text: e.target.value })}
            onBlur={(e) => (e.currentTarget.dataset.cancel ? setRenaming(undefined) : saveName())}
            onKeyDown={(e) => {
              if (e.key === 'Escape') e.currentTarget.dataset.cancel = 'yes';
              if (e.key === 'Enter' || e.key === 'Escape') e.currentTarget.blur();
            }} />
        ) : (
          <button key={slug} className={'item' + (view === 'goal' && slug === s.current ? ' selected' : '') + (menu?.slug === slug ? ' menu-open' : '')}
            title={goal.name ? goal.title : undefined} onClick={() => open(slug)}
            onContextMenu={(e) => showMenu(e, slug)} onDoubleClick={(e) => showMenu(e, slug)}>
            <span className="dot" style={{ background: goal.color }} /><span className="name">{goal.name || goal.title}</span>
          </button>
        ))}
      </aside>
      {menu && <GoalMenu at={menu} name={(({ goal }) => goal.name || goal.title)(s.goals.find((g) => g.slug === menu.slug)!)}
        onClose={() => setMenu(undefined)}
        onRename={() => { const g = s.goals.find((x) => x.slug === menu.slug)!; setRenaming({ slug: menu.slug, text: g.goal.name || g.goal.title }); setMenu(undefined); }}
        onDelete={async (keep) => {
          setMenu(undefined);
          try { stay(await window.api.remove(menu.slug, keep)); } catch (e) { fail(e); }
        }} />}

      {view === 'knowledge' ? <KnowledgeView goals={s.goals.map((g) => g.slug + g.goal.name).join()} onOpen={open} /> : !s.current ? (
        <main className="page hero" onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => { e.preventDefault(); addFiles([...e.dataTransfer.files].map(window.api.pathOf)); }}>
          <h1>What do you want to <i>master</i>?</h1>
          <p className="sub">A topic, a concept, a goal, or your own files.</p>
          <form className="big" onSubmit={(e) => { e.preventDefault(); submit(); }}>
            <textarea value={draft} autoFocus placeholder="Understand recursion well enough to solve tree problems"
              onChange={(e) => setDraft(e.target.value)} onKeyDown={keys} />
            {files.length > 0 && <div className="chips">{files.map((f) => (
              <span key={f} className="chip"><IconFile size={14} stroke={1.75} />{name(f)}
                <button type="button" aria-label={`Remove ${name(f)}`} onClick={() => setFiles(files.filter((x) => x !== f))}><IconX size={13} /></button>
              </span>))}</div>}
            <div className="row">
              <button type="button" className="secondary" onClick={async () => addFiles(await window.api.pick())}>
                <IconPaperclip size={16} stroke={1.75} />Add files
              </button>
              <button className="primary" disabled={!draft.trim()}>Start</button>
            </div>
          </form>
          {error ? <p className="error">{error}</p> : <p className="print">Files stay on this computer. Drop any PDF, Markdown, transcript or other text file.</p>}
        </main>
      ) : (
        <main className="page">
          <header className="top">
            <span>{s.goal!.name || s.goal!.title}<span className="slash">/</span>
              {teaching && plan && concept >= 0 ? `${concept + 1} of ${plan.concepts.length}`
                : finale && s.final!.question >= 0 ? `Final challenge, ${s.final!.question + 1} of ${s.final!.total}` : phaseLabel[s.goal!.phase]}</span>
            <span className="actions">
              {teaching && concept >= 0 && !working && <button className="quiet" onClick={act(window.api.skip)}>Skip concept</button>}
              {plan && <button className="secondary" onClick={() => setPlanOpen(true)}>Plan</button>}
            </span>
          </header>
          <div className="progress"><span style={{ width: `${progress * 100}%` }} /></div>
          <div className="chat">
            <div className="learner goal-msg">{s.goal!.title}
              {!!s.files?.names.length && <span className="chips">{s.files.names.map((f) =>
                <span key={f} className="chip"><IconFile size={13} stroke={1.75} />{f}</span>)}</span>}
            </div>
            {!!s.files?.empty.length && <p className="notice">No text found in {list(s.files.empty)}, so {s.files.empty.length > 1 ? "they aren't" : "it isn't"} used.</p>}
            {chat.map((m, i) => m.phase === 'probe' && say(m, i))}
            {probe?.questions.map((_, i) => {
              const answered = i < probe.answers.length;
              if (!answered && !(asking && i === probe.answers.length)) return null;
              return <ProbeCard key={i} probe={probe} index={i} anchor={!answered || shown === i ? card : undefined}
                compact={answered && shown !== i} onContinue={shown === i ? () => setShown(undefined) : undefined}
                onAnswer={async (a) => {
                  try { setS(await window.api.answer(s.current!, a)); setShown(i); } catch (e) { fail(e); }
                }} />;
            })}
            {chat.map((m, i) => m.phase !== 'probe' && say(m, i))}
            {s.goal!.phase === 'plan' && !working && <div className="row start"><button className="primary" onClick={startLearning}>Start learning</button></div>}
            {finale && s.final!.reported && !working && <div className="row start"><button className="primary" onClick={newChallenge}>New challenge</button></div>}
            {working && (liveText ? (<div className="turn">
              {teaching && concept >= 0 && !chat.some((m) => m.phase === 'teach' && m.concept === concept) && head(concept)}
              <Rich text={liveText} slug={s.current!} className={'tutor rich' + (teaching && !chat.some((m) => m.phase === 'teach' && m.concept === concept) ? ' story' : '')} live />
            </div>) : <p className="thinking">{thinking}</p>)}
            {error && <p className="error">{error} <button className="link" onClick={() => setError(undefined)}>Try again</button></p>}
            <div ref={end} />
          </div>
          {composer && !working && (
            <form className="composer" onSubmit={(e) => { e.preventDefault(); submit(); }}>
              <textarea value={draft} rows={1} autoFocus placeholder="Write your answer"
                onChange={(e) => setDraft(e.target.value)} onKeyDown={keys} />
              <button type="button" className="secondary" onClick={() => submit("I don't know")}>
                <IconHelpCircle size={16} stroke={1.75} />I don't know
              </button>
              <button className="send" aria-label="Send" disabled={!draft.trim()}><IconArrowUp size={18} stroke={2} /></button>
            </form>
          )}
          {plan && planOpen && <PlanPanel plan={plan} goal={s.goal!.title} now={teaching ? concept : -1} onClose={() => setPlanOpen(false)}
            onStart={s.goal!.phase === 'plan' ? startLearning : undefined} />}
        </main>
      )}
    </div>
  );
}

// One probe question (FR-5, AC-2). Open: options, how sure, why. Just answered:
// right or wrong only, then Continue. Earlier answers stay in the conversation
// as compact cards: the learner's choice, the right answer, how sure and why.
function ProbeCard({ probe, index, onAnswer, onContinue, compact, anchor }: {
  probe: NonNullable<State['probe']>; index: number; compact?: boolean; anchor?: React.Ref<HTMLElement>;
  onAnswer(a: { choice: string; confidence: string; reasoning: string }): void; onContinue?(): void;
}) {
  const q = probe.questions[index];
  const result = probe.answers[index];
  const [choice, setChoice] = useState<string | undefined>(result?.choice);
  const [confidence, setConfidence] = useState(1); // ponytail: starts at "Unsure" so an untouched slider never skips a concept
  const [reasoning, setReasoning] = useState('');
  const ready = !!choice && (choice === 'idk' || !!reasoning.trim());
  const next = () => ready && onAnswer({ choice: choice!, confidence: confidences[confidence], reasoning });
  const mark = (l: string) => !result ? (choice === l ? ' chosen' : '')
    : l === q.answer ? ' right' : l === result.choice ? ' wrong' : ' faded';
  const option = (l: (typeof letters)[number]) => (
    <button key={l} className={'option' + mark(l)} disabled={!!result} onClick={() => setChoice(l)}>
      <span className="badge">{result && l === q.answer ? <IconCheck size={13} stroke={2.5} /> : l}</span>{q.options[l]}
    </button>
  );
  const idk = (
    <button className={'option idk' + (!result && choice === 'idk' ? ' chosen' : result?.choice === 'idk' ? ' wrong' : result ? ' faded' : '')}
      disabled={!!result} onClick={() => setChoice('idk')}>
      <span className="badge"><IconHelpCircle size={15} stroke={1.75} /></span>I don't know
    </button>
  );
  const verdict = result && <span className={'verdict ' + (result.right ? 'ok' : 'no')}>{result.right ? 'Right' : 'Not quite'}</span>;

  if (compact && result) return (
    <section className="probe compact">
      <div className="probe-head"><span className="kicker">QUESTION {index + 1} OF {probe.total}</span>{verdict}</div>
      <h2 className="question">{q.question}</h2>
      {letters.filter((l) => l === result.choice || l === q.answer).map(option)}
      {result.choice === 'idk' && idk}
      <p className="said">{result.confidence}{result.reasoning && <> · “{result.reasoning}”</>}</p>
    </section>
  );
  return (
    <section className="probe" ref={anchor}>
      <div className="probe-head"><span className="kicker">FINDING WHERE YOU ARE</span><span>{index + 1} of {probe.total}</span></div>
      <div className="bar"><span style={{ width: `${((index + (result ? 1 : 0)) / probe.total) * 100}%` }} /></div>
      <h2 className="question">{q.question}</h2>
      {letters.map(option)}
      {idk}
      {result ? (<>
        <p className={'verdict ' + (result.right ? 'ok' : 'no')}>{result.right ? 'Right.' : `Not quite. The answer is ${q.answer}.`}</p>
        {onContinue && <div className="row"><button className="primary" autoFocus onClick={onContinue}>Continue</button></div>}
      </>) : (<>
        <label className="sure">How sure are you?
          <input type="range" min={0} max={3} step={1} value={confidence} onChange={(e) => setConfidence(+e.target.value)} />
          <span className="stops">{confidences.map((c, i) => <span key={c} className={i === confidence ? 'on' : ''}>{c}</span>)}</span>
        </label>
        <div className="reason">
          <textarea rows={2} value={reasoning} onChange={(e) => setReasoning(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); next(); } }}
            placeholder={choice === 'idk' ? 'Anything to add? This is optional.' : `Why did you pick ${choice ?? 'it'}? One sentence is enough.`} />
          <button className="primary" disabled={!ready} onClick={next}>Next</button>
        </div>
      </>)}
    </section>
  );
}

// The whole plan, from the Plan button (FR-8, AC-3).
function PlanPanel({ plan, goal, now, onClose, onStart }: { plan: Plan; goal: string; now: number; onClose(): void; onStart?(): void }) {
  const done = plan.concepts.filter((k) => k.done).length;
  return (<>
    <div className="scrim" onClick={onClose} />
    <aside className="plan">
      <button className="close" aria-label="Close plan" onClick={onClose}><IconX size={16} /></button>
      <h2>Your plan</h2>
      <p className="summary">{done} done · {plan.concepts.length - done} to go</p>
      <PlanGraph plan={plan} goal={goal} now={now} />
      {onStart && <button className="primary wide" onClick={onStart}>Start learning</button>}
    </aside>
  </>);
}

// What the probe showed about a concept, in plain words. prompts/plan.md leaves a concept
// out only when the answer was right, fairly sure or certain, and the reasoning showed why.
function said(k: Concept): string | undefined {
  const p = k.probe;
  if (!p) return;
  const c = p.confidence.toLowerCase();
  const sure = p.confidence === 'Fairly sure' || p.confidence === 'Certain';
  if (k.known) return p.right && sure ? `In the probe you were right and ${c}, and your reasoning showed why.` : undefined;
  if (p.choice === 'idk') return 'In the probe you chose “I don’t know”.';
  if (!p.right) return sure ? `In the probe your answer was not right, though you were ${c}.` : `In the probe your answer was not right, and you were ${c}.`;
  return sure ? `In the probe you were right and ${c}, but your reasoning did not show why yet.` : `In the probe you picked the right answer but were ${c}.`;
}

// The plan as a path to the goal (owner, 2026-12-10): the concepts to learn in order on
// the line, what the learner already knows branching off it, the goal at the end.
function PlanGraph({ plan, goal, now }: { plan: Plan; goal: string; now: number }) {
  return (
    <ol className="pgraph">
      {plan.concepts.map((k, i) => {
        const state = k.known ? 'known' : k.skipped ? 'skipped' : k.done ? 'done' : i === now ? 'now' : 'todo';
        const probe = said(k);
        return (<li key={i} className={state}>
          <span className="node">{state === 'done' && <IconCheck size={10} stroke={3} />}</span>
          <div className="body">
            <span className="cname">{k.name}</span>
            {state === 'now' && <span className="tag">now</span>}
            {k.known && <span className="tag">already known</span>}
            {k.skipped && <span className="tag">skipped</span>}
            <p className="why">{k.why}</p>
            {probe && <p className="evidence">{probe}</p>}
          </div>
        </li>);
      })}
      <li className="goal"><span className="node" /><div className="body"><span className="kicker">YOUR GOAL</span><span className="cname">{goal}</span></div></li>
    </ol>
  );
}

// The plan in the chat, where it was made: what is on the path and why, and what is not.
function PlanCard({ plan, goal, now, anchor }: { plan: Plan; goal: string; now: number; anchor: React.Ref<HTMLElement> }) {
  const known = plan.concepts.filter((k) => k.known).length;
  const learn = plan.concepts.length - known;
  return (
    <section className="tutor plan-card" ref={anchor}>
      <span className="kicker">YOUR PLAN</span>
      <h2>{learn} {learn === 1 ? 'concept' : 'concepts'} to learn{known > 0 && <span className="soft">, {known} you already know</span>}</h2>
      <p>Your path has every concept your goal needs, each after the ones it builds on, and it ends at your goal.
        {known > 0 && ' What you already know branches off it, so you skip it.'} A concept counts as known only when your probe
        answer was right, you were fairly sure or certain, and your reasoning showed why. Anything else stays on the path, even a
        right answer you were unsure of.</p>
      <PlanGraph plan={plan} goal={goal} now={now} />
    </section>
  );
}

// The goal menu (right-click or double-click a goal): rename, or delete after saying
// where the goal goes, with the choice to drop its concepts from the knowledge graph.
function GoalMenu({ at, name, onClose, onRename, onDelete }: {
  at: { slug: string; x: number; y: number }; name: string; onClose(): void; onRename(): void; onDelete(keep: boolean): void;
}) {
  const [count, setCount] = useState<number>(); // its concepts in the graph, once Delete is chosen
  const [drop, setDrop] = useState(false);
  useEffect(() => {
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    addEventListener('keydown', esc);
    return () => removeEventListener('keydown', esc);
  }, [onClose]);
  const confirm = async () => setCount((await window.api.knowledge()).concepts.filter((c) => c.goal === at.slug).length);
  return (<>
    <div className="menu-scrim" onClick={onClose} onContextMenu={(e) => { e.preventDefault(); onClose(); }} />
    <div className={'menu' + (count === undefined ? '' : ' confirm')} role="menu"
      style={{ left: Math.min(at.x, innerWidth - (count === undefined ? 180 : 320)), top: Math.min(at.y, innerHeight - (count === undefined ? 100 : 230)) }}>
      {count === undefined ? (<>
        <button role="menuitem" autoFocus onClick={onRename}><IconPencil size={15} stroke={1.75} />Rename</button>
        <button role="menuitem" className="danger" onClick={confirm}><IconTrash size={15} stroke={1.75} />Delete…</button>
      </>) : (<>
        <p className="q">Delete “{name}”?</p>
        <p className="d">Its chat, plan and files move to the {bin}.</p>
        {count > 0 && <label className="check"><input type="checkbox" checked={drop} onChange={(e) => setDrop(e.target.checked)} />
          <span>Also remove its {count} {count === 1 ? 'concept' : 'concepts'} from your knowledge graph</span></label>}
        <div className="row">
          <button className="secondary" autoFocus onClick={onClose}>Cancel</button>
          <button className="primary danger" onClick={() => onDelete(!drop)}>Move to {bin}</button>
        </div>
      </>)}
    </div>
  </>);
}

const bin = navigator.platform.startsWith('Win') ? 'Recycle Bin' : 'Trash';

type GNode = SimulationNodeDatum & { id: string; goal: string; concept?: number };
type GLink = { source: string | GNode; target: string | GNode; kind: 'path' | 'shared' | 'goal' };

// Lay the knowledge graph out once. Each goal starts as a spoke from the middle, its
// concepts in plan order and the goal at the tip; links then pull related concepts
// together and everything is pushed apart for the labels.
function layout(k: Knowledge) {
  const goals = k.goals.filter((g) => k.concepts.some((c) => c.goal === g.id));
  const spoke = (goal: string, j: number) => {
    const t = (2 * Math.PI * goals.findIndex((g) => g.id === goal)) / goals.length;
    return { x: Math.cos(t) * (90 + j * 75), y: Math.sin(t) * (90 + j * 75) };
  };
  const step = new Map<string, number>(); // concepts placed so far, per goal
  const nodes: GNode[] = [
    ...k.concepts.map((c, i) => { const j = step.get(c.goal) ?? 0; step.set(c.goal, j + 1); return { id: 'c:' + i, goal: c.goal, concept: i, ...spoke(c.goal, j) }; }),
    ...goals.map((g) => ({ id: 'g:' + g.id, goal: g.id, ...spoke(g.id, step.get(g.id)!) }))];
  const links: GLink[] = [...k.links.map((l) => ({ source: 'c:' + l.a, target: 'c:' + l.b, kind: l.kind })),
    ...goals.map((g) => ({ source: 'c:' + k.concepts.findLastIndex((c) => c.goal === g.id), target: 'g:' + g.id, kind: 'goal' as const }))];
  forceSimulation(nodes)
    .force('link', forceLink<GNode, GLink>(links).id((d) => d.id)
      .distance((l) => (l.kind === 'shared' ? 150 : 95)).strength((l) => (l.kind === 'shared' ? 0.12 : 0.6)))
    .force('charge', forceManyBody().strength(-480))
    .force('x', forceX(0).strength(0.05)).force('y', forceY(0).strength(0.08))
    .force('collide', forceCollide(54))
    .stop().tick(500);
  return { goals, nodes, links: links as { source: GNode; target: GNode; kind: GLink['kind'] }[] };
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

// Every concept learned, or already known, across goals (owner, 2026-12-10). Ideas from
// learnharness's knowledge graph; no code from it (AGPL).
function KnowledgeView({ goals, onOpen }: { goals: string; onOpen(slug: string): void }) {
  const [k, setK] = useState<Knowledge>();
  const [pick, setPick] = useState<string>();
  const [sure, setSure] = useState(false); // removing a deleted goal's concepts asks once more
  useEffect(() => { window.api.knowledge().then(setK); setPick(undefined); }, [goals]);
  useEffect(() => setSure(false), [pick]);
  const g = useMemo(() => k && layout(k), [k]);
  if (!k || !g) return <main className="page" />;
  const source = (id: string) => k.goals.find((x) => x.id === id)!;
  const xs = g.nodes.map((n) => n.x!), ys = g.nodes.map((n) => n.y!);
  const box = [Math.min(...xs) - 110, Math.min(...ys) - 50, Math.max(...xs) - Math.min(...xs) + 220, Math.max(...ys) - Math.min(...ys) + 110];
  const near = new Set(pick ? [pick, ...g.links.flatMap((l) => (l.source.id === pick ? [l.target.id] : l.target.id === pick ? [l.source.id] : []))] : []);
  const chosen = g.nodes.find((n) => n.id === pick);
  const count = (id: string) => k.concepts.filter((c) => c.goal === id).length;
  return (
    <main className="page knowledge">
      <header className="top"><span>Knowledge graph</span>
        <span>{k.concepts.length} {k.concepts.length === 1 ? 'concept' : 'concepts'} from {g.goals.length} {g.goals.length === 1 ? 'goal' : 'goals'}</span></header>
      {!k.concepts.length ? (
        <div className="empty"><h1>Nothing here <i>yet</i></h1>
          <p>Every concept you learn, or show you already know, appears here with the goal it came from and the concepts it connects to.</p></div>
      ) : (
        <div className="graph">
          <svg viewBox={box.join(' ')} onClick={() => setPick(undefined)} aria-label="Your knowledge graph">
            {g.links.map((l, i) => (
              <line key={i} className={'link ' + l.kind + (pick && !(near.has(l.source.id) && near.has(l.target.id)) ? ' faint' : '')}
                x1={l.source.x} y1={l.source.y} x2={l.target.x} y2={l.target.y}
                style={l.kind === 'shared' ? undefined : { stroke: source(l.source.goal).color }} />
            ))}
            {g.nodes.map((n) => {
              const from = source(n.goal);
              const c = n.concept === undefined ? undefined : k.concepts[n.concept];
              return (
                <g key={n.id} className={'gnode' + (c ? ' concept' : ' hub') + (pick && !near.has(n.id) ? ' faint' : '') + (pick === n.id ? ' picked' : '')}
                  transform={`translate(${n.x},${n.y})`} onClick={(e) => { e.stopPropagation(); setPick(n.id); }}
                  tabIndex={0} role="button" onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setPick(n.id); } }}>
                  <title>{c ? c.name : from.name}</title>
                  {c ? <circle r={7.5} style={c.known ? { stroke: from.color } : { fill: from.color, stroke: from.color }} className={c.known ? 'known' : ''} />
                    : <circle r={13} className={from.deleted ? 'deleted' : ''} style={{ stroke: from.color }} />}
                  <text y={c ? 22 : 32} className={c ? 'clabel' : 'glabel'}>
                    {lines(c ? c.name : from.name, c ? 20 : 24).map((t, i) => <tspan key={i} x={0} dy={i ? '1.15em' : 0}>{t}</tspan>)}
                  </text>
                </g>
              );
            })}
          </svg>
          <ul className="legend">
            {g.goals.map((x) => (<li key={x.id}><span className="dot" style={{ background: x.color }} />{x.name}
              <span className="n">{count(x.id)}{x.deleted ? ' · deleted goal' : ''}</span></li>))}
            <li className="key"><span><span className="k learned" />learned</span><span><span className="k known" />already known</span>
              <span><span className="k shared" />shared words</span></li>
          </ul>
          {chosen && (() => {
            const from = source(chosen.goal);
            const c = chosen.concept === undefined ? undefined : k.concepts[chosen.concept];
            const linked = [...near].filter((id) => id !== chosen.id && id.startsWith('c:')).map((id) => k.concepts[+id.slice(2)].name);
            return (
              <aside className="detail">
                <span className="from"><span className="dot" style={{ background: from.color }} />{c ? from.name : 'Goal'}{from.deleted ? ' · deleted goal' : ''}</span>
                <h3>{c ? c.name : from.name}</h3>
                {c ? <><p className="how">{c.known ? 'Already known: you showed it in the probe.' : 'Learned in this goal.'}</p>
                  <p className="why">{c.why}</p></> : <p className="how">{count(from.id)} {count(from.id) === 1 ? 'concept' : 'concepts'} in the graph.</p>}
                {c && linked.length > 0 && <p className="linked">Connects to {list(linked)}.</p>}
                {!from.deleted ? <button className="secondary" onClick={() => onOpen(from.id)}>Open goal</button>
                  : !sure ? <button className="secondary" onClick={() => setSure(true)}>Remove from graph…</button>
                  : <div className="row"><p className="ask">Remove this goal's {count(from.id)} concepts from your graph?</p>
                    <button className="secondary" autoFocus onClick={() => setSure(false)}>Cancel</button>
                    <button className="primary danger" onClick={async () => { setK(await window.api.forget(from.id)); setPick(undefined); }}>Remove</button>
                  </div>}
              </aside>
            );
          })()}
        </div>
      )}
    </main>
  );
}

createRoot(document.getElementById('root')!).render(<App />);
