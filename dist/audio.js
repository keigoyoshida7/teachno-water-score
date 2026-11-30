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

  function makeBubbleBuffer(context, variant) {
    const rate = context.sampleRate;
    const buffer = context.createBuffer(1, Math.floor(rate * 0.17), rate);
    const data = buffer.getChannelData(0);
    const frequency = [340, 460, 590, 780, 1070][variant];
    const second = [0.026, 0.039, 0.014, 0.047, 0.019][variant];
    let phase = 0;
    let nextPhase = 0;
    let softNoise = 0;

    for (let i = 0; i < data.length; i++) {
      const time = i / rate;
      const tail = Math.max(0, time - second);
      softNoise += 0.26 * (Math.random() * 2 - 1 - softNoise);
      phase += 2 * Math.PI * frequency * (0.64 + 0.53 * Math.exp(-time * 59)) / rate;
      nextPhase += 2 * Math.PI * frequency * (0.86 + 0.28 * Math.exp(-tail * 83)) / rate;
      const body = Math.sin(phase) * (1 - Math.exp(-time * 370)) * Math.exp(-time * 47);
      const echo = Math.sin(nextPhase) * (1 - Math.exp(-tail * 520)) * Math.exp(-tail * 71);
      const spray = softNoise * Math.exp(-time * 91) * Math.min(1, time * 1600);
      data[i] = 0.43 * body + 0.20 * echo + 0.22 * spray;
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
      this.bubbleBudget = 0;
      this.bubbleThreshold = this.nextThreshold();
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
      const noiseBuffer = makeNoiseBuffer(context);
      noise.buffer = noiseBuffer;
      noise.loop = true;
      this.kettle = this.makeTexture(noise, 'bandpass', 2240, 2.2);
      this.pourHigh = this.makeTexture(noise, 'bandpass', 1780, 0.58);
      this.pourLow = this.makeTexture(noise, 'bandpass', 485, 0.87);
      this.room = this.makeTexture(noise, 'lowpass', 230, 0.52);
      this.standby = this.makeTexture(noise, 'bandpass', 580, 0.73);
      noise.start();

      // Four independent signals fold the twelve measured camera sectors into stereo.
      this.shearTextures = Array.from({ length: 4 }, (_, quadrant) => {
        const source = context.createBufferSource();
        source.buffer = noiseBuffer;
        source.loop = true;
        source.playbackRate.value = 0.96 + 0.026 * quadrant;
        const pan = 0.76 * Math.sin((quadrant + 0.5) * Math.PI / 2);
        const texture = this.makeTexture(source, 'bandpass', 850, 0.72, this.rim, pan);
        source.start(0, 0.62 + quadrant * 0.67);
        return texture;
      });
      this.boilLow = this.makeTexture(noise, 'bandpass', 355, 1.05, this.rim);
      this.boilHigh = this.makeTexture(noise, 'bandpass', 2380, 0.81, this.rim);
      // Stereo reduction of the diffuse plume and the two rear collection positions.
      this.airClouds = [];
      this.airCollectors = [];
      for (let side = 0; side < 2; side++) {
        const source = context.createBufferSource();
        source.buffer = noiseBuffer;
        source.loop = true;
        source.playbackRate.value = 0.91 + side * 0.11;
        const sign = side === 0 ? -1 : 1;
        this.airClouds.push(this.makeTexture(source, 'bandpass', 1530, 0.61, this.rim, sign * 0.34));
        const delay = context.createDelay(0.1);
        delay.delayTime.value = 0.033 + side * 0.012;
        source.connect(delay);
        this.airCollectors.push(this.makeTexture(delay, 'bandpass', 770, 0.84, this.rim, sign * 0.54));
        source.start(0, 0.23 + side * 1.41);
      }

      this.samples = {};
      for (const kind of ['tap', 'drop', 'pour']) {
        this.samples[kind] = [0, 1, 2].map((variant) => makeVesselBuffer(context, kind, variant));
      }
      this.bubbles = [0, 1, 2, 3, 4].map((variant) => makeBubbleBuffer(context, variant));
    }

    makeTexture(source, type, frequency, q, output = this.master, pan = 0) {
      const filter = this.context.createBiquadFilter();
      filter.type = type;
      filter.frequency.value = frequency;
      filter.Q.value = q;
      const gain = this.context.createGain();
      gain.gain.value = 0;
      source.connect(filter);
      filter.connect(gain);
      const panner = this.connectPan(gain, output, pan);
      return { filter, gain, panner };
    }

    connectPan(source, output, pan) {
      if (pan && this.context.createStereoPanner) {
        const panner = this.context.createStereoPanner();
        panner.pan.value = pan;
        source.connect(panner);
        panner.connect(output);
        return panner;
      } else {
        source.connect(output);
      }
    }

    nextThreshold() {
      return -Math.log(Math.max(1e-8, 1 - Math.random()));
    }

    update({ t, dt, stage, pour, heat, sectors, standby, boil, shear, bubbleSectors,
      mist = 0, extraction = 0, airInventory = 0 }) {
      if (!this.enabled || !this.running) return;
      const now = this.context.currentTime;
      const kettleLevel = clamp(heat);
      const pourLevel = clamp(pour);
      const boilLevel = clamp(boil);
      const step = Math.min(0.10, Math.max(0, Number(dt) || 0));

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
        this.updateTankTextures(now, boilLevel, shear);
        this.updateAtmosphere(now, time, clamp(mist), clamp(extraction), clamp(airInventory), boilLevel);
      }

      if (standby) {
        this.bubbleBudget = 0;
        this.eventBudget = 0;
        return;
      }

      this.updateBubbleEvents(boilLevel, bubbleSectors, step, now);
      if (!sectors || !sectors.length) {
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
      this.eventBudget += step * 8.4 * activity * stageWeight;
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

    updateTankTextures(now, boil, shear) {
      const flutter = 0.78 + 0.22 * Math.random();
      this.boilLow.gain.gain.setTargetAtTime(0.166 * boil * flutter, now, 0.13);
      this.boilLow.filter.frequency.setTargetAtTime(330 + 195 * boil, now, 0.17);
      this.boilHigh.gain.gain.setTargetAtTime(0.089 * boil * boil, now, 0.16);
      this.boilHigh.filter.frequency.setTargetAtTime(1650 + 1370 * boil, now, 0.20);

      for (let quadrant = 0; quadrant < this.shearTextures.length; quadrant++) {
        const a = clamp(shear?.[3 * quadrant]);
        const b = clamp(shear?.[3 * quadrant + 1]);
        const c = clamp(shear?.[3 * quadrant + 2]);
        const local = 0.66 * (a + b + c) / 3 + 0.34 * Math.max(a, b, c);
        const { filter, gain } = this.shearTextures[quadrant];
        filter.frequency.setTargetAtTime(570 + 2830 * local, now, 0.15);
        filter.Q.setTargetAtTime(1.12 - 0.56 * local, now, 0.18);
        gain.gain.setTargetAtTime(0.085 * local ** 1.38, now, 0.17);
      }
    }

    updateAtmosphere(now, time, mist, extraction, inventory, boil) {
      const source = Math.min(1, mist + 0.78 * boil);
      const plume = Math.min(1, 0.38 * source + 0.88 * inventory);
      const collection = plume * extraction;
      const diffuse = (0.62 * source + 0.38 * inventory) * (1 - 0.41 * extraction);

      for (let side = 0; side < 2; side++) {
        const phase = side * 2.31;
        const breath = 0.89 + 0.08 * Math.sin(time * 0.77 + phase) + 0.03 * Math.sin(time * 2.1 + phase);
        const cloud = this.airClouds[side];
        const collector = this.airCollectors[side];
        cloud.gain.gain.setTargetAtTime(0.034 * diffuse * breath, now, 0.36);
        cloud.filter.frequency.setTargetAtTime(1040 + 920 * source, now, 0.42);
        collector.gain.gain.setTargetAtTime(0.050 * collection * breath, now, 0.34);
        collector.filter.frequency.setTargetAtTime(620 + 690 * extraction + 220 * inventory, now, 0.43);
        if (collector.panner) {
          const sign = side === 0 ? -1 : 1;
          collector.panner.pan.setTargetAtTime(sign * 0.54 + 0.065 * Math.sin(time * 0.23 + phase), now, 0.5);
        }
      }
    }

    updateBubbleEvents(boil, bubbleSectors, step, now) {
      if (boil < 0.008) {
        this.bubbleBudget = 0;
        return;
      }
      this.bubbleBudget += step * boil * (7 + 18 * boil);
      if (this.bubbleBudget < this.bubbleThreshold) return;

      this.bubbleBudget -= this.bubbleThreshold;
      this.bubbleThreshold = this.nextThreshold();
      const source = this.context.createBufferSource();
      source.buffer = this.bubbles[Math.floor(Math.random() * this.bubbles.length)];
      source.playbackRate.value = 0.79 + 0.49 * Math.random();
      const gain = this.context.createGain();
      gain.gain.value = (0.105 + 0.105 * Math.random()) * Math.sqrt(boil);
      source.connect(gain);
      let pan = (Math.random() - 0.5) * 1.28;
      if (bubbleSectors?.length) {
        let total = 0;
        for (const sector of bubbleSectors) total += clamp(sector);
        if (total > 0) {
          let choice = Math.random() * total;
          for (let index = 0; index < bubbleSectors.length; index++) {
            choice -= clamp(bubbleSectors[index]);
            if (choice < 0) {
              pan = 0.87 * Math.sin((index + 0.2 + Math.random() * 0.6) / bubbleSectors.length * 2 * Math.PI);
              break;
            }
          }
        }
      }
      this.connectPan(gain, this.rim, pan);
      source.start(now);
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

      const pan = 0.89 * Math.sin((index + 0.5) / count * 2 * Math.PI);
      this.connectPan(gain, this.rim, pan);
      source.start(now);
    }
  }

  window.TeaAudio = TeaAudio;
})();
