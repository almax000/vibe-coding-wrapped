// A belt. Every pull request is a box on it; the lead jumps from one to the next, and what it has landed on gets its tick and goes in at the gate.
// Some are not good enough yet: a spring sends them back, together with whoever brought them. That is not the end of it: they get up, climb on again further back, and go in after all.
import { WIDE, CX, lay, PAL, E, P, TAU, clamp, lerp, hash, mix, rgba, glow, fmtInt } from '/engine/index.js';
import { FL, S8, S16, TICK, act, bump, dots, land, most, recordSfx, sparks, squash, tell, thud, trail } from '../base.js';
import { T, counted } from '../words.js';

const LEN = 5.5, X0 = CX, BT = FL - 158, BOX = 138, BW = 184, GAP = 272, GATE = lay(900, 1650), IN = lay(-108, -24), L0 = lay(-60, 60), LONG = GATE + 100 - L0, NUM = 0, BACK = 2, DAY = 99, RUN = 4, RED = '#ff4d6d', MINT = PAL.mint, INK = '#1a1f45', Y = FL + 74, UNIT = T.pulls;
const BRANCH = ['##....##', '##....##', '.#....#.', '.#...##.', '.#.###..', '.###....', '.#......', '##......', '##......'];
// when the lead lands: on the beat, twice a beat, and from RUN on four times
const HITS = [0, .5, 1, 1.5, 2, 2.5, 3, 3.25, 3.5, 3.75, ...Array.from({ length: 12 }, (_, k) => RUN + k * S16)], LAST = HITS.length - 1, FRIEND = 4, AGAIN = 9, LATER = [11, 14, 17, 20];

export function pulls(ctx) {
  const { D, agent, agents, lead, have, by } = ctx, Q = D.code?.prs; if (!have('code') || !(Q?.opened >= 20)) return null;
  const n = Q.opened, back = Q.rounds >= 5 ? Q.rounds : 0, day = D.days?.prs?.n > 1 ? D.days.prs : null, s1 = fmtInt(n), s2 = fmtInt(back);
  const rgb = c => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16)), far = c => Math.hypot(...rgb(c).map((v, i) => v - rgb(MINT)[i])) > 70, others = agents.filter(a => a.id !== lead.id && far(a.color)).map(a => a.color), who = k => (others.length ? others[k % others.length] : lead.color), sent = back ? [FRIEND, ...LATER] : [];
  const step = t => { if (t < 0) { const k = Math.floor(t / .5); return [k, t / .5 - k, .5]; } let k = 0; while (k < LAST && t >= HITS[k + 1]) k++; const gap = (HITS[k + 1] ?? LEN) - HITS[k]; return [k, clamp((t - HITS[k]) / gap), gap]; };
  const phase = t => { const [k, r, gap] = step(t); return k + (gap > .2 ? P(r, gap > .3 ? .2 : .08, gap > .3 ? .85 : .95, E.io3) : r); }, at = (i, t) => X0 + (phase(t) - i) * GAP;
  const pose = t => {
    const p = { x: X0, y: BT - BOX, w: 180, color: lead.color, state: 'happy', look: [.3, .6], glow: .5, rot: 0 }; if (t < 0) return p; const [k, r, gap] = step(Math.min(t, LEN)), up = sent.includes(k), j = k < LAST ? P(r, gap > .3 ? .16 : .04, 1) : 0, big = gap > .3 ? 92 : gap > .2 ? 58 : 24;
    p.y -= (up ? big * 1.3 : big) * 4 * j * (1 - j) - BOX * .15 * Math.max(0, thud(t, HITS[k], 14)); p.rot = (k % 2 ? 1 : -1) * .07 * bump(j); squash(p, .2 * thud(t, HITS[k], 14, 24) - .1 * bump(j)); p.look = [-.7 * bump(j) + .1, .7];
    if (up && r > .1) { p.state = 'wow'; p.look = [-1, .2]; } else if (back && t > BACK + .5 && t < BACK + 1) p.look = [-1, .9]; return p;
  };
  /** a box; ok: seconds since it got its tick, or below 0; red: 0..1 */
  const box = (g, x, y, w, h, ok, red = 0, sq = 0) => {
    g.save(); g.translate(x, y); g.scale(1 + sq * .7, 1 - sq); const done = ok >= 0, f = done ? Math.exp(-ok * 9) : 0, c = mix(done ? MINT : '#fff6df', done ? '#ffffff' : RED, done ? .8 * f : red), low = done ? '#1b9b7a' : '#c9b98f';
    g.fillStyle = low; g.fillRect(-w / 2, -h, w, h); g.fillStyle = c; g.fillRect(-w / 2, -h, w, h * .89); g.fillStyle = done ? '#b4f8e3' : '#ffffff'; g.fillRect(-w / 2, -h, w, h * .07);
    const u = w / 18.4, z = done ? 1 + .9 * Math.exp(-ok * 14) : 1; g.translate(0, -h * .46); g.scale(z, z); if (done) dots(g, TICK, -4 * u * 1.35, -3 * u * 1.35, u * 1.35, { '#': INK }); else dots(g, BRANCH, -4 * u, -4.5 * u, u, { '#': '#5b6cf0' }); g.restore();
  };
  /** somebody with a box of their own in front of them */
  const rider = (g, t, p, ok, red) => { act(g, agent, { glow: .35, ...p }, t, 11); g.save(); g.translate(p.x, p.y); g.rotate(p.rot || 0); g.scale(p.sx ?? 1, p.sy ?? 1); box(g, 0, 0, p.w * .52, p.w * .3, ok, red); g.restore(); };
  // sent back: where to, and how it gets there. The first one can be followed all the way; the later ones go right back to where the boxes come from
  const AIR = .46, HOP = BACK + .92, ON = .3, AX = X0 - lay(350, 470), spring = BACK + .05, friend = t => {
    const w = 186, c = who(0); if (t < spring) return { x: at(FRIEND, t), y: BT, w, color: c, state: t > BACK ? 'wow' : 'happy', look: [.5, -.9], sy: 1 - .3 * Math.max(0, thud(t, BACK, 9)), rot: 0 };
    const q = clamp((t - spring) / AIR), r = clamp((t - HOP) / ON), l = t - spring - AIR; if (r >= 1) { const p = { x: at(AGAIN, t), y: BT, w, color: c, state: 'happy', look: [.5, -.9], rot: 0 }; return squash(p, .22 * thud(t, HOP + ON, 12, 24) + .18 * Math.max(0, thud(t, HITS[AGAIN], 14))); }
    const p = { x: lerp(lerp(X0, AX, q), at(AGAIN, t), r), y: lerp(lerp(BT, Y, q), BT, r) - 330 * bump(q) * (1 - .3 * q) - 210 * bump(r), w, color: c, state: l < 0 ? 'wow' : 'happy', look: l < 0 ? [0, 0] : [.6, -.7], rot: q < 1 ? -TAU * E.out2(q) : .05 * Math.sin(l * 15) * clamp(l * 4) }; if (l >= 0) { squash(p, .24 * thud(t, spring + AIR, 11, 24)); if (r <= 0) p.arms = [[-1, -.72 - .16 * Math.sin(l * 15), 1.02, true]]; } return p;
  };
  const FLY = .62, flown = (k, t) => { const a = HITS[k] + .03, q = (t - a) / FLY; if (q < 0 || q >= 1) return null; return { x: lerp(X0, lay(-10, 100), q), y: lerp(BT, BT - 150, q) - (76 + 40 * hash(k, 3)) * bump(q), w: 170, color: who(k), state: 'wow', rot: -TAU * q * (1 + (k % 2)), q, k }; };
  return {
    id: 'pulls', peak: 4.65, enters: ['down', 'along'], leaves: ['along', 'up'], native: 'up', y: 0, in: { crew: { lead: pose(0) }, item: null }, out: d => ({ crew: { lead: { ...pose(d), y: BT - BOX, rot: 0, sx: 1, sy: 1, state: 'happy' } }, item: null }), claims: [{ say: s1, is: 'code.prs.opened' }, ...(back ? [{ say: s2, is: 'code.prs.rounds' }] : []), ...(day ? [{ say: fmtInt(day.n), is: 'days.prs.n' }] : [])],
    own: t => ({ lead: pose(t), item: null }),
    draw(g, t, d, own) {
      const [k] = step(Math.min(t, LEN)), ph = phase(Math.min(t, LEN)), fast = P(t, RUN - .4, RUN + .6), reds = back ? [BACK, ...LATER.map(q => HITS[q])].reduce((v, a) => Math.max(v, t >= a ? Math.exp(-(t - a) * 6) : 0), 0) : 0, jolt = 12 * (t >= DAY) * Math.exp(-(t - DAY) * 9) * Math.sin((t - DAY) * 66) + 5 * Math.max(0, thud(t, HITS[Math.max(0, k)], 20, 40)) * (t >= 0);
      g.save(); g.translate(0, jolt); glow(g, X0, BT - 120, 620, mix(PAL.gold, RED, reds), .1 + .14 * fast + .22 * reds);
      // the belt, on its legs
      g.fillStyle = '#1a2466'; for (let x = lay(136, 210); x < GATE; x += 288) { g.fillRect(x, BT + 40, 26, FL - BT - 40); g.fillStyle = '#26358f'; g.fillRect(x, BT + 40, 8, FL - BT - 40); g.fillStyle = '#1a2466'; } g.fillStyle = '#26358f'; g.fillRect(120, FL - 34, GATE - 120, 10);
      g.fillStyle = '#121b52'; g.fillRect(L0, BT, LONG, 50); g.fillStyle = mix('#7f90ff', PAL.gold, fast * .7); g.fillRect(L0, BT, LONG, 9); g.fillStyle = '#4053c4'; const TR = GAP / 4; for (let x = L0 + ((ph * GAP) % TR + TR) % TR; x < GATE + 40; x += TR) g.fillRect(x, BT + 21, 36, 13);
      // what is on it. The first box is the one the lead comes down on
      for (let i = Math.max(0, Math.floor(ph) - 4); i <= ph + 5; i++) {
        const x = X0 + (ph - i) * GAP; if (x < lay(-100, 78) || x > GATE + 104) continue; const mine = back && i === AGAIN, no = sent.includes(i), hit = HITS[i] ?? (i === LAST + 1 ? LEN : Infinity), done = t >= hit, since = done ? t - hit : -1, sq = done ? .16 * Math.max(0, thud(t, hit, 14)) : 0;
        if (mine) continue; if (no) { if (i === FRIEND ? t < spring : t < HITS[i] + .03) { if (i !== FRIEND) rider(g, t, { x, y: BT, w: 176, color: who(i), state: 'happy', look: [.5, -.9] }, -1, 0); continue; }
          const a = t - HITS[i], h = 74 * (1 + .75 * Math.exp(-a * 5) * Math.cos(a * 34)); g.strokeStyle = '#c3cbf2'; g.lineWidth = 10; g.lineJoin = 'miter'; g.beginPath(); for (let q = 0; q <= 6; q++) g.lineTo(x + (q & 1 ? 28 : -28), BT - h * q / 6); g.stroke(); g.fillStyle = RED; g.fillRect(x - 50, BT - h - 14, 100, 16); if (a < .5) glow(g, x, BT - 60, 170, RED, .7 * (1 - a / .5)); continue; }
        box(g, x, BT, BW, BOX, since, 0, sq); if (since >= 0 && since < .4) glow(g, x, BT - BOX / 2, 170, MINT, .5 * (1 - since / .4));
      }
      if (t >= 0 && k <= LAST && !sent.includes(k)) sparks(g, X0 + (ph - k) * GAP * .4, BT - BOX, t - HITS[k], Math.min(.36, 1), 10, 150, 90, MINT, 13, 0, Math.PI);
      // the gate they go in at, and the hatch they come out of
      const g0 = BT - BOX - 92, last = Math.max(0, ...HITS.slice(0, k + 1).map((h, i) => { const a = (GATE - 40 - (X0 + (ph - i) * GAP)); return a < 0 && a > -140 ? 1 - Math.abs(a + 70) / 70 : 0; })); if (last > 0) glow(g, GATE + 60, BT - 60, 300, MINT, .5 * last);
      g.fillStyle = mix('#0f3a4a', MINT, .25 * last); g.fillRect(GATE, g0, 200, FL - g0); g.fillStyle = MINT; g.fillRect(GATE, g0, 200, 16); g.fillRect(GATE, g0, 16, FL - g0); for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) { g.fillStyle = rgba('#b4f8e3', .12 + .5 * last * hash(r, c, k)); g.fillRect(GATE + 40 + c * 38, g0 + 44 + r * 36, 22, 20); }
      for (const q of back ? LATER : []) { const p = flown(q, t); if (!p) continue; trail(g, v => { const o = flown(q, HITS[q] + .03 + v * FLY); return o ? [o.x, o.y - 60] : [-99, -99]; }, p.q * .999, .3, RED, 7, 12); rider(g, t, { ...p, arms: [[1, .7, .9, true], [-1, -.7, .9, true]] }, -1, 1 - p.q); }
      const f = back ? friend(t) : null; if (f && at(FRIEND, t) > 40 && f.x < GATE + 104 && t < spring) rider(g, t, f, -1, t > BACK ? 1 : 0); if (f && t >= HOP + ON && f.x < GATE + 104) rider(g, t, f, t - HITS[AGAIN], 0);
      const near = LATER.reduce((v, q) => Math.max(v, thud(t, HITS[q] + .03 + FLY, 9, 24)), 0) * (back ? 1 : 0); g.fillStyle = '#1b2768'; g.fillRect(IN, g0 + 14 * near, 200, FL - g0); g.fillStyle = '#7f90ff'; g.fillRect(IN, g0 + 14 * near, 200, 16); g.fillRect(IN + 184, g0 + 14 * near, 16, FL - g0); for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) { g.fillStyle = rgba('#c3cbf2', .16 + .4 * near); g.fillRect(IN + 62 + c * 38, g0 + 44 + r * 36, 22, 20); }
      if (f && t >= spring && t < HOP + ON) { if (t < spring + AIR) trail(g, v => { const o = friend(spring + v * AIR); return [o.x, o.y - 60]; }, (t - spring) / AIR, .4, RED, 8, 13); rider(g, t, f, -1, 1 - P(t, spring + AIR, spring + AIR + .3)); sparks(g, AX, Y, t - spring - AIR, .4, 12, 150, 70, f.color, 13, 0, Math.PI); }
      if (own) act(g, agent, { ...pose(t), arms: t > 0 ? [[1, .6, .74 + .2 * Math.sin(t * 25), true], [-1, -.6, .74 - .2 * Math.sin(t * 25), true]] : [] }, t, 1);
      g.restore();
      // two numbers, one after the other in the same place: all of them, which comes down together with the lead, and how often one was sent back
      if (!WIDE) { if (t >= 0) tell(g, t, NUM, s1, ['', UNIT], { off: back ? BACK : d + .15 }); if (back) tell(g, t, BACK, s2, ['', counted(+s2, T.back)], { from: BACK, sc: RED, off: d + .15 }); }
      if (WIDE && t >= 0) land(g, Math.max(t, NUM), NUM, fmtInt(t < NUM ? Math.floor(n * clamp(t / NUM) ** 1.4) : n), UNIT, CX, 84, 180, { align: 'center', upx: 88, kick: t < NUM ? 0 : .26, off: back ? BACK : day ? DAY : null });
      if (WIDE && back) land(g, t, BACK, s2, counted(+s2, T.back), CX, 84, 180, { align: 'center', upx: 88, kick: .26, sc: RED, off: day ? DAY : null });
      if (day) most(g, t, DAY, day, CX, 84, 180, { align: 'center', unit: UNIT, upx: 88 });
      return { bloom: .5, flash: t >= DAY ? .16 * Math.exp(-(t - DAY) * 9) : t >= NUM ? .16 * Math.exp(-(t - NUM) * 9) : 0, flashColor: PAL.gold };
    },
    sfx(s, t0, d) {
      const UP = [69, 72, 76, 79, 81, 84, 88, 84, 86, 88], QUICK = [81, 84, 86, 88, 91, 88, 93, 91, 96, 93, 98, 100];
      HITS.forEach((a, k) => { if (sent.includes(k)) { s.pop(t0 + a, 52, 1, 0); s.pluck(t0 + a, 57, 1, .3, 0); s.pop(t0 + a + .06, 64, .8, -.2); s.pop(t0 + a + .12, 71, .7, -.4); s.whoosh(t0 + a + .04, .45, .5, false); return; } const m = k < 10 ? UP[k] : QUICK[Math.floor((k - 10) / 12 * 8) + k % 4], v = k < 7 ? 1 : k < 10 ? .85 : .58; s.stamp(t0 + a, .62 * v); s.bell(t0 + a, k < 4 ? m + 12 : m, 1.1 * v, .7, k % 2 ? .35 : -.35); s.pluck(t0 + a, m, .9 * v, .2, 0); s.pluck(t0 + a, m - 12, .8 * v, .18, k % 2 ? -.35 : .35); });
      s.stamp(t0 + NUM, NUM ? .9 : .5); s.impact(t0 + NUM, .7); s.sparkle(t0 + NUM + .03, .4, 81);
      if (back) { s.stamp(t0 + BACK, .9); s.stamp(t0 + spring + AIR, .5); s.pop(t0 + HOP, 72, .7, -.4); s.pluck(t0 + HOP + ON, 76, .6, .2, -.3); LATER.forEach((k, i) => HITS[k] + FLY < d && s.pop(t0 + HITS[k] + FLY, 60 + 3 * i, .6, -.7)); }
      if (day) { recordSfx(s, t0 + DAY, 1.2); s.impact(t0 + DAY, .6); } if (by.out === 'up') { s.pop(t0 + d, 57, 1, 0); s.pop(t0 + d + .08, 69, .9, 0); s.stamp(t0 + d + .16, .4); s.whoosh(t0 + d + .02, 1.3, .8, true); }
    },
  };
}
