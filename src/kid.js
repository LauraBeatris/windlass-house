// Juno, the mapmaker. A chunky voxel figure, 16 voxels per unit, origin at the feet, facing +z.
import * as THREE from 'three';
import { PAL, TEXELS, box, pixelTexture, shine, toon } from './shared.js';

const V = 1 / TEXELS;
const HIP = 6.5, NECK = 4.8;  // pivot heights in voxels: above the ground, above the coat hem
const FPS = 12;            // poses are held between ticks for a hand-animated feel
const GLOW = 0.4;
const TINT = '#ebe5ec';    // keeps the palette from bleaching under a bright sun
// Alpha 0.9 tells the outline pass in render.js to keep contact shade off the face.
const CLEAR = { transparent: true, blending: THREE.NoBlending, opacity: 0.9 };
const WALK_MIN = 0.15, RUN_MIN = 3;

// ---------------------------------------------------------------- voxel builder
const FACES = [
  [[1, 0, 0], [[1, 0, 1], [1, 0, 0], [1, 1, 0], [1, 1, 1]]],
  [[-1, 0, 0], [[0, 0, 0], [0, 0, 1], [0, 1, 1], [0, 1, 0]]],
  [[0, 1, 0], [[0, 1, 1], [1, 1, 1], [1, 1, 0], [0, 1, 0]]],
  [[0, -1, 0], [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]]],
  [[0, 0, 1], [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]]],
  [[0, 0, -1], [[1, 0, 0], [0, 0, 0], [0, 1, 0], [1, 1, 0]]],
];

class Vox {
  cells = new Map();
  set(x, y, z, col) { this.cells.set(`${x},${y},${z}`, col); return this; }
  box(x, y, z, w, h, d, col) {
    for (let i = x; i < x + w; i++) for (let j = y; j < y + h; j++) for (let k = z; k < z + d; k++) {
      this.set(i, j, k, typeof col === 'function' ? col(i, j, k) : col);
    }
    return this;
  }
  // Rounded lump, lit from above so each curl reads on its own.
  ball(cx, cy, cz, r, dark, mid, light) {
    for (let i = Math.floor(cx - r); i <= cx + r; i++) for (let j = Math.floor(cy - r); j <= cy + r; j++) {
      for (let k = Math.floor(cz - r); k <= cz + r; k++) {
        const dx = i + 0.5 - cx, dy = j + 0.5 - cy, dz = k + 0.5 - cz;
        if (dx * dx + dy * dy + dz * dz > r * r) continue;
        const up = (dy + dx * 0.35) / r;
        this.set(i, j, k, up > 0.5 ? light : up > -0.35 ? mid : dark);
      }
    }
    return this;
  }
  cut(test) {
    for (const key of [...this.cells.keys()]) if (test(...key.split(',').map(Number))) this.cells.delete(key);
    return this;
  }
  // (ox, oy, oz) is the pivot, in voxels.
  mesh(ox, oy, oz, material) {
    const pos = [], nor = [], col = [], idx = [], c = new THREE.Color();
    for (const [key, hex] of this.cells) {
      const [x, y, z] = key.split(',').map(Number);
      c.set(hex);
      for (const [n, corners] of FACES) {
        if (this.cells.has(`${x + n[0]},${y + n[1]},${z + n[2]}`)) continue;
        const at = pos.length / 3;
        for (const [a, b, d] of corners) {
          pos.push((x + a - ox) * V, (y + b - oy) * V, (z + d - oz) * V);
          nor.push(...n); col.push(c.r, c.g, c.b);
        }
        idx.push(at, at + 1, at + 2, at, at + 2, at + 3);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setIndex(idx);
    const m = new THREE.Mesh(g, material);
    m.castShadow = m.receiveShadow = true;
    return m;
  }
}

const pivot = (parent, x, y, z) => {
  const g = new THREE.Group();
  g.position.set(x * V, y * V, z * V);
  parent.add(g);
  return g;
};

// ---------------------------------------------------------------- face, 11 x 8 texels
const FACE_W = 11, FACE_H = 8;
function faceTexture(mood) {
  return pixelTexture(FACE_W, FACE_H, (px) => {
    px(0, 0, PAL.skin, FACE_W, FACE_H);
    for (const x of [1, 7]) {
      if (mood === 'open') {
        px(x, 1, PAL.white, 3, 3);
        px(x + 1, 2, PAL.ink, 1, 2);
      } else if (mood === 'blink') {
        px(x, 2, PAL.ink, 3, 1);
      } else {                                      // happy: little arches
        px(x, 2, PAL.ink); px(x + 1, 1, PAL.ink); px(x + 2, 2, PAL.ink);
      }
    }
    px(0, 5, PAL.coralLight, 2, 1); px(9, 5, PAL.coralLight, 2, 1);
    px(0, 7, PAL.skinDark, FACE_W, 1);              // chin shade, parts the face from the coat
    if (mood === 'happy') { px(3, 5, PAL.coralDark); px(7, 5, PAL.coralDark); px(4, 5, PAL.skinDark, 3, 1); px(4, 6, PAL.coralDark, 3, 1); }
    else px(4, 6, PAL.coralDark, 3, 1);
  });
}

function shadowTexture() {
  return pixelTexture(12, 12, (px) => {
    for (let y = 0; y < 12; y++) for (let x = 0; x < 12; x++) {
      const r = Math.hypot(x - 5.5, y - 5.5);
      if (r < 6) px(x, y, `rgba(43,31,51,${r < 3.6 ? 0.42 : r < 4.9 ? 0.28 : 0.13})`);
    }
  });
}

export function createKid() {
  const group = new THREE.Group();
  group.name = 'Juno';
  const paint = toon({ vertexColors: true, color: TINT, emissive: '#1c0c08' });   // a little warmth in the shade

  // Blob shadow stays on the ground while the body bobs.
  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(12 * V, 12 * V),
    new THREE.MeshBasicMaterial({
      map: shadowTexture(), transparent: true, depthWrite: false,
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    }),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.02;
  shadow.renderOrder = 1;
  shadow.userData.noOutline = true;   // for an edge pass: skip this mesh
  group.add(shadow);

  const body = pivot(group, 0, 0, 0);

  // ---- legs: teal wellies with a pale cuff, mustard trousers just showing
  const legs = [-1, 1].map((side) => {
    const v = new Vox()
      .box(0, 4, 0, 3, 3, 3, PAL.plum)
      .box(0, 1, 0, 3, 3, 3, PAL.sea)
      .box(0, 1, 3, 3, 1, 1, PAL.sea)
      .box(0, 3, 0, 3, 1, 3, PAL.seaLight)
      .box(0, 0, 0, 3, 1, 4, PAL.seaDark);
    const hip = pivot(body, side * 2, HIP, 0);
    hip.add(v.mesh(1.5, HIP, 1.5, paint));
    return hip;
  });

  // ---- raincoat
  const torso = pivot(body, 0, 4.5, 0);
  const coat = new Vox()
    .box(0, 0, 0, 10, 2, 7, PAL.coral)
    .box(1, 2, 1, 8, 5, 5, PAL.coral)
    .box(0, 0, 0, 10, 1, 7, PAL.coralDark)
    .cut((x, y, z) => (x === 0 || x === 9) && (z === 0 || z === 6));
  for (let y = 1; y < 7; y++) coat.set(5, y, y < 2 ? 6 : 5, PAL.coralDark);           // placket
  for (const y of [3, 5]) coat.set(4, y, 5, PAL.mustardLight);                         // toggles
  coat.set(4, 1, 6, PAL.mustardLight);
  for (const x of [1, 8]) for (let y = 2; y < 7; y++) coat.set(x, y, 5, PAL.wood); // pack straps
  coat.box(1, 1, 6, 2, 1, 1, PAL.coralLight).box(7, 1, 6, 2, 1, 1, PAL.coralLight);    // pocket flaps
  torso.add(coat.mesh(5, 0, 3.5, paint));

  // Hood, folded down round the neck
  const hood = new Vox()
    .box(0, 0, 0, 10, 2, 4, PAL.coral)
    .box(1, 2, 0, 8, 1, 3, PAL.coralLight)
    .box(2, -1, 0, 6, 1, 1, PAL.coralDark)
    .box(0, 1, 4, 2, 1, 3, PAL.coralLight).box(8, 1, 4, 2, 1, 3, PAL.coralLight)
    .cut((x, y, z) => (x === 0 || x === 9) && z === 0);
  const hoodMesh = hood.mesh(5, 0, 4, paint);
  hoodMesh.position.set(0, 4 * V, -0.8 * V);
  torso.add(hoodMesh);

  // ---- arms
  const arms = [-1, 1].map((side) => {
    const v = new Vox()
      .box(0, 0, 0, 2, 1, 3, PAL.skin)
      .box(0, 1, 0, 2, 5, 3, PAL.coral)
      .box(0, 1, 0, 2, 1, 3, PAL.coralLight);
    const shoulder = pivot(torso, side * 4, 5.2, 0);
    shoulder.add(v.mesh(side < 0 ? 2 : 0, 5.5, 1.5, paint));
    return shoulder;
  });

  // ---- backpack with map tube and lantern
  const pack = pivot(torso, 0, 0, -2.5);
  pack.add(new Vox()
    .box(0, 0, 0, 8, 5, 3, PAL.wood)
    .box(0, 2, 0, 8, 3, 3, PAL.woodLight)
    .box(0, 2, 0, 8, 1, 1, PAL.woodDark)
    .box(1, 0, -1, 6, 2, 1, PAL.woodLight)
    .box(3, 1, -1, 2, 2, 1, PAL.mustardLight)
    .mesh(4, 0, 3, paint));

  const tube = pivot(pack, -2, 1.5, -3.5);
  tube.rotation.z = 0.92;
  tube.add(new Vox()
    .box(0, 0, 0, 3, 12, 3, PAL.cream)
    .box(0, 10, 0, 3, 2, 3, PAL.sea).box(0, 0, 0, 3, 2, 3, PAL.sea)
    .box(0, 6, 0, 3, 1, 3, PAL.mustard)
    .mesh(1.5, 3, 1.5, paint));

  const lantern = pivot(pack, 6, 5, -1.5);
  lantern.add(new Vox()
    .box(-2, 0, 1, 3, 1, 1, PAL.woodDark)          // hook arm
    .box(0, -1, 0, 3, 1, 3, PAL.mustardDark)
    .box(0, -5, 0, 3, 1, 3, PAL.mustardDark)
    .mesh(1.5, 0, 1.5, paint));
  const flameMat = new THREE.MeshBasicMaterial({ color: PAL.glow, ...shine(0.7) });
  const flame = new THREE.Mesh(new THREE.BoxGeometry(3 * V, 3 * V, 3 * V), flameMat);
  flame.position.y = -2.5 * V;
  lantern.add(flame);
  const light = new THREE.PointLight(PAL.mustardLight, GLOW, 2.4, 1.4);
  light.position.y = -2.5 * V;
  lantern.add(light);

  // ---- head
  const head = pivot(torso, 0, NECK, 0);
  const skull = new Vox().box(0, 0, 0, 11, 8, 8, PAL.skin)
    .box(-1, 3, 3, 13, 2, 2, PAL.skin)
    .cut((x, y, z) => y === 0 && (x === 0 || x === 10 || z === 0));
  head.add(skull.mesh(5.5, 0, 4, paint));

  const faces = { open: faceTexture('open'), blink: faceTexture('blink'), happy: faceTexture('happy') };
  const face = new THREE.Mesh(new THREE.PlaneGeometry(FACE_W * V, FACE_H * V), toon({ map: faces.open, color: '#b6aeb6', emissive: '#b8aaa8', emissiveMap: faces.open, ...CLEAR }));   // the face stays readable in shade
  face.position.set(0, 4 * V, 4.04 * V);
  head.add(face);

  const [hd, hm, hl] = [PAL.ink, '#3b2638', PAL.plumDark];
  const hair = new Vox()
    .box(0, 7, 0, 11, 2, 8, hm)
    .box(0, 3, -1, 11, 5, 2, hd)
    .box(-1, 5, 0, 1, 3, 5, hd).box(11, 5, 0, 1, 3, 5, hd);
  const curls = [
    // fringe
    [0.8, 8.6, 7.2, 1.9], [3.6, 9.2, 8, 1.6], [6.2, 8.8, 7.8, 1.8], [8.8, 9.3, 7.6, 1.6], [10.8, 8.4, 6.4, 1.9],
    // crown
    [2, 9.4, 4.4, 2], [5.3, 9.6, 5, 2], [8.8, 9.5, 4, 2.1], [3.4, 9.2, 1, 2], [7.2, 9.4, 1.4, 2],
    // sides
    [-0.1, 7, 4, 1.7], [-0.1, 6, 1, 1.9], [11.1, 7, 4, 1.7], [11.1, 6, 1, 1.9],
    // back
    [1.5, 4.2, -0.3, 1.8], [5.5, 3.8, -0.4, 1.9], [9.5, 4.2, -0.3, 1.8],
    [3.4, 6.6, -0.5, 2], [7.6, 6.6, -0.5, 2],
  ];
  // Neighbouring curls alternate between two sets of tones so they stay separate clumps when tiny
  curls.forEach(([x, y, z, r], i) => hair.ball(x, y, z, r, ...(i % 2 ? [hd, hd, hm] : [hm, hl, '#64435f'])));
  hair.cut((x, y, z) => y > 10 || (z >= 7 && y < 8));
  head.add(hair.mesh(5.5, 0, 4, paint));

  // Glasses: two 5 x 5 rings, raised half a voxel, with arms back to the ears
  const rims = new Vox();
  for (const x0 of [0, 6]) for (let x = 0; x < 5; x++) for (let y = 0; y < 5; y++) {
    const edgeX = x % 4 === 0, edgeY = y % 4 === 0;
    if (edgeX !== edgeY) rims.set(x0 + x, y + 3, 0, PAL.mustardLight);
  }
  rims.set(5, 5, 0, PAL.mustardLight);
  const glasses = rims.mesh(5.5, 0, 0, toon({ vertexColors: true, color: TINT, emissive: '#3a2a10', ...CLEAR }));
  glasses.scale.z = 0.5;
  glasses.position.z = 4.05 * V;
  head.add(glasses);
  for (const x of [-6, 5.5]) {
    const arm = box(x * V, 5 * V, 0.5 * V, 0.5 * V, V, 3.5 * V, toon({ color: PAL.mustard }));
    head.add(arm);
  }

  // ---------------------------------------------------------------- animation
  let clock = 0, held = 1, frame = 0, tick = 0;
  let onStep = null;         // called as each foot lands: ({ foot: 0 | 1, run })
  let blinkAt = 28, waveLeft = 0, look = 0, lookAt = 50, swing = 0;

  function pose(speed) {
    tick++;
    const running = speed >= RUN_MIN, moving = speed > WALK_MIN;
    // 12 sub-frames a cycle: a run shows 4 of them, a walk 6, a creep all 12.
    if (moving) frame = running ? (Math.floor(frame / 3) * 3 + 3) % 12 : (frame + (speed > 1 ? 2 : 1)) % 12;
    else frame = 0;
    if (moving && !running && speed > 1 && frame % 2 === 0) frame++;   // land on the widest stride
    const a = (frame / 12) * Math.PI * 2;
    const s = Math.sin(a);
    const lift = Math.abs(Math.cos(a));   // highest as the legs pass
    const breath = Math.sin(tick / FPS * 2.2);
    if (moving && frame % 6 === 3) onStep?.({ foot: frame === 3 ? 0 : 1, run: running });   // widest stride

    if (moving) {
      const reach = running ? 1.05 : 0.7;
      legs[0].rotation.x = -s * reach;
      legs[1].rotation.x = s * reach;
      // the leg swinging forward picks its foot up
      legs[0].position.y = (HIP + Math.max(0, Math.cos(a)) * (running ? 1.6 : 1)) * V;
      legs[1].position.y = (HIP + Math.max(0, -Math.cos(a)) * (running ? 1.6 : 1)) * V;
      body.position.y = lift * (running ? 1.4 : 0.6) * V;
      torso.rotation.set(running ? 0.2 : 0.06, s * 0.12, 0);
      torso.scale.y = 1;
      arms[0].rotation.set(s * (running ? 1.25 : 0.75), 0, -0.14);
      arms[1].rotation.set(-s * (running ? 1.25 : 0.75), 0, 0.14);
      head.rotation.set(running ? -0.12 : -0.03, -s * 0.08, s * 0.04);
      head.position.y = NECK * V;
      pack.rotation.x = -lift * (running ? 0.12 : 0.05);
      pack.position.y = lift * (running ? 0.7 : 0.3) * V;
    } else {
      for (const leg of legs) { leg.rotation.x = 0; leg.position.y = HIP * V; }
      const inhale = breath > 0.25 ? 1 : 0;
      body.position.y = 0;
      torso.rotation.set(0, 0, 0);
      torso.scale.y = 1 + inhale * 0.045;
      arms[0].rotation.set(0.05, 0, -0.12 - inhale * 0.06);
      arms[1].rotation.set(0.05, 0, 0.12 + inhale * 0.06);
      if (tick >= lookAt) { look = look ? 0 : Math.random() < 0.5 ? -0.42 : 0.42; lookAt = tick + (look ? 18 : 40 + Math.random() * 50); }
      head.rotation.set(0, waveLeft > 0 ? 0 : head.rotation.y + (look - head.rotation.y) * 0.5, 0);
      head.position.y = (NECK + (breath > 0.5 ? 0.35 : 0)) * V;
      pack.rotation.x = 0;
      pack.position.y = 0;
    }

    // Lantern hangs true and swings a beat behind.
    const push = moving ? s * (running ? 0.5 : 0.28) : Math.sin(tick / FPS * 1.4) * 0.07;
    swing += (push - swing) * 0.6;
    lantern.rotation.set(swing - torso.rotation.x, 0, swing * 0.4);
    const flicker = tick % 7 === 0 ? 0.9 : 1;
    flameMat.color.set(PAL.glow).multiplyScalar(flicker);
    light.intensity = GLOW * flicker;

    arms[1].position.set(4 * V, 5.2 * V, 0);
    arms[1].scale.y = 1;
    if (waveLeft > 0) {
      // Reach up and out past the hair, or the hand gets lost behind it
      arms[1].position.set(5.2 * V, 6 * V, V);
      arms[1].scale.y = 1.4;
      const beat = Math.floor(waveLeft / 2) % 2 ? 0.3 : -0.2;
      arms[1].rotation.set(-0.15, 0, 1.95 + beat);
      if (!moving) { head.rotation.z = -0.09; torso.rotation.z = -0.05; }
      waveLeft--;
    }

    let mood = 'open';
    if (waveLeft > 0) mood = 'happy';
    else if (tick >= blinkAt) {
      mood = 'blink';
      if (tick >= blinkAt + 2) blinkAt = tick + (Math.random() < 0.2 ? 3 : 25 + Math.random() * 40);
    }
    if (face.material.map !== faces[mood]) face.material.map = face.material.emissiveMap = faces[mood];
  }

  pose(0);

  // Rounded boxes round the parts that cloth can meet, each in its part's own space, in world units.
  const solid = (node, min, max, round) => ({ node, min: min.map((n) => n * V), max: max.map((n) => n * V), round: round * V });
  const solids = [
    solid(torso, [-5, 0, -4.8], [5, 7, 3.5], 1.5),
    solid(head, [-7.6, 0, -6.6], [7.6, 11.2, 5.8], 2.2),
    ...arms.map((arm, i) => solid(arm, [i ? 0 : -2, -5.5, -1.5], [i ? 2 : 0, 0.5, 1.5], 1)),
    solid(pack, [-4, 0, -4], [4, 5, 0], 1),
    solid(tube, [-1.5, -3, -1.5], [1.5, 9, 1.5], 1.2),
    solid(lantern, [-1.5, -5, -1.5], [1.5, 1, 1.5], 1.2),
  ];

  return {
    group, solids,
    set onStep(fn) { onStep = fn; },
    // speed is in units per second: above 0.15 walks, 3 and up runs.
    update(dt, { speed = 0, wading = false } = {}) {
      shadow.visible = !wading;
      clock += Math.min(dt, 0.25);
      const started = held <= WALK_MIN !== speed <= WALK_MIN;   // react at once to stop and start
      held = speed;
      if (started) clock = Math.max(clock, 1 / FPS);
      while (clock >= 1 / FPS) { clock -= 1 / FPS; pose(speed); }
    },
    wave() { if (waveLeft <= 0) waveLeft = 18; },
    lantern: light,
  };
}
