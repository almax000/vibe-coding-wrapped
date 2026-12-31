// Every project is a plate on a pole, and a plate stays up only as long as somebody keeps it spinning. The lead sets one after the other going, quicker and quicker, and from then on it has to be
// everywhere at once: it always runs to the one that wobbles most. Then the camera falls back, and there are many more. Some of them have had enough of poles: they light up, take off, and stay up there. With nothing out in the world yet it ends before that.
import { WIDE, CX, lay, PAL, E, P, clamp, lerp, hash, mix, rgba, glow, fmtInt, numGrid } from '/engine/index.js';
import { FL, S8, S16, act, around, bump, glance, land, sparks, squash, tell, thud } from '../base.js';
import { T, counted } from '../words.js';
import { WARM } from '../props.js';

const NUM = 2, BACK = 4.5, FLIP = 4.625, ALL = 5, READY = 6.25, GO = 7, Y = FL + 6, PX = 88;
const HUE = [PAL.gold, PAL.pink, PAL.mint, PAL.sky, PAL.orange, PAL.violet, PAL.lime], PEN = [57, 60, 62, 64, 67, 69, 72, 74, 76, 79, 81, 84];

/** a plate with a folder on it, seen from the side: how fast it turns is to be seen from the folder and from the light that runs along its rim. (x, y): where the pole touches it */
function plate(g, { x, y, k = 1, a = 0, turn = 0, c, far = 0, lit = 0, t = 0 }) {
  const f = q => mix(q, PAL.night, far), w = 104 * k; g.save(); g.translate(x, y); if (lit > 0) glow(g, 0, -16 * k, 100 * k, c, .36 * lit * (far < 0 ? .5 : 1)); g.rotate(a);
  g.fillStyle = f('#8d9ae6'); g.fillRect(-w * .34, 0, w * .68, 9 * k); g.fillStyle = f(mix('#eef1ff', '#fff3cf', lit)); g.fillRect(-w / 2, -9 * k, w, 9 * k); const q = Math.sin(turn); g.fillStyle = f(PAL.gold); g.fillRect(q * w * .38 - w * .13, -9 * k, w * .26, 9 * k);
  const s = Math.cos(turn), sx = Math.max(.12, Math.abs(s)), W = 50 * k * sx, h = 34 * k, back = s < 0; g.fillStyle = f(mix(c, PAL.night, .34)); g.fillRect(back ? W / 2 - W * .46 : -W / 2, -9 * k - h - 7 * k, W * .46, 9 * k); g.fillRect(-W / 2, -9 * k - h, W, h); g.fillStyle = f(c); g.fillRect(-W / 2, -9 * k - h + 8 * k, W, h - 8 * k); g.fillStyle = f(mix(c, '#ffffff', .45)); g.fillRect(-W / 2, -9 * k - h + 8 * k, W, 3 * k);
  if (lit > .05) for (let i = -1; i <= 1; i++) { const on = (i + 1 + Math.floor(t * 8)) % 3 === 0; g.fillStyle = on ? '#ffffff' : mix(PAL.gold, PAL.night, .3); g.globalAlpha = lit; g.fillRect(i * 22 * k - 5 * k, 9 * k, 10 * k, 7 * k); }
  g.restore();
}

export function plates(ctx) {
  const { D, agent, lead, have, by } = ctx, C = D.code || {}, all = C.projects, up = C.launched || 0, n = Math.min(16, C.parallel?.n || 0); if (!(n >= 3) || !(all > n)) return null;
  // ---- where they stand: the first ones across the whole frame, close; then smaller, with the others behind them, row above row
  const shown = Math.min(all, 60), more = shown - n, rows = Math.max(1, Math.min(3, Math.round(more / 12))), per = Array.from({ length: rows }, (_, r) => Math.floor((more + r) / rows)), mid = (i, m) => i - (m - 1) / 2, stepA = Math.min(158, lay(900, 1580) / (n - 1)), stepB = Math.min(150, lay(880, 1500) / (n - 1));
  const spots = [...Array.from({ length: n }, (_, i) => ({ r: 0, i, ax: CX + mid(i, n) * stepA, ay: lay(800 + [0, 170, 85][i % 3], 452 + [0, 92, 40][i % 3]), x: CX + mid(i, n) * stepB, y: lay(1130 + [0, 74, 37][i % 3], 676 + [0, 36, 14][i % 3]), k: lay(.74, .8), born: -9, far: 0 })), ...per.flatMap((m, q) => Array.from({ length: m }, (_, i) => { const r = q + 1, st = [0, 142, 146, 138][r], room = lay(930, 1660); return { r, i, x: CX + mid(i, m) * Math.min(st, room / (m - 1 || 1)) + lay([0, 16, -14, 6], [0, 34, -30, 12])[r], y: lay([0, 1030, 945, 865], [0, 592, 512, 440])[r] + lay([0, 40, 18], [0, 22, 9])[i % 3], k: lay([0, .6, .54, .48], [0, .72, .64, .56])[r], born: BACK + (r - 1) * S16 + Math.abs(mid(i, m)) * .012, far: [0, .16, .3, .44][r] }; }))].map((s, id) => ({ ...s, id, c: HUE[(id * 3 + (id >> 2)) % HUE.length] }));
  const goes = spots.filter((_, k) => Math.floor((k + 1) * Math.min(up, shown) / shown) > Math.floor(k * Math.min(up, shown) / shown)).sort((a, b) => a.x - b.x), G = goes.length, slot = new Map(goes.map((s, k) => [s.id, { x: CX + mid(k, G) * Math.min(88, 1640 / Math.max(1, G - 1)), y: 366, wait: Math.abs(mid(k, G)) * .016, k }]));
  // in portrait they fly in as many rows as they need, eleven in each
  if (!WIDE) { const R = Math.min(3, Math.ceil(G / 11)); goes.forEach((s, k) => { const r = k % R, i = Math.floor(k / R), m = Math.floor((G - 1 - r) / R) + 1; Object.assign(slot.get(s.id), { x: CX + mid(i, m) * Math.min(88, 900 / Math.max(1, m - 1)), y: 760 + r * 62 }); }); }
  const back = t => P(t, BACK - .1, ALL, E.io3), tipOf = (s, t) => { const v = back(t); return s.r ? { x: s.x, y: s.y, k: s.k } : { x: lerp(s.ax, s.x, v), y: lerp(s.ay, s.y, v), k: lerp(1, s.k, v) }; };
  // ---- when somebody is at which pole. First every one of them once, from the middle outwards; then always the one that has been left alone longest
  const visits = []; { const order = Array.from({ length: n }, (_, i) => i).sort((a, b) => Math.abs(mid(a, n)) - Math.abs(mid(b, n)) || b - a); let was = -1; order.forEach((i, k) => { was = Math.max(was + S16, Math.round(1.75 * (k / (n - 1)) ** .82 / S16) * S16); if (!k) was = 0; visits.push({ t: was, i }); }); const last = new Map(visits.map(v => [v.i, v.t])); for (let t = 2.25; t < READY + .2; t += t < 3.5 ? S8 : S16 * 1.5) { const here = visits.at(-1).i, i = [...last.keys()].filter(q => q !== here).reduce((a, q) => (t - last.get(q) - .075 * Math.abs(q - here) > t - last.get(a) - .075 * Math.abs(a - here) ? q : a)); visits.push({ t, i }); last.set(i, t); } }
  const first = new Map(visits.slice(0, n).map(v => [v.i, v.t])), HOME = CX;
  const run = t => { let k = 0; while (k < visits.length - 1 && t >= visits[k + 1].t) k++; const a = visits[k], b = visits[k + 1], ax = tipOf(spots[a.i], t).x; if (!b) { const u = P(t, a.t + .06, a.t + .3, E.io3); return { x: lerp(ax, HOME, u), u, a, dir: Math.sign(HOME - ax) || 1, end: true }; } const bx = tipOf(spots[b.i], t).x, gap = b.t - a.t, u = E.io3(clamp((t - a.t - gap * .12) / (gap * .88))); return { x: lerp(ax, bx, u), u, a, b, dir: Math.sign(bx - ax) || 1 }; };
  const pose = t => {
    const w = lerp(156, 138, back(t)); if (t <= 0) return { x: tipOf(spots[visits[0].i], 0).x, y: Y, w, color: lead.color, state: 'happy', glow: .5, look: [0, -1], rot: 0 };
    const r = run(t), p = { x: r.x, y: Y - (r.end ? 40 : 56) * bump(r.u), w, color: lead.color, state: t > READY ? 'happy' : t > NUM ? 'wow' : 'happy', glow: .55, look: [r.dir * .5 * (r.u > 0 && r.u < 1), -1], rot: .2 * r.dir * bump(r.u) }; squash(p, .16 * thud(t, r.a.t, 14, 24));
    if (r.end && r.u >= 1) { const c = P(t, READY + .45, GO - .02, E.io3) * (t < GO); squash(p, .22 * c); const d = t - GO; if (d >= 0) p.y -= d < .5 ? 190 * bump(d / .5) : 34 * bump((d * 2) % 1) * (1 - P(d, 1.75, 1.98)); if (d >= .5) squash(p, .18 * thud(d, .5, 12, 22)); p.look = [0, -1]; } return p;
  };
  const hit = i => t => { let v = null; for (const q of visits) { if (q.t > t) break; if (q.i === i) v = q.t; } return v; }, hits = Array.from({ length: n }, (_, i) => hit(i));
  // the ones in the rows behind have their own people
  const crew = ctx.agents.filter(a => a.id !== lead.id && a.color !== lead.color).slice(0, rows);
  const str = { par: fmtInt(C.parallel.n), all: fmtInt(all), up: fmtInt(up) }, XN = Math.round(CX - numGrid(str.all, 30).cols * 3 + 54);
  /** topic, number, unit. The number stands still where it is, and the topic changes in front of it. Where nothing is said in front of it (English), every line stands in the middle by itself */
  const line = (g, t, key, from, at, off, count) => {
    if (!WIDE) return tell(g, t, at, str[key], [T[key][0], counted(+str[key], T[key][1])], { from, off, alpha: from < 0 ? P(t, -.3, -.05) : 1, now: count && t < at ? fmtInt(count(t)) : null, count: now => counted(+now, T[key][1]) });
    const topic = T[key][0], unit = counted(+str[key], T[key][1]), { xn, row } = around([topic, unit], str[key], PX), x = topic ? XN : xn;
    if (t < from || (off != null && t >= off)) return; const open = from < 0 ? P(t, -.3, -.05) : 1, s = str[key], now = t < at && count ? fmtInt(count(t)) : s, v = from < 0 ? 1 : .3 + .7 * E.outBack(P(t, from, from + .14)), shut = off == null ? 1 : 1 - P(t, off - .1, off, E.in2);
    g.save(); g.globalAlpha *= open; g.translate(0, 174); g.scale(1, v * shut); g.translate(0, -174); glance(g, topic, x - 34, 264, PX, { align: 'right' }); glance(g, counted(+now, T[key][1]), x + numGrid(now, 30).cols * 6 + 26, 264, PX); g.restore();
    land(g, Math.max(t, at), at, now, '', x, 84, 180, { row, kick: t < at ? 0 : .2, alpha: open, off });
  };
  return {
    id: 'plates', peak: 8, enters: ['along'], leaves: ['along', 'up', 'back'], y: 0, in: { crew: { lead: pose(0) }, item: null }, out: d => ({ crew: { lead: { ...pose(d), y: Y, rot: 0, sx: 1, sy: 1 } }, item: null }), own: t => ({ lead: pose(t), item: null }),
    claims: [{ say: str.par, is: 'code.parallel.n' }, { say: str.all, is: 'code.projects' }, ...(up ? [{ say: str.up, is: 'code.launched' }] : [])],
    draw(g, t, d, own) {
      const load = P(t, READY, GO), sorted = [...spots].sort((a, b) => b.r - a.r), put = [];
      for (const s of sorted) {
        const T = tipOf(s, t), at0 = s.r ? s.born : first.get(s.i), grown = s.r ? E.outBack(P(t, s.born, s.born + .22)) : 1; if (s.r && t < s.born) continue;
        const v = s.r ? null : hits[s.i](t), since = s.r ? .22 + .35 * (1 + Math.sin(t * 1.7 + s.id)) * .5 : v == null ? 9 : t - v, awake = s.r || v != null, fresh = awake ? Math.exp(-since * 4) : 0, wob = awake ? Math.min(.36, .025 + since * .13) : 0, L = slot.get(s.id), charge = L ? load : 0;
        const a = wob * (1 - charge) * Math.sin(t * (6 + 2 * hash(s.id, 5)) + s.id * 2), sway = a * 44 * T.k, gone = L ? P(t, GO + L.wait, GO + L.wait + .3, E.in2) : 0, y = lerp(FL, T.y, grown) + (FL + 40 - T.y) * gone, x = T.x;
        // the pole
        if (gone < 1) { g.strokeStyle = mix(mix('#5468e0', PAL.gold, awake && !s.r ? Math.exp(-since * 7) : charge * .6), PAL.night, s.far); g.lineWidth = 9 * T.k; g.beginPath(); g.moveTo(x, FL); g.quadraticCurveTo(x, lerp(FL, y, .5), x + sway, y); g.stroke(); }
        let q = { x: x + sway, y, k: T.k, a, turn: awake ? t * 9 + (s.r ? 0 : 26 * (1 - Math.exp(-since * 2.4))) + s.id : .3 + s.id * .7, c: s.c, far: s.far * (1 - charge), lit: charge, t };
        if (!s.r && awake) q.y -= 32 * bump(since / .34) * T.k; if (!awake) q.a = .12 * Math.sin(s.id * 3);
        if (L) { q.y -= 13 * charge * T.k + (t > READY && t < GO ? 2.5 * load * Math.sin(t * 90 + s.id) : 0); q.turn += 26 * load * load + 30 * Math.max(0, t - GO); const w = P(t, GO + L.wait, GO + L.wait + .6); if (w > 0) { const e = E.outBack(w), y1 = L.y + 13 * Math.sin((t - GO) * Math.PI * 2 - L.k * .55) * P(t, GO + .7, GO + 1); q = { ...q, x: lerp(q.x, L.x, E.io3(w)), y: lerp(T.y - 13 * T.k, y1, e), k: lerp(T.k, .66, w), a: .1 * Math.sin((t - GO) * Math.PI * 2 - L.k * .55 + .8) * w, far: 0, lit: lerp(1, .62, P(t, GO + .5, GO + .9)) };
          const beam = (1 - P(t, GO + L.wait + .1, GO + L.wait + .75)); if (beam > 0) { const b = g.createLinearGradient(0, q.y, 0, FL); b.addColorStop(0, rgba(WARM, .75 * beam)); b.addColorStop(1, rgba(WARM, 0)); g.fillStyle = b; g.fillRect(q.x - 14 * T.k, q.y + 8, 28 * T.k, FL - q.y - 8); } } }
        if (!s.r && awake && since < .3) glow(g, q.x, q.y - 20, 150 * T.k, PAL.gold, .5 * (1 - since / .3)); q.y = Math.min(q.y, FL + 60); if (L && t >= GO) put.push(q); else plate(g, q);
        if (!s.r && v != null) sparks(g, x + sway, T.y, since, .3, 9, 96, 52, PAL.gold, 11); if (s.r) sparks(g, x, T.y, t - s.born - .1, .25, 5, 60, 36, mix(PAL.gold, PAL.night, s.far), 8); if (L) sparks(g, x, T.y + 10, t - GO - L.wait, .4, 8, 90, 60, WARM, 11, Math.PI, Math.PI * 2);
      }
      crew.forEach((c, r) => { if (t < BACK + r * S16) return; const m = per[r], row = spots.filter(s => s.r === r + 1), step = .25, k = Math.floor((t + r * .08) / step), f = E.io3(clamp(((t + r * .08) / step - k - .15) / .85)), pick = q => row[Math.floor(hash(q, r, 91) * m)] || row[0], x = lerp(pick(k).x, pick(k + 1).x, f), stop = P(t, READY, READY + .3), cheer = t >= GO ? 30 * bump((((t - GO) * 2 + r * .3) % 1)) : 0, home = CX + lay([-330, 340, -190], [-460, 470, -250])[r]; const p = { x: lerp(x, home, stop), y: FL + 2 - 30 * bump(f) * (1 - stop) - cheer, w: 92 - 8 * r, color: c.color, dim: .1 + .1 * r, state: 'happy', look: [0, -1], glow: .3, arms: t >= GO || stop < .1 ? [[1, .56, .96, true], [-1, -.56, .96, true]] : [] }; p.y += 80 * (1 - P(t, BACK + r * S16, BACK + r * S16 + .15)); act(g, agent, p, t, r + 4); });
      if (own) {
        const p = pose(t), r = t > 0 ? run(t) : null; if (r && !r.end && t < d) for (let k = 8; k > 0; k--) { const q = pose(Math.max(0, t - k * .0104)); if (Math.abs(q.x - p.x) > 4) agent(g, { ...q, alpha: .2 * (9 - k) / 8, glow: 0 }); }
        const i = r && !r.end ? (r.u > .5 && r.b ? r.b.i : r.a.i) : null, at = i != null && (r.u < .26 || r.u > .84), z = i != null ? tipOf(spots[i], t) : null;
        act(g, agent, { ...p, arms: at ? [[1, z.x + 13, FL - 200 + 60 * back(t) + 36 * Math.sin(t * 40)], [-1, z.x - 13, FL - 200 + 60 * back(t) - 36 * Math.sin(t * 40)]] : t >= GO && t < d - .05 ? [[1, .56, 1.02, true], [-1, -.56, 1.02, true]] : t > READY + .4 && t < GO ? [[1, .6, .3, true], [-1, -.6, .3, true]] : t > 0 && t < d - .05 ? [[1, .62, .8, true], [-1, -.62, .8, true]] : [] }, t, 1);
      }
      for (const q of put) plate(g, q);
      const seen = tt => [...first.values()].filter(q => q <= tt + 1e-6).length; line(g, t, 'par', -.3, NUM, FLIP, tt => Math.round(C.parallel.n * Math.max(0, seen(tt)) / n)); line(g, t, 'all', FLIP, ALL, up ? GO : d + .15, tt => Math.round(lerp(C.parallel.n, all, P(tt, FLIP, ALL)))); if (up) line(g, t, 'up', GO, GO, null);
      const fl = [[NUM, .15], [ALL, .16], [up ? GO : 99, .24]].reduce((a, [b, v]) => (t >= b ? a + v * Math.exp(-(t - b) * 9) : a), 0); return { bloom: .5, flash: fl, flashColor: PAL.gold };
    },
    sfx(s, t0, d) {
      visits.forEach((q, k) => { const pan = mid(q.i, n) / (n / 2) * .8, note = PEN[k < n ? Math.min(11, Math.round(k * 11 / n)) : Math.round(q.i * 11 / (n - 1))]; s.pluck(t0 + q.t, note + (k < n ? 0 : 12), k < n ? .8 : .5, .16, pan); s.bell(t0 + q.t, note + 12, k < n ? .26 : .14, .5, pan); s.stamp(t0 + q.t, k < n ? .4 : .22); });
      s.stamp(t0 + NUM, 1); s.impact(t0 + NUM, .6); s.whoosh(t0 + BACK - .1, .7, .8, false); for (let k = 0; k < 12; k++) { const b = t0 + BACK + k * S16 / 3; s.pop(b, PEN[k] + 12, .4, (k % 2 ? 1 : -1) * k / 14); } s.stamp(t0 + ALL, 1); s.impact(t0 + ALL, .8); s.sparkle(t0 + ALL + .02, .5, 81);
      if (!up) return; for (let k = 0; k < 6; k++) { s.stamp(t0 + READY + k * S16, .22 + .07 * k); s.tick(t0 + READY + k * S16, .4 + .08 * k, k % 2 === 0); } s.whoosh(t0 + READY, .78, .7, true);
      s.stamp(t0 + GO, 1.2); s.impact(t0 + GO, 1); s.whoosh(t0 + GO, .9, 1, true); goes.forEach((q, k) => { const L = slot.get(q.id); s.pluck(t0 + GO + L.wait * 2, PEN[Math.min(11, Math.round(Math.abs(mid(k, G)) * 11 / (G / 2)))] + 12, .3, .3, mid(k, G) / (G / 2) * .85); }); s.sparkle(t0 + GO + .12, .8, 84); for (const b of [.5, 1, 1.5]) { s.bell(t0 + GO + b, 76, .3, .8, -.4); s.bell(t0 + GO + b + S16, 81, .26, .8, .4); s.stamp(t0 + GO + b, .3); }
    },
  };
}
