/*
 * BLITZ — procedural audio engine.
 * Every sound, drum and synth line is generated in the browser with WebAudio.
 * No samples, no network requests.
 */

export const TRACKS = [
  {
    title: 'NEON BLITZ',
    bpm: 126,
    bassRoots: [45, 41, 48, 43], // A2 · F2 · C3 · G2
    chords: [
      [57, 60, 64], // Am
      [53, 57, 60], // F
      [60, 64, 67], // C
      [55, 59, 62], // G
    ],
    bass: [0, null, 0, null, 0, null, 12, null, 0, null, 0, null, 7, null, 12, 7],
    arp: [0, 1, 2, 3, 2, 1, 0, 1, 2, 3, 4, 3, 2, 1, 2, 1],
    lead: [null, null, null, null, 2, null, null, null, null, null, 1, null, 2, null, null, 1],
    kick: [0, 4, 8, 12],
    snare: [4, 12],
    hatMode: 'eighths',
    openHat: [14],
    arpWave: 'square',
    padLevel: 1,
  },
  {
    title: 'AFTERBURNER',
    bpm: 138,
    bassRoots: [50, 46, 53, 48], // D3 · Bb2 · F3 · C3
    chords: [
      [62, 65, 69], // Dm
      [58, 62, 65], // Bb
      [60, 65, 69], // F/C
      [60, 64, 67], // C
    ],
    bass: [0, 0, 12, null, 0, 7, 0, null, 0, 12, 0, 7, 0, 12, null, 7],
    arp: [0, 1, 2, 3, 4, 3, 2, 1, 0, 2, 1, 3, 4, 2, 3, 1],
    lead: [null, null, null, 2, null, 1, null, null, null, 2, null, null, 1, null, 2, null],
    kick: [0, 4, 8, 12, 14],
    snare: [4, 12],
    hatMode: 'sixteenths',
    openHat: [6, 14],
    arpWave: 'sawtooth',
    padLevel: 0.75,
  },
  {
    title: 'MIDNIGHT PROTOCOL',
    bpm: 104,
    bassRoots: [40, 36, 43, 38], // E2 · C2 · G2 · D2
    chords: [
      [52, 55, 59], // Em
      [48, 52, 55], // C
      [55, 59, 62], // G
      [50, 54, 57], // D
    ],
    bass: [0, null, null, 0, null, null, 7, null, 0, null, 12, null, 7, null, 12, null],
    arp: [0, null, 1, null, 2, null, 3, null, 4, null, 3, null, 2, null, 1, null],
    lead: [null, null, 2, null, null, null, 1, null, 2, null, null, 1, null, 2, null, null],
    kick: [0, 6, 8],
    snare: [12],
    hatMode: 'eighths',
    openHat: [],
    arpWave: 'triangle',
    padLevel: 1.35,
  },
];

const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);

export class PulseAudio {
  constructor() {
    this.ctx = null;
    this.trackIndex = 0;
    this.step = 0;
    this.nextNoteTime = 0;
    this.timer = null;
    this.energy = 0.45;
    this.musicOn = true;
    this.musicPlaying = true;
    this.sfxOn = true;
    this.musicVol = 0.6;
    this.sfxVol = 0.7;
    this.failed = false;
  }

  get track() {
    return TRACKS[this.trackIndex];
  }

  /** Create the AudioContext on the first user gesture. */
  unlock() {
    if (this.failed) return null;
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
      return this.ctx;
    }
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) throw new Error('WebAudio unavailable');
      const ctx = new AC();
      this.ctx = ctx;

      this.master = ctx.createGain();
      this.master.gain.value = 0.82;
      this.compressor = ctx.createDynamicsCompressor();
      this.compressor.threshold.value = -16;
      this.compressor.knee.value = 22;
      this.compressor.ratio.value = 5;
      this.compressor.attack.value = 0.004;
      this.compressor.release.value = 0.2;
      this.master.connect(this.compressor);
      this.compressor.connect(ctx.destination);

      this.musicBus = ctx.createGain();
      this.sfxBus = ctx.createGain();
      this.drumsBus = ctx.createGain();
      this.drumsBus.gain.value = 0.9;
      this.musicBus.connect(this.master);
      this.drumsBus.connect(this.musicBus);
      this.sfxBus.connect(this.master);

      // Tempo-synced echo used by arps and leads.
      this.delay = ctx.createDelay(1.2);
      this.delay.delayTime.value = 60 / this.track.bpm * 0.75;
      this.delayFilter = ctx.createBiquadFilter();
      this.delayFilter.type = 'lowpass';
      this.delayFilter.frequency.value = 2300;
      this.delayFeedback = ctx.createGain();
      this.delayFeedback.gain.value = 0.3;
      this.delaySend = ctx.createGain();
      this.delaySend.gain.value = 0.5;
      this.delaySend.connect(this.delay);
      this.delay.connect(this.delayFilter);
      this.delayFilter.connect(this.delayFeedback);
      this.delayFeedback.connect(this.delay);
      this.delayFilter.connect(this.musicBus);

      // One second of reuseable white noise for percussion and whooshes.
      const length = Math.floor(ctx.sampleRate * 1.2);
      this.noiseBuf = ctx.createBuffer(1, length, ctx.sampleRate);
      const data = this.noiseBuf.getChannelData(0);
      for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;

      this.applyGains();
      this.restartTransport();
      return ctx;
    } catch (err) {
      console.warn('BLITZ audio unavailable:', err);
      this.failed = true;
      this.ctx = null;
      return null;
    }
  }

  applyGains() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const mg = this.musicOn && this.musicPlaying ? this.musicVol * 0.72 : 0;
    const sg = this.sfxOn ? this.sfxVol * 0.8 : 0;
    this.musicBus.gain.setTargetAtTime(mg, t, 0.045);
    this.sfxBus.gain.setTargetAtTime(sg, t, 0.025);
  }

  syncSettings(settings) {
    this.musicOn = !!settings.music;
    this.sfxOn = !!settings.sfx;
    this.musicVol = Number.isFinite(settings.musicVol) ? settings.musicVol : 0.6;
    this.sfxVol = Number.isFinite(settings.sfxVol) ? settings.sfxVol : 0.7;
    this.applyGains();
  }

  setEnergy(value) {
    this.energy = Math.max(0, Math.min(1, value));
  }

  setTrack(index) {
    this.trackIndex = ((index % TRACKS.length) + TRACKS.length) % TRACKS.length;
    if (this.ctx) {
      this.delay.delayTime.setTargetAtTime((60 / this.track.bpm) * 0.75, this.ctx.currentTime, 0.08);
      this.restartTransport();
    }
    return this.track;
  }

  nextTrack(dir = 1) {
    this.setTrack(this.trackIndex + dir);
    return this.track;
  }

  setMusicPlaying(playing) {
    this.musicPlaying = !!playing;
    if (this.musicPlaying && this.ctx) this.restartTransport();
    this.applyGains();
  }

  restartTransport() {
    if (!this.ctx) return;
    this.step = 0;
    this.nextNoteTime = this.ctx.currentTime + 0.08;
    if (this.timer) clearInterval(this.timer);
    this.timer = setInterval(() => this.schedule(), 25);
  }

  schedule() {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    if (!this.musicOn || !this.musicPlaying) {
      this.nextNoteTime = now + 0.06;
      return;
    }
    if (this.nextNoteTime < now - 0.4) this.nextNoteTime = now + 0.06;
    const stepDur = 60 / this.track.bpm / 4;
    let guard = 0;
    while (this.nextNoteTime < now + 0.14 && guard++ < 16) {
      this.scheduleStep(this.step, Math.max(this.nextNoteTime, now + 0.01));
      this.step++;
      this.nextNoteTime += stepDur;
    }
  }

  scheduleStep(step, t) {
    const tr = this.track;
    const s = step % 16;
    const bar = Math.floor(step / 16) % tr.bassRoots.length;
    const stepDur = 60 / tr.bpm / 4;
    const barDur = stepDur * 16;

    if (tr.kick.includes(s)) this.kick(t, 1);
    if (tr.snare.includes(s)) this.snare(t, 0.95);
    if (tr.openHat.includes(s)) this.hat(t, 0.055, true);
    if (tr.hatMode === 'sixteenths') {
      this.hat(t, s % 4 === 2 ? 0.036 : 0.022, false);
    } else if (s % 2 === 0) {
      this.hat(t, s % 4 === 2 ? 0.04 : 0.026, false);
    }
    if (this.energy > 0.78 && s % 2 === 1) this.hat(t, 0.016, false);

    const root = tr.bassRoots[bar];
    const chord = tr.chords[bar];

    if (s === 0) this.pad(t, chord, barDur, tr.padLevel);

    const bassOff = tr.bass[s];
    if (bassOff !== null && bassOff !== undefined) {
      const long = tr.bass[(s + 1) % 16] === null && tr.bass[(s + 2) % 16] === null;
      this.bass(t, mtof(root + bassOff), stepDur * (long ? 2.6 : 1.65), s % 4 === 0 ? 1 : 0.82);
    }

    const arpIdx = tr.arp[s];
    if (arpIdx !== null && arpIdx !== undefined) {
      const arpNotes = [chord[0], chord[1], chord[2], chord[0] + 12, chord[1] + 12, chord[2] + 12];
      const midi = arpNotes[arpIdx % arpNotes.length] + 12;
      this.pluck(t, mtof(midi), stepDur * 1.35, 0.05 * (s % 4 === 0 ? 1.15 : 0.9), tr.arpWave, 0.42);
    }

    const leadIdx = tr.lead[s];
    if (leadIdx !== null && leadIdx !== undefined && this.energy > 0.5) {
      const midi = chord[leadIdx % chord.length] + 24;
      const vol = 0.042 * (0.65 + this.energy * 0.5);
      this.pluck(t, mtof(midi), stepDur * 3.4, vol, 'triangle', 0.6);
    }
  }

  // ---------------------------------------------------------------- instruments

  kick(t, vol = 1) {
    const ctx = this.ctx;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(155, t);
    o.frequency.exponentialRampToValueAtTime(46, t + 0.11);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.9 * vol, t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.26);
    o.connect(g);
    g.connect(this.drumsBus);
    o.start(t);
    o.stop(t + 0.3);
  }

  snare(t, vol = 1) {
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = 1750;
    f.Q.value = 0.7;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.32 * vol, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.17);
    src.connect(f);
    f.connect(g);
    g.connect(this.drumsBus);
    src.start(t, Math.random() * 0.4, 0.2);

    const o = ctx.createOscillator();
    const og = ctx.createGain();
    o.type = 'triangle';
    o.frequency.setValueAtTime(190, t);
    o.frequency.exponentialRampToValueAtTime(120, t + 0.09);
    og.gain.setValueAtTime(0.16 * vol, t);
    og.gain.exponentialRampToValueAtTime(0.0001, t + 0.11);
    o.connect(og);
    og.connect(this.drumsBus);
    o.start(t);
    o.stop(t + 0.14);
  }

  hat(t, vol = 0.04, open = false) {
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const f = ctx.createBiquadFilter();
    f.type = 'highpass';
    f.frequency.value = 7600;
    const g = ctx.createGain();
    const dur = open ? 0.16 : 0.045;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.003);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f);
    f.connect(g);
    g.connect(this.drumsBus);
    src.start(t, Math.random() * 0.7, dur + 0.02);
  }

  bass(t, freq, dur, vol = 1) {
    const ctx = this.ctx;
    const o = ctx.createOscillator();
    const sub = ctx.createOscillator();
    const f = ctx.createBiquadFilter();
    const g = ctx.createGain();
    o.type = 'sawtooth';
    o.frequency.value = freq;
    sub.type = 'square';
    sub.frequency.value = freq;
    sub.detune.value = -1200;
    const subGain = ctx.createGain();
    subGain.gain.value = 0.32;

    f.type = 'lowpass';
    f.Q.value = 4.5;
    const cutoff = 380 + this.energy * 420;
    f.frequency.setValueAtTime(cutoff * 2.1, t);
    f.frequency.exponentialRampToValueAtTime(Math.max(160, cutoff * 0.62), t + Math.min(dur, 0.3));

    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.17 * vol, t + 0.012);
    g.gain.setValueAtTime(0.17 * vol, t + Math.max(0.02, dur * 0.55));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);

    o.connect(f);
    sub.connect(subGain);
    subGain.connect(f);
    f.connect(g);
    g.connect(this.musicBus);
    o.start(t);
    sub.start(t);
    o.stop(t + dur + 0.03);
    sub.stop(t + dur + 0.03);
  }

  pad(t, chord, dur, level = 1) {
    const ctx = this.ctx;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.setValueAtTime(700 + this.energy * 700, t);
    f.frequency.linearRampToValueAtTime(900 + this.energy * 900, t + dur * 0.6);
    f.Q.value = 0.8;
    const g = ctx.createGain();
    const peak = 0.03 * level * (0.8 + this.energy * 0.35);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(peak, t + dur * 0.28);
    g.gain.setValueAtTime(peak, t + dur * 0.78);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur * 1.25);
    f.connect(g);
    g.connect(this.musicBus);

    chord.forEach((midi, i) => {
      const o = ctx.createOscillator();
      o.type = i === 0 ? 'triangle' : 'sawtooth';
      o.frequency.value = mtof(midi + 12);
      o.detune.value = (i - 1) * 7 + (Math.random() * 6 - 3);
      const og = ctx.createGain();
      og.gain.value = i === 0 ? 1.1 : 0.55;
      o.connect(og);
      og.connect(f);
      o.start(t);
      o.stop(t + dur * 1.3);
    });
  }

  pluck(t, freq, dur, vol = 0.05, wave = 'square', send = 0.4) {
    const ctx = this.ctx;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    const f = ctx.createBiquadFilter();
    o.type = wave;
    o.frequency.value = freq;
    f.type = 'lowpass';
    f.frequency.setValueAtTime(3200 + this.energy * 1200, t);
    f.frequency.exponentialRampToValueAtTime(1100, t + Math.max(0.08, dur));
    f.Q.value = 1.2;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + Math.max(0.09, dur));
    o.connect(f);
    f.connect(g);
    g.connect(this.musicBus);
    if (send > 0) {
      const s = ctx.createGain();
      s.gain.value = send;
      g.connect(s);
      s.connect(this.delaySend);
    }
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  // ------------------------------------------------------------------- sound FX

  tone(freq, dur, { type = 'triangle', vol = 0.12, slideTo = null, delay = 0, dest = null } = {}) {
    if (!this.ctx || !this.sfxOn) return;
    const ctx = this.ctx;
    const t = ctx.currentTime + delay;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g);
    g.connect(dest || this.sfxBus);
    o.start(t);
    o.stop(t + dur + 0.04);
  }

  noise(dur, { vol = 0.12, type = 'bandpass', f0 = 1200, f1 = null, q = 0.9, delay = 0 } = {}) {
    if (!this.ctx || !this.sfxOn) return;
    const ctx = this.ctx;
    const t = ctx.currentTime + delay;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.Q.value = q;
    f.frequency.setValueAtTime(f0, t);
    if (f1) f.frequency.exponentialRampToValueAtTime(Math.max(40, f1), t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f);
    f.connect(g);
    g.connect(this.sfxBus);
    src.start(t, Math.random() * 0.3, dur + 0.03);
  }

  ui() {
    this.tone(540, 0.06, { type: 'triangle', vol: 0.055, slideTo: 760 });
  }

  deny() {
    this.tone(150, 0.11, { type: 'sawtooth', vol: 0.06, slideTo: 110 });
  }

  dash() {
    this.noise(0.22, { vol: 0.14, type: 'bandpass', f0: 700, f1: 3600, q: 1.2 });
    this.tone(760, 0.18, { type: 'sine', vol: 0.09, slideTo: 180 });
  }

  kill(chain = 1) {
    const semis = [0, 2, 4, 7, 9, 12, 14, 16, 19, 22, 24];
    const step = Math.min(semis.length - 1, Math.max(0, chain - 1));
    const f = 440 * Math.pow(2, semis[step] / 12);
    this.tone(f, 0.13, { type: 'triangle', vol: 0.11, slideTo: f * 0.72 });
    this.tone(f * 2, 0.07, { type: 'sine', vol: 0.045 });
    this.noise(0.06, { vol: 0.06, type: 'highpass', f0: 5200 });
  }

  orb() {
    this.tone(784, 0.12, { type: 'sine', vol: 0.1 });
    this.tone(1175, 0.2, { type: 'sine', vol: 0.085, delay: 0.055 });
  }

  hit() {
    this.tone(120, 0.42, { type: 'sine', vol: 0.4, slideTo: 36 });
    this.noise(0.32, { vol: 0.24, type: 'lowpass', f0: 1400, f1: 180, q: 0.8 });
    this.tone(240, 0.16, { type: 'sawtooth', vol: 0.09, slideTo: 90 });
  }

  wave() {
    this.tone(659, 0.16, { type: 'triangle', vol: 0.065 });
    this.tone(988, 0.24, { type: 'triangle', vol: 0.065, delay: 0.09 });
  }

  ready() {
    this.tone(784, 0.1, { type: 'sine', vol: 0.07 });
    this.tone(988, 0.1, { type: 'sine', vol: 0.07, delay: 0.07 });
    this.tone(1319, 0.26, { type: 'sine', vol: 0.08, delay: 0.14 });
  }

  overdrive() {
    this.tone(110, 0.55, { type: 'sawtooth', vol: 0.14, slideTo: 880 });
    this.tone(880, 0.65, { type: 'sine', vol: 0.12, slideTo: 1760 });
    this.tone(90, 0.7, { type: 'sine', vol: 0.42, slideTo: 34 });
    this.noise(0.6, { vol: 0.2, type: 'bandpass', f0: 500, f1: 5200, q: 0.7 });
    [523, 659, 784].forEach((f, i) => this.tone(f, 0.5, { type: 'triangle', vol: 0.055, delay: 0.22 + i * 0.035 }));
  }

  gameover() {
    [440, 349, 294, 220].forEach((f, i) => this.tone(f, 0.32, { type: 'triangle', vol: 0.1, delay: i * 0.13 }));
    this.tone(110, 0.7, { type: 'sawtooth', vol: 0.16, slideTo: 38, delay: 0.18 });
    this.noise(0.6, { vol: 0.14, type: 'lowpass', f0: 900, f1: 90, delay: 0.05 });
  }
}
