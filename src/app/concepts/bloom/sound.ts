/** Soft plucks and rain, made in the browser. Nothing is downloaded. */
export function createSound() {
  const audio = new AudioContext();
  void audio.resume();
  const out = audio.createGain();
  out.gain.value = 0.6;
  out.connect(audio.destination);

  // A short echo gives the plucks some air.
  const echo = audio.createDelay();
  echo.delayTime.value = 0.27;
  const feedback = audio.createGain();
  feedback.gain.value = 0.28;
  echo.connect(feedback).connect(echo);
  echo.connect(out);

  const buffer = audio.createBuffer(1, audio.sampleRate * 2, audio.sampleRate);
  const samples = buffer.getChannelData(0);
  for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
  const hiss = audio.createBufferSource();
  hiss.buffer = buffer;
  hiss.loop = true;
  const soften = audio.createBiquadFilter();
  soften.type = "lowpass";
  soften.frequency.value = 1400;
  const rainVolume = audio.createGain();
  rainVolume.gain.value = 0;
  hiss.connect(soften).connect(rainVolume).connect(out);
  hiss.start();

  const pluck = (frequency: number, when: number, loud: number, length: number) => {
    const tone = audio.createOscillator();
    tone.frequency.value = frequency;
    const volume = audio.createGain();
    volume.gain.setValueAtTime(0.0001, when);
    volume.gain.exponentialRampToValueAtTime(loud, when + 0.012);
    volume.gain.exponentialRampToValueAtTime(0.0001, when + length);
    tone.connect(volume);
    volume.connect(out);
    volume.connect(echo);
    tone.start(when);
    tone.stop(when + length + 0.05);
  };

  return {
    /** The higher the price, the higher the note: 0 is the lowest, 1 the highest. */
    note(level: number) {
      const step = Math.round(Math.min(1, Math.max(0, level)) * 14);
      const semitones = [0, 2, 4, 7, 9][step % 5] + 12 * Math.floor(step / 5);
      pluck(220 * 2 ** (semitones / 12), audio.currentTime, 0.1, 0.7);
    },
    chime() {
      [0, 4, 7, 12, 16].forEach((semitones, i) => pluck(523.25 * 2 ** (semitones / 12), audio.currentTime + i * 0.09, 0.12, 1.5));
    },
    rain: (amount: number) => rainVolume.gain.setTargetAtTime(amount * 0.1, audio.currentTime, 0.3),
    close: () => void audio.close(),
  };
}
