// One bar count runs through the whole film: cuts on the first or third beat, chords only where a bar, a scene or a drop
// begins, the drums on their beats, every note in the film's scale, and a scene's own run of sounds, one after another at
// an even distance, at a distance that belongs to the beat. No sound is rendered. Without FILM: the circus and every other scene.
//   node tests/test_score.mjs FACTS.json [FILM]
import fs from 'node:fs';
import { launch, openFilm } from '../video/lib/browser.mjs';
const facts = JSON.parse(fs.readFileSync(process.argv[2] || new URL('facts-light.json', import.meta.url))), browser = await launch(); let bad = 0;
await Promise.all([['portrait', 'en'], ['wide', 'zh']].map(async ([aspect, lang]) => {
  const { page, problems, ctx } = await openFilm(browser, { facts, film: process.argv[3], aspect, lang }); if (problems.length) { console.log(problems); process.exit(1); }
  for (const all of process.argv[3] ? [false] : [false, true]) { const r = await page.evaluate(async ([src, all]) => {
    const { Stage, makeContext } = await import('/engine/stage.js'), D = window.__FACTS__, lib = await import('/stock/index.js'), film = all ? ctx => lib.stockFilm(ctx, { order: Object.keys(lib.scenes) }) : (await import(src)).default, st = new Stage(typeof film === 'function' ? await film(makeContext(D)) : film, D, document.createElement('canvas'));
    const { Studio } = await import('/engine/audio.js'), { buildScore } = await import('/engine/score.js'), out = []; let own = false, at = '';
    const log = [], on = (t, step) => Math.abs(t / step - Math.round(t / step)) < 1e-3, S = st.scenes;
    for (const k of ['kick', 'clap', 'snare', 'crash', 'impact', 'pad', 'pluck', 'pop', 'bell', 'lead', 'bass', 'tick', 'stamp', 'flip']) { const f = Studio.prototype[k]; Studio.prototype[k] = function (t, m, ...a) { log.push([k, t, m, own, at]); return f.call(this, t, m, ...a); }; }
    let n = 0;
    for (const opt of [{}, { key: 3, minor: false }, { key: -4, minor: true, lead: 'bell' }]) {
      log.length = 0; own = false;
      const scenes = S.map(x => ({ ...x, sfx: (s, t0) => { own = true; at = x.id; x.sfx?.(s, t0); own = false; } })); await buildScore(D, st.duration, scenes, opt); n += log.length;
      const drops = S.flatMap(x => (x.cues || []).filter(c => c.kind === 'drop').map(c => Math.round((x.t0 + c.at) * 2) / 2)), root = (45 + (opt.key || 0)) % 12, scale = opt.minor === false ? [0, 2, 4, 7, 9] : [0, 3, 5, 7, 10];
      for (const s of S) if (!on(s.t0, 1)) out.push(`${s.id} starts at ${s.t0}, on the second or fourth beat`);
      const runs = {}; for (const [k, t, , mine, id] of log) if (mine) (runs[id + ' ' + k] ||= []).push(t);
      for (const [name, ts] of Object.entries(runs)) {   // four or more in a row, evenly spaced, slow enough to be heard as a rhythm
        const u = [...new Set(ts.map(t => t.toFixed(4)))].map(Number).sort((a, b) => a - b);
        for (let i = 0, j; i < u.length - 1; i = j) { const d = u[i + 1] - u[i]; j = i + 1; while (j < u.length - 1 && Math.abs(u[j + 1] - u[j] - d) < .004) j++; if (j - i >= 3 && d > .1 && d < 1.1 && (!on(d, .125) || Math.abs(u[i] / .125 - Math.round(u[i] / .125)) > .25)) out.push(`${name}: ${j - i + 1} sounds ${d.toFixed(3)} s apart from ${u[i].toFixed(2)} s, beside the beat`); }
      }
      for (const [k, t, m, mine] of log) {
        const w = `${k} at ${t.toFixed(3)}${mine ? ' (scene)' : ''}`;
        if (k === 'pad' && !mine && !on(t, 2) && !S.some(s => Math.abs(s.t0 - t) < 1e-3) && !drops.some(d => Math.abs(d - t) < 1e-3 || Math.abs(d - 4 - t) < 1e-3)) out.push(`${w}: a chord in the middle of a bar`);
        if (k === 'clap' && !mine && !on(t - .5, 1)) out.push(`${w}: not on beat two or four`);
        if (k === 'kick' && !mine && !on(t, .5)) out.push(`${w}: off the beat`);
        if (['kick', 'clap', 'snare', 'crash', 'impact'].includes(k) && !on(t, .125)) out.push(`${w}: between the sixteenths`);
        if (mine && ['pluck', 'pop', 'bell', 'lead', 'bass'].includes(k) && !scale.includes((((m - root) % 12) + 12) % 12)) out.push(`${w}: note ${m} is not in the scale`);
      }
    }
    return { n, out, s: S.length };
  }, [process.argv[3] ? '/film/film.js' : '/stock/film.js', all]);
  console.log(`${aspect} ${lang}${all ? ' (every scene)' : ''}: ${r.s} scenes, ${r.n} sounds, ${r.out.length} out of step`); for (const o of r.out.slice(0, 12)) console.log('  ' + o); bad += r.out.length; }
  await ctx.close();
}));
await browser.close(); process.exit(bad ? 1 : 0);
