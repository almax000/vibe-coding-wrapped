// The camera falls back once more: the sky is full of windows, and in every one of them a piece of this film goes on. They make room, everybody waves, and the cursor is there again.
// Or, for somebody who wants no invitation at the end (ctx.last is null), they make room for the name: its window comes forward on the same beat
import { WIDE, W, H, CX, lay, PAL, E, P, F, clamp, lerp, hash, mix, rgba, glow, cursorOn, dotted, measure, note } from '/engine/index.js';
import { FL, S8, S16, act, bump, glance, say, sparks, squash, thud } from '../base.js';
import { hoof } from '../sounds.js';

const Y = FL + 6, ALL = 2, PART = [2.125, 2.5], CALL = 2.5, TYPE = 2.75, ENTER = 4, BAR = 15, ROOM = lay(936, 1640), HW = H / W, SAY = lay(748, 440), WHERE = lay([946, 1030], [636, 636]);
// where a window hangs in the sky, the middle of it and how wide: the first is the one the camera comes out of. And where it goes when there is something to be said
const SKY = lay([[540, 660, 380], [196, 520, 236], [884, 520, 236], [196, 980, 236], [884, 980, 236], [540, 150, 150], [540, 1134, 122], [364, 150, 150], [716, 150, 150], [394, 1134, 122], [686, 1134, 122], [188, 150, 150], [892, 150, 150], [54, 150, 88], [1026, 150, 88]], [[960, 322, 520], [500, 336, 330], [1420, 336, 330], [748, 92, 262], [1172, 92, 262], [748, 566, 262], [1172, 566, 262], [452, 136, 244], [1468, 136, 244], [452, 540, 244], [1468, 540, 244], [186, 236, 226], [1734, 236, 226], [186, 436, 226], [1734, 436, 226], [196, 618, 200], [1724, 618, 200], [206, 82, 188], [1714, 82, 188]]);
const LINE = [[840, 112], [1080, 112], [600, 112], [1320, 112], [360, 112], [1560, 112], [120, 112], [1800, 112], [120, 268], [1800, 268], [360, 268], [1560, 268], [600, 268], [1320, 268], [840, 268], [1080, 268], [140, 720], [1780, 720], [330, 720]].map(([x, y]) => [x, y, 212]);
/** in portrait n windows hang in two rows over the words; or, when there are no words, down both sides of the name and in a row above it */
const rows = (n, words) => { if (!words) return [[540, 0, 1], ...[300, 590, 880, 1170].flatMap(y => [[126, y, 160], [954, y, 160]]), ...[540, 405, 675, 270, 810, 135, 945].map(x => [x, 104, 104])]; const up = Math.ceil(n / 2), w = Math.min(150, 1000 / up - 22), h = w * HW; return Array.from({ length: n }, (_, k) => { const r = +(k >= up), m = r ? n - up : up; return [CX + ((r ? k - up : k) - (m - 1) / 2) * (w + 22), 634 - h / 2 - (1 - r) * (h + 44), w]; }); };
/** where the window with the name goes, when it has the last word */
const FRONT = lay([540, 700, 500], [960, 464, 864]);
/** the windows open quicker and quicker, from the last one back; then there is half a second of nothing before they all light up at once */
const OPEN = [1.5, 1.375, 1.25, 1.125, 1, .875, .75, .5, .25, 0, -.25, -.5, -.75, -.8, -.85, -.9, -.95, -1];

export function outro(ctx) {
  const { agent, agents, lead, by } = ctx, last = ctx.last, m = Math.min(SKY.length, ctx.reel?.length || 0) - 1, from = Math.max(0, (ctx.reel?.length || 0) - SKY.length);
  const EDGE = WIDE ? LINE : rows(Math.max(0, m) + 1, !!last);
  // told in order, but the one just seen is in the middle
  const win = Array.from({ length: Math.max(0, m) + 1 }, (_, k) => (k ? { s: ctx.reel?.[from + k - 1], at: OPEN[Math.max(0, m - k)], sky: SKY[k], edge: EDGE[k] } : { s: ctx.reel?.at(-1), at: -9, sky: SKY[0], edge: EDGE[0] }));
  // each goes to the place that lies nearest, so that they do not get in each other's way: change two over as long as it makes the whole way shorter
  const way = (a, b) => (a.sky[0] - b[0]) ** 2 + (a.sky[1] - b[1]) ** 2; if (!last) win[0].edge = FRONT; for (let again = true; again;) { again = false; for (let i = last ? 0 : 1; i < win.length; i++) for (let j = i + 1; j < win.length; j++) { const p = win[i], q = win[j]; if (way(p, q.edge) + way(q, p.edge) < way(p, p.edge) + way(q, q.edge) - 1) { [p.edge, q.edge] = [q.edge, p.edge]; again = true; } } }
  const place = (w, k, t) => { const v = P(t, PART[0] + .012 * k, PART[1], E.io3), q = [0, 1, 2].map(i => lerp(w.sky[i], w.edge[i], v)), f = P(t, -.2, .6); return { x: q[0] + 5 * f * Math.sin(t * 1.3 + k * 2.1), y: q[1] + 7 * f * Math.sin(t * 1.7 + k * 1.3) - 70 * bump(v) * (k % 2 ? 1 : .5), w: q[2], h: q[2] * HW }; };
  const colors = agents.map(a => a.color), crowd = lay([[-154, 116], [156, 120], [-278, 104], [282, 108], [-394, 112], [398, 108], [-492, 84], [494, 86]], [[-168, 128], [168, 132], [-300, 104], [304, 108], [-432, 122], [436, 116], [-560, 96], [562, 98], [-684, 118], [688, 122], [-808, 92], [812, 94], [-908, 84], [912, 86]]).map(([x, w], k) => ({ x: CX + x, w, k, c: k < 2 * (colors.length - 1) ? colors[1 + k % Math.max(1, colors.length - 1)] : colors[Math.floor(hash(k, 3) * colors.length)] || lead.color }));
  const joy = (t, k) => { const big = t >= ALL && t < ALL + .5 ? 74 * bump((t - ALL) / .46) : t >= ENTER && t < ENTER + 1 ? 104 * bump(((t - ENTER) % .5) / .48) * (t < ENTER + .5 ? 1 : .6) : 0; return big || (16 + 12 * hash(k, 9)) * bump((((t * 2 + k * .25) % 1 + 1) % 1) / .7); };
  const pose = t => { const p = { x: CX, y: Y - joy(t, 0) * .8, w: 176, color: lead.color, state: 'happy', look: t < PART[0] ? [Math.sin(t * 5) * .8, -1] : [0, -.6], glow: .5, rot: 0 }; return squash(p, .14 * thud(t, ALL + .46) + .16 * thud(t, ENTER + .48)); };
  // two lines of one width, as large as there is room for: what this was, and where it comes from. The name in the address is what gets typed
  const fit = (g, s, most) => { let px = most; while (px > 48 && measure(g, s, F.pixel(px)) > ROOM) px -= 12; return px; }; let big = 0, small = 0;
  const pads = win.map(() => null), pad = (k, w) => { const q = Math.round(w) * 2; let c = pads[k]; if (!c) { c = pads[k] = document.createElement('canvas'); c.width = Math.round(win[k].sky[2]) * 2; c.height = Math.round(c.width * HW); } return c; };
  return {
    id: 'outro', enters: ['back'], leaves: [], ends: true, y: 0, in: { crew: { lead: pose(0) }, item: null }, out: d => ({ crew: { lead: pose(d) }, item: null }), claims: [],
    window: () => { const [x, y, w] = SKY[0]; return { x: x - w / 2, y: y - w * HW / 2, w, h: w * HW }; }, own: t => ({ lead: pose(t), item: null }),
    draw(g, t, d, own) {
      const calm = P(t, PART[0], PART[1]), hit = t >= ALL ? Math.exp(-(t - ALL) * 6) : 0, end = t >= ENTER ? Math.exp(-(t - ENTER) * 4) : 0;
      (last ? win : [...win.slice(1), win[0]]).forEach(w => {
        const k = win.indexOf(w); if (t < w.at || !w.s) return; const p = place(w, k, t), a = k ? P(t, w.at, w.at + .16, E.outBack) : 1, ww = p.w * a, hh = p.h * a, x = p.x - ww / 2, y = p.y - hh / 2, col = mix(PAL.fog, colors[k % colors.length] || lead.color, .5), fresh = k ? Math.exp(-(t - w.at) * 5) : 0, bar = Math.min(36, BAR * ww / 260);
        glow(g, p.x, p.y, ww * .85, '#6f80ec', .2 + .4 * fresh + .2 * hit); g.fillStyle = mix('#3142a0', '#ffffff', .8 * fresh); g.fillRect(x - 5, y - bar - 5, ww + 10, hh + bar + 10); g.fillStyle = mix('#26358f', col, .35); g.fillRect(x, y - bar, ww, bar); g.fillStyle = rgba(PAL.night, .75); for (let i = 0; i < 3; i++) g.fillRect(x + bar * (.55 + i * .8), y - bar * .72, bar * .42, bar * .42); g.fillStyle = '#080d2c'; g.fillRect(x, y, ww, hh);
        if (k || own || t >= 0) { const c = pad(k, p.w), q = c.getContext('2d'); q.save(); q.setTransform(c.width / W, 0, 0, c.height / H, 0, 0); const s = w.s, now = k ? s.peak + (t - w.at) : s.d + 1 + t; ctx.replay(q, s, now); q.restore(); g.imageSmoothingQuality = 'high'; g.drawImage(c, x, y, ww, hh); }
        if (fresh > .03) { g.fillStyle = rgba('#fff6d8', .7 * fresh); g.fillRect(x, y, ww, hh); }
      });
      for (const c of [...crowd].reverse()) { const hop = joy(t, c.k + 1) * (.7 + .5 * hash(c.k, 5)), up = t >= ENTER || (t >= ALL && t < PART[0]), p = { x: c.x, y: Y - hop, w: c.w, color: c.c, state: 'happy', look: t < PART[0] ? [clamp((CX - c.x) / 700, -1, 1), -1] : [clamp((CX - c.x) / 500, -1, 1), -.6], glow: .3, arms: up ? [[1, .54, 1, true], [-1, -.54, 1, true]] : [] }; act(g, agent, p, t, c.k * 5 + 3); }
      if (own) act(g, agent, { ...pose(t), arms: t >= ENTER || (t >= ALL && t < PART[0]) ? [[1, .56, 1.02, true], [-1, -.56, 1.02, true]] : [] }, t, 1);
      if (last && t >= CALL) {
        big ||= fit(g, last.call, 156); small ||= WIDE ? fit(g, last.at + last.type, 84) : Math.min(fit(g, last.at, 60), fit(g, last.type, 60)); const v = t - CALL, q = 1 + .12 * Math.exp(-v * 12) + .04 * end; g.save(); g.translate(CX, SAY); g.scale(q, q); say(g, last.call, 0, 54, big, { align: 'center' }); g.restore(); sparks(g, CX, SAY, v, .5, 20, lay(480, 860), 130, PAL.gold, 16);
        const n = clamp(Math.floor((t - TYPE) / (S16 / 2) + 1e-6) + 1, 0, last.type.length), font = F.pixel(small), [y0, y1] = WHERE, x0 = CX - measure(g, lay(last.at, last.at + last.type), font) / 2, x1 = WIDE ? x0 + measure(g, last.at, font) : CX - measure(g, last.type, font) / 2, cx = x1 + measure(g, last.type.slice(0, n), font) + 10;
        glance(g, last.at, x0, y0, small, { fill: '#aab6f4' }); dotted(g, last.at, x0, y0, small, '#aab6f4'); if (n) glance(g, last.type.slice(0, n), x1, y1, small, { fill: mix(PAL.gold, '#ffffff', Math.round(7 * end) / 10) });
        if (n === last.type.length) note(g, last.at + last.type, Math.min(x0, x1), y1, WIDE ? x1 - x0 + measure(g, last.type, font) : Math.max(measure(g, last.at, font), measure(g, last.type, font)), y1 - y0 + small * .72);       // it is drawn in two pieces, and read as one line
        if (t < TYPE + n * .07 + .1 || t > d - .4 || cursorOn(t, 0)) { glow(g, cx + 20, y1 - 28, 100, PAL.paper, .22); g.fillStyle = PAL.paper; g.fillRect(cx, y1 - lay(48, 66), lay(28, 38), lay(54, 72)); }
      }
      if (!last && t >= PART[1]) sparks(g, CX, FRONT[1], t - PART[1], .5, 24, 700, 240, PAL.gold, 16);
      sparks(g, CX, lay(1000, 600), t - ENTER, .8, 44, lay(620, 1040), 300, PAL.gold, 20); if (t >= ENTER) for (const [x, y, a, c] of lay([[230, 700, 0, PAL.orange], [850, 700, .25, '#6f80ec'], [540, 620, .5, PAL.gold]], [[520, 330, 0, PAL.orange], [1400, 330, .25, '#6f80ec'], [960, 250, .5, PAL.gold]])) sparks(g, x, y, t - ENTER - a, .7, 26, 260, 220, c, 16);
      return { bloom: .5, flash: .22 * hit + .34 * end, flashColor: PAL.gold };
    },
    sfx(s, t0) {
      const UP = [57, 60, 62, 64, 67, 69, 72, 74, 76, 79, 81, 84, 86, 88], own = { days: t => s.key(t, 2.6, 0, 3), tools: t => s.whoosh(t, .2, 1, true), lamp: t => s.bell(t, 81, .9, .8, -.3), race: t => { for (let i = 0; i < 3; i++) hoof(s, t + i * .07, i % 2, 1.7); }, hours: t => { s.tick(t, 2, true); s.whoosh(t, .24, .8, true); }, plates: t => s.bell(t, 88, .8, .5, .3), wall: t => { for (let i = 0; i < 3; i++) s.tick(t + i * .06, 1.6); }, swarm: t => { for (let i = 0; i < 4; i++) s.pop(t + i * .05, 1.4); }, letters: t => s.flip(t, 2), models: t => s.bell(t, 88, .4, .8, .2), pulls: t => s.whoosh(t, .2, .9, true), day: t => s.stamp(t, .9), stamp: t => s.stamp(t, 1), trapeze: t => s.whoosh(t, .3, 1.2, true), popcorn: t => { for (let i = 0; i < 5; i++) s.pop(t + i * .04, 1.5); }, receipt: t => { for (let i = 0; i < 4; i++) { s.printer(t + i * .06, .05, 1.3); s.tick(t + i * .06, 1.3, i % 2 === 0); } }, tower: t => s.stamp(t, .7) };
      win.forEach((w, k) => { if (!k || !w.s) return; const pan = (w.sky[0] - CX) / 1000, i = Math.max(0, UP.length - win.length + k); const m = UP[Math.min(UP.length - 1, i)]; s.pluck(t0 + w.at, m, 2, .24, pan); s.bell(t0 + w.at, m, .85, .7, pan); s.pluck(t0 + w.at, m - 12, .9, .2, pan); own[w.s.id]?.(t0 + w.at); });
      s.stamp(t0 + ALL, 1.1); s.impact(t0 + ALL, .8); s.crash(t0 + ALL, .5, 1.4); s.whoosh(t0 + PART[0], .5, .7, true); s.stamp(t0 + CALL, .9); s.pluck(t0 + CALL, 81, .5, .2); if (last) { [...last.type].forEach((c, i) => s.key(t0 + TYPE + i * S16 / 2, 2.6, 0, i)); s.key(t0 + ENTER, 1.4, 0, 31); }
      s.stamp(t0 + ENTER, 1.4); s.impact(t0 + ENTER, 1.2); s.crash(t0 + ENTER, .8, 2.2); for (const [k, q] of [57, 64, 69, 72, 76, 81].entries()) s.bell(t0 + ENTER + k * .03, q, .45, 2, k / 5 - .5); s.sparkle(t0 + ENTER + .04, .7, 81); [S8, S8 * 2].forEach((a, i) => s.sparkle(t0 + ENTER + a, .4, 84 + i * 4));
    },
  };
}
