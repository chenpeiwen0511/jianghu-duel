export function createAudio() {
  let context = null;
  let muted = false;

  function getContext() {
    if (!context && typeof window.AudioContext === 'function') context = new window.AudioContext();
    return context;
  }

  function tone(frequency, duration, waveform = 'sine', volume = 0.055, delay = 0, endFrequency = frequency) {
    const audio = getContext();
    if (!audio || muted) return;
    const start = audio.currentTime + delay;
    const oscillator = audio.createOscillator();
    const gain = audio.createGain();
    oscillator.type = waveform;
    oscillator.frequency.setValueAtTime(frequency, start);
    oscillator.frequency.exponentialRampToValueAtTime(Math.max(20, endFrequency), start + duration);
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(volume, start + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    oscillator.connect(gain);
    gain.connect(audio.destination);
    oscillator.start(start);
    oscillator.stop(start + duration + 0.02);
  }

  function noise(duration, volume = 0.035, frequency = 900) {
    const audio = getContext();
    if (!audio || muted) return;
    const length = Math.max(1, Math.floor(audio.sampleRate * duration));
    const buffer = audio.createBuffer(1, length, audio.sampleRate);
    const channel = buffer.getChannelData(0);
    for (let index = 0; index < length; index += 1) {
      channel[index] = (Math.random() * 2 - 1) * (1 - index / length);
    }
    const source = audio.createBufferSource();
    const filter = audio.createBiquadFilter();
    const gain = audio.createGain();
    filter.type = 'lowpass';
    filter.frequency.value = frequency;
    gain.gain.value = volume;
    source.buffer = buffer;
    source.connect(filter);
    filter.connect(gain);
    gain.connect(audio.destination);
    source.start();
  }

  function play(kind) {
    if (muted || typeof window.AudioContext !== 'function') return;
    const audio = getContext();
    if (audio.state === 'suspended') void audio.resume();
    if (kind === 'draw') tone(740, 0.09, 'sine', 0.025, 0, 980);
    if (kind === 'play') {
      tone(280, 0.12, 'triangle', 0.045, 0, 440);
      tone(560, 0.09, 'sine', 0.025, 0.035, 430);
    }
    if (kind === 'attack') {
      tone(190, 0.16, 'sawtooth', 0.05, 0, 72);
      noise(0.12, 0.035, 1700);
    }
    if (kind === 'damage') {
      tone(125, 0.16, 'square', 0.035, 0, 58);
      noise(0.1, 0.045, 720);
    }
    if (kind === 'death') {
      tone(240, 0.32, 'triangle', 0.035, 0, 52);
      noise(0.24, 0.04, 470);
    }
    if (kind === 'combo') {
      tone(350, 0.12, 'triangle', 0.04, 0, 490);
      tone(520, 0.16, 'sine', 0.035, 0.1, 730);
    }
    if (kind === 'ultimate') {
      tone(150, 0.52, 'sawtooth', 0.05, 0, 55);
      tone(440, 0.36, 'triangle', 0.04, 0.06, 880);
      tone(660, 0.52, 'sine', 0.035, 0.19, 1100);
      noise(0.34, 0.04, 1400);
    }
    if (kind === 'victory') {
      [392, 523, 659, 784].forEach((note, index) => tone(note, 0.42, 'sine', 0.045, index * 0.13, note * 1.12));
    }
    if (kind === 'defeat') {
      [392, 330, 262, 196].forEach((note, index) => tone(note, 0.48, 'triangle', 0.045, index * 0.16, note * 0.78));
    }
  }

  return {
    play,
    setMuted(value) {
      muted = Boolean(value);
    },
    isMuted() {
      return muted;
    },
  };
}
