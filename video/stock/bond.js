import { W, H, CX, PAL, E, P, clamp, lerp, hash, noise, lay, tr, text, wrap, camera, glow, sky, stars, mix, rgba, F, fmtInt, fmtDate, spring, blinkAt, cursorOn, readTime, beats, evenBeats, BEAT } from '/engine/index.js';

// The lead walks through the seasons you shared, and every day it showed up sends one star into the sky. They look
// scattered. Then the view swings round, the stars line up, and they were its own face the whole time.
// There are exactly as many bright stars as days; only the first and last dates are known, so no other day gets one.
const PX = 20;                                           // one pixel of the hills
//                 winter       spring       summer       autumn
const LEAF = ['#b9c6ff', PAL.pink, PAL.mint, PAL.orange], CAP = ['#c9d4ff', '#5a6fd0', '#2f7f8f', '#8a5a7a'], FALL = [150, 70, -46, 105];

/** n stars that make the agent's face inside a w x h box around 0,0. Few stars: the corners of the window, eyes, a smile. Many: they fill it. */
function face(n, w, h) {
  const eye = n < 14 ? 1 : n < 40 ? 2 : n < 120 ? 4 : 8, mouth = n < 3 ? 0 : n < 7 ? n - 2 : n < 40 ? Math.min(3, n - 6) : 7;
  const edge = n < 7 ? 0 : Math.min(n - eye * 2 - mouth, 64), out = [], ey = h * .04, my = ey + w * .19, bar = -h * .324;
  if (n === 1) return [{ x: 0, y: 0, kind: 'eye', cy: 0 }];
  for (const s of [-1, 1]) for (let k = 0; k < eye; k++) { const c = eye > 2 ? 2 : 1, r = eye / c; out.push({ x: s * w * .17 + (k % c - (c - 1) / 2) * w * .05, y: ey + (Math.floor(k / c) - (r - 1) / 2) * w * (r > 2 ? .044 : .062), cy: ey, kind: 'eye' }); }
  for (let k = 0; k < mouth; k++) { const u = mouth < 2 ? 0 : k / (mouth - 1) * 2 - 1; out.push({ x: u * w * .1, y: my - Math.abs(u) ** 3 * w * .04, kind: 'mouth' }); }
  const per = 2 * (w + h), at = u => { u = (u % 1 + 1) % 1 * per; return u < w ? [u - w / 2, -h / 2] : u < w + h ? [w / 2, u - w - h / 2] : u < 2 * w + h ? [w / 2 - (u - w - h), h / 2] : [-w / 2, h / 2 - (u - 2 * w - h)]; };
  const us = [0, w / per, (w + h) / per, (2 * w + h) / per], loose = edge - (edge > 5 ? 6 : 4), wob = n < 40 ? 11 : 4;
  for (let k = 0; k < loose; k++) us.push((k + .62) / loose);
  if (edge) for (const u of us.sort((a, b) => a - b)) { const [x, y] = at(u); out.push({ x: x + (hash(out.length, 5) - .5) * wob * 2, y: y + (hash(out.length, 6) - .5) * wob * 2, kind: 'edge' }); }
  if (edge > 5) for (const s of [-1, 1]) out.push({ x: s * w / 2, y: bar, kind: 'bar' });
  for (let k = 1; out.length < n; k++) {                 // an even scatter inside, clear of the eyes and the mouth
    const x = ((k * .7548776662) % 1 - .5) * w * .95, y = ((k * .5698402910) % 1 - .5) * h * .93;
    if (Math.abs(Math.abs(x) - w * .17) < w * .075 && Math.abs(y - ey) < w * .125 || Math.abs(x) < w * .15 && Math.abs(y - my) < w * .055 || Math.abs(y - bar) < 14) continue;
    out.push({ x, y, kind: 'in' });
  }
  return out;
}

export function bond(ctx) {
  const { D, lead, agent, say } = ctx, solo = ctx.agents.length < 2, n = lead.days ?? (solo ? D.span?.active_days : null); if (!n) return null;
  const from = lead.first ?? (solo ? D.span?.first : null), to = lead.last ?? (solo ? D.span?.last : null), day = k => say('bond.day', tr('day {n}', '第 {n} 天')).replace('{n}', fmtInt(k));
  const first = say('bond.first', (from ? fmtDate(from) + tr(', ', '，') : '') + tr('the first star', '第一颗星')), last = n > 1 && say('bond.last', (to ? fmtDate(to) + tr(', ', '，') : '') + day(n));
  const reveal = say('bond.reveal', n === 1 ? tr('every sky starts with one.', '满天星星，也是从一颗开始的。') : n === 2 ? tr('two stars. eye contact.', '两颗星，对上眼了。') : tr('it was there the whole time.', '原来它一直都在。'));
  const walk = Math.ceil((.2 + readTime(first)) * 4) / 4, way = clamp(.75 + Math.log2(n) * .45, 1.2, 3.1), hop = BEAT / 2, hops = n < 2 ? 0 : n > 14 ? Math.round(way / hop) : (n - 1) * Math.max(1, Math.round(way / (n - 1) / hop)), stop = walk + hops * hop, turn = beats(stop + (n > 1 ? .7 : 0)), seen = turn + 1.05, line = turn + .9;
  const dur = evenBeats(Math.max(line + readTime(reveal), stop + readTime(last || '') + readTime(reveal)) + .7);

  const L = lay({ x: 540, y: 1310, w: 230, fx: 540, fy: 715, fw: 750, zoom: 1.6 }, { x: 420, y: 925, w: 220, fx: 1340, fy: 385, fw: 760, zoom: 1.5 }), fh = L.fw * .72;
  const rank = Array.from({ length: n }, (_, i) => i).sort((a, b) => hash(a, 41) - hash(b, 41)), room = lay([30, 1050, 400, 1080], [820, 1890, 70, 700]);
  const S = face(n, L.fw, fh).map((s, i) => {            // when each star leaves, and where it seems to be until the view swings round
    const k = n > 1 ? rank[i] / (n - 1) : 0, at = rank[i] === 0 ? .55 : walk + (stop - walk) * (n > 14 ? k ** .6 : k);
    return { ...s, i, at, x: L.fx + s.x, y: L.fy + s.y, cy: L.fy + (s.cy ?? s.y), ox: at < walk ? lay(700, 1000) : lerp(room[0], room[1], (i * .618034 + .3) % 1), oy: at < walk ? lay(520, 170) : lerp(room[2], room[3], hash(i, 12)) };
  });
  const edge = S.filter(s => s.kind === 'edge'), smile = S.filter(s => s.kind === 'mouth'), bar = S.filter(s => s.kind === 'bar'), links = [...edge.map((s, i) => [s, edge[(i + 1) % edge.length]]), ...smile.slice(1).map((s, i) => [smile[i], s]), ...(bar.length ? [bar] : [])];

  const month = iso => { const [y, m, d] = iso.split('-').map(Number); return y * 12 + m - 1 + ((d || 15) - 1) / 31; }, south = /^(Australia|Antarctica)|Auckland|Sao_Paulo|Buenos_Aires|Santiago|Johannesburg|Montevideo/.test(D.tz || '') ? 6 : 0;
  const m0 = month(from || '2026-10-15') + south, m1 = month(to || from || '2026-10-15') + south;
  const season = t => { const s = (((lerp(m0, m1, P(t, walk, stop)) - .5) / 3) % 4 + 4) % 4, i = Math.floor(s), f = E.io3(clamp((s - i - .15) / .7)); return { i, j: (i + 1) % 4, f, of: c => mix(c[i], c[(i + 1) % 4], f), w: k => (k === i ? 1 - f : k === (i + 1) % 4 ? f : 0) }; };
  const START = 5200, END = START + (stop - walk) * 430 + 1, RATE = [.35, .65, 1, 1.5];
  const ground = (x, l) => L.y + [-lay(190, 130), -lay(90, 62), 0, lay(320, 215)][l] + noise(x / [330, 260, 420, 300][l] + l * 9, l + 3) * [80, 46, 24, 50][l];

  const hills = (g, l, dx, se, lit) => {
    const near = mix(PAL.night, PAL.dusk, [.62, .4, .2, .06][l]), col = mix(near, lead.color, lit * [.16, .1, .05, .02][l]), cap = mix(col, se.of(CAP), [.25, .4, .75, .12][l]), a = Math.floor((dx - W * .1) / PX) - 26, b = a + Math.ceil(W * 1.2 / PX) + 52;
    if (l < 2) for (let k = Math.floor(a / 9); k <= b / 9; k++) {        // trees in the colour of their season; they fade where they would stand on its head
      const x = (k * 9 + Math.floor(hash(k, l, 9) * 5)) * PX, clear = clamp((Math.abs(x - dx - L.x) - 160) / 90); if (hash(k, l, 8) < .3 || !clear) continue; const y = Math.round(ground(x, l) / 10) * 10, u = [12, 18][l], r = 2 + Math.floor(hash(k, l, 10) * 2), leaf = mix(near, se.of(LEAF), [.4, .55][l]);
      g.globalAlpha = clear; g.fillStyle = mix(near, PAL.night, .45); g.fillRect(x - dx - u / 2, y - u * 5, u, u * 5 + 10);
      for (let q = -r; q <= r; q++) { const c = r + 1 - Math.abs(q) * (hash(k, q, 3) > .4 ? 1 : .5); g.fillStyle = mix(leaf, PAL.night, hash(k, q, 4) * .3); const x0 = Math.round(c) * u; g.fillRect(x - dx - x0, y - u * (6 + q + r), x0 * 2 - u * (q & 1), u); }
    } g.globalAlpha = 1;
    for (let i = a; i < b; i++) { const y = Math.round(ground(i * PX, l) / 10) * 10, x = i * PX - dx; g.fillStyle = col; g.fillRect(x, y, PX + 1, H * 1.3 - y); g.fillStyle = cap; g.fillRect(x, y, PX + 1, 10); if (l === 2 && hash(i, 31) > .6) g.fillRect(x + 4, y + 210 + hash(i, 32) * 60, 8, 8);
      if (l === 3 && hash(i, 33) > .45) { const h = 20 + Math.round(hash(i, 34) * 7) * 10; g.fillStyle = col; g.fillRect(x + 5, y - h, 8, h); if (hash(i, 35) > .5) { g.fillStyle = mix(near, se.of(LEAF), .5); g.fillRect(x - 1, y - h - 16, 20, 16); } } }
  };
  const star = (g, x, y, s, c, a, tw, shut = 0, tall = 1) => {
    g.globalAlpha = a; g.fillStyle = c; const h = lerp(s * tall, s * .22, shut), w = lerp(s, s * 1.5, shut); g.fillRect(x - w / 2, y - h / 2, w, h);
    if (s > 8 && !shut && tall < 1.2) { const arm = s * (.9 + tw * .5), b = Math.max(2, s * .2); g.globalAlpha = a * .6; g.fillRect(x - arm, y - b / 2, arm * 2, b); g.fillRect(x - b / 2, y - arm, b, arm * 2); } g.globalAlpha = 1;
  };

  return {
    id: 'bond', dur, mood: 'lift', cues: [{ at: 0, kind: 'hush', to: turn }, { at: turn + 1, kind: 'hit' }],
    draw(g, t) {
      const se = season(t), align = P(t, turn, seen, E.io3), away = lerp(1, .72, P(t, walk, turn)) * (1 - align), lit = P(t, seen - .15, seen + .5), wide = P(t, .3, stop + .3, E.io3);
      const go = P(t, walk, stop, k => k ** 1.25), dx = lerp(START, END, go), wink = t > seen + 1.1 ? Math.max(0, Math.sin(clamp((t - seen - 1.1) / .3) * Math.PI)) : 0;
      sky(g, PAL.night, mix(PAL.deep, se.of(LEAF), .16)); stars(g, t, { n: 70, alpha: .2, y1: L.y - 150, color: PAL.fog, dx: -dx * .03 });
      const zoom = lerp(L.zoom, 1, wide), cx = lerp(L.x + lay(0, 120), CX, wide), cy = lerp(L.y - L.w * lay(.9, .62), H / 2, wide), sx = x => (x - cx) * zoom + CX, sy = y => (y - cy) * zoom + H / 2;

      if (lit > 0) {                                     // the window the stars were outlining
        glow(g, L.fx, L.fy, L.fw * .8, lead.color, (n < 6 ? .24 : .16) * lit * (1 + Math.sin(t * 2) * .12)); g.fillStyle = rgba(lead.color, (.1 + .02 * Math.sin(t * 2)) * lit); g.fillRect(L.fx - L.fw / 2, L.fy - fh / 2, edge.length ? L.fw : 0, fh); if (bar.length) g.fillRect(L.fx - L.fw / 2, L.fy - fh / 2, L.fw, fh * .176);
        links.forEach(([a, b], i) => { const k = P(t, seen + i / links.length * .35, seen + .3 + i / links.length * .35), d = Math.hypot(b.x - a.x, b.y - a.y), m = Math.floor(d / 15); g.fillStyle = mix(lead.color, PAL.paper, .15); g.globalAlpha = .75; for (let q = 1; q < m * k; q++) g.fillRect(Math.round(lerp(a.x, b.x, q / m)) - 3, Math.round(lerp(a.y, b.y, q / m)) - 3, 6, 6); }); g.globalAlpha = 1;
      }
      const hx = sx(L.x), hy = sy(L.y) - L.w * .8 * zoom;
      for (const s of S) {
        if (t < s.at) continue;
        const up = P(t, s.at, s.at + .75, E.out3), far = s.kind === 'in', big = s.kind === 'eye', few = n < 40, tw = Math.sin(t * (2 + hash(s.i, 4) * 3) + s.i), shut = big ? Math.max(wink, 0) : 0;
        const X = lerp(s.x, s.ox, away), Y = lerp(lerp(s.y, s.cy + 10, shut * .85), s.oy, away) + (n < 3 ? 0 : tw * 1.5), x = lerp(hx, X, up), y = lerp(hy, Y, E.out3(up)), base = few ? 13 : far ? 6 : 8;
        const size = lerp(base, big ? (n < 3 ? 66 : n < 14 ? 60 : n < 40 ? 36 : L.fw * (n < 120 ? .045 : .034)) : s.kind === 'mouth' ? (few ? 26 : 20) : far ? 7 : few ? 20 : 11, lit) + (1 - up) * 10, c = mix(PAL.paper, lead.color, big || s.kind === 'mouth' ? .06 : far ? .35 + lit * .5 : .2 + lit * .25);
        const free = clamp((Math.hypot(x - hx, y - sy(L.y) + L.w * .37 * zoom) / (L.w * zoom) - 1.05) / .3); if (!free) continue;   // a star lights up well clear of the lead: nothing sits on its head
        if (up < 1) { g.strokeStyle = rgba(lead.color, .5 * (1 - up) * free); g.lineWidth = 5; g.beginPath(); g.moveTo(lerp(hx, X, lerp(up, 1, -.12)), lerp(hy, Y, E.out3(up) - .06)); g.lineTo(x, y); g.stroke(); }
        if (few || up < 1) glow(g, x, y, (few ? lerp(44, n < 14 ? 70 : 40, lit) : 24) * (1 + tw * .12), lead.color, lerp(.5, .3, lit) * free);
        star(g, x, y, size, c, free * (far ? .62 : .95) * (.85 + tw * .15), n < 40 || lit < .5 ? tw : -.6, shut, big && n < 40 ? 1 + lit * (n < 14 ? .65 : .3) : 1);
      }
      camera(g, cx, cy, zoom, 0, () => {
        for (let l = 0; l < 3; l++) hills(g, l, dx * RATE[l], se, lit);
        const p = t > walk && t < stop ? (t - walk) / hop % 1 : 0, jump = Math.sin(p * Math.PI), wow = t > seen - .2 && t < seen + .75 || t > .6 && t < 1.3, joy = t >= seen + 1.35, puff = 1 + .12 * Math.exp(-6 * (t - .55)) * (t > .55 ? 1 : 0);
        const y = ground(L.x + dx, 2) + 6 - jump * L.w * .3 - (t > seen - .2 && t < seen + .2 ? Math.sin((t - seen + .2) / .4 * Math.PI) * 26 : 0), sq = p ? 1 - .14 * Math.max(0, 1 - p * 5) + jump * .05 : puff * (1 + Math.sin(t * 2.4) * .008);
        g.fillStyle = rgba(PAL.night, .45); g.fillRect(L.x - L.w * .42, ground(L.x + dx, 2) + 2, L.w * .84, 10);
        agent(g, { x: L.x, y, w: L.w, color: lead.color, state: wow ? 'wow' : joy ? 'happy' : 'idle', sy: sq, sx: 2 - sq, rot: p ? Math.sin(p * Math.PI) * .05 : 0, look: t < .5 ? [0, 0] : t < walk ? [.5, -.9] : t < stop ? [.7, -.6] : [lay(0, .8), -1], blink: wink && !joy ? wink : t > 1.4 ? blinkAt(t, 4) : 0, mouth: cursorOn(t), glow: .55 });
      });
      g.save(); g.translate(0, (zoom - 1) * lay(300, 200)); hills(g, 3, dx * RATE[3], se, lit); g.restore();                      // grass close to the lens
      for (let k = 0; k < 4; k++) { const w = se.w(k); if (w <= .02) continue;      // snow, petals, fireflies, leaves, and none of it between the words
        for (let i = 0; i < 46; i++) { const z = .5 + hash(i, k, 1), v = FALL[k] * z, x = ((i * .7548776662 % 1 * (W + 80) - dx * .5 * z + Math.sin(t * 1.3 + i) * 34) % (W + 80) + W + 80) % (W + 80) - 40, y = ((i * .569840291 % 1 * H + t * v) % H + H) % H, s = Math.round(5 + z * 6), pulse = k === 2 ? .5 + .5 * Math.sin(t * 3 + i * 2) : .75;
          g.globalAlpha = w * pulse * .75 * clamp((y - lay(420, 60)) / 200 + (k === 2 ? 0 : .35)); g.fillStyle = k === 0 ? '#dfe6ff' : k === 3 && i % 3 === 0 ? PAL.gold : LEAF[k]; if (lay(y < 350 || y > 1385 && y < 1475, x < 920 && y < 440)) continue; g.fillRect(x, y, s, k === 3 || k === 1 ? s * .7 : s); } g.globalAlpha = 1; }

      const count = S.reduce((a, s) => a + (t >= s.at), 0), say1 = count < 2, words = say1 ? first : t < stop ? day(count) : last, size = lay(78, 74), pop = say1 ? P(t, .1, .3) : 1, bump = t >= stop ? 1 - spring(t - stop) : 0;
      const x = lay(540, 110), y = lay(318, 235) - (n > 1 && !say1 ? bump * 10 : 0);
      text(g, words, x, y, { font: F.pixel(size), align: lay('center', 'left'), fill: PAL.gold, alpha: pop, maxW: lay(900, 720) });
      let px = tr(lay(56, 54), 68), rows; while ((rows = wrap(g, reveal, F.pixel(px), lay(820, 780))).length > 2 && px > 40) px -= 2; const lh = px * 1.28;   // the punchline is written into the ground it stands on; in landscape, under the date
      if (t > line) rows.forEach((r, i) => text(g, r, lay(540, 110), lay(1452 - (rows.length - 1) * 32, 340) + i * lh, { font: F.pixel(px), align: lay('center', 'left'), alpha: P(t, line, line + .3) }));
      const hit = P(t, seen - .05, seen + .4); return { bloom: .6, flash: t > seen - .05 ? .16 * (1 - hit) : 0, flashColor: lead.color };
    },
    sfx(s, t0) {
      S.filter(x => n < 40 || x.i % Math.ceil(n / 40) === 0).forEach(x => s.bell(t0 + x.at, 69 + [0, 3, 5, 7, 10][x.i % 5] + 12 * (x.i % 2), .32, .7, (x.ox / W - .5) * 1.2));
      if (hops > 1) for (let k = 0; k < hops; k++) s.tick(t0 + walk + k * hop, .5); s.whoosh(t0 + turn, 1.1, .7); s.sparkle(t0 + seen, .7, 81);
    },
  };
}
