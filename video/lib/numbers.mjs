// Is every number on screen true? Each one must match a value in facts.json (rounded the way it is written) or a
// claim the film declares: { say: '12 commits a day', is: 'code.commits / code.active_days' }.
import { HOME } from '../engine/home.js';
const UNIT = { k: 1e3, K: 1e3, thousand: 1e3, M: 1e6, million: 1e6, B: 1e9, billion: 1e9, T: 1e12, trillion: 1e12, 千: 1e3, 万: 1e4, 百万: 1e6, 亿: 1e8 };
const NUM = /(\d[\d,]*(?:\.\d+)?)\s?(\+|%|百万|千|万|亿|thousand|million|billion|trillion|[kKMBT](?![A-Za-z]))?(\+)?/g;
const SKIP = new Set(['hod', 'dow', 'score', 'strength', 'turns', 'months', 'weeks']);   // a 24-number curve would make almost any small number "true"

/** a month and nothing else, as the films write it: 2026 年 7 月, 7月, July 2026, Jul. { y, m }, y only if it says so */
const MON = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const monthIn = s => { const z = /^(?:(\d{4}) ?年 ?)?(\d{1,2}) ?月$/.exec(s), e = z ? null : /^([a-z]{3,9})(?: (\d{4}))?$/i.exec(s), m = z ? +z[2] : e ? MON.indexOf(e[1].slice(0, 3).toLowerCase()) + 1 : 0; return m >= 1 && m <= 12 ? { y: +(z ? z[1] : e[2]) || null, m } : null; };

export function factBook(D) {
  const values = [], names = new Set(), at = {};
  const walk = (v, p, key) => {
    if (Array.isArray(v) && SKIP.has(key)) v.forEach((x, i) => { if (!x || typeof x !== 'object') { at[p + '.' + i] = x; return; } for (const k in x) { const q = `${p}.${i}.${k}`, d = /^\d{4}-(\d\d)-(\d\d)$/.exec(x[k]); at[q] = x[k]; if (d) { at[`${q}.month`] = +d[1]; at[`${q}.day`] = +d[2]; } } });   // still there for a claim to name, and so is the month or the day of a date
    if (SKIP.has(key) || p === 'made_at' || /^cache/.test(key)) return;
    if (typeof v === 'number') { values.push(v); at[p] = v; } else if (typeof v === 'string') {
      const d = /^(\d{4})-(\d\d)(?:-(\d\d))?$/.exec(v); if (d) values.push(+d[1], +d[1] % 100, +d[2], ...(d[3] ? [+d[3]] : []));
      else if (/\d/.test(v) && ['name', 'en', 'zh', 'why_en', 'why_zh'].includes(key) && !/^(skills|juggle)\./.test(p)) {
        names.add(v);                                                        // stripped where shown whole; its numbers count too, for when it is wrapped
        for (const m of v.matchAll(NUM)) values.push(+m[1].replace(/,/g, '') * (UNIT[m[2]] || 1));
      }
    } else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) walk(x, p ? p + '.' + k : k, k);
  };
  walk(D, '', '');
  const ym = [D.window?.since, D.window?.until, D.origin?.ym, ...(D.tools || []).flatMap(q => [q?.first, q?.last])].filter(d => /^\d{4}-\d\d/.test(d)).map(d => d.slice(0, 7)).sort();
  return { values, at, time: ym.length ? [ym[0], ym.at(-1)] : null, names: [...names].sort((a, b) => b.length - a.length), agents: (D.agents || []).length };
}
/** the names the user ticked: of skills and of projects. A number in one of them is no figure, and makes no other number true */
export const ticked = D => [...new Set([...(D.skills?.names || []), D.skills?.top?.name, ...(D.juggle?.names || [])].filter(Boolean))].sort((a, b) => b.length - a.length);
/** is this a name, whole or cut to fit, at the end or in the middle? */
const isName = (s, n) => { const [a, b, more] = s.split('…'); return s === n || (b != null && more == null && a.length + b.length >= 4 && s.length <= n.length && n.startsWith(a) && n.endsWith(b)); };
/** the names in a piece of text on screen, and the text without them */
export const namesIn = (s, names) => names.filter(n => isName(s.trim(), n) || s.includes(n));
export const nameless = (s, names) => names.some(n => isName(s.trim(), n)) ? '' : names.reduce((t, n) => t.replaceAll(n, ' '), s);
/** Names nobody said yes to. One that is a word of its own kind (tidy-room, sam2048, tidyRoom) can only be that name; "garden" may be just a word.
 * The address the film ends on is its own, also for somebody who keeps this skill in a repository of theirs */
const OWN = [...HOME, HOME.join('')];
export function untold(texts, hidden) {
  const out = [];
  for (const n of hidden) {
    if (n.length < 3) continue;
    const only = /[\p{L}\p{N}][-_.][\p{L}\p{N}]|\p{L}\d|\d\p{L}|\p{Ll}\p{Lu}/u.test(n), rx = new RegExp(`(?<![\\p{L}\\p{N}_-])${n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}\\p{N}_-])`, 'iu');
    const at = texts.findIndex(([s]) => !OWN.includes(s.trim()) && rx.test(s)); if (at >= 0) out.push({ name: n, sure: only, where: texts[at][1], text: texts[at][0] });
  }
  return out;
}
/** arithmetic on fact paths only: numbers, + - * / ( ), and names such as time.hours or agents.0.hours */
export function evaluate(expr, book) {
  const missing = []; let paths = 0;
  const e = String(expr).replace(/[A-Za-z_][\w]*(?:\.\w+)*/g, p => { paths++; if (typeof book.at[p] !== 'number') { missing.push(p); return '0'; } return `(${book.at[p]})`; });
  if (missing.length) return { error: `${missing.join(', ')} is not a number in facts.json` };
  if (!/^[\d.\s+\-*/()e]+$/.test(e)) return { error: 'only numbers, fact paths and + - * / ( ) are allowed' };
  try { const v = Function(`return (${e})`)(); return Number.isFinite(v) ? { value: v, constant: !paths } : { error: 'does not give a number' }; } catch { return { error: 'is not valid arithmetic' }; }
}
/** numbers in s that nothing backs up */
export function unbacked(s, book, extra = []) {
  // a month that goes by, under a race or over a graph, is on the calendar if it lies in the time these facts are about
  const go = book.time && monthIn(s.trim()), of = y => `${y}-${String(go.m).padStart(2, '0')}`; if (go) { const [a, b] = book.time; for (let y = go.y || +a.slice(0, 4); y <= (go.y || +b.slice(0, 4)); y++) if (of(y) >= a && of(y) <= b) return []; }
  let t = ' ' + s + ' '; for (const n of book.names) t = t.replaceAll(n, ' ').replaceAll(n.toUpperCase(), ' ');
  t = t.replace(/(^|[^\d])([01]?\d|2[0-4]):[0-5]\d(?!\d)/g, '$1 ').replace(/(^|[^\d])([01]?\d|2[0-4]) ?点/g, '$1 ');   // clock times
  if (book.at['together.agents_24h.n']) t = t.replace(/\b(within|inside|in) (any |the same )?24[\s-]hours?\b|24\s?小时(之)?内/gi, ' ');      // the stretch that number was counted over
  const vals = [...book.values, ...extra, book.agents], bad = [];
  for (const m of t.matchAll(NUM)) {
    const raw = m[1].replace(/,/g, ''), dec = (raw.split('.')[1] || '').length, mult = UNIT[m[2]] || 1, n = +raw * mult, tol = 10 ** -dec * mult * (1 - 1e-9), plus = m[2] === '+' || m[3] === '+';
    const ok = vals.some(v => (Math.abs(v - n) < tol) || (m[2] === '%' && Math.abs(v * 100 - n) < tol) || (plus && v >= n && v <= n * 1.6));
    if (!ok) bad.push(m[0].trim());
  }
  return bad;
}
