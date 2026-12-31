import { W, H, WIDE, CX, CY, PAL, E, P, clamp, lerp, hash, lay, tr, text, para, wrap, camera, shake, glow, sky, stars, mix, rgba, F, fmtInt, fmtBig, fmtDate, numGrid, numDraw, note, blinkAt, cursorOn, readTime, evenBeats, snug } from '/engine/index.js';

// A few messages fall like the first drops of rain, one letter each. A pause. Then the sky opens: a wall of characters,
// a flood that lifts everyone, and a number too long for one line.
const CW = 18, CH = 26, GL = [...'abcdefghijklmnopqrstuvwxyz{}()[]<>=+*/;:.,_#&|~?!$%@^'], INK = [PAL.mint, PAL.sky, PAL.violet, PAL.paper];
let sheet = null;                                                     // the letters, drawn once: thousands are stamped per frame
const letters = () => { if (sheet) return sheet; const c = document.createElement('canvas'); c.width = GL.length * CW; c.height = INK.length * CH; const x = c.getContext('2d'); x.font = F.pixelMono(24); x.textAlign = 'center'; INK.forEach((k, r) => { x.fillStyle = k; GL.forEach((l, i) => x.fillText(l, (i + .5) * CW, r * CH + 20)); }); return (sheet = c); };

export function tokens(ctx) {
  const { D, agents, lead, say, have, accent } = ctx, agent = snug(ctx.agent), K = D.tokens || {}, total = K.total;
  if (!have('tokens') || !(total > 0)) return null;
  const S = letters(), stamp = (g, n, ink, x, y, k = 1) => g.drawImage(S, (n % GL.length) * CW, ink * CH, CW, CH, x, y, CW * k, CH * k);
  const pop = parseInt(accent.slice(1, 3), 16) + parseInt(accent.slice(5), 16) > 420 ? PAL.violet : accent;
  const asked = have('together') && D.together?.prompts > 0 ? D.together.prompts : null, day = K.busiest_day;
  const rule = asked ? say('tokens.asked', tr(`you sent ${fmtInt(asked)} message${asked === 1 ? '' : 's'}.`, `你说了 ${fmtInt(asked)} 句话。`)) : say('tokens.began', tr('it began with a few words.', '一开始，是你的几句话。'));
  const unit = say('tokens.unit', tr('tokens', 'token'));
  // the second fact: the biggest day, or how many models shared the work
  const fact = day?.tokens > 0 && day.date ? say('tokens.day', tr(`${fmtBig(day.tokens)} on ${fmtDate(day.date)}.\nthey still talk about it.`, `光 ${fmtDate(day.date)}就有 ${fmtBig(day.tokens)}，\n至今还在念叨。`))
    : K.models_used > 1 ? say('tokens.models', tr(`${K.models_used} models shared it,\nin shifts.`, `${K.models_used} 个模型轮流上，\n谁都没喊累。`)) : null;
  const says = fact ? fact.split('\n').flatMap(l => wrap(S.getContext('2d'), l, F.pixel(56), lay(860, 1500))) : [];   // one sentence, its second half a beat later

  // the number in groups of three: stacked in portrait, in a row in landscape. The space hides each group from numDraw's own report
  const full = fmtInt(total), parts = full.split(/(?<=,)/), nP = parts.length, grids = parts.map(p => numGrid(p + ' ', 18)), wide = p => p.length * 14.4;
  const pitch = Math.min(262, 780 / nP), u = Math.floor(WIDE ? Math.min(12, 1680 / wide(full)) : pitch * .95 / 18), x0 = WIDE ? Math.round((W - wide(full) * u) / 2) : 96, y0 = lay(1000 - pitch * (nP - 1) - 18 * u, 180);
  const p3 = p => p.replace(',', '').length, place = i => (WIDE ? [x0 + Math.round(wide(parts.slice(0, i).join('')) * u), y0] : [x0 + Math.round((3 - p3(parts[i])) * 14.4 * u), Math.round(y0 + i * pitch)]);
  const pour = Math.max(4, Math.ceil((.3 + readTime(rule) + 1.2) / 2 - 1e-6) * 2), land = i => pour + .15 + i * .18, Tn = land(nP - 1) + .15, Tf = Tn + .9, at = i => Tf + i * 1.3, Tj = at(says.length - 1), dur = evenBeats(Math.max(fact ? Tj + 2 : Tn + 2.6, Tn + readTime(full, ...says) + 1));
  const sea = lay(1224, 690), LX = lay(790, 960), aw = lay(250, 230), crew = agents.slice(0, 5), m = crew.length || 1;
  const seat = i => (i ? [LX + lay([-300, -470, -630, 190][i - 1], [-300, 300, -560, 560][i - 1]), 126] : [LX, aw]);
  const rough = t => .42 + 1.6 * Math.exp(-Math.max(0, t - pour - .7) * 1.5), level = t => lerp(H + 260, sea, P(t, pour + .1, pour + 1.1, E.out3));
  const swell = (x, t) => (Math.sin(x * .006 + t * 1.9) * 20 + Math.sin(x * .013 - t * 2.7) * 11) * rough(t);
  const nDrop = Math.min(asked || 20, 160), drops = Array.from({ length: nDrop }, (_, i) => ({ at: i ? .35 + (pour - 1.45) * Math.sqrt((i + hash(i, 1)) / nDrop) : .5, x: i ? (hash(i, 2) - .5) * lay(620, 1080) : 0 }));

  return {
    id: 'tokens', dur, mood: 'drive', cues: [{ at: pour, kind: 'drop' }],
    draw(g, t) {
      const z = lerp(1.85, 1, P(t, pour - .1, pour + 1.1, E.io3)) * (1 + .02 * P(t, pour + 1, dur)), wet = P(t, pour, pour + .8), [sx, sy] = shake(t, pour + .05, 30), yS = level(t);
      const cx = LX - (lerp(CX, LX, P(t, pour, pour + 1.1, E.io3)) - CX) / z + sx, cy = sea - (lerp(lay(1290, 760), sea, P(t, pour, pour + 1.1, E.io3)) - CY) / z + sy;
      sky(g, mix(PAL.night, PAL.deep, .3 * wet), mix(PAL.deep, PAL.dusk, .35 + .3 * wet)); stars(g, t, { y1: H * .6, alpha: 1 - .5 * wet, dx: t * 4 });
      const dark = P(t, pour - .7, pour - .05, E.in2) * (1 - P(t, pour, pour + .5)), wow = t > pour - .5 && t < pour + 1.6;
      camera(g, cx, cy, z, 0, () => {
        const mx = LX + lay(190, 330), my = sea - lay(300, 300), mr = lay(62, 86), gone = 1 - P(t, pour - .05, pour + .12); glow(g, mx, my, mr * 6, PAL.sky, .3 * gone); g.fillStyle = mix(PAL.paper, PAL.sky, .3); for (let r = -5; r <= 5; r++) { const w = Math.sqrt(30 - r * r) * mr / 5.5; g.globalAlpha = gone; g.fillRect(mx - w, my + (r - .5) * mr / 5.5, w * 2, mr / 5.5 + .5); } g.globalAlpha = 1;
        for (let l = 0; l < 2; l++) { g.fillStyle = mix(PAL.dusk, PAL.night, l ? .72 : .4); g.beginPath(); g.moveTo(-W, H * 3); for (let x = -W; x <= W * 2; x += 40) g.lineTo(x, sea + (l ? 6 : -50) + Math.round((((x - LX) / lay(300, 420)) ** 2 * 26 * (l ? 1 : -.6) + (hash(x, l, 4) - .5) * 16 * (l ? Math.min(1, Math.abs(x - LX) / 400) : 1)) / 8) * 8); g.lineTo(W * 2, H * 3); g.fill(); }
        drops.forEach((d, i) => {                                      // one letter for every message, up to a skyful
          const k = (t - d.at) / .5, x = LX + d.x, floor = sea - (Math.abs(d.x) < aw / 2 ? aw * .74 : -6); if (k < 0 || k > 1.7) return;
          if (k < 1) { const y = lerp(floor - 900, floor - 30, k), seen = clamp((CY + (y - 90 - cy) * z - lay(490, 290)) / 60); g.globalAlpha = .28 * seen; g.fillStyle = PAL.mint; g.fillRect(x - 1.5, y - 90, 3, 90); g.globalAlpha = seen; stamp(g, Math.floor(hash(i, 3) * 26), i % 3 ? 0 : 1, x - 16, y - 23, 1.75); g.globalAlpha = 1; }
          else { const q = (k - 1) / .7; g.globalAlpha = 1 - q; g.fillStyle = PAL.mint; for (const s of [-1, 1]) g.fillRect(x + s * (8 + q * 46) - 3, floor - 60 * q * (1 - q) * 1.6 - 6, 6, 6); g.globalAlpha = 1; }
        });
        const hit = drops.reduce((a, d) => Math.max(a, Math.abs(d.x) < aw / 2 && t > d.at + .5 ? Math.exp(-(t - d.at - .5) * 9) : 0), 0), first = t < drops[0].at + .5;
        for (let i = m - 1; i >= 0; i--) {
          const [x, w] = seat(i), c = crew[i] || lead, lift = cy + (yS + swell(x, t) - CY) / z, fl = clamp((sea + 8 - lift) / 30 + (t > pour + .8 ? 1 : 0)), y = Math.min(sea + 8, lift + w * .13), tilt = (Math.sin(t * 1.7 + i * 1.3) * .1 * rough(t) + Math.cos(x * .006 + t * 1.9) * .05) * fl;
          const calm = t > pour - 1.05 && t < pour - .5, glad = calm || (t > Tn + .2 && (!fact || t < Tf || t > Tj + .1));
          agent(g, { x, y, w, color: c.color, state: wow ? 'wow' : glad ? 'happy' : 'idle', look: t < pour - 1 ? [Math.sin(t * 2.3 + i) * .5, first || hit > .1 ? -1 : -.5] : wow ? [0, -1] : t > Tf && t < Tj ? [lay(-.7, 0), 1] : [0, 0], blink: hit > .6 && !i ? 1 : blinkAt(t, i + 2), mouth: cursorOn(t, i), rot: tilt, sx: 1 + (i ? 0 : hit * .07), sy: 1 - (i ? 0 : hit * .12), glow: .5, dim: dark * .35 });
        }
      });
      if (dark > 0) { const q = g.createLinearGradient(0, 0, 0, H * .7); q.addColorStop(0, rgba(PAL.night, .95 * dark)); q.addColorStop(1, rgba(PAL.night, 0)); g.fillStyle = q; g.fillRect(0, 0, W, H); }
      const face = P(t, pour - .1, pour + .16) * (H + 500);            // the rain: columns of letters, brightest at their lower end
      if (face > 0) { const dens = lerp(.9, .1, P(t, pour + .5, pour + 1.5)), soft = lerp(1, .5, P(t, pour + .3, pour + 1.2)); for (let i = 0; i < W / CW; i++) {
        const v = 1500 + hash(i, 61) * 1300, len = 9 + Math.floor(hash(i, 62) * 14), off = Math.floor((t * v) / CH); for (let j = 0; j * CH < Math.min(face - hash(i, 65) * 300, yS); j++) { const n = j - off + 4000, seg = Math.floor(n / len), q = (n - seg * len) / len; if (hash(i, seg, 63) > dens) continue; g.globalAlpha = (.12 + .88 * q * q) * soft; stamp(g, Math.floor(hash(i, n, 64) * 54), q > .88 ? 3 : i % 3 ? 0 : 1, i * CW, j * CH); } }
        const near = 1 - P(t, pour + .35, pour + .9); if (near > 0) for (let i = 0; i < W / 54; i++) for (let j = 0; j < 9; j++) { const y = ((hash(i, 71) * 3000 + (t - pour) * (3200 + hash(i, 72) * 1500)) % 3000) - 900 + j * 76; if (y > face || y > yS || hash(i, 73) > .55) continue; g.globalAlpha = near * (j / 9 + .1); stamp(g, Math.floor(hash(i, j, 74) * 54), j === 8 ? 3 : 0, i * 54, y, 3); }   // and some of it very close
        g.globalAlpha = 1; }
      parts.forEach((p, i) => { const d = t - land(i); if (d < 0) return; const [x, y] = place(i), k = P(d, 0, .13, E.in2), bob = Math.round(Math.sin(t * 1.9 + i * .8) * 4 * P(d, .4, 1.5));
        numDraw(g, grids[i], x + Math.round((1 - k) * lay(900, 0)), y - Math.round((1 - k) * lay(0, 260)) + bob, u, { c: PAL.paper, sh: 'solid', sc: pop, depth: 2, alpha: clamp(k * 2), show: c => ({ on: c < p.length, dy: 0 }) }); });
      if (t > Tn) note(g, full, x0, WIDE ? y0 + 18 * u : 1000, WIDE ? wide(full) * u : 57 * u, WIDE ? 18 * u : 1000 - y0);
      if (yS < H) {                                                   // the sea, in letters
        const w0 = P(t, Tf - .5, Tf + .4, E.io3), n = Math.ceil(W / CW), tx = lay(500, 960), ty = lay(1400, 880), hw = lay(380, 420), hh = lay(100, 92);
        const path = dy => { g.beginPath(); g.moveTo(0, H); for (let i = 0; i <= n; i++) { const y = yS + swell(i * CW, t) + dy; g.lineTo(i * CW, y); g.lineTo((i + 1) * CW, y); } g.lineTo(W, H); g.fill(); };
        const q = g.createLinearGradient(0, yS, 0, H); q.addColorStop(0, mix(PAL.sky, PAL.deep, .62)); q.addColorStop(.35, mix(PAL.dusk, PAL.night, .5)); q.addColorStop(1, PAL.night); g.fillStyle = q; path(0);
        for (let i = 0; i < n; i++) { const sw = swell(i * CW, t); for (let j = 0; yS + j * CH < H + 20; j++) {
          const y = yS + 4 + j * CH + sw * Math.exp(-j * .16), cur = Math.sin(i * .11 + t * 1.3 + Math.sin(j * .35 + t * .6) * 1.4) * .5 + .5, box = fact ? clamp(1.4 - Math.max(Math.abs(i * CW - tx) / hw, Math.abs(y - ty) / hh)) * 2.5 * w0 : 0;
          const a = (j === 0 ? 1 : (.3 + .6 * cur) * Math.exp(-j * .03)) * (1 - .9 * clamp(box)); if (a < .05) continue; g.globalAlpha = a;
          stamp(g, Math.floor(hash(i, j, Math.floor(t * 1.5 + hash(i, j) * 9)) * 54), j === 0 ? 3 : hash(i, j, 5) > .4 ? 0 : 1, i * CW, y); } }
        g.globalAlpha = 1;
        says.forEach((l, i) => { if (t > at(i)) text(g, l, tx, ty + 22 + (i - (says.length - 1) / 2) * 76, { font: F.pixel(56), alpha: P(t, at(i), at(i) + .2), fill: i && i === says.length - 1 ? PAL.mint : PAL.paper, shadow: PAL.night }); });
      }
      const ra = Math.min(P(t, .1, .35), 1 - P(t, pour, pour + .12)); if (ra > 0) para(g, rule, lay(540, 960), lay(440, 250), { font: F.pixel(64), alpha: ra, maxW: lay(880, 1500) });
      if (t > pour + .15) text(g, unit, x0 + 4, lay(1086, y0 + 18 * u + 100), { font: F.pixel(lay(66, 64)), align: 'left', fill: PAL.gold, alpha: P(t, pour + .15, pour + .3), shadow: PAL.night });
      const thump = parts.reduce((a, _, i) => Math.max(a, t >= land(i) + .13 ? .1 * Math.exp(-(t - land(i) - .13) * 9) : 0), 0);
      return { flash: Math.max(thump, t >= pour && t < pour + .3 ? .5 * (1 - (t - pour) / .3) : 0), flashColor: PAL.mint, bloom: .55 };
    },
    sfx(s, t0) {
      drops.forEach((d, i) => { if (i < 8 || i % Math.ceil(nDrop / 26) === 0) s.pluck(t0 + d.at + .5, 76 + [0, 3, 7, 10, 12][i % 5], i ? .3 : .6, .25, clamp(d.x / 400, -.8, .8)); });
      s.whoosh(t0 + pour - .5, .7, 1); s.whoosh(t0 + pour + .1, 1.6, .8, true); parts.forEach((_, i) => s.stamp(t0 + land(i) + .12, .8)); if (fact) { s.whoosh(t0 + Tf - .4, .8, .35, true); s.pop(t0 + Tj, 79, .7); s.pop(t0 + Tj + .12, 84, .6); }
    },
  };
}
