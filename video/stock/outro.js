import { W, H, CX, PAL, E, P, lerp, hash, lay, tr, text, typed, wrap, camera, glow, sky, mix, rgba, F, blinkAt, cursorOn, readTime, evenBeats, snug, dotted, measure, HOME } from '/engine/index.js';

/** the last line of a stock film: the address of this skill, or, with --no-invite, only what the film is called */
export const signature = ctx => (ctx.invite ? HOME.join('') : 'Vibe Coding Wrapped' + (ctx.D.window?.year ? ' ' + ctx.D.window.year : ''));
export function signed(g, name, x, y, px, alpha) {
  const f = F.pixel(px), ours = name === HOME.join(''); text(g, name, x, y, { font: f, fill: PAL.gold, alpha, ...(ours ? {} : { maxW: 860 }) });
  if (ours) { g.save(); g.globalAlpha *= alpha; dotted(g, name, x - measure(g, name, f) / 2, y, px, PAL.gold); g.restore(); }
}

// The opening run backwards. Everyone is in one lit window; a yawn goes along the row and they nod off. The view pulls
// back, the city goes to bed one window at a time, the stars come out, and one light stays on for you.
const CELL = 26;                                         // the same pixel as the city in open.js

export function outro(ctx) {
  const { D, lead, say } = ctx, agent = snug(ctx.agent), line = say('outro.line', tr('the light stays on for you.', '灯给你留着。')), name = say('outro.name', signature(ctx));
  const cps = Math.max(tr(22, 7), [...line].length / 1.6), T = { type: 1.1, done: 1.1 + [...line].length / cps }; T.name = T.done + .4;
  const dur = evenBeats(Math.max(6.5, T.done + readTime(line) + readTime(name) + .3));

  // the lead sits in the middle of the bottom row, the others beside it and, when they are many, on floors above
  const all = ctx.agents.length ? ctx.agents : [lead], n = all.length, fit = f => Math.min(lay(290, 260), (lay(660, 740) - (Math.ceil(n / f) - 1) * 14) / Math.ceil(n / f), lay(560, 390) / f / 1.16);
  const floors = [1, 2, 3, 4].reduce((a, f) => (f <= n && fit(f) > fit(a) * 1.15 ? f : a), 1), per = Math.ceil(n / floors);   // as many floors as give them the most room
  const rows = Array.from({ length: floors }, (_, f) => all.slice(f * per, (f + 1) * per).reduce((a, x, i) => (i % 2 ? [...a, x] : [x, ...a]), []));
  const aw = fit(floors), ah = aw * .74, gap = aw * .09, room = ah + aw * .42, tall = floors * room;
  const R = { x: lay(540, 1390), y: lay(1290, 760) + Math.min(lay(70, 90), (tall - room) * .4), w: per * aw + (per - 1) * gap + aw * .5, h: tall }, B = Math.ceil((R.w / 2 + 70) / CELL) * CELL, roof = R.y - R.h - 90;
  const step = Math.min(.5, 1.5 / n), yawnAt = i => .9 + (n - 1 - i) * step + (i ? 0 : .35), comet = dur - 2.4;   // the lead catches the yawn last, and stays up
  const wide = [...line].reduce((a, c) => a + (c > '\u2e80' ? 1 : .5), 0), px = Math.max(46, Math.min(tr(lay(66, 62), 88), 880 / wide));   // longer copy gets smaller, then takes a second row
  const word = lay({ x: 540, y: 440, size: px, name: 545, small: 46 }, { x: 550, y: 300, size: px, name: 400, small: 46 });

  const windows = (g, t, x, top, w, h, seed, depth, skip) => {                      // each has its own bedtime
    for (let r = 0; r < h / CELL - 1; r += 2) for (let c = 0; c < w / CELL - 2; c += 2) {
      const u = hash(seed * 40 + c, r, 20); if (u < .52 || skip?.(x + CELL * (c + 1), top + CELL * (r + 1))) continue;
      const bed = .7 + hash(seed * 40 + c, r, 21) * 3.7, on = 1 - P(t, bed, bed + .12); g.globalAlpha = (.09 + .72 * on) * depth;
      g.fillStyle = on > .5 ? (u > .93 ? PAL.sky : u > .85 ? PAL.pink : PAL.gold) : PAL.line; g.fillRect(x + CELL * (c + 1), top + CELL * (r + 1), CELL * .7, CELL * .7);
    } g.globalAlpha = 1;
  };
  const city = (g, t) => { for (let l = 0; l < 3; l++) {
    const k = lay(8, 15), bw = Math.ceil(W * 1.7 / k / CELL) * CELL, col = mix(PAL.night, PAL.dusk, [.6, .4, .22][l]);
    for (let i = -1; i < k; i++) {
      const x = Math.round((i * bw - W * .35 + l * 60 - t * [2, 5, 9][l]) / 2) * 2, top = Math.round((lay(960, 520) + l * lay(150, 90) + (hash(i, l, 9) - .5) * lay(340, 260)) / CELL) * CELL;
      g.fillStyle = col; g.fillRect(x, top, bw - (l < 2 ? 0 : CELL), H * 1.7 - top); if (hash(i, l, 3) > .55) g.fillRect(x + CELL * 2, top - CELL * 3, 6, CELL * 3);
      windows(g, t, x, top, bw, lay(1000, 640), i + l * 30 + 9, [.4, .65, 1][l]);
    }
  } };

  return {
    id: 'outro', dur, mood: 'end',
    draw(g, t) {
      const back = P(t, .3, 4.4, E.io3), z0 = lay(1.12, 1.4) * Math.min(1.6, lay(860, 900) / R.w), zoom = lerp(z0, 1, back) * (1 + .015 * P(t, 4, dur)), cx = lerp(lay(R.x, Math.max(R.x - 330, R.x + R.w / 2 - (CX - 110) / z0)), CX, back), cy = lerp(R.y - R.h * .55 - lay(180, 40) * (1 - back), H / 2, back), night = P(t, 1, 4.6), breath = 1 + Math.sin(t * 2.2) * .07;
      sky(g, PAL.night, mix(PAL.deep, PAL.violet, .14));
      for (let i = 0; i < 170; i++) { const z = 2 + Math.floor(hash(i * 31, 5) * 3) * 2; g.globalAlpha = (.12 + .88 * night) * (.3 + .6 * hash(i * 17, 9)) * (.6 + .4 * Math.sin(t * (1 + hash(i, 4) * 2) + i)); g.fillStyle = PAL.paper; const x = (i * .7548776662 % 1 * W + t * z) % W, y = i * .569840291 % 1 * H * lay(.6, .68); if (Math.abs(x - word.x) > lay(480, 440) || y < word.y - 70 || y > word.name + 20) g.fillRect(x, y, z, z); } g.globalAlpha = 1;
      const fly = P(t, comet, comet + .8); if (fly > 0 && fly < 1) for (let q = 0; q < 14; q++) { g.globalAlpha = (1 - q / 14) * Math.sin(fly * Math.PI); g.fillStyle = PAL.paper; const u = fly * 1.1 - q * .018; g.fillRect(lay(980, 1820) - u * lay(760, 900), lay(610, 90) + u * lay(170, 230), 12 - q * .7, 12 - q * .7); } g.globalAlpha = 1;
      camera(g, cx, cy, zoom, 0, () => {
        city(g, t);
        glow(g, R.x, R.y - R.h / 2, R.w * lay(1.05, 1.15) * breath, PAL.gold, .26); glow(g, R.x, R.y - R.h / 2, R.w * .8, lead.color, .14);
        const x0 = R.x - B; g.fillStyle = PAL.ink; g.fillRect(x0, roof, B * 2, H * 1.7 - roof); g.fillStyle = mix(PAL.dusk, PAL.night, .35); g.fillRect(x0 - 14, roof - 16, B * 2 + 28, 26); for (const [dx, w, h] of [[52, 78, 64], [60, 62, 78]]) g.fillRect(x0 + dx, roof - 16 - h - 18, w, h); g.fillRect(x0 + 58, roof - 40, 8, 26); g.fillRect(x0 + 116, roof - 40, 8, 26);
        windows(g, t, x0, R.y + CELL * 3, B * 2, lay(760, 420), 5, .8);
        g.fillStyle = mix(PAL.dusk, PAL.night, .1); g.fillRect(R.x - R.w / 2 - 16, R.y - R.h - 16, R.w + 32, R.h + 32);
        rows.forEach((row, f) => {                      // the room is a deep amber, so that every colour of agent stands out in it
          const y = R.y - f * room, wall = g.createLinearGradient(0, y - room, 0, y); wall.addColorStop(0, mix(PAL.gold, PAL.night, .7)); wall.addColorStop(1, mix(PAL.gold, PAL.night, .36)); g.fillStyle = wall; g.fillRect(R.x - R.w / 2, y - room, R.w, room);
          if (f) { g.fillStyle = mix(PAL.dusk, PAL.night, .1); g.fillRect(R.x - R.w / 2, y, R.w, 14); }
          row.forEach((a, j) => {
            const i = all.indexOf(a), d = t - yawnAt(i), yawn = d > 0 && d < .75 ? Math.sin(d / .75 * Math.PI) : 0, asleep = i > 0 && d >= .75, up = t > comet && t < comet + 1, smile = i ? t < .75 : t < .75 || t > T.name - .2 && !up;
            const sq = asleep ? .965 + Math.sin(t * 2.2 + i) * .018 : 1 + yawn * .12 + Math.sin(t * 2.4 + i) * .006 + (i || !up ? 0 : .03), x = R.x + (j - (row.length - 1) / 2) * (aw + gap);
            agent(g, { x, y, w: aw, color: a.color, state: asleep ? 'sleep' : yawn > .25 ? 'wow' : smile ? 'happy' : 'idle', blink: yawn > .25 ? 1 : !i && d > .75 && d < 1.15 ? .5 : blinkAt(t, i + 6), sy: sq, sx: 2 - sq,
              look: i || d < 1.15 ? [0, 0] : up ? [lerp(.9, -.9, fly), -1] : n > 1 ? [Math.sin((d - 1.15) * 3.4), .3] : [0, -.9], mouth: 1, glow: .22 });
          });
        });
        g.fillStyle = mix(PAL.dusk, PAL.paper, .16); g.fillRect(R.x - R.w / 2 - 40, R.y, R.w + 80, 20);
        const spill = g.createLinearGradient(0, R.y + 20, 0, R.y + 330); spill.addColorStop(0, rgba(PAL.gold, .34 * breath)); spill.addColorStop(1, rgba(PAL.gold, 0)); g.fillStyle = spill;                   // its light falls down the wall
        g.beginPath(); g.moveTo(R.x - R.w / 2, R.y + 20); g.lineTo(R.x + R.w / 2, R.y + 20); g.lineTo(R.x + B, R.y + 330); g.lineTo(R.x - B, R.y + 330); g.fill();
      });
      let r, at = T.type, y; const said = wrap(g, line, F.pixel(word.size), 890);
      said.forEach((row, i) => { if (i && t < at) return; y = word.y - (said.length - 1 - i) * word.size * 1.3; r = typed(g, row, word.x, y, t, at, cps, { font: F.pixel(word.size) }); at = r.end; }); const cur = t > T.type && t < T.done || cursorOn(t);
      if (cur && t > .6) { g.fillStyle = lead.color; g.fillRect(r.x + 10, y - word.size * .74, word.size * .46, word.size * .86); glow(g, r.x + 26, y - word.size * .3, word.size * 2, lead.color, .3); }
      if (t > T.name) signed(g, name, word.x, word.name, word.small, P(t, T.name, T.name + .4));
      return { bloom: .6 };
    },
    sfx(s, t0) {
      [...line].forEach((_, i) => s.key(t0 + T.type + i / cps, .6, 0, i)); for (let k = 0; k < 12; k++) s.tick(t0 + .8 + hash(k, 21) * 3.5, .35); s.sparkle(t0 + T.name, .45, 81);
    },
  };
}
