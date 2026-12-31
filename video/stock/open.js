import { W, H, WIDE, CX, PAL, E, P, clamp, lerp, hash, lay, tr, text, typed, camera, glow, sky, stars, mix, F, fmtInt, bigNumber, blinkAt, cursorOn, readTime, beats, evenBeats } from '/engine/index.js';

// A cursor blinks in the dark and types one line. Pull back: the cursor is the mouth of an agent, looking out of a lit
// window. Pull back again: it is the one window awake in a city at night, and the days you spent together land beside it.
const CELL = 26;                                         // one pixel of the city

export function open(ctx) {
  const { D, lead, agent, say } = ctx, year = D.window?.year, days = D.span?.active_days;
  const first = say('open.line', year ? tr(`your ${year}.`, `你的 ${year}。`) : tr('how it all began.', '一切是这样开始的。'));
  const claim = say('open.claim', tr('and you never coded alone.', '你从来不是一个人写代码。'));
  // the camera leaves once the first line has been read, however long it is
  const type = .4, back1 = beats(Math.max(2.3, type + [...first].length / 14 + readTime(first))), T = { type, back1, back2: back1 + 1.3, number: back1 + 2.5, line: back1 + 3.4 };
  const win = lay({ x: 540, y: 1180, w: 230 }, { x: 1360, y: 700, w: 210 });
  const num = lay({ x: 540, y: 560, h: 270, line: 720, unit: 640 }, { x: 560, y: 480, h: 270, line: 700, unit: 590 });
  const unit = say('open.unit', days === 1 ? tr('day together', '天，你们在一起') : tr('days together', '天，你们在一起'));
  const dur = evenBeats(Math.max(8, T.number + .3 + readTime(days && fmtInt(days), days && unit, claim) + .5));

  const city = (g, t, vis) => { if (vis <= 0) return;                               // every window dark but a few; the agent's own is drawn on top
    for (let layer = 0; layer < 3; layer++) {
      const depth = [.35, .6, 1][layer], col = mix(PAL.night, PAL.dusk, [.75, .5, .28][layer]), n = lay(9, 16), bw = Math.ceil(W * 1.7 / n / CELL) * CELL, drift = (t - T.back2) * [5, 10, 18][layer];
      for (let i = -2; i < n; i++) {
        const x = Math.round((i * bw - W * .35 - drift) / 2) * 2, top = Math.round((lay(880, 420) + layer * lay(150, 110) + (hash(i, layer, 9) - .5) * lay(420, 300)) / CELL) * CELL;
        g.globalAlpha = vis; g.fillStyle = col; g.fillRect(x, top, bw - (layer < 2 ? 0 : CELL), H * 1.6 - top);
        if (hash(i, layer, 3) > .6) g.fillRect(x + CELL * 2, top - CELL * 3, 6, CELL * 3);
        for (let r = 0; r < 34; r++) for (let c = 0; c < bw / CELL - 2; c++) {
          const h = hash(i * 40 + c, r, layer + 20); if ((r % 2) || (c % 2) || h < .86) continue;
          const on = Math.sin(t * .5 + h * 90) > -.3; g.globalAlpha = (on ? .75 : .12) * depth * vis; g.fillStyle = h > .97 ? PAL.sky : h > .93 ? PAL.pink : PAL.gold;
          g.fillRect(x + CELL * (c + 1), top + CELL * (r + 1), CELL * .7, CELL * .7);
        }
        g.globalAlpha = 1;
      }
    }
  };

  return {
    id: 'open', dur, mood: 'still', cues: [{ at: T.back1, kind: 'hit' }, { at: T.number, kind: 'hit' }],
    draw(g, t) {
      const mouth = { x: win.x, y: win.y - win.w * .74 * .33 }, k1 = P(t, T.back1, T.back1 + 1.1, E.io5), k2 = P(t, T.back2, T.back2 + 1.7, E.io5);
      const zoom = lerp(lerp(9, 2.7, k1), 1, k2) * (1 + .02 * P(t, 5, dur)), cx = lerp(mouth.x + lay(28, 60) * (1 - k1), CX, k2), cy = lerp(mouth.y, H / 2, k2);
      sky(g, PAL.night, mix(PAL.night, mix(PAL.deep, PAL.violet, .18), k1)); stars(g, t, { alpha: k1, y1: H * .6, dx: t * 6 });
      camera(g, cx, cy, zoom, 0, () => {
        city(g, t, clamp(k1 * 1.5));
        const f = win.w * .16, h = win.w * .74;                   // the window it lives in
        if (k1 > 0) { g.globalAlpha = clamp(k1 * 2); g.fillStyle = PAL.ink; g.fillRect(win.x - win.w / 2 - f, win.y - h - f, win.w + f * 2, h + f * 2); g.fillStyle = mix(PAL.dusk, PAL.night, .3); g.fillRect(win.x - win.w / 2 - f * 1.5, win.y + f, win.w + f * 3, f * .7); g.globalAlpha = 1; }
        glow(g, win.x, win.y - h / 2, win.w * 2.4, lead.color, .32 * k1);
        if (k1 > 0) agent(g, { x: win.x, y: win.y, w: win.w, color: lead.color, alpha: clamp(k1 * 3), state: t > T.number + .2 && t < T.number + 1.6 ? 'happy' : 'idle', look: [k2 * lay(0, -.9), -k2 * lay(.9, .2)], blink: blinkAt(t, 3), mouth: cursorOn(t), glow: .5 });
      });
      if (k1 < 1) {                                             // the prompt: drawn on the frame, so its pixels stay sharp
        const a = 1 - P(t, T.back1, T.back1 + .25), size = lay(84, 108), y = H / 2 + size * .3, r = typed(g, first, CX, y, t, T.type, 14, { font: F.pixel(size), alpha: a, maxW: 0 });
        if (cursorOn(t * 1.4) || (t > T.type && !r.done)) { g.globalAlpha = a; g.fillStyle = lead.color; g.fillRect(r.x + 12, y - size * .74, size * .5, size * .86); glow(g, r.x + 30, y - size * .3, size * 2.4, lead.color, .35 * a); g.globalAlpha = 1; }
      }
      if (days && t > T.number) {
        const n = bigNumber(g, fmtInt(days), num.x, num.y, num.h, t, T.number, { sc: lead.color, sh: 'solid', maxW: lay(860, 860) });
        text(g, unit, num.x, num.unit, { font: F.pixel(lay(60, 60)), alpha: P(t, n.end, n.end + .2), fill: PAL.gold });
      }
      if (t > T.line) text(g, claim, num.x, num.line + lay(20, 10), { font: F.pixel(lay(48, 48)), alpha: P(t, T.line, T.line + .3), maxW: lay(840, 860) });
      return { flash: t >= T.number && t < T.number + .2 ? .2 * (1 - (t - T.number) / .2) : 0, flashColor: lead.color, bloom: .6 };
    },
    sfx(s, t0) { [...first].forEach((_, i) => s.key(t0 + T.type + i / 14, .8, 0, i)); s.whoosh(t0 + T.back1, .9, .7); s.whoosh(t0 + T.back2, 1.4, .6, true); s.sparkle(t0 + T.number + .1, .6, 84); },
  };
}
