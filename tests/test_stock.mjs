// The stock film must stand on whatever a person's data lacks: every field emptied in turn, crews of one to nine,
// single days, huge and tiny counts; as the film it makes by itself, and with every scene there is. Nothing may throw, and no "null", "undefined" or "NaN" may reach the screen,
// and none of its lines may break the gate's rules about words. Left to itself the film also keeps to its length, shows a very full year everything it has, never
// tells one thing in two acts, and has nothing on its neon signs that an act has said.
//   node tests/test_stock.mjs FACTS.json
import fs from 'node:fs';
import { launch, openFilm } from '../video/lib/browser.mjs';
import { ONE_MOMENT, ONE_PROJECT, PRIVACY, SMALLER } from '../video/lib/check.mjs';
const RULES = [ONE_MOMENT, ONE_PROJECT, PRIVACY, SMALLER].map(r => [r.source, r.flags]);
const facts = JSON.parse(fs.readFileSync(process.argv[2] || new URL('facts-light.json', import.meta.url))), browser = await launch(); let bad = 0;
await Promise.all([['portrait', 'en'], ['wide', 'zh']].map(async ([aspect, lang]) => {
  const { page, problems, ctx } = await openFilm(browser, { facts, aspect, lang }); if (problems.length) { console.log(problems); process.exit(1); }
  const r = await page.evaluate(async rules => {
    const never = rules.map(([s, f]) => new RegExp(s, f));
    const { Stage, makeContext } = await import('/engine/stage.js'), film = (await import('/stock/film.js')).default, lib = await import('/stock/index.js'), every = ctx => lib.stockFilm(ctx, { order: Object.keys(lib.scenes) }), base = window.__FACTS__, cases = [];
    const put = (name, f) => { const d = structuredClone(base); f(d); cases.push([name, d]); };
    const walk = (v, path) => { for (const k of Object.keys(v)) { const p = [...path, k]; if (['schema', 'window', 'have', 'size'].includes(p[0]) || (p[0] === 'agents' && ['id', 'name', 'color', 'lead'].includes(k)) || p.length > 3) continue;
      if (!(p[0] === 'agents' && p.length < 3)) put(p.join('.') + ' = null', d => { p.slice(0, -1).reduce((o, q) => o[q], d)[k] = null; if (p.length === 1) { if (k === 'agents' || k === 'titles' || k === 'equivalents' || k === 'moments') d[k] = []; if (d.have[k]) d.have[k] = { state: 'unknown', why: 'test' }; } });
      if (v[k] && typeof v[k] === 'object' && !(Array.isArray(v[k]) && p[0] !== 'agents')) walk(v[k], p); } };
    walk(base, []); put('as it is', () => {});
    // a crowd of subagents, each with a report, and a trapeze that cannot tell it: nothing to catch, or no time for it
    const crowd = (d, team) => { d.have.team = d.have.together = { state: 'ok', why: null }; d.together = { ...d.together, subagents: 120, squad: null }; d.team = { ...d.team, advice: 0, reviews: 0, handbacks: 120, ...team }; };
    put('subagents without a trapeze', d => crowd(d)); put('subagents, and the trapeze is cut', d => { crowd(d, { reviews: 400, advice: 300 }); d.size = 'regular'; d.moments = d.moments.map(m => m.id === 'team' ? { ...m, strength: 0 } : m); });
    const names = ['Claude Code', 'Codex', 'Pi', 'OpenCode', 'Gemini CLI', 'Cursor', 'Hermes', 'ZCode', 'Qoder'];
    for (let n = 1; n <= 9; n++) put(`${n} agents`, d => { d.agents = names.slice(0, n).map((name, i) => ({ ...base.agents[0], id: 'a' + i, name, lead: !i, hours: 40 / (i * i + 1), days: 20 - i * 2 })); });
    for (const v of [1, 2, 3, 24, 25, 99999]) put(`everything is ${v}`, d => { const go = o => { for (const k in o) { if (typeof o[k] === 'number' && !/share|year|peak_hour/.test(k)) o[k] = v; else if (o[k] && typeof o[k] === 'object') go(o[k]); } }; for (const k of ['span', 'agents', 'time', 'together', 'tokens', 'cost', 'code']) if (d[k]) go(d[k]); });
    put('career', d => { d.window = { ...d.window, kind: 'career', year: null }; });
    for (const [why_en, why_zh] of [['1.8 million tokens in one day', '一天 181 万 Token'], ['22.9 million tokens in one day', '一天 2,290 万 Token'], ['1,234,567 tokens in one single day', '一天 123.5 万 Token']]) put(`a title for ${why_en}`, d => { d.titles = [{ ...d.titles[0], id: 'star', en: 'OVERNIGHT SENSATION', zh: '一战成名', why_en, why_zh, uses: [] }]; });
    const out = [], said = new Set(), pen = CanvasRenderingContext2D.prototype, real = pen.fillText; pen.fillText = function (s, ...a) { said.add(String(s)); return real.call(this, s, ...a); }; window.__vcwNote = (g, s) => said.add(String(s));
    for (const [make, tag] of [[film, ''], [every, ' (every scene)']]) for (const [plain, d] of cases) {
      const name = plain + tag; said.clear(); let at = 'start';
      try {
        const api = new Stage(make(makeContext(d)), d, document.createElement('canvas')).api(); if (!api.sections.length) out.push(`${name}: no scenes at all`);
        for (const s of api.sections) for (const q of [.12, .45, .9]) { at = s.id; api.draw(Math.round((s.t0 + (s.t1 - s.t0) * q) * 30)); }
        if (!tag) { const ids = api.sections.map(s => s.id), most = { regular: 111, heavy: 160 }[d.size] || 100, told = [], last = api.sections.at(-1).t1;
          if (last > most) out.push(`${name}: runs ${last} s, more than ${most}`); for (const [a, b] of [['plates', 'juggle'], ['parade', 'pyramid']]) if (ids.includes(a) && ids.includes(b)) out.push(`${name}: both ${a} and ${b}`);
          if (plain === 'as it is' && d.size === 'heavy') for (const k of lib.ORDER) if (!ids.includes(k) && !['juggle', 'pyramid'].includes(k) && lib.scenes[k]({ ...makeContext(d), say: (key, s) => s, accent: '#fff', title: d.titles[0] })) out.push(`${name}: a year this full has room for ${k}`);
          for (const u of new Stage(make(makeContext(d)), d, document.createElement('canvas')).scenes.filter(s => s.id !== 'marquee').flatMap(s => s.uses || [])) { if (told.includes(u)) out.push(`${name}: ${u} is told twice`); told.push(u); } }       // the title may name a figure again: it is why it is this title
        if (d.agents.length > 1) for (const s of said) if (/\b(1|one) agent\b|(^|\D)1 个 (AI|agent)/i.test(s)) out.push(`${name}: "${s}", but there are ${d.agents.length} agents`);
        const half = [...said].find(s => /^[\d.,]*\d[.,]$/.test(s.trim())); if (half) out.push(`${name}: a number is cut in two: "${half}"`);
        const odd = [...said].find(s => /\b(null|undefined|NaN|Infinity)\b/.test(s) || never.some(r => r.test(s))); if (odd) out.push(`${name}: "${odd}" is on screen`);
      } catch (e) { out.push(`${name}: ${at}: ${e.stack.split('\n').slice(0, 2).join(' ')}`); }
    }
    return { n: cases.length * 2, out };
  }, RULES);
  console.log(`${aspect} ${lang}: ${r.n} variations, ${r.out.length} broken`); for (const o of r.out) console.log('  ' + o.slice(0, 260)); bad += r.out.length; await ctx.close();
}));
await browser.close(); process.exit(bad ? 1 : 0);
