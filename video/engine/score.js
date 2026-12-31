// The soundtrack is arranged from the scene list: each scene names a mood and may place cues, and the score fills in
// the rest, so any set of scenes of any length still gets a whole piece with an arc. 120 BPM, all synthesised.
//
// scene.mood   still | walk | groove | drive | build | peak | hush | lift | end   (default: groove)
// scene.cues   [{ at, kind: 'hit' | 'drop' | 'hush', to? }], times in seconds from the start of the scene
//              hit: impact and cymbal. drop: a riser climbs into it, then the full band. hush: only a lone pluck until `to`.
// scene.sfx    (studio, t0) => {} for sounds that sit on a picture: studio.key, tick, pop, whoosh, stamp, sparkle, ... (audio.js)
// film.score   { key: semitones up or down, minor: true | false, seed, lead: 'lead' | 'bell' | 'pluck' }
import { Studio } from './audio.js';
import { BEAT, BAR, hash } from './core.js';

const TRIADS = { i: [0, [12, 15, 19]], VI: [-4, [8, 12, 15]], III: [3, [10, 15, 19]], VII: [-2, [10, 14, 17]], iv: [5, [8, 12, 17]], V: [-5, [11, 14, 19]],
  I: [0, [12, 16, 19]], vi: [-3, [12, 16, 21]], IV: [5, [12, 17, 21]], V2: [-5, [11, 14, 19]] };
const PROG = {
  minor: { a: ['i', 'VI', 'III', 'VII'], still: ['i', 'VI'], tense: ['iv', 'V'], lift: ['VI', 'VII', 'i', 'III'] },
  major: { a: ['I', 'V2', 'vi', 'IV'], still: ['I', 'IV'], tense: ['IV', 'V2'], lift: ['IV', 'V2', 'vi', 'I'] },
};
const SCALE = { minor: [0, 3, 5, 7, 10], major: [0, 2, 4, 7, 9] };
// layers: pad, bright, arp, kick (beats per bar), hat (8 or 16), bass ('long' | 'eighth'), clap, shaker, lead, bell; g = overall, d = drums
const MOOD = {
  still: { g: 1.05, d: .8, prog: 'still', pad: .5, bright: 2200, bell: .7, heart: true },
  walk: { g: .9, d: .7, prog: 'a', pad: .44, bright: 1700, arp: .3, kick: 2, hat: 8, shaker: true },
  groove: { g: .84, d: .8, prog: 'a', pad: .38, bright: 1700, arp: .28, kick: 4, hat: 8, bass: 'long', shaker: true },
  drive: { g: .8, d: .85, prog: 'a', pad: .36, bright: 2000, arp: .26, kick: 4, hat: 16, bass: 'eighth', clap: true, shaker: true, lead: .34 },
  build: { g: .86, d: .8, prog: 'tense', pad: .46, bright: 2000, arp: .22, hat: 16, roll: true },
  peak: { g: .86, d: .9, prog: 'a', pad: .42, bright: 2600, arp: .24, kick: 4, hat: 16, bass: 'eighth', clap: true, shaker: true, lead: .44, crash: true },
  hush: { g: .7, d: .5, prog: 'still', pad: .4, bright: 1000, solo: true },
  lift: { g: 1.15, d: .74, prog: 'lift', pad: .56, bright: 3000, arp: .24, kick: 4, hat: 16, bass: 'eighth', clap: true, shaker: true, lead: .48, bell: .5, crash: true },
  end: { g: 1.05, d: .8, prog: 'still', pad: .38, bright: 900, arp: .12, heart: true },
};
const RHY = [1, 0, 1, 1, 0, 1, 0, 1];

/** the nearest sixteenth note, rather a little late than early: a sound that trails its picture by under a tenth of a second is not noticed */
export const onGrid = t => Math.max(0, Math.floor((t + .085) / (BEAT / 4) + 1e-6) * BEAT / 4);
/** The studio as scenes get it: notes are moved to the nearest one of the film's scale and heavy hits to the nearest sixteenth,
 *  so whatever a scene plays sounds like part of the piece. */
function inTune(s, root, scale) {
  const fit = m => { let best = m, gap = 99; for (let o = -5; o <= 8; o++) for (const k of scale) { const n = root + 12 * o + k, q = Math.abs(n - m); if (q < gap - 1e-9) { gap = q; best = n; } } return best; };
  const own = Object.create(s);
  for (const k of ['pluck', 'bell', 'pop', 'lead', 'bass', 'sub']) own[k] = (t, m, ...a) => s[k](t, fit(m ?? 72), ...a);
  own.pad = (t, ms, ...a) => s.pad(t, ms.map(fit), ...a); own.sparkle = (t, v = 1, base = 96) => s.sparkle(t, v, base, fit); own.chaching = (t, v = 1) => s.chaching(onGrid(t), v, fit);
  for (const k of ['impact', 'stamp', 'kick', 'snare', 'clap', 'crash']) own[k] = (t, ...a) => s[k](onGrid(t), ...a);
  return own;
}

export async function buildScore(D, duration, scenes, opt = {}) {
  const s = new Studio(duration), mode = opt.minor === false ? 'major' : 'minor', root = 45 + (opt.key || 0), scale = SCALE[mode];
  // the tune is this person's own day: one note per ninety minutes, higher when they were busier
  const hod = D.rhythm?.hod?.length === 24 ? D.rhythm.hod : [], mx = Math.max(...hod, 0);
  const deg = i => (mx > 0 ? Math.round(hod[Math.floor(i * 1.5)] / mx * 8) : 0) || Math.floor(hash(i, opt.seed || 3) * 6);
  const note = d => root + 12 + scale[d % 5] + 12 * Math.floor(d / 5), tune = Array.from({ length: 16 }, (_, i) => note(deg(i)));
  const cues = scenes.flatMap(x => (x.cues || []).map(c => ({ ...c, at: x.t0 + c.at, to: c.to != null ? x.t0 + c.to : null })));
  const hushes = cues.filter(c => c.kind === 'hush' && c.to > c.at).map(c => [c.at, c.to]), drops = cues.filter(c => c.kind === 'drop').map(c => c.at);
  const inHush = t => hushes.some(([a, b]) => t >= a - 1e-6 && t < b - 1e-6);
  const voice = (t, m, d, v) => (opt.lead === 'bell' ? s.bell(t, m + 12, v * 1.6, d * 3) : opt.lead === 'pluck' ? s.pluck(t, m, v * 1.5, d * 1.5) : s.lead(t, m, d, v));

  // One count runs through the whole film: bar 1 starts at 0 and no scene ever starts a new one. A scene only changes what is
  // played from its first beat on. Restarting the count at every cut would chop bars in half and sound out of step.
  const lastBar = Math.ceil(duration / BAR - 1e-6) - 1, onBeat = t => Math.round(t / BEAT) * BEAT, parts = [];
  scenes.forEach((x, n) => {
    const base = MOOD[x.mood] || MOOD.groove, last = n === scenes.length - 1, d = drops.find(t => t > x.t0 && t < x.t1), drop = d == null ? null : onBeat(d);
    const add = (a, b, M) => { if (b > a + 1e-6) parts.push({ a, b, M, last }); };
    if (drop == null) add(x.t0, x.t1, base); else { const up = Math.max(x.t0, drop - 2 * BAR); add(x.t0, up, base); add(up, drop, MOOD.build); add(drop, x.t1, MOOD.peak); }
    if (n && !last && base.kick && !inHush(x.t0)) s.crash(x.t0, .5);
    if (last) { s.kick(x.t0, .9, false); s.crash(x.t0, .8, 2.2); s.impact(x.t0, .4); }
    if (base.crash && !inHush(x.t0)) s.crash(x.t0, .8 * base.d * base.g);
    const end = parts[parts.length - 1].M; if (!last && base.kick === 4 && !inHush(x.t1 - BEAT)) for (let j = 0; j < 4; j++) s.snare(x.t1 - BEAT + j * BEAT / 4, (.25 + j * .1) * end.d * end.g);
  });
  for (let b = 0; b <= lastBar; b++) for (const { a, b: z, M, last } of parts) {
    const t = b * BAR, from = Math.max(t, a), to = Math.min(t + BAR, z); if (to < from + 1e-6) continue;
    const g = M.g, d = M.d * M.g, prog = PROG[mode][M.prog], [r, tri] = TRIADS[prog[(last ? lastBar - b : b) % prog.length]];   // the last bar of the film comes home
    const chord = tri.map(v => root + v), bassNote = root + r > 50 ? root + r - 12 : root + r;
    if (M.pad) s.pad(from, chord, Math.max(.4, Math.min(to, duration - .5) - from + .06), M.pad * g, M.bright);
    for (let e = 0; e < 8; e++) {
      const te = t + e * BEAT / 2, on = e % 2 === 0; if (te < from - 1e-6) continue; if (te > to - 1e-6 || te > duration - .05) break;
      if (inHush(te) || M.solo) { if (on) s.pluck(te, tune[(b * 4 + e / 2) % 16], .5 * g, .5, on ? -.2 : .2, .7); continue; }
      if (M.heart && e % 4 === 0) s.heartbeat(te, .8 * g);
      if (M.arp) s.pluck(te, chord[e % 3] + (e % 4 === 3 ? 12 : 0), M.arp * g, .3, on ? -.35 : .35);
      if (M.kick === 4 ? on : M.kick === 2 ? e % 4 === 0 : false) s.kick(te, .6 * d);
      if (M.hat === 8 && !on) s.hat(te, .5 * d, false, .2);
      if (M.hat === 16) { s.hat(te, (on ? .28 : .45) * d, false, .2); s.hat(te + BEAT / 4, .28 * d, false, -.1); }
      if (M.clap && (e === 2 || e === 6)) s.clap(te, .7 * d);
      if (M.shaker) s.shaker(te + BEAT / 4, .4 * d, -.3);
      if (M.bass === 'eighth') s.bass(te, bassNote + (e === 3 || e === 6 ? 12 : 0), BEAT / 2 * .9, .7 * g);
      if (M.bass === 'long' && e % 4 === 0) s.bass(te, bassNote, Math.min(BEAT * 1.8, to - te), .6 * g);
      if (M.lead && RHY[e]) voice(te, tune[(b * 8 + e) % 16], BEAT / 2 * .9, M.lead * g);
      if (M.bell && (e === 0 || e === 3 || e === 6)) s.bell(te, tune[(b * 3 + e / 3) % 16] + 12, M.bell * g, 1.2, e / 8 - .4);
      if (M.roll) for (let j = 0; j < 2; j++) s.snare(te + j * BEAT / 4, .1 + .4 * (te - a) / (z - a));
    }
  }
  const own = inTune(s, root, scale); for (const x of scenes) x.sfx?.(own, x.t0);
  for (const c of cues) {
    if (c.kind === 'hit') { own.impact(c.at, .5); own.crash(c.at, .5); }
    if (c.kind === 'drop') { const at = onGrid(c.at); s.riser(Math.max(0, at - 2 * BAR), at, .45); s.impact(at, .8); s.crash(at, 1); }
  }
  return s;
}
