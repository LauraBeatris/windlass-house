// Things in the world that answer a click: where they are, what lights up, and what they do.
// The garden ones act at once; the indoor ones are the interactables from interior.js.
import * as THREE from 'three';
import { L, PAL, box3, pixelTexture, toon } from './shared.js';

const { sin, cos, PI, max, min, hypot } = Math;
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const ball = (x, y, z, r) => new THREE.Sphere(V(x, y, z), r);
const F = L.floorY + 0.02, LOFT = L.loft.y + 0.02;

// What to outline and what to hit for each indoor item, in world units.
const INDOORS = {
  stove: ['Stove', box3(-2.6, F, -3.0, -1.4, 2.55, -2.02)],
  lamp: ['Lamp', box3(-3.99, F, 1.02, -3.34, 2.02, 1.68)],
  globe: ['Globe', box3(-3.05, 1.24, 2.5, -2.45, 1.95, 3.0)],
  chart: ['Map table', box3(0.42, F, -0.18, 2.4, 1.45, 1.08)],
  radio: ['Radio', box3(3.45, 0.98, 0.42, 3.99, 1.75, 1.1)],
  winch: ['Winch', box3(2.6, F, 1.82, 3.8, 2.02, 2.98)],
  lantern: ['Lantern', box3(-2.8, 3.55, 2.32, -2.2, 4.25, 2.9)],
  glider: ['Paper glider', null],
};

// Meshes under `root` that lie in a box. Merged ones give up just the triangles that do.
const corner = new THREE.Vector3(), size = new THREE.Box3();
function within(root, box) {
  const out = [];
  root.updateWorldMatrix(true, true);
  root.traverse((o) => {
    if (!o.isMesh) return;
    o.geometry.boundingBox ?? o.geometry.computeBoundingBox();
    size.copy(o.geometry.boundingBox).applyMatrix4(o.matrixWorld);
    if (!size.intersectsBox(box)) return;
    if (box.containsBox(size)) { out.push(o); return; }
    const p = o.geometry.attributes.position, uv = o.geometry.attributes.uv, ix = o.geometry.index, keep = [], keepUv = [], n = ix ? ix.count : p.count;
    for (let i = 0; i < n; i += 3) {
      const tri = [0, 1, 2].map((k) => (ix ? ix.getX(i + k) : i + k));
      if (!tri.every((k) => box.containsPoint(corner.fromBufferAttribute(p, k).applyMatrix4(o.matrixWorld)))) continue;
      for (const k of tri) { keep.push(p.getX(k), p.getY(k), p.getZ(k)); keepUv.push(uv.getX(k), uv.getY(k)); }
    }
    if (!keep.length) return;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(keep, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(keepUv, 2));
    const part = new THREE.Mesh(g, o.material);
    part.matrixWorld.copy(o.matrixWorld);
    out.push(part);
  });
  return out;
}
const meshesOf = (...roots) => { const out = []; for (const r of roots) r.traverse((o) => { if (o.isMesh) out.push(o); }); return out; };
const once = (fn) => { let v; return () => (v ??= fn()); };

export function createThings({ exterior, interior, controls, sound }) {
  const { sides: G, parts, balloons, goat, zeds, winch, beds, pond, rustle } = exterior;
  const group = new THREE.Group(); group.name = 'things';
  const list = [], tickers = [];
  const outdoors = () => !controls.inside;
  // act(point) runs at once. `reach` lets Juno do it with F from that close; `game` offers a minigame.
  const add = (thing) => { list.push({ visible: () => true, reach: 0, ...thing, hits: [].concat(thing.hits) }); return list.at(-1); };

  // ---- balloons
  const names = { stripes: 'Striped balloon', quilt: 'Quilted balloon', stars: 'Starry balloon', rings: 'Ringed balloon', teal: 'Teal balloon' };
  for (const o of balloons) {
    const s = ball(0, 0, 0, o.r * 1.06), way = V(0, 0, 0); let k = 9;
    add({
      id: `balloon-${o.kind}`, name: names[o.kind], game: 'balloons', at: o.g.position, hits: s, visible: () => G.roof.visible, meshes: once(() => meshesOf(o.g)),
      act(point, ray) { k = 0; way.copy(ray.direction).setY(0.1).normalize(); if (point) way.addScaledVector(V(0, 0, 0).copy(o.g.position).sub(point).setY(0), 0.35); sound.play('boing', { size: o.r }); },
    });
    tickers.push((dt) => {
      s.center.copy(o.g.position);
      if (k > 3) { o.squash = 0; o.push.set(0, 0, 0); return; }
      k += dt;
      o.squash = sin(k * 13) * Math.exp(-k * 2.8) * 0.24;
      o.push.copy(way).multiplyScalar(sin(k * 4.2) * Math.exp(-k * 1.5) * 0.75);
    });
  }

  // ---- goat
  let awake = 0;
  add({
    id: 'goat', name: 'Goat', use: 'Wake the goat', reach: 1.5, at: V(-4.6, 0.5, 6.2), hits: box3(-5.4, 0, 5.75, -3.85, 1.0, 6.65), meshes: once(() => meshesOf(goat.group)),
    act() { awake = 4; sound.play('bleat'); },
  });
  tickers.push((dt, t) => {
    awake = max(0, awake - dt);
    const e = min(1, awake * 3, (4 - awake) * 6);
    if (!awake) return;
    goat.head.position.y += 0.2 * e; goat.head.rotation.z += 0.32 * e; goat.head.rotation.y = sin(awake * 2.2) * 0.5 * e;
    for (const z of zeds) z.m.scale.setScalar(0.001);
    if (awake < 0.05) goat.head.rotation.y = 0;
  });

  // ---- apple tree
  const tree = V(-6.9, 0, 0.1);
  const apples = (parts.apple ?? []).map((m) => ({ m, home: m.position.clone(), v: V(0, 0, 0), t: -1 }));
  add({
    id: 'tree', name: 'Apple tree', use: 'Shake the tree', reach: 1.35, at: V(-6.9, 1, 0.1), hits: [ball(-6.9, 3.0, 0.1, 1.6), box3(-7.15, 0, -0.15, -6.65, 1.7, 0.35)], visible: () => G.left.visible,
    meshes: once(() => within(G.left, box3(-9.4, 0.02, -2.5, -4.35, 4.9, 2.5))),
    act() {
      sound.play('rustle');
      apples.filter((a) => a.t < 0).sort(() => Math.random() - 0.5).slice(0, 3).forEach((a, i) => { a.v.set(a.home.x * 0.5, 0.6 + i * 0.3, a.home.z * 0.5); a.t = 0; a.wait = i * 0.14; });
      shake = 1;
    },
  });
  let shake = 0;
  tickers.push((dt) => {
    shake = max(0, shake - dt * 1.6);
    for (const a of apples) {
      if (a.t < 0) { a.m.position.x = a.home.x + sin(shake * 40) * 0.05 * shake; continue; }
      if (a.wait > 0) { a.wait -= dt; continue; }
      a.t += dt;
      if (a.t < 5) {
        a.v.y -= 11 * dt; a.m.position.addScaledVector(a.v, dt);
        if (a.m.position.y < 0.13) {
          a.m.position.y = 0.13;
          if (a.v.y < -1.2) { if (a.v.y < -3) sound.play('thud'); a.v.y *= -0.32; } else a.v.y = 0;
          a.v.x *= 0.72; a.v.z *= 0.72;
        }
        if (a.v.y === 0) { a.v.x *= Math.exp(-dt * 4); a.v.z *= Math.exp(-dt * 4); }
        a.m.rotation.z -= a.v.x * dt * 5;
        a.m.scale.setScalar(a.t > 4.6 ? max(0.001, (5 - a.t) / 0.4) : 1);
      } else { // a new one grows
        a.m.position.copy(a.home); a.m.rotation.z = 0; a.m.scale.setScalar(max(0.001, min(1, (a.t - 6) / 1.5)));
        if (a.t > 7.5) a.t = -1;
      }
    }
  });

  // ---- pond
  const WATER = 0.03;                                      // height of its surface
  const ringMat = new THREE.MeshBasicMaterial({ color: PAL.white, transparent: true, blending: THREE.NoBlending, opacity: 0.5 });
  const ringGeo = new THREE.RingGeometry(0.86, 1, 20); ringGeo.rotateX(-PI / 2);
  const rings = Array.from({ length: 6 }, () => { const m = new THREE.Mesh(ringGeo, ringMat); m.visible = false; group.add(m); return { m, t: 1 }; });
  // The only way in to the ripples: rings spreading from a spot on the water.
  function ripplePond(x, z) {
    rings.filter((r) => r.t >= 1).slice(0, 3).forEach((r, i) => { r.t = -i * 0.22; r.m.position.set(x, WATER + 0.015 + i * 0.002, z); r.room = max(0.35, pond.r * 0.92 - hypot(x - pond.x, (z - pond.z) * 1.12)); });
  }
  add({
    id: 'pond', name: 'Pond', use: 'Ripple the pond', reach: 1.75, at: V(pond.x, 0.1, pond.z), hits: box3(pond.x - 0.95, WATER - 0.03, pond.z - 0.85, pond.x + 0.95, WATER + 0.03, pond.z + 0.85),
    meshes: once(() => within(G.base, box3(pond.x - pond.r * 1.12, WATER - 0.01, pond.z - pond.r * 1.05, pond.x + pond.r * 1.12, WATER + 0.01, pond.z + pond.r * 1.05))),
    act(point) {
      if (point) ripplePond(point.x, point.z); else ripplePond(pond.x, pond.z);
      sound.play('plip');
    },
  });
  tickers.push((dt) => { for (const r of rings) { if (r.t >= 1) { r.m.visible = false; continue; } r.t += dt / 1.3; r.m.visible = r.t > 0 && r.t < 1; r.m.scale.setScalar(max(0.01, 0.08 + r.room * r.t)); } });

  // ---- strings of lanterns
  const off = exterior.glow.clone(); off.color.set('#8d7fa6'); off.opacity = 1;
  parts.strings.forEach((s, i) => {
    const lamps = meshesOf(s), p = lamps[0].geometry.attributes.position, hits = []; let on = true;
    for (let k = 0; k + 72 <= p.count; k += 72) { // 72 corners to a lamp
      size.makeEmpty(); for (let j = k; j < k + 72; j++) size.expandByPoint(corner.fromBufferAttribute(p, j));
      const c = size.getCenter(V(0, 0, 0)); hits.push(ball(c.x, c.y, c.z, 0.27));
    }
    add({
      id: `lanterns-${i}`, name: 'Lanterns', at: hits[hits.length >> 1].center, hits, visible: () => G.roof.visible, meshes: () => lamps,
      act() { on = !on; for (const m of lamps) m.material = on ? exterior.glow : off; sound.play('lantern', { on, outside: true }); },
    });
  });

  // ---- letterbox
  const [flap] = parts.flap, [flag] = parts.flag; let post = 9;
  const letter = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.13, 0.02), toon({ map: pixelTexture(10, 7, (px) => { px(0, 0, PAL.white, 10, 7); for (let i = 0; i < 5; i++) { px(i, Math.floor(i * 0.8), PAL.stoneLight); px(9 - i, Math.floor(i * 0.8), PAL.stoneLight); } px(4, 3, PAL.coral, 2, 2); }) }));
  letter.castShadow = true; letter.visible = false; flap.parent.add(letter);
  add({
    id: 'letterbox', name: 'Letterbox', use: 'Check the letterbox', reach: 1.1, at: V(-0.55, 1, 7.3), hits: box3(-0.85, 0, 6.95, -0.25, 1.5, 7.7),
    meshes: once(() => [...within(G.base, box3(-0.95, 0.4, 6.85, -0.12, 1.5, 7.75)), ...meshesOf(flap, flag)]),
    act() { post = 0; sound.play('flap'); },
  });
  tickers.push((dt) => {
    if (post > 3) { flap.rotation.x = flag.rotation.x = 0; letter.visible = false; return; }
    post += dt;
    const e = min(1, post * 6, max(0, (3 - post) * 5)), k = max(0, min(1, (post - 0.2) * 3, (2.6 - post) * 3));
    flap.rotation.x = e * 1.75 + sin(post * 22) * 0.12 * Math.exp(-post * 5); flag.rotation.x = -e * 1.5;
    letter.visible = k > 0; letter.position.set(0, 1.03 + sin(post * 9) * 0.03 * k, 0.22 + 0.26 * k); letter.rotation.x = -0.5 * k;
  });

  // ---- signpost
  const [arrows] = parts.arrows; let spin = 9;
  add({
    id: 'signpost', name: 'Signpost', use: 'Spin the signpost', reach: 1.1, at: V(-2.0, 1.4, 6.6), hits: [box3(-2.75, 0.95, 6.1, -1.2, 2.2, 7.1), box3(-2.15, 0, 6.45, -1.85, 1, 6.75)],
    meshes: once(() => [...within(G.base, box3(-2.4, 0.3, 6.35, -1.75, 2.35, 6.9)), ...meshesOf(arrows)]),
    act() { spin = 0; sound.play('spin'); },
  });
  tickers.push((dt) => { spin = min(9, spin + dt); arrows.rotation.y = spin < 2 ? PI * 6 * (1 - (1 - spin / 2) ** 3) : 0; });

  // ---- telescope
  const [scope] = parts.scope; let aim = 0, from = 0, sweep = 9;
  add({
    id: 'telescope', name: 'Telescope', use: 'Look through the telescope', game: 'stars', reach: 1.1, at: V(7.95, 1.1, 1.15), hits: box3(7.45, 0, 0.7, 8.75, 1.95, 1.6),
    meshes: once(() => [...within(G.base, box3(7.3, 0.03, 0.6, 8.6, 1.3, 1.7)), ...meshesOf(scope)]),
    act() { from = scope.rotation.y; aim = aim === 0 ? 0.9 : aim > 0 ? -0.9 : 0; sweep = 0; sound.play('swivel'); },
  });
  tickers.push((dt) => { sweep = min(9, sweep + dt); const k = min(1, sweep / 0.9), e = 1 - (1 - k) ** 3; scope.rotation.y = from + (aim - from) * e; });

  // ---- roof winch
  let crank = 0, turned = 0;
  add({ id: 'roofwinch', name: 'Balloon winch', game: 'balloons', at: V(-0.15, 8.42, 0.36), hits: box3(-1.05, 7.85, -0.2, 1.0, 9.05, 0.95), visible: () => G.roof.visible, meshes: once(() => meshesOf(winch)), act() { crank = 1; sound.play('winch', { outside: true }); } });
  tickers.push((dt) => { crank = max(0, crank - dt / 1.6); turned += crank * dt * 11; winch.rotation.x += turned; });

  // ---- plants
  const plants = { red: 'Flowers', gold: 'Flowers', white: 'Flowers', lilac: 'Flowers', lamb: 'Lamb’s ear', bush: 'Bush', berry: 'Berry bush', shroom: 'Toadstools' };
  let shaken = 9;
  for (const [kind, spots] of Object.entries(beds ?? {})) {
    const big = kind === 'bush' || kind === 'berry', r = big ? 0.42 : 0.3;
    for (const [x, z] of spots) add({
      id: `plant-${kind}-${x},${z}`, name: plants[kind] ?? 'Flowers', small: true, at: V(x, 0.3, z), hits: ball(x, big ? 0.35 : 0.27, z, r), visible: () => true,
      meshes: once(() => within(G.base, box3(x - r - 0.12, -0.02, z - r - 0.12, x + r + 0.12, 1.1, z + r + 0.12))),
      act() { shaken = 0; rustle.value.set(x, z, 0.75, 0); sound.play('rustle', { level: 0.7 }); },
    });
  }
  tickers.push((dt) => { if (shaken > 2) { rustle.value.w = 0; return; } shaken += dt; rustle.value.w = sin(shaken * 24) * 0.13 * Math.exp(-shaken * 2.6); });

  // ---- indoors: used by Juno, not by the pointer
  const hero = []; interior.group.traverse((o) => { if (o.name === 'glider') hero.push(o); });
  const heroHit = ball(0, 0, 0, 0.42);
  for (const item of interior.interactables) {
    const [name, box] = INDOORS[item.id] ?? [item.label, box3(...item.position.clone().addScalar(-0.35).toArray(), ...item.position.clone().addScalar(0.35).toArray())];
    list.push({
      id: item.id, name, item, reach: 0, at: box ? box.getCenter(V(0, 0, 0)) : heroHit.center, hits: [box ?? heroHit], visible: () => controls.inside && (item.level === 0 || controls.level === 1),
      meshes: box ? once(() => within(interior.group, box)) : () => meshesOf(hero[0]), game: { glider: 'glider', winch: 'balloons' }[item.id], act: () => item.activate(),
    });
  }

  // ---- what stands in the way of the pointer right now
  const house = [box3(-4.2, 0, -3.2, 4.2, 4.8, 3.2), box3(-4.4, 4.8, -2.6, 4.4, 6.3, 2.6), box3(-4.4, 6.3, -1.1, 4.4, 7.3, 1.1)];
  const T = L.tower, w = T.r * 0.86, tower = box3(T.x - w, 0, T.z - w, T.x + w, 8.2, T.z + w), stub = box3(T.x - w, 0, T.z - w, T.x + w, 0.55, T.z + w);
  const walls = { front: box3(-4.2, 0, 3, 4.2, 5, 3.2), back: box3(-4.2, 0, -3.2, 4.2, 5, -3), left: box3(-4.2, 0, -3.2, -4, 5, 3.2), right: box3(4, 0, -3.2, 4.2, 5, 3.2) };
  const slab = box3(L.loft.minX, L.loft.y - 0.25, -3, L.loft.maxX, L.loft.y, 3);
  function solids() {
    if (outdoors()) return [...house, tower];
    const out = [stub];
    for (const k in walls) if (G[k].visible) out.push(walls[k]);
    if (controls.level === 1) out.push(slab);
    return out;
  }

  const point = V(0, 0, 0);
  const reach = (ray, hit) => { const p = hit.isBox3 ? ray.intersectBox(hit, point) : ray.intersectSphere(hit, point); return p ? p.distanceTo(ray.origin) : Infinity; };
  // How far along the ray the ground, the rock under it or the house comes.
  function wall(ray) {
    let t = Infinity;
    for (const b of solids()) t = min(t, reach(ray, b));
    for (const [y, k] of [[0, 1], [-1.2, 0.93], [-2.4, 0.78], [-3.6, 0.52], [-5, 0.27], [-6, 0.1]]) {
      const d = (y - ray.origin.y) / ray.direction.y, x = ray.origin.x + ray.direction.x * d, z = ray.origin.z + ray.direction.z * d;
      if (d > 0 && d < t && hypot(x, z) < exterior.rimAt(Math.atan2(z, x)) * k) t = d;
    }
    return t;
  }
  // The thing under a ray: { thing, point } or null. `solid` says whether anything at all is there.
  function pick(ray) {
    const stop = wall(ray); let best = null, near = stop + 0.12;
    for (const thing of list) {
      if (!thing.visible()) continue;
      for (const hit of thing.hits) { const t = reach(ray, hit) - (thing.small ? 0 : 0.02); if (t < near) { near = t; best = thing; } }
    }
    return { thing: best, point: best ? ray.at(near, V(0, 0, 0)) : null, solid: stop < Infinity };
  }

  return {
    group, list, pick,
    // Garden things Juno can use with F when standing next to them.
    nearby: list.filter((t) => t.reach).map((t) => ({ id: t.id, label: t.use, position: V(t.at.x, t.id === 'pond' ? 0 : 0.6, t.at.z), radius: t.reach, level: 0, thing: t })),
    get goatAwake() { return awake > 0; },
    update(dt, t) { for (const tick of tickers) tick(dt, t); },
  };
}
