// The window the camera came out of belongs to a house, and the house stands in a street that is the day: one house for every hour, as tall as the time
// spent in it. From noon to noon the lights come on and the hours add up. The number lands, the whole street jumps for it from the middle outwards, once with every beat,
// and nothing goes dark any more: the camera is already on its way in through the window.
import { CX, PAL, E, P, clamp, lerp, hash, mix, rgba, glow, fmtInt, numGrid } from '/engine/index.js';
import { FL, S16, act, around, glance, land, say, squash, thud } from '../base.js';
import { T, oclock } from '../words.js';

const WARM = '#ffd98a', HW = 47, STEP = 55, FLOOR = 25, WIN = { x: 792, y: 566, w: 336, h: 189 }, MY = WIN.y + WIN.h / 2, NUM = 2, JOY = [2, 3, 4, 4.5];
const PENTA = [57, 60, 62, 64, 67, 69, 72, 74, 76], [TOPIC, UNIT] = T.coding, PX = 88;

export function hours(ctx) {
  const { D, agent, lead, by } = ctx, hod = D.rhythm?.hod, all = D.time?.hours_all, total = all ?? D.time?.hours;
  if (!(hod?.length === 24) || !(total >= 24)) return null;
  const sum = hod.reduce((a, b) => a + b, 0), top = Math.max(...hod);
  const S = Array.from({ length: 24 }, (_, k) => { const h = (12 + k) % 24, q = hod[h] / top, n = 1 + Math.round(q * 15); return { k, h, q, n, x: k < 12 ? 106 + k * STEP : 1156 + (k - 12) * STEP, tall: 28 + n * FLOOR, on: -1 + k * S16 }; });
  const lit = (o, t) => P(t, o.on, o.on + .16), sofar = t => Math.floor(total * S.reduce((a, o) => a + (t >= o.on ? hod[o.h] : 0), 0) / sum + 1e-6);
  // how high a house is jumping: a wave that leaves the middle on the beat and is at the ends of the street an eighth of a second later
  const wave = (o, t) => JOY.reduce((a, b, i) => a + (i ? .8 : 1) * thud(t, b + .011 * Math.abs(o.k - 11.5), 10, 20), 0);
  // all the while the camera comes a little closer
  const Z = (t, d) => 1 + .05 * P(t, 0, d, E.io2), put = (p, t, d) => { const z = Z(t, d); return { ...p, x: CX + (p.x - CX) * z, y: MY + (p.y - MY) * z, w: p.w * z }; };
  const pose = t => {
    const p = { x: CX, y: WIN.y + WIN.h + 2, w: 122, color: lead.color, glow: .3, rot: 0, state: 'happy' }, beat = Math.abs(Math.sin(t * Math.PI * 2));
    if (t < NUM) { p.look = [clamp(-1 + (t + 1) * .7, -1, 1), -.5]; p.y -= 7 * beat * P(t, 0, .1); } else { p.look = [0, -.9]; p.y -= 12 * beat; squash(p, .2 * thud(t, NUM)); p.arms = [[1, .55, 1.02, true], [-1, -.55, 1.02, true]]; }
    return p;
  };
  const str = fmtInt(total), { x0, xn, row } = around(T.coding, str, PX);
  const moon = (g, x, y) => { glow(g, x, y, 190, WARM, .24); g.fillStyle = '#fff3cf'; for (let j = -7; j < 7; j++) for (let i = -7; i < 7; i++) if (Math.hypot(i + .5, j + .5) < 7.1 && Math.hypot(i + 3.6, j + 2.4) > 6.3) g.fillRect(x + i * 8, y + j * 8, 8.4, 8.4); };
  return {
    id: 'hours', peak: 0.5, enters: ['back'], leaves: ['into'], native: 'into', y: 0, in: { crew: { lead: pose(0) }, item: null }, out: d => ({ crew: { lead: { ...put(pose(d), d, d), arms: [] } }, item: null }),
    claims: [{ say: str, is: all != null ? 'time.hours_all' : 'time.hours' }],
    view: (t, d) => ({ x: 0, y: FL - (MY + (FL - MY) * Z(t, d)) }), window: t => { const z = t > 0 ? Z(t, t) : 1; return { x: CX - WIN.w / 2 * z, y: MY - WIN.h / 2 * z, w: WIN.w * z, h: WIN.h * z }; },
    own: (t, d) => ({ lead: put(pose(t), t, d) }),
    draw(g, t, d, own) {
      const z = Z(t, d), gold = P(t, NUM, NUM + .12), cheer = JOY.reduce((a, b) => a + (t >= b ? Math.exp(-(t - b) * 5) : 0), 0), up = P(t, .45, 1.1, E.out3); if (up > 0) moon(g, 1752, lerp(420, 186, up));
      g.save(); g.translate(CX, MY); g.scale(z, z); g.translate(-CX, -MY);
      for (const o of S) {
        const a = lit(o, t), y = FL - o.tall, hop = 1 + .1 * thud(t, o.on, 14, 20) + .1 * wave(o, t);
        g.save(); g.translate(0, FL); g.scale(1, hop); g.translate(0, -FL); if (a > 0) glow(g, o.x + HW / 2, FL - o.tall * .5, 60 + o.tall * .55, WARM, (.075 + .04 * gold + .1 * Math.min(1, cheer)) * a);
        g.fillStyle = mix('#0b1138', '#1b2768', a); g.fillRect(o.x, y, HW, o.tall + 2); g.fillStyle = mix(mix('#1c2873', '#4a5dcc', a), PAL.gold, .85 * a * gold); g.fillRect(o.x, y, HW, 6);
        for (let f = 0; f < o.n; f++) for (let c = 0; c < 2; c++) { const on = a * o.n > f && hash(o.k, f, c) > .14; g.fillStyle = on ? rgba(mix(WARM, '#fff6d8', gold * (.3 + .7 * Math.min(1, cheer))), .95) : rgba('#8d97d8', .11); g.fillRect(o.x + 8 + c * 19, FL - 22 - f * FLOOR, 12, 14); }
        g.restore();
      }
      // the house in the middle, and what can still be made out of the lamp from here
      g.fillStyle = '#121b52'; g.fillRect(766, 470, 388, FL - 468); g.fillStyle = '#3142a0'; g.fillRect(754, 456, 412, 16); for (let i = 0; i < 6; i++) { g.fillStyle = rgba('#8d97d8', .12); g.fillRect(800 + i * 56, 502, 40, 26); g.fillRect(800 + i * 56, 812, 40, 50); }
      glow(g, CX, MY, 330, WARM, .2); g.fillStyle = '#4053c4'; g.fillRect(WIN.x - 12, WIN.y - 12, WIN.w + 24, WIN.h + 24); g.save(); g.beginPath(); g.rect(WIN.x, WIN.y, WIN.w, WIN.h); g.clip(); g.fillStyle = mix('#0d1440', WARM, .2); g.fillRect(WIN.x, WIN.y, WIN.w, WIN.h);
      // its light comes down in steps, as it did on the desk
      const hx = CX + 74, hy = MY - 34; for (let y = hy + 10; y < WIN.y + WIN.h; y += 7) { const u = (y - hy) / 128, l = Math.round((hx - 16 - 196 * u) / 7) * 7, r = Math.round((hx + 12 + 30 * u) / 7) * 7; g.fillStyle = rgba(WARM, .62 - .3 * u); g.fillRect(l, y, r - l, 7); }
      glow(g, hx, hy + 6, 96, WARM, .75); g.strokeStyle = '#5b6cf0'; g.lineWidth = 6; g.lineJoin = 'miter'; g.beginPath(); g.moveTo(CX + 128, WIN.y + WIN.h); g.lineTo(CX + 140, MY + 6); g.lineTo(hx + 6, hy - 10); g.stroke(); g.fillStyle = '#5b6cf0'; g.fillRect(CX + 104, WIN.y + WIN.h - 8, 48, 8); g.save(); g.translate(hx, hy - 6); g.rotate(.45); g.beginPath(); g.moveTo(-9, -9); g.lineTo(9, -9); g.lineTo(23, 13); g.lineTo(-23, 13); g.fill(); g.fillStyle = '#fff3cf'; g.fillRect(-19, 13, 38, 5); g.restore(); g.restore();
      g.fillStyle = '#6f80ec'; g.fillRect(WIN.x - 26, WIN.y + WIN.h, WIN.w + 52, 14); g.fillStyle = '#26358f'; g.fillRect(WIN.x - 26, WIN.y + WIN.h + 14, WIN.w + 52, 8);
      for (const [h, x] of [[12, S[0].x], [18, S[6].x], [0, S[12].x], [6, S[18].x]]) { const a = P(t, -.1, .15); if (a > 0) { g.fillStyle = rgba('#8d97d8', .8 * a); g.fillRect(x + HW / 2 - 2, FL + 4, 4, 16); say(g, oclock(h), h === 12 ? x : x + HW / 2, FL + 66, 44, { align: h === 12 ? 'left' : 'center', alpha: .62 * a }); } }
      g.restore();
      if (own) act(g, agent, put(pose(t), t, d), t, 1);
      // the words stand still from the start and only the number between them goes up
      const a = P(t, -.3, -.1); if (a > 0) { glance(g, TOPIC, x0, 264, PX, { alpha: a }); glance(g, UNIT, xn + numGrid(str, 30).cols * 6 + 26, 264, PX, { alpha: a }); land(g, Math.max(t, NUM), NUM, t < NUM ? fmtInt(sofar(t)) : str, '', xn, 84, 180, { row, kick: t < NUM ? 0 : .2, alpha: a }); }
      return { bloom: .55, flash: t >= NUM ? .24 * Math.exp(-(t - NUM) * 9) : 0, flashColor: PAL.gold };
    },
    sfx(s, t0, d) {
      for (const o of S) { const pan = (o.x - CX) / 1000; s.tick(t0 + o.on, .45, o.h % 6 === 0); s.pluck(t0 + o.on, PENTA[Math.round(o.q * 8)] + 12, .95 + .015 * o.k, .18, pan); }
      s.stamp(t0 + NUM, 1); s.impact(t0 + NUM, .8); s.sparkle(t0 + NUM + .02, .4, 81); JOY.slice(1).forEach((b, i) => { for (let k = 0; k < 5; k++) for (const q of [-1, 1]) s.pluck(t0 + b + k * .026, [69, 72, 76, 81, 84][k] + (i > 1 ? 12 : 0), .2 + .03 * i, .14, q * (.15 + .18 * k), 0); }); if (by.out === 'into') s.whoosh(t0 + d - .1, 1.1, .8);
    },
  };
}
