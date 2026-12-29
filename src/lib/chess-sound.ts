export type MoveCue = 'move' | 'brilliant' | 'great' | 'blunder' | 'capture' | 'castle' | 'check' | 'mate';

let audioContext: AudioContext | null = null;
let soundLimiter: DynamicsCompressorNode | null = null;

/** Short original local Web Audio cues. No sound file, network request, or paid service. */
export function playMoveCue(kind: MoveCue): void {
  if (typeof window === 'undefined') return;
  try {
    const Context = window.AudioContext;
    if (!Context) return;
    audioContext ??= new Context();
    const context = audioContext;
    if (!soundLimiter) {
      soundLimiter = context.createDynamicsCompressor();
      soundLimiter.threshold.setValueAtTime(-3, context.currentTime);
      soundLimiter.knee.setValueAtTime(3, context.currentTime);
      soundLimiter.ratio.setValueAtTime(7, context.currentTime);
      soundLimiter.attack.setValueAtTime(0.003, context.currentTime);
      soundLimiter.release.setValueAtTime(0.12, context.currentTime);
      soundLimiter.connect(context.destination);
    }
    void context.resume().then(() => {
      const now = context.currentTime;
      const patterns: Record<MoveCue, { notes: number[]; wave: OscillatorType; volume: number; gap: number; length: number }> = {
        move: { notes: [470], wave: 'triangle', volume: 0.135, gap: 0.06, length: 0.075 },
        brilliant: { notes: [659.25, 830.61, 987.77], wave: 'sine', volume: 0.195, gap: 0.075, length: 0.3 },
        great: { notes: [587.33, 739.99], wave: 'sine', volume: 0.15, gap: 0.085, length: 0.2 },
        blunder: { notes: [210, 145], wave: 'sawtooth', volume: 0.135, gap: 0.085, length: 0.16 },
        capture: { notes: [620, 420], wave: 'triangle', volume: 0.15, gap: 0.04, length: 0.11 },
        castle: { notes: [390, 520], wave: 'sine', volume: 0.135, gap: 0.075, length: 0.14 },
        check: { notes: [740, 930], wave: 'square', volume: 0.0825, gap: 0.07, length: 0.11 },
        mate: { notes: [523.25, 659.25, 783.99, 1046.5], wave: 'sine', volume: 0.18, gap: 0.075, length: 0.36 },
      };
      const pattern = patterns[kind];
      pattern.notes.forEach((frequency, index) => {
        const start = now + index * pattern.gap;
        const oscillator = context.createOscillator();
        const gain = context.createGain();
        oscillator.type = pattern.wave;
        oscillator.frequency.setValueAtTime(frequency, start);
        gain.gain.setValueAtTime(0.0001, start);
        gain.gain.exponentialRampToValueAtTime(Math.min(0.95, pattern.volume * 2.9), start + 0.012);
        gain.gain.exponentialRampToValueAtTime(0.0001, start + pattern.length);
        oscillator.connect(gain);
        gain.connect(soundLimiter!);
        oscillator.start(start);
        oscillator.stop(start + pattern.length + 0.01);
      });
    }).catch(() => undefined);
  } catch {
    // Audio is an enhancement; blocked or unavailable audio never interrupts review.
  }
}
