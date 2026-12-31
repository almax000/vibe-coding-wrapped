// The one place every scene happens in: a night, a floor, windows far off. Props are carried on and off; this stays.
import { LANG, WIDE, W, H, CX, lay, PAL, F, E, P, clamp, lerp, hash, mix, rgba, text, measure, note, fmtInt, numGrid, numDraw, blinkAt, arm, spotOn, TAU, glow } from '/engine/index.js';
import { T } from './words.js';
/** FL: the floor. In portrait there is a stage of the same height as in landscape, 700 to 1400, and only 1080 wide; above it is the number (tell), below it the caption of whatever app plays the film */
export const FL = lay(1400, 900), S8 = .25, S16 = .125;
const mod = (a, n) => ((a % n) + n) % n;

/** far behind the first row of houses there is a fair: a tent and a big wheel that turns slowly, with a few lamps on. It is the same one all night, and it goes by as slowly as the town it stands in */
const HUES = [PAL.gold, PAL.pink, PAL.mint, PAL.sky, PAL.orange, PAL.violet, PAL.lime, PAL.paper], EVERY = 2300;
function fairground(g, x, y, t) {
  const by = FL - y * .085; if (by > H + 330 || by < -20) return; const far = x * .16;
  for (let k = Math.floor((far - 700) / EVERY); k * EVERY + 1330 - far < W + 300; k++) {
    const cx = k * EVERY + 1330 - far, cy = by - 196, R = 138; if (cx < -500) continue;
    g.strokeStyle = '#1b2768'; g.lineWidth = 6; g.beginPath(); g.moveTo(cx - 74, by); g.lineTo(cx, cy); g.lineTo(cx + 74, by); g.stroke(); g.lineWidth = 3; g.strokeStyle = '#161f58'; g.beginPath(); for (let i = 0; i < 8; i++) { const a = t * .22 + i * TAU / 8; g.moveTo(cx, cy); g.lineTo(cx + Math.cos(a) * R, cy + Math.sin(a) * R); } g.stroke();
    for (let i = 0; i < 48; i++) { const a = t * .22 + i * TAU / 48, on = (i + Math.floor(t * 4)) % 4 === 0; g.fillStyle = on ? rgba(PAL.gold, .62) : '#26358f'; g.fillRect(Math.round(cx + Math.cos(a) * R) - 3, Math.round(cy + Math.sin(a) * R) - 3, 6, 6); }
    for (let i = 0; i < 8; i++) { const a = t * .22 + i * TAU / 8, px = Math.round(cx + Math.cos(a) * R), py = Math.round(cy + Math.sin(a) * R); g.fillStyle = mix(HUES[i], '#0a0f30', .45); g.fillRect(px - 9, py + 3, 18, 14); }
    // the tent: stripes that meet at the top, a pennant, and a row of lamps where the roof ends
    const tx = cx - 300, w = 236, h0 = 58, h1 = 142; for (let i = 0; i < 8; i++) { const a = tx - w / 2 + i * w / 8, b = a + w / 8; g.fillStyle = i % 2 ? '#141d57' : '#1e2b78'; g.fillRect(a + 8, by - h0, w / 8 - (i === 7 ? 16 : 0), h0 + 2); g.beginPath(); g.moveTo(a, by - h0); g.lineTo(b, by - h0); g.lineTo(tx + 5, by - h1); g.lineTo(tx - 5, by - h1); g.fill(); }
    g.fillStyle = '#26358f'; g.fillRect(tx - 2, by - h1 - 30, 4, 32); g.fillStyle = mix(PAL.pink, '#0a0f30', .45); g.fillRect(tx + 2, by - h1 - 30, 22, 7); g.fillRect(tx + 2, by - h1 - 23, 13, 6);
    for (let i = 0; i <= 12; i++) { const on = (i + Math.floor(t * 4)) % 3 === 0; g.fillStyle = on ? rgba(PAL.gold, .7) : '#2f3f9e'; g.fillRect(tx - w / 2 + i * w / 12 - 3, by - h0 - 2, 6, 6); }
  }
}

const SKYH = lay(2140, 1300);
/** the night, seen by a camera whose top left corner is at (x, y) in the world. With y = 0 the floor is at FL; high up only the town far below is left */
export function night(g, x, y, t) {
  g.fillStyle = '#05060f'; g.fillRect(-W, -H, W * 3, H * 3); const cy = H * .56, r = g.createRadialGradient(CX, cy, 80, CX, cy, lay(1300, 1200)); r.addColorStop(0, '#141d56'); r.addColorStop(.55, '#0a0f30'); r.addColorStop(1, '#05060f'); g.fillStyle = r; g.fillRect(-W, -H, W * 3, H * 3);
  g.fillStyle = 'rgba(120,140,255,.022)'; for (let k = 0; k < W; k += 12) g.fillRect(k, 0, 5, H);
  for (let i = 0; i < 80; i++) { const z = hash(i, 1), sx = mod(hash(i, 2) * 2200 - x * (.05 + z * .09), 2200) - 140, sy = mod(hash(i, 3) * SKYH - y * (.14 + z * .2), SKYH) - 110, s = z > .8 ? 5 : z > .4 ? 4 : 3; g.fillStyle = rgba(PAL.paper, (.08 + .3 * hash(i, 4)) * (.6 + .4 * Math.sin(t * (1 + hash(i, 5) * 2) + i))); g.fillRect(Math.round(sx), Math.round(sy), s, s); }
  // two rows of windows on the horizon. They are what makes it plain that the camera is going somewhere
  const town = (px, py, step, h0, h1, body, bar, lit, seed) => {
    const by = FL - y * py, a = Math.floor(x * px / step) - 1; if (by > H + h1 + 20 || by < -20) return;
    for (let k = a; k < a + W / step + 3; k++) { const w = step * (.5 + .42 * hash(k, seed, 1)), h = lerp(h0, h1, hash(k, seed, 2) ** 1.6), sx = k * step - x * px + hash(k, seed, 3) * (step - w); g.fillStyle = body; g.fillRect(sx, by - h, w, h + 2); g.fillStyle = bar; g.fillRect(sx, by - h, w, 7); for (let q = 0; q < Math.floor(h / 26); q++) if (hash(k, q, seed + 5) > .45) { g.fillStyle = lit; g.fillRect(sx + 12, by - h + 20 + q * 24, (w - 24) * (.2 + .6 * hash(k, q, seed + 6)), 5); } }
  };
  town(.16, .085, 74, 24, 130, '#0a1034', '#141d55', rgba('#8d97d8', .13), 3); fairground(g, x, y, t); town(.5, 1, 190, 60, 250, '#080d2c', '#121a4c', rgba('#8d97d8', .1), 9);
  const f = FL - y; if (f < H) { g.fillStyle = '#070b22'; g.fillRect(-W, f, W * 3, H * 3); g.fillStyle = '#3142a0'; g.fillRect(-W, f, W * 3, 4); }
}

export const say = (g, s, x, y, px, o = {}) => text(g, s, x, y, { font: F.pixel(px), align: 'left', fill: PAL.paper, ...o });
/** one number at a time: like a flap on a board the old one shuts, just before the next one opens in the same place. 1 while it is open, 0 when it is gone */
const SHUT = .1; export const flap = (t, off) => (off == null ? 1 : 1 - P(t, off - SHUT, off, E.in2));
/** the one way a number looks in this film: white, fine grain, a flat orange shadow; what it counts stands behind it on the same line. It lands at `at`. off: when something else takes its place. The gate hears of the number and its unit as one line, once the number stands. row: the whole line, when the words around it are drawn by somebody else */
export function land(g, t, at, str, unit, x, y, h, o = {}) {
  const shut = flap(t, o.off); if (t < at || shut <= 0) return null;
  const G = numGrid(str, 30), u = Math.max(1, Math.round(h / 30)), w = G.cols * u, upx = o.upx ?? 72, uw = unit ? measure(g, unit, F.pixel(upx)) + 26 : 0, x0 = Math.round(o.align === 'center' ? x - (w + uw) / 2 : o.align === 'right' ? x - w - uw : x), d = t - at, q = 1 + (o.kick ?? .16) * Math.exp(-d * 12), mx = x0 + (w + uw) / 2, my = y + 15 * u;
  g.save(); g.globalAlpha *= o.alpha ?? 1; if (q > 1.004 || shut < 1) { g.translate(mx, my); g.scale(q, q * shut); g.translate(-mx, -my); }
  const row = o.row || (unit && o.kick !== 0 ? str + ' ' + unit : null); numDraw(g, row ? { ...G, str: row } : G, x0, y, u, { c: o.c || PAL.paper, sh: 'solid', sc: o.sc || PAL.orange, depth: 2, show: o.show || (() => ({ on: true, dy: 0 })) });
  if (unit) glance(g, unit, x0 + w + 26 + (o.kick === 0 ? 0 : 18 * Math.exp(-d * 16)), y + 30 * u, upx, { fill: o.uc || PAL.paper }); g.restore();
  if (o.kick !== 0) sparks(g, x0 + w / 2, my, d, .5, 16, w * .62, 90, PAL.gold, 12);
  return { x0, x1: x0 + w + uw };
}

/** a line with a number in it. words: [before it, after it], out of words.js, and one of the two may be empty. Where it begins (x0) and where the number does (xn), so that all of it stands in the middle; row: the line as it is read */
let ruler = null; export function around([before, after], str, px) {
  ruler ||= document.createElement('canvas').getContext('2d'); const wide = s => measure(ruler, s, F.pixel(px)), ahead = before ? wide(before) + 34 : 0, all = ahead + numGrid(str, 30).cols * 6 + 26 + wide(after), x0 = Math.round(CX - all / 2);
  return { x0, x1: x0 + all, xn: x0 + ahead, row: [before, str, after].filter(Boolean).join(' ') };
}

/** PORTRAIT ONLY: a number and its words, one above the other in the middle of the frame: what stands before it, the number, what stands after it. In landscape they share a line (around, land).
 * str: what it comes to. now: what it is while it counts, without a kick until `at`. words: [before, after]. The block is always in the same place, so that nobody has to look for it */
export const TELL = { y: 330, room: 936 };
export const tallUp = str => 30 * Math.min(8, Math.floor(TELL.room / numGrid(str, 30).cols));
export function tell(g, t, at, str, [before, after], o = {}) {
  const from = o.from ?? 0, shut = flap(t, o.off); if (t < from || shut <= 0) return null; const now = t < at && o.now != null ? o.now : str, h = o.h ?? tallUp(str), u = h / 30, w = numGrid(str, 30).cols * u, x1 = Math.round(CX + w / 2), y = o.y ?? TELL.y, al = o.alpha ?? 1, kick = Math.min(o.kick ?? .2, 1000 / w - 1);
  const fit = (s, px) => { while (px > 48 && measure(g, s, F.pixel(px)) > TELL.room) px -= 12; return px; }, below = o.count && t < at ? o.count(now) : after, row = [before, str, after].filter(Boolean).join(' '), half = after ? measure(g, after, F.pixel(fit(after, 84))) / 2 + 10 : 0;
  // a comma hangs lower than its number: what is said under it makes room for that, if it would run into it
  const hangs = [...str].some((q, i) => q === ',' && x1 - numGrid(str.slice(i), 30).cols * u < CX + half && x1 - numGrid(str.slice(i + 1), 30).cols * u > CX - half), under = y + h + (hangs ? 132 : 112);
  g.save(); g.globalAlpha *= al; if (shut < 1) { g.translate(0, y + h / 2); g.scale(1, shut); g.translate(0, -y - h / 2); }
  if (before) glance(g, before, CX, y - 34, fit(before, 84), { align: 'center' }); if (below) glance(g, below, CX, under, fit(after, 84), { align: 'center' }); g.restore();
  land(g, Math.max(t, at), at, now, '', x1, y, h, { align: 'right', kick: t < at ? 0 : kick, row: t < at ? null : row, alpha: al, sc: o.sc, c: o.c, off: o.off }); return { x0: x1 - w, x1, y0: y - (before ? 110 : 0), y1: after ? under + 16 : y + h };
}

/** how high a number stands: 180, and less when it is so long that it would still be on its way out of the frame when everything else has gone. Up to five digits it is always 180 */
export const tall = str => 30 * Math.min(6, Math.floor(906 / numGrid(str, 30).cols));

/** a label in a chart, or a line in a list: it is there to be found, not to be read one after the other. It is drawn from a picture of itself, so the gate does not put it into the queue of lines to read; what it says must be named in the claims */
const labels = new Map();
export function glance(g, s, x, y, px, o = {}) {
  const c = o.fill || PAL.paper, key = s + '|' + px + '|' + c; let q = labels.get(key);
  if (!q) { q = document.createElement('canvas'); const w = Math.ceil(measure(g, s, F.pixel(px))); q.width = w + 4; q.height = Math.ceil(px * 1.4); const k = q.getContext('2d'); k.font = F.pixel(px); k.textBaseline = 'alphabetic'; k.fillStyle = c; k.fillText(s, 2, px); labels.set(key, q); if (labels.size > 900) labels.delete(labels.keys().next().value); }
  const w = q.width - 4, z = o.zoom ?? 1, x0 = o.align === 'center' ? x - w * z / 2 : o.align === 'right' ? x - w * z : x; g.save(); g.globalAlpha *= o.alpha ?? 1; if (z === 1) g.drawImage(q, Math.round(x0) - 2, Math.round(y) - px); else g.drawImage(q, x0 - 2 * z, y - px * z, q.width * z, q.height * z); g.restore(); return w * z;
}

/** the one way the busiest day looks: it takes the place of the sum, as large as the sum was, in gold. What it is and which day stand in front of it, one above the other. x, y, h, align: as for land. It is told to the gate as one line.
 * rec: { n, date } from the facts. from, count(t): the words are there from then on, and the number goes up to its value until `at` */
export const dayLine = (rec, o = {}) => `${T.most} ${rec.date} ${o.str ?? fmtInt(rec.n)}${o.unit ? ' ' + o.unit : ''}`;
export function most(g, t, at, rec, x, y, h, o = {}) {
  const from = o.from ?? at, al = o.alpha ?? 1; if (!rec || t < from || al <= 0) return null;
  const str = o.str ?? fmtInt(rec.n), u = Math.max(1, Math.round(h / 30)), G = numGrid(str, 30), w = G.cols * u, upx = o.upx ?? 72, uw = o.unit ? measure(g, o.unit, F.pixel(upx)) + 26 : 0, lab = T.most, p1 = 12 * Math.round(h / 180 * 7), p2 = 12 * Math.round(h / 180 * 6), gap = Math.round(h * .27);
  const lw = Math.max(measure(g, lab, F.pixel(p1)), measure(g, rec.date, F.pixel(p2))), all = lw + gap + w + uw, x0 = Math.round(o.align === 'center' ? x - all / 2 : o.align === 'right' ? x - all : x), xn = x0 + lw + gap, face = o.face || PAL.gold, ink = o.ink || PAL.paper, d = t - at, my = y + 15 * u;
  const open = .3 + .7 * E.outBack(clamp((t - from) / .14)), q = d < 0 ? 1 : 1 + .2 * Math.exp(-d * 12), now = d < 0 && o.count ? fmtInt(o.count(t)) : str, N = numGrid(now, 30), mx = xn + w / 2;
  g.save(); g.globalAlpha *= al; g.translate(0, my); g.scale(1, open); g.translate(0, -my);
  glance(g, lab, x0, y + Math.round(p1 * .75), p1, { fill: ink }); glance(g, rec.date, x0, y + 30 * u, p2, { fill: o.soft || '#b4bdf5' });
  g.save(); g.translate(mx, my); g.scale(q, q); g.translate(-mx, -my); numDraw(g, d < 0 ? N : { ...G, str: dayLine(rec, o) }, xn + w - N.cols * u, y, u, { c: face, sh: 'solid', sc: o.shade || '#a8431c', depth: 2  }); g.restore();
  if (o.unit) glance(g, o.unit, xn + w + 26, y + 30 * u, upx, { fill: ink }); g.restore();
  if (o.sparks !== false && al > .9) sparks(g, mx, my, d, .5, 20, w * .5 + 30, 112, face, 12);
  return { x0, x1: x0 + all };
}
/** its sound: a knock, and two bells */
export const recordSfx = (s, t, v = 1) => { s.stamp(t, .7 * v); s.bell(t, 76, .45 * v, 1.1, .35); s.bell(t + .125, 81, .4 * v, 1.2, -.35); s.pluck(t, 69, .7 * v, .2, 0); };

/** squares flying out of a point, d seconds after it happened */
export function sparks(g, x, y, d, len, n, rx, ry, c, z = 12, from = 0, to = TAU) { if (d < 0 || d > len) return; const q = d / len, e = .35 + .65 * E.out3(q); g.save(); g.fillStyle = c; g.globalAlpha *= 1 - q * q; for (let k = 0; k < n; k++) { const a = lerp(from, to, (k + .5) / n), s = z * (.7 + .5 * hash(k, 9)), r = e * (.78 + .34 * hash(k, 11)); g.fillRect(x + Math.cos(a) * rx * r - s / 2, y - Math.sin(a) * ry * r - s / 2, s, s); } g.restore(); }
/** a track of square dots along a path f(0..1), the newest brightest. head: how far the thing has come; len: how much of its way is still to be seen */
export function trail(g, f, head, len, c, n = 9, s = 11) { for (let k = 1; k <= n; k++) { const v = head - len * k / n; if (v < 0) break; const [x, y] = f(v); g.fillStyle = rgba(c, .8 * (1 - k / (n + 1))); g.fillRect(x - s / 2, y - s / 2, s, s); } }
/** 1 at a landing, dying away and swinging back once: for squashing what was hit */
export const thud = (t, at, k = 13, w = 22) => (t < at ? 0 : Math.exp(-(t - at) * k) * Math.cos((t - at) * w));
export const squash = (p, v) => { p.sy = (p.sy ?? 1) * (1 - v); p.sx = (p.sx ?? 1) * (1 + v * .75); return p; };
export const bump = v => Math.sin(Math.PI * clamp(v));
export const mixPose = (a, b, v) => { const o = { ...a, ...b }; for (const k of ['x', 'y', 'w', 'h', 'rot', 'sx', 'sy', 'k', 'glow']) if (a[k] != null || b[k] != null) { const z = { sx: 1, sy: 1, k: 1 }[k] ?? 0; o[k] = lerp(a[k] ?? z, b[k] ?? z, v); } return o; };

/** a body and what its hands do. arms: [side, x, y] reaches a point of the scene, [side, u, v, true] a point of its own body; then the elbow and the shoulder */
export function act(g, body, p, t, seed = 0) { const q = { blink: blinkAt(t, seed), mouth: 1, ...p }; body(g, q); for (const [side, x, y, own, bend, up] of p.arms || []) arm(g, body, q, side, own ? spotOn(q, x, y) : [x, y], { bend: bend ?? .08, up: up ?? .5 }); }
/** the pose of a body w wide that hangs from (x, y) at an angle; and the same body turning about its own middle */
export const hang = (x, y, a, w, gap = .24) => { const d = w * (.74 + gap); return { x: x + Math.sin(a) * d, y: y + Math.cos(a) * d, w, rot: -a }; };
export const middle = p => [p.x + Math.sin(p.rot || 0) * p.w * .37, p.y - Math.cos(p.rot || 0) * p.w * .37];
export const about = (cx, cy, rot, w) => ({ x: cx - Math.sin(rot) * w * .37, y: cy + Math.cos(rot) * w * .37, w, rot });

/** a picture made of square dots: one letter a dot, c its size */
export const dots = (g, rows, x, y, c, pal) => px(g, rows, x, y, c, pal);
const px = (g, rows, x, y, c, pal) => rows.forEach((r, j) => [...r].forEach((q, i) => { if (!pal[q]) return; g.fillStyle = pal[q]; g.fillRect(x + i * c, y + j * c, c + .4, c + .4); }));
export const TICK = ['......##', '.....##.', '#...##..', '##.##...', '.###....', '..#.....'];
/** a page. ok: 0..1, how far the ring and the tick have come */
export function sheet(g, x, y, k = 1, rot = 0, ok = 0, o = {}) {
  g.save(); g.translate(x, y); g.rotate(rot); g.scale(k * (o.sx ?? 1), k * (o.sy ?? 1)); if (o.foot) g.translate(0, -58);
  g.fillStyle = rgba(PAL.night, .32); g.fillRect(-40, -52, 92, 116); g.fillStyle = '#fffaf0'; g.fillRect(-46, -58, 92, 116); g.fillStyle = '#7f8ac4'; g.fillRect(-32, -42, 46, 9); g.fillStyle = '#c3c9e6'; for (let i = 0; i < 4; i++) g.fillRect(-32, -22 + i * 18, [64, 50, 60, 36][i], 7);
  if (ok > 0) { const z = 1 + .9 * (1 - ok); g.globalAlpha *= clamp(ok * 1.6); g.translate(10, 14); g.scale(z, z); g.strokeStyle = '#12a874'; g.lineWidth = 6; g.beginPath(); g.arc(0, 0, 33, 0, TAU); g.stroke(); px(g, TICK, -19, -15, 5, { '#': '#12a874' }); }
  g.restore();
}
/** a letter. The seal has the colour of whoever sent it */
export function letter(g, x, y, k, rot, c, open = 0) { g.save(); g.translate(x, y); g.rotate(rot); g.scale(k, k); g.fillStyle = rgba(PAL.night, .3); g.fillRect(-57, -37, 124, 84); g.fillStyle = '#fff6df'; g.fillRect(-62, -42, 124, 84); g.strokeStyle = '#cbb98c'; g.lineWidth = 6; g.beginPath(); g.moveTo(-60, -40); g.lineTo(0, 10 - 92 * open); g.lineTo(60, -40); g.stroke(); if (open < .3) { g.fillStyle = seal(c); g.fillRect(-11, 0, 22, 22); } g.restore(); }
export const seal = c => (c.toLowerCase() === '#eef1ff' ? '#7f8ef0' : c);
/** the text cursor: a plain block of light, x its middle and y its foot */
export function caret(g, p) { const w = p.w ?? 60, h = p.h ?? w * 1.7; g.save(); g.translate(p.x, p.y); g.rotate(p.rot || 0); g.scale(p.sx ?? 1, p.sy ?? 1); g.globalAlpha *= p.alpha ?? 1; glow(g, 0, -h / 2, 60 + h * .75, PAL.paper, .24 * (p.glow ?? 1)); g.fillStyle = PAL.paper; g.fillRect(-w / 2, -h, w, h); g.restore(); }
/** what goes from hand to hand, whatever it is just now */
export function item(g, p) { if (!p) return; if (p.kind === 'caret') caret(g, p); else if (p.kind === 'letter') letter(g, p.x, p.y, p.k ?? 1, p.rot ?? 0, p.c || PAL.gold, p.open || 0); else { for (let i = p.more || 0; i > 0; i--) sheet(g, p.x - i * 13, p.y + i * 5, p.k ?? 1, (p.rot ?? 0) - i * .16); sheet(g, p.x, p.y, p.k ?? 1, p.rot ?? 0, p.ok ?? 0, p); } }
/**
 * Nothing turns up out of nowhere, and nothing vanishes or is left lying about. Whoever goes from one place to the next is a window: what it needs over there it pulls out of its own window,
 * and what it has done with goes back in there. at: where the thing is held; v: 0 there, 1 all the way in, and by then it is out of sight (under: it is behind the front of the window)
 */
export const slot = (p, at, v) => {
  if (v <= 0) return at; const soft = u => u * u * (3 - 2 * u), top = p.y - .74 * p.w * (p.sy ?? 1), a = soft(clamp(v / .5)), b = soft(clamp((v - .5) / .5)), k = at.k ?? 1;
  return { ...at, x: lerp(at.x, p.x + .04 * p.w, soft(clamp(v / .6))), y: lerp(lerp(at.y, top - .3 * p.w, a), p.y - .37 * p.w, b), rot: lerp(at.rot || 0, p.rot || 0, a), k: lerp(k, k * .78, b), more: 0, under: v > .4, inside: v };
};
/** a cloud made of squares */
export function cloud(g, x, y, r, c, a) { const s = 9, n = Math.ceil(r / s); g.fillStyle = rgba(c, a); for (let j = -n; j < n; j++) { let w = 0; while (w < n && (w + .5) ** 2 + (j + .5) ** 2 < (r / s) ** 2) w++; if (w) g.fillRect(x - w * s, y + j * s, w * 2 * s, s + .5); } }
export { glow };
