// node tests/test_pick.mjs   Which acts a film has: everybody's own highlights, the strongest first; as many as there are for whoever has few; and what is ranked can be told.
import fs from 'node:fs'; import { launch, openFilm } from '../video/lib/browser.mjs'; import { ALWAYS, FEW, LONGEST, MOST, pick, rank } from '../video/fair/pick.js';
const bad = [], read = k => JSON.parse(fs.readFileSync(new URL(`facts-${k}.json`, import.meta.url))), is = (what, got, want) => { if (JSON.stringify(got) !== JSON.stringify(want)) bad.push(`${what}: ${JSON.stringify(got)} and not ${JSON.stringify(want)}`); };
const all = ids => ({ without: [], seconds: ids.length * 7 }), had = (D, make = all) => pick(D, make).ids.filter(k => !ALWAYS.includes(k)).sort();

// ---- the rule by itself, with people who have only what is written here
is('nobody has anything', pick({}, all).ids, ALWAYS);
is('a night owl who ships', had({ time: { hours: 900 }, code: { commits: 3000, prs: { opened: 400 } }, span: { streak: { n: 60 } }, together: { subagents: 30, tool_calls: 900 } }), ['hours', 'pulls', 'streak', 'tower']);
is('a conductor', had({ time: { hours: 40 }, code: { commits: 60 }, span: { streak: { n: 4 } }, together: { subagents: 4000, longest_run_h: 20, per_prompt: { tool_calls: 55 } }, team: { reviews: 5000 }, skills: { made: 40 } }), ['longrun', 'said', 'skills', 'stamp', 'swarm']);
is('few highlights: the best of the rest as well', had({ time: { hours: 13 }, code: { commits: 25 }, together: { tool_calls: 275, longest_run_h: 1.2 }, tokens: { models: [1, 2, 3, 4] } }), ['hours', 'longrun', 'receipt', 'tower']);
is('tool calls and tool calls for each prompt: one of the two', had({ together: { per_prompt: { tool_calls: 30 }, tool_calls: 150000 } }), ['calls']);
const rich = read('full'); Object.assign(rich.together, { longest_run_h: 30, per_prompt: { tool_calls: 70 }, subagents: 15000 }); rich.skills.made = 150; rich.span.streak.n = 200; rich.team.reviews = 30000;
is('the other of the two', had({ together: { per_prompt: { tool_calls: 58 }, tool_calls: 900 } }), ['said']);
is('more than a film can hold: the strongest', [pick(rich, all).ids.length, pick(rich, all).ids.includes('plates')], [MOST, false]); is('too long: one less', pick(rich, ids => ({ without: [], seconds: ids.length * 8 })).ids.length, Math.floor(LONGEST / 8));
is('an act that has nothing to say after all', had(rich, ids => ({ without: ids.filter(k => k === 'streak'), seconds: 90 })).includes('streak'), false);

// ---- and with the films: whatever is ranked can be told, down to the least there is; two people have two films; none is too long, too short or broken
const browser = await launch(); let films = 0;
for (const aspect of ['wide', 'portrait']) {
  const { page, problems, ctx } = await openFilm(browser, { facts: read('full'), film: 'fair', aspect, lang: 'zh' }); if (problems.length) { console.log(problems); process.exit(1); }
  const r = await page.evaluate(async ([users, FEW, LONGEST]) => {
    const { Stage, makeContext } = await import('/engine/stage.js'), fair = (await import('/fair/film.js')).default, { rank } = await import('/fair/pick.js'), out = [], sets = []; let n = 0;
    const film = (d, acts) => { const s = new Stage(fair({ ...makeContext(d), acts }), d, document.createElement('canvas')).api(); n++; return s; };
    const rnd = (a => () => (a = (a * 16807) % 2147483647) / 2147483647)(7), size = (lo, hi) => Math.round(lo * (hi / lo) ** rnd());
    for (const [who, base] of Object.entries(users)) for (let k = 0; k < 24; k++) {
      const d = structuredClone(base); if (k) { Object.assign(d.together, { subagents: size(1, 2e4), tool_calls: size(50, 3e5), longest_run_h: size(5, 400) / 10, per_prompt: { ...d.together.per_prompt, tool_calls: size(20, 900) / 10 } }); d.span.streak.n = size(1, 300); d.skills.made = size(1, 200); d.code.commits = size(3, 1e4); d.time.hours = size(2, 4000); delete d.time.hours_all; d.code.launched = Math.floor(rnd() * 3); if (d.team) d.team.reviews = size(5, 3e4); }
      try {
        const api = film(d, null), ids = api.sections.map(s => s.id), i = api.info; sets.push(ids.join()); if (i.unfit) { out.push(`${who} ${k}: ${i.unfit}`); continue; }
        if (i.duration > LONGEST) out.push(`${who} ${k}: ${i.duration} s`); const spare = i.spare.filter(q => !(q.id === 'calls' && ids.includes('said')) && !(q.id === 'said' && ids.includes('calls'))); if (ids.length < FEW && spare.length) out.push(`${who} ${k}: ${ids.length} acts, and ${spare.map(q => q.id)} left out`);
        const weak = Math.min(...i.told.map(q => q.strength)), best = spare[0]; if (best && best.strength > weak && i.duration < LONGEST - 12) out.push(`${who} ${k}: ${best.id} is stronger than what is in the film`);
        if (k < 6) for (const s of api.sections) { api.draw(Math.round((s.t0 + (s.t1 - s.t0) * .5) * 30)); }
        for (const q of rank(d)) { const got = film(d, ['race', 'hours', 'tower', 'receipt', q.id]).sections.map(s => s.id); if (!got.includes(q.id)) out.push(`${who} ${k}: ${q.id} is ranked with ${q.n}, and there is no such act`); }
      } catch (e) { out.push(`${who} ${k}: ${e.stack.split('\n').slice(0, 2).join(' ')}`); }
    }
    return { n, out, sets: new Set(sets).size };
  }, [Object.fromEntries(['full', 'much', 'some', 'light'].map(k => [k, read(k)])), FEW, LONGEST]);
  films += r.n; bad.push(...r.out.map(x => `${aspect}: ${x}`)); if (r.sets < 30) bad.push(`${aspect}: only ${r.sets} different films for 96 people`); console.log(`${aspect}: ${r.sets} different films for 96 people`); await ctx.close();
}
await browser.close(); console.log(`${films} films`); for (const x of [...new Set(bad)].filter(x => !process.env.VCW_SKIP || !new RegExp(process.env.VCW_SKIP).test(x)).slice(0, 25)) console.log(' ', x); console.log(bad.length ? `${bad.length} wrong` : 'ok'); process.exit(bad.length ? 1 : 0);
