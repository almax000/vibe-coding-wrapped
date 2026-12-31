// node tests/test_bodies.mjs [name ...]   Every body in engine/bodies.js is as high and as wide as it says and has a face for every state, and with
// it every stock scene passes the gate in both formats: for much data with names, and for little. (The stock body has the other tests.)
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { spawn } from 'node:child_process'; import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url)), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vcw-bodies-')), read = n => JSON.parse(fs.readFileSync(path.join(here, `facts-${n}.json`)));
const names = /export const bodies = \{([^}]*)\}/.exec(fs.readFileSync(path.join(here, '../video/engine/bodies.js'), 'utf8'))[1].split(',').map(s => s.split(':')[0].trim()).filter(Boolean);
const much = read('much'), light = read('light'); much.juggle.names = ['moonbase', 'Garden Planner', 'recipe-box-with-a-long-name', '菜谱盒子']; much.skills.names = ['release-notes', 'second-look', 'sam2048', '整理房间'];
const films = [['tent', 'zh', much, ['bigtop', 'cast', 'highwire', 'plates', 'parade', 'trapeze', 'popcorn', 'striker', 'feats', 'trunk', 'marquee', 'lightsout']], ['rest', 'en', much, ['juggle', 'pyramid', 'together', 'code', 'tokens', 'rings', 'title', 'outro']], ['little', 'zh', light, undefined]];
let bad = 0;
const run = ([body, [name, lang, facts, scenes]]) => new Promise(done => {
  const f = path.join(dir, `${body}-${name}.json`), out = f.replace('.json', '-report.json'); fs.writeFileSync(f, JSON.stringify({ ...facts, test: { body, scenes } }));
  const p = spawn('node', [path.join(here, '../video/film.mjs'), 'check', '--film', path.join(here, 'bodies-film'), '--facts', f, '--lang', lang, '--report', out], { stdio: ['ignore', 'ignore', 'pipe'] }); let err = ''; p.stderr.on('data', d => { err += d; });
  p.on('close', code => {
    const r = fs.existsSync(out) ? JSON.parse(fs.readFileSync(out)) : []; if (r.length !== 2) { bad++; console.log(`${body} ${name}: no report (exit ${code}) ${err.slice(0, 300)}`); }
    for (const a of r) { bad += a.fails.length; console.log(`${body} ${name} ${a.aspect}: ${a.sections?.length || 0} scenes, ${a.fails.length} to fix`); for (const x of a.fails) console.log(`  ${x.where} ${x.rule}: ${x.message.split('\n')[0]}`); }
    done();
  });
});
const asked = process.argv.slice(2), odd = asked.filter(n => !names.includes(n)); if (odd.length) { console.log(`no body called ${odd}; there are ${names}`); process.exit(1); }
const jobs = (asked.length ? asked : names).flatMap(b => films.filter(f => b !== 'pane' || f[0] === 'little').map(f => [b, f])); await Promise.all([0, 1].map(async () => { while (jobs.length) await run(jobs.shift()); }));
fs.rmSync(dir, { recursive: true }); console.log(bad ? `${bad} wrong` : `all ${names.length} bodies fit`); process.exit(bad ? 1 : 0);
