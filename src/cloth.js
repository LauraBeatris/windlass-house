// The washing line: Verlet cloth pegged to two ropes that give, pushed about by Juno's body and a light breeze.
//
// All points of both lines live in one set of arrays. A pegged corner IS a point of the rope, so weight and
// tugs travel between the two without any glue. The body is a handful of rounded boxes that follow Juno's
// real parts, swept from where they were last frame to where they are drawn now.
import * as THREE from 'three';
import { TEXELS, PAL as P, pixelTexture, toon } from './shared.js';

const { abs, min, max, sqrt, exp, sin, cos, PI, floor, ceil, round } = Math;
const clamp01 = (v) => min(1, max(0, v));

const STEP = 1 / 240, MAX_STEPS = 14;   // fixed step; a frame never owes more than main.js's longest one
const ITERATIONS = 7;
const GRAVITY = 9.8;
const TOP_SPEED = 9;                    // nothing on the line can outrun this, whatever hits it
const SKIN = 0.05;                     // air between the body and the cloth, so flat triangles clear round corners
const APART = 0.085;                    // how close a piece on one line may come to a piece on the other
const HELD_FPS = 12;                    // away from Juno the cloth is drawn on the same beat as Juno's poses
const LINE = { x0: -2.6, x1: 2.4, y: 1.95, sag: 0.2, back: -6.7, front: -6.12, post: -6.4 };

const ropeY = (x) => LINE.y - LINE.sag * sin((x - LINE.x0) / (LINE.x1 - LINE.x0) * PI);
const range = (n, by) => Array.from({ length: floor(n / by) + 1 }, (_, i) => i * by);

// ---------------------------------------------------------------- the washing
// Sizes, `cols`, `rows` and `pegs` are in texels. `weight` is how heavy a patch is (heavy cloth swings on and
// shrugs off the wind), `stiff` 0..1 how much it resists folding.
const sock = (x, main, trim) => ({
  name: 'sock', z: LINE.front, x: -1.1 - 11 / TEXELS + x / TEXELS, w: 6, h: 9, cols: [0, 2, 4, 6], rows: range(9, 1.5), pegs: [0, 2, 4], shown: [2], weight: 0.7, stiff: 0.6,
  draw(px) { px(0, 0, main, 4, 9); px(3, 6, main, 3, 3); px(0, 1, trim, 4, 1); px(0, 3, trim, 4, 1); },
});
const WASHING = [
  { name: 'blanket', z: LINE.back, x: -11 / TEXELS, w: 22, h: 18, cols: range(22, 2), rows: range(18, 2), pegs: [0, 8, 14, 22], weight: 1.5, stiff: 0.35,
    draw(px) { px(0, 0, P.coral, 22, 18); for (let y = 0; y < 18; y += 6) for (let x = 0; x < 22; x += 6) { px(x, y, (x + y) % 12 ? P.cream : P.mustardLight, 5, 5); } } },
  { name: 'shirt', z: LINE.back, x: -1.55 - 8 / TEXELS, w: 16, h: 16, cols: range(16, 2), rows: range(16, 2), pegs: [0, 4, 12, 16], weight: 0.9, stiff: 0.4,
    draw(px) { px(4, 0, P.seaLight, 8, 16); px(0, 1, P.seaLight, 16, 5); px(6, 0, P.seaDark, 4, 2); px(4, 8, P.sea, 8, 1); px(4, 11, P.sea, 8, 1); px(4, 14, P.sea, 8, 1); } },
  { name: 'trousers', z: LINE.back, x: 1.5 - 7 / TEXELS, w: 14, h: 17, cols: range(14, 2), rows: [0, 2.5, 5, 7, 9, 11, 13, 15, 17], pegs: [0, 6, 8, 14], shown: [0, 14], weight: 1.8, stiff: 0.7, split: true,
    draw(px) { px(0, 0, P.plum, 14, 5); px(0, 5, P.plum, 6, 12); px(8, 5, P.plum, 6, 12); px(0, 0, P.plumLight, 14, 1); px(1, 11, P.mustardLight, 3, 3); } },
  sock(0, P.mustard, P.cream), sock(8, P.coral, P.white), sock(16, P.sea, P.cream),
  { name: 'sheet', z: LINE.front, x: 0.8 - 10 / TEXELS, w: 20, h: 14, cols: range(20, 2), rows: range(14, 2), pegs: [0, 10, 20], weight: 0.8, stiff: 0.15,
    draw(px) { px(0, 0, P.white, 20, 14); px(0, 12, P.lilac, 20, 2); px(2, 9, P.coralLight, 16, 1); } },
];

// ---------------------------------------------------------------- the body
// Follows `solids` ({ node, min, max, round } boxes in a part's own space). Poses jump twelve times a second,
// so within Juno's own frame they are eased; the walk itself is followed exactly.
function createBody(kid) {
  const solids = kid.solids ?? [{ node: kid.group, min: [-0.3, 0.2, -0.3], max: [0.3, 1.25, 0.3], round: 0.15 }];
  const shapes = solids.map(({ node, min: a, max: b, round: r }) => ({
    node, r, centre: new THREE.Vector3((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2),
    size: new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]).multiplyScalar(0.5),
    at: new THREE.Vector3(), turn: new THREE.Quaternion(), scale: new THREE.Vector3(1, 1, 1),
    from: new Float64Array(12), to: new Float64Array(12),   // centre, then the three axes, at the ends of this frame
    last: new Float64Array(12), now: new Float64Array(12),  // and at the ends of the current step
    half: new Float64Array(3), round: 0, reach: 0,
  }));
  const back = new THREE.Matrix4(), rel = new THREE.Matrix4(), p = new THREE.Vector3(), q = new THREE.Quaternion(), c = new THREE.Vector3();
  const spot = new THREE.Vector3(NaN, 0, 0);
  const body = { shapes, speed: 0, grown: 1, x: 0, y: 0, z: 0 };

  body.track = (dt) => {
    const g = kid.group;
    g.updateWorldMatrix(true, true);
    const moved = g.position.distanceTo(spot), jumped = !(moved < 0.6);   // put down somewhere: swell into place there
    spot.copy(g.position); body.x = spot.x; body.y = spot.y; body.z = spot.z;
    body.speed = jumped || !dt ? 0 : moved / dt;
    body.grown = jumped ? 0.05 : min(1, body.grown + dt * 4);
    back.copy(g.matrixWorld).invert();
    const k = jumped ? 1 : 1 - exp(-dt * 70);
    for (const s of shapes) {
      rel.multiplyMatrices(back, s.node.matrixWorld);
      rel.decompose(p, q, s.scale);
      p.copy(s.centre).applyMatrix4(rel);
      // Never more than a hair behind, or a raised head would show through.
      s.at.lerp(p, max(k, 1 - 0.025 / (s.at.distanceTo(p) + 1e-9))); s.turn.slerp(q, max(k, 1 - 0.05 / (s.turn.angleTo(q) + 1e-9)));
      const lag = min(0.035, s.at.distanceTo(p) + s.turn.angleTo(q) * 0.4);
      s.from.set(s.to);
      c.copy(s.at).applyMatrix4(g.matrixWorld);
      rel.makeRotationFromQuaternion(q.setFromRotationMatrix(g.matrixWorld).multiply(s.turn));
      s.to[0] = c.x; s.to[1] = c.y; s.to[2] = c.z;
      for (let a = 0; a < 3; a++) for (let i = 0; i < 3; i++) s.to[3 + a * 3 + i] = rel.elements[a * 4 + i];
      if (jumped) s.from.set(s.to);
      s.now.set(s.from);
      s.round = (s.r + SKIN + lag) * body.grown;   // what the easing lags, the skin makes up
      for (let a = 0; a < 3; a++) s.half[a] = max(0, s.size.getComponent(a) * s.scale.getComponent(a) - s.r) * body.grown;
      s.reach = Math.hypot(...s.half) + s.round;
    }
  };
  // Pose at fraction k of the way through this frame.
  body.sweep = (k) => {
    for (const { from, to, last, now } of shapes) {
      last.set(now);
      for (let i = 0; i < 12; i++) now[i] = from[i] + (to[i] - from[i]) * k;
      for (let a = 3; a < 12; a += 3) { const l = 1 / Math.hypot(now[a], now[a + 1], now[a + 2]); now[a] *= l; now[a + 1] *= l; now[a + 2] *= l; }
    }
  };
  return body;
}

// ---------------------------------------------------------------- assembly
export function createWashing({ ropeMaterial }) {
  const group = new THREE.Group(); group.name = 'washing';

  // ---- points
  const X = [], W = [], LIGHT = [];   // positions, 1 / mass, wind catch
  const point = (x, y, z, w, light = 0) => { X.push(x, y, z); W.push(w); LIGHT.push(light); return W.length - 1; };
  const links = [], tethers = [];
  const link = (a, b, give, rest = Math.hypot(X[a * 3] - X[b * 3], X[a * 3 + 1] - X[b * 3 + 1], X[a * 3 + 2] - X[b * 3 + 2])) => links.push({ a, b, give, rest });

  // Ropes first: a point at every peg and enough between them to bend smoothly.
  const ropes = [LINE.back, LINE.front].map((z) => {
    const pegs = WASHING.filter((d) => d.z === z).flatMap((d) => d.pegs.map((t) => ({ x: d.x + t / TEXELS, shown: (d.shown ?? d.pegs).includes(t) })));
    const stops = [{ x: LINE.x0 }, ...pegs.sort((a, b) => a.x - b.x), { x: LINE.x1 }], nodes = [];
    stops.forEach((s, i) => {
      const before = stops[i - 1], gap = before ? s.x - before.x : 0, n = max(1, ceil(gap / 0.3));
      for (let k = 1; before && k < n; k++) nodes.push({ x: before.x + gap * k / n });
      nodes.push({ ...s, tied: !i || i === stops.length - 1 });
    });
    for (const n of nodes) { n.i = point(n.x, ropeY(n.x), z, n.tied ? 0 : 0.22); }
    for (let i = 1; i < nodes.length; i++) link(nodes[i - 1].i, nodes[i].i, 2e-5);
    return { z, nodes };
  });
  const ropeCount = W.length;

  // Then the cloth. Texels that are never painted leave a gap in the weave, so trouser legs swing apart.
  const pieces = WASHING.map((def) => {
    const { w, h, cols, rows, pegs, weight, stiff } = def, nx = cols.length, ny = rows.length;
    const inked = new Uint8Array(w * h);
    def.draw((x, y, c, pw = 1, ph = 1) => { for (let j = max(0, y); j < min(h, y + ph); j++) for (let i = max(0, x); i < min(w, x + pw); i++) inked[j * w + i] = 1; });
    const full = (c, r) => { for (let y = floor(rows[r]); y < ceil(rows[r + 1]); y++) for (let x = cols[c]; x < cols[c + 1]; x++) if (inked[y * w + x]) return true; return false; };
    const cells = [], used = new Set();
    for (let r = 0; r < ny - 1; r++) for (let c = 0; c < nx - 1; c++) if (full(c, r)) { const a = r * nx + c; cells.push([a, a + 1, a + nx, a + nx + 1]); for (const v of cells.at(-1)) used.add(v); }

    const rope = ropes.find((o) => o.z === def.z), at = new Array(nx * ny).fill(-1), own = [], peg = [];
    for (const v of [...used].sort((a, b) => a - b)) {
      const c = v % nx, r = floor(v / nx), x = def.x + cols[c] / TEXELS;
      const tied = r === 0 && pegs.includes(cols[c]) ? rope.nodes.find((n) => abs(n.x - x) < 1e-6) : null;
      if (tied) { at[v] = tied.i; peg.push({ i: tied.i, x: cols[c], y: 0 }); } else { at[v] = point(x, ropeY(x) - rows[r] / TEXELS, def.z, 1 / weight, 1 / weight); own.push(at[v]); }
    }
    const span = (u, v) => Math.hypot(cols[u % nx] - cols[v % nx], rows[floor(u / nx)] - rows[floor(v / nx)]) / TEXELS;
    const firstLink = links.length, joined = new Set(), join = (u, v, give) => { const key = u * 1e4 + v; if (!joined.has(key)) { joined.add(key); link(at[u], at[v], give, span(u, v)); } };
    for (const [a, b, c, d] of cells) { join(a, b, 0); join(a, c, 0); join(b, d, 0); join(c, d, 0); }
    const weave = [firstLink, links.length];
    for (const [a, b, c, d] of cells) { join(a, d, 4e-6); join(b, c, 4e-6); }
    // Every second point along a row or column, softly: this is what makes the folds broad.
    const has = new Set(cells.map((c) => c[0])), fold = 6e-4 * (1 - stiff) ** 2 + 4e-5;
    for (const [a] of cells) { if (has.has(a + 1) && a % nx < nx - 2) join(a, a + 2, fold); if (has.has(a + nx)) join(a, a + 2 * nx, fold); }
    // A leash to the nearest pegs: the weave cannot be drawn out, however hard the body leans on it.
    for (const v of used) {
      if (at[v] < ropeCount) continue;
      const x = cols[v % nx], y = rows[floor(v / nx)];
      const near = peg.map((g) => ({ i: g.i, d: Math.hypot(g.x - x, y) / TEXELS })).sort((a, b) => a.d - b.d).slice(0, def.split ? 1 : 2);
      for (const g of near) tethers.push({ a: at[v], b: g.i, rest: g.d * 1.015 });
    }

    // Mesh
    const vertex = new Map([...used].map((v, i) => [v, i])), geo = new THREE.BufferGeometry(), n = used.size;
    const uv = new Float32Array(n * 2), src = new Uint16Array(n), index = [];
    for (const [v, i] of vertex) { src[i] = at[v]; uv[i * 2] = cols[v % nx] / w; uv[i * 2 + 1] = 1 - rows[floor(v / nx)] / h; }
    for (const cell of cells) { const [a, b, c, d] = cell.map((v) => vertex.get(v)); index.push(a, c, b, b, c, d); }
    const pos = new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage), nor = new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('position', pos); geo.setAttribute('normal', nor); geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); geo.setIndex(index);
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(def.x + w / 2 / TEXELS, 1.5, def.z), 2.2);   // room for any swing
    geo.boundingBox = new THREE.Box3().setFromCenterAndSize(geo.boundingSphere.center, new THREE.Vector3(3.6, 3, 3.6));
    const mesh = new THREE.Mesh(geo, toon({ map: pixelTexture(w, h, def.draw), alphaTest: 0.5, side: THREE.DoubleSide }));
    mesh.name = def.name; mesh.castShadow = mesh.receiveShadow = true; group.add(mesh);
    return { mesh, src, index, pos: pos.array, nor: nor.array, own, weave, idle: 9, hooked: 0, slip: 0, shake: 0, back: def.z === LINE.back, box: new Float64Array(6) };
  });
  const pairs = pieces.filter((a) => a.back).flatMap((a) => pieces.filter((b) => !b.back).map((b) => [a, b]));

  // Rope and pegs, one mesh a line: a square cord through the points and a little block at each peg.
  const HALF = 0.0225, PEG = [0.03, 0.075, 0.035];
  const cords = ropes.map(({ nodes }) => {
    const pegs = nodes.filter((n) => n.shown), cube = new THREE.BoxGeometry(PEG[0] * 2, PEG[1] * 2, PEG[2] * 2), n = nodes.length * 4 + pegs.length * 24;
    const pos = new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage), nor = new Float32Array(n * 3), col = new Float32Array(n * 3), off = new Float32Array(n * 3), src = new Uint16Array(n), index = [];
    const cream = new THREE.Color(P.cream), wood = new THREE.Color(P.woodLight), RING = [[1, 1], [1, -1], [-1, -1], [-1, 1]];
    nodes.forEach((node, i) => RING.forEach(([y, z], k) => {
      const v = i * 4 + k; src[v] = node.i; off.set([0, y * HALF, z * HALF], v * 3); nor.set([0, y * Math.SQRT1_2, z * Math.SQRT1_2], v * 3); cream.toArray(col, v * 3);
      if (i) { const u = i * 4 + (k + 1) % 4; index.push(v - 4, u - 4, v, v, u - 4, u); }
    }));
    pegs.forEach((node, i) => {
      const v = nodes.length * 4 + i * 24;
      for (let k = 0; k < 24; k++) { src[v + k] = node.i; for (let a = 0; a < 3; a++) off[(v + k) * 3 + a] = cube.attributes.position.array[k * 3 + a] - (a === 1 ? 0.03 : 0); wood.toArray(col, (v + k) * 3); }
      nor.set(cube.attributes.normal.array, v * 3); index.push(...Array.from(cube.index.array, (k) => k + v));
    });
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', pos); geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); geo.setAttribute('color', new THREE.BufferAttribute(col, 3)); geo.setIndex(index);
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(-0.1, 1.8, LINE.post), 3.4);
    const mesh = new THREE.Mesh(geo, ropeMaterial); mesh.name = 'rope'; mesh.receiveShadow = true; group.add(mesh);
    return { mesh, src, off, pos: pos.array };
  });

  // ---- flat copies for the solver
  const count = W.length, x = Float64Array.from(X), was = Float64Array.from(X), v = new Float64Array(count * 3), w = Float64Array.from(W), light = Float64Array.from(LIGHT);
  const homeX = Float64Array.from(X);
  const linkA = Uint16Array.from(links, (l) => l.a), linkB = Uint16Array.from(links, (l) => l.b), linkRest = Float64Array.from(links, (l) => l.rest), linkGive = Float64Array.from(links, (l) => l.give / (STEP * STEP));
  const tieA = Uint16Array.from(tethers, (l) => l.a), tieB = Uint16Array.from(tethers, (l) => l.b), tieRest = Float64Array.from(tethers, (l) => l.rest);

  // ---- solver
  function hold() {                                                // weave, rope and folds
    for (let n = 0; n < linkA.length; n++) {
      const a = linkA[n] * 3, b = linkB[n] * 3, wa = w[linkA[n]], wb = w[linkB[n]];
      const dx = x[a] - x[b], dy = x[a + 1] - x[b + 1], dz = x[a + 2] - x[b + 2], d = sqrt(dx * dx + dy * dy + dz * dz);
      if (d < 1e-9 || wa + wb === 0) continue;
      const k = (linkRest[n] - d) / d / (wa + wb + linkGive[n]), ka = k * wa, kb = k * wb;
      x[a] += dx * ka; x[a + 1] += dy * ka; x[a + 2] += dz * ka; x[b] -= dx * kb; x[b + 1] -= dy * kb; x[b + 2] -= dz * kb;
    }
  }
  function leash() {
    for (let n = 0; n < tieA.length; n++) {
      const a = tieA[n] * 3, b = tieB[n] * 3, dx = x[a] - x[b], dy = x[a + 1] - x[b + 1], dz = x[a + 2] - x[b + 2], d2 = dx * dx + dy * dy + dz * dz, r = tieRest[n];
      if (d2 <= r * r) continue;
      const k = r / sqrt(d2) - 1; x[a] += dx * k; x[a + 1] += dy * k; x[a + 2] += dz * k;
    }
  }
  // The rope springs back to its own curve, softly up and down, more firmly sideways.
  const SPRING = [0.00012, 0.00045, 0.00022].map((g) => g / (STEP * STEP));
  function strung() {
    for (let i = 0; i < ropeCount; i++) if (w[i]) for (let a = 0; a < 3; a++) x[i * 3 + a] += (homeX[i * 3 + a] - x[i * 3 + a]) * w[i] / (w[i] + SPRING[a]);
  }

  // Pushes a point out of one rounded box. With `rub`, it also drags a little along with the surface.
  function pushOut(i, s, rub) {
    const b = s.now, o = i * 3, dx = x[o] - b[0], dy = x[o + 1] - b[1], dz = x[o + 2] - b[2];
    if (dx * dx + dy * dy + dz * dz >= s.reach * s.reach) return 0;
    const h = s.half, q0 = dx * b[3] + dy * b[4] + dz * b[5], q1 = dx * b[6] + dy * b[7] + dz * b[8], q2 = dx * b[9] + dy * b[10] + dz * b[11];
    const a0 = abs(q0) - h[0], a1 = abs(q1) - h[1], a2 = abs(q2) - h[2];
    if (a0 >= s.round || a1 >= s.round || a2 >= s.round) return 0;
    let n0, n1, n2, depth;
    const e0 = max(a0, 0), e1 = max(a1, 0), e2 = max(a2, 0), l = sqrt(e0 * e0 + e1 * e1 + e2 * e2);
    if (l > 1e-6) {
      if (l >= s.round) return 0;
      n0 = e0 / l * (q0 < 0 ? -1 : 1); n1 = e1 / l * (q1 < 0 ? -1 : 1); n2 = e2 / l * (q2 < 0 ? -1 : 1); depth = s.round - l;
    } else {                                                       // right inside: the shortest way out
      n0 = n1 = n2 = 0;
      if (a0 >= a1 && a0 >= a2) { n0 = q0 < 0 ? -1 : 1; depth = s.round - a0; } else if (a1 >= a2) { n1 = q1 < 0 ? -1 : 1; depth = s.round - a1; } else { n2 = q2 < 0 ? -1 : 1; depth = s.round - a2; }
    }
    const nx = n0 * b[3] + n1 * b[6] + n2 * b[9], ny = n0 * b[4] + n1 * b[7] + n2 * b[10], nz = n0 * b[5] + n1 * b[8] + n2 * b[11];
    x[o] += nx * depth; x[o + 1] += ny * depth; x[o + 2] += nz * depth;
    if (rub) {
      const c = s.last;                                            // where this patch of the body was a step ago
      let tx = x[o] - was[o] - (b[0] - c[0] + q0 * (b[3] - c[3]) + q1 * (b[6] - c[6]) + q2 * (b[9] - c[9]));
      let ty = x[o + 1] - was[o + 1] - (b[1] - c[1] + q0 * (b[4] - c[4]) + q1 * (b[7] - c[7]) + q2 * (b[10] - c[10]));
      let tz = x[o + 2] - was[o + 2] - (b[2] - c[2] + q0 * (b[5] - c[5]) + q1 * (b[8] - c[8]) + q2 * (b[11] - c[11]));
      const along = tx * nx + ty * ny + tz * nz; tx -= along * nx; ty -= along * ny; tz -= along * nz;
      x[o] -= tx * 0.12; x[o + 1] -= ty * 0.12; x[o + 2] -= tz * 0.12;
    }
    return depth;
  }
  const posts = [LINE.x0, LINE.x1].map((px) => ({ now: Float64Array.of(px, 1, LINE.post, 1, 0, 0, 0, 1, 0, 0, 0, 1), half: [0.06, 1, 0.06], round: 0.05, reach: 1.1 }));

  // Pieces on the two lines keep off each other while they are being pushed about. Soon after Juno lets go they
  // pass freely, so two that got crossed fall apart instead of hanging hooked together. The same goes for a
  // piece that is hooked, see below.
  function apart() {
    for (const [p, q] of pairs) {
      if (min(p.idle, q.idle) > 0.5 || p.slip > 0 || q.slip > 0) continue;
      const a = p.box, b = q.box;
      if (a[0] > b[3] || b[0] > a[3] || a[1] > b[4] || b[1] > a[4] || a[2] > b[5] || b[2] > a[5]) continue;
      for (const i of p.own) {
        const o = i * 3, px = x[o], py = x[o + 1], pz = x[o + 2];
        if (px < b[0] || px > b[3] || py < b[1] || py > b[4] || pz < b[2] || pz > b[5]) continue;
        for (const j of q.own) {
          const u = j * 3, dx = x[u] - x[o], dy = x[u + 1] - x[o + 1], dz = x[u + 2] - x[o + 2];
          if (dx > APART || dx < -APART || dy > APART || dy < -APART || dz > APART || dz < -APART) continue;
          const d2 = dx * dx + dy * dy + dz * dz;
          if (d2 >= APART * APART || d2 < 1e-10) continue;
          const d = sqrt(d2), k = (APART - d) / d / (w[i] + w[j]) * 0.8, ki = k * w[i], kj = k * w[j];
          x[o] -= dx * ki; x[o + 1] -= dy * ki; x[o + 2] -= dz * ki; x[u] += dx * kj; x[u + 1] += dy * kj; x[u + 2] += dz * kj;
        }
      }
    }
  }
  function measure() {                                             // boxes round the pieces, with room for one frame of travel
    for (const { own, box } of pieces) {
      box[0] = box[1] = box[2] = Infinity; box[3] = box[4] = box[5] = -Infinity;
      for (const i of own) for (let a = 0; a < 3; a++) { const c = x[i * 3 + a]; if (c < box[a]) box[a] = c; if (c > box[a + 3]) box[a + 3] = c; }
      for (let a = 0; a < 3; a++) { box[a] -= 0.15; box[a + 3] += 0.15; }
    }
  }

  // Weave that stays drawn too long is hooked on a neighbour, or wound up in itself as a trouser leg can be, and
  // would hang that way for good. Such a piece slips past its neighbours and, once let go, is shaken out.
  function unhook(dt) {
    for (const piece of pieces) {
      let long = 0;
      for (let n = piece.weave[0]; n < piece.weave[1]; n++) {
        const a = linkA[n] * 3, b = linkB[n] * 3, dx = x[a] - x[b], dy = x[a + 1] - x[b + 1], dz = x[a + 2] - x[b + 2], r = linkRest[n] * 1.08;
        if (dx * dx + dy * dy + dz * dz > r * r) long++;
      }
      piece.hooked = long > 2 ? piece.hooked + dt : 0; piece.slip = max(0, piece.slip - dt);
      if (piece.hooked > 0.06) piece.slip = 0.4;
      // Harder the longer it takes, and easing off again once the weave lies flat.
      piece.shake = piece.hooked && piece.idle > 0.12 ? min(0.4, piece.shake + dt * 0.12) : piece.shake * exp(-dt * 8);
    }
  }

  // How far the weave is drawn past its length, at worst: a snag that Juno should feel.
  function strain() {
    let most = 0;
    for (let n = 0; n < tieA.length; n++) {
      const a = tieA[n] * 3, b = tieB[n] * 3, dx = x[a] - x[b], dy = x[a + 1] - x[b + 1], dz = x[a + 2] - x[b + 2];
      most = max(most, (dx * dx + dy * dy + dz * dz) / (tieRest[n] * tieRest[n]));
    }
    return sqrt(most) - 1;
  }

  let clock = 0, wind = 0, touching = 0, fastest = 0;
  function substep(body, near) {
    clock += STEP;
    for (let i = 0; i < count; i++) {
      const o = i * 3;
      if (!w[i]) continue;
      if (i >= ropeCount) {
        v[o + 1] -= GRAVITY * STEP;
        if (wind) {                                                // slow gusts with a ripple running along the line
          const g = 0.55 + 0.75 * sin(clock * 1.3 + x[o] * 0.9) + 0.35 * sin(clock * 3.1 + x[o] * 2.6 + x[o + 1] * 2.2);
          v[o + 2] -= g * 0.95 * wind * light[i] * STEP; v[o] += cos(clock * 0.9 + x[o + 2]) * 0.25 * wind * light[i] * STEP;
        }
      }
      const drag = i < ropeCount ? 0.985 : 1 - (0.7 + 0.9 * light[i]) * STEP;   // rope settles fast, light cloth floats
      for (let a = o; a < o + 3; a++) { v[a] *= drag; was[a] = x[a]; x[a] += v[a] * STEP; }
    }
    touching = 0;
    for (const piece of pieces) {
      piece.idle += STEP;
      if (piece.slip > 0 && piece.idle > 0.12) for (const i of piece.own) for (let a = i * 3; a < i * 3 + 3; a++) x[a] += (X[a] - x[a]) * piece.shake;
    }
    for (let k = 1; k <= ITERATIONS; k++) {
      strung(); hold(); leash();
      if (near && k === 2) apart();
      for (const piece of pieces) for (const i of piece.own) {
        if (near) { let hit = 0; for (const s of body.shapes) hit += pushOut(i, s, k === ITERATIONS); if (k === 1 && hit > 0) { touching++; piece.idle = 0; } }
        if (x[i * 3] < LINE.x0 + 0.12) pushOut(i, posts[0]); else if (x[i * 3] > LINE.x1 - 0.12) pushOut(i, posts[1]);
      }
    }
    fastest = 0;
    for (let i = 0; i < count; i++) {
      const o = i * 3;
      let a = (x[o] - was[o]) / STEP, b = (x[o + 1] - was[o + 1]) / STEP, c = (x[o + 2] - was[o + 2]) / STEP;
      const s2 = a * a + b * b + c * c;
      if (s2 > TOP_SPEED * TOP_SPEED) { const k = TOP_SPEED / sqrt(s2); a *= k; b *= k; c *= k; }
      if (s2 > fastest) fastest = s2;
      v[o] = a; v[o + 1] = b; v[o + 2] = c;
    }
  }
  function rehang() { x.set(X); was.set(X); v.fill(0); }

  // ---- drawing
  function draw() {
    for (const { mesh, src, index, pos, nor } of pieces) {
      for (let i = 0; i < src.length; i++) { const o = src[i] * 3; pos[i * 3] = x[o]; pos[i * 3 + 1] = x[o + 1]; pos[i * 3 + 2] = x[o + 2]; }
      nor.fill(0);
      for (let n = 0; n < index.length; n += 3) {
        const a = index[n] * 3, b = index[n + 1] * 3, c = index[n + 2] * 3;
        const ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2], tx = pos[c] - pos[a], ty = pos[c + 1] - pos[a + 1], tz = pos[c + 2] - pos[a + 2];
        const nx = uy * tz - uz * ty, ny = uz * tx - ux * tz, nz = ux * ty - uy * tx;
        for (const o of [a, b, c]) { nor[o] += nx; nor[o + 1] += ny; nor[o + 2] += nz; }
      }
      for (let o = 0; o < nor.length; o += 3) { const l = 1 / (sqrt(nor[o] ** 2 + nor[o + 1] ** 2 + nor[o + 2] ** 2) || 1); nor[o] *= l; nor[o + 1] *= l; nor[o + 2] *= l; }
      mesh.geometry.attributes.position.needsUpdate = mesh.geometry.attributes.normal.needsUpdate = true;
    }
    for (const { mesh, src, off, pos } of cords) {
      for (let i = 0; i < src.length; i++) { const o = src[i] * 3; pos[i * 3] = x[o] + off[i * 3]; pos[i * 3 + 1] = x[o + 1] + off[i * 3 + 1]; pos[i * 3 + 2] = x[o + 2] + off[i * 3 + 2]; }
      mesh.geometry.attributes.position.needsUpdate = true;
    }
  }

  // ---- each frame
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  const frustum = new THREE.Frustum(), view = new THREE.Matrix4(), bounds = new THREE.Sphere(new THREE.Vector3(-0.1, 1.2, LINE.post), 3.4);
  const events = { rustle: null };   // called with { level } 0..1 as the body works against the cloth
  let owed = 0, beat = 0, calm = 0, stir = 0, contact = 0, snag = 0, wait = 0, body = null, steps = 0, asleep = false;

  function update(dt, { kid, camera }) {
    steps = 0;
    if (!dt) return;
    body ??= createBody(kid);
    view.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    const seen = frustum.setFromProjectionMatrix(view).intersectsSphere(bounds);
    const p = kid.group.position, near = p.x > -4 && p.x < 3.8 && p.z > -8.8 && p.z < -4 && p.y < 1;
    stir = near && contact > 0.02 ? 0.6 : max(0, stir - dt);
    wind += ((seen && !still.matches ? 1 : 0) - wind) * (1 - exp(-dt * 1.5));
    if (wind < 0.01) wind = 0;
    asleep = !near && !wind && calm > 0.5;
    if (near) body.track(dt);
    if (asleep) { owed = 0; api.pace = 1; contact = snag = 0; return; }

    owed = min(owed + dt, MAX_STEPS * STEP);
    const n = floor(owed / STEP + 1e-6); owed = max(0, owed - n * STEP);
    unhook(dt);
    if (near) measure();
    let touched = 0;
    for (let i = 1; i <= n; i++) { if (near) body.sweep(i / n); substep(body, near); touched = max(touched, touching); }
    if (!n && near) for (const s of body.shapes) s.to.set(s.from);   // a very fast screen: carry the move over to the next frame
    steps = n;
    if (n && !(fastest < 1e6)) rehang();                               // never expected; better fresh washing than none
    calm = fastest < 0.0009 ? calm + dt : 0;

    contact += (clamp01(touched / 24) - contact) * (1 - exp(-dt * 14));
    const caught = near && contact > 0.02 ? clamp01((strain() - 0.01) / 0.05) : 0;
    snag = max(caught, snag - dt * 3);
    api.pace = max(0.74, 1 - 0.2 * contact - 0.26 * snag);
    const work = contact * clamp01(body.speed / 4.2);
    wait -= dt;
    if (wait <= 0 && work > 0.04) { events.rustle?.({ level: work }); wait = 0.1 + 0.05 * Math.random(); }

    // Beside Juno every frame counts, or the body would show through between beats.
    beat += dt;
    if (stir > 0 || (near && contact > 0.001) || beat >= 1 / HELD_FPS) { draw(); beat = beat >= 1 / HELD_FPS ? beat % (1 / HELD_FPS) : beat; }
  }

  // Let everything take its natural hang before anyone looks.
  for (let i = 0; i < 480; i++) { substep(null, false); if (i < 240) for (let k = 0; k < v.length; k++) v[k] *= 0.97; }
  draw();

  const api = {
    group, update, events, pace: 1,
    // For checks from the console.
    debug: { x, v, ropeCount, linkA, linkB, linkRest, links, pieces, get body() { return body; }, get steps() { return steps; }, get asleep() { return asleep; }, get contact() { return contact; }, get fastest() { return sqrt(fastest); } },
  };
  return api;
}
