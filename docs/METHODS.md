# Methods: what each number means and how it is counted

A film reads only `facts.json` (see DATA.md). It is made from `stats.json`, which holds three kinds of figure, and from what the user said.

| Kind | Meaning | Where |
|---|---|---|
| Observed | Read from a log line or a commit | `tokens.*`, `counts.*`, `time.<profile>.*` |
| Vendor aggregate | A total the tool itself saved after it deleted the detail (for example Claude Code's stats cache, Codex's thread table) | events with `agg: true`, `tokens.aggregate_only_tokens` |
| Estimate | Filled in by a stated rule | `estimates.*`. Two of them go into the total of tokens (section 4), none anywhere else |
| Told | What the user said about a tool, with `--told` | `facts.json` only, marked `told` |

## 1. Events

Collectors turn each tool's files into one stream of small records (`*.events.jsonl.gz`):

- `usage`: one model request. `in` is uncached input, `out` is output including reasoning, `cr` is cache read, `cw5m` and `cw1h` are cache writes by lifetime. `sub` marks a subagent, `ctx` the prompt size.
- `act`: something happened at a moment. `who` is `human`, `agent` or `tool`; `what` is `prompt`, `msg`, `tool_call`, `tool_result`, `turn_start`, `turn_end` or `compact`.
  A call of a skill or a slash command also carries a fingerprint of its name (a hash), to be matched with the user's own ones in Git.
- `edit`: an agent changed a file: lines added and removed, file extension, a hash of the path.
- `session`: one conversation or subagent run.

Duplicates are removed inside each collector by the vendor's own request id (Claude Code repeats one request on several lines; forked Codex threads copy their parent's history).

## 2. Time

Time is rebuilt from event timestamps because no tool records how long anyone sat there.

**Your hours (`human_hours`).** Every prompt you typed, in any tool, opens an interval `[t - pre, t + post]`. Intervals closer than `idle` are joined. The union across all tools is your time, so two tools open at once count once. Two things are removed first: a prompt logged twice (once in a history file, once in a transcript, within a second) counts once, and prompts that arrive like clockwork (the same gap to within 2 s, five in a row, at least 2 minutes apart) are treated as a scheduler, not a person (`drop_metronomic`). Human actions that are not prompts, such as starting a CLI seen in shell history, never create an agent lane.

**Agent-hours (`agent_hours_sum`).** Each session and each subagent is a lane. Inside a lane, events closer than `agent_gap` form one run; a run lasts from its first to its last event plus `tail`. Agent-hours is the sum over lanes, so five agents working for an hour is five agent-hours. `agent_wall_hours` is the union instead (clock time during which at least one agent was working), and `unattended_*` is the part outside your own intervals.

**Longest run (`longest_agent_run`).** The run of one lane with the most work in it; `hours` is that work, not the time from its first event to its last. Two things inside a run are not work: pauses of more than two minutes, and pauses of more than half a minute that come like clockwork (three of the six before and the six after are as long, to within 2 s). An agent that a timer wakes every five minutes for a day and a half, or that looks once a minute whether its subagents are done, would otherwise be the one that never stopped. A step that takes longer than two minutes, such as a long build, is left out with them, so the figure is rather too low. It says nothing about whether the person was there: do not present it as unattended time. `unattended_agent_hours_sum` is the figure for agent work while the person was away.

**Profiles (seconds).**

| Profile | `agent_gap` | `idle` | `pre` | `post` | `tail` |
|---|---|---|---|---|---|
| conservative | 120 | 300 | 30 | 60 | 5 |
| medium | 300 | 900 | 120 | 300 | 15 |
| aggressive | 600 | 1800 | 300 | 600 | 30 |

The honest answer is a range. Conservative counts only time around keystrokes; aggressive assumes you were reading, thinking and reviewing for up to half an hour between prompts.

**Concurrency.** `peak_concurrency_*` is the largest number of lanes alive at one instant. It is fragile, so the headline is `sustained_concurrency_*`: the highest level held without a break for at least 60, 300 and 900 seconds. Use the 900-second figure in public. The 60-second figure can be held by many single-call subagents taking turns rather than by the same agents working side by side; in one independent recount, removing such lanes cut the 60-second figure by about a third while the 15-minute figure did not move. Before counting, `drop_bursts` removes lanes whose events arrive faster than a person or model could produce them (more than 20 per second), which is how imported sessions with one shared timestamp look.

**Review threads.** Some tools start a thread whose only job is to judge whether another agent's step may go ahead (in Codex logs its `thread_source` is `guardian_review`, or its source is a `guardian` subagent). It does no work, and there can be one for nearly every step, so it is left out of agent-hours, the longest run, concurrency and the number of subagents. `counts.review_lanes` says how many there were. Their tokens were really used and stay in the totals.

**Sessions kept going (`juggle`).** This is about the person, not the agents, so it is worked out only from what they entered: prompts in a session of their own. Subagents, automations, clockwork prompts (evenly spaced, like a scheduler's) and messages that an app or another session put in (they open with a wrapper tag) are left out. An answer to a question the agent asked counts as the person's, and `typed_only` holds the same figures without those, as a floor. A session counts if it has at least 3 prompts over at least 5 minutes. If a session starts in the same project with the same tool within 5 minutes after another one there ended for good, the two are one that was cleared or restarted.

`convs_1h` is the largest number of sessions with a prompt inside any 60 minutes, and `peak_hour` that hour. **It is not a number of sessions at one moment**: a line about it carries the day and the clock. A switch is a prompt that goes to another session than the one before it, less than an hour later and on the same day. `facts.together.hour` is `peak_hour`: its number, its cast and its turns come from the same prompts.

**Projects on the same day (`multi_project`).** From the same prompts. A session belongs to the folder it ran in; worktrees belong to their repository, a folder inside another one to the outer one, unless that one only holds others (a home, a folder of projects); temporary folders are none. A folder is a project from 50 prompts or 5 days on, and it was pushed forward on a day with at least 3 prompts. `day_counts` has one digit for each day with a prompt; the longest run is counted on the calendar, so it cannot be read off that string.

**Agents within a day (`crowd.agents_24h`).** The largest number of agents that used a tool inside any 24 hours in a row: sessions and subagents, without review threads and without the ones that only wrote text. **They did not all work at the same moment** (that is `sustained_concurrency_all`), so a line about it says "within 24 hours" and "subagents included". `session_max` is the largest number of subagents under one session, those sent out by its subagents included.

**Agents among themselves (`teamwork`).** Tool calls, told apart by the tool's name: another model asked for advice (`advisor`), a subagent's report (`SubagentHandback`), a rest (`Sleep`), an alarm (`ScheduleWakeup`, `CronCreate`), a question to the person (`AskUserQuestion`), a scripted group (`Workflow`; `agents` are the subagents such a group started). `reviews` are the requests review threads got. Tools name these things differently, and older versions had none of them: a count is a floor.

**What agents say to each other (`teamwork.talk`).** Tasks, reports and messages, each read on one side only. A task is a subagent's session that has a parent; a report is each time that subagent finished (`SubagentHandback`, a completed turn in Codex, elsewhere its last answer or an accepted `StructuredOutput`); a message is a call that writes to an agent already there (`SendMessage`, `send_message` to another session, in Codex `interacted` and `send_message_to_thread`) and did not fail. Not counted: waiting, listing and stopping, what the person writes, review threads, whole new sessions an agent opens, subagents in Hermes, and Codex entries read before their kind was kept, so this is a floor too.

**Work for each prompt (`per_prompt`).** Tool calls over prompts, only over months whose tool calls survive (at least 5% of the busiest month's). Prompts are often known for much longer than what was done with them, so dividing the two totals would come out far too low.

**Days.** A day is a calendar day in one time zone, for everything in the film: this machine's, unless `--tz` names another. `active_days` has any activity, `human_days` has a prompt. `clock` checks the zone and never changes it: with at least 200 prompts, the quietest six hours in a row should start between 21:00 and 07:00. If they do not, `run.py` says so, and the user is asked once.

**Every tool on its own (`tools`).** Who stayed longest is told in days, because they can be checked and hours cannot. `stayed` is every calendar day from the first to the last, both included, whether the tool was used on it or not: a tool used on the 10th and on the 20th was there for 11 days, one that was used on a single day for 1. `origin.days` counts the same way. `days` is on how many of them it was used. If that is less than a tenth of `stayed`, it only dropped in now and then, and `stayed` is those days alone; not if the user or a commit says that it came before its first log, because then nobody knows how often it was used until there. Of two that stayed equally long, the one that was used on more days is in front. Its first day is the earliest sign there is of it: a log, a day its account lists, a commit of the user's it had a hand in, or what the user says. A tool that left no logs is there only if the user tells of it, with the days and hours they remember and no others. Its hours (`hours`) are those of the aggressive profile; for a tool that keeps no record of prompts, the time it was at work. All tools added up can come to more than `hours_all`, because two that were open at once count once there.

**What is missing.** Two gaps are looked for, and the user is asked about them only if they are there: a tool named in three or more of their commits that left no log, and ten or more days (at least a fifth of all days with a commit since the first log) on which they committed something and no agent has a log. The second is usually another computer.

## 3. Tokens

`total = in + out + cr + cw5m + cw1h`. This is every token the models processed, the same total the tools themselves report. `facts.json` carries the total and `out`.

Aggregate-only periods have a total per model but no split. `settle_totals` splits them with the observed mix of the same model and tool, and records how much was split this way in `imputed_split_tokens`.

## 4. What the logs have lost

Tools delete old transcripts, and an answer can break off before its last line is written. The total of tokens is meant to say how much there was, so it has three parts, and `tokens.how` names them:

| Part | Rule | Never does |
|---|---|---|
| `logged` | What section 3 counts | |
| `filled`: days without a log | A day with prompts in a prompt-history file and no usage gets `prompts × tokens per prompt`; the rate comes from the nearest 30 covered days on each side (at least 50 prompts, at most 120 days away). When those days come from a vendor aggregate it is 90 days, because aggregates book a whole long session on the day it started. | Fill inside the window of a vendor aggregate, or a day that has any usage |
| `filled`: answers that broke off | A response whose final usage line was never written shows a handful of output tokens. It gets the mean of the complete responses of the same model, month and agent kind. | Touch input or cache figures |
| `account` | With `--codex-account`, what OpenAI says the account used on which day stands for everything of Codex, and what was logged or filled for Codex is dropped. It covers other machines, the cloud and deleted logs. | Stand for a single day: its days are UTC days |

Nothing else is filled in. A day without a prompt stays empty, and commits, hours, sessions and subagents are only what was found.

`estimates.agent_time_agg` in `stats.json` works out the agent time of periods that are known only from aggregates. It is not in `facts.json`. Hours there are the aggressive profile (`hours`, `hours_high`) with the conservative one as `hours_low`. Days and streak count only days with a logged event, never the padding around a prompt. If the shell history shows a tool started on three or more days that have no logs left, the block is marked `partial`.

**The one day (`day`).** Of all days, the one on which commits, subagents and tokens come to the most together, each measured against its own best day. The three numbers are what was counted on it; its tokens are as logged.

`stats.json` also knows nights, long sittings and weekdays. None of it goes into `facts.json`; only the hours of the day do, for two of the titles, and for the tune of the circus. `prompt_chars` counts what the person typed, without pasted-in tool output or system text. `compactions` counts the times a tool shortened a conversation that had outgrown the model's memory; where a tool logs both the cut and the summary written after it, that is one.

## 5. Code

From the commit list, in `facts.py`. A commit counts when all of these hold:

- it is on a branch or in an archived copy, is not a merge, and is not a rewritten copy of another commit; clones and worktrees are joined by commit id;
- you are the author (your Git e-mail is checked before any agent's name, so a person called Claude is a person), or an agent is, in a project where at least half of all commits are yours;
- its author date, converted to `--tz`, is inside the window.

`fixes` and `features` count commits whose message starts with `fix:` or `feat:` (or a close variant). They are `null` for someone who never writes messages that way.

**Month by month (`growth`).** The same commits by month, in `--tz`. `first` is the first month if its commits lie at least two weeks apart, otherwise the next month with a commit: three days at the end of January are no month to measure from. `times` is cut, never rounded up beyond what it was. `recent` needs half a year of history; before that nearly everything is recent. With fewer than three months there are `weeks` too, Monday to Sunday, so that a short history has a shape as well.

**Own skills (`skills`).** A `SKILL.md`, or a file in the commands folder of a tool (`.claude/commands` and the like), counts as the user's own when over all the history that was read it first appears in a commit that counts as theirs. The same name in several places is one. Left out: imports, commits next to an installer's lock file, vendored, test and template folders. What cannot be told apart: one that was copied from the web by hand and committed. Skills that are in no repository are not seen. `runs` are the times one of them was called in Claude Code, by an agent or with a slash; other tools do not log it.

**Projects left out (`--leave-out`).** What the user names is taken out before anything is counted: its repositories with every clone and worktree (the same remote or the same folder), the sessions that ran in one of its folders with all their subagents, single events in other sessions that happened there, and its pull requests, by asking GitHub for everything but those. The totals that Claude Code writes down for itself (`stats-cache.json`) cannot be split by project, so they are dropped as a whole: days whose logs are gone are then missing. A tool that does not write down where a session ran is reported, because its sessions stay in. If the project's name on GitHub is not known, all pull requests are left out rather than too many counted.

**Projects.** A project is a product. Repositories, clones and worktrees of one count once, and so do siblings of one name (`site`, `site-app`, `site-web`) and names the user calls one (`--same`); a repository that holds two products counts as two if the user says so (`--launched NAME=2`). A project counts when the user committed to it in the period (or, with `--gh`, when a GitHub repository of theirs without a local copy was alive in it). It is `launched` as soon as there is one sign that it reached somebody: a GitHub release, a version tag, a deployment, a home page or Pages site, a published package, or a deploy, release or app-store setup in the repository. A sign is not proof, which is why the user is asked what is missing. Names stay in `data/`, but for those the user ticks for the stock film: they may stand on the plates of one act, without a number.

**Projects at once (`parallel`).** For each month, the projects in which the user typed at least 3 prompts on some day of it; `n` is the mean over all months, rounded.

**Pull requests** come from GitHub's own search counts, through the user's `gh` command, for exactly the same period. `reworked` is only there with `--gh-rounds`: it is read from the history of every merged one: a label that says so (`needs-fix`, `changes requested` and the like) or a review that formally requests changes, then a new commit or a force-push, then the merge. That is one round, however many remarks and commits it took. What people wrote in comments is never read, so a team that sends work back in a comment only is undercounted, and who sent it back, a person or a reviewing agent, is not known. The number of closed ones is left out on purpose: it looks like the number that came back, and is far smaller.

Bulk commits (imports, vendored drops, mass renames) count as commits but add no lines or files. Generated files and lockfiles never add lines. `languages` counts source and test files only. `ai_share` is the share of commits that carry an agent's trailer or name.

## 6. Equivalents, titles and moments

All three are tables in `rules.py`, evaluated on the finished `facts.json` figures. An equivalent is a unit and a range: it appears only when its value falls inside the range, so "0.01 jumbo jets" cannot happen, and `how` states the arithmetic. To add one, add a row and a line in `tests/test_facts.py`.

There are ten titles. Each stands for one strength, never for how little somebody has used. The first one that is earned, from the top, is the title, unless the user picks another one they have earned (`--title`); the line under it is the user's own figure.

| Title | Earned with |
|---|---|
| 一人成军, `ARMY OF ONE` | 1,000 subagents |
| 午夜战神, `MIDNIGHT LEGEND` | a hundred hours between midnight and 5 AM, or three if that is a fifth of all the logged ones |
| 闻鸡起舞, `DAWN PATROL` | the same between 5 and 9 AM |
| 一呼百应, `SAY THE WORD` | 20 tool calls per prompt on average, over 10 prompts or more; one 步 in the Chinese line is one tool call |
| 风雨无阻, `RAIN OR SHINE` | 14 days in a row |
| 分身有术, `EVERYWHERE AT ONCE` | 4 projects in one day |
| 点石成金, `GOLDEN TOUCH` | 3 projects launched |
| 运筹帷幄, `MASTERMIND` | one agent at work for 3 hours without a real pause |
| 独门秘籍, `SECRET SAUCE` | 5 skills of their own |
| 一战成名, `OVERNIGHT SENSATION` | everybody else: the tokens, commits or tool calls of the best day |

The share of input that came out of a cache is no strength to go by: it is very high with every tool that reports it, so it says something about the tool and nothing about the person.

## 7. What cannot be recovered

Tools delete old transcripts (Claude Code after 30 days by default). Where only a vendor aggregate survives, per-day detail is unreliable; where nothing survives, the period is a gap and is listed in `coverage`. What an earlier run read is kept, though: a session or a project that is no longer on this machine is carried over into the new reading, one that is still there is taken as it is read now. Time spent in tools that keep no local log (web chat, some IDE assistants) is not counted, unless the user tells of it.
