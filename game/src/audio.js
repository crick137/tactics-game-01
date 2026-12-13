// Emberfall Tactics — sound: tiny synthesized effects over WebAudio.
// No audio files, no network: every effect is an oscillator envelope.

let ctx = null;
let muted = false;

export function isMuted() {
  return muted;
}

export function toggleMute() {
  muted = !muted;
  return muted;
}

function audioCtx() {
  if (!ctx) {
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      ctx = new AC();
    } catch {
      ctx = null;
    }
  }
  if (ctx && ctx.state === 'suspended') ctx.resume().catch(() => {});
  return ctx;
}

// One short tone: frequency slide from f0 to f1 over `dur` seconds.
function tone(f0, f1, dur, type, vol, delay = 0) {
  if (muted) return;
  const ac = audioCtx();
  if (!ac) return;
  try {
    const t0 = ac.currentTime + delay;
    const osc = ac.createOscillator();
    const gain = ac.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(20, f0), t0);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t0 + dur);
    gain.gain.setValueAtTime(vol, t0);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(gain).connect(ac.destination);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  } catch {
    // Sound is garnish: never let it break the game.
  }
}

export const sfx = {
  click() { tone(660, 520, 0.06, 'sine', 0.08); },
  select() { tone(520, 760, 0.08, 'triangle', 0.1); },
  move() { tone(300, 460, 0.12, 'triangle', 0.09); tone(460, 620, 0.1, 'triangle', 0.06, 0.07); },
  hit() { tone(220, 60, 0.18, 'sawtooth', 0.14); tone(90, 50, 0.15, 'square', 0.08, 0.02); },
  miss() { tone(500, 240, 0.16, 'sine', 0.08); },
  heal() { tone(440, 880, 0.25, 'sine', 0.1); tone(660, 990, 0.2, 'sine', 0.06, 0.1); },
  fire() { tone(180, 900, 0.3, 'sawtooth', 0.1); tone(1200, 300, 0.25, 'triangle', 0.07, 0.05); },
  die() { tone(320, 40, 0.4, 'sawtooth', 0.12); },
  turn() { tone(392, 392, 0.07, 'triangle', 0.07); tone(523, 523, 0.07, 'triangle', 0.07, 0.08); },
  victory() {
    [523, 659, 784, 1047].forEach((f, i) => tone(f, f, 0.22, 'triangle', 0.12, i * 0.14));
  },
  defeat() {
    [392, 330, 262, 196].forEach((f, i) => tone(f, f * 0.94, 0.25, 'triangle', 0.1, i * 0.16));
  },
};
