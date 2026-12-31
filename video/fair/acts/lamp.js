// One desk, one lamp. How long everybody was there has just been seen, day by day, so nothing is counted here and nobody is kept waiting: they come down on the
// desk, the light goes on, and there it is. The one that was there for the most days bounces off the desk and stands in front of the others, whose days stay over their heads.
import { CX, PAL, E, P, clamp, lerp, hash, mix, rgba, glow, fmtInt, numGrid, company } from '/engine/index.js';
import { FL, S16, act, around, bump, glance, land, say, sparks, squash, thud } from '../base.js';
import { T as WORDS, counted } from '../words.js';

const DT = 772, BW = 132, BH = 98, LANDED = .5, STAGE = { x: CX, y: FL + 6, w: 236 }, [TOPIC, UNIT] = WORDS.longest, WARM = '#ffd98a', PX = 88;

export function lamp(ctx) {
  const { D, agent, by } = ctx, { list, order, star, lead } = company(D), N = list.length; if (N < 2) return null;
  const rest = list.map((_, i) => i).filter(i => i !== star), T = i => rest.indexOf(i) * S16 / 2;          // one after the other, from left to right, inside one beat
  const gap = Math.min(186, 1490 / (N - 1)), seat = i => ({ x: CX + (i - (N - 1) / 2) * gap, y: DT + 4, w: BW, color: list[i].color, state: 'happy' }), key = i => (i === lead ? 'lead' : list[i].id);
  // the lamp shines on all of them, all the time; its arm goes up between two of the names. When the one comes down, light falls over the edge of the desk and onto the floor
  const L = seat(0).x - 118, R = seat(N - 1).x + 118, down = t => P(t, 0, LANDED, E.io3), head = t => ({ x: CX + 440 + 8 * Math.sin(t * .9), y: 452 });
  const power = t => (t < 0 ? 0 : 1);
  const pose = (i, t) => {
    const p = { ...seat(i), look: [clamp((STAGE.x - seat(i).x) / 420, -1, 1), .5], glow: .34 }, beat = Math.abs(Math.sin(t * Math.PI * 2)); squash(p, .2 * thud(t, 0)); p.dim = t < 0 ? 1 : 0;
    if (i !== star) { if (t >= 0) p.y -= t < .24 ? 26 * bump(t / .24) : 18 * bump((((t * 2 + i * .21) % 1) + 1) % 1 / .7) * P(t, LANDED, LANDED + .2); return p; }
    if (t >= 0) { const v = P(t, 0, LANDED); p.x = lerp(p.x, STAGE.x, v); p.y = lerp(DT + 4, STAGE.y, v * v) - 230 * bump(v) * (1 - .25 * v); p.w = lerp(BW, STAGE.w, v); p.rot = Math.PI * 2 * E.io3(v); p.look = [0, -.3]; p.glow = .6; if (v >= 1) { p.rot = 0; p.y -= 34 * beat * (1 - P(t, 2.4, 2.6)) * (t > 1 ? 1 : 0); squash(p, .26 * thud(t, LANDED, 11, 20)); } }
    return p;
  };
  const beam = (g, h, l, r, b, y0, y1, a) => { for (let y = Math.floor(y0 / 12) * 12; y < y1; y += 12) { const u = clamp((y - h.y) / (b - h.y)), x0 = Math.round(lerp(h.x - 46, l, u) / 12) * 12, x1 = Math.round(lerp(h.x + 46, r, u) / 12) * 12; g.fillStyle = rgba(WARM, a * (.3 - .17 * u)); g.fillRect(x0, y, x1 - x0, 12); } };
  const stand = (g, h, on) => {
    const B = [CX, DT - 8], H = [h.x, h.y - 34], A = 292, d = Math.min(A * 2 - 4, Math.hypot(H[0] - B[0], H[1] - B[1])), mx = (B[0] + H[0]) / 2, my = (B[1] + H[1]) / 2, o = Math.sqrt(A * A - d * d / 4), nx = (H[1] - B[1]) / d, ny = -(H[0] - B[0]) / d, K = [mx - nx * o, my - ny * o];
    g.fillStyle = '#18225e'; g.fillRect(B[0] - 70, DT - 16, 140, 16); g.strokeStyle = '#4053c4'; g.lineWidth = 14; g.lineJoin = 'miter'; g.beginPath(); g.moveTo(...B); g.lineTo(...K); g.lineTo(...H); g.stroke(); g.fillStyle = '#8d9bff'; for (const [x, y] of [K, H]) g.fillRect(x - 11, y - 11, 22, 22);
    const a = Math.atan2(DT - h.y, CX - h.x) - Math.PI / 2; g.save(); g.translate(h.x, h.y - 30); g.rotate(a); g.fillStyle = '#5b6cf0'; g.beginPath(); g.moveTo(-30, -26); g.lineTo(30, -26); g.lineTo(74, 40); g.lineTo(-74, 40); g.fill(); g.fillStyle = '#8d9bff'; g.fillRect(-30, -26, 60, 9); g.fillStyle = on > .1 ? mix('#5b6cf0', '#fff3cf', on) : '#2a3380'; g.fillRect(-60, 40, 120, 12); g.restore(); if (on > .1) glow(g, h.x, h.y + 20, 210, WARM, .5 * on);
  };
  const str = fmtInt(list[star].stayed), side = counted(+str, UNIT), { x0, xn, row } = around([TOPIC, side], str, PX), ix = i => (D.tools || []).indexOf(list[i]);
  return {
    id: 'lamp', peak: 0, enters: ['along'], leaves: ['back', 'along', 'up'], native: 'back', y: 0, in: { crew: Object.fromEntries(order.map(i => [key(i), seat(i)])), item: null }, out: d => ({ crew: { lead: { ...pose(lead, d), state: 'happy' } }, item: null }), claims: [star, ...rest].map(i => ({ say: fmtInt(list[i].stayed), is: `tools.${ix(i)}.stayed` })),
    own: t => ({ lead: pose(lead, t), item: null }),
    draw(g, t, d, own) {
      const on = power(t), h = head(t), v = down(t), dusk = P(t, -.75, -.15) * lerp(.5, .3, v);
      g.fillStyle = rgba('#05060f', dusk); g.fillRect(-4000, -3000, 9000, 7000);
      if (on) beam(g, h, L, R, DT, h.y + 24, DT, on);
      stand(g, h, on);
      g.fillStyle = '#18225e'; for (const x of [230, 1690]) g.fillRect(x - 14, DT, 28, FL - DT); g.fillStyle = mix('#4053c4', PAL.night, .25 + .4 * (1 - on)); g.fillRect(130, DT, 1660, 22); g.fillStyle = mix('#6f80ec', PAL.night, .3 + .4 * (1 - on)); g.fillRect(130, DT, 1660, 6); if (on) { g.fillStyle = rgba(WARM, .8 * on); g.fillRect(L, DT, R - L, 6); }
      for (const i of rest) if (own || (t > 1 && i !== lead)) act(g, agent, { ...pose(i, t), arms: t >= 0 ? [[1, .56, .84 + .06 * bump((t * 2 + i * .3) % 1), true], [-1, -.56, .84 + .06 * bump((t * 2 + i * .3 + .5) % 1), true]] : [] }, t, i * 5 + 2);
      if (on && v > 0) { const w = 300 * v; for (let y = DT + 22; y < FL; y += 12) { const u = (y - DT) / (FL - DT); g.fillStyle = rgba(WARM, .15 * v * (1 - .5 * u)); g.fillRect(Math.round((STAGE.x - w * (.7 + .3 * u)) / 12) * 12, y, Math.round(w * (1.4 + .6 * u) / 12) * 12, 12); } g.fillStyle = rgba(WARM, .6 * v); g.fillRect(STAGE.x - w, FL, w * 2, 6); glow(g, STAGE.x, FL - 90, 330, WARM, .28 * v); }
      // everybody else's days stand over its head
      if (t >= 0) for (const i of rest) {
        const q = t - T(i), x = seat(i).x, top = DT - BH - 52, z = 1 + .35 * Math.exp(-q * 11); if (q < 0) continue;
        glance(g, list[i].name, x, top - 64, list[i].name.length > 9 ? 30 : 36, { align: 'center', fill: mix(list[i].color, PAL.paper, .3) }); glance(g, fmtInt(list[i].stayed), x, top, 60, { align: 'center', zoom: z }); sparks(g, x, top - 22, q, .4, 14, 110, 70, list[i].color, 12);
      }
      if (own || (t > 1 && star !== lead)) { const p = pose(star, t), dn = P(t, 2.3, 2.55, E.io3), hand = q => lerp(t < LANDED ? 1.05 : .9 + .08 * bump((t * 2 + q) % 1), .34, dn); act(g, agent, { ...p, arms: t >= 0 && dn < 1 ? [[1, .5, hand(0), true], [-1, -.5, hand(.5), true]] : [] }, t, 1); }
      // it comes down as one thing: what is counted, the number, its unit, and under them whose it is
      if (t >= 0) { const z = 1 + .22 * Math.exp(-t * 12); g.save(); g.translate(CX, 250); g.scale(z, z); g.translate(-CX, -250); glance(g, TOPIC, x0, 264, PX); land(g, t, 0, str, '', xn, 84, 180, { row, kick: 0 }); glance(g, side, xn + numGrid(str, 30).cols * 6 + 26, 264, PX); say(g, list[star].name, CX, 416, 108, { align: 'center', fill: list[star].color }); g.restore(); sparks(g, CX, 200, t, .8, 34, 820, 260, PAL.gold, 20); }
      if (t >= LANDED) sparks(g, STAGE.x, FL, t - LANDED, .4, 14, 230, 90, WARM, 13, 0, Math.PI);
      return { bloom: .5, flash: t >= 0 ? .34 * Math.exp(-t * 8) : 0, flashColor: PAL.gold };
    },
    sfx(s, t0, d) {
      const UP = [57, 60, 64, 67, 69, 72, 76, 79, 81]; s.tick(t0, 1.4, true); s.key(t0 + .02, 1, 0, 40); rest.forEach((i, k) => s.pluck(t0 + T(i), UP[k] + 12, .5, .3, (seat(i).x - CX) / 900));
      s.stamp(t0, 1.2); s.impact(t0, 1); s.sparkle(t0 + .03, .7, 84); s.whoosh(t0 + .02, .45, .5, true); s.stamp(t0 + LANDED, .7); if (by.out === 'back') s.whoosh(t0 + d, 1, .6, true);
    },
  };
}
