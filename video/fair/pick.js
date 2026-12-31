// Which acts a film has. Everybody has the beginning, the popcorn, the one day, the name and the end; what else there is depends on what this person can be proud of.
// Every other act stands for one figure. From a certain size on it is a highlight, and the further beyond that, the stronger. The strongest are in the film. Whoever has few highlights gets the best of the rest as well: as much as there is.
// Nothing here looks at who somebody is, and nothing on the screen says what was left out. film.mjs tells whoever makes the film, and --acts puts the user's own choice in its place.

// What Git calls a language is often a format, a style sheet or a page. These are none that anybody programs in
const NONE = /^(html|x?css|s[ac]ss|less|stylus|wx[ms]l|wxss|vue|svelte|astro|markdown|mdx|json\w*|ya?ml|toml|xml|musicxml|svg|csv|ini|text|tex|restructuredtext)$/i;
/** the languages they programmed in, the most used first: those with a hundred lines or more */
export const tongues = D => (D.code?.languages || []).filter(q => q.lines >= 100 && !NONE.test(q.name));

/** the figure; how much of it the act needs to have anything to show; where it begins to be a highlight; where it is about as large as it gets */
const FIGURE = {
  race: [D => (D.tools || []).filter(q => q.first && q.last).length, 2, 2, 8],
  hours: [D => D.time?.hours_all ?? D.time?.hours, 3, 100, 3000],
  streak: [D => D.span?.streak?.n, 3, 7, 100],
  longrun: [D => D.together?.longest_run_h, 1, 3, 24],
  plates: [D => D.code?.parallel?.n, 3, 3, 12],
  swarm: [D => D.together?.subagents, 20, 100, 5000],
  stamp: [D => D.team?.reviews, 21, 100, 10000],
  said: [D => D.together?.per_prompt?.tool_calls, 5, 20, 60],
  skills: [D => D.skills?.made, 2, 5, 60],
  calls: [D => D.together?.tool_calls, 100, 5000, 200000],
  fixes: [D => D.code?.fixes, 5, 50, 2000],
  langs: [D => tongues(D).length, 2, 4, 14],
  crowd: [D => D.together?.peak, 2, 4, 20],
  letters: [D => D.team?.talk, 20, 200, 30000],
  lines: [D => D.code?.lines_added, 1000, 20000, 2000000],
  receipt: [D => D.tokens?.models?.length, 1, 3, 12],
  tower: [D => D.code?.commits, 10, 100, 5000],
  pulls: [D => D.code?.prs?.opened, 20, 20, 1000],
};
/** the ones nobody has to earn */
export const ALWAYS = ['days', 'popcorn', 'day', 'title', 'outro'];
/** how many acts a film has at most, how many it has if there is anything at all to fill them with, and how many seconds it may take */
export const MOST = 13, FEW = 9, LONGEST = 100;
/** two ways to tell nearly the same: a film has the stronger one */
const ONE_OF = [['calls', 'said']];

/** [{ id, n, strength }], the strongest first. .5: it has just become a highlight; 1: hardly anybody has more */
export const rank = D => Object.entries(FIGURE).map(([id, [figure, least, from, top]]) => ({ id, n: figure(D), least, from, top })).filter(q => q.n >= q.least)
  .map(({ id, n, from, top }) => ({ id, n, strength: .5 + .5 * Math.log(n / from) / Math.log(top / from) })).sort((a, b) => b.strength - a.strength);

/** The ones that are in the film. make(ids) tries them out: { without: the ones that turn out to have nothing to say, seconds }. => { ids, spare: ranked but not in it, nothing } */
export function pick(D, make) {
  const all = rank(D), out = new Set(), nothing = Object.keys(FIGURE).filter(id => !all.some(q => q.id === id));
  for (;;) {
    const can = all.filter(q => !out.has(q.id)), chosen = can.filter((q, i) => i < MOST - ALWAYS.length && (q.strength >= .5 || i < FEW - ALWAYS.length)), ids = [...ALWAYS, ...chosen.map(q => q.id)];
    const twice = ONE_OF.map(two => chosen.filter(q => two.includes(q.id))).find(q => q.length > 1); if (twice) { out.add(twice[1].id); continue; }
    const { without, seconds } = make(ids), no = without.filter(k => !out.has(k) && !ALWAYS.includes(k)); if (no.length) { out.clear(); nothing.push(...no); nothing.forEach(k => out.add(k)); continue; }
    if (seconds > LONGEST && chosen.length > FEW - ALWAYS.length) { out.add(chosen.at(-1).id); continue; }
    return { ids, spare: all.filter(q => !ids.includes(q.id) && !nothing.includes(q.id)), nothing };
  }
}
