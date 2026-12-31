// What they carried falls into the machine. One kernel goes off on the beat, then another; they come faster and faster, and then all of them go.
// What the machine makes is written on it, in the hand of the numbers: the figure lands on the same line and the sign is its unit.
import { WIDE, W, H, CX, lay, PAL, F, E, P, clamp, lerp, hash, mix, rgba, glow, measure, shake, numGrid, numDraw } from '/engine/index.js';
import { FL, S16, TELL, act, bump, item, land, squash, tallUp, tell, thud, most, recordSfx } from '../base.js';
import { boom, burst, kernel } from '../sounds.js';
import { T, amount } from '../words.js';

// four puffs, nine cells wide: # white, + shade, o the gold of the kernel. Turned and shaded once, then stamped by the thousand
const PUFF = ['..###.##.|.####.###|####+####|###+#####|.##oo+##.|####o####|###+.###.|.##...#..', '.##...##.|####.####|####+###.|.##+oo##.|..#+o####|.####+###|.###.###.|..#......', '...###...|.##+###..|####+###.|###oo####|.##o+####|####.###.|####..#..|.##......', '..##.....|.####.##.|.###+####|####o+###|###+oo##.|.##.#####|....####.|.....##..'].map(s => s.split('|'));
const C = 5, LOW = !WIDE; let stock = null;
const puffs = () => { if (stock) return stock; stock = []; for (const R of PUFF) for (let r = 0; r < 4; r++) for (const tone of [0, .2, .42]) { const c = document.createElement('canvas'); c.width = c.height = 11 * C; const x = c.getContext('2d'); x.translate(c.width / 2, c.height / 2); x.rotate(r * Math.PI / 2); R.forEach((row, j) => [...row].forEach((q, k) => { if (q === '.') return; x.fillStyle = mix(q === 'o' ? PAL.gold : q === '+' ? '#f0c987' : '#fff6df', '#4a3a78', tone); x.fillRect((k - 4.5) * C, (j - 4) * C, C, C); })); stock.push(c); } return stock; };
export const puff = (g, n, x, y, s, shade = 0, rot = 0) => { const im = puffs()[(n % 16) * 3 + shade], w = im.width * s; if (!rot) return g.drawImage(im, x - w / 2, y - w / 2, w, w); g.save(); g.translate(x, y); g.rotate(rot); g.drawImage(im, -w / 2, -w / 2, w, w); g.restore(); };


// the clock of this act, in seconds and on the beat: a letter of the sign with every one of the first five, then eighths, then sixteenths, a breath, and up it goes
const LIT = [0, .5, 1, 1.5, 2], FAST = [2.25, 2.5, 2.75, 3, 3.125, 3.25, 3.375, 3.5, 3.625], HITS = [...LIT, ...FAST], GO = 4, NUM = 5, DAY = 99, LEN = 8, BEATS = Array.from({ length: (LEN - GO) * 2 }, (_, k) => GO + k * .5);
// in landscape it stands at the right of the number; in portrait in the middle, under it: number, unit, sign, one above the other
const M = { x: lay(CX, 1478), w: 600, h: 720 }, MY = FL - M.h, TOP = lay(1140, 660), BACK = .84, BOT = H + lay(200, 110), SIGN = T.tokens.toUpperCase(), RED = mix(PAL.red, PAL.night, .1), BOARD = '#0b1030';
/** where something comes out of the machine: over the upper edge of its sign. In its own measures, before the camera */
export const SLOT = { x: M.x, y: MY + 6, w: M.w - 36 };
/** how near the camera is, s seconds after the last push, when it goes up to z */
export const nearer = (s, z) => lerp(BACK, z, P(s, .1, 1.5, E.io3));
/** and how far the machine goes to the right with it, on the frame, to make room for the number */
const aside = (t, d, guest) => (guest ? guest.aside * P(t - d, .1, 1.5, E.io3) : 0);
/** 1 at every one of these moments, dying away */
const ring = (list, t, k) => list.reduce((v, a) => (t >= a ? Math.max(v, Math.exp(-(t - a) * k)) : v), 0);
// the first ones out. They come down on the floor and stay there
const LOOSE = HITS.slice(1).flatMap((a, i) => Array.from({ length: [1, 1, 2, 2, 2, 2, 3, 3, 4, 4, 5, 5, 6][i] }, (_, j) => { const s = i * 7 + j, side = (i + j) % 2 ? 1 : -1, vy = 560 + 380 * hash(s, 32) + i * 14, fy = FL + 12 + 46 * hash(s, 33); return { a: a + .015 * j, s, vx: side * (170 + lay(280, 420) * hash(s, 31)), vy, fy, fall: (vy + Math.sqrt(vy * vy + 3800 * (fy - MY))) / 1900, r: 5 * side * (.6 + hash(s, 34)) }; }));

/** a wave of lit cells runs out over the whole night, white in front and red behind */
const wave = (g, x, y, q) => {
  if (q < 0 || q > .6) return; const C = 44, R = 300 + 2500 * (1 - Math.exp(-q * 3.4)), a = 1 - P(q, .26, .6); g.save();
  for (let i = -9; i < lay(33, 57); i++) for (let j = -7; j < lay(48, 33); j++) { const k = (R - Math.hypot(i * C - x, (j * C - y) * 1.12) - 110 * (hash(i, j, 81) - .5)) / (430 + 500 * q); if (k < 0 || k > 1) continue; const s = C * (1 - .8 * k) * (.5 + .5 * hash(i, j, 82)); g.globalAlpha = a * (1 - .55 * k); g.fillStyle = k < .16 ? '#fffdf2' : k < .4 ? PAL.gold : k < .7 ? PAL.orange : RED; g.fillRect(i * C - s / 2, j * C - s / 2, s, s); }
  g.restore();
};

export function corn(ctx) {
  const { D, agent, agents, lead, have, by } = ctx, total = have('tokens') ? D.tokens?.total : 0; if (!(total >= 1e6)) return null;
  const flood = by.out === 'clear';       // nothing comes up out of the heap: then the heap itself goes on rising until there is nothing else to be seen
  const day = ctx.D.days?.tokens?.n >= 1e8 ? ctx.D.days.tokens : null, most1 = day && amount(day.n);
  const { one: ONE, str: big, unit: UNIT } = amount(total), Y = FL + 6, tall = agent.tall ?? .74, eyes = agent.eyes ?? .26, heat = t => P(t, .3, GO - .2), hold = t => P(t, GO - .28, GO - .05, E.out2) * (1 - P(t, GO, GO + .03));
  // the heap comes up one push to every beat
  const PUSH = lay([.4, .13, .13, .11, .1, .07, .06], [.12, .2, .2, .17, .13, .1, .08]), HIGH = lerp(lay(FL + 244, H + 64), TOP, lerp(.62, 1, clamp(Math.log10(total / 1e6) / 3))), fill = t => PUSH.reduce((v, w, k) => v + w * E.outBack(P(t, BEATS[k] + .02, BEATS[k] + .36)), 0), level = (t, d) => lerp(H + 64, HIGH, fill(t)) - (flood ? (HIGH + lay(420, 280)) * (lay(.12, .42) * E.outBack(P(t, d - 1, d - .6)) + lay(.88, .58) * E.io3(P(t, d - .5, d - .06))) : 0), hill = (x, t) => -Math.max(0, 1 - Math.abs(x - M.x) / 560) * 66 * P(t, GO, GO + 2) + Math.sin(x * .011) * 16 + Math.sin(x * .031) * 9 + (LOW && X1 === NEAR ? 1000 * P(x, 1190, NEAR) ** 1.5 : 0);       // in portrait it is so high that its end would be a wall: when the camera goes past it, it slopes down
  // those who came with the lead, and the others, who are here for the popcorn. One of them comes up on every beat
  const seat = lay({ lead: [128, 200], f1: [930, 126], f2: [1064, 112], f3: [-62, 126], f4: [262, 104] }, { lead: [856, 220], f1: [1850, 126], f2: [1062, 126], f3: [112, 126], f4: [648, 126] }), rest = agents.filter(a => a.id !== lead.id).slice(0, 4).map((a, i) => ({ c: a.color, x: lay([400, 800, 668, 534], [304, 496, 2046, 2230])[i], w: lay([150, 136, 120, 112], [186, 146, 150, 176])[i], at: GO + .5 + i * .5 }));
  const start = k => ({ x: seat[k][0], y: Y, w: seat[k][1], color: lead.color, state: 'happy', rot: 0 }), IN = { crew: Object.fromEntries(Object.keys(seat).map(k => [k, start(k)])), item: by.item === 'sheet' ? { kind: 'sheet', x: M.x, y: MY - 6, k: .98, rot: -.15, ok: 1, more: by.in === 'down' ? 4 : 0 } : null };
  const kickAt = t => BEATS.slice(1).reduce((v, b) => { const s = shake(t, b, day && b === DAY ? 20 : b === NUM ? 12 : 7); return [v[0] + s[0], v[1] + s[1]]; }, shake(t, GO, 26));
  const zoomAt = (t, d, guest) => { const near = 1 + .07 * P(t, .2, GO, E.in2); return t < GO ? near : (guest ? nearer(t - d, guest.zoom) : BACK) + (near - BACK) * Math.exp(-(t - GO) * 11) + .008 * ring(BEATS.slice(1), t, 10); };
  /** somebody on the heap. The lead leaps onto what comes out of the machine */
  const pose = (k, x, w, c, at, seed, t, d, guest) => {
    const y = level(t, d), sit = y + hill(x, t) + w * eyes - 26 + Math.sin(t * 2.4 + seed) * 6, rise = k ? 1 : P(t, at, at + .4, E.outBack);
    const hop = t < GO ? HITS.reduce((v, a, i) => (t > a && i ? Math.max(v, (i < 5 ? 46 : i < 9 ? 26 : 13) * bump((t - a - seed * .012) / (i < 5 ? .32 : .2))) : v), 0) : (k ? (190 + 24 * seed) * bump((t - GO) / .72) : 0) + BEATS.reduce((v, b, i) => (i && t > at + .3 ? Math.max(v, 30 * bump((t - b - seed * .015) / .34)) : v), 0);
    let p = { x, y: (k ? Math.min(Y, sit) : lerp(H + 260, sit, rise)) - hop, w, color: c, state: t < .4 || t > GO + .3 ? 'happy' : t < 1.5 ? 'idle' : 'wow', look: [clamp((M.x - x) / 300, -1, 1), t < GO ? -.55 : -.9], rot: t > GO ? Math.sin(t * Math.PI * 2 + seed * 2) * .06 : 0, glow: .4 };
    if (t > GO && t < d - .1) { const up = 1.02 * P(t, GO, GO + .1) * (1 - P(t, d - .5, d - .15)); if (up > .3) p.arms = [[1, .62, up, true], [-1, -.62, up, true]]; }
    if (rides(k, t, d)) { const v = P(t, d - 1, d - .5); p.y = lerp(level(d - 1, d) + hill(x, d - 1) + w * eyes - 26, lay(1060, 700), v) - 230 * bump(v) - 70 * bump(P(t, d - .5, d)); p.rot = .1 * Math.sin((t - d) * 9) * (1 - P(t, d - .3, d)); p.look = [0, -.3]; p.arms = [[1, .62, .96, true], [-1, -.62, .96, true]]; }
    if (t < GO) squash(p, .2 * thud(t, k === 'lead' ? 0 : -9) + .2 * hold(t)); return guest && k === 'lead' ? guest.ride(p, slot(t, guest)) : p;
  };
  /** when it all fills up, the lead stays on top, in front of everything */
  const rides = (k, t, d) => flood && k === 'lead' && t > d - 1, ALL = ['f4', 'f3', 'f2', 'f1', 'lead'], one = (k, t, d, guest) => pose(k, seat[k][0], seat[k][1], lead.color, 0, ALL.indexOf(k), t, d, guest);
  /** where they are on the frame, the camera and all. Once something comes out of the machine only the lead goes on; the others stay with the popcorn */
  const framed = (p, t, d, guest) => { const z = zoomAt(t, d, guest), q = kickAt(t); return { ...p, x: q[0] + M.x + aside(t, d, guest) + (p.x - M.x) * z, y: q[1] + FL + (p.y - FL) * z, w: p.w * z }; }, crew = (t, d, guest) => Object.fromEntries((guest ? ['lead'] : [...ALL].reverse()).map(k => [k, { ...framed(one(k, t, d, guest), t, d, guest), arms: [] }]));
  const X0 = lay(-220, -420), FAR = W + lay(240, 520), NEAR = W + lay(500, 240); let X1 = FAR; const heap = (g, t, y, dy, shade, s, seed) => { for (let j = 0; j < lay(100, 64); j++) { const base = y + dy + j * 27; if (base > BOT + 180) break; for (let i = Math.floor(X0 / 34); i <= X1 / 34 + 1; i++) { const x = i * 34 + (j % 2) * 17 + (hash(i, j, seed) - .5) * 16, yy = base + hill(x, t) + (hash(i, j + 50, seed) - .5) * 14; if (yy < BOT) puff(g, Math.floor(hash(i, j, seed + 1) * 16), x, yy, s, Math.min(2, shade + (hash(i, j, seed + 2) > .72 ? 1 : 0))); } } };
  /** the front of the heap. The deeper, the darker */
  const front = (g, t, y) => { g.fillStyle = mix('#fff6df', '#4a3a78', .2); g.beginPath(); g.moveTo(X0, BOT + 40); for (let x = X0; x <= X1; x += 30) g.lineTo(x, y + 30 + hill(x, t)); g.lineTo(X1, BOT + 40); g.fill(); heap(g, t, y, 6, 0, 1.05, 21); const deep = g.createLinearGradient(0, y + 20, 0, BOT); deep.addColorStop(0, rgba('#1a1446', 0)); deep.addColorStop(.35, rgba('#1a1446', .42)); deep.addColorStop(1, rgba('#05060f', .88)); g.fillStyle = deep; const deepH = H * 1.2 + (flood ? 400 : 0); if (LOW) { g.beginPath(); g.moveTo(X0, BOT + 40); for (let x = X0; x <= X1; x += 30) g.lineTo(x, y + 20 + Math.max(0, hill(x, t))); g.lineTo(X1, BOT + 40); g.fill(); } else g.fillRect(X0, y + 20, X1 - X0, deepH);
    // when the camera goes past its right end, the grains that stick out there are in the same shadow as the rest
    const M = g.getTransform(); if (M.a * X1 + M.e < g.canvas.width) { rim ||= document.createElement('canvas'); if (rim.width !== 120) { rim.width = 120; rim.height = Math.ceil(deepH); } const q = rim.getContext('2d'); q.setTransform(1, 0, 0, 1, 0, 0); q.globalCompositeOperation = 'source-over'; q.clearRect(0, 0, 120, rim.height); q.setTransform(1, 0, 0, 1, -X1, -(y + 20)); heap(q, t, y, 6, 0, 1.05, 21); q.globalCompositeOperation = 'source-in'; q.fillStyle = deep; q.fillRect(X1, y + 20, 120, deepH); g.drawImage(rim, X1, y + 20); } }; let rim = null;

  /** how tall the machine is just now: it gives way under every knock. And from there, how high the slot is */
  const tallNow = (t, guest) => 1 - .08 * thud(t, .04, 9, 20) + .035 * ring(HITS, t, 13) * (1 + heat(t)) - .13 * hold(t) + .12 * (t >= GO) * Math.exp(-(t - GO) * 7) + .05 * ring(BEATS, t, 9) + (guest?.knock || 0), slot = (t, guest) => FL - (FL - SLOT.y) * tallNow(t, guest);
  /** the machine: glass, pot, counter, the lid until it goes, and the sign */
  let sign = null; const machine = (g, t, guest) => {
    const hot = heat(t), run = P(t, GO, GO + .2), hit = ring(HITS, t, 13), beat = ring(BEATS, t, 9), h = hold(t), x = M.x - M.w / 2, sy = tallNow(t, guest), jig = Math.sin(t * 62) * (5 * hot * hot * (t < GO) + 3 * run * (guest ? guest.rattle : 1));
    glow(g, M.x, MY + 340, 520 + 160 * hot, PAL.gold, .22 + .22 * hot + .16 * hit * hot + .2 * beat);
    g.save(); g.translate(M.x + jig, FL); g.scale(1 / Math.sqrt(sy), sy); g.translate(-M.x, -FL);
    // glass and what is in it
    g.fillStyle = rgba('#ffcf70', .14 + .2 * hot); g.fillRect(x + 16, MY, M.w - 32, 502);
    if (IN.item && t >= 0 && t < .14) { g.save(); g.beginPath(); g.rect(x, 0, M.w, MY + 500); g.clip(); item(g, { ...IN.item, y: IN.item.y + 2100 * t }); g.restore(); }
    const inn = .05 * HITS.filter(a => a > 0 && a <= t).length * .8 + .55 * run; for (let j = 0; j < 11; j++) for (let i = 0; i < 13; i++) if (j < inn * 11.4) puff(g, i * 7 + j * 3, x + 40 + i * (M.w - 80) / 12 + (hash(i, j) - .5) * 20 + jig * (hash(i, j, 2) - .5) * 2, MY + 482 - j * 27, .9, j % 2);
    const pot = mix(mix('#8a8fa8', PAL.night, .25), '#ff7a2e', .75 * hot); g.fillStyle = mix('#8a8fa8', PAL.night, .35); g.fillRect(M.x - 6, MY + 200, 12, 50); glow(g, M.x, MY + 300, 170, '#ff7a2e', .5 * hot); g.fillStyle = pot; g.fillRect(M.x - 104, MY + 244, 208, 18); g.fillRect(M.x - 84, MY + 262, 168, 82);
    g.fillStyle = PAL.gold; for (const q of [x, x + M.w - 18]) g.fillRect(q, MY, 18, 512);
    // counter and base
    g.fillStyle = RED; g.fillRect(x, MY + 518, M.w, M.h - 518); g.fillStyle = mix(RED, PAL.night, .34); for (let i = 0; i < 5; i++) g.fillRect(x + 30 + i * 112, MY + 546, 80, M.h - 574); g.fillStyle = PAL.gold; g.fillRect(x - 14, MY + 502, M.w + 28, 20);
    // the lid claps shut on what has fallen in, jumps with every kernel, and is not seen again
    const q = t - GO, open = 1 - P(t, .04, .14); g.save(); if (q > 0) { g.translate(M.x + 760 * q, MY - 26 - 1900 * q + 900 * q * q); g.rotate(9 * q); g.translate(-M.w / 2, 26); } else { g.translate(x + M.w - 6, MY); g.rotate(1.9 * open + hit * (t > .3) * (.05 + .13 * hot)); g.translate(-M.w + 6, 0); }
    if (q < .8) { g.fillStyle = RED; g.fillRect(-14, -54, M.w + 28, 54); g.fillStyle = '#ffe9c4'; for (let i = 0; i < 6; i++) g.fillRect(28 + i * 104, -54, 52, 54); } g.restore();
    // the sign
    const bw = M.w + 74, bx = M.x - bw / 2, by = MY + 6, bh = 200; g.fillStyle = PAL.gold; g.fillRect(bx, by, bw, bh); g.fillStyle = BOARD; g.fillRect(bx + 26, by + 22, bw - 52, bh - 44);
    const step = Math.floor(t * (t < 2 ? 4 : 8)), dot = (i, dx, dy) => { const on = t > 0 && (t > GO ? (i + step) % 2 : (i + step) % 3 === 0); g.fillStyle = on ? '#fffdf2' : mix(PAL.gold, PAL.night, .5); g.fillRect(dx - 6, dy - 6, 12, 12); if (on) glow(g, dx, dy, 24, PAL.gold, .5); }, nx = 17, ny = 5; for (let i = 0; i < nx; i++) { const dx = bx + 13 + i * (bw - 26) / (nx - 1); dot(i, dx, by + 11); dot(i + 1, dx, by + bh - 11); } for (let i = 1; i < ny; i++) { const dy = by + 11 + i * (bh - 22) / ny; dot(i, bx + 13, dy); dot(i + 1, bx + bw - 13, dy); }
    const G = numGrid(SIGN, 30), u = SIGN.length > 5 ? 4 : 5, gx = Math.round(M.x - G.cols * u / 2), gy = by + 100 - 15 * u, on = k => HITS[k], lit = k => t >= on(k), fresh = k => (lit(k) ? Math.exp(-(t - on(k)) * 7) : 0);
    for (const odd of [0, 1]) numDraw(g, G, gx, gy, u, { c: mix('#7c84c8', BOARD, .66), show: k => ({ on: !lit(k) && k % 2 === odd, dy: 0 }) });
    for (let k = 0; k < SIGN.length; k++) if (lit(k)) glow(g, gx + (k + .5) * G.cols * u / SIGN.length, gy + 15 * u, 130, k === 0 && t < .3 ? PAL.gold : PAL.orange, .28 + .5 * fresh(k) + .3 * hit * (t > 2) + .3 * beat);
    // once something is printed it is scenery and no longer something to read: then it is drawn from a picture of itself, clean at any size, and nobody checks it as text
    if (guest) { if (!sign) { sign = document.createElement('canvas'); sign.width = (G.cols + 3) * 12; sign.height = (G.m.length + 3) * 12; numDraw(sign.getContext('2d'), G, 0, 0, 12, { c: PAL.paper, sh: 'solid', sc: PAL.orange, depth: 2 }); } g.imageSmoothingQuality = 'high'; g.drawImage(sign, gx, gy, sign.width * u / 12, sign.height * u / 12); }
    else numDraw(g, G, gx, gy, u, { c: PAL.paper, sh: 'solid', sc: PAL.orange, depth: 2, show: k => ({ on: lit(k), dy: -Math.round(3 * fresh(k) + (t > 2 && t < GO ? 1.4 * hit : 0) + (t >= GO ? 2.4 * beat * (Math.floor((t - GO) * 2) % 2 === k % 2) : 0)) }) });
    g.restore();
  };

  return {
    id: 'popcorn', peak: 3.5, poster: 6.5, enters: ['down', 'along'], leaves: ['grow', 'clear'], y: 0, in: IN, out: d => ({ crew: crew(d, d), item: null }), on: (t, d, guest) => crew(t, d, guest), claims: [{ say: big, is: `tokens.total / ${ONE}` }, ...(day ? [{ say: most1.str, is: `days.tokens.n / ${most1.one}` }] : [])],
    own: t => (t < GO ? { lead: start('lead') } : null),
    /** the heap runs off again, and leaves another place behind */
    cover(g, u, t) { const d = LEN; X1 = FAR; g.save(); g.translate(M.x, FL); g.scale(BACK, BACK); g.translate(-M.x, -FL); front(g, t, lerp(level(d, d), BOT + 90, .25 * u + .75 * u * u)); g.restore(); },
    /** guest: something that comes out of the machine. { zoom, aside, knock, rattle: what it does to the machine; eye: where the frame is; sink, nod: what the number does; rides, ride(pose, slot): the lead on it; draw(g, slot) } */
    draw(g, t, d, own, guest) {
      X1 = guest ? NEAR : FAR; const y = level(t, d), out = flood ? P(t, d - .9, d - .5) : 0, up = guest ? P(t, d, d + 1.7, E.io3) : 0, kick = kickAt(t), zoom = zoomAt(t, d, guest);
      const dk = P(t, GO - .02, GO + .12) * (1 - out) * (1 - .7 * up); if (dk > 0) { g.fillStyle = rgba('#05060f', .74 * dk); g.fillRect(-W, -H, W * 3, H * 3); }       // it happens in the dark: what flies is the brightest thing there is
      g.save(); g.translate(kick[0] + M.x + aside(t, d, guest), kick[1] + FL); g.scale(zoom, zoom); g.translate(-M.x, -FL);
      if (t >= GO) { glow(g, M.x, MY + 60, 1100, '#fff1c4', .8 * Math.exp(-(t - GO) * 6)); wave(g, M.x, MY + 60, t - GO); }
      if (day && t >= DAY && t < DAY + .7) { glow(g, M.x, MY + 60, 900, '#fff1c4', .6 * Math.exp(-(t - DAY) * 6)); wave(g, M.x, MY + 60, t - DAY); }
      // out of the top, a push to every beat; what goes to the left has to be down again before the words are there. Drawn behind the sign. In portrait the words are above it: after the first burst, which fills the frame, it boils over to both sides and stays under them
      const born = MY + 40, fly = (n, x, q, up, s, rot) => { const py = born - up * q + 1300 * q * q; if (q > 0 && py < y + 60) puff(g, n, x, py, s, 0, rot); };
      if (t > GO) {
        const q0 = t - GO, far = 1 - Math.exp(-6.5 * q0); if (q0 < 1.7) for (let i = 0; i < 260; i++) { const a = 3 * (hash(i, 44) - .5), v = 420 + 980 * hash(i, 45) ** .8, py = born - Math.cos(a) * v * far + lay(1500, 1000) * q0 * q0; if (py < y + 60) puff(g, i, M.x + 380 * (hash(i, 46) - .5) + Math.sin(a) * v * lay(.85, 1.25) * far, py, .9 + hash(i, 5) * .9, 0, q0 * 9 * (hash(i, 6) - .5) + .01); }
        BEATS.forEach((b, k) => { const n = day && b === DAY ? 170 : k % 4 ? 44 : 70; if (!k || t < b || t > b + 1.7) return; for (let i = 0; i < n; i++) { const q = t - b - .09 * hash(i, k, 41), s = hash(i, k, 42) - .5, up = LOW ? 430 + 390 * hash(i, k, 43) : 700 + 720 * hash(i, k, 43); fly(i + k, M.x + s * 380 + s * (LOW ? 1500 : s < 0 ? 420 : 2100) * q, q, up, .9 + hash(i, 5) * .8, q * 7 * (hash(i, 6) - .5) + .01); } });
        for (let i = 0; i < 110; i++) { const per = .9 + hash(i, 1) * .6, b = GO + hash(i, 2) * per; if (t < b) continue; const k = Math.floor((t - b) / per), from = b + k * per, q = t - from, s = hash(i, k + 3) - .5; if (from > d + (guest ? 0 : .5)) continue; fly(i + k, M.x + s * 360 + s * (LOW ? 1300 : s < 0 ? 380 : 1500) * q, q, (LOW ? 430 + hash(i, k + 9) * 370 : 680 + hash(i, k + 9) * 620) * (1 - .5 * P(from, d - .5, d + .5)), .85 + hash(i, 5) * .6, q * 6 * (hash(i, 6) - .5) + .01); }
      }
      machine(g, t, guest);
      if (t > GO) {
        g.fillStyle = mix('#cdb58e', PAL.night, .3); g.beginPath(); g.moveTo(X0, BOT + 40); for (let x = X0; x <= X1; x += 30) g.lineTo(x, y + 12 + hill(x, t)); g.lineTo(X1, BOT + 40); g.fill(); heap(g, t, y, -26, 1, .95, 7);
        // the top of the heap jumps like sand on a drum
        BEATS.forEach((b, k) => { const q = (t - b) / .44; if (k && q > 0 && q < 1) for (let i = 0; i < 42; i++) { const x = (i + hash(i, k, 51)) * (X1 - X0) / 42 + X0; puff(g, i + k, x, y - 20 + hill(x, t) - (50 + 110 * hash(i, k, 52)) * bump(q), .85, 0, q * 3 * (hash(i, k, 53) - .5) + .01); } });
      }
      const body = (k, x, w, c, at, seed) => { const p = pose(k, x, w, c, at, seed, t, d, guest); act(g, agent, p, t, seed); if (t > GO + 2 + seed * .07 && !(guest && k === 'lead')) puff(g, seed * 3, x + w * .08, p.y - w * tall - 6, .9, 0, .3 * seed + .01); return p; }, some = keys => keys.forEach(k => !(rides(k, t, d) && t > d - .78) && body(k, ...seat[k], lead.color, 0, ALL.indexOf(k)));
      rest.forEach((r, i) => t > r.at && r.x < X1 - 60 && body(null, r.x, r.w, r.c, r.at, i + 6)); some(guest ? ALL.slice(0, -1) : own ? ALL : []);
      for (const l of LOOSE) { const q = t - l.a; if (q <= 0 || t > GO + 2) continue; const f = Math.min(q, l.fall), back = q > l.fall ? 26 * bump((q - l.fall) / .2) : 0; puff(g, l.s, M.x + l.vx * f + l.vx * .1 * P(q, l.fall, l.fall + .25, E.out2), MY - 10 - l.vy * f + 950 * f * f + (q > l.fall ? 0 : 0) - back, 1.25, 0, l.r * f + .01); }
      if (guest) { guest.draw(g, slot(t, guest)); if (own && !guest.rides) some(['lead']); }
      if (t > GO) front(g, t, y); if (own && rides('lead', t, d) && t > d - .78) body('lead', ...seat.lead, lead.color, 0, 4);
      // some of them come straight at us
      lay([[-160, 300], [140, 2060], [420, -200], [230, 1290], [600, 2140], [800, 560], [1220, 120], [1000, 2020], [1260, 1180], [-180, 1240]], [[-120, 60], [330, 1120], [760, -160], [560, 640], [1010, 1180], [1290, 380], [2050, 40], [1850, 1150], [2120, 620], [60, 700]]).forEach(([tx, ty], i) => { const q = (t - GO + .02 - .012 * i) / .42; if (q <= 0 || q >= 1) return; const e = .45 * q + .75 * q * q; puff(g, i * 5, lerp(M.x, tx, e), lerp(MY + 60, ty, e) - 120 * bump(q), 1.2 + (6 + 5 * hash(i, 62)) * q * q, 0, 5 * q * (hash(i, 63) - .5) + .01); });
      g.restore(); if (own && guest?.rides) act(g, agent, framed(one('lead', t, d, guest), t, d, guest), t, 4);
      const hh = WIDE ? 30 * Math.max(3, Math.min(7, Math.floor((1002 - 26 - measure(g, UNIT, F.pixel(96))) / numGrid(big, 30).cols))) : tallUp(big); const top = WIDE ? Math.round(FL - (M.h - 181) * BACK) - hh : TELL.y; g.save(); if (guest) { const q = guest.nod, x = lay(CX, 100 + 460), y1 = top + hh / 2; g.translate(guest.eye[0], guest.eye[1] + guest.sink * up); if (q > 1.002) { g.translate(x, y1); g.scale(q, q); g.translate(-x, -y1); } }       // the number stays on the frame while the camera goes up behind it
      if (!WIDE) tell(g, t, NUM, big, ['', UNIT], { from: NUM, alpha: 1 - out }); else land(g, t, NUM, big, UNIT, 100, top, hh, { upx: 96, alpha: 1 - out, off: day ? DAY : null }); if (day && WIDE) most(g, t, DAY, day, 100, top, hh, { str: most1.str, unit: most1.unit, upx: 96, alpha: 1 - out }); g.restore();
      return { bloom: .45, flash: t >= GO ? Math.max(.2 * Math.exp(-(t - GO) * 20), day && t >= DAY ? .2 * Math.exp(-(t - DAY) * 9) : t >= NUM ? .14 * Math.exp(-(t - NUM) * 9) : 0) : 0, flashColor: '#ffe3a0' };
    },
    sfx(s, t0) {
      // one note higher with every kernel. The first five have the weight of a stamp
      const UP = [65, 69, 72, 77, 79, 79, 83, 86, 88, 79, 83, 86, 88, 91]; s.flip(t0, .4); if (day) { recordSfx(s, t0 + DAY, 1.2); s.crash(t0 + DAY, .7, 1.8); s.impact(t0 + DAY, .6); }
      HITS.forEach((a, i) => { kernel(s, t0 + a, UP[i], i < 5 ? 1.1 : i < 9 ? 1.25 : 1.3 + .05 * (i - 9), (i % 2 ? .3 : -.3) * (i > 4)); s.stamp(t0 + a, i < 5 ? .5 : i < 9 ? .4 : .34); });
      boom(s, t0 + GO); s.crash(t0 + GO, 1.2, 2.6); s.snare(t0 + GO, .7); s.clap(t0 + GO, .8); for (let k = 0; k < 30; k++) kernel(s, t0 + GO + .03 + .5 * hash(k, 71) ** 1.5, [69, 72, 76, 81, 84, 88][k % 6], .5 - .3 * k / 30, 1.4 * (hash(k, 72) - .5));
      const chord = b => (b < GO + 2 ? [69, 72, 76, 81] : b < GO + 4 ? [69, 72, 77, 81] : [67, 72, 76, 79]); BEATS.slice(1).forEach((b, k) => burst(s, t0 + b, day && b === DAY ? 1.7 : k % 2 ? 1.25 : 1, chord(b))); for (let k = 5; k < (LEN - GO) * 8 + 2; k++) if (k % 4) kernel(s, t0 + GO + k * S16, 12 + chord(GO + k * S16)[(k * 3) % 4], (k % 2 ? .3 : .42) * (1 - P(k, (LEN - GO) * 8 - 6, (LEN - GO) * 8 + 4)), (k % 4 - 2) * .4);
      s.stamp(t0 + NUM, 1.1); s.impact(t0 + NUM, .6); s.sparkle(t0 + NUM + .05, .4, 84);
    },
  };
}
