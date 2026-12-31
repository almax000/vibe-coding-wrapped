// The agents: small lit terminal windows with a face. Every agent in a film has the same body and only colour tells
// them apart. A film with another look brings its own body (theme.agent) and keeps that rule.
import { PAL, TAU, BEAT, glow, mix, rgba, clamp, lerp, hash } from './core.js';

const WHITE = '#ffffff';

/**
 * pose: x,y (base centre), w, h (default w * .74), color, state ('idle' | 'happy' | 'wow' | 'sleep'),
 * look [-1..1, -1..1], blink 0 (open) .. 1 (shut), mouth 0/1 (the cursor cell, on or off), sx, sy, rot, alpha, glow, dot (title-bar light 0..1)
 */
export function pane(g, p0) {
  const p = { w: 170, color: PAL.orange, state: 'idle', look: [0, 0], blink: 0, mouth: 1, sx: 1, sy: 1, rot: 0, alpha: 1, glow: .3, dot: 1, dim: 0, ...p0 };
  if (p.alpha <= 0) return;
  const w = p.w, h = p.h ?? w * .74, m = Math.min(w, h / .74), small = m < 64;
  const sleep = p.state === 'sleep';
  const fb = clamp((sleep ? .42 : 0) + p.dim), shadeOf = k => mix(p.color, PAL.night, 1 - (1 - fb) * (1 - k)), body = shadeOf(0);   // mix() takes hex only: every shade is mixed from the hex colour
  const tb = Math.max(4, m * .13), r = Math.max(2, m * .05);
  g.save(); g.translate(p.x, p.y); g.rotate(p.rot); g.scale(p.sx, p.sy); g.globalAlpha *= p.alpha;
  if (p.glow > 0) glow(g, 0, -h * .5, Math.max(w, h) * .95, p.color, p.glow * (sleep ? .35 : 1) * .55 * (1 - p.dim));
  g.beginPath(); g.roundRect(-w / 2, -h, w, h, r); g.fillStyle = body; g.fill();
  g.save(); g.clip();
  if (!small) { const lit = g.createLinearGradient(0, -h, 0, 0); lit.addColorStop(0, rgba(WHITE, .16 * (1 - fb))); lit.addColorStop(.5, rgba(WHITE, 0)); lit.addColorStop(1, rgba(PAL.night, .16)); g.fillStyle = lit; g.fillRect(-w / 2, -h, w, h); }   // it stands under a light
  // title bar with its three window dots
  g.fillStyle = shadeOf(.52); g.fillRect(-w / 2, -h, w, tb);
  if (!small) { g.fillStyle = shadeOf(.82); for (let k = 0; k < 3; k++) { g.beginPath(); g.arc(-w / 2 + tb * (.6 + k * .62), -h + tb / 2, tb * .17, 0, TAU); g.fill(); } }
  // the faint character-cell grid of a terminal
  if (!small) {
    g.strokeStyle = rgba(PAL.night, .1); g.lineWidth = Math.max(1, m * .006); const cw = m / 15, ch = cw * 2;
    g.beginPath(); for (let x = -w / 2 + cw; x < w / 2; x += cw) { g.moveTo(x, -h + tb); g.lineTo(x, 0); } for (let y = -h + tb + ch; y < 0; y += ch) { g.moveTo(-w / 2, y); g.lineTo(w / 2, y); } g.stroke();
  }
  g.restore();
  // the light in the title bar: on while it is awake
  const dx = w / 2 - tb * .62, dy = -h + tb / 2, dr = Math.max(1.5, tb * .2);
  if (!small || p.dot > 1) { g.beginPath(); g.arc(dx, dy, dr, 0, TAU); g.fillStyle = p.dot > 0 && !sleep ? mix(shadeOf(.75), mix(p.color, WHITE, .75), clamp(p.dot) * (1 - fb)) : shadeOf(.75); g.fill(); }
  // face
  const e = m * .1, fy = -h + tb + (h - tb) * .44, ex = m * .17, ew = e, eh = e * 1.7, lx = p.look[0] * e * .7, ly = p.look[1] * e * .5;
  g.fillStyle = PAL.night; g.strokeStyle = PAL.night;
  const sq = (cx, cy, ww, hh) => g.fillRect(cx - ww / 2, cy - hh / 2, ww, hh);
  const happy = p.state === 'happy';
  for (const s of [-1, 1]) {
    const cx = s * ex + lx, cy = fy + ly;
    if (happy) { g.lineWidth = ew * .42; g.lineCap = 'square'; g.lineJoin = 'miter'; g.beginPath(); g.moveTo(cx - ew * .65, cy + ew * .3); g.lineTo(cx, cy - ew * .38); g.lineTo(cx + ew * .65, cy + ew * .3); g.stroke(); }
    else if (sleep || p.blink > .75) sq(cx, cy + eh * .42, ew * 1.15, Math.max(1.5, eh * .17));          // shut: an underline cell
    else if (p.blink > .25) sq(cx, cy + eh * .25, ew, eh * .5);                                       // half shut: the lower half block
    else if (p.state === 'wow') sq(cx, cy - eh * .08, ew * 1.25, eh * 1.2);
    else sq(cx, cy, ew, eh);
  }
  // mouth: one cursor cell, blinking like a real cursor
  if (!small && p.mouth && !sleep) {
    const my = fy + e * 1.55 + ly * .6;
    if (happy) { g.fillRect(lx - e, my, e * 2, e * .36); g.fillRect(lx - e, my - e * .36, e * .36, e * .36); g.fillRect(lx + e * .64, my - e * .36, e * .36, e * .36); }
    else if (p.state === 'wow') g.fillRect(lx - e * .4, my - e * .2, e * .8, e * .8);
    else g.fillRect(lx - e * .55, my, e * 1.1, e * .36);
  }
  g.restore();
}

pane.tall = .74; pane.wide = 1; pane.eyes = .26;

/** For scenes where bodies stand on each other or in lanes: the same body, drawn smaller if it is higher than the stock one */
export const snug = body => {
  const tall = body.tall ?? pane.tall, k = Math.min(1, pane.tall / tall); if (k === 1) return body;
  return Object.assign((g, p) => body(g, { ...p, w: p.w * k }), { tall: tall * k, wide: (body.wide ?? 1) * k, eyes: (body.eyes ?? pane.eyes) * k });
};

/** Where a point of a body is on the canvas: u to the side and v up from its feet, both as a share of w. For things it stands under, holds or wears. */
export const spotOn = (p, u, v) => { const x = u * p.w * (p.sx ?? 1), y = -v * p.w * (p.sy ?? 1), c = Math.cos(p.rot || 0), s = Math.sin(p.rot || 0); return [p.x + x * c - y * s, p.y + x * s + y * c]; };
/**
 * An arm with one bend and a square hand, from the side of a body (-1 left, 1 right) to a point on the canvas. Bodies have no arms until they hold
 * something: draw the body, then the arm with the same pose. o: bend (how far the elbow is out, a share of w), up (how high the shoulder is, a share of its height)
 */
export function arm(g, body, p, side, [x, y], o = {}) {
  const wide = body.wide ?? 1, tall = body.tall ?? pane.tall, s = p.w * Math.sqrt(Math.min(1, wide / .8)), [x0, y0] = spotOn(p, side * wide * .46, tall * (o.up ?? .5)), [xo, yo] = spotOn(p, side * wide * .46 + side, tall * (o.up ?? .5));
  const nx = -(y - y0), ny = x - x0, d = Math.hypot(nx, ny) || 1, out = Math.sign(nx * (xo - x0) + ny * (yo - y0)) || 1, b = (o.bend ?? .1) * s * out / d, bx = lerp(x0, x, .5) + nx * b, by = lerp(y0, y, .5) + ny * b, f = p.dim || 0;
  g.save(); g.globalAlpha *= p.alpha ?? 1; g.strokeStyle = mix(p.color, PAL.night, .38 + f * .6); g.lineWidth = s * .085; g.lineJoin = 'miter'; g.lineCap = 'butt'; g.beginPath(); g.moveTo(x0, y0); g.lineTo(bx, by); g.lineTo(x, y); g.stroke();
  const h = s * .15; g.translate(x, y); g.rotate(p.rot || 0); g.fillStyle = mix(mix(p.color, '#ffffff', .12), PAL.night, f); g.fillRect(-h / 2, -h / 2, h, h); g.restore();
}

/** a natural blink: 0 open .. 1 shut, every 2.6-4.2 s per seed, lasting about .14 s */
export function blinkAt(t, seed = 0) {
  const per = 2.6 + hash(seed, 77) * 1.6, ph = ((t + hash(seed, 78) * per) % per) / .14;
  return ph >= 1 ? 0 : Math.sin(ph * Math.PI);
}
/** the cursor-mouth blink: on for the first half of every two beats, offset per agent by a sixteenth */
export const cursorOn = (t, k = 0) => ((t / (BEAT * 2) + k * .125) % 1) < .5 ? 1 : 0;
