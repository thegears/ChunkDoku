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

const COMBO_PENTATONIC = [440, 493.88, 554.37, 659.25, 739.99, 880, 987.77, 1108.73];

export function playSfx(kind, settings, meta = null) {
  if (!settings || settings.soundEnabled === false) return;
  const volumeScale = Math.max(0, Math.min(1, (settings.volume ?? 70) / 100));
  if (volumeScale <= 0.001) return;

  const ctx = ensureContext();
  if (!ctx) return;

  const g = volumeScale * 0.22;
  if (kind === "tap") {
    playTone(ctx, { freq: 520, endFreq: 440, dur: 0.045, type: "triangle", gain: g * 0.55 });
  } else if (kind === "correct") {
    const idx = Math.min(COMBO_PENTATONIC.length - 1, Math.max(0, (meta?.combo || 1) - 1));
    const baseFreq = COMBO_PENTATONIC[idx];
    playTone(ctx, { freq: baseFreq, endFreq: baseFreq * 1.12, dur: 0.095, type: "sine", gain: g * 0.85 });
    playTone(ctx, { freq: baseFreq * 1.5, dur: 0.075, type: "triangle", gain: g * 0.28, delay: 0.025 });
  } else if (kind === "achievement") {
    playTone(ctx, { freq: 523.25, dur: 0.12, type: "triangle", gain: g * 0.78, delay: 0 });
    playTone(ctx, { freq: 659.25, dur: 0.12, type: "triangle", gain: g * 0.8, delay: 0.07 });
    playTone(ctx, { freq: 783.99, dur: 0.14, type: "sine", gain: g * 0.84, delay: 0.14 });
    playTone(ctx, { freq: 1046.5, dur: 0.26, type: "sine", gain: g * 0.9, delay: 0.21 });
  } else if (kind === "wrong") {
    playTone(ctx, { freq: 185, endFreq: 110, dur: 0.16, type: "sawtooth", gain: g * 0.65 });
  } else if (kind === "shield") {
    playTone(ctx, { freq: 680, endFreq: 980, dur: 0.12, type: "triangle", gain: g * 0.75 });
  } else if (kind === "digit") {
    playTone(ctx, { freq: 523.25, dur: 0.11, type: "triangle", gain: g * 0.8, delay: 0 });
    playTone(ctx, { freq: 783.99, endFreq: 1046.5, dur: 0.22, type: "sine", gain: g * 0.85, delay: 0.06 });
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

let ambientState = null;

function getBiomeBaseFreq(region) {
  const r = region?.rarity || "common";
  if (r === "legendary") return 196; // G3
  if (r === "epic") return 164.81; // E3
  if (r === "rare") return 146.83; // D3
  return 110; // A2
}

export function stopAmbientAudio() {
  if (!ambientState) return;
  try {
    const { ctx, master, osc1, osc2 } = ambientState;
    const now = ctx.currentTime;
    master.gain.setTargetAtTime(0.0001, now, 0.15);
    setTimeout(() => {
      try { osc1.stop(); osc2.stop(); } catch {}
    }, 350);
  } catch {}
  ambientState = null;
}

export function syncAmbientAudio(settings, region = null) {
  if (
    !settings ||
    settings.soundEnabled === false ||
    !settings.ambientEnabled ||
    (typeof document !== "undefined" && document.hidden)
  ) {
    stopAmbientAudio();
    return;
  }
  const volumeScale = Math.max(0, Math.min(1, (settings.volume ?? 70) / 100));
  if (volumeScale <= 0.001) {
    stopAmbientAudio();
    return;
  }
  const ctx = ensureContext();
  if (!ctx) return;

  const baseFreq = getBiomeBaseFreq(region);
  const targetGain = volumeScale * 0.032;

  if (!ambientState) {
    try {
      const osc1 = ctx.createOscillator();
      const osc2 = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const master = ctx.createGain();
      osc1.type = "sine";
      osc2.type = "triangle";
      osc1.frequency.value = baseFreq;
      osc2.frequency.value = baseFreq * 1.5; // gentle fifth
      filter.type = "lowpass";
      filter.frequency.value = 360;
      master.gain.value = 0.0001;
      osc1.connect(filter);
      osc2.connect(filter);
      filter.connect(master);
      master.connect(ctx.destination);
      osc1.start();
      osc2.start();
      ambientState = { ctx, osc1, osc2, filter, master };
    } catch {
      return;
    }
  }

  try {
    const now = ambientState.ctx.currentTime;
    ambientState.osc1.frequency.setTargetAtTime(baseFreq, now, 0.4);
    ambientState.osc2.frequency.setTargetAtTime(baseFreq * 1.5, now, 0.4);
    ambientState.master.gain.setTargetAtTime(targetGain, now, 0.25);
  } catch {}
}
