// Two cannons, one on each side, shoot tools; the lead in the middle catches them and juggles, with the two hands it has.
// It is a rhythm before it is a picture. The cannons go on the beat, and what they shoot is caught on a beat; then there is something in its hands on every eighth, and with five tools on every sixteenth.
// On the first beat of a bar both cannons go at once and everything is up in the air: the lead turns around once, and there is the number. It all comes down again, and it ends with a bow.
// Only the last cannon has not heard that it is over
import { LANG, WIDE, W, CX, lay, PAL, TAU, E, P, arm, blinkAt, clamp, lerp, hash, mix, glow, numGrid, spotOn } from '/engine/index.js';
import { T, WHOLE, amount, counted } from '../words.js';
import { FL, S16, TELL, act, around, bump, cloud, flap, glance, land, sparks, squash, tallUp, tell, thud } from '../base.js';
import { clack, shot, stab, swell, tom, whistle } from '../sounds.js';

const Y = FL + 6, PX = 88, U = lay(216, 240), TOP = Y - .74 * U, SIZE = lay(100, 110), GRIP = .42 * SIZE, SOFT = v => .5 - .5 * Math.cos(Math.PI * clamp(v));

// ---------- the score. n counts sixteenths, eight a second; a beat has four, a bar sixteen, and the act begins on a bar line ----------
const FULL = 32, BACK = 36, NUM = FULL * S16;
// The hands take turns, the left one first: whatever lands as number k lands in the hand k % 2, at the time at(k), and is thrown on to the next number of the same tool. Nothing lands as number 2: there are only two tools yet
const EARLY = [8, 12, null, 14, 16, 18, 20, 22, 24, 25, 26, 27, 28, 29, 30, 31], at = k => (k < 16 ? EARLY[k] : BACK + k - 16);
const FIRST = [0, 1, -1, 0, 1, 2, 0, 1, 2, 3, 0], ROUND = [4, 1, 2, 3, 0], who = k => (k < 11 ? FIRST[k] : ROUND[(k - 11) % 5]);
const next = k => { let q = k + 1; while (who(q) !== who(k)) q++; return q; }, after = k => at(k + 2) ?? at(k + 4);
/** when it leaves the hand again: a little more than half the time until that hand has to be there for the next one */
const thrown = k => at(k) + (k < 8 ? .55 * Math.min(4, after(k) - at(k)) : 1.15);
const TOOL = [{ kind: 'magnifier', from: -1, shot: 4 }, { kind: 'pencil', from: 1, shot: 8 }, { kind: 'terminal', from: -1, shot: 12 }, { kind: 'folder', from: -1, shot: 20 }, { kind: 'wrench', from: 1, shot: 24 }].map((o, j) => ({ ...o, j, k: [0, 1, 5, 9, 11][j] }));
const SHOTS = { '-1': [4, 12, 20, FULL], 1: [8, 24, FULL] }, BANGS = [4, 8, 12, 20, 24, FULL];
/** how it ends, on the beats of the act: FIN, the bow, and that cannon; three taps; and BONK, a beat after it. When the act has to wait for the next one there is more juggling, and half a second more of seeing stars. LAST: the last one that is caught. That tool and the one before it stay in its hands, the three before them go to the others */
const tail = d => { const FIN = d - (d >= 8 ? 1.5 : 1); return { FIN, BONK: FIN + .5, LAST: Math.round(FIN / S16) - 1 - BACK + 16 }; };

// ---------- the cannons: -1 is the left one, 1 the right one. A is where they point, seen from the left one, M where the mouth is ----------
const GUN = { x: lay(136, 250), k: lay(.58, .74), a: lay(-1.1, -1.02) }, GY = FL - 106 * GUN.k, LEN = 252 * GUN.k, side = s => (s < 0 ? GUN.x : W - GUN.x), MUZ = s => [side(s) - s * Math.cos(GUN.a) * LEN, GY + Math.sin(GUN.a) * LEN];

// ---------- the hands. They catch on the outside, scoop, and let go further in ----------
const HY = Y - .5 * U, OUT = lay(.9, 1) * U, IN = .68 * U;
const hand = (s, n) => {
  let k = s < 0 ? 0 : 1; if (n < at(k)) return [CX + s * OUT, HY - 10 - 16 * bump((n - at(k) + 3) / 3)]; for (let q = k; q < 90; q += 2) { if (at(q) == null) continue; if (at(q) > n) break; k = q; }
  const a = at(k), b = thrown(k), c = after(k), big = k > 10 && k < 16, u = (n - a) / (b - a); if (u <= 1) return [CX + s * lerp(OUT, IN, SOFT(u)), HY - lerp(10, 34, u * u) + (8 + 12 * (b - a)) * Math.sin(Math.PI * u ** .8)];
  const v = clamp((n - b) / (c - b)); return [CX + s * lerp(IN, OUT, SOFT(v)), HY - lerp(34, 10, v) - (big ? 120 : 8 + 7 * (c - b)) * Math.sin(Math.PI * v ** .7)];
};
const above = ([x, y], rot) => [x + Math.sin(rot) * GRIP, y - Math.cos(rot) * GRIP];
/** how it lies in the hand, u of the way from being caught to being thrown */
const lean = (s, u) => s * lerp(.34, -.2, SOFT(u));

// ---------- the tools: each of them is either in a hand or in the air. How high it goes is a matter of how long it takes, as with anything that is thrown; only up there, below the number, they hang a little ----------
const H0 = lay(290, 238), MOST = lay(450, 338), high = n => Math.min(MOST, H0 * (n / 3.85) ** 2), fly = ([x0, y0], [x1, y1], h, u) => [lerp(x0, x1, u), lerp(y0, y1, u) - 4 * h * u * (1 - u)];
/** where a tool is, n sixteenths into the act: { x, y, rot, s, free }. free: how far it is on its way; null in a hand. Nothing at all: it is still in the cannon, or no business of the lead's any more */
const where = (o, n, last) => {
  const put = ([x, y], rot, free = null, s = SIZE) => ({ kind: o.kind, x, y, rot, s, free }), first = at(o.k); if (n < o.shot) return null;
  if (n < first) { const s = o.k % 2 ? 1 : -1, u = (n - o.shot) / (first - o.shot), r = lean(s, 0); return put(fly(MUZ(o.from), above(hand(s, first), r), Math.min(lay(420, 280), high(first - o.shot)), u), r - o.from * TAU * 2 * (1 - u), u, SIZE * lerp(.6, 1, P(u, 0, .3))); }
  let k = o.k; while (next(k) <= last && at(next(k)) <= n) k = next(k); const s = k % 2 ? 1 : -1, a = at(k), b = thrown(k); if (n < b || k > last - 2) { const r = lean(s, (n - a) / (b - a)); return put(above(hand(s, n), r), r); }
  if (k > last - 5) return null; const q = next(k), z = q % 2 ? 1 : -1, c = at(q), u = (n - b) / (c - b), up = k > 10 && k < 16, r0 = lean(s, 1), r1 = lean(z, 0), [x, y] = fly(above(hand(s, b), r0), above(hand(z, c), r1), high(c - b), u);
  return put([x + (up ? (k - 13) * lay(74, 118) * Math.sin(Math.PI * u) : 0), y], lerp(r0, r1, u) + s * TAU * (up ? 2 : 1) * u, u);
};

// ---------- the tools: fourteen cells at the most, each way ----------
const INK = { w: '#f4f6ff', k: '#141a4a', S: '#dfe5ff', s: '#8f9bd6', y: PAL.gold, Y: '#d98a1e', r: PAL.red, R: '#a32d5c', p: PAL.pink, o: '#ff9a4d', O: '#c25f26', c: '#a9e2ff', b: PAL.sky, B: '#2b6fc0', m: PAL.mint, M: '#1fa57a', n: '#c98d52', N: '#86572d', v: PAL.violet, V: '#6d52e6', t: '#ffe3b0', g: '#5b66b8' };
const cells = f => Array.from({ length: 14 }, (_, j) => Array.from({ length: 14 }, (_, i) => f(i, j)).join('')), rows = s => s.split('|');
const TOOLS = {
  magnifier: cells((i, j) => { const r = Math.hypot(i - 5, j - 5), k = i + j; if (r < 5.4) return r > 3.7 ? (k < 10 ? 'y' : 'Y') : Math.hypot(i - 3.6, j - 3.4) < 1.3 ? 'w' : 'c'; return Math.abs(i - j) <= 1 && k > 17 ? (i > j ? 'n' : 'N') : '.'; }),
  pencil: rows('...........pp.|..........pppp|.........Sspp.|........yySs..|.......yyYyS..|......yyYyy...|.....yyYyy....|....yyYyy.....|...yyYyy......|..tyYyy.......|..ttyy........|.tttt.........|.gtt..........|gg............'),
  terminal: rows('SSSSSSSSSSSSSS|SgSgSgSSSSSSSS|SkkkkkkkkkkkkS|SkmkkkkkkkkkkS|SkkmkkkkkkkkkS|SkkkmkkkkkkkkS|SkkmkkkkkkkkkS|SkmkkmmmmkkkkS|SkkkkkkkkkkkkS|SSSSSSSSSSSSSS'),
  wrench: rows('Ss....Ss|SSs..SSs|SSs..SSs|SSSssSSs|.SSSSSs.|..SSSs..|..SSSs..|..SSSs..|..SSSs..|..SSSs..|.SSSSSs.|SSs..SSs|SSs..SSs|.SSSSSs.'),
  folder: rows('.ooooo........|ooooooo.......|OOOOOOOOOOOOO.|OwwwwwwwwwwwO.|OwwwwwwwwwwwO.|oooooooooooooo|oooooooooooooo|oooooooooooooo|oooooooooooooo|oooooooooooooO|OOOOOOOOOOOOOO'),
  hammer: rows('.SSSSSSSS...|SSSSSSSSSSS.|SSSSSSSSSSSs|SSSSrRSss.ss|ssssrRsss..s|....rR......|....rR......|....rR......|....rR......|....rR......|....rR......|....rR......|....rR......|....rR......'),
};
const stock = new Map(), keep = (key, w, h, make) => { let c = stock.get(key); if (!c) { c = document.createElement('canvas'); c.width = w; c.height = h; make(c.getContext('2d')); stock.set(key, c); } return c; };
/** a tool. Drawn once, with a dark edge, then only moved and turned. s: of fourteen cells; hot: how bright, 0..1 */
const picture = kind => { const R = TOOLS[kind], c = 12, e = 5; return keep(kind, R[0].length * c + 4 * e, R.length * c + 4 * e, g => { for (const pass of [0, 1]) R.forEach((r, j) => [...r].forEach((k, i) => { if (!INK[k]) return; g.fillStyle = pass ? INK[k] : PAL.night; if (pass) g.fillRect(i * c + 2 * e, j * c + 2 * e, c, c); else g.fillRect(i * c + e, j * c + e, c + 2 * e, c + 2 * e); })); }); };
const tool = (g, { kind, x, y, s, rot = 0, flip = false }, hot = 0, alpha = 1) => { const im = picture(kind), z = s / 168; g.save(); g.globalAlpha *= alpha; g.translate(x, y); if (rot) g.rotate(rot); g.scale(flip ? -z : z, z); g.drawImage(im, -im.width / 2, -im.height / 2); if (hot > .02) { g.globalCompositeOperation = 'lighter'; g.globalAlpha *= Math.min(1, hot); g.drawImage(im, -im.width / 2, -im.height / 2); } g.restore(); };
/** something let go at (x, y): it falls, hops once, and lies there. up: how fast it goes up first; to: where on the floor */
const G = 3600, lies = (kind, s) => { const R = TOOLS[kind], w = R[0].length, h = R.length, flat = h > w || kind === 'pencil'; return { rot: kind === 'pencil' ? Math.PI / 4 : flat ? Math.PI / 2 : 0, high: (kind === 'pencil' ? 2.6 : (flat ? w : h) / 2) * s / 14 }; };
const falls = ({ kind, x, y, s, rot = 0 }, a, { up = 0, to = x, way = 1 } = {}) => { const q = lies(kind, s), h = Math.max(1, FL + 5 - q.high - y), T1 = (up + Math.sqrt(up * up + 2 * G * h)) / G, b = clamp((a - T1) / .2); return { kind, s, x: lerp(x, to, clamp(a / (T1 + .2))), y: a < T1 ? y - up * a + .5 * G * a * a : y + h - 24 * bump(b), rot: lerp(rot, q.rot + way * TAU, clamp(a / T1)), T1 }; };
/** a cannon. back: how far it is thrown back; full: how full it is. Drawn as the left one */
const cannon = (g, s, t, { back, full }) => {
  const r = (c, x, y, w, h) => { g.fillStyle = c; g.fillRect(x, y, w, h); }, V = ['#6a55e8', '#4636ae', '#9d8cff'], O = [PAL.gold, '#d98a1e', '#ffefad'];
  g.save(); g.translate(side(s) + s * back * .8, GY - back * .22); g.scale(-s * GUN.k, GUN.k); g.save(); g.rotate(-.62); r('#1b2768', -150, -2, 152, 34); r('#3d4ab0', -150, -8, 152, 26); g.restore(); r('#26358f', -160, 88, 66, 18);
  g.save(); g.rotate(GUN.a - back * .004); const part = (x0, x1, h, c) => { h *= 1 + full * (.4 + .6 * bump((x0 + x1) / 440)); r(c[1], x0, -h / 2, x1 - x0, h); r(c[0], x0, -h / 2, x1 - x0, h * .7); r(c[2], x0, -h / 2, x1 - x0, h * .14); };
  part(-104, -80, 44, O); part(-84, 0, 142, V); part(0, 112, 134, V); part(112, 214, 128, V); part(-60, -42, 152, O); part(92, 110, 144, O); part(210, 252, 162, O); r('#0b1138', 246, -66, 7, 132);
  for (const [i, j, w, h] of [[4, 0, 1, 2], [3, 2, 3, 1], [0, 3, 9, 1], [1, 4, 7, 1], [2, 5, 5, 1], [1, 6, 3, 1], [5, 6, 3, 1], [1, 7, 1, 1], [7, 7, 1, 1]]) r('#fff6df', 128 + i * 7, -32 + j * 7, w * 7 + .4, h * 7 + .4); g.restore();
  g.translate(-4, 14); g.rotate(-back * .02); g.lineWidth = 24; g.strokeStyle = '#8f1d3f'; g.beginPath(); g.arc(0, 0, 80, 0, TAU); g.stroke(); g.lineWidth = 15; g.strokeStyle = PAL.pink; g.beginPath(); g.arc(0, 0, 82, 0, TAU); g.stroke(); for (let i = 0; i < 4; i++) { g.save(); g.rotate(i * Math.PI / 4 + .2); r('#c93b78', -72, -6, 144, 12); g.restore(); } r('#d98a1e', -21, -21, 42, 42); r(PAL.gold, -21, -21, 32, 32); g.restore();
};

export function calls(ctx) {
  const { D, agent, agents, lead } = ctx, sum = D.together?.tool_calls; if (!(sum >= 100)) return null;
  const all = amount(sum), say = ({ str, unit }, v) => [T.called[0], unit ? unit + (LANG === 'zh' ? '' : ' ') + T.called[1] : counted(v, T.called[1])];
  // it counts what is caught, one after the other; and once there are five of them, faster than anybody can count
  const SLOW = EARLY.filter(n => n != null && n < 24), count = n => (n < 24 ? SLOW.filter(a => a <= n).length : Math.floor(Math.exp(lerp(Math.log(SLOW.length + 1), Math.log(sum * .94), Math.min(7, Math.floor(n - 24 + 1e-6)) / 7))));
  // whoever else is there: two at the cannons, the rest in between. With nobody else there, the same one, lighter and darker
  const others = agents.filter(a => a !== lead).map(a => a.color), hues = others.length ? others : [mix(lead.color, '#ffffff', .42), mix(lead.color, PAL.night, .34), mix(lead.color, '#ffffff', .2)];
  const crowd = lay([[134, 84, -1], [946, 84, 1], [280, 72], [800, 72]], [[82, 112, -1], [1838, 112, 1], [440, 104], [1480, 104], [590, 88], [1330, 88]]).map(([x, w, gun], i) => ({ i, x, w, gun, c: hues[i % hues.length] }));
  // the three that get something at the end, in the order in which the lead throws: to the right, to the left, to the right
  const GETS = lay([3, 2, 1], [5, 4, 3]);

  // ---------- the lead ----------
  /** where it looks: at whatever is highest just then */
  const eyes = (n, last) => { let x = 0, m = 0; for (let k = -2; k <= 2; k++) { const up = TOOL.map(o => where(o, n + k * .4, last)).filter(q => q?.free != null).sort((a, b) => a.y - b.y)[0]; if (up) { x += up.x - CX; m++; } } return [m ? clamp(x / m / (.9 * U), -1, 1) : 0, -.9]; };
  const pose = (t, d) => {
    const { FIN, BONK, LAST } = tail(d), n = t / S16, p = { x: CX, y: Y, w: U, color: lead.color, state: 'happy', look: [-.8, -.4], glow: .5, rot: 0 }; if (t <= 0 || t >= d) return p; let q = .13 * thud(t, 0);
    if (t < FIN) {
      p.look = n < 8 ? [-1, -.35] : n < 12 ? [1, -.35] : eyes(n, LAST); p.state = n < 4 ? 'happy' : [4, 8, 12].some(a => n >= a && n < a + 2.4) || n >= 24 && n < FULL ? 'wow' : n < 14 ? 'idle' : 'happy';
      if (n >= 4 && n < 8) p.y -= 30 * bump((n - 4) / 2.4); q += .1 * thud(t, 6.4 * S16, 16, 28);
      // it leans to where something lands, gives way under it, and on the beat all of it goes down and up
      for (let k = 0; k <= LAST; k++) { const a = at(k); if (a == null || n < a || n > a + 5) continue; const s = k % 2 ? 1 : -1, w = k < 8 ? 1 : .6, u = (n - a) / (k < 8 ? 3 : 2); p.x += s * 13 * w * bump(u); p.rot += s * .045 * w * bump(u); q += .055 * w * thud(t, a * S16, 20, 34); }
      if (n >= 16 && (n < FULL || n >= BACK)) { const a = n % 4; p.y -= (n < 24 ? 9 : 17) * bump((a - .5) / 3.2); q += .06 * Math.exp(-a * 1.1); }
      if (n >= FULL && n < BACK) { const u = (n - FULL) / (BACK - FULL); p.y -= lay(74, 62) * bump(u); p.state = 'happy'; q -= .1 * bump(u * 1.6); } q += .15 * thud(t, BACK * S16, 13, 24);
    } else if (t < BONK) { const u = (t - FIN) / (BONK - FIN); q -= .09 * Math.exp(-u * 5) * Math.cos(u * 9); if (u > .5) { p.state = 'wow'; p.look = [-.5, -1]; } }
    else { const u = P(t, BONK, d - .12), a = (t - BONK) * TAU * 2.2, ok = P(t, d - .16, d - .03); q = .3 * thud(t, BONK, 9, 21) * (1 - ok); p.state = ok ? 'happy' : 'wow'; p.look = [lerp(Math.cos(a), -.8, ok), lerp(Math.sin(a), -.4, ok)]; p.rot = .16 * Math.sin((t - BONK) * TAU * 2) * (1 - u) * P(t, BONK, BONK + .08); }
    return squash(p, q);
  };
  /** its two hands, all through the act */
  const reach = (t, d, s, p) => {
    const { FIN, BONK } = tail(d), n = t / S16, mixed = (a, b, v) => [lerp(a[0], b[0], v), lerp(a[1], b[1], v)], rest = spotOn(p, .6 * s, .62), b = FIN / S16 - (s > 0 ? 1 : 2);
    if (n < b) { const a = mixed(rest, hand(s, n), P(n, 1, 6, SOFT)), v = P(n, FULL + .5, FULL + 1.3) * (1 - P(n, BACK - 1.3, BACK - .2)); return v ? mixed(a, spotOn({ ...p, sx: 1 }, .2 * s, 1.08), v) : a; }
    const bow = spotOn(p, .74 * s, .98); if (t < BONK) return mixed(hand(s, Math.min(n, b + .3)), bow, P(n, b + .15, b + (s > 0 ? 1.2 : 2), E.out3));
    return mixed(mixed(bow, spotOn(p, .7 * s, .2 + .08 * Math.sin((t - BONK) * 22 + s)), P(t, BONK, BONK + .1)), rest, P(t, d - .2, d - .02));
  };

  // ---------- the cannons ----------
  const gun = (s, t, d) => { const { FIN } = tail(d); let back = 0, full = 0; for (const [a, k, f] of [...SHOTS[s].map(n => [n * S16, n === FULL ? 44 : 34, .2]), ...(s < 0 ? [[FIN, 44, .3]] : [])]) { if (t >= a) back = Math.max(back, k * Math.exp(-(t - a) * 10)); if (t > a - .2 && t < a + .1) full = f * (t < a ? P(t, a - .2, a) ** 2 : 1 - P(t, a, a + .1)); } return { back, full }; };
  const smoke = (g, s, a, big = 1) => { if (a < 0 || a > .5) return; const [x, y] = MUZ(s), u = a / .5, e = E.out3(u); for (let k = 0; k < 6; k++) { const v = GUN.a + 1.5 * (k / 5 - .5), r = big * (38 + 54 * hash(k, 41)) * e; cloud(g, x - s * Math.cos(v) * r, y + Math.sin(v) * r - 20 * u, big * (15 + 13 * hash(k, 42)) * (.6 + .6 * e) * (1 - .5 * u), '#c9d2ff', .62 * (1 - u) ** 1.4); } if (a < .15) { const v = 1 - a / .15; glow(g, x, y, 170 * big, '#ffb84a', .9 * v); for (let k = 0; k < 9; k++) { const c = GUN.a + 2 * (k / 8 - .5), r = big * (26 + 420 * a) * (k % 2 ? .74 : 1.1), z = 19 * v * big; g.fillStyle = k % 2 ? PAL.gold : '#fff6df'; g.fillRect(x - s * Math.cos(c) * r - z / 2, y + Math.sin(c) * r - z / 2, z, z); } } };
  /** what comes out of both of them when there is something to celebrate: squares of all colours, that flutter down again */
  const PAPER = [PAL.gold, PAL.pink, PAL.mint, PAL.sky, PAL.orange, PAL.paper], confetti = (g, a) => { if (a < 0 || a > 1.9) return; g.save(); g.globalAlpha *= 1 - P(a, 1.3, 1.9); for (const s of [-1, 1]) for (let k = 0; k < 30; k++) { const [x, y] = MUZ(s), r = lay(900, 1150) * (.45 + .75 * hash(k, 51, s + 2)), v = GUN.a + 1.1 * (hash(k, 52, s + 2) - .5), z = 9 + 8 * hash(k, 53), e = 1 - Math.exp(-3.4 * a), py = y + Math.sin(v) * r * e * .5 + 250 * a * a, f = Math.abs(Math.sin(a * (6 + 5 * hash(k, 54)) + k)); if (py > FL - 4) continue; g.fillStyle = PAPER[k % 6]; g.fillRect(x - s * Math.cos(v) * r * e * .62 + 16 * Math.sin(a * 5 + k) - z / 2, py - z * f / 2, z, Math.max(3, z * f)); } g.restore(); };

  // ---------- where nothing may be: the number and its words, and how many there are of them ----------
  const most = Math.min(sum, WHOLE - 1), tallest = tallUp(all.str), small = Math.min(tallest, tallUp(amount(most).str));

  // ---------- the others ----------
  /** what one of them gets: which tool, when the lead lets go of it and when it is there */
  const gift = (q, d) => { const i = GETS.indexOf(q.i), { FIN, LAST } = tail(d); if (i < 0) return null; const k = LAST - 4 + i, s = k % 2 ? 1 : -1; return { kind: TOOL[who(k)].kind, off: thrown(k) * S16, there: FIN + (i + 1) * S16, from: above(hand(s, thrown(k)), lean(s, 1)), rot: lean(s, 1), way: s }; };
  const mate = (q, t, d) => {
    const { FIN, BONK } = tail(d), n = t / S16, p = { x: q.x, y: Y, w: q.w, color: q.c, state: 'happy', look: [clamp((CX - q.x) / 400, -1, 1), -.7], glow: .24, rot: 0, arms: [] }; let hop = 0;
    if (t > 0 && t < d) {
      const up = v => [[1, .5, v, true], [-1, -.5, v, true]];
      // it holds its ears, and at every shot it is off the ground
      if (q.gun) {
        const own = SHOTS[q.gun].map(a => a * S16).concat(q.gun < 0 ? FIN : []), soon = own.find(a => t < a); if (soon != null && soon - t < .3) p.look = [-q.gun * .9, -.2];
        for (const a of own) { const u = (t - a) / .24; if (u >= 0 && u < 1) { hop = Math.max(hop, 46 * bump(u)); p.state = 'wow'; p.rot = q.gun * .1 * bump(u); } squash(p, .14 * thud(t, a + .24, 16, 26)); } if (n < FULL + 1 || q.gun < 0 && t > FIN - .2 && t < BONK) p.arms = [[1, .5, .56, true, .14, .34], [-1, -.5, .56, true, .14, .34]];
      } else for (const a of [4, 8, 12]) hop = Math.max(hop, 14 * bump((n - a - .2 * q.i) / 2));
      // on every beat, all together
      if (n >= 16 && t < FIN && !p.arms.length) { const a = n % 4; hop = Math.max(hop, (n < FULL ? 14 : 30) * bump((a - .3) / 3)); squash(p, .07 * Math.exp(-a * 1.2)); p.arms = n < FULL ? [] : up(lerp(.62, 1, bump((a - .2) / 3.2))); if (n >= 24 && n < BACK) p.state = 'wow'; }
      else if (t >= FIN && !p.arms.length) p.arms = up(.98);
    }
    const o = gift(q, d); if (o && t > o.there - .3) { const v = P(t, o.there - .3, o.there - .1); p.arms = [[1, lerp(.5, .3, v), lerp(.6, 1.06, v), true], [-1, lerp(-.5, -.3, v), lerp(.6, 1.06, v), true]]; if (t < o.there) p.look = [0, -1]; if (t < d) { hop = .32 * q.w * bump((t - o.there + .16) / .32); squash(p, .14 * thud(t, o.there + .16)); } }
    p.y -= hop; return p;
  };
  const mine = (q, p) => { const s = .8 * q.w, [x, y] = spotOn(p, 0, 1.04); return [x, y - .4 * s, s]; };

  /** the last one: out of the cannon, onto the head, and off to the side */
  const lone = (t, d) => {
    const { FIN, BONK } = tail(d), s = .46 * U, a = MUZ(-1), top = [CX - 4, TOP - .34 * s]; if (t < BONK) { const u = (t - FIN) / (BONK - FIN), [x, y] = fly(a, top, lay(250, 200), u); return { kind: 'hammer', x, y, s: s * lerp(.6, 1, P(u, 0, .3)), rot: Math.PI * 3 * u }; }
    const u = P(t, BONK, BONK + .34), v = P(t, BONK + .34, BONK + .46); return { kind: 'hammer', x: CX + U * (.98 * u + .1 * v), y: lerp(top[1], FL + 5 - .43 * s, u * u) - .46 * U * bump(u) * (1 - .3 * u) - 14 * bump(v), s, rot: Math.PI * (1 + 1.5 * u) };
  };
  return {
    id: 'calls', peak: NUM + .2, enters: ['along'], leaves: ['along', 'up', 'back'], y: 0, in: { crew: { lead: pose(0, 9) }, item: null }, out: d => ({ crew: { lead: pose(d, d) }, item: null }), claims: [{ say: all.str, is: `together.tool_calls / ${all.one}` }],
    own: (t, d) => ({ lead: pose(clamp(t, 0, d), d), item: null }),
    draw(g, t, d, own) {
      const { FIN, BONK, LAST: last } = tail(d), n = t / S16, on = t > 0 && t < d, p = pose(t, d), pulse = n >= 16 && t < FIN ? Math.exp(-(n % 4) * .9) : 0, hot = n < FULL ? 0 : Math.exp(-(n - FULL) * .5);
      const jolt = BANGS.map(k => [k * S16, k === FULL ? 11 : 6]).concat([[FIN, 7], [BONK, 9]]).reduce((v, [b, k]) => (t < b ? v : v + k * Math.exp(-(t - b) * 10) * Math.cos((t - b) * 60)), 0);
      if (on) glow(g, CX, HY - 150, lay(430, 460), '#8fa4ff', .13 * pulse + .3 * hot); g.save(); g.translate(0, jolt); confetti(g, t - NUM);
      for (const s of [-1, 1]) { cannon(g, s, t, gun(s, t, d)); const b = t - SHOTS[s][0] * S16; if (b > -.36 && b < 0 && t > 0) { const x = side(s) + s * 62 * GUN.k, y = GY - 78 * GUN.k; glow(g, x, y, 44, '#ffb84a', .7); for (let k = 0; k < 6; k++) { const c = Math.floor(t * 24), v = hash(k, c) * TAU, r = 8 + 22 * hash(k, c, 3); g.fillStyle = k % 2 ? PAL.gold : '#fff6df'; g.fillRect(x + Math.cos(v) * r - 4, y + Math.sin(v) * r - 4, 8, 8); } } }

      for (const q of crowd) {
        const m = mate(q, t, d); act(g, agent, m, t, q.i + 21); const o = gift(q, d); if (!o || t < o.off) continue;
        if (t >= o.there) { const [x, y, s] = mine(q, m); tool(g, { kind: o.kind, x, y, s, rot: .1 * Math.sin(t * 5 + q.i) }, .6 * Math.exp(-(t - o.there) * 12)); } else { const [x, y, s] = mine(q, mate(q, o.there, d)), u = (t - o.off) / (o.there - o.off), [ax, ay] = fly(o.from, [x, y], 150, u); tool(g, { kind: o.kind, x: ax, y: ay, s: lerp(SIZE, s, u), rot: lerp(o.rot, o.way * TAU, u) }); }
      }

      // ---- the lead. Once it turns around on the spot, while there is nothing to catch
      const turn = n > FULL + .6 && n < BACK - .4 ? Math.cos(TAU * SOFT((n - FULL - .6) / (BACK - FULL - 1))) : 1;
      if (own) agent(g, { blink: blinkAt(t, 1), mouth: 1, ...p, sx: (p.sx ?? 1) * (Math.abs(turn) < .07 ? .07 : turn) });

      // ---- what is in the air, and in its hands. What is quick leaves two shadows of itself
      if (t > 0 && t < BONK) for (const o of TOOL) {
        let q = where(o, n, last); if (!q) continue; const kept = [last - 1, last].find(k => who(k) === o.j && n >= at(k)), s = kept % 2 ? 1 : -1; if (kept) { const r = lerp(lean(s, 0), .2 * s, P(n, at(kept), at(kept) + 2)), [x, y] = above(reach(t, d, s, p), r); q = { ...q, x, y, rot: r, free: null }; }
        if (q.free != null) for (const [e, v] of [[.7, .12], [.35, .24]]) { const z = where(o, n - e, last); if (z?.free != null && z.free < q.free) tool(g, z, 0, v); }
        let since = 99; for (let k = o.k; k <= last && at(k) <= n; k = next(k)) since = n - at(k); if (hot > .05) glow(g, q.x, q.y, SIZE * .95, '#ffffff', .4 * hot); tool(g, q, Math.min(1, .75 * Math.exp(-since * .9) + .7 * hot));
      }
      if (t >= BONK) for (const k of [last - 1, last]) { const s = k % 2 ? 1 : -1, b = BONK - 1e-4, [x, y] = above(reach(b, d, s, pose(b, d)), .2 * s); tool(g, falls({ kind: TOOL[who(k)].kind, x, y, s: SIZE, rot: .2 * s }, t - BONK, { up: 260, to: x + s * lay(26, 70), way: s })); }
      if (own && on) {
        const body = { ...p, sx: (p.sx ?? 1) * lerp(.4, 1, Math.abs(turn)) }; for (const s of [-1, 1]) arm(g, agent, body, s, reach(t, d, s, p), { bend: .12, up: n > 6 && t < FIN - .2 ? .4 : .52 });
        // where something lands there is a spark, and the bigger ones are on the beat
        for (let k = 0; k <= last; k++) { const b = at(k); if (b == null || n < b || n > b + 1.6) continue; const [x, y] = hand(k % 2 ? 1 : -1, b), z = b % 4 === 0; sparks(g, x, y - .3 * GRIP, (n - b) * S16, .2, z ? 10 : 6, z ? 92 : 62, z ? 80 : 54, z ? PAL.gold : PAL.paper, z ? 13 : 10); }
        // and it is hard work
        if (n >= 26 && n < FULL || n >= BACK + 2 && t < FIN) for (const s of [-1, 1]) for (let k = 0; k < 2; k++) { const u = ((n + k * 2 + (s > 0 ? 1 : 0)) % 4) / 3; if (u > 1) continue; g.save(); g.globalAlpha *= 1 - u * u; g.fillStyle = '#a9e2ff'; g.fillRect(p.x + s * (.4 * U + (70 + 30 * k) * u) - 5, p.y - .74 * U + 7 - 90 * u + 130 * u * u, 10, 14); g.restore(); }
      }
      for (const s of [-1, 1]) { for (const k of SHOTS[s]) smoke(g, s, t - k * S16, k === FULL ? 1.35 : 1); if (s < 0) smoke(g, s, t - FIN, 1.3); }

      // ---- the last one
      if (t >= FIN) tool(g, lone(t, d), .8 * Math.exp(-(t - FIN) * 14));
      if (own && on && t >= BONK) { sparks(g, CX, TOP, t - BONK, .36, 13, .7 * U, .5 * U, PAL.gold, 14, 0, Math.PI); const v = P(t, BONK + .05, BONK + .13) * (1 - P(t, d - .12, d - .02)); for (let i = 0; i < 6 && v > 0; i++) { const b = i * TAU / 6 + (t - BONK) * 9, x = p.x + Math.cos(b) * .54 * U, y = p.y - .96 * U + Math.sin(b) * .11 * U, z = 8 * v; g.fillStyle = i % 2 ? PAL.gold : PAL.paper; g.fillRect(x - z * 1.5, y - z / 2, z * 3, z); g.fillRect(x - z / 2, y - z * 1.5, z, z * 3); } }
      g.restore();

      // the number: it counts what one sees
      const FROM = EARLY[0] * S16; if (t >= FROM) {
        const v = count(n), q = t < NUM ? amount(v) : all, words = say(q, t < NUM ? v : sum);
        if (!WIDE) tell(g, t, NUM, q.str, words, { from: FROM, off: d + .15, h: t < NUM ? small : tallest, y: TELL.y + (t < NUM ? tallest - small : 0) });
        else if (t < d + .2) { const l = around(words, q.str, PX), shut = flap(t, d + .2); g.save(); g.translate(0, 174 * (1 - shut)); g.scale(1, shut); if (words[0]) glance(g, words[0], l.x0, 264, PX); glance(g, words[1], l.xn + numGrid(q.str, 30).cols * 6 + 26, 264, PX); land(g, Math.max(t, NUM), NUM, q.str, '', l.xn, 84, 180, { row: t < NUM ? null : l.row, kick: t < NUM ? 0 : Math.min(.24, 36 / (numGrid(q.str, 30).cols * 6)) }); g.restore(); }
      }
      return { bloom: .5, flash: t >= NUM ? .17 * Math.exp(-(t - NUM) * 8) : 0, flashColor: '#c9d6ff' };
    },
    sfx(s, t0, d) {
      const { FIN, BONK, LAST } = tail(d), on = n => t0 + n * S16;
      // There are more sounds here than in any other act, so each of them is smaller: together they are no louder than the sounds of the others are
      const knock = (t, m, v, pan) => clack(s, t, m, v * .4, pan), gun = (t, v, pan) => shot(s, t, v * .54, pan);
      // the cannons, on the beat
      for (const e of [-1, 1]) for (const n of SHOTS[e]) if (n !== FULL) gun(on(n), 1, e * .7);
      gun(on(FULL), 1.25, 0); s.crash(on(FULL), .34); [69, 76, 81, 88].forEach((m, i) => s.bell(on(FULL) + i * .03, m, .34 - .05 * i, 1.6, (i % 2 ? 1 : -1) * .35));
      // what is caught: a knock on wood, and a note. It goes up while there is more and more to do, comes down with what comes down, and then it runs
      const UP = [81, 88, 0, 84, 88, 91, 84, 88, 84, 86, 88, 91, 93, 96, 98, 100], DOWN = [100, 96, 93, 88, 84], RUN = [84, 93, 88, 96, 88, 93, 91, 98];
      for (let k = 0; k <= LAST; k++) { const n = at(k); if (n != null) knock(on(n), k < 16 ? UP[k] : k < 21 ? DOWN[k - 16] : RUN[(k - 21) % 8], n % 4 === 0 ? 1.15 : n % 2 ? .7 : .9, k % 2 ? .35 : -.35); }
      swell(s, on(24), on(FULL), 1); for (let k = 0; k < 4; k++) s.snare(on(28 + k), .14 + .09 * k); s.whoosh(on(FULL), .42, .6, false); s.whoosh(on(BACK - 2.4), .3, .4, true);
      for (let n = 40; n * S16 < FIN - .01; n += 4) tom(s, on(n), 45, .34);
      // the bow, and the cannon that was not told; tap, tap, tap, and there it is
      stab(s, t0 + FIN, [57, 64, 69, 72, 76], .9); s.crash(t0 + FIN, .28); gun(t0 + FIN, 1, -.7); whistle(s, t0 + FIN + .06, t0 + BONK, .3); [84, 81, 88].forEach((m, k) => knock(t0 + FIN + (k + 1) * S16, m, .85, [.6, -.6, .8][k]));
      knock(t0 + BONK, 81, 1.5, 0); knock(t0 + BONK, 69, 1.3, 0); s.stamp(t0 + BONK, .42); s.pop(t0 + BONK, 64, .8); [93, 96, 93].forEach((m, k) => s.bell(t0 + BONK + .125 * (k + 1), m, .2, .3, k % 2 ? .5 : -.5)); for (const [a, m] of [[.375, 62], [.4375, 57]]) knock(t0 + BONK + a, m, .4, .3);
    },
  };
}
