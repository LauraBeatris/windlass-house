// Shared contract: see PLAN.md. Import from here; do not edit from a module session.
import * as THREE from 'three';

export const TEXELS = 16; // per world unit

export const L = {
  minX: -4, maxX: 4, minZ: -3, maxZ: 3,
  floorY: 0.25, wallTop: 5, wallT: 0.2, roofTop: 7.5,
  loft: { y: 3.25, minX: -4, maxX: -0.7 },
  stairs: { steps: 12, rise: 0.25, run: 0.3, bottomX: 2.9, topX: -0.7, minZ: -3, maxZ: -2 },
  door: { minX: -0.6, maxX: 0.6, height: 2.1, z: 3 },
  tower: { x: 5.7, z: -1.5, r: 1.5 },
  islandRadius: 9,
  spawn: { x: 1.5, y: 0, z: 6.5 },
  kid: { radius: 0.25, height: 1.25, stepUp: 0.35 },
};

export const PAL = {
  ink: '#2b1f33', plumDark: '#4a2f4f', plum: '#74476b', plumLight: '#a56d8c',
  seaDark: '#2c5a5c', sea: '#4a8a7f', seaLight: '#7fb8a0', mint: '#c9ecd6',
  coralDark: '#a8403f', coral: '#e0685a', coralLight: '#f7a383',
  mustardDark: '#a86b2a', mustard: '#dda03c', mustardLight: '#f6d07a', cream: '#fbeecb',
  woodDark: '#4b3029', wood: '#80543c', woodLight: '#b98357', sand: '#dfb988',
  leafDark: '#33532f', leaf: '#5b8a3c', leafLight: '#9bbf57',
  stoneDark: '#4c4a5c', stone: '#7d7c8c', stoneLight: '#b4b4bd',
  skinDark: '#8d5238', skin: '#bd7a51', glow: '#ffe9a0',
  copper: '#c77b4a', verdigris: '#6fb0a0', lilac: '#c3bdf0', white: '#fffaf0',
};

// Paints a w x h texel canvas. draw(px, w, h), where px(x, y, colour, width = 1, height = 1).
export function pixelTexture(w, h, draw, { repeat = false } = {}) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d');
  draw((x, y, col, pw = 1, ph = 1) => { g.fillStyle = col; g.fillRect(x, y, pw, ph); }, w, h);
  const t = new THREE.CanvasTexture(c);
  t.magFilter = t.minFilter = THREE.NearestFilter;
  t.generateMipmaps = false;
  t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

let ramp;
// Three-step toon material; pass a palette colour and/or a pixelTexture map.
export function toon({ color = '#ffffff', map = null, ...rest } = {}) {
  if (!ramp) {
    ramp = new THREE.DataTexture(new Uint8Array([120, 190, 255]), 3, 1, THREE.RedFormat);
    ramp.magFilter = ramp.minFilter = THREE.NearestFilter;
    ramp.needsUpdate = true;
  }
  return new THREE.MeshToonMaterial({ color, map, gradientMap: ramp, ...rest });
}

// Makes a material shine: spread this into it. Alpha above 1 is read by render.js, which spreads that much
// extra light into the pixels around. Set `opacity` to 1 to switch it off.
export const shine = (k = 0.5) => ({ transparent: true, blending: THREE.NoBlending, opacity: 1 + k });

// Box mesh by min corner and size, in world units.
export function box(x, y, z, w, h, d, material) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
  m.position.set(x + w / 2, y + h / 2, z + d / 2);
  return m;
}

export const box3 = (x0, y0, z0, x1, y1, z1) =>
  new THREE.Box3(new THREE.Vector3(x0, y0, z0), new THREE.Vector3(x1, y1, z1));
