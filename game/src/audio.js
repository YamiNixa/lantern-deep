// Procedural WebAudio bleeps — no audio files, everything is a tiny
// oscillator envelope. The context is created lazily on the first user
// gesture so browsers do not block it, and every call is fire-and-forget.

let ctx = null;
let muted = false;

function ensure() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
  }
  if (ctx.state === "suspended") ctx.resume();
  return ctx;
}

function tone(freq, dur, type = "sine", gain = 0.12, when = 0, slideTo = null) {
  if (muted) return;
  const ac = ensure();
  if (!ac) return;
  const t0 = ac.currentTime + when;
  const osc = ac.createOscillator();
  const amp = ac.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
  amp.gain.setValueAtTime(0, t0);
  amp.gain.linearRampToValueAtTime(gain, t0 + 0.012);
  amp.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(amp).connect(ac.destination);
  osc.start(t0);
  osc.stop(t0 + dur + 0.05);
}

export const sfx = {
  step() { tone(180 + Math.random() * 40, 0.05, "triangle", 0.025); },
  bump() { tone(90, 0.09, "square", 0.05, 0, 60); },
  key() { tone(880, 0.12, "sine", 0.12); tone(1318, 0.18, "sine", 0.12, 0.09); },
  gem() { tone(1568, 0.1, "sine", 0.1); tone(2093, 0.16, "sine", 0.09, 0.07); },
  door() {
    tone(140, 0.35, "sawtooth", 0.07, 0, 70);
    tone(523, 0.2, "triangle", 0.11, 0.18);
    tone(784, 0.28, "triangle", 0.11, 0.3);
  },
  caught() { tone(392, 0.4, "sawtooth", 0.1, 0, 98); },
  win() {
    [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.32, "triangle", 0.13, i * 0.13));
    tone(1318, 0.55, "sine", 0.12, 0.55);
  },
  toggleMute() {
    muted = !muted;
    return muted;
  },
  get muted() { return muted; },
};
