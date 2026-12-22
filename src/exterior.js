// The island, the cottage shell, the tower, the winch and the balloons.
// Static geometry is merged by material into a handful of meshes per cutaway group.
import * as THREE from 'three';
import { L, PAL as P, TEXELS, pixelTexture, toon, shine, box3 } from './shared.js';

const { sin, cos, PI, abs, min, max, floor, hypot, round } = Math;
const TAU = PI * 2;
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const mixCol = (a, b, k) => '#' + new THREE.Color().setStyle(a, THREE.LinearSRGBColorSpace)
  .lerp(new THREE.Color().setStyle(b, THREE.LinearSRGBColorSpace), k).getHexString(THREE.LinearSRGBColorSpace);
const hash = (x, y = 0) => { const s = sin(x * 127.1 + y * 311.7) * 43758.5453; return s - floor(s); };

// ------------------------------------------------------------------ materials

const LEAF_MID = mixCol(P.leaf, P.leafLight, 0.42), LEAF_LOW = mixCol(P.leaf, P.leafDark, 0.45);
const SEA_MID = mixCol(P.sea, P.seaLight, 0.26), PLUM_MID = mixCol(P.plum, P.plumLight, 0.3);
const CREAM_LOW = mixCol(P.cream, P.sand, 0.55), COPPER_LOW = mixCol(P.copper, P.coralDark, 0.6);
const VERD_LOW = mixCol(P.verdigris, P.seaDark, 0.45), STONE_MID = mixCol(P.stone, P.stoneLight, 0.45);

const tex = (w, h, draw, extra = {}) => ({
  w, h, mat: toon({ map: pixelTexture(w, h, draw, { repeat: true }), vertexColors: true, ...extra }),
});
const glowTex = (w, h, draw, extra = {}) => ({
  w, h, mat: new THREE.MeshBasicMaterial({ map: pixelTexture(w, h, draw, { repeat: true }), vertexColors: true, ...extra }),
});
// Alpha 0.5 in the target means "no outline here" (see render.js).
const SOFT = { transparent: true, blending: THREE.NoBlending, opacity: 0.5, alphaTest: 0.25 };

// Eight by eight shingles. Most stay one flat colour; a few whole shingles shift a tone, and fewer still
// catch the light on their upper left corner, so the wall reads as a surface before it reads as a pattern.
function shingles(dark, base, midC, light, seed, rowH = 6) {
  const gap = mixCol(dark, base, 0.3), low = mixCol(base, dark, 0.3);
  return tex(64, rowH * 8, (px) => {
    px(0, 0, base, 64, rowH * 8);
    for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) {
      const x = c * 8 + (r % 2) * 4, y = r * rowH, k = hash(c * 3 + seed, r * 5 + seed);
      const put = (dx, dy, col, pw = 1, ph = 1) => { for (let i = 0; i < pw; i++) px((x + dx + i) % 64, y + dy, col, 1, ph); };
      if (k < 0.16) put(1, 0, midC, 7, rowH - 1); else if (k > 0.88) put(1, 0, low, 7, rowH - 1);
      if (k < 0.07) { put(1, 0, light, 4, 1); put(1, 1, light, 1, 1); }
      put(0, 0, gap, 1, rowH - 1);
      put(0, rowH - 1, dark, 8, 1);
      put(0, rowH - 2, dark);
    }
  });
}

function makeMaterials() {
  const M = {};
  M.solid = { w: 16, h: 16, mat: toon({ vertexColors: true }) };
  M.glow = { w: 16, h: 16, mat: new THREE.MeshBasicMaterial({ vertexColors: true, ...shine(1.3) }) };
  M.softSolid = { w: 16, h: 16, mat: toon({ vertexColors: true, ...SOFT, alphaTest: 0 }) };

  M.sea = shingles(P.seaDark, P.sea, SEA_MID, P.seaLight, 3);
  M.plum = shingles(P.plumDark, P.plum, PLUM_MID, P.plumLight, 11, 7);

  M.inner = tex(32, 80, (px) => {
    px(0, 0, P.mint, 32, 80);
    for (let x = 0; x < 32; x += 16) px(x, 0, mixCol(P.mint, P.white, 0.45), 8, 60);
    for (const [x, y] of [[3, 8], [19, 20], [3, 32], [19, 44], [3, 56]]) { // sprig wallpaper
      px(x, y, P.seaLight, 2, 1); px(x + 1, y - 2, P.coralLight, 1, 2); px(x - 1, y - 1, P.seaLight); px(x + 3, y - 1, P.seaLight);
      px(x + 1, y + 1, P.seaLight, 1, 2);
    }
    px(0, 0, P.cream, 32, 2); px(0, 2, P.sand, 32, 1);
    px(0, 59, P.woodLight, 32, 21); // wainscot, y 0..1.25
    for (let x = 0; x < 32; x += 8) {
      px(x, 61, P.wood, 1, 19); px(x + 1, 62, P.sand, 1, 7);
      px(x + 4 + (x % 3), 68, P.wood, 1, 3);
    }
    px(0, 58, P.sand, 32, 1); px(0, 59, P.woodLight, 32, 1); px(0, 60, P.woodDark, 32, 1); px(0, 72, P.wood, 32, 1);
  });
  Object.assign(M.inner.mat, { emissive: new THREE.Color('#5a4a36'), emissiveMap: M.inner.mat.map }); // lamplit even on the shaded side

  M.stone = tex(32, 16, (px) => {
    px(0, 0, P.stone, 32, 16);
    for (const [x, y, w, c] of [[0, 0, 9, STONE_MID], [10, 0, 12, P.stone], [23, 0, 8, P.stoneLight], [4, 8, 11, P.stoneLight], [16, 8, 8, STONE_MID], [25, 8, 11, P.stone]]) {
      for (let i = 0; i < w; i++) px((x + i) % 32, y + 1, c, 1, 6);
      for (let i = 1; i < w - 2; i++) px((x + i) % 32, y + 1, P.stoneLight);
      px((x + w) % 32, y, P.stoneDark, 1, 8);
    }
    px(0, 0, P.stoneDark, 32, 1); px(0, 8, P.stoneDark, 32, 1);
  });

  // Broken ledges: each slab has a lit top edge, a flat face and a shaded foot, no loose grain.
  M.rock = tex(96, 64, (px) => {
    const crack = P.stoneDark, faceA = P.stone, faceB = mixCol(P.stone, P.stoneDark, 0.24), faceC = mixCol(P.stone, P.stoneLight, 0.2);
    let y = 0;
    [14, 18, 13, 19].forEach((h, r) => {
      let x = floor(hash(r, 60) * 20); const end = x + 96;
      while (x < end) {
        let w = 18 + floor(hash(x, r + 61) * 20); if (end - x - w < 15) w = end - x;
        const face = [faceA, faceB, faceA, faceC][floor(hash(x, r + 62) * 4)], drop = floor(hash(x, r + 63) * 3), step = 3 + floor(hash(x, r + 64) * (w - 7));
        for (let i = 0; i < w; i++) {
          const X = (x + i) % 96, top = i > step ? 1 : 0, foot = h - 2 - (i < 4 + drop ? 1 : 0);
          px(X, y, crack, 1, h); if (i === w - 1) continue;
          px(X, y + 1 + top, face, 1, h - 1 - top);
          px(X, y + 1 + top, i < w - 4 ? P.stoneLight : STONE_MID);
          px(X, y + foot - 1, mixCol(face, P.stoneDark, 0.45), 1, h - foot + 1);
        }
        if (w > 18) for (let i = 0; i < 4; i++) px((x + step + (i >> 1)) % 96, y + 3 + i, P.stoneDark); // one crack per big slab
        x += w;
      }
      y += h;
    });
  });

  M.soil = tex(32, 32, (px) => {
    const lowSoil = mixCol(P.wood, P.woodDark, 0.5);
    px(0, 0, P.wood, 32, 32);
    for (const [x, y, w] of [[1, 3, 8], [16, 6, 10], [6, 12, 7], [22, 15, 8], [2, 20, 9], [17, 23, 7], [8, 28, 9], [25, 30, 6]]) for (let i = 0; i < w; i++) px((x + i) % 32, y + (i > w / 2), lowSoil, 1, 2);
    for (const [x, y] of [[4, 7], [20, 11], [11, 23], [26, 26]]) { px(x, y, P.stoneDark, 4, 3); px(x, y, P.stone, 4, 2); px(x, y, P.stoneLight, 3, 1); }
  });

  M.lip = tex(32, 9, (px) => { // meadow edge spilling over the soil
    px(0, 0, P.wood, 32, 9);
    const drip = [6, 7, 5, 4, 6, 8, 7, 5, 4, 5, 7, 6, 4, 3, 5, 6, 8, 6, 5, 4, 6, 7, 5, 3, 4, 6, 7, 8, 6, 4, 5, 5];
    drip.forEach((d, x) => { px(x, 0, P.leaf, 1, d); px(x, 0, LEAF_MID, 1, 2 + (x % 3 === 0)); px(x, d - 1, P.leafDark); });
  });

  M.planks = tex(32, 32, (px) => {
    px(0, 0, P.woodLight, 32, 32);
    for (let r = 0; r < 4; r++) {
      const y = r * 8;
      px(0, y, P.sand, 32, 1); px(0, y + 7, P.wood, 32, 1);
      const j = [7, 23, 14, 29][r]; px(j, y + 1, P.wood, 1, 6);
      px((j + 5) % 26, y + 3, mixCol(P.wood, P.woodLight, 0.45), 6, 1); px((j + 17) % 25, y + 5, mixCol(P.wood, P.woodLight, 0.45), 7, 1);
    }
  });
  M.bark = tex(16, 16, (px) => {
    px(0, 0, P.wood, 16, 16);
    for (const [x, y, h] of [[1, 0, 7], [4, 5, 9], [7, 1, 6], [10, 8, 8], [13, 2, 9], [6, 11, 5]]) px(x, y, P.woodDark, 1, h);
    for (const [x, y, h] of [[2, 3, 5], [8, 2, 4], [11, 9, 5], [14, 4, 4]]) px(x, y, P.woodLight, 1, h);
  });

  // The inside of the tree crown: dark, with a few leaf clusters; the lit clumps are sprites on top.
  M.leaves = tex(32, 32, (px) => {
    px(0, 0, LEAF_LOW, 32, 32);
    for (const [x, y] of [[2, 3], [18, 1], [10, 10], [26, 12], [3, 19], [17, 20], [27, 27], [9, 28]]) { px(x, y, P.leaf, 4, 1); px(x - 1, y + 1, P.leaf, 5, 2); px(x, y + 3, P.leafDark, 4, 1); px(x + 4, y + 1, P.leafDark, 1, 2); }
  });

  // Window glass: warm from outside, cool sky from inside.
  M.paneOut = glowTex(24, 24, (px) => {
    px(0, 0, P.mustardLight, 24, 24); px(0, 0, P.glow, 24, 11);
    for (let x = 0; x < 24; x += 2) px(x + 1, 11, P.glow);
    px(0, 0, P.cream, 6, 12); px(18, 0, P.cream, 6, 12); px(0, 12, P.cream, 3, 6); px(21, 12, P.cream, 3, 6); // curtains
    px(5, 0, P.sand, 1, 12); px(18, 0, P.sand, 1, 12); px(2, 12, P.sand, 1, 6); px(21, 12, P.sand, 1, 6);
    px(9, 18, P.coral, 4, 6); px(8, 17, P.coralDark, 6, 1); px(10, 12, P.leaf, 2, 5); px(8, 13, P.leaf, 2, 2); px(12, 11, P.leaf, 3, 2);
  }, shine(0.28));
  M.paneSmall = glowTex(16, 14, (px) => { // the low upper windows, painted at their own size
    px(0, 0, P.mustardLight, 16, 14); px(0, 0, P.glow, 16, 7);
    for (const x of [0, 12]) { px(x, 0, P.cream, 4, 9); px(x === 0 ? 0 : 14, 9, P.cream, 2, 3); } px(3, 0, P.sand, 1, 9); px(12, 0, P.sand, 1, 9);
  }, shine(0.28));
  M.paneIn = glowTex(24, 24, (px) => {
    px(0, 0, P.lilac, 24, 24); px(0, 9, '#d6dcf0', 24, 15); px(0, 17, P.mint, 24, 7);
    px(3, 12, P.white, 9, 3); px(5, 10, P.white, 5, 2); px(14, 15, P.white, 8, 2); px(16, 14, P.white, 4, 1);
    for (let i = 0; i < 7; i++) px(15 + i, 8 - i, P.white, 2, 1);
  });

  // u runs +z -> +x -> -z -> -x. The -x side touches the house.
  const TOWER_WINDOWS = [[14, 36], [34, 70], [54, 36], [76, 70], [94, 36], [14, 5], [54, 5], [94, 5]];
  M.tower = tex(160, 112, (px) => { // 6.8 units tall, wrapped once round
    px(0, 0, P.cream, 160, 112);
    const bare = mixCol(P.cream, P.sand, 0.4);
    for (let i = 0; i < 22; i++) { // limewash worn through to little groups of bricks
      const x = floor(hash(i, 70) * 148), y = 6 + floor(hash(i, 71) * 80);
      px(x, y, bare, 7, 3); px(x + 8, y, bare, 4, 3); if (i % 2) px(x + 3, y + 4, bare, 7, 3); px(x, y + 3, CREAM_LOW, 7, 1); px(x + 8, y + 3, CREAM_LOW, 4, 1);
    }
    for (const y of [24, 60]) { // painted belts
      px(0, y, P.coral, 160, 8); px(0, y, P.coralLight, 160, 1); px(0, y + 7, P.coralDark, 160, 1);
      for (let x = 0; x < 160; x += 8) { px(x + 3, y + 2, P.mustardLight, 2, 4); px(x + 2, y + 3, P.mustardLight, 4, 2); }
    }
    px(0, 0, P.sand, 160, 3); px(0, 3, P.woodLight, 160, 1);
    for (let y = 92, r = 0; y < 112; y += 5, r++) for (let x = -6; x < 160; x += 10) { // stone foot
      const X = x + (r % 2) * 5, c = [P.stone, STONE_MID, P.stoneLight][floor(hash(X, y) * 3)];
      px(X, y, c, 9, 4); px(X, y, P.stoneLight, 7, 1); px(X + 9, y, P.stoneDark, 1, 5); px(X, y + 4, P.stoneDark, 10, 1);
    }
    const win = (x, y) => { // arched, with a little sill
      px(x - 1, y + 2, P.woodDark, 14, 17); px(x + 1, y, P.woodDark, 10, 2);
      px(x, y + 3, P.wood, 12, 15); px(x + 2, y + 1, P.wood, 8, 2);
      px(x + 2, y + 4, P.mustardLight, 8, 13); px(x + 3, y + 3, P.mustardLight, 6, 1); px(x + 2, y + 4, P.glow, 8, 5);
      px(x + 6, y + 2, P.wood, 1, 15); px(x + 2, y + 9, P.wood, 8, 1);
      px(x - 2, y + 19, P.stoneLight, 16, 2); px(x - 2, y + 21, P.stoneDark, 16, 1);
    };
    TOWER_WINDOWS.forEach(([x, y]) => win(x, y));
    for (const x of [6, 44, 70, 86, 108]) { // ivy climbing from the foot
      const n = 20 + floor(hash(x) * 26);
      for (let i = 0; i < n; i++) {
        const X = x + round(2.6 * sin(i * 0.4 + x)), y = 111 - i;
        px(X, y, P.leafDark, 3, 1); if (i % 3 === 0) px(X - 2, y, P.leaf, 3, 2); if (i % 4 === 1) px(X + 2, y, LEAF_MID, 3, 2);
      }
    }
  });

  // The tower's windows are painted on its wall, so a second picture says which texels are lit.
  M.tower.mat.emissive = new THREE.Color('#6a5a3c');
  M.tower.mat.emissiveMap = pixelTexture(160, 112, (px) => {
    px(0, 0, '#000000', 160, 112);
    for (const [x, y] of TOWER_WINDOWS) for (const [a, b, w, h] of [[2, 4, 4, 5], [7, 4, 3, 5], [2, 10, 4, 7], [7, 10, 3, 7]]) px(x + a, y + b, P.mustardLight, w, h);
  }, { repeat: true });
  M.tower.mat.onBeforeCompile = (s) => {
    s.fragmentShader = s.fragmentShader.replace('#include <opaque_fragment>', '#include <opaque_fragment>\n  gl_FragColor.a += 0.3 * step( 0.1, emissiveColor.r );');
  };

  M.copper = tex(96, 32, (px) => {
    px(0, 0, P.copper, 96, 32);
    for (let i = 0; i < 12; i++) {
      const x = i * 8;
      px(x, 0, COPPER_LOW, 1, 32); px(x + 1, 0, P.coralLight, 1, 22);
      const v = [13, 6, 18, 9, 4, 15, 8, 20, 11, 5, 16, 7][i]; // verdigris creeping up from the rim
      px(x + 1, 32 - v, P.verdigris, 7, v); px(x + 2, 31 - v, P.verdigris, 3, 1); px(x + 5, 30 - v, P.verdigris, 2, 2);
      px(x + 1, 32 - v + 3, P.seaLight, 3, 1); px(x + 4, 32 - floor(v / 2), VERD_LOW, 3, 1); px(x + 6, 29 - v, P.verdigris);
    }
    px(0, 10, COPPER_LOW, 96, 1); px(0, 21, VERD_LOW, 96, 1);
  });

  M.water = tex(32, 32, (px) => {
    px(0, 0, P.verdigris, 32, 32);
    for (const [x, y, w] of [[2, 3, 6], [15, 6, 9], [5, 13, 7], [21, 17, 7], [9, 22, 6], [24, 28, 6], [1, 27, 5]]) { px(x, y, P.seaLight, w, 1); px(x + 2, y + 1, P.mint, max(1, w - 4), 1); }
    for (const [x, y, w] of [[10, 9, 5], [26, 11, 4], [15, 26, 6], [3, 18, 4]]) px(x, y, P.sea, w, 1);
  }, SOFT);
  return M;
}

// Hand-drawn plant sprites. One texel per letter, "." is empty.
const INKS = {
  d: P.leafDark, l: P.leaf, h: LEAF_MID, L: P.leafLight, c: P.coral, C: P.coralLight, r: P.coralDark, m: P.mustard, M: P.mustardLight,
  w: P.white, k: P.cream, p: P.plumLight, P: P.plum, u: P.lilac, b: P.woodDark, B: P.wood, s: P.woodLight, S: P.sand, t: P.sea, T: P.seaLight, i: P.ink, o: P.mustardLight,
};
// The first set is small, for pots and window boxes. SPRITES_BIG has the same names redrawn for the garden.
const flower = (a, b) => ['..xX.......', '.xXXX..xX..', '.XooX.xXXX.', '..XX..XooX.', '...l...XX..', '.L.l.L..l..', '.ll.lh.ll..', '..lldl.l...', '...dldd....']
  .map((r) => r.replace(/X/g, a).replace(/x/g, b));
const SPRITES = {
  tuft: ['....L....', '.L..l..L.', '.l..hL.l.', '.lL.lh.h.', '..l.dl.l.', '..ldlldl.', '...dddd..'],
  blade: ['..L..', '.Ll..', '.l.L.', '.dll.', '..d..'],
  red: flower('c', 'C'), gold: flower('m', 'M'), white: flower('k', 'w').map((r) => r.replace(/o/g, 'm')), lilac: flower('p', 'u'),
  reed: ['..b........', '..B....b...', '..B....B...', '..B.L..B...', '..l.L..B...', '..l.l..l.L.', 'L.l.l..l.l.', 'l.l.lL.l.l.', 'lLl.ll.lLl.', '.ll.dl.ll..', '.dl.dl.ld..', '..ldlldl...'],
  cabbage: ['...LTTL....', '.LTTLTTL...', 'LTLTTLTTL..', 'TTlLTTLlTL.', 'lTTlLLlTTl.', '.lTTllTTl..', '..dlllld...'],
  carrot: ['.L..L..L.', '..L.l.L..', 'L.lLlLl.L', '.lLlllLl.', '..dlldl..', '...cC....', '...rc....'],
  bush: ['....LhL......', '..LhhhhLL....', '.LhllhhlhhL..', '.hllhllhllhL.', 'Lhdllhhldllh.', 'hlldlllhlldl.', '.dlldldlldd..', '..dddddddd...'],
  berry: ['....LhL......', '..LhhchLL....', '.LhlchhlhcL..', '.hclhllhllhL.', 'Lhdllhcldllh.', 'hlcdlllhlcdl.', '.dlldldlldd..', '..dddddddd...'],
  shroom: ['..ccc...', '.cwccw..', 'cccccCc.', '..kk..c.', '..kk.ccc', '..kS..k.'],
  vine: ['ddl.lhhl.', '.ld.dll..', '..l.hd...', '.hl..l...', '.ld..lh..', '..l..dl..', '.lh..l...', '.dl.hl...', '..l.ld...', '..lh.l...', '..dl.lh..', '...l.dl..', '..hl.l...', '..ld.l...', '...l.h...', '...lh....', '...dl....', '...l.....', '..hl.....', '...d.....'],
  root: ['bBBbBb.Bb', '.bB.bB.b.', '.bB..b.b.', '..b..Bb..', '..Bb..b..', '...b..B..', '.b.b..b..', '.bbB..bb.', '..b....b.', '..B....b.', '..b...b..', '...b..B..', '...b..b..', '..b....b.', '..b......', '..B......', '...b.....', '...b.....'],
  bean: ['..L.b....', '.hl.b.L..', '..lhb.lh.', '..cbhl...', '.L.bl.c..', '.lhb..L..', '..lbhhl..', '.c.bl.d..', '.hlb.c...', '..dbhl.L.', '.L.bl.hl.', '.lhbh.l..', '..lbll...', '..dbd....'],
  lamb: ['.uu.uu...', 'uuPuuPu..', '.uu.uuu..', '..l..l...', 'Lhl.hlh..', 'hlldlllh.', '.dlldld..'],
};

const bigFlower = (a, b) => ['...xX..........', '..xXXX.........', '.xXooXX...xX...', '.XXooXX..xXXX..', '..XXXX..xXooXX.', '...XX...XXooXX.', '....l....XXXX..', '....l.....XX...', '.L..l.L...l....', '.hL.lLl..Ll.L..', '..hl.l..hl.lL..', '..dl.lhl.lll...', '...ddldlddd....']
  .map((r) => r.replace(/X/g, a).replace(/x/g, b));

// Leaf clump from puffs [x, y, r], back to front. Each puff is lit from the upper left in flat bands,
// with a scalloped edge, so clumps overlap like layers of card.
function clump(w, h, puffs, dots = []) {
  const g = Array.from({ length: h }, () => Array(w).fill('.'));
  for (const [cx, cy, R] of puffs) for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const dx = x - cx, dy = (y - cy) * 1.1, d = hypot(dx, dy), a = Math.atan2(dy, dx);
    const edge = R - 0.55 + 0.6 * cos(a * round(R * 1.7) + cx);
    if (d > edge) continue;
    const k = (dx * 0.5 + dy * 0.95) / R + 0.13 * sin(x * 1.9 + cy) * cos(y * 1.6 + cx);
    g[y][x] = k < -0.62 ? 'L' : k < -0.16 ? 'h' : k < 0.42 ? 'l' : 'd';
  }
  for (const [x, y, c, hi] of dots) { for (const [i, j] of [[0, 0], [1, 0], [0, 1], [1, 1]]) if (g[y + j]?.[x + i] !== undefined) g[y + j][x + i] = c; g[y][x] = hi; }
  return g.map((r) => r.join(''));
}
const BUSH = [[5, 9, 4.6], [14, 9, 4.8], [9.5, 6, 5.4], [3.5, 11.5, 3.2], [11, 11, 4], [16.5, 11.5, 3]];

// Ivy: two or three strands of overlapping leaves, broad at the top and tapering to single leaves.
function ivy(h, seed) {
  const g = Array.from({ length: h }, () => Array(17).fill('.')), set = (x, y, c) => { if (g[y] && x >= 0 && x < 17) g[y][x] = c; };
  const leaf = (x, y, dark) => ['.hh.', 'Lhll', 'hlld', '.ld.'].forEach((row, j) => [...row].forEach((c, i) => { if (c !== '.') set(x + i, y + j, dark ? (c === 'L' ? 'h' : c === 'h' ? 'l' : 'd') : c); }));
  for (const [x0, len, dark] of [[9, 0.62, 1], [2, 0.5, 1], [6, 1, 0]]) {
    const n = floor(h * len);
    for (let y = 0; y < n; y++) set(x0 + 2 + round(1.2 * sin(y * 0.2 + seed)), y, 'd');
    for (let y = n - 4, k = 0; y >= 0; y -= 3, k++) leaf(x0 + round(1.2 * sin(y * 0.2 + seed)) + (y < n * 0.75 ? (k % 2 ? 2 : -2) : 0), y, dark);
  }
  return g.map((r) => r.join(''));
}
// A hanging root: one unbroken stem that wanders and tapers, with a forking rootlet.
function strand(h, seed) {
  const g = Array.from({ length: h }, () => Array(12).fill('.')), set = (x, y, c) => { if (g[y] && x >= 0 && x < 12) g[y][x] = c; };
  let X = 5;
  for (let y = 0; y < h; y++) {
    X = min(8, max(3, round(5.5 + 1.8 * sin(y * 0.22 + seed) + 0.8 * sin(y * 0.09 + seed * 3)))); const left = h - y;
    set(X, y, 'B'); if (left > h * 0.35) set(X + 1, y, 'b');
    const f = y - floor(h * 0.3); if (f >= 0 && f < h * 0.4) set(X - 1 - min(2, f >> 2), y, 'b');
  }
  return g.map((r) => r.join(''));
}
function beanPole() {
  const g = Array.from({ length: 31 }, () => Array(13).fill('.'));
  for (let y = 30; y > 0; y--) { const x = 6 + round(1.7 * sin(y * 0.55)); g[y][x] = y % 3 ? 'l' : 'd'; }
  for (const [x, y, s] of [[4, 2, 1], [7, 5, 0], [2, 8, 1], [8, 11, 0], [3, 14, 1], [8, 17, 0], [2, 20, 1], [8, 23, 0], [3, 26, 1]]) ['.LL', 'Lhh', 'hhl', '.ld'].forEach((r, j) => [...r].forEach((c, i) => { if (c !== '.') g[y + j][x + (s ? 2 - i : i)] = c; }));
  for (const [x, y] of [[8, 3], [4, 11], [9, 15], [5, 23]]) { g[y][x] = 'C'; g[y][x + 1] = 'c'; g[y + 1][x] = 'c'; g[y + 1][x + 1] = 'r'; }
  return g.map((r) => r.join(''));
}
const SPRITES_BIG = {
  tuft: ['......L......', '..L...h...L..', '..h..Lh..Lh..', 'L.hL.hl..hl.L', 'h..h.hl.Lhl.h', 'hl.hllh.hl.hl', '.l..llh.lll.l', '.ll.dll.ll.ll', '..lldlldldll.', '...ddddddd...'],
  blade: ['...L...', '.L.h..L', '.h.h.Lh', '.hlh.hl', '..ll.l.', '..dlll.', '...dd..'],
  red: bigFlower('c', 'C'), gold: bigFlower('m', 'M').map((r) => r.replace(/o/g, 'B')), white: bigFlower('k', 'w').map((r) => r.replace(/o/g, 'm')), lilac: bigFlower('p', 'u'),
  shroom: ['...cccc....', '..cCwccc...', '.cCwwccwc..', '.cccccwwc..', '.rcccccr...', '...kkS.ccc.', '...kkScCwcc', '...kkS.rkr.', '....kS..kS.'],
  lamb: ['..uu...uu....', '.uuPu.uuPu.uu', '.uPPuuuPPuuPu', '..uu.huu.l.uu', '..l..l...l.l.', '.Lhl.hLl.hll.', 'Lhlllhlhlhlhl', 'hlddllldllldl', '.ddd.ddd.ddd.'],
  reed: ['...bb..........', '...bB..........', '...bB.....bb...', '...bB.....bB...', '...bB.....bB...', '....l.....bB...', '....l..L..bB...', '....l..h...l...', '.L..l..h...l.L.', '.h..l..h...l.h.', '.h..lL.h.L.l.h.', '.hl.lh.l.h.lhl.', '..l.lh.l.hllhl.', '..l.ll.l.llllh.', '..ldll.llldll..', '..ldlldlldlld..', '...dddldldddd..'],
  bush: clump(20, 15, BUSH), berry: clump(20, 15, BUSH, [[5, 7, 'c', 'C'], [11, 4, 'c', 'C'], [14, 8, 'c', 'C'], [8, 10, 'c', 'C']]),
  crown: clump(30, 22, [[8, 14, 7], [22, 14, 7.2], [15, 9, 8.4], [5, 17, 4.5], [25, 17, 4.6], [15, 16, 6.2]]),
  crownB: clump(24, 18, [[7, 11, 6.2], [17, 11, 6.4], [12, 7, 6.6], [12, 13, 5]]),
  bean: beanPole(),
  vine: ivy(30, 1), vineB: ivy(44, 2.6), vineC: ivy(20, 4.4),
  root: strand(24, 0.6), rootB: strand(34, 3.1), rootC: strand(16, 5.2),
};

const RUSTLE = { value: new THREE.Vector4(0, 0, 0.001, 0) };
function makeAtlas() {
  const all = { ...SPRITES }; for (const k in SPRITES_BIG) all[`${k}+`] = SPRITES_BIG[k];
  const W = 256; let x = 1, y = 1, rowH = 0; const at = {};
  for (const [k, rows] of Object.entries(all)) {
    const w = max(...rows.map((r) => r.length)), h = rows.length;
    if (x + w + 1 > W) { x = 1; y += rowH + 2; rowH = 0; }
    at[k] = { x, y, w, h }; x += w + 2; rowH = max(rowH, h);
  }
  const H = 128;
  const sheet = tex(W, H, (px) => {
    for (const [k, rows] of Object.entries(all)) rows.forEach((row, j) => [...row].forEach((ch, i) => { if (INKS[ch]) px(at[k].x + i, at[k].y + j, INKS[ch]); }));
  }, SOFT);
  sheet.noShadow = true;
  // Plants near one spot can be shaken: x and z of the spot, reach, and how far the tips lean right now.
  sheet.mat.onBeforeCompile = (s) => {
    s.uniforms.uRustle = RUSTLE;
    s.vertexShader = 'uniform vec4 uRustle;\n' + s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      transformed.x += uRustle.w * clamp(position.y * 2.0, 0.0, 1.5) * (1.0 - smoothstep(uRustle.z * 0.7, uRustle.z, distance(position.xz, uRustle.xy)));`);
  };
  for (const r of Object.values(at)) r.uv = [r.x / W, 1 - (r.y + r.h) / H, (r.x + r.w) / W, 1 - r.y / H];
  return { sheet, at };
}

// ------------------------------------------------------------------ geometry builder

const M = makeMaterials();
// World size of one pixel on an upright card that faces the camera (see UNIT in render.js).
const PX_W = 1 / (TEXELS * Math.SQRT2), PX_H = PX_W / cos(PI / 6);
const ATLAS = makeAtlas();
const colourCache = new Map();
const WHITE = new THREE.Color(1, 1, 1);
const colour = (c) => { if (!colourCache.has(c)) colourCache.set(c, new THREE.Color(c)); return colourCache.get(c); };

class Builder {
  constructor() { this.buckets = new Map(); this.stack = [new THREE.Matrix4()]; }
  get m() { return this.stack[this.stack.length - 1]; }
  with(matrix, fn) { this.stack.push(this.m.clone().multiply(matrix)); fn(this); this.stack.pop(); return this; }
  at(x, y, z, fn, ry = 0, rx = 0, rz = 0) {
    return this.with(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')).setPosition(x, y, z), fn);
  }
  bucket(mat) { if (!this.buckets.has(mat)) this.buckets.set(mat, { p: [], n: [], u: [], c: [] }); return this.buckets.get(mat); }
  // mat is a palette colour (string), a material record, or [record, tint].
  resolve(mat) {
    if (typeof mat === 'string') return [M.solid, colour(mat)];
    if (Array.isArray(mat)) return [mat[0], colour(mat[1])];
    return [mat, WHITE];
  }
  quad(a, b, c, d, mat, uv, normal) {
    const [rec, col] = this.resolve(mat), k = this.bucket(rec), m = this.m;
    const pts = [a, b, c, d].map((v) => v.clone().applyMatrix4(m));
    const n = normal ? normal.clone().transformDirection(m)
      : pts[1].clone().sub(pts[0]).cross(pts[3].clone().sub(pts[0])).normalize();
    uv ??= [0, 0, 1, 0, 1, 1, 0, 1];
    for (const i of [0, 1, 2, 0, 2, 3]) { k.p.push(pts[i].x, pts[i].y, pts[i].z); k.n.push(n.x, n.y, n.z); k.u.push(uv[i * 2], uv[i * 2 + 1]); k.c.push(col.r, col.g, col.b); }
  }
  tri(a, b, c, mat, uv) { this.quad(a, b, c, c, mat, uv, b.clone().sub(a).cross(c.clone().sub(a)).normalize()); }
  // Box by min corner and size, textured in world texels. faces overrides px nx py ny pz nz (null = skip).
  box(x, y, z, w, h, d, mat, faces = {}) {
    const X = x + w, Y = y + h, Z = z + d;
    const F = {
      px: [V(X, y, Z), V(X, y, z), V(X, Y, z), V(X, Y, Z), [-Z, y, -z, Y]],
      nx: [V(x, y, z), V(x, y, Z), V(x, Y, Z), V(x, Y, z), [z, y, Z, Y]],
      py: [V(x, Y, Z), V(X, Y, Z), V(X, Y, z), V(x, Y, z), [x, -Z, X, -z]],
      ny: [V(x, y, z), V(X, y, z), V(X, y, Z), V(x, y, Z), [x, z, X, Z]],
      pz: [V(x, y, Z), V(X, y, Z), V(X, Y, Z), V(x, Y, Z), [x, y, X, Y]],
      nz: [V(X, y, z), V(x, y, z), V(x, Y, z), V(X, Y, z), [-X, y, -x, Y]],
    };
    for (const k in F) {
      const fm = k in faces ? faces[k] : mat;
      if (!fm) continue;
      const [rec] = this.resolve(fm), [a, b, c, e, r] = F[k], su = TEXELS / rec.w, sv = TEXELS / rec.h;
      this.quad(a, b, c, e, fm, [r[0] * su, r[1] * sv, r[2] * su, r[1] * sv, r[2] * su, r[3] * sv, r[0] * su, r[3] * sv]);
    }
    return this;
  }
  geo(geometry, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, us = 1, vs = 1) {
    const [rec, col] = this.resolve(mat), k = this.bucket(rec);
    const g = geometry.index ? geometry.toNonIndexed() : geometry.clone();
    g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz)).setPosition(x, y, z)).applyMatrix4(this.m);
    const p = g.attributes.position, n = g.attributes.normal, u = g.attributes.uv;
    for (let i = 0; i < p.count; i++) {
      k.p.push(p.getX(i), p.getY(i), p.getZ(i)); k.n.push(n.getX(i), n.getY(i), n.getZ(i));
      k.u.push(u.getX(i) * us, u.getY(i) * vs); k.c.push(col.r, col.g, col.b);
    }
    g.dispose(); geometry.dispose();
    return this;
  }
  cyl(x, y, z, r, h, mat, { top = r, seg = 10, rx = 0, rz = 0, us = 1, vs = 1 } = {}) {
    return this.geo(new THREE.CylinderGeometry(top, r, h, seg), mat, x, y, z, rx, 0, rz, us, vs);
  }
  ball(x, y, z, r, mat, sy = 1, us = 1) {
    const g = new THREE.SphereGeometry(r, 12, 8); g.scale(1, sy, 1);
    return this.geo(g, mat, x, y, z, 0, 0, 0, us, us / 2);
  }
  // Square-section beam between two points.
  beam(a, b, t, mat) {
    const d = b.clone().sub(a), len = d.length();
    const m = new THREE.Matrix4().compose(a.clone().addScaledVector(d, 0.5), new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), d.normalize()), V(1, 1, 1));
    return this.with(m, () => this.box(-t / 2, -len / 2, -t / 2, t, len, t, mat));
  }
  // Plant sprite on the two diagonals, so one of them squarely faces the camera at every rest angle.
  // One texel is exactly one pixel there: k only picks the small drawing or the big one, it never stretches.
  sprite(name, x, y, z, k = 1, tint = null) {
    const s = (k > 0.8 && ATLAS.at[`${name}+`]) || ATLAS.at[name], w = s.w * PX_W / 2 * Math.SQRT1_2, h = s.h * PX_H, [u0, v0, u1, v1] = s.uv, up = V(0, 1, 0);
    const uv = [u0, v0, u1, v0, u1, v1, u0, v1], mat = tint ? [ATLAS.sheet, tint] : ATLAS.sheet;
    for (const [dx, dz] of [[1, -1], [-1, 1], [1, 1], [-1, -1]]) {
      const X = dx * w, Z = dz * w;
      this.quad(V(x - X, y, z - Z), V(x + X, y, z + Z), V(x + X, y + h, z + Z), V(x - X, y + h, z - Z), mat, uv, up);
    }
    return this;
  }
  build() {
    const group = new THREE.Group();
    for (const [rec, k] of this.buckets) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(k.p, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(k.n, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(k.u, 2));
      g.setAttribute('color', new THREE.Float32BufferAttribute(k.c, 3));
      const mesh = new THREE.Mesh(g, rec.mat);
      mesh.castShadow = !rec.noShadow && rec !== M.glow && rec !== M.softSolid && rec !== M.water;
      mesh.receiveShadow = true;
      group.add(mesh);
    }
    return group;
  }
}

// ------------------------------------------------------------------ island

const RIM_N = 44;
const RIM = Array.from({ length: RIM_N }, (_, i) => {
  const a = (i / RIM_N) * TAU;
  return [a, 8.75 + 0.3 * sin(3 * a + 1) + 0.22 * sin(5 * a + 2.1) + 0.42 * (hash(i, 7) - 0.5)];
});
function rimAt(angle) {
  const k = (((angle % TAU) + TAU) % TAU) / TAU * RIM_N, i = floor(k) % RIM_N, f = k - floor(k);
  return RIM[i][1] * (1 - f) + RIM[(i + 1) % RIM_N][1] * f;
}
const rimPoint = (angle, inset = 0) => { const r = rimAt(angle) - inset; return [cos(angle) * r, sin(angle) * r]; };

const POND = { x: -5.95, z: 3.75, r: 1.3 };
const PATCH = { x0: 4.4, x1: 6.35, z0: 2.0, z1: 4.2 };
const PATH = [[0, 4.9], [0.15, 5.8], [0.8, 6.6], [0.9, 7.4], [0.7, 8.2]];
const SIDE_STONES = [[2.0, 5.3], [3.2, 5.0], [3.7, 3.9], [3.6, -4.1], [2.3, -4.6], [0.9, -4.5], [-0.6, -4.7], [-2.0, -4.6], [-3.4, -4.3], [-4.9, -3.6], [-5.0, -2.2], [-4.9, -0.8], [-5.0, 0.7], [-4.55, 2.2], [-4.2, 3.7], [-2.6, 4.7], [-1.5, 5.4]];

function pathDist(x, z) {
  let best = 9;
  for (let i = 0; i < PATH.length - 1; i++) {
    const [ax, az] = PATH[i], [bx, bz] = PATH[i + 1], dx = bx - ax, dz = bz - az;
    const k = min(1, max(0, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)));
    best = min(best, hypot(x - ax - dx * k, z - az - dz * k));
  }
  return best;
}

function meadow() {
  const N = 320;
  // Sunny and shady patches: [x, z, rx, rz, lightness].
  const patches = [[-2.4, 6.6, 2.2, 1.0, 1], [4.0, 7.0, 1.8, 0.8, 1], [-7.2, 1.2, 1.0, 1.7, -1], [-6.6, -3.8, 1.6, 1.3, 1], [-2.0, -6.8, 2.6, 0.9, 1], [3.0, -6.4, 1.9, 1.1, -1],
    [6.2, -4.7, 1.5, 0.9, 1], [7.6, 1.4, 0.7, 1.6, 1], [-3.2, 4.6, 1.3, 0.5, -1], [2.8, 6.0, 1.4, 0.6, -1], [-5.0, 6.2, 1.2, 0.6, 1], [-7.4, -1.4, 0.6, 1.2, -1], [0.3, -5.3, 2.0, 0.5, -1]];
  return tex(N, N, (px) => {
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const x = (i + 0.5) / 16 - 10, z = (j + 0.5) / 16 - 10, r = hypot(x, z);
      if (r > 9.9) continue;
      // Edges wander in chunks a few texels wide: clusters, not dither.
      const jag = (hash(i >> 2, j >> 2) - 0.5) * 0.16 + (hash(i >> 1, (j >> 1) + 90) - 0.5) * 0.07;
      let tone = 0;
      for (const [cx, cz, rx, rz, s] of patches) {
        const d = hypot((x - cx) / rx, (z - cz) / rz) + 0.09 * sin(x * 5 + cz) + 0.09 * sin(z * 6 + cx) + jag;
        if (d < 0.92) tone = s;
      }
      if (rimAt(Math.atan2(z, x)) - r + jag < 0.42) tone = 1;
      // Worn, shaded grass round the walls.
      const hx = max(abs(x) - 4.2, 0), hz = max(abs(z) - 3.2, 0), hd = min(hypot(hx, hz), hypot(x - L.tower.x, z - L.tower.z) - L.tower.r);
      if (hd + jag < 0.3) tone = -2;
      let col = tone === 1 ? LEAF_MID : tone === -1 ? LEAF_LOW : tone === -2 ? P.leafDark : P.leaf;

      const pd = pathDist(x, z) + 0.07 * sin(x * 7 + z * 3) + 0.05 * sin(z * 11);
      if (pd < 0.6) col = pd > 0.52 ? P.leafDark : pd > 0.44 ? P.woodLight : (hash(i >> 2, j >> 2) > 0.93 && (i & 3) < 3 && (j & 3) < 2 ? P.woodLight : P.sand);
      const pond = hypot((x - POND.x), (z - POND.z) * 1.12) - POND.r;
      if (pond < 0.36) col = pond > 0.28 ? P.leafDark : pond > 0.12 ? P.sand : P.woodLight;
      px(i, j, col);
    }
    // Grass strokes and clover, placed on a jittered lattice and kept off the path.
    for (let gy = 0; gy < 32; gy++) for (let gx = 0; gx < 32; gx++) {
      const i = gx * 10 + floor(hash(gx, gy) * 8), j = gy * 10 + floor(hash(gy, gx + 9) * 8);
      const x = i / 16 - 10, z = j / 16 - 10;
      if (hypot(x, z) > 8.9 || pathDist(x, z) < 0.85 || hypot(x - POND.x, z - POND.z) < 1.9) continue;
      const k = hash(gx + 3, gy + 5);
      if (k < 0.3) { px(i, j, LEAF_MID, 2, 3); px(i + 2, j + 1, LEAF_LOW, 1, 3); px(i + 4, j - 1, LEAF_MID, 2, 3); px(i + 6, j, LEAF_LOW, 1, 3); }
      else if (k < 0.55) { px(i, j, LEAF_LOW, 4, 2); px(i + 1, j + 2, LEAF_LOW, 4, 1); }
      else if (k < 0.62) { px(i, j, P.cream, 2, 2); px(i + 1, j + 1, P.mustardLight); }
      else if (k < 0.65) px(i, j, P.coralLight, 2, 2);
    }
    // Stepping stones round the house.
    SIDE_STONES.forEach(([x, z], n) => {
      const i = round((x + 10) * 16), j = round((z + 10) * 16), w = 8 + (n % 3) * 2, h = 7 + ((n + 1) % 3);
      px(i - w / 2, j - (h >> 1) + 1, P.leafDark, w, h); px(i - w / 2 - 1, j - (h >> 1) + 2, P.leafDark, w + 2, h - 2);
      px(i - w / 2, j - (h >> 1), P.stoneLight, w, h - 1); px(i - w / 2 - 1, j - (h >> 1) + 1, P.stoneLight, w + 2, h - 3);
      px(i - w / 2 + 2, j, STONE_MID, w - 3, 2); px(i + 1, j - 2, P.stone, 3, 1);
    });
  });
}

function buildIsland(b) {
  const ground = meadow();
  const ring = (scale, seed, amt, dx = 0, dz = 0) => RIM.map(([a, r], i) => {
    const q = r * scale + (hash(i, seed) - 0.5) * amt;
    return [cos(a) * q + dx, sin(a) * q + dz];
  });
  const band = (top, yt, bot, yb, mat, wob = 0) => {
    let run = 0;
    for (let i = 0; i < RIM_N; i++) {
      const j = (i + 1) % RIM_N, ya = yb + wob * (hash(i, 31) - 0.5), yc = yb + wob * (hash(j, 31) - 0.5);
      const w = hypot(top[j][0] - top[i][0], top[j][1] - top[i][1]);
      // The undercut rock is seen at a slant, so its texture is laid out in the height it has on screen.
      const slope = mat === M.rock ? max(0.3, 1 - 0.577 * (hypot(...top[i]) - hypot(...bot[i])) / (yt - yb)) * 1.22 : 1;
      const su = TEXELS * (mat === M.rock ? Math.SQRT2 : 1) / mat.w, sv = TEXELS * slope / mat.h;
      b.quad(V(top[j][0], yt, top[j][1]), V(top[i][0], yt, top[i][1]), V(bot[i][0], ya, bot[i][1]), V(bot[j][0], yc, bot[j][1]), mat,
        [(run + w) * su, 0, run * su, 0, run * su, -(yt - ya) * sv, (run + w) * su, -(yt - yc) * sv]);
      run += w;
    }
  };
  const cap = (poly, y, mat, uvOf) => {
    for (let i = 0; i < RIM_N; i++) {
      const j = (i + 1) % RIM_N, A = poly[i], B = poly[j];
      const u = (p) => (uvOf ? uvOf(p) : [p[0] / 2, p[1] / 2]);
      const o = u([0, 0]), ua = u(A), ub = u(B);
      b.quad(V(0, y, 0), V(B[0], y, B[1]), V(A[0], y, A[1]), V(A[0], y, A[1]), mat, [...o, ...ub, ...ua, ...ua], V(0, 1, 0));
    }
  };
  const rim = ring(1, 0, 0);
  cap(rim, 0, ground, ([x, z]) => [(x + 10) / 20, 1 - (z + 10) / 20]);
  band(rim, 0, ring(0.985, 1, 0.1), -0.55, M.lip);
  band(ring(0.955, 2, 0.2), -0.45, ring(0.9, 3, 0.4), -1.35, M.soil, 0.2);
  const steps = [[0.96, -1.2, 0.8, -2.5, 0, 0], [0.76, -2.3, 0.56, -3.7, -0.4, 0.3], [0.5, -3.5, 0.27, -5.2, -0.7, 0.5], [0.2, -5.0, 0.03, -6.7, -0.8, 0.6]];
  steps.forEach(([s0, y0, s1, y1, dx, dz], n) => {
    const top = ring(s0, 10 + n, 0.9 * s0, dx, dz);
    band(top, y0, ring(s1, 20 + n, 0.9 * s1, dx * 1.3, dz * 1.3), y1, M.rock, 0.5);
    cap(top, y0, M.rock);
  });
  // Broken-off fangs of rock under the slab, and three crumbs that never fell.
  for (const [x, z, r, y0, y1] of [[4.6, 3.6, 1.5, -2.1, -4.9], [5.4, -3.4, 1.3, -2.0, -4.4], [-5.8, 2.6, 1.4, -2.2, -4.6], [-4.0, -5.2, 1.5, -2.0, -5.0], [1.6, 5.8, 1.1, -2.1, -4.0], [0.6, -6.4, 1.0, -2.0, -4.1], [-1.8, 5.6, 0.9, -2.2, -3.9]]) {
    const g = new THREE.CylinderGeometry(r, 0.12, y0 - y1, 6).toNonIndexed(); g.computeVertexNormals();
    b.geo(g, M.rock, x, (y0 + y1) / 2, z, 0, x, 0, 2, (y0 - y1) / 4);
  }
  // Vines and roots over the edge.
  const hang = (name, angle, y, inset = 0) => {
    const s = ATLAS.at[name], w = s.w * PX_W / 2 * 1.2, h = s.h * PX_H, [cx, cz] = rimPoint(angle, inset - 0.06), tx = -sin(angle), tz = cos(angle);
    const [u0, v0, u1, v1] = s.uv;
    b.quad(V(cx + tx * w, y - h, cz + tz * w), V(cx - tx * w, y - h, cz - tz * w), V(cx - tx * w, y, cz - tz * w), V(cx + tx * w, y, cz + tz * w), ATLAS.sheet, [u0, v0, u1, v0, u1, v1, u0, v1], V(cos(angle), 0.6, sin(angle)).normalize());
  };
  // In groups with bare rock between them, rather than an even fringe.
  for (let i = 0; i < 34; i++) if (i % 7 < 5) hang(['vine+', 'vineB+', 'vineC+', 'vineB+'][(i * 5) % 4], i / 34 * TAU + hash(i, 3) * 0.12, -0.1);
  for (let i = 0; i < 24; i++) if (i % 5 > 1) hang(['root+', 'rootB+', 'rootC+'][i % 3], i / 24 * TAU + hash(i, 5) * 0.2, -1.0, 0.55);

  // Water.
  const n = 20;
  for (let i = 0; i < n; i++) {
    const p = (k) => { const a = k / n * TAU, r = POND.r * (1 + 0.08 * sin(3 * a)); return V(POND.x + cos(a) * r, 0.03, POND.z + sin(a) * r / 1.12); };
    const A = p(i), B = p(i + 1), u = (v) => [v.x / 2, -v.z / 2];
    b.quad(V(POND.x, 0.03, POND.z), B, A, A, M.water, [...u(V(POND.x, 0, POND.z)), ...u(B), ...u(A), ...u(A)], V(0, 1, 0));
  }
}

// Everything that sits on the grass. The tree, ladder and lantern poles go in the groups that
// setCutaway hides, so they never stand between the camera and the room.
function buildProps(B, colliders, loose) {
  const b = B.base;
  const block = (x0, z0, x1, z1, h = 1.2) => colliders.push(box3(x0, 0, z0, x1, h, z1));
  const around = (x, z, r, h) => block(x - r, z - r, x + r, z + r, h);

  // Pond: stones, reeds, lily pads, a plank to sit on.
  for (let i = 0; i < 15; i++) {
    const a = i / 15 * TAU, r = POND.r + 0.16; if (i === 2 || i === 3) continue;
    const s = 0.2 + 0.12 * hash(i, 2);
    b.at(POND.x + cos(a) * r, 0, POND.z + sin(a) * r / 1.12, () => b.box(-s, 0, -s * 0.8, s * 2, 0.12 + 0.12 * hash(i, 8), s * 1.6, [P.stone, P.stoneLight, STONE_MID][i % 3]), a);
  }
  for (const [x, z, s] of [[-6.35, 3.35, 0.26], [-5.75, 4.25, 0.2], [-6.55, 4.05, 0.17], [-5.45, 3.35, 0.15]]) {
    b.cyl(x, 0.05, z, s, 0.03, P.leafLight, { seg: 8 }); b.box(x - 0.02, 0.066, z, 0.05, 0.004, s, P.leafDark);
  }
  b.box(-6.4, 0.07, 3.29, 0.14, 0.1, 0.14, P.coralLight); b.box(-6.36, 0.15, 3.33, 0.06, 0.05, 0.06, P.mustardLight);
  for (const [x, z] of [[-7.1, 4.2], [-6.9, 4.65], [-7.3, 3.5], [-5.5, 4.95], [-6.6, 2.55]]) b.sprite('reed', x, 0, z, 1.25);
  for (const [a, c] of [[1.2, 0.5], [0.9, 0.85], [0.5, 1.1]]) colliders.push(box3(POND.x - a, 0, POND.z - c, POND.x + a, 1, POND.z + c));

  // Vegetable patch.
  const { x0, x1, z0, z1 } = PATCH, w = x1 - x0, d = z1 - z0;
  b.box(x0, 0, z0, w, 0.16, d, M.soil);
  for (const [x, z, bw, bd] of [[x0 - 0.1, z0 - 0.1, w + 0.2, 0.14], [x0 - 0.1, z1 - 0.04, w + 0.2, 0.14], [x0 - 0.1, z0, 0.14, d], [x1 - 0.04, z0, 0.14, d]]) b.box(x, 0, z, bw, 0.28, bd, M.planks);
  for (let r = 0; r < 4; r++) b.box(x0 + 0.12, 0.16, z0 + 0.18 + r * 0.52, w - 0.24, 0.08, 0.24, P.woodDark);
  for (let i = 0; i < 5; i++) { b.sprite('cabbage', x0 + 0.28 + i * 0.35, 0.22, z1 - 0.34, 0.75); b.sprite('carrot', x0 + 0.28 + i * 0.35, 0.2, z1 - 0.86, 0.85); }
  for (const [x, z, s] of [[4.75, 2.92, 0.24], [5.4, 2.85, 0.19], [5.95, 2.95, 0.25]]) { b.ball(x, 0.36, z, s, P.mustard, 0.8); b.ball(x, 0.36, z, s * 0.82, P.mustardLight, 1.02); b.box(x - 0.03, 0.3 + s, z - 0.03, 0.06, 0.12, 0.06, P.leafDark); b.sprite('blade', x + 0.25, 0.2, z + 0.05); }
  for (let i = 0; i < 4; i++) { const x = 4.65 + i * 0.47; b.sprite('bean', x, 0.16, 2.3, 1.5); b.beam(V(x, 0.1, 2.3), V(x + (i % 2 ? -0.3 : 0.3), 1.65, 2.3), 0.05, P.woodLight); }
  block(x0 - 0.1, z0 - 0.1, x1 + 0.1, z1 + 0.1);
  // Watering can.
  b.at(4.0, 0, 2.2, () => { b.cyl(0, 0.17, 0, 0.16, 0.32, P.verdigris, { seg: 8 }); b.beam(V(0.1, 0.12, 0), V(0.38, 0.36, 0), 0.06, P.verdigris); b.box(0.33, 0.33, -0.06, 0.1, 0.05, 0.12, P.seaLight); b.beam(V(-0.12, 0.34, 0), V(0.1, 0.46, 0), 0.04, P.seaDark); b.beam(V(-0.12, 0.34, 0), V(-0.22, 0.12, 0), 0.04, P.seaDark); }, 0.9);

  // Wheelbarrow, full of pumpkins.
  b.at(3.7, 0, 6.3, () => {
    b.with(new THREE.Matrix4().makeRotationZ(-0.06), () => {
      b.box(-0.45, 0.32, -0.32, 0.85, 0.08, 0.64, P.coralDark); b.box(-0.5, 0.36, -0.36, 0.95, 0.24, 0.07, P.coral); b.box(-0.5, 0.36, 0.29, 0.95, 0.24, 0.07, P.coral);
      b.box(0.39, 0.36, -0.36, 0.07, 0.24, 0.72, P.coral); b.box(-0.52, 0.36, -0.36, 0.07, 0.24, 0.72, P.coral);
      b.box(-1.05, 0.38, -0.3, 1.0, 0.06, 0.07, P.woodLight); b.box(-1.05, 0.38, 0.23, 1.0, 0.06, 0.07, P.woodLight);
      b.box(-0.35, 0, -0.28, 0.07, 0.34, 0.07, P.wood); b.box(-0.35, 0, 0.21, 0.07, 0.34, 0.07, P.wood);
    });
    b.cyl(0.62, 0.22, 0, 0.22, 0.1, P.woodDark, { seg: 10, rx: PI / 2 }); b.cyl(0.62, 0.22, 0, 0.12, 0.13, P.mustard, { seg: 8, rx: PI / 2 });
    b.ball(-0.2, 0.6, 0.08, 0.2, P.mustard, 0.85); b.ball(0.16, 0.6, -0.08, 0.22, P.mustardLight, 0.8); b.ball(-0.02, 0.74, -0.1, 0.13, P.seaLight, 0.9);
  }, 2.5);
  around(3.7, 6.3, 0.5);

  // Letterbox.
  b.at(-0.55, 0, 7.3, () => {
    b.box(-0.06, 0, -0.06, 0.12, 0.85, 0.12, M.bark); b.box(-0.2, 0.85, -0.3, 0.4, 0.28, 0.6, P.sea); b.cyl(0, 1.13, 0, 0.2, 0.6, P.sea, { seg: 10, rx: PI / 2 });
    b.box(-0.13, 0.89, 0.29, 0.26, 0.28, 0.02, P.woodDark);
    b.sprite('gold', 0.25, 0, 0.1); b.sprite('tuft', -0.2, 0, 0.15);
  }, 0.5);
  loose('flap', [-0.55, 0, 7.3], [0, 0.5, 0], [0, 0.88, 0.3], (b) => { b.box(-0.14, 0.88, 0.3, 0.28, 0.3, 0.03, P.seaDark); b.box(-0.1, 1.05, 0.31, 0.2, 0.05, 0.04, P.cream); });
  loose('flag', [-0.55, 0, 7.3], [0, 0.5, 0], [0.22, 1.02, -0.05], (b) => { b.box(0.2, 1.0, -0.08, 0.05, 0.42, 0.06, P.coral); b.box(0.2, 1.3, -0.08, 0.05, 0.14, 0.24, P.coral); });
  around(-0.55, 7.3, 0.2);

  // Crooked signpost.
  b.at(-2.0, 0, 6.6, () => {
    b.box(-0.07, 0, -0.07, 0.14, 2.15, 0.14, M.bark); b.box(-0.1, 2.12, -0.1, 0.2, 0.08, 0.2, P.woodDark);
    b.sprite('lamb', 0.2, 0, 0.12);
  }, 0.1, 0.03, 0.11);
  loose('arrows', [-2.0, 0, 6.6], [0.03, 0.1, 0.11], [0, 0, 0], (b) => {
    const arrow = (y, len, dir, ry, c, lc) => b.at(0, y, 0, () => {
      const x = dir > 0 ? -0.2 : -len + 0.2;
      b.box(x, 0, 0.07, len, 0.27, 0.07, c); b.box(dir > 0 ? x + len : x - 0.09, 0.06, 0.07, 0.09, 0.15, 0.07, c);
      for (let i = 0; i < 4; i++) b.box(x + 0.16 + i * 0.16, 0.1 + (i % 2) * 0.03, 0.135, 0.09, 0.06, 0.02, lc);
      b.box(x, 0, 0.0, len, 0.27, 0.075, c);
    }, ry);
    arrow(1.72, 0.95, 1, 0.5, P.mustard, P.woodDark); arrow(1.36, 0.85, -1, 0.95, P.cream, P.coralDark); arrow(1.02, 0.75, 1, 1.2, P.seaLight, P.seaDark);
  });
  around(-2.0, 6.6, 0.15);

  // Apple tree.
  const T = V(-6.9, 0, 0.1);
  { const b = B.left;
  b.at(T.x, 0, T.z, () => {
    b.cyl(0, 0.8, 0, 0.32, 1.7, M.bark, { top: 0.2, seg: 8, us: 2, vs: 1.7 });
    for (const a of [0.4, 2.3, 4.4]) b.beam(V(cos(a) * 0.5, 0.02, sin(a) * 0.5), V(0, 0.4, 0), 0.16, P.wood);
    b.beam(V(0, 1.4, 0), V(0.75, 2.3, 0.3), 0.15, M.bark); b.beam(V(0, 1.5, 0), V(-0.6, 2.4, 0.4), 0.14, M.bark); b.beam(V(0, 1.5, 0), V(0.1, 2.5, -0.7), 0.14, M.bark);
    const blobs = [[0, 3.1, 0, 1.15], [0.95, 2.65, 0.45, 0.8], [-0.9, 2.7, 0.5, 0.78], [0.15, 2.6, -0.95, 0.82], [0.2, 2.45, 0.95, 0.66], [-0.75, 3.3, -0.45, 0.7], [0.55, 3.65, -0.1, 0.72]];
    // Three layers of clumps: cool and dark low down, full green in the middle, warm on top.
    for (const [x, y, z, r] of blobs) {
      b.ball(x, y, z, r * 0.94, M.leaves, 0.85, 3);
      for (let i = 0; i < 6; i++) {
        const a = i / 6 * TAU + r * 9, e = 0.15 + (i % 2) * 0.6, cy = y + sin(e) * r * 0.72 - 0.45, up = (cy - 1.9) / 1.7;
        b.sprite(r > 0.75 && i % 3 ? 'crown' : 'crownB', x + cos(a) * r * 0.86 * cos(e), cy, z + sin(a) * r * 0.86 * cos(e), 1, up < 0.22 ? '#8fa2b4' : up < 0.55 ? '#c9d6c8' : null);
      }
    }
    for (const [x, z] of [[0.9, 0.9], [-0.3, 1.2], [1.2, -0.3]]) b.ball(x, 0.1, z, 0.11, P.coral);
    // Rope swing.
    b.box(0.62, 0.55, 0.88, 0.62, 0.06, 0.24, P.woodLight); b.beam(V(0.68, 0.58, 1), V(0.68, 2.3, 1), 0.04, P.sand); b.beam(V(1.18, 0.58, 1), V(1.18, 2.3, 1), 0.04, P.sand);
  });
  }
  for (const [x, y, z] of [[1.4, 2.4, 1.0], [0.5, 2.3, 1.55], [-0.6, 2.35, 1.2], [1.65, 2.8, 0.1], [-1.55, 2.6, 0.9], [0.8, 3.4, 0.8], [-0.3, 3.2, 1.15], [0.8, 2.4, -1.35], [-0.5, 2.5, -1.6], [-1.4, 3.1, -0.8], [1.2, 3.5, -0.6], [-1.7, 2.7, 0.1]]) {
    loose('apple', [T.x, 0, T.z], [0, 0, 0], [x, y, z], (b) => { b.ball(x, y, z, 0.13, P.coral); b.box(x - 0.02, y + 0.1, z - 0.02, 0.04, 0.09, 0.04, P.woodDark); }, 'left');
  }
  around(T.x, T.z, 0.35);

  // Telescope, aimed off the edge.
  b.at(7.95, 0, 1.15, () => {
    for (const a of [0.2, 2.3, 4.4]) b.beam(V(cos(a) * 0.42, 0, sin(a) * 0.42), V(0, 1.05, 0), 0.07, P.wood);
    b.box(-0.09, 1.0, -0.09, 0.18, 0.14, 0.18, P.mustardDark);
  }, -0.55);
  loose('scope', [7.95, 0, 1.15], [0, -0.55, 0], [0, 1.25, 0], (b) => {
    b.with(new THREE.Matrix4().makeRotationZ(-1.05).setPosition(0, 1.25, 0), () => {
      b.cyl(0, 0.1, 0, 0.13, 0.9, P.mustard, { seg: 10 }); b.cyl(0, 0.62, 0, 0.17, 0.26, P.mustardLight, { seg: 10 }); b.cyl(0, 0.76, 0, 0.13, 0.03, P.seaLight, { seg: 10 });
      b.cyl(0, -0.45, 0, 0.09, 0.26, P.mustardDark, { seg: 8 }); b.cyl(0, 0.2, 0, 0.145, 0.07, P.coralDark, { seg: 10 });
    });
  });
  around(7.95, 1.15, 0.28);

  // Behind the house: hives, woodpile, barrel, bench, ladder.
  for (const [x, z, c] of [[-6.2, -4.6, P.cream], [-5.3, -5.4, P.mustardLight]]) {
    b.at(x, 0, z, () => {
      for (const [sx, sz] of [[-0.28, -0.24], [0.2, -0.24], [-0.28, 0.16], [0.2, 0.16]]) b.box(sx, 0, sz, 0.08, 0.25, 0.08, P.wood);
      b.box(-0.36, 0.25, -0.32, 0.72, 0.34, 0.64, c); b.box(-0.33, 0.6, -0.29, 0.66, 0.3, 0.58, c); b.box(-0.38, 0.57, -0.34, 0.76, 0.05, 0.68, P.sand);
      b.box(-0.42, 0.9, -0.38, 0.84, 0.1, 0.76, P.coral); b.box(-0.3, 1.0, -0.26, 0.6, 0.05, 0.52, P.coralLight); b.box(-0.14, 0.32, 0.31, 0.28, 0.07, 0.03, P.woodDark); b.box(-0.18, 0.27, 0.32, 0.36, 0.03, 0.12, P.woodLight);
    }, 0.45);
    around(x, z, 0.42);
  }
  for (let r = 0; r < 4; r++) for (let i = 0; i < 7 - r; i++) {
    const x = -3.55 + i * 0.28 + r * 0.14, y = 0.14 + r * 0.235;
    b.cyl(x, y, -3.62, 0.135, 0.7, M.bark, { seg: 7, rx: PI / 2 }); b.cyl(x, y, -3.985, 0.105, 0.02, (i + r) % 3 ? P.sand : P.woodLight, { seg: 7, rx: PI / 2 });
  }
  block(-3.75, -4.0, -1.6, -3.2);
  b.cyl(3.9, 0.5, -3.75, 0.36, 1.0, M.bark, { top: 0.36, seg: 12, us: 4 }); for (const y of [0.2, 0.8]) b.cyl(3.9, y, -3.75, 0.385, 0.08, P.stoneDark, { seg: 12 }); b.cyl(3.9, 1.0, -3.75, 0.3, 0.02, P.verdigris, { seg: 12 });
  around(3.9, -3.75, 0.36);
  B.back.beam(V(0.2, 0, -4.0), V(0.2, 3.3, -3.24), 0.08, P.woodLight); B.back.beam(V(0.75, 0, -4.0), V(0.75, 3.3, -3.24), 0.08, P.woodLight); for (let i = 1; i < 10; i++) B.back.box(0.2, i * 0.34, -3.96 + i * 0.078, 0.55, 0.06, 0.06, P.sand);
  block(0.1, -4.05, 0.85, -3.2);
  // Crates and a sack of potatoes by the tower.
  b.at(-1.05, 0, 0.25, () => {
    b.box(6.0, 0, -4.2, 0.75, 0.7, 0.7, M.planks); b.box(6.75, 0, -3.95, 0.55, 0.5, 0.55, M.planks); b.at(6.35, 0.7, -3.85, () => { b.box(-0.25, 0, -0.25, 0.5, 0.45, 0.5, P.woodLight); b.box(-0.27, 0.3, -0.27, 0.54, 0.06, 0.54, P.wood); b.ball(-0.1, 0.48, 0, 0.11, P.coral); b.ball(0.1, 0.48, 0.08, 0.11, P.coralLight); b.ball(0.05, 0.48, -0.12, 0.11, P.mustardLight); }, 0.3);
    b.ball(5.6, 0.25, -4.0, 0.3, P.sand, 0.95); b.box(5.52, 0.48, -4.08, 0.16, 0.12, 0.16, P.woodLight);
  });
  block(4.25, -3.97, 6.27, -3.1);
  // Bench on the left wall.
  b.box(-4.75, 0.38, -2.7, 0.42, 0.07, 1.4, M.planks); b.box(-4.33, 0.55, -2.7, 0.07, 0.35, 1.4, M.planks); for (const z of [-2.6, -1.5]) b.box(-4.7, 0, z, 0.36, 0.38, 0.1, P.wood);
  b.box(-4.68, 0.45, -2.5, 0.3, 0.12, 0.36, P.coral); b.box(-4.68, 0.45, -1.75, 0.2, 0.24, 0.2, P.stoneLight);
  block(-4.78, -2.72, -4.2, -1.28);

  // Washing line posts (cloth is animated separately).
  for (const x of [-2.6, 2.4]) { b.box(x - 0.06, 0, -6.46, 0.12, 2.0, 0.12, M.bark); b.box(x - 0.06, 1.86, -6.75, 0.12, 0.1, 0.7, P.wood); around(x, -6.4, 0.12); }
  for (const dz of [-6.7, -6.12]) { let a = V(-2.6, 1.95, dz); for (let i = 1; i <= 8; i++) { const c = V(-2.6 + i * 0.625, 1.95 - 0.2 * sin(i / 8 * PI), dz); b.beam(a, c, 0.035, [M.softSolid, P.cream]); a = c; } }
  b.at(2.9, 0, -5.9, () => { b.cyl(0, 0.17, 0, 0.26, 0.34, P.sand, { top: 0.33, seg: 10 }); b.ball(0, 0.33, 0, 0.25, P.white, 0.5); b.box(-0.05, 0.38, 0.02, 0.2, 0.1, 0.15, P.coralLight); });

  // Mooring post with a coil of rope at the end of the path.
  b.at(1.65, 0, 7.9, () => { b.cyl(0, 0.3, 0, 0.13, 0.6, P.wood, { seg: 8 }); b.cyl(0, 0.62, 0, 0.17, 0.08, P.mustard, { seg: 8 }); for (let i = 0; i < 3; i++) b.cyl(0, 0.2 + i * 0.09, 0, 0.18, 0.07, i % 2 ? P.sand : P.cream, { seg: 8 }); b.cyl(0.34, 0.05, -0.1, 0.24, 0.1, P.sand, { seg: 10 }); b.cyl(0.34, 0.11, -0.1, 0.14, 0.04, P.woodLight, { seg: 8 }); });
  around(1.65, 7.9, 0.18);

  // Fence runs, following the rim, with a few pickets missing.
  for (const [a0, a1] of [[0.32, 1.12], [2.0, 2.62], [3.3, 4.05], [4.5, 5.5]]) {
    const n = round((a1 - a0) * 8.2 / 0.85); let prev = null;
    for (let i = 0; i <= n; i++) {
      const a = a0 + (a1 - a0) * i / n, [x, z] = rimPoint(a, 0.42), lean = (hash(i, a0) - 0.5) * 0.12, h = 0.72 + hash(i, 12) * 0.14;
      b.at(x, 0, z, () => { b.box(-0.06, -0.05, -0.06, 0.12, h, 0.12, P.cream); b.box(-0.08, h - 0.06, -0.08, 0.16, 0.06, 0.16, P.white); }, -a, 0, lean);
      if (prev && hash(i, a1) > 0.14) for (const y of [0.3, 0.56]) b.beam(V(prev[0], y, prev[1]), V(x, y + lean * 0.4, z), 0.07, P.sand);
      prev = [x, z];
    }
  }

  // Garden lantern poles.
  for (const [x, z] of POLES) { B.roof.box(x - 0.06, 0, z - 0.06, 0.12, 4.1, 0.12, M.bark); B.roof.box(x - 0.09, 4.08, z - 0.09, 0.18, 0.08, 0.18, P.mustard); around(x, z, 0.12); }

  // Planting. Clusters by hand first, then loose grass wherever nothing else stands.
  const beds = {
    red: [[-3.6, 3.55], [-2.9, 3.6], [1.8, 3.6], [-4.6, 2.6], [5.3, 0.6], [-7.6, 2.3], [-1.3, 7.7], [2.9, -7.4]],
    gold: [[-2.2, 3.5], [2.5, 3.55], [3.8, 3.45], [5.9, 0.6], [-5.6, 6.3], [2.6, 7.6], [-7.7, -2.4], [-0.6, -7.7], [7.6, -2.8]],
    white: [[-3.2, 3.8], [3.2, 3.6], [-4.5, -0.6], [-4.6, 0.6], [5.8, 5.6], [-6.4, 5.4], [7.9, 0.0], [-4.2, -6.9], [4.3, -6.2]],
    lilac: [[-1.8, 3.8], [1.9, 4.0], [-4.5, 1.5], [4.6, 0.7], [-3.1, 7.4], [6.9, 5.0], [-7.9, 0.9], [1.3, -7.3], [5.1, -5.6]],
    bush: [[-4.0, 3.6], [4.35, 3.3], [4.55, 1.0], [-4.6, -3.4], [2.8, -3.5], [2.2, -3.55], [7.4, -0.6], [-1.2, -3.5]],
    berry: [[-2.55, 3.65], [2.9, 3.75], [-4.55, 3.1], [1.4, -3.6], [6.9, 0.3], [-0.4, -3.55]],
    shroom: [[-7.5, -0.7], [-6.2, -0.8], [-7.6, 0.7], [4.9, -3.4], [-2.4, 7.6]],
    lamb: [[4.0, 0.7], [-3.9, 4.2], [-5.2, -4.2], [3.4, -6.9], [-7.3, 3.0]],
  };
  B.beds = beds;
  for (const [k, list] of Object.entries(beds)) for (const [x, z] of list) b.sprite(k, x, 0, z, k === 'bush' || k === 'berry' ? 1.15 : 1);
  const clear = (x, z) => pathDist(x, z) > 0.75 && hypot(x - POND.x, z - POND.z) > 1.75 && !(abs(x) < 4.4 && abs(z) < 3.4) && hypot(x - L.tower.x, z - L.tower.z) > 1.75
    && !(x > x0 - 0.3 && x < x1 + 0.3 && z > z0 - 0.3 && z < z1 + 0.3) && !(abs(x) < 1.9 && z > 3 && z < 5.2) && hypot(x - L.spawn.x, z - L.spawn.z) > 0.5 && hypot(x + 4.45, z - 6.1) > 0.95;
  for (let i = 0; i < 170; i++) {
    const a = hash(i, 41) * TAU, r = Math.sqrt(hash(i, 42)) * (rimAt(a) - 0.25), x = cos(a) * r, z = sin(a) * r;
    if (clear(x, z)) b.sprite(i % 11 === 0 ? 'white' : i % 17 === 0 ? 'gold' : i % 3 ? 'blade' : 'tuft', x, 0, z, 0.9);
  }
  for (let i = 0; i < 70; i++) { const [x, z] = rimPoint(i / 70 * TAU + hash(i, 9) * 0.05, 0.1 + hash(i, 10) * 0.12); b.sprite(i % 9 === 4 ? 'lilac' : i % 5 ? 'tuft' : 'bush', x, -0.05, z, 1.05); }
}

const POLES = [[-3.2, 5.0], [3.9, 5.3]];

// ------------------------------------------------------------------ cottage shell

// A wall seen from outside: local x runs left to right, y up, z outwards from the inner face.
const wallFrame = (ry, half) => new THREE.Matrix4().makeRotationY(ry).multiply(new THREE.Matrix4().makeTranslation(0, 0, half));
const WALLS = {
  front: { ry: 0, half: 3, u0: -4.2, u1: 4.2 }, back: { ry: PI, half: 3, u0: -4.2, u1: 4.2 },
  right: { ry: PI / 2, half: 4, u0: -3, u1: 3 }, left: { ry: -PI / 2, half: 4, u0: -3, u1: 3 },
};
const T = L.wallT;

function wallPanel(b, u0, u1, holes) {
  const us = [...new Set([u0, u1, ...holes.flatMap((h) => [h[0], h[1]])])].sort((a, c) => a - c);
  const ys = [...new Set([L.floorY, L.wallTop, ...holes.flatMap((h) => [h[2], h[3]])])].sort((a, c) => a - c);
  const inner0 = max(u0, -4), inner1 = min(u1, 4);
  for (let i = 0; i < us.length - 1; i++) for (let j = 0; j < ys.length - 1; j++) {
    const [a, c, y0, y1] = [us[i], us[i + 1], ys[j], ys[j + 1]];
    if (holes.some((h) => a >= h[0] && c <= h[1] && y0 >= h[2] && y1 <= h[3])) continue;
    b.box(a, y0, 0, c - a, y1 - y0, T, M.sea, { px: null, nx: null, py: null, ny: null, nz: null });
    const ia = max(a, inner0), ic = min(c, inner1);
    if (ic > ia) b.box(ia, y0, 0, ic - ia, y1 - y0, T, M.inner, { px: null, nx: null, py: null, ny: null, pz: null });
  }
  b.box(u0, L.wallTop - 0.02, 0, u1 - u0, 0.02, T, P.plumDark);
  b.box(u0, L.floorY, 0, 0.01, L.wallTop - L.floorY, T, P.cream); b.box(u1 - 0.01, L.floorY, 0, 0.01, L.wallTop - L.floorY, T, P.cream);
  // Corner boards, skirting and a frieze under the eaves.
  b.box(u0, L.floorY, T, 0.22, 4.75, 0.05, P.cream); b.box(u1 - 0.22, L.floorY, T, 0.22, 4.75, 0.05, P.cream);
  b.box(u0, L.floorY, T, u1 - u0, 0.2, 0.07, CREAM_LOW); b.box(u0, 4.62, T, u1 - u0, 0.2, 0.06, P.cream);
}

function windowUnit(b, u0, u1, y0, y1, { shutters = false, flowers = null } = {}) {
  const w = u1 - u0, h = y1 - y0, f = 0.11;
  for (const [x, y, fw, fh] of [[u0 - f, y0, f, h], [u1, y0, f, h], [u0 - f, y1, w + 2 * f, f]]) b.box(x, y, -0.05, fw, fh, T + 0.12, P.cream);
  b.box(u0 - f - 0.06, y0 - 0.1, -0.12, w + 2 * f + 0.12, 0.1, T + 0.28, P.white);
  b.box(u0 - f - 0.04, y1 + f, T, w + 2 * f + 0.08, 0.07, 0.14, P.coral);
  const uv = [0, 0, 1, 0, 1, 1, 0, 1], z = 0.1;
  b.quad(V(u0, y0, z), V(u1, y0, z), V(u1, y1, z), V(u0, y1, z), w < 1.2 ? M.paneSmall : M.paneOut, uv);
  b.quad(V(u1, y0, z - 0.01), V(u0, y0, z - 0.01), V(u0, y1, z - 0.01), V(u1, y1, z - 0.01), M.paneIn, uv);
  b.box((u0 + u1) / 2 - 0.035, y0, 0.05, 0.07, h, 0.1, P.cream); b.box(u0, y0 + h * 0.55, 0.05, w, 0.07, 0.1, P.cream);
  if (shutters) for (const x of [u0 - f - 0.5, u1 + f + 0.04]) {
    b.box(x, y0 - 0.02, T, 0.46, h + 0.1, 0.07, P.coral); b.box(x + 0.07, y0 + 0.08, T + 0.06, 0.32, h * 0.4, 0.03, P.coralDark); b.box(x + 0.07, y0 + h * 0.55, T + 0.06, 0.32, h * 0.4, 0.03, P.coralDark);
    b.box(x + 0.19, y0 + h * 0.7, T + 0.08, 0.08, 0.14, 0.03, P.mustardLight);
  }
  if (flowers) {
    b.box(u0 - 0.05, y0 - 0.36, T + 0.05, w + 0.1, 0.28, 0.32, M.planks); b.box(u0, y0 - 0.1, T + 0.08, w, 0.03, 0.26, P.woodDark);
    flowers.forEach((k, i) => b.sprite(k, u0 + (i + 0.5) * w / flowers.length, y0 - 0.12, T + 0.21, 0.72));
  }
}

function porthole(b, u, y, r, inside = true) {
  b.geo(new THREE.CylinderGeometry(r + 0.13, r + 0.13, T + 0.14, 18), P.cream, u, y, T / 2, PI / 2);
  b.geo(new THREE.CylinderGeometry(r, r, T + 0.17, 18), P.mustardLight, u, y, T / 2, PI / 2);
  for (const [z, s, m] of [[T + 0.095, 1, M.paneOut], [-0.095, -1, M.paneIn]]) { if (s < 0 && !inside) continue; b.geo(new THREE.CircleGeometry(r - 0.02, 18), m, u, y, z, 0, s < 0 ? PI : 0); }
  for (const z of [T + 0.08, -0.12]) { if (z < 0 && !inside) continue; b.box(u - 0.035, y - r, z, 0.07, r * 2, 0.04, P.cream); b.box(u - r, y - 0.035, z, r * 2, 0.07, 0.04, P.cream); }
}

const PROFILE = [[3.6, 4.72], [2.2, 6.45], [0, 7.5], [-2.2, 6.45], [-3.6, 4.72]]; // gambrel, as [z, y]
const roofY = (z) => { z = abs(z); return z > 2.2 ? 6.45 - (z - 2.2) / 1.4 * 1.73 : 7.5 - z / 2.2 * 1.05; };

function buildRoof(b) {
  const x0 = -4.55, x1 = 4.55, th = 0.2;
  let run = 0;
  for (let i = 0; i < 4; i++) {
    const [za, ya] = PROFILE[i], [zb, yb] = PROFILE[i + 1], len = hypot(zb - za, yb - ya), ny = (za - zb) / len, nz = (yb - ya) / len;
    const o = (z, y) => [z - nz * th, y - ny * th], [zc, yc] = o(za, ya), [zd, yd] = o(zb, yb), up = i < 2;
    const v = up ? [0, len] : [len, 0], su = TEXELS / M.plum.w, sv = TEXELS / M.plum.h;
    b.quad(V(x0, ya, za), V(x1, ya, za), V(x1, yb, zb), V(x0, yb, zb), M.plum, up ? [x0 * su, 0, x1 * su, 0, x1 * su, len * sv, x0 * su, len * sv] : [-x0 * su, len * sv, -x1 * su, len * sv, -x1 * su, 0, -x0 * su, 0]);
    b.quad(V(x0, yd, zd), V(x1, yd, zd), V(x1, yc, zc), V(x0, yc, zc), P.woodDark);
    for (const [x, s] of [[x1, 1], [x0, -1]]) { // barge boards
      const q = [V(x, yc, zc), V(x, yd, zd), V(x, yb, zb), V(x, ya, za)];
      b.quad(...(s > 0 ? q : q.reverse()), P.cream);
      b.beam(V(x + s * 0.03, ya + 0.02, za), V(x + s * 0.03, yb + 0.02, zb), 0.13, P.mustard);
    }
    run += len; void v; void run;
  }
  b.box(x0, 4.6, 3.5, x1 - x0, 0.14, 0.12, P.cream); b.box(x0, 4.6, -3.62, x1 - x0, 0.14, 0.12, P.cream);
  b.box(x0, 7.44, -0.12, x1 - x0, 0.14, 0.24, P.plumDark);
  for (const z of [2.2, -2.2]) b.box(x0, 6.38, z - 0.07, x1 - x0, 0.12, 0.14, P.plumLight);
  // Gables.
  for (const side of ['right', 'left']) b.with(wallFrame(WALLS[side].ry, 4), () => {
    const pts = [[-3.2, 5], [3.2, 5], [2.18, 6.3], [0, 7.34], [-2.18, 6.3]];
    const f = ([u, y]) => [u * TEXELS / M.sea.w, y * TEXELS / M.sea.h];
    for (const [i, j, k] of [[0, 1, 2], [0, 2, 4], [4, 2, 3]]) {
      const [A, B, C] = [pts[i], pts[j], pts[k]];
      b.tri(V(A[0], A[1], T), V(B[0], B[1], T), V(C[0], C[1], T), M.sea, [...f(A), ...f(B), ...f(C), ...f(C)]);
      b.tri(V(B[0], B[1], 0), V(A[0], A[1], 0), V(C[0], C[1], 0), P.woodLight, null);
    }
    b.box(-3.2, 4.95, T, 6.4, 0.13, 0.09, P.cream);
    porthole(b, 0, 6.05, 0.42, false);
    b.box(-1.9, 5.3, T, 0.09, 0.9, 0.05, P.cream); b.box(1.81, 5.3, T, 0.09, 0.9, 0.05, P.cream);
  });
  // Dormers, one each side.
  const dormer = (x, s) => b.at(x, 0, 0, () => {
    b.box(-0.62, 5.2, 1.9, 1.24, 1.05, 1.4, M.sea); b.box(-0.68, 5.12, 3.24, 1.36, 0.12, 0.14, P.white);
    b.box(-0.45, 5.3, 3.3, 0.9, 0.85, 0.05, P.cream);
    b.quad(V(-0.35, 5.36, 3.36), V(0.35, 5.36, 3.36), V(0.35, 6.06, 3.36), V(-0.35, 6.06, 3.36), M.paneSmall);
    b.box(-0.03, 5.36, 3.34, 0.06, 0.7, 0.05, P.cream); b.box(-0.35, 5.7, 3.34, 0.7, 0.06, 0.05, P.cream);
    b.tri(V(-0.62, 6.25, 3.3), V(0.62, 6.25, 3.3), V(0, 6.85, 3.3), P.mustard, null); b.box(-0.09, 6.38, 3.29, 0.18, 0.18, 0.04, P.cream);
    for (const k of [-1, 1]) {
      const a = [V(0, 6.98, 3.5), V(0.82, 6.18, 3.5), V(0.82, 6.18, 1.6), V(0, 6.98, 0.9)];
      if (k > 0) b.quad(a[0], a[1], a[2], a[3], M.plum, [0, 2, 0, 0, 1, 0, 1.2, 2].map((q) => q * 0.3)); else b.quad(...a.map((v) => V(-v.x, v.y, v.z)).reverse(), M.plum, [1.2, 2, 1, 0, 0, 0, 0, 2].map((q) => q * 0.3));
      b.beam(V(0, 7.0, 3.52), V(k * 0.86, 6.16, 3.52), 0.13, P.cream);
    }
  }, s > 0 ? 0 : PI);
  dormer(-2.35, 1); dormer(2.35, -1);
  // Mended roof: odd-coloured patches and a skylight.
  const onSlope = (x, z, w, h, mat, lift = 0.04) => { const dz = 0.45 * h, y = roofY; const s = z > 0 ? 1 : -1; const A = V(x - s * w / 2, y(z + s * dz) + lift, z + s * dz + s * lift), B = V(x + s * w / 2, A.y, A.z), C = V(B.x, y(z - s * dz) + lift, z - s * dz + s * lift), D = V(A.x, C.y, C.z); const u = mat.w && mat !== M.paneIn ? w * TEXELS / mat.w : 1, t = mat.w && mat !== M.paneIn ? h * TEXELS / mat.h : 1; b.quad(A, B, C, D, mat, [0, 0, u, 0, u, t, 0, t]); };
  onSlope(2.5, 1.15, 1.35, 1.25, P.cream, 0.05); onSlope(2.5, 1.15, 1.15, 1.02, M.paneIn, 0.08);
  onSlope(0.9, 2.9, 0.62, 0.8, M.sea, 0.05); onSlope(1.35, 2.65, 0.5, 0.6, M.planks, 0.06);
  onSlope(-3.3, 1.2, 0.8, 0.8, M.sea, 0.05); onSlope(-1.2, -2.85, 0.75, 0.8, M.sea, 0.05); onSlope(-2.9, -1.2, 0.8, 0.8, M.planks, 0.05);
  // Tin stove pipe, a bit bent.
  b.cyl(3.3, 7.35, -1.0, 0.17, 1.2, P.stoneDark, { seg: 8 }); b.at(3.3, 7.95, -1.0, () => { b.cyl(0, 0.3, 0, 0.16, 0.6, P.stone, { seg: 8 }); b.cyl(0, 0.05, 0, 0.2, 0.08, P.mustardDark, { seg: 8 }); b.cyl(0, 0.72, 0, 0.3, 0.16, P.stoneDark, { top: 0.06, seg: 8 }); }, 0, 0, -0.2);

  // Winch deck.
  for (const [x, z] of [[-1.55, 0.85], [1.45, 0.85], [-1.55, -0.95], [1.45, -0.95]]) b.box(x, 6.75, z, 0.1, 1.5, 0.1, P.wood);
  b.box(-1.65, 7.58, -1.0, 3.3, 0.12, 2.0, M.planks); b.box(-1.7, 7.5, 0.98, 3.4, 0.2, 0.06, P.cream); b.box(-1.7, 7.5, -1.04, 3.4, 0.2, 0.06, P.cream);
  for (const z of [0.86, -0.94]) b.box(-1.55, 8.18, z, 3.1, 0.08, 0.08, P.woodLight);
  b.box(-1.55, 8.18, -0.94, 0.08, 0.08, 1.86, P.woodLight);
  for (const x of [-0.95, 0.55]) { b.box(x, 7.7, 0.1, 0.1, 0.62, 0.5, P.woodDark); b.box(x, 8.3, 0.25, 0.1, 0.16, 0.2, P.mustardDark); }
  b.at(1.15, 7.7, -0.55, () => { b.box(-0.2, 0, -0.2, 0.4, 0.34, 0.4, P.coralDark); b.box(-0.22, 0.34, -0.22, 0.44, 0.06, 0.44, P.coral); b.box(-0.05, 0.4, -0.03, 0.1, 0.12, 0.06, P.mustardLight); }, 0.4);
  b.at(-1.2, 7.7, -0.5, () => { for (let i = 0; i < 3; i++) b.cyl(0, 0.06 + i * 0.1, 0, 0.27 - i * 0.03, 0.09, i % 2 ? P.cream : P.sand, { seg: 9 }); });
  // Mast.
  const [mx, mz] = MAST;
  b.cyl(mx, 9.2, mz, 0.14, 3.4, M.bark, { top: 0.1, seg: 8, us: 1, vs: 3 });
  for (const y of [7.8, 8.6, 9.4]) b.cyl(mx, y, mz, 0.17, 0.12, P.mustard, { seg: 8 });
  b.box(mx - 0.95, 9.75, mz - 0.05, 1.9, 0.1, 0.1, P.wood); b.box(mx - 0.05, 9.95, mz - 0.75, 0.1, 0.1, 1.5, P.wood);
  for (const k of [-1, 1]) { b.beam(V(mx + k * 0.9, 9.75, mz), V(mx, 9.05, mz), 0.05, P.sand); b.box(mx + k * 0.9 - 0.06, 9.7, mz - 0.08, 0.12, 0.2, 0.16, P.mustard); b.box(mx - 0.08, 9.9, mz + k * 0.7 - 0.06, 0.16, 0.2, 0.12, P.mustard); }
  b.cyl(mx, 10.85, mz, 0.24, 0.12, P.mustard, { seg: 10 }); b.cyl(mx, 10.95, mz, 0.18, 0.1, P.mustardLight, { seg: 10 });
}

const MAST = [0.1, -0.35], MAST_TOP = V(0.1, 10.85, -0.35);

// The wire and caps go into b; the lamps come back as a builder of their own, so a string can be switched.
function lanternString(b, from, to, sag, n, start = 0) {
  const lamps = new Builder();
  const at = (k) => V(from.x + (to.x - from.x) * k, from.y + (to.y - from.y) * k - sag * 4 * k * (1 - k), from.z + (to.z - from.z) * k);
  let a = at(0); const seg = n * 2;
  for (let i = 1; i <= seg; i++) { const c = at(i / seg); b.beam(a, c, 0.035, [M.softSolid, P.woodDark]); a = c; }
  const cols = [[P.coral, P.coralLight], [P.mustardLight, P.glow], [P.seaLight, P.mint], [P.coralLight, P.cream], [P.plumLight, P.lilac]];
  for (let i = 0; i < n; i++) {
    const p = at((i + 0.5) / n), [c, lit] = cols[(i + start) % cols.length], big = (i + start) % 3 === 0 ? 1.25 : 1, s = 0.12 * big;
    b.box(p.x - 0.02, p.y - 0.07, p.z - 0.02, 0.04, 0.07, 0.04, P.woodDark); b.box(p.x - s * 0.6, p.y - 0.11, p.z - s * 0.6, s * 1.2, 0.04, s * 1.2, P.mustardDark);
    lamps.box(p.x - s, p.y - 0.11 - s * 2.1, p.z - s, s * 2, s * 2.1, s * 2, [M.glow, c]); lamps.box(p.x - s * 1.06, p.y - 0.11 - s * 1.5, p.z - s * 1.06, s * 2.12, s * 0.8, s * 2.12, [M.glow, lit]);
    b.box(p.x - s * 0.6, p.y - 0.15 - s * 2.1, p.z - s * 0.6, s * 1.2, 0.04, s * 1.2, P.mustardDark);
  }
  return lamps;
}

function buildShell(G, colliders) {
  // Foundation (flush with the inside floor, always visible).
  const s = G.base;
  for (const [x, z, w, d] of [[-4.3, 3, 8.6, 0.3], [-4.3, -3.3, 8.6, 0.3], [-4.3, -3, 0.3, 6], [4, -3, 0.3, 6]]) s.box(x, 0, z, w, L.floorY, d, M.stone);

  const { front, back, left, right } = G, D = L.door;
  const wall = (name, holes, fn) => G[name].with(wallFrame(WALLS[name].ry, WALLS[name].half), (b) => { wallPanel(b, WALLS[name].u0, WALLS[name].u1, holes); fn(b); });
  wall('front', [[-3.1, -1.7, 1.25, 2.55], [1.7, 3.1, 1.25, 2.55], [-2.9, -1.9, 3.7, 4.6], [1.9, 2.9, 3.7, 4.6], [D.minX, D.maxX, L.floorY, L.floorY + D.height]], (b) => {
    windowUnit(b, -3.1, -1.7, 1.25, 2.55, { shutters: true, flowers: ['red', 'gold', 'white', 'red'] }); windowUnit(b, 1.7, 3.1, 1.25, 2.55, { shutters: true, flowers: ['gold', 'lilac', 'red', 'white'] });
    windowUnit(b, -2.9, -1.9, 3.7, 4.55); windowUnit(b, 1.9, 2.9, 3.7, 4.55);
    const y1 = L.floorY + D.height;
    b.box(D.minX - 0.14, L.floorY, -0.05, 0.14, D.height, T + 0.12, P.cream); b.box(D.maxX, L.floorY, -0.05, 0.14, D.height, T + 0.12, P.cream); b.box(D.minX - 0.14, y1, -0.05, 1.48, 0.15, T + 0.14, P.cream);
    // Porch roof on brackets and posts.
    const rx0 = -1.75, rx1 = 1.75, za = T, zb = 1.95, ya = 3.35, yb = 2.72;
    b.quad(V(rx0, yb, zb), V(rx1, yb, zb), V(rx1, ya, za), V(rx0, ya, za), M.plum, [0, 0, 0.875, 0, 0.875, 0.525, 0, 0.525]);
    b.quad(V(rx0, ya - 0.12, za), V(rx1, ya - 0.12, za), V(rx1, yb - 0.12, zb), V(rx0, yb - 0.12, zb), P.woodDark);
    b.quad(V(rx1, yb - 0.12, zb), V(rx1, ya - 0.12, za), V(rx1, ya, za), V(rx1, yb, zb), P.cream); b.quad(V(rx0, ya - 0.12, za), V(rx0, yb - 0.12, zb), V(rx0, yb, zb), V(rx0, ya, za), P.cream);
    b.box(rx0, yb - 0.16, zb - 0.06, rx1 - rx0, 0.18, 0.1, P.cream); for (let i = 0; i < 9; i++) b.box(rx0 + 0.1 + i * 0.4, yb - 0.27, zb - 0.02, 0.2, 0.12, 0.05, i % 2 ? P.mustard : P.cream);
    b.box(rx0, ya - 0.02, za, rx1 - rx0, 0.1, 0.12, P.cream);
    for (const x of [-1.5, 1.36]) { b.box(x, L.floorY, 1.62, 0.14, 2.35, 0.14, P.cream); b.box(x - 0.04, L.floorY, 1.58, 0.22, 0.2, 0.22, P.sand); b.box(x - 0.04, 2.36, 1.58, 0.22, 0.12, 0.22, P.sand); }
    for (const [x, w] of [[-1.5, 0.65], [0.85, 0.65]]) { b.box(x, 0.95, 1.65, w, 0.08, 0.08, P.cream); for (let i = 0; i < 3; i++) b.box(x + 0.16 + i * 0.18, L.floorY, 1.67, 0.05, 0.7, 0.05, P.cream); }
    // House name board: a little winch wheel, not letters.
    b.box(-0.42, 2.62, T + 0.02, 0.84, 0.3, 0.06, P.woodLight); b.cyl(0, 2.77, T + 0.1, 0.12, 0.05, P.mustard, { seg: 8, rx: PI / 2 }); b.box(-0.32, 2.74, T + 0.08, 0.14, 0.06, 0.02, P.woodDark); b.box(0.18, 2.74, T + 0.08, 0.14, 0.06, 0.02, P.woodDark);
    // Porch lamp.
    b.box(0.86, 2.1, T, 0.06, 0.06, 0.2, P.mustardDark); b.box(0.8, 1.8, T + 0.1, 0.18, 0.26, 0.18, [M.glow, P.glow]); b.box(0.77, 2.05, T + 0.07, 0.24, 0.07, 0.24, P.mustardDark);
    // Hanging basket.
    b.box(-1.3, 2.35, 1.0, 0.02, 0.4, 0.02, P.sand); b.ball(-1.29, 2.2, 1.0, 0.17, P.wood, 0.8); b.sprite('lilac', -1.29, 2.18, 1.0, 0.7);
  });
  wall('back', [[1.7, 3.1, 1.25, 2.55], [1.9, 2.9, 3.7, 4.6], [-2.3, -1.3, 3.4, 4.5]], (b) => {
    windowUnit(b, 1.7, 3.1, 1.25, 2.55, { shutters: true }); windowUnit(b, 1.9, 2.9, 3.7, 4.55); windowUnit(b, -2.3, -1.3, 3.4, 4.45, { flowers: ['white', 'red', 'gold'] });
    // Trellis with a climber.
    for (let i = 0; i < 4; i++) b.box(-3.75 + i * 0.32, 0.45, T + 0.02, 0.05, 2.7, 0.05, P.sand); for (let i = 0; i < 6; i++) b.box(-3.8, 0.7 + i * 0.44, T + 0.04, 1.1, 0.05, 0.05, P.sand);
    for (const [u, y, k] of [[-3.6, 0.4, 'bush'], [-3.1, 0.7, 'berry'], [-3.5, 1.1, 'berry'], [-3.2, 1.5, 'bush'], [-3.6, 1.8, 'bush'], [-3.1, 2.2, 'berry'], [-3.4, 2.6, 'bush']]) b.sprite(k, u, y, T + 0.18, 0.9);
    // Round thermometer-barometer.
    b.cyl(0.95, 2.6, T + 0.05, 0.26, 0.08, P.mustard, { seg: 12, rx: PI / 2 }); b.cyl(0.95, 2.6, T + 0.1, 0.19, 0.03, P.cream, { seg: 12, rx: PI / 2 }); b.box(0.93, 2.6, T + 0.11, 0.05, 0.15, 0.02, P.coralDark);
  });
  wall('right', [[-2.0, -0.6, 1.25, 2.55]], (b) => { windowUnit(b, -2.0, -0.6, 1.25, 2.55, { flowers: ['lilac', 'white', 'gold', 'lilac'] }); });
  wall('left', [[-0.7, 0.7, 1.25, 2.55]], (b) => {
    windowUnit(b, -0.7, 0.7, 1.25, 2.55, { shutters: true, flowers: ['white', 'red', 'lilac', 'gold'] }); porthole(b, 0, 3.95, 0.55);
    // Oars and a ring buoy, for a house that expects weather.
    b.beam(V(1.75, 0.9, T + 0.07), V(2.35, 3.3, T + 0.07), 0.07, P.woodLight); b.beam(V(2.3, 0.9, T + 0.07), V(1.75, 3.3, T + 0.07), 0.07, P.woodLight); b.box(2.24, 3.1, T + 0.04, 0.24, 0.6, 0.06, P.coral); b.box(1.6, 3.1, T + 0.04, 0.24, 0.6, 0.06, P.mustard);
  });

  // Porch deck, step and mat.
  s.box(-1.6, 0, 3.3, 3.2, L.floorY, 1.6, M.stone, { py: M.planks }); s.box(-1.66, L.floorY - 0.07, 3.3, 3.32, 0.08, 1.66, M.planks);
  s.box(-0.9, 0, 4.96, 1.8, 0.13, 0.42, M.stone, { py: P.stoneLight }); s.box(D.minX, L.floorY - 0.02, 3, 1.2, 0.03, 0.32, P.woodLight);
  s.box(-0.5, L.floorY + 0.01, 3.5, 1.0, 0.03, 0.55, P.coral); s.box(-0.42, L.floorY + 0.02, 3.57, 0.84, 0.03, 0.41, P.mustardLight); s.box(-0.3, L.floorY + 0.03, 3.68, 0.6, 0.03, 0.19, P.coral);
  s.at(1.2, L.floorY, 3.6, () => { s.cyl(0, 0.16, 0, 0.15, 0.32, P.coralDark, { top: 0.2, seg: 8 }); s.sprite('bush', 0, 0.28, 0, 0.85); });
  s.at(-1.2, L.floorY, 3.65, () => { for (const x of [0, 0.2]) { s.box(x, 0, 0, 0.13, 0.3, 0.13, P.mustard); s.box(x, 0, 0.1, 0.13, 0.1, 0.14, P.mustardDark); } });

  // Collision for the walls and porch.
  const yT = L.wallTop + 1;
  colliders.push(box3(-4.2, 0, 3, D.minX, yT, 3.2), box3(D.maxX, 0, 3, 4.2, yT, 3.2), box3(-4.2, 0, -3.2, 4.2, yT, -3), box3(-4.2, 0, -3, -4, yT, 3), box3(4, 0, -3, 4.2, yT, 3));
  for (const x of [-1.5, 0.85]) colliders.push(box3(x, 0, 4.6, x + 0.65, 1.3, 4.78));
  colliders.push(box3(1.0, 0, 3.4, 1.4, 1, 3.8));
  const { x: tx, z: tz, r } = L.tower;
  for (const [a, c] of [[1.5, 0.5], [1.3, 0.8], [1.06, 1.06], [0.8, 1.3], [0.5, 1.5]]) colliders.push(box3(tx - a * r / 1.5, 0, tz - c * r / 1.5, tx + a * r / 1.5, yT, tz + c * r / 1.5));
}

function buildTower(b, dome, stub) {
  const { x, z, r } = L.tower, H = 6.8;
  b.geo(new THREE.CylinderGeometry(r, r, H, 24, 1, true), M.tower, x, H / 2, z);
  b.cyl(x, 0.12, z, r + 0.12, 0.24, P.stoneDark, { seg: 24 });
  b.cyl(x, H - 0.02, z, r + 0.2, 0.18, P.cream, { seg: 24 }); b.cyl(x, H - 0.2, z, r + 0.1, 0.18, P.sand, { seg: 24 }); b.cyl(x, H + 0.12, z, r + 0.12, 0.12, P.mustard, { seg: 24 });
  for (let i = 0; i < 16; i++) { const a = i / 16 * TAU; b.at(x + sin(a) * (r + 0.09), H - 0.45, z + cos(a) * (r + 0.09), () => b.box(-0.05, 0, -0.08, 0.1, 0.24, 0.16, P.woodLight), a); }
  // Dome, with a shutter slot and a brass telescope looking out.
  const R = r + 0.04, d = dome;
  const g = new THREE.SphereGeometry(R, 24, 8, 0, TAU, 0, PI / 2); g.scale(1, 1.02, 1); d.geo(g, M.copper);
  for (let i = 0; i < 6; i++) { const a0 = i / 6 * 1.45 + 0.1, a1 = (i + 1) / 6 * 1.45 + 0.1, q = R + 0.03, w = 0.3; const A = V(0, sin(a0) * q * 1.02, cos(a0) * q), B = V(0, sin(a1) * q * 1.02, cos(a1) * q); d.quad(V(-w, A.y, A.z), V(w, A.y, A.z), V(w, B.y, B.z), V(-w, B.y, B.z), P.ink); for (const k of [-1, 1]) d.beam(V(k * w, A.y, A.z), V(k * w, B.y, B.z), 0.12, P.mustard); }
  d.with(new THREE.Matrix4().makeRotationX(0.85).setPosition(0, 0.5, 0.3), () => { d.cyl(0, 1.0, 0, 0.2, 1.5, P.mustard, { seg: 10 }); d.cyl(0, 1.72, 0, 0.27, 0.34, P.mustardLight, { seg: 10 }); d.cyl(0, 1.9, 0, 0.2, 0.03, P.seaLight, { seg: 10 }); d.cyl(0, 1.25, 0, 0.23, 0.1, P.coralDark, { seg: 10 }); });
  d.cyl(0, R * 1.02 + 0.08, 0, 0.2, 0.2, P.mustard, { top: 0.1, seg: 8 }); d.ball(0, R * 1.02 + 0.3, 0, 0.14, P.mustardLight);
  // What is left of the tower while the view is cut away.
  stub.geo(new THREE.CylinderGeometry(r, r, 0.55, 24, 1, true), M.tower, x, 0.275, z, 0, 0, 0, 1, 0.08); stub.cyl(x, 0.54, z, r, 0.02, P.plumDark, { seg: 24 }); stub.cyl(x, 0.55, z, r - 0.16, 0.03, M.planks, { seg: 24, us: 1.4, vs: 1.4 }); stub.cyl(x, 0.12, z, r + 0.12, 0.24, P.stoneDark, { seg: 24 });
}

// ------------------------------------------------------------------ balloons

const STAR = ['...X...', '...X...', 'XXXXXXX', '.XXXXX.', '..XXX..', '.XX.XX.', '.X...X.'];
function patchwork(kind) {
  const W = 160, H = 96, g = 160 / 10;
  return tex(W, H, (px) => {
    const stitchV = (x, c) => { for (let y = 0; y < H; y += 4) px(x, y, c, 1, 2); };
    const patch = (x, y, w, h, a, c, st) => { // a sewn-on repair with stitches round it
      px(x, y, a, w, h); for (let i = 0; i < w; i += 4) { px(x + i, y - 1, st, 2, 1); px(x + i, y + h, st, 2, 1); } for (let i = 0; i < h; i += 4) { px(x - 1, y + i, st, 1, 2); px(x + w, y + i, st, 1, 2); }
      for (let j = 2; j < h - 1; j += 4) for (let i = 2 + (j % 8 ? 2 : 0); i < w - 1; i += 4) px(x + i, y + j, c, 1, 1);
    };
    const star = (x, y, c) => STAR.forEach((r, j) => [...r].forEach((ch, i) => { if (ch === 'X') px(x + i, y + j, c); }));
    if (kind === 'stripes') {
      for (let i = 0; i < 10; i++) { px(i * g, 0, i % 2 ? P.cream : P.coral, g, H); px(i * g, 0, i % 2 ? CREAM_LOW : P.coralDark, 1, H); px(i * g + 2, 0, i % 2 ? P.white : P.coralLight, 2, H); }
      px(0, 44, P.mustard, W, 12); px(0, 44, P.mustardLight, W, 1); px(0, 55, P.mustardDark, W, 1); for (let x = 4; x < W; x += 16) star(x, 46, P.cream);
      patch(22, 20, 15, 13, P.seaLight, P.cream, P.white); patch(100, 64, 17, 12, P.plumLight, P.lilac, P.white); patch(66, 18, 12, 14, P.mustardLight, P.coral, P.coralDark); patch(136, 22, 14, 12, P.seaLight, P.sea, P.white);
    } else if (kind === 'quilt') {
      const c = [[P.sea, P.seaLight], [P.cream, P.coralLight], [P.verdigris, P.mint], [P.mustardLight, P.mustard], [P.seaLight, P.cream], [P.sea, P.mustardLight]];
      for (let j = 0; j < 6; j++) for (let i = 0; i < 10; i++) {
        const [a, b2] = c[(i * 5 + j * 3 + (i * j) % 4) % 6], x = i * 16, y = j * 16;
        px(x, y, a, 16, 16);
        if ((i + j) % 3 === 0) for (let k = 0; k < 5; k++) { px(x + 8 - k, y + 3 + k, b2, k * 2 + 1, 1); px(x + 8 - k, y + 12 - k, b2, k * 2 + 1, 1); }
        else if ((i + j) % 3 === 1) for (let k = 3; k < 15; k += 4) px(x + 2, y + k, b2, 12, 2);
        else for (let k = 0; k < 9; k++) px(x + 3 + (k % 3) * 4, y + 3 + floor(k / 3) * 4, b2, 2, 2);
        px(x, y, P.seaDark, 16, 1); px(x, y, P.seaDark, 1, 16);
      }
    } else if (kind === 'stars') {
      px(0, 0, P.mustard, W, H); for (let i = 0; i < 10; i++) { px(i * g, 0, P.mustardDark, 1, H); px(i * g + 2, 0, P.mustardLight, 1, H); }
      for (let j = 0; j < 6; j++) for (let i = 0; i < 10; i++) star(i * 16 + 5, j * 16 + (i % 2) * 8 + 1, (i + j) % 4 ? P.cream : P.coralDark);
      patch(38, 38, 18, 16, P.sea, P.seaLight, P.cream); patch(118, 30, 16, 18, P.coral, P.coralLight, P.cream);
      px(0, 76, P.plum, W, 6); px(0, 76, P.plumLight, W, 1); for (let x = 0; x < W; x += 8) px(x + 2, 78, P.cream, 4, 2);
    } else if (kind === 'rings') {
      px(0, 0, P.cream, W, H); [[8, P.coral], [24, P.seaLight], [40, P.coral], [56, P.mustard], [72, P.coral]].forEach(([y, c]) => { px(0, y, c, W, 9); px(0, y + 8, c === P.coral ? P.coralDark : c === P.mustard ? P.mustardDark : P.sea, W, 1); for (let x = 0; x < W; x += 8) { px(x, y - 2, c, 4, 2); px(x + 1, y - 3, c, 2, 1); } });
      for (let i = 0; i < 10; i++) stitchV(i * g, CREAM_LOW); patch(44, 34, 16, 16, P.plumLight, P.cream, P.plumDark); patch(122, 48, 18, 14, P.seaLight, P.white, P.seaDark);
    } else {
      for (let i = 0; i < 10; i++) { const c = [P.sea, P.mint, P.sea, P.mustardLight, P.sea][i % 5]; px(i * g, 0, c, g, H); px(i * g, 0, P.seaDark, 1, H); }
      for (let j = 0; j < H; j += 12) for (let i = 0; i < 10; i++) if (i % 2 === 0) { px(i * g + 7, j + 3, P.cream, 3, 5); px(i * g + 6, j + 4, P.cream, 5, 3); }
      patch(70, 30, 20, 16, P.coral, P.cream, P.white); patch(6, 48, 14, 14, P.cream, P.coral, P.seaDark); px(0, 70, P.coral, W, 5); px(0, 74, P.coralDark, W, 1);
    }
  });
}

const BALLOONS = [
  { kind: 'stripes', at: [-0.5, 14.6, -1.1], r: 1.95 },
  { kind: 'quilt', at: [-4.3, 12.9, 1.4], r: 1.65 },
  { kind: 'stars', at: [4.2, 13.2, -1.6], r: 1.7 },
  { kind: 'rings', at: [1.7, 13.1, 3.5], r: 1.4 },
  { kind: 'teal', at: [-1.9, 12.7, -4.6], r: 1.45 },
];

function buildBalloon({ kind, r }) {
  const b = new Builder(), pr = [[0.2, -1.42], [0.27, -1.36], [0.5, -1.08], [0.76, -0.74], [0.94, -0.36], [1.0, 0.02], [0.95, 0.36], [0.8, 0.65], [0.57, 0.86], [0.3, 0.97], [0.001, 1.0]];
  const pts = pr.map(([x, y]) => new THREE.Vector2(x * r, y * r)), g = new THREE.LatheGeometry(pts, 20);
  const arc = [0]; for (let i = 1; i < pts.length; i++) arc.push(arc[i - 1] + pts[i].distanceTo(pts[i - 1]));
  const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setY(i, arc[i % pts.length] / arc[arc.length - 1]);
  b.geo(g, patchwork(kind));
  b.cyl(0, r * 1.0, 0, 0.26, 0.12, P.mustard, { seg: 10 }); b.ball(0, r * 1.0 + 0.1, 0, 0.12, P.mustardLight);
  b.cyl(0, -r * 1.42, 0, r * 0.24, 0.16, P.mustardDark, { seg: 10 }); b.cyl(0, -r * 1.42 - 0.12, 0, r * 0.16, 0.12, P.mustard, { seg: 10 });
  for (let i = 0; i < 5; i++) { const a = i / 5 * TAU + 0.4; b.box(cos(a) * r * 0.25 - 0.04, -r * 1.42 - 0.34, sin(a) * r * 0.25 - 0.04, 0.08, 0.3, 0.08, i % 2 ? P.coral : P.cream); }
  const group = new THREE.Group(), body = b.build();
  group.add(body); return group;
}

// ------------------------------------------------------------------ animated bits

function buildGoat() {
  const body = new Builder(), head = new Builder();
  body.box(-0.5, 0.05, -0.27, 0.95, 0.42, 0.54, P.cream); body.box(-0.42, 0.44, -0.2, 0.75, 0.08, 0.4, P.white); body.box(-0.52, 0.12, -0.2, 0.2, 0.28, 0.4, P.woodLight); body.box(-0.62, 0.32, -0.05, 0.14, 0.14, 0.1, P.cream);
  body.box(0.1, 0, 0.2, 0.4, 0.13, 0.16, P.cream); body.box(-0.4, 0, 0.22, 0.38, 0.13, 0.14, P.cream); body.box(0.48, 0, 0.2, 0.1, 0.12, 0.16, P.woodDark); body.box(0.1, 0, -0.36, 0.4, 0.13, 0.16, P.cream); body.box(0.48, 0, -0.36, 0.1, 0.12, 0.16, P.woodDark);
  body.box(-0.1, 0.1, -0.285, 0.3, 0.24, 0.57, P.woodLight);
  head.box(-0.08, -0.12, -0.15, 0.3, 0.3, 0.3, P.cream); head.box(0.2, -0.14, -0.1, 0.18, 0.2, 0.2, P.white); head.box(0.37, -0.02, -0.06, 0.03, 0.05, 0.12, P.coralLight);
  for (const s of [-1, 1]) { head.box(-0.02, 0.0, s * 0.2 - 0.07, 0.1, 0.09, 0.14, P.woodLight); head.beam(V(0, 0.16, s * 0.08), V(-0.14, 0.36, s * 0.12), 0.07, P.stoneDark); head.beam(V(-0.14, 0.36, s * 0.12), V(-0.27, 0.36, s * 0.14), 0.055, P.stone); head.box(0.1, 0.03, s * 0.152 - 0.01, 0.1, 0.03, 0.02, P.ink); }
  head.box(0.22, -0.26, -0.04, 0.1, 0.13, 0.08, P.sand); head.box(-0.1, -0.1, -0.16, 0.06, 0.24, 0.32, P.coral); head.box(-0.05, -0.2, -0.05, 0.1, 0.1, 0.1, P.mustard);
  const g = new THREE.Group(), b = body.build(), h = head.build(); h.position.set(0.55, 0.42, 0); g.add(b, h); g.position.set(-4.7, 0, 6.2); g.rotation.y = -0.35;
  return { group: g, body: b, head: h };
}

function clothes() {
  const items = [
    [22, 18, 0.0, -6.7, (px) => { px(0, 0, P.coral, 22, 18); for (let y = 0; y < 18; y += 6) for (let x = 0; x < 22; x += 6) { px(x, y, (x + y) % 12 ? P.cream : P.mustardLight, 5, 5); } }],
    [16, 16, -1.55, -6.7, (px) => { px(4, 0, P.seaLight, 8, 16); px(0, 1, P.seaLight, 16, 5); px(6, 0, P.seaDark, 4, 2); px(4, 8, P.sea, 8, 1); px(4, 11, P.sea, 8, 1); px(4, 14, P.sea, 8, 1); }],
    [14, 17, 1.5, -6.7, (px) => { px(0, 0, P.plum, 14, 5); px(0, 5, P.plum, 6, 12); px(8, 5, P.plum, 6, 12); px(0, 0, P.plumLight, 14, 1); px(1, 11, P.mustardLight, 3, 3); }],
    [22, 9, -1.1, -6.12, (px) => { for (const [x, c, k] of [[0, P.mustard, P.cream], [8, P.coral, P.white], [16, P.sea, P.cream]]) { px(x, 0, c, 4, 9); px(x + 3, 6, c, 3, 3); px(x, 1, k, 4, 1); px(x, 3, k, 4, 1); } }],
    [20, 14, 0.8, -6.12, (px) => { px(0, 0, P.white, 20, 14); px(0, 12, P.lilac, 20, 2); px(2, 9, P.coralLight, 16, 1); }],
  ];
  return items.map(([w, h, x, z, draw]) => {
    const g = new THREE.PlaneGeometry(w / 16, h / 16); g.translate(0, -h / 32, 0);
    const mesh = new THREE.Mesh(g, toon({ map: pixelTexture(w, h, draw), alphaTest: 0.5, side: THREE.DoubleSide }));
    mesh.position.set(x, 1.97 - 0.2 * sin((x + 2.6) / 5 * PI), z); mesh.castShadow = mesh.receiveShadow = true;
    return mesh;
  });
}

// ------------------------------------------------------------------ assembly

export function createExterior() {
  const group = new THREE.Group(); group.name = 'exterior';
  const porchLight = new THREE.PointLight(P.glow, 2.2, 3, 1.2); porchLight.position.set(0.75, 1.9, 3.75); group.add(porchLight); // the porch lamp, on the door and boards
  const colliders = [], walkables = [];
  const names = ['base', 'front', 'back', 'left', 'right', 'roof', 'tower', 'stub'];
  const B = Object.fromEntries(names.map((n) => [n, new Builder()])), dome = new Builder();

  buildIsland(B.base);
  // Parts that move when they are touched (see things.js): built apart, turning about `pivot`.
  const parts = {}, movers = [];
  buildProps(B, colliders, (name, at, turn, pivot, fn, side = null) => {
    const nb = new Builder(), frame = new THREE.Group();
    nb.at(-pivot[0], -pivot[1], -pivot[2], () => fn(nb));
    const part = nb.build(); part.position.set(...pivot);
    frame.position.set(...at); frame.rotation.set(...turn, 'YXZ'); frame.add(part);
    (parts[name] ??= []).push(part); movers.push([frame, side]);
  });
  buildShell(B, colliders);
  buildRoof(B.roof);
  buildTower(B.tower, dome, B.stub);
  const strings = [
    lanternString(B.roof, V(MAST[0], 9.7, MAST[1]), V(-4.45, 7.6, 0), 0.45, 6),
    lanternString(B.roof, V(MAST[0], 9.7, MAST[1]), V(L.tower.x - 0.1, 8.75, L.tower.z), 0.5, 7, 2),
    lanternString(B.roof, V(-4.4, 4.72, 3.6), V(POLES[0][0], 4.05, POLES[0][1]), 0.35, 4, 1),
    lanternString(B.roof, V(4.4, 4.72, 3.6), V(POLES[1][0], 4.05, POLES[1][1]), 0.25, 3, 3),
    lanternString(B.roof, V(POLES[0][0], 4.05, POLES[0][1]), V(POLES[1][0], 4.05, POLES[1][1]), 0.32, 8),
  ];

  const G = {};
  for (const n of names) { G[n] = B[n].build(); G[n].name = n; group.add(G[n]); }
  G.stub.visible = false;
  for (const [frame, side] of movers) (side ? G[side] : group).add(frame);
  parts.strings = strings.map((lamps) => { const g = lamps.build(); G.roof.add(g); return g; });
  const domeGroup = dome.build(); domeGroup.position.set(L.tower.x, 6.95, L.tower.z); G.tower.add(domeGroup);

  // Walkable meadow: strips cut to the rim, then the porch and step.
  for (let z = -9; z < 9; z += 0.25) {
    let x0 = -10, x1 = 10;
    for (const zz of [z, z + 0.25]) {
      let a = 0, c = 0;
      for (let x = 0; x < 9.5; x += 0.05) { if (hypot(x, zz) < rimAt(Math.atan2(zz, x)) - 0.34) c = x; if (hypot(x, zz) < rimAt(Math.atan2(zz, -x)) - 0.34) a = -x; }
      x0 = max(x0, a); x1 = min(x1, c);
    }
    if (x1 - x0 > 0.6) walkables.push(box3(x0, -0.5, z, x1, 0, z + 0.26));
  }
  walkables.push(box3(-1.6, 0, 2.95, 1.6, L.floorY, 4.96), box3(-0.9, 0, 4.96, 0.9, 0.13, 5.38));

  // Door, hinged on its left edge and opening inwards.
  const D = L.door, db = new Builder(), dw = D.maxX - D.minX, dh = D.height;
  db.box(0.01, 0.01, -0.05, dw - 0.02, dh - 0.02, 0.1, P.coral);
  for (const s of [-1, 1]) {
    const z = s > 0 ? 0.05 : -0.08;
    for (const x of [0.1, 0.66]) db.box(x, 0.14, z, 0.44, 0.72, 0.03, P.coralDark);
    db.box(0.02, 0.98, z, dw - 0.04, 0.08, 0.03, P.coralLight); db.box(dw - 0.2, 0.9, s > 0 ? 0.05 : -0.14, 0.1, 0.1, 0.09, P.mustardLight);
    db.geo(new THREE.CylinderGeometry(0.33, 0.33, 0.05, 14), P.mustard, dw / 2, 1.52, s * 0.055, PI / 2); db.geo(new THREE.CircleGeometry(0.25, 14), s > 0 ? M.paneOut : M.paneIn, dw / 2, 1.52, s * 0.085, 0, s > 0 ? 0 : PI);
    db.box(dw / 2 - 0.025, 1.27, s > 0 ? 0.08 : -0.1, 0.05, 0.5, 0.02, P.mustard);
  }
  const door = db.build(); door.name = 'door'; door.position.set(D.minX, L.floorY, D.z + 0.1); group.add(door);
  for (const m of door.children) if (m.material.emissive) { m.material = m.material.clone(); m.material.emissive.set('#3c1713'); } // keeps the red clear in the porch shade
  const doorCollider = box3(D.minX, 0, D.z, D.maxX, L.floorY + dh, D.z + L.wallT);
  colliders.push(doorCollider);
  function setDoor(k) {
    k = min(1, max(0, k)); door.rotation.y = k * 1.65;
    const i = colliders.indexOf(doorCollider);
    if (k > 0.35 && i >= 0) colliders.splice(i, 1); else if (k <= 0.35 && i < 0) colliders.push(doorCollider);
  }

  // Winch drum and gears, turning on the deck.
  const wb = new Builder();
  wb.cyl(0, 0, 0, 0.27, 1.35, P.wood, { seg: 10, rz: PI / 2 }); for (let i = 0; i < 8; i++) wb.cyl(-0.5 + i * 0.13, 0, 0, 0.33, 0.1, i % 2 ? P.sand : P.cream, { seg: 10, rz: PI / 2 });
  for (const [x, r] of [[0.72, 0.5], [-0.76, 0.38]]) { wb.cyl(x, 0, 0, r, 0.1, P.mustard, { seg: 14, rz: PI / 2 }); wb.cyl(x, 0, 0, r * 0.7, 0.12, P.mustardDark, { seg: 14, rz: PI / 2 }); wb.cyl(x, 0, 0, r * 0.3, 0.16, P.mustardLight, { seg: 8, rz: PI / 2 }); for (let i = 0; i < 10; i++) wb.at(x, 0, 0, () => wb.box(-0.05, r - 0.03, -0.06, 0.1, 0.12, 0.12, P.mustard), 0, i / 10 * TAU); }
  wb.box(0.78, -0.03, -0.03, 0.1, 0.42, 0.07, P.stoneDark); wb.box(0.86, 0.32, -0.04, 0.26, 0.08, 0.08, P.coral);
  const winch = wb.build(); winch.position.set(-0.15, 8.42, 0.36); G.roof.add(winch);
  // Weather vane: a paper dart.
  const vb = new Builder(); vb.cyl(0, 0.15, 0, 0.035, 0.6, P.stoneDark, { seg: 6 }); vb.tri(V(-0.5, 0.42, -0.24), V(0.5, 0.42, 0), V(-0.4, 0.56, 0), P.white, null); vb.tri(V(0.5, 0.42, 0), V(-0.5, 0.42, 0.24), V(-0.4, 0.56, 0), P.mint, null); vb.tri(V(-0.4, 0.56, 0), V(0.5, 0.42, 0), V(-0.5, 0.42, -0.24), P.white, null); vb.box(-0.4, 0.3, -0.02, 0.6, 0.14, 0.04, P.coral);
  const vane = vb.build(); vane.position.copy(MAST_TOP).y += 0.1; G.roof.add(vane);

  // Balloons and their ropes.
  const ropeGeo = new THREE.BoxGeometry(0.06, 1, 0.06); ropeGeo.setAttribute('color', new THREE.Float32BufferAttribute(new Array(72).fill(1), 3));
  const ropeMat = new THREE.MeshBasicMaterial({ color: P.wood, ...SOFT, alphaTest: 0 });
  const UP = V(0, 1, 0), tie = V(0, 0, 0), dir = V(0, 0, 0);
  const balloons = BALLOONS.map((def, i) => {
    const g = buildBalloon(def), rope = new THREE.Mesh(ropeGeo, ropeMat), a = i / 5 * TAU;
    G.roof.add(g, rope);
    return { g, rope, kind: def.kind, squash: 0, push: V(0, 0, 0), home: V(...def.at), r: def.r, phase: i * 1.7, foot: MAST_TOP.clone().add(V(cos(a) * 0.16, 0, sin(a) * 0.16)) };
  });

  const goat = buildGoat(); group.add(goat.group);
  colliders.push(box3(-5.25, 0, 5.85, -4.05, 1, 6.55));
  const cloth = clothes(); group.add(...cloth);

  // Stove smoke and the goat's snores share one tiny billboard each.
  const puffMat = toon({ map: pixelTexture(8, 8, (px) => { px(2, 0, P.white, 4, 8); px(0, 2, P.white, 8, 4); px(1, 1, P.white, 6, 6); px(1, 6, P.lilac, 5, 1); px(2, 7, P.lilac, 4, 1); }), ...SOFT });
  const zMat = new THREE.MeshBasicMaterial({ map: pixelTexture(6, 6, (px) => { px(0, 0, P.white, 6, 1); px(4, 1, P.white, 1, 1); px(3, 2, P.white, 1, 1); px(2, 3, P.white, 1, 1); px(1, 4, P.white, 1, 1); px(0, 5, P.white, 6, 1); }), ...SOFT });
  const unit = new THREE.PlaneGeometry(1, 1);
  const puffs = Array.from({ length: 5 }, (_, i) => { const m = new THREE.Mesh(unit, puffMat); G.roof.add(m); return { m, k: i / 5 }; });
  const zeds = Array.from({ length: 2 }, (_, i) => { const m = new THREE.Mesh(unit, zMat); group.add(m); return { m, k: i / 2 }; });

  let yaw = PI / 4;
  function update(dt, t) {
    for (const o of balloons) {
      o.g.position.set(o.home.x + sin(t * 0.31 + o.phase) * 0.16, o.home.y + sin(t * 0.7 + o.phase * 1.3) * 0.2, o.home.z + cos(t * 0.27 + o.phase) * 0.14);
      const q = o.squash; o.g.scale.set(1 + q * 0.6, 1 - q, 1 + q * 0.6); o.g.position.x += o.push.x; o.g.position.y += o.push.y; o.g.position.z += o.push.z;
      o.g.rotation.set(sin(t * 0.4 + o.phase) * 0.035, sin(t * 0.13 + o.phase) * 0.25, cos(t * 0.45 + o.phase) * 0.035);
      tie.set(0, (-o.r * 1.42 - 0.18) * o.g.scale.y, 0).applyEuler(o.g.rotation).add(o.g.position);
      dir.copy(tie).sub(o.foot); const len = dir.length();
      o.rope.position.copy(o.foot).addScaledVector(dir, 0.5); o.rope.scale.y = len; o.rope.quaternion.setFromUnitVectors(UP, dir.divideScalar(len));
    }
    winch.rotation.x = floor(t * 6) / 6 * 0.45;
    vane.rotation.y = 0.5 + sin(t * 0.37) * 0.5 + sin(t * 0.91) * 0.15;
    domeGroup.rotation.y = 0.75 + sin(t * 0.06) * 0.55;
    const breath = sin(t * 1.5); goat.body.scale.y = 1 + breath * 0.022; goat.head.position.y = 0.41 + breath * 0.012; goat.head.rotation.z = -0.12 + breath * 0.02;
    cloth.forEach((c, i) => { c.rotation.x = sin(t * 1.3 + i * 0.8) * 0.13 + 0.08; });
    M.water.mat.map.offset.set(floor(t * 1.5) / 32, floor(t * 0.75) / 32);
    for (const p of puffs) { p.k = (p.k + dt * 0.14) % 1; const s = 0.2 + p.k * 0.42; p.m.position.set(3.5 + p.k * p.k * 1.0, 8.95 + p.k * 1.9, -1.0 + sin(p.k * 5) * 0.15); p.m.scale.setScalar(p.k > 0.88 ? 0.001 : s); p.m.rotation.y = yaw; }
    for (const z of zeds) { z.k = (z.k + dt * 0.22) % 1; z.m.position.set(-4.1 + z.k * 0.35, 0.95 + z.k * 0.75, 6.35); z.m.scale.setScalar(z.k > 0.85 ? 0.001 : 0.2 + z.k * 0.16); z.m.rotation.y = yaw; }
  }

  // Inside: roof, tower and the two walls between camera and room disappear.
  function setCutaway(inside, cameraYaw) {
    yaw = cameraYaw;
    const s = sin(yaw), c = cos(yaw), e = 0.02;
    G.front.visible = !(inside && c > e); G.back.visible = !(inside && c < -e); G.right.visible = !(inside && s > e); G.left.visible = !(inside && s < -e);
    G.roof.visible = !inside; G.tower.visible = !inside; G.stub.visible = !!inside; door.visible = G.front.visible;
  }

  setDoor(0); update(0, 0);
  return {
    group, colliders, walkables, update, setDoor, setCutaway,
    // For things.js and the minigames.
    sides: G, parts, balloons, goat, zeds, winch, beds: B.beds, pond: POND, rustle: RUSTLE, rimAt, glow: M.glow.mat,
  };
}
