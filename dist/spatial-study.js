import * as THREE from './three.module.js';

const TAU = 2 * Math.PI;
const BASIN_RADIUS = 3;
const WATERLINE = .22;
const unit = value => Math.max(0, Math.min(1, Number(value) || 0));

// Proposed sound objects and speaker positions for the Box300 discussion view.
export class SpatialStudy {
  constructor(scene, speakers, flow) {
    this.group = new THREE.Group();
    this.group.name = 'Box300 spatial-audio study';
    this.flow = flow;
    this.speakers = [];
    const beaconGeometry = new THREE.SphereGeometry(.085, 10, 7);
    for (const speaker of speakers) {
      const color = speaker.layer === 'upper' ? 0xe9c79b : 0xb4d69b;
      const beacon = new THREE.Mesh(beaconGeometry, new THREE.MeshBasicMaterial({ color, depthTest: false }));
      beacon.position.set(...speaker.position);
      const label = this.label(String(speaker.id).padStart(2, '0'), color);
      label.position.copy(beacon.position);
      label.position.y += .28;
      this.group.add(beacon, label);
      this.speakers.push({ layer: speaker.layer, beacon, label });
    }

    const lower = speakers.filter(speaker => speaker.layer === 'lower')
      .map(speaker => new THREE.Vector3(...speaker.position));
    if (lower.length) {
      lower.push(lower[0].clone());
      const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(lower),
        new THREE.LineDashedMaterial({
          color: 0x99b887, transparent: true, opacity: .52,
          dashSize: .16, gapSize: .12, depthTest: false
        }));
      line.computeLineDistances();
      this.group.add(line);
    }

    this.objects = new THREE.InstancedMesh(new THREE.SphereGeometry(.07, 10, 6),
      new THREE.MeshBasicMaterial({ color: 0xd8e6bc, depthTest: false }), flow.outlets.length);
    this.objects.frustumCulled = false;
    this.objects.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.group.add(this.objects);
    this.rising = new THREE.InstancedMesh(new THREE.SphereGeometry(.09, 10, 6),
      new THREE.MeshBasicMaterial({
        color: 0xefce9a, transparent: true, opacity: .8, depthTest: false
      }), 4);
    this.rising.frustumCulled = false;
    this.rising.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.group.add(this.rising);
    this.transform = new THREE.Object3D();
    this.group.visible = false;
    this.group.renderOrder = 12;
    scene.add(this.group);
  }

  label(text, color) {
    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 64;
    const context = canvas.getContext('2d');
    context.fillStyle = '#0a100bd9';
    context.fillRect(0, 0, 128, 64);
    context.fillStyle = new THREE.Color(color).getStyle();
    context.font = '36px "Yu Mincho", serif';
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.fillText(text, 64, 34);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, depthTest: false }));
    sprite.scale.set(.48, .24, 1);
    return sprite;
  }

  update(time, sectors, boil, upperEnabled, visible) {
    this.group.visible = Boolean(visible);
    if (!visible) return;
    const clock = Number(time) || 0;
    const intensity = unit(boil);
    for (const speaker of this.speakers) {
      const enabled = speaker.layer === 'lower' || Boolean(upperEnabled);
      speaker.beacon.visible = enabled;
      speaker.label.visible = enabled;
    }

    for (let i = 0; i < this.flow.outlets.length; i++) {
      const { angle, radius } = this.flow.outlets[i];
      let activity = 0;
      if (sectors?.length) {
        const sample = ((angle + Math.PI / 2) % TAU + TAU) % TAU / TAU * sectors.length;
        const index = Math.floor(sample);
        const weight = sample - index;
        activity = unit(sectors[index]) * (1 - weight)
          + unit(sectors[(index + 1) % sectors.length]) * weight;
      }
      const bearing = angle + .08 * activity * Math.sin(clock * .37 + i);
      const distance = radius / this.flow.outer * BASIN_RADIUS;
      this.transform.position.set(Math.cos(bearing) * distance, WATERLINE + .12, Math.sin(bearing) * distance);
      this.transform.scale.setScalar(.35 + 2.6 * activity);
      this.transform.updateMatrix();
      this.objects.setMatrixAt(i, this.transform.matrix);
    }
    this.objects.instanceMatrix.needsUpdate = true;

    for (let i = 0; i < 4; i++) {
      const phase = ((clock * .12 + i * .25) % 1 + 1) % 1;
      const angle = -Math.PI / 4 + i * Math.PI / 2;
      const radius = 2.18 + .11 * Math.sin(phase * Math.PI);
      const height = WATERLINE + .16 + phase * (4.1 - WATERLINE - .16);
      this.transform.position.set(radius * Math.cos(angle), height, radius * Math.sin(angle));
      this.transform.scale.setScalar(intensity * (.30 + .85 * Math.sin(Math.PI * phase)));
      this.transform.updateMatrix();
      this.rising.setMatrixAt(i, this.transform.matrix);
    }
    this.rising.instanceMatrix.needsUpdate = true;
    this.rising.visible = Boolean(upperEnabled) && intensity > .01;
  }
}
