type Cue = 'brilliant' | 'great';

let audioContext: AudioContext | null = null;

/** Short local Web Audio cues; no sound file, network request, or paid service. */
export function playMoveCue(kind: Cue): void {
  if (typeof window === 'undefined') return;
  try {
    const Context = window.AudioContext;
    if (!Context) return;
    audioContext ??= new Context();
    const context = audioContext;
    void context.resume().then(() => {
      const now = context.currentTime;
      const notes = kind === 'brilliant' ? [659.25, 830.61, 987.77] : [587.33, 739.99];
      notes.forEach((frequency, index) => {
        const start = now + index * (kind === 'brilliant' ? 0.075 : 0.09);
        const oscillator = context.createOscillator();
        const overtone = context.createOscillator();
        const gain = context.createGain();
        const volume = kind === 'brilliant' ? 0.075 : 0.045;
        oscillator.type = 'sine';
        oscillator.frequency.setValueAtTime(frequency, start);
        overtone.type = 'triangle';
        overtone.frequency.setValueAtTime(frequency * 2.01, start);
        gain.gain.setValueAtTime(0.0001, start);
        gain.gain.exponentialRampToValueAtTime(volume, start + 0.018);
        gain.gain.exponentialRampToValueAtTime(0.0001, start + (kind === 'brilliant' ? 0.38 : 0.24));
        oscillator.connect(gain);
        overtone.connect(gain);
        gain.connect(context.destination);
        oscillator.start(start);
        overtone.start(start);
        oscillator.stop(start + 0.42);
        overtone.stop(start + 0.42);
      });
    }).catch(() => undefined);
  } catch {
    // Audio is an enhancement; blocked or unavailable audio never interrupts review.
  }
}
