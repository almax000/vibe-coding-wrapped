// The sessions the user kept going in one hour. Whatever the hour was like: as many rings as the number says, day and clock on
// screen for as long as the hour is told, a count that ends on the true number, and a finale on the first beat of a bar of the
// film that nothing gives away. The stock film leaves the scene to films that ask for it.
//   node tests/test_rings.mjs FACTS.json
import fs from 'node:fs';
import { launch, openFilm } from '../video/lib/browser.mjs';
const facts = JSON.parse(fs.readFileSync(process.argv[2] || new URL('facts-light.json', import.meta.url))), browser = await launch(); let bad = 0;
await Promise.all([['portrait', 'en'], ['wide', 'zh']].map(async ([aspect, lang]) => {
  const { page, problems, ctx } = await openFilm(browser, { facts, aspect, lang }); if (problems.length) { console.log(problems); process.exit(1); }
  const r = await page.evaluate(async () => {
    const { Stage, makeContext } = await import('/engine/stage.js'), lib = await import('/stock/index.js'), out = [], F = 30, base = window.__FACTS__, big = n => n.toLocaleString('en-US'); let n = 0;
    const put = (sessions, moves, all, more = {}) => { const d = structuredClone(base), turns = [...Array(sessions).keys()]; for (let i = 0; turns.length <= moves; i++) turns.push((turns.at(-1) + 1 + i % (sessions - 1)) % sessions);
      d.together = { ...d.together, peak: 3, subagents: 2, hour: { sessions, date: '2026-12-08', from: '14:08', to: '15:08', switches: moves, crew: turns.slice(0, sessions).map(i => ['claude-code', 'codex'][i % 2]), turns }, switches: all }; return Object.assign(d, more); };
    const cases = { 'two, one move': put(2, 1, 1), 'two, one move, more later': put(2, 1, 40), 'two, seven moves': put(2, 7, 7), three: put(3, 10, 61), seven: put(7, 31, 2140), 'twenty-one': put(21, 96, 12873), sixty: put(60, 240, 30111) };
    const pen = CanvasRenderingContext2D.prototype, real = pen.fillText; let said = new Set(), rings = 0; pen.fillText = function (s, ...a) { said.add(String(s)); return real.call(this, s, ...a); }; window.__vcwNote = (g, s) => said.add(String(s));
    const wait = dur => () => ({ id: 'x', dur, draw() {} });
    for (const [name, D] of Object.entries(cases)) for (const [where, before] of [[' after two bars', 4], [' after a bar and a half', 3]]) {
      const tell = m => out.push(`${name}${where}: ${m}`), bodies = new Set(), st = new Stage(lib.stockFilm({ ...makeContext(D), agent: (g, p) => bodies.add(p) }, { order: [wait(before), 'rings'] }), D, document.createElement('canvas')), api = st.api(), s = st.scenes.find(x => x.id === 'rings'), H = D.together.hour; n++;
      if (!s) { tell('no scene'); continue; } const drop = s.t0 + s.cues.find(c => c.kind === 'drop')?.at, end = s.t0 + s.dur, look = t => { said = new Set(); bodies.clear(); api.draw(Math.round(t * F)); return said; };
      const plain = H.switches < 4 && D.together.switches < 4, total = D.together.switches >= H.switches * 2 && D.together.switches >= 4, last = big(plain ? H.sessions : total ? D.together.switches : H.switches);
      if (Math.abs(drop / 2 - Math.round(drop / 2)) > 1e-3) tell(`the finale comes at ${drop} s, not on the first beat of a bar`);
      if (s.dur > 15) tell(`runs ${s.dur} s`);
      const claps = []; s.sfx(new Proxy({}, { get: (_, k) => (z, ...x) => { if (k === 'clap') claps.push(z); } }), s.t0); for (const z of claps) if (z >= end || Math.round(z * 2) % 2 !== 1) tell(`a clap at ${z} s is not on the second or fourth beat`);
      if (!look(drop + .5).has(last)) tell(`the finale does not bring "${last}"`); if (!look(end - .3).has(last)) tell(`"${last}" does not stay`);
      if (bodies.size !== H.sessions) tell(`${bodies.size} agents in the rings, not ${H.sessions}`);
      let held = false, count = 0, reached = false; for (let t = s.t0 + .5; t < end - .1; t += 1 / F) {
        const q = look(t), clock = [...q].some(x => x.includes('14:08–15:08')), nums = [...q].filter(x => /^[\d,]+$/.test(x)); if (nums.includes(big(H.sessions)) && !count) held = true;
        const sum = [...q].some(x => /whole year|今年一共/.test(x)), v = +(nums[0] || '0').replace(/,/g, '');
        if (nums.length && !sum && !clock) { tell(`${nums} is on screen at ${(t - s.t0).toFixed(1)} s without day and clock`); break; }
        if ([...q].some(x => /switch|切换/.test(x))) { if (v < count) { tell(`the count falls from ${count} to ${v}`); break; } count = v; if (v === H.switches) reached = true; if (total && t < drop - .02 && v >= D.together.switches) { tell('the total is out before the finale'); break; } }
      }
      if (!held) tell('the number of sessions is never on screen'); if (!plain && !reached) tell(`the hour's count never reads ${H.switches}`);
    }
    // the place it has in the stock film
    const crew = [14, 3, 1].map((h, i) => ({ ...base.agents[0], id: ['claude-code', 'codex', 'pi'][i], name: ['Claude Code', 'Codex', 'Pi'][i], lead: !i, hours: h })), tools = crew.map((a, i) => ({ ...base.tools[0], id: a.id, name: a.name, hours: a.hours, days: 9 - 3 * i, stayed: 20 - 5 * i })), ids = D => new Stage(lib.stockFilm(makeContext(D)), D, document.createElement('canvas')).api().sections;
    for (const size of ['light', 'regular', 'heavy']) for (const hour of [true, false]) {
      const D = put(7, 31, 2140, { size, agents: crew, tools }); if (size !== 'light') D.time = { ...D.time, hours: 900 }; if (!hour) D.together.hour = null; D.moments = [...D.moments.filter(m => m.id !== 'cast'), { id: 'cast', strength: .7 }]; const S = ids(D), list = S.map(s => s.id); n++;
      const tell = m => out.push(`${size}, ${hour ? 'with' : 'without'} an hour: ${m} (${list.join(' ')})`);
      if (!list.includes('pyramid') || list.includes('rings')) tell('wants pyramid and not rings'); if (!list.includes('cast')) tell('the roll call is gone'); if (S.at(-1).t1 > { light: 100, regular: 111, heavy: 160 }[size]) tell(`runs ${S.at(-1).t1} s`);
      const order = lib.ORDER.filter(k => list.includes(k)); if (order.join() !== list.join()) tell('out of order');
    }
    return { n, out };
  });
  console.log(`${aspect} ${lang}: ${r.n} cases, ${r.out.length} faults`); for (const o of r.out) console.log('  ' + o); bad += r.out.length; await ctx.close();
}));
await browser.close(); process.exit(bad ? 1 : 0);
