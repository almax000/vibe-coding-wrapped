// A board, and on it a race: every model has a bar, and the months go by faster and faster. Whoever is ahead is on top. Then all the models of one
// maker find each other, so that in the end Claude stands beside GPT, and the line that was used most is hammered in, version by version.
import { W, CX, PAL, E, P, F, clamp, lerp, hash, mix, rgba, glow, measure } from '/engine/index.js';
import { FL, S8, S16, act, bump, glance, item, land, middle, say, sparks, squash, thud } from '../base.js';
import { T, month } from '../words.js';

const Y = FL + 6, ROWS = 7, X0 = 520, XR = 1760, TOP = 186, PITCH = 82, BARH = 52, PAIR = 1.75, LAST = 2.5, TOPIC = T.models, END = 150;
const HUE = { Opus: '#ff7038', Fable: '#ffb562', Sonnet: '#ffcf9a', Haiku: '#ffe2c4', GPT: '#eef1ff', Claude: '#ff7038' }, OTHER = '#7486e8', TOLD = T.tokens;
// when a month is over: slow at first, then quicker and quicker
const TICKS = n => { const o = []; let t = -.5; for (let i = 0; i < n; i++) { o.push(t); t += i < 3 ? S8 : i < 8 ? S16 * 1.5 : S16; } const k = (PAIR - .25 + .5) / (t + .5); return o.map(a => -.5 + (a + .5) * k); };

export function models(ctx) {
  const { D, agent, agents, lead, have, by } = ctx, race = D.tokens?.race?.months, all = D.tokens?.models || [], fam = (D.tokens?.families || []).filter(f => f.share >= .03).slice(0, 3), best = D.tokens?.line; if (!have('tokens') || !best || !(race?.length >= 3) || all.length < 4 || fam.length < 2) return null;
  // the calendar, with the months nothing is left of in it: they go by, and nothing moves
  const ymd = race.map(r => r.ym), months = []; for (let [y, m] = ymd[0].split('-').map(Number); ;) { const s = `${y}-${String(m).padStart(2, '0')}`; months.push(s); if (s === ymd.at(-1) || months.length > 60) break; if (++m > 12) { m = 1; y++; } }
  const at = TICKS(months.length), step = i => (at[i + 1] ?? PAIR - .125) - at[i], name = all.map(m => m.name), color = m => HUE[m.line] || OTHER;
  const sum = name.map(n => { let a = 0; return [0, ...months.map(s => (a += race.find(r => r.ym === s)?.by[n] || 0))]; });
  /** how much of model i there is at time t, and who is where. Places are changed quickly, not at once */
  const much = (i, t) => { let k = 0; while (k < months.length - 1 && t >= at[k + 1]) k++; return lerp(sum[i][k], sum[i][k + 1], P(t, at[k], at[k] + step(k), E.out2)); };
  const placeAt = t => { const v = name.map((_, i) => much(i, t)), o = v.map((_, i) => i).sort((a, b) => v[b] - v[a] || a - b), r = []; o.forEach((i, k) => { r[i] = v[i] > 0 ? k : 99; }); return r; };
  const place = (i, t) => { let a = 0, n = 0; for (let k = 0; k < 6; k++) { const r = placeAt(t - k * .028)[i]; a += Math.min(r, ROWS + 1); n++; } return a / n; }, most = t => Math.max(...name.map((_, i) => much(i, t)), 1);
  const LEN = XR - X0 - 60, len = (i, t) => much(i, t) / most(t) * LEN * lerp(.52, 1, P(t, -.6, PAIR - .25));
  // the makers, as they stand in the end: a line of writing, and under it a bar made of all their models. In the first of them the line that was used most comes first
  const TOTAL = all.reduce((a, m) => a + m.tokens, 0), big = Math.max(...fam.map(f => f.share)), WIDE = XR - END, SET = [{ y: 352, h: 128 }, { y: 600, h: 104 }, { y: 768, h: 40 }], home = new Map(), lines = [];
  fam.forEach((f, q) => {
    const own = all.map((m, i) => i).filter(i => all[i].family === f.name), sumOf = l => own.reduce((a, i) => a + (all[i].line === l) * all[i].tokens, 0), order = [...new Set(own.map(i => all[i].line))].sort((a, b) => sumOf(b) - sumOf(a)); let x = END;
    for (const l of order) { const from = x, top = !q && l === best.name; own.filter(i => all[i].line === l).sort((a, b) => all[b].tokens - all[a].tokens).forEach((i, k) => { const w = all[i].tokens / TOTAL / big * WIDE; home.set(i, { q, k, x, w, top, ...SET[q] }); x += w; }); lines.push({ l, q, top, x: from, w: x - from }); }
  });
  const mine = [...home.values()].filter(o => o.top), NS = Math.min(6, mine.length), OPUS = lines.find(l => l.top), topY = SET[0].y;
  // everybody else is there first, all at once; those of the line that was used most wait above and come down one by one, and with the last of them it is full
  const due = i => { const o = home.get(i); if (!o) return PAIR - .1; return !o.top ? PAIR : LAST - (NS - 1 - Math.min(o.k, NS - 1)) * S16; }, slams = Array.from({ length: NS }, (_, k) => LAST - (NS - 1 - k) * S16);
  const box = (i, t) => {
    const r = place(i, Math.min(t, PAIR - .13)), a = { x: X0, y: TOP + r * PITCH, w: Math.max(3, len(i, Math.min(t, PAIR - .13))), h: BARH, a: clamp(ROWS - r) }, o = home.get(i); if (!o) return { ...a, a: a.a * (1 - P(t, PAIR - .25, PAIR)), v: 0 };
    if (o.top) { const u = P(t, PAIR - .25, PAIR - .02, E.io3); a.y = lerp(a.y, 92 + Math.min(o.k, NS - 1) * 36, u); a.h = lerp(a.h, 26, u); a.w *= lerp(1, .62, u); }
    const v = P(t, due(i) - .2, due(i), E.in2); return { x: lerp(a.x, o.x, v), y: lerp(a.y, o.y, v), w: lerp(a.w, o.w, v), h: lerp(a.h, o.h, v), a: lerp(a.a, 1, v), v, o };
  };
  const pose = t => {
    const p = { x: 330, y: Y, w: 150, color: lead.color, state: 'happy', look: [.7, -1], glow: .5, rot: 0 }, beat = Math.abs(Math.sin(t * Math.PI * 2)), A = LAST - .4, B = 3.75, x1 = clamp(OPUS.x + OPUS.w - 110, 1180, XR - 110); if (t <= 0) return p;
    if (t < A) { p.y -= 16 * beat; if (at.some(a => t > a && t < a + .12)) p.state = 'wow'; squash(p, .2 * thud(t, 0) + .12 * bump(P(t, A - .12, A))); return p; }
    if (t < LAST) { const v = P(t, A, LAST); p.x = lerp(330, x1, v); p.y = lerp(Y, topY, v ** 1.4) - 200 * bump(v) * (1 - .3 * v); p.rot = Math.PI * 2 * E.io3(v); p.state = 'wow'; return p; }
    if (t < B) { p.x = x1; p.y = topY - 34 * bump(((t * 2) % 1) / .8) * (t > LAST + .5); p.look = [-.5, .4]; return squash(p, .28 * thud(t, LAST)); }
    const v = P(t, B, B + .5); p.x = lerp(x1, 1560, v); p.y = lerp(topY, Y, v * v) - 90 * bump(v) * (1 - .5 * v); p.rot = -.12 * Math.sin(v * 6.28); p.look = [.8, .2]; return squash(p, .24 * thud(t, B + .5));
  };
  // whatever it had in its hand when it came, it keeps
  const held = by.item === 'sheet' ? t => { const p = pose(t), c = Math.cos(p.rot || 0), q = Math.sin(p.rot || 0), u = .6 * p.w, v = -.42 * p.w, [mx, my] = middle(p); return { kind: 'sheet', x: mx + u * c - v * q, y: my + u * q + v * c, k: .8, rot: (p.rot || 0) + .1 }; } : () => null;
  const share = agents.reduce((a, q) => a + (q.share || 0), 0) || 1, who = k => { let v = ((k * .618034 + .2) % 1) * share; for (const a of agents) if ((v -= a.share || 0) <= 0) return a.color; return lead.color; }, crowd = [[96, 112], [560, 96], [700, 118], [842, 92], [980, 110], [1124, 98], [1262, 120], [1376, 94], [1712, 104], [1840, 100]].map(([x, w], k) => ({ x, w, k, c: who(k) }));
  const pct = f => Math.round(f.share * 100) + '%', twice = best.name === fam[0].name;
  return {
    id: 'models', peak: 1.5, enters: ['along', 'clear', 'into'], leaves: ['along', 'up'], native: 'along', y: 0, in: { crew: { lead: pose(0) }, item: held(0) }, out: d => ({ crew: { lead: pose(d) }, item: held(d) }), claims: [{ say: pct(best), is: 'tokens.line.share * 100' }, ...fam.map((f, q) => ({ say: pct(f), is: `tokens.families.${q}.share * 100` }))],
    own: t => ({ lead: pose(t), item: held(t) }),
    draw(g, t, d, own) {
      const k = at.filter(a => t >= a).length - 1, hit = slams.filter(a => t >= a).at(-1) ?? -9, jolt = (t >= LAST ? 16 : 5) * Math.exp(-(t - hit) * 11) * Math.sin((t - hit) * 70) * (hit > 0), done = P(t, PAIR - .2, PAIR);
      g.save(); g.translate(0, jolt); g.fillStyle = rgba('#05060f', .34 * P(t, -.8, -.3)); g.fillRect(-400, -300, W + 800, FL + 300);
      // the board has a line on the left, where everything starts
      g.fillStyle = rgba('#8d97d8', .4 * (1 - done)); g.fillRect(X0 - 8, TOP - 14, 4, ROWS * PITCH);
      const list = name.map((_, i) => i).map(i => ({ i, ...box(i, t) })).filter(b => b.a > .01).sort((a, b) => (a.o ? 1 : 0) - (b.o ? 1 : 0) || b.y - a.y);
      for (const b of list) {
        const m = all[b.i], c = color(m), landed = b.o && t >= due(b.i), fresh = landed ? Math.exp(-(t - due(b.i)) * 9) : 0, shade = b.o ? 1 - .15 * (b.o.k % 2) : .8, body = mix(mix(PAL.night, c, shade), '#ffffff', .75 * fresh); g.save(); g.globalAlpha *= b.a * P(t, -.75, -.45);
        g.fillStyle = body; g.fillRect(b.x, b.y, b.w, b.h); g.fillStyle = rgba(PAL.night, .3); for (let x = b.x + 22; x < b.x + b.w - 2; x += 24) g.fillRect(x, b.y, 3, b.h);
        // in the race its name stands on the left, and the front of the bar is a cursor; at home the name goes into the bar, if there is room
        if (b.v < .5) { glance(g, m.name, X0 - 28, b.y + 40, 40, { align: 'right', fill: mix(c, PAL.paper, .25), alpha: (1 - b.v * 2) * (1 - P(t, PAIR - .3, PAIR - .08)) }); const w = 20; g.fillStyle = '#ffffff'; g.fillRect(b.x + b.w, b.y - 6, w, b.h + 12); glow(g, b.x + b.w + w / 2, b.y + b.h / 2, 90, c, .35); }
        else if (landed) { const s = m.name.replace(new RegExp('^' + m.line + '[- ]?'), ''), px = b.o.top ? 36 : 24, w = measure(g, s, F.pixel(px)); if ((b.o.q || b.o.top) && w < b.w - 16) glance(g, s, b.x + b.w / 2, b.y + b.h / 2 + px * .38, px, { align: 'center', fill: PAL.night }); g.fillStyle = PAL.night; g.fillRect(b.x + b.w - 3, b.y, 3, b.h); }
        g.restore();
      }
      for (const l of lines) if (!l.q && !l.top && t >= PAIR) for (const px of [48, 36, 24]) if (measure(g, l.l, F.pixel(px)) < l.w - 14) { glance(g, l.l, l.x + l.w / 2, topY + SET[0].h / 2 + px * .38, px, { align: 'center', fill: PAL.night }); break; }
      slams.forEach((a, k) => { const o = mine.find(o => o.k === k); if (o) sparks(g, o.x + o.w, o.y + o.h / 2, t - a, .4, 12, 150, 120, PAL.gold, 13); });
      const a = P(t, -.4, -.2); if (a > 0) { say(g, TOPIC, END, 128, 64, { alpha: a * (1 - P(t, LAST - .5, LAST - .3)) }); const [y, m] = months[Math.max(0, k)].split('-').map(Number); glance(g, month(y, m, true), XR, 128, 64, { align: 'right', alpha: a * (1 - done) }); }
      // the makers, and how much of the whole is theirs; the first one's share is said when its bar is full. Over them all the line that was used most
      fam.forEach((f, q) => { if (t < PAIR || (!q && twice)) return; const z = 1 + .2 * Math.exp(-(t - PAIR) * 12), px = q < 2 ? 72 : 36, c = mix(HUE[f.name] || OTHER, PAL.paper, .25); g.save(); g.translate(END, SET[q].y - 22); g.scale(z, z); let w; if (q === 1) { say(g, f.name, 0, 0, px, { fill: c }); w = measure(g, f.name, F.pixel(px)); } else w = glance(g, f.name, 0, 0, px, { fill: c }); if (q || t >= LAST) glance(g, pct(f), w + 26, 0, px, {}); g.restore(); });
      if (t >= LAST) { const z = 1 + .1 * Math.exp(-(t - LAST) * 12), w = measure(g, best.name, F.pixel(168)); g.save(); g.translate(END, 216); g.scale(z, z); say(g, best.name, 0, 0, 168, { fill: HUE[best.name] || OTHER }); g.restore(); land(g, t, LAST, pct(best), TOLD, END + w + 48, 66, 150, { upx: 80, kick: .2 }); sparks(g, CX, topY, t - LAST, .8, 36, 900, 330, PAL.gold, 18); }
      for (const c of crowd) { const s = hit > 0 ? 44 * bump((t - hit) / .22) * (.6 + .6 * hash(c.k, 3)) : 0, hop = Math.max(s, (14 + 8 * hash(c.k, 5)) * bump(((t * 2 + c.k * .17) % 1 + 1) % 1 / .7)), p = { x: c.x, y: Y - hop, w: c.w, color: c.c, state: 'happy', look: [clamp((CX - c.x) / 600, -1, 1), -1], glow: .3, arms: t > LAST ? [[1, .52, 1, true], [-1, -.52, 1, true]] : [] }; act(g, agent, p, t, c.k * 3 + 5); }
      if (own) { const h = held(t), up = t > LAST - .4 ? [[-1, -.52, 1.04, true]] : []; act(g, agent, { ...pose(t), arms: h ? [[1, h.x - 6, h.y + 38, false, .07], ...up] : up.length ? [[1, .52, 1.04, true], ...up] : [] }, t, 1); if (h) item(g, h); }
      g.restore(); return { bloom: .5, flash: t >= LAST ? .32 * Math.exp(-(t - LAST) * 8) : t >= PAIR ? .1 * Math.exp(-(t - PAIR) * 10) : 0, flashColor: PAL.gold };
    },
    sfx(s, t0, d) {
      const UP = [57, 60, 62, 64, 67, 69, 72, 74, 76, 79, 81, 84, 86], HI = [69, 72, 76, 79, 81, 84]; at.forEach((a, i) => { const m = UP[Math.min(12, Math.round(i * 12 / Math.max(1, at.length - 1)))]; s.tick(t0 + a, .8, true); s.pluck(t0 + a, m, .8 + .03 * i, .16, i % 2 ? .3 : -.3); s.pluck(t0 + a, m + 12, .4, .12, i % 2 ? .3 : -.3); });
      s.stamp(t0 + PAIR, .8); s.pluck(t0 + PAIR, 64, .8, .2); slams.slice(0, -1).forEach((a, i) => { s.stamp(t0 + a, .7 + .06 * i); s.pluck(t0 + a, HI[Math.max(0, HI.length - NS) + i], 1.1, .2, i / NS - .5); }); s.whoosh(t0 + LAST - .4, .4, .5, true);
      s.stamp(t0 + LAST, 1.3); s.impact(t0 + LAST, 1); s.crash(t0 + LAST, .55, 1.4); for (const [k, m] of [69, 72, 76, 81, 84].entries()) s.bell(t0 + LAST + k * .03, m, .5, 1.2, k / 4 - .5); s.sparkle(t0 + LAST + .04, .5, 84); s.stamp(t0 + 4.75, .45);
      if (by.out === 'along') { for (let k = 0; k < 4; k++) s.stamp(t0 + d + k * S8, .36); s.whoosh(t0 + d, .8, .5, true); }
    },
  };
}
