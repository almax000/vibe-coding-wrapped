// A night at the circus: every scene is in or around the same tent, and each number is something in it. One lamp a day, one
// ball an hour, one body for every agent that worked at the same moment. It holds from one agent and two days up to a crew.
import { W, H, WIDE, CX, PAL, TAU, E, P, clamp, lerp, hash, lay, tr, text, typed, wrap, camera, shake, glow, sky, stars, mix, rgba, F, blinkAt, cursorOn, readTime, beats, evenBeats, toBar, pace, BEAT, bigNumber, fmtInt, fmtDate, rr, arm, spotOn } from '/engine/index.js';
import { pieces } from './title.js';
import { signature, signed } from './outro.js';

export const RED = '#d9374f', CREAM = '#ffe9c4', GOLD = PAL.gold;
export const night = (g, t, a = .6) => { sky(g, PAL.night, mix(PAL.deep, RED, .18)); stars(g, t, { n: 90, alpha: a, dx: t * 4 }); };
export const bulb = (g, x, y, r, on, c = GOLD) => {
  if (on > 0 && r > 5) glow(g, x, y, r * 4.5, c, .35 * on);
  g.fillStyle = on > 0 ? mix('#4a3a55', CREAM, clamp(on)) : '#4a3a55'; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill();
};
export const confetti = (g, t, at, n = 130) => {
  const d = t - at; if (d < 0) return;
  for (let i = 0; i < n; i++) {
    const c = [GOLD, PAL.pink, PAL.mint, PAL.sky, RED, CREAM][i % 6], s = 10 + Math.floor(hash(i, 1) * 3) * 6;
    const x = hash(i, 4) * W + Math.sin(d * 1.4 + i) * 40, y = -60 - hash(i, 5) * H * .7 + d * (420 + hash(i, 6) * 420), f = Math.cos(d * (3 + hash(i, 7) * 5) + i);
    if (y < H) { g.fillStyle = c; g.fillRect(x - s / 2, y - s * Math.abs(f) / 2, s, Math.max(3, s * Math.abs(f))); }
  }
};
export const bed = (g, y0, y1, a = .85) => { const gr = g.createLinearGradient(0, y0, 0, y1); gr.addColorStop(0, rgba(PAL.night, a)); gr.addColorStop(.7, rgba(PAL.night, a)); gr.addColorStop(1, rgba(PAL.night, 0)); g.fillStyle = gr; g.fillRect(0, y0, W, y1 - y0); };

// ---------- the tent, and one lamp on it for every day ----------
/** o: x, apex, eave, floor, half (half its width) */
function tent(g, o, t, door = 1) {
  g.fillStyle = mix(PAL.night, PAL.dusk, .45); g.fillRect(-W, o.floor, W * 3, H * 2);
  for (let k = 0; k < 6; k++) {
    const x0 = o.x - o.half + o.half * 2 * k / 6, x1 = x0 + o.half / 3, c = k % 2 ? mix(CREAM, PAL.night, .45) : mix(RED, PAL.night, .3);
    g.fillStyle = c; g.beginPath(); g.moveTo(o.x, o.apex); g.lineTo(x0, o.eave); g.lineTo((x0 + x1) / 2, o.eave + 42); g.lineTo(x1, o.eave); g.fill();
    g.fillStyle = mix(c, PAL.night, .35); g.fillRect(lerp(o.x, x0, .92), o.eave + 20, o.half / 3 * .93, o.floor - o.eave - 20);
  }
  const dw = lay(300, 340), dh = lay(280, 260); if (door > 0) glow(g, o.x, o.floor - dh * .3, dw * 1.1, GOLD, .3 * door);
  g.fillStyle = mix(mix(GOLD, PAL.night, .55), PAL.night, 1 - door); g.beginPath(); g.moveTo(o.x, o.floor - dh); g.lineTo(o.x + dw / 2, o.floor); g.lineTo(o.x - dw / 2, o.floor); g.fill();
  g.fillStyle = RED; g.fillRect(o.x - 4, o.apex - 90, 8, 90); g.beginPath(); g.moveTo(o.x + 4, o.apex - 90); g.lineTo(o.x + 90 + Math.sin(t * 5) * 8, o.apex - 68); g.lineTo(o.x + 4, o.apex - 46); g.fill();
}
/** the most lamps a tent can hold: nearly four years of days */
const MOST = 1400;
/** where the lamps hang: a few big ones over the roof, or hundreds along every seam. Returns { pts: [x, y][], r } */
function lamps(o, n) {
  const lines = [];
  if (n <= 60) lines.push([[o.x - o.half, o.eave], [o.x, o.apex]], [[o.x, o.apex], [o.x + o.half, o.eave]]);
  else {
    for (let k = 0; k <= 6; k++) lines.push([[o.x, o.apex], [o.x - o.half + o.half * 2 * k / 6, o.eave]]);
    for (let k = 0; k < 6; k++) { const x0 = o.x - o.half + o.half * 2 * k / 6, w = o.half / 3; lines.push([[x0, o.eave], [x0 + w / 2, o.eave + 42]], [[x0 + w / 2, o.eave + 42], [x0 + w, o.eave]]); }
    for (const s of [-1, 1]) lines.push([[o.x + s * o.half * .92, o.eave], [o.x + s * o.half * .92, o.floor]]);
  }
  const len = lines.map(([p, q]) => Math.hypot(q[0] - p[0], q[1] - p[1])), total = len.reduce((a, b) => a + b, 0), pts = [];
  for (let i = 0; i < n; i++) { let d = (n <= 60 ? (n % 2 ? (n > 1 ? i / (n - 1) : .5) : i / n) : (i + .5) / n) * total * .9999, k = 0; while (d > len[k]) d -= len[k++]; const [p, q] = lines[k]; pts.push([lerp(p[0], q[0], d / len[k]), lerp(p[1], q[1], d / len[k])]); }
  if (n > 60) pts.sort((p, q) => p[1] - q[1] || p[0] - q[0]);
  return { pts, r: n > 400 ? 4 : clamp(total / n * .22, lay(6, 7), lay(26, 26)) };
}
const TENT = () => lay({ x: 540, apex: 830, eave: 1180, floor: 1640, half: 450 }, { x: 960, apex: 490, eave: 710, floor: 1020, half: 640 });

export function bigtop(ctx) {
  const { D, lead, agent, say } = ctx, n = D.span?.active_days; if (!n) return null;
  const a = say('bigtop.line', D.window?.year ? tr('this year the big top lit up', '今年，这顶大帐篷') : tr('the big top lit up', '这顶大帐篷')), b = say('bigtop.unit', n === 1 ? tr('day', '天，亮起了灯') : tr('days', '天都亮着灯'));
  const O = TENT(), { pts, r } = lamps(O, Math.min(n, MOST)), step = pace(Math.min(n, 22), 2.75), k = Math.min(n, 22), at = i => .5 + Math.floor(i * k / pts.length) * step;   // the lamps come on with the music
  const T = { a: .3, num: beats(.75 + k * step) }; T.b = T.num + .5; const dur = evenBeats(T.b + readTime(a, b) * .6 + 2.2);
  return {
    id: 'bigtop', dur, mood: 'walk', cues: [{ at: T.num, kind: 'hit' }],
    draw(g, t) {
      night(g, t);
      const back = P(t, .2, T.num - .1, E.io3), z = lerp(2.3, 1, back), [sx, sy] = shake(t, T.num, 16), all = t > T.num ? 1 + .5 * Math.exp(-(t - T.num) * 4) : 1;
      camera(g, lerp(O.x, CX, back) + sx, lerp(O.apex + 120, H / 2, back) + sy, z, 0, () => {
        tent(g, O, t);
        pts.forEach(([x, y], i) => { const on = P(t, at(i), at(i) + .12); bulb(g, x, y, r, on * all * (.82 + .18 * Math.sin(t * 6 + i * 1.7))); });
        agent(g, { x: O.x, y: O.floor - 6 - (t > T.num ? Math.abs(Math.sin((t - T.num) * Math.PI)) * 30 : 0), w: lay(170, 170), color: lead.color, state: t > T.num ? 'happy' : 'idle', look: [0, -.6], blink: blinkAt(t, 3), mouth: cursorOn(t), glow: .5 });
      });
      bed(g, 0, lay(720, 400), .8 * P(t, 0, .3));
      text(g, a, CX, lay(330, 122), { font: F.pixel(lay(60, 50)), alpha: P(t, T.a, T.a + .3) });
      bigNumber(g, fmtInt(n), CX, lay(540, 274), lay(160, 116), t, T.num, { c: GOLD, sc: RED });
      text(g, b, CX, lay(640, 352), { font: F.pixel(lay(60, 50)), alpha: P(t, T.b, T.b + .3) });
      return { bloom: .55 };
    },
    sfx(s, t0) { for (let i = 0; i < k; i++) s.pluck(t0 + .5 + i * step, 57 + (i % 9) * 2, .4); s.impact(t0 + T.num, .8); s.sparkle(t0 + T.b, .5, 84); },
  };
}

// ---------- the lead on the wire: a lamp lights under its feet for every day it came ----------
export function highwire(ctx) {
  const { D, lead, agents, agent, say } = ctx, solo = agents.length < 2, n = lead.days ?? (solo ? D.span?.active_days : null); if (!(n >= 2)) return null;
  const head = say('highwire.name', tr(`the star of the show: ${lead.name}`, `台柱子：${lead.name}`));
  const l1 = say('highwire.days', tr(`${fmtInt(n)} days on the high wire`, `走了 ${fmtInt(n)} 天钢丝`)), l2 = !solo && !(lead.share > 0) ? '' : say('highwire.share', solo ? tr('every act in the show was theirs', '整台节目，它一个全包了') : tr(`${Math.round(lead.share * 100)}% of the whole show was theirs`, `全团 ${Math.round(lead.share * 100)}% 的戏份，它包了`));
  // up to 16 days the lead hops from lamp to lamp on the beat; more than that it runs
  const hops = n <= 16, step = pace(n, 4.5), T = { walk: .5, stop: hops ? beats(Math.max(2.5, 1 + n * step)) : 5.5 }; T.l1 = T.stop; T.l2 = T.l1 + readTime(l1);
  const dur = evenBeats(T.l2 + readTime(l2) + 1.2);
  // few days: one or two long wires with big lamps; many: a ladder of wires
  const few = n <= 40, rows = few ? Math.ceil(n / lay(10, 20)) : lay(9, 6), per = Math.ceil(n / rows), x0 = lay(110, 150), x1 = lay(930, 1770), dy = few ? lay(150, 130) : lay(92, 80), y0 = few ? lay(1060, 610) - (rows - 1) * dy : lay(700, 440), sag = few ? lay(46, 60) : 14, FLOOR = lay(1640, 1010);
  const wire = (r, u) => [lerp(x0, x1, u), y0 + r * dy + Math.sin(u * Math.PI) * sag], at = k => { const r = Math.min(rows - 1, Math.floor(k / per)), c = k - r * per, m = r === rows - 1 ? n - r * per : per, u = few ? (c + .5) / m : per > 1 ? c / (per - 1) : 0; return wire(r, r % 2 ? 1 - u : u); };
  const pos = q => { const i = Math.min(n - 2, Math.floor(q)), f = q - i, a = at(i), b = at(i + 1); return [lerp(a[0], b[0], f), lerp(a[1], b[1], f)]; };
  const R = few ? lay(20, 22) : lay(8, 9), w = few ? lay(120, 130) : lay(84, 96);
  return {
    id: 'highwire', dur, mood: 'drive', cues: [{ at: T.stop, kind: 'hit' }],
    draw(g, t) {
      night(g, t, .45);
      const h = clamp((t - T.walk) / step, 0, n - 1), go = hops ? h / (n - 1) : P(t, T.walk, T.stop - (few ? 1 : 0), E.io3), q = hops ? Math.min(n - 1.001, Math.floor(h) + E.io3(h % 1)) : go * (n - 1.001), up = hops && go < 1 ? Math.sin((h % 1) * Math.PI) * lay(56, 60) : 0, [lx, ly] = pos(q), back = P(t, T.stop - 1.5, T.stop, E.io3);
      camera(g, lerp(lx, CX, back), lerp(ly - 60, H / 2, back), lerp(few ? 1.9 : 2.6, 1, back), 0, () => {
        if (few) { // the ring far below, its audience, and the two masts
          g.fillStyle = mix(RED, PAL.night, .62); g.fillRect(-W, FLOOR, W * 3, H);
          for (let r = 0; r < 3; r++) for (let i = -2; i < 26; i++) { const x = i * lay(56, 84) + (r % 2) * 28, up = Math.abs(Math.sin(t * 5 + i * 1.3 + r)) * (t > T.stop ? 14 : 3); g.fillStyle = mix(PAL.dusk, PAL.night, .35 + r * .16); g.fillRect(x, FLOOR - 26 - r * 40 - up, 34, 34); }
          for (const x of [x0 - 14, x1 - 2]) { g.fillStyle = mix(CREAM, PAL.night, .62); g.fillRect(x, y0 - 40, 16, FLOOR - y0 + 40); g.fillStyle = RED; g.fillRect(x - 22, y0 - 6, 60, 12); }
        }
        for (let r = 0; r < rows; r++) {
          g.strokeStyle = mix(PAL.dusk, CREAM, .35); g.lineWidth = few ? 5 : 3; g.beginPath(); for (let k = 0; k <= 30; k++) { const [x, y] = wire(r, k / 30); k ? g.lineTo(x, y) : g.moveTo(x, y); } g.stroke();
          if (!few) for (const x of [x0 - 8, x1 - 2]) { g.fillStyle = RED; g.fillRect(x, y0 + r * dy - 14, 10, 40); }
        }
        for (let k = 0; k < n; k++) { const [x, y] = at(k), on = k <= q + .02 ? 1 : 0; if (few) { g.fillStyle = mix(PAL.dusk, CREAM, .3); g.fillRect(x - 2, y, 4, R + 10); } bulb(g, x, y + (few ? R * 2 + 6 : 16), R, on * (.8 + .2 * Math.sin(t * 5 + k)), k % 2 ? GOLD : lead.color); }
        const moving = t > T.walk && go < 1, bow = P(t, T.stop, T.stop + .6, E.io3), stand = Math.abs(Math.sin((t - T.stop) * Math.PI));
        const hx = lerp(lx, CX, bow), hy = lerp(ly - 2, lay(few ? 1500 : 1720, 1040), bow) - Math.sin(bow * Math.PI) * 200 + (moving ? hops ? -up : Math.sin(t * 14) * 4 : -14 * stand);
        const me = { x: hx, y: hy, w: lerp(w, lay(280, few ? 230 : 170), bow), color: lead.color, rot: moving ? Math.sin(t * 7) * .12 : 0, state: moving ? 'wow' : 'happy', look: [moving ? .7 : 0, 0], blink: blinkAt(t, 5), mouth: 1, glow: .6 };
        agent(g, me); for (const s of [-1, 1]) arm(g, agent, me, s, spotOn(me, s * ((agent.wide ?? 1) * .5 + .34), (agent.tall ?? .74) * lerp(.62, 1.05, bow) + s * .22 * Math.sin(t * 7 + .8) * (1 - bow) + .06 * Math.sin((t - T.stop) * TAU) * bow), { bend: .05 });          // arms out on the wire, up when it is over
      });
      bed(g, 0, lay(700, 430));
      text(g, head, CX, lay(330, 130), { font: F.pixel(lay(60, 56)), fill: lead.color, alpha: P(t, .2, .5), maxW: lay(900, 1500) });
      text(g, l1, CX, lay(470, 235), { font: F.pixel(lay(84, 72)), alpha: P(t, T.l1, T.l1 + .3), maxW: lay(900, 1500) });
      text(g, l2, CX, lay(580, 320), { font: F.pixel(lay(54, 50)), fill: GOLD, alpha: P(t, T.l2, T.l2 + .3), maxW: lay(900, 1500) });
      return { bloom: .5 };
    },
    sfx(s, t0) { if (hops) for (let i = 0; i < n; i++) s.pluck(t0 + T.walk + i * step, 69 + (i % 8) * 2, .45, .25); else for (let i = 0; i < 16; i++) s.tick(t0 + T.walk + i * .25, .55); s.riser(t0 + T.stop - 1.5, t0 + T.stop, .5); s.impact(t0 + T.stop, .7); s.sparkle(t0 + T.l2, .5, 86); },
  };
}

// ---------- inside: a ball in the air for every hour ----------
/** the inside of the tent: drapes that meet high above, and the ring */
export function inside(g, t, cx, floor, half) {
  g.fillStyle = PAL.night; g.fillRect(-W, -H, W * 3, H * 3);
  for (let k = -9; k < 9; k++) { g.fillStyle = k % 2 ? mix(RED, PAL.night, .72) : mix(CREAM, PAL.night, .84); g.beginPath(); g.moveTo(cx, floor - lay(1500, 1250)); const x = cx + k * lay(190, 250); g.lineTo(x, floor); g.lineTo(x + lay(190, 250), floor); g.fill(); }
  g.save(); g.globalCompositeOperation = 'lighter'; for (const s of [-1, 1]) { const tx = cx + Math.sin(t * 1.1 + s) * half * .3; g.fillStyle = rgba(s < 0 ? PAL.pink : PAL.sky, .1); g.beginPath(); g.moveTo(cx + s * half * 1.5, floor - lay(1500, 1200)); g.lineTo(tx - half * .7, floor); g.lineTo(tx + half * .7, floor); g.fill(); } g.restore();
  g.fillStyle = mix('#c98a4b', PAL.night, .5); g.fillRect(-W, floor, W * 3, H);
  for (let i = -8; i < 40; i++) { g.fillStyle = i % 2 ? mix(RED, PAL.night, .2) : mix(CREAM, PAL.night, .25); g.fillRect(i * lay(90, 100) - 40, floor, lay(90, 100), 34); }
}
export function juggle(ctx) {
  const { D, lead, agent, say, have } = ctx, n = have('together') ? D.together?.sessions : null; if (!(n >= 2 && n <= 24)) return null;
  const unit = say('juggle.unit', tr('sessions with your agents', '次会话，和你的 AI')), joke = say('juggle.line', tr('one ball a session. not one dropped.', '一次会话一个球，一个都没掉。'));
  const C = lay({ x: 540, floor: 1470, half: 420, up: 470 }, { x: 1330, floor: 960, half: 370, up: 640 }), Q = lay({ x: 540, y: 420, h: 190, u: 515, j: 600 }, { x: 500, y: 470, h: 260, u: 580, j: 690 });
  const step = pace(n, 4.25), inAt = i => .5 + i * step, done = beats(inAt(n - 1) + .5), LOOP = n < 10 ? 2 : 3, T = { num: done, unit: done + .3, joke: done + .3 + readTime(n, unit) }, dur = evenBeats(T.joke + readTime(joke) + 1.4);
  const COL = [GOLD, PAL.pink, PAL.mint, PAL.sky, PAL.violet, RED], r = clamp(lay(56, 54) - n, 30, 50), hand = C.floor - lay(210, 190);
  /** a shower: a high arc from right to left, then a quick pass back behind it */
  const orbit = u => { u = (u % 1 + 1) % 1; if (u < .8) { const q = u / .8; return [C.x + lerp(1, -1, q) * C.half * .86, hand - 4 * C.up * q * (1 - q)]; } const q = (u - .8) / .2; return [C.x + lerp(-1, 1, q) * C.half * .86, hand + Math.sin(q * Math.PI) * 60]; };
  return {
    id: 'juggle', dur, mood: 'groove', cues: [{ at: done, kind: 'hit' }],
    draw(g, t) {
      const [sx, sy] = shake(t, done, 14), z = 1 + .04 * P(t, done, dur), phase = t / LOOP;
      camera(g, CX + sx, H / 2 + sy, z, 0, () => {
        inside(g, t, C.x, C.floor, C.half * 1.4);
        const beat = Math.sin(t * TAU / LOOP * 2), first = orbit(phase);
        const ped = lay(300, 280); g.fillStyle = mix(PAL.sky, PAL.night, .45); g.beginPath(); g.moveTo(C.x - ped * .42, C.floor - 90); g.lineTo(C.x + ped * .42, C.floor - 90); g.lineTo(C.x + ped * .55, C.floor + 8); g.lineTo(C.x - ped * .55, C.floor + 8); g.fill(); g.fillStyle = GOLD; g.fillRect(C.x - ped * .46, C.floor - 104, ped * .92, 20);
        const p = { x: C.x + beat * 26, y: C.floor - 104, w: lay(250, 230), color: lead.color, rot: beat * .07, sy: 1 + .04 * Math.abs(beat), state: t > done ? 'happy' : 'wow', look: [clamp((first[0] - C.x) / C.half), -.8], blink: blinkAt(t, 2), mouth: 1, glow: .5 };
        for (const near of [false, true]) {
          for (let i = 0; i < n; i++) {
            const k = t - inAt(i); if (k < 0) continue; const u = phase - i / n, m = ((u % 1) + 1) % 1; if ((m < .8) !== near) continue; const [ox, oy] = orbit(u), q = E.out3(clamp(k / .5)), x = lerp(C.x + (i % 2 ? 1 : -1) * W * .7, ox, q), y = lerp(C.floor - 300, oy, q) - Math.sin(q * Math.PI) * 160, c = COL[i % 6];
            glow(g, x, y, r * 2.4, c, .25); g.save(); g.translate(x, y); g.rotate(t * 5 + i); g.fillStyle = c; g.beginPath(); g.arc(0, 0, r, 0, TAU); g.fill(); g.clip(); g.fillStyle = CREAM; g.fillRect(-r, -r * .28, r * 2, r * .56); g.restore();
          }
          if (!near) { agent(g, p); for (const s of [1, -1]) { const f = (((phase - (s > 0 ? 0 : .8)) * n) % 1 + 1) % 1; arm(g, agent, p, s, [C.x + s * C.half * .86, hand + r + 8 - s * 22 * Math.exp(-f * 5) * (t > .5 ? 1 : 0)], { bend: .16 }); } }          // the right hand throws, the left one catches
        }
      });
      if (t > done) confetti(g, t, done, 70);
      if (!WIDE) bed(g, 0, 780, .72); else { const gr = g.createLinearGradient(0, 0, 1050, 0); gr.addColorStop(0, rgba(PAL.night, .82)); gr.addColorStop(.75, rgba(PAL.night, .7)); gr.addColorStop(1, rgba(PAL.night, 0)); g.fillStyle = gr; g.fillRect(0, 0, 1050, H); }
      bigNumber(g, fmtInt(n), Q.x, Q.y, Q.h, t, T.num, { c: PAL.paper, sh: 'check', sc: PAL.pink });
      text(g, unit, Q.x, Q.u, { font: F.pixel(lay(60, 60)), fill: GOLD, alpha: P(t, T.unit, T.unit + .3) });
      text(g, joke, Q.x, Q.j, { font: F.pixel(lay(52, 48)), alpha: P(t, T.joke, T.joke + .3), maxW: lay(900, 780) });
      return { bloom: .5 };
    },
    sfx(s, t0) { for (let i = 0; i < n; i++) { s.whoosh(t0 + inAt(i), .3, .3); s.pop(t0 + inAt(i) + .5, 60 + [0, 2, 4, 7, 9][i % 5] + 12 * Math.floor(i / 10), .8); } s.impact(t0 + done, .8); s.clap(t0 + T.joke, .7); s.sparkle(t0 + T.joke + .2, .6, 86); },
  };
}

// ---------- everyone who worked at the same moment, on each other's shoulders ----------
export function pyramid(ctx) {
  const { D, agents, agent, say } = ctx, tall = agent.tall ?? .74, wide = agent.wide ?? 1, all = D.together?.peak, n = Math.min(all, 55); if (!(n >= 3) || !agents.length) return null;   // 55 is ten rows; more would be too small to see
  const l1 = say('pyramid.line', tr('the whole troupe piled up', '全团叠罗汉')), l2 = say('pyramid.unit', D.together.subagents > 0 ? tr('agents at once, subagents included', '个 agent 同时在场，含子代理') : tr('agents on stage at once', '个 agent 同时在场'));
  const rows = []; let left = n, k = Math.ceil((Math.sqrt(8 * n + 1) - 1) / 2);
  while (left > 0) { const c = Math.min(left, k); rows.push(c); left -= c; k = Math.max(1, k - 1); }
  const FLOOR = lay(1430, 970), h = Math.min(lay(185, 155), (FLOOR - lay(760, 446)) / rows.length, lay(1020, 1100) / rows[0] * tall / wide), w = h / tall, apart = w * wide + 8;   // as high as leaves the words free, and close enough together to stand on each other
  const slot = []; rows.forEach((c, r) => { for (let i = 0; i < c; i++) slot.push([CX + (i - (c - 1) / 2) * apart, FLOOR - r * (h - 2), r]); });
  const step = pace(n, 5), inAt = i => .5 + i * step, done = toBar(inAt(n - 1) + .5, ctx.t0), T = { num: done, l2: done + .5 }, dur = evenBeats(T.l2 + readTime(l1, l2) * .5 + 2.6);
  return {
    id: 'pyramid', dur, mood: 'peak', cues: [{ at: done, kind: 'drop' }],
    draw(g, t) {
      night(g, t);
      const up = P(t, .4, done, E.io3), after = t - done;
      let sx = 0, sy = 0; for (let i = 0; i < n; i++) { const s = shake(t, inAt(i) + .5, i === n - 1 ? 24 : 9); sx += s[0]; sy += s[1]; }
      // spotlights
      for (const s of [-1, 1]) { g.save(); g.globalCompositeOperation = 'lighter'; g.fillStyle = rgba(s < 0 ? PAL.pink : PAL.sky, .12 + (after > 0 ? .08 : 0)); const tx = CX + Math.sin(t * 1.6 + s) * lay(260, 420); g.beginPath(); g.moveTo(CX + s * W * .6, 0); g.lineTo(tx - 190, FLOOR); g.lineTo(tx + 190, FLOOR); g.fill(); g.restore(); }
      camera(g, CX + sx, lerp(FLOOR - lay(300, 210), H / 2, up) + sy, lerp(1.55, 1, up), 0, () => {
        g.fillStyle = mix(RED, PAL.night, .55); g.fillRect(-W, FLOOR, W * 3, H);
        for (let i = -4; i < 30; i++) bulb(g, i * lay(62, 90), FLOOR + 30, 8, .5 + .5 * ((i + Math.floor(t * 6)) % 2));
        slot.forEach(([x, y, r], i) => {
          const q = P(t, inAt(i), inAt(i) + .5, E.lin); if (q <= 0) return;
          const side = i % 2 ? 1 : -1, px = lerp(CX + side * (W * .62), x, E.out2(q)), py = lerp(FLOOR - lay(120, 80), y, q) - Math.sin(q * Math.PI) * lay(340, 240);
          const land = q >= 1 ? Math.exp(-(t - inAt(i) - .5) * 9) : 0, wob = after > 0 ? Math.sin(t * 6 + r) * 5 * r * Math.exp(-after * .6) : 0;
          agent(g, { x: px + wob, y: py, w, color: agents[i % agents.length].color, rot: (1 - q) * side * 2.2, sx: 1 + land * .22, sy: 1 - land * .22, state: q < 1 ? 'wow' : after > 0 ? 'happy' : 'idle', blink: blinkAt(t, i), mouth: cursorOn(t, i), glow: .2 });
        });
      });
      confetti(g, t, done);
      bed(g, 0, lay(760, 450), .75);
      text(g, l1, CX, lay(320, 124), { font: F.pixel(lay(60, 54)), alpha: P(t, .2, .5), maxW: lay(900, 1600) });
      bigNumber(g, fmtInt(all), CX, lay(590, 314), lay(220, 150), t, T.num, { c: GOLD });
      text(g, l2, CX, lay(700, 398), { font: F.pixel(lay(60, 52)), alpha: P(t, T.l2, T.l2 + .3), maxW: lay(900, 1600) });
      return { bloom: .55, flash: after > 0 ? .5 * (1 - P(after, 0, .35)) : 0, flashColor: '#ffffff' };
    },
    sfx(s, t0) { for (let i = 0; i < n; i++) { s.whoosh(t0 + inAt(i), .4, .4); s.pop(t0 + inAt(i) + .5, 55 + i * 2, .9); } s.impact(t0 + done, 1); s.sparkle(t0 + done + .1, 1, 84); s.clap(t0 + done + BEAT, .8); s.clap(t0 + done + 3 * BEAT, .8); },
  };
}

// ---------- the marquee: any title fits its board ----------
/** a sentence in rows of about the same width, broken at its comma where two rows do; never one word left alone */
const evenRows = (g, s, font, maxW) => {
  let rows = wrap(g, s, font, maxW); if (rows.length < 2) return rows;
  const cut = [...s.matchAll(/[，。]\s*|[,.]\s+/g)].map(m => m.index + m[0].length).filter(i => i < s.length).sort((a, b) => Math.abs(a - s.length / 2) - Math.abs(b - s.length / 2))[0], two = cut ? [s.slice(0, cut).trim(), s.slice(cut)] : null;
  g.font = font; if (rows.length === 2 && two?.every(l => g.measureText(l).width <= maxW)) return two;
  for (let w = maxW; w > maxW * .4; w -= 20) { const r = wrap(g, s, font, w); if (r.length > rows.length) break; rows = r; }
  return rows;
};
/** a title on at most `max` rows as even as they can be, broken between words; a space in a Chinese title says where */
const titleRows = (g, s, max) => {
  const cjk = /[\u3400-\u9fff]/.test(s), own = cjk ? s.split(/(?<=[\u3400-\u9fff，！？]) (?=[\u3400-\u9fff])/) : [s]; if (own.length > 1) return own;
  const p = pieces(s), sep = cjk ? '' : ' ', n = p.length, cuts = [[]]; for (let a = 1; a < n; a++) { if (max > 1) cuts.push([a]); if (max > 2) for (let b = a + 1; b < n; b++) cuts.push([a, b]); }
  return cuts.map(c => [0, ...c, n].slice(0, -1).map((a, i) => p.slice(a, [...c, n][i]).join(sep)));
};
export function marquee(ctx) {
  const { agents, lead, agent, say, title, D } = ctx, A = title || D.titles?.[0]; if (!A) return null;
  const name = say('title.name', tr(A.en, A.zh)), why = say('title.why', tr(A.why_en, A.why_zh)), pen = document.createElement('canvas').getContext('2d');
  const B = lay({ x: 540, y: 560, w: 900, h: 600 }, { x: 960, y: 310, w: 1400, h: 490 }), FLOOR = lay(1440, 985);
  let px = 0, rows = [name];                              // of every way to break the title, the one that can be drawn largest
  { const all = titleRows(pen, name, 3); for (const c of Array.isArray(all[0]) ? all : [all]) { pen.font = F.pixel(100); const w = Math.max(...c.map(l => pen.measureText(l).width)), p = Math.floor(Math.min(200, (B.w - 130) / w * 100, (B.h - 130) / (c.length * 1.2)) / 4) * 4; if (p > px || (p === px && c.length < rows.length)) { px = p; rows = c; } } }
  const T = { lit: 2, why: beats(3 + readTime(name) * .3) }, dur = evenBeats(Math.max(8, T.why + readTime(why) + 2.2)), said = evenRows(pen, why, F.pixel(lay(62, 54)), lay(810, 1500));
  const edge = u => { const per = 2 * (B.w + B.h); let d = u * per; const L = B.x - B.w / 2, R = B.x + B.w / 2, Tp = B.y - B.h / 2, Bt = B.y + B.h / 2; if (d < B.w) return [L + d, Tp]; d -= B.w; if (d < B.h) return [R, Tp + d]; d -= B.h; if (d < B.w) return [R - d, Bt]; return [L, Bt - (d - B.w)]; };
  return {
    id: 'marquee', dur, mood: 'peak', uses: A.uses || [], cues: [{ at: T.lit, kind: 'drop' }],
    draw(g, t) {
      night(g, t, .7);
      const lit = P(t, T.lit, T.lit + .3), [sx, sy] = shake(t, T.lit, 24), drop = E.outBounce(P(t, .2, 1.5));
      for (let i = 0; i < 14; i++) { g.save(); g.globalCompositeOperation = 'lighter'; g.translate(B.x, B.y); g.rotate(i / 14 * TAU + t * .12); g.fillStyle = rgba(i % 2 ? RED : GOLD, .09 * lit); g.beginPath(); g.moveTo(0, 0); g.lineTo(2400, -170); g.lineTo(2400, 170); g.fill(); g.restore(); }
      camera(g, CX + sx, H / 2 + sy + (1 - drop) * lay(900, 650), lerp(1.04, 1, P(t, T.lit, dur)), 0, () => {
        for (const s of [-1, 1]) { g.fillStyle = mix(CREAM, PAL.night, .55); g.fillRect(B.x + s * B.w * .3 - 5, -900, 10, B.y - B.h / 2 + 900); }
        rr(g, B.x - B.w / 2, B.y - B.h / 2, B.w, B.h, 36); g.fillStyle = mix(RED, PAL.night, .5); g.fill();
        rr(g, B.x - B.w / 2 + 34, B.y - B.h / 2 + 34, B.w - 68, B.h - 68, 20); g.fillStyle = PAL.night; g.fill();
        const N = 64; for (let i = 0; i < N; i++) { const [x, y] = edge(i / N); bulb(g, x, y, 12, lit ? ((i + Math.floor(t * 8)) % 3 ? 1 : .35) : (i / N < P(t, .9, T.lit) ? .5 : 0)); }
        const lh = px * 1.22, y0 = B.y - (rows.length - 1) * lh / 2 + px * .36;
        rows.forEach((r, i) => text(g, r, B.x, y0 + i * lh, { font: F.pixel(px), fill: lit ? GOLD : mix(PAL.dusk, PAL.night, .2), shadow: lit ? RED : undefined, sx: px * .05, sy: px * .05 }));
      });
      if (t > T.lit) confetti(g, t, T.lit, 110);
      const others = agents.filter(a => a !== lead).slice(0, 6), hop = lit ? Math.abs(Math.sin((t - T.lit) * Math.PI)) : 0, sp = lay(155, 260);
      others.forEach((a, i) => { const sd = i % 2 ? 1 : -1, r = Math.floor(i / 2), x = CX + sd * (lay(265, 300) + r * sp); agent(g, { x, y: FLOOR - Math.abs(Math.sin(t * Math.PI + i)) * 30 * lit, w: lay(130, 170), color: a.color, state: lit ? 'happy' : 'idle', look: [-sd * .6, -.6], blink: blinkAt(t, i + 2), mouth: cursorOn(t, i), glow: .3 }); });
      agent(g, { x: CX, y: FLOOR - hop * lay(60, 30), w: lay(others.length ? 290 : 340, 220), color: lead.color, state: lit ? 'happy' : 'wow', look: [0, -.6], blink: blinkAt(t, 1), mouth: 1, glow: .55 });
      said.forEach((l, i) => text(g, l, CX, lay(990, 650) + i * lay(80, 68), { font: F.pixel(lay(62, 54)), fill: CREAM, alpha: P(t, T.why, T.why + .3), stroke: PAL.night, lw: 16 }));
      return { bloom: .55, flash: .6 * (lit ? 1 - P(t, T.lit, T.lit + .35) : 0), flashColor: '#ffffff' };
    },
    sfx(s, t0) { s.whoosh(t0 + .2, .6); s.stamp(t0 + .9, .7); s.riser(t0 + 1, t0 + T.lit, .6); s.impact(t0 + T.lit, 1); s.sparkle(t0 + T.lit + .1, 1, 84); s.clap(t0 + T.why, .7); },
  };
}

// ---------- the lamps go out one by one, and one stays on ----------
export function lightsout(ctx) {
  const { D, agents, lead, agent, say } = ctx, n = D.span?.active_days || 12;
  const line = say('outro.line', tr('one lamp stays on for you.', '给你留了一盏灯。')), name = say('outro.name', signature(ctx));
  const O = TENT(), L = lamps(O, Math.min(n, MOST)), top = L.pts.reduce((b, p, i) => (p[1] < L.pts[b][1] ? i : b), 0), order = L.pts.map((p, i) => [hash(i, 77), i]).sort((a, b) => a[0] - b[0]).map(([, i]) => i).filter(i => i !== top), off = {}, groups = Math.min(order.length, 20), gap = pace(groups, 2.75); order.forEach((i, k) => { off[i] = 1 + Math.floor(k * groups / order.length) * gap; });
  const cps = [4, 8, 16, 32].find(c => [...line].length / c <= 2) || 32, T = { type: 1.5, done: 1.5 + [...line].length / cps }; T.name = beats(T.done + .5); const dur = evenBeats(Math.max(7, T.done + readTime(line) + readTime(name) + .5));
  const crew = [lead, ...agents.filter(a => a !== lead)].slice(0, 7);
  return {
    id: 'lightsout', dur, mood: 'end',
    draw(g, t) {
      const dark = P(t, 1, 3.8), back = P(t, 0, 5, E.io3); sky(g, PAL.night, mix(PAL.deep, RED, .18 * (1 - dark))); stars(g, t, { n: 90 + 120 * dark, alpha: .4 + .6 * dark, dx: t * 4 });
      camera(g, CX, lerp(H / 2 + lay(60, 40), H / 2, back), lerp(1.16, 1, back), 0, () => {
        tent(g, O, t, 1 - .45 * dark); g.fillStyle = rgba(PAL.night, .5 * dark); g.fillRect(-W, O.floor, W * 3, H); g.beginPath(); g.moveTo(O.x, O.apex); g.lineTo(O.x + O.half, O.eave + 42); g.lineTo(O.x + O.half * .92, O.floor); g.lineTo(O.x - O.half * .92, O.floor); g.lineTo(O.x - O.half, O.eave + 42); g.fill();
        const [lx, ly] = L.pts[top]; glow(g, lx, ly, lay(340, 300), GOLD, .4 * dark);
        L.pts.forEach(([x, y], i) => { const on = i === top ? 1.1 + .1 * Math.sin(t * 2.4) : 1 - P(t, off[i], off[i] + .12); bulb(g, x, y, i === top ? Math.max(L.r, 14) : L.r, on); });
        crew.forEach((a, i) => { const side = i % 2 ? 1 : -1, x = O.x + (i ? side * (lay(150, 190) + Math.floor((i - 1) / 2) * lay(105, 150)) : 0), nod = i ? 1.4 + i * .35 : 4.4, sleep = t > nod, breath = Math.sin(t * 2.2 + i) * .02; agent(g, { x, y: O.floor - 6, w: i ? lay(98, 130) : lay(180, 180), color: a.color, state: sleep ? 'sleep' : 'idle', look: i ? [0, 0] : [0, -.6], blink: sleep ? 1 : t > nod - .7 ? .5 : blinkAt(t, i), sy: 1 + breath, sx: 1 - breath, mouth: sleep ? 0 : 1, glow: sleep ? .2 : .5 }); });
      });
      bed(g, 0, lay(720, 420), .5);
      const r = typed(g, line, CX, lay(420, 190), t, T.type, cps, { font: F.pixel(lay(68, 66)), maxW: lay(900, 1500) });
      if (r?.x && cursorOn(t) && t > 1) { g.fillStyle = lead.color; g.fillRect(r.x + 10, lay(420, 190) - 50, 30, 58); }
      if (t > T.name) signed(g, name, CX, lay(540, 290), 46, P(t, T.name, T.name + .4));
      return { bloom: .6 };
    },
    sfx(s, t0) { [...line].forEach((_, i) => s.key(t0 + T.type + i / cps, .6, 0, i)); for (let i = 0; i < groups; i++) s.tick(t0 + 1 + i * gap, .4); s.sparkle(t0 + T.name, .45, 81); },
  };
}
