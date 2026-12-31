// Sounds the studio does not have. They go into its queue like its own and are built just before they are heard
const HZ = m => 440 * 2 ** ((m - 69) / 12);
const add = (s, t, f) => { if (t < s.duration) s.queue.push([Math.max(0, t), f, []]); };          // f runs with `this` = the studio

/** a kernel going off: the knock on the lid, the skin tearing, and a note */
export const kernel = (s, t, m, v = 1, pan = 0) => { const midi = s.fit?.(t, m) ?? m; add(s, t, function () {
  const ac = this.ac, p = this._pan(Math.max(-1, Math.min(1, pan))), f = HZ(midi); p.connect(this.sfx); this._send(p, .16, .08);
  const o = ac.createOscillator(), g = ac.createGain(); o.frequency.setValueAtTime(f * .4, t); o.frequency.exponentialRampToValueAtTime(f * 1.1, t + .015); o.frequency.exponentialRampToValueAtTime(f * .92, t + .1); g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(.42 * v, t + .003); g.gain.exponentialRampToValueAtTime(.0001, t + .11); o.connect(g).connect(p); o.start(t); o.stop(t + .13);
  const n = this._noise(t, .05), ng = ac.createGain(), bp = ac.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 3400; bp.Q.value = .7; ng.gain.setValueAtTime(.6 * v, t); ng.gain.exponentialRampToValueAtTime(.0001, t + .03); n.connect(bp).connect(ng).connect(p);
  const k = ac.createOscillator(), kg = ac.createGain(); k.type = 'triangle'; k.frequency.setValueAtTime(360, t); k.frequency.exponentialRampToValueAtTime(130, t + .045); kg.gain.setValueAtTime(.4 * v, t); kg.gain.exponentialRampToValueAtTime(.0001, t + .07); k.connect(kg).connect(p); k.start(t); k.stop(t + .09);
}); };

/** all of them at once: a bottom that falls away, a blast that closes, a crack on top. The music makes room for a moment */
export const boom = (s, t, v = 1) => add(s, t, function () {
  const ac = this.ac, o = ac.createOscillator(), g = ac.createGain(); o.frequency.setValueAtTime(210, t); o.frequency.exponentialRampToValueAtTime(44, t + .26); g.gain.setValueAtTime(.8 * v, t); g.gain.setValueAtTime(.8 * v, t + .16); g.gain.exponentialRampToValueAtTime(.0001, t + 1.4); o.connect(g).connect(this.boomBus); o.start(t); o.stop(t + 1.4);
  const n = this._noise(t, 1.3), ng = ac.createGain(), lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.setValueAtTime(9000, t); lp.frequency.exponentialRampToValueAtTime(180, t + .95); ng.gain.setValueAtTime(1.05 * v, t); ng.gain.exponentialRampToValueAtTime(.0001, t + 1.3); n.connect(lp).connect(ng).connect(this.sfx); this._send(ng, .7);
  const c = this._noise(t, .1), cg = ac.createGain(), hp = ac.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 2000; cg.gain.setValueAtTime(.9 * v, t); cg.gain.exponentialRampToValueAtTime(.0001, t + .07); c.connect(hp).connect(cg).connect(this.sfx); this.duck(t, .8, .34);
});

/** one more push: a drum, a puff of air, and four kernels nearly together */
export const burst = (s, t, v, chord) => {
  add(s, t, function () {
    const ac = this.ac, o = ac.createOscillator(), g = ac.createGain(); o.frequency.setValueAtTime(230, t); o.frequency.exponentialRampToValueAtTime(64, t + .13); g.gain.setValueAtTime(.85 * v, t); g.gain.exponentialRampToValueAtTime(.0001, t + .3); o.connect(g).connect(this.boomBus); o.start(t); o.stop(t + .33);
    const n = this._noise(t, .24), ng = ac.createGain(), bp = ac.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = .5; bp.frequency.setValueAtTime(2600, t); bp.frequency.exponentialRampToValueAtTime(500, t + .2); ng.gain.setValueAtTime(.75 * v, t); ng.gain.exponentialRampToValueAtTime(.0001, t + .2); n.connect(bp).connect(ng).connect(this.sfx); this._send(ng, .3);
  });
  chord.forEach((m, i) => kernel(s, t + [0, .013, .029, .05][i], m + 12, v * (.6 - .07 * i), (i % 2 ? .6 : -.6)));
};

/** a chord struck short, by many voices at once */
export const stab = (s, t, notes, v = 1) => add(s, t, function () {
  const ac = this.ac, g = ac.createGain(), lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 1.4; lp.frequency.setValueAtTime(900, t); lp.frequency.linearRampToValueAtTime(5200, t + .02); lp.frequency.exponentialRampToValueAtTime(900, t + .26); g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(.075 * v, t + .006); g.gain.exponentialRampToValueAtTime(.0001, t + .3); lp.connect(g).connect(this.music); this._send(g, .35, .15);
  notes.forEach((m, i) => { for (const det of [-11, 6]) { const o = ac.createOscillator(), p = this._pan((i / Math.max(1, notes.length - 1) - .5) * 1.2); o.type = 'sawtooth'; o.frequency.value = HZ(m); o.detune.value = det; o.connect(p).connect(lp); o.start(t); o.stop(t + .32); } });
});

/** one note, twice: a voice for the left ear and one for the right, a little apart in pitch. They are never the same signal, so they open the room, and in mono they are only a richer note */
export function sides(s, t, midi, dur, v, { cut = 2400, a = .02, r = .1, spread = 12 } = {}) {
  add(s, t, function () {
    const ac = this.ac, f = 440 * 2 ** ((midi - 69) / 12); if (dur <= .02) return;
    for (const q of [-1, 1]) {
      const g = ac.createGain(), lp = ac.createBiquadFilter(), hp = ac.createBiquadFilter(), p = ac.createStereoPanner(); p.pan.value = q; lp.type = 'lowpass'; lp.frequency.value = cut; hp.type = 'highpass'; hp.frequency.value = 260;
      g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(v, t + Math.min(a, dur * .4)); g.gain.setValueAtTime(v, t + Math.max(Math.min(a, dur * .4), dur - .02)); g.gain.exponentialRampToValueAtTime(.0001, t + dur + r);
      for (const d of [q * spread, -q * spread * .37 + 3 * q]) { const o = ac.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f; o.detune.value = d; o.connect(lp); o.start(t + (q > 0 ? .004 : 0)); o.stop(t + dur + r + .05); }
      lp.connect(hp).connect(g).connect(p).connect(this.music); const e = ac.createGain(); e.gain.value = .25; g.connect(e).connect(this.rev);
    }
  });
}

/** a stroke of the pump: the knock of the landing, deeper the bigger the thing already is (size 0..1); the air that goes in; and a rubber note that bends up */
export const pump = (s, t, m, v = 1, size = 0, pan = 0) => { const midi = s.fit?.(t, m) ?? m; add(s, t, function () {
  const ac = this.ac, p = this._pan(pan), f = HZ(midi); p.connect(this.sfx); this._send(p, .2, .1);
  const o = ac.createOscillator(), g = ac.createGain(); o.type = 'triangle'; o.frequency.setValueAtTime(f * .6, t); o.frequency.exponentialRampToValueAtTime(f * 1.05, t + .05); o.frequency.exponentialRampToValueAtTime(f, t + .11); g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(.36 * v, t + .006); g.gain.exponentialRampToValueAtTime(.0001, t + .2 + .1 * size); o.connect(g).connect(p); o.start(t); o.stop(t + .34);
  const n = this._noise(t, .2), ng = ac.createGain(), bp = ac.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 1.1; bp.frequency.setValueAtTime(600, t); bp.frequency.exponentialRampToValueAtTime(3200, t + .13); ng.gain.setValueAtTime(.0001, t); ng.gain.linearRampToValueAtTime(.4 * v, t + .03); ng.gain.exponentialRampToValueAtTime(.0001, t + .17); n.connect(bp).connect(ng).connect(p);
  const k = ac.createOscillator(), kg = ac.createGain(), a = 240 - 80 * size, b = 78 - 26 * size; k.frequency.setValueAtTime(a, t); k.frequency.exponentialRampToValueAtTime(b, t + .1); kg.gain.setValueAtTime(.8 * v, t); kg.gain.exponentialRampToValueAtTime(.0001, t + .22 + .14 * size); k.connect(kg).connect(this.boomBus); k.start(t); k.stop(t + .4); this.duck(t, .16 * v, .14);
}); };

/** rubber that has no more to give: a thin note that climbs and shivers, and is cut off */
export const strain = (s, a, b, v = 1) => add(s, a, function () {
  const ac = this.ac, g = ac.createGain(), bp = ac.createBiquadFilter(), trem = ac.createOscillator(), tg = ac.createGain(), m = ac.createGain(); bp.type = 'bandpass'; bp.Q.value = 5; bp.frequency.setValueAtTime(700, a); bp.frequency.exponentialRampToValueAtTime(2600, b); g.gain.setValueAtTime(.0001, a); g.gain.exponentialRampToValueAtTime(.3 * v, b - .02); g.gain.linearRampToValueAtTime(.0001, b); trem.frequency.value = 27; tg.gain.value = .45; m.gain.value = .55; trem.connect(tg).connect(m.gain); trem.start(a); trem.stop(b + .02);
  for (const d of [-14, 9]) { const o = ac.createOscillator(); o.type = 'sawtooth'; o.detune.value = d; o.frequency.setValueAtTime(HZ(67), a); o.frequency.exponentialRampToValueAtTime(HZ(88), b); o.connect(bp); o.start(a); o.stop(b + .02); } bp.connect(m).connect(g).connect(this.sfx); this._send(g, .25);
});

/** somebody who comes down from high up */
export const whistle = (s, a, b, v = 1) => add(s, a, function () {
  const ac = this.ac, o = ac.createOscillator(), g = ac.createGain(); o.frequency.setValueAtTime(HZ(98), a); o.frequency.exponentialRampToValueAtTime(HZ(74), b); g.gain.setValueAtTime(.0001, a); g.gain.linearRampToValueAtTime(.13 * v, a + .05); g.gain.linearRampToValueAtTime(.2 * v, b - .02); g.gain.linearRampToValueAtTime(.0001, b); o.connect(g).connect(this.sfx); this._send(g, .3); o.start(a); o.stop(b + .02);
});

/** a drum with a pitch: for the way down and for the last steps before something lands */
export const tom = (s, t, midi, v = 1, pan = 0) => add(s, t, function () {
  const ac = this.ac, p = this._pan(pan), f = HZ(midi), o = ac.createOscillator(), g = ac.createGain(); p.connect(this.drums); this._send(p, .14); o.frequency.setValueAtTime(f * 1.9, t); o.frequency.exponentialRampToValueAtTime(f, t + .06); g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(.62 * v, t + .004); g.gain.exponentialRampToValueAtTime(.0001, t + .27); o.connect(g).connect(p); o.start(t); o.stop(t + .3);
  const k = ac.createOscillator(), kg = ac.createGain(); k.type = 'triangle'; k.frequency.setValueAtTime(f * 4, t); k.frequency.exponentialRampToValueAtTime(f * 2, t + .05); kg.gain.setValueAtTime(.2 * v, t); kg.gain.exponentialRampToValueAtTime(.0001, t + .09); k.connect(kg).connect(p); k.start(t); k.stop(t + .1);
  const n = this._noise(t, .04), ng = ac.createGain(), bp = ac.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 2600; bp.Q.value = .8; ng.gain.setValueAtTime(.2 * v, t); ng.gain.exponentialRampToValueAtTime(.0001, t + .03); n.connect(bp).connect(ng).connect(p);
});

/** a cymbal played backwards: it is loudest where the next thing begins, and ends there */
export const swell = (s, a, b, v = 1) => add(s, a, function () { const ac = this.ac, n = this._noise(a, b - a + .05), g = ac.createGain(), hp = ac.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 4200; g.gain.setValueAtTime(.0001, a); g.gain.exponentialRampToValueAtTime(.13 * v, b - .012); g.gain.linearRampToValueAtTime(.0001, b + .004); n.connect(hp).connect(g).connect(this.drums); this._send(g, .3); });

/** a chord that is blown: it opens, stands, and lets go. The same saws as the pad, but in front */
export const brass = (s, t, notes, dur, v = 1) => add(s, t, function () {
  const ac = this.ac, g = ac.createGain(), lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = .9; lp.frequency.setValueAtTime(420, t); lp.frequency.exponentialRampToValueAtTime(3400, t + .09); lp.frequency.exponentialRampToValueAtTime(1500, t + dur); g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(.062 * v, t + .03); g.gain.setValueAtTime(.062 * v, t + Math.max(.04, dur - .12)); g.gain.exponentialRampToValueAtTime(.0001, t + dur + .18); lp.connect(g).connect(this.music); this._send(g, .4);
  notes.forEach((m, i) => { for (const det of [-9, 7]) { const o = ac.createOscillator(), p = this._pan((i / Math.max(1, notes.length - 1) - .5) * 1.3); o.type = 'sawtooth'; o.frequency.value = HZ(m); o.detune.value = det; o.connect(p).connect(lp); o.start(t); o.stop(t + dur + .2); } });
});

/** a wooden hoof on boards. m: 0 the lower, 1 the higher of the two */
export const hoof = (s, t, m = 0, v = 1, pan = 0) => add(s, t, function () {
  const ac = this.ac, p = this._pan(pan), o = ac.createOscillator(), g = ac.createGain(), f = m ? 940 : 640; p.connect(this.sfx); this._send(p, .1); o.type = 'triangle'; o.frequency.setValueAtTime(f * 1.5, t); o.frequency.exponentialRampToValueAtTime(f, t + .012); g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(.2 * v, t + .002); g.gain.exponentialRampToValueAtTime(.0001, t + .055); o.connect(g).connect(p); o.start(t); o.stop(t + .07);
  const n = this._noise(t, .03), ng = ac.createGain(), bp = ac.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = f * 2.2; bp.Q.value = 1.6; ng.gain.setValueAtTime(.2 * v, t); ng.gain.exponentialRampToValueAtTime(.0001, t + .022); n.connect(bp).connect(ng).connect(p);
});

/** water thrown up by something heavy: a slap, a body of noise that closes slowly, and drops falling back */
export const splash = (s, t, v = 1) => add(s, t, function () {
  const ac = this.ac, n = this._noise(t, 1.5), g = ac.createGain(), lp = ac.createBiquadFilter(), hp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.setValueAtTime(7500, t); lp.frequency.exponentialRampToValueAtTime(900, t + 1.2); hp.type = 'highpass'; hp.frequency.value = 260; g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(.62 * v, t + .012); g.gain.exponentialRampToValueAtTime(.2 * v, t + .22); g.gain.exponentialRampToValueAtTime(.0001, t + 1.4); n.connect(hp).connect(lp).connect(g).connect(this.sfx); this._send(g, .22);
  for (let k = 0; k < 16; k++) { const at = t + .28 + 1.1 * ((k * 7919 % 97) / 97), o = ac.createOscillator(), q = ac.createGain(), p = this._pan(((k * 37 % 19) / 9 - 1) * .8), f = 900 + 1500 * ((k * 613 % 89) / 89); p.connect(this.sfx); o.frequency.setValueAtTime(f, at); o.frequency.exponentialRampToValueAtTime(f * 1.9, at + .04); q.gain.setValueAtTime(.0001, at); q.gain.linearRampToValueAtTime(.05 * v, at + .004); q.gain.exponentialRampToValueAtTime(.0001, at + .06); o.connect(q).connect(p); o.start(at); o.stop(at + .08); }
});
/** a fall: air that opens up as it gets quicker, and a note that slides down underneath it */
export const swoop = (s, a, b, v = 1) => add(s, a, function () {
  const ac = this.ac, n = this._noise(a, b - a + .05), g = ac.createGain(), bp = ac.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = .8; bp.frequency.setValueAtTime(420, a); bp.frequency.exponentialRampToValueAtTime(3600, b); g.gain.setValueAtTime(.0001, a); g.gain.exponentialRampToValueAtTime(.42 * v, b - .03); g.gain.exponentialRampToValueAtTime(.0001, b + .03); n.connect(bp).connect(g).connect(this.sfx);
  const o = ac.createOscillator(), q = ac.createGain(), lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 2200; o.type = 'triangle'; o.frequency.setValueAtTime(HZ(88), a); o.frequency.setValueAtTime(HZ(88), a + .12); o.frequency.exponentialRampToValueAtTime(HZ(52), b); q.gain.setValueAtTime(.0001, a); q.gain.linearRampToValueAtTime(.1 * v, a + .1); q.gain.linearRampToValueAtTime(.16 * v, b - .06); q.gain.exponentialRampToValueAtTime(.0001, b + .02); o.connect(lp).connect(q).connect(this.sfx); o.start(a); o.stop(b + .05);
});

/** a small cannon: a crack, a chest-high thump that falls away, and the air it throws out. The music steps back for a moment, so that it is heard as what it is */
export const shot = (s, t, v = 1, pan = 0) => add(s, t, function () {
  const ac = this.ac, p = this._pan(Math.max(-1, Math.min(1, pan))); p.connect(this.sfx); this._send(p, .22);
  const o = ac.createOscillator(), g = ac.createGain(); o.frequency.setValueAtTime(240, t); o.frequency.exponentialRampToValueAtTime(52, t + .11); g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(1.05 * v, t + .002); g.gain.exponentialRampToValueAtTime(.0001, t + .42); o.connect(g).connect(this.boomBus); o.start(t); o.stop(t + .45);
  const k = ac.createOscillator(), kg = ac.createGain(); k.type = 'triangle'; k.frequency.setValueAtTime(520, t); k.frequency.exponentialRampToValueAtTime(120, t + .07); kg.gain.setValueAtTime(.95 * v, t); kg.gain.exponentialRampToValueAtTime(.0001, t + .13); k.connect(kg).connect(p); k.start(t); k.stop(t + .15);
  const n = this._noise(t, .32), ng = ac.createGain(), lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.setValueAtTime(7600, t); lp.frequency.exponentialRampToValueAtTime(260, t + .26); ng.gain.setValueAtTime(1.4 * v, t); ng.gain.exponentialRampToValueAtTime(.0001, t + .3); n.connect(lp).connect(ng).connect(p);
  const c = this._noise(t, .04), cg = ac.createGain(), hp = ac.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 2600; cg.gain.setValueAtTime(1.1 * v, t); cg.gain.exponentialRampToValueAtTime(.0001, t + .03); c.connect(hp).connect(cg).connect(p); this.duck(t, Math.min(.75, .55 * v), .24);
});

/** something hard caught in a hand: a mallet on wood, with a note in it that belongs to the chord */
export const clack = (s, t, m, v = 1, pan = 0) => { const midi = s.fit?.(t, m) ?? m; add(s, t, function () {
  const ac = this.ac, p = this._pan(Math.max(-1, Math.min(1, pan))), f = HZ(midi); p.connect(this.sfx); this._send(p, .16, .06);
  const o = ac.createOscillator(), g = ac.createGain(); o.type = 'triangle'; o.frequency.setValueAtTime(f * 1.04, t); o.frequency.exponentialRampToValueAtTime(f, t + .02); g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(.95 * v, t + .002); g.gain.exponentialRampToValueAtTime(.0001, t + .19); o.connect(g).connect(p); o.start(t); o.stop(t + .21);
  const h = ac.createOscillator(), hg = ac.createGain(); h.frequency.value = f * 3.93; hg.gain.setValueAtTime(.42 * v, t); hg.gain.exponentialRampToValueAtTime(.0001, t + .05); h.connect(hg).connect(p); h.start(t); h.stop(t + .06);
  const n = this._noise(t, .04), ng = ac.createGain(), bp = ac.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 2300; bp.Q.value = .8; ng.gain.setValueAtTime(1.5 * v, t); ng.gain.exponentialRampToValueAtTime(.0001, t + .03); n.connect(bp).connect(ng).connect(p);
}); };

/** a sheet of paper pulled out of a slot (or, out = 0, pushed into one): it rustles on the way, up or down, and snaps at t */
export const paper = (s, t, v = 1, out = 1) => add(s, t - .14, function () {
  const ac = this.ac, a = Math.max(0, t - .14), n = this._noise(a, t - a + .02), g = ac.createGain(), bp = ac.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = .9; bp.frequency.setValueAtTime(out ? 2200 : 6400, a); bp.frequency.exponentialRampToValueAtTime(out ? 6400 : 2200, t); g.gain.setValueAtTime(.0001, a);
  for (let k = 0; k < 5; k++) { const q = a + (t - a) * (k + .5) / 5; g.gain.linearRampToValueAtTime((.3 + .12 * k) * v, q); g.gain.linearRampToValueAtTime(.1 * v, q + (t - a) * .09); } g.gain.linearRampToValueAtTime(.0001, t); n.connect(bp).connect(g).connect(this.sfx); this._send(g, .12);
  const c = this._noise(t, .09), cg = ac.createGain(), hp = ac.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 1900; cg.gain.setValueAtTime(.0001, t); cg.gain.linearRampToValueAtTime(1.5 * v, t + .002); cg.gain.exponentialRampToValueAtTime(.0001, t + .07); c.connect(hp).connect(cg).connect(this.sfx); this._send(cg, .14);
});
