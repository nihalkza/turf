const AUDIO_FILES = [
  'click',
  'capture',
  'countdown',
  'victory',
  'shield_block',
  'teleport',
  'cut_happy',
  'cut_sad',
  'power_speed',
  'power_shield',
  'power_teleport',
  'power_double',
  'power_radar',
  'power_zoom_out',
  'power_area_blast',
  'power_magnet',
  'power_ghost',
  'power_freeze',
  'menu_bg',
  'game_bg'
];

class SoundManager {
  constructor() {
    this.sfxEnabled = this.readBool('tt_sfx_enabled', true);
    this.musicEnabled = this.readBool('tt_music_enabled', true);
    this.gameBgVolumePct = this.readNumber('tt_game_bg_vol', 20, 0, 100);
    this.ctx = null;
    this.masterGain = null;
    this.rawCache = new Map();
    this.bufferCache = new Map();
    this.missingFiles = new Set();
    this.lastPlayedAt = new Map();
    this.preloadStarted = false;
    this.desiredBgTrack = 'none';
    this.activeBgTrack = 'none';
    this.activeBgSource = null;
    this.activeBgGain = null;

    if (typeof window !== 'undefined') {
      // Pre-fetch raw .mp3 bytes immediately so zero network wait during gameplay
      this.preloadRawFiles();

      const unlock = () => {
        const ctx = this.ensureCtx();
        if (!ctx) return;
        this.decodeAllPending();
        if (ctx.state === 'suspended') {
          ctx.resume().then(() => this.syncBgTrack()).catch(() => {});
        } else {
          this.syncBgTrack();
          window.removeEventListener('pointerdown', unlock, true);
          window.removeEventListener('touchstart', unlock, true);
          window.removeEventListener('click', unlock, true);
          window.removeEventListener('keydown', unlock, true);
        }
      };
      window.addEventListener('pointerdown', unlock, true);
      window.addEventListener('touchstart', unlock, true);
      window.addEventListener('click', unlock, true);
      window.addEventListener('keydown', unlock, true);
    }
  }

  readBool(key, fallback) {
    if (typeof localStorage === 'undefined') return fallback;
    const val = localStorage.getItem(key);
    return val === null ? fallback : val === 'true';
  }

  readNumber(key, fallback, min, max) {
    if (typeof localStorage === 'undefined') return fallback;
    const raw = localStorage.getItem(key);
    if (raw === null) return fallback;
    const num = Number(raw);
    return Number.isFinite(num) ? Math.max(min, Math.min(max, num)) : fallback;
  }

  ensureCtx() {
    if (!this.ctx && typeof window !== 'undefined') {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx({ latencyHint: 'interactive' });
        this.masterGain = this.ctx.createGain();
        this.masterGain.gain.setValueAtTime(0.65, this.ctx.currentTime);
        this.masterGain.connect(this.ctx.destination);
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  preloadRawFiles() {
    if (this.preloadStarted) return;
    this.preloadStarted = true;
    for (const key of AUDIO_FILES) {
      fetch(`./audio/${key}.mp3`)
        .then(res => (res.ok ? res.arrayBuffer() : Promise.reject()))
        .then(buf => {
          this.rawCache.set(key, buf);
          if (this.ctx) this.decodeKey(key, buf);
        })
        .catch(() => {
          this.missingFiles.add(key);
        });
    }
  }

  decodeAllPending() {
    for (const [key, buf] of this.rawCache.entries()) {
      if (!this.bufferCache.has(key)) {
        this.decodeKey(key, buf);
      }
    }
  }

  async decodeKey(key, arrayBuf) {
    const ctx = this.ensureCtx();
    if (!ctx || this.bufferCache.has(key)) return;
    try {
      const decoded = await ctx.decodeAudioData(arrayBuf.slice(0));
      const trimmedOffset = this.findSoundStartSec(decoded);
      this.bufferCache.set(key, { buffer: decoded, offsetSec: trimmedOffset });
      if ((key === 'menu_bg' && this.desiredBgTrack === 'menu') || (key === 'game_bg' && this.desiredBgTrack === 'game')) {
        this.syncBgTrack();
      }
    } catch {
      this.missingFiles.add(key);
    }
  }

  /**
   * Finds the first audible sample (skips leading MP3 encoder silence for instant trigger).
   */
  findSoundStartSec(audioBuffer) {
    const data = audioBuffer.getChannelData(0);
    const maxScan = Math.min(data.length, Math.floor(audioBuffer.sampleRate * 0.6));
    for (let i = 0; i < maxScan; i++) {
      if (Math.abs(data[i]) > 0.01) {
        return Math.max(0, (i - 64) / audioBuffer.sampleRate);
      }
    }
    return 0;
  }

  setSfxEnabled(enabled) {
    const val = !!enabled;
    this.sfxEnabled = val;
    this.musicEnabled = val;
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem('tt_sfx_enabled', String(val));
      localStorage.setItem('tt_music_enabled', String(val));
    }
    if (val) {
      this.ensureCtx();
      this.decodeAllPending();
    }
    this.syncBgTrack();
  }

  setMusicEnabled(enabled) {
    this.setSfxEnabled(enabled);
  }

  isMuted() {
    return !this.sfxEnabled;
  }

  setMuted(muted) {
    this.setSfxEnabled(!muted);
  }

  suspendForBackground() {
    if (this.ctx && this.ctx.state === 'running') {
      this.ctx.suspend().catch(() => {});
    }
  }

  resumeFromBackground() {
    if (typeof document !== 'undefined' && document.hidden) return;
    if (!this.sfxEnabled) return;
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().then(() => this.syncBgTrack()).catch(() => {});
    } else {
      this.syncBgTrack();
    }
  }

  setGameBgVolumePct(pct) {
    const num = Math.max(0, Math.min(100, Math.round(Number(pct) || 0)));
    this.gameBgVolumePct = num;
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem('tt_game_bg_vol', String(num));
    }
    this.syncBgTrack();
  }

  /**
   * Switches looping background audio: 'menu' (plays until game starts) or 'game' (2% soft engage bg) or 'none'.
   */
  setBgTrack(track) {
    const next = track === 'menu' || track === 'game' ? track : 'none';
    if (this.desiredBgTrack === next && this.activeBgTrack === next) return;
    this.desiredBgTrack = next;
    this.syncBgTrack();
  }

  stopBgLoop() {
    if (this.activeBgSource) {
      try {
        this.activeBgSource.stop();
      } catch {
        // already stopped
      }
      this.activeBgSource = null;
    }
    this.activeBgGain = null;
    this.activeBgTrack = 'none';
  }

  syncBgTrack() {
    if (typeof document !== 'undefined' && document.hidden) return;
    if (!this.sfxEnabled || !this.musicEnabled || this.desiredBgTrack === 'none') {
      this.stopBgLoop();
      return;
    }

    const fileKey = this.desiredBgTrack === 'game' ? 'game_bg' : 'menu_bg';
    const targetVol = this.desiredBgTrack === 'game' ? this.gameBgVolumePct / 100 : 0.22;
    if (this.missingFiles.has(fileKey)) {
      this.stopBgLoop();
      return;
    }

    const ctx = this.ensureCtx();
    if (!ctx || ctx.state === 'suspended') return;

    const entry = this.bufferCache.get(fileKey);
    if (!entry) {
      const raw = this.rawCache.get(fileKey);
      if (raw) this.decodeKey(fileKey, raw);
      return;
    }

    if (this.activeBgTrack === this.desiredBgTrack && this.activeBgSource) {
      if (this.activeBgGain) {
        this.activeBgGain.gain.setTargetAtTime(targetVol, ctx.currentTime, 0.15);
      }
      return;
    }

    this.stopBgLoop();
    const src = ctx.createBufferSource();
    src.buffer = entry.buffer;
    src.loop = true;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, ctx.currentTime);
    gain.gain.linearRampToValueAtTime(targetVol, ctx.currentTime + 0.35);

    src.connect(gain);
    gain.connect(this.masterGain || ctx.destination);
    src.start(0, entry.offsetSec || 0);

    this.activeBgSource = src;
    this.activeBgGain = gain;
    this.activeBgTrack = this.desiredBgTrack;
  }

  canPlay(key, minGapMs = 90) {
    const now = performance.now();
    const prev = this.lastPlayedAt.get(key) || 0;
    if (now - prev < minGapMs) return false;
    this.lastPlayedAt.set(key, now);
    return true;
  }

  /**
   * Plays pre-decoded AudioBuffer immediately (< 5ms latency) with gentle fade-in/out.
   */
  playFile(fileKey, volume = 0.55) {
    if (typeof document !== 'undefined' && document.hidden) return;
    if (!this.sfxEnabled || !this.canPlay(fileKey)) return;
    if (this.missingFiles.has(fileKey)) return;

    const ctx = this.ensureCtx();
    if (!ctx) return;

    const entry = this.bufferCache.get(fileKey);
    if (!entry) {
      const raw = this.rawCache.get(fileKey);
      if (raw) {
        this.decodeKey(fileKey, raw).then(() => {
          const decoded = this.bufferCache.get(fileKey);
          if (decoded && this.sfxEnabled) this.playBuffer(ctx, decoded, volume);
        });
      }
      return;
    }

    this.playBuffer(ctx, entry, volume);
  }

  playBuffer(ctx, entry, volume) {
    const { buffer, offsetSec } = entry;
    const playDur = Math.max(0.05, buffer.duration - offsetSec);
    const now = ctx.currentTime;

    const src = ctx.createBufferSource();
    src.buffer = buffer;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.01, now);
    gain.gain.linearRampToValueAtTime(volume, now + Math.min(0.02, playDur * 0.15));
    if (playDur > 0.16) {
      gain.gain.setValueAtTime(volume, now + playDur - 0.14);
      gain.gain.linearRampToValueAtTime(0.001, now + playDur);
    }

    src.connect(gain);
    gain.connect(this.masterGain || ctx.destination);
    src.start(now, offsetSec);
  }

  playClick() {
    this.playFile('click');
  }

  playCapture() {
    this.playFile('capture');
  }

  playPowerUp(kind = 'SPEED') {
    const map = {
      SPEED: 'power_speed',
      SHIELD: 'power_shield',
      TELEPORT: 'power_teleport',
      DOUBLE_CAPTURE: 'power_double',
      RADAR: 'power_radar',
      ZOOM_OUT: 'power_zoom_out',
      AREA_BLAST: 'power_area_blast',
      MAGNET: 'power_magnet',
      GHOST: 'power_ghost',
      FREEZE: 'power_freeze'
    };
    const key = map[kind] || 'power_speed';
    this.playFile(this.missingFiles.has(key) ? 'power_speed' : key);
  }

  playAreaBlast() {
    this.playFile('power_area_blast');
  }

  playShieldBlock() {
    this.playFile('shield_block');
  }

  playTeleport() {
    this.playFile('teleport');
  }

  playCutHappy() {
    this.playFile('cut_happy');
  }

  playCutSad() {
    this.playFile('cut_sad');
  }

  playEliminate() {}

  playCountdown() {
    this.playFile('countdown');
  }

  playVictory() {
    this.playFile('victory');
  }
}

export const soundManager = new SoundManager();
