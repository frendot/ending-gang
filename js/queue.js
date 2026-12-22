// Level queue (build spec 9.2-9.4): review fill, house balance, seeded order, returns. Pure functions, no DOM.
// All choices use the seeded rng passed in (rule 10, D14). Never Math.random.
import { seedFrom } from './rng.js';

export function hashStr(s) { let h = 0x811c9dc5; for (const ch of String(s)) { h ^= ch.codePointAt(0); h = Math.imul(h, 0x01000193); } return h >>> 0; }
export const runSeed = (pid, level, playCount) => seedFrom(hashStr(pid) ^ level ^ playCount);
export const PAIRS = {}; // level 2 pair katze/kaetzchen removed 2026-12-22 (Kaetzchen replaced by Leibchen); level 6 pair ente/entchen removed earlier
export const FORCED_REVIEW = { 6: 'ente' };

function shuffled(rng, arr) { const a = arr.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
export function runOk(houses, max = 2) { let run = 0; for (let i = 0; i < houses.length; i++) { run = i && houses[i] === houses[i - 1] ? run + 1 : 1; if (run > max) return false; } return true; }
const isActive = (w) => !w || (w.status !== 'gelernt' && w.status !== 'recheck');

// ctx: { nouns, words: {id: state}, topNext: [], lastMissedPeeked: [], playedLevels: [n], today: 'YYYY-MM-DD', shares: CONFIG.HOUSE_SHARE }
export function buildLevel(level, reviewCount, ctx, rng, opts = {}) {
  const log = {};
  const byId = Object.fromEntries(ctx.nouns.map((n) => [n.id, n]));
  const W = (id) => ctx.words[id] || null;
  const house = (id) => byId[id].article;
  const played = new Set(ctx.playedLevels || []);
  const newIds = ctx.nouns.filter((n) => n.level === level && isActive(W(n.id))).map((n) => n.id);
  if (newIds.length < ctx.nouns.filter((n) => n.level === level).length) log.replaySkippedGelernt = true;
  // Review pool: active words of lower levels that the kid has met (in the book) or whose level was played (BA-05).
  // fb7f: in the Pro levels 8-10, review words come only from the Pro levels 7-10, never from levels 1-6.
  const minReviewLevel = level >= 8 ? 7 : 0;
  const pool = ctx.nouns.filter((n) => n.level < level && n.level >= minReviewLevel && isActive(W(n.id)) && ((W(n.id) && W(n.id).inBook) || played.has(n.level))).map((n) => n.id);
  const inPool = new Set(pool);
  const forced = [];
  if (FORCED_REVIEW[level]) forced.push(FORCED_REVIEW[level]); // the pair word is forced even if its level was skipped
  // Level 3 opening (D27): 2-3 known -e review words (level 2 rule words), known first.
  let opening = [];
  if (level === 3) {
    const eWords = pool.filter((id) => byId[id].type === 'rule' && byId[id].ending === '-e');
    const known = shuffled(rng, eWords.filter((id) => W(id) && W(id).status === 'known'));
    const other = shuffled(rng, eWords.filter((id) => !(W(id) && W(id).status === 'known')));
    // D27 clarification (CoS, Dec 4 2026): exactly 2 opening -e words (no 3rd).
    opening = [...known, ...other].slice(0, 2);
    if (opening.length < 2) log.l3ReviewShort = opening.length;
    forced.push(...opening);
  }
  // Fill classes (9.2), each with a seeded tie-break.
  const lastSet = new Set(ctx.lastMissedPeeked || []);
  const c1 = [...(ctx.topNext || []).filter((id) => inPool.has(id)), ...shuffled(rng, pool.filter((id) => lastSet.has(id) && !(ctx.topNext || []).includes(id)))];
  const isDue = (id) => {
    const w = W(id); if (!w) return false; const days = new Set(w.daysRight || []);
    if (w.reviewDue) return true; // D32: untested test-out word, due until its first right sort
    return days.size === 1 && [...days][0] < ctx.today; // first-try right at least 1 day ago, not yet shining
  };
  const c2 = shuffled(rng, pool.filter((id) => isDue(id))).sort((a, b) => ((W(a).lastSeen || '') < (W(b).lastSeen || '') ? -1 : (W(a).lastSeen || '') > (W(b).lastSeen || '') ? 1 : 0));
  const c3 = shuffled(rng, pool).sort((a, b) => ((W(a) && W(a).seen) || 0) - ((W(b) && W(b).seen) || 0));
  let fill = [...c1, ...c2, ...c3];
  if (level === 3) {
    // D27 clarification: the other review slots take already-learned (known) der/das words from levels 1-2, class order kept;
    // then other der/das words; die words only as a last resort (keeps die as low as the fixed mix allows).
    const dd = (id) => house(id) !== 'die' && byId[id].level <= 2;
    const learned = fill.filter((id) => dd(id) && W(id) && W(id).status === 'known');
    const otherDd = fill.filter((id) => dd(id) && !learned.includes(id));
    log.l3LearnedFill = Math.min(learned.length, reviewCount - forced.length);
    if (learned.length < reviewCount - forced.length) log.l3LearnedShort = reviewCount - forced.length - learned.length;
    fill = [...learned, ...otherDd, ...fill.filter((id) => !dd(id))];
  }
  const order = []; const seen = new Set();
  for (const id of [...forced, ...fill]) if (!seen.has(id)) { seen.add(id); order.push(id); }
  let review = order.slice(0, reviewCount);
  const nForced = new Set(forced);
  if (review.length < reviewCount) log.plannedShort = reviewCount - review.length;
  // House balance (rule 10, Q-G1): swap review words (lowest class first, never forced) until the band is met.
  // Band per level, either [lo, hi] for all houses or { der: [lo, hi], die: [..], das: [..] } (L3: die 25-45%, D33 / D27 clarification).
  const bandOf = (h) => { const b = (ctx.shares || {})[level]; if (Array.isArray(b)) return b; if (b && b[h]) return b[h]; return [0.25, 0.40]; };
  const planned = () => [...newIds, ...review];
  const dev = (ids) => { const n = ids.length; let d = 0; for (const h of ['der', 'die', 'das']) { const [lo, hi] = bandOf(h); const c = ids.filter((x) => house(x) === h).length; d += Math.max(0, Math.ceil(lo * n - 1e-9) - c) + Math.max(0, c - Math.floor(hi * n + 1e-9)); } return d; };
  const total = newIds.length + review.length;
  if (total < 8) log.bandSkipped_shortQueue = true;
  else {
    let d = dev(planned()), guard = 0;
    while (d > 0 && guard++ < 50) {
      let best = null;
      const outs = review.filter((id) => !nForced.has(id)).reverse();
      const ins = order.filter((id) => !review.includes(id));
      for (const o of outs) for (const i of ins) { if (level === 3 && house(i) === 'die' && house(o) !== 'die') continue; const trial = review.map((x) => (x === o ? i : x)); const t = dev([...newIds, ...trial]); if (t < d && (!best || t < best.t)) best = { trial, t }; }
      if (!best) break; review = best.trial; d = best.t; if (level === 3) log.l3BandSwaps = (log.l3BandSwaps || 0) + 1;
    }
    log.bandMet = d === 0;
  }
  const ids = planned();
  log.shares = Object.fromEntries(['der', 'die', 'das'].map((h) => [h, Math.round((ids.filter((x) => house(x) === h).length / Math.max(1, ids.length)) * 1000) / 10]));
  // Order (9.3 step 3-4): seeded DFS with the run limit as a hard rule.
  const pair = PAIRS[level] && ids.includes(PAIRS[level][0]) && ids.includes(PAIRS[level][1]) ? PAIRS[level] : null;
  const units = []; const inPair = new Set(pair || []);
  if (pair) units.push({ ids: pair });
  for (const id of shuffled(rng, ids)) if (!inPair.has(id)) units.push({ ids: [id] });
  const lvl = opts.levelInfo || {};
  const firstOk = (u) => {
    if (level === 3) return true;
    const want = lvl.firstEnding; if (!want) return true;
    const any = units.some((x) => x.ids.length === 1 && newIds.includes(x.ids[0]) && byId[x.ids[0]].type === 'rule' && byId[x.ids[0]].ending === want);
    if (!any) return true;
    return u.ids.length === 1 && newIds.includes(u.ids[0]) && byId[u.ids[0]].type === 'rule' && byId[u.ids[0]].ending === want;
  };
  const rb = (id) => byId[id].type === 'rulebreaker';
  let l3Start = 0;
  function solve(openingTarget) {
    const openIds = opening.slice(0, openingTarget);
    const rest = units.filter((u) => !(u.ids.length === 1 && openIds.includes(u.ids[0])));
    const openUnits = openIds.map((id) => ({ ids: [id] }));
    const seq = []; let nodes = 0;
    const used = new Array(rest.length).fill(false);
    // opening: positions 0,1 are opening[0], opening[1]; opening[2] (if any) comes after exactly one non-RB item of another house.
    const fixed = [];
    if (openingTarget >= 1) fixed.push(openUnits[0]); if (openingTarget >= 2) fixed.push(openUnits[1]);
    const houses = () => seq.flatMap((u) => u.ids.map(house));
    for (const u of fixed) seq.push(u);
    if (!runOk(houses())) return null;
    const needThird = openingTarget >= 3;
    let thirdPlaced = !needThird;
    const openingDone = () => thirdPlaced;
    function dfs() {
      if (++nodes > 40000) return false;
      if (seq.length === fixed.length + rest.length + (needThird ? 1 : 0)) return true;
      // third opening word must go right after the first free item (position 3)
      if (needThird && !thirdPlaced && seq.length === fixed.length + 1) {
        seq.push(openUnits[2]); thirdPlaced = true;
        if (runOk(houses()) && dfs()) return true;
        seq.pop(); thirdPlaced = false; return false;
      }
      // Most-needed house first (avoids dead ends); the unit order inside a house is the seeded shuffle.
      const left = { der: 0, die: 0, das: 0 }; rest.forEach((u, i) => { if (!used[i]) for (const x of u.ids) left[house(x)]++; });
      const idx = rest.map((u, i) => i).filter((i) => !used[i]).sort((a, b) => left[house(rest[b].ids[0])] - left[house(rest[a].ids[0])]);
      for (const i of idx) {
        const u = rest[i];
        if (seq.length === 0 && !firstOk(u)) continue;
        if (level === 3 && opening.length && !openingDone() && u.ids.some(rb)) continue;
        if (level === 3 && needThird && !thirdPlaced && seq.length === fixed.length && u.ids.some((x) => house(x) === 'die')) continue;
        used[i] = true; seq.push(u);
        if (runOk(houses()) && dfs()) return true;
        seq.pop(); used[i] = false;
      }
      return false;
    }
    return dfs() ? seq.flatMap((u) => u.ids) : null;
  }
  // Quick count check: a max-2-in-a-row order exists only if the biggest house has at most 2 x (others + 1) items.
  const feasible = (list) => { const c = { der: 0, die: 0, das: 0 }; list.forEach((x) => c[house(x)]++); const mx = Math.max(c.der, c.die, c.das); return mx <= 2 * (list.length - mx + 1); };
  let out = null;
  if (feasible(ids)) {
    if (level === 3 && opening.length >= 2) { out = solve(2); l3Start = 2; }
    if (!out) { out = solve(level === 3 ? Math.min(opening.length, 1) : 0); if (level === 3) l3Start = Math.min(opening.length, 1); }
  }
  // Fallback when the run limit cannot be met (9.3 step 5, D42 / M6). Never throw.
  // (a) up to 2 spacer words: Word Book words of the other houses (not gelernt / recheck first), kind 'spacer', 0 sparks, Peek off,
  //     no word counter changes, not planned. (b) still impossible: no level, the "Diese Wörter kannst du schon!" line.
  const spacerIds = new Set();
  if (!out && ids.length) {
    const cnt = { der: 0, die: 0, das: 0 }; ids.forEach((x) => cnt[house(x)]++);
    const big = Object.keys(cnt).sort((a, b) => cnt[b] - cnt[a])[0];
    const book = ctx.nouns.filter((n) => !ids.includes(n.id) && house(n.id) !== big && W(n.id) && W(n.id).inBook).map((n) => n.id);
    const cands = [...shuffled(rng, book.filter((id) => isActive(W(id)))), ...shuffled(rng, book.filter((id) => !isActive(W(id))))].slice(0, 8);
    const openN = level === 3 ? Math.min(opening.length, 2) : 0;
    const trySolve = () => { const r = solve(openN); if (r) return r; return level === 3 && openN > 1 ? solve(1) : null; };
    outer: for (const k of [1, 2]) {
      const all = k === 1 ? cands.map((a) => [a]) : cands.flatMap((a, i) => cands.slice(i + 1).map((b) => [a, b]));
      const perSig = {}; const combos = all.filter((c) => { if (!feasible([...ids, ...c])) return false; const sig = c.map(house).sort().join(); perSig[sig] = (perSig[sig] || 0) + 1; return perSig[sig] <= 3; });
      for (const combo of combos.slice(0, 9)) {
        for (const id of combo) units.push({ ids: [id], spacer: true });
        const r = trySolve();
        if (r) { out = r; combo.forEach((id) => spacerIds.add(id)); log.runLimitFallback = 'spacer'; log.spacers = combo; break outer; }
        units.splice(units.length - combo.length, combo.length);
      }
    }
  }
  if (level === 3) log.l3StartCount = l3Start;
  if (!out) { if (ids.length) log.runLimitFallback = 'line'; return { queue: [], line: true, newIds, review, log, pair: null }; }
  const pairSet = pair ? { base: pair[0], small: pair[1] } : null;
  return { queue: out.map((id) => (spacerIds.has(id) ? { id, kind: 'spacer', peek: false } : { id, kind: 'planned', peek: true, isNew: newIds.includes(id) })), newIds, review, log, pair: pairSet };
}

// Returns (9.4). queue: array of items, pos: index of the current item. kind: 'return' (miss) or 'peekReturn'.
export function insertReturn(queue, pos, item, offsets, rng, houseOf, pairIds = [], spacerPool = []) {
  const H = (q) => q.map((x) => houseOf(x.id));
  const splitsPair = (q, idx) => idx > 0 && idx < q.length && pairIds.length === 2 && q[idx - 1].id === pairIds[0] && q[idx].id === pairIds[1];
  const tryAt = (q, idx) => { if (idx <= pos) return null; idx = Math.min(idx, q.length); if (splitsPair(q, idx)) return null; const t = q.slice(); t.splice(idx, 0, item); return runOk(H(t)) ? t : null; };
  const offs = rng() < 0.5 ? [offsets[0], offsets[1]] : [offsets[1], offsets[0]];
  for (const o of offs) { const t = tryAt(queue, pos + 1 + o); if (t) return { queue: t, offset: o }; }
  // swap a later unreturned planned item, then insert at the preferred offset
  for (const o of offs) {
    const idx = Math.min(pos + 1 + o, queue.length);
    const later = []; for (let k = pos + 1; k < queue.length; k++) if (queue[k].kind === 'planned' && !pairIds.includes(queue[k].id)) later.push(k);
    for (const a of later) for (const b of later) {
      if (a >= b) continue; const q = queue.slice(); [q[a], q[b]] = [q[b], q[a]];
      const t = tryAt(q, idx); if (t) return { queue: t, offset: o, swapped: true };
    }
  }
  const t4 = tryAt(queue, pos + 1 + 4); if (t4) return { queue: t4, offset: 4, offsetFallback: true };
  for (let idx = pos + 1; idx <= queue.length; idx++) { const t = tryAt(queue, idx); if (t) return { queue: t, offset: idx - pos - 1, offsetFallback: true }; }
  // Last resort: re-order the items still to come (seeded DFS), keeping the pair together and the return at least 2 items away when possible.
  const head = queue.slice(0, pos + 1), fut = queue.slice(pos + 1);
  const units = []; for (let k = 0; k < fut.length; k++) { if (pairIds.length === 2 && fut[k].id === pairIds[0] && fut[k + 1] && fut[k + 1].id === pairIds[1]) { units.push([fut[k], fut[k + 1]]); k++; } else units.push([fut[k]]); }
  units.push([item]);
  const r1 = reorder(units, head, item, fut.length, rng, H);
  if (r1) return { queue: r1, offset: r1.indexOf(item) - pos - 1, offsetFallback: true, reordered: true };
  // Still impossible (for example only items of the same house are left): add one spacer item of another house
  // (a word already sorted right in this level; 0 sparks, Peek off). Keeps both the run limit and the return (guess, see PROGRESS.md).
  const hs = houseOf(item.id);
  const cands = spacerPool.filter((id) => houseOf(id) !== hs && id !== item.id);
  for (let i = cands.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [cands[i], cands[j]] = [cands[j], cands[i]]; }
  for (const sid of cands.slice(0, 12)) {
    const sp = { id: sid, kind: 'spacer', peek: false };
    const r2 = reorder([...units, [sp]], head, item, fut.length, rng, H);
    if (r2) return { queue: r2, offset: r2.indexOf(item) - pos - 1, offsetFallback: true, reordered: true, spacer: sid };
  }
  return { queue, offset: null, dropped: true };
}
function reorder(units, head, item, futLen, rng, H) {
  for (const minAt of [Math.min(2, futLen), 1, 0]) {
    const order = units.map((u, i) => i); const seq = []; const used = new Array(units.length).fill(false); let nodes = 0;
    const dfs = () => {
      if (++nodes > 20000) return false; if (seq.length === units.length) return true;
      const cand = order.slice(); for (let i = cand.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [cand[i], cand[j]] = [cand[j], cand[i]]; }
      for (const i of cand) {
        if (used[i]) continue; const isRet = units[i][0] === item; const at = seq.reduce((n, u) => n + u.length, 0);
        if (isRet && at < minAt) continue;
        used[i] = true; seq.push(units[i]);
        if (runOk(H([...head, ...seq.flat()])) && dfs()) return true;
        seq.pop(); used[i] = false;
      }
      return false;
    };
    if (dfs()) return [...head, ...seq.flat()];
  }
  return null;
}
