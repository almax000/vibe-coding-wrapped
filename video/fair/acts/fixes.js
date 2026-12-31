// Whack-a-bug: commits that fix something. The holes are terminal windows, the bugs blocks of glitched pixels, and every one that is hit leaves a tick on its window. One, two; the third ducks, laughs from the hole behind, and is caught.
// Then they come quicker and quicker, by twos and threes, and the others turn up with mallets of their own. A hush, every hole full, a leap with a mallet that grows on the way: all of them at once. One more peeks out, is pushed back in, and the mallet stays on the lid.
// As long as that can be followed there are exactly as many bugs as the number says; above it every bug stands for several.
import { WIDE, lay, PAL, TAU, E, P, clamp, lerp, hash, mix, rgba, glow, fmtInt, numGrid } from '/engine/index.js';
import { T } from '../words.js';
import { FL, S16, TICK, act, around, bump, dots, glance, land, sparks, squash, tallUp, tell, thud } from '../base.js';

const Y = FL + 6, PX = 88, [TOPIC, UNIT] = T.fixes, FIX = PAL.mint, BUGS = ['#ff3f8e', '#d65bff', '#ff4b64'];
// holes: COLS to a row, one row in landscape, two like steps in portrait. rim: where a hole ends and its window begins; the crew stands BACK above it, behind the bugs
const COLS = lay(4, 7), STEP = lay(232, 197), RIMS = lay([1010, 1256], [718]), FACE = lay(110, 146), TILE = lay(196, 172), BACK = 24, HOLES = RIMS.flatMap((y, r) => Array.from({ length: COLS }, (_, c) => ({ x: lay(540, 960) + (c - (COLS - 1) / 2) * STEP, y, r, c, h: r * COLS + c }))), BOX = { x0: HOLES[0].x - lay(120, 122), x1: HOLES[COLS - 1].x + lay(120, 122) };
const LEAD = { w: lay(176, 206), far: lay(140, 154) }, IN = { x: lay(168, 134) }, OUT = { x: lay(900, 1786) }, MATE = lay(126, 156), HAFT = 106, C = lay(9.6, 11.2), TALL = 6.6 * C;       // HAFT: from the hand to the middle of the head. C: a cell of a bug, TALL: from one bug to the one on its back
// UP: on the machine. MISS: it ducks. CREW: the others are there. HUSH: every hole fills. NUM: down on all of them, on the first beat of a bar. PEEK, TAP: one more
const UP = .5, MISS = 2, CREW = 2.5, HUSH = 3.5, NUM = 4, PEEK = NUM + .5, TAP = NUM + 1, SIDE = (h, s) => HOLES[h].x - s * LEAD.far;
// who hits what. [when, hole, side]: side 1 is a blow to the right
const [ONE, TWO, GONE, THREE, MORE, ALL, LAST] = lay([[1, 5, 1], [1.5, 2, 1], [MISS, 3, 1], [2.5, 1, -1], [[3, 3, 1], [2.75, 5, -1], [3.25, 2, 1]], [NUM, 6, 1], [TAP, 7, 1]], [[1, 1, 1], [1.5, 2, 1], [MISS, 5, 1], [2.5, 4, -1], [[3, 5, 1], [2.75, 2, -1], [3.25, 2, -1]], [NUM, 3, 1], [TAP, 6, 1]]);
const MATES = lay([[308, 0], [772, 0], [308, 1], [772, 1]], [[960 - 2.5 * 197, 0], [960 + .5 * 197, 0], [960 + 2.5 * 197, 0]]).map(([x, r], k) => { const near = s => HOLES.find(q => q.r === r && Math.abs(q.x - x - s * STEP / 2) < 30).h; return { x, r, k, L: near(-1), R: near(1) }; });
const ROLL = [4, 0, 6, 2, 5, 1, 3, 7];

/** every bug there is: { h: the hole, up: when it comes, at: when it is hit, n: how many on top of each other, by: whose mallet }, and how many are done by then */
function hunt(n) {
  const solo = [ONE, TWO, THREE].map(([at, h], i) => ({ h, at, up: i === 2 ? MISS + .1 : at - .42, n: 1, by: 'lead' }));
  // the wild part: those the lead takes first, then the others by turns. With few bugs only the first ones of these are there, each in a hole of its own
  const mine = MORE.map(([at, h, s]) => ({ by: 'lead', at, h, s })), mates = ROLL.flatMap(j => MATES.map(m => ({ by: m.k, at: 2.8125 + .09375 * j + S16 / MATES.length * m.k * .75, h: (j + m.k) % 2 ? m.L : m.R, s: (j + m.k) % 2 ? -1 : 1 }))).filter(q => !mine.some(b => b.h === q.h && Math.abs(b.at - q.at) < .13));       // where the lead is at work the others keep out
  const seen = new Set([ONE[1], TWO[1], THREE[1], mine[0].h, ALL[1]]), fresh = mates.filter(q => !seen.has(q.h) && seen.add(q.h)), others = mates.filter(q => !fresh.includes(q)), wild = [mine[0], ...fresh, mine[1], ...others.slice(0, 2), mine[2], ...others.slice(2)], rest = n - 3, H = HOLES.length, final = clamp(Math.round(rest * .3), 1, 3 * H), more = rest - final, m = Math.min(wild.length, more), cap = 3 * wild.length;
  const some = wild.slice(0, m).sort((a, b) => a.at - b.at), all = Math.min(more, cap), base = Math.floor(all / Math.max(1, m)), odd = all - base * m; some.forEach((q, i) => { q.n = base + (i >= m - odd); });
  // with few of them the count would rest before the last blow just too short to be read: the last of the others is a little later, on the beat
  const z = some.at(-1); if (z && z.by !== 'lead' && z.at > 3.2 && z.at < 3.375) z.at = 3.375;
  // the last ones, from the middle outwards
  const order = HOLES.slice().sort((a, b) => Math.hypot(a.x - HOLES[ALL[1]].x, (a.y - HOLES[ALL[1]].y) * .5) - Math.hypot(b.x - HOLES[ALL[1]].x, (b.y - HOLES[ALL[1]].y) * .5)), F = Math.min(H, final), last = order.slice(0, F).map((q, i) => ({ h: q.h, at: NUM, up: HUSH + .012 * i, n: Math.floor(final / F) + (i < final % F), by: 'all' }));
  const list = [...solo, ...some, ...last], holes = HOLES.map(q => list.filter(b => b.h === q.h).sort((a, b) => a.at - b.at)); holes.forEach(l => l.forEach((b, i) => { b.up ??= Math.max(b.at - .3, i ? l[i - 1].at + .07 : 0); if (i) b.up = Math.max(b.up, l[i - 1].at + .06); }));
  // the count: one for one, or, when there are too many for that, in leaps that get bigger
  const drawn = list.reduce((a, b) => a + b.n, 0), marks = []; let sum = 0; for (const b of [...solo, ...some]) { sum += b.n; const u = (sum - 3) / Math.max(1, all); marks.push([b.at, drawn === n || sum <= 3 ? sum : Math.round(3 + (n * .86 - 3) * u ** 1.8)]); } marks.push([NUM, n]);
  return { list, holes, some, marks, wild: some.length };
}

/** a bug: a block of pixels with legs, and some of its rows are never quite where they belong. x, y: between its feet; look: -1..1; sy: how flat */
const BODY = ['.######.', '########', '########', '########', '########', '########', '#######.'];
function bug(g, x, y, t, k, o = {}) {
  const c = o.c ?? C, col = BUGS[k % 3], sy = o.sy ?? 1, dark = mix(col, PAL.night, .45), tick = Math.floor(t * 11 + k * 3), look = o.look ?? 0; g.save(); g.translate(x, y); g.scale(1 + (1 - sy) * .5, sy); if (o.rot) g.rotate(o.rot);
  // legs: three on either side, two of them always on the move
  g.fillStyle = dark; for (const s of [-1, 1]) for (let i = 0; i < 3; i++) { const up = (tick + i + (s > 0)) % 2; g.fillRect(s > 0 ? 4 * c : -5.5 * c, -(1.4 + i * 1.7) * c, 1.5 * c, .8 * c); g.fillRect(s * 5 * c - (s > 0 ? 0 : .8 * c), -(1.4 + i * 1.7 + (up ? .8 : -.6)) * c, .8 * c, 1.4 * c); }
  BODY.forEach((r, j) => { const slip = hash(tick, j, k) > .87 ? (hash(tick, j, k + 9) > .5 ? 1 : -1) * c : 0, a = r.indexOf('#'), b = r.lastIndexOf('#') + 1, yy = -(7 - j) * c; if (slip) { g.fillStyle = '#4dffe6'; g.fillRect((a - 4) * c - slip, yy, (b - a) * c, c + .5); } g.fillStyle = j ? (j > 5 ? dark : col) : mix(col, '#ffffff', .35); g.fillRect((a - 4) * c + slip, yy, (b - a) * c, c + .5); });
  // eyes, and a mouth that has a good time
  for (const s of [-1, 1]) { const ex = s * 1.9 * c; if (o.shut) { g.fillStyle = PAL.night; g.fillRect(ex - .95 * c, -4.5 * c, 1.9 * c, .6 * c); continue; } g.fillStyle = PAL.paper; g.fillRect(ex - 1.05 * c, -5.5 * c, 2.1 * c, 2.2 * c); g.fillStyle = PAL.night; g.fillRect(ex - .5 * c + look * .5 * c, -(4.7 - .3 * (o.down ?? 0)) * c, c, 1.2 * c); }
  g.fillStyle = PAL.night; if (o.grin) { g.fillRect(-1.6 * c, -2.5 * c, 3.2 * c, 1.3 * c); g.fillStyle = PAL.paper; g.fillRect(-.9 * c, -2.5 * c, .8 * c, .55 * c); g.fillRect(.3 * c, -2.5 * c, .8 * c, .55 * c); } else g.fillRect(-.8 * c, -2.3 * c, 1.6 * c, .7 * c);
  for (let i = 0; i < 2; i++) if (hash(tick, i, k + 20) > .6) { g.fillStyle = i ? '#4dffe6' : col; g.fillRect((hash(tick, i, k + 21) - .5) * 12 * c, -(2 + 6 * hash(tick, i, k + 22)) * c, c, c); } g.restore();
}
/** what is left of it: its pixels, thrown up and falling. Behind the machine they are gone */
function bits(g, x, y, d, k, n, hard = 1) {
  if (d < 0 || d > .6) return; const col = BUGS[k % 3]; for (let i = 0; i < n; i++) { const s = C * (.55 + .6 * hash(i, k, 31)), vx = (hash(i, k, 32) - .5) * 760 * hard, vy = (170 + 330 * hash(i, k, 33)) * hard, px = x + vx * d, py = y - vy * d + 1150 * d * d; if (py > y + 8 || (d > .34 && (i + Math.floor(d * 30)) % 2)) continue; g.fillStyle = i % 5 === 0 ? '#4dffe6' : i % 4 === 0 ? PAL.paper : col; g.fillRect(px - s / 2, py - s / 2, s, s); }
}
/** a mallet. x, y: the hand; s: which way it hits; a: 0 lies flat, -PI/2 stands up */
function mallet(g, { x, y, s, a, k }) {
  g.save(); g.translate(x, y); g.scale(s * k, k); g.rotate(a); g.fillStyle = '#7a4f29'; g.fillRect(-24, -7, HAFT + 10, 15); g.fillStyle = '#c08a52'; g.fillRect(-24, -7, HAFT + 10, 9);
  g.fillStyle = '#1c8f78'; g.fillRect(HAFT - 30, -50, 62, 100); g.fillStyle = FIX; g.fillRect(HAFT - 30, -50, 48, 100); g.fillStyle = PAL.paper; g.fillRect(HAFT - 34, -50, 70, 13); g.fillRect(HAFT - 34, 37, 70, 13); g.restore();
}
const flat = 10, grip = (h, s, k, a) => ({ x: HOLES[h].x - s * HAFT * k * Math.cos(a), y: HOLES[h].y - flat - 50 * k - HAFT * k * Math.sin(a) }), DOWN = .1;      // where the hand is when the head lies on that hole

export function fixes(ctx) {
  const { D, agent, agents, lead } = ctx, n = D.code?.fixes; if (!(n >= 5)) return null;
  const str = fmtInt(n), B = hunt(n), count = t => { let v = 0; for (const [at, c] of B.marks) if (t >= at) v = c; return v; }, unit = v => (v === 1 && /[a-z]/.test(UNIT) ? UNIT.replace(/es$/, '') : UNIT);
  const others = agents.length > 1 ? agents.slice(1) : [lead], who = k => others[k % others.length].color, heat = t => (t < 2.6 || t > HUSH + .1 ? 0 : P(t, 2.6, 3.3));

  // ---------- the lead: from hole to hole. Every visit has its blow, and the way from one to the next is a hop or two ----------
  const mine = [ONE, TWO, GONE, THREE, ...B.some.filter(b => b.by === 'lead').map(b => [b.at, b.h, b.s])], K0 = lay(.88, 1), BIG = lay(1.45, 1.66), APEX = lay(956, 556), visits = [...mine.map(([t, h, s]) => ({ t, h, s, x: SIDE(h, s), y: HOLES[h].y - BACK })), { t: NUM, h: ALL[1], s: ALL[2], x: HOLES[ALL[1]].x - ALL[2] * (HAFT * BIG + lay(30, 44)), y: HOLES[ALL[1]].y - BACK, big: true }, { t: TAP, h: LAST[1], s: LAST[2], x: SIDE(LAST[1], LAST[2]), y: HOLES[LAST[1]].y - BACK, soft: true }];
  const REST = { ...grip(ONE[1], 1, K0, DOWN), s: 1, a: DOWN, k: K0 };                    // where the mallet lies before anybody has it
  const go = d => d - .9, floor = d => d - .5;
  /** where the lead stands, and which visit is on */
  const place = (t, d) => {
    if (t <= .08) return { x: IN.x, y: Y, i: 0, u: 0 }; const a0 = visits[0]; if (t < UP) { const u = P(t, .08, UP); return { x: lerp(IN.x, a0.x, u), y: lerp(Y, a0.y, u) - 4 * lay(110, 120) * u * (1 - u), i: 0, u, air: u }; }
    if (t >= go(d)) { const u = P(t, go(d), floor(d)), z = visits.at(-1); return { x: lerp(z.x, OUT.x, u), y: lerp(z.y, Y, u) - 4 * lay(150, 130) * u * (1 - u), i: visits.length - 1, u, air: u < 1 ? u : 0, off: true }; }
    let i = visits.findIndex(v => t < v.t + (v.big ? .5 : .06)); if (i < 0) i = visits.length - 1; const b = visits[i], a = visits[i - 1]; if (!a) return { x: b.x, y: b.y, i, u: 1 };
    const gap = b.t - a.t, t0 = b.big ? HUSH + .06 : a.big ? NUM + .54 : b.t === THREE[0] ? MISS + .2 : a.t + Math.min(.12, gap * .2), t1 = b.big ? NUM : b.soft ? TAP - .2 : Math.min(b.t - .055, t0 + Math.max(.17, Math.min(.3, gap - .2))), u = P(t, t0, t1), dist = Math.hypot(b.x - a.x, b.y - a.y); if (b.big) return { x: lerp(a.x, b.x, E.out2(u)), y: lerp(a.y, b.y, u) - ((a.y + b.y) / 2 - APEX) * bump(u ** .85), i, u, air: u > 0 && u < 1 ? u : 0, leap: u };
    const hops = b.soft ? 2 : 1, v = (u * hops) % 1; return { x: lerp(a.x, b.x, u), y: lerp(a.y, b.y, u) - (u < 1 ? (Math.min(90, 26 + dist * .12) / hops + Math.abs(b.y - a.y) * .3) * 4 * v * (1 - v) : 0), i, u, air: u > 0 && u < 1 ? u : 0, dir: Math.sign(b.x - a.x) };
  };
  /** its mallet: 1 on the hole, 0 over the shoulder */
  const blow = t => { let v = 0, z = null; for (const q of visits) { const a = t - q.t, take = q.soft ? .22 : q.big ? .13 : .08, hold = q.big ? .16 : q.t === MISS ? .14 : .035; if (a <= -take) continue; const now = a < 0 ? (q.soft ? E.io3 : E.in2)(1 + a / take) : q.soft ? 1 : 1 - E.io3(clamp((a - hold) / (q.big ? .3 : .13))); if (now >= v) { v = now; z = q; } } return { v, z: v > 0 ? z : null }; }, swing = t => blow(t).v;
  const pose = (t, d) => {
    const p = { x: IN.x, y: Y, w: LEAD.w, color: lead.color, state: 'happy', look: [.8, -.2], glow: .5, rot: 0 }; if (t <= 0) return p; const q = place(t, d), z = visits[q.i], v = swing(t); Object.assign(p, { x: q.x, y: q.y });
    if (t < UP) { p.rot = .14 * bump(q.u); p.look = [.8, .3]; } else if (!q.off) { p.look = [.75 * z.s, lerp(-.1, .7, v)]; p.rot = z.s * lerp(-.07, .1, v) + (q.dir || 0) * .1 * bump(q.u); }
    if (t > MISS && t < THREE[0]) { const turn = MISS + .22; p.state = t < turn + .1 ? 'wow' : 'happy'; if (t < turn) { p.look = [.9, 1]; p.rot = .12; } else p.look = [-.9, .2]; }
    if (t > HUSH - .06 && t < NUM) { p.state = 'wow'; p.look = [.5, q.leap > .5 ? .9 : -.3]; p.rot = lerp(0, -.16, bump(q.leap * .7)) + .22 * E.in2(P(q.leap, .7, 1)); squash(p, .16 * bump(P(t, HUSH - .06, HUSH + .1))); }
    if (t >= NUM && t < PEEK + .06) { p.look = [.3, -.8]; const u = P(t, NUM + .16, NUM + .46); p.y -= 46 * bump(u); p.rot = .1 * (1 - P(t, NUM + .1, NUM + .3)); squash(p, .12 * thud(t, NUM + .46)); }
    if (t > PEEK + .3 && !q.off) { p.look = [.9, lerp(.1, .8, v)]; if (t > TAP + .06) p.y -= 20 * bump(clamp((t - TAP) % .5 / .3)) * (t < go(d) - .05); }
    if (q.off) { p.rot = .16 * bump(q.u); p.look = [.7, q.u < 1 ? .5 : -.1]; if (q.u >= 1) p.y -= 34 * bump(P(t, floor(d) + .1, d - .1)); squash(p, .2 * thud(t, floor(d))); }
    let hit = .16 * thud(t, UP); for (const b of visits) if (!b.soft) hit += (b.big ? .24 : .09) * thud(t, b.t); return squash(p, hit);
  };
  const held = (t, d, p) => {
    if (t < UP - .02) return REST; if (t >= TAP) { const h = LAST[1], lid = .5 * bump(P(t, TAP + .5, TAP + .62)) + .4 * bump(P(t, TAP + .7, TAP + .8)); const q = grip(h, 1, K0, DOWN); return { ...q, y: q.y - 24 * lid, s: 1, a: DOWN - .2 * lid, k: K0 }; }
    const q = place(t, d), z = visits[q.i], { v, z: hit } = blow(t), k = z.big && t < NUM + .5 ? K0 + (BIG - K0) * E.outBack(P(t, HUSH + .2, HUSH + .42)) * (1 - P(t, NUM + .18, NUM + .42, E.io3)) : K0, prev = visits[q.i - 1], turn = prev && prev.s !== z.s ? P(q.u, 0, z.big ? .24 : z.t === THREE[0] ? 1 : .8, E.io3) : 1, s = hit ? hit.s : turn < .5 ? prev.s : z.s, on = grip((hit || z).h, s, k, DOWN);
    const wind = z.big && t < NUM ? lerp(-1.9, -3, P(t, HUSH, HUSH + .2)) : t > NUM && t < PEEK ? -1.5 + .3 * Math.sin((t - NUM) * TAU) : lay(-2.3, -1.95), up = { x: p.x + s * lay(18, 22) + (z.big && t < NUM ? -s * 20 : 0), y: p.y - p.w * .5 }, a = lerp(wind, DOWN, v), take = P(t, UP - .02, UP + .2, E.io3);
    const w = { x: lerp(up.x, on.x, v), y: lerp(up.y, on.y, v), a: turn < 1 ? lerp(a, -Math.PI / 2, bump(turn) * lay(.5, 1)) : a }; return { x: lerp(REST.x, w.x, take), y: lerp(REST.y, w.y, take), a: lerp(REST.a, w.a, take), s, k };
  };

  // ---------- the others: each between two holes, and the mallet goes from the one to the other ----------
  const crew = MATES.map(m => ({ ...m, c: who(m.k), on: CREW + .05 * m.k, hits: [...B.some.filter(b => b.by === m.k).map(b => ({ t: b.at, s: b.s })), { t: NUM, s: m.x < HOLES[ALL[1]].x ? -1 : 1 }] })), aside = crew.find(m => m.r === HOLES[LAST[1]].r && m.R === LAST[1]);
  /** -1 on the hole to the left, 1 on the one to the right, 0 up in the air */
  const wave = (m, t) => {
    const i = m.hits.findIndex(h => t < h.t), b = m.hits[i], a = m.hits[(i < 0 ? m.hits.length : i) - 1]; if (!b) { const u = P(t, NUM + .1, NUM + .34, E.io3); return a.s * (1 - u) + .24 * u * Math.sin((t - NUM) * TAU + m.k); }
    const gap = a ? b.t - a.t : 9; if (gap > .42) { const off = a ? a.s * (1 - P(t, a.t + .04, a.t + .22, E.io3)) : 0, on = b.s * E.in2(P(t, b.t - (b.t === NUM ? .14 : .1), b.t)); return Math.abs(on) > Math.abs(off) ? on : off; }
    const u = (t - a.t) / gap; return a.s === b.s ? a.s * (.5 + .5 * Math.cos(TAU * u)) : a.s * Math.cos(Math.PI * u);
  };
  const mate = (m, t, d) => {
    if (t < m.on - .1) return null; const come = E.outBack(P(t, m.on - .1, m.on + .14)), v = wave(m, t), y0 = RIMS[m.r] - BACK, p = { x: m.x, y: y0 + MATE * 1.05 * (1 - come), w: MATE, color: m.c, state: 'happy', look: [.8 * Math.sign(v || 1) * Math.min(1, Math.abs(v) * 3), .3], glow: .25, rot: .12 * v };
    if (t > HUSH && t < NUM) { p.state = 'wow'; p.look = [clamp((HOLES[ALL[1]].x - m.x) / 300, -1, 1), -.6]; p.y -= 58 * bump(P(t, HUSH + .22, NUM)); } if (t >= NUM) { const b = (t - NUM + .06 * m.k) % .5; p.y -= (t < NUM + .5 ? 54 : 26) * bump(clamp(b / .38)); p.look = [t > PEEK ? .7 : 0, t > PEEK ? .1 : -.8]; squash(p, .1 * thud(b, .38)); }
    if (m === aside) p.x -= lay(150, 186) * P(t, PEEK + .04, PEEK + .3, E.io3); return squash(p, m.hits.reduce((a, h) => a + .1 * thud(t, h.t, 22, 26), 0));
  };
  const club = (m, p, t) => { const v = wave(m, t), s = v < 0 ? -1 : 1, q = Math.abs(v), k = .72, on = grip(s > 0 ? m.R : m.L, s, k, DOWN), a = lerp(-Math.PI / 2, DOWN, q); return { x: lerp(p.x + s * 16, on.x, q), y: lerp(p.y - p.w * .52, on.y, q), s, a, k }; };

  // ---------- the machine ----------
  /** what goes on in a hole: the bugs that are up, or were hit a moment ago */
  const hole = (g, q, t) => {
    const l = B.holes[q.h], y = q.y; g.fillStyle = '#050716'; g.fillRect(q.x - lay(66, 72), y - 16, lay(132, 144), 18); g.save(); g.beginPath(); g.rect(q.x - STEP, 0, STEP * 2, y); g.clip();
    const stack = (b, t) => { const rise = E.outBack(P(t, b.up, b.up + Math.min(.13, (b.at - b.up) * .5)), 1.3), sway = b.at === NUM ? 1 : .5; for (let i = 0; i < b.n; i++) bug(g, q.x + sway * (4 + 5 * i) * Math.sin(t * 9 + i * .8 + q.h), y + 4 + TALL * 1.06 * (1 - rise) * b.n - i * TALL, t, q.h + i + Math.round(b.at * 8), { look: Math.sin(t * 7 + q.h + i), grin: b.at === NUM || b.n > 1 }); };
    for (const b of l) { if (t >= b.up && t < b.at) stack(b, t); else if (t >= b.at && t < b.at + .05) for (let i = 0; i < b.n; i++) bug(g, q.x, y + 2 - i * TALL * .2, t, q.h + i + Math.round(b.at * 8), { sy: .24, shut: true }); }
    // the one that ducks; and the one that is only pushed back
    if (q.h === GONE[1] && t > 1.56 && t < MISS + .02) { const u = P(t, 1.56, 1.68, E.outBack) * (1 - P(t, MISS - .07, MISS - .01, E.in2)); bug(g, q.x, y + 4 + 80 * (1 - u), t, 1, { look: -.9 * Math.sin((t - 1.56) * 14), grin: true }); }
    if (q.h === LAST[1] && t > PEEK - .1 && t < TAP + .02) { const u = .62 * P(t, PEEK - .1, PEEK + .06, E.outBack) + .3 * P(t, PEEK + .2, PEEK + .28), press = P(t, TAP - .1, TAP); bug(g, q.x, y + 4 + 82 * (1 - u * (1 - press)), t, 4, { look: t < PEEK + .3 ? Math.sin((t - PEEK) * 16) : -1, down: t > TAP - .22 ? -2 : 0, shut: t > TAP - .1 }); }
    g.restore();
    for (const b of l) for (let i = 0; i < b.n; i++) bits(g, q.x, y - i * TALL * .8, t - b.at, q.h + i + Math.round(b.at * 8), b.at === NUM ? 13 : b.n > 1 ? 7 : 14, b.at === NUM ? 1.05 : .85);
  };
  /** its window: a prompt; rows gone wrong while there is a bug in it; and a tick when one has been hit in it. In the end all of them light up, but there are never more ticks than bugs */
  const pane = (g, q, t, d) => {
    const l = B.holes[q.h], x0 = q.x - TILE / 2, y = q.y, won = t >= NUM, done = l.findLast(b => t >= b.at)?.at ?? (won ? NUM : null), live = l.some(b => t >= b.up && t < b.at) || (q.h === GONE[1] && t > 1.56 && t < MISS - .03) || (q.h === LAST[1] && t > PEEK - .06 && t < TAP - .04), tb = 24, in1 = x0 + 7, iw = TILE - 14, iy = y + tb, ih = FACE - tb - 7, tick = Math.floor(t * 12);
    const on = done != null && !live, had = l.some(b => t >= b.at), d0 = on ? t - (won ? NUM : done) : 9, pulse = won ? Math.exp(-((t - NUM) % .5) * 6) * (t < NUM + .5 ? 1 : .45) : Math.exp(-d0 * 6); if (on) glow(g, q.x, y + FACE / 2, TILE * .95, FIX, .2 + .42 * pulse); else if (live) glow(g, q.x, y + FACE / 2, TILE * .8, BUGS[0], .22);
    g.fillStyle = on ? mix('#1f8f7c', FIX, .35 * pulse) : live ? '#a3336b' : '#4a5ac8'; g.fillRect(x0, y, TILE, FACE); g.fillStyle = on ? mix(FIX, '#ffffff', .4 * pulse) : live ? BUGS[0] : '#8794f2'; g.fillRect(x0, y, TILE, 5); g.fillStyle = on ? '#0b5a50' : live ? '#5c1740' : '#232f86'; for (let i = 0; i < 3; i++) g.fillRect(x0 + 12 + i * 16, y + 10, 9, 9);
    g.fillStyle = on ? mix('#07302f', '#1c8a76', .8 * pulse) : live ? '#2a0a26' : '#0a0f33'; g.fillRect(in1, iy, iw, ih);
    if (on && had) { const c = lay(9, 10) * (1 + .3 * Math.exp(-d0 * 14)); dots(g, TICK, q.x - 4 * c, iy + ih / 2 - 3 * c, c, { '#': mix(FIX, '#ffffff', .7 * pulse) }); }
    else if (live) for (let j = 0; j < 7; j++) { const w = iw * (.16 + .5 * hash(tick, j, q.h)), x = in1 + (iw - w) * hash(tick, j, q.h + 40); g.fillStyle = hash(tick, j, 7) > .75 ? '#4dffe6' : rgba(BUGS[j % 3], .85); g.fillRect(x, iy + 5 + j * (ih - 8) / 7, w, (ih - 8) / 7 * .56); }
    else { g.fillStyle = on ? FIX : '#6f80ec'; for (const [a, b] of [[0, -2], [1, -1], [2, 0], [1, 1], [0, 2]]) g.fillRect(in1 + 16 + a * 6, iy + ih * .42 + b * 6 - 3, 6.4, 6.4); if ((t * 2 + q.h * .3) % 1 < .55) { g.fillStyle = on ? PAL.paper : '#97a1d8'; g.fillRect(in1 + 46, iy + ih * .42 - 14, 14, 28); } }
  };
  const bulbs = (g, y, t) => { const m = lay(27, 41), won = t >= NUM, f = heat(t); for (let i = 0; i < m; i++) { const x = lerp(BOX.x0 + 20, BOX.x1 - 20, i / (m - 1)), on = won ? (i + Math.floor(t * 10)) % 3 !== 0 : t < UP - .1 ? false : t > HUSH && t < NUM ? Math.floor(t * 16) % 2 === 0 : (i + Math.floor(t * (4 + 8 * f))) % 4 === 0, c = won ? (i % 2 ? FIX : PAL.gold) : i % 2 ? PAL.gold : PAL.pink; if (on) glow(g, x, y, 26, c, .5); g.fillStyle = on ? mix(c, '#ffffff', .25) : '#2b3790'; g.fillRect(x - 5, y - 5, 10, 10); } };
  const tier = (g, r, t, d, folk) => {
    const y = RIMS[r], x = BOX.x0, w = BOX.x1 - x, end = r < RIMS.length - 1 ? RIMS[r + 1] : FL; g.fillStyle = '#33419f'; g.fillRect(x + 10, y - BACK - 4, w - 20, BACK + 6); g.fillStyle = '#5b6be0'; g.fillRect(x + 10, y - BACK - 4, w - 20, 5);
    folk(); g.fillStyle = '#26338c'; g.fillRect(x + 4, y - 14, w - 8, 16); const row = HOLES.filter(q => q.r === r); for (const q of row) hole(g, q, t);
    g.fillStyle = '#1a2468'; g.fillRect(x, y, w, end - y + 1); g.fillStyle = '#3d4ab0'; g.fillRect(x, y, w, 5); g.fillRect(x, y, 6, end - y); for (const q of row) pane(g, q, t, d); if (r === RIMS.length - 1) bulbs(g, FL - lay(18, 16), t);
  };

  return {
    id: 'fixes', peak: NUM + .12, enters: ['along'], leaves: ['along', 'up'], y: 0, in: { crew: { lead: pose(0, 6) }, item: null }, out: d => ({ crew: { lead: { ...pose(d, d), rot: 0, sx: 1, sy: 1 } }, item: null }), claims: [{ say: str, is: 'code.fixes' }, { say: fmtInt(B.marks.at(-2)[1]), is: `code.fixes - ${n - B.marks.at(-2)[1]}` }],
    own: (t, d) => ({ lead: pose(clamp(t, 0, d), d), item: null }),
    draw(g, t, d, own) {
      const won = t >= NUM, p = pose(t, d), f = heat(t), jolt = visits.reduce((a, v) => a + (t < v.t || v.soft ? 0 : (v.big ? 20 : 5) * Math.exp(-(t - v.t) * 10) * Math.sin((t - v.t) * 62)), 0) + 4 * f * Math.sin(t * 77), hit = .07 * thud(t, NUM, 9, 22), r0 = RIMS.findIndex(y => p.y < y - BACK + 4), me = own ? held(t, d, p) : t < UP ? REST : held(d, d, p), folk = crew.map(m => ({ m, p: mate(m, t, d) })).filter(q => q.p);
      const body = () => { const hold = t >= UP - .06 && t < TAP + .06, wag = a => [[1, lay(.6, .5), a, true], [-1, -lay(.6, .5), a, true]]; if (f > 0 || (t > HUSH && t < NUM)) for (let k = 3; k > 0; k--) { const b = pose(t - k * .02, d), far = Math.hypot(b.x - p.x, b.y - p.y); if (far > 16) agent(g, { ...b, arms: undefined, alpha: .1 * (4 - k), glow: 0 }); } const far = [me.x + me.s * Math.cos(me.a) * 30 * me.k, me.y + Math.sin(me.a) * 30 * me.k]; act(g, agent, { ...p, arms: hold ? [[me.s, ...far, false, .1], [-me.s, me.x, me.y, false, .1]] : t < UP ? wag(lerp(.6, .95, P(t, .05, .3))) : wag(t < floor(d) ? .98 : lerp(.98, .7, P(t, d - .3, d))) }, t, 1); };
      g.save(); g.translate(0, jolt * .8); g.translate(0, FL); g.scale(1, 1 - hit); g.translate(0, -FL); glow(g, (BOX.x0 + BOX.x1) / 2, (RIMS[0] + FL) / 2, lay(640, 1000), won ? FIX : '#5a6cff', (won ? .16 + .2 * Math.exp(-(t - NUM) * 3) : .16 + .1 * f) * P(t, -.6, -.1));
      RIMS.forEach((y, r) => tier(g, r, t, d, () => { for (const q of folk) if (q.m.r === r) act(g, agent, { ...q.p, arms: (c => [[c.s, c.x + c.s * Math.cos(c.a) * 16, c.y + Math.sin(c.a) * 16, false, .1], [-c.s, c.x, c.y, false, .1]])(club(q.m, q.p, t)) }, t, q.m.k + 21); if (own && r === r0) body(); }));
      // while they come up, the machine hides their mallets too
      for (const { m, p } of folk) { g.save(); if (t < m.on + .16) { g.beginPath(); g.rect(m.x - STEP, 0, STEP * 2, RIMS[m.r] - 14); g.clip(); } mallet(g, club(m, p, t)); g.restore(); } if (own && r0 < 0) { if (t < UP || t >= TAP) { mallet(g, me); body(); } else { body(); mallet(g, me); } } else mallet(g, me);
      // what flies when something is hit
      for (const v of visits) { const q = HOLES[v.h]; if (v.soft) sparks(g, q.x, q.y - 4, t - v.t, .3, 7, 90, 40, '#a8b3f0', 10, 0, Math.PI); else if (v.t === MISS) sparks(g, q.x, q.y - 4, t - v.t, .3, 9, 120, 70, '#8d97d8', 11, 0, Math.PI); else if (!v.big) sparks(g, q.x, q.y - 14, t - v.t, .32, 11, 140, 110, PAL.gold, 13, 0, Math.PI); }
      for (const b of B.some) if (b.by !== 'lead') sparks(g, HOLES[b.h].x, HOLES[b.h].y - 10, t - b.at, .24, 6, 96, 74, PAL.gold, 11, 0, Math.PI);
      if (won) { for (const q of HOLES) sparks(g, q.x, q.y - 16, t - NUM, .6, 14, lay(150, 190), lay(130, 190), q.h % 2 ? FIX : PAL.gold, 16, 0, Math.PI); for (const [k, y] of RIMS.entries()) { const u = P(t, NUM, NUM + .3), w = (BOX.x1 - BOX.x0) / 2 * E.out2(u) + 60; g.fillStyle = rgba(FIX, .7 * (1 - u)); for (const s of [-1, 1]) g.fillRect(HOLES[ALL[1]].x + s * w - 16, y - 60 * (1 - u) - 10, 32, 60 * (1 - u) + 8); } }
      g.restore();
      const c = won ? n : count(t), now = fmtInt(c), FROM = ONE[0]; if (!WIDE) tell(g, t, NUM, won ? str : now, T.fixes, { h: tallUp(str), from: FROM, now, count: () => unit(c), off: d + .35 });
      else if (t >= FROM) { const { x0, xn, row } = around(T.fixes, str, PX); if (TOPIC) glance(g, TOPIC, x0, 264, PX); glance(g, unit(c), xn + numGrid(now, 30).cols * 6 + 26, 264, PX); land(g, Math.max(t, NUM), NUM, now, '', xn, 84, 180, { row: won ? row : null, kick: won ? .22 : 0 }); }
      return { bloom: .5 + .1 * f, flash: won ? .24 * Math.exp(-(t - NUM) * 9) : 0, flashColor: FIX };
    },
    sfx(s, t0, d) {
      const pan = h => clamp((HOLES[h].x - (BOX.x0 + BOX.x1) / 2) / (BOX.x1 - BOX.x0) * 1.5, -.7, .7), whack = (t, h, m, v = 1) => { s.stamp(t0 + t, .7 * v); s.pluck(t0 + t, m, .8 * v, .18, pan(h)); s.pop(t0 + t + .02, m + 12, .6 * v, pan(h)); };
      s.whoosh(t0 + .1, .36, .4, true); s.stamp(t0 + UP, .45); for (const [at, h, m] of [[.6, ONE[1], 76], [1.1, TWO[1], 79], [1.58, GONE[1], 81], [MISS + .1, THREE[1], 84]]) s.pop(t0 + at, m, .4, pan(h));
      whack(ONE[0], ONE[1], 57); whack(TWO[0], TWO[1], 60); s.whoosh(t0 + MISS - .1, .2, .4, false); s.stamp(t0 + MISS, .5); s.pluck(t0 + MISS, 45, .5, .1); [0, 1, 2].forEach(k => s.pop(t0 + MISS + .16 + k * .0625, [84, 81, 84][k], .28, pan(THREE[1]))); whack(THREE[0], THREE[1], 64);
      // the wild part climbs; where the blows come too thick, one for every thirty-second
      const UPS = [64, 67, 69, 72, 76, 79, 81, 84]; let was = -9; B.some.forEach((b, i) => { if (b.at - was < S16 / 2 - 1e-3) return; was = b.at; const m = UPS[Math.min(7, Math.floor((b.at - 2.7) / .11))]; if (b.by === 'lead' || B.wild < 8) whack(b.at, b.h, m, .8); else { s.stamp(t0 + b.at, .3); s.pop(t0 + b.at, m + (i % 2 ? 12 : 0), .42, pan(b.h)); } });
      s.whoosh(t0 + HUSH + .04, .5, .7, true); [0, 1, 2, 3].forEach(k => s.pop(t0 + HUSH + k * .05, 60 + [0, 4, 7, 12][k], .3, k % 2 ? .5 : -.5)); s.stamp(t0 + NUM, 1.3); s.impact(t0 + NUM, 1); s.crash(t0 + NUM, .42, 1.4); [69, 76, 81, 88].forEach((m, k) => s.bell(t0 + NUM + k * .02, s.fit?.(t0 + NUM, m) ?? m, .55 - .08 * k, 1.5, (k % 2 ? 1 : -1) * .3)); s.sparkle(t0 + NUM + .08, .5, 84);
      s.pop(t0 + PEEK, 84, .35, pan(LAST[1])); s.pop(t0 + PEEK + .2, 88, .25, pan(LAST[1])); s.stamp(t0 + TAP, .22); s.pluck(t0 + TAP, 69, .6, .2, pan(LAST[1])); s.tick(t0 + TAP + .56, .5); s.tick(t0 + TAP + .75, .4); s.whoosh(t0 + go(d), .36, .4, false); s.stamp(t0 + floor(d), .5);
    },
  };
}
