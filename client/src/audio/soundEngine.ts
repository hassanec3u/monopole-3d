class SoundEngine {
  private ctx: AudioContext | null = null;
  private muted = false;

  private ensureContext(): AudioContext | null {
    if (this.muted || typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  setMuted(m: boolean): void {
    this.muted = m;
  }

  isMuted(): boolean {
    return this.muted;
  }

  private tone(
    freq: number,
    duration: number,
    type: OscillatorType = 'sine',
    gainPeak = 0.12,
    delay = 0,
    endFreq?: number,
  ): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq !== undefined) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + duration);
    }
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(gainPeak, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  playDiceRoll(): void {
    const hits = [0, 0.09, 0.17, 0.27, 0.38, 0.52, 0.68];
    hits.forEach((t, i) => {
      const base = 240 + Math.random() * 180 + i * 18;
      this.tone(base, 0.055, 'triangle', 0.11 - i * 0.009, t, base * 0.65);
      this.tone(base * 2.1, 0.03, 'square', 0.025, t, base);
    });
  }

  playHop(stepIndex = 0): void {
    const freq = 340 + (stepIndex % 6) * 28;
    this.tone(freq, 0.075, 'triangle', 0.09, 0, freq * 1.25);
  }

  playBuy(): void {
    this.tone(523.25, 0.18, 'triangle', 0.13, 0);
    this.tone(659.25, 0.2, 'triangle', 0.13, 0.08);
    this.tone(783.99, 0.28, 'triangle', 0.14, 0.16);
    this.tone(1046.5, 0.35, 'sine', 0.1, 0.24);
  }

  playMoney(): void {
    this.tone(880, 0.12, 'sine', 0.1, 0);
    this.tone(1318.5, 0.22, 'sine', 0.12, 0.08);
  }

  playRent(): void {
    this.tone(440, 0.16, 'sawtooth', 0.06, 0, 392);
    this.tone(349.23, 0.26, 'sawtooth', 0.06, 0.14, 293.66);
  }

  playCard(): void {
    this.tone(260, 0.12, 'sine', 0.09, 0, 620);
    this.tone(540, 0.14, 'triangle', 0.07, 0.08, 720);
  }

  playJail(): void {
    this.tone(160, 0.28, 'sawtooth', 0.1, 0, 90);
    this.tone(120, 0.35, 'square', 0.07, 0.12, 72);
  }

  playAuctionBid(): void {
    this.tone(220, 0.09, 'triangle', 0.14, 0, 140);
    this.tone(680, 0.12, 'sine', 0.07, 0.04);
  }

  playTurn(): void {
    this.tone(587.33, 0.15, 'sine', 0.08, 0);
    this.tone(880, 0.22, 'sine', 0.09, 0.1);
  }

  playVictory(): void {
    const notes = [523.25, 659.25, 783.99, 1046.5, 783.99, 1046.5];
    const times = [0, 0.12, 0.24, 0.36, 0.52, 0.64];
    notes.forEach((n, i) => this.tone(n, 0.35, 'triangle', 0.14, times[i]));
  }
}

export const soundEngine = new SoundEngine();
