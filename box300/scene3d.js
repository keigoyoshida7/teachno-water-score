import * as THREE from './three.module.js';
import { buildRoom } from './room3d.js';
import { BasinEffects } from './basin-effects.js';
import './water3d.js';
import { ProjectionStudy } from './projection.js';
import { SpatialStudy } from './spatial-study.js';

const BASE = 0.22;
const TAU = 2 * Math.PI;
const VIEWS = {
  balcony: { azimuth: 0.52, elevation: 0.53, radius: 7.7, targetY: .32 },
  audience: { azimuth: 0.30, elevation: 0.262, radius: 5.75, targetY: .32 },
  venue: { azimuth: 0.14, elevation: 0.28, radius: 9.7, targetY: 1.75 },
  overhead: { azimuth: 0.001, elevation: 1.544, radius: 5.61, targetY: .23 }
};
const SPEED_STOPS = [
  [0, new THREE.Color('#274ad4')], [.20, new THREE.Color('#2e9be8')],
  [.37, new THREE.Color('#20ddd0')], [.59, new THREE.Color('#d9ed47')],
  [.80, new THREE.Color('#ffd538')], [1, new THREE.Color('#fc572c')]
];

class Streamlines {
  constructor(flow, waves) {
    this.flow = flow;
    this.waves = waves;
    this.seeds = [];
    this.steps = 66;
    this.palette = [];
    this.speedMax = 0.079;
    this.velocity = [0, 0];
    this.midVelocity = [0, 0];
    for (let i = 0; i < 256; i++) {
      const value = i / 255;
      const j = SPEED_STOPS.findIndex(([stop]) => stop >= value);
      const [end, b] = SPEED_STOPS[j];
      const [start, a] = SPEED_STOPS[Math.max(0, j - 1)];
      this.palette.push(a.clone().lerp(b, end === start ? 0 : (value - start) / (end - start)));
    }

    let seed = 1295;
    const random = () => {
      seed = (1664525 * seed + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    for (let i = 0; i < 590; i++) {
      const a = TAU * (i / 590 + random() * 0.013);
      const r = flow.inner + 0.005 + (flow.outer - flow.inner - 0.010) * random();
      this.seeds.push([0.5 + r * Math.cos(a), 0.5 + r * Math.sin(a), 0.65 + 0.60 * random()]);
    }
    const capacity = this.seeds.length * this.steps * 6;
    this.xyz = new Float32Array(capacity);
    this.rgb = new Float32Array(capacity);
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(this.xyz, 3).setUsage(THREE.DynamicDrawUsage));
    geometry.setAttribute('color', new THREE.BufferAttribute(this.rgb, 3).setUsage(THREE.DynamicDrawUsage));
    geometry.setDrawRange(0, 0);
    const material = new THREE.LineBasicMaterial({
      vertexColors: true, transparent: true, opacity: .46,
      blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false
    });
    this.object = new THREE.LineSegments(geometry, material);
    this.object.frustumCulled = false;
    this.object.renderOrder = 5;
    this.object.visible = false;
  }

  level(x, z) {
    const n = this.flow.n;
    const i = Math.min(n - 1, Math.max(0, Math.floor(z * n))) * n
      + Math.min(n - 1, Math.max(0, Math.floor(x * n)));
    return this.waves?.height[i] || 0;
  }

  update() {
    const flow = this.flow;
    const fieldScale = 3 / flow.outer;
    const v = this.velocity;
    const mid = this.midVelocity;
    let cursor = 0;
    for (const [seedX, seedZ, weight] of this.seeds) {
      let x = seedX;
      let z = seedZ;
      let previousY = BASE + .014 + this.level(x, z);
      for (let i = 0; i < this.steps; i++) {
        flow.sample(x, z, v);
        const speed = Math.hypot(v[0], v[1]);
        if (speed < 0.00007) break;
        const d = 0.0040 * weight * Math.min(1, 0.55 + speed * 34);
        flow.sample(x + d * 0.5 * v[0] / speed, z + d * 0.5 * v[1] / speed, mid);
        const midSpeed = Math.hypot(mid[0], mid[1]);
        if (midSpeed < 0.00007) break;
        const nx = x + d * mid[0] / midSpeed;
        const nz = z + d * mid[1] / midSpeed;
        const r = Math.hypot(nx - .5, nz - .5);
        if (r < flow.inner + .003 || r > flow.outer - .003) break;
        const y = BASE + .014 + this.level(nx, nz);
        const value = Math.min(1, Math.sqrt(speed / this.speedMax));
        const c = this.palette[Math.floor(value * 255)];
        const luminance = Math.min(1, 0.15 + speed * 146) * (0.28 + 0.72 * Math.sin(Math.PI * (i + 1) / (this.steps + 1)));
        this.xyz[cursor] = (x - .5) * fieldScale;
        this.xyz[cursor + 1] = previousY;
        this.xyz[cursor + 2] = (z - .5) * fieldScale;
        this.xyz[cursor + 3] = (nx - .5) * fieldScale;
        this.xyz[cursor + 4] = y;
        this.xyz[cursor + 5] = (nz - .5) * fieldScale;
        for (let end = 0; end < 6; end += 3) {
          this.rgb[cursor + end] = c.r * luminance;
          this.rgb[cursor + end + 1] = c.g * luminance;
          this.rgb[cursor + end + 2] = c.b * luminance;
        }
        cursor += 6;
        x = nx;
        z = nz;
        previousY = y;
      }
    }
    this.object.geometry.setDrawRange(0, cursor / 3);
    this.object.geometry.attributes.position.needsUpdate = true;
    this.object.geometry.attributes.color.needsUpdate = true;
  }
}

export class TeaScene {
  constructor(canvas, flow, water, waves, thermal, onOrbit) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.6));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#090b09');
    this.scene.fog = new THREE.FogExp2('#0b0d0c', 0.026);
    this.camera = new THREE.PerspectiveCamera(47, 1, 0.06, 58);
    this.room = buildRoom(this.scene);
    this.water = new window.TeaWater3D(THREE, flow, water);
    this.water.bindWaves(waves);
    this.scene.add(this.water.surface);
    this.basinEffects = new BasinEffects(flow, thermal);
    this.scene.add(this.basinEffects.group);
    this.projections = new ProjectionStudy(this.scene, flow, water);
    this.spatialStudy = new SpatialStudy(this.scene, this.room.speakers, flow);
    this.study = {projection:'scrim', overlay:false, upper:false, sectors:[], boil:0};
    this.streamlines = new Streamlines(flow, waves);
    this.scene.add(this.streamlines.object);

    const mask = new THREE.Mesh(
      new THREE.RingGeometry(1.515, 2.985, 192),
      new THREE.MeshBasicMaterial({ color: 0x0d151c, toneMapped: false })
    );
    mask.rotation.x = -Math.PI / 2;
    mask.position.y = BASE + .009;
    mask.visible = false;
    this.scene.add(mask);
    this.analysisPlate = mask;
    this.mode = 'surface';
    this.goal = { ...VIEWS.balcony };
    this.orbit = { ...this.goal };
    this.drag = new Map();
    this.dirty = true;
    this.lastLineTime = -1;
    this.onOrbit = onOrbit;
    this.bindControls();
  }

  bindControls() {
    this.canvas.addEventListener('pointerdown', (event) => {
      if (event.pointerType === 'mouse' && event.button !== 0) return;
      this.canvas.setPointerCapture(event.pointerId);
      this.drag.set(event.pointerId, [event.clientX, event.clientY]);
      this.canvas.classList.add('dragging');
    });
    this.canvas.addEventListener('pointermove', (event) => {
      if (!this.drag.has(event.pointerId)) return;
      const current = this.drag.get(event.pointerId);
      const previous = [...this.drag.values()];
      this.drag.set(event.pointerId, [event.clientX, event.clientY]);
      const after = [...this.drag.values()];
      if (after.length === 2) {
        const beforeDistance = Math.hypot(previous[0][0] - previous[1][0], previous[0][1] - previous[1][1]);
        const afterDistance = Math.hypot(after[0][0] - after[1][0], after[0][1] - after[1][1]);
        if (afterDistance > 4) this.change(0, 0, beforeDistance / afterDistance);
      } else {
        this.change((current[0] - event.clientX) * 0.0065, (event.clientY - current[1]) * 0.006, 1);
      }
    });
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
      this.canvas.addEventListener(type, (event) => {
        this.drag.delete(event.pointerId);
        if (!this.drag.size) this.canvas.classList.remove('dragging');
      });
    }
    this.canvas.addEventListener('wheel', (event) => {
      event.preventDefault();
      this.change(0, 0, Math.exp(Math.max(-90, Math.min(90, event.deltaY)) * 0.002));
    }, { passive: false });
    this.canvas.addEventListener('keydown', (event) => {
      const keys = {
        ArrowLeft: [-.13, 0, 1], ArrowRight: [.13, 0, 1],
        ArrowUp: [0, .12, 1], ArrowDown: [0, -.12, 1],
        '+': [0, 0, .9], '=': [0, 0, .9], '-': [0, 0, 1.1]
      };
      if (!keys[event.key]) return;
      event.preventDefault();
      this.change(...keys[event.key]);
    });
  }

  change(azimuth, elevation, zoom) {
    this.goal.azimuth += azimuth;
    this.goal.elevation = Math.max(.12, Math.min(1.544, this.goal.elevation + elevation));
    this.goal.radius = Math.max(3.85, Math.min(10.6, this.goal.radius * zoom));
    this.onOrbit();
  }

  setCamera(name) {
    const view = VIEWS[name];
    const shift = Math.atan2(Math.sin(view.azimuth - this.orbit.azimuth), Math.cos(view.azimuth - this.orbit.azimuth));
    this.goal = { ...view, azimuth: this.orbit.azimuth + shift };
    this.dirty = true;
  }

  resize(width, height) {
    this.camera.aspect = width / Math.max(1, height);
    this.renderer.setSize(width, height, false);
    this.dirty = true;
  }

  setMode(mode) {
    this.mode = mode;
    const analysis = mode === 'stream';
    this.streamlines.object.visible = analysis;
    this.analysisPlate.visible = analysis;
    this.lastLineTime = -1;
    this.dirty = true;
  }

  setStudy(study) {
    if (this.study.projection !== study.projection || this.study.overlay !== study.overlay || this.study.upper !== study.upper) this.dirty = true;
    this.study = study;
  }

  reset() {
    this.basinEffects.wake.reset();
    this.lastLineTime = -1;
    this.dirty = true;
  }

  render(dt, t, pump, outlets, running, surge) {
    const ease = 1 - Math.exp(-dt * 9);
    let moving = false;
    for (const key of ['azimuth', 'elevation', 'radius', 'targetY']) {
      const diff = this.goal[key] - this.orbit[key];
      if (Math.abs(diff) > 0.0006) {
        this.orbit[key] += diff * ease;
        moving = true;
      } else this.orbit[key] = this.goal[key];
    }
    if (!this.dirty && !moving && !running) return;
    const { azimuth, elevation, radius, targetY } = this.orbit;
    const h = Math.cos(elevation);
    const dx = h * Math.sin(azimuth);
    const dz = h * Math.cos(azimuth);
    const dy = Math.sin(elevation);
    const maxR = Math.min(5.87 / Math.max(.01, Math.abs(dx)), 11.8 / Math.max(.01, Math.abs(dz)), (5.55 - targetY) / Math.max(.01, dy));
    const r = Math.min(radius, maxR);
    const close = Math.max(0, 1.5 - this.camera.aspect);
    this.camera.fov = 46 + 12 * Math.max(0, elevation - .46) + close * 17 + Math.max(0, 5.1 - r) * 4;
    this.camera.position.set(r * dx, targetY + r * dy, r * dz);
    this.camera.lookAt(0, targetY, 0);
    this.room.overhead.visible = elevation < 1.12;
    this.camera.updateProjectionMatrix();
    const elapsed = running ? dt : 0;
    this.water.update(elapsed, pump * Math.max(...outlets.map(Math.abs)), surge * pump);
    this.basinEffects.update(t, pump, outlets, this.mode === 'stream', elapsed, surge);
    if (this.mode === 'stream' && (this.lastLineTime < 0 || Math.abs(t - this.lastLineTime) > .22)) {
      this.streamlines.update();
      this.lastLineTime = t;
    }
    this.projections.update(elapsed, t, {mode:this.study.projection, level:.85, overlay:this.study.overlay});
    this.spatialStudy.update(t, this.study.sectors, this.study.boil, this.study.upper, this.mode === 'sound');
    this.room.props.traverse(object => {
      if (object.name === 'Proposed upper main') object.visible = this.study.upper;
    });
    this.renderer.render(this.scene, this.camera);
    this.dirty = false;
  }
}
