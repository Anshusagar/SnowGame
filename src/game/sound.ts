// Playful 100% procedural Web Audio sound synthesizer for Pinecrest Plow

const PENTATONIC_HZ = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5, 1174.66, 1318.51];

export class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private engineOsc: OscillatorNode | null = null;
  private engineSubOsc: OscillatorNode | null = null;
  private engineGain: GainNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;

  private scrapeSource: AudioBufferSourceNode | null = null;
  private scrapeFilter: BiquadFilterNode | null = null;
  private scrapeGain: GainNode | null = null;

  private driftSource: AudioBufferSourceNode | null = null;
  private driftFilter: BiquadFilterNode | null = null;
  private driftGain: GainNode | null = null;

  private muted = false;
  private unlocked = false;
  private lastComboBlipTime = 0;
  private lastCoinTime = 0;

  public isMuted(): boolean {
    return this.muted;
  }

  public setMuted(mute: boolean): void {
    this.muted = mute;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(mute ? 0 : 0.42, this.ctx.currentTime, 0.03);
    }
  }

  public toggleMute(): boolean {
    this.setMuted(!this.muted);
    return this.muted;
  }

  public unlock(): void {
    if (this.unlocked && this.ctx) {
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      return;
    }

    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    try {
      const ctx = new AudioCtx();
      this.ctx = ctx;

      const master = ctx.createGain();
      master.gain.value = this.muted ? 0 : 0.42;
      master.connect(ctx.destination);
      this.masterGain = master;

      // Continuous cozy diesel/V8 engine purr
      const engineFilter = ctx.createBiquadFilter();
      engineFilter.type = 'lowpass';
      engineFilter.frequency.value = 180;
      engineFilter.Q.value = 2.0;

      const engineGain = ctx.createGain();
      engineGain.gain.value = 0.0;

      const engineOsc = ctx.createOscillator();
      engineOsc.type = 'sawtooth';
      engineOsc.frequency.value = 54;

      const engineSub = ctx.createOscillator();
      engineSub.type = 'triangle';
      engineSub.frequency.value = 27;

      engineOsc.connect(engineFilter);
      engineSub.connect(engineFilter);
      engineFilter.connect(engineGain);
      engineGain.connect(master);

      engineOsc.start();
      engineSub.start();

      this.engineOsc = engineOsc;
      this.engineSubOsc = engineSub;
      this.engineFilter = engineFilter;
      this.engineGain = engineGain;

      // Procedural noise buffer for crisp snow scraping & drift swoosh
      const sampleRate = ctx.sampleRate;
      const noiseBuf = ctx.createBuffer(1, sampleRate * 2, sampleRate);
      const data = noiseBuf.getChannelData(0);
      let b0 = 0;
      let b1 = 0;
      let b2 = 0;
      for (let i = 0; i < data.length; i++) {
        const white = Math.random() * 2 - 1;
        b0 = 0.997 * b0 + white * 0.029;
        b1 = 0.985 * b1 + white * 0.032;
        b2 = 0.95 * b2 + white * 0.048;
        data[i] = (b0 + b1 + b2 + white * 0.18) * 1.4;
      }

      // Snow scrape loop
      const scrapeSrc = ctx.createBufferSource();
      scrapeSrc.buffer = noiseBuf;
      scrapeSrc.loop = true;
      const scrapeFilter = ctx.createBiquadFilter();
      scrapeFilter.type = 'bandpass';
      scrapeFilter.frequency.value = 950;
      scrapeFilter.Q.value = 1.2;
      const scrapeGain = ctx.createGain();
      scrapeGain.gain.value = 0;
      scrapeSrc.connect(scrapeFilter);
      scrapeFilter.connect(scrapeGain);
      scrapeGain.connect(master);
      scrapeSrc.start();

      this.scrapeSource = scrapeSrc;
      this.scrapeFilter = scrapeFilter;
      this.scrapeGain = scrapeGain;

      // Drift snowy swoosh loop
      const driftSrc = ctx.createBufferSource();
      driftSrc.buffer = noiseBuf;
      driftSrc.loop = true;
      const driftFilter = ctx.createBiquadFilter();
      driftFilter.type = 'highpass';
      driftFilter.frequency.value = 1400;
      const driftGain = ctx.createGain();
      driftGain.gain.value = 0;
      driftSrc.connect(driftFilter);
      driftFilter.connect(driftGain);
      driftGain.connect(master);
      driftSrc.start();

      this.driftSource = driftSrc;
      this.driftFilter = driftFilter;
      this.driftGain = driftGain;

      this.unlocked = true;
    } catch {
      // AudioContext blocked or unsupported
    }
  }

  public updateContinuous(params: {
    active: boolean;
    speedRatio: number;
    plowingIntensity: number;
    driftingIntensity: number;
    boosting: boolean;
  }): void {
    if (!this.ctx || !this.unlocked || !this.engineGain || !this.engineOsc || !this.engineSubOsc || !this.engineFilter) {
      return;
    }
    const now = this.ctx.currentTime;
    if (!params.active) {
      this.engineGain.gain.setTargetAtTime(0, now, 0.08);
      this.scrapeGain?.gain.setTargetAtTime(0, now, 0.06);
      this.driftGain?.gain.setTargetAtTime(0, now, 0.06);
      return;
    }

    const spd = Math.min(1.4, Math.max(0, params.speedRatio));
    const boostPitch = params.boosting ? 24 : 0;
    const baseFreq = 48 + spd * 58 + boostPitch;
    this.engineOsc.frequency.setTargetAtTime(baseFreq, now, 0.05);
    this.engineSubOsc.frequency.setTargetAtTime(baseFreq * 0.5, now, 0.05);
    this.engineFilter.frequency.setTargetAtTime(160 + spd * 260 + (params.boosting ? 220 : 0), now, 0.06);
    this.engineGain.gain.setTargetAtTime(0.09 + spd * 0.07 + (params.boosting ? 0.04 : 0), now, 0.06);

    if (this.scrapeGain && this.scrapeFilter) {
      const plowVol = Math.min(0.28, params.plowingIntensity * 0.25);
      this.scrapeGain.gain.setTargetAtTime(plowVol, now, 0.04);
      this.scrapeFilter.frequency.setTargetAtTime(750 + spd * 700, now, 0.05);
    }

    if (this.driftGain && this.driftFilter) {
      const driftVol = Math.min(0.22, params.driftingIntensity * 0.2);
      this.driftGain.gain.setTargetAtTime(driftVol, now, 0.04);
      this.driftFilter.frequency.setTargetAtTime(1250 + params.driftingIntensity * 900, now, 0.05);
    }
  }

  public playCoinBlip(comboIndex: number): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    if (now - this.lastCoinTime < 0.065) return;
    this.lastCoinTime = now;

    const note = PENTATONIC_HZ[Math.min(PENTATONIC_HZ.length - 1, Math.max(0, comboIndex))];
    this.playTone(note, 'triangle', 0.11, 0.13, now, note * 1.015);
  }

  public playDriftStep(step: number): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    if (now - this.lastComboBlipTime < 0.14) return;
    this.lastComboBlipTime = now;

    const idx = Math.min(PENTATONIC_HZ.length - 1, Math.max(0, step));
    const freq = PENTATONIC_HZ[idx];
    this.playTone(freq, 'sine', 0.18, 0.18, now, freq * 1.04);
    this.playTone(freq * 1.5, 'triangle', 0.12, 0.07, now + 0.02);
  }

  public playComboBank(multiplier: number): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const chord = multiplier >= 4
      ? [523.25, 659.25, 783.99, 1046.5, 1318.51]
      : [523.25, 659.25, 783.99, 1046.5];
    chord.forEach((hz, i) => {
      this.playTone(hz, 'triangle', 0.24, 0.15, now + i * 0.055);
    });
  }

  public playSnowdriftPop(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    this.playTone(260, 'sine', 0.14, 0.18, now, 520);
    this.playTone(784, 'triangle', 0.16, 0.11, now + 0.04, 1046);
  }

  public playSnowmanBoing(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(190, now);
    osc.frequency.exponentialRampToValueAtTime(480, now + 0.09);
    osc.frequency.exponentialRampToValueAtTime(240, now + 0.22);
    osc.frequency.exponentialRampToValueAtTime(360, now + 0.3);

    gain.gain.setValueAtTime(0.24, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.34);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.35);
  }

  public playBumpThud(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    this.playTone(115, 'triangle', 0.16, 0.26, now, 46);
  }

  public playDrivewayClear(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    [587.33, 739.99, 880.0, 1174.66].forEach((hz, i) => {
      this.playTone(hz, 'sine', 0.28, 0.16, now + i * 0.065);
    });
  }

  public playHorn(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    // Playful vintage two-tone alpine truck honk-honk!
    const playBlast = (start: number, dur: number) => {
      this.playTone(311.13, 'sawtooth', dur, 0.12, start);
      this.playTone(392.0, 'sawtooth', dur, 0.11, start);
    };
    playBlast(now, 0.11);
    playBlast(now + 0.15, 0.19);
  }

  public playBoostBurst(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    this.playTone(160, 'sawtooth', 0.22, 0.14, now, 320);
  }

  public playUpgradeBuy(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    this.playTone(659.25, 'triangle', 0.12, 0.18, now);
    this.playTone(880.0, 'triangle', 0.14, 0.18, now + 0.07);
    this.playTone(1318.51, 'sine', 0.28, 0.2, now + 0.14);
  }

  public playShiftVictory(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const melody = [523.25, 659.25, 783.99, 1046.5, 987.77, 1046.5, 1318.51];
    const times = [0, 0.09, 0.18, 0.28, 0.4, 0.5, 0.62];
    melody.forEach((hz, i) => {
      this.playTone(hz, 'triangle', 0.32, 0.18, now + times[i]);
    });
  }

  public playUiClick(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    this.playTone(620, 'sine', 0.06, 0.1, this.ctx.currentTime, 740);
  }

  private playTone(
    freq: number,
    type: OscillatorType,
    duration: number,
    volume: number,
    startTime: number,
    endFreq?: number
  ): void {
    if (!this.ctx || !this.masterGain) return;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, startTime);
    if (endFreq !== undefined) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), startTime + duration);
    }

    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.linearRampToValueAtTime(volume, startTime + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(startTime);
    osc.stop(startTime + duration + 0.02);
  }

  public dispose(): void {
    try {
      this.engineOsc?.stop();
      this.engineSubOsc?.stop();
      this.scrapeSource?.stop();
      this.driftSource?.stop();
      void this.ctx?.close();
    } catch {
      // Ignore cleanup errors
    }
    this.ctx = null;
    this.unlocked = false;
  }
}
