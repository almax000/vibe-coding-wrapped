// A pinball machine: tool calls for each prompt. The lead types a line; it curls up into a ball, and the plunger sends it in among the agents. Whoever it hits lights up and knocks it on to the next one, quicker and quicker.
// It nearly gets away between the flippers; the lead leaps at the button, and it goes straight up into the big lamp. It touches exactly as many things as the number says, the flippers and the lamp among them.
import { WIDE, W, lay, PAL, E, P, TAU, clamp, lerp, hash, mix, rgba, glow, fmtInt, numGrid } from '/engine/index.js';
import { T, counted } from '../words.js';
import { FL, S16, act, around, bump, glance, land, sparks, squash, tell, thud } from '../base.js';
import { stab } from '../sounds.js';

const Y = FL + 6, PX = 88, RIM = 22, B = 25, R = lay(60, 64);                                  // B: half of the ball, R: of a bumper
const BOX = { x0: lay(48, 250), x1: lay(770, 1330), y0: lay(820, 400), y1: FL - 56 }, IN = { x0: BOX.x0 + RIM, x1: BOX.x1 - RIM - 72, y0: BOX.y0 + RIM, y1: BOX.y1 - RIM }, LANE = BOX.x1 - RIM - 32, MID = (IN.x0 + IN.x1) / 2, REST = IN.y1 - 62;
const LAMP = { x: MID, y: BOX.y0 - 6, r: lay(64, 58), h: 46 }, FL2 = { x: lay(158, 168), y: lay(1236, 742), len: lay(114, 120) }, BTN = { x: BOX.x1, y: FL - 176 }, LEAD = { x: lay(926, 1532), w: lay(212, 246) };
// three on the left, three on the right. The ball goes from side to side, so that it can be followed
const SPOTS = [[1, 0], [-1, 1], [1, 2], [-1, 0], [1, 1], [-1, 2]].map(([s, k]) => ({ x: MID + s * lay([207, 114, 219], [382, 204, 382])[k], y: lay([912, 1034, 1146], [492, 574, 650])[k] }));
// when the first few come: on the beat, then in between, then twice as often. With more of them than that the rest is worked out
const SLOTS = [1.5, 2, 2.5, 3, 2.75, 2.25, 2.875, 2.625, 1.75, 2.375, 2.125, 1.875, 1.625], LAST = 3, SAVE = 3.5, NUM = 4, MOST = 420, PENTA = [57, 60, 62, 64, 67, 69, 72, 74, 76, 79, 81, 84];

const disc = (g, x, y, q, c, s = 6, f = 1) => { const n = Math.ceil(q / s), m = Math.ceil(q * f / s); g.fillStyle = c; for (let j = -m; j < m; j++) { let w = 0; while (w < n && (w + .5) ** 2 + ((j + .5) / f) ** 2 < (q / s) ** 2) w++; if (w) g.fillRect(x - w * s, y + j * s, w * 2 * s, s + .5); } };
/** to the nearest whole number, and from the middle between two to the even one: as the line under the title has it */
const whole = v => { const f = Math.floor(v), q = v - f; return q > .5 || (q === .5 && f % 2) ? f + 1 : f; };
/** a way through points, by how much of it is done */
const along = pts => { const L = [0]; for (let i = 1; i < pts.length; i++) L.push(L[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1])); return u => { const v = clamp(u) * L.at(-1); let i = 1; while (i < L.length - 1 && L[i] < v) i++; const q = (v - L[i - 1]) / (L[i] - L[i - 1] || 1); return [lerp(pts[i - 1][0], pts[i][0], q), lerp(pts[i - 1][1], pts[i][1], q)]; }; };

/** every touch, in order: { t, b, x, y }. b: which bumper, -1 the flippers, -2 the lamp */
function touches(N) {
  const all = N - 2, m = Math.min(all, MOST); let at;
  if (m < 4) at = [2, 2.5, 3].slice(3 - m); else if (m <= SLOTS.length) at = SLOTS.slice(0, m).sort((a, b) => a - b);
  else { let lo = .01, hi = 9; const f = k => 3.2 / k * (Math.exp(k * (LAST - 1.5)) - 1); for (let i = 0; i < 40; i++) { const k = (lo + hi) / 2; if (f(k) < m - 1) lo = k; else hi = k; } at = Array.from({ length: m }, (_, i) => Math.min(LAST, 1.5 + Math.log(1 + i * lo / 3.2) / lo)); }
  const who = []; for (let i = 0; i < m; i++) { if (i < 13) { who.push(i % 6); continue; } let b = Math.floor(hash(i, 5) * 6); while (b === who[i - 1] || (b % 2 === who[i - 1] % 2 && hash(i, 6) > .3)) b = (b + 1) % 6; who.push(b); }
  // where on its rim a bumper is touched: on the side that looks to where the ball comes from and to where it goes
  const c = i => (i < 0 ? { x: IN.x1 - 30, y: IN.y0 } : i >= m ? { x: MID, y: FL2.y } : SPOTS[who[i]]), H = who.map((b, i) => { const s = SPOTS[b], n = q => { const l = Math.hypot(q.x - s.x, q.y - s.y) || 1; return [(q.x - s.x) / l, (q.y - s.y) / l]; }, [a, e] = [n(c(i - 1)), n(c(i + 1))]; let vx = a[0] + e[0], vy = a[1] + e[1]; if (Math.hypot(vx, vy) < .3) { vx = -a[1]; vy = a[0]; } const l = Math.hypot(vx, vy); return { t: at[i], b, x: s.x + vx / l * (R + B), y: s.y + vy / l * (R + B), n: Math.max(i + 1, Math.floor((i + 1) / m * all)) }; });
  return [...H, { t: SAVE, b: -1, x: MID, y: FL2.y + 22, n: N - 1 }, { t: NUM, b: -2, x: LAMP.x, y: LAMP.y + LAMP.r + B - 6, n: N }];
}

export function said(ctx) {
  const { D, agent, agents, lead } = ctx, raw = D.together?.per_prompt?.tool_calls; if (!(raw >= 5)) return null;
  const N = whole(raw), str = fmtInt(N), H = touches(N), GO = H[0].t - .5, CURL = GO - .5, IN_LANE = GO - .2, sum = agents.reduce((a, q) => a + (q.share || 0), 0) || 1;
  const who = k => { let v = ((k * .618034 + .11) % 1) * sum; for (const a of agents) if ((v -= a.share || 0) <= 0) return a.color; return lead.color; }, COL = SPOTS.map((_, k) => (agents.length > 1 ? who(k) : lead.color)), RING = agents.length > 1 ? COL : [PAL.sky, PAL.gold, PAL.mint, PAL.pink, PAL.violet, PAL.lime], hue = b => (b >= 0 ? RING[b] : PAL.gold);       // with only one agent there, it is the rings that have colours
  const SAY = { x: LEAD.x + lay(-14, 0), y: Y - LEAD.w * .74 - lay(128, 140), w: lay(286, 320), h: 88 }, UP = along([[LANE, REST], [LANE, IN.y0 + 74], [LANE - 12, IN.y0 + 44], [LANE - 36, IN.y0 + 26], [LANE - 72, IN.y0 + 24], [H[0].x + 26, H[0].y - 26], [H[0].x, H[0].y]]);
  /** the touch that came last, or -1 */
  const now = t => { let a = 0, b = H.length; while (a < b) { const m = (a + b) >> 1; if (H[m].t <= t) a = m + 1; else b = m; } return a - 1; };
  const pull = t => (t < GO ? P(t, CURL + .06, GO - .06, E.io3) : 0), tip = t => REST + 34 * pull(t);
  /** where the ball is between touch i and the next one. Between two bumpers it falls a little; the longer it takes, the more */
  const fly = (i, t) => {
    const a = H[i], z = H[i + 1], u = (t - a.t) / (z.t - a.t); if (z.b === -2) return [lerp(a.x, z.x, u), lerp(a.y, z.y, .45 * u + .55 * E.out2(u))];
    if (z.b === -1) return [lerp(a.x, z.x, E.out2(u)), lerp(a.y, z.y, u * u) - 70 * bump(Math.min(1, u * 1.3))]; const dt = z.t - a.t; return [lerp(a.x, z.x, u), lerp(a.y, z.y, u) - Math.min(84, 300 * dt * dt) * bump(u)];
  };
  const ball = t => {
    if (t < CURL) return null; if (t < IN_LANE) { const u = P(t, CURL + .06, IN_LANE); return [lerp(SAY.x, LANE, u), lerp(SAY.y, tip(t), u * u) - 120 * bump(u)]; } if (t < GO) return [LANE, tip(t)]; const i = now(t); if (i < 0) return UP(E.out2(P(t, GO, H[0].t)) * .7 + .3 * P(t, GO, H[0].t));
    if (i < H.length - 1) return fly(i, t); return [LAMP.x, lerp(H[i].y, LAMP.y - LAMP.h * .42, P(t, NUM, NUM + .08))];
  };
  /** how much is going on, 0..1 */
  const heat = t => (t < H[0].t || t > SAVE ? 0 : clamp((now(t) - now(t - .15)) / 8) * (t < LAST ? 1 : Math.exp(-(t - LAST) * 9)));
  const hot = H.reduce((m, h) => { (m[h.b] ||= []).push(h.t); return m; }, {}), lit = (b, t) => { const l = hot[b]?.findLast(h => h <= t); return l == null ? 0 : Math.exp(-(t - l) * 7); };
  const beat = t => Math.exp(-((t - NUM) % .5) * 7) * (t >= NUM), hopAt = (t, d) => { const k = Math.floor((t - NUM) / .5); return t < NUM || NUM + k * .5 + .5 > d - .04 ? 0 : (k ? 62 : 132) * bump(((t - NUM) % .5) / .46); };
  const pose = (t, d) => {
    const p = { x: LEAD.x, y: Y, w: LEAD.w, color: lead.color, state: 'happy', look: [.8, 0], glow: .5, rot: 0 }; if (t < 0) return p; const at = ball(t);
    if (t < CURL) { p.look = [-.3, -1]; squash(p, .05 * thud((t % (CURL / 4)), 0)); } else if (t < NUM) { p.look = [clamp((at[0] - p.x) / 300, -1, 1), clamp((at[1] - p.y + 90) / 220, -1, 1)]; }
    const v = pull(t); p.rot = .15 * v - .1 * bump(P(t, GO, GO + .3)); squash(p, .1 * v);
    if (t > GO && t < LAST) { const f = heat(t); p.y -= 16 * Math.abs(Math.sin(t * TAU)) * P(t, GO, GO + .3); p.x += 5 * f * Math.sin(t * 61); p.rot += .07 * Math.sin(t * TAU) * P(t, GO + .2, GO + .5) * (1 - P(t, LAST - .2, LAST)); }
    if (t > LAST && t < NUM) { p.state = 'wow'; const a = P(t, LAST + .16, SAVE); if (t < SAVE) { p.y -= 150 * bump(a); p.x -= 40 * E.in2(a); p.rot = .16 * bump(a) - .12 * a; } else { const b = P(t, SAVE + .12, SAVE + .4, E.io3); p.x -= 40 * (1 - b); p.rot = -.12 * (1 - b); squash(p, .18 * thud(t, SAVE)); } }
    if (t >= NUM) { const h = hopAt(t, d), q = (t - NUM) % .5, end = P(t, d - .4, d); p.y -= h; p.look = [lerp(-.6, .9, end), lerp(-.9, 0, end)]; if (h || q < .1) squash(p, .12 * thud(q, 0) * (t > NUM + .4) * (1 - end)); }
    return p;
  };
  // the lamps along the edge: from the middle below up on both sides, until they meet under the big one
  const EDGE = (() => { const o = [], cy = BOX.y1 - RIM / 2, ty = BOX.y0 + RIM / 2, rx = BOX.x1 - RIM / 2, lx = BOX.x0 + RIM / 2, path = [along([[MID, cy], [rx, cy], [rx, ty], [LAMP.x + LAMP.r + 16, ty]]), along([[MID, cy], [lx, cy], [lx, ty], [LAMP.x - LAMP.r - 16, ty]])], n = lay(26, 32); for (let i = 0; i < n; i++) for (const f of path) o.push([...f((i + .5) / n), (i + .5) / n, i]); return o; })();

  const field = (g, t) => {
    const i = now(t), won = t >= NUM, f = heat(t), flash = won ? beat(t) * (t < NUM + .5 ? 1 : .5) : 0;
    // legs, box, floor of the field
    for (const x of [BOX.x0 + 46, BOX.x1 - 160]) { g.fillStyle = '#3d2f9e'; g.fillRect(x, BOX.y1 - 4, 40, FL - BOX.y1 + 4); g.fillStyle = '#6a55e0'; g.fillRect(x, BOX.y1 - 4, 8, FL - BOX.y1 + 4); }
    g.fillStyle = '#6a55e0'; g.fillRect(BOX.x0, BOX.y0, BOX.x1 - BOX.x0, BOX.y1 - BOX.y0); g.fillStyle = '#3d2f9e'; g.fillRect(BOX.x0 + 6, BOX.y0 + 6, BOX.x1 - BOX.x0 - 6, BOX.y1 - BOX.y0 - 6);
    g.fillStyle = mix(mix('#0c0e36', '#2a1c6e', f), '#5a3fd0', .7 * flash); g.fillRect(IN.x0, IN.y0, BOX.x1 - RIM - IN.x0, IN.y1 - IN.y0);
    g.fillStyle = rgba('#8d7bff', .09 + .1 * f); for (let y = IN.y0 + 14, k = 0; y < IN.y1 - 6; y += 30, k++) for (let x = IN.x0 + 14 + 15 * (k % 2); x < IN.x1 - 6; x += 30) g.fillRect(x, y, 6, 6);
    // arrows that point at the lamp: they come on when it is time for it
    for (let k = 0; k < 4; k++) { const y = lay(1184, 676) - k * lay(66, 54), on = t > SAVE && t < NUM ? P(t, SAVE + k * .09, SAVE + k * .09 + .03) : won ? ((k + Math.floor(t * 8)) % 4 === 0 ? 1 : .35) : .12 + .1 * ((k + Math.floor(t * 4)) % 4 === 0); g.fillStyle = mix('#1b1a5c', PAL.gold, on); for (let j = 0; j < 4; j++) for (const s of [-1, 1]) g.fillRect(MID + s * (4 + j * 10) - 5, y + j * 9, 10, 12); }
    // the lane, its spring and the plunger
    g.fillStyle = '#3d2f9e'; g.fillRect(IN.x1, IN.y0 + 104, 10, IN.y1 - IN.y0 - 104); g.fillStyle = '#6a55e0'; g.fillRect(IN.x1, IN.y0 + 104, 4, IN.y1 - IN.y0 - 104);
    const kick = t >= GO ? -14 * Math.exp(-(t - GO) * 14) : 0, ty = tip(t) + B + 4 + kick; g.fillStyle = PAL.paper; g.fillRect(LANE - 20, ty, 40, 8); g.fillStyle = '#97a1d8'; const gap = (IN.y1 - ty - 8) / 4; for (let k = 0; k < 4; k++) g.fillRect(LANE - (k % 2 ? 9 : 15), ty + 8 + gap * (k + .3), k % 2 ? 18 : 30, Math.max(3, gap * .4));
    g.fillStyle = '#97a1d8'; g.fillRect(LANE - 5, BOX.y1 - 4, 10, 22 + 34 * pull(t)); g.fillStyle = '#c23b63'; g.fillRect(LANE - 24, BOX.y1 + 12 + 34 * pull(t), 48, 22); g.fillStyle = PAL.pink; g.fillRect(LANE - 24, BOX.y1 + 12 + 34 * pull(t), 48, 14);
    // what leads down to the flippers
    for (const s of [-1, 1]) { const w0 = s < 0 ? IN.x0 : IN.x1, px = MID + s * (FL2.x + 8), n = Math.ceil(Math.abs(px - w0) / 10); for (let k = 0; k < n; k++) { const u = k / n, x = lerp(w0, px, u), y = FL2.y - 40 + 46 * u; g.fillStyle = '#3d2f9e'; g.fillRect(s < 0 ? x : x - 10, y, 10.5, IN.y1 - y); g.fillStyle = PAL.mint; g.fillRect(s < 0 ? x : x - 10, y, 10.5, 7); } }
  };
  const flippers = (g, t) => { const up = t < SAVE - .03 ? 0 : t < SAVE ? (t - SAVE + .03) / .03 : 1 - P(t, SAVE + .16, SAVE + .3), a = lerp(.4, -.46, up); for (const s of [-1, 1]) { g.save(); g.translate(MID + s * FL2.x, FL2.y); g.scale(-s, 1); g.rotate(a); g.fillStyle = '#a32d5c'; g.fillRect(-14, -10, FL2.len + 14, 26); g.fillStyle = PAL.pink; g.fillRect(-14, -14, FL2.len + 14, 22); g.fillStyle = '#ffd0e4'; g.fillRect(-14, -14, FL2.len + 14, 5); g.fillStyle = PAL.paper; g.fillRect(-7, -8, 14, 14); g.restore(); } };
  const bumpers = (g, t, at) => SPOTS.forEach((s, b) => {
    const won = t >= NUM, v = won ? Math.max(lit(b, t), beat(t) * (t < NUM + .5 || (b % 2 === Math.floor((t - NUM) * 2) % 2) ? 1 : .35)) : lit(b, t), c = RING[b], k = 1 + .16 * v, down = t > LAST && t < NUM; if (v > .04) glow(g, s.x, s.y, R * 2.5, c, .75 * v);
    disc(g, s.x, s.y, R * k, mix(mix(c, PAL.night, .55), '#ffffff', .75 * v)); disc(g, s.x, s.y, (R - 9) * k, mix('#15134a', c, .34 * v)); const w = R * 1.36, last = hot[b]?.findLast(h => h <= t) ?? -9;
    const p = { x: s.x, y: s.y + w * .38, w, color: COL[b], glow: .2, state: down ? 'wow' : v > .25 || won ? 'happy' : 'idle', look: at ? [clamp((at[0] - s.x) / 160, -1, 1), clamp((at[1] - s.y) / 160, -1, 1)] : [.6, .6] }; squash(p, .26 * thud(t, last, 13, 26) + (won ? .12 * beat(t) : 0)); if (won) { const u = ((t - NUM + .25 * (b % 2)) % .5) / .5; p.y -= 13 * bump(u); p.arms = [[1, .5, 1.02, true], [-1, -.5, 1.02, true]]; } act(g, agent, p, t, 20 + b);
  });
  const lamp = (g, t) => {
    const won = t >= NUM, v = won ? .55 + .45 * beat(t) : 0, { x, y, r, h } = LAMP, f = h / r, k = 1 + (won ? .22 * Math.exp(-(t - NUM) * 6) * Math.cos((t - NUM) * 24) : 0);
    // flat, and what shines around it too: the words stand right above. The dots come out when the machine is down again
    if (won) { glow(g, x, y + 30, lay(300, 280), PAL.gold, .5 * v); const turn = Math.floor(t * 8) * TAU / 48, out = E.out3(P(t, NUM + .14, NUM + .4)); for (let i = 0; i < 12 && out > 0; i++) { const a = i * TAU / 12 + turn; for (let q = 0; q < 3; q++) { const z = 13 - 2.5 * q; g.fillStyle = rgba(i % 2 ? PAL.gold : PAL.pink, (1 - q * .2) * v * out); g.fillRect(x + Math.cos(a) * (r + (30 + q * 28) * out) - z / 2, y + Math.sin(a) * (h + (15 + q * 13) * out) - z / 2, z, z); } } }
    g.fillStyle = '#6a55e0'; g.fillRect(x - r - 14, BOX.y0 - 8, r * 2 + 28, 34); disc(g, x, y, r * k, won ? '#d98a1e' : '#6b4a1c', 6, f); disc(g, x, y, (r - 8) * k, won ? mix(PAL.gold, '#ffffff', .5 * beat(t)) : '#3f2f3e', 6, f); if (!won) { g.fillStyle = '#8a6a3a'; g.fillRect(x - r * .5, y - h * .6, 18, 8); g.fillRect(x - r * .62, y - h * .42, 8, 14); }
  };
  /** the ball: a light with the sign of the command line on it */
  const bead = (g, [x, y], t, k = 1) => { glow(g, x, y, 92, PAL.paper, .5); disc(g, x, y, B * k, PAL.paper, 5); g.save(); g.translate(x, y); g.rotate(Math.floor(t * 12) * TAU / 4); g.fillStyle = PAL.night; for (const [i, j] of [[-2, -2], [-1, -1], [0, 0], [-1, 1], [-2, 2], [1, 2], [2, 2]]) g.fillRect(i * 6 - 2, j * 6 - 3, 6.4, 6.4); g.restore(); };
  /** the way it has just come, in the colour of whoever sent it there */
  const wake = (g, t) => {
    if (t < GO || t > NUM + .2) return; const f = heat(t), len = lerp(.2, .1, f), step = lerp(15, 21, f); let left = 900;
    for (let i = Math.min(now(t), H.length - 2); i >= -1 && left > 0; i--) {
      const a = i < 0 ? GO : H[i].t, b = i < 0 ? H[0].t : H[i + 1].t; if (b < t - len) break; const p = q => (i < 0 ? ball(q) : fly(i, q)), [x0, y0] = p(a), [x1, y1] = p(b - 1e-6), n = Math.max(2, Math.ceil((i < 0 ? 900 : Math.hypot(x1 - x0, y1 - y0)) / step)); g.fillStyle = i < 0 ? PAL.paper : hue(H[i].b);
      for (let k = n; k >= 0; k--) { const q = lerp(a, b, k / n); if (q > t || q < t - len || left-- <= 0) continue; const v = 1 - (t - q) / len, [x, y] = p(q), z = 5 + 11 * v; g.globalAlpha = .9 * v; g.fillRect(x - z / 2, y - z / 2, z, z); }
    } g.globalAlpha = 1;
  };

  return {
    id: 'said', peak: 4.15, enters: ['along'], leaves: ['along', 'up'], y: 0, in: { crew: { lead: pose(0, 6) }, item: null }, out: d => ({ crew: { lead: { ...pose(d, d), rot: 0 } }, item: null }), claims: [{ say: str, is: 'together.per_prompt.tool_calls' }],
    own: (t, d) => ({ lead: pose(clamp(t, 0, d), d), item: null }),
    draw(g, t, d, own) {
      const i = now(t), h = H[i], f = heat(t), won = t >= NUM, at = ball(t), jolt = (a, v, k = 10) => (t < a ? 0 : v * Math.exp(-(t - a) * k) * Math.sin((t - a) * 64)), n = h?.n ?? 0;
      const up = won ? lay(46, 30) * bump(P(t, NUM, NUM + .3)) : 0, shake = (h && t < LAST + .3 ? jolt(h.t, 5) : 0) + 6 * f * Math.sin(t * 83) + jolt(SAVE, 16) + jolt(NUM + .3, 12);
      g.save(); g.translate(shake * .7, -up + shake * .5); g.translate(MID, FL); g.rotate(.012 * f * Math.sin(t * 47) - .02 * Math.exp(-Math.max(0, t - SAVE) * 9) * (t >= SAVE)); g.translate(-MID, -FL);
      const far = P(t, -.6, -.1); glow(g, MID, (BOX.y0 + BOX.y1) / 2, lay(620, 860), won ? PAL.gold : '#7a5cff', (won ? .12 + .16 * beat(t) : .22 + .25 * f) * far); lamp(g, t); field(g, t);
      for (const [x, y, u, k] of EDGE) { const c = k % 2 ? PAL.gold : PAL.pink, on = won ? (k + Math.floor(t * 12)) % 3 !== 0 || beat(t) > .5 : i >= 0 ? u <= n / N : (k + Math.floor(t * 4)) % 5 === 0; if (on) glow(g, x, y, 34, c, t > LAST + .1 && t < SAVE ? .16 : .5); g.fillStyle = on ? mix(c, '#ffffff', .25) : '#241a66'; g.fillRect(x - 6, y - 6, 12, 12); }
      g.fillStyle = '#c23b63'; const press = t > SAVE - .02 ? Math.exp(-Math.max(0, t - SAVE) * 8) : 0; g.fillRect(BTN.x, BTN.y - 20, 18 - 12 * press, 40); g.fillStyle = PAL.pink; g.fillRect(BTN.x, BTN.y - 20, 18 - 12 * press, 28);
      bumpers(g, t, at); wake(g, t); flippers(g, t); if (at && t >= IN_LANE) bead(g, at, won ? 0 : t, 1 - .16 * P(t, NUM, NUM + .08));
      for (let k = Math.max(0, i - 7); k <= i; k++) if (H[k].b >= 0) sparks(g, H[k].x, H[k].y, t - H[k].t, .32, 10, 92, 92, k % 2 ? PAL.gold : hue(H[k].b), 13); sparks(g, MID, FL2.y + 10, t - SAVE, .4, 18, 210, 150, PAL.gold, 15, 0, Math.PI); for (const [a, b, q] of [[0, Math.PI, 0], [Math.PI, TAU, 1]]) { sparks(g, LAMP.x, LAMP.y, t - NUM, .8, 20, lay(470, 760), q ? lay(330, 360) : 56, PAL.gold, 20, a, b); sparks(g, LAMP.x, LAMP.y, t - NUM - .06, .7, 12, lay(330, 520), q ? lay(230, 250) : 40, PAL.pink, 16, a, b); }
      g.restore();
      if (own) {
        const p = pose(t, d), knob = [LANE + 6, BOX.y1 + 22 + 34 * pull(t)], wave = (a, b) => [[1, .62, a, true], [-1, -.62, b, true]];
        p.arms = t < CURL ? wave(.95 + .06 * Math.sin(t * 25), .6) : t < GO + .05 ? [[1, .62, .5, true], [-1, ...knob]] : t < LAST + .16 ? [[1, .62, .62 + .3 * Math.abs(Math.sin(t * TAU)), true], [-1, BTN.x + 22, BTN.y + 30]] : t < SAVE - .06 ? wave(1.15, 1.15) : t < SAVE + .14 ? [[1, .6, .9, true], [-1, BTN.x + 10, BTN.y]] : t < NUM ? wave(.8, .8) : t < d - .3 ? wave(1.08, 1.08) : wave(lerp(1.08, .7, P(t, d - .3, d)), lerp(1.08, .7, P(t, d - .3, d))); act(g, agent, p, t, 1);
        // what is typed, and how it becomes a ball
        if (t >= 0 && t < CURL + .08) { const open = E.outBack(P(t, 0, .1)), shut = 1 - P(t, CURL, CURL + .08, E.in2), k = Math.min(3, Math.floor(t / (CURL / 4))), len = lay([38, 22, 50, 28], [46, 28, 58, 36]); g.save(); g.translate(SAY.x, SAY.y); g.scale(open * (.14 + .86 * shut), open * (.5 + .5 * shut)); glow(g, 0, 0, 200, lead.color, .35); g.fillStyle = PAL.paper; g.fillRect(-SAY.w / 2 - 6, -SAY.h / 2, SAY.w + 12, SAY.h); g.fillRect(-SAY.w / 2, -SAY.h / 2 - 6, SAY.w, SAY.h + 12); g.fillRect(-10, SAY.h / 2 + 6, 20, 8); g.fillRect(-5, SAY.h / 2 + 14, 10, 8); g.fillStyle = '#10143f'; g.fillRect(-SAY.w / 2, -SAY.h / 2, SAY.w, SAY.h);
          g.fillStyle = lead.color; for (const [a, b] of [[0, -2], [1, -1], [2, 0], [1, 1], [0, 2]]) g.fillRect(-SAY.w / 2 + 20 + a * 8, b * 8 - 4, 8.4, 8.4); let x = -SAY.w / 2 + 58; g.fillStyle = '#c9d0f5'; for (let q = 0; q <= k; q++) { g.fillRect(x, -10, len[q], 20); x += len[q] + 12; } g.fillStyle = PAL.paper; g.fillRect(x, -20, 18, 40); g.restore(); }
      }
      if (at && t < IN_LANE) bead(g, at, t, .5 + .5 * P(t, CURL, CURL + .1));
      // the number: it counts what one sees
      const FROM = H[0].t; if (!WIDE) tell(g, t, NUM, str, T.said, { from: FROM, now: fmtInt(Math.max(1, n)), count: q => counted(+q.replace(/,/g, ''), T.said[1]), off: d + .35 });
      else if (t >= FROM) { const { x0, xn, row } = around(T.said, str, PX), s = won ? str : fmtInt(Math.max(1, n)); if (T.said[0]) glance(g, T.said[0], x0, 264, PX); glance(g, counted(won ? N : n, T.said[1]), xn + numGrid(s, 30).cols * 6 + 26, 264, PX); land(g, Math.max(t, NUM), NUM, s, '', xn, 84, 180, { row: won ? row : null, kick: won ? .24 : 0 }); }
      return { bloom: .5 + .15 * f, flash: won ? .26 * Math.exp(-(t - NUM) * 9) : t >= SAVE ? .1 * Math.exp(-(t - SAVE) * 12) : 0, flashColor: PAL.gold };
    },
    sfx(s, t0) {
      for (let k = 0; k < 4; k++) s.key(t0 + k * CURL / 4, 1.5, .3, k); s.pop(t0 + CURL, 72, .7, .3); s.tick(t0 + IN_LANE, .8); s.whoosh(t0 + CURL + .06, .36, .3, true); s.stamp(t0 + GO, .8); s.whoosh(t0 + GO, .5, .7, true); s.pluck(t0 + GO, 57, .7, .2, .2);
      // one note for a touch, higher and higher; where they come too thick for that, one for every thirty-second
      const m = H.length - 2; let was = -9; H.slice(0, m).forEach((h, i) => { if (h.t - was < S16 / 2 - 1e-3) return; const thin = h.t - was > .11; was = h.t; const u = m > 1 ? i / (m - 1) : 1, note = PENTA[Math.round(u * (PENTA.length - 3))] + (i % 2 && !thin ? 12 : 0), pan = SPOTS[h.b].x > MID ? .35 : -.35; s.pop(t0 + h.t, note + 12, thin ? .8 : .42, pan); s.pluck(t0 + h.t, note, thin ? .85 : .4, .16, pan); if (thin) s.stamp(t0 + h.t, .45); else s.tick(t0 + h.t, .5, true); });
      s.whoosh(t0 + LAST + .1, .4, .45, false); s.stamp(t0 + SAVE, 1.2); s.impact(t0 + SAVE, .7); s.whoosh(t0 + SAVE, .5, .8, true); [0, 1, 2, 3].forEach(k => s.pluck(t0 + SAVE + k * S16, [64, 67, 69, 72][k], .7, .14, 0));
      s.impact(t0 + NUM, 1); s.crash(t0 + NUM, .5, 1.5); s.stamp(t0 + NUM, 1); stab(s, t0 + NUM, [57, 64, 69, 72, 76].map(q => s.fit?.(t0 + NUM, q) ?? q), 1); for (let k = 0; k < 8; k++) s.pop(t0 + NUM + .06 + k * S16 / 2, [81, 84, 88, 84][k % 4] + (k > 3 ? 12 : 0), .5, k % 2 ? .5 : -.5); s.sparkle(t0 + NUM + .05, .5, 84); for (const k of [1, 2, 3]) { s.stamp(t0 + NUM + k * .5, .4); s.pop(t0 + NUM + k * .5, 76, .5, k % 2 ? .4 : -.4); }
    },
  };
}
