// Ending Gang: app shell and screens (S1 start, S2 picker, S7 hideout, S8 rule card, S9 play, S11 level end, S12 Word Book,
// S14 pause, S15 kid settings, S16 parent gate, S17 parent view, S18 turn device). Drop 1 of the build (see PROGRESS.md).
import { CONFIG as C, assertConfig } from './config.js';
import { loadData, NOUNS, BY_ID, LEVELS, t, setLang, STR, chunk, ruleKey, levelWords, LANG, hasWordAudio } from './data.js';
import * as S from './store.js';
import * as A from './audio.js';
import { buildLevel, runSeed, hashStr } from './queue.js';
import { rngOn, seedFrom } from './rng.js';
import { startPlay } from './play.js';
import { HATS, checkHats, activeWord, practiseList as practiseListPure, gateOk, applyMiss, applyRight, medalOf, evidenceAction, pickTestOut, MEDAL } from './rules.js';
import { fmtSparks } from './sparks.js';
import { h, clear } from './dom.js';

const app = document.getElementById('app');
const PLAYERS = ['skater', 'biker', 'climber', 'keeper'];
const CARD_CHAR = { chen: 'keno', e: 'keno', er: 'erni', ung: 'erni', rb: 'rb', all: 'keno', pro1: 'erni', pro2: 'erni', pro3: 'erni', zh10: 'keno' };
const CARD_CLIPS = { chen: ['char/keno_1', 'rule/chen'], e: ['rule/e'], er: ['char/erni_1', 'rule/er'], ung: ['rule/ung'], rb: ['rule/e'], all: ['ui/schau'] };
const ART = { der: '#3d7fd9', die: '#e0483f', das: '#3fae55' };
const st = { settings: null, pid: null, progress: null, words: {}, ctrl: null, session: 0, voiceAi: true };
const screen = (cls, kids) => { A.stopVoice(); if (st.ctrl) { st.ctrl.destroy(); st.ctrl = null; } clear(app); const s = h('section', 'screen ' + cls, kids); app.append(s); const f = s.querySelector('[data-focus]') || s.querySelector('button'); if (f) f.focus({ preventScroll: true }); return s; };
const btn = (label, cls, fn, attrs = {}) => { const b = h('button', 'btn ' + cls, [].concat(label), { type: 'button', ...attrs }); b.addEventListener('click', (e) => { A.fx('tap'); fn(e); }); return b; };
const icon = (name) => h('img', 'ico', [], { src: `art/icon-${name}.svg`, alt: '' });
const badge = () => (st.voiceAi ? h('div', 'voicebadge', [t('voice.badge')]) : null);
async function saveSettings() { await S.put('settings', 'main', st.settings); }
function applySettings() {
  const s = st.settings; setLang(s.lang); A.setSound(s.sound); A.setMusic(s.music);
  document.body.classList.toggle('rm', !!s.reducedMotion); document.body.classList.toggle('bigtext', !!s.largeText);
  const tt = document.getElementById('turntext'); if (tt) tt.textContent = t('rotate');
}
// ---------- S1 start
function startScreen() {
  const go = () => { A.unlock(); off(); pickerScreen(); };
  const s = screen('start', [h('h1', 'logo', [t('app.name')]), h('div', 'gang', ['keno', 'erni'].map((c) => h('img', '', [], { src: `art/char-${c}.svg`, alt: '' }))),
    h('p', 'tapline', [t('start.tap')]), badge(), btn(t('start.adults'), 'small adults', (e) => { e.stopPropagation(); off(); A.unlock(); gateScreen(parentView, startScreen); })]);
  const onKey = (e) => { if (e.key === 'Tab') return; go(); };
  const onTap = (e) => { if (e.target.closest('.adults')) return; go(); };
  const off = () => { document.removeEventListener('keydown', onKey); s.removeEventListener('pointerup', onTap); };
  setTimeout(() => { document.addEventListener('keydown', onKey); s.addEventListener('pointerup', onTap); }, 50);
}
// ---------- S2 picker
function pickerScreen() {
  screen('picker', [h('h2', '', [t('picker.title')]), h('div', 'players', PLAYERS.map((p) => btn([h('img', '', [], { src: `art/player-${p}.svg`, alt: '' }), h('span', '', [t('player.' + p)])], 'player', () => choosePlayer(p), { 'data-pid': p })))]);
}
async function choosePlayer(pid) {
  st.pid = pid; st.settings.lastPlayer = pid; await saveSettings();
  st.progress = await S.loadProgress(pid); st.words = await S.loadWords(pid);
  checkHats(st.progress, true); // hats earned before (or by a migrated save) unlock quietly
  await S.saveProgress(pid, st.progress);
  const P = st.progress;
  if (!P.placement.done) {
    if (st.settings.skipPlacement) { P.placement = { ...P.placement, done: true, skipped: true }; st.progress = await S.saveProgress(pid, P); }
    else return placementIntro();
  }
  enterHideout();
}
// ---------- S7 hideout
async function hideout() {
  const P = st.progress; const run = await S.get('run', st.pid);
  const doors = LEVELS.map((L) => {
    const open = P.unlocked.includes(L.level) || st.settings.allLevelsOpen || L.pro === true;
    const best = P.best[L.level];
    const resume = run && run.level === L.level && run.kind === 'level';
    const kids = [L.level === 7 ? h('span', 'startbadge', [t('hideout.start7.badge')]) : null, h('div', 'num', [t('hideout.level', { n: L.level })]), h('div', 'lname', [t(L.nameKey)])];
    if (!open) kids.push(h('div', 'lockrow', [icon('lock'), h('span', '', [t('hideout.locked')])]));
    if (open && best) kids.push(h('div', 'played', [icon('spark'), h('span', '', [fmtSparks(best.sparks2 || 0)])]));
    if (resume) kids.push(h('div', 'resume', [t('btn.restPlay')]));
    const b = btn(kids, 'doorbtn' + (open ? '' : ' closed') + (resume ? ' hasrun' : ''), () => { if (open) startLevel(L.level, resume ? run : null); }, { 'data-level': L.level, 'aria-disabled': open ? 'false' : 'true' });
    b.append(h('img', 'doorchar', [], { src: `art/char-${CARD_CHAR[L.card] || 'keno'}.svg`, alt: '' }));
    const cell = h('div', 'doorwrap' + (L.pro ? ' pro' : ''), [b, btn(t('btn.testout'), 'testoutbtn', () => startTestOut(L), { 'data-testout': L.level })]);
    return cell;
  });
  const L7 = LEVELS.find((x) => x.level === 7);
  const resume7 = run && run.level === 7 && run.kind === 'level';
  const start7Bar = L7 ? h('div', 'start7bar', [
    h('div', 'start7txt', [h('strong', '', [t('hideout.start7.title')]), h('span', '', [t(L7.nameKey)])]),
    btn(t('hideout.start7.btn'), 'primary start7btn', () => startLevel(7, resume7 ? run : null), { 'data-act': 'start-level-7' }),
  ]) : null;
  const s = screen('hideout', [
    h('header', 'top', [h('img', 'me', [], { src: `art/player-${st.pid}.svg`, alt: '' }), h('h2', '', [t('hideout.title')]), badge()]),
    start7Bar,
    h('div', 'doors', doors),
    h('nav', 'menu', [btn([icon('book'), h('span', '', [t('btn.book')])], 'menubtn', () => bookScreen(hideout)), btn([icon('gear'), h('span', '', [t('btn.settings')])], 'menubtn', () => settingsScreen()),
      btn([h('img', 'ico', [], { src: 'art/hat/party.svg', alt: '' }), h('span', '', [t('btn.hats')])], 'menubtn', () => hatsScreen(), { 'data-act': 'hats' }),
      btn([icon('back'), h('span', '', [t('btn.players')])], 'menubtn', pickerScreen), btn([icon('parent'), h('span', '', [t('start.adults')])], 'menubtn', () => gateScreen(parentView, hideout))]),
  ]);
  const onKey = (e) => { if (!document.body.contains(s)) return document.removeEventListener('keydown', onKey); if ((e.key === 'b' || e.key === 'B') && !e.repeat) { document.removeEventListener('keydown', onKey); bookScreen(hideout); } };
  document.addEventListener('keydown', onKey);
}
// ---------- start a level: build the queue (seeded), show the rule card (S8), then play (S9)
function reviewCtx() {
  const played = Object.keys(st.progress.best).map(Number);
  return { nouns: NOUNS, words: st.words, topNext: st.progress.topNext, lastMissedPeeked: st.progress.lastMissedPeeked, playedLevels: played, today: S.today(), shares: C.HOUSE_SHARE };
}
async function startLevel(level, resumeRun) {
  const L = LEVELS.find((x) => x.level === level);
  if (resumeRun) return playLevel(L, resumeRun);
  const playCount = st.progress.playCount[level] || 0;
  const seed = C.DEV_SEED != null ? C.DEV_SEED : runSeed(st.pid, level, playCount); const rs = { rng: seed };
  const targetW = Math.max(C.WORDS_PER_LEVEL_MIN, Math.min(C.WORDS_PER_LEVEL_MAX, st.settings.wordsPerLevel || 10));
  const revCap = Math.min(L.review, Math.max(0, targetW - 10));
  const res = buildLevel(level, revCap, reviewCtx(), rngOn(rs), { levelInfo: L });
  if (!res.queue.length) { S.add('history', { pid: st.pid, ts: Date.now(), kind: 'empty', level, log: res.log }); return emptyLevel(level); }
  const run = { kind: 'level', level, seed, rng: rs.rng, queue: res.queue, pos: 0, retCount: {}, peekReturned: {}, sparks2: 0, missStreak: 0, calmLeft: 0, tapLeft: 0, recentRule: [], phase: 'walk',
    peeksUsed: 0, revealed: [], roofs: {}, planned: res.queue.filter((x) => x.kind === 'planned').length, log: res.log, newIds: res.newIds, playIndex: playCount, startedOn: S.today(), newInBook: [], misses: 0, accidental: 0, capped: [], missedWords: [], peekWords: [] };
  await S.put('run', st.pid, run);
  meetCards(level, () => ruleCard(L, () => playLevel(L, run)));
}
function emptyLevel(level) { // 9.3 step 5 (b) / 9.9: no level can be built; Hideout, next level or the Word Book
  const nx = LEVELS.find((x) => x.level === level + 1);
  const canNext = nx && (st.progress.unlocked.includes(nx.level) || st.settings.allLevelsOpen);
  return screen('empty', [h('p', 'big', [t('level.empty')]), h('div', 'endbtns', [btn(t('btn.hideout'), 'primary', hideout, { 'data-act': 'hideout' }),
    canNext ? btn(t('btn.nextLevel'), '', () => startLevel(nx.level), { 'data-act': 'next' }) : null, btn(t('btn.book'), '', () => bookScreen(hideout), { 'data-act': 'book' })])]);
}
async function startTestOut(L) {
  const lv = L.level;
  const newW = NOUNS.filter((n) => n.level === lv);
  const oldW = NOUNS.filter((n) => n.level < lv);
  const rng = rngOn({ rng: runSeed(st.pid, lv, (st.progress.skipAttemptCount[lv] || 0) + 99) });
  const chosen = oldW.length >= 2 ? pickTestOut(newW, oldW, rng, C.SKIP_NEW, C.SKIP_REVIEW) : newW.slice(0, C.SKIP_ITEMS);
  const run = {
    pid: st.pid, level: lv, seed: runSeed(st.pid, lv, 77), rng: runSeed(st.pid, lv, 77),
    kind: 'testout', queue: chosen.map((x) => ({ id: x.id, kind: 'planned' })), retCount: {}, peekReturned: {}, tapLeft: 0, recentRule: [], phase: 'walk', peeksUsed: 0, revealed: [], roofs: {}, newIds: chosen.map((x) => x.id), playIndex: 0, startedOn: S.today(), accidental: 0, capped: [], missedWords: [], peekWords: [],
    pos: 0, planned: chosen.length, sparks2: 0, firstRight: 0, misses: 0, peeks: 0,
    missStreak: 0, calmLeft: 0, ruleHist: [], endingTapLeft: 0, newInBook: [], missedIds: [], mode: 'testout',
  };
  st.progress.skipAttemptCount[lv] = (st.progress.skipAttemptCount[lv] || 0) + 1;
  st.progress = await S.saveProgress(st.pid, st.progress);
  A.preloadVoice(chosen.filter((x) => hasWordAudio(x.id)).flatMap((x) => ['bare/' + x.id, 'chunk/' + x.id]));
  clear(app);
  st.ctrl = startPlay(app, {
    pid: st.pid, level: lv, levelInfo: L, run, words: st.words, settings: st.settings, mode: 'testout',
    hats: st.progress.hats.worn, flags: { maedchenReveal: st.progress.maedchenReveal },
    onItemDone: (row, item) => itemDone(row, item, BY_ID[item.id], run),
    onSave: () => {},
    onEnd: async () => {
      st.ctrl = null;
      const passed = run.firstRight >= C.SKIP_PASS;
      if (passed) {
        const P = st.progress;
        if (!P.unlocked.includes(lv)) P.unlocked.push(lv);
        if (lv < LEVELS.length && !P.unlocked.includes(lv + 1)) P.unlocked.push(lv + 1);
        P.unlocked.sort((a, b) => a - b);
        st.progress = await S.saveProgress(st.pid, P);
      }
      screen('levelend', [
        h('div', 'endbox3', [
          h('div', 'end-block end-result', [
            h('div', '', [h('h2', '', [t('testout.title', { n: lv })]), h('p', 'sparks', [passed ? t('testout.pass', { n: lv }) : t('testout.fail')])]),
            h('div', 'medal-pill', [run.firstRight + ' / ' + run.planned]),
          ], { 'data-block': '1' }),
          h('div', 'end-block end-words', [h('p', 'nbt', [t('end.sparks', { n: fmtSparks(run.sparks2) })])], { 'data-block': '2' }),
          h('div', 'end-block end-actions', [
            btn(t('btn.hideout'), 'primary backbtn', hideout, { 'data-act': 'back' }),
            passed && lv < LEVELS.length ? btn(t('btn.nextLevel'), '', () => startLevel(lv + 1, null), { 'data-act': 'next' }) : btn(t('btn.go'), '', () => startLevel(lv, null), { 'data-act': 'again' }),
          ], { 'data-block': '3' }),
        ]),
      ]);
      A.voice([passed ? 'ui/super' : 'test/fail']);
    },
    onPause: pauseOverlay,
  });
}
function ruleCard(L, go) {
  const ch = CARD_CHAR[L.card];
  const exChip = (n) => {
    const wordParts = n.ending && n.stem
      ? [h('b', 'stem', [n.stem]), h('b', 'end', [n.ending.slice(1)])]
      : n.type === 'compound' && n.grundwort && n.stem
        ? [h('b', 'stem', [n.stem]), h('b', 'end', [n.grundwort])]
        : [h('b', 'stem', [n.noun])];
    return h('div', 'dcrit f-' + n.article, [
      h('img', '', [], { src: `art/critter/${n.id}.svg`, alt: '' }),
      h('div', 'dword', [h('span', 'dart', [n.article + ' ']), ...wordParts]),
    ]);
  };
  const houseBox = (art) => h('div', 'dhouse ' + art, [
    h('img', '', [], { src: `art/house-${art}.svg`, alt: '' }),
    h('span', 'dhname', [t('house.short.' + art)]),
  ]);
  const lines = [];
  if (L.card === 'rb') lines.push(h('p', 'rline', [t('card.rb.line')]), h('p', 'rsub', [t('rule.e')]));
  else if (L.card === 'all') lines.push(h('p', 'rline', [t('card.all.line')]), h('div', 'allrules', ['chen', 'e', 'er', 'ung'].map((k) => h('p', '', [t('rule.' + k)]))));
  else if (['pro1', 'pro2', 'pro3', 'zh10'].includes(L.card)) lines.push(h('p', 'rline', [t('card.' + L.card + '.line')]));
  else lines.push(h('p', 'rline big', [t('rule.' + L.card)]));
  if (L.level === 1) lines.push(h('p', 'rsub merk', [h('img', '', [], { src: 'art/merkmuetze.svg', alt: '' }), t('card.memory')]));
  if (['pro2', 'pro3', 'zh10'].includes(L.card)) lines.push(h('p', 'rsub verbnote', [t('card.' + L.card + '.verb')]));
  const los = btn(t('btn.go'), 'primary los', () => { clearTimeout(tm); go(); });
  los.hidden = true;
  let demo;
  if (L.card === 'pro1') {
    const l7 = levelWords(7);
    const pickEnd = (end) => l7.find((n) => n.type === 'rule' && n.ending === end);
    const dieEx = [pickEnd('-heit'), pickEnd('-keit')].filter(Boolean);
    const dasEx = [pickEnd('-nis'), pickEnd('-tum')].filter(Boolean);
    demo = h('div', 'demo demo-multi', [
      h('div', 'dgroup f-die', [houseBox('die'), h('div', 'dlist', dieEx.map(exChip))]),
      h('div', 'dgroup f-das', [houseBox('das'), h('div', 'dlist', dasEx.map(exChip))]),
    ]);
  } else {
    let ex;
    if (L.card === 'rb') ex = levelWords(2).filter((n) => n.type === 'rule').slice(0, 3);
    else if (L.card === 'pro3') ex = ['name', 'erlaubnis', 'ende'].map((id) => BY_ID[id]).filter(Boolean);
    else if (L.card === 'zh10') ex = ['velo', 'badi', 'toeff'].map((id) => BY_ID[id]).filter(Boolean);
    else ex = levelWords(L.level).filter((n) => n.type === 'rule' && n.ending === L.ending).slice(0, 3);
    const arts = [...new Set(ex.map((n) => n.article))];
    if (arts.length > 1) {
      demo = h('div', 'demo demo-multi', arts.map((art) => h('div', 'dgroup f-' + art, [houseBox(art), h('div', 'dlist', ex.filter((n) => n.article === art).map(exChip))])));
    } else {
      const exArt = arts[0] || 'das';
      demo = h('div', 'demo', [h('div', 'dgroup f-' + exArt, [houseBox(exArt), h('div', 'dlist', ex.map(exChip))])]);
    }
  }
  const s = screen('rulecard', [h('div', 'cardchar', [h('img', 'c ' + ch, [], { src: `art/char-${ch}.svg`, alt: '' })]),
    h('div', 'cardtext', [h('h2', '', [t(`card.${L.card}.title`)]), ...lines, demo, los])]);
  s.dataset.card = L.card;
  const t0 = Date.now(); let tm = 0;
  if (ch === 'keno') A.fx('keno');
  A.voice(CARD_CLIPS[L.card] || ['ui/schau']).then(() => { const left = Math.max(0, C.RULECARD_MIN_MS - (Date.now() - t0)); tm = setTimeout(() => { los.hidden = false; los.focus(); A.voice(['ui/los']); }, left); });
  if (!A.audioReady()) tm = setTimeout(() => { los.hidden = false; }, C.RULECARD_MIN_MS);
}
function playLevel(L, run) {
  A.stopVoice(); if (st.ctrl) { st.ctrl.destroy(); st.ctrl = null; } clear(app);
  st.ctrl = startPlay(app, {
    pid: st.pid, level: L.level, levelInfo: L, run, words: st.words, settings: st.settings, mode: 'level', flags: st.progress, hats: st.progress.hats.worn,
    onSave: (r, phase) => { r.phase = phase; S.put('run', st.pid, r); },
    onItemDone: (row, item, N) => itemDone(row, item, N, run),
    onPause: () => pauseOverlay(),
    onEnd: (r) => levelEnd(L, r),
  });
}
async function itemDone(row, item, N, run) {
  if (item.kind === 'spacer') { S.add('attempts', { pid: st.pid, ts: Date.now(), day: S.today(), ...row, status: null }); return; } // D42: a spacer changes no word counter
  const d = S.today(); const w = S.migrateWord(st.words[N.id]);
  w.met = true; w.seen++; w.lastSeen = d;
  if (!w.inBook) { w.inBook = true; run.newInBook = [...new Set([...(run.newInBook || []), N.id])]; A.fx('sticker', { gain: 0.4 }); }
  if (row.misses) { w.missTotal++; w.missSinceRight++; run.missedWords = [...new Set([...(run.missedWords || []), N.id])]; }
  if (row.peek) w.peekTotal++;
  w.reviewDue = false;
  if (row.firstTryRight && w.status !== 'gelernt' && w.status !== 'recheck') w.status = 'known';
  // D39 (9.9): only planned level items and warm-up items count; returns, Peek-aided answers, checks and placement never do.
  const ev = evidenceAction(row, item.kind, st.progress.lastPlayGateOk);
  if (ev === 'hold') run.pendingRights = [...(run.pendingRights || []), N.id]; // applied at the end of the play, if it passes the 55% gate
  else if (ev === 'apply') { const r = applyRight(w, d, retireAfter()); if (r.shine) run.newShine = [...new Set([...(run.newShine || []), N.id])]; } // warm-up gap fill
  else if (ev === 'miss') applyMiss(w); // a first-try miss: 1 off the hidden count, at once
  if ((ev === 'hold' || ev === 'apply' || (row.kind === 'warmup' && row.firstTryRight && !row.peek)) && st.progress.practise.includes(N.id)) { st.progress.practise = st.progress.practise.filter((x) => x !== N.id); S.saveProgress(st.pid, st.progress); } // practised: off the "Nochmal üben" list
  st.words[N.id] = w; S.saveWord(st.pid, N.id, w);
  S.add('attempts', { pid: st.pid, ts: Date.now(), day: d, ...row, status: w.status });
  if (N.id === 'maedchen') S.saveProgress(st.pid, st.progress);
}
const retireAfter = () => st.settings.retireAfter || C.RETIRE_AFTER;
async function levelEnd(L, run) {
  // D39 play gate: rights held in the run count only if the whole play reached 55% of its planned sparks.
  const gate = gateOk(run.sparks2, run.planned); const d = S.today();
  if (gate) for (const id of new Set(run.pendingRights || [])) {
    const w = S.migrateWord(st.words[id]); const r = applyRight(w, d, retireAfter());
    if (r.shine) run.newShine = [...new Set([...(run.newShine || []), id])]; if (r.gelernt) run.newGelernt = [...new Set([...(run.newGelernt || []), id])];
    st.words[id] = w; await S.saveWord(st.pid, id, w);
  }
  st.progress.lastPlayGateOk = gate;
  const P = st.progress; const lv = L.level; const prev = P.best[lv];
  const firstCompletion = !prev || !prev.plays;
  P.best[lv] = { sparks2: Math.max(prev ? prev.sparks2 : 0, run.sparks2), plays: (prev ? prev.plays : 0) + 1, finishedOn: S.today(), geschafft: prev ? prev.geschafft : false };
  if (lv < 6 && !P.unlocked.includes(lv + 1)) P.unlocked.push(lv + 1);
  P.playCount[lv] = (P.playCount[lv] || 0) + 1;
  P.topNext = [...new Set(run.capped || [])];
  P.practise = [...new Set([...(run.capped || []), ...P.practise])].slice(0, 10);
  P.lastMissedPeeked = [...new Set([...(run.missedWords || []), ...(run.peekWords || [])])];
  P.totalSparks2 = Object.values(P.best).reduce((s, b) => s + (b.sparks2 || 0), 0);
  P.testOutUnlockedAfterPlay = true;
  st.progress = await S.saveProgress(st.pid, P);
  await S.add('history', { pid: st.pid, ts: Date.now(), kind: 'level', level: lv, gateOk: gate, newGelernt: run.newGelernt || [], sparks2: run.sparks2, items: run.pos, misses: run.misses || 0, peeks: run.peeks || 0, accidental: run.accidental || 0, log: run.log });
  await S.del('run', st.pid);
  st.session++;
  const newHats = checkHats(st.progress, false); st.progress = await S.saveProgress(st.pid, st.progress);
  // Post-check (9.5, Q-G11): once, after the last item of the first PLAY completion of level 6, before the celebration.
  const pl = st.progress.placement;
  if (lv === 6 && firstCompletion && pl.done && !pl.skipped && !pl.postDone && !st.settings.skipPlacement) return neutralCheck('post', () => levelEndScreen(L, run, newHats));
  levelEndScreen(L, run, newHats);
}
function levelEndScreen(L, run, newHats) {
  const lv = L.level;
  // fb7f: on the end screens of the Pro levels 8-10, "Neu im Wörterbuch" never shows a word from levels 1-6.
  const nb = (run.newInBook || []).map((id) => BY_ID[id]).filter(Boolean).filter((n) => lv < 8 || n.level >= 7).slice(0, 3); // fb7c: at most 3 new words on the level end; the rest stay in the Woerterbuch
  const next = LEVELS.find((x) => x.level === lv + 1);
  const med = medalOf(run.sparks2, run.planned);
  const medLbl = med === MEDAL.GOLD ? t('end.medal.gold') : med === MEDAL.SILVER ? t('end.medal.silver') : t('end.medal.bronze');
  const hatNote = newHats && newHats.length ? ' · ' + t('hats.new') + ' ' + t('hat.' + newHats[0]) : '';
  screen('levelend', [
    h('div', 'endbox3', [
      h('div', 'end-block end-result', [
        h('div', '', [
          h('h2', '', [t('hideout.level', { n: lv }) + ' — ' + t('end.done')]),
          h('p', 'sparks', [t('end.sparks', { n: fmtSparks(run.sparks2) }) + hatNote]),
        ]),
        h('div', 'medal-pill', [medLbl]),
      ], { 'data-block': '1' }),
      h('div', 'end-block end-words', [
        h('p', 'nbt', [nb.length ? t('end.newWords') : t('level.rest')]),
        nb.length ? h('div', 'newwords', nb.map((n) => h('span', 'nw f-' + n.article, [n.article + ' ' + n.noun]))) : null,
      ], { 'data-block': '2' }),
      h('div', 'end-block end-actions', [
        btn(t('btn.hideout'), 'primary backbtn', hideout, { 'data-act': 'back' }),
        btn(t('btn.again'), '', () => startLevel(lv, null), { 'data-act': 'again' }),
        next ? btn(t('btn.nextLevel'), '', () => startLevel(next.level, null), { 'data-act': 'next' }) : null,
      ], { 'data-block': '3' }),
    ]),
  ]);
  A.fx('chime'); A.voice(['ui/fertig']);
}
// ---------- S14 pause
function pauseOverlay() {
  const ov = h('div', 'overlay pause', [h('div', 'panel', [h('h2', '', [t('pause.title')]),
    btn(t('btn.resume'), 'primary', () => { ov.remove(); document.removeEventListener('keydown', k, true); st.ctrl && st.ctrl.resume(); }, { 'data-focus': '1' }),
    btn([icon('speaker'), h('span', '', [t('pause.sound') + ': ' + t(st.settings.sound ? 'btn.on' : 'btn.off')])], 'snd', async (e) => { st.settings.sound = !st.settings.sound; applySettings(); await saveSettings(); e.currentTarget.querySelector('span').textContent = t('pause.sound') + ': ' + t(st.settings.sound ? 'btn.on' : 'btn.off'); }),
    btn(t('btn.hideout'), '', () => { ov.remove(); document.removeEventListener('keydown', k, true); hideout(); })])]);
  const k = (e) => { if (e.key === 'Escape' && !e.repeat) { e.preventDefault(); e.stopImmediatePropagation(); ov.remove(); document.removeEventListener('keydown', k, true); st.ctrl && st.ctrl.resume(); } };
  document.addEventListener('keydown', k, true);
  app.append(ov); ov.querySelector('button').focus();
}
// ---------- S12 Word Book
const PAGES = [['chen', (n) => n.type === 'rule' && n.ending === '-chen'], ['e', (n) => n.type === 'rule' && n.ending === '-e'], ['er', (n) => n.type === 'rule' && n.ending === '-er'],
  ['ung', (n) => n.type === 'rule' && n.ending === '-ung'], ['memory', (n) => n.type === 'memory'], ['rb', (n) => n.type === 'rulebreaker']];
const PAGE_CHAR = { chen: 'keno', e: 'keno', er: 'erni', ung: 'erni', memory: null, rb: 'rb' };
function bookScreen(back, page = 'chen') {
  const tabs = h('nav', 'tabs', PAGES.map(([k]) => btn(t('book.page.' + k), 'tab' + (k === page ? ' on' : ''), () => { A.fx('page'); bookScreen(back, k); })));
  const [, f] = PAGES.find(([k]) => k === page);
  const words = NOUNS.filter(f);
  const head = h('div', 'pagehead', [PAGE_CHAR[page] ? h('img', '', [], { src: `art/char-${PAGE_CHAR[page]}.svg`, alt: '' }) : h('img', '', [], { src: 'art/merkmuetze.svg', alt: '' }),
    h('p', '', [page === 'memory' ? t('book.memory.line') : page === 'rb' ? t('book.rb.line') : t('rule.' + page)])]);
  const cards = words.map((n) => {
    const w = st.words[n.id];
    if (!w || !w.inBook) return h('div', 'card empty', [], { 'aria-label': t('book.empty') });
    const word = n.type === 'memory' ? [h('span', '', [n.noun])] : [h('span', '', [n.stem]), h('span', 'endhl', [n.ending.slice(1)])];
    const c = btn([h('img', 'cpic', [], { src: `art/critter/${n.id}.svg`, alt: '' }), h('div', 'cword', [h('span', 'art', [n.article + ' ']), ...word]),
      n.category === 'verb-noun' ? h('span', 'vnote', [t('rule.verbnoun')]) : null,
      h('img', 'cshape', [], { src: `art/shape-${{ der: 'shield', die: 'crown', das: 'star' }[n.article]}.svg`, alt: '' }), w.shine ? h('i', 'shine') : null, w.status === 'gelernt' ? h('span', 'gel', [t('book.gelernt')]) : null], 'card f-' + n.article, () => { if (hasWordAudio(n.id)) A.voice(['chunk/' + n.id]); c.classList.remove('grow'); void c.offsetWidth; c.classList.add('grow'); }, { 'data-id': n.id });
    return c;
  });
  screen('book', [h('header', 'top', [btn([icon('back')], 'iconbtn', () => back(), { 'aria-label': t('btn.hideout') }), h('h2', '', [t('book.title')])]), tabs, head, h('div', 'cards', cards)]);
}
// ---------- S15 kid settings
function settingsScreen() {
  const row = (key, label) => btn(t(label) + ': ' + t(st.settings[key] ? 'btn.on' : 'btn.off'), 'setrow', async () => { st.settings[key] = !st.settings[key]; await saveSettings(); applySettings(); settingsScreen(); }, { 'data-set': key });
  const cycLock = btn(t('settings.fixLock') + ': ' + ((st.settings.fixLockMs || 1100) / 1000).toFixed(1) + ' s', 'setrow', async () => {
    const seq = [1000, 1100, 1200]; const i = seq.indexOf(st.settings.fixLockMs || 1100);
    st.settings.fixLockMs = seq[(i + 1) % seq.length]; await saveSettings(); settingsScreen();
  }, { 'data-set': 'fixLockMs' });
  const cycWords = btn(t('settings.wordsPerLevel') + ': ' + (st.settings.wordsPerLevel || 10), 'setrow', async () => {
    const seq = [10, 11, 12]; const i = seq.indexOf(st.settings.wordsPerLevel || 10);
    st.settings.wordsPerLevel = seq[(i + 1) % seq.length]; await saveSettings(); settingsScreen();
  }, { 'data-set': 'wordsPerLevel' });
  const cycWash = btn(t('settings.colourWash') + ': ' + t('wash.' + (st.settings.colourWash || 'soft')), 'setrow', async () => {
    const seq = ['soft', 'normal', 'off']; const i = seq.indexOf(st.settings.colourWash || 'soft');
    st.settings.colourWash = seq[(i + 1) % seq.length]; await saveSettings(); settingsScreen();
  }, { 'data-set': 'colourWash' });
  screen('settings', [h('div', 'topbar', [btn(t('btn.hideout'), 'back', hideout), h('h2', '', [t('settings.title')])]),
    h('div', 'setlist', [row('sound', 'settings.sound'), row('music', 'settings.music'), row('reducedMotion', 'settings.motion'), row('tapTap', 'settings.taptap'), row('largeText', 'settings.bigtext'), cycWords, cycWash])]);
}
function gateScreen(next, back) {
  const list = STR.parent_gate; const [q, a] = list[Date.now() % list.length];
  let val = '';
  const out = h('div', 'gateval', ['']);
  const keys = h('div', 'keys', ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'C', '0', 'OK'].map((k) => btn(k === 'C' ? t('gate.clear') : k === 'OK' ? t('gate.ok') : k, 'key', () => {
    if (k === 'C') val = ''; else if (k === 'OK') { if (Number(val) === a) return next(); val = ''; } else if (val.length < 4) val += k;
    out.textContent = val;
  }, { 'data-k': k })));
  screen('gate', [h('header', 'top', [btn([icon('back')], 'iconbtn', back, { 'aria-label': t('btn.hideout') }), h('h2', '', [t('gate.title')])]), h('p', 'gq', [t('gate.ask', { q })]), out, keys]);
}
// ---------- S17 parent view (full, Drop 2)
async function parentView() { // S17 (11.5)
  const atts = await S.all('attempts'); const s = st.settings; const ptKeys = await S.allKeys('playtime');
  const blocks = [];
  for (const pid of PLAYERS) {
    const P = await S.loadProgress(pid); const W = await S.loadWords(pid);
    const mineAll = atts.filter((x) => x.pid === pid);
    const mine = mineAll.filter((x) => (x.kind === 'level' || x.kind === 'warmup') && !x.isReturn);
    if (!Object.keys(W).length && !mineAll.length) continue;
    const ws = Object.values(W);
    const inBook = ws.filter((w) => w.inBook).length, shine = ws.filter((w) => w.shine).length;
    const gel = ws.filter((w) => w.status === 'gelernt' || w.status === 'recheck').length, rech = ws.filter((w) => w.status === 'recheck').length;
    // next-day retest (11.5): day-one first-try rights that are first-try right at the first appearance on a later day
    const byWord = {}; for (const a of mine.slice().sort((x, y) => x.ts - y.ts)) (byWord[a.word] = byWord[a.word] || []).push(a);
    let rt = 0, rtOk = 0; for (const list of Object.values(byWord)) { const d1 = list[0]; if (!d1.firstTryRight) continue; const later = list.find((a) => a.day > d1.day); if (later) { rt++; if (later.firstTryRight) rtOk++; } }
    const groups = [['-chen', (n) => n.type === 'rule' && n.ending === '-chen'], ['-e', (n) => n.type === 'rule' && n.ending === '-e'], ['-er', (n) => n.type === 'rule' && n.ending === '-er'], ['-ung', (n) => n.type === 'rule' && n.ending === '-ung'], [t('parent.acc.memory'), (n) => n.type === 'memory'], [t('parent.acc.rb'), (n) => n.type === 'rulebreaker']];
    const bars = groups.map(([label, f]) => { const xs = mine.filter((x) => BY_ID[x.word] && f(BY_ID[x.word])); const r = xs.length ? xs.filter((x) => x.firstTryRight).length / xs.length : null;
      const bar = h('div', 'bar', [h('i', '')]); if (r !== null) bar.firstChild.style.width = Math.round(r * 100) + '%';
      return h('div', 'accrow', [h('span', 'al', [label]), bar, h('span', 'av', [r === null ? '-' : Math.round(r * 100) + '% (' + xs.length + ')'])]); });
    const lv = LEVELS.map((L) => h('span', 'lvst', [`${L.level}: ${P.best[L.level] ? (P.best[L.level].geschafft ? t('parent.geschafft') : t('parent.played')) : t('parent.notyet')}`]));
    // Damals und jetzt
    const right = (rows) => rows.filter((r) => BY_ID[r.id] && BY_ID[r.id].article === r.article).length;
    const pl = P.placement; const dj = [];
    if (pl.skipped) dj.push(h('p', 'note', [t('parent.place.skipped')]));
    else if (!pl.done) dj.push(h('p', 'note', [t('parent.place.notyet')]));
    else { dj.push(h('p', 'pre', [t('parent.pre', { n: right(pl.partB) })])); dj.push(h('p', 'post', [pl.postDone ? t('parent.post', { n: right(pl.post) }) : t('parent.post.none')])); }
    // Nochmal üben
    const pr = practiseList(P, W);
    const prRows = pr.length ? pr.map((id) => h('div', 'prrow', [h('img', '', [], { src: `art/critter/${id}.svg`, alt: '' }), h('span', '', [chunk(BY_ID[id])]), btn(t('practise.play'), 'small', () => startPractice(pid, id), { 'data-practise': id })])) : [h('p', 'note', [t('practise.none')])];
    // time per day (last 7 days with play)
    const days = ptKeys.filter((k) => String(k).startsWith(pid + ':')).sort().slice(-7);
    const times = []; for (const k of days) { const sec = (await S.get('playtime', k)) || 0; times.push(h('span', 'tday', [t('parent.minutes', { d: String(k).slice(pid.length + 1 + 5), n: Math.max(1, Math.round(sec / 60)) })])); }
    blocks.push(h('div', 'pblock', [h('img', 'pp', [], { src: `art/player-${pid}.svg`, alt: '' }), h('div', 'pcol', [
      h('p', '', [t('parent.words', { n: inBook })]), h('p', '', [t('parent.shine', { n: shine })]), h('p', '', [t('parent.gelernt', { n: gel })]), h('p', '', [t('parent.recheckN', { n: rech })]),
      h('p', 'retest', [rt ? t('parent.retest', { p: Math.round((rtOk / rt) * 100) + '% (' + rtOk + '/' + rt + ')' }) : t('parent.retest.none')]),
      h('p', 'acc', [t('parent.accuracy')]), ...bars, h('p', 'lvls', [t('parent.levels') + ': ', ...lv]),
      h('h3', '', [t('parent.damals')]), ...dj,
      h('h3', '', [t('practise.title')]), h('p', 'note', [t('practise.note')]), h('div', 'prlist', prRows),
      h('h3', '', [t('parent.time')]), h('p', 'times', times.length ? times : [t('parent.none')]),
      h('p', 'note', [t('parent.testout')]),
    ])], { 'data-pid': pid }));
  }
  const tog = (key, label, after) => btn([h('span', 'sl', [t(label)]), h('span', 'sv ' + (s[key] ? 'on' : ''), [t(s[key] ? 'btn.on' : 'btn.off')])], 'toggle', async () => { s[key] = !s[key]; applySettings(); await saveSettings(); (after || parentView)(); }, { 'data-k': key });
  const retire = h('div', 'prow', [h('span', 'sl', [t('parent.retire', { n: s.retireAfter })]),
    btn('-', 'small', async () => { s.retireAfter = Math.max(3, s.retireAfter - 1); await saveSettings(); parentView(); }, { 'data-act': 'retire-' }),
    btn('+', 'small', async () => { s.retireAfter = Math.min(5, s.retireAfter + 1); await saveSettings(); parentView(); }, { 'data-act': 'retire+' })]);
  screen('parent', [h('header', 'top', [btn([icon('back')], 'iconbtn', () => (st.pid ? hideout() : startScreen()), { 'aria-label': t('parent.close') }), h('h2', '', [t('parent.title')]), badge()]),
    h('div', 'pscroll', [
      st.voiceAi ? h('p', 'note', [t('parent.voiceNote')]) : null, h('p', 'note', [t('parent.drop')]),
      h('div', 'prow', [h('span', 'sl', [t('parent.lang')]), btn('Deutsch', 'lang' + (s.lang === 'de' ? ' on' : ''), async () => { s.lang = 'de'; applySettings(); await saveSettings(); parentView(); }, { 'data-lang': 'de' }), btn('English', 'lang' + (s.lang === 'en' ? ' on' : ''), async () => { s.lang = 'en'; applySettings(); await saveSettings(); parentView(); }, { 'data-lang': 'en' })]),
      ...(blocks.length ? blocks : [h('p', '', [t('parent.none')])]),
      tog('allLevelsOpen', 'parent.allopen'), tog('skipPlacement', 'parent.skipPlacement'), retire,
      h('div', 'prow', [h('span', 'sl', [t('parent.fixLock') + ': ' + ((s.fixLockMs || 1100) / 1000).toFixed(1) + ' s']), btn('-', 'small', async () => { const q = [1000, 1100, 1200]; const i = q.indexOf(s.fixLockMs || 1100); s.fixLockMs = q[Math.max(0, i - 1)]; await saveSettings(); parentView(); }, { 'data-set': 'fixLockMs-' }), btn('+', 'small', async () => { const q = [1000, 1100, 1200]; const i = q.indexOf(s.fixLockMs || 1100); s.fixLockMs = q[Math.min(2, i + 1)]; await saveSettings(); parentView(); }, { 'data-set': 'fixLockMs+' })]), tog('sound', 'settings.sound'), tog('reducedMotion', 'settings.motion'), tog('tapTap', 'settings.taptap'), tog('largeText', 'settings.bigtext'),
      h('div', 'prow', [btn(t('parent.export'), '', () => exportCsv(atts), { 'data-act': 'csv' }), btn(t('parent.delete'), 'danger', () => confirmDelete(), { 'data-act': 'delete' })]),
    ])]);
}
function exportCsv(atts) {
  const cols = ['player', 'date', 'time', 'kind', 'level', 'word', 'article', 'type', 'ending', 'firstTryRight', 'peek', 'misses', 'sortMs', 'input', 'isReturn', 'isRetireCheck', 'checkKind', 'status'];
  const esc = (v) => { const x = v === null || v === undefined ? '' : String(v); return /[",\n]/.test(x) ? '"' + x.replace(/"/g, '""') + '"' : x; };
  const rows = atts.map((a) => { const d = new Date(a.ts); return [a.pid, a.day, d.toTimeString().slice(0, 8), a.kind, a.level, BY_ID[a.word] ? BY_ID[a.word].noun : a.word, a.article, a.type, a.ending, a.firstTryRight, a.peek, a.misses, a.sortMs, a.input, a.isReturn, a.isRetireCheck, a.checkKind, a.status].map(esc).join(','); });
  const blob = new Blob(['\ufeff' + [cols.join(','), ...rows].join('\n')], { type: 'text/csv;charset=utf-8' });
  const a = h('a', '', [], { href: URL.createObjectURL(blob), download: 'ending-gang.csv' }); document.body.append(a); a.click(); a.remove();
}
function confirmDelete() {
  const ov = h('div', 'overlay', [h('div', 'panel', [h('p', '', [t('parent.deleteAsk')]), btn(t('btn.yes'), 'danger', async () => { await S.wipe(); st.settings = S.defaultSettings(); st.pid = null; st.words = {}; applySettings(); ov.remove(); startScreen(); }, { 'data-act': 'yes' }), btn(t('btn.no'), 'primary', () => ov.remove())])]);
  app.append(ov);
}
// ======================= Drop 2 =======================
// ---------- hats (10.3): cosmetic only, never expire, change nothing in play
const hatRule = (H) => (H.level ? t('hats.rule.level', { n: H.level }) : t('hats.rule.sparks', { n: H.sparks }));
function hatsScreen() { // S13 wardrobe: 3 hats per house, the next unlock rule is always shown
  const P = st.progress;
  const next = HATS.find((H) => !P.hats.unlocked.includes(H.id));
  const cols = ['der', 'die', 'das'].map((k) => {
    const worn = P.hats.worn[k];
    const pic = h('div', 'hhouse', [h('img', '', [], { src: `art/house-${k}.svg`, alt: '' }), worn ? h('img', 'hhat', [], { src: `art/hat/${worn}.svg`, alt: '' }) : null]);
    const hats = HATS.filter((H) => H.house === k).map((H) => {
      const open = P.hats.unlocked.includes(H.id);
      return btn([h('img', '', [], { src: `art/hat/${H.id}.svg`, alt: '' }), h('span', '', [open ? t('hat.' + H.id) : hatRule(H)])], 'hatbtn' + (open ? '' : ' locked') + (worn === H.id ? ' worn' : ''), async () => {
        if (!open) return;
        P.hats.worn[k] = worn === H.id ? null : H.id; A.fx('wobble', { gain: 0.5 });
        st.progress = await S.saveProgress(st.pid, P); hatsScreen();
      }, { 'data-hat': H.id, 'aria-disabled': open ? 'false' : 'true' });
    });
    return h('div', 'hatcol', [pic, h('p', 'hname2', [t('house.' + k)]), h('div', 'hatrow', hats)]);
  });
  screen('hats', [h('header', 'top', [btn([icon('back')], 'iconbtn', hideout, { 'aria-label': t('btn.hideout') }), h('h2', '', [t('hats.title')])]),
    h('p', 'hatnext', [next ? t('hats.next', { rule: hatRule(next) }) : t('hats.all')]), h('p', 'note', [t('hats.wear')]), h('div', 'hatcols', cols)]);
}
// ---------- placement check (9.5): S3 intro, S4 Part A (8 pictures), S5 Part B (6 neutral sorts). Resumes at the next item.
const PART_A = { busfahrer: ['hund', 'ball'], maedchen: ['kuh', 'tasche'], schnecke: ['blume', 'zug'], zauberer: ['lehrer', 'buch'], gaertner: ['blume', 'lehrer'], kreuzung: ['auto', 'haus'], heizung: ['lampe', 'bett'], verpackung: ['apfel', 'tasse'] };
const PART_B = ['apfel', 'tuer', 'bett', 'zeitung', 'baecker', 'schnecke'];
const placeRng = () => rngOn({ rng: seedFrom(hashStr(st.pid) ^ 0x5eed) }); // placement order and picture positions (9.7)
function shuffle(rng, a) { const x = a.slice(); for (let i = x.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [x[i], x[j]] = [x[j], x[i]]; } return x; }
function placementIntro() {
  screen('placeintro', [
    h('div', 'panel', [
      h('h2', '', [t('place.title')]),
      h('div', 'endbtns', [
        btn(t('btn.go'), 'primary', () => partA(), { 'data-act': 'go' }),
        btn(t('btn.skipPlace'), '', async () => {
          st.progress.placement = { ...st.progress.placement, done: true, skipped: true };
          st.progress = await S.saveProgress(st.pid, st.progress);
          enterHideout();
        }, { 'data-act': 'skip-placement' }),
      ]),
    ]),
  ]);
  A.voice(['place/intro']);
}
function partAPlan() {
  const rng = placeRng(); const order = shuffle(rng, Object.keys(PART_A));
  return order.map((id) => ({ id, pics: shuffle(rng, [id, ...PART_A[id]]) })); // the 2 wrong pictures are fixed (Q-G14); only positions are seeded
}
function partA() {
  const P = st.progress; const plan = partAPlan(); const i = P.placement.partA.length;
  if (i >= plan.length) return finishPartA();
  const it = plan[i]; let done = false;
  const pics = it.pics.map((id) => btn([h('img', '', [], { src: `art/critter/${id}.svg`, alt: '' })], 'pic', async (e) => {
    if (done) return; done = true; e.currentTarget.classList.add('chosen');
    A.voice(['place/danke']);
    P.placement.partA.push({ id: it.id, ok: id === it.id });
    S.add('attempts', { pid: st.pid, ts: Date.now(), day: S.today(), kind: 'partA', level: BY_ID[it.id].level, word: it.id, article: BY_ID[it.id].article, type: BY_ID[it.id].type, ending: BY_ID[it.id].ending, landed: id, firstTryRight: id === it.id, peek: false, misses: 0, sortMs: null, input: 'tap', isReturn: false, isRetireCheck: false, checkKind: null });
    st.progress = await S.saveProgress(st.pid, P);
    setTimeout(partA, 800);
  }, { 'data-id': id }));
  const s = screen('parta', [h('div', 'top', [h('h2', '', [t('place.tap')]), h('span', 'dots', [`${i + 1} / ${plan.length}`])]),
    btn([icon('speaker')], 'iconbtn hear', () => A.voice(['bare/' + it.id]), { 'aria-label': t('meet.tap'), 'data-act': 'hear' }), h('div', 'pics', pics)]);
  s.dataset.word = it.id;
  A.voice(i === 0 ? ['place/tap', '|pause', 'bare/' + it.id] : ['bare/' + it.id]);
}
async function finishPartA() {
  const P = st.progress; const meet = {};
  for (const r of P.placement.partA) if (!r.ok) { const lv = BY_ID[r.id].level; meet[lv] = meet[lv] || []; if (meet[lv].length < C.MEET_MAX_PER_LEVEL) meet[lv].push(r.id); } // first 2 per level, Part A order
  P.meet = meet; st.progress = await S.saveProgress(st.pid, P);
  partBStart();
}
function partBStart() {
  screen('placeb', [h('h2', '', [t('place.houses')]), h('p', '', [t('place.housesTip')]), h('div', 'demohouses', ['der', 'die', 'das'].map((k) => h('img', '', [], { src: `art/house-${k}.svg`, alt: '' }))),
    btn(t('btn.go'), 'primary', () => neutralCheck('pre', async () => { st.progress.placement.done = true; st.progress = await S.saveProgress(st.pid, st.progress); enterHideout(); }), { 'data-act': 'go' })]);
  A.voice(['place/houses']);
}
// Part B (pre) and the post-check: neutral sorting on the play street, no right or wrong shown, no lock/return/sparks/Peek.
function neutralCheck(kind, after) {
  const P = st.progress; const key = kind === 'pre' ? 'partB' : 'post';
  const left = PART_B.filter((id) => !P.placement[key].some((r) => r.id === id));
  if (!left.length) { if (kind === 'post') P.placement.postDone = true; return S.saveProgress(st.pid, P).then((p) => { st.progress = p; after(); }); }
  const run = { kind, level: kind === 'pre' ? 0 : 6, queue: left.map((id) => ({ id, kind: 'planned', peek: false })), pos: 0, sparks2: 0, planned: left.length, roofs: {}, revealed: [], retCount: {}, peekReturned: {}, peeksUsed: 0, rng: seedFrom(1), recentRule: [], playIndex: 0 };
  A.stopVoice(); if (st.ctrl) { st.ctrl.destroy(); st.ctrl = null; } clear(app);
  st.ctrl = startPlay(app, {
    pid: st.pid, level: run.level, levelInfo: {}, run, words: st.words, settings: st.settings, mode: kind, flags: st.progress, hats: P.hats.worn,
    onSave: () => {}, onPause: () => pauseOverlay(),
    onItemDone: async (row) => { P.placement[key].push({ id: row.word, article: row.landed }); S.add('attempts', { pid: st.pid, ts: Date.now(), day: S.today(), ...row, kind, status: null }); st.progress = await S.saveProgress(st.pid, P); },
    onEnd: async () => { if (kind === 'post') P.placement.postDone = true; st.progress = await S.saveProgress(st.pid, P); after(); },
  });
}
// ---------- MEET cards (S10): before a level, for words missed in Part A (max 2 per level), shown once
function meetCards(level, go) {
  const P = st.progress; const ids = (P.meet[level] || []).slice(0, C.MEET_MAX_PER_LEVEL);
  if (!ids.length || P.meetShown[level] || st.settings.skipPlacement) return go();
  let i = 0;
  const show = () => {
    if (i >= ids.length) { P.meetShown[level] = true; S.saveProgress(st.pid, P).then((p) => { st.progress = p; go(); }); return; }
    const n = BY_ID[ids[i]];
    const audible = hasWordAudio(n.id);
    const pic = audible
      ? btn([h('img', '', [], { src: `art/critter/${n.id}.svg`, alt: '' })], 'meetpic', () => A.voice(['chunk/' + n.id]), { 'aria-label': t('meet.tap'), 'data-act': 'hear' })
      : h('div', 'meetpic', [h('img', '', [], { src: `art/critter/${n.id}.svg`, alt: '' })]);
    const s = screen('meet', [h('h2', '', [t('meet.title')]), pic, h('p', 'meetword', [chunk(n)]), audible ? h('p', 'note', [t('meet.tap')]) : null,
      btn(t('btn.next'), 'primary', () => { i++; show(); }, { 'data-act': 'next' })]);
    s.dataset.word = n.id;
    const w = S.migrateWord(st.words[n.id]); w.met = true; st.words[n.id] = w; S.saveWord(st.pid, n.id, w);
    if (audible) A.voice(['chunk/' + n.id]);
  };
  show();
}
// ---------- Hideout entry: the warm-up (S6) at the first session on a new calendar day, only if words are due (9.6)
const active = activeWord;
const practiseList = (P, W) => practiseListPure(P, W, (id) => !!BY_ID[id]);
function dueWords(W, day) {
  return Object.keys(W).filter((id) => { const w = W[id]; if (!active(w) || w.shine) return false; const d = new Set(w.daysRight || []); return w.reviewDue || (d.size === 1 && [...d][0] < day); })
    .sort((a, b) => ((W[a].lastSeen || '') < (W[b].lastSeen || '') ? -1 : (W[a].lastSeen || '') > (W[b].lastSeen || '') ? 1 : a < b ? -1 : 1));
}
async function enterHideout() {
  const P = st.progress; const day = S.today();
  if (P.lastSessionDay !== day) {
    const firstDay = !P.lastSessionDay; P.lastSessionDay = day; st.progress = await S.saveProgress(st.pid, P);
    if (!firstDay && P.warmupSkippedOn !== day && P.warmupDoneOn !== day) {
      const ids = [...new Set([...practiseList(P, st.words), ...dueWords(st.words, day)])].slice(0, C.WARMUP_MAX);
      if (ids.length) return warmupCard(ids);
    }
  }
  hideout();
}
function warmupCard(ids) {
  const skip = async () => { st.progress.warmupSkippedOn = S.today(); st.progress = await S.saveProgress(st.pid, st.progress); hideout(); };
  screen('warmcard', [h('img', 'wchar', [], { src: 'art/char-keno.svg', alt: '' }), h('div', '', [h('h2', '', [t('warm.title')]), h('p', '', [t('warm.line')]),
    h('div', 'endbtns', [btn(t('btn.go'), 'primary', () => playWarmup(ids, 'warmup'), { 'data-act': 'go' }), btn(t('btn.skipWarm'), '', skip, { 'data-act': 'skip' })])])]);
  A.fx('chime'); A.voice(['ui/schau']);
}
function playWarmup(ids, why) { // warm-up and the "Nochmal üben" mini warm-up: same play rules (returns, fix), Peek without cap, no sparks
  const day = S.today(); const dayNo = Math.floor(Date.parse(day) / 864e5);
  const rs = { rng: seedFrom(hashStr(st.pid) ^ 0x3a3a ^ dayNo) };
  const order = [...ids]; // fb7c: keep the spec 9.6 order ("Nochmal üben" list first, then due words, oldest first) instead of shuffling it
  // keep the run limit (max 2 of one house in a row)
  for (let k = 2; k < order.length; k++) if (BY_ID[order[k]].article === BY_ID[order[k - 1]].article && BY_ID[order[k]].article === BY_ID[order[k - 2]].article) { const j = order.findIndex((x, m) => m > k && BY_ID[x].article !== BY_ID[order[k]].article); if (j > 0) [order[k], order[j]] = [order[j], order[k]]; }
  const run = { kind: 'warmup', level: 0, seed: rs.rng, rng: rs.rng, queue: order.map((id) => ({ id, kind: 'planned', peek: true })), pos: 0, retCount: {}, peekReturned: {}, sparks2: 0, missStreak: 0, calmLeft: 0, tapLeft: 0, recentRule: [],
    peeksUsed: 0, revealed: [], roofs: {}, planned: order.length, playIndex: 0, newInBook: [], capped: [], missedWords: [], peekWords: [] };
  const done = async (skipped) => {
    if (why === 'warmup') { if (skipped) st.progress.warmupSkippedOn = day; else st.progress.warmupDoneOn = day; st.progress = await S.saveProgress(st.pid, st.progress); }
    if (skipped) return hideout();
    const s = screen('warmdone', [h('img', 'wchar', [], { src: 'art/char-keno.svg', alt: '' }), h('h2', '', [t('warm.done')]), run.newShine && run.newShine.length ? h('div', 'newwords', run.newShine.map((id) => h('span', 'nw shiny', [h('img', '', [], { src: `art/critter/${id}.svg`, alt: '' }), BY_ID[id].noun]))) : null,
      btn(t('btn.next'), 'primary', hideout, { 'data-act': 'next' })]);
    s.dataset.shine = (run.newShine || []).join(',');
    A.voice(['ui/gut']);
  };
  A.stopVoice(); if (st.ctrl) { st.ctrl.destroy(); st.ctrl = null; } clear(app);
  st.ctrl = startPlay(app, {
    pid: st.pid, level: 0, levelInfo: {}, run, words: st.words, settings: st.settings, mode: 'warmup', flags: st.progress, hats: st.progress.hats.worn,
    onSave: () => {}, onPause: () => pauseOverlay(), onItemDone: (row, item, N) => itemDone(row, item, N, run),
    onEnd: () => done(false), onSkip: why === 'warmup' ? () => done(true) : null, skipLabel: t('btn.skipWarm'),
  });
}
async function startPractice(pid, id) { // "play this" from the parent view: a mini warm-up with that one word, for that player
  st.pid = pid; st.progress = await S.loadProgress(pid); st.words = await S.loadWords(pid);
  playWarmup([id], 'practise');
}
// ---------- playtime (11.2): seconds in play, only while visible; idle gaps over 60 s are not counted. Information only.
let lastInput = Date.now(); const ptCache = {};
addEventListener('pointerdown', () => { lastInput = Date.now(); }, true); addEventListener('keydown', () => { lastInput = Date.now(); }, true);
setInterval(async () => {
  if (document.hidden || !st.pid || !document.querySelector('.screen.play') || Date.now() - lastInput > 60000) return;
  const key = st.pid + ':' + S.today();
  if (ptCache[key] === undefined) ptCache[key] = (await S.get('playtime', key)) || 0;
  ptCache[key] += 5; S.put('playtime', key, ptCache[key]);
}, 5000);
// ---------- boot
async function boot() {
  const bad = assertConfig(); if (bad.length) { app.textContent = 'Config: ' + bad.join(', '); return; }
  await loadData();
  try { const m = await (await fetch('audio/manifest.json')).json(); st.voiceAi = m.sounds.some((x) => x.VOICE_SOURCE === 'ai'); } catch { st.voiceAi = C.VOICE_PIPELINE === 'ai'; }
  await S.open();
  st.settings = S.migrateSettings(await S.get('settings', 'main')); await saveSettings();
  applySettings();
  document.addEventListener('visibilitychange', () => { if (document.hidden) A.suspend(); else A.resume(); });
  if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js', { scope: './' }).catch(() => {});
  window.__egBooted = true;
  startScreen();
  
}
boot();
