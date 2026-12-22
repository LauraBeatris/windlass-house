// Mouse and touch: what is under the pointer, clicks on things, and dragging the sky to turn the view.
// Walking stays in controls.js; it asks claim(event) first, so a click is never handled twice.
import * as THREE from 'three';

const DRAG = 7;               // px before a press is a drag
const LEAN = 0.45;            // how far past halfway a drag counts, in radians

const HAND = ['....XX..........', '...XooX.........', '...XooX.........', '...XooXXX.......', '...XooXooXXX....', '...XooXooXooXX..', '.XXXooXooXooXoX.', 'XooXoooooooooXoX', 'XoooooooooooooeX', '.XooooooooooooeX', '..XoooooooooooeX', '..XoooooooooooeX', '...XooooooooeeX.', '....XooooooeeX..', '....XeeeeeeeeX..', '....XXXXXXXXXX..'];
function pixelCursor() {
  const c = document.createElement('canvas'), k = 2; c.width = c.height = 16 * k;
  const g = c.getContext('2d'), ink = { X: '#2b1f33', o: '#fbeecb', e: '#dfb988' };
  HAND.forEach((row, y) => [...row].forEach((ch, x) => { if (ink[ch]) { g.fillStyle = ink[ch]; g.fillRect(x * k, y * k, k, k); } }));
  return `url(${c.toDataURL()}) 9 1, pointer`;
}

export function createPointer({ px, things, sky, controls, kid, sound, canvas, tip, onGame }) {
  const hand = pixelCursor();
  let mouse = null, over = null, hot = null, byKeys = false;
  let press = null;             // { id, x, y, yaw, sky, moved }
  let quiet = 0;                // clicks before this time belong to a drag
  let errand = null;            // { thing, spot } while Juno walks over to use something
  let on = true, frame = 0;

  const cloudThing = (s) => (s.thing ??= { id: 'cloud', name: 'Cloud', meshes: () => [s.mesh], act: (_, ray) => { sky.poke(s, ray); sound.play('puff'); } });
  function look(x, y) {
    const ray = px.getRay(x, y), hit = things.pick(ray);
    const s = hit.thing ? null : sky.pick(ray, !hit.solid);
    return { ray, thing: hit.thing ?? (s ? cloudThing(s) : null), point: hit.point, empty: !hit.thing && !hit.solid };
  }

  function show(thing, keys = false) {
    if (thing === hot && keys === byKeys) return;
    hot = thing; byKeys = keys;
    px.highlight(thing ? thing.meshes() : null);
    canvas.style.cursor = thing && !keys ? hand : '';
    tip.hidden = !thing;
    if (thing) tip.textContent = thing.name + (keys ? ' (Enter)' : '');
  }
  function placeTip() {
    if (tip.hidden) return;
    const p = byKeys || !mouse ? px.toClient(hot.at) : mouse, w = tip.offsetWidth, h = tip.offsetHeight;
    const x = byKeys ? p.x - w / 2 : p.x + 16, y = p.y - h - 12;
    tip.style.transform = `translate(${Math.round(THREE.MathUtils.clamp(x, 10, innerWidth - w - 10))}px, ${Math.round(y < 10 ? p.y + 28 : y)}px)`;
  }

  function use(thing, point = null, ray = null) {
    errand = null;
    if (!thing.item) { thing.act(point, ray ?? px.getRay(innerWidth / 2, innerHeight / 2)); if (thing.game) onGame(thing.game); return; }
    const { item } = thing;
    controls.walkTo(item.position);
    errand = { thing, spot: controls.destination?.clone() ?? null };
    arrive();
  }
  const close = (item) => item.position.distanceTo(controls.position) < item.radius && (item.level === 0 ? controls.level === 0 : controls.level === 1);
  function arrive() {
    if (!errand) return;
    const { item } = errand.thing, d = item.position.distanceTo(controls.position);
    if (controls.walking && !(close(item) && d < item.radius * 0.45)) return;
    const { thing, spot } = errand; errand = null;
    // Stopped short, by a key, the stick or something in the way: leave it.
    if (!close(item) || (spot && Math.hypot(spot.x - controls.position.x, spot.z - controls.position.z) > item.radius * 0.6)) return;
    controls.stop();
    kid.group.rotation.y = Math.atan2(thing.at.x - controls.position.x, thing.at.z - controls.position.z);
    item.activate(); if (thing.game) onGame(thing.game);
  }

  // Asked by controls.js on every touch press and every click on the canvas.
  function claim(e) {
    if (!on) return true;
    if (e.type === 'pointerdown') return e.isPrimary && look(e.clientX, e.clientY).empty && begin(e, true);
    if (performance.now() < quiet) { quiet = 0; return true; }
    const { thing, point, ray } = look(e.clientX, e.clientY);
    if (!thing) { errand = null; return false; }
    use(thing, point, ray);
    return !thing.walk;
  }

  function begin(e, empty) {
    press = { id: e.pointerId, x: e.clientX, y: e.clientY, yaw: px.yaw, sky: empty, moved: false };
    return true;
  }
  const swing = (dx) => -dx * (Math.PI / 2) / Math.min(420, Math.max(220, innerWidth * 0.45));
  function onDown(e) { if (on && e.pointerType === 'mouse' && e.button === 0) { quiet = 0; begin(e, look(e.clientX, e.clientY).empty); } }
  function onMove(e) {
    if (e.pointerType === 'mouse') { mouse = e.target === canvas ? { x: e.clientX, y: e.clientY } : null; frame = 0; }
    if (e.pointerId !== press?.id) return;
    const dx = e.clientX - press.x, dy = e.clientY - press.y;
    if (!press.moved && Math.hypot(dx, dy) > DRAG) { press.moved = true; press.yaw = px.yaw; press.x = e.clientX; show(null); if (press.sky) canvas.style.cursor = 'grabbing'; return; }
    if (press.moved && press.sky && !px.calm) px.hold(press.yaw + swing(dx));
  }
  function onUp(e) {
    if (e.pointerId !== press?.id) return;
    const { moved, sky: turning, x, yaw } = press; press = null;
    if (!moved) return;
    quiet = performance.now() + 350; canvas.style.cursor = '';
    if (!turning) return;
    const by = swing(e.clientX - x), before = Math.round((yaw - Math.PI / 4) / (Math.PI / 2));
    if (px.calm) { if (Math.abs(by) > 0.3) { px.rotate(Math.sign(by)); sound.play('turn'); } return; }
    px.hold(px.yaw); px.hold(null, Math.sign(by) * Math.min(LEAN, Math.abs(by)));
    if (Math.round((yaw + by + Math.sign(by) * Math.min(LEAN, Math.abs(by)) - Math.PI / 4) / (Math.PI / 2)) !== before) sound.play('turn');
  }

  // Keyboard: N steps through what is on screen, Enter uses it.
  function next(dir) {
    const seen = things.list.filter((t) => {
      if (t.small || !t.visible()) return false;
      const p = px.toClient(t.at);
      return p.x > 0 && p.y > 0 && p.x < innerWidth && p.y < innerHeight && look(p.x, p.y).thing === t;
    }).map((t) => [px.toClient(t.at).x, t]).sort((a, b) => a[0] - b[0]).map((p) => p[1]);
    if (!seen.length) { show(null); return; }
    const i = byKeys ? seen.indexOf(hot) : -1;
    show(seen[(i + dir + seen.length + (i < 0 && dir < 0 ? 1 : 0)) % seen.length], true); placeTip();
  }
  function onKey(e) {
    if (!on || e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.code === 'KeyN') { next(e.shiftKey ? -1 : 1); return; }
    if (e.key === 'Enter' && byKeys && hot && !(e.target instanceof Element && e.target.closest('button, a'))) { const t = hot; use(t, null, null); return; }
    if (e.key === 'Escape' && byKeys) show(null);
    if (/^(Key[WASD]|Arrow)/.test(e.code)) { errand = null; if (byKeys) show(null); }
  }

  canvas.addEventListener('pointerdown', onDown);
  addEventListener('pointermove', onMove);
  addEventListener('pointerup', onUp);
  addEventListener('pointercancel', onUp);
  addEventListener('keydown', onKey);
  document.documentElement.addEventListener('pointerleave', () => { mouse = null; });
  addEventListener('blur', () => { mouse = null; });

  return {
    claim, use,
    get hot() { return hot; },
    // Off while a minigame has the screen.
    enable(v) {
      on = v; errand = null; mouse = null; press = null; quiet = 0; show(null);
      canvas.style.cursor = '';
    },
    update() {
      if (!on) return;
      arrive();
      if (byKeys) { if (!hot.visible()) show(null); } else if (!press?.moved && frame-- <= 0) {
        frame = 5; // things drift about, so look again now and then even if the mouse is still
        over = mouse ? look(mouse.x, mouse.y).thing : null; show(over);
      }
      placeTip();
    },
  };
}
