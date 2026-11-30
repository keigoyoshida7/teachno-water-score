(() => {
  'use strict';

  const GRAVITY = 9.81;
  const STEP_SECONDS = 1 / 90;
  const VELOCITY_DECAY = Math.exp(-1.45 * STEP_SECONDS);
  const AMBIENT = 22;
  const BOILING_POINT = 100;
  const HEATER_RATE = 10.5;
  const HEAT_LOSS = 0.037;
  const RIPPLE_SECONDS = 0.15;

  const unit = value => Math.max(0, Math.min(1, value));

  function heatedSites(flow) {
    return [-2.60, -0.55, 0.65, 2.50].map(angle => {
      // Each rim boiler feeds a local diffuser 0.30 m inside the water boundary.
      const radiusMetres = flow.outerRadius - 0.30;
      const radius = radiusMetres / flow.domainWidth;
      return { x: 0.5 + radius * Math.cos(angle), y: 0.5 + radius * Math.sin(angle), angle, radius, radiusMetres };
    });
  }

  class TeaThermal {
    constructor(flow) {
      this.flow = flow;
      this.localModules = true;
      this.sites = heatedSites(flow);
      this.bubbles = Array.from({ length: 108 }, () => ({
        x: 0, y: 0, phase: 0, radius: 0, size: 0, active: false, serial: 0,
        _age: 0, _rise: 0, _x: 0, _y: 0, _driftX: 0, _driftY: 0,
      }));
      this.reset();
    }

    reset() {
      this.temperature = AMBIENT;
      this.boil = 0;
      this._pending = 0;
      this._seed = 317;
      for (const bubble of this.bubbles) bubble.active = false;
    }

    step(dt, heater) {
      if (dt <= 0) return;
      const input = HEATER_RATE * unit(heater);
      const equilibrium = AMBIENT + input / HEAT_LOSS;
      // This temperature describes the four local boilers, with time-compressed heat capacity.
      // At atmospheric saturation, additional heat feeds the phase change.
      const temperature = equilibrium + (this.temperature - equilibrium) * Math.exp(-HEAT_LOSS * dt);
      this.temperature = Math.min(BOILING_POINT, temperature);
      const netHeat = input - (BOILING_POINT - AMBIENT) * HEAT_LOSS;
      const boilTarget = this.temperature === BOILING_POINT
        ? unit(netHeat / (HEATER_RATE - (BOILING_POINT - AMBIENT) * HEAT_LOSS))
        : 0;
      this.boil += (boilTarget - this.boil) * (1 - Math.exp(-dt / (boilTarget > this.boil ? 0.55 : 0.27)));
      if (this.boil < 0.0001) this.boil = 0;

      for (const bubble of this.bubbles) {
        if (!bubble.active) continue;
        bubble._age += dt;
        const rise = unit(bubble._age / bubble._rise);
        const ripple = unit((bubble._age - bubble._rise) / RIPPLE_SECONDS);
        bubble.phase = rise + ripple;
        bubble.x = bubble._x + bubble._driftX * rise;
        bubble.y = bubble._y + bubble._driftY * rise;
        bubble.active = ripple < 1;
      }

      this._pending += 320 * this.boil * dt;
      for (const bubble of this.bubbles) {
        if (this._pending < 1) break;
        if (!bubble.active) {
          this._spawn(bubble);
          this._pending -= 1;
        }
      }
      this._pending %= 1;
    }

    _random() {
      this._seed = (Math.imul(1664525, this._seed) + 1013904223) >>> 0;
      return this._seed / 4294967296;
    }

    _spawn(bubble) {
      const site = this.sites[Math.floor(this._random() * this.sites.length)];
      const angle = 2 * Math.PI * this._random();
      const offset = 0.10 / this.flow.domainWidth * Math.sqrt(this._random());
      bubble._x = site.x + offset * Math.cos(angle);
      bubble._y = site.y + offset * Math.sin(angle);
      bubble._driftX = 0.020 / this.flow.domainWidth * (this._random() - 0.5);
      bubble._driftY = 0.020 / this.flow.domainWidth * (this._random() - 0.5);
      bubble.size = this._random();
      bubble.radius = 0.0015 + 0.003 * bubble.size;
      bubble._rise = 0.085 + 0.11 * (1 - bubble.size);
      bubble._age = 0;
      bubble.x = bubble._x;
      bubble.y = bubble._y;
      bubble.phase = 0;
      bubble.active = true;
      bubble.serial++;
    }
  }

  class TeaWaves {
    constructor(flow) {
      this.flow = flow;
      const { n, mask } = flow;
      const dx = flow.metresPerCell;
      this.metresPerCell = dx;
      this.waveSpeed = Math.sqrt(GRAVITY * flow.waterDepth);
      this._acceleration = GRAVITY * flow.waterDepth / (dx * dx);
      this.height = new Float32Array(mask.length);
      this._velocity = new Float32Array(mask.length);
      this._head = new Float32Array(mask.length);
      this._east = new Int32Array(mask.length);
      this._west = new Int32Array(mask.length);
      this._south = new Int32Array(mask.length);
      this._north = new Int32Array(mask.length);
      this._water = Uint16Array.from(mask.keys()).filter(i => mask[i]);
      this._time = 0;

      const scale = flow.domainWidth;
      this._jet = this._kernel(flow.inletAngle, flow.inletRadius, 0.16 / scale, 0.20 / scale, 0.18 / scale);
      this._outlets = (flow.outlets ?? []).map(({ angle, radius }) => ({
        forward: this._kernel(angle, radius, 0.16 / scale, 0.20 / scale, 0.18 / scale),
        reverse: this._kernel(angle, radius, -0.16 / scale, 0.20 / scale, 0.18 / scale),
      }));
      this._heat = heatedSites(flow).map(({ angle, radius }) => this._kernel(angle, radius, 0, 0.16 / scale, 0.16 / scale));
      for (const i of this._water) {
        const column = i % n;
        const row = Math.floor(i / n);
        // Mirror across solid faces, so the discrete boundary flux vanishes.
        this._east[i] = column < n - 1 && mask[i + 1] ? i + 1 : i;
        this._west[i] = column > 0 && mask[i - 1] ? i - 1 : i;
        this._south[i] = row < n - 1 && mask[i + n] ? i + n : i;
        this._north[i] = row > 0 && mask[i - n] ? i - n : i;
      }
    }

    _kernel(angle, radius, offset, width, depth) {
      const { n } = this.flow;
      const cx = Math.cos(angle);
      const cy = Math.sin(angle);
      const cells = [];
      const weights = [];
      for (const i of this._water) {
        const x = (i % n + 0.5) / n - 0.5;
        const y = (Math.floor(i / n) + 0.5) / n - 0.5;
        const tangential = (-x * cy + y * cx - offset) / width;
        const radial = (x * cx + y * cy - radius) / depth;
        const distance = tangential * tangential + radial * radial;
        if (distance < 16) {
          cells.push(i);
          weights.push(Math.exp(-0.5 * distance));
        }
      }
      const column = Math.floor((0.5 + cx * radius - cy * offset) * n);
      const row = Math.floor((0.5 + cy * radius + cx * offset) * n);
      return { center: row * n + column, cells: Uint16Array.from(cells), weights: Float32Array.from(weights) };
    }

    _force({ cells, weights }, amount) {
      for (let i = 0; i < cells.length; i++) this._head[cells[i]] -= amount * weights[i];
    }

    reset() {
      this.height.fill(0);
      this._velocity.fill(0);
      this._head.fill(0);
      this._time = 0;
    }

    step(pump, outlets = null, heat = 0, surge = 0) {
      this._time += STEP_SECONDS;
      const { ux, uy } = this.flow;
      const { height, _velocity: velocity, _head: head, _water: water } = this;
      const { _east: east, _west: west, _south: south, _north: north } = this;
      const clock = 2 * Math.PI * this._time;
      const master = unit(pump);
      const surgePower = master * unit(surge);
      const shearHead = 0.00065 + 0.0011 * surgePower;

      for (const i of water) {
        // The forcing strength is illustrative. Local shear comes from the flow solver.
        const curl = (uy[east[i]] - uy[west[i]] - ux[south[i]] + ux[north[i]]) * 0.5;
        const shear = curl / (0.005 + Math.abs(curl));
        head[i] = height[i] - shearHead * shear;
      }

      if (master > 0 && outlets && this._outlets.length) {
        for (let i = 0; i < this._outlets.length; i++) {
          const direction = outlets[i] || 0;
          if (direction) {
            const kernel = direction < 0 ? this._outlets[i].reverse : this._outlets[i].forward;
            const pulse = 0.00043 + 0.00027 * Math.sin(clock * (0.79 + 0.031 * i) + i * 2.4);
            const outletLevel = unit(Math.abs(direction));
            const power = master * outletLevel;
            this._force(kernel, power * pulse);
            if (surgePower > 0) {
              // The synchronized command launches waves at the actual signed wakes.
              const speed = Math.hypot(ux[kernel.center], uy[kernel.center]);
              const wake = 0.68 + 0.32 * unit(speed / 0.045);
              const texture = 0.91 + 0.09 * Math.cos(clock * 0.71 - i * 1.13);
              this._force(kernel, outletLevel * surgePower * 0.0045 * wake * texture);
            }
          }
        }
      } else if (master > 0) {
        const pulse = 0.00060 + 0.00036 * Math.sin(clock * 0.87) + 0.00021 * Math.sin(clock * 1.53);
        this._force(this._jet, master * pulse);
      }

      if (heat > 0) {
        for (let i = 0; i < this._heat.length; i++) {
          const agitation = 0.0017 * Math.sin(clock * (1.24 + 0.21 * i) + i)
            + 0.0009 * Math.sin(clock * (2.4 - 0.18 * i) + 2.3 * i);
          this._force(this._heat[i], unit(heat) * agitation);
        }
      }

      let velocitySum = 0;
      const impulse = this._acceleration * STEP_SECONDS;
      for (const i of water) {
        // h_tt = gh₀ ∇²(h − forced head) − γ h_t.
        const curvature = head[east[i]] + head[west[i]] + head[south[i]] + head[north[i]] - 4 * head[i];
        velocity[i] = VELOCITY_DECAY * velocity[i] + impulse * curvature;
        velocitySum += velocity[i];
      }

      // Eliminate roundoff in the spatially uniform mode, preserving total water volume.
      const velocityMean = velocitySum / water.length;
      let heightSum = 0;
      for (const i of water) {
        velocity[i] -= velocityMean;
        height[i] += STEP_SECONDS * velocity[i];
        heightSum += height[i];
      }

      const heightMean = heightSum / water.length;
      for (const i of water) height[i] -= heightMean;
    }
  }

  window.TeaWaves = TeaWaves;
  window.TeaThermal = TeaThermal;
})();
