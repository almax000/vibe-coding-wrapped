// A race. Everybody this person ever worked with rides a horse from a merry-go-round, and whoever has been there for the most days so far is in front. Who has left gets no more of them, so the others go past. The months run by under them, hoops on fire come
// at them on the beat, and they leap through one after the other. Who comes later joins at the end; who is quicker goes past. The last hoop is as high as the night, and behind it there is no light at all:
// a row of eyes. A light looks for somebody, quicker and quicker. Then nothing, for half a beat. And then it knows.
import { WIDE, W, H, CX, lay, measure, PAL, E, P, F, clamp, lerp, hash, mix, rgba, glow, fmtInt, numGrid, blinkAt, company } from '/engine/index.js';
import { FL, S8, S16, act, around, bump, flap, glance, item, land, say, seal, sparks, squash, tallUp, tell, TELL, thud } from '../base.js';
import { T as WORDS, counted, month } from '../words.js';
import { POLE, SEAT, WARM, hoop, horse, lamps, shaft, through } from '../props.js';
import { hoof } from '../sounds.js';

// a calendar in plain arithmetic: days since 1970-01-01, and back
const dayOf = s => { const [y, m, d = 1] = s.split('-').map(Number), a = y - (m < 3), e = Math.floor(a / 400), o = a - e * 400, q = Math.floor((153 * (m + (m > 2 ? -3 : 9)) + 2) / 5) + d - 1; return e * 146097 + o * 365 + Math.floor(o / 4) - Math.floor(o / 100) + q - 719468; };
const ymd = n => { const z = n + 719468, e = Math.floor(z / 146097), o = z - e * 146097, y = Math.floor((o - Math.floor(o / 1460) + Math.floor(o / 36524) - Math.floor(o / 146096)) / 365), q = o - (365 * y + Math.floor(y / 4) - Math.floor(y / 100)), p = Math.floor((5 * q + 2) / 153), m = p < 10 ? p + 3 : p - 9; return [y + e * 400 + (m < 3), m]; };

// The leader goes through a hoop at each of these. In the first two bars they come where the bells of the music are (three eighths, three, two); then once with every beat
const HOOPS = [.75, 1.5, 2, 2.75, 3.5, 4, 4.5, 5, 5.5], END = 5.5, GATE = 6, FLASH = 8, LANDED = 8.5, AIR = .46, SPEED = 205;
// where the light looks: quarters of a beat closer together each time, and then it is out
const HUNT = [6.75, 7, 7.25, 7.375, 7.5, 7.5625, 7.625, 7.6875], OUT = 7.75;
// In portrait the way has a second storey as soon as there are four of them: every other one rides up there. ROOM: from the first to the last of them
const DECK = 584, ROOM = 690;
const DT = 772, BW = 132, BH = 98, STAGE = { x: CX, y: FL + 6, w: lay(220, 236) }, [TOPIC, UNIT] = WORDS.longest, PX = 88;

/** PORTRAIT: the upper storey of the way, on posts that go by with the ground */
const deck = (g, y, t, far, k, alpha) => {
  g.save(); g.globalAlpha *= alpha; const every = 60 * k, at = far % every; for (let x = -at; x < W + 40; x += every) { g.fillStyle = '#1b2768'; g.fillRect(x - 9, y + 20, 18, FL - y - 20); g.fillStyle = '#26358f'; g.fillRect(x - 26, y + 24, 52, 12); }
  g.fillStyle = '#111a4e'; g.fillRect(0, y, W, 30); g.fillStyle = '#4053c4'; g.fillRect(0, y, W, 22); g.fillStyle = '#6f80ec'; g.fillRect(0, y, W, 5); const step = 6 * k, a = Math.floor(far / step); for (let i = a; i < a + W / step + 2; i++) { const b = (((i + Math.floor(t * 8)) % 3) + 3) % 3 === 0; g.fillStyle = b ? '#fff6d8' : '#c98a1c'; g.fillRect(i * step - far, y + 9, 9, 9); } g.restore();
};
/** PORTRAIT: a step of the stage, x0 from either side of the frame, h high */
const riser = (g, x0, y, h, t) => {
  const w = W - 2 * x0, n = Math.round(w / 69), m = Math.round(w / 39); g.fillStyle = '#111a4e'; g.fillRect(x0, y, w, h); for (let i = 0; i < n; i++) { g.fillStyle = i % 2 ? '#1b2768' : '#141d56'; g.fillRect(x0 + i * w / n, y + 26, w / n + .4, h - 26); } g.fillStyle = '#4053c4'; g.fillRect(x0 - 14, y, w + 28, 26); g.fillStyle = '#6f80ec'; g.fillRect(x0 - 14, y, w + 28, 6);
  for (let i = 0; i < m; i++) { const b = (i + Math.floor(t * 8)) % 3 === 0, x = x0 + (i + .5) * w / m; g.fillStyle = b ? '#fff6d8' : '#c98a1c'; g.fillRect(x - 5, y + 11, 10, 10); if (b) glow(g, x, y + 16, 26, WARM, .5); }
};

export function race(ctx) {
  const { D, agent, by } = ctx, { list, order: longest, star, lead } = company(D), N = list.length; if (N < 2) return null;
  const first = list.map(q => dayOf(q.first)), last = list.map(q => dayOf(q.last)), end = Math.max(...last), key = i => (i === lead ? 'lead' : list[i].id);       // everybody goes on to the next act under its own name: the one in the light is not always the one that leads the film
  // the days somebody has been there by day n: one more with every day, from the first to the last. Who only dropped in now and then gets the few that count spread over that time
  const daysAt = (i, n) => clamp((n - first[i] + 1) / (last[i] - first[i] + 1)) * list[i].stayed;
  // when each of them turns up, and when somebody else goes in front: a stretch gets time by the root of its length, moved to the beat; the front changes in the middle of a leap, on the beat
  const ev = first.map((n, i) => ({ n, i })); { let top = 0; for (let n = first[0]; n <= end; n++) { let b = top; for (let i = 0; i < N; i++) if (first[i] <= n && daysAt(i, n) > daysAt(b, n) + .5) b = i; if (b !== top) { ev.push({ n, top: b, was: top }); top = b; } } } ev.sort((a, b) => a.n - b.n);
  const plan = least => { const gap = ev.map((e, k) => Math.sqrt(Math.max(1, (ev[k + 1]?.n ?? end + 4) - e.n))), all = gap.reduce((a, b) => a + b, 0); let s = 0, was = -9; return ev.map((e, k) => { const raw = END * s / all; s += gap[k]; const hits = HOOPS.filter(h => (h * 2) % 1 === 0 && h > was + .3 && h < END - .5); was = e.top == null || !hits.length ? Math.max(was + least, Math.round(raw / S8) * S8) : hits.reduce((a, h) => (Math.abs(h - raw) < Math.abs(a - raw) ? h : a)); return Math.max(0, was); }); };
  const T = plan(S8).at(-1) <= END - S8 ? plan(S8) : plan(S16), A = list.map((_, i) => T[ev.findIndex(e => e.i === i)]), passes = ev.map((e, k) => ({ ...e, t: T[k] })).filter(e => e.top != null), now = through([...T, END], [...ev.map((e, k) => e.n + k * .001), end + .5]);
  // who is in front of whom, sixty times a second: a place is lost only when somebody is really ahead, and it takes a moment to go past
  const HZ = 60, rows = Math.ceil((GATE + 1) * HZ), order = [], place = list.map(() => new Float32Array(rows)); for (let f = 0; f < rows; f++) {
    const t = f / HZ, n = now(t); for (let i = 0; i < N; i++) if (A[i] <= t && !order.includes(i)) order.push(i); const need = t > END - .5 ? 0 : 1;
    for (let again = 0; again < N; again++) for (let k = order.length - 1; k > 0; k--) { const a = order[k], b = order[k - 1], front = passes.find(p => p.top === a && p.was === b); if (front ? t >= front.t && daysAt(a, n) >= daysAt(b, n) - 10 : daysAt(a, n) > daysAt(b, n) + need) [order[k], order[k - 1]] = [b, a]; }
    order.forEach((i, k) => { place[i][f] = k; }); for (let i = 0; i < N; i++) if (!order.includes(i)) place[i][f] = -1;
  }
  // PORTRAIT: who rides on which storey (nobody ever changes it), and how far everybody is behind the first, in horses: a whole one behind somebody on the same storey, half a one behind somebody on the other
  const TWO = !WIDE && N > 3, behind = list.map(() => new Float32Array(rows)), long = new Float32Array(rows), SAME = .92, lane = (() => {
    const lined = Array.from({ length: rows }, (_, f) => place.map((p, i) => [p[f], i]).filter(q => q[0] >= 0).sort((a, b) => a[0] - b[0]).map(q => q[1])), step = (L, a, b) => (!TWO || L[a] === L[b] ? (TWO ? SAME : 1) : .5); let best = null, least = Infinity;
    if (TWO) for (let m = 0; m < 1 << (N - 1); m++) { const L = list.map((_, i) => (i ? (m >> (i - 1)) & 1 : 0)); let sum = 0, most = 0; for (let f = 0; f < rows; f += 6) { let all = 0; const o = lined[f]; for (let k = 1; k < o.length; k++) all += step(L, o[k - 1], o[k]); sum += all / rows; most = Math.max(most, all); } if (sum * 6 + most * 3 < least - 1e-9) { least = sum * 6 + most * 3; best = L; } }
    best ||= list.map(() => 0); if (!WIDE) lined.forEach((o, f) => { behind.forEach(b => { b[f] = -1; }); let all = 0; o.forEach((i, k) => { if (k) all += step(best, o[k - 1], i); behind[i][f] = all; }); long[f] = all; }); return best;
  })();
  const calm = (tab, i, t) => { let s = 0, w = 0; for (let q = -9; q <= 9; q++) { const f = clamp(Math.round(((i < 0 ? Math.max(0, t) : Math.max(t, A[i])) + q / 40) * HZ), i < 0 ? 0 : Math.ceil(A[i] * HZ), rows - 1), v = tab[f]; if (v < 0) continue; const k = 1 + Math.cos(Math.PI * q / 10); s += v * k; w += k; } return w ? s / w : 0; };
  const UP = TWO ? Math.min(...A.filter((_, i) => lane[i])) : 99, lift = t => P(t, UP - .45, UP - .1, E.out3), under = (i, t) => FL - lane[i] * DECK * lift(t);
  const slot = (i, t) => { let s = 0, w = 0; for (let q = -9; q <= 9; q++) { const f = clamp(Math.round((Math.max(t, A[i]) + q / 40) * HZ), Math.ceil(A[i] * HZ), rows - 1), v = place[i][f]; if (v < 0) continue; const k = 1 + Math.cos(Math.PI * q / 10); s += v * k; w += k; } return w ? s / w : order.length; };
  // with few of them there is room to be big. k: the size of a cell; gap: from one horse to the next, in cells. In the last stretch they close up
  const crowd = t => A.reduce((k, a) => k + P(t, a - .1, a + .3, E.io3), 0), tight = t => P(t, END - .25, GATE, E.io3), long1 = t => calm(long, -1, t), big1 = t => lerp(10.4, 7.4, lift(t)), gapPx = t => (WIDE ? Math.min(330, 1390 / Math.max(1, crowd(t) - 1)) : Math.min(31 * big1(t), ROOM / Math.max(1, long1(t)))), K = t => Math.min(lay(big1(t), 9.6), gapPx(t) / 31), gap = t => gapPx(t) / K(t) * lerp(1, lay(.72, .56), tight(t)), front = t => (WIDE ? lerp(CX + 30 + gapPx(t) * (crowd(t) - 1) / 2, 1430, tight(t)) : lerp(CX - 20 + gapPx(t) * long1(t) / 2, 800, tight(t)));
  const S = t => { const q = Math.max(0, t), v = Math.max(0, q - END); return SPEED * (q - .16 * (1 - Math.exp(-q / .16))) + 300 * v * v; }, hoopX = (h, t) => front(t) + (S(h) - S(t)) * K(t), X = (i, t) => front(t) - (WIDE ? slot(i, t) : calm(behind[i], i, t)) * gap(t) * K(t) - (i ? 900 * (1 - P(t, A[i] - .34, A[i] + .1, E.out3)) : 0);
  const pass = list.map((_, i) => [...HOOPS, GATE].map(h => { if (h < A[i] - .1) return null; let p = h; for (let q = 0; q < 8; q++) p = h + (front(p) - X(i, Math.max(p, A[i] + .1))) / (K(p) * (S(p + .02) - S(p - .02)) / .04); return p < A[i] + .12 ? null : p; }));
  const riding = (i, t) => {
    const k = K(t), x = X(i, t); let up = 0, u = null; pass[i].forEach((p, m) => { if (p == null) return; const big = m === HOOPS.length, half = AIR / 2 * (big ? 1.35 : 1), v = (t - p) / half; if (Math.abs(v) >= 1) return; const y = (big ? 44 : 30) * (1 - v * v); if (y > up) { up = y; u = v; } }); const over = passes.find(p => p.top === i && Math.abs(t - p.t - .06) < .34); if (over) up += 13 * bump((t - over.t + .28) / .68);
    const gait = (t * 4 + i * .29) % 1, bob = u == null ? 1.7 * Math.abs(Math.sin((gait + .1) * Math.PI)) : 0, y = under(i, t) + 2 - (up + bob) * k, rot = u == null ? .035 * Math.sin(gait * Math.PI * 2) : .34 * u, c = Math.cos(rot), s = Math.sin(rot), at = (cx, cy) => [x + cx * k * c + cy * k * s, y + cx * k * s - cy * k * c], [px, py] = at(SEAT.x, SEAT.y + (u == null ? .5 * Math.abs(Math.sin((gait + .35) * Math.PI)) : .5)), [hx, hy] = at(POLE.x + .5, POLE.y);
    return { x, y, k, rot, gait, air: u == null ? null : (u + 1) / 2, rider: { x: px, y: py, w: SEAT.w * k, rot, color: list[i].color, state: 'happy', look: [.85, 0], glow: .34, arms: [[1, hx, hy]] } };
  };
  // ---- in the dark, and after it
  const rest = list.map((_, i) => i).filter(i => i !== star), LATE = i => rest.indexOf(i) * S16 / 2, step = Math.min(186, 1490 / (N - 1)), FRONT = N > 7 ? 4 : 2, HALF = N > 4 ? rest.length - FRONT : 0, BODY = lay(HALF ? BW : 164, BW);
  // PORTRAIT: more than four of them sit in two rows, one step above the other, and whoever will be found sits in the middle of the lower one, so that nobody is hidden when it stands in front of them. The short names go down there, where there is less room
  const low = rest.slice().sort((a, b) => list[a].name.length - list[b].name.length || a - b).slice(0, FRONT), SEATS = HALF ? [rest.filter(i => !low.includes(i)), [...rest.filter(i => low.includes(i)).slice(0, FRONT / 2), star, ...rest.filter(i => low.includes(i)).slice(FRONT / 2)]] : [list.map((_, i) => i)], STEPS = HALF ? [1022, 1272] : [1206], row2 = i => SEATS.findIndex(o => o.includes(i)), top = i => (WIDE ? DT : STEPS[row2(i)]);
  const gapOf = r => Math.min(HALF ? 230 : N < 3 ? 400 : 270, [0, 0, 820, 820, 820, 890][Math.min(5, SEATS[r].length)] / SEATS[r].length || 250), seat = i => ({ x: WIDE ? CX + (i - (N - 1) / 2) * step : CX + (SEATS[row2(i)].indexOf(i) - (SEATS[row2(i)].length - 1) / 2) * gapOf(row2(i)), y: top(i) + 4, w: BODY, color: list[i].color, state: 'happy' }), crewOrder = longest;
  const gone = i => pass[i].at(-1) ?? GATE, sits = i => Math.min(gone(i) + .5, HUNT[0] - .06), pick = (() => { const two = longest[1], o = []; for (let k = 0; k < HUNT.length - 1; k++) o.push([3, 6, 1, 5, 0, 4, 2][k % 7] % N); o.push(two); return o.map((i, k) => (k && i === o[k - 1] ? (i + 2) % N : i)); })(), lit = t => { if (t < HUNT[0] || t >= OUT) return -1; let k = 0; while (HUNT[k + 1] <= t) k++; return pick[k]; };
  const gateX = t => front(GATE) + (S(GATE) - S(t)) * K(t);
  const pose = (i, t) => {
    if (t < gone(i)) return t < A[i] ? { ...riding(i, A[i]).rider, alpha: 0 } : riding(i, t).rider;
    const s = seat(i); if (t < FLASH) {
      const a = riding(i, gone(i)).rider, v = P(t, gone(i), sits(i)), on = lit(t) === i, k = HUNT.findLastIndex(h => h <= t), q = t - (HUNT[k] ?? 0), p = { ...s, x: lerp(a.x, s.x, E.out2(v)), y: lerp(a.y, s.y, v * v) - 190 * bump(v) * (1 - v), w: lerp(a.w, s.w, v), rot: v < 1 ? -Math.PI * 2 * E.io3(v) : 0, state: on ? 'wow' : 'idle', look: on ? [0, -.5] : [0, 0], glow: on ? .6 : 0, dim: on ? 0 : .955 }; if (!on) p.dim *= P(p.x, gateX(t) - 90, gateX(t) + 10); if (on) p.y -= 24 * bump(P(q, 0, .12)); return squash(p, .2 * thud(t, sits(i), 14, 22)); }
    const p = { ...s, look: [clamp((STAGE.x - s.x) / 420, -1, 1), .5], glow: .34, dim: 0 }, d = t - FLASH, beat = Math.abs(Math.sin(t * Math.PI * 2)); squash(p, .2 * thud(d, 0));
    if (i !== star) { p.y -= d < .24 ? 26 * bump(d / .24) : 18 * bump((((d * 2 + i * .21) % 1) + 1) % 1 / .7) * P(d, .5, .7); return p; }
    const v = P(t, FLASH, LANDED); p.x = lerp(p.x, STAGE.x, v); p.y = lerp(s.y, STAGE.y, v * v) - 230 * bump(v) * (1 - .25 * v); p.w = lerp(BODY, STAGE.w, v); p.rot = v < 1 ? Math.PI * 2 * E.io3(v) : 0; p.look = [0, -.3]; p.glow = .6; if (v >= 1) { p.y -= 34 * beat * (d > 1 ? 1 : 0) * (1 - P(d, 2.4, 2.6)); squash(p, .26 * thud(t, LANDED, 11, 20)); } return p;
  };
  /** what one sees of somebody in the dark */
  const eyes = (g, p, t, i) => { const a = clamp((p.dim ?? 0) * 1.6 - .5); if (a <= 0) return; const w = p.w, shut = blinkAt(t * 1.5 + i * .7, i * 7 + 3), c = Math.cos(p.rot || 0), s = Math.sin(p.rot || 0); g.save(); g.translate(p.x, p.y); g.transform(c, s, -s, c, 0, 0); g.globalAlpha *= a; for (const q of [-1, 1]) { const h = .17 * w * Math.max(.14, 1 - shut * 1.2); glow(g, q * .17 * w, -.34 * w, w * .3, p.color, .4); g.fillStyle = mix(p.color, '#ffffff', .55); g.fillRect(q * .17 * w - .05 * w, -.34 * w - h / 2, .1 * w, h); } g.restore(); };
  const L = seat(0).x - 118, R = seat(N - 1).x + 118, str = fmtInt(list[star].stayed), side = counted(+str, UNIT), { x0, xn, row } = around([TOPIC, side], str, PX), ix = i => (D.tools || []).indexOf(list[i]), KICK = clamp(940 / (numGrid(str, 30).cols * tallUp(str) / 30) - 1, .06, .2), NAME = Math.min(96, 12 * Math.floor(886 / Math.max(1, measure(document.createElement('canvas').getContext('2d'), list[star].name, F.pixel(12)))));
  const START = { kind: 'caret', x: X(0, 0), y: FL, w: 44, h: 74 };
  return {
    id: 'race', peak: 2.75, enters: ['along'], leaves: ['along', 'up', 'back'], y: 0, in: { crew: {}, item: START }, out: d => ({ crew: Object.fromEntries(crewOrder.map(i => [key(i), { ...pose(i, d), state: 'happy', front: +(i === star) }])), item: null }), claims: [star, ...rest].map(i => ({ say: fmtInt(list[i].stayed), is: `tools.${ix(i)}.stayed` })),
    view: t => ({ x: S(Math.min(Math.max(0, t), GATE + .5)) * 6.2, y: 0 }),
    own: t => ({ lead: t > A[lead] + .2 ? pose(lead, t) : null, item: null }),
    draw(g, t, d, own) {
      const tt = Math.max(0, t), gx = gateX(tt);
      if (t < GATE + .9 && gx > -260) {
        const k = K(tt), open = P(t, -.35, .1), far = S(tt) * k;
        lamps(g, { at: far * .62 + 300, t, y: 236, foot: FL, alpha: .9 * open, wide: W }); if (TWO && lift(tt) > 0) deck(g, FL - DECK * lift(tt), t, far, k, open);
        // the ground goes by: a stroke every thirty cells, a long one every fifth
        const every = 30 * k, i0 = Math.floor((far - CX) / every) - 1; for (let i = i0; i < i0 + W / every + 3; i++) { const x = i * every - far + front(tt), five = ((i % 5) + 5) % 5 === 0; g.fillStyle = rgba('#8d97d8', (five ? .75 : .4) * open); g.fillRect(x - 2, FL + 5, 4, five ? 24 : 11); }
        const [yy, mm] = ymd(Math.floor(now(tt))), al = P(t, 0, .1) * (1 - P(t, GATE - .1, GATE + .1)); if (al > 0) glance(g, month(yy, mm, true), CX, FL + 84, 60, { align: 'center', alpha: al });
        const rings = HOOPS.map((h, m) => ({ h, m, x: hoopX(h, tt), all: list.map((_, i) => pass[i][m]).map((p, i) => ({ p, i })).filter(q => q.p != null && q.p <= t).sort((a, b) => b.p - a.p) })).map(r => ({ ...r, went: r.all[0] })).filter(r => r.x > -140 && r.x < W + 140);
        const floors = TWO && lift(tt) > .5 ? [0, 1] : [0], hit = (r, l) => (TWO ? r.all.find(q => lane[q.i] === l) : r.went), ring = (r, part) => { for (const l of floors) { const w = hit(r, l), y = FL - l * DECK * lift(tt); hoop(g, { x: r.x, y: y - 44 * k, rx: 8.4 * k, ry: 26 * k, t, part, s: 1.55 * k, foot: y, seed: r.m + 20 * l, alpha: open * (l ? P(lift(tt), .5, 1) : 1), hot: w ? Math.exp(-(t - w.p) * 7) : 0, tint: w ? list[w.i].color : undefined }); } };
        for (const r of rings) ring(r, 'far');
        if (gx < W + 200) { g.fillStyle = '#03040a'; g.fillRect(gx, -40, W * 2, lay(H + 80, 1200)); }
        const G = part => { if (gx < W + 260) hoop(g, { x: gx, y: TWO ? 770 : lay(960, 500), rx: 118, ry: TWO ? 610 : lay(420, 396), t, part, s: 17, seed: 40, hot: .5 * Math.exp(-Math.max(0, t - GATE) * 5) * (t >= GATE), tint: '#ffe9a0' }); }; G('far');
        const on = list.map((_, i) => i).filter(i => t >= A[i] - .34 && (i || t >= 0)).sort((a, b) => slot(b, tt) - slot(a, tt)); for (const p of passes) if (Math.abs(t - p.t) < .5) on.push(...on.splice(on.indexOf(p.top), 1));
        const names = []; for (const i of on) {
          const early = t < A[i], q = riding(i, early ? A[i] + .001 : t); if (early) { q.x = X(i, t); const dx = q.x - X(i, A[i] + .001); q.rider = { ...q.rider, x: q.rider.x + dx, arms: q.rider.arms.map(([s, x, y]) => [s, x + dx, y]) }; }
          const out = t >= gone(i), dark = out ? 1 : P(q.x, gx - 60, gx + 30), z = i || t > .2 ? 1 : E.outBack(P(t, 0, .2)); if (out && t > gone(i) + .3) continue;
          horse(g, { ...q, k: q.k * z, color: seal(list[i].color), dim: dark });
          if (!out) { act(g, agent, { ...q.rider, w: q.rider.w * z, dim: dark, state: passes.some(p => p.was === i && Math.abs(t - p.t) < .3) ? 'wow' : 'happy', look: passes.some(p => p.was === i && Math.abs(t - p.t) < .3) ? [.4, -.9] : q.rider.look }, t, i * 5 + 1); if (dark < .5) { const a = t - A[i], big = 1 + .9 * Math.exp(-Math.max(0, a) * 6), px = WIDE ? Math.round(clamp(q.k * 5.6, 34, 52)) : Math.round(clamp(Math.min(q.k * 5.2, 2 * (gapPx(tt) * (TWO ? SAME : 1) - 6) / list[i].name.length), 28, 52)); names.push([list[i].name, q.rider.x + 1.5 * q.k, q.rider.y - q.rider.w * .74 - 2.4 * q.k - 76 * (big - 1), px, { align: 'center', fill: mix(list[i].color, PAL.paper, .3), zoom: big, alpha: P(t, A[i] - .2, A[i]) * (1 - dark * 2) * (1 - P(t, END - .1, END + .2)) }]); if (WIDE) glance(g, ...names.pop()); } }
        }
        for (const r of rings) { ring(r, 'near'); for (const l of floors) { const w = hit(r, l); if (w) sparks(g, r.x, FL - l * DECK * lift(tt) - 44 * k, t - w.p, .3, 12, 17 * k, 30 * k, list[w.i].color, 1.7 * k); } }
        G('near'); for (const [s, x, y, px, o] of names) { for (const [a, b] of [[-4, 0], [4, 0], [0, -4], [0, 4], [3, 3], [-3, 3]]) glance(g, s, x + a, y + b, px, { ...o, fill: '#0a0f30', alpha: o.alpha * .8 }); glance(g, s, x, y, px, o); }       // in portrait they are close together: a name is in front of whatever is behind it
        if (t >= 0) sparks(g, START.x, FL - 90, t, .4, 18, 190, 140, PAL.gold, 14);
      }
      if (t >= GATE) {
        const on = t >= FLASH ? 1 : 0, dn = t - FLASH; if (gx <= -260 || t >= GATE + .9) { g.fillStyle = on ? rgba('#05060f', lerp(.62, .34, P(dn, 0, .5))) : '#03040a'; g.fillRect(-4000, -3000, 9000, 7000); }
        const who = lit(t);
        if (who >= 0) { const s = seat(who), y = top(who), k = HUNT.findLastIndex(h => h <= t), f = 1 + .7 * Math.exp(-(t - HUNT[k]) * 16); shaft(g, CX, -120, s.x - 104, s.x + 104, y, 0, y, .95 * f); g.fillStyle = rgba(WARM, .75); g.fillRect(s.x - 112, y, 224, 8); glow(g, s.x, y - 40, 220, WARM, .4); }
        if (on) {
          // two lights from above, and both of them on the one that was looked for
          const p = pose(star, t); for (const q of [-1, 1]) shaft(g, CX + q * lay(520, 760), -160, p.x - 170, p.x + 170, FL, 0, FL, .62, WARM, 40); g.fillStyle = rgba(WARM, .8); g.fillRect(CX - 250, FL, 500, 6); glow(g, CX, FL - 90, 360, WARM, .34);
          if (!WIDE) STEPS.forEach((y, k) => riser(g, HALF && !k ? 104 : 60, y, (HALF && !k ? STEPS[1] : FL) - y, t)); else { g.fillStyle = '#111a4e'; g.fillRect(130, DT, 1660, FL - DT); for (let i = 0; i < 24; i++) { g.fillStyle = i % 2 ? '#1b2768' : '#141d56'; g.fillRect(130 + i * 69.2, DT + 26, 69.4, FL - DT - 26); } g.fillStyle = '#4053c4'; g.fillRect(116, DT, 1688, 26); g.fillStyle = '#6f80ec'; g.fillRect(116, DT, 1688, 6);
          for (let i = 0; i < 43; i++) { const b = (i + Math.floor(t * 8)) % 3 === 0; g.fillStyle = b ? '#fff6d8' : '#c98a1c'; g.fillRect(132 + i * 39.2, DT + 11, 10, 10); if (b) glow(g, 137 + i * 39.2, DT + 16, 26, WARM, .5); } }
          for (const q of [-1, 1]) shaft(g, CX + q * lay(520, 760), -160, p.x - 170, p.x + 170, FL, WIDE ? DT : STEPS[0], FL, .3, WARM, 40);
        }
        if (own) for (const i of rest) if (t >= gone(i)) { const p = pose(i, t); act(g, agent, { ...p, arms: on ? [[1, .56, .84 + .06 * bump((dn * 2 + i * .3) % 1), true], [-1, -.56, .84 + .06 * bump((dn * 2 + i * .3 + .5) % 1), true]] : who === i ? [[1, .56, .96, true], [-1, -.56, .96, true]] : [] }, t, i * 5 + 2); eyes(g, p, t, i); }
        if (on) for (const i of rest) { const q = dn - LATE(i), x = seat(i).x, y = WIDE ? DT - BH - 52 : top(i) - BODY * .74 - 36, z = 1 + .35 * Math.exp(-q * 11); if (q < 0) continue; const npx = WIDE ? (list[i].name.length > 9 ? 30 : 36) : Math.round(clamp(2 * (gapOf(row2(i)) - 12) / list[i].name.length, 28, 36)); glance(g, list[i].name, WIDE ? x : Math.min(x, 950 - measure(g, list[i].name, F.pixel(npx)) / 2), y - lay(58, 64), npx, { align: 'center', fill: mix(list[i].color, PAL.paper, .3) }); glance(g, fmtInt(list[i].stayed), x, y, 60, { align: 'center', zoom: z }); sparks(g, x, y - 22, q, .4, 14, 110, 70, list[i].color, 12); }
        if (own && t >= gone(star)) { const p = pose(star, t), rest1 = P(dn, 2.3, 2.55, E.io3), hand = q => lerp(t < LANDED ? 1.05 : .9 + .08 * bump((dn * 2 + q) % 1), .34, rest1); act(g, agent, { ...p, arms: on && rest1 < 1 ? [[1, .5, hand(0), true], [-1, -.5, hand(.5), true]] : who === star ? [[1, .56, .96, true], [-1, -.56, .96, true]] : [] }, t, 1); eyes(g, p, t, star); }
        // off: a number as wide as the frame would be on its way out for too long, so it shuts as the camera leaves
        if (on && !WIDE) { const z = 1 + .22 * Math.exp(-dn * 12), off = d - FLASH + .45, box = tell(g, dn, 0, str, [TOPIC, side], { y: TOPIC ? TELL.y : TELL.y - 40, kick: KICK, off }), y = box ? box.y1 + (TOPIC ? 84 : 98) : 0; g.save(); g.translate(CX, y - 30); g.scale(z, z * flap(dn, off)); g.translate(-CX, 30 - y); say(g, list[star].name, CX, y, NAME, { align: 'center', fill: list[star].color }); g.restore(); sparks(g, CX, 440, dn, .8, 34, 480, 300, PAL.gold, 20); sparks(g, seat(star).x, top(star) - 60, dn, .4, 18, 200, 150, '#ffffff', 16); }
        else if (on) { const z = 1 + .22 * Math.exp(-dn * 12); g.save(); g.translate(CX, 250); g.scale(z, z); g.translate(-CX, -250); glance(g, TOPIC, x0, 264, PX); land(g, dn, 0, str, '', xn, 84, 180, { row, kick: 0 }); glance(g, side, xn + numGrid(str, 30).cols * 6 + 26, 264, PX); say(g, list[star].name, CX, 416, 108, { align: 'center', fill: list[star].color }); g.restore(); sparks(g, CX, 200, dn, .8, 34, 820, 260, PAL.gold, 20); sparks(g, seat(star).x, DT - 60, dn, .4, 18, 200, 150, '#ffffff', 16); }
        if (t >= LANDED) sparks(g, STAGE.x, FL, t - LANDED, .4, 14, 230, 90, WARM, 13, 0, Math.PI);
      }
      return { bloom: .5, flash: t >= FLASH ? .55 * Math.exp(-(t - FLASH) * 11) : 0, flashColor: '#ffd98a' };
    },
    sfx(s, t0, d) {
      const UP = [57, 60, 64, 67, 69, 72, 76, 79, 81]; A.forEach((a, i) => { s.key(t0 + a, 1.1, .3, i); s.stamp(t0 + a, .42); s.pluck(t0 + a, UP[i] + 12, .55, .3, .3); s.pop(t0 + a + .02, UP[i] + 12, .5, .3); });
      // hooves: three to the beat, and more of them the more there are
      for (let b = 0; b < END * 2; b++) for (const [q, m, v] of [[0, 0, 1], [.25, 1, .62], [.375, 0, .8]]) { const t = b / 2 + q, n = A.filter(a => a <= t).length; for (let k = 0; k < Math.min(4, n); k++) if (!k || hash(b, q * 8, k) > .3) hoof(s, t0 + t + (k ? .012 + .03 * hash(b, k, q * 8) : 0), m + k % 2, v * (k ? .45 : .8), (hash(k, 5) - .5) * 1.3); }
      HOOPS.forEach((h, m) => { s.whoosh(t0 + h - .07, .24, .55, m % 2 === 0); list.forEach((_, i) => { const p = pass[i][m]; if (p == null) return; const k = Math.round(slot(i, p)); if (!k) { if (h >= 4) { s.bell(t0 + h, UP[2 + m - 5] + 12, .4, .6, .3); s.pluck(t0 + h, UP[2 + m - 5] + 24, .4, .2, .3); } } else s.pluck(t0 + p, UP[Math.min(8, k)] + 12, .2, .12, .3 - k * .1); }); });
      passes.forEach(p => { s.sparkle(t0 + p.t, .5, 81); s.stamp(t0 + p.t + .23, .5); });
      s.whoosh(t0 + GATE - .5, .7, .9, true); s.stamp(t0 + GATE, .9); s.impact(t0 + GATE, .7); s.whoosh(t0 + GATE + .02, .7, .8, false); list.forEach((_, i) => s.pluck(t0 + sits(i), UP[8 - i % 9], .3, .12, (seat(i).x - CX) / 900));
      HUNT.forEach((h, k) => { s.tick(t0 + h, 1.3, true); s.key(t0 + h, .9, 0, 40 + k); s.stamp(t0 + h, .34); s.pluck(t0 + h, [57, 60, 62, 64, 67, 69, 72, 74][k] + 12, .6, .1, (seat(pick[k]).x - CX) / 900); });
      const f = t0 + FLASH; s.tick(f, 1.4, true); s.key(f + .02, 1, 0, 40); rest.forEach((i, k) => s.pluck(f + LATE(i), UP[k] + 12, .5, .3, (seat(i).x - CX) / 900)); s.stamp(f, 1.2); s.impact(f, 1); s.sparkle(f + .03, .7, 84); s.whoosh(f + .02, .45, .5, true); s.stamp(t0 + LANDED, .7); if (by.out === 'back') s.whoosh(t0 + d, 1, .6, true);
    },
  };
}
