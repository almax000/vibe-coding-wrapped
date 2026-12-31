// One body in the scenes of the stock film. tests/test_bodies.mjs puts the name of the body and the list of scenes in the facts.
import { stockFilm } from '/stock/index.js';
import { bodies } from '/engine/index.js';

/** Does the body keep what it promises? As high and as wide as it says, its feet on the line, its eyes where it says, a face for every state, and the canvas left as it was. */
function measure(name) {
  const body = bodies[name], S = 300, X = 300, Y = 480, N = 600, wrong = [];
  const shot = pose => {
    const c = new OffscreenCanvas(N, N), g = c.getContext('2d', { willReadFrequently: true }); g.globalAlpha = .9;
    body(g, { x: X, y: Y, w: S, color: '#ff7038', glow: 0, ...pose }); const m = g.getTransform();
    if (g.globalAlpha !== .9 || m.e || m.f || m.a !== 1) wrong.push('it leaves the canvas changed: save() and restore() do not match');
    return g.getImageData(0, 0, N, N).data;
  };
  const box = (d, hit) => { let x0 = N, x1 = -1, y0 = N, y1 = -1, n = 0; for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (hit(d, (y * N + x) * 4)) { n++; x0 = Math.min(x0, x); x1 = Math.max(x1, x + 1); y0 = Math.min(y0, y); y1 = Math.max(y1, y + 1); } return { x0, x1, y0, y1, n }; };
  const idle = shot({}), b = box(idle, (d, i) => d[i + 3] > 60), near = (what, is, says, by) => { if (!(Math.abs(is - says) <= by)) wrong.push(`${what} is ${is.toFixed(3)} of w, it says ${says}`); };
  near('its height', (Y - b.y0) / S, body.tall, .025); near('its width', (b.x1 - b.x0) / S, body.wide, .05); near('its feet', (Y - b.y1) / S, 0, .02); near('its middle', ((b.x0 + b.x1) / 2 - X) / S, 0, .02);
  const change = pose => { const d = shot(pose); return box(d, (e, i) => Math.abs(e[i] - idle[i]) + Math.abs(e[i + 1] - idle[i + 1]) + Math.abs(e[i + 2] - idle[i + 2]) + Math.abs(e[i + 3] - idle[i + 3]) > 90); };
  for (const [what, pose] of Object.entries({ happy: { state: 'happy' }, wow: { state: 'wow' }, sleep: { state: 'sleep' }, 'a blink': { blink: 1 }, 'half a blink': { blink: .5 }, 'a look to the side': { look: [1, 0] }, 'a look up': { look: [0, -1] }, 'another colour': { color: '#4d7dff' } })) if (change(pose).n < 60) wrong.push(`${what} looks the same as standing there`);
  near('the lower edge of its eyes', (Y - change({ blink: 1 }).y1) / S, body.eyes, .08);
  if (box(shot({ alpha: 0 }), (d, i) => d[i + 3] > 0).n) wrong.push('it is drawn at alpha 0');
  shot({ w: 18 }); shot({ w: 60, state: 'sleep', dim: .5, rot: 1, sx: .5, sy: 1.4 });
  if (wrong.length) throw new Error(`the body "${name}": ${[...new Set(wrong)].join('; ')}`);
}

export default ctx => { const { body, scenes } = ctx.D.test; measure(body); return stockFilm(ctx, { theme: { agent: body }, order: scenes }); };
