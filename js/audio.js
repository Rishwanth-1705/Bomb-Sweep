/**
 * BOMB SWEEP — Procedural Web Audio Synthesizer
 * Generates crisp, zero-asset sound effects offline (compatible with file:// and HTTP).
 * Automatically unlocks on the first user gesture.
 */
(function (root) {
  const BombSweep = (root.BombSweep = root.BombSweep || {});

  class SoundManager {
    constructor() {
      this.ctx = null;
      this.muted = false;
      this.musicMuted = false;
      this._musicTimer = null;
      this._musicStep = 0;
      this._musicActive = false;
      this._musicTense = false;
      this._noiseBuffer = null;
    }

    unlock() {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;

      if (!this.ctx) {
        this.ctx = new AudioCtx();
        this._noiseBuffer = this._createNoiseBuffer(this.ctx, 0.45);
      }
      if (this.ctx.state === "suspended") {
        this.ctx.resume().catch(() => {});
      }
      if (this._musicActive && !this.musicMuted && !this._musicTimer) {
        this._startMusicLoop();
      }
    }

    setMuted(muted) {
      this.muted = Boolean(muted);
    }

    toggleMute() {
      this.muted = !this.muted;
      if (!this.muted) this.unlock();
      return this.muted;
    }

    isMuted() {
      return this.muted;
    }

    setMusicActive(active, tense = false) {
      this._musicActive = Boolean(active);
      this._musicTense = Boolean(tense);
      if (this._musicActive && !this.musicMuted && this.ctx && this.ctx.state === "running") {
        this._startMusicLoop();
      } else if (!this._musicActive || this.musicMuted) {
        this._stopMusicLoop();
      }
    }

    setMusicTense(tense) {
      this._musicTense = Boolean(tense);
    }

    toggleMusic() {
      this.musicMuted = !this.musicMuted;
      if (!this.musicMuted) {
        this.unlock();
        if (this._musicActive) this._startMusicLoop();
      } else {
        this._stopMusicLoop();
      }
      return this.musicMuted;
    }

    isMusicMuted() {
      return this.musicMuted;
    }

    _startMusicLoop() {
      if (this._musicTimer) return;
      // Subtle tactical synth pulse bass + arpeggio (D minor pentatonic)
      const bass = [73.42, 73.42, 87.31, 73.42, 98.0, 98.0, 82.41, 65.41];
      const arp = [293.66, 349.23, 440.0, 523.25, 440.0, 349.23, 392.0, 329.63];

      const scheduleStep = () => {
        if (!this._musicActive || this.musicMuted || !this.ctx || this.ctx.state !== "running") {
          this._stopMusicLoop();
          return;
        }
        const idx = this._musicStep % bass.length;
        const bassGain = this._musicTense ? 0.042 : 0.028;
        const arpGain = this._musicTense ? 0.022 : 0.013;

        // Warm pulsing sub bass
        this._musicTone(bass[idx], 0.22, "triangle", bassGain);
        // Subtle off-beat arpeggio shimmer
        if (this._musicStep % 2 === 0 || this._musicTense) {
          this._musicTone(arp[idx] * (this._musicTense ? 1.0 : 1.0), 0.14, "sine", arpGain);
        }
        // Soft ticking hi-hat pulse in tense moments
        if (this._musicTense && this._noiseBuffer) {
          this._musicHat();
        }
        this._musicStep++;
        const tempoMs = this._musicTense ? 215 : 300;
        this._musicTimer = window.setTimeout(scheduleStep, tempoMs);
      };

      scheduleStep();
    }

    _stopMusicLoop() {
      if (this._musicTimer) {
        window.clearTimeout(this._musicTimer);
        this._musicTimer = null;
      }
    }

    _musicTone(freq, duration, type, gain) {
      if (!this.ctx || this.ctx.state !== "running") return;
      const t0 = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const env = this.ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, t0);
      env.gain.setValueAtTime(0.0001, t0);
      env.gain.linearRampToValueAtTime(gain, t0 + 0.018);
      env.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
      osc.connect(env);
      env.connect(this.ctx.destination);
      osc.start(t0);
      osc.stop(t0 + duration + 0.02);
    }

    _musicHat() {
      if (!this.ctx || !this._noiseBuffer) return;
      const t0 = this.ctx.currentTime;
      const src = this.ctx.createBufferSource();
      src.buffer = this._noiseBuffer;
      const filter = this.ctx.createBiquadFilter();
      filter.type = "highpass";
      filter.frequency.setValueAtTime(4800, t0);
      const env = this.ctx.createGain();
      env.gain.setValueAtTime(0.012, t0);
      env.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.045);
      src.connect(filter);
      filter.connect(env);
      env.connect(this.ctx.destination);
      src.start(t0);
      src.stop(t0 + 0.05);
    }

    playClick() {
      if (!this._ready()) return;
      this._tone({ freq: 520, endFreq: 680, duration: 0.045, type: "triangle", gain: 0.04 });
    }

    playPause(paused) {
      if (!this._ready()) return;
      this._tone({
        freq: paused ? 480 : 340,
        endFreq: paused ? 320 : 540,
        duration: 0.1,
        type: "triangle",
        gain: 0.06,
      });
    }

    _ready() {
      if (this.muted || !this.ctx || this.ctx.state !== "running") return false;
      return true;
    }

    playStart() {
      if (!this._ready()) return;
      this._tone({ freq: 392, endFreq: 523.25, duration: 0.12, type: "triangle", gain: 0.08 });
      this._tone({ freq: 523.25, endFreq: 783.99, duration: 0.16, delay: 0.09, type: "triangle", gain: 0.09 });
    }

    playMove() {
      if (!this._ready()) return;
      this._tone({ freq: 180, endFreq: 115, duration: 0.045, type: "sine", gain: 0.035 });
    }

    playPush() {
      if (!this._ready()) return;
      this._tone({ freq: 150, endFreq: 88, duration: 0.11, type: "triangle", gain: 0.08 });
      this._noise({ duration: 0.09, freq: 520, q: 1.4, gain: 0.035 });
    }

    playBump() {
      if (!this._ready()) return;
      this._tone({ freq: 135, endFreq: 68, duration: 0.08, type: "square", gain: 0.045 });
    }

    playTick(isCritical = false) {
      if (!this._ready()) return;
      this._tone({
        freq: isCritical ? 980 : 660,
        endFreq: isCritical ? 920 : 620,
        duration: isCritical ? 0.055 : 0.04,
        type: "sine",
        gain: isCritical ? 0.045 : 0.025,
      });
    }

    playSecured(isClutch = false) {
      if (!this._ready()) return;
      const notes = isClutch
        ? [523.25, 659.25, 783.99, 1046.5, 1318.5]
        : [523.25, 659.25, 783.99, 1046.5];
      notes.forEach((freq, i) => {
        this._tone({
          freq,
          endFreq: freq * 1.01,
          duration: 0.22,
          delay: i * 0.055,
          type: "triangle",
          gain: 0.09,
        });
      });
    }

    playAllSecured() {
      if (!this._ready()) return;
      const fanfare = [523.25, 659.25, 783.99, 1046.5, 1318.5];
      fanfare.forEach((freq, i) => {
        this._tone({
          freq,
          duration: 0.34,
          delay: 0.14 + i * 0.075,
          type: "sine",
          gain: 0.08,
        });
      });
    }

    playExplosion() {
      if (!this._ready()) return;
      // Heavy sub-bass detonation thump + filtered blast roar + secondary crackle tail
      this._noise({ duration: 0.55, freq: 380, q: 0.6, gain: 0.28, filterType: "lowpass" });
      this._noise({ duration: 0.28, freq: 1100, q: 0.9, gain: 0.14, filterType: "bandpass" });
      this._tone({ freq: 130, endFreq: 28, duration: 0.46, type: "sawtooth", gain: 0.16 });
      this._tone({ freq: 64, endFreq: 22, duration: 0.52, type: "sine", gain: 0.22 });
    }

    playCrateBreak() {
      if (!this._ready()) return;
      this._noise({ duration: 0.14, freq: 950, q: 1.8, gain: 0.09, filterType: "bandpass" });
      this._tone({ freq: 210, endFreq: 95, duration: 0.1, type: "triangle", gain: 0.06 });
    }

    playSwitch() {
      if (!this._ready()) return;
      // Crisp mechanical relay clack followed by rising gate-unlock chime
      this._noise({ duration: 0.045, freq: 1400, q: 2.2, gain: 0.06, filterType: "bandpass" });
      this._tone({ freq: 440, endFreq: 660, duration: 0.11, type: "triangle", gain: 0.08 });
      this._tone({ freq: 660, endFreq: 880, duration: 0.15, delay: 0.08, type: "sine", gain: 0.08 });
    }

    playPowerUp(type = "time") {
      if (!this._ready()) return;
      if (type === "speed") {
        // Energetic ascending cyan sweep
        this._tone({ freq: 360, endFreq: 980, duration: 0.22, type: "sawtooth", gain: 0.06 });
        this._tone({ freq: 540, endFreq: 1320, duration: 0.2, delay: 0.06, type: "triangle", gain: 0.07 });
      } else if (type === "freeze") {
        // Shimmering crystalline cryo chord
        [880, 1174.66, 1567.98].forEach((freq, i) => {
          this._tone({ freq, endFreq: freq * 1.02, duration: 0.28, delay: i * 0.045, type: "sine", gain: 0.065 });
        });
      } else {
        // Bright emerald extra-time chime
        [523.25, 659.25, 783.99, 1046.5].forEach((freq, i) => {
          this._tone({ freq, duration: 0.18, delay: i * 0.04, type: "triangle", gain: 0.075 });
        });
      }
    }

    _tone({ freq, endFreq = null, duration = 0.12, delay = 0, type = "sine", gain = 0.07 }) {
      const t0 = this.ctx.currentTime + delay;
      const osc = this.ctx.createOscillator();
      const env = this.ctx.createGain();

      osc.type = type;
      osc.frequency.setValueAtTime(freq, t0);
      if (endFreq !== null) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), t0 + duration);
      }

      env.gain.setValueAtTime(0.0001, t0);
      env.gain.linearRampToValueAtTime(gain, t0 + 0.01);
      env.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);

      osc.connect(env);
      env.connect(this.ctx.destination);
      osc.start(t0);
      osc.stop(t0 + duration + 0.02);
    }

    _noise({ duration = 0.2, freq = 600, q = 1, gain = 0.1, filterType = "lowpass" }) {
      if (!this._noiseBuffer) return;
      const t0 = this.ctx.currentTime;
      const src = this.ctx.createBufferSource();
      src.buffer = this._noiseBuffer;

      const filter = this.ctx.createBiquadFilter();
      filter.type = filterType;
      filter.frequency.setValueAtTime(freq, t0);
      filter.Q.setValueAtTime(q, t0);

      const env = this.ctx.createGain();
      env.gain.setValueAtTime(gain, t0);
      env.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);

      src.connect(filter);
      filter.connect(env);
      env.connect(this.ctx.destination);
      src.start(t0);
      src.stop(t0 + duration + 0.02);
    }

    _createNoiseBuffer(ctx, seconds) {
      const length = Math.floor(ctx.sampleRate * seconds);
      const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < length; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      return buffer;
    }
  }

  BombSweep.SoundManager = SoundManager;
})(window);
