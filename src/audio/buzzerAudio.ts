/**
 * Lightweight Web Audio synthesizer for Piezo Buzzer components.
 */
class BuzzerAudioEngine {
  private ctx: AudioContext | null = null;
  private osc: OscillatorNode | null = null;
  private gain: GainNode | null = null;
  private currentFreq = 0;

  update(freqHz: number, muted: boolean) {
    const targetFreq = muted || freqHz < 40 ? 0 : freqHz;
    if (targetFreq === 0) {
      if (this.gain && this.ctx) {
        this.gain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.015);
      }
      this.currentFreq = 0;
      return;
    }

    if (typeof window === 'undefined' || typeof AudioContext === 'undefined') return;

    if (!this.ctx) {
      this.ctx = new AudioContext();
      this.osc = this.ctx.createOscillator();
      this.osc.type = 'square';
      this.gain = this.ctx.createGain();
      this.gain.gain.value = 0;
      this.osc.connect(this.gain);
      this.gain.connect(this.ctx.destination);
      this.osc.start();
    }

    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {
        /* Browser autoplay policy blocks resume until user gesture */
      });
    }

    if (this.osc && this.gain) {
      if (Math.abs(targetFreq - this.currentFreq) > 1) {
        this.osc.frequency.setTargetAtTime(targetFreq, this.ctx.currentTime, 0.01);
        this.currentFreq = targetFreq;
      }
      this.gain.gain.setTargetAtTime(0.035, this.ctx.currentTime, 0.01);
    }
  }

  dispose() {
    this.osc?.stop();
    this.ctx?.close().catch(() => {
      /* AudioContext may already be closed */
    });
    this.ctx = null;
    this.osc = null;
    this.gain = null;
    this.currentFreq = 0;
  }
}

export const buzzerAudio = new BuzzerAudioEngine();
