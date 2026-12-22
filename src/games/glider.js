// Glider Run: Juno's paper glider goes twice round the island. Hoops of rope give it lift, height costs it.
import * as THREE from 'three';
import { PAL, toon } from '../shared.js';

const R = 13, SPEED = 0.225, HOOPS = 24, GAP = 0.485, FIRST = 0.95;   // radians
const LOW = -1.5, HIGH = 11, DRAIN = 0.031, LIFT = 0.1, WIDE = 1.35;
const END = FIRST + GAP * HOOPS + 0.3;
const { sin, cos, PI, max, min, abs, exp } = Math;

const heightAt = (i) => 5 + 3.3 * sin(i * 0.83 + 0.4) + 1.9 * sin(i * 0.37 + 2);

function dart() {
  const g = new THREE.BufferGeometry(), p = [], c = [];
  const tri = (a, b, d, col) => { const k = new THREE.Color(col); p.push(...a, ...b, ...d); for (let i = 0; i < 3; i++) c.push(k.r, k.g, k.b); };
  // Nose towards +z. Two wings, a keel, a coral stripe.
  for (const s of [1, -1]) {
    tri([0, 0, 1], [s * 0.72, 0.14, -0.62], [0, 0, -0.5], PAL.white);
    tri([0, 0.012, 0.35], [s * 0.45, 0.115, -0.58], [s * 0.27, 0.08, -0.56], PAL.coral);
    tri([0, 0, 1], [0, 0, -0.5], [0, -0.3, -0.48], s > 0 ? PAL.sand : PAL.cream);
  }
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
  g.computeVertexNormals();
  const m = new THREE.Mesh(g, toon({ vertexColors: true, side: THREE.DoubleSide, emissive: '#6a5f78', emissiveIntensity: 0.5 }));
  m.castShadow = true; return m;
}

export function create({ px, sound, hud, end, calm }) {
  const root = new THREE.Group(), glider = dart(); glider.rotation.order = 'YXZ'; glider.scale.setScalar(1.5);
  root.add(glider); px.scene.add(root);

  const ring = new THREE.TorusGeometry(1.25, 0.13, 6, 16), knot = new THREE.BoxGeometry(0.34, 0.3, 0.34);
  const mats = { plain: toon({ color: PAL.mustard }), next: toon({ color: PAL.coral }), got: toon({ color: PAL.seaLight }), missed: toon({ color: PAL.plumLight }), knot: toon({ color: PAL.cream }) };
  const place = (o, a, y) => { o.position.set(sin(a) * R, y, cos(a) * R); o.rotation.y = a + PI / 2; };
  const hoops = Array.from({ length: HOOPS }, (_, i) => {
    const o = new THREE.Group(), m = new THREE.Mesh(ring, mats.plain); m.castShadow = true; o.add(m);
    for (const s of [0, 1, 2, 3]) { const k = new THREE.Mesh(knot, mats.knot); k.position.set(cos(s * PI / 2 + PI / 4) * 1.25, sin(s * PI / 2 + PI / 4) * 1.25, 0); o.add(k); }
    const a = FIRST + i * GAP; place(o, a, heightAt(i)); root.add(o);
    return { o, m, a, y: heightAt(i), state: 0, pop: 0 };
  });
  // Storm puffs sit between hoops, off the easy line.
  const puff = new THREE.SphereGeometry(1, 9, 6), grey = toon({ color: PAL.stone }), dark = toon({ color: PAL.stoneDark }), zap = new THREE.MeshBasicMaterial({ color: PAL.mustardLight }), bolt = new THREE.BoxGeometry(0.12, 0.45, 0.12);
  const storms = [3, 6, 9, 12, 14, 17, 19, 21].map((i, n) => {
    const o = new THREE.Group(), a = FIRST + (i + 0.5) * GAP, mid = (heightAt(i) + heightAt(i + 1)) / 2, y = mid + (n % 2 ? 1.9 : -1.9) * (n % 3 === 2 ? 0.75 : 1);
    for (const [x, py, r, m] of [[-0.62, -0.05, 0.55, dark], [0.62, -0.08, 0.5, dark], [0, 0.16, 0.74, grey]]) { const b = new THREE.Mesh(puff, m); b.position.set(x, py, 0); b.scale.set(r, r * 0.8, r); o.add(b); }
    for (const [x, py] of [[-0.12, -0.72], [0.06, -1.02]]) { const b = new THREE.Mesh(bolt, zap); b.position.set(x, py, 0); o.add(b); }
    place(o, a, y); o.rotation.y = a; root.add(o);
    return { o, a, y, hit: false };
  });
  const trailMat = new THREE.MeshBasicMaterial({ color: PAL.white, transparent: true, blending: THREE.NoBlending, opacity: 0.5 }), bit = new THREE.BoxGeometry(0.16, 0.16, 0.16);
  const trail = Array.from({ length: 14 }, () => { const m = new THREE.Mesh(bit, trailMat); m.scale.setScalar(0.001); root.add(m); return { m, t: 1 }; });

  let a = 0, y = 5.6, vy = 0, lift = 1, passed = 0, streak = 0, time = 0, wanted = null, over = null, shake = 0, puffAt = 0, card = 0;
  const keys = new Set(), aim = new THREE.Vector3();
  const small = () => px.span(1).w < 30;
  px.setZoom(1, true);

  // The view turns with the glider. With reduced motion it stands still and cuts from side to side.
  const sector = PI / 2;
  function camera(jump) {
    const yaw = calm ? PI / 4 + Math.floor(a / sector) * sector : a - (small() ? 0.12 : 0.35);
    px.hold(yaw);
    const b = calm ? yaw : a + (small() ? 0.1 : 0.02), k = calm ? 7 : small() ? R : 9;
    aim.set(sin(b) * k, 3.2 + (y - 5) * (small() ? 0.55 : 0.4), cos(b) * k);
    px.follow(aim, jump || (calm && Math.floor(a / sector) !== side)); side = Math.floor(a / sector);
  }
  let side = 0;

  function update(dt, done) {
    time += dt; shake = max(0, shake - dt * 2);
    if (!over) {
      a += SPEED * dt * (1 - vy * 0.02);
      let push = keys.has('up') - keys.has('down');
      if (push) wanted = null; else if (wanted !== null) push = THREE.MathUtils.clamp((wanted - y) * 0.9, -1, 1);
      vy += (push * 5.2 - vy) * (1 - exp(-dt * 5));
      y += vy * dt;
      if (y < LOW) { y = LOW; vy = max(0, vy); } if (y > HIGH) { y = HIGH; vy = min(0, vy); }
      if (a > 0.5) lift = min(1, lift - dt * (DRAIN + max(0, vy) * 0.003));
    } else if (over === 'down') { vy = max(-5, vy - dt * 4); y += vy * dt; a += SPEED * dt * 0.7; }
    else { a += SPEED * dt * 0.9; vy += (0.6 - vy) * dt; y += vy * dt; }

    for (const [i, h] of hoops.entries()) {
      if (!h.state && !over && a >= h.a) {
        if (abs(y - h.y) < WIDE) { h.state = 1; h.pop = 1; h.m.material = mats.got; passed++; streak++; lift = min(1, lift + LIFT); sound.play('hoop', { run: streak }); if (streak === 6 || streak === 12 || streak === 24) hud.say(`${streak} in a row!`); }
        else { h.state = 2; h.m.material = mats.missed; streak = 0; sound.play('miss'); }
      }
      h.pop = max(0, h.pop - dt * 2);
      h.o.scale.setScalar(1 + sin(h.pop * PI) * 0.35);
      if (!h.state) h.m.material = hoops[i - 1]?.state || i === 0 ? mats.next : mats.plain;
      h.o.position.y = h.y + sin(time * 1.3 + i) * 0.08;
      h.o.visible = h.a - a < PI * 1.2 && a - h.a < PI * 0.8; // one lap at a time
    }
    for (const s of storms) {
      s.o.visible = s.a - a < PI * 1.2 && a - s.a < PI * 0.8;
      s.o.position.y = s.y + sin(time * 2 + s.a) * 0.12;
      if (!s.hit && !over && abs(a - s.a) * R < 0.9 && abs(y - s.y) < 1.05) { s.hit = true; lift -= 0.16; streak = 0; shake = 1; vy += y > s.y ? 4 : -4; sound.play('storm'); hud.say('Rough air! It costs you lift.', 1.6); }
    }

    glider.position.set(sin(a) * R, y, cos(a) * R);
    glider.rotation.set(-vy * 0.11, a + PI / 2, sin(time * 2.1) * 0.08 - 0.28 + sin(shake * 30) * shake * 0.5);
    if ((puffAt -= dt) <= 0 && !calm) { puffAt = 0.13; const p = trail.find((q) => q.t >= 1); if (p) { p.t = 0; p.m.position.copy(glider.position); p.m.position.y -= 0.05; } }
    for (const p of trail) { if (p.t < 1) p.t = min(1, p.t + dt / 1.5); p.m.scale.setScalar(p.t < 1 ? max(0.001, 1 - p.t) : 0.001); }
    camera(false);

    hud.score(`Hoops ${passed} of ${HOOPS}`); hud.meter(lift, 'Lift');
    if (!done) sound.glider(over === 'down' ? 0.5 : 0.75, THREE.MathUtils.clamp(-vy / 5, -1, 1)); else sound.glider(0, 0);
    if (!over && lift <= 0) { over = 'down'; card = 1.9; hud.say('Out of lift…'); }
    if (!over && a >= END) { over = 'home'; card = 1.1; hud.say('Home!'); }
    if (over && !done && (card -= dt) <= 0) {
      if (over === 'home') end({ won: true, title: passed === HOOPS ? 'Every last hoop!' : 'Home on the breeze', text: `Twice round the island, through ${passed} of ${HOOPS} hoops.`, score: passed });
      else end({ won: false, title: 'Down in the clouds', text: `${passed} of ${HOOPS} hoops. Each one you catch gives you lift.`, score: passed });
    }
  }
  camera(true); update(0, false);

  return {
    update,
    // The glider makes for the height of the mouse or finger.
    pointer(type, p) {
      if (type === 'up' || type === 'cancel') { if (p.touch) wanted = null; return; }
      const at = px.toClient(glider.position), up = px.toClient(aim.copy(glider.position).setY(glider.position.y + 1));
      wanted = y + (at.y - p.y) / max(1, at.y - up.y);
    },
    key(code, down) {
      const k = { ArrowUp: 'up', KeyW: 'up', Space: 'up', ArrowDown: 'down', KeyS: 'down' }[code];
      if (k) { if (down) keys.add(k); else keys.delete(k); }
    },
    resize() { camera(true); },
    // For checks from the console.
    get state() { return { a, y, lift, passed, over, next: hoops.find((h) => !h.state)?.y }; },
    dispose() {
      px.hold(null); px.scene.remove(root); sound.glider(0, 0);
      for (const g of [ring, knot, puff, bolt, bit, glider.geometry]) g.dispose();
      for (const m of [...Object.values(mats), grey, dark, zap, trailMat, glider.material]) m.dispose();
    },
  };
}
