// Star Charting: a quiet night at the telescope. The notebook shows a shape; it hangs somewhere in the
// sky, turned a little, among stars that do not belong to it. Join the right stars before dawn.
import { PAL } from '../shared.js';

const NIGHT = 90, HINT = 20, FIGURES = 3;    // seconds, seconds, shapes a night
const SKYBANDS = ['#1d1b3a', '#252550', '#2f3266', '#3d437c', '#54568f', '#76699f'];
const DAWN = ['#4a4a86', '#6f63a0', '#9d7cae', '#c994ad', '#eab09c', '#f6cf96'];
const { sin, cos, PI, max, min, hypot, floor, round, random } = Math;
const shuffle = (list) => { const a = [...list]; for (let i = a.length - 1; i > 0; i--) { const j = floor(random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
const mix = (a, b, k) => '#' + [1, 3, 5].map((i) => round(parseInt(a.slice(i, i + 2), 16) * (1 - k) + parseInt(b.slice(i, i + 2), 16) * k).toString(16).padStart(2, '0')).join('');

export function create({ sound, hud, end, calm, SKY, learned, learn }) {
  const canvas = hud.add(document.createElement('canvas'), true), g = canvas.getContext('2d');
  canvas.setAttribute('aria-hidden', 'true');
  // Shapes not on the chart yet come first.
  const known = learned(), keys = shuffle(Object.keys(SKY)), tonight = [...keys.filter((k) => !known.includes(k)), ...keys.filter((k) => known.includes(k))].slice(0, FIGURES);

  let W = 1, H = 1, K = 3, back = null, backAt = -1;
  let time = 0, found = 0, slips = 0, idle = 0, stars = [], figure = null, joined = new Set(), from = null, near = null, pull = null, over = null, wait = 0, glow = 0, byKeys = false, twinkle = null;
  const wisps = [];                                       // links that did not hold, fading
  const id = (a, b) => (a < b ? `${a}-${b}` : `${b}-${a}`);
  const dot = (x, y, c, w = 1, h = 1) => { g.fillStyle = c; g.fillRect(round(x), round(y), w, h); };
  function line(x0, y0, x1, y1, c, gap = 0, t = 1) {
    const n = max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1);
    for (let i = 0; i <= n; i++) if (!gap || floor(i / 2) % gap === 0) dot(x0 + (x1 - x0) * i / n, y0 + (y1 - y0) * i / n, c, t, t);
  }

  // Stars keep their place as shares of the sky, so a resize only moves them.
  function room() {
    const phone = W < 200, top = phone ? 78 : 34, floorY = H - (phone ? 66 : 44);
    return { x: 12, y: top, w: W - 24, h: max(60, floorY - top) };
  }
  const book = () => (W < 200 ? { x: W - 60, y: H - 62, w: 56, h: 58 } : { x: W - 80 - Math.ceil(62 / K), y: H - 86, w: 76, h: 80 });
  function lay() {
    const a = room(), size = min(a.w * 0.62, a.h * 0.62, 118), S = SKY[tonight[found]];
    const tilt = (0.35 + random() * 0.55) * (random() < 0.5 ? -1 : 1);
    let pts = S.points.map(([x, y]) => { const u = (x - 50) / 100 * size, v = (y - 50) / 100 * size; return [u * cos(tilt) - v * sin(tilt), u * sin(tilt) + v * cos(tilt)]; });
    const x0 = min(...pts.map((p) => p[0])), x1 = max(...pts.map((p) => p[0])), y0 = min(...pts.map((p) => p[1])), y1 = max(...pts.map((p) => p[1]));
    const b = book(), blocked = (x, y) => x > b.x - 8 && y > b.y - 8;
    let ox = 0, oy = 0;
    for (let k = 0; k < 60; k++) {
      ox = a.x + random() * max(0, a.w - (x1 - x0)) - x0; oy = a.y + random() * max(0, a.h - (y1 - y0)) - y0;
      if (!pts.some(([x, y]) => blocked(x + ox, y + oy))) break;
    }
    pts = pts.map(([x, y]) => [x + ox, y + oy]);
    const all = pts.map(([x, y], i) => ({ x, y, own: i })), room2 = min(15, max(12, W / 17));
    for (let k = 0; k < 700 && all.length < pts.length + (W < 200 ? 12 : 20); k++) {
      const x = a.x + random() * a.w, y = a.y + random() * a.h;
      if (!blocked(x, y) && all.every((s) => hypot(s.x - x, s.y - y) > room2)) all.push({ x, y, own: -1 });
    }
    stars = shuffle(all).map((s) => ({ fx: s.x / W, fy: s.y / H, own: s.own, big: random() < 0.4, phase: random() * 9 }));
    figure = S; joined = new Set(); from = near = pull = null; idle = 0; twinkle = null; glow = 0;
    if (byKeys) near = stars[0];
    hud.say(`Find ${S.name.replace(/^The/, 'the')}`, 3.5);
  }
  const X = (s) => round(s.fx * W), Y = (s) => round(s.fy * H);

  function resize() {
    const dpr = window.devicePixelRatio || 1, short = min(innerWidth, innerHeight);
    K = max(2, round((short < 500 ? 2 : 3) * dpr) / dpr);
    canvas.width = W = Math.ceil(innerWidth / K); canvas.height = H = Math.ceil(innerHeight / K); backAt = -1;
  }

  // Sky, far stars and the edge of the island; redrawn in steps as dawn comes.
  function backdrop(step) {
    back ??= document.createElement('canvas'); back.width = W; back.height = H; backAt = step;
    const b = back.getContext('2d'), k = max(0, (step / 30 - 0.55) / 0.45), cols = SKYBANDS.map((c, i) => mix(c, DAWN[i], k * k)), n = cols.length - 1;
    const img = b.createImageData(W, H), rgb = cols.map((c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)));
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const v = y / H * n, f = min(1, max(0, (v % 1 - 0.4) / 0.2)), c = rgb[min(n, floor(v) + (f > (BAYER[(y & 3) * 4 + (x & 3)] + 0.5) / 16 ? 1 : 0))], o = (y * W + x) * 4;
      img.data[o] = c[0]; img.data[o + 1] = c[1]; img.data[o + 2] = c[2]; img.data[o + 3] = 255;
    }
    b.putImageData(img, 0, 0);
    const put = (x, y, w, h, c) => { b.fillStyle = c; b.fillRect(round(x), round(y), w, h); };
    if (k < 0.8) for (let i = 0; i < W * H / 700; i++) put((i * 97.3) % W, (i * 57.7) % (H * 0.86), 1, 1, i % 3 ? mix('#4a4f86', cols[2], k) : mix('#6b70a8', cols[2], k));
    // The garden's edge: grass, the telescope and Juno beside it.
    const dark = mix('#14122a', '#3a2d52', k), lit = mix('#231f42', '#5d4672', k), base = H - 12, cx = round(W * 0.3);
    for (let x = 0; x < W * 0.62; x++) { const h = 7 + 3 * sin(x * 0.05) + (x * 7 % 5 === 0 ? 3 : 0) - max(0, x - W * 0.5) * 0.5; if (h > 0) { put(x, base + 12 - h - 3, 1, h + 3, dark); put(x, base + 12 - h - 3, 1, 1, lit); } }
    const T = [cx, base - 4];
    for (let i = 0; i < 13; i++) for (const s of [-1, 0, 1]) put(T[0] + 1 + round(s * i * 0.4), T[1] - 9 + i, 1, 1, dark);
    for (let i = -6; i < 11; i++) put(T[0] + i, T[1] - 12 - round(i * 0.7), 3, 3, i > 7 ? lit : dark);
    // Untidy hair, head, coat, an arm to the eyepiece, two boots.
    const J = [T[0] - 14, T[1] + 3];
    for (const [x, y, w, h] of [[1, -19, 6, 1], [0, -18, 9, 2], [-1, -16, 10, 3], [0, -13, 8, 2], [1, -11, 6, 1], [0, -10, 7, 6], [6, -9, 3, 2], [0, -4, 3, 4], [4, -4, 3, 4]]) put(J[0] + x, J[1] + y, w, h, dark);
    for (const [x, y, w] of [[2, -20, 2], [5, -19, 2], [-1, -17, 1]]) put(J[0] + x, J[1] + y, w, 1, lit);

  }

  function drawStar(s, t) {
    const x = X(s), y = Y(s), on = s === near || s === from, blink = !calm && sin(t * 2 + s.phase) > 0.86, hint = s === twinkle && floor(t * 5) % 2 === 0;
    const used = s.own >= 0 && [...joined].some((k) => k.split('-').includes(String(s.own))), c = used ? PAL.mustardLight : hint ? PAL.white : blink ? '#aab4ee' : PAL.cream;
    if (s.big || used || hint) { dot(x - 1, y - 2, c, 3, 5); dot(x - 2, y - 1, c, 5, 3); dot(x, y - 3, c); dot(x, y + 3, c); dot(x - 3, y, c); dot(x + 3, y, c); } else { dot(x - 1, y - 1, c, 3, 3); dot(x, y - 2, c, 1, 5); dot(x - 2, y, c, 5, 1); }
    if (hint) for (const [a, b] of [[-6, 0], [6, 0], [0, -6], [0, 6]]) dot(x + a, y + b, PAL.white);
    if (on) { const c2 = s === from ? PAL.coral : PAL.white, r = 6; for (const [a, b] of [[-r, -r], [r - 2, -r], [-r, r], [r - 2, r]]) dot(x + a, y + b, c2, 3, 1); for (const [a, b] of [[-r, -r], [r, -r], [-r, r - 2], [r, r - 2]]) dot(x + a, y + b, c2, 1, 3); }
  }
  function drawBook() {
    const { x, y, w, h } = book();
    dot(x - 2, y - 1, PAL.ink, w + 4, h + 2); dot(x - 1, y - 2, PAL.ink, w + 2, h + 4); dot(x, y, PAL.cream, w, h); dot(x, y + h - 2, PAL.sand, w, 2);
    for (let i = 4; i < w - 3; i += 6) { dot(x + i, y - 3, PAL.stoneDark, 2, 5); }
    for (let i = 11; i < h - 4; i += 7) dot(x + 3, y + i, '#f3dfb4', w - 6, 1);
    const at = ([a, b]) => [x + 8 + a * (w - 17) / 100, y + 9 + b * (h - 19) / 100];
    figure.links.forEach(([a, b]) => { const [x0, y0] = at(figure.points[a]), [x1, y1] = at(figure.points[b]), on = joined.has(id(a, b)); line(x0, y0, x1, y1, on ? PAL.coral : PAL.plumLight, on ? 0 : 2); });
    for (const q of figure.points) { const [a, b] = at(q); dot(a - 1, b - 1, PAL.ink, 3, 3); }
  }

  function draw() {
    const step = floor(min(1, time / NIGHT) * 30);
    if (backAt !== step) backdrop(step);
    g.drawImage(back, 0, 0);
    const own = (i) => stars.find((s) => s.own === i), lit = glow > 0 && floor(glow * 8) % 2 ? PAL.white : PAL.mustardLight;
    for (const k of joined) { const [a, b] = k.split('-').map((i) => own(+i)); line(X(a), Y(a), X(b), Y(b), glow > 0 ? lit : PAL.mustard); }
    for (const w of wisps) if (w.t > 0.15) line(X(w.a), Y(w.a), X(w.b), Y(w.b), '#7c86c4', w.t > 0.6 ? 0 : 2);
    if (from && pull) line(X(from), Y(from), pull.x, pull.y, PAL.coralLight, 2);
    else if (from && near && near !== from) line(X(from), Y(from), X(near), Y(near), PAL.coralLight, 2);
    for (const s of stars) drawStar(s, time);
    drawBook();
  }

  function join(a, b) {
    if (a === b || over || glow > 0) return;
    const ok = a.own >= 0 && b.own >= 0 && figure.links.some(([i, j]) => id(i, j) === id(a.own, b.own)), k = id(a.own, b.own);
    if (!ok) { slips++; wisps.push({ a, b, t: 1 }); sound.play('miss'); return; }
    if (joined.has(k)) return;
    joined.add(k); idle = 0; twinkle = null; sound.play('star', { n: joined.size - 1 });
    if (joined.size === figure.links.length) {
      learn(tonight[found]); found++; glow = 1.8; from = pull = null; sound.play('figure'); hud.say(`${figure.name}! It goes on the chart.`, 2.2);
      if (found === FIGURES) { over = 'done'; wait = 1.9; }
    }
  }
  const nearest = (x, y, reach) => { let best = null, d0 = reach; for (const s of stars) { const d = hypot(X(s) - x, Y(s) - y); if (d < d0) { d0 = d; best = s; } } return best; };
  function choose(s) { if (from && from !== s) { join(from, s); from = glow > 0 ? null : s; } else from = from === s ? null : s; if (from) sound.play('click'); }

  resize(); lay();
  let pressed = null;
  return {
    update(dt, done) {
      if (!over) {
        time += dt; if (glow <= 0) idle += dt;
        if (idle > HINT && !twinkle) { const l = figure.links.find(([a, b]) => !joined.has(id(a, b))); twinkle = stars.find((s) => s.own === l[joined.size ? 1 : 0]); }
        if (glow > 0) { glow -= dt; if (glow <= 0) lay(); }
        if (time >= NIGHT) { over = 'dawn'; wait = 1.4; from = pull = null; hud.say('The sun is coming up.'); }
      } else { glow = max(0, glow - dt); if (!done && (wait -= dt) <= 0) {
        const left = max(0, Math.ceil(NIGHT - time));
        if (over === 'done') end({ won: true, title: 'A good night’s charting', text: `Three constellations with ${left} seconds of dark to spare. See the map table.`, score: found });
        else end({ won: false, title: 'Good morning', text: found ? `${found} of ${FIGURES} charted before dawn. ${found > 1 ? 'They are' : 'It is'} on the map table.` : 'Dawn came first. The notebook’s shape is always up there, only tilted.', score: found });
      } }
      for (let i = wisps.length - 1; i >= 0; i--) if ((wisps[i].t -= dt * 1.6) <= 0) wisps.splice(i, 1);
      draw();
      hud.score(`Charted ${found} of ${FIGURES}`); hud.meter(1 - time / NIGHT, 'Night');
    },
    // Drag from star to star, or tap one and then the next.
    pointer(type, p) {
      const x = p.x / K, y = p.y / K, s = nearest(x, y, p.touch ? 13 : 9);
      byKeys = false;
      if (glow > 0 || over) { pressed = pull = null; return; }
      if (type === 'move' && !pressed) { near = p.touch ? null : s; return; }
      if (type === 'down') { pressed = { s, x, y, was: from, moved: false }; if (s && !from) { from = s; sound.play('click'); } else if (s && from && s !== from) pressed.later = true; near = s; if (!s) from = null; return; }
      if (!pressed) return;
      if (type === 'move') {
        if (hypot(x - pressed.x, y - pressed.y) > 4) { if (!pressed.moved && pressed.s) from = pressed.s; pressed.moved = true; }
        if (!pressed.moved || !from) return;
        near = s; pull = { x, y };
        if (s && s !== from) { join(from, s); if (glow > 0) { pressed = pull = null; return; } from = s; sound.play('click'); } // one stroke can draw the lot
        return;
      }
      const q = pressed; pressed = pull = null;
      if (type === 'cancel') { from = null; return; }
      if (q.moved) { from = null; near = p.touch ? null : s; return; }
      if (q.s && q.was) choose(q.s);
    },
    key(code, down) {
      if (!down || glow > 0 || over) return;
      const way = { ArrowRight: [1, 0], KeyD: [1, 0], ArrowLeft: [-1, 0], KeyA: [-1, 0], ArrowUp: [0, -1], KeyW: [0, -1], ArrowDown: [0, 1], KeyS: [0, 1] }[code];
      byKeys = true;
      if (way) {
        if (!near) { near = from ?? nearest(W / 2, H / 2, 999); return; }
        let best = null, low = Infinity;
        for (const s of stars) {
          const dx = X(s) - X(near), dy = Y(s) - Y(near), on = dx * way[0] + dy * way[1], off = Math.abs(dx * way[1]) + Math.abs(dy * way[0]);
          if (s !== near && on > 0 && on + off * 2 < low && off < on * 1.8) { low = on + off * 2; best = s; }
        }
        if (best) near = best;
      } else if (code === 'Enter' || code === 'Space') { if (near) choose(near); }
      else if (code === 'Backspace') from = null;
    },
    resize() { resize(); draw(); },
    get state() { return { time, found, slips, over, glow, near: near && { x: X(near) * K, y: Y(near) * K }, links: figure.links.filter(([a, b]) => !joined.has(id(a, b))), at: Object.fromEntries(stars.filter((s) => s.own >= 0).map((s) => [s.own, { x: X(s) * K, y: Y(s) * K }])) }; },
    dispose() { back = null; },
  };
}
