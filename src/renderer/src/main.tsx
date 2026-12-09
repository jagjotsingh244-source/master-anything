// The app window: goal list, one conversation per goal (probe questions stay
// in it once answered), the plan panel, the teach chat and the final
// challenge. Matches the agreed Editorial design (docs/DESIGN.md).
import { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { IconArrowUp, IconCheck, IconFile, IconHelpCircle, IconPaperclip, IconPlus, IconX } from '@tabler/icons-react';
import '@fontsource/instrument-serif/400.css';
import '@fontsource/instrument-serif/400-italic.css';
import '@fontsource-variable/newsreader';
import '@fontsource-variable/newsreader/opsz-italic.css';
import '@fontsource-variable/inter';
import 'katex/dist/katex.min.css';
import type { Goal, Message, Phase } from '../../main/storage/index.ts';
import type { Answer, Question } from '../../main/probe/index.ts';
import type { Plan } from '../../main/plan/index.ts';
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
  const [live, setLive] = useState<{ slug: string; text: string }>(); // the reply being written (NFR-7)
  const end = useRef<HTMLDivElement>(null);
  const card = useRef<HTMLElement>(null);
  useEffect(() => { window.api.state().then(setS); }, []);
  useEffect(() => window.api.onPartial((slug, text) => setLive({ slug, text })), []);
  useEffect(() => { setPlanOpen(s?.goal?.phase === 'plan'); }, [s?.current, s?.goal?.phase]);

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
  // The open probe question shows from its top; otherwise the newest message.
  useEffect(() => {
    if (asking || shown !== undefined) card.current?.scrollIntoView({ block: 'start' }); else end.current?.scrollIntoView();
  }, [chat.length, s?.current, working, asking, shown, probe?.answers.length]);
  // While a reply is written, follow it only if the learner has not scrolled up to read.
  useEffect(() => {
    const box = end.current?.parentElement;
    if (box && liveText && box.scrollHeight - box.scrollTop - box.clientHeight < 160) end.current!.scrollIntoView();
  }, [liveText]);
  if (!s) return null;

  const fail = (e: unknown) => setError(message(e));
  const open = async (slug?: string) => {
    setError(undefined); setShown(undefined); setDraft('');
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
        <button className={'item new' + (s.current ? '' : ' selected')} onClick={() => open()}>
          <IconPlus size={16} stroke={1.75} />New goal
        </button>
        {s.goals.length > 0 && <div className="label">GOALS</div>}
        {s.goals.map(({ slug, goal }) => (
          <button key={slug} className={'item' + (slug === s.current ? ' selected' : '')} onClick={() => open(slug)}>
            <span className="dot" style={{ background: goal.color }} /><span className="name">{goal.title}</span>
          </button>
        ))}
      </aside>

      {!s.current ? (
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
            <span>{s.goal!.title}<span className="slash">/</span>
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
          {plan && planOpen && <PlanPanel plan={plan} onClose={() => setPlanOpen(false)}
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

// The whole plan with done and remaining concepts (FR-8, AC-3).
function PlanPanel({ plan, onClose, onStart }: { plan: Plan; onClose(): void; onStart?(): void }) {
  const done = plan.concepts.filter((k) => k.done).length;
  const now = plan.concepts.findIndex((k) => !k.done);
  return (<>
    <div className="scrim" onClick={onClose} />
    <aside className="plan">
      <button className="close" aria-label="Close plan" onClick={onClose}><IconX size={16} /></button>
      <h2>Your plan</h2>
      <p className="summary">{done} done · {plan.concepts.length - done} to go</p>
      <ol className="timeline">
        {plan.concepts.map((k, i) => (
          <li key={i} className={k.known || k.skipped ? 'known' : k.done ? 'done' : i === now ? 'now' : ''}>
            <span className="mark">{k.done && !k.known && !k.skipped && <IconCheck size={9} stroke={3} />}</span>
            <div>
              <span className="cname">{k.name}</span>
              {i === now && <span className="tag">now</span>}
              {k.known && <span className="tag">already known</span>}
              {k.skipped && <span className="tag">skipped</span>}
              <p className="why">{k.why}</p>
            </div>
          </li>
        ))}
      </ol>
      {onStart && <button className="primary wide" onClick={onStart}>Start learning</button>}
    </aside>
  </>);
}

createRoot(document.getElementById('root')!).render(<App />);
