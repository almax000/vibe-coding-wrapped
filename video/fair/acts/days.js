// A cursor in the dark. It types what this is about, return, and the days run up under its hand until they stand there. Then it is off.
import { WIDE, W, CX, lay, PAL, E, P, F, clamp, lerp, measure, numGrid, fmtInt } from '/engine/index.js';
import { FL, S16, bump, glance, item, land, say, squash, thud } from '../base.js';
import { T } from '../words.js';

const ENTER = .625, NUM = 2, BIG = 168, LESS = 96, RUN = [.875, 1.125, 1.3125, 1.4375, 1.5625, 1.6875, 1.75, 1.8125, 1.875, 1.9375];

/** how long a name takes to read, in words: three Chinese characters are read like two */
const asWords = s => (s.match(/[\u3400-\u9fff]/g) || []).length / 1.5 + s.replace(/[\u3400-\u9fff]/g, ' ').split(/\s+/).filter(Boolean).length;
export function days(ctx) {
  const { D, by } = ctx, n = D.origin?.days || D.span?.days; if (!(n > 1)) return null;
  let mg = null; const pen = () => (mg ||= document.createElement('canvas').getContext('2d'));
  // whoever has worked with one tool only is told which one: nothing else in the film says its name. Unless that is a name of more than two words or three Chinese characters, or a very long one: it could not be read before the days are there. A longer line is typed quicker, because it has to be there before return is pressed, and smaller, when there is no room for it
  const only = D.tools?.length === 1 ? D.tools[0].name : '', LINE = only && [...only].length <= 16 && asWords(only) <= 2 ? T.one.join(only) : T.days, KEY = Math.min(S16 / ([...LINE].length > 9 ? 3 : 2), ([...LINE].length > 16 ? .4 : ENTER - .02) / [...LINE].length), PX = Math.min(BIG, 12 * Math.floor(BIG * lay(840, 1560) / measure(pen(), LINE, F.pixel(BIG)) / 12));
  const SMALL = lay(Math.min(LESS, 12 * Math.floor(LESS * 900 / measure(pen(), LINE, F.pixel(LESS)) / 12)), LESS);
  // in landscape number, unit and cursor are one row; it lands a fifth larger than it is, and that has to fit too: from a thousand days on it is drawn smaller
  const str = fmtInt(n), cols = numGrid(str, 30).cols, uw = measure(pen(), T.day, F.pixel(BIG)), left = u => Math.round((W - (cols * u + lay(0, 26 + uw) + 36 + 92)) / 2), fits = u => left(u) - .1 * (cols * u + 26 + uw) >= 104;
  const u = lay(Math.min(10, Math.floor(790 / cols)), [11, 10, 9, 8, 7].find(fits) ?? 6), H = 30 * u, TOP = lay(560, 372 + 15 * (11 - u)), wide = cols * u, x0 = left(u), UNDER = TOP + H + 190;       // UNDER: in portrait the unit has a line of its own
  const line = (g, t) => { const e = P(t, ENTER, ENTER + .2, E.out3), full = measure(g, LINE, F.pixel(PX)), s = lerp(1, SMALL / PX, e); return { x: lerp(CX - full / 2, lay(CX - full * SMALL / PX / 2, Math.min(x0 + 6, 1800 - full * SMALL / PX)), e), y: lerp(lay(800, 600), TOP - 60, e), s }; };
  // up to twelve days are counted on the beat, and only the last few steps of it; more than that run up, and nothing is there before the first of them: a 1 that stands there for most of a second would be read as the number
  const STEP = n > 5 ? .125 : .25, val = t => { if (n <= 12) return Math.max(0, n - Math.ceil((NUM - t) / STEP - 1e-6)); const k = RUN.filter(a => t >= a).length; return Math.round(n * (k / RUN.length) ** 2.4 * .97); };
  const END = { kind: 'caret', x: lay(850, 1530), y: FL, w: 64, h: 108 };
  /** where the cursor is: behind whatever was typed last; at the end it hops down to the floor and crouches */
  const at = (g, t) => {
    if (t < ENTER) { const L = line(g, t), k = clamp(Math.floor(t / KEY + 1e-6) + 1, 0, [...LINE].length); return { kind: 'caret', x: L.x + measure(g, [...LINE].slice(0, k).join(''), F.pixel(PX)) + 60, y: L.y + 14, w: 84, h: 156, on: true }; }
    const right = t < NUM ? x0 + (val(t) ? numGrid(fmtInt(val(t)), 30).cols * u + 36 : 0) + 46 : lay(CX + uw / 2 + 36 + 42, x0 + wide + 26 + uw + 36 + 46), low = t < NUM ? TOP + H : lay(UNDER + 14, TOP + H), tall = t < NUM ? H * .96 : lay(156, H * .96), a = P(t, ENTER, ENTER + .125, E.out3), L = line(g, ENTER), from = { x: L.x + measure(g, LINE, F.pixel(PX)) + 60, y: L.y + 14, w: 84, h: 156 };
    const p = { kind: 'caret', x: lerp(from.x, right, a) + (t >= NUM ? 70 * Math.exp(-(t - NUM) * 13) : 0), y: lerp(from.y, low, a), w: lerp(from.w, 92, a), h: lerp(from.h, tall, a), on: true }, v = P(t, 2.5, 2.875);
    if ((n <= 12 || !val(t)) && t < NUM) { const last = RUN.findLast(a => t >= a); if (last) squash(p, .15 * Math.exp(-(t - last) * 16)); }        // it nods to the notes while there is nothing to count yet
    if (v > 0) { p.x = lerp(right, END.x, v); p.y = lerp(low, END.y, E.in2(v)) - 90 * bump(v); p.w = lerp(92, END.w, v); p.h = lerp(tall, END.h, v); squash(p, .3 * thud(t, 2.875, 18, 20)); }
    return p;
  };
  return {
    id: 'days', peak: 1.25, enters: [], leaves: ['along', 'up'], native: 'along', y: 0, in: { crew: {}, item: null }, out: () => ({ crew: {}, item: END }), claims: [{ say: str, is: D.origin?.days ? 'origin.days' : 'span.days' }],
    own: t => ({ lead: null, item: t > ENTER ? at(pen(), t) : null }),
    draw(g, t, d, own) {
      const L = line(g, t), k = clamp(Math.floor(t / KEY + 1e-6) + 1, 0, [...LINE].length);
      if (k > 0) { g.save(); g.translate(L.x, L.y); g.scale(L.s, L.s); say(g, [...LINE].slice(0, k).join(''), 0, 0, PX); g.restore(); }
      if (t >= RUN[0] && t < NUM && val(t)) land(g, t, 0, fmtInt(val(t)), '', x0, TOP, H, { kick: 0 }); if (t >= NUM) { land(g, t, NUM, str, lay('', T.day), x0, TOP, H, { upx: BIG, kick: .2, row: lay(str + ' ' + T.day, undefined) }); if (!WIDE) glance(g, T.day, CX, UNDER, BIG, { align: 'center' }); }
      if (own) { const c = at(g, t); if (c.on) item(g, c); }
      return { bloom: .5, flash: t >= NUM ? .24 * Math.exp(-(t - NUM) * 9) : 0, flashColor: PAL.gold };
    },
    sfx(s, t0) {
      [...LINE].forEach((c, i) => { if (c !== ' ' && !(KEY < .03 && i % 2)) s.key(t0 + i * KEY, .85, 0, i); }); s.key(t0 + ENTER, 1.2, 0, 31); s.whoosh(t0 + ENTER, .3, .4);
      RUN.forEach((a, i) => { s.pluck(t0 + a, 57 + [0, 3, 7, 10, 12, 15, 17, 19, 22, 24][i], .7 + .07 * i, .12, i % 2 ? .3 : -.3); s.key(t0 + a, .5 + .05 * i, 0, i + 9); }); s.stamp(t0 + NUM, 1); s.impact(t0 + NUM, .8); s.sparkle(t0 + NUM + .02, .4, 81);
      s.whoosh(t0 + 2.5, .35, .4, true); s.stamp(t0 + 2.875, .3); if (by.out === 'along') s.whoosh(t0 + 3, .8, .8, true);
    },
  };
}
