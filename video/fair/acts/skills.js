// A hat on a stand, upside down, with a wand in it. Every knock on the brim brings out a card: one for each skill of their own making. The cards open into a fan over the stage,
// from both ends towards the middle, quicker and quicker, until there is room for one more. The hat is stuck. One good blow, and the last card takes the long way round into the gap; then all of them turn over.
// A card has a pattern on it and nothing else: what the skills are called is not told
import { WIDE, W, lay, PAL, TAU, E, P, clamp, lerp, hash, mix, rgba, glow, fmtInt, numGrid, spotOn } from '/engine/index.js';
import { T, counted } from '../words.js';
import { FL, act, around, bump, glance, land, sparks, squash, tell, thud, trail } from '../base.js';
import { WARM } from '../props.js';

const Y = FL + 6, HAT = { x: lay(600, 1010), y: FL - 104 }, U = 12, BRIM = HAT.y - 12 * U, LEAD = { x: HAT.x - lay(400, 432), w: lay(196, 236) }, LEN = lay(118, 160), [TOPIC, UNIT] = T.skills, PX = 88;
// the knocks. DUD: nothing comes. BLOW: the hat goes flat, and up again. NUM: the last card is in its place. After that a wave goes through the fan every second
const KNOCKS = [.5, 1, 1.25, 1.5, 1.625, 1.75, 1.875], DUD = 2, BLOW = 2.5, NUM = 3, FLY = .5, FEW = 6, waves = d => [4, 5, 6, 7].filter(w => w <= d - 1);
// which knocks bring a card when there are fewer cards than knocks
const SOLO = { 1: [1], 2: [.5, 1.5], 3: [.5, 1, 1.5], 4: [.5, 1, 1.5, 1.75], 5: [.5, 1, 1.25, 1.5, 1.75], 6: [.5, 1, 1.25, 1.5, 1.625, 1.75] };

// ---------- the cards: eleven cells by fifteen, a pattern of seven by seven ----------
const SIGNS = ['...#...|..###..|.#####.|#######|.#####.|..###..|...#...', '#.#.#.#|.#.#.#.|#.#.#.#|.#.#.#.|#.#.#.#|.#.#.#.|#.#.#.#', '#######|.#####.|..###..|...#...|..###..|.#####.|#######', '..###..|.#...#.|#..#..#|#.###.#|#..#..#|.#...#.|..###..', '....##.|...##..|..####.|...##..|..##...|.##....|.#.....', '.##.##.|#######|#######|#######|.#####.|..###..|...#...',
  '#..#..#|.#.#.#.|..###..|#######|..###..|.#.#.#.|#..#..#', '...#...|..#.#..|.#...#.|#..#..#|.#...#.|..#.#..|...#...', '#######|######.|#####..|####...|###....|##.....|#......', '##..##.|#..##..|..##..#|.##..##|##..##.|#..##..|..##..#', '...#...|...#...|..###..|..###..|.#####.|.#####.|#######', '#.#.#.#|#######|#######|.......|#######|#######|#.#.#.#', '##...##|###.###|.#####.|..###..|.#####.|###.###|##...##', '#######|.......|.#####.|.......|..###..|.......|...#...', '##.##.#|##.##.#|.......|##.##.#|##.##.#|.......|##.##.#'].map(s => s.split('|'));
const HUES = [PAL.gold, PAL.pink, PAL.mint, PAL.sky, PAL.orange, PAL.violet, PAL.lime, PAL.red], CW = 11, CH = 15, S = 16, stock = new Map();
/** card k, or with k = -1 the back of any of them. Drawn once, then only turned and moved */
const picture = k => {
  let c = stock.get(k); if (c) return c; c = document.createElement('canvas'); c.width = (CW + 2) * S; c.height = (CH + 2) * S; const g = c.getContext('2d'), cell = (x, y, w, h, f) => { g.fillStyle = f; g.fillRect((x + 1) * S, (y + 1) * S, w * S, h * S); }, plate = (x, y, w, h, f) => { cell(x + 1, y, w - 2, h, f); cell(x, y + 1, w, h - 2, f); };
  plate(-.6, -.6, CW + 1.2, CH + 1.2, rgba(PAL.night, .55));
  if (k < 0) { plate(0, 0, CW, CH, '#9fb0ff'); cell(1, 1, CW - 2, CH - 2, '#2c3cae'); for (let j = 0; j < 11; j++) for (let i = 0; i < 7; i++) if ((i + j) % 2 === 0) cell(2 + i, 2 + j, 1, 1, '#5468ea'); cell(4, 6, 3, 3, '#9fb0ff'); cell(5, 7, 1, 1, '#2c3cae'); }
  else { const hue = HUES[(k * 3) % 8], ink = (k / 120 | 0) % 2 ? PAL.night : (k >> 1) % 2 ? '#1a1f56' : '#fffdf2'; plate(0, 0, CW, CH, mix(hue, '#ffffff', .72)); cell(1, 1, CW - 2, CH - 2, hue); SIGNS[k % SIGNS.length].forEach((r, j) => [...r].forEach((q, i) => { if (q === '#') cell(2 + i, 4 + j, 1, 1, ink); })); for (const [x, y] of [[2, 2], [8, 12]]) cell(x, y, 1, 1, ink); }
  stock.set(k, c); return c;
};
/** phi: how far it is turned, 0 the back, half a turn the face. hot: how bright, 0..1 */
const card = (g, k, x, y, w, rot, phi, hot = 0) => {
  const c = Math.cos(phi), sx = Math.max(.06, Math.abs(c)), im = picture(c < 0 ? k : -1), z = w / (CW * S); g.save(); g.translate(x, y); g.rotate(rot); g.scale(z * sx, z); g.drawImage(im, -im.width / 2, -im.height / 2);
  if (hot > .02) { g.globalCompositeOperation = 'lighter'; g.globalAlpha *= Math.min(1, hot); g.drawImage(im, -im.width / 2, -im.height / 2); } g.restore();
};

/** where n cards stand: rows of a fan over the hat, one inside the other, and the cards as large as that allows. In the order in which they come: from both ends towards the middle, and last of all the one in the middle at the top */
function fan(n) {
  const top = lay(752, 326), mid = BRIM, wide = lay(446, 790), pivot = mid + lay(300, 340), few = n <= 13, pack = few ? 1.05 : .74;
  for (let w = lay(176, 150); ; w -= 2) {
    const h = w * CH / CW, step = h * .56, rows = []; let all = 0;
    for (let r = 0; r < 9; r++) {
      const rx = wide - w * .55 - r * step * 1.1, ry = mid - top - h / 2 - r * step; if (r && (few || rx < 170 + w * .7 || ry < lay(150, 84))) break;
      const way = [0]; for (let i = 1; i <= 200; i++) { const a = Math.PI * (.97 - .94 * i / 200), b = Math.PI * (.97 - .94 * (i - 1) / 200); way.push(way[i - 1] + Math.hypot(rx * (Math.cos(a) - Math.cos(b)), ry * (Math.sin(a) - Math.sin(b)))); }
      const len = way[200]; all += len; rows.push({ rx, ry, len, on: q => { let i = 0; while (i < 199 && way[i + 1] < q) i++; const a = Math.PI * (.97 - .94 * (i + (q - way[i]) / (way[i + 1] - way[i])) / 200); return [HAT.x + rx * Math.cos(a), mid - ry * Math.sin(a), Math.abs(a / Math.PI - .5)]; } });
      if (all >= n * w * pack) break;
    }
    if (all < n * w * pack && w > 20) continue;
    // as many in a row as its length asks for. The outer one has an odd number of them, so that one is in the middle
    let left = n, long = all; rows.forEach((o, r) => { let m = Math.round(left * o.len / long); if (!r && rows.length > 1 && m % 2 === 0) m--; if (r === rows.length - 1) m = left; o.m = m; left -= m; long -= o.len; });
    const out = rows.flatMap((o, r) => Array.from({ length: o.m }, (_, j) => { const gap = Math.min(o.len / o.m, w * 1.12), [x, y, off] = o.on(o.len / 2 + (j - (o.m - 1) / 2) * gap); return { x, y, w, h, z: r * 1000 + j, off, last: !r && j === o.m >> 1, rot: Math.atan2(x - HAT.x, pivot - y) }; }));
    return out.sort((a, b) => a.last - b.last || Math.round((b.off - a.off) * 1e4) || a.x - b.x);
  }
}

/** the hat stands on its crown. flat: 1 it is as it was, less and it has been hit */
const hat = (g, { flat = 1, rot = 0, lift = 0 }) => {
  const box = (x, y, w, h, c) => { g.fillStyle = c; g.fillRect(x * U, y * U, w * U + .4, h * U + .4); }; g.save(); g.translate(HAT.x, HAT.y - lift); g.rotate(rot); g.scale(1 + (1 - flat) * .28, flat);
  box(-8, -2, 16, 2, '#5b43cf'); box(-7, -11, 14, 9, '#6d52e6'); box(-8, -2, 3, 2, '#8c74fb'); box(-7, -11, 2, 9, '#8c74fb'); box(5, -11, 2, 9, '#4d36ad'); box(6, -2, 2, 2, '#4d36ad'); box(-7, -10, 14, 3, PAL.pink); box(-7, -10, 2, 3, '#ff9cca'); box(5, -10, 2, 3, '#b8306f'); box(-12, -12, 24, 2, '#8c74fb'); box(-12, -12, 24, .7, '#d2c8ff'); box(-13, -11.3, 2, 2.3, '#8c74fb'); box(11, -11.3, 2, 2.3, '#5b43cf'); g.restore();
};
/** what it stands on: a small table with one leg and a cloth over the edge */
const table = g => { const y = HAT.y, x = HAT.x, box = (dx, dy, w, h, c) => { g.fillStyle = c; g.fillRect(x + dx, y + dy, w, h); }; box(-11, 14, 22, FL - y - 14, '#3d4ab0'); box(-11, 14, 7, FL - y - 14, '#6f80ec'); box(-62, FL - y - 14, 124, 14, '#26358f'); box(-62, FL - y - 14, 124, 5, '#6f80ec'); for (let i = 0; i < 9; i++) box(-126 + i * 28, 10, 28, i % 2 ? 16 : 28, i % 2 ? '#c98a1c' : PAL.gold); box(-132, 0, 264, 14, '#fff0b8'); };
/** (x, y): the end in the hand; a: which way it points */
const stick = (g, { x, y, a }) => { g.save(); g.translate(x, y); g.rotate(a); g.fillStyle = '#8fa0ff'; g.fillRect(-18, -7, LEN + 12, 15); g.fillStyle = '#eef1ff'; g.fillRect(-18, -7, LEN + 12, 9); g.fillStyle = PAL.gold; g.fillRect(-18, -9, 20, 18); g.fillRect(LEN - 24, -9, 26, 18); g.restore(); };

export function skills(ctx) {
  const { D, agent, agents, lead, have } = ctx, n = D.skills?.made; if (!have('skills') || !(n >= 2)) return null;
  const str = fmtInt(n), rest = n - 1, few = n <= FEW, slots = fan(n);
  // when each of them comes out: one to a knock, or, when there are many, more and more to every knock, until they run by themselves
  const taps = rest === 1 ? [.5, 1] : SOLO[rest] || KNOCKS, upTo = k => Math.max(k + 1, Math.round(rest * ((k + 1) / 7) ** (rest > 20 ? 2.1 : 1.5)));
  [...slots].sort((a, b) => a.z - b.z).forEach((s, k) => { s.k = k; }); slots.forEach((s, i) => { s.i = i; if (i === rest) { s.at = BLOW + .03; return; } if (SOLO[rest]) { s.at = SOLO[rest][i] + .02; return; } const k = KNOCKS.findIndex((_, q) => i < upTo(q)), a = k ? upTo(k - 1) : 0, room = Math.min(.25, (KNOCKS[k + 1] ?? DUD) - KNOCKS[k]); s.at = KNOCKS[k] + .02 + (i - a) / (upTo(k) - a) * room * .9; });
  const hero = slots.at(-1), cards = slots.slice(0, -1).sort((a, b) => a.z - b.z), lo = Math.min(...slots.map(s => s.x)), hi = Math.max(...slots.map(s => s.x)), far = Math.max(1, ...slots.map(s => Math.hypot(s.x - hero.x, s.y - hero.y)));
  const count = t => Math.max(1, slots.filter(s => t >= s.at).length - (t >= hero.at && t < NUM)), HIT = [...taps, DUD, BLOW];
  /** a wave runs along the fan, there and back; q: how far to the right something is, 0..1. => how far it is through its turn */
  const wave = (t, d, q) => waves(d).reduce((v, w, i) => { const u = (t - w - .42 * (i % 2 ? 1 - q : q)) / .46; return u > 0 && u < 1 ? u : v; }, 0), along = x => clamp((x - lo) / Math.max(1, hi - lo));

  // ---------- the wand, and the hand that has it ----------
  /** 1 on the brim, 0 up in the air */
  const down = t => HIT.reduce((v, h) => { const a = t - h, q = h === BLOW ? .1 : .075; return a > -q ? Math.max(v, a < 0 ? E.in2(1 + a / q) : 1 - E.io3(clamp(a / (h >= 1.5 && h < DUD ? .12 : .2)))) : v; }, 0);
  const STUCK = { x: HAT.x - lay(74, 100), y: BRIM - lay(74, 104), a: .98 }, THROW = .5, DROP = .125;
  const held = (t, d) => {
    const v = down(t), back = P(t, DUD + .14, BLOW - .1, E.io3) * (t < BLOW), knock = { x: HAT.x - 142 - LEN + lerp(-14 - 46 * back, 0, v), y: BRIM - 22 + lerp(-40 - 60 * back, 0, v), a: lerp(-.95 - .9 * back, .12, v) };
    const beat = Math.sin(t * TAU), sweep = waves(d).reduce((s, w, i) => lerp(s, i % 2 ? -1 : 1, P(t, w, w + .5, E.io3)), -1), cheer = { x: LEAD.x + LEAD.w * lerp(.5, .72, (sweep + 1) / 2), y: Y - LEAD.w * 1.22 - 12 * beat, a: -Math.PI / 2 + .75 * sweep + .1 * beat }, u = P(t, BLOW + .1, NUM - .06, E.io3);
    return { x: lerp(knock.x, cheer.x, u), y: lerp(knock.y, cheer.y, u) - 40 * bump(u), a: lerp(knock.a, cheer.a, u) };
  };
  const wand = (t, d) => {
    if (t < .1 || t >= d - DROP) return STUCK; if (t < .36) { const u = P(t, .1, .36, E.io3), b = held(.36, d); return { x: lerp(STUCK.x, b.x, u), y: lerp(STUCK.y, b.y, u) - 70 * bump(u), a: lerp(STUCK.a, b.a, u) }; }
    if (t < d - THROW) return held(t, d); const u = P(t, d - THROW, d - DROP), a = held(d - THROW, d); return { x: lerp(a.x, STUCK.x, u), y: lerp(a.y, STUCK.y, u) - 210 * bump(u), a: lerp(a.a, STUCK.a + TAU, u) };
  };
  const pose = (t, d) => {
    const p = { x: LEAD.x, y: Y, w: LEAD.w, color: lead.color, state: 'happy', look: [.8, -.4], glow: .5, rot: 0 }; if (t <= 0) return p;
    const v = down(t), back = P(t, DUD + .14, BLOW - .1, E.io3) * (t < BLOW); p.rot = lerp(-.04, .07, v) * P(t, .2, .4) - .2 * back; let q = .13 * thud(t, 0) + HIT.reduce((s, h) => s + (h === BLOW ? .2 : .06) * thud(t, h), 0);
    if (t < DUD) p.look = [.75, lerp(-.9, -.2, v)]; else if (t < BLOW) { p.state = 'idle'; p.look = [.95, -.1 - .3 * back]; p.y -= 26 * bump(P(t, BLOW - .2, BLOW)); } else if (t < NUM) { p.state = 'wow'; p.look = [.55, -1]; p.rot = .1 * Math.exp(-(t - BLOW) * 8); }
    else { p.look = [.5, -1]; p.rot = .05 * Math.sin(t * TAU / 2); for (const w of [NUM, ...waves(d)]) { p.y -= (w === NUM ? 70 : 34) * bump(clamp((t - w) / .4)); q += .12 * thud(t, w + .4); } }
    if (t > d - THROW) { const u = P(t, d - THROW, d - .05); p.rot = lerp(p.rot, 0, u); p.look = [.8, lerp(-1, -.3, u)]; } return squash(p, q);
  };
  const grip = (t, d, p) => { const free = spotOn(p, .6, .62), w = wand(t, d), hand = [w.x, w.y]; if (t < .1) return [0, 1].map(i => lerp(free[i], hand[i], P(t, 0, .1))); if (t < d - THROW) return hand; const h = held(d - THROW, d); return [0, 1].map(i => lerp([h.x + 30, h.y + 20][i], free[i], P(t, d - THROW, d - .08, E.io3))); };

  // ---------- the others, who have come to see it ----------
  const sum = agents.reduce((a, q) => a + (q.share || 0), 0) || 1, who = k => { let v = ((k * .618034 + .37) % 1) * sum; for (const a of agents) if ((v -= a.share || 0) <= 0) return a.color; return lead.color; };
  const crowd = lay([[820, 116], [962, 132]], [[92, 118], [246, 136], [1356, 124], [1516, 144], [1682, 122], [1832, 136]]).map(([x, w], k) => ({ x, w, k, c: who(k) }));

  const line = around(T.skills, str, PX), room = numGrid(str, 30).cols * 6, FROM = few ? NUM : KNOCKS[0];
  return {
    id: 'skills', peak: 3.45, enters: ['along'], leaves: ['along', 'up', 'back'], y: 0, in: { crew: { lead: pose(0, 9) }, item: null }, out: d => ({ crew: { lead: { ...pose(d, d), rot: 0, sx: 1, sy: 1 } }, item: null }),
    claims: [{ say: str, is: 'skills.made' }, ...(few ? [] : [{ say: fmtInt(rest), is: 'skills.made - 1' }])],
    own: (t, d) => ({ lead: pose(t, d), item: null }),
    draw(g, t, d, own) {
      const open = P(t, NUM, NUM + .3, E.outBack), spread = lerp(.95, 1, open), lit = P(t, NUM, NUM + .3), jolt = t < BLOW ? 0 : 10 * Math.exp(-(t - BLOW) * 10) * Math.sin((t - BLOW) * 66);
      g.save(); g.translate(0, jolt); glow(g, HAT.x, BRIM - 60, lay(560, 760), PAL.violet, .08 + .06 * P(t, .4, 2)); if (lit) glow(g, HAT.x, BRIM - 150, lay(620, 900), PAL.gold, .06 * lit + .22 * Math.exp(-(t - NUM) * 4));
      for (const c of crowd) { const q = wave(t, d, clamp(c.x / W)), up = t > NUM && t < NUM + .9 ? bump((t - NUM) / .9) : bump(q), hop = 46 * bump(q) + (t > NUM ? 54 * bump(clamp((t - NUM - .02 * c.k) / .42)) : HIT.reduce((v, h) => Math.max(v, 14 * bump(clamp((t - h) / .2))), 0)); act(g, agent, { x: c.x, y: Y - hop, w: c.w, color: c.c, state: t > BLOW && t < NUM ? 'wow' : t > DUD && t < BLOW ? 'idle' : 'happy', look: [clamp((HAT.x - c.x) / 500, -1, 1), t > DUD && t < BLOW ? -.1 : -.8], glow: .22, arms: up > .1 ? [[1, .5, lerp(.5, 1.04, up), true], [-1, -.5, lerp(.5, 1.04, up), true]] : [] }, t, c.k + 21); }
      table(g);
      // the room that is left for the last one: a frame of dots, on and off
      const at = s => [HAT.x + (s.x - HAT.x) * spread, BRIM + (s.y - BRIM) * spread], gap = P(t, DUD - .1, DUD + .1) * (t < NUM);
      if (gap > 0) { const [x, y] = at(hero), { w, h } = hero, s = Math.max(5, w / 14); g.save(); g.translate(x, y); g.rotate(hero.rot); g.globalAlpha *= gap * (Math.floor(t * 8) % 2 ? .45 : 1); g.fillStyle = PAL.gold; for (let i = 0; i < 6; i++) for (const k of [-1, 1]) g.fillRect(-w / 2 + w * i / 5 - s / 2, k * h / 2 - s / 2, s, s); for (let i = 1; i < 7; i++) for (const k of [-1, 1]) g.fillRect(k * w / 2 - s / 2, -h / 2 + h * i / 7 - s / 2, s, s); g.restore(); }
      /** a card in its place */
      const stand = s => {
        const [x, y] = at(s), q = along(s.x), u = wave(t, d, q), late = .34 * Math.hypot(s.x - hero.x, s.y - hero.y) / far, f = P(t, NUM + late, NUM + late + .26, E.io3), out = 18 * bump(u) + 16 * bump(f) + 3 * Math.sin(t * TAU / 2 + q * 7), came = s === hero ? NUM : s.at + FLY, dx = Math.sin(s.rot), dy = -Math.cos(s.rot);
        card(g, s.k, x + dx * out, y + dy * out, s.w * (1 + .12 * thud(t, came, 14, 24) + .14 * bump(f) + .1 * bump(u)), s.rot, Math.PI * f + TAU * u, .75 * bump(f) + .3 * bump(u));
      };
      const flying = []; for (const s of cards) { if (t < s.at) continue; if (t >= s.at + FLY) stand(s); else flying.push(s); }
      for (const s of flying) {
        const u = (t - s.at) / FLY, [x1, y1] = at(s), x0 = HAT.x + 90 * (hash(s.i, 61) - .5), y0 = BRIM + 40, v = E.io3(u) * .45 + u * .55, path = q => [lerp(x0, x1, q ** 1.7), lerp(y0, y1, E.outBack(q, .9))], [x, y] = path(v); if (rest <= 12) trail(g, path, v, .3, PAL.sky, 6, 9);
        card(g, s.k, x, y, s.w * lerp(.4, 1, P(u, 0, .45)), lerp(s.rot + (x1 > HAT.x ? -1 : 1) * TAU * (rest > 20 ? .5 : 1), s.rot, E.out2(u)), TAU * u, .25 * (1 - u));
      }
      // the last one: large, once round over the stage, and in. However many there are, it stays under the words: LOW is where they end
      const long = s => { const u = (t - s.at) / (NUM - s.at), [x1, y1] = at(s), size = Math.max(1.35, lay(150, 156) / s.w), sw = lay(210, 330), path = q => [lerp(HAT.x, x1, q) + sw * Math.sin(TAU * q) * P(q, .02, .3, E.out2) * (1 - .35 * q), lerp(BRIM + 40, y1, E.outBack(q, 1.1))], v = u * .8 + .2 * E.io3(u), z = s.w * (u < .5 ? lerp(.5, size, P(u, 0, .3)) : lerp(size, 1, P(u, .7, 1, E.io3))), LOW = lay(700, 284), [x, y0] = path(v), y = Math.max(y0, LOW + Math.hypot(z, z * CH / CW) / 2); trail(g, path, v, .55, PAL.gold, 14, 15); glow(g, x, y, 170, PAL.gold, .5); card(g, s.k, x, y, z, lerp(TAU * 1.5, s.rot, E.out2(u)), TAU * 2 * u, .35); };
      const up = t >= hero.at && t < NUM, early = up && t < hero.at + .1; if (early) long(hero); if (t >= NUM) stand(hero);
      // the hat jumps with every knock; one it does not like; and one that folds it up
      const stuck = t < .1 || t >= d - DROP || t < .2, w = wand(t, d), knock = [...HIT, d - DROP].reduce((v, h) => v + (h === BLOW ? 0 : h === DUD ? .1 : .13) * thud(t, h, 15, 30), 0), burst = t < BLOW ? 0 : t < BLOW + .05 ? .68 * P(t, BLOW, BLOW + .03) : -.42 * Math.exp(-(t - BLOW - .05) * 7) * Math.cos((t - BLOW - .05) * 20), sulk = t > DUD && t < BLOW ? .035 * Math.sin((t - DUD) * 60) * P(t, DUD + .1, BLOW) : 0;
      const spray = Math.max(0, ...taps.map(h => (t >= h ? Math.exp(-(t - h) * 7) : 0)), t >= BLOW ? 1.4 * Math.exp(-(t - BLOW) * 5) : 0); if (spray > .02) glow(g, HAT.x, BRIM, 190, WARM, .5 * Math.min(1, spray));
      if (stuck && !(own && t >= .1 && t < d - DROP)) stick(g, w); hat(g, { flat: clamp(1 - knock - burst, .3, 1.5), rot: sulk, lift: 26 * bump(clamp((t - BLOW - .05) / .3)) * (t > BLOW) });
      if (own) { const p = pose(t, d); p.arms = [[1, ...grip(t, d, p), false, .08]]; if (t > NUM) p.arms.push([-1, -.6, lerp(.62, .98, P(t, NUM, NUM + .15) * (1 - P(t, d - THROW, d - .1))), true]); if (t >= .1 && t < d - DROP) stick(g, w); act(g, agent, p, t, 1); }
      if (up && !early) long(hero);
      for (const h of taps) sparks(g, HAT.x - 142, BRIM, t - h, .3, 8, 90, 70, PAL.gold, 11); sparks(g, HAT.x - 142, BRIM, t - DUD, .3, 5, 60, 40, '#8d97d8', 10); sparks(g, HAT.x, BRIM, t - BLOW, .5, 22, 300, 170, PAL.gold, 16, 0, Math.PI); { const [x, y] = at(hero); sparks(g, x, y, t - NUM, .6, 26, lay(330, 460), 190, PAL.gold, 17); } sparks(g, STUCK.x + 60, BRIM, t - d + DROP, .3, 8, 90, 70, PAL.gold, 11, 0, Math.PI);
      g.restore();
      const now = fmtInt(count(t));
      if (!WIDE) tell(g, t, NUM, str, T.skills, { from: FROM, now, count: () => counted(count(t), UNIT), off: d + .15 });
      else if (t >= FROM) { if (TOPIC) glance(g, TOPIC, line.x0, 264, PX); glance(g, t < NUM ? counted(count(t), UNIT) : UNIT, line.xn + room + 26, 264, PX); land(g, Math.max(t, NUM), NUM, t < NUM ? now : str, '', line.xn + room, 84, 180, { align: 'right', row: line.row, kick: t < NUM ? 0 : .26 }); }
      return { bloom: .5, flash: t >= NUM ? .24 * Math.exp(-(t - NUM) * 9) : 0, flashColor: PAL.gold };
    },
    sfx(s, t0, d) {
      const UP = [57, 60, 64, 67, 69, 72, 76, 79, 81, 84]; s.flip(t0 + .125, .5); s.whoosh(t0 + .1, .26, .25);
      taps.forEach((h, i) => { s.stamp(t0 + h, .42 + .03 * i); s.tick(t0 + h, .3); if (rest === 1 && !i) return; s.pluck(t0 + h, UP[i], .75, .2, i % 2 ? .3 : -.3); s.flip(t0 + h + .0625, .4); if (rest > 12 && i > 2) s.pluck(t0 + h + .0625, UP[i] + 12, .35, .14, i % 2 ? -.4 : .4); s.pluck(t0 + h + FLY, UP[i] + 12, .3, .16, i % 2 ? .5 : -.5); });
      s.stamp(t0 + DUD, .5); s.pluck(t0 + DUD, 45, .5, .1); s.stamp(t0 + BLOW, 1.15); s.impact(t0 + BLOW, .6); s.whoosh(t0 + BLOW + .02, .46, .6, true);
      s.impact(t0 + NUM, .7); s.bell(t0 + NUM, 81, .7, 1.6, .2); s.bell(t0 + NUM + .015, 88, .45, 1.4, -.2); s.sparkle(t0 + NUM + .05, .5, 84); for (let k = 0; k < 6; k++) { s.flip(t0 + NUM + k * .0625, .34); s.pluck(t0 + NUM + k * .0625, UP[4 + k], .4, .2, k % 2 ? .5 : -.5); }
      waves(d).forEach((w, i) => { for (let k = 0; k < 8; k++) { const q = i % 2 ? 7 - k : k; s.pluck(t0 + w + k * .0625, UP[2 + q], .34, .16, (q / 7 - .5) * 1.4); } s.flip(t0 + w, .35); s.flip(t0 + w + .25, .3); });
      s.whoosh(t0 + d - THROW, .36, .3, true); s.stamp(t0 + d - DROP, .35); s.pluck(t0 + d - DROP, 69, .5, .16);
    },
  };
}
