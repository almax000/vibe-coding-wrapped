import { Studio, BEAT, BAR } from '/engine/index.js';
import { brass, sides, stab, swell, tom } from './sounds.js';

// The music. One tune, and one four-chord loop that runs from the first scene to the last; nothing changes key. The plan says which part of the song plays where (song.js makes it):
//   [{ role, a, b, from, gain }]  a and b in seconds, on bar lines; from: how many bars of the loop have gone by, so that it runs on across a cut; gain: louder or softer than that part usually is
// For a stretch where every bar is its own there is `written` instead: bars that are written out, see bars.js
const CH = { // bass root, triad
  Am: { r: 45, n: [57, 60, 64] }, F: { r: 41, n: [53, 57, 60] }, C: { r: 48, n: [55, 60, 64] }, G: { r: 43, n: [55, 59, 62] }, E7: { r: 40, n: [56, 59, 62] },
  Fhi: { r: 41, n: [60, 65, 69] }, Ghi: { r: 43, n: [62, 67, 71] }, Amhi: { r: 45, n: [64, 69, 72] }, Chi: { r: 48, n: [64, 67, 72] }, E7hi: { r: 40, n: [64, 68, 74] },
};
const VERSE = ['Am', 'F', 'C', 'G'], RHY = [1, 0, 1, 1, 0, 1, 0, 1];

function arrange(role, k, nb, lv = [0, 1], bar = k) {
  // v: how far a long part has come. It grows by the phrase of four bars, not by the scene
  const last = k === nb - 1, turn = bar % 4 === 3, ph = Math.floor(bar / 4), ph0 = Math.floor((bar - k) / 4), ph1 = Math.floor((bar - k + nb - 1) / 4), v = lv[0] + (lv[1] - lv[0]) * (ph1 > ph0 ? (ph - ph0) / (ph1 - ph0) : 1);
  switch (role) {
    case 'open': return { G: 1.15, D: 1.6, prog: ['Am', 'F'], pad: .5, padUp: 1, bright: 3000, heart: true, arp: k >= nb - 2 && nb > 2 ? .16 : 0, shaker: true, from: .5, motif: 1 };
    case 'tools': return k < 2       // the second bar has the bass as well: from the first second to the twelfth nobody comes in together with anybody else
      ? { G: 1.08, D: k ? .96 : .82, prog: VERSE, pad: .55, padUp: .7, bright: 2600, arp: .32, kick: 4, kickDuck: k > 0, hat: 8, bass: k ? 'long' : null, shaker: true, motif: .75 }
      : { G: 1.15, D: 1.06, prog: VERSE, pad: .46, padUp: .35, bright: 2200, arp: .3, kick: 4, hat: 8, bass: 'long', shaker: true, fill: last };
    case 'hours': return { G: .86, D: .87, prog: VERSE, pad: .38, padUp: .3, bright: 1500, arp: .3, kick: 4, hat: 8, bass: 'eighth', clap: k >= 1, shaker: true, fill: last };
    case 'build': return { G: .9, D: .9, prog: VERSE, pad: .4, padUp: .35, bright: 1700, arp: .26, arpUp: true, kick: 4, hat: 8, bass: 'eighth', clap: true, shaker: true };
    case 'drop': return { G: .86, D: .88, prog: VERSE, pad: .4, bright: 2200, arp: .24, arpUp: true, kick: 4, hat: 16, bass: 'eighth', clap: true, shaker: true, lead: .42, crash: k === 0, fill: last };
    // one long part instead of six short ones: everybody is there from its first bar, so that it never sounds thin; what grows is how loud they play, and the tune
    case 'run': return { G: .9 + .11 * v, D: .92 + .11 * v, prog: VERSE, pad: .43 + .06 * v, padUp: .42 + .12 * v, bright: 2100 + 700 * v, arp: .27, arpUp: true, kick: 4, hat: 16, openHat: v > .15, bass: 'eighth', even: true, clap: true, shaker: true, lead: .38 + .16 * v, leadUp: v > .6 ? .3 : 0, stab: v > .3 ? .12 + .16 * v : 0, crash: bar % 4 === 0 ? .5 : 0, fill: turn && !last };
    // the bar before everything goes off: nothing leaves and nothing gets quieter, the tune climbs, and then half a beat of breath
    case 'lift': return { G: 1, D: 1, prog: ['Ghi'], pad: .5, padUp: true, bright: 2800, arp: .26, arpUp: true, kick: 4, hat: 16, openHat: true, bass: 'climb', clap: true, roll: true, shaker: true, lead: 1, leadUp: .4, climb: [71, 72, 74, 76, 79, 81, 83, 83], breath: BEAT / 2 };
    // the smaller of the two climbs, before a name is given: again nothing leaves. It stops one step under the note the tune comes in on
    case 'climb': return { G: 1, D: 1, prog: ['G'], pad: .46, padUp: .5, bright: 2300, arp: .26, arpUp: true, kick: 4, hat: 16, bass: 'climb', clap: true, roll: true, shaker: true, lead: .62, climb: [62, 64, 67, 69, 71, 72, 74, 74], breath: BEAT / 2 };
    // the loudest there is, on the same four chords as everything before it. The tune comes back higher than the climb ended, all its notes inside one octave: at the top it must not fall
    case 'burst': return { G: 1.35, D: 1.12, prog: ['Amhi', 'Fhi', 'Chi', 'Ghi'], pad: .6, padUp: true, bright: 3000, arp: .24, arpUp: true, kick: 4, hat: 16, openHat: true, bass: 'eighth', clap: true, shaker: true, lead: .95, leadUp: 1.2, high: true, bell: true, stab: .9, crash: true, fill: last };
    // everybody still plays, but the tune is left to the windows that open
    case 'gather': return { G: 1.2, D: 1.08, prog: ['Amhi'], pad: .62, padUp: 1, bright: 3000, arp: .24, arpUp: true, kick: 4, hat: 16, openHat: true, bass: 'eighth', clap: true, shaker: true, stab: .6, lead: .8, leadUp: .8, high: true };
    // the question, and the bar that waits for the answer
    case 'ask': return { G: 1.16, D: .95, prog: ['Ghi'], pad: .6, padUp: true, bright: 2200, arp: .18, arpUp: true, kick: 4, hat: 8, bass: 'climb', clap: true, roll: true, shaker: true, stab: .5, breath: BEAT / 2 };
    case 'last': return { G: 1.15, prog: ['Chi'], pad: .55, padUp: true, bright: 2600, arp: .12, arpUp: true };
  }
  throw new Error('no part called ' + role);
}

/** how much of a part is told to the two ears separately: the tune, the chord and the echo of the arpeggio, a little apart in pitch. Kick, bass and the notes themselves stay in the middle, so on one loudspeaker nothing is missing */
const WIDE = { tools: 1, build: 1, climb: 1, drop: 1, hours: .8, riser: 1, run: 1.1, lift: 1, burst: 1, high: 1, liftA: 1, finale: 1, gather: 1, ask: .8 };

// which notes of the scale go with a chord, those of the chord itself first
const WITH = { Am: [[9, 0, 4], [2, 7]], F: [[5, 9, 0], [7, 2]], C: [[0, 4, 7], [2, 9]], G: [[7, 11, 2], [9, 4]], E7: [[4, 8, 11, 2], []] }, bare = c => c.split('/')[0].replace('hi', '');
/** the sounds of the scenes have pitches of their own, and a scene cannot know which chord it will meet: that depends on what was told before it. So each of their notes goes to the nearest one that is at home in the chord, and a line that climbs goes on climbing.
 * bars: [[from, to, role, chord]] in order */
export const fitter = bars => (t, m) => {
  let c = bars[0][3]; for (const b of bars) if (b[0] <= t + .02) c = b[3]; const [own, more] = WITH[bare(c)], is = (set, n) => set.includes(((n % 12) + 12) % 12); if (is(own, m) || is(more, m)) return m;
  return [-1, 1, -2, 2].map(d => [m + d, Math.abs(d) - (is(own, m + d) ? .5 : is(more, m + d) ? 0 : -9)]).sort((a, b) => a[1] - b[1])[0][0];
};
const tuned = (s, fit) => { const o = Object.create(s); o.fit = fit; for (const k of ['pluck', 'bell', 'pop']) o[k] = (t, m, ...a) => s[k](t, fit(t, m), ...a); o.sparkle = (t, v, base, f) => s.sparkle(t, v, base, f || (m => fit(t, m))); return o; };

/** one bar that is written out. ch: its chords, sharing the bar equally; 'G/B' has a B in the bass. The rows have a letter for every sixteenth: kick x X o, clap x, snare 1-9, hat x o O (open), bass r (root) o (octave) - (goes on), arp 0-5 (up the chord).
 * lead, bells, strings: [sixteenth, midi, how many sixteenths, level]; run: [sixteenth, midi, level]; toms: [sixteenth, midi, level, pan]; brass: [sixteenth, length, level]; g, d: how loud the notes and the drums are; to: the chords end there */
const LOW = { B: 47 };
function written(s, B, bars) {
  const S = BEAT / 4, t = B.t, names = B.ch.split(' '), n = names.length, name = q => names[Math.min(n - 1, Math.floor(q / 16 * n))], hi = x => CH[bare(x) + 'hi'], root = x => LOW[x.split('/')[1]] ?? hi(x).r, { g, d } = B, row = (r, q) => (r && r[q] && r[q] !== '.' && r[q] !== '-' ? r[q] : null), to = B.to ?? 16;
  names.forEach((x, i) => {
    const a = t + i * BAR / n, len = Math.min(BAR / n, t + to * S - a), c = hi(x); bars.push([a, a + BAR / n, 'written', x]);
    if (B.pad) { s.pad(a, c.n, len + .08, B.pad * g, B.bright); s.pad(a, c.n.map(m => m + 12), len + .08, B.pad * B.up * g, B.bright * 1.4); c.n.forEach((m, k) => sides(s, a, m + 12, len, .034 * (B.pad / .45) * g, { cut: B.bright * 1.3, a: .25, r: .2, spread: 13 - 3 * k })); }
  });
  for (let q = 0; q < 16; q++) {
    const te = t + q * S, c = hi(name(q)), pan = q % 4 ? .35 : -.35; let x;
    if ((x = row(B.kick, q))) s.kick(te, { x: .6, X: .85, o: .4 }[x] * d);
    if (row(B.clap, q)) { s.clap(te, .7 * d); for (const e of [-1, 1]) for (const f of [.017, .033]) s.shaker(te + f + .004 * e, .6 * d, .95 * e); }
    if ((x = row(B.snare, q))) s.snare(te, +x / 9 * .8 * d);
    if ((x = row(B.hat, q))) s.hat(te, { x: .38, o: .28, O: .55 }[x] * d, x === 'O', x === 'O' ? -.2 : q % 2 ? .25 : -.1);
    if (B.shake && q % 2 === 0) { s.shaker(te + S, .4 * d, -.7); s.shaker(te, .3 * d, .8); }
    if ((x = row(B.bass, q))) { let k = q + 1; while (k < 16 && B.bass[k] === '-') k++; const m = root(name(q)), short = k - q === 1 && row(B.bass, q + 1) == null; s.bass(te, m + (x === 'o' ? 12 : 0), (k - q + (short ? .8 : -.1)) * S, .7 * g * (m === 48 ? .74 : 1)); }
    if ((x = row(B.arp, q))) { const m = c.n[x % 3] + 12 * Math.floor(x / 3) + 12, v = (B.arpV ?? .24) * g; s.pluck(te, m, v, .3, pan); s.pluck(te + BEAT * .75, m + 12, v * .34, .24, -Math.sign(pan) * .95, 0); }
    if (B.stab && row(B.stab[0], q)) stab(s, te, [...c.n, c.n[0] + 12], B.stab[1] * g);
  }
  const at = q => t + q * S;
  for (const [q, m, len, v] of B.lead || []) { const dur = len * S; s.lead(at(q), m, dur, v * g); sides(s, at(q), m, dur, .075 * v * g, { cut: 2600, a: .012, r: .06, spread: 11 }); if (B.leadUp) s.lead(at(q), m + 12, dur, v * B.leadUp * g); if (B.leadLow) s.lead(at(q), m - 12, dur, v * B.leadLow * g); if (B.chime) s.bell(at(q), m + 12, B.chime * g, 1.1, q / 16 - .5); }
  for (const [q, m, len, v] of B.bells || []) { s.bell(at(q), m, .9 * v * g, .5 + len * S, q / 16 - .5); s.pluck(at(q), m, .8 * v * g, .3, .5 - q / 16); s.pluck(at(q), m - 12, .5 * v * g, .3, 0); }
  for (const [q, m, len, v] of B.strings || []) for (const [o, k] of [[0, 1], [12, .5]]) sides(s, at(q), m + o, len * S, .05 * v * k * g, { cut: 2400, a: .08, r: .2, spread: 12 });
  for (const [q, m, v] of B.run || []) { s.pluck(at(q), m, v * g, .2, .4 - q * .1); s.bell(at(q), m, .32 * v * g, .5, q * .1 - .4); }
  for (const [q, m, v, p] of B.toms || []) tom(s, at(q), m, v * d, p);
  for (const [q, len, v] of B.brass || []) { const c = hi(name(q)); brass(s, at(q), [c.n[0] - 12, ...c.n, c.n[0] + 12], len * S, v * g); }
  for (const [q, v] of B.crash || []) { s.crash(at(q), .9 * v * d); s.hat(at(q), .7 * d, true); }
  if (B.riser) s.riser(at(B.riser[0]), at(B.riser[1]), B.riser[2]); if (B.swell) swell(s, at(B.swell[0]), at(B.swell[1]), B.swell[2]);
}
/** The tune: two bars of eighths, and the first of them as five notes inside one octave. It is composed, and everybody gets it. It was the 24 hours of the person's day once, and whoever sleeps at night had one note, over and over, where the song is at its height */
const TUNE = [76, 74, 62, 60, 57, 57, 60, 64, 72, 74, 74, 74, 74, 74, 76, 74];
export const HOOK = TUNE.slice(0, 8).filter((_, e) => RHY[e]).map(m => 69 + (m - 69 + 120) % 12);

/** landings: seconds where a cut is marked by a kick, a crash and a light impact; the last one is the hardest */
export function score({ duration, plan, written: own = [], landings = [], scenes = [] }) {
  const s = new Studio(duration), tune = TUNE, bars = s.bars = [];
  for (const p of plan) {
    const nb = Math.max(1, Math.ceil((p.b - p.a) / BAR - 1e-3)); const br = arrange(p.role, nb - 1, nb).breath || 0; if (['lift', 'climb', 'gather', 'ask'].includes(p.role)) s.riser(p.a, p.b - br, br ? .5 : .45);
    for (let k = 0; k < nb; k++) {
      const t = p.a + k * BAR, A = arrange(p.role, k, nb, p.lv, (p.from || 0) + k), end = Math.min(p.b, t + BAR) - (k === nb - 1 ? br : 0), G = A.G * (p.gain || 1), Gd = (A.D ?? A.G) * (p.gain || 1), n0 = p.from || 0, c = CH[A.prog[(k + n0) % A.prog.length]];
      bars.push([t, end, p.role, A.prog[(k + n0) % A.prog.length]]); const ok = te => te >= t - 1e-6 && te < end - 1e-6, clip = (te, d) => Math.max(.05, Math.min(d, duration - te - .03));
      if (A.pad) { const d = end >= duration - 1e-3 ? Math.max(.3, duration - t - .55) : end - t + .08; s.pad(t, c.n, d, A.pad * G, A.bright); if (A.padUp) s.pad(t, c.n.map(m => m + 12), d, A.pad * (A.padUp === true ? .6 : A.padUp) * G, A.bright * 1.4); }
      if (A.crash) { s.crash(t, .9 * (A.crash === true ? 1 : A.crash) * Gd); s.hat(t, .7 * Gd, true); }
      // the same chord once more, one voice for each ear: this is what gives the band a room to stand in
      if (A.pad && WIDE[p.role]) { const d = end - t; c.n.forEach((m, i) => sides(s, t, m + 12, d, .034 * WIDE[p.role] * (A.pad / .45) * G, { cut: A.bright * 1.3, a: .25, r: .2, spread: 13 - 3 * i })); }
      for (let e = 0; e < 8; e++) {
        const te = t + e * BEAT / 2, on = e % 2 === 0, pan = e % 2 ? .35 : -.35; if (!ok(te)) continue;
        const late = te >= p.a + (A.from || 0) - 1e-6;
        if (A.motif && late && (e === 0 || e === 3 || e === 6)) s.bell(te, tune[(k * 3 + e / 3) % 16] + 12, A.motif * G, e === 6 ? .9 : 1.3, e / 8 - .4);
        if (A.heart && (e === 0 || e === 4)) s.heartbeat(te, .85 * G);
        if (A.arp) s.pluck(te, c.n[e % 3] + (e % 4 === 3 ? 12 : 0) + (A.arpUp ? 12 : 0), A.arp * G, .3, pan), WIDE[p.role] && ok(te + BEAT * .75) && s.pluck(te + BEAT * .75, c.n[e % 3] + (e % 4 === 3 ? 12 : 0) + 12, A.arp * .34 * WIDE[p.role] * G, .24, -Math.sign(pan) * .95, 0);
        if (A.kick === 4 && on) s.kick(te, .6 * Gd, A.kickDuck !== false);
        if (A.hat === 8 && !on) s.hat(te, .5 * Gd, false, .2);
        if (A.hat === 16) for (let j = 0; j < 2; j++) {
          const th = te + j * BEAT / 4; if (!ok(th)) continue; const roll = A.roll ? .45 + .55 * (th - p.a) / Math.max(.5, p.b - p.a) : 1;
          if (A.openHat && e === 7 && j === 0) s.hat(th, .55 * Gd, true, -.2); else s.hat(th, (on && !j ? .28 : !j ? .42 : .3) * Gd * roll, false, j ? .25 : -.1);
        }
        if (A.clap && (e === 2 || e === 6)) { s.clap(te, .7 * Gd); if (WIDE[p.role]) for (const q of [-1, 1]) for (const f of [.017, .033]) s.shaker(te + f + .004 * q, .6 * WIDE[p.role] * Gd, .95 * q); }
        if (A.shaker && late && ok(te + BEAT / 4)) { s.shaker(te + BEAT / 4, .4 * Gd, WIDE[p.role] ? -.7 : -.3); if (WIDE[p.role]) s.shaker(te, .3 * WIDE[p.role] * Gd, .8); }
        if (A.bass === 'eighth' || A.bass === 'climb') s.bass(te, c.r + (e === 3 || e === 6 || (A.bass === 'climb' && e > 3) ? 12 : 0), clip(te, BEAT / 2 * .9), .7 * G * (A.even && c.r === 48 ? .74 : 1)); // the bass of C lies highest and comes out louder than the other three: over a long stretch that would be a bump every eight seconds
        if (A.bass === 'long' && (e === 0 || e === 4)) s.bass(te, c.r, clip(te, BEAT * 1.8), .6 * G);
        if (A.bass === 'drone' && e === 0) s.bass(te, c.r, clip(te, end - te - .05), .5 * G);
        if (A.roll) { const sub = p.b - te > BAR + 1e-6 ? 1 : 2; for (let j = 0; j < sub; j++) { const q = te + j * BEAT / 2 / sub; if (ok(q)) s.snare(q, .14 + .5 * (q - p.a) / Math.max(.5, p.b - p.a)); } }
        if (A.stab && (e === 0 || e === 3 || e === 6)) stab(s, te, [...c.n, c.n[0] + 12], A.stab * G);
        if (A.lead && (RHY[e] || A.climb)) {
          const m0 = A.climb ? A.climb[e] : tune[((k + n0) * 8 + e) % 16], m = A.high ? 69 + (m0 - 69 + 120) % 12 : m0, dur = clip(te, BEAT / 2 * (A.climb || RHY[(e + 1) % 8] ? .9 : 1.8)); s.lead(te, m, dur, A.lead * G); if (WIDE[p.role]) sides(s, te, m, dur, .075 * WIDE[p.role] * A.lead * G, { cut: 2600, a: .012, r: .06, spread: 11 });
          if (A.leadUp) s.lead(te, m + 12, dur, A.lead * (A.leadUp === true ? .4 : A.leadUp) * G); if (A.bell) s.bell(te, m + 12, .55 * G, 1.1, e / 8 - .5);
        }
      }
      if (A.fill) for (let j = 0; j < 4; j++) { const tf = t + BAR - BEAT + j * BEAT / 4; if (ok(tf)) s.snare(tf, (.3 + j * .12) * Gd); }
    }
  }
  for (const B of own) written(s, B, bars); bars.sort((a, b) => a[0] - b[0]);
  landings.forEach((t, i) => { const end = i === landings.length - 1; s.kick(t, end ? 1 : .85, false); s.crash(t, end ? 1 : .75, end ? 2.4 : 1.6); s.hat(t, .8, true); s.impact(t, end ? .45 : .3); if (end) s.snare(t, .8); });
  const S = tuned(s, fitter(bars)); for (const x of scenes) x.sfx?.(S, x.t0);
  return s.render({ ceilingDb: -3 });
}
