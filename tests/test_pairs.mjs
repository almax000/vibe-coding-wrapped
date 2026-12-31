// node tests/test_pairs.mjs   Any act may stand next to any other, because everybody's film has its own choice of them. Every two that can meet do so here, in both formats: the join is drawn without an error, the lead is in the picture all the way across, it never jumps, and the camera does not hesitate half way: then a number would stand at the edge of the picture.
import fs from 'node:fs'; import { launch, openFilm } from '../video/lib/browser.mjs';
const browser = await launch(), bad = []; let n = 0, frames = 0;
for (const aspect of ['wide', 'portrait']) {
  const { page, problems, ctx } = await openFilm(browser, { facts: JSON.parse(fs.readFileSync(new URL('facts-full.json', import.meta.url))), film: 'fair', aspect, lang: aspect === 'wide' ? 'en' : 'zh' }); if (problems.length) { console.log(problems); process.exit(1); }
  const r = await page.evaluate(async () => {
    const { Stage, makeContext } = await import('/engine/stage.js'), { W, H } = await import('/engine/index.js'), fair = (await import('/fair/film.js')).default, { ACTS } = await import('/fair/acts.js'), { rank, ALWAYS } = await import('/fair/pick.js'), out = [], met = new Set(); let frames = 0;
    const facts = structuredClone(window.__FACTS__); facts.together.per_prompt = { ...facts.together.per_prompt, tool_calls: 34 }; const can = new Set(rank(facts).map(q => q.id)), ids = Object.keys(ACTS).filter(k => can.has(k)), STEP = 1 / 60;
    for (let i = 0; i < ids.length; i++) for (let k = i; k < ids.length; k++) {
      const d = structuredClone(facts), list = [...new Set([ids[i], ids[k]])], canvas = document.createElement('canvas'); let api, tag = list.join(' + ');
      try { api = new Stage(fair({ ...makeContext(d), acts: list }), d, canvas).api(); } catch (e) { out.push(`${tag}: ${e.message}`); continue; } const { S, track, cam } = window.__shot; for (const id of list) if (!S.some(s => s.id === id)) out.push(`${tag}: ${id} is not there`);
      for (const a of S) {
        const b = a.next, who = b && `${a.id} > ${b.id}`; if (!b || met.has(who)) continue; met.add(who); let was = null;
        for (let t = a.t1 - .1; t < b.t0 + .1; t += STEP) {
          const p = track(t).lead; if (!p) { was = null; continue; } const mid = p[1] - .37 * p[2], half = .5 * p[2]; if (p[0] < -half || p[0] > W + half || mid < -half || mid > H + half) out.push(`${who}: the lead is out of the picture at ${t.toFixed(2)} s, ${p.map(Math.round)}`);
          if (was && Math.hypot(p[0] - was[0], p[1] - was[1]) > .12 * Math.max(W, H)) out.push(`${who}: the lead jumps from ${was.map(Math.round)} to ${p.map(Math.round)} at ${t.toFixed(2)} s`); was = p;
        }
        if (a.port === 'along') { const x = [2, 3, 4, 5, 6, 7, 8].map(q => cam(a.t1 + q / 10)[0]), slow = Math.min(...x.slice(1).map((v, q) => v - x[q])); if (slow < 100) out.push(`${who}: the camera hesitates half way, ${Math.round(slow)} px in a tenth of a second`); }
        try { for (let q = 0; q <= 6; q++) { api.draw(Math.round((a.t1 + (b.t0 - a.t1) * q / 6) * 30)); frames++; } } catch (e) { out.push(`${who}: ${e.stack.split('\n').slice(0, 2).join(' ')}`); }
      }
    }
    return { met: [...met], out, frames, ids, all: ALWAYS };
  }); n += r.met.length; frames += r.frames; bad.push(...r.out.map(x => `${aspect}: ${x}`)); if (process.argv.includes('-v')) console.log(aspect, r.ids.join(' '), '\n', r.met.join('\n ')); await ctx.close();
}
await browser.close(); console.log(`${n} joins of two acts, ${frames} pictures, ${bad.length} wrong`); for (const x of [...new Set(bad)].slice(0, 24)) console.log(' ', x); process.exit(bad.length || n < 260 ? 1 : 0);
