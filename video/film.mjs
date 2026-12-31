#!/usr/bin/env node
const HELP = `Look at, check and render a recap film.

  node film.mjs doctor                                      is everything needed installed?
  node film.mjs sheet  --facts F --out sheet.png            one picture with frames from the whole film
  node film.mjs still  --facts F --at 3,7.5 --out DIR       full-size frames at these seconds
  node film.mjs check  --facts F                            the gate, both formats; exit 1 if anything must be fixed
  node film.mjs render --facts F --out DIR                  check, then write the videos; nothing is written if the check fails

  --film fair     the fair: one long shot of up to thirteen acts, a minute to a minute and a half. In both languages and formats
  --film stock    the film for everybody else: it leaves out what these facts say nothing about, in both languages and formats
  --film DIR      your own film (DIR/film.js, or DIR/index.html)
                  Without --film: the fair if it can be told with these facts, --lang and --aspect, otherwise the stock film. It says which, and why
  --lang en|zh    --aspect portrait|wide (default for check and render: both; for sheet and still: portrait; for the fair: wide)
  --only a,b      only these scenes, for work on one scene (sheet, still, check)
  --acts a,b      the fair with these acts only, by the names in docs/FILM.md; the beginning and the end are always there
  --every 2       seconds between frames in a sheet          --report FILE   the check result as JSON
  --workers N     pages drawing at once (default: up to 4)   --crf N   smaller N, better picture and larger file (default 22)
  --draft         render without the gate; files are named draft-*. For looking, never for handing over.
  --cover 78.1    render also writes a picture for the cover, one frame of the film: this second of it. Without it, the one the film suggests, if it does
  --invite        the film ends with the address of this skill       --no-invite   without it: the fair then ends with the title the user has earned
                  render wants one of the two, and --lang and --aspect: they are the user's to choose (not with --draft or a film of your own)
`;
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn, spawnSync } from 'node:child_process';
import { launch, openFilm, findChrome, die, OWN, VIDEO } from './lib/browser.mjs';
import { checkFormat, printReport } from './lib/check.mjs';
import fair from './fair/about.js';

// an error thrown while a film is drawn: the message and where it happened, without this program's own stack
process.on('uncaughtException', e => die(`[error] ${String(e?.message || e).replace(/^page\.evaluate: /, '').split('\n').filter(l => !/^\s*at .*(evaluate|UtilityScript|<anonymous>:\d)/.test(l)).slice(0, 6).join('\n')}`, 1));

const [cmd, ...rest] = process.argv.slice(2), a = {}, FLAGS = ['facts', 'film', 'out', 'lang', 'aspect', 'only', 'acts', 'every', 'at', 'report', 'draft', 'workers', 'crf', 'cover', 'invite', 'no-invite'];
for (let i = 0; i < rest.length; i++) { const k = rest[i].replace(/^--/, ''); if (!rest[i].startsWith('--') || !FLAGS.includes(k)) die(`unknown option ${rest[i]}\n\n${HELP}`); a[k] = rest[i + 1] && !rest[i + 1].startsWith('--') ? rest[++i] : true; }
if (!['doctor', 'sheet', 'still', 'check', 'render'].includes(cmd)) die(HELP, cmd && cmd !== 'help' && cmd !== '--help' ? 2 : 0);

if (cmd === 'doctor') {
  const ff = spawnSync('ffmpeg', ['-hide_banner', '-encoders'], { encoding: 'utf8' }), chrome = findChrome(); let pw = true; try { await import('playwright-core'); } catch { pw = false; }
  const rows = [['node 20 or later', +process.versions.node.split('.')[0] >= 20, `this is ${process.version}`], ['playwright-core', pw, `cd "${VIDEO}" && pnpm install   (or npm install)`], ['Chrome or Chromium', !!chrome, 'install one, or set VCW_CHROME to its executable'], ['python 3.10 or later', spawnSync('python3', ['-c', 'import sys; sys.exit(sys.version_info < (3, 10))']).status === 0, 'install Python, or run the scripts with another python3'], ['ffmpeg with libx264', ff.status === 0 && /libx264/.test(ff.stdout), 'install ffmpeg with your package manager'], ['ffprobe', spawnSync('ffprobe', ['-version']).status === 0, 'comes with ffmpeg']];
  if (pw && chrome) { let err = null; try { const b = await launch(); await b.close(); } catch (e) { err = e.message.split('\n')[0]; } rows.push(['Chrome starts', !err, `${err}. In a sandbox, allow this command to start Chrome`]); }
  for (const [name, ok, fix] of rows) console.log(`${ok ? 'ok     ' : 'MISSING'} ${name}${ok ? '' : ': ' + fix}`);
  process.exit(rows.every(r => r[1]) ? 0 : 1);
}

if (typeof a.facts !== 'string') die('--facts facts.json is required (scripts/vcw/run.py writes it)');
let facts; try { facts = JSON.parse(fs.readFileSync(a.facts, 'utf8')); } catch (e) { die(`cannot read ${a.facts}: ${e.message}`); }
for (const k of Object.keys(facts.tokens || {})) if (/^cache/.test(k)) delete facts.tokens[k];   // written by an early version: not for films
if (facts.schema === 'vcw.facts/1') die(`${a.facts} was counted by an earlier version of this skill. Give the whole command it was counted with once more, with --skip-collect: nothing is read from the logs again`);
if (facts.schema !== 'vcw.facts/2') die(`${a.facts} is not a facts.json (schema ${facts.schema || 'missing'})`);
let film = !a.film ? null : OWN.includes(a.film) ? a.film : path.resolve(String(a.film)); const lang = a.lang || 'en';
if (film && !OWN.includes(film) && !['film.js', 'index.html'].some(f => fs.existsSync(path.join(film, f)))) die(`${film} has neither film.js nor index.html`);
if (!['en', 'zh'].includes(lang)) die('--lang must be en or zh');
if (a.aspect && !['portrait', 'wide', 'both'].includes(a.aspect)) die('--aspect must be portrait, wide or both');
const asked = a.aspect && a.aspect !== 'both' ? [a.aspect] : ['check', 'render'].includes(cmd) || a.aspect === 'both' ? ['portrait', 'wide'] : ['portrait'];
const short = `the fair is there in ${fair.aspects.join(', ')} only`, fits = fair.langs.includes(lang) && (!a.aspect || asked.every(x => fair.aspects.includes(x)));
if (film === 'fair' && !fits) die(`${short}, so far: --aspect ${fair.aspects[0]}. Everything else is told by --film stock`);
let hidden = null; try { hidden = JSON.parse(fs.readFileSync(path.join(path.dirname(path.resolve(a.facts)), 'data', 'names.json'), 'utf8')).hidden || []; } catch { /* no list: said below */ }   // for the gate alone: a film never gets to see it
const acts = a.acts && String(a.acts), odd = acts?.split(',').filter(k => !fair.names.includes(k)); if (odd?.length) die(`--acts: there is no ${odd.join(', ')}. There are ${fair.names.join(', ')}`);
if (a.invite && a['no-invite']) die('--invite and --no-invite cannot both be the answer');
if (cmd === 'render' && !a.draft && (!film || OWN.includes(film))) { const open = [[a.lang, 'in which language?  --lang en or zh'], [a.aspect, 'landscape, portrait or both?  --aspect wide, portrait or both'], [a.invite || a['no-invite'], 'shall it end with the address of this skill?  --invite or --no-invite']].filter(q => !q[0]).map(q => `  ${q[1]}`); if (open.length) die(`Nothing was rendered. The user has not chosen yet:\n${open.join('\n')}\nAsk them, wait for the answer, and run it again with the option for it. Do not choose for them.`); }
// a film of another period has another name, so that one does not write over the other: recap-portrait-zh, recap-2026-portrait-zh, recap-2026-03-01_2026-04-30-portrait-zh
const { kind, since, until } = facts.window || {}, period = kind === 'year' ? `${since.slice(0, 4)}-` : kind === 'custom' ? `${since}_${until}-` : '';
const b64 = u => Buffer.from(u.slice(u.indexOf(',') + 1), 'base64'), browser = await launch();
if (!film || film === 'fair') {           // can it be told with these facts?
  const say = (id, n) => `${id} (${fair.tells[id]}${n == null ? '' : `: ${n.toLocaleString('en-US', { maximumFractionDigits: 1 })}`})`, of = (o, k) => (o.info?.[k] || []).map(q => (q.id ? say(q.id, q.n) : say(q))).join(', '); let why = short, lines = [];
  if (fits) { const o = await openFilm(browser, { facts, film: 'fair', aspect: fair.aspects[0], lang, acts }); why = o.info ? o.info.unfit && `${o.info.unfit}. These facts have too little for: ${of(o, 'missing')}` : o.problems[0]?.message.split('\n')[0]; lines = [['in it, the strongest first', 'told'], ['left out for these, and to be had with --acts', 'spare'], ['too little for', 'missing']].map(([what, k]) => [what, of(o, k)]).filter(q => q[1]).map(q => `  ${q[0]}: ${q[1]}`); await o.ctx.close(); }
  if (film && why && !a.draft && ['check', 'render'].includes(cmd)) { await browser.close(); die(`The fair cannot be told: ${why}. Use --film stock`, 1); }
  console.error(why ? (film ? `careful: ${why}` : `film: stock, not the fair: ${why}`) : ['film: fair', ...lines].join('\n')); film ||= why ? 'stock' : 'fair';
}
const aspects = film === 'fair' && !a.aspect ? [fair.aspects[0]] : asked, base = { facts, film, lang, only: typeof a.only === 'string' ? a.only : undefined, acts, invite: !a['no-invite'] };
const opened = async aspect => { const o = await openFilm(browser, { ...base, aspect }); if (!o.info) { for (const p of o.problems) console.error(`[${p.kind}] ${p.message}`); await browser.close(); process.exit(1); } return o; };
const gripes = o => { for (const p of o.problems) console.error(`[${p.kind}] ${p.message}`); };

if (cmd === 'sheet' || cmd === 'still') for (const aspect of aspects) {
  const o = await opened(aspect), { duration, fps, width, height } = o.info, sections = await o.page.evaluate(() => window.film.sections || []);
  if (cmd === 'still') {
    const dir = path.resolve(a.out || '.'); fs.mkdirSync(dir, { recursive: true });
    for (const s of String(a.at || '1').split(',').map(Number)) { if (!(s >= 0 && s < duration)) die(`--at ${s}: the film runs ${duration} s`); const f = path.join(dir, `${aspect}-${s.toFixed(2).padStart(6, '0')}.png`); fs.writeFileSync(f, b64(await o.page.evaluate(i => window.film.frame(i, 'image/png'), Math.round(s * fps)))); console.log(f); }
  } else {
    const every = +a.every || Math.max(1, Math.ceil(duration / 36)), times = []; for (let t = every / 2; t < duration; t += every) times.push(t);
    const url = await o.page.evaluate(async ([times, fps, W, H, sections]) => {
      const cols = W > H ? 4 : 8, w = W > H ? 480 : 240, h = Math.round(w * H / W), c = document.createElement('canvas'); c.width = cols * (w + 6); c.height = Math.ceil(times.length / cols) * (h + 26); const g = c.getContext('2d'); g.fillStyle = '#222'; g.fillRect(0, 0, c.width, c.height); g.imageSmoothingQuality = 'high';
      for (const [k, t] of times.entries()) { const im = new Image(); im.src = await window.film.frame(Math.round(t * fps), 'image/jpeg'); await im.decode(); const x = k % cols * (w + 6), y = Math.floor(k / cols) * (h + 26); g.drawImage(im, x, y + 22, w, h); g.fillStyle = '#fff'; g.font = '15px monospace'; const s = sections.find(s => t >= s.t0 && t < s.t1); g.fillText(`${t.toFixed(1)}s ${s ? s.id + ' +' + (t - s.t0).toFixed(1) : ''}`, x + 4, y + 16); }
      return c.toDataURL('image/png');
    }, [times, fps, width, height, sections]);
    let f = path.resolve(a.out || 'sheet.png'); if (aspects.length > 1) f = f.replace(/\.png$/, `-${aspect}.png`); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, b64(url)); console.log(`${f}  (${duration.toFixed(0)} s: ${sections.map(s => `${s.id} ${(s.t1 - s.t0).toFixed(0)}`).join(', ')})`);
  }
  gripes(o); await o.ctx.close();
}

if (cmd === 'check' || cmd === 'render') {
  let bad = false;
  if (!a.draft) {
    // the same film, data and tools give the same answer: reuse it, so rendering right after a check costs nothing
    const h = crypto.createHash('sha256').update(JSON.stringify([facts, film, lang, aspects, base.only || '', base.acts || '', base.invite, hidden])), eat = d => { for (const f of fs.readdirSync(d, { withFileTypes: true }).sort((x, y) => (x.name < y.name ? -1 : 1))) { if (f.name === 'node_modules') continue; const p = path.join(d, f.name); if (f.isDirectory()) eat(p); else if (f.isFile()) h.update(f.name).update(fs.readFileSync(p)); } };
    for (const d of ['engine', 'lib', ...OWN].map(d => path.join(VIDEO, d)).concat(OWN.includes(film) ? [] : film)) eat(d);
    const memo = path.join(hidden ? path.join(path.dirname(path.resolve(a.facts)), 'data') : os.tmpdir(), `check-${h.digest('hex').slice(0, 24)}.json`); let reports;
    if (cmd === 'render' && fs.existsSync(memo)) reports = JSON.parse(fs.readFileSync(memo, 'utf8'));
    else { console.error('checking ...'); reports = await Promise.all(aspects.map(aspect => checkFormat(browser, { ...base, hidden: hidden || [], aspect, pages: +a.workers || Math.max(1, Math.min(4, Math.floor(os.cpus().length / 2 / aspects.length))) }))); fs.writeFileSync(memo, JSON.stringify(reports)); }
    reports.forEach(printReport); if (!hidden) console.log('\nThere is no data/names.json next to the facts, so nobody has looked for names the user did not agree to. Use the facts.json that run.py wrote, where it wrote it.'); if (typeof a.report === 'string') fs.writeFileSync(a.report, JSON.stringify(reports, null, 1)); bad = reports.some(r => r.fails.length);
    console.log(bad ? '\nNOT PASSED. Fix the lines marked FIX and run it again.' : '\nPASSED. Now look at it: node film.mjs sheet ... The gate cannot see whether a film is any good.');
  }
  if (cmd === 'render' && !bad) for (const aspect of aspects) await render(aspect);
  await browser.close(); process.exit(bad ? 1 : 0);
}
await browser.close();

async function render(aspect) {
  if (spawnSync('ffmpeg', ['-version']).status !== 0) die('ffmpeg is not installed');
  const dir = path.resolve(typeof a.out === 'string' ? a.out : '.'), out = path.join(dir, `${a.draft ? 'draft' : 'recap'}-${period}${aspect}-${lang}.mp4`), tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'vcw-render-')); fs.mkdirSync(dir, { recursive: true }); process.on('exit', () => fs.rmSync(tmp, { recursive: true, force: true }));
  const first = await opened(aspect), { fps, duration, width, height } = first.info, total = Math.round(duration * fps), n = Math.max(1, Math.min(+a.workers || Math.max(1, Math.min(4, Math.floor(os.cpus().length / 2))), Math.ceil(total / 60))), per = Math.ceil(total / n), t0 = Date.now(); let done = 0;
  const wavData = await first.page.evaluate(() => (window.film.renderAudio ? window.film.renderAudio() : null)), wav = wavData && path.join(tmp, 'a.wav'); if (wav) fs.writeFileSync(wav, Buffer.from(wavData, 'base64'));
  const at = a.cover ? +a.cover : first.info.poster, cover = at == null ? null : path.join(dir, `${a.draft ? 'draft-' : ''}cover-${period}${aspect}-${lang}.png`); if (cover && !(at >= 0 && at < duration)) die(`--cover ${a.cover}: a second of the film, which runs ${duration} s`);
  if (cover) fs.writeFileSync(cover, b64(await first.page.evaluate(i => window.film.frame(i, 'image/png'), Math.round(at * fps))));
  const tick = setInterval(() => console.error(`${aspect}: ${done} of ${total} frames, about ${Math.round((total - done) / (done / (Date.now() - t0) || 1) / 1000)} s left`), 10000);
  const segment = async (k, page) => {
    const seg = path.join(tmp, `s${k}.mp4`), ff = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-c:v', 'mjpeg', '-framerate', String(fps), '-i', '-', '-vf', 'scale=in_range=pc:out_range=tv:in_color_matrix=bt601:out_color_matrix=bt709,format=yuv420p,setparams=color_primaries=bt709:color_trc=bt709:colorspace=bt709', '-threads', '2', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', String(a.crf || 22), '-maxrate', '8M', '-bufsize', '16M', '-color_range', 'tv', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', seg], { stdio: ['pipe', 'inherit', 'inherit'] });
    const closed = new Promise((ok, no) => ff.on('close', c => (c === 0 ? ok() : no(new Error('ffmpeg stopped with ' + c)))));
    for (let i = k * per; i < Math.min(total, (k + 1) * per); i++) { const url = await page.evaluate(i => window.film.frame(i), i); if (!ff.stdin.write(b64(url))) await new Promise(r => ff.stdin.once('drain', r)); done++; }
    ff.stdin.end(); await closed; return seg;
  };
  const films = [first]; for (let k = 1; k < n; k++) films.push(await opened(aspect));
  const segs = await Promise.all(films.map((f, k) => segment(k, f.page))); clearInterval(tick); await Promise.all(films.map(f => f.ctx.close()));
  fs.writeFileSync(path.join(tmp, 'l.txt'), segs.map(s => `file '${s}'`).join('\n'));
  const mux = spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', path.join(tmp, 'l.txt'), ...(wav ? ['-i', wav, '-ar', '48000', '-c:a', 'aac', '-b:a', '256k'] : []), '-c:v', 'copy', '-t', String(duration), '-movflags', '+faststart', out], { stdio: 'inherit' }); fs.rmSync(tmp, { recursive: true, force: true });
  const p = spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_type,width,height:format=duration', '-of', 'json', out], { encoding: 'utf8' }), got = mux.status === 0 && p.status === 0 && JSON.parse(p.stdout), v = got && got.streams.find(s => s.codec_type === 'video');
  if (!v || v.width !== width || v.height !== height || Math.abs(got.format.duration - duration) > .2 || (wav && !got.streams.some(s => s.codec_type === 'audio'))) die(`${out} did not come out right (${p.stdout || p.stderr})`, 1);
  console.log(`${out}  ${width}x${height}, ${duration.toFixed(0)} s, ${(fs.statSync(out).size / 1e6).toFixed(0)} MB, took ${Math.round((Date.now() - t0) / 1000)} s`);
  if (cover) console.log(`${cover}  the cover: the film at ${at.toFixed(1)} s`);
}
