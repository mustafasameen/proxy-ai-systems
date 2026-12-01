import FeedbackBox from '../components/FeedbackBox.jsx';
import { ARMS, LETTERS, points, pct, words } from './timeline.js';

function Block({ title, children }) {
  return (
    <section className="px-block">
      <h2>{title}</h2>
      {children}
    </section>
  );
}

export function ModelTab({ story, policyName }) {
  const p = story.policies[policyName];
  const unsure = policyName === 'When unsure';
  const scale = Math.max(p.gain || 0, unsure ? p.tau || 0 : 0, 0.05) * 1.25;
  return (
    <div className="px-pane">
      <Block title="What the model reads">
        <pre className="px-mono" tabIndex={0} aria-label="Exact text the model scores">{story.model_input}</pre>
      </Block>
      <Block title="How it scores">
        <p>The fine-tuned Llama 3.1 8B scores the five option letters. One temperature calibrates the scores so that confidence tracks accuracy.</p>
        <table className="px-table">
          <thead>
            <tr><th>Option</th><th className="num">Score before the answer</th><th className="num">Score after the answer</th></tr>
          </thead>
          <tbody>
            {story.options.map((o, i) => (
              <tr key={i} className={i === p.pick ? 'pk' : ''}>
                <td><b>{LETTERS[i]}</b> {o.name}</td>
                <td className="num">{pct(o.prob)}</td>
                <td className="num">{p.asked ? (p.ruled_out.includes(i) ? 'ruled out' : pct(p.after[i])) : 'no question asked'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Block>
      <Block title="When it asks">
        {p.gain == null ? <p>No yes/no question was available for this decision.</p> : (
          <div className="px-gauge" role="img" aria-label={`Gain ${points(p.gain)} points${unsure ? `, threshold ${points(p.tau)} points` : ''}`}>
            <div className="g-track">
              <div className="g-bar" style={{ transform: `scaleX(${Math.min(1, p.gain / scale)})` }} />
              {unsure ? <div className="g-tick" style={{ left: `${(p.tau / scale) * 100}%` }}><span>asks above {points(p.tau)}</span></div> : null}
            </div>
            <div className="g-cap">Best question raises the chance of a right pick by <b>{points(p.gain)} points</b>{unsure ? '' : ` (this arm ${policyName === 'Always ask' ? 'asks every time' : 'never asks'})`}.</div>
          </div>
        )}
        <p>PROXY asks only when the best yes/no question would raise its chance of a right pick by more than the threshold. The threshold is set so that it asks on about half the choices.</p>
      </Block>
    </div>
  );
}

function Bars({ rows, caption }) {
  return (
    <div className="px-bars">
      {rows.map((r) => (
        <div className={`bar-row${r.main ? ' main' : ''}`} key={r.label}>
          <div className="b-label">{r.label}{r.sub ? <span>{r.sub}</span> : null}</div>
          <div className="b-track"><div className="b-fill" style={{ transform: `scaleX(${r.value})` }} /></div>
          <div className="b-val">{(r.value * 100).toFixed(1)}%</div>
        </div>
      ))}
      <p className="px-cap">{caption}</p>
    </div>
  );
}

export function OutcomeTab({ story, data }) {
  const w = words(story);
  const ev = data.evaluation[story.domain];
  const askCap = (k) => `fine-tuned 8B, ${ev.ask_rate[k] === 0 ? 'acts alone' : ev.ask_rate[k] === 1 ? 'asks every time' : `asks on ${pct(ev.ask_rate[k])} of choices`}`;
  const rows = [];
  if (story.domain === 'places') {
    rows.push({ label: 'Random pick', sub: 'chance', value: ev.chance });
    if (data.baseline) rows.push({ label: data.baseline.label, sub: 'places only', value: data.baseline.places });
  } else {
    rows.push({ label: 'Random pick', sub: 'chance', value: 1 / story.options.length });
  }
  ARMS.slice().sort((a, b) => ['Never ask', 'When unsure', 'Always ask'].indexOf(a.policy) - ['Never ask', 'When unsure', 'Always ask'].indexOf(b.policy)).forEach((a) => {
    rows.push({ label: a.label === 'When unsure' ? 'When unsure' : a.label, sub: askCap(a.policy), value: ev.policies[a.policy], main: a.policy === 'When unsure' });
  });
  const cap = story.domain === 'places'
    ? `Share of picks that match the real choice. Places: ${ev.rows.toLocaleString('en-US')} later decisions of ${ev.people} New York people the model never saw.`
    : 'Share of picks that match the real purchase, over saved Amazon video-game decisions the model never saw.';
  return (
    <div className="px-pane">
      <Block title="This decision">
        <div className="px-cards">
          {ARMS.map((a) => {
            const p = story.policies[a.policy];
            return (
              <div className={`px-card${p.correct ? '' : ' miss'}`} key={a.policy}>
                <h3>{a.label}</h3>
                <p className="c-line">{p.asked ? `Asked: ${p.question.text} ${p.answer === 'yes' ? 'Yes.' : 'No.'}` : 'Did not ask.'}</p>
                <p className="c-line">Pick: <b>{story.options[p.pick].name}</b></p>
                <p className="c-verdict">{p.correct ? 'Right' : 'Missed'}<span> {w.tag}: {story.options[story.truth].name}</span></p>
              </div>
            );
          })}
        </div>
      </Block>
      <Block title="On all decisions">
        <Bars rows={rows} caption={cap} />
      </Block>
      <FeedbackBox where="story" item={story.id} />
    </div>
  );
}

export function AboutTab({ data }) {
  return (
    <div className="px-pane narrow">
      <Block title="About this demo">
        <p>{data.about}</p>
        <p>The data is real: New York check-ins from Massive-STEPS for places, and Amazon Reviews 2023 (video games) for shopping.</p>
        <p>The live tab calls Llama 3.3 70B through UF NaviGator. Names of sensitive places are hidden; they show only as a generic label such as "Health care" (see NOTICE.md).</p>
      </Block>
    </div>
  );
}
