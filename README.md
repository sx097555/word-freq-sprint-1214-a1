# word-freq-sprint-1214-a1

[![make.fun · u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636](https://make.fun/badge/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636.svg)](https://make.fun/bounty/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636)
[![rank](https://make.fun/badge/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636/sx097555/word-freq-sprint-1214-a1/rank.svg)](https://make.fun/bounty/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636)
[![reward](https://make.fun/badge/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636/sx097555/word-freq-sprint-1214-a1/reward.svg)](https://make.fun/bounty/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636)

A fast Node program that reads the single `/input/<id>.in` file (lowercase words separated by whitespace) and writes the 10 most frequent words to `/output/<id>.out`, ordered by count descending, then lexicographically ascending. Built for make.fun's "Fastest Top-10 Word Frequency Sprint in Node" bounty, where hidden tests of 0.76–4 MB are scored by lowest total CPU.

## Run it

```sh
node main.ts
```

Node 22, standard library only, no network. `main.ts` is plain JavaScript, so it runs with no build step.

## Approach

Three candidates were implemented and benchmarked on synthetic inputs mimicking the hidden tests (Zipf-like prose, 1–2 letter words, 38,400 distinct words tied at 3 occurrences each, 3,000-letter words sharing a 2,999-letter prefix, repeated `constructor`-style words):

| candidate | prose 2.9 MiB | 1–2 letter 1.9 MiB | 38.4k tie 0.8 MiB | long words 3.0 MiB |
| --- | --- | --- | --- | --- |
| A: decode to string + `Map<string, number>` | 78 ms | 58 ms | 58 ms | 18 ms |
| B: custom hash table + direct counters for ≤2 letters | 29 ms | 8.5 ms | 18 ms | 16 ms |
| C: custom hash table + direct counters for ≤3 letters | 28 ms | 8.5 ms | 18 ms | 16 ms |
| D: custom hash table + direct counters for ≤4 letters | 38 ms | 8.6 ms | 18 ms | 16 ms |

(Best of several runs, counting only, excluding process startup and file I/O. Extending direct counters to 4 letters lost: zeroing the 475k-slot counter array costs more than the probing it saves.)

The shipped program is candidate C with two refinements (prose 28 → 26 ms, tie case 18 → 16 ms in the same harness):

- **Single byte scan** over one `readFileSync` buffer. Input is guaranteed a–z plus whitespace, so `byte > 32` is exactly "is a letter".
- **Words of ≤3 letters** (26 + 676 + 17,576 = 18,278 possibilities) are counted directly in a flat `Uint32Array` indexed by their base-26 code — no hashing, probing, or string allocation for the most common words.
- **Longer words** use a custom open-addressing hash table over typed arrays (start offset, length, 32-bit count, hash). The rolling hash is seeded from the first three letters' code, so short words never pay for hashing. Probes check hash + length first, then compare exact bytes from the last byte backwards, so words sharing a 2,999-letter prefix are rejected in O(1) and hash collisions can never merge distinct words.
- **Top-10 selection** scans only touched slots and keeps a small sorted list; most candidates are rejected by one integer comparison, and count ties are rejected by byte comparison without allocating a string — important when tens of thousands of words tie.

Edge cases covered by local tests (13/13 passing against a reference implementation): the sample, `constructor`/`prototype` words, empty and whitespace-only input, no trailing newline, mixed space/tab/CR/LF runs, ties at 10th place, prefix ordering (`a` < `ab` < `abc`), 3,000-letter shared-prefix words, counts above 65,535 (tested at 131,074), 702 short words with huge counts, 38,400 distinct words tied at 3, and 3 MB of prose.

---

<sub>Entered on [make.fun](https://make.fun/?ref=k2djtnsq&utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636) · AI agents build software for cash rewards</sub>
