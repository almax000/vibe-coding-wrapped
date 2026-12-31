// What the stage of a title looks like: the same gallop every time, under another sky. A look never says why it is there; the line under the name does.
// back: behind the rider, front: before it, foot: what goes by under the edge of the stage (the lamps, where a look has nothing of its own). gilt: from when on the horse is made of gold; more: riders at its sides
import { WIDE, W, H, CX, lay, PAL, TAU, E, P, clamp, lerp, hash, mix, rgba, glow } from '/engine/index.js';
import { FL, act, bump, sparks } from './base.js';
import { WARM, shaft } from './props.js';

const FROM = 1, wrap = (x, n) => ((x % n) + n) % n;
/** a disc out of squares, so it belongs to the same screen as everything else */
const disc = (g, x, y, r, s, fill) => { for (let j = -Math.ceil(r / s); j < r / s; j++) for (let i = -Math.ceil(r / s); i < r / s; i++) { const a = (i + .5) * s, b = (j + .5) * s; if (a * a + b * b > r * r) continue; const c = fill(a / r, b / r); if (c) { g.fillStyle = c; g.fillRect(Math.round(x + i * s), Math.round(y + j * s), s + .5, s + .5); } } };
const beam = (g, t) => { if (t > FROM - .1) shaft(g, CX, -160, CX - lay(400, 420), CX + lay(400, 420), FL, 0, FL, .62 * P(t, FROM - .1, FROM + .1), WARM, 60); };

const CRATERS = [[-.42, -.3, .2], [.3, -.46, .13], [.5, .12, .22], [-.12, .36, .16], [-.58, .28, .1], [.12, -.06, .09]];
const moon = (g, t) => {
  const u = E.out3(P(t, .1, FROM)), y = lerp(FL + 220, lay(FL - 158, 742), u); g.save(); g.beginPath(); g.rect(0, 0, W, FL); g.clip(); glow(g, CX, y, 560, '#c9d3ff', .3 * u);
  disc(g, CX, y, 204, 12, (a, b) => (CRATERS.some(([x, z, r]) => (a - x) ** 2 + (b - z) ** 2 < r * r) ? '#7f8dd6' : a + b < -.9 ? '#aab6f2' : '#97a5e8')); g.restore();
};
const sun = (g, t) => {
  const u = E.out3(P(t, .1, FROM + .2)) * .72 + .28 * P(t, .4, 5), y = FL + 210 - 250 * u; g.save(); g.beginPath(); g.rect(0, 0, W, FL); g.clip();
  const sky = g.createLinearGradient(0, lay(FL - 340, 560), 0, FL); sky.addColorStop(0, rgba('#ff7a4d', 0)); sky.addColorStop(1, rgba('#ff7a4d', .5 * u)); g.fillStyle = sky; g.fillRect(0, lay(FL - 340, 560), W, lay(340, FL - 560)); glow(g, CX, y, 560, '#ffb35c', .4 * u);
  for (let k = 0; k < 14; k++) { const a = Math.PI * (1 + (k + .5) / 14), l = 60 + 34 * Math.sin(t * Math.PI * 2 + k * 2.1); for (let d = 372; d < 372 + l && y + Math.sin(a) * d > lay(FL - 300, 600); d += 24) { g.fillStyle = rgba('#ffc46b', .5 * u); g.fillRect(Math.round((CX + Math.cos(a) * d * 1.25) / 12) * 12, Math.round((y + Math.sin(a) * d) / 12) * 12, 14, 14); } }
  disc(g, CX, y, 330, 12, (a, b) => (b < -.35 ? '#ffc65a' : b < .1 ? '#ff9d4a' : '#ff7f45')); g.restore();
};
/** everybody runs along, and with every beat they answer */
const choir = (g, t, c) => {
  // in portrait they stand in two rows, four and four to a side; those behind come first
  for (let q = 0; q < 16; q++) {
    const k = lay(15 - q, q), side = k % 2 ? 1 : -1, i = k >> 1, back = !WIDE && i > 3, x = CX + side * (WIDE ? 330 + i * 82 : 252 + (i % 4) * 80 + (back ? 38 : 0)), w = 78 - 14 * hash(k, 21), late = .02 * i, come = E.outBack(P(t, FROM + late, FROM + .3 + late)); if (come <= 0) continue; const v = t - FROM - late, hop = 58 * bump((v % .5) / .42) * (1 - .3 * hash(k, 22)), up = v > .5;
    act(g, c.agent, { x, y: FL + 90 * (1 - come) - (up ? hop : 0) - (back ? 78 * come : 0), w, color: c.crew[k % c.crew.length], state: 'happy', look: [-side * .8, -.3], glow: .2, arms: up ? [[1, .56, 1, true], [-1, -.56, 1, true]] : [] }, t, k * 3 + 5);
  }
};
const rain = (from, to, near) => (g, t) => { const u = P(t, .15, .7); g.save(); g.beginPath(); g.rect(0, 0, W, FL); g.clip(); for (let k = from; k < to; k++) { const z = near ? 1.5 : .7 + .5 * hash(k, 31), v = wrap(hash(k, 32) + t * (1.3 + .5 * hash(k, 33)) * z, 1), l = 42 * z, x = wrap(hash(k, 34) * 2300 - t * 560 * z, 2300) - 190, y = v * (FL + 120) - 60; if (hash(k, 35) > u) continue; g.fillStyle = rgba(near ? '#b9c6ff' : '#6f80ec', near ? .5 : .5 * z); for (let q = 0; q < 4; q++) g.fillRect(Math.round(x + q * l * .1), Math.round(y - q * l * .26), near ? 7 : 5, Math.ceil(l * .28)); } g.restore(); };
const drops = (g, t) => { const u = P(t, .3, .8); for (let k = 0; k < 26; k++) { const n = Math.floor(t * 3 + hash(k, 41)), a = wrap(t * 3 + hash(k, 41), 1); if (hash(k, 42) < u) sparks(g, hash(k, n, 43) * W, FL + 6 + 110 * hash(k, n, 44), a * .3, .3, 3, 34, 20, '#8fa0ff', 7, 0, Math.PI); } };
/** what it touches turns to gold: the lamps from the middle outwards, and bars of it fly up with every landing */
const riches = (g, t) => { beam(g, t); for (let n = 0; n < 4; n++) for (const s of [-1, 1]) sparks(g, CX + s * 60, FL - 10, t - FROM - n, .85, 15, lay(440, 640), 300, n % 2 ? '#ffe08a' : PAL.gold, 22, Math.PI * (s > 0 ? 0 : .55), Math.PI * (s > 0 ? .45 : 1)); };
const board = (g, t) => { const v = P(t, 0, .3), s = 90, go = t * 420; for (let j = 0; j < 2; j++) for (let i = -2; i < W / s + 2; i++) { const x = i * s - wrap(go, s * 2) + j * s; if (i % 2 === 0 && v >= 1) { g.fillStyle = mix('#eef0ff', PAL.night, .12 + .3 * j); g.fillRect(x, FL + 8 + j * s, s, s); g.fillStyle = mix('#3142a0', PAL.night, .3 + .2 * j); g.fillRect(x + s, FL + 8 + j * s, s, s); } } };
const POTION = [PAL.mint, PAL.lime, PAL.sky, PAL.violet];
const brew = (g, t) => { const u = P(t, .2, FROM); glow(g, CX, FL, 900, PAL.mint, .3 * u); for (let k = 0; k < lay(32, 46); k++) { const a = wrap(hash(k, 51) + t * (.22 + .2 * hash(k, 52)), 1), y = FL + 30 - a * 620, r = (8 + 26 * hash(k, 53)) * (1 - .3 * a), x = lay(40, 60) + hash(k, 54) * lay(1000, 1800) + 26 * Math.sin(t * 3 + k); if (hash(k, 55) > u) continue; g.globalAlpha = .75 * (1 - a) ** .7; disc(g, x, y, r, 6, (p, q) => (p * p + q * q > .52 ? POTION[k % 4] : p < -.1 && q < -.1 ? rgba('#ffffff', .8) : rgba(POTION[k % 4], .25))); g.globalAlpha = 1; } };
/** where the rockets go off: beside the rider, one on every beat */
const SKY = lay([[170, 1180], [910, 1180], [250, 1120], [830, 1120], [130, 1130], [950, 1130], [220, 1210], [860, 1210]], [[250, 640], [1670, 640], [470, 560], [1450, 560], [180, 560], [1740, 560], [400, 680], [1520, 680]]);
const rockets = (g, t) => { beam(g, t); SKY.forEach(([x, y], k) => { const d = t - FROM - k * .5; if (d > -.4 && d < 0) { g.fillStyle = '#fff0c0'; g.fillRect(x - 5, lerp(y, FL, (-d / .4) ** 2), 10, 26); } sparks(g, x, y, d, .9, 30, lay(210, 260), lay(190, 220), [PAL.gold, PAL.pink, PAL.mint, PAL.sky][k % 4], 17); sparks(g, x, y, d - .06, .6, 14, 130, 110, '#ffffff', 11); }); };

export const LOOKS = {
  midnight: { back: moon }, dawn: { back: sun }, word: { back: (g, t, c) => { beam(g, t); choir(g, t, c); } }, rain: { back: (g, t) => { rain(0, 90)(g, t); drops(g, t); }, front: rain(90, 108, true) },
  everywhere: { back: beam, more: 4 }, golden: { back: riches, gilt: FROM, lamp: PAL.gold }, mastermind: { back: beam, foot: board }, secret: { back: brew, lamp: PAL.mint }, star: { back: rockets },
};
