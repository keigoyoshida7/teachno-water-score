import * as THREE from './three.module.js';

const SOURCE_RADIUS = 8.30;
const SOURCE_HEIGHT = 0.75;
const SOURCE_ANGLES = [-2.60, -0.55, 0.65, 2.50];
const PARTICLE_COUNT = 420;
const COLLECTORS = [new THREE.Vector3(-5, 6.6, 11.4), new THREE.Vector3(5, 6.6, 11.4)];
const UP = new THREE.Vector3(0, 1, 0);
const clamp = value => Math.max(0, Math.min(1, value));

function tube(group, coordinates, radius, material) {
  const points = coordinates.map(p => new THREE.Vector3(...p));
  const curve = new THREE.CatmullRomCurve3(points, false, 'centripetal', 0.25);
  const mesh = new THREE.Mesh(new THREE.TubeGeometry(curve, points.length * 8, radius, 9, false), material);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  group.add(mesh);
  return curve;
}

function block(group, dimensions, material, x, y, z) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(...dimensions), material);
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  group.add(mesh);
  return mesh;
}

function plumeTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 96;
  const context = canvas.getContext('2d');
  const gradient = context.createRadialGradient(48, 48, 1, 48, 48, 47);
  gradient.addColorStop(0, 'rgba(255,255,255,.62)');
  gradient.addColorStop(0.24, 'rgba(255,255,255,.48)');
  gradient.addColorStop(0.52, 'rgba(255,255,255,.26)');
  gradient.addColorStop(0.80, 'rgba(255,255,255,.075)');
  gradient.addColorStop(1, 'rgba(255,255,255,0)');
  context.fillStyle = gradient;
  context.fillRect(0, 0, 96, 96);
  const pixels = context.getImageData(0, 0, 96, 96);
  for (let y = 0; y < 96; y++) {
    for (let x = 0; x < 96; x++) {
      const eddies = 0.76 + 0.14 * Math.sin(x * 0.13 + Math.sin(y * 0.18) * 1.8)
        + 0.10 * Math.sin(y * 0.11 - Math.cos(x * 0.20) * 1.4);
      pixels.data[(y * 96 + x) * 4 + 3] *= eddies;
    }
  }
  context.putImageData(pixels, 0, 0);
  const texture = new THREE.CanvasTexture(canvas);
  return texture;
}

export class Atmosphere {
  constructor(scene, thermal) {
    this.thermal = thermal;
    this.group = new THREE.Group();
    this.group.name = 'Proposed mist recovery system';
    scene.add(this.group);
    this.systems = new THREE.Group();
    this.systems.name = 'Illustrative air and condensed water paths';
    scene.add(this.systems);
    this.sources = SOURCE_ANGLES.map(angle => new THREE.Vector3(
      SOURCE_RADIUS * Math.cos(angle), SOURCE_HEIGHT, SOURCE_RADIUS * Math.sin(angle)
    ));
    this.parcels = Array.from({ length: PARTICLE_COUNT }, () => ({
      position: new THREE.Vector3(), velocity: new THREE.Vector3(), age: 0,
      lifetime: 0, size: 0, opacity: 0, seed: 0, active: false,
    }));
    this._position = new Float32Array(PARTICLE_COUNT * 3);
    this._opacity = new Float32Array(PARTICLE_COUNT);
    this._size = new Float32Array(PARTICLE_COUNT);
    this._target = new THREE.Vector3();
    this._direction = new THREE.Vector3();
    this._arrows = [];
    this._buildHardware();
    this._buildCloud();
    this.reset();
  }

  _buildHardware() {
    const metal = new THREE.MeshStandardMaterial({ color: '#343d3d', roughness: 0.55, metalness: 0.58 });
    const casing = new THREE.MeshStandardMaterial({ color: '#58615c', roughness: 0.62, metalness: 0.35 });
    const grille = new THREE.MeshStandardMaterial({ color: '#0e1515', roughness: 0.85 });
    const liquid = new THREE.MeshStandardMaterial({ color: '#4e7178', roughness: 0.50, metalness: 0.48 });
    const airPaths = [];
    for (const collector of COLLECTORS) {
      const sign = Math.sign(collector.x);
      block(this.group, [3.7, 0.38, 0.6], metal, collector.x, collector.y + 0.03, collector.z + 0.16);
      block(this.group, [3.45, 0.23, 0.028], grille, collector.x, collector.y, collector.z - 0.15);
      for (let i = 0; i < 18; i++) {
        block(this.group, [0.035, 0.24, 0.055], casing,
          collector.x - 1.60 + i * 3.2 / 17, collector.y, collector.z - 0.17);
      }
      const path = [
        [collector.x, 6.68, 11.72], [sign * 10.5, 6.68, 11.72],
        [sign * 11, 6.68, 11.2], [sign * 11, 6.68, -8.1],
        [sign * 11, 6.2, -8.5], [sign * 11, 1.45, -8.5],
      ];
      if (sign < 0) path.push([-10.4, 1.45, -9.1], [9.5, 1.45, -9.1], [10, 1.45, -8.5]);
      else path.push([10.55, 1.45, -8.5]);
      airPaths.push(path);
      tube(this.group, path, 0.145, metal);
    }

    // Dedicated, proposed demister/condenser, independent of the building ventilation.
    block(this.group, [1.15, 1.85, 1.12], casing, 10, 1.02, -8.5);
    block(this.group, [0.9, 0.95, 0.045], grille, 10, 1.15, -7.92);
    for (let i = 0; i < 12; i++) block(this.group, [0.84, 0.025, 0.04], metal, 10, 0.74 + i * 0.07, -7.88);
    block(this.group, [0.22, 0.22, 0.035], metal, 10.32, 1.77, -7.91);
    const light = new THREE.MeshBasicMaterial({ color: '#7a9e80', toneMapped: false });
    this.indicator = block(this.group, [0.025, 0.06, 0.015], light, 10.32, 1.77, -7.88);
    const returnPath = [[10, 0.17, -7.85], [10, 0.17, -5.5], [8.8, 0.17, -4.7], [7.4, 0.17, -0.5]];
    tube(this.group, returnPath, 0.036, liquid);

    const pathMaterial = color => new THREE.LineBasicMaterial({
      color, transparent: true, opacity: 0.82, depthTest: false, depthWrite: false, toneMapped: false,
    });
    for (const path of airPaths) this._diagram(path, 0xa9b382, pathMaterial(0xa9b382));
    this._diagram(returnPath, 0x8bbec9, pathMaterial(0x8bbec9));
    for (const source of this.sources) {
      const collector = COLLECTORS[source.x < 0 ? 0 : 1];
      this._diagram([
        [source.x, source.y + 0.1, source.z], [source.x * 0.94, 3.1, source.z + 0.7],
        [collector.x, 5.8, 8], [collector.x, collector.y, collector.z - 0.35],
      ], 0xa9b382, pathMaterial(0xa9b382));
    }
    this.systems.visible = false;
  }

  _diagram(coordinates, color, material) {
    const curve = new THREE.CatmullRomCurve3(coordinates.map(p => new THREE.Vector3(...p)), false, 'centripetal', 0.25);
    const geometry = new THREE.BufferGeometry().setFromPoints(curve.getPoints(56));
    const line = new THREE.Line(geometry, material);
    line.renderOrder = 20;
    this.systems.add(line);
    for (const fraction of [0.23, 0.58, 0.85]) {
      const cone = new THREE.Mesh(new THREE.ConeGeometry(0.10, 0.30, 6),
        new THREE.MeshBasicMaterial({ color, depthTest: false, depthWrite: false, transparent: true, opacity: 0.8, toneMapped: false }));
      cone.renderOrder = 21;
      this.systems.add(cone);
      this._arrows.push({ cone, curve, fraction });
    }
  }

  _buildCloud() {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(this._position, 3).setUsage(THREE.DynamicDrawUsage));
    geometry.setAttribute('aOpacity', new THREE.BufferAttribute(this._opacity, 1).setUsage(THREE.DynamicDrawUsage));
    geometry.setAttribute('aSize', new THREE.BufferAttribute(this._size, 1).setUsage(THREE.DynamicDrawUsage));
    const material = new THREE.ShaderMaterial({
      uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {
        map: { value: plumeTexture() }, viewportHeight: { value: 900 },
        mistColor: { value: new THREE.Color('#b3c6ba') },
      }]),
      vertexShader: `
        attribute float aOpacity;
        attribute float aSize;
        uniform float viewportHeight;
        varying float parcelOpacity;
        #include <fog_pars_vertex>
        void main() {
          vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * mvPosition;
          gl_PointSize = min(190.0, aSize * viewportHeight * projectionMatrix[1][1] * 0.5 / max(0.1, -mvPosition.z));
          parcelOpacity = aOpacity;
          #include <fog_vertex>
        }`,
      fragmentShader: `
        uniform sampler2D map;
        uniform vec3 mistColor;
        varying float parcelOpacity;
        #include <fog_pars_fragment>
        void main() {
          float opacity = texture2D(map, gl_PointCoord).a * parcelOpacity;
          if (opacity < 0.001) discard;
          gl_FragColor = vec4(mistColor, opacity);
          #include <fog_fragment>
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
      transparent: true, depthWrite: false, depthTest: true, fog: true,
    });
    this.cloud = new THREE.Points(geometry, material);
    this.cloud.frustumCulled = false;
    this.cloud.renderOrder = 7;
    this.group.add(this.cloud);
  }

  reset() {
    this._clock = 0;
    this._pending = 0;
    this._seed = 5281;
    this._count = 0;
    this._opacity.fill(0);
    this._size.fill(0);
    for (const parcel of this.parcels) parcel.active = false;
    this.systems.visible = false;
    this.cloud.geometry.attributes.aOpacity.needsUpdate = true;
    this.cloud.geometry.attributes.aSize.needsUpdate = true;
  }

  _random() {
    this._seed = (Math.imul(1664525, this._seed) + 1013904223) >>> 0;
    return this._seed / 4294967296;
  }

  _spawn(parcel, sourceIndex, intensity) {
    const source = this.sources[sourceIndex];
    const spread = this._random() * Math.PI * 2;
    parcel.position.copy(source).add(new THREE.Vector3(0.14 * Math.cos(spread), 0, 0.14 * Math.sin(spread)));
    parcel.velocity.set((this._random() - 0.5) * 0.12, 0.28 + 0.25 * this._random(), (this._random() - 0.5) * 0.12);
    parcel.age = 0;
    parcel.lifetime = 15 + 7 * this._random();
    parcel.size = 0.50 + 0.36 * this._random();
    parcel.opacity = 0.035 + 0.035 * intensity;
    parcel.seed = this._random() * Math.PI * 2;
    parcel.active = true;
  }

  update(dt, { extraction = 0, mist = 0, boil = this.thermal?.boil || 0, fill = 1, overlay = false } = {}) {
    const step = Math.min(0.05, Math.max(0, dt));
    const capture = clamp(extraction);
    const source = clamp(fill) * Math.max(clamp(mist), 0.55 * clamp(boil));
    this._clock += step;
    this._pending += step * source * 22;
    this.indicator.material.color.set(capture > 0.05 ? '#94bca0' : '#34483c');
    this.systems.visible = overlay;
    let count = 0;
    for (let i = 0; i < this.parcels.length; i++) {
      const parcel = this.parcels[i];
      if (!parcel.active && this._pending >= 1) {
        this._spawn(parcel, Math.floor(this._random() * this.sources.length), source);
        this._pending -= 1;
      }
      if (parcel.active) {
        parcel.age += step;
        const target = COLLECTORS[parcel.position.x < 0 ? 0 : 1];
        this._direction.subVectors(target, parcel.position);
        const distance = this._direction.length();
        const steering = capture * (0.28 + 0.72 / (1 + distance * 0.12));
        this._direction.multiplyScalar(1 / Math.max(distance, 0.05));
        const speed = 0.40 + 1.15 * capture;
        const vx = this._direction.x * speed * steering + 0.11 * Math.sin(this._clock * 0.51 + parcel.seed);
        const vz = this._direction.z * speed * steering + 0.07 * Math.cos(this._clock * 0.43 + parcel.seed);
        const vy = 0.36 * (1 - steering) + this._direction.y * speed * steering;
        const response = 1 - Math.exp(-step * 1.7);
        parcel.velocity.lerp(this._target.set(vx, vy, vz), response);
        parcel.position.addScaledVector(parcel.velocity, step);
        parcel.active = parcel.age < parcel.lifetime && parcel.position.y < 14.2 && !(capture > 0 && distance < 0.62);
        const fadeIn = Math.min(1, parcel.age / 0.7);
        const fadeOut = Math.min(1, (parcel.lifetime - parcel.age) / 4.5);
        const nearCollector = capture > 0 ? Math.min(1, distance / 1.1) : 1;
        this._opacity[i] = parcel.active ? parcel.opacity * fadeIn * fadeOut * nearCollector : 0;
        this._size[i] = parcel.size + Math.min(2.1, parcel.age * 0.115);
        this._position[i * 3] = parcel.position.x;
        this._position[i * 3 + 1] = parcel.position.y;
        this._position[i * 3 + 2] = parcel.position.z;
        if (parcel.active) count++;
      } else this._opacity[i] = 0;
    }
    this._pending = Math.min(1, this._pending);
    this._count = count;
    for (const attribute of ['position', 'aOpacity', 'aSize']) this.cloud.geometry.attributes[attribute].needsUpdate = true;
    this.cloud.material.uniforms.viewportHeight.value = (window.innerHeight || 900) * Math.min(window.devicePixelRatio || 1, 1.6);
    for (const arrow of this._arrows) {
      const fraction = (arrow.fraction + this._clock * 0.055) % 1;
      arrow.cone.position.copy(arrow.curve.getPointAt(fraction));
      arrow.cone.quaternion.setFromUnitVectors(UP, arrow.curve.getTangentAt(fraction).normalize());
    }
  }

  get visibleCount() { return this._count; }
  get particleCount() { return this._count; }
  get clear() { return this._count === 0; }
}
