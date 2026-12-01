import { useCallback, useEffect, useMemo, useState } from 'react';
import { ARMS, LETTERS, PHASES, buildBeats, historyChips, mmss, phaseMarks, pct, rowState, startMs, totalMs, words } from './timeline.js';
import { Person, ProxyFace } from './Characters.jsx';
import { AboutTab, ModelTab, OutcomeTab } from './Panels.jsx';
import './stage.css';

function useStories() {
  const [data, setData] = useState(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    fetch('/data/stories.json').then((r) => r.json()).then(setData, () => setFailed(true));
  }, []);
  return { data, failed };
}

function useTheme() {
  const [theme, setTheme] = useState(() => {
    try { return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'; } catch { return 'light'; }
  });
  return [theme, () => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))];
}

const personIndex = (name) => Math.max(0, (parseInt(String(name).replace(/\D/g, ''), 10) || 1) - 1);

function Options({ story, p, beat, w }) {
  return (
    <section className="px-options" aria-label="The five options">
      <h2>{beat.revealed ? 'The five options and the real choice' : 'Five options they have not tried'}</h2>
      <ol>
        {story.options.map((o, i) => {
          const r = rowState(story, p, beat, i);
          const cls = ['opt'];
          if (r.ruledOut) cls.push('out');
          if (r.isPick && !r.missed) cls.push('pick');
          if (r.missed) cls.push('missed');
          return (
            <li key={i} className={cls.join(' ')}>
              <span className="letter">{LETTERS[i]}</span>
              <div className="body">
                <div className="nm"><span className="n">{o.name}</span>
                  {r.isPick ? <svg className="chk" width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M3 8.5 L6.5 12 L13 4.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg> : null}
                </div>
                <div className="cat">{o.category}
                  {r.lean && !beat.answered ? <span className="tag">my lean</span> : null}
                  {r.ruledOut ? <span className="tag">ruled out by the answer</span> : null}
                  {r.isPick && !beat.revealed ? <span className="tag blue">my pick</span> : null}
                  {r.isTruth ? <span className="tag ink">{w.tag}</span> : null}
                  {r.missed ? <span className="tag red">missed</span> : null}
                  {r.right ? <span className="tag blue">right</span> : null}
                </div>
                <div className="track"><div className="fill" style={{ transform: `scaleX(${beat.bars && !r.ruledOut ? r.prob : 0})`, transitionDelay: beat.bars && !beat.answered ? `${i * 60}ms` : '0ms' }} /></div>
              </div>
              <span className="val">{beat.bars && !r.ruledOut ? pct(r.prob) : ''}</span>
            </li>
          );
        })}
      </ol>
      <p className="trackline">
        {beat.picked && p.track
          ? `Picks at this confidence were right ${p.track.out_of_10} times in 10, over ${p.track.n} past decisions.`
          : ''}
      </p>
    </section>
  );
}

// pb is the beat PROXY is speaking in. While the person answers, PROXY's question stays on screen.
function Agents({ story, p, beat, pb, w }) {
  const chips = historyChips(story);
  const speaking = beat.speaker === 'person';
  return (
    <div className="px-agents">
      <div className="px-person">
        <div className="who"><Person index={personIndex(story.person)} size={140} mouth={speaking ? 'open' : 'neutral'} /><span className="pname">{story.person}</span></div>
        <div className="chips">{chips.map((c) => <span className="chip" key={c}>{c}</span>)}</div>
        <div className={`pbub${beat.answered ? ' on' : ''}`} aria-live="polite">
          <span className="who-l">{story.person}</span>
          <p>{p.answer === 'yes' ? 'Yes.' : p.answer === 'no' ? 'No.' : ''}</p>
        </div>
      </div>
      <div className="px-proxy">
        <ProxyFace size={112} scoring={beat.scoring} gaze={speaking ? -1 : 0} />
        <div className="pname">PROXY</div>
        <div className="bubble" key={pb.text} aria-live="polite">
          <span className="who-l">PROXY</span>
          <p>{pb.text}</p>
          {pb.note ? <p className="sub">{pb.note}</p> : null}
        </div>
      </div>
      <Options story={story} p={p} beat={beat} w={w} />
    </div>
  );
}

export default function StageApp({ route = '' }) {
  const { data, failed } = useStories();
  const [theme, toggleTheme] = useTheme();
  const about = route === 'about';
  const sid = route.startsWith('story/') ? route.slice(6) : null;
  const story = useMemo(() => (data ? data.stories.find((s) => s.id === sid) || data.stories[0] : null), [data, sid]);
  const [view, setView] = useState('agents');
  const [arm, setArm] = useState(0);
  const [step, setStep] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [speed, setSpeed] = useState(1);
  const policyName = ARMS[arm].policy;
  const beats = useMemo(() => (story ? buildBeats(story, policyName) : []), [story, policyName]);
  const last = beats.length - 1;

  // A new story or a new arm replays from the start.
  useEffect(() => { setStep(0); setPlaying(true); }, [story?.id, policyName]);
  useEffect(() => { setView('agents'); }, [story?.id]);

  useEffect(() => {
    if (!playing || !beats.length) return undefined;
    if (step >= last) { setPlaying(false); return undefined; }
    const t = setTimeout(() => setStep((s) => Math.min(last, s + 1)), beats[step].ms / speed);
    return () => clearTimeout(t);
  }, [playing, step, speed, beats, last]);

  const toggle = useCallback(() => {
    if (step >= last) { setStep(0); setPlaying(true); } else setPlaying((v) => !v);
  }, [step, last]);
  const go = useCallback((d) => { setPlaying(false); setStep((s) => Math.max(0, Math.min(last, s + d))); }, [last]);

  useEffect(() => {
    const on = (e) => {
      const t = e.target;
      const tag = t && t.tagName;
      if (tag === 'TEXTAREA' || tag === 'SELECT' || tag === 'INPUT') return;
      if (e.key === ' ' && tag !== 'BUTTON' && tag !== 'A') { e.preventDefault(); toggle(); }
      else if (e.key === 'ArrowRight') { e.preventDefault(); go(1); }
      else if (e.key === 'ArrowLeft') { e.preventDefault(); go(-1); }
    };
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  }, [toggle, go]);

  if (failed) return <div className="stg" data-theme={theme}><p className="px-pane">The saved replays could not be loaded.</p></div>;
  if (!data || !story) return <div className="stg" data-theme={theme} />;

  const p = story.policies[policyName];
  const beat = beats[Math.min(step, last)];
  const pb = beat.speaker === 'person' ? beats[step - 1] : beat;
  const w = words(story);
  const marks = phaseMarks(beats);
  const total = totalMs(beats);
  const finished = step >= last && !playing;
  const label = PHASES.find((x) => x.key === beat.phase).label;

  return (
    <div className="stg" data-theme={theme}>
      <header className="topbar">
        <a className="brand" href="#/">PROXY</a>
        <nav className="topnav" aria-label="Scenarios">
          {data.stories.map((s) => (
            <a key={s.id} href={`#/story/${s.id}`} className="navlink" aria-current={!about && s.id === story.id ? 'page' : undefined}>{s.tab}</a>
          ))}
          <a className="navlink" href="#/workspace">Try it live</a>
          <a className="navlink" href="#/about" aria-current={about ? 'page' : undefined}>About</a>
        </nav>
        <span className="spacer" />
        <button className="btn" onClick={toggleTheme} aria-pressed={theme === 'dark'}>{theme === 'dark' ? 'Light' : 'Dark'}</button>
      </header>

      {about ? <AboutTab data={data} /> : (
        <>
          <div className="scen">
            <div className="scen-l">
              <h1>{story.title}</h1>
              <p className="honest">Replay of saved scores from the fine-tuned Llama 3.1 8B. The answer is simulated from the person's real choice.</p>
            </div>
            <div className="scen-r">
              <div className="subtabs" role="tablist" aria-label="View">
                {[['agents', 'Agents'], ['model', 'Model'], ['outcome', 'Outcome']].map(([k, l]) => (
                  <button key={k} role="tab" aria-selected={view === k} onClick={() => setView(k)}>{l}</button>
                ))}
              </div>
              <div className="arms" role="group" aria-label="Question policy">
                {ARMS.map((a, i) => <button key={a.label} aria-pressed={arm === i} onClick={() => setArm(i)}>{a.label}</button>)}
              </div>
            </div>
          </div>

          <main className="viewbody">
            {view === 'agents' ? (
              <div className="stagewrap">
                <ol className="phases" aria-label="Phase">
                  {PHASES.map((ph) => (
                    <li key={ph.key} className={ph.key === beat.phase ? 'on' : ''} aria-current={ph.key === beat.phase ? 'step' : undefined}>{ph.label}{ph.key === beat.phase ? <span className="ul" /> : null}</li>
                  ))}
                </ol>
                <Agents story={story} p={p} beat={beat} pb={pb} w={w} />
              </div>
            ) : view === 'model' ? <ModelTab story={story} policyName={policyName} />
              : <OutcomeTab story={story} data={data} />}
          </main>

          <div className="transport" role="group" aria-label="Replay controls">
            <button className="btn primary" onClick={toggle}>{playing ? 'Pause' : finished ? 'Replay' : 'Play'}</button>
            <button className="btn" onClick={() => go(-1)} disabled={step <= 0}>Back</button>
            <button className="btn" onClick={() => go(1)} disabled={step >= last}>Next</button>
            <div className="scrub">
              <div className="line" />
              <div className="fill" style={{ transform: `scaleX(${last ? step / last : 0})` }} />
              <div className="marks" aria-hidden="true">
                {marks.map((m) => <span key={m.key} className="mk" style={{ left: `${m.pos * 100}%` }} title={m.label} />)}
              </div>
              <input type="range" min={0} max={last} step={1} value={step} onChange={(e) => { setPlaying(false); setStep(Number(e.target.value)); }}
                aria-label="Position in replay" aria-valuetext={`${label}, ${mmss(startMs(beats, step))} of ${mmss(total)}`} />
            </div>
            <span className="pos">{mmss(startMs(beats, step))} / {mmss(total)}</span>
            <div className="seg" role="group" aria-label="Speed">
              {[1, 2].map((s) => <button key={s} aria-pressed={speed === s} onClick={() => setSpeed(s)}>{s}x</button>)}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
