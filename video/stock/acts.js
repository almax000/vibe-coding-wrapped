// Five acts of the circus about the agents: projects side by side, everybody at work within a day, agents who help each other, commits
// that grow, the user's own skills. In each the picture is the number and the number lands in the same shot, and an act whose number is
// not big for this person leaves itself out. `uses` names the facts a scene puts on screen, so that the neon signs do not say them again.
import { W, H, WIDE, CX, PAL, TAU, E, P, clamp, lerp, hash, lay, tr, text, measure, camera, shake, glow, mix, rgba, F, LANG, blinkAt, cursorOn, readTime, beats, evenBeats, toBar, pace, bigNumber, fmtInt, fmtDate, snug, arm, spotOn } from '/engine/index.js';
import { RED, CREAM, GOLD, night, bulb, confetti, bed, inside } from './circus.js';

/** the smallest number worth the screen, for somebody with [tiny, light, regular, heavy] data; days, crowd and peak are the bounds of their titles in rules.py */
export const BIG = { days: [2, 3, 12, 30], sessions: [25, 25, 60, 800], switches: [6, 20, 150, 1500], day: 3, crowd: [4, 8, 20, 50], tools: [15, 120, 6000, 60000], team: [2, 4, 20, 100], peak: [5, 10, 30, 80], made: 3, many: 10, runs: [5, 20, 100, 500], merged: [2, 5, 20, 100] };
const SIZES = ['tiny', 'light', 'regular', 'heavy'], big = (D, k, n) => n >= (Array.isArray(BIG[k]) ? BIG[k][Math.max(0, SIZES.indexOf(D.size))] : BIG[k]);
const COL = [GOLD, PAL.pink, PAL.mint, PAL.sky, PAL.violet, RED];
const line = (g, s, x, y, px, t, at, o = {}) => text(g, s, x, y, { font: F.pixel(px), alpha: P(t, at, at + .25), maxW: lay(890, 1500), ...o });
const side = g => { const gr = g.createLinearGradient(0, 0, 1080, 0); gr.addColorStop(0, rgba(PAL.night, .84)); gr.addColorStop(.7, rgba(PAL.night, .66)); gr.addColorStop(1, rgba(PAL.night, 0)); g.fillStyle = gr; g.fillRect(0, 0, 1080, H); };

/** the props of the circus, nine cells wide */
const PROP = {
  hat: '..#####..|..#####..|..#####..|..#####..|..*****..|..#####..|#########|#########', wand: '.......**|......***|.....##*.|....##...|...##....|..##.....|.##......|**.......', star: '....#....|....#....|...###...|#########|.#######.|..#####..|..##.##..|.##...##.',
  hoop: '..*#*#*..|.*.....*.|#.......#|*.......*|#.......#|*.......*|.*.....*.|..*#*#*..', horn: '.......##|......###|##..#####|#########|#########|##..#####|......###|.......##', bell: '....*....|...###...|..#####..|..#####..|..#####..|.#######.|#########|....*....', key: '.###.....|#...#....|#...#####|#...#..##|#...#..#.|.###.....', tick: '........#|.......##|#.....##.|##...##..|.##.##...|..###....|...#.....', cup: '#########|#.#####.#|#.#####.#|.#######.|...###...|....#....|..#####..|.*******.',
};
const prop = (g, name, x, y, c, col, rot, s) => { g.save(); g.translate(x, y); g.rotate(rot); g.scale(s, s); const R = PROP[name].split('|'), ox = -R[0].length * c / 2, oy = -R.length * c / 2; R.forEach((row, j) => [...row].forEach((q, i) => { if (q !== '.') { g.fillStyle = q === '*' ? CREAM : col; g.fillRect(ox + i * c, oy + j * c, c + .5, c + .5); } })); g.restore(); };

/** The names the user ticked, light on a dark tag with an edge of colour c: as large as fits into w, still readable, and cut in the middle if even that is too long, because names that begin alike often end differently. Six at most to an act: they want to be read. */
export const NAMES = 6;
const fitted = (g, s, px, w) => { for (let p = px; p >= 28; p -= 2) if (measure(g, s, F.pixel(p)) <= w) return [s, p]; const c = [...s], cut = n => c.slice(0, Math.ceil(n / 2)).join('') + '…' + c.slice(c.length - Math.floor(n / 2)).join(''); let n = c.length - 1; while (n > 4 && measure(g, cut(n), F.pixel(28)) > w) n--; return [cut(n), 28]; };
const asRead = names => names.map(s => { let w = 0; return [...s].filter(c => (w += c > '\u2e80' ? 2 : 1) <= 18).join(''); });   // about what is left of it on a tag
const tag = (g, s, x, y, px, w, c, q, icon, [l, r] = [0, W]) => {
  const pad = 18, room = icon ? 50 : 0, [str, p] = fitted(g, s, px, w - pad * 2 - room), tw = measure(g, str, F.pixel(p)), bw = tw + pad * 2 + room, bh = px + 26; if (q <= 0) return; x = clamp(x, l + bw / 2, r - bw / 2);
  const slab = (e, fill) => { g.fillStyle = fill; g.fillRect(-bw / 2 + e, -bh / 2 + 6 + e, bw - e * 2, bh - 12 - e * 2); g.fillRect(-bw / 2 + 6 + e, -bh / 2 + e, bw - 12 - e * 2, bh - e * 2); };
  g.save(); g.translate(x, y); g.scale(q, q); slab(0, c); slab(5, PAL.night);
  if (icon) prop(g, icon, -bw / 2 + pad + 18, 0, 4, c, 0, 1); text(g, str, -bw / 2 + pad + room, p * .36, { font: F.pixel(p), align: 'left', fill: PAL.paper }); g.restore();
};

// ---------- plates: one for each project pushed forward on the fullest day ----------
export function plates(ctx) {
  const { D, lead, agent, say, have, room = NAMES } = ctx, j = have('juggle') ? D.juggle : {}, T0 = D.together || {}, m = j.day_max?.n >= BIG.day ? Math.min(j.day_max.n, 9) : 0;
  const days = big(D, 'days', j.days_2plus) ? j.days_2plus : null, every = big(D, 'sessions', T0.sessions) ? T0.sessions : null, star = days || every, hops = big(D, 'switches', T0.switches) ? T0.switches : null;
  if (!star || !(m || every)) return null;
  const n = m || Math.min(9, Math.max(3, Math.round(Math.sqrt(every))));                                    // without projects the plates are only plates: no line counts them
  const top = m ? say('plates.day', tr(`${j.day_max.n} projects on one stage, in one day`, `一天之内，${j.day_max.n} 个项目轮番上场`)) : say('plates.open', tr('and the plates went up', '盘子一个接一个转起来'));
  const unit = days ? say('plates.unit', tr('days with more than one project spinning', '天，手上不止一个项目')) : say('plates.sessions', tr('sessions, and nothing hit the floor', '次会话，一个盘子都没掉'));
  const last = hops ? say('plates.hops', tr(`${fmtInt(hops)} hops from session to session`, `会话之间，来回切换 ${fmtInt(hops)} 次`)) : '';
  const names = m ? (j.names || []).slice(0, Math.min(n, room)) : [], q0 = names.length, step = q0 ? .5 : pace(n, 3.25), up = i => .5 + Math.min(i, q0) + Math.max(0, i - q0) * step, on = t => { let i = 0; while (i < n - 1 && t >= up(i + 1)) i++; return i; };   // a plate with a name gets two beats
  const done = beats(Math.max(up(n - 1) + (q0 === n ? 1 : .5), .3 + readTime(top, ...asRead(names)))), T = { unit: done + .3, last: done + .3 + readTime(star, unit) }, dur = evenBeats(T.last + readTime(last) + 1);
  const rows = q0 && n > 4 ? 3 : 2, FL = lay(1520, 985), X0 = lay(150, 1040), X1 = lay(910, 1750), xs = i => n === 1 ? (X0 + X1) / 2 : lerp(X0, X1, i / (n - 1)), tall = i => lay(530, 560) + (hash(i, 7) - .5) * lay(120, 150) * (q0 ? .3 : 1) - (i % rows) * lay(190, 210) * (rows > 2 ? .75 : 1), rw = Math.min(lay(150, 140), (X1 - X0) / n * .8);
  const L = lay(74, 1010), R = lay(946, 1812), tw = Math.min(300, n > rows ? Math.min(xs(rows) - L, R - xs(n - 1 - rows)) / 1.5 - 8 : 300);              // room for a tag: up to the next pole of the same height
  const body = snug(agent), aw = lay(200, 190), off = aw * ((body.wide ?? 1) * .5 + .24);
  const Q = lay({ x: CX, top: 330, y: 610, h: 220, u: 710, l: 800 }, { x: 520, top: 260, y: 560, h: 220, u: 660, l: 760 });
  return {
    id: 'plates', dur, mood: 'groove', uses: days ? [] : ['together.sessions'], cues: [{ at: done, kind: 'hit' }],
    draw(g, t) {
      const [sx, sy] = shake(t, done, 14), k = on(t), busy = t < done;
      const beat = Math.floor(t * 2), q = P(t * 2 % 1, 0, .55, E.io3), hop = i => (i * 5 + 2) % n;            // once all are up the lead runs to the plate that wobbles, one a beat
      const by = i => xs(i) + (i * 2 < n - 1 ? 1 : -1) * off;                                                   // it stands beside the pole it shakes, on the side of the middle
      const px = busy ? lerp(k ? by(k - 1) : X0 - 200, by(k), P(t, up(k) - (k ? 0 : .5), up(k) + (k < q0 ? .7 : step * .7), E.io3)) : lerp(by(hop(beat - 1)), by(hop(beat)), q);
      camera(g, CX + sx, H / 2 + sy, 1 + .03 * P(t, done, dur), 0, () => {
        inside(g, t, lay(CX, 1400), FL, lay(600, 620));
        for (let i = 0; i < n; i++) {
          const d = t - up(i), h = tall(i) * E.out3(clamp((d + .2) / .4)), wob = Math.sin(t * 7 + i * 2) * (.05 + .09 * (hop(beat + 1) === i && !busy ? 1 : 0)), x = xs(i), y = FL - h;
          g.strokeStyle = mix(CREAM, PAL.night, .25); g.lineWidth = 9; g.beginPath(); g.moveTo(x, FL); g.quadraticCurveTo(x + wob * 60, FL - h / 2, x + wob * 130, y); g.stroke();
          if (d < 0) continue; const c = COL[i % COL.length], s = E.out3(clamp(d / .3)), f = Math.cos(t * 11 + i);
          glow(g, x + wob * 130, y, rw * 2, c, .28); g.save(); g.translate(x + wob * 130, y - 8); g.rotate(wob); g.scale(s, s);
          g.fillStyle = mix(c, PAL.night, .45); g.beginPath(); g.ellipse(0, 9, rw * .92, rw * .25, 0, 0, TAU); g.fill(); g.fillStyle = c; g.beginPath(); g.ellipse(0, 0, rw, rw * .28, 0, 0, TAU); g.fill();
          g.fillStyle = CREAM; g.beginPath(); g.ellipse(f * rw * .5, 0, rw * .16, rw * .07, 0, 0, TAU); g.fill(); g.strokeStyle = CREAM; g.lineWidth = 3; g.beginPath(); g.ellipse(0, 0, rw * .62, rw * .16, 0, 0, TAU); g.stroke(); g.restore();
        }
        for (let i = 0; i < q0; i++) { const y = FL - tall(i) + rw * .28 + 52; tag(g, names[i], xs(i), y, 36, tw, COL[i % COL.length], E.out3(clamp((t - up(i) - .1) / .25)), null, [L, R]); }
        const me = { x: clamp(px, -200, X1), y: FL + 6 - Math.abs(Math.sin(t * TAU)) * 16, w: aw, color: lead.color, rot: Math.sin(t * TAU) * .06, state: busy ? 'wow' : 'happy', look: [0, -.9], blink: blinkAt(t, 2), mouth: 1, glow: .5 };
        body(g, me); const goal = busy ? k : hop(beat), hs = goal * 2 < n - 1 ? -1 : 1, near = clamp(2 - Math.abs(me.x - by(goal)) / off * 2), rest = spotOn(me, hs * ((body.wide ?? 1) * .5 + .12), .5), h = aw * (.4 + .07 * Math.sin(t * 25));
        arm(g, body, me, hs, [lerp(rest[0], xs(goal), near), lerp(rest[1], FL - h, near)]); arm(g, body, me, -hs, spotOn(me, -hs * ((body.wide ?? 1) * .5 + .14), .48 + .1 * Math.sin(t * TAU * 2)));
      });
      if (!busy) confetti(g, t, done, 60);
      WIDE ? side(g) : bed(g, 0, 940, .8);
      line(g, top, Q.x, Q.top, lay(56, 50), t, .15, { maxW: lay(890, 820) });
      bigNumber(g, fmtInt(star), Q.x, Q.y, Q.h, t, done, { c: PAL.paper, sh: 'check', sc: PAL.pink, maxW: lay(860, 780) });
      line(g, unit, Q.x, Q.u, lay(56, 50), t, T.unit, { fill: GOLD, maxW: lay(890, 820) }); line(g, last, Q.x, Q.l, lay(46, 42), t, T.last, { maxW: lay(890, 820) });
      return { bloom: .5 };
    },
    sfx(s, t0) { for (let i = 0; i < n; i++) { s.whoosh(t0 + up(i) - .1, .3, .3); s.pop(t0 + up(i), 60 + [0, 2, 4, 7, 9][i % 5], .8); } s.impact(t0 + done, .9); s.sparkle(t0 + T.unit, .5, 84); },
  };
}

// ---------- the parade: everybody who set to work within 24 hours walks out of the tent ----------
export function parade(ctx) {
  const { D, lead, agents, agent, say, have } = ctx, all = have('together') ? D.together?.agents_24h?.n : null, crowd = big(D, 'crowd', all) && all > (D.together.peak || 1), calls = D.together?.tool_calls;
  if (!crowd && !(agents.length === 1 && !(D.together?.peak >= 3) && big(D, 'tools', calls))) return null;                           // a few agents at once are the pyramid's; one alone is a parade of its own
  const n = Math.min(crowd ? all : 1 + calls, crowd ? 240 : 18), num = crowd ? all : calls;
  const top = crowd ? say('parade.line', D.together.subagents > 0 ? tr('within 24 hours, subagents included', '24 小时内，含子代理') : tr('within 24 hours', '24 小时内')) : say('parade.solo', tr('a parade of one, with a full band', '一个 AI，走出一支队伍的气势'));
  const unit = crowd ? say('parade.unit', tr('agents marched out to work for you', '个 AI 为你出动')) : say('parade.tools', tr('dips into the toolbox', '次翻开工具箱'));
  const done = toBar(5.5, ctx.t0), T = { unit: done + .35 }, dur = evenBeats(T.unit + readTime(num, unit) + 1.2), first = .5, last = done - .5;
  const outAt = i => n > 1 ? lerp(first, last - 1.2, i / (n - 1)) : first, rows = !crowd ? 1 : n > 90 ? 4 : n > 36 ? 3 : n > 14 ? 2 : 1, files = Math.ceil(n / rows);
  // the road winds from the tent far away down to the viewer; u: 0 at the tent, 1 in front
  const road = lay(u => [CX + Math.sin((1 - u) * TAU * 1.1) * lerp(40, 330, u), lerp(905, 1600, u ** 1.35)], u => [lerp(1430, 1390, u) + Math.sin((1 - u) * TAU * 1.1) * lerp(30, 330, u), lerp(420, 1020, u ** 1.35)]);
  const size = u => lerp(.2, 1, u ** 1.1) * lay(clamp(230 - n * .5, 140, 210), clamp(190 - n * .4, 120, 175));
  const seat = i => crowd ? 1 - .93 * Math.floor(i / rows) / Math.max(1, files - 1) : i ? .9 - .84 * (i - 1) / Math.max(1, n - 2) : 1, kit = Object.keys(PROP).filter(k => k !== 'tick');      // one alone leads its own tools
  return {
    id: 'parade', dur, mood: 'peak', uses: crowd ? [] : ['together.tool_calls'], cues: [{ at: done, kind: 'drop' }],
    draw(g, t) {
      const [sx, sy] = shake(t, done, 20), after = t - done, far = P(t, .2, done - .3, E.io3), O = lay({ x: CX, y: 905, s: 150 }, { x: 1430, y: 420, s: 130 });
      night(g, t, .5);
      camera(g, lerp(O.x, CX, far) + sx, lerp(O.y + 60, H / 2, far) + sy, lerp(2.2, 1, far), 0, () => {
        g.fillStyle = mix(PAL.dusk, PAL.night, .55); g.fillRect(-W, O.y - 10, W * 3, H * 2);
        for (let k = 0; k < 70; k++) { const u = k / 69, [x, y] = road(u), w = size(u) * (rows * .74 + (crowd ? .8 : 1.2)); g.fillStyle = mix('#c98a4b', PAL.night, .62 - .12 * (k % 2)); g.fillRect(x - w / 2, y - 8 - 14 * u, w, lerp(10, 40, u)); }
        for (let k = 0; k < 6; k++) { const x0 = O.x - O.s + O.s * 2 * k / 6; g.fillStyle = k % 2 ? mix(CREAM, PAL.night, .3) : mix(RED, PAL.night, .15); g.beginPath(); g.moveTo(O.x, O.y - O.s * 1.25); g.lineTo(x0, O.y - O.s * .55); g.lineTo(x0 + O.s / 3, O.y - O.s * .55); g.fill(); g.fillStyle = mix(g.fillStyle, PAL.night, .4); g.fillRect(x0, O.y - O.s * .55, O.s / 3 + 1, O.s * .55); }
        glow(g, O.x, O.y - 20, 110, GOLD, .7); g.fillStyle = GOLD; g.beginPath(); g.moveTo(O.x, O.y - O.s * .5); g.lineTo(O.x + 34, O.y); g.lineTo(O.x - 34, O.y); g.fill();
        for (let k = 0; k < 22; k++) { const u = (Math.floor(k / 2) + .5) / 11, [x, y] = road(u), w = size(u) * (rows * .37 + .75), s = k % 2 ? 1 : -1; bulb(g, x + s * w, y - 6, lerp(3, 13, u), .55 + .45 * ((k + Math.floor(t * 4)) % 2), k % 4 < 2 ? GOLD : PAL.pink); }
        const list = []; for (let i = 0; i < n; i++) { const q = clamp((t - outAt(i)) / Math.max(1.2, (last - outAt(i)))); if (t < outAt(i)) continue; list.push([seat(i) * E.io3(q), i, q]); }
        list.sort((a, b) => a[0] - b[0]).forEach(([u, i, q]) => {
          const [x, y] = road(u), w = size(u), c = (i % rows) - (rows - 1) / 2, step = q < 1 ? t * 2 + i * .25 : after > 0 ? t * 2 : t + i * .2, hop = Math.abs(Math.sin(step * Math.PI)) * w * (after > 0 ? .3 : .12);
          if (!crowd && i) { const q2 = COL[i % 5]; glow(g, x, y - w * .5 - hop, w * .6, q2, .12); prop(g, kit[(i * 3) % kit.length], x, y - w * .42 - hop * 1.6, w * .08, q2, Math.sin(step * Math.PI) * .2, 1); return; }
          agent(g, { x: x + c * w * 1.04, y: y + (i % rows % 2) * w * .06 - hop, w: crowd ? w : w * 1.35, color: i ? agents[(i * 7 + (i >> 2)) % Math.min(agents.length, 5)].color : lead.color, rot: Math.sin(step * Math.PI) * .07, state: after > 0 ? 'happy' : q < 1 ? 'idle' : 'happy', look: [0, .3], blink: blinkAt(t, i), mouth: cursorOn(t, i), glow: .22 });
        });
      });
      confetti(g, t, done, 150); WIDE ? side(g) : bed(g, 0, 880, .8);
      const Q = lay({ x: CX, top: 320, y: 590, h: 230, u: 695 }, { x: 500, top: 330, y: 620, h: 240, u: 730 }), so = Math.round(num * P(t, first, done - .05, E.out2));
      line(g, top, Q.x, Q.top, lay(56, 50), t, .15, { maxW: lay(890, 780) });
      if (t < done) { if (so > 0) bigNumber(g, fmtInt(so), Q.x, Q.y, Q.h * .8, t, -9, { c: mix(CREAM, PAL.night, .25), sh: '', maxW: lay(860, 780) }); } else bigNumber(g, fmtInt(num), Q.x, Q.y, Q.h, t, done, { c: GOLD, sc: RED, step: 0, maxW: lay(860, 780) });
      line(g, unit, Q.x, Q.u, lay(60, 52), t, T.unit, { maxW: lay(890, 780) });
      return { bloom: .55, flash: after > 0 ? .45 * (1 - P(after, 0, .35)) : 0, flashColor: '#ffffff' };
    },
    sfx(s, t0) { for (let i = 0; i < Math.min(n, 24); i++) s.pop(t0 + .5 + i * .125, 55 + (i % 8) * 2, .5); s.riser(t0 + done - 2, t0 + done, .6); s.impact(t0 + done, 1); s.sparkle(t0 + done + .1, 1, 84); },
  };
}

// ---------- the flying trapeze: agents throw themselves at each other, and are caught ----------
export function trapeze(ctx) {
  const { D, lead, agents, agent, say, have } = ctx, q = have('team') ? D.team : {};
  const all = [['handbacks', tr('reports handed over', '份成果到手')], ['advice', tr('second opinions asked', '次请教同行')], ['reviews', tr('steps double-checked', '步同伴把关')]]
    .map(([k, w]) => ({ k, v: q[k], w: say('trapeze.' + k, w) })).filter(x => x.v > 0 && big(D, 'team', x.v)).sort((a, b) => a.v - b.v).slice(-3); if (all.length < 2) return null;
  const same = all.some(x => x.k === 'handbacks' && Math.abs(x.v - D.together?.subagents) <= x.v * .1);          // every subagent hands in one report, so the two numbers are one
  const n = all.length, top = say('trapeze.line', tr('caught in mid-air, by each other', '空中接力，彼此接住'));
  const gaps = all.map(x => Math.max(2, Math.ceil(readTime(fmtInt(x.v), x.w) / 2 - .02) * 2)), at = [toBar(1, ctx.t0)]; for (let i = 1; i < n; i++) at.push(at[i - 1] + gaps[i - 1]); const end = at[n - 1], T = { top: end + readTime(fmtInt(all[n - 1].v), all[n - 1].w) }, dur = evenBeats(T.top + readTime(top) + .9);
  const PV = lay([[285, 170], [715, 170]], [[1150, -330], [1610, -330]]), L = lay(800, 690), TALL = agent.tall ?? .74, WID = agent.wide ?? 1, ARM = .24, AW = lay(156, 142) * Math.min(1, .86 / TALL), crew = agents.length > 1 ? agents.slice(1, 5) : [lead];
  const swing = (s, t) => (s ? 1 : -1) * (.03 - .17 * Math.cos((t - at[0]) * Math.PI)), hand = (s, t) => { const a = swing(s, t); return [PV[s][0] + Math.sin(a) * L, PV[s][1] + Math.cos(a) * L]; };
  return {
    id: 'trapeze', dur, uses: same ? ['together.subagents'] : [], mood: 'lift', cues: at.map((a, i) => ({ at: a, kind: i < n - 1 ? 'hit' : 'drop' })),
    draw(g, t) {
      const hit = at.reduce((z, a) => { const [x, y] = shake(t, a, 13); return [z[0] + x, z[1] + y]; }, [0, 0]), FL = lay(1640, 1040), won = t > end;
      camera(g, CX + hit[0], H / 2 + hit[1], 1, 0, () => {
        inside(g, t, lay(CX, 1410), FL, lay(560, 600));
        g.strokeStyle = rgba(CREAM, .35); g.lineWidth = 3; for (let k = -6; k < 20; k++) { g.beginPath(); g.moveTo(k * lay(90, 110), FL - 46); g.lineTo(k * lay(90, 110) + 70, FL - 8); g.moveTo(k * lay(90, 110) + 70, FL - 46); g.lineTo(k * lay(90, 110), FL - 8); g.stroke(); }
        for (const s of [0, 1]) { const [hx, hy] = hand(s, t), a = swing(s, t); g.strokeStyle = mix(CREAM, PAL.night, .3); g.lineWidth = 5; for (const o of [-52, 52]) { g.beginPath(); g.moveTo(PV[s][0] + o, PV[s][1]); g.lineTo(hx + o * Math.cos(a), hy - o * Math.sin(a)); g.stroke(); } g.save(); g.translate(hx, hy); g.rotate(-a); g.fillStyle = GOLD; g.fillRect(-72, -7, 144, 14); g.restore(); }
        // whoever hangs on the right catches; the flyer lets go one beat before each number
        const both = (p, v) => { agent(g, p); for (const s of [-1, 1]) arm(g, agent, p, s, spotOn(p, s * WID * .3, v), { up: .72, bend: .06 }); };          // two hands above its head
        const hang = (s, color, seed) => { const [hx, hy] = hand(s, t), a = swing(s, t), d = AW * (TALL + ARM); both({ x: hx + Math.sin(a) * d, y: hy + Math.cos(a) * d, w: AW, color, rot: -a, state: won ? 'happy' : 'idle', look: [s ? -.8 : .8, 0], blink: blinkAt(t, seed), mouth: 1, glow: .45 }, TALL + ARM); };
        hang(1, lead.color, 3); const caught = at.filter(a => t >= a).length;
        for (let i = 0; i < Math.min(caught, 3); i++) { const [hx, hy] = hand(1, t - .06 * (i + 1)), a = swing(1, t - .06 * (i + 1)), d = AW * (TALL + ARM) * (i + 2) - AW * .06 * (i + 1); both({ x: hx + Math.sin(a) * d, y: hy + Math.cos(a) * d, w: AW, color: crew[i % crew.length].color, rot: -a, state: 'happy', look: [0, -.4], blink: blinkAt(t, 7 + i), mouth: 1, glow: .35 }, TALL + ARM - .03); }
        if (caught < n) { const a = at[caught], fly = P(t, a - .5, a); if (fly <= 0) hang(0, crew[caught % crew.length].color, 9 + caught); else { const p = hand(0, a - .5), z = hand(1, a), d = AW * (TALL + ARM) * (caught + 2) - AW * .06 * (caught + 1); both({ x: lerp(p[0], z[0], fly), y: lerp(p[1] + AW * (TALL + ARM), z[1] + d, fly) - Math.sin(fly * Math.PI) * 230, w: AW, color: crew[caught % crew.length].color, rot: fly * TAU * 2, state: 'wow', mouth: 1, glow: .6 }, TALL + ARM); } }
      });
      if (won) confetti(g, t, end, 90); WIDE ? side(g) : bed(g, 0, 1120, .9);
      all.slice(0, -1).forEach((x, i) => { const y = lay(300, 210) + i * lay(112, 110), X = lay(430, 430); if (t < at[i]) return; bigNumber(g, fmtInt(x.v), X, y, lay(74, 72), t, at[i], { c: PAL.mint, sh: '', step: .03, align: 'right', maxW: 330 }); line(g, x.w, X + 34, y - 6, lay(46, 42), t, at[i] + .1, { align: 'left', maxW: lay(520, 480) }); });
      const S = all[n - 1], y = lay(n > 2 ? 690 : 620, n > 2 ? 650 : 590); bigNumber(g, fmtInt(S.v), lay(CX, 520), y, lay(210, 220), t, end, { c: GOLD, sc: RED, step: .03, maxW: lay(860, 800) });
      line(g, S.w, lay(CX, 520), y + lay(86, 90), lay(58, 52), t, end + .25, { maxW: lay(890, 820) }); line(g, top, lay(CX, 520), y + lay(168, 180), lay(46, 42), t, T.top, { fill: PAL.mint, maxW: lay(890, 820) });
      return { bloom: .5, flash: won ? .35 * (1 - P(t, end, end + .3)) : 0, flashColor: '#ffffff' };
    },
    sfx(s, t0) { at.forEach((a, i) => { s.whoosh(t0 + a - .5, .5, .6); s.impact(t0 + a, i < n - 1 ? .6 : 1); }); s.sparkle(t0 + end + .1, 1, 84); s.clap(t0 + end + .5, .8); },
  };
}

// ---------- the high striker: one blow a month, or a week where there are few months, and the best of them rings the bell ----------
export function striker(ctx) {
  const { D, lead, agent, say, have } = ctx, G = have('growth') ? D.growth : {}, weekly = !(G.months?.length >= 3), M = (weekly ? G.weeks || [] : G.months).slice(-60);
  const best = weekly ? G.week : G.peak, pk = M.findIndex(m => weekly ? m.from === best?.from : m.ym === best?.ym), from = M[0]; if (M.length < 3 || pk < 1 || !big(D, 'peak', best.n) || !(weekly || (G.times >= 1.5 && G.first?.ym))) return null;
  const years = weekly || M[0].ym.slice(0, 4) !== M.at(-1).ym.slice(0, 4), month = ym => fmtDate(ym, years);     // the first month of the film is not where somebody began, so it goes by its name
  const a = weekly ? say('striker.week', tr(`week of ${fmtDate(from.from)}: ${fmtInt(from.commits)} commit${from.commits === 1 ? '' : 's'}`, `${fmtDate(from.from)}那周，${fmtInt(from.commits)} 次提交`))
    : say('striker.first', tr(`${month(G.first.ym)}: ${fmtInt(G.first.n)} commit${G.first.n === 1 ? '' : 's'}`, `${month(G.first.ym)}，${fmtInt(G.first.n)} 次提交`));
  const unit = weekly ? say('striker.unit_week', tr('commits in a single week. Ding!', '次提交，一周就敲响了铃')) : say('striker.unit', tr(`commits in ${month(G.peak.ym)}. Ding!`, `次提交，${month(G.peak.ym)}敲响了铃`));
  const more = !weekly && G.times >= 3 ? say('striker.times', tr(`${G.times} times ${month(G.first.ym)}`, `是${month(G.first.ym)}的 ${G.times} 倍`)) : '', fell = have('code') ? D.code?.prs?.merged : null, prs = big(D, 'merged', fell) ? fell : 0;
  const prize = prs ? say('striker.prize', tr(`and ${fmtInt(prs)} merged pull requests fell out`, `还掉下来 ${fmtInt(prs)} 个合并的 PR`)) : '';
  const n = M.length, step = pace(n - 1, 4.25), order = M.map((_, i) => i).filter(i => i !== pk), at = {}; order.forEach((i, k) => { at[i] = .5 + k * step; });          // the best one waits for the end: the lead comes back for it
  const run = at[order.at(-1)] + .5, done = toBar(Math.max(run + 1.5, .3 + readTime(a)), ctx.t0); at[pk] = done - .25;
  const T = { unit: done + .3, more: done + .3 + readTime(best.n, unit) }; T.prize = beats(T.more + readTime(more) + (more ? .35 : 0)); const dur = evenBeats(T.prize + readTime(prize) + 1.2);
  const X0 = lay(100, 1010), X1 = lay(930, 1800), cw = (X1 - X0) / n, FL = lay(1530, 985), TOP = lay(640, 640), x = i => X0 + (i + .5) * cw, tw = Math.min(cw * .62, 70), ht = i => TOP * M[i].commits / best.n;
  return {
    id: 'striker', dur, mood: 'build', uses: prs ? ['code.prs.merged'] : [], claims: weekly ? ['commits', 'from.month', 'from.day'].map(k => ({ say: a, is: `growth.weeks.${G.weeks.length - M.length}.${k}` })) : [], cues: [{ at: done - 2, kind: 'hush', to: done }, { at: done, kind: 'drop' }],
    draw(g, t) {
      const [sx, sy] = shake(t, done, 24), won = t >= done, ring = won ? Math.exp(-(t - done) * 1.6) : 0;
      const seq = [...order, pk], k = seq.filter(i => t >= at[i] - .001).length, cur = seq[Math.max(0, k - 1)], next = seq[Math.min(k, n - 1)], wait = at[next] - Math.min(step, .5), lx = lerp(x(cur), x(next), P(t, wait, at[next] - .06, E.io3)), back = next === pk && k < n ? P(t, run, run + .9, E.io3) : 0;
      night(g, t, .45);
      camera(g, CX + sx, H / 2 + sy, 1, 0, () => {
        g.fillStyle = mix(PAL.dusk, PAL.night, .45); g.fillRect(-W, FL, W * 3, H); for (let i = -2; i < 30; i++) bulb(g, i * lay(62, 90), FL + 62, 7, .5 + .5 * ((i + Math.floor(t * 4)) % 2));
        for (let i = 0; i < n; i++) {
          const X = x(i), top = i === pk, d = t - at[i], v = d < 0 ? 0 : top ? P(d, 0, .25, E.out2) : Math.min(1, P(d, 0, .22, E.out3) * (1 + .06 * Math.sin(Math.min(d, .5) * 12) * Math.exp(-d * 6))), h = ht(i) * v, c = top && won ? GOLD : mix(PAL.pink, PAL.violet, 1 - M[i].commits / best.n);
          g.fillStyle = mix(PAL.line, PAL.night, .35); g.fillRect(X - tw / 2 - 3, FL - (top ? TOP + 6 : TOP * .94), tw + 6, top ? TOP + 6 : TOP * .94); g.fillStyle = mix(PAL.night, PAL.dusk, .35); g.fillRect(X - tw / 2, FL - TOP * .93, tw, TOP * .93);
          if (h > 0) { g.globalAlpha = M[i].partial ? .55 : 1; for (let y = 0; y < h; y += 16) { g.fillStyle = mix(c, PAL.night, .12 + .3 * (1 - y / Math.max(h, 1))); g.fillRect(X - tw / 2 + 3, FL - y - 13, tw - 6, Math.min(12, h - y + 4)); } g.globalAlpha = 1; glow(g, X, FL - h, tw * 1.5, c, .4); g.fillStyle = CREAM; g.fillRect(X - tw / 2 - 2, FL - h - 14, tw + 4, 14); }
          g.fillStyle = mix(RED, PAL.night, d >= 0 && d < .12 ? 0 : .3); g.fillRect(X - tw * .62, FL - (d >= 0 && d < .1 ? 4 : 12), tw * 1.24, 16);
        }
        const bx = x(pk), by = FL - TOP - 34, sw = Math.sin((t - done) * 34) * .3 * ring; glow(g, bx, by, 150, GOLD, .25 + .8 * ring); g.save(); g.translate(bx, by - 40); g.rotate(sw); g.fillStyle = mix(GOLD, PAL.night, won ? 0 : .3); g.beginPath(); g.arc(0, 26, 36, Math.PI, 0); g.lineTo(46, 52); g.lineTo(-46, 52); g.fill(); g.fillRect(-7, -22, 14, 22); g.fillStyle = CREAM; g.beginPath(); g.arc(0, 57, 9, 0, TAU); g.fill(); g.restore();
        const now = Math.max(...seq.filter(i => t >= at[i]).map(i => at[i]), -9), hitd = t - now, wind = next === pk && k < n ? P(t, at[pk] - 1, at[pk] - .12, E.io3) : P(t, at[next] - step * .6, at[next] - .05), ang = won ? -.2 : hitd < .12 ? 1.25 : lerp(.4, -1.05, wind), aw = lay(190, 180), ax = clamp(lx - aw * .72, lay(70, 960), X1), ay = FL + 26 - Math.sin(Math.PI * back) * 180 - (won ? Math.abs(Math.sin((t - done) * TAU)) * 40 : 0);
        const z = next === pk || won ? lerp(1, 1.5, back) : 1; g.save(); g.translate(ax + aw * .34, ay - aw * .34); g.rotate(ang); g.scale(z, z); g.fillStyle = '#b9824a'; g.fillRect(-8, -140, 16, 142); g.fillStyle = mix(RED, PAL.night, .05); g.fillRect(-60, -196, 120, 70); g.fillStyle = CREAM; g.fillRect(-60, -196, 16, 70); g.fillRect(44, -196, 16, 70); g.restore();
        const me = { x: ax, y: ay, w: aw, color: lead.color, rot: hitd < .12 ? .12 : -.1 * wind, state: won ? 'happy' : wind > .3 && next === pk ? 'wow' : 'idle', look: [.7, won ? -.7 : -.2], blink: blinkAt(t, 4), mouth: 1, glow: .55 }, grip = z * aw * ((agent.wide ?? 1) > .7 ? Math.max(.4, (agent.tall ?? .74) - .3) : .28);
        agent(g, me); arm(g, agent, me, 1, [ax + aw * .34 + Math.sin(ang) * grip, ay - aw * .34 - Math.cos(ang) * grip], { bend: .14 });          // its hand on the handle, just above its head, or beside it if it is slim
      });
      const fall = t - T.prize; if (prs && fall > 0) for (let i = 0; i < Math.min(prs, 110); i++) {                       // the prize: a tick for every merged pull request, straight out of the bell
        const d = fall - hash(i, 3) * 1.6; if (d < 0) continue; const vx = (hash(i, 1) - .5) * lay(900, 900), y = FL - TOP - 20 - hash(i, 2) * lay(30, 260) * Math.sin(Math.min(1, d * 1.6) * Math.PI) + 620 * d * d, px = x(pk) + vx * Math.min(d, 1.4); if (y < H + 40) prop(g, 'tick', px, y, lay(7, 7), i % 3 ? PAL.mint : CREAM, (hash(i, 5) - .5) * d * 3, 1);
      }
      confetti(g, t, done, 90); WIDE ? side(g) : bed(g, 0, 840, .82);
      const Q = lay({ x: CX, top: 310, y: 580, h: 230, u: 680, l: 765 }, { x: 500, top: 290, y: 580, h: 240, u: 690, l: 790 });
      line(g, a, Q.x, Q.top, lay(56, 50), t, .15, { maxW: lay(890, 780) });
      bigNumber(g, fmtInt(best.n), Q.x, Q.y, Q.h, t, done, { c: GOLD, sc: RED, step: .03, maxW: lay(860, 800) });
      line(g, unit, Q.x, Q.u, lay(58, 52), t, T.unit, { maxW: lay(890, 780) }); line(g, more, Q.x, Q.l, lay(48, 44), t, T.more, { fill: PAL.mint, maxW: lay(890, 780), ...(prize ? { alpha: P(t, T.more, T.more + .25) * (1 - P(t, T.prize - .2, T.prize)) } : {}) }); line(g, prize, Q.x, Q.l, lay(48, 44), t, T.prize, { fill: PAL.mint, maxW: lay(890, 780) });
      return { bloom: .55, flash: won ? .5 * (1 - P(t, done, done + .35)) : 0, flashColor: '#ffffff' };
    },
    sfx(s, t0) { order.forEach((i, k) => { s.stamp(t0 + at[i], .5); s.pluck(t0 + at[i] + .1, 57 + Math.round(17 * M[i].commits / best.n), .6, .3); }); s.riser(t0 + done - 1.5, t0 + done, .5); s.impact(t0 + done, 1); s.bell(t0 + done, 88, 1, 2); s.sparkle(t0 + done + .2, .9, 84); if (prs) for (let i = 0; i < 8; i++) s.pop(t0 + T.prize + i * .125, 72 + [0, 2, 4, 7, 9][i % 5], .5); },
  };
}

// ---------- the trunk: out comes one prop for every skill the user made ----------
export function trunk(ctx) {
  const { D, lead, agent, say, have, room = NAMES } = ctx, K = have('skills') ? D.skills : {}, made = K.made, names = (K.names || []).slice(0, room), k = names.length, some = big(D, 'made', made); if (!some && !k) return null;
  const runs = big(D, 'runs', K.runs) ? K.runs : null; if (!runs && !big(D, 'many', made) && !k) return null;           // a handful by itself is for the sign on the rooftops; with names it is what the trunk is for, and nobody counts
  const n = Math.min(made, 24), a = say('trunk.made', tr('skills, made by you', '个 skill，你亲手做的'));
  const star = runs || (big(D, 'many', made) ? made : null), unit = runs ? say('trunk.runs', tr('times your agents reached for them', '次，被你的 AI 拿来用')) : !star ? say('trunk.names', tr('made by you, ready on call', '亲手打造，随叫随到')) : say('trunk.unit', tr('skills, made by you', '个 skill，你亲手做的')), top = runs && some ? '' : say('trunk.open', tr('what is in the trunk?', '箱子里，是你的独门手艺'));
  const inside_ = n - k, step = k ? (inside_ ? pace(inside_, 2) : 0) : pace(n, 3), first = k ? beats(1 + inside_ * step) : 0;   // the ones without a yes only peep out; then the others, two beats each
  const out = i => k && i >= inside_ ? first + i - inside_ : 1 + i * step, count = t => { if (k && t >= first) return n; let c = 0; while (c < n && t >= out(c)) c++; return c; };
  const done = beats(Math.max(out(n - 1) + (k ? 1 : .75), (top ? .3 : 1) + readTime(top, top ? '' : made + ' ' + a, ...asRead(names)) + (top ? 0 : .5))), T = { unit: done + .3 }, dur = evenBeats(T.unit + readTime(star || '', unit) + 1.6);
  const C = lay({ x: 540, fl: 1530, w: 430, h: 210 }, { x: 1400, fl: 985, w: 420, h: 200 }), per = n <= 4 ? n : n <= 12 ? Math.ceil(n / 2) : lay(6, 8), rows = Math.ceil(n / per), cell = n <= 4 ? 15 : n <= 12 ? 12 : 8, props = Object.keys(PROP).filter(k => k !== 'tick');
  const seat = i => { const r = Math.floor(i / per), m = r === rows - 1 ? n - r * per : per, u = m === 1 ? 0 : (i % per) / (m - 1) * 2 - 1; return [C.x + u * lay(n <= 4 ? 300 : 370, n <= 4 ? 300 : 370) * (m / per), C.fl - C.h - lay(330, 330) + u * u * 70 - (rows - 1 - r) * cell * 13.5 + (n > 12 ? 60 : 0)]; };
  const cols = k > 3 ? 2 : 1, place = i => { const r = Math.floor(i / cols), last = r === Math.ceil(k / cols) - 1 && k % cols; return [C.x + (cols === 1 || last ? 0 : (i % 2 * 2 - 1) * lay(203, 202)), C.fl - C.h - lay(160, 150) - (Math.ceil(k / cols) - 1 - r) * lay(96, 90)]; };
  return {
    id: 'trunk', dur, mood: 'groove', uses: some ? ['skills.made'] : [], cues: [{ at: 1, kind: 'hit' }, { at: done, kind: 'hit' }],
    draw(g, t) {
      const [sx, sy] = shake(t, done, 15), open = P(t, .5, 1, E.out3), won = t > done;
      camera(g, CX + sx, H / 2 + sy, 1 + .03 * P(t, done, dur), 0, () => {
        inside(g, t, C.x, C.fl, 560); const x0 = C.x - C.w / 2, y0 = C.fl - C.h;
        g.save(); g.globalCompositeOperation = 'lighter'; const lg = g.createLinearGradient(0, y0, 0, y0 - 620); lg.addColorStop(0, rgba(GOLD, .55 * open)); lg.addColorStop(1, rgba(GOLD, 0)); g.fillStyle = lg; g.beginPath(); g.moveTo(x0 + 30, y0); g.lineTo(x0 - 170, y0 - 620); g.lineTo(x0 + C.w + 170, y0 - 620); g.lineTo(x0 + C.w - 30, y0); g.fill(); g.restore();
        g.save(); g.translate(x0, y0 + 6); g.fillStyle = mix(PAL.dusk, PAL.night, .35); const lid = 150 * open; g.fillRect(-8, -lid - 14, C.w + 16, lid + 14); g.fillStyle = mix(GOLD, PAL.night, .25); g.fillRect(-8, -lid - 14, C.w + 16, 12); g.restore();
        if (k) for (let i = 0; i < inside_; i++) { const d = t - out(i), q = clamp(d / .6), rest = i < 7; if (d < 0 || (q === 1 && !rest)) continue; const X = C.x + ((i % 7) / 6 * 2 - 1) * (C.w / 2 - 60), Y = y0 + (rest ? lerp(60, -22 + Math.sin(t * 3 + i * 2) * 9, E.out3(q)) : 60) - Math.sin(q * Math.PI) * 190; prop(g, props[(i * 3) % props.length], X, Y, 8, COL[i % 5], Math.sin(t * 2 + i) * .1 + (1 - q) * 2, 1); }
        else for (let i = 0; i < n; i++) { const d = t - out(i); if (d < 0) continue; const q = E.out3(clamp(d / .55)), [x, y] = seat(i), c = COL[i % 5], bob = Math.sin(t * 2.5 + i * 1.3) * 12 * q, X = lerp(C.x, x, q), Y = lerp(y0 + 40, y, q) - Math.sin(q * Math.PI) * 60 + bob; glow(g, X, Y, cell * 11, c, .32 * q); prop(g, props[(i * 3) % props.length], X, Y, cell, c, (1 - q) * 3 + Math.sin(t * 2 + i) * .07, .35 + .65 * q); }
        g.fillStyle = mix(PAL.line, PAL.night, .3); g.fillRect(x0, y0, C.w, C.h); g.fillStyle = mix(PAL.dusk, PAL.night, .35); for (let k = 0; k < 4; k++) g.fillRect(x0, y0 + 48 + k * 46, C.w, 5); g.fillStyle = GOLD; for (const x of [x0, x0 + C.w - 34]) g.fillRect(x, y0, 34, C.h); g.fillRect(x0, y0, C.w, 16); g.fillRect(C.x - 34, y0 + 10, 68, 62); g.fillStyle = PAL.night; g.fillRect(C.x - 8, y0 + 30, 16, 26);
        for (let i = 0; i < k; i++) { const d = t - out(inside_ + i); if (d < 0) continue; const q = E.out3(clamp(d / .45)), [x, y] = place(i), bob = Math.sin(t * 2.2 + i * 1.7) * 5 * q; tag(g, names[i], lerp(C.x, x, q), lerp(y0 + 20, y, q) - Math.sin(q * Math.PI) * 50 + bob, 44, lay(390, 384), COL[i % 5], .3 + .7 * q, props[(i * 3 + 1) % props.length]); }
        const jump = won ? Math.abs(Math.sin((t - done) * TAU)) * 44 : 0; const me = { x: x0 + C.w + lay(58, 104), y: C.fl + 26 - jump, w: lay(190, 190), color: lead.color, state: won ? 'happy' : open > .3 ? 'wow' : 'idle', look: [-.6, -.8], blink: blinkAt(t, 6), mouth: 1, glow: .55 }, lift = [x0 + C.w + 2, y0 - 66 * open], cheer = s => spotOn(me, s * ((agent.wide ?? 1) * .5 + .16), (agent.tall ?? .74) + .1), free = P(t, done, done + .2);
        agent(g, me); arm(g, agent, me, -1, won ? cheer(-1).map((v, i) => lerp(lift[i], v, free)) : lift, { bend: .12 }); if (won) arm(g, agent, me, 1, cheer(1).map((v, i) => lerp(spotOn(me, (agent.wide ?? 1) * .46, .4)[i], v, free)), { bend: .12 });          // it holds the lid up, and then throws up its hands
      });
      if (won) confetti(g, t, done, 70); WIDE ? side(g) : bed(g, 0, 860, .82);
      const Q = lay({ x: CX, top: 330, y: 600, h: 220, u: 705 }, { x: 500, top: 320, y: 610, h: 230, u: 715 });
      if (!top) { const c = Math.round(made * count(t) / n), X = lay(CX - 250, 310); if (c > 0) bigNumber(g, fmtInt(c), X, Q.top + 8, lay(108, 100), t, -9, { c: PAL.mint, sh: '', align: 'right', maxW: 200 }); line(g, a, X + 34, Q.top, lay(54, 50), t, 1, { align: 'left', maxW: lay(600, 540) }); }
      line(g, top, Q.x, Q.top, lay(58, 52), t, .2, { maxW: lay(890, 780) });
      if (star) bigNumber(g, fmtInt(star), Q.x, Q.y, Q.h, t, done, { c: PAL.paper, sh: 'check', sc: PAL.violet, step: .04, maxW: lay(860, 800) });
      line(g, unit, Q.x, star ? Q.u : Q.top + lay(130, 120), star ? lay(58, 52) : lay(76, 66), t, T.unit, { fill: GOLD, maxW: lay(890, 780) });
      return { bloom: .55 };
    },
    sfx(s, t0) { s.whoosh(t0 + .5, .5, .5); for (let i = 0; i < n; i++) s.pop(t0 + out(i), 60 + [0, 2, 4, 7, 9][i % 5] + 12 * Math.floor(i / 10), .8); s.impact(t0 + done, .9); s.sparkle(t0 + T.unit, .7, 86); },
  };
}
