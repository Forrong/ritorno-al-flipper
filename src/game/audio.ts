import { SoundEventType } from './types';

export class PinballAudio {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;

  private _muted = false;
  private _musicEnabled = true;
  private _timeTravelBoost = false;
  private musicTimer: number | null = null;
  private stepIndex = 0;
  private lastWallSoundTime = 0;
  private bumperPitchStep = 0;

  public get muted(): boolean {
    return this._muted;
  }

  public get musicEnabled(): boolean {
    return this._musicEnabled;
  }

  public ensureInitialized(): void {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      return;
    }

    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    this.ctx = new AudioCtx();

    const compressor = this.ctx.createDynamicsCompressor();
    compressor.threshold.value = -14;
    compressor.knee.value = 18;
    compressor.ratio.value = 6;
    compressor.attack.value = 0.003;
    compressor.release.value = 0.15;

    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = this._muted ? 0 : 0.82;

    this.sfxGain = this.ctx.createGain();
    this.sfxGain.gain.value = 0.9;

    this.musicGain = this.ctx.createGain();
    this.musicGain.gain.value = this._musicEnabled ? 0.24 : 0;

    this.sfxGain.connect(compressor);
    this.musicGain.connect(compressor);
    compressor.connect(this.masterGain);
    this.masterGain.connect(this.ctx.destination);

    // Pre-generate white noise buffer for mechanical clicks & thunder
    const sampleRate = this.ctx.sampleRate;
    const len = sampleRate * 1.2;
    this.noiseBuffer = this.ctx.createBuffer(1, len, sampleRate);
    const data = this.noiseBuffer.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = Math.random() * 2 - 1;
    }

    if (this._musicEnabled) {
      this.startMusicLoop();
    }
  }

  public setMuted(muted: boolean): void {
    this._muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : 0.82, this.ctx.currentTime, 0.03);
    }
  }

  public setMusicEnabled(enabled: boolean): void {
    this._musicEnabled = enabled;
    if (this.musicGain && this.ctx) {
      this.musicGain.gain.setTargetAtTime(enabled ? 0.24 : 0, this.ctx.currentTime, 0.08);
    }
    if (enabled && this.ctx && this.musicTimer === null) {
      this.startMusicLoop();
    } else if (!enabled && this.musicTimer !== null) {
      window.clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
  }

  public setTimeTravelBoost(active: boolean): void {
    this._timeTravelBoost = active;
  }

  private startMusicLoop(): void {
    if (this.musicTimer !== null) return;
    // Driving 120 BPM 16th-note 80s synthwave bass + arpeggio (D minor / C / Bb / A heroic progression)
    const bassRoots = [73.42, 73.42, 65.41, 58.27, 65.41]; // D2, D2, C2, Bb1, C2
    const arpPatterns = [
      [293.66, 349.23, 440.0, 587.33],
      [293.66, 349.23, 440.0, 523.25],
      [261.63, 329.63, 392.0, 523.25],
      [233.08, 293.66, 349.23, 466.16],
      [261.63, 329.63, 392.0, 523.25],
    ];

    this.musicTimer = window.setInterval(() => {
      if (!this.ctx || !this.musicGain || this._muted || !this._musicEnabled || this.ctx.state !== 'running') {
        return;
      }

      const now = this.ctx.currentTime;
      const bar = Math.floor(this.stepIndex / 16) % bassRoots.length;
      const stepInBar = this.stepIndex % 16;
      const root = bassRoots[bar] * (this._timeTravelBoost ? 1.12246 : 1); // Shift up a whole tone during Time Travel!
      const arp = arpPatterns[bar];

      // 8th-note driving analog bass pulse
      if (stepInBar % 2 === 0) {
        const bassOsc = this.ctx.createOscillator();
        const bassFilter = this.ctx.createBiquadFilter();
        const bassEnv = this.ctx.createGain();

        bassOsc.type = 'sawtooth';
        const octaveJump = stepInBar % 4 === 2 ? 2 : 1;
        bassOsc.frequency.setValueAtTime(root * octaveJump, now);

        bassFilter.type = 'lowpass';
        bassFilter.frequency.setValueAtTime(this._timeTravelBoost ? 720 : 480, now);
        bassFilter.frequency.exponentialRampToValueAtTime(140, now + 0.11);

        bassEnv.gain.setValueAtTime(0.001, now);
        bassEnv.gain.linearRampToValueAtTime(0.32, now + 0.01);
        bassEnv.gain.exponentialRampToValueAtTime(0.001, now + 0.12);

        bassOsc.connect(bassFilter);
        bassFilter.connect(bassEnv);
        bassEnv.connect(this.musicGain);

        bassOsc.start(now);
        bassOsc.stop(now + 0.13);
      }

      // 16th-note glassy synth arp (more prominent during time travel or every other step)
      if (this._timeTravelBoost || stepInBar % 2 === 1) {
        const note = arp[stepInBar % arp.length] * (this._timeTravelBoost ? 1.12246 : 1);
        const arpOsc = this.ctx.createOscillator();
        const arpEnv = this.ctx.createGain();

        arpOsc.type = 'triangle';
        arpOsc.frequency.setValueAtTime(note, now);

        arpEnv.gain.setValueAtTime(0.001, now);
        arpEnv.gain.linearRampToValueAtTime(this._timeTravelBoost ? 0.16 : 0.085, now + 0.008);
        arpEnv.gain.exponentialRampToValueAtTime(0.001, now + 0.10);

        arpOsc.connect(arpEnv);
        arpEnv.connect(this.musicGain);

        arpOsc.start(now);
        arpOsc.stop(now + 0.11);
      }

      this.stepIndex++;
    }, 125); // 120 BPM 16ths
  }

  public play(event: SoundEventType, intensity = 1): void {
    if (!this.ctx || !this.sfxGain || this._muted) return;
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    const now = this.ctx.currentTime;

    switch (event) {
      case 'flipper_up':
        this.playSolenoid(now, 145, 58, 0.065, 0.36);
        this.playNoiseTick(now, 1800, 0.025, 0.18);
        break;

      case 'flipper_down':
        this.playSolenoid(now, 95, 45, 0.045, 0.18);
        break;

      case 'bumper': {
        this.bumperPitchStep = (this.bumperPitchStep + 1) % 6;
        const freqs = [330, 392, 440, 523.25, 587.33, 659.25];
        const f = freqs[this.bumperPitchStep];
        this.playSolenoid(now, 210, 62, 0.09, 0.45);
        this.playTone(now, 'triangle', f, f * 1.4, 0.13, 0.25);
        this.playNoiseTick(now, 2400, 0.03, 0.16);
        break;
      }

      case 'slingshot':
        this.playSolenoid(now, 180, 55, 0.08, 0.4);
        this.playTone(now, 'sawtooth', 260, 520, 0.09, 0.16);
        break;

      case 'wall': {
        if (now - this.lastWallSoundTime < 0.04) return;
        this.lastWallSoundTime = now;
        const vol = Math.min(0.22, Math.max(0.03, intensity * 0.15));
        this.playNoiseTick(now, 1200 + intensity * 700, 0.02, vol);
        break;
      }

      case 'target':
        this.playSolenoid(now, 320, 120, 0.07, 0.28);
        this.playTone(now, 'square', 587.33, 880, 0.11, 0.14);
        break;

      case 'target_bank':
        this.playArpeggio(now, [523.25, 659.25, 783.99, 1046.5], 0.055, 'sawtooth', 0.18);
        break;

      case 'spinner':
        this.playNoiseTick(now, 3200, 0.018, 0.15);
        this.playTone(now, 'sine', 920 + Math.random() * 240, 680, 0.035, 0.09);
        break;

      case 'rollover':
        this.playTone(now, 'sine', 784, 1174, 0.1, 0.16);
        break;

      case 'plunger_pull':
        this.playNoiseTick(now, 600, 0.03, 0.08);
        break;

      case 'plunger_release':
        this.playSolenoid(now, 120, 42, 0.12, 0.44);
        this.playTone(now, 'sawtooth', 140, 480 * Math.max(0.5, intensity), 0.22, 0.2);
        break;

      case 'ramp_enter':
        // DeLorean turbine whoosh upward
        this.playTone(now, 'sawtooth', 220, 880, 0.34, 0.22);
        this.playTone(now, 'sine', 440, 1320, 0.34, 0.18);
        break;

      case 'ramp_exit':
        this.playTone(now, 'triangle', 660, 330, 0.14, 0.18);
        this.playSolenoid(now, 130, 60, 0.06, 0.25);
        break;

      case 'delorean_hit':
        // Metallic stainless-steel clang + Flux shimmer
        this.playSolenoid(now, 240, 80, 0.09, 0.38);
        this.playTone(now, 'sine', 880, 1760, 0.2, 0.18);
        this.playTone(now, 'triangle', 440, 880, 0.22, 0.15);
        break;

      case 'delorean_charge':
        this.playArpeggio(now, [440, 554.37, 659.25, 880], 0.06, 'triangle', 0.2);
        break;

      case 'time_travel':
      case 'multiball_start':
        // 1.21 Gigawatt Lightning Boom + Heroic 80s Fanfare!
        this.playNoiseTick(now, 900, 0.45, 0.52);
        this.playSolenoid(now, 140, 28, 0.42, 0.65);
        this.playTone(now, 'sawtooth', 110, 880, 0.45, 0.22);
        this.playArpeggio(now + 0.08, [293.66, 440, 587.33, 739.99, 880, 1174.66], 0.075, 'sawtooth', 0.22);
        break;

      case 'kickback':
        this.playSolenoid(now, 190, 52, 0.14, 0.5);
        this.playTone(now, 'sawtooth', 180, 760, 0.18, 0.22);
        break;

      case 'skill_shot':
        this.playArpeggio(now, [587.33, 739.99, 880, 1174.66], 0.06, 'square', 0.16);
        break;

      case 'drain':
        this.playTone(now, 'sawtooth', 320, 85, 0.45, 0.22);
        this.playTone(now, 'triangle', 220, 60, 0.48, 0.25);
        break;

      case 'tilt':
        this.playTone(now, 'sawtooth', 150, 72, 0.55, 0.34);
        this.playNoiseTick(now, 400, 0.2, 0.3);
        break;
    }
  }

  private playSolenoid(
    time: number,
    startFreq: number,
    endFreq: number,
    duration: number,
    gainVal: number,
  ): void {
    if (!this.ctx || !this.sfxGain) return;
    const osc = this.ctx.createOscillator();
    const env = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(startFreq, time);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), time + duration);

    env.gain.setValueAtTime(gainVal, time);
    env.gain.exponentialRampToValueAtTime(0.001, time + duration);

    osc.connect(env);
    env.connect(this.sfxGain);
    osc.start(time);
    osc.stop(time + duration + 0.01);
  }

  private playTone(
    time: number,
    type: OscillatorType,
    startFreq: number,
    endFreq: number,
    duration: number,
    gainVal: number,
  ): void {
    if (!this.ctx || !this.sfxGain) return;
    const osc = this.ctx.createOscillator();
    const env = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(startFreq, time);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), time + duration);

    env.gain.setValueAtTime(0.001, time);
    env.gain.linearRampToValueAtTime(gainVal, time + 0.01);
    env.gain.exponentialRampToValueAtTime(0.001, time + duration);

    osc.connect(env);
    env.connect(this.sfxGain);
    osc.start(time);
    osc.stop(time + duration + 0.01);
  }

  private playNoiseTick(time: number, filterFreq: number, duration: number, gainVal: number): void {
    if (!this.ctx || !this.sfxGain || !this.noiseBuffer) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(filterFreq, time);
    filter.Q.value = 1.6;

    const env = this.ctx.createGain();
    env.gain.setValueAtTime(gainVal, time);
    env.gain.exponentialRampToValueAtTime(0.001, time + duration);

    src.connect(filter);
    filter.connect(env);
    env.connect(this.sfxGain);
    src.start(time);
    src.stop(time + duration + 0.02);
  }

  private playArpeggio(
    startTime: number,
    notes: number[],
    stepSec: number,
    type: OscillatorType,
    gainVal: number,
  ): void {
    notes.forEach((freq, idx) => {
      this.playTone(startTime + idx * stepSec, type, freq, freq * 1.01, stepSec * 2.2, gainVal);
    });
  }

  public dispose(): void {
    if (this.musicTimer !== null) {
      window.clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
  }
}
