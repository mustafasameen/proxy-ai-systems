import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { ARMS, PHASES, buildBeats, historyChips, rowState, phaseMarks } from './timeline.js';

const data = JSON.parse(readFileSync(fileURLToPath(new URL('../../public/data/stories.json', import.meta.url)), 'utf8'));

describe('stage timeline', () => {
  it('runs the five phases in order under every arm and ends on the reveal', () => {
    const order = PHASES.map((p) => p.key);
    for (const s of data.stories) {
      for (const arm of ARMS) {
        const beats = buildBeats(s, arm.policy);
        const seen = beats.map((b) => order.indexOf(b.phase));
        expect(seen.every((v, i) => i === 0 || v >= seen[i - 1])).toBe(true);
        expect(new Set(seen).size).toBe(5);
        expect(beats[beats.length - 1].revealed).toBe(true);
        expect(phaseMarks(beats)).toHaveLength(5);
      }
    }
  });
  it('asks only where the saved policy asked, and the pick is the saved pick', () => {
    for (const s of data.stories) {
      for (const arm of ARMS) {
        const p = s.policies[arm.policy];
        const beats = buildBeats(s, arm.policy);
        expect(beats.some((b) => b.answered)).toBe(p.asked);
        expect(beats.at(-2).text).toContain(s.options[p.pick].name);
        const last = beats.at(-1);
        expect(rowState(s, p, last, p.pick).isPick).toBe(true);
        expect(rowState(s, p, last, s.truth).isTruth).toBe(true);
        expect(rowState(s, p, last, p.pick).missed).toBe(!p.correct);
      }
    }
  });
  it('shows gain below the threshold when it does not ask', () => {
    const s = data.stories.find((x) => x.id === 'no-question');
    const b = buildBeats(s, 'When unsure').find((x) => x.phase === 'ask');
    expect(b.text).toBe("I'm sure enough. No question.");
    expect(b.note).toMatch(/15 points, below the 22 needed/);
  });
  it('chips end with the history window', () => {
    expect(historyChips(data.stories[0]).at(-1)).toBe('last 30 places');
    expect(historyChips(data.stories[3]).at(-1)).toBe('last 8 purchases');
  });
});
