import { clamp, rand } from '../core/utils.js';

// All sound is synthesized with WebAudio - no audio assets needed.
interface ToneOptions {
  type?: OscillatorType;
  f0?: number;
  f1?: number | null;
  dur?: number;
  vol?: number;
  attack?: number;
  curve?: string;
  filter?: number;
  q?: number;
  delaySend?: number;
  t?: number;
}

interface NoiseOptions {
  dur?: number;
  vol?: number;
  type?: BiquadFilterType;
  f0?: number;
  f1?: number | null;
  q?: number;
  attack?: number;
  t?: number;
}

interface LaserNodes {
  o1: OscillatorNode;
  o2: OscillatorNode;
  lfo: OscillatorNode;
  g: GainNode;
}

export class AudioSys {
  ac: AudioContext | null;
  muted: boolean;
  last: Record<string, number>;
  musicOn: boolean;
  intensity: number;
  laserNodes: LaserNodes | null;
  alarmT: number;
  mwarnT: number;
  master!: GainNode;
  comp!: DynamicsCompressorNode;
  sfxBus!: GainNode;
  musicBus!: GainNode;
  noiseBuf!: AudioBuffer;
  delay!: DelayNode;
  delayFb!: GainNode;
  delayWet!: GainNode;
  step!: number;
  nextT!: number;
  timer: number | null;

  constructor() {
    this.ac = null;
    this.muted = false;
    this.last = {}; // throttling per sfx type
    this.musicOn = false;
    this.intensity = 1;
    this.laserNodes = null;
    this.alarmT = 0;
    this.mwarnT = 0;
    this.timer = null;
  }

  ensure() {
    if (this.ac) return;
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    this.ac = new AC();
    this.master = this.ac.createGain();
    this.master.gain.value = this.muted ? 0 : 0.5;
    this.comp = this.ac.createDynamicsCompressor();
    this.comp.threshold.value = -18;
    this.comp.ratio.value = 8;
    this.master.connect(this.comp);
    this.comp.connect(this.ac.destination);

    this.sfxBus = this.ac.createGain();
    this.sfxBus.gain.value = 0.9;
    this.sfxBus.connect(this.master);

    this.musicBus = this.ac.createGain();
    this.musicBus.gain.value = 0.5;
    this.musicBus.connect(this.master);

    // pre-render 1.5s of white noise
    const len = this.ac.sampleRate * 1.5;
    this.noiseBuf = this.ac.createBuffer(1, len, this.ac.sampleRate);
    const d = this.noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;

    // delay send for music plucks
    this.delay = this.ac.createDelay(0.6);
    this.delay.delayTime.value = 0.28;
    this.delayFb = this.ac.createGain();
    this.delayFb.gain.value = 0.34;
    this.delayWet = this.ac.createGain();
    this.delayWet.gain.value = 0.4;
    this.delay.connect(this.delayFb);
    this.delayFb.connect(this.delay);
    this.delay.connect(this.delayWet);
    this.delayWet.connect(this.musicBus);
  }

  resume() {
    this.ensure();
    if (this.ac && this.ac.state === 'suspended') this.ac.resume();
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.master) this.master.gain.setTargetAtTime(this.muted ? 0 : 0.5, this.ac!.currentTime, 0.03);
    return this.muted;
  }

  throttle(name: string, gap: number): boolean {
    const t = performance.now();
    if (this.last[name] && t - this.last[name] < gap) return true;
    this.last[name] = t;
    return false;
  }

  tone({ type = 'sine', f0 = 440, f1 = null, dur = 0.15, vol = 0.15, attack = 0.004, curve = 'exp', filter = 0, q = 1, delaySend = 0 }: ToneOptions) {
    if (!this.ac) return;
    const t = this.ac.currentTime;
    const osc = this.ac.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(20, f0), t);
    if (f1 !== null) {
      if (curve === 'exp') osc.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
      else osc.frequency.linearRampToValueAtTime(Math.max(20, f1), t + dur);
    }
    const g = this.ac.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    let head: AudioNode = osc;
    if (filter > 0) {
      const bi = this.ac.createBiquadFilter();
      bi.type = 'lowpass';
      bi.frequency.value = filter;
      bi.Q.value = q;
      osc.connect(bi);
      head = bi;
    }
    head.connect(g);
    g.connect(this.sfxBus);
    if (delaySend > 0) {
      const ds = this.ac.createGain();
      ds.gain.value = delaySend;
      g.connect(ds);
      ds.connect(this.delay);
    }
    osc.start(t);
    osc.stop(t + dur + 0.05);
  }

  noise({ dur = 0.3, vol = 0.2, type = 'lowpass', f0 = 2000, f1 = null, q = 0.8, attack = 0.004 }: NoiseOptions) {
    if (!this.ac) return;
    const t = this.ac.currentTime;
    const src = this.ac.createBufferSource();
    src.buffer = this.noiseBuf;
    src.loop = true;
    src.playbackRate.value = rand(0.85, 1.15);
    const bi = this.ac.createBiquadFilter();
    bi.type = type;
    bi.frequency.setValueAtTime(f0, t);
    if (f1 !== null) bi.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t + dur);
    bi.Q.value = q;
    const g = this.ac.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    src.connect(bi);
    bi.connect(g);
    g.connect(this.sfxBus);
    src.start(t);
    src.stop(t + dur + 0.05);
  }

  /* ------------ sfx ------------ */
  shoot() {
    if (this.throttle('shoot', 40)) return;
    this.tone({ type: 'sawtooth', f0: rand(820, 900), f1: 190, dur: 0.09, vol: 0.085, filter: 3200 });
    this.tone({ type: 'square', f0: rand(1500, 1700), f1: 500, dur: 0.05, vol: 0.03 });
  }

  enemyShoot() {
    if (this.throttle('eshoot', 70)) return;
    this.tone({ type: 'square', f0: rand(360, 420), f1: 140, dur: 0.12, vol: 0.045, filter: 2200 });
  }

  laserStart() {
    if (!this.ac || this.laserNodes) return;
    const t = this.ac.currentTime;
    const o1 = this.ac.createOscillator(); o1.type = 'sawtooth'; o1.frequency.value = 118;
    const o2 = this.ac.createOscillator(); o2.type = 'square'; o2.frequency.value = 236.5;
    const lfo = this.ac.createOscillator(); lfo.frequency.value = 15;
    const lfoG = this.ac.createGain(); lfoG.gain.value = 14;
    lfo.connect(lfoG); lfoG.connect(o1.frequency);
    const bi = this.ac.createBiquadFilter(); bi.type = 'lowpass'; bi.frequency.value = 1500; bi.Q.value = 4;
    const g = this.ac.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.11, t + 0.06);
    o1.connect(bi); o2.connect(bi); bi.connect(g); g.connect(this.sfxBus);
    o1.start(t); o2.start(t); lfo.start(t);
    this.laserNodes = { o1, o2, lfo, g };
  }

  laserStop() {
    if (!this.ac || !this.laserNodes) return;
    const { o1, o2, lfo, g } = this.laserNodes;
    const t = this.ac.currentTime;
    g.gain.cancelScheduledValues(t);
    g.gain.setTargetAtTime(0, t, 0.05);
    o1.stop(t + 0.4); o2.stop(t + 0.4); lfo.stop(t + 0.4);
    this.laserNodes = null;
  }

  missile() {
    this.noise({ dur: 0.5, vol: 0.16, type: 'bandpass', f0: 380, f1: 2600, q: 2.2 });
    this.tone({ type: 'sawtooth', f0: 340, f1: 90, dur: 0.4, vol: 0.07, filter: 1400 });
  }

  explosion(big = 0) {
    if (this.throttle('expl', 50)) return;
    const s = 1 + big * 0.8;
    this.noise({ dur: 0.42 * s, vol: 0.24 + big * 0.12, f0: 3400, f1: 110, q: 0.6 });
    this.tone({ type: 'sine', f0: 110, f1: 32, dur: 0.5 * s, vol: 0.3 + big * 0.15 });
    if (big > 0.5) this.noise({ dur: 1.1, vol: 0.18, f0: 900, f1: 60 });
  }

  hit() {
    if (this.throttle('hit', 60)) return;
    this.tone({ type: 'square', f0: rand(1250, 1450), f1: 700, dur: 0.035, vol: 0.05 });
  }

  playerHit() {
    if (this.throttle('phit', 150)) return;
    this.tone({ type: 'sawtooth', f0: 240, f1: 60, dur: 0.22, vol: 0.22, filter: 1600 });
    this.noise({ dur: 0.2, vol: 0.14, f0: 2000, f1: 200 });
  }

  shieldHit() {
    if (this.throttle('shit', 120)) return;
    this.tone({ type: 'sine', f0: 880, f1: 420, dur: 0.14, vol: 0.11 });
    this.tone({ type: 'sine', f0: 1320, f1: 660, dur: 0.1, vol: 0.06 });
  }

  pickup() {
    this.tone({ type: 'square', f0: 660, dur: 0.07, vol: 0.09 });
    setTimeout(() => this.tone({ type: 'square', f0: 990, dur: 0.09, vol: 0.09 }), 70);
    setTimeout(() => this.tone({ type: 'square', f0: 1320, dur: 0.12, vol: 0.07 }), 140);
  }

  dash() {
    this.noise({ dur: 0.3, vol: 0.2, type: 'bandpass', f0: 300, f1: 2400, q: 1.4 });
  }

  nova() {
    this.tone({ type: 'sine', f0: 70, f1: 24, dur: 0.9, vol: 0.4 });
    this.noise({ dur: 0.9, vol: 0.26, f0: 4000, f1: 100 });
    this.tone({ type: 'sawtooth', f0: 900, f1: 2600, dur: 0.5, vol: 0.06, curve: 'lin' });
  }

  lockOn() {
    if (this.throttle('lock', 700)) return;
    this.tone({ type: 'square', f0: 1180, dur: 0.045, vol: 0.05 });
  }

  flare() {
    this.noise({ dur: 0.3, vol: 0.18, type: 'bandpass', f0: 2600, f1: 900, q: 1.6 });
    this.tone({ type: 'square', f0: 1400, f1: 700, dur: 0.12, vol: 0.06, filter: 3200 });
  }

  /* missile-approach beeper: cadence quickens as the missile closes in */
  missileWarnTick(dt: number, dist: number | null) {
    if (!this.ac) return;
    this.mwarnT = this.mwarnT - dt;
    if (dist === null) return;
    if (this.mwarnT <= 0) {
      this.mwarnT = clamp(0.1 + (dist / 500) * 0.45, 0.1, 0.55);
      this.tone({ type: 'square', f0: 1250, f1: 1210, dur: 0.06, vol: 0.075, filter: 3400 });
    }
  }

  kamikazeWarn() {
    if (this.throttle('kam', 650)) return;
    this.tone({ type: 'square', f0: 940, f1: 890, dur: 0.09, vol: 0.09, filter: 2600 });
    setTimeout(() => this.tone({ type: 'square', f0: 940, f1: 890, dur: 0.09, vol: 0.09, filter: 2600 }), 130);
  }

  upgradeShow() {
    [660, 880, 1100].forEach((f, i) => {
      setTimeout(() => this.tone({ type: 'triangle', f0: f, dur: 0.18, vol: 0.09, delaySend: 0.35 }), i * 110);
    });
  }

  upgradeSelect() {
    this.tone({ type: 'square', f0: 780, dur: 0.08, vol: 0.09 });
    setTimeout(() => this.tone({ type: 'square', f0: 1170, dur: 0.16, vol: 0.09, delaySend: 0.3 }), 90);
  }

  waveClear() {
    [523, 659, 784, 1046].forEach((f, i) => {
      setTimeout(() => this.tone({ type: 'triangle', f0: f, dur: 0.16, vol: 0.1, delaySend: 0.3 }), i * 90);
    });
  }

  bossAlarm() {
    for (let i = 0; i < 3; i++) {
      setTimeout(() => {
        this.tone({ type: 'sawtooth', f0: 155, f1: 150, dur: 0.42, vol: 0.2, filter: 900 });
        this.tone({ type: 'sawtooth', f0: 233, f1: 225, dur: 0.42, vol: 0.14, filter: 900 });
      }, i * 520);
    }
  }

  alarmTick(dt: number, low: boolean) {
    if (!this.ac) return;
    this.alarmT -= dt;
    if (low && this.alarmT <= 0) {
      this.alarmT = 1.1;
      this.tone({ type: 'square', f0: 620, f1: 590, dur: 0.14, vol: 0.055, filter: 1800 });
    }
  }

  gameOver() {
    this.laserStop();
    [392, 330, 262, 196].forEach((f, i) => {
      setTimeout(() => this.tone({ type: 'sawtooth', f0: f, f1: f * 0.94, dur: 0.42, vol: 0.14, filter: 1300 }), i * 240);
    });
  }

  /* ------------ music ------------ */
  // dark synthwave loop: kick / hats / bass 16ths / pads, extra arp layer when intensity>=2
  startMusic() {
    this.ensure();
    if (!this.ac || this.musicOn) return;
    this.musicOn = true;
    this.step = 0;
    this.nextT = this.ac.currentTime + 0.1;
    this.timer = setInterval(() => this.schedule(), 40);
  }

  stopMusic() {
    this.musicOn = false;
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  setIntensity(i: number) { this.intensity = i; }

  schedule() {
    if (!this.musicOn || !this.ac) return;
    const stepDur = 60 / 112 / 4; // 112 bpm, 16th notes
    while (this.nextT < this.ac.currentTime + 0.18) {
      this.playStep(this.step, this.nextT, stepDur);
      this.nextT += stepDur;
      this.step = (this.step + 1) % 64;
    }
  }

  mtof(m: number): number { return 440 * 2 ** ((m - 69) / 12); }

  playStep(s: number, t: number, stepDur: number) {
    const bar = Math.floor(s / 16); // 0..3
    const chords = [
      [57, 60, 64], // Am
      [53, 57, 60], // F
      [48, 52, 55], // C
      [55, 59, 62], // G
    ];
    const chord = chords[bar];
    const root = chord[0];

    // kick on quarters
    if (s % 4 === 0) this.mTone({ type: 'sine', f0: 130, f1: 42, dur: 0.11, vol: 0.5, t });
    // snare-ish noise on beats 2 & 4
    if (s % 16 === 8) this.mNoise({ dur: 0.12, vol: 0.1, f0: 1800, f1: 700, t });
    // hats offbeat
    if (s % 4 === 2) this.mNoise({ dur: 0.03, vol: 0.05, f0: 8000, f1: 7000, type: 'highpass', t });

    // bass 16ths (root, octave pattern)
    const bassPat = [0, null, 0, null, 12, null, 0, null, 0, null, 7, null, 12, null, 0, null];
    const bp = bassPat[s % 16];
    if (bp !== null) {
      this.mTone({ type: 'sawtooth', f0: this.mtof(root - 24 + bp), dur: stepDur * 1.6, vol: 0.13, filter: 320 + this.intensity * 160, t });
    }

    // pad at bar start
    if (s % 16 === 0) {
      for (const n of chord) {
        this.mTone({ type: 'sawtooth', f0: this.mtof(n) * 0.998, dur: stepDur * 15, vol: 0.028, filter: 750, attack: 0.3, t });
        this.mTone({ type: 'sawtooth', f0: this.mtof(n) * 1.004, dur: stepDur * 15, vol: 0.028, filter: 750, attack: 0.3, t });
      }
    }

    // sparse pluck lead
    if (s % 16 === 6 || s % 16 === 13) {
      const n = chord[(bar + (s % 3)) % 3] + 12;
      this.mTone({ type: 'triangle', f0: this.mtof(n), dur: 0.14, vol: 0.05, delaySend: 0.5, t });
    }

    // boss arp layer
    if (this.intensity >= 2 && s % 2 === 0) {
      const arp = [0, 3, 7, 12, 7, 3];
      const n = root + 12 + arp[(s / 2) % 6 | 0];
      this.mTone({ type: 'square', f0: this.mtof(n), dur: 0.07, vol: 0.035, filter: 2400, delaySend: 0.25, t });
    }
  }

  mTone({ type, f0, f1 = null, dur, vol, filter = 0, attack = 0.005, delaySend = 0, t }: ToneOptions) {
    const osc = this.ac!.createOscillator();
    osc.type = type!;
    osc.frequency.setValueAtTime(f0!, t!);
    if (f1) osc.frequency.exponentialRampToValueAtTime(f1, t! + dur!);
    const g = this.ac!.createGain();
    g.gain.setValueAtTime(0, t!);
    g.gain.linearRampToValueAtTime(vol!, t! + attack);
    g.gain.exponentialRampToValueAtTime(0.0006, t! + dur!);
    let head: AudioNode = osc;
    if (filter > 0) {
      const bi = this.ac!.createBiquadFilter();
      bi.type = 'lowpass';
      bi.frequency.value = filter;
      osc.connect(bi);
      head = bi;
    }
    head.connect(g);
    g.connect(this.musicBus);
    if (delaySend > 0) {
      const ds = this.ac!.createGain();
      ds.gain.value = delaySend;
      g.connect(ds);
      ds.connect(this.delay);
    }
    osc.start(t!);
    osc.stop(t! + dur! + 0.05);
  }

  mNoise({ dur, vol, f0, f1 = null, type = 'lowpass', t }: NoiseOptions) {
    const src = this.ac!.createBufferSource();
    src.buffer = this.noiseBuf;
    src.loop = true;
    const bi = this.ac!.createBiquadFilter();
    bi.type = type;
    bi.frequency.setValueAtTime(f0!, t!);
    if (f1) bi.frequency.exponentialRampToValueAtTime(f1, t! + dur!);
    const g = this.ac!.createGain();
    g.gain.setValueAtTime(0, t!);
    g.gain.linearRampToValueAtTime(vol!, t! + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0006, t! + dur!);
    src.connect(bi); bi.connect(g); g.connect(this.musicBus);
    src.start(t!);
    src.stop(t! + dur! + 0.05);
  }
}
