// Candy floss: lines of code. The stall next to the popcorn: the same carpenter, another paint, and what the one blows up the other winds. A pan turns on the counter, and every thread that flies out of it is a line of code,
// in the colours an editor gives it. The lead catches a stick and winds: one line, a second one, and then they come quicker and quicker. The floss gets larger than the lead, whose feet begin to slip, and then it goes up with it.
// A breath; down it comes on the first beat of a bar, and the floss puffs up to all it is. The others tear a piece off; the lead lets go of the rest and is off to the stall next door.
// How large it gets is how many lines there are: from a good armful at a thousand to all there is room for at a few million.
import { LANG, WIDE, W, lay, PAL, TAU, E, P, clamp, lerp, hash, noise, mix, rgba, glow, fmtInt, numGrid, toBar } from '/engine/index.js';
import { T, WHOLE, amount, counted } from '../words.js';
import { FL, S16, TELL, act, around, bump, cloud, glance, land, sparks, squash, tallUp, tell, thud } from '../base.js';
import { through } from '../props.js';

const Y = FL + 6, PX = 88, [BEFORE, AFTER] = T.lines, mod = (a, n) => ((a % n) + n) % n;
// the stall. Its counter is as high as the one of the popcorn, and it stands where that one stands; it is lower, because the number is above it
const M = { x: lay(818, 1478), w: lay(430, 600) }, LEFT = M.x - M.w / 2, COUNTER = FL - 218, ROOF = FL - lay(590, 574), SIGN = { y: ROOF + 50, h: 122 }, BLUE = mix('#6cbcff', PAL.night, .1), CREAM = '#ffeaf4', PAN = { x: M.x + lay(4, 14), w: lay(290, 344), h: 82 }, HEAD = COUNTER - PAN.h - 22, JAR = LEFT + lay(38, 62);
const LEAD = { x: lay(262, 856), w: lay(190, 220) }, HIGH = FL - 340, OUT = lay(640, 1296), LEND = [{ x: lay(80, 584), w: lay(104, 136), s: -1 }, { x: lay(500, 1128), w: lay(112, 132), s: 1 }];

// ---------- code: what a line of it looks like from so far away that one cannot read it. A cell of it is a character, -1 is a blank ----------
const INK = ['#b795ff', '#ffffff', '#5cc4ff', '#5ff2c4', '#ffd75a', '#ff7cba', '#ff9d6b'], LONG = 44, book = new Map();
const code = L => { let r = book.get(L); if (r) return r; r = new Int8Array(LONG).fill(-1); let x = r.in = [0, 2, 4, 4, 2, 6, 4, 0][mod(L, 8)]; const end = 22 + Math.floor(hash(L, 1) * 12); for (let k = 0; x < end; k++) { const n = 2 + Math.floor(hash(L, k, 2) * 5), c = k ? [1, 2, 3, 1, 4, 1, 5, 6][Math.floor(hash(L, k, 3) * 8)] : mod(L, 3) ? 0 : 5; for (let i = 0; i < n && x < LONG; i++) r[x++] = c; r.end = x; x++; } book.set(L, r); return r; };

// ---------- the floss: a soft ball of squares. Row by row, one of code and one of sugar; the rows run round it as it turns ----------
const C = 8, SUGAR = ['#ffc2e2', '#f6bdf0', '#d8c0ff', '#b9ccff', '#aadfff'], SHADE = [['#ffffff', .5], ['#ffffff', .2], ['#ffffff', 0], ['#8f6fd8', .2], ['#6a55c4', .42]], tones = list => list.map(c => SHADE.map(([to, v]) => mix(c, to, v))), DYE = tones(SUGAR), DIP = tones(INK.map(c => mix(c, '#f2c6f0', .16)));
/** spin: how far it has turned, in cells; bites: [x, y, r] from its middle; foot: nothing of it is lower than this */
function floss(g, x, y, rx, ry, spin, { bites = [], foot = 1e4, seed = 0 } = {}) {
  const J = Math.ceil(ry / C), soft = Math.min(1, ry / 70), X = Math.round(x), Y0 = Math.round(y); let ink = null, from = 0;
  for (let j = -J; j < J; j++) {
    const v = (j + .5) * C / ry, top = Y0 + j * C; if (Math.abs(v) >= 1 || top >= foot) continue; const hw = rx * (1 - Math.abs(v) ** 2.3) ** .44, lump = side => C * soft * (2.6 * noise(j * .19 + side * spin * .05, 7 + side + seed) + 1.3 * noise(j * .55 + side * spin * .09, 17 + side + seed)), i0 = Math.round((lump(-1) - hw) / C), i1 = Math.round((hw + lump(1)) / C), flush = i => { if (ink) { g.fillStyle = ink; g.fillRect(X + from * C, top, (i - from) * C + .3, Math.min(C + .3, foot - top)); } };
    ink = null;
    for (let i = i0; i < i1; i++) {
      const px = (i + .5) * C, py = (j + .5) * C, q = clamp(px / hw, -.995, .995), a = Math.asin(q) * rx / C + spin, row = j - Math.round(2.2 * q * q * soft), n = row & 1 ? -1 : code((row >> 1) + 60 + seed)[mod(Math.floor(a) + (row >> 1) * 17, LONG)];
      let c = null; const edge = i === i0 || i === i1 - 1 || Math.abs(v) > 1 - C / ry; if (!(edge && soft > .5 && hash(i, j, 3) < .3) && !bites.some(([bx, by, r]) => Math.hypot(px - bx, py - by) < r + 5 * hash(i, j, 4))) {
        const light = -.5 * q - .72 * v + .4 * soft * Math.sin(a * .4 + 1.7 * Math.sin(j * .33)) * Math.cos(j * .52 + a * .1), s = light > .62 ? 0 : light > .2 ? 1 : light > -.4 ? 2 : light > -.85 ? 3 : 4;
        c = n >= 0 && !edge ? DIP[n][s] : DYE[Math.floor(clamp(.5 + .52 * Math.sin(a * .13 + j * .2 + 1.2 * Math.sin(j * .11))) * 4.99)][s];
      }
      if (c !== ink) { flush(i); ink = c; from = i; }
    }
    flush(i1);
  }
}

export function lines(ctx) {
  const { D, agent, agents, lead } = ctx, n = D.code?.lines_added; if (!(n >= 1000)) return null;
  const all = amount(n), say = ({ str, unit }, v) => [BEFORE, unit ? unit + (LANG === 'zh' ? '' : ' ') + AFTER : counted(v, AFTER)];
  // the number comes with the first beat of a bar, wherever in the film this is
  const bar = toBar(2.75, ctx.t0), NUM = bar > 4 ? bar - 2 : bar, CATCH = .375, SECOND = 1.5, FULL = NUM - .3, SLIP = NUM - 1.15, RISE = NUM - .8;
  const SIZE = lerp(74, lay(200, 206), clamp(Math.log10(n / 1000) / 3.5)), RX = SIZE * lay(1, 1.19), RY = SIZE * lay(1.14, 1);
  // ---- when a line is all wound up: two of them, each with its beat; then closer and closer
  const DONE = [1, SECOND]; for (let t = SECOND; ;) { const left = FULL - t, step = left > 1.6 ? .5 : left > .95 ? .25 : left > .45 ? .125 : .0625; t += step; if (t > FULL + 1e-6) break; DONE.push(t); }
  const FLY = DONE.flatMap((a, k) => Array.from({ length: k < 4 ? 1 : k < 7 ? 2 : 3 }, (_, q) => ({ k: k * 3 + q, a: a + q * .03, d: k < 2 ? .625 : lerp(.5, .34, clamp((k - 2) / 5)), lane: k < 2 ? 0 : 2 * hash(k, q, 21) - 1, first: k < 2 })));
  const heat = t => P(t, SECOND, FULL), landed = t => DONE.findLast(a => a <= t) ?? -9, count = t => (t < 1 ? 0 : t < SECOND ? 1 : t < SECOND + .25 ? 2 : Math.floor(Math.exp(lerp(Math.log(3.01), Math.log(n * .94), P(t, SECOND + .25, NUM - .05)))));
  const turned = through([.5, 1, SECOND, SECOND + (FULL - SECOND) * .5, FULL, NUM, NUM + 1.4], [0, 5, 12, 34, 88, 98, 112]);

  // ---- what happens after the number: two bites, and then the lead lets go
  const bite = (i, d) => (d - NUM > 2.6 ? NUM + 1 : NUM + .5) + i * .5, DROP = d => d - .72, FLOOR = d => d - .34;
  /** the floss: its middle, how wide and how high it is */
  const size = t => { const h = heat(t), one = P(t, .8, 1, E.out2), two = P(t, 1.3, SECOND, E.out2), k = t < NUM ? .74 * h ** .8 : 1; let rx = 50 * one + 10 * two, ry = 17 * one + 15 * two; rx = lerp(rx, RX, k); ry = lerp(ry, RY, k); const puff = P(t, NUM, NUM + .2, E.outBack); if (t >= NUM) { rx = lerp(.7 * RX, RX, puff); ry = lerp(.7 * RY, RY, puff); } const hold = P(t, FULL, NUM - .02, E.io3) * (t < NUM), w = .09 * thud(t, NUM + .1, 6, 17) + (t < NUM && t > SECOND ? .05 * thud(t, landed(t), 16, 26) * (1 - h) : 0) - .07 * hold; return [rx * (1 + w), ry * (1 - .9 * w - .05 * hold)]; };
  const up = t => 62 * P(t, RISE, NUM - .28, E.io3) * (1 - P(t, NUM - .15, NUM, E.in2)), big = t => P(t, SECOND, lerp(SECOND, FULL, .55), E.io3), sway = t => (t < NUM ? 0 : 20 * Math.sin((t - NUM) * TAU * .9) * Math.exp(-(t - NUM) * .7));
  const middle = (t, d) => {
    const b = big(t), s = heat(t), fall = P(t, DROP(d) + .06, FLOOR(d), E.in2), [, ry] = size(t), turn = t * TAU * 1.5, x = LEAD.x + lerp(lay(74, 86), 4, b) + 13 * Math.cos(turn) * P(t, CATCH, .8) * (1 - P(t, FULL, NUM)) + sway(t) * (1 - fall) - 16 * Math.sin(TAU * 2 * t) * P(t, SLIP, RISE) * (t < NUM) * s;
    return [x, lerp(HIGH - up(t) + 5 * Math.sin(turn) * (1 - s) + 16 * thud(t, NUM, 9, 20), FL - .8 * ry, fall) + (fall >= 1 ? 9 * thud(t, FLOOR(d), 9, 20) : 0)];
  };
  const pose = (t, d) => {
    const p = { x: LEAD.x, y: Y, w: LEAD.w, color: lead.color, state: 'happy', look: [.8, -.35], glow: .5, rot: 0 }; if (t <= 0) return p;
    const s = P(t, SLIP, RISE) * (t < NUM), l = up(t) / 62, s2 = Math.sin(TAU * 2 * t);
    if (t < CATCH) { p.look = [.7, -.9]; p.y -= 34 * bump(P(t, CATCH - .2, CATCH + .1)); } else if (t < NUM) { p.look = [lerp(.8, 0, big(t)), lerp(-.6, -1, big(t))]; p.y -= 12 * bump(mod(t, .5) / .4) * (1 - s) * (t < FULL); p.rot = .05 * Math.sin(TAU * t) * (1 - s); squash(p, .07 * thud(t, landed(t), 15, 26) * (1 - heat(t))); }
    // the feet go, and then the ground does
    if (s > 0) { p.state = 'wow'; p.x += s * (1 - l) * (18 * s2 + 5 * Math.sin(t * 71)); p.rot = s * (-.15 * s2 * (1 - l) + l * .3 * Math.sin(TAU * 1.7 * (t - RISE))); p.y -= up(t); }
    if (t >= NUM) { squash(p, .26 * thud(t, NUM)); p.state = t < NUM + .35 ? 'wow' : 'happy'; p.look = [sway(t) / 24, -.9]; p.x += .55 * sway(t); p.rot = -.004 * sway(t); }
    if (t > DROP(d)) { const u = P(t, DROP(d) + .1, d - .16), c = P(t, DROP(d), DROP(d) + .1); if (u <= 0) squash(p, .2 * bump(c * .8)); else { p.x = lerp(p.x, OUT, u); p.y = Y - lay(150, 178) * bump(u); p.rot = .16 * bump(u); p.state = 'happy'; p.look = [.9, 0]; squash(p, .2 * thud(t, d - .16, 16, 24)); } }
    return p;
  };
  const line = (t, d) => { const v = big(t), p = pose(t, d), h = p.w * (agent.tall ?? .74), grip = [lerp(p.x + p.w * .62, p.x + 2, v), lerp(p.y - h * .58, p.y - h - 10, v)]; return { p, grip }; };

  // ---- the others: one on each side, and they get their share
  const others = agents.filter(a => a.id !== lead.id), HUE = LEND.map((_, i) => (others.length ? others[i % others.length] : lead).color);
  const GAP = SIZE * .21, hole = i => [LEND[i].s * RX * lay(i ? .97 : .74, i ? .84 : .98), RY * lay(i ? -.02 : .66, i ? .52 : -.06), GAP * (i ? .9 : 1)], bites = (t, d) => [0, 1].filter(i => t >= bite(i, d)).map(hole);
  const friend = (i, t, d) => {
    const q = LEND[i], b = bite(i, d), p = { x: q.x, y: Y, w: q.w, color: HUE[i], state: 'happy', look: [-q.s * .7, -.8], glow: .28, rot: 0 }, at = landed(t);
    if (t < NUM) { p.y -= t > 1 && t < FULL ? 16 * bump(clamp((t - at) / .22)) * (1 - .6 * heat(t)) : 0; if (t > SLIP) { p.state = 'wow'; p.x += q.s * 10 * P(t, SLIP, RISE); } return p; }
    p.x += q.s * 10 * (1 - P(t, NUM, NUM + .3)); p.y -= 58 * bump(clamp((t - NUM - .04 * i) / .42)); squash(p, .14 * thud(t, NUM + .46 + .04 * i));
    if (t > b - .3) { const [mx, my] = middle(Math.min(t, b), d), [hx, hy] = hole(i), tx = mx + hx + q.s * q.w * .34, ty = my + hy + q.w * .4, u = P(t, b - .3, b), v = P(t, b + .06, b + .42), w = t < b ? E.out2(u) : 1 - v * v; p.x = lerp(q.x, tx, t < b ? u : 1 - v); p.y = lerp(Y, ty, w); p.rot = -q.s * (.22 * bump(u) * (t < b) - .16 * bump(v)); p.state = t > b - .2 && t < b + .1 ? 'wow' : 'happy'; p.look = [-q.s * .9, -.2]; squash(p, .2 * thud(t, b + .42)); }
    if (t > b + .5) { p.look = [-q.s * .8, -.1]; p.y -= 9 * bump(mod(t * 2 + i * .5, 1)); if (t > FLOOR(d)) p.y -= 40 * bump(clamp((t - FLOOR(d) - .03 * i) / .34)); }
    return p;
  };
  /** the piece they have got: a thread still holds it for a moment, and then it does not */
  const piece = (g, i, t, d, p) => {
    const q = LEND[i], b = bite(i, d); if (t < b) return; const x = p.x - q.s * p.w * .5, y = p.y - p.w * .52, r = GAP * lerp(.86, .5, P(t, b + .5, d + .6)); if (t < b + .26) { const [mx, my] = middle(t, d), [hx, hy] = hole(i), v = P(t, b, b + .26); for (let k = -1; k < 2; k++) for (let j = 1; j < 14; j++) { const u = j / 14, z = 11 * (1 - v * bump(u)); g.fillStyle = [...SUGAR, INK[2]][mod(j + k, 6)]; g.fillRect(lerp(mx + hx, x, u) - z / 2, lerp(my + hy + k * 24 * (1 - v), y + k * 12, u) + 40 * v * bump(u) - z / 2, z, z); } }
    floss(g, x, y, r * 1.1, r, 10 + i * 9, { seed: 9 + i });
  };

  // ---- a line on its way: out of the pan, a bow through the air, and onto the floss at its right
  const way = (f, t, d) => {
    const [mx, my] = middle(t, d), [rx, ry] = size(t), x1 = mx + Math.max(4, rx - 10), y1 = my + f.lane * ry * .42, x0 = PAN.x - 24, y0 = HEAD - 8, bow = lay(150, 120) * (1 + .35 * f.lane), A = [[x0, y0], [lerp(x0, x1, .42), y0 - 6 + 26 * f.lane], [lerp(x0, x1, .72), y1 - bow], [x1, y1]], pts = [], len = [0];
    for (let i = 0; i <= 26; i++) { const u = i / 26, v = 1 - u, w = [v * v * v, 3 * v * v * u, 3 * v * u * u, u * u * u], q = [0, 1].map(k => A.reduce((s, a, j) => s + a[k] * w[j], 0)); pts.push(q); if (i) len.push(len[i - 1] + Math.hypot(q[0] - pts[i - 1][0], q[1] - pts[i - 1][1])); }
    return { all: len[26], at: s => { let i = 1; while (i < 26 && len[i] < s) i++; const u = (s - len[i - 1]) / (len[i] - len[i - 1] || 1); return [lerp(pts[i - 1][0], pts[i][0], u), lerp(pts[i - 1][1], pts[i][1], u)]; } };
  };
  const thread = (g, f, t, d) => {
    const u = (t - f.a + f.d) / f.d; if (u <= 0 || u >= 1) return; const w = way(f, t, d), row = code(f.k), Z = f.first ? 14 : 12, cells = row.end - row.in, e = f.first ? .5 + .5 * Math.sign(u - .5) * Math.abs(2 * u - 1) ** 1.5 : u, head = (w.all + cells * Z) * e, low = f.first ? 6 : 4;
    g.fillStyle = rgba('#ffd3ec', .55); for (let s = Math.max(0, head - cells * Z - 60); s < Math.min(head + 14, w.all); s += 7) { const [x, y] = w.at(s); g.fillRect(x - low / 2, y - low / 2, 7.5, low); }
    for (let k = 0; k < cells; k++) { const c = row[row.in + k], s = head - k * Z; if (c < 0 || s < 0 || s > w.all) continue; const [x, y] = w.at(s), z = Z + 1; g.fillStyle = INK[c]; g.fillRect(Math.round(x - z / 2), Math.round(y - z / 2), z, z); }
  };

  // ---------- the stall ----------
  const stall = (g, t) => {
    const hot = heat(t) * (t < NUM ? 1 : Math.exp(-(t - NUM) * 1.6)), hit = t < NUM ? Math.exp(-Math.max(0, t - landed(t)) * 12) : 0, jig = Math.sin(t * 60) * 2.6 * hot, x = LEFT, w = M.w, dark = mix(BLUE, PAL.night, .34), pan = turned(clamp(t, .5, NUM + 1.4)) * 1.3 + Math.max(0, t + 1) * 5;
    glow(g, M.x, COUNTER - 120, lay(420, 520), '#ff9ad5', .2 + .16 * hot);
    g.save(); g.translate(M.x, FL); g.scale(1 + .006 * hit, 1 - .012 * hit); g.translate(-M.x, -FL);
    g.fillStyle = rgba('#ffb6e2', .1 + .12 * hot); g.fillRect(x + 14, SIGN.y + SIGN.h, w - 28, COUNTER - SIGN.y - SIGN.h);
    // the pan, and the head in it that throws the threads
    const cx = PAN.x + jig, rim = COUNTER - PAN.h, half = PAN.w / 2; glow(g, cx, HEAD, 150, '#ff7ac0', .35 + .4 * hot); g.fillStyle = '#2a3170'; g.fillRect(cx - half + 12, rim - 14, PAN.w - 24, 20);
    for (let k = 0; k < 2 + Math.round(3 * hot); k++) { const row = code(k + 3); for (let i = 0; i < PAN.w - 48; i += 11) { const c = row[mod(Math.floor(i / 11 + pan * (1 + .2 * k) + k * 9), LONG)]; if (c < 0) continue; g.fillStyle = mix(INK[c], '#2a3170', .15 + .1 * k); const s = Math.min(1, Math.min(i, PAN.w - 48 - i) / 70); g.fillRect(cx - half + 24 + i, rim - 10 - k * 13 * s, 11.4, 8); } }
    g.fillStyle = '#8a8fa8'; g.fillRect(cx - 26, HEAD - 8, 52, 36); g.fillStyle = mix('#c3c9e6', '#ffffff', .4 * hot); g.fillRect(cx - 34, HEAD - 18, 68, 12); for (let i = 0; i < 4; i++) { g.fillStyle = mix('#5a3560', '#ffb0de', .35 + .65 * ((i + Math.floor(pan / 2)) % 2 ? 1 : .1) * (.4 + .6 * hot)); g.fillRect(cx - 22 + i * 12, HEAD - 2, 8, 24); }
    for (let r = 0; r < 7; r++) { const v = r / 7, hw = half * lerp(1, .78, v ** 1.4), y = rim + r * PAN.h / 7, h = PAN.h / 7 + .4; g.fillStyle = mix('#aab4e6', PAL.night, .12 + .3 * v); g.fillRect(cx - hw, y, hw * 2, h); g.fillStyle = mix('#dfe5ff', PAL.night, .08 + .3 * v); for (let q = -1; q < 5; q++) { const f = mod(-pan / 9, 1), a = clamp((q + f) / 5), b = clamp((q + f + .34) / 5); if (b > a) g.fillRect(cx - hw + a * hw * 2, y, (b - a) * hw * 2, h); } }
    g.fillStyle = '#eef1ff'; g.fillRect(cx - half - 8, rim - 4, PAN.w + 16, 10);
    // the sticks
    g.fillStyle = '#fff6df'; for (const [dx, h] of [[-12, 56], [12, 50], ...(t <= 0 ? [[0, 70]] : [])]) g.fillRect(JAR + dx - 4, COUNTER - 34 - h * .6, 8, h * .6); g.fillStyle = '#d6487f'; g.fillRect(JAR - 22, COUNTER - 44, 44, 44); g.fillStyle = PAL.pink; g.fillRect(JAR - 22, COUNTER - 44, 30, 44); g.fillStyle = CREAM; g.fillRect(JAR - 22, COUNTER - 30, 44, 8);
    g.fillStyle = PAL.gold; for (const q of [x, x + w - 18]) g.fillRect(q, SIGN.y, 18, COUNTER - SIGN.y);
    // counter and base
    g.fillStyle = BLUE; g.fillRect(x, COUNTER + 16, w, FL - COUNTER - 16); g.fillStyle = dark; const cols = lay(4, 5), pw = (w - 60 + 32) / cols; for (let i = 0; i < cols; i++) g.fillRect(x + 30 + i * pw, COUNTER + 44, pw - 32, FL - COUNTER - 72); g.fillStyle = PAL.gold; g.fillRect(x - 14, COUNTER, w + 28, 20);
    // the roof: stripes, and a fringe that hangs over the sign
    const m = lay(9, 11), sw = (w + 28) / m; for (let i = 0; i < m; i++) { g.fillStyle = i % 2 ? CREAM : BLUE; g.fillRect(x - 14 + i * sw, ROOF, sw + .4, 52); }
    // the sign: an editor that somebody types in. A line that goes into the pan moves up and away
    const bw = w + lay(48, 74), bx = M.x - bw / 2, by = SIGN.y, bh = SIGN.h; g.fillStyle = PAL.gold; g.fillRect(bx, by, bw, bh); g.fillStyle = '#0b1030'; g.fillRect(bx + 24, by + 20, bw - 48, bh - 40);
    const gone = DONE.reduce((v, a, k) => v + P(t, a - (k < 2 ? .6 : .4), a - (k < 2 ? .4 : .28), E.io3), 0) + Math.max(0, t - NUM) * .5; g.save(); g.beginPath(); g.rect(bx + 24, by + 20, bw - 48, bh - 40); g.clip(); for (let L = Math.floor(gone) - 1; L < gone + 5; L++) { const y = by + 32 + (L - gone) * 27, row = code(L * 3), now = L - gone < .5 && L - gone > -.6; g.fillStyle = '#33407f'; g.fillRect(bx + 40, y, 14, 12); for (let i = 0; i < LONG; i++) { const c = row[i], X = bx + 74 + i * 12; if (c < 0 || X > bx + bw - 40) continue; g.fillStyle = now ? INK[c] : mix(INK[c], '#0b1030', .34); g.fillRect(X, y, 12.4, 13); } } g.restore();
    const step = Math.floor(t * (t < SECOND ? 4 : 8)), dot = (i, dx, dy) => { const on = t > 0 && (t >= NUM ? (i + step) % 2 : (i + step) % 3 === 0); g.fillStyle = on ? '#fffdf2' : mix(PAL.gold, PAL.night, .5); g.fillRect(dx - 5, dy - 5, 10, 10); if (on) glow(g, dx, dy, 22, PAL.gold, .5); }, nx = lay(14, 17); for (let i = 0; i < nx; i++) { const dx = bx + 12 + i * (bw - 24) / (nx - 1); dot(i, dx, by + 10); dot(i + 1, dx, by + bh - 10); } for (let i = 1; i < 3; i++) { const dy = by + 10 + i * (bh - 20) / 3; dot(i, bx + 12, dy); dot(i + 1, bx + bw - 12, dy); }
    g.restore();
  };

  const stick = (g, [x0, y0], [x1, y1]) => { const l = Math.hypot(x1 - x0, y1 - y0); g.save(); g.translate(x0, y0); g.rotate(Math.atan2(y1 - y0, x1 - x0)); g.fillStyle = '#c9b488'; g.fillRect(-26, -6, l + 26, 13); g.fillStyle = '#fff6df'; g.fillRect(-26, -6, l + 26, 8); g.restore(); };
  // the widest number that goes by while it counts: in portrait it says how high all of them can be
  const long = fmtInt(Math.min(n, WHOLE - 1)), tallest = tallUp(all.str), low = Math.min(tallest, tallUp(long));
  return {
    id: 'lines', peak: NUM + .4, enters: ['along'], leaves: ['along', 'up'], over: lay(0, 400), y: 0, in: { crew: { lead: pose(0, 6) }, item: null }, out: d => ({ crew: { lead: { ...pose(d, d), y: Y, rot: 0, sx: 1, sy: 1 } }, item: null }), claims: [{ say: all.str, is: `code.lines_added / ${all.one}` }],
    own: (t, d) => ({ lead: pose(t, d), item: null }),
    draw(g, t, d, own) {
      const h = heat(t), [rx, ry] = size(t), [mx, my] = middle(t, d), { p, grip } = line(t, d), jolt = t < NUM ? 0 : 10 * Math.exp(-(t - NUM) * 9) * Math.sin((t - NUM) * 60), let1 = t > DROP(d) + .1;
      g.save(); g.translate(0, jolt); stall(g, t);
      if (t > SECOND) glow(g, mx, my, 1.7 * rx, '#ff9ad5', (.16 + .1 * h + (t >= NUM ? .3 * Math.exp(-(t - NUM) * 4) : 0)) * P(t, SECOND, NUM));
      const back = [0, 1].map(i => friend(i, t, d)); back.forEach((q, i) => { if (t < bite(i, d) - .3) act(g, agent, { ...q, arms: t > NUM && t < NUM + .7 ? [[1, .5, 1, true], [-1, -.5, 1, true]] : t > SLIP && t < NUM ? [[1, .56, .8, true], [-1, -.56, .8, true]] : [] }, t, 30 + i); });
      for (const f of FLY) if (f.lane >= 0) thread(g, f, t, d);
      // the stick comes flying from the counter, over and over; then it is in the hand, and in the middle of the floss
      if (t > 0 && t < CATCH) { const u = t / CATCH, a = -Math.PI / 2 - TAU * 1.5 * (1 - u), x = lerp(JAR, grip[0], u), y = lerp(COUNTER - 60, grip[1], u) - 130 * bump(u) * (1 - .3 * u), l = Math.hypot(mx - grip[0], my - grip[1]); if (own) stick(g, [x - Math.cos(a) * l * .5 * (1 - u), y - Math.sin(a) * l * .5 * (1 - u)], [x + Math.cos(a) * l * lerp(.5, 1, u), y + Math.sin(a) * l * lerp(.5, 1, u)]); } else if (own && t >= CATCH && !let1) stick(g, grip, [mx, my - Math.min(ry * .4, 30)]);
      if (t > .8 && rx > 6) { const spin = turned(clamp(t, .5, NUM + 1.4)); if (ry > 40) for (let k = 0; k < 26; k++) { const a = k * TAU / 26 + spin * .03, v = 1.04 + .12 * hash(k, 5), q = my + Math.sin(a) * ry * v; if (q > FL - 8) continue; g.fillStyle = rgba(SUGAR[k % 5], .42); g.fillRect(Math.round(mx + Math.cos(a) * rx * v) - 4, Math.round(q) - 4, 8, 8); } floss(g, mx, my, rx, ry, spin, { bites: bites(t, d), foot: FL }); }
      { const seen = 1 - P(t, SECOND + .2, SECOND + .5); for (const k of [0, 1]) { const f = FLY[k], v = P(t, f.a - .2, f.a), row = code(f.k); if (v <= 0 || seen <= 0) continue; const m = Math.ceil(5.5 * v), y = my - 9 + k * 20; g.globalAlpha = seen; for (let i = -m; i < m; i++) { const c = row[row.in + mod(i + Math.floor(turned(t)), row.end - row.in)]; g.fillStyle = c < 0 ? '#ffd3ec' : INK[c]; const z = c < 0 ? 6 : 13; g.fillRect(mx + i * 11, y + .1 * i * i - z / 2, 11.4, z); } g.globalAlpha = 1; } }
      for (const f of FLY) if (f.lane < 0) thread(g, f, t, d);
      // it puffs up: small ones fly off it, and characters
      if (t >= NUM && t < NUM + .8) { const u = (t - NUM) / .8, e = E.out3(u); for (let k = 0; k < 30; k++) { const a = k * TAU / 30 + .3 * hash(k, 31), v = .8 + lay(.5, .85) * e * (.5 + .5 * hash(k, 32)), x = mx + Math.cos(a) * RX * v, y = my + Math.sin(a) * RY * (.8 + (Math.sin(a) < 0 ? .3 : .6) * e * (.5 + .5 * hash(k, 33))) + 40 * u * u; if (k % 2) cloud(g, x, y, (10 + 14 * hash(k, 34)) * (1 - .5 * u), SUGAR[k % 5], .8 * (1 - u * u)); else { g.fillStyle = rgba(INK[k % 7], 1 - u * u); g.fillRect(x - 14, y - 6, 28, 12); } } }
      // the feet find nothing to stand on
      if (t > SLIP && t < RISE + .15) for (let k = 0; k < 14; k++) { const v = mod(t * 3.4 + hash(k, 41), 1), s = k % 2 ? 1 : -1, z = 13 * (1 - v); g.fillStyle = rgba('#c3cdf8', .75 * (1 - v) * P(t, SLIP, SLIP + .15)); g.fillRect(p.x + s * (p.w * .34 + 90 * v) - z / 2, FL - 6 - 46 * v * hash(k, 42) - z / 2, z, z); }
      sparks(g, LEAD.x, FL, t - NUM, .5, 20, lay(230, 320), 90, '#ffc2e2', 16, 0, Math.PI);
      if (own) { const wave = .08 * Math.sin(t * 25), two = big(t) > .3, spread = P(t, NUM, NUM + .12), hands = let1 ? [[1, .58, .8, true], [-1, -.58, .8, true]] : t <= .02 ? [] : t < CATCH ? [[1, .56, 1.0 * P(t, 0, .2), true], [-1, -.56, .7, true]] : spread > 0 ? [[1, lerp(.06, .52, spread), .92, true], [-1, -lerp(.06, .52, spread), .92, true]] : [[1, ...grip], two ? [-1, grip[0] - 4, grip[1] + 16 * (1 - big(t))] : [-1, -.6, .62 + wave, true]]; act(g, agent, { ...p, arms: hands }, t, 1); }
      back.forEach((q, i) => { if (t >= bite(i, d) - .3) { const far = t < bite(i, d), s = LEND[i].s; act(g, agent, { ...q, arms: far ? [[1, .5, 1, true], [-1, -.5, 1, true]] : [[-s, q.x - s * q.w * .52, q.y - q.w * .4], [s, s * .4, .3, true]] }, t, 30 + i); piece(g, i, t, d, q); } });
      for (const i of [0, 1]) { const [hx, hy] = hole(i); sparks(g, mx + hx, my + hy, t - bite(i, d), .35, 10, 100, 70, SUGAR[i * 4], 12); } sparks(g, mx, FL, t - FLOOR(d), .45, 16, RX * 1.35, 70, '#d8c0ff', 14, 0, Math.PI); sparks(g, grip[0], grip[1], t - CATCH, .3, 8, 70, 60, PAL.gold, 11);
      g.restore();
      // the number: it counts what is on the stick
      if (t >= 1) {
        const v = count(t), q = t < NUM ? amount(v) : all, words = say(q, v);
        if (!WIDE) tell(g, t, NUM, q.str, words, { from: 1, off: d + .15, h: t < NUM ? low : tallest, y: TELL.y + (t < NUM ? tallest - low : 0) });
        else { const { x0, xn, row } = around(words, q.str, PX); if (words[0]) glance(g, words[0], x0, 264, PX); glance(g, words[1], xn + numGrid(q.str, 30).cols * 6 + 26, 264, PX); land(g, Math.max(t, NUM), NUM, q.str, '', xn, 84, 180, { row: t < NUM ? null : row, kick: t < NUM ? 0 : .24 }); }
      }
      return { bloom: .5, flash: t >= NUM ? .24 * Math.exp(-(t - NUM) * 9) : 0, flashColor: '#ffc2e2' };
    },
    sfx(s, t0, d) {
      const fit = (t, m) => s.fit?.(t0 + t, m) ?? m, UP = [57, 60, 64, 67, 69, 72, 76, 79, 81, 84];
      s.tick(t0 + .02, .8); s.whoosh(t0 + .02, .34, .35, true); s.stamp(t0 + CATCH, .3); s.pluck(t0 + CATCH, fit(CATCH, 69), .6, .18, -.2);
      // every line is a string that is plucked, the first two with a slide of air before them
      DONE.forEach((a, k) => { const m = fit(a, UP[Math.min(9, k)]), pan = k % 2 ? .3 : -.3; if (k < 2) { s.whoosh(t0 + a - .5, .5, .34, true); s.stamp(t0 + a, .4); s.pluck(t0 + a, m, .9, .3, pan); s.pluck(t0 + a + S16, m + 12, .4, .16, -pan); } else { s.pluck(t0 + a, m, lerp(.7, .42, clamp(k / 10)), .16, pan); s.tick(t0 + a, .35, true); } });
      s.whoosh(t0 + RISE - .05, .55, .5, true); s.whoosh(t0 + NUM - .16, .16, .3, false);
      s.stamp(t0 + NUM, 1); s.impact(t0 + NUM, .7); s.whoosh(t0 + NUM, .7, .7, false); s.sparkle(t0 + NUM + .05, .45, 84); [69, 76, 81, 88].forEach((m, k) => s.bell(t0 + NUM + k * .02, fit(NUM, m), .5 - .07 * k, 1.5, k % 2 ? .3 : -.3));
      [0, 1].forEach(i => { const b = bite(i, d); s.whoosh(t0 + b - .28, .28, .25, true); s.pop(t0 + b, fit(b, i ? 76 : 72), .8, i ? .4 : -.4); s.flip(t0 + b + .1, .3); s.stamp(t0 + b + .42, .28); });
      s.whoosh(t0 + DROP(d) + .06, .32, .35, false); s.stamp(t0 + FLOOR(d), .45); s.pluck(t0 + FLOOR(d), fit(d, 64), .5, .2, 0); s.stamp(t0 + d - .16, .3);
    },
  };
}
