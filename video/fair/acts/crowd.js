// Everybody on everybody's shoulders, on a board on a roller: as many of them as were at work at the same moment, not one more and not one less, and every one with a screen of its own in front of it.
// The lead is at the bottom. One leaps onto its shoulders, then the others come somersaulting in from both sides, quicker and quicker, and with each of them everything below gives way and holds again.
// The whole thing leans over until the board knocks on the floor, hangs there, and is heaved back; the smallest runs up over their shoulders to the very top, and that is the number. Then the lead has had enough and slips out from under it.
import { WIDE, W, CX, lay, PAL, TAU, E, P, clamp, lerp, hash, mix, rgba, glow, fmtInt, numGrid, toBar, arm, spotOn } from '/engine/index.js';
import { FL, about, act, around, bump, glance, land, middle, sparks, squash, tallUp, tell, thud } from '../base.js';
import { T, counted } from '../words.js';
import { WARM, through } from '../props.js';

// LIM: nothing goes higher than that, because there the words are. ROOM: how wide the pyramid may be. OUT: where the lead stands when it is over. SMALL: the last one, next to the others
const Y = FL + 6, LIM = lay(734, 306), ROOM = lay(880, 1300), OUT = { x: lay(890, 1560), w: lay(204, 226) }, SMALL = .72, HZ = 60;
/** the beats somebody can land on, the ones needed most first; with more of them than that they come quicker and quicker */
const SLOTS = [.5, 1, 1.5, 2, 2.5, 1.75, 2.25, 1.25, 2.375, 2.125, 1.875, 1.625, 1.375, 1.125, .75];
const landings = (m, B) => {
  if (m < 1) return []; if (m === 2) return [.5, Math.min(1.5, B)]; const s = SLOTS.filter(t => t <= B); if (m <= s.length) return s.slice(0, m).sort((a, b) => a - b);
  let lo = .001, hi = 80; const f = k => 2.4 / k * (Math.exp(k * (B - .5)) - 1); for (let i = 0; i < 50; i++) { const k = (lo + hi) / 2; if (f(k) < m - 1) lo = k; else hi = k; } return Array.from({ length: m }, (_, i) => Math.min(B, .5 + Math.log(1 + i * lo / 2.4) / lo));
};
/** how many stand in each row, from the bottom up: one at the top, and no row longer than the one under it */
const rowsOf = (n, R) => {
  const c0 = 1 + 2 * (n - R) / R, want = Array.from({ length: R }, (_, r) => 1 + (c0 - 1) * (R - 1 - r) / Math.max(1, R - 1)), C = want.map(v => Math.floor(v + 1e-9)), by = want.map((v, r) => [v - C[r], r]).slice(0, -1).sort((a, b) => b[0] - a[0] || a[1] - b[1]);
  for (let k = 0, left = n - C.reduce((a, b) => a + b, 0); left > 0; k++, left--) C[by[k % by.length][1]]++; return C.sort((a, b) => b - a);
};

export function crowd(ctx) {
  const { D, agent, agents, lead } = ctx, n = D.together?.peak; if (!(n >= 2)) return null;
  // NUM: the first beat of a bar. B: all but one of them are up there. BANG: the board is on the floor. OFF: the lead leaves
  const tall = agent.tall ?? .74, wide = agent.wide ?? 1, bar = toBar(2.75, ctx.t0), NUM = bar > 4 ? bar - 2 : bar, B = NUM - 1.5, BANG = B + .5, OFF = d => d - .5, TWO = n === 2, FEW = n < 6;
  // ---- the pyramid: how many rows, and how large everybody can be then. w: how wide a body is; h: from one row to the next; gap: from one to its neighbour; rho, th: the roller and the board
  const size = R => Math.min(lay(310, 262) * Math.min(1, .8 / tall), (FL - LIM - 14) / ((R - 1) * tall + SMALL * (tall + .34) + .44)); let R = Math.min(n, 3); if (n > 4) while (R * (R + 1) / 2 * (1 + .04 * R) < n || rowsOf(n, R)[0] * size(R) * wide * 1.05 > ROOM) R++;
  const C = rowsOf(n, R), w = size(R), h = w * tall, gap = w * wide * 1.05, rho = .17 * w, th = .1 * w, HB = 2 * rho + th, HT = h * (R - 1);
  // ---- who comes when, from which side, into which row. A row makes room for whoever joins it, so there is always somebody to stand on
  const have = [1, ...Array(R - 1).fill(0)], side = C.map((_, r) => (r % 2 ? 1 : -1)), rows = C.map(() => []), first = { i: 0, r: 0, at: -9, s: 0, x0: 0 }, all = [first]; rows[0].push(first);
  landings(n - 2, B).forEach((t, k) => { const can = C.map((_, r) => r).filter(r => r < R - 1 && have[r] < C[r] && (!r || have[r] + 1 <= have[r - 1])), full = r => have[r] / C[r] + .1 * r, r = !k && R > 2 ? 1 : can.reduce((a, b) => (full(b) < full(a) - 1e-9 ? b : a)), s = side[r] *= -1, q = { i: k + 1, r, at: t, s, x0: s * have[r] / 2 }; have[r]++; rows[r].push(q); all.push(q); });
  const last = { i: n - 1, r: R - 1, at: TWO ? .5 : NUM, s: 1, x0: 0 }; all.push(last); rows[R - 1].push(last);
  const others = agents.filter(a => a !== lead), pool = others.length ? others : [lead];
  // ---- how it stands. -1: the left end of the board is on the floor, 1: the right one. Every landing gives it a push; then it goes over, all but falls, and comes back
  const keys = [[-2, 0], [.1, 0], ...(FEW && B >= 2 ? [[B - 1.4, 0], [B - 1.24, .14], [B - .94, -.74], [B - .8, -.68], [B - .46, .3], [B - .2, 0]] : []), [B + .04, 0], [B + .18, -.24], [BANG, 1], [B + .68, 1.03], [B + .94, -.5], [B + 1.16, .22], [B + 1.36, -.04], [NUM + .1, 0], [99, 0]], swing = through(keys.map(k => k[0]), keys.map(k => k[1]));
  const lean = (t, d) => {
    let v = swing(t) + .045 * Math.sin(t * 2.7) * P(t, .3, 1) - (t < 0 ? 1 : Math.exp(-t * 6) * Math.cos(t * 13)); for (const q of all) { const a = t - q.at; if (q.i && a > 0 && a < 1.2) v -= q.s * .5 / Math.sqrt(1 + .5 * q.i) * Math.exp(-a * 4.4) * Math.sin(a * 10); }
    const a = t - NUM, b = d ? t - OFF(d) : 0; if (a > 0) v += .2 * Math.exp(-a * 1.5) * Math.sin(a * 7.2); if (b > 0) v -= .42 * Math.exp(-b * 1.7) * Math.sin(b * 8); return v;
  };
  const shift = (t, a) => E.io3(clamp((t - a + .12) / .2)), inRow = (r, t) => rows[r].reduce((s, q) => s + shift(t, q.at), 0), gone = (t, d) => (d ? E.io3(P(t, OFF(d) + .1, OFF(d) + .32)) : 0), half = t => Math.max(1, inRow(0, t)) * gap / 2 + .34 * w;
  /** where in its row somebody stands, in places from the middle of it. Whoever comes later moves it by half a place; when the lead goes, the row closes */
  const placeOf = (q, t, d) => { let x = q.x0, on = false; for (const o of rows[q.r]) { if (o === q) on = true; else if (on) x -= o.s * .5 * shift(t, o.at); } return d && !q.r && q.i ? x + (x < placeOf(first, t) ? .5 : -.5) * gone(t, d) : x; };
  all.forEach(q => { q.end = placeOf(q, 99); const col = Math.round(q.end + (C[q.r] - 1) / 2), m = pool.length; q.color = q.i ? pool[(col + q.r * (m > 2 ? 2 : 1)) % m].color : lead.color; q.dim = m === 1 && q.i ? .14 * ((col + q.r) % 2) : 0; q.edge = Math.abs(q.end) > (C[q.r] - 1.6) / 2; });
  /** how much each row gives way at t, and with that how high the next one stands */
  const sunk = (t, d) => C.map((_, r) => { const many = 1 + .22 * (inRow(r, t) - 1); let v = 0; for (const q of all) if (q.r > r && t > q.at && t < q.at + .7) v += (q === last ? .3 : .26) / many * thud(t, q.at + .012 * (q.r - r), 9, 19); if (d) v += (C[0] === 1 ? .2 : .07) * thud(t, OFF(d) + .32, 8, 19); return clamp(v, -.3 / (R + 1), .4); });
  // with nobody but the lead at the bottom, everything comes down by one when it goes
  const foot = (s, r, t, d) => { let y = 0; for (let k = 0; k < r; k++) y += h * (1 - s[k]); return r && d && C[0] === 1 ? y - h * E.in2(P(t, OFF(d) + .16, OFF(d) + .32)) : y; };
  // ---- the camera is close for as long as there are few of them. It only ever falls back
  const eye = (() => {
    const need = Array.from({ length: Math.ceil(NUM * HZ) + 1 }, (_, f) => { const t = f / HZ, up = all.reduce((m, q) => (q.at < t + .15 ? Math.max(m, q.r) : m), 0); return t >= B ? 1 : clamp(Math.min(lay(236, 256) * Math.min(1, .8 / tall) / w, (FL - LIM - 40) / (HB + (up + 1.62) * h), (W / 2 - 40) / (half(t + .15) + .5 * w)), 1, 5); }), m = 13;
    for (let i = 1; i < need.length; i++) need[i] = Math.min(need[i], need[i - 1]); const low = need.map((_, i) => need[Math.min(need.length - 1, i + m)]); return low.map((_, i) => { let v = 0, a = 0; for (let k = -m; k <= m; k++) { const g = 1 + Math.cos(Math.PI * k / (m + 1)); v += low[clamp(i + k, 0, low.length - 1)] * g; a += g; } return v / a; });
  })(), zoom = t => { const f = clamp(t * HZ, 0, eye.length - 1.001), i = Math.floor(f); return lerp(eye[i], eye[i + 1], f - i); };
  const BEND = Math.min(.21 * HT, .34 * w * (R - 1)), tilt = (t, v) => Math.asin(clamp(2 * rho / (half(t) + .1 * w), 0, .5)) * clamp(v, -1, 1), roll = v => -.16 * w * clamp(v, -1, 1);
  /** a point of the tower on the screen: x to the side of its middle, y up from the board. It bends like a stalk, the top a little later than the bottom */
  const place = (x, y, t, d) => {
    const v = lean(t, d), a = tilt(t, v), q = clamp(y / HT, 0, 1.3), u = clamp(lean(t - .07 * q, d), -1.3, 1.3), k = Math.atan(2 * BEND * u * q / HT), z = zoom(t), px = roll(v), X = BEND * u * q * q + x * Math.cos(k) - px, up = y - x * Math.sin(k) + th, c = Math.cos(a), s = Math.sin(a);
    return { x: CX + (px + X * c + up * s) * z, y: FL + 2 + (X * s - up * c - 2 * rho) * z, rot: a + k, w: w * z };
  };
  const stand = (q, t, d, s) => { const p = place(placeOf(q, t, d) * gap, foot(s, q.r, t, d), t, d); if (q === last) p.w *= SMALL; return p; };
  /** through the air from the floor at (x0, y0) onto p, turning over on the way, and never higher than LIM */
  const fly = (x0, y0, w0, p, u, over, spin, done = 1) => { const [mx, my] = middle(p), top = clamp(my - (done < 1 ? .3 + .5 * tall : 1) * p.w - LIM, 6, over), v0 = y0 - w0 * .37, rise = Math.max(20, v0 - my), b = 8 * rise + 16 * top, a = (b + Math.sqrt(b * b - 64 * rise * rise)) / 32, ww = lerp(w0, p.w, u); return about(lerp(x0, mx, u), lerp(v0, my, u) - 4 * a * u * (1 - u), p.rot * u + spin * TAU * E.io3(clamp(u / done)), ww); };
  // ---- the smallest waits beside it, ducks when all of it comes its way, and runs up over the shoulders that stick out
  const WAIT = { x: Math.min(W - Math.max(lay(96, 100), .5 * w * SMALL + 34), CX + half(NUM) + .62 * w + 40), y: Y, w: w * SMALL, rot: 0 }, ledges = C.map((_, r) => r).filter(r => r < R - 2 && C[r] > C[r + 1]), few = Math.min(4, ledges.length), steps = Array.from({ length: few }, (_, k) => ledges[Math.floor((k + .5) * ledges.length / few)]), UP = Math.min(.3, .15 + .05 * (4 - few)) + (few ? 0 : .15), START = NUM - UP - .125 * few;
  const little = (t, d, s) => {
    if (t < B - .5) return null; const u = P(t, B - .5, B), duck = P(t, B + .28, BANG) * (1 - P(t, B + .7, B + .84));
    if (t < START) { const p = { ...WAIT, x: lerp(W + 90, WAIT.x, u), y: Y - (u < 1 ? 46 * bump((u * 2) % 1) : 0), rot: u < 1 ? -.1 : .16 * duck, state: 'happy', look: [-.5, -.8] }; if (t > B + .2 && t < B + .9) Object.assign(p, { state: 'wow', look: [-.7, -1] }); return squash(p, .26 * duck + .2 * bump(P(t, START - .12, START))); }
    const k = t >= NUM - UP ? few : Math.floor((t - START) / .125), v = k === few ? P(t, NUM - UP, NUM) : clamp((t - START) / .125 - k), on = j => { if (!j) return WAIT; const r = steps[j - 1], q = place(((C[r] - 1) / 2 + .24) * gap, foot(s, r + 1, t, d), t, d); return { ...q, w: WAIT.w, rot: q.rot * .6 }; }, a = on(k);
    if (k === few) return { ...fly(a.x, a.y, a.w, stand(last, t, d, s), v, .3 * w, few ? 0 : -1, .66), state: 'wow', look: [-.5, .3], air: 1 };
    const b = on(k + 1); return { x: lerp(a.x, b.x, v), y: lerp(a.y, b.y, v) - .32 * w * bump(v), w: WAIT.w, rot: lerp(a.rot, b.rot, v) - .12, state: 'happy', look: [-.8, -.6], air: 1 };
  };
  /** the row somebody has just come down on */
  const hit = t => all.reduce((m, q) => (q.i && t >= q.at && t < q.at + .2 ? Math.max(m, q.r) : m), -1), over = t => P(t, B + .22, B + .36) * (1 - P(t, B + 1, B + 1.2)), teeter = t => Math.sin((t - NUM) * 8.4);
  /** any of them at t, or null as long as it is not there. s: sunk(t, d) */
  const pose = (q, t, d, s) => {
    const p = { color: q.color, dim: q.dim, state: 'idle', look: [.5 * Math.sin(t * 5 + q.i * 2.1), .8], glow: q.i ? (n > 40 ? 0 : .18) : .5, front: 0 }, v = lean(t, d), won = t >= NUM, soon = t - q.at;
    if (q === last && !TWO && !won) { const o = little(t, d, s); return o && { ...p, ...o, front: 2 }; }
    if (soon < 0) { const F = q.i < 3 ? .44 : clamp(.46 - .02 * q.i, .32, .44), u = 1 + soon / F; if (u <= 0) return null; const e = stand(q, t, d, s), z = e.w * 1.2; return { ...p, ...fly(CX + q.s * (W / 2 + z), FL - lay(120, 90) - 60 * hash(q.i, 3), z, e, u, .5 * e.w, -q.s), state: 'wow', look: [-q.s * .6, .2], air: 1, front: 1 }; }
    if (TWO && q.i && t > NUM - .5 && !won) { const e = stand(q, t, d, s), u = P(t, NUM - .5, NUM), [mx, my] = middle(e); return { ...p, ...about(mx, my - Math.min(1.1 * h, my - .88 * e.w - LIM) * bump(u), e.rot + TAU * E.io3(u), e.w), state: 'wow', air: 1 }; }
    Object.assign(p, stand(q, t, d, s)); squash(p, s[q.r] + .2 * (q.i ? thud(t, q.at, 11, 20) : thud(t, 0, 11, 20)) + (TWO && q.i ? .2 * thud(t, NUM, 11, 20) : 0)); const row = hit(t); p.panic = over(t);
    if (row > q.r && row - q.r < 3) { p.state = 'wow'; p.look = [0, -1]; } if (p.panic > .4 || (FEW && Math.abs(v) > .4 && t > .9 && !won)) { p.state = 'wow'; p.look = [Math.sign(v) * .9, .2]; p.panic = Math.max(p.panic, P(Math.abs(v), .4, .6)); }
    if (won) { const back = NUM + 1 + .3 * hash(q.i, 5); if (t < back || q === last) Object.assign(p, { state: 'happy', look: [0, -.5], joy: 1 - P(t, back - .1, back) }); }
    if (d && t > OFF(d) - .02 && t < OFF(d) + .8) Object.assign(p, { state: 'wow', look: [clamp((OUT.x - p.x) / 400, -1, 1), .9], joy: 0, panic: .8 });
    // the one at the very top never quite gets its balance
    if (q === last && won && !(d && t > OFF(d))) { const a = t - NUM; p.rot += .2 * Math.exp(-a * .5) * teeter(t); p.totter = 1; if (a > .5) { p.state = teeter(t) > .2 ? 'wow' : 'happy'; p.look = [teeter(t) * .8, .8]; } } return p;
  };
  const chief = (t, d) => {
    const b = OFF(d); if (t < b) { const p = pose(first, Math.max(0, t), d, sunk(Math.max(0, t), d)); if (t <= .02) Object.assign(p, { state: 'happy', look: [.8, 0] }); p.work = P(t, .06, .26, E.outBack) * (1 - P(t, b - .16, b - .04)); p.sweat = P(t, NUM + .7, NUM + .8) * (1 - P(t, b - .15, b - .05)); return p; }
    const a = stand(first, b, 0, sunk(b, 0)), u = P(t, b, d); return squash({ color: lead.color, state: u < 1 ? 'wow' : 'happy', look: [.9, 0], glow: .5, front: 3, x: lerp(a.x, OUT.x, .4 * E.out2(u) + .6 * u), y: lerp(a.y, Y, u * u) - lay(150, 170) * bump(u), w: lerp(a.w, OUT.w, u), rot: a.rot * (1 - u) + .22 * bump(u), work: 0, free: 1 }, .2 * thud(t, d));
  };

  // ---- everybody has a screen in front of it, with lines that keep coming, and two hands that type
  const SH = clamp((agent.eyes ?? .26) - .085, .15, .24), SW = Math.min(.54, wide * .56), INK = ['#7dffcf', '#cfe0ff', '#ffe08a', '#8fd0ff'];
  const screen = (g, p, t, k, on) => {
    const u = p.w, a = SW * u / 2, b = SH * u, e = Math.max(1.5, .02 * u), m = u < 60 ? 2 : 3, s = b / (m + .35), now = t * 8 + k * 2.7, step = Math.floor(now); g.save(); g.translate(p.x, p.y); g.rotate(p.rot || 0); g.scale((p.sx ?? 1) * on, (p.sy ?? 1) * on); if (n <= 40) glow(g, 0, -b * .6, u * .42, '#9fd0ff', .34);
    g.fillStyle = '#c9d4ff'; g.fillRect(-a - e, -b - e, 2 * (a + e), b + 2 * e); g.fillStyle = '#0d1440'; g.fillRect(-a, -b, 2 * a, b);
    for (let j = 0; j < m; j++) { const o = step - (m - 1 - j), x = a * (hash(o, k, 4) > .6 ? .4 : .16), long = (.3 + .62 * hash(o, k, 3)) * (j === m - 1 ? now % 1 : 1); g.fillStyle = INK[Math.floor(hash(o, k, 5) * 4)]; g.fillRect(-a + x, -b + s * (j + .42), Math.min(2 * a - x - a * .16, 1.7 * a * long), Math.max(1.5, s * .52)); } g.restore();
  };
  const worker = (g, q, p, t) => {
    const k = q.i, hw = wide * .5, on = p.work ?? 1, beat = bump((t * 2 + k * .13) % 1), loose = q.edge;
    const type = s => [s, s * SW * .42, .03 + .075 * Math.max(0, Math.sin(t * 34 + k * 1.7 + (s > 0 ? 0 : 2.2))), .05, .4], high = s => [s, s * (hw + .12), tall * (1.06 + .1 * beat), .06, .6], flail = s => [s, s * (hw + .2), tall * (.72 + .32 * Math.sin(t * 23 + k * 2 + s * 1.2)), .06, .55];
    const does = s => (p.sweat > .3 && s > 0 ? [1, .06 + .2 * Math.sin(t * 17), tall * .86, .16, .5] : p.air || p.free ? high(s) : p.totter ? [s, s * (hw + .2), tall * (.62 + .42 * (s > 0 ? 1 : -1) * teeter(t) + .3 * (1 - P(t, NUM + .3, NUM + .6))), .06, .55] : p.joy > .5 && loose ? high(s) : p.panic > .3 && loose ? flail(s) : on > .5 ? type(s) : null);
    act(g, agent, p, t, k + 3); if (on > 0 && p.w >= 20) screen(g, p, t, k, on); if (p.w >= 34) for (const s of [-1, 1]) { const o = does(s); if (o) arm(g, agent, p, s, spotOn(p, o[1], o[2]), { bend: o[3], up: o[4] }); }
  };
  const board = (g, t, d) => {
    const v = lean(t, d), z = zoom(t), px = roll(v), r = rho * z, x = CX + px * z, l = half(t), c = Math.max(4, r / 6); glow(g, CX, FL - 6, (l + w) * z, WARM, .16 + .2 * Math.exp(-Math.max(0, t - NUM) * 3) * (t >= NUM));
    // the roller: a disc in squares with a cross on it, so that one sees it turn
    const m = Math.ceil(r / c); for (let j = -m; j < m; j++) for (let i = -m; i < m; i++) { const a = (i + .5) * c, b = (j + .5) * c, f = Math.hypot(a, b) / r; if (f > 1) continue; const q = Math.atan2(b, a) - px / rho; g.fillStyle = f > .78 ? '#c98a1c' : f < .22 ? '#a8431c' : Math.sin(q * 4) > 0 ? PAL.gold : '#ff8a4d'; g.fillRect(x + i * c, FL + 2 - r + j * c, c + .4, c + .4); }
    g.save(); g.translate(x, FL + 2 - 2 * r); g.rotate(tilt(t, v)); g.scale(z, z); const x0 = -l - px, y0 = -th; g.fillStyle = '#3d2f9e'; g.fillRect(x0, y0, 2 * l, th); g.fillStyle = '#6a55e0'; g.fillRect(x0, y0, 2 * l, th * .62); g.fillStyle = '#a99bff'; g.fillRect(x0, y0, 2 * l, th * .2); g.fillStyle = PAL.pink; for (const e of [x0, x0 + 2 * l - .16 * w]) g.fillRect(e, y0, .16 * w, th); g.restore();
  };
  /** two lights on the floor that look at them from both sides */
  const lights = (g, t) => { const on = P(t, -.4, 0), won = t >= NUM; if (on <= 0) return; for (const s of [-1, 1]) { const x = CX + s * lay(478, 800), y = FL - 34, tx = CX + s * 40, ty = lay(1010, 600), step = lay(22, 34), m = Math.round(Math.abs(tx - x) / step), hot = won ? .5 + .5 * Math.exp(-((t - NUM) % .5) * 5) : .5; for (let k = 0; k < m; k++) { const u = (k + .5) / m, a = lerp(16, lay(120, 128), u); g.fillStyle = rgba(won ? PAL.gold : '#8ea0ff', (won ? .2 : .13) * hot * 1.6 * on * (1 - u) ** 1.2); g.fillRect(Math.round(lerp(x, tx, u) - step / 2), Math.round(lerp(y, ty, u) - a / 2), step, a); } g.fillStyle = '#26358f'; g.fillRect(x - 26, FL - 12, 52, 14); g.fillStyle = '#3d4ab0'; g.fillRect(x - 22, y - 20, 44, 34); g.fillStyle = won ? PAL.gold : '#c9d4ff'; g.fillRect(x - s * 22 - 6, y - 16, 12, 26); } };

  const str = fmtInt(n), words = D.together.subagents > 0 && T.crowds ? T.crowds : T.crowd, so = t => all.reduce((m, q) => m + (t >= q.at), 0), cols = numGrid(str, 30).cols, FROM = .5;
  // in landscape: words and number share a line, and it is a size smaller for as long as it would not fit into the frame
  const [px, cell, { x0, xn, row }] = [[88, 6], [76, 5], [64, 4]].map(([a, u]) => { const q = around(words, str, a), v = cols * (6 - u) / 2; return [a, u, { ...q, x0: q.x0 + v, xn: q.xn + v, x1: q.x1 - v }]; }).find(([, u, q]) => u === 4 || q.x1 - q.x0 <= 1690);
  return {
    id: 'crowd', peak: NUM + .25, enters: ['along'], leaves: ['along', 'up'], y: 0, in: { crew: { lead: chief(0, 6) }, item: null }, out: d => ({ crew: { lead: { ...chief(d, d), sx: 1, sy: 1, rot: 0 } }, item: null }), claims: [{ say: str, is: 'together.peak' }, ...(TWO ? [] : [{ say: fmtInt(n - 1), is: 'together.peak - 1' }])],
    own: (t, d) => ({ lead: chief(clamp(t, 0, d), d), item: null }),
    draw(g, t, d, own) {
      const s = sunk(t, d), jolt = (a, v) => (t < a ? 0 : v * Math.exp(-(t - a) * 9) * Math.sin((t - a) * 62)), end = CX + (half(BANG) + roll(1)) * zoom(BANG); g.save(); g.translate(0, jolt(BANG, 11) + jolt(NUM, 13)); lights(g, t); board(g, t, d);
      const list = all.filter(q => q.i).map(q => [q, pose(q, t, d, s)]); if (own) list.push([first, chief(t, d)]); list.filter(([, p]) => p).sort(([a, p], [b, q]) => p.front - q.front || a.r - b.r || Math.abs(b.end) - Math.abs(a.end)).forEach(([q, p]) => worker(g, q, p, t));
      // drops of sweat off the lead: while it holds all of them, and when it wipes them away
      if (own && t < OFF(d)) for (let k = 0; k < 7; k++) { const a = k < 4 ? B + .3 + k * .16 : NUM + .75 + (k - 4) * .17, u = (t - a) / .42; if (u < 0 || u > 1) continue; const p = chief(a, d), o = k % 2 ? 1 : -1, z = Math.max(6, .075 * p.w), [hx, hy] = spotOn(p, o * wide * .5, tall * .86); g.fillStyle = rgba('#8fd8ff', 1 - u * u); g.fillRect(hx + o * u * .5 * p.w - z / 2, hy - .3 * p.w * bump(u * .8) + .5 * p.w * u * u - z / 2, z, z * 1.4); }
      if (n < 24) for (const q of all) if (q.i && q !== last && t >= q.at && t < q.at + .3) { const p = stand(q, q.at, 0, sunk(q.at, 0)); sparks(g, p.x, p.y, t - q.at, .3, 8, .8 * p.w, .34 * p.w, WARM, clamp(.07 * p.w, 8, 13), 0, Math.PI); }
      sparks(g, end, FL, t - BANG, .45, 16, 210, 120, WARM, 15, 0, Math.PI);
      if (t >= NUM) { const p = stand(last, NUM, 0, sunk(NUM, 0)); for (const [a, b] of [[-.75, .02], [Math.PI - .02, Math.PI + .75]]) { sparks(g, p.x, p.y, t - NUM, .75, 12, lay(420, 700), lay(330, 360), PAL.gold, 19, a, b); sparks(g, p.x, p.y, t - NUM - .07, .65, 9, lay(300, 480), lay(230, 250), PAL.pink, 16, a, b); } sparks(g, CX, FL, t - NUM - .06, .5, 22, (half(NUM) + 150), 110, WARM, 15, 0, Math.PI); } sparks(g, OUT.x, FL, t - d, .35, 10, 170, 70, WARM, 12, 0, Math.PI); g.restore();
      const now = t < NUM ? fmtInt(so(t)) : str, al = P(t, FROM, FROM + .08); if (!WIDE) tell(g, t, NUM, now, words, { h: tallUp(str), from: FROM, now, count: q => counted(+q.replace(/,/g, ''), words[1]), off: d + .3 });
      else if (al > 0) { if (words[0]) glance(g, words[0], x0, 264, px, { alpha: al }); glance(g, words[1], xn + numGrid(now, 30).cols * cell + 26, 264, px, { alpha: al }); land(g, Math.max(t, NUM), NUM, now, '', xn, 264 - 30 * cell, 30 * cell, { row: t < NUM ? null : row, kick: t < NUM ? 0 : .24, alpha: al }); }
      return { bloom: .5, flash: t >= NUM ? .26 * Math.exp(-(t - NUM) * 9) : 0, flashColor: PAL.gold };
    },
    sfx(s, t0, d) {
      const UP_ = [57, 60, 62, 64, 67, 69, 72, 74, 76, 79, 81, 84]; s.stamp(t0, .6); s.pluck(t0, 45, .5, .2, 0);
      // a note for everybody who lands, higher and higher; where they come too thick for that, one for every thirty-second
      let was = -9; all.filter(q => q.i && (q !== last || TWO)).forEach((q, k, a) => { if (q.at - was < .06) return; const thin = q.at - was > .11; was = q.at; const m = UP_[Math.min(11, Math.round(k * Math.min(1, 11 / a.length)))]; s.pluck(t0 + q.at, m, thin ? .8 : .5, .2, q.s * .35); s.pop(t0 + q.at, m + 12, thin ? .5 : .3, q.s * .35); s.stamp(t0 + q.at, thin ? .5 : .28); if (k < 3) s.whoosh(t0 + q.at - .36, .34, .3, false); });
      s.whoosh(t0 + B + .1, .4, .5, false); s.stamp(t0 + BANG, 1); s.impact(t0 + BANG, .5); s.pluck(t0 + BANG, 45, .8, .3, .4); [0, 1, 2].forEach(k => s.tick(t0 + B + .56 + k * .06, .6)); s.whoosh(t0 + B + .68, .4, .6, true);
      steps.forEach((_, k) => { s.pop(t0 + START + .125 * (k + 1), [72, 76, 79, 84][k], .6, .3 - .08 * k); }); s.whoosh(t0 + NUM - UP, UP, .4, true);
      s.stamp(t0 + NUM, 1.1); s.impact(t0 + NUM, .9); s.crash(t0 + NUM, .4, 1.4); [69, 76, 81].forEach((m, k) => s.bell(t0 + NUM + k * .02, m, .5 - .08 * k, 1.5, (k % 2 ? 1 : -1) * .3)); s.sparkle(t0 + NUM + .06, .5, 84);
      const b = OFF(d); s.whoosh(t0 + b, .4, .4, false); s.stamp(t0 + b + .32, .6); s.pluck(t0 + b + .32, 57, .6, .2, 0); if (ctx.by?.out !== 'along') s.stamp(t0 + d, .5);
    },
  };
}
