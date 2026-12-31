// They throw letters to one another: what agents pass to each other. The lead comes along with one and throws it, the next one catches it, one with every beat. The third goes too far: it brushes past the lead's fingers and drops,
// and the smallest of them, who is only just arriving, throws itself flat on the ground and has it a hand's breadth above. Then everybody throws at once, quicker and quicker, until the sky is full, and all of it comes down on the first beat of a bar:
// a pile for each, the tallest for the smallest, and for the lead the golden one that has come from far away. There is something to do in it, and it goes on with that.
// Every catch is one of the number, as long as there is room for them all in the sky: see ROOM.
import { WIDE, W, CX, lay, PAL, TAU, E, P, clamp, lerp, hash, rgba, glow, fmtInt, numGrid } from '/engine/index.js';
import { FL, about, act, around, bump, glance, item, land, letter, middle, sheet, slot, sparks, squash, tallUp, tell, thud, trail } from '../base.js';
import { T, counted } from '../words.js';
import { WARM } from '../props.js';

const Y = FL + 6, { sin, cos, PI, exp } = Math;
// the beats. The third letter is past the fingers at MISS and in the hands of the smallest at DIVE. GO: the golden one sets out. NUM: the first beat of a bar
const FIRST = [[.5, 1], [1, 1.5], [1.5, 2]], MISS = 2, DIVE = 2.5, UP = 3, GO = 3.25, NUM = 4, OPEN = 4.5, SPILL = 5, DONE = 5.5, AIR = .42, MOST = 16, SKY = lay(30, 40), ROOM = 3 + MOST + SKY + 1;
// nothing flies higher than CEIL: the words are above it. BIG, MID, LOW: how large a letter is while it is the only one, while there are some, and when there are many
const CEIL = lay(806, 392), BIG = lay(.74, .82), MID = lay(.52, .6), LOW = lay(.48, .6);
const WHO = [[lay(128, 292), lay(172, 212)], [lay(332, 626), lay(122, 156)], [CX, lay(204, 240)], [lay(742, 1294), lay(102, 128)], [lay(950, 1628), lay(172, 212)]].map(([x, w]) => ({ x, w, top: Y - w * .74 })), [, , ME, TINY] = WHO;
// where the smallest is when it sees what happens, where the letter would have hit the ground, and what the lead holds in the end: a page, and by then it is done with it (the popcorn machine takes such a sheet, with the tick on it)
const SPOT = lay(846, 1440), DROP = { x: lay(664, 1136), y: FL - 40 }, HAND = { kind: 'letter', x: CX + .64 * ME.w, y: ME.top - .1 * ME.w, k: BIG, rot: .1 }, PAGE = { kind: 'sheet', ok: 1, x: CX + lay(.5, .6) * ME.w, y: ME.top - lay(.2, .06) * ME.w, k: lay(.88, 1.08), rot: .1 };

/** a way through the air: from a to b, and half way it is at m */
const fly = (a, b, m) => { const c = [2 * m[0] - (a[0] + b[0]) / 2, 2 * m[1] - (a[1] + b[1]) / 2]; return u => { const v = 1 - u; return [v * v * a[0] + 2 * u * v * c[0] + u * u * b[0], Math.max(CEIL, v * v * a[1] + 2 * u * v * c[1] + u * u * b[1])]; }; };

export function letters(ctx) {
  const { D, agent, agents, lead } = ctx, n = D.team?.talk; if (!(n >= 20)) return null;
  // everybody has a colour of their own as long as there are enough; whoever has the lead's is a shade darker
  const others = agents.filter(a => a !== lead), pool = others.length > 3 ? others : [...others, lead], tint = [0, 1, 2, 3].map(k => { const a = pool[k % pool.length]; return { color: a.color, dim: a === lead ? [.34, .5, .56, .34][k] : 0 }; }), hue = [tint[0], tint[1], { color: lead.color, dim: 0 }, tint[2], tint[3]];
  const from = (i, s) => [WHO[i].x + s * WHO[i].w * .5, WHO[i].top - WHO[i].w * .3], to = i => [WHO[i].x, WHO[i].top - .2 * WHO[i].w - 14], reach = [CX + lay(16, 20), ME.top - .5 * ME.w - 30];

  // ---------- the first three ----------
  const mail = [[2, 0], [4, 2], [0, 2]].map(([a, b], k) => { const p = k ? from(a, Math.sign(WHO[b].x - WHO[a].x)) : [HAND.x, HAND.y], q = k === 2 ? reach : to(b); return { a, b, t0: FIRST[k][0], t1: FIRST[k][1], k: BIG, lost: k === 2, f: fly(p, q, [lerp(p[0], q[0], k === 2 ? .52 : .5), CEIL + [14, 4, 20][k]]) }; });
  // ---------- everybody at once. One by one, but quicker and quicker ----------
  const few = Math.min(MOST, Math.max(5, Math.round((n - 3) * .36))); let was = '';
  for (let k = 0; k < few; k++) {
    const t1 = 2.9375 + Math.round(11 * (k / (few - 1)) ** .8) / 16, t0 = t1 - AIR; let a = 0, b = 4; for (let j = 0; j < 30; j++) { a = Math.floor(hash(k, j, 1) * 5); b = Math.floor(hash(k, j, 2) * 5); if (a !== b && a + '-' + b !== was && !(t0 < UP && (a === 3 || t1 < UP + .2 && b === 3)) && !(t1 > 3.4 && b === 2)) break; } was = a + '-' + b;
    const p = from(a, Math.sign(WHO[b].x - WHO[a].x)), q = to(b), far = Math.abs(p[0] - q[0]) / (WHO[4].x - WHO[0].x); mail.push({ a, b, t0, t1, k: MID, f: fly(p, q, [(p[0] + q[0]) / 2, CEIL + lay(210, 150) * (1 - far) + 60 * hash(k, 4)]) });
  }
  // one of them is the letter that was saved: the smallest throws it back, all the way over the others
  { const q = mail.slice(3).reduce((a, b) => (Math.abs(b.t1 - UP - .4375) < Math.abs(a.t1 - UP - .4375) ? b : a)), p = from(3, 1), e = to(0); Object.assign(q, { a: 3, b: 0, t0: UP, t1: UP + .4375, k: BIG, back: 1, f: fly(p, e, [(p[0] + e[0]) / 2, CEIL + lay(40, 20)]) }); }
  // ---------- and then all that are left. They meet up there, each in a place of its own, and come down on one beat, one on top of the other ----------
  const sky = Math.min(SKY, n - 4 - few), turn = [3, 0, 4, 1, 3, 4, 0, 1, 3], pile = [0, 0, 0, 0, 0], STEP = lay(11, 13), up = Array.from({ length: sky }, (_, k) => ({ x: lerp(70, W - 70, (k * .618034 + .31) % 1), y: lerp(CEIL + 14, lay(1080, 610), hash(k, 8)) }));
  for (let go = 0; go < 60; go++) { const dx = lay(82, 104), dy = lay(62, 70); for (let i = 0; i < sky; i++) { for (let j = i + 1; j < sky; j++) { const a = up[i], b = up[j], x = (b.x - a.x) / dx || .01 * (j - i), y = (b.y - a.y) / dy || .01, l = Math.hypot(x, y); if (l >= 1) continue; const f = (1 - l) / l * .5; a.x -= x * f * dx; a.y -= y * f * dy; b.x += x * f * dx; b.y += y * f * dy; } up[i].x = clamp(up[i].x, lay(80, 150), W - lay(80, 150)); up[i].y = clamp(up[i].y, CEIL + 8, lay(1110, 640)); } }
  const heap = up.map((m, k) => { const b = turn[k % turn.length], j = pile[b]++, a = Math.floor(hash(k, 6) * 5), t0 = 3.28 + .2 * hash(k, 7), rot = .34 * (hash(k, 9) - .5), at = [WHO[b].x + lay(16, 22) * (hash(k, 10) - .5), WHO[b].top - 40 - j * STEP]; return { a, b, j, t0, t1: NUM, k: LOW, rot, at, f: fly(from(a, Math.sign(m.x - WHO[a].x) || 1), at, [m.x, m.y]) }; });
  // ---------- the golden one ----------
  const end = [CX, ME.top - .22 * ME.w - 24], gold = fly([lay(-120, -160), lay(1010, 620)], end, [lerp(-140, CX, .5), CEIL + lay(66, 40)]);
  const ends = mail.map(m => (m.lost ? DIVE : m.t1)).sort((a, b) => a - b), so = t => ends.reduce((v, e) => v + (t >= e - 1e-6), 0);
  const count = t => { if (t >= NUM) return n; const c = so(t); return n <= ROOM || c <= 3 ? c : Math.floor(exp(lerp(Math.log(4), Math.log(n * .92), clamp((Math.floor(t * 20) / 20 - 2.9) / 1.1) ** .9))); };

  /** the third letter once it is past the fingers: it drops, and then it goes where the smallest goes */
  const third = t => { if (t < DIVE) { const u = P(t, MISS, DIVE); return [lerp(reach[0], DROP.x, u) + 12 * sin(u * 13) * (1 - u), lerp(reach[1], DROP.y, 1.5 * u * u - .5 * u), 9 * u]; } const p = tiny(t), [x, y] = middle(p), v = P(t, 2.72, 2.95); return [lerp(x - 1.02 * p.w, x + .5 * p.w, v), lerp(DROP.y, TINY.top - .3 * p.w - 50 * bump(P(t, 2.7, UP)), v), lerp(9, 6.5, v)]; };
  /** where the smallest is: running, flat on its belly, and up again */
  const tiny = t => {
    const w = TINY.w, lie = [DROP.x + 1.02 * w - lay(12, 26) * P(t, DIVE, DIVE + .2, E.out2), Y - .5 * w]; if (t < 2.12) { const v = P(t, 1.5, 2); return { x: lerp(W + w, SPOT, v), y: Y - 44 * Math.abs(sin(v * PI * 3)), w, rot: v < 1 ? -.1 : 0 }; }
    if (t < 2.72) { const u = P(t, 2.12, DIVE), v = E.out2(u); return about(lerp(SPOT, lie[0], u), lerp(Y - .37 * w, lie[1], u) - lay(70, 84) * bump(u), -1.4 * v, w); } const u = P(t, 2.72, UP); return about(lerp(lie[0], TINY.x, u), lerp(lie[1], Y - .37 * w, u) - 60 * bump(u), -1.4 * (1 - E.out2(u)), w);
  };
  const sway = (i, t) => (t < NUM ? 0 : i === 3 ? (t < SPILL ? -(.45 + .85 * (t - NUM)) * sin((t - NUM) * 1.5 * PI) : 1.3 * exp(-(t - SPILL) * 9)) : .3 * sin((t - NUM) * PI + (i > 2 ? 0 : PI)));
  /** where a letter of a pile is, and how it is turned. That of the smallest leans further and further, and then it slides off, from the top down. One stays where it is, on its head */
  const lies = (q, t, p) => {
    const h = q.j / Math.max(1, pile[q.b] - 1), at = t => { const s = sway(q.b, t), press = 1 - .4 * thud(t, NUM, 9, 20); return [q.at[0] + s * h ** 1.5 * lay(46, 54), WHO[q.b].top - 40 - q.j * STEP * press, q.rot + s * h * .2]; }, [x, y, a] = at(q.b === 3 ? Math.min(t, SPILL) : t), go = SPILL + .03 * (pile[3] - 1 - q.j);
    if (q.b !== 3 || t < go) return [x + p.x - WHO[q.b].x, y + p.y - Y, a]; if (!q.j) { const v = P(t, go, go + .16); return [lerp(x, p.x - .1 * p.w, v), lerp(y, p.y - .78 * p.w, v), lerp(a, -.2, v)]; }
    const u = P(t, go, go + .34), side = q.j % 3 ? -1 : 1, x1 = TINY.x + side * TINY.w * (.62 + .5 * hash(q.j, 21)), y1 = FL - 26 - 14 * hash(q.j, 22), hit = t < go + .34 ? 0 : 14 * bump(P(t, go + .34, go + .5)); return [lerp(x, x1, E.out2(u) * .6 + u * .4), lerp(y, y1, u * u) - 26 * bump(u) - hit, lerp(a, .7 * (hash(q.j, 23) - .5) + side * TAU * (q.j % 2), u)];
  };

  // ---------- who does what ----------
  const pose = (i, t, d) => {
    const a = WHO[i], w = a.w, p = { x: a.x, y: Y, w, rot: 0, ...hue[i], state: 'idle', look: [0, -.3], glow: i === 2 ? .5 : .3, arms: [] }, hop = 9 * Math.abs(sin(t * TAU)), hand = (s, x, y) => p.arms.push([s, x, y]);
    if (i === 1) { const v = P(t, .75, 1.25); if (v <= 0) return null; p.x = lerp(-w, a.x, v); p.y -= 40 * Math.abs(sin(v * PI * 3)); p.state = 'happy'; if (v < 1) p.rot = .1; squash(p, .16 * thud(t, 1.25)); }
    if (i === 3) { if (t <= 1.5) return null; Object.assign(p, tiny(t)); } const free = i === 3 && t < UP; if (!free) p.y -= hop;
    // the eyes are on whatever is in the air
    const now = mail.filter(m => t >= m.t0 && t < m.t1).at(-1), see = t >= MISS && t < UP ? third(t) : t > 3.3 && t < NUM ? (i === 2 ? gold(P(t, GO, NUM)) : [a.x, 0]) : now ? now.f(P(t, now.t0, now.t1)) : null; if (see) p.look = [clamp((see[0] - p.x) / 320, -1, 1), clamp((see[1] - a.top) / 260, -1, 1)];
    if (t > MISS - .06 && t < DIVE + .04) p.state = 'wow'; else if (t < NUM && (t > 3.4 || i === 3)) p.state = t > 3.6 ? 'wow' : 'happy';
    if (free) {
      if (t < 2.12) { squash(p, .24 * P(t, 2.02, 2.12)); if (t > 1.9) for (const s of [-1, 1]) hand(s, p.x + s * .66 * w, p.y - .9 * w); }
      else { const [x, y] = third(t), [cx, cy] = middle(p), v = t < DIVE ? P(t, 2.12, 2.4) : 1; if (t < 2.72) for (const s of [-1, 1]) hand(s, lerp(cx + s * .5 * w, t < DIVE ? cx - 1 * w : x + 20, v), lerp(cy, t < DIVE ? cy + .06 * w + s * 14 : y + s * 16, v)); else { hand(1, x - 4, y + 18); hand(-1, cx - .74 * w, cy - .6 * w); } squash(p, .14 * thud(t, DIVE)); if (t > DIVE + .04) p.state = 'happy'; } return p;
    }
    // throwing: one arm goes up, and all of it leans that way. Catching: both hands
    const out = [...mail, ...heap].filter(m => m.a === i && t > m.t0 - .24 && t < m.t0 + .2 && (t < MISS || t > DIVE)), got = mail.filter(m => m.b === i && t > m.t1 - .3 && t < m.t1 + .2);
    if (i === 2 && t > MISS - .3 && t < MISS + .34) { const v = bump(P(t, MISS - .2, MISS + .26)), g = P(t, MISS - .3, MISS - .06) * (1 - P(t, MISS + .16, MISS + .34)); p.y -= .24 * w * v; for (const s of [-1, 1]) hand(s, lerp(a.x + s * .5 * w, reach[0] + s * 26 - 8, g), lerp(a.top + 40, reach[1] + 34, g)); squash(p, .16 * thud(t, MISS + .26) - .1 * v); return p; }
    if (t < 3.6 || i !== 2) {
      if (out.length && t < 3.6) { const all = t > 3.24, m = out.at(-1), v = t < m.t0 ? P(t, m.t0 - .24, m.t0) * .5 : lerp(1, 0, P(t, m.t0 + .06, m.t0 + .2)), s = Math.sign(m.f(.5)[0] - a.x) || 1; p.state = 'happy'; p.rot = all ? 0 : s * .1 * v; for (const q of all ? [-1, 1] : [s]) hand(q, a.x + q * w * (.4 + .16 * v), p.y - w * (.86 + .22 * v)); }
      if (got.length) { const m = got.at(-1), v = P(t, m.t1 - .3, m.t1 - .06) * (1 - P(t, m.t1 + .1, m.t1 + .2)); if (!p.arms.length) for (const s of [-1, 1]) hand(s, a.x + s * .3 * w, p.y - w * lerp(.6, .9, v)); p.state = 'happy'; squash(p, .13 * thud(t, m.t1)); }
    }
    if (t > 3.56 && i !== 2) { const v = P(t, 3.56, 3.8), k = sway(i, t); p.x += .3 * STEP * k; p.arms = [-1, 1].map(s => [s, p.x + s * w * .33, p.y - w * lerp(.6, .84, v)]); squash(p, .24 * thud(t, NUM, 9, 20)); if (t >= NUM) { p.state = i === 3 ? 'wow' : 'happy'; p.look = t < OPEN ? [0, -1] : i === 3 ? [k, -1] : [Math.sign(CX - a.x) * .8, -.2]; }
      if (i === 3 && t > SPILL) { const u = P(t, SPILL, SPILL + .6); p.state = u < 1 ? 'wow' : 'happy'; p.look = [0, .3]; p.arms = u < 1 ? [-1, 1].map(s => [s, p.x + s * w * (.62 + .08 * sin(t * 40)), p.y - w * (.7 + .2 * sin(t * 33 + s))]) : []; squash(p, .2 * thud(t, SPILL + .16)); } }
    if (i === 2 && t > 3.6) {
      const v = P(t, 3.68, 3.9), o = P(t, OPEN, OPEN + .3, E.io3), [x, y] = end; squash(p, -.12 * bump(P(t, 3.7, NUM + .06)) + .22 * thud(t, NUM + .02)); p.look = t < NUM ? p.look : [.4, -.5]; p.state = t < NUM ? 'wow' : 'happy';
      p.arms = v > 0 ? [[1, lerp(lerp(a.x + .5 * w, x + 44, v), PAGE.x - 6, o), lerp(lerp(a.top + 40, y + 26, v), PAGE.y + 46, o)], [-1, lerp(lerp(a.x - .5 * w, x - 44, v), a.x - .68 * w, o), lerp(lerp(a.top + 40, y + 26, v), a.top + .1 * w - 14 * o * sin(t * TAU), o)]] : [];
    }
    return p;
  };
  const plain = { x: CX, y: Y, w: ME.w, rot: 0, color: lead.color, state: 'happy' };
  const leadAt = (t, d) => { if (t <= 0 || t >= d) return { ...plain }; const p = pose(2, t, d); squash(p, .16 * thud(t, 0, 11, 20)); if (t < .5) { p.state = 'happy'; p.arms = [[1, HAND.x - 6, HAND.y + 34]]; } return p; };

  const str = fmtInt(n), words = T.talk, cols = numGrid(str, 30).cols, [px, cell, { x0, xn, row }] = [[88, 6], [76, 5], [64, 4]].map(([a, u]) => { const q = around(words, str, a), v = cols * (6 - u) / 2; return [a, u, { ...q, x0: q.x0 + v, xn: q.xn + v, x1: q.x1 - v }]; }).find(([, u, q]) => u === 4 || q.x1 - q.x0 <= 1690);
  return {
    id: 'letters', peak: NUM + .25, enters: ['along'], leaves: ['along', 'up'], y: 0, in: { crew: { lead: plain }, item: { ...HAND, c: lead.color } }, out: () => ({ crew: { lead: plain }, item: PAGE }), claims: [{ say: str, is: 'team.talk' }],
    own: (t, d) => ({ lead: leadAt(clamp(t, 0, d), d), item: t < .5 ? { ...HAND, c: lead.color } : t > OPEN + .3 ? { ...PAGE, ok: P(t, DONE - .12, DONE) } : null }),
    draw(g, t, d, own) {
      const jolt = t < NUM ? 0 : 11 * exp(-(t - NUM) * 9) * sin((t - NUM) * 62); g.save(); g.translate(0, jolt); if (t >= NUM) glow(g, CX, ME.top, lay(420, 620), PAL.gold, .1 + .22 * exp(-(t - NUM) * 2.4));
      const who = WHO.map((_, i) => (i === 2 ? (own ? leadAt(t, d) : null) : pose(i, t, d)));
      // whoever is still running in does it behind the others
      // whoever writes one pulls it up out of its own window, and whoever has caught one puts it in there: nothing turns up out of nowhere, and nothing vanishes. So does the lead with the envelope of the golden one
      const inHand = i => [...mail.filter(q => (q.a === i && i !== 2 && q.k === BIG && !q.back && t > q.t0 - .42 && t < q.t0) || (q.b === i && !q.lost && t >= q.t1 && t < q.t1 + .24)).map(q => {
        const sent = q.a === i && t < q.t0, [x, y] = q.f(sent ? 0 : 1); return slot(who[i], { kind: 'letter', x, y: y - (Y - who[i].y) * sent, k: q.k, rot: 0, c: q.back ? hue[0].color : hue[q.a].color }, sent ? 1 - P(t, q.t0 - .42, q.t0 - .06) : P(t, q.t1, q.t1 + .24)); }),
      ...(i === 2 && own && t > OPEN && t < OPEN + .4 ? [slot(who[2], { kind: 'letter', x: end[0], y: end[1], k: lay(1.1, 1.3), rot: 0, c: lead.color, open: 1 }, P(t, OPEN, OPEN + .4))] : [])];
      for (const i of t < 2.3 ? [1, 3, 0, 4, 2] : [1, 0, 4, 2, 3]) if (who[i]) { const has = inHand(i); for (const q of has) if (q.under) item(g, q); act(g, agent, who[i], t, i * 7 + 1); for (const q of has) if (!q.under) item(g, q); }
      // the piles. They lean, and the higher up the more
      if (t >= NUM) for (const q of heap) { const [x, y, a] = lies(q, t, who[q.b]); letter(g, x, y, q.k, a, hue[q.a].color); }
      // everything that is in the air
      for (const q of [...mail, ...heap]) {
        const c = hue[q.a].color, mine = q.a === 2 && !own; if (q.t1 !== NUM && t >= q.t1) { if (!q.lost) sparks(g, ...q.f(1), t - q.t1, .3, 9, 74, 52, c, 11); continue; }
        if (t < q.t0) continue;
        if (mine || t >= q.t1) continue; const u = (t - q.t0) / (q.t1 - q.t0), [x, y] = q.f(u), many = q.t1 === NUM; trail(g, q.f, u, many ? .2 : .42, c, many ? 5 : 8, many ? 8 : 11);
        const [x1, y1] = q.f(Math.min(1, u + .04)), [x2, y2] = q.f(Math.max(0, u - .04)); letter(g, x, y, q.k, many ? lerp(Math.atan2(y1 - y2, Math.abs(x1 - x2) + 30) * .5 * Math.sign(x1 - x2 || 1), q.rot, u * u) : Math.atan2(y1 - y2, Math.abs(x1 - x2)) * .55 * Math.sign(x1 - x2 || 1), q.back ? hue[0].color : c);
      }
      if (t >= MISS && t < UP) { const [x, y, a] = third(t); if (t < DIVE) for (let k = 1; k < 7; k++) { const b = t - k * .03; if (b < MISS) break; const [u, v] = third(b); g.fillStyle = rgba(WARM, .6 * (1 - k / 7)); g.fillRect(u - 5, v - 5, 10, 10); } glow(g, x, y, 90, WARM, .5); letter(g, x, y, BIG, a, hue[0].color); }
      sparks(g, DROP.x, FL, t - DIVE, .4, 13, 170, 74, WARM, 13, 0, PI);
      if (t < .5 && own) letter(g, HAND.x, HAND.y - 8 * Math.abs(sin(t * TAU)) * P(t, 0, .1), HAND.k, HAND.rot, lead.color);
      if (t > GO && own) {
        const u = P(t, GO, NUM), [x, y] = gold(u); if (t < NUM) { trail(g, gold, u, .36, PAL.gold, 12, 15); glow(g, x, y, 170, PAL.gold, .5); letter(g, x, y, lay(1.1, 1.3), lerp(-.3, 0, u), lead.color); }
        else { const o = P(t, OPEN, OPEN + .3, E.io3), a = P(t, OPEN - .2, OPEN), k = lay(1.1, 1.3), lift = own ? 9 * Math.abs(sin(t * TAU)) * (1 - o) : 0, sx = lerp(x, PAGE.x, o), sy = lerp(y - 58 * a, PAGE.y, o) - 50 * bump(o) - lift; glow(g, x, y, 190, PAL.gold, .5 * exp(-(t - NUM) * 1.6)); if (t > OPEN) sheet(g, sx, sy, lerp(.86, PAGE.k, o), lerp(0, PAGE.rot, o), P(t, DONE - .12, DONE)); else if (a > 0) sheet(g, sx, sy, .86, 0); if (t <= OPEN) letter(g, x, y - lift, k, 0, lead.color, a); }
      }
      if (t >= NUM) { for (const [a, b] of [[-.5, .7], [PI - .7, PI + .5]]) { sparks(g, CX, end[1], t - NUM, .75, 13, lay(430, 720), lay(250, 230), PAL.gold, 18, a, b); sparks(g, CX, end[1], t - NUM - .07, .65, 10, lay(300, 500), lay(180, 170), PAL.pink, 15, a, b); } for (const i of [0, 1, 3, 4]) sparks(g, WHO[i].x, FL, t - NUM, .4, 9, .8 * WHO[i].w, 50, WARM, 12, 0, PI); }
      g.restore();
      const now = fmtInt(count(t)), SHOW = FIRST[0][1], al = P(t, SHOW - .02, SHOW + .06), said = counted(count(t), words[1]); if (!WIDE) tell(g, t, NUM, now, words, { h: tallUp(str), from: SHOW, now, count: () => said, off: d + .25 });
      else if (al > 0) { const wide = numGrid(now, 30).cols * cell, push = t < NUM ? 0 : .08 * wide * exp(-(t - NUM) * 12); if (words[0]) glance(g, words[0], x0 - push, 264, px, { alpha: al }); glance(g, said, xn + wide + 26 + push, 264, px, { alpha: al }); land(g, Math.max(t, NUM), NUM, now, '', xn, 264 - 30 * cell, 30 * cell, { row: t < NUM ? null : row, kick: t < NUM ? 0 : .16, alpha: al }); }
      return { bloom: .5, flash: t >= NUM ? .26 * exp(-(t - NUM) * 9) : 0, flashColor: PAL.gold };
    },
    sfx(s, t0, d) {
      const N = [57, 60, 62, 64, 67, 69, 72, 74, 76, 79, 81, 84], pan = i => clamp((WHO[i].x - CX) / 1100, -.6, .6); s.stamp(t0, .5);
      FIRST.forEach(([a, b], k) => { const m = [64, 69][k], q = mail[k]; s.flip(t0 + a, .3); s.whoosh(t0 + a, b - a, .35, true); if (k < 2) { s.stamp(t0 + b, .4); s.pluck(t0 + b, m, .9, .3, pan(q.b)); s.bell(t0 + b, m + 12, .3, .7, pan(q.b)); } });
      // past the fingers, and down: nothing but a note that sinks. Then a hand's breadth above the ground
      s.tick(t0 + MISS, 1, true); s.tape(t0 + MISS + .04, .42, .5); s.whoosh(t0 + 2.12, .38, .5, true); s.stamp(t0 + DIVE, .9); s.pluck(t0 + DIVE, 57, .9, .3, .2); s.pluck(t0 + DIVE, 72, .8, .3, .2); s.bell(t0 + DIVE, 84, .35, .8, .1); s.pop(t0 + 2.75, 69, .5, .3);
      let at = -9; mail.slice(3).forEach((m, k, all) => { if (m.t1 - at < .05) return; at = m.t1; const q = N[Math.min(11, Math.floor(3 + 9 * k / all.length))]; s.pluck(t0 + m.t1, q, .5, .16, pan(m.b)); s.pop(t0 + m.t1, q + 12, .3, pan(m.b)); if (k % 3 === 0) s.stamp(t0 + m.t1, .25); }); for (const a of [2.5, 2.75, 3]) s.whoosh(t0 + a, .36, .3, true);
      s.whoosh(t0 + GO, NUM - GO, .7, true); s.whoosh(t0 + 3.5, .5, .5, false); s.stamp(t0 + NUM, 1.1); s.impact(t0 + NUM, .9); s.crash(t0 + NUM, .4, 1.4); [69, 76, 81].forEach((m, k) => s.bell(t0 + NUM + k * .02, m, .5 - .08 * k, 1.5, (k % 2 ? 1 : -1) * .3)); s.sparkle(t0 + NUM + .06, .5, 84);
      s.flip(t0 + OPEN, .5); s.flip(t0 + OPEN + .125, .4); s.pluck(t0 + OPEN + .25, 76, .5, .2, 0); s.tick(t0 + DONE, .8); s.bell(t0 + DONE, 81, .35, .8, .1); s.whoosh(t0 + SPILL, .36, .4, false); for (let j = 0; j < Math.min(6, pile[3] - 1); j++) s.pop(t0 + SPILL + .3 + j * .0625, [76, 72, 69, 67, 64, 60][j], .35, .3); if (ctx.by?.out === 'along') s.whoosh(t0 + d, .8, .45, true);
    },
  };
}
