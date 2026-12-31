// The hours of the day as a ride. The track is as high as the time spent in that hour: a chain pulls the train up through the morning, it runs over the whole afternoon and evening, stands still for a breath
// where the day is over, and falls through the quiet hours into the water at the bottom. With every post it passes a column of lamps comes on and the number goes up. It lands with the splash.
import { LANG, WIDE, W, H, CX, CY, lay, PAL, E, P, clamp, lerp, hash, mix, rgba, glow, fmtInt, numGrid } from '/engine/index.js';
import { FL, S8, S16, act, around, bump, glance, land, say, seal, squash, tallUp, tell, thud } from '../base.js';
import { T, counted, oclock } from '../words.js';
import { WARM, through } from '../props.js';
import { splash, swoop } from '../sounds.js';

const [TOPIC, UNIT] = T.coding, PX = 88, NUM = 4, JOY = [4.5, 5, 5.5], PENTA = [57, 60, 62, 64, 67, 69, 72, 74, 76];
// the track, as it is seen at the end: from hour to hour, where it starts, how high the highest hour is, and how high the quietest
// In portrait an hour is little more than half as wide and the hill is higher; the pool stays as long as the train is
const DX = lay(34, 60), X0 = 130, IN = 20.1, END = lay(X0 + IN * DX + 426, 1762), TOP = lay(600, 520), LOW = 34, CAR = 48, GAP = 55, SEAT = 11;
// when the head of the train passes the posts: an eighth each on the chain, a sixteenth each along the top. Then it hangs over the edge, and drops
const WAY = through([-2, 0, .25, .5, .75, 1, 1.25, 1.5, ...Array.from({ length: 10 }, (_, k) => 1.625 + k * S16), 3.375, 3.625, 3.75, 3.875, 4, 4.25, 4.5, 5, 6, 7.2], [-1.3, -1.3, 0, 1, 2, 3, 4, 5, ...Array.from({ length: 10 }, (_, k) => 6 + k), 16.15, 17.3, 18.15, 19.1, ...[20.1, 21.8, 23, 24.7, 26.1, 26.5].map(u => lay(IN + (u - IN) * 60 / DX, u))]);

export function coaster(ctx) {
  const { D, agent, lead, by } = ctx, hod = D.rhythm?.hod, all = D.time?.hours_all, total = all ?? D.time?.hours; if (!(hod?.length === 24) || !(total >= 3)) return null;
  // the train goes over the edge at the 16th post. That is the hour with the biggest drop behind it: from the two before it to the four at the bottom
  const mean = (a, n) => Array.from({ length: n }, (_, k) => hod[(((a + k) % 24) + 24) % 24]).reduce((x, y) => x + y, 0) / n, drop = h => mean(h - 2, 2) - mean(h + 3, 4), edge = hod.map((_, h) => h).reduce((a, h) => (drop(h) > drop(a) + 1e-9 ? h : a)), H0 = (edge + 8) % 24, top = Math.max(...hod), sum = hod.reduce((a, b) => a + b, 0), hourOf = u => (((H0 + Math.floor(u)) % 24) + 24) % 24;
  if (drop(edge) < .3 * top) return null;                    // every hour like the other: there is nothing to go down
  const U = Array.from({ length: 60 }, (_, k) => k - 14), tall = through(U, U.map(u => LOW + hod[hourOf(clamp(u, -4, 23))] / top * TOP)), X = u => X0 + u * DX, Y = u => FL - tall(u);
  // along the rail everything is measured by the length of the rail, so the cars keep their distance on every slope
  const FINE = 24, U0 = -14, len = [0]; for (let i = 1; i <= 59 * FINE; i++) { const a = U0 + (i - 1) / FINE, b = U0 + i / FINE; len.push(len[i - 1] + Math.hypot(DX / FINE, Y(b) - Y(a))); }
  const sAt = u => { const q = clamp((u - U0) * FINE, 0, len.length - 1.001), i = Math.floor(q); return lerp(len[i], len[i + 1], q - i); }, uAt = s => { let a = 0, b = len.length - 1; while (b - a > 1) { const m = (a + b) >> 1; if (len[m] <= s) a = m; else b = m; } return U0 + (a + clamp((s - len[a]) / (len[b] - len[a] || 1))) / FINE; };
  const was = by.in && ctx.reel?.at(-1), came = was ? Object.keys(was.out(was.d).crew) : [], keys = came.includes('lead') ? came.slice(0, 8) : ['lead', ...(D.tools || []).filter(q => q.hours > 0 && q.name !== lead.name).sort((a, b) => b.hours - a.hours).slice(0, 7).map(q => q.id)], hue = k => (k === 'lead' ? lead.color : (D.tools || []).find(q => q.id === k)?.color || lead.color), N = keys.length;
  /** the i-th car at time t, in the world: the middle between its wheels, and how it is tilted */
  const car = (i, t) => { const s = sAt(WAY(t)) - i * GAP, a = uAt(s - 15), b = uAt(s + 15), xa = X(a), ya = Y(a), xb = X(b), yb = Y(b); return { x: (xa + xb) / 2, y: (ya + yb) / 2, rot: Math.atan2(yb - ya, xb - xa) }; };
  // ---- the camera: close to the train; at the edge it stands back to show how deep it is; and when the train is in the water it goes back until the whole day is in the frame
  const eye0 = t => { const a = car(0, t), b = car(Math.min(N - 1, lay(7, 4)), t); return [(a.x + b.x) / 2, (a.y + b.y) / 2]; }, eye = t => { let x = 0, y = 0, n = 0; for (let k = -5; k <= 5; k++) { const w = 6 - Math.abs(k), q = eye0(t + k * .035); x += q[0] * w; y += q[1] * w; n += w; } return [x / n, y / n]; };
  const LEFT = 96, ALL = lay(W / (END + 18 - LEFT), 1), MID = lay((LEFT + END + 18) / 2, CX);       // the frame at the end, in portrait: from the first hour to the wall of the pool
  const zoomAt = through([0, .3, 1.5, 2.6, 3.25, 3.9, 4.12, 4.95], lay([2.05, 2.05, 1.6, 1.8, 1.05, 1.45, 1.45, ALL], [2.25, 2.25, 2.1, 2, 1.3, 2.05, 2.05, 1])), ax = through([0, .5, 2.6, 3.25, 4, 4.3], lay([540, 500, 540, 420, 400, 440], [900, 830, 900, 700, 900, 900])), ay = through([0, 1.1, 2.6, 3.25, 4, 4.3], lay([1335, 1100, 1030, 930, 1060, 1100], [835, 640, 600, 480, 690, 700]));
  const cam = t => { const z = zoomAt(t), back = P(t, 4.12, 4.95, E.io3), [ex, ey] = eye(Math.min(t, 5)), x = lerp(ax(t) - ex * z, CX - MID * z, back), low = FL - FL * z, y = lerp(lerp(low, ay(t) - ey * z, P(t, 0, .8, E.io3)), low, back); return { z, x, y: Math.max(y, low) }; };
  const on = (c, p) => ({ ...p, x: c.x + p.x * c.z, y: c.y + p.y * c.z, w: p.w * c.z });
  // how far the camera has gone sideways, for the town behind it
  const gone = (() => { const n = 60 * 8, o = [0]; for (let i = 1; i <= n; i++) { const a = cam((i - 1) / 60), b = cam(i / 60); o.push(o[i - 1] + ((CX - b.x) / b.z - (CX - a.x) / a.z) * (a.z + b.z) / 2); } return t => { const q = clamp(t * 60, 0, n - 1.001), i = Math.floor(q); return lerp(o[i], o[i + 1], q - i); }; })();
  const wild = t => P(t, 3.3, 3.5) * (1 - P(t, 4.5, 4.8)), UPOUT = d => P(d.t, d.d - .22, d.d);
  /** whoever sits in the i-th car. They come in over its side, and before they leave they stand up on it */
  const rider = (i, t, d) => {
    const c = car(i, t), sit = P(t, 0, .1), up = P(t, d - .2, d - .02, E.out2), lift = SEAT + 15 * (1 - sit) + 15 * up, beat = Math.abs(Math.sin(t * Math.PI * 2)), hop = (t > NUM ? 9 * beat * P(t, 4.6, 4.9) * (1 - up) : 1.5 * Math.abs(Math.sin(t * 25 + i))) * P(t, .1, .3) + 26 * bump((t - 4.05 - i * .03) / .4), h = lift + hop, rot = c.rot * (1 - up);
    const p = { x: c.x + Math.sin(rot) * h, y: c.y - Math.cos(rot) * h, w: CAR, rot, color: hue(keys[i]), state: t > 2.8 && t < 4 ? 'wow' : 'happy', look: t > 2.8 && t < 4 ? [.7, .6] : t >= 4 && t < 5.6 ? [-.3, -.8] : [.7, -.2], glow: .34, arms: [] };
    squash(p, .24 * thud(t, 0, 14, 22)); const w = wild(t), cheer = P(t, 4.3, 4.6) * (1 - up); if (w > .02 || cheer > .02) { const s = .5 + .5 * Math.sin(t * 34 + i * 2), a = Math.max(w, cheer), v = lerp(.45, .96 + .1 * s * w + .08 * bump((t * 2 + i * .3) % 1) * cheer, a); p.arms = [[1, .56, v, true], [-1, -.56, v, true]]; } return p;
  };
  const crew = (t, d) => { const c = cam(t); return Object.fromEntries(keys.map((k, i) => [k, on(c, rider(i, t, d))])); };
  // ---- what stands there
  const lit = k => WAYT[k], WAYT = Array.from({ length: 25 }, (_, k) => { let a = 0, b = 7; while (b - a > .002) { const m = (a + b) / 2; if (WAY(m) >= k) b = m; else a = m; } return b; }), sofar = t => { const u = WAY(t), done = Array.from({ length: 24 }, (_, k) => hod[hourOf(k)] * clamp(u - k + .5)).reduce((a, b) => a + b, 0), at = WAY(NUM), whole = Array.from({ length: 24 }, (_, k) => hod[hourOf(k)] * clamp(at - k + .5)).reduce((a, b) => a + b, 0); return late ? Math.min(Math.floor(total), Math.ceil(total * lerp(clamp(u / at), done / whole, .6))) : Math.floor(total * Math.min(1, done / whole)); }, late = Array.from({ length: 8 }, (_, k) => hod[hourOf(k)]).reduce((a, b) => a + b, 0) < .05 * sum;
  const str = fmtInt(total), { x0, x1, xn, row } = around(T.coding, str, PX), HIT = () => X(WAY(NUM)) + 10;
  const post = (g, k, t) => {
    const x = X(k), h = tall(k), y = FL - h, a = k >= 0 && k < 24 ? P(t, lit(k), lit(k) + .12) : 0, joy = JOY.reduce((q, b) => q + thud(t, b + Math.abs(k - 21) * .014, 9, 15), 0), gold = P(t, NUM, NUM + .1);
    g.fillStyle = mix('#1b2768', '#3142a0', a); g.fillRect(x - 3.5, y, 7, h); const n = Math.floor((h - 16) / 34); if (a > 0) { const v = g.createLinearGradient(0, y, 0, FL); v.addColorStop(0, rgba(WARM, (.2 + .3 * clamp(joy)) * a)); v.addColorStop(1, rgba(WARM, (.05 + .1 * clamp(joy)) * a)); g.fillStyle = v; g.beginPath(); g.moveTo(x - DX / 2, FL); for (let u = k - .5; u < k + .55; u += .1) g.lineTo(X(u), Y(u) + 8); g.lineTo(x + DX / 2, FL); g.fill(); }
    for (let q = 0; q < n; q++) { const b = clamp(a * n * 1.6 - q * .6), hot = clamp(joy) * .8 + .5 * Math.exp(-(t - lit(k)) * 6) * (t > lit(k)); g.fillStyle = b > 0 ? mix(mix('#5a5f86', WARM, b), '#ffffff', clamp(hot * .8 + .12 * gold)) : 'rgba(141,151,216,.2)'; const s = 9 + 3 * clamp(hot); g.fillRect(x - s / 2, y + 26 + q * 34 - s / 2, s, s); }
  };
  const frame = (g, a, b) => { g.lineCap = 'butt'; for (let k = a; k < b; k++) { const x = X(k), h = Math.min(tall(k), tall(k + 1)); g.strokeStyle = '#1b2768'; g.lineWidth = 4; g.beginPath(); for (let q = 1; q * 68 < h - 8; q++) { g.moveTo(x, FL - q * 68); g.lineTo(x + DX, FL - q * 68); } g.stroke(); g.strokeStyle = '#151f58'; g.lineWidth = 3; g.beginPath(); for (let q = 0; (q + 1) * 68 < h; q++) { const f = (q + k) % 2 ? 1 : 0; g.moveTo(x + (f ? DX : 0), FL - q * 68); g.lineTo(x + (f ? 0 : DX), FL - (q + 1) * 68); } g.stroke(); } };
  const rail = (g, a, b, t) => {
    const line = (o, c, w) => { g.strokeStyle = c; g.lineWidth = w; g.lineJoin = 'round'; g.beginPath(); for (let u = a, k = 0; u <= b; u += .1, k++) { const x = X(u), y = Y(u) + o; k ? g.lineTo(x, y) : g.moveTo(x, y); } g.stroke(); };
    line(9, '#26358f', 4); g.fillStyle = '#3d4ab0'; const s0 = Math.ceil(sAt(a) / 22) * 22, s1 = sAt(b); for (let s = s0; s < s1; s += 22) { const u = uAt(s); g.fillRect(X(u) - 2, Y(u) + 1, 4, 9); } line(1.5, '#8ea0ff', 5);
    // lamps along it, running on ahead of the train
    const beat = Math.floor(t * 8); for (let s = Math.ceil(sAt(a) / 34) * 34, k = Math.round(s / 34); s < s1; s += 34, k++) { const u = uAt(s), hot = (((k - beat) % 4) + 4) % 4 === 0; g.fillStyle = hot ? '#fff3cf' : '#8f7a4a'; g.fillRect(X(u) - 3, Y(u) + 12, 6, 6); }
  };
  const cart = (g, i, t, front) => {
    const c = car(i, t), col = seal(hue(keys[i])), body = mix(col, PAL.night, .3); g.save(); g.translate(c.x, c.y); g.rotate(c.rot);
    if (!front) { g.fillStyle = mix(col, PAL.night, .62); g.fillRect(-26, -27, 52, 22); if (i < N - 1) { g.fillStyle = '#5b6cf0'; g.fillRect(-32, -11, 10, 4); } }
    else { g.fillStyle = body; g.fillRect(-26, -23, 52, 17); if (!i) { g.fillRect(26, -20, 5, 14); g.fillRect(31, -16, 5, 10); } g.fillStyle = PAL.gold; g.fillRect(-26, -26, 52, 4); g.fillStyle = mix(col, '#ffffff', .35); g.fillRect(-19, -17, 7, 6); g.fillRect(-3.5, -17, 7, 6); g.fillRect(12, -17, 7, 6); for (const x of [-16, 9]) { g.fillStyle = '#c3ccff'; g.fillRect(x, -7, 8, 8); g.fillStyle = '#3142a0'; g.fillRect(x + 2.5, -4.5, 3, 3); } }
    g.restore();
  };
  // the pool is just deep enough for the quiet hours to lie in it
  const POOL = Math.min(150, Math.max(...[20, 21, 22, 23].map(tall)) + 6), xp = (() => { let u = 16; while (u < 20 && tall(u) > POOL) u += .05; return X(u); })(), level = FL - POOL, water = (g, t, back) => {
    const w = END - xp; if (back) { g.fillStyle = '#0c1c5a'; g.fillRect(xp, level, w, POOL); return; } const calm = 1 - Math.exp(-Math.max(0, t - NUM) * 1.4), hit = HIT();
    g.fillStyle = rgba('#2f7dff', .5); g.fillRect(xp, level + 6, w, POOL - 6); for (let i = 0; i < w / 12; i++) { const x = xp + i * 12, d = t - NUM, far = Math.abs(x - hit), ring = d > 0 ? 46 * Math.exp(-(((far - d * 420) / 70) ** 2)) * Math.exp(-d * 2.2) : 0, h = 5 + 3 * Math.sin(i * .9 + t * 5) + 9 * (1 - calm) * (d > 0) * Math.abs(Math.sin(i * 1.7 + t * 9)) + ring; g.fillStyle = rgba('#2f7dff', .55); g.fillRect(x, level + 6 - h, 12.3, h); g.fillStyle = i % 3 ? '#8fd0ff' : '#e8f6ff'; g.fillRect(x, level + 4 - h, 12.3, 4); }
    g.fillStyle = '#4053c4'; g.fillRect(xp - 12, level - 8, 12, POOL + 8); g.fillRect(END, level - 14, 12, POOL + 14); g.fillStyle = '#6f80ec'; g.fillRect(xp - 14, level - 12, 16, 6); g.fillRect(END - 2, level - 18, 16, 6);
  };
  /** the water that goes up: big when the train comes down into it, small again for every car after the first */
  const spray = (g, t) => { const drop = (i, x, at, n, v, sz, life) => { const d = t - at; if (d <= 0 || d > life) return; for (let k = 0; k < n; k++) { const a = hash(i, k, 1), side = k % 2 ? 1 : -1, vx = side * (24 + 340 * a) + 90 * side * hash(i, k, 6), vy = v * (.3 + .75 * hash(i, k, 2) ** .8) * (1 - .4 * a), px = x + vx * d, py = level - vy * d + 1150 * d * d; if (py > level + 4) continue; const s = sz * (.6 + .8 * hash(i, k, 3)); g.fillStyle = ['#ffffff', '#bfe6ff', '#6cc0ff', '#4f9bff'][k % 4]; g.globalAlpha = 1 - P(d, life * .7, life); g.fillRect(px - s / 2, py - s / 2, s, s); } g.globalAlpha = 1; }; drop(0, HIT(), NUM, 260, 1240, 11, 1.7); for (let i = 1; i < N; i++) { const at = NUM + i * .055; drop(i, HIT() + i * 6, at, 18, 560, 8, 1); } };
  const SUN = edge >= 5 && edge < 17, AWAY = LANG === 'en', UNDER = AWAY && x1 > 1672;
  // the moon comes up beside the line. The English line is longer: there it keeps to the right of it, and under it where the number is so long that nothing is free beside it
  const MX = through([1.7, 3.2, 4, 5, 7], lay([1010, 890, 890, 890, 890], AWAY ? [1760, 1660, 1748, 1752, 1752] : [1760, 1500, 1560, 1748, 1748])), MY = through([1.7, 3.2, 4, 5, 7], lay([1480, 850, 850, 850, 850], UNDER ? [980, 540, 420, 400, 400] : [980, 470, 330, 188, 188]));      // in portrait: up from behind the track, to where the sky is free over the pool
  const claims = [{ say: str, is: all != null ? 'time.hours_all' : 'time.hours' }];
  return {
    id: 'hours', peak: 5.2, enters: ['along'], leaves: ['along', 'up', 'back'], y: 0, in: { crew: crew(0, 9), item: null }, out: d => ({ crew: crew(d, d), item: null }), claims, own: (t, d) => ({ lead: crew(clamp(t, 0, d), d).lead }),
    view: t => { const c = cam(clamp(t, 0, 7)); return { x: gone(clamp(t, 0, 7)), y: FL - (c.y + FL * c.z) }; },
    draw(g, t, d, own) {
      const moon = () => { const mx = MX(t), my = MY(t); glow(g, mx, my, 210, WARM, .26); g.fillStyle = '#fff3cf'; for (let j = -7; j < 7; j++) for (let i = -7; i < 7; i++) if (Math.hypot(i + .5, j + .5) < 7.1 && (SUN || Math.hypot(i + 3.6, j + 2.4) > 6.3)) g.fillRect(mx + i * 9, my + j * 9, 9.4, 9.4); };
      const c = cam(clamp(t, 0, d)), a = Math.max(-13, Math.floor((-60 - c.x) / c.z / DX - X0 / DX) - 1), b = Math.min(44, Math.ceil((W + 60 - c.x) / c.z / DX - X0 / DX) + 1), tt = Math.max(0, t); if (!WIDE && t > 1.7) moon();
      g.save(); g.translate(c.x, c.y); g.scale(c.z, c.z);
      if (b > 19) water(g, t, true); const last = Math.min(b, Math.floor((END - X0) / DX)); frame(g, a, last); for (let k = a; k <= last; k++) post(g, k, t);
      for (const [h, k] of [[12, 0], [18, 0], [0, 0], [6, 0]]) { const u = (h - H0 + 24) % 24, s = P(t, 4.3, 4.7); if (s > 0 && (WIDE || u > 1)) { g.fillStyle = rgba('#8d97d8', .8 * s); g.fillRect(X(u) - 2, FL + 4, 4, 16); glance(g, oclock(h), X(u), FL + 68, 44, { align: 'center', alpha: .72 * s }); } }
      rail(g, Math.max(a, -13), Math.min(b, (END - X0) / DX), t);
      for (let i = N - 1; i >= 0; i--) cart(g, i, tt, false); g.restore();
      if (own) for (let i = N - 1; i >= 0; i--) { const p = on(c, rider(i, t, d)); act(g, agent, p, t, i * 5 + 1); }
      g.save(); g.translate(c.x, c.y); g.scale(c.z, c.z); for (let i = N - 1; i >= 0; i--) cart(g, i, tt, true); if (b > 19) { water(g, t, false); spray(g, t); }
      g.restore();
      // the number stands in its own dark, whatever goes past behind it
      const al = P(t, -.3, -.05), veil = 1 - P(t, 4.72, 4.98); if (veil > 0) { const v = g.createLinearGradient(0, 0, 0, lay(860, 400)); v.addColorStop(0, rgba('#070b22', .92 * veil * al)); v.addColorStop(lay(.8, .66), rgba('#070b22', lay(.86, .7) * veil * al)); v.addColorStop(1, rgba('#070b22', 0)); g.fillStyle = v; g.fillRect(-W, 0, W * 3, lay(860, 400)); }
      if (!WIDE) tell(g, t, NUM, str, T.coding, { from: -.3, off: d + .45, alpha: al, now: fmtInt(sofar(t)), count: now => counted(+now, UNIT), kick: clamp(940 / (numGrid(str, 30).cols * tallUp(str) / 30) - 1, .06, .18) });
      else if (al > 0) { glance(g, TOPIC, x0, 264, PX, { alpha: al }); const now = t < NUM ? fmtInt(sofar(t)) : str; glance(g, counted(+now, UNIT), xn + numGrid(now, 30).cols * 6 + 26, 264, PX, { alpha: al }); land(g, Math.max(t, NUM), NUM, now, '', xn, 84, 180, { row, kick: t < NUM ? 0 : .18, alpha: al }); }
      if (WIDE && t > 1.7) moon();
      const hr = P(t, .02, .15) * (1 - P(t, 4.1, 4.3)); if (hr > 0) { const v = g.createLinearGradient(0, FL - 20, 0, FL + 180); v.addColorStop(0, rgba('#070b22', 0)); v.addColorStop(.4, rgba('#070b22', .8 * hr)); v.addColorStop(1, rgba('#070b22', lay(.97, .9) * hr)); g.fillStyle = v; g.fillRect(-W, FL - 20, W * 3, lay(H, 300)); glance(g, oclock(hourOf(Math.min(23, WAY(tt) + .5))), CX, FL + 84, 60, { align: 'center', alpha: hr }); }
      return { bloom: .5, flash: t >= NUM ? .3 * Math.exp(-(t - NUM) * 12) : 0, flashColor: '#6cc0ff' };
    },
    sfx(s, t0, d) {
      for (let i = 0; i < N; i++) s.pop(t0 + i * .014, 69 + [0, 3, 5, 7, 10, 12, 15, 17][i], .35, (i / N - .5)); s.stamp(t0, .6);
      for (let k = 0; k < 12; k++) { s.tick(t0 + k * S16, .7 + .03 * k, k % 2 === 0); s.key(t0 + k * S16 + .004, .5, 0, 50 + k); }
      for (let k = 0; k < 24; k++) { const q = hod[hourOf(k)] / top; if (lit(k) < NUM - .01) s.pluck(t0 + lit(k), PENTA[Math.round(q * 8)] + 12, .85 + .015 * k, .18, (k - 11) / 16); }
      swoop(s, t0 + 3.2, t0 + NUM, 1); s.whoosh(t0 + 3.35, .8, 1, true); splash(s, t0 + NUM, 1); s.stamp(t0 + NUM, 1.1); s.impact(t0 + NUM, .9); s.sparkle(t0 + NUM + .05, .5, 81);
      JOY.forEach((b, i) => { for (let k = 0; k < 5; k++) for (const q of [-1, 1]) s.pluck(t0 + b + k * .026, [69, 72, 76, 81, 84][k] + (i > 1 ? 12 : 0), .2 + .03 * i, .14, q * (.15 + .18 * k), 0); });
    },
  };
}
