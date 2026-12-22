// The garden pond: a stepped bed to wade in, pixel water, drifting lily pads, splashes, drips and wet footprints.
//
// The surface is one small texture, 16 texels per unit, redrawn WATER_FPS times a second. Rings and the
// line round Juno's body are painted into it, so they share the pixels of everything else on the ground.
import * as THREE from 'three';
import { PAL as P, TEXELS, toon, box3 } from './shared.js';

const { sin, cos, PI, min, max, floor, hypot, abs, atan2, random } = Math;
const TAU = PI * 2;

export const POND = { x: -5.95, z: 3.75, r: 1.3 };
export const WATER = -0.05;                       // height of the surface
// Bed: [distance in from the bank, height]. Each step is well under what Juno can climb.
const BED = [[0, -0.2], [0.34, -0.35], [0.66, -0.5]];
const SQUASH = 1.12;                              // a little shorter from front to back
const WATER_FPS = 12;

const lobes = (a) => 1 + 0.05 * sin(3 * a);
// Distance from the bank: negative in the water.
export function pondDist(x, z) {
  const dx = x - POND.x, dz = (z - POND.z) * SQUASH;
  return hypot(dx, dz) - POND.r * lobes(atan2(dz, dx));
}
const bankPoint = (a, inset) => { const r = max(0, POND.r * lobes(a) - inset); return [POND.x + cos(a) * r, POND.z + sin(a) * r / SQUASH]; };

const hash = (x, y = 0) => { const s = sin(x * 127.1 + y * 311.7) * 43758.5453; return s - floor(s); };
// Kerb stones (drawn by exterior.js). Low enough to step over from the bed. Two are missing, by the path.
export const KERB = Array.from({ length: 15 }, (_, i) => {
  const a = i / 15 * TAU, r = POND.r + 0.16;
  return { i, a, x: POND.x + cos(a) * r, z: POND.z + sin(a) * r / SQUASH, s: 0.2 + 0.12 * hash(i, 2), h: 0.09 + 0.05 * hash(i, 8) };
}).filter(({ i }) => i !== 2 && i !== 3);
// Reeds are solid, so they never slice through anyone.
export const REEDS = [[-7.05, 4.4], [-6.75, 4.75], [-7.35, 3.35], [-5.5, 4.95], [-6.6, 2.55]];

// ------------------------------------------------------------------ floors

// Stretch of the line z that lies at least `inset` in from the bank, or null.
function chord(z, inset) {
  let a = null, b = null;
  for (let x = POND.x - 1.5; x <= POND.x + 1.5; x += 0.02) if (pondDist(x, z) < -inset) { a ??= x; b = x; }
  return a === null ? null : [a, b];
}

// Splits a strip of meadow where the pond is. Strips elsewhere come back whole.
export function dryStrips(x0, x1, z0, z1) {
  if (z1 < POND.z - 1.3 || z0 > POND.z + 1.3) return [box3(x0, -0.5, z0, x1, 0, z1)];
  const out = [], n = 4, d = (z1 - z0) / n;
  for (let i = 0; i < n; i++) {
    const a = z0 + i * d, b = a + d, wet = [chord(a, 0), chord(b, 0)], top = [a, b + 0.005];
    if (!wet[0] || !wet[1]) { out.push(box3(x0, -0.5, top[0], x1, 0, top[1])); continue; }
    out.push(box3(x0, -0.5, top[0], max(wet[0][0], wet[1][0]), 0, top[1]), box3(min(wet[0][1], wet[1][1]), -0.5, top[0], x1, 0, top[1]));
  }
  return out;
}

function bedFloors() {
  const out = [], d = 0.125, E = 0.01;
  // `surface` is where a click on this floor is seen: the top of the water, not the bed under it.
  const add = (x0, x1, z, y) => { if (x1 > x0) out.push(Object.assign(box3(x0 - E, y - 0.3, z, x1 + E, y, z + d + E), { surface: WATER })); };
  for (let z = POND.z - 1.375; z < POND.z + 1.375; z += d) {
    // Outer edge from the wider side of the strip, so there is never a gap towards the grass.
    const ends = [chord(z, 0), chord(z + d, 0)].filter(Boolean);
    if (!ends.length) continue;
    const rings = [[min(...ends.map((e) => e[0])), max(...ends.map((e) => e[1]))], chord(z + d / 2, BED[1][0]), chord(z + d / 2, BED[2][0])];
    for (let k = 0; k < 3 && rings[k]; k++) {
      const [a, b] = rings[k], inner = rings[k + 1];
      if (!inner) add(a, b, z, BED[k][1]);
      else { add(a, inner[0], z, BED[k][1]); add(inner[1], b, z, BED[k][1]); }
    }
  }
  return out;
}

// ------------------------------------------------------------------ drawing

function bedMesh() {
  const pos = [], nor = [], col = [], N = 40, c = new THREE.Color();
  const quad = (a, b, d, e, n, hex) => { c.set(hex); for (const p of [a, b, d, a, d, e]) { pos.push(...p); nor.push(...n); col.push(c.r, c.g, c.b); } };
  const at = (a, inset, y) => { const [x, z] = bankPoint(a, inset); return [x, y, z]; };
  const floors = [P.verdigris, P.sea, P.seaDark], sides = [P.wood, P.wood, P.woodDark];
  for (let i = 0; i < N; i++) {
    const a = i / N * TAU, b = (i + 1) / N * TAU, m = (a + b) / 2, n = [-cos(m), 0, -sin(m)];
    BED.forEach(([inset, y], k) => {
      const out = k ? inset : -0.09, next = BED[k + 1]?.[0] ?? 9, above = k ? BED[k - 1][1] : -0.001;   // the bank tucks under the turf
      quad(at(b, out, above), at(a, out, above), at(a, out, y), at(b, out, y), n, sides[k]);
      quad(at(b, out, y), at(a, out, y), at(a, next, y), at(b, next, y), [0, 1, 0], floors[k]);
    });
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  const m = new THREE.Mesh(g, toon({ vertexColors: true, side: THREE.DoubleSide }));
  m.receiveShadow = true;
  return m;
}

function lilyPad([x, z, r], flower) {
  const g = new THREE.Group(), part = (geo, color, px = 0, py = 0, pz = 0) => {
    const m = new THREE.Mesh(geo, toon({ color })); m.position.set(px, py, pz); m.receiveShadow = true; g.add(m);
  };
  part(new THREE.CylinderGeometry(r, r, 0.03, 8), P.leafLight);
  part(new THREE.BoxGeometry(0.05, 0.004, r), P.leafDark, 0, 0.018, r / 2);
  if (flower) { part(new THREE.BoxGeometry(0.14, 0.1, 0.14), P.coralLight, 0.02, 0.07, 0.01); part(new THREE.BoxGeometry(0.06, 0.05, 0.06), P.mustardLight, 0.02, 0.125, 0.01); }
  g.position.set(x, WATER + 0.02, z);
  return { g, r, home: [x, z], phase: x * 7 };
}

const rgb = (hex) => { const n = parseInt(hex.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255]; };

export function createPond() {
  const group = new THREE.Group(); group.name = 'pond';
  group.add(bedMesh());

  // ---- the surface
  const W = 48, H = 44, X0 = (floor((POND.x + 10) * TEXELS) - W / 2) / TEXELS - 10, Z0 = (floor((POND.z + 10) * TEXELS) - H / 2) / TEXELS - 10;
  const data = new Uint8Array(W * H * 4), map = new THREE.DataTexture(data, W, H);
  map.colorSpace = THREE.SRGBColorSpace; map.magFilter = map.minFilter = THREE.NearestFilter;
  // See-through water. The target keeps an alpha under 0.75, which means "no ink outline" (see render.js).
  const skin = toon({ map, transparent: true, alphaTest: 0.25, blending: THREE.CustomBlending,
    blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ConstantAlphaFactor, blendDstAlpha: THREE.ZeroFactor });
  skin.blendAlpha = 0.72;
  const plane = new THREE.PlaneGeometry(W / TEXELS, H / TEXELS); plane.rotateX(-PI / 2);
  { const uv = plane.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setY(i, 1 - uv.getY(i)); }   // row 0 at the back
  const surface = new THREE.Mesh(plane, skin);
  surface.position.set(X0 + W / TEXELS / 2, WATER, Z0 + H / TEXELS / 2);
  surface.receiveShadow = false;                  // shade falls on the bed; a flat shadow on top would hide the depth
  group.add(surface);

  const SEA = 0, DARK = 1, LIGHT = 2, GLINT = 3, FOAM = 4;
  const INK = [[...rgb(P.verdigris), 178], [...rgb(P.sea), 196], [...rgb(P.seaLight), 196], [...rgb(P.mint), 225], [...rgb(P.white), 250]];
  const weave = new Uint8Array(32 * 32);          // the still pattern, which slides slowly
  const dash = (x, y, w, v) => { for (let i = 0; i < w; i++) weave[(y & 31) * 32 + ((x + i) & 31)] = v; };
  for (const [x, y, w] of [[2, 3, 6], [15, 6, 9], [5, 13, 7], [21, 17, 7], [9, 22, 6], [24, 28, 6], [1, 27, 5]]) { dash(x, y, w, LIGHT); dash(x + 2, y + 1, max(1, w - 4), GLINT); }
  for (const [x, y, w] of [[10, 9, 5], [26, 11, 4], [15, 26, 6], [3, 18, 4]]) dash(x, y, w, DARK);
  const inset = new Float32Array(W * H);
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) inset[j * W + i] = pondDist(X0 + (i + 0.5) / TEXELS, Z0 + (j + 0.5) / TEXELS);

  const rings = [];                               // { x, z, age, life, power } in texels
  function ripple(x, z, power = 1) {
    if (pondDist(x, z) > 0) return false;
    if (rings.length > 11) rings.shift();
    rings.push({ x: (x - X0) * TEXELS, z: (z - Z0) * TEXELS, age: 0, life: 0.7 + 0.5 * power, power });
    return true;
  }

  function paint(time, body) {
    const ox = floor(time * 1.5), oy = floor(time * 0.75);
    for (let j = 0, n = 0; j < H; j++) for (let i = 0; i < W; i++, n++) {
      const o = n * 4;
      if (inset[n] > 0.08) { data[o + 3] = 0; continue; }
      let v = inset[n] > -0.09 ? LIGHT : weave[((j - oy) & 31) * 32 + ((i + ox) & 31)];
      for (const r of rings) {
        const d = hypot(i + 0.5 - r.x, j + 0.5 - r.z), k = r.age / r.life, radius = 2 + k * (5 + 9 * r.power);
        // The ring breaks up into dashes as it fades.
        if (abs(d - radius) < 0.6 && (k < 0.55 || floor(atan2(j + 0.5 - r.z, i + 0.5 - r.x) * 4 + r.x) & 1)) v = k < 0.4 ? FOAM : GLINT;
        else if (k < 0.7 && abs(d - radius + 1.6) < 0.6 && v < GLINT) v = DARK;
      }
      if (body) {
        const d = hypot(i + 0.5 - body.x, j + 0.5 - body.z);
        if (d < body.r) v = DARK; else if (d < body.r + 1) v = FOAM;
      }
      const c = INK[v]; data[o] = c[0]; data[o + 1] = c[1]; data[o + 2] = c[2]; data[o + 3] = c[3];
    }
    map.needsUpdate = true;
  }

  // ---- lily pads, nudged aside by anyone who wades past
  const pads = [[-6.35, 3.35, 0.26], [-5.75, 4.25, 0.2], [-6.55, 4.05, 0.17], [-5.45, 3.35, 0.15]].map((p, i) => lilyPad(p, i === 0));
  for (const p of pads) group.add(p.g);
  function drift(dt, time, p, wading) {
    for (const pad of pads) {
      const at = pad.g.position, home = 1 - Math.exp(-dt * 0.8);
      at.x += (pad.home[0] + 0.02 * sin(time * 0.6 + pad.phase) - at.x) * home; at.z += (pad.home[1] + 0.02 * cos(time * 0.5 + pad.phase) - at.z) * home;
      for (let pass = 0; pass < 6; pass++) {
        const push = (x, z, gap, share) => {
          const dx = at.x - x, dz = at.z - z, d = hypot(dx, dz) || 1e-3;
          // A little sideways too, so a pad caught against the bank slips round instead of sticking.
          if (d < gap) { const k = (gap - d) * share / d; at.x += (dx - dz * 0.35) * k; at.z += (dz + dx * 0.35) * k; }
        };
        if (wading) push(p.x, p.z, pad.r + 0.4, 1);
        for (const o of pads) if (o !== pad) push(o.g.position.x, o.g.position.z, pad.r + o.r + 0.02, 0.5);
        const over = pondDist(at.x, at.z) + pad.r + 0.03, dx = POND.x - at.x, dz = POND.z - at.z, d = hypot(dx, dz) || 1;
        if (over > 0) { at.x += dx / d * over; at.z += dz / d * over; }
      }
    }
  }

  // ---- drops and wet footprints
  const dropMat = new THREE.MeshBasicMaterial({ color: P.mint });
  const drops = Array.from({ length: 22 }, () => ({ t: 0, p: new THREE.Vector3(), v: new THREE.Vector3(), floor: 0 }));
  const dropMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1 / TEXELS, 1.4 / TEXELS, 1 / TEXELS), dropMat, drops.length);
  const printMat = new THREE.MeshBasicMaterial({ color: P.ink, transparent: true, opacity: 0.34, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
  const prints = Array.from({ length: 12 }, () => ({ t: 0, x: 0, y: 0, z: 0, ry: 0, k: 1 }));
  const flat = new THREE.PlaneGeometry(3 / TEXELS, 4 / TEXELS); flat.rotateX(-PI / 2);
  const printMesh = new THREE.InstancedMesh(flat, printMat, prints.length);
  for (const m of [dropMesh, printMesh]) { m.frustumCulled = false; group.add(m); }
  let nextDrop = 0, nextPrint = 0;
  function drop(x, y, z, vx, vy, vz, floorY) {
    const d = drops[nextDrop++ % drops.length];
    d.t = 1.5; d.p.set(x, y, z); d.v.set(vx, vy, vz); d.floor = floorY;
  }
  function splash(x, z, n, up) {
    for (let i = 0; i < n; i++) {
      const a = (i + random() * 0.7) / n * TAU, s = 0.5 + random() * 0.6;
      drop(x + cos(a) * 0.3, WATER + 0.03, z + sin(a) * 0.3, cos(a) * s, up * (0.7 + random() * 0.5), sin(a) * s, WATER);
    }
  }
  const M4 = new THREE.Matrix4(), Q = new THREE.Quaternion(), S = new THREE.Vector3(), AT = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
  function place(mesh, i, x, y, z, ry, sx, sy, sz) { mesh.setMatrixAt(i, M4.compose(AT.set(x, y, z), Q.setFromAxisAngle(UP, ry), S.set(sx, sy, sz))); mesh.instanceMatrix.needsUpdate = true; }
  function settle(dt) {
    drops.forEach((d, i) => {
      if (d.t <= 0) return;
      d.t -= dt; d.v.y -= 7 * dt; d.p.addScaledVector(d.v, dt);
      const land = d.p.y < d.floor;
      if (land) { d.t = 0; if (pondDist(d.p.x, d.p.z) < -0.05 && random() < 0.4) ripple(d.p.x, d.p.z, 0.05); }
      const k = d.t > 0 ? 1 : 0;
      place(dropMesh, i, d.p.x, d.p.y, d.p.z, 0, k, k, k);
    });
    prints.forEach((o, i) => {
      if (o.t <= 0) return;
      o.t -= dt;
      // Dries from the outside in, a texel at a time.
      const k = o.t <= 0 ? 0 : min(o.k, Math.ceil(o.t / 1.6) / 3);
      place(printMesh, i, o.x, o.y, o.z, o.ry, k, 1, k);
    });
    dropMesh.visible = drops.some((d) => d.t > 0); printMesh.visible = prints.some((o) => o.t > 0);
  }
  drops.forEach((_, i) => place(dropMesh, i, 0, 0, 0, 0, 0, 0, 0)); prints.forEach((_, i) => place(printMesh, i, 0, 0, 0, 0, 0, 0, 0));

  // ---- Juno
  let depth = 0, wet = 0, drip = 0, tick = 1, trail = 0;
  const events = { splash: null };                // ({ out, depth }) as Juno steps in or climbs out

  function update(dt, time, { position: p, speed = 0 }) {
    const was = depth > 0;
    const deep = pondDist(p.x, p.z) < 0.05 ? WATER - p.y : 0;
    depth = deep > (was ? 0.02 : 0.06) ? deep : 0;
    if (!was && depth) { ripple(p.x, p.z, 1); splash(p.x, p.z, speed > 2.6 ? 12 : 7, speed > 2.6 ? 2 : 1.5); events.splash?.({ out: false, run: speed > 2.6 }); trail = 0; }
    if (was && !depth) { splash(p.x, p.z, 5, 1.2); events.splash?.({ out: true, run: speed > 2.6 }); }
    if (depth) {
      wet = 1;
      trail += speed * dt;
      if (trail > 0.42) { trail = 0; ripple(p.x, p.z, 0.45); }
    } else if (wet > 0) {
      wet = max(0, wet - dt / 6);
      drip += dt;
      if (drip > 0.16 + 0.5 * (1 - wet) && wet > 0.3) {
        drip = 0; const a = random() * TAU;
        drop(p.x + cos(a) * 0.24, p.y + 0.3, p.z + sin(a) * 0.2, 0, 0, 0, p.y);
      }
    }
    drift(dt, time, p, depth > 0);
    for (const r of rings) r.age += dt;
    for (let i = rings.length - 1; i >= 0; i--) if (rings[i].age >= rings[i].life) rings.splice(i, 1);
    settle(dt);
    tick += dt * WATER_FPS;
    if (tick >= 1) { tick %= 1; paint(time, depth ? { x: (p.x - X0) * TEXELS, z: (p.z - Z0) * TEXELS, r: depth > 0.22 ? 6 : 5 } : null); }
  }

  // Call as each foot lands.
  function step({ foot }, p, ry) {
    if (depth) { if (depth > 0.1) splash(p.x, p.z, 2, 0.9); return; }
    if (wet <= 0) return;
    const o = prints[nextPrint++ % prints.length], side = foot ? 0.12 : -0.12;
    Object.assign(o, { t: 1.6 * 3 * (0.45 + 0.55 * wet), x: p.x + cos(ry) * side, y: p.y + 0.02, z: p.z - sin(ry) * side, ry, k: wet > 0.5 ? 1 : 0.67 });
  }

  const colliders = REEDS.map(([x, z]) => box3(x - 0.1, 0, z - 0.1, x + 0.1, 1, z + 0.1));
  const walkables = [...bedFloors(), ...KERB.map(({ x, z, s, h }) => box3(x - s * 0.7, 0, z - s * 0.7, x + s * 0.7, h, z + s * 0.7))];

  return {
    group, surface, colliders, walkables, update, step, ripple, events,
    get depth() { return depth; },                // how far up Juno the water comes, 0 on dry land
    // Share of the usual speed that is left in the water.
    get pace() { return depth ? 0.78 - 0.7 * min(depth, 0.45) : 1; },
  };
}
