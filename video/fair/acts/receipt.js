// What went in comes out as a receipt: the machine prints which model took how much of it, a line to every knock, quicker and quicker. The number they add up to
// is still standing next to it, and the lead goes up on the edge of the paper.
import { LANG, lay, PAL, F, E, P, lerp, rgba, glow, fmtInt, measure } from '/engine/index.js';
import { FL, bump, glance, squash, thud } from '../base.js';
import { SLOT, nearer } from './popcorn.js';
import { T, parts } from '../words.js';

const INK = '#1a1f45', PAPER = '#f8efd6', BEST = 10;
// everything on the paper is measured on the last frame; Z is how near the camera is by then, EDGE how high the upper edge ends
// In portrait the number goes up a little and stays above the paper, and the sign of the machine is still to be seen below it. SEAT: how far from the middle of the edge the lead sits, clear of the unit
const Z = lay(1.05, 1.17), ASIDE = lay(0, 16), WIDE = 640, SIDE = 38, HEAD = lay(28, 34), FOOT = lay(22, 24), EDGE = lay(724, 160), LEAD = lay(150, 168), SEAT = lay(210, 0), SINK = lay(-80, 135), FEED = .07;
// when the lines come, in seconds before the last knock. With fewer of them some of these are left out
const WHEN = [-1.5, -1.25, -1, -.875, -.75, -.625, -.5, -.375, -.25, -.1875, -.125], FIRST = -1.75, LEAP = [-1.86, -1.42];
let side = null;

/** the amounts as they are rounded, except that they add up to sum: what is missing, or too much, is made up by those that were rounded the hardest, a last digit each */
const settle = (exact, sum) => {
  const n = exact.map(Math.round), gap = sum - n.reduce((a, b) => a + b, 0), way = Math.sign(gap);
  [...n.keys()].sort((a, b) => way * (exact[b] - Math.round(exact[b]) - exact[a] + Math.round(exact[a]))).slice(0, Math.abs(gap)).forEach(i => { n[i] += way; }); return n;
};
/** what is printed, [name, amount] for every line: the ten that took the most, and everything else in one line, the days whose model nobody wrote down included. All of it adds up, as it stands there, to the number beside the paper */
export const printed = {
  // every line is rounded, and the last one is what is missing to the sum. Where nothing is left for a last line, the others are settled among themselves
  zh(total, all) {
    const { one: ONE, unit: UNIT } = parts(total), top = all.slice(0, BEST), left = total - top.reduce((a, m) => a + m.tokens, 0), fine = ONE === 1e8 && total < 1e10 && left >= 5e6 && top.reduce((a, m) => a + Math.round(m.tokens / 1e7), 0) <= Math.round(total / ONE) * 10;       // where a whole 亿 is too coarse for one line, tenths of it, if there is a last line to make up the sum
    const mid = ONE === 1e4 && total >= 1e8, STEP = fine ? 1e7 : mid ? 1e6 : ONE, show = n => (fine ? (n / 10).toFixed(1) : fmtInt(mid ? n * 100 : n)), SUM = fine ? Math.round(total / ONE) * 10 : Math.round(total / STEP);       // from 1 to 10 亿 the sum is written to the million, and so are the lines
    const exact = top.map(m => m.tokens / STEP), plain = exact.map(Math.round), more = SUM - plain.reduce((a, n) => a + n, 0), n = more < 0 || left < STEP / 2 ? settle(exact, SUM) : [...plain, more];
    return [...top.map(m => m.name), T.rest].map((name, i) => [name, n[i]]).filter(q => q[1] > 0).map(([name, v]) => [name, show(v) + (UNIT ? ' ' + UNIT : '')]);
  },
  // to the digit the sum is written with. Every line is rounded, the rest as well, and settled
  en(total, all) {
    const { one, sum, unit, digits } = parts(total), step = one / 10 ** digits, best = all.slice(0, BEST), n = settle([...best.map(m => m.tokens), Math.max(0, total - best.reduce((a, m) => a + m.tokens, 0))].map(n => n / step), Math.round(sum * 10 ** digits));
    return [...best.map(m => m.name), T.rest].map((name, i) => [name, n[i]]).filter(q => q[1] > 0).map(([name, v]) => [name, (v / 10 ** digits).toLocaleString('en-US', { minimumFractionDigits: digits }) + unit]);
  },
}[LANG];

export function bill(ctx) {
  const { D, have } = ctx, total = have('tokens') ? D.tokens?.total : 0, all = (D.tokens?.models || []).filter(m => m.name !== 'Other model' && m.tokens > 0).sort((a, b) => b.tokens - a.tokens); if (!(total > 0) || !all.length) return null;
  const LIST = printed(total, all), N = LIST.length, INNER = WIDE - 2 * SIDE;
  // every line is as large as the others: the one that took the most is the first, and that says it
  side ||= document.createElement('canvas').getContext('2d'); const PX = LANG === 'zh' || LIST.every(q => measure(side, q.join(''), F.pixel(48)) + 48 * .6 <= INNER) ? 48 : 36, H = lay(49, 52);
  const rows = []; let H0 = HEAD; LIST.forEach(([name, amount], k) => { H0 += H; rows.push({ name, amount, px: PX, at: WHEN[N > 1 ? Math.round(k * (WHEN.length - 1) / (N - 1)) : 0], y: H0 - 10, h: H }); });
  const feeds = [[FIRST, HEAD], ...rows.map(r => [r.at, r.h]), [0, FOOT]], out = t => feeds.reduce((a, [at, h]) => a + h * P(t, at, at + FEED, E.out3), 0), hit = t => feeds.reduce((v, [at]) => (t >= at ? Math.max(v, Math.exp(-(t - at) * 24)) : v), 0);
  // the camera goes up as fast as the paper does, so that what is printed stands still on the frame from the moment it is there
  const edge = t => FL - (FL - SLOT.y + out(t) / Z) * nearer(t + 2, Z), soft = t => { let v = 0; for (let k = 0; k < 9; k++) v += edge(t + k * .03); return v / 9; }, goal = t => lerp(edge(-2), EDGE, P(t, -2, -.1, E.io3)), RISE = EDGE - edge(9);
  // paper is a spring: when the last knock has gone through it, it swings, and comes to rest. s: 0 at the slot, 1 at the edge
  const swing = (t, s) => (t > 0 ? 17 * Math.exp(-t * 3.4) * Math.sin(t * 15) : 0) * s ** 1.6;
  return {
    id: 'receipt', peak: -1, enters: ['grow'], leaves: ['down', 'up'], over: lay(700, 1500), y: -RISE, climb: t => (goal(t) - soft(t)) / RISE, in: { crew: {}, item: null }, claims: [],
    guest(t, d, o) {
      const l = out(t);
      return {
        eye: o.eye, zoom: Z, aside: ASIDE, sink: SINK, nod: t > 0 ? 1 + .07 * Math.exp(-t * 12) : 1, knock: -.022 * hit(t) * (t < .3), rattle: P(t, -1.95, -1.8) * (1 - P(t, 0, .12)), rides: t > LEAP[0],
        ride(p, y0) {
          const v = P(t, ...LEAP), beat = t > 0 ? Math.max(0, Math.sin(Math.PI * ((t * 2) % 1))) ** 1.2 : 0; if (v <= 0) return squash(p, .22 * bump(P(t, LEAP[0] - .14, LEAP[0])));
          const q = { ...p, x: lerp(p.x, SLOT.x + (SEAT + swing(t, 1)) / Z, v), y: lerp(p.y, y0 - (l - 5) / Z, E.in2(v) * .5 + v * .5) - 250 * bump(v) - 24 * beat / Z, w: lerp(p.w, LEAD / Z, v), rot: v < 1 ? .5 * bump(v) : .05 * Math.sin(t * Math.PI * 2) * (t > 0), state: v < 1 ? 'wow' : 'happy', look: v < 1 ? [.8, .2] : t < .2 ? [0, 1] : [-.7, .3] };
          q.arms = v < 1 ? [[1, .66, .98, true], [-1, -.66, .98, true]] : t < .1 ? [[1, .74, .52, true], [-1, -.74, .52, true]] : []; return squash(q, .2 * thud(t, LEAP[1]) + .07 * hit(t) * (v >= 1));
        },
        draw(g, y0) {
          if (l < 1) return; const X = -WIDE / 2, T = -l; g.save(); g.beginPath(); g.rect(SLOT.x - 900, y0 - 3000, 1800, 3000); g.clip(); g.translate(SLOT.x, y0); g.scale(1 / Z, 1 / Z); glow(g, 0, T + 330, 620, PAL.paper, .1);
          const sheet = () => {
            g.fillStyle = PAPER; g.fillRect(X, T + 14, WIDE, l); for (let i = 0; i * 32 < WIDE; i++) { g.beginPath(); g.moveTo(X + i * 32, T + 15); g.lineTo(X + i * 32 + 16, T); g.lineTo(X + i * 32 + 32, T + 15); g.fill(); }
            for (const r of rows) { const y = T + r.y; if (y - r.px > 0) break; const a = X + SIDE + glance(g, r.name, X + SIDE, y, r.px, { fill: INK }) + 18, b = -X - SIDE - glance(g, r.amount, -X - SIDE, y, r.px, { align: 'right', fill: INK }) - 26; g.fillStyle = rgba(INK, .4); if (b - a > 60) for (let q = b; q > a; q -= 22) g.fillRect(q, y - 6, 6, 6); }
          };
          if (t > 0 && Math.abs(swing(t, 1)) + Math.abs(swing(t + .1, 1)) > .5) for (let y = Math.floor(T); y < 0; y += 6) { const dx = Math.round(swing(t, (y + 3) / T)); g.save(); g.beginPath(); g.rect(X + dx - 1, y, WIDE + 2, 6.4); g.clip(); g.translate(dx, 0); sheet(); g.restore(); } else sheet();
          g.fillStyle = rgba(INK, .22 * (1 - P(t, .1, .5))); g.fillRect(X, -26, WIDE, 26); g.restore();
        },
      };
    },
    after(g, t) { return { bloom: lerp(.45, .22, P(t, -1.7, 0)), flash: t > 0 ? .14 * Math.exp(-t * 9) : 0, flashColor: PAL.gold }; },
    sfx(s, t0) {
      // one note higher with every line. For two seconds the machine is what one listens to: the band has left it the room
      const UP = [72, 74, 76, 79, 81, 84, 86, 88, 91, 93, 96]; feeds.forEach(([at], i) => { s.printer(t0 + at, i < 4 ? .14 : .08, 6.5); s.tick(t0 + at, 4.5, i % 2 === 0); s.stamp(t0 + at, i < 4 ? .42 : .3); }); rows.forEach((r, i) => { const m = UP[Math.min(UP.length - 1, i)]; s.pluck(t0 + r.at, m, 1.5, .2, i % 2 ? .3 : -.3); s.bell(t0 + r.at, m, .5, .5, i % 2 ? -.3 : .3); });
      s.whoosh(t0 + LEAP[0], .45, .5, true); s.stamp(t0, .9); s.impact(t0, .55); s.bell(t0, 88, .5, 1.1, .3); s.bell(t0 + .03, 91, .4, 1.1, -.3); s.sparkle(t0 + .05, .4, 84);
    },
  };
}
