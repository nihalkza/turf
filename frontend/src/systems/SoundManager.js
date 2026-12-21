class SoundManager {
  constructor() {
    this.ctx = null;
    this.sfxEnabled = false;
    this.musicEnabled = false;
    this.musicTimer = null;
    this.noteIdx = 0;
  }

  ensureCtx() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) this.ctx = new AudioCtx();
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  setSfxEnabled(enabled) {
    this.sfxEnabled = !!enabled;
    if (this.sfxEnabled) this.ensureCtx();
  }

  setMusicEnabled(enabled) {
    this.musicEnabled = !!enabled;
    if (this.musicEnabled) {
      this.ensureCtx();
      this.startMusicLoop();
    } else if (this.musicTimer) {
      clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
  }

  tone(freq, dur = 0.12, type = 'sine', vol = 0.08, delay = 0) {
    if (!this.sfxEnabled) return;
    const ctx = this.ensureCtx();
    if (!ctx) return;

    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(vol, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + dur + 0.02);
  }

  playClick() {
    this.tone(520, 0.06, 'triangle', 0.06);
  }

  playCapture() {
    this.tone(440, 0.1, 'sine', 0.08, 0);
    this.tone(660, 0.14, 'triangle', 0.08, 0.05);
  }

  playPowerUp() {
    this.tone(523.25, 0.09, 'sine', 0.08, 0);
    this.tone(659.25, 0.09, 'sine', 0.08, 0.06);
    this.tone(783.99, 0.14, 'triangle', 0.09, 0.12);
  }

  playEliminate() {
    this.tone(240, 0.18, 'sawtooth', 0.09, 0);
    this.tone(130, 0.28, 'sawtooth', 0.08, 0.09);
  }

  playCountdown(val) {
    if (val === 0) {
      this.tone(880, 0.22, 'triangle', 0.1);
    } else {
      this.tone(440, 0.12, 'sine', 0.08);
    }
  }

  playVictory() {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((n, idx) => this.tone(n, 0.18, 'triangle', 0.09, idx * 0.09));
  }

  startMusicLoop() {
    if (this.musicTimer) return;
    const scale = [130.81, 155.56, 174.61, 196.0, 233.08, 196.0];
    this.musicTimer = setInterval(() => {
      if (!this.musicEnabled) return;
      const ctx = this.ensureCtx();
      if (!ctx) return;
      const freq = scale[this.noteIdx % scale.length];
      this.noteIdx++;
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(0.025, now + 0.08);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.55);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.58);
    }, 600);
  }
}

export const soundManager = new SoundManager();
