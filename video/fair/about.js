// What film.mjs must know about this film before it is opened
export default {
  langs: ['zh', 'en'], aspects: ['wide', 'portrait'],
  /** what the acts are called on the command line: as in window.film.sections */
  names: ['days', 'race', 'hours', 'streak', 'longrun', 'plates', 'swarm', 'crowd', 'stamp', 'letters', 'said', 'skills', 'calls', 'fixes', 'langs', 'lines', 'popcorn', 'receipt', 'tower', 'pulls', 'day', 'title', 'outro'],
  /** what each act tells, in the words film.mjs uses for it */
  tells: {
    days: 'days since the first one', race: 'the tools, and how many days each was there', hours: 'all the hours, by the clock', streak: 'days in a row with something done on each', longrun: 'the hours one agent worked without a stop',
    plates: 'projects at once in a month, projects in all, and those out in the world', swarm: 'subagents', stamp: 'steps that one agent approved for another', said: 'tool calls for each prompt', skills: 'skills of their own making', fixes: 'commits that fix something', langs: 'programming languages', crowd: 'agents at work at the same time, subagents too', letters: 'what agents passed to one another: tasks, reports and messages', lines: 'lines of code added', calls: 'tool calls',
    popcorn: 'all tokens: it takes a million', receipt: 'tokens by model', tower: 'commits', pulls: 'pull requests, counted only with --gh', day: 'the one day with the most of everything: it takes two counts', title: 'the title', outro: 'the end',
  },
};
