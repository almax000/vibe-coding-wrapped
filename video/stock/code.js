import { W, H, WIDE, CX, CY, PAL, E, P, clamp, lerp, hash, lay, tr, text, para, wrap, camera, shake, glow, stars, mix, rgba, F, fmtInt, bigNumber, blinkAt, cursorOn, readTime, beats, evenBeats, snug } from '/engine/index.js';

// A tower grows under the agents: every commit slides one floor in below their feet, slowly at first, then in a blur.
// Each floor is a line of code with lit windows for words. The picture is drawn from the top of the tower, which stays
// put while the city sinks: 40 floors end above the roofs, 3,000 end above the curve of the earth.
const INK = [PAL.pink, PAL.gold, PAL.sky, PAL.mint, PAL.violet, PAL.paper];

export function code(ctx) {
  const { D, agents, lead, say, have, accent } = ctx, agent = snug(ctx.agent), C = D.code || {}, lines = C.lines_added, commits = C.commits;
  if (!have('code') || !(lines > 0 || commits > 0)) return null;
  const N = commits || 48, big = lines > 0 ? lines : commits, top1 = C.languages?.[0], lang = top1?.name && lines > 0 && top1.lines / lines > .5 ? top1.name : null;
  const pop = parseInt(accent.slice(1, 3), 16) + parseInt(accent.slice(5), 16) > 420 ? PAL.violet : accent;   // a near-white accent would melt into the numerals
  const n = fmtInt(N), rule = commits ? say('code.rule', tr(`${n} commit${N === 1 ? '' : 's'}, ${n} floor${N === 1 ? '' : 's'}.`, `${n} 次提交，${n} 层楼。`)) : null;
  const unit = !(lines > 0) ? say('code.floors', tr('floors, built together', '层楼，一起盖的')) : lang ? say('code.unit_lang', tr(`lines, mostly ${lang}`, `行代码，多半是 ${lang}`)) : say('code.unit', tr('lines of code', '行代码'));
  const joke = say('code.joke', tr('building permit: none.', '施工许可证：没办。'));

  const pen = document.createElement('canvas').getContext('2d'), read = (line, px, w) => (line ? readTime(...wrap(pen, line, F.pixel(px), w)) : 0);   // replaced copy may wrap: every line of it takes its own time
  const from = .2, done = beats(Math.max(4, .4 + read(rule, lay(64, 60), lay(860, 790)) + 1.5)), Tn = done - 1.25, Tj = Math.max(done, Tn + .2 + readTime(unit)) + readTime(fmtInt(big)) - .2, dur = evenBeats(Tj + .2 + Math.max(1.6, read(joke, 56, lay(880, 860))) + .5);
  // floors by time: two a second at first, then faster and faster until the last one lands on the beat
  let a = 0; if (N > 2.2 * (done - from)) { let lo = 1e-3, hi = 30; for (let i = 0; i < 50; i++) { a = (lo + hi) / 2; if (N * a / Math.expm1(a) > 2.2 * (done - from)) lo = a; else hi = a; } }
  const built = t => { const u = P(t, from, done); return u >= 1 ? N : N * (a ? Math.expm1(a * u) / Math.expm1(a) : u); }, rate = t => (built(t + .05) - built(t - .05)) * 10;
  const when = f => { let lo = from, hi = done; for (let i = 0; i < 30; i++) { const m = (lo + hi) / 2; if (built(m) < f) lo = m; else hi = m; } return hi; };
  // perspective: how small the ground gets, and from that the height of one floor
  const far = clamp(Math.log(Math.max(N, 60) / 60) / Math.log(50)), X = lay(540, 1370), Y = lay(1050, 480), sb = .8 * (.045 / .8) ** far, fh = Math.min(lay(74, 60), lerp(lay(470, 380), lay(690, 470), far) / (sb * N));
  const drop = N * fh * sb, V = drop / (1 - sb), sc = d => 1 / (1 + Math.max(d * fh / V, -.75)), at = d => Y + V * (1 - sc(d));   // d = floors below the top
  const crew = agents.slice(0, 5), m = crew.length || 1, aw = m === 1 ? lay(230, 210) : m === 2 ? 170 : m === 3 ? 160 : 132, low = m < 3 ? m : m === 3 ? 2 : 3;   // three or more stand on each other's heads
  const TW = m === 1 ? lay(330, 300) : low * (aw + 14) + 44;
  const spot = i => { const up = i < m - low, n = up ? m - low : low, k = up ? i : i - (m - low); return [(k - (n - 1) / 2) * (aw + 14), up ? 1 : 0]; };   // [x, row], the lead always on top

  const slab = (g, x, y0, y1, w0, w1, k, a, dimmed, lit = 0) => {              // one floor: a line of code, indented like code, with lit words
    g.fillStyle = mix(k % 2 ? '#1b2360' : '#222c72', PAL.night, dimmed * .5); g.beginPath(); g.moveTo(x - w0 / 2, y0); g.lineTo(x + w0 / 2, y0); g.lineTo(x + w1 / 2, y1 + .5); g.lineTo(x - w1 / 2, y1 + .5); g.fill();
    const h = y1 - y0; if (h > 4) { g.fillStyle = rgba(PAL.line, .8 * a); g.fillRect(x - w0 / 2, y0, w0, Math.max(1, h * .07)); }
    if (h < 3) return; let c = 1 + [0, 1, 2, 2, 3, 2, 1, 1][k % 8] + (hash(k, 5) > .8 ? 1 : 0), u = w0 / 24;
    for (let j = 0; j < 5 && c < 21; j++) { const len = 2 + Math.floor(hash(k, j, 1) * 5); if (j > 1 && hash(k, j, 2) > .72) break; g.globalAlpha = a * (1 - dimmed * .55 * (1 - lit)); g.fillStyle = mix(INK[Math.floor(hash(k, j, 3) * 6)], '#ffffff', lit); g.fillRect(x - w0 / 2 + c * u, y0 + h * .34, Math.min(len, 22.5 - c) * u, h * .4); c += len + 1; }
    g.globalAlpha = 1;
  };
  const city = (g, f, layer, t) => {                                     // roofs above them at first, far below at the end
    const s = sc(f), y = at(f) + [-30, 60, 210][layer] * s, vis = clamp((s - .05) / .15); if (!vis) return; g.globalAlpha = vis; g.fillStyle = mix(PAL.dusk, PAL.night, [.45, .62, .8][layer]); if (layer < 2) g.fillRect(-W, y, W * 3, H * 2);
    if (layer === 1) for (let i = 0; i < 220; i++) { const k = hash(i, 1, 52) ** 1.7, xx = (hash(i, 2, 52) - .5) * W * 2.6; if (Math.abs(xx) < 60) continue; g.globalAlpha = vis * clamp((.62 - s) / .3) * (.3 + .6 * hash(i, 3, 52)); g.fillStyle = INK[i % 3]; const e = 3 + k * 6; g.fillRect(X + xx * (.5 + k), y + 10 + k * (H * 1.05 - y), e, e); }   // from high up, the streets are lights
    g.globalAlpha = vis; g.fillStyle = mix(PAL.dusk, PAL.night, [.45, .62, .8][layer]); const reach = Math.min(60, Math.ceil(lay(9, 13) * Math.max(1, .7 / s))), foot = y + H * 2 * clamp((s - .3) / .25);
    for (let i = -reach; i <= Math.min(reach, Math.ceil(9 * Math.max(1, .7 / s))); i++) {
      const h = lay(260, 240) + hash(i, layer, 11) * [560, 420, 190][layer], up = Math.min(sc(f - h / fh), 3), yt = y - (at(f) - at(f - h / fh)), w = 92 + hash(i, layer, 12) * 60, bx = i * 168 + (hash(i, layer, 13) - .5) * 60 + layer * 50;
      if (Math.abs(bx) < TW * .5 + [90, 130, 110][layer]) continue;                                       // nothing stands right behind or in front of the tower
      const q = (u, v) => [X + (bx + (u - .5) * w * 1.9) * lerp(lerp(s, up, .3 * clamp(s * 1.6)), s, v), lerp(yt, y, v)];
      g.fillStyle = mix(PAL.dusk, PAL.night, [.45, .62, .8][layer]); g.beginPath(); g.moveTo(...q(0, 0)); g.lineTo(...q(1, 0)); g.lineTo(...q(1, 1)); g.lineTo(X + (bx + .95 * w) * s, foot); g.lineTo(X + (bx - .95 * w) * s, foot); g.lineTo(...q(0, 1)); g.fill();
      for (let r = 1; r < 16; r++) for (let c = 1; c < 6; c++) { const z = hash(i * 9 + c, r, layer + 30); if (z < .8) continue; const [px, py] = q(c / 6, r / 9); g.fillStyle = z > .95 ? PAL.pink : z > .88 ? PAL.sky : PAL.gold; g.globalAlpha = vis * (WIDE && px < X - 330 ? .3 : .75) * (Math.sin(t * .7 + z * 900) > -.6 ? 1 : .2); g.fillRect(px - 5 * s, py, 11 * s, 11 * s); g.globalAlpha = vis; }
    }
    if (layer === 2) for (let r = 0; r < 9; r++) for (const q of [-1, 1]) { const k = (r + (t * .5) % 1) / 9, yy = at(f) + 40 * s + k * k * 700; g.globalAlpha = vis * .9 * clamp(k * 6); g.fillStyle = q > 0 ? PAL.gold : PAL.pink; g.fillRect(X + q * (14 + k * 50) * s - 5, yy, 5 + 7 * k, 5 + 18 * k); }   // the evening traffic at its foot
    g.globalAlpha = 1;
  };
  const clouds = (g, f, t, front) => { for (let i = 0; i < 9; i++) {
    if ((i % 3 === 0) !== front) continue; const alt = built(lerp(from + 1.2, done + .1, (i + .5) / 9)), s = sc(f - alt), y = at(f - alt); if (s > 3.6 || s < .03) continue;
    const x = X + ((i % 2 ? 1 : -1) * (TW * .62 + 150 + hash(i, 3) * 300) + (t - 4) * 8) * s; g.globalAlpha = (WIDE && i % 2 === 0 ? .14 : .42) * clamp((3.6 - s) / 1.6) * clamp(s * 5); g.fillStyle = mix(PAL.violet, PAL.paper, .3);
    for (let r = 0; r < 4; r++) { const w = [120, 230, 320, 250][r] * (1 + hash(i, r, 8) * .4) * s; g.fillRect(x - w / 2 + (hash(i, r, 9) - .5) * 70 * s, y + r * 26 * s, w, 26.5 * s); }
    g.globalAlpha = 1; } };

  return {
    id: 'code', dur, mood: 'groove', cues: [{ at: done, kind: 'hit' }],
    draw(g, t) {
      const F0 = built(t), K = Math.floor(F0), fr = F0 - K, v = rate(t), slow = clamp((14 - v) / 8), f = t >= done ? N : K + lerp(fr, P(fr, .1, .75, E.io3), slow);
      const pull = P(t, done - 1, done + .5, E.io5), z = lerp(lay(2, 1.9), 1, pull) * (1 + .025 * P(t, done, dur)), up = P(t, from, done, E.in2), warm = up * (1 - .8 * far), space = up * far;
      const sway = Math.sin((t - Tj) * 5) * P(t, Tj, Tj + .25) * Math.exp(-Math.max(0, t - Tj - .3) * 1.6) * 34, [sx, sy] = shake(t, done, 20);
      const cx = X - (X - CX) / z + sx, cy = lerp(Y - lay(150, 60), CY, pull) + sy, hz = CY + (at(f) - cy) * z;
      const sky = g.createLinearGradient(0, 0, 0, H), hs = clamp(hz / H, .3, 1); sky.addColorStop(0, PAL.night); sky.addColorStop(hs * .45, mix(PAL.night, mix(PAL.deep, PAL.violet, .25), .4 + .3 * warm - .3 * space)); sky.addColorStop(hs * .85, mix(mix(PAL.deep, mix(PAL.violet, PAL.pink, .5), .2 + .3 * warm), PAL.night, .55 * space)); sky.addColorStop(hs, mix(PAL.dusk, mix(PAL.pink, PAL.orange, .4), .15 + .4 * warm));
      g.fillStyle = sky; g.fillRect(0, 0, W, H); stars(g, t, { alpha: .4 + .6 * up, y1: H * .62, n: 170, dx: t * 5 });
      camera(g, cx, cy, z, 0, () => {
        if (far > .25) {                                              // high enough to see that the earth is round
          const R = lerp(9000, lay(1500, 1700), far), y = at(f), k = clamp((1 - sc(f)) * 1.3 - .3); g.globalAlpha = k; g.save(); g.shadowColor = PAL.sky; g.shadowBlur = 90; g.fillStyle = mix(PAL.sky, PAL.deep, .55); g.beginPath(); g.arc(X, y + R, R, 0, 7); g.fill(); g.restore(); g.fillStyle = mix(PAL.deep, PAL.night, .35); g.beginPath(); g.arc(X, y + R + 10, R, 0, 7); g.fill();
          for (let i = 0; i < 260; i++) { const an = (hash(i, 1, 41) - .5) * 1.5, rr = R - 16 - hash(i, 2, 41) ** 1.6 * 420; g.globalAlpha = k * (.3 + .6 * hash(i, 3, 41)); g.fillStyle = hash(i, 4, 41) > .8 ? PAL.pink : PAL.gold; const q = 3 + Math.floor(hash(i, 5, 41) * 2) * 3; g.fillRect(X + Math.sin(an) * rr, y + R + 10 - Math.cos(an) * rr, q, q); } g.globalAlpha = 1;
        }
        city(g, f, 0, t); clouds(g, f, t, false); city(g, f, 1, t);
        const lean = d => X + sway * (sc(d) - sb) / (1 - sb), blur = 1 / (1 + Math.max(0, v - 20) / 40);
        let k = K - 1;                                              // far down, several floors share one row; a light keeps climbing
        for (let n = 1; k >= 0; k -= n) { let d0 = f - k - 1, y0 = at(d0); while (n < k && at(d0 + n) - y0 < 4.5) n = Math.ceil(n * 1.3); const d1 = d0 + n, y1 = at(d1); if (y0 > H * 1.3) break; slab(g, lean(d0), y0, y1, TW * sc(d0), TW * sc(d1), k, blur, clamp((y0 - Y) / lay(900, 600)), t > done ? .85 * Math.exp(-196 * ((y0 - Y) / V - 1.1 + ((t - done) % 2) * .8) ** 2) : 0); }
        if (blur < .9) for (let i = 0; i < 9; i++) { const gx = X + (hash(i, 71) - .5) * TW * .8; const gr = g.createLinearGradient(0, Y, 0, Y + V * .6); gr.addColorStop(0, rgba(INK[i % 6], .8 * (1 - blur))); gr.addColorStop(1, rgba(INK[i % 6], 0)); g.fillStyle = gr; g.beginPath(); g.moveTo(gx - 9, Y); g.lineTo(gx + 9, Y); g.lineTo(X + (gx - X) * .3, Y + V * .6); g.fill(); }
        if (fr > 0 && slow > 0) { const off = (K % 2 ? 1 : -1) * (1 - P(fr, 0, .55, E.out3)) * 640, d0 = f - K - 1; g.globalAlpha = 1; if (Math.abs(off) > 4) { const gr = g.createLinearGradient(X + off, 0, X + off * 2 + Math.sign(off) * TW, 0); gr.addColorStop(0, rgba(PAL.sky, .45)); gr.addColorStop(1, rgba(PAL.sky, 0)); g.fillStyle = gr; g.fillRect(Math.min(X + off, X + off * 2 + Math.sign(off) * TW), at(d0), Math.abs(off) + TW, at(d0 + 1) - at(d0)); } slab(g, X + off, at(d0), at(d0 + 1), TW * sc(d0), TW * sc(d0 + 1), K, 1, 0); }
        else if (fr > 0) slab(g, X, at(f - K - 1), at(f - K), TW, TW, K, blur, 0);
        const wild = clamp(v / 60), joke1 = t > Tj && t < Tj + 1;
        glow(g, X, Y - aw * .4, TW * 1.5, lead.color, .22 * (1 - .7 * far));
        for (let i = m - 1; i >= 0; i--) {
          const c = crew[i] || lead, [ox, row] = spot(i), lag = clamp(fr - .06 * row), base = Y - row * aw * .74 + (t >= done ? 0 : (f - K - P(fr, 0, .4)) * fh * slow), hop = Math.sin(Math.PI * P(lag, 0, .72)) * Math.min(fh * 2.3, 34) * (1 + row * .4) * slow + (t < done ? wild * (6 + 6 * Math.sin(t * 60 + i * 2)) : 0), land = t < done ? slow * Math.sin(Math.PI * P(lag, .72, 1)) * .14 : Math.sin(Math.PI * P(t, done, done + .3)) * .3;
          const cheer = t > done + .25 && !joke1, bob = cheer ? Math.max(0, Math.sin((t - done) * 6.283 - (row ? 0 : .5))) * (row ? 20 : 9) * (1 - P(t, Tj, Tj + .2) * .4) : 0;
          agent(g, { x: X + ox + sway * (1 + row * .5), y: base - hop - bob, w: aw, color: c.color, state: joke1 || (wild > .5 && t < done) ? 'wow' : cheer ? 'happy' : 'idle', look: joke1 ? [Math.sign(Math.sin((t - Tj) * 5)), .9] : [t < done ? (K % 2 ? -.9 : .9) * (1 - P(fr, .3, .6)) * slow : 0, t < done ? -.8 * wild : 0], blink: blinkAt(t, i + 4), mouth: cursorOn(t, i), sx: 1 + land * .7 - (t < done ? wild * .06 : 0), sy: 1 - land + (t < done ? wild * .08 : 0), rot: sway * .0025, glow: .45 });
        }
        clouds(g, f, t, true); city(g, f, 2, t);
      });
      const tx = lay(540, 560), ty = lay(465, 410);
      if (rule) { const al = Math.min(P(t, .1, .35), 1 - P(t, Tn - .2, Tn)); if (al > 0) para(g, rule, lay(540, 500), lay(420, 420), { font: F.pixel(lay(64, 60)), alpha: al, maxW: lay(860, 790), shadow: PAL.night }); }
      if (t > Tn) {                                                   // the count runs with the building and stops with it
        const hit = t >= done ? 1 + .1 * (1 - P(t, done, done + .3, E.out3)) : 1; g.save(); g.globalAlpha = P(t, Tn, Tn + .2); g.translate(tx, ty - 100); g.scale(hit, hit);
        bigNumber(g, fmtInt(t >= done ? big : big * F0 / N), 0, 100, lay(225, 240), 9, 0, { sc: pop, sh: 'solid', maxW: lay(900, 860) }); g.restore();
        text(g, unit, tx, ty + 124, { font: F.pixel(60), fill: PAL.gold, alpha: P(t, Tn, Tn + .2), maxW: 860 });
      }
      
      if (t > Tj) para(g, joke, tx, ty + lay(232, 236), { shadow: PAL.night, font: F.pixel(56), maxW: lay(880, 860), alpha: P(t, Tj, Tj + .1) });
      return { flash: t >= done && t < done + .22 ? .28 * (1 - (t - done) / .22) : 0, flashColor: PAL.pink, bloom: .6 };
    },
    sfx(s, t0) {
      let last = -1; for (let k = 1; k <= Math.min(N, 400); k++) { const t = when(k); if (t - last < .055 || t > done - .05) continue; last = t; if (rate(t) < 9) { s.stamp(t0 + t - .05, .55); s.whoosh(t0 + t - .3, .25, .3, false, k % 2 ? .5 : -.5); } else s.pop(t0 + t, 55 + 30 * P(t, from, done), .35, k % 2 ? .3 : -.3); }
      s.whoosh(t0 + done - .8, .9, .7); s.sparkle(t0 + done + .15, .6, 84); s.tape(t0 + Tj, .45, .8); s.whoosh(t0 + Tj + .1, .5, .3, true);
    },
  };
}
