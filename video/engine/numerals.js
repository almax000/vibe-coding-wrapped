// Big flat numerals built from solid square cells: they read as a shape, stay sharp at any size and can be animated
// character by character. numDraw reports what it wrote to the checker, which otherwise only sees fillText.
import { PAL, mix, note } from './core.js';

const gridCache = new Map();
/** mask[j][i] for str at `rows` cells of cap height, plus the column where each character starts */
export function numGrid(str, rows) {
  const key = str + '|' + rows; if (gridCache.has(key)) return gridCache.get(key);
  const c = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(8, 8) : document.createElement('canvas');
  let x = c.getContext('2d'); const fs = Math.round(rows / .74), font = `800 ${fs}px "JetBrains Mono"`;
  x.font = font; const wd = Math.ceil(x.measureText(str).width) + 2, hh = rows + Math.ceil(rows * .3);
  c.width = wd; c.height = hh; x = c.getContext('2d', { willReadFrequently: true });
  x.font = font; x.textBaseline = 'alphabetic'; x.fillStyle = '#fff'; x.fillText(str, 1, rows);
  const d = x.getImageData(0, 0, wd, hh).data, m = [];
  for (let j = 0; j < hh; j++) { const r = []; for (let i = 0; i < wd; i++) r.push(d[(j * wd + i) * 4 + 3] > 110 ? 1 : 0); m.push(r); }
  const starts = [...str].map((_, i) => Math.floor(x.measureText(str.slice(0, i)).width) + 1); starts.push(wd);
  const out = { str, m, cols: wd, rows, starts }; gridCache.set(key, out); return out;
}
/**
 * Draw numerals cell by cell at (x, y) = top-left, cell size u (whole pixels).
 * st: { c face colour, sh: undefined | 'solid' | 'check' | 'dot' | 'trail', sc shadow colour, depth cells, show(k) -> {on, dy} per character }
 * The shadow is the same number once more, moved down and right: filled plain, as a checkerboard or as dots, or a long trail that thins out
 * in three steps. Numbers stay flat: no raised side, shine, gradient or outline.
 */
export function numDraw(g, G, x, y, u, st) {
  const { m, starts } = G, d = st.depth ?? Math.max(1, Math.round(G.rows / 12));
  const charOf = i => { let k = 0; while (k < starts.length - 2 && i >= starts[k + 1]) k++; return k; };
  const vis = []; for (let k = 0; k < starts.length - 1; k++) vis.push(st.show ? st.show(k) : { on: true, dy: 0 });
  const pass = (ox, oy, fill, kind) => {
    g.fillStyle = fill;
    for (let j = 0; j < m.length; j++) for (let i = 0; i < m[j].length; i++) {
      if (!m[j][i]) continue; const v = vis[charOf(i)]; if (!v.on) continue;
      const X = Math.round(x + (i + ox) * u), Y = Math.round(y + (j + oy + (v.dy || 0)) * u);
      if (!kind) g.fillRect(X, Y, u, u);
      else { const h = Math.max(1, Math.floor(u / 2)); g.fillRect(X, Y, h, h); if (kind !== 'dot') g.fillRect(X + h, Y + h, u - h, u - h); if (kind === 'most') g.fillRect(X + h, Y, u - h, h); }
    }
  };
  g.save(); g.globalAlpha *= st.alpha ?? 1;
  if (st.sh === 'solid') pass(d, d, st.sc || mix(st.c, PAL.night, .68));
  if (st.sh === 'check') pass(d, d, st.sc || st.c, 'check');
  if (st.sh === 'dot') pass(d, d, st.sc || st.c, 'dot');
  if (st.sh === 'trail') { const n = st.depth ?? Math.max(1, Math.round(G.rows / 16)); for (let k = n * 3; k; k--) pass(k, k, st.sc || mix(st.c, PAL.night, .5), k > n * 2 ? 'dot' : k > n ? 'check' : 'most'); }
  pass(0, 0, st.c);
  if (vis.every(o => o.on)) note(g, G.str, x, y + G.rows * u, G.cols * u, G.rows * u);
  g.restore();
  return G.cols * u;
}

/**
 * The easy way: numerals `h` pixels tall, centred on x (or align 'left' / 'right'), standing on baseline y.
 * They land one after another from time `at`. Shrinks to fit maxW. Returns { x0, x1, end }.
 */
export function bigNumber(g, str, x, y, h, t, at = 0, o = {}) {
  const rows = o.rows || 18, G = numGrid(String(str), rows);
  let u = Math.max(1, Math.round(h / rows)); if (o.maxW) u = Math.max(1, Math.min(u, Math.floor(o.maxW / G.cols)));
  const w = G.cols * u, x0 = Math.round(o.align === 'left' ? x : o.align === 'right' ? x - w : x - w / 2), step = o.step ?? .07;
  numDraw(g, G, x0, Math.round(y - rows * u), u, { c: PAL.paper, sh: 'solid', ...o, show: k => { const d = t - at - k * step; return { on: d >= 0, dy: d < .16 ? -Math.round((1 - d / .16) * 4) : 0 }; } });
  return { x0, x1: x0 + w, end: at + G.str.length * step + .16 };
}
