// Turns one saved decision (stories.json) and one question policy into the timeline the stage plays.
// A beat is one thing happening on screen. Every beat says what is visible; nothing here calls a model.

export const PHASES = [
  { key: 'read', label: 'Read' },
  { key: 'score', label: 'Score' },
  { key: 'ask', label: 'Ask' },
  { key: 'pick', label: 'Pick' },
  { key: 'reveal', label: 'Reveal' },
];

export const ARMS = [
  { label: 'When unsure', policy: 'When unsure' },
  { label: 'Never asks', policy: 'Never ask' },
  { label: 'Always asks', policy: 'Always ask' },
];

export const points = (x) => Math.round(x * 100);
export const pct = (x) => `${Math.round(x * 100)}%`;
export const LETTERS = ['A', 'B', 'C', 'D', 'E'];

export function words(story) {
  return story.domain === 'shopping'
    ? { unit: 'purchases', real: 'They really bought', tag: 'what they really bought', next: 'a new product for' }
    : { unit: 'places', real: 'They really went to', tag: 'where they really went', next: 'a new place for' };
}

// Chips under the person: the three most frequent kinds, then the window the model reads.
export function historyChips(story) {
  const w = words(story);
  const kinds = (story.history_kinds || []).filter((k) => k.count >= 2).slice(0, 3);
  const list = kinds.length ? kinds : (story.history_kinds || []).slice(0, 3);
  const name = (c, n) => {
    if (story.domain === 'shopping') return c;
    const l = c.toLowerCase();
    if (n < 2 || l.includes(' or ') || l.endsWith('s')) return l;
    return /[^aeiou]y$/.test(l) ? `${l.slice(0, -1)}ies` : `${l}s`;
  };
  return [...list.map((k) => `${k.count} ${name(k.category, k.count)}`), `last ${story.history_total} ${w.unit}`];
}

const end = (t) => (/[.…!?]$/.test(t) ? t : `${t}.`);

export function buildBeats(story, policyName) {
  const p = story.policies[policyName];
  const w = words(story);
  const opt = (i) => story.options[i].name;
  const beats = [];
  const base = { read: false, bars: false, scoring: false, question: false, answered: false, picked: false, revealed: false };
  const add = (phase, ms, text, extra) => beats.push({ phase, ms, text, ...base, ...extra });

  add('read', 5000, `I'll pick ${w.next} ${story.person}. I read their last ${story.history_total} ${w.unit}.`, { read: true });
  add('score', 6000, 'Scoring the five options.', { read: true, scoring: true, bars: true, note: 'Fine-tuned Llama 3.1 8B · 5 options scored' });
  const s = { read: true, bars: true };
  const never = policyName === 'Never ask';
  if (p.asked) {
    const unsure = policyName === 'When unsure';
    const lead = unsure ? "I'm not sure. One question first: " : 'I always ask first: ';
    const line = `Asking raises my chance of a right pick by ${points(p.gain)} points` + (unsure ? ` (asks above ${points(p.tau)}).` : '.');
    add('ask', 5000, `${lead}${p.question.text}`, { ...s, question: true, note: line, gauge: unsure });
    add('ask', 3500, p.answer === 'yes' ? 'Yes.' : 'No.', { ...s, question: true, answered: true, speaker: 'person' });
  } else if (never) {
    add('ask', 5000, 'I never ask. I pick my lean.', { ...s });
  } else if (p.gain != null) {
    add('ask', 5500, "I'm sure enough. No question.", { ...s, note: `A question would raise my chance of a right pick by ${points(p.gain)} points, below the ${points(p.tau)} needed to ask.`, gauge: true });
  } else {
    add('ask', 5000, 'No question would help here, so I pick my lean.', { ...s });
  }
  const a = { ...s, question: p.asked, answered: p.asked };
  add('pick', 5000, end(`I pick ${opt(p.pick)}`), { ...a, picked: true });
  add('reveal', 6000, end(`${w.real} ${opt(story.truth)}`), { ...a, picked: true, revealed: true });
  return beats;
}

export const totalMs = (beats) => beats.reduce((t, b) => t + b.ms, 0);
export const startMs = (beats, i) => beats.slice(0, i).reduce((t, b) => t + b.ms, 0);
export const mmss = (ms) => { const s = Math.round(ms / 1000); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };

// Marker positions (0..1) for the first beat of each phase on the scrubber.
export function phaseMarks(beats) {
  const last = Math.max(1, beats.length - 1);
  return PHASES.map((ph) => {
    const i = beats.findIndex((b) => b.phase === ph.key);
    return { key: ph.key, label: ph.label, pos: i / last };
  });
}

// What one option row shows at a given beat.
export function rowState(story, p, beat, i) {
  const ruledOut = beat.answered && p.ruled_out.includes(i);
  const prob = beat.answered ? p.after[i] : story.options[i].prob;
  const isPick = beat.picked && i === p.pick;
  const isTruth = beat.revealed && i === story.truth;
  const missed = beat.revealed && isPick && !p.correct;
  const right = beat.revealed && isPick && p.correct;
  return { prob, ruledOut, isPick, isTruth, missed, right, lean: beat.bars && i === p.lean };
}
