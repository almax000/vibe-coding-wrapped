import { W, H, CX, PAL, TAU, E, P, clamp, lerp, hash, lay, tr, wrap, text, measure, camera, shake, glow, sky, stars, mix, rgba, F, blinkAt, cursorOn, readTime, evenBeats, note, snug } from '/engine/index.js';

// A dark stage. Two searchlights hunt over something enormous and find only corners of it. The lead hops into the
// light, looks up, looks at you, jumps, and lands on the switch: the thing overhead is the title, and it is all lamps.
const DROP = 4, FLOOR = lay(1420, 948);                  // the drop sits on a bar line, where the band comes in
// in portrait the title ends above the phone app's column of buttons, so it may use the full width
const BOX = lay({ x: 540, y: 236, w: 920, h: 618 }, { x: 960, y: 92, w: 1600, h: 480 });

const grids = new Map();
/** a word as lamps: the pixel font at its own size, one cell a pixel; Latin strokes are thickened by half a cell */
function lamps(s) {
  if (grids.has(s)) return grids.get(s);
  const c = document.createElement('canvas'); const set = x => { x.font = '12px "Fusion Pixel"'; x.letterSpacing = /[\u3400-\u9fff]/.test(s) ? '0px' : '1px'; }; let x = c.getContext('2d'); set(x); const w = c.width = Math.ceil(x.measureText(s).width) + 2; c.height = 18;
  x = c.getContext('2d', { willReadFrequently: true }); set(x); x.fillStyle = '#fff'; x.fillText(s, 1, 13);
  const d = x.getImageData(0, 0, w, 18).data, on = []; for (let j = 0; j < 18; j++) for (let i = 0; i < w; i++) if (d[(j * w + i) * 4 + 3] > 120) on.push([i, j]);
  const xs = on.map(p => p[0]), ys = on.map(p => p[1]), x0 = Math.min(...xs), y0 = Math.min(...ys), G = { on: on.map(([i, j]) => [i - x0, j - y0]), cols: Math.max(...xs) - x0 + 1, rows: Math.max(...ys) - y0 + 1 };
  grids.set(s, G); return G;
}
// words the browser's Chinese word list would cut in half
const WORDS = /(机器人|马戏团|大班主|爱乐乐团|结界|黄金档|连珠炮|惜字如金|总工程师|总指挥|星期[一二三四五六日]|巴别塔|联名款|巡逻队|项目之城|记忆宫殿|开始键|雷打不动|一句话|独守一城|一城|不断)/, SMALL = /^((the|a|an|of|by|in|and)( |$))+$/i;
/** the words of a title: the places where it may be broken */
export function pieces(s) { const cjk = /[\u3400-\u9fff]/.test(s); return cjk ? s.split(WORDS).flatMap(p => (WORDS.test(p) ? [p] : [...new Intl.Segmenter('zh', { granularity: 'word' }).segment(p)].map(q => q.segment))).filter(p => p.trim()).reduce((a, p) => { if (a.length && (/[一二两三四五六七八九十\d]$/.test(a.at(-1)) && /^[点个日人代句天次]/.test(p) || /^(的|了|们|[，。！？、：])/.test(p))) a[a.length - 1] += p; else a.push(p); return a; }, []) : s.split(/\s+(?![AP]\.?M\b)/i); }
/** the poster lockup: of every way to break the title into one to three lines, the one that fills the box best, each line as wide as it can be */
function lockup(s) {
  const cjk = /[\u3400-\u9fff]/.test(s), parts = pieces(s), sep = cjk ? '' : ' ', n = parts.length, tall = cjk ? 1.12 : 1.75; let best = null;
  const cuts = [[]]; for (let a = 1; a < n; a++) { cuts.push([a]); for (let b = a + 1; b < n; b++) cuts.push([a, b]); }
  for (const cut of cuts) {
    const at = [0, ...cut, n], str = at.slice(1).map((e, i) => parts.slice(at[i], e).join(sep)), g = str.map(lamps), top = cjk ? Math.min(...g.map(q => BOX.w / q.cols)) : lay(36, 38);
    let u = g.map(q => Math.min(BOX.w / q.cols, top)); const lo = Math.min(...u); u = u.map(v => Math.min(v, lo * 2.5)); u = u.map((v, i) => (SMALL.test(str[i]) ? Math.min(v, lo * .8, Math.min(...g.map((q, j) => (SMALL.test(str[j]) ? 1e9 : BOX.w / q.cols))) * .75) : v));
    const gap = lay(34, 30), tot = k => g.reduce((q, r, i) => q + r.rows * u[i] * k, 0), room = BOX.h - gap * (g.length - 1), k = Math.min(tall, room / tot(1)), f = Math.min(1, k);
    const lines = g.map((q, i) => ({ s: str[i], G: q, u: Math.max(2, Math.floor(u[i] * f)), v: Math.max(2, Math.floor(u[i] * Math.max(k, f))) })), area = lines.reduce((q, r) => q + r.G.cols * r.u * r.G.rows * r.v, 0) * (cjk && g.length > 1 && str.some(q => q.length < 2) ? .6 : 1) * (str.some(q => !SMALL.test(q) && / (of|the|a|by)$/i.test(q)) ? .8 : 1);
    if (!best || area > best.area) best = { area, lines, gap, h: lines.reduce((q, r) => q + r.G.rows * r.v, 0) + gap * (lines.length - 1) };
  }
  let y = BOX.y + (BOX.h - best.h) / 2; for (const l of best.lines) { l.w = l.G.cols * l.u; l.h = l.G.rows * l.v; l.x = Math.round(BOX.x - l.w / 2); l.y = Math.round(y); y += l.h + best.gap; } best.bottom = y - best.gap; return { ...best, cjk };
}

export function title(ctx) {
  const { agents, lead, say, title: won } = ctx, agent = snug(ctx.agent); if (!won) return null;
  const name = say('title.name', tr(won.en, won.zh)), why = say('title.why', tr(won.why_en, won.why_zh)), S = lockup(name);
  const hot = ctx.accent, pale = Math.min(...[1, 3, 5].map(i => parseInt(hot.slice(i, i + 2), 16))) > 190, side = mix(pale ? PAL.violet : hot, PAL.night, .3);
  const T = { why: DROP + .9 }, dur = evenBeats(Math.max(DROP + 4.5, T.why + .2 + readTime(name, why) + 1.2)), others = agents.slice(1, 7), mid = S.lines[0].y + S.h / 2;
  const hops = [.5, 1, 1.5], from = -lay(120, 160);         // the lead crosses to its mark on the beat
  const spot = (t, k) => [BOX.x + Math.sin(t * 1.55 + k * 2.6 + .6) * BOX.w * .43, mid + Math.sin(t * 2.3 + k * 1.9) * S.h * .33];

  const letters = (g, t, lit) => { for (const l of S.lines) {
    const dep = Math.round(clamp(l.u * .8, 8, 20)), fat = S.cjk ? l.u : Math.round(l.u * 1.45), sheen = ((t - DROP - 1) % 2.6) / 1.1 * (W + 900) - 300;
    const each = f => { for (const [i, j] of l.G.on) f(l.x + i * l.u, l.y + j * l.v, i, j); };
    if (lit) { const e = 12; g.fillStyle = PAL.night; each((x, y, i) => { if (t > DROP + Math.abs(x - BOX.x) / BOX.w * .6) g.fillRect(x - e, y - e, fat + dep + e * 2, l.v + dep + e * 2); });   // a dark bed keeps the letters clear of the rays
      g.fillStyle = side; each((x, y, i) => { if (t > DROP + Math.abs(x - BOX.x) / BOX.w * .6) for (let d = dep; d > 0; d -= 4) g.fillRect(x + d, y + d, fat, l.v); }); }
    each((x, y, i, j) => {
      if (!lit) { g.fillStyle = PAL.dusk; g.fillRect(x, y, fat, l.v); return; }
      const on = t - DROP - Math.abs(x - BOX.x) / BOX.w * .6; if (on < 0) return;
      const near = Math.abs(x + y * .6 - sheen) < 70, c = on < .14 || near ? '#ffffff' : mix(PAL.paper, PAL.gold, clamp((j / l.G.rows - .3) * 2.2));
      g.fillStyle = c; g.fillRect(x, y, fat, l.v);
      if (l.u > 15) { g.fillStyle = rgba('#ffffff', .35 + .35 * Math.sin(t * 5 + hash(i, j) * 40)); g.fillRect(x + l.u * .3, y + l.v * .3, l.u * .3, l.v * .3); }
    });
    if (lit && t > DROP + .35) note(g, l.s, l.x, l.y + l.h, l.w, l.h);
  } };
  const beam = (g, x0, y0, x1, y1, r, c, a) => {             // a cone of light with a pool at its end
    const d = Math.hypot(x1 - x0, y1 - y0), nx = -(y1 - y0) / d, ny = (x1 - x0) / d, gr = g.createLinearGradient(x0, y0, x1, y1); gr.addColorStop(0, rgba(c, a)); gr.addColorStop(1, rgba(c, a * .35));
    g.save(); g.globalCompositeOperation = 'lighter'; g.fillStyle = gr; g.beginPath(); g.moveTo(x0 - nx * 12, y0 - ny * 12); g.lineTo(x1 - nx * r, y1 - ny * r); g.lineTo(x1 + nx * r, y1 + ny * r); g.lineTo(x0 + nx * 12, y0 + ny * 12); g.fill(); g.restore();
  };

  const reason = (g, y, alpha) => {                         // one line, or two even ones: smaller type before another line, and no orphan
    const most = lay(810, 1500), least = lay(50, 46); let px = lay(62, 58), lines = [why]; const fits = l => l.every(q => measure(g, q, F.pixel(px)) <= most);
    while (px > least && !fits(lines)) px -= 2;
    if (!fits(lines)) {
      px = lay(60, 50); const c = why.split(/(?<=[，。；])/), k = c.findIndex((_, i) => c.slice(0, i + 1).join('').length > why.length * .3); lines = c.length > 1 && k < c.length - 1 ? [c.slice(0, k + 1).join(''), c.slice(k + 1).join('')] : null;
      if (!lines || !fits(lines)) { while ((lines = wrap(g, why, F.pixel(px), most)).length > 2 && px > 40) px -= 2; for (let mw = most, l; mw > 300 && (l = wrap(g, why, F.pixel(px), mw)).length === lines.length; mw -= 30) lines = l; }
    }
    lines.forEach((l, i) => text(g, l, CX, y - (lines.length > 1 ? 16 : 0) + i * px * 1.2, { font: F.pixel(px), alpha, stroke: PAL.night, lw: 18 }));
  };

  const confetti = (g, t) => {                              // two cannons, then a slow fall that never stops
    for (let i = 0; i < 170; i++) {
      const d = t - DROP, c = [PAL.gold, PAL.pink, PAL.mint, PAL.sky, hot, PAL.violet][i % 6], s = 12 + Math.floor(hash(i, 1) * 3) * 6; let x, y;
      if (i < 90) { const sd = i % 2 ? 1 : -1, a = 1.0 + hash(i, 2) * .5, v = lay(1500, 1300) * (.6 + hash(i, 3)), dr = 1 - Math.exp(-d * 2.2); x = CX + sd * (W * .55 - Math.cos(a) * v * dr * .9); y = FLOOR - Math.sin(a) * v * dr * .9 + 90 * d * d + 40 * d; }
      else { x = hash(i, 4) * W + Math.sin(d * 1.3 + i) * 40; y = (hash(i, 5) * 1.3 * H + d * (150 + hash(i, 6) * 150)) % (H * 1.3) - H * .3 * (1 - P(d, 0, 1)); if (d < .8) continue; }
      g.globalAlpha = .95; g.fillStyle = c; const f = Math.cos(d * (3 + hash(i, 7) * 5) + i); g.fillRect(x - s / 2, y - s * Math.abs(f) / 2, s, Math.max(3, s * Math.abs(f)));
    }
    g.globalAlpha = 1;
  };

  return {
    id: 'title', dur, mood: 'peak', cues: [{ at: DROP, kind: 'drop' }],
    draw(g, t) {
      const lit = t >= DROP, k = P(t, DROP, DROP + .5, E.out3), [sx, sy] = shake(t, DROP, 26), R = lay(135, 150);
      sky(g, mix(PAL.night, mix(PAL.deep, PAL.violet, .3), k * .5), mix(PAL.night, mix(PAL.dusk, PAL.violet, .3), .25 + k * .4)); stars(g, t, { alpha: .5 + k * .3, y1: FLOOR, dx: t * 5 });
      const push = lit ? 1.05 - .05 * k + .018 * P(t, DROP + .5, dur) : lerp(.96, 1.05, P(t, 0, DROP, E.io3));
      camera(g, CX + sx, H / 2 + sy, push, 0, () => {
        if (lit) {                                             // the burst behind the letters
          g.save(); g.translate(BOX.x, FLOOR - lay(150, 110)); g.globalCompositeOperation = 'lighter'; const n = 24, len = Math.hypot(W, H) * .9;
          for (let i = 0; i < n; i++) { const a = i / n * TAU + t * .09, w = TAU / n * .27, gr = g.createRadialGradient(0, 0, 60, 0, 0, len * k); const c = i % 2 ? (pale ? PAL.violet : hot) : PAL.violet; gr.addColorStop(0, rgba(c, .55)); gr.addColorStop(.3, rgba(c, .2)); gr.addColorStop(1, rgba(PAL.violet, .1)); g.fillStyle = gr; g.beginPath(); g.moveTo(0, 0); g.lineTo(Math.cos(a - w) * len, Math.sin(a - w) * len); g.lineTo(Math.cos(a + w) * len, Math.sin(a + w) * len); g.fill(); }
          g.restore();
        }
        const fl = g.createLinearGradient(0, FLOOR - 40, 0, H * 1.1); fl.addColorStop(0, mix(PAL.deep, PAL.dusk, k)); fl.addColorStop(1, PAL.night); g.fillStyle = fl; g.fillRect(-W, FLOOR - lay(70, 48), W * 3, H);
        g.fillStyle = mix(PAL.dusk, PAL.gold, k); for (let i = -2; i < 40; i++) if (!lit || (i + Math.floor(t * 8)) % 4) g.fillRect(i * lay(54, 60), FLOOR + lay(74, 40), 14, 14);   // footlights, chasing once lit
        if (!lit) {
          letters(g, t, false); g.save(); g.globalAlpha = .9; g.fillStyle = PAL.night; g.fillRect(-W, BOX.y - 60, W * 3, BOX.h + 90); g.restore();
          for (let q = 0; q < 2; q++) {                        // what the searchlights find
            const a = P(t, q * .15, q * .15 + .1), out = 1 - P(t, DROP - .22, DROP - .12), [x, y] = spot(t, q), x0 = q ? W + 40 : -40; if (a * out <= 0) continue;
            g.save(); g.globalAlpha = a * out; g.beginPath(); g.arc(x, y, R, 0, TAU); g.clip(); g.fillStyle = rgba(PAL.dusk, .75); g.fillRect(x - R, y - R, R * 2, R * 2);
            for (const l of S.lines) { g.fillStyle = PAL.paper; for (const [i, j] of l.G.on) g.fillRect(l.x + i * l.u, l.y + j * l.v, S.cjk ? l.u : Math.round(l.u * 1.45), l.v); } g.restore();
            beam(g, x0, FLOOR, x, y, R, PAL.sky, .3 * a * out);
          }
        } else { confetti(g, t); letters(g, t, true); }
      });
      // the lead: three hops in, a look up, a look at you, and the jump
      const w = others.length ? lay(290, 240) : lay(380, 270), hop = hops.filter(h => t >= h).length, hp = hop ? clamp((t - hops[hop - 1]) / .36) : 0, x = hop ? lerp(from, CX, (hop - 1 + E.io3(hp)) / 3) : from;
      const crouch = P(t, 3.1, 3.45, E.out2) * (1 - P(t, 3.5, 3.56)), up = t > 3.5 && t < DROP ? Math.sin((t - 3.5) / .5 * Math.PI) * lay(330, 200) : 0, land = t >= DROP ? Math.exp(-(t - DROP) * 9) : 0;
      const beat = lit ? Math.abs(Math.sin((t - DROP) * Math.PI)) : 0, y = FLOOR - Math.sin(hp * Math.PI) * lay(90, 70) - up - (t > DROP + .5 ? beat * lay(64, 44) : 0), sq = 1 - crouch * .28 - land * .35 + (up ? .1 : 0);
      if (!lit) glow(g, x, FLOOR - w * .4, w * 1.3, lead.color, .22); else glow(g, CX, FLOOR - w * .4, w * 2.2, PAL.gold, .2);
      if (lit) others.forEach((o, i) => { const sd = i % 2 ? 1 : -1, r = Math.floor(i / 2), n = Math.ceil(others.length / 2), a = P(t, DROP + .15 + i * .1, DROP + .3 + i * .1), step = lay(385 / n, 230); agent(g, { x: CX + sd * (lay(20, 40) + step * (r + 1) + lay(n === 1 ? -110 : 30, 0)), y: FLOOR - 14 - Math.abs(Math.sin((t - DROP) * Math.PI + (i + 1) * .7)) * 40 * a, w: lay(Math.min(170, step * .92), 160), color: o.color, state: 'happy', alpha: a, glow: .35 }); });
      g.fillStyle = rgba(PAL.night, .5); g.beginPath(); g.ellipse(x, FLOOR + 4, w * .5 * (1 - (FLOOR - y) / 900), 14, 0, 0, TAU); g.fill();
      agent(g, { x, y, w, color: lead.color, sx: 2 - sq, sy: sq, state: lit ? 'happy' : up ? 'wow' : 'idle', look: t < 1.9 ? [.8, 0] : t < 2.6 ? [0, -1] : [0, .15], blink: t > 2.75 && t < 2.9 ? 1 : lit ? 0 : blinkAt(t, 4), mouth: lit ? 1 : cursorOn(t), glow: .5, rot: lit ? Math.sin((t - DROP) * Math.PI) * .05 : 0 });
      // the hall: a sea of small lights that come up with the sign
      for (let i = 0; i < 190; i++) { const r = hash(i, 11), yy = lerp(FLOOR + lay(130, 74), H + 10, Math.sqrt(r)), s = lerp(5, lay(24, 16), r * r), on = P(t, DROP + hash(i, 12) * .8, DROP + .2 + hash(i, 12) * .8); g.globalAlpha = (.12 + .75 * on) * (.6 + .4 * Math.sin(t * 3 + i)); g.fillStyle = i % 5 ? PAL.gold : PAL.pink; g.fillRect(hash(i, 13) * W + Math.sin(t * Math.PI / 2 + r * 3) * 16 * (.4 + on), yy, s, s); }
      g.globalAlpha = 1;
      if (t > T.why) reason(g, S.bottom + lay(116, 98), P(t, T.why, T.why + .25));
      return { bloom: lit ? .55 : .7, flash: lit ? .75 * (1 - P(t, DROP, DROP + .35)) : 0, flashColor: '#ffffff' };
    },
    sfx(s, t0) { hops.forEach((h, i) => s.pop(t0 + h + .3, 60 + i * 3, .8)); s.stamp(t0 + .05, .4); s.tick(t0 + 2.8, 1, true); s.whoosh(t0 + 3.5, .4, .8); s.stamp(t0 + DROP, 1); s.sparkle(t0 + DROP + .1, 1, 84); s.sparkle(t0 + T.why, .6, 88); s.whoosh(t0 + DROP, 1.2, .6, true); },
  };
}
