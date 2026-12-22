// Every sound in the game, made from oscillators and noise. No audio files.
//
// createEngine(ctx) builds the mixer and the recipes on any context, so they can be rendered offline.
// createSound() runs one engine live: it waits for a gesture, remembers mute, sleeps with the tab,
// and swallows its own errors so a sound can never stop the game.
import { L } from './shared.js';

const MUSIC = 0.55;                  // the band, under everything else
const VOLUME = 0.62;                 // after the limiter, whose make-up gain it takes back
const STORE = 'windlass-muted';
const GOAT = { x: -4.7, z: 6.2, reach: 4.5 };
const STOVE = { x: -2, z: -2.6 };

const { PI, random, min, max, hypot, floor, sin } = Math;
const between = (a, b) => a + random() * (b - a);
const clamp01 = (v) => min(1, max(0, v));

// ---------------------------------------------------------------- what is underfoot
// The path and stepping stones as painted by src/exterior.js.
const PATH = [[0, 4.9], [0.15, 5.8], [0.8, 6.6], [0.9, 7.4], [0.7, 8.2]];
const STONES = [[2.0, 5.3], [3.2, 5.0], [3.7, 3.9], [3.6, -4.1], [2.3, -4.6], [0.9, -4.5], [-0.6, -4.7], [-2.0, -4.6], [-3.4, -4.3], [-4.9, -3.6], [-5.0, -2.2], [-4.9, -0.8], [-5.0, 0.7], [-4.55, 2.2], [-4.2, 3.7], [-2.6, 4.7], [-1.5, 5.4]];

export function surfaceAt({ x, y, z }) {
  if (x > L.minX && x < L.maxX && z > L.minZ && z < L.maxZ) {
    const s = L.stairs;
    return z < s.maxZ && x > s.topX && y > L.floorY + 0.05 ? 'stairs' : 'wood';
  }
  if (y < -0.1) return 'water';                                        // the only floor below the grass is the pond's
  if (Math.abs(x) < 1.6 && z >= L.maxZ && z < 4.96) return 'wood';     // porch planks
  if (Math.abs(x) < 0.9 && z >= 4.96 && z < 5.38) return 'stone';      // front step
  if (STONES.some(([a, b]) => hypot(x - a, z - b) < 0.38)) return 'stone';
  for (let i = 0; i < PATH.length - 1; i++) {
    const [ax, az] = PATH[i], dx = PATH[i + 1][0] - ax, dz = PATH[i + 1][1] - az;
    const k = clamp01(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz));
    if (hypot(x - ax - dx * k, z - az - dz * k) < 0.5) return 'path';
  }
  return 'grass';
}

// ---------------------------------------------------------------- noise
const RATE = 44100;                  // contexts at other rates resample it
function whiteNoise(seconds) {
  const b = new AudioBuffer({ numberOfChannels: 1, length: RATE * seconds, sampleRate: RATE }), d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = random() * 2 - 1;
  return b;
}

// Pink noise in stereo, with the end folded into the start so the loop has no seam.
function pinkNoise(seconds) {
  const n = RATE * seconds, fold = RATE / 2, b = new AudioBuffer({ numberOfChannels: 2, length: n, sampleRate: RATE });
  for (let c = 0; c < 2; c++) {
    const raw = new Float32Array(n + fold);
    let p = 0, q = 0, r = 0;
    for (let i = 0; i < raw.length; i++) {
      const w = random() * 2 - 1;
      p = 0.99765 * p + w * 0.099046; q = 0.963 * q + w * 0.2965164; r = 0.57 * r + w * 1.0526913;
      raw[i] = (p + q + r + w * 0.1848) * 0.16;
    }
    const d = b.getChannelData(c);
    d.set(raw.subarray(0, n));
    for (let i = 0; i < fold; i++) { const k = i / fold; d[i] = raw[i] * Math.sqrt(k) + raw[n + i] * Math.sqrt(1 - k); }
  }
  return b;
}
let made = null;
const noise = () => (made ??= { white: whiteNoise(2), pink: pinkNoise(7) });

// ---------------------------------------------------------------- music
// "Letting Out Rope": an original tune for the house. Easy-going, 4/4, in D like the radio's chime.
// Notes are MIDI numbers, one slot per quaver; 0 lets the last note ring.
const QUAVER = 60 / 88 / 2;
const chord = (bass, ...notes) => ({ bass, notes });
const D9 = chord(50, 57, 62, 64, 66), G9 = chord(43, 59, 62, 66, 69), Bm = chord(47, 57, 62, 66, 69), Em9 = chord(52, 55, 59, 62, 66);
const DF = chord(54, 57, 62, 66, 69), Em = chord(52, 55, 59, 62, 67), As = chord(45, 57, 62, 64, 67), Fm = chord(54, 57, 61, 64, 69);
const HOME = [D9, G9, Bm, Em9, G9, DF, Em, As], HOME_END = [...HOME.slice(0, 7), D9], AWAY = [Bm, Fm, G9, DF, Em, Fm, G9, As];
const TUNE = [
  [0, 0, 69, 71, 74, 0, 76, 0], [71, 0, 0, 69, 0, 0, 67, 0], [0, 66, 69, 0, 73, 0, 74, 0], [76, 0, 0, 0, 74, 71, 0, 0],
  [0, 0, 78, 76, 74, 0, 71, 0], [69, 0, 0, 74, 0, 0, 69, 0], [67, 0, 69, 71, 0, 69, 67, 0], [64, 0, 0, 0, 0, 0, 0, 0],
];
const TUNE_END = [...TUNE.slice(0, 6), [67, 0, 71, 74, 0, 73, 71, 0], [74, 0, 0, 0, 0, 0, 0, 0]];
const LIFT = [
  [78, 0, 0, 0, 76, 0, 74, 0], [73, 0, 0, 69, 0, 0, 0, 0], [71, 0, 74, 0, 78, 0, 79, 0], [78, 0, 0, 74, 0, 0, 69, 0],
  [0, 71, 74, 0, 76, 0, 0, 74], [73, 0, 0, 76, 0, 0, 73, 0], [74, 0, 71, 0, 69, 0, 67, 0], [69, 0, 0, 0, 0, 0, 0, 0],
];
// About two minutes round. The last part has no tune, so the ear gets a rest and the garden comes through.
const FORM = [
  { chords: [D9, G9, D9, G9] },
  { chords: HOME, tune: TUNE, lead: 'pluck' },
  { chords: HOME_END, tune: TUNE_END, lead: 'pluck', beat: true },
  { chords: AWAY, tune: LIFT, lead: 'whistle', beat: true },
  { chords: HOME_END, tune: TUNE_END, lead: 'both', beat: true },
  { chords: [G9, DF, Em, D9, G9, DF, Em, As] },
];
const PATTERN = [0, 2, 1, 3, 2, 1, 3, 2];
const hz = (midi) => 440 * 2 ** ((midi - 69) / 12);

// ---------------------------------------------------------------- engine
export function createEngine(ctx) {
  const gain = (v, to) => { const g = ctx.createGain(); g.gain.value = v; if (to) g.connect(to); return g; };
  const filter = (type, f, q, to) => { const n = ctx.createBiquadFilter(); n.type = type; n.frequency.value = f; n.Q.value = q; if (to) n.connect(to); return n; };

  // Mixer: near (feet, door, clicks), outdoor and indoor, each of the last two behind its own muffling filter.
  const out = gain(VOLUME, ctx.destination);
  const limiter = ctx.createDynamicsCompressor();
  limiter.threshold.value = -9; limiter.knee.value = 6; limiter.ratio.value = 12; limiter.attack.value = 0.003; limiter.release.value = 0.2;
  limiter.connect(out);
  const near = gain(0.8, limiter);
  const outGain = gain(1, limiter), outdoor = filter('lowpass', 9000, 0.3, outGain);
  const inGain = gain(0.2, limiter), indoor = filter('lowpass', 600, 0.3, inGain);
  const radio = gain(0.55, indoor);

  const { white, pink } = noise();
  const voices = new Set();
  const track = (src) => { voices.add(src); src.onended = () => { voices.delete(src); src.disconnect(); }; };

  // Move a parameter gently; skips changes too small to hear, but always lands on zero.
  const last = new Map();
  function ease(param, v, tc = 0.12) {
    const was = last.get(param);
    if (was !== undefined && (v === was || (v !== 0 && Math.abs(v - was) < Math.abs(was) * 0.02))) return;
    last.set(param, v);
    param.cancelScheduledValues(ctx.currentTime);
    param.setTargetAtTime(v, ctx.currentTime, tc);
  }

  // ---- building blocks: one swell-and-fade of a tone or of filtered noise
  function envelope(at, level, attack, decay, to) {
    const g = gain(0, to);
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(level, at + attack);
    g.gain.exponentialRampToValueAtTime(0.00005, at + attack + decay);
    g.gain.linearRampToValueAtTime(0, at + attack + decay + 0.01);
    return g;
  }
  function tone(to, { f, end = f, at = 0, attack = 0.003, decay, level, type = 'sine' }) {
    const t = ctx.currentTime + at, o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f, t);
    if (end !== f) o.frequency.exponentialRampToValueAtTime(end, t + attack + decay);
    o.connect(envelope(t, level, attack, decay, to));
    track(o); o.start(t); o.stop(t + attack + decay + 0.02);
  }
  function hiss(to, { f, end = f, q = 1, at = 0, attack = 0.003, decay, level, type = 'bandpass' }) {
    const t = ctx.currentTime + at, s = ctx.createBufferSource(), b = filter(type, f, q, envelope(t, level, attack, decay, to));
    s.buffer = white; s.loop = true;
    if (end !== f) { b.frequency.setValueAtTime(f, t); b.frequency.exponentialRampToValueAtTime(end, t + attack + decay); }
    s.connect(b);
    track(s); s.start(t, random() * 1.9); s.stop(t + attack + decay + 0.02);
  }
  const panned = (to, pan) => {
    if (!ctx.createStereoPanner) return to;
    const p = ctx.createStereoPanner(); p.pan.value = pan; p.connect(to); return p;
  };
  // Wood or rope under load: slow stick-and-slip pulses ringing in a narrow band.
  function creak(to, { f, pulse, at = 0, length, level }) {
    const t = ctx.currentTime + at, o = ctx.createOscillator(), n = 8, g = gain(0, to);
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(pulse, t);
    for (let i = 1; i <= n; i++) o.frequency.linearRampToValueAtTime(pulse * (1 + 0.5 * sin(PI * i / n)) * between(0.88, 1.12), t + length * i / n);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(level, t + length * 0.4);
    g.gain.linearRampToValueAtTime(level * 0.55, t + length * 0.7);
    g.gain.linearRampToValueAtTime(0, t + length);
    o.connect(filter('bandpass', f, 5, g)); o.connect(filter('bandpass', f * 1.9, 7, gain(0.5, g)));
    track(o); o.start(t); o.stop(t + length + 0.02);
  }

  // ---- one-shots. Each takes an optional { level, on, ... }
  const STEPS = {
    grass(v, p, run) {
      hiss(near, { f: 1150 * p, end: 700 * p, q: 0.7, attack: 0.014, decay: run ? 0.075 : 0.1, level: 0.1 * v });
      tone(near, { f: 92 * p, end: 58, decay: 0.06, level: 0.07 * v });
    },
    path(v, p) {
      for (let i = 0; i < 3; i++) hiss(near, { f: between(1700, 2700) * p, q: 1.2, at: i * between(0.012, 0.022), attack: 0.002, decay: between(0.02, 0.04), level: between(0.05, 0.09) * v });
      tone(near, { f: 105 * p, end: 66, decay: 0.055, level: 0.08 * v });
    },
    stone(v, p) {
      hiss(near, { f: 1500 * p, q: 1.6, attack: 0.002, decay: 0.035, level: 0.13 * v });
      tone(near, { f: 215 * p, end: 145, decay: 0.05, level: 0.08 * v });
    },
    wood(v, p) {
      tone(near, { f: 150 * p, end: 92, decay: 0.09, level: 0.13 * v });
      hiss(near, { f: 480 * p, q: 1.8, attack: 0.002, decay: 0.04, level: 0.13 * v });
    },
    stairs(v, p) {
      tone(near, { f: 188 * p, end: 122, decay: 0.1, level: 0.12 * v });
      hiss(near, { f: 760 * p, q: 2, attack: 0.002, decay: 0.045, level: 0.11 * v });
      if (random() < 0.14) creak(near, { f: between(420, 620), pulse: between(45, 60), at: 0.03, length: 0.22, level: 0.03 });
    },
    // A leg pushing through: a soft low swell, then a few drops falling back.
    water(v, p, run) {
      hiss(near, { f: 420 * p, end: 760 * p, q: 0.8, attack: 0.05, decay: run ? 0.2 : 0.26, level: 0.1 * v });
      hiss(near, { f: 1500 * p, end: 900, q: 0.7, at: 0.05, attack: 0.03, decay: 0.12, level: 0.03 * v });
      for (let i = 0; i < 2; i++) drip(near, between(0.12, 0.3), 0.018 * v);
    },
  };
  // A few plucked notes from the band's scale, for the minigames.
  const chime = (notes, gap, level = 0.08, to = near) => notes.forEach((n, i) => { tone(to, { f: hz(n), at: i * gap, attack: 0.004, decay: 0.5, level, type: 'triangle' }); tone(to, { f: hz(n) * 2, at: i * gap, attack: 0.002, decay: 0.2, level: level * 0.25 }); });
  // One drop: a tiny bubble whose pitch jumps up as it closes.
  const drip = (to, at, level) => { const f = between(620, 1150); tone(to, { f, end: f * between(1.4, 1.8), at, attack: 0.004, decay: 0.045, level }); };
  const latch = (at, level) => {
    hiss(near, { f: 1500, q: 3, at, attack: 0.001, decay: 0.022, level });
    tone(near, { f: 640, end: 500, at, decay: 0.03, level: level * 0.35, type: 'triangle' });
  };

  const recipes = {
    step({ surface = 'grass', foot = 0, run = false } = {}) {
      (STEPS[surface] ?? STEPS.grass)((run ? 1.25 : 0.9) * between(0.78, 1.08), (foot ? 1.05 : 0.96) * between(0.92, 1.08), run);
    },
    splash({ out = false, run = false } = {}) {                    // stepping into the pond, or climbing out
      const v = (out ? 0.6 : 1) * (run ? 1.25 : 1);
      hiss(near, { f: out ? 700 : 520, end: out ? 1200 : 1500, q: 0.6, attack: 0.02, decay: 0.3, level: 0.12 * v });
      if (!out) tone(near, { f: 150, end: 74, attack: 0.008, decay: 0.13, level: 0.09 * v });
      for (let i = 0; i < (out ? 6 : 4); i++) drip(near, 0.12 + i * between(0.06, 0.12), between(0.014, 0.03) * v);
    },
    // Washing dragged over a coat: soft overlapping brushes, brighter and closer together the harder it is pushed.
    swish({ level = 0.5 } = {}) {
      const v = 0.25 + 0.75 * level;
      for (let i = 0; i < 2; i++) hiss(near, { f: between(1500, 2300) * (0.8 + 0.5 * level), end: between(900, 1500), q: 0.6, at: i * between(0.04, 0.08), attack: between(0.03, 0.05), decay: between(0.1, 0.18), level: between(0.035, 0.055) * v });
      if (level > 0.45) hiss(near, { f: 320, end: 190, q: 0.7, attack: 0.02, decay: 0.12, level: 0.05 * level }); // the weight of the blanket
    },
    doorOpen() {
      latch(0, 0.12); latch(0.06, 0.07);
      creak(near, { f: between(520, 600), pulse: 58, at: 0.05, length: 0.34, level: 0.11 });
      hiss(near, { f: 320, end: 700, q: 0.6, at: 0.04, attack: 0.12, decay: 0.25, level: 0.035 });
    },
    doorClose() { creak(near, { f: between(430, 500), pulse: 66, length: 0.32, level: 0.1 }); },
    doorShut() {
      tone(near, { f: 112, end: 56, decay: 0.2, level: 0.24 });
      hiss(near, { f: 340, q: 0.7, attack: 0.002, decay: 0.07, level: 0.14 });
      latch(0.045, 0.09);
    },

    stove({ on = true } = {}) {
      if (on) {                                                    // a match, then the kindling catches
        hiss(indoor, { f: 3200, end: 2300, q: 0.9, attack: 0.03, decay: 0.2, level: 0.06 });
        hiss(indoor, { f: 260, end: 520, q: 0.6, at: 0.2, attack: 0.16, decay: 0.6, level: 0.16 });
      } else {                                                     // iron damper, last sigh
        for (const [f, level] of [[318, 0.07], [541, 0.045], [866, 0.02]]) tone(indoor, { f, decay: 0.22, level });
        hiss(indoor, { f: 1700, end: 600, q: 0.6, at: 0.04, attack: 0.04, decay: 0.6, level: 0.05 });
      }
    },
    pop({ level = 1 } = {}) {                                      // one crackle
      const f = between(900, 2600);
      hiss(indoor, { f, q: 1.4, attack: 0.001, decay: between(0.008, 0.035), level: between(0.05, 0.16) * level });
      if (random() < 0.25) tone(indoor, { f: f * 0.22, end: f * 0.12, decay: 0.035, level: 0.05 * level });
    },
    lamp({ on = true } = {}) {
      const p = on ? 1 : 0.8;
      hiss(indoor, { f: 2300 * p, q: 2, attack: 0.001, decay: 0.014, level: 0.14 });
      tone(indoor, { f: 520 * p, end: 400 * p, decay: 0.04, level: 0.07 });
      tone(indoor, { f: 1180 * p, at: 0.012, decay: 0.16, level: 0.013 });
    },
    globe() {
      hiss(indoor, { f: 420, end: 240, q: 0.8, attack: 0.05, decay: 1.5, level: 0.07 });
      tone(indoor, { f: 170, end: 130, decay: 0.07, level: 0.07 });
    },
    globeTick({ level = 1 } = {}) {
      tone(indoor, { f: between(690, 740), end: 520, attack: 0.001, decay: 0.022, level: 0.05 * level, type: 'triangle' });
      hiss(indoor, { f: 1900, q: 2, attack: 0.001, decay: 0.01, level: 0.045 * level });
    },
    scratch() {                                                    // one pencil stroke
      hiss(indoor, { f: between(2100, 3000), end: between(1900, 2600), q: 1.3, attack: 0.018, decay: between(0.04, 0.08), level: between(0.03, 0.06) });
    },
    paper() {
      for (let i = 0; i < 5; i++) hiss(indoor, { f: between(1300, 3000), q: 0.8, at: i * 0.075 + between(0, 0.03), attack: 0.025, decay: between(0.05, 0.12), level: between(0.03, 0.065) });
    },
    winch({ outside = false } = {}) { creak(outside ? outdoor : indoor, { f: 380, pulse: 42, length: 0.7, level: 0.09 }); },
    winchTick() {
      const p = between(0.95, 1.05);
      hiss(indoor, { f: 1650 * p, q: 2.5, attack: 0.001, decay: 0.018, level: 0.1 });
      tone(indoor, { f: 465 * p, end: 390, attack: 0.001, decay: 0.045, level: 0.05, type: 'triangle' });
    },
    winchStop() {
      tone(indoor, { f: 98, end: 55, decay: 0.16, level: 0.11 });
      hiss(indoor, { f: 420, q: 0.7, attack: 0.004, decay: 0.09, level: 0.08 });
    },
    lantern({ on = true, outside = false } = {}) {
      const p = on ? 1 : 0.84, to = outside ? outdoor : indoor;
      hiss(to, { f: on ? 420 : 900, end: on ? 800 : 380, q: 0.7, attack: 0.04, decay: 0.24, level: 0.08 });
      tone(to, { f: 1370 * p, at: 0.02, decay: 0.34, level: 0.028 });
      tone(to, { f: 2210 * p, at: 0.02, decay: 0.2, level: 0.012 });
    },
    gliderAway() { hiss(indoor, { f: 1900, end: 1100, q: 0.9, attack: 0.02, decay: 0.09, level: 0.06 }); },
    gliderHome() { for (let i = 0; i < 3; i++) hiss(indoor, { f: 1600 - i * 250, q: 1, at: i * 0.07, attack: 0.008, decay: 0.045, level: 0.05 - i * 0.012 }); },

    turn() { tone(near, { f: 430, end: 330, decay: 0.028, level: 0.03, type: 'triangle' }); tone(near, { f: 560, end: 450, at: 0.045, decay: 0.024, level: 0.02, type: 'triangle' }); },
    click() { tone(near, { f: 610, end: 440, attack: 0.002, decay: 0.028, level: 0.032, type: 'triangle' }); },

    // Garden things that answer a click.
    boing({ size = 1.7 } = {}) {                                   // a taut skin, patted
      const f = 190 / size;
      tone(outdoor, { f: f * 1.5, end: f, attack: 0.004, decay: 0.32, level: 0.2 });
      tone(outdoor, { f: f * 2.3, end: f * 1.9, at: 0.03, decay: 0.16, level: 0.05, type: 'triangle' });
      hiss(outdoor, { f: 700, end: 380, q: 0.8, attack: 0.004, decay: 0.09, level: 0.07 });
    },
    bleat() {
      const t = ctx.currentTime, long = between(0.5, 0.65), g = gain(0, outdoor), shiver = gain(0.65, g), o = ctx.createOscillator(), lfo = ctx.createOscillator();
      o.type = 'sawtooth'; o.frequency.setValueAtTime(330, t); o.frequency.linearRampToValueAtTime(410, t + 0.1); o.frequency.linearRampToValueAtTime(300, t + long);
      lfo.frequency.value = 17; lfo.connect(gain(0.35, shiver.gain));
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.16, t + 0.05); g.gain.linearRampToValueAtTime(0.11, t + long * 0.7); g.gain.linearRampToValueAtTime(0, t + long);
      o.connect(filter('bandpass', 950, 1.6, shiver)); o.connect(filter('bandpass', 1900, 3, gain(0.5, shiver)));
      for (const n of [o, lfo]) { track(n); n.start(t); n.stop(t + long + 0.02); }
    },
    rustle({ level = 1 } = {}) { for (let i = 0; i < 4; i++) hiss(outdoor, { f: between(2600, 4600), q: 0.7, at: i * 0.07 + between(0, 0.03), attack: 0.02, decay: between(0.05, 0.1), level: between(0.05, 0.09) * level }); },
    thud() { tone(outdoor, { f: 140, end: 70, decay: 0.08, level: 0.13 }); hiss(outdoor, { f: 900, q: 0.8, decay: 0.04, level: 0.05 }); },
    plip() { for (const [at, f] of [[0, 520], [0.13, 760], [0.24, 640]]) tone(outdoor, { f, end: f * 1.9, at, attack: 0.004, decay: 0.09, level: 0.09 }); },
    flap() { hiss(outdoor, { f: 1700, q: 2, attack: 0.001, decay: 0.03, level: 0.12 }); tone(outdoor, { f: 420, end: 330, decay: 0.07, level: 0.07, type: 'triangle' }); hiss(outdoor, { f: 2400, q: 0.8, at: 0.12, attack: 0.03, decay: 0.09, level: 0.05 }); },
    spin() { for (let i = 0; i < 9; i++) tone(outdoor, { f: 520 - i * 14, end: 420, at: 0.035 * i + 0.011 * i * i, attack: 0.001, decay: 0.03, level: 0.07 - i * 0.004, type: 'triangle' }); },
    swivel() { creak(outdoor, { f: 760, pulse: 70, length: 0.5, level: 0.06 }); latch(0.55, 0.05); },
    puff() { hiss(outdoor, { f: 500, end: 1100, q: 0.5, attack: 0.05, decay: 0.28, level: 0.11 }); },

    // Minigames
    found() { chime([74, 78, 81], 0.09, 0.06); },
    win() { chime([69, 74, 78, 81, 86], 0.11); },
    lose() { chime([74, 71, 67, 62], 0.17, 0.07); },
    hoop({ run = 0 } = {}) { const n = [62, 66, 69, 71, 74, 78, 81, 83, 86][min(8, run)]; chime([n, n + 7], 0.06); },
    miss() { tone(near, { f: 260, end: 200, attack: 0.01, decay: 0.16, level: 0.05, type: 'triangle' }); },
    storm() { hiss(near, { f: 240, end: 110, q: 0.6, attack: 0.02, decay: 0.6, level: 0.3 }); tone(near, { f: 70, end: 42, decay: 0.4, level: 0.16 }); },
    leak() { hiss(near, { f: 2800, end: 1900, q: 1.6, attack: 0.04, decay: 0.5, level: 0.07 }); },
    pick() { hiss(near, { f: 1500, q: 0.9, attack: 0.01, decay: 0.05, level: 0.07 }); },
    sew() { for (let i = 0; i < 4; i++) { tone(near, { f: 620 + i * 90, end: 560 + i * 90, at: i * 0.07, attack: 0.001, decay: 0.03, level: 0.06, type: 'triangle' }); hiss(near, { f: 2300, q: 1.2, at: i * 0.07 + 0.02, attack: 0.01, decay: 0.03, level: 0.05 }); } },
    slip() { hiss(near, { f: 1200, end: 500, q: 0.9, attack: 0.01, decay: 0.16, level: 0.09 }); tone(near, { f: 300, end: 190, at: 0.04, decay: 0.12, level: 0.05, type: 'triangle' }); },
    star({ n = 0 } = {}) { chime([[74, 76, 78, 81, 83, 86, 88, 90][n % 8]], 0, 0.06); },
    figure() { chime([74, 78, 81, 86, 90], 0.13, 0.06); },

    creak() {
      const to = panned(outdoor, between(-0.6, 0.6));
      if (random() < 0.5) creak(to, { f: between(300, 460), pulse: between(28, 40), length: between(0.7, 1.3), level: 0.1 });       // timber
      else for (let i = 0; i < 2; i++) creak(to, { f: between(620, 820), pulse: between(60, 85), at: i * 0.42, length: 0.34, level: 0.075 }); // rope
    },
    // A few loose chirps at chance pitches, so they never add up to a tune.
    bird() {
      const to = panned(outdoor, between(-0.8, 0.8)), base = between(2100, 3100), n = 2 + floor(random() * 3), v = between(0.6, 1);
      for (let i = 0, at = 0; i < n; i++, at += between(0.11, 0.24)) {
        const f = base * between(0.9, 1.14);
        tone(to, { f, end: f * between(0.8, 1.2), at, attack: 0.018, decay: between(0.05, 0.11), level: 0.045 * v });
      }
    },
    snore({ level = 1 } = {}) {                                    // in through the nose, out with a sigh
      const t = ctx.currentTime, g = gain(0, outdoor), flutter = gain(0.6, g), lfo = ctx.createOscillator(), src = ctx.createBufferSource();
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(0.32 * level, t + 0.7);
      g.gain.linearRampToValueAtTime(0, t + 1.4);
      lfo.frequency.setValueAtTime(19, t); lfo.frequency.linearRampToValueAtTime(25, t + 1.4);
      lfo.connect(gain(0.4, flutter.gain));
      src.buffer = white; src.loop = true; src.connect(filter('bandpass', 210, 3, flutter));
      for (const n of [lfo, src]) { track(n); n.start(t); n.stop(t + 1.42); }
      hiss(outdoor, { f: 620, end: 380, q: 1.2, at: 1.95, attack: 0.35, decay: 0.75, level: 0.045 * level });
    },
  };

  // ---- layers that run all the time behind a gain: wind, room, fire, glider
  function layer(type, f, q, to) {
    const g = gain(0, to), b = filter(type, f, q, g), s = ctx.createBufferSource();
    s.buffer = pink; s.loop = true; s.connect(b); s.start(0, random() * 6);
    return { gain: g.gain, freq: b.frequency };
  }
  const wind = layer('lowpass', 380, 0.5, outdoor);
  const breeze = layer('bandpass', 900, 0.8, outdoor);
  const room = layer('lowpass', 170, 0.4, indoor);
  const fire = layer('lowpass', 260, 0.5, indoor);
  const glide = layer('bandpass', 800, 0.9, indoor);

  // ---- the band. pump(until) writes the score ahead to that time on the audio clock.
  const band = gain(0, limiter), air = ctx.createDelay(2), again = gain(0.26, air);
  air.delayTime.value = QUAVER * 3; air.connect(filter('lowpass', 1900, 0.3, again)); air.connect(gain(0.3, band));
  const dry = gain(1, band); dry.connect(gain(0.45, air));
  const felt = filter('lowpass', 1300, 0.3, dry), pad = filter('lowpass', 750, 0.3, dry);

  function held(to, { f, at, attack, length, release, level, type = 'sine', wobble = 0 }) {
    const t = ctx.currentTime + at, o = ctx.createOscillator(), g = gain(0, to), end = t + max(length, attack) + release;
    o.type = type; o.frequency.value = f;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(level, t + attack);
    g.gain.linearRampToValueAtTime(level * 0.8, t + max(length, attack));
    g.gain.linearRampToValueAtTime(0, end);
    if (wobble) {
      const v = ctx.createOscillator(), d = gain(0, o.frequency);
      v.frequency.value = 4.8; d.gain.setValueAtTime(0, t); d.gain.linearRampToValueAtTime(f * wobble, t + 0.5);
      v.connect(d); track(v); v.start(t); v.stop(end);
    }
    o.connect(g); track(o); o.start(t); o.stop(end + 0.01);
  }
  const leads = {
    pluck(f, at, length, v) {
      tone(dry, { f, at, attack: 0.004, decay: 1.1, level: 0.13 * v, type: 'triangle' });
      tone(dry, { f: f * 2, at, attack: 0.002, decay: 0.45, level: 0.035 * v });
      tone(dry, { f: f * 4, at, attack: 0.001, decay: 0.09, level: 0.012 * v });
    },
    whistle(f, at, length, v) {
      held(dry, { f, at, attack: 0.07, length: length * 0.92, release: 0.16, level: 0.075 * v, wobble: 0.006 });
      held(dry, { f: f * 2, at, attack: 0.09, length: length * 0.85, release: 0.12, level: 0.009 * v });
    },
    both(f, at, length, v) { leads.pluck(f, at, length, v * 0.8); leads.whistle(f, at, length, v * 0.6); },
  };

  let part = 0, bar = 0, slot = 0, due = 0;
  function playSlot(when) {
    const { chords, tune, lead, beat } = FORM[part], { bass, notes } = chords[bar];
    // A touch of swing and a loose hand.
    const at = max(0, when - ctx.currentTime + (slot % 2 ? QUAVER * 0.09 : 0) + between(0, 0.009));
    if (slot === 0) for (const n of notes) for (const cents of [-4, 4]) {
      held(pad, { f: hz(n + cents / 100), at, attack: 0.7, length: QUAVER * 7, release: 1.1, level: 0.019, type: 'triangle' });
    }
    if (slot === 0 || slot === 5) tone(dry, { f: hz(bass), at, attack: 0.008, decay: slot ? 0.7 : 1.3, level: slot ? 0.07 : 0.13, type: 'triangle' });
    if (slot === 0 || random() < 0.86) tone(felt, { f: hz(notes[PATTERN[slot]]), at, attack: 0.006, decay: 0.75, level: 0.062 * between(0.7, 1), type: 'triangle' });
    if (beat && slot % 4 === 0) tone(dry, { f: 84, end: 52, at, decay: 0.11, level: 0.055 });
    if (beat && slot % 2) hiss(dry, { f: 5200, q: 0.6, at, attack: 0.012, decay: 0.045, level: 0.008 * between(0.7, 1.1) });
    const note = tune?.[bar][slot];
    if (note) {
      let length = 1;
      while (length < 6 && slot + length < 8 && !tune[bar][slot + length]) length++;
      leads[lead](hz(note), at, length * QUAVER, between(0.85, 1));
    }
  }
  const music = {
    level: band.gain,
    pump(until) {
      if (due < ctx.currentTime) due = ctx.currentTime + 0.03;
      while (due < until) {
        playSlot(due); due += QUAVER;
        if (++slot < 8) continue;
        slot = 0;
        if (++bar < FORM[part].chords.length) continue;
        bar = 0; part = part + 1 < FORM.length ? part + 1 : 1;    // the opening is only heard once
      }
    },
    rewind() { bar = slot = 0; due = 0; },                         // back to the start of this part
  };

  return {
    ctx, out, near, indoor, outdoor, radio, recipes, voices, music,
    layers: { wind, breeze, room, fire, glide },
    // 0 in the garden, 1 in the house.
    place(k) {
      ease(outdoor.frequency, 9000 * (360 / 9000) ** k, 0.25); ease(outGain.gain, 1 - 0.55 * k, 0.25);
      ease(indoor.frequency, 600 * (12000 / 600) ** k, 0.25); ease(inGain.gain, 0.2 + 0.8 * k, 0.25);
      ease(room.gain, 0.06 * k, 0.4);
    },
    gust(k, tc) {                                                  // 0 calm .. 1 blowing
      ease(wind.gain, 0.05 + 0.065 * k, tc); ease(wind.freq, 300 + 330 * k, tc);
      ease(breeze.gain, 0.004 + 0.018 * k, tc); ease(breeze.freq, 650 + 450 * k, tc);
    },
    band(v) { ease(band.gain, v, v ? 0.05 : 0.25); },
    fire(k) { ease(fire.gain, 0.09 * k, 0.35); },
    glider(k, tilt = 0) { ease(glide.gain, 0.15 * k, k ? 0.08 : 0.12); if (k) ease(glide.freq, 800 + 420 * tilt, 0.08); },
    quiet() { for (const v of [...voices]) { try { v.stop(); } catch { /* not started */ } } },
  };
}

// ---------------------------------------------------------------- live
export function createSound() {
  const AC = window.AudioContext || window.webkitAudioContext;
  const recall = () => { try { return localStorage.getItem(STORE) === '1'; } catch { return false; } };
  const remember = (v) => { try { localStorage.setItem(STORE, v ? '1' : '0'); } catch { /* storage blocked: lasts for this visit */ } };

  let engine = null, muted = recall(), asked = -Infinity, sleepTimer = 0, warned = false;
  const state = { radio: false, indoors: 0, stove: 0, stoveNear: 1, glider: 0, tilt: 0 };
  const wait = { gust: 0, bird: between(3, 7), creak: between(5, 11), pop: 0 };
  let breath = null;

  const oops = (err) => { if (!warned) { warned = true; console.warn('Sound trouble; the game carries on.', err); } };
  const safe = (fn) => (...args) => { try { return fn(...args); } catch (err) { oops(err); return undefined; } };
  const settle = (p) => { p?.catch?.(() => {}); };                 // a refused resume is retried on the next gesture

  // Playable now, or about to be: nothing is queued on a sleeping context, or it would all go off on waking.
  const awake = () => engine && !muted && !document.hidden && (engine.ctx.state === 'running' || performance.now() - asked < 400);

  function apply() {
    engine.place(state.indoors);
    engine.fire(state.stove * state.stoveNear);
    engine.glider(state.glider, state.tilt);
    engine.band(state.radio ? 0 : MUSIC * (1 - 0.2 * state.indoors));
  }
  function wake() {
    if (!engine || muted || document.hidden) return;
    clearTimeout(sleepTimer);
    const { ctx, out } = engine;
    out.gain.cancelScheduledValues(ctx.currentTime);
    out.gain.setTargetAtTime(VOLUME, ctx.currentTime, 0.02);
    if (ctx.state !== 'running') { asked = performance.now(); settle(ctx.resume()); }
  }
  // The radio takes over from the band while it is on.
  const pump = safe(() => { if (awake() && !state.radio) engine.music.pump(engine.ctx.currentTime + 0.6); });

  // Runs on gestures, and once at the start in case one came while the page was loading.
  const unlock = safe(() => {
    if (muted || !AC || document.hidden) return;
    if (navigator.userActivation && !navigator.userActivation.hasBeenActive) return;
    if (engine) { if (engine.ctx.state !== 'running') wake(); return; }
    const ctx = new AC();
    try { engine = createEngine(ctx); } catch (err) { settle(ctx.close()); throw err; }
    engine.out.gain.value = 0;
    engine.gust(0.3, 0.15); apply();
    wake(); pump();
    setInterval(pump, 150);
  });
  for (const type of ['pointerdown', 'pointerup', 'click', 'keydown']) addEventListener(type, unlock, true);
  setTimeout(safe(() => { if (AC) noise(); unlock(); }));         // get the slow part done before the first gesture

  document.addEventListener('visibilitychange', safe(() => {
    if (!engine) return;
    if (document.hidden) settle(engine.ctx.suspend()); else wake();
  }));

  function setMuted(next) {
    muted = !!next; remember(muted);
    if (!muted) { if (engine) wake(); else unlock(); return; }
    if (!engine) return;
    const { ctx, out } = engine;
    out.gain.cancelScheduledValues(ctx.currentTime);
    out.gain.setTargetAtTime(0, ctx.currentTime, 0.02);
    clearTimeout(sleepTimer);
    sleepTimer = setTimeout(safe(() => { if (muted) { engine.quiet(); settle(ctx.suspend()); } }), 180);
  }

  // Called every frame with where Juno is and how open the door is.
  // `away` is set while a minigame shows the island from outside.
  function update(dt, time, { position: p, inside, door, goatAwake = false, away = false }) {
    // Cross the threshold gradually, and let some of each side through an open door.
    const s = clamp01((3.9 - p.z) / 1.7), sill = !away && Math.abs(p.x) < 1 && p.y < 1.5 && p.z > 2.2 && p.z < 3.9;
    const k = sill ? s * s * (3 - 2 * s) : inside ? 1 : 0;
    state.indoors = away ? 0 : k + (0.5 - k) * 0.3 * door;
    state.stoveNear = 1 / (1 + (hypot(p.x - STOVE.x, p.z - STOVE.z, p.y > 2.6 ? 2.5 : 0) / 3.5) ** 2);
    const beat = floor((time * 1.5 + PI / 2) / (PI * 2));          // the goat breathes in as this ticks over
    const snore = breath !== null && beat !== breath;
    breath = beat;
    if (!awake()) return;
    apply();

    const due = (key, a, b) => { wait[key] -= dt; if (wait[key] > 0) return false; wait[key] = between(a, b); return true; };
    if (due('gust', 2.5, 6)) engine.gust(random() ** 1.5, between(1.2, 2.4));
    if (due('bird', 7, 19)) engine.recipes.bird();
    if (due('creak', 9, 23)) engine.recipes.creak();
    if (state.stove && due('pop', 0.04, random() < 0.25 ? 0.9 : 0.35)) engine.recipes.pop({ level: 0.35 + 0.65 * state.stoveNear });
    if (snore && !inside && !goatAwake && !away) {
      const d = hypot(p.x - GOAT.x, p.z - GOAT.z);
      if (d < GOAT.reach) engine.recipes.snore({ level: clamp01(1.25 * (1 - d / GOAT.reach)) });
    }
  }

  return {
    supported: !!AC,
    get muted() { return muted; },
    get engine() { return engine; },                               // for checks from the console
    toggleMute: safe(() => { setMuted(!muted); return muted; }),
    play: safe((name, options) => { if (awake()) engine.recipes[name](options); }),
    step: safe(({ foot, run }, position) => { if (awake()) engine.recipes.step({ surface: surfaceAt(position), foot, run }); }),
    stove: safe((on) => { state.stove = on ? 1 : 0; wait.pop = on ? 0.5 : 0; if (engine) apply(); }),
    radio: safe((on) => { state.radio = on; if (!engine) return; if (!on) engine.music.rewind(); apply(); pump(); }),
    glider: safe((k, tilt) => { state.glider = k; state.tilt = tilt; if (engine) apply(); }),
    // Shared context for the radio, or null while there is none.
    bus: safe(() => (engine ? { ctx: engine.ctx, out: engine.radio } : null)),
    update: safe(update),
  };
}
