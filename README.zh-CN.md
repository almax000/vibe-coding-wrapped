# Vibe Coding Wrapped

[English](README.md)

把你和编程 agent 一起写代码的这段时间，拍成一支带配乐的短片：一座夜里的游乐场，一个长镜头走到底。它是一个 Skill，由你自己的 agent 读本机日志、统计、出片。

[![在 B 站看这支影片](docs/play-zh.jpg)](https://www.bilibili.com/video/BV13g2tzAErL)

*这是我自己的那支，94 秒，用的是我的真实数据。*

## 做一支你的

对你的编程 agent 说：

> 安装 https://github.com/almax000/vibe-coding-wrapped 这个 Skill，给我做一支 Vibe Coding Wrapped。

也可以自己装，然后直接说要做 Vibe Coding Wrapped（在 Claude Code 里也可以输入 `/vibe-coding-wrapped`）：

```bash
git clone https://github.com/almax000/vibe-coding-wrapped ~/.claude/skills/vibe-coding-wrapped
```

这是 Claude Code 的目录。Codex、Gemini CLI、OpenCode、Cursor、Pi 用 `~/.agents/skills/vibe-coding-wrapped`，Antigravity 用 `~/.gemini/config/skills/vibe-coding-wrapped`。

agent 读日志之前会先问你，统计完再问一次，没问清楚就不开工；最后给你一支约 40 到 100 秒的 MP4 和一张封面。做整个生涯还是某一年，横版（16:9）还是竖版（9:16），中文还是英文，都由你选。片尾要不要保留这个仓库的地址，也由你定。

需要 Python 3.10+、Node 20+、Chrome 或 Chromium、ffmpeg。缺什么，agent 会查出来告诉你。

## 统计什么

全部的画面都在这里。你的影片最多用其中 13 幕，挑你的数字最突出的。

![影片的全部画面](docs/scenes-zh.jpg)

*这张图和下一张图里的数字是虚构的，你的数字来自你自己的日志。*

- **agent：** 能读 Claude Code、Codex、Pi、OpenCode、Gemini CLI、Hermes、ZCode、Qoder 的日志。用过别的，告诉 agent 从哪天用到哪天就行。
- **干的活：** 时长、各模型的 Token、项目、子代理、提交；你同意查 GitHub 的话，还有 PR。
- **你的称号：** 一共十个，每个对应一种长处，下面写着你靠哪个数字拿到它。拿到好几个，可以自己挑一个放进影片。

![十个称号](docs/titles-zh.jpg)

只用一个 agent 写了三周，也能出一支完整的片子。没有数据的段落会自动略过。

时长是估算的，因为没有工具记录它。影片里用的是估算范围的上限，agent 会把整个范围告诉你。[每个数字怎么算](docs/METHODS.md)（英文）。

## 数据留在你手里

- 什么都不上传，没有服务器，也没有埋点。
- 你输入过的内容不保存，你改过的文件叫什么也不保存。影片里只有数字，以及工具和模型的名字；项目名和 Skill 名要你逐个点头才会出现。
- 统计不用联网。这个 Skill 只有两件事会联网，而且都要你分别同意：向 GitHub 查这台电脑上和你账号里的仓库，以及你的 PR；向 OpenAI 查你 Codex 账号的 Token 用量。画影片的时候，Chrome 可能会自己向 Google 取一把公钥，这个请求里没有你的任何信息。电脑上缺程序的话，agent 会先告诉你，再去下载。
- 不想留痕迹的项目，统计之前就会剔除。只有它的名字、文件夹和地址记在那个私密文件夹里，下次好继续剔除。

存影片的那个文件夹，里面的信息比影片多，比如你的项目名和路径。要分享就发影片，别发文件夹。

## 目前的限制

在 macOS 上开发和测试，Windows 和 Linux 还没测过。数据特别少时，做出来的是另一支马戏团影片，往往只有半分钟，也没有封面。Gemini CLI、Hermes、ZCode、Qoder 的真实日志见得很少，有的还没见过。

## 许可

[MIT](LICENSE)，随便用，随便改。字体用 [SIL Open Font License](video/engine/fonts/NOTICE.txt)。这是一个独立项目，和它统计的那些工具的厂商没有关系。
