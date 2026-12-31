// The stock film: a complete film that suits whoever it is given, and a box of scenes for films that want only some.
//
//   import { stockFilm, scenes } from '/stock/index.js';
//   export default ctx => stockFilm(ctx, { order: ['open', 'cast', myScene, 'title', 'outro'], copy: { 'open.claim': '...' }, accent: '#4dffc3' });
// Without an order it is the circus (circus.js).
import { PAL } from '/engine/index.js';
import { bodyOf } from '/engine/bodies.js';
import { open } from './open.js';
import { cast } from './cast.js';
import { bond } from './bond.js';
import { together } from './together.js';
import { tokens } from './tokens.js';
import { popcorn } from './popcorn.js';
import { code } from './code.js';
import { feats } from './feats.js';
import { title } from './title.js';
import { outro } from './outro.js';
import { rings } from './rings.js';
import { bigtop, highwire, juggle, pyramid, marquee, lightsout } from './circus.js';
import { plates, parade, trapeze, striker, trunk, NAMES } from './acts.js';

export const scenes = { bigtop, highwire, plates, juggle, rings, parade, pyramid, trapeze, striker, trunk, marquee, lightsout, open, cast, bond, together, popcorn, tokens, code, feats, title, outro };
/** The stock film: one night at one circus. A scene with nothing to say for this person returns null and is left out;
 *  `rings` and `tokens` are left to films that ask for them. */
export const ORDER = ['bigtop', 'cast', 'highwire', 'plates', 'juggle', 'parade', 'pyramid', 'trapeze', 'popcorn', 'striker', 'feats', 'trunk', 'marquee', 'lightsout'];
/** where the first has something to say, the second stays away */
const EITHER = [['plates', 'juggle'], ['parade', 'pyramid']];
const CIRCUS = { accent: '#ffd23f', transition: 'zoom', score: { key: 3, minor: false } };
/** By how much there is to tell: a very full year has room for every act. While the film would run longer than this many seconds, the act whose number is the weakest for this person leaves (facts.moments
 *  says how strong each is); of two alike, the later one here. The parade stands in for the pyramid, so it counts as either.
 *  An act with names in it goes last, because the user asked for those; before any act leaves, fewer of the names are shown. */
const LIMIT = { tiny: 100, light: 100, regular: 111, heavy: 160 }, ACTS = { cast: ['cast'], parade: ['crowd', 'together'], plates: ['projects', 'sessions'], popcorn: ['tokens'], striker: ['growth'], trapeze: ['team'], pyramid: ['together'], trunk: ['skills'], juggle: ['sessions'] };

/** the facts these scenes put on screen, so that the neon signs do not say them again */
const toldBy = (order, c) => order.flatMap(s => (typeof s === 'string' && s !== 'feats' && scenes[s]?.(c)?.uses) || []);

/**
 * opt: order     scene names and your own scene functions, in playing order
 *      copy      { key: 'text' or (ctx) => 'text' } replaces a line; the keys are listed in docs/FILM.md
 *      accent    colour of transitions and highlights (default: the lead agent's colour)
 *      transition, post, score, claims, theme: as for any film
 */
export function stockFilm(ctx, opt = {}) {
  const say = (key, fallback) => { const c = opt.copy?.[key]; return c == null ? fallback : typeof c === 'function' ? c(ctx) : String(c); };
  const show = opt.order ? {} : CIRCUS, own = { ...ctx, theme: { ...ctx.theme, ...opt.theme }, agent: opt.theme?.agent ? bodyOf(opt.theme.agent) : ctx.agent, say, accent: opt.accent || show.accent || ctx.lead.color, title: ctx.D.titles?.[0] };
  let order = opt.order;
  if (!order) {
    order = ORDER.filter(s => scenes[s](own)); for (const [a, b] of EITHER) if (order.includes(a)) order = order.filter(s => s !== b);
    const runs = () => { const c = { ...own, told: toldBy(order, own) }; return order.reduce((t, k) => t + (scenes[k]({ ...c, t0: t })?.dur || 0), 0); };   // laid end to end: a scene that waits for a bar is longer in some places than in others
    const force = Object.fromEntries((ctx.D.moments || []).map(m => [m.id, m.strength])), weak = Object.keys(ACTS).map((s, i) => [s, Math.max(...ACTS[s].map(m => force[m] || 0)) + ({ plates: ctx.D.juggle, trunk: ctx.D.skills }[s]?.names?.length ? 1 : 0), i]).sort((a, b) => a[1] - b[1] || b[2] - a[2]).map(([s]) => s).filter(s => order.includes(s));
    const long = () => runs() > (LIMIT[ctx.D.size] || 100); own.room = NAMES;
    while (own.room > 3 && long()) own.room--;
    while (weak.length && long()) { const s = weak.shift(); order = order.filter(k => k !== s); }
  }
  own.told = toldBy(order, own);
  const list = order.map(s => { if (typeof s === 'function') return Object.defineProperty(c => s({ ...own, t0: c.t0 }), 'name', { value: s.name }); if (typeof s === 'object') return s; if (!scenes[s]) throw new Error(`the stock film has no scene "${s}". It has: ${Object.keys(scenes).join(', ')}`); const f = c => scenes[s]({ ...own, t0: c.t0 }); return Object.defineProperty(f, 'name', { value: s }); });
  return { theme: { ground: PAL.night, accent: own.accent, ...opt.theme }, transition: opt.transition || show.transition || 'cells', post: opt.post, score: opt.score || show.score, claims: opt.claims, scenes: list };
}
