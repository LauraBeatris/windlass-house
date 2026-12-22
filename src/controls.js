// Moves the kid: keys, touch stick and walkTo(point), with collision, floors and path finding.
//
// getCameraYaw() is in radians, with the camera at (sin yaw, cos yaw) from its target on the ground plane.
// getRay(clientX, clientY) -> THREE.Ray is optional: with it, a click or tap on `dom` walks there.
// Without it, the page does its own raycast and calls walkTo(point).
// claim(event) is optional too: when it returns true, that press or click belongs to something else on the
// page and is neither a walk nor the start of the touch stick.
import * as THREE from 'three';
import { L } from './shared.js';

const WALK = 2.2, RUN = 4.2;
const R = L.kid.radius, STEP = L.kid.stepUp;
const BODY_LOW = STEP, BODY_HIGH = 1.2;     // solid part of the body, above the feet
const SUBSTEP = 0.08;                       // longest single move; shorter than a stair
const EPS = 1e-4;
const CELL = 0.15;                          // path grid
const ROOMY = 0.06;                         // extra clearance the path prefers
const LEVEL_UP = 2.2, LEVEL_DOWN = 1.4;     // feet heights that switch `level`
const WET = -0.1;                           // floors below this are under water: routes go round unless asked in
const STICK_DEAD = 14, STICK_RUN = 64;      // px

const KEYS = {
  KeyW: [0, 1], ArrowUp: [0, 1], KeyS: [0, -1], ArrowDown: [0, -1],
  KeyA: [-1, 0], ArrowLeft: [-1, 0], KeyD: [1, 0], ArrowRight: [1, 0],
};

const inHouse = (x, z) => x >= L.minX && x <= L.maxX && z >= L.minZ && z <= L.maxZ;

// Highest top within reach of feet at height y, or null when a step there is not allowed.
// Drops deeper than a step up are refused too, so the kid can always walk back.
function floorAt(walkables, x, z, y) {
  let top = -Infinity;
  for (const { min, max } of walkables) {
    if (max.y > top && max.y <= y + STEP + EPS
      && x >= min.x - EPS && x <= max.x + EPS && z >= min.z - EPS && z <= max.z + EPS) top = max.y;
  }
  return top >= y - STEP - EPS ? top : null;
}

function overlaps(b, x, y, z, r) {
  return x + r > b.min.x + EPS && x - r < b.max.x - EPS
    && z + r > b.min.z + EPS && z - r < b.max.z - EPS
    && y + BODY_HIGH > b.min.y + EPS && y + BODY_LOW < b.max.y - EPS;
}

// The front door opens as the kid comes near, so routes are planned as if it were open.
const isDoor = (b) => b.min.x > L.door.minX - 0.3 && b.max.x < L.door.maxX + 0.3
  && b.min.z > L.door.z - 0.3 && b.max.z < L.door.z + L.wallT + 0.3 && b.max.y - b.min.y > 1;

// ---------------------------------------------------------------- path finding
class Heap {
  items = [];
  push(n) {
    const a = this.items; let i = a.push(n) - 1;
    while (i) { const p = (i - 1) >> 1; if (a[p].f <= n.f) break; a[i] = a[p]; i = p; }
    a[i] = n;
  }
  pop() {
    const a = this.items, top = a[0], n = a.pop();
    if (a.length) {
      let i = 0;
      for (;;) {
        let c = 2 * i + 1;
        if (c >= a.length) break;
        if (c + 1 < a.length && a[c + 1].f < a[c].f) c++;
        if (a[c].f >= n.f) break;
        a[i] = a[c]; i = c;
      }
      a[i] = n;
    }
    return top;
  }
}

// Boxes bucketed by grid square, so each probe looks at a handful instead of all of them.
function bucket(boxes, pad) {
  const map = new Map(), S = 0.5;
  for (const b of boxes) {
    const x1 = Math.floor(Math.min(b.max.x + pad, 40) / S), z1 = Math.floor(Math.min(b.max.z + pad, 40) / S);
    for (let i = Math.floor(Math.max(b.min.x - pad, -40) / S); i <= x1; i++) {
      for (let k = Math.floor(Math.max(b.min.z - pad, -40) / S); k <= z1; k++) {
        const key = i * 1000 + k;
        if (map.has(key)) map.get(key).push(b); else map.set(key, [b]);
      }
    }
  }
  const none = [];
  return (x, z) => map.get(Math.floor(x / S) * 1000 + Math.floor(z / S)) ?? none;
}

// A* over a grid anchored on the kid, with height as part of each node so the loft and the room
// under it stay separate. Returns waypoints to the target, or to the nearest reachable spot.
function findPath(from, target, colliders, walkables) {
  const walls = bucket(colliders.filter((b) => !isDoor(b)), R + ROOMY + 0.01);
  const floors = bucket(walkables, 0.01);
  const hit = (x, y, z, r) => walls(x, z).some((b) => overlaps(b, x, y, z, r));
  const step = (x, z, y) => {
    const f = floorAt(floors(x, z), x, z, y);
    return f === null || hit(x, f, z, R) ? null : f;
  };

  // Height the player meant: the surface just under the point they picked.
  let goalY = -Infinity;
  for (const b of floors(target.x, target.z)) {
    if (b.max.y <= target.y + 0.2 && b.max.y > goalY && b.min.x <= target.x && b.max.x >= target.x
      && b.min.z <= target.z && b.max.z >= target.z) goalY = b.max.y;
  }
  if (goalY === -Infinity) goalY = target.y;
  const goalInside = inHouse(target.x, target.z);
  // How far a spot is from what was asked for; the far side of a house wall counts as further.
  const miss = (n) => Math.hypot(n.x - target.x, n.z - target.z) + 1.5 * Math.abs(n.y - goalY)
    + (inHouse(n.x, n.z) === goalInside ? 0 : 3);

  const key = (i, k, y) => `${i},${k},${Math.round(y * 20)}`;
  const start = { i: 0, k: 0, x: from.x, y: from.y, z: from.z, g: 0, prev: null, clear: false };
  start.f = miss(start);
  const seen = new Map([[key(0, 0, start.y), start]]);
  const open = new Heap();
  open.push(start);
  let best = start, bestMiss = miss(start), reached = null;

  while (open.items.length && seen.size < 60000) {
    const n = open.pop();
    if (n.done) continue;
    n.done = true;
    const m = miss(n);
    if (m < bestMiss - 0.02) { best = n; bestMiss = m; }
    if (Math.hypot(n.x - target.x, n.z - target.z) <= CELL && Math.abs(n.y - goalY) <= STEP
      && step(target.x, target.z, n.y) !== null) { reached = n; break; }

    const y4 = {};
    const visit = (di, dk) => {
      const i = n.i + di, k = n.k + dk, x = from.x + i * CELL, z = from.z + k * CELL;
      const y = step(x, z, n.y);
      if (y === null) return null;
      const id = key(i, k, y);
      let o = seen.get(id);
      if (!o) seen.set(id, o = { i, k, x, y, z, g: Infinity, clear: !hit(x, y, z, R + ROOMY) });
      const g = n.g + CELL * (di && dk ? Math.SQRT2 : 1) * (o.clear ? 1 : 2.5) * (y < WET ? 3 : 1);
      if (g < o.g && !o.done) {
        // replace rather than mutate: the old entry is still in the heap
        const p = { ...o, g, prev: n, f: g + Math.hypot(x - target.x, z - target.z) };
        seen.set(id, p); open.push(p); o.done = true;
      }
      return y;
    };
    for (const [di, dk] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) y4[`${di},${dk}`] = visit(di, dk);
    for (const di of [1, -1]) for (const dk of [1, -1]) {
      if (y4[`${di},0`] !== null && y4[`0,${dk}`] !== null) visit(di, dk);
    }
  }

  const nodes = [];
  for (let n = reached ?? best; n; n = n.prev) nodes.unshift(n);
  if (reached) nodes.push({ x: target.x, y: step(target.x, target.z, reached.y), z: target.z });
  if (nodes.length < 2) return null;

  // Pull the string tight wherever the straight line has room to spare.
  const straight = (a, b) => {
    const d = Math.hypot(b.x - a.x, b.z - a.z), steps = Math.ceil(d / 0.05);
    const dry = a.y > WET && b.y > WET;
    let y = a.y;
    for (let s = 1; s <= steps; s++) {
      const x = a.x + (b.x - a.x) * s / steps, z = a.z + (b.z - a.z) * s / steps;
      y = step(x, z, y);
      if (y === null || (dry && y < WET) || hit(x, y, z, R + ROOMY)) return false;
    }
    return Math.abs(y - b.y) < 0.05;
  };
  const path = [];
  for (let i = 0; i < nodes.length - 1;) {
    let j = i + 1;
    for (let gap = 1; i + gap < nodes.length; gap++) {
      if (straight(nodes[i], nodes[i + gap])) j = i + gap;
      else if (i + gap - j > 24) break;         // give up a few cells past the last clear view
    }
    path.push(new THREE.Vector3(nodes[j].x, nodes[j].y, nodes[j].z));
    i = j;
  }
  return path;
}

// ---------------------------------------------------------------- controls
export function createControls({ kid, getColliders, getWalkables, getCameraYaw, dom, getRay = null, claim = null, getPace = null, start = L.spawn }) {
  const position = kid.group.position;      // live: y is eased, for drawing
  position.set(start.x, start.y, start.z);
  let ground = start.y;                     // true height of the feet, used by all collision
  let speed = 0, pace = 0, level = 0, inside = false;
  const heading = new THREE.Vector2(0, 1);
  const held = new Set();
  let shift = false;
  let route = null;                         // { points, target, run, stuck, replans }
  let stick = null;                         // { id, x0, y0, dx, dy, live }
  let swallowClick = 0;

  // ---- moving
  // Boxes the kid already overlaps (a door shut on them, say) never trap them.
  let ignored = new Set();
  const place = (x, z, colliders, walkables) => {
    const y = floorAt(walkables, x, z, ground);
    if (y === null) return false;
    for (const b of colliders) if (overlaps(b, x, y, z, R) && !ignored.has(b)) return false;
    position.x = x; position.z = z; ground = y;
    return true;
  };

  function move(dx, dz, colliders, walkables) {
    const n = Math.max(1, Math.ceil(Math.hypot(dx, dz) / SUBSTEP));
    ignored = new Set(colliders.filter((b) => overlaps(b, position.x, ground, position.z, R)));
    for (let i = 0; i < n; i++) {
      for (const [ax, az] of [[dx / n, 0], [0, dz / n]]) {
        // On contact, close in on the wall so there is no visible gap.
        for (let part = 1; part > 0.1 && (ax || az); part /= 2) {
          if (place(position.x + ax * part, position.z + az * part, colliders, walkables)) break;
        }
      }
    }
  }

  // Average floor around the feet: turns stairs and kerbs into ramps for the eye.
  function easedHeight(walkables) {
    let sum = 0;
    for (const [ox, oz] of [[0.15, 0], [-0.15, 0], [0.075, 0], [-0.075, 0], [0, 0.15], [0, -0.15], [0, 0.075], [0, -0.075]]) {
      sum += floorAt(walkables, position.x + ox, position.z + oz, ground) ?? ground;
    }
    // Only the axis across the slope varies, so the flat axis would halve the ramp: count it once.
    return ground + (sum / 8 - ground) * 2;
  }

  // ---- input
  function wish() {
    let x = 0, y = 0;
    for (const code of held) { x += KEYS[code][0]; y += KEYS[code][1]; }
    x = Math.sign(x); y = Math.sign(y);
    let run = shift;
    if (!x && !y && stick?.live) { x = stick.dx; y = -stick.dy; run ||= Math.hypot(x, y) > STICK_RUN; }
    const len = Math.hypot(x, y);
    if (!len) return null;
    const yaw = getCameraYaw(), sin = Math.sin(yaw), cos = Math.cos(yaw);
    x /= len; y /= len;
    return { x: x * cos - y * sin, z: -x * sin - y * cos, run };
  }

  const typing = (e) => {
    const el = e.composedPath?.()[0] ?? e.target;
    return el instanceof Element && (el.isContentEditable || el.matches('input, textarea, select'));
  };
  const letGo = () => { held.clear(); shift = false; endStick(); };

  function onKeyDown(e) {
    if (e.key === 'Shift') { shift = true; return; }
    if (typing(e) || e.ctrlKey || e.metaKey || e.altKey) return;
    if (KEYS[e.code]) {
      held.add(e.code); route = null;
      e.preventDefault();                               // arrows would scroll the page
    } else if (e.code === 'Space') {
      if (e.target instanceof Element && e.target.closest('button, a, summary, [role=button]')) return;
      e.preventDefault();
      if (!e.repeat) kid.wave();
    }
  }
  function onKeyUp(e) {
    if (e.key === 'Shift') shift = false;
    if (e.key === 'Meta') held.clear();                 // macOS drops key-ups while Cmd is down
    held.delete(e.code);
  }

  // ---- touch: a tap stays a click for the page to turn into walkTo; a drag becomes a stick
  let knob = null;
  function drawStick() {
    if (!knob) {
      knob = document.createElement('div');
      knob.setAttribute('aria-hidden', 'true');
      knob.style.cssText = 'position:fixed;width:96px;height:96px;margin:-48px 0 0 -48px;border:4px solid #fbeecb;'
        + 'opacity:.75;pointer-events:none;z-index:20;box-sizing:border-box;border-radius:28px';
      const dot = document.createElement('div');
      dot.style.cssText = 'position:absolute;left:26px;top:26px;width:36px;height:36px;background:#e0685a;'
        + 'border:4px solid #2b1f33;box-sizing:border-box;border-radius:12px';
      knob.append(dot);
      document.body.append(knob);
    }
    const k = Math.min(1, 44 / (Math.hypot(stick.dx, stick.dy) || 1));
    knob.style.left = `${stick.x0}px`; knob.style.top = `${stick.y0}px`;
    knob.firstChild.style.transform = `translate(${stick.dx * k}px, ${stick.dy * k}px)`;
  }
  function endStick() {
    if (stick?.live) swallowClick = performance.now() + 400;
    stick = null; knob?.remove(); knob = null;
  }
  function onPointerDown(e) {
    if (e.pointerType === 'mouse') return;
    if (stick) { endStick(); return; }                  // second finger: leave it to pinch zoom
    if (claim?.(e)) return;
    if (e.isPrimary) stick = { id: e.pointerId, x0: e.clientX, y0: e.clientY, dx: 0, dy: 0, live: false };
  }
  function onPointerMove(e) {
    if (e.pointerId !== stick?.id) return;
    stick.dx = e.clientX - stick.x0; stick.dy = e.clientY - stick.y0;
    if (!stick.live && Math.hypot(stick.dx, stick.dy) > STICK_DEAD) { stick.live = true; route = null; }
    if (stick.live) drawStick();
  }
  const onPointerUp = (e) => { if (e.pointerId === stick?.id) endStick(); };
  const onClick = (e) => {
    if (performance.now() < swallowClick) { e.stopImmediatePropagation(); e.preventDefault(); swallowClick = 0; return; }
    if (claim?.(e) || !getRay) return;
    const point = pick(getRay(e.clientX, e.clientY));
    if (point) walkTo(point);
  };
  // Pointing at the roof, or just past the rim, means the nearest grass behind or beside it.
  const HOUSE = new THREE.Box3(new THREE.Vector3(L.minX, 0, L.minZ), new THREE.Vector3(L.maxX, L.roofTop, L.maxZ));
  function beside(ray) {
    const t = -ray.origin.y / ray.direction.y, x = ray.origin.x + ray.direction.x * t, z = ray.origin.z + ray.direction.z * t;
    let near = ray.intersectsBox(HOUSE) ? Infinity : 1.2, hit = null;
    for (const { min, max } of getWalkables()) {
      if (max.y !== 0) continue;
      const nx = Math.min(Math.max(x, min.x), max.x), nz = Math.min(Math.max(z, min.z), max.z), d = Math.hypot(nx - x, nz - z);
      if (d < near) { near = d; hit = new THREE.Vector3(nx, 0, nz); }
    }
    return hit;
  }
  // First surface under the pointer that can be stood on. Colliders are left out because the walls
  // facing the camera are hidden indoors, and so is the loft until the kid is up there.
  function pick(ray) {
    const { origin, direction } = ray;
    let near = Infinity, hit = null;
    for (const { min, max, surface = max.y } of getWalkables()) {
      if (level === 0 && max.y >= LEVEL_UP && max.x - min.x > 0.6) continue;
      const t = (surface - origin.y) / direction.y;
      const x = origin.x + direction.x * t, z = origin.z + direction.z * t;
      if (t > 0 && t < near && x >= min.x && x <= max.x && z >= min.z && z <= max.z) {
        near = t; hit = new THREE.Vector3(x, max.y, z);
      }
    }
    return hit ?? (inside ? null : beside(ray));
  }
  const onHidden = () => { if (document.hidden) letGo(); };

  const listeners = [
    [window, 'keydown', onKeyDown], [window, 'keyup', onKeyUp], [window, 'blur', letGo],
    [document, 'visibilitychange', onHidden],
    [dom, 'pointerdown', onPointerDown], [window, 'pointermove', onPointerMove],
    [window, 'pointerup', onPointerUp], [window, 'pointercancel', onPointerUp],
    [dom, 'click', onClick, true],
  ];
  for (const [el, type, fn, capture] of listeners) el.addEventListener(type, fn, capture);
  const oldTouchAction = dom.style.touchAction;
  dom.style.touchAction = 'none';

  // ---- walkTo
  function walkTo(target, { run = false } = {}) {
    const points = findPath({ x: position.x, y: ground, z: position.z }, target, getColliders(), getWalkables());
    route = points && { points, target: target.clone(), run, stuck: 0, replans: 0 };
    return !!points;
  }

  function follow(dt, colliders, walkables) {
    let left = pace * dt;
    const x0 = position.x, z0 = position.z;
    while (left > 1e-6 && route.points.length) {
      const p = route.points[0], dx = p.x - position.x, dz = p.z - position.z, d = Math.hypot(dx, dz);
      if (d > 1e-3) {
        const go = Math.min(d, left), x = position.x, z = position.z;
        heading.set(dx / d, dz / d);
        move(dx / d * go, dz / d * go, colliders, walkables);
        left -= go;
        if (Math.hypot(position.x - x, position.z - z) < go * 0.3) break;       // blocked
      }
      if (Math.hypot(p.x - position.x, p.z - position.z) < 0.02) route.points.shift();
    }
    if (!route.points.length) { route = null; pace = 0; return; }
    // Blocked: wait a moment (the door may be opening), then look for another way, then give up.
    if (Math.hypot(position.x - x0, position.z - z0) < pace * dt * 0.3) route.stuck += dt; else route.stuck = 0;
    if (route.stuck > 0.7) {
      const { target, run, replans } = route;
      if (replans < 2 && walkTo(target, { run })) route.replans = replans + 1; else route = null;
    }
  }

  function update(rawDt) {
    const dt = Math.min(Math.max(rawDt || 0, 0), 0.1);
    if (!dt) return;
    const colliders = getColliders(), walkables = getWalkables();
    const x0 = position.x, z0 = position.z;
    const want = wish();
    if (want) route = null;
    const top = (want ? (want.run ? RUN : WALK) : route ? (route.run || shift ? RUN : WALK) : 0) * (getPace?.() ?? 1);
    pace += (top - pace) * (1 - Math.exp(-dt * (top > pace ? 14 : 22)));
    if (!top && pace < 0.1) pace = 0;

    if (route) follow(dt, colliders, walkables);
    else {
      if (want) heading.set(want.x, want.z);
      if (pace) move(heading.x * pace * dt, heading.y * pace * dt, colliders, walkables);
    }

    // Real speed, so walking into a wall does not moonwalk
    const real = Math.hypot(position.x - x0, position.z - z0) / dt;
    speed += (real - speed) * (1 - Math.exp(-dt * 20));
    if (speed < 0.02) speed = 0;

    const y = easedHeight(walkables);
    position.y += (y - position.y) * (1 - Math.exp(-dt * 24));
    if (Math.abs(y - position.y) < 0.002) position.y = y;

    if (want || route) {
      const face = Math.atan2(heading.x, heading.y);
      let turn = (face - kid.group.rotation.y) % (Math.PI * 2);
      if (turn > Math.PI) turn -= Math.PI * 2; else if (turn < -Math.PI) turn += Math.PI * 2;
      kid.group.rotation.y += turn * (1 - Math.exp(-dt * 16));
    }

    inside = inHouse(position.x, position.z);
    if (!inside) level = 0;
    else if (ground >= LEVEL_UP) level = 1;
    else if (ground < LEVEL_DOWN) level = 0;
  }

  return {
    update, walkTo,
    position,
    get speed() { return speed; },
    get inside() { return inside; },
    get level() { return level; },
    get walking() { return !!route; },                  // following a walkTo route
    get destination() { return route ? route.points.at(-1) ?? null : null; },
    stop() { route = null; },
    halt() { route = null; pace = speed = 0; letGo(); swallowClick = 0; }, // drop every input at once
    // Put the kid somewhere outright, e.g. to reset.
    teleport(x, y, z) { route = null; ground = y; pace = speed = 0; position.set(x, y, z); update(1e-3); },
    destroy() {
      for (const [el, type, fn, capture] of listeners) el.removeEventListener(type, fn, capture);
      endStick();
      dom.style.touchAction = oldTouchAction;
    },
  };
}
