// node tests/test_fair.mjs   The fair: who gets it, that there is one unbroken song for any choice of its acts, and that no gap and no odd number in the facts breaks it, in Chinese or in English.
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { spawnSync } from 'node:child_process'; import { fileURLToPath } from 'node:url';
import { launch, openFilm } from '../video/lib/browser.mjs';
import { HOME } from '../video/engine/home.js';
const here = path.dirname(fileURLToPath(import.meta.url)), at = f => path.join(here, f), out = fs.mkdtempSync(path.join(os.tmpdir(), 'vcw-fair-')), bad = [];
const ACTS = [['days', 0], ['race', 4], ['hours', 16], ['plates', 23], ['swarm', 33], ['stamp', 39], ['popcorn', 44], ['receipt', 52], ['tower', 58], ['pulls', 65], ['day', 72], ['title', 81], ['outro', 86]], END = 92;
// Which acts there are is another matter (test_pick.mjs). Here it is always the same thirteen, with the bell for whoever has neither subagents nor stamps
const THIRTEEN = ACTS.map(a => a[0]).join();

// ---- who gets it: nearly everybody. Whoever has something to say in enough of it, asks for a language and a format it has, and nobody else without a word about it
const film = (cmd, facts, ...more) => { const r = spawnSync('node', [at('../video/film.mjs'), cmd, '--facts', path.resolve(here, facts), ...more, ...(cmd === 'still' ? ['--at', '3', '--out', out] : [])], { encoding: 'utf8' }); return { code: r.status, text: r.stdout + r.stderr }; };
const made = (name, from, f) => { const d = JSON.parse(fs.readFileSync(at(from))), to = path.join(out, `${name}.json`); f(d); fs.writeFileSync(to, JSON.stringify(d)); return to; };
const less = made('less', 'facts-full.json', d => { d.code.commits = 9; d.growth = null; d.have.growth = { state: 'none', why: 'test' }; }), none = made('none', 'facts-light.json', d => { d.tokens = null; d.have.tokens = { state: 'none', why: 'test' }; });
const want = (name, r, code, ...lines) => { if (r.code !== code || lines.some(l => !l.test(r.text))) bad.push(`${name}: exit ${r.code}, ${r.text.trim().slice(0, 400)}`); };
want('a full year in Chinese', film('still', 'facts-full.json', '--lang', 'zh'), 0, /^film: fair$/m, /wide-003/);
want('a full year with a handful of commits', film('still', less, '--lang', 'zh'), 0, /too little for: .*tower \(commits/, /wide-003/);
want('a full year in English, which is what it is without --lang', film('still', 'facts-full.json'), 0, /^film: fair$/m, /wide-003/);
for (const lang of ['zh', 'en']) want(`the same upright, ${lang}`, film('still', 'facts-full.json', '--lang', lang, '--aspect', 'portrait'), 0, /^film: fair$/m, /portrait-003/);
for (const lang of ['zh', 'en']) want(`a short year, ${lang}`, film('still', 'facts-light.json', '--lang', lang), 0, /^film: fair$/m, /too little for: race.*pulls/, /wide-003/);
want('nobody counted the tokens', film('still', none, '--lang', 'zh'), 0, /^film: stock, not the fair: .*too little for: .*popcorn/m, /portrait-003/);
want('both at once, a short year', film('still', 'facts-light.json', '--aspect', 'both'), 0, /^film: fair$/m, /portrait-003/, /wide-003/);
want('the fair by name, without tokens', film('check', none, '--film', 'fair', '--lang', 'zh'), 1, /cannot be told/);
want('a film nobody has chosen the format and the ending of', film('render', 'facts-full.json', '--lang', 'zh', '--out', path.join(out, 'none')), 2, /Nothing was rendered/, /--aspect/, /--no-invite/);
// ---- what the files are called: one period does not write over the film of another
for (const [name, w] of [['', { kind: 'career', since: '2025-10-01', until: '2026-12-28', year: null }], ['2026-', { kind: 'year', since: '2026-01-01', until: '2026-12-28', year: 2026 }], ['2026-03-01_2026-04-30-', { kind: 'custom', since: '2026-03-01', until: '2026-04-30', year: null }]])
  want(`the name of a film, ${w.kind}`, film('render', made(`w-${w.kind}`, 'facts-light.json', d => { d.window = w; }), '--film', at('mixed-film'), '--draft', '--lang', 'en', '--aspect', 'wide', '--cover', '1', '--out', out), 0, new RegExp(`/draft-${name}wide-en\\.mp4 `), new RegExp(`/draft-cover-${name}wide-en\\.png `));
want('the stock film by name', film('still', 'facts-full.json', '--film', 'stock', '--lang', 'zh'), 0, /portrait-003/);

// ---- where the acts are, and what may be missing or odd
const browser = await launch(), open = (lang, more) => openFilm(browser, { facts: JSON.parse(fs.readFileSync(at('facts-full.json'))), film: 'fair', aspect: 'wide', lang, acts: THIRTEEN, ...more }), LANGS = ['zh', 'en'], opened = {}; for (const lang of LANGS) { opened[lang] = await open(lang); opened[`${lang}, upright`] = await open(lang, { aspect: 'portrait' }); }
const LITTLE = JSON.parse(fs.readFileSync(at('facts-light.json')));       // the same again for somebody with three weeks and one tool: other acts, other ways to tell them
for (const [lang, o] of Object.entries(opened)) {
const { page, problems, info } = o; if (problems.length) { console.log(lang, problems); process.exit(1); }
await page.evaluate(async ids => { const { makeContext } = await import('/engine/stage.js'); window.__set = d => ({ ...makeContext(d), acts: [...ids.split(','), ...(d.together?.subagents >= 20 || d.team?.reviews > 20 ? [] : ['bell'])] }); }, THIRTEEN);
const seen = await page.evaluate(() => window.film.sections.map(s => [s.id, s.t0])); if (JSON.stringify(seen) !== JSON.stringify(ACTS) || info.duration !== END || info.missing.length || info.unfit) bad.push(`${lang}: the full fair is ${JSON.stringify(ACTS)} and ${END} s, the acts are ${JSON.stringify(seen)}, ${info.duration} s, without ${info.missing}`);
if (!(info.poster > 73 && info.poster < 80)) bad.push(`${lang}: the cover is no frame of the one day: ${info.poster}`);
for (const [who, facts] of [['a full year', null], ['three weeks', LITTLE]]) {
const r = await page.evaluate(async ([lang, facts]) => {
  const { Stage, makeContext } = await import('/engine/stage.js'), fair = (await import('/fair/film.js')).default, base = facts || window.__FACTS__, cases = [], out = []; let whole = 0;
  const put = (name, f) => { const d = structuredClone(base); f(d); cases.push([name, d]); };
  const walk = (v, p) => { for (const k of Object.keys(v)) { const q = [...p, k]; if (['schema', 'window', 'have', 'size'].includes(q[0]) || (['agents', 'tools'].includes(q[0]) && ['id', 'name', 'color', 'lead'].includes(k)) || q.length > 3) continue;
    if (!(['agents', 'tools'].includes(q[0]) && q.length < 3)) put(`${q.join('.')} = null`, d => { q.slice(0, -1).reduce((o, x) => o[x], d)[k] = null; if (q.length === 1) { if (Array.isArray(base[k])) d[k] = []; if (d.have[k]) d.have[k] = { state: 'none', why: 'test' }; } });
    if (v[k] && typeof v[k] === 'object' && !(Array.isArray(v[k]) && !['agents', 'tools'].includes(q[0]))) walk(v[k], q); } };
  walk(base, []);
  const set = (path, ...vs) => { if (path.split('.').slice(0, -1).reduce((o, x) => o?.[x], base)) for (const v of vs) put(`${path} = ${v}`, d => { const p = path.split('.'), k = p.pop(); p.reduce((o, x) => o[x], d)[k] = v; }); };
  set('origin.days', 2, 41, 3000); set('time.hours', 3, 24, 99999); set('time.hours_all', 30, 123456); set('code.commits', 10, 11, 19, 60, 100, 7000, 123456); set('code.projects', 4, 999); set('code.launched', 1, 640); set('code.parallel.n', 3, 60); set('together.subagents', 2, 59, 60, 987654);
  set('team.reviews', 21, 1234567); set('code.prs.opened', 20, 45678); set('code.prs.rounds', null, 0, 4, 5, 45678); set('tokens.total', 1, 1e6, 99999999, 1e8, 9.6e12); set('together.tool_calls', 99, 100, 7654321); set('day.tool_calls', 9, 10, 54321); set('day.commits', 0, 1, 12345); set('day.subagents', 0, 1, 12345); set('day.tokens', 0, 1e8, 9e10);
  for (let n = 1; n <= base.tools.length; n++) put(`${n} tools`, d => { d.tools = d.tools.slice(0, n); });
  put('twelve tools', d => { d.tools = [0, 1].flatMap(k => d.tools.map(t => ({ ...t, id: t.id + k, name: `${t.name} ${k}` }))); }); put('one model', d => { d.tokens.models = d.tokens.models.slice(0, 1); }); put('awake at every hour alike', d => { const k = d.rhythm ? 'rhythm' : 'time'; for (const o of [d[k], d.time]) if (o?.hod) o.hod = o.hod.map(() => 40); });
  put('eight months', d => { d.growth.months = d.growth.months.slice(-8); }); put('three years', d => { d.growth.months = Array.from({ length: 36 }, (_, i) => ({ ...d.growth.months[i % d.growth.months.length], m: `${2024 + Math.floor(i / 12)}-${String(i % 12 + 1).padStart(2, '0')}` })); });
  const said = new Set(), pen = CanvasRenderingContext2D.prototype, real = pen.fillText; pen.fillText = function (s, ...a) { said.add(String(s)); return real.call(this, s, ...a); }; window.__vcwNote = (g, s) => said.add(String(s));
  for (const [name, d] of cases) { said.clear(); let at = 'start';
    try {
      const api = new Stage(fair(window.__set(d)), d, document.createElement('canvas')).api(); if (api.info.unfit) continue; whole++;              // somebody else's film
      for (const s of api.sections) for (const q of [.12, .45, .9]) { at = s.id; api.draw(Math.round((s.t0 + (s.t1 - s.t0) * q) * 30)); }
      const odd = [...said].find(s => /\b(null|undefined|NaN|Infinity)\b/.test(s) || (lang.startsWith('en') && /[\u3000-\u9fff]/.test(s)) || /^1 (\w+ )?(commits|subagents|projects?|tokens|calls|hours|times|days)\b/.test(s)); if (odd) out.push(`${name}: "${odd}" is on screen`);
    } catch (e) { out.push(`${name}: ${at}: ${e.stack.split('\n').slice(0, 2).join(' ')}`); } }
  return { n: cases.length, whole, out };
}, [lang, facts]);
console.log(`${lang}, ${who}: ${r.n} variations, ${r.whole} of them the fair, ${r.out.length} broken`); bad.push(...r.out.map(x => `${lang}, ${who}: ${x}`.slice(0, 260))); if (r.whole < 40) bad.push(`${lang}, ${who}: only ${r.whole} variations were drawn`);
} }
const { page } = opened.zh;

// ---- the one day is told with what is worth telling: a handful of subagents is left out, and nothing takes its place. The tool calls come only when there would be nothing beside the tokens
const told = await page.evaluate(async () => { const { oneDay } = await import('/fair/acts/day.js'), d = (commits, subagents, tool_calls, tokens) => (oneDay({ date: '2026-10-22', commits, subagents, tool_calls, tokens })?.items || []).map(q => q.is.split(' ')[0].slice(4)).join(' ');
  return { handful: d(7, 1, 400, 3e8), nine: d(7, 9, 400, 3e8), ten: d(7, 10, 400, 3e8), none: d(7, 0, 400, 3e8), only: d(0, 3, 400, 3e8), bare: d(0, 0, 4, 3e8) }; });
for (const [k, v] of Object.entries({ handful: 'commits tokens', nine: 'commits tokens', ten: 'commits subagents tokens', none: 'commits tokens', only: 'tool_calls tokens', bare: '' })) if (told[k] !== v) bad.push(`one day, ${k}: "${told[k]}" and not "${v}"`);

// ---- English: how amounts are written, and that the lines of the receipt, added up as they are printed, are the number beside it
const e = await opened.en.page.evaluate(async () => {
  const { amount, counted, month, oclock } = await import('/fair/words.js'), { printed } = await import('/fair/acts/receipt.js'), { tall } = await import('/fair/base.js'), { fmtInt } = await import('/engine/index.js'), { Stage, makeContext } = await import('/engine/stage.js'), fair = (await import('/fair/film.js')).default, out = [], is = (got, want) => { if (got !== want) out.push(`"${got}" and not "${want}"`); }, big = n => { const q = amount(n); return `${q.str} ${q.unit}`.trim(); };
  is(big(8412), '8,412'); is(big(27777902), '27.8 million'); is(big(7315575463), '7.3 billion'); is(big(2.518e11), '251.8 billion'); is(big(2.7601e11), '276 billion'); is(big(1.2543e12), '1.25 trillion'); is(big(9.6e12), '9.6 trillion'); is(big(999.96e9), '1 trillion'); is(big(999.94e6), '999.9 million');
  is(counted(1, 'projects launched'), 'launched'); is(counted(1, 'commits'), 'commit'); is(counted(1, 'parallel projects a month'), 'parallel project a month'); is(counted(1, 'days by your side'), 'day by your side'); is(counted(1, 'tool calls'), 'tool call'); is(counted(1, 'times sent back'), 'time sent back'); is(counted(2, 'commits'), 'commits'); is(month(2026, 10), 'October 2026'); is([12, 99999, 888888, 8888888].map(n => tall(fmtInt(n))).join(), '180,180,150,120');
  // the one tool somebody works with is named in the first line, if there is time to read the name
  const pen = CanvasRenderingContext2D.prototype, real = pen.fillText; for (const [name, line] of [['Claude Code', 'Coding with Claude Code'], ['GitHub Copilot', 'Coding with GitHub Copilot'], ['Visual Studio Code Agent', 'Coding with AI']]) { const d = structuredClone(window.__FACTS__), said = new Set(); d.tools = [{ ...d.tools[0], name }]; const api = new Stage(fair(window.__set(d)), d, document.createElement('canvas')).api(); pen.fillText = function (x, ...a) { said.add(String(x)); return real.call(this, x, ...a); }; api.draw(40); pen.fillText = real; is([...said].find(x => x.startsWith('Coding')), line); } is([0, 6, 12, 18, 23].map(oclock).join(), '12 AM,6 AM,12 PM,6 PM,11 PM');
  let seed = 7; const roll = () => (seed = seed * 16807 % 2147483647) / 2147483647; let n = 0;
  for (let k = 0; k < 4000; k++) {
    const total = Math.round(10 ** (8 + 5 * roll())), w = Array.from({ length: 1 + Math.floor(roll() * 24) }, () => roll() ** 3), known = [1, .97, .6][k % 3], sum = w.reduce((a, b) => a + b, 0), all = w.map((v, i) => ({ name: `m${i}`, tokens: Math.floor(total * known * v / sum) })).filter(m => m.tokens > 0).sort((a, b) => b.tokens - a.tokens); if (!all.length) continue; n++;
    const q = amount(total), lines = printed(total, all), added = lines.reduce((a, [, s]) => a + Math.round(parseFloat(s.replace(/,/g, '')) * 100), 0), beside = Math.round(parseFloat(q.str.replace(/,/g, '')) * 100);
    if (added !== beside) out.push(`${big(total)}: the lines come to ${added / 100}`); if (lines.length > 11 || lines.some(l => !l[1].endsWith(q.unit[0].toUpperCase()) || /^0(\.0+)?[A-Z]$/.test(l[1]))) out.push(`${big(total)}: ${lines.map(l => l.join(' ')).join(', ')}`);
    if (lines.some(([name], i) => (name === 'Others') !== (i === lines.length - 1 && !all.some(m => m.name === name)))) out.push(`${big(total)}: the rest is not the last line`);
    for (const [name, s] of lines) { const m = all.find(m => m.name === name); if (m && Math.abs(parseFloat(s.replace(/,/g, '')) - m.tokens / q.one) > (q.unit === 'trillion' ? .0201 : .201)) out.push(`${big(total)}: ${name} is ${m.tokens / q.one}, printed ${s}`); }
  }
  return { n, out };
}).catch(e => ({ n: 0, out: [e.message] }));
console.log(`English: ${e.n} receipts, ${e.out.length} wrong`); bad.push(...e.out.slice(0, 12).map(x => `English: ${x}`.slice(0, 260))); if (e.n < 3500) bad.push(`only ${e.n} receipts were added up`);

// ---- Chinese: the same, from a hundred thousand tokens to ten trillion. A 万 is 1e4, a 亿 is 1e8
const c = await page.evaluate(async () => {
  const { amount } = await import('/fair/words.js'), { printed } = await import('/fair/acts/receipt.js'), out = [], worth = s => { const v = parseFloat(s.replace(/,/g, '')); return v * (s.endsWith('亿') ? 1e8 : s.endsWith('万') ? 1e4 : 1); };
  let seed = 11; const roll = () => (seed = seed * 16807 % 2147483647) / 2147483647; let n = 0;
  for (let k = 0; k < 6000; k++) {
    const total = Math.round(10 ** (5 + 8 * roll())), w = Array.from({ length: 1 + Math.floor(roll() * 24) }, () => roll() ** 3), known = [1, .97, .6][k % 3], sum = w.reduce((a, b) => a + b, 0), all = w.map((v, i) => ({ name: `m${i}`, tokens: Math.floor(total * known * v / sum) })).filter(m => m.tokens > 0).sort((a, b) => b.tokens - a.tokens); if (!all.length) continue; n++;
    const q = amount(total), lines = printed(total, all), beside = worth(q.str + q.unit), added = lines.reduce((a, [, s]) => a + worth(s), 0), step = total < 1e8 ? 1e4 : total < 1e9 ? 1e6 : lines.some(l => l[1].includes('.')) ? 1e7 : 1e8;
    if (Math.abs(added - beside) > beside * 1e-9) out.push(`${total}: ${q.str} ${q.unit}, the lines come to ${added}: ${lines.map(l => l.join(' ')).join(', ')}`); if (lines.length > 11) out.push(`${total}: ${lines.length} lines`);
    for (const [name, s] of lines) { const m = all.find(m => m.name === name); if (m && Math.abs(worth(s) - m.tokens) > 1.51 * step) out.push(`${total}: ${name} is ${m.tokens}, printed ${s}`); }
  }
  return { n, out };
}).catch(e => ({ n: 0, out: [e.message] }));
console.log(`Chinese: ${c.n} receipts, ${c.out.length} wrong`); bad.push(...c.out.slice(0, 12).map(x => `Chinese: ${x}`.slice(0, 260))); if (c.n < 5000) bad.push(`only ${c.n} Chinese receipts were added up`);

// ---- any choice of acts has its own song: a bar for every two seconds, on the line, none of them on the chord of the one before. (In the full film that happens once, from the top of the tower to the conveyor)
for (const [who, facts, least] of [['a full year', null, 500], ['three weeks', LITTLE, 20]]) {
const m = await page.evaluate(async facts => {
  const { Stage, makeContext } = await import('/engine/stage.js'), fair = (await import('/fair/film.js')).default, { song } = await import('/fair/song.js'), base = facts || window.__FACTS__, out = [], long = [];
  const OFF = { days: d => { d.origin.days = 1; d.span.days = 1; }, race: d => { d.tools = d.tools.slice(0, 1); }, hours: d => { d.time.hours = 2; d.time.hours_all = 2; }, plates: d => { d.code.parallel = null; }, swarm: d => { d.together.subagents = 0; }, stamp: d => { d.team.reviews = 3; },
    popcorn: d => { d.tokens.total = 5e5; }, receipt: d => { d.tokens.models = []; }, tower: d => { d.code.commits = 9; }, pulls: d => { d.code.prs = null; }, day: d => { d.day = null; }, bell: d => { d.together.tool_calls = 5; } }, names = Object.keys(OFF).filter(k => new Stage(fair(window.__set(base)), base, document.createElement('canvas')).api().sections.some(s => s.id === k)); let n = 0, fit = 0;
  for (let k = 0; k < 1 << names.length; k++) {
    const off = names.filter((_, i) => k >> i & 1), d = structuredClone(base), tag = `without ${off.join(', ') || 'nothing'}`; off.forEach(x => OFF[x](d)); n++;
    try {
      const api = new Stage(fair(window.__set(d)), d, document.createElement('canvas')).api(), S = window.__shot.S, end = api.info.duration, got = S.map(s => s.id); if (off.some(x => got.includes(x))) out.push(`${tag}: ${got} are there`);
      if (!!api.info.unfit !== (got.length < 6 || !got.includes('popcorn'))) out.push(`${tag}: ${got.length} acts, ${api.info.unfit || 'fit'}`); if (api.info.unfit) continue; fit++; long.push(end);
      const g = song(S, end), bars = [...g.plan.map(p => [p.a, p.b, p.role]), ...g.written.map(w => [w.t, w.t + 2, w.ch])].sort((x, y) => x[0] - y[0]); let till = 0;
      for (const [a, b, what] of bars) { if (a !== till || a % 2) out.push(`${tag}: ${what} at ${a}, the one before it ends at ${till}`); till = b; } if (till !== end) out.push(`${tag}: the song ends at ${till}, the film at ${end}`);
      if (g.plan.some(p => ![0, 1, 2, 3].includes(p.from))) out.push(`${tag}: a part from ${g.plan.map(p => p.from)}`); if (g.landings.some(t => t % 2)) out.push(`${tag}: landings ${g.landings}`);
      g.chords.forEach((c, i) => { if (!c || (c === g.chords[i - 1] && !(c === 'C' && got.includes('tower') && got.includes('pulls')))) out.push(`${tag}: ${g.chords.slice(0, i + 1).join(' ')}`); });
    } catch (e) { out.push(`${tag}: ${e.stack.split('\n').slice(0, 2).join(' ')}`); }
  }
  return { n, fit, out, long: [Math.min(...long), Math.max(...long)] };
}, facts).catch(e => ({ n: 0, fit: 0, out: [e.message], long: [] }));
console.log(`${who}: ${m.n} choices of acts, ${m.fit} of them a fair, ${m.long.join(' to ')} s, ${m.out.length} broken`); bad.push(...m.out.slice(0, 20).map(x => x.slice(0, 260))); if (m.fit < least) bad.push(`${who}: only ${m.fit} choices make a fair`);
}

// ---- the last two lines are there, or not, and nothing else changes for it
const said = async o => o.page.evaluate(() => { const s = new Set(), pen = CanvasRenderingContext2D.prototype, real = pen.fillText; pen.fillText = function (x, ...a) { s.add(String(x)); return real.call(this, x, ...a); }; window.__vcwNote = (g, x) => s.add(String(x)); const { t0, t1 } = window.film.sections.at(-1); for (let t = t0; t < t1; t += .25) window.film.draw(Math.round(t * 30)); return [...s].join('\n'); });
for (const [lang, title] of [['zh', '我的 Vibe Coding 生涯'], ['en', 'My Vibe Coding Career']]) {
  const quiet = await open(lang, { invite: false }), there = await said(opened[lang]), gone = await said(quiet); if (!there.split('\n').includes(title) || !there.split('\n').includes(HOME.join(''))) bad.push(`${lang}: the last two lines are missing`);
  if (quiet.info?.duration !== END || gone.includes(title) || gone.includes(HOME[0])) bad.push(`${lang}: --no-invite: the last two lines are still there, or the film has another length`); await quiet.ctx.close(); await opened[lang].ctx.close(); await opened[`${lang}, upright`].ctx.close();
}
await browser.close(); fs.rmSync(out, { recursive: true, force: true }); console.log(bad.length ? bad.join('\n') : 'ok'); process.exit(bad.length ? 1 : 0);
