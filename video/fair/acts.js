// The acts in the order they are told, and how many seconds each of them takes. A film is any choice of these: who is in it, see pick.js; how they are joined, see oneshot.js
//   on      it brings bars of its own (song.js), so it has to begin on a bar line (0) or a second after one (1). When it would not, the act before it waits; with everybody there nobody has to
//   exact   it cannot wait: its end is a moment in the music
import { days } from './acts/days.js';
import { tools } from './acts/tools.js';
import { lamp } from './acts/lamp.js';
import { race } from './acts/race.js';
import { hours } from './acts/hours.js';
import { coaster } from './acts/coaster.js';
import { plates } from './acts/plates.js';
import { wall } from './acts/wall.js';
import { swarm } from './acts/swarm.js';
import { models } from './acts/models.js';
import { stamp } from './acts/stamp.js';
import { letters } from './acts/letters.js';
import { bell } from './acts/bell.js';
import { streak } from './acts/streak.js';
import { longrun } from './acts/longrun.js';
import { said } from './acts/said.js';
import { skills } from './acts/skills.js';
import { calls } from './acts/calls.js';
import { fixes } from './acts/fixes.js';
import { langs } from './acts/langs.js';
import { crowd } from './acts/crowd.js';
import { lines } from './acts/lines.js';
import { corn } from './acts/popcorn.js';
import { bill } from './acts/receipt.js';
import { pulls } from './acts/pulls.js';
import { day } from './acts/day.js';
import { tower } from './acts/tower.js';
import { title } from './acts/title.js';
import { outro } from './acts/outro.js';
export const ACTS = { days: [days, 3], tools: [tools, 7], lamp: [lamp, 3], race: [race, 11, { on: 0 }], hours: [hours, 5], coaster: [coaster, 6, { on: 0 }], streak: [streak, 6, { on: 1 }], longrun: [longrun, 6], plates: [plates, D => (D.code?.launched >= 1 ? 9 : 7)], wall: [wall, 6], swarm: [swarm, 5], crowd: [crowd, 7, { on: 0 }], models: [models, 4.5], stamp: [stamp, 4], letters: [letters, 6, { on: 0 }], said: [said, 6], skills: [skills, 6], calls: [calls, 7, { on: 0 }], bell: [bell, 5.5], fixes: [fixes, 6, { on: 0 }], langs: [langs, 6, { on: 0 }], lines: [lines, 6], corn: [corn, 8, { on: 0, exact: true }], bill: [bill, 3.5, { on: 0 }], tower: [tower, 5.5, { on: 1 }], pulls: [pulls, 5.5, { on: 0, exact: true }], day: [day, 7, { on: 1, exact: true }], title: [title, 4, { on: 1 }], outro: [outro, 6, { on: 0 }] };
/** what an act is called on the screen's side of things, where that is not its name here */
export const CALLED = { hours: 'coaster', popcorn: 'corn', receipt: 'bill' };
// what one act tells, another one can tell as well, only otherwise: a film has the one or the other. The first of each line is the one it has now
export const INSTEAD = { race: ['tools', 'lamp'], coaster: ['hours'], plates: ['wall'], calls: ['bell'] };
