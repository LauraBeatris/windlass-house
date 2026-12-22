// The loading scene: a balloon pays its rope out from a brass winch, one pennant for each step that is done.
// A plain script, not a module, so it still works when three.js never arrives. The art and its CSS are in index.html.
(() => {
  const STEPS = ['engine', 'world', 'rooms', 'juno', 'frame'];
  const NEXT = ['Letting out rope…', 'Raising the island…', 'Sweeping the rooms…', 'Waking Juno…', 'Hanging the lanterns…'];
  const QUIET = 900; // a load shorter than this never changes its words
  const SLOW = 9000, STUCK = 30000;
  const FADE = 700; // a little longer than the CSS fade

  const veil = document.querySelector('#veil'), text = veil.querySelector('p'), again = veil.querySelector('button');
  const flags = veil.querySelectorAll('.flag'), covered = document.querySelectorAll('#view, #tools, #hint');
  const say = (words) => { if (text.textContent !== words) text.textContent = words; };
  const done = new Set(); // rooms and Juno arrive in either order
  const next = () => NEXT[STEPS.findIndex((s) => !done.has(s))];
  let over = false, slow = false;

  for (const el of covered) el.inert = true;
  again.addEventListener('click', () => location.reload());
  const timers = [
    setTimeout(() => say(next()), QUIET),
    setTimeout(() => { slow = true; say('Still letting out rope. The first visit takes the longest.'); }, SLOW),
    setTimeout(() => { say('This is taking longer than it should. You can keep waiting, or try again.'); again.hidden = false; }, STUCK),
  ];

  function step(name) {
    if (over) return;
    done.add(name);
    veil.style.setProperty('--n', done.size);
    flags.forEach((f, i) => f.classList.toggle('on', i < done.size));
    if (!slow && done.size < STEPS.length && performance.now() > QUIET) say(next());
  }

  function finish() {
    over = true;
    timers.forEach(clearTimeout);
    removeEventListener('error', onError, true);
  }

  // The fade only runs while the page is being drawn, so a timer takes the veil away, and a hidden tab skips the fade.
  function ready() {
    if (over) return;
    step('frame');
    finish();
    for (const el of covered) el.inert = false;
    again.hidden = true;
    if (performance.now() > QUIET) say('Windlass House is ready.');
    document.body.classList.add('ready');
    const clear = () => { veil.remove(); document.removeEventListener('visibilitychange', clear); };
    if (document.hidden) return clear();
    document.addEventListener('visibilitychange', clear);
    setTimeout(clear, FADE);
  }

  function fail(err) {
    if (over) return;
    finish();
    veil.classList.add('stuck');
    say(/webgl/i.test(err?.message) ? 'This little world is drawn with WebGL, and it did not start in this browser. Turning on graphics acceleration may help.'
      : err ? 'Something snagged while the house was being put together.'
        : 'The rope snagged: part of the house did not arrive. Check your connection.');
    again.hidden = false;
    again.focus({ preventScroll: true });
  }

  // A file that main.js needs did not arrive (the error lands on its script tag), or one of them did not run.
  function onError(e) {
    if (e.target?.src?.includes('/main.js')) fail();
    else if (e.filename?.startsWith(new URL('./src/', location.href).href)) fail(e.error ?? e);
  }
  addEventListener('error', onError, true);

  window.loadingScene = { step, ready, fail };
})();
