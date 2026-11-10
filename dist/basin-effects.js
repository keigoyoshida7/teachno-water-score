import * as THREE from './three.module.js';

const WATERLINE = .22;
const TAU = Math.PI * 2;

export class BasinEffects {
  constructor(flow, thermal) {
    this.flow = flow;
    this.thermal = thermal;
    this.scale = 3 / flow.outer;
    this.group = new THREE.Group();
    this.transform = new THREE.Object3D();
    this.tint = new THREE.Color();
    this.pumpMarks = [];
    const housing = new THREE.BoxGeometry(.112, .066, .14);
    const housingMaterial = new THREE.MeshStandardMaterial({ color: 0x4f5550, roughness: .48, metalness: .64 });
    const outlet = new THREE.BoxGeometry(.076, .013, .098);
    const outletMaterial = new THREE.MeshStandardMaterial({ color: 0x68716b, roughness: .38, metalness: .62 });
    const lamp = new THREE.BoxGeometry(.052, .006, .019);
    const head = new THREE.ConeGeometry(.036, .10, 12);
    head.rotateX(-Math.PI / 2);
    for (const { angle, radius } of flow.outlets) {
      const x = Math.cos(angle);
      const z = Math.sin(angle);
      const body = new THREE.Mesh(housing, housingMaterial);
      body.position.set(3.037 * x, WATERLINE + .055, 3.037 * z);
      body.rotation.y = -angle;
      this.group.add(body);
      const slot = new THREE.Mesh(outlet, outletMaterial);
      slot.position.set(radius * this.scale * x, WATERLINE - .003, radius * this.scale * z);
      slot.rotation.y = -angle;
      this.group.add(slot);
      const material = new THREE.MeshBasicMaterial({ color: 0x464c3d });
      const light = new THREE.Mesh(lamp, material);
      light.position.copy(body.position);
      light.position.y += .035;
      light.rotation.y = -angle;
      const pointer = new THREE.Mesh(head, material);
      pointer.position.set(radius * this.scale * x, WATERLINE + .047, radius * this.scale * z);
      this.group.add(light, pointer);
      this.pumpMarks.push({ angle, light, pointer });
    }

    const capGeometry = new THREE.SphereGeometry(1, 10, 5);
    this.caps = new THREE.InstancedMesh(capGeometry, new THREE.MeshStandardMaterial({
      color: 0xe1e8d0, roughness: .19, metalness: .31, emissive: 0x22291f
    }), thermal.bubbles.length);
    this.caps.frustumCulled = false;
    this.caps.count = 0;

    const ring = new THREE.RingGeometry(.79, 1, 22);
    ring.rotateX(-Math.PI / 2);
    this.rings = new THREE.InstancedMesh(ring, new THREE.MeshBasicMaterial({
      color: 0xe1e9cc, transparent: true, opacity: .71,
      depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide
    }), thermal.bubbles.length);
    this.rings.frustumCulled = false;
    this.rings.count = 0;
    this.rings.renderOrder = 6;
    this.group.add(this.caps, this.rings);

    const steamTexture = this.makeSteamTexture();
    this.steamPositions = new Float32Array(thermal.sites.length * 18 * 3);
    const steamGeometry = new THREE.BufferGeometry();
    steamGeometry.setAttribute('position', new THREE.BufferAttribute(this.steamPositions, 3).setUsage(THREE.DynamicDrawUsage));
    this.steam = new THREE.Points(steamGeometry, new THREE.PointsMaterial({
      map: steamTexture, color: 0xd8ded3, size: .46, transparent: true,
      opacity: 0, alphaTest: .003, depthWrite: false, sizeAttenuation: true
    }));
    this.steam.frustumCulled = false;
    this.steam.visible = false;
    this.steam.renderOrder = 7;
    this.group.add(this.steam);
  }

  makeSteamTexture() {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 64;
    const ctx = canvas.getContext('2d');
    const gradient = ctx.createRadialGradient(32, 32, 2, 32, 32, 32);
    gradient.addColorStop(0, 'rgba(255,255,255,.57)');
    gradient.addColorStop(.45, 'rgba(255,255,255,.22)');
    gradient.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, 64, 64);
    return new THREE.CanvasTexture(canvas);
  }

  update(time, master, levels, analysis) {
    for (let i = 0; i < this.pumpMarks.length; i++) {
      const { angle, light, pointer } = this.pumpMarks[i];
      const power = master * levels[i];
      const strength = Math.abs(power);
      light.material.color.set(power > .012 ? '#cce7a0' : power < -.012 ? '#f5b382' : '#464c3d');
      pointer.visible = analysis && strength > .012;
      pointer.scale.setScalar(.65 + strength * .75);
      pointer.rotation.y = -angle + (power >= 0 ? Math.PI : 0);
    }

    const transform = this.transform;
    let caps = 0;
    let rings = 0;
    for (const bubble of this.thermal.bubbles) {
      if (!bubble.active || bubble.phase < .76) continue;
      const phase = bubble.phase;
      const x = (bubble.x - .5) * this.scale;
      const z = (bubble.y - .5) * this.scale;
      if (!analysis && phase < 1.09) {
        const radius = bubble.radius * (1 + Math.max(0, phase - .76) * 2);
        transform.position.set(x, WATERLINE + .003, z);
        transform.scale.set(radius * 1.65, radius * .62, radius * 1.65);
        transform.updateMatrix();
        this.caps.setMatrixAt(caps++, transform.matrix);
      }
      if (phase >= 1) {
        const progress = phase - 1;
        const radius = .011 + .072 * progress;
        transform.position.set(x, WATERLINE + (analysis ? .016 : .003), z);
        transform.scale.set(radius, 1, radius);
        transform.updateMatrix();
        this.rings.setMatrixAt(rings, transform.matrix);
        this.rings.setColorAt(rings++, this.tint.setScalar((1 - progress) ** 1.4 * (.25 + .75 * bubble.size)));
      }
    }
    this.caps.count = caps;
    this.rings.count = rings;
    this.caps.instanceMatrix.needsUpdate = caps > 0;
    this.rings.instanceMatrix.needsUpdate = rings > 0;
    if (this.rings.instanceColor) this.rings.instanceColor.needsUpdate = rings > 0;

    this.steam.visible = !analysis && this.thermal.boil > .016;
    if (!this.steam.visible) return;
    this.steam.material.opacity = .125 * Math.sqrt(this.thermal.boil);
    let at = 0;
    for (const [site, location] of this.thermal.sites.entries()) {
      for (let i = 0; i < 18; i++) {
        const phase = (time * (.49 + (i % 5) * .035) + i / 18 + site * .31) % 1;
        const a = i * 2.39996 + time * .83 + site * TAU / 4;
        const reach = .04 + .26 * phase;
        this.steamPositions[at++] = (location.x - .5) * this.scale + Math.cos(a) * reach + .24 * phase ** 2;
        this.steamPositions[at++] = WATERLINE + .08 + .96 * phase;
        this.steamPositions[at++] = (location.y - .5) * this.scale + Math.sin(a) * reach;
      }
    }
    this.steam.geometry.attributes.position.needsUpdate = true;
  }
}
