// A string of lanterns in the night, one for every day in a row. The lead hops up onto the rope and runs, and every step lights the next one: first with the beat, then quicker and quicker, until the camera has to fall back
// to keep up with it, and one sees how long the string is: it goes to and fro across the whole sky. One is still dark, the last. A leap, everything holds its breath, and down on it: all of them flare up, bounce and swing together,
// and the lead comes down again the way one does on a trampoline, from rope to rope, one with every beat.
import { WIDE, W, H, CX, CY, lay, PAL, E, P, clamp, lerp, mix, rgba, glow, fmtInt, numGrid } from '/engine/index.js';
import { FL, about, act, around, bump, glance, land, sparks, squash, tallUp, tell, thud } from '../base.js';
import { T, counted } from '../words.js';
import { WARM } from '../props.js';

// UP: on the rope. LEAP: off the last but one. NUM: down on the last one, on the first beat of a bar. JOY: the string throws the lead up again, and it comes down on it, each time lower. DOWN: on the ground
const UP = .5, LEAP = 2.5, NUM = 3, JOY = [3.5, 4, 4.5], DOWN = 5, Y = FL + 6, PX = 88, [TOPIC, UNIT] = T.streak, SOFT = v => .5 - .5 * Math.cos(Math.PI * v);
// the beats on which there can be a step, the ones needed most first: few lanterns take the first few of them, and from twelve on all of them are used
const BEATS = [.5, 1.5, 2, 1, 2.25, 1.75, 2.5, 1.25, 2.375, 2.125, 1.875];
const WEEK = [PAL.gold, PAL.orange, PAL.pink, PAL.violet, PAL.sky, PAL.mint];                                                                    // seven lanterns have one colour, then the next seven
const ROOM = lay(864, 1580), TOP = lay(840, 372), LOW = lay(150, 132), NEAR = lay(196, 220), W0 = lay(188, 200), W1 = lay(118, 132), W2 = lay(206, 224);     // NEAR: from one lantern to the next while the camera is close. W0, W1, W2: how wide the lead is there, up on the string at the end, and on the ground again

export function streak(ctx) {
  const { D, agent, agents, lead } = ctx, n = D.span?.streak?.n; if (!(n >= 3)) return null;
  // ---- when: lantern i is lit at on[i]
  const took = BEATS.slice(0, n - 1).sort((a, b) => a - b), more = n - 1 - took.length, hits = took.map((t, k) => ({ t, i: k + (more ? Math.round(more * clamp((k - 3) / 7) ** 2) : 0) }));
  for (let t = 1; t <= LEAP; t += .5) if (!hits.some(h => h.t === t)) hits.push({ t, i: hits.filter(h => h.t < t).reduce((a, h) => Math.max(a, h.i), 0), again: true });       // nothing to light on this beat: a hop on the spot
  hits.sort((a, b) => a.t - b.t); hits.push({ t: NUM, i: n - 1 });
  const on = Array(n).fill(NUM); hits.forEach((h, k) => { const a = hits[k - 1]; if (!a) on[0] = h.t; else for (let i = a.i + 1; i <= h.i; i++) on[i] = lerp(a.t, h.t, (i - a.i) / (h.i - a.i)); }); const lit = t => { let a = 0, b = n; while (a < b) { const m = (a + b) >> 1; if (on[m] <= t) a = m + 1; else b = m; } return a; };
  // ---- where: one line as long as it can be, or else as many as leave the lanterns largest. Every other one is run the other way round
  const long = r => Math.ceil(n / r), size = r => Math.min(lay(56, 62), ROOM / Math.max(1, long(r) - 1), r > 1 ? (FL - LOW - TOP) / (r - 1) * .5 : 999); let R = 1; for (let r = 2; r < 24; r++) if (size(r) > size(R) * (R > 1 ? 1 : 1.35) + .5) R = r;
  const low = R === 2 ? LOW + lay(120, 90) : LOW;                                                                                                    // two rows are not left with a hole between them
  const per = Array.from({ length: R }, (_, r) => Math.floor((n + r) / R)), from = per.map((_, r) => per.slice(0, r).reduce((a, b) => a + b, 0)), wide = Math.min(ROOM, lay(270, 330) * (long(R) - 1)), Z0 = clamp(NEAR / (wide / (long(R) - 1)), 1, 5);
  const first = Math.max(CX - wide / 2, lay(290, 350) / Z0), end = Math.max(CX + wide / 2, W - first - (Z0 > 2 ? 0 : 40)), step = (end - first) / (long(R) - 1), LW = Math.min(.68 * step, lay(104, 118), R > 1 ? (low - 42) / 1.43 : 999), ends = [first - .6 * step, end + Math.min(.6 * step, W - 26 - end)], gapY = R > 1 ? (FL - low - TOP) / (R - 1) : 0;
  const under = WIDE && end < 1650 ? 1 : 0;                                                                                                      // with three to five days the last lantern hangs below the words: there the rope is lower, and so are the leaps
  const slack = R > 1 ? Math.min(30, gapY * .32) : lay(46, 64), h0 = Math.max(lay(230, 200), lay(330, 290) / Z0), base = (r, u) => (R > 1 ? FL - low - r * gapY : lerp(FL - h0, lay(TOP + 80, TOP + 66 + 70 * under), u)) + slack * 4 * u * (1 - u), along = x => (x - ends[0]) / (ends[1] - ends[0]);
  /** the place of lantern p on the rope; between two of them p is a fraction */
  const spot = p => { let r = 0; while (r < R - 1 && p >= from[r + 1] - .5) r++; const q = clamp(p - from[r], 0, per[r] - 1), v = q / Math.max(1, per[r] - 1), x = r % 2 ? lerp(end, first, v) : lerp(first, end, v), over = p - from[r] - q; return { x, y: base(r, along(x)) - over * gapY, r }; };
  const LAST = spot(n - 1), RIGHT = LAST.x > CX, LAND = RIGHT ? lay(600, 1130) : lay(480, 790), START = { x: first - lay(170, 196) / Z0, y: FL + 6 / Z0 };
  const leg = t => { let k = 0; while (k < hits.length - 1 && t >= hits[k + 1].t) k++; const a = hits[k], b = hits[k + 1]; return b ? { a, b, u: (t - a.t) / (b.t - a.t) } : { a, u: 0 }; }, index = t => { const { a, b, u } = leg(Math.max(UP, t)); return b ? lerp(a.i, b.i, u) : a.i; };
  /** where the lead is. With many rows the light is quicker than anybody can run: there the lead goes up through the middle of it, and is back on the rope for the leap */
  const rush = t => (R > 2 ? .13 * P(t, 1.62, 1.9) * (1 - P(t, 2.28, LEAP)) : 0), place = t => { const w = rush(t), q = spot(index(t)); if (w < .001) return q; let x = 0, y = 0, a = 0; for (let k = -12; k <= 12; k++) { const m = 1 + Math.cos(Math.PI * k / 13), v = spot(index(Math.min(LEAP, t + w * k / 12))); x += v.x * m; y += v.y * m; a += m; } return { x: x / a, y: y / a, r: q.r }; };
  const way = t => (t < UP ? (s => ({ x: lerp(START.x, s.x, clamp(t / UP)), y: lerp(START.y, s.y, clamp(t / UP)) }))(spot(0)) : place(t));
  // ---- the camera: close to the lead, then so far back that everything is in the frame
  const BACK = R > 1 ? 2.25 : 2.62, zoom = t => Math.exp(Math.log(Z0) * (1 - P(t, 1.3, BACK, SOFT))), all = z => (Z0 > 1.001 ? (1 / z - 1 / Z0) / (1 - 1 / Z0) : 1), floorAt = z => FL - (FL - CY) / z, HZ = 60, SPAN = 4 * HZ;
  const eye = (() => {
    const raw = Array.from({ length: SPAN + 1 }, (_, f) => { const t = f / HZ, z = zoom(t), q = way(t); return [clamp(q.x + 90 / z, CX / z, W - CX / z), Math.min(q.y - (lay(1130, 668) - CY) / z, floorAt(z))]; }), out = [];
    for (let f = 0; f <= SPAN; f++) { let x = 0, y = 0, w = 0; for (let q = -14; q <= 14; q++) { const k = 1 + Math.cos(Math.PI * q / 15), r = raw[clamp(f + q, 0, SPAN)]; x += r[0] * k; y += r[1] * k; w += k; } const t = f / HZ, z = zoom(t), s = all(z); out.push({ z, x: lerp(x / w, CX, s), y: lerp(lerp(floorAt(z), y / w, P(t, 0, .45, SOFT)), CY, s) }); }
    let go = 0; out.forEach((c, f) => { const b = out[f - 1]; if (b) go += (c.x - b.x) * (c.z + b.z) / 2; c.go = go; }); return out;
  })(), cam = t => { const f = clamp(t * HZ, 0, SPAN - .001), i = Math.floor(f), a = eye[i], b = eye[i + 1], v = f - i; return { x: lerp(a.x, b.x, v), y: lerp(a.y, b.y, v), z: lerp(a.z, b.z, v), go: lerp(a.go, b.go, v) }; };
  const put = (c, x, y) => [(x - c.x) * c.z + CX, (y - c.y) * c.z + CY];
  /** the way down again: where the lead is on each of those beats */
  const near = (r, x) => clamp(from[r] + (r % 2 ? end - x : x - first) / (end - first) * (per[r] - 1), from[r], from[r] + per[r] - 1), falls = [NUM, ...JOY].map((t, k) => { const v = Math.max(0, k - 1) / 3, x = lerp(LAST.x, LAND, [0, 0, .15, .6][k]), r = R - 1 - Math.round(v * (R - 1)); return { t, x, r, y: base(r, along(x)), i: near(r, x), far: .4 }; });
  // ---- the rope gives way under every step and springs back; and from NUM on a wave runs through all of it, from the last lantern to the first, once with every beat
  const spring = d => (d < 0 || d > .9 ? 0 : Math.exp(-d * 7) * Math.sin(d * 17)), steps = hits.map((h, k) => ({ ...h, ...spot(h.i), far: h.t - (hits[k - 1]?.t ?? 0) })), pressed = [...steps, ...falls.slice(1)], waves = [[NUM, 1], ...JOY.map(b => [b, .55]), [DOWN, .4]];
  const dip = (x, r, i, t, z) => { let v = 0; const pin = Math.sin(Math.PI * clamp(along(x))) ** .3 || 0; for (const h of pressed) if (h.r === r && t > h.t && t < h.t + .9) v += (h.t === NUM ? 92 : 24 + 70 * Math.min(.5, h.far)) / z * Math.exp(-(((x - h.x) / Math.max(step * 1.25, (h.t === NUM ? 260 : 170) / z)) ** 2)) * spring(t - h.t); if (t > NUM) for (const [b, a] of waves) v += (b === NUM ? 30 : 34) * a * spring(t - b - .3 * (1 - i / (n - 1))); return v * pin; };
  const swing = (i, t) => { if (t < NUM) { const d = t - on[i]; return d > 0 ? .34 * Math.exp(-d * 3.4) * Math.sin(d * 11) * (i % 2 ? 1 : -1) : .03 * Math.sin(t * 2 + i); } const a = P(t, NUM, NUM + .5); return .26 * a * Math.sin((t - NUM) * Math.PI * 2 - .5 * (1 - i / (n - 1))); };
  /** the lead, in the frame */
  const pose = t => {
    const c = cam(t), p = { color: lead.color, state: 'happy', look: [.8, -.4], glow: .5, rot: 0 }; if (t <= 0) { const [x] = put(c, START.x, START.y); return { ...p, x, y: Y, w: W0 }; }
    if (t < UP) { const u = t / UP, q = way(t), [x, y] = put(c, q.x, q.y); squash(p, .2 * thud(t, 0)); return { ...p, x, y: y - 150 * 4 * u * (1 - u), w: W0, rot: .12 * bump(u), look: [.6, -.9] }; }
    if (t < NUM) {
      const { a, b, u } = leg(t), i = index(t), q = place(t), loose = rush(t) > .001, [x, y] = put(c, q.x, q.y + (loose ? 0 : dip(q.x, q.r, i, t, c.z))), beat = b.t - a.t, dir = Math.sign(loose ? place(t + .03).x - place(t - .03).x : spot(Math.min(n - 1, i + .3)).x - spot(Math.max(0, i - .3)).x) || 1, big = a.t === LEAP, quick = beat < .3 && !big, high = big ? lay(140, 190 - 60 * under) : Math.max(16, (WIDE && Z0 < 1.3 ? 330 : 600) * beat * beat);
      Object.assign(p, { x, y: y - high * 4 * u * (1 - u), w: lerp(W0, W1, Z0 > 1.001 ? all(c.z) : P(t, 1.3, 2.6)), dir, quick, look: [.8 * dir, -.2], rot: quick ? .13 * dir : .08 * dir * bump(u) }); if (big) Object.assign(p, { state: 'wow', look: [.2 * dir, u < .5 ? -.8 : .9], rot: -.1 * dir * bump(u) });
      return squash(p, (quick ? .08 : .15) * thud(t, a.t, 15, 24));
    }
    const side = RIGHT ? -1 : 1, d = t - DOWN; if (d >= 0) { Object.assign(p, { x: LAND, y: Y - (d >= .5 ? 30 * bump((d * 2) % 1) : 0), w: W2, look: [.8, -.2] }); return squash(p, .24 * thud(t, DOWN, 11, 20)); }
    const k = Math.floor((t - NUM) * 2), u = (t - NUM) * 2 - k, a = falls[k], b = falls[k + 1], last = !b, y0 = a.y + dip(a.x, a.r, a.i, t, 1), y1 = last ? Y : b.y; Object.assign(p, { x: lerp(a.x, last ? LAND : b.x, u), y: lerp(y0, y1, u * u) - [lay(120, 150 - 40 * under), lay(84, 130 - 20 * under), lay(70, 120), 110][k] * 4 * u * (1 - u), w: last ? lerp(W1 + 24, W2, u) : W1 + 8 * (k + u), look: [side * .6, .5], state: last ? 'wow' : 'happy', rot: k && !last ? side * .2 * bump(u) : side * Math.PI * 2 * E.io3(u) }); if (!k || last) Object.assign(p, about(p.x, p.y - .37 * p.w, p.rot, p.w));
    return squash(p, .17 * thud(t, a.t, 13, 22));
  };
  // ---- a lantern in squares, and its light, drawn once in every colour
  const lights = new Map(), light = c => { if (!lights.has(c)) { const q = document.createElement('canvas'); q.width = q.height = 128; glow(q.getContext('2d'), 64, 64, 64, c, 1); lights.set(c, q); } return lights.get(c); }, hue = i => WEEK[Math.floor(i / 7) % WEEK.length];
  const lantern = (g, x, y, w, a, c, v, hot) => {
    const u = w / 8, r = (i, j, k, h) => g.fillRect(i * u - 4 * u, j * u, k * u + .3, h * u + .3), body = mix('#1b2566', c, v), core = mix('#26338a', mix(c, '#ffffff', .55 + .4 * hot), v), cap = mix('#3444a6', mix(PAL.gold, '#8a4a12', .35), v); g.save(); g.translate(x, y); g.rotate(a);
    g.fillStyle = cap; g.fillRect(-Math.max(1, u * .25), 0, Math.max(2, u * .5), 2 * u); r(2, 1.6, 4, 1); r(2, 8.6, 4, 1); r(3.6, 9.6, .8, 1.8); g.fillStyle = mix(body, PAL.night, .22); r(1, 2.6, 6, 6); r(0, 3.6, 8, 4); g.fillStyle = body; r(1, 2.6, 5, 6); r(0, 3.6, 7, 4); g.fillStyle = core; r(2.6, 3.1, 2.4, 5); g.restore();
  };
  const sum = agents.reduce((a, q) => a + (q.share || 0), 0) || 1, who = k => { let v = ((k * .618034 + .11) % 1) * sum; for (const a of agents) if ((v -= a.share || 0) <= 0) return a.color; return lead.color; };
  const crowd = lay([[88, 108], [228, 92], [362, 104], [716, 96], [852, 104], [990, 92]], [[130, 108], [270, 92], [560, 100], [720, 88], [960, 104], [1130, 90], [1290, 104], [1700, 96], [1826, 108]]).map(([x, w], k) => ({ x, w, k, c: who(k) })).filter(q => Math.abs(q.x - LAND) > (q.w + W2) / 2 + 14);
  const str = fmtInt(n), { x0, xn, row } = around(T.streak, str, PX), POP = [60, 64, 67, 69, 72, 76, 79, 81, 84, 88, 91];
  return {
    id: 'streak', peak: 3.3, enters: ['along', 'into'], leaves: ['along', 'up', 'back'], y: 0, in: { crew: { lead: pose(0) }, item: null }, out: d => ({ crew: { lead: { ...pose(d), y: Y, rot: 0, sx: 1, sy: 1 } }, item: null }), claims: [{ say: str, is: 'span.streak.n' }],
    view: t => { const c = cam(t); return { x: c.go, y: FL - put(c, 0, FL)[1] }; }, own: t => ({ lead: pose(t), item: null }),
    draw(g, t, d, own) {
      const c = cam(t), z = c.z, now = lit(t), ground = put(c, 0, FL)[1], flare = [[NUM, 1], ...JOY.map(b => [b, .5]), [DOWN, .3]].filter(([b]) => t >= b), jolt = t < NUM ? 0 : 15 * Math.exp(-(t - NUM) * 9) * Math.sin((t - NUM) * 60);
      g.save(); g.translate(0, jolt);
      // two masts, and the rope from the one to the other
      ends.forEach((x, k) => { const high = R > 1 ? TOP : base(0, k), [mx, my] = put(c, x, high), w = clamp(9 * z, 12, 26); if (mx < -60 || mx > W + 60) return; g.fillStyle = '#1b2768'; g.fillRect(mx - w / 2, my - w * 1.4, w, ground - my + w * 1.4); g.fillStyle = '#3d4ab0'; g.fillRect(mx - w, my - w * 1.8, w * 2, w * .8); g.fillRect(mx - w * 1.2, ground - w * .7, w * 2.4, w * .7); });
      const thick = clamp(2.2 * Math.sqrt(z) + 1.4, 3, 7), left = (-60 - CX) / z + c.x, right = (W + 60 - CX) / z + c.x; g.lineJoin = 'round'; g.lineCap = 'butt';
      for (let r = 0; r < R; r++) {
        const a = Math.max(ends[0], left), b = Math.min(ends[1], right), line = (o, s, w) => { g.strokeStyle = s; g.lineWidth = w; g.beginPath(); for (let k = 0; k <= 64; k++) { const x = lerp(a, b, k / 64), [sx, sy] = put(c, x, base(r, along(x)) + dip(x, r, near(r, x), t, z)); k ? g.lineTo(sx, sy + o) : g.moveTo(sx, sy + o); } g.stroke(); };
        line(thick * .7, '#26358f', thick); line(0, t >= NUM ? '#a9b6ff' : '#6f80ec', thick * .8);
        if (r < R - 1) { const x = ends[r % 2 ? 0 : 1], [sx, sy] = put(c, x, base(r, 1)), [, sy1] = put(c, x, base(r + 1, 1)); g.strokeStyle = '#6f80ec'; g.lineWidth = thick * .8; g.beginPath(); g.moveTo(sx, sy); g.lineTo(sx, sy1); g.stroke(); }
      }
      // the lanterns: first their light, then themselves
      const w = LW * z, seen = []; for (let i = 0; i < n; i++) { const q = spot(i), sx = (q.x - c.x) * z + CX; if (sx < -w * 2 || sx > W + w * 2) continue; const y = put(c, 0, q.y + dip(q.x, q.r, i, t, z))[1]; if (y < -w * 3 || y > H + w) continue; const late = .3 * (1 - i / (n - 1)), v = i < now ? 1 : 0, hot = v ? clamp(Math.exp(-(t - on[i]) * 5) + flare.reduce((a, [b, k]) => a + (t > b + late ? k * Math.exp(-(t - b - late) * 5) : 0), 0)) : 0; seen.push({ i, x: sx, y, v, hot, a: swing(i, t), c: hue(i) }); }
      g.save(); g.globalCompositeOperation = 'lighter'; for (const q of seen) if (q.v) { const s = w * (3.1 + 1.5 * q.hot), a = g.globalAlpha; g.globalAlpha = a * clamp(.3 + .45 * q.hot) * (w < 34 ? .8 : 1); g.drawImage(light(q.c), q.x - Math.sin(q.a) * w * .7 - s / 2, q.y + w * .7 - s / 2, s, s); g.globalAlpha = a; } g.restore();
      if (now < n) { const q = seen.find(q => q.i === n - 1); if (q && t > LEAP - .3) glow(g, q.x, q.y + w * .7, Math.max(60, w * 1.15), '#8ea0ff', .3 + .2 * Math.sin((t - LEAP) * Math.PI * 8)); }                    // still dark, and everybody looks at it
      for (const q of seen) { const z1 = 1 + .22 * q.hot * (t < NUM ? 1 : .6); lantern(g, q.x, q.y, w * z1, q.a, q.c, q.v, q.hot); }
      // those who have come to see it
      for (const q of crowd) { const come = E.outBack(P(t, 2.1 + .05 * q.k, 2.35 + .05 * q.k)); if (come <= 0) continue; const [x] = put(c, q.x, FL), hop = t >= NUM ? 44 * bump(clamp((((t - NUM) * 2 + q.k * .11) % 1) / .74)) : 0; act(g, agent, { x, y: ground + 6 - hop, w: q.w * z * come, color: q.c, state: t > LEAP && t < NUM ? 'wow' : 'happy', look: [clamp((LAST.x - q.x) / 500, -1, 1), t > DOWN ? -.2 : -1], glow: .2, arms: t >= NUM ? [[1, .52, 1, true], [-1, -.52, 1, true]] : [] }, t, q.k + 21); }
      for (const h of steps) if (!h.again && t >= h.t && t < h.t + .7) { const [x, y] = put(c, h.x, h.y); if (h.t === NUM) sparks(g, x, y, t - h.t, .7, 30, lay(330, 460), 280, PAL.gold, 19); else sparks(g, x, y + w * .5, t - h.t, .3, 8, 60 + w * .8, 40 + w * .6, hue(h.i), clamp(w * .12, 8, 14)); }
      for (const h of falls.slice(1)) sparks(g, h.x, h.y, t - h.t, .4, 12, 170, 90, WARM, 13);
      if (own) {
        const p = pose(t), { dir = 1, quick, ...q } = p; if (quick) for (let k = 6; k > 0; k--) { const b = pose(Math.max(UP, t - k * .012)); if (Math.hypot(b.x - p.x, b.y - p.y) > 14 && Math.hypot(b.x - p.x, b.y - p.y) < k * p.w * .7) agent(g, { ...q, x: b.x, y: b.y, rot: b.rot, alpha: .22 * (7 - k) / 6, glow: 0 }); }
        const run = Math.sin(t * 50), arms = t <= 0 || t > d - .08 ? [] : quick ? [[1, .6, .62 + .28 * run, true], [-1, -.6, .62 - .28 * run, true]] : t >= DOWN ? [[1, .54, 1 - .3 * P(t, d - .3, d - .08), true], [-1, -.54, 1 - .3 * P(t, d - .3, d - .08), true]] : [[1, .58, .92, true], [-1, -.58, .92, true]]; act(g, agent, { ...q, arms }, t, 1);
      }
      sparks(g, LAND, FL, t - DOWN, .4, 14, 210, 80, WARM, 13, 0, Math.PI); g.restore();
      // while the camera is close the string passes behind the number: there it has its own dark
      const veil = P(t, .4, .6) * (1 - P(t, BACK - .32, BACK + .08)) * (Z0 > 1.5); if (veil > 0) { const h = lay(860, 400), v = g.createLinearGradient(0, 0, 0, h); v.addColorStop(0, rgba('#070b22', .9 * veil)); v.addColorStop(lay(.8, .66), rgba('#070b22', .74 * veil)); v.addColorStop(1, rgba('#070b22', 0)); g.fillStyle = v; g.fillRect(-W, 0, W * 3, h); }
      const said = fmtInt(Math.max(1, now)), al = P(t, UP, UP + .1); if (!WIDE) tell(g, t, NUM, t < NUM ? said : str, T.streak, { h: tallUp(str), from: UP, off: d + .15, now: said, count: q => counted(+q, UNIT) });
      else if (al > 0) { const s = t < NUM ? said : str; if (TOPIC) glance(g, TOPIC, x0, 264, PX, { alpha: al }); glance(g, counted(+s, UNIT), xn + numGrid(s, 30).cols * 6 + 26, 264, PX, { alpha: al }); land(g, Math.max(t, NUM), NUM, s, '', xn, 84, 180, { row: t < NUM ? null : row, kick: t < NUM ? 0 : .24, alpha: al }); }
      return { bloom: .5, flash: t >= NUM ? .22 * Math.exp(-(t - NUM) * 9) : 0, flashColor: PAL.gold };
    },
    sfx(s, t0) {
      s.whoosh(t0 + .04, .4, .4, true); let k = 0; for (const h of hits) { if (h.t === NUM) break; const pan = clamp((spot(h.i).x - CX) / 1100, -.7, .7), m = POP[Math.min(10, k)]; s.stamp(t0 + h.t, h.t < 1.75 ? .42 : .26); if (h.again) { s.pluck(t0 + h.t, 57, .4, .14, pan); continue; } s.pluck(t0 + h.t, m, .8, .2, pan); s.bell(t0 + h.t, m + 12, .3, .7, pan); if (more && h.t >= 1.75 && h.t < LEAP) s.pluck(t0 + h.t + .0625, m + 12, .36, .12, -pan); k++; }
      s.whoosh(t0 + LEAP, .46, .6, true); s.stamp(t0 + NUM, 1.1); s.impact(t0 + NUM, .9); s.crash(t0 + NUM, .3, 1.3); [69, 76, 81, 88].forEach((m, q) => s.bell(t0 + NUM + q * .02, m, .55 - .08 * q, 1.5, (q % 2 ? 1 : -1) * .3)); s.sparkle(t0 + NUM + .1, .5, 84);
      JOY.forEach((b, q) => { s.stamp(t0 + b, .3); s.bell(t0 + b, 76, .28, .8, -.4); s.bell(t0 + b + .125, [81, 84, 88][q], .26, .8, .4); }); s.whoosh(t0 + JOY[2] + .02, .5, .6, false); s.stamp(t0 + DOWN, .75); s.pluck(t0 + DOWN, 69, .6, .2, RIGHT ? .3 : -.3);
    },
  };
}
