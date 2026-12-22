// Play street (S9): one critter at a time, 3 houses (Der, Die, Das), Peek, pause. Item state machine of spec 6-7.
// Every timer runs on the game clock, which stops while paused, while the page is hidden and in portrait (5.2 Locks).
import { CONFIG as C } from './config.js';
import { BY_ID, t, chunk, ruleKey, hasWordAudio } from './data.js';
const RB_CLIPS = new Set(['fenster', 'mutter', 'auge', 'junge', 'kaese']);
const wordClips = (clips) => clips.filter((c) => { if (c.startsWith('bare/') || c.startsWith('chunk/')) return hasWordAudio(c.split('/')[1]); if (c.startsWith('rb/')) return RB_CLIPS.has(c.split('/')[1]); return true; });
import * as A from './audio.js';
import { insertReturn, PAIRS } from './queue.js';
import { rngOn, seedFrom } from './rng.js';
import { sparksFor } from './sparks.js';
import { h, clear } from './dom.js';

const HOUSES = ['der', 'die', 'das'];
const KEYMAP = { 1: 'der', 2: 'die', 3: 'das', ArrowLeft: 'der', ArrowDown: 'die', ArrowRight: 'das' };
const easeOut = (x) => 1 - (1 - x) * (1 - x);
const lerp = (a, b, k) => a + (b - a) * k;

export function startPlay(root, o) {
  // o: { pid, level, levelInfo, run, words, settings, mode, onItemDone(row, item), onSave(run), onEnd(summary), onPause(), dev }
  const run = o.run;
  const NEUTRAL = o.mode === 'pre' || o.mode === 'post'; // placement Part B / post-check: no right or wrong shown (9.5)
  const G = { now: 0, timers: [], tweens: [], paused: false, raf: 0, last: 0, speed: C.CLOCK_SPEED || 1, alive: true };
  const fxRng = rngOn({ rng: seedFrom(0xfeed ^ o.level ^ (run.playIndex || 0)) }); // animation-only stream (9.7)
  const learnRng = rngOn(run); // learning draws (return offsets) continue the saved run seed
  const houseOf = (id) => BY_ID[id].article;
  // ---------- DOM
  const el = {};
  el.street = h('section', 'screen play lvl' + o.level + ' wash-' + (o.settings.colourWash || 'soft') + (o.settings.reducedMotion ? ' rm' : ''), []);
  el.pause = h('button', 'btn pausebtn', [h('img', '', [], { src: 'art/icon-pause.svg', alt: '' })], { 'aria-label': t('btn.pause'), type: 'button' });
  el.door = h('div', 'door', [h('img', '', [], { src: 'art/icon-door.svg', alt: '' })]);
  el.jar = h('div', 'hudjar', [h('img', '', [], { src: 'art/icon-jar.svg', alt: '' }), h('div', 'fill')]);
  el.line = h('div', 'line', [], { 'aria-live': 'polite' });
  el.peek = h('button', 'btn peek', [h('img', '', [], { src: 'art/icon-peek.svg', alt: '' }), h('span', 'lbl', [t('btn.peek')])], { type: 'button' });
  el.peekDots = h('div', 'peekdots', [0, 1, 2].map(() => h('i', 'dot on')));
  el.peekChar = h('img', 'peekchar', [], { src: 'art/char-keno.svg', alt: '' });
  el.houses = h('div', 'houses');
  el.house = {};
  for (const k of HOUSES) {
    const roof = h('div', 'roof');
    const name = h('div', 'hname', [h('img', 'shape', [], { src: `art/shape-${{ der: 'shield', die: 'crown', das: 'star' }[k]}.svg`, alt: '' }), h('span', 'short', [t('house.short.' + k)]), h('span', 'long', [t('house.' + k)])]);
    const b = h('div', 'house ' + k, [roof, h('img', 'hpic', [], { src: `art/house-${k}.svg`, alt: '' }), name], { 'data-h': k, role: 'button', 'aria-label': t('house.' + k) });
    if (o.hats && o.hats[k]) b.append(h('img', 'hhat', [], { src: `art/hat/${o.hats[k]}.svg`, alt: '' }));
    el.house[k] = b; el.houses.append(b);
  }
  el.cr = h('div', 'critter', [], { tabindex: '-1' });
  el.pic = h('img', 'pic', [], { alt: '', draggable: 'false' });
  el.paint = h('div', 'paint');
  el.hat = h('div', 'hat');
  el.word = h('div', 'word');
  el.splash = h('div', 'splash');
  el.cr.append(el.splash, el.pic, el.paint, el.hat, el.word);
  el.bubble = h('div', 'bubble');
  el.banner = h('div', 'banner');
  el.street.append(el.door, el.houses, el.jar, el.pause, el.peek, el.peekDots, el.peekChar, el.line, el.cr, el.bubble, el.banner);
  if (o.onSkip) { el.skip = h('button', 'btn skipbtn', [o.skipLabel || ''], { type: 'button', 'data-act': 'skip' }); el.skip.addEventListener('click', () => { if (G.alive) o.onSkip(); }); el.street.append(el.skip); }
  if (NEUTRAL) el.street.classList.add('neutral');
  root.append(el.street);
  // ---------- layout (5.1): houses 180 where there is room, never under 120; 16 px gaps; Peek 120.
  const L = {};
  function layout() {
    const r = el.street.getBoundingClientRect(); L.W = r.width; L.H = r.height;
    const gap = C.GAP_PX;
    const S = Math.max(C.TOUCH_MIN_PX, Math.min(180, Math.floor(L.H * 0.4), Math.floor((L.W - 6 * gap) / 3)));
    L.S = S; L.houseTop = L.H - gap - S;
    el.street.style.setProperty('--hs', S + 'px');
    const rowW = 3 * S + 2 * gap; const x0 = (L.W - rowW) / 2;
    L.hc = {}; HOUSES.forEach((k, i) => { L.hc[k] = { x: x0 + i * (S + gap) + S / 2, y: L.houseTop + S / 2 }; });
    const top = 56; L.cx = L.W / 2; L.cy = Math.max(top + 75, Math.min(L.houseTop - 85, (top + L.houseTop) / 2 + 6));
    L.doorX = 176; L.doorY = 30; el.street.style.setProperty('--doorx', (L.doorX - 30) + 'px');
    if (!held && state !== 'flight') placeCritter();
  }
  // ---------- item state
  let item = null, N = null, state = 'idle', held = false;
  const cr = { x: 0, y: 0, s: 1, rot: 0 };
  let lockUntil = 0, holdUntil = 0, tReady = 0, readyIdle = 0, yawned = false, wiggled = false;
  let capToldItem = false, firstLanding = null, misses = 0, peekUsed = false, peekKind = null, tapStage = false, tapDone = false, lifted = false;
  let inputMeta = { input: 'key', flick: false, flickAngle: null };
  const placeCritter = () => { el.cr.style.transform = `translate(${cr.x - 75}px, ${cr.y - 75}px) scale(${cr.s}) rotate(${cr.rot}deg)`; };
  const schedule = (ms, fn) => { const x = { at: G.now + ms, fn }; G.timers.push(x); return x; };
  const tween = (to, dur, done, arc = 0) => { const fr = { ...cr }; G.tweens.push({ fr, to, start: G.now, dur, done, arc }); };
  // ---------- HUD
  function hud() {
    const max = run.planned * 2 || 1; el.jar.querySelector('.fill').style.height = Math.round(Math.min(1, run.sparks2 / max) * 46) + 'px';
    const left = C.PEEK_CAP - run.peeksUsed;
    el.peekDots.querySelectorAll('i').forEach((d, i) => d.classList.toggle('on', i < left));
    const allowed = peekAllowed();
    el.peek.classList.toggle('grey', !allowed); el.peek.setAttribute('aria-disabled', allowed ? 'false' : 'true');
    el.peek.hidden = o.mode === 'testout' || NEUTRAL; el.jar.hidden = o.mode !== 'level';
    el.peekDots.hidden = o.mode !== 'level';
  }
  const capUsed = () => o.mode === 'level' && run.peeksUsed >= C.PEEK_CAP;
  function peekAllowed() { // not during a lock, the Calm Gate hold, a fix, or on a return (7.2)
    if (!item || o.mode === 'testout' || !item.peek) return false;
    if (state !== 'ready' || G.now < holdUntil || G.paused) return false;
    if (peekUsed) return true; // pressing again only repeats, it uses no charge
    if (o.mode !== 'level') return true; // warm-up has no cap
    return run.peeksUsed < C.PEEK_CAP;
  }
  // ---------- items
  function nextItem() {
    clearFx();
    if (run.pos >= run.queue.length) return finish();
    item = run.queue[run.pos]; N = BY_ID[item.id];
    capToldItem = false; misses = 0; peekUsed = false; peekKind = null; firstLanding = null; lifted = false; tapDone = false; yawned = false; wiggled = false;
    tapStage = o.mode === 'level' && o.level >= C.ENDING_TAP_FROM_LEVEL && run.tapLeft > 0 && N.type === 'rule';
    el.pic.src = `art/critter/${N.id}.svg`; el.paint.style.webkitMaskImage = el.paint.style.maskImage = `url(art/critter/${N.id}.svg)`;
    el.cr.className = 'critter grey'; el.cr.dataset.id = N.id; el.cr.dataset.kind = item.kind;
    el.hat.className = 'hat ' + (N.type === 'memory' ? 'merk' : 'end');
    clear(el.hat); if (N.type === 'memory') el.hat.append(h('img', '', [], { src: 'art/merkmuetze.svg', alt: '' })); else el.hat.append(h('span', '', [N.ending]));
    setWord(false);
    o.onSave(run, 'walk');
    // WALK: out of the door, bare noun only (rule 13)
    state = 'walk'; cr.x = L.doorX; cr.y = L.doorY + 20; cr.s = 0.5; cr.rot = 0; placeCritter();
    el.street.classList.add('walking'); A.fx('door', { gain: 0.5 }); A.fx('waddle');
    if (hasWordAudio(N.id)) A.voice(['bare/' + N.id]);
    tween({ x: L.cx, y: L.cy, s: 1, rot: 0 }, C.WALK_MS, () => { el.street.classList.remove('walking'); onReady(); });
    hud(); line('');
    if (item.kind !== 'planned') el.cr.classList.add('extra');
  }
  function setWord(tiles, lit = false) {
    clear(el.word);
    if (N.type !== 'memory' && N.type !== 'compound' && N.ending && (tiles || tapStage)) {
      const st = h('span', 'tile stem', [N.stem]); const en = h('span', 'tile end' + (lit ? ' lit' : ''), [N.ending.slice(1)]);
      st.dataset.tile = 'stem'; en.dataset.tile = 'end'; el.word.append(st, en); el.word.classList.add('tiles');
    } else { el.word.append(h('span', '', [N.noun])); el.word.classList.remove('tiles'); }
  }
  function onReady() {
    state = 'ready'; tReady = G.now; readyIdle = G.now;
    if (o.mode === 'level' && run.calmLeft > 0) { // Calm Gate (rule 8): hold 1.5 s, bare noun twice, no text
      run.calmLeft--; state = 'calm'; holdUntil = G.now + C.CALM_HOLD_MS; el.cr.classList.add('held');
      if (N.type === 'rule') el.hat.classList.add('lit'); if (N.type === 'memory') el.hat.classList.add('lit');
      if (hasWordAudio(N.id)) A.voice(['bare/' + N.id, '|pause', 'bare/' + N.id]);
      schedule(C.CALM_HOLD_MS, () => { if (state === 'calm') { state = 'ready'; el.cr.classList.remove('held'); el.hat.classList.remove('lit'); readyIdle = G.now; hud(); } });
    }
    if (tapStage) setWord(true);
    if (capUsed() && !run.capSaid) { run.capSaid = true; capToldItem = true; line(t('peek.cap'), 'cap'); A.voice(['peek/cap']); }
    hud();
  }
  // ---------- input gate (rule 5): nothing reaches the critter, the houses or Peek while locked
  const inputAllowed = () => state === 'ready' && G.now >= lockUntil && G.now >= holdUntil && !tapStage && !G.paused;
  const fixAllowed = () => state === 'fix' && G.now >= lockUntil && !G.paused;
  const canSort = () => inputAllowed() || fixAllowed();
  // ---------- pointer: drag, flick, tap-tap
  let ptr = null;
  el.cr.addEventListener('pointerdown', (e) => {
    if (e.button > 0) return;
    if (tapStage && state === 'ready') return; // tiles handle their own taps
    if (!canSort()) return;
    if (o.settings.tapTap) { e.preventDefault(); lifted = !lifted; el.cr.classList.toggle('lifted', lifted); if (!lifted) A.voice(['bare/' + N.id]); return; }
    e.preventDefault(); el.cr.setPointerCapture(e.pointerId);
    const p = local(e); ptr = { id: e.pointerId, sx: p.x, sy: p.y, ox: cr.x - p.x, oy: cr.y - p.y, tx: cr.x, ty: cr.y, samples: [{ x: p.x, y: p.y, t: performance.now() }], maxD: 0, type: e.pointerType };
    held = true; el.cr.classList.add('drag');
  });
  el.cr.addEventListener('pointermove', (e) => {
    if (!ptr || e.pointerId !== ptr.id) return;
    const p = local(e); ptr.tx = p.x + ptr.ox; ptr.ty = p.y + ptr.oy;
    ptr.samples.push({ x: p.x, y: p.y, t: performance.now() }); const cut = performance.now() - C.VEL_WINDOW_MS; while (ptr.samples.length > 2 && ptr.samples[0].t < cut) ptr.samples.shift();
    ptr.maxD = Math.max(ptr.maxD, Math.hypot(p.x - ptr.sx, p.y - ptr.sy));
    rim(houseAt(ptr.tx, ptr.ty));
  });
  const endPtr = (e) => {
    if (!ptr || e.pointerId !== ptr.id) return;
    const p = local(e); const now = performance.now();
    // velocity over the last VEL_WINDOW_MS up to the release: a finger that rested before lifting has speed 0
    const s = [...ptr.samples, { x: p.x, y: p.y, t: now }].filter((q) => q.t >= now - C.VEL_WINDOW_MS);
    let vx = 0, vy = 0; if (s.length >= 2) { const a = s[0], b = s[s.length - 1]; const dt = Math.max(1, b.t - a.t) / 1000; vx = (b.x - a.x) / dt; vy = (b.y - a.y) / dt; }
    const sp = Math.hypot(vx, vy);
    const moved = Math.hypot(p.x - ptr.sx, p.y - ptr.sy), maxD = Math.max(ptr.maxD, moved);
    const type = ptr.type === 'mouse' ? 'mouse' : 'touch'; ptr = null; held = false; el.cr.classList.remove('drag'); rim(null);
    if (maxD < 8 && sp < C.FLICK_MIN_SPEED) { cr.x = cr.x; tapCritter(); return hopBack(false); } // a tap: hear the noun again
    if (maxD < C.MIN_DRAG_PX) return hopBack(true); // rule 12: under 40 px is an accidental drop
    let target = houseAt(cr.x, cr.y), flick = false, ang = null; // over a house: that house; else a fast release is a flick
    if (!target && sp > C.FLICK_MIN_SPEED) { flick = true; const r = flickTarget(cr.x, cr.y, vx, vy); target = r.house; ang = r.angle; }
    if (!target) return hopBack(true);
    inputMeta = { input: type, flick, flickAngle: ang == null ? null : Math.round(ang) };
    land(target);
  };
  el.cr.addEventListener('pointerup', endPtr); el.cr.addEventListener('pointercancel', (e) => { if (ptr && e.pointerId === ptr.id) { ptr = null; held = false; el.cr.classList.remove('drag'); rim(null); hopBack(true); } });
  for (const k of HOUSES) el.house[k].addEventListener('pointerdown', (e) => {
    if (!lifted || !canSort()) return; e.preventDefault(); lifted = false; el.cr.classList.remove('lifted');
    inputMeta = { input: 'tap', flick: false, flickAngle: null }; land(k);
  });
  el.street.addEventListener('pointerdown', (e) => { if (lifted && !el.cr.contains(e.target) && !e.target.closest('.house')) { lifted = false; el.cr.classList.remove('lifted'); } });
  el.word.addEventListener('pointerdown', (e) => { // Ending Tap (rule 9): tap the ending tile first
    const tile = e.target.closest('.tile'); if (!tile || !tapStage || state !== 'ready' || G.now < holdUntil) return;
    e.preventDefault(); e.stopPropagation();
    if (tile.dataset.tile === 'end') { tile.classList.add('lit'); A.fx('tile'); tapStage = false; tapDone = true; run.tapLeft--; readyIdle = G.now; hud(); }
    else { tile.classList.remove('wob'); void tile.offsetWidth; tile.classList.add('wob'); A.fx('wobble', { gain: 0.4 }); }
  });
  el.peek.addEventListener('click', () => doPeek());
  el.pause.addEventListener('click', () => pause());
  function local(e) { const r = el.street.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; }
  function houseRects() { const r0 = el.street.getBoundingClientRect(); const out = {}; for (const k of HOUSES) { const r = el.house[k].getBoundingClientRect(); out[k] = { l: r.left - r0.left, t: r.top - r0.top, r: r.right - r0.left, b: r.bottom - r0.top }; } return out; }
  function houseAt(x, y) { // padded areas; in an overlap the nearer centre x wins (5.3)
    const R = houseRects(), P = C.HOUSE_PAD_PX; const hits = HOUSES.filter((k) => x >= R[k].l - P && x <= R[k].r + P && y >= R[k].t - P && y <= R[k].b + P);
    if (!hits.length) return null; return hits.sort((a, b) => Math.abs((R[a].l + R[a].r) / 2 - x) - Math.abs((R[b].l + R[b].r) / 2 - x))[0];
  }
  function flickTarget(x, y, vx, vy) {
    const R = houseRects(); const d = Math.atan2(vy, vx); let best = null;
    for (const k of HOUSES) { const cx = (R[k].l + R[k].r) / 2, cy = (R[k].t + R[k].b) / 2; let a = Math.abs(Math.atan2(cy - y, cx - x) - d) * 180 / Math.PI; if (a > 180) a = 360 - a; if (!best || a < best.angle) best = { house: k, angle: a }; }
    return best && best.angle <= C.FLICK_CONE_DEG ? best : { house: null, angle: best ? best.angle : null };
  }
  function rim(k) { for (const x of HOUSES) el.house[x].classList.toggle('rim', x === k); }
  function tapCritter() { if ((state === 'ready' || state === 'fix') && hasWordAudio(N.id)) A.voice(['bare/' + N.id]); readyIdle = G.now; }
  function hopBack(accidental) {
    if (accidental && state === 'ready') run.accidental = (run.accidental || 0) + 1;
    const st = state; state = st === 'fix' ? 'fixhop' : 'hop';
    tween({ x: L.cx, y: L.cy, s: 1, rot: 0 }, C.HOP_MS, () => { state = st; readyIdle = G.now; yawned = false; }, 30);
  }
  // ---------- keyboard
  function onKey(e) {
    if (e.repeat) return;
    if (e.key === 'Escape') { e.preventDefault(); return G.paused ? null : pause(); }
    if (G.paused) return;
    const hk = KEYMAP[e.key];
    if (hk) { e.preventDefault(); if (!canSort()) return; inputMeta = { input: 'key', flick: false, flickAngle: null }; return land(hk); }
    if (e.key === 'p' || e.key === 'P' || e.key === ' ') { e.preventDefault(); doPeek(); }
  }
  document.addEventListener('keydown', onKey);
  // ---------- landing (rule 12: only a landing can be right or wrong)
  function land(k) {
    const fixing = state === 'fix';
    state = fixing ? 'fixflight' : 'flight';
    const hc = L.hc[k];
    A.stopVoice();
    tween({ x: hc.x, y: hc.y - L.S * 0.15, s: 0.7, rot: 0 }, C.FLIGHT_MS, () => landed(k, fixing), 60);
  }
  function landed(k, fixing) {
    if (NEUTRAL) return neutralLanded(k);
    const right = k === N.article;
    if (!fixing && firstLanding === null) { firstLanding = { house: k, sortMs: Math.round(G.now - tReady), meta: { ...inputMeta } }; }
    if (right) return sortedRight(k, fixing);
    // wrong house
    if (fixing) { // during the fix: a soft bounce, no new miss, no penalty
      el.house[k].classList.add('hm'); schedule(500, () => el.house[k].classList.remove('hm'));
      A.fx('hm', { gain: 0.5 }); state = 'fixhop';
      return tween({ x: L.cx, y: L.cy, s: 1, rot: 0 }, C.HOP_MS, () => { state = 'fix'; }, 30);
    }
    miss(k);
  }
  function neutralLanded(k) { // placement Part B / post-check: neutral "Danke", the critter stays grey, no lock, no return, no sparks
    state = 'right';
    if (firstLanding === null) firstLanding = { house: k, sortMs: Math.round(G.now - tReady), meta: { ...inputMeta } };
    el.house[k].classList.add('thanks'); schedule(600, () => el.house[k].classList.remove('thanks'));
    A.fx('tap'); A.voice(['place/danke']); line(t('place.thanks'), 'neutral');
    schedule(500, () => { el.cr.classList.add('wave'); tween({ x: L.W + 120, y: L.cy, s: 0.8, rot: 0 }, 600, null); });
    schedule(1300, () => itemDone(k, k === N.article, false));
  }
  function miss(k) {
    misses++; run.misses = (run.misses || 0) + 1;
    el.house[k].classList.add('hm'); schedule(700, () => el.house[k].classList.remove('hm'));
    A.fx('hm'); el.cr.classList.add('wobble');
    // Calm Gate count and the Ending Tap window (first landings only)
    if (o.mode === 'level') {
      run.missStreak = (run.missStreak || 0) + 1;
      if (run.missStreak >= C.CALM_TRIGGER) { run.calmLeft = C.CALM_COUNT; run.missStreak = 0; }
      if (N.type === 'rule') pushRule(true);
    }
    // Return (rule 6) — not in a test-out, and never for spacer items
    queueReturn(true);
    state = 'bounce';
    tween({ x: L.cx, y: L.cy, s: 1, rot: 0 }, C.HOP_MS + 100, () => {
      el.cr.classList.remove('wobble');
      // the correction line and lighting (7.3, Q-G3)
      const ch = chunk(N);
      let clips;
      if (N.type === 'rule') { setWord(true, true); line(t(ruleKey(N.ending)), 'rule', t('fix.line', { chunk: ch })); clips = ['fix/look', 'chunk/' + N.id, 'fix/drag']; el.hat.classList.add('lit'); }
      else if (N.type === 'compound') { setWord(true, true); line(t('rule.compound'), 'rule', t('fix.compound', { gw: N.grundwort, chunk: ch })); clips = ['rule/compound', 'chunk/' + N.id, 'fix/drag']; el.hat.classList.add('lit'); }
      else if (N.category === 'verb-noun') { line(t('rule.verbnoun'), 'rule', t('fix.verbnoun', { chunk: ch })); clips = ['fix/look', 'fix/drag']; el.hat.classList.add('lit'); }
      else if (N.type === 'memory') { line(t('fix.memory', { chunk: ch }), 'memory'); clips = ['fix/memory_lead', 'chunk/' + N.id, 'fix/drag']; el.hat.classList.add('lit'); }
      else { setWord(true, true); line(t('fix.rb', { chunk: ch }), 'rb'); clips = ['fix/rb_lead', 'chunk/' + N.id, 'fix/drag']; }
      const wc = wordClips(clips); if (wc.length) A.voice(wc);
      const flm = Math.max(C.FIX_LOCK_MIN_MS, Math.min(C.FIX_LOCK_MAX_MS, o.settings.fixLockMs || C.FIX_LOCK_MS));
      lockUntil = G.now + flm; state = 'fix';
      el.street.classList.add('locked');
      o.onSave(run, 'fix');
      schedule(flm, () => { el.street.classList.remove('locked'); el.house[N.article].classList.add('glow'); });
    }, 40);
  }
  function pushRule(missed) { run.recentRule = [...(run.recentRule || []), missed].slice(-C.ENDING_TAP_WINDOW); if (o.level >= C.ENDING_TAP_FROM_LEVEL && run.recentRule.filter(Boolean).length >= C.ENDING_TAP_MISSES && !(run.tapLeft > 0)) { run.tapLeft = C.ENDING_TAP_COUNT; run.recentRule = []; } }
  function queueReturn(isMiss) {
    if (o.mode !== 'level' && o.mode !== 'warmup') return;
    if (item.kind === 'spacer' || item.kind === 'check') return;
    const pairIds = PAIRS[o.level] || [];
    const spacerPool = [...new Set([...run.queue.slice(0, run.pos).map((x) => x.id), ...Object.keys(o.words).filter((id) => o.words[id].inBook)])];
    if (isMiss) {
      run.retCount[N.id] = (run.retCount[N.id] || 0) + 1;
      if (run.retCount[N.id] > C.MAX_RETURNS) { run.capped = [...new Set([...(run.capped || []), N.id])]; return; } // goes to practise + topNext at level end
      const r = insertReturn(run.queue, run.pos, { id: N.id, kind: 'return', peek: false }, C.RETURN_OFFSET, learnRng, houseOf, pairIds, spacerPool);
      run.queue = r.queue; if (r.offsetFallback) run.offsetFallback = (run.offsetFallback || 0) + 1; item.retOffset = r.offset; item.offsetFallback = !!r.offsetFallback;
    } else if (!run.peekReturned[N.id]) {
      run.peekReturned[N.id] = true;
      const r = insertReturn(run.queue, run.pos, { id: N.id, kind: 'return', peek: false, peekReturn: true }, C.PEEK_RETURN_OFFSET, learnRng, houseOf, pairIds, spacerPool);
      run.queue = r.queue;
    }
  }
  function sortedRight(k, fixing) {
    state = 'right';
    const first = !fixing && misses === 0;
    el.house[k].classList.remove('glow'); HOUSES.forEach((x) => el.house[x].classList.remove('glow'));
    el.house[k].classList.add('cheer'); schedule(900, () => el.house[k].classList.remove('cheer'));
    el.cr.classList.remove('grey', 'held'); el.cr.classList.add('painted', 'p-' + k); el.hat.classList.add('flash');
    A.fx('cheer_' + k); A.fx('paint', { gain: 0.5 });
    if (first && o.mode === 'level') { run.missStreak = 0; if (N.type === 'rule') pushRule(false); }
    const gain = sparksFor({ kind: item.kind, firstTryRight: first, peek: peekUsed, type: N.type, mode: o.mode });
    run.sparks2 += gain; if (gain) { A.fx('spark'); el.jar.classList.add('bump'); schedule(500, () => el.jar.classList.remove('bump')); }
    if (first && peekUsed && item.peek) queueReturn(false); // rule 7: a peeked word returns once, 3-4 later
    line(first ? t('good.' + (1 + Math.floor(fxRng() * 3))) : '', 'good');
    // voice: the chunk (rule 13) + reveals
    const clips = hasWordAudio(N.id) ? ['chunk/' + N.id] : [];
    let extraMs = 0;
    const firstInLevel = !run.revealed.includes(N.id);
    if (N.type === 'rulebreaker' && firstInLevel && o.mode !== 'testout') { run.revealed.push(N.id); if (RB_CLIPS.has(N.id)) clips.push('|pause', 'rb/' + N.id); el.cr.classList.add('shades'); A.fx('cheer', { gain: 0.4 }); extraMs = 2600; }
    if (N.id === 'maedchen' && !o.flags.maedchenReveal) { o.flags.maedchenReveal = true; clips.push('|pause', 'reveal/maedchen'); banner('keno', t('rule.chen')); extraMs = 4200; }
    const pair = PAIRS[o.level];
    if (pair && N.id === pair[1] && run.pos > 0 && run.queue[run.pos - 1].id === pair[0]) { const b = BY_ID[pair[0]]; banner('keno', `${chunk(b)} \u2192 ${chunk(N)}`, true); clips.push('|pause', 'char/keno_2'); extraMs = Math.max(extraMs, 2400); }
    if (clips.length) A.voice(clips);
    // roof or walk-off (6.1): a word with a return still to come walks off with a wave
    const pending = run.queue.slice(run.pos + 1).some((x) => x.id === N.id);
    const done = () => itemDone(k, first, fixing);
    schedule(700, () => {
      if (pending || o.mode === 'testout') { el.cr.classList.add('wave'); tween({ x: L.W + 120, y: L.cy, s: 0.8, rot: 0 }, 700, null); }
      else { addRoof(k); el.cr.classList.add('gone'); }
    });
    schedule(Math.max(C.NEXT_DELAY_MS + 500, extraMs), done);
  }
  function addRoof(k) {
    const roof = el.house[k].querySelector('.roof');
    const img = h('img', 'roofc', [], { src: `art/critter/${N.id}.svg`, alt: '' });
    roof.append(img); while (roof.children.length > C.ROOF_MAX) roof.firstChild.remove();
    run.roofs[k] = [...(run.roofs[k] || []), N.id].slice(-C.ROOF_MAX);
  }
  function itemDone(k, first, fixing) {
    const row = { word: N.id, level: o.level, kind: o.mode === 'level' ? 'level' : o.mode, article: N.article, type: N.type, ending: N.ending,
      landed: firstLanding ? firstLanding.house : k, firstTryRight: first, peek: peekUsed, misses, sortMs: firstLanding ? firstLanding.sortMs : null,
      input: firstLanding ? firstLanding.meta.input : inputMeta.input, flick: firstLanding ? firstLanding.meta.flick : false, flickAngle: firstLanding ? firstLanding.meta.flickAngle : null,
      isReturn: item.kind !== 'planned', itemKind: item.kind, offsetFallback: !!item.offsetFallback, isRetireCheck: false, checkKind: null, tapStep: tapDone };
    run.peeks = (run.peeks || 0) + (peekUsed ? 1 : 0);
    run.pos++;
    o.onItemDone(row, item, N);
    o.onSave(run, 'walk');
    nextItem();
  }
  // ---------- Peek (7.2)
  function doPeek() {
    if (!item || G.paused) return;
    if (!peekAllowed()) { // after the cap: the kind cap line, once per item (D24)
      if (capUsed() && state === 'ready' && !capToldItem) { capToldItem = true; line(t('peek.cap'), 'cap'); A.voice(['peek/cap']); }
      return;
    }
    if (!peekUsed) { run.peeksUsed++; peekUsed = true; run.peekWords = [...new Set([...(run.peekWords || []), N.id])]; }
    readyIdle = G.now; el.peek.classList.remove('wiggle');
    el.hat.classList.add('lit');
    if (N.type === 'rule') {
      setWord(true, true); line(t(ruleKey(N.ending)), 'rule');
      const ch = { '-chen': 'keno', '-e': 'keno', '-er': 'erni', '-ung': 'erni', '-heit': 'erni', '-keit': 'erni', '-schaft': 'erni', '-nis': 'keno', '-tum': 'keno' }[N.ending] || 'keno';
      el.peekChar.src = `art/char-${ch}.svg`; el.peekChar.classList.add('show'); schedule(2500, () => el.peekChar.classList.remove('show'));
      A.voice([ruleKey(N.ending).replace('.', '/')]);
    } else if (N.category === 'verb-noun') { line(t('rule.verbnoun'), 'rule'); }
    else if (N.type === 'memory') { line(t('peek.memory'), 'memory'); A.voice(wordClips(['peek/memory', 'chunk/' + N.id])); }
    else { line(t('peek.rb'), 'rb'); A.voice(wordClips(['peek/rb', 'chunk/' + N.id])); }
    hud();
  }
  // ---------- lines, banners, bubble
  function line(text, kind = '', sub = '') { clear(el.line); el.line.className = 'line ' + kind; if (text) el.line.append(h('div', 'l1', [text])); if (sub) el.line.append(h('div', 'l2', [sub])); }
  function banner(ch, text, shrink) { clear(el.banner); el.banner.append(h('img', '', [], { src: `art/char-${ch}.svg`, alt: '' }), h('span', shrink ? 'shrink' : '', [text])); el.banner.classList.add('show'); schedule(2600, () => el.banner.classList.remove('show')); }
  function clearFx() { el.cr.className = 'critter'; el.hat.classList.remove('lit', 'flash'); HOUSES.forEach((x) => el.house[x].classList.remove('glow', 'hm', 'cheer', 'rim')); el.peekChar.classList.remove('show'); el.bubble.classList.remove('show'); lockUntil = 0; holdUntil = 0; }
  // ---------- loop
  function frame(ts) {
    if (!G.alive) return;
    const dt = G.last ? Math.min(50, ts - G.last) : 16; G.last = ts;
    const portrait = matchMedia('(orientation: portrait)').matches;
    if (!G.paused && !document.hidden && !portrait) G.now += dt * G.speed; // paused or hidden time never counts (locks, sortMs)
    // timers
    if (el.street.dataset.state !== state) el.street.dataset.state = state; // read by tests and CSS
    if (G.timers.length) { const due = G.timers.filter((x) => x.at <= G.now); G.timers = G.timers.filter((x) => x.at > G.now); for (const x of due) x.fn(); }
    // tweens
    for (const tw of G.tweens.slice()) {
      const k = Math.min(1, (G.now - tw.start) / tw.dur), e = easeOut(k);
      cr.x = lerp(tw.fr.x, tw.to.x, e); cr.y = lerp(tw.fr.y, tw.to.y, e) - Math.sin(Math.PI * k) * (tw.arc || 0); cr.s = lerp(tw.fr.s, tw.to.s, e); cr.rot = lerp(tw.fr.rot, tw.to.rot, e);
      if (k >= 1) { G.tweens.splice(G.tweens.indexOf(tw), 1); if (tw.done) tw.done(); }
    }
    if (ptr && held) { cr.x += (ptr.tx - cr.x) * C.DRAG_LAG; cr.y += (ptr.ty - cr.y) * C.DRAG_LAG; }
    if (G.tweens.length || held) placeCritter();
    // idle (rule 11): the yawn at 8 s and one Peek wiggle at 12 s. Nothing else, ever.
    if (state === 'ready' && !held) {
      const idle = G.now - readyIdle;
      if (!yawned && idle >= C.YAWN_MS) { yawned = true; el.cr.classList.add('yawn'); A.fx('yawn', { gain: 0.6 }); bubble(t('idle.yawn')); schedule(1600, () => el.cr.classList.remove('yawn')); }
      if (!wiggled && idle >= C.PEEK_WIGGLE_MS && peekAllowed() && !peekUsed && o.mode === 'level' && item.peek) { wiggled = true; el.peek.classList.add('wiggle'); schedule(1200, () => el.peek.classList.remove('wiggle')); }
    }
    G.raf = requestAnimationFrame(frame);
  }
  function bubble(text) { clear(el.bubble); el.bubble.append(h('span', '', [text])); el.bubble.classList.add('show'); schedule(2200, () => el.bubble.classList.remove('show')); }
  function pause() { if (G.paused) return; G.paused = true; A.stopVoice(); o.onPause(); }
  function resume() { G.paused = false; G.last = 0; }
  function finish() { state = 'end'; G.alive = false; cancelAnimationFrame(G.raf); document.removeEventListener('keydown', onKey); o.onEnd(run); }
  function destroy() { G.alive = false; cancelAnimationFrame(G.raf); document.removeEventListener('keydown', onKey); removeEventListener('resize', layout); el.street.remove(); }
  el.street.egProbe = () => ({ alive: G.alive, state, lockUntil, holdUntil, now: G.now, tapStage, paused: G.paused, held, lifted, tweens: G.tweens.length, timers: G.timers.length }); // read-only probe for tests
  addEventListener('resize', layout);
  layout();
  // rebuild roofs after a resume
  for (const k of HOUSES) for (const id of run.roofs[k] || []) el.house[k].querySelector('.roof').append(h('img', 'roofc', [], { src: `art/critter/${id}.svg`, alt: '' }));
  G.raf = requestAnimationFrame(frame);
  nextItem();
  return { pause, resume, destroy, get state() { return state; }, get item() { return item; }, G, run, lockLeft: () => Math.max(0, lockUntil - G.now) };
}
