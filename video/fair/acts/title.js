// The name. Its signs come down one after another, big and flat, and with every one of them a rank falls in below. The lead lands on top of the last.
// Only one of the names has an army. With the others no ranks fall in: the lights along the edge of the stage come on, a wooden horse gallops up, and the lead lands on its back, under a sky of its own (looks.js).
// Half a beat later one line squeezes in under the name: the figure it was earned with. The name goes up for it, and whoever stands below makes room.
import { LANG, WIDE, W, H, CX, lay, PAL, E, P, F, TAU, clamp, lerp, hash, mix, rgba, glow, measure, note } from '/engine/index.js';
import { FL, S8, about, act, bump, glance, say, seal, sparks, squash, thud } from '../base.js';
import { LOOKS } from '../looks.js';
import { POLE, SEAT, horse } from '../props.js';
import { hoof } from '../sounds.js';

const LOCK = 1, UP = lay(2300, 1500), TOPY = 196, FLOOR = 520, FACE = PAL.gold, SHADE = '#a8431c', RANKS = lay([[1244, 74, 13], [1338, 84, 12], [1446, 96, 10], [1568, 108, 9], [1704, 122, 8]], [[694, 58, 27], [788, 66, 24], [890, 75, 21], [1004, 85, 19]]);
/** when the line under the name comes, how large it is, how far the name goes up for it, and how far each rank goes down */
const SAY = 1.25, SMALL = 60, LIFT = 34, SINK = lay([34, 27, 19, 11, 4], [34, 25, 15, 5]);
const K = 12, LAMP = [PAL.gold, PAL.pink, PAL.mint, PAL.sky, PAL.orange];
/** PORTRAIT: the name stands in rows, in the middle between y0 and y1 together with the line under it. ROW: how wide a row may be; LOW: how wide, when it reaches down to where an app has its buttons */
const ROW = 936, LOW = 816, RAIL = 850, GAP = 108;
const isWide = c => c.charCodeAt(0) > 0x2e7f;
/** what comes down at one go: a character where characters are what is read, otherwise a word */
const signs = s => (isWide(s) ? [...s] : s.split(' ').map((w, i, a) => (i < a.length - 1 ? w + ' ' : w)));

/** the signs in rows: two and two in Chinese, in English as many words to a row as make the name largest; a row more has to be worth it. Every sign knows where it is; the lead sits on the last one of the first row */
function stack(S, line, army) {
  const g = document.createElement('canvas').getContext('2d'), wide = (s, px) => measure(g, s, F.pixel(px)), n = S.length, zh = isWide(S[0]), most = zh ? 360 : 336, [y0, y1] = army ? [330, 1150] : [250, 1072];
  const small = line ? [60, 48].find(px => wide(line, px) <= LOW) : 60, under = !line ? [] : small ? [line] : halves(line), below = line ? GAP + (under.length - 1) * 72 : 0, pitch = zh ? 1.03 : 1.02, up = zh ? .87 : .76;       // pitch, up: from row to row, and how high the letters are, in sizes of the type
  const ways = zh ? [[S.slice(0, 2), S.slice(2)]] : Array.from({ length: 2 ** (n - 1) }, (_, m) => S.reduce((a, s, i) => (i && m >> (i - 1) & 1 ? a.push([s]) : a.at(-1).push(s), a), [[]]));
  const tries = ways.map(rows => { const text = rows.map(q => q.join('').trim()); for (let px = most; ; px -= 12) { const high = px * (up + pitch * (rows.length - 1)), top = Math.max(y0, (y0 + y1 - high - below) / 2), y = text.map((_, k) => top + px * (up + pitch * k)); if (px <= 96 || (high + below <= y1 - y0 && text.every((s, k) => wide(s, px) <= (y[k] > RAIL ? LOW : ROW)))) return { px, text, rows, y: y.map(Math.round), worth: px * (1 - .08 * rows.length) }; } });
  const { px, text, rows, y } = tries.reduce((a, b) => (b.worth > a.worth ? b : a)); g.font = F.pixel(px);
  const at = rows.flatMap((q, k) => { const x0 = Math.round(CX - wide(text[k], px) / 2); return q.map((s, i) => { const x = x0 + (i ? wide(q.slice(0, i).join(''), px) : 0); return { x, y: y[k], w: wide(s.trim(), px) }; }); }), end = at[rows[0].length - 1];
  return { px, at, rows: text.map((s, k) => ({ s, x: Math.round(CX - wide(s, px) / 2), y: y[k] })), y: y.at(-1), mid: (y[0] + y.at(-1)) / 2 - px * .4, seat: { x: end.x + end.w / 2, y: end.y - g.measureText(S[rows[0].length - 1].trim()).actualBoundingBoxAscent }, under, small: !small || y.at(-1) + GAP < RAIL && wide(line, 60) <= ROW ? 60 : small };       // high enough up there is more room for it
}
/** a line in two halves, as equal as they can be */
const halves = s => { const w = s.split(' '), cut = w.map((_, i) => [w.slice(0, i).join(' '), w.slice(i).join(' ')]).slice(1); return cut.length ? cut.reduce((a, b) => (Math.max(...b.map(q => q.length)) < Math.max(...a.map(q => q.length)) ? b : a)) : [s]; };

export function title(ctx) {
  const { D, agent, agents, lead, by } = ctx, won = D.titles?.[0], name = won?.[LANG]; if (!name) return null;       // which one it is follows from the figures (scripts/vcw/rules.py); nobody thinks one up here
  const army = won.id === 'army', look = LOOKS[won.id] || LOOKS.star, line = won[`why_${LANG}`], room = t => (line ? E.outBack(P(t, SAY, SAY + .22)) : 0), crew = agents.length > 1 ? agents.slice(1).map(a => a.color) : [lead.color];
  const up = by.in === 'up' || !by.in, burst = by.in === 'clear', S = signs(name), n = S.length, step = n > 5 ? S8 / 2 : S8, due = S.map((_, i) => LOCK - (n - 1 - i) * step), sum = agents.reduce((a, q) => a + (q.share || 0), 0) || 1, who = k => { let v = hash(k, 5) * sum; for (const a of agents) if ((v -= a.share || 0) <= 0) return a.color; return lead.color; };
  let L = null; const set = () => { if (!WIDE) return (L ||= stack(S, line, army)); if (L) return L; const g = document.createElement('canvas').getContext('2d'), w1 = measure(g, name, F.pixel(12)), px = 12 * Math.floor(Math.min(28, 1660 / w1)), at = [0]; S.reduce((a, s) => (at.push(measure(g, a + s, F.pixel(px))), a + s), ''); const x0 = Math.round(CX - at[n] / 2), y = Math.round(lerp(FLOOR, 430, clamp((336 - px) / 200))) - (army ? 0 : 92); g.font = F.pixel(px); const m = g.measureText(S[n - 1].trim()), lw = measure(g, S[n - 1].trim(), F.pixel(px)); return (L = { px, x0, y, at, seat: { x: x0 + at[n - 1] + lw / 2, y: y - m.actualBoundingBoxAscent } }); };
  // the ranks: whoever stands further back is smaller. A rank falls in with every sign
  const men = !army ? [] : RANKS.flatMap(([y, w, c], r) => Array.from({ length: c }, (_, i) => { const k = r * 40 + i; return { k, r, i, x: CX + (i - (c - 1) / 2) * lay(1064, 1880) / c, y, w, c: who(k), at: due[Math.min(n - 1, Math.floor(r * n / RANKS.length))] + .1 * hash(k, 1) - .04, a: hash(k, 2) * TAU, d: 140 + 620 * hash(k, 3) ** .8 }; }));
  const IN = { x: lay(330, 640), y: lay(700, 470), w: 150, color: lead.color, state: 'happy' }, dip = t => 18 * thud(t, LOCK, 7, 17) * (t >= LOCK), beat = t => bump(((t * 2) % 1) / .72);
  /** the horse: it comes from the left, takes the lead on its back with the last sign, and gallops on, a leap to every other beat */
  const steed = t => { const u = P(t, .1, LOCK, E.out2), q = t > LOCK + .5 ? ((t - LOCK) % 1 - .5) / .46 : -1, air = q >= 0 && q < 1 ? q : null, gait = (t * 2 + .1) % 1; return { x: lerp(-420, CX, u), y: FL - (air == null ? 8 * Math.abs(Math.sin(gait * Math.PI * 2)) : 30 * bump(air)), k: K, gait, air, rot: air == null ? .03 * Math.sin(gait * TAU) : .16 * (2 * air - 1), sy: 1 - .16 * thud(t, LOCK, 10, 20) * (t >= LOCK) }; };
  const onIt = (q, cx, cy) => [q.x + cx * K * Math.cos(q.rot) + cy * K * Math.sin(q.rot), q.y + cx * K * Math.sin(q.rot) - cy * K * q.sy * Math.cos(q.rot)];
  const pose = t => {
    const s = steed(Math.max(t, LOCK)), [sx, sy] = onIt(s, SEAT.x, SEAT.y), seat = army ? set().seat : { x: sx, y: sy }; if (t <= 0) return IN; const p = { ...IN, look: [.2, .6], glow: .55 };
    if (t < LOCK) { const u = t / LOCK, x = lerp(IN.x, seat.x, u), y = lerp(IN.y, seat.y, u * u * u) - 175 * Math.sin(Math.PI * u ** .85), a = E.io3(P(u, .1, .92)) * TAU, q = about(x, y - .37 * IN.w, a, IN.w); return { ...p, x: q.x, y: q.y, rot: a, state: 'wow' }; }
    if (!army) return squash({ ...p, x: seat.x, y: seat.y, rot: s.rot, w: lerp(IN.w, SEAT.w * K, P(t, LOCK, LOCK + .2)), look: [.7, 0] }, .26 * thud(t, LOCK));
    p.x = seat.x; p.y = seat.y + dip(t) - LIFT * room(t) - (t < 1.5 ? 0 : 30 * beat(t)); p.look = t < 3 ? [-.5, .8] : [0, 0]; return squash(p, .26 * thud(t, LOCK) + .1 * thud(t % .5, .36, 14, 22) * (t > 1.5));
  };
  /** PORTRAIT: the same as in draw below, in rows. The rows are drawn from pictures of themselves, and the gate hears of the name as one line, where the first row stands: otherwise it would take every row for a line of its own */
  const inRows = (g, t, Q, lift, off) => {
    const { px, at, rows, y, mid, under, small } = Q, sign = (s, x, yy, white) => { glance(g, s, x, yy, px, { fill: FACE }); if (white > .01) glance(g, s, x, yy, px, { fill: '#ffffff', alpha: white }); };
    if (t >= LOCK) note(g, name, rows[0].x, rows[0].y, measure(g, rows[0].s, F.pixel(px)), px * .72);
    if (t >= LOCK + .16) { g.save(); g.translate(0, dip(t) + lift); rows.forEach(q => glance(g, q.s, q.x + off, q.y + off, px, { fill: SHADE })); rows.forEach(q => sign(q.s, q.x, q.y, .8 * Math.exp(-(t - LOCK - .1) * 7))); g.restore(); }
    else S.forEach((s, i) => { const a = t - due[i] + .13; if (a < 0) return; const v = clamp(a / .13), z = lerp(2.1, 1, v * v), q = at[i], mx = q.x + q.w / 2, my = q.y - px * .4; g.save(); g.translate(0, dip(t)); g.translate(mx, my); g.scale(z, z); g.translate(-mx, -my); g.globalAlpha *= clamp(v * 2); glance(g, s.trim(), q.x + off, q.y + off, px, { fill: SHADE }); sign(s.trim(), q.x, q.y, a < .13 ? 1 : .85 * Math.exp(-(a - .13) * 7)); g.restore(); });
    if (line && t >= SAY) { const v = t - SAY, q = 1 + .3 * Math.exp(-v * 16), yy = y + lift + GAP; g.save(); g.translate(CX, yy - small * .4); g.scale(q, q * clamp(v / .06)); under.forEach((s, k) => say(g, s, 0, small * .4 + k * 72, small, { align: 'center' })); g.restore(); }
    at.forEach((q, i) => sparks(g, q.x + q.w / 2, q.y - px * .4, t - due[i], .5, 18, Math.max(px * .85, q.w * .6), px * .75, PAL.gold, 15)); sparks(g, CX, mid, t - LOCK, .8, 44, 620, 560, PAL.gold, 20);
  };
  return {
    id: 'title', peak: 2.2, poster: 2.2, enters: ['up', 'down', 'clear', 'into'], leaves: ['back'], native: 'back', y: up || burst ? -UP : 0, in: { crew: { lead: IN }, item: null }, out: d => ({ crew: { lead: pose(d) }, item: null }), claims: [],
    own: t => ({ lead: pose(t), item: null }),
    draw(g, t, d, own) {
      const Q = set(), { px, x0, y, at } = Q, last = due.filter(a => t >= a).at(-1) ?? -9, jolt = (t >= LOCK ? 18 : 9) * Math.exp(-(t - last) * 11) * Math.sin((t - last) * 68) * (last > 0), rise = v => { const q = clamp(v); return .7 * E.out2(q) + .3 * q; };
      const lift = -LIFT * room(t); g.save(); g.translate(0, jolt); glow(g, CX, lay(640, 380), 1000, PAL.gold, .04 + .16 * P(t, .3, LOCK) + .22 * (t >= LOCK) * Math.exp(-(t - LOCK) * 4));
      // the lines they stand on are drawn as they come
      if (!army) {
        // the stage: a floor, and lamps along its edge, a quarter of them with every sign. They go by, so it is the horse that moves
        const q = steed(t), v = P(t, 0, .3), lit = due.filter(a => t >= a).length / n, tint = seal(lead.color), gilt = look.gilt ? P(t, look.gilt, look.gilt + .12) : 0; look.back?.(g, t, { agent, crew });
        g.fillStyle = '#5b6cf0'; g.fillRect(CX - 960 * v, FL + 2, 1920 * v, 5);
        if (look.foot) look.foot(g, t); else for (let i = -1; i < 26; i++) { const go = t * 420, x = ((i * 80 - go) % 2080 + 2080) % 2080 - 80, id = i + 1, on = id / 27 < lit && (t < LOCK + .3 || (id + Math.floor(t * 4)) % 3 !== 0), c = look.lamp && Math.abs(x - CX) < 2400 * P(t, LOCK, LOCK + .5) ? look.lamp : LAMP[id % 5]; if (v < 1) continue; if (on) glow(g, x, FL + 66, 74, c, .55); g.fillStyle = on ? c : mix(c, PAL.night, .72); g.fillRect(x - 13, FL + 52, 26, 26); g.fillStyle = '#26358f'; g.fillRect(x - 19, FL + 78, 38, 9); }
        for (let i = 0; i < 14; i++) { const w = 60 + 120 * hash(i, 71), x = W + 200 - ((t * (900 + 700 * hash(i, 72)) + 2400 * hash(i, 73)) % lay(1500, 2500)), y = lay(FL - 300, 560) + lay(260, 300) * hash(i, 74); g.fillStyle = rgba('#8d97d8', .22 * v); g.fillRect(x, y, w, 5); }
        // the same rider once more, and again: they come out of the first one to both sides, the far ones first
        for (let i = look.more || 0; i > 0; i--) { const far = Math.ceil(i / 2), from = LOCK + .25 * far, a = E.outBack(P(t, from, from + .3)), s = steed(t - .07 * i), k = K * (1 - .16 * far), x = q.x + (i % 2 ? 1 : -1) * lay(278, 390) * far * a; if (t <= from) continue; horse(g, { ...s, x, k, color: tint }); act(g, agent, { x: x + SEAT.x * k, y: s.y - SEAT.y * k * s.sy, w: SEAT.w * k, color: lead.color, state: 'happy', look: [.7, 0], glow: .3, rot: s.rot }, t, i * 7); }
        if (q.x > -400) { horse(g, { ...q, color: tint, gilt }); if (t < LOCK) for (let i = 0; i < 4; i++) sparks(g, steed(.3 + i * .18).x - 90, FL - 4, t - .3 - i * .18, .34, 7, 110, 60, '#ffd2a8', 13, 0, Math.PI); }
        sparks(g, CX, FL - 6, t - LOCK, .5, 22, 420, 130, PAL.gold, 17, 0, Math.PI);
      }
      if (army) RANKS.forEach(([ry], r) => { const v = P(t, due[Math.min(n - 1, Math.floor(r * n / RANKS.length))] - .3, due[Math.min(n - 1, Math.floor(r * n / RANKS.length))], E.out3); if (v > 0) { g.fillStyle = mix('#26358f', '#5b6cf0', r / (RANKS.length - 1)); g.fillRect(CX - 960 * v, ry + 2 + SINK[r] * room(t), 1920 * v, 5); } });
      const flock = t < .02 ? [IN.x, up ? lerp(IN.y + UP + 80, IN.y, rise((t + 1.5) / 1.4)) : IN.y] : [lerp(IN.x, CX, P(t, 0, .8)), IN.y];
      for (const m of men) {
        const q = P(t, m.at - .38, m.at, E.io3), fx = flock[0] + Math.cos(m.a + t * 1.4) * m.d * lay(.7, 1.25), fy = flock[1] + Math.sin(m.a + t * 1.4) * m.d * lay(.9, .55) + lay(300, 330), bq = t + 1, bv = burst && t < 0 ? 1 - P(bq, .3, 1, E.io3) : 0, on = t >= m.at, march = on && t > LOCK + .4 ? (m.r + Math.floor(t * 2)) % 2 ? 26 : 9 : 0, p = { x: lerp(fx, m.x, q), y: lerp(fy, m.y + 4 + SINK[m.r] * room(t), q) - 90 * bump(q) * (1 - q) - march * beat(t), w: lerp(m.w * .8, m.w, q), color: m.c, state: on ? 'happy' : 'wow', look: [clamp((CX - m.x) / 900, -1, 1) * .6, -.7], glow: .12 }; if (bv > 0) { const far = 1 - Math.exp(-4 * Math.max(0, bq)); p.x = lerp(p.x, CX - 40 + Math.cos(m.a) * m.d * lay(1.2, 2) * far, bv); p.y = lerp(p.y, lay(620, 420) + Math.sin(m.a) * m.d * lay(1.9, 1.2) * far - 260 * far + 700 * bq * bq, bv); p.w *= 1 + .5 * bv; p.rot = 1.6 * (hash(m.k, 8) - .5) * bv; p.arms = [[1, .6, .95, true], [-1, -.6, .95, true]]; } if (p.y < -60 || p.y > H + 140) continue;
        squash(p, .24 * thud(t, m.at) + (t > LOCK && !march ? .1 * thud(t, LOCK) : 0)); act(g, agent, p, t, m.k);
      }
      // the signs, flat: a shadow of one plain colour, and the face
      const u = px / 12, off = Math.round(u * .62), str = (s, x, yy, c, a) => { g.globalAlpha = a; say(g, s, x, yy, px, { fill: c }); };
      if (!WIDE) inRows(g, t, Q, lift, off);
      else {
      if (t >= LOCK + .16) { g.save(); g.translate(0, dip(t) + lift); g.save(); g.translate(off, off); g.globalAlpha *= .999; if (isWide(name)) for (let i = 0; i < n; i++) say(g, S[i].trim(), x0 + at[i], y, px, { fill: SHADE }); else say(g, name, x0, y, px, { fill: SHADE }); g.restore(); say(g, name, x0, y, px, { fill: mix(FACE, '#ffffff', .8 * Math.exp(-(t - LOCK - .1) * 7)) }); g.restore(); }
      else { if (t >= LOCK) note(g, name, x0, y, at[n], px * .72); S.forEach((s, i) => { const a = t - due[i] + .13; if (a < 0) return; const v = clamp(a / .13), z = lerp(2.1, 1, v * v), w = at[i + 1] - at[i], mx = x0 + at[i] + w / 2, my = y - px * .4; g.save(); g.translate(0, dip(t)); g.translate(mx, my); g.scale(z, z); g.translate(-mx, -my); g.globalAlpha *= clamp(v * 2); say(g, s.trim(), x0 + at[i] + off, y + off, px, { fill: SHADE }); say(g, s.trim(), x0 + at[i], y, px, { fill: mix(FACE, '#ffffff', a < .13 ? 1 : .85 * Math.exp(-(a - .13) * 7)) }); g.restore(); }); }
      if (line && t >= SAY) { const v = t - SAY, q = 1 + .3 * Math.exp(-v * 16), yy = y + lift + (army ? 116 : 112); g.save(); g.translate(CX, yy - SMALL * .4); g.scale(q, q * clamp(v / .06)); say(g, line, 0, SMALL * .4, SMALL, { align: 'center' }); g.restore(); }
      S.forEach((_, i) => sparks(g, x0 + (at[i] + at[i + 1]) / 2, y - px * .4, t - due[i], .5, 18, px * .85, px * .75, PAL.gold, 15)); sparks(g, CX, y - px * .4, t - LOCK, .8, 44, 960, 380, PAL.gold, 20);
      }
      if (own && !army && t >= LOCK) { const q = steed(t); act(g, agent, { ...pose(t), arms: [[1, ...onIt(q, POLE.x + .5, POLE.y)], [-1, -.62, .9 + .14 * Math.sin(t * Math.PI * 4), true]] }, t, 1); }
      else if (own) act(g, agent, { ...pose(t), arms: t < LOCK ? [[1, .62, .95, true], [-1, -.62, .95, true]] : t > 1.5 ? [[1, .56, .98, true], [-1, -.56, .98, true]] : [] }, t, 1);
      if (!army) look.front?.(g, t);
      g.restore(); return { bloom: .5, flash: t >= LOCK ? .36 * Math.exp(-(t - LOCK) * 8) : last > 0 ? .1 * Math.exp(-(t - last) * 12) : 0, flashColor: PAL.gold };
    },
    sfx(s, t0) {
      const SC = [57, 60, 64, 67, 69, 72, 76, 79, 81]; if (up) s.whoosh(t0 - 1.4, 1.6, .5, true); due.slice(0, -1).forEach((a, i) => { s.stamp(t0 + a, 1.05); s.impact(t0 + a, .5); s.pluck(t0 + a, SC[Math.min(8, i + 9 - n)], 1.2, .2, (i / n - .5) * .8); s.whoosh(t0 + a - .12, .14, .3, false); });
      if (!army) for (let a = .125; a < 5; a += a < LOCK ? .125 : .25) hoof(s, t0 + a, Math.round(a * 8) % 2, a < LOCK ? .5 + .5 * a : .7, a < LOCK ? a - 1 : 0);
      s.stamp(t0 + LOCK, 1.4); s.impact(t0 + LOCK, 1.2); s.crash(t0 + LOCK, .8, 2); for (const [k, m] of [69, 72, 76, 81, 84].entries()) s.bell(t0 + LOCK + k * .03, m, .5, 1.6, k / 4 - .5); s.sparkle(t0 + LOCK + .04, .7, 81);
    },
  };
}
