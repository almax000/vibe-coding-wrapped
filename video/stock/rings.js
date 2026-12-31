import { W, H, CX, PAL, TAU, E, P, clamp, lerp, hash, lay, tr, text, camera, shake, glow, mix, rgba, F, blinkAt, cursorOn, readTime, beats, evenBeats, toBar, pace, bigNumber, fmtInt, fmtDate, BEAT } from '/engine/index.js';
import { RED, CREAM, GOLD, night, bulb, confetti, bed } from './circus.js';
import { stands } from './cast.js';

// How many sessions the user kept going within one hour. Each session is a ring of the circus with an agent at work in it,
// and there is one light: their attention. The hour is played again, the light going from ring to ring in the order they
// really went, on the sixteenths, and every move counts as one switch. Then the count runs on to all the switches there
// were and lands on the first beat of a bar. The sign says day and clock for as long as the hour is on: these sessions were
// all answered within that hour, which is not the same as all at one moment, so no line here may say so.
const MOST = 60, SLOTS = 24;                                         // rings that can still be told apart; jumps that fit in two bars

/** when the light jumps, and how far the count is after each jump: slowly at first, then on every sixteenth; a long hour leaps over a few */
export function jumps(m) {
  if (!m) return []; const n = Math.min(m, SLOTS), step = m <= 4 ? BEAT : m <= 10 ? BEAT / 2 : 0, out = []; let t = 0;
  for (let j = 1; j <= n; j++) { out.push({ t, k: j <= 4 || m <= SLOTS ? j : Math.round(lerp(4, m, (j - 4) / (n - 4))) }); t += step || (j <= 4 ? BEAT / 2 : BEAT / 4); }
  return out;
}
/** where the rings go: rows as even as they can be, in whatever number of columns draws them largest, the fuller rows in front */
function floor(n) {
  const A = lay({ x: 540, y0: 830, y1: 1490, w: 930 }, { x: 960, y0: 470, y1: 985, w: 1640 }); let best = null;
  for (let c = 1; c <= n; c++) { const rows = Math.ceil(n / c), s = Math.min(A.w / (c * 1.5), (A.y1 - A.y0) / (rows * 1.12), lay(300, 290)); if (!best || s > best.s + 1e-6) best = { s, rows }; }
  const { s, rows } = best, at = [], h = Math.min(s * 1.12, (A.y1 - A.y0) / rows), top = (A.y0 + A.y1) / 2 + h * (.5 - rows / 2) + s * .34; let i = 0;
  for (let r = 0; r < rows; r++) { const c = Math.floor((n + r) / rows); for (let q = 0; q < c; q++, i++) at.push([A.x + (q - (c - 1) / 2) * s * 1.5 * (rows > 1 ? 1 : Math.min(1.15, A.w / (c * s * 1.5))), top + r * h]); }
  return { at, s };
}

export function rings(ctx) {
  const { D, agents, lead, agent, say, t0 } = ctx, hour = D.together?.hour, N = hour?.sessions; if (!(N >= 2) || !hour.from || !hour.to) return null;
  const n = Math.min(N, MOST), crew = hour.crew || [], turns = (hour.turns || []).map(i => i % n), moves = Math.max(0, turns.length - 1), all = D.together.switches || 0, more = moves > 0 && all >= moves * 2 && all >= 4, m = more || moves >= 4 ? moves : 0;   // the same count told twice is no surprise, and one or two moves are no finale: then the sessions are
  const color = i => (agents.find(a => a.id === crew[i]) || lead).color, { at, s } = floor(n), J = jumps(m);
  const when = say('rings.when', (hour.date ? fmtDate(hour.date) + tr(', ', ' ') : '') + `${hour.from}–${hour.to}`), unit = say('rings.unit', tr('sessions on the go, all yours', '个会话，你同时带着')), moved = say('rings.moved', tr('session switches', '次切换会话'));
  const total = say('rings.total', D.window?.year ? tr('this whole year', '今年一共') : tr('all this time', '到现在一共'));
  // ---- the clock
  const seats = Math.min(n, 16), step = pace(seats, 2), inAt = i => .5 + Math.floor(i * seats / n) * step, T = { num: beats(inAt(n - 1) + .5) }; if (!m) T.num = toBar(T.num, t0); T.unit = T.num + BEAT / 2;
  T.go = beats(Math.max(.3 + readTime(when), T.num) + readTime(fmtInt(N), unit) + .1); const last = m ? J.at(-1).t : 0; let dur;
  if (!m) dur = evenBeats(T.go + 1); else if (more) { T.sum = beats(T.go + last + Math.max(.5, readTime(fmtInt(m))));  T.end = toBar(T.sum + 1, t0); dur = evenBeats(Math.max(T.end + 1.1, T.sum + readTime(total) + .6) + readTime(fmtInt(all))); }
  else { T.end = toBar(T.go + last, t0); T.go = T.end - last; dur = evenBeats(T.end + Math.max(readTime(fmtInt(m)), readTime(moved) - last) + 1.4); }
  const hops = J.map(x => ({ t: T.go + x.t, i: turns[x.k] })); if (more) for (let q = 0; T.sum + q * BEAT / 4 < T.end - 1e-6; q++) hops.push({ t: T.sum + q * BEAT / 4, i: turns[q % turns.length] });   // while the count runs on, the light goes round again
  const latest = (list, at, t) => { let j = -1; while (j + 1 < list.length && t >= at(list[j + 1]) - 1e-6) j++; return j; }, jump = t => latest(J, x => T.go + x.t, t), hopped = t => latest(hops, x => x.t, t);   // -1 before the first
  const NUM = { x: CX, y: lay(590, 314), h: lay(220, 150) }, big = (g, str, t, t1, o) => bigNumber(g, str, NUM.x, NUM.y, NUM.h, t, t1, { c: GOLD, maxW: lay(900, 1400), ...o });
  return {
    id: 'rings', dur, mood: 'peak', cues: m ? [{ at: T.num, kind: 'hit' }, { at: T.end, kind: 'drop' }] : [{ at: T.num, kind: 'drop' }],
    draw(g, t) {
      night(g, t, .5);
      const j = jump(t), on = m && t >= T.go - BEAT, k = j < 0 ? 0 : J[j].k, h = hopped(t), here = on ? (h < 0 ? turns[0] : hops[h].i) : -1, was = h < 0 ? here : h ? hops[h - 1].i : turns[0], since = h < 0 ? 9 : t - hops[h].t, won = m && t >= T.end, all_ = won ? P(t, T.end, T.end + .25) : 0, sum = more && t >= T.sum;
      const [sx, sy] = m ? shake(t, T.end, 22) : [0, 0], [ux, uy] = shake(t, T.num, 14), q = E.out3(clamp(since / .05)), A = at[was] || at[0], B = at[here] || at[0], lx = lerp(A[0], B[0], q), ly = lerp(A[1], B[1], q);
      camera(g, CX + sx + ux, H / 2 + sy + uy, lerp(1, 1.05, P(t, T.go, dur)), 0, () => {
        const y0 = at[0][1] - s * .75; const gr = g.createLinearGradient(0, y0 - 160, 0, H); gr.addColorStop(0, rgba(PAL.dusk, 0)); gr.addColorStop(.4, mix(PAL.night, RED, .2)); gr.addColorStop(1, mix(PAL.night, RED, .34)); g.fillStyle = gr; g.fillRect(-W, y0 - 160, W * 3, H * 2);
        for (let i = 0; i < n; i++) {                                // the rings: a round of boards with a dark floor
          const [x, y] = at[i], p = P(t, .05 + i * .4 / n, .3 + i * .4 / n, E.out3), lit = Math.max(i === here ? 1 : 0, all_), rx = s * .66 * p, ry = s * .2 * p; if (p <= 0) continue;
          g.fillStyle = mix(PAL.night, RED, .45); g.beginPath(); g.ellipse(x, y + s * .07, rx, ry, 0, 0, TAU); g.fill();
          g.fillStyle = lit ? mix(CREAM, color(i), .3) : mix(PAL.dusk, color(i), .22); g.beginPath(); g.ellipse(x, y, rx, ry, 0, 0, TAU); g.fill();
          g.fillStyle = lit ? mix(color(i), PAL.night, .25) : mix(PAL.night, PAL.dusk, .3); g.beginPath(); g.ellipse(x, y, rx * .88, ry * .82, 0, 0, TAU); g.fill();
        }
        const beam = (x, y, a) => { const y1 = lay(750, 425), gr2 = g.createLinearGradient(0, y1, 0, y), w1 = s * lerp(.6, .1, clamp((y - y1) / 1200)); gr2.addColorStop(0, rgba(CREAM, 0)); gr2.addColorStop(1, rgba(CREAM, .42 * a)); g.save(); g.globalCompositeOperation = 'lighter'; g.fillStyle = gr2; g.beginPath(); g.moveTo(x - w1, y1); g.lineTo(x + w1, y1); g.lineTo(x + s * .6, y); g.ellipse(x, y, s * .6, s * .18, 0, 0, Math.PI); g.fill(); g.restore(); };
        if (won) for (let i = 0; i < n; i++) beam(...at[i], .5 * all_ / Math.sqrt(n)); else if (on) beam(lx, ly, P(t, T.go - BEAT, T.go - BEAT + .15));
        for (let i = 0; i < n; i++) {
          const p = P(t, inAt(i), inAt(i) + .5), [x, y] = at[i], from = (x < CX - 1 || (x < CX + 1 && i % 2) ? -1 : 1) * W * .62; if (p <= 0) continue;
          const drop = p >= 1 ? Math.exp(-(t - inAt(i) - .5) * 9) : 0, mine = i === here && !won, hop = mine ? Math.sin(clamp(since / .22) * Math.PI) * s * .16 : won ? Math.abs(Math.sin((t - T.end) * Math.PI * 2 + hash(i, 3) * .8)) * s * .13 : t >= T.num ? Math.abs(Math.sin((t + (i % 2) * BEAT) * Math.PI)) * s * .06 : 0;
          agent(g, { x: lerp(CX + from, x, E.out2(p)), y: y - Math.sin(p * Math.PI) * lay(190, 150) - hop, rot: (1 - p) * Math.sign(from) * 1.6, w: s * .8, color: color(i), sx: 1 + drop * .2, sy: 1 - drop * .2, state: p < 1 || (mine && since < .5) ? 'wow' : won || mine ? 'happy' : 'idle', look: on && !won && !mine ? [clamp((lx - x) / 400, -1, 1), clamp((ly - y) / 400, -1, 1)] : [0, 0], blink: blinkAt(t, i), mouth: cursorOn(t, i), glow: mine || won ? .6 : .12 });
        }
      });
      if (won || (!m && t > T.num)) confetti(g, t, m ? T.end : T.num, 120);
      stands(g, t, won);
      bed(g, 0, lay(790, 470), .8);
      for (let i = 0; i < lay(16, 28); i++) bulb(g, (i + .5) * W / lay(16, 28), lay(210, 40) + Math.sin(i * 1.3) * 5, 7, .4 + .6 * ((i + Math.floor(t * 4)) % 2));
      const L = { font: F.pixel(lay(60, 54)), maxW: lay(900, 1600) }, LY = lay(330, 128), UY = lay(700, 398), U = { font: F.pixel(lay(60, 52)), maxW: lay(900, 1600) };
      if (!sum) text(g, when, CX, LY, { ...L, alpha: P(t, .2, .45) }); else text(g, total, CX, LY, { ...L, alpha: P(t, T.sum, T.sum + .15) });
      if (j < 0) { big(g, fmtInt(N), t, T.num); text(g, unit, CX, UY, { ...U, alpha: P(t, T.unit, T.unit + .2) }); }
      else {
        if (won && more) big(g, fmtInt(all), t, T.end, { sh: 'solid', step: 0 });
        else big(g, fmtInt(sum ? Math.min(all - 1, m * (all / m) ** P(t, T.sum, T.end, E.lin)) : k), t, -9);
        text(g, moved, CX, UY, U);
      }
      return { bloom: .5, flash: won ? .5 * (1 - P(t, T.end, T.end + .35)) : 0, flashColor: '#ffffff' };
    },
    sfx(a, z) {
      const tone = i => 60 + [0, 2, 4, 7, 9][i % 5] + 12 * Math.floor((i % 15) / 5);   // every ring has a note of its own, so the hour is a tune
      for (let i = 0; i < n; i++) if (i < 1 || inAt(i) !== inAt(i - 1)) { a.whoosh(z + inAt(i), .3, .3); a.pop(z + inAt(i) + .5, tone(i), .8); }
      a.impact(z + T.num, .7); for (const { t: u, i } of hops) a.pop(z + u, tone(i) + 12, u < T.sum || !more ? .7 : .45);
      if (m) { a.impact(z + T.end, 1); a.sparkle(z + T.end + .125, 1, 84); a.clap(z + T.end + BEAT, .8); a.clap(z + T.end + 3 * BEAT, .8); }
    },
  };
}
