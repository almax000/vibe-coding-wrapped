// A whole film without the stock look: warm printed paper, a railway line, and carriages for characters.
// It is here to show how far a film may go from the stock one. Do not copy it: find the picture that fits your user.
import { W, H, CX, TAU, E, P, F, clamp, lerp, hash, lay, tr, text, para, wrap, measure, bigNumber, evenBeats, readTime, blinkAt, fmtInt, mix, shake } from '/engine/index.js';

const C = { paper: '#f2e6cf', sand: '#e2cda6', clay: '#c9502f', ink: '#2b2118', sea: '#2f6f73', sun: '#e9a23b' };
const serif = px => F.display(px, 900), RAIL = lay(1330, 800), POLE = lay(420, 250);

/** the body every agent has in this film: a railway carriage with a face in its front window */
function carriage(g, p0) {
  const p = { w: 200, color: C.clay, blink: 0, look: [0, 0], sx: 1, sy: 1, rot: 0, alpha: 1, state: 'idle', ...p0 }, w = p.w, h = w * .8;
  g.save(); g.translate(p.x, p.y); g.rotate(p.rot); g.scale(p.sx, p.sy); g.globalAlpha *= p.alpha;
  g.fillStyle = C.ink; for (const s of [-1, 1]) { g.beginPath(); g.arc(s * w * .28, -w * .07, w * .09, 0, TAU); g.fill(); }
  g.fillStyle = p.color; g.beginPath(); g.roundRect(-w / 2, -h, w, h * .86, [w * .22, w * .22, w * .05, w * .05]); g.fill(); g.lineWidth = w * .03; g.strokeStyle = C.ink; g.stroke();
  g.fillStyle = C.paper; g.beginPath(); g.roundRect(-w * .34, -h * .82, w * .68, h * .42, w * .07); g.fill(); g.stroke();
  g.fillStyle = C.ink; for (const s of [-1, 1]) { const x = s * w * .14 + p.look[0] * w * .03, y = -h * .61, tall = 1 - p.blink * .85; g.beginPath(); if (p.state === 'happy') { g.lineCap = 'round'; g.arc(x, y + w * .02, w * .045, Math.PI, TAU); g.stroke(); } else { g.ellipse(x, y, w * .036, w * .062 * tall, 0, 0, TAU); g.fill(); } }
  g.restore();
}
/** hills, telegraph poles and rails sliding by; x is how far the train has come */
function country(g, x, sunY = .3) {
  g.fillStyle = C.paper; g.fillRect(0, 0, W, H);
  g.fillStyle = C.sun; g.beginPath(); g.arc(W * .74, H * sunY, lay(170, 150), 0, TAU); g.fill();
  [[C.sand, .12, 170, 330], [mix(C.sea, C.paper, .45), .3, 130, 200], [C.sea, .6, 90, 90]].forEach(([c, k, amp, up], i) => {
    g.fillStyle = c; g.beginPath(); g.moveTo(0, H); for (let a = 0; a <= W + 20; a += 20) g.lineTo(a, RAIL - up - Math.sin((a + x * k) / (260 + i * 90) + i * 2) * amp * .5 - Math.sin((a + x * k) / 117 + i) * amp * .16); g.lineTo(W, H); g.fill();
  });
  g.fillStyle = C.sand; g.fillRect(0, RAIL, W, H - RAIL); g.fillStyle = C.ink; g.fillRect(0, RAIL, W, 8);
  for (let a = -(x % 70); a < W; a += 70) g.fillRect(a, RAIL + 8, 34, 14);
  for (let a = -((x * 1.0) % 620); a < W + 60; a += 620) { g.fillRect(a, RAIL - POLE, 10, POLE); g.fillRect(a - 44, RAIL - POLE + 30, 98, 9); }
  g.fillStyle = mix(C.sand, C.clay, .16); for (let i = 0; i < 60; i++) g.fillRect(((hash(i, 1) * W * 1.4 - x * 1.4) % (W * 1.4) + W * 1.4) % (W * 1.4) - 60, RAIL + 60 + hash(i, 2) * (H - RAIL - 60), 26 + hash(i, 3) * 60, 5);
}
const train = (g, ctx, x, y, w, t, state) => ctx.agents.slice(0, 6).forEach((a, i) => ctx.agent(g, { x: x - i * w * 1.12, y: y - Math.abs(Math.sin(t * 7 + i)) * 5, w, color: a.color, blink: blinkAt(t, i), state, look: [.8, 0] }));

function depart(ctx) {
  const { D } = ctx, line = tr('A train left the station.', '有一趟车，开了。'), n = D.span.active_days, unit = tr(n === 1 ? 'stop' : 'stops', '站'), dur = evenBeats(3.4 + readTime(line, n, unit) + .5);
  return { id: 'depart', dur, mood: 'walk', cues: [{ at: 3, kind: 'hit' }], draw(g, t) {
    const go = E.in2(clamp(t / 3)) * 600 + Math.max(0, t - 3) * 520; country(g, go, .3);
    train(g, ctx, lerp(-160, lay(760, 1240), P(t, 0, 2.6, E.out3)), RAIL, lay(260, 230), t, t > 3 ? 'happy' : 'idle');
    if (t < 3.2) text(g, line, CX, lay(520, 330), { font: serif(lay(72, 96)), fill: C.ink, alpha: P(t, .2, .5) * (1 - P(t, 2.9, 3.2)), maxW: lay(900, 1500) });
    else { bigNumber(g, fmtInt(n), CX, lay(640, 420), lay(300, 270), t, 3.2, { c: C.clay, sc: C.ink }); text(g, unit, CX, lay(740, 505), { font: serif(64), fill: C.ink, alpha: P(t, 3.4, 3.7) }); }
  }, sfx(s, t0) { for (let k = 0; k < dur * 4 - 2; k++) s.tick(t0 + k * .25 + (k % 2) * .06, .5); s.whoosh(t0 + 2.8, .8, .6); } };
}
function steam(ctx) {
  const c = ctx.D.together.tool_calls; if (!c) return null;
  const n = fmtInt(c), unit = tr(c === 1 ? 'tool call kept it rolling' : 'tool calls kept it rolling', '次工具调用，车一直在跑'), dur = evenBeats(1 + readTime(n, unit) + 1.5);
  return { id: 'steam', dur, mood: 'groove', draw(g, t) {
    country(g, 1800 + t * 900, lerp(.3, lay(.5, .55), P(t, 0, dur)));
    const f = P(t, 0, dur) * .16 + .92; g.save(); g.translate(CX, RAIL); g.scale(f, f); g.translate(-CX, -RAIL); train(g, ctx, lay(800, 1300), RAIL, lay(380, 320), t, 'idle'); g.restore();
    bigNumber(g, n, CX, lay(620, 340), lay(330, 250), t, .3, { c: C.ink, sc: C.sun, maxW: lay(900, 1500) }); text(g, unit, CX, lay(740, 450), { font: serif(60), fill: C.ink, alpha: P(t, .8, 1.1) });
  }, sfx(s, t0) { s.whoosh(t0, 1, .5); } };
}
function award(ctx) {
  const T = ctx.D.titles[0], name = tr(T.en, T.zh), why = tr(T.why_en, T.why_zh), dur = evenBeats(1.6 + readTime(name, why) + 2.5), size = lay(130, 170);
  return { id: 'award', dur, mood: 'lift', cues: [{ at: 1, kind: 'hit' }], draw(g, t) {
    country(g, 9000 + t * 120, .42); const k = P(t, 0, 1, E.out5), [sx, sy] = shake(t, 1, 14), w = lay(900, 1300), h = lay(700, 520), y = lay(330, 130);
    g.save(); g.translate(CX + sx, lerp(-h, y, k) + sy); g.fillStyle = C.ink; g.fillRect(-w / 2 - 10, -10, w + 20, h + 20); g.fillStyle = C.paper; g.fillRect(-w / 2, 0, w, h); g.strokeStyle = C.clay; g.lineWidth = 6; g.strokeRect(-w / 2 + 24, 24, w - 48, h - 48);
    let px = size, lines; do { px -= 4; lines = wrap(g, name, serif(px), w - 130); } while (px > 60 && (lines.length * px > h - lay(300, 230) || lines.some(l => measure(g, l, serif(px)) > w - 130)));   // any title fits the board
    para(g, name, 0, (h - lay(100, 70) - lines.length * px) / 2 + px * .84, { font: serif(px), fill: C.clay, maxW: w - 130, alpha: P(t, .9, 1.1), lh: px });
    para(g, why, 0, h - lay(120, 86), { font: serif(44), fill: C.ink, maxW: w - 140, alpha: P(t, 1.5, 1.8) }); g.restore();
    train(g, ctx, lay(720, 1180) + t * 6, RAIL, lay(230, 180), t, 'happy');
  }, sfx(s, t0) { s.stamp(t0 + 1); s.sparkle(t0 + 1.4); } };
}
function onward(ctx) {
  const line = tr('Next stop: whatever you think of next.', '下一站：你接下来想做的事。'), mark = 'Vibe Coding Wrapped', dur = evenBeats(1 + readTime(line, mark) + 1);
  return { id: 'onward', dur, mood: 'end', draw(g, t) {
    const d = P(t, 0, dur, E.in2); country(g, 12000 + t * 60, .5); const z = lerp(1, .5, P(t, 0, dur, E.io3)); train(g, ctx, lerp(lay(760, 1200), W + lay(500, 700), d), RAIL, 230 * z, t, 'happy');
    para(g, line, CX, lay(500, 330), { font: serif(lay(70, 84)), fill: C.ink, maxW: lay(860, 1500), alpha: P(t, .4, .8) }); text(g, mark, CX, lay(760, 460), { font: serif(42), fill: C.clay, alpha: P(t, .9, 1.3) });
  } };
}
export default { theme: { ground: C.paper, accent: C.clay, agent: carriage }, transition: 'push', post: { bloom: 0, vig: .25, grain: .05, fiber: .06 }, score: { minor: false, key: 3, lead: 'pluck' }, scenes: [depart, steam, award, onward] };
