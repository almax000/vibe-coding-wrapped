# facts.json: the data contract

`facts.json` is the only data a film may use. `scripts/vcw/facts.py` writes it from `stats.json` and the commit list. It never holds prompt text, file names, paths, account names or e-mail addresses. Names of the user's skills and projects are in it only one by one, if the user said yes to that name. There is no money in it: no film of this skill says what anything cost.

## Three rules

1. **`null` means unknown, `0` means zero.** Never show a `null`, and never show it as 0. `have.<block>.state` says which blocks can be used.
2. **It says how each number is known.** Commits, lines, prompts, days, sessions and subagents are counted, with nothing added for lost logs. How long a tool was there (`tools[].stayed`) and where it all began (`origin.days`) are calendar days from the first to the last, both included, not days worked. Three things are not counts, and say so:
   - *Hours* are an estimate, because no tool records how long a person sat there: `time.hours` is the generous reading, and `hours_low` to `hours_high` is the range.
   - *The token total* also covers what the logs have lost: `tokens.how` splits it into what was logged, what was filled in for days with prompts and no log, and what Codex says about its account. `tokens.observed` is the logged part alone; `out`, `requests`, `models`, `by_month` and `busiest_day` belong to that.
   - *What the user said* (`--told`) is taken as said and marked `"told"`. Nothing is ever filled in for them.
3. **Everything is inside `window`.** Every number, Git included, covers `window.since` to `window.until` and nothing else.

There is nothing in it about how late the user worked, how long they sat there or on which weekday: the film is about the agents, not about somebody's habits.

## Shape

```jsonc
{
  "schema": "vcw.facts/2",
  "made_at": "2026-12-21T09:00:00+00:00",
  "tz": "Asia/Tokyo",           // one zone for everything: this machine's, or the one the user named
  "window": { "kind": "year" /* year | career | custom */, "since": "2026-01-01", "until": "2026-12-21", "year": 2026 /* null unless kind is year */ },
  "size": "light",            // tiny | light | regular | heavy: how much there is to tell
  "have": {                    // one entry per block below
    "time":     { "state": "ok",   "why": null },
    "code":     { "state": "none", "why": "no commits by you in this window" },
    "tokens":   { "state": "partial", "why": "Qoder logged no token counts" }
  },
  "span": { "first": "2026-11-03", "last": "2026-11-23", "days": 21 /* first to last, inclusive */, "active_days": 9,
            "streak": { "n": 2, "from": "2026-11-03", "to": "2026-11-04" } },
  "origin": { "tool": "Cursor", "ym": "2026-03", "days": 268 /* from then to the last day, both included */ },   // where it began, if that was before the first log that is left; state none if not
  "agents": [                  // coding agents only (a web chat is never read); most hours first; [0] is the lead
    { "id": "claude-code", "name": "Claude Code", "color": "#ff7038", "lead": true, "hours": 11.3, "share": 1.0 /* of the sum over agents */,
      "days": 9, "first": "2026-11-03", "last": "2026-11-23",
      "active": { "from": "2026-11-03", "bits": "110000100101000010101" /* one character a day, first to last; 1: used that day */ }, "tokens": 15366982 /* null if not logged */ }
  ],
  "tools": [                   // the same tools in the order in which they came, and those the user told about. For anything that runs along time
    { "id": "cursor", "name": "Cursor", "color": "#ff5fa8", "first": "2026-03-01" /* the first sign: a log, its account, a commit it had a hand in, or what the user says */, "last": "2026-05-31",
      "days": 40 /* on which it was used */, "stayed": 92 /* from the first to the last, both included; the days it was used, if those are less than a tenth of them */, "about": true /* the days are what the user remembers */, "how": "told" /* logs | account | told */, "active": null /* as in agents; null if told */,
      "hours": 90, "hours_how": "told" /* typed: the user was at it | running: the tool keeps no record of prompts, so the time it was at work | told */ }
  ],
  "time": { "hours": 11.3, "hours_low": 6.0, "hours_high": 11.3, "agent_hours": 9.3 /* sessions and subagents added up */,
            "hours_told": 90 /* on top of it, for tools without logs */, "hours_all": 101 /* both, in whole hours: the number for the screen */ },
  "rhythm": { "hod": [/* 24 numbers, one per hour of the day: the circus makes its tune from them. Never for the screen, except as the line under two of the titles */] },
  "together": { "hour": { "sessions": 3 /* the most sessions the user answered in within one hour */, "date": "2026-11-19", "from": "14:08", "to": "15:08", "switches": 10 /* times they went from one to another in it */,
                          "crew": ["claude-code", "claude-code", "codex"] /* the agent of each session */, "turns": [0, 1, 2, 1, 0, 1, 0, 2, 0, 2, 1] /* which session they were in, one entry a move: play it back */ },
                "switches": 61 /* over the whole period */, "switches_day": { "n": 17, "date": "2026-11-19" } /* the day with the most */,
                "peak": 1 /* agents working at once, the subagents they sent out included, held for 15 min; 1 if never more */, "peak_date": "2026-11-19", "sessions": 9 /* conversations, subagents left out */, "subagents": 0 /* sent out by agents */,
                "longest_run_h": 1.4, "prompts": 72, "prompt_chars": 5120 /* typed by the person */, "tool_calls": 421,
                "compactions": 0 /* conversations that outgrew the model's memory and carried on */,
                "agents_24h": { "n": 5, "from": "2026-11-18", "to": "2026-11-19" } /* agents that used a tool within one stretch of 24 hours, subagents included. NOT at once: that is peak */,
                "squad": { "n": 3, "date": "2026-11-19" } /* the most subagents one session sent out; null if none */,
                "per_prompt": { "tool_calls": 5.8, "from": "2026-11", "to": "2026-11" } /* tool calls for each prompt, over the months in which both are known. Never divide the totals yourself */ },
  "juggle": { "days": "1213112" /* one digit for each active day: projects pushed forward that day. Days off are left out, so never read a run off it */, "active_days": 7, "days_2plus": 3 /* days with two projects or more */, "names": null /* of the fullest day: the projects whose name the user ticked, the busiest first */,
              "longest_run": 2 /* such days, one after the other on the calendar */, "longest_run_at": 1 /* where in "days" that run begins */, "day_max": { "n": 3, "date": "2026-11-14" } },   // state none below two such days
  "team": { "talk": 52 /* times one agent had something to say to another: gave it a task, brought back a report, sent a message. Reviews are not in it */, "handbacks": 9 /* reports delivered with the tool for it: not all there were, and in talk already */, "advice": 4 /* times another model was asked to look over the work */, "advice_by_subagents": 1 /* of these */,
            "reviews": 0 /* steps judged by a second agent before they went ahead */, "workflows": { "calls": 2, "agents": 14 /* sent out by them */ }, "naps": 3, "alarms": 1 /* set for themselves */,
            "questions": 6 /* asked to the person */ },
  "tokens": { "total": 15366982 /* everything that can be known */, "observed": 15366982 /* what was logged */, "how": { "logged": 15366982, "filled": 0, "account": 0 }, "out": 322855 /* written by the agents */, "requests": 421,
              "models": [ { "name": "Sonnet 4.5", "tokens": 15366982, "share": 1.0 /* of what was logged */ } ], "models_used": 1,
              "busiest_day": { "date": "2026-11-19", "tokens": 2753026 }, "by_month": [ { "m": "2026-11", "tokens": 15366982 } ] },
  "code": { "commits": 40, "lines_added": 5210, "lines_deleted": 900, "files_created": 61, "ai_commits": 22 /* that name an agent as author or co-author */, "ai_share": 0.55,
            "languages": [ { "name": "TypeScript", "lines": 3100 } ], "projects": 2 /* products: siblings of one name are one */, "launched": 1 /* out in the world */, "explorations": 1 /* the rest */,
            "parallel": { "n": 3, "mean": 2.8, "months": [2, 3, 3], "from": "2026-09", "least": 3 } /* projects on the go within one month, on average: with 3 prompts or more on some day of it. null below two */,
            "fixes": 9, "features": 14 /* commits that say so: "fix: ...", "feat: ..." */,
            "prs": { "opened": 12, "merged": 9, "reworked": null /* of the merged ones: sent back and changed first. Only with --gh-rounds */, "rounds": null /* how often, all together */ } /* null unless the user agreed to --gh */, "active_days": 8, "busiest_day": { "date": "2026-11-12", "commits": 9 } },
  "day": { "date": "2026-11-19", "commits": 9, "subagents": 0, "tokens": 2753026, "tool_calls": 118 } /* the one day on which the first three come to the most together, each against its own best day; the tool calls of that day are only added. Tokens as logged */,
  "growth": { "months": [ { "ym": "2026-01", "commits": 29, "partial": false }, { "ym": "2026-02", "commits": 76, "partial": true /* the window ends inside it */ } ] /* first to last, empty months too */,
              "first": { "ym": "2026-01", "n": 29 } /* the month to measure from */, "peak": { "ym": "2026-02", "n": 76 }, "times": 2.6 /* peak over first; null if the first is the best */,
              "recent": { "days": 90, "n": 60, "share": 0.57 } /* null with less than half a year of history */,
              "weeks": [ { "from": "2026-01-05", "commits": 11 }, { "from": "2026-01-12", "commits": 18 } ] /* by the week, from Monday, if there are fewer than three months; otherwise null */, "week": { "from": "2026-01-12", "n": 18 } /* the best of them */ },   // state none if all commits lie in one month and fewer than three weeks
  "skills": { "made": 3 /* skills and custom commands the user wrote */, "revisions": 9 /* later commits that changed one */, "runs": 280 /* calls of the user's own ones; null if no log tells */,
              "top": { "runs": 196, "name": null }, "names": null /* those made in this period whose name the user ticked, the most used first; top.name: likewise */ },
  "equivalents": [             // comparisons that are already worked out and already sensible for this person's size
    { "id": "coffee-dates", "value": 9, "en": "9 coffee dates, if every session were one", "zh": "如果每次会话都是一次咖啡约会，你们约了 9 次", "uses": ["together.sessions"], "how": "sessions" }
  ],
  "titles": [                  // those that were earned, the first one is the title (the user may have picked it, --title); never empty: "star" is always the last
    { "id": "star", "en": "OVERNIGHT SENSATION", "zh": "一战成名", "why_en": "2.8 million tokens in one day", "why_zh": "一天 275 万 Token", "uses": ["day.tokens"] }
  ],
  "moments": [                 // what is worth a scene for this person, strongest first; use it to choose scenes
    { "id": "lead", "strength": 0.9, "uses": ["agents.0"], "note": "one agent did everything: a duet" }
  ]
}
```

A block whose state is `none` is present with every field `null` (lists are empty), so reading it never throws. `state: "partial"` means the numbers are true but incomplete; `why` says what is missing, in one sentence you can repeat to the user. In `team`, a kind that never happened is 0. A partial block may still hold single fields that are `null`: ZCode and Qoder keep no record of when the person typed, so their `agents[].hours` and `share` are `null`, and with only those tools `time.hours` is `null` too while `time.agent_hours` may be known.

`size`: `tiny` under 5 hours or under 4 active days; `light` under 40 hours; `heavy` from 800 hours; otherwise `regular`. When the person's hours are unknown, agent hours stand in.

For `career`, `window.since` is the first day with an agent log or a commit. No text holds a slash, a backslash or an `@` (only `schema` and `tz` may have a slash); `facts.py` refuses to write the file otherwise. A model whose name is not made of known words is called "Other model".
