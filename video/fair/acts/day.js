// One day out of a month. The calendar is what a terminal prints when it is asked for one; the cursor runs through it and stops on that day. The lead jumps on it as on a pump: with every landing it gets
// bigger, and the others are shoved aside until they are flat against the edge of the screen. Those who worked that day come up behind it. Then a held breath, one more landing, and it fills everything and bursts.
import { LANG, WIDE, W, H, CX, lay, PAL, F, E, P, clamp, lerp, hash, mix, rgba, fmtInt, measure, numGrid, numDraw, glow, shake } from '/engine/index.js';
import { act, bump, flap, glance, sparks, squash, thud } from '../base.js';
import { boom, pump, strain, whistle } from '../sounds.js';
import { T, amount, counted, month } from '../words.js';

const UP = lay(2300, 1500), INK = '#1a1f45', CW = lay(134, 206), RH = lay(144, 128), PX = 96, GX = CX - 3 * CW, GY = lay(520, 356), BW = lay(122, 156), BH = 112;
// when it lands, and how big the day is after that. Three of the landings bring a number; after each of them it gets quicker
const HITS = [[.5, .05], [1, .3], [1.5, .34], [2, .375], [2.5, .41], [2.75, .445], [3, .6], [3.5, .635], [4, .665], [4.25, .695], [4.5, .72], [4.75, .745], [5, .86], [5.5, .88], [5.75, .9], [6, .915], [6.125, .93], [6.25, .945], [6.375, .96], [6.5, .975]];
const TELL = [1, 3, 5], LEAP = 6.5, DOWN = 6.9, END = 7, DROP = 300;      // LEAP: the last and highest jump. DOWN: it is there again, and from there to END the day takes the rest of the screen
const SIZE = lay([[0, 0, 0, 0, 0], [.3, 220, 690, 860, 1250], [.6, 104, 590, 976, 1370], [.86, 10, 490, 1070, 1730], [1, -50, 410, 1130, 2010]], [[0, 0, 0, 0, 0], [.3, 760, 480, 1640, 930], [.6, 400, 356, 1760, 1010], [.86, 110, 306, 1860, 1130], [1, -50, 236, 1980, 1190]]);
// how large a dot of the number may be, how large what it counts, how large the date. In portrait they stand one above the other, and room is how wide the number may get when the day has just grown for it
const SPOT = lay([{ u: 8, upx: 108, lab: 60, room: 520 }, { u: 12, upx: 156, lab: 72, room: 750 }, { u: 16, upx: 180, lab: 96, room: 760 }], [{ u: 7, upx: 96, lab: 60 }, { u: 10, upx: 144, lab: 84 }, { u: 13, upx: 168, lab: 108 }]);
const at = t => { let k = -1; while (k < HITS.length - 1 && t >= HITS[k + 1][0]) k++; return k; };
const level = t => { const k = at(t); return k < 0 ? 0 : lerp(k ? HITS[k - 1][1] : 0, HITS[k][1], E.outBack(clamp((t - HITS[k][0]) / (TELL.includes(HITS[k][0]) ? .3 : .12)))); };
/** what is left of it when it bursts: squares, half of them broken once more. They fly from where the lead came down */
const SRC = [CX - 40, lay(500, 330)], ACROSS = lay(9, 16), SHARDS = Array.from({ length: 144 }, (_, k) => [(k % ACROSS + .5) * 120, (Math.floor(k / ACROSS) + .5) * 120, k]).flatMap(([x, y, k]) => (hash(k, 1) < .55 ? [[-30, -30], [30, -30], [-30, 30], [30, 30]].map(([a, b], i) => [x + a, y + b, 60, k * 4 + i]) : [[x, y, 120, k * 4]])).map(([x, y, z, k]) => ({ x, y, z, a: Math.atan2(y - SRC[1], x - SRC[0]) + .7 * (hash(k, 2) - .5), d: 420 + 1150 * hash(k, 3), spin: 11 * (hash(k, 4) - .5), near: hash(k, 5) > .9 ? 1.8 : -.3 * hash(k, 6), c: hash(k, 7) < .7 ? PAL.paper : hash(k, 7) < .86 ? PAL.gold : PAL.orange }));

/** the one day that stands out, told by what was done on it: three numbers, the tokens last. A handful of subagents is nothing to show: they are left out, and nothing takes their place. The tool calls are for those who would have nothing beside the tokens; null when there are not even two. That it was the most is certain for some of them only, so nobody says so */
export const oneDay = day => {
  const plain = unit => n => ({ one: 1, str: fmtInt(n), unit: counted(n, unit) }), all = n => { const q = amount(n); return { ...q, unit: `${q.unit} ${T.tokens}`.trim() }; };
  const items = [['commits', plain(T.commits), 1], ['subagents', plain(T.subagents), 10], ['tool_calls', plain(T.calls), 10], ['tokens', all, 1e5]].filter(([k, , least]) => day?.[k] >= least).filter(([k], _, had) => k !== 'tool_calls' || had.length === 2).map(([k, write]) => { const { one, str, unit } = write(day[k]); return { str, unit, is: `day.${k}${one > 1 ? ' / ' + one : ''}` }; });
  return day?.date && items.length >= 2 ? { date: day.date, items } : null;
};

export function day(ctx) {
  const { D, agent, agents, lead, by } = ctx, Q = D.day; if (!Q?.items?.length) return null;
  const [yy, mm, dd] = Q.date.split('-').map(Number), n = new Date(Date.UTC(yy, mm, 0)).getUTCDate(), first = (new Date(Date.UTC(yy, mm - 1, 1)).getUTCDay() + 6) % 7, rows = Math.ceil((first + n) / 7), c0 = (first + dd - 1) % 7, r0 = Math.floor((first + dd - 1) / 7), hx = GX + c0 * CW, hy = GY + r0 * RH, HOME = [0, hx - BW / 2, hy - BH / 2, hx + BW / 2, hy + BH / 2], sizes = [HOME, ...SIZE.slice(1)];
  const rect = t => {
    const L = level(t), j = Math.max(1, sizes.findIndex(s => s[0] >= L)), a = sizes[j - 1], b = sizes[j], v = (L - a[0]) / (b[0] - a[0]), k = at(t), s = k < 0 ? 0 : thud(t, HITS[k][0], 13, 25) * lerp(12, 34, L), f = clamp((t - DOWN) / (END - DOWN)) ** 1.6, hit = t >= DOWN ? 60 * (1 - f) : 0, jig = 6 * P(t, LEAP + .08, DOWN - .05) * Math.cos(t * Math.PI * 30) * (t < DOWN);
    const q = [1, 2, 3, 4].map(i => lerp(a[i], b[i], v)); return { l: lerp(q[0] - s * .6 + jig, -360, f), t: lerp(q[1] + s + hit, -360, f), r: lerp(q[2] + s * .6 + jig, W + 360, f), b: lerp(q[3] + s, H + 360, f), L, f };
  };
  const seen = t => (t >= -.03 ? dd : Math.max(1, Math.round(dd * clamp((t + 1) / .97) ** 1.35))), sum = agents.reduce((a, q) => a + (q.share || 0), 0) || 1, who = k => { let v = ((k * .618034 + .35) % 1) * sum; for (const a of agents) if ((v -= a.share || 0) <= 0) return a.color; return lead.color; };
  const free = Array.from({ length: rows * 7 }, (_, k) => k).filter(k => k < first || k >= first + n);
  const leadX = L => lerp(hx, CX - 40, clamp(L * 1.1)), pose = t => {
    const k = at(t), R = rect(Math.min(t, DOWN)), p = { x: leadX(R.L), y: R.t, w: 176, color: lead.color, state: 'happy', look: [0, .8], glow: .5, rot: 0 };
    if (k < 0) { const u = clamp(t / HITS[0][0]); return { ...p, y: p.y - DROP * (1 - u * u), state: 'wow', look: [0, 1] }; }      // it has flown past, and comes down on the cursor
    if (t >= DOWN) return squash(p, .3 * thud(t, DOWN, 13, 24));
    const a = HITS[k][0], gap = (HITS[k + 1]?.[0] ?? DOWN) - a, u = clamp((t - a) / gap), j = P(u, gap > .3 ? .14 : .06, 1), big = t >= LEAP; p.y -= (big ? 760 : Math.min(R.L > .8 ? lay(150, 84) : 170, 30 + 230 * gap)) * 4 * j * (1 - j); p.rot = big ? 0 : (k % 2 ? 1 : -1) * .09 * bump(j); if (R.L > .5) p.state = j > .1 && j < .9 ? 'wow' : 'happy'; return squash(p, .26 * thud(t, a, 13, 24) - (big ? .16 : .1) * bump(j));
  };
  /** where the cell in column c and row r has got to: out of the way of the day, and flat against the edge when there is no more room. The rows above are sent off by those who come up behind the day */
  const spot = (c, r, R, t, key) => {
    const dx = c - c0, dy = r - r0, m = Math.max(Math.abs(dx), Math.abs(dy)) || 1, cx = (R.l + R.r) / 2, cy = (R.t + R.b) / 2, hw = (R.r - R.l) / 2, hh = (R.b - R.t) / 2, x0 = GX + c * CW, y0 = GY + r * RH; let x, y, sx = 1, sy = 1, off = 0;
    const aside = clamp(dx < 0 ? (R.l - 14) / (c0 * CW) : (W - 14 - R.r) / ((6 - c0) * CW));
    if (Math.abs(dx) > Math.abs(dy)) { const room = aside; x = cx + Math.sign(dx) * (hw + ((CW - BW) / 2 + (m - .5) * CW) * room); y = cy + dy / m * (hh + (RH - BH) / 2 + (m - .5) * RH); sx = clamp(CW * room / lay(98, 150)); }
    else { const room = clamp((dy < 0 ? R.t - 20 : H - 20 - R.b) / ((dy < 0 ? r0 : rows - 1 - r0) * RH)), lx = leadX(R.L); x = cx + dx / m * (hw + ((CW - BW) / 2 + (m - .5) * CW) * aside); y = cy + Math.sign(dy) * (hh + ((RH - BH) / 2 + (m - .5) * RH) * room); sy = clamp(RH * room / 104); if (dy < 0) { const o = 130 * clamp(R.L / .2), q = x < lx ? -1 : 1; x = lx + q * (o + Math.abs(x - lx) * (1 - o / (q < 0 ? lx : W - lx))); } off = P(t, TELL[1] + .05 * hash(key, 8), TELL[1] + .42, E.out2); y -= lay(1100, 760) * off; x += (x - lx) * .5 * off; }
    const far = Math.hypot(x - x0, y - y0); return { x, y, sx, sy, far, rot: (hash(key, 1) - .5) * (1.1 * clamp(far / 420) * sx + 5 * off) };
  };
  /** the day itself: a cursor, blown up. Its edges are steps, like everything here, and it is drawn once in its shadow and once in its light */
  const block = (g, R, t) => {
    const w = R.r - R.l, h = R.b - R.t, x = (R.l + R.r) / 2, y = (R.t + R.b) / 2, z = 12, puff = clamp(R.L * 3) * lerp(26, 60, R.L), shape = (ox, oy, c) => { g.fillStyle = c; for (let j = -h / 2; j < h / 2; j += z) { const v = (j + z / 2) / (h / 2), q = Math.round((w / 2 + puff * (1 - v * v) - puff * .5) / z) * z; g.fillRect(x - q + ox, y + j + oy, q * 2, Math.min(z, h / 2 - j) + .5); } for (let i = -w / 2 + puff * .5; i < w / 2 - puff * .5; i += z) { const v = (i + z / 2) / (w / 2), q = Math.round((h / 2 + puff * .5 * (1 - v * v)) / z) * z; g.fillRect(x + i + ox, y - q + oy, z + .5, q * 2); } };
    glow(g, x, y, w * .7 + 200, PAL.paper, .3); const s = lerp(8, 22, clamp(R.L)); shape(s, s, PAL.orange); shape(0, 0, PAL.paper);
  };
  /** PORTRAIT: what is written on the day, one above the other in the middle of it: the date, the number, what it counts. What the frame covers up at the bottom is not counted as room */
  const tall = (g, t, R, x, S0, size, fade) => {
    if (!S0 || fade <= 0) return; const top = Math.max(0, R.t); glance(g, Q.date, x, top + S0.lab * 1.35 * size, S0.lab, { align: 'center', fill: '#5a6296', alpha: fade, zoom: size });
    items.forEach((q, had) => {
      const i = had + WAIT, from = TELL[i], shut = flap(t, TELL[i + 1]); if (t < from || shut <= 0) return; const S = SPOT[i], G = numGrid(q.str, 30), u = Math.max(1, Math.min(S.u, Math.ceil(S.room / G.cols))), w = G.cols * u, wide = l => Math.max(...l.map(s => measure(g, s, F.pixel(S.upx)))), one = [q.unit], unit = wide(one) * .7 > S.room ? q.unit.split(' ') : one, upx = 12 * Math.floor(Math.min(S.upx, S.upx * S.room / wide(unit)) / 12), all = Math.max(w, wide(unit) * upx / S.upx), high = 30 * u + upx * (.2 + 1.05 * unit.length);
      const z = Math.min(Math.min(size, 820 / S.room) * Math.min(1, S.room / all) * (1 + .16 * Math.exp(-(t - from) * 12)), (R.r - R.l - 60) / all), cy = (top + S.lab * 1.6 * size + Math.min(R.b, 1500) - 30) / 2;
      g.save(); g.globalAlpha *= fade; g.translate(x, cy); g.scale(z, z * shut); numDraw(g, { ...G, str: q.str + ' ' + q.unit }, Math.round(-w / 2), Math.round(-high / 2), u, { c: INK, sh: 'solid', sc: PAL.orange, depth: 2 }); unit.forEach((s, k) => glance(g, s, 0, high / 2 - upx * 1.05 * (unit.length - 1 - k), upx, { align: 'center', fill: INK })); g.restore();
    });
  };
  const items = Q.items.slice(0, 3), WAIT = 3 - items.length, CROWD = lay(7, 17), mid = lay(2, Math.round((CX - 40 - 110) / 1750 * CROWD - .5));
  return {
    id: 'day', peak: 2.35, poster: 5.1, enters: ['up', 'down'], leaves: ['clear'], native: 'clear', y: by.in === 'up' ? -UP : 0, in: { crew: { lead: pose(0) }, item: null }, out: d => ({ crew: { lead: { ...pose(d), state: 'wow' } }, item: null }), claims: items.map(q => ({ say: q.str, is: q.is })), own: t => ({ lead: pose(t), item: null }),
    draw(g, t, d, own) {
      const R = rect(Math.min(t, END)), k = at(t), a = k < 0 ? 0 : HITS[k][0], tell = TELL.filter(q => t >= q).length - 1, now = seen(t), L = R.L, kick = TELL.reduce((v, q, i) => { const s = shake(t, q, [9, 14, 20][i]); return [v[0] + s[0], v[1] + s[1]]; }, [0, k < 0 || TELL.includes(a) ? 0 : 6 * Math.exp(-(t - a) * 13) * Math.sin((t - a) * 70)]); g.save(); g.translate(kick[0], kick[1]);
      // what the terminal prints: the month, the days of the week, the days. The two lines on top are simply pushed out; a day in one of the first three rows does not push them far enough, and they go before the edge of the frame would cut them in half
      const lift = Math.min(0, R.t - HOME[2]) * 1.15 - lay(700 * P(t, TELL[1], TELL[1] + .4, E.out2), 0), whole = (y, px) => (r0 < 3 ? clamp((y - px * .75 - 4) / 18) : 1); if (lift > lay(-440, -330)) { const y1 = lay(GY - 218, GY - 1.86 * RH + 32) + lift, y2 = lay(GY - 108, GY - .92 * RH + 18) + lift; glance(g, month(yy, mm), CX, y1, 84, { align: 'center', alpha: whole(y1, 84) }); T.week.forEach((s, c) => glance(g, s, GX + c * CW, y2, 48, { align: 'center', fill: '#7f8ef0', alpha: whole(y2, 48) })); }
      const seat = (c, r, key, fn) => { const q = spot(c, r, R, t, key); if (q.x < -120 || q.x > W + 120 || q.y < -140 || q.y > H + 140 || q.sx < .05 || q.sy < .05) return; g.save(); g.translate(q.x, q.y); g.rotate(q.rot); g.scale(q.sx, q.sy); fn(q); g.restore(); };
      for (let q = 1; q <= n; q++) if (q !== dd || now < dd) { const c = first + q - 1; seat(c % 7, Math.floor(c / 7), q, () => glance(g, String(q), 0, PX * .38, PX, { align: 'center', fill: q <= now ? '#c9d0f7' : '#4a58a8' })); }
      free.forEach((c, i) => seat(c % 7, Math.floor(c / 7), 50 + i, q => { const up = q.far > 24; act(g, agent, { x: 0, y: 52 - (t > -1 ? 22 * bump(((t * 2 + i * .13) % 1 + 1) % 1 / .7) : 0), w: lay(106, 118), color: who(i), state: up ? 'wow' : 'happy', look: [clamp((hx - q.x) / 500, -1, 1), .6], glow: .2, arms: up ? [[1, .6, .95, true], [-1, -.6, .95, true]] : [] }, t, i * 3 + 2); }));
      if (now < dd) { const c = first + now - 1, x = GX + c % 7 * CW, y = GY + Math.floor(c / 7) * RH; g.fillStyle = PAL.paper; g.fillRect(x - BW / 2, y - BH / 2, BW, BH); glance(g, String(now), x, y + PX * .38, PX, { align: 'center', fill: INK }); }
      else {
        // those who worked that day: they look over its edge, and are thrown up by every landing
        if (t >= TELL[1] && R.f < 1) for (let i = 0; i < CROWD; i++) {
          const o = Math.abs(i - mid), up = P(t, TELL[1] + .02 * o, TELL[1] + .26 + .02 * o, E.outBack), l0 = R.l + 46, wide = R.r - R.l - 92, w = lay(Math.min(122, wide / CROWD * .98), wide / CROWD * 1.16), side = i <= mid ? -1 : 1, lx = leadX(L), x = WIDE ? side * Math.max(118 + w * .1, side * (l0 + (i + .5) / CROWD * wide - lx)) + lx : i <= mid ? lerp(l0 + w * .4, lx - 96 - w * .4, i / mid) : lerp(lx + 96 + w * .4, R.r - 46 - w * .4, (i - mid - 1) / (CROWD - mid - 2)), gap = (HITS[k + 1]?.[0] ?? DOWN) - a, hop = t < LEAP ? (18 + 44 * hash(i, 5)) * Math.min(1, gap * 2.4) * bump((t - a - .006 * o) / Math.min(.42, gap * .94)) : 10 * hash(i, 6) * P(t, LEAP, LEAP + .1), high = t >= LEAP;
          act(g, agent, { x: x + (high ? 2.5 * Math.cos(t * Math.PI * 30 + i) : 0), y: R.t + w * (.78 - .67 * up) - hop, w, color: who(i + 9), state: high || hop > 26 ? 'wow' : 'happy', look: [clamp((lx - x) / 420, -1, 1), high ? -1 : -.6], glow: .12, arms: high ? [[1, .56, .98, true], [-1, -.56, .98, true]] : [] }, t, i * 5 + 3);
        }
        block(g, R, t); const x = (R.l + R.r) / 2, y = (R.t + R.b) / 2; if (tell < WAIT) { const px = tell < 0 ? PX : clamp(12 * Math.round((R.b - R.t) / 20), PX, 336); glance(g, String(dd), x, y + px * .38, px, { align: 'center', fill: INK }); }
        const S0 = tell >= WAIT && SPOT[tell], size = tell < 0 ? 1 : (R.r - R.l) / (sizes[tell + 1][3] - sizes[tell + 1][1]), fade = 1 - clamp(R.f * 1.5);
        if (!WIDE) tall(g, t, R, x, S0, size, fade);
        else if (S0 && fade > 0) { g.save(); g.translate(Math.max(R.l, 0) * (1 - R.f) + S0.lab * .8 * size, Math.max(0, R.t) + S0.lab * 1.4 * size); g.scale(size, size); glance(g, Q.date, 0, 0, S0.lab, { fill: '#5a6296', alpha: fade }); g.restore(); }
        // the day grows until it is wider than the frame. A line of Chinese is short enough to grow with it, once it bursts; a line of English stops where the frame would cut it
        if (WIDE) items.forEach((q, had) => {
          const i = had + WAIT;
          const from = TELL[i], shut = flap(t, TELL[i + 1]); if (t < from || shut <= 0 || fade <= 0) return; const S = SPOT[i], G = numGrid(q.str, 30), w = G.cols * S.u, uw = measure(g, q.unit, F.pixel(S.upx)), gap = S.u * 5, all = w + gap + uw, fit = Math.min(1, (sizes[i + 1][3] - sizes[i + 1][1] - 130) / all), z = Math.min(Math.min(fit * size, t < DOWN ? 1712 / all : 9) * (1 + .16 * Math.exp(-(t - from) * 12)), (R.r - R.l - 80) / all, (LANG === 'en' ? 1690 : Infinity) / all), cy = lerp((Math.max(0, R.t) + Math.min(H, R.b)) / 2, 700, R.f) + S.lab * .5;
          g.save(); g.globalAlpha *= fade; g.translate(lerp(x, W / 2, R.f), cy); g.scale(z, z * shut); numDraw(g, { ...G, str: q.str + ' ' + q.unit }, Math.round(-all / 2), -15 * S.u, S.u, { c: INK, sh: 'solid', sc: PAL.orange, depth: 2 }); glance(g, q.unit, -all / 2 + w + gap, 15 * S.u, S.upx, { fill: INK }); g.restore();
        });
        if (k >= 0 && t < DOWN) sparks(g, pose(a).x, rect(a + .1).t, t - a, .4, TELL.includes(a) ? 26 : 12, TELL.includes(a) ? lay(430, 520) : 200, TELL.includes(a) ? 260 : 110, PAL.gold, TELL.includes(a) ? 18 : 12, 0, Math.PI);
      }
      if (own) act(g, agent, { ...pose(t), arms: [[1, .6, .9, true], [-1, -.6, .9, true]] }, t, 1);
      g.restore(); return { bloom: lerp(.5, .16, clamp(L / .5)), flash: tell >= 0 ? .13 * Math.exp(-(t - TELL[tell]) * 9) : 0, flashColor: '#fff1c4' };
    },
    /** it bursts */
    cover(g, u) {
      const far = 1 - Math.exp(-4.4 * u), gone = 1 - P(u, .5, .96, E.in2); glow(g, SRC[0], SRC[1] + 120, 1500, '#fff1c4', .9 * Math.exp(-u * 7));
      for (const s of SHARDS) { const x = s.x + Math.cos(s.a) * s.d * far, y = s.y + Math.sin(s.a) * s.d * lay(1.1, .8) * far - 190 * far + lay(2100, 1450) * u * u, z = s.z * (1 + s.near * far) * gone; if (z <= 1 || y - z > H || x + z < 0 || x - z > W || y + z < 0) continue; g.save(); g.translate(x, y); g.rotate(s.spin * u); if (u > 0) { g.fillStyle = s.c === PAL.paper ? PAL.orange : '#a8431c'; g.fillRect(-z / 2 + z * .1, -z / 2 + z * .1, z, z); } g.fillStyle = u > 0 ? s.c : PAL.paper; g.fillRect(-z / 2 - .5, -z / 2 - .5, z + 1, z + 1); g.restore(); }
    },
    sfx(s, t0) {
      // the cursor runs, a tick to every other day, and stops with a clack; then one stroke of the pump after the other. Every number starts lower than the last stroke, and higher than the number before it
      const RUN = [57, 60, 62, 64, 67, 69, 72, 74, 76, 79, 81, 84, 86, 88, 91]; for (let q = 2; q < dd; q += 2) { const v = q / dd, t = -1 + .97 * ((q - .5) / dd) ** (1 / 1.35); s.key(t0 + t, .5 + .5 * v, .3 - .6 * v, q); s.pluck(t0 + t, RUN[Math.min(14, Math.floor(v * 15))], .2 + .3 * v, .08, .3 - .6 * v, 0); } s.key(t0, 1.6, 0, 3); s.stamp(t0, .35); s.pluck(t0, 69, .8, .2, 0);
      const UP = [57, 65, 69, 72, 74, 77, 67, 72, 76, 79, 81, 84, 74, 79, 83, 86, 88, 91, 93, 95]; HITS.forEach(([a, z], i) => { const big = TELL.includes(a), v = big ? 1.25 : a < 6 ? .95 : .8; pump(s, t0 + a, UP[i], v, z, big ? 0 : i % 2 ? .25 : -.25); s.pluck(t0 + a, UP[i] + 12, big ? .9 : .5, .16, i % 2 ? -.3 : .3, .2); if (big) { const w = TELL.indexOf(a); s.stamp(t0 + a, .9 + .15 * w); s.impact(t0 + a, .6 + .2 * w); s.crash(t0 + a, .35 + .15 * w, 1.2); s.bell(t0 + a, UP[i] + 12, .6, 1, 0); s.sparkle(t0 + a + .03, .35, 81); } });
      strain(s, t0 + LEAP + .02, t0 + DOWN - .16, .9); whistle(s, t0 + LEAP + .2, t0 + DOWN, 1);
      const B = t0 + END; boom(s, B, 1.1); s.crash(B, 1.3, 2.6); s.snare(B, .8); s.clap(B, .9); s.whoosh(B, 1, .8, true); for (let q = 0; q < 28; q++) { const v = q / 28; s.pop(B + .04 + .86 * v ** 1.2, [88, 86, 84, 81, 79, 76, 74, 72, 69, 67, 64][Math.floor(v * 11)] + (q % 3 ? 0 : 12), .7 - .5 * v, 1.6 * (hash(q, 72) - .5)); }
    },
  };
}
