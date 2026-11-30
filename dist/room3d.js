import * as THREE from './three.module.js';

const WIDTH = 12.25;
const LENGTH = 24.5;
const HEIGHT = 6.0;
const DECK_HEIGHT = 0.247;
const RIG_ROWS = [-10.2, -6.8, -3.4, 0, 3.4, 6.8, 10.2];
const RIG_LANES = [-5.16, -3.10, -1.04, 1.04, 3.10, 5.16];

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

function buildShell(room, material) {
  const slabMap = makeSurfaceMap('floor');
  const floor = mesh(room, new THREE.PlaneGeometry(WIDTH, LENGTH),
    new THREE.MeshStandardMaterial({ map: slabMap, roughness: 0.91 }), 0, 0, 0, false);
  floor.rotation.x = -Math.PI / 2;

  const stripe = mesh(room, new THREE.PlaneGeometry(0.21, LENGTH),
    standard(0x4c4e48, 0.95), 0, 0.001, 0, false);
  stripe.rotation.x = -Math.PI / 2;

  function wallMaterial(length, roughness) {
    const map = makeSurfaceMap('wall', length);
    return new THREE.MeshStandardMaterial({
      map, roughness, metalness: 0.1,
      // Low, baked room bounce keeps seams legible beyond the lit installation.
      emissive: 0x909aa2, emissiveMap: map, emissiveIntensity: 0.94
    });
  }
  const longWall = wallMaterial(LENGTH, 0.61);
  const shortWall = wallMaterial(WIDTH, 0.64);
  for (const sign of [-1, 1]) {
    const side = mesh(room, new THREE.PlaneGeometry(LENGTH, HEIGHT), longWall, sign * WIDTH / 2, HEIGHT / 2, 0, false);
    side.rotation.y = -sign * Math.PI / 2;
    const end = mesh(room, new THREE.PlaneGeometry(WIDTH, HEIGHT), shortWall, 0, HEIGHT / 2, sign * LENGTH / 2, false);
    end.rotation.y = sign > 0 ? Math.PI : 0;
    box(room, 0.085, 0.125, LENGTH, material.trim, sign * (WIDTH / 2 - 0.035), 0.065, 0, false);
    box(room, WIDTH, 0.125, 0.085, material.trim, 0, 0.065, sign * (LENGTH / 2 - 0.035), false);
  }
  const ceiling = mesh(room, new THREE.PlaneGeometry(WIDTH, LENGTH), material.ceiling, 0, HEIGHT, 0, false);
  ceiling.rotation.x = Math.PI / 2;

  // Tall glazed end and visible structural braces, with a dark lining for the show.
  const endZ = -LENGTH / 2 + 0.075;
  box(room, 5.85, 5.05, 0.07, material.trim, 0, 2.60, endZ, false);
  box(room, 5.67, 4.86, 0.08, material.blackout, 0, 2.60, endZ + 0.07, false);
  for (const x of [-2.87, 0, 2.87]) box(room, 0.085, 5.02, 0.13, material.steel, x, 2.6, endZ + 0.17, false);
  for (const sign of [-1, 1]) {
    rod(room, point(sign * 0.43, 0.22, endZ + 0.27), point(sign * 2.64, 5.07, endZ + 0.27), 0.137, material.brace, 18);
  }

  // Flush, graphite service doors set within the panel grid.
  for (const [side, z] of [[-1, 7.3], [1, -6.9]]) {
    const x = side * (WIDTH / 2 - 0.028);
    box(room, 0.054, 2.36, 1.50, material.trim, x, 1.18, z, false);
    box(room, 0.066, 2.29, 1.40, material.door, x - side * 0.025, 1.16, z, false);
    box(room, 0.061, 0.047, 0.18, material.steel, x - side * 0.075, 1.02, z + 0.49, false);
    box(room, 0.022, 0.075, 0.18, material.exit, x - side * 0.06, 2.47, z, false);
  }
}

function buildRig(overhead, material) {
  const rail = new THREE.BoxGeometry(WIDTH - 0.35, 0.085, 0.15);
  const body = new THREE.CylinderGeometry(0.093, 0.108, 0.19, 14);
  const bezel = new THREE.CylinderGeometry(0.111, 0.111, 0.032, 16);
  const lens = new THREE.CircleGeometry(0.083, 16);
  const arm = new THREE.BoxGeometry(0.035, 0.16, 0.06);
  const positions = RIG_ROWS.flatMap((z) => RIG_LANES.map((x) => [x, z]));
  const fixtureParts = [
    [arm, material.steel, 5.66, 0, positions],
    [body, material.trim, 5.52, 0, positions],
    [bezel, material.steel, 5.415, 0, positions],
    [lens, material.activeLens, 5.396, Math.PI / 2, positions.filter(([, z]) => Math.abs(z) <= 3.4)],
    [lens, material.idleLens, 5.396, Math.PI / 2, positions.filter(([, z]) => Math.abs(z) > 3.4)]
  ];
  const transform = new THREE.Matrix4();
  for (const [geometry, surface, y, angle, fixtures] of fixtureParts) {
    const batch = new THREE.InstancedMesh(geometry, surface, fixtures.length);
    transform.makeRotationX(angle);
    fixtures.forEach(([x, z], index) => {
      transform.setPosition(x, y, z);
      batch.setMatrixAt(index, transform);
    });
    batch.instanceMatrix.needsUpdate = true;
    overhead.add(batch);
  }
  for (const z of RIG_ROWS) {
    mesh(overhead, rail, material.trim, 0, 5.77, z, false);
  }
  for (const x of [-5.5, -2.55, 0, 2.55, 5.5]) {
    box(overhead, 0.095, 0.13, LENGTH - 0.30, material.trim, x, 5.87, 0, false);
  }
  for (const x of [-5.8, 5.8]) {
    for (const z of [-9.9, -5, 0, 5, 9.9]) box(overhead, 0.077, 0.23, 0.16, material.steel, x, 5.88, z, false);
  }

  // Vertical overhead camera and lens are visible from audience height.
  rod(overhead, point(0, 5.78, 0), point(0, 5.19, 0), 0.026, material.steel);
  box(overhead, 0.16, 0.17, 0.22, material.trim, 0, 5.12, 0);
  cylinder(overhead, 0.063, 0.059, 0.075, material.steel, 0, 5.006, 0);
  cylinder(overhead, 0.050, 0.051, 0.020, material.lens, 0, 4.965, 0);
  box(overhead, 0.016, 0.025, 0.016, material.record, 0.074, 5.144, 0.096, false);
  cable(overhead, [[0.07, 5.18, 0.06], [0.17, 5.32, 0.11], [0.15, 5.52, 0.08], [0.10, 5.76, 0.05]], 0.007, material.rubber);
}

function buildAccess(props, material, shadow) {
  const length = 4.5;
  const z = -3.66;
  contactShadow(props, shadow, 0, 0.006, z, 1.5, 5.1, 0.6);
  const top = new THREE.MeshStandardMaterial({ map: makeSurfaceMap('deck'), roughness: 0.79, metalness: 0.03 });
  box(props, 1.0, 0.128, length, material.trim, 0, DECK_HEIGHT - 0.069, z);
  box(props, 0.976, 0.012, length - 0.018, top, 0, DECK_HEIGHT - 0.006, z);
  for (const x of [-0.488, 0.488]) box(props, 0.018, 0.026, length, material.steel, x, DECK_HEIGHT - 0.014, z);
  for (const seam of [-2.89, -4.38, -5.85]) {
    box(props, 0.95, 0.002, 0.013, material.trim, 0, DECK_HEIGHT + 0.001, seam, false);
  }
  for (const side of [-1, 1]) {
    box(props, 0.082, 0.175, 0.082, material.steel, side * 0.40, 0.082, -5.73);
    box(props, 0.082, 0.175, 0.082, material.steel, side * 0.40, 0.082, -3.10);
    box(props, 0.14, 0.015, 0.14, material.rubber, side * 0.40, 0.009, -5.73);
  }
  const ramp = box(props, 1.01, 0.028, 0.82, top, 0, 0.114, -6.25);
  ramp.rotation.x = -0.296;
  // Sealed flight case at the proposal's service corner, outside the public viewing ring.
  const caseX = 4.12;
  const caseZ = -5.34;
  contactShadow(props, shadow, caseX, 0.006, caseZ, 2.1, 1.35, 0.75);
  box(props, 1.32, 0.49, 0.68, material.trim, caseX, 0.27, caseZ);
  box(props, 1.37, 0.040, 0.73, material.steel, caseX, 0.49, caseZ);
  box(props, 1.37, 0.039, 0.73, material.steel, caseX, 0.077, caseZ);
  for (const x of [-0.55, 0.55]) {
    box(props, 0.048, 0.4, 0.046, material.steel, caseX + x, 0.28, caseZ + 0.34);
    box(props, 0.081, 0.095, 0.030, material.brace, caseX + x * 0.75, 0.39, caseZ + 0.354);
  }
  cable(props, [[3.7, 0.018, -5.01], [3.0, 0.017, -5.30], [2.45, 0.017, -5.12], [1.86, 0.017, -4.78]], 0.012, material.rubber);
}

function buildSpeakers(props, material, shadow) {
  const speakers = [];
  const grille = new THREE.MeshStandardMaterial({
    roughness: 0.68, metalness: 0.22,
    map: makeCanvas(128, 128, (ctx, width, height) => {
      ctx.fillStyle = '#262a2b';
      ctx.fillRect(0, 0, width, height);
      for (let row = 0; row < 32; row++) {
        for (let column = 0; column < 24; column++) {
          ctx.fillStyle = '#0c0d0e';
          ctx.beginPath();
          ctx.arc(column * 5.45 + row % 2 * 2.5, row * 4 + 1, 1.28, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    })
  });
  for (const [x,z] of [[-5.04,-5.04],[5.04,-5.04],[5.04,5.04],[-5.04,5.04]]) {
      const speaker = new THREE.Group();
      speaker.name = 'Proposed lower main';
      speaker.position.set(x, 0, z);
      speaker.rotation.y = Math.atan2(-x, -z);
      props.add(speaker);
      contactShadow(speaker, shadow, 0, 0.004, 0, 1.33, 1.27, 0.72);
      box(speaker, 0.47, 0.043, 0.44, material.trim, 0, 0.023, 0);
      cylinder(speaker, 0.024, 0.032, 1.58, material.steel, 0, 0.82, 0, 16);
      box(speaker, 0.34, 0.57, 0.29, material.rubber, 0, 1.82, 0);
      box(speaker, 0.307, 0.526, 0.015, grille, 0, 1.82, 0.151);
      box(speaker, 0.045, 0.018, 0.016, material.brace, 0, 1.59, 0.163, false);
      cable(speaker, [[0.08, 1.57, -0.13], [0.075, 1.31, -0.07], [0.062, 0.16, -0.052], [0.12, 0.018, -0.18], [0.30, 0.014, -0.55]], 0.009, material.rubber);
      speakers.push({id:speakers.length+1,layer:'lower',position:[x,1.82,z]});
  }
  // Optional height layer for the spatial-audio study.
  for (const [x,z] of [[-4.7,-4.7],[4.7,-4.7],[4.7,4.7],[-4.7,4.7]]) {
    const speaker = new THREE.Group();
    speaker.name = 'Proposed upper main';
    speaker.position.set(x,4.7,z);
    speaker.rotation.y = Math.atan2(-x,-z);
    props.add(speaker);
    rod(speaker,point(0,.28,0),point(0,1.04,0),.018,material.steel);
    box(speaker,.18,.045,.18,material.trim,0,1.04,0,false);
    const cabinet = new THREE.Group();
    cabinet.rotation.x = Math.atan2(4.7-1.5,Math.hypot(x,z));
    speaker.add(cabinet);
    box(cabinet,.28,.46,.24,material.rubber,0,0,0);
    box(cabinet,.251,.421,.014,grille,0,0,.125);
    box(cabinet,.036,.014,.014,material.brace,0,-.19,.137,false);
    speakers.push({id:speakers.length+1,layer:'upper',position:[x,4.7,z]});
  }
  // A low sub enclosure sits by the service corner of the proposed four-point system.
  const sub = new THREE.Group();
  sub.position.set(4.92, 0, -4.36);
  sub.rotation.y = -0.62;
  props.add(sub);
  contactShadow(sub, shadow, 0, 0.005, 0, 1.20, 1.03, 0.72);
  box(sub, 0.67, 0.49, 0.52, material.rubber, 0, 0.25, 0);
  box(sub, 0.612, 0.428, 0.019, grille, 0, 0.25, 0.265);
  return speakers;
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

function addLightRig(lighting) {
  const ambient = new THREE.HemisphereLight(0xc7d1db, 0x514b3d, 0.56);
  lighting.add(ambient);
  const key = new THREE.SpotLight(0xf8f4e9, 235, 16, 0.67, 0.52, 2);
  key.position.set(-1.04, 5.38, 3.4);
  key.target.position.set(0, 0, 0);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  key.shadow.camera.near = 0.25;
  key.shadow.camera.far = 15;
  key.shadow.normalBias = 0.023;
  key.shadow.bias = -0.0002;
  key.shadow.autoUpdate = false;
  key.shadow.needsUpdate = true;
  lighting.add(key, key.target);

  const lights = [
    [3.10, -3.4, 0.8, 0.0, 126, 0xe0e9ff],
    [-5.16, -6.8, -5.65, -8.5, 85, 0xdde8f6],
    [5.16, 6.8, 5.65, 8.2, 82, 0xc1d0e7],
    [1.04, -10.2, 0, -10.7, 91, 0xdce5f0]
  ];
  for (const [x, z, targetX, targetZ, intensity, color] of lights) {
    const fill = new THREE.SpotLight(color, intensity, 12, 0.59, 0.72, 2);
    fill.position.set(x, 5.38, z);
    fill.target.position.set(targetX, 0.15, targetZ);
    lighting.add(fill, fill.target);
  }
}

export function buildRoom(scene) {
  const room = new THREE.Group();
  room.name = 'Box300 shell';
  const overhead = new THREE.Group();
  overhead.name = 'Box300 lighting and camera rig';
  const props = new THREE.Group();
  props.name = 'te(a)chno performance equipment';
  const lighting = new THREE.Group();
  lighting.name = 'Box300 stage lights';
  scene.add(room, overhead, props, lighting);
  const material = {
    ceiling: standard(0x181b1d, 0.87, 0.10),
    trim: standard(0x181a1b, 0.68, 0.13),
    steel: standard(0x282c2d, 0.47, 0.39),
    brace: standard(0x414647, 0.59, 0.29),
    rubber: standard(0x101211, 0.91),
    door: standard(0x303436, 0.67, 0.11),
    blackout: standard(0x111416, 0.95),
    lens: standard(0x1b2c31, 0.12, 0.52),
    tea: new THREE.MeshPhysicalMaterial({ color: 0x455b22, roughness: 0.19, clearcoat: 0.8 }),
    record: new THREE.MeshBasicMaterial({ color: 0x735233 }),
    exit: new THREE.MeshBasicMaterial({ color: 0x2d614a }),
    activeLens: new THREE.MeshBasicMaterial({ color: 0xf0efe5 }),
    idleLens: new THREE.MeshBasicMaterial({ color: 0x747d80 })
  };
  const shadow = makeCanvas(128, 128, (ctx) => {
    const gradient = ctx.createRadialGradient(64, 64, 5, 64, 64, 62);
    gradient.addColorStop(0, 'rgba(0,0,0,.75)');
    gradient.addColorStop(0.5, 'rgba(0,0,0,.32)');
    gradient.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, 128, 128);
  });

  buildShell(room, material);
  buildRig(overhead, material);
  buildAccess(props, material, shadow);
  const speakers = buildSpeakers(props, material, shadow);
  buildTeaTable(props, material, shadow);
  addLightRig(lighting);
  return { room, overhead, props, lighting, speakers };
}
