// The gate. Steps through a film in one format and lists everything that would make it a bad film to receive.
// It cannot tell whether a film is good: that takes looking at the frames.
import { openFilm } from './browser.mjs';
import { factBook, evaluate, unbacked, ticked, namesIn, nameless, untold } from './numbers.mjs';

const STEP = .1, SHOWN = .7, HOLD = .7, SCENERY_PX = 20, MIN_PX = 28, BIG_PX = 90;
const SAFE = { portrait: { top: 220, bottom: 1500, left: 64, right: 1016, railX: 950, railY0: 860 }, wide: { top: 70, bottom: 1000, left: 100, right: 1820, railX: 1820, railY0: 1080 } };
const SIZE = { portrait: [1080, 1920], wide: [1920, 1080] };
export const PRIVACY = /local[- ](data[- ])?only|never left (this|your)|stays? on (this|your) (machine|computer|mac)|not(hing)?( was| is)? uploaded|隐私|(未|没有|不会|从不)上传|(从未|没有|不会)离开(本机|你的电脑)|仅限本机/i;
// a recap is a present: nothing in it argues that a number is smaller than it looks
/** Totals across projects are welcome, "more than one project" among them. A line about one project says nothing to anybody who may not know which one it is. */
export const ONE_PROJECT = /(?<!\b(more than|not just|not only) )\b(1|one|(a|one) single|this|that|the same|(your|the) (main|biggest|largest|busiest|top|favou?rite|longest)) (project|repo(sitory)?|codebase)\b|((?<![\d.,]|(不止|不只|超过|多于)\s?)1|(?<!不止|不只|超过|多于)一|某|这|那|单|同)\s*个\s*(项目|仓库|代码库)|最(大|忙|久|活跃|常用|重要)的?(一个|那个)?\s*(项目|仓库)/i;
export const SMALLER = /\bcach(e|ed|es|ing)\b|\bre-?read(s|ing)?\b|\breheat|\brecycled\b|\bgenerous(ly)?[ -](count|estimat|round|measur)|\b(count|estimat|round|measur)(ed|ing|es)?,? generously\b|缓存|重读|重复读|反复读|宽松(估|计|统)|偏宽|水分/i;
/** Sessions are counted over an hour: the user answered in each of them within it. That is not the same as all of them at one moment. */
export const ONE_MOMENT = /(?=.*(\bsessions?\b|\bconversations?\b|会话|对话))(?=.*(\bat once\b|\bsimultaneous|\b(at|in) (the same|any|one|a)( single| given)? (time|moment|instant|second)\b|同一(时刻|时间|瞬间|刻|秒)|同时(开|跑|进行|运行|在线)))/i;
const AT_ONCE = /\bat once\b|\bat the same (time|moment)\b|\bsimultaneous|\bin parallel\b|同时|同一(时刻|时间|瞬间)|并行/i, AGENTS = /\bagents?\b|智能体|代理|\bAIs?\b/i, SUBS = /\bsub-?agents?\b|子代理/i;
// a reader needs half a second to find a line, then reads three words, or 4.5 Chinese characters, a second
const units = s => (s.match(/[\u3400-\u9fff]/g) || []).length / 1.5 + s.replace(/[\u3000-\u9fff\uff00-\uffef]/g, ' ').split(/\s+/).filter(w => /[\p{L}\p{N}]/u.test(w)).length;
const need = s => .5 + units(s) / 3;
const isNum = s => /^[\d\s,.$%×x+\-:hkKMBT万亿]+$/.test(s), digits = s => s.replace(/\D/g, '');

export async function checkFormat(browser, opt) {
  const { aspect, facts } = opt, fails = [], warns = [], say = (list, rule, where, message) => { if (list.length < 400) list.push({ rule, where, message }); };
  const { page, info, problems, ctx } = await openFilm(browser, opt), [W, H] = SIZE[aspect], S = SAFE[aspect];
  const finish = extra => { for (const p of problems) say(fails, p.kind, 'film', p.message); return ctx.close().then(() => ({ aspect, fails, warns, ...extra })); };
  if (!info) return finish({});
  const { duration, fps, width, height } = info;
  if (width !== W || height !== H) say(fails, 'size', 'film', `is ${width}x${height}; ${aspect} must be ${W}x${H}. Read ?aspect= from the address`);
  if (!(duration > 0) || !(fps > 0)) { say(fails, 'size', 'film', 'ready must resolve to { duration, fps, width, height }'); return finish({}); }
  if (!opt.only && (duration < 20 || duration > 180)) say(fails, 'length', 'film', `runs ${duration.toFixed(0)} s; it must be between 20 and 180 s`);
  else if (!opt.only && duration > (facts.size === 'heavy' ? 160 : 111)) say(warns, 'length', 'film', `runs ${duration.toFixed(0)} s; ${facts.size === 'heavy' ? 'even a very full year is better told within 160 s' : 'under 100 s is more likely to be watched to the end'}`);

  const meta = await page.evaluate(() => ({ sections: window.film.sections, claims: window.film.claims || [], audio: typeof window.film.renderAudio === 'function' }));
  const sections = meta.sections?.length ? meta.sections : [{ id: 'film', t0: 0, t1: duration }], book = factBook(facts), extra = [], mine = ticked(facts);
  const sceneAt = t => sections.find(s => t >= s.t0 && t < s.t1) || sections.at(-1), clock = t => { const s = sceneAt(t); return `${s.id} at ${(t - s.t0).toFixed(1)} s`; };
  for (const c of meta.claims) { if (SMALLER.test(c.say) || /cache/i.test(c.is)) say(fails, 'smaller', 'film', `claim "${c.say}" = ${c.is}: how much was cached or re-read is not a subject for this film`);
    const r = evaluate(c.is, book); if (r.error) say(fails, 'claim', 'film', `claim "${c.say}" = ${c.is}: ${r.error}`); else { extra.push(r.value); if (r.constant) say(warns, 'claim', 'film', `"${c.say}" is a number you chose, not one from the data. Make sure it does not read as a fact about the user`); } }

  // ---- walk the film
  // several pages share the work: frames depend only on their time, so they can be drawn anywhere
  const n = Math.floor(duration / STEP), rows = new Array(n), SPAN = 50; let blank = 0, still = 0, next = 0, broke = null;
  const extra_pages = await Promise.all(Array.from({ length: Math.min(opt.pages || 1, Math.ceil(n / 100)) - 1 }, () => openFilm(browser, opt)));
  const walk = async pg => {
    while (next < n && !broke) {
      const a = next, b = Math.min(n, a + SPAN); next = b;
      try {   // starts one frame early, so that "did it move" has something to compare with
        const part = await pg.evaluate(async ([a, b, step, fps, W, H]) => { const out = []; for (let k = Math.max(0, a - 1); k < b; k++) { const r = await window.__vcwLook(Math.round(k * step * fps), W, H); if (k >= a) out.push(r); } return out; }, [a, b, STEP, fps, W, H]);
        part.forEach((r, k) => { rows[a + k] = r; });
      } catch (e) { broke = [clock(a * STEP), e.message.split('\n').slice(0, 5).join('\n')]; }
    }
  };
  await Promise.all([page, ...extra_pages.map(o => o.page)].map(walk));
  for (const o of extra_pages) { for (const p of o.problems) if (!problems.some(q => q.message === p.message)) problems.push(p); await o.ctx.close(); }
  if (broke) { say(fails, 'error', ...broke); return finish({ duration }); }
  rows.forEach((r, k) => {
    const t = k * STEP; blank = r.range < 5 ? blank + STEP : 0; still = k && r.moved === 0 ? still + STEP : 0;
    if (Math.abs(blank - .8) < STEP / 2 && t > 1 && t < duration - 1.2) say(fails, 'blank', clock(t), 'nothing is on screen for 0.8 s or more');
    if (Math.abs(still - 3) < STEP / 2) say(fails, 'frozen', clock(t - 3), 'the picture does not move for 3 s or more. Keep something alive: camera drift, a blink, light');
  });

  if (!rows.some(r => r.text.length)) say(fails, 'text', 'film', 'the checker saw no words at all. If they are drawn as shapes or in WebGL, report them with note() (docs/FILM.md)');
  // ---- names: the ones the user ticked are listed, the others must not be there, however small or faint
  const drawn = new Map(); rows.forEach((r, k) => { for (const [s, a] of r.text) if (a > .1 && !drawn.has(s)) drawn.set(s, clock(k * STEP)); });
  const names = mine.filter(n => [...drawn.keys()].some(s => namesIn(s, [n]).length));
  for (const u of untold([...drawn].map(([s, at]) => [nameless(s, mine), at]), opt.hidden || [])) say(u.sure ? fails : warns, 'name', u.where, u.sure ? `"${u.text}" shows the name "${u.name}", and the user has not said yes to that. Take it out, or ask them` : `"${u.text}": "${u.name}" is also the name of something of the user's that they have not said yes to. Fine if you only mean the word`);

  // ---- text, scene by scene
  const checks = new Map();
  for (const sec of sections) {
    const items = new Map(), lo = sec.t0 + (sec.t0 > 0 ? .24 : 0), hi = sec.t1 - (sec.t1 < duration - .05 ? .24 : 0);
    for (let k = Math.ceil(lo / STEP); k * STEP < hi && k < rows.length; k++) for (const [s, a, px, x0, y0, x1, y1, edge] of rows[k].text) {
      if (px < SCENERY_PX || a < .5 || !/[\p{L}\p{N}]/u.test(s)) continue;                  // scenery: too small or too faint to be read as a message
      const o = items.get(s) || { s, px, k0: null, run: 0, cur: 0, last: -9, seen: 0, at: new Map(), edges: [] }; items.set(s, o);
      if (a < SHOWN) continue;
      o.k0 ??= k; o.cur = k === o.last + 1 ? o.cur + 1 : 1; o.run = Math.max(o.run, o.cur); o.last = k; o.seen++; o.px = Math.max(o.px, px); o.at.set(k, [x0, y0, x1, y1]); if (edge && px >= BIG_PX) o.edges.push(edge);
    }
    let list = [...items.values()].filter(o => o.k0 != null && o.run * STEP >= HOLD - 1e-9);
    // typed text shows up as growing prefixes, rolling numbers as partial copies: keep the one that stays
    list = list.filter(o => !list.some(p => p !== o && p.s.length > o.s.length && p.s.startsWith(o.s) && Math.abs(p.px - o.px) < 12 && Math.abs((p.at.get(p.k0) || [])[1] - (o.at.get(o.k0) || [])[1]) < 30));
    list = list.filter(o => !(isNum(o.s) && list.some(p => p !== o && isNum(p.s) && Math.abs(p.px - o.px) < 12 && p.seen > o.seen && (digits(p.s).includes(digits(o.s)) || digits(o.s).includes(digits(p.s))))));
    // a count that rests for a moment on its way up: other numbers roll by in the same place before the one that stays
    const row = o => o.at.get(o.last)?.[3], rolls = [...items.values()].filter(o => o.k0 != null && isNum(o.s));
    list = list.filter(o => !(isNum(o.s) && list.some(p => p !== o && isNum(p.s) && p.k0 > o.last && Math.abs(p.px - o.px) < 12 && Math.abs(row(p) - row(o)) < 30 && rolls.filter(q => q.k0 > o.last && q.last < p.k0 && Math.abs(row(q) - row(o)) < 30).length >= 3)));
    list.sort((a, b) => a.k0 - b.k0 || b.px - a.px);
    let free = 0, prev = null;
    // the second row of a wrapped sentence: it came with the row above, in the same size, right below it. The eye is already there
    const goesOn = (a, o) => { const k = Math.max(a?.k0, o.k0), p = a?.at.get(k), b = o.at.get(k); return !!(p && b) && Math.abs(a.k0 - o.k0) <= 1 && Math.abs(a.px - o.px) <= 3 && b[3] - p[3] > .8 * o.px && b[3] - p[3] < 1.8 * o.px && Math.min(p[2], b[2]) > Math.max(p[0], b[0]); };
    // a sentence is judged whole, however it was wrapped
    const whole = []; for (const o of list) { const w = whole.at(-1); if (w && goesOn(w.last, o)) { w.s += (/[\u3400-\u9fff，。]$/.test(w.s) ? '' : ' ') + o.s; w.last = o; } else whole.push({ s: o.s, first: o, last: o }); }
    for (const w of whole) w.s = nameless(w.s, mine);   // what the user calls their things is not for this gate to judge
    for (const w of whole) {
      const where = clock(w.first.k0 * STEP), q = `"${w.s.length > 90 ? w.s.slice(0, 87) + '...' : w.s}"`;
      if (SMALLER.test(w.s)) say(fails, 'smaller', where, `${q} makes a number smaller (cached, re-read, generously counted). Leave it out and say something the user can be proud of`);
      if (ONE_PROJECT.test(w.s)) say(fails, 'one-project', where, `${q} is about a single project, and nobody can be told which. Give a total across all of them, or something about the user and their agents`);
      if (ONE_MOMENT.test(w.s)) say(fails, 'moment', where, `${q} puts the sessions at one moment. They were counted over an hour: say "sessions on the go" with the day and the clock, never "at once"`);
      if (PRIVACY.test(w.s)) say(fails, 'privacy-text', where, `${q}: privacy is settled before the scan, not in the film`);
    }
    // the numbers about working side by side say what was counted: subagents too, or sessions within one hour
    const { peak, subagents, hour, sessions: every, agents_24h: day, squad } = facts.together || {}, has = (s, n) => n != null && (s.match(/\d[\d,]*(\.\d+)?/g) || []).some(x => x.replace(/,/g, '') === String(n)), lines = whole.map(w => w.s), scene = lines.join('  ');
    const wide = [day?.n, squad?.n].find(n => n > (peak || 1) && has(scene, n)), within = /24[\s-]?(h\b|hours?\b|小时)/i.test(scene), other = [facts.agents?.length, subagents, every, squad?.n];
    for (const w of whole) {
      const where = clock(w.first.k0 * STEP), q = `"${w.s.length > 90 ? w.s.slice(0, 87) + '...' : w.s}"`;
      if (subagents > 0 && has(scene, peak) && AT_ONCE.test(w.s) && (AGENTS.test(w.s) || has(w.s, peak)) && !SUBS.test(w.s)) say(fails, 'subagents', where, `${q}: that number counts the subagents too, and the line must say so: "${peak} agents at once, subagents included"`);
      if (wide && !has(scene, peak) && AT_ONCE.test(w.s) && (AGENTS.test(w.s) || SUBS.test(w.s) || has(w.s, wide))) say(fails, 'day24', where, `${q}: those ${wide} did not work at the same moment. ${wide === day?.n ? `They all did something within 24 hours: say that, with "subagents included"` : 'One session sent them out: say that'}. The number of agents at once is ${peak}`);
      else if (wide === day?.n && has(w.s, wide) && AGENTS.test(w.s) && !other.includes(wide) && !has(scene, peak) && (!within || (subagents > 0 && !SUBS.test(scene)))) say(fails, 'day24', where, `${q}: say what was counted: "${wide} agents within 24 hours, subagents included"`);
      if (hour?.sessions > 1 && /\bsessions?\b|会话/i.test(w.s) && !/switch|切换/i.test(w.s) && has(scene, hour.sessions) && !has(scene, every) && (scene.match(/\d{1,2}:\d\d|\d{1,2}\s?[ap]\.?m\b|\d{1,2}\s?点/gi) || []).length < 2) say(fails, 'hour', where, `${q}: ${hour.sessions} sessions were kept going within one hour. Say which: the day, and from ${hour.from} to ${hour.to}`);
    }
    for (const o of list) {
      const t = o.k0 * STEP, where = clock(t), q = `"${o.s.length > 60 ? o.s.slice(0, 57) + '...' : o.s}"`;
      const fin = Math.max(t, free) + need(o.s) - (goesOn(prev, o) ? .5 : 0), gone = (o.last + 1) * STEP, slack = gone - fin; free = fin; prev = o;
      if (slack < -.05) say(fails, 'reading', where, `${q} is up for ${(gone - t).toFixed(1)} s but needs ${(fin - t).toFixed(1)} s${fin - t > need(o.s) + .3 ? ' (it waits for the lines before it)' : ''}. Hold it ${(-slack).toFixed(1)} s longer, cut words, or show less at once`);
      if (o.px < MIN_PX) say(fails, 'small', where, `${q} is ${o.px} px tall; words need ${MIN_PX} px or more`);
      const out = [...o.at.values()].filter(([x0, y0, x1, y1]) => x0 < S.left - 6 || x1 > S.right + 6 || y0 < S.top - 6 || y1 > S.bottom + 6 || (y1 > S.railY0 && y0 < S.bottom && x1 > S.railX + 6));
      if (out.length * STEP >= HOLD) { const b = out[Math.floor(out.length / 2)]; say(fails, 'edge', where, `${q} reaches outside the safe area (box ${b.join(', ')}). Keep words inside SAFE: x ${S.left}-${S.right}, y ${S.top}-${S.bottom}${aspect === 'portrait' ? `, and x under ${S.railX} below y ${S.railY0}` : ''}`); }
      const bad = unbacked(nameless(o.s, mine), book, extra); if (bad.length) say(fails, 'number', where, `${q}: ${bad.join(', ')} is not in facts.json. Use the real value, or declare how it is worked out in claims`);
      if (/\d/.test(o.s) && o.edges.length * STEP >= .3) say(fails, 'flat', where, `${q} has ${o.edges[0]}. Big numbers are flat: no raised side, shine, gradient or outline. A shadow is the same number once more, moved, filled plain, as a checkerboard or as dots. If it is hard to read, darken what is behind it with dim()`);
      const ks = [...o.at.keys()], mid = ks[Math.floor(ks.length * .6)]; if (!checks.has(mid)) checks.set(mid, []); checks.get(mid).push({ box: o.at.get(mid), q, where });
    }
    // two lines printed over each other
    const hit = new Map();
    for (let k = Math.ceil(lo / STEP); k * STEP < hi && k < rows.length; k++) {
      const v = list.filter(o => o.at.has(k));
      for (let i = 0; i < v.length; i++) for (let j = i + 1; j < v.length; j++) {
        const a = v[i].at.get(k), b = v[j].at.get(k), ow = Math.min(a[2], b[2]) - Math.max(a[0], b[0]), oh = Math.min(a[3], b[3]) - Math.max(a[1], b[1]);
        if (ow > .1 * Math.min(a[2] - a[0], b[2] - b[0]) && oh > .15 * Math.min(a[3] - a[1], b[3] - b[1])) { const key = v[i].s + '\n' + v[j].s, h = hit.get(key) || { n: 0, k }; h.n++; hit.set(key, h); }
      }
    }
    for (const [key, h] of hit) if (h.n * STEP >= .5) { const [a, b] = key.split('\n'); say(fails, 'overlap', clock(h.k * STEP), `"${a.slice(0, 40)}" and "${b.slice(0, 40)}" are printed over each other`); }
  }
  for (const [k, list] of checks) {
    const got = await page.evaluate(([i, b]) => window.__vcwContrast(i, b), [Math.round(k * STEP * fps), list.map(o => o.box)]);
    got.forEach((c, i) => { if (c < 2) say(fails, 'contrast', list[i].where, `${list[i].q} can hardly be seen (contrast ${c.toFixed(1)}): it is covered, or too close to its background`); else if (c < 3) say(warns, 'contrast', list[i].where, `${list[i].q} is faint (contrast ${c.toFixed(1)})`); });
  }

  // ---- same frame, same picture, whatever was drawn before it
  for (const sec of [...sections].reverse()) {                      // one frame in every scene, last scene first
    const k = Math.min(n - 1, Math.floor((sec.t0 + sec.t1) / 2 / STEP)), again = await page.evaluate(([i, W, H]) => window.__vcwLook(i, W, H), [Math.round(k * STEP * fps), W, H]);
    if (again.sum.filter((v, i) => Math.abs(v - rows[k].sum[i]) > 4).length > 2) { say(fails, 'repeat', clock(k * STEP), 'drawing this frame twice gives two different pictures. A frame may depend only on its time: no Math.random, Date or remembered state (use hash)'); }
  }
  // ---- sound
  let audio = null;
  if (!meta.audio) say(warns, 'sound', 'film', 'has no renderAudio: the video will be silent');
  else if (opt.audio !== false) {
    const r = await page.evaluate(async () => { const b = await window.film.renderAudio(); if (!b) return null; const s = atob(b), u = Uint8Array.from(s, c => c.charCodeAt(0)), a = await new OfflineAudioContext(2, 48000, 48000).decodeAudioData(u.buffer), d = a.getChannelData(0); let e = 0, pk = 0, quiet = 0, gap = 0; const win = 4800; for (let i = 0; i < d.length; i += win) { let q = 0; for (let j = i; j < Math.min(d.length, i + win); j++) { q += d[j] * d[j]; pk = Math.max(pk, Math.abs(d[j])); } e += q; quiet = q / win < 1e-7 ? quiet + .1 : 0; gap = Math.max(gap, quiet); } return { len: a.duration, rms: Math.sqrt(e / d.length), pk, gap }; }).catch(e => ({ error: e.message }));
    audio = r;
    if (!r || r.error) say(fails, 'sound', 'film', `renderAudio failed: ${r?.error?.split('\n')[0] || 'returned nothing'}`);
    else { if (Math.abs(r.len - duration) > .3) say(fails, 'sound', 'film', `the soundtrack runs ${r.len.toFixed(1)} s, the picture ${duration.toFixed(1)} s`); if (r.rms < .004) say(fails, 'sound', 'film', 'the soundtrack is silent'); if (r.pk > .999) say(warns, 'sound', 'film', 'the soundtrack clips'); if (r.gap > 3) say(warns, 'sound', 'film', `${r.gap.toFixed(0)} s of silence in a row`); }
  }
  return finish({ duration, sections, audio, names, unused: opt.only ? [] : mine.filter(n => !names.includes(n)) });
}
export function printReport(r) {
  console.log(`\n${r.aspect}: ${r.fails.length ? `${r.fails.length} to fix` : 'passed'}${r.warns.length ? `, ${r.warns.length} to consider` : ''}${r.duration ? `  (${r.duration.toFixed(0)} s: ${r.sections?.map(s => `${s.id} ${(s.t1 - s.t0).toFixed(0)}`).join(', ')})` : ''}`);
  for (const [mark, list] of [['FIX ', r.fails], ['note', r.warns]]) for (const f of list) console.log(`  ${mark} [${f.rule}] ${f.where}: ${f.message}`);
  if (r.unused?.length) console.log(`  ticked, but not on screen: ${r.unused.join(', ')}. The user should know`);
  if (r.names?.length) console.log(`  names on screen: ${r.names.join(', ')}. Read them out to the user before you render`);
}
