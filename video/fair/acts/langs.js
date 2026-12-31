// A machine with a claw: programming languages. There is one plush in it for each of them, with its name sewn on. The lead has the stick. The first one takes its time, and nearly gets away; then it goes quicker and quicker.
// Whatever comes out below is caught by somebody who has been waiting for it, and carried on the head; who has one already gets the next one on top of it. Then the claw comes down hard and brings up all that are left, the machine swallows them, swells,
// and throws them out. After that everybody sways with what they have got, or throws it up and catches it where it is only one, and so does the claw. The machine is empty then: there were as many in it as the number says
import { WIDE, lay, PAL, TAU, E, P, clamp, lerp, hash, mix, rgba, glow, arm, spotOn, fmtInt, numGrid, measure, F } from '/engine/index.js';
import { T, counted } from '../words.js';
import { FL, S16, act, around, bump, glance, land, sparks, squash, tallUp, tell, thud, trail } from '../base.js';
import { stab, strain } from '../sounds.js';
import { tongues } from '../pick.js';

const Y = FL + 6, PX = 88, [TOPIC, UNIT] = T.langs, NUM = 4, SLAM = 3, POUR = 3.5;
// the machine: M all of it, G what is behind the glass, HOLE where the claw lets go, OUT where it comes out again
const M = { x0: lay(206, 372), x1: lay(588, 812), top: lay(756, 338) }, G = { x0: M.x0 + 20, x1: M.x1 - 20, y0: M.top + 92, y1: lay(1186, 716) }, HOLE = { x: G.x1 - 56, w: 96 }, OUT = { x: M.x1 - 76, y: FL - 66 }, MX = (M.x0 + M.x1) / 2;
const RAIL = G.y0 + 12, REST = RAIL + lay(88, 82), PIT = { x0: G.x0 + 6, x1: HOLE.x - HOLE.w / 2 - 10 }, BED = G.y1 - 14, STICK = { x: M.x0 - 26, y: lay(1196, 730) }, LEAD = { x: lay(110, 206), w: lay(160, 214) };
const CROWD = lay([598, 1064], [832, 1884]), HUES = [PAL.gold, PAL.pink, PAL.mint, PAL.violet, PAL.orange, PAL.sky, PAL.lime, PAL.red];
// when it goes down for the single ones (g), lets go of them (r), and when they are caught (c). slip: it nearly loses them. The last time it goes down is always the same, on SLAM
const TAKES = { 1: [[.5, 2, 2.5, [.95, 1.45]]], 2: [[.5, 1.25, 1.75, [.8]], [2, 2.5, 3, []]], 3: [[.5, 1.25, 1.75, [.8]], [1.75, 2, 2.375, []], [2.25, 2.5, 2.875, []]], 4: [[.5, 1.25, 1.75, [.8]], [1.75, 2, 2.375, []], [2.25, 2.5, 2.875, []], [2.625, 2.75, 3.125, []]] };

// ---------- a plush: a block of felt with two buttons for eyes, a loop to hang it up by, and its name ----------
let ruler = null; const wideOf = (s, px) => measure(ruler ||= document.createElement('canvas').getContext('2d'), s, F.pixel(px)), sewn = new Map(), Q = 2;
/** the colour of plush k. After eight of them the same eight come again, paler, and then darker */
const felt = k => { const c = HUES[k % 8], v = Math.floor(k / 8) % 3; return v === 1 ? mix(c, '#ffffff', .52) : v === 2 ? mix(c, PAL.night, .42) : c; }, ink = k => (Math.floor(k / 8) % 3 === 2 ? '#fffdf2' : PAL.night);
/** a name of several words on two rows, as even as they get */
const halves = s => { const w = s.split(' '); return w.length < 2 ? null : w.slice(1).map((_, i) => [w.slice(0, i + 1).join(' '), w.slice(i + 1).join(' ')]).sort((a, b) => Math.max(...a.map(q => q.length)) - Math.max(...b.map(q => q.length)))[0]; };
const cut = (rows, px) => { const u = px / 12; return { rows, px, u, w: Math.max(20, Math.ceil(Math.max(...rows.map(r => wideOf(r, px))) / u) + 8) * u, h: (19 + 12 * (rows.length - 1)) * u, k: 1 }; };
const tailor = (name, cap, room) => {
  const two = halves(name); for (const px of [60, 48, 36, 24]) { if (px > cap) continue; const a = cut([name], px); if (a.w <= room) return a; if (px <= 36 && two) { const b = cut(two, px); if (b.w <= room) return b; } }
  const z = cut(two || [name], 24); z.k = room / z.w; z.w *= z.k; z.h *= z.k; return z;
};
const picture = (q, i) => {
  const key = [q.rows, q.px, i].join('|'); if (sewn.has(key)) return sewn.get(key); const { u } = q, w = q.w / q.k / u, h = q.h / q.k / u, c = document.createElement('canvas'); c.width = Math.ceil((w + 2) * u * Q); c.height = Math.ceil((h + 5) * u * Q); const g = c.getContext('2d'); g.scale(u * Q, u * Q); g.translate(1, 4);
  const hue = felt(i), dark = mix(hue, PAL.night, .4), box = (x, y, a, b, f) => { g.fillStyle = f; g.fillRect(x, y, a, b); }, plate = (x, y, a, b, f) => { box(x + 1, y, a - 2, b, f); box(x, y + 1, a, b - 2, f); };
  box(w / 2 - 2.5, -2.4, 5, 3, dark); box(w / 2 - 1.2, -1.2, 2.4, 1.6, PAL.night); for (const x of [0, w - 2]) box(x, 7.5, 2, 4, dark);
  plate(1, 0, w - 2, h, dark); plate(1, 0, w - 2, h - 1.4, hue); box(3, .8, w - 6, .9, mix(hue, '#ffffff', .5)); for (let y = 3; y < h - 4; y += 2.6) for (const x of [2, w - 2.7]) box(x, y, .7, 1.4, mix(hue, '#ffffff', .6));
  for (const s of [-1, 1]) { box(w / 2 + s * 3.4 - 1.1, 2, 2.2, 2.3, ink(i)); box(w / 2 + s * 3.4 - 1.1, 2, .8, .8, hue); } box(w / 2 - .9, 3.6, 1.8, .7, ink(i));
  g.fillStyle = ink(i); g.textAlign = 'center'; g.font = F.pixel(12); q.rows.forEach((r, j) => { g.fillText(r, w / 2, 15.4 + 12 * j); }); sewn.set(key, c); return c;
};
/** (x, y): the middle of it */
const plush = (g, q, i, x, y, { s = 1, rot = 0, sx = 1, sy = 1, hot = 0 } = {}) => {
  const im = picture(q, i), z = s * q.k / Q; g.save(); g.translate(x, y); g.rotate(rot); g.scale(z * sx, z * sy); const at = [-im.width / 2, -(4 * q.u + q.h / q.k / 2) * Q]; g.drawImage(im, ...at);
  if (hot > .02) { g.globalCompositeOperation = 'lighter'; g.globalAlpha *= Math.min(1, hot); g.drawImage(im, ...at); } g.restore();
};

export function langs(ctx) {
  const { D, agent, agents, lead } = ctx, list = tongues(D), n = list.length; if (!(n >= 2)) return null;
  // ---------- who stands where, and how large the plushes are ----------
  const C = Math.min(n, lay(n > 14 ? 3 : 2, 5)), step = Math.min((CROWD[1] - CROWD[0]) / C, lay(233, 350)), mid = (CROWD[0] + CROWD[1]) / 2, WC = Math.min(lay(172, 204), step * .86), TL = (agent.tall ?? .74) * WC, HEAD = Y - TL, ROOF = lay(806, 372);
  const cutAll = cap => list.map(q => tailor(q.name, cap, step - lay(18, 8))); let dolls; for (const cap of n > C ? [48, 36, 24] : [60, 48, 36, 24]) { dolls = cutAll(cap); const small = Math.min(...dolls.map(q => q.px)); if (cap > small + 12) dolls = cutAll(small + 12); const high = Array(C).fill(0); dolls.forEach((q, i) => { high[i % C] += q.h; }); if (Math.max(...high) <= HEAD - ROOF) break; }
  const cols = Array.from({ length: C }, (_, k) => ({ k, x: mid + (k - (C - 1) / 2) * step, ids: list.map((_, i) => i).filter(i => i % C === k) })); cols.forEach(c => { let up = 0; c.ids.forEach((i, r) => { const q = dolls[i]; q.col = c; q.r = r; q.up = TL + up + q.h / 2; up += q.h; }); });      // up: how far its middle is over the ground
  // ---------- the takes: one, one, one, one, or more at a time when there are many; and what is left ----------
  const solo = Math.min(4, n - 1), many = solo < 4 ? Array(solo).fill(1) : [1, 1, Math.max(1, Math.round((n - 3) * .12)), Math.max(1, Math.round((n - 3) * .2))]; let from = 0, seen = 0;
  const takes = [...TAKES[solo].map(([g, r, c, slip], k) => ({ g, r, c, slip, m: many[k] })), { g: SLAM, r: POUR, c: NUM, slip: [], m: n - many.reduce((a, b) => a + b, 0), big: true }].map(q => { const o = { ...q, from, ids: list.map((_, i) => i).slice(seen, seen + q.m) }; from = q.r; seen += q.m; return o; });
  // ---------- how they lie in the glass: the first ones on top ----------
  const lie = s => { const at = {}, left = list.map((_, i) => i).reverse(), wide = PIT.x1 - PIT.x0; let y = BED, r = 0; while (left.length) { const row = []; let w = 0; while (left.length && (!row.length || w + dolls[left[0]].w * s <= wide * (r ? 1.02 : 1.08))) { row.push(left[0]); w += dolls[left.shift()].w * s; } const high = Math.max(...row.map(i => dolls[i].h * s)), slack = Math.max(0, wide - w); let x = (PIT.x0 + PIT.x1) / 2 - w / 2 + (hash(r, 31) - .5) * slack * .7; for (const i of row) { const q = dolls[i], a = (hash(i, 32) - .5) * (row.length > 1 ? .2 : .14); at[i] = { x: clamp(x + q.w * s / 2, PIT.x0 + q.w * s / 2, PIT.x1 - q.w * s / 2), y: y - high / 2 + (hash(i, 33) - .5) * 5, rot: a }; x += q.w * s; } y -= high * .78; r++; } return { at, top: y }; };
  let S = 1, heap; for (; S > .3; S -= .03) { if (Math.max(...dolls.map(q => q.w)) * S > (PIT.x1 - PIT.x0) * .84) continue; heap = lie(S); if (heap.top >= G.y1 - lay(190, 146)) break; }
  dolls.forEach(q => { q.s = Math.max(S, Math.min(1, lay(176, 210) / q.w)); });                                                // as large as it is in the claw, when it is alone in there
  /** several in one claw: a bunch, one at the top and more and more below it */
  for (const q of takes) {
    q.hang = q.ids.map(i => ({ i, x: 0, y: dolls[i].h * dolls[i].s / 2 - 5, s: dolls[i].s, rot: 0 })); let half = Math.max(...q.ids.map(i => dolls[i].w * dolls[i].s / 2));
    if (q.m > 1) { const left = [...q.ids]; let y = -5, r = 0; q.hang = []; half = 0; while (left.length) { const row = left.splice(0, 1), max = (G.x1 - G.x0) * Math.min(.92, .5 + .2 * r); let w = dolls[row[0]].w * S; while (left.length && row.length <= r && w + dolls[left[0]].w * S <= max) { row.push(left[0]); w += dolls[left.shift()].w * S; } const h = Math.max(...row.map(i => dolls[i].h * S)); let x = -w / 2; for (const i of row) { q.hang.push({ i, x: x + dolls[i].w * S / 2, y: y + h / 2, s: S, rot: (hash(i, 34) - .5) * .2 }); x += dolls[i].w * S; } half = Math.max(half, w / 2); y += h * .76; r++; } }
    const top = heap.at[q.ids[0]], d = dolls[q.ids[0]]; q.x = q.big && q.m > 1 ? Math.max((PIT.x0 + PIT.x1) / 2, G.x0 + half + 16) : top.x; q.y = top.y - d.h * S / 2 + 5; q.to = Math.min(HOLE.x, G.x1 - half - 16);
    q.ids.forEach((i, j) => { const v = q.m > 1 ? j / (q.m - 1) : 1, o = dolls[i]; Object.assign(o, { take: q, j }); if (q.big) { o.drop = q.r + (q.m > 1 ? .1 * v : 0); o.go = q.m > 1 ? 3.63 + .13 * v : 3.7; o.at = q.m > 1 ? lerp(3.8, NUM, v) : NUM; } else { o.drop = q.r + .03 * j; o.go = lerp(q.r, q.c, .42) + .03 * j; o.at = q.c + .04 * j; } });
  }
  const LEAP = clamp((Math.min(...dolls.map(q => Y - q.up - q.h / 2 - 3 * q.u)) - lay(752, 322)) / 1.5, 16, 58), FROM = dolls[0].at, count = t => dolls.filter(q => t >= (q.take.big ? NUM : q.at)).length, last = takes.at(-1), str = fmtInt(n), line = around(T.langs, str, PX);

  // ---------- the claw ----------
  const HOME = lerp(PIT.x0, HOLE.x, .62), beat = t => (t >= NUM ? Math.exp(-((t - NUM) % .5) * 7) : 0), swing = t => Math.sin(TAU * (t - NUM - .25)) * P(t, NUM, NUM + .5);
  /** x, and y of the tips; open: 0 shut, 1 wide */
  const claw = t => {
    if (t <= 0) return { x: HOME, y: REST, open: .3 }; const k = takes.findIndex(q => t < q.r);
    if (k < 0) { const v = P(t, POUR + .1, NUM - .1, E.io3), sw = swing(t); return { x: lerp(last.to, MX, v) + lay(56, 84) * sw, y: REST + 12 * beat(t), open: t < NUM ? 1 : .25 + .75 * (.5 - .5 * Math.cos(TAU * 2 * (t - NUM))) }; }
    const q = takes[k], x0 = k ? takes[k - 1].to : HOME, a = q.g - q.from; if (t < q.g) return { x: lerp(x0, q.x, P(t, q.from, q.from + (q.big ? .6 : .56) * a, E.io3)), y: lerp(REST - (q.big ? 8 * P(t, q.g - .4, q.g - .16) : 0), q.y, P(t, q.big ? q.g - .15 : q.from + .5 * a, q.g, E.in2)), open: k ? P(t, q.from, q.from + .05) : lerp(.3, 1, P(t, 0, .25)) };
    const b = q.r - q.g, pull = q.big ? 4 * Math.sin(t * 90) * (1 - P(t, q.g + .2, q.g + .3)) : 0, slip = q.slip.reduce((v, s) => v + (t > s ? Math.exp(-(t - s) * 7) : 0), 0);
    return { x: lerp(q.x, q.to, P(t, q.g + (q.big ? .5 : .3) * b, q.r - .04, E.io3)) + pull, y: lerp(q.y, REST, P(t, q.g + .06, q.g + (q.big ? .56 : .5) * b, E.io3)), open: Math.max((1 - P(t, q.g - .02, q.g + .05)), .4 * slip), q };
  };
  const speed = t => (claw(t).x - claw(t - .05).x) / .05, lean = t => clamp(speed(t) / 1500, -.3, .3);
  /** how far it has slipped, and how it hangs: at once by one corner, and then it swings itself out */
  const slipped = (q, t) => q.slip.reduce((v, s, k) => { const d = t - s; return d < 0 ? v : { y: v.y + 15 * P(d, 0, .06), rot: v.rot + (k % 2 ? -1 : 1) * .5 * Math.exp(-d * 2.6) * Math.cos(d * 12.5) * P(d, 0, .05) }; }, { y: 0, rot: 0 });
  const inClaw = (o, i, t) => { const q = o.take, c = claw(Math.min(t, q.r - 1e-4)), h = q.hang[o.j], s = slipped(q, t), a = lean(Math.min(t, q.r - 1e-4)) * (q.big ? .4 : 1) + s.rot, u = q.m > 1 ? P(t, q.g, q.g + .12, E.out2) : P(t, q.g, q.g + .06), z = heap.at[i], x = c.x + h.x * Math.cos(a) - h.y * Math.sin(a), y = c.y + s.y + h.y * Math.cos(a) + h.x * Math.sin(a); return { x: lerp(z.x, x, u), y: lerp(z.y, y, u), rot: lerp(z.rot, h.rot + a, u), s: lerp(S, h.s, P(t, q.g, q.g + .3)) }; };

  // ---------- what stands on the ground sways: the further up, the later and the wider ----------
  const hop = (t, k) => (t < NUM ? 0 : LEAP * bump(clamp((t - NUM - .02 * k) / .4)) + (t > NUM + .5 ? .22 * LEAP * bump((((t - NUM) % .5) / .4)) : 0)), give = (c, t) => c.ids.reduce((v, i) => v + .06 * thud(t, dolls[i].at, 12, 20), 0) + .1 * thud(t, NUM + .4 + .02 * c.k);
  const ROOM = clamp(lay(1080, 1920) - 14 - Math.max(...dolls.map(q => q.col.x + q.w / 2 + .05 * q.h)), 6, lay(26, 36));      // how far they may swing without leaving the picture
  const sway = (up, t) => { const v = Math.sin(TAU * (t - NUM - .25) - up * .0032) * P(t, NUM, NUM + .5), w = Math.min(ROOM, 24 * (up / 200) ** 1.15); return { x: v * w, rot: .09 * v }; };
  /** where everybody has only one, it is thrown up and caught again: every other one with one beat, the rest with the next */
  const TOSS = n <= C ? lay(150, 130) : 0, toss = (t, k) => { const b = Math.floor((t - NUM) * 2); return !TOSS || b < 1 || (b + k) % 2 ? 0 : TOSS * bump(((t - NUM) % .5) / .46); };
  /** plush i once it has been caught */
  const placed = (o, t) => { const c = o.col, g = give(c, t), s = sway(o.up, t), up = toss(t, c.k); return { x: c.x + s.x, high: up, y: Y - up - o.up * (1 - g) - hop(t, c.k) * Math.min(1.5, 1.12 + .1 * o.r), rot: s.rot, sy: 1 - .8 * thud(t, o.at, 13, 22) * .22, sx: 1 + .6 * thud(t, o.at, 13, 22) * .22 }; };
  const flight = (o, t) => { const u = (t - o.go) / (o.at - o.go), b = placed(o, o.at), A = Math.max(50, (OUT.y - b.y) / 2 + lay(56, 70)); return { x: lerp(OUT.x, b.x, u), y: Math.max(lerp(OUT.y, b.y, u) - A * 4 * u * (1 - u), ROOF - 20 + o.h / 2), rot: TAU * (1 - E.out2(u)) * -1, s: lerp(.45, 1, P(u, 0, .5)) }; };

  const OTHERS = agents.filter(a => a.color !== lead.color), who = k => (OTHERS.length ? OTHERS[k % OTHERS.length].color : lead.color);
  // ---------- the lead, and the stick ----------
  const tilt = t => (t <= 0 || t > NUM ? 0 : clamp(speed(t) / 620, -.62, .62)), slam = t => (t < SLAM - .3 || t > NUM ? 0 : t < SLAM ? -.35 * P(t, SLAM - .3, SLAM - .06) : 1 - P(t, POUR, POUR + .1)), knob = t => { const a = tilt(t) - .5 * clamp(slam(t)); return [STICK.x + 46 * Math.sin(a), STICK.y - 46 * Math.cos(a) + 16 * clamp(slam(t))]; };
  const pose = (t, d) => {
    const p = { x: LEAD.x, y: Y, w: LEAD.w, color: lead.color, state: 'happy', look: [.8, -.5], glow: .5, rot: 0 }; if (t <= 0) return p;
    const c = claw(t), end = P(t, d - .4, d - .05); let q = 0; p.look = [.85, clamp((c.y - p.y + 200) / 320, -.9, .3)]; p.rot = .16 * tilt(t);
    for (const k of takes) { q += (k.big ? .2 : .06) * thud(t, k.g); for (const s of k.slip) if (t > s && t < s + .34) { p.state = 'wow'; p.look = [.9, -.4]; } }
    if (t > SLAM - .3 && t < SLAM) { const u = P(t, SLAM - .3, SLAM); p.y -= 120 * bump(u ** .85); p.x += lay(16, 0) * bump(u); p.rot = -.14 * bump(u); p.state = 'wow'; } else if (t >= SLAM && t < POUR) { p.rot = -.17 * P(t, SLAM, SLAM + .1); p.x += 3 * Math.sin(t * 80); p.state = 'idle'; p.look = [.9, -.6]; } else if (t >= POUR && t < NUM) { p.state = 'wow'; p.look = [.95, .3]; p.rot = -.17 * (1 - P(t, POUR, POUR + .15)); }
    if (t >= NUM) { p.y -= 110 * bump(clamp((t - NUM) / .42)) + (t > NUM + .5 && t < d - .5 ? 16 * bump(((t - NUM) % .5) / .4) : 0); q += .16 * thud(t, NUM + .42); p.rot = lay(.04, .09) * swing(t) * (1 - end); p.look = [lerp(.5, .8, end), lerp(-.2, -.5, end)]; }
    return squash(p, q * (1 - end));
  };

  // ---------- the machine ----------
  const TEAL = '#12808a', LIT = '#35c9bd', DEEP = '#0b5163', LAMPS = (() => { const o = [], a = lay(9, 10), b = lay(7, 6); for (let i = 0; i <= a; i++) o.push([lerp(M.x0 + 10, M.x1 - 10, i / a), M.top + 78]); for (let i = 1; i <= b; i++) for (const x of [M.x0 + 10, M.x1 - 10]) o.push([x, lerp(M.top + 78, G.y1 - 4, i / b)]); return o; })();
  const box = (g, x, y, w, h, c) => { g.fillStyle = c; g.fillRect(x, y, w, h); };
  const grip = (g, { x, y, open }, t) => {
    const a = lean(t) * .5, hub = y - 60; box(g, G.x0, RAIL - 5, G.x1 - G.x0, 10, '#6f80ec'); box(g, G.x0, RAIL - 5, G.x1 - G.x0, 3, '#aab6f2'); box(g, x - 34, RAIL - 11, 68, 22, '#3d4ab0'); box(g, x - 34, RAIL - 11, 68, 6, '#6f80ec'); box(g, x - 4, RAIL + 11, 8, Math.max(0, hub - RAIL - 11), '#97a1d8'); for (let v = RAIL + 16; v < hub; v += 14) box(g, x - 4, v, 8, 5, '#5b66ad');
    g.save(); g.translate(x, hub); g.rotate(a); const r = open, leg = (s, far) => { g.strokeStyle = far ? '#7d87c9' : '#dfe4ff'; g.lineWidth = 10; g.lineJoin = 'miter'; g.lineCap = 'butt'; g.beginPath(); g.moveTo(s * 14, 12); g.lineTo(s * (32 + 18 * r), 32); g.lineTo(s * (17 + 34 * r), 62 - 6 * r); g.stroke(); box(g, s * (32 + 18 * r) - 7, 25, 14, 14, PAL.gold); };
    box(g, -4, 14, 9, 34, '#7d87c9'); leg(-1); leg(1); box(g, -25, -6, 50, 22, '#97a1d8'); box(g, -25, -6, 50, 9, '#eef1ff'); box(g, -8, -14, 16, 10, PAL.gold); g.restore();
  };
  const inside = (g, t) => {
    const won = t >= NUM, v = won ? .5 + .5 * beat(t) : 0; g.save(); g.beginPath(); g.rect(G.x0, G.y0, G.x1 - G.x0, G.y1 - G.y0); g.clip();
    box(g, G.x0, G.y0, G.x1 - G.x0, G.y1 - G.y0, mix('#0a2145', '#1f6f86', v)); g.fillStyle = rgba('#7fe8e0', .05 + .1 * v); for (let x = G.x0 + 14; x < G.x1; x += 44) g.fillRect(x, G.y0, 22, G.y1 - G.y0); glow(g, MX, G.y0, lay(280, 300), won ? PAL.gold : '#7fe8e0', .28 + .12 * v);
    // what they lie on, and the way down
    for (let r = 0; r < 3; r++) for (let x = G.x0 - 8 * (r % 2), i = 0; x < PIT.x1 + 4; x += 18, i++) box(g, x, G.y1 - 9 - 9 * r + 4 * hash(i, r, 41), 15, 12, ['#1d4f74', '#246487', '#1a4367'][(i + r) % 3]);
    box(g, HOLE.x - HOLE.w / 2, G.y1 - 34, HOLE.w + 30, 40, '#050b1c'); box(g, HOLE.x - HOLE.w / 2 - 8, G.y1 - 54, 8, 60, '#aab6f2'); box(g, HOLE.x - HOLE.w / 2 - 8, G.y1 - 54, 8, 5, PAL.paper);
    for (const q of takes) sparks(g, q.x, q.y + 10, t - q.g, .3, q.big ? 16 : 7, q.big ? 130 : 66, q.big ? 70 : 40, q.big ? PAL.gold : '#bfeee8', q.big ? 14 : 10);
    const c = claw(t), press = takes.reduce((a, q) => a + (q.big ? 9 : 4) * thud(t, q.g, 14, 30), 0), held = []; for (let i = n - 1; i >= 0; i--) { const o = dolls[i], q = o.take; if (t < q.g) { const z = heap.at[i]; plush(g, o, i, z.x, z.y + press, { s: S, rot: z.rot }); } else if (t < o.drop + .13) held.push(i); }
    const falls = held.filter(i => t >= dolls[i].drop), hangs = held.filter(i => t < dolls[i].drop); for (const i of hangs) { const o = dolls[i], z = inClaw(o, i, t); plush(g, o, i, z.x, z.y, z); }
    for (const i of falls) { const o = dolls[i], a = inClaw(o, i, o.drop), u = (t - o.drop) / .13, fit = Math.min(1, (HOLE.w - 8) / (o.w * a.s)); plush(g, o, i, lerp(a.x, HOLE.x, E.out2(u)), lerp(a.y, G.y1 + 40, u * u), { s: a.s, rot: a.rot * (1 - u), sx: lerp(1, fit, E.out2(u)), sy: 1 + .15 * u }); }
    grip(g, c, t);
    // the light on the pane
    g.fillStyle = rgba('#dffcf8', .075); for (let k = 0; k * 12 < G.y1 - G.y0; k++) for (const [a, w] of [[.42, 46], [.62, 16]]) g.fillRect(Math.round(G.x0 + (G.x1 - G.x0) * a - k * 7), G.y0 + k * 12, w, 12); g.restore();
  };
  const cabinet = (g, t) => {
    const won = t >= NUM; for (const x of [M.x0 + 16, M.x1 - 52]) box(g, x, FL - 14, 36, 14, '#073847');
    box(g, M.x0, G.y1, M.x1 - M.x0, FL - 12 - G.y1, TEAL); box(g, M.x0, G.y1, M.x1 - M.x0, 12, LIT); box(g, M.x0, G.y1 + 12, 8, FL - 24 - G.y1, LIT); box(g, M.x1 - 10, G.y1 + 12, 10, FL - 24 - G.y1, DEEP); box(g, M.x0, FL - 22, M.x1 - M.x0, 10, DEEP);
    for (const x of [M.x0, M.x1 - 20]) { box(g, x, M.top + 56, 20, G.y1 - M.top - 56, TEAL); box(g, x, M.top + 56, 5, G.y1 - M.top - 56, LIT); } box(g, M.x0, M.top + 60, M.x1 - M.x0, 32, TEAL); box(g, M.x0, M.top + 88, M.x1 - M.x0, 5, DEEP);
    // the front: a panel, the slot for the coin, and where it comes out
    const py = G.y1 + 34, ph = FL - 40 - py, pw = OUT.x - 74 - M.x0 - 24; box(g, M.x0 + 24, py, pw, ph, DEEP); for (let j = 0; j * 22 < ph - 14; j++) for (let i = 0; i * 22 < pw - 14; i++) if ((i + j) % 2 === 0) box(g, M.x0 + 32 + i * 22, py + 8 + j * 22, 9, 9, (i + j + Math.floor(t * 4)) % 4 ? '#12808a' : won ? PAL.gold : LIT);
    const go = dolls.reduce((v, o) => Math.max(v, t > o.go - .05 && t < o.go + .3 ? 1 - P(t, o.go + .1, o.go + .3) : 0), 0); box(g, OUT.x - 60, OUT.y - 50, 118, 92, PAL.gold); box(g, OUT.x - 60, OUT.y + 34, 118, 8, '#c98a1c'); box(g, OUT.x - 50, OUT.y - 40, 98, 74, '#050b1c'); box(g, OUT.x - 50, OUT.y - 40, 98, lerp(56, 12, go), '#c23b63'); box(g, OUT.x - 50, OUT.y - 40, 98, lerp(44, 8, go), PAL.red);
    box(g, OUT.x - 18, G.y1 + 26, 36, 8, '#050b1c');
    // the shelf with the stick
    box(g, M.x0 - 58, STICK.y + 4, 62, 16, LIT); box(g, M.x0 - 58, STICK.y + 20, 62, 12, DEEP); box(g, M.x0 - 16, STICK.y + 32, 16, 26, DEEP);
    // the awning. The popcorn, which may come right after this, has the red one
    const n0 = lay(9, 10), sw = (M.x1 - M.x0 + 36) / n0; for (let i = 0; i < n0; i++) { const x = M.x0 - 18 + i * sw, c = i % 2 ? PAL.paper : PAL.mint, s = i % 2 ? '#b9c3f0' : '#1f9f92'; box(g, x + (i ? 0 : 10), M.top + 10, sw + .5 - (i && i < n0 - 1 ? 0 : 10), 14, c); box(g, x, M.top + 24, sw + .5, 26, c); box(g, x, M.top + 50, sw + .5, 8, s); box(g, x + 5, M.top + 58, sw - 10, 6, s); } box(g, M.x0 - 2, M.top, M.x1 - M.x0 + 4, 12, PAL.gold);
    LAMPS.forEach(([x, y], k) => { const on = won ? beat(t) > .45 || (k + Math.floor(t * 10)) % 3 !== 0 : t > POUR ? (k + Math.floor(t * 16)) % 2 : (k + Math.floor(t * 4)) % 3 === 0, c = k % 2 ? PAL.gold : '#ffe9a0'; if (on) glow(g, x, y, 30, c, .5); box(g, x - 6, y - 6, 12, 12, on ? c : '#0a4252'); });
  };
  const handle = (g, t) => { const [x, y] = knob(t), x0 = STICK.x, y0 = STICK.y + 6; g.strokeStyle = '#dfe4ff'; g.lineWidth = 10; g.lineCap = 'butt'; g.beginPath(); g.moveTo(x0, y0); g.lineTo(x, y); g.stroke(); box(g, x0 - 16, y0 - 8, 32, 10, '#3d4ab0'); box(g, x - 14, y - 16, 28, 28, '#b8305a'); box(g, x - 14, y - 16, 28, 22, PAL.red); box(g, x - 9, y - 12, 8, 7, '#ffd0d8'); };

  // a number that stands for a moment on its way up is a number too: how many of them have been caught by then. Each language that counts is one, and lines / lines is the way to say so in the arithmetic of the gate
  const ix = list.map(q => D.code.languages.indexOf(q)), sumTo = k => ix.slice(0, k).map(i => `code.languages.${i}.lines / code.languages.${i}.lines`).join(' + '), rests = [...new Set(takes.map(q => q.ids.at(-1) + 1))];
  return {
    id: 'langs', peak: NUM + .25, enters: ['along', 'into'], leaves: ['along', 'up', 'back'], over: lay(0, 130), y: 0, in: { crew: { lead: pose(0, 6) }, item: null }, out: d => ({ crew: { lead: { ...pose(d, d), y: Y, rot: 0, sx: 1, sy: 1 } }, item: null }),
    claims: rests.map(k => ({ say: fmtInt(k), is: sumTo(k) })), own: (t, d) => ({ lead: pose(clamp(t, 0, d), d), item: null }),
    draw(g, t, d, own) {
      const won = t >= NUM, full = t < POUR ? 0 : t < 3.7 ? P(t, POUR + .04, 3.68) : Math.exp(-(t - 3.7) * 12) * Math.cos((t - 3.7) * 26), gulp = takes.reduce((v, q) => v + (q.big ? 0 : .035 * bump(clamp((t - q.r - .1) / .2))), 0), hit = .035 * thud(t, SLAM, 12, 26) + .03 * thud(t, NUM, 10, 24), shake = t > POUR && t < 3.75 ? 5 * full * Math.sin(t * 95) : t > SLAM && t < SLAM + .3 ? 4 * Math.sin(t * 90) * (1 - P(t, SLAM, SLAM + .3)) : 0;
      glow(g, MX, lay(1130, 660), lay(420, 350), won ? PAL.gold : '#35c9bd', won ? .16 + .2 * beat(t) : .2 * P(t, -.6, -.1));
      g.save(); g.translate(MX + shake, FL); g.scale(1 + gulp + .06 * full + hit, 1 - .5 * gulp - .02 * full - hit * .6); g.translate(-MX, -FL); inside(g, t); cabinet(g, t); if (!own || t < 0 || t > d) handle(g, clamp(t, 0, d)); g.restore();
      for (let i = 0; i < n; i++) { const o = dolls[i]; if (t < o.at || t > o.at + .4 || (o.take.big && o.take.m > 6 && o.j % 3)) continue; const z = placed(o, o.at); sparks(g, z.x, z.y, t - o.at, .35, 9, o.w * .5 + 34, o.h * .5 + 34, i === n - 1 ? PAL.gold : felt(i), 11); }
      // those who wait, and what they have got
      for (const c of cols) {
        const got = c.ids.filter(i => t >= dolls[i].at), next = c.ids.find(i => t < dolls[i].at), soon = next != null && t > dolls[next].go - .25, s = sway(TL, t), v = give(c, t), up = hop(t, c.k), worry = takes.some(q => q.slip.some(a => t > a && t < a + .34)) || (t > SLAM - .1 && t < NUM);
        const wait = t > 0 && t < NUM && !got.length ? 9 * Math.abs(Math.sin(t * TAU + c.k)) : 0, eye = next != null && t >= dolls[next].go ? flight(dolls[next], t) : null, p = { x: c.x, y: Y - up - wait, w: WC, color: who(c.k), glow: .25, state: soon || worry ? 'wow' : 'happy', look: eye ? [clamp((eye.x - c.x) / 200, -1, 1), clamp((eye.y - HEAD) / 200, -1, 1)] : won ? [.5 * Math.sin(TAU * (t - NUM - .25)), -.2] : [-.8, t > SLAM ? .2 : -.5], rot: s.x / TL }; squash(p, clamp(v, -.12, .26));
        const o = dolls[c.ids[0]], has = got.length > 0; act(g, agent, { ...p, arms: has ? [] : soon ? [[1, .5, .98, true], [-1, -.5, .98, true]] : [[1, .54, .5, true], [-1, -.54, .5, true]] }, t, c.k + 31);
        for (const i of got) { const q = dolls[i], z = placed(q, t); plush(g, q, i, z.x, z.y, { ...z, hot: .5 * Math.exp(-(t - q.at) * 9) + (won ? .16 * beat(t) : 0) }); }
        if (has) { const z = placed(o, t), r = o.w * .5 + 5; for (const q of [-1, 1]) arm(g, agent, p, q, [z.x + q * r, z.y + z.high * .72 + o.h * .2 + q * r * Math.sin(z.rot)], { bend: .1, up: .62 }); }
      }
      for (let i = 0; i < n; i++) { const o = dolls[i]; if (t < o.go || t >= o.at) continue; const z = flight(o, t), u = (t - o.go) / (o.at - o.go); trail(g, q => { const w = flight(o, lerp(o.go, o.at, q)); return [w.x, w.y]; }, u, .4, felt(i), 6, 11); plush(g, o, i, z.x, z.y, z); }
      for (const q of takes) if (!q.big) sparks(g, OUT.x + 20, OUT.y, t - dolls[q.ids[0]].go, .3, 8, 90, 60, PAL.gold, 11, -.4, Math.PI * .6); sparks(g, OUT.x + 10, OUT.y, t - 3.68, .45, 22, 210, 150, PAL.gold, 15, -.2, Math.PI * .9);
      if (own) {
        const p = pose(clamp(t, 0, d), d), k = knob(t), free = q => spotOn(p, q * .58, .6), v = t < NUM ? P(t, 0, .1) : 1 - P(t, NUM, NUM + .08), hand = [0, 1].map(i => lerp(free(1)[i], k[i], v)), two = t > SLAM - .1 && t < POUR + .06, end = P(t, d - .4, d - .06), high = lerp(1.04, .6, end); handle(g, clamp(t, 0, d));
        p.arms = won && t > NUM + .08 ? [[1, .52, high, true], [-1, -.52, high, true]] : [[1, ...hand, false, .08], two ? [-1, k[0] - 20, k[1] - 6, false, .16, .96] : [-1, lay(-.5, -.54), t > SLAM - .3 ? .95 : t >= POUR ? .9 : .55 + .1 * Math.sin(t * TAU), true]]; act(g, agent, p, t, 1);
      }
      const now = fmtInt(Math.max(1, count(t))); if (!WIDE) tell(g, t, NUM, won ? str : now, T.langs, { h: tallUp(str), from: FROM, now, count: q => counted(+q, UNIT), off: d + .35 });
      else if (t >= FROM) { const s = won ? str : now; if (TOPIC) glance(g, TOPIC, line.x0, 264, PX); glance(g, counted(+s, UNIT), line.xn + numGrid(s, 30).cols * 6 + 26, 264, PX); land(g, Math.max(t, NUM), NUM, s, '', line.xn, 84, 180, { row: won ? line.row : null, kick: won ? .24 : 0 }); }
      return { bloom: .5, flash: won ? .24 * Math.exp(-(t - NUM) * 9) : t >= SLAM ? .08 * Math.exp(-(t - SLAM) * 12) : 0, flashColor: PAL.gold };
    },
    sfx(s, t0) {
      const UP = [57, 60, 64, 67, 69, 72, 76, 79, 81, 84]; let k = 0;
      for (const q of takes) {
        const a = q.g - q.from; for (let v = 0; v < Math.min(4, Math.floor(a / S16)); v++) s.tick(t0 + q.from + .02 + v * S16 / 2, .45, v % 2 > 0); s.whoosh(t0 + q.g - .16, .2, q.big ? .6 : .25, true);
        if (q.big) { s.stamp(t0 + q.g, 1.1); s.impact(t0 + q.g, .7); strain(s, t0 + q.g + .06, t0 + q.r - .02, .5); } else { s.stamp(t0 + q.g, .45); s.pluck(t0 + q.g, UP[k], .7, .2, -.25); }
        for (const x of q.slip) { s.pop(t0 + x, 81, .5, -.2); s.pluck(t0 + x + .06, 76, .5, .12, -.2); s.pluck(t0 + x + .12, 72, .45, .12, -.2); } s.whoosh(t0 + q.r, .22, q.big ? .7 : .3, false);
        if (!q.big) { q.ids.slice(0, 3).forEach((i, j) => { const o = dolls[i]; s.pop(t0 + o.go, UP[Math.min(9, k + 3)], .6, 0); s.pluck(t0 + o.at, UP[Math.min(9, k + 2 + j)] + 12, .7, .2, .35); s.stamp(t0 + o.at, .3); }); k++; }
      }
      s.stamp(t0 + 3.66, .8); const m = Math.min(8, last.m); for (let j = 0; j < m; j++) s.pop(t0 + 3.67 + j * .04, UP[2 + j], .5, (j % 2 ? .5 : -.1)); s.whoosh(t0 + 3.66, .34, .7, true);
      s.impact(t0 + NUM, .9); s.crash(t0 + NUM, .42, 1.4); s.stamp(t0 + NUM, .9); stab(s, t0 + NUM, [57, 64, 69, 72, 76].map(q => s.fit?.(t0 + NUM, q) ?? q), .9); s.bell(t0 + NUM, 81, .6, 1.6, .2); s.bell(t0 + NUM + .015, 88, .4, 1.4, -.2); s.sparkle(t0 + NUM + .05, .45, 84);
      for (const b of [1, 2, 3]) { s.stamp(t0 + NUM + b * .5, .3); s.pluck(t0 + NUM + b * .5, [69, 72, 76][b - 1], .45, .18, b % 2 ? .4 : -.4); s.tick(t0 + NUM + b * .5 - .25, .4, true); }
    },
  };
}
