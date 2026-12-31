// Runs inside the page before any film code. It watches every canvas, not just the engine's, so a film cannot
// avoid the checks by drawing in its own way: all text drawn with fillText or strokeText is seen here.
export function probe() {
  let log = null;
  const alphaOf = s => { const m = typeof s === 'string' && /rgba\(.*,\s*([\d.]+)\)/.exec(s); return m ? +m[1] : 1; };
  const add = (g, s, x0, y0, x1, y1, px, base, ink, edge = '') => {
    const m = g.getTransform(), pt = (x, y) => [m.a * x + m.c * y + m.e, m.b * x + m.d * y + m.f], c = [pt(x0, y0), pt(x1, y0), pt(x0, y1), pt(x1, y1)], xs = c.map(p => p[0]), ys = c.map(p => p[1]);
    log.push({ s: s.trim(), edge, a: g.globalAlpha * ink, px: px * Math.hypot(m.c, m.d), x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys), b: pt(x0, base)[1], cw: g.canvas.width, ch: g.canvas.height });
  };
  for (const C of [window.CanvasRenderingContext2D, window.OffscreenCanvasRenderingContext2D].filter(Boolean)) for (const fn of ['fillText', 'strokeText']) {
    const orig = C.prototype[fn];
    C.prototype[fn] = function (s, x, y, ...r) {
      if (log && String(s).trim()) { const t = String(s), m = this.measureText(t); add(this, t, x - m.actualBoundingBoxLeft, y - m.actualBoundingBoxAscent, x + m.actualBoundingBoxRight, y + m.actualBoundingBoxDescent, parseFloat((/([\d.]+)px/.exec(this.font) || [0, 0])[1]), y, alphaOf(fn === 'fillText' ? this.fillStyle : this.strokeStyle),
        fn === 'strokeText' ? 'an outline' : typeof this.fillStyle !== 'string' ? 'a gradient' : ''); }
      return orig.call(this, s, x, y, ...r);
    };
  }
  window.__vcwNote = (g, s, x, y, w, h) => { if (log) add(g, s, x, y - h, x + w, y, h / .72, y, 1); };
  for (const k of ['RTCPeerConnection', 'webkitRTCPeerConnection', 'WebTransport', 'EventSource']) try { delete window[k]; window[k] = undefined; } catch { /* already gone */ }

  const small = document.createElement('canvas'), sg = small.getContext('2d', { willReadFrequently: true }), half = document.createElement('canvas'), hg = half.getContext('2d'); let prev = null;
  const shot = async i => { const f = window.film; if (f.draw && f.canvas) { f.draw(i); return f.canvas; } const im = new Image(); im.src = await f.frame(i, 'image/jpeg'); await im.decode(); return im; };
  /** draw frame i; return its text, how much the picture varies, and how much changed since the last call */
  window.__vcwLook = async (i, W, H) => {
    log = []; let src; try { src = await shot(i); } finally { var raw = log; log = null; }
    const w = 36, h = Math.round(w * H / W); half.width = w * 5; half.height = h * 5; hg.imageSmoothingQuality = 'high'; hg.drawImage(src, 0, 0, w * 5, h * 5);   // shrink on the graphics side first: reading back a full frame is slow
    small.width = w; small.height = h; sg.imageSmoothingQuality = 'high'; sg.drawImage(half, 0, 0, w, h);
    const d = sg.getImageData(0, 0, w, h).data, l = new Float32Array(w * h); let lo = 255, hi = 0, moved = 0;
    for (let k = 0; k < l.length; k++) { l[k] = d[k * 4] * .3 + d[k * 4 + 1] * .59 + d[k * 4 + 2] * .11; lo = Math.min(lo, l[k]); hi = Math.max(hi, l[k]); if (prev && prev.length === l.length && Math.abs(prev[k] - l[k]) > 2.5) moved++; }
    prev = l;
    // letters drawn one by one on a line are put back together
    const onFrame = raw.filter(o => o.cw === W && o.ch === H && o.x1 > 0 && o.x0 < W && o.y1 > 0 && o.y0 < H), off = [...new Set(raw.filter(o => o.cw !== W || o.ch !== H).map(o => o.s))];
    const words = onFrame.filter(o => [...o.s].length > 1), ones = onFrame.filter(o => [...o.s].length === 1).sort((a, b) => a.x0 - b.x0), lines = [];
    for (const o of ones) {
      const n = lines.find(n => Math.abs(n.b - o.b) < 4 && Math.abs(n.px - o.px) < 3 && o.x0 - n.x1 < o.px * .75 && o.x0 >= n.lx - 1);
      if (n && o.x0 - n.lx < 6 && o.s === n.last) { n.a = Math.max(n.a, o.a); n.edge ||= o.edge; continue; }   // the letter's own shadow
      if (n) { n.s += (o.x0 - n.x1 > o.px * .28 ? ' ' : '') + o.s; n.x1 = Math.max(n.x1, o.x1); n.y0 = Math.min(n.y0, o.y0); n.y1 = Math.max(n.y1, o.y1); n.a = Math.min(n.a, o.a); n.edge ||= o.edge; n.lx = o.x0; n.last = o.s; } else lines.push({ ...o, lx: o.x0, last: o.s });
    }
    const all = []; for (const o of [...words, ...lines]) { const same = all.find(q => q.s === o.s && Math.abs(q.x0 - o.x0) < 24 && Math.abs(q.y0 - o.y0) < 24); if (same) { const n = same.n + 1, edge = same.edge || o.edge || (n > 4 ? 'a raised side' : ''); if (o.a >= same.a) Object.assign(same, o); Object.assign(same, { n, edge }); } else all.push({ ...o, n: 1 }); }
    return { text: all.map(o => [o.s, +o.a.toFixed(2), Math.round(o.px), Math.round(o.x0), Math.round(o.y0), Math.round(o.x1), Math.round(o.y1), o.edge]), off, range: hi - lo, moved, sum: Array.from(l, v => Math.round(v)) };
  };
  /** contrast actually visible inside each box of frame i, as a WCAG ratio between its dark and light pixels */
  window.__vcwContrast = async (i, boxes) => {
    const src = await shot(i), lin = v => ((v /= 255) <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4);
    return boxes.map(([x0, y0, x1, y1]) => {
      const w = Math.max(1, Math.min(600, x1 - x0)), h = Math.max(1, Math.min(200, y1 - y0)); small.width = w; small.height = h; sg.drawImage(src, x0, y0, w, h, 0, 0, w, h);
      const d = sg.getImageData(0, 0, w, h).data, l = []; for (let k = 0; k < d.length; k += 4) l.push(.2126 * lin(d[k]) + .7152 * lin(d[k + 1]) + .0722 * lin(d[k + 2]));
      l.sort((a, b) => a - b); return (l[Math.floor(l.length * .95)] + .05) / (l[Math.floor(l.length * .05)] + .05);
    });
  };
}
