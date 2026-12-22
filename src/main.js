// Joins the modules: loop, door, cutaway, camera follow, interaction label and the small HUD.
import * as THREE from 'three';
import { L, PAL, toon, box, box3 } from './shared.js';

const $ = (s) => document.querySelector(s);
const canvas = $('#view');
const loading = window.loadingScene; // src/loading.js, a plain script that runs first

// ------------------------------------------------------------------ optional modules

// While modules are still being built, look in the dev server's folder listing first: asking for a
// file that is not there would put a 404 in the console.
let listing;
async function present(name) {
  if (!['localhost', '127.0.0.1', '[::1]'].includes(location.hostname)) return true;
  listing ??= fetch(new URL('./', import.meta.url)).then((r) => (r.ok ? r.text() : '')).catch(() => '');
  const html = await listing;
  return !html.includes('main.js') || html.includes(name.split('/')[0]);
}
const solo = new URLSearchParams(location.search).has('solo'); // ?solo shows the world with placeholders only
const VERSION = new URL(import.meta.url).search; // the ?v= in index.html, passed on so browsers drop old copies of these too
// shared.js alone is imported without it, everywhere: two addresses would mean two copies.
const world = Promise.all(['render.js', 'sky.js', 'exterior.js'].map((name) => import(`./${name}${VERSION}`)));
// Ask for all of them now, side by side, instead of one after another as start() reaches them.
if (!solo) for (const name of ['sound.js', 'interior.js', 'kid.js', 'controls.js', 'things.js', 'pointer.js', 'games/shell.js']) import(`./${name}${VERSION}`).catch(() => {});
async function load(name, make, fallback) {
  try {
    if (!solo && await present(name)) return make(await import(`./${name}${VERSION}`));
  } catch (err) {
    console.warn(`${name} did not start, using a placeholder.`, err);
  }
  return fallback();
}

function placeholderInterior() {
  const group = new THREE.Group();
  group.add(box(L.minX, L.floorY - 0.1, L.minZ, 8, 0.1, 6, toon({ color: PAL.woodLight })));
  return { group, colliders: [], walkables: [box3(L.minX, 0, L.minZ, L.maxX, L.floorY, L.maxZ + 0.1)], interactables: [], update() {}, setLevel() {} };
}

function placeholderKid() {
  const group = new THREE.Group();
  group.add(box(-0.2, 0, -0.14, 0.4, 0.3, 0.28, toon({ color: PAL.sea })), box(-0.25, 0.3, -0.18, 0.5, 0.5, 0.36, toon({ color: PAL.coral })), box(-0.2, 0.8, -0.2, 0.4, 0.42, 0.4, toon({ color: PAL.skin })));
  return { group, update() {}, wave() {} };
}

// Bare keyboard walking that follows the collision contract.
function placeholderControls({ kid, getColliders, getWalkables, getCameraYaw }) {
  const keys = new Set(), pos = new THREE.Vector3(L.spawn.x, L.spawn.y, L.spawn.z), K = L.kid;
  const map = { KeyW: 'u', ArrowUp: 'u', KeyS: 'd', ArrowDown: 'd', KeyA: 'l', ArrowLeft: 'l', KeyD: 'r', ArrowRight: 'r', ShiftLeft: 'run', ShiftRight: 'run' };
  const down = (e) => { if (map[e.code]) keys.add(map[e.code]); }, up = (e) => keys.delete(map[e.code]), clear = () => keys.clear();
  addEventListener('keydown', down); addEventListener('keyup', up); addEventListener('blur', clear);
  const body = new THREE.Box3();
  function tryMove(x, z) {
    let floor = -Infinity;
    for (const w of getWalkables()) if (x >= w.min.x && x <= w.max.x && z >= w.min.z && z <= w.max.z && w.max.y <= pos.y + K.stepUp && w.max.y > floor) floor = w.max.y;
    if (floor === -Infinity) return;
    body.min.set(x - K.radius, pos.y + 0.35, z - K.radius); body.max.set(x + K.radius, pos.y + 1.2, z + K.radius);
    if (getColliders().some((c) => c.intersectsBox(body))) return;
    pos.set(x, floor, z);
  }
  const api = {
    position: pos, speed: 0,
    get inside() { return pos.x > L.minX && pos.x < L.maxX && pos.z > L.minZ && pos.z < L.maxZ; },
    get level() { return api.inside && pos.y > 2.6 ? 1 : 0; },
    update(dt) {
      const f = keys.has('u') - keys.has('d'), s = keys.has('r') - keys.has('l'), yaw = getCameraYaw();
      api.speed = 0;
      if (f || s) {
        const v = (keys.has('run') ? 4.6 : 2.6) / Math.hypot(f, s), dx = (-Math.sin(yaw) * f + Math.cos(yaw) * s) * v, dz = (-Math.cos(yaw) * f - Math.sin(yaw) * s) * v;
        tryMove(pos.x + dx * dt, pos.z); tryMove(pos.x, pos.z + dz * dt);
        api.speed = Math.hypot(dx, dz); kid.group.rotation.y = Math.atan2(dx, dz);
      }
      kid.group.position.copy(pos);
    },
    destroy() { removeEventListener('keydown', down); removeEventListener('keyup', up); removeEventListener('blur', clear); },
  };
  return api;
}

const noSound = () => ({ supported: false, muted: true, toggleMute() {}, play() {}, step() {}, stove() {}, radio() {}, glider() {}, bus: () => null, update() {} });

// ------------------------------------------------------------------ start

function shade(root) {
  root.traverse((o) => {
    if (!o.isMesh) return;
    const m = Array.isArray(o.material) ? o.material[0] : o.material;
    o.receiveShadow = true;
    o.castShadow = !m.transparent && !m.isMeshBasicMaterial && !m.isShaderMaterial;
  });
}

async function start() {
  const [{ createRenderer, ZOOMS }, { createSky }, { createExterior }] = await world;
  loading?.step('engine');
  const px = createRenderer(canvas);
  const { scene, camera, view } = px;
  const sky = createSky(view), exterior = createExterior();
  scene.add(sky.group, exterior.group);
  loading?.step('world');

  const sound = await load('sound.js', (m) => m.createSound(), noSound);
  const [interior, kid] = await Promise.all([
    load('interior.js', (m) => m.createInterior({ sound }), placeholderInterior).then((made) => { loading?.step('rooms'); return made; }),
    load('kid.js', (m) => m.createKid(), placeholderKid).then((made) => { loading?.step('juno'); return made; }),
  ]);
  const { pond, washing } = exterior;
  kid.onStep = (foot) => { sound.step(foot, controls.position); pond.step(foot, controls.position, kid.group.rotation.y); };
  pond.events.splash = (how) => sound.play('splash', how);
  washing.events.rustle = (how) => sound.play('swish', how);
  shade(interior.group); shade(kid.group);
  scene.add(interior.group, kid.group);
  const showThrough = px.showThrough(kid.group);

  const joined = (key) => { const out = []; return () => { out.length = 0; for (const c of exterior[key]) out.push(c); for (const c of interior[key]) out.push(c); return out; }; };
  const args = { kid, dom: canvas, getColliders: joined('colliders'), getWalkables: joined('walkables'), getCameraYaw: () => px.yaw, getRay: px.getRay, getPace: () => pond.pace * washing.pace, claim: (e) => pointer?.claim(e) ?? false };
  let pointer = null;
  const controls = await load('controls.js', (m) => m.createControls(args), () => placeholderControls(args));

  // --- Camera
  const OVERVIEW = 0; // open on the widest view
  const walkZoom = () => (px.span(1).w >= 16 ? 1 : 2); // wide screens still fit the whole island one step in
  let outsideZoom = OVERVIEW, touchedZoom = false;
  px.setZoom(outsideZoom);
  const zoomBy = (d) => { touchedZoom = true; px.setZoom(px.zoomIndex + d); syncTools(); };
  const target = new THREE.Vector3(), HOME = new THREE.Vector3(0, 4.35, 0), ROOM = new THREE.Vector3(0, 2.3, 0);
  const roomFits = (i) => px.span(i).w >= 10.5 && px.span(i).h >= 9.7;
  function aim(inside, level, jump) {
    const p = controls.position;
    if (inside) {
      const fits = roomFits(px.zoomIndex); // whole room on screen: lean towards the kid; otherwise follow
      target.copy(ROOM).lerp(p, fits ? 0.15 : 0.8);
      target.y = fits ? ROOM.y + (level ? 0.5 : 0) : p.y + 1.1;
    } else {
      const near = THREE.MathUtils.smoothstep(view.ppu, ZOOMS[1], ZOOMS[2]);
      target.set(p.x, p.y + (px.zoomIndex > 2 ? 0.9 : 1.6), p.z);
      target.lerpVectors(HOME, target, near * 0.92);
    }
    px.follow(target, jump);
  }

  // --- HUD
  const hint = $('#hint'), label = $('#label'), labelText = label.querySelector('span'), buttons = Object.fromEntries([...document.querySelectorAll('#tools [data-act]')].map((b) => [b.dataset.act, b]));
  const acts = { left: () => { px.rotate(-1); sound.play('turn'); }, right: () => { px.rotate(1); sound.play('turn'); }, in: () => { zoomBy(1); sound.play('click'); }, out: () => { zoomBy(-1); sound.play('click'); }, mute: () => { sound.toggleMute(); syncMute(); sound.play('click'); } };
  function syncTools() { buttons.in.disabled = px.zoomIndex === ZOOMS.length - 1; buttons.out.disabled = px.zoomIndex === 0; }
  function syncMute() {
    buttons.mute.classList.toggle('off', sound.muted);
    buttons.mute.setAttribute('aria-label', sound.muted ? 'Turn sound on' : 'Turn sound off');
    buttons.mute.title = sound.muted ? 'Sound on (M)' : 'Sound off (M)';
  }
  buttons.mute.hidden = !sound.supported; syncMute();
  for (const [k, b] of Object.entries(buttons)) b.addEventListener('click', () => { acts[k](); canvas.focus({ preventScroll: true }); });
  syncTools();

  // --- Things to click, and the minigames. The house still works without either.
  let things = null, shell = null;
  await load('games/shell.js', (m) => {
    shell = m.createShell({
      px, sky, exterior, controls, sound, canvas, tools: $('#tools'), version: VERSION,
      onStars: (keys, fresh) => interior.setStars?.(keys.map((k) => m.SKY[k]), fresh),
      onMode: (playing) => { pointer?.enable(!playing); if (!playing) { sky.rise = 0; syncTools(); } },
    });
  }, () => {});
  if (shell && !solo) {
    await load('things.js', (m) => { things = m.createThings({ exterior, interior, controls, sound }); scene.add(things.group); }, () => {});
    if (things) await load('pointer.js', (m) => { pointer = m.createPointer({ px, things, sky, controls, kid, sound, canvas, tip: shell.tip, onGame: shell.offer }); }, () => {});
  }

  let current = null;
  const use = () => { if (!current) return; if (current.thing) pointer.use(current.thing); else { current.activate(); const game = things?.list.find((t) => t.item === current)?.game; if (game) shell.offer(game); } };
  label.addEventListener('click', () => { use(); canvas.focus({ preventScroll: true }); });
  addEventListener('keydown', (e) => {
    if (e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.code === 'KeyQ') acts.left(); else if (e.code === 'KeyE') acts.right(); else if (e.code === 'KeyF') use(); else if (e.key.toLowerCase() === 'm' && sound.supported) acts.mute();
    else if (e.key === '+' || e.key === '=') zoomBy(1); else if (e.key === '-') zoomBy(-1);
  });
  let wheel = 0, wheelAt = 0;
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    const now = performance.now();
    if (now - wheelAt > 250) wheel = 0;
    wheel += e.deltaY * (e.deltaMode ? 30 : 1);
    if (Math.abs(wheel) > 45 && now - wheelAt > 0) { if (now > zoomLock) { zoomBy(wheel < 0 ? 1 : -1); zoomLock = now + 260; } wheel = 0; }
    wheelAt = now;
  }, { passive: false });
  let zoomLock = 0;

  const head = new THREE.Vector3();
  function updateLabel() {
    let best = null, bd = Infinity;
    for (const it of [...(interior.interactables ?? []), ...(pointer ? things.nearby : [])]) {
      if ((it.level !== undefined && it.level !== wasLevel) || (it.thing && wasInside)) continue;
      const d = it.position.distanceTo(controls.position);
      if (d < it.radius && d < bd) { best = it; bd = d; }
    }
    if (best !== current || (best && labelText.textContent !== best.label)) { current = best; label.hidden = !best; if (best) labelText.textContent = best.label; }
    if (!best) return;
    const p = controls.position, s = px.toClient(head.copy(best.position).setY(best.position.y + 0.7)), sx = s.x, sy = s.y, over = px.toClient(head.set(p.x, p.y + 1.75, p.z)), w = label.offsetWidth, h = label.offsetHeight;
    // Sit above the item, but never across the kid's face.
    const top = Math.abs(over.x - sx) < w / 2 + 40 ? Math.min(sy, over.y) : sy;
    const x = THREE.MathUtils.clamp(sx - w / 2, 10, innerWidth - w - 10), y = THREE.MathUtils.clamp(top - h, 10, innerHeight - h - 90);
    label.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
  }

  // --- Loop. `force` lets the console or a test drive the door and cutaway: windlass.force.inside = true
  const force = { door: null, inside: null, level: null };
  let door = 0, wasInside = null, wasLevel = null, walked = 0, time = 0, last = performance.now();
  // While a minigame has the screen, Juno and the house wait; the garden and the sky carry on.
  function play(dt) {
    shell.update(dt);
    px.update(dt);
    exterior.setCutaway(false, px.yaw, 0);
    showThrough(false, dt);
    pond.update(dt, time, { position: controls.position });
    exterior.update(dt, time); things?.update(dt, time); washing.update(dt, { kid, camera });
    sky.update(dt, time, camera, px.target);
    sound.update(dt, time, { position: controls.position, inside: false, door, away: true });
  }
  function step(dt) {
    time += dt;
    if (shell?.active) { play(dt); return; }
    controls.update(dt);
    pond.update(dt, time, { position: controls.position, speed: controls.speed });
    kid.update(dt, { speed: controls.speed, wading: pond.depth > 0 });
    const p = controls.position, inside = force.inside ?? controls.inside, level = force.level ?? (inside ? controls.level : 0);

    const near = Math.hypot(p.x - (L.door.minX + L.door.maxX) / 2, p.z - L.door.z) < 1.9 && p.y < 1.5;
    const want = force.door ?? (near ? 1 : 0);
    const ajar = door;
    door += THREE.MathUtils.clamp(want - door, -dt * 2.6, dt * 4.5);
    exterior.setDoor(door);
    if (!ajar && door) sound.play('doorOpen'); else if (ajar === 1 && door < 1) sound.play('doorClose'); else if (ajar && !door) sound.play('doorShut');

    if (inside !== wasInside) {
      if (inside) { outsideZoom = px.zoomIndex; px.setZoom(roomFits(4) ? 4 : roomFits(3) ? 3 : 2); } else if (wasInside !== null) px.setZoom(outsideZoom);
      wasInside = inside; syncTools();
    }
    if (level !== wasLevel) { interior.setLevel(level); wasLevel = level; }

    aim(inside, level, false);
    px.update(dt);
    exterior.setCutaway(inside, px.yaw, level);
    showThrough(!inside && exterior.covers(p.x, p.y + 0.7, p.z, px.yaw), dt);
    exterior.update(dt, time); things?.update(dt, time); washing.update(dt, { kid, camera });
    interior.update(dt, time);
    sky.update(dt, time, camera, px.target);
    sound.update(dt, time, { position: p, inside, door, goatAwake: things?.goatAwake });
    pointer?.update(); shell?.update(dt);
    updateLabel();
    walked += controls.speed * dt;
    // First steps: come down from the overview, unless the visitor has already picked a zoom.
    if (walked > 0.6 && !touchedZoom && !inside && px.zoomIndex < walkZoom()) { touchedZoom = true; px.setZoom(walkZoom()); syncTools(); }
    if (walked > 5) hint.classList.add('gone');
  }
  function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    step(dt); px.render();
    requestAnimationFrame(frame);
  }
  const onResize = () => { px.resize(); if (shell?.active) { shell.resize(); return; } if (!touchedZoom && !wasInside) px.setZoom(OVERVIEW); syncTools(); };
  new ResizeObserver(onResize).observe(canvas);

  await px.compile();
  aim(controls.inside, 0, true);
  step(0); aim(controls.inside, 0, true);
  px.render();
  document.body.classList.add('ready');
  loading?.ready();
  performance.mark('windlass-ready');
  window.windlass = { px, scene, exterior, interior, kid, controls, sound, force, step, THREE, things, pointer, shell, sky };
  requestAnimationFrame(frame);
}

start().catch((err) => {
  console.error(err);
  loading?.fail(err);
});
