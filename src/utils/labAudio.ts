/**
 * Procedural Web Audio API sound effects synthesizer for the Virtual Physics & Chemistry Lab.
 * Generates subtle, authentic laboratory cues (burette drops, magnetic stirrer hum,
 * hydrogen gas effervescence, stopwatch chime, and corridor door latch) with zero audio assets.
 */
class LabAudioEngine {
  private ctx: AudioContext | null = null;
  private enabled = false;
  private stirrerOsc: OscillatorNode | null = null;
  private stirrerGain: GainNode | null = null;
  private fizzTimer: number | null = null;
  private fizzIntensity = 0;

  constructor() {
    if (typeof window !== 'undefined') {
      try {
        this.enabled = window.localStorage.getItem('zlab_sound_enabled') === '1';
      } catch {
        this.enabled = false;
      }
    }
  }

  private ensureContext(): AudioContext | null {
    if (!this.enabled || typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtor) return null;
      this.ctx = new AudioCtor();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  isEnabled(): boolean {
    return this.enabled;
  }

  setEnabled(next: boolean): void {
    this.enabled = next;
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.setItem('zlab_sound_enabled', next ? '1' : '0');
      } catch {
        // ignore storage restrictions
      }
    }
    if (!next) {
      this.stopLoops();
    } else {
      this.ensureContext();
    }
  }

  stopLoops(): void {
    if (this.stirrerGain && this.ctx) {
      try {
        this.stirrerGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.04);
      } catch {
        // ignore
      }
    }
    if (this.fizzTimer !== null && typeof window !== 'undefined') {
      window.clearInterval(this.fizzTimer);
      this.fizzTimer = null;
    }
  }

  /** Liquid droplet plink for burette/pipette drops. */
  playDropClick(pitchScale = 1): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    const base = 780 * pitchScale;
    osc.frequency.setValueAtTime(base, now);
    osc.frequency.exponentialRampToValueAtTime(base * 1.48, now + 0.045);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.exponentialRampToValueAtTime(0.075, now + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0005, now + 0.07);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.075);
  }

  /** Crisp digital stopwatch chime when recording equivalence or finishing a run. */
  playStopwatchBeep(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    [0, 0.09].forEach((offset, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(idx === 0 ? 1560 : 2080, now + offset);
      gain.gain.setValueAtTime(0.001, now + offset);
      gain.gain.exponentialRampToValueAtTime(0.06, now + offset + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0005, now + offset + 0.08);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + offset);
      osc.stop(now + offset + 0.085);
    });
  }

  /** Tactile micro-click for electronic balance buttons (TARE / Mg strip placement). */
  playBalanceBeep(high = true): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(high ? 1320 : 880, now);
    gain.gain.setValueAtTime(0.04, now);
    gain.gain.exponentialRampToValueAtTime(0.0005, now + 0.055);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.06);
  }

  /** Gentle mechanical door latch + soft wooden swing when entering a corridor lab room. */
  playDoorOpenSound(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    // Soft wooden latch click
    const latchOsc = ctx.createOscillator();
    const latchGain = ctx.createGain();
    latchOsc.type = 'triangle';
    latchOsc.frequency.setValueAtTime(210, now);
    latchOsc.frequency.exponentialRampToValueAtTime(85, now + 0.08);
    latchGain.gain.setValueAtTime(0.09, now);
    latchGain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
    latchOsc.connect(latchGain);
    latchGain.connect(ctx.destination);
    latchOsc.start(now);
    latchOsc.stop(now + 0.095);

    // Subtle filtered air sweep
    const sweepOsc = ctx.createOscillator();
    const sweepGain = ctx.createGain();
    sweepOsc.type = 'sine';
    sweepOsc.frequency.setValueAtTime(140, now + 0.06);
    sweepOsc.frequency.exponentialRampToValueAtTime(260, now + 0.34);
    sweepGain.gain.setValueAtTime(0.001, now + 0.06);
    sweepGain.gain.linearRampToValueAtTime(0.035, now + 0.16);
    sweepGain.gain.exponentialRampToValueAtTime(0.0005, now + 0.38);
    sweepOsc.connect(sweepGain);
    sweepGain.connect(ctx.destination);
    sweepOsc.start(now + 0.06);
    sweepOsc.stop(now + 0.4);
  }

  /** Subtle filtered low magnetic stirrer motor hum. */
  setStirrerHum(active: boolean, speed = 1): void {
    if (!this.enabled || !active) {
      if (this.stirrerGain && this.ctx) {
        try {
          this.stirrerGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.05);
        } catch {
          // ignore
        }
      }
      return;
    }
    const ctx = this.ensureContext();
    if (!ctx) return;

    if (!this.stirrerOsc || !this.stirrerGain) {
      const osc = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.value = 58;
      filter.type = 'lowpass';
      filter.frequency.value = 140;
      gain.gain.value = 0;
      osc.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      this.stirrerOsc = osc;
      this.stirrerGain = gain;
    }

    const targetFreq = 52 + Math.min(35, speed * 12);
    this.stirrerOsc.frequency.setTargetAtTime(targetFreq, ctx.currentTime, 0.08);
    this.stirrerGain.gain.setTargetAtTime(0.018, ctx.currentTime, 0.08);
  }

  /** Stochastic soft bubble effervescence for H2 evolution in pressure / gas-volume experiments. */
  setFizzBubbles(active: boolean, intensity = 0.5): void {
    this.fizzIntensity = Math.max(0, Math.min(1, intensity));
    if (!this.enabled || !active || this.fizzIntensity < 0.05) {
      if (this.fizzTimer !== null && typeof window !== 'undefined') {
        window.clearInterval(this.fizzTimer);
        this.fizzTimer = null;
      }
      return;
    }
    if (this.fizzTimer !== null || typeof window === 'undefined') return;

    this.fizzTimer = window.setInterval(() => {
      if (!this.enabled || this.fizzIntensity < 0.05) return;
      if (Math.random() > 0.25 + this.fizzIntensity * 0.65) return;
      const ctx = this.ensureContext();
      if (!ctx) return;
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      const f = 950 + Math.random() * 1100;
      osc.frequency.setValueAtTime(f, now);
      osc.frequency.exponentialRampToValueAtTime(f * 1.45, now + 0.028);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.exponentialRampToValueAtTime(0.018 * this.fizzIntensity, now + 0.006);
      gain.gain.exponentialRampToValueAtTime(0.0005, now + 0.032);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.036);
    }, 95);
  }
}

export const labAudio = new LabAudioEngine();
