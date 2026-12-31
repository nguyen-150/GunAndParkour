// src/audio/AudioManager.js
// Sound effects synthesized with the Web Audio API, so the game needs no audio files.

/**
 * Each sound is a list of layers played together.
 *   type: 'noise' or an oscillator type ('sine', 'square', 'sawtooth')
 *   from, to: frequency in Hz at the start and end (for noise: cutoff of the low-pass filter)
 *   time: length in s (at most 1, the length of the noise buffer)
 *   gain: peak volume 0..1; delay: s before the layer starts
 */
const SOUNDS = {
  shot: [
    { type: 'noise', from: 3000, to: 200, time: 0.25, gain: 0.8 },
    { type: 'square', from: 160, to: 40, time: 0.15, gain: 0.4 },
  ],
  reload: [
    { type: 'square', from: 900, to: 600, time: 0.04, gain: 0.2 },
    { type: 'square', from: 500, to: 800, time: 0.05, gain: 0.2, delay: 0.09 },
  ],
  hurt: [{ type: 'sawtooth', from: 400, to: 90, time: 0.3, gain: 0.4 }],
  bossHit: [{ type: 'square', from: 220, to: 110, time: 0.08, gain: 0.25 }],
  laser: [
    { type: 'sawtooth', from: 1200, to: 150, time: 0.35, gain: 0.35 },
    { type: 'noise', from: 6000, to: 800, time: 0.2, gain: 0.3 },
  ],
  explosion: [
    { type: 'noise', from: 1500, to: 60, time: 0.7, gain: 1 },
    { type: 'sine', from: 90, to: 30, time: 0.6, gain: 0.7 },
  ],
  thud: [
    { type: 'sine', from: 80, to: 30, time: 0.3, gain: 0.8 },
    { type: 'noise', from: 500, to: 80, time: 0.2, gain: 0.5 },
  ],
};

/**
 * Plays the game's sound effects.
 *
 * Complexity: play() is O(layers of the sound), a small constant. The noise buffer
 * costs O(sampleRate) time and memory, built once on the first sound.
 * Web Audio source nodes can only be started once, so they cannot be pooled.
 */
export class AudioManager {
  /** @param {function(): AudioContext} [createContext] injected so tests can pass a fake one */
  constructor(createContext = () => new AudioContext()) {
    this.createContext = createContext;
    this.context = null; // created on the first sound
    this.master = null; // one volume control for everything
    this.noise = null; // one second of white noise, shared by all noise layers
    this.volume = 0.5;
  }

  /** Create the audio context, the master volume and the noise buffer. */
  init() {
    const context = this.createContext();
    this.context = context;
    this.master = context.createGain();
    this.master.gain.value = this.volume;
    this.master.connect(context.destination);

    this.noise = context.createBuffer(1, context.sampleRate, context.sampleRate);
    const samples = this.noise.getChannelData(0);
    for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
  }

  /**
   * @param {string} name a key of SOUNDS
   * @throws {Error} for an unknown name
   */
  play(name) {
    const layers = SOUNDS[name];
    if (layers === undefined) throw new Error(`AudioManager: unknown sound "${name}"`);
    if (this.context === null) this.init();
    if (this.context.state === 'suspended') this.context.resume();
    for (let i = 0; i < layers.length; i++) this.playLayer(layers[i]);
  }

  /** Build the nodes of one layer: source -> (filter) -> envelope -> master. */
  playLayer(layer) {
    const context = this.context;
    const start = context.currentTime + (layer.delay ?? 0);
    const end = start + layer.time;

    // Envelope: start at full volume and fade out.
    const envelope = context.createGain();
    envelope.gain.setValueAtTime(layer.gain, start);
    envelope.gain.exponentialRampToValueAtTime(0.001, end);
    envelope.connect(this.master);

    let source;
    let frequency;
    if (layer.type === 'noise') {
      source = context.createBufferSource();
      source.buffer = this.noise;
      const filter = context.createBiquadFilter();
      filter.type = 'lowpass';
      frequency = filter.frequency;
      source.connect(filter);
      filter.connect(envelope);
    } else {
      source = context.createOscillator();
      source.type = layer.type;
      frequency = source.frequency;
      source.connect(envelope);
    }
    frequency.setValueAtTime(layer.from, start);
    frequency.exponentialRampToValueAtTime(layer.to, end);

    source.start(start);
    source.stop(end);
  }
}