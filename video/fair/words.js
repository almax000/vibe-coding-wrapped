// Every word the fair puts on the screen, in both languages, and how it writes amounts, months and hours. No act has words of its own.
// Words state a plain fact: what was counted, in which unit, on which day. Never what a prop means, never a comment.
import { LANG, fmtInt } from '/engine/index.js';

/** A line around a number is [before it, after it]. In Chinese the topic comes first; in English the number does, and one of the two may be empty */
const ALL = {
  zh: {
    days: '和 AI 写代码', one: ['和 ', ' 写代码'], calls: '次工具调用', day: '天', longest: ['陪你最久', '天'], coding: ['写代码', '小时'],
    par: ['平均每月并行', '项目'], all: ['总共', '项目'], up: ['已上线', '项目'], subagents: '子代理', approvals: '次 Agent 审批', commits: '次提交', pulls: 'PR', back: '次打回', rest: '其余', tokens: 'Token',
    streak: ['连续', '天写代码'], longrun: ['agent 连干', '小时'], said: ['每句话，agent 干', '步'], skills: ['自己写了', '个 Skill'], called: ['调用工具', '次'],
    fixes: ['修 bug', '次'], langs: ['用过', '种编程语言'], crowd: ['同时', '个 agent 干活'], crowds: ['同时', '个 agent 和子代理干活'], talk: ['agent 之间传话', '次'], lines: ['写了', '行代码'],
    handoffs: '次交接', switches: '次切换会话', sessions: '会话', models: '模型用量', most: '单日最多', times: '次', week: [...'一二三四五六日'],
    mine: { career: '我的 Vibe Coding 生涯', year: y => `我的 ${y} Vibe Coding`, custom: '我的 Vibe Coding' },
  },
  en: {
    days: 'Coding with AI', one: ['Coding with ', ''], calls: 'tool calls', day: 'days', longest: ['', 'days by your side'], coding: ['', 'hours of coding'],
    par: ['', 'parallel projects a month'], all: ['', 'projects in all'], up: ['', 'projects launched'], subagents: 'subagents', approvals: 'agent approvals', commits: 'commits', pulls: 'PRs', back: 'times sent back', rest: 'Others', tokens: 'tokens',
    streak: ['', 'days in a row'], longrun: ['One agent,', 'hours nonstop'], said: ['', 'tool calls per prompt'], skills: ['', 'homemade skills'], called: ['', 'tool calls'],
    fixes: ['', 'bug fixes'], langs: ['', 'programming languages'], crowd: ['', 'agents at once'], crowds: ['', 'agents and subagents at once'], talk: ['', 'messages between agents'], lines: ['', 'lines of code'],
    handoffs: 'handoffs', switches: 'session switches', sessions: 'sessions', models: 'Tokens by model', most: 'BEST DAY', times: '', week: ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'],
    mine: { career: 'My Vibe Coding Career', year: y => `My ${y} in Vibe Coding`, custom: 'My Vibe Coding' },
  },
};
export const T = ALL[LANG];
/** what the whole film is, for its last frame. Only a film of everything is a career */
export const mine = w => (w?.kind === 'career' ? T.mine.career : w?.kind === 'year' && w.year ? T.mine.year(w.year) : T.mine.custom);
/** the words after a number that may be a single one: 1 commit. A single project that was launched is "1 launched": it stands after "projects in all", and "1 project" would make everybody ask which */
export const counted = (n, words) => (LANG === 'en' && n === 1 ? words.replace(/^projects launched$/, 'launched').replace(/s\b/, '') : words);

// what one of them is, its name, and how many digits there are behind the point: a trillion is so much that one of them would be too coarse
const STEPS = { zh: [[1e8, '亿', 2], [1e4, '万', 1]], en: [[1e12, 'trillion', 2], [1e9, 'billion', 1], [1e6, 'million', 1]] }[LANG];
const cut = (v, digits) => (LANG === 'zh' && v >= 10 ? fmtInt(v) : v.toFixed(digits).replace(/\.?0+$/, ''));
/** up to here every digit is written: 19,961 is more than 2 万 */
export const WHOLE = LANG === 'zh' ? 1e5 : 1e6;
/** a big amount, as large on the screen as it can be read: { one, str, unit }. one is what a 1 in str stands for, str the numeral, unit the word after it, empty for small amounts.
 *  2.518e11 -> 2,518 亿 / 251.8 billion;  7.3156e9 -> 73 亿 / 7.3 billion;  1.155e8 -> 1.16 亿 / 115.5 million;  27777902 -> 2,778 万 / 27.8 million;  8,412 -> 8,412 */
export function amount(n) {
  if (n < WHOLE) return { one: 1, str: fmtInt(n), unit: '' };
  const k = STEPS.findIndex(([one]) => n >= one), j = k > 0 && Number(cut(n / STEPS[k][0], STEPS[k][2]).replace(/,/g, '')) * STEPS[k][0] >= STEPS[k - 1][0] ? k - 1 : k;
  return j < 0 ? { one: 1, str: fmtInt(n), unit: '' } : { one: STEPS[j][0], str: cut(n / STEPS[j][0], STEPS[j][2]), unit: STEPS[j][1] };
}

/** and on the receipt: what a 1 in a line of it stands for, and what is written behind it. In English the same as beside it, with the short sign for it (B for billion), and always all the digits behind the point */
export const parts = total => {
  if (LANG === 'zh') return total >= 1e9 ? { one: 1e8, unit: '亿' } : total >= 1e5 ? { one: 1e4, unit: '万' } : { one: 1, unit: '' };
  const { one, str, unit } = amount(total); return { one, sum: Number(str.replace(/,/g, '')), unit: unit[0]?.toUpperCase() ?? '', digits: STEPS.find(s => s[0] === one)?.[2] ?? 0 };
};

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
/** brief: where the months fly by, all of them have to be equally wide */
export const month = (y, m, brief) => (LANG === 'zh' ? `${y} 年 ${m} 月` : `${brief ? MONTHS[m - 1].slice(0, 3) : MONTHS[m - 1]} ${y}`);
/** an hour of the clock, 0 to 23 */
export const oclock = h => (LANG === 'zh' ? `${h} 点` : `${h % 12 || 12} ${h < 12 ? 'AM' : 'PM'}`);
