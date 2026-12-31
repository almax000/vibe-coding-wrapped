# Vibe Coding Wrapped

[中文说明](README.zh-CN.md)

Your time with coding agents, as a short film with music: a fair at night, in one long shot. It is a skill. Your own agent reads the logs on your computer, counts, and renders the film.

[![Watch the film on YouTube](docs/play-en.jpg)](https://www.youtube.com/watch?v=5CVKOIFqwAo)

*This one is my own film, 94 seconds long, with my real numbers.*

## Get your film

Tell your coding agent:

> Install the skill from https://github.com/almax000/vibe-coding-wrapped and make my Vibe Coding Wrapped.

Or put it there yourself, and then ask for your Vibe Coding Wrapped (in Claude Code you can also type `/vibe-coding-wrapped`):

```bash
git clone https://github.com/almax000/vibe-coding-wrapped ~/.claude/skills/vibe-coding-wrapped
```

That is the folder of Claude Code. For Codex, Gemini CLI, OpenCode, Cursor and Pi it is `~/.agents/skills/vibe-coding-wrapped`, for Antigravity `~/.gemini/config/skills/vibe-coding-wrapped`.

Your agent asks before it reads anything, asks once more when it has counted, and does not start before you have answered. Then it hands you an MP4 of about 40 to 100 seconds and a cover. You choose: everything so far or one year, landscape (16:9) or portrait (9:16), English or Chinese. You also choose whether the end of the film keeps the address of this repository.

It needs Python 3.10+, Node 20+, Chrome or Chromium, and ffmpeg. Your agent checks and tells you what is missing.

## What is counted

These are all the scenes there are. Your film has up to 13 of them, the ones your numbers are best at.

![All the scenes of the film](docs/scenes-en.jpg)

*The numbers in this picture and in the next one are invented. Yours come from your logs.*

- **Agents:** Claude Code, Codex, Pi, OpenCode, Gemini CLI, Hermes, ZCode and Qoder leave logs that can be read. If you have used another one, tell your agent from when to when.
- **Work:** hours, tokens by model, projects, subagents, commits, and pull requests if you let it ask GitHub.
- **Your title:** one of ten, each for one strength, with the figure you earned it with. If you have earned several, pick the one for the film.

![The ten titles](docs/titles-en.jpg)

Three weeks with one agent make a whole film too. The film leaves out what there are no figures for.

Hours are an estimate, because no tool records them. The film shows the upper end of it, and your agent tells you the whole range. [How every number is counted](docs/METHODS.md).

## Your data stays with you

- Nothing is uploaded. There is no server and no tracking.
- What you typed is not kept, and neither are the names of the files you worked on. The film shows numbers, and the names of tools and models. A project or a skill is named only if you say yes to that name.
- Counting works without the network. The skill uses it for two things only, and only after a yes to each: asking GitHub about the repositories on your computer and in your account, and about your pull requests; and asking OpenAI for the token count of your Codex account. While the film is drawn, Chrome may fetch a public key of its own from Google; there is nothing of yours in that request. If a program is missing, your agent tells you before it downloads it.
- A project you want no trace of is taken out before anything is counted. Only its name, folder and address stay in the private folder, so that it is left out next time too.

The folder the film is saved in holds more than the film does, such as the names and paths of your projects. Send people the film, not the folder.

## Known limits

Made and tested on macOS; Windows and Linux are untested. With very little data you get another film, a circus: often only half a minute long, and without a cover. The readers for Gemini CLI, Hermes, ZCode and Qoder have seen few real logs, or none.

## Licence

[MIT](LICENSE): use it and change it as you like. The fonts are under the [SIL Open Font License](video/engine/fonts/NOTICE.txt). This is an independent project, not connected with the makers of the tools it counts.
