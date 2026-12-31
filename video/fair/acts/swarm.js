// One of them opens a window, and out of it comes another agent, and another. They hop off across the floor and leave themselves behind all the way,
// like the cards when a game of patience is won, until there is nothing else to be seen. Then they come down, and the lead stands somewhere else.
import { WIDE, W, H, lay, PAL, E, P, clamp, lerp, hash, mix, rgba, glow, fmtInt, numGrid, measure, F, dim } from '/engine/index.js';
import { FL, S16, act, bump, land, glance, sparks, squash, tell, thud, most, recordSfx } from '../base.js';
import { T as WORDS, counted } from '../words.js';

const Y = FL + 6, HOME = { x: lay(270, 330), w: 300 }, G = 2500, NUM = 2, DAY = 99, FULL = 4;
// how many come at once, and when: once a beat, twice a beat, four times a beat, then three of them together, and eight times a beat while the frame fills
const BORN = [[0, 1], [.5, 1], [1, 1], [1.25, 1], [1.5, 1], [1.75, 1], ...Array.from({ length: 16 }, (_, k) => [2 + k * S16, k < 8 ? 2 : 3]), ...Array.from({ length: 12 }, (_, k) => [4 + k * S16 / 2, 3])];
const COL = lay(8, 13), ROW = lay(17, 10), CW = 160, CH = 122, WAY = lay([[470, 440], [250, 270], [690, 400], [350, 390], [560, 220], [-150, 320], [830, 440], [200, 430]], [[820, 325], [430, 190], [1220, 300], [620, 285], [980, 160], [-210, 240], [1480, 330], [340, 320]]);       // how fast to the side and how high: the first ones go eight different ways

export function swarm(ctx) {
  const { D, agent, agents, lead, have, by } = ctx, n = D.together?.subagents; if (!have('together') || !(n >= 20)) return null;
  const many = n >= 60, flood = by.out === 'clear', tall = agent.tall ?? .74, top = Y - HOME.w * tall;
  const sum = agents.reduce((a, q) => a + (q.share || 0), 0) || 1, who = k => { let v = ((k * .618034 + .11) % 1) * sum; for (const a of agents) if ((v -= a.share || 0) <= 0) return a.color; return lead.color; };
  // the same small body thousands of times: drawn once in every colour, then stamped
  const stock = new Map(), small = (c, w, dim) => { const key = c + w + dim; if (stock.has(key)) return stock.get(key); const q = document.createElement('canvas'); q.width = Math.ceil(w * 1.3); q.height = Math.ceil(w * 1.3); const x = q.getContext('2d'); x.fillStyle = rgba(PAL.night, .5); x.fillRect(w * .15 - 4, w * 1.15 - w * tall - 4, w + 8, w * tall + 8); agent(x, { x: w * .65, y: w * 1.15, w, color: c, state: 'happy', glow: 0, dim }); stock.set(key, q); return q; };
  const put = (g, im, w, x, y, rot = 0, k = 1) => { const s = im.width * k, dy = -w * 1.15 * k; if (!rot) return g.drawImage(im, x - s / 2, y + dy, s, s); g.save(); g.translate(x, y - w * tall / 2 * k); g.rotate(rot); g.drawImage(im, -s / 2, dy + w * tall / 2 * k, s, s); g.restore(); };
  // everybody who comes out: up in an arc, down on the floor, and on in smaller and smaller hops. Two in a row never go the same way
  const births = BORN.flatMap(([b, m]) => Array.from({ length: m }, (_, j) => b + j * .03)).slice(0, many ? 102 : Math.min(n, 40));
  const kids = births.map((b, k) => { const w = 84 + 14 * (k % 3), [vx, up] = WAY[k] || [lerp(lay(180, 300), lay(920, 1600), (k * .3819 + .2) % 1) * (k % 6 === 5 ? -.3 : 1), lerp(lay(160, 120), lay(450, 330), hash(k, 22))], v0 = Math.sqrt(2 * G * up), back = .72 + .12 * hash(k, 23), legs = []; let t = 0, y0 = top + 20, v = v0; for (let q = 0; q < 9; q++) { const T = (v + Math.sqrt(v * v + 2 * G * (Y - y0))) / G; legs.push({ t, T, y0, v }); t += T; v = Math.sqrt(v * v + 2 * G * (Y - y0)) * back; y0 = Y; } return { b, k, w, vx, legs, c: k ? who(k) : lead.color }; });
  const at = (q, s) => { let l = q.legs[0]; for (const z of q.legs) if (s >= z.t) l = z; const f = Math.min(s - l.t, l.T); return [HOME.x + 40 + q.vx * s, l.y0 - l.v * f + .5 * G * f * f]; };
  // where each of them has been, oldest first. The fewer there are, the further apart: twenty-five of them do not fill a street, two thousand do
  const THIN = lerp(5, 1, clamp(Math.log(n / 20) / Math.log(100)));
  const marks = kids.flatMap(q => { const o = [], step = (q.vx > 0 ? clamp(46 / q.vx, .03, .06) : .05) * THIN; for (let s = 0; s < 3.6; s += step) { const [x, y] = at(q, s); if (x > W + 90 || x < -90) break; o.push({ t: q.b + s, s, x, y, q }); } return o; }).sort((a, b) => a.t - b.t);
  // and then they open all over the place, a handful with every sixteenth, until the frame is full
  const cells = Array.from({ length: COL * ROW }, (_, k) => { const i = k % COL, j = Math.floor(k / COL); return { k, x: (i + .5 + (j % 2 ? .25 : -.25)) * CW - 80 + 30 * (hash(k, 41) - .5), y: j * CH + 84 + 26 * (hash(k, 42) - .5), w: 200 + 30 * hash(k, 43), c: who(k + 300), dim: [.2, .32, .44][Math.floor(hash(k, 44) * 3)], z: 0 }; }).concat(Array.from({ length: 44 }, (_, i) => { const k = 500 + i; return { k, x: W * ((i * .618034) % 1), y: H * (.04 + .96 * ((i * .7548777 + .3) % 1)), w: 180 + 130 * hash(k, 43) ** 2, c: who(k), dim: [.1, .22, .34][Math.floor(hash(k, 44) * 3)], z: 1 }; })), slot = c => FULL + Math.floor(clamp(.62 * hash(c.k, 46) + .38 * Math.hypot(c.x - HOME.x, c.y - (FL - 140)) / 1700, 0, .999) * 7) * S16;
  const all = [...cells].sort((a, b) => a.z - b.z || (a.z ? hash(a.k, 49) - hash(b.k, 49) : a.y - b.y));
  const cover = (g, t, u) => { for (const c of all) { const a = t - slot(c); if (a < 0) continue; const im = small(c.c, 200, c.dim), k = c.w / 200 * (u > 0 ? 1 : E.outBack(clamp(a / .14))), v = clamp((u - .3 * hash(c.k, 47) - .12 * (1 - c.y / H)) / .7), off = v * v; put(g, im, 200, c.x + (c.x - W / 2) * .5 * v, c.y + 60 + lay(2700, 1900) * off - 60 * bump(v * 2) * (v < .5), (hash(c.k, 48) - .5) * 3 * v, k); } };
  const beats = births.filter((b, i) => !i || b - births[i - 1] > .05), hit = t => beats.reduce((v, b) => (t >= b ? Math.max(v, Math.exp(-(t - b) * 14)) : v), 0);
  const day = ctx.D.days?.subagents?.n > 1 ? ctx.D.days.subagents : null;
  const count = t => Math.max(1, Math.floor(n * .97 * clamp((t + .1) / NUM) ** 3)), str = fmtInt(n), UNIT = WORDS.subagents, wide = numGrid(str, 30).cols * 6;
  /** the lead has a little room around it, however full it gets */
  const stand = (g, p, t) => { dim(g, p.x, p.y - 100, 640, 520, .72); act(g, agent, p, t, 1); };
  const pose = (t, d) => { const p = { x: HOME.x, y: Y, w: HOME.w, color: lead.color, state: 'happy', look: [.7, -.4], glow: .5, rot: 0 }; if (t < 0) return p; const open = hit(t); p.state = open > .35 ? 'wow' : 'happy'; p.look = [.8, t > FULL ? -.8 : -.5]; squash(p, .2 * thud(t, 0) - .1 * open); p.rot = -.05 * open; return p; };
  return {
    id: 'swarm', peak: 2, enters: ['into', 'along'], leaves: many ? ['clear'] : ['along', 'up'], y: 0, in: { crew: { lead: { x: HOME.x, y: Y, w: HOME.w, color: lead.color, state: 'happy' } }, item: null }, out: () => ({ crew: { lead: { x: HOME.x, y: Y, w: HOME.w, color: lead.color, state: 'happy' } }, item: null }), claims: [{ say: fmtInt(n), is: 'together.subagents' }, ...(day ? [{ say: fmtInt(day.n), is: 'days.subagents.n' }] : [])],
    own: t => ({ lead: pose(t), item: null }),
    cover: (g, u) => cover(g, 9, u),
    draw(g, t, d, own) {
      for (const m of marks) { if (m.t > t) break; const im = small(m.q.c, m.q.w, 0), last = t - m.t < .034; put(g, im, m.q.w, m.x, m.y, 0, m.s < .12 ? .35 + .65 * m.s / .12 : 1); if (last) glow(g, m.x, m.y - m.q.w * .4, 90, m.q.c, t < NUM ? .5 : .2); }
      if (own) act(g, agent, { ...pose(t, d), arms: t > 0 && t < d ? [[1, .5, .62 + .3 * hit(t), true], [-1, -.5, .5 + .2 * hit(t), true]] : [] }, t, 1);
      for (const b of beats) sparks(g, HOME.x + 40, top, t - b, .26, 8, 120, 80, PAL.gold, 12, 0, Math.PI);
      const all = wide + 26 + measure(g, UNIT, F.pixel(88)), x0 = Math.round((W - all) / 2); if (!WIDE) tell(g, t, NUM, str, ['', UNIT], { now: fmtInt(count(t)), count: () => counted(count(t), UNIT) }); else if (t >= NUM) land(g, t, NUM, str, UNIT, x0, 84, 180, { upx: 88, kick: .22, off: day ? DAY : null }); else if (t >= 0) { land(g, t, 0, fmtInt(count(t)), '', x0 + wide, 84, 180, { align: 'right', kick: 0 }); glance(g, counted(count(t), UNIT), x0 + wide + 26, 264, 88); }
      if (day) most(g, t, DAY, day, W / 2, 84, 180, { align: 'center', unit: UNIT, upx: 88 });
      if (flood && t > FULL) { cover(g, t, 0); if (own) stand(g, { ...pose(t, d), glow: .8, arms: [[1, .6, .9, true], [-1, -.6, .9, true]] }, t); }
      return { bloom: .45, flash: day && t > DAY ? .22 * Math.exp(-(t - DAY) * 9) : t > NUM ? .22 * Math.exp(-(t - NUM) * 9) : 0, flashColor: PAL.gold };
    },
    sfx(s, t0, d) {
      const UP = [57, 60, 62, 64, 67, 69, 72, 74, 76, 79, 81, 84, 86, 88]; if (day) recordSfx(s, t0 + DAY, 1); beats.forEach((b, i) => { const m = UP[Math.min(13, Math.floor(i * .55))]; const v = b < 2 ? 1 : .64; s.pop(t0 + b, m + 12, .7 * v, 0); s.pluck(t0 + b, m, .64 * v, .16, i % 2 ? .3 : -.3); if (b < 2) s.stamp(t0 + b, .4); });
      kids.forEach((q, i) => { if (i > 14) return; let e = 0; for (const l of q.legs.slice(0, 4)) { e += l.T; if (q.b + e < d) s.tick(t0 + q.b + e, .3 - .015 * i, i % 2 === 0); } });
      s.stamp(t0 + NUM, 1); s.impact(t0 + NUM, .6); if (many && flood) for (let k = 0; k < 7; k++) { s.stamp(t0 + FULL + k * S16, .3 + .05 * k); s.pluck(t0 + FULL + k * S16, 76 + [0, 3, 5, 8, 10, 12, 15][k], .5, .14, (k % 3 - 1) * .5); }
    },
  };
}
