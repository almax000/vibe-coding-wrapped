// Tiny offline synth studio (WebAudio OfflineAudioContext): everything is
// synthesised, so the film ships with no audio assets and no licences.
import { mulberry, BEAT } from './core.js';

export const mtof = m => 440 * Math.pow(2, (m - 69) / 12);

export class Studio {
  constructor(duration, sr = 48000) {
    this.sr = sr; this.duration = duration; this.queue = []; this.live = false;
    const ac = this.ac = new OfflineAudioContext(2, Math.ceil(sr * duration), sr);
    // master: no realtime compressor or clipper (they flattened the arc and added ~6 ms latency);
    // levelling happens offline in render(): measured loudness target plus a lookahead limiter.
    this.master = ac.createGain(); this.master.gain.value = .5;
    const air = ac.createBiquadFilter(); air.type = 'highshelf'; air.frequency.value = 7000; air.gain.value = 2.5;
    this.master.connect(air).connect(ac.destination);
    // buses
    this.music = ac.createGain(); this.duckG = ac.createGain(); this.music.connect(this.duckG).connect(this.master);
    this.drums = ac.createGain(); this.drums.connect(this.master);
    this.sfx = ac.createGain(); this.sfx.gain.value = .9; this.sfx.connect(this.master);
    // phone translation: bass and kick lose some sub (low shelf) and gain harmonics (parallel saturation),
    // so the groove still reads through a small speaker that rolls off below ~300 Hz.
    // pre-gains keep typical levels in tanh's soft region, so the harmonics follow the dynamics instead of flattening them
    this.bassBus = this._lowBus(this.music, 120, -5, 2.5, .9, 1.5);
    this.kickBus = this._lowBus(this.drums, 100, -4, 3, .5, .6);
    this.boomBus = this._lowBus(this.sfx, 100, -5, 3, .5, .6); // sub-heavy sfx (impact, stamp)
    // pads: one shared high-pass so chords stay out of the bass range
    this.padBus = ac.createGain(); const padHP = ac.createBiquadFilter(); padHP.type = 'highpass'; padHP.frequency.value = 150; padHP.Q.value = .7;
    this.padBus.connect(padHP).connect(this.music);
    // seeded noise
    const rnd = mulberry(20261219), n = sr * 2;
    this.noiseBuf = ac.createBuffer(1, n, sr); const d = this.noiseBuf.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = rnd() * 2 - 1;
    // reverb (generated impulse response)
    const irLen = Math.floor(sr * 2.8), ir = ac.createBuffer(2, irLen, sr);
    for (let ch = 0; ch < 2; ch++) { const x = ir.getChannelData(ch); for (let i = 0; i < irLen; i++) { const tt = i / irLen; x[i] = (rnd() * 2 - 1) * Math.pow(1 - tt, 3.2) * (i < 400 ? i / 400 : 1); } }
    this.rev = ac.createConvolver(); this.rev.buffer = ir;
    const revG = ac.createGain(); revG.gain.value = .5; const revHP = ac.createBiquadFilter(); revHP.type = 'highpass'; revHP.frequency.value = 260;
    this.rev.connect(revHP).connect(revG).connect(this.master);
    // tempo delay (dotted eighth)
    this.dly = ac.createDelay(2); this.dly.delayTime.value = BEAT * .75;
    const fb = ac.createGain(); fb.gain.value = .38; const dl = ac.createBiquadFilter(); dl.type = 'lowpass'; dl.frequency.value = 3200;
    this.dly.connect(dl).connect(fb).connect(this.dly); const dG = ac.createGain(); dG.gain.value = .32; dl.connect(dG).connect(this.master);
  }
  _shaper(drive) { const sh = this.ac.createWaveShaper(), c = new Float32Array(2048); for (let i = 0; i < 2048; i++) { const x = i / 1023.5 - 1; c[i] = Math.tanh(x * drive) / Math.tanh(drive); } sh.curve = c; sh.oversample = '4x'; return sh; }
  _lowBus(dest, shelfHz, shelfDb, drive, wet, preGain = 1) { // input -> low shelf -> dest, plus input -> HP -> tanh -> band-limit -> dest
    const ac = this.ac, inp = ac.createGain(), sh = ac.createBiquadFilter(); sh.type = 'lowshelf'; sh.frequency.value = shelfHz; sh.gain.value = shelfDb;
    inp.connect(sh).connect(dest);
    const hp = ac.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 70;
    const pre = ac.createGain(); pre.gain.value = preGain;
    const hp2 = ac.createBiquadFilter(); hp2.type = 'highpass'; hp2.frequency.value = 280; hp2.Q.value = .7;
    const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 3200;
    const g = ac.createGain(); g.gain.value = wet;
    inp.connect(hp).connect(pre).connect(this._shaper(drive)).connect(hp2).connect(lp).connect(g).connect(dest);
    return inp;
  }
  _env(g, t, a, d, peak, sus = 0, rel = .05, hold = 0) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(peak, t + a);
    if (hold) g.gain.setValueAtTime(peak, t + a + hold);
    g.gain.exponentialRampToValueAtTime(Math.max(.0001, sus * peak), t + a + hold + d);
    g.gain.exponentialRampToValueAtTime(.0001, t + a + hold + d + rel);
    return t + a + hold + d + rel;
  }
  _send(node, rev = 0, dly = 0) {
    if (rev) { const g = this.ac.createGain(); g.gain.value = rev; node.connect(g).connect(this.rev); }
    if (dly) { const g = this.ac.createGain(); g.gain.value = dly; node.connect(g).connect(this.dly); }
  }
  _pan(p) { const n = this.ac.createStereoPanner(); n.pan.value = p; return n; }
  _noise(t, dur) { const s = this.ac.createBufferSource(); s.buffer = this.noiseBuf; s.loop = true; s.start(t, (t * 0.731) % 1.7); s.stop(t + dur); return s; }

  duck(t, depth = .45, rel = .28) { const g = this.duckG.gain; g.setValueAtTime(1, Math.max(0, t - .005)); g.linearRampToValueAtTime(1 - depth, t + .01); g.linearRampToValueAtTime(1, t + rel); }
  kick(t, v = 1, duck = true) {
    const ac = this.ac, o = ac.createOscillator(), g = ac.createGain();
    o.frequency.setValueAtTime(150, t); o.frequency.exponentialRampToValueAtTime(46, t + .11);
    g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(1.0 * v, t + .004); g.gain.exponentialRampToValueAtTime(.0001, t + .36);
    o.connect(g).connect(this.kickBus); o.start(t); o.stop(t + .4);
    const c = this._noise(t, .02), cg = ac.createGain(); cg.gain.setValueAtTime(.25 * v, t); cg.gain.exponentialRampToValueAtTime(.0001, t + .015);
    const hp = ac.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 2500; c.connect(hp).connect(cg).connect(this.drums);
    // mid knock: what a phone speaker actually plays of the kick
    const k = ac.createOscillator(), kg = ac.createGain(); k.type = 'triangle'; k.frequency.setValueAtTime(330, t); k.frequency.exponentialRampToValueAtTime(140, t + .05);
    kg.gain.setValueAtTime(.0001, t); kg.gain.linearRampToValueAtTime(.32 * v, t + .002); kg.gain.exponentialRampToValueAtTime(.0001, t + .07);
    k.connect(kg).connect(this.drums); k.start(t); k.stop(t + .08);
    if (duck) this.duck(t);
  }
  crash(t, v = 1, dur = 1.6) { // airy cymbal wash for downbeats of a drop
    const n = this._noise(t, dur + .05), g = this.ac.createGain(), hp = this.ac.createBiquadFilter(), pk = this.ac.createBiquadFilter();
    hp.type = 'highpass'; hp.frequency.value = 5200; pk.type = 'peaking'; pk.frequency.value = 9500; pk.gain.value = 5; pk.Q.value = .8;
    g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(.2 * v, t + .004); g.gain.exponentialRampToValueAtTime(.0001, t + dur);
    n.connect(hp).connect(pk).connect(g).connect(this.drums); this._send(g, .35);
  }
  heartbeat(t, v = 1) { // soft thump used for the caret blink
    const ac = this.ac, o = ac.createOscillator(), g = ac.createGain();
    o.frequency.setValueAtTime(92, t); o.frequency.exponentialRampToValueAtTime(48, t + .14);
    g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(.7 * v, t + .008); g.gain.exponentialRampToValueAtTime(.0001, t + .3);
    o.connect(g).connect(this.kickBus); this._send(g, .25); o.start(t); o.stop(t + .35);
  }
  snare(t, v = 1) {
    const ac = this.ac, n = this._noise(t, .22), g = ac.createGain(), bp = ac.createBiquadFilter();
    bp.type = 'bandpass'; bp.frequency.value = 1900; bp.Q.value = .7;
    g.gain.setValueAtTime(.55 * v, t); g.gain.exponentialRampToValueAtTime(.0001, t + .19);
    n.connect(bp).connect(g).connect(this.drums); this._send(g, .22);
    const o = ac.createOscillator(), og = ac.createGain(); o.type = 'triangle'; o.frequency.setValueAtTime(240, t); o.frequency.exponentialRampToValueAtTime(150, t + .08);
    og.gain.setValueAtTime(.35 * v, t); og.gain.exponentialRampToValueAtTime(.0001, t + .1); o.connect(og).connect(this.drums); o.start(t); o.stop(t + .12);
  }
  clap(t, v = 1) {
    for (let k = 0; k < 3; k++) {
      const tt = t + k * .011, n = this._noise(tt, .12), g = this.ac.createGain(), bp = this.ac.createBiquadFilter();
      bp.type = 'bandpass'; bp.frequency.value = 1300; bp.Q.value = 1.1;
      g.gain.setValueAtTime(.34 * v, tt); g.gain.exponentialRampToValueAtTime(.0001, tt + (k === 2 ? .16 : .03));
      n.connect(bp).connect(g).connect(this.drums); if (k === 2) this._send(g, .3);
    }
  }
  hat(t, v = 1, open = false, pan = 0) {
    const n = this._noise(t, open ? .3 : .06), g = this.ac.createGain(), hp = this.ac.createBiquadFilter(), p = this._pan(pan);
    hp.type = 'highpass'; hp.frequency.value = 7800;
    g.gain.setValueAtTime(.16 * v, t); g.gain.exponentialRampToValueAtTime(.0001, t + (open ? .26 : .045));
    n.connect(hp).connect(g).connect(p).connect(this.drums);
  }
  shaker(t, v = 1, pan = 0) {
    const n = this._noise(t, .09), g = this.ac.createGain(), bp = this.ac.createBiquadFilter(), p = this._pan(pan);
    bp.type = 'bandpass'; bp.frequency.value = 5200; bp.Q.value = 1.4;
    g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(.09 * v, t + .025); g.gain.exponentialRampToValueAtTime(.0001, t + .08);
    n.connect(bp).connect(g).connect(p).connect(this.drums);
  }
  bass(t, midi, dur, v = 1) {
    const ac = this.ac, o = ac.createOscillator(), o2 = ac.createOscillator(), g = ac.createGain(), lp = ac.createBiquadFilter();
    o.type = 'sawtooth'; o2.type = 'sine'; o.frequency.value = mtof(midi); o2.frequency.value = mtof(midi - 12);
    const g2 = ac.createGain(); g2.gain.value = .4; // sub octave kept, but under the saw
    lp.type = 'lowpass'; lp.Q.value = 4; lp.frequency.setValueAtTime(1400, t); lp.frequency.exponentialRampToValueAtTime(320, t + Math.min(dur, .35));
    this._env(g, t, .008, dur * .7, .34 * v, .5, dur * .28);
    o.connect(lp); o2.connect(g2).connect(lp); lp.connect(g).connect(this.bassBus); o.start(t); o2.start(t); o.stop(t + dur + .1); o2.stop(t + dur + .1);
  }
  pad(t, midis, dur, v = 1, bright = 1400) {
    const ac = this.ac, g = ac.createGain(), lp = ac.createBiquadFilter();
    lp.type = 'lowpass'; lp.Q.value = .7; lp.frequency.setValueAtTime(bright * .5, t); lp.frequency.linearRampToValueAtTime(bright, t + dur * .5); lp.frequency.linearRampToValueAtTime(bright * .6, t + dur);
    g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(.085 * v, t + Math.min(.6, dur * .3)); g.gain.setValueAtTime(.085 * v, t + dur - .25); g.gain.linearRampToValueAtTime(.0001, t + dur + .5);
    midis.forEach((m, i) => { for (const det of [-9, 0, 8]) { const o = ac.createOscillator(); o.type = 'sawtooth'; o.frequency.value = mtof(m); o.detune.value = det + i * 2; const p = this._pan((i / Math.max(1, midis.length - 1) - .5) * 1.1 + det * .02); o.connect(p).connect(lp); o.start(t); o.stop(t + dur + .6); } });
    lp.connect(g).connect(this.padBus); this._send(g, .7);
  }
  pluck(t, midi, v = 1, dur = .32, pan = 0, dly = .5) {
    const ac = this.ac, o = ac.createOscillator(), o2 = ac.createOscillator(), g = ac.createGain(), lp = ac.createBiquadFilter(), p = this._pan(pan);
    o.type = 'triangle'; o2.type = 'square'; o.frequency.value = mtof(midi); o2.frequency.value = mtof(midi) * 2.003;
    const g2 = ac.createGain(); g2.gain.value = .18; o2.connect(g2).connect(lp);
    lp.type = 'lowpass'; lp.frequency.setValueAtTime(5200, t); lp.frequency.exponentialRampToValueAtTime(700, t + dur);
    this._env(g, t, .004, dur, .2 * v, .001, .05);
    o.connect(lp); lp.connect(g).connect(p).connect(this.music); this._send(g, .3, dly);
    o.start(t); o2.start(t); o.stop(t + dur + .1); o2.stop(t + dur + .1);
  }
  bell(t, midi, v = 1, dur = 1.6, pan = 0) { // 2-op FM
    const ac = this.ac, c = ac.createOscillator(), m = ac.createOscillator(), mg = ac.createGain(), g = ac.createGain(), p = this._pan(pan);
    const f = mtof(midi); c.frequency.value = f; m.frequency.value = f * 3.5;
    mg.gain.setValueAtTime(f * 2.2, t); mg.gain.exponentialRampToValueAtTime(f * .05, t + dur * .6);
    m.connect(mg).connect(c.frequency);
    this._env(g, t, .003, dur, .16 * v, .001, .1);
    c.connect(g).connect(p).connect(this.music); this._send(g, .55, .25);
    c.start(t); m.start(t); c.stop(t + dur + .2); m.stop(t + dur + .2);
  }
  lead(t, midi, dur, v = 1, glideFrom = null) {
    const ac = this.ac, o = ac.createOscillator(), o2 = ac.createOscillator(), g = ac.createGain(), lp = ac.createBiquadFilter();
    o.type = 'sawtooth'; o2.type = 'square'; const f = mtof(midi);
    if (glideFrom != null) { o.frequency.setValueAtTime(mtof(glideFrom), t); o.frequency.exponentialRampToValueAtTime(f, t + .06); } else o.frequency.value = f;
    o2.frequency.value = f * 1.005; lp.type = 'lowpass'; lp.Q.value = 2.5; lp.frequency.setValueAtTime(3800, t); lp.frequency.exponentialRampToValueAtTime(1500, t + dur);
    const vib = ac.createOscillator(), vg = ac.createGain(); vib.frequency.value = 5.5; vg.gain.value = f * .006; vib.connect(vg).connect(o.frequency); vib.start(t + .12); vib.stop(t + dur + .1);
    this._env(g, t, .012, dur * .8, .13 * v, .6, dur * .25);
    o.connect(lp); const g2 = ac.createGain(); g2.gain.value = .35; o2.connect(g2).connect(lp);
    lp.connect(g).connect(this.music); this._send(g, .35, .45);
    o.start(t); o2.start(t); o.stop(t + dur + .2); o2.stop(t + dur + .2);
  }
  sub(t, midi, dur, v = 1) { const o = this.ac.createOscillator(), g = this.ac.createGain(); o.frequency.value = mtof(midi); this._env(g, t, .02, dur, .4 * v, .7, .2); o.connect(g).connect(this.bassBus); o.start(t); o.stop(t + dur + .4); }

  // ----- sfx -----
  riser(t0, t1, v = 1) {
    const d = t1 - t0, n = this._noise(t0, d + .05), g = this.ac.createGain(), bp = this.ac.createBiquadFilter();
    bp.type = 'bandpass'; bp.Q.value = 1.6; bp.frequency.setValueAtTime(300, t0); bp.frequency.exponentialRampToValueAtTime(9000, t1);
    g.gain.setValueAtTime(.0001, t0); g.gain.exponentialRampToValueAtTime(.3 * v, t1); g.gain.linearRampToValueAtTime(.0001, t1 + .04);
    n.connect(bp).connect(g).connect(this.sfx); this._send(g, .4);
  }
  whoosh(t, dur = .45, v = 1, down = false, pan = 0) {
    const n = this._noise(t, dur + .05), g = this.ac.createGain(), bp = this.ac.createBiquadFilter(), p = this._pan(pan);
    bp.type = 'bandpass'; bp.Q.value = .9;
    const a = down ? 5200 : 350, b = down ? 300 : 5200;
    bp.frequency.setValueAtTime(a, t); bp.frequency.exponentialRampToValueAtTime(b, t + dur);
    g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(.3 * v, t + dur * .55); g.gain.exponentialRampToValueAtTime(.0001, t + dur);
    n.connect(bp).connect(g).connect(p).connect(this.sfx); this._send(g, .3);
  }
  impact(t, v = 1) {
    const ac = this.ac, o = ac.createOscillator(), g = ac.createGain(); o.frequency.setValueAtTime(110, t); o.frequency.exponentialRampToValueAtTime(30, t + .5);
    g.gain.setValueAtTime(.9 * v, t); g.gain.exponentialRampToValueAtTime(.0001, t + .9); o.connect(g).connect(this.boomBus); o.start(t); o.stop(t + 1);
    const n = this._noise(t, .5), ng = ac.createGain(), lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.setValueAtTime(4000, t); lp.frequency.exponentialRampToValueAtTime(200, t + .4);
    ng.gain.setValueAtTime(.4 * v, t); ng.gain.exponentialRampToValueAtTime(.0001, t + .45); n.connect(lp).connect(ng).connect(this.sfx); this._send(ng, .6);
    this.duck(t, v >= .4 ? .6 : .6 * Math.max(0, (v - .2) / .2), .5); // light impacts (the hook cuts) only dent the music
  }
  key(t, v = 1, pan = 0, seed = 0) { // mechanical key click
    const n = this._noise(t, .03), g = this.ac.createGain(), bp = this.ac.createBiquadFilter(), p = this._pan(pan);
    bp.type = 'bandpass'; bp.frequency.value = 2400 + (seed % 7) * 260; bp.Q.value = 2.2;
    g.gain.setValueAtTime(.3 * v, t); g.gain.exponentialRampToValueAtTime(.0001, t + .022);
    n.connect(bp).connect(g).connect(p).connect(this.sfx);
    const o = this.ac.createOscillator(), og = this.ac.createGain(); o.frequency.value = 170 + (seed % 5) * 14; og.gain.setValueAtTime(.12 * v, t); og.gain.exponentialRampToValueAtTime(.0001, t + .04); o.connect(og).connect(p); o.start(t); o.stop(t + .05);
  }
  pop(t, midi = 72, v = 1, pan = 0) {
    const o = this.ac.createOscillator(), g = this.ac.createGain(), p = this._pan(pan), f = mtof(midi);
    o.frequency.setValueAtTime(f * .6, t); o.frequency.exponentialRampToValueAtTime(f, t + .03);
    g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(.22 * v, t + .005); g.gain.exponentialRampToValueAtTime(.0001, t + .11);
    o.connect(g).connect(p).connect(this.sfx); this._send(g, .2, .15); o.start(t); o.stop(t + .14);
  }
  tick(t, v = 1, hi = false) { const o = this.ac.createOscillator(), g = this.ac.createGain(); o.type = 'square'; o.frequency.value = hi ? 2100 : 1400; g.gain.setValueAtTime(.07 * v, t); g.gain.exponentialRampToValueAtTime(.0001, t + .018); o.connect(g).connect(this.sfx); o.start(t); o.stop(t + .03); }
  chaching(t, v = 1, fit = m => m) { [88, 93, 100].forEach((m, i) => this.bell(t + i * .055, fit(m), .9 * v, .9)); const n = this._noise(t, .08), g = this.ac.createGain(), hp = this.ac.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 5000; g.gain.setValueAtTime(.2 * v, t); g.gain.exponentialRampToValueAtTime(.0001, t + .07); n.connect(hp).connect(g).connect(this.sfx); }
  printer(t, dur, v = 1) { // receipt printer chatter
    const step = .034; for (let k = 0; k * step < dur; k++) { const tt = t + k * step, n = this._noise(tt, .02), g = this.ac.createGain(), bp = this.ac.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1500 + (k % 3) * 500; bp.Q.value = 3; g.gain.setValueAtTime(.12 * v, tt); g.gain.exponentialRampToValueAtTime(.0001, tt + .018); n.connect(bp).connect(g).connect(this.sfx); }
    const o = this.ac.createOscillator(), og = this.ac.createGain(); o.type = 'sawtooth'; o.frequency.value = 96; og.gain.setValueAtTime(.0001, t); og.gain.linearRampToValueAtTime(.05 * v, t + .05); og.gain.setValueAtTime(.05 * v, t + dur - .05); og.gain.linearRampToValueAtTime(.0001, t + dur); const lp = this.ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 500; o.connect(lp).connect(og).connect(this.sfx); o.start(t); o.stop(t + dur + .05);
  }
  stamp(t, v = 1) { this.impact(t, .55 * v); const n = this._noise(t, .06), g = this.ac.createGain(); g.gain.setValueAtTime(.5 * v, t); g.gain.exponentialRampToValueAtTime(.0001, t + .05); n.connect(g).connect(this.sfx); }
  sparkle(t, v = 1, base = 96, fit = m => m) { for (let k = 0; k < 6; k++) this.bell(t + k * .045, fit(base + [0, 4, 7, 12, 16, 19][k]), .35 * v, .5, (k / 5 - .5) * 1.4); }
  flip(t, v = 1) { this.whoosh(t, .16, .7 * v); this.tick(t + .15, 1.2 * v); }
  tape(t, dur = .5, v = 1) { // tape-stop style downward blip for jokes
    const o = this.ac.createOscillator(), g = this.ac.createGain(); o.type = 'sawtooth'; o.frequency.setValueAtTime(420, t); o.frequency.exponentialRampToValueAtTime(40, t + dur);
    const lp = this.ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1200; g.gain.setValueAtTime(.16 * v, t); g.gain.linearRampToValueAtTime(.0001, t + dur); o.connect(lp).connect(g).connect(this.sfx); o.start(t); o.stop(t + dur + .05);
  }

  // ITU-R BS.1770 integrated loudness (K-weighting, 400 ms blocks, 75 % overlap, -70 LUFS absolute and -10 LU relative gates).
  static loudness(L, R, sr) {
    const kw = (() => { // K-weighting biquads for any sample rate (high shelf + RLB high-pass)
      let f0 = 1681.974450955533, G = 3.999843853973347, Q = .7071752369554196, K = Math.tan(Math.PI * f0 / sr);
      const Vh = Math.pow(10, G / 20), Vb = Math.pow(Vh, .4996667741545416), a0 = 1 + K / Q + K * K;
      const s1 = { b: [(Vh + Vb * K / Q + K * K) / a0, 2 * (K * K - Vh) / a0, (Vh - Vb * K / Q + K * K) / a0], a: [2 * (K * K - 1) / a0, (1 - K / Q + K * K) / a0] };
      f0 = 38.13547087602444; Q = .5003270373238773; K = Math.tan(Math.PI * f0 / sr);
      const d = 1 + K / Q + K * K; const s2 = { b: [1, -2, 1], a: [2 * (K * K - 1) / d, (1 - K / Q + K * K) / d] };
      return [s1, s2];
    })();
    const filt = x => { let y = x; for (const { b, a } of kw) { const o = new Float32Array(y.length); let x1 = 0, x2 = 0, y1 = 0, y2 = 0; for (let i = 0; i < y.length; i++) { const v = y[i], r = b[0] * v + b[1] * x1 + b[2] * x2 - a[0] * y1 - a[1] * y2; o[i] = r; x2 = x1; x1 = v; y2 = y1; y1 = r; } y = o; } return y; };
    const kl = filt(L), kr = filt(R), blk = Math.round(sr * .4), hop = Math.round(sr * .1), ms = [];
    const cl = new Float64Array(L.length + 1), cr = new Float64Array(L.length + 1);
    for (let i = 0; i < L.length; i++) { cl[i + 1] = cl[i] + kl[i] * kl[i]; cr[i + 1] = cr[i] + kr[i] * kr[i]; }
    for (let s = 0; s + blk <= L.length; s += hop) ms.push((cl[s + blk] - cl[s] + cr[s + blk] - cr[s]) / blk);
    const lu = m => -0.691 + 10 * Math.log10(m), mean = a => a.reduce((x, y) => x + y, 0) / Math.max(1, a.length);
    const abs = ms.filter(m => m > 0 && lu(m) > -70); if (!abs.length) return -Infinity;
    const rel = lu(mean(abs)) - 10, g = abs.filter(m => lu(m) > rel);
    return lu(mean(g));
  }
  // Linked stereo lookahead limiter on a true-peak estimate (4x windowed-sinc oversampling), ceiling in linear units.
  static limit(L, R, sr, ceil, gain) {
    const n = L.length, W = Math.round(sr * .0015), rel = 1 - Math.exp(-1 / (sr * .05)), req = new Float32Array(n), T = 8;
    const ph = [.25, .5, .75].map(f => { const h = []; for (let j = -T + 1; j <= T; j++) { const x = j - f, w = .5 + .5 * Math.cos(Math.PI * x / (T + .5)); h.push((Math.abs(x) < 1e-9 ? 1 : Math.sin(Math.PI * x) / (Math.PI * x)) * w); } return h; });
    const pk = (x, i) => { let m = Math.abs(x[i]); if (m * 2.2 * gain < ceil) return m; // far below the ceiling: inter-sample overs cannot reach it
      for (const h of ph) { let v = 0; for (let j = 0; j < 2 * T; j++) { const k = i + j - T + 1; if (k >= 0 && k < n) v += x[k] * h[j]; } if (Math.abs(v) > m) m = Math.abs(v); } return m; };
    for (let i = 0; i < n; i++) { const p = Math.max(pk(L, i), pk(R, i)) * gain; req[i] = p > ceil ? ceil / p : 1; }
    const mn = new Float32Array(n), dq = []; let h = 0; // sliding minimum over [i, i+W]
    for (let i = n - 1; i >= 0; i--) { while (dq.length > h && req[dq[dq.length - 1]] >= req[i]) dq.pop(); dq.push(i); while (dq[h] > i + W) h++; mn[i] = req[dq[h]]; }
    const env = new Float32Array(n); let e = 1;
    for (let i = 0; i < n; i++) { e = mn[i] < e ? mn[i] : e + (mn[i] - e) * rel; env[i] = e; }
    // moving average of env over [i-W, i] (env before 0 counts as 1): the gain ramps down over the lookahead instead of
    // stepping, and still covers every peak because env already sits at or below a peak's need W samples ahead of it
    const oL = new Float32Array(n), oR = new Float32Array(n); let acc = W + 1, prev = 1, minG = 1, over3 = 0, maxStep = 0;
    for (let i = 0; i < n; i++) { acc += env[i] - (i > W ? env[i - W - 1] : 1); const gr = Math.min(1, acc / (W + 1)), gg = gr * gain;
      if (gr < minG) minG = gr; if (gr < .708) over3++; if (prev - gr > maxStep) maxStep = prev - gr; prev = gr;
      oL[i] = Math.max(-ceil, Math.min(ceil, L[i] * gg)); oR[i] = Math.max(-ceil, Math.min(ceil, R[i] * gg)); }
    const out = [oL, oR]; out.stats = { maxGrDb: -20 * Math.log10(minG), over3dB: over3 / n, maxStepDb: -20 * Math.log10(1 - maxStep) };
    return out;
  }
  // Sounds are queued and only built shortly before they are heard: a graph holding a whole film's notes at once is
  // computed in full at every moment and takes ten times as long.
  _play() {
    const ac = this.ac, STEP = 2, q = this.queue.sort((a, b) => a[0] - b[0]); let i = 0;
    const flush = until => { this.live = true; try { while (i < q.length && q[i][0] < until) { const [, f, args] = q[i++]; f.apply(this, args); } } finally { this.live = false; } };
    flush(STEP); let failed = null;
    for (let t = STEP; t < this.duration; t += STEP) ac.suspend(t - .25).then(() => { try { flush(t + STEP); } catch (e) { failed ??= e; } ac.resume(); });
    return ac.startRendering().then(b => { if (failed) throw failed; return b; });
  }
  // render({ lufs, ceilingDb, gainDb }): gainDb fixes the gain instead of measuring (for stems at the full mix's gain).
  async render({ lufs = -14, ceilingDb = -4.5, gainDb = null } = {}) {
    const buf = await this._play(), n = buf.length, sr = this.sr;
    let L = buf.getChannelData(0), R = buf.getChannelData(1);
    // mastering: gain to a measured integrated loudness, then a lookahead limiter; repeat because limiting costs loudness
    const ceil = Math.pow(10, ceilingDb / 20), raw = Studio.loudness(L, R, sr);
    const fixed = typeof gainDb === 'number';
    let gain = fixed ? Math.pow(10, gainDb / 20) : isFinite(raw) ? Math.pow(10, (lufs - raw) / 20) : 1, out = [L, R], got = raw;
    if (fixed) { out = Studio.limit(L, R, sr, ceil, gain); got = Studio.loudness(out[0], out[1], sr); }
    for (let pass = 0; pass < 4 && isFinite(raw) && !fixed; pass++) {
      out = Studio.limit(L, R, sr, ceil, gain); got = Studio.loudness(out[0], out[1], sr);
      if (Math.abs(got - lufs) < .15) break;
      gain *= Math.pow(10, (lufs - got) / 20);
    }
    [L, R] = out;
    const fade = Math.round(sr * .03); for (let i = 0; i < fade; i++) { const f = i / fade; L[n - 1 - i] *= f; R[n - 1 - i] *= f; }
    this.mastering = { rawLufs: raw, lufs: got, gainDb: 20 * Math.log10(gain), ceilingDb, limiter: out.stats };
    const k = 1;
    const dv = new DataView(new ArrayBuffer(44 + n * 4));
    const ws = (o, s) => { for (let i = 0; i < s.length; i++) dv.setUint8(o + i, s.charCodeAt(i)); };
    ws(0, 'RIFF'); dv.setUint32(4, 36 + n * 4, true); ws(8, 'WAVEfmt '); dv.setUint32(16, 16, true); dv.setUint16(20, 1, true); dv.setUint16(22, 2, true);
    dv.setUint32(24, sr, true); dv.setUint32(28, sr * 4, true); dv.setUint16(32, 4, true); dv.setUint16(34, 16, true); ws(36, 'data'); dv.setUint32(40, n * 4, true);
    for (let i = 0; i < n; i++) { dv.setInt16(44 + i * 4, Math.max(-1, Math.min(1, L[i] * k)) * 32767, true); dv.setInt16(46 + i * 4, Math.max(-1, Math.min(1, R[i] * k)) * 32767, true); }
    const u8 = new Uint8Array(dv.buffer); let s = '';
    for (let i = 0; i < u8.length; i += 32768) s += String.fromCharCode.apply(null, u8.subarray(i, i + 32768));
    return btoa(s);
  }
}
// every sound takes its start time first; one placed a hair before the film begins starts with it
for (const k of ['duck', 'kick', 'crash', 'heartbeat', 'snare', 'clap', 'hat', 'shaker', 'bass', 'pad', 'pluck', 'bell', 'lead', 'sub', 'riser', 'whoosh', 'impact', 'key', 'pop', 'tick', 'chaching', 'printer', 'stamp', 'sparkle', 'flip', 'tape']) {
  const f = Studio.prototype[k];
  Studio.prototype[k] = function (t, ...a) { if (!(t < this.duration)) return; t = Math.max(0, t); if (this.live) f.call(this, t, ...a); else this.queue.push([t, f, [t, ...a]]); };
}
