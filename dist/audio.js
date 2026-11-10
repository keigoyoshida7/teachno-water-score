(() => {
  'use strict';

  const clamp = (value) => Math.max(0, Math.min(1, Number(value) || 0));

  function makeNoiseBuffer(context) {
    const length = Math.floor(context.sampleRate * 3.7);
    const buffer = context.createBuffer(1, length, context.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;
    return buffer;
  }

  // Short synthetic vessel sounds. Mode frequencies and decay rates vary with the vessel.
  function makeVesselBuffer(context, kind, variant) {
    const rate = context.sampleRate;
    const duration = kind === 'pour' ? 0.45 : kind === 'drop' ? 0.22 : 0.30;
    const buffer = context.createBuffer(1, Math.floor(duration * rate), rate);
    const data = buffer.getChannelData(0);
    const size = [0.92, 1.0, 1.11][variant];
    const modes = [818, 1379, 2093, 3157].map((frequency) => frequency * size);
    let previousNoise = 0;
    let brown = 0;
    let phase = 0;

    for (let i = 0; i < data.length; i++) {
      const t = i / rate;
      const noise = Math.random() * 2 - 1;
      brown += 0.20 * (noise - brown);
      const tick = noise - previousNoise;
      previousNoise = noise;

      if (kind === 'tap') {
        let ring = 0;
        for (let mode = 0; mode < modes.length; mode++) {
          const decay = 0.076 - mode * 0.014;
          ring += Math.sin(2 * Math.PI * modes[mode] * t) * Math.exp(-t / decay) / (2 + mode);
        }
        data[i] = 0.54 * ring + 0.07 * tick * Math.exp(-t * 430);
      } else if (kind === 'drop') {
        const frequency = size * (580 + 920 * Math.exp(-t / 0.012));
        phase += 2 * Math.PI * frequency / rate;
        const splash = 0.19 * brown * Math.exp(-t / 0.021);
        const bubble = 0.24 * Math.sin(phase) * Math.exp(-t / 0.031);
        data[i] = splash + bubble;
      } else {
        const envelope = (1 - Math.exp(-t / 0.019)) * Math.exp(-t / 0.105);
        const bubbles = 0.66 + 0.19 * Math.sin(2 * Math.PI * (24 + 2 * variant) * t)
          + 0.15 * Math.sin(2 * Math.PI * (41 - 2 * variant) * t);
        data[i] = (0.76 * brown + 0.13 * tick) * envelope * bubbles;
      }

      // The fade keeps a short sample from making a hard discontinuity at its edges.
      data[i] *= Math.min(1, t / 0.0015, (duration - t) / 0.020);
    }

    return buffer;
  }

  class TeaAudio {
    constructor() {
      this.enabled = false;
      this.running = true;
      this.context = null;
      this.activation = 0;
      this.eventBudget = 0;
      this.eventThreshold = this.nextThreshold();
      this.parameterTime = 0;
    }

    async enable() {
      const activation = ++this.activation;
      if (!this.context) this.setup();
      await this.context.resume();
      if (activation !== this.activation) return false;
      this.enabled = true;
      this.fadeMaster();
      return true;
    }

    mute() {
      this.activation++;
      this.enabled = false;
      this.fadeMaster();
    }

    setRunning(running) {
      this.running = Boolean(running);
      this.fadeMaster();
    }

    fadeMaster() {
      if (!this.context) return;
      this.master.gain.setTargetAtTime(this.enabled && this.running ? 0.54 : 0, this.context.currentTime, 0.055);
    }

    setup() {
      const Context = window.AudioContext || window.webkitAudioContext;
      if (!Context) throw new Error('このブラウザでは音声を再生できません。');
      const context = new Context();
      this.context = context;

      this.master = context.createGain();
      this.master.gain.value = 0;
      const limiter = context.createDynamicsCompressor();
      limiter.threshold.value = -18;
      limiter.knee.value = 12;
      limiter.ratio.value = 7;
      limiter.attack.value = 0.005;
      limiter.release.value = 0.18;
      this.master.connect(limiter);
      limiter.connect(context.destination);

      this.rim = context.createGain();
      this.rim.gain.value = 1;
      this.rim.connect(this.master);

      // Independent paths keep the direct tea microphone audible during sensor standby.
      const noise = context.createBufferSource();
      noise.buffer = makeNoiseBuffer(context);
      noise.loop = true;
      this.kettle = this.makeTexture(noise, 'bandpass', 2240, 2.2);
      this.pourHigh = this.makeTexture(noise, 'bandpass', 1780, 0.58);
      this.pourLow = this.makeTexture(noise, 'bandpass', 485, 0.87);
      this.room = this.makeTexture(noise, 'lowpass', 230, 0.52);
      this.standby = this.makeTexture(noise, 'bandpass', 580, 0.73);
      noise.start();

      this.samples = {};
      for (const kind of ['tap', 'drop', 'pour']) {
        this.samples[kind] = [0, 1, 2].map((variant) => makeVesselBuffer(context, kind, variant));
      }
    }

    makeTexture(source, type, frequency, q) {
      const filter = this.context.createBiquadFilter();
      filter.type = type;
      filter.frequency.value = frequency;
      filter.Q.value = q;
      const gain = this.context.createGain();
      gain.gain.value = 0;
      source.connect(filter);
      filter.connect(gain);
      gain.connect(this.master);
      return { filter, gain };
    }

    nextThreshold() {
      return -Math.log(Math.max(1e-8, 1 - Math.random()));
    }

    update({ t, dt, stage, pour, heat, sectors, standby }) {
      if (!this.enabled || !this.running) return;
      const now = this.context.currentTime;
      const kettleLevel = clamp(heat);
      const pourLevel = clamp(pour);

      if (now >= this.parameterTime) {
        this.parameterTime = now + 1 / 30;
        const time = Number(t) || 0;
        const ripple = 1 + 0.13 * Math.sin(time * 37) + 0.09 * Math.sin(time * 24);
        this.kettle.gain.gain.setTargetAtTime(0.049 * kettleLevel, now, 0.14);
        this.kettle.filter.frequency.setTargetAtTime(2100 + 820 * kettleLevel, now, 0.19);
        this.pourHigh.gain.gain.setTargetAtTime(0.205 * pourLevel, now, 0.051);
        this.pourHigh.filter.frequency.setTargetAtTime(1050 + 1210 * pourLevel, now, 0.082);
        this.pourLow.gain.gain.setTargetAtTime(0.255 * pourLevel * ripple, now, 0.042);
        this.room.gain.gain.setTargetAtTime(0.041, now, 0.26);
        this.standby.gain.gain.setTargetAtTime(standby ? 0.056 : 0, now, 0.35);
        this.rim.gain.setTargetAtTime(standby ? 0 : 1, now, 0.27);
      }

      if (standby || !sectors || !sectors.length) {
        this.eventBudget = 0;
        return;
      }

      let sum = 0;
      let weight = 0;
      let peak = 0;
      for (const value of sectors) {
        const activity = clamp(value);
        sum += activity;
        weight += activity ** 1.45;
        peak = Math.max(peak, activity);
      }
      const activity = 0.7 * (sum / sectors.length) + 0.3 * peak;
      const stageWeight = [0.24, 0.67, 1, 0.66][stage] ?? 0.66;
      this.eventBudget += Math.min(0.10, Math.max(0, Number(dt) || 0)) * 8.4 * activity * stageWeight;
      if (weight === 0 || this.eventBudget < this.eventThreshold) return;

      this.eventBudget -= this.eventThreshold;
      this.eventThreshold = this.nextThreshold();

      let choice = Math.random() * weight;
      for (let index = 0; index < sectors.length; index++) {
        const sector = clamp(sectors[index]);
        choice -= sector ** 1.45;
        if (choice <= 0 && sector > 0) {
          this.playEvent(index, sectors.length, sector, stage, now);
          return;
        }
      }
    }

    playEvent(index, count, strength, stage, now) {
      const random = Math.random();
      const kind = random < (stage === 1 ? 0.43 : 0.22) ? 'pour' : random < 0.72 ? 'drop' : 'tap';
      const source = this.context.createBufferSource();
      source.buffer = this.samples[kind][Math.floor(Math.random() * 3)];
      source.playbackRate.value = 0.90 + 0.20 * Math.random();
      const filter = this.context.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 870 + 5200 * strength;
      filter.Q.value = 0.58;
      const gain = this.context.createGain();
      gain.gain.value = (kind === 'pour' ? 0.34 : 0.25) * (0.42 + 0.58 * strength);
      source.connect(filter);
      filter.connect(gain);

      if (this.context.createStereoPanner) {
        const panner = this.context.createStereoPanner();
        panner.pan.value = 0.89 * Math.sin((index + 0.5) / count * 2 * Math.PI);
        gain.connect(panner);
        panner.connect(this.rim);
      } else {
        gain.connect(this.rim);
      }
      source.start(now);
    }
  }

  window.TeaAudio = TeaAudio;
})();
