// The T2 shell: goal list, one conversation per goal, composer. Matches the
// agreed Editorial mockups (docs/DESIGN.md, T1B session).
import { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { IconArrowUp, IconHelpCircle, IconPlus } from '@tabler/icons-react';
import '@fontsource/instrument-serif/400.css';
import '@fontsource/instrument-serif/400-italic.css';
import '@fontsource-variable/newsreader';
import '@fontsource-variable/newsreader/opsz-italic.css';
import '@fontsource-variable/inter';
import type { Goal, Message, Phase } from '../../main/storage/index.ts';
import './styles.css';

interface State { goals: { slug: string; goal: Goal }[]; current?: string; goal?: Goal; chat?: Message[] }
declare global {
  interface Window { api: {
    state(): Promise<State>; create(title: string): Promise<State>; open(slug: string): Promise<State>;
    send(slug: string, text: string): Promise<Message>;
  } }
}

const phaseLabel: Record<Phase, string> = {
  probe: 'Finding where you are', plan: 'Your plan', teach: 'Learning', final: 'Final project',
};

function App() {
  const [s, setS] = useState<State>();
  const [draft, setDraft] = useState('');
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => { window.api.state().then(setS); }, []);
  useEffect(() => { end.current?.scrollIntoView(); }, [s?.chat?.length, s?.current]);
  if (!s) return null;

  const submit = async (text = draft.trim()) => {
    if (!text) return;
    setDraft('');
    if (!s.current) return setS(await window.api.create(text));
    const m = await window.api.send(s.current, text);
    setS({ ...s, chat: [...(s.chat ?? []), m] });
  };
  const keys = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); submit(); }
  };

  return (
    <div className="app">
      <aside className="sidebar">
        <div className="logo">Master <i>Anything</i></div>
        <button className={'item new' + (s.current ? '' : ' selected')} onClick={() => setS({ goals: s.goals })}>
          <IconPlus size={16} stroke={1.75} />New goal
        </button>
        {s.goals.length > 0 && <div className="label">GOALS</div>}
        {s.goals.map(({ slug, goal }) => (
          <button key={slug} className={'item' + (slug === s.current ? ' selected' : '')}
            onClick={async () => setS(await window.api.open(slug))}>
            <span className="dot" style={{ background: goal.color }} /><span className="name">{goal.title}</span>
          </button>
        ))}
      </aside>

      {!s.current ? (
        <main className="page hero">
          <h1>What do you want to <i>master</i>?</h1>
          <p className="sub">A topic, a concept, a goal, or your own files.</p>
          <form className="big" onSubmit={(e) => { e.preventDefault(); submit(); }}>
            <textarea value={draft} autoFocus placeholder="Understand recursion well enough to solve tree problems"
              onChange={(e) => setDraft(e.target.value)} onKeyDown={keys} />
            <div className="row"><button className="primary" disabled={!draft.trim()}>Start</button></div>
          </form>
        </main>
      ) : (
        <main className="page">
          <header className="top">
            <span>{s.goal!.title}<span className="slash">/</span>{phaseLabel[s.goal!.phase]}</span>
          </header>
          <div className="progress"><span style={{ width: '0%' }} /></div>
          <div className="chat">
            {s.chat!.map((m, i) => <p key={i} className={m.role}>{m.text}</p>)}
            <div ref={end} />
          </div>
          <form className="composer" onSubmit={(e) => { e.preventDefault(); submit(); }}>
            <textarea value={draft} rows={1} autoFocus placeholder="Write your reasoning"
              onChange={(e) => setDraft(e.target.value)} onKeyDown={keys} />
            <button type="button" className="secondary" onClick={() => submit("I don't know")}>
              <IconHelpCircle size={16} stroke={1.75} />I don't know
            </button>
            <button className="send" aria-label="Send" disabled={!draft.trim()}><IconArrowUp size={18} stroke={2} /></button>
          </form>
        </main>
      )}
    </div>
  );
}

createRoot(document.getElementById('root')!).render(<App />);
