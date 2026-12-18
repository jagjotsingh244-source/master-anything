// The app window: goal list (rename and delete on right-click or double-click),
// one conversation per goal (probe questions and the plan stay in it), the plan
// panel, the teach chat, TeachBack and Atlas (brain.tsx). Matches the
// Editorial design (docs/DESIGN.md).
import { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { IconArrowUp, IconCheck, IconFile, IconHelpCircle, IconMessageQuestion, IconPaperclip, IconPencil, IconPlayerSkipForward, IconPlus, IconSettings, IconTrash, IconWorld, IconX } from '@tabler/icons-react';
import '@fontsource/instrument-serif/400.css';
import '@fontsource/instrument-serif/400-italic.css';
import '@fontsource-variable/newsreader';
import '@fontsource-variable/newsreader/opsz-italic.css';
import '@fontsource-variable/inter';
import 'katex/dist/katex.min.css';
import { Field } from './field.tsx';
import type { Goal, Message, Phase } from '../../main/storage/index.ts';
import type { Answer, Question } from '../../main/probe/index.ts';
import type { Concept, Plan } from '../../main/plan/index.ts';
import type { Knowledge, Result } from '../../main/knowledge/index.ts';
import type { Turn } from '../../main/aside/index.ts';
import { Atlas } from './brain.tsx';
import { Rich } from './rich.tsx';
import { streaming } from './text.ts';
import './styles.css';
import logoUrl from './logo.svg';

type Shown = Omit<Question, 'answer'> & { answer?: Question['answer'] };
interface State {
  goals: { slug: string; goal: Goal; done: number; total: number; reached: boolean }[]; ideas: number; current?: string; cli: string; model?: string; effort?: string; light?: string; goal?: Goal; chat?: Message[];
  probe?: { total: number; answers: Answer[]; questions: Shown[] }; plan?: Plan;
  // concept: plan index being taught, -1 when none; parts: its parts and the one taught now (prompts/outline.md);
  // outlines: each concept's part names, null before it is outlined
  teach?: { concept: number; waiting: boolean; parts?: { names: string[]; now: number }; outlines: (string[] | null)[] };
  // TeachBack (src/main/teachback): round -1 when every round is done; hinting: the beginner's last message is a hint
  teachback?: { attempt: number; rounds: number; round: number; started: boolean; reported: boolean; beginner?: { name: string; who: string }; hinting: boolean; waiting: boolean };
  files?: { names: string[]; empty: string[]; reading: boolean; looking: number; notLooked?: string };
}
declare global {
  interface Window { api: {
    state(): Promise<State>; pick(): Promise<string[]>; pathOf(f: File): string;
    create(title: string, files: string[]): Promise<State>; open(slug: string): Promise<State>;
    send(slug: string, text: string, sure?: string): Promise<Message>; advance(slug: string): Promise<State>;
    answer(slug: string, a: { choice: string; confidence: string; reasoning: string }): Promise<State>;
    start(slug: string): Promise<State>; changePlan(slug: string, text: string): Promise<State>; skip(slug: string): Promise<State>; again(slug: string): Promise<State>; begin(slug: string): Promise<State>;
    rename(slug: string, name: string): Promise<State>; remove(slug: string): Promise<State>; knowledge(): Promise<Knowledge>;
    forget(id: string): Promise<Knowledge>; update(): Promise<Knowledge>; removeConcept(goal: string, name: string, back?: boolean): Promise<Knowledge>; know(goal: string, name: string): Promise<Knowledge>;
    test(goal: string, answers: { name: string; question: string; answer: string }[]): Promise<{ results: Result[]; k: Knowledge }>;
    note(id: string): Promise<string>; saveNote(id?: string, name?: string): Promise<boolean>; onGraph(f: () => void): () => void;
    onPartial(f: (slug: string, text: string) => void): () => void; onStep(f: (slug: string, step: string) => void): () => void;
    newVersion(): Promise<{ version: string; headline: string } | undefined>; onNewVersion(f: (v: { version: string; headline: string }) => void): () => void;
    appVersion(): Promise<string>; installUpdate(): Promise<void>; onUpdateProgress(f: (share: number) => void): () => void;
    sideChat(slug: string, at: number): Promise<Turn[]>; sideAsk(slug: string, at: number, question: string): Promise<Turn[]>;
    onSidePartial(f: (slug: string, at: number, text: string) => void): () => void;
    models(cli: string): Promise<string[]>; saveSettings(s: { cli: string; model: string; effort: string; light: string }): Promise<State>;
  } }
}

const phaseLabel: Record<Phase, string> = {
  probe: 'Finding where you are', plan: 'Your plan', teach: 'Learning', teachback: 'TeachBack', final: 'TeachBack',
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

// The app's mark: a moon in a drop of liquid glass, on a black tile (DECISION-moon-logo,
// build/icon.svg; made by docs/brand/moon.mjs).
// A goal in the sidebar: its colour at the centre, the plan learned so far as an orbit around it.
function Orb({ color, part, now, reached }: { color: string; part: number; now?: boolean; reached?: boolean }) {
  const r = 7.5, c = 2 * Math.PI * r;
  return (<svg className={'orb' + (now ? ' now' : '') + (reached ? ' reached' : '')} width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
    <circle className="track" cx="9" cy="9" r={r} />
    {part > 0 && <circle className="arc" cx="9" cy="9" r={r} strokeDasharray={`${c * Math.min(1, part)} ${c}`} transform="rotate(-90 9 9)" />}
    <circle cx="9" cy="9" r="3" fill={color} />
  </svg>);
}
// Where a goal is, in a few characters: the concept being taught, or the phase.
const where = (g: State['goals'][number]) => g.goal.phase === 'teach' && g.total ? `${Math.min(g.done + 1, g.total)}/${g.total}`
  : g.goal.phase === 'teachback' ? 'TeachBack' : g.goal.phase === 'plan' ? 'Plan' : '';

function Mark({ size = 26 }: { size?: number }) {
  return <img className="mark-logo" src={logoUrl} width={size} height={size} alt="" aria-hidden="true" />;
}

function App() {
  const [s, setS] = useState<State>();
  const [draft, setDraft] = useState('');
  const [files, setFiles] = useState<string[]>([]);
  const [error, setError] = useState<string>();
  const [working, setWorking] = useState(false);
  const [shown, setShown] = useState<number>(); // answered probe question whose result is on screen with Continue
  const [planOpen, setPlanOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [view, setView] = useState<'goal' | 'knowledge'>('goal');
  const [menu, setMenu] = useState<{ slug: string; x: number; y: number }>(); // the goal menu, at the pointer
  const [renaming, setRenaming] = useState<{ slug: string; text: string }>();
  const [live, setLive] = useState<{ slug: string; text: string }>(); // the reply being written (NFR-7)
  // Skip concept waits a few seconds with Undo before it ticks the concept (owner, 2026-12-13).
  const [skipping, setSkipping] = useState<{ slug: string; name: string }>();
  const [sure, setSure] = useState(-1); // How sure? on a lesson answer: -1 until the learner picks one
  const end = useRef<HTMLDivElement>(null);
  const card = useRef<HTMLElement>(null);
  const planCard = useRef<HTMLElement>(null);
  useEffect(() => { window.api.state().then(setS); }, []);
  useEffect(() => window.api.onPartial((slug, text) => setLive({ slug, text })), []);
  const [step, setStep] = useState<{ slug: string; step: string }>(); // what the model is doing while the learner waits
  useEffect(() => window.api.onStep((slug, step) => setStep({ slug, step })), []);
  useEffect(() => { setPlanOpen(false); }, [s?.current]); // the plan itself is in the chat
  useEffect(() => {
    if (!skipping) return;
    const { slug } = skipping;
    const t = setTimeout(() => {
      setSkipping(undefined);
      window.api.skip(slug).then((n) => setS((cur) => (cur?.current === slug ? n : cur))).catch((e) => setError(message(e)));
    }, SKIP_MS);
    return () => clearTimeout(t);
  }, [skipping]);

  // Run the model call the goal is waiting on, if any (see advance() in src/main/plan).
  const chat = s?.chat ?? [];
  const probe = s?.probe;
  const teaching = s?.goal?.phase === 'teach';
  const back = s?.goal?.phase === 'teachback';
  const waiting = !!s?.current && ((s.goal?.phase === 'probe' && (
    !chat.some((m) => m.role === 'tutor') || (!probe && clarified(chat)) ||
    (!!probe && probe.answers.length === probe.total && shown === undefined))) || (teaching && !!s.teach?.waiting) || (back && !!s.teachback?.waiting));
  useEffect(() => {
    if (!waiting || working || error) return;
    const slug = s!.current!;
    setWorking(true);
    window.api.advance(slug)
      .then((n) => setS((cur) => (cur?.current === slug ? n : cur)))
      .catch((e) => setError(message(e)))
      .finally(() => { setWorking(false); setLive(undefined); setStep(undefined); });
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
  // Where I learned it (Atlas) opens a chat at the start of that lesson.
  const [jump, setJump] = useState<number>();
  const [side, setSide] = useState<{ slug: string; at: number }>(); // the side window, about one message (prompts/aside.md)
  useEffect(() => {
    if (jump === undefined || view !== 'goal') return;
    document.getElementById(`concept-${jump}`)?.scrollIntoView({ block: 'start' });
    setJump(undefined);
  }, [jump, chat.length, s?.current, view]);
  // While a reply is written, follow it only if the learner has not scrolled up to read.
  useEffect(() => {
    const box = end.current?.parentElement;
    if (box && liveText && box.scrollHeight - box.scrollTop - box.clientHeight < 160) end.current!.scrollIntoView();
  }, [liveText]);
  // ⌘N (Ctrl N elsewhere) opens the new goal screen, as the sidebar button says.
  const newGoal = useRef<() => void>(undefined);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if ((mac ? e.metaKey : e.ctrlKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'n') { e.preventDefault(); newGoal.current?.(); }
    };
    addEventListener('keydown', key);
    return () => removeEventListener('keydown', key);
  }, []);
  if (!s) return null;

  const fail = (e: unknown) => setError(message(e));
  const open = async (slug?: string) => {
    setError(undefined); setShown(undefined); setDraft(''); setView('goal');
    setS(slug ? await window.api.open(slug) : { goals: s.goals, ideas: s.ideas, cli: s.cli, model: s.model, effort: s.effort });
  };
  newGoal.current = () => { setSettingsOpen(false); open(); };
  const submit = async (text = draft.trim()) => {
    if (!text) return;
    try {
      if (!s.current) { setS(await window.api.create(text, files)); setFiles([]); setDraft(''); return; }
      setDraft('');
      if (s.goal?.phase === 'plan') { // a change to the plan: one Change call (src/main/plan)
        const slug = s.current;
        setS({ ...s, chat: [...chat, { role: 'learner', text, phase: 'plan', at: new Date().toISOString() }] });
        setWorking(true);
        try { const n = await window.api.changePlan(slug, text); setS((cur) => (cur?.current === slug ? n : cur)); }
        finally { setWorking(false); setLive(undefined); setStep(undefined); }
        return;
      }
      const said = (teaching || back) && text !== "I don't know" && text !== 'Skip it' && sure >= 0 ? confidences[sure] : undefined;
      const m = await window.api.send(s.current, text, said);
      setSure(-1);
      setS(teaching || back ? await window.api.open(s.current) : { ...s, chat: [...chat, m] }); // the reply is now due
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
  const stay = (n: State) => setS(n.current === s.current ? n : { goals: n.goals, ideas: n.ideas, cli: n.cli, model: n.model, effort: n.effort });
  const saveName = async () => {
    const r = renaming!;
    setRenaming(undefined);
    try { stay(await window.api.rename(r.slug, r.text)); } catch (e) { fail(e); }
  };

  const plan = s.plan;
  const done = plan?.concepts.filter((k) => k.done).length ?? 0;
  const progress = plan ? done / plan.concepts.length : probe ? probe.answers.length / probe.total : 0;
  const concept = s.teach?.concept ?? -1;
  const skipHere = skipping?.slug === s.current;
  const tb = s.teachback;
  const reviewing = s.goal?.phase === 'plan'; // plan review: type a change, or start learning (prompts/plan.md "Review")
  const composer = !skipHere && (reviewing || (s.goal?.phase === 'probe' && chat.some((m) => m.role === 'tutor') && !clarified(chat)) ||
    (teaching && concept >= 0 && !s.teach!.waiting) || (back && tb!.started && tb!.round >= 0 && !tb!.waiting));
  const thinking = back ? (!tb!.attempt || tb!.reported ? 'Planning your TeachBack…'
      : tb!.round < 0 ? 'Writing your report…' : `${tb!.beginner?.name ?? 'Your beginner'} is thinking…`)
    : teaching ? (() => { // one story per concept, then a lesson per part (src/main/teach): a lesson is due after a tutor message
      const mine = chat.filter((m) => m.phase === 'teach' && m.concept === concept);
      return !mine.length ? (s.teach!.parts ? 'Writing your story…' : 'Reading your pages…')
        : mine.at(-1)!.role === 'tutor' ? 'Writing your lesson…' : 'Thinking…';
    })()
    : reviewing ? 'Changing your plan…'
    : !chat.some((m) => m.role === 'tutor') ? 'Thinking…'
    : !probe ? (s.files?.reading ? 'Reading your files…' : 'Writing your questions…') : 'Building your plan…';
  const act = (f: (slug: string) => Promise<State>) => async () => {
    setError(undefined); setPlanOpen(false);
    try { setS(await f(s.current!)); } catch (e) { fail(e); }
  };
  const startLearning = act(window.api.start);
  const newTeachBack = async () => { setWorking(true); await act(window.api.again)(); setWorking(false); };
  const beginRound = act(window.api.begin);
  const lastTutor = chat.findLastIndex((m) => m.role === 'tutor');
  // The reply being written starts the concept (its story) or, when the last message is the tutor's, a part's lesson.
  const mineNow = teaching && concept >= 0 ? chat.filter((m) => m.phase === 'teach' && m.concept === concept) : [];
  const fresh = teaching && concept >= 0 && !mineNow.length;
  const lessonNext = teaching && concept >= 0 && mineNow.at(-1)?.role === 'tutor';
  // A concept's heading over its story (part -1: the story covers the whole concept), and, when its lesson is in
  // parts, over each part's lesson: "Concept 5 of 15 · part 2 of 3", with the parts as chips (done, now, to come).
  const head = (i: number, part = -1) => {
    const parts = s.teach?.outlines[i] ?? (i === concept ? s.teach?.parts?.names : undefined);
    const many = !!parts && parts.length > 1;
    if (part >= 0 && !many) return null;
    return plan && <div className="concept-head" id={part < 0 ? `concept-${i}` : undefined}>
      <span className="kicker">Concept {i + 1} of {plan.concepts.length}{many && part >= 0 && ` · part ${part + 1} of ${parts!.length}`}</span>
      <span className="concept-name">{plan.concepts[i]?.name}</span>
      {many && <span className="parts" aria-label={`Part ${part + 1} of ${parts!.length}: ${parts![part]}`}>{parts!.map((p, j) =>
        <span key={j} className={'p' + (j < part ? ' done' : j === part ? ' now' : '')}>{j < part && <IconCheck size={11} stroke={2.5} />}{p}</span>)}</span>}
    </div>;
  };
  const lastPlan = chat.findLastIndex((m) => m.phase === 'plan' && m.role === 'tutor');

  // "Ask about this" under Orbit's messages in the plan and the lessons, never in the quiz or TeachBack.
  const ask = (i: number) => <div className="ask-row"><button className={'ask-side' + (side && side.slug === s.current && side.at === i ? ' on' : '')}
    onClick={() => setSide({ slug: s.current!, at: i })}><IconMessageQuestion size={14} stroke={1.8} />Ask about this</button></div>;
  // One saved message. Every tutor message sits in a box (owner, DECISION-0240f5b5).
  const say = (m: Message, i: number) => {
    if (m.role === 'learner') return <p key={i} className="learner">{m.text}{m.sure && <small className="said-sure">{m.sure}</small>}</p>;
    // The plan shows once, at its latest message, as it stands; earlier plan messages are text.
    if (m.phase === 'plan' && plan && i === lastPlan) return <PlanCard key={i} plan={plan} goal={s.goal!.title} now={teaching ? concept : -1} anchor={planCard}
      review={reviewing && !working} />;
    if (m.phase === 'plan' && i < lastPlan && /^Your plan is ready/.test(m.text)) return null;
    const turn = composer && !working && i === lastTutor;
    if (m.phase === 'teachback') { // a round opens with its header; a hint carries its number; the report has no round
      const first = m.role === 'tutor' && m.concept !== undefined &&
        chat.findIndex((x) => x.phase === 'teachback' && x.attempt === m.attempt && x.concept === m.concept) === i;
      const same = m.attempt === tb?.attempt;
      return (<div key={i} className="turn">
        {first && <RoundHead round={m.concept!} rounds={same ? tb!.rounds : m.concept! + 1} beginner={same && m.concept === 0 ? tb!.beginner : undefined} />}
        <Rich text={m.text} slug={s.current!} className={'tutor rich' + (m.concept === undefined && /^## (Goal reached|Almost there|Not yet)\n/.test(m.text) ? ' report' : '')}
          turn={turn} at={i} badge={m.hint ? `Hint ${m.hint}` : undefined} />
      </div>);
    }
    if (m.phase === 'final') { // the old final challenge, kept as it was
      const kind = /^\*\*Question \d+ of \d+\*\*/.test(m.text) ? ' challenge' : /^## (Goal reached|Almost there|Not yet)\n/.test(m.text) ? ' report' : '';
      return <Rich key={i} text={m.text} slug={s.current!} className={'tutor rich' + kind} turn={turn} at={i} />;
    }
    if (m.phase === 'plan') return <div key={i} className="turn"><Rich text={m.text} slug={s.current!} className="tutor rich" turn={turn} at={i} />{ask(i)}</div>;
    if (m.phase !== 'teach') return <Rich key={i} text={m.text} slug={s.current!} className="tutor rich" turn={turn} at={i} />;
    const mine = m.concept === undefined ? [] : chat.map((x, j) => [x, j] as const).filter(([x]) => x.phase === 'teach' && x.concept === m.concept);
    const story = mine[0]?.[1] === i; // the concept's first message is its story
    const right = mine.find(([x]) => x.role === 'tutor' && x.answer === 'right' && !x.part)?.[1] ?? Infinity;
    const lessonStart = m.part ? mine.find(([x]) => x.part === m.part)?.[1] === i // a later part's first message is its lesson
      : i > right && mine.find(([x, j]) => j > right && x.role === 'tutor')?.[1] === i; // part 1's lesson follows the story's right answer
    return (<div key={i} className="turn">
      {story && head(m.concept!)}
      {lessonStart && head(m.concept!, m.part ?? 0)}
      <Rich text={m.text} slug={s.current!} className={'tutor rich' + (story ? ' story' : '')} turn={turn} at={i} />
      {m.role === 'tutor' && ask(i)}
    </div>);
  };

  return (
    <div className={'app' + (view === 'knowledge' ? ' turned' : '')}>
      <Field inverted={view === 'knowledge'} />
      <aside className="sidebar">
        <div className="logo"><Mark /><div><span>Orbit</span><small>Your learning agent</small></div></div>
        <button className={'new-goal' + (!s.current && view === 'goal' ? ' selected' : '')} onClick={() => open()}>
          <IconPlus size={16} stroke={1.75} />New goal<kbd>{mac ? '⌘N' : 'Ctrl N'}</kbd>
        </button>
        <button className={'item' + (view === 'knowledge' ? ' selected' : '')} onClick={() => setView('knowledge')}>
          <span className="ico"><IconWorld size={16} stroke={1.75} /></span><span className="name">Atlas</span>
          {s.ideas > 0 && <span className="meta">{s.ideas}</span>}
        </button>
        {([['Learning', s.goals.filter((g) => !g.reached)], ['Goal reached', s.goals.filter((g) => g.reached)]] as const).map(([title, goals]) =>
          goals.length > 0 && <div key={title} className="group">
            <div className="label"><span>{title}</span><span className="meta">{goals.length}</span></div>
            {goals.map((g) => { const { slug, goal } = g; const now = view === 'goal' && slug === s.current; return renaming?.slug === slug ? (
              <input key={slug} className="item rename" autoFocus value={renaming.text} aria-label="Goal name" maxLength={120}
                onFocus={(e) => e.target.select()} onChange={(e) => setRenaming({ slug, text: e.target.value })}
                onBlur={(e) => (e.currentTarget.dataset.cancel ? setRenaming(undefined) : saveName())}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') e.currentTarget.dataset.cancel = 'yes';
                  if (e.key === 'Enter' || e.key === 'Escape') e.currentTarget.blur();
                }} />
            ) : (
              <button key={slug} className={'item' + (now ? ' selected' : '') + (g.reached ? ' reached' : '') + (menu?.slug === slug ? ' menu-open' : '')}
                title={goal.name ? goal.title : undefined} onClick={() => open(slug)}
                onContextMenu={(e) => showMenu(e, slug)} onDoubleClick={(e) => showMenu(e, slug)}>
                <span className="ico"><Orb color={goal.color} part={g.reached ? 1 : g.total ? g.done / g.total : 0} now={now} reached={g.reached} /></span>
                <span className="name">{goal.name || goal.title}</span>
                {!g.reached && where(g) && <span className="meta">{where(g)}</span>}
              </button>
            ); })}
          </div>)}
        <button className={'foot' + (settingsOpen ? ' selected' : '')} onClick={() => setSettingsOpen(true)} aria-label="Settings">
          <span className="live" /><span className="cli">{providers.find(([id]) => id === s.cli)?.[1] ?? 'AI'}{s.model && <em> · {short(s.model)}</em>}</span>
          <span className="gear"><IconSettings size={16} stroke={1.75} /></span>
        </button>
      </aside>
      <UpdatePopup />
      {side && side.slug === s?.current && s.chat?.[side.at] && <SideWindow key={`${side.slug}#${side.at}`} slug={side.slug} at={side.at}
        text={s.chat![side.at].text} onClose={() => setSide(undefined)} />}
      {settingsOpen && <SettingsPanel s={s} onClose={() => setSettingsOpen(false)} onSaved={(n) => { setS(n); setSettingsOpen(false); }} />}
      {menu && <GoalMenu at={menu} name={(({ goal }) => goal.name || goal.title)(s.goals.find((g) => g.slug === menu.slug)!)}
        onClose={() => setMenu(undefined)}
        onRename={() => { const g = s.goals.find((x) => x.slug === menu.slug)!; setRenaming({ slug: menu.slug, text: g.goal.name || g.goal.title }); setMenu(undefined); }}
        onDelete={async () => {
          setMenu(undefined);
          try { stay(await window.api.remove(menu.slug)); } catch (e) { fail(e); }
        }} />}

      {view === 'knowledge' ? <Atlas goals={s.goals.map((g) => g.slug + g.goal.name).join()} cli={providers.find(([id]) => id === s.cli)?.[1] ?? 'AI'}
        onOpen={async (slug, concept) => { await open(slug); setJump(concept); }}
        onLearn={async (text) => { await open(); setDraft(text); }} /> : !s.current ? (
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
          {error ? <p className="error">{error}</p> : <p className="print">Files stay on this computer. Drop any PDF, photo of your notes, Markdown, transcript or other text file.</p>}
        </main>
      ) : (
        <main className="page">
          <header className="top">
            {teaching && plan && concept >= 0 ? <Rail plan={plan} name={s.goal!.name || s.goal!.title} now={concept} onPlan={() => setPlanOpen(true)}
              part={s.teach!.parts && s.teach!.parts.names.length > 1 ? `part ${s.teach!.parts.now + 1} of ${s.teach!.parts.names.length}` : undefined} />
              : <span>{s.goal!.name || s.goal!.title}<span className="slash">/</span>
              {back && tb!.started && tb!.round >= 0 ? `TeachBack, round ${tb!.round + 1} of ${tb!.rounds}` : back && tb!.reported ? 'TeachBack report' : phaseLabel[s.goal!.phase]}</span>}
            <span className="actions">
              {teaching && concept >= 0 && !working && !skipHere && <button className="quiet" onClick={() => {
                setError(undefined); setPlanOpen(false); setSkipping({ slug: s.current!, name: plan?.concepts[concept]?.name ?? 'this concept' });
              }}>Skip concept</button>}
              {plan && <button className="secondary" onClick={() => setPlanOpen(true)}>Plan</button>}
            </span>
          </header>
          {teaching && plan && concept >= 0 ? <div className="progress segs" aria-hidden="true">{plan.concepts.map((k, i) =>
            <b key={i} className={k.done ? (k.skipped ? 'skipped' : 'done') : i === concept ? 'now' : ''} />)}</div>
            : s.goal!.phase !== 'probe' && <div className="progress"><span style={{ width: `${progress * 100}%` }} /></div>}
          {skipHere && <div className="toast" role="status" key={skipping!.name}>
            <span>Skipping “{skipping!.name}”</span>
            <button className="secondary" autoFocus onClick={() => setSkipping(undefined)}>Undo</button>
            <i style={{ animationDuration: `${SKIP_MS}ms` }} /></div>}
          <div className="chat">
            <div className="learner goal-msg">{s.goal!.title}
              {!!s.files?.names.length && <span className="chips">{s.files.names.map((f) =>
                <span key={f} className="chip"><IconFile size={13} stroke={1.75} />{f}</span>)}</span>}
            </div>
            {!!s.files?.empty.length && <p className="notice">No text found in {list(s.files.empty)}, so {s.files.empty.length > 1 ? "they aren't" : "it isn't"} used.</p>}
            {!!s.files?.looking && <p className="notice soft">Looking at {s.files.looking} {s.files.looking === 1 ? 'page' : 'pages'} with pictures or handwriting…</p>}
            {s.files?.notLooked && <p className="notice">{s.files.notLooked}</p>}
            {chat.map((m, i) => m.phase === 'probe' && say(m, i))}
            {probe?.questions.map((_, i) => {
              const answered = i < probe.answers.length;
              if (!answered && !(asking && i === probe.answers.length)) return null;
              return <ProbeCard key={i} probe={probe} index={i} anchor={!answered || shown === i ? card : undefined}
                compact={answered && shown !== i} last={i === probe.total - 1}
                onAnswer={async (a) => {
                  try {
                    const n = await window.api.answer(s.current!, a);
                    setS(n); setShown(i);
                    // The verdict shows a moment, then the next question opens by itself (owner, 2026-12-17).
                    setTimeout(() => setShown((cur) => (cur === i ? undefined : cur)), n.probe?.answers[i]?.right ? 1400 : 2400);
                  } catch (e) { fail(e); }
                }} />;
            })}
            {chat.map((m, i) => m.phase !== 'probe' && say(m, i))}
            {reviewing && !working && <div className="row start"><button className="primary" onClick={startLearning}>Start learning</button></div>}
            {back && tb!.attempt > 0 && !tb!.started && !working && <TeachBackStart rounds={tb!.rounds} concepts={plan?.concepts.length ?? 0} onStart={beginRound} />}
            {back && tb!.reported && !working && <div className="row start"><button className="primary" onClick={newTeachBack}>New TeachBack</button></div>}
            {working && (liveText ? (<div className="turn">
              {fresh ? head(concept) : lessonNext && head(concept, s.teach!.parts?.now ?? 0)}
              <Rich text={liveText} slug={s.current!} className={'tutor rich' + (fresh ? ' story' : '')} live />
            </div>) : <Waiting key={chat.length + thinking} text={thinking} step={step?.slug === s.current ? step.step : undefined} />)}
            {error && <p className="error">{error} <button className="link" onClick={() => setError(undefined)}>Try again</button></p>}
            <div ref={end} />
          </div>
          {composer && !working && (
            <>{(teaching || back) && <Sure value={sure} onChange={(i) => setSure(i === sure ? -1 : i)} small />}
            <form className="composer" onSubmit={(e) => { e.preventDefault(); submit(); }}>
              <textarea value={draft} rows={1} autoFocus={!reviewing}
                placeholder={reviewing ? 'Change anything? “Go deeper on the maths”, “Add Helm charts”…' : back ? `Explain it to ${tb!.beginner?.name ?? 'your beginner'}` : 'Write your answer'}
                onChange={(e) => setDraft(e.target.value)} onKeyDown={keys} />
              {back && tb!.hinting ? <button type="button" className="secondary" onClick={() => submit('Skip it')}>
                <IconPlayerSkipForward size={16} stroke={1.75} />Skip it
              </button> : !reviewing && <button type="button" className="secondary" onClick={() => submit("I don't know")}>
                <IconHelpCircle size={16} stroke={1.75} />I don't know
              </button>}
              <button className="send" aria-label="Send" disabled={!draft.trim()}><IconArrowUp size={18} stroke={2} /></button>
            </form></>
          )}
          {plan && planOpen && <PlanPanel plan={plan} goal={s.goal!.title} now={teaching ? concept : -1} onClose={() => setPlanOpen(false)}
            onStart={s.goal!.phase === 'plan' ? startLearning : undefined} />}
        </main>
      )}
    </div>
  );
}

// A newer release (src/main/update): a pop-up with Update or Cancel (owner, 2026-12-18). Update downloads it,
// checks it and restarts into it; Cancel closes it until the app is next opened.
// The side window (prompts/aside.md): a floating chat about one message, kept apart from the lesson.
// It can be dragged by its header; Escape closes it.
function SideWindow({ slug, at, text, onClose }: { slug: string; at: number; text: string; onClose(): void }) {
  const [turns, setTurns] = useState<Turn[]>([]);
  const [q, setQ] = useState('');
  const [asking, setAsking] = useState<string>(); // the question waiting for its answer
  const [partial, setPartial] = useState('');
  const [err, setErr] = useState<string>();
  const [pos, setPos] = useState<{ x: number; y: number }>(); // moved from its corner
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => { window.api.sideChat(slug, at).then(setTurns).catch(() => {}); }, [slug, at]);
  useEffect(() => window.api.onSidePartial((sl, a, t) => { if (sl === slug && a === at) setPartial(t); }), [slug, at]);
  useEffect(() => { const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose(); addEventListener('keydown', k); return () => removeEventListener('keydown', k); }, [onClose]);
  useEffect(() => { end.current?.scrollIntoView({ block: 'end' }); }, [turns, partial, asking]);
  const send = async () => {
    const question = q.trim();
    if (!question || asking) return;
    setAsking(question); setPartial(''); setErr(undefined); setQ('');
    try { setTurns(await window.api.sideAsk(slug, at, question)); } catch (e) { setErr(message(e)); setQ(question); }
    setAsking(undefined); setPartial('');
  };
  const drag = (e: React.PointerEvent<HTMLElement>) => {
    if ((e.target as HTMLElement).closest('button')) return;
    const box = (e.currentTarget.parentElement as HTMLElement).getBoundingClientRect();
    const dx = e.clientX - box.left, dy = e.clientY - box.top;
    const move = (m: PointerEvent) => setPos({ x: Math.max(0, Math.min(innerWidth - box.width, m.clientX - dx)), y: Math.max(0, Math.min(innerHeight - 120, m.clientY - dy)) });
    const up = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', up); };
    addEventListener('pointermove', move); addEventListener('pointerup', up);
  };
  const about = text.replace(/[#*_`>\[\]]/g, '').replace(/\s+/g, ' ').trim();
  return (<section className="side-window" role="dialog" aria-label="Side question" style={pos && { left: pos.x, top: pos.y, right: 'auto' }}>
    <header onPointerDown={drag}><b>Side question</b><span>Doesn't count in your lesson</span>
      <button className="side-close" aria-label="Close" onClick={onClose}><IconX size={20} stroke={2} /></button></header>
    <p className="side-about">About: "{about.length > 90 ? about.slice(0, 90).trimEnd() + '…' : about}"</p>
    <div className="side-msgs">
      {!turns.length && !asking && <p className="side-empty">Ask about a word, a step or anything in this message you didn't follow.</p>}
      {turns.map((t, i) => <div key={i}><p className="side-q">{t.q}</p><Rich text={t.a} slug={slug} className="side-a rich" /></div>)}
      {asking && <div><p className="side-q">{asking}</p>{partial ? <Rich text={streaming(partial)} slug={slug} className="side-a rich" live />
        : <p className="side-wait">Thinking…</p>}</div>}
      {err && <p className="error">{err}</p>}
      <div ref={end} />
    </div>
    <p className="side-note">Answers here don't change your plan, notes or progress.</p>
    <div className="side-composer">
      <textarea rows={1} value={q} autoFocus placeholder="Ask anything about this message" onChange={(e) => setQ(e.target.value)}
        onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } }} />
      <button className="send" aria-label="Ask" disabled={!q.trim() || !!asking} onClick={send}><IconArrowUp size={16} stroke={2.2} /></button>
    </div>
  </section>);
}

function UpdatePopup() {
  const [v, setV] = useState<{ version: string; headline: string }>();
  const [closed, setClosed] = useState(false);
  const [share, setShare] = useState<number>();
  const [err, setErr] = useState<string>();
  useEffect(() => { window.api.newVersion().then((x) => x && setV(x)); return window.api.onNewVersion(setV); }, []);
  useEffect(() => window.api.onUpdateProgress(setShare), []);
  if (!v || closed) return null;
  const going = share !== undefined && !err;
  const update = async () => {
    setErr(undefined); setShare(0);
    try { await window.api.installUpdate(); setShare(1); } catch (e) { setErr(message(e)); setShare(undefined); }
  };
  return (<div className="sheet-back update-back" role="presentation">
    <section className="sheet update" role="dialog" aria-modal="true" aria-labelledby="update-title">
      <span className="tb-k">New version</span>
      <h2 id="update-title">Orbit {v.version} is here</h2>
      {v.headline && <p className="summary">{v.headline.replace(/^Orbit [\d.]+:\s*/, '')}</p>}
      {going ? <><div className="update-bar"><span style={{ width: `${Math.round((share ?? 0) * 100)}%` }} /></div>
        <p className="soft">{(share ?? 0) < 1 ? `Downloading… ${Math.round((share ?? 0) * 100)}%` : 'Restarting into the new version…'}</p></>
        : <p className="soft">Your goals and Atlas stay as they are. Orbit restarts when the update is in.</p>}
      {err && <p className="error">{err}</p>}
      {!going && <div className="row">
        <button className="secondary" onClick={() => setClosed(true)}>Cancel</button>
        <button className="primary" autoFocus onClick={update}>Update</button>
      </div>}
    </section>
  </div>);
}

// TeachBack's start (prompts/teachback.md): how many rounds and how it works, never what is in them,
// so nothing gives away which concepts come where (owner, 2026-12-18).
function TeachBackStart({ rounds, concepts, onStart }: { rounds: number; concepts: number; onStart(): void }) {
  return (<section className="tb-intro">
    <span className="tb-k">TeachBack</span>
    <h2 className="tb-big">Now you're the teacher.</h2>
    <p className="tb-lede">You'll explain what you learned to a curious beginner, one real situation at a time.</p>
    <div className={'tb-track' + (rounds > 6 ? ' many' : '')} aria-label={`${rounds} rounds`}>
      {Array.from({ length: rounds }, (_, i) => <div key={i} className="tb-step">
        {i > 0 && <span className="tb-line" />}
        <div className={'tb-node' + (i === 0 ? ' now' : '')}><i>{i + 1}</i>{rounds <= 6 && <span>Round {i + 1}</span>}</div>
      </div>)}
    </div>
    <div className="tb-how">
      <div><b>Explain it your way</b><span>No options to pick from. Answer in your own words, and say why.</span></div>
      <div><b>Stuck? Hints first</b><span>Each hint goes a little further, until your reasoning is right. You can always skip.</span></div>
      <div><b>Every idea counts</b><span>All {concepts} concepts come up across the rounds. Your explanations go to your Atlas.</span></div>
    </div>
    <button className="primary tb-go" onClick={onStart}>Start round 1</button>
  </section>);
}

// Over a round's first message: the rounds as bars, and on round 1 the beginner the learner teaches.
function RoundHead({ round, rounds, beginner }: { round: number; rounds: number; beginner?: { name: string; who: string } }) {
  return (<div className="tb-head">
    <div className="tb-mini" aria-label={`Round ${round + 1} of ${rounds}`}>{rounds <= 12 && Array.from({ length: rounds }, (_, i) =>
      <i key={i} className={i < round ? 'd' : i === round ? 'now' : ''} />)}<span>Round {round + 1} of {rounds}</span></div>
    {beginner && <div className="tb-partner"><div className="av">{beginner.name.slice(0, 1).toUpperCase()}</div>
      <div><b>{beginner.name}</b><span>{beginner.who}</span></div></div>}
  </div>);
}

// One probe question (FR-5, AC-2). Open: options, how sure, why. Just answered:
// right or wrong only, then Continue. Earlier answers stay in the conversation
// as compact cards: the learner's choice, the right answer, how sure and why.
function ProbeCard({ probe, index, onAnswer, compact, anchor, last }: {
  probe: NonNullable<State['probe']>; index: number; compact?: boolean; anchor?: React.Ref<HTMLElement>; last?: boolean;
  onAnswer(a: { choice: string; confidence: string; reasoning: string }): void;
}) {
  const q = probe.questions[index];
  const result = probe.answers[index];
  const [choice, setChoice] = useState<string | undefined>(result?.choice);
  const [confidence, setConfidence] = useState(1); // ponytail: starts at "Unsure" so an untouched choice never skips a concept
  const [reasoning, setReasoning] = useState('');
  const ready = !!choice && (choice === 'idk' || !!reasoning.trim());
  const idk = choice === 'idk'; // "I don't know" needs no how sure and no why: they fold away
  const next = () => ready && onAnswer({ choice: choice!, confidence: idk ? confidences[0] : confidences[confidence], reasoning: idk ? '' : reasoning });
  const mark = (l: string) => !result ? (choice === l ? ' chosen' : '')
    : l === q.answer ? ' right' : l === result.choice ? ' wrong' : ' faded';
  const option = (l: (typeof letters)[number]) => (
    <button key={l} className={'option' + mark(l)} disabled={!!result} onClick={() => setChoice(l)}>
      <span className="badge">{result && l === q.answer ? <IconCheck size={13} stroke={2.5} /> : l}</span>{q.options[l]}
    </button>
  );
  const idkButton = (
    <button className={'option idk' + (!result && choice === 'idk' ? ' chosen' : result?.choice === 'idk' ? ' wrong' : result ? ' faded' : '')}
      disabled={!!result} onClick={() => setChoice('idk')}>
      <span className="badge"><IconHelpCircle size={15} stroke={1.75} /></span>I don't know
    </button>
  );
  const verdict = result && <span className={'verdict ' + (result.right ? 'ok' : 'no')}>{result.right ? 'Right' : 'Not quite'}</span>;

  if (compact && result) return (
    <section className="probe compact">
      <div className="probe-head"><span className="kicker">Question {index + 1} of {probe.total}</span>{verdict}</div>
      <h2 className="question">{q.question}</h2>
      {letters.filter((l) => l === result.choice || l === q.answer).map(option)}
      {result.choice === 'idk' && idkButton}
      {result.choice !== 'idk' && <p className="said">{result.confidence}{result.reasoning && <> · “{result.reasoning}”</>}</p>}
    </section>
  );
  return (
    <section className="probe" ref={anchor}>
      <div className="probe-head"><span className="kicker">Finding where you are</span><span>{index + 1} of {probe.total}</span></div>
      <div className="bar"><span style={{ width: `${((index + (result ? 1 : 0)) / probe.total) * 100}%` }} /></div>
      <h2 className="question">{q.question}</h2>
      {letters.map(option)}
      {idkButton}
      {result ? (<>
        <p className={'verdict ' + (result.right ? 'ok' : 'no')}>{result.right ? 'Right.' : `Not quite. The answer is ${q.answer}.`}</p>
        <p className="next-soon">{last ? 'That was the last question.' : 'Next question…'}</p>
      </>) : (<>
        <div className={'fold' + (idk ? ' shut' : '')} aria-hidden={idk || undefined} inert={idk || undefined}><div>
          <Sure value={confidence} onChange={setConfidence} />
          <div className="reason">
            <textarea rows={2} value={reasoning} onChange={(e) => setReasoning(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); next(); } }}
              placeholder={`Why did you pick ${choice ?? 'it'}? One sentence is enough.`} />
          </div>
        </div></div>
        <div className="row next"><button className="primary" disabled={!ready} onClick={next}>Next</button></div>
      </>)}
    </section>
  );
}

// While the learner waits for a reply: what is being written, what the model is doing now (Claude Code
// says: thinking, searching the web, reading a page) and how long it has taken, so a long wait never looks stuck.
const steps: Record<string, string> = { thinking: 'Thinking it through', searching: 'Searching the web', reading: 'Reading a page from the web', writing: 'Writing' };
function Waiting({ text, step }: { text: string; step?: string }) {
  const [secs, setSecs] = useState(0);
  useEffect(() => {
    const t0 = Date.now();
    const t = setInterval(() => setSecs(Math.floor((Date.now() - t0) / 1000)), 1000);
    return () => clearInterval(t);
  }, []);
  const doing = step && steps[step];
  // A new line under the wait stays in view, as long as the learner has not scrolled up to read.
  const box = useRef<HTMLDivElement>(null);
  const lines = (doing ? 1 : 0) + (secs >= 3 ? 1 : 0) + (secs >= 25 ? 1 : 0);
  useEffect(() => {
    const chat = box.current?.parentElement;
    if (chat && chat.scrollHeight - chat.scrollTop - chat.clientHeight < 160) chat.scrollTop = chat.scrollHeight;
  }, [lines]);
  return (<div className="thinking" role="status" ref={box}>
    <p><span className="pulse" aria-hidden="true"><i /><i /><i /></span>{text}</p>
    {(doing || secs >= 3) && <small>{[doing, secs >= 3 && `${secs}s`].filter(Boolean).join(' · ')}</small>}
    {secs >= 25 && <small className="slow">Still working. A full lesson or plan can take a minute or two, more with a high thinking level.</small>}
  </div>);
}

const mac = /Mac/.test(navigator.platform);
// "claude-opus-4-1" or "opus" reads as Opus in the sidebar footer.
const short = (model: string) => { const w = model.match(/opus|sonnet|haiku|fable|gpt[-\w.]*|gemini[-\w.]*/i)?.[0] ?? model;
  return w[0].toUpperCase() + w.slice(1); };
// How sure are you? Four buttons, one chosen (a radio group: arrow keys move the choice).
// small: the optional row over a lesson's composer, where none is chosen until the learner picks one.
function Sure({ value, onChange, small }: { value: number; onChange(i: number): void; small?: boolean }) {
  const keys = (e: React.KeyboardEvent) => {
    const d = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0;
    if (!d) return;
    e.preventDefault();
    const i = Math.max(0, Math.min(confidences.length - 1, Math.max(value, 0) + (value < 0 ? 0 : d)));
    onChange(i);
    (e.currentTarget.children[i] as HTMLElement)?.focus();
  };
  const id = small ? 'csure-label' : 'sure-label';
  return (<div className={small ? 'csure' : 'sure'}><span id={id}>{small ? 'How sure?' : 'How sure are you?'}</span>
    <div className="conf" role="radiogroup" aria-labelledby={id} onKeyDown={keys}>
      {confidences.map((c, i) => <button key={c} type="button" role="radio" aria-checked={i === value} tabIndex={i === Math.max(value, 0) ? 0 : -1}
        className={i === value ? 'on' : ''} onClick={() => onChange(i)}>{c}</button>)}
    </div></div>);
}

// Settings (DECISION-4ec04257): which CLI runs every call, its model (from the CLI's own list, or
// typed under Other…) and thinking level.
const other = '\u0000other';
const modelName = (m: string) => (/^(fable|opus|sonnet|haiku)$/.test(m) ? `${short(m)} (latest)` : m);
const providers = [['claude', 'Claude Code'], ['codex', 'Codex'], ['agy', 'Antigravity']];
const thinking = [['', 'CLI default'], ['low', 'Low'], ['medium', 'Medium'], ['high', 'High'], ['xhigh', 'Extra high'], ['max', 'Max']];
function SettingsPanel({ s, onClose, onSaved }: { s: State; onClose(): void; onSaved(n: State): void }) {
  const [cli, setCli] = useState(s.cli);
  const [model, setModel] = useState(s.model ?? '');
  const [effort, setEffort] = useState(s.effort ?? '');
  const [light, setLight] = useState(s.light ?? ''); // '' = the suggestion (Sonnet with Claude Code), 'same' = the main model
  const [list, setList] = useState<string[]>([]);
  const [typing, setTyping] = useState(false); // Other…: a model name the list does not have
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string>();
  const [appVersion, setAppVersion] = useState('');
  useEffect(() => { window.api.appVersion().then(setAppVersion).catch(() => {}); }, []);
  useEffect(() => { setList([]); window.api.models(cli).then(setList).catch(() => {}); }, [cli]);
  const save = async () => {
    setSaving(true); setError(undefined);
    try { onSaved(await window.api.saveSettings({ cli, model, effort, light })); }
    catch (e) { setError(String((e as Error).message).replace(/^Error invoking remote method '[^']+': (Error: )?/, '')); setSaving(false); }
  };
  return (<>
    <div className="scrim" onClick={onClose} />
    <aside className="plan settings" aria-label="Settings">
      <button className="close" aria-label="Close settings" onClick={onClose}><IconX size={16} /></button>
      <h2>Settings</h2>
      <p className="summary">Used for every question, lesson and TeachBack.</p>
      <label>Provider
        <select value={cli} onChange={(e) => { setCli(e.target.value); setModel(''); setTyping(false); setLight(''); }}>
          {providers.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
      </label>
      <label>Model
        <select value={typing ? other : model} onChange={(e) => { const v = e.target.value; setTyping(v === other); if (v !== other) setModel(v); }}>
          <option value="">CLI default</option>
          {[...new Set([...list, ...(model && !typing && !list.includes(model) ? [model] : [])])].map((m) => <option key={m} value={m}>{modelName(m)}</option>)}
          <option value={other}>Other…</option>
        </select>
      </label>
      {typing && <label>Model name
        <input value={model} autoFocus placeholder="The model's name, as the CLI knows it" spellCheck={false} onChange={(e) => setModel(e.target.value)} />
      </label>}
      <label>Thinking
        <select value={effort} onChange={(e) => setEffort(e.target.value)}>
          {thinking.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
      </label>
      <p className="why">Medium suits most learning. High and Max think longer on every question and lesson, so they are slower and use much more of your plan.</p>
      <label>Light jobs
        <select value={light} onChange={(e) => setLight(e.target.value)}>
          <option value="">{cli === 'claude' ? 'Sonnet (recommended)' : 'Same as the model above'}</option>
          {cli === 'claude' && <option value="same">Same as the model above</option>}
          {list.filter((m) => !(cli === 'claude' && m === 'sonnet')).map((m) => <option key={m} value={m}>{modelName(m)}</option>)}
          {light && light !== 'same' && !list.includes(light) && <option value={light}>{light}</option>}
        </select>
      </label>
      <p className="why">Reading pictures and handwriting, outlining each concept and building your plan. A lighter model does these well for much less of your plan, thinking at most Medium.</p>
      {error && <p className="error">{error}</p>}
      <button className="primary wide" disabled={saving} onClick={save}>{saving ? 'Checking…' : 'Save'}</button>
      {appVersion && <p className="app-version">Orbit {appVersion}</p>}
    </aside>
  </>);
}

// The whole plan, from the Plan button (FR-8, AC-3).
function PlanPanel({ plan, goal, now, onClose, onStart }: { plan: Plan; goal: string; now: number; onClose(): void; onStart?(): void }) {
  const done = plan.concepts.filter((k) => k.done).length;
  useEffect(() => {
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    addEventListener('keydown', esc);
    return () => removeEventListener('keydown', esc);
  }, [onClose]);
  return (<>
    <div className="scrim" onClick={onClose} />
    <aside className="plan-sheet" role="dialog" aria-label="Your plan">
      <button className="close" aria-label="Close plan" onClick={onClose}><IconX size={16} /></button>
      <h2>Your plan</h2>
      <p className="summary">{done} done · {plan.concepts.length - done} to go</p>
      <PlanTree plan={plan} goal={goal} now={now} />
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

// The plan as a graph tree (owner, 2026-12-13), top to bottom: the goal at the top, and each concept
// one row below the lowest concept it builds on (plan.md's "builds on"), set near the middle of them
// with a curve from each. A plan made before "builds on" is one chain, in its order. Numbers are the
// order the concepts are taught.
function PlanTree({ plan, goal, now }: { plan: Plan; goal: string; now: number }) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const ro = new ResizeObserver(([e]) => setWidth(e.contentRect.width));
    ro.observe(box.current!);
    return () => ro.disconnect();
  }, []);
  const ks = plan.concepts;
  const linked = ks.some((k) => k.after?.length);
  const ups = ks.map((k, i) => (linked ? (k.after?.length ? k.after : [-1]) : [i - 1]));
  const layer: number[] = [];
  ks.forEach((_, i) => { layer[i] = 1 + Math.max(...ups[i].map((p) => (p < 0 ? 0 : layer[p]))); });
  const levels: number[][] = [];
  ks.forEach((_, i) => (levels[layer[i] - 1] ??= []).push(i));
  // Never wider than the room: a row holds as many cards as fit at a readable width, and a level with
  // more wraps onto the next row, so a big plan grows taller, not wider.
  const gap = 16, fit = Math.max(1, Math.floor((width + gap) / (150 + gap)));
  const cols = Math.min(fit, Math.max(1, ...levels.map((r) => r.length)));
  const nodeW = Math.min(210, (width - (cols - 1) * gap) / cols), step = nodeW + gap;
  const inner = width, nodeH = 92, rowH = nodeH + 40;
  const x = new Map<number, number>([[-1, inner / 2]]), row = new Map<number, number>([[-1, 0]]);
  let rows = 1;
  for (const level of levels) {
    const want = (i: number) => ups[i].reduce((t, p) => t + x.get(p)!, 0) / ups[i].length;
    level.sort((a, b) => want(a) - want(b) || a - b);
    for (let c = 0; c < level.length; c += fit) {
      const part = level.slice(c, c + fit);
      // as near the middle of each concept's parents as the row's room allows
      const mid = part.reduce((t, i) => t + want(i), 0) / part.length;
      const xs = part.map((_, j) => mid + (j - (part.length - 1) / 2) * step);
      for (let it = 0; it < 40; it++) {
        part.forEach((i, j) => { xs[j] += (want(i) - xs[j]) * .3; });
        for (let j = 1; j < xs.length; j++) xs[j] = Math.max(xs[j], xs[j - 1] + step);
        xs[xs.length - 1] = Math.min(xs[xs.length - 1], inner - nodeW / 2);
        for (let j = xs.length - 2; j >= 0; j--) xs[j] = Math.min(xs[j], xs[j + 1] - step);
        xs[0] = Math.max(xs[0], nodeW / 2);
        for (let j = 1; j < xs.length; j++) xs[j] = Math.max(xs[j], xs[j - 1] + step);
      }
      part.forEach((i, j) => { x.set(i, xs[j]); row.set(i, rows); });
      rows++;
    }
  }
  const y = (i: number) => row.get(i)! * rowH;
  const height = rows * rowH - 40;
  const state = (k: Concept, i: number) => (k.known ? 'known' : k.skipped ? 'skipped' : k.done ? 'done' : i === now ? 'now' : 'todo');
  const path = (p: number, c: number) => {
    const x1 = x.get(p)!, y1 = y(p) + nodeH, x2 = x.get(c)!, y2 = y(c), m = (y1 + y2) / 2;
    return `M${x1},${y1} C${x1},${m} ${x2},${m} ${x2},${y2}`;
  };
  return (
    <div className="ptree" ref={box}>
      {width > 0 && <div className="ptree-in" style={{ width: inner, height }}>
        <svg className="branches" width={inner} height={height} aria-hidden="true">
          {ks.flatMap((k, i) => ups[i].map((p) => <path key={i + '-' + p} d={path(p, i)} className={k.done || k.known ? 'walked' : ''} />))}
        </svg>
        {[-1, ...ks.map((_, i) => i)].map((i) => {
          const style = { left: x.get(i)! - nodeW / 2, top: y(i), width: nodeW, height: nodeH };
          if (i < 0) return (<div key="goal" className="pnode goal" style={style}>
            <span className="kicker">Your goal</span><span className="cname">{goal}</span></div>);
          const k = ks[i], st = state(k, i), probe = said(k);
          return (<div key={i} className={'pnode ' + st} style={style} title={probe}>
            <span className="mark">{st === 'done' ? <IconCheck size={11} stroke={3} /> : i + 1}</span>
            <span className="cname"><span className="nm">{k.name}</span>{st === 'now' && <span className="tag">now</span>}
              {k.known && <span className="tag">known</span>}{k.skipped && <span className="tag">skipped</span>}</span>
            <span className="why">{k.why}</span>
          </div>);
        })}
      </div>}
    </div>
  );
}

// The plan in the chat, where it was made: what is on the path and why, and what is not.
// review: before learning starts, the card asks for changes, which the learner types below it.
function PlanCard({ plan, goal, now, anchor, review }: { plan: Plan; goal: string; now: number; anchor: React.Ref<HTMLElement>; review?: boolean }) {
  const old = plan.concepts.filter((k) => k.known).length; // a plan made before 0.10.1 keeps known concepts as ticked lines
  const left = plan.left ?? [];
  const learn = plan.concepts.length - old;
  const out = left.length + old;
  return (
    <section className="tutor plan-card" ref={anchor}>
      <span className="kicker">Your plan</span>
      <h2>{learn} {learn === 1 ? 'concept' : 'concepts'} to learn{out > 0 && <span className="soft">, {out} left out because you know {out === 1 ? 'it' : 'them'}</span>}</h2>
      <p>Your goal at the top, and below it what you learn to reach it, each concept under the ones it builds on. The numbers are
        the order you learn them in. A concept is left out only when your probe answer was right, you were fairly sure or certain,
        and your reasoning showed why. Anything else stays, even a right answer you were unsure of or reasoning that missed a step.</p>
      {plan.depth && <p className="depth"><span className="kicker">Depth</span>{plan.depth}</p>}
      <PlanTree plan={plan} goal={goal} now={now} />
      {left.length > 0 && <div className="why-list"><span className="kicker">Left out</span>
        <ul>{left.map((k) => <li key={k.name}><b>{k.name}</b>: {k.why}</li>)}</ul></div>}
      {!!plan.reasons?.length && <div className="why-list"><span className="kicker">Why this plan</span>
        <ul>{plan.reasons.map((r, i) => { const m = r.match(/^([^:]{1,60}):\s+(.+)$/);
          return <li key={i}>{m ? <><b>{m[1]}</b>: {m[2]}</> : r}</li>; })}</ul></div>}
      {review && <p className="review">Do you want to change or remove anything before you start? Type what to change below{left.length > 0 && ', or ask to put back a concept that was left out'}.</p>}
    </section>
  );
}

// The top bar while learning: the goal, the concept learned last, the one now and the next two, and how
// many more. Past steps scroll the chat to their lesson; later ones open the plan.
const SKIP_MS = 6000;
function Rail({ plan, name, now, onPlan, part }: { plan: Plan; name: string; now: number; onPlan(): void; part?: string }) {
  const ks = plan.concepts;
  const last = ks.slice(0, now).findLastIndex((k) => k.done && !k.known && !k.skipped);
  const after = ks.flatMap((k, i) => (i > now && !k.done ? [i] : []));
  const steps = [...(last >= 0 ? [last] : []), now, ...after.slice(0, 2)];
  const more = after.length - Math.min(2, after.length);
  const go = (i: number) => {
    const at = i <= now && document.getElementById(`concept-${i}`);
    if (at) at.scrollIntoView({ block: 'start', behavior: 'smooth' }); else onPlan();
  };
  return (<nav className="rail" aria-label={`${name}: concept ${now + 1} of ${ks.length}`}>
    <span className="goal">{name}</span>
    {steps.map((i) => <button key={i} className={'st ' + (i === now ? 'now' : i < now ? 'done' : 'next')}
      title={i === now ? ks[i].why : ks[i].name} aria-label={i === now ? undefined : ks[i].name}
      aria-current={i === now ? 'step' : undefined} onClick={() => go(i)}>
      {i < now ? <IconCheck size={14} stroke={2} /> : <i />}{i === now && <span>{ks[i].name}</span>}{i === now && part && <em className="part">· {part}</em>}</button>)}
    {more > 0 && <button className="st more" onClick={onPlan} aria-label={`${more} more in your plan`}>+{more}</button>}
  </nav>);
}

// The goal menu (right-click or double-click a goal): rename, or delete after saying
// where the goal goes and that its ideas leave Atlas with it (owner, 2026-12-17).
function GoalMenu({ at, name, onClose, onRename, onDelete }: {
  at: { slug: string; x: number; y: number }; name: string; onClose(): void; onRename(): void; onDelete(): void;
}) {
  const [count, setCount] = useState<number>(); // its ideas in the graph, once Delete is chosen
  useEffect(() => {
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    addEventListener('keydown', esc);
    return () => removeEventListener('keydown', esc);
  }, [onClose]);
  // What goes with it: the ideas no other goal taught.
  const confirm = async () => setCount((await window.api.knowledge()).ideas.filter((n) => n.from.length === 1 && n.from[0] === at.slug).length);
  return (<>
    <div className="menu-scrim" onClick={onClose} onContextMenu={(e) => { e.preventDefault(); onClose(); }} />
    <div className={'menu' + (count === undefined ? '' : ' confirm')} role="menu"
      style={{ left: Math.min(at.x, innerWidth - (count === undefined ? 180 : 320)), top: Math.min(at.y, innerHeight - (count === undefined ? 100 : 230)) }}>
      {count === undefined ? (<>
        <button role="menuitem" autoFocus onClick={onRename}><IconPencil size={15} stroke={1.75} />Rename</button>
        <button role="menuitem" className="danger" onClick={confirm}><IconTrash size={15} stroke={1.75} />Delete…</button>
      </>) : (<>
        <p className="q">Delete “{name}”?</p>
        <p className="d">Its chat, plan and files move to the {bin}{count > 0
          ? <>, and its {count} {count === 1 ? 'idea leaves' : 'ideas leave'} your Atlas. Ideas another goal also taught stay.</> : '.'}</p>
        <div className="row">
          <button className="secondary" autoFocus onClick={onClose}>Cancel</button>
          <button className="primary danger" onClick={() => onDelete()}>Move to {bin}</button>
        </div>
      </>)}
    </div>
  </>);
}

const bin = navigator.platform.startsWith('Win') ? 'Recycle Bin' : 'Trash';

createRoot(document.getElementById('root')!).render(<App />);
