// node tests/test_gate.mjs   The gate must catch every fault in tests/bad-film, in the scene that has it, and nothing in the good scene.
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { spawnSync } from 'node:child_process'; import { fileURLToPath } from 'node:url';
import { factBook, unbacked, untold } from '../video/lib/numbers.mjs';
import { HOME } from '../video/engine/home.js';
const here = path.dirname(fileURLToPath(import.meta.url)), out = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'vcw-gate-')), 'r.json');
const facts = JSON.parse(fs.readFileSync(path.join(here, 'facts-light.json'))), crowd = path.join(path.dirname(out), 'facts.json');
Object.assign(facts.together, { peak: 5, subagents: 4, agents_24h: { n: 17, from: '2026-12-07', to: '2026-12-08' }, squad: { n: 9, date: '2026-12-08' } }); facts.growth.months[0].commits = 873; facts.growth.months[1].commits = 878;    // a user whose agents have sent out subagents
facts.skills.names = ['2048-cache-cleaner', 'session-handoff-at-once', 'the-name-of-this-is-9731-long-and-more']; facts.juggle.names = ['only-one project']; fs.writeFileSync(crowd, JSON.stringify(facts));
fs.mkdirSync(path.join(path.dirname(out), 'data')); fs.writeFileSync(path.join(path.dirname(out), 'data', 'names.json'), JSON.stringify({ hidden: ['tidy-room', 'sam2048', 'garden', 'quiet-one'] }));
const r = spawnSync('node', [path.join(here, '../video/film.mjs'), 'check', '--film', path.join(here, 'bad-film'), '--facts', crowd, '--aspect', process.argv[2] || 'wide', '--report', out], { encoding: 'utf8' });
const [{ fails, warns, names }] = JSON.parse(fs.readFileSync(out, 'utf8')), bad = [];
if (r.status !== 1) bad.push(`exit code is ${r.status}, not 1`);
for (const k of ['number', 'reading', 'edge', 'overlap', 'contrast', 'small', 'privacy-text', 'one-project', 'one-project-zh', 'subagents', 'subagents-zh', 'moment', 'moment-zh', 'hour', 'hour-zh', 'day24', 'day24-zh', 'day24-when', 'month', 'smaller', 'smaller-wrapped', 'name', 'name-faint', 'frozen', 'repeat', 'blank']) if (!fails.some(f => f.rule === ({ month: 'number' }[k] || k.replace(/-(wrapped|zh|when|faint)$/, '')) && f.where.startsWith(k + ' '))) bad.push(`missed: ${k}`);
for (const k of ['outline', 'gradient', 'raised', 'numerals']) if (!fails.some(f => f.rule === 'flat' && f.where.startsWith(`flat-${k} `))) bad.push(`missed: flat-${k}`);
if (!fails.some(f => f.rule === 'smaller' && f.where === 'film')) bad.push('missed: the claim about cached tokens');
for (const k of ['claim', 'missing']) if (!fails.some(f => f.rule === k)) bad.push(`missed: ${k}`);
if (!fails.some(f => /example\.com/.test(f.message))) bad.push('missed: the request to the network');
for (const f of fails) if (f.where.startsWith('good ')) bad.push(`false alarm: ${f.rule}: ${f.message}`);
if (!warns.some(f => f.rule === 'name' && /garden/.test(f.message))) bad.push('missed: a note that "garden" is a name too');
if (names.length !== 4 || !/names on screen: .*2048-cache-cleaner/.test(r.stdout)) bad.push(`the names on screen are not listed: ${names}`);
// the last line of the film is no name of the user's, even if they have a skill that is called like this one
for (const s of [...HOME, HOME.join('')]) if (untold([[s, '']], ['vibe-coding-wrapped', 'almax000']).length) bad.push(`false alarm: ${s}, at the end of the film`);
if (!untold([['my vibe-coding-wrapped', '']], ['vibe-coding-wrapped']).length) bad.push('missed: the same name anywhere else');
// a scene of one's own among stock scenes: it gets everything stock scenes get, and passes
const m = spawnSync('node', [path.join(here, '../video/film.mjs'), 'check', '--film', path.join(here, 'mixed-film'), '--facts', path.join(here, 'facts-light.json'), '--aspect', process.argv[2] || 'wide'], { encoding: 'utf8' });
if (!/no data\/names\.json/.test(m.stdout)) bad.push('missed: a word about the list of names that is not there');
if (m.status !== 0) bad.push(`mixed film: ${m.stdout}${m.stderr}`);
// a month that goes by under a race is on the calendar, wherever else it is in the facts; one before the first day or after the last is not, and neither is any other number
const book = factBook({ window: { since: '2025-11-20', until: '2027-02-03' }, tools: [{ first: '2024-10-02', last: '2027-01-09' }] });
for (const s of ['2025 年 7 月', '2025年7月', 'Jul 2025', 'July 2025', '7月', 'Jul']) if (unbacked(s, book).length) bad.push(`false alarm: ${s} is a month of that time`);
for (const s of ['2024 年 7 月', 'Jul 2028', '7 commits', 'since Jul 2028', '7 月 13 日', '13 月']) if (!unbacked(s, book).length) bad.push(`missed: ${s}`);
console.log(bad.length ? bad.join('\n') : `ok: ${fails.length} faults caught, no false alarm`); process.exit(bad.length ? 1 : 0);
