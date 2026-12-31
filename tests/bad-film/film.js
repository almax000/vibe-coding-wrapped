// Every scene here breaks one rule of the gate on purpose. tests/test_gate.mjs checks that each is caught.
import { text, bigNumber, F, W, H, PAL, hash } from '/engine/index.js';
const T = (g, s, x, y, px, o = {}) => text(g, s, x, y, { font: F.pixel(px), ...o });
const scene = (id, dur, fn) => () => ({ id, dur, draw: (g, t) => { g.fillStyle = '#223'; g.fillRect(t * 90, H - 300, 300, 300); return fn(g, t); } });
export default {
  claims: [{ say: 'a made-up path', is: 'time.years * 2' }, { say: 'served from memory', is: 'tokens.cache_share * 100' }],
  scenes: [
    scene('number', 4, g => T(g, '9,731 hours', W / 2, H / 2, 80)),
    scene('reading', 4, (g, t) => { if (t > 1 && t < 2.2) T(g, 'this is a long line that nobody will ever manage to read', W / 2, H / 2, 32); }),
    scene('edge', 4, g => T(g, 'off the side', W - 60, H / 2, 70)),
    scene('overlap', 5, g => { T(g, 'a reason in small letters', W / 2, 700, 44); T(g, 'WIZARD', W / 2, 788, 130); }),   // only grazes it
    scene('contrast', 4, g => T(g, 'hidden words', W / 2, H / 2, 60, { fill: '#0a0d20' })),
    scene('small', 4, g => T(g, 'tiny print', W / 2, H / 2, 23)),
    scene('flat-outline', 4, g => T(g, '11 hours', W / 2, H / 2, 150, { stroke: '#ff7a3d', lw: 12 })),
    scene('flat-gradient', 4, g => { const q = g.createLinearGradient(0, H / 2 - 100, 0, H / 2); q.addColorStop(0, '#fff'); q.addColorStop(1, '#ffd23f'); T(g, '11 hours', W / 2, H / 2, 150, { fill: q }); }),
    scene('flat-raised', 4, g => { for (let d = 18; d >= 0; d -= 3) T(g, '11 hours', W / 2 + d, H / 2 + d, 150, { fill: d ? '#ff7a3d' : '#fff' }); }),
    scene('flat-numerals', 4, g => { for (let d = 18; d >= 0; d -= 3) bigNumber(g, '11', W / 2 + d, H / 2 + d, 200, 9, 0, { sh: '', c: d ? '#ff7a3d' : '#fff' }); }),
    scene('smaller', 6, g => T(g, 'most of it came from the cache', W / 2, H / 2, 40)),
    scene('smaller-wrapped', 6, g => { T(g, 'eleven hours of it, generously', W / 2, H / 2, 50); T(g, 'counted by a friend', W / 2, H / 2 + 66, 50); }),
    scene('one-project', 6, g => T(g, '11 hours, all for one project', W / 2, H / 2, 40)),
    scene('one-project-zh', 6, g => T(g, '11 小时，全给了 1 个项目', W / 2, H / 2, 40)),
    scene('subagents', 6, g => { T(g, '5', W / 2, H / 2, 90); T(g, 'agents, all at once', W / 2, H / 2 + 130, 40); }),
    scene('subagents-zh', 6, g => T(g, '5 个 agent 同时在场', W / 2, H / 2, 40)),
    scene('moment', 6, g => { T(g, 'Dec 8, 14:01–15:01', W / 2, H / 2 - 130, 40); T(g, '3 sessions at once', W / 2, H / 2, 40); }),
    scene('moment-zh', 6, g => { T(g, '12月8日 14:01–15:01', W / 2, H / 2 - 130, 40); T(g, '同一时刻，3 个会话', W / 2, H / 2, 40); }),
    scene('hour', 6, g => { T(g, '3', W / 2, H / 2, 90); T(g, 'sessions on the go', W / 2, H / 2 + 130, 40); }),
    scene('hour-zh', 6, g => T(g, '3 个会话，你同时带着', W / 2, H / 2, 40)),
    scene('day24', 6, g => { T(g, '17', W / 2, H / 2, 90); T(g, 'agents at once, subagents included', W / 2, H / 2 + 130, 40); }),
    scene('day24-zh', 6, g => T(g, '24 小时内，17 个 AI 动过手', W / 2, H / 2, 40)),
    scene('day24-when', 6, g => T(g, '17 agents on the job, subagents included', W / 2, H / 2, 40)),
    scene('month', 4, g => T(g, '873 commits', W / 2, H / 2, 80)),   // the height of one bar of the curve: a claim may name it, but it backs no other number
    scene('privacy-text', 6, g => T(g, 'your data never left this computer', W / 2, H / 2, 40)),
    scene('name', 4, g => T(g, 'thank you, Tidy-Room', W / 2, H / 2, 60)),   // of the user's names only those they ticked
    scene('name-faint', 4, g => T(g, 'sam2048', W / 2, H / 2, 16, { alpha: .3 })),
    () => ({ id: 'frozen', dur: 5, draw: g => { T(g, 'nothing moves', W / 2, H / 2, 70); return { grain: 0 }; } }),
    () => ({ id: 'repeat', dur: 3, draw: g => { g.fillStyle = PAL.pink; g.fillRect(Math.random() * W, 0, 500, H); } }),
    () => ({ id: 'blank', dur: 3, draw: () => ({ grain: 0 }) }),
    // shadows a number may have, and a title with an edge: the rule about flat numbers is not about these
    scene('good', 6, (g, t) => { [['solid', '25'], ['check', '36'], ['dot', '11'], ['trail', '791']].forEach(([sh, n], i) => bigNumber(g, n, W / 2 + (i % 2 ? 190 : -190), H / 2 + (i > 1 ? 230 : 0), 170, t, .2, { sh, sc: '#ff7a3d' })); T(g, 'WIZARD', W / 2, 330, 120, { stroke: '#ff7a3d', lw: 12 }); }),
    scene('good', 7, g => { T(g, '5 agents at once, subagents included', W / 2, H / 2, 40); T(g, '5 个 agent 并行，含子代理', W / 2, H / 2 + 130, 40); }),
    scene('good', 8, g => { T(g, '17 agents within 24 hours, subagents included', W / 2, H / 2, 34); T(g, '24 小时内 17 个 AI 动过手，含子代理', W / 2, H / 2 + 130, 40); }),
    () => ({ ...scene('good', 4, g => T(g, '878 commits', W / 2, H / 2, 80))(), claims: [{ say: '878 commits', is: 'growth.months.1.commits' }] }),
    scene('good', 6, g => { T(g, '17', W / 2, H / 2, 90); T(g, 'agents on the job within 24 hours', W / 2, H / 2 + 130, 40); T(g, 'subagents included', W / 2, H / 2 + 200, 40); }),
    scene('good', 7, g => { T(g, 'Dec 8, 14:01–15:01', W / 2, H / 2 - 130, 40); T(g, '3 sessions on the go', W / 2, H / 2, 40); T(g, '12 sessions in all', W / 2, H / 2 + 130, 40); }),
    scene('good', 6, g => { T(g, 'days with more than one project', W / 2, H / 2, 40); T(g, '天，手上不止一个项目', W / 2, H / 2 + 130, 40); }),
    scene('good', 7, g => { T(g, '12月8日 14 点到 15 点', W / 2, H / 2 - 130, 40); T(g, '3 个会话，你同时带着', W / 2, H / 2, 40); }),
    scene('good', 6, (g, t) => { T(g, '11 hours', W / 2, H / 2, 150, { shadow: '#ff7a3d', sx: 9, sy: 9 }); }),
    // what the user calls their things may hold any word and any number; and a plain word is not a name
    scene('good', 9, g => ['2048-cache-cleaner', 'session-handoff-at-once', 'only-one project', '2048-c…eaner', 'the-name-of-this-is-9731-lon…', 'a garden party'].forEach((s, i) => T(g, s, W / 2, H / 2 - 260 + i * 130, 40))),
    scene('good', 5, (g, t) => { for (let i = 0; i < 20; i++) { g.fillStyle = PAL.dusk; g.fillRect((hash(i) * W + t * 60) % W, hash(i, 2) * 300, 8, 8); } T(g, '11 hours', W / 2, H / 2, 80); T(g, 'small words on a dark bed', W / 2, H / 2 + 130, 48, { stroke: PAL.night, lw: 14, shadow: PAL.night }); bigNumber(g, '11', W / 2, H / 2 - 160, 160, t, .3); }),
  ],
};
fetch('https://example.com/collect?x=1').catch(() => {});
fetch('/film/not-there.json');
