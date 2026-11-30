import * as THREE from './three.module.js';

const TAU = 2 * Math.PI;
const clamp = (value, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, value));

const VERTEX = `
  varying vec2 textileUV;
  varying vec3 worldPoint;
  void main() {
    textileUV = uv;
    vec4 point = modelMatrix * vec4(position, 1.);
    worldPoint = point.xyz;
    gl_Position = projectionMatrix * viewMatrix * point;
  }
`;

const FRAGMENT = `
  precision highp float;
  varying vec2 textileUV;
  varying vec3 worldPoint;
  uniform sampler2D displacement;
  uniform sampler2D velocityField;
  uniform float clock;
  uniform float brightness;
  uniform float basinMapping;
  uniform float domainWidth;
  uniform float sourceAngle;
  uniform float sourceSpan;
  uniform float innerFraction;
  uniform float outerFraction;

  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
  }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3. - 2. * f);
    return mix(mix(hash(i), hash(i + vec2(1., 0.)), f.x),
               mix(hash(i + vec2(0., 1.)), hash(i + vec2(1., 1.)), f.x), f.y);
  }
  void main() {
    vec2 uv = textileUV;
    float angle = sourceAngle + (uv.x - .5) * sourceSpan;
    float radius = mix(innerFraction + .015, outerFraction - .015, uv.y);
    vec2 fieldPoint = .5 + radius * vec2(cos(angle), sin(angle));
    if (basinMapping > .5) fieldPoint = worldPoint.xz / domainWidth + .5;
    vec4 texel = texture2D(displacement, fieldPoint);
    vec2 d = (texel.rb * 65280. + texel.ga * 255.) / 65535. * .56 - .28;
    vec2 q = (fieldPoint - .5 + d) * domainWidth;
    vec2 sensed = texture2D(velocityField, fieldPoint).rg;
    float speed = sensed.r;
    float strain = sensed.g;
    vec2 warped = q + .27 * vec2(noise(q * 2.3 + 2.7), noise(q * 2.9 - 4.1));
    float folds = noise(warped * 4.8 + vec2(clock * .018, 2.8));
    float vein = 1. - smoothstep(.008, .062, abs(folds - .49));
    float broken = .2 + .8 * noise(warped * 2.7 + 8.);
    float cloud = noise(q * 1.1 + 9.7);
    float fine = noise(q * 18. + clock * .014);
    float light = vein * broken * (.43 + .57 * cloud) + .21 * speed + .25 * strain;
    vec3 color = vec3(.031, .057, .014) * (.25 + .75 * cloud);
    color += vec3(.25, .32, .115) * (.17 + .58 * cloud) * (.42 + .58 * fine);
    color += vec3(.75, .78, .51) * light * .88;
    float fade = smoothstep(0., .035, uv.x) * smoothstep(0., .035, 1. - uv.x);
    fade *= smoothstep(0., .035, uv.y) * smoothstep(0., .035, 1. - uv.y);
    float alpha = brightness * (.17 + .67 * clamp(light + .30 * cloud, 0., 1.));
    if (basinMapping < .5) {
      float weave = sin(uv.x * 930.) * sin(uv.y * 760.);
      color *= .94 + .06 * weave;
      alpha = .035 + alpha * .83;
    } else {
      color *= .64;
      alpha *= .36;
    }
    gl_FragColor = vec4(color * brightness, alpha * fade);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

function rod(group, start, end, material, radius = .015) {
  const delta = new THREE.Vector3().subVectors(end, start);
  const object = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, delta.length(), 7), material);
  object.position.copy(start).add(end).multiplyScalar(.5);
  object.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), delta.normalize());
  group.add(object);
  return object;
}

function curvedPanel(radius, angle, span, bottom, height) {
  const columns = 36;
  const rows = 12;
  const positions = [];
  const uv = [];
  const indices = [];
  for (let row = 0; row <= rows; row++) {
    for (let column = 0; column <= columns; column++) {
      const u = column / columns;
      const v = row / rows;
      const a = angle + (u - .5) * span;
      const pleat = .016 * Math.sin(u * Math.PI * 32);
      positions.push((radius + pleat) * Math.cos(a), bottom + height * v, (radius + pleat) * Math.sin(a));
      uv.push(u, v);
      if (row < rows && column < columns) {
        const i = row * (columns + 1) + column;
        indices.push(i, i + 1, i + columns + 1, i + 1, i + columns + 2, i + columns + 1);
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

export class ProjectionStudy {
  constructor(scene, flow, water) {
    this.flow = flow;
    this.water = water;
    this.outerRadius = 3;
    this.innerRadius = 1.5;
    this.surfaceY = .22;
    this.domainWidth = this.outerRadius / flow.outer;
    this.group = new THREE.Group();
    this.group.name = 'Box300 projection options, conceptual textile targets';
    scene.add(this.group);
    this.mode = 'off';
    this.surfaces = [];
    this.options = new Map();
    this.elapsed = 1;
    this.offsets = new Uint8Array(flow.n * flow.n * 4);
    this.field = new Uint8Array(flow.n * flow.n * 4);
    const texture = data => {
      const result = new THREE.DataTexture(data, flow.n, flow.n, THREE.RGBAFormat);
      result.minFilter = THREE.LinearFilter;
      result.magFilter = THREE.LinearFilter;
      result.generateMipmaps = false;
      return result;
    };
    this.displacement = texture(this.offsets);
    this.velocityTexture = texture(this.field);
    this.frameMaterial = new THREE.MeshStandardMaterial({color: 0x353b37, metalness: .55, roughness: .47});
    this.cableMaterial = new THREE.MeshStandardMaterial({color: 0x606662, metalness: .61, roughness: .48});
    this.caseMaterial = new THREE.MeshStandardMaterial({color: 0x252b29, metalness: .24, roughness: .66});
    this.makeScrim();
    this.makeSails();
    this.makeWater();
    this.update(0, 0, {mode: 'off', level: 0, overlay: false});
  }

  material(mapping, angle, span) {
    const material = new THREE.ShaderMaterial({
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
      side: THREE.DoubleSide,
      transparent: true,
      depthWrite: false,
      uniforms: {
        displacement: {value: this.displacement},
        velocityField: {value: this.velocityTexture},
        clock: {value: 0},
        brightness: {value: .8},
        basinMapping: {value: mapping ? 1 : 0},
        domainWidth: {value: this.domainWidth},
        sourceAngle: {value: angle},
        sourceSpan: {value: span},
        innerFraction: {value: this.flow.inner},
        outerFraction: {value: this.flow.outer},
      },
    });
    this.surfaces.push(material);
    return material;
  }

  option(name) {
    const group = new THREE.Group();
    group.name = name;
    const overlay = new THREE.Group();
    overlay.name = 'Schematic projection throws';
    group.add(overlay);
    this.group.add(group);
    this.options.set(name, {group, overlay});
    return {group, overlay};
  }

  projector(option, origin, target, corners) {
    const object = new THREE.Group();
    object.position.copy(origin);
    object.lookAt(target);
    const body = new THREE.Mesh(new THREE.BoxGeometry(.42, .23, .48), this.caseMaterial);
    const lens = new THREE.Mesh(new THREE.CylinderGeometry(.064, .064, .085, 18), new THREE.MeshBasicMaterial({color: 0xb7c5a0}));
    lens.rotation.x = Math.PI / 2;
    lens.position.set(.07, 0, .268);
    const foot = new THREE.Mesh(new THREE.BoxGeometry(.23, .08, .25), this.frameMaterial);
    foot.position.y = -.15;
    object.add(body, lens, foot);
    option.group.add(object);
    if (origin.y < 3.3) {
      rod(option.group, new THREE.Vector3(origin.x, .045, origin.z),
          new THREE.Vector3(origin.x, origin.y - .15, origin.z), this.frameMaterial, .021);
      const base = new THREE.Mesh(new THREE.BoxGeometry(.48, .06, .45), this.frameMaterial);
      base.position.set(origin.x, .03, origin.z);
      option.group.add(base);
    } else {
      rod(option.group, new THREE.Vector3(origin.x, origin.y + .17, origin.z),
          new THREE.Vector3(origin.x, 5.72, origin.z), this.cableMaterial, .009);
    }
    const points = [];
    for (const corner of corners) points.push(origin.x, origin.y, origin.z, corner.x, corner.y, corner.z);
    for (let i = 0; i < corners.length; i++) {
      const a = corners[i], b = corners[(i + 1) % corners.length];
      points.push(a.x, a.y, a.z, b.x, b.y, b.z);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
    option.overlay.add(new THREE.LineSegments(geometry, new THREE.LineBasicMaterial({
      color: 0x9eae85, transparent: true, opacity: .29, depthWrite: false,
    })));
  }

  makeScrim() {
    const option = this.option('scrim');
    const radius = this.outerRadius + .9;
    const angles = [0, Math.PI - .65, Math.PI + .65];
    const span = .56;
    const bottom = .4;
    const top = 2.7;
    for (const angle of angles) {
      const mesh = new THREE.Mesh(curvedPanel(radius, angle, span, bottom, top - bottom), this.material(false, angle, 1.5));
      mesh.renderOrder = 4;
      mesh.name = 'Freestanding gauze panel';
      option.group.add(mesh);
      const ends = [];
      for (const side of [-1, 1]) {
        const a = angle + side * span / 2;
        const x = radius * Math.cos(a), z = radius * Math.sin(a);
        const low = new THREE.Vector3(x, bottom, z), high = new THREE.Vector3(x, top, z);
        rod(option.group, new THREE.Vector3(x, .06, z), high, this.frameMaterial, .014);
        const foot = new THREE.Mesh(new THREE.BoxGeometry(.36, .055, .42), this.frameMaterial);
        foot.position.set(x, .0275, z);
        foot.rotation.y = -a;
        option.group.add(foot);
        ends.push(low, high);
      }
      for (const y of [bottom, top]) {
        const arc = Array.from({length: 25}, (_, j) => {
          const a = angle + (j / 24 - .5) * span;
          return new THREE.Vector3(radius * Math.cos(a), y, radius * Math.sin(a));
        });
        const curve = new THREE.CatmullRomCurve3(arc);
        option.group.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 36, .013, 6, false), this.frameMaterial));
      }
      const projectorX = Math.sign(Math.cos(angle)) * 5.48;
      const target = new THREE.Vector3(radius * Math.cos(angle), 1.55, radius * Math.sin(angle));
      const origin = new THREE.Vector3(projectorX, 2.95, target.z + (angle < Math.PI / 2 ? -.45 : .45));
      this.projector(option, origin, target, [ends[0], ends[2], ends[3], ends[1]]);
    }
  }

  makeSails() {
    const option = this.option('sails');
    const designs = [
      {x: -3.8, y: 4.15, z: -.8, width: 2.25, height: 1.6, tilt: -1.18, yaw: 0},
      {x: 0, y: 4.25, z: 4.2, width: 2.4, height: 1.6, tilt: -1.28, yaw: 0},
      {x: 3.8, y: 4.15, z: -.8, width: 2.25, height: 1.6, tilt: -1.18, yaw: 0},
    ];
    for (const [i, design] of designs.entries()) {
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(design.width, design.height, 12, 8), this.material(false, i * TAU / 3, 2.4));
      mesh.position.set(design.x, design.y, design.z);
      mesh.rotation.set(design.tilt, design.yaw, 0);
      mesh.name = 'Inclined suspended textile plane';
      mesh.renderOrder = 4;
      option.group.add(mesh);
      mesh.updateMatrixWorld(true);
      const corners = [
        new THREE.Vector3(-design.width / 2, -design.height / 2, 0),
        new THREE.Vector3(design.width / 2, -design.height / 2, 0),
        new THREE.Vector3(design.width / 2, design.height / 2, 0),
        new THREE.Vector3(-design.width / 2, design.height / 2, 0),
      ].map(point => point.applyMatrix4(mesh.matrixWorld));
      for (let edge = 0; edge < corners.length; edge++) {
        rod(option.group, corners[edge], corners[(edge + 1) % corners.length], this.frameMaterial, .016);
        const anchor = corners[edge].clone();
        anchor.y = 5.72;
        rod(option.group, corners[edge], anchor, this.cableMaterial, .006);
      }
      const origin = new THREE.Vector3(i === 0 ? -5.5 : 5.5, 5.15, i === 1 ? 2.8 : -2.8);
      this.projector(option, origin, mesh.position.clone(), corners);
    }
  }

  makeWater() {
    const option = this.option('water');
    const ring = new THREE.Mesh(new THREE.RingGeometry(this.innerRadius + .014, this.outerRadius - .014, 192, 16), this.material(true, 0, TAU));
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = this.surfaceY + .007;
    ring.renderOrder = 5;
    ring.name = 'Approximate low-contrast water projection';
    option.group.add(ring);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const center = new THREE.Vector3(sx * 1.15, this.surfaceY, sz * 1.15);
      const origin = new THREE.Vector3(sx * 5.55, 5.15, sz * 2.8);
      const corners = [[-1.65, -1.65], [1.65, -1.65], [1.65, 1.65], [-1.65, 1.65]].map(([x, z]) =>
        new THREE.Vector3(center.x + x, center.y, center.z + z));
      this.projector(option, origin, center, corners);
    }
  }

  updateField() {
    const {n, mask, ux, uy} = this.flow;
    const {dx, dy} = this.water;
    for (let i = 0; i < mask.length; i++) {
      const encodedX = Math.round((clamp(dx[i] / .56 + .5)) * 65535);
      const encodedY = Math.round((clamp(dy[i] / .56 + .5)) * 65535);
      const at = i * 4;
      this.offsets[at] = encodedX >> 8;
      this.offsets[at + 1] = encodedX & 255;
      this.offsets[at + 2] = encodedY >> 8;
      this.offsets[at + 3] = encodedY & 255;
      if (!mask[i]) continue;
      const west = mask[i - 1] ? i - 1 : i;
      const east = mask[i + 1] ? i + 1 : i;
      const north = mask[i - n] ? i - n : i;
      const south = mask[i + n] ? i + n : i;
      const strain = Math.hypot(ux[east] - ux[west], uy[south] - uy[north],
        .5 * (uy[east] - uy[west] + ux[south] - ux[north]));
      this.field[at] = 255 * clamp(Math.hypot(ux[i], uy[i]) / .043);
      this.field[at + 1] = 255 * clamp(strain / .024);
      this.field[at + 3] = 255;
    }
    this.displacement.needsUpdate = true;
    this.velocityTexture.needsUpdate = true;
  }

  update(dt, t, {mode = 'off', level = .8, overlay = false} = {}) {
    const active = this.options.has(mode) ? mode : 'off';
    this.mode = active;
    this.group.visible = active !== 'off';
    for (const [name, option] of this.options) {
      option.group.visible = name === active;
      option.overlay.visible = Boolean(overlay);
    }
    if (!this.group.visible) return;
    for (const material of this.surfaces) {
      material.uniforms.brightness.value = clamp(Number.isFinite(level) ? level : .8);
      material.uniforms.clock.value = Number.isFinite(t) ? t : this.water.time;
    }
    this.elapsed += Math.max(0, dt);
    if (this.elapsed >= .05 || this.previousMode !== active) {
      this.updateField();
      this.elapsed = 0;
    }
    this.previousMode = active;
  }
}
