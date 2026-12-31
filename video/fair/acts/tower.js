// One tower. Every month is a storey, and every commit is a window in it. The storeys come in from the left and from the right under the lead's feet,
// thin ones at first; the camera has to run to keep up. With the last one it falls back, and there is the whole of it.
import { WIDE as LAND, W, H, CX, lay, PAL, E, P, F, clamp, lerp, hash, mix, rgba, glow, fmtInt, measure, numGrid } from '/engine/index.js';
import { FL, S16, act, bump, land, glance, sparks, squash, tallUp, tell, thud, most, recordSfx } from '../base.js';
import { T as WORDS, counted } from '../words.js';

const WIDE = 640, TALL = 3000, NUM = 4, SEEN = 4.75, DAY = 99, WAVES = [[4.5, 5.3]], WAVE = WAVES.at(-1), EDGE = 8, UNIT = WORDS.commits, WARM = '#ffd98a';
// when they come: quarters, eighths, sixteenths, a breath, and the last. With fewer of them the small steps go first
const STEPS = [4, 0, .5, 1, 1.5, 2, 2.5, 3, 3.5, 3.25, 2.75, 2.25, 1.75, 1.25, 3.625, 3.375, 3.125, 2.875, 2.625, 2.375, 2.125, 1.875];

/** n of them on so many storeys, more of them the higher it goes, and none without any */
const even = n => { const N = Math.min(n, 18), w = Array.from({ length: N }, (_, i) => .7 + .6 * hash(i, 9) + .05 * i), all = w.reduce((a, b) => a + b, 0); let sum = 0, had = 0; return w.map((v, i) => { sum += v; const upto = i + Math.floor((n - N) * sum / all + 1e-9) + 1, b = upto - had; had = upto; return b; }); };

export function tower(ctx) {
  const { D, agent, agents, lead, have, by } = ctx, n = D.code?.commits, long = D.growth?.months || []; if (!have('code') || !(n >= 10)) return null; const months = n >= 100 && long.length >= 8; let bins = months ? long.map(m => m.commits) : even(n);
  while (bins.length > STEPS.length) bins = Array.from({ length: Math.ceil(bins.length / 2) }, (_, i) => bins[2 * i] + (bins[2 * i + 1] || 0));       // years of it: two months to a storey
  const day = D.days?.commits?.n > 1 ? D.days.commits : null, N = bins.length, T = STEPS.slice(0, N).sort((a, b) => a - b), cw = Math.sqrt(2.17 * WIDE * TALL / n), COLS = Math.max(months ? 4 : 3, Math.round(WIDE / cw)), CW = (WIDE - 20) / COLS, CH = clamp(CW / 2.17, 9, 60);
  const S = [0], rows = bins.map(b => Math.max(1, Math.ceil(b / COLS))); rows.forEach(r => S.push(S.at(-1) + r * CH + EDGE)); const ALL = S[N], sofar = bins.reduce((a, b) => (a.push(a.at(-1) + b), a), [0]);
  // the whole tower, drawn once
  let pic = null; const tower = () => {
    if (pic) return pic; pic = document.createElement('canvas'); pic.width = WIDE; pic.height = Math.ceil(ALL); const g = pic.getContext('2d');
    bins.forEach((b, k) => { const y0 = ALL - S[k + 1]; g.fillStyle = k % 2 ? '#1a2466' : '#222f80'; g.fillRect(0, y0, WIDE, S[k + 1] - S[k]); g.fillStyle = k % 2 ? '#5b6cf0' : '#7f90ff'; g.fillRect(0, y0, WIDE, 5); if (!months) { g.fillStyle = '#11184a'; for (let i = 0; i < rows[k] * COLS; i++) g.fillRect(10 + i % COLS * CW + CW * .16, y0 + EDGE + (rows[k] - 1 - Math.floor(i / COLS)) * CH + CH * .2, CW * .68, CH * .6); } const room = rows[k] * COLS, off = Math.floor(hash(k, 5) * room), step = [7, 5, 3, 2, 1].find(q => room % q || q === 1); for (let i = 0; i < b; i++) { const at = months ? i : (off + i * step) % room, r = Math.floor(at / COLS), c = at % COLS; g.fillStyle = rgba(hash(k, i) > .16 ? WARM : '#fff6d8', .5 + .5 * hash(i, k, 2)); g.fillRect(10 + c * CW + CW * .16, y0 + EDGE + (rows[k] - 1 - r) * CH + CH * .2, CW * .68, CH * .6); } }); return pic;
  };
  // how high the top is, and the camera, which follows it with some weight
  const high = t => { if (t <= 0) return S[1]; let k = 0; while (k < N - 1 && t >= T[k + 1]) k++; return k === N - 1 ? ALL : lerp(S[k + 1], S[k + 2], (t - T[k]) / (T[k + 1] - T[k])); }, eye = t => { let y = 0, m = 0; for (let i = -5; i <= 5; i++) { const w = 6 - Math.abs(i); y += high(Math.max(0, t + i * .045)) * w; m += w; } return t < .3 ? lerp(S[1], y / m, P(t, 0, .3)) : y / m; };
  const ZF = Math.min(1, lay(540, 470) / ALL), Z1 = Math.max(ZF, .5), cam = t => { const f = P(t, NUM + .06, SEEN, E.io3), z = Math.exp(lerp(lerp(0, Math.log(Z1), P(t, .9, NUM - .3, E.io3)), Math.log(ZF), f)), h = eye(t) * z, up = Math.max(FL, lay(1010, 610) + h - 60 * Math.exp(-h / 200)); return { z, base: lerp(h < 1 ? FL : Math.max(FL, lerp(FL, up, P(h, 0, 260))), FL, f) }; };
  /** how many of them there are by now; k: the storey that came last */
  const so = (t, k) => { const i = Math.max(0, k); return Math.floor(i < N - 1 ? lerp(sofar[i + 1], sofar[i + 2], P(t, T[i + 1] - Math.min(.3, T[i + 1] - T[i]), T[i + 1])) : n); };
  const foot = (t, h) => { const c = cam(t); return c.base - h * c.z; };
  const pose = t => {
    let k = 0; while (k < N - 1 && t >= T[k + 1]) k++; const p = { x: CX, w: lerp(150, 92, P(t, NUM + .06, SEEN, E.io3)), color: lead.color, state: 'happy', look: [0, .5], glow: .55, rot: 0 }; let h = S[k + 1], hop = 0;
    if (k < N - 1) { const d = Math.min(.34, (T[k + 1] - T[k]) * .92), u = P(t, T[k + 1] - d, T[k + 1]); if (u > 0) { h = lerp(S[k + 1], S[k + 2], E.out2(clamp(u * 1.35))); hop = 86 * bump(u); p.state = u > .25 && d > .2 ? 'wow' : 'happy'; p.rot = (k % 2 ? 1 : -1) * .16 * bump(u); } }
    else if (t > NUM + .3) { hop = 34 * bump(((t - NUM) * 2 % 1) / .8) * (t < WAVE[1]); p.look = t < 5 ? [0, .8] : t < WAVE[0] ? [0, .3] : [0, -1]; }
    p.y = foot(t, h) - hop; return squash(p, .24 * thud(t, T[k], 14, 22) * (t >= T[k]) + (k === N - 1 ? .1 * thud(t, NUM, 8, 16) : 0));
  };
  const sum = agents.reduce((a, q) => a + (q.share || 0), 0) || 1, who = k => { let v = ((k * .618034 + .7) % 1) * sum; for (const a of agents) if ((v -= a.share || 0) <= 0) return a.color; return lead.color; };
  const crowd = lay([[46, 96], [146, 116], [250, 92], [346, 108], [440, 84], [644, 86], [738, 112], [836, 92], [934, 120], [1036, 98]], [[92, 104], [214, 128], [344, 96], [462, 116], [578, 88], [1344, 92], [1462, 120], [1584, 98], [1706, 130], [1832, 102]]).map(([x, w], k) => ({ x, w, k, c: who(k) })), str = fmtInt(n), wide = numGrid(str, 30).cols * 6;
  return {
    id: 'tower', peak: 2.25, enters: ['down', 'along'], leaves: ['up', 'down'], over: lay(700, 1000), y: 0, in: { crew: { lead: pose(0) }, item: null }, out: d => ({ crew: { lead: pose(d) }, item: null }), claims: [{ say: str, is: 'code.commits' }, ...(day ? [{ say: fmtInt(day.n), is: 'days.commits.n' }] : [])],
    view: t => ({ x: 0, y: FL - cam(t).base }), own: t => ({ lead: pose(t), item: null }),
    draw(g, t, d, own) {
      const im = tower(), { z, base } = cam(t), hits = T.filter(a => t >= a), last = hits.at(-1) ?? -9, k = hits.length - 1, jolt = 16 * (t >= NUM) * Math.exp(-(t - NUM) * 8) * Math.sin((t - NUM) * 66) + 4 * Math.exp(-(t - last) * 22) * (last > 0);
      const slab = (i, dx, lit) => { const h0 = S[i], h1 = S[i + 1], y = base - h1 * z, hh = (h1 - h0) * z; if (y > H + 40 || y + hh < -40) return; const x = CX + dx - WIDE * z / 2; g.drawImage(im, 0, ALL - h1, WIDE, h1 - h0, x, y, WIDE * z, hh + .6); if (lit > .02) { g.fillStyle = rgba('#fff3cf', .75 * lit); g.fillRect(x, y, WIDE * z, hh); } };
      g.save(); g.translate(0, jolt); g.imageSmoothingQuality = 'high'; glow(g, CX, foot(t, S[Math.max(0, k) + 1]) + 60, 520, PAL.gold, .1 + .12 * Math.exp(-(t - last) * 6) + .2 * P(t, NUM, SEEN));
      if (t >= NUM) glow(g, CX, FL - 270, 760, PAL.gold, .22 * P(t, NUM, SEEN));
      for (const c of crowd) { const hop = (22 + 10 * hash(c.k, 3)) * bump(((t * 2 + c.k * .13) % 1) / .7) * (t > -.5), p = { x: c.x, y: base + 6 - hop, w: c.w, color: c.c, state: 'happy', look: [clamp((CX - c.x) / 500, -1, 1), t > .4 ? -1 : -.2], glow: .3, arms: t > NUM ? [[1, .52, 1, true], [-1, -.52, 1, true]] : [] }; if (p.y < H + 160) act(g, agent, p, t, c.k * 3 + 2); }
      for (let i = 0; i <= Math.max(0, k); i++) slab(i, 0, i === k ? Math.exp(-(t - T[i]) * 9) * (t >= 0) : 0);
      if (k >= 0 && k < N - 1) { const du = Math.min(.34, (T[k + 1] - T[k]) * .92), u = P(t, T[k + 1] - du, T[k + 1]); if (u > 0) slab(k + 1, (k % 2 ? 1 : -1) * (1 - E.in2(u)) * (CX + WIDE * z), 0); }
      if (k > 0) for (const s of [-1, 1]) sparks(g, CX + s * WIDE * z / 2, foot(t, S[k]), t - last, .26, 7, 130, 90, PAL.gold, 13, s > 0 ? -1 : Math.PI - 1, s > 0 ? 1 : Math.PI + 1);
      // a light runs up through all of it and throws the lead off the top
      for (const at of WAVES) { const v = P(t, ...at); if (!(v > 0 && v < 1)) continue; const y = lerp(FL, FL - ALL * z, E.in2(v)), b = 190, q = g.createLinearGradient(0, y - b, 0, y + b); q.addColorStop(0, rgba('#fff6d8', 0)); q.addColorStop(.5, rgba('#fff6d8', .8)); q.addColorStop(1, rgba('#fff6d8', 0)); g.save(); g.beginPath(); g.rect(CX - WIDE * z / 2, FL - ALL * z, WIDE * z, ALL * z); g.clip(); g.fillStyle = q; g.fillRect(CX - WIDE * z / 2, y - b, WIDE * z, b * 2); g.restore(); }
      for (const q of WAVES) sparks(g, CX, FL - ALL * ZF, t - q[1], .5, 22, lay(300, 330), lay(150, 210), PAL.gold, 18); sparks(g, CX, FL - ALL * ZF + 20, t - NUM - .5, .7, 26, lay(460, 640), lay(150, 260), PAL.gold, 18);
      if (own) act(g, agent, { ...pose(t), arms: t > NUM + .2 ? [[1, .5, 1.06, true], [-1, -.5, 1.06, true]] : k >= 0 && t > 0 ? [[1, .72, .5, true], [-1, -.72, .5, true]] : [] }, t, 1);
      g.restore();
      const all = wide + 26 + measure(g, UNIT, F.pixel(88)), x0 = Math.round((W - all) / 2); if (!LAND) { if (t >= 0) { const v = so(t, k); tell(g, t, NUM, fmtInt(v), ['', counted(v, UNIT)], { h: tallUp(str), kick: .28, off: d + .15 }); } } else if (t >= NUM) land(g, t, NUM, str, UNIT, x0, 84, 180, { upx: 88, kick: .28, off: day ? DAY : null });
      else if (t >= 0) { const v = so(t, k); land(g, t, 0, fmtInt(v), '', x0 + wide, 84, 180, { align: 'right', kick: 0 }); glance(g, counted(v, UNIT), x0 + wide + 26, 264, 88); }
      if (day && LAND) most(g, t, DAY, day, W / 2, 84, 180, { align: 'center', unit: WORDS.times, upx: 88 });
      return { bloom: .5, flash: day && t >= DAY ? .22 * Math.exp(-(t - DAY) * 9) : t >= NUM ? .3 * Math.exp(-(t - NUM) * 8) : 0, flashColor: PAL.gold };
    },
    sfx(s, t0) {
      const UP = [57, 60, 62, 64, 67, 69, 72, 74, 76, 79, 81, 84, 86, 88, 91, 93, 96, 98, 100, 103, 105, 108]; T.slice(0, -1).forEach((a, i) => { const m = UP[Math.round(i * 17 / Math.max(17, N - 2))]; s.stamp(t0 + a, i < 6 ? .62 : .5); s.pluck(t0 + a, m, 1.15, .2, i % 2 ? .35 : -.35); s.pluck(t0 + a, m + 12, .5, .16, i % 2 ? .35 : -.35); if (i) s.whoosh(t0 + a - .12, .14, .25, true); });
      if (day) { recordSfx(s, t0 + DAY, 1); for (let i = 0; i < 6; i++) s.pluck(t0 + DAY + i * S16, [69, 72, 76, 79, 84, 88][i], .35 + .05 * i, .16, 0); } s.stamp(t0 + NUM, 1.3); s.impact(t0 + NUM, 1.1); s.crash(t0 + NUM, .8, 2); s.sparkle(t0 + NUM + .04, .6, 84); s.whoosh(t0 + NUM + .1, .7, .6, false); for (let i = 0; i < 7; i++) s.pluck(t0 + WAVE[0] + i * S16, [69, 72, 76, 81, 84, 88, 93][i], .4 + .05 * i, .16, 0); s.bell(t0 + WAVE[1] + .075, 93, .5, 1.2, 0);
    },
  };
}
