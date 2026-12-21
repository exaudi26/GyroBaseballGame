import { OUTCOME } from './config.js';

const SILENCE = 0.0001;

const MIX = Object.freeze({
  master: 0.9,
  murmur: 0.3,
  reverbSeconds: 2.2,
  reverbDecay: 3,
  clapsPerSecond: 40,
});

const CHEER_FORMANTS = Object.freeze([
  { frequency: 650, q: 1.6, level: 1 },
  { frequency: 1250, q: 2, level: 0.8 },
  { frequency: 2900, q: 1.5, level: 0.5 },
]);

const GROAN_FORMANTS = Object.freeze([
  { frequency: 420, q: 2, level: 1 },
  { frequency: 800, q: 2.5, level: 0.6 },
]);

/** C major arpeggio played on a home run. */
const FANFARE = Object.freeze({
  notes: Object.freeze([523.25, 659.25, 783.99, 1046.5]),
  starts: Object.freeze([0, 0.16, 0.32, 0.5]),
  durations: Object.freeze([0.14, 0.14, 0.16, 1.0]),
  delay: 0.25,
});

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

/**
 * Procedural sound effects (no audio assets). Browsers only allow audio after
 * a user gesture, so call `unlock()` from a click or key handler.
 *
 * Everything is routed through a shared compressor, and most sounds also feed
 * a reverb so they feel like they happen inside a stadium.
 */
export class SoundBank {
  #context = null;
  #whiteNoise = null;
  #pinkNoise = null;
  #dryBus = null;
  #reverbBus = null;
  #murmur = null;

  unlock() {
    if (!this.#context) {
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      if (!AudioContextClass) return;

      this.#context = new AudioContextClass();
      this.#whiteNoise = this.#createWhiteNoise(1);
      this.#pinkNoise = this.#createPinkNoise(4);
      this.#buildBuses();
      this.#startCrowdMurmur();
    }
    if (this.#context.state === 'suspended') this.#context.resume();
  }

  playPitch() {
    this.#burst({ filter: 'bandpass', from: 900, to: 250, q: 0.8, duration: 0.28, volume: 0.28, attack: 0.02 });
    this.#tone({ type: 'sine', from: 150, to: 45, duration: 0.22, volume: 0.5 });
    this.#tone({ type: 'triangle', from: 420, to: 180, duration: 0.06, volume: 0.18 });
  }

  /** @param {number} peak Swing intensity reported by the phone. */
  playSwing(peak) {
    const volume = clamp(peak / 80, 0.15, 0.55);
    this.#burst({
      filter: 'bandpass', from: 250, to: 1800, q: 1.2, duration: 0.3, volume, attack: 0.09, reverb: 0.15,
    });
    this.#burst({
      filter: 'highpass', from: 3000, to: 1500, duration: 0.18, volume: volume * 0.35, attack: 0.07,
    });
  }

  /** @param {number} quality Contact quality from 0 (barely touched) to 1 (sweet spot). */
  playHit(quality) {
    // Sharp crack, wooden body, low thump, and a faint ring on solid contact.
    this.#burst({ filter: 'highpass', from: 2500, to: 1200, duration: 0.05, volume: 0.5 + quality * 0.4, reverb: 0.3 });
    this.#tone({ type: 'triangle', from: 900, to: 300, duration: 0.08, volume: 0.35 + quality * 0.25 });
    this.#tone({ type: 'sine', from: 180, to: 55, duration: 0.18, volume: 0.4 + quality * 0.4 });
    if (quality > 0.7) {
      this.#tone({ type: 'sine', from: 2100, to: 1900, duration: 0.25, volume: 0.08, reverb: 0.5 });
    }
  }

  /** Plays the crowd and stadium response to the result of a play. */
  playOutcome(outcome) {
    if (!this.#context) return;

    switch (outcome) {
      case OUTCOME.HOME_RUN:
        this.#fanfare();
        this.#cheer(1, 4);
        this.#applause({ duration: 4, volume: 0.35 });
        this.#swellMurmur(2, 4);
        break;
      case OUTCOME.HIT:
        this.#cheer(0.6, 2.4);
        this.#applause({ duration: 2, volume: 0.2 });
        this.#swellMurmur(1, 2);
        break;
      case OUTCOME.FOUL:
        this.#groan(0.5, 1.4);
        break;
      case OUTCOME.MISS:
        this.#groan(0.7, 1.6);
        break;
      case OUTCOME.STRIKE:
        this.#catchPop();
        this.#swellMurmur(0.4, 0.5);
        break;
      case OUTCOME.BALL:
        this.#catchPop();
        break;
    }
  }

  // Setup

  #createWhiteNoise(seconds) {
    const length = Math.floor(this.#context.sampleRate * seconds);
    const buffer = this.#context.createBuffer(1, length, this.#context.sampleRate);
    const samples = buffer.getChannelData(0);
    for (let i = 0; i < length; i += 1) samples[i] = Math.random() * 2 - 1;
    return buffer;
  }

  /** Pink noise (Paul Kellet's filter) sounds far more like a crowd than white noise. */
  #createPinkNoise(seconds) {
    const length = Math.floor(this.#context.sampleRate * seconds);
    const buffer = this.#context.createBuffer(1, length, this.#context.sampleRate);
    const samples = buffer.getChannelData(0);
    const b = new Float32Array(7);

    for (let i = 0; i < length; i += 1) {
      const white = Math.random() * 2 - 1;
      b[0] = 0.99886 * b[0] + white * 0.0555179;
      b[1] = 0.99332 * b[1] + white * 0.0750759;
      b[2] = 0.969 * b[2] + white * 0.153852;
      b[3] = 0.8665 * b[3] + white * 0.3104856;
      b[4] = 0.55 * b[4] + white * 0.5329522;
      b[5] = -0.7616 * b[5] - white * 0.016898;
      samples[i] = (b[0] + b[1] + b[2] + b[3] + b[4] + b[5] + b[6] + white * 0.5362) * 0.11;
      b[6] = white * 0.115926;
    }
    return buffer;
  }

  #createImpulse() {
    const rate = this.#context.sampleRate;
    const length = Math.floor(rate * MIX.reverbSeconds);
    const impulse = this.#context.createBuffer(2, length, rate);

    for (let channel = 0; channel < impulse.numberOfChannels; channel += 1) {
      const samples = impulse.getChannelData(channel);
      for (let i = 0; i < length; i += 1) {
        samples[i] = (Math.random() * 2 - 1) * (1 - i / length) ** MIX.reverbDecay;
      }
    }
    return impulse;
  }

  #buildBuses() {
    const context = this.#context;

    const compressor = context.createDynamicsCompressor();
    compressor.threshold.value = -14;
    compressor.knee.value = 20;
    compressor.ratio.value = 6;
    compressor.attack.value = 0.003;
    compressor.release.value = 0.25;

    const master = context.createGain();
    master.gain.value = MIX.master;

    const convolver = context.createConvolver();
    convolver.buffer = this.#createImpulse();

    this.#dryBus = context.createGain();
    this.#reverbBus = context.createGain();

    this.#dryBus.connect(compressor);
    this.#reverbBus.connect(convolver).connect(compressor);
    compressor.connect(master).connect(context.destination);
  }

  #startCrowdMurmur() {
    const context = this.#context;

    const source = context.createBufferSource();
    source.buffer = this.#pinkNoise;
    source.loop = true;

    const band = context.createBiquadFilter();
    band.type = 'bandpass';
    band.frequency.value = 700;
    band.Q.value = 0.5;

    const gain = context.createGain();
    gain.gain.value = MIX.murmur;

    // A slow swell keeps the background from sounding like a steady hiss.
    const lfo = context.createOscillator();
    lfo.frequency.value = 0.15;
    const lfoDepth = context.createGain();
    lfoDepth.gain.value = MIX.murmur * 0.35;
    lfo.connect(lfoDepth).connect(gain.gain);

    source.connect(band).connect(gain);
    this.#route(gain, null, 0.35);

    source.start();
    lfo.start();
    this.#murmur = gain;
  }

  // Routing and primitives

  #route(node, destination, reverb) {
    if (destination) {
      node.connect(destination);
      return;
    }

    node.connect(this.#dryBus);
    if (reverb > 0) {
      const send = this.#context.createGain();
      send.gain.value = reverb;
      node.connect(send).connect(this.#reverbBus);
    }
  }

  #envelope(volume, duration, attack, start) {
    const gain = this.#context.createGain();
    gain.gain.setValueAtTime(SILENCE, start);
    gain.gain.exponentialRampToValueAtTime(Math.max(volume, SILENCE * 2), start + attack);
    gain.gain.exponentialRampToValueAtTime(SILENCE, start + duration);
    return gain;
  }

  #tone({ type, from, to, duration, volume, attack = 0.004, at, reverb = 0.2 }) {
    if (!this.#context) return;

    const start = at ?? this.#context.currentTime;
    const oscillator = this.#context.createOscillator();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(from, start);
    oscillator.frequency.exponentialRampToValueAtTime(to, start + duration);

    const gain = this.#envelope(volume, duration, attack, start);
    oscillator.connect(gain);
    this.#route(gain, null, reverb);

    oscillator.start(start);
    oscillator.stop(start + duration);
  }

  #burst({
    filter,
    from,
    to = from,
    q = 1,
    duration,
    volume,
    attack = 0.004,
    at,
    reverb = 0.2,
    destination = null,
  }) {
    if (!this.#context) return;

    const start = at ?? this.#context.currentTime;
    const source = this.#context.createBufferSource();
    source.buffer = this.#whiteNoise;

    const biquad = this.#context.createBiquadFilter();
    biquad.type = filter;
    biquad.Q.value = q;
    biquad.frequency.setValueAtTime(from, start);
    biquad.frequency.exponentialRampToValueAtTime(to, start + duration);

    const gain = this.#envelope(volume, duration, attack, start);
    source.connect(biquad).connect(gain);
    this.#route(gain, destination, reverb);

    source.start(start);
    source.stop(start + duration);
  }

  // Crowd and stadium

  /** Voices are pink noise shaped by band-pass filters that imitate vowel formants. */
  #voices({ duration, volume, rise, formants, sweep }) {
    const context = this.#context;
    const start = context.currentTime;

    const source = context.createBufferSource();
    source.buffer = this.#pinkNoise;
    source.loop = true;

    const mix = this.#envelope(volume, duration, rise, start);
    for (const { frequency, q, level } of formants) {
      const filter = context.createBiquadFilter();
      filter.type = 'bandpass';
      filter.Q.value = q;
      filter.frequency.setValueAtTime(frequency, start);
      filter.frequency.exponentialRampToValueAtTime(frequency * sweep, start + duration);

      const band = context.createGain();
      band.gain.value = level;
      source.connect(filter).connect(band).connect(mix);
    }
    this.#route(mix, null, 0.45);

    source.start(start, Math.random() * this.#pinkNoise.duration);
    source.stop(start + duration);
  }

  #cheer(intensity, duration) {
    this.#voices({
      duration, volume: 1.8 * intensity, rise: 0.5, formants: CHEER_FORMANTS, sweep: 1.15,
    });
  }

  #groan(intensity, duration) {
    this.#voices({
      duration, volume: 1.4 * intensity, rise: 0.3, formants: GROAN_FORMANTS, sweep: 0.6,
    });
  }

  /** Applause is many tiny noise ticks at random times, loudest in the middle. */
  #applause({ duration, volume }) {
    const start = this.#context.currentTime;
    const bus = this.#context.createGain();
    this.#route(bus, null, 0.35);

    const clapCount = Math.round(duration * MIX.clapsPerSecond);
    for (let i = 0; i < clapCount; i += 1) {
      const offset = Math.random() * duration;
      const loudness = Math.sin((Math.PI * offset) / duration) * (0.4 + Math.random() * 0.6);

      this.#burst({
        filter: 'bandpass',
        from: 1800 + Math.random() * 2200,
        q: 0.9,
        duration: 0.035,
        volume: volume * loudness,
        attack: 0.002,
        at: start + offset,
        destination: bus,
      });
    }
  }

  /** Temporarily raises the background crowd noise, then lets it settle. */
  #swellMurmur(amount, holdSeconds) {
    if (!this.#murmur) return;

    const param = this.#murmur.gain;
    const now = this.#context.currentTime;
    param.cancelScheduledValues(now);
    param.setValueAtTime(param.value, now);
    param.linearRampToValueAtTime(MIX.murmur * (1 + amount), now + 0.4);
    param.setTargetAtTime(MIX.murmur, now + 0.4 + holdSeconds, 0.8);
  }

  #fanfare() {
    const start = this.#context.currentTime + FANFARE.delay;
    FANFARE.notes.forEach((frequency, index) => {
      this.#brass(frequency, start + FANFARE.starts[index], FANFARE.durations[index]);
    });
  }

  #brass(frequency, at, duration) {
    const context = this.#context;

    const filter = context.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(900, at);
    filter.frequency.exponentialRampToValueAtTime(2800, at + 0.08);

    const gain = this.#envelope(0.16, duration, 0.03, at);
    filter.connect(gain);
    this.#route(gain, null, 0.5);

    // Two slightly detuned saw waves give a fuller, brassy tone.
    for (const detune of [-7, 7]) {
      const oscillator = context.createOscillator();
      oscillator.type = 'sawtooth';
      oscillator.frequency.value = frequency;
      oscillator.detune.value = detune;
      oscillator.connect(filter);
      oscillator.start(at);
      oscillator.stop(at + duration);
    }
  }

  /** The ball landing in a catcher's mitt. */
  #catchPop() {
    this.#burst({ filter: 'lowpass', from: 2200, to: 500, duration: 0.1, volume: 0.7, attack: 0.002, reverb: 0.3 });
    this.#tone({ type: 'sine', from: 240, to: 90, duration: 0.12, volume: 0.5 });
    this.#burst({ filter: 'highpass', from: 3500, to: 3000, duration: 0.025, volume: 0.35, attack: 0.001 });
  }
}
