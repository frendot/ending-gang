// Sound (spec 14): real recordings for every effect and the music; voice clips are pre-generated files (D23: AI test voice
// in internal builds, same paths as the hired actor's later recordings). No oscillators, no generated audio, no runtime TTS.
// Separate gains for effects, voice and music (BA-29). Unlock on the first input (S1). If a file fails, it simply does not play.
let ctx = null, gFx = null, gVoice = null, gMusic = null, musicSrc = null;
const buffers = {}; const loading = {};
let soundOn = true, musicOn = false;
export const voiceLog = []; // every voice clip started, in order (read by the dev build's tests only)
// Effect events -> [file, playback rate, gain]
const FX = {
  cheer_der: ['cheer-der', 1, 0.9], cheer_die: ['cheer-die', 1, 0.8], cheer_das: ['cheer-das', 1, 0.9],
  paint: ['paint', 1, 0.6], hm: ['hm', 0.9, 0.7], spark: ['spark', 1.2, 0.5], chime: ['spark', 1, 0.6], tile: ['tile', 1.5, 0.6],
  waddle: ['waddle', 1, 0.5], yawn: ['yawn', 1, 0.7], page: ['page', 1, 0.8], sticker: ['sticker', 1, 0.8], wobble: ['wobble', 1.2, 0.5],
  tap: ['tap', 1, 0.7], door: ['door', 1, 0.6], cheer: ['cheer', 1, 0.6],
};
export const FX_FILES = [...new Set(Object.values(FX).map((x) => x[0])), 'music'];
export function unlock() {
  try {
    if (!ctx) {
      const AC = self.AudioContext || self.webkitAudioContext; if (!AC) return;
      ctx = new AC();
      gFx = ctx.createGain(); gFx.gain.value = soundOn ? 1 : 0; gFx.connect(ctx.destination);
      gVoice = ctx.createGain(); gVoice.gain.value = soundOn ? 1 : 0; gVoice.connect(ctx.destination);
      gMusic = ctx.createGain(); gMusic.gain.value = musicOn ? 0.3 : 0; gMusic.connect(ctx.destination);
      for (const f of FX_FILES) load('audio/fx/' + f + '.m4a');
    }
    if (ctx.state !== 'running') ctx.resume().catch(() => {});
  } catch { ctx = null; }
}
export function load(path) {
  if (!ctx) return Promise.resolve(null);
  if (buffers[path]) return Promise.resolve(buffers[path]);
  if (!loading[path]) {
    loading[path] = fetch(new URL('../' + path, import.meta.url)).then((r) => { if (!r.ok) throw new Error('missing'); return r.arrayBuffer(); })
      .then((ab) => new Promise((ok, bad) => { const p = ctx.decodeAudioData(ab, ok, bad); if (p && p.catch) p.catch(bad); }))
      .then((b) => { buffers[path] = b; if (path.endsWith('music.m4a') && musicOn) startMusic(); return b; }).catch(() => null);
  }
  return loading[path];
}
export const preloadVoice = (clips) => Promise.all(clips.map((c) => load(voicePath(c))));
export const voicePath = (clip) => { const [g, n] = clip.split('/'); return 'voice/' + g + '/' + n + '.m4a'; };
function playBuf(b, gainNode, rate = 1, gain = 1, when = 0) {
  if (!ctx || !b) return null;
  try { const s = ctx.createBufferSource(); s.buffer = b; s.playbackRate.value = rate; const g = ctx.createGain(); g.gain.value = gain; s.connect(g); g.connect(gainNode); s.start(ctx.currentTime + when); return s; } catch { return null; }
}
export function fx(event, opts = {}) {
  const e = FX[event]; if (!e || !ctx || !soundOn) return false;
  const b = buffers['audio/fx/' + e[0] + '.m4a']; if (!b) return false;
  return !!playBuf(b, gFx, e[1] * (opts.rate || 1), e[2] * (opts.gain || 1));
}
// Voice: one sequence at a time. A new sequence stops the old one. Resolves when the last clip ends (or at once if muted).
let seqId = 0, current = null;
export function stopVoice() { seqId++; if (current) { try { current.stop(); } catch { /* ended */ } current = null; } }
export async function voice(clips, { gap = 120 } = {}) {
  stopVoice(); const my = seqId;
  for (let i = 0; i < clips.length; i++) {
    if (my !== seqId) return false;
    const clip = clips[i];
    if (clip === '|pause') { await wait(400); continue; }
    voiceLog.push(clip);
    const b = await load(voicePath(clip));
    if (my !== seqId) return false;
    if (!b || !soundOn || !ctx) { await wait(b ? b.duration * 1000 : 300); continue; }
    current = playBuf(b, gVoice);
    await wait(b.duration * 1000 + (i < clips.length - 1 ? gap : 0));
  }
  current = null; return my === seqId;
}
const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
export function setSound(on) { soundOn = on; if (gFx) gFx.gain.value = on ? 1 : 0; if (gVoice) gVoice.gain.value = on ? 1 : 0; if (!on) stopVoice(); }
export function setMusic(on) { musicOn = on; if (gMusic) gMusic.gain.value = on ? 0.3 : 0; if (on) startMusic(); else stopMusic(); }
function startMusic() { if (!ctx || !musicOn || musicSrc) return; const b = buffers['audio/fx/music.m4a']; if (!b) return; musicSrc = playBuf(b, gMusic); if (musicSrc) musicSrc.loop = true; }
function stopMusic() { if (musicSrc) { try { musicSrc.stop(); } catch { /* ended */ } musicSrc = null; } }
export function suspend() { if (ctx && ctx.state === 'running') ctx.suspend().catch(() => {}); }
export function resume() { if (ctx && ctx.state !== 'running') ctx.resume().catch(() => {}); }
export const audioReady = () => !!ctx;
