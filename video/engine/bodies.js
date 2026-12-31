// Five bodies to choose from. A film has one, and every agent in it wears it; only the colour differs. In a film: theme: { agent: 'bun' }.
//   pane    a terminal window with a face           figure  a small eight-bit figure on a coarse grid
//   bun     a round sixteen-bit one, with lines     bar     a smooth upright with two eyes and two feet
//   tube    an old television, the face on its glass
// To add one: write (g, pose) => {} like those below, standing with the middle of its feet on x, y and knowing the four states; say how high it is
// (tall), how wide the drawing is (wide) and where its lower eyelids are (eyes), each as a share of w; put it in the list at the end. tests/test_bodies.mjs then tries it in every scene.
import { PAL, TAU, glow, mix, rgba, clamp } from './core.js';
import { pane } from './agents.js';

const D0 = { w: 170, color: PAL.orange, state: 'idle', look: [0, 0], blink: 0, mouth: 1, sx: 1, sy: 1, rot: 0, alpha: 1, glow: .3, dim: 0 };
const WHITE = '#ffffff';
const start = (g, p, h, sleepy = .35) => {
  const asleep = p.state === 'sleep', f = clamp((asleep ? .3 : 0) + p.dim);
  g.save(); g.translate(p.x, p.y); g.rotate(p.rot); g.scale(p.sx, p.sy); g.globalAlpha *= p.alpha;
  if (p.glow > 0) glow(g, 0, -h / 2, Math.max(p.w * .8, h) * .95, p.color, p.glow * (asleep ? sleepy : 1) * .55 * (1 - p.dim));
  return { asleep, tint: (c, k) => mix(mix(p.color, c, k), PAL.night, f), dark: k => mix(p.color, PAL.night, 1 - (1 - f) * (1 - k)) };
};
const step = v => (v > .34 ? 1 : v < -.34 ? -1 : 0);

// ---------- the bun: sixteen-bit, a line of dark between every two rows, like an old tube ----------
const BUN = [[3, 8], [2, 9], [1, 10], [0, 11], [0, 11], [0, 11], [0, 11], [0, 11], [1, 10]];
function bun(g, p0) {
  const p = { ...D0, ...p0 };
  if (p.alpha <= 0) return;
  const c = p.w / 12, h = 9 * c, { asleep, tint, dark } = start(g, p, h);
  if (asleep) g.scale(1.1, .8);
  const big = p.w >= 60, gap = big ? Math.max(1.5, c * .17) : 0;
  const cell = (i, j, wd = 1, ht = 1) => g.fillRect((i - 6) * c, (j - 9) * c, wd * c + .3, ht * c + .3);
  BUN.forEach(([a, b], j) => {
    g.fillStyle = dark(.5); cell(a, j, b - a + 1);
    g.fillStyle = j === 8 ? dark(.24) : dark(0); g.fillRect((a - 6) * c, (j - 9) * c, (b - a + 1) * c, c - gap);
    if (j < 5) { g.fillStyle = tint(WHITE, .62); g.fillRect((a - 6) * c, (j - 9) * c, (j ? 1 : 3) * c, c - gap); }          // light from the upper left
    if (j === 7) { g.fillStyle = dark(.2); for (const i of [5, 7, 9, 11]) g.fillRect((i - 6) * c, -2 * c, c, c - gap); }   // and shade that comes in dots
  });
  g.fillStyle = PAL.night;
  const lx = step(p.look[0]), ly = step(p.look[1] * .8), happy = p.state === 'happy';
  for (const e of [3, 8]) {
    const i = e + lx, j = 3 + ly;
    if (happy) { cell(e, 2); cell(e - 1, 3); cell(e + 1, 3); }
    else if (asleep || p.blink > .75) g.fillRect((i - 6.1) * c, (j - 7.4) * c, 1.2 * c, Math.max(1.5, c * .3));
    else if (p.blink > .25) cell(i, j + 1);
    else if (p.state === 'wow') cell(i, Math.max(2, j - 1), 1, 3);
    else cell(i, j, 1, 2);
  }
  if (p.mouth && !asleep && big) {
    if (happy) { cell(4, 5); cell(5, 6, 2); cell(7, 5); }
    else if (p.state === 'wow') cell(5.5 + lx, 6 + Math.min(0, ly));
  }
  if (happy && big) { g.fillStyle = mix(p.color, PAL.pink, .6); cell(1, 5); cell(10, 5); }
  g.restore();
}
bun.tall = .75; bun.wide = 1; bun.eyes = .33;

// ---------- the little figure: eight-bit, on a coarse grid ----------
function figure(g, p0) {
  const p = { ...D0, ...p0 };
  if (p.alpha <= 0) return;
  const c = p.w / 11.4, R = 11, C = 9, h = R * c, { asleep, dark } = start(g, p, h), big = p.w >= 60;
  if (asleep) g.scale(1.12, .72);
  const cell = (i, j, wd = 1, ht = 1) => g.fillRect((i - C / 2) * c, (j - R) * c, wd * c + .3, ht * c + .3);
  g.fillStyle = dark(0); cell(1, 0, C - 2); cell(0, 1, C, R - 2); cell(1, R - 1, C - 2);
  if (asleep) { g.fillStyle = dark(.72); cell(1, 1, C - 2, R - 2); }                          // asleep it is an outline, like a cursor in a window you left
  else if (big) {
    g.strokeStyle = rgba(PAL.night, .13); g.lineWidth = Math.max(1, c * .07); g.beginPath();
    for (let i = 1; i < C; i++) { g.moveTo((i - C / 2) * c, -h); g.lineTo((i - C / 2) * c, 0); }
    for (let j = 1; j < R; j++) { g.moveTo(-C / 2 * c, (j - R) * c); g.lineTo(C / 2 * c, (j - R) * c); }
    g.stroke();
  }
  g.fillStyle = asleep ? dark(0) : PAL.night;
  const lx = step(p.look[0]), ly = step(p.look[1]), happy = p.state === 'happy';
  for (const e of [2, 6]) {
    const i = e + lx, j = 3 + ly;
    if (happy) { cell(e, 3); cell(e - 1, 4); cell(e + 1, 4); }
    else if (asleep || p.blink > .75) cell((e > 4) !== asleep ? i : i - 1, j + 2, 2, asleep ? 1 : .7);
    else if (p.blink > .25) cell(i, j + 1, 1, 2);
    else if (p.state === 'wow') cell(i, Math.max(2, j - 1), 1, 4);
    else cell(i, j, 1, 3);
  }
  if (p.mouth && !asleep && big) {
    if (happy) { cell(3, 6); cell(4, 7); cell(5, 6); }
    else if (p.state === 'wow') cell(4 + lx, 7 + Math.min(0, ly));
  }
  g.restore();
}
figure.tall = .965; figure.wide = .79; figure.eyes = .43;

// ---------- the bar: a smooth upright with two round eyes and two small feet, and nothing else ----------
function bar(g, p0) {
  const p = { ...D0, ...p0 };
  if (p.alpha <= 0) return;
  const h = p.w, bw = p.w * .43, { asleep, dark } = start(g, p, h), foot = bw * .24, fh = h * .1, r = bw * .2;
  if (asleep) g.scale(1.12, .8);
  g.fillStyle = dark(0); g.beginPath(); g.roundRect(-bw / 2, -h, bw, h - fh, r); g.fill();
  for (const s of [-1, 1]) { g.beginPath(); g.roundRect(s * bw * .22 - foot / 2, -fh - r, foot, fh + r, foot * .3); g.fill(); }
  const ey = -h * .73 + p.look[1] * h * .035, er = bw * .115, lx = p.look[0] * bw * .13;
  g.fillStyle = g.strokeStyle = PAL.night; g.lineWidth = er * .85; g.lineCap = 'round';
  for (const s of [-1, 1]) {
    const x = s * bw * .2 + lx; g.beginPath();
    if (p.state === 'happy') { g.arc(x, ey + er * .5, er * 1.15, Math.PI * 1.12, Math.PI * 1.88); g.stroke(); }
    else if (asleep || p.blink > .75) { g.moveTo(x - er, ey + er * .6); g.lineTo(x + er, ey + er * .6); g.stroke(); }
    else { const k = p.state === 'wow' ? 1.35 : 1; g.ellipse(x, ey, er * k, er * 1.4 * k * (1 - p.blink * .7), 0, 0, TAU); g.fill(); }
  }
  g.restore();
}
bar.tall = 1; bar.wide = .43; bar.eyes = .66;

// ---------- the tube: an old television, the face written on its glass ----------
/** a box whose four sides bulge */
const box = (g, x, y, w, h, bend, r) => {
  g.beginPath(); g.moveTo(x + r, y);
  g.quadraticCurveTo(x + w / 2, y - bend, x + w - r, y); g.quadraticCurveTo(x + w, y, x + w, y + r);
  g.quadraticCurveTo(x + w + bend, y + h / 2, x + w, y + h - r); g.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  g.quadraticCurveTo(x + w / 2, y + h + bend, x + r, y + h); g.quadraticCurveTo(x, y + h, x, y + h - r);
  g.quadraticCurveTo(x - bend, y + h / 2, x, y + r); g.quadraticCurveTo(x, y, x + r, y);
};
function tube(g, p0) {
  const p = { ...D0, ...p0 };
  if (p.alpha <= 0) return;
  const w = p.w, h = w * .78, { asleep, tint, dark } = start(g, p, h), big = w >= 60, foot = h * .07, H1 = h - foot, b = w * .03;
  g.fillStyle = dark(.4); for (const s of [-1, 1]) g.fillRect(s * w * .28 - w * .06, -foot * 1.6, w * .12, foot * 1.6);
  g.fillStyle = dark(0); box(g, -w / 2 + b, -h + b, w - b * 2, H1 - b, b * .8, w * .1); g.fill();
  const gx = -w * .39, gy = -h + H1 * .13, gw = w * .78, gh = H1 * .74;
  box(g, gx, gy, gw, gh, w * .022, w * .09); g.fillStyle = mix(p.color, PAL.night, asleep ? .93 : .84); g.fill();
  g.save(); g.clip();
  const e = w * .085, lx = p.look[0] * w * .06, ly = p.look[1] * w * .045, cy = gy + gh * .43;
  if (big && !asleep) glow(g, 0, gy + gh / 2, gw * .6, p.color, .3);
  g.fillStyle = g.strokeStyle = asleep ? dark(.45) : tint(WHITE, .35); g.lineCap = g.lineJoin = 'round';
  for (const s of [-1, 1]) {
    const x = s * w * .16 + lx, y = cy + ly;
    if (p.state === 'happy') { g.lineWidth = e * .5; g.beginPath(); g.moveTo(x - e * .75, y + e * .35); g.lineTo(x, y - e * .45); g.lineTo(x + e * .75, y + e * .35); g.stroke(); }
    else if (asleep || p.blink > .75) g.fillRect(x - e * .7, y + e * .5, e * 1.4, Math.max(1.5, e * .28));
    else { const k = p.state === 'wow' ? 1.25 : 1, hh = e * 1.9 * k * (1 - p.blink * .6); g.beginPath(); g.roundRect(x - e * .5 * k, y - hh / 2, e * k, hh, e * .3); g.fill(); }
  }
  if (p.mouth && !asleep && big) {
    const my = cy + ly + e * 1.75; g.lineWidth = e * .4; g.beginPath();
    if (p.state === 'happy') { g.arc(lx, my - e * .45, e * .8, Math.PI * .15, Math.PI * .85); g.stroke(); }
    else if (p.state === 'wow') { g.arc(lx, my, e * .38, 0, TAU); g.fill(); }
    else { g.moveTo(lx - e * .45, my); g.lineTo(lx + e * .45, my); g.stroke(); }
  }
  if (big) {
    const s = Math.max(3, w * .028); g.fillStyle = rgba(PAL.night, .34); for (let y = gy - 6; y < gy + gh + 6; y += s) g.fillRect(gx - 9, y, gw + 18, s * .45);
    g.fillStyle = rgba(WHITE, asleep ? .04 : .1); g.beginPath(); g.ellipse(gx + gw * .24, gy + gh * .12, gw * .2, gh * .09, -.12, 0, TAU); g.fill();
  }
  g.restore(); g.restore();
}
tube.tall = .78; tube.wide = .94; tube.eyes = .37;

export const bodies = { pane, bun, figure, bar, tube };
/** a body by its name; one a film drew itself is passed through */
export function bodyOf(b) {
  if (typeof b !== 'string') return b || pane;
  if (!Object.hasOwn(bodies, b)) throw new Error(`there is no body called "${b}". Choose from: ${Object.keys(bodies).join(', ')}; or pass a function (g, pose) => {}`);
  return bodies[b];
}
