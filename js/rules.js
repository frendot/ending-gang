import { CONFIG as C } from './config.js';
// Pure game rules shared by the app and the unit tests (no DOM, no storage).
// Hats (10.3): cosmetic only, never expire, change nothing in play.
export const HATS = [
  { id: 'pirate', house: 'der', level: 7 }, { id: 'flowers', house: 'die', level: 8 }, { id: 'party', house: 'das', level: 9 },
  { id: 'chef', house: 'der', level: 10 }, { id: 'goggles', house: 'die', sparks: 15 }, { id: 'sun', house: 'das', sparks: 25 },
  { id: 'paper', house: 'der', sparks: 40 }, { id: 'feather', house: 'die', sparks: 60 }, { id: 'bunny', house: 'das', sparks: 85 },
];
export const hatEarned = (P, H) => (H.level ? !!(P.best[H.level] && P.best[H.level].plays > 0) : (P.totalSparks2 || 0) / 2 >= H.sparks);
// returns the ids of newly unlocked hats; a new hat is put on if that house wears none. quiet: unlock without the banner.
export function checkHats(P, quiet) {
  const fresh = [];
  for (const H of HATS) if (!P.hats.unlocked.includes(H.id) && hatEarned(P, H)) { P.hats.unlocked.push(H.id); fresh.push(H.id); if (!P.hats.worn[H.house]) P.hats.worn[H.house] = H.id; }
  if (quiet) P.hats.shown = [...new Set([...(P.hats.shown || []), ...fresh])];
  return quiet ? [] : fresh;
}
// "Nochmal üben" (Q-G10): capped in a level, or 2+ misses since the last unaided first-try right; active words only; max 10.
export const activeWord = (w) => !!(w && w.inBook && w.status !== 'gelernt' && w.status !== 'recheck');
export function practiseList(P, W, isNoun = () => true) {
  const ids = [...P.practise, ...Object.keys(W).filter((id) => (W[id].missSinceRight || 0) >= 2)];
  return [...new Set(ids)].filter((id) => isNoun(id) && activeWord(W[id])).slice(0, 10);
}

// ---------- D39 (amends D28, 9.9): gelernt and shine count only real evidence ----------
// The play gate: a level play counts for word progress only at 55% or more of its planned sparks (half sparks count).
export const gateOk = (sparks2, planned) => planned > 0 && sparks2 / (2 * planned) >= C.WORD_GATE - 1e-9;
// Which D39 action an answered item takes. row: { kind: 'level'|'warmup'|'testout'|'placement'|'postcheck'|'check', firstTryRight, misses, peek }.
// 'hold' = keep until the play ends (gate), 'apply' = count now, 'miss' = 1 off now, null = no change.
export function evidenceAction(row, itemKind, lastPlayGateOk) {
  if (!(row.kind === 'level' || row.kind === 'warmup') || itemKind !== 'planned' || row.peek) return null;
  if (row.firstTryRight) return row.kind === 'level' ? 'hold' : (lastPlayGateOk ? 'apply' : null);
  return row.misses ? 'miss' : null;
}
const isRetired = (w) => w.status === 'gelernt' || w.status === 'recheck';
// A first-try miss on a planned or warm-up item (not a return, not Peek-aided): 1 off the hidden count (min 0) and the most recent
// counted day is dropped. Applied at once. Never removes gelernt or shine.
export function applyMiss(w) {
  if (isRetired(w)) return { changed: false };
  w.unaidedFirstTryCount = Math.max(0, (w.unaidedFirstTryCount || 0) - C.RETIRE_MISS_STEP);
  w.unaidedFirstTryDays = (w.unaidedFirstTryDays || []).slice(0, -1);
  return { changed: true };
}
// A counted right (an unaided first-try right on a planned item of a play that passed the gate, or on a warm-up item when the
// last finished level play passed the gate). One entry per count in unaidedFirstTryDays (several may share a day).
// Returns { shine, gelernt } when this right made the word shine or retire.
export function applyRight(w, day, retireAfter = C.RETIRE_AFTER) {
  if (isRetired(w)) return {};
  w.unaidedFirstTryCount = (w.unaidedFirstTryCount || 0) + 1;
  w.unaidedFirstTryDays = [...(w.unaidedFirstTryDays || []), day];
  w.daysRight = [...new Set([...(w.daysRight || []), day])];
  w.missSinceRight = 0;
  const days = new Set(w.unaidedFirstTryDays);
  const out = {};
  if (!w.shine && days.size >= 2) { w.shine = true; out.shine = true; } // once shown, never taken away
  if (w.unaidedFirstTryCount >= retireAfter && days.size >= 2) { w.status = 'gelernt'; w.gelerntOn = day; out.gelernt = true; }
  return out;
}

// ---------- D38 (10.1): medals from sparks / planned sparks ----------
export const MEDAL = { NONE: 0, BRONZE: 1, SILVER: 2, GOLD: 3 };
export function medalOf(sparks2, planned) { // a finished play is at least bronze
  if (!(planned > 0)) return MEDAL.BRONZE;
  const f = sparks2 / (2 * planned);
  return f >= C.MEDAL_GOLD - 1e-9 ? MEDAL.GOLD : f >= C.MEDAL_SILVER - 1e-9 ? MEDAL.SILVER : MEDAL.BRONZE;
}

// ---------- D40 (9.8): test-out items, at most TESTOUT_MAX_HOUSE of one house ----------
// newW / oldW: noun objects ({ id, article, level }); rng: seeded. 8 new + 2 earlier words, then surplus new words of the top house
// are swapped for earlier words of the other houses until no house has more than 5.
export function pickTestOut(newW, oldW, rng, nNew = C.SKIP_NEW, nOld = C.SKIP_REVIEW) {
  const sh = (a) => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const items = [...sh(newW).slice(0, nNew), ...sh(oldW).slice(0, nOld)];
  const isNew = new Set(newW.map((x) => x.id));
  for (let guard = 0; guard < 12; guard++) {
    const cnt = { der: 0, die: 0, das: 0 }; items.forEach((x) => cnt[x.article]++);
    const top = Object.keys(cnt).sort((a, b) => cnt[b] - cnt[a])[0];
    if (cnt[top] <= C.TESTOUT_MAX_HOUSE) break;
    let idx = items.findIndex((x) => x.article === top && isNew.has(x.id)); if (idx < 0) idx = items.findIndex((x) => x.article === top);
    const pool = sh(oldW.filter((x) => x.article !== top && !items.includes(x)));
    if (idx < 0 || !pool.length) break;
    items[idx] = pool[0];
  }
  return items;
}
