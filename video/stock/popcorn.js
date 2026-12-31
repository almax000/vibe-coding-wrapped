import { W, H, WIDE, CX, PAL, E, P, clamp, lerp, hash, lay, tr, text, camera, shake, glow, mix, rgba, F, fmtInt, numGrid, numDraw, note, blinkAt, cursorOn, readTime, beats, evenBeats, toBar } from '/engine/index.js';
import { RED, CREAM, GOLD, inside, bulb } from './circus.js';

// Every token is a kernel. One pops, then another, then the machine cannot stop, and everybody is up to the eyes in it.

// four puffs, nine cells wide: # white, + shade, o the gold of the kernel. Turned and shaded once, then stamped by the thousand
const PUFF = ['..###.##.|.####.###|####+####|###+#####|.##oo+##.|####o####|###+.###.|.##...#..', '.##...##.|####.####|####+###.|.##+oo##.|..#+o####|.####+###|.###.###.|..#......', '...###...|.##+###..|####+###.|###oo####|.##o+####|####.###.|####..#..|.##......', '..##.....|.####.##.|.###+####|####o+###|###+oo##.|.##.#####|....####.|.....##..'].map(s => s.split('|'));
const C = 5; let sheet = null;
const puffs = () => {
  if (sheet) return sheet; sheet = [];
  for (const R of PUFF) for (let r = 0; r < 4; r++) for (const tone of [0, .22, .46]) {
    const c = document.createElement('canvas'); c.width = c.height = 11 * C; const x = c.getContext('2d'); x.translate(c.width / 2, c.height / 2); x.rotate(r * Math.PI / 2);
    R.forEach((row, j) => [...row].forEach((q, k) => { if (q === '.') return; x.fillStyle = mix(q === 'o' ? GOLD : q === '+' ? '#f0c987' : '#fff4dc', '#7a3f2a', tone); x.fillRect((k - 4.5) * C, (j - 4) * C, C, C); }));
    sheet.push(c);
  }
  return sheet;
};
const puff = (g, n, x, y, s, shade = 0, rot = 0) => { const im = puffs()[(n % 16) * 3 + shade], w = im.width * s; if (!rot) return g.drawImage(im, x - w / 2, y - w / 2, w, w); g.save(); g.translate(x, y); g.rotate(rot); g.drawImage(im, -w / 2, -w / 2, w, w); g.restore(); };

/** a number as large as w by h allows: in one row, and from a billion up in two, with the same groups of three in both */
const rowsOf = (s, w, h, gap) => {
  const parts = s.split(/(?<=,)/), fit = rows => { const G = rows.map(r => numGrid(r + ' ', 18)), wide = G.map((q, i) => q.starts[rows[i].length]); return { rows, G, wide, u: Math.floor(Math.min(w / Math.max(...wide), (h - gap * (rows.length - 1)) / rows.length / 18)) }; };
  const cut = Math.floor(parts.length / 2);
  return fit(parts.length > 3 ? [parts.slice(0, cut).join(''), parts.slice(cut).join('')] : [s]);
};

export function popcorn(ctx) {
  const { D, agents, agent, lead, say, have, t0 = 0 } = ctx, total = have('tokens') ? D.tokens?.total : 0;
  if (!(total > 0)) return null;
  const rule = say('popcorn.rule', tr('one token, one kernel.', '一个 token，爆一颗。')), unit = say('popcorn.unit', tr('tokens, every one popped', 'token，全爆开了')), ask = say('popcorn.ask', tr('who ordered the large?', '谁点的大份？'));
  const crew = agents.length ? agents.slice(0, 5) : [lead], n = crew.length, full = fmtInt(total);
  const FL = lay(1540, 1000), M = lay({ x: 540, w: 400, h: 540 }, { x: 1360, w: 400, h: 540 }), X = lay(CX, 480), GAP = lay(38, 32), Q = rowsOf(full, lay(930, 760), lay(330, 270), GAP), rowH = Q.u * 18, y0 = Q.rows.length > 1 ? lay(372, 196) : lay(410, 236), yEnd = y0 + Q.rows.length * rowH + (Q.rows.length - 1) * GAP, wide = Math.max(...Q.wide) * Q.u, right = Math.round(X + wide / 2);
  // it goes off on the first beat of a bar, a bar later the number lands, and all kernels before that keep to the beat too
  const go = toBar(3, t0), num = go + 2, land = i => num + i * .25, Tu = land(Q.rows.length - 1) + .25, Ta = beats(Tu + readTime(full, unit)), dur = evenBeats(Ta + readTime(ask) + 1.2);
  const first = [3, 2.5, 2, 1.5, 1, .75, .5, .375, .25, .125].map(k => go - k).filter(a => a >= .5);
  const top = lay(1270, 735), level = t => lerp(FL + 90, top, P(t, go + .1, num + .8, E.io3)), hill = (x, t) => -Math.max(0, 1 - Math.abs(x - M.x) / lay(420, 520)) * lay(70, 60) * P(t, go, num) + Math.sin(x * .011) * 16 + Math.sin(x * .031) * 9;
  const seat = i => { const k = [2, 1, 3, 0, 4][i] / 2 - 1; return [M.x + k * lay(400, 440), lay(200, 190) * (i ? .92 : 1.15)]; };                  // the lead in the middle
  const tall = agent.tall ?? .74, eyes = agent.eyes ?? .26;                                              // how high the body is, and its eyes, as a share of its width
  return {
    id: 'popcorn', dur, mood: 'drive', uses: ['tokens.total'], cues: [{ at: go, kind: 'drop' }, { at: num, kind: 'hit' }],
    draw(g, t) {
      const [ax, ay] = shake(t, go, 18), [bx, by] = shake(t, num, 12), run = P(t, go, go + .3), y = level(t);
      camera(g, CX + ax + bx, H / 2 + ay + by, 1, 0, () => {
        inside(g, t, M.x, FL, 560);
        // the machine: a red cart, a glass box with a kettle in it, and a lid that no longer shuts
        const jig = Math.sin(t * 60) * 4 * run, mx = M.x - M.w / 2 + jig, my = FL - M.h;
        glow(g, M.x, my + 170, 420, GOLD, .45 + .25 * run);
        g.fillStyle = mix(RED, PAL.night, .12); g.fillRect(mx, my + 330, M.w, M.h - 330);
        g.fillStyle = mix(RED, PAL.night, .35); for (let i = 0; i < 4; i++) g.fillRect(mx + 30 + i * 92, my + 360, 62, M.h - 400);
        g.fillStyle = GOLD; g.fillRect(mx - 12, my + 318, M.w + 24, 18);
        g.fillStyle = rgba('#ffcf70', .28); g.fillRect(mx + 14, my + 70, M.w - 28, 250);
        const inn = P(t, first[0], go) * .3 + run * .7;
        for (let j = 0; j < 7; j++) for (let i = 0; i < 9; i++) if (j < inn * 7.4) puff(g, i * 7 + j * 3, mx + 42 + i * (M.w - 84) / 8 + (hash(i, j) - .5) * 20, my + 300 - j * 34, .85, j % 2);
        g.fillStyle = mix('#8a8fa8', PAL.night, .25); g.fillRect(M.x - 70 + jig, my + 120, 140, 74); g.fillRect(M.x - 88 + jig, my + 108, 176, 16); g.fillRect(M.x - 5 + jig, my + 60, 10, 56);
        g.fillStyle = GOLD; for (const x of [mx, mx + M.w - 16]) g.fillRect(x, my + 58, 16, 268);
        const knock = first.reduce((a, b) => (t >= b ? Math.max(a, Math.exp(-(t - b) * 14)) : a), 0) * (1 - run);                                     // every kernel lifts the lid a little
        g.save(); g.translate(mx + 6, my + 58); g.rotate(-.05 * knock - .42 * run - .1 * Math.sin(t * 22) * run); g.fillStyle = mix(RED, PAL.night, .05); g.fillRect(-20, -52, M.w + 28, 52); g.fillStyle = CREAM; for (let i = 0; i < 5; i++) g.fillRect(6 + i * 82, -52, 40, 52); g.restore();
        for (let i = 0; i < 8; i++) bulb(g, mx + 24 + i * (M.w - 48) / 7, my + 327, 8, .4 + .6 * (Math.floor(t * 8 + i) % 2));
        first.forEach((a, i) => { const d = t - a, k = i % 2 ? 1 : -1; if (d > 0 && d < 1) puff(g, i * 5, M.x + k * (90 + i * 26) * d * 1.6, my + 40 - 700 * d + 950 * d * d, 1.25, 0, d * 7 * k + .01); });
        // and then all of them
        if (t > go) for (let i = 0; i < 190; i++) {
          const per = .9 + hash(i, 1) * .7, b = go + hash(i, 2) * per * .5; if (t < b) continue;
          const k = Math.floor((t - b) / per), d = (t - b) - k * per, px = M.x + (hash(i, k + 3) - .5) * lay(1150, 1400) * d, py = my + 60 - (900 + hash(i, k + 9) * lay(600, 420)) * d + 1250 * d * d;
          if (py < y + 60) puff(g, i + k, px, py, .8 + hash(i, 5) * .7, 0, d * 6 * (hash(i, 6) - .5) + .01);
        }
        // darker behind the words, but not over the heap
        const b = lerp(.78, .93, P(t, num - .4, num)), v = WIDE ? g.createLinearGradient(0, 0, 1040, 0) : g.createLinearGradient(0, 0, 0, yEnd + 390); v.addColorStop(0, rgba(PAL.night, b)); v.addColorStop(lay(lerp(.3, .86, P(t, num - .4, num)), .76), rgba(PAL.night, b * .9)); v.addColorStop(1, rgba(PAL.night, 0)); g.fillStyle = v; g.fillRect(-60, -60, lay(W + 120, 1100), lay(yEnd + 450, H + 120));
        const heap = (dy, shade, s, seed) => {
          for (let j = 0; j < 40; j++) { const base = y + dy + j * 27; if (base > H + 60) break;
            for (let i = -1; i <= W / 34 + 1; i++) { const x = i * 34 + (j % 2) * 17 + (hash(i, j, seed) - .5) * 16, yy = base + hill(x, t) + (hash(i, j + 50, seed) - .5) * 14; if (yy < H + 40) puff(g, Math.floor(hash(i, j, seed + 1) * 16), x, yy, s, Math.min(2, shade + (hash(i, j, seed + 2) > .72 ? 1 : 0))); } }
        };
        if (t > go) { g.fillStyle = mix('#e9b872', PAL.night, .25); g.beginPath(); g.moveTo(-60, H + 60); for (let x = -60; x <= W + 60; x += 30) g.lineTo(x, y + 12 + hill(x, t)); g.lineTo(W + 60, H + 60); g.fill(); heap(-26, 1, .95, 7); }
        for (let i = n - 1; i >= 0; i--) {
          const c = crew[i], [x, w] = seat(i), up = Math.min(FL + 10, y + hill(x, t) + w * eyes - 24 + Math.sin(t * 2.4 + i) * 6), asked = t > Ta;
          // who did? Everybody looks at the lead, and the lead looks at the ceiling
          const look = asked ? (i ? [x < M.x ? .9 : -.9, 0] : n > 1 ? [t < Ta + .5 ? 0 : .5, t < Ta + .5 ? 0 : -1] : [0, 0]) : [clamp((M.x - x) / 300, -1, 1) * .7, t < first[0] ? -.3 : -1];
          agent(g, { x, y: up, w, color: c.color, state: t > go - .1 && !asked ? 'wow' : 'idle', look, blink: blinkAt(t, i), mouth: cursorOn(t, i), rot: t > go ? Math.sin(t * 1.9 + i * 2) * .05 : 0, glow: .4 });
          if (t > land(0) - .5 + i * .125) puff(g, i * 3, x + w * .08, up - w * tall - 6, .9, 0, .3 * i + .01);                                      // one on every head
        }
        if (t > go) { heap(6, 0, 1.05, 21); const deep = g.createLinearGradient(0, y + 20, 0, H + 40); deep.addColorStop(0, rgba('#3a1c2e', 0)); deep.addColorStop(.35, rgba('#3a1c2e', .42)); deep.addColorStop(1, rgba(PAL.night, .86)); g.fillStyle = deep; g.fillRect(-60, y + 20, W + 120, H); }   // the deeper, the darker
      });
      text(g, rule, X, lay(314, 146), { font: F.pixel(lay(62, 54)), alpha: P(t, .3, .55), maxW: lay(900, 760) });
      Q.rows.forEach((r, i) => { const d = t - land(i); if (d >= 0) numDraw(g, Q.G[i], right - Q.wide[i] * Q.u, y0 + i * (rowH + GAP) - Math.round((1 - P(d, 0, .12, E.in2)) * 90), Q.u, { c: PAL.paper, sh: 'check', sc: RED, alpha: clamp(d / .06), show: k => ({ on: k < r.length, dy: 0 }) }); });
      if (t >= land(Q.rows.length - 1) + .12) note(g, full, right - wide, yEnd, wide, yEnd - y0);
      text(g, unit, X, yEnd + lay(92, 78), { font: F.pixel(lay(56, 48)), alpha: P(t, Tu, Tu + .2), maxW: lay(860, 760) });
      text(g, ask, X, yEnd + lay(228, 196), { font: F.pixel(lay(92, 84)), fill: GOLD, alpha: P(t, Ta, Ta + .12), maxW: lay(800, 740), shadow: PAL.night, sx: 6, sy: 6 });
      return { bloom: .4 };
    },
    sfx(s, at) {
      first.forEach((a, i) => s.pop(at + a, 67 + [0, 2, 4, 7, 9][i % 5], .5 + i * .04)); s.riser(at + go - 1, at + go, .5); s.impact(at + go, 1);
      for (let k = 0; k < 16; k++) s.pop(at + go + .125 * (k + 1), 72 + [0, 7, 4, 9, 2][k % 5], .34, (k % 3 - 1) * .5);
      Q.rows.forEach((_, i) => s.stamp(at + land(i), .9)); s.pop(at + Tu, 76, .5); s.pop(at + Ta, 79, .7); s.pop(at + Ta + .125, 84, .6);
    },
  };
}
