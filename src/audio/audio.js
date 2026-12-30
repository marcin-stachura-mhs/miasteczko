// Wspólny AudioContext. iOS pozwala go uruchomić dopiero po dotknięciu ekranu – unlock() wołamy przy pierwszym dotyku.
let ctx = null;
let master = null;

export function audioContext() {
  if (ctx) return ctx;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  ctx = new AC();
  master = ctx.createGain();
  master.gain.value = 0.8;
  master.connect(ctx.destination);
  return ctx;
}

export function masterNode() {
  audioContext();
  return master;
}

export function unlockAudio() {
  const c = audioContext();
  if (!c) return;
  if (c.state === 'suspended' && c.resume) c.resume();
  // iOS: odtworzenie pustego bufora "odblokowuje" dźwięk
  const b = c.createBuffer(1, 1, 22050);
  const s = c.createBufferSource();
  s.buffer = b;
  s.connect(c.destination);
  s.start ? s.start(0) : s.noteOn(0);
}
