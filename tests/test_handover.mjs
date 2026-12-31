// node tests/test_handover.mjs   Whoever goes from one act of the fair to the next is the same one when it gets there. The one that stayed longest is often not the one that did most of the work,
// and only the second leads the film: whoever of the tools it is, at every join, in both formats, nobody changes colour, nobody is there twice, and nobody who gets on the train is missing.
import fs from 'node:fs'; import { launch, openFilm } from '../video/lib/browser.mjs';
const browser = await launch(), bad = []; let n = 0;
for (const aspect of ['wide', 'portrait']) {
  const { page, problems, ctx } = await openFilm(browser, { facts: JSON.parse(fs.readFileSync(new URL('facts-full.json', import.meta.url))), film: 'fair', aspect, lang: 'en' }); if (problems.length) { console.log(problems); process.exit(1); }
  const r = await page.evaluate(async () => {
    const { Stage, makeContext } = await import('/engine/stage.js'), fair = (await import('/fair/film.js')).default, base = window.__FACTS__, out = []; let joins = 0;
    const OFF = { nothing: () => {}, hours: d => { d.time.hours = 2; d.time.hours_all = 2; }, 'hours, plates': d => { d.time.hours = 2; d.time.hours_all = 2; d.code.parallel = null; }, 'hours, plates, swarm': d => { d.time.hours = 2; d.time.hours_all = 2; d.code.parallel = null; d.together.subagents = 0; } };
    const many = d => { d.tools = [...[1, 2, 3, 4, 5, 6].map(k => ({ ...d.tools[0], id: `old${k}`, name: `Old ${k}`, color: `#00${k}${k}00`, stayed: 500 + k })), ...d.tools]; };       // eight of them stayed longer than the one that did most of the work
    for (const [off, f] of Object.entries(OFF)) for (const star of [...base.tools.map(q => q.id), 'one of twelve']) {
      const d = structuredClone(base); f(d); if (star === 'one of twelve') many(d); else d.tools.find(q => q.id === star).stayed = 560; if (star === 'one of twelve') d.tools.find(q => q.id === d.agents[0].id).stayed = 1;
      new Stage(fair(makeContext(d)), d, document.createElement('canvas')).api(); const S = window.__shot.S, main = d.agents[0], tag = `${star} stayed longest, without ${off}`, hue = Object.fromEntries(d.tools.map(q => [q.id, q.color])); hue.lead = main.color;
      if (!S.some(s => ['race', 'lamp'].includes(s.id))) out.push(`${tag}: nobody is asked who stayed longest`);
      S.forEach((a, i) => { const b = S[i + 1]; if (!b) return; joins++; const A = a.out(a.d).crew, B = b.in.crew, at = `${tag}: ${a.id} to ${b.id}`;
        for (const [k, p] of [...Object.entries(A), ...Object.entries(B)]) if (hue[k] && p.color !== hue[k]) out.push(`${at}: ${k} is ${p.color} and not ${hue[k]}`);
        for (const [who, c] of [['leave', A], ['arrive', B]]) if (['race', 'lamp', 'hours'].includes((who === 'leave' ? a : b).id)) { const q = Object.values(c).map(p => p.color); if (new Set(q).size !== q.length) out.push(`${at}: somebody is there twice when they ${who}`); }
        if (b.id === 'hours') for (const k of Object.keys(A).slice(0, 8)) if (!B[k]) out.push(`${at}: ${k} is not on the train`); });
    }
    return { joins, out };
  }); n += r.joins; bad.push(...r.out.map(x => `${aspect}: ${x}`)); await ctx.close();
}
await browser.close(); console.log(`${n} joins, ${bad.length} wrong`); for (const x of [...new Set(bad)].slice(0, 12)) console.log(' ', x); process.exit(bad.length || n < 400 ? 1 : 0);
