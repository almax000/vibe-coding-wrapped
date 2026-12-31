// One hour. Every session is a window, and the light goes round them in the order they were really typed into. Then the camera falls back:
// it was a small piece of a wall, and there the counting begins. When the sum stands, the light goes on round the whole of it.
import { note, CX, PAL, E, P, clamp, lerp, hash, mix, rgba, glow, blinkAt, cursorOn, fmtInt, measure, numGrid, F, dim } from '/engine/index.js';
import { S16, act, glance, land, most, recordSfx } from '../base.js';
import { T } from '../words.js';

const TERM = '#141a3c', GOLD = PAL.gold, CW = 118, CH = 92, TW = 102, BAR = 9, IN = TW * 9 / 16, TH = BAR + IN, NC = 23, NR = 7, COLS = 5, C0 = 9, R0 = 2;
const at = c => [(c % NC - (NC - 1) / 2) * CW, -(NR - 1 - Math.floor(c / NC)) * CH - CH / 2];       // the middle of a window; the wall stands on y = 0

export function wall(ctx) {
  const { D, agents, agent, lead, have, by } = ctx, U = D.together?.hour, all = D.together?.switches;
  if (!have('together') || !(U?.sessions > 2) || !(all > U.switches) || !U.turns?.length) return null;
  const color = id => agents.find(a => a.id === id)?.color || lead.color, n = Math.min(15, U.crew.length), hops = U.turns.filter(i => i < n).map((i, k) => ({ i, t: .25 + k * S16 })), END = hops.at(-1).t;
  const day = D.days?.switches?.n > 1 ? D.days.switches : null;
  // one hour, told as one line: how many, and beside it when
  const line = (g, a, b, x, y, al) => { g.save(); g.globalAlpha *= al; const w = glance(g, a, x, y, 96) + 48, v = glance(g, b, x + w, y, 60, { fill: '#b4bdf5' }); if (al > .7) note(g, a + ' ' + b, x, y, w + v, 72); g.restore(); };
  const FALL = Math.ceil((END + .1) * 4) / 4 - .25, NUM = Math.ceil((FALL + .4) * 2) / 2, DAY = NUM + 2, spot = i => (R0 + Math.floor(i / COLS)) * NC + C0 + i % COLS, small = new Map(Array.from({ length: n }, (_, i) => [spot(i), i]));
  const home = (() => { const i = U.crew.indexOf(lead.id); return spot(i >= 0 && i < n ? i : Math.min(n - 1, 12)); })();
  const sum = agents.reduce((a, q) => a + (q.share || 0), 0) || 1, who = k => { let v = hash(k, 5) * sum; for (const a of agents) if ((v -= a.share || 0) <= 0) return a.color; return lead.color; };
  const colorOf = k => (k === home ? lead.color : small.has(k) ? color(U.crew[small.get(k)]) : who(k));
  // near, the fifteen fill the frame; far, the wall stands on the floor. The same point stays still on the way
  const Z0 = 2.61, Z1 = .74, cam = (t, d) => { const f = P(t, FALL, NUM + .3, E.io3), z = Math.exp(lerp(Math.log(Z0 * (1 + .025 * P(t, 0, FALL))), Math.log(Z1), f)) * (1 + .07 * P(t, NUM, d, E.in2)); return { z, y: 681 + 295.7 * z }; };
  const put = (c, t, d) => { const q = cam(t, d), [x, y] = at(c); return [CX + x * q.z, q.y + y * q.z, q.z]; };
  // after the fall the light goes on, all over the wall; its last jump is home
  const LAST = d => d - .375, leapT = k => FALL + .25 + k * S16, leaps = d => Math.max(0, Math.round((LAST(d) - leapT(0)) / S16)), leap = (k, d) => (k >= leaps(d) ? home : (Math.floor(hash(k, 31) * NR) * NC + 1 + Math.floor(((k * .382 + hash(k, 32) * .2) % 1) * (NC - 2))));
  // on the busiest day there are three more of them, each on a way of its own
  const more = (q, k) => Math.floor(hash(k, 61 + q) * NR) * NC + 1 + Math.floor(((k * .618 + q * .27 + hash(k, 71 + q) * .2) % 1) * (NC - 2)), busy = (k, d) => day && k > 0 && leapT(k) >= DAY && k < leaps(d) - 1;
  const seat = (c, up) => { const [x, y] = at(c); return { x: x + 26, y: y + TH / 2 + 5 - up, w: 44, color: colorOf(c) }; };

  const out = (t, d) => { const [x, y, z] = put(home, t, d || 9), p = seat(home, 0), [hx, hy] = at(home); return { crew: { lead: { x: x + (p.x - hx) * z, y: y + (p.y - hy) * z, w: p.w * z, color: lead.color, state: 'happy' } }, item: null }; };
  return {
    id: 'wall', peak: 2.75, enters: ['into', 'back'], leaves: ['into'], native: 'into', y: 0, in: { crew: { lead: { ...out(0, 0).crew.lead, state: 'sleep' } }, item: null }, out: d => out(d, d), claims: [{ say: fmtInt(all), is: 'together.switches' }, ...(day ? [{ say: fmtInt(day.n), is: 'days.switches.n' }] : [])],
    view: (t, d) => ({ x: 0, y: 900 - cam(Math.min(t, d), d).y }),
    window: t => { const [x, y, z] = put(home, t, t || 9); return { x: x - TW / 2 * z, y: y + (BAR - TH / 2) * z, w: TW * z, h: IN * z }; },
    own: (t, d) => ({ lead: t > LAST(d) ? out(d, d).crew.lead : null }),
    draw(g, t, d, own) {
      const q = cam(Math.min(t, d), d), far = P(t, FALL, FALL + .5), h = hops.reduce((a, x) => (t >= x.t ? x : a), null), end = P(t, LAST(d), LAST(d) + .2);
      const lit = new Map(); hops.forEach(x => { if (x.t <= t) lit.set(spot(x.i), x.t); }); let now = -1; if (t >= leapT(0)) for (let k = 0; k <= leaps(d) && leapT(k) <= t; k++) { now = k; lit.set(leap(k, d), leapT(k)); if (busy(k, d)) for (let q = 0; q < 3; q++) lit.set(more(q, k), leapT(k)); }
      const first = i => hops.find(x => x.i === i)?.t ?? 99, sel = now >= 0 ? leap(now, d) : h ? spot(h.i) : -1, from = now > 0 ? leap(now - 1, d) : now === 0 ? spot(hops.at(-1).i) : h && hops.indexOf(h) ? spot(hops[hops.indexOf(h) - 1].i) : sel, when = now >= 0 ? leapT(now) : h?.t ?? 0;
      g.save(); g.translate(CX, q.y); g.scale(q.z, q.z);
      const eye = sel >= 0 ? at(sel) : [0, 0];
      for (let c = 0; c < NC * NR; c++) {
        const i = small.get(c), [x, y] = at(c), sx = CX + x * q.z; if (sx < -200 || sx > 2120) continue;
        const seen = i != null ? 1 : P(t, FALL + Math.hypot(x, y + 300) / 5200, FALL + .16 + Math.hypot(x, y + 300) / 5200); if (seen <= 0) continue;
        const f = i != null ? first(i) : 0, awake = t >= f, col = colorOf(c), age = lit.has(c) ? t - lit.get(c) : 9, on = c === sel, e = Math.exp(-age * 4.5), hush = c === home ? 0 : end * .55, bg = mix(on ? mix(TERM, col, .2 + .3 * e) : awake ? mix(TERM, col, .09) : mix(TERM, PAL.night, .45), PAL.night, hush), top = y - TH / 2, left = x - TW / 2;
        g.globalAlpha = seen; g.fillStyle = bg; g.fillRect(left, top, TW, TH); g.fillStyle = awake ? mix(bg, col, .42 * (1 - hush)) : mix(bg, PAL.fog, .12); g.fillRect(left, top, TW, BAR);
        const u = 3.4, R = Math.floor((TH - BAR - 5) / (u * 2)), made = i != null ? (awake ? 1 + hops.filter(x => x.i === i && x.t <= t).length * 2 + Math.floor((t - f) / .45) : 0) : 3 + Math.floor(hash(c, 2) * 9) + Math.floor(t * 2.2 + hash(c, 3)), shown = Math.min(R, made);
        for (let r = 0; r < shown; r++) { const k = made - 1 - r, yy = top + BAR + 4 + (shown - 1 - r) * u * 2; let xx = left + 6 + Math.floor(hash(c, k, 1) * 3) * 5; g.fillStyle = mix(bg, col, (r ? .34 : .9) * (1 - hush)); for (let j = 0; j < 3; j++) { const len = Math.round(1.5 + hash(c, k, 3 + j) * 5) * u; if (xx + len > left + TW - 5) break; g.fillRect(xx, yy, len, u); xx += len + u; } }
      }
      g.globalAlpha = 1;
      const dots = (a, b, al) => { if (al < .03) return; const m = Math.max(2, Math.floor(Math.hypot(b[0] - a[0], b[1] - a[1]) / 12)); g.fillStyle = rgba(GOLD, al); for (let k = 1; k < m; k++) g.fillRect(lerp(a[0], b[0], k / m) - 2.2, lerp(a[1], b[1], k / m) - 2.2, 4.4, 4.4); };
      hops.forEach((x, k) => { const a = t - x.t; if (k && a >= 0 && a < 1.1) dots(at(spot(hops[k - 1].i)), at(spot(x.i)), .85 * Math.exp(-a * 3.4)); }); for (let k = Math.max(1, now - 6); k <= now; k++) { const al = .95 * Math.exp(-(t - leapT(k)) * 3.6); dots(at(leap(k - 1, d)), at(leap(k, d)), al); if (busy(k, d)) for (let q = 0; q < 3; q++) dots(at(more(q, k - 1)), at(more(q, k)), al); }
      if (sel >= 0) { const a = at(from), b = at(sel), v = E.out3(clamp((t - when) / .09)), x = lerp(a[0], b[0], v), y = lerp(a[1], b[1], v), pad = 3.5 + 5 * (1 - v) + 1.5 * end * Math.sin(t * 12) ** 2, lw = far > .5 ? 6 : 3.6; glow(g, x, y, lerp(110, 170, far), GOLD, .26 + .16 * end); g.strokeStyle = GOLD; g.lineWidth = lw; g.lineJoin = 'miter'; g.strokeRect(x - TW / 2 - pad, y - TH / 2 - pad, TW + pad * 2, TH + pad * 2); }
      for (let c = 0; c < NC * NR; c++) {
        const i = small.get(c), [x, y] = at(c), sx = CX + x * q.z; if (sx < -200 || sx > 2120 || (c === home && !own)) continue; const seen = i != null ? 1 : P(t, FALL + Math.hypot(x, y + 300) / 5200 + .05, FALL + .2 + Math.hypot(x, y + 300) / 5200); if (seen <= 0) continue;
        const awake = i == null || t >= first(i), age = lit.has(c) ? t - lit.get(c) : 9, up = age < .28 ? Math.sin(Math.PI * age / .28) * 13 : 0, m = Math.hypot(eye[0] - x, eye[1] - y) || 1;
        act(g, agent, { ...seat(c, up), alpha: seen, state: !awake ? 'sleep' : age < .4 ? 'happy' : 'idle', look: c === sel ? [0, 0] : [(eye[0] - x) / m, (eye[1] - y) / m], blink: blinkAt(t, c * 3 + 2), mouth: cursorOn(t, c), glow: i != null ? (c === sel ? .5 : .16) * (1 - far) : 0, dim: c === home ? 0 : end * .45 }, t, c);
      }
      g.restore();
      // the hour goes with the fall, and only then the counter comes, and runs up to the whole
      const o = P(t, 0, .12) * (1 - P(t, FALL - .1, FALL + .1)); if (o > 0) line(g, `${U.sessions} ${T.sessions}`, `${U.date} ${U.from}–${U.to}`, 108, 182, o);
      const unit = T.switches, wide = numGrid(fmtInt(all), 30).cols * 6 + 26 + measure(g, unit, F.pixel(88)), x1 = CX + wide / 2, near = P(t, FALL + .1, FALL + .25) * (1 - P(t, NUM, NUM + .3)); if (near > 0) dim(g, CX, 174, wide * .72, 210, .85 * near); if (t > FALL + .12) land(g, Math.max(t, NUM), NUM, fmtInt(t < NUM ? Math.floor(lerp(U.switches, all, P(t, FALL, NUM, E.in2) ** 2)) : all), unit, x1, 84, 180, { align: 'right', kick: t < NUM ? 0 : .22, upx: 88, off: day ? DAY : null });
      if (day) most(g, t, DAY, day, CX, 84, 180, { align: 'center', unit: T.times, upx: 88 });
      return { bloom: .5, flash: day && t > DAY ? .22 * Math.exp(-(t - DAY) * 9) : t > NUM ? .22 * Math.exp(-(t - NUM) * 9) : 0, flashColor: GOLD };
    },
    sfx(s, t0, d) {
      const PEN = [57, 60, 62, 64, 67, 69, 72, 74, 76, 79, 81, 84]; hops.forEach(q => { s.pluck(t0 + q.t, PEN[(q.i * 5) % 12], .4, .16, (q.i % 5 - 2) * .3); s.tick(t0 + q.t, .22); });
      if (day) recordSfx(s, t0 + DAY, 1); s.whoosh(t0 + FALL, .6, .6, true); s.stamp(t0 + NUM, .85); s.impact(t0 + NUM, .55); for (let k = 0; k < leaps(d); k++) s.pluck(t0 + leapT(k), PEN[Math.floor(hash(k, 5) * 12)], (k % 4 ? .13 : .22) * (busy(k, d) ? 1.7 : 1), .12, hash(k, 6) * 1.4 - .7); s.sparkle(t0 + LAST(d), .4, 81); if (by.out === 'into') s.whoosh(t0 + d + .1, .8, .7, true);
    },
  };
}
