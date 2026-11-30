(() => {
  'use strict';

  const VERTEX = `
    attribute vec2 position;
    varying vec2 uv;
    void main() {
      uv = vec2(position.x * 0.5 + 0.5, 0.5 - position.y * 0.5);
      gl_Position = vec4(position, 0.0, 1.0);
    }
  `;

  const FRAGMENT = `
    precision highp float;
    varying vec2 uv;
    uniform sampler2D displacement;
    uniform float time;
    uniform float inner;
    uniform float outer;
    uniform float pump;
    uniform float pixel;

    float hash(vec2 v) {
      return fract(sin(dot(v, vec2(127.1, 311.7))) * 43758.5453123);
    }

    float noise(vec2 v) {
      vec2 p = floor(v), f = fract(v);
      f = f * f * (3.0 - 2.0 * f);
      return mix(mix(hash(p), hash(p + vec2(1., 0.)), f.x),
                 mix(hash(p + vec2(0., 1.)), hash(p + vec2(1., 1.)), f.x), f.y);
    }

    void main() {
      vec2 p = uv - 0.5;
      float radius = length(p);
      float edge = smoothstep(inner, inner + pixel, radius) *
                   (1.0 - smoothstep(outer - pixel, outer, radius));
      if (edge <= 0.0) {
        gl_FragColor = vec4(0.);
        return;
      }

      vec4 encoded = texture2D(displacement, uv);
      vec2 d = (encoded.rb * 65280.0 + encoded.ga * 255.0) / 65535.0 * 0.56 - 0.28;
      vec2 q = p + d * 0.9;
      float t = time;
      float ripple = noise(q * 14.0 + vec2(1.0, t * .012));
      float grain = noise(q * 49.0 + vec2(2.0, t * .018));
      float clouds = noise(q * 6.5 + vec2(2.0, 7.0));
      float surface = noise(q * 87.0 + vec2(3.1, 4.5));

      // Two grazing reflections, broken by ripples and their computed displacement.
      vec2 warped = q + .063 * vec2(noise(q * 7.4 + 4.1), noise(q * 8.9 - 2.5));
      float bend = 5.4 * ripple + 1.55 * grain + .44 * surface;
      float phase = dot(warped, vec2(103., -95.)) + bend + 0.24 * sin(t * .44 + q.y * 17.0);
      float phase2 = dot(warped, vec2(65., 107.)) + bend * 1.21 - t * .19;
      float specular = pow(.5 + .5 * sin(phase), 19.0);
      float crosslight = pow(.5 + .5 * sin(phase2), 34.0);
      float thread = pow(.5 + .5 * sin(dot(q, vec2(256., -188.)) + bend * 2.2 + t * .16), 27.0);
      float bank = 0.16 + 0.84 * pow(0.5 + 0.5 * sin(dot(p, vec2(8.7, -9.4)) + 1.15 + clouds), 2.15);
      float swell = clamp(length(d) * 4.0, 0.0, 1.0);
      float broad = pow(.5 + .5 * sin(dot(q, vec2(38., -45.)) + bend), 3.0);
      float lit = (.19 + .81 * clouds) * (.35 + .65 * bank);

      vec3 water = mix(vec3(.029, .042, .016), vec3(.23, .29, .112), clouds * .66 + bank * .28);
      water *= .72 + .36 * grain + .25 * broad;
      water += vec3(.18, .21, .14) * broad * lit * .55;
      water += vec3(.71, .72, .60) * specular * lit * (.45 + .49 * ripple + .21 * swell);
      water += vec3(.36, .43, .33) * crosslight * lit * (.24 + .32 * grain);
      water += vec3(.74, .71, .60) * thread * lit * (.12 + .15 * pump + .14 * swell);
      float lip = exp(-min(radius - inner, outer - radius) * 350.0);
      water += lip * (.15 + .18 * bank) * vec3(.51, .63, .43);
      water += (hash(uv / pixel) - .5) * .032;
      gl_FragColor = vec4(clamp(water, 0.0, 1.0) * edge, edge);
    }
  `;

  const STEP_RATE = 90;
  const MAX_OFFSET = 0.28;
  const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));

  class TeaWater {
    constructor(flow) {
      this.flow = flow;
      const cells = flow.n * flow.n;
      this.dx = new Float32Array(cells);
      this.dy = new Float32Array(cells);
      this.nextX = new Float32Array(cells);
      this.nextY = new Float32Array(cells);
      this.encoded = new Uint8Array(cells * 4);
      this.waterCells = [];
      for (let cell = 0; cell < cells; cell++) if (flow.mask[cell]) this.waterCells.push(cell);
      this.canvas = document.createElement('canvas');
      this.canvas.width = this.canvas.height = 640;
      try {
        this.prepareGL();
      } catch {
        this.gl = null;
      }
      this.reset();
    }

    prepareGL() {
      const gl = this.canvas.getContext('webgl', {
        alpha: true, antialias: false, premultipliedAlpha: true, preserveDrawingBuffer: true,
      });
      if (!gl) return;
      const shader = (type, source) => {
        const compiled = gl.createShader(type);
        gl.shaderSource(compiled, source);
        gl.compileShader(compiled);
        if (!gl.getShaderParameter(compiled, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(compiled));
        return compiled;
      };
      const program = gl.createProgram();
      gl.attachShader(program, shader(gl.VERTEX_SHADER, VERTEX));
      gl.attachShader(program, shader(gl.FRAGMENT_SHADER, FRAGMENT));
      gl.linkProgram(program);
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program));
      gl.useProgram(program);
      const quad = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, quad);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
      const position = gl.getAttribLocation(program, 'position');
      gl.enableVertexAttribArray(position);
      gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);
      const texture = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      const n = this.flow.n;
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, n, n, 0, gl.RGBA, gl.UNSIGNED_BYTE, this.encoded);
      gl.uniform1i(gl.getUniformLocation(program, 'displacement'), 0);
      gl.uniform1f(gl.getUniformLocation(program, 'inner'), this.flow.inner);
      gl.uniform1f(gl.getUniformLocation(program, 'outer'), this.flow.outer);
      gl.uniform1f(gl.getUniformLocation(program, 'pixel'), 1 / this.canvas.width);
      this.gl = gl;
      this.timeUniform = gl.getUniformLocation(program, 'time');
      this.pumpUniform = gl.getUniformLocation(program, 'pump');
    }

    reset() {
      this.time = 0;
      this.elapsed = 0;
      this.dx.fill(0);
      this.dy.fill(0);
      this.nextX.fill(0);
      this.nextY.fill(0);
      this.drawSurface(0);
    }

    update(dt, pump) {
      this.elapsed += dt;
      if (this.elapsed < 1 / 30) return;
      dt = Math.min(this.elapsed, 0.1);
      this.elapsed = 0;
      this.time += dt;
      const {n, ux, uy} = this.flow;
      const persistence = Math.exp(-0.16 * dt);
      const step = STEP_RATE * dt;
      const dx = this.dx;
      const dy = this.dy;
      for (const cell of this.waterCells) {
        // Backtrace the optical texture using the actual simulated horizontal velocity.
        const velocityX = ux[cell] * step;
        const velocityY = uy[cell] * step;
        const x = cell % n - velocityX;
        const y = Math.floor(cell / n) - velocityY;
        const ix = Math.floor(x);
        const iy = Math.floor(y);
        const fx = x - ix;
        const fy = y - iy;
        const a = iy * n + ix;
        const b = a + n;
        const sx = (dx[a] * (1 - fx) + dx[a + 1] * fx) * (1 - fy) + (dx[b] * (1 - fx) + dx[b + 1] * fx) * fy;
        const sy = (dy[a] * (1 - fx) + dy[a + 1] * fx) * (1 - fy) + (dy[b] * (1 - fx) + dy[b + 1] * fx) * fy;
        this.nextX[cell] = clamp((sx - velocityX / n) * persistence, -MAX_OFFSET, MAX_OFFSET);
        this.nextY[cell] = clamp((sy - velocityY / n) * persistence, -MAX_OFFSET, MAX_OFFSET);
      }
      this.dx = this.nextX;
      this.dy = this.nextY;
      this.nextX = dx;
      this.nextY = dy;
      this.drawSurface(pump);
    }

    drawSurface(pump) {
      const gl = this.gl;
      if (!gl) return;
      for (let cell = 0; cell < this.dx.length; cell++) {
        const vx = Math.round((this.dx[cell] / (2 * MAX_OFFSET) + 0.5) * 65535);
        const vy = Math.round((this.dy[cell] / (2 * MAX_OFFSET) + 0.5) * 65535);
        const p = cell * 4;
        this.encoded[p] = vx >> 8;
        this.encoded[p + 1] = vx & 255;
        this.encoded[p + 2] = vy >> 8;
        this.encoded[p + 3] = vy & 255;
      }
      const n = this.flow.n;
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, n, n, gl.RGBA, gl.UNSIGNED_BYTE, this.encoded);
      gl.uniform1f(this.timeUniform, this.time);
      gl.uniform1f(this.pumpUniform, pump);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }

    draw(ctx, x, y, size) {
      if (this.gl && !this.gl.isContextLost()) {
        ctx.drawImage(this.canvas, x, y, size, size);
        return;
      }

      // Simplified optical rendering with the same displacement field for devices without WebGL.
      const cx = x + size / 2;
      const cy = y + size / 2;
      const outer = size * this.flow.outer;
      const inner = size * this.flow.inner;
      const sheen = ctx.createLinearGradient(x, y, x + size, y + size);
      sheen.addColorStop(0, '#5b6743');
      sheen.addColorStop(0.41, '#3b4929');
      sheen.addColorStop(0.66, '#1c2515');
      sheen.addColorStop(0.84, '#4c5a38');
      sheen.addColorStop(1, '#26341d');
      ctx.save();
      ctx.fillStyle = sheen;
      ctx.beginPath();
      ctx.arc(cx, cy, outer, 0, 2 * Math.PI);
      ctx.arc(cx, cy, inner, 0, 2 * Math.PI, true);
      ctx.fill();
      ctx.clip();
      ctx.strokeStyle = 'rgba(200, 214, 167, 0.20)';
      ctx.lineWidth = Math.max(0.4, size * 0.0015);
      const {n} = this.flow;
      for (let line = -8; line < 33; line++) {
        ctx.beginPath();
        for (let col = 0; col <= 75; col++) {
          const u = col / 75;
          const v = line / 26 + u * 0.55 + Math.sin(u * 17 + line * 1.4 + this.time * 0.26) * 0.020
            + Math.sin(u * 49 + line * 0.7) * 0.005;
          const sampleX = clamp(Math.floor(u * n), 0, n - 1);
          const sampleY = clamp(Math.floor(v * n), 0, n - 1);
          const cell = sampleY * n + sampleX;
          ctx.lineTo(x + (u - this.dx[cell]) * size, y + (v - this.dy[cell]) * size);
        }
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  window.TeaWater = TeaWater;
})();
