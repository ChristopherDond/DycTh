/**
 * Lightweight Web Audio synthesizer for Piezo Buzzers, PWM/DAC Speakers,
 * and optional electromechanical relay clicks.
 */
export class BuzzerAudioEngine {
  private ctx: AudioContext | null = null;
  private osc: OscillatorNode | null = null;
  private gain: GainNode | null = null;
  private speakerOsc: OscillatorNode | null = null;
  private speakerFilter: BiquadFilterNode | null = null;
  private speakerGain: GainNode | null = null;
  private currentFreq = 0;
  private currentSpeakerFreq = 0;
  private masterVolume = 0.5;

  setVolume(volume: number) {
    this.masterVolume = Math.max(0, Math.min(1, Number.isFinite(volume) ? volume : 0.5));
  }

  getVolume(): number {
    return this.masterVolume;
  }

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined' || typeof AudioContext === 'undefined') return null;
    if (!this.ctx) {
      this.ctx = new AudioContext();
      this.osc = this.ctx.createOscillator();
      this.osc.type = 'square';
      this.gain = this.ctx.createGain();
      this.gain.gain.value = 0;
      this.osc.connect(this.gain);
      this.gain.connect(this.ctx.destination);
      this.osc.start();

      this.speakerOsc = this.ctx.createOscillator();
      this.speakerOsc.type = 'triangle';
      this.speakerFilter = this.ctx.createBiquadFilter();
      this.speakerFilter.type = 'lowpass';
      this.speakerFilter.frequency.value = 2400;
      this.speakerGain = this.ctx.createGain();
      this.speakerGain.gain.value = 0;
      this.speakerOsc.connect(this.speakerFilter);
      this.speakerFilter.connect(this.speakerGain);
      this.speakerGain.connect(this.ctx.destination);
      this.speakerOsc.start();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {
        /* Browser autoplay policy blocks resume until user gesture */
      });
    }
    return this.ctx;
  }

  update(freqHz: number, muted: boolean, volume = this.masterVolume) {
    this.setVolume(volume);
    const targetFreq = muted || this.masterVolume <= 0.001 || freqHz < 40 ? 0 : Math.min(8000, freqHz);
    if (targetFreq === 0) {
      if (this.gain && this.ctx) {
        this.gain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.015);
      }
      this.currentFreq = 0;
      return;
    }

    const ctx = this.ensureContext();
    if (!ctx || !this.osc || !this.gain) return;

    if (Math.abs(targetFreq - this.currentFreq) > 1) {
      this.osc.frequency.setTargetAtTime(targetFreq, ctx.currentTime, 0.01);
      this.currentFreq = targetFreq;
    }
    this.gain.gain.setTargetAtTime(0.07 * this.masterVolume, ctx.currentTime, 0.01);
  }

  /**
   * Drives a warmer filtered speaker channel from any MCU PWM/DAC output pin.
   */
  updateSpeaker(freqHz: number, duty: number, muted: boolean, volume = this.masterVolume) {
    this.setVolume(volume);
    const safeDuty = Math.max(0, Math.min(1, Number.isFinite(duty) ? duty : 0.5));
    const ampScale = Math.sin(safeDuty * Math.PI); // peaks at 50% duty, silent at 0% or 100% DC
    const targetFreq =
      muted || this.masterVolume <= 0.001 || freqHz < 40 || ampScale < 0.02
        ? 0
        : Math.min(8000, freqHz);

    if (targetFreq === 0) {
      if (this.speakerGain && this.ctx) {
        this.speakerGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.015);
      }
      this.currentSpeakerFreq = 0;
      return;
    }

    const ctx = this.ensureContext();
    if (!ctx || !this.speakerOsc || !this.speakerGain) return;

    if (Math.abs(targetFreq - this.currentSpeakerFreq) > 1) {
      this.speakerOsc.frequency.setTargetAtTime(targetFreq, ctx.currentTime, 0.01);
      this.currentSpeakerFreq = targetFreq;
    }
    this.speakerGain.gain.setTargetAtTime(0.09 * this.masterVolume * ampScale, ctx.currentTime, 0.01);
  }

  /**
   * Synthesizes a short mechanical click impulse when an electromechanical relay toggles.
   */
  playRelayClick(energized: boolean, muted: boolean, volume = this.masterVolume) {
    this.setVolume(volume);
    if (muted || this.masterVolume <= 0.001) return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const clickOsc = ctx.createOscillator();
    const clickGain = ctx.createGain();
    clickOsc.type = 'triangle';
    clickOsc.frequency.setValueAtTime(energized ? 1900 : 1250, now);
    clickOsc.frequency.exponentialRampToValueAtTime(energized ? 420 : 280, now + 0.014);
    clickGain.gain.setValueAtTime(0.14 * this.masterVolume, now);
    clickGain.gain.exponentialRampToValueAtTime(0.0005, now + 0.016);
    clickOsc.connect(clickGain);
    clickGain.connect(ctx.destination);
    clickOsc.start(now);
    clickOsc.stop(now + 0.018);
  }

  dispose() {
    this.osc?.stop();
    this.speakerOsc?.stop();
    this.ctx?.close().catch(() => {
      /* AudioContext may already be closed */
    });
    this.ctx = null;
    this.osc = null;
    this.gain = null;
    this.speakerOsc = null;
    this.speakerFilter = null;
    this.speakerGain = null;
    this.currentFreq = 0;
    this.currentSpeakerFreq = 0;
  }
}

export const buzzerAudio = new BuzzerAudioEngine();
