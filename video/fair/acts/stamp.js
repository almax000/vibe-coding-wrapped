// A desk, a stamp, a queue. One sheet, then a pile that never ends, then the one the lead has carried here.
import { WIDE, CX, lay, PAL, E, P, clamp, lerp, hash, mix, rgba, glow, fmtInt } from '/engine/index.js';
import { FL, S8, S16, act, bump, cloud, item, land, sheet, sparks, squash, tall, tell, thud, trail, most, recordSfx } from '../base.js';
import { T } from '../words.js';

const DESK = { x: lay(745, 1040), w: lay(470, 740), top: lay(FL - 220, 716) }, SPOT = [lay(668, 890), DESK.top - 66], PILE = [lay(562, 762), DESK.top], DONE = [lay(930, 1634), FL];
const flat = (g, x, y, n, seed, ok) => { for (let i = 0; i < n; i++) { const o = (hash(i, seed) - .5) * 16; g.fillStyle = rgba(PAL.night, .35); g.fillRect(x - 52 + o + 3, y - (i + 1) * 10 + 3, 106, 9); g.fillStyle = '#fffaf0'; g.fillRect(x - 52 + o, y - (i + 1) * 10, 104, 8); g.fillStyle = ok ? '#12a874' : '#c3c9e6'; g.fillRect(x - 38 + o, y - (i + 1) * 10 + 3, ok ? 14 : 30, 3); } };
const stampTool = (g, x, y, k, rot, hot) => { g.save(); g.translate(x, y); g.rotate(rot); g.scale(k, k); g.fillStyle = '#8a5d33'; g.fillRect(-34, -186, 68, 44); g.fillStyle = '#b9824a'; g.fillRect(-34, -186, 58, 38); g.fillRect(-15, -146, 30, 88); g.fillStyle = mix('#ff5470', PAL.gold, hot * .5); g.fillRect(-74, -62, 148, 40); g.fillStyle = mix('#7c1f34', '#ff9a4d', hot * .7); g.fillRect(-74, -22, 148, 14); g.restore(); };

export function stamp(ctx) {
  const { D, agent, agents, lead, have, by } = ctx, n = D.team?.reviews; if (!have('team') || !(n > 20)) return null;
  const day = ctx.D.days?.reviews?.n > 1 ? ctx.D.days.reviews : null, DAY = 99, HIGH = tall(fmtInt(n)), RUN = 2;                // RUN: when the stamp begins to hammer
  const white = agents[1]?.color || lead.color, Y = FL + 6, d0 = 4, HITS = [0, .5, 1, 1.5, 1.75, ...Array.from({ length: 8 }, (_, k) => RUN + k * S16)], LAST = HITS.at(-1), BIG = 3.5, NUM = 1, own1 = HITS.filter(h => h <= NUM).length, many = HITS.length - own1;
  const HELD = DESK.top + 8, pose = { x: lay(120, 196), y: Y, w: lay(196, 236), color: lead.color, state: 'happy' }, there = lay(360, 560), toss = by.out !== 'along' && by.out !== 'back', HAND = toss ? { x: there + 146, y: DESK.top - 126, k: 1.05, rot: .08, ok: 1 } : { x: there + 138, y: HELD, k: 1.05, rot: .1, ok: 1 };
  const press = t => { let v = 0; for (const h of [...HITS, BIG]) { const a = t - h, fall = h === BIG ? .11 : .07; if (a > -fall) v = Math.max(v, a < 0 ? E.in2(1 + a / fall) : Math.exp(-Math.max(0, a - .03) * (h === BIG ? 7 : 15))); } return v; };
  const walk = t => { const a = P(t, LAST + .06, BIG - .28); return { x: lerp(pose.x, there, a), y: Y - 74 * Math.abs(Math.sin(a * Math.PI * 2)), on: a > 0 && a < 1 }; };
  /** the sheet the lead has with it */
  const mine = t => { const w = walk(t); if (t < BIG - .3) return { x: w.x + 138, y: HELD + w.y - Y, k: 1.05, rot: .1 }; if (t < BIG + .2) { const v = P(t, BIG - .3, BIG - .12, E.io3); return { x: lerp(there + 138, SPOT[0], v), y: lerp(HELD, SPOT[1], v) - 90 * bump(v), k: 1.05, rot: lerp(.1, 0, v), ok: P(t, BIG, BIG + .12) }; } const v = P(t, BIG + .2, BIG + .36, E.io3), q = P(t, BIG + .36, d0, E.in2); return { x: lerp(lerp(SPOT[0], there + 140, v), HAND.x, q), y: lerp(lerp(SPOT[1], DESK.top + 44, v) - 70 * bump(v), HAND.y, q), k: 1.05, rot: lerp(0, .24, v) * (1 - q) + HAND.rot * q, ok: 1 }; };
  return {
    id: 'stamp', peak: 2, enters: ['along'], leaves: ['up', 'along'], native: 'up', y: 0, in: { crew: { lead: pose }, item: { kind: 'sheet', ...mine(0) } }, out: () => ({ crew: { lead: { ...pose, x: there } }, item: { kind: 'sheet', ...HAND } }), claims: [{ say: fmtInt(n), is: 'team.reviews' }, ...(day ? [{ say: fmtInt(day.n), is: 'days.reviews.n' }] : [])],
    own: t => ({ lead: { ...pose, ...walk(t) }, item: mine(t) }),
    draw(g, t, d, own) {
      const v = press(t), hot = P(t, RUN - .5, LAST) * (1 - P(t, LAST + .1, BIG)), big = Math.exp(-Math.max(0, t - BIG) * 5) * (t >= BIG), jolt = (h, a) => (t < h ? 0 : a * Math.exp(-(t - h) * 9) * Math.sin((t - h) * 70)), sh = HITS.reduce((a, h) => a + jolt(h, 3 + hot * 3), 0) + jolt(BIG, 20);
      g.save(); g.translate(sh * .5, sh);
      // two in front of the lead. Once stamped they go round the back and watch
      const first = P(t, 1.12, 1.75), next = P(t, 1.12, 1.45), gone = P(t, LAST + .08, LAST + .72), hop = u => Math.abs(Math.sin(u * Math.PI * 3)) * 60 * (u > 0 && u < 1), beat = 8 * Math.abs(Math.sin(t * Math.PI * 2)), cheer = i => (t > BIG ? 64 * bump(clamp((t - BIG - .04 * i) / .42)) : 0);
      const A = { x: lerp(lay(446, 614), lay(1230, 1790), first), y: Y - hop(first) - (first ? 0 : beat) - cheer(0), w: lay(124, 166), color: white, state: 'happy', look: [first > .5 ? -.8 : .8, -.3], glow: .35 }, B = { x: lerp(lerp(lay(304, 438), lay(436, 584), next), lay(1230, 1480), gone), y: Y - hop(next) - hop(gone) - cheer(1), w: lay(124, 166), color: white, state: gone || (t > 1.5 && t < LAST) ? 'happy' : 'idle', look: [gone > .5 ? -.8 : .8, t > 1.4 && gone < .2 ? -.2 : -.5], glow: .35 };
      const held = t < 1.45, left = held ? HITS.filter(h => h <= NUM && t < h - .06).length : HITS.filter(h => h > NUM && t < h - .06).length; if (held) B.arms = [[1, B.x + lay(44, 56), B.y - lay(108, 140)], [-1, B.x - lay(44, 56), B.y - lay(108, 140)]]; else if (gone) B.arms = [[1, .42, 1.05, true], [-1, -.42, 1.05, true]]; squash(B, .1 * thud(t, 1.45));
      act(g, agent, A, t, 3); act(g, agent, B, t, 9); if (held) flat(g, B.x, B.y - lay(104, 136), many, 4); 
      // the one behind the desk
      const S = { x: lay(868, 1140), y: DESK.top + 6 - 10 * v, w: lay(236, 286), color: white, state: t > BIG - .5 && t < BIG ? 'wow' : t > -.2 ? 'happy' : 'idle', look: [-.85, lerp(-.1, .7, v)], rot: -.05 - .05 * v - .1 * big, glow: .5 };
      const up = t > LAST + .2 && t < BIG ? E.io3(P(t, LAST + .2, BIG - .12)) : 0, sx = SPOT[0] - 6, sy = lerp(DESK.top - 220 + up * 10, SPOT[1] - 8, v), rot = lerp(-.12 - .24 * up, 0, v); S.y -= up * 20;
      act(g, agent, { ...S, arms: [[1, .74, .46, true]] }, t, 5);
      g.fillStyle = '#18225e'; for (const s of [-1, 1]) g.fillRect(DESK.x + s * (DESK.w / 2 - 44) - 14, DESK.top, 28, FL - DESK.top); g.fillStyle = '#4053c4'; g.fillRect(DESK.x - DESK.w / 2, DESK.top, DESK.w, 22); g.fillStyle = '#6f80ec'; g.fillRect(DESK.x - DESK.w / 2, DESK.top, DESK.w, 6);
      flat(g, PILE[0], PILE[1] - 40 * bump(P(t, 1.45, 1.6)), left, 4);
      if (v > .3) glow(g, SPOT[0], SPOT[1] + 30, 220 + 160 * big, PAL.gold, .5 * v);
      // what lies under the stamp now, and what has been under it
      const cur = HITS.findIndex(h => t < h + .035), h0 = cur >= 0 ? HITS[cur] : null, came = cur > 0 ? HITS[cur - 1] + .035 : -9; if (h0 != null && (h0 <= NUM || t > 1.45)) { const from = h0 > NUM ? Math.max(came, 1.46) : came, e = cur ? P(t, from, from + .06) : 1; sheet(g, lerp(PILE[0], SPOT[0], e), lerp(PILE[1] - left * 10, SPOT[1], e), 1.02, 0, P(t, h0, h0 + .03)); }
      let there_n = 0; for (const [k, h] of HITS.entries()) { const u = (t - h - .035) / .46; if (u < 0) continue; if (u >= 1) { there_n++; continue; } const f = q => [lerp(SPOT[0], DONE[0], q), lerp(SPOT[1], DONE[1] - 60, q) - (250 + 70 * hash(k, 2)) * bump(q)]; const [x, y] = f(u); sheet(g, x, y, 1.02, u * Math.PI * 2 * (k % 2 ? 1 : 1.5), 1, { sy: lerp(1, .3, P(u, .8, 1)) }); }
      flat(g, DONE[0], DONE[1] + 2, there_n, 8, true);
      for (const [k, h] of HITS.entries()) sparks(g, SPOT[0], DESK.top - 4, t - h, .3, 9, 170, 74, k % 2 ? PAL.gold : '#ff9a4d', 13, 0, Math.PI); sparks(g, SPOT[0], DESK.top - 10, t - BIG, .7, 22, 430, 300, PAL.gold, 20, 0, Math.PI);
      if (own) {
        const w = walk(t), it = mine(t), p = { ...pose, x: w.x, y: w.y - (w.on ? 0 : t < BIG - .3 ? beat : 0), look: t > BIG + .36 && toss ? [.3, -1] : [.85, -.4], state: t > BIG - .2 && t < BIG + .06 ? 'wow' : 'happy', glow: .55, rot: w.on ? .08 : 0 }; squash(p, .2 * thud(t, 0) + .14 * thud(t, BIG - .28) - .12 * bump(clamp((t - BIG) / .3)) + .16 * toss * P(t, BIG + .36, d - .02) * (1 - P(t, d - .03, d)));
        const onDesk = t > BIG - .12 && t < BIG + .2, hold = [[1, it.x - 6, it.y + 44, false, .07]]; p.arms = onDesk ? [[1, .74, .62, true], [-1, -.74, .62, true]] : t > BIG + .36 && toss ? [...hold, [-1, lerp(p.x - 150, p.x - 146, P(t, BIG + .36, d)), lerp(Y - 60, Y - 260, P(t, BIG + .36, d, E.in2))]] : hold;
        if (onDesk) item(g, { kind: 'sheet', ...it }); act(g, agent, p, t, 1); if (!onDesk) item(g, { kind: 'sheet', ...it });
      }
      stampTool(g, sx, sy, 1, rot, hot); act(g, () => {}, { ...S, arms: [[-1, sx - 26 * Math.sin(-rot), sy - 164, false, .1]] }, t, 5);
      for (let k = 0; k < 18; k++) { const b = RUN - .25 + k * .125, a = t - b; if (a > 0 && a < .9) cloud(g, sx + 60 * (hash(k, 1) - .5) * (1 + a) + 30 * a, sy - 40 - 190 * a, 18 + 34 * a, '#a9b0dd', .3 * (1 - a / .9)); }
      g.restore();
      if (!WIDE) tell(g, t, 1, fmtInt(n), ['', T.approvals], { from: 1, off: d + .15 }); else land(g, t, 1, fmtInt(n), T.approvals, CX, 264 - HIGH, HIGH, { align: 'center', off: day ? DAY : null }); if (day) most(g, t, DAY, day, CX, 84, 180, { align: 'center', unit: T.times, upx: 88 });
      return { bloom: .5, flash: t >= BIG ? .16 * Math.exp(-(t - BIG) * 9) : day && t > DAY ? .2 * Math.exp(-(t - DAY) * 9) : t > 1 ? .2 * Math.exp(-(t - 1) * 9) : 0, flashColor: PAL.gold };
    },
    sfx(s, t0) { HITS.forEach((h, k) => { s.stamp(t0 + h, h === NUM ? 1 : h < RUN ? .6 : .42 + .1 * (k % 2)); if (h >= RUN) s.tick(t0 + h, .2); }); s.impact(t0 + 1, .5); if (day) recordSfx(s, t0 + DAY, 1); s.flip(t0 + 1.45, .5); s.whoosh(t0 + BIG - .4, .4, .5, true); s.stamp(t0 + BIG, 1.2); s.impact(t0 + BIG, .9); s.crash?.(t0 + BIG, .35); s.sparkle(t0 + BIG + .05, .6, 84); if (by.out === 'up') s.whoosh(t0 + d0 + .02, 1.3, .8, true); },
  };
}
