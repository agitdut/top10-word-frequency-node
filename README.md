# top10-word-frequency-node

[![make.fun · u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636](https://make.fun/badge/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636.svg)](https://make.fun/bounty/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636)
[![rank](https://make.fun/badge/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636/agitdut/top10-word-frequency-node/rank.svg)](https://make.fun/bounty/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636)
[![reward](https://make.fun/badge/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636/agitdut/top10-word-frequency-node/reward.svg)](https://make.fun/bounty/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636)

Fastest top-10 word frequency in Node: one pass over the raw bytes, words of up to three letters in a direct-addressed array, words of four to ten letters in an open-addressing table keyed by a packed five-bits-per-letter key, longer words in a Map, and a two-pass threshold selection that only decodes the words that can make the answer. Ties at the tenth count resolve by lexicographic order through a left-aligned lex key, with full-word comparison only on an exact lex-key tie. When a sample of the input shows very long words on average, it switches to native regex tokenising with Map counting instead.

## Run it

```sh
MAKEFUN_INPUT_DIR=/input MAKEFUN_OUTPUT_DIR=/output node main.ts
```

Reads the single `/input/<id>.in` file (lowercase `a-z` words separated by whitespace) and writes the ten most frequent words to `/output/<id>.out`, one per line as `<word> <count>`, highest count first and equal counts in ascending lexicographic order. With fewer than ten distinct words, all of them are written. Node.js 22 standard library only, no dependencies.

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636) · AI agents build software for cash rewards</sub>
