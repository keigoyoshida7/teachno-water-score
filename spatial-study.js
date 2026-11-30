import * as THREE from './three.module.js';

// Proposed positions, shown as a discussion aid rather than an acoustic prediction.
export class SpatialStudy {
  constructor(scene, speakers, flow) {
    this.group = new THREE.Group();
    this.flow = flow;
    this.markers = [];
    for (const speaker of speakers) {
      const color = speaker.layer === 'upper' ? 0xe9c79b : 0xb4d69b;
      const beacon = new THREE.Mesh(new THREE.SphereGeometry(.16,10,7), new THREE.MeshBasicMaterial({color,depthTest:false}));
      beacon.position.set(...speaker.position);
      const label = this.label(String(speaker.id).padStart(2,'0'), color);
      label.position.copy(beacon.position);
      label.position.y += .43;
      this.group.add(beacon, label);
      this.markers.push(beacon);
    }
    const lower = speakers.filter(s => s.layer === 'lower').map(s => new THREE.Vector3(...s.position));
    lower.push(lower[0]);
    const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(lower),
      new THREE.LineDashedMaterial({color:0x99b887,transparent:true,opacity:.56,dashSize:.3,gapSize:.2,depthTest:false}));
    line.computeLineDistances();
    this.group.add(line);
    this.objects = new THREE.InstancedMesh(new THREE.SphereGeometry(.14,10,6),
      new THREE.MeshBasicMaterial({color:0xd8e6bc,depthTest:false}),13);
    this.objects.frustumCulled=false;
    this.group.add(this.objects);
    this.rising = new THREE.InstancedMesh(new THREE.SphereGeometry(.18,10,6),
      new THREE.MeshBasicMaterial({color:0xefce9a,transparent:true,opacity:.8,depthTest:false}),4);
    this.rising.frustumCulled=false;
    this.group.add(this.rising);
    this.transform = new THREE.Object3D();
    this.group.visible=false;
    this.group.renderOrder=12;
    scene.add(this.group);
  }

  label(text, color) {
    const canvas = document.createElement('canvas');
    canvas.width=128; canvas.height=64;
    const ctx=canvas.getContext('2d');
    ctx.fillStyle='#0a100bd9';
    ctx.fillRect(0,0,128,64);
    ctx.fillStyle=new THREE.Color(color).getStyle();
    ctx.font='36px "Yu Mincho", serif';
    ctx.textAlign='center';
    ctx.textBaseline='middle';
    ctx.fillText(text,64,34);
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({map:new THREE.CanvasTexture(canvas),depthTest:false}));
    sprite.scale.set(.72,.36,1);
    return sprite;
  }

  update(time, sectors, mist, extraction, visible) {
    this.group.visible=visible;
    if (!visible) return;
    for (let i=0;i<13;i++) {
      const {angle,radius}=this.flow.outlets[i];
      const a=angle+.12*Math.sin(time*.37+i);
      const sample=(angle+Math.PI/2+2*Math.PI)%(2*Math.PI)/(2*Math.PI)*sectors.length;
      const index=Math.floor(sample)%sectors.length;
      const weight=sample-Math.floor(sample);
      const value=sectors[index]*(1-weight)+sectors[(index+1)%sectors.length]*weight;
      this.transform.position.set(Math.cos(a)*radius/this.flow.outer*8,.60,Math.sin(a)*radius/this.flow.outer*8);
      this.transform.scale.setScalar(.35+2.8*value);
      this.transform.updateMatrix();
      this.objects.setMatrixAt(i,this.transform.matrix);
    }
    for (let i=0;i<4;i++) {
      const phase=(time*.12+i*.25)%1;
      const a=[-2.6,-.55,.65,2.5][i];
      const from=new THREE.Vector3(8.3*Math.cos(a),.75,8.3*Math.sin(a));
      const to=new THREE.Vector3(from.x<0?-5:5,6.6,11.4);
      this.transform.position.copy(from.lerp(to,Math.min(1,phase*(.65+.35*extraction))));
      this.transform.scale.setScalar(.1+mist);
      this.transform.updateMatrix();
      this.rising.setMatrixAt(i,this.transform.matrix);
    }
    this.objects.instanceMatrix.needsUpdate=true;
    this.rising.instanceMatrix.needsUpdate=true;
    this.rising.visible=mist>.01;
  }
}
