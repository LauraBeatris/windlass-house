// Patch the Balloons: leaks open in the five balloons. Find the puffs, pick the same cloth, sew it on.
import * as THREE from 'three';
import { PAL, pixelTexture, toon } from '../shared.js';

const LENGTH = 60, COST = 0.85, SLIP = 4, SINK = 11;   // seconds, height lost per second and open leak, per wrong patch; world units
const { sin, cos, PI, max, min, hypot, floor, random } = Math;
const CLOTH = { stripes: 'Coral stripes', quilt: 'Sea quilt', stars: 'Mustard stars', rings: 'Cream rings', teal: 'Teal and mint' };
// Radius of a balloon at a height, both as shares of its size; from the shape in exterior.js.
const PROFILE = [[-0.74, 0.76], [-0.36, 0.94], [0.02, 1.0], [0.36, 0.95], [0.65, 0.8]];
function radiusAt(v) { for (let i = 1; i < PROFILE.length; i++) if (v <= PROFILE[i][0]) { const [a, ra] = PROFILE[i - 1], [b, rb] = PROFILE[i]; return ra + (rb - ra) * (v - a) / (b - a); } return 0.8; }

export function create({ px, sky, exterior, sound, hud, end, calm }) {
  const { balloons } = exterior, scene = px.scene, made = [];
  const keep = (x) => { made.push(x); return x; };
  const cloth = balloons.map((o) => { let map; o.g.traverse((m) => { if (m.isMesh && m.material.map && m.geometry.attributes.position.count > 600) map ??= m.material.map; }); return map; });

  const tearTex = keep(pixelTexture(8, 8, (p) => { p(3, 0, PAL.ink, 2, 8); p(2, 1, PAL.ink, 4, 6); p(1, 2, PAL.ink, 6, 3); p(3, 2, PAL.plumDark, 2, 4); p(0, 3, PAL.cream); p(7, 4, PAL.cream); }));
  const tearMat = keep(new THREE.MeshBasicMaterial({ map: tearTex, alphaTest: 0.5, side: THREE.DoubleSide }));
  const ringTex = keep(pixelTexture(16, 16, (p) => { for (let i = 0; i < 16; i++) { const on = i % 4 < 2 ? PAL.white : PAL.coral; p(i, 0, on, 1, 2); p(15 - i, 14, on, 1, 2); p(0, 15 - i, on, 2, 1); p(14, i, on, 2, 1); } }));
  const ringMat = keep(new THREE.MeshBasicMaterial({ map: ringTex, alphaTest: 0.5, depthTest: false, transparent: true }));
  const puffMat = keep(toon({ map: keep(pixelTexture(8, 8, (p) => { p(2, 0, PAL.white, 4, 8); p(0, 2, PAL.white, 8, 4); p(1, 1, PAL.white, 6, 6); p(2, 7, PAL.lilac, 4, 1); })), transparent: true, blending: THREE.NoBlending, opacity: 0.5, alphaTest: 0.25, emissive: '#ffffff', emissiveIntensity: 0.25 }));
  const card = keep(new THREE.PlaneGeometry(1, 1)), square = keep(new THREE.PlaneGeometry(0.62, 0.62));
  const patchMats = balloons.map((o, i) => keep(toon({ map: keep(swatch(i, true)), side: THREE.DoubleSide })));

  // A square of a balloon's own cloth, with a sewn edge.
  function drawSwatch(i, size, edge) {
    const c = document.createElement('canvas'); c.width = c.height = size;
    const g = c.getContext('2d'); g.imageSmoothingEnabled = false;
    const [x, y] = { stripes: [60, 38], quilt: [16, 32], stars: [70, 14], rings: [64, 22], teal: [12, 12] }[balloons[i].kind];
    g.drawImage(cloth[i].image, x, y, 24, 24, 0, 0, size, size);
    if (edge) for (let k = 0; k < size; k++) if (k % 4 < 2) { g.fillStyle = PAL.white; g.fillRect(k, 0, 1, 1); g.fillRect(size - 1 - k, size - 1, 1, 1); g.fillRect(0, size - 1 - k, 1, 1); g.fillRect(size - 1, k, 1, 1); }
    return c;
  }
  function swatch(i, edge) { const t = new THREE.CanvasTexture(drawSwatch(i, 24, edge)); t.magFilter = t.minFilter = THREE.NearestFilter; t.generateMipmaps = false; t.colorSpace = THREE.SRGBColorSpace; return t; }

  const target = keepMesh(new THREE.Mesh(card, ringMat)); target.renderOrder = 20; target.visible = false;
  function keepMesh(m) { scene.add(m); made.push({ dispose: () => m.removeFromParent() }); return m; }
  const puffs = Array.from({ length: 44 }, () => { const m = keepMesh(new THREE.Mesh(card, puffMat)); m.visible = false; return { m, t: 1, v: new THREE.Vector3() }; });

  let time = 0, height = 100, chosen = 0, over = null, wait = 1.2, last = -1, sewn = 0, slips = 0, cursor = null, warned = false;
  const leaks = [], scraps = [], p = new THREE.Vector3(), n = new THREE.Vector3(), eye = new THREE.Vector3();
  const mark = hud.tray(balloons.map((o, i) => ({ canvas: drawSwatch(i, 24, false), label: CLOTH[o.kind] })), (i) => choose(i));
  hud.turnButtons();
  function choose(i) { chosen = (i + 5) % 5; mark(chosen); sound.play('pick'); }
  mark(0);

  const zoom = () => (px.span(2).w >= 14.5 && px.span(2).h >= 15 ? 2 : 1);
  const AIM = new THREE.Vector3(0, 11.6, 0);
  function frame() { px.setZoom(zoom(), true); AIM.y = px.span(zoom()).h > 24 ? 9.5 : 11.6; px.follow(AIM, true); }
  frame();

  // Towards the camera, for the view as it is or for any other turn of it (the camera looks down at 30 degrees).
  const towards = (yaw) => eye.set(sin(yaw) * 0.866, 0.5, cos(yaw) * 0.866);
  // Can a spot on balloon b be seen from that way: turned to the camera, with no other balloon in front?
  function clear(b, at, dir, yaw, least) {
    towards(yaw);
    return dir.dot(eye) > least && !balloons.some((o, i) => { if (i === b) return false; n.copy(o.g.position).sub(at); const near = n.dot(eye); return near > 0 && n.addScaledVector(eye, -near).length() < o.r; });
  }
  function open() {
    // The first three face the view; after that they may be round the back, but always in sight from one of the four.
    const early = leaks.length + sewn < 3, at = new THREE.Vector3(), dir = new THREE.Vector3(); let b = 0;
    for (let k = 0; k < 60; k++) {
      b = floor(random() * 5);
      if (k < 40 && (b === last || leaks.some((l) => l.b === b))) continue;
      const o = balloons[b], v = -0.45 + random() * 0.85, a = random() * PI * 2, r = radiusAt(v) * o.r;
      dir.set(sin(a), v * 0.55, cos(a)).normalize(); at.set(sin(a) * r, v * o.r, cos(a) * r);
      const spot = p.copy(at).add(o.g.position);
      if ((early ? [0] : [0, 1, 2, 3]).some((q) => clear(b, spot, dir, px.yaw + q * PI / 2, 0.35))) break;
    }
    last = b;
    const tear = new THREE.Mesh(square, tearMat);
    tear.position.copy(at).addScaledVector(dir, 0.05); tear.lookAt(at.clone().addScaledVector(dir, 5)); tear.scale.setScalar(0.01);
    balloons[b].g.add(tear);
    leaks.push({ b, tear, dir, t: 0, puff: 0 }); sound.play('leak');
  }
  const where = (l) => l.tear.getWorldPosition(p);
  const inSight = (l) => clear(l.b, where(l), l.dir, px.yaw, 0.08);
  const reachable = () => leaks.filter(inSight).map((l) => ({ l, s: px.toClient(where(l)) }));

  function patch(l) {
    if (over) return;
    if (l.b !== chosen) { height -= SLIP; slips++; sound.play('slip'); hud.say(`That cloth slips off. This one is ${CLOTH[balloons[l.b].kind].toLowerCase()}.`, 2); drop(l); return; }
    leaks.splice(leaks.indexOf(l), 1); sewn++;
    l.tear.material = patchMats[l.b]; l.tear.rotateZ((Math.random() - 0.5) * 0.5); l.pop = 1; scraps.push(l);
    if (cursor === l) cursor = null;
    sound.play('sew');
  }
  const falling = [];
  function drop(l) { const m = new THREE.Mesh(square, patchMats[chosen]); m.position.copy(where(l)); m.quaternion.copy(px.camera.quaternion); scene.add(m); falling.push({ m, t: 0 }); }

  let drag = null;
  function step(dir) {
    const seen = reachable().sort((a, b) => a.s.x - b.s.x);
    if (!seen.length) { cursor = null; hud.say('No leak on this side. Q and E turn the view.', 2); return; }
    const i = seen.findIndex((s) => s.l === cursor);
    cursor = seen[(i + dir + seen.length + (i < 0 && dir < 0 ? 1 : 0)) % seen.length].l;
  }

  function update(dt, done) {
    if (!over) {
      time += dt; wait -= dt;
      if (wait <= 0 && time < LENGTH - 2) { open(); wait = max(2.8, 5 - time * 0.037) * (0.85 + Math.random() * 0.3); }
      height -= leaks.length * COST * dt;
      if (height <= 0) { height = 0; over = 'sunk'; wait = 1.8; hud.say('Too much air gone…'); }
      else if (time >= LENGTH) { over = 'up'; wait = 0.9; hud.say('Holding steady!'); }
      if (!warned && height < 35) { warned = true; hud.say('Sinking low! Patch the puffs.', 2); }
    } else if (!done && (wait -= dt) <= 0) {
      const kept = Math.round(height);
      if (over === 'up') end({ won: true, title: kept > 85 ? 'Snug as a teapot' : 'Still in the sky', text: `${sewn} leaks patched, ${kept}% of the height kept.`, score: kept });
      else end({ won: false, title: 'Down among the clouds', text: `${sewn} leaks patched. Turn the view: some hide round the back.`, score: 0 });
    }
    sky.rise += ((100 - height) / 100 * SINK + (over === 'sunk' ? 3 : 0) - sky.rise) * (1 - Math.exp(-dt * 2.5));

    const yaw = px.yaw;
    for (const l of leaks) {
      l.t += dt; l.tear.scale.setScalar(min(1, l.t * 4) * (1 + sin(l.t * 9) * 0.08));
      if ((l.puff -= dt) > 0) continue;
      l.puff = calm ? 0.34 : 0.2;
      const f = puffs.find((q) => q.t >= 1); if (!f) continue;
      f.t = 0; f.m.position.copy(where(l)); f.v.copy(l.dir).transformDirection(balloons[l.b].g.matrixWorld).multiplyScalar(1.9); f.v.y += 0.35 + Math.random() * 0.3;
    }
    for (const f of puffs) {
      f.m.visible = f.t < 1; if (f.t >= 1) continue;
      f.t += dt / 1.25; f.m.position.addScaledVector(f.v, dt); f.v.multiplyScalar(1 - dt * 0.7); f.m.rotation.y = yaw;
      f.m.scale.setScalar(max(0.01, f.t < 0.75 ? 0.24 + f.t * 0.5 : (1 - f.t) * 2.4));
    }
    for (const s of scraps) if (s.pop > 0) { s.pop = max(0, s.pop - dt * 3); s.tear.scale.setScalar(1.15 + sin(s.pop * PI) * 0.5); }
    for (let i = falling.length - 1; i >= 0; i--) { const f = falling[i]; f.t += dt; f.m.position.y -= f.t * 9 * dt; f.m.rotateZ(dt * 3); if (f.t > 1.4) { f.m.removeFromParent(); falling.splice(i, 1); } }

    if (cursor && (!leaks.includes(cursor) || !inSight(cursor))) cursor = null;
    target.visible = !!cursor && !over;
    if (cursor) { target.position.copy(where(cursor)); target.quaternion.copy(px.camera.quaternion); target.scale.setScalar(1.15 + Math.floor(time * 4) % 2 * 0.15); }
    hud.score(`${Math.max(0, Math.ceil(LENGTH - time))} seconds`); hud.meter(height / 100, 'Height');
  }

  return {
    update,
    pointer(type, q) {
      if (type === 'down') { drag = { x: q.x, y: q.y, yaw: px.yaw, moved: false }; return; }
      const hit = () => { let best = null, near = q.touch ? 40 : 30; for (const { l, s } of reachable()) { const d = hypot(s.x - q.x, s.y - q.y); if (d < near) { near = d; best = l; } } return best; };
      if (type === 'move') {
        if (!drag) { cursor = hit(); return; }
        const dx = q.x - drag.x;
        if (!drag.moved && hypot(dx, q.y - drag.y) > 9) drag.moved = true;
        if (drag.moved && !calm) px.hold(drag.yaw - dx * (PI / 2) / min(420, max(220, innerWidth * 0.45)));
        return;
      }
      const was = drag; drag = null;
      if (!was) return;
      if (was.moved) { const dx = q.x - was.x; if (calm) { if (Math.abs(dx) > 50) px.rotate(-Math.sign(dx)); } else { px.hold(px.yaw); px.hold(null, -Math.sign(dx) * 0.4); } sound.play('turn'); return; }
      if (type === 'up') { const l = hit(); if (l) patch(l); }
    },
    key(code, down) {
      if (!down) return;
      const d = /^(?:Digit|Numpad)([1-5])$/.exec(code);
      if (d) choose(d[1] - 1);
      else if (code === 'KeyQ' || code === 'KeyE') { px.rotate(code === 'KeyQ' ? -1 : 1); sound.play('turn'); }
      else if (code === 'ArrowRight' || code === 'KeyD') step(1); else if (code === 'ArrowLeft' || code === 'KeyA') step(-1);
      else if (code === 'ArrowUp' || code === 'KeyW') choose(chosen + 1); else if (code === 'ArrowDown' || code === 'KeyS') choose(chosen - 1);
      else if (code === 'Enter' || code === 'Space') { if (!cursor) step(1); else patch(cursor); }
    },
    resize: frame,
    get state() { return { time, height, sewn, slips, over, leaks: leaks.map((l) => ({ b: l.b, facing: inSight(l), ...px.toClient(where(l)) })) }; },
    dispose() {
      px.hold(null); sky.rise = 0;
      for (const l of [...leaks, ...scraps]) l.tear.removeFromParent();
      for (const f of falling) f.m.removeFromParent();
      for (const m of made) m.dispose();
    },
  };
}
