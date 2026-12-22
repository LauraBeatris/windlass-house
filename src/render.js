// Pixel renderer: orthographic 2:1 camera, low-res target, outline pass, integer upscale.
import * as THREE from 'three';
import { PAL } from './shared.js';

const PITCH = Math.PI / 6;
const DIST = 60;
const PAD = 1; // spare texels round the edge, used by the sub-texel scroll
const TARGET_H = 400;

// Pixels per world unit. 16 * sqrt(2) draws a wall texel exactly one pixel wide at 45 degrees.
const UNIT = 16 * Math.SQRT2;
export const ZOOMS = [0.5, 0.75, 1, 1.5, 2, 3].map((k) => k * UNIT);

const quadVert = /* glsl */`
  out vec2 vUv;
  void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

// Depth is linear in an orthographic view, so its second difference is zero on any flat surface,
// a small step at a crease (the normal changes) and a big step at a silhouette.
const edgeFrag = /* glsl */`
  uniform sampler2D tColor, tDepth;
  uniform float uRange, uPx;
  uniform vec3 uInk;
  out vec4 outColor;
  ivec2 lim;
  float D(ivec2 p) { return texelFetch(tDepth, clamp(p, ivec2(0), lim), 0).r * uRange; }
  vec3 toSRGB(vec3 c) {
    c = clamp(c, 0.0, 1.0);
    return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
  }
  void main() {
    ivec2 p = ivec2(gl_FragCoord.xy);
    lim = textureSize(tDepth, 0) - 1;
    vec4 src = texelFetch(tColor, p, 0);
    vec3 col = toSRGB(src.rgb);
    if (src.a > 0.75) {
      float c = D(p);
      float l = D(p + ivec2(-1, 0)), r = D(p + ivec2(1, 0));
      float u = D(p + ivec2(0, 1)), d = D(p + ivec2(0, -1));
      float h = l + r - 2.0 * c, v = u + d - 2.0 * c;
      // Silhouette: a neighbour drops away much faster than the opposite side slopes.
      float far = max(max(l, r), max(u, d)) - c;
      float s = max(h, v);
      float sil = step(0.34 + 2.0 * uPx, s) * step(0.34 + 2.0 * uPx, far);
      // Convex crease: lit rim. Concave crease: soft contact line.
      float ridge = (1.0 - sil) * step(0.9 * uPx, s) * step(max(abs(h), abs(v)), 0.34 + 2.0 * uPx);
      float valley = (1.0 - sil) * step(0.9 * uPx, -min(h, v)) * step(-min(h, v), 0.3);
      col = mix(col, col * 0.30 + uInk * 0.45, sil);
      col = mix(col, min(col * 1.16 + 0.03, vec3(1.0)), ridge * 0.8);
      col = mix(col, col * 0.80 + uInk * 0.05, valley * (1.0 - ridge));
    }
    outColor = vec4(col, 1.0);
  }`;

const blitFrag = /* glsl */`
  uniform sampler2D tColor;
  uniform float uScale;
  uniform vec2 uShift;
  out vec4 outColor;
  void main() {
    ivec2 p = ivec2(floor((gl_FragCoord.xy + uShift) / uScale)) + ${PAD};
    outColor = vec4(texelFetch(tColor, clamp(p, ivec2(0), textureSize(tColor, 0) - 1), 0).rgb, 1.0);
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
  const hemi = new THREE.HemisphereLight('#dfe4ff', '#b79aa8', 1.75);
  const sun = new THREE.DirectionalLight('#fff0d2', 2.15);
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
    uRange: { value: camera.far - camera.near }, uPx: { value: 1 }, uInk: { value: ink },
  });
  const blitMat = quadMat(blitFrag, {
    tColor: { value: edged.texture }, uScale: { value: 1 }, uShift: { value: new THREE.Vector2() },
  });

  // --- View state
  const view = { width: 1, height: 1, scale: 1, ppu: ZOOMS[1], yaw: Math.PI / 4 };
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
    // Whole device pixels per texel, at least 400 texels tall when possible, never fewer than 270 px across on a narrow phone.
    const scale = Math.max(1, Math.min(Math.floor(h / TARGET_H), Math.floor(w / 270)));
    renderer.setSize(w, h, false);
    view.scale = scale;
    view.width = Math.ceil(w / scale) + PAD * 2;
    view.height = Math.ceil(h / scale) + PAD * 2;
    lowRes.setSize(view.width, view.height);
    edged.setSize(view.width, view.height);
  }

  function rotate(dir) {
    quarter += dir;
    turn = { from: view.yaw, to: Math.PI / 4 + quarter * Math.PI / 2, t: 0 };
  }

  function setZoom(i) {
    i = THREE.MathUtils.clamp(i, 0, ZOOMS.length - 1);
    if (i === zoomIndex) return;
    zoomIndex = i;
    zoomAnim = { from: view.ppu, to: ZOOMS[i], t: 0 };
  }

  const offset = new THREE.Vector3();
  function update(dt) {
    if (turn) {
      turn.t = Math.min(1, turn.t + dt / 0.55);
      view.yaw = turn.from + (turn.to - turn.from) * easeInOut(turn.t);
      if (turn.t === 1) turn = null;
    }
    if (zoomAnim) {
      zoomAnim.t = Math.min(1, zoomAnim.t + dt / 0.4);
      view.ppu = zoomAnim.from * Math.pow(zoomAnim.to / zoomAnim.from, easeInOut(zoomAnim.t));
      if (zoomAnim.t === 1) { view.ppu = zoomAnim.to; zoomAnim = null; }
    }
    target.lerp(goal, 1 - Math.exp(-dt * 5));

    const { yaw, ppu } = view;
    const cp = Math.cos(PITCH), sp = Math.sin(PITCH);
    right.set(Math.cos(yaw), 0, -Math.sin(yaw));
    up.set(-Math.sin(yaw) * sp, cp, -Math.cos(yaw) * sp);
    fwd.set(-Math.sin(yaw) * cp, -sp, -Math.cos(yaw) * cp);

    // Snap to whole texels on screen, then give the remainder back at device-pixel precision.
    const sx = target.dot(right) * ppu, sy = target.dot(up) * ppu;
    const ix = Math.round(sx), iy = Math.round(sy);
    blitMat.uniforms.uShift.value.set(
      Math.round((sx - ix) * view.scale), Math.round((sy - iy) * view.scale));
    offset.copy(right).multiplyScalar(ix / ppu).addScaledVector(up, iy / ppu)
      .addScaledVector(fwd, target.dot(fwd) - DIST);
    camera.position.copy(offset);
    camera.rotation.set(-PITCH, yaw, 0, 'YXZ');
    camera.right = view.width / 2 / ppu; camera.left = -camera.right;
    camera.top = view.height / 2 / ppu; camera.bottom = -camera.top;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();

    const a = yaw - 0.35;
    sun.position.set(Math.sin(a) * 22, 27, Math.cos(a) * 22);
    sun.target.position.set(0, 2, 0);
    sun.position.y += 2;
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
    edgeMat.uniforms.uPx.value = 1 / view.ppu;
    pass(edgeMat, edged);
    blitMat.uniforms.uScale.value = view.scale;
    pass(blitMat, null);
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
    ndc.set((px / view.width) * 2 - 1, (py / view.height) * 2 - 1);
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
      x: b.left + (((tmp.x + 1) / 2) * view.width - PAD - s.x / view.scale) / k,
      y: b.bottom - (((tmp.y + 1) / 2) * view.height - PAD - s.y / view.scale) / k,
    };
  }

  resize();
  update(0);
  return {
    renderer, scene, camera, view, sun, hemi,
    resize, update, render, rotate, setZoom, getRay, toClient, target,
    // Smoothly follow a point; pass true to jump there.
    follow(p, jump = false) { goal.copy(p); if (jump) target.copy(p); },
    get zoomIndex() { return zoomIndex; },
    get yaw() { return view.yaw; },
    get turning() { return !!turn; },
    // World units that fit across / up the screen at a zoom step.
    span: (i) => ({ w: view.width / ZOOMS[i], h: view.height / ZOOMS[i] }),
  };
}
