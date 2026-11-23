/* ==========================================================================
   Griductive Solver — Procedural Cozy Jazz-Noir BGM & Tactile SFX Engine
   100% Pure Web Audio API (Zero external MP3s, offline-safe, tiny footprint)
   ========================================================================== */

(function () {
  const STORAGE_ENABLED = "griductive_audio_enabled";
  const STORAGE_VOLUME = "griductive_audio_volume";

  // 4-Bar Detective Lounge Progression: Dm9 -> Gm9 -> BbMaj7 -> A7b13
  const BARS = [
    {
      bass: [73.42, 110.0], // D2, A2
      chord: [174.61, 220.0, 261.63, 329.63], // F3, A3, C4, E4
      melody: [587.33, 523.25, 440.0, 329.63], // D5, C5, A4, E4
    },
    {
      bass: [98.0, 73.42], // G2, D2
      chord: [174.61, 233.08, 293.66, 392.0], // F3, Bb3, D4, G4
      melody: [440.0, 392.0, 349.23, 293.66], // A4, G4, F4, D4
    },
    {
      bass: [116.54, 87.31], // Bb2, F2
      chord: [174.61, 220.0, 293.66, 349.23], // F3, A3, D4, F4
      melody: [523.25, 440.0, 392.0, 349.23], // C5, A4, G4, F4
    },
    {
      bass: [110.0, 82.41], // A2, E2
      chord: [196.0, 277.18, 349.23, 440.0], // G3, C#4, F4, A4
      melody: [466.16, 440.0, 349.23, 277.18], // Bb4, A4, F4, C#4
    },
  ];

  // Deterministic melodic phrasing pattern across 4 cycles (no RNG harshness)
  const MELODY_PATTERNS = [
    { 2: 0, 5: 2, 7: 3 },
    { 3: 1, 6: 2 },
    { 1: 0, 4: 1, 6: 3 },
    { 2: 2, 5: 1, 7: 0 },
  ];

  class DetectiveAudioEngine {
    constructor() {
      const savedEn = localStorage.getItem(STORAGE_ENABLED);
      const savedVol = parseFloat(localStorage.getItem(STORAGE_VOLUME));
      this.enabled = savedEn === null ? true : savedEn === "true";
      this.volume = Number.isFinite(savedVol) ? Math.min(1, Math.max(0, savedVol)) : 0.45;
      this.lastNonZeroVolume = this.volume > 0.02 ? this.volume : 0.45;
      this.themeMood = "light";

      this.ctx = null;
      this.masterGain = null;
      this.bgmBus = null;
      this.sfxBus = null;
      this.ambienceGain = null;
      this.ambienceFilter = null;
      this.ambienceSource = null;

      this.isPlayingLoop = false;
      this.schedulerTimer = null;
      this.nextNoteTime = 0;
      this.currentStep = 0; // 0..31 (4 bars * 8 eighth-notes)
      this.cycleCount = 0;
      this.stepDuration = 60 / 72 / 2; // 72 BPM eighth-note (~0.4167s)
      this.onStateChange = null;
    }

    _ensureContext() {
      if (this.ctx) return true;
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return false;

      this.ctx = new AudioCtx();

      const comp = this.ctx.createDynamicsCompressor();
      comp.threshold.value = -16;
      comp.ratio.value = 3.5;
      comp.connect(this.ctx.destination);

      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.enabled ? this._curvedVolume(this.volume) : 0.0001;
      this.masterGain.connect(comp);

      this.bgmBus = this.ctx.createGain();
      this.bgmBus.gain.value = 0.72;
      this.bgmBus.connect(this.masterGain);

      // Warm room echo on BGM bus
      const delay = this.ctx.createDelay(1.0);
      delay.delayTime.value = 0.375;
      const fb = this.ctx.createGain();
      fb.gain.value = 0.24;
      const echoLP = this.ctx.createBiquadFilter();
      echoLP.type = "lowpass";
      echoLP.frequency.value = 1350;
      const wet = this.ctx.createGain();
      wet.gain.value = 0.22;

      this.bgmBus.connect(delay);
      delay.connect(echoLP);
      echoLP.connect(fb);
      fb.connect(delay);
      echoLP.connect(wet);
      wet.connect(this.masterGain);

      this.sfxBus = this.ctx.createGain();
      this.sfxBus.gain.value = 0.88;
      this.sfxBus.connect(this.masterGain);

      this._startVinylRainTexture();
      return true;
    }

    _curvedVolume(v) {
      if (v <= 0.001) return 0.0001;
      return Math.pow(v, 1.45) * 0.9;
    }

    _startVinylRainTexture() {
      if (!this.ctx || this.ambienceSource) return;
      const len = this.ctx.sampleRate * 3;
      const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = buf.getChannelData(0);
      let b0 = 0;
      let b1 = 0;
      let b2 = 0;
      for (let i = 0; i < len; i++) {
        const white = Math.random() * 2 - 1;
        b0 = 0.997 * b0 + white * 0.029;
        b1 = 0.985 * b1 + white * 0.032;
        b2 = 0.95 * b2 + white * 0.048;
        data[i] = (b0 + b1 + b2) * 0.26;
      }

      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;

      this.ambienceFilter = this.ctx.createBiquadFilter();
      this.ambienceFilter.type = "bandpass";
      this.ambienceFilter.frequency.value = this.themeMood === "dark" ? 680 : 520;
      this.ambienceFilter.Q.value = 0.7;

      this.ambienceGain = this.ctx.createGain();
      this.ambienceGain.gain.value = this.themeMood === "dark" ? 0.034 : 0.016;

      src.connect(this.ambienceFilter);
      this.ambienceFilter.connect(this.ambienceGain);
      this.ambienceGain.connect(this.bgmBus);
      src.start();
      this.ambienceSource = src;
    }

    setThemeMood(theme) {
      this.themeMood = theme === "dark" ? "dark" : "light";
      if (this.ctx && this.ambienceGain && this.ambienceFilter) {
        const now = this.ctx.currentTime;
        this.ambienceFilter.frequency.setTargetAtTime(
          this.themeMood === "dark" ? 680 : 520,
          now,
          0.3
        );
        this.ambienceGain.gain.setTargetAtTime(
          this.themeMood === "dark" ? 0.034 : 0.016,
          now,
          0.3
        );
      }
    }

    unlockAndStartIfEnabled() {
      if (!this.enabled || this.volume <= 0.001) return;
      if (!this._ensureContext()) return;
      if (this.ctx.state === "suspended") {
        this.ctx.resume().catch(() => {});
      }
      this._syncMasterGain();
      this._startLoop();
      this._notify();
    }

    toggle() {
      if (this.enabled && this.volume > 0.001) {
        this.enabled = false;
      } else {
        this.enabled = true;
        if (this.volume <= 0.01) {
          this.volume = this.lastNonZeroVolume || 0.45;
          localStorage.setItem(STORAGE_VOLUME, String(this.volume));
        }
      }
      localStorage.setItem(STORAGE_ENABLED, String(this.enabled));

      if (this.enabled) {
        if (this._ensureContext()) {
          if (this.ctx.state === "suspended") {
            this.ctx.resume().catch(() => {});
          }
          this._syncMasterGain();
          this._startLoop();
        }
      } else {
        this._syncMasterGain();
        this._stopLoop();
      }
      this._notify();
    }

    setVolume(val) {
      const clamped = Math.min(1, Math.max(0, Number(val) || 0));
      this.volume = clamped;
      if (clamped > 0.02) {
        this.lastNonZeroVolume = clamped;
      }
      if (clamped <= 0.001) {
        this.enabled = false;
      } else if (!this.enabled) {
        this.enabled = true;
      }
      localStorage.setItem(STORAGE_VOLUME, String(this.volume));
      localStorage.setItem(STORAGE_ENABLED, String(this.enabled));

      if (this.enabled) {
        if (this._ensureContext()) {
          if (this.ctx.state === "suspended") {
            this.ctx.resume().catch(() => {});
          }
          this._syncMasterGain();
          this._startLoop();
        }
      } else {
        this._syncMasterGain();
        this._stopLoop();
      }
      this._notify();
    }

    _syncMasterGain() {
      if (!this.ctx || !this.masterGain) return;
      const target = this.enabled && this.volume > 0.001 ? this._curvedVolume(this.volume) : 0.0001;
      this.masterGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.08);
    }

    _startLoop() {
      if (this.isPlayingLoop || !this.ctx) return;
      this.isPlayingLoop = true;
      this.nextNoteTime = this.ctx.currentTime + 0.06;
      this.schedulerTimer = setInterval(() => this._scheduleNotes(), 90);
    }

    _stopLoop() {
      this.isPlayingLoop = false;
      if (this.schedulerTimer) {
        clearInterval(this.schedulerTimer);
        this.schedulerTimer = null;
      }
    }

    _scheduleNotes() {
      if (!this.isPlayingLoop || !this.ctx || this.ctx.state !== "running") return;
      const lookahead = 0.25;
      while (this.nextNoteTime < this.ctx.currentTime + lookahead) {
        this._triggerStep(this.currentStep, this.nextNoteTime);
        this.nextNoteTime += this.stepDuration;
        this.currentStep = (this.currentStep + 1) % 32;
        if (this.currentStep === 0) this.cycleCount++;
      }
    }

    _triggerStep(step, time) {
      const barIdx = Math.floor(step / 8);
      const sub = step % 8;
      const bar = BARS[barIdx];

      // 1. Warm Upright Bass on beat 1 (sub=0) & soft walk on beat 3.5 (sub=5)
      if (sub === 0) {
        this._playBassNote(bar.bass[0], time, this.stepDuration * 4.2, 0.21);
      } else if (sub === 5) {
        this._playBassNote(bar.bass[1], time, this.stepDuration * 2.6, 0.14);
      }

      // 2. Rolled Felt-Rhodes Chord on beat 1 (sub=0) and gentle syncopated comp on sub=4
      if (sub === 0) {
        bar.chord.forEach((freq, idx) => {
          this._playRhodesVoice(freq, time + idx * 0.032, this.stepDuration * 5.2, 0.085);
        });
      } else if (sub === 4 && (barIdx + this.cycleCount) % 2 === 0) {
        bar.chord.slice(1).forEach((freq, idx) => {
          this._playRhodesVoice(freq, time + idx * 0.02, this.stepDuration * 2.8, 0.052);
        });
      }

      // 3. Sparse Noir Lounge Melody
      const pat = MELODY_PATTERNS[(barIdx + this.cycleCount) % MELODY_PATTERNS.length];
      if (Object.prototype.hasOwnProperty.call(pat, sub)) {
        const mFreq = bar.melody[pat[sub] % bar.melody.length];
        this._playRhodesVoice(mFreq, time + 0.015, this.stepDuration * 3.1, 0.072);
      }
    }

    _playRhodesVoice(freq, time, dur, peakGain) {
      if (!this.ctx) return;
      const oscMain = this.ctx.createOscillator();
      const oscWarm = this.ctx.createOscillator();
      const filt = this.ctx.createBiquadFilter();
      const env = this.ctx.createGain();

      oscMain.type = "sine";
      oscMain.frequency.setValueAtTime(freq, time);

      oscWarm.type = "triangle";
      oscWarm.frequency.setValueAtTime(freq * 2, time);
      const warmGain = this.ctx.createGain();
      warmGain.gain.setValueAtTime(0.14, time);
      warmGain.gain.exponentialRampToValueAtTime(0.01, time + Math.min(0.45, dur));

      filt.type = "lowpass";
      filt.frequency.setValueAtTime(1250, time);

      env.gain.setValueAtTime(0.0001, time);
      env.gain.linearRampToValueAtTime(peakGain, time + 0.032);
      env.gain.exponentialRampToValueAtTime(0.0008, time + dur);

      oscMain.connect(filt);
      oscWarm.connect(warmGain);
      warmGain.connect(filt);
      filt.connect(env);
      env.connect(this.bgmBus);

      oscMain.start(time);
      oscWarm.start(time);
      oscMain.stop(time + dur + 0.05);
      oscWarm.stop(time + dur + 0.05);
    }

    _playBassNote(freq, time, dur, peakGain) {
      if (!this.ctx) return;
      const osc = this.ctx.createOscillator();
      const filt = this.ctx.createBiquadFilter();
      const env = this.ctx.createGain();

      osc.type = "triangle";
      osc.frequency.setValueAtTime(freq, time);

      filt.type = "lowpass";
      filt.frequency.setValueAtTime(290, time);

      env.gain.setValueAtTime(0.0001, time);
      env.gain.linearRampToValueAtTime(peakGain, time + 0.04);
      env.gain.exponentialRampToValueAtTime(0.001, time + dur);

      osc.connect(filt);
      filt.connect(env);
      env.connect(this.bgmBus);

      osc.start(time);
      osc.stop(time + dur + 0.05);
    }

    /* Tactile Game SFX */
    playSfx(kind) {
      if (!this.enabled || this.volume <= 0.001) return;
      if (!this._ensureContext()) return;
      if (this.ctx.state === "suspended") {
        this.ctx.resume().catch(() => {});
      }
      const now = this.ctx.currentTime;

      if (kind === "accept") {
        this._sfxTone(523.25, now, 0.18, 0.12, "sine");
        this._sfxTone(659.25, now + 0.075, 0.26, 0.13, "sine");
      } else if (kind === "reject") {
        this._sfxTone(165.0, now, 0.14, 0.15, "triangle");
        this._sfxTone(123.47, now + 0.09, 0.2, 0.15, "triangle");
      } else if (kind === "hint") {
        [440.0, 554.37, 659.25].forEach((f, i) => {
          this._sfxTone(f, now + i * 0.065, 0.28, 0.095, "sine");
        });
      } else if (kind === "solve") {
        [293.66, 369.99, 440.0, 554.37, 659.25].forEach((f, i) => {
          this._sfxTone(f, now + i * 0.07, 0.65, 0.11, "sine");
        });
      } else if (kind === "tick") {
        this._sfxTone(620.0, now, 0.045, 0.055, "sine");
      }
    }

    _sfxTone(freq, start, dur, peak, type) {
      if (!this.ctx) return;
      const osc = this.ctx.createOscillator();
      const env = this.ctx.createGain();
      osc.type = type || "sine";
      osc.frequency.setValueAtTime(freq, start);
      env.gain.setValueAtTime(0.0001, start);
      env.gain.linearRampToValueAtTime(peak, start + 0.012);
      env.gain.exponentialRampToValueAtTime(0.0008, start + dur);
      osc.connect(env);
      env.connect(this.sfxBus);
      osc.start(start);
      osc.stop(start + dur + 0.03);
    }

    _notify() {
      if (typeof this.onStateChange === "function") {
        this.onStateChange({
          enabled: this.enabled && this.volume > 0.001,
          volume: this.volume,
          running: Boolean(this.ctx && this.ctx.state === "running" && this.isPlayingLoop),
        });
      }
    }
  }

  window.DetectiveAudio = new DetectiveAudioEngine();
})();
