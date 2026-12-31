// Who plays when. Every act brings the bars it is played to, counted from the second it begins; song() puts them one behind the other and fills what is left between them. So there is one song for any choice of acts.
//   It begins with next to nothing, and somebody comes in every few seconds: a heart and a bell; with the first horse the drums, and every ring it jumps through is a note of the tune, played on the bells; then the bass, when one rides past the other;
//   then the clap, when there are more and more of them; then the light goes looking for somebody, and everything climbs. When it has found them, and only then, the tune is played, by everybody.
//   From there to the popcorn the four chords run on without a break, whatever happens. The one time the band holds its breath is at the top of the roller coaster, for as long as the train hangs there.
//   From the popcorn to the name no bar is like another (bars.js). At the end there is a question, and an answer
import { BAR } from '/engine/index.js';
import { HOOK } from './score.js';
import { barsOf, overTheEdge } from './bars.js';

const LOOP = ['Am', 'F', 'C', 'G'], OPEN = 4;
/** a stretch out of score.js (`arrange`), or a bar that is written out. chords: what is heard in it, in order */
const part = (role, a, b, chords, o) => ({ a, b, chords, plan: { role, a, b, from: 0, ...o } }), own = bar => ({ a: bar.t, b: bar.t + BAR, chords: bar.ch.split(' ').map(c => c.split('/')[0]), bar });
/** a chord to go between two others. One that is heard twice in a row is a step on the spot */
const between = (a, b) => ({ G: ['F', 'C'], Am: ['G', 'F'], F: ['C', 'Am'], C: ['F', 'G'] })[b].find(c => c !== a);

/** S: the scenes in order, each of them where the bars want it (acts.js, `on`); end: how long it all is. => the plan, the written bars and the landings for score() */
export function song(S, end) {
  const { turn, ...bars } = barsOf(HOOK), out = [], landings = []; let loop = 0, late = false;          // loop: when the four chords began to go round. late: they have stopped, now every act has its own
  const prev = () => out.at(-1)?.chords.at(-1), free = (t, next) => { const c = between(prev(), next); return part('run', t, t + BAR, [c], { from: LOOP.indexOf(c), lv: [.8, .8], gain: 1.3 }); };
  const ACT = {
    days: () => ({ loop: OPEN, bars: [part('open', 0, OPEN, ['Am', 'F'], { gain: 1.46 })] }),
    race: t => ({ loop: t, lands: t + 8, bars: [part('tools', t, t + 4, ['Am', 'F'], { gain: 1.14 }), part('build', t + 4, t + 6, ['C'], { from: 2, gain: .88 }), part('climb', t + 6, t + 8, ['G'], { gain: 1.25 }), part('drop', t + 8, t + 12, ['Am', 'F'], { gain: 1.7 })] }),
    hours: t => ({ loop: t + 4, lands: t + 4, bars: [part('hours', t, t + 2, ['C'], { from: 2, gain: out.length > 1 ? 1.3 : 1 }), own(overTheEdge(t + 2))] }),        // right after the opening it is the drums coming in, so with less
    // it goes off on the first two chords, or on the other two when the next act begins on the second
    popcorn: (t, next) => { const from = next && ACT[next.id]?.(next.t0).bars[0].chords[0] === 'F' ? 2 : 0; return { late: true, bars: [{ a: t, next: 'G' }, part('lift', t + 2, t + 4, ['G'], { gain: 1.2 }), part('burst', t + 4, t + 8, LOOP.slice(from, from + 2), { from, gain: 1.04 })] }; },
    receipt: t => ({ late: true, bars: bars.receipt(t).map(own) }), tower: t => ({ late: true, bars: bars.tower(t).map(own) }), pulls: t => ({ late: true, bars: bars.pulls(t).map(own) }),
    day: t => ({ late: true, bars: [...bars.day(t).map(own), part('burst', t + 7, t + 9, ['Am'], { gain: 1.08 })] }),
    title: t => { const c = between(prev(), 'F'); return { late: true, bars: [part('burst', t - 1, t + 1, [c], { from: LOOP.indexOf(c), gain: 1.08 }), ...bars.title(t).map(own)] }; },
    outro: t => ({ lands: t + 4, bars: [part('gather', t, t + 2, ['Am']), part('ask', t + 2, t + 4, ['G']), part('last', t + 4, end, ['C'], { gain: 1.2 })] }),
  };
  /** what is left between two acts. next: the chord that comes after it, if that is settled */
  const fill = (a, b, next) => {
    if (late) { for (let t = a; t < b; t += BAR) out.push(own(turn(t, between(prev(), t + BAR < b ? 'G' : next)))); return; }                                  // it goes round once more
    if (out.length === 1) { const to = Math.min(b, a + 2 * BAR); out.push(part('tools', a, to, LOOP.slice(0, (to - a) / BAR), { gain: 1.14 })); a = to; }     // no act has brought the drums: they come in all the same
    const from = ((((a - loop) / BAR) % 4) + 4) % 4, n = (b - a) / BAR, heard = Array.from({ length: n }, (_, k) => LOOP[(from + k) % 4]), twice = n && heard.at(-1) === next; if (twice) heard.pop();
    if (heard.length) out.push(part('run', a, a + heard.length * BAR, heard, { from, lv: [.2, .8], gain: 1.3 })); if (twice) out.push(free(b - BAR, next));
  };
  for (const [i, s] of S.entries()) {
    const act = ACT[s.id]?.(s.t0, S[i + 1]); if (!act) continue;                                                       // plates, windows, a stamp: they happen while the loop goes round
    for (const p of act.bars) {
      const till = out.at(-1)?.b ?? 0; if (p.a < till - 1e-6) continue;                                      // two bars at once: the act that is on has the right of way, and what is dropped is only somebody's way there
      if (p.a > till) fill(till, p.a, p.chords?.[0]); out.push(p.chords ? p : free(p.a, p.next));
    }
    loop = act.loop ?? loop; late ||= !!act.late; if (act.lands != null) landings.push(act.lands);
  }
  return { plan: out.filter(p => p.plan).map(p => p.plan), written: out.filter(p => p.bar).map(p => p.bar), landings, chords: out.flatMap(p => p.chords) };
}
