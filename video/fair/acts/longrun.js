// A merry-go-round that does not stop. Everybody gets on, the lamps come on, and round it goes: the hours add up with every turn, the moon goes down, the sun comes up and goes down again. One after the other they fall asleep
// in the saddle and are thrown off, onto a heap beside it, and do not even wake up from that. The lead rides on alone, quicker and quicker, until the whole thing leaves the ground. It comes down on the first beat of a bar, with the number.
// How long the time was is how much of this there is: after two hours nobody is off yet, they only yawn; after thirty it has been day twice.
import { WIDE, W, H, CX, lay, PAL, TAU, E, P, clamp, lerp, hash, mix, rgba, glow, numGrid, toBar } from '/engine/index.js';
import { T, counted } from '../words.js';
import { FL, S16, act, around, bump, glance, land, sparks, squash, tallUp, tell, thud } from '../base.js';
import { POLE, SEAT, WARM, horse, through } from '../props.js';

const Y = FL + 6, [TOPIC, UNIT] = T.longrun, GO = .5, SPOTS = 5;
// R: from the column to a pole; HALF: half of the roof; K: a cell of a horse; DT: the boards they ride over; EAVE, PEAK: where the roof ends and where it begins; MAST: how far the pennant stands above it.
// In landscape the number is right over the roof: all of it, at the top of the jump, stays at least 30 below the shadow of the number (LIFT)
const R = lay(296, 392), HALF = lay(446, 540), K = lay(10, 10.2), DT = FL - lay(70, 52), EAVE = DT - lay(372, 344), PEAK = EAVE - lay(150, 120), MAST = lay(40, 30), BOB = lay(34, 36), RW = SEAT.w * K, REACH = (POLE.x - SEAT.x) * K, MIDDLE = Math.asin(REACH / R) / TAU;
// where the lead gets on and where it gets off again, and the heap: x, and how many are under it
const FROM = { x: lay(168, 300), w: lay(200, 226) }, TO = { x: lay(470, 1330), w: lay(210, 236) }, BED = lay(118, 128), HEAP = lay([[826, 0], [952, 0], [886, 1], [898, 2]], [[1610, 0], [1744, 0], [1674, 1], [1686, 2]]);

export function longrun(ctx) {
  const { D, agent, agents, lead } = ctx, n = D.together?.longest_run_h; if (!(n >= 1)) return null;
  const str = n.toLocaleString('en-US', { maximumFractionDigits: 2 }), TENTHS = n < 4 || (n < 10 && str.includes('.'));
  // the number comes with the first beat of a bar, wherever in the film this is
  const bar = toBar(2.75, ctx.t0), NUM = bar > 4 ? bar - 2 : bar;
  // ---- how it turns. Each of these is a moment at which the lead comes past in front, counted back from the landing: the longer it went on, the more of them, and the closer together
  const LAPS = [...(n < 5 ? [1.5] : n < 20 ? [2.25, 1.25, .5] : [2.5, 1.75, 1.25, .75, .375]).map(b => NUM - b).filter(t => t >= GO + .7), NUM], ALL = LAPS.length, spin = through([GO, GO + .14, ...LAPS, NUM + 1.5], [0, .012, ...LAPS.map((_, k) => k + 1), ALL + 1]);
  /** how often it has been round. After the landing it takes it easy, so that the lead is in front again when it has to go */
  const off = d => d - .5, turns = (t, d) => { if (t <= NUM) return spin(t); const each = (off(d) - NUM) / Math.max(1, Math.round((off(d) - NUM) / 1.5)), s = Math.min(.7, 1.1 * each), v = 1 / each, u = t - NUM; return ALL + u * v + .22 * Math.exp(-u * 5) * Math.sin(Math.min(u / s, 1) * Math.PI) * (u < s); };
  const speed = t => (t < GO || t > NUM ? 0 : (spin(t + .02) - spin(t - .02)) / .04), LIFT = lerp(22, lay(76, 38), clamp((n - 4) / 20)), lift = t => (t >= NUM || t < NUM - 1.1 ? 0 : LIFT * E.io3(P(t, NUM - 1.1, NUM - .4)) * (1 - E.in3(P(t, NUM - .17, NUM))));
  /** a place on it: 0 is the lead's. x: where its pole is; c: 1 in front, -1 behind the column; way: 1 to the right, -1 to the left, and in between while it turns round */
  const spot = (i, t, d) => { const a = (turns(t, d) + i / SPOTS + MIDDLE) * TAU, c = Math.cos(a), px = CX + R * Math.sin(a), way = (c < 0 ? -1 : 1) * clamp(Math.abs(c) * 3.4, .2, 1), f = Math.max(0, t - GO), up = BOB * (.5 - .5 * Math.cos(TAU * (f + i * .4))) * P(t, GO, GO + .5) + (i ? BOB * .5 * (i % 2) * (1 - P(t, GO, GO + .5)) : 0); return { i, c, px, way, x: px - POLE.x * K * way, y: DT - 4 - up, dim: .56 * P(-c, -.12, .3) }; };
  const seat = (i, t, d) => { const q = spot(i, t, d), s = Math.sign(q.way); return { x: q.px - REACH * q.way, y: q.y - SEAT.y * K, w: RW, rot: 0, look: [.8 * s, 0], dim: q.dim, arms: [[s, q.px - REACH * q.way + s * Math.max(REACH * Math.abs(q.way), RW * .6), q.y - POLE.y * K]], c: q.c }; };

  // ---- who rides with it: the others, and when there are not enough of them, some more of the same. Nobody else wears the colour of the lead, unless the lead is the only one there is
  const others = agents.filter(a => a !== lead), pool = others.length ? others : [lead], hue = k => pool[k % pool.length].color, OUT = n < 4 ? 0 : n < 7 ? 1 : n < 12 ? 2 : n < 20 ? 3 : 4;
  // they come off one by one, and land on a beat or a part of one. Which of them, and how long it is in the air, is chosen for all together, so that each is at the right in front when it goes and nobody comes out from behind the column
  const first = Math.max(1.25, NUM - 2.5), gap = Math.max(.125, Math.floor((NUM - 1 - first) / 3 * 8) / 8);
  const slip = (k, i) => { const at = first + (k + 4 - OUT) * gap; let best = null; for (let q = -7; q <= 7; q++) { const go = at - .46 + q * .02, a = (spin(go) + i / SPOTS + MIDDLE) % 1, c = 10 * Math.max(0, .08 - a, a - .28) + Math.abs(a - .17) + Math.abs(q) * .01; if (go > GO + .1 && (!best || c < best.c)) best = { i, at, go, k, c }; } return best; };
  const pick = (k, left) => (k === OUT ? { c: 0, list: [] } : left.map(i => { const f = slip(k, i), rest = pick(k + 1, left.filter(j => j !== i)); return { c: f.c + rest.c, list: [f, ...rest.list] }; }).reduce((a, b) => (b.c < a.c ? b : a))), falls = pick(0, [1, 2, 3, 4]).list;
  const bed = k => ({ x: HEAP[k][0], y: Y - HEAP[k][1] * BED * (agent.tall ?? .74) * .93, w: BED, rot: [0, 0, -.05, .09][k] });
  const mate = (i, t, d) => {
    const f = falls.find(f => f.i === i), p = { ...seat(i, t, d), color: hue(i - 1), state: 'happy', glow: .26 }, u = t - NUM;
    if (!f || t < f.go) {
      // a yawn: the mouth wide open, the eyes shut. Whoever will be thrown off is asleep before that
      const at = f ? f.at - 1.1 : GO + .55 + (i - 1) * (NUM - GO - .9) / 4, y = f ? P(t, at, at + .08) * (1 - P(t, at + .42, at + .5)) : u < 0 ? P(t, at, at + .1) * (1 - P(t, at + .5, at + .6)) : 0;
      if (y > .3) { p.state = 'wow'; p.blink = 1; p.look = [p.look[0] * .3, -.5]; squash(p, -.1 * y); }
      if (f && t > at + .5) { const v = P(t, at + .5, f.go); p.state = 'sleep'; p.rot = Math.sign(p.look[0]) * (.12 + .1 * v + .04 * Math.sin(t * 9)); p.arms = []; }
      if (u >= 0) { p.state = u < .3 ? 'wow' : 'happy'; if (u > .3) p.arms = [...p.arms, [-Math.sign(p.look[0]), -Math.sign(p.look[0]) * .52, .84 + .08 * bump((t * 2 + i * .3) % 1), true]]; }
      return p;
    }
    const b = bed(f.k), v = P(t, f.go, f.at), a = seat(i, f.go, d), q = { ...b, color: p.color, state: 'sleep', glow: .24, look: [0, 0], c: 9 };
    if (v < 1) return { ...q, x: lerp(a.x, b.x, v), y: lerp(a.y, b.y, v * v) - lay(210, 190) * bump(v) * (1 - .3 * v), w: lerp(a.w, b.w, v), rot: lerp(.22, b.rot + TAU, E.io3(v) * .4 + v * .6) };
    // everything that lands beside or on top of it goes through the heap; the big landing wakes them for as long as they are in the air
    const next = falls.reduce((s, o) => s + (o.k > f.k ? .09 * thud(t, o.at) : 0), 0), high = 52 + 26 * HEAP[f.k][1], w = u >= 0 ? clamp(u / .42) : 0; if (w > 0 && w < 1) { q.y -= high * bump(w); q.rot += (f.k % 2 ? -.2 : .2) * bump(w); q.state = 'wow'; q.look = [-.8, -.2]; }
    // the one on top opens its eyes once more, sees who is still going round, and yawns
    const s = f.k === OUT - 1 ? t - NUM - 1 : -1; if (s > 0 && s < .95) { q.state = s < .5 ? 'idle' : 'wow'; q.blink = s < .08 || s > .5 ? 1 : 0; q.look = [clamp((spot(0, t, d).px - b.x) / 500, -1, 1), -.2]; q.rot -= .1 * bump(s / .95); }
    return squash(q, .22 * thud(t, f.at) + next + .2 * thud(t, NUM + .42) + .03 * Math.sin(t * 2.6 + f.k * 1.3));
  };
  const pose = (t, d) => {
    const p = { ...FROM, y: Y, color: lead.color, state: 'happy', look: [.8, -.3], glow: .55, rot: 0, arms: [] }; if (t <= 0) return p;
    if (t < GO) { const b = seat(0, GO, d), v = P(t, .08, GO); if (t < .12) squash(p, .24 * bump(P(t, 0, .12))); return { ...p, x: lerp(p.x, b.x, v), y: lerp(p.y, b.y, v) - 210 * bump(v), w: lerp(p.w, b.w * 1.1, v), rot: v > 0 ? TAU * E.io3(v) : 0, state: v > 0 ? 'wow' : 'happy' }; }
    const last = off(d), s = seat(0, Math.min(t, last), d), ride = { ...p, ...s, w: RW * 1.1, dim: s.dim * .35 };
    if (t >= last) { const v = P(t, last, d); return squash({ ...p, x: lerp(ride.x, TO.x, v), y: lerp(ride.y, Y, v * v) - 150 * bump(v) * (1 - .2 * v), w: lerp(ride.w, TO.w, v), rot: v < 1 ? TAU * E.io3(v) : 0, state: v < 1 ? 'wow' : 'happy', look: [.9, 0] }, .2 * thud(t, d)); }
    const v = speed(t), side = Math.sign(s.look[0]), wave = t > NUM ? 1 : P(v, .9, 1.4); ride.rot = side * -.1 * clamp(v / 2.2); ride.y -= lift(t); ride.arms = s.arms.map(([q, x, y]) => [q, x, y - lift(t)]);
    if (wave > 0) ride.arms.push([-side, -side * lerp(.6, .5, wave), lerp(.4, .84 + .1 * bump((t * 2) % 1), wave), true]);
    if (t > NUM - .17 && t < NUM + .16) ride.state = 'wow'; if (t >= NUM) ride.y -= (t < NUM + .5 ? 20 : 12) * bump(clamp((t - NUM) % .5 / .3)); return squash(ride, .2 * thud(t, GO) + .24 * thud(t, NUM + .28));
  };

  // ---- the sky. The moon stands at the left before and after; in between it has gone round once for every day that it took, or, when it was less than half a day, as far as it goes in that time
  const DAYS = n < 10 ? 0 : clamp(Math.round((n + 6) / 24), 1, 4), WENT = DAYS ? DAYS * TAU : Math.PI * n / 12, REST = -.98, sky = t => REST - WENT * (1 - clamp(spin(Math.min(t, NUM)) / ALL)) + .02 * Math.max(0, t - NUM), arc = a => { const c = Math.cos(a); return [CX + lay(424, 850) * Math.sin(a), FL + 50 - lay(646, 540) * Math.sign(c) * Math.abs(c) ** lay(.16, .56)]; };
  const disc = (g, x, y, moon) => { glow(g, x, y, lay(170, 210), moon ? WARM : '#ffb35c', moon ? .24 : .5); const s = lay(8, 9); g.fillStyle = moon ? '#fff3cf' : '#ffc65a'; for (let j = -7; j < 7; j++) for (let i = -7; i < 7; i++) if (Math.hypot(i + .5, j + .5) < 7.1 && (!moon || Math.hypot(i + 3.6, j + 2.4) > 6.3)) g.fillRect(Math.round(x + i * s), Math.round(y + j * s), s + .4, s + .4); };
  // it waits until the act before has taken its own moon away
  const heaven = (g, t) => {
    const a = sky(t), day = clamp(-Math.cos(a) * 1.5 + .22), low = clamp(1 - Math.abs(Math.cos(a)) * 2.2) * P(-Math.cos(a), -.42, -.05); g.save(); g.beginPath(); g.rect(-W, -H, W * 3, H + FL); g.clip(); g.globalAlpha *= P(t, -.1, .3); if (g.globalAlpha <= 0) { g.restore(); return; }
    if (day > 0 || low > 0) { const v = g.createLinearGradient(0, FL - lay(1300, 860), 0, FL); v.addColorStop(0, rgba('#2f6bff', .16 * day)); v.addColorStop(.6, rgba('#3f86ff', .4 * day)); v.addColorStop(1, rgba(mix('#7db4ff', '#ff7a4d', low), .5 * Math.max(day, low))); g.fillStyle = v; g.fillRect(-W, -H, W * 3, H + FL); }
    for (const moon of [true, false]) { const [x, y] = arc(a + (moon ? 0 : Math.PI)); if (y > FL + 90) continue; if (!moon) for (let k = 0; k < 8; k++) { const b = k * TAU / 8 + t * .8, r = lay(84, 96); g.fillStyle = '#ffb347'; g.fillRect(x + Math.cos(b) * r - 7, y + Math.sin(b) * r - 7, 14, 14); } disc(g, x, y, moon); }
    g.restore();
  };

  // ---- what stands there: a roof with stripes that go round, a column, boards with lamps along the edge
  const BULB = ['#fff6d8', '#c98a1c'], power = t => P(t, GO, GO + .12), hot = t => (t >= NUM ? Math.exp(-(t - NUM) * 3) : 0);
  const bulbs = (g, y, half, m, t, s) => { const on = power(t), all = t >= NUM && t < NUM + .5; for (let i = 0; i < m; i++) { const x = CX - half + (i + .5) * 2 * half / m, near = clamp((t - GO) * 9 - Math.abs(i - m / 2) / m * 5), b = near > 0 && (all || (((i - Math.floor(t * 8)) % 3) + 3) % 3 === 0); g.fillStyle = !near ? '#3d4ab0' : b ? BULB[0] : BULB[1]; g.fillRect(x - s / 2, y - s / 2, s, s); if (b) glow(g, x, y, s * 2.7, WARM, (.45 + .4 * hot(t)) * on); } };
  const roof = (g, t, d) => {
    const s = 10, rows = Math.round((EAVE - PEAK) / s), go = turns(Math.max(t, 0), d) * 4, on = .35 + .65 * power(t), A = mix(PAL.night, '#ff5470', .3 + .55 * on), B = mix(PAL.night, '#ffe3c2', .2 + .68 * on), m = 7;
    for (let j = 0; j < rows; j++) { const v = (j + 1) / rows, half = lerp(16, HALF, .35 * v + .65 * v ** 1.7), y = PEAK + j * s; g.fillStyle = mix(B, PAL.night, .26 * (1 - v)); const h0 = Math.round(half / s) * s; g.fillRect(CX - h0, y, h0 * 2, s + .5); g.fillStyle = mix(A, PAL.night, .26 * (1 - v)); for (let q = -1; q <= m; q++) { const f = ((go % 1) + 1) % 1, a = clamp((q + f) / m), b = clamp((q + f + .5) / m); if (b <= a) continue; const x0 = Math.round((CX - h0 + a * h0 * 2) / 5) * 5, x1 = Math.round((CX - h0 + b * h0 * 2) / 5) * 5; g.fillRect(x0, y, x1 - x0, s + .5); } }
    // the edge: a beam with lamps, and a fringe under it
    const f = ((go % 1) + 1) % 1, w = 2 * HALF / 28; for (let i = 0; i < 28; i++) { const x = CX - HALF + i * w, odd = (((i - Math.floor(f * 4)) % 4) + 4) % 4 < 2; g.fillStyle = odd ? A : B; g.fillRect(x, EAVE + 22, w + .4, 16); g.fillRect(x + w * .2, EAVE + 38, w * .6, 9); }
    g.fillStyle = '#a8671c'; g.fillRect(CX - HALF - 8, EAVE, HALF * 2 + 16, 26); g.fillStyle = PAL.gold; g.fillRect(CX - HALF - 8, EAVE, HALF * 2 + 16, 6); bulbs(g, EAVE + 15, HALF, lay(23, 31), t, 11);
    // on top a ball and a pennant, that flies the harder the quicker it goes
    g.fillStyle = PAL.gold; g.fillRect(CX - 10, PEAK - 12, 20, 14); g.fillRect(CX - 3, PEAK - MAST, 6, 30); for (let i = 0; i < 6; i++) { g.fillStyle = PAL.pink; g.fillRect(CX - 3 - (i + 1) * 8, PEAK - MAST + Math.round(2.5 * Math.sin(t * 13 + i)) + i * 1.4, 8.4, 18 - i * 2.8); }
  };
  const column = (g, t, d) => {
    const x = 62, y = EAVE + 20, h = DT - y, go = ((turns(Math.max(t, 0), d) * 4 % 1) + 1) % 1, on = power(t); glow(g, CX, (y + DT) / 2, lay(330, 430), WARM, (.16 + .3 * hot(t)) * on); g.fillStyle = '#1b2768'; g.fillRect(CX - x, y, x * 2, h); for (let q = -1; q < 3; q++) { const a = clamp((q + go) / 3), b = clamp((q + go + .5) / 3); g.fillStyle = mix('#26358f', '#6f80ec', .5 * on); g.fillRect(CX - x + a * x * 2, y + 40, (b - a) * x * 2, h - 80); }
    g.fillStyle = '#a8671c'; for (const q of [y + 26, DT - 44]) g.fillRect(CX - x - 8, q, x * 2 + 16, 14); g.fillStyle = PAL.gold; for (const q of [y + 26, DT - 44]) g.fillRect(CX - x - 8, q, x * 2 + 16, 5);
  };
  const boards = (g, t) => { const w = HALF - lay(6, 30); g.fillStyle = '#111a4e'; g.fillRect(CX - w, DT, w * 2, FL - DT + 2); for (let i = 0; i < 24; i++) { g.fillStyle = i % 2 ? '#1b2768' : '#141d56'; g.fillRect(CX - w + i * w / 12, DT + 24, w / 12 + .4, FL - DT - 22); } g.fillStyle = '#4053c4'; g.fillRect(CX - w - 10, DT, w * 2 + 20, 24); g.fillStyle = '#6f80ec'; g.fillRect(CX - w - 10, DT, w * 2 + 20, 6); bulbs(g, DT + 15, w, lay(23, 31), t, 10); };
  const pole = (g, q, front) => { const f = c => mix(c, PAL.night, q.dim), y0 = EAVE + 24; g.fillStyle = f('#c98a1c'); g.fillRect(q.px - 6, y0, 12, DT - y0); g.fillStyle = f(PAL.gold); for (let y = y0; y < DT; y += 24) g.fillRect(q.px - 6, y, 12, 12); if (front) g.fillRect(q.px - 11, DT - 8, 22, 8); };

  // in landscape: words and number share a line. It has the size it has everywhere in the film, and is a size smaller for as long as it would not fit into the frame
  const cols = numGrid(str, 30).cols, [px, cell, line] = [[88, 6], [76, 5], [64, 4]].map(([px, u]) => { const q = around([TOPIC, counted(n, UNIT)], str, px), v = cols * (6 - u) / 2; return [px, u, { ...q, x0: q.x0 + v, xn: q.xn + v, x1: q.x1 - v }]; }).find(([, u, q]) => u === 4 || q.x1 - q.x0 <= 1700), { x0, xn, row } = line;
  // a number with tenths keeps them while it counts, or the words after it would jump. It rests on nought until that has been read, and then it runs
  const unit = (q, t) => counted(TENTHS && t < NUM ? 2 : +q, UNIT), sofar = t => { const rest = turns(1.2, 9), v = n * clamp((turns(Math.max(t, 0), 9) - rest) / (ALL - rest)) * .99; return TENTHS ? (Math.floor(v * 10) / 10).toFixed(1) : Math.floor(v).toLocaleString('en-US'); };
  return {
    id: 'longrun', peak: NUM + .25, enters: ['along', 'into'], leaves: ['along', 'up', 'back'], y: 0, in: { crew: { lead: pose(0, 6) }, item: null }, out: d => ({ crew: { lead: { ...pose(d, d), sx: 1, sy: 1, rot: 0 } }, item: null }), claims: [{ say: str, is: 'together.longest_run_h' }],
    own: (t, d) => ({ lead: pose(t, d), item: null }),
    draw(g, t, d, own) {
      heaven(g, t); const up = lift(t), v = speed(t), shake = up > 2 ? Math.sin(t * 58) * 3 * up / 70 : 0, hit = .05 * thud(t, NUM, 10, 20) + .02 * thud(t, GO, 13, 22), places = Array.from({ length: SPOTS }, (_, i) => spot(i, Math.max(t, 0), d));
      const riders = [1, 2, 3, 4].map(i => ({ ...mate(i, Math.max(t, 0), d), i })), me = own ? pose(t, d) : null, riding = own && t >= GO && t < off(d);
      if (up > 1) { g.fillStyle = rgba('#03040a', .5); g.fillRect(CX - HALF + 40, FL - 6, HALF * 2 - 80, 10); glow(g, CX, FL - 4, HALF * .8, WARM, .3 * up / 60); }
      g.save(); g.translate(CX + shake, FL - up); g.scale(1 + hit * .5, 1 - hit); g.translate(-CX, -FL);
      g.fillStyle = rgba('#070b22', .46); g.fillRect(CX - HALF + 30, EAVE + 20, HALF * 2 - 60, DT - EAVE - 20); { const w = g.createLinearGradient(0, EAVE, 0, DT); w.addColorStop(0, rgba(WARM, (.2 + .3 * hot(t)) * power(t))); w.addColorStop(1, rgba(WARM, 0)); g.fillStyle = w; g.fillRect(CX - HALF + 30, EAVE + 20, HALF * 2 - 60, DT - EAVE - 20); }
      const one = q => {
        const mine = !q.i, p = mine ? riding && { ...me, y: me.y + up, arms: me.arms.map(a => (a[3] ? a : [a[0], a[1], a[2] + up])) } : riders[q.i - 1], c = mine ? lead.color : hue(q.i - 1);
        pole(g, q, q.c > 0); if (v > 1.1) for (const [back, al] of [[.045, .1], [.024, .2]]) { const o = spot(q.i, t - back, d); if (o.c * q.c > 0) horse(g, { x: o.x, y: o.y, k: K, sx: o.way, color: c, air: .42, dim: q.dim, alpha: al * clamp(v - 1) }); }
        horse(g, { x: q.x, y: q.y, k: K, sx: q.way, color: c, air: .42 + .1 * Math.sin(q.i * 2), dim: q.dim }); if (p && (mine || p.c < 5)) act(g, agent, p, t, q.i * 5 + 1);
      };
      const order = places.slice().sort((a, b) => a.c - b.c); for (const q of order) if (q.c < 0) one(q); column(g, t, d); boards(g, t); for (const q of order) if (q.c >= 0) one(q); roof(g, t, d); g.restore();
      // under it while it is off the ground, and all round when it comes down: dust
      if (up > 6) for (let k = 0; k < 26; k++) { const a = (t * (1.6 + hash(k, 3)) + hash(k, 4)) % 1, s = k % 2 ? 1 : -1, z = 13 * (1 - a) * up / 60; g.fillStyle = rgba(WARM, .6 * (1 - a)); g.fillRect(CX + s * (HALF * .3 * hash(k, 5) + a * HALF * 1.1), FL - 8 - 34 * a * hash(k, 6), z, z); }
      for (const s of [-1, 1]) sparks(g, CX + s * (HALF - 60), FL, t - NUM, .5, 16, lay(240, 330), 130, WARM, 17, 0, Math.PI); sparks(g, CX, (EAVE + PEAK) / 2, t - NUM, .7, 30, HALF * 1.25, lay(240, 230), PAL.gold, 18); sparks(g, CX, EAVE, t - GO, .45, 20, HALF, 120, PAL.gold, 13);
      for (const f of falls) if (t >= f.go) act(g, agent, riders[f.i - 1], t, f.i * 5 + 1); for (const f of falls) sparks(g, bed(f.k).x, bed(f.k).y, t - f.at, .3, 9, 120, 60, '#8d97d8', 11, 0, Math.PI);
      if (own && !riding) act(g, agent, me, t, 1);
      const now = t < NUM ? sofar(t) : str, al = P(t, -.3, -.05);
      // 0.9 is wider than 1: on the way there it has the middle to itself
      if (!WIDE) tell(g, t, NUM, numGrid(now, 30).cols > numGrid(str, 30).cols ? now : str, [TOPIC, counted(n, UNIT)], { from: -.3, off: d + .3, alpha: al, h: tallUp(str), now, count: q => unit(q, t), kick: clamp(940 / (numGrid(str, 30).cols * tallUp(str) / 30) - 1, .06, .2) });
      else if (al > 0) { glance(g, TOPIC, x0, 264, px, { alpha: al }); glance(g, unit(now, t), xn + numGrid(now, 30).cols * cell + 26, 264, px, { alpha: al }); land(g, Math.max(t, NUM), NUM, now, '', xn, 264 - 30 * cell, 30 * cell, { row, kick: t < NUM ? 0 : .2, alpha: al }); }
      return { bloom: .5, flash: t >= NUM ? .3 * Math.exp(-(t - NUM) * 9) : t >= GO ? .1 * Math.exp(-(t - GO) * 10) : 0, flashColor: PAL.gold };
    },
    sfx(s, t0, d) {
      // its own little organ: a note for every fifth of a turn, so it gets quicker by itself, and climbs
      const TUNE = [57, 64, 60, 67, 64, 69, 72, 67, 76, 72, 79, 76, 81]; s.whoosh(t0 + .06, .4, .4, true); s.stamp(t0 + GO, .8); s.pop(t0 + GO, 69, .5); s.sparkle(t0 + GO + .02, .35, 76);
      for (let k = 0, t = GO, was = -1; t < NUM - .05; t += S16 / 2) { const q = Math.floor(spin(t) * SPOTS); if (q > was) { was = q; s.pluck(t0 + t, TUNE[Math.min(12, Math.floor(k / 2) + (k % 2 ? 2 : 0))] + 12, .42, .14, .35 * Math.sin(k * 1.7)); k++; } }
      LAPS.slice(0, -1).forEach((l, k) => s.whoosh(t0 + l - .12, .26, .22 + .06 * k, k % 2 === 0));
      falls.forEach((f, k) => { s.whoosh(t0 + f.go, f.at - f.go, .35, false); s.stamp(t0 + f.at, .7); s.pluck(t0 + f.at, [69, 67, 64, 60][k], .7, .3, .5); });
      s.riser?.(t0 + NUM - 1.1, t0 + NUM - .15, .35 * clamp(n / 20)); s.stamp(t0 + NUM, 1.2); s.impact(t0 + NUM, 1); s.crash(t0 + NUM, .4, 1.3); s.sparkle(t0 + NUM + .04, .5, 81); s.bell(t0 + NUM, 81, .6, 1.6, .2); s.bell(t0 + NUM + .015, 88, .4, 1.4, -.2); if (OUT) s.stamp(t0 + NUM + .42, .45);
      for (let b = NUM + .5; b < d - .4; b += .5) [0, .125, .25].forEach((q, k) => s.pluck(t0 + b + q, [81, 76, 72][k], .26, .16, .3 - .3 * k)); s.whoosh(t0 + off(d), .4, .4, false); s.stamp(t0 + d, .6);
    },
  };
}
