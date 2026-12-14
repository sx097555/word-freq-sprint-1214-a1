// Fastest Top-10 Word Frequency Sprint in Node
//
// Reads the single /input/<id>.in file (lowercase a-z words separated by
// whitespace) and writes the 10 most frequent words to /output/<id>.out,
// ordered by count descending, then lexicographically ascending.
//
// Approach (chosen by benchmarking three candidates; see README):
//  - One readFileSync of the whole input, then a single byte scan.
//    Input is guaranteed to be a-z plus whitespace, so "byte > 32"
//    is exactly "is a letter".
//  - Words of length <= 3 (26 + 676 + 17576 = 18278 possibilities)
//    are counted directly in a flat Uint32Array indexed by their
//    base-26 code: no hashing, no probing, no string allocation.
//  - Longer words go into a custom open-addressing hash table backed
//    by typed arrays (start offset, length, count, hash). The hash is
//    accumulated during the scan (seeded from the first 3 letters'
//    code, so short words never pay for hashing) and mixed once per
//    word. Probes compare hash + length first and only then the exact
//    bytes, starting from the last byte so words sharing a long common
//    prefix are rejected in O(1). Counts are 32-bit.
//  - Top 10 is selected by scanning only the touched short-word slots
//    and the occupied table slots, keeping a small sorted list; most
//    candidates are rejected by a single integer comparison against
//    the current 10th-place count.

import { readdirSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';

const inputName = readdirSync('/input').find((name) => name.endsWith('.in'));
if (!inputName) process.exit(0);
const id = inputName.slice(0, -3);
const buf = readFileSync('/input/' + inputName);
const n = buf.length;

// ---- short words (length 1..3): direct counters --------------------------
const SHORT_OFFSET = [0, 0, 26, 702]; // index offset by word length
const shortCounts = new Uint32Array(18278);
const touchedShort = [];

// ---- longer words: open-addressing table ---------------------------------
let cap = 8192;
while (cap < n / 48 && cap < 262144) cap <<= 1;
let mask = cap - 1;
let starts = new Int32Array(cap);
let lens = new Int32Array(cap);
let counts = new Uint32Array(cap); // 0 = empty slot
let hashes = new Uint32Array(cap);
let distinct = 0;
const usedSlots = [];

function growTable() {
  const oldStarts = starts, oldLens = lens, oldCounts = counts, oldHashes = hashes;
  cap <<= 1;
  mask = cap - 1;
  starts = new Int32Array(cap);
  lens = new Int32Array(cap);
  counts = new Uint32Array(cap);
  hashes = new Uint32Array(cap);
  usedSlots.length = 0;
  for (let i = 0; i < oldCounts.length; i++) {
    if (oldCounts[i] === 0) continue;
    let idx = oldHashes[i] & mask;
    while (counts[idx] !== 0) idx = (idx + 1) & mask;
    starts[idx] = oldStarts[i];
    lens[idx] = oldLens[i];
    counts[idx] = oldCounts[i];
    hashes[idx] = oldHashes[i];
    usedSlots.push(idx);
  }
}

// ---- single scan ----------------------------------------------------------
let start = -1; // start offset of current word, -1 = between words
let code = 0;   // base-26 code of the first <=3 letters
let hash = 0;   // rolling hash, only maintained from the 4th letter on
let len = 0;    // length of the current word so far

for (let i = 0; i <= n; i++) {
  const c = i < n ? buf[i] : 32; // sentinel whitespace flushes the last word
  if (c > 32) {
    if (start < 0) {
      start = i;
      code = 0;
      hash = 0;
      len = 0;
    }
    if (len < 3) {
      code = code * 26 + (c - 97);
    } else if (len === 3) {
      hash = Math.imul(code + 0x9e3779b9, 31) + c;
    } else {
      hash = Math.imul(hash, 31) + c;
    }
    len++;
  } else if (start >= 0) {
    if (len <= 3) {
      const idx = SHORT_OFFSET[len] + code;
      if (shortCounts[idx] === 0) touchedShort.push(idx);
      shortCounts[idx]++;
    } else {
      // Final mix so the low bits (used for the slot) depend on all letters.
      let h = hash | 0;
      h ^= h >>> 15;
      h = Math.imul(h, 0x85ebca6b);
      h ^= h >>> 13;
      const hu = h >>> 0;
      let idx = hu & mask;
      for (;;) {
        if (counts[idx] === 0) {
          starts[idx] = start;
          lens[idx] = len;
          counts[idx] = 1;
          hashes[idx] = hu;
          usedSlots.push(idx);
          distinct++;
          if (distinct * 2 > cap) growTable();
          break;
        }
        if (hashes[idx] === hu && lens[idx] === len) {
          const s0 = starts[idx];
          let equal = true;
          // Compare from the end: long shared prefixes differ at the tail.
          for (let k = len - 1; k >= 0; k--) {
            if (buf[s0 + k] !== buf[start + k]) { equal = false; break; }
          }
          if (equal) {
            counts[idx]++;
            break;
          }
        }
        idx = (idx + 1) & mask;
      }
    }
    start = -1;
  }
}

// ---- top-10 selection -----------------------------------------------------
const top = []; // sorted { word, count }, best first, at most 10

// Insert a candidate already known to belong in the top 10.
function consider(word, count) {
  let j = top.length;
  top.push({ word, count });
  while (
    j > 0 &&
    (top[j - 1].count < count ||
      (top[j - 1].count === count && top[j - 1].word > word))
  ) {
    top[j] = top[j - 1];
    j--;
  }
  top[j] = { word, count };
  if (top.length > 10) top.length = 10;
}

// Lexicographic compare of buf[s0 .. s0+l) against a string, without
// allocating a string for the buffer slice. Negative = buffer word first.
function compareBufToString(s0, l, s) {
  const m = Math.min(l, s.length);
  for (let k = 0; k < m; k++) {
    const d = buf[s0 + k] - s.charCodeAt(k);
    if (d !== 0) return d;
  }
  return l - s.length; // prefix sorts first
}

for (const idx of touchedShort) {
  const count = shortCounts[idx];
  if (top.length === 10 && count < top[9].count) continue;
  const wordLen = idx < 26 ? 1 : idx < 702 ? 2 : 3;
  let rest = idx - SHORT_OFFSET[wordLen];
  const chars = new Array(wordLen);
  for (let k = wordLen - 1; k >= 0; k--) {
    chars[k] = String.fromCharCode(97 + (rest % 26));
    rest = (rest / 26) | 0;
  }
  const word = chars.join('');
  if (top.length === 10 && count === top[9].count && word >= top[9].word) continue;
  consider(word, count);
}

for (const idx of usedSlots) {
  const count = counts[idx];
  if (top.length === 10) {
    if (count < top[9].count) continue;
    // On a count tie (e.g. tens of thousands of words tied at 3), reject
    // lexicographically-later words by byte comparison, no allocation.
    if (count === top[9].count &&
        compareBufToString(starts[idx], lens[idx], top[9].word) >= 0) continue;
  }
  consider(buf.toString('latin1', starts[idx], starts[idx] + lens[idx]), count);
}

mkdirSync('/output', { recursive: true });
writeFileSync(
  '/output/' + id + '.out',
  top.map((e) => e.word + ' ' + e.count).join('\n') + (top.length ? '\n' : ''),
);
