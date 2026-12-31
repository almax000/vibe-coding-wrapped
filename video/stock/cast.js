import { W, H, CX, WIDE, PAL, E, P, clamp, lerp, hash, lay, tr, text, camera, glow, sky, mix, rgba, F, fmtInt, fmtDate, numGrid, numDraw, blinkAt, cursorOn, readTime, evenBeats, toBar, shake, BEAT, snug, company } from '/engine/index.js';

// Who stayed the longest. Everybody comes on at once, each on a lane of its own, and they run through the whole time side by
// side: a lane lights up on the days its agent was really used, so what overlapped is there to see. Then the lanes turn into
// treadmills and all the days climb together from zero, from the first day of each to its last. One after another stops and shows its number; the last one runs on
// alone, the drums hold their breath, and on the first beat of the next bar its number comes down whole. Until then nothing
// on screen says how many it will be.
const RED = '#d9374f', day = iso => Date.parse(iso + 'T00:00:00Z') / 864e5, iso = d => new Date(d * 864e5).toISOString().slice(0, 10);
const rank = a => hash([...a.id].reduce((s, c) => (s * 31 + c.charCodeAt(0)) | 0, 7));
/** agents in an order that says nothing about who came first or stayed longest */
export const anyOrder = list => [...list].sort((a, b) => rank(a) - rank(b));

/** the audience along the bottom of the ring: rows of heads, the nearest in front and darkest */
export function stands(g, t, cheer) {
  for (let r = 0; r < lay(5, 2); r++) { const s = lay(62, 50) * (1 + r * .22), y = lay(1560, 1012) + r * lay(76, 44); for (let i = -1; i < W / (s * 1.3) + 1; i++) {
    const x = i * s * 1.3 + (r % 2) * s * .65, up = Math.abs(Math.sin(t * Math.PI * (cheer ? 2 : 1) + hash(i, r) * 2)) * (cheer ? 34 * hash(i, r, 2) : 5), c = mix(PAL.night, PAL.dusk, .62 - r * .11 + .08 * hash(i, r, 1)); g.fillStyle = mix(PAL.night, c, .25); g.fillRect(x - 5, y - up - 5, s + 10, H); g.fillStyle = c; g.beginPath(); g.roundRect(x, y - up, s, H, s * .12); g.fill();
    if (blinkAt(t, i * 7 + r) < .5) { g.fillStyle = mix(c, PAL.fog, .45); for (const q of [.3, .6]) g.fillRect(x + s * q, y - up + s * .3, s * .1, s * (cheer ? .1 : .17)); } } }
}

export function cast(ctx) {
  const { list, order: longest } = company(ctx.D), all = longest.map(i => list[i]); if (all.length < 2) return null;
  const { agent, say, t0 } = ctx, unitOf = (key, n) => say(key, n === 1 ? tr('day', '天') : tr('days', '天'));
  const lanes = all.map(a => ({ a, id: a.id, name: a.name, color: a.color, n: a.stayed, str: fmtInt(a.stayed), h: unitOf('cast.unit', a.stayed) })), claims = lanes.map(l => ({ say: l.str, is: `tools.${ctx.D.tools.indexOf(l.a)}.stayed` }));
  const star = lanes[0], others = lanes.slice(1).reverse(), m = others.length, next = others[m - 1], ahead = star.n - next.n;

  // ---- when each of them was used: columns of days over the time they span together
  const a0 = Math.min(...all.map(a => day(a.first))), a1 = Math.max(...all.map(a => day(a.last))), span = a1 - a0 + 1, dated = span > 1;
  const K = dated ? clamp(span, 12, lay(47, 61)) : lay(47, 61), used = (a, d0, d1) => { const b = a.active?.bits || '', o = b ? day(a.active.from) : 0; let known = true; for (let d = Math.ceil(d0); d < d1; d++) { if (b[d - o] === '1') return true; known &&= b[d - o] != null; } return known ? false : null; };
  for (const l of lanes) l.on = Array.from({ length: K }, (_, k) => { const d0 = a0 + span * k / K, d1 = a0 + span * (k + 1) / K, r = used(l.a, Math.floor(d0 + 1e-6), Math.max(Math.floor(d1 + 1e-6), Math.floor(d0 + 1e-6) + 1));
    return r ? 1 : r === null && dated && day(l.a.first) < d1 && day(l.a.last) >= d0 ? .5 : 0; });   // .5: it was around, but there is no list of its days
  const weeks = Array.from({ length: Math.ceil(span / 7) || 0 }, (_, w) => all.filter(a => used(a, a0 + w * 7, a0 + w * 7 + 7)).length), side = weeks.filter(n => n > 1).length >= Math.max(1, weeks.filter(n => n).length * .25);
  const flag = p => { const d = iso(Math.floor(a0 + (span - 1) * p)); return span > 400 ? fmtDate(d.slice(0, 7), true) : span > 70 ? fmtDate(d.slice(0, 7)) : fmtDate(d); };

  // ---- the clock. The others stop on the beat, fewest days first; the last one runs alone for two seconds or more
  const ask = say('cast.ask', dated && side ? tr('all here at once. who stayed longest?', '大家都在，谁陪你最久？') : tr('who stayed the longest?', '谁陪你最久？')), unit = unitOf('cast.days', star.n);
  const line = say('cast.claim', ahead < star.n * .03 ? tr('a photo finish.', '几乎同时冲线。') : star.n >= 30 && star.a.days >= star.n * .8 ? tr('this one never went home.', '这位，从来没下过班。') : tr('this one stayed for another lap.', '这位，又多陪了你一圈。'));
  const T = { land: BEAT, off: BEAT, home: dated ? 3.5 : BEAT, go: dated ? 4 : 1 }, asks = WIDE ? [ask] : ask.split(/(?<=\.) /), words = readTime(...asks, ...lanes.map(l => l.name), ...others.map(l => l.str), star.h);
  T.stop = toBar(Math.max(T.go + 1.5 + (m - 1) * BEAT + 2, words + .2), t0); const gap = m > 1 && T.stop - 2 - (T.go + 1) >= (m - 1) * 2 * BEAT ? 2 * BEAT : BEAT;
  others.forEach((l, i) => { l.stop = T.stop - 2 - Math.max(0, T.stop - 5 - T.go - (m - 1) * gap) - (m - 1 - i) * gap; }); star.stop = T.stop; T.solo = others[m - 1].stop;
  T.name = T.stop + BEAT; T.line = T.stop + 2 * BEAT; const dur = evenBeats(Math.max(T.line + readTime(line), T.stop + readTime(star.str, line)) + .65);
  // the count they all share: through every stop at its own total, then on towards the last one's, always one step short of it
  const knots = [[T.go, 0], ...others.map(l => [l.stop, l.n]), [T.stop, star.n]], top = Math.max(star.n - 1, next.n);
  const count = t => { let k = 0; while (k < knots.length - 2 && t >= knots[k + 1][0]) k++; const [ta, a] = knots[k], [tb, b] = knots[k + 1], u = clamp((t - ta) / (tb - ta)); return a >= 1 && b > a ? a * (b / a) ** u : lerp(a, b, u); };
  const shown = (l, t) => (t >= l.stop && l !== star ? l.str : fmtInt(Math.floor(Math.min(count(t), l === star ? top : l.n) + 1e-6)));

  // ---- the lanes
  const N = lanes.length, LH = Math.min(lay(290, 176), lay(1000, 690) / N), Y0 = lay(1010, 625) - N * LH / 2, X0 = lay(70, 500), X1 = lay(1010, 1800), CW = (X1 - X0) / K, bw = LH * .6, order = anyOrder(lanes);
  const us = Math.max(30, Math.min(56, LH * lay(.27, .38)) * .82), ux = lay(8, 12), wide = s => [...s].reduce((a, c) => a + (c > '⺀' ? 1 : .52), 0) * us, NX = Math.min(1500, X1 - bw * 1.18 - ux * 2 - Math.max(...lanes.map(l => wide(l.h))));   // numbers end here: the unit fits between them and the runner
  order.forEach((l, i) => { l.i = i; l.y = Y0 + i * LH + LH * .76; }); const sh = LH * .19, u0 = Math.max(2, Math.floor(LH * .4 / 18)), u1 = Math.max(u0 + 1, Math.floor(LH * .66 / 18));
  const xAt = t => lerp(X0 + bw * .6, X1 - bw * .62, P(t, T.off, T.home)), roll = t => { const d = Math.max(0, t - T.go), up = Math.min(d, 1); return (up * up / 2 + (d - up)) * 620; };   // how far a treadmill has turned
  const usedAt = (l, x) => { const k = Math.floor((x - X0) / CW); return Math.max(...[-1, 0, 1].map(d => l.on[clamp(k + d, 0, K - 1)] || 0)); };

  const hall = (g, t, cheer) => {                                    // a dark ring under canvas: the stands are full
    sky(g, mix(PAL.night, RED, .1), mix(PAL.night, PAL.deep, .8));
    for (let k = -7; k < 7; k++) { g.fillStyle = k % 2 ? mix(PAL.night, RED, .2) : mix(PAL.night, PAL.dusk, .22); const w = lay(230, 330), y = lay(250, 96); g.beginPath(); g.moveTo(CX, -lay(420, 330)); g.lineTo(CX + k * w, y); g.quadraticCurveTo(CX + (k + .5) * w, y + lay(46, 34), CX + (k + 1) * w, y); g.fill(); }
    stands(g, t, cheer);
  };
  const lane = (g, l, t, k) => {                                     // k: how much of the light is left on it
    const o = roll(Math.min(t, l.stop)), x = xAt(t), open = P(t, .05 + l.i * .03, .4 + l.i * .03, E.out3), rolling = t > T.go && t < l.stop, first = Math.floor(o / CW);
    g.save(); g.beginPath(); g.rect(X0, l.y - 2, (X1 - X0) * open, sh + 4); g.clip(); g.fillStyle = mix(PAL.night, PAL.dusk, .34); g.fillRect(X0, l.y, X1 - X0, sh);
    for (let c = first; c <= first + K; c++) {
      const cx = X0 + c * CW - o, on = c < K ? l.on[c] : Math.floor(c / 3) % 2 ? .22 : 1; if (!on || (c < K && dated && cx + CW / 2 > x && t < T.home)) continue;
      const col = l.color, fresh = c < K && t < T.go ? clamp(1 - (x - cx) / (CW * 5)) : 0, y = l.y + (on === .5 ? sh * .38 : 0);
      g.fillStyle = mix(mix(PAL.night, col, (c < K ? .86 : .3 + .5 * on) * k), '#ffffff', fresh * .55); g.fillRect(cx + 1, y, Math.max(2, CW - 2), on === .5 ? sh * .24 : sh);
    }
    g.restore();
    if (rolling || (t < T.go && t > T.off)) glow(g, t < T.go ? x : X1 - bw * .62, l.y, LH * .7, l.color, .22 * k);
  };
  const body = (g, l, t, k) => {
    const x = xAt(t), moving = (t > T.off && t < T.home && dated) || (t > T.go && t < l.stop), there = t >= T.go || !dated || t >= T.home || t < T.off || usedAt(l, x) > 0, fall = t < T.land ? -(1 - P(t, .06 + l.i * .03, T.land)) * lay(1500, 1000) : 0, d = t - T.land, e = t - l.stop, step = Math.abs(Math.sin((t * 2 + l.i * .37) * Math.PI)), hop = moving ? step * LH * (there ? .1 : .03) : e > 0 ? Math.abs(Math.sin((t - l.stop) * Math.PI * 2)) * LH * .12 * (e < 1 ? 1 : 0) : 0;
    const sq = d >= 0 && d < .4 ? .3 * Math.exp(-d * 9) * Math.cos(d * 22) : e >= 0 && e < .5 ? .26 * Math.exp(-e * 8) * Math.cos(e * 20) : 0, watch = clamp((star.y - l.y) / (LH * 2), -1, 1);
    snug(agent)(g, { x, y: l.y + fall - hop, w: bw, color: l.color, sx: 1 + sq, sy: 1 - sq, rot: moving ? .07 : 0, glow: .5 * k, dim: there ? .5 * (1 - k) : .55, blink: there ? blinkAt(t, l.i * 3) : 1, mouth: cursorOn(t, l.i),
      state: t < T.land + .3 ? 'wow' : e > 0 && e < 1.1 ? 'happy' : l === star && t > T.solo ? 'wow' : moving && there ? 'happy' : 'idle', look: moving ? [.9, 0] : e > 0 ? [0, watch] : [0, 0] });
  };
  const board = (g, l, t) => {                                       // the name, and the days beside the one that runs for them
    const a = P(t, .1 + l.i * .03, .22 + l.i * .03), size = Math.round(Math.max(32, Math.min(56, LH * lay(.27, .38))));
    text(g, l.name, lay(84, 140), lay(l.y - LH * .5, l.y + sh * .1), { font: F.pixel(size), fill: mix(l.color, '#ffffff', .12), align: 'left', alpha: a, maxW: lay(420, 340) });
    if (t < T.go) return; const locked = t >= l.stop, solo = l === star && t >= T.solo, k = solo ? clamp((Math.floor((t - T.solo) / BEAT) + 1) / 4) : 0, G = numGrid(shown(l, t), 18), u = Math.max(u0, Math.min(Math.round(lerp(u0, u1, k)), Math.floor((NX - lay(420, 520)) / G.cols))), pop = locked ? 1 + .35 * Math.exp(-(t - l.stop) * 11) : solo ? 1 + .08 * Math.exp(-((t - T.solo) % BEAT) * 12) : 1, y = l.y - LH * .1;
    g.save(); g.translate(NX, y); g.scale(pop, pop); numDraw(g, G, -G.cols * u, -18 * u, u, { c: locked ? l.color : PAL.paper, sh: 'solid', sc: locked ? mix(l.color, PAL.night, .6) : solo ? (l.color === '#f4f6ff' ? PAL.violet : l.color) : PAL.dusk, depth: 1 }); g.restore();
    if (locked) text(g, l.h, NX + ux, y, { font: F.pixel(us), fill: l.color, align: 'left' });
  };

  // ---- the close-up after the drop
  const Z = lay({ x: 540, name: 330, top: 400, h: 360, w: 900, lx: 540, ly: 1440, lw: 400, step: 138, ow: 126 }, { x: 560, name: 232, top: 290, h: 324, w: 860, lx: 1400, ly: 952, lw: 400, step: 124, ow: 112 });
  const big = numGrid(star.str, 18), U = Math.max(4, Math.min(Math.round(Z.h / 18), Math.floor(Z.w / big.cols))), base = Z.top + 18 * U, fans = all.slice(1, 9), pale = star.color === '#f4f6ff';

  return {
    id: 'cast', dur, mood: 'groove', claims, cues: [{ at: T.go, kind: 'hit' }, { at: T.solo, to: T.stop, kind: 'hush' }, { at: T.stop, kind: 'drop' }],
    draw(g, t) {
      if (t < T.stop) {
        const alone = P(t, T.solo, T.solo + .4), near = P(t, T.solo, T.stop, E.in2), a = shake(t, T.land, 12), b = others.reduce((q, l) => { const s = shake(t, l.stop, 7); return [q[0] + s[0], q[1] + s[1]]; }, a);
        hall(g, t, false); if (alone > 0) { g.fillStyle = rgba(PAL.night, .55 * alone); g.fillRect(0, 0, W, H); }
        camera(g, CX + b[0], lerp(H / 2, lerp(H / 2, star.y, .12), near) + b[1], 1 + .045 * near, 0, () => {
          if (dated && t > T.off && t < T.go) {                      // one light goes over all the lanes at once: this is the same day for everybody
            const x = xAt(t), o = 1 - P(t, T.go - .3, T.go), gr = g.createLinearGradient(x - 60, 0, x + 60, 0); gr.addColorStop(0, rgba('#ffffff', 0)); gr.addColorStop(.5, rgba('#ffffff', .2 * o)); gr.addColorStop(1, rgba('#ffffff', 0));
            g.fillStyle = gr; g.fillRect(x - 60, Y0 - 10, 120, N * LH + 10);
            text(g, flag(P(t, T.off, T.home)), clamp(x, lay(190, X0 + 110), lay(860, 1690)), Y0 - lay(18, 12), { font: F.pixel(lay(48, 42)), alpha: o });
          }
          for (const l of order) { const k = l === star ? 1 : 1 - .72 * alone - .1 * P(t, l.stop, l.stop + .3) * (1 - alone); lane(g, l, t, k); }
          if (alone > 0) { const gr = g.createLinearGradient(0, star.y - LH * 4, 0, star.y); gr.addColorStop(0, rgba('#ffffff', 0)); gr.addColorStop(1, rgba(star.color, .3 * alone)); g.fillStyle = gr; const x = X1 - bw * .62; g.beginPath(); g.moveTo(x - 20, star.y - LH * 4); g.lineTo(x + 20, star.y - LH * 4); g.lineTo(x + bw * .8, star.y); g.lineTo(x - bw * .8, star.y); g.fill(); }
          for (const l of order) { body(g, l, t, l === star ? 1 : 1 - .6 * alone); }
          for (const l of order) board(g, l, t);
        });
        asks.forEach((s, i) => text(g, s, CX, lay(400, 200) - (asks.length - 1 - i) * 90, { font: F.pixel(lay(74, 68)), alpha: P(t, 0, .1), maxW: lay(900, 1500) }));
        return { bloom: .5, flash: 0 };
      }
      const u = t - T.stop, [sx, sy] = shake(t, T.stop, 30), z = 1 + .5 * (1 - P(u, 0, .14, E.out3)), beat = Math.abs(Math.sin(u * Math.PI * 2));
      hall(g, t, true);
      camera(g, CX + sx, H / 2 + sy, 1 + .035 * P(t, T.stop + .3, dur), 0, () => {
        g.fillStyle = mix(PAL.night, PAL.dusk, .5); g.beginPath(); g.ellipse(Z.lx, Z.ly + 6, lay(520, 500), lay(84, 60), 0, 0, 7); g.fill(); g.strokeStyle = mix(RED, PAL.night, .2); g.lineWidth = 14; g.stroke();
        const gr = g.createLinearGradient(0, 0, 0, Z.ly); gr.addColorStop(0, rgba(star.color, .05)); gr.addColorStop(1, rgba(star.color, .2)); g.fillStyle = gr; g.beginPath(); g.moveTo(Z.lx - 60, -40); g.lineTo(Z.lx + 60, -40); g.lineTo(Z.lx + 330, Z.ly + 20); g.lineTo(Z.lx - 330, Z.ly + 20); g.fill();
        fans.map((a, i) => ({ a, i, r: i >> 2, s: i % 2 ? 1 : -1, c: (i % 4) >> 1 })).sort((p, q) => q.r - p.r).forEach(({ a, i, r, s, c }) => { const w = Z.ow * (r ? .84 : 1), hop = Math.abs(Math.sin((u * 2 + i * .23) * Math.PI)) * 54 * (u > .1 ? 1 : 0);
          agent(g, { x: Z.lx + s * (Z.lw / 2 + Z.step * (c + .62) - r * 60), y: Z.ly - r * 96 + (r ? 0 : 14) - hop, w, color: a.color, state: 'happy', look: [-s, -.5], blink: blinkAt(t, i + 3), mouth: cursorOn(t, i), glow: .4 }); });
        const jump = u < .5 ? Math.sin(clamp(u / .5) * Math.PI) * 120 : beat * 34, land = u >= .5 ? .16 * Math.exp(-((u - .5) % .5) * 9) : -.08;
        glow(g, Z.lx, Z.ly - Z.lw * .4, Z.lw * 1.2, star.color, .12); agent(g, { x: Z.lx, y: Z.ly - jump, w: Z.lw, color: star.color, state: u < .45 ? 'wow' : 'happy', sx: 1 + land, sy: 1 - land, blink: 0, mouth: cursorOn(t), glow: .35, look: [0, u < .45 ? -.7 : 0] });
      });
      for (let i = 0; i < 150; i++) { const v = 500 + hash(i, 1) * 1500, an = hash(i, 2) * Math.PI * 2, x = Z.x + Math.cos(an) * v * (1 - Math.exp(-u * 2)) * .6, y = base - 100 + Math.sin(an) * v * (1 - Math.exp(-u * 2)) * .5 + 260 * u * u * (.6 + hash(i, 3)), s = 10 + Math.floor(hash(i, 4) * 3) * 7; if (y > H) continue; g.fillStyle = i % 3 ? star.color : [PAL.gold, PAL.pink, PAL.sky, PAL.mint][i % 4]; g.globalAlpha = 1 - P(u, 1.6, 3.4); g.fillRect(x, y, s, Math.max(3, s * Math.abs(Math.cos(u * 5 + i)))); } g.globalAlpha = 1;
      g.save(); g.translate(Z.x, base - 9 * U); g.scale(z, z); g.translate(-Z.x, 9 * U - base); numDraw(g, big, Math.round(Z.x - big.cols * U / 2), Z.top, U, { c: PAL.paper, sh: 'solid', sc: pale ? PAL.violet : star.color }); g.restore();
      text(g, unit, Z.x, base + lay(106, 100), { font: F.pixel(lay(76, 68)), fill: PAL.gold, alpha: P(t, T.stop + .1, T.stop + .2) });
      if (t >= T.name) text(g, star.name, Z.x, Z.name + (1 - P(t, T.name, T.name + .14, E.out3)) * 26, { font: F.pixel(lay(88, 76)), fill: star.color, maxW: Z.w });
      if (t >= T.line) text(g, line, Z.x, base + lay(222, 204), { font: F.pixel(lay(60, 54)), alpha: P(t, T.line, T.line + .15), maxW: 800 });
      return { flash: u < .25 ? .7 * (1 - u / .25) ** 2 : 0, flashColor: PAL.paper, bloom: .6 };
    },
    sfx(s, at) {
      const up = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24, 26, 28]; s.whoosh(at, .45, .6, true); s.stamp(at + T.land, 1);
      if (dated) for (let k = 0; k <= (T.home - T.off) / .25; k++) s.pluck(at + T.off + k * .25, 60 + up[k % 13], .5, .25, (k / 12 - .5) * .8);
      for (let q = T.go + .25; q < T.stop - .1; q += .25) s.tick(at + q, q >= T.solo ? 1.2 : .7);
      others.forEach((l, i) => { s.stamp(at + l.stop, .45); s.bell(at + l.stop, 72 + up[i % 5], .8); });
      for (let q = T.solo + BEAT; q < T.stop - .1; q += BEAT) s.heartbeat(at + q, 1);
      s.stamp(at + T.stop, 1); s.sparkle(at + T.stop + .125, .8, 84); s.bell(at + T.name, 84, .6);
    },
  };
}
