/**
 * All sounds are synthesised with Web Audio, so there are no audio files to load.
 * The AudioContext is created lazily on the first user gesture (browser autoplay rules).
 */
export class Sfx {
  muted = false;
  private ctx: AudioContext | null = null;

  /** Call from a pointer/click handler to unlock audio. */
  unlock(): AudioContext | null {
    if (!this.ctx) {
      try {
        this.ctx = new AudioContext();
      } catch {
        return null;
      }
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
    return this.ctx;
  }

  private get live(): AudioContext | null {
    return this.muted ? null : this.unlock();
  }

  /** Paper rustle: filtered noise with random crackle. */
  crinkle(volume: number): void {
    const ac = this.live;
    if (!ac) return;
    const buffer = ac.createBuffer(1, Math.floor(ac.sampleRate * 0.2), ac.sampleRate);
    const data = buffer.getChannelData(0);
    let crackle = 1;
    for (let i = 0; i < data.length; i++) {
      if (Math.random() < 0.004) crackle = Math.random();
      const t = i / data.length;
      data[i] = (Math.random() * 2 - 1) * (1 - t) * (1 - t) * crackle;
    }
    const src = ac.createBufferSource();
    const filter = ac.createBiquadFilter();
    const gain = ac.createGain();
    src.buffer = buffer;
    filter.type = 'bandpass';
    filter.frequency.value = 2600 + Math.random() * 1200;
    filter.Q.value = 0.6;
    gain.gain.value = volume;
    src.connect(filter).connect(gain).connect(ac.destination);
    src.start();
  }

  private tone(freq: number, dur: number, delay = 0, type: OscillatorType = 'sine', volume = 0.15, glideTo = 0): void {
    const ac = this.live;
    if (!ac) return;
    const t = ac.currentTime + delay;
    const osc = ac.createOscillator();
    const gain = ac.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (glideTo) osc.frequency.exponentialRampToValueAtTime(glideTo, t + dur);
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(volume, t + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(gain).connect(ac.destination);
    osc.start(t);
    osc.stop(t + dur + 0.05);
  }

  /** C major arpeggio for "it's alive!". */
  chime(): void {
    this.tone(523, 0.5, 0, 'triangle', 0.12);
    this.tone(659, 0.5, 0.11, 'triangle', 0.12);
    this.tone(784, 0.7, 0.22, 'triangle', 0.12);
    this.tone(1047, 0.9, 0.33, 'sine', 0.08);
  }

  /** A frog's croak: two quick low chirps sliding down. */
  croak(): void {
    this.tone(220, 0.12, 0, 'square', 0.05, 140);
    this.tone(200, 0.14, 0.14, 'square', 0.05, 120);
  }

  boing(): void {
    this.tone(300, 0.25, 0, 'sine', 0.18, 720);
  }
}

export function haptic(ms: number): void {
  try {
    navigator.vibrate?.(ms);
  } catch {
    /* not supported — ignore */
  }
}
