import * as THREE from './three.module.js';

// Schematic dimensions for the installation study, inferred from public venue imagery.
const WIDTH = 26;
const LENGTH = 38;
const HEIGHT = 15;
const DECK_HEIGHT = 0.247;
const HEADS = [-9, 0, 9].flatMap(z => [-9, -3, 3, 9].map(x => [x, 13.2, z]));
HEADS.push([0, 13.2, -4.5]);

function makeCanvas(width, height, draw) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  draw(canvas.getContext('2d'), width, height);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

function seededNoise(seed) {
  return () => {
    seed = (1664525 * seed + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

function makeSurfaceMap(kind, length = 12) {
  const noise = seededNoise(kind === 'wall' ? 29 : 41);
  return makeCanvas(1024, kind === 'wall' ? 512 : 1024, (ctx, width, height) => {
    ctx.fillStyle = kind === 'wall' ? '#32373a' : kind === 'deck' ? '#272826' : '#62645e';
    ctx.fillRect(0, 0, width, height);
    for (let i = 0; i < 12000; i++) {
      const opacity = 0.006 + noise() * 0.04;
      ctx.fillStyle = i % 2 === 0 ? `rgba(210,218,214,${opacity})` : `rgba(8,11,10,${opacity})`;
      ctx.fillRect(noise() * width, noise() * height, noise() * 3.3 + 0.4, noise() * 2.5 + 0.3);
    }
    if (kind === 'wall') {
      const bays = Math.round(length / 1.5);
      for (let bay = 0; bay < bays; bay++) {
        const x = bay * width / bays;
        ctx.fillStyle = bay % 3 === 0 ? 'rgba(176,183,188,.030)' : 'rgba(0,0,0,.035)';
        ctx.fillRect(x, 0, width / bays, height);
        ctx.fillStyle = '#222529';
        ctx.fillRect(x, 0, length > 18 ? 1 : 2, height);
        ctx.fillStyle = 'rgba(164,173,178,.13)';
        ctx.fillRect(x + 2, 0, 1, height);
      }
      for (const y of [145, 341]) {
        ctx.fillStyle = '#202429';
        ctx.fillRect(0, y, width, 2);
        ctx.fillStyle = 'rgba(142,154,162,.15)';
        ctx.fillRect(0, y + 2, width, 1);
      }
    } else {
      for (let i = 0; i < 220; i++) {
        const x = noise() * width;
        const y = noise() * height;
        ctx.strokeStyle = i % 2 ? 'rgba(216,215,201,.036)' : 'rgba(4,7,7,.045)';
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + (noise() - 0.5) * 38, y + (noise() - 0.5) * 25);
        ctx.stroke();
      }
      if (kind === 'deck') {
        ctx.fillStyle = 'rgba(2,3,2,.31)';
        for (let y = 0; y < height; y += 17) ctx.fillRect(0, y, width, 1);
      }
    }
  });
}

const standard = (color, roughness = 0.82, metalness = 0) => new THREE.MeshStandardMaterial({ color, roughness, metalness });

function mesh(group, geometry, material, x, y, z, shadows = true) {
  const object = new THREE.Mesh(geometry, material);
  object.position.set(x, y, z);
  object.castShadow = shadows;
  object.receiveShadow = true;
  group.add(object);
  return object;
}

function box(group, width, height, depth, material, x, y, z, shadows = true) {
  return mesh(group, new THREE.BoxGeometry(width, height, depth), material, x, y, z, shadows);
}

function cylinder(group, top, base, height, material, x, y, z, segments = 28) {
  return mesh(group, new THREE.CylinderGeometry(top, base, height, segments), material, x, y, z);
}

function rod(group, from, to, radius, material, segments = 8) {
  const axis = new THREE.Vector3().subVectors(to, from);
  const object = cylinder(group, radius, radius, axis.length(), material,
    (from.x + to.x) * 0.5, (from.y + to.y) * 0.5, (from.z + to.z) * 0.5, segments);
  object.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), axis.normalize());
  return object;
}

const point = (x, y, z) => new THREE.Vector3(x, y, z);

function cable(group, coords, radius, material) {
  const curve = new THREE.CatmullRomCurve3(coords.map((p) => point(...p)));
  return mesh(group, new THREE.TubeGeometry(curve, 32, radius, 7, false), material, 0, 0, 0, false);
}

function contactShadow(group, map, x, y, z, width, height, opacity = 0.8) {
  const material = new THREE.MeshBasicMaterial({ map, opacity, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
  const shadow = mesh(group, new THREE.PlaneGeometry(width, height), material, x, y, z, false);
  shadow.rotation.x = -Math.PI / 2;
  return shadow;
}

function buildTeaTable(props, material, shadow) {
  const y = DECK_HEIGHT;
  const surface = y + 0.822;
  contactShadow(props, shadow, 0, y + 0.004, 0, 2.08, 2.01, 0.87);
  const top = standard(0x3b322a, 0.68);
  cylinder(props, 0.66, 0.64, 0.067, top, 0, surface - 0.0335, 0, 72);
  cylinder(props, 0.649, 0.649, 0.012, material.steel, 0, surface - 0.059, 0, 72);
  cylinder(props, 0.09, 0.125, 0.74, material.trim, 0, y + 0.402, 0);
  cylinder(props, 0.30, 0.33, 0.037, material.steel, 0, y + 0.021, 0, 42);

  // Small kettle, curved gooseneck, and the ceramic cup under a close camera.
  const tea = new THREE.Group();
  tea.position.set(-0.24, surface, -0.065);
  tea.rotation.y = -0.42;
  props.add(tea);
  const kettle = new THREE.MeshPhysicalMaterial({ color: 0x717776, metalness: 0.72, roughness: 0.27, clearcoat: 0.25 });
  const profile = [[0.001, 0.006], [0.086, 0.006], [0.10, 0.018], [0.106, 0.047], [0.105, 0.107], [0.096, 0.144], [0.074, 0.157], [0.072, 0.168]];
  mesh(tea, new THREE.LatheGeometry(profile.map(([x, v]) => new THREE.Vector2(x, v)), 40), kettle, 0, 0, 0);
  cylinder(tea, 0.075, 0.077, 0.019, kettle, 0, 0.167, 0, 32);
  cylinder(tea, 0.026, 0.018, 0.025, material.rubber, 0, 0.190, 0, 18);
  cable(tea, [[0.09, 0.06, 0], [0.127, 0.056, 0], [0.176, 0.083, 0], [0.202, 0.139, 0], [0.235, 0.160, 0]], 0.012, kettle);
  cable(tea, [[-0.089, 0.109, 0], [-0.140, 0.145, 0], [-0.178, 0.101, 0], [-0.143, 0.040, 0], [-0.095, 0.055, 0]], 0.015, material.rubber);

  const glaze = new THREE.MeshPhysicalMaterial({ color: 0x9ca499, roughness: 0.28, clearcoat: 0.45 });
  const cup = [[0.002, 0.004], [0.047, 0.004], [0.055, 0.015], [0.062, 0.049], [0.066, 0.072],
    [0.062, 0.076], [0.057, 0.052], [0.049, 0.020], [0.001, 0.017]];
  mesh(props, new THREE.LatheGeometry(cup.map(([x, v]) => new THREE.Vector2(x, v)), 36), glaze, 0.086, surface, 0.145);
  cylinder(props, 0.058, 0.053, 0.007, material.tea, 0.086, surface + 0.057, 0.145, 30);
  cylinder(props, 0.084, 0.076, 0.008, material.trim, 0.086, surface + 0.004, 0.145, 32);

  box(props, 0.29, 0.052, 0.19, material.trim, 0.26, surface + 0.026, -0.12);
  box(props, 0.281, 0.006, 0.180, material.steel, 0.26, surface + 0.054, -0.12);
  for (let i = 0; i < 4; i++) {
    const x = 0.172 + i * 0.057;
    box(props, 0.009, 0.002, 0.119, material.rubber, x, surface + 0.058, -0.12, false);
    box(props, 0.029, 0.015, 0.023, material.brace, x, surface + 0.065, -0.14 + 0.019 * i, false);
    cylinder(props, 0.007, 0.007, 0.003, material.record, x, surface + 0.058, -0.195, 10);
  }
  const bottom = surface + 0.005;
  cylinder(props, 0.061, 0.061, 0.013, material.trim, 0.36, bottom, 0.20, 20);
  rod(props, point(0.36, bottom, 0.20), point(0.36, bottom + 0.31, 0.20), 0.012, material.steel);
  rod(props, point(0.36, bottom + 0.31, 0.20), point(0.088, bottom + 0.30, 0.15), 0.008, material.steel);
  box(props, 0.046, 0.035, 0.050, material.trim, 0.087, bottom + 0.288, 0.151);
  cylinder(props, 0.015, 0.012, 0.014, material.lens, 0.087, bottom + 0.263, 0.151, 14);
  cable(props, [[0.36, bottom + 0.30, 0.20], [0.37, bottom + 0.18, 0.23], [0.36, bottom + 0.005, 0.28], [0.48, bottom + 0.005, 0.08], [0.36, bottom + 0.037, -0.05]], 0.0055, material.rubber);
}


function instanceMeshes(group, geometry, material, positions) {
  const batch = new THREE.InstancedMesh(geometry, material, positions.length);
  const transform = new THREE.Matrix4();
  positions.forEach(([x, y, z], index) => {
    transform.makeTranslation(x, y, z);
    batch.setMatrixAt(index, transform);
  });
  batch.instanceMatrix.needsUpdate = true;
  batch.receiveShadow = true;
  group.add(batch);
  return batch;
}

function instanceRods(group, spans, material) {
  const batch = new THREE.InstancedMesh(new THREE.CylinderGeometry(.025,.025,1,8), material, spans.length);
  const transform = new THREE.Matrix4();
  const up = new THREE.Vector3(0,1,0);
  spans.forEach(([from,to],index) => {
    const axis = new THREE.Vector3().subVectors(to,from);
    const center = from.clone().add(to).multiplyScalar(.5);
    const length = axis.length();
    const rotation = new THREE.Quaternion().setFromUnitVectors(up,axis.normalize());
    transform.compose(center,rotation,new THREE.Vector3(1,length,1));
    batch.setMatrixAt(index,transform);
  });
  batch.instanceMatrix.needsUpdate = true;
  group.add(batch);
}

function buildShell(room, overhead, material) {
  const floor = mesh(room, new THREE.PlaneGeometry(WIDTH, LENGTH), material.floor, 0, 0, 0, false);
  floor.rotation.x = -Math.PI / 2;
  const ceiling = mesh(overhead, new THREE.PlaneGeometry(WIDTH, LENGTH), material.ceiling, 0, HEIGHT, 0, false);
  ceiling.rotation.x = Math.PI / 2;

  const sideMap = makeSurfaceMap('wall', LENGTH);
  const sideMaterial = new THREE.MeshStandardMaterial({
    map: sideMap, roughness: .73, metalness: .15,
    emissive: 0x889594, emissiveMap: sideMap, emissiveIntensity: .70,
  });
  const endMap = makeSurfaceMap('wall', WIDTH);
  const endMaterial = new THREE.MeshStandardMaterial({
    map: endMap, roughness: .77, metalness: .1,
    emissive: 0x82908d, emissiveMap: endMap, emissiveIntensity: .59,
  });
  for (const sign of [-1, 1]) {
    const side = mesh(room, new THREE.PlaneGeometry(LENGTH, HEIGHT), sideMaterial, sign * WIDTH / 2, HEIGHT / 2, 0, false);
    side.rotation.y = -sign * Math.PI / 2;
    const end = mesh(room, new THREE.PlaneGeometry(WIDTH, HEIGHT), endMaterial, 0, HEIGHT / 2, sign * LENGTH / 2, false);
    end.rotation.y = sign > 0 ? Math.PI : 0;
    box(room, .15, .18, LENGTH, material.trim, sign * 12.90, .09, 0, false);
  }

  // A stage aperture, dark LED backdrop and retracted lower seating leave a clear exhibition floor.
  box(room, 22.0, .30, 5.0, material.stage, 0, .15, -16.3);
  box(room, 23.2, 11.7, .21, material.blackout, 0, 6.15, -18.65);
  const ledMap = makeCanvas(1024, 512, (ctx, width, height) => {
    const gradient = ctx.createLinearGradient(0, height, 0, 0);
    gradient.addColorStop(0, '#121b16');
    gradient.addColorStop(.48, '#090e0c');
    gradient.addColorStop(1, '#020504');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, width, height);
    ctx.fillStyle = 'rgba(106,130,106,.035)';
    for (let x = 0; x < width; x += 3) ctx.fillRect(x, 0, 1, height);
  });
  mesh(room, new THREE.PlaneGeometry(20.8, 9.5), new THREE.MeshBasicMaterial({map: ledMap}), 0, 6.0, -18.48, false);
  for (const sign of [-1, 1]) {
    box(room, .48, 11.7, 1.2, material.blackout, sign * 11.54, 6.15, -17.8);
    box(room, 1.12, .26, 2.0, material.stage, sign * 10.30, .14, -12.8);
    box(room, 1.12, .14, .38, material.steel, sign * 10.30, .08, -11.75);
    box(room, 1.12, .14, .38, material.steel, sign * 10.30, .22, -12.13);
    const x = sign * 12.94;
    for (const z of [-12.4, 10.8]) {
      box(room, .055, 2.5, 1.72, material.trim, x, 1.25, z, false);
      box(room, .070, 2.41, 1.60, material.door, x - sign * .020, 1.23, z, false);
      box(room, .05, .04, .24, material.steel, x - sign * .073, 1.05, z + .52, false);
      box(room, .025, .10, .24, material.exit, x - sign * .08, 2.65, z, false);
    }
  }
}

function buildGalleries(room, material) {
  const posts = [];
  const columns = [];
  for (const sign of [-1, 1]) {
    for (const z of [-15, -10, -5, 0, 5, 10, 15]) columns.push([sign * 12.12, 7.15, z]);
    for (const height of [4, 7.5, 11]) {
      box(room, 1.62, .17, 35.5, material.steel, sign * 12.08, height - .085, 0, false);
      box(room, .17, .35, 35.5, material.trim, sign * 11.34, height - .18, 0, false);
      for (const railHeight of [.12, .56, 1.08]) {
        box(room, .055, .045, 35.5, material.steel, sign * 11.33, height + railHeight, 0, false);
      }
      for (let z = -17; z <= 17; z += 1.7) posts.push([sign * 11.33, height + .59, z]);
      // Low continuous aisle lighting traces the levels visible in the official room photographs.
      box(room, .038, .048, 35.1, material.aisleLight, sign * 11.43, height - .23, 0, false);
      box(room, .072, .10, 35.1, material.trim, sign * 11.44, height - .29, 0, false);
      for (const z of [-12, -6, 0, 6, 12]) {
        box(room, .04, .075, .60, material.technicalPanel, sign * 12.90, height + .38, z, false);
      }
    }
  }
  instanceMeshes(room, new THREE.BoxGeometry(.065, 1.04, .065), material.steel, posts);
  instanceMeshes(room, new THREE.BoxGeometry(.17, 14.30, .19), material.trim, columns);
}

function buildBalcony(room, material) {
  const balcony = new THREE.Group();
  balcony.name = 'Rear public balcony, schematic seven rows';
  room.add(balcony);
  box(balcony, 24.4, .31, 6.8, material.steel, 0, 5.845, 15.30, false);
  box(balcony, 24.4, .44, .22, material.trim, 0, 5.78, 11.96, false);
  box(balcony, 24.2, .038, .08, material.aisleLight, 0, 5.53, 12.07, false);
  box(balcony, 24.4, .062, .066, material.steel, 0, 7.05, 12.0, false);
  box(balcony, 24.4, .035, .044, material.steel, 0, 6.56, 12.0, false);
  const posts = [];
  for (let x = -11.9; x <= 11.9; x += 1.4) posts.push([x, 6.55, 12.0]);
  instanceMeshes(balcony, new THREE.BoxGeometry(.058, 1.05, .058), material.steel, posts);

  const seatPlaces = [];
  for (let row = 0; row < 7; row++) {
    const y = 6.0 + row * .36;
    const z = 12.78 + row * .84;
    box(balcony, 23.7, .36, .84, material.stage, 0, y - .18, z, false);
    for (let column = 0; column < 37; column++) {
      const shortRow = row === 6 && (column < 4 || column > 32);
      const gap = row % 2 === 1 && column === 26;
      if (shortRow || gap) continue;
      const aisle = column < 10 ? -.73 : column >= 27 ? .73 : 0;
      seatPlaces.push([(column - 18) * .55 + aisle, y, z]);
    }
    for (const x of [-4.82, 4.82]) {
      box(balcony, .05, .018, .81, material.aisleLight, x, y + .008, z, false);
    }
  }
  instanceMeshes(balcony, new THREE.BoxGeometry(.46, .105, .43), material.seat, seatPlaces.map(([x,y,z]) => [x, y+.42, z]));
  instanceMeshes(balcony, new THREE.BoxGeometry(.46, .56, .085), material.seat, seatPlaces.map(([x,y,z]) => [x, y+.72, z+.19]));
  instanceMeshes(balcony, new THREE.BoxGeometry(.082, .40, .085), material.steel, seatPlaces.map(([x,y,z]) => [x, y+.20, z]));
  // The 1F telescopic banks are represented packed underneath the balcony.
  box(balcony, 22.2, 1.0, 2.4, material.blackout, 0, .51, 17.4, false);
  const folded = [];
  for (let x = -10.8; x < 10.9; x += .55) folded.push([x, .74, 16.16]);
  instanceMeshes(balcony, new THREE.BoxGeometry(.46, .54, .052), material.seat, folded);
}

function buildRig(overhead, material) {
  const diagonal = [];
  for (const z of [-15, -9, -4.5, 0, 4.5, 9, 15]) {
    box(overhead, 24.0, .14, .14, material.steel, 0, 14.12, z, false);
    box(overhead, 24.0, .12, .12, material.steel, 0, 14.66, z, false);
    for (const x of [-11.6, -6, 0, 6, 11.6]) {
      diagonal.push([point(x,14.15,z),point(x+.55,14.63,z)]);
      diagonal.push([point(x,14.63,z),point(x+.55,14.15,z)]);
    }
  }
  for (const x of [-11.8, -6, 0, 6, 11.8]) {
    box(overhead, .12, .12, 35.5, material.trim, x, 14.72, 0, false);
  }
  instanceRods(overhead,diagonal,material.steel);
  const parts = [
    [new THREE.CylinderGeometry(.13,.16,.18,16),material.trim,0,.72,0],
    [new THREE.BoxGeometry(.045,.34,.13),material.steel,-.18,.43,0],
    [new THREE.BoxGeometry(.045,.34,.13),material.steel,.18,.43,0],
    [new THREE.CylinderGeometry(.13,.16,.26,20),material.trim,0,.22,0],
    [new THREE.CylinderGeometry(.166,.166,.047,20),material.steel,0,.066,0],
    [new THREE.CircleGeometry(.122,20).rotateX(Math.PI/2),material.activeLens,0,.040,0],
  ];
  for (const [geometry,surface,dx,dy,dz] of parts) {
    const batch=instanceMeshes(overhead,geometry,surface,HEADS.map(([x,y,z])=>[x+dx,y+dy,z+dz]));
    batch.name='Thirteen stage lighting heads';
  }

  rod(overhead, point(0, 14.7, 0), point(0, 12.62, 0), .026, material.steel);
  box(overhead, .22, .20, .25, material.trim, 0, 12.52, 0);
  cylinder(overhead, .074, .074, .098, material.steel, 0, 12.37, 0, 22);
  cylinder(overhead, .060, .060, .016, material.lens, 0, 12.313, 0, 22);
  box(overhead, .018, .025, .016, material.record, .102, 12.55, .12, false);
  cable(overhead, [[.11,12.6,.1],[.21,13,.12],[.1,13.8,0],[.1,14.7,0]], .008, material.rubber);
}

function buildAccess(props, material, shadow) {
  const top = new THREE.MeshStandardMaterial({map: makeSurfaceMap('deck'), roughness:.83, metalness:.04});
  contactShadow(props, shadow, 0, .006, -7.43, 1.9, 10.9, .60);
  box(props, 1.2, .14, 9.10, material.trim, 0, DECK_HEIGHT-.076, -7.49);
  box(props, 1.18, .012, 9.10, top, 0, DECK_HEIGHT-.006, -7.49);
  for (const side of [-1, 1]) {
    box(props, .017, .025, 9.10, material.steel, side*.591, DECK_HEIGHT-.014, -7.49);
    for (const z of [-4.3,-6.9,-9.6,-11.7]) {
      box(props, .080, .177, .080, material.steel, side*.47, .089, z);
      box(props, .15, .014, .15, material.rubber, side*.47, .008, z);
    }
  }
  for (let z=-4.1;z>-11.9;z-=1.3) {
    box(props,1.17,.002,.01,material.trim,0,DECK_HEIGHT+.001,z,false);
  }
  const ramp = box(props,1.21,.028,.82,top,0,.114,-12.37);
  ramp.rotation.x = -.296;
}

function buildSpeakers(props, material, shadow) {
  const grille = new THREE.MeshStandardMaterial({
    map: makeCanvas(128,128,(ctx,w,h)=>{
      ctx.fillStyle='#252a2c';ctx.fillRect(0,0,w,h);
      ctx.fillStyle='#090d0d';
      for(let row=0;row<30;row++)for(let col=0;col<23;col++){
        ctx.beginPath();ctx.arc(col*5.6+(row%2)*2.8,row*4.4,1.25,0,Math.PI*2);ctx.fill();
      }
    }),roughness:.76,metalness:.24,
  });
  const positions=[];
  for (let i=0;i<8;i++) {
    const a=-Math.PI/2+(i+.5)*Math.PI/4;
    positions.push([11.10*Math.cos(a),2.40,11.10*Math.sin(a),true]);
  }
  positions.push([-10.3,7.85,-5],[10.3,7.85,-5],[-10.3,8.55,12.13],[10.3,8.55,12.13]);
  for(const [x,y,z,onStand] of positions){
    const speaker=new THREE.Group();
    speaker.name='Spatial speaker';speaker.position.set(x,0,z);
    speaker.rotation.y=Math.atan2(-x,-z);props.add(speaker);
    if(onStand){
      contactShadow(speaker,shadow,0,.004,0,1.3,1.3,.68);
      box(speaker,.56,.046,.52,material.trim,0,.025,0);
      cylinder(speaker,.03,.037,y-.20,material.steel,0,(y-.20)/2,0,16);
    }else{
      rod(speaker,point(0,y+.45,-.08),point(0,y+.9,-.08),.021,material.steel);
    }
    const cabinet=new THREE.Group();
    cabinet.position.y=y;
    cabinet.rotation.x=Math.atan2(y-1.6,Math.hypot(x,z));
    speaker.add(cabinet);
    box(cabinet,.41,.70,.35,material.rubber,0,0,0);
    box(cabinet,.368,.65,.017,grille,0,0,.181);
    box(cabinet,.045,.016,.019,material.brace,0,-.295,.193,false);
  }
  for(const x of [-9.6,9.6]){
    box(props,.88,.64,.74,material.rubber,x,.34,-10.7);
    box(props,.82,.58,.017,grille,x,.34,-10.32);
  }
  return positions.map(([x,y,z],index)=>({
    id:index+1,
    layer:index<8?'lower':'upper',
    position:[x,y,z],
  }));
}

function buildBoilers(props,material,shadow) {
  const modules = [];
  for(const angle of [-2.60,-.55,.65,2.50]){
    const x=8.30*Math.cos(angle),z=8.30*Math.sin(angle);
    const unit=new THREE.Group();
    unit.name='Local 1 L boiler module';
    unit.position.set(x,.24,z);unit.rotation.y=-angle;
    props.add(unit);
    contactShadow(props,shadow,x,.005,z,.92,.92,.68);
    box(unit,.50,.25,.38,material.steel,0,.125,0);
    box(unit,.51,.022,.39,material.brace,0,.263,0);
    // This small vessel's interior volume is approximately one litre.
    cylinder(unit,.064,.064,.084,material.ceramic,0,.314,0,30);
    cylinder(unit,.066,.066,.011,material.steel,0,.359,0,30);
    cylinder(unit,.017,.017,.137,material.steel,0,.430,0,14);
    cylinder(unit,.022,.022,.009,material.trim,0,.503,0,14);
    box(unit,.04,.012,.025,material.record,.17,.255,.13,false);
    modules.push({x,z,y:.748});
  }
  return modules;
}

function addLightRig(lighting) {
  lighting.add(new THREE.HemisphereLight(0xc9d5de,0x3d4433,.52));
  const lights=[
    [-3,13.2,0,0,0,2300,0xf7f6e8,.70],
    [3,13.2,-9,0,-1,1450,0xdce8f4,.72],
    [-9,13.2,-9,-8,-10,820,0xdce8ef,.54],
    [9,13.2,9,9,5,890,0xe4ead9,.63],
    [3,13.2,9,0,14,1350,0xd9e4ea,.69],
  ];
  for (const [x,y,z,tx,tz,intensity,color,angle] of lights) {
    const light=new THREE.SpotLight(color,intensity,37,angle,.64,2);
    light.position.set(x,y,z);light.target.position.set(tx,.22,tz);
    if(x===-3&&z===0){
      light.castShadow=true;
      light.shadow.mapSize.set(1024,1024);
      light.shadow.camera.near=.4;light.shadow.camera.far=32;
      light.shadow.normalBias=.022;light.shadow.bias=-.00015;
      light.shadow.autoUpdate=false;light.shadow.needsUpdate=true;
    }
    lighting.add(light,light.target);
  }
  // Soft gallery bounce lifts the vertical room without brightening the central water field.
  for(const x of [-11.4,11.4]){
    const wash=new THREE.PointLight(0xc4d5db,32,25,2);
    wash.position.set(x,7.8,2.0);lighting.add(wash);
  }
}

export function buildRoom(scene) {
  const room=new THREE.Group();
  room.name='Box1000 schematic auditorium';
  const overhead=new THREE.Group();
  overhead.name='Box1000 overhead lighting and camera';
  const props=new THREE.Group();
  props.name='te(a)chne performance equipment';
  const lighting=new THREE.Group();
  lighting.name='Box1000 stage lighting';
  scene.add(room,overhead,props,lighting);
  const material={
    floor:new THREE.MeshStandardMaterial({map:makeSurfaceMap('floor'),roughness:.93,color:0xb3b9ae}),
    ceiling:standard(0x111715,.92,.12),
    trim:standard(0x111817,.77,.13),
    steel:standard(0x26302e,.55,.36),
    brace:standard(0x47504a,.56,.30),
    rubber:standard(0x0b100f,.92),
    stage:standard(0x161f1c,.90,.05),
    door:standard(0x252d29,.83,.12),
    blackout:standard(0x070e0b,.97),
    lens:standard(0x1d3032,.13,.51),
    seat:new THREE.MeshStandardMaterial({color:0x263d53,roughness:.90,emissive:0x132436,emissiveIntensity:.17}),
    ceramic:new THREE.MeshPhysicalMaterial({color:0x879788,roughness:.31,clearcoat:.3}),
    tea:new THREE.MeshPhysicalMaterial({color:0x455b22,roughness:.19,clearcoat:.8}),
    record:new THREE.MeshBasicMaterial({color:0x735233}),
    exit:new THREE.MeshBasicMaterial({color:0x345b49}),
    activeLens:new THREE.MeshBasicMaterial({color:0xf0f2e4}),
    aisleLight:new THREE.MeshBasicMaterial({color:0x71877a}),
    technicalPanel:standard(0x46534e,.78,.21),
  };
  const shadow=makeCanvas(128,128,ctx=>{
    const gradient=ctx.createRadialGradient(64,64,5,64,64,62);
    gradient.addColorStop(0,'rgba(0,0,0,.75)');
    gradient.addColorStop(.5,'rgba(0,0,0,.32)');
    gradient.addColorStop(1,'rgba(0,0,0,0)');
    ctx.fillStyle=gradient;ctx.fillRect(0,0,128,128);
  });
  buildShell(room,overhead,material);
  buildGalleries(room,material);
  buildBalcony(room,material);
  buildRig(overhead,material);
  buildAccess(props,material,shadow);
  buildTeaTable(props,material,shadow);
  const speakers=buildSpeakers(props,material,shadow);
  const boilers=buildBoilers(props,material,shadow);
  addLightRig(lighting);
  return {room,overhead,props,lighting,boilers,speakers,fixtures:HEADS,
    dimensions:{width:WIDTH,length:LENGTH,height:HEIGHT,balconyHeight:6}};
}
