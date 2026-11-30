import * as THREE from './three.module.js';

// Four removable one-cubic-metre stores are a proposal for the liquid-water strike.
export class WaterRecovery {
  constructor(scene) {
    this.group = new THREE.Group();
    this.liquids = [];
    this.traffic = [];
    this.transform = new THREE.Object3D();
    const white = new THREE.MeshStandardMaterial({color: 0x989d91, roughness: .55, transparent: true, opacity: .23, depthWrite: false});
    const steel = new THREE.MeshStandardMaterial({color: 0x58605a, metalness: .65, roughness: .42});
    const water = new THREE.MeshStandardMaterial({color: 0x627858, roughness: .16, metalness: .18});
    const base = new THREE.MeshStandardMaterial({color: 0x191e19, roughness: .85});
    const addBox = (width, height, depth, material, x, y, z) => {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth), material);
      mesh.position.set(x, y, z);
      this.group.add(mesh);
      return mesh;
    };
    for (let index = 0; index < 4; index++) {
      const x = 11.8;
      const z = -10.2 - index * 1.65;
      addBox(1.15, 1.05, .96, white, x, .72, z);
      addBox(1.24, .16, 1.07, base, x, .15, z);
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) addBox(.027, 1.12, .027, steel, x + .59 * sx, .75, z + .50 * sz);
      }
      for (const y of [.27, .61, .95, 1.28]) {
        addBox(1.20, .025, .025, steel, x, y, z - .5);
        addBox(1.20, .025, .025, steel, x, y, z + .5);
        addBox(.025, .025, 1.0, steel, x - .59, y, z);
        addBox(.025, .025, 1.0, steel, x + .59, y, z);
      }
      const fluid = addBox(1.08, 1.00, .88, water, x, .72, z);
      this.liquids.push(fluid);
    }
    const paths = [
      [[7.40, .18, -3.0], [8.7, .18, -3.0], [9.45,.18,-6.5], [9.45,.18,-10.2], [11.8,.3,-10.2]],
      [[6.2,.18,-5.15],[8.65,.18,-5.15],[9.45,.18,-7.1]],
      [[11.8,.30,-10.2],[11.8,.30,-15.15]]
    ];
    this.overlay = new THREE.Group();
    const pipe = new THREE.MeshStandardMaterial({color:0x242e30,roughness:.5,metalness:.35});
    for (const points of paths) {
      const curve = new THREE.CatmullRomCurve3(points.map(p => new THREE.Vector3(...p)), false, 'centripetal');
      this.group.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 42, .055, 8, false), pipe));
      const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(curve.getPoints(60)),
        new THREE.LineBasicMaterial({color:0x70b6c4,transparent:true,opacity:.85,depthTest:false}));
      line.renderOrder = 10;
      this.overlay.add(line);
      const dots = new THREE.InstancedMesh(new THREE.SphereGeometry(.075, 7, 5), new THREE.MeshBasicMaterial({color:0x99e0e7,depthTest:false}), 7);
      dots.frustumCulled = false;
      this.overlay.add(dots);
      this.traffic.push({curve,dots});
    }
    this.group.add(this.overlay);
    scene.add(this.group);
    this.overlay.visible = false;
  }

  update(time, fill, draining, overlay) {
    const retained = window.TEA_CONFIG.waterVolumeLitres * (1 - fill);
    for (let i = 0; i < this.liquids.length; i++) {
      const amount = Math.max(0, Math.min(1, (retained - i * 1000) / 1000));
      const mesh = this.liquids[i];
      mesh.visible = amount > .001;
      mesh.scale.y = Math.max(.001, amount);
      mesh.position.y = .22 + amount / 2;
    }
    this.overlay.visible = overlay;
    for (const {curve,dots} of this.traffic) {
      dots.visible = draining && fill > .001;
      if (!dots.visible) continue;
      for (let index = 0; index < 7; index++) {
        const at = (time * .18 + index / 7) % 1;
        this.transform.position.copy(curve.getPointAt(at));
        this.transform.scale.setScalar(1);
        this.transform.updateMatrix();
        dots.setMatrixAt(index, this.transform.matrix);
      }
      dots.instanceMatrix.needsUpdate = true;
    }
  }
}
