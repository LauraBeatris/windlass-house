// Dithered mint-to-lilac sky, drifting pixel clouds and a few hazy far-off islets.
// Everything here is placed in camera space, so it looks right from all four angles. The clouds bob
// against the still island, which is what makes the island itself seem to float up and down.
import * as THREE from 'three';
import { PAL, pixelTexture } from './shared.js';

// Top to bottom.
const BANDS = ['#a9a4e2', '#b6b0ea', PAL.lilac, '#cfcdf2', '#d6dcf0', '#d3e6e6', PAL.mint, '#bfe6d2', '#aedcc9'];

const spriteFrag = /* glsl */`
  uniform sampler2D map;
  varying vec2 vUv;
  void main() {
    vec4 c = texture2D(map, vUv);
    if (c.a < 0.5) discard;
    gl_FragColor = vec4(c.rgb, 0.0); // alpha 0 = the outline pass leaves it alone
  }`;
const spriteVert = /* glsl */`
  varying vec2 vUv;
  void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;

// Puffs are [x, y, r]; later ones sit in front. Lit from the upper left, flat underneath.
function cloudTexture(w, h, puffs, tones, base = h - 1) {
  return pixelTexture(w, h, (px) => {
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      if (y > base) continue;
      let hit = null;
      for (const p of puffs) if ((x - p[0]) ** 2 + ((y - p[1]) * 1.12) ** 2 <= p[2] ** 2) hit = p;
      if (!hit) continue;
      let k = ((x - hit[0]) * 0.45 + (y - hit[1]) * 0.95) / hit[2];
      k += Math.max(0, (y - base * 0.62) / base) * 1.5;
      k += ((x + y) & 1) * 0.14;
      px(x, y, tones[k < -0.42 ? 0 : k < 0.22 ? 1 : k < 0.72 ? 2 : 3]);
    }
  });
}

const DAY = [PAL.white, '#f1f1fb', '#dcdcf5', '#c6c5ee'];
const HAZE = ['#eef3f6', '#e0e5f4', '#d3d7f1', '#c9cbee'];
const MINTY = [PAL.white, '#eafaf1', '#d2efe2', '#b9dfd6'];

const SHAPES = {
  long: [112, 34, [[14, 27, 9], [98, 28, 9], [30, 22, 12], [84, 23, 12], [48, 16, 15], [66, 18, 14], [40, 26, 11], [74, 27, 10], [57, 25, 11]]],
  tall: [70, 44, [[12, 36, 9], [58, 36, 10], [24, 27, 13], [47, 26, 14], [35, 15, 14], [36, 32, 14], [20, 36, 9], [51, 37, 9]]],
  wisp: [58, 16, [[10, 12, 6], [22, 9, 8], [35, 10, 8], [47, 12, 6], [29, 12, 6]]],
  puff: [36, 24, [[8, 17, 7], [27, 17, 8], [17, 11, 10], [19, 18, 8]]],
  bank: [190, 52, [[16, 40, 14], [174, 40, 14], [40, 30, 19], [150, 31, 20], [72, 21, 20], [118, 20, 19], [96, 26, 20], [56, 40, 17], [134, 40, 17], [86, 42, 16], [108, 43, 15], [28, 45, 12], [162, 45, 12]]],
};

function isletTexture(seed) {
  const top = '#b4d6c9', topL = '#c6e4d2', rock = '#b7b5dd', rockD = '#a6a2d4', tree = '#9fc6bd', wall = '#e6dff0', roof = '#c8a9cf';
  return pixelTexture(46, 40, (px) => {
    const half = seed ? [15, 16, 14, 12, 9, 8, 5, 4, 2, 1] : [19, 20, 18, 15, 13, 9, 8, 5, 3, 2, 1];
    half.forEach((r, i) => {
      px(23 - r, 18 + i * 2, i === 0 ? top : i === 1 ? rock : rock, r * 2, 2);
      if (i > 0) px(23 + Math.floor(r * 0.2), 18 + i * 2, rockD, Math.ceil(r * 0.8), 2);
    });
    px(23 - half[0], 17, topL, half[0] * 2 - 3, 1);
    if (seed) {
      px(19, 6, tree, 9, 8); px(17, 8, tree, 13, 5); px(20, 5, top, 5, 2); px(23, 14, rockD, 2, 4);
      px(33, 13, tree, 4, 4); px(12, 15, tree, 3, 2);
    } else {
      px(12, 10, wall, 8, 8); px(17, 10, '#d3cae8', 3, 8); px(11, 7, roof, 10, 3); px(13, 5, roof, 6, 2); px(14, 13, rockD, 2, 5);
      px(28, 11, tree, 8, 5); px(30, 8, tree, 4, 4); px(31, 16, rockD, 2, 2); px(37, 15, tree, 3, 2);
    }
  });
}

export function createSky(view) {
  const group = new THREE.Group();

  const cols = BANDS.map((c) => new THREE.Color(c));
  const backdrop = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
    depthTest: false, depthWrite: false,
    uniforms: { uCols: { value: cols }, uH: { value: 360 } },
    vertexShader: 'void main() { gl_Position = vec4(position.xy, 1.0, 1.0); }',
    fragmentShader: /* glsl */`
      uniform vec3 uCols[${BANDS.length}];
      uniform float uH;
      float bayer(ivec2 p) {
        int x = p.x & 3, y = p.y & 3;
        int m[16] = int[16](0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5);
        return (float(m[y * 4 + x]) + 0.5) / 16.0;
      }
      void main() {
        float k = clamp(1.0 - gl_FragCoord.y / uH, 0.0, 1.0) * ${(BANDS.length - 1).toFixed(1)};
        // Hold each colour flat for a while, then dither quickly to the next one.
        float f = clamp((fract(k) - 0.3) / 0.4, 0.0, 1.0);
        int i = int(floor(k)) + (f > bayer(ivec2(gl_FragCoord.xy)) ? 1 : 0);
        gl_FragColor = vec4(uCols[clamp(i, 0, ${BANDS.length - 1})], 0.0);
      }`,
  }));
  backdrop.frustumCulled = false;
  backdrop.renderOrder = -10;
  group.add(backdrop);

  const camSpace = new THREE.Group();
  group.add(camSpace);
  const plane = new THREE.PlaneGeometry(1, 1);
  const mats = new Map();
  const matFor = (key, make) => {
    if (!mats.has(key)) {
      mats.set(key, new THREE.ShaderMaterial({ uniforms: { map: { value: make() } }, vertexShader: spriteVert, fragmentShader: spriteFrag }));
    }
    return mats.get(key);
  };
  const cloudMat = (shape, tones) => matFor(shape + tones[3], () => cloudTexture(...SHAPES[shape], tones));

  const sprites = [];
  const add = (material, w, h, opts) => {
    const mesh = new THREE.Mesh(plane, material);
    mesh.frustumCulled = false;
    mesh.castShadow = mesh.receiveShadow = false;
    camSpace.add(mesh);
    sprites.push({ mesh, w, h, ...opts });
  };
  const cloud = (shape, tones, opts) => add(cloudMat(shape, tones), SHAPES[shape][0], SHAPES[shape][1], opts);

  // Far layer: pinned to the screen, one texel = one pixel at every zoom. x and y are 0..1 of the view.
  cloud('wisp', HAZE, { far: 1, x: 0.10, y: 0.90, v: 2.0, z: 116 });
  cloud('long', HAZE, { far: 1, x: 0.24, y: 0.74, v: 2.6, z: 115 });
  cloud('puff', HAZE, { far: 1, x: 0.42, y: 0.94, v: 2.2, z: 116 });
  cloud('tall', HAZE, { far: 1, x: 0.80, y: 0.80, v: 2.8, z: 115 });
  cloud('wisp', HAZE, { far: 1, x: 0.62, y: 0.62, v: 1.8, z: 116 });
  cloud('wisp', HAZE, { far: 1, x: 0.93, y: 0.52, v: 2.1, z: 116 });
  cloud('long', DAY, { far: 1, x: 0.04, y: 0.50, v: 4.2, z: 112 });
  cloud('puff', DAY, { far: 1, x: 0.70, y: 0.90, v: 4.6, z: 112 });
  add(matFor('isletA', () => isletTexture(0)), 46, 40, { far: 1, x: 0.14, y: 0.63, v: 0.5, z: 114, bob: 1.4 });
  add(matFor('isletB', () => isletTexture(1)), 46, 40, { far: 1, x: 0.88, y: 0.68, v: 0.5, z: 114, bob: 0.4 });

  // Cloud sea: sized in world units, x and y measured from the island's middle on the view plane.
  const sea = [
    ['bank', DAY, -15, -6.4, 100, 0.14], ['bank', MINTY, 4, -8.4, 98, 0.11], ['bank', DAY, 21, -5.6, 100, 0.15],
    ['tall', DAY, -23, -3.2, 104, 0.2], ['long', DAY, 14, -2.2, 105, 0.2], ['puff', DAY, -9, -3.4, 103, 0.24],
    ['bank', MINTY, -5, -12.5, 9, 0.28], ['long', DAY, 10, -8.6, 8, 0.36], ['bank', DAY, 24, -11.6, 7, 0.32],
    ['puff', DAY, -13, -8.3, 6, 0.42], ['long', MINTY, -25, -10, 8, 0.34], ['tall', DAY, 19, -9.8, 6, 0.38],
  ];
  for (const [shape, tones, x, y, z, v] of sea) cloud(shape, tones, { x, y, z, v });

  const TEXEL = 1 / (12 * Math.SQRT2); // cloud-sea texel, one pixel at the overview zoom
  const SPAN = 58;
  const wrap = (v, n) => ((v % n) + n) % n;

  function update(dt, t, camera, target) {
    const { ppu, width, height, yaw } = view;
    backdrop.material.uniforms.uH.value = height;
    camSpace.position.copy(camera.position);
    camSpace.quaternion.copy(camera.quaternion);
    const snap = (v) => Math.round(v * ppu) / ppu;
    const tr = target.x * Math.cos(yaw) - target.z * Math.sin(yaw);
    const e = camera.matrixWorld.elements;
    const tu = target.x * e[4] + target.y * e[5] + target.z * e[6];
    const bob = Math.sin(t * 0.55) * 0.22;
    for (const s of sprites) {
      let x, y, k;
      if (s.far) {
        k = 1 / ppu;
        const span = Math.max(width, 420) + s.w * 2;
        x = (wrap(s.x * (span - s.w * 2) + s.w + t * s.v + yaw * 130 - tr * 1.6, span) - span / 2) * k;
        y = ((s.y - 0.5) * height - tu * 1.2 + Math.sin(t * 0.4 + (s.bob ?? 0)) * (s.bob ? 3 : 1.5)) * k;
      } else {
        k = TEXEL;
        x = wrap(s.x + t * s.v + yaw * (s.z < 50 ? 17 : 10) + SPAN / 2, SPAN) - SPAN / 2 - tr;
        y = s.y - tu - bob * (s.z < 50 ? 1.5 : 1);
      }
      s.mesh.scale.set(s.w * k, s.h * k, 1);
      const q = 0.25 / ppu; // keeps samples off texel borders
      s.mesh.position.set(snap(x) + q, snap(y) + q, -s.z);
    }
  }

  return { group, update };
}
