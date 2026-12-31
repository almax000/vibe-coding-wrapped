// The bars that are written out, sixteenth by sixteenth: from the popcorn to the name, and the one at the top of the roller coaster. A pattern that comes round every eight seconds would be heard as just that,
// so here no bar is like another, and what the band does is what one sees. Every act has its own; song.js puts them in their places.
// It is still the same song: its chords, its tune (HOOK, five notes), its instruments, and the beat goes on under all of it. What changes is who has the tune, and where the bass is going:
//   the paper is printed   the band makes room, and the machine has the solo; when the last line is out, everybody is back on a bright chord
//   the tower              bass and tune climb one step with every second and are at the top when the number lands
//   the conveyor           the bass comes down again, step by step, and bounces; the tune belongs to the boxes
//   the day                the feet are the drum. The tune climbs slowly, over the one chord that is not in the loop, half a beat of nothing, and it bursts
//   the name               the tune once more, with everybody, each time from a step higher up
const SC = [0, 2, 3, 5, 7, 8, 10], dia = n => 57 + SC[((n % 7) + 7) % 7] + 12 * Math.floor(n / 7), deg = m => { for (let n = -14; n < 36; n++) if (dia(n) >= m) return n; return 0; };
// how far the hook is moved so that it stands on another chord as it stands on the first one
const ON = { Am: 0, F: -2, C: 2, G: -1 }, STEPS = [0, 4, 6, 10, 14], LONG = [3.6, 1.8, 3.6, 3.6, 1.8];

const FOUR = 'x...x...x...x...', BACK = '....x.......x...', ARP = '0.1.2.3.1.2.0.4.';
/** the bar in which the train comes to the edge: it runs along the top for three eighths, hangs there while only the chord is left, and falls, and the drums fall with it. What it lands on is the next bar */
export const overTheEdge = t => ({ t, ch: 'G', g: 1.2, d: 1.12, pad: .5, up: .55, bright: 2500, kick: 'x...x...........', clap: '....x...........', snare: '..1123..........', hat: 'oxoxox..........', bass: 'r.r.r.o.........', arp: '0.1.2.3.........', strings: [[6, 71, 10, .9], [6, 74, 10, .9]], toms: [[11, 57, .8, -.4], [12, 55, .85, -.2], [13, 52, .9, 0], [14, 50, .95, .2], [15, 47, 1, .4]], riser: [0, 16, .42], swell: [6, 16, 1.1] });

/** tune: the five notes of the hook, inside one octave, as score.js folds them. => for each act, by its id, its bars in order; t is the second it begins. The first one often begins before it: that is the way there */
export function barsOf(tune) {
  const D = tune.map(deg), hook = (n, v) => D.map((d, i) => [STEPS[i], dia(d + n), LONG[i], v]), start = (q, n, v) => D.slice(0, 3).map((d, i) => [q + STEPS[i], dia(d + n), i === 1 ? 1.8 : i ? 1.9 : 3.6, v]), climb = (root, v) => [0, 1, 2, 4].map((d, i) => [i * 4, dia(root + d), 3.7, v]);
  const HATS = 'oxxxoxxxoxxxoxOx', EIGHT = 'r.r.r.o.r.r.o.r.', PUSH = 'x.....x.....x...';
  const band = { g: 1.36, d: 1.14, pad: .6, up: .6, bright: 3000, kick: FOUR, clap: BACK, hat: HATS, shake: true, bass: EIGHT, arp: ARP };
  // it goes round once more, and somebody rolls into whatever comes
  const turn = (t, ch) => ({ ...band, t, ch, g: 1.2, d: 1.08, pad: .52, bright: 3000, bass: 'r.o.r.o.r.r.r.r.', hat: 'oxOxoxOxoxOxoxxx', snare: '............2345', lead: hook(ON[ch], .8), leadUp: .7, chime: .3, stab: ['..x...x...x.....', .7], swell: [8, 16, 1.1] });
  return {
    turn,
    receipt: t => [
      // the machine prints: a line on every eighth, then on every sixteenth. The band gives it two hits and a long note and otherwise only keeps the time, as one does for somebody who dances alone
      { t: t - 2, ch: 'G', g: 1.2, d: 1.04, pad: .5, up: .5, bright: 2800, kick: FOUR, hat: 'o.x.o.x.oxoxoxox', shake: true, bass: 'r..r..r.r..r..r.', arp: '0.1.2.3.1.2.3.4.', arpV: .17, strings: [[0, 74, 9, 1], [8, 79, 8, .8]], stab: ['x.......x.......', .62], crash: [[0, .45]], riser: [0, 16, .42], swell: [8, 16, 1] },
      // the last line is out
      { ...band, t, ch: 'C', lead: hook(ON.C, .95), leadUp: 1, chime: .55, stab: [PUSH, .8], crash: [[0, 1]] },
      // it is read. The tune goes up to the bells, and at the end somebody jumps
      { ...band, t: t + 2, ch: 'Am', g: 1.24, d: 1.06, pad: .56, bright: 3000, kick: 'x...x...x.......', clap: '....x...........', bells: hook(7, 1.25).slice(0, 4), strings: [[0, 69, 6, .9], [6, 72, 6, .9], [12, 76, 4, .8]], stab: ['x.....x.........', .42], toms: [[12, 57, .8, -.4], [13, 53, .85, -.15], [14, 50, .9, .15], [15, 45, 1, .4]] },
    ],
    tower: t => [
      // the fall, and the ground
      { ...band, t: t - 1, ch: 'F', g: 1.2, d: 1.06, pad: .52, bright: 2400, kick: '........X...x...', clap: '............x...', hat: '........oxxxoxOx', bass: 'r-------r.r.r.r.', arp: '........1.2.0.4.', run: [84, 81, 79, 77, 74, 72, 69, 67].map((m, i) => [i, m, 1.05 - .04 * i]), swell: [0, 8, 1.1], lead: start(8, ON.F, .82), leadUp: .5, stab: ['........x.......', .7], crash: [[8, .6]] },
      // floor by floor: F, G, A, B in the bass, C, D, E, F in the tune
      { ...band, t: t + 1, ch: 'G Am', g: 1.24, d: 1.08, pad: .54, bright: 3000, arp: '0120120120120120', arpV: .15, bass: 'r.r.r.r.r.r.r.r.', lead: [...start(0, ON.G, .86), ...start(8, ON.Am, .9)], leadUp: .85, chime: .35, stab: ['x.......x.......', .6] },
      // and the top
      { ...band, t: t + 3, ch: 'G/B C', g: 1.32, d: 1.12, pad: .58, bright: 2900, arp: '0120120120120120', arpV: .16, kick: 'x...x...X...x...', clap: '....x.......x...', snare: '1.1.2233........', bass: 'r.r.rrrrr.r.o.r.', lead: [...start(0, 1, .94), [8, 79, 3.7, 1], [12, 84, 8, 1]], leadUp: .55, chime: .4, stab: ['x.......x.......', .8], brass: [[8, 10, 1.1]], crash: [[8, 1]] },
    ],
    pulls: t => [
      // down again: C, B, A, G in the bass, bouncing
      { ...band, t: t - 2, ch: 'C', g: 1.12, d: 1.08, pad: .48, bright: 3000, hat: 'oxOxoxOxoxOxoxOx', bass: 'r.o.r.o.r.o.r.o.', arp: '..3...4...5...4.', arpV: .42, strings: [[4, 76, 5, .8], [9, 74, 7, .8]], stab: ['..x...x...x...x.', .7], toms: [[13, 53, .7, -.3], [14, 50, .8, 0], [15, 47, .9, .3]] },
      { ...band, t, ch: 'G/B', g: 1.12, d: 1.08, pad: .48, bright: 3000, hat: 'oxOxoxOxoxOxoxOx', bass: 'r.o.r.o.r.o.r.o.', arp: '..3...4...5...4.', arpV: .42, strings: [[0, 74, 16, .8]], stab: ['..x...x...x...x.', .78], crash: [[0, .5]] },
      // one is sent back: a hole of a beat, where it can be heard
      { ...band, t: t + 2, ch: 'Am', g: 1.24, d: 1.12, pad: .48, bright: 3000, hat: '....oxOxoxOxoxOx', bass: 'r.....o.r.o.r.o.', arp: '......4...5...4.', arpV: .42, strings: [[4, 72, 12, .8]], stab: ['......x...x...x.', .8] },
      turn(t + 4, 'G'),
    ],
    day: t => [
      // in the air, over the calendar. No kick until there are feet to make it
      { ...band, t: t - 1, ch: 'F', g: 1.2, d: 1, pad: .58, bright: 3000, kick: null, clap: null, hat: 'xoxoxoxoxoxoxoxo', bass: 'r-------r---r---', arp: '0.1.2.3.4.5.4.3.', arpV: .3, strings: [[0, 77, 8, 1], [8, 81, 8, 1]], crash: [[0, .8]] },
      { ...band, t: t + 1, ch: 'G', g: 1.12, d: .96, pad: .54, bright: 2300, kick: 'o...o...o...o...', hat: 'o.x.o.x.o.x.o.x.', bass: 'r--.r--.r--.r--.', arp: null, lead: climb(-1 + 7, .7), leadUp: .5, brass: [[0, 6, .9]] },
      { ...band, t: t + 3, ch: 'Am', g: 1.22, d: 1.04, pad: .56, bright: 2700, bass: 'r.r.r.r.r.r.r.r.', hat: 'oxoxoxoxoxoxoxox', snare: '........1.1.2.2.', arp: null, lead: climb(7, .82), leadUp: .6, brass: [[0, 6, 1.05]], stab: ['........x.......', .6] },
      { ...band, t: t + 5, to: 12, ch: 'E7', g: 1.32, d: 1.1, pad: .6, bright: 3300, kick: 'x...x.x.x.x.....', clap: '....x...........', snare: '2.3.3.4.4566....', hat: 'oxoxoxoxxxxx....', bass: 'r.r.r.r.rrrr....', arp: null, lead: [[0, 76, 3.7, .92], [4, 80, 3.7, .96], [8, 83, 3.8, 1]], leadUp: .6, brass: [[0, 11, 1.2]], riser: [0, 12, .5] },
    ],
    title: t => [
      // everybody has just come in, on the four chords as they always were (score.js, `burst`). Now the name: the tune from the third of F, from the third of G
      { ...band, t: t + 1, ch: 'F', g: 1.62, d: 1.36, pad: .62, up: 1, bright: 3300, arpV: .28, lead: hook(3, .95), leadUp: .5, leadLow: .7, chime: .5, stab: [PUSH, 1], brass: [[0, 15, 1.2]], crash: [[0, 1]] },
      { ...band, t: t + 3, ch: 'G', g: 1.62, d: 1.36, pad: .62, up: 1, bright: 3300, arpV: .28, lead: hook(4, .95), leadUp: .45, leadLow: .8, chime: .5, stab: [PUSH, 1], brass: [[0, 15, 1.2]], crash: [[0, 1]], snare: '............4567' },
    ],
  };
}
