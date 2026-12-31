// Who stayed the longest is the punchline of the roll call. Before the drop the winner's number is nowhere on screen, its
// count is still climbing in the last moment, and the number lands whole, on the first beat of a bar of the film.
//   node tests/test_suspense.mjs FACTS.json      (two or more agents)
import fs from 'node:fs';
import { launch, openFilm } from '../video/lib/browser.mjs';
const facts = JSON.parse(fs.readFileSync(process.argv[2] || new URL('facts-light.json', import.meta.url))), browser = await launch(); let bad = 0;
await Promise.all([['portrait', 'en'], ['wide', 'zh']].map(async ([aspect, lang]) => {
  const { page, problems, ctx } = await openFilm(browser, { facts, aspect, lang }); if (problems.length) { console.log(problems); process.exit(1); }
  const r = await page.evaluate(async () => {
    const { Stage, makeContext } = await import('/engine/stage.js'), lib = await import('/stock/index.js'), out = []; let n = 0, inFilm = 0;
    const base = window.__FACTS__, names = ['Claude Code', 'Codex', 'Pi', 'OpenCode', 'Gemini CLI', 'Cursor', 'Hermes', 'ZCode', 'Qoder'], num = v => v.toLocaleString('en-US'), on = d => new Date(Date.UTC(2025, 0, d)).toISOString().slice(0, 10);
    // stayed: the days each of them was there, from a first day of its own until today. The one that worked the most is the last of them: it leads the film, and that does not win here
    const crew = stayed => { const d = structuredClone(base), n = stayed.length, end = Math.max(...stayed); d.tools = stayed.map((k, i) => ({ ...base.tools[0], id: 'a' + i, name: names[i], first: on(end - k + 1), last: on(end), days: k, stayed: k, hours: i + 1, active: { from: on(end - k + 1), bits: '1'.repeat(k) } }));
      d.agents = d.tools.map((t, i) => ({ ...base.agents[0], id: t.id, name: t.name, first: t.first, last: t.last, days: t.days, active: t.active, lead: i === n - 1, hours: t.hours, share: t.hours / (n * (n + 1) / 2) })).reverse(); d.tools.reverse(); d.size = 'regular'; return d; };
    const wait = dur => () => ({ id: 'x', dur, draw() {} });
    const cases = { 'as it is': base, two: crew([50, 11]), five: crew([518, 204, 51, 32, 28]), 'close race': crew([101, 99, 12]), 'neck and neck': crew([124, 124, 5]), 'a day each': crew([1, 1]), 'nine of them': crew([1800, 900, 420, 80, 33, 12, 4, 2, 1]), 'nine alike': crew([60, 55, 50, 44, 40, 30, 21, 12, 9]), 'a short year': crew([12, 1]), 'a light year with two': { ...crew([14, 3]), size: 'light' } };
    const pen = CanvasRenderingContext2D.prototype, real = pen.fillText; let said = new Set(); pen.fillText = function (s, ...a) { said.add(String(s)); return real.call(this, s, ...a); }; window.__vcwNote = (g, s) => said.add(String(s));
    for (const [name, D] of Object.entries(cases)) for (const [where, order] of [[' after two bars', [wait(4), 'cast']], [' after a bar and a half', [wait(3), 'cast']], [' in the stock film', null]]) {
      const st = new Stage(lib.stockFilm(makeContext(D), order ? { order } : {}), D, document.createElement('canvas')), api = st.api(), s = st.scenes.find(x => x.id === 'cast'), tell = m => out.push(`${name}${where}: ${m}`);
      if (!s) { if (D.tools.length > 1) tell('no roll call at all'); continue; } n++; if (!order) inFilm++;
      const drop = s.cues?.find(c => c.kind === 'drop'); if (!drop) { tell('nothing is revealed: no drop'); continue; }
      const at = s.t0 + drop.at, h = D.tools.map(a => a.stayed).sort((a, b) => b - a), last = num(h[0]), F = 30;
      if (Math.abs(at / 2 - Math.round(at / 2)) > 1e-3) tell(`the drop comes at ${at} s, not on the first beat of a bar`);
      const quiet = s.cues.find(c => c.kind === 'hush'); if (!(quiet?.to >= drop.at - 1e-3 && drop.at - quiet.at >= 1.5)) tell('the drums do not hold their breath before it');
      const seen = []; for (let k = Math.ceil((s.t0 + .3) * F); k < Math.round(at * F); k++) { said = new Set(); api.draw(k); seen.push(said); }
      if (h[1] !== h[0]) { const k = seen.findIndex(q => q.has(last)); if (k >= 0) tell(`"${last}" is on screen ${((seen.length - k) / F).toFixed(1)} s before the drop`); }
      const end = seen.slice(-15).map(q => [...q].filter(x => /^[\d.,]+$/.test(x)).join(' ')); if (h[0] - h[1] > 5 && new Set(end).size < 2) tell('the count has come to rest before the drop');
      said = new Set(); api.draw(Math.round(at * F)); if (!said.has(last)) tell(`the drop does not bring "${last}"`);
      const now = seen.findIndex(q => D.tools.slice().sort((a, b) => b.stayed - a.stayed).filter((a, i, all) => i < (all.findIndex(q => q.id === D.agents[0].id) > 7 ? 7 : 8) || a.id === D.agents[0].id).every(a => q.has(a.name)));   // eight of them, and the one that leads the film is always there if (!(now >= 0 && now < .5 * F)) tell('they do not come on together');
    }
    return { n, inFilm, out };
  });
  console.log(`${aspect} ${lang}: ${r.n} roll calls (${r.inFilm} inside the stock film), ${r.out.length} faults`); for (const o of r.out) console.log('  ' + o); bad += r.out.length; await ctx.close();
}));
await browser.close(); process.exit(bad ? 1 : 0);
