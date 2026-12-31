// One long shot. Every scene is a place of its own; between two of them the camera follows whoever, or whatever, goes from one to the next.
// A scene knows nothing about its neighbours. It says how it can be entered and left (ports), and the pose of the lead, of its companions and of
// the thing in hand at both ends. The ports below take them from one pose to the other, so any scene can come after any other, and any can be missing.
//
//   scene(ctx) => null | { id, enters: ['along'], leaves: ['up'], native, y, in, out, claims, draw(g, t, d, own), view(t, d), window(t), cover(g, u, t), sfx(s, t0, d) }
//     ctx.by       { in, out, item }: the ports this scene got, and what kind of thing it is handed. Its last half second and its last sound are for that way out, and no other
//     enters, leaves  the first one both sides know is taken, in the order of `enters`; see join() for the three that need only one side
//     native       the way out whose sound the scene makes itself; for any other the port has one
//     in, out(d)   { crew: { lead: pose, ... }, item: pose | null } in the coordinates of its own frame. Who is not in there is drawn by the scene, always
//     peak         when it is at its best, for the window it gets at the end of the film
//     poster       when it would make a good cover, if it would
//     own          false while a port has the crew and the thing in hand: then the scene draws only its set and the others. t may be under 0 or over d
import { WIDE, W, H, CX, CY, PAL, E, P, clamp, dim, hash, lay, lerp, rgba } from '/engine/index.js';
import { FL, S8, S16, act, bump, item, middle, about, mixPose, night, slot, sparks, squash, thud, trail } from './base.js';
import { paper } from './sounds.js';

const TURN = Math.PI * 2;
const hopRun = (a, b, u, n, high) => { const v = u * n, k = Math.min(n - 1, Math.floor(v)), f = v - k; return { x: lerp(a.x, b.x, u), y: lerp(a.y, b.y, u) - high * bump(f), f }; };
export const PORTS = {
  /** the camera goes through a window of the first scene; the second is what happens in it. The lead jumps in ahead of it */
  into: { dur: 1, dx: 0, sfx: (s, t) => s.whoosh(t + .05, .9, .75, true) },
  /** the same the other way round: the camera falls back, and the first scene turns out to be what goes on behind a window of the second */
  back: { dur: 1, dx: 0, sfx: (s, t) => s.whoosh(t, 1, .6, true) },
  /** the first scene has filled the whole frame with something; behind it the place changes, and then it comes down. The lead is in front of it all the while */
  clear: { dur: 1, dx: 0, sfx: (s, t) => { s.crash(t, .5, 1.2); s.whoosh(t, .8, .7, false); } },
  /** along the floor: the lead runs, holding what it has */
  along: { dur: 1, dx: lay(1560, 1780), see: 'lead', sfx: (s, t) => { for (let k = 0; k < 4; k++) s.stamp(t + k * S8, k ? .36 : .5); s.whoosh(t, .8, .5, true); },
    crew: (key, a, b, u0, i) => { const u = i ? clamp((u0 - .014 * i) / (1 - .014 * i)) : u0, q = hopRun(a, b, u, 4, 78 - 9 * (i % 3)), p = mixPose(a, b, u); return squash({ ...p, x: q.x, y: q.y, rot: .13 * bump(u * 1.02), state: 'happy', look: [.9, 0], sy: 1, sx: 1 }, .16 * (1 - bump(Math.min(1, q.f * 1.6))) * bump(u * 1.1)); },
    item: (a, b, u, lead, A, B) => {
      if (!lead) return { ...mixPose(a, b, u), sx: 1 + 1.5 * bump(u), sy: 1 - .42 * bump(u) };
      const ax = a.x - A.x, ay = a.y - A.y, bx = b.x - B.x, by = b.y - B.y, far = Math.hypot(bx - ax, by - ay) > 300, v = far ? P(u, .56, 1) : u;       // carried; or, when it has to end up somewhere else, thrown there on the last stretch
      return { ...mixPose(a, b, v), x: lead.x + lerp(ax, bx, v), y: lead.y + lerp(ay, by, v) - (far ? 260 * bump(v) : 0) + 10 * Math.sin(u * 40) * (far ? 1 - v : 1), rot: lerp(a.rot, b.rot, v) - .3 * bump(u) + .05 * Math.sin(u * 44) + (far ? TURN * v : 0) };
    } },
  /** up into the night: the thing is thrown, the lead leaps after it */
  up: { dur: 1.5, dx: 350, see: 'item', sfx: (s, t) => { s.stamp(t + .16, .4); s.whoosh(t + .02, 1.3, .8, true); },
    crew: (key, a, b, u) => { const c = P(u, 0, .12), v = P(u, .12, .97), e = .7 * E.out2(v) + .3 * v; if (u < .12) return squash({ ...a, state: 'wow', look: [.3, -1] }, .24 * bump(c * .8)); const p = mixPose(a, b, v); return { ...p, x: lerp(a.x, b.x, v), y: lerp(a.y, b.y, e), rot: lerp(.12, b.rot || 0, P(v, .6, 1, E.io3)), sy: 1 + .2 * (1 - v), sx: 1 - .1 * (1 - v), state: 'happy', look: [.2, -1] }; },
    item: (a, b, u) => ({ ...mixPose(a, b, u), x: lerp(a.x, b.x, u), y: lerp(a.y, b.y, .7 * E.out2(u) + .3 * u), rot: lerp(a.rot, b.rot, u) + Math.PI * 4 * E.out2(u), k: lerp(a.k, b.k, u) }) },
  /** down again: everybody lets go. The one that hangs lowest is there first, the lead last, on the beat. When both places stand on the same ground it is a leap from the one onto the other */
  down: { dur: 1.5, dx: 900, see: 'lead', ahead: 330, sfx: (s, t) => { s.whoosh(t, 1.4, .8, false); s.stamp(t + 1.5, .7); },
    crew: (key, a, b, u, i) => { const v = clamp(u / (1 - i * .1)), [ax, ay] = middle(a), [bx, by] = middle(b), turn = (i % 2 ? 1 : -1) * Math.PI * 2 * (i ? 1 : 1), rot = lerp(a.rot, (b.rot || 0) + turn, v), y = by - ay > 900 ? lerp(ay, by, .22 * v + .78 * v * v) : lerp(ay, by, v * v) - 300 * bump(v); return { ...b, ...about(lerp(ax, bx, v), y, rot, lerp(a.w, b.w, v)), sy: 1 - .24 * thud(u * 1.5, (1 - i * .1) * 1.5), sx: 1 + .18 * thud(u * 1.5, (1 - i * .1) * 1.5), state: v < 1 ? 'wow' : 'happy', look: v < 1 ? [0, .6] : [.7, -.8] }; },
    item: (a, b, u) => ({ ...mixPose(a, b, u), x: lerp(a.x, b.x, u) + Math.sin(u * 15) * 34 * (1 - u), y: lerp(a.y, b.y, .3 * u + .7 * u * u), rot: lerp(a.rot, b.rot, u) + Math.sin(u * 17) * .5 * (1 - u) }) },
  /** no way to go: the next thing comes up out of this scene, with the lead on top of it, and the camera goes up as it does (climb: how far up, 0..1). The first scene must be able to take a guest */
  grow: { dur: 2, dx: 0 },
};
/** the arm that holds it; not when it is most of the way in (slot, in base.js) */
const hold = (it, v = 0) => (it && v < .7 ? [[1, it.x - 6, it.y + 44, false, .07]] : null);
/** when, as shares of the way: one thing goes in, another one comes out. Later if something went in first, or if it was a cursor that had to turn into somebody first */
const IN = u => P(u, .02, .36), OUT = (u, late) => 1 - (late ? P(u, .46, .8) : P(u, .3, .68));
const LIMBS = { along: (p, it, u) => (it && Math.hypot(it.x - p.x, it.y - p.y) > p.w * 1.6 ? [[1, .7, 1.12, true]] : it ? [[1, it.x - 6, it.y + 44, false, .07]] : [[1, .6, .62 + .28 * Math.sin(u * 25), true], [-1, -.6, .62 - .28 * Math.sin(u * 25), true]]), up: (p, it, u) => (u < .12 ? [[1, p.x + p.w * .62, p.y - p.w * 1.15], [-1, p.x - p.w * .62, p.y - p.w * 1.1]] : [[1, .34, 1.16, true, .05, .7], [-1, -.34, 1.16, true, .05, .7]]), down: () => [[1, .66, .98, true, .08, .6], [-1, -.66, .98, true, .08, .6]] };

/**
 * How the camera gets from scene a to scene b. What both know comes first. Three ways need only one of them: a scene that begins with a window can be
 * fallen back into from anywhere; one that ends with a window can lead anywhere; so can one that ends with the whole frame covered.
 * A guest (it grows out of the scene before it) comes only after a scene that takes guests.
 */
export const join = (a, b) => {
  if (b.guest) return a.leaves.includes('grow') ? 'grow' : null;
  return b.enters.find(p => p !== 'grow' && a.leaves.includes(p)) || (b.enters.includes('back') ? 'back' : a.leaves.includes('into') ? 'into' : a.leaves.includes('clear') ? 'clear' : null);
};
const CUTS = ['into', 'back', 'clear'], TALL = lay(2540, 1700);

export function oneShot(ctx, list, o = {}) {
  // Every act is made twice: once to hear what it can do, and again when it is known how it will be entered and left
  const cast = [], left = []; let end = 0; ctx.by = {};
  for (const act of list) {
    const [make, long, { on, exact } = {}] = act, dur = typeof long === 'function' ? long(ctx.D) : long; ctx.t0 = 0; const s = make(ctx); if (!s) { left.push(act); continue; }   // nothing to say for this person
    const prev = cast.at(-1), port = prev && join(prev.s, s); if (s.guest && port !== 'grow') { left.push(act); continue; } if (prev && !port) { throw new Error(`no way from ${prev.s.id} to ${s.id}: one leaves by ${prev.s.leaves}, the other is entered by ${s.enters}`); }
    const t0 = prev ? end + PORTS[port].dur : 0, wait = !prev || on == null ? 0 : (((on - t0) % 2) + 2) % 2; const slow = wait && prev.exact ? wait : 0; if (slow && port !== 'clear') { left.push(act); continue; }       // a bar has two seconds. What cannot wait may still take longer to clear away
    if (prev) { prev.out = port; prev.dur += wait - slow; } end = t0 + wait + dur; cast.push({ make, dur, exact, s, in: port, slow, item: prev?.s.out?.(prev.dur).item?.kind });
  }
  const S = []; let T = 0, ox = 0; ctx.reel = S;
  cast.forEach((c, i) => {
    const prev = S.at(-1); if (prev) { prev.port = c.in; prev.t1 = T; T += PORTS[c.in].dur + c.slow; ox += PORTS[c.in].dx + (['along', 'down'].includes(c.in) ? prev.over || 0 : 0); }
    ctx.t0 = T; ctx.by = { in: c.in || undefined, out: c.out, item: c.item }; const s = c.make(ctx); S.push({ ...s, t0: T, d: c.dur, ox, oy: s.y ?? 0 }); T += c.dur;
  });
  ctx.by = {};
  const total = T; S.forEach((s, i) => { s.t1 = s.t0 + s.d; s.next = S[i + 1]; s.prev = S[i - 1]; if (s.guest) s.host = s.prev; });
  // a scene may move the night behind it (view). Whatever comes after goes on from there; behind a window, or a cover, there is a night of its own
  S.forEach(s => { const p = s.prev; s.nx = p ? p.nx + (p.view?.(p.d, p.d).x || 0) - (s.view?.(0, s.d).x || 0) : 0; s.ny = p && !CUTS.includes(p.port) ? p.ny + (p.view?.(p.d, p.d).y || 0) - (s.view?.(0, s.d).y || 0) : 0; });
  // a guest is drawn by its host, and it is the host that knows where the lead sits on it
  let again = false; const off = s => ({ x: s.ox - s.host.ox, y: s.oy - s.host.oy }), guestOf = (s, t) => { const o = off(s); if (!again && t < s.t0 + .2) { const [x, y] = cam(t); o.eye = [x - s.host.ox, y - s.host.oy]; } else o.eye = [o.x, o.y]; return s.guest(t - s.t0, s.d, o); };
  S.forEach(s => { if (!s.host) return; const on = t => { const q = off(s); return Object.fromEntries(Object.entries(s.host.on(s.t0 + t - s.host.t0, s.host.d, guestOf(s, s.t0 + t))).map(([k, p]) => [k, { ...p, x: p.x - q.x, y: p.y - q.y }])); }; s.out = d => ({ crew: on(d), item: null }); s.own = t => ({ lead: on(t).lead }); });

  const at = t => { let i = S.findIndex(s => t < (s.next ? s.next.t0 : total)); if (i < 0) i = S.length - 1; const s = S[i]; return s.next && t >= s.t1 ? { a: s, b: s.next, port: s.port, u: clamp((t - s.t1) / (s.next.t0 - s.t1)) } : { a: s }; };
  const world = (s, p) => p && { ...p, x: p.x + s.ox, y: p.y + s.oy };
  // before there is a lead there is a cursor. When the next scene wants somebody, it is the cursor that turns into them
  const seed = it => ({ x: it.x, y: it.y, w: it.h * 1.3, rot: 0, color: ctx.lead.color, state: 'happy' }), CUTOVER = .42;
  /** who goes, who stays where they were, who is already there */
  const people = (A, B) => { const lead = A.crew.lead || (B.crew.lead && A.item?.kind === 'caret' ? seed(A.item) : null), a = lead && !A.crew.lead ? { lead } : A.crew, born = a !== A.crew, go = Object.keys(a).filter(k => B.crew[k]); return { a, go, born, left: Object.keys(a).filter(k => !B.crew[k]), there: Object.keys(B.crew).filter(k => !a[k]), thing: born ? null : A.item, both: !born && A.item && B.item && A.item.kind === B.item.kind }; };
  /** everybody who travels, in the world */
  const travel = (j, port) => {
    const R = PORTS[port], A = j.a.out(j.a.d), B = j.b.in, Q = people(A, B), crew = {}, still = {}; Object.keys(Q.a).forEach((k, i) => { if (B.crew[k]) crew[k] = R.crew(k, world(j.a, Q.a[k]), world(j.b, B.crew[k]), j.u, i); });
    Q.left.forEach((k, i) => { const p = world(j.a, Q.a[k]); still[k] = port === 'down' ? R.crew(k, p, { ...p, x: p.x + (i % 2 ? 1 : -1) * (140 + 60 * i), y: p.y + 2400 }, j.u, i + 1) : p; }); Q.there.forEach(k => { still[k] = world(j.b, B.crew[k]); });
    const la = world(j.a, Q.a.lead), lb = world(j.b, B.crew.lead); let it = null, lost = null;
    if (Q.both) it = R.item(world(j.a, A.item), world(j.b, B.item), j.u, crew.lead, la, lb);
    else {
      if (Q.thing && crew.lead && IN(j.u) < 1) { const p = world(j.a, Q.thing); lost = slot(crew.lead, { ...p, x: p.x + crew.lead.x - la.x, y: p.y + crew.lead.y - la.y }, IN(j.u)); }
      const v = OUT(j.u, Q.thing || Q.born); if (B.item && crew.lead && B.item.kind !== 'caret' && v < 1) { const p = world(j.b, B.item), hand = { ...p, x: la.x + .6 * la.w, y: la.y - .78 * la.w, rot: .1, more: 0 }; it = slot(crew.lead, port === 'along' ? R.item(hand, p, j.u, crew.lead, la, lb) : { ...p, x: crew.lead.x + lerp(.6 * la.w, p.x - lb.x, j.u), y: crew.lead.y + lerp(-.78 * la.w, p.y - lb.y, j.u) }, v); }
    }
    return { crew, still, it, lost, born: Q.born && j.u < CUTOVER ? A.item : null, was: Q, la, lb };
  };
  const raw = t => {
    const j = at(t); if (!j.b || j.port === 'into') return [j.a.ox, j.a.oy]; if (j.port === 'back' || j.port === 'clear') return [j.b.ox, j.b.oy]; const R = PORTS[j.port]; if (j.port === 'grow') { const e = E.io3(j.u); return [lerp(j.a.ox, j.b.ox, e), lerp(j.a.oy, j.b.oy, j.b.climb ? j.b.climb(t - j.b.t0) : e)]; }
    const w = travel(j, j.port), A = j.a.out(j.a.d), B = j.b.in, onItem = w.was.both && (R.see === 'item' || !w.crew.lead), p = onItem ? [w.it.x, w.it.y] : middle(w.crew.lead), a = onItem ? [A.item.x, A.item.y] : middle(w.was.a.lead), b = onItem ? [B.item.x, B.item.y] : middle(B.crew.lead), far = j.port === 'along' ? clamp((b[0] - a[0] - 400) / 100) : 0, e = lerp(E.io3(j.u), j.u * j.u * (3 - 2 * j.u), far);   // the lead has to get far ahead in the frame: an even ease, or the camera hesitates half way and a number stays at the edge
    // the camera looks ahead, but never so far that whoever falls is out of the frame
    return [p[0] - lerp(a[0], b[0], e), (j.a.oy === j.b.oy ? j.a.oy : p[1] - Math.max(Math.min(a[1], 170), lerp(a[1], b[1], e) - (R.ahead || 0) * bump(j.u)))];
  };
  /** the camera has some weight: it is always where it should be on average over a fifth of a second. On the other side of a window it starts afresh */
  const fresh = [0, ...S.filter(s => CUTS.includes(s.port)).map(s => (s.port === 'into' ? s.next.t0 : s.t1)), total + 1];
  const cam = t => { const k0 = Math.max(0, fresh.findIndex((f, i) => t >= f && t < fresh[i + 1])), lo = fresh[k0], hi = Math.min(total, fresh[k0 + 1] - 1e-6); let x = 0, y = 0, n = 0; for (let k = -4; k <= 4; k++) { const w = 5 - Math.abs(k), q = raw(clamp(t + k * .03, lo, hi)); x += q[0] * w; y += q[1] * w; n += w; } return [x / n, y / n]; };
  const put = (g, s, cx, cy, fn) => { g.save(); g.translate(s.ox - cx, s.oy - cy); fn(); g.restore(); };
  /** scene s as it is at time t of the film, in its own frame: on its own, or in the one it grew out of. own: false while a port has the lead */
  const paint = (g, s, t, own, guest) => { if (!s.host) return s.draw(g, t - s.t0, s.d, own, guest) || {}; const q = off(s); g.save(); g.translate(-q.x, -q.y); const fx = s.host.draw(g, t - s.host.t0, s.host.d, own, guestOf(s, t)) || {}; g.restore(); return fx; };
  /** any scene again, at any time of its own, filling the frame of g: for whoever wants to show the film inside the film. The scenes so far are in ctx.reel */
  ctx.replay = (g, s, t) => { const v = s.view?.(t, s.d) || {}; night(g, s.ox + s.nx + (v.x || 0), s.oy + s.ny + (v.y || 0), s.t0 + t); g.save(); again = true; paint(g, s, s.t0 + t, true); again = false; g.restore(); };
  /** who is left behind, whoever stood in front of the others (front) last */
  const behind = o => Object.entries(o).sort((a, b) => (a[1].front || 0) - (b[1].front || 0));
  const crewOn = (g, w, t, port, u) => {
    for (const [k, p] of behind(w.still)) act(g, ctx.agent, { glow: .4, ...p }, t, k.length);
    const keys = Object.keys(w.crew).reverse(); for (const k of keys) { const p = w.crew[k]; if (k === 'lead' && w.born) { item(g, { ...w.born, x: p.x, y: p.y, rot: p.rot }); continue; } const has = k === 'lead' ? [w.lost, w.it].filter(Boolean) : []; for (const q of has) if (q.under) item(g, q);
      act(g, ctx.agent, { glow: .5, ...p, arms: (k === 'lead' && !w.was.both && (hold(w.lost, w.lost?.inside) || (w.it?.inside > 0 && hold(w.it, w.it.inside)))) || LIMBS[port]?.(p, k === 'lead' ? (w.it?.inside > 0 ? null : w.it) : null, u) }, t, k.length); for (const q of has) if (!q.under) item(g, q); }
    if (w.it && !w.crew.lead) item(g, w.it);
    if (w.was.born && w.crew.lead) { const [x, y] = middle(w.crew.lead); sparks(g, x, y, (u - CUTOVER) * PORTS[port].dur, .4, 16, 170, 130, PAL.gold, 13); }
  };
  /** through a window, either way: o is the scene with the window, n what goes on behind it, and between them the lead */
  const through = (j, t) => {
    const { a, b, port, u } = j, go = port === 'into', o = go ? a : b, n = go ? b : a, k = go ? u : 1 - u, at0 = go ? o.d : 0, R = o.window(at0), Z = W / R.w, e = E.io3(k) * .75 + E.io5(k) * .25, z = Math.exp(Math.log(Z) * e), rx = R.x + R.w / 2, ry = R.y + R.h / 2, f = E.out2(e), sx = lerp(rx, CX, f), sy = lerp(ry, CY, f), m = R.w * z / W;
    const Mo = p => ({ ...p, x: sx + (p.x - rx) * z, y: sy + (p.y - ry) * z, w: p.w * z }), Mn = p => ({ ...p, x: sx + (p.x - CX) * m, y: sy + (p.y - CY) * m, w: p.w * m }), Ma = go ? Mo : Mn, Mb = go ? Mn : Mo;
    const A = a.out(a.d), B = b.in, Q = people(A, B), pa = Q.a.lead, pb = B.crew.lead; let lead = null;
    if (pa && pb) { const La = Ma(pa), Lb = Mb(pb), calm = !go || pa.state === 'sleep', q = calm ? P(u, .15, .9, E.io3) : P(u, .3, .86), p = mixPose(La, Lb, q); p.x = lerp(La.x, Lb.x, q); p.y = lerp(La.y, Lb.y, q); lead = calm ? { glow: .5, color: La.color, ...p, state: q < .5 ? pa.state : pb.state } : (p.y -= bump(q) * (120 + 60 * m), p.rot = -.2 * Math.sin(TURN * q), { glow: .5, color: La.color, ...p, state: q > 0 && q < 1 ? 'wow' : 'happy', look: [-.2, 0] }); }
    const k0 = p => (p.kind === 'caret' ? { ...p, h: p.h * (p.w ? 1 : 1) } : p), scale = go ? m : z, hold = B.item && !Q.both && lead && u > .6 ? { p: B.item, M: Mb, v: 1 - P(u, .6, .96), s: go ? m : z } : A.item && !Q.born && lead ? { p: A.item, M: Ma, v: P(u, .02, .4), s: go ? z : m } : null;
    return { go, o, n, u, z, m, rx, ry, sx, sy, at0, lead, Ma, Mb, A, B, Q, hold, k0, scale, born: Q.born && u < CUTOVER ? A.item : null };
  };
  /** the same through a window: what is not needed over there goes in before, and what is needed comes out after */
  const held = w => { if (!w.hold) return null; const { p, M, s, v } = w.hold; if (v >= 1) return null; const q = M({ ...p, w: 1 }), from = M({ ...(p === w.A.item ? w.Q.a.lead : w.B.crew.lead) }); return slot(w.lead, { ...p, x: w.lead.x + q.x - from.x, y: w.lead.y + q.y - from.y, k: (p.k ?? 1) * s }, v); };
  /** in front of what comes down, the lead steps from one place into the other */
  const step = (j, t) => { const A = j.a.out(j.a.d), B = j.b.in, Q = people(A, B), pa = Q.a.lead, pb = B.crew.lead, q = P(j.u, .12, .62), v = 1 - P(j.u, .56, .94); if (!pa || !pb) return { Q, A, B, lead: null }; const p = mixPose(pa, pb, q); p.y -= bump(q) * 150; p.rot = lerp(pa.rot || 0, pb.rot || 0, q); const lead = squash({ glow: .5, ...p, color: pa.color, state: q > 0 && q < 1 ? 'wow' : 'happy', look: [.2, .3], sx: 1, sy: 1 }, .2 * thud(j.u, .62, 12, 22)); return { Q, A, B, q, lead, it: B.item && v < 1 ? slot(lead, { ...B.item, x: lead.x + B.item.x - pb.x, y: lead.y + B.item.y - pb.y }, v) : null }; };

  /** specks in the air close by: they turn into lines when the camera is quick, and that is what makes it feel quick */
  const dust = (g, t, cx, cy) => { const q = cam(t - 1 / 60), r = cam(t + 1 / 60), vx = r[0] - q[0], vy = r[1] - q[1], v = Math.hypot(vx, vy); if (v < 14) return; g.save(); g.strokeStyle = rgba(PAL.paper, .15 * clamp((v - 14) / 40)); g.lineWidth = 6; g.lineCap = 'butt'; g.beginPath(); for (let i = 0; i < 26; i++) { const z = 1.15 + .5 * hash(i, 71), x = (((hash(i, 72) * 2600 - cx * z) % 2600) + 2600) % 2600 - 340, y = (((hash(i, 73) * TALL - cy * z) % TALL) + TALL) % TALL - 310; g.moveTo(x, y); g.lineTo(x + vx * z * 1.5, y + vy * z * 1.5); } g.stroke(); g.restore(); };

  /** In portrait there is a good deal of floor under everybody's feet. It has just rained: whatever goes on above it shines in it, in blocks of the size of a terminal's. Through a window there is another floor, so there it fades */
  let wet = null; const PX = 8, UP_TO = 688, DOWN = 480; const shine = (g, t) => {
    const j = at(t), s = j.port === 'back' ? j.b : j.a, cut = S.reduce((v, q) => (['into', 'back'].includes(q.port) ? Math.min(v, t <= q.t1 ? (q.t1 - t) / .25 : t >= q.next.t0 ? (t - q.next.t0) / .25 : 0) : v), 1); if (cut <= 0) return;
    const v = j.b ? s.view?.(s.d, s.d) || {} : s.view?.(t - s.t0, s.d) || {}, f = Math.round(FL - cam(t)[1] - s.ny - (v.y || 0)); if (f >= H - 40 || f < 200) return;
    if (!wet) { wet = document.createElement('canvas'); wet.width = W / PX; wet.height = DOWN / PX; } const m = wet.getContext('2d'), w = wet.width, h = wet.height, top = Math.max(0, f - UP_TO), part = (f - top) / UP_TO;
    m.setTransform(1, 0, 0, 1, 0, 0); m.globalAlpha = 1; m.fillStyle = '#070b22'; m.fillRect(0, 0, w, h); m.imageSmoothingQuality = 'high'; m.save(); m.scale(1, -1); m.drawImage(g.canvas, 0, top, W, f - top, 0, -h * part, w, h * part); m.restore();
    const dark = m.createLinearGradient(0, 0, 0, h); dark.addColorStop(0, rgba('#070b22', 1 - .42 * cut)); dark.addColorStop(.45, rgba('#070b22', 1 - .2 * cut)); dark.addColorStop(1, '#070b22'); m.fillStyle = dark; m.fillRect(0, 0, w, h);
    g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.imageSmoothingEnabled = false; g.globalCompositeOperation = 'lighten'; for (let r = 0; r < h; r++) g.drawImage(wet, 0, r, w, 1, PX * Math.round((.3 + r / h * 1.6) * Math.sin(r * .9 - t * 3.2)), f + 5 + r * PX, W, PX); g.restore();
  };
  function draw(g, t) {
    const fx = shoot(g, t), z = S.at(-1); if (!WIDE) shine(g, t); if (!z.ends && t >= z.t0 && o.fade !== 0) { const f = P(t - z.t0, z.d - .8, z.d - .05); if (f > 0) { g.fillStyle = rgba('#05060f', f); g.fillRect(0, 0, W, H); } } return fx;       // the last one goes out, unless it has an end of its own
  }
  function shoot(g, t) {
    const j = at(t), { a, b, port, u } = j, [cx, cy] = cam(t); let fx = {};
    if (!b) { const v = a.view?.(t - a.t0, a.d) || {}; night(g, cx + a.nx + (v.x || 0), cy + a.ny + (v.y || 0), t); put(g, a, cx, cy, () => { fx = paint(g, a, t, true); }); return a.host ? { ...fx, ...(a.after?.(g, t - a.t0, a.d) || {}) } : fx; }
    if (port === 'into' || port === 'back') {
      const w = through(j, t), { go, o, n, z, m, rx, ry, sx, sy, at0 } = w, v = o.view?.(at0, o.d) || {}, ww = W * m, hh = H * m;
      g.save(); g.translate(sx, sy); g.scale(z, z); g.translate(-rx, -ry); night(g, o.ox + o.nx + (v.x || 0), o.oy + o.ny + (v.y || 0), t); fx = paint(g, o, t, false); g.restore();
      g.save(); if (!go) g.globalAlpha *= P(1 - u, 0, .3); g.beginPath(); g.rect(sx - ww / 2, sy - hh / 2, ww, go ? hh * P(u, .02, .2) : hh); g.clip(); g.translate(sx, sy); g.scale(m, m); g.translate(-CX, -CY); const vn = n.view?.(go ? 0 : n.d, n.d) || {}; night(g, n.ox + n.nx + (vn.x || 0), n.oy + n.ny + (vn.y || 0), t); const fn = paint(g, n, t, false); g.restore();
      for (const [k, p] of behind(Object.fromEntries(w.Q.left.map(k => [k, w.Q.a[k]])))) act(g, ctx.agent, { glow: .4, ...w.Ma(p) }, t, k.length); for (const k of w.Q.there) if (k !== 'lead') act(g, ctx.agent, { glow: .4, ...w.Mb(w.B.crew[k]) }, t, k.length);
      if (w.born) { const s = go ? z : m; item(g, { ...w.born, x: w.lead.x, y: w.lead.y, w: w.born.w * s, h: w.born.h * s }); } else if (w.lead) { const it = held(w); if (it?.under) item(g, it); act(g, ctx.agent, it && hold(it, it.inside) ? { ...w.lead, arms: hold(it) } : w.lead, t, 1); if (it && !it.under) item(g, it); } if (w.Q.born && w.lead) { const [x, y] = middle(w.lead); sparks(g, x, y, u - CUTOVER, .4, 16, 120, 90, PAL.gold, 11); }
      return go ? fx : { bloom: lerp(fn.bloom ?? .5, fx.bloom ?? .5, u) };
    }
    if (port === 'clear') {
      const v = b.view?.(0, b.d) || {}, w = step(j, t); night(g, cx + b.nx + (v.x || 0), cy + b.ny + (v.y || 0), t); put(g, b, cx, cy, () => { fx = paint(g, b, t, false); }); for (const k of w.Q.there) act(g, ctx.agent, { glow: .4, ...w.B.crew[k] }, t, k.length);
      a.cover(g, u, t); if (w.lead) { dim(g, w.lead.x, w.lead.y - w.lead.w / 3, w.lead.w * 2.1, w.lead.w * 1.7, .72 * (1 - P(u, .3, .75))); const it = w.it; if (it?.under) item(g, it); act(g, ctx.agent, { ...w.lead, arms: (it && hold(it, it.inside)) || (u < .7 ? [[1, .62, .95, true], [-1, -.62, .95, true]] : []) }, t, 1); if (it && !it.under) item(g, it); }
      return { bloom: fx.bloom ?? .5 };
    }
    const nx = a.nx + (a.view?.(a.d, a.d).x || 0), ny = a.ny + (a.view?.(a.d, a.d).y || 0);
    if (port === 'grow') { night(g, cx + nx, cy + ny, t); put(g, a, cx, cy, () => { fx = paint(g, a, t, true, guestOf(b, t)); }); return { ...fx, ...(b.after?.(g, t - b.t0, b.d) || {}) }; }
    const w = travel(j, port); night(g, cx + nx, cy + ny, t); dust(g, t, cx, cy); put(g, a, cx, cy, () => { fx = paint(g, a, t, false); }); put(g, b, cx, cy, () => { paint(g, b, t, false); });
    g.save(); g.translate(-cx, -cy); if (w.it && w.was.both) { const past = q => { const z = travel({ ...j, u: clamp(q) }, port).it; return [z.x, z.y]; }; if (port !== 'along') trail(g, past, u, .16, PAL.gold, 9, 11); else if (w.it.kind === 'caret') streak(g, past, u, w.it); } crewOn(g, w, t, port, u); g.restore();
    return fx;
  }
  /** what a quick cursor leaves behind: a line of light along the floor, gone in a moment */
  const streak = (g, f, u, it) => { for (let k = 1; k <= 26; k++) { const q = u - k * .012; if (q < 0) break; const [x, y] = f(q), h = it.h * .62 * (1 - k / 28); g.fillStyle = rgba(PAL.paper, .34 * (1 - k / 27)); g.fillRect(x - 24, y - h, 44, h); } };
  /** where the lead and the thing in hand are on the frame, at any moment, for the test that nothing jumps */
  const track = t => {
    const j = at(t), [cx, cy] = cam(t), rel = p => p && [p.x - cx, p.y - cy, p.w ?? 0], flat = p => p && [p.x, p.y, p.w ?? 0];
    if (j.b) {
      const seen = p => p && [p.x, p.y, p.inside || 0]; if (j.port === 'into' || j.port === 'back') { const w = through(j, t); return { where: j.port, lead: flat(w.lead), item: w.lead && seen(held(w)) }; } if (j.port === 'clear') { const w = step(j, t); return { where: 'clear', lead: flat(w.lead), item: seen(w.it) }; }
      if (j.port === 'grow') { const s = j.b, p = s.own(t - s.t0).lead; return { where: 'grow', lead: rel(world(s, p)) }; } const w = travel(j, j.port); return { where: j.port, lead: rel(w.crew.lead), item: w.it && [w.it.x - cx, w.it.y - cy, w.it.inside || 0], lost: w.lost && [w.lost.x - cx, w.lost.y - cy, w.lost.inside || 0] };
    }
    const q = j.a.own?.(t - j.a.t0, j.a.d); return { where: j.a.id, lead: q && rel(world(j.a, q.lead)), item: q?.item && rel(world(j.a, q.item)) };
  };
  // the stage wants scenes that begin on a beat; the picture does not care where they are cut, because it is one shot
  const cuts = S.map((s, i) => (!i ? 0 : S[i - 1].port === 'grow' ? Math.round(S[i - 1].t1) : Math.round((S[i - 1].t1 + s.t0) / 2))).concat(total);
  // what goes into the window or comes out of it rustles, and it snaps on the beat
  return { S, left, total, draw, track, cam, paint, claims: S.flatMap(s => s.claims || []), scenes: S.map((s, i) => ({ id: s.id, dur: cuts[i + 1] - cuts[i], cues: [], draw: (g, t) => draw(g, cuts[i] + t) })), sfx: s => S.forEach(q => { q.sfx?.(s, q.t0, q.d); if (q.port && q.port !== q.native) PORTS[q.port].sfx?.(s, q.t1); if (!q.port || q.port === 'grow') return; const Q = people(q.out(q.d), q.next.in), w = PORTS[q.port].dur; if (Q.both) return; if (Q.thing) paper(s, q.t1 + .25, .8, 0); if (q.next.in.item && q.next.in.item.kind !== 'caret') paper(s, q.t1 + w * (q.port === 'clear' || Q.thing || Q.born ? .75 : .5)); }) };
}
