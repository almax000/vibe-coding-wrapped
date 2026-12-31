// The strongman's bell. Every blow sends the puck higher, quicker and quicker; then the lead leaps, and the next one goes all the way up. After that it rings with every blow.
import { WIDE, CX, W, lay, PAL, E, P, clamp, lerp, hash, mix, rgba, glow, fmtInt, numGrid, measure, F } from '/engine/index.js';
import { T, counted } from '../words.js';
import { FL, S16, act, bump, glance, land, sparks, squash, tall, tell, thud, trail } from '../base.js';
import { WARM } from '../props.js';

const Y = FL + 6, UNIT = T.calls, TX = lay(830, 1330), PAD = { x: TX - 180, y: FL - 46 }, FOOT = FL - 74, BELL = lay(830, 398), LEAD = { x: TX - 430, w: 236 }, HAFT = 236;
// the blows, and how far up each of them sends the puck. LEAP: off the ground for the big one. HIT: it comes down. NUM: the bell, on the first beat of a bar. Then a blow and a ring by turns
const HITS = [[0, .13], [.5, .27], [1, .4], [1.25, .48], [1.5, .57], [1.75, .66], [1.875, .72], [2, .79]], LEAP = 2.08, HIT = 2.625, NUM = 3, MORE = [3.625, 4.625], RING = [NUM, 4, 5], AIR = .23, END = 5.5;
const blows = [...HITS.map(h => h[0]), HIT, ...MORE], TAKE = { [HIT]: .19, 3.625: .12, 4.625: .12 };

export function bell(ctx) {
  const { D, agent, agents, lead, have } = ctx, n = D.together?.tool_calls; if (!have('together') || !(n >= 100)) return null;
  const str = fmtInt(n), HIGH = tall(str), wide = numGrid(str, 30).cols * HIGH / 30, sum = agents.reduce((a, q) => a + (q.share || 0), 0) || 1, who = k => { let v = ((k * .618034 + .11) % 1) * sum; for (const a of agents) if ((v -= a.share || 0) <= 0) return a.color; return lead.color; };
  const TOP = BELL + 74, UP = v => lerp(FOOT, TOP, v);
  /** how high the puck is, 0..1. A blow finds it wherever it is; between two blows it falls */
  const high = t => {
    let v = 0; if (t < HIT) for (const [h, p] of HITS) { const u = (t - h) / AIR - 1; if (Math.abs(u) < 1) v = Math.max(v, p * (1 - u * u)); }
    for (const [i, r] of RING.entries()) { const h = [HIT, ...MORE][i]; if (t >= h && t < r) { const u = (t - h) / (r - h); v = Math.max(v, u * (1.35 - .35 * u)); } else if (t >= r && t < r + .5) v = Math.max(v, 1 - ((t - r) / .5) ** 2); }
    return v;
  };
  const count = t => { let f = 0; for (const [h, p] of HITS) if (t >= h) f = p; return Math.max(1, Math.floor(n * (t >= HIT ? lerp(.82, .985, P(t, HIT, NUM)) : t >= 2 ? lerp(.754, .82, clamp((t - 2) / (HIT - 2))) : f ** 1.6 * 1.1))); };
  /** the mallet: 1 it lies on the pad, 0 it is behind the head. Up again slowly, down in no time */
  const down = t => { let v = 0; for (const h of blows) { const q = TAKE[h] ?? .085, a = t - h; if (a > -q) v = Math.max(v, a < 0 ? E.in2(1 + a / q) : 1 - E.io3(clamp(a / (h === 2 ? .16 : a < .5 && h > 2 ? .34 : .2)))); } return t > MORE.at(-1) + .02 ? 1 : v; };
  const pose = t => {
    const p = { x: LEAD.x, y: Y, w: LEAD.w, color: lead.color, state: 'happy', look: [.8, 0], glow: .5, rot: 0 }; if (t < 0) return p;
    const v = down(t), air = t > LEAP && t < HIT ? (t - LEAP) / (HIT - LEAP) : 0; p.rot = lerp(-.1, .1, v); p.look = [.7, lerp(-.5, .5, v)];
    if (air) { p.y -= 200 * bump(air ** .8); p.rot = -.2 + .3 * air ** 3; p.state = 'wow'; } if (t > HIT && t < NUM) { p.state = 'wow'; p.look = [.6, -1]; }
    if (t > END - .28) { p.rot = lerp(p.rot, 0, P(t, END - .28, END)); p.look = [.9, 0]; }
    let q = 0; for (const h of blows) q += .1 * thud(t, h); squash(p, q + .16 * thud(t, HIT) + .2 * bump(P(t, LEAP - .13, LEAP + .02))); return p;
  };
  const rung = t => RING.reduce((v, r) => (t >= r ? Math.max(v, Math.exp(-(t - r) * 3)) : v), 0), since = t => t - (RING.findLast(r => t >= r) ?? -9);
  const crowd = lay([[70, 112, 0], [202, 128, 1], [986, 124, 3]], [[210, 128, 0], [388, 146, 1], [560, 124, 2], [1560, 140, 3], [1722, 126, 4]]).map(([x, w, k]) => ({ x, w, k, c: agents.length > 1 ? who(k) : lead.color }));
  return {
    id: 'bell', peak: 3.2, enters: ['along', 'into'], leaves: ['along', 'up', 'back'], y: 0, in: { crew: { lead: pose(0) }, item: null }, out: d => ({ crew: { lead: { ...pose(d), rot: 0 } }, item: null }), claims: [{ say: str, is: 'together.tool_calls' }],
    own: t => ({ lead: pose(t), item: null }),
    draw(g, t, d, own) {
      const v = high(t), py = UP(v), last = blows.findLast(b => t >= b), jolt = last == null ? 0 : (last === HIT ? 16 : last > HIT ? 9 : 4) * Math.exp(-(t - last) * 10) * Math.sin((t - last) * 66), ding = rung(t), open = P(t, -.6, -.1);
      g.save(); g.translate(0, jolt);
      for (const c of crowd) { const hop = t > NUM ? 62 * bump(clamp((((t - NUM) * 2 + c.k * .13) % 1) / .74)) : last == null ? 0 : 20 * bump(clamp((t - last) / .24)); act(g, agent, { x: c.x, y: Y - hop, w: c.w, color: c.c, state: t > HIT - .4 && t < NUM ? 'wow' : 'happy', look: [clamp((TX - c.x) / 500, -1, 1), lerp(.2, -1, v)], glow: .22, arms: t > NUM ? [[1, .5, 1.0, true], [-1, -.5, 1.0, true]] : [] }, t, c.k + 11); }
      // the post: a board with a slot, and lamps on both sides that come on as far as the puck has been
      const best = blows.filter(b => t >= b).length ? Math.max(...HITS.filter(h => t >= h[0] + AIR * .6).map(h => h[1]), t >= HIT ? high(Math.min(t, NUM - .001)) : 0, 0) : 0;
      glow(g, TX, BELL, 420, PAL.gold, .1 + .5 * ding); g.fillStyle = '#26358f'; g.fillRect(TX - 58, TOP - 24, 116, FL - TOP + 24); g.fillStyle = '#3d4ab0'; g.fillRect(TX - 58, TOP - 24, 12, FL - TOP + 24); g.fillStyle = '#0b1138'; g.fillRect(TX - 15, TOP - 10, 30, FOOT - TOP + 20);
      for (let i = 0; i < 15; i++) { const h = (i + .5) / 15, on = t >= NUM ? (i + Math.floor(t * 8)) % 3 !== 0 : best >= h, y = UP(h), c = mix(PAL.gold, PAL.pink, h); for (const s of [-1, 1]) { if (on) glow(g, TX + s * 36, y, 40, c, .5 * open); g.fillStyle = on ? c : '#17205e'; g.fillRect(TX + s * 36 - 7, y - 7, 14, 14); } }
      // the bell hangs over it
      const sw = .3 * ding * Math.sin(since(t) * 26); g.fillStyle = '#3d4ab0'; g.fillRect(TX - 10, BELL - 84, 20, 40); g.fillRect(TX - 46, BELL - 92, 92, 14); g.save(); g.translate(TX, BELL - 50); g.rotate(sw); const face = mix(PAL.gold, '#ffffff', .8 * ding * (since(t) < .12)), dark = '#d98a1e'; for (const [w, y, h] of [[34, 0, 14], [66, 14, 14], [88, 28, 26], [104, 54, 26], [132, 80, 16]]) { g.fillStyle = dark; g.fillRect(-w / 2, y, w, h); g.fillStyle = face; g.fillRect(-w / 2, y, w * .74, h); } g.fillStyle = dark; g.fillRect(-11, 96, 22, 14); g.restore();
      // the puck, and the light behind it
      if (v > .02) trail(g, q => [TX, UP(Math.max(0, q))], v, .22, WARM, 8, 14); glow(g, TX, py, 90, WARM, .5); g.fillStyle = '#a8431c'; g.fillRect(TX - 32, py - 12, 64, 30); g.fillStyle = PAL.orange; g.fillRect(TX - 32, py - 16, 64, 26); g.fillStyle = '#ffd2a8'; g.fillRect(TX - 32, py - 16, 64, 6);
      // the pad: a plank on a block; the far end kicks the puck
      const press = last == null ? 0 : Math.exp(-(t - last) * 16); g.fillStyle = '#18225e'; g.fillRect(PAD.x - 84, FL - 26, TX - PAD.x + 160, 28); g.fillStyle = '#8f1d3f'; g.fillRect(PAD.x - 62, PAD.y + 10 * press, 124, 22); g.fillStyle = PAL.pink; g.fillRect(PAD.x - 62, PAD.y - 6 + 10 * press, 124, 18); g.fillStyle = '#6f80ec'; g.fillRect(PAD.x + 62, FL - 34, TX - PAD.x - 90, 8);
      if (own || t < 0 || t > d) {
        const p = pose(clamp(t, 0, d)), s = down(Math.max(0, t)), a = lerp(-2.25, .17, s), hand = [p.x + 74 * Math.cos(p.rot) + 6, p.y - 108 - 96 * (1 - s)], rest = t < 0 || t > END - .28, ang = t < 0 ? .17 : a, hx = rest ? PAD.x - HAFT : hand[0], hy = rest ? PAD.y - 60 : hand[1], len = rest ? HAFT : Math.min(HAFT, 300);
        const tip = [hx + Math.cos(ang) * len, hy + Math.sin(ang) * len];
        const mallet = () => { g.save(); g.translate(hx, hy); g.rotate(ang); g.fillStyle = '#7a4f29'; g.fillRect(-26, -8, len + 20, 18); g.fillStyle = '#b9824a'; g.fillRect(-26, -8, len + 20, 10); g.fillStyle = '#8f1d3f'; g.fillRect(len - 40, -54, 82, 112); g.fillStyle = '#ff5470'; g.fillRect(len - 40, -54, 66, 112); g.fillStyle = PAL.gold; g.fillRect(len - 40, -54, 82, 12); g.fillRect(len - 40, 46, 82, 12); g.restore(); };
        if (!rest) p.arms = [[1, hx + Math.cos(ang) * 40, hy + Math.sin(ang) * 40, false, .1], [-1, hx, hy, false, .1]]; if (rest && t > 0) p.arms = [[1, .6, .7, true], [-1, -.6, .7, true]];
        if (own && (s < .5 || rest)) { mallet(); act(g, agent, p, t, 1); } else { if (own) act(g, agent, p, t, 1); mallet(); }
      }
      for (const b of blows) sparks(g, PAD.x, PAD.y, t - b, b === HIT ? .5 : .3, b === HIT ? 22 : 9, b === HIT ? 260 : 120, b === HIT ? 170 : 80, b === HIT ? PAL.gold : '#ff9a4d', b === HIT ? 17 : 12, 0, Math.PI);
      for (const r of RING) sparks(g, TX, BELL + 20, t - r, .7, r === NUM ? 34 : 16, r === NUM ? 520 : 260, r === NUM ? 300 : 170, PAL.gold, r === NUM ? 20 : 14);
      g.restore();
      const all = wide + 26 + measure(g, UNIT, F.pixel(88)), x0 = Math.round((W - all) / 2); if (!WIDE) tell(g, t, NUM, str, ['', UNIT], { now: fmtInt(count(t)), count: () => counted(count(t), UNIT), off: d + .15 }); else if (t >= NUM) land(g, t, NUM, str, UNIT, x0, 264 - HIGH, HIGH, { upx: 88, kick: .26 }); else if (t >= 0) { const now = fmtInt(count(t)); land(g, t, 0, now, '', x0 + wide, 264 - HIGH, HIGH, { align: 'right', kick: 0 }); glance(g, counted(+now, UNIT), x0 + wide + 26, 264, 88); }
      return { bloom: .5, flash: t >= NUM ? .3 * Math.exp(-(t - NUM) * 9) : t >= HIT ? .12 * Math.exp(-(t - HIT) * 12) : 0, flashColor: PAL.gold };
    },
    sfx(s, t0) {
      const SC = [57, 60, 64, 67, 69, 72, 76, 79]; HITS.forEach(([h], i) => { s.stamp(t0 + h, .7 + .04 * i); s.pluck(t0 + h, SC[i], .8, .2, i % 2 ? .25 : -.25); s.pluck(t0 + h + S16, SC[i] + 12, .4, .16, i % 2 ? -.3 : .3); });
      s.whoosh(t0 + LEAP, .4, .5, true); s.stamp(t0 + HIT, 1.3); s.impact(t0 + HIT, 1); s.whoosh(t0 + HIT + .02, .36, .7, true); for (const h of MORE) { s.stamp(t0 + h, .8); s.whoosh(t0 + h + .02, .34, .4, true); }
      RING.forEach((r, k) => { const v = k ? .6 : 1; s.bell(t0 + r, 81, .9 * v, 1.8, .2); s.bell(t0 + r + .015, 88, .6 * v, 1.6, -.2); s.bell(t0 + r + .03, 93, .35 * v, 1.3, .3); if (!k) { s.impact(t0 + r, .8); s.crash(t0 + r, .45, 1.4); s.sparkle(t0 + r + .05, .5, 84); } });
    },
  };
}
