// On-device storage (spec 11): IndexedDB "ending-gang", version 3. Nothing leaves the device.
// Pattern copied from Times Squad store.js: open, reopen + retry once on a failed write, memory fallback, persist request.
// Never touches any database or cache whose name starts with "times-squad".
const DB = 'ending-gang', VER = 3;
const KV = ['settings', 'progress', 'words', 'run', 'playtime'];
const LOGS = ['attempts', 'history'];
let db = null; const mem = { settings: {}, progress: {}, words: {}, run: {}, playtime: {}, attempts: [], history: [] };
export const memoryOnly = () => !db;
const req = (r) => new Promise((ok, bad) => { r.onsuccess = () => ok(r.result); r.onerror = () => bad(r.error); });
export async function open() {
  try {
    if (!('indexedDB' in self)) throw new Error('no idb');
    const r = indexedDB.open(DB, VER);
    r.onupgradeneeded = () => {
      const d = r.result;
      for (const s of KV) if (!d.objectStoreNames.contains(s)) d.createObjectStore(s);
      for (const s of LOGS) if (!d.objectStoreNames.contains(s)) d.createObjectStore(s, { autoIncrement: true }).createIndex('pid', 'pid');
    };
    db = await req(r);
    db.onversionchange = () => { try { db.close(); } catch { /* closed */ } db = null; };
    db.onclose = () => { db = null; };
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  } catch { db = null; }
  return !!db;
}
let opening = null;
async function ensure() { if (db) return true; if (!('indexedDB' in self)) return false; opening = opening || open().finally(() => { opening = null; }); return opening; }
async function tx(stores, mode, fn) {
  for (let k = 0; k < 2; k++) {
    try {
      if (!(await ensure())) return { mem: true };
      const t = db.transaction(stores, mode); const out = fn(t);
      await new Promise((ok, bad) => { t.oncomplete = ok; t.onerror = () => bad(t.error); t.onabort = () => bad(t.error); });
      return { value: out && out.result !== undefined ? out.result : out };
    } catch { try { db && db.close(); } catch { /* closed */ } db = null; }
  }
  return { mem: true };
}
export async function get(store, key) {
  if (await ensure()) {
    try { const t = db.transaction([store]); const v = await req(t.objectStore(store).get(key)); return v === undefined ? null : v; } catch { /* fall through */ }
  }
  const v = mem[store][key]; return v === undefined ? null : JSON.parse(JSON.stringify(v));
}
export async function put(store, key, value) {
  mem[store][key] = JSON.parse(JSON.stringify(value));
  await tx([store], 'readwrite', (t) => t.objectStore(store).put(value, key));
}
export async function del(store, key) { delete mem[store][key]; await tx([store], 'readwrite', (t) => t.objectStore(store).delete(key)); }
export async function add(store, value) { mem[store].push(JSON.parse(JSON.stringify(value))); await tx([store], 'readwrite', (t) => t.objectStore(store).add(value)); }
export async function all(store) {
  if (await ensure()) { try { const t = db.transaction([store]); return await req(t.objectStore(store).getAll()); } catch { /* fall through */ } }
  return Array.isArray(mem[store]) ? mem[store].slice() : Object.values(mem[store]);
}
export async function allKeys(store) {
  if (await ensure()) { try { const t = db.transaction([store]); return await req(t.objectStore(store).getAllKeys()); } catch { /* fall through */ } }
  return Object.keys(mem[store]);
}
export async function wipe() {
  for (const s of [...KV]) mem[s] = {}; mem.attempts = []; mem.history = [];
  if (await ensure()) { try { await tx([...KV, ...LOGS], 'readwrite', (t) => { for (const s of [...KV, ...LOGS]) t.objectStore(s).clear(); }); } catch { /* ignore */ } }
  try { for (const k of Object.keys(localStorage)) if (k.startsWith('eg.')) localStorage.removeItem(k); } catch { /* storage off */ }
}
// ---- data shapes (11.2) with safe migration: missing fields are filled with defaults, nothing is ever deleted or lowered.
let dayOffset = 0; // dev build only sets this (test hook); 0 in every real build
export const setDayOffset = (n) => { dayOffset = Number(n) || 0; };
export const today = () => { const d = new Date(); d.setDate(d.getDate() + dayOffset); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
export function defaultSettings() {
  return { schemaVersion: 4, lang: 'de', sound: true, music: false, reducedMotion: false, tapTap: false, largeText: false, skipPlacement: true, allLevelsOpen: false,
    fixLockMs: 1100, wordsPerLevel: 10, colourWash: 'soft', retireAfter: 4, lastPlayer: null, createdOn: today(), installTipDismissed: false };
}
export function migrateSettings(s) {
  const o = { ...defaultSettings(), ...(s || {}), schemaVersion: 5 };
  // 2026-12-22: placement is skipped by default. Saved settings from before get the new default once; a later choice in the parent view is kept.
  if (!s || !(s.schemaVersion >= 5)) o.skipPlacement = true;
  return o;
}
export function defaultProgress() {
  return { schemaVersion: PROGRESS_SCHEMA, unlocked: [1], best: {}, hats: { unlocked: [], worn: { der: null, die: null, das: null }, shown: [] },
    placement: { done: false, skipped: false, partA: [], partB: [], post: [], postDone: false },
    meet: {}, meetShown: {}, practise: [], topNext: [], lastMissedPeeked: [], howToSeen: false, playCount: {}, skipAttemptCount: {}, testOutUnlockedAfterPlay: false,
    totalSparks2: 0, lastPlayGateOk: false, maedchenReveal: false, sessionLevels: 0, lastSessionDay: null, warmupDoneOn: null, warmupSkippedOn: null };
}
// Progress schema 2 (Drop 2). Safe migration: fill defaults, never delete or lower anything.
// A Drop 1 player who already played (schema 1 with a best score) is not sent into the first-launch placement check:
// placement is marked done + skipped (no baseline), so there are no MEET cards and no post-check for them (9.5).
export const PROGRESS_SCHEMA = 2;
export function migrateProgress(p) {
  const d = defaultProgress(); const o = { ...d, ...(p || {}) };
  o.unlocked = [...new Set([...(p && p.unlocked) || [], 1])].sort((a, b) => a - b);
  o.hats = { ...d.hats, ...(o.hats || {}), worn: { ...d.hats.worn, ...((o.hats || {}).worn || {}) } };
  o.placement = { ...d.placement, ...(o.placement || {}) };
  o.meetShown = { ...(o.meetShown || {}) };
  const from = (p && p.schemaVersion) || 0;
  if (p && from < 2 && Object.keys(p.best || {}).length && !(p.placement && p.placement.done)) { o.placement = { ...o.placement, done: true, skipped: true, migrated: true }; }
  o.schemaVersion = PROGRESS_SCHEMA;
  return o;
}
export function defaultWord() {
  return { met: false, inBook: false, shine: false, lastSeen: null, daysRight: [], missTotal: 0, peekTotal: 0, seen: 0, status: 'unlearned',
    unaidedFirstTryCount: 0, unaidedFirstTryDays: [], gelerntOn: null, lastCheckOn: null, lastCheckResult: null, recheckAfterDay: null, reviewSoon: false, reviewDue: false, missSinceRight: 0 };
}
export const migrateWord = (w) => { const o = { ...defaultWord(), ...(w || {}) }; if (new Set(o.daysRight || []).size >= 2) o.shine = true; return o; }; // shine is never lost
// Merge rule (as mergeProgress in Times Squad): unlocks and best scores are never lowered by an older copy.
export function mergeProgress(stored, mine) {
  if (!stored) return mine;
  const keepHats = [...new Set([...((stored.hats || {}).unlocked || []), ...((mine.hats || {}).unlocked || [])])];
  const out = { ...mine, hats: { ...(mine.hats || {}), unlocked: keepHats }, unlocked: [...new Set([...(stored.unlocked || []), ...(mine.unlocked || [])])].sort((a, b) => a - b), best: { ...(stored.best || {}) } };
  for (const [l, b] of Object.entries(mine.best || {})) { const s = (stored.best || {})[l]; out.best[l] = s ? { ...s, ...b, sparks2: Math.max(s.sparks2 || 0, b.sparks2 || 0), plays: Math.max(s.plays || 0, b.plays || 0) } : b; }
  return out;
}
export async function saveProgress(pid, p) { const s = await get('progress', pid); const m = mergeProgress(s && migrateProgress(s), p); await put('progress', pid, m); try { localStorage.setItem('eg.unlocked.' + pid, JSON.stringify(m.unlocked)); } catch { /* storage off */ } return m; }
export async function loadProgress(pid) {
  const p = migrateProgress(await get('progress', pid));
  try { const mir = JSON.parse(localStorage.getItem('eg.unlocked.' + pid) || '[]'); if (Array.isArray(mir)) p.unlocked = [...new Set([...p.unlocked, ...mir.filter((x) => Number.isInteger(x) && x >= 1 && x <= 6)])].sort((a, b) => a - b); } catch { /* storage off */ }
  return p;
}
export async function loadWords(pid) {
  const keys = await allKeys('words'); const out = {};
  for (const k of keys) if (String(k).startsWith(pid + ':')) out[String(k).slice(pid.length + 1)] = migrateWord(await get('words', k));
  return out;
}
export const saveWord = (pid, id, w) => put('words', pid + ':' + id, w);
