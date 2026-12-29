/**
 * Lightweight Web Audio synthesizer and mobile haptic feedback helper.
 * Zero external audio files required.
 */
let audioCtx = null;

function ensureContext() {
  if (typeof window === "undefined") return null;
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return null;
  if (!audioCtx) {
    try {
      audioCtx = new Ctx();
    } catch {
      return null;
    }
  }
  if (audioCtx.state === "suspended") {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

function playTone(ctx, { freq, endFreq = freq, dur = 0.08, type = "sine", gain = 0.12, delay = 0 }) {
  const now = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const vol = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);
  if (endFreq !== freq) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), now + dur);
  }
  vol.gain.setValueAtTime(0.0001, now);
  vol.gain.linearRampToValueAtTime(gain, now + 0.01);
  vol.gain.exponentialRampToValueAtTime(0.0001, now + dur);
  osc.connect(vol);
  vol.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + dur + 0.02);
}

export function playSfx(kind, settings) {
  if (!settings || settings.soundEnabled === false) return;
  const volumeScale = Math.max(0, Math.min(1, (settings.volume ?? 70) / 100));
  if (volumeScale <= 0.001) return;

  const ctx = ensureContext();
  if (!ctx) return;

  const g = volumeScale * 0.22;
  if (kind === "tap") {
    playTone(ctx, { freq: 520, endFreq: 440, dur: 0.045, type: "triangle", gain: g * 0.55 });
  } else if (kind === "correct") {
    playTone(ctx, { freq: 440, endFreq: 660, dur: 0.09, type: "sine", gain: g * 0.85 });
  } else if (kind === "wrong") {
    playTone(ctx, { freq: 185, endFreq: 110, dur: 0.16, type: "sawtooth", gain: g * 0.65 });
  } else if (kind === "shield") {
    playTone(ctx, { freq: 680, endFreq: 980, dur: 0.12, type: "triangle", gain: g * 0.75 });
  } else if (kind === "chunk") {
    playTone(ctx, { freq: 392, dur: 0.14, type: "sine", gain: g * 0.75, delay: 0 });
    playTone(ctx, { freq: 523.25, dur: 0.18, type: "sine", gain: g * 0.8, delay: 0.07 });
    playTone(ctx, { freq: 659.25, dur: 0.24, type: "sine", gain: g * 0.85, delay: 0.14 });
  } else if (kind === "discovery") {
    playTone(ctx, { freq: 196, endFreq: 146.83, dur: 0.22, type: "triangle", gain: g * 0.9, delay: 0 });
    playTone(ctx, { freq: 392, dur: 0.18, type: "sine", gain: g * 0.8, delay: 0.03 });
    playTone(ctx, { freq: 587.33, dur: 0.24, type: "sine", gain: g * 0.88, delay: 0.11 });
    playTone(ctx, { freq: 880, dur: 0.32, type: "triangle", gain: g * 0.6, delay: 0.19 });
  }
}

export function triggerHaptic(kind, settings) {
  if (!settings || settings.hapticsEnabled === false) return;
  if (typeof navigator === "undefined" || typeof navigator.vibrate !== "function") return;

  try {
    if (kind === "tap") {
      navigator.vibrate(10);
    } else if (kind === "discovery") {
      navigator.vibrate([32, 55, 58]);
    } else if (kind === "chunk" || kind === "combo") {
      navigator.vibrate([18, 30, 18]);
    } else if (kind === "wrong") {
      navigator.vibrate([45, 30, 45]);
    }
  } catch {
    // Ignore vibration errors in restricted browsers
  }
}
