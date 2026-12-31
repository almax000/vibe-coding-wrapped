// Puts scenes on a timeline, draws the transitions between them, and hands each finished frame to the post pass.
import { W, H, FPS, BEAT, TAU, WIDE, LANG, INVITE, PICKED, SAFE, PAL, E, P, clamp, evenBeats, lerp, hash, lay, tr } from './core.js';
import { Post } from './post.js';
import { bodyOf } from './bodies.js';
import { buildScore } from './score.js';

// ---------- transitions: (g, A, B, u, { color, seed }) ----------
// A and B are pictures of the outgoing and incoming scene, u runs 0 -> 1 with the cut at .5. A film can pass its own.
export const TRANSITIONS = {
  cut: (g, A, B, u) => g.drawImage(u < .5 ? A : B, 0, 0),
  /** the camera is thrown to the next scene */
  push: (g, A, B, u, { seed }) => {
    const k = E.io5(u), d = Math.floor(seed) % 4, dx = [1, 0, -1, 0][d], dy = [0, 1, 0, -1][d];
    g.drawImage(A, -dx * W * k, -dy * H * k); g.drawImage(B, dx * W * (1 - k), dy * H * (1 - k));
  },
  /** square cells switch over, sweeping across like a terminal repaint */
  cells: (g, A, B, u, { color, seed }) => {
    g.drawImage(A, 0, 0); const s = 60, right = Math.floor(seed) % 2;
    for (let y = 0; y < H; y += s) for (let x = 0; x < W; x += s) {
      const at = (right ? x : W - x) / W * .62 + hash(x, y, Math.floor(seed)) * .3, k = (u - at) / .08;
      if (k <= 0) continue;
      if (k < 1) { g.fillStyle = color; g.fillRect(x, y, s, s); } else g.drawImage(B, x, y, s, s, x, y, s, s);
    }
  },
  /** a solid bar in the lead's colour wipes the frame */
  bar: (g, A, B, u, { color }) => {
    const a = E.io3(clamp(u * 1.6)) * W, b = E.io3(clamp(u * 1.6 - .6)) * W;
    g.drawImage(A, 0, 0); if (b > 0) g.drawImage(B, 0, 0, b, H, 0, 0, b, H); g.fillStyle = color; g.fillRect(b, 0, a - b, H);
  },
  /** dive through the middle of one scene into the next */
  zoom: (g, A, B, u) => {
    const z = u < .5 ? 1 + E.in3(u * 2) * 5 : .84 + .16 * E.out3(u * 2 - 1), r = z < 1 ? 1 : 0;
    g.save(); g.translate(W / 2, H / 2); g.scale(z, z);
    // while the next scene is still smaller than the frame, its own mirror image goes on around it, so no border shows
    for (let i = -r; i <= r; i++) for (let j = -r; j <= r; j++) { g.save(); g.translate(i * W, j * H); g.scale(i ? -1 : 1, j ? -1 : 1); g.drawImage(u < .5 ? A : B, -W / 2, -H / 2); g.restore(); }
    g.restore();
  },
  /** the frame shuts like a screen being switched off, and opens on the next scene */
  shutter: (g, A, B, u) => {
    const k = u < .5 ? 1 - E.in3(u * 2) : E.out3(u * 2 - 1), h = Math.max(4, H * k);
    g.fillStyle = '#000'; g.fillRect(0, 0, W, H); g.drawImage(u < .5 ? A : B, 0, (H - h) / 2, W, h);
  },
};
const TDUR = .44;

const layer = () => { const c = document.createElement('canvas'); c.width = W; c.height = H; return c; };

/** The tools that can be told apart by how long they were there: { list, order, star, lead }. list: the eight that stayed longest, in the order in which they came;
 *  order: their places in it, whoever stayed longest first; of two that stayed equally long, the one that was used on more days; star: the first of these;
 *  lead: the place of the one that did most of the work and leads the film. It is always among the eight, and often it is not the star */
export const company = D => {
  const longer = (a, b) => b.stayed - a.stayed || (b.days || 0) - (a.days || 0) || (b.hours || 0) - (a.hours || 0), all = (D.tools || []).filter(q => q.first && q.last && q.stayed > 0);
  const most = all.find(q => q.id === D.agents?.[0]?.id), best = all.slice().sort(longer).slice(0, 8); if (most && !best.includes(most)) best[best.length - 1] = most;
  const list = all.filter(q => best.includes(q)), order = best.map(q => list.indexOf(q)); return { list, order, star: order[0], lead: most ? list.indexOf(most) : order[0] };
};

/** What every scene function receives. D is facts.json. */
export function makeContext(D, theme = {}) {
  const agents = D.agents || [], lead = agents[0] || { id: 'agent', name: 'Agent', color: PAL.orange, hours: null, lead: true };
  return { D, agents, lead, t0: 0, W, H, WIDE, LANG, SAFE, FPS, BEAT, TAU, lay, tr, theme, invite: INVITE, acts: PICKED, have: k => ['ok', 'partial'].includes(D.have?.[k]?.state), agent: bodyOf(theme.agent) };
}

export class Stage {
  constructor(spec, D, out) {
    this.spec = spec; this.out = out; out.width = W; out.height = H; this.out.style.aspectRatio = W + '/' + H;
    this.base = layer(); this.g = this.base.getContext('2d'); this.A = layer(); this.B = layer();
    const ctx = makeContext(D, spec.theme), empty = []; this.scenes = []; let t = 0;
    (spec.scenes || []).forEach((def, i) => {
      ctx.t0 = t;                                                                                  // where this scene starts: what must land on a bar can be worked out with toBar()
      let s; try { s = typeof def === 'function' ? def(ctx) : def; } catch (e) { throw new Error(`scene ${i + 1} (${def?.name || 'unnamed'}) threw while being built: ${e.stack || e}`); }
      if (!s) return void empty.push(def.name);                                                    // the scene has nothing to say for this person
      if (typeof s.draw !== 'function' || !(s.dur > 0)) throw new Error(`scene ${i + 1} (${s.id || def?.name}) must return { id, dur, draw }`);
      const dur = evenBeats(s.dur);   // the bars of the music run through the whole film, and cuts land on their first or third beat
      this.scenes.push({ ...s, id: s.id || def.name || 'scene' + (i + 1), dur, t0: t, t1: t + dur }); t += dur;
    });
    if (!this.scenes.length) throw new Error('the film has no scenes: every scene returned null');
    const only = new URLSearchParams(location.search).get('only');
    if (only) { const keep = this.scenes.filter(s => only.split(',').includes(s.id)); if (!keep.length) throw new Error(only.split(',').some(n => empty.includes(n)) ? `--only ${only}: this scene returned null for these facts, so it is left out of the film. That is fine if it has nothing to say for this person` : `--only ${only}: no such scene. Scenes: ${this.scenes.map(s => s.id).join(', ')}`); let u = 0; for (const s of keep) { s.t0 = u; s.t1 = u += s.dur; } this.scenes = keep; t = u; }
    this.duration = t; this.color = spec.theme?.accent || ctx.lead.color;
    this.post = spec.post === false ? null : new Post(out); if (!this.post) this.flat = out.getContext('2d');
    this.D = D;
  }
  drawScene(canvas, s, t) {
    const g = canvas.getContext('2d'); g.reset(); g.fillStyle = this.spec.theme?.ground || PAL.night; g.fillRect(0, 0, W, H); g.save();
    const lt = clamp(t - s.t0, 0, s.dur - 1e-4); const fx = s.draw(g, lt, s.dur) || {}; g.restore(); return fx;
  }
  draw(i) {
    const t = Math.min(i / FPS, this.duration - 1e-4), S = this.scenes, k = Math.max(0, S.findIndex(s => t >= s.t0 && t < s.t1)), s = S[k];
    let fx, from = null, to = null;
    if (k > 0 && t < s.t0 + TDUR / 2) { from = S[k - 1]; to = s; } else if (k < S.length - 1 && t >= s.t1 - TDUR / 2) { from = s; to = S[k + 1]; }
    const how = to && (to.enter ?? this.spec.transition ?? 'cut'), fn = typeof how === 'function' ? how : TRANSITIONS[how];
    if (to && !fn) throw new Error(`unknown transition "${how}". Use one of: ${Object.keys(TRANSITIONS).join(', ')}, or a function (g, A, B, u, info)`);
    if (to && how !== 'cut') {
      const u = (t - (to.t0 - TDUR / 2)) / TDUR, fa = this.drawScene(this.A, from, t), fb = this.drawScene(this.B, to, t);
      this.g.reset(); fn(this.g, this.A, this.B, clamp(u), { color: this.color, seed: S.indexOf(to), from: from.id, to: to.id }); fx = u < .5 ? fa : fb;
    } else fx = this.drawScene(this.base, s, t);
    if (this.post) this.post.render(this.base, i, { ...this.spec.post, ...fx }); else this.flat.drawImage(this.base, 0, 0);
  }
  /** what the renderer and the checker use; the same shape a hand-written index.html must offer */
  api() {
    const st = this;
    return {
      canvas: st.out, sections: st.scenes.map(s => ({ id: s.id, t0: s.t0, t1: s.t1 })),
      claims: [...(st.spec.claims || []), ...st.scenes.flatMap(s => s.claims || [])],
      draw: i => st.draw(i), frame: (i, mime) => { st.draw(i); return st.out.toDataURL(mime || 'image/jpeg', .95); },
      renderAudio: () => (st.spec.audio ? st.spec.audio({ duration: st.duration, scenes: st.scenes }) : buildScore(st.D, st.duration, st.scenes, st.spec.score).then(x => x.render())),
      info: { fps: FPS, duration: st.duration, width: W, height: H, poster: st.spec.poster ?? null, missing: st.spec.missing || [], spare: st.spec.spare || [], told: st.spec.told || [], unfit: st.spec.unfit || null },   // poster: the second that makes the cover. missing: the parts these facts have nothing for. unfit: why it should not be told with them at all
    };
  }
}
export { P, lerp };
