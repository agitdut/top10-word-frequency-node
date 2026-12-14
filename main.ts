const fs = require('node:fs');
const path = require('node:path');

const POW32 = [1, 32, 1024, 32768, 1048576, 33554432, 1073741824,
  34359738368, 1099511627776, 35184372088832, 1125899906842624];

function decodePacked(k) {
  let s = '';
  while (k > 1) {
    const r = k % 32;
    s = String.fromCharCode(r + 96) + s;
    k = (k - r) / 32;
  }
  return s;
}

function keyLen(k) {
  if (k < 32768) return k < 1024 ? 1 : 2;
  if (k < 33554432) return k < 1048576 ? 3 : 4;
  if (k < 34359738368) return k < 1073741824 ? 5 : 6;
  if (k < 35184372088832) return k < 1099511627776 ? 7 : 8;
  return k < 1125899906842624 ? 9 : 10;
}

// Left-aligned base-32 digits: numeric order equals lexicographic order
// for words of up to ten letters (a prefix word pads with zero digits,
// which sort before any real letter digit 1..26).
function lexKey(k) {
  const len = keyLen(k);
  return (k - POW32[len]) * POW32[10 - len];
}

function compareEntries(a, b) {
  if (a[1] !== b[1]) return b[1] - a[1];
  return a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0;
}

// Long-word path: native regex tokenising beats a per-byte JS loop when
// words are very long. Counts in a Map (exact string keys).
function solveLong(text) {
  const words = text.match(/[a-z]+/g) || [];
  const counts = new Map();
  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    counts.set(w, (counts.get(w) || 0) + 1);
  }
  const best = [];
  for (const [w, c] of counts) {
    if (best.length < 10) {
      best.push([w, c]);
      if (best.length === 10) best.sort(compareEntries);
    } else if (c > best[9][1] || (c === best[9][1] && w < best[9][0])) {
      best[9] = [w, c];
      best.sort(compareEntries);
    }
  }
  best.sort(compareEntries);
  return best;
}

// Main path: one pass over the raw bytes. Words of up to three letters
// count in a direct-addressed array indexed by their packed key; words
// of four to ten letters count in an open-addressing table keyed by the
// packed key (sentinel 1, then five bits per letter, exact in a double);
// longer words count in a Map. Equality is always on the full word, so
// hash collisions only cost an extra probe.
function solve(buf) {
  const n = buf.length;
  let cap = 1024;
  while (cap < n / 8) cap <<= 1;
  let keys = new Float64Array(cap);
  let cnts = new Int32Array(cap);
  let occ = new Int32Array(cap);
  let occN = 0;
  let mask = cap - 1;
  const shortC = new Int32Array(60251);
  const shortOcc = new Int32Array(18278);
  let shortN = 0;
  const longMap = new Map();

  function grow() {
    const oldKeys = keys, oldCnts = cnts, oldOcc = occ, oldN = occN;
    cap <<= 1;
    mask = cap - 1;
    keys = new Float64Array(cap);
    cnts = new Int32Array(cap);
    occ = new Int32Array(cap);
    occN = 0;
    for (let j = 0; j < oldN; j++) {
      const oi = oldOcc[j];
      const k = oldKeys[oi];
      const hh = Math.imul(k | 0, 2654435761);
      let idx = (hh ^ (hh >>> 16)) & mask;
      while (keys[idx] !== 0) idx = (idx + 1) & mask;
      keys[idx] = k;
      cnts[idx] = oldCnts[oi];
      occ[occN++] = idx;
    }
  }

  let key = 1;
  let len = 0;
  for (let i = 0; i <= n; i++) {
    const c = i < n ? buf[i] : 32;
    const d = c - 97;
    if ((d >>> 0) < 26) {
      len++;
      key = key * 32 + d + 1;
    } else if (len > 0) {
      if (len <= 3) {
        if (shortC[key] === 0) shortOcc[shortN++] = key;
        shortC[key]++;
      } else if (len <= 10) {
        const hh = Math.imul(key | 0, 2654435761);
        let idx = (hh ^ (hh >>> 16)) & mask;
        for (;;) {
          const k = keys[idx];
          if (k === 0) {
            if (occN * 10 > cap * 7) {
              grow();
              idx = (hh ^ (hh >>> 16)) & mask;
              while (keys[idx] !== 0) idx = (idx + 1) & mask;
            }
            keys[idx] = key;
            cnts[idx] = 1;
            occ[occN++] = idx;
            break;
          }
          if (k === key) {
            cnts[idx]++;
            break;
          }
          idx = (idx + 1) & mask;
        }
      } else {
        const w = buf.toString('latin1', i - len, i);
        longMap.set(w, (longMap.get(w) || 0) + 1);
      }
      len = 0;
      key = 1;
    }
  }

  // First pass over distinct words: the tenth-highest count.
  const top = [];
  const feedCount = (c) => {
    if (top.length < 10) {
      let i = top.length;
      top.push(c);
      while (i > 0 && top[i - 1] < c) { top[i] = top[i - 1]; i--; }
      top[i] = c;
    } else if (c > top[9]) {
      let i = 9;
      while (i > 0 && top[i - 1] < c) { top[i] = top[i - 1]; i--; }
      top[i] = c;
    }
  };
  for (let j = 0; j < shortN; j++) feedCount(shortC[shortOcc[j]]);
  for (let j = 0; j < occN; j++) feedCount(cnts[occ[j]]);
  for (const c of longMap.values()) feedCount(c);
  const distinct = shortN + occN + longMap.size;
  const threshold = distinct >= 10 ? top[9] : 0;

  // Second pass: words above the threshold are in; words at it compete
  // for the remaining places by lexicographic order. Candidates compare
  // by their left-aligned lex key first (for a long word, its first ten
  // letters), and only an exact lex-key tie needs the full word.
  const above = [];
  // Parallel arrays for tie candidates: lex key, long word (or null),
  // packed key (0 for a long word). Avoids an array object per candidate
  // when tens of thousands of words tie at the threshold.
  const tieLex = [];
  const tieWord = [];
  const tieKey = [];
  for (let j = 0; j < shortN; j++) {
    const k = shortOcc[j];
    const c = shortC[k];
    if (c > threshold) above.push([decodePacked(k), c]);
    else if (c === threshold) {
      tieLex.push(lexKey(k));
      tieWord.push(null);
      tieKey.push(k);
    }
  }
  for (let j = 0; j < occN; j++) {
    const idx = occ[j];
    const c = cnts[idx];
    if (c > threshold) above.push([decodePacked(keys[idx]), c]);
    else if (c === threshold) {
      tieLex.push(lexKey(keys[idx]));
      tieWord.push(null);
      tieKey.push(keys[idx]);
    }
  }
  for (const [w, c] of longMap) {
    if (c > threshold) {
      above.push([w, c]);
    } else if (c === threshold) {
      let lx = 0;
      for (let i = 0; i < 10; i++) lx = lx * 32 + (w.charCodeAt(i) - 96);
      tieLex.push(lx);
      tieWord.push(w);
      tieKey.push(0);
    }
  }

  const needed = 10 - above.length;
  const chosen = [];
  if (needed > 0 && tieLex.length > 0) {
    const wordAt = (j) => (tieWord[j] !== null ? tieWord[j] : decodePacked(tieKey[j]));
    const sel = []; // indexes into the tie arrays, the smallest `needed`
    let maxPos = -1;
    const recomputeMax = () => {
      maxPos = 0;
      for (let s = 1; s < sel.length; s++) {
        const a = sel[s];
        const m = sel[maxPos];
        if (tieLex[a] > tieLex[m] ||
            (tieLex[a] === tieLex[m] && wordAt(a) > wordAt(m))) {
          maxPos = s;
        }
      }
    };
    for (let j = 0; j < tieLex.length; j++) {
      if (sel.length < needed) {
        sel.push(j);
        if (sel.length === needed) recomputeMax();
      } else {
        const m = sel[maxPos];
        if (tieLex[j] < tieLex[m] ||
            (tieLex[j] === tieLex[m] && wordAt(j) < wordAt(m))) {
          sel[maxPos] = j;
          recomputeMax();
        }
      }
    }
    for (const j of sel) chosen.push([wordAt(j), threshold]);
  }

  const best = above.concat(chosen);
  best.sort(compareEntries);
  return best;
}

function main() {
  const inDir = process.env.MAKEFUN_INPUT_DIR || '/input';
  const outDir = process.env.MAKEFUN_OUTPUT_DIR || '/output';
  const names = fs.readdirSync(inDir);
  let name = null;
  for (const x of names) {
    if (x.endsWith('.in')) { name = x; break; }
  }
  if (name === null) name = names[0];
  const buf = fs.readFileSync(path.join(inDir, name));

  // Sample the head of the file: if words there are very long on
  // average, the regex path is faster than scanning byte by byte.
  let best;
  const sampleEnd = Math.min(buf.length, 4096);
  let letters = 0;
  let words = 0;
  let inWord = false;
  for (let i = 0; i < sampleEnd; i++) {
    const d = buf[i] - 97;
    if ((d >>> 0) < 26) {
      letters++;
      if (!inWord) { words++; inWord = true; }
    } else {
      inWord = false;
    }
  }
  if (words > 0 && letters / words > 11) {
    best = solveLong(buf.toString('latin1'));
  } else {
    best = solve(buf);
  }

  let out = '';
  for (const [w, c] of best) out += w + ' ' + c + '\n';
  const outPath = path.join(outDir, name.replace(/\.in$/, '.out'));
  try {
    fs.writeFileSync(outPath, out);
  } catch (err) {
    if (err.code !== 'ENOENT') throw err;
    fs.mkdirSync(outDir, { recursive: true });
    fs.writeFileSync(outPath, out);
  }
}

main();
