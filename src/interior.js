// Interior of Windlass House: floors, stairs, loft, furniture, inside lights.
// Everything is in world space. See PLAN.md for the contract.
import * as THREE from 'three';
import { L, PAL as P, TEXELS, pixelTexture, toon, shine, box3 } from './shared.js';

const F = L.floorY;
const LOFT = L.loft.y;
const HALF = Math.PI / 2;

// ---------------------------------------------------------------- textures

const TILE = 32;

// Strokes are placed by hand: [x, y, length, 0 = dark | 1 = light]
const GRAIN = [
  [1, 1, 9, 0], [14, 2, 6, 1], [23, 1, 7, 0], [4, 5, 5, 1], [11, 6, 12, 0], [27, 6, 4, 1],
  [0, 10, 7, 0], [9, 11, 4, 0], [17, 10, 9, 1], [28, 12, 4, 0], [3, 15, 11, 0], [18, 15, 7, 0],
  [6, 19, 6, 1], [15, 20, 10, 0], [27, 19, 5, 0], [1, 23, 8, 0], [12, 24, 5, 1], [21, 25, 9, 0],
  [5, 28, 10, 0], [18, 29, 5, 1], [25, 30, 6, 0],
];
const FLECK = [
  [3, 2, 2, 1], [12, 5, 3, 0], [24, 3, 2, 0], [7, 11, 2, 0], [18, 13, 3, 1], [28, 10, 2, 1],
  [2, 19, 3, 1], [13, 21, 2, 0], [22, 23, 3, 0], [8, 27, 3, 1], [27, 29, 2, 0],
];

const tile = (base, dark, light, strokes) => pixelTexture(TILE, TILE, (px) => {
  px(0, 0, base, TILE, TILE);
  for (const [x, y, n, l] of strokes) px(x, y, l ? light : dark, n);
}, { repeat: true });

const cloth = (base, dark, light) => pixelTexture(TILE, TILE, (px) => {
  px(0, 0, base, TILE, TILE);
  for (let y = 0; y < TILE; y += 4) {
    for (let x = 0; x < TILE; x += 4) {
      px(x + (y % 8 ? 2 : 0), y, dark);
      if ((x + y) % 16 === 0) px(x + 1, y + 2, light, 2);
    }
  }
}, { repeat: true });

const spine = (base, dark, band) => pixelTexture(2, 8, (px) => {
  px(0, 0, base, 2, 8); px(0, 1, band, 2); px(0, 5, band, 2); px(0, 7, dark, 2);
});

function makeMaterials() {
  const grain = (b, d, l) => toon({ map: tile(b, d, l, GRAIN) });
  const plain = (b, d, l) => toon({ map: tile(b, d, l, FLECK) });
  const fabric = (b, d, l) => toon({ map: cloth(b, d, l) });
  const both = (m) => { m.side = THREE.DoubleSide; return m; };
  return {
    oak: grain(P.wood, P.woodDark, P.woodLight),
    pine: grain(P.woodLight, P.wood, P.sand),
    dark: grain(P.woodDark, P.ink, P.wood),
    ash: grain(P.sand, P.woodLight, P.cream),
    teal: plain(P.sea, P.seaDark, P.seaLight),
    tealDark: plain(P.seaDark, P.ink, P.sea),
    mint: plain(P.mint, P.seaLight, P.white),
    coral: plain(P.coral, P.coralDark, P.coralLight),
    brick: plain(P.coralDark, P.plumDark, P.coral),
    mustard: plain(P.mustard, P.mustardDark, P.mustardLight),
    cream: plain(P.cream, P.sand, P.white),
    white: plain(P.white, P.cream, P.white),
    plum: plain(P.plum, P.plumDark, P.plumLight),
    iron: plain(P.stoneDark, P.ink, P.stone),
    ink: plain(P.ink, P.ink, P.plumDark),
    stone: plain(P.stone, P.stoneDark, P.stoneLight),
    copper: plain(P.copper, P.mustardDark, P.coralLight),
    leaf: both(plain(P.leaf, P.leafDark, P.leafLight)),
    leafDark: both(plain(P.leafDark, P.ink, P.leaf)),
    leafLight: both(plain(P.leafLight, P.leaf, P.mustardLight)),
    clothCoral: fabric(P.coral, P.coralDark, P.coralLight),
    clothSea: fabric(P.sea, P.seaDark, P.seaLight),
    clothSeaLight: fabric(P.seaLight, P.sea, P.mint),
    clothPlum: fabric(P.plum, P.plumDark, P.plumLight),
    clothMustard: fabric(P.mustard, P.mustardDark, P.mustardLight),
    clothCream: fabric(P.cream, P.sand, P.white),
    bookA: toon({ map: spine(P.coral, P.coralDark, P.mustardLight) }),
    bookB: toon({ map: spine(P.sea, P.seaDark, P.mint) }),
    bookC: toon({ map: spine(P.mustard, P.mustardDark, P.cream) }),
    bookD: toon({ map: spine(P.plum, P.plumDark, P.coralLight) }),
    bookE: toon({ map: spine(P.cream, P.sand, P.coral) }),
    bookF: toon({ map: spine(P.leaf, P.leafDark, P.leafLight) }),
    paper: both(toon({ color: P.white })),
    paperStripe: both(toon({ color: P.coralLight })),
    glow: new THREE.MeshBasicMaterial({ color: P.glow, ...shine(1) }),
  };
}

// ---------------------------------------------------------------- geometry batching

// Collects boxes and small geometries, then bakes one mesh per material.
class Batch {
  constructor(mats) { this.mats = mats; this.parts = new Map(); this.frame = new THREE.Matrix4(); this.n = 0; }

  // Run fn with a local origin (and turn) applied to everything it adds.
  at(x, y, z, turn, fn) {
    const keep = this.frame.clone();
    this.frame.multiply(new THREE.Matrix4().makeRotationY(turn).setPosition(x, y, z));
    fn();
    this.frame.copy(keep);
  }

  geo(mat, geometry, x = 0, y = 0, z = 0, { rx = 0, ry = 0, rz = 0, s = 1 } = {}) {
    if (typeof mat === 'string' && !this.mats[mat]) throw new Error(`No interior material "${mat}"`);
    const g = geometry.index ? geometry.toNonIndexed() : geometry;
    const m = new THREE.Matrix4().compose(
      new THREE.Vector3(x, y, z),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)),
      Array.isArray(s) ? new THREE.Vector3(...s) : new THREE.Vector3(s, s, s),
    );
    g.applyMatrix4(m.premultiply(this.frame));
    const key = typeof mat === 'string' ? this.mats[mat] : mat;
    if (!this.parts.has(key)) this.parts.set(key, []);
    this.parts.get(key).push(g);
  }

  // Box by min corner. UVs run at 16 texels per unit with the grain along the longer side.
  box(mat, x, y, z, w, h, d, opts = {}) {
    const g = new THREE.BoxGeometry(w, h, d);
    if (!opts.fit) {
      const uv = g.attributes.uv;
      const k = TEXELS / TILE;
      const n = this.n++;
      const faces = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
      faces.forEach(([a, b], f) => {
        const ou = ((n * 5 + f * 11) % TILE) / TILE;
        const ov = ((n * 13 + f * 3) % TILE) / TILE;
        for (let i = f * 4; i < f * 4 + 4; i++) {
          const u = uv.getX(i) * a * k; const v = uv.getY(i) * b * k;
          if (b > a) uv.setXY(i, v + ou, u + ov); else uv.setXY(i, u + ou, v + ov);
        }
      });
    }
    this.geo(mat, g, x + w / 2, y + h / 2, z + d / 2, opts);
  }

  // Upright cylinder standing at y. Extra opts turn it about its centre.
  cyl(mat, x, y, z, r, h, { top = r, sides = 10, ...opts } = {}) {
    this.geo(mat, new THREE.CylinderGeometry(top, r, h, sides), x, y + h / 2, z, opts);
  }

  // Flat picture, centred. Faces +z unless turned; `up` lays it on the floor.
  quad(mat, x, y, z, w, h, { up = false, ...opts } = {}) {
    this.geo(mat, new THREE.PlaneGeometry(w, h), x, y, z, up ? { rx: -HALF, ...opts } : opts);
  }

  build(name) {
    const group = new THREE.Group();
    group.name = name;
    for (const [material, list] of this.parts) {
      const total = list.reduce((a, g) => a + g.attributes.position.count, 0);
      const out = new THREE.BufferGeometry();
      for (const [attr, size] of [['position', 3], ['normal', 3], ['uv', 2]]) {
        const data = new Float32Array(total * size);
        let o = 0;
        for (const g of list) { data.set(g.attributes[attr].array, o); o += g.attributes[attr].array.length; }
        out.setAttribute(attr, new THREE.BufferAttribute(data, size));
      }
      group.add(new THREE.Mesh(out, material));
    }
    return group;
  }
}

// ---------------------------------------------------------------- painted pictures

// Plank floor with soft contact shadows baked in. `shadows` are world rects [x0, z0, x1, z1].
function floorTexture(x0, z0, x1, z1, shadows) {
  const w = Math.round((x1 - x0) * TEXELS); const h = Math.round((z1 - z0) * TEXELS);
  const JOINTS = [37, 90, 14, 66, 112, 45, 81, 22, 101, 58, 8, 73];
  const NICKS = [[12, 1, 5], [60, 2, 7], [97, 1, 4], [30, 2, 6], [78, 1, 5], [118, 2, 4]];
  const worn = '#' + new THREE.Color(P.woodLight).lerp(new THREE.Color(P.sand), 0.42).getHexString();
  const tones = [worn, P.woodLight, P.wood, P.woodDark, P.ink];
  return pixelTexture(w, h, (px) => {
    for (let y = 0; y < h; y++) {
      const row = Math.floor(y / 4); const v = y % 4;
      const joint = JOINTS[row % 12]; const nick = NICKS[(row * 5) % 6];
      for (let x = 0; x < w; x++) {
        let t = 1;
        if (v === 0 && (x + row * 17) % 41 < 9) t = 0;                 // worn upper edge
        if (v === nick[1] && x >= nick[0] && x < nick[0] + nick[2]) t = row % 3 ? 2 : 0;
        if (v === 3 || x === joint || x === (joint + 64) % 128) t = 2;  // seams
        for (const [a, b, c, d] of shadows) {
          const sx0 = (a - x0) * TEXELS - 2; const sz0 = (b - z0) * TEXELS - 2;
          const sx1 = (c - x0) * TEXELS + 2; const sz1 = (d - z0) * TEXELS + 2;
          if (x < sx0 || x >= sx1 || y < sz0 || y >= sz1) continue;
          const rim = Math.min(x - sx0, sx1 - x - 1, y - sz0, sz1 - y - 1);
          if (rim >= 1 || (x + y) % 2) { t += 1; break; }
        }
        px(x, y, tones[Math.min(t, 4)]);
      }
    }
  });
}

const rugTexture = () => pixelTexture(42, 32, (px, w, h) => {
  // Oval braid: rings of colour, with a compass flower in the middle.
  const rings = [P.coralDark, P.coral, P.coral, P.cream, P.sea, P.sea, P.seaDark, P.mustard, P.mustard, P.cream, P.coral, P.coral, P.coralDark, P.plum, P.plum, P.plum];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const dx = (x + 0.5 - w / 2) / (w / 2); const dy = (y + 0.5 - h / 2) / (h / 2);
      const r = Math.hypot(dx, dy);
      if (r > 1) continue;
      const ring = Math.floor((1 - r) * 16);
      let c = rings[Math.min(ring, 15)];
      if ((ring === 1 || ring === 5 || ring === 8) && (x + y) % 3 === 0) c = [0, P.coralLight, 0, 0, 0, P.seaLight, 0, 0, P.mustardLight][ring];
      px(x, y, c);
    }
  }
  px(20, 11, P.mustardLight, 2, 10); px(15, 15, P.mustardLight, 12, 2); px(19, 14, P.cream, 4, 4); px(20, 15, P.coral, 2, 2);
});

const smallRugTexture = () => pixelTexture(28, 18, (px, w, h) => {
  px(0, 0, P.seaDark, w, h); px(1, 1, P.sea, w - 2, h - 2); px(3, 3, P.lilac, w - 6, h - 6); px(4, 4, P.plum, w - 8, h - 8);
  for (let x = 6; x < 22; x += 5) { px(x + 1, 7, P.mustardLight, 1, 4); px(x, 8, P.mustardLight, 3, 2); px(x + 1, 8, P.cream, 1, 2); }
  for (let y = 0; y < h; y += 2) { px(0, y, P.cream); px(w - 1, y, P.cream); }
});

const matTexture = () => pixelTexture(18, 9, (px, w, h) => {
  px(0, 0, P.mustardDark, w, h); px(1, 1, P.mustard, w - 2, h - 2);
  for (let x = 2; x < w - 2; x += 2) { px(x, 2, P.mustardDark); px(x + 1, h - 3, P.mustardDark); }
  px(6, 4, P.plumDark, 6); px(5, 4, P.mustardLight); px(12, 4, P.mustardLight);
});

const quiltTexture = () => pixelTexture(18, 26, (px, w, h) => {
  const PATCH = ['csmp', 'mpcs', 'stcm', 'pcst', 'cmtp'];
  const COL = { c: [P.coral, P.coralLight], s: [P.sea, P.mint], m: [P.mustard, P.cream], p: [P.plum, P.lilac], t: [P.cream, P.coral] };
  px(0, 0, P.cream, w, h);
  PATCH.forEach((row, r) => [...row].forEach((k, c) => {
    const x = 1 + c * 4; const y = 1 + r * 5; const [a, b] = COL[k];
    px(x, y, a, 4, 5);
    if ((r + c) % 3 === 0) { px(x + 1, y + 1, b, 2); px(x + 1, y + 3, b, 2); }
    else if ((r + c) % 3 === 1) { px(x + 1, y + 2, b, 2); px(x, y, b); px(x + 3, y + 4, b); }
    else { px(x + 1, y, b, 1, 5); }
  }));
});

const patchTexture = (a, b, c) => pixelTexture(6, 6, (px) => {
  px(0, 0, a, 6, 6); px(0, 0, c, 6); px(0, 5, c, 6); px(0, 0, c, 1, 6); px(5, 0, c, 1, 6);
  px(1, 2, b, 4); px(1, 4, b, 4);
});

const hearthTexture = () => pixelTexture(20, 16, (px, w, h) => {
  for (let y = 0; y < h; y += 4) for (let x = 0; x < w; x += 4) {
    const on = ((x + y) / 4) % 2;
    px(x, y, on ? P.seaLight : P.cream, 4, 4); px(x + 3, y, on ? P.sea : P.sand, 1, 4); px(x, y + 3, on ? P.sea : P.sand, 4, 1);
  }
});

const cabinetTexture = (base, dark, light, doors) => pixelTexture(doors * 10, 12, (px, w, h) => {
  px(0, 0, base, w, h);
  for (let i = 0; i < doors; i++) {
    const x = i * 10;
    px(x, 0, dark, 1, h); px(x + 2, 2, light, 6, 1); px(x + 2, 2, light, 1, 8); px(x + 8, 2, dark, 1, 8); px(x + 2, 9, dark, 7, 1);
    px(i % 2 ? x + 3 : x + 7, 5, P.mustardLight, 1, 2);
  }
  px(w - 1, 0, dark, 1, h); px(0, h - 1, dark, w);
});

const radioTexture = () => pixelTexture(14, 9, (px) => {
  px(0, 0, P.coral, 14, 9); px(0, 0, P.coralLight, 14); px(0, 8, P.coralDark, 14);
  px(1, 2, P.woodDark, 6, 5);
  for (let y = 2; y < 7; y += 2) px(1, y, P.sand, 6);
  px(8, 5, P.cream, 2, 2); px(11, 5, P.cream, 2, 2); px(9, 5, P.plumDark); px(12, 6, P.plumDark);
});

const flameTextures = () => [0, 1, 2].map((f) => pixelTexture(9, 6, (px) => {
  px(0, 0, P.coralDark, 9, 6);
  const H = [[2, 4, 3, 5, 4, 2, 4, 3, 2], [3, 3, 5, 4, 2, 4, 5, 3, 2], [2, 5, 4, 3, 4, 5, 3, 4, 3]][f];
  H.forEach((h, x) => { px(x, 6 - h, P.coral, 1, h); if (h > 2) px(x, 7 - h, P.mustard, 1, h - 1); if (h > 3) px(x, 8 - h, P.glow, 1, h - 2); });
}));

const emberTexture = () => pixelTexture(9, 6, (px) => {
  px(0, 0, P.ink, 9, 6); px(1, 4, P.woodDark, 7, 2); px(2, 4, P.wood, 3); px(5, 5, P.wood, 3);
});

// The chart Juno is drawing. Ops are revealed one texel run at a time as the pencil moves.
function makeChart() {
  const W = 40; const H = 24;
  const first = []; const second = []; const route = [];
  // Rows of land: [y, x0, x1]
  const west = [[4, 5, 9], [5, 4, 12], [6, 3, 13], [7, 4, 14], [8, 4, 13], [9, 5, 15], [10, 6, 16], [11, 6, 14], [12, 8, 13], [13, 9, 12], [16, 6, 8], [17, 5, 9], [18, 6, 8]];
  const east = [[5, 28, 31], [6, 26, 33], [7, 25, 34], [8, 26, 35], [9, 25, 34], [10, 27, 33], [11, 28, 34], [12, 29, 32], [15, 23, 25], [16, 22, 27], [17, 23, 26]];
  const land = (rows, out) => rows.forEach(([y, a, b]) => {
    out.push([a, y, P.wood], [a + 1, y, P.leafLight, b - a - 1], [b, y, P.wood]);
  });
  land(west, first); land(east, second);
  first.push([7, 7, P.leafDark, 2], [8, 6, P.leafDark], [10, 9, P.stone, 2], [11, 8, P.stone], [7, 10, P.leaf, 3]);
  second.push([29, 8, P.stone, 3], [30, 7, P.stone], [28, 10, P.leafDark, 2], [32, 9, P.leafDark], [24, 16, P.leafDark, 2]);
  [[12, 14], [14, 15], [16, 17], [18, 18], [20, 19], [22, 20], [25, 20], [28, 19], [30, 17], [31, 15], [31, 13]].forEach(([x, y]) => route.push([x, y, P.coral]));
  route.push([30, 10, P.coralDark], [32, 10, P.coralDark], [31, 11, P.coralDark], [30, 12, P.coralDark], [32, 12, P.coralDark]);
  const ops = [...first, ...second, ...route];
  const stops = [first.length, first.length + second.length, ops.length];

  let put;
  const texture = pixelTexture(W, H, (px) => { put = px; });
  const blank = () => {
    put(0, 0, P.sand, W, H); put(1, 1, P.cream, W - 2, H - 2);
    put(2, 2, P.mint, W - 4, H - 4);
    for (let x = 8; x < W - 2; x += 8) for (let y = 3; y < H - 2; y += 2) put(x, y, P.seaLight);
    for (let y = 8; y < H - 2; y += 7) for (let x = 3; x < W - 2; x += 2) put(x, y, P.seaLight);
    put(18, 4, P.coralDark, 1, 5); put(16, 6, P.coralDark, 5); put(18, 3, P.ink); put(18, 6, P.cream); // compass
    put(33, 20, P.woodDark, 4); put(33, 19, P.woodDark); put(36, 19, P.woodDark);                      // scale bar
  };
  let shown = 0;
  // The other sheet: the night sky as charted so far, six to a page.
  const night = (figures) => {
    shown = Infinity;
    put(0, 0, P.plumDark, W, H); put(1, 1, '#2f3a63', W - 2, H - 2);
    for (let i = 0; i < 26; i++) put(2 + (i * 17) % (W - 4), 2 + (i * 11) % (H - 4), i % 3 ? '#4c5a8c' : '#6f7db0');
    figures.slice(0, 6).forEach(({ points, links }, i) => {
      const at = ([x, y]) => [3 + (i % 3) * 12 + Math.round(x * 0.09), 2 + Math.floor(i / 3) * 11 + Math.round(y * 0.085)];
      for (const [a, b] of links) {
        const [x0, y0] = at(points[a]), [x1, y1] = at(points[b]), n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1);
        for (let k = 0; k <= n; k++) put(Math.round(x0 + (x1 - x0) * k / n), Math.round(y0 + (y1 - y0) * k / n), '#93a0d6');
      }
      for (const p of points) put(...at(p), P.mustardLight);
    });
    texture.needsUpdate = true;
  };
  const reveal = (n) => {
    if (n < shown) { blank(); shown = 0; }
    for (; shown < n; shown++) put(...ops[shown]);
    texture.needsUpdate = true;
  };
  blank(); reveal(stops[0]);
  return { texture, ops, stops, reveal, night, W, H };
}

// ---------------------------------------------------------------- reusable props

const BOOKS = ['bookA', 'bookB', 'bookC', 'bookD', 'bookE', 'bookB', 'bookF', 'bookA', 'bookC', 'bookD', 'bookB', 'bookE', 'bookF'];
const THICK = [0.08, 0.06, 0.1, 0.07, 0.09, 0.06, 0.11, 0.07];
const TALL = [0.27, 0.22, 0.25, 0.3, 0.2, 0.28, 0.24, 0.26, 0.21];

// A row of books along local x, spines towards +z.
function bookRow(b, x, y, z, length, seed, maxH = 0.3) {
  let at = x; let i = seed;
  while (at < x + length - 0.07) {
    const w = Math.min(THICK[i % 8], x + length - at);
    const h = Math.min(TALL[i % 9], maxH);
    if (i % 11 === 6) { // a leaning one, then a gap
      b.box(BOOKS[i % 13], at + 0.03, y + 0.005, z, w, h * 0.95, 0.2, { fit: true, rz: 0.2 });
      at += w + 0.09;
    } else {
      b.box(BOOKS[i % 13], at, y, z + (i % 3) * 0.012, w, h, 0.2, { fit: true });
      at += w;
    }
    i++;
  }
}

function bookStack(b, x, y, z, seed, n) {
  for (let i = 0; i < n; i++) {
    const k = seed + i * 3; const w = 0.3 - (k % 3) * 0.03;
    b.box(BOOKS[k % 13], x - w / 2 + (k % 2) * 0.03, y + i * 0.065, z - 0.11, w, 0.06, 0.22, { ry: ((k % 5) - 2) * 0.12 });
  }
}

// Open bookcase, back at local z = 0, front +z.
function bookcase(b, w, h, d, rows, wood, seed) {
  b.box(wood, 0, 0, 0, w, h, 0.05);
  b.box(wood, 0, 0, 0.05, 0.06, h, d - 0.05); b.box(wood, w - 0.06, 0, 0.05, 0.06, h, d - 0.05);
  b.box(wood, -0.04, h, 0, w + 0.08, 0.07, d + 0.04);
  b.box('dark', 0.06, 0, 0.05, w - 0.12, 0.08, d - 0.08);
  const step = (h - 0.08) / rows;
  for (let r = 0; r < rows; r++) {
    const y = 0.08 + r * step;
    if (r) b.box(wood, 0.06, y - 0.05, 0.05, w - 0.12, 0.05, d - 0.05);
    bookRow(b, 0.08, y, 0.1, w - 0.16, seed + r * 4, step - 0.08);
  }
}

// Spiky plant: blades fanned about a point.
function fern(b, x, y, z, r, seed = 0) {
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2 + seed; const long = r * (i % 2 ? 1 : 0.78);
    const g = new THREE.BoxGeometry(0.09, 0.035, long); g.translate(0, 0, long / 2);
    g.rotateX(-(0.25 + (i % 3) * 0.33)); g.rotateY(a);
    b.geo(['leaf', 'leafLight', 'leafDark'][i % 3], g, x, y, z);
  }
  b.box('leaf', x - 0.09, y - 0.03, z - 0.09, 0.18, 0.12, 0.18);
}

// Trailing plant: strands of alternating leaves that hang over the pot rim.
function trailing(b, x, y, z, r, lengths) {
  b.box('leafDark', x - r, y - 0.02, z - r, r * 2, 0.1, r * 2);
  b.box('leaf', x - r * 0.7, y + 0.06, z - r * 0.7, r * 1.4, 0.09, r * 1.4);
  b.box('leafLight', x - r * 0.35, y + 0.13, z - r * 0.5, r * 0.8, 0.06, r * 0.7);
  lengths.forEach((n, i) => {
    const a = (i / lengths.length) * Math.PI * 2 + 0.4;
    for (let k = 0; k < n; k++) {
      const s = 0.11 - k * 0.008; const side = k % 2 ? 0.035 : -0.035;
      b.box(k === n - 1 ? 'leafLight' : k % 2 ? 'leaf' : 'leafDark',
        x + Math.cos(a) * (r + 0.05) - s / 2 + side, y - 0.06 - k * 0.1, z + Math.sin(a) * (r + 0.05) - s / 2 - side, s, 0.085, s);
    }
  });
}

function gliderGeometry(b, stripe = true) {
  // Paper dart pointing to +z, wing span along x.
  const tri = (...v) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(new Array((v.length / 3) * 2).fill(0), 2));
    g.computeVertexNormals();
    return g;
  };
  b.geo('paper', tri(0, 0, 0.3, 0.26, 0.07, -0.2, 0.03, 0.02, -0.2, 0, 0, 0.3, -0.03, 0.02, -0.2, -0.26, 0.07, -0.2));
  b.geo('paper', tri(0, 0, 0.3, 0.03, 0.02, -0.2, 0, -0.12, -0.2, 0, 0, 0.3, 0, -0.12, -0.2, -0.03, 0.02, -0.2));
  if (stripe) b.geo('paperStripe', tri(0.15, 0.052, -0.02, 0.26, 0.08, -0.2, 0.16, 0.06, -0.2, -0.15, 0.052, -0.02, -0.16, 0.06, -0.2, -0.26, 0.08, -0.2));
}

// ---------------------------------------------------------------- radio tune

// Used when no sound module is passed in, as on the dev page.
function ownBus() {
  let bus = null;
  return () => {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!bus && AC) { const ctx = new AC(); bus = { ctx, out: ctx.destination }; }
    if (bus) bus.ctx.resume().catch(() => {});
    return bus;
  };
}

// A little original chime loop, made of sine partials. getBus() -> { ctx, out }, or null while sound is off:
// the radio then plays silently and is heard as soon as there is a bus.
function makeTune(getBus) {
  const STEP = 0.24;
  // Semitones above D5; null rests. 32 steps.
  const LEAD = [0, null, 4, 7, null, 9, 7, null, 12, null, 9, null, 7, 4, null, null, 2, null, 5, 9, null, 7, 5, null, 4, null, 2, null, 0, null, null, null];
  const BASS = [-24, null, null, null, -17, null, null, null, -20, null, null, null, -17, null, null, null, -22, null, null, null, -19, null, null, null, -17, null, null, null, -24, null, null, null];
  let ctx = null; let out = null; let timer = 0; let step = 0; let next = 0;

  const chime = (semi, when, level, ring) => {
    const f = 587.33 * 2 ** (semi / 12);
    for (const [ratio, part] of [[1, 1], [2.76, 0.28], [5.4, 0.08]]) {
      const osc = ctx.createOscillator(); const g = ctx.createGain();
      osc.frequency.value = f * ratio;
      g.gain.setValueAtTime(0, when);
      g.gain.linearRampToValueAtTime(level * part, when + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, when + ring / ratio ** 0.5);
      osc.connect(g).connect(out);
      osc.start(when); osc.stop(when + ring);
    }
  };
  const pump = () => {
    if (!ctx) {
      const bus = getBus();
      if (!bus) return;
      ctx = bus.ctx; out = ctx.createGain(); out.gain.value = 0; out.connect(bus.out);
      out.gain.setTargetAtTime(0.5, ctx.currentTime, 0.03);
    }
    if (next < ctx.currentTime) next = ctx.currentTime + 0.05; // tab was asleep
    while (next < ctx.currentTime + 0.35) {
      const i = step % 32;
      if (LEAD[i] !== null) chime(LEAD[i], next, 0.16, 1.3);
      if (BASS[i] !== null) chime(BASS[i], next, 0.14, 1.8);
      step++; next += STEP;
    }
  };
  return {
    start() {
      step = 0; next = 0;
      if (ctx) {
        out.gain.cancelScheduledValues(ctx.currentTime);
        out.gain.setTargetAtTime(0.5, ctx.currentTime, 0.03);
        next = ctx.currentTime + 0.08;
      }
      clearInterval(timer); timer = setInterval(pump, 100); pump();
    },
    stop() {
      clearInterval(timer);
      if (ctx) { out.gain.cancelScheduledValues(ctx.currentTime); out.gain.setTargetAtTime(0, ctx.currentTime, 0.06); }
    },
  };
}

// ---------------------------------------------------------------- the interior

// sound (src/sound.js) is optional: without it only the radio is heard.
export function createInterior({ sound = null } = {}) {
  const hear = (name, options) => sound?.play(name, options);
  const M = makeMaterials();
  const group = new THREE.Group();
  group.name = 'interior';
  const colliders = []; const walkables = []; const interactables = []; const tickers = [];

  // Colliders always reach the band the body is tested in (feet + 0.35 up).
  const solid = (x0, z0, x1, z1, height, base = F) =>
    colliders.push(box3(x0, base, z0, x1, base + Math.max(height, 0.7), z1));
  const addInteractable = (id, label, x, y, z, radius, level, activate) =>
    interactables.push({ id, label, position: new THREE.Vector3(x, y, z), radius, level, activate });
  const picture = (tex) => toon({ map: tex });
  const cutout = (tex) => toon({ map: tex, alphaTest: 0.5 });
  const moving = (name, x, y, z, fn, parent = group) => {
    const b = new Batch(M); fn(b);
    const g = b.build(name); g.position.set(x, y, z); parent.add(g);
    return g;
  };
  const light = (color, x, y, z, distance) => {
    const l = new THREE.PointLight(color, 0, distance, 1.2);
    l.position.set(x, y, z); group.add(l);
    return l;
  };

  const g = new Batch(M);    // ground floor
  const up = new Batch(M);   // loft, built in world space

  // ---- ground floor boards
  const S = L.stairs;
  g.box('dark', L.minX, F - 0.15, L.minZ, 8, 0.145, 6);
  g.quad(picture(floorTexture(L.minX, L.minZ, L.maxX, L.maxZ, [
    [-4, -3, -2.65, -2.35], [-1.4, -2.9, -0.95, -2.4], [-4, -2.13, -3.6, -0.83],
    [-3.7, -0.05, -2.75, 0.95], [-3.9, 2.35, -3.35, 2.9], [-3.2, 2.6, -1.5, 3], [0.5, -0.1, 2.3, 1.0],
    [3.5, 0.3, 4, 1.4], [2.7, 2.0, 3.7, 2.85], [-0.7, -3, 2.6, -2], [1.9, 2.4, 2.3, 2.8], [0.85, 2.55, 1.5, 2.9],
  ])), 0, F, 0, 8, 6, { up: true });
  walkables.push(box3(L.minX, F - 0.15, L.minZ, L.maxX, F, L.maxZ));
  // Threshold bridges the thickness of the front wall.
  g.box('oak', L.door.minX, F - 0.1, L.maxZ, 1.2, 0.115, L.wallT);
  walkables.push(box3(L.door.minX, F - 0.15, L.maxZ - 0.05, L.door.maxX, F, L.maxZ + L.wallT + 0.05));

  g.quad(cutout(rugTexture()), -2.3, F + 0.02, 0.5, 2.63, 2, { up: true });
  g.quad(picture(matTexture()), 0, F + 0.02, 2.4, 1.12, 0.56, { up: true });

  // ---- stairs, open underneath
  for (let i = 1; i <= S.steps; i++) {
    const x = S.bottomX - S.run * i; const y = F + S.rise * i;
    g.box('pine', x, y - 0.07, S.minZ, S.run + 0.03, 0.07, 1);
    g.box('clothCoral', x, y - 0.005, S.minZ + 0.25, S.run + 0.04, 0.017, 0.5);
    g.box('brick', x + S.run + 0.025, y - 0.07, S.minZ + 0.25, 0.015, 0.07, 0.5);
    walkables.push(box3(x - 0.02, y - 0.2, S.minZ, x + S.run, y, S.maxZ)); // tucked under the next step: no rounding gaps
    solid(x, S.minZ, x + S.run, S.maxZ, y - F - 0.02);            // no walking in under the treads
    colliders[colliders.length - 1].max.y = y - 0.02;
    colliders.push(box3(x, y, S.maxZ + 0.005, x + S.run, y + 1.25, S.maxZ + 0.07)); // banister
  }
  {
    const dx = S.run * S.steps; const dy = S.rise * S.steps; const a = -Math.atan2(dy, dx);
    const long = Math.hypot(dx, dy); const cx = (S.bottomX + S.topX) / 2;
    for (const z of [S.minZ + 0.03, S.maxZ - 0.05]) g.box('oak', cx - long / 2, F + dy / 2 - 0.13, z, long, 0.18, 0.06, { rz: a });
    g.box('oak', cx - long / 2 + 0.05, F + dy / 2 + 0.94, S.maxZ, long - 0.2, 0.08, 0.09, { rz: a });
    for (let i = 1; i <= S.steps; i++) {
      g.box(i % 3 === 0 ? 'mustard' : 'ash', S.bottomX - S.run * i + 0.13, F + S.rise * i - 0.02, S.maxZ + 0.015, 0.05, 0.88, 0.05);
    }
    g.box('oak', 2.79, F, S.maxZ - 0.03, 0.14, 1.32, 0.14);
    g.box('mustard', 2.76, F + 1.32, S.maxZ - 0.06, 0.2, 0.06, 0.2);
    g.geo('copper', new THREE.IcosahedronGeometry(0.11, 1), 2.86, F + 1.47, S.maxZ + 0.04);
  }

  // Under the stairs: everything that has nowhere else to live.
  g.box('pine', 0.05, F, -2.75, 0.62, 0.55, 0.6); g.box('oak', 0.02, F + 0.08, -2.78, 0.68, 0.08, 0.66); g.box('oak', 0.02, F + 0.4, -2.78, 0.68, 0.08, 0.66);
  g.box('teal', 0.12, F + 0.56, -2.7, 0.45, 0.32, 0.45); g.box('mustard', 0.28, F + 0.56, -2.72, 0.1, 0.33, 0.49);
  g.cyl('oak', 1.12, F, -2.45, 0.27, 0.72, { top: 0.25, sides: 10 });
  g.cyl('iron', 1.12, F + 0.14, -2.45, 0.285, 0.06); g.cyl('iron', 1.12, F + 0.5, -2.45, 0.285, 0.06); g.cyl('ash', 1.12, F + 0.72, -2.45, 0.21, 0.02);
  g.geo('ash', new THREE.TorusGeometry(0.17, 0.05, 5, 10), 1.65, F + 0.06, -2.3, { rx: HALF });
  g.geo('ash', new THREE.TorusGeometry(0.15, 0.05, 5, 10), 1.65, F + 0.15, -2.3, { rx: HALF });
  g.cyl('coral', 1.62, F, -2.75, 0.1, 0.2); g.cyl('stone', 1.62, F + 0.2, -2.75, 0.1, 0.03);
  g.cyl('mint', 1.88, F, -2.7, 0.1, 0.2); g.cyl('stone', 1.88, F + 0.2, -2.7, 0.1, 0.03);
  // Basket of rolled charts
  g.cyl('pine', -0.35, F, -2.42, 0.2, 0.5, { top: 0.24, sides: 8 }); g.cyl('oak', -0.35, F + 0.3, -2.42, 0.235, 0.06, { sides: 8 });
  [[-0.42, -2.48, 0.95, 'cream', 0.12], [-0.28, -2.42, 1.08, 'mint', -0.12], [-0.37, -2.33, 0.85, 'white', 0.05], [-0.45, -2.36, 0.78, 'cream', 0.2]]
    .forEach(([x, z, h, m, t]) => { g.cyl(m, x, F + 0.08, z, 0.05, h, { sides: 6, rz: t }); });

  // ---- kitchen corner
  const teal2 = picture(cabinetTexture(P.sea, P.seaDark, P.seaLight, 2));
  g.box('teal', -4, F + 0.08, -3, 1.35, 0.76, 0.6); g.box('ink', -3.97, F, -2.97, 1.29, 0.08, 0.5);
  g.quad(teal2, -3.325, F + 0.46, -2.395, 1.33, 0.76);
  g.box('ash', -4, F + 0.84, -3, 1.4, 0.07, 0.66);
  solid(-4, -3, -2.62, -2.35, 1.7);
  // Plate rack, open so it never hides the room from behind.
  g.box('pine', -3.92, F + 0.91, -2.95, 0.06, 0.84, 0.06); g.box('pine', -2.84, F + 0.91, -2.95, 0.06, 0.84, 0.06);
  g.box('pine', -3.92, F + 1.3, -2.97, 1.14, 0.05, 0.24); g.box('pine', -3.98, F + 1.72, -2.97, 1.26, 0.06, 0.26);
  ['mint', 'coral', 'cream', 'mustard'].forEach((m, i) => {
    g.cyl(m, -3.72 + i * 0.25, F + 1.35, -2.83, 0.13, 0.03, { rx: HALF - 0.18, sides: 10 });
    g.cyl(m === 'cream' ? 'teal' : 'cream', -3.72 + i * 0.25, F + 1.35, -2.813, 0.07, 0.03, { rx: HALF - 0.18, sides: 8 });
  });
  [['copper', -3.8], ['mint', -3.55], ['plum', -3.3], ['mustard', -3.05]].forEach(([m, x], i) => {
    g.cyl(m, x, F + 1.78, -2.84, 0.075, 0.15 + (i % 2) * 0.05, { sides: 8 }); g.cyl('oak', x, F + 1.93 + (i % 2) * 0.05, -2.84, 0.06, 0.04, { sides: 8 });
  });
  g.box('oak', -3.5, F + 0.91, -2.72, 0.5, 0.04, 0.32); g.box('mustard', -3.4, F + 0.95, -2.65, 0.26, 0.15, 0.17); g.box('ash', -3.38, F + 1.09, -2.63, 0.22, 0.03, 0.13);
  g.cyl('coral', -2.82, F + 0.91, -2.55, 0.06, 0.12, { sides: 8 }); g.box('coral', -2.77, F + 0.94, -2.57, 0.06, 0.06, 0.03);
  g.cyl('stone', -3.75, F + 0.91, -2.55, 0.14, 0.09, { top: 0.17, sides: 10 }); g.box('leafLight', -3.84, F + 0.98, -2.62, 0.09, 0.08, 0.09); g.box('coral', -3.73, F + 0.98, -2.55, 0.09, 0.09, 0.09); g.box('leaf', -3.76, F + 0.98, -2.66, 0.08, 0.07, 0.08);
  g.box('clothCream', -2.98, F + 0.48, -2.395, 0.2, 0.33, 0.02); g.box('clothCoral', -2.98, F + 0.53, -2.39, 0.2, 0.05, 0.02);

  // ---- stove
  const stove = { x: -2, z: -2.6 };
  g.box('stone', -2.63, F, -3, 1.25, 0.03, 1); g.quad(picture(hearthTexture()), -2, F + 0.035, -2.5, 1.25, 1, { up: true });
  g.at(stove.x, F + 0.03, stove.z, 0, () => {
    for (const x of [-0.45, 0.35]) for (const z of [-0.3, 0.22]) g.box('ink', x, 0, z, 0.1, 0.14, 0.1);
    g.box('iron', -0.5, 0.14, -0.35, 1, 0.62, 0.7);
    g.box('ink', -0.54, 0.76, -0.39, 1.08, 0.07, 0.78);
    g.box('mustard', -0.46, 0.66, 0.39, 0.92, 0.035, 0.035); g.box('mustard', -0.44, 0.66, 0.34, 0.03, 0.035, 0.06); g.box('mustard', 0.41, 0.66, 0.34, 0.03, 0.035, 0.06);
    g.box('ink', -0.42, 0.18, 0.34, 0.52, 0.42, 0.03);             // fire door frame
    g.box('iron', 0.16, 0.2, 0.34, 0.27, 0.38, 0.035); g.box('mustard', 0.2, 0.37, 0.37, 0.04, 0.05, 0.04);
    g.cyl('iron', -0.24, 0.83, 0, 0.18, 0.025); g.cyl('iron', 0.26, 0.83, 0.02, 0.18, 0.025);
    g.cyl('teal', 0.26, 0.855, 0.02, 0.16, 0.17); g.cyl('tealDark', 0.26, 1.02, 0.02, 0.165, 0.03); g.box('mustard', 0.23, 1.05, -0.01, 0.06, 0.05, 0.06);
    g.box('tealDark', 0.4, 0.94, 0, 0.1, 0.04, 0.05); g.box('tealDark', 0.02, 0.94, 0, 0.1, 0.04, 0.05);
    g.cyl('iron', 0.41, 0.83, -0.24, 0.08, 1.36, { sides: 8 }); g.cyl('copper', 0.41, 1.2, -0.24, 0.095, 0.05, { sides: 8 }); g.cyl('copper', 0.41, 1.75, -0.24, 0.095, 0.05, { sides: 8 });
    g.cyl('iron', 0.41, 2.1, -0.29, 0.08, 0.22, { sides: 8, rx: HALF });
  });
  solid(-2.55, -3, -1.45, -2.2, 1.2);

  const coldFire = emberTexture(); const flames = flameTextures();
  const fireMat = new THREE.MeshBasicMaterial({ map: coldFire, ...shine(0) });
  const fire = new THREE.Mesh(new THREE.PlaneGeometry(0.44, 0.32), fireMat);
  fire.position.set(-2.16, F + 0.41, stove.z + 0.375); group.add(fire);
  const bars = moving('grate', 0, 0, 0, (b) => { for (let i = 0; i < 3; i++) b.box('ink', -2.31 + i * 0.13, F + 0.25, stove.z + 0.38, 0.03, 0.32, 0.015); });
  bars.renderOrder = 1;
  const kettle = moving('kettle', -2.24, F + 0.885, -2.6, (b) => {
    b.cyl('copper', 0, 0, 0, 0.16, 0.14, { top: 0.13 }); b.cyl('copper', 0, 0.14, 0, 0.13, 0.05, { top: 0.06 }); b.box('ink', -0.025, 0.18, -0.025, 0.05, 0.05, 0.05);
    b.box('copper', 0.12, 0.06, -0.025, 0.15, 0.05, 0.05, { rz: 0.6 });
    b.box('ink', -0.12, 0.29, -0.02, 0.24, 0.035, 0.04); b.box('ink', -0.13, 0.13, -0.02, 0.03, 0.18, 0.04); b.box('ink', 0.1, 0.13, -0.02, 0.03, 0.18, 0.04);
  });
  const stoveLight = light(P.coralLight, -2.1, F + 0.7, -1.9, 4);
  // Alpha under 0.75 tells the outline pass in render.js to leave these soft.
  const soft = { transparent: true, blending: THREE.NoBlending, opacity: 0.5, alphaTest: 0.25 };
  const steamMat = new THREE.MeshBasicMaterial({ color: P.white, ...soft });
  const steam = [0, 1, 2, 3].map(() => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.09, 0.09), steamMat);
    m.visible = false; group.add(m); return m;
  });
  let stoveOn = false; let heat = 0;
  addInteractable('stove', 'Light the stove', -2, F, -1.85, 0.95, 0, () => {
    stoveOn = !stoveOn;
    hear('stove', { on: stoveOn }); sound?.stove(stoveOn);
    interactables.find((i) => i.id === 'stove').label = stoveOn ? 'Damp the stove' : 'Light the stove';
  });
  tickers.push((dt, t) => {
    heat = THREE.MathUtils.clamp(heat + (stoveOn ? dt / 2 : -dt), 0, 1);
    fireMat.map = stoveOn ? flames[Math.floor(t * 7) % 3] : coldFire;
    fireMat.opacity = stoveOn ? 1.9 + Math.floor(t * 7) % 3 * 0.2 : 1;
    stoveLight.intensity = stoveOn ? 2.6 + Math.floor(t * 7) % 3 * 0.4 : 0;
    kettle.rotation.z = heat === 1 ? Math.sin(t * 38) * 0.03 : 0;
    steam.forEach((m, i) => {
      const k = (t * 0.55 + i / 4) % 1;
      m.visible = heat === 1;
      m.position.set(-1.97 + Math.sin(k * 7 + i) * 0.05 + k * 0.08, F + 1.12 + k * 0.75, -2.6);
      m.scale.setScalar(0.5 + Math.sin(k * Math.PI) * 0.9);
    });
  });

  // Log basket and broom
  g.box('pine', -1.36, F, -2.88, 0.42, 0.28, 0.44); g.box('oak', -1.38, F + 0.24, -2.9, 0.46, 0.06, 0.48);
  [[-1.26, 0.3, 0], [-1.13, 0.31, 0.05], [-1.2, 0.41, -0.03]].forEach(([x, y, z]) => {
    g.cyl('oak', x, F + y - 0.15, -2.66 + z, 0.065, 0.46, { sides: 7, rx: HALF }); g.cyl('ash', x, F + y + 0.07, -2.42 + z, 0.045, 0.012, { sides: 7, rx: HALF });
  });
  solid(-1.4, -2.95, -0.7, -2.38, 0.7);
  g.box('ash', -0.87, F + 0.25, -2.84, 0.04, 1.25, 0.04, { rx: -0.08 }); g.box('mustard', -0.96, F, -2.86, 0.22, 0.28, 0.1); g.box('coral', -0.95, F + 0.24, -2.865, 0.2, 0.04, 0.11);

  // ---- reading corner
  g.at(-4, F, -0.83, HALF, () => bookcase(g, 1.3, 1.6, 0.36, 4, 'oak', 2));
  solid(-4, -2.17, -3.6, -0.79, 1.65);
  g.cyl('brick', -3.8, F + 1.67, -1.08, 0.09, 0.14, { top: 0.12, sides: 8 }); fern(g, -3.8, F + 1.85, -1.08, 0.3, 0.3);
  g.box('mustard', -3.92, F + 1.67, -1.95, 0.24, 0.05, 0.3); g.box('clothCream', -3.88, F + 1.72, -1.90, 0.16, 0.2, 0.2); g.box('mustard', -3.9, F + 1.92, -1.92, 0.2, 0.04, 0.24); // little clock case
  g.quad(picture(pixelTexture(4, 4, (px) => { px(0, 0, P.white, 4, 4); px(1, 0, P.ink, 1, 3); px(1, 2, P.ink, 2); })), -3.715, F + 1.82, -1.80, 0.18, 0.18, { ry: HALF });

  // Patched armchair, faces +x
  g.at(-3.22, F, 0.45, HALF, () => {
    for (const x of [-0.42, 0.34]) for (const z of [-0.4, 0.34]) g.box('dark', x, 0, z, 0.08, 0.1, 0.08);
    g.box('clothSea', -0.46, 0.1, -0.44, 0.92, 0.26, 0.86);
    g.box('clothSea', -0.44, 0.3, -0.46, 0.88, 0.8, 0.24, { rx: -0.1 }); g.box('clothSeaLight', -0.38, 1.03, -0.5, 0.76, 0.08, 0.22, { rx: -0.1 });
    for (const x of [-0.5, 0.28]) {
      g.box('clothSea', x, 0.1, -0.4, 0.22, 0.5, 0.82); g.cyl('clothSeaLight', x + 0.11, 0.2, 0.01, 0.13, 0.84, { sides: 8, rx: HALF });
      g.cyl('mustard', x + 0.11, 0.6, 0.43, 0.05, 0.02, { sides: 6, rx: HALF });
    }
    g.box('clothMustard', -0.27, 0.36, -0.18, 0.54, 0.15, 0.6);
    g.box('clothCoral', -0.24, 0.5, -0.2, 0.36, 0.34, 0.13, { rx: -0.3, rz: 0.12 });
    const p1 = picture(patchTexture(P.coral, P.cream, P.mustardLight)); const p2 = picture(patchTexture(P.cream, P.plum, P.coralDark)); const p3 = picture(patchTexture(P.plum, P.lilac, P.cream));
    g.quad(p1, 0.511, 0.36, 0.12, 0.3, 0.3, { ry: HALF }); g.quad(p2, 0.18, 0.86, -0.275, 0.26, 0.26, { rx: -0.1, rz: 0.12 });
    g.quad(p3, -0.511, 0.34, -0.05, 0.28, 0.28, { ry: -HALF }); g.quad(p2, 0.1, 0.2, 0.425, 0.24, 0.2);
    g.quad(p1, -0.16, 0.7, -0.5, 0.32, 0.32, { ry: Math.PI, rx: 0.1 }); g.quad(p3, 0.2, 0.42, -0.475, 0.26, 0.26, { ry: Math.PI, rx: 0.1 });
    g.box('clothCream', -0.5, 0.67, -0.12, 0.26, 0.03, 0.4); g.box('clothCream', -0.525, 0.4, -0.12, 0.03, 0.29, 0.4); g.box('clothPlum', -0.53, 0.46, -0.12, 0.03, 0.06, 0.4);
  });
  solid(-3.72, -0.06, -2.75, 0.97, 1.0);
  // Footstool with a book left open on it
  g.cyl('clothPlum', -2.1, F + 0.1, 0.5, 0.25, 0.22, { sides: 10 }); g.cyl('mustard', -2.1, F + 0.17, 0.5, 0.26, 0.04, { sides: 10 });
  for (const [x, z] of [[-0.14, -0.14], [0.1, -0.14], [-0.14, 0.1], [0.1, 0.1]]) g.box('dark', -2.1 + x, F, 0.5 + z, 0.05, 0.1, 0.05);
  g.box('white', -2.24, F + 0.33, 0.4, 0.15, 0.03, 0.2, { rz: 0.12 }); g.box('white', -2.09, F + 0.33, 0.4, 0.15, 0.03, 0.2, { rz: -0.12 }); g.box('coral', -2.1, F + 0.35, 0.42, 0.02, 0.02, 0.24);
  solid(-2.35, 0.25, -1.85, 0.75, 0.7);

  // Standing lamp and side table
  g.cyl('iron', -3.68, F, 1.35, 0.17, 0.05); g.cyl('mustard', -3.68, F + 0.05, 1.35, 0.028, 1.35, { sides: 6 });
  g.cyl('oak', -3.3, F + 0.46, 1.62, 0.24, 0.05); g.cyl('oak', -3.3, F, 1.62, 0.045, 0.46, { sides: 6 }); g.cyl('oak', -3.3, F, 1.62, 0.15, 0.04, { sides: 8 });
  g.cyl('mint', -3.38, F + 0.51, 1.56, 0.055, 0.1, { sides: 8 }); bookStack(g, -3.2, F + 0.51, 1.66, 3, 2);
  solid(-3.88, 1.18, -3.06, 1.86, 1.4);
  const shadeMat = toon({ color: P.mustardLight, emissive: P.glow, emissiveIntensity: 0, ...shine() });
  const shade = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.29, 0.32, 10), shadeMat);
  shade.position.set(-3.68, F + 1.5, 1.35); group.add(shade);
  g.cyl('coral', -3.68, F + 1.33, 1.35, 0.295, 0.03); g.cyl('coral', -3.68, F + 1.645, 1.35, 0.16, 0.03);
  const lampLight = light(P.mustardLight, -3.1, F + 1.35, 1.35, 4);
  let lampOn = false;
  const setLamp = (on) => { lampOn = on; shadeMat.emissiveIntensity = on ? 0.85 : 0; shadeMat.opacity = on ? 1.7 : 1; lampLight.intensity = on ? 1.5 : 0; };
  addInteractable('lamp', 'Switch the lamp', -2.75, F, 1.4, 0.75, 0, () => { setLamp(!lampOn); hear('lamp', { on: lampOn }); });
  setLamp(true);

  // Tall plant in the corner
  g.cyl('brick', -3.62, F, 2.62, 0.2, 0.34, { top: 0.25, sides: 8 }); g.cyl('coral', -3.62, F + 0.28, 2.62, 0.27, 0.07, { sides: 8 }); g.cyl('dark', -3.62, F + 0.34, 2.62, 0.2, 0.03, { sides: 8 });
  g.box('leafDark', -3.65, F + 0.34, 2.59, 0.05, 0.6, 0.05); fern(g, -3.62, F + 0.62, 2.62, 0.4, 0); fern(g, -3.62, F + 0.95, 2.62, 0.32, 0.5);
  solid(-3.9, 2.34, -3.34, 2.9, 1.1);

  // Low bookcase under the front wall: back is at z = 3, books face the room
  g.at(-1.5, F, 2.99, Math.PI, () => bookcase(g, 1.7, 0.92, 0.36, 2, 'pine', 5));
  solid(-3.24, 2.59, -1.46, 3, 1.3);
  bookStack(g, -2.05, F + 0.99, 2.8, 1, 3); g.cyl('copper', -2.05, F + 1.185, 2.8, 0.05, 0.08, { sides: 8 });
  g.cyl('mint', -1.68, F + 0.99, 2.8, 0.08, 0.13, { top: 0.1, sides: 8 }); fern(g, -1.68, F + 1.16, 2.8, 0.2, 0.2);
  // Globe
  g.cyl('oak', -2.75, F + 0.99, 2.78, 0.14, 0.05); g.cyl('mustard', -2.75, F + 1.04, 2.78, 0.025, 0.1, { sides: 6 });
  g.geo('mustard', new THREE.TorusGeometry(0.235, 0.018, 4, 14, Math.PI), -2.75, F + 1.35, 2.78, { rz: -HALF - 0.4 });
  const globe = new THREE.Mesh(new THREE.SphereGeometry(0.2, 12, 8), picture(pixelTexture(24, 12, (px) => {
    px(0, 0, P.sea, 24, 12); px(0, 0, P.cream, 24, 1); px(0, 11, P.cream, 24, 1);
    px(2, 2, P.leafLight, 5, 3); px(3, 5, P.leafLight, 3, 2); px(4, 7, P.leaf, 2, 2); px(10, 3, P.mustardLight, 4, 4); px(11, 7, P.mustard, 2, 1);
    px(16, 2, P.leafLight, 6, 2); px(17, 4, P.leaf, 4, 2); px(19, 7, P.coralLight, 3, 2); px(8, 8, P.seaLight, 3); px(14, 6, P.seaLight, 2); px(22, 5, P.seaLight, 2);
  })));
  const globeTilt = new THREE.Group(); globeTilt.position.set(-2.75, F + 1.35, 2.78); globeTilt.rotation.z = -0.4; globeTilt.add(globe); group.add(globeTilt);
  let globeSpin = 0.15;
  addInteractable('globe', 'Spin the globe', -2.5, F, 2.25, 0.8, 0, () => { globeSpin = 14; hear('globe'); });
  tickers.push((dt) => {
    globeSpin += (0.15 - globeSpin) * Math.min(1, dt * 0.9);
    const notch = Math.floor(globe.rotation.y);
    globe.rotation.y += globeSpin * dt;
    if (globeSpin > 0.7 && Math.floor(globe.rotation.y) !== notch) hear('globeTick', { level: 0.35 + globeSpin / 22 });
  });

  // Umbrella pot beside the door
  g.cyl('teal', -1.08, F, 2.78, 0.13, 0.42, { top: 0.15, sides: 8 }); g.cyl('mint', -1.08, F + 0.3, 2.78, 0.155, 0.05, { sides: 8 });
  g.cyl('coral', -1.12, F + 0.1, 2.78, 0.05, 0.72, { top: 0.03, sides: 6, rz: 0.12 }); g.cyl('plum', -1.02, F + 0.1, 2.8, 0.05, 0.64, { top: 0.03, sides: 6, rz: -0.14 });
  g.box('ash', -1.2, F + 0.8, 2.76, 0.1, 0.04, 0.04); g.box('ash', -1.0, F + 0.73, 2.78, 0.09, 0.04, 0.04);
  solid(-1.26, 2.6, -0.9, 2.96, 0.9);

  // ---- map table
  const T = { x0: 0.5, z0: -0.1, x1: 2.3, z1: 1.0, y: F + 0.8 };
  g.box('pine', T.x0, T.y - 0.08, T.z0, 1.8, 0.08, 1.1);
  g.box('oak', T.x0 + 0.1, T.y - 0.18, T.z0 + 0.08, 1.6, 0.1, 0.05); g.box('oak', T.x0 + 0.1, T.y - 0.18, T.z1 - 0.13, 1.6, 0.1, 0.05);
  for (const x of [T.x0 + 0.2, T.x1 - 0.28]) {
    g.box('oak', x, F, T.z0 + 0.1, 0.08, 0.66, 0.08, { rx: 0.12 }); g.box('oak', x, F, T.z1 - 0.18, 0.08, 0.66, 0.08, { rx: -0.12 });
    g.box('oak', x, F + 0.25, T.z0 + 0.12, 0.07, 0.06, 0.86);
  }
  g.box('oak', T.x0 + 0.24, F + 0.26, 0.43, 1.34, 0.05, 0.06);
  solid(T.x0, T.z0, T.x1, T.z1, 1.0);
  const chart = makeChart();
  const cw = 1.4; const cd = 0.84; const ccx = 1.36; const ccz = 0.45;
  g.quad(picture(chart.texture), ccx, T.y + 0.012, ccz, cw, cd, { up: true });
  g.cyl('cream', ccx + cw / 2 + 0.02, T.y - 0.37, ccz, 0.035, cd, { sides: 6, rx: HALF });           // curled edge
  g.box('stone', 0.66, T.y + 0.01, 0.06, 0.12, 0.07, 0.1); g.box('coral', 0.67, T.y + 0.01, 0.76, 0.1, 0.09, 0.1); // paperweights
  g.cyl('ink', 2.2, T.y, 0.08, 0.05, 0.08, { sides: 8 }); g.cyl('cream', 2.2, T.y + 0.08, 0.08, 0.03, 0.02, { sides: 6 }); g.box('white', 2.2, T.y + 0.07, 0.08, 0.025, 0.26, 0.05, { rz: -0.35 });
  g.cyl('teal', 2.2, T.y, 0.85, 0.06, 0.12, { sides: 8 }); ['mustard', 'coral', 'plum'].forEach((m, i) => g.box(m, 2.17 + i * 0.025, T.y + 0.06, 0.82 + i * 0.02, 0.022, 0.2, 0.022, { rz: 0.2 - i * 0.2 }));
  g.box('mustard', 0.95, T.y + 0.02, 0.9, 0.5, 0.02, 0.05, { ry: 0.1 });
  g.cyl('cream', 0.57, T.y - 0.22, 0.42, 0.045, 0.62, { sides: 6, rx: HALF }); g.cyl('coral', 0.57, T.y + 0.06, 0.42, 0.05, 0.06, { sides: 6, rx: HALF });
  // Stools
  for (const [x, z, m] of [[1.0, -0.5, 'clothCoral'], [1.75, 1.35, 'clothMustard']]) {
    g.cyl('oak', x, F + 0.42, z, 0.2, 0.05); g.cyl(m, x, F + 0.47, z, 0.18, 0.06, { top: 0.15 });
    for (const [a, b] of [[-0.13, -0.13], [0.08, -0.13], [-0.13, 0.08], [0.08, 0.08]]) g.box('oak', x + a, F, z + b, 0.05, 0.42, 0.05);
    g.box('oak', x - 0.1, F + 0.18, z - 0.02, 0.2, 0.04, 0.04);
    solid(x - 0.2, z - 0.2, x + 0.2, z + 0.2, 0.7);
  }
  const pencil = moving('pencil', 1.9, T.y + 0.03, 0.62, (b) => { b.box('mustard', -0.02, 0.06, -0.02, 0.04, 0.22, 0.04); b.box('ink', -0.012, 0, -0.012, 0.024, 0.06, 0.024); b.box('coral', -0.02, 0.28, -0.02, 0.04, 0.04, 0.04); });
  const pencilRest = pencil.position.clone(); pencil.rotation.z = HALF * 0.93;
  let drawn = chart.stops[0]; let goal = drawn;
  // Constellations found in Star Charting. A new one lays the star sheet on the table.
  let figures = []; let starry = false;
  const showStars = () => { starry = true; goal = drawn = chart.stops[2]; chart.night(figures); interactables.find((i) => i.id === 'chart').label = 'Unroll a fresh chart'; };
  const setStars = (list, fresh) => { figures = list; if (list.length && (fresh || starry)) showStars(); };
  addInteractable('chart', 'Draw the chart', 1.45, F, 1.35, 1.0, 0, () => {
    if (goal > drawn) return;
    const next = !starry && chart.stops.find((s) => s > drawn);
    if (next) goal = next; else if (!starry && figures.length) { showStars(); hear('paper'); return; }
    else { starry = false; drawn = goal = chart.stops[0]; chart.reveal(drawn); hear('paper'); }  // unroll a fresh sheet
    const it = interactables.find((i) => i.id === 'chart');
    it.label = goal === chart.stops[2] && figures.length ? 'Unroll the star chart' : goal === chart.stops[2] ? 'Unroll a fresh chart' : goal === chart.stops[1] ? 'Plot a route' : 'Draw the chart';
  });
  tickers.push((dt, t) => {
    if (goal > drawn) {
      const stroke = Math.floor(drawn / 2);
      drawn = Math.min(goal, drawn + dt * 14);
      if (Math.floor(drawn / 2) !== stroke) hear('scratch');
      chart.reveal(Math.floor(drawn));
      const [x, y, , n = 1] = chart.ops[Math.min(Math.floor(drawn), chart.ops.length - 1)];
      pencil.position.set(ccx - cw / 2 + ((x + n) / chart.W) * cw, T.y + 0.03 + Math.abs(Math.sin(t * 22)) * 0.02, ccz - cd / 2 + ((y + 0.5) / chart.H) * cd);
      pencil.rotation.z = -0.35;
    } else { pencil.position.copy(pencilRest); pencil.rotation.z = HALF * 0.93; }
  });

  // ---- radio cabinet on the right wall, faces -x
  g.box('plum', 3.52, F + 0.08, 0.3, 0.48, 0.6, 1.1); g.box('ink', 3.56, F, 0.34, 0.42, 0.08, 1.02); g.box('ash', 3.48, F + 0.68, 0.26, 0.52, 0.06, 1.18);
  g.quad(picture(cabinetTexture(P.plum, P.plumDark, P.plumLight, 2)), 3.515, F + 0.38, 0.85, 1.1, 0.6, { ry: -HALF });
  solid(3.48, 0.26, 4, 1.44, 1.3);
  g.cyl('mint', 3.78, F + 0.74, 1.24, 0.07, 0.16, { top: 0.05, sides: 8 }); [['coral', -0.05, 0.2], ['mustard', 0.05, 0.25], ['coral', 0.01, 0.3]].forEach(([m, d, h]) => { g.box('leaf', 3.77 + d, F + 0.88, 1.23, 0.02, h - 0.1, 0.02); g.box(m, 3.74 + d, F + 0.78 + h, 1.2, 0.09, 0.08, 0.09); });
  g.box('clothCream', 3.55, F + 0.742, 0.42, 0.36, 0.012, 0.62);
  g.box('cream', 3.62, F + 0.74, 0.3, 0.12, 0.05, 0.09); g.box('coral', 3.8, F + 0.74, 0.29, 0.08, 0.07, 0.08);
  const radio = moving('radio', 3.75, F + 0.755, 0.76, (b) => {
    b.box('coral', -0.14, 0.03, -0.27, 0.28, 0.34, 0.54); b.box('brick', -0.15, 0, -0.25, 0.3, 0.04, 0.5);
    b.box('mustard', -0.02, 0.37, -0.2, 0.04, 0.06, 0.03); b.box('mustard', -0.02, 0.37, 0.17, 0.04, 0.06, 0.03); b.box('mustard', -0.025, 0.42, -0.2, 0.05, 0.03, 0.4);
    b.quad(picture(radioTexture()), -0.146, 0.2, 0, 0.54, 0.34, { ry: -HALF });
    b.box('stone', 0.08, 0.35, 0.2, 0.02, 0.5, 0.02, { rx: 0.35 });
  });
  const dialMat = new THREE.MeshBasicMaterial({ color: P.woodDark, ...shine(0) });
  const dial = new THREE.Mesh(new THREE.BoxGeometry(0.01, 0.07, 0.2), dialMat); dial.position.set(-0.15, 0.275, 0.13); radio.add(dial);
  const noteMats = [P.mustardLight, P.coralLight, P.mint].map((c) => new THREE.MeshBasicMaterial({ color: c }));
  const notes = noteMats.map((m, i) => {
    const n = new THREE.Group();
    const part = (x, y, w, h) => { const q = new THREE.Mesh(new THREE.BoxGeometry(w, h, w), m); q.position.set(0, y, x); n.add(q); };
    part(0, 0, 0.1, 0.08); part(0.045, 0.11, 0.03, 0.2); if (i !== 1) part(0.09, 0.19, 0.05, 0.05);
    n.visible = false; group.add(n); return n;
  });
  const tune = makeTune(sound ? sound.bus : ownBus()); let radioOn = false;
  addInteractable('radio', 'Play the radio', 3.15, F, 0.8, 0.8, 0, () => {
    radioOn = !radioOn;
    if (radioOn) tune.start(); else tune.stop();
    sound?.radio(radioOn);
    dialMat.color.set(radioOn ? P.glow : P.woodDark); dialMat.opacity = radioOn ? 2 : 1;
    interactables.find((i) => i.id === 'radio').label = radioOn ? 'Hush the radio' : 'Play the radio';
  });
  tickers.push((dt, t) => {
    const beat = radioOn ? Math.max(0, Math.sin(t * 13)) : 0;
    radio.scale.set(1, 1 + beat * 0.05, 1);
    notes.forEach((n, i) => {
      const k = (t * 0.45 + i / 3) % 1;
      n.visible = radioOn;
      n.position.set(3.55 - k * 0.35, F + 1.25 + k * 0.95, 0.76 + (i - 1) * 0.2 + Math.sin(k * 8 + i) * 0.08);
      n.scale.setScalar(k < 0.1 ? k * 10 : k > 0.85 ? (1 - k) / 0.15 : 1);
    });
  });

  // ---- by the door: spare wellies and a coat stand
  g.box('iron', 0.88, F, 2.56, 0.6, 0.04, 0.32); [[0.95, 'mustard'], [1.08, 'mustard'], [1.24, 'plum'], [1.37, 'plum']].forEach(([x, m]) => { g.box(m, x, F + 0.04, 2.6, 0.09, 0.09, 0.2); g.box(m, x, F + 0.1, 2.7, 0.09, 0.17, 0.11); });
  solid(0.86, 2.54, 1.5, 2.9, 0.7);
  g.at(2.1, F, 2.6, 0.5, () => {
    g.box('oak', -0.2, 0, -0.03, 0.4, 0.05, 0.06); g.box('oak', -0.03, 0, -0.2, 0.06, 0.05, 0.4); g.box('oak', -0.03, 0.05, -0.03, 0.06, 1.5, 0.06);
    g.box('oak', -0.18, 1.38, -0.02, 0.36, 0.04, 0.04); g.box('oak', -0.02, 1.44, -0.18, 0.04, 0.04, 0.36);
    g.box('clothPlum', 0.04, 0.62, -0.13, 0.12, 0.78, 0.26); g.box('mustard', 0.155, 0.85, -0.02, 0.015, 0.4, 0.04);
    g.box('clothMustard', -0.15, 0.75, -0.05, 0.07, 0.66, 0.1); g.box('clothCoral', -0.155, 0.85, -0.055, 0.08, 0.07, 0.11); g.box('clothCoral', -0.155, 1.05, -0.055, 0.08, 0.07, 0.11);
    g.cyl('ash', 0, 1.54, 0, 0.2, 0.03); g.cyl('ash', 0, 1.56, 0, 0.12, 0.1, { top: 0.1 }); g.cyl('coral', 0, 1.565, 0, 0.125, 0.03);
  });
  solid(1.88, 2.38, 2.32, 2.82, 1.5);

  // ---- rigging lines from wall to wall: thin, so they never hide the room. Hanging plants and the lamp over the table
  const beamY = 4.15;
  const line = toon({ color: P.woodLight, transparent: true }); // transparent only so that it casts no shadow: one this thin breaks into dashes
  for (const x of [1.4, 3.2]) {
    g.box(line, x - 0.025, beamY - 0.01, L.minZ, 0.05, 0.05, 6);
    for (const z of [L.minZ, L.maxZ - 0.09]) g.cyl('copper', x, beamY - 0.03, z + 0.045, 0.1, 0.09, { rx: HALF, sides: 8 });
  }
  const hanging = (x, z, y, pot, lengths) => moving('hanging plant', x, beamY, z, (b) => {
    const drop = beamY - y;
    for (const [dx, dz] of [[0.13, 0], [-0.07, 0.12], [-0.07, -0.12]]) b.box('ash', dx - 0.01, -drop + 0.1, dz - 0.01, 0.02, 0.45, 0.02, { rz: dx * 1.7, rx: -dz * 1.7 });
    b.box('ash', -0.012, -drop + 0.5, -0.012, 0.024, drop - 0.5, 0.024);
    b.cyl(pot, 0, -drop, 0, 0.12, 0.18, { top: 0.18, sides: 8 }); b.cyl('cream', 0, -drop + 0.12, 0, 0.185, 0.035, { sides: 8 });
    trailing(b, 0, -drop + 0.18, 0, 0.16, lengths);
  });
  const plants = [hanging(3.2, -1.05, 2.35, 'coral', [4, 6, 3, 5, 7]), hanging(3.2, 0.2, 2.75, 'teal', [6, 3, 5, 4, 3]), hanging(1.4, -1.35, 2.6, 'mustard', [3, 5, 4, 6, 3])];
  tickers.push((dt, t) => plants.forEach((p, i) => { p.rotation.x = Math.sin(t * 0.8 + i * 2) * 0.018; p.rotation.z = Math.cos(t * 0.65 + i) * 0.018; }));
  g.box('ink', 1.39, 2.55, 0.44, 0.02, beamY - 2.55, 0.02);
  g.cyl('teal', 1.4, 2.3, 0.45, 0.32, 0.22, { top: 0.08, sides: 10 }); g.cyl('mustard', 1.4, 2.52, 0.45, 0.06, 0.06, { sides: 8 }); g.cyl('glow', 1.4, 2.25, 0.45, 0.09, 0.08, { sides: 8 });
  g.cyl('glow', 1.4, 2.27, 0.45, 0.33, 0.035, { sides: 10 }); // lit rim, all that shows of the bulb from above
  const tableLight = light(P.glow, 1.4, 2.1, 0.45, 3.6); tableLight.intensity = 1.6;

  // ---- winch: brass wheel, rope drum, and a sandbag that rides up and down
  const W = { x: 3.2, y: F + 0.92, z: 2.0 };
  for (const z of [2.17, 2.74]) {
    g.box('oak', 2.78, F, z, 0.1, 1.12, 0.09, { rz: -0.3 }); g.box('oak', 3.52, F, z, 0.1, 1.12, 0.09, { rz: 0.3 });
    g.box('oak', 2.7, F, z, 1.0, 0.1, 0.09); g.box('iron', W.x - 0.1, W.y - 0.1, z - 0.01, 0.2, 0.2, 0.11);
  }
  g.box('oak', 2.72, F, 2.2, 0.09, 0.09, 0.6); g.box('oak', 3.6, F, 2.2, 0.09, 0.09, 0.6);
  solid(2.66, 1.9, 3.74, 2.9, 1.6);
  const wheel = moving('winch wheel', W.x, W.y, W.z, (b) => {
    b.geo('mustard', new THREE.TorusGeometry(0.44, 0.045, 5, 18)); b.geo('copper', new THREE.TorusGeometry(0.2, 0.025, 4, 12));
    for (let i = 0; i < 3; i++) b.box('mustard', -0.46, -0.025, -0.025, 0.92, 0.05, 0.05, { rz: (i * Math.PI) / 3 });
    b.cyl('copper', 0, -0.06, 0, 0.1, 0.12, { rx: HALF, sides: 8 }); b.cyl('oak', 0.44, -0.12, -0.12, 0.045, 0.24, { rx: HALF, sides: 6 }); b.cyl('coral', 0.44, -0.03, -0.2, 0.055, 0.06, { rx: HALF, sides: 6 });
  });
  const drumTex = pixelTexture(8, 8, (px) => { px(0, 0, P.sand, 8, 8); for (let x = 0; x < 8; x += 2) px(x, 0, P.woodLight, 1, 8); px(0, 1, P.wood, 8, 1); px(0, 5, P.cream, 8, 1); });
  const drum = moving('winch drum', W.x, W.y, 2.46, (b) => {
    b.cyl(picture(drumTex), 0, -0.22, 0, 0.19, 0.44, { rx: HALF }); b.cyl('copper', 0, -0.03, -0.24, 0.27, 0.05, { rx: HALF }); b.cyl('copper', 0, -0.02, 0.24, 0.27, 0.05, { rx: HALF });
    b.cyl('iron', 0, -0.42, 0, 0.05, 0.84, { rx: HALF, sides: 6 });
  });
  const ropeTex = pixelTexture(2, 4, (px) => { px(0, 0, P.sand, 2, 4); px(0, 0, P.wood); px(1, 2, P.wood); }, { repeat: true });
  const pulleyY = beamY - 0.14;
  const rope = (h) => { const m = new THREE.Mesh(new THREE.BoxGeometry(0.045, 1, 0.045), picture(ropeTex)); m.scale.y = h; group.add(m); return m; };
  const up1 = rope(pulleyY - W.y); up1.position.set(W.x + 0.19, (pulleyY + W.y) / 2, 2.46);
  g.box('ash', W.x + 0.17, pulleyY - 0.02, 1.62, 0.045, 0.045, 0.84);
  for (const z of [2.46, 1.62]) { g.cyl('copper', W.x + 0.19, pulleyY - 0.07, z, 0.11, 0.06, { rz: HALF, sides: 8 }); g.box('iron', W.x + 0.02, pulleyY - 0.05, z - 0.03, 0.14, 0.24, 0.06); }
  const fall = rope(1);
  const bag = moving('sandbag', W.x + 0.19, 0, 1.62, (b) => {
    b.cyl('clothMustard', 0, -0.44, 0, 0.17, 0.3, { top: 0.2, sides: 8 }); b.cyl('clothMustard', 0, -0.14, 0, 0.2, 0.12, { top: 0.06, sides: 8 });
    b.cyl('coral', 0, -0.05, 0, 0.075, 0.05, { sides: 8 }); b.cyl('clothMustard', 0, 0, 0, 0.05, 0.07, { top: 0.09, sides: 8 }); b.box('clothCoral', 0.13, -0.38, -0.08, 0.07, 0.15, 0.16);
  });
  ropeTex.repeat.set(1, 12);
  let hoist = 0; let hoistGoal = 0; let pawl = 0;
  addInteractable('winch', 'Turn the winch', 3.05, F, 1.55, 0.75, 0, () => {
    hoistGoal = hoistGoal ? 0 : 1; hear('winch');
    interactables.find((i) => i.id === 'winch').label = hoistGoal ? 'Let the winch down' : 'Turn the winch';
  });
  tickers.push((dt) => {
    const d = hoistGoal - hoist; if (d) hoist += Math.sign(d) * Math.min(Math.abs(d), dt / 3);
    const e = hoist * hoist * (3 - 2 * hoist);
    if (d) {
      const tooth = Math.floor(e * 24);                       // ratchet: eight clicks a turn
      if (tooth !== pawl) { pawl = tooth; hear('winchTick'); }
      if (hoist === hoistGoal) hear('winchStop');
    }
    wheel.rotation.z = drum.rotation.z = -e * Math.PI * 6;
    const y = 2.45 + e * 1.25;
    bag.position.y = y; fall.scale.y = pulleyY - y; fall.position.set(W.x + 0.19, (pulleyY + y) / 2, 1.62);
    ropeTex.offset.y = -e * 14;
  });

  // ================================================================ loft
  const LX = L.loft.maxX;
  const loft = new THREE.Group(); loft.name = 'loft'; loft.visible = false; group.add(loft);
  up.box('dark', L.minX, LOFT - 0.2, L.minZ, LX - L.minX, 0.195, 6);
  up.box('oak', LX - 0.06, LOFT - 0.26, S.maxZ, 0.1, 0.27, 5);
  for (let z = -2.4; z < 3; z += 0.9) up.box('oak', L.minX, LOFT - 0.32, z, LX - L.minX - 0.05, 0.13, 0.13);
  up.quad(picture(floorTexture(L.minX, L.minZ, LX, L.maxZ, [
    [-4, 0.85, -2.8, 3], [-4, -0.83, -3.35, 0.77], [-4, -3, -3.1, -2.45], [-2.75, 2.4, -2.3, 2.9], [-1.7, 2.35, -0.85, 2.9],
  ])), (L.minX + LX) / 2, LOFT, 0, LX - L.minX, 6, { up: true });
  walkables.push(box3(L.minX, LOFT - 0.2, L.minZ, LX, LOFT, L.maxZ));

  // Railing along the open edge. It starts where the stairs end, so the landing stays open.
  up.box('oak', LX - 0.07, LOFT, S.maxZ, 0.14, 1.12, 0.14); up.geo('copper', new THREE.IcosahedronGeometry(0.1, 1), LX, LOFT + 1.2, S.maxZ + 0.07);
  up.box('oak', LX - 0.06, LOFT, L.maxZ - 0.12, 0.12, 1.0, 0.12);
  up.box('oak', LX - 0.05, LOFT + 0.88, S.maxZ + 0.1, 0.1, 0.07, 4.8); up.box('oak', LX - 0.03, LOFT + 0.1, S.maxZ + 0.1, 0.06, 0.05, 4.8);
  for (let i = 0; i < 15; i++) up.box(i % 4 === 1 ? 'mustard' : 'ash', LX - 0.025, LOFT + 0.12, -1.6 + i * 0.3, 0.05, 0.78, 0.05);
  ['clothCoral', 'clothMustard', 'clothSeaLight', 'clothCream', 'clothPlum'].forEach((m, i) => {
    for (let k = 0; k < 2; k++) {
      const q = new THREE.CylinderGeometry(0.13, 0, 0.24, 3, 1); q.scale(1, 1, 0.12); q.rotateY(HALF);
      up.geo(m, q, LX + 0.07, LOFT + 0.72, -1.5 + (i + k * 5) * 0.45);
    }
  });
  colliders.push(box3(LX - 0.08, LOFT, S.maxZ + 0.005, LX + 0.08, LOFT + 1.25, L.maxZ));

  up.at(0, LOFT, 0, 0, () => {
    // Bed under a patchwork quilt
    up.box('oak', -3.96, 0, 2.86, 1.18, 0.95, 0.09); up.box('pine', -3.88, 0.3, 2.84, 1.02, 0.52, 0.03); up.box('mustard', -4.0, 0.93, 2.84, 1.26, 0.06, 0.13);
    up.box('oak', -3.96, 0, 0.84, 1.18, 0.55, 0.08); up.box('oak', -3.94, 0.14, 0.9, 1.14, 0.16, 1.98);
    up.box('clothCream', -3.92, 0.3, 0.92, 1.1, 0.16, 1.93);
    up.box('clothCoral', -3.965, 0.18, 0.92, 1.19, 0.33, 1.42); up.box('clothCream', -3.975, 0.2, 0.93, 1.21, 0.04, 1.4);
    up.quad(picture(quiltTexture()), -3.37, 0.517, 1.63, 1.17, 1.4, { up: true });
    up.box('clothSeaLight', -3.965, 0.49, 2.2, 1.19, 0.05, 0.16);
    up.box('white', -3.78, 0.46, 2.45, 0.8, 0.15, 0.34, { rx: 0.18 }); up.box('clothMustard', -3.52, 0.58, 2.38, 0.34, 0.1, 0.26, { rx: 0.3, ry: 0.2 });
    // Night crate with a lantern
    up.box('pine', -2.7, 0, 2.45, 0.42, 0.42, 0.42); up.box('oak', -2.72, 0.06, 2.43, 0.46, 0.06, 0.46); up.box('oak', -2.72, 0.32, 2.43, 0.46, 0.06, 0.46);
    bookStack(up, -2.55, 0.42, 2.78, 4, 2);

    // Desk under the round window
    up.at(0, 0, 0.42, 0, () => {
      up.box('pine', -4, 0.68, -1.25, 0.68, 0.07, 1.6); up.box('teal', -3.98, 0.1, -1.2, 0.6, 0.58, 0.46);
      up.quad(picture(cabinetTexture(P.sea, P.seaDark, P.seaLight, 1)), -3.374, 0.39, -0.97, 0.46, 0.58, { ry: HALF });
      up.box('oak', -3.45, 0, 0.24, 0.07, 0.68, 0.07); up.box('oak', -3.96, 0, 0.24, 0.07, 0.68, 0.07);
      up.box('white', -3.72, 0.755, -0.55, 0.3, 0.012, 0.36, { ry: 0.15 }); up.box('mint', -3.66, 0.765, -0.42, 0.26, 0.012, 0.3, { ry: -0.25 }); up.box('coral', -3.6, 0.777, -0.32, 0.03, 0.02, 0.2, { ry: 0.5 });
      up.cyl('mustard', -3.82, 0.75, 0.2, 0.06, 0.12, { sides: 8 }); ['coral', 'plum', 'teal'].forEach((m, i) => up.box(m, -3.85 + i * 0.03, 0.82, 0.18 + i * 0.015, 0.022, 0.17, 0.022, { rz: 0.2 - i * 0.2 }));
      bookRow(up, -3.96, 0.75, -1.22, 0.3, 1, 0.26);
      // Chair, pulled in
      up.box('oak', -3.28, 0.36, -0.62, 0.38, 0.05, 0.38); up.box('clothCoral', -3.26, 0.41, -0.6, 0.34, 0.05, 0.34);
      for (const [x, z] of [[-3.27, -0.61], [-2.96, -0.61], [-3.27, -0.29], [-2.96, -0.29]]) up.box('oak', x, 0, z, 0.05, 0.36, 0.05);
      up.box('oak', -2.95, 0.36, -0.61, 0.05, 0.5, 0.05); up.box('oak', -2.95, 0.36, -0.3, 0.05, 0.5, 0.05); up.box('oak', -2.95, 0.68, -0.61, 0.05, 0.14, 0.36);
    });

    // Dresser with a toy airship
    up.box('mustard', -3.98, 0.06, -2.98, 0.86, 0.72, 0.5); up.box('ash', -4, 0.78, -3, 0.92, 0.06, 0.56); up.box('dark', -3.94, 0, -2.94, 0.78, 0.06, 0.4);
    for (let i = 0; i < 3; i++) { up.box('ash', -3.92, 0.11 + i * 0.22, -2.485, 0.74, 0.18, 0.02); up.box('coral', -3.77, 0.18 + i * 0.22, -2.47, 0.06, 0.05, 0.03); up.box('coral', -3.39, 0.18 + i * 0.22, -2.47, 0.06, 0.05, 0.03); }
    up.geo('cream', new THREE.SphereGeometry(0.15, 10, 6), -3.58, 1.13, -2.74, { s: [1.7, 1, 1] }); up.geo('coral', new THREE.CylinderGeometry(0.155, 0.155, 0.07, 10), -3.58, 1.13, -2.74, { rz: HALF }); up.box('teal', -3.68, 0.9, -2.78, 0.2, 0.07, 0.09); up.box('coral', -3.86, 1.08, -2.75, 0.08, 0.16, 0.02);
    up.box('ash', -3.6, 0.84, -2.76, 0.04, 0.07, 0.04);

    // Toy chest and cushions at the front
    up.box('plum', -1.62, 0, 2.42, 0.72, 0.36, 0.46); up.box('clothPlum', -1.65, 0.36, 2.4, 0.78, 0.1, 0.5); up.box('mustard', -1.32, 0.26, 2.4, 0.12, 0.14, 0.03);
    up.box('mustard', -1.55, 0, 2.41, 0.05, 0.47, 0.49); up.box('mustard', -1.02, 0, 2.41, 0.05, 0.47, 0.49);
    up.box('clothSeaLight', -1.45, 0.46, 2.52, 0.42, 0.12, 0.3, { ry: 0.2 });
    up.quad(picture(smallRugTexture()), -2, 0.015, 0.75, 1.75, 1.13, { up: true, rz: HALF });
    up.box('white', -2.3, 0.02, -0.2, 0.2, 0.012, 0.26, { ry: 0.5 }); up.box('mint', -1.95, 0.02, -0.38, 0.2, 0.012, 0.26, { ry: -0.3 }); up.box('white', -2.05, 0.025, 1.0, 0.18, 0.012, 0.24, { ry: 0.9 });
    // Slim pole the gliders hang from
    up.box('oak', -2.265, 1.62, L.minZ, 0.07, 0.07, 6);
  });
  solid(-4, 0.84, -2.76, 3, 0.8, LOFT);
  solid(-2.74, 2.4, -2.26, 3, 0.8, LOFT);
  solid(-4, -0.85, -2.88, 0.79, 0.9, LOFT);
  solid(-4, -3, -3.06, -2.44, 1.1, LOFT);
  solid(-1.68, 2.36, -0.82, 3, 0.7, LOFT);

  // Lantern by the bed
  up.box('iron', -2.6, LOFT + 0.42, 2.5, 0.2, 0.04, 0.2); up.box('iron', -2.61, LOFT + 0.67, 2.49, 0.22, 0.04, 0.22); up.box('copper', -2.56, LOFT + 0.71, 2.54, 0.12, 0.06, 0.12); up.box('iron', -2.51, LOFT + 0.77, 2.55, 0.02, 0.08, 0.1);
  for (const [x, z] of [[-2.6, 2.5], [-2.425, 2.5], [-2.6, 2.675], [-2.425, 2.675]]) up.box('iron', x, LOFT + 0.46, z, 0.025, 0.21, 0.025);
  const lanternMat = new THREE.MeshBasicMaterial({ color: P.glow, ...shine(1.2) });
  const lantern = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.19, 0.13), lanternMat); lantern.position.set(-2.5, LOFT + 0.56, 2.6); loft.add(lantern);
  const loftLight = light(P.glow, -2.45, LOFT + 0.95, 2.1, 4.2);
  let lanternOn = true; let level = 0;
  const setLantern = () => { lanternMat.color.set(lanternOn ? P.glow : P.stone); lanternMat.opacity = lanternOn ? 2.2 : 1; loftLight.intensity = lanternOn && level ? 1.6 : 0; };
  addInteractable('lantern', 'Dim the lantern', -2.35, LOFT, 2.0, 0.85, 1, () => {
    lanternOn = !lanternOn; setLantern(); hear('lantern', { on: lanternOn });
    interactables.find((i) => i.id === 'lantern').label = lanternOn ? 'Dim the lantern' : 'Wake the lantern';
  });

  loft.add(up.build('loft fittings'));

  // Paper gliders on strings. The first one can be let go.
  const darts = [[-1.72, 0.45, 0.42, 2.2], [-3.2, 1.7, 0.52, 0.6], [-3.1, -0.75, 0.3, -1.0], [-2.85, -1.75, 0.34, 2.9], [-1.55, 1.75, 0.3, 4.0]].map(([x, z, drop, turn], i) => {
    const topY = LOFT + 1.6;
    if (Math.abs(x + 2.23) > 0.1) { // arm reaching out from the beam
      const s = new THREE.Mesh(new THREE.BoxGeometry(Math.abs(x + 2.23) + 0.04, 0.035, 0.035), M.oak);
      s.position.set((x - 2.23) / 2, topY + 0.05, z); loft.add(s);
    }
    const string = new THREE.Mesh(new THREE.BoxGeometry(0.014, drop, 0.014), M.cream); string.position.set(x, topY + 0.04 - drop / 2, z); loft.add(string);
    const b = new Batch(M); gliderGeometry(b, i % 2 === 0);
    const dart = b.build('glider'); dart.position.set(x, topY + 0.02 - drop, z); dart.rotation.y = turn; dart.userData.turn = turn; dart.scale.setScalar(i ? 0.95 : 1.15); loft.add(dart);
    return dart;
  });
  const hero = darts[0]; const home = hero.position.clone();
  const at = (x, y, z) => new THREE.Vector3(x, y, z);
  // Out over the railing, one loop-the-loop above the map table, round the winch corner and home.
  const circle = []; const LOOP = { x: 1.0, y: 5.35, r: 0.62 };
  for (let i = 0; i <= 8; i++) { const a = -HALF + (i / 8) * Math.PI * 2; circle.push(at(LOOP.x + Math.cos(a) * LOOP.r, LOOP.y + Math.sin(a) * LOOP.r, -0.5 - i * 0.07)); }
  const flight = new THREE.CatmullRomCurve3([home.clone(), at(-1.2, 4.75, -0.1), at(0.1, 4.75, -0.45), ...circle, at(2.4, 4.8, -0.9), at(3.3, 4.85, 0.1), at(2.9, 4.8, 1.6), at(1.0, 4.85, 2.1), at(-0.9, 4.8, 1.5), home.clone()], false, 'centripetal');
  flight.arcLengthDivisions = 400;
  let flying = -1; const ahead = new THREE.Vector3(); const nose = new THREE.Vector3(); const basis = new THREE.Matrix4(); const upv = new THREE.Vector3(); const side = new THREE.Vector3();
  addInteractable('glider', 'Fly the glider', -1.5, LOFT, 0.45, 0.85, 1, () => { if (flying < 0) { flying = 0; upv.set(0, 1, 0); hear('gliderAway'); } });
  tickers.push((dt, t) => {
    darts.forEach((d, i) => {
      if (i === 0 && flying >= 0) return;
      d.rotation.set(0, d.userData.turn + Math.sin(t * 0.5 + i * 1.7) * 0.35, Math.sin(t * 1.1 + i) * 0.08);
    });
    if (flying < 0) return;
    flying += dt / 5.5;
    if (flying >= 1) { flying = -1; hero.position.copy(home); sound?.glider(0, 0); hear('gliderHome'); return; }
    flight.getPointAt(flying, hero.position);
    flight.getTangentAt(flying, nose);
    // Air over the wings: fades in and out, and lifts in the dive of the loop.
    sound?.glider(Math.min(1, flying * 8, (1 - flying) * 7) * (0.6 + 0.4 * Math.abs(nose.y)), -nose.y);
    // Carry the up vector along the path so the loop flips the dart over, then ease it level again.
    if (Math.abs(nose.y) < 0.35 && upv.y > 0) upv.lerp(ahead.set(0, 1, 0), Math.min(1, dt * 4));
    upv.addScaledVector(nose, -upv.dot(nose)).normalize();
    side.crossVectors(upv, nose).normalize();
    hero.quaternion.setFromRotationMatrix(basis.makeBasis(side, upv, nose));
  });

  group.add(g.build('ground floor'));

  return {
    group, colliders, walkables, interactables, setStars,
    update(dt, t) { for (const tick of tickers) tick(dt, t); },
    setLevel(next) { level = next ? 1 : 0; loft.visible = level === 1; setLantern(); },
  };
}
