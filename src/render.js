// Pixel renderer: orthographic 2:1 camera, low-res target, outline pass, integer upscale.
import * as THREE from 'three';
import { PAL } from './shared.js';

const PITCH = Math.PI / 6;
const DIST = 60;
const PAD = 1; // spare cells round the edge, used by the sub-texel scroll
const TARGET_H = 400;

// Pixels per world unit. 16 * sqrt(2) draws a wall texel exactly one pixel wide at 45 degrees.
const UNIT = 16 * Math.SQRT2;
// These are framings, measured against the base scale from resize(). How finely each one is drawn is
// chosen by grain(): the far zooms use smaller screen pixels instead of throwing texels away.
export const ZOOMS = [0.5, 0.75, 1, 1.5, 2, 3].map((k) => k * UNIT);

// For `want` device pixels per texel, pick the whole number of device pixels per target pixel (scale).
// The best fit gives every texel exactly 1, 2 or 3 pixels, with pixels as near the base size as possible.
// Below one device pixel per texel the scene is drawn at double size and averaged down (ss = 2).
function grain(want, base) {
  if (want < 0.99) return { scale: 1, ss: 2 };
  let best = 0;
  for (let n = 1; n <= 3; n++) {
    const s = want / n;
    if (s >= 1 && Math.abs(s - Math.round(s)) < 1e-3 && (!best || Math.abs(s - base) < Math.abs(best - base))) best = Math.round(s);
  }
  return { scale: best || Math.max(1, Math.min(base, Math.floor(want))), ss: 1 };
}

// Toon light with a hue shift: full sun is neutral, the turn away from it goes violet, not grey.
// Replaces three's grey ramp lookup, so it covers every toon() material, whichever module made it.
THREE.ShaderChunk.gradientmap_pars_fragment = /* glsl */`
  vec3 getGradientIrradiance( vec3 normal, vec3 lightDirection ) {
    float d = dot( normal, lightDirection );
    return d > 0.95 ? vec3( 1.14, 1.12, 1.04 ) : d > 0.42 ? vec3( 1.0 ) : d > 0.08 ? vec3( 0.66, 0.62, 0.74 ) : d > -0.3 ? vec3( 0.27, 0.24, 0.40 ) : vec3( 0.12, 0.11, 0.22 );
  }`;

const quadVert = /* glsl */`
  out vec2 vUv;
  void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

// Depth is linear in an orthographic view, so its second difference is zero on any flat surface,
// a small step at a crease (the normal changes) and a big step at a silhouette.
const edgeFrag = /* glsl */`
  uniform sampler2D tColor, tDepth, tGlow, tMark;
  uniform float uRange, uPx, uCell, uBehind;
  uniform int uMark; // width of the line round the thing under the pointer, 0 for none
  uniform ivec2 uOff;
  uniform vec3 uInk;
  out vec4 outColor;
  ivec2 lim;
  bool BEHIND(float a) { return a > 0.58 && a < 0.66; }
  float D(ivec2 p) { return texelFetch(tDepth, clamp(p, ivec2(0), lim), 0).r * uRange; }
  vec3 toSRGB(vec3 c) {
    c = clamp(c, 0.0, 1.0);
    return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
  }
  float A(ivec2 p) { return texelFetch(tColor, clamp(p, ivec2(0), lim), 0).a; }
  // How much a pixel sits in a corner: the surface bends towards the eye on both sides of it, seen over
  // a few pixels. Flat ground, silhouettes and see-through plants score nothing.
  float bend(ivec2 p, ivec2 o, float c, float reach) {
    float a0 = A(p + o), a1 = A(p - o);
    if (min(a0, a1) < 0.75) return 0.0;
    float k = 2.0 * c - D(p + o) - D(p - o);
    // In a real corner the bend grows with the distance; beside a raised frame it is one fixed step.
    ivec2 q = o + 2 * sign(o);
    float grow = 2.0 * c - D(p + q) - D(p - q) - k;
    return step(0.35 * reach * uPx, k) * step(k, 2.6 * reach * uPx + 0.12) * step(0.65 * uPx, grow);
  }
  void main() {
    ivec2 p = ivec2(gl_FragCoord.xy);
    lim = textureSize(tDepth, 0) - 1;
    vec4 src = texelFetch(tColor, p, 0);
    vec3 col = toSRGB(src.rgb);
    // Alpha 0.62 marks where Juno is behind something: see showThrough().
    bool behind = BEHIND(src.a);
    if (src.a > 0.25) {
      ivec2 X = ivec2(1, 0), Y = ivec2(0, 1);
      bool sky = min(min(A(p - X), A(p + X)), min(A(p + Y), A(p - Y))) < 0.25;
      if (src.a > 0.75 || behind) {
        float c = D(p);
        float l = D(p - X), r = D(p + X), u = D(p + Y), d = D(p - Y);
        float h = l + r - 2.0 * c, v = u + d - 2.0 * c;
        float lim1 = 0.30 + 2.0 * uPx;
        // Silhouette: a neighbour drops away much faster than the opposite side slopes.
        float far = max(max(l, r), max(u, d)) - c;
        float s = max(h, v);
        float sil = step(lim1, s) * step(lim1, far);
        // Rails, ropes and poles one or two pixels wide would turn to solid ink, so they keep their colour.
        bool thin = (min(l, r) - c > lim1) || (min(u, d) - c > lim1)
          || (max(l, r) - c > lim1 && min(D(p - 2 * X), D(p + 2 * X)) - c > lim1)
          || (max(u, d) - c > lim1 && min(D(p - 2 * Y), D(p + 2 * Y)) - c > lim1);
        // Convex crease: lit rim. Concave crease: soft contact line.
        float ridge = (1.0 - sil) * step(0.9 * uPx, s) * step(max(abs(h), abs(v)), lim1);
        float valley = (1.0 - sil) * step(0.9 * uPx, -min(h, v)) * step(-min(h, v), 0.3);
        // Contact shade: two flat steps, violet like the other shadows.
        // Alpha 0.9 marks a face: outlined like anything solid, but never shaded by what sits next to it.
        float open = step(0.95, src.a);
        float near = open * max(bend(p, 2 * X, c, 2.0), bend(p, 2 * Y, c, 2.0));
        float wide = max(near, open * max(bend(p, 5 * X, c, 5.0), bend(p, 4 * Y, c, 4.0)));
        col *= mix(vec3(1.0), vec3(0.88, 0.86, 0.94), wide * (1.0 - sil));
        col *= mix(vec3(1.0), vec3(0.88, 0.85, 0.94), near * (1.0 - sil));
        // Outer line: dark ink. Inner line: a deep shade of the thing itself.
        vec3 inner = col * vec3(0.46, 0.40, 0.50) + uInk * 0.16;
        vec3 outer = col * 0.20 + uInk * 0.66;
        vec3 line = thin ? col * vec3(0.74, 0.68, 0.76) : sky ? outer : inner;
        col = mix(col, line, sil);
        col = mix(col, min(col * 1.16 + 0.03, vec3(1.0)), ridge * 0.8);
        col = mix(col, col * vec3(0.80, 0.76, 0.84) + uInk * 0.05, valley * (1.0 - ridge));
      } else if (sky) {
        // Leaves against the sky get a line in their own colour, unless they are only a pixel wide.
        float open = 0.0;
        for (int i = -1; i <= 1; i++) for (int j = -1; j <= 1; j++) open += step(A(p + ivec2(i, j)), 0.25);
        if (open < 4.5) col = col * vec3(0.52, 0.50, 0.62) + uInk * 0.12;
      }
    }
    // Glow round lamps and lit windows, in flat steps so that it stays pixel art. The lamp itself keeps its colour.
    if (src.a < 1.01) {
      vec3 g = texture(tGlow, (gl_FragCoord.xy + vec2(uOff)) / (uCell * vec2(textureSize(tGlow, 0)))).rgb;
      float m = max(g.r, max(g.g, g.b));
      if (m > 0.02) {
        float k = floor((1.0 - exp(-m * 1.5)) * 9.0 + 0.5) / 9.0;
        vec3 tint = g / m;
        // Mostly the surface's own colour lit up, with a little haze on top, so dark shingles stay rich.
        col = min(col + k * tint * (0.13 + 0.62 * col) * (1.15 - col), vec3(1.0));
      }
    }
    if (behind) {
      int w = max(1, int(0.045 / uPx + 0.5));
      bool rim = !(BEHIND(A(p + ivec2(w, 0))) && BEHIND(A(p - ivec2(w, 0))) && BEHIND(A(p + ivec2(0, w))) && BEHIND(A(p - ivec2(0, w))));
      col = mix(col, rim ? vec3(0.984, 0.933, 0.796) : vec3(0.95, 0.50, 0.42), uBehind * (rim ? 0.92 : 0.5));
    }
    if (uMark > 0 && texelFetch(tMark, p, 0).r < 0.5) {
      float m = 0.0;
      for (int i = 1; i <= uMark; i++) {
        m = max(m, max(texelFetch(tMark, clamp(p - ivec2(i, 0), ivec2(0), lim), 0).r, texelFetch(tMark, clamp(p + ivec2(i, 0), ivec2(0), lim), 0).r));
        m = max(m, max(texelFetch(tMark, clamp(p - ivec2(0, i), ivec2(0), lim), 0).r, texelFetch(tMark, clamp(p + ivec2(0, i), ivec2(0), lim), 0).r));
      }
      if (m > 0.5) col = vec3(1.0, 0.98, 0.90);
    }
    outColor = vec4(col, 1.0);
  }`;

// The thing under the pointer, as a flat mask. Cut away where something stands in front of it.
const markVert = /* glsl */`
  out vec2 vUv;
  void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const markFrag = /* glsl */`
  uniform sampler2D map, tDepth;
  uniform float uRange;
  uniform bool uMap;
  in vec2 vUv;
  out vec4 outColor;
  void main() {
    if (uMap && texture(map, vUv).a < 0.5) discard;
    if ((gl_FragCoord.z - texelFetch(tDepth, ivec2(gl_FragCoord.xy), 0).r) * uRange > 0.04) discard;
    outColor = vec4(1.0);
  }`;

// Gathers the shining pixels (alpha above 1) into cells. uOff ties the cells to the world, not the screen,
// so the light does not crawl while the picture scrolls.
const gatherFrag = /* glsl */`
  uniform sampler2D tColor;
  uniform int uN;
  uniform ivec2 uOff;
  out vec4 outColor;
  void main() {
    ivec2 at = ivec2(gl_FragCoord.xy) * uN - uOff, lim = textureSize(tColor, 0) - 1;
    vec3 sum = vec3(0.0);
    for (int y = 0; y < uN; y++) for (int x = 0; x < uN; x++) {
      vec4 s = texelFetch(tColor, clamp(at + ivec2(x, y), ivec2(0), lim), 0);
      sum += s.rgb * max(0.0, s.a - 1.0);
    }
    outColor = vec4(sum / float(uN * uN), 1.0);
  }`;
// One direction of a soft spread: a tight core and a wide skirt.
const spreadFrag = /* glsl */`
  uniform sampler2D tColor;
  uniform ivec2 uDir;
  uniform float uGain;
  out vec4 outColor;
  void main() {
    ivec2 p = ivec2(gl_FragCoord.xy), lim = textureSize(tColor, 0) - 1;
    vec3 sum = vec3(0.0);
    for (int i = -12; i <= 12; i++) {
      float d = float(i), w = 0.10 * exp(-d * d / 8.0) + 0.065 * exp(-d * d / 60.0);
      sum += texelFetch(tColor, clamp(p + uDir * i, ivec2(0), lim), 0).rgb * w;
    }
    outColor = vec4(sum * uGain, 1.0);
  }`;

const blitFrag = /* glsl */`
  uniform sampler2D tColor;
  uniform float uScale;
  uniform int uSS;
  uniform vec2 uShift;
  out vec4 outColor;
  vec3 at(ivec2 p) { return texelFetch(tColor, clamp(p, ivec2(0), textureSize(tColor, 0) - 1), 0).rgb; }
  void main() {
    ivec2 p = (ivec2(floor((gl_FragCoord.xy + uShift) / uScale)) + ${PAD}) * uSS;
    vec3 c = at(p);
    if (uSS == 2) c = (c + at(p + ivec2(1, 0)) + at(p + ivec2(0, 1)) + at(p + ivec2(1, 1))) * 0.25;
    outColor = vec4(c, 1.0);
  }`;

const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

export function createRenderer(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.BasicShadowMap;
  renderer.setPixelRatio(1);
  renderer.info.autoReset = false;

  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, DIST * 2);

  // --- Light. The sun hangs off the camera yaw so every angle keeps a lit side and a shaded side.
  const hemi = new THREE.HemisphereLight('#c9c6ff', '#9a86c0', 1.62);
  const sun = new THREE.DirectionalLight('#ffeccb', 2.55);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -15, right: 15, top: 17, bottom: -13, near: 1, far: 70 });
  sun.shadow.normalBias = 0.06;
  sun.shadow.bias = -0.0006;
  scene.add(hemi, sun, sun.target);

  // --- Targets
  const lowRes = new THREE.WebGLRenderTarget(4, 4, {
    type: THREE.HalfFloatType, magFilter: THREE.NearestFilter, minFilter: THREE.NearestFilter,
    depthTexture: new THREE.DepthTexture(4, 4, THREE.UnsignedIntType),
  });
  const edged = new THREE.WebGLRenderTarget(4, 4, {
    magFilter: THREE.NearestFilter, minFilter: THREE.NearestFilter, depthBuffer: false,
  });
  // Glow is worked out in cells of a sixteenth of a wall unit or so, whatever the zoom.
  const glowTarget = () => new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false });
  const glowA = glowTarget(), glowB = glowTarget();
  const marks = new THREE.WebGLRenderTarget(4, 4, { format: THREE.RedFormat, magFilter: THREE.NearestFilter, minFilter: THREE.NearestFilter, depthBuffer: false });
  const quadCam = new THREE.Camera();
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
  quad.frustumCulled = false;
  const quadMat = (fragmentShader, uniforms) => new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3, vertexShader: quadVert, fragmentShader, uniforms,
    depthTest: false, depthWrite: false, toneMapped: false,
  });
  const ink = new THREE.Color().setStyle(PAL.ink, THREE.LinearSRGBColorSpace); // kept as raw sRGB values
  const edgeMat = quadMat(edgeFrag, {
    tColor: { value: lowRes.texture }, tDepth: { value: lowRes.depthTexture },
    uRange: { value: camera.far - camera.near }, uPx: { value: 1 }, uInk: { value: ink }, uBehind: { value: 0 },
    tGlow: { value: glowA.texture }, uCell: { value: 2 }, uOff: { value: new THREE.Vector2() },
    tMark: { value: marks.texture }, uMark: { value: 0 },
  });
  const gatherMat = quadMat(gatherFrag, { tColor: { value: lowRes.texture }, uN: { value: 2 }, uOff: { value: new THREE.Vector2() } });
  const spreadMat = quadMat(spreadFrag, { tColor: { value: null }, uDir: { value: new THREE.Vector2() }, uGain: { value: 2.1 } });
  const blitMat = quadMat(blitFrag, {
    tColor: { value: edged.texture }, uScale: { value: 1 }, uSS: { value: 1 }, uShift: { value: new THREE.Vector2() },
  });

  // --- The line round the thing under the pointer. Give it meshes; it draws copies that share their geometry.
  const markScene = new THREE.Scene(), markMats = new Map();
  markScene.matrixWorldAutoUpdate = false;
  function markMat(map, side) {
    const key = `${map?.uuid}${side}`;
    if (!markMats.has(key)) markMats.set(key, new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3, vertexShader: markVert, fragmentShader: markFrag, side, depthTest: false, depthWrite: false, toneMapped: false,
      uniforms: { map: { value: map }, uMap: { value: !!map }, tDepth: { value: lowRes.depthTexture }, uRange: { value: camera.far - camera.near } },
    }));
    return markMats.get(key);
  }
  function highlight(meshes) {
    markScene.clear();
    for (const from of meshes ?? []) {
      const m = Array.isArray(from.material) ? from.material[0] : from.material, cut = m.alphaTest > 0 || m.isShaderMaterial;
      const copy = new THREE.Mesh(from.geometry, markMat(cut ? m.map ?? m.uniforms?.map?.value ?? null : null, m.side));
      copy.matrixAutoUpdate = copy.matrixWorldAutoUpdate = copy.frustumCulled = false;
      copy.userData.from = from;
      markScene.add(copy);
    }
    if (markScene.children.length) marks.setSize(view.width, view.height);
  }
  function drawMarks() {
    edgeMat.uniforms.uMark.value = markScene.children.length ? view.ss : 0;
    if (!markScene.children.length) return;
    for (const c of markScene.children) c.matrixWorld.copy(c.userData.from.matrixWorld);
    renderer.setRenderTarget(marks);
    renderer.render(markScene, camera);
  }

  // --- View state
  // ppu is the framing (compare it with ZOOMS). density is target pixels per world unit, base the framing's
  // device pixels per target pixel, scale the real one, far the device pixels per texel of the far sky.
  const view = { width: 1, height: 1, cols: 1, rows: 1, base: 1, scale: 1, ss: 1, far: 1, ppu: ZOOMS[1], density: ZOOMS[1], yaw: Math.PI / 4 };
  const target = new THREE.Vector3(0, 4, 0);
  const goal = target.clone();
  let quarter = 0; // completed + pending quarter turns, unbounded
  let turn = null;
  let zoomIndex = 1;
  let zoomAnim = null;

  const right = new THREE.Vector3(), up = new THREE.Vector3(), fwd = new THREE.Vector3();

  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    const w = Math.max(1, Math.round(canvas.clientWidth * dpr));
    const h = Math.max(1, Math.round(canvas.clientHeight * dpr));
    // Base scale: at least 400 rows when possible, never fewer than 270 columns on a narrow phone.
    view.base = Math.max(1, Math.min(Math.floor(h / TARGET_H), Math.floor(w / 270)));
    renderer.setSize(w, h, false);
    settle(true);
  }

  // Cells are 2 pixels wide where a texel is one pixel, and grow with it further in.
  let cells = 2;
  function glowCells(force) {
    const n = Math.max(2, Math.round(view.density / UNIT * 2));
    if (n === cells && !force) return;
    cells = n;
    for (const t of [glowA, glowB]) t.setSize(Math.ceil(view.width / n) + 1, Math.ceil(view.height / n) + 1);
  }

  // Sizes the targets for a grain; only touches the GPU when something changed.
  function setGrain({ scale, ss }, force = false) {
    if (!force && scale === view.scale && ss === view.ss) return;
    view.scale = scale; view.ss = ss;
    view.cols = Math.ceil(canvas.width / scale) + PAD * 2;
    view.rows = Math.ceil(canvas.height / scale) + PAD * 2;
    view.width = view.cols * ss; view.height = view.rows * ss;
    lowRes.setSize(view.width, view.height);
    edged.setSize(view.width, view.height);
    if (markScene.children.length) marks.setSize(view.width, view.height);
    glowCells(true);
  }
  const grainAt = (i) => grain(ZOOMS[i] / UNIT * view.base, view.base);
  function settle(force) {
    const g = grainAt(zoomIndex);
    setGrain(g, force);
    view.far = g.scale / g.ss;
  }

  const calm = window.matchMedia('(prefers-reduced-motion: reduce)'); // no long camera moves: cut instead
  const REST = () => Math.PI / 4 + quarter * Math.PI / 2;
  let held = null; // yaw set from outside, for a drag or a minigame
  function rotate(dir) {
    quarter += dir; held = null;
    turn = { from: view.yaw, to: REST(), t: calm.matches ? 1 : 0 };
  }
  // Hold the view at any angle; hold(null) lets it swing on to one of the four, the nearest after `lean`.
  function hold(yaw, lean = 0) {
    if (yaw === null && held !== null) { held = null; quarter = Math.round((view.yaw + lean - Math.PI / 4) / (Math.PI / 2)); rotate(0); return; }
    held = yaw; if (yaw !== null) turn = null;
  }
  const snapshot = () => ({ quarter, zoomIndex, target: target.clone(), goal: goal.clone() });
  function restore(s) {
    quarter = s.quarter; held = turn = null; view.yaw = REST();
    setZoom(s.zoomIndex, true); target.copy(s.target); goal.copy(s.goal);
  }

  function setZoom(i, now = false) {
    i = THREE.MathUtils.clamp(i, 0, ZOOMS.length - 1);
    if (now) { zoomIndex = i; zoomAnim = null; view.ppu = ZOOMS[i]; settle(); return; }
    if (i === zoomIndex) return;
    zoomIndex = i;
    // Travel at the finer of the two grains, then settle on the new one.
    const g = grainAt(i);
    zoomAnim = { from: view.ppu, to: ZOOMS[i], t: 0, far0: view.far, far1: g.scale / g.ss };
    if (g.scale / g.ss < view.scale / view.ss) setGrain(g);
  }

  const offset = new THREE.Vector3();
  function update(dt) {
    if (turn) {
      turn.t = Math.min(1, turn.t + dt / 0.55);
      view.yaw = turn.from + (turn.to - turn.from) * easeInOut(turn.t);
      if (turn.t === 1) turn = null;
    }
    if (held !== null) view.yaw = held;
    if (zoomAnim) {
      zoomAnim.t = Math.min(1, zoomAnim.t + dt / 0.4);
      view.ppu = zoomAnim.from * Math.pow(zoomAnim.to / zoomAnim.from, easeInOut(zoomAnim.t));
      view.far = zoomAnim.far0 + (zoomAnim.far1 - zoomAnim.far0) * easeInOut(zoomAnim.t);
      if (zoomAnim.t === 1) { view.ppu = zoomAnim.to; zoomAnim = null; settle(); }
    }
    target.lerp(goal, 1 - Math.exp(-dt * 5));

    const cell = view.scale / view.ss; // device pixels per target pixel
    const yaw = view.yaw, ppu = view.density = view.ppu * view.base / cell;
    const cp = Math.cos(PITCH), sp = Math.sin(PITCH);
    right.set(Math.cos(yaw), 0, -Math.sin(yaw));
    up.set(-Math.sin(yaw) * sp, cp, -Math.cos(yaw) * sp);
    fwd.set(-Math.sin(yaw) * cp, -sp, -Math.cos(yaw) * cp);

    // Snap to whole texels on screen, then give the remainder back at device-pixel precision.
    const sx = target.dot(right) * ppu, sy = target.dot(up) * ppu;
    const ix = Math.round(sx), iy = Math.round(sy);
    glowCells();
    const n = cells;
    gatherMat.uniforms.uOff.value.set(((ix - (view.width >> 1)) % n + n) % n, ((iy - (view.height >> 1)) % n + n) % n);
    blitMat.uniforms.uShift.value.set(
      Math.round((sx - ix) * cell), Math.round((sy - iy) * cell));
    offset.copy(right).multiplyScalar(ix / ppu).addScaledVector(up, iy / ppu)
      .addScaledVector(fwd, target.dot(fwd) - DIST);
    camera.position.copy(offset);
    camera.rotation.set(-PITCH, yaw, 0, 'YXZ');
    camera.right = view.width / 2 / ppu; camera.left = -camera.right;
    camera.top = view.height / 2 / ppu; camera.bottom = -camera.top;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();

    // Always from the upper left of the picture: left faces are lit, right faces are in half shade.
    const a = yaw - 0.72;
    sun.position.set(Math.sin(a) * 24, 26, Math.cos(a) * 24);
    sun.target.position.set(0, 2, 0);
    sun.position.y += 2;
  }

  // Lets a figure show as a soft pixel shape through whatever hides it. Only the alpha of the target is
  // marked, once per pixel however many parts overlap, and the edge pass does the tinting.
  // Returns set(on, dt), which fades it in and out in a few steps.
  function showThrough(root) {
    const mark = new THREE.MeshBasicMaterial({
      depthFunc: THREE.GreaterDepth, depthWrite: false, toneMapped: false, blending: THREE.CustomBlending,
      blendSrc: THREE.ZeroFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ConstantAlphaFactor, blendDstAlpha: THREE.ZeroFactor,
    });
    mark.blendAlpha = 0.62;
    const solid = [], marks = [];
    root.traverse((o) => { if (o.isMesh && !o.material.transparent) solid.push(o); });
    for (const o of solid) {
      // After the world, so its depth is there to test against, but before the figure itself.
      const m = new THREE.Mesh(o.geometry, mark); m.renderOrder = 1; m.visible = false; o.renderOrder = 2;
      o.add(m); marks.push(m);
    }
    let k = 0;
    return (on, dt) => {
      k = THREE.MathUtils.clamp(k + (on ? dt : -dt) / 0.2, 0, 1);
      edgeMat.uniforms.uBehind.value = Math.ceil(k * 4) / 4;
      for (const m of marks) m.visible = k > 0;
    };
  }

  function pass(material, to) {
    quad.material = material;
    renderer.setRenderTarget(to);
    renderer.render(quad, quadCam);
  }

  function render() {
    renderer.info.reset();
    renderer.setRenderTarget(lowRes);
    renderer.render(scene, camera);
    drawMarks();
    gatherMat.uniforms.uN.value = edgeMat.uniforms.uCell.value = cells;
    edgeMat.uniforms.uOff.value.copy(gatherMat.uniforms.uOff.value);
    pass(gatherMat, glowA);
    const spread = spreadMat.uniforms;
    spread.tColor.value = glowA.texture; spread.uDir.value.set(1, 0); pass(spreadMat, glowB);
    spread.tColor.value = glowB.texture; spread.uDir.value.set(0, 1); pass(spreadMat, glowA);
    edgeMat.uniforms.uPx.value = 1 / view.density;
    pass(edgeMat, edged);
    blitMat.uniforms.uScale.value = view.scale;
    blitMat.uniforms.uSS.value = view.ss;
    pass(blitMat, null);
  }

  // Builds every shader before the first frame, on the driver's own threads where it can. Left to the first
  // render() they block the page, for about two seconds on a first visit. Each needs the target it will draw to.
  function compile() {
    renderer.setRenderTarget(lowRes);
    const jobs = [renderer.compileAsync(scene, camera)];
    for (const [material, to] of [[gatherMat, glowA], [spreadMat, glowA], [edgeMat, edged], [blitMat, null]]) {
      quad.material = material;
      renderer.setRenderTarget(to);
      jobs.push(renderer.compileAsync(quad, quadCam));
    }
    return Promise.all(jobs);
  }

  const ndc = new THREE.Vector2();
  const caster = new THREE.Raycaster();
  // Client coordinates to a world ray / world point to client coordinates.
  function getRay(clientX, clientY) {
    const b = canvas.getBoundingClientRect();
    const k = canvas.width / b.width / view.scale;
    const s = blitMat.uniforms.uShift.value;
    const px = (clientX - b.left) * k + s.x / view.scale + PAD;
    const py = (b.bottom - clientY) * k + s.y / view.scale + PAD;
    ndc.set((px / view.cols) * 2 - 1, (py / view.rows) * 2 - 1);
    caster.setFromCamera(ndc, camera);
    return caster.ray.clone();
  }
  const tmp = new THREE.Vector3();
  function toClient(point) {
    const b = canvas.getBoundingClientRect();
    const k = canvas.width / b.width / view.scale;
    const s = blitMat.uniforms.uShift.value;
    tmp.copy(point).project(camera);
    return {
      x: b.left + (((tmp.x + 1) / 2) * view.cols - PAD - s.x / view.scale) / k,
      y: b.bottom - (((tmp.y + 1) / 2) * view.rows - PAD - s.y / view.scale) / k,
    };
  }

  resize();
  update(0);
  return {
    renderer, scene, camera, view, sun, hemi,
    resize, update, render, compile, rotate, setZoom, getRay, toClient, target, hold, snapshot, restore, highlight, showThrough,
    get calm() { return calm.matches; },
    // Smoothly follow a point; pass true to jump there.
    follow(p, jump = false) { goal.copy(p); if (jump) target.copy(p); },
    get zoomIndex() { return zoomIndex; },
    get yaw() { return view.yaw; },
    get turning() { return !!turn; },
    // World units that fit across / up the screen at a zoom step.
    span: (i) => ({ w: (canvas.width / view.base + PAD * 2) / ZOOMS[i], h: (canvas.height / view.base + PAD * 2) / ZOOMS[i] }),
  };
}
