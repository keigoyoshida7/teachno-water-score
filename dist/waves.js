(() => {
  'use strict';

  const GRAVITY = 9.81;
  const WATER_DEPTH = 0.02;
  const STEP_SECONDS = 1 / 90;
  const BASIN_DIAMETER = 6;
  const VELOCITY_DECAY = Math.exp(-1.45 * STEP_SECONDS);

  class TeaWaves {
    constructor(flow) {
      this.flow = flow;
      const { n, mask } = flow;
      const dx = BASIN_DIAMETER / (2 * flow.outer * n);
      this._acceleration = GRAVITY * WATER_DEPTH / (dx * dx);
      this.height = new Float32Array(mask.length);
      this._velocity = new Float32Array(mask.length);
      this._head = new Float32Array(mask.length);
      this._jet = new Float32Array(mask.length);
      this._east = new Int32Array(mask.length);
      this._west = new Int32Array(mask.length);
      this._south = new Int32Array(mask.length);
      this._north = new Int32Array(mask.length);
      this._water = Uint16Array.from(mask.keys()).filter(i => mask[i]);
      this._time = 0;

      const cx = Math.cos(flow.inletAngle);
      const cy = Math.sin(flow.inletAngle);
      for (const i of this._water) {
        const column = i % n;
        const row = Math.floor(i / n);
        // Mirror across solid faces, so the discrete boundary flux vanishes.
        this._east[i] = column < n - 1 && mask[i + 1] ? i + 1 : i;
        this._west[i] = column > 0 && mask[i - 1] ? i - 1 : i;
        this._south[i] = row < n - 1 && mask[i + n] ? i + n : i;
        this._north[i] = row > 0 && mask[i - n] ? i - n : i;

        const x = (column + 0.5) / n - 0.5;
        const y = (row + 0.5) / n - 0.5;
        const tangential = (-x * cy + y * cx - 0.025) / 0.028;
        const radial = (x * cx + y * cy - flow.inletRadius) / 0.017;
        this._jet[i] = Math.exp(-0.5 * (tangential * tangential + radial * radial));
      }
    }

    reset() {
      this.height.fill(0);
      this._velocity.fill(0);
      this._head.fill(0);
      this._time = 0;
    }

    step(pump) {
      this._time += STEP_SECONDS;
      const { ux, uy } = this.flow;
      const { height, _velocity: velocity, _head: head, _water: water, _jet: jet } = this;
      const { _east: east, _west: west, _south: south, _north: north } = this;
      const pulse = Math.max(0, Math.min(pump, 1)) * (
        0.00060
        + 0.00036 * Math.sin(2 * Math.PI * 0.87 * this._time)
        + 0.00021 * Math.sin(2 * Math.PI * 1.53 * this._time)
      );

      for (const i of water) {
        // The forcing strength is illustrative. Local shear comes from the flow solver.
        const curl = (uy[east[i]] - uy[west[i]] - ux[south[i]] + ux[north[i]]) * 0.5;
        const shear = curl / (0.005 + Math.abs(curl));
        head[i] = height[i] - pulse * jet[i] - 0.00065 * shear;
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
})();
