// What the three minigames share: the frame round them, best results, the invite and the logbook.
//
// A game is `create(ctx)` returning { update(dt), pointer?(type, point), key?(code, down), resize?(), dispose() }.
// It gets everything through ctx, and calls ctx.end({ won, title, text, score }) once. One instance per run.

export const GAMES = {
  glider: { title: 'Glider Run', line: 'Rise and dive through the hoops to stay up: mouse, drag or ↑ ↓', clue: 'Something in the loft wants to fly.', best: (n) => `${n} of 24 hoops` },
  balloons: { title: 'Patch the Balloons', line: 'Find each leak by its puffs, pick the matching cloth and patch it', clue: 'Ask a balloon, or the winch that holds them.', best: (n) => `${n}% height kept` },
  stars: { title: 'Star Charting', line: 'Find the notebook’s shape in the sky and join its stars', clue: 'Look out from the edge of the garden.', best: (n) => `${n} of 3 in one night` },
};

// Constellations of this sky. Points are 0..100 across and down; links join them.
export const SKY = {
  windlass: { name: 'The Windlass', points: [[14, 34], [40, 18], [66, 34], [66, 64], [40, 80], [14, 64], [90, 64], [90, 88]], links: [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 0], [3, 6], [6, 7]] },
  goat: { name: 'The Snoring Goat', points: [[8, 80], [16, 46], [56, 46], [74, 24], [94, 34], [62, 6], [60, 82]], links: [[0, 1], [1, 2], [2, 3], [3, 4], [3, 5], [2, 6]] },
  kettle: { name: 'The Kettle', points: [[28, 44], [68, 44], [80, 84], [18, 84], [48, 14], [2, 46]], links: [[0, 1], [1, 2], [2, 3], [3, 0], [0, 4], [4, 1], [3, 5]] },
  dart: { name: 'The Paper Dart', points: [[96, 20], [4, 40], [36, 54], [44, 90], [58, 62]], links: [[0, 1], [1, 2], [2, 0], [2, 3], [3, 4], [4, 0]] },
  boot: { name: 'The Lost Wellington', points: [[30, 6], [64, 6], [62, 56], [96, 70], [94, 92], [28, 92]], links: [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 0]] },
  balloon: { name: 'The Sixth Balloon', points: [[50, 4], [84, 30], [68, 62], [32, 62], [16, 30], [50, 96]], links: [[0, 1], [1, 2], [2, 3], [3, 4], [4, 0], [2, 5], [3, 5]] },
};

const STORE = 'windlass-games';
function openSave() {
  let s = {};
  try { s = JSON.parse(localStorage.getItem(STORE)) ?? {}; } catch { /* blocked or spoiled: start afresh */ }
  const save = { found: {}, best: {}, stars: [] };
  for (const id in GAMES) { if (s.found?.[id]) save.found[id] = true; if (Number.isFinite(s.best?.[id])) save.best[id] = s.best[id]; }
  if (Array.isArray(s.stars)) save.stars = s.stars.filter((k, i, a) => SKY[k] && a.indexOf(k) === i);
  save.keep = () => { try { localStorage.setItem(STORE, JSON.stringify(save)); } catch { /* lasts for this visit */ } };
  return save;
}

const CSS = `
  @media (min-width: 641px) and (pointer: fine) { #hint { max-width: calc(100vw - 392px); } }
  #tip { position: fixed; left: 0; top: 0; z-index: 3; padding: 3px 9px 6px; font-size: 15px; white-space: nowrap; pointer-events: none; }
  #tip[hidden], #invite[hidden], #book[hidden], #stage[hidden], #stage [hidden] { display: none; }
  #invite { position: fixed; z-index: 4; left: 50%; top: max(20px, env(safe-area-inset-top)); translate: -50% 0; display: flex; gap: 12px; }
  #invite button { min-height: 44px; padding: 8px 14px 11px; white-space: nowrap; }
  #invite kbd, #stage kbd { font: inherit; font-weight: 600; background: var(--ink); color: var(--cream); padding: 0 7px 2px; margin-right: 8px; }
  #invite .no { width: 44px; padding: 0 0 3px; }
  #tools { z-index: 6; }
  #tools .pips { position: absolute; display: flex; gap: 3px; margin-top: 30px; }
  #tools .pips i { width: 6px; height: 4px; background: var(--sand); }
  #tools .pips i.on { background: var(--coral); }
  #tools button[data-act="book"] svg { margin-top: -8px; }

  #book { position: fixed; z-index: 7; right: 17px; bottom: calc(var(--edge) + 68px); width: min(350px, calc(100vw - 34px)); padding: 14px 16px 18px; }
  #book h2, #stage h2 { font: 600 20px/1.2 inherit; font-family: inherit; margin: 0; }
  #book ul { list-style: none; margin: 20px 0 0; padding: 0; display: grid; gap: 12px; }
  #book li { display: grid; grid-template-columns: 1fr auto; gap: 2px 12px; align-items: center; min-height: 44px; }
  #book li b { font-weight: 600; color: #a8403f; }
  #book li span { grid-column: 1; font-size: 15px; }
  #book li button { grid-column: 2; grid-row: 1 / span 2; min-height: 40px; padding: 4px 14px 8px; background: var(--mustard); }
  #book .shut { position: absolute; right: 8px; top: 8px; width: 40px; height: 40px; background: none; box-shadow: none; font-size: 20px; }

  #stage { position: fixed; inset: 0; z-index: 5; touch-action: none; outline: none; }
  #stage::before { content: ""; position: absolute; inset: 0; background: #cfcdf2; opacity: 0; pointer-events: none; animation: blink .45s steps(5); }
  @keyframes blink { from { opacity: 1; } to { opacity: 0; } }
  #stage > canvas { position: absolute; inset: 0; width: 100%; height: 100%; image-rendering: pixelated; }
  #stage .top { position: absolute; left: 17px; right: 17px; top: max(17px, env(safe-area-inset-top)); display: grid; grid-template-columns: minmax(0, max-content) 1fr auto auto; gap: 12px; align-items: start; pointer-events: none; }
  #stage .top > * { pointer-events: auto; }
  #stage .title { grid-column: 1; padding: 7px 13px 10px; }
  #stage .title p { margin: 1px 0 0; font-size: 15px; }
  #stage .score { grid-column: 3; padding: 7px 13px 11px; min-width: 128px; }
  #stage .score .bar { height: 8px; margin-top: 5px; background: var(--ink); padding: 2px; }
  #stage .score .bar i { display: block; height: 4px; background: var(--coral); transform-origin: left; }
  #stage .score .bar.fine i { background: #4a8a7f; }
  #stage .score .name { font-size: 14px; }
  #stage .do { grid-column: 4; display: flex; gap: 12px; }
  #stage .do button, #stage .side { width: 44px; height: 44px; padding: 0; display: grid; place-items: center; }
  #stage svg, #tools svg { shape-rendering: crispEdges; fill: currentColor; }
  #stage .do svg, #stage .side svg { width: 24px; height: 24px; }
  #stage .side { position: absolute; top: 50%; }
  #stage .side.l { left: 17px; } #stage .side.r { right: 17px; }
  #stage .say { position: absolute; left: 50%; bottom: calc(var(--edge) + 84px); translate: -50% 0; padding: 6px 13px 9px; max-width: calc(100vw - 34px); pointer-events: none; text-align: center; width: max-content; }
  #stage .tray { position: absolute; left: 50%; bottom: calc(var(--edge) + 3px); translate: -50% 0; display: flex; gap: 12px; }
  #stage .tray button { width: 52px; height: 52px; padding: 5px; position: relative; }
  #stage .tray canvas { width: 100%; height: 100%; display: block; image-rendering: pixelated; }
  #stage .tray b { position: absolute; left: 0; bottom: 0; font-size: 13px; line-height: 14px; background: var(--ink); color: var(--cream); padding: 0 4px 1px; }
  #stage .tray button[aria-pressed="true"] { background: var(--coral); translate: 0 -7px; }
  #stage .over { position: absolute; left: 50%; top: 50%; translate: -50% -50%; width: min(360px, calc(100vw - 40px)); padding: 20px 22px 24px; text-align: center; }
  #stage .over p { margin: 8px 0 0; }
  #stage .over .best { color: #a8403f; font-weight: 600; }
  #stage .over div { display: flex; gap: 14px; justify-content: center; margin-top: 18px; }
  #stage .over button { min-height: 44px; padding: 6px 18px 10px; }
  #stage .over button:first-child { background: var(--mustard); }
  .playing #hint, .playing #label, .playing #invite, .playing #tip, .playing #book, .playing #tools > :not([data-act="mute"]) { display: none !important; }
  .playing #tools { pointer-events: none; } .playing #tools button { pointer-events: auto; }
  @media (pointer: coarse), (max-width: 640px) {
    #tools .gap { min-width: 0; }
    #book { left: 17px; right: 17px; width: auto; }
    #invite kbd, #stage kbd, #stage .tray b { display: none; }
    #stage .top { left: 14px; right: 14px; gap: 10px; grid-template-columns: 1fr auto; }
    #stage .title { grid-column: 1 / -1; grid-row: 2; padding: 5px 11px 8px; justify-self: start; }
    #stage .title h2 { display: none; }
    #stage .score { grid-column: 1; grid-row: 1; padding: 4px 11px 8px; justify-self: start; }
    #stage .do { grid-column: 2; grid-row: 1; }
    #stage .tray, #stage .say { bottom: calc(var(--edge) + 68px); }
    #stage .tray + .say { bottom: calc(var(--edge) + 144px); }
    #stage .tray button { width: 50px; height: 50px; }
    #stage .side { top: auto; bottom: calc(var(--edge) + 3px); }
    #stage .side.l { left: auto; right: 76px; }
  }
  @media (max-width: 640px) and (max-height: 480px) { #stage .say { display: none; } }
  @media (max-width: 374px) { #tools { gap: 8px; } }
  @media (prefers-reduced-motion: reduce) { #stage::before { animation: none; } }
`;

const el = (tag, props = {}, ...kids) => { const n = document.createElement(tag); for (const [k, v] of Object.entries(props)) { if (k in n) n[k] = v; else n.setAttribute(k, v); } n.append(...kids); return n; };
const icon = (d) => { const s = document.createElement('span'); s.innerHTML = `<svg viewBox="0 0 12 12" aria-hidden="true"><path d="${d}"/></svg>`; return s.firstChild; };
const ICONS = {
  again: 'M3 1h1v1h4v1h2v1h1v4h-1v1H8v1H4V9h4V8h1V4H8V3H4v2H3V4H2V3H1V2h2z',
  shut: 'M2 2h2v1h1v1h2V3h1V2h2v2H9v1H8v2h1v1h1v2H8V9H7V8H5v1H4v1H2V8h1V7h1V5H3V4H2z',
  left: 'M7 2h2v8H7V9H6V8H5V7H4V5h1V4h1V3h1z', right: 'M5 2H3v8h2V9h1V8h1V7h1V5H7V4H6V3H5z',
  book: 'M1 5h2V4h2V3h3V2h3v2h-1v2H9v2H8v2H7V8H6V7H4V6H1z',
};

export function createShell({ px, sky, exterior, controls, sound, canvas, tools, version = '', onStars = () => {}, onMode = () => {} }) {
  const save = openSave();
  document.head.append(el('style', { textContent: CSS }));
  const stageGone = () => canvas.focus({ preventScroll: true });

  // ---- tip and invite
  const tip = el('div', { id: 'tip', className: 'plate', role: 'status', hidden: true });
  const yes = el('button', { className: 'plate', type: 'button' }), no = el('button', { className: 'plate no', type: 'button', ariaLabel: 'Not now', textContent: '×' });
  const invite = el('div', { id: 'invite', hidden: true }, yes, no);
  let offered = null, offerLeft = 0;
  function offer(id) {
    if (active) return;
    offered = id; offerLeft = 12; invite.hidden = false;
    yes.replaceChildren(el('kbd', { textContent: 'G' }), `Play ${GAMES[id].title}`);
    if (!save.found[id]) { save.found[id] = true; save.keep(); drawBook(); sound.play('found'); }
  }
  function decline() { offered = null; invite.hidden = true; }
  yes.addEventListener('click', () => start(offered));
  no.addEventListener('click', () => { decline(); stageGone(); });

  // ---- logbook: which games have been found
  const pips = el('span', { className: 'pips' }), bookButton = el('button', { className: 'plate', type: 'button' }, icon(ICONS.book), pips);
  bookButton.dataset.act = 'book'; bookButton.setAttribute('aria-expanded', 'false'); bookButton.setAttribute('aria-controls', 'book');
  tools.querySelector('.gap').before(bookButton);
  const rows = el('ul'), shut = el('button', { className: 'plate shut', type: 'button', ariaLabel: 'Close', textContent: '×' });
  const book = el('section', { id: 'book', className: 'plate', hidden: true, ariaLabel: 'Games found' }, el('h2', { textContent: 'Juno’s logbook' }), shut, rows);
  function drawBook() {
    const n = Object.keys(save.found).length, all = Object.keys(GAMES).length;
    pips.replaceChildren(...Object.keys(GAMES).map((id) => el('i', { className: save.found[id] ? 'on' : '' })));
    bookButton.title = bookButton.ariaLabel = `Games found: ${n} of ${all}`;
    rows.replaceChildren(...Object.entries(GAMES).map(([id, g]) => {
      if (!save.found[id]) return el('li', {}, el('b', { textContent: '? ? ?' }), el('span', { textContent: g.clue }));
      const play = el('button', { className: 'plate', type: 'button', textContent: 'Play', ariaLabel: `Play ${g.title}` });
      play.addEventListener('click', () => start(id));
      return el('li', {}, el('b', { textContent: g.title }), el('span', { textContent: save.best[id] === undefined ? 'Not played yet' : `Best: ${g.best(save.best[id])}` }), play);
    }));
  }
  function openBook(v) { book.hidden = !v; bookButton.setAttribute('aria-expanded', String(v)); if (v) shut.focus({ preventScroll: true }); }
  bookButton.addEventListener('click', () => { sound.play('click'); openBook(book.hidden); });
  shut.addEventListener('click', () => { openBook(false); stageGone(); });

  // ---- the stage: covers the page while a game runs, so nothing underneath gets a press
  const title = el('h2', { id: 'stage-title' }), line = el('p'), score = el('div', { className: 'what' }), meterName = el('div', { className: 'name' }), fill = el('i'), bar = el('div', { className: 'bar' }, fill);
  const again = el('button', { className: 'plate', type: 'button', ariaLabel: 'Start again', title: 'Start again (R)' }, icon(ICONS.again));
  const out = el('button', { className: 'plate', type: 'button', ariaLabel: 'Leave the game', title: 'Leave (Esc)' }, icon(ICONS.shut));
  const tray = el('div', { className: 'tray', hidden: true }), say = el('div', { className: 'say plate', hidden: true, role: 'status' });
  const overTitle = el('h2'), overText = el('p'), overBest = el('p', { className: 'best' });
  const more = el('button', { className: 'plate', type: 'button', textContent: 'Play again' }), back = el('button', { className: 'plate', type: 'button', textContent: 'Back to Juno' });
  const over = el('div', { className: 'over plate', hidden: true, role: 'alert' }, overTitle, overText, overBest, el('div', {}, more, back));
  const top = el('div', { className: 'top' }, el('div', { className: 'title plate' }, title, line), el('div', { className: 'score plate' }, score, meterName, bar), el('div', { className: 'do' }, again, out));
  const stage = el('div', { id: 'stage', hidden: true, tabIndex: -1 }, top, tray, say, over);
  stage.setAttribute('role', 'dialog'); stage.setAttribute('aria-labelledby', 'stage-title');
  document.body.append(invite, book, stage, tip);
  drawBook();

  let active = null, loading = false, mod = null, game = null, before = null, done = false, sayLeft = 0, extras = [];
  const hud = {
    score(text) { if (score.textContent !== text) score.textContent = text; },
    meter(v, name) { bar.hidden = meterName.hidden = v === null; if (v === null) return; fill.style.transform = `scaleX(${Math.max(0, Math.min(1, v)).toFixed(3)})`; bar.classList.toggle('fine', v > 0.35); if (meterName.textContent !== name) meterName.textContent = name; },
    say(text, seconds = 2.5) { say.textContent = text; say.hidden = !text; sayLeft = seconds; },
    // Extra buttons and canvases a game puts on the stage; cleared away with it.
    add(node, first = false) { if (first) stage.prepend(node); else stage.append(node); extras.push(node); return node; },
    turnButtons() {
      for (const [side, dir, label] of [['l', -1, 'Turn view left'], ['r', 1, 'Turn view right']]) {
        const b = el('button', { className: `plate side ${side}`, type: 'button', ariaLabel: label, title: `${label} (${dir < 0 ? 'Q' : 'E'})` }, icon(dir < 0 ? ICONS.left : ICONS.right));
        b.addEventListener('click', () => { px.rotate(dir); sound.play('turn'); }); hud.add(b);
      }
    },
    tray(items, onPick) { // items: [{ canvas, label }]
      tray.hidden = false;
      const all = items.map(({ canvas: c, label }, i) => { const b = el('button', { className: 'plate', type: 'button', ariaLabel: label, title: `${label} (${i + 1})` }, c, el('b', { textContent: i + 1 })); b.addEventListener('click', () => onPick(i)); return b; });
      tray.replaceChildren(...all);
      return (n) => all.forEach((b, i) => b.setAttribute('aria-pressed', String(i === n)));
    },
  };

  function clear() {
    game?.dispose(); game = null; done = false;
    for (const n of extras) n.remove(); extras = [];
    finger = null; tray.hidden = true; tray.replaceChildren(); say.hidden = true; over.hidden = true; score.textContent = '';
  }
  function end({ won, title: t, text, score: n }) {
    if (done) return;
    done = true;
    const id = active, was = save.best[id], best = was === undefined || n > was;
    if (best) { save.best[id] = n; save.keep(); drawBook(); }
    overTitle.textContent = t; overText.textContent = text;
    overBest.textContent = best && was !== undefined ? 'A new best!' : `Best: ${GAMES[id].best(save.best[id])}`;
    over.hidden = false; say.hidden = true; more.focus({ preventScroll: true });
    sound.play(won ? 'win' : 'lose');
  }
  function run() {
    clear(); px.restore(before);
    hud.meter(null); title.textContent = GAMES[active].title; line.textContent = GAMES[active].line;
    game = mod.create({
      px, sky, exterior, sound, hud, end, calm: px.calm, SKY,
      learned: () => save.stars,
      learn(key) { if (!save.stars.includes(key)) { save.stars.push(key); save.keep(); } onStars(save.stars, true); },
    });
    stage.focus({ preventScroll: true });
  }
  async function start(id) {
    if (active || loading || !GAMES[id]) return;
    loading = true;
    try { mod = await import(`./${id}.js${version}`); } catch (err) { console.warn('That game did not load.', err); loading = false; return; }
    loading = false; active = id;
    if (!save.found[id]) { save.found[id] = true; save.keep(); drawBook(); }
    decline(); openBook(false); before = px.snapshot();
    controls.halt?.(); sound.glider(0, 0); onMode(true);
    document.body.classList.add('playing'); stage.hidden = false; canvas.tabIndex = -1;
    run();
  }
  function stop() {
    if (!active) return;
    clear(); active = null; mod = null;
    px.restore(before); before = null;
    sound.glider(0, 0); controls.halt?.();
    stage.hidden = true; document.body.classList.remove('playing'); canvas.tabIndex = 0;
    onMode(false); stageGone();
  }
  again.addEventListener('click', () => { sound.play('click'); run(); });
  more.addEventListener('click', () => { sound.play('click'); run(); });
  for (const b of [out, back]) b.addEventListener('click', () => { sound.play('click'); stop(); });

  // ---- input while a game runs. Keys are caught before the page's own listeners see them.
  addEventListener('keydown', (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (!active) {
      if (e.repeat) return;
      if (e.code === 'KeyG' && offered) start(offered);
      else if (e.key === 'Escape' && !book.hidden) { openBook(false); bookButton.focus(); } else if (e.key === 'Escape' && offered) decline();
      return;
    }
    if (e.key.toLowerCase() === 'm' || e.key === 'Tab') return;
    e.stopImmediatePropagation();
    if (e.key === 'Escape') { stop(); return; }
    if (e.code === 'KeyR') { if (!e.repeat) run(); return; }
    const onButton = e.target instanceof Element && e.target.closest('button');
    if (onButton && (e.key === 'Enter' || e.key === ' ')) return;
    if (/^(Arrow|Space|Enter)/.test(e.code)) e.preventDefault();
    if (!done && !e.repeat) game?.key?.(e.code, true);
  }, true);
  addEventListener('keyup', (e) => { if (active && !done) game?.key?.(e.code, false); }, true);
  let finger = null;
  const send = (type) => (e) => {
    if (e.target !== stage && (e.target.tagName !== 'CANVAS' || e.target.closest('button'))) return;
    if (type === 'down') { if (finger !== null || e.button) return; finger = e.pointerId; stage.setPointerCapture(e.pointerId); stage.focus({ preventScroll: true }); }
    else if (finger !== null && e.pointerId !== finger) return;
    if (type === 'up' || type === 'cancel') finger = null;
    if (!done) game?.pointer?.(type, { x: e.clientX, y: e.clientY, touch: e.pointerType !== 'mouse' });
  };
  stage.addEventListener('pointerdown', send('down')); stage.addEventListener('pointermove', send('move'));
  stage.addEventListener('pointerup', send('up')); stage.addEventListener('pointercancel', send('cancel'));

  onStars(save.stars, false);
  return {
    tip, offer, start, stop, save,
    get active() { return active; },
    get done() { return done; },
    get game() { return game; },                  // for checks from the console
    resize() { game?.resize?.(); },
    update(dt) {
      if (offered && (offerLeft -= dt) <= 0) decline();
      if (sayLeft > 0 && (sayLeft -= dt) <= 0) say.hidden = true;
      game?.update(dt, done);
    },
  };
}
