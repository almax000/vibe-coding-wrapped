import { W, H, CX, PAL, E, P, TAU, BEAT, BAR, clamp, lerp, hash, lay, tr, text, camera, glow, sky, stars, mix, rgba, F, fmtInt, fmtDate, numGrid, numDraw, blinkAt, cursorOn, readTime, evenBeats, shake, snug } from '/engine/index.js';

// The band. A dark stage with everyone asleep on it: spotlights wake them one by one, all but the last. It opens its
// eyes, and on the drop the whole stage comes on. As many bodies as there were agents at work in that quarter of an hour.
const DAY = [['Sunday', '周日'], ['Monday', '周一'], ['Tuesday', '周二'], ['Wednesday', '周三'], ['Thursday', '周四'], ['Friday', '周五'], ['Saturday', '周六']];

export function together(ctx) {
  const { D, lead, say } = ctx, agent = snug(ctx.agent), n = D.together?.peak, date = D.together?.peak_date; if (!(n >= 3)) return null;
  const dow = date ? new Date(date + 'T12:00:00Z').getUTCDay() : 0, rest = dow % 6 === 0;
  const when = say('together.date', date ? tr(`${fmtDate(date)}. ${rest ? 'a lazy' : 'an ordinary'} ${DAY[dow][0]}.`, `${fmtDate(date)}，${rest ? '一个慵懒' : '平平无奇'}的${DAY[dow][1]}。`) : tr('a perfectly ordinary day.', '平平无奇的一天。'));
  const line = say('together.line', D.together.subagents > 0 ? tr('agents at once, subagents included', '个 agent 同时开工，含子代理') : tr('agents, all working at once', '个 agent，同时开工')), punch = say('together.claim', tr('no rehearsal. you conducted.', '没彩排过。指挥是你。'));
  const drop = Math.max(2, Math.ceil((.25 + readTime(when)) / BAR - 1e-6)) * BAR, T = { drop, nudge: drop - 1, wake: drop - .5, line: drop + .4, punch: drop + BAR };
  const dur = evenBeats(Math.max(drop + .1 + readTime(fmtInt(n), line, punch), T.punch + readTime(punch)) + .6);

  // who: one of each agent in use that day, then by hours, so the one who stays longest is there most often
  const inUse = ctx.agents.filter(a => !date || ((!a.first || a.first <= date) && (!a.last || a.last >= date))), pool = (inUse.length ? inUse : [lead]).slice(0, n), had = pool.map(() => 1), who = [...pool];
  while (who.length < n) { let b = 0; pool.forEach((a, i) => { if ((a.hours || 1) / (2 * had[i] + 1) > (pool[b].hours || 1) / (2 * had[b] + 1)) b = i; }); had[b]++; who.push(pool[b]); }
  // where: rows on risers, wider towards the back, as large as the frame allows
  const R = Math.max(2, Math.round(Math.sqrt(lay(n * .95, n / 2.6)))), base = lay(1360, 850), top = lay(770, 455), count = []; let left = n;
  for (let r = 0; r < R; r++) { const k = r === R - 1 ? left : Math.max(1, Math.round(left / (R - r) - (R - r - 1) / 2)); count.push(k); left -= k; }
  const w = Math.min(lay(330, 230), lay(980, 1500) / Math.max(...count) / 1.14, (base - top) / (.74 * (1.35 + (R - 1) * 1.12))), step = Math.max(w * .74 * 1.12, Math.min(w * .74 * 1.4, (base - top - w) / (R - 1)));
  const spots = count.flatMap((c, r) => Array.from({ length: c }, (_, i) => ({ r, x: CX + (i - (c - 1) / 2) * w * 1.14 * lerp(1.12, 1, r / (R - 1)), y: base - r * step, key: r === 0 && i === c >> 1 ? -1 : r === R - 1 && i === c >> 1 ? 2 : hash(i, r, 6) }))).sort((a, b) => a.key - b.key);
  const band = spots.map((s, i) => ({ ...s, a: who[i], i, on: i === 0 ? .25 : i === n - 1 ? T.nudge - .25 : .875 + Math.floor((T.nudge - 1.875) * ((i - 1) / Math.max(1, n - 2)) ** .75 / .125) * .125 })), last = band[n - 1], depth = [...band].sort((a, b) => b.r - a.r);
  const num = { y: lay(560, 325), u: Math.round(lay(320, 234) / 18) }, G = numGrid(fmtInt(n), 18), x0 = Math.round(CX - G.cols * num.u / 2), wall = { x: lay(5, 210), w: lay(1070, 1500), y: num.y - 23 * num.u, h: 31 * num.u };

  return {
    id: 'together', dur, mood: 'drive', cues: [{ at: T.nudge, to: drop, kind: 'hush' }, { at: drop, kind: 'drop' }],
    draw(g, t) {
      const u = t - drop, live = u >= 0, beat = t / BEAT, thump = live ? Math.exp(-(beat % 1) * 4) : 0, near = lay(430, 380) / w;
      // close on the lead, back over the sleepers, in on the last of them, then thrown out to the whole stage
      const a = P(t, .7, T.nudge - .5, E.io3), b = P(t, T.nudge - .45, T.nudge + .2, E.io3), out = P(u, 0, .4, E.out5), mix3 = (p, q, r, s) => lerp(lerp(lerp(p, q, a), r, b), s, out);
      const zoom = mix3(near, 1.12, near, .965) + (live ? .06 * P(u, .3, dur - drop) + .012 * thump : 0), midY = lay(1120, 640), aim = y => y - w * .37 - (midY - H / 2) / near, [sx, sy] = shake(t, drop, 26);
      sky(g, PAL.night, mix(PAL.night, PAL.deep, live ? .9 : .4)); stars(g, t, { alpha: .7, y1: H * .6 });
      camera(g, mix3(band[0].x, CX, last.x, CX) + sx + (live ? Math.sin(u * .9) * 16 * P(u, .4, 1.4) : 0), mix3(aim(band[0].y), H / 2 - lay(60, 40), aim(last.y), H / 2) + sy, zoom, live ? Math.sin(u * .9 + 1) * .006 * P(u, .4, 1.4) : 0, () => {
        // beams from behind the band
        if (live) { g.globalCompositeOperation = 'lighter'; const B = lay(8, 12); for (let i = 0; i < B; i++) { const x = CX + (i - (B - 1) / 2) * W * 1.05 / B, an = (i - (B - 1) / 2) * .1 + Math.sin(u * 1.6 + i * (u % (BAR * 2) < BAR ? .9 : 2.2)) * .32, y = base - R * step + 60, L = H * 1.2, c = who[i % n].color, gr = g.createLinearGradient(x, y, x + Math.sin(an) * L, y - Math.cos(an) * L); gr.addColorStop(0, rgba(c, .34 + .2 * thump)); gr.addColorStop(1, rgba(c, 0)); g.fillStyle = gr; g.beginPath(); g.moveTo(x - 8, y); g.lineTo(x + Math.sin(an - .055) * L, y - Math.cos(an - .055) * L); g.lineTo(x + Math.sin(an + .055) * L, y - Math.cos(an + .055) * L); g.lineTo(x + 8, y); g.fill(); } g.globalCompositeOperation = 'source-over'; }
        // the light wall: rings run out from the number on every beat
        const c = num.u, cols = Math.floor(wall.w / c), rows = Math.floor(wall.h / c), ox = x0 - Math.ceil((x0 - wall.x) / c) * c;
        g.fillStyle = mix(PAL.night, PAL.ink, .6); g.globalAlpha = .9; g.fillRect(ox - c, wall.y - c, (cols + 2) * c, (rows + 2) * c); g.globalAlpha = 1;
        for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) { const X = ox + i * c, Y = wall.y + j * c, dx = (X - CX) / c, dy = (Y - num.y + 9 * c) / c, d = Math.hypot(Math.max(0, Math.abs(dx) - G.cols / 2), Math.max(0, Math.abs(dy) - 9)), k = live && d > 1 ? (Math.exp(-(((d - (beat % 2) * 17 - 2) / 2.6) ** 2)) * .8 + .1 * hash(i, j, Math.floor(beat * 2))) * clamp((13 - dy) / 2) : 0;
          g.fillStyle = k > .02 ? mix(PAL.deep, who[Math.floor(beat / 2) % n].color, k) : mix(PAL.ink, PAL.deep, .7); g.fillRect(X + c * .22, Y + c * .22, c * .56, c * .56); }
        if (live) { glow(g, CX, num.y - 9 * c, c * 26, lead.color, .3 + .2 * thump); const z = 1 + .5 * (1 - P(u, 0, .22, E.out3)); g.save(); g.translate(CX, num.y - 9 * c); g.scale(z, z); g.translate(-CX, 9 * c - num.y); numDraw(g, G, x0, num.y - 18 * c, c, { c: PAL.paper, sh: 'solid', sc: lead.color === PAL.paper ? PAL.violet : lead.color }); g.restore(); }

        if (live && u < 4) for (let i = 0; i < 130; i++) { g.globalAlpha = 1 - P(u, 2.2, 4); const side = i % 2 ? 1 : -1, v = 700 + hash(i, 1) * 1500, x = CX + side * (W * .52 - hash(i, 2) * v * .55 * (1 - Math.exp(-u * 1.8))) + Math.sin(u * 2 + i) * 18, y = base - 40 - v * 1.05 * (1 - Math.exp(-u * 2.2)) + 120 * u * u * (.5 + hash(i, 4)), s = lay(15, 14) * (.6 + hash(i, 5)); g.fillStyle = who[i % n].color; g.fillRect(x, y, s, s * Math.max(.2, Math.abs(Math.cos(u * 5 + i)))); } g.globalAlpha = 1;          // confetti, behind the faces
        if (!live) for (const m of depth) if (t > m.on) {           // spotlights, behind everybody, softer when there are many
          const gr = g.createLinearGradient(0, m.y - w * 5, 0, m.y); gr.addColorStop(0, rgba('#ffffff', 0)); gr.addColorStop(1, rgba(mix(m.a.color, '#ffffff', .4), .5 / (1 + band.filter(o => t > o.on).length * .09))); g.save(); g.globalCompositeOperation = 'lighter'; g.fillStyle = gr;
          g.beginPath(); g.moveTo(m.x - w * .12, m.y - w * 5); g.lineTo(m.x + w * .12, m.y - w * 5); g.lineTo(m.x + w * .72, m.y); g.lineTo(m.x - w * .72, m.y); g.fill(); g.restore();
        }
        for (let r = R - 1; r >= 0; r--) {                        // risers, back to front; their faces are a level meter
          const y = base - r * step, hw = (count[r] * w * 1.14 * lerp(1.12, 1, r / (R - 1))) / 2 + w * .16, hh = r ? step : H, cw = w / 7, face = mix(PAL.ink, PAL.night, .35), x1 = r ? CX - hw : -W, x2 = r ? CX + hw : W * 2;
          g.fillStyle = face; g.globalAlpha = live || !r ? 1 : .6; g.fillRect(x1, y, x2 - x1, hh); g.globalAlpha = 1; g.fillStyle = mix(face, PAL.dusk, live ? .45 + .2 * thump : .4); g.fillRect(x1, y, x2 - x1, Math.max(5, w * .07));
          if (r) for (let i = 0; i < Math.floor(hw * 2 / cw); i++) { const lv = live ? (.35 + .65 * hash(i, r, Math.floor(beat * 2))) * (.45 + .55 * thump) * 5 : 0; for (let j = 0; j < Math.floor(step / cw) - 1; j++) { g.fillStyle = j < lv ? mix(PAL.deep, band[(i + r * 3) % n].a.color, .55) : mix(face, PAL.deep, .5); g.fillRect(x1 + (i + .2) * cw, y + step - (j + 1) * cw, cw * .6, cw * .6); } }
          else {
            if (live) for (let j = 0; j < 9; j++) { const q = 1.32 ** j, fy = y + lay(50, 34) * (q - 1) / .32 + 18, fw = lay(64, 74) * q, fh = lay(24, 15) * q, m = Math.ceil(W / fw / 2) + 1, k = Math.exp(-((((beat % 2) * 11 - j - 2) / 1.6) ** 2)) * .4 + .05; if (fy < H + 60) for (let i = -m; i <= m; i++) { g.globalAlpha = k * (.5 + .5 * hash(i, j, 3)); g.fillStyle = who[(Math.floor(beat / 2) + (i & 1)) % n].color; g.fillRect(CX + i * fw - fw * .36, fy, fw * .72, fh); } } g.globalAlpha = 1;   // the rings run on across the floor
            for (const m of band.filter(o => o.r === 0)) if (t > m.on) { const gr = g.createLinearGradient(0, y, 0, y + lay(420, 210)); gr.addColorStop(0, rgba(m.a.color, live ? .5 : .3)); gr.addColorStop(1, rgba(m.a.color, 0)); g.fillStyle = gr; g.fillRect(m.x - w * .46, y + w * .045, w * .92, lay(420, 210)); } }
          for (const m of depth.filter(o => o.r === r)) {
            const lit = clamp((t - m.on) / .06) * (m.on > t - .2 && Math.floor((t - m.on) * 30) % 3 === 1 ? .5 : 1), s = t - m.on, isLast = m === last, up = isLast ? t > T.wake : s > .16, woke = isLast ? t - T.wake : s - .16;
            if (lit && !live) { g.globalAlpha = .55 * lit; g.fillStyle = mix(m.a.color, '#ffffff', .35); g.beginPath(); g.ellipse(m.x, m.y + w * .02, w * .62, w * .055, 0, 0, TAU); g.fill(); g.globalAlpha = 1; }
            const ph = beat + (m.i % 2) * (u % (BAR * 2) >= BAR ? .5 : 0), jump = live ? Math.abs(Math.sin(ph * Math.PI)) * w * (u < BEAT ? .5 : .24) : up && !isLast && t < T.nudge ? Math.abs(Math.sin(beat * Math.PI)) * w * .07 : isLast && woke > 0 && woke < .3 ? Math.sin(woke / .3 * Math.PI) * w * .3 : 0;
            const land = live ? .14 * Math.exp(-(ph % 1) * 9) : up && woke < .5 ? .16 * Math.exp(-woke * 9) * Math.cos(woke * 24) : !up ? .025 * Math.sin(t * 2.4 + m.i) : 0, turn = clamp((last.x - m.x) / 200, -1, 1);
            agent(g, { x: m.x, y: m.y - jump, w: w * .94, color: m.a.color, sx: 1 + land, sy: 1 - land, rot: live ? Math.sin(ph * Math.PI) * .05 * (m.i % 2 ? 1 : -1) : 0, dim: lit ? 0 : .42, glow: lit ? .5 : .05, blink: isLast && up && woke < 1.2 ? 0 : blinkAt(t, m.i + 2), mouth: isLast && !live ? 1 : cursorOn(t, m.i),
              state: !up ? 'sleep' : live ? (u < .5 ? 'wow' : 'happy') : isLast ? 'wow' : woke < .3 ? 'wow' : t > T.nudge - .2 ? 'idle' : 'happy', look: t > T.nudge - .2 && !isLast && !live ? [turn, last.r > m.r ? -.8 : 0] : [0, 0] });
          }
        }
      });
      if (!live) {                                                // words of the quiet part, on the frame
        const o = 1 - P(t, drop - .06, drop), y = lay(400, 210), veil = g.createLinearGradient(0, 0, 0, y + 330); veil.addColorStop(0, rgba(PAL.night, .92)); veil.addColorStop(.6, rgba(PAL.night, .8)); veil.addColorStop(1, rgba(PAL.night, 0)); g.fillStyle = veil; g.fillRect(0, 0, W, y + 330);
        text(g, when, CX, y, { font: F.pixel(lay(66, 84)), alpha: Math.min(o, P(t, .1, .25)), fill: PAL.gold, maxW: lay(900, 1500) });
      } else {
        if (t > T.line) text(g, line, CX, num.y + lay(112, 82), { font: F.pixel(lay(60, 56)), alpha: P(t, T.line, T.line + .15), fill: PAL.gold, maxW: lay(900, 1400) });
        if (t > T.punch) text(g, punch, CX, lay(1478, 962), { font: F.pixel(lay(56, 58)), alpha: P(t, T.punch, T.punch + .2), maxW: lay(800, 1400) });
      }
      return { flash: live && u < .3 ? .75 * (1 - u / .3) ** 2 : 0, flashColor: PAL.paper, bloom: live ? .6 + .3 * thump : .5 };
    },
    sfx(s, t0) {
      const tones = [0, 3, 7, 10, 12, 15, 19, 22]; band.forEach((m, i) => { s.tick(t0 + m.on, 1.1); if (m !== last) s.bell(t0 + m.on + .125, 57 + tones[i % 8] + (i > 7 ? 12 : 0), .5, .8, (m.x - CX) / W); });
      s.pop(t0 + T.wake, 84, 1); s.sparkle(t0 + drop, .7, 81); s.whoosh(t0 + drop, .8, .6);
    },
  };
}
