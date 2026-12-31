import { W, H, CX, CY, PAL, E, P, clamp, lerp, hash, lay, tr, text, wrap, camera, shake, glow, sky, stars, mix, rgba, F, fmtInt, numGrid, bigNumber, blinkAt, cursorOn, readTime, beats, evenBeats } from '/engine/index.js';

// A run over the rooftops: the lead lands on one dark sign after another and each lights up with an odd little number.
// The sign holds that many pictures (seven projects out there, seven rockets); past eight it becomes a wall of them. At the end
// the view opens and every sign burns at once.
const ART = {
  rocket: '....#....|...###...|...#.#...|...###...|..#####..|..#####..|.##.#.##.|....#....|...#.#...',
  bug: '..#...#..|...###...|#.#####.#|.#######.|..#####..|#########|..#####..|.#.###.#.|#.......#', flask: '..#####..|...#.#...|...#.#...|...#.#...|..#...#..|.#.....#.|.#######.|#########|#########',
  keys: '#########|#.......#|#.#.#.#.#|#.......#|#.#.#.#.#|#.......#|#.#####.#|#.......#|#########',
  wrench: '.##...##.|.##...##.|.##...##.|.#######.|..#####..|...###...|...###...|...###...|...###...', face: '#########|#########|##.###.##|##.###.##|#########|###...###|#########', talk: '.#######.|#########|#.##.##.#|#########|.#######.|..##.....|.##......',
  anvil: '.#######.|#########|.########|...####..|....##...|....##...|...####..|..######.|.########',
  spark: '....#....|....#....|...###...|..#####..|#########|..#####..|...###...|....#....|....#....', tick: '........#|.......##|#.....##.|##...##..|.##.##...|..###....|...#.....', page: '######...|#....##..|#....###.|#......#.|#.####.#.|#......#.|#.####.#.|#......#.|########.',
  flame: '....#....|...##....|...###...|..####.#.|.##.####.|.#..####.|.##..###.|.###..##.|..#####..', bolt: '.....##..|....##...|...##....|..#####..|.#####...|...##....|..##.....|.##......|.#.......',
};
// key, facts path, smallest number worth a sign (little data, lots of data), picture, words. The best come first: what the
// agents brought in and who they sent out, then days and characters. Projects are counted from two up, because one is a story about that project
const FEATS = [
  ['merged', 'code.prs.merged', 2, 20, 'tick', () => tr('pull requests merged', '个 PR 合并了')],
  ['launched', 'code.launched', 2, 2, 'rocket', () => tr('projects in orbit', '个项目上线了')],
  ['skills', 'skills.made', 2, 3, 'anvil', () => tr('skills, made by you', '个自制 skill')],
  ['helpers', 'together.subagents', 3, 30, 'face', () => tr('subagents sent out', '个子代理来帮过忙')],
  ['fixes', 'code.fixes', 3, 30, 'bug', () => tr('fixes. bugs evicted.', '次修复，虫全跑了')],
  ['run', 'together.longest_run_h', 2, 6, 'bolt', () => tr('hours, hands-free', '小时没歇气')],
  ['streak', 'span.streak.n', 3, 10, 'flame', () => tr('days, no gaps', '天没断过')],
  ['chars', 'together.prompt_chars', 500, 20000, 'keys', () => tr('characters, all yours', '个字，你敲的')],
  ['talks', 'together.compactions', 2, 5, 'talk', () => tr('gloriously long chats', '次聊到装不下')],
  ['tools', 'together.tool_calls', 60, 2000, 'wrench', () => tr('toolbox raids', '次翻工具箱')],
  ['features', 'code.features', 3, 30, 'spark', () => tr('new tricks added', '个新花样出炉')],
  ['files', 'code.files_created', 10, 200, 'page', () => tr('files conjured up', '个文件变出来')],
  ['experiments', 'code.explorations', 2, 3, 'flask', () => tr('experiments, no regrets', '场痛快的实验')],
];
// Pull requests can have a second half: some went back and were worked over before they were merged, and that share of the ticks takes another
// turn. The logs cannot tell a person from an agent among those who sent them back, so it only shows in a film that writes the line itself
function again(p, say) {
  const n = p?.reworked, line = n >= 1 && p.merged >= n ? say('feats.again', null) : null; return line ? { share: n / p.merged, line } : null;
}
/** which of the m ticks on the sign take that turn, evenly spread: the number of those before tick k, or -1 */
const turnOf = (k, m, share) => { const q = Math.max(1, Math.round(m * share)), a = Math.floor(k * q / m); return Math.floor((k + 1) * q / m) > a ? a : -1; };
const TURN = .125;                                       // one tick after another, a sixteenth apart
const NEON = [PAL.mint, PAL.pink, PAL.gold, PAL.sky, PAL.violet];

export function feats(ctx) {
  const { D, agents, lead, agent, say, have } = ctx, small = ['tiny', 'light'].includes(D.size), told = [...(ctx.title?.uses || []), ...(ctx.told || [])];
  const list = FEATS.map(([id, path, lo, hi, art, words]) => ({ id, art, words, path, v: path.split('.').reduce((o, k) => o?.[k], have(path.split('.')[0]) ? D : null), lo: small ? lo : D.size === 'heavy' ? hi : Math.sqrt(lo * hi) }))
    .filter(f => Number.isFinite(f.v) && f.v >= f.lo && !told.includes(f.path)).slice(0, small ? 3 : 4).reverse();   // what the title or another act says is left to them
  if (list.length < 2) return null;
  const n = list.length, pen = document.createElement('canvas').getContext('2d'), crew = agents.slice(0, 5), m = crew.length || 1, aw = lay(210, 200);
  const SW = lay(850, 1080), SH = lay(640, 560), DX = lay(760, 1240), DY = lay(620, 250), at = i => [i * DX, -i * DY];     // a staircase of rooftops
  let t0 = .5; const signs = list.map((f, i) => {
    const s = Number.isInteger(f.v) ? fmtInt(f.v) : String(f.v), lines = wrap(pen, say('feats.' + f.id, f.words(f.v)), F.pixel(lay(70, 68)), SW - 90), two = f.id === 'merged' ? again(D.code.prs, say) : null;
    const land = t0, more = Math.ceil((.2 + readTime(s, ...lines)) * 4) / 4; t0 += beats((two ? more + readTime(two.line) + .3 : .22 + readTime(s, ...lines)) + (i < n - 1 ? .3 : .1)); return { ...f, s, lines, two, more, land, off: i < n - 1 ? t0 - .24 : 1e9, color: NEON[i % 5], G: numGrid(s, 18), pix: ART[f.art].split('|') };
  });
  const open = t0, dur = evenBeats(open + 2.6), X1 = (n - 1) * DX, Y1 = (n - 1) * DY, zoom = Math.min((W * lay(.84, .88)) / (X1 + SW), lay(1250, 900) / (Y1 + SH + 330));
  signs.forEach((s, i) => { s.back = open + .75 + i * .125; });         // a sign that has had its turn goes dark, and comes on again, words and all, once every sign is in view
  const neon = d => d < 0 ? 0 : d < .05 ? 1 : d < .1 ? .15 : d < .16 ? .9 : d < .2 ? .35 : 1;      // a tube catching
  const on = (s, t) => neon(t - s.land) * Math.max(1 - P(t, s.off - .12, s.off), neon(t - s.back));
  const art = (g, pix, x, y, c) => { for (let j = 0; j < pix.length; j++) for (let i = 0; i < 9; i++) if (pix[j][i] === '#') g.fillRect(Math.round(x + i * c), Math.round(y + j * c), c, c); };

  const sign = (g, s, i, t) => {
    const [x, y] = at(i), l = on(s, t), press = t > s.land ? Math.exp(-(t - s.land) * 7) * Math.cos((t - s.land) * 22) * 16 : 0, all = t > open ? .5 + .5 * Math.sin((t - open) * 12.566 - i * 1.2) : 0;
    g.save(); g.translate(x, y + press);
    g.fillStyle = mix(PAL.line, PAL.night, .55); for (const q of [-.36, .36]) g.fillRect(q * SW - 12, SH / 2, 24, 90);
    if (l > .3) glow(g, 0, 0, SW * .85, s.color, .2 * l + .12 * all);
    g.fillStyle = mix('#0a0e26', mix(s.color, PAL.night, .8), l); g.fillRect(-SW / 2, -SH / 2, SW, SH);
    const tube = (o, w, c) => { g.strokeStyle = c; g.lineWidth = w; g.strokeRect(-SW / 2 + o, -SH / 2 + o, SW - 2 * o, SH - 2 * o); };
    if (l) { tube(20, 20, rgba(s.color, .22 * l)); tube(20, 8, mix(s.color, PAL.night, 1 - l)); tube(20, 3, mix(mix(s.color, '#ffffff', .6), PAL.night, 1 - l)); } else tube(20, 8, mix(PAL.dusk, PAL.night, .35));
    const c = Math.max(1, Math.round(s.v)), few = c <= 8, cell = few ? (c <= 5 ? 13 : 9) : 5, gap = few ? (c <= 5 ? 34 : 14) : 17, per = few ? c : Math.min(c, Math.floor((SW - 90) / (9 * cell + gap))), rows = few || s.two ? 1 : Math.min(2, Math.ceil(c / per)), pw = 9 * cell + gap;
    for (let k = 0; k < per * rows && k < c; k++) {
      const row = Math.floor(k / per), d = t - s.land - .125 - (few ? k * .125 : (k % per) * .018 + row * .125), lit = d < 0 ? 0 : clamp(d / .08), run = few ? .82 + .18 * Math.sin(t * 6 - k) : .5 + .5 * Math.max(0, Math.sin(t * 5 - (k % per) * .55 - row));
      const hop = few ? Math.sin(Math.PI * clamp(d / .28)) * -26 - Math.max(0, Math.sin(t * 6.283 - k * .7)) * 5 : 0;
      const turn = s.two ? turnOf(k, per, s.two.share) : -1, u = turn < 0 ? -1 : (t - s.land - s.more - turn * TURN) / .75, away = u > 0 && u < 1, up = away ? Math.sin(Math.PI * u) * -26 : 0;
      g.fillStyle = lit * l ? mix(PAL.night, away && u < .75 ? PAL.pink : s.color, away ? l : .16 + .84 * run * lit * l) : mix(PAL.dusk, PAL.night, .62); art(g, s.pix, -(per * pw - gap) / 2 + (k % per) * pw, -SH / 2 + 62 + row * (9 * cell + 14) + (few ? (117 - s.pix.length * cell) / 2 : 0) + hop + up, cell);
    }
    const shown = Math.max(1 - P(t, s.off - .12, s.off), P(t, s.back, s.back + .1)); if (t >= s.land + .1 && shown > 0) {
      const by = SH / 2 - 62 - (s.lines.length - 1) * 70 - (s.two ? 66 : 0); g.save(); g.globalAlpha = shown;
      bigNumber(g, s.s, 0, by - lay(122, 126), lay(210, 176), t, s.land + .1, { step: .025, sc: mix(s.color, PAL.night, .3), depth: 2, maxW: SW - 120 });
      s.lines.forEach((ln, k) => text(g, ln, 0, by + k * 70, { font: F.pixel(lay(70, 68)), fill: PAL.paper, alpha: P(t, s.land + .2, s.land + .3) }));
      if (s.two) text(g, s.two.line, 0, SH / 2 - 52, { font: F.pixel(lay(50, 52)), alpha: P(t, s.land + s.more, s.land + s.more + .12), maxW: SW - 110 });
      g.restore();
    }
    g.restore();
  };
  const tower = (g, i, t) => {                                          // what each sign stands on
    const [x, y] = at(i), top = y + SH / 2 + 84, w = SW * .98; g.fillStyle = mix(PAL.deep, PAL.night, clamp(.25 + .12 * i)); g.fillRect(x - w / 2, top, w, H * 4); g.fillStyle = mix(PAL.line, PAL.night, .5); g.fillRect(x - w / 2 - 16, top - 14, w + 32, 26);
    for (let r = 0; r < 40; r++) for (let c = 0; c < 9; c++) { const z = hash(i * 11 + c, r, 5); if (z < .55) continue; g.fillStyle = z > .93 ? PAL.pink : z > .8 ? PAL.gold : PAL.dusk; g.globalAlpha = z > .8 ? (Math.sin(t * .8 + z * 700) > -.7 ? .7 : .15) : .5; g.fillRect(x - w / 2 + 44 + c * (w - 88) / 9, top + 70 + r * 96, 46, 52); } g.globalAlpha = 1;
  };
  const roof = i => { const [x, y] = at(i); return [x, y - SH / 2 + 10]; };

  return {
    id: 'feats', dur, mood: 'groove', uses: list.map(f => f.path), cues: [{ at: open, kind: 'hit' }],
    draw(g, t) {
      let k = 0; while (k < n - 1 && t >= signs[k + 1].land) k++;      // the sign under the lead's feet
      const next = signs[k + 1], jump = next ? P(t, next.land - .5, next.land) : 0, go = E.io3(jump), a = at(k), b = at(Math.min(k + 1, n - 1)), wide = P(t, open - .1, open + .75, E.io5), drift = (t - signs[k].land) * 6;
      const hit = signs.reduce((q, s) => { const [p, r] = shake(t, s.land, 13); return [q[0] + p, q[1] + r]; }, [0, 0]), z = lerp(1 + .03 * Math.sin(Math.PI * jump) * -4, zoom * (1 + .03 * P(t, open + .7, dur)), wide);
      const cx = lerp(lerp(a[0], b[0], go), X1 / 2 + lay(30, 0) / zoom, wide) + hit[0], cy = lerp(lerp(a[1], b[1], go) - lay(20, 70) - drift * (1 - jump) * .4, -Y1 / 2 - lay(90, 90), wide) + hit[1];
      sky(g, PAL.night, mix(PAL.deep, mix(PAL.violet, PAL.pink, .3), .35)); stars(g, t, { dx: -cx * .06, n: 150, y1: H * .8 });
      for (let l = 0; l < 2; l++) { g.fillStyle = mix(PAL.dusk, PAL.night, l ? .72 : .58); const zz = lerp(1, .55, wide), w = 150 * zz; for (let i = -1; i < W / w + 1; i++) { const q = i + Math.floor(cx * (.08 + l * .08) / 150), xx = i * w - ((cx * (.08 + l * .08)) % 150) * zz, h = (260 + hash(q, l, 21) * lay(620, 420)) * zz + (l ? 0 : 160); g.fillRect(xx, H - h + cy * .05, w - 14 * zz, H * 2); } }
      camera(g, cx, cy, z, 0, () => {
        for (let i = n - 1; i >= 0; i--) if (wide > 0 || Math.abs(i - k) < 2) { tower(g, i, t); sign(g, signs[i], i, t); }
        const party = t > open + .1, bop = i => (party ? Math.max(0, Math.sin((t - open) * 12.566 - i)) * 46 : 0);
        for (let i = 0; i < n; i++) {                                    // the others wait on the next roofs and cheer
          const c = m > 1 ? crew[1 + i % (m - 1)] : null; if (!c || (wide === 0 && Math.abs(i - k) > 1)) continue; const [x, y] = roof(i), d = t - signs[i].land, side = i % 2 ? -1 : 1, cheer = d > 0 && d < .9 ? Math.abs(Math.sin(d * 7)) * 40 * (1 - d / .9) : 0;
          agent(g, { x: x + side * SW * .33, y: y - cheer - bop(i), w: aw * .72, color: c.color, state: d > 0 ? 'happy' : 'idle', look: [-side, d > -.5 ? -.6 : 0], blink: blinkAt(t, i + 5), mouth: cursorOn(t, i + 1), glow: .4 });
        }
        const [x0, y0] = roof(k), [x1, y1] = roof(Math.min(k + 1, n - 1)), first = P(t, 0, .5), arc = Math.sin(Math.PI * jump) * lay(250, 220), fall = t < .5 ? (1 - first * first) * -900 : 0, air = t < .5 || jump > .02, d = t - signs[k].land, sq = air ? 0 : Math.exp(-d * 9) * .24, crouch = next && !air ? P(t, next.land - .66, next.land - .5) * .16 : 0;
        agent(g, { x: lerp(x0, x1, jump), y: lerp(y0, y1, E.in2(jump) * .6 + jump * .4) - arc + fall - bop(0), w: aw, color: lead.color, state: party ? 'happy' : air ? 'wow' : d < .25 ? 'idle' : 'happy', look: jump > 0 || crouch > 0 ? [.8, -.4] : [0, d > .25 ? .7 : 1], blink: d >= 0 && d < .12 ? 1 : blinkAt(t, 3), mouth: cursorOn(t, 0), rot: jump > 0 ? jump * Math.PI * 2 : 0, sx: 1 + sq + crouch * .6, sy: 1 - sq - crouch, glow: .55 });
      });
      const f = Math.max(...signs.map(s => (t >= s.land ? .16 * Math.exp(-(t - s.land) * 14) : 0)), t > open + .75 ? .16 * Math.exp(-(t - open - .75) * 7) : 0);
      return { flash: f, flashColor: signs[k].color, bloom: .7 };
    },
    sfx(s, t0) {
      signs.forEach((q, i) => { s.whoosh(t0 + q.land - .45, .45, .45, false, i % 2 ? .4 : -.4); s.stamp(t0 + q.land, .7); const c = Math.min(8, Math.round(q.v)); for (let k = 0; k < c; k++) s.pluck(t0 + q.land + .125 + k * .125, 72 + [0, 4, 7, 12, 14, 16, 19, 24][k], .4, .2); if (q.two) for (let k = 0; k < 4; k++) s.pop(t0 + q.land + q.more + k * .125, [60, 64, 67, 72][k], .5); });
      s.whoosh(t0 + open - .1, .8, .8); s.sparkle(t0 + open + .75, .9, 84); signs.slice(0, -1).forEach((q, i) => s.pluck(t0 + q.back, 72 + [0, 4, 7][i], .5, .3));
    },
  };
}
