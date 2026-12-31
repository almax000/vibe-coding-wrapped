// One scene of one's own among stock scenes, with another body for the characters and a sentence that wraps.
import { stockFilm } from '/stock/index.js';
import { W, H, CX, F, readTime, beats, para, P } from '/engine/index.js';

const body = (g, p) => { g.save(); g.translate(p.x, p.y); g.scale(p.sx ?? 1, p.sy ?? 1); g.fillStyle = p.color; g.beginPath(); g.arc(0, -p.w * .4, p.w * .4, 0, 7); g.fill(); g.restore(); };
const must = (ok, what) => { if (!ok) throw new Error('a scene passed to stockFilm did not get ' + what); };

function own(ctx) {
  must(ctx.say?.('own.line', 'no') === 'replaced', 'say() with the film\'s copy'); must(ctx.accent === '#4dffc3', 'accent'); must(ctx.title && ctx.title === ctx.D.titles[0], 'the title from the facts, whatever the film says'); must(ctx.agent === body, 'the film\'s own body');
  const line = 'one long sentence that needs three rows because the column is narrow', dur = beats(readTime(line) + .55);
  return { id: 'own', dur, draw(g, t) { g.fillStyle = '#101830'; g.fillRect(0, 0, W, H); ctx.agent(g, { x: CX + Math.sin(t) * 60, y: H * .8, w: 200, color: ctx.lead.color }); para(g, line, CX, H * .3, { font: F.pixel(60), maxW: 640, alpha: P(t, 0, .1) }); } };
}

export default ctx => stockFilm(ctx, { order: [own, 'title', 'outro'], copy: { 'own.line': 'replaced' }, accent: '#4dffc3', title: { en: 'MADE UP', zh: '自己起的' }, theme: { agent: body }, transition: 'cut' });
