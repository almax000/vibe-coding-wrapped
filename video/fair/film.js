// The fair: up to thirteen acts, about a minute and a half, and half of that for whoever has little to tell; which ones, see pick.js; and all of it is one fair at night: a race on wooden horses through rings of fire, a spotlight that looks for somebody, a roller coaster, plates on poles, popcorn, a strongman's bell, a calendar that is pumped up until it bursts.
// The street stays the same dark street of a terminal, and no word on the screen says so.
// A single day is told once, by the act that is about it: the calendar in which one day swells until it bursts into the name. (When every act told its own busiest day, in the same words and with the same gesture, the film went flat.)
// The machine that makes the popcorn also prints the receipt: which model took how much. So nothing is told in dollars, and the models have no act of their own
import { oneShot } from './oneshot.js';
import { score } from './score.js';
import { song } from './song.js';
import { ACTS, CALLED } from './acts.js';
import { ALWAYS, pick, rank } from './pick.js';
import { oneDay } from './acts/day.js';
import { HOME } from '/engine/index.js';
import { mine } from './words.js';

// It takes this many acts to be a fair, and the popcorn is in the middle of it. With less than that there is another film
const LEAST = 6, MIDDLE = 'popcorn';

export default ctx => {
  ctx.last = ctx.invite ? { call: mine(ctx.D.window), at: HOME[0], type: HOME[1] } : null;       // the last two lines: what this was, and where it comes from. film.mjs --no-invite leaves them out
  ctx.D = { ...ctx.D, day: oneDay(ctx.D.day), days: {} };       // days: empty, so no act tells the busiest day of its own count. One day is told, once, by the act that is about it
  const name = act => Object.keys(ACTS).find(k => ACTS[k] === act), called = Object.fromEntries(Object.entries(CALLED).map(([id, k]) => [k, id])), ids = list => list.map(a => called[name(a)] || name(a));
  let S; const make = who => { const keys = who.map(k => CALLED[k] || k); S = oneShot(ctx, Object.keys(ACTS).filter(k => keys.includes(k)).map(k => ACTS[k])); return { without: ids(S.left), seconds: S.total }; };
  const { spare, nothing } = ctx.acts ? { spare: rank(ctx.D).filter(q => !ctx.acts.includes(q.id)), nothing: make([...new Set([...ALWAYS, ...ctx.acts])]).without } : pick(ctx.D, make); window.__shot = S;
  const poster = ['day', 'popcorn', 'title'].map(id => S.S.find(s => s.id === id && s.poster != null)).find(Boolean);
  return {
    theme: { ground: '#05060f' }, transition: 'cut', claims: S.claims, scenes: S.scenes,
    poster: poster && poster.t0 + poster.poster,                                                    // the frame for the cover: the biggest number, on the day it was counted
    missing: [...new Set([...ids(S.left), ...nothing])], spare, told: rank(ctx.D).filter(q => S.S.some(s => s.id === q.id)),           // for film.mjs: what the film tells, and what it could have told
    unfit: S.S.length < LEAST || !S.S.some(s => s.id === MIDDLE) ? `it needs ${LEAST} of its acts, and the tokens must be among them` : null,
    audio: ({ duration }) => score({ duration, ...song(S.S, duration), scenes: [{ t0: 0, sfx: s => S.sfx(s) }] }),
  };
};
