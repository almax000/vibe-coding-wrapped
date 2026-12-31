// What stands about on the fairground: wooden horses, hoops on fire, strings of lamps, a light that falls from above. All of it squares, all of it flat, on the same night as everything else
import { PAL, TAU, P, clamp, glow, hash, lerp, mix, rgba } from '/engine/index.js';

export const WARM = '#ffd98a';
const NIGHT = PAL.night, GOLD = PAL.gold;

// ---------- a horse from a merry-go-round: W wood, S shade, M mane and tail, B blanket, G gold, E eye, N nose ----------
const HORSE = [
  '....................M..WW.....',
  '...................MM.WWW.....',
  '..................MMGWWWWW....',
  '..................MMWGWEWWW...',
  '.................MMWWGWWWWWW..',
  '.................MMWWWGGGWWWW.',
  '................MMWWWWWS.SWWN.',
  '................MMWWWWWS..SS..',
  '..MM...........MMWWWWWWS......',
  '.MMMM.WBBBBBBBWWWWWWWWWS......',
  'MMMM.WWBBBBBBBWWWWWWWWWS......',
  'MMM.WWWBBBBBBBWWWWWWWWWS......',
  'MMM.WWWBBBBBBBWWWWWWWWS.......',
  '.MM.WWWWGGGGGWWWWWWWWWS.......',
  '.M..SWWWWWWWWWWWWWWWWS........',
  '.....SSWWWWSSSSSSWWSS.........'], GRID = { w: 30, h: 23, x: 12.5 };
/** where the rider sits, and the pole it holds on to, in cells from the middle of the horse and up from the ground */
export const SEAT = { x: -2.1, y: 14, w: 12.6 }, POLE = { x: 5.2, y: 19 };
// hips, in cells; which way a leg swings in one stride. The far pair is drawn first and darker
const LEGS = [[17.4, 14, .12, 1, true], [7.2, 14, .62, -1, true], [19, 14, 0, 1, false], [5.6, 14, .5, -1, false]];
/** gait: how far through a stride, 0..1; air: null on the ground, or 0..1 for a leap */
function legCells(gait, air) {
  return LEGS.map(([hx, hy, off, front, far]) => {
    let a, b;
    if (air != null) { const v = clamp(air); a = front > 0 ? lerp(1.25, .95, v) : lerp(-1.15, -.55, v); b = front > 0 ? lerp(-.9, .55, v) : lerp(-1.35, -1.6, v); if (far) { a -= .22 * front; b -= .18 * front; } }
    else { const p = (gait + off) * TAU; a = .78 * Math.cos(p) + .1 * front; b = a - (front > 0 ? 1.15 : .95) * Math.max(0, -Math.sin(p)) - .08; }
    const cells = new Map(), mark = (x, y, k) => { for (const dx of [0, 1]) cells.set(`${Math.round(x - .5) + dx},${Math.round(y)}`, k); };
    const kx = hx + Math.sin(a) * 4.2, ky = hy + Math.cos(a) * 4.2, fx = kx + Math.sin(b) * 4.6, fy = ky + Math.cos(b) * 4.6;
    for (let q = 0; q <= 1; q += .12) mark(lerp(hx, kx, q), lerp(hy, ky, q), 'W'); for (let q = 0; q <= 1; q += .12) mark(lerp(kx, fx, q), lerp(ky, fy, q), q > .84 ? 'N' : 'W');
    return { far, cells };
  });
}
/** (x, y): the ground under the middle of it. k: the size of a cell. dim: how much of it is lost in the dark. gilt: 1 for a horse of gold */
export function horse(g, { x, y, k = 6, rot = 0, sx = 1, sy = 1, color, gait = 0, air = null, dim = 0, alpha = 1, gilt = 0 }) {
  if (alpha <= 0 || dim >= .99) return; const f = c => mix(c, NIGHT, dim), wood = f(mix('#f3efff', '#ffd75e', gilt)), shade = f(mix('#b7bfee', '#d99a2b', gilt)), own = f(color), deep = f(mix(color, NIGHT, .42)), gold = f(GOLD), pal = { W: wood, S: shade, M: own, B: deep, G: gold, E: f('#1a2050'), N: f('#7d87c9') };
  g.save(); g.globalAlpha *= alpha; g.translate(x, y); g.rotate(rot); g.scale(sx, sy);
  const put = (i, j, c, w = 1, h = 1) => { g.fillStyle = c; g.fillRect((i - GRID.x) * k, (j - GRID.h) * k, w * k + .4, h * k + .4); }, legs = legCells(gait, air), pole = GRID.x + POLE.x;
  for (const l of legs) if (l.far) for (const [q, c] of l.cells) { const [i, j] = q.split(',').map(Number); put(i, j, c === 'N' ? f('#4d58a3') : shade); }
  for (let j = 16; j < 20; j++) put(pole, j, j % 2 ? gold : f('#c98a1c'), 1, 1);
  HORSE.forEach((r, j) => { for (let i = 0; i < r.length; i++) { const c = pal[r[i]]; if (!c) continue; let n = 1; while (r[i + n] === r[i]) n++; put(i, j, c, n); i += n - 1; } });
  for (const l of legs) if (!l.far) for (const [q, c] of l.cells) { const [i, j] = q.split(',').map(Number); put(i, j, c === 'N' ? f('#7d87c9') : wood); }
  for (let j = -1; j < 9; j++) put(pole, j, j % 2 ? gold : f('#c98a1c')); put(pole - .5, -3, gold, 2, 2);
  g.restore();
}

// ---------- a hoop on fire. It stands across the way, so one sees it from the side: the far half is behind whoever goes through it, the near half in front ----------
/** part: 'far' or 'near'. hot: 0..1, how lately somebody went through; tint: whose colour it has then. rx, ry: half of its width and height */
export function hoop(g, { x, y, rx, ry, t, part, hot = 0, tint = GOLD, s = 11, foot = null, alpha = 1, seed = 0 }) {
  const near = part === 'near', n = Math.round(ry * 5.2 / s), beat = Math.floor(t * 15); g.save(); g.globalAlpha *= alpha;
  if (!near) { if (foot != null) { g.fillStyle = '#26358f'; g.fillRect(x - 5, y + ry, 10, foot - y - ry); g.fillStyle = '#3d4ab0'; g.fillRect(x - rx * .8, foot - 10, rx * 1.6, 10); } glow(g, x, y, ry * 1.35, '#ff7038', .3 + .3 * hot); }
  for (let i = 0; i < n; i++) {
    const a = i / n * TAU, c = Math.cos(a), e = Math.sin(a); if (near ? c < 0 : c >= 0) continue; const px = x + c * rx, py = y + e * ry;
    // tongues go up, whatever side of the hoop they sit on; every fifteenth of a second they are other ones
    const h = hash(i, beat, seed), up = (1.2 + 3.2 * h * h) * (near ? 1 : .8), q = Math.round(px / 3) * 3;
    g.fillStyle = mix('#ff4a2e', tint, .8 * hot); g.fillRect(q - s * .7, py - s * (up + .4), s * 1.4, s * (up + .9)); g.fillStyle = mix('#ff9a2e', tint, .6 * hot); g.fillRect(q - s * .5, py - s * (up * .55 + .2), s, s * (up * .55 + .6)); g.fillStyle = hot > .3 ? '#ffffff' : '#ffe9a0'; g.fillRect(q - s * .34, py - s * .34, s * .7, s * .7);
    if (h > .82) { g.fillStyle = rgba('#ffb84a', .8); const v = hash(i, beat, 7 + seed); g.fillRect(q + s * (v - .5) * 3, py - s * (3 + 5 * v), s * .45, s * .45); }
  }
  g.restore();
}

// ---------- a string of lamps between posts, going past ----------
const LAMP = ['#ffd23f', '#ff5fa8', '#4dffc3', '#4fb6ff', '#ff7038'];
/** at: how far the camera has gone; y: where the string is fastened; every: from post to post; sag: how far it hangs; foot: where the posts stand */
export function lamps(g, { at, t, y, every = 520, sag = 70, foot = null, alpha = 1, n = 9, s = 11, wide = 1920, bright = 1 }) {
  g.save(); g.globalAlpha *= alpha; const a = Math.floor(at / every) - 1, beat = Math.floor(t * 4);
  for (let p = a; p < a + wide / every + 3; p++) {
    const x0 = p * every - at; if (foot != null) { g.fillStyle = '#1b2768'; g.fillRect(x0 - 6, y - 18, 12, foot - y + 18); g.fillStyle = '#3d4ab0'; g.fillRect(x0 - 12, y - 26, 24, 10); }
    g.strokeStyle = '#26358f'; g.lineWidth = 4; g.beginPath(); for (let i = 0; i <= n + 1; i++) { const u = i / (n + 1), x = x0 + u * every, yy = y + 4 * sag * u * (1 - u); i ? g.lineTo(x, yy) : g.moveTo(x, yy); } g.stroke();
    for (let i = 1; i <= n; i++) { const u = i / (n + 1), x = x0 + u * every, yy = y + 4 * sag * u * (1 - u), k = (((p * n + i) % 5) + 5) % 5, on = (((p * n + i + beat) % 3) + 3) % 3 === 0; if (x < -40 || x > wide + 40) continue; if (on) glow(g, x, yy + 10, 46, LAMP[k], .5 * bright); g.fillStyle = mix(LAMP[k], NIGHT, on ? 0 : .5 + .2 * (1 - bright)); g.fillRect(x - s / 2, yy + 3, s, s * 1.3); }
  }
  g.restore();
}

/** light that falls in steps from (hx, hy) onto [l, r] at the height b, drawn from y0 to y1 */
export function shaft(g, hx, hy, l, r, b, y0, y1, a, c = WARM, w0 = 30, s = 12) { for (let y = Math.floor(y0 / s) * s; y < y1; y += s) { const u = clamp((y - hy) / (b - hy)), x0 = Math.round(lerp(hx - w0, l, u) / s) * s, x1 = Math.round(lerp(hx + w0, r, u) / s) * s; g.fillStyle = rgba(c, a * (.34 - .2 * u)); g.fillRect(x0, y, x1 - x0, s); } }

/** a smooth curve through points that never turns back between two of them */
export const through = (xs, ys) => {
  const n = xs.length, d = [], m = []; for (let i = 0; i < n - 1; i++) d.push((ys[i + 1] - ys[i]) / (xs[i + 1] - xs[i])); m[0] = d[0]; m[n - 1] = d[n - 2]; for (let i = 1; i < n - 1; i++) m[i] = d[i - 1] * d[i] > 0 ? 2 * d[i - 1] * d[i] / (d[i - 1] + d[i]) : 0;
  return x => { if (x <= xs[0]) return ys[0]; if (x >= xs[n - 1]) return ys[n - 1]; let i = 0; while (x > xs[i + 1]) i++; const h = xs[i + 1] - xs[i], u = (x - xs[i]) / h, v = 1 - u; return ys[i] * (1 + 2 * u) * v * v + m[i] * h * u * v * v + ys[i + 1] * (3 - 2 * u) * u * u - m[i + 1] * h * u * u * v; };
};
