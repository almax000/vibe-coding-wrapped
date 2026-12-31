// node tests/test_hand.mjs   What the lead has in its hand does not turn up out of nowhere, and does not vanish or lie about afterwards. At every join of the fair where something is held on either side, whatever stands next to it, in both formats:
// a thing that is not carried over is out of sight, inside the window of whoever holds it, in the picture before it is there for the first time and in the last one before it is gone; and as long as it can be seen it never jumps.
import fs from 'node:fs'; import { launch, openFilm } from '../video/lib/browser.mjs';
const browser = await launch(), bad = [], met = new Set(); let n = 0;
for (const aspect of ['wide', 'portrait']) {
  const { page, problems, ctx } = await openFilm(browser, { facts: JSON.parse(fs.readFileSync(new URL('facts-full.json', import.meta.url))), film: 'fair', aspect, lang: 'en' }); if (problems.length) { console.log(problems); process.exit(1); }
  const r = await page.evaluate(async () => {
    const { Stage, makeContext } = await import('/engine/stage.js'), fair = (await import('/fair/film.js')).default, { ACTS } = await import('/fair/acts.js'), ids = Object.keys(ACTS), out = [], met = []; let n = 0; const STEP = 1 / 60, HIDDEN = .85, FAR = 150;
    for (const x of ids) for (const with_ of [['stamp'], ['letters'], ['stamp', 'letters']]) {
      const d = structuredClone(window.__FACTS__); d.together.per_prompt = { ...d.together.per_prompt, tool_calls: 34 }; const list = [...new Set([x, ...with_])]; new Stage(fair({ ...makeContext(d), acts: list }), d, document.createElement('canvas')).api(); const { S, track } = window.__shot;
      for (const a of S) {
        const b = a.next; if (!b || a.port === 'grow') continue; const A = a.out(a.d), B = b.in, held = [A.item, B.item].map(i => (i && i.kind !== 'caret' ? i.kind : null)), who = `${a.id} > ${b.id} (${a.port})`; if (!held[0] && !held[1] || met.includes(who)) continue; met.push(who); n++;
        const seen = { item: null, lost: null }, carried = held[0] && held[0] === held[1], k = Math.ceil((b.t0 - a.t1) / STEP); let last = null, ever = 0;
        for (let i = 0; i <= k; i++) {
          const t = Math.min(a.t1 + i * STEP, b.t0 - 1e-4), q = track(t);
          for (const key of ['item', 'lost']) {
            const was = seen[key], now = q[key] || null; if (now) ever++; if (now && a.id === 'days' && t - a.t1 < .42 && (now[2] || 0) < 1) out.push(`${who}: at ${(t - a.t1).toFixed(2)} s something comes out of a cursor`);
            // the first picture of a join may have in hand what the act before it had; nothing else may simply be there
            if (now && !was && !(i === 0 && held[0]) && (now[2] || 0) < HIDDEN) out.push(`${who}: at ${(t - a.t1).toFixed(2)} s something is in the hand that was not there before`);
            if (was && !now && (was[2] || 0) < HIDDEN) out.push(`${who}: at ${(t - a.t1).toFixed(2)} s what it held is gone`);
            if (now && was && Math.hypot(now[0] - was[0], now[1] - was[1]) > FAR) out.push(`${who}: at ${(t - a.t1).toFixed(2)} s it jumps`);
            seen[key] = now;
          }
          last = q;
        }
        if (!ever) out.push(`${who}: nobody follows what is held`); if (held[1] && !last.item) out.push(`${who}: it gets there without the ${held[1]}`); if (held[1] && last.item && last.item[2] > .02) out.push(`${who}: the ${held[1]} is not all the way out when it gets there`);
        if (held[0] && !carried && (last.lost || !held[1] && last.item)) out.push(`${who}: the ${held[0]} is still about when it gets there`);
      }
    }
    return { n, met, out };
  }); n += r.n; r.met.forEach(m => met.add(m)); bad.push(...r.out.map(x => `${aspect}: ${x}`)); await ctx.close();
}
await browser.close(); console.log(`${n} joins with something in the hand, ${bad.length} wrong`); for (const x of [...new Set(bad)].slice(0, 16)) console.log(' ', x); if (process.argv.includes('-v')) console.log([...met].join('\n')); process.exit(bad.length || n < 40 ? 1 : 0);
