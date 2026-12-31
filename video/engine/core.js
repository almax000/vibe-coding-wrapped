// The shared toolbox: format, maths, colour, type. Every frame is a pure function of time, so frames can be
// drawn in any order and on several pages at once: never use Date, Math.random or state kept between frames.
const q = new URLSearchParams(location.search);
export const WIDE = q.get('aspect') === 'wide';
export const LANG = q.get('lang') === 'zh' ? 'zh' : 'en';
export const PICKED = q.get('acts')?.split(',') ?? null;     // the acts somebody has asked for by name; null: the film chooses
export const INVITE = q.get('invite') !== 'no';             // may the film end with the name of the skill that made it?
export const W = WIDE ? 1920 : 1080, H = WIDE ? 1080 : 1920, FPS = 30, CX = W / 2, CY = H / 2;
export const BPM = 120, BEAT = 60 / BPM, BAR = BEAT * 4;   // half a second, two seconds

/** pick by format: lay(portraitValue, wideValue) */
export const lay = (portrait, wide) => (WIDE ? wide : portrait);
/** pick by language */
export const tr = (en, zh) => (LANG === 'zh' ? zh : en);
/**
 * Where words must stay. Phone apps cover the top, the caption area at the bottom and, lower down, a rail of buttons
 * on the right (portrait: x > railX between railY0 and bottom). The checker enforces this.
 */
export const SAFE = WIDE
  ? { top: 70, bottom: 1000, left: 100, right: 1820, railX: 1820, railY0: 1080 }
  : { top: 220, bottom: 1500, left: 64, right: 1016, railX: 950, railY0: 860 };

// ---------- maths ----------
export const TAU = Math.PI * 2;
export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const lerp = (a, b, t) => a + (b - a) * t;
export const E = {
  lin: t => t,
  in2: t => t * t, out2: t => 1 - (1 - t) * (1 - t),
  in3: t => t * t * t, out3: t => 1 - (1 - t) ** 3,
  io3: t => (t < .5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2),
  out5: t => 1 - (1 - t) ** 5,
  io5: t => (t < .5 ? 16 * t ** 5 : 1 - (-2 * t + 2) ** 5 / 2),
  outExpo: t => (t >= 1 ? 1 : 1 - 2 ** (-10 * t)),
  inExpo: t => (t <= 0 ? 0 : 2 ** (10 * t - 10)),
  outBack: (t, s = 1.70158) => 1 + (s + 1) * (t - 1) ** 3 + s * (t - 1) ** 2,
  outBounce: t => { const n = 7.5625, d = 2.75; if (t < 1 / d) return n * t * t; if (t < 2 / d) return n * (t -= 1.5 / d) * t + .75; if (t < 2.5 / d) return n * (t -= 2.25 / d) * t + .9375; return n * (t -= 2.625 / d) * t + .984375; },
};
/** progress of t through [a, b], eased and clamped to 0..1 */
export const P = (t, a, b, e = E.lin) => e(clamp((t - a) / (b - a)));
/** 0 -> 1 -> 0: in over [a, a+i], out over [b-o, b] */
export const win = (t, a, b, i = .3, o = .3, e = E.out3) => Math.min(P(t, a, a + i, e), 1 - P(t, b - o, b, e));
/** a springy arrival: 0 before t = 0, overshoots, settles at 1 */
export const spring = (t, freq = 3.2, damp = 5.5) => (t <= 0 ? 0 : 1 - Math.exp(-damp * t) * Math.cos(TAU * freq * t * .5));
/** repeatable randomness, 0..1 from up to three integers. Use this instead of Math.random. */
export const hash = (a, b = 0, c = 0) => { let h = Math.imul((a | 0) + 0x3c6ef372 | 0, 0x9e3779b1); h = Math.imul(h ^ h >>> 15 ^ (b | 0), 0x85ebca77); h = Math.imul(h ^ h >>> 13 ^ (c | 0), 0xc2b2ae3d); h = Math.imul(h ^ h >>> 16, 0x7feb352d); h = Math.imul(h ^ h >>> 15, 0x846ca68b); return ((h ^ h >>> 16) >>> 0) / 4294967296; };
/** smooth repeatable noise, -1..1 */
export const noise = (x, seed = 0) => { const i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f); return lerp(hash(i, seed), hash(i + 1, seed), u) * 2 - 1; };
export function mulberry(seed) {
  let a = seed >>> 0;
  return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}

// ---------- colour ----------
/** Midnight TUI, the look of the stock film. A film with another look brings its own palette. */
export const PAL = {
  night: '#070a1c', ink: '#0d1230', deep: '#161d4a', dusk: '#2a3380', line: '#3d4ab0',
  paper: '#f4f6ff', fog: '#97a1d8', orange: '#ff7038', gold: '#ffd23f', mint: '#4dffc3',
  sky: '#4fb6ff', pink: '#ff5fa8', violet: '#a884ff', red: '#ff5470', lime: '#b6ff5c',
};
export function rgba(hex, a = 1) { const n = parseInt(hex.slice(1), 16); return `rgba(${n >> 16 & 255},${n >> 8 & 255},${n & 255},${a})`; }
/** blend two #rrggbb colours; returns #rrggbb, so a result can be blended again */
export function mix(h1, h2, t) {
  const a = parseInt(h1.slice(1), 16), b = parseInt(h2.slice(1), 16), c = k => Math.round(lerp(a >> k & 255, b >> k & 255, clamp(t)));
  return '#' + ((1 << 24) | (c(16) << 16) | (c(8) << 8) | c(0)).toString(16).slice(1);
}

// ---------- type ----------
/** Bundled faces. Only "pixel" has Chinese in it; the others fall back to whatever Chinese font the machine has. */
export const F = {
  pixel: px => `${px}px "Fusion Pixel"`,
  pixelMono: px => `${px}px "Fusion Pixel Mono"`,
  display: (px, w = 900, it = false) => `${it ? 'italic ' : ''}${w} ${px}px "Fraunces","Noto Serif CJK SC","Songti SC",serif`,
  sans: (px, w = 600) => `${w} ${px}px "Bricolage Grotesque","Noto Sans CJK SC","PingFang SC","Microsoft YaHei",sans-serif`,
  mono: (px, w = 500) => `${w} ${px}px "JetBrains Mono","Noto Sans CJK SC","PingFang SC","Microsoft YaHei",monospace`,
};
export const fmtInt = n => Math.round(n).toLocaleString('en-US');
/** 15366982 -> "15.4M" or "1537万": a big number people can say aloud */
export function fmtBig(n) {
  const cut = v => (v >= 100 ? v.toFixed(0) : v.toFixed(1).replace(/\.0$/, ''));
  if (LANG === 'zh') return n >= 1e8 ? cut(n / 1e8) + '亿' : n >= 1e4 ? cut(n / 1e4) + '万' : fmtInt(n);
  return n >= 1e12 ? cut(n / 1e12) + 'T' : n >= 1e9 ? cut(n / 1e9) + 'B' : n >= 1e6 ? cut(n / 1e6) + 'M' : n >= 1e4 ? cut(n / 1e3) + 'K' : fmtInt(n);
}
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** '2026-11-03' or '2026-11' -> "Nov 3" / "11月3日" */
export function fmtDate(iso, year = false) {
  const [y, m, d] = iso.split('-').map(Number);
  return LANG === 'zh' ? (year ? y + '年' : '') + m + '月' + (d ? d + '日' : '') : MON[m - 1] + (d ? ' ' + d : '') + (year ? (d ? ', ' : ' ') + y : '');
}

/** one line of text. o: font, fill, align, alpha, maxW (shrinks to fit), shadow (a colour), sx, sy, stroke, lw, track */
export function text(g, s, x, y, o = {}) {
  s = String(s); g.save();
  g.font = o.font || F.pixel(48); g.textAlign = o.align || 'center'; g.textBaseline = o.base || 'alphabetic';
  if (o.track != null) g.letterSpacing = o.track + 'px';
  g.globalAlpha *= clamp(o.alpha ?? 1);
  if (o.maxW) { const w = g.measureText(s).width; if (w > o.maxW) { const k = o.maxW / w; g.translate(x, y); g.scale(k, k); x = 0; y = 0; } }
  if (o.shadow) { g.fillStyle = o.shadow; g.fillText(s, x + (o.sx ?? 4), y + (o.sy ?? 4)); }
  if (o.stroke) { g.lineWidth = o.lw || 4; g.strokeStyle = o.stroke; g.lineJoin = 'round'; g.strokeText(s, x, y); }
  g.fillStyle = o.fill || PAL.paper; g.fillText(s, x, y); g.restore();
}
export function measure(g, s, font, track) {
  g.save(); g.font = font; if (track != null) g.letterSpacing = track + 'px';
  const w = g.measureText(s).width; g.restore(); return w;
}
/** break a sentence into lines no wider than maxW: by word, or by character for Chinese (punctuation never starts a line) */
export function wrap(g, s, font, maxW) {
  const cjk = /[\u3000-\u9fff\uff00-\uffef]/.test(s);
  const parts = !cjk ? s.split(' ') : s.match(/[A-Za-z0-9.,:%$+-]+|[^]/gu).reduce((a, p) => {
    if (a.length && /^[，。！？、；：」』）》…]/.test(p)) a[a.length - 1] += p; else a.push(p); return a;
  }, []);
  g.save(); g.font = font; const out = []; let cur = '';
  for (const p of parts) {
    const nx = cur ? cur + (cjk ? '' : ' ') + p : p;
    if (cur && g.measureText(nx).width > maxW) { out.push(cur.trim()); cur = p; } else cur = nx;
  }
  if (cur.trim()) out.push(cur.trim());
  g.restore(); return out;
}
/** a wrapped paragraph with its first baseline at y. Returns the baseline a next line would have. */
export function para(g, s, x, y, o = {}) {
  const font = o.font || F.pixel(48), lh = o.lh || parseFloat(/([\d.]+)px/.exec(font)[1]) * 1.35;
  const lines = wrap(g, s, font, o.maxW || SAFE.right - SAFE.left);
  lines.forEach((ln, i) => text(g, ln, x, y + i * lh, { ...o, font, maxW: undefined }));
  return y + lines.length * lh;
}
/** a dot in every 0 of a line in the pixel font that starts at x: in an address nobody may take it for an O */
export function dotted(g, s, x, y, px, fill) {
  const u = px / 12; g.save(); g.fillStyle = fill; [...s].forEach((c, i) => { if (c === '0') g.fillRect(Math.round(x + measure(g, s.slice(0, i), F.pixel(px)) + u * 2), Math.round(y - u * 6), Math.ceil(u), Math.ceil(u * 3)); }); g.restore();
}
/** text typed from time `at`, `cps` characters a second. Returns { x, done, end }; x is where a cursor would stand. */
export function typed(g, s, x, y, t, at, cps = 24, o = {}) {
  const ch = [...s], n = clamp(Math.floor((t - at) * cps), 0, ch.length), font = o.font || F.pixel(48), full = measure(g, s, font);
  const x0 = o.align === 'left' ? x : o.align === 'right' ? x - full : x - full / 2, cur = ch.slice(0, n).join('');
  if (n) text(g, cur, x0, y, { ...o, font, align: 'left' });
  return { x: x0 + measure(g, cur, font), done: n === ch.length, end: at + ch.length / cps };
}
/**
 * Seconds a viewer needs for these lines, one after another: half a second to find each, then three words or 4.5
 * Chinese characters a second. The checker uses the same sum. Work a scene's length out with it, so that every
 * language and every number gets the time it needs: dur = lastLineAppearsAt + readTime(...lines) + .5
 */
export const readTime = (...lines) => lines.filter(s => s != null && s !== '').reduce((a, s) => {
  s = String(s); const cjk = (s.match(/[\u3400-\u9fff]/g) || []).length, words = s.replace(/[\u3000-\u9fff\uff00-\uffef]/g, ' ').split(/\s+/).filter(w => /[\p{L}\p{N}]/u.test(w)).length;
  return a + .5 + (cjk / 1.5 + words) / 3;
}, 0);
/** a moment inside a scene, moved to the next beat */
export const beats = s => Math.ceil(s / BEAT - 1e-6) * BEAT;
/** the same moment moved on to the next first beat of a bar of the film. s counts from the start of a scene that starts at t0 (ctx.t0) */
export const toBar = (s, t0 = 0) => Math.ceil((t0 + s) / BAR - 1e-6) * BAR - t0;
/** seconds between n things that come one after another, so that they fall on the music and all fit in `room` seconds */
export const pace = (n, room = 4) => [1, 2, 4].map(k => BEAT / k).find(s => n * s <= room + 1e-6) ?? BEAT / 4;
/** the length of a scene: an even number of beats, so that every cut falls on the first or third beat of a bar */
export const evenBeats = s => Math.ceil(s / (BEAT * 2) - 1e-6) * BEAT * 2;
/**
 * Tell the checker about words or numbers that are drawn as shapes rather than with fillText, so they are checked for
 * reading time, position and truth like any other text. x, y is the bottom left corner, in the current coordinates.
 */
export function note(g, s, x, y, w, h) { window.__vcwNote?.(g, String(s), x, y, w, h); }

// ---------- drawing ----------
export function rr(g, x, y, w, h, r) { g.beginPath(); g.roundRect(x, y, w, h, r); }
export function glow(g, x, y, r, color, a = 1) {
  if (r <= 0 || a <= 0) return;
  const gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, rgba(color, a)); gr.addColorStop(1, rgba(color, 0));
  g.save(); g.globalCompositeOperation = 'lighter'; g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2); g.restore();
}
/** darken a soft-edged patch centred on (x, y), so that words and numbers on top of it can be read */
export function dim(g, x, y, w, h, a = .7, color = PAL.night) {
  if (a <= 0) return;
  const gr = g.createRadialGradient(0, 0, 0, 0, 0, 1); gr.addColorStop(0, rgba(color, a)); gr.addColorStop(.55, rgba(color, a * .92)); gr.addColorStop(1, rgba(color, 0));
  g.save(); g.translate(x, y); g.scale(w / 2, h / 2); g.fillStyle = gr; g.fillRect(-1, -1, 2, 2); g.restore();
}
/** fill the frame with a vertical gradient */
export function sky(g, top, bottom) { const gr = g.createLinearGradient(0, 0, 0, H); gr.addColorStop(0, top); gr.addColorStop(1, bottom); g.fillStyle = gr; g.fillRect(0, 0, W, H); }
/** square twinkling stars. dx scrolls them, near ones faster. */
export function stars(g, t, o = {}) {
  const { seed = 7, n = 140, alpha = 1, y0 = 0, y1 = H, color = PAL.paper, dx = 0 } = o;
  g.save(); g.fillStyle = color; const a0 = g.globalAlpha;
  for (let i = 0; i < n; i++) {
    const s = 2 + Math.floor(hash(i, seed, 3) * 3) * 2, x = ((hash(i, seed, 1) * W + dx * s / 4) % W + W) % W;
    g.globalAlpha = a0 * alpha * (.25 + .75 * hash(i, seed, 5)) * (.55 + .45 * Math.sin(t * (1 + hash(i, seed, 4) * 3) + i));
    g.fillRect(Math.round(x), Math.round(lerp(y0, y1, hash(i, seed, 2))), s, s);
  }
  g.restore();
}
/** look at world point (cx, cy) with this zoom; fn draws in world coordinates. The cheapest way to make a scene move. */
export function camera(g, cx, cy, zoom, rot, fn) { g.save(); g.translate(CX, CY); g.rotate(rot || 0); g.scale(zoom, zoom); g.translate(-cx, -cy); fn(); g.restore(); }
/** a shake that dies out after a hit at time `at`: add it to the camera position */
export const shake = (t, at, amp = 18) => { const d = t - at; return d < 0 || d > .6 ? [0, 0] : [Math.sin(d * 71) * amp * Math.exp(-d * 8), Math.cos(d * 83) * amp * Math.exp(-d * 8)]; };
