---
name: vibe-coding-wrapped
description: Make a personal recap film from the user's own coding-agent logs (Claude Code, Codex, Pi, OpenCode, Gemini CLI and others) and Git history, about everything since their first day or about one year. Use when the user asks for Vibe Coding Wrapped, a coding wrapped, a recap of their work with AI agents, or a video of their coding stats. 和 AI 写代码的回顾影片，可做生涯回顾或某一年的回顾，也适用于「编程数据做成视频」。
license: MIT
---

# Vibe Coding Wrapped

You are going to make a short film about this user's time with their coding agents, from the logs on this machine: a fair at night on a dark terminal, one long shot, with music written to it. **The film is finished work and needs no designing.** The numbers decide which of its acts there are. Your part is to ask clearly, count right, look at the result, and hand it over.

`SKILL` below is the folder this file is in. `WORK` is the folder the user chooses in step 1; the film and everything behind it go there. Never write into `SKILL`, except to install the packages of `video/`.

Speak the user's language.

## How to ask, in steps 1 and 4

- **If you have a tool that puts questions with choices to the user, use it**, in as many calls as it takes. It may be called `AskUserQuestion`, `request_user_input_async`, `ask_question`, `question` or something like it. What has no fixed choices, such as the name of a project, is a question with a free answer.
- **If you have none, send one numbered list.** Every question gets its own number, half a sentence on what it changes, and its choices marked A, B, C, so that `1A 2C 3B` is a full answer. Mark none of them optional, tick nothing beforehand, and do not offer a ready-made answer to copy.
- **Do not go on to the next step until the user has answered every question.** What they have already said in their request is an answer. So are "none" and "it is right as it is". Silence is not, and neither is a tool that came back without their words: then end your turn and wait. If an answer is missing or can be read in two ways, ask that question again, with its choices, and only that one. Never answer for them.

`run.py` and `film.mjs render` stop when an answer is not in the command. An option there means that the user has said so, not that you think they would.

## 1. Ask first

First see what is there. This reads names and sizes only:

```
python3 SKILL/scripts/vcw/run.py --discover
```

Say in a few plain lines which tools were found, that their Git repositories are searched for their own commits, and that everything stays in `WORK`: what they typed is not kept, nor the names of the files they worked on, and what the film gets is numbers. Then ask these. Leave out GitHub if there is no `gh` command, and the account if Codex was not found; the option is then the one for no. Whether they are signed in to GitHub you look up after their yes (`gh auth status`), because that already asks GitHub.

| Question | Choices | In the command |
|---|---|---|
| May the logs be read? | yes / no, then stop here | `--yes-scan` |
| What shall the film cover? | everything so far, a career recap / one year: which? | `--career` / `--year 2026` |
| Which format? It is the same film, set anew for each frame | portrait (9:16), for phones: TikTok, Reels, Shorts, 抖音, 小红书, 视频号 / landscape (16:9), for YouTube, B站, X and a computer / both | `--aspect portrait`, `wide` or `both`, from step 4 on |
| Where shall it be saved? | the folder that `--discover` recommends, in their downloads: say its full path, and that you recommend it / another place: which? Not inside a Git repository | `--work`, and `WORK` below |
| In which language? | Chinese / English / both: the same film once in each | `--lang zh` / `--lang en`, from step 4 on; both: every command once with each |
| Shall the end of the film keep the address of this skill by its author, github.com/almax000/vibe-coding-wrapped, so that whoever watches can make their own? | keep it / leave it out | `--invite` / `--no-invite` (the film then ends on their title), from step 4 on |
| May GitHub be asked about the repositories on this computer and in their account (releases, deployments, pages) and how many pull requests they opened and got merged? | yes / yes, and also how many went back for changes first: that reads dates, label names and review verdicts, never titles, comments or code, and can take minutes / no | `--gh` / `--gh --gh-rounds` / `--no-gh` |
| May OpenAI be asked, through their signed-in `codex` command, how many tokens their account used on which day? It covers other machines and deleted logs, and then stands for all of Codex | yes / no | `--codex-account` / `--no-codex-account` |
| Is there a project they want no trace of, a client's or an employer's? It is taken out before anything is counted | none / which | `--nothing-to-leave-out` / `--leave-out NAME` |

GitHub and the Codex account are the only two steps of the count that use the network. Tell them that a few more questions follow once it is counted, because those need their numbers.

`WORK/data` holds what was collected, with the names and paths of their projects. It is more private than the film: do not upload it or commit it, and quote nothing from it except `ask.txt` in step 4, to the user alone.

## 2. Check the tools

```
node SKILL/video/film.mjs doctor
```

It needs Python 3.10+, Node 20+, Chrome or Chromium, and ffmpeg. Nothing is installed for you: it prints what is missing, and you install it the way this machine does things, after telling the user. The one package is installed with `cd SKILL/video && pnpm install` (or `npm install`). If `SKILL` is read-only, copy the whole folder to `WORK/skill`, make the copy writable (`chmod -R u+w WORK/skill`), and use it as `SKILL`. If you run in a sandbox, starting Chrome may need the user's approval.

## 3. Count

```
python3 SKILL/scripts/vcw/run.py --work WORK --yes-scan --career --no-gh --no-codex-account --nothing-to-leave-out
```

This is the command for somebody who said no to everything: put in the options for what your user said. (`--since` and `--until` instead of `--career`, if they named other dates.) With years of logs it takes some minutes, so run it in the background if your shell has a time limit.

It writes `WORK/facts.json`, the only file the film may use, and prints a summary. If the user keeps the folder and you count into it again some day, sessions and projects that are no longer on this machine by then are kept from this time. To start clean, delete `WORK/data`. If there is nothing at all in the period, it stops and says from when to when there is something: ask for another period. If a step fails, it says how to go on without that source. **Never fill a gap with a guess, and never invent a number.**

- `--leave-out WHAT` takes a folder, `OWNER/REPO`, `github.com/OWNER` for everything of a company, or a project's name. Read the lines under "leaving projects out" to the user: they say what was found, and what cannot be told apart. If a name fits nothing the run stops, because the user must not think it is gone when it is not.
- Days and hours are counted in the time zone of this machine. Do not ask about it, unless the run prints "Check the time zone": then the user's nights fall in the daytime. Ask where they lived, and count again with `--tz Area/City` if it was another place. If they say that they simply work at night, leave it.

## 4. Look at it, then ask the rest

```
node SKILL/video/film.mjs sheet --facts WORK/facts.json --lang zh --aspect portrait --invite --out WORK/data/sheet.png
```

Give `--lang`, `--aspect` and `--invite` or `--no-invite` as they answered, in every command of steps 4 to 6. The first line says which film it is. `film: fair` is the one described above. **It picks its acts by this user's own highlights:** the lines under it say which are in it, the strongest first, each with what it tells and the figure; which were left out for these; and which have too little in them to fill an act. Those are no gaps in the count, and the figure may well be in the summary, so do not tell the user that something is missing. To the user, say it in those words and not by the names of the acts, and say it if the reason is one of their answers, as with pull requests and GitHub. `film: stock, not the fair: ...` says why not, for example that there is little data yet: then this user gets the stock film, a circus; without the address that one ends on its own name instead of a title. Both are whole films; do not call either of them a lesser one.

Give the user the gist of the summary, with anything it lists under "Missing or incomplete", in plain words. Then read `WORK/data/ask.txt`. It has only the questions that make sense for this user, with the real names. Ask them all, and the one about the title, as in step 1; the first choice of each is that it is right as it is:

| Question | Their answer becomes |
|---|---|
| Did one of the tools come earlier than its first trace here? Say why it matters: the film tells how many days each of them was there, from the first to the last | `--told "Codex 2026-04-30"` |
| Did another tool work for them that left no logs? (Asked only if one is named in their commits; take one they mention by themselves as well) | `--told "Cursor 2025-03..2025-08 170d 1180h"`: days and hours only if they know them. It is marked as told, not counted |
| Was there another computer? (Asked only if many days have commits and no logs) | they copy its session folders into one new folder, with their names, for example `old-laptop/.claude/projects` or `old-laptop/.codex/sessions` (`--discover` lists the place for every tool), and you read that too: `--root FOLDER`, without `--skip-collect`. Only those folders: the ones around them hold sign-in data |
| Which projects reached the world? The list shows those with a sign of it. Is anything missing? | `--launched NAME`, or `--launched NAME=2` if it holds two products; `--same "NAME=OTHER"` if two names are one product |
| Which of their highlights shall be in it? (Only with the fair.) Tell them what the film has picked, and what was left out, each with its figure | right as it is: nothing. Otherwise the whole list as they want it, by the names of the acts, in every command from here on: `--acts race,hours,streak,receipt,tower`. The beginning, the tokens, the best day, the title and the end are always there; eight others make a full film |
| Which title shall the film end on? Name the one in the summary first, then each one under it that says `also`, with its figure. Leave this out if there is only one | `--title "MASTERMIND"`, in either language |
| **Only if it is the stock film:** which of their skills and projects may be shown by name? One yes for each name; one they do not mention is not shown | `--show-skill NAME`, `--show-project NAME`; `--not-mine NAME` for a skill that is not of their making |

When every question has its answer, give the whole command of step 3 again with `--skip-collect` and the options for `run.py` at the end; the summary shows what they told on lines of its own. `--told`, `--launched`, `--same`, `--not-mine` and `--leave-out` are remembered; `--show-...` and `--title` count for one run only.

## 5. Check, look, render

```
node SKILL/video/film.mjs check  --facts WORK/facts.json --lang zh --aspect portrait --invite
node SKILL/video/film.mjs sheet  --facts WORK/facts.json --lang zh --aspect portrait --invite --out WORK/data/sheet.png
node SKILL/video/film.mjs render --facts WORK/facts.json --lang zh --aspect portrait --invite --out WORK
```

Look at the sheet from start to end, as a stranger would. If a number looks wrong to you, find out why before the user does. Checking and rendering take a few minutes, more without a graphics chip; rendering checks again and writes nothing if the check fails. Do not work around the gate, and do not hand over a `--draft`.

With the stock film, `check` ends with the names on screen. Read that list out to the user once more and wait for their yes: a film that has been sent to friends cannot be called back.

## 6. Hand over

Give the user, with full paths:

- the video, `WORK/recap-portrait-zh.mp4` or `recap-wide-zh.mp4` (`-en` for an English one, here and below). A film about one year has the year in its name, and so has its cover: `recap-2026-portrait-zh.mp4`. So a film about another period does not replace the first one; the same film made again does
- with the fair, its cover, `cover-portrait-zh.png` or `cover-wide-zh.png`: one frame of the film, the day that stands out, or the popcorn. If they want another one, there is no need to render again: `node SKILL/video/film.mjs still --facts WORK/facts.json --lang zh --aspect portrait --invite --at 47.5 --out WORK`
- their title with the line under it, then all the others they have earned, each with its figure: people like to compare them. There are ten fixed names, each for one strength; do not make up another, and never say how many are missing. And the one or two facts you found most fun. Same tone as the film: good news, and never a remark that makes a number smaller, such as how many tokens were cached
- how to read the numbers, in a sentence or two: counts are what the logs say; days run from the first sign of a tool to the last, both included, and are not days worked; hours are an estimate on the generous side (tell them the range in the summary), plus the hours they told you; whether part of the token total was filled in for lost logs or came from their Codex account, if the summary says so; and what was missing, or not counted because they said no
- one sentence about the folder: what is in `data` is private, so it is the film they send, not the folder
- an offer to correct a number, to take the other period or the other format, or to leave out the address at the end

Sharing is their decision. Do not upload the film or the data anywhere.

## Another language, another format, a film of their own

Both films are there in Chinese and in English. Words, amounts (`2,518 亿`, `251.8 billion`), months and hours change with `--lang`; pictures, music and numbers stay. A user who wants to show it to friends abroad can have both: check and render once more with the other `--lang`, the files have different names.

Portrait and landscape have the same acts, the same length and the same music, so whoever has one can have the other as well: check and render once more with the other `--aspect`. Nothing is counted again. Do not crop one into the other.

Only if the user asks for a film of their own making: [docs/FILM.md](docs/FILM.md) has the toolbox, with ready scenes and five bodies for the characters. It is real work, not a setting.

## If something goes wrong

| What you see | What to do |
|---|---|
| `Nothing was read` (exit code 3 from `run.py`) or `Nothing was rendered` | a question has no answer yet. Ask it, wait, and give the option for what they said |
| `could not read ...` | run again with the `--sources` list it prints, and tell the user what is left out |
| `not shown: "..."` | the name is spelled as in `ask.txt`, or it is not one that could be shown |
| one of their tools is not found | it may keep its logs elsewhere: ask, then `--root`. Some tools delete old logs; that time is gone unless an earlier run read it, do not make it up |
| `code: no commits by you` | their Git name or e-mail may differ on this machine; ask, and look again with `--scan-root FOLDER` if the repositories are somewhere unusual |
| Chrome does not start | allow it in your sandbox, or set `VCW_CHROME` to a Chrome or Chromium executable |
| a check fails on the fair | it is a bug, not something to design around: say what the line marked FIX says, and offer `--film stock` |
| a check fails on the stock film | it is a bug as well: say what the line marked FIX says, and offer the other format or language, which may pass |

Known limits: made and tested on macOS. Windows and Linux should work but are untested. The readers for Gemini CLI, Hermes, ZCode and Qoder have seen few real logs, or none. How each number is counted: [docs/METHODS.md](docs/METHODS.md). What `facts.json` holds: [docs/DATA.md](docs/DATA.md).
