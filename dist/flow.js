(() => {
  'use strict';

  // D2Q9 lattice, clockwise orientation when rendered with y increasing downwards.
  const DX = [0, 1, 0, -1, 0, 1, -1, -1, 1];
  const DY = [0, 0, 1, 0, -1, 1, 1, -1, -1];
  const OPPOSITE = [0, 3, 4, 1, 2, 7, 8, 5, 6];
  const WEIGHT = [4 / 9, 1 / 9, 1 / 9, 1 / 9, 1 / 9, 1 / 36, 1 / 36, 1 / 36, 1 / 36];

  class TeaFlow {
    constructor() {
      this.n = 96;
      this.outer = 0.46;
      this.inner = this.outer / 2;
      this.inletAngle = -Math.PI / 4;
      this.inletRadius = 0.397;
      const n = this.n;
      const size = n * n;
      this.mask = new Uint8Array(size);
      this.ux = new Float32Array(size);
      this.uy = new Float32Array(size);
      this._current = new Float32Array(size * 9);
      this._next = new Float32Array(size * 9);
      this._routes = new Int32Array(size * 9);
      this._jet = new Float32Array(size);
      const water = [];
      const inletX = Math.cos(this.inletAngle);
      const inletY = Math.sin(this.inletAngle);
      this._jetX = -inletY;
      this._jetY = inletX;

      for (let cell = 0; cell < size; cell++) {
        const x = (cell % n + 0.5) / n - 0.5;
        const y = (Math.floor(cell / n) + 0.5) / n - 0.5;
        const radius = Math.hypot(x, y);
        if (radius >= this.inner && radius <= this.outer) {
          this.mask[cell] = 1;
          water.push(cell);

          // Local force pointing along the clockwise tangent at the submerged inlet.
          const along = (x * this._jetX + y * this._jetY) / 0.057;
          const across = (x * inletX + y * inletY - this.inletRadius) / 0.020;
          this._jet[cell] = 0.00175 * Math.exp(-0.5 * (along * along + across * across));
        }
      }

      for (const cell of water) {
        for (let direction = 0; direction < 9; direction++) {
          const neighbor = cell + DX[direction] + n * DY[direction];
          // Link bounce-back gives stationary, impermeable walls at both radii.
          this._routes[cell * 9 + direction] = this.mask[neighbor]
            ? neighbor * 9 + direction
            : cell * 9 + OPPOSITE[direction];
        }
      }

      this._water = Uint16Array.from(water);
      this.reset();
    }

    reset() {
      this.ux.fill(0);
      this.uy.fill(0);
      for (const cell of this._water) this._current.set(WEIGHT, cell * 9);
    }

    step(pump, mixing) {
      pump = Math.max(0, Math.min(1, pump));
      mixing = Math.max(0, Math.min(1, mixing));
      const current = this._current;
      const next = this._next;
      const routes = this._routes;
      const jet = this._jet;
      const jetX = this._jetX;
      const jetY = this._jetY;
      const ux = this.ux;
      const uy = this.uy;

      // Effective horizontal viscosity in lattice units, nu = (tau - 0.5) / 3.
      // The adjustable parameter changes shear diffusion, not the physical water temperature.
      const relaxation = 1 / (0.92 - 0.367 * mixing);
      const forceWeight = 1 - 0.5 * relaxation;
      const drag = 0.0015;

      for (let index = 0; index < this._water.length; index++) {
        const cell = this._water[index];
        const p = cell * 9;
        const f0 = current[p];
        const east = current[p + 1];
        const south = current[p + 2];
        const west = current[p + 3];
        const north = current[p + 4];
        const se = current[p + 5];
        const sw = current[p + 6];
        const nw = current[p + 7];
        const ne = current[p + 8];
        const rho = f0 + east + south + west + north + se + sw + nw + ne;
        const mx = east - west + se - sw - nw + ne;
        const my = south - north + se + sw - nw - ne;

        // Momentum forcing with half-step velocity correction and depth-averaged drag.
        const drive = jet[cell] * pump;
        const fx = drive * jetX - drag * mx;
        const fy = drive * jetY - drag * my;
        const u = (mx + 0.5 * fx) / rho;
        const v = (my + 0.5 * fy) / rho;
        ux[cell] = u;
        uy[cell] = v;
        const speedTerm = 1 - 1.5 * (u * u + v * v);
        const forceDotU = 3 * (u * fx + v * fy);

        // Guo et al., Phys. Rev. E 65, 046308 (2002). Collide, then stream.
        for (let direction = 0; direction < 9; direction++) {
          const dotU = 3 * (DX[direction] * u + DY[direction] * v);
          const dotF = 3 * (DX[direction] * fx + DY[direction] * fy);
          const eq = rho * (speedTerm + dotU + 0.5 * dotU * dotU);
          const force = forceWeight * ((1 + dotU) * dotF - forceDotU);
          const population = current[p + direction];
          next[routes[p + direction]] =
            population + relaxation * (WEIGHT[direction] * eq - population) + WEIGHT[direction] * force;
        }
      }

      this._current = next;
      this._next = current;
    }

    // x and y are fractions of the domain width; velocity is cells per solver step.
    sample(x, y, out) {
      const n = this.n;
      const gx = x * n - 0.5;
      const gy = y * n - 0.5;
      const ix = Math.floor(gx);
      const iy = Math.floor(gy);
      const dx = gx - ix;
      const dy = gy - iy;
      if (ix < 0 || iy < 0 || ix >= n - 1 || iy >= n - 1) {
        out[0] = 0;
        out[1] = 0;
        return out;
      }

      const cell = iy * n + ix;
      const a = (1 - dx) * (1 - dy);
      const b = dx * (1 - dy);
      const c = (1 - dx) * dy;
      const d = dx * dy;
      const ux = this.ux;
      const uy = this.uy;
      out[0] = ux[cell] * a + ux[cell + 1] * b + ux[cell + n] * c + ux[cell + n + 1] * d;
      out[1] = uy[cell] * a + uy[cell + 1] * b + uy[cell + n] * c + uy[cell + n + 1] * d;
      return out;
    }
  }

  window.TeaFlow = TeaFlow;
})();
