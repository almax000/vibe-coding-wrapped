# The films

There are two finished films, and a toolbox for whoever wants one of their own. Without `--film` the command takes the fair if it can be told with these facts, and otherwise the stock film; it says which, and why.

| | Exists in | For |
|---|---|---|
| **The fair** (`--film fair`) | Chinese and English, portrait and landscape | nearly everybody: a million tokens, and facts that fill at least six of its acts |
| **The stock film** (`--film stock`) | Chinese and English, portrait and landscape | everybody else |
| A film of your own (`--film DIR`) | what you make | only a user who asks for one |

## The fair

A fair at night in a dark terminal, in one long shot: whoever leads runs, jumps or falls from one act into the next, and the music is one tune from the first second to the last. **Its look, order, words, music and movements are fixed.** They were tuned together, by eye and by ear, over many rounds. What differs between two people is their numbers, their agents and colours, their projects, and which acts there are. Nothing in it is chosen by the agent that makes it.

| Act | What is told | What happens | Needs |
|---|---|---|---|
| `days` | days since the first one. Whoever has one tool only reads its name here | | 2 days |
| `race` | the tools, when each came and how many days it was there, from its first to its last; who stayed longest | wooden horses jump through rings of fire; the lamps go out and a spotlight looks for somebody | 2 tools |
| `hours` | all the hours | the track is the user's own day, hour by hour: high where they work most. It goes over the edge where their day ends | 3 hours, and a time of day at which they stop |
| `streak` | days in a row with something done on each | a string of lanterns, lit one after the other | 3 days |
| `longrun` | the longest time one agent kept at it, without the time it was waiting | a carousel that will not stop | 1 hour |
| `plates` | projects at once in a month, projects in all, those out in the world | plates on poles; those that are out in the world take off | 3 at once, more in all |
| `swarm` | subagents | one becomes a street full | 20 |
| `crowd` | agents at work at the same time, subagents too | everybody on everybody's shoulders | 2 |
| `stamp` | steps that one agent approved for another | stamps on paper | more than 20 |
| `letters` | what agents passed to one another: tasks, reports and messages | they throw letters to each other | 20 |
| `said` | tool calls for each prompt | a pinball machine | 5 |
| `skills` | skills of their own making; never a name | a magician's hat | 2 |
| `calls` | tool calls | two small cannons shoot five tools at the lead, who juggles them with two hands, faster and faster, every catch on the beat grid | 100 |
| `fixes` | commits that fix something | a hammer, and bugs that look out of their holes | 5 |
| `langs` | programming languages: no formats, pages or style sheets | a machine with a claw | 2 |
| `lines` | lines of code added | candy floss | 1,000 |
| `popcorn` | all tokens | popcorn, until it bursts. The more tokens, the deeper everybody stands in it | 1 million |
| `receipt` | tokens by model, the ten largest and the rest | the same machine prints the receipt | tokens by model |
| `tower` | commits | a tower, one storey a month; with less than 8 months or 100 commits its storeys stand for nothing | 10 commits |
| `pulls` | pull requests opened, and how often one was sent back (with `--gh-rounds`) | a conveyor belt; some boxes are knocked back | 20 opened, read with `--gh` |
| `day` | the one day: commits, ten subagents or more, tokens; and tool calls when only one of those is there | a calendar page is pumped up until it bursts into the title | two of them on that day |
| `title` | the first of `D.titles`, and under it the figure it was earned with | falls into place, in Chinese sign by sign, in English word by word, before ranks of agents (一人成军, `ARMY OF ONE`) or above a rider under a sky of its own (`looks.js`: a moon, a sunrise, rain, five riders instead of one ...) | |
| `outro` | every act once more, small, and the two last lines | | |

**Which of them are in a film** follows from the person's own figures (`video/fair/pick.js`). The beginning, the popcorn, the one day, the title and the end are always there if they can be. Each of the others stands for one figure, and from a certain size on that is a highlight: 7 days in a row, 100 commits, 3 hours without a stop. The strongest are in the film, thirteen acts and 100 seconds at the most. Whoever has few highlights gets the best of the rest as well, up to nine acts: as much as there is. Of `calls` and `said`, which tell nearly the same, a film has the stronger one. `film.mjs` prints what is in it, what was left out for it, and what there is nothing for; `--acts a,b,c` puts the user's own choice in its place. The order stays the one above.

An act with nothing to say leaves, and its neighbours and the music close up. The film runs 36 to 100 seconds. `video/fair/about.js` has what each act tells, `acts.js` the order and the lengths, `acts/` one file an act.

An act has to work at its shortest. How long it lasts depends on what follows (`on` in `acts.js`: the act before may have to wait a second), so check it once with an act behind it that does not make it wait. `tests/test_pairs.mjs` puts every two acts side by side.

`words.js` has every word on the screen in both languages, and how amounts, months and hours are written; only the title and the line under it come out of `facts.json`. No act has words of its own. In Chinese what is counted stands before the number (写代码 1,830 小时), in English everything follows it (`1,830 hours of coding`). Where an English line is longer than the picture has room for, the act moves or shrinks something for English alone: look for `LANG` in `acts/`. The Chinese film is finished; a change for English must leave it as it is, in every frame.

What can be set:

- `--no-invite`: without the last two lines, 「我的 Vibe Coding 生涯」 or `My Vibe Coding Career` (a year: 「我的 2026 Vibe Coding」, `My 2026 in Vibe Coding`) and the address of this skill. The title they earned comes to the front instead.
- `--cover 47.5`, with `render`: another second of the film for the cover. (`still --at 47.5` writes the same picture without rendering again.) By itself it is the biggest number of the one day, or the popcorn's when there is no such day.
- `--crf 18`: a better picture and a larger file.

If the gate finds something on the fair, that is a bug in the fair. Tell the user, and render the stock film meanwhile.

## The stock film

One night at a circus: a tent, a wire, plates, a trapeze, neon signs, a title on a board of lamps. It has acts for people with little data as well, and chooses by the size of the data and by the strongest of `moments`. The names of skills and projects the user ticked appear in it. Its scenes, what they need and the lines they say are at the end of this file; to change words, order or colours, write a small `film.js` as below.

# A film of your own

Only if the user asks for one, and knows that it takes a while. Then you are the director. What is fixed: the numbers (`facts.json`), the product rules below, and the gate. Everything else is yours: story, scenes, order, words, look, the characters' bodies, transitions, music. Two people's films should not look alike, because two people's years do not.

Start with at least the opening, the lead's scene and the title of your own, mixed with stock scenes. If a scene will not pass the gate after a few honest tries, put a stock one in its place. Always hand over a film.

Films live in the work folder, for example `WORK/film/film.js`. Never edit the skill's own files.

## Tools

```
node video/film.mjs sheet  --facts F --film DIR --out sheet.png        frames of the whole film in one picture: look at it
node video/film.mjs sheet  --facts F --film DIR --only myscene --every .5 --out s.png
node video/film.mjs still  --facts F --film DIR --at 3,7.5 --out DIR2  full size
node video/film.mjs check  --facts F --film DIR --only myscene         seconds for one scene; run it often
node video/film.mjs render --facts F --film DIR --out DIR3             checks both formats, then writes the videos
```

Add `--lang zh` for Chinese. `check` and `render` cover both formats; `sheet` and `still` draw portrait unless you add `--aspect wide` or `--aspect both`. (The fair is drawn in landscape unless you say otherwise.) `--only` takes a list (`--only open,myscene`), and its times start at 0.

Two things to read before your first scene: a complete film in another look, `examples/night-train/film.js`, and one stock scene you like, in `video/stock/`.

## Before you draw

1. Read `facts.json`. `moments` lists what stands out for this person, strongest first; `have` says what is missing. Contract: [DATA.md](DATA.md).
2. Write the story in five to nine lines, one per scene: what the viewer sees, what they feel, which number it carries. Build to one peak. End on the title or on the agents, not on a statistic.
3. Decide a look you can name in three words. The fair and the circus, both in neon and pixel type, are taken: pick another place. Paper cut-outs, a train timetable, stained glass, a nature documentary and a boxing poster are just as good. Choose what fits this person, not the first thing that comes to mind. Then stay in one place from the first frame to the last, and let the numbers become things in it: the days are its lamps, the lead works there, the title goes up on its sign, and at the end somebody turns the lights down. Give the stock scenes in between words from the same place.
4. Put the agents in front, not the person's habits. What people repeat to friends is what their agents got up to: how many set to work within a day, how they asked each other for advice and checked each other's steps, how many helpers they sent out, how long one ran without a stop, how many pull requests got merged, how the commits grew from month to month, which skills the user made for them. Then the odd little numbers: characters typed, days in a row, projects out in the world. How late somebody worked, how long they sat there and on which weekday is not in the data and not in the film. A small number stays off the screen: look for the one that is big for this person (`moments` does), and tell the total where the figure for a day or an hour is small. While a number counts up, stay on the picture until it has landed: no cut to another one in between.
5. For each scene find a picture that *is* the number. 41 days in a row is a path of 41 lit windows, not "41" with a caption.

Length, by `size`: 45 to 100 s for `tiny` and `light`, up to 110 s for `regular`, up to 160 s for `heavy`, if there really is that much to show. Hard limits are 20 and 180 s.

## film.js

```js
import { stockFilm } from '/stock/index.js';
import { harbour } from './harbour.js';

export default ctx => stockFilm(ctx, {
  order: ['open', harbour, 'cast', 'tokens', 'title', 'outro'],     // stock names and your own scene functions
  copy: { 'open.claim': 'and someone always left the light on.' },    // replace any stock line; keys below
  theme: { agent: 'figure' }, accent: '#4dffc3', transition: 'push', score: { key: 2, minor: false },
});
```

Without the stock film, return the film object itself:

```js
export default ctx => ({
  theme: { ground: '#f3ead7', accent: '#c8452d', agent: 'tube' },   // agent: the characters' body, a name or your own function, see below
  transition: 'zoom',          // cut push cells bar zoom shutter, or (g, A, B, u, { color, seed, from, to }) => {}; a scene's own `enter` wins
  post: { bloom: 0, grain: .03, vig: .2 },   // bloom grain vig scan fiber misreg warp; false for no post pass
  score: { key: 0, minor: true, lead: 'bell' },
  fonts: ['700 48px "My Face"'],             // faces you added with FontFace, so that they are loaded first
  claims: [],
  scenes: [opening, harbour, award, goodbye],
});
```

On a light ground, `text()` and `bigNumber()` need a dark colour: they are near-white unless you pass `fill` and `c`.

`import` works from `/engine/index.js`, `/stock/index.js` and your own folder. Nothing can be loaded from the network: put images and fonts in the film folder, and only ones the user may redistribute.

## A scene

```js
import { evenBeats, readTime, lay, tr, text, F, CX, bigNumber, fmtInt, fmtDate, P, E } from '/engine/index.js';

export function harbour(ctx) {
  const { D, lead, agent } = ctx, n = D.together?.peak;
  if (!(n >= 3)) return null;                              // nothing to say for this person: the scene is left out
  const when = fmtDate(D.together.peak_date), line = tr('docked at once, subagents included', '个 agent 同时停靠，含子代理');
  const dur = evenBeats(.3 + readTime(when, n, line) + .5);
  return {
    id: 'harbour', dur,
    mood: 'drive', cues: [{ at: 1, kind: 'hit' }],
    draw(g, t) {
      // paint the whole frame; t runs from 0 to dur
      agent(g, { x: CX, y: lay(1200, 700), w: 200, color: lead.color, state: 'happy' });
      text(g, when, CX, lay(390, 130), { font: F.pixel(52), alpha: P(t, .2, .4) });
      bigNumber(g, fmtInt(n), CX, lay(700, 420), 260, t, .6);
      text(g, line, CX, lay(820, 520), { font: F.pixel(52), alpha: P(t, 1.2, 1.5) });
      return { bloom: .5 };                                 // optional post values for this frame; also flash, flashColor, shake: [x, y]
    },
    sfx(s, t0) { s.whoosh(t0, .6); s.sparkle(t0 + .7); },
  };
}
```

`ctx` holds `D` (the facts), `agents`, `lead`, `agent` (the character function), `have('code')`, `W H WIDE LANG SAFE lay tr`. In a scene passed to `stockFilm` it also holds `say(key, fallback)`, `accent` and `title`.

**A frame depends only on its time.** Frames are drawn out of order on several pages at once. No `Math.random`, `Date`, or state kept between frames: use `hash(i)` and `noise(x)`.

**Move the staging.** A line on top and an object in the middle, scene after scene, is a slide show however pretty the object is. From one scene to the next change where the words are, how close the camera is and what moves: come in from the side, look down, follow the character, let something fill the frame. `camera()` makes this cheap.

**Portrait and landscape are two compositions.** `lay(portrait, wide)` picks a value. Fill both frames: an empty lower third in portrait is the usual mistake. Words stay inside `SAFE`: x 64 to 1016 and y 220 to 1500 in portrait, x 100 to 1820 and y 70 to 1000 in landscape. Below y 1500 a phone app prints its caption, so keep the faces that matter above it too and let the floor, a table or something passing close to the camera run on down there.

**Timing.** `readTime(line, line, ...)` gives the seconds those lines need one after another; `evenBeats()` rounds a scene's length up to an even number of beats (1 s), so that every cut falls on the first or third beat of a bar; any other length is rounded up for you. `beats()` moves a moment inside a scene to the next beat (0.5 s): put your hits there. `toBar(s, ctx.t0)` moves it to the next first beat of a bar of the film (`ctx.t0` is where in the film the scene starts): that is the place for a `drop`.

**Music** counts its bars through the whole film; a scene changes what is played, never the count. It follows `mood` (still walk groove drive build peak hush lift end) and `cues` (`hit`; `drop`, which builds up for two bars before `at`; `hush` with `to`). To write your own score, give the film `audio: ({ duration, scenes }) => base64 WAV`; `Studio` and `buildScore` are exported.

**Keep the answer back.** A question on screen, such as who stayed the longest, is a promise of a surprise. Until the moment it is answered neither the winner nor the final number may be anywhere on screen, and that includes a count that comes to rest on it. What works: everybody counts up together from zero, the others stop one after another and show their numbers, the last one runs on alone for two seconds or more while the drums hold their breath (`hush` with `to`), still climbing, and on the first beat of the next bar the whole number comes down at once (`drop`). `cast` is built like that.

**The helpers you will use most:**

```js
text(g, string, x, y, { font, fill, align: 'center', alpha, maxW, shadow })        // one line; maxW shrinks it to fit
para(g, string, x, y, { font, fill, maxW, lh })                                     // wraps; returns the next baseline
bigNumber(g, fmtInt(n), x, baselineY, height, t, startsAt, { c, sh, sc, maxW, align })  // pixel numerals landing one by one; c face, sh kind of shadow, sc its colour
dim(g, x, y, w, h, alpha)                                                            // darkens a soft patch, so that type on top of it can be read
agent(g, { x, y, w, color, state, look: [-1..1, -1..1], blink, mouth, sx, sy, rot, alpha, glow })   // state: idle happy wow sleep
arm(g, ctx.agent, pose, side, [x, y])        // a hand on something: from the left (-1) or right (1) side of the body drawn with that pose. spotOn(pose, u, v): a point on the body, in shares of w
camera(g, cx, cy, zoom, rotation, () => { ... })   // the point cx, cy goes to the middle of the frame
glow(g, x, y, r, color, alpha)    stars(g, t)    sky(g, top, bottom)
P(t, from, to, E.out3)                              // eased progress 0 to 1. Also clamp lerp mix spring hash noise
```

**Big numbers are flat and solid,** in pixels or in any other face. The only shadow is the same number drawn once more, moved, and filled plain, as a checkerboard or as dots; no raised side, shine, gradient or outline. This holds in every look you invent, and for numbers you draw yourself. `sh` has five looks, so films need not look alike: `''` nothing, `'solid'` (the default), `'check'`, `'dot'`, `'trail'` (long, thinning out in three steps), each in any colour `sc`. If a number is hard to read, darken what is behind it with `dim()` or move it. The gate sees an edge on anything drawn with `fillText` or `strokeText`; for numerals built from shapes, look at the frames.

Fonts: `F.pixel(px)` (the only one with Chinese in it), `F.pixelMono(px)`, `F.display(px, weight, italic)`, `F.sans(px, weight)`, `F.mono(px, weight)`.

**Sounds** for `sfx(s, t0)`; times are in seconds from the start of the film, so add `t0`, and `v` is loudness, 1 by default. Notes are moved into the film's key and heavy hits to the nearest sixteenth. The distance between things that come one after another is yours to get right: take it from `pace(n, seconds)`, start on a beat, and let picture and sound use the same numbers. Any other distance sets a second rhythm against the music:
`whoosh(t, dur, v, down, pan)` `stamp(t, v)` `impact(t, v)` `pop(t, midi, v, pan)` `pluck(t, midi, v, dur, pan)` `bell(t, midi, v, dur, pan)` `sparkle(t, v)` `riser(t0, t1, v)` `key(t, v, pan)` `tick(t, v)` `flip(t, v)` `chaching(t, v)` `printer(t, dur, v)` `tape(t, dur, v)` `heartbeat(t, v)` `kick(t, v)` `snare(t, v)` `clap(t, v)` `hat(t, v)`.

**How loud.** No scene is louder than its neighbours. The sounds a scene makes stay, taken together, about 10 dB under the music; the more of them there are, the smaller each has to be.

**The finishing pass** takes, for the film (`post`) or for one frame (returned by `draw`): `bloom` 0.5, `grain` 0.022, `vig` 0.7 (these are the defaults), and `scan` `fiber` `misreg` `warp`, which are 0 until you set them to something up to 1. Much grain makes the file large. `flash` with `flashColor` and `shake: [x, y]` are for one frame. `score` takes `key` (semitones up from A), `minor`, `lead` (`bell` or `pluck`) and `seed`.

The toolbox is `engine/core.js` (maths, colour, type, camera), `agents.js`, `numerals.js`, `audio.js`: short files, worth reading. The stock scenes in `stock/` are worked examples.

## Characters

- Whatever a character holds comes from somewhere and goes somewhere: somebody hands it over, it is taken off a pile, or it is pulled out of the character's own window and put back in there. Nothing appears in a hand, and nothing fades out of it or is dropped and forgotten.
- A character is an agent, never the user. `agents[0]` is the lead: the one who stayed longest. Let the viewer feel that.
- The cast is the coding agents in the data, and an editor if the user names one. A web chat (claude.ai, ChatGPT) gets no part, not even when the user mentions it, and next to Claude Code there is no second Claude.
- They were there side by side. The data says when each was used, not that one replaced another, so no staircase, no relay, no "then came". Show them all at once; `agents[i].active` has the days.
- In one film every agent has the same body and only the colour differs (`agents[i].color`: Claude Code orange, Codex white, the rest assigned).
- No product logos or mascots. No symbols beside or above a character and no letters on it: it acts with its body. Let it do things: hold, push, throw, catch, lean on somebody. `arm()` gives it a hand for as long as it needs one; crouch a little before a jump, squash on landing (`sx`, `sy`), and let the eyes (`look`) get there first.
- **Choose the body.** Five are ready, in every state in the picture [bodies.jpg](bodies.jpg). Give the name: `theme: { agent: 'bun' }`, in your own film as well as in `stockFilm`.

  | Name | What it is | Suits |
  |---|---|---|
  | `pane` | a small terminal window, a light on in its title bar | the stock look; anything about terminals |
  | `bun` | round, sixteen-bit, with the dark lines of an old screen | warm, funny, food, a fair |
  | `figure` | a small eight-bit figure on a coarse grid | arcade, adventure, a crowd |
  | `bar` | a smooth upright with two eyes and two feet, nothing else | posters, paper, a quiet or elegant look |
  | `tube` | an old television, its face written on the glass | nights, broadcasts, nostalgia |

  Without a choice it is `pane`, and then your film has the same cast as everybody else's: take the one that belongs in your look.
- **Or draw a sixth.** `theme: { agent: myBody }`, a function `(g, pose) => {}`; the stock scenes use it too. `pose` holds `x y w color state look blink mouth sx sy rot alpha glow dim`; `x, y` is the middle of its feet and `state` is `idle`, `happy`, `wow` or `sleep`. Say how it is built, each as a share of `w`, so that scenes can stack it and keep it clear of the words: `myBody.tall = 1` (height, .74 if you say nothing), `myBody.wide = .6` (how much of `w` the drawing fills, 1) and `myBody.eyes = .4` (its lower eyelids, .26). In a scene of your own, `snug(ctx.agent)` is the same body made to fit the height of the stock one. The ready ones are 20 to 40 lines each (`pane` in `engine/agents.js`, the others in `engine/bodies.js`): start from the nearest.
- `bond` and `open` are built around `pane` (its face in stars, the window it lives in). Leave them out with any other body.

## Words

- The narrator speaks in the third person, to "you". An agent never says "I".
- Product names as written in the data: "Claude Code", not "claude" or "CC".
- The title is `D.titles[0]`: ten fixed names, each for one strength, with the figure behind it in `why_en` and `why_zh`. Show both. Do not make up another name, not even a better one; people compare theirs, and every one of the ten was chosen by hand.
- Say it once. No label over a title, no caption that repeats the number beside it.
- No money. What tokens would cost is in no film, not even as a joke, and it is not in the data.
- Nothing about privacy or uploading. That was settled before the scan.
- Good news only. Every line leaves the user feeling better about their year. No graves, nothing dead, closed, archived or abandoned: a project that is not out in the world is an *experiment* or an *exploration*, and that is a compliment.
- Big stays big. The token total is there to feel enormous. Never explain any number away: not how much was cached, re-read, repeated or cheap, not that hours were counted generously. How the numbers are counted belongs in the hand-over, not in the film.
- A picture may rename a number, but the viewer must still hear what was counted. "65 orders, all yours" in a restaurant leaves everybody guessing; "65 requests, straight to the kitchen" does not.
- The words match the picture beside them, and the user's world. Everybody knows a cursor and a conversation. Not everybody works in a terminal or keeps windows and panes open, so do not write as if they do.
- Totals across everything, never one project. No project, client, file or repository is named or hinted at, and no line is about a single one of them: without its name nobody can tell what "25 commits, all for one project" is on about. "7 projects out in the world" is a total and fine; if the total is 1, leave it out.
- A day is a day. The data counts days on which something happened, so never call them nights or evenings, whatever the scene looks like.
- Logs start later than people do. Never say when somebody began, or which agent was their first, unless `origin` says so: that is what the user confirmed. Without it, say "in 2026" or give the date the scene shows. `tools` has all of them in the order in which they came, with those the user told about.
- `together.hour` is how many sessions the user kept going within one hour, `together.switches` how often they went from one to another ("session switches", 切换会话). A detail, not a headline: do not build the film round it. Where it is used, give the day and the clock, "Nov 19, 14:08–15:08", and never write "at once" or "at the same moment" beside sessions.
- Four numbers about "many", and each is told by itself with its own words: `together.sessions` (conversations of the user), `juggle` (projects pushed forward on the same day), `together.agents_24h` (agents that did something within 24 hours) and `together.peak` (agents at once). Do not add them up, set them against each other or let one line carry two of them.
- `together.agents_24h` is not a crowd at one moment. Say "within 24 hours" and "subagents included" (24 小时内, 含子代理), and never "at once". `together.squad` is what one session sent out.
- `team` is agents dealing with each other. It is about the user's own agents: no other people come into it, and no reviews of other people's work.
- Do not divide what the agents did by what the user did ("9 hours of work for each of yours", "400 lines a prompt"): how long each of the two is on record differs. The one figure of that kind that is worked out over the same months is `together.per_prompt`. And do not compare how long two agents *worked*: their records start on different days. How long each kept the user company (`agents[].hours`) can be compared.
- `growth`: say "commits", name the month, and let the bars be what they are, dips too. `times` is how far the best month is above `first`, the first month of *this film*: say "10 times January", never "where it began", because most people were committing before it. A month marked `partial` is still running: never call it a drop.
- `skills`: how many the user made and how often their agents used them. Ask the user whether the number is right. Names: only those in `skills.names` and `skills.top.name`, which the user has ticked one by one; show the ones you have, they are what friends ask about. The same goes for projects and `juggle.names`: a name, never a number or a story about that project. Never write any other name of a skill or a project into the film, not even one you know from the conversation.
- A conversation is not a subagent. `together.sessions` are conversations the user had, `together.subagents` were sent out by agents, and `together.peak` counts both: with subagents about, its unit reads "agents at once, subagents included" (含子代理). Never write one word where the number is the other, and never let two numbers in one film both say "at once" without saying what of.
- Pull requests: say how many were merged. "Only 9 turned down" is not true of anybody's year: many more were sent back, worked over and merged after all, and the number closed says nothing about them. `code.prs.reworked` cannot tell whether a person or a reviewing agent sent them back, so it is only there, and only shown, for a user who asked for it.
- Not a report: no "in conclusion", no praise for productivity, no scolding about sleep.
- Write each language afresh; do not translate.

## Numbers

Every number on screen must be in `facts.json`, rounded as you like (`11.7B`, `93%`, `800+`). `rhythm.hod` is for two of the titles and for the tune of the circus: neither draw nor quote it. The months of `growth.months` and the weeks of `growth.weeks` are for drawing; to write one of them on screen, name it in a claim (`growth.months.3.commits`; of a date, `growth.weeks.0.from.month` and `growth.weeks.0.from.day`). Clock times (15:00, 15 点) need no backing. Format with `fmtInt`, `fmtBig`, `fmtDate`. Anything you work out yourself is declared, on the scene or the film:

```js
claims: [{ say: '12 commits a day', is: 'code.commits / code.active_days' }]
```

`is` is arithmetic on paths into `facts.json`. Counted numbers get no multipliers. A `null` is unknown: leave it out, never show 0.

## What the gate checks

| Rule | Passes when |
|---|---|
| `reading` | each line stays 0.5 s plus 3 words (4.5 Chinese characters) a second, counted one line after another. The rows of one wrapped sentence are one line |
| `edge` | words are inside `SAFE`. Portrait keeps clear of the app's buttons: x 64 to 1016, y 220 to 1500, and x under 950 below y 860 |
| `small`, `contrast`, `overlap` | words are 28 px or larger, visible against what is behind them, and not on top of other words. Words across a face or an object are not noticed: look for those yourself |
| `number`, `claim` | every number traces to the data |
| `flat` | a number of 90 px or more has no outline, gradient or raised side |
| `smaller`, `privacy-text`, `one-project` | no line plays a number down (cached, re-read, generously counted), talks about privacy, or is about a single project |
| `subagents` | beside the number of agents at once, the line says that subagents are included, if there were any |
| `moment`, `hour` | sessions are never said to be "at once" or at one moment, and the number of an hour comes with its clock times |
| `day24` | the number of agents within 24 hours says so ("within 24 hours", 24 小时内), says that subagents are included, and is never said to be "at once" |
| `blank`, `frozen` | something is on screen, and it moves |
| `repeat` | the same frame drawn twice is the same picture |
| `sound` | the soundtrack is as long as the picture and not silent |
| `error`, `missing`, `network` | the page has no errors and asks for nothing outside its folder |
| `size`, `length` | 1080x1920 and 1920x1080, 20 to 180 s |

Words under 20 px or fainter than half are taken as scenery. Do not put anything there that the viewer should read.

The gate only sees text drawn with `fillText` or `strokeText`. If you draw words as shapes or in WebGL, report them: `note(g, string, x, y, width, height)`, bottom left corner.

It cannot see whether the film is good. Make a sheet, look at it, and ask: could this film belong to anyone else? Is any frame a slide with a number in the middle? Where would a viewer swipe away? Then fix that.

## A whole film of your own

Put an `index.html` in the film folder and draw however you like: canvas, WebGL, a library you copied in. The page reads the facts from `window.__FACTS__`, and `aspect` (`portrait` or `wide`) and `lang` from its address. It must set, straight away:

```js
window.film = {
  ready: Promise,              // resolves to { fps, duration, width, height } once fonts and images are loaded
  frame: (i, mime) => dataURL, // picture i as 'image/jpeg' (default) or 'image/png'; may return a promise
  canvas, draw: i => {},       // optional and faster to check: draw(i) paints picture i on canvas
  sections: [{ id, t0, t1 }],  // your scenes, so that the gate can say where a problem is
  claims: [],
  renderAudio: async () => base64Wav,
};
```

Anything in `/engine/` can be imported here too. The same rules and the same gate apply.

# The stock scenes and their lines

A scene that has nothing to say for this person leaves itself out. Without `order` the film is one night at a circus: `bigtop` `cast` `highwire` `plates` or `juggle`, `parade` or `pyramid`, `trapeze` `popcorn` `striker` `feats` `trunk` `marquee` `lightsout`, up to 100 s for `tiny` and `light` data, 111 s for `regular` and 160 s for `heavy`, which has room for every act. An act whose number is not big for this person stays away, and while the film is too long the one with the weakest of `moments` leaves. If the user has ticked names, fewer of them are shown first, down to three an act, and the acts with names are the last to leave. Opening, high wire, neon signs, title and goodbye always stay. The signs leave out what an act has said. It has its own titles for the marquee, worked out from the facts; with an `order` the first of `titles` is used.

| Scene | Picture | Needs | Lines you can replace |
|---|---|---|---|
| `bigtop` | a circus tent at night, one lamp on it for every active day | active days | `bigtop.line` `bigtop.unit` |
| `highwire` | the lead walks the wire and lights a lamp for every day it came | 2+ of the lead's days | `highwire.name` `highwire.days` `highwire.share` |
| `plates` | one spinning plate for every project of the fullest day, and the days with two or more; then the sessions and the switches, a line each. A project the user ticked has its name under its plate | days with 2+ projects, or many sessions | `plates.open` `plates.unit` `plates.day` `plates.sessions` `plates.hops` |
| `juggle` | the lead juggles one ball for every session | 2 to 24 sessions | `juggle.unit` `juggle.line` |
| `parade` | every agent that did something within the fullest 24 hours marches out of the tent; somebody with a single agent sees it march alone, its tool calls behind it | many agents within 24 hours, or one agent and many tool calls | `parade.line` `parade.unit` `parade.solo` `parade.tools` |
| `rings` | a ring for every session the user kept going in their fullest hour, one light that goes from ring to ring in the order they did, then every switch there was | 2+ sessions within an hour; only if you name it in `order` | `rings.when` `rings.unit` `rings.moved` `rings.total` |
| `pyramid` | every agent that worked at the same moment, on each other's shoulders | 3+ agents at once | `pyramid.line` `pyramid.unit` |
| `trapeze` | agents catch each other in mid-air, a number for each catch, the biggest last | 2+ kinds of `team` | `trapeze.line`, `trapeze.` + `handbacks` `advice` `reviews` |
| `striker` | one blow of the hammer a month (a week, with fewer than three months), each as high as its commits; the best one comes last and rings the bell, and the merged pull requests fall out | 3+ months whose best is 1.5 times the first, or 3+ weeks | `striker.first` `striker.unit` `striker.times` `striker.week` `striker.unit_week` `striker.prize` |
| `trunk` | the skills the user ticked come out of a trunk with their names on a tag, a prop peeps out for each of the others; then how often agents used them | a ticked name, or 3+ own skills and many runs, or 10+ skills | `trunk.open` `trunk.made` `trunk.unit` `trunk.runs` `trunk.names` |
| `marquee` | the title on a board of running lamps | always | `title.name` `title.why` |
| `lightsout` | the lamps on the tent go out, one stays on, the crew falls asleep | always | `outro.line` `outro.name` |
| `open` | a cursor types, a light goes on in a night city: days together | active days | `open.line` `open.unit` `open.claim` |
| `cast` | everybody side by side, each lane lit on the days that agent was used; then who stayed the longest, with the answer kept back to the last beat. Days run from the first to the last; the eight that stayed longest are there | 2+ tools | `cast.ask` `cast.unit` `cast.days` `cast.claim` |
| `bond` | the lead walks from day one to today, one star a day, and the stars turn out to be its face | the lead's days | `bond.first` `bond.day` (keep `{n}`) `bond.last` `bond.reveal` |
| `code` | a tower of code, one floor a commit | commits or lines | `code.rule` `code.unit` `code.unit_lang` `code.floors` `code.joke` |
| `popcorn` | every token is a kernel: one pops, then the machine cannot stop, and the crew is up to the eyes in it | tokens | `popcorn.rule` `popcorn.unit` `popcorn.ask` |
| `tokens` | letters fall like rain and become a sea, then the biggest day; only if you name it in `order` | tokens | `tokens.asked` `tokens.began` `tokens.unit` `tokens.day` `tokens.models` |
| `together` | the stage lights go on over every agent that worked at the same moment | 3+ agents at once | `together.date` `together.line` `together.claim` |
| `feats` | the lead hops over the rooftops and lights a neon sign for each odd little number: 3 of them, or 4 with much data | 2+ of the facts on the right | `feats.` + `merged` `launched` `skills` `helpers` `fixes` `run` `streak` `chars` `talks` `tools` `features` `files` `experiments`, best first (the words only; the number is drawn); `feats.again`, a second line under `merged` about `code.prs.reworked`: only there if you write it |
| `title` | searchlights find the letters, then the award | always | `title.name` `title.why` |
| `outro` | a lit window, the crew falling asleep | always | `outro.line` `outro.name` |

The first twelve and `popcorn` share a tent and live in `video/stock/circus.js`, `acts.js`, `rings.js` and `popcorn.js`. How big a number must be before an act shows it is in `BIG` at the top of `acts.js`, by the four sizes of data. The words a scene uses by itself are in its file: `grep -o "say('[^)]*)" video/stock/cast.js`. The gate reads replaced lines like any others: a longer line may need more time than the scene gives it.
