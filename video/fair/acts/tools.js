// The floor is time and the cursor is now. Where it crosses the first day of a tool it types that tool into being; from there on they all run side by
// side, each in a lane of its own, leaving behind the days it was used on. Then the camera lets go, and there is the whole of it.
import { PAL, E, P, F, clamp, lerp, hash, mix, rgba, glow, measure, cursorOn } from '/engine/index.js';
import { FL, S8, S16, act, bump, item, say, sparks, squash, thud } from '../base.js';
import { month } from '../words.js';

// a calendar in plain arithmetic: days since 1970-01-01, and back
const dayOf = s => { const [y, m, d = 1] = s.split('-').map(Number), a = y - (m < 3), e = Math.floor(a / 400), o = a - e * 400, q = Math.floor((153 * (m + (m > 2 ? -3 : 9)) + 2) / 5) + d - 1; return e * 146097 + o * 365 + Math.floor(o / 4) - Math.floor(o / 100) + q - 719468; };
const ymd = n => { const z = n + 719468, e = Math.floor(z / 146097), o = z - e * 146097, y = Math.floor((o - Math.floor(o / 1460) + Math.floor(o / 36524) - Math.floor(o / 146096)) / 365), q = o - (365 * y + Math.floor(y / 4) - Math.floor(y / 100)), p = Math.floor((5 * q + 2) / 153), m = p < 10 ? p + 3 : p - 9; return [y + e * 400 + (m < 3), m]; };
/** a smooth curve through points that never turns back */
const through = (xs, ys) => {
  const n = xs.length, d = [], m = []; for (let i = 0; i < n - 1; i++) d.push((ys[i + 1] - ys[i]) / (xs[i + 1] - xs[i])); m[0] = d[0]; m[n - 1] = d[n - 2]; for (let i = 1; i < n - 1; i++) m[i] = d[i - 1] * d[i] > 0 ? 2 * d[i - 1] * d[i] / (d[i - 1] + d[i]) : 0;
  return x => { if (x <= xs[0]) return ys[0]; if (x >= xs[n - 1]) return ys[n - 1]; let i = 0; while (x > xs[i + 1]) i++; const h = xs[i + 1] - xs[i], u = (x - xs[i]) / h, v = 1 - u; return ys[i] * (1 + 2 * u) * v * v + m[i] * h * u * v * v + ys[i + 1] * (3 - 2 * u) * u * u - m[i + 1] * h * u * u * v; };
};

// the whole of it is there on a bar line, together with the tune (see the plan in film.js); a bar later they all jump
const RUN = 3.5, SEEN = 4, JUMP = 6, DOWN = 6.5, FRONT = 1240, LEFT = 150, RIGHT = 1690, MID = 566;

export function tools(ctx) {
  const { D, agent, lead, by } = ctx, list = (D.tools || []).filter(q => q.first && q.last).slice(0, 8), N = list.length; if (N < 2) return null;
  const first = list.map(q => dayOf(q.first)), last = list.map(q => dayOf(q.last)), start = first[0], end = Math.max(...last), months = []; for (let n = start; n <= end; n++) if (n === start || ymd(n)[1] !== ymd(n - 1)[1]) months.push(n);
  // the stretches it was used on. What is only known by hearsay is one stretch; what is known only from commits is drawn hollow
  const runs = list.map((q, i) => { if (!q.active) return [[first[i], last[i]]]; const a = dayOf(q.active.from), o = []; [...q.active.bits].forEach((b, k) => { if (b !== '1') return; const l = o.at(-1); if (l && l[1] === a + k - 1) l[1]++; else o.push([a + k, a + k]); }); return o; }), hollow = list.map((q, i) => (q.active && dayOf(q.active.from) - first[i] > 7 ? [first[i], dayOf(q.active.from) - 1] : null));
  // when each of them turns up: a stretch gets time by the root of its length, moved to the beat; those who come close together come in eighths, and only when there are too many of them in sixteenths
  const gap = first.map((n, i) => Math.sqrt(Math.max(1, (first[i + 1] ?? end + 4) - n))), all = gap.reduce((a, b) => a + b, 0), when = least => { const A = [0]; for (let i = 1, s = 0; i < N; i++) { s += gap[i - 1]; A.push(Math.max(A[i - 1] + least, Math.round(RUN * s / all / S8) * S8)); } return A; }, A = when(S8).at(-1) <= RUN - S8 ? when(S8) : when(S16);
  const now = through([...A, RUN], [...first.map((n, i) => n + i * .001), end + .5]), S1 = (RIGHT - LEFT) / (end + .5 - start), S0 = S1 * 3.4;
  const scale = t => Math.exp(lerp(Math.log(S0), Math.log(S1), P(t, RUN, SEEN, E.io3))), front = t => lerp(FRONT, RIGHT, P(t, RUN, SEEN, E.io3)), X = (n, t) => front(t) + (n - now(t)) * scale(t);
  // with few of them there is room to be big. Everyone who comes pushes the others up and closer together
  const crowd = t => Math.max(1, A.reduce((k, a) => k + P(t, a - .05, a + .2, E.out3), 0)), pitch = t => Math.min(215, 656 / crowd(t)), wide = t => pitch(t) * 1.07, lane = (i, t) => MID + (i - (crowd(t) - 1) / 2) * pitch(t) + wide(t) * .37, mid = (i, t) => lane(i, t) - wide(t) * .37, lag = t => .66 * (1 - P(t, RUN, SEEN, E.io3)), key = i => (list[i].id === lead.id ? 'lead' : list[i].id);
  const stop = i => Math.min(last[i] + .5, end + .5), rank = list.map((_, i) => i).sort((a, b) => X(stop(a), 9) - X(stop(b), 9) || a - b), spot = i => ({ x: lerp(620, 1700, rank.indexOf(i) / (N - 1)), y: FL + 6, w: 118 });
  const running = (i, t) => t < RUN && now(t) < stop(i);
  const pose = (i, t, d) => {
    const n = Math.min(now(t), stop(i)), going = running(i, t), k = P(t, A[i], A[i] + .2, E.outBack), beat = Math.abs(Math.sin((t * 2 + (going ? i * .25 : 0)) * Math.PI)), BW = wide(t), p = { x: X(n, t) - BW * lag(t), y: lane(i, t), w: BW * k, color: list[i].color, state: going || t > SEEN ? 'happy' : 'idle', look: [.9, 0], glow: .3 };
    if (going) { p.y -= BW * .14 * beat; p.rot = .08; } else if (t >= SEEN && t < JUMP) p.y -= 16 * beat * P(t, SEEN + .5, SEEN + .6); squash(p, .22 * thud(t, A[i] + .16) + .1 * thud(t, SEEN + i * S16 / 2));
    const v = P(t, JUMP, DOWN); if (v > 0) { const q = spot(i); p.x = lerp(p.x, q.x, v); p.y = lerp(p.y, q.y, v * v) - 130 * bump(v) * (1 - .4 * v); p.w = lerp(BW, q.w, v); p.rot = -.1 * Math.sin(v * Math.PI * 2); squash(p, .14 * bump(P(t, JUMP - .12, JUMP + .06)) + .16 * thud(t, DOWN)); p.y -= 46 * bump(P(t, DOWN + .06 + .015 * (rank.indexOf(i) % 3), d - .04)); }
    return p;
  };
  const order = [list.findIndex(q => q.id === lead.id), ...list.keys()].filter((i, k, a) => i >= 0 && a.indexOf(i) === k), crew = (t, d) => Object.fromEntries(order.map(i => [key(i), { ...pose(i, t, d), state: 'happy' }])), CUR = t => ({ kind: 'caret', x: front(t) + 104 * P(t, RUN, SEEN, E.io3), y: FL, w: 44, h: 74 });
  const steps = months.slice(1).map(n => { let a = 0, b = RUN; for (let k = 0; k < 24; k++) { const c = (a + b) / 2; if (now(c) < n) a = c; else b = c; } return a; });
  return {
    id: 'tools', peak: 2.5, enters: ['along'], leaves: ['along', 'up'], native: 'along', y: 0, in: { crew: {}, item: CUR(0) }, out: d => ({ crew: crew(d, d), item: null }), claims: [],
    view: t => ({ x: (now(t) - start) * S0 * .55, y: 0 }),
    own: (t, d) => { const i = order[0]; return { lead: t > A[i] + .2 ? pose(i, t, d) : null, item: CUR(t) }; },
    draw(g, t, d, own) {
      const tt = Math.max(0, t), S = scale(tt), hit = A.filter(a => t >= a).at(-1) ?? -9, pulse = t >= 0 ? Math.exp(-(t - hit) * 11) : 0, open = P(t, 0, .16, E.out3), shut = P(t, RUN + .1, SEEN + .3), nowAt = now(tt), BW = wide(tt), thick = BW * .3, px = Math.round(clamp(BW * .52, 48, 84));
      // the floor: a stroke for every month, a long one for a year
      for (const n of months) { const x = X(n, tt), [y, m] = ymd(n), yr = m === 1 || n === start; if (x < -60 || x > 1980 || n > nowAt) continue; g.fillStyle = rgba('#8d97d8', (yr ? .8 : .45) * open); g.fillRect(x - 2, FL + 4, 4, yr ? 26 : 12); if (yr) { const a = P(t, SEEN - .1, SEEN + .2) * .64; if (a > 0) say(g, String(y), x - 4, FL + 74, 44, { alpha: a }); } }
      // the lanes and the days in them
      for (let i = 0; i < N; i++) {
        if (t < A[i]) continue; const y = mid(i, tt), c = list[i].color, head = X(Math.min(stop(i), nowAt), tt) - BW * lag(tt), up = Math.max(0, 1 - Math.abs(t - (SEEN + i * S16 / 2) - .06) / .14), h = thick * (1 + .3 * up); g.fillStyle = rgba('#8d97d8', .12); g.fillRect(X(first[i], tt), y + BW * .37 - 3, Math.max(0, X(end + .5, tt) - X(first[i], tt)) * P(t, RUN, SEEN) + Math.max(0, X(nowAt, tt) - X(first[i], tt)) * (1 - P(t, RUN, SEEN)), 3);
        let fresh = null; if (running(i, t)) { fresh = g.createLinearGradient(head - 260, 0, head, 0); fresh.addColorStop(0, rgba('#ffffff', 0)); fresh.addColorStop(1, rgba('#ffffff', .5)); }
        const bar = (a, b, al) => { const x0 = Math.max(-40, X(a, tt)), x1 = Math.min(1960, head, X(Math.min(b + 1, nowAt), tt)); if (x1 <= x0) return; g.fillStyle = rgba(up ? mix(c, '#ffffff', .5 * up) : c, al); g.fillRect(x0, y - h / 2, Math.max(2, x1 - x0), h); if (fresh && x1 > head - 260) { g.fillStyle = fresh; g.fillRect(Math.max(x0, head - 260), y - h / 2, x1 - Math.max(x0, head - 260), h); } };
        if (hollow[i]) { const [a, b] = hollow[i], x0 = Math.max(-40, X(a, tt)), x1 = Math.min(1960, head, X(Math.min(b + 1, nowAt), tt)); g.fillStyle = rgba(c, .5); for (let x = X(a, tt); x < x1 - 4; x += 16) if (x > x0 - 16) g.fillRect(x, y - thick * .14, 8, thick * .28); }
        for (const [a, b] of runs[i]) if (a <= nowAt) bar(a, b, .84);
        // one day, one cell, as long as there is room for it
        if (S > 4.4) { g.fillStyle = rgba('#070b22', .75 * clamp((S - 4.4) / 2)); for (const [a, b] of runs[i]) for (let n = Math.max(a, Math.floor(nowAt - (tt < RUN ? 1300 : 1700) / S)); n <= Math.min(b, nowAt) && X(n, tt) < head; n++) g.fillRect(X(n, tt) - 1, y - h / 2, 2, h); }
        // its name stands where its lane begins; the one that begins at the edge has it behind the last of its days
        const w = measure(g, list[i].name, F.pixel(48)), end1 = X(Math.min(stop(i), nowAt), tt), a = P(t, A[i], A[i] + .1), o = { fill: mix(c, PAL.paper, .25), alpha: a }; if (t > RUN && X(first[i], 9) - 16 - w < 100) say(g, list[i].name, end1 + BW * .5 + 20, y + px * .36, px, o); else say(g, list[i].name, Math.min(X(first[i], tt), end1 - BW * (lag(tt) + .5)) - 18, y + px * .36, px, { align: 'right', ...o });
      }
      // now
      if (t >= 0 && shut < 1) { const x = front(tt), w = 4 + 12 * pulse, y0 = mid(0, tt) - BW * .37 - 34, li = Math.max(0, A.indexOf(hit)); g.save(); g.globalAlpha *= 1 - shut; g.fillStyle = rgba(PAL.paper, .4 + .5 * pulse); g.fillRect(x - w / 2, lerp(FL, y0, open), w, FL - lerp(FL, y0, open)); if (pulse > .02) glow(g, x - BW * .6, mid(li, tt), 180 + BW, list[li].color, .5 * pulse); g.restore(); const [yy, mm] = ymd(Math.floor(nowAt)), al = P(t, 0, .1) * (1 - P(t, RUN - .1, RUN + .15)); if (al > 0) say(g, month(yy, mm, true), x, 984, 60, { align: 'center', alpha: al }); }
      if (own || t > 1) { const c = CUR(tt); squash(c, -.28 * pulse); if (t < RUN || cursorOn(t)) item(g, c); }
      if (own) for (const i of [...order].reverse()) if (t >= A[i]) { const p = pose(i, t, d); act(g, agent, { ...p, arms: t > JUMP ? [[1, .5, 1.05, true], [-1, -.5, 1.05, true]] : [] }, t, i * 5 + 1); }
      for (let i = 0; i < N; i++) sparks(g, X(first[i], tt) - BW * lag(tt), mid(i, tt), t - A[i], .4, 14, BW, BW * .8, list[i].color, 13);
      return { bloom: .5, flash: t >= SEEN ? .16 * Math.exp(-(t - SEEN) * 9) : 0, flashColor: PAL.gold };
    },
    sfx(s, t0, d) {
      const UP = [57, 60, 64, 67, 69, 72, 76, 79, 81]; A.forEach((a, i) => { s.key(t0 + a, 1.1, .3, i); s.stamp(t0 + a, .42); s.pluck(t0 + a, UP[i] + 12, .55, .3, .3); s.pop(t0 + a + .02, UP[i] + 12, .5, .3); });
      steps.forEach((a, i) => s.tick(t0 + a, .34, i % 2 === 0)); s.whoosh(t0 + RUN - .05, .55, .7, true); s.stamp(t0 + SEEN, .7); s.impact(t0 + SEEN, .55); for (let i = 0; i < N; i++) s.pluck(t0 + SEEN + i * S16 / 2, UP[i] + 12, .42, .3, i / N - .5);
      s.whoosh(t0 + JUMP - .05, .5, .45); s.stamp(t0 + DOWN, .75); if (by.out === 'along') { for (let k = 0; k <= 3; k++) s.stamp(t0 + d + k * S8, k ? .36 : .5); s.whoosh(t0 + d, .8, .5, true); }
    },
  };
}
