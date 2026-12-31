/* shell.js: the game's frame. One screen, always full window, that holds both riding modes.
 *
 * cable/ and boat/ are plain copies of the cable and boat pages (see sync.sh). This file loads one of them into
 * the page: it fetches that mode's index.html, takes its styles and markup, then runs its scripts in order. Only
 * one mode is ever loaded, so the two games never share globals or element ids. Switching mode reloads the page.
 *
 * It is laid out as a game, not a web page (Curtis: "Make it feel like a mobile game not a website"):
 *   - the mode's view fills the window on every device (self.WakeAlwaysFull, read by touch.js) and nothing scrolls;
 *     everything else a mode page has under its view is hidden or moved into a screen here;
 *   - a title screen on load and the same screen as the pause menu (the pause button at the top right of the view,
 *     or Escape), with Trick list, Park editor, Settings, Controls and Release notes as screens over the ride;
 *   - Settings holds the mode's own tuning sliders and switches, moved out of the mode's page. They stay in the
 *     page's own DOM (not the shadow root) so the mode's scripts and styles still reach them;
 *   - a phone held upright is asked to turn sideways.
 * The menu and its screens live in a shadow root so the modes' page styles cannot reach them.
 *
 * Plain static files, no build step: it runs from any web host.
 */
(() => {
  const MODES = { cable: { label: 'Cable park', blurb: 'Two tower cable with spines, rails, pipes and a raised pool' },
                  boat:  { label: 'Boat', blurb: 'Cut in behind the boat and jump wake to wake' } };
  const KEY = 'wake-game-mode';
  // Every file this script loads itself (the mode's index.html and that page's scripts) gets this on the end of its
  // address. A publisher that stamps files against caching sets it here, for example '?v=3f2a'.
  const STAMP = '?v=fb0029b9';

  // ---- which mode: the address (#cable, #boat) first, then what was ridden last --------------------------
  const fromHash = () => (location.hash || '').slice(1).toLowerCase();
  const recall = () => {
    try { const v = localStorage.getItem(KEY); if (MODES[v]) return v; } catch (e) {}
    const m = /^wg:(\w+)/.exec(window.name || ''); return m && MODES[m[1]] ? m[1] : null;
  };
  const remember = m => {
    try { localStorage.setItem(KEY, m); } catch (e) {}
    try { if (!window.name || /^wg:/.test(window.name)) window.name = 'wg:' + m + (seenInName() ? '|' + seenInName() : ''); } catch (e) {}
  };
  const seenInName = () => { const m = /^wg:\w+\|(.+)$/.exec(window.name || ''); return m ? m[1] : ''; };
  const mode = MODES[fromHash()] ? fromHash() : recall() || 'cable';
  remember(mode);

  // ---- the game screen --------------------------------------------------------------------------------------
  // touch.js reads WakeAlwaysFull: the view fills the window and its buttons always show. The games read WakeHud:
  // a lean riding HUD unless the telemetry readouts are switched on in Settings.
  const TELE = 'wake-game-telemetry';
  self.WakeAlwaysFull = true;
  self.WakeHud = { telemetry: false };
  try { self.WakeHud.telemetry = localStorage.getItem(TELE) === '1'; } catch (e) {}
  const setTele = v => { self.WakeHud.telemetry = !!v; document.documentElement.classList.toggle('tp-tele', !!v); try { localStorage.setItem(TELE, v ? '1' : '0'); } catch (e) {} };
  document.documentElement.classList.toggle('tp-tele', self.WakeHud.telemetry);
  document.documentElement.dataset.theme = 'dark';
  // A mode switch reloads the page; the rider asked to ride, so the reload goes straight to the water.
  const RIDE = 'wake-game-ride';
  let rideNow = false; try { rideNow = sessionStorage.getItem(RIDE) === '1'; sessionStorage.removeItem(RIDE); } catch (e) {}

  // ---- version and release notes (releases.js) ------------------------------------------------------------
  // The newest entry is the version being ridden. Its notes are shown when the game loads until the player
  // acknowledges them. What was acknowledged is kept as "version:number of lines", so notes added to a version
  // that is not on the website yet are shown again on the preview.
  const RELEASES = Array.isArray(self.WakeReleases) ? self.WakeReleases : [];
  const NOW = RELEASES[0] || null, SEEN = 'wake-game-notes-seen';
  const sigOf = r => r.version + ':' + ((r.features || []).length + (r.fixes || []).length);
  const seen = () => { try { const v = localStorage.getItem(SEEN); if (v) return v; } catch (e) {} return seenInName(); };
  const acknowledge = () => {
    if (!NOW) return;
    try { localStorage.setItem(SEEN, sigOf(NOW)); } catch (e) {}
    try { if (!window.name || /^wg:/.test(window.name)) window.name = 'wg:' + mode + '|' + sigOf(NOW); } catch (e) {}
  };
  const esc = t => String(t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const older = (a, b) => { const x = a.split('.').map(Number), y = b.split('.').map(Number); for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) < (y[i] || 0); return false; };
  const day = d => { const m = /^(\d{4})-(\d\d)-(\d\d)$/.exec(d || ''); return m ? ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'][m[2] - 1] + ' ' + Number(m[3]) + ', ' + m[1] : ''; };
  const notesHtml = list => list.map(r => `<section class="rel"><h3>Version ${esc(r.version)}${day(r.date) ? `<small>${day(r.date)}</small>` : ''}</h3>` +
    [['Features', r.features], ['Fixes', r.fixes]].map(([t, l]) => l && l.length ? `<h4>${t}</h4><ul>${l.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : '').join('') + '</section>').join('');

  // ---- menu and screens --------------------------------------------------------------------------------------
  const host = document.getElementById('wg-shell'), root = host.attachShadow({ mode: 'open' });
  const tile = (attr, name, text, tag) => `<button class="item" ${attr}><strong>${name}</strong><span>${text}</span>${tag ? `<em>${tag}</em>` : ''}</button>`;
  root.innerHTML = `<style>
:host{--bg:#082029;--panel:#0e2f3b;--line:#1f4a58;--ink:#f4f8f7;--dim:#a9c4cc;--rope:#ffd23f;--hot:#ff5a36;
  --display:"Barlow Condensed","Arial Narrow",sans-serif;--body:Barlow,system-ui,sans-serif;
  display:block;color:var(--ink);font:16px/1.5 var(--body);color-scheme:dark;-webkit-user-select:none;user-select:none}
*{box-sizing:border-box;min-width:0}
button{font:600 18px/1 var(--display);letter-spacing:.04em;color:var(--ink);background:rgba(14,47,59,.9);border:1px solid var(--line);
  border-radius:10px;min-height:46px;padding:0 16px;cursor:pointer;-webkit-tap-highlight-color:transparent;touch-action:manipulation}
button:hover{border-color:var(--rope)}
button:active{transform:scale(.98)}
button:focus-visible{outline:2px solid var(--rope);outline-offset:2px}
button[disabled]{opacity:.6;cursor:default}
.sheet{position:fixed;inset:0;z-index:100000;background:#061a21;overflow:auto;overscroll-behavior:contain;
  padding:calc(14px + env(safe-area-inset-top,0px)) calc(18px + env(safe-area-inset-right,0px)) calc(18px + env(safe-area-inset-bottom,0px)) calc(18px + env(safe-area-inset-left,0px))}
.sheet[hidden]{display:none}
/* The menu is glass over the ride: the water and the rider stay in sight behind it. */
.glass{background:linear-gradient(90deg,rgba(6,26,33,.9),rgba(6,26,33,.66));-webkit-backdrop-filter:blur(7px);backdrop-filter:blur(7px);display:grid}
.menu{width:100%;max-width:900px;margin:auto;display:grid;gap:14px 30px;grid-template-columns:minmax(190px,.75fr) minmax(0,1.5fr);align-items:center}
.lead{display:grid;gap:10px;align-content:center}
.lead h1{font:700 clamp(58px,11vw,104px)/.86 var(--display);letter-spacing:.1em;text-transform:uppercase;margin:0;text-shadow:0 2px 14px rgba(0,0,0,.35)}
.lead h1 b{color:var(--rope)}
.sub{margin:0 0 6px;font:600 14px/1.2 var(--body);letter-spacing:.12em;text-transform:uppercase;color:var(--dim)}
.sub b{color:var(--rope);font-weight:600}
.big{min-height:58px;font-size:26px;letter-spacing:.1em;text-transform:uppercase;border-radius:12px}
.go{background:var(--rope);color:var(--bg);border-color:var(--rope)}
.side{display:grid;gap:10px}
.modes{display:grid;gap:10px;grid-template-columns:1fr 1fr}
.items{display:grid;gap:10px;grid-template-columns:repeat(3,minmax(0,1fr))}
.item{display:grid;gap:3px;align-content:center;text-align:left;min-height:58px;padding:9px 14px}
.item strong{font:700 21px/1 var(--display);letter-spacing:.03em}
.item span{font:400 13px/1.25 var(--body);color:var(--dim);letter-spacing:0}
.item em{font:600 11px/1 var(--body);font-style:normal;color:var(--rope);text-transform:uppercase;letter-spacing:.08em}
.modes .item{min-height:74px}
.modes .item[aria-current=true]{border-color:var(--rope);box-shadow:inset 4px 0 0 var(--rope)}
.items .item span{display:none}
@media (min-height:520px){.items .item span{display:block}.items .item{min-height:76px}}
@media (max-width:620px){.menu{grid-template-columns:minmax(0,1fr)}.items{grid-template-columns:1fr 1fr}}
.row{display:flex;gap:10px;flex-wrap:wrap}
.top{display:flex;gap:10px;align-items:center;flex-wrap:wrap;max-width:1100px;margin:0 auto 10px}
.top h2{font:700 30px/1 var(--display);letter-spacing:.08em;text-transform:uppercase;margin:0 auto 0 0}
.notes{max-width:680px;margin:0 auto;display:grid;gap:10px}
.notes h2{font:700 34px/1 var(--display);letter-spacing:.1em;text-transform:uppercase;margin:4px 0 0}
.notes h2 b{color:var(--rope)}
.notes p{margin:0;color:var(--dim)}
.rels{display:grid;gap:10px}
.rel{background:var(--panel);border:1px solid var(--line);border-radius:10px;padding:14px 16px}
.rel h3{font:700 24px/1.1 var(--display);margin:0;display:flex;gap:10px;align-items:baseline;flex-wrap:wrap}
.rel h3 small{font:500 14px/1 var(--body);color:var(--dim);letter-spacing:0}
.rel h4{font:600 12px/1 var(--body);color:var(--rope);text-transform:uppercase;letter-spacing:.08em;margin:14px 0 6px}
.rel ul{margin:0;padding-left:20px;display:grid;gap:6px}
.rel li{font:400 16px/1.4 var(--body)}
.notes .row{position:sticky;bottom:calc(-18px - env(safe-area-inset-bottom,0px));margin:0 -4px;padding:18px 4px calc(18px + env(safe-area-inset-bottom,0px));background:linear-gradient(rgba(6,26,33,0),#061a21 16px)}
.notes .go{min-height:52px;padding:0 24px;font-size:21px}
/* A phone held upright: the game is played sideways. */
.turn{display:none;position:fixed;inset:0;z-index:100002;background:#061a21;place-items:center;text-align:center;padding:24px}
.turn div{display:grid;gap:14px;justify-items:center}
.turn i{display:block;width:54px;height:92px;border:3px solid var(--ink);border-radius:10px;animation:turn 2.4s ease-in-out infinite}
.turn strong{font:700 30px/1 var(--display);letter-spacing:.1em;text-transform:uppercase}
.turn span{color:var(--dim);max-width:26ch}
@keyframes turn{0%,25%{transform:rotate(0)}60%,100%{transform:rotate(-90deg)}}
@media (orientation:portrait) and (pointer:coarse){.turn{display:grid}}
@media (prefers-reduced-motion:reduce){.turn i{animation:none;transform:rotate(-90deg)}button:active{transform:none}}
${self.WakeTricks ? WakeTricks.css : ''}
${self.WakeEditor ? WakeEditor.css : ''}
</style>
<div class="sheet glass" id="menu" hidden role="dialog" aria-modal="true" aria-label="Menu">
  <div class="menu">
    <div class="lead">
      <h1>Wake</h1>
      <p class="sub"><b id="m-state"></b>${NOW ? ` &middot; v${esc(NOW.version)}` : ''}</p>
      <button class="go big" data-act="resume" id="m-go">Ride</button>
      <button class="big" data-act="restart" id="m-restart" hidden>Restart</button>
    </div>
    <div class="side">
      <div class="modes">
        ${Object.keys(MODES).map(k => `<button class="item" data-mode="${k}" aria-current="${k === mode}"><strong>${MODES[k].label}</strong><span>${MODES[k].blurb}</span>${k === mode ? '<em>Selected</em>' : ''}</button>`).join('')}
      </div>
      <div class="items">
        ${tile('data-open="tricks"', 'Trick list', 'Every trick as a stick dial')}
        ${self.WakeEditor ? tile('data-open="editor"', 'Park editor', 'Build your own cable park') : ''}
        ${tile('data-open="settings"', 'Settings', 'Tuning, stance, camera, readouts')}
        ${tile('data-open="controls"', 'Controls', 'Sticks, keys and controller')}
        ${NOW ? tile('data-act="notes"', 'Release notes', 'What changed in each version') : ''}
      </div>
    </div>
  </div>
</div>
<div class="sheet" id="notes" hidden role="dialog" aria-modal="true" aria-labelledby="notes-title">
  <div class="notes">
    <h2 id="notes-title"></h2>
    <p id="notes-lead"></p>
    <div id="notes-body" class="rels"></div>
    <div class="row"><button class="go" data-act="ack" id="notes-ok"></button><button data-open="menu" id="notes-menu">Back</button></div>
  </div>
</div>
<div class="sheet" id="tricks" hidden role="dialog" aria-modal="true" aria-label="Trick list">
  <div class="top"><h2>Trick list</h2><button data-open="menu">Back</button><button class="go" data-act="resume">Ride</button></div>
  <div id="tricks-body"></div>
</div>
<div class="sheet" id="editor" hidden role="dialog" aria-modal="true" aria-label="Park editor"></div>
<div class="turn" role="alert"><div><i></i><strong>Turn your phone</strong><span>Wake is played sideways, with a thumb on each side of the screen.</span></div></div>`;

  // Settings and Controls hold the mode's own sliders, switches and help. They are a screen in the page itself, not
  // in the shadow root, so the mode's scripts (getElementById) and styles still reach what is moved into them.
  const panel = document.createElement('div'); panel.id = 'wg-panel'; panel.hidden = true; panel.setAttribute('role', 'dialog'); panel.setAttribute('aria-modal', 'true');
  panel.innerHTML = `<div class="wg-top"><h2 id="wg-title"></h2><button class="wg-b" data-open="menu">Back</button><button class="wg-b wg-go" data-act="resume">Ride</button></div>
<div class="wg-body" id="wg-settings">
  <section><h3>Game</h3><div class="wg-row" id="wg-switches"></div>
    <label class="wg-check"><input type="checkbox" id="wg-tele"><span><b>Telemetry readouts</b><small>Line load in newtons, edge angle, drag, leg load and the tension graph, drawn over the ride</small></span></label></section>
  <section><h3>Tuning</h3><p class="wg-note">Changes apply to your next moment on the water and are remembered on this device. The Rider settings and your stance are the same for cable and boat: change one and it changes in both.</p><div id="wg-tuning"></div></section>
</div>
<div class="wg-body" id="wg-controls"></div>`;
  document.body.appendChild(panel);
  panel.querySelector('#wg-tele').checked = self.WakeHud.telemetry;
  panel.querySelector('#wg-tele').addEventListener('change', e => setTele(e.target.checked));
  // Controls: the basics on one screen, for the thumbs, the keys and a controller. Trick inputs are the Trick list's job.
  // Written by hand from the games' key maps and CablePhysics.readGamepad: keep it true when a control changes.
  function controlsHtml() {
    const cable = mode === 'cable', press = cable ? 'Nose press and tail press, on the water or on a rail' : 'Weight to the nose or the tail';
    const k = t => t.split(' ').map(x => `<kbd>${x}</kbd>`).join(' ');
    const card = (name, rows) => `<section class="wg-card"><h3>${name}</h3><dl>${rows.filter(Boolean).map(r => `<dt>${r[0]}</dt><dd>${r[1]}</dd>`).join('')}</dl></section>`;
    return `<div class="wg-cards">` +
      card('Thumbs', [['Left stick sideways', 'Edge. A small push is a light edge'], ['Left stick back in a cut', 'Lean against the rope and load the line'], ['Left stick up or down', press],
        ['Left stick in the air', 'Sideways pulls a spin. Let go to stop it'], ['Right pad', 'Hold to crouch, let go to pop'], ['Right pad in the air', 'Slide the thumb to grab'],
        ['Top right', 'Pause and restart' + (cable ? '' : ', and Double up')]]) +
      card('Keyboard', [[k('A D') + ' or arrows', 'Edge left and right'], [k('Space'), 'Hold to crouch, let go to pop'], [k('W S'), press + (cable ? '' : '') + '. ' + k('S') + ' in a cut leans against the rope'],
        [k('Q E'), 'Spin the board'], [k('Z X'), 'Hold through the pop for a back flip or a front flip'], [k('I J K L'), 'Grab in the air'],
        cable ? [k('F') + ' or Shift', 'Pull the handle in'] : [k('U'), 'Double up'], [k('R'), 'Restart'], [k('Esc'), 'Pause and menu']]) +
      card('Controller', [['Left stick', 'Edge, lean against the rope, presses, and spins in the air'], ['A or right trigger', 'Hold to crouch, let go to pop'], ['Bumpers', 'Spin the board'],
        ['Right stick', 'Grab in the air'], cable ? ['X', 'Pull the handle in'] : null]) +
      `</div><p class="wg-note">Flips, rolls, grabs and rail tricks each have a stick path. They are all in the trick list.</p><div class="wg-row"><button data-open="tricks">Open the trick list</button></div>`;
  }
  // Takes what a mode page keeps under its view and puts it where a game keeps it. Run after the mode's markup is in
  // the page and before its scripts, so the scripts find everything by id as they always did.
  function arrange(into) {
    const stage = into.querySelector('#stage'); if (stage) into.prepend(stage);          // the view: the only thing left on the page
    const sw = panel.querySelector('#wg-switches'), tu = panel.querySelector('#wg-tuning'), co = panel.querySelector('#wg-controls');
    for (const sel of ['#stance', '.pads .seg', '#viewcam', '#slow']) { const n = into.querySelector(sel); if (n) sw.appendChild(n); }
    for (const sel of ['#tune', '.tools', '#values']) { const n = into.querySelector(sel); if (n) tu.appendChild(n); }
    co.innerHTML = controlsHtml();
  }
  const $ = id => root.getElementById(id), menu = $('menu'), tricks = $('tricks'), notes = $('notes'), editor = $('editor');
  const SHEETS = { menu, tricks, notes, editor, settings: panel, controls: panel };
  // The park editor (editor.js). Its park is ridden at once when the cable is the mode on the page; from the boat the
  // page switches to the cable, which reads the saved park as it loads.
  let ed = null;
  const ridePark = items => { if (mode === 'cable' && self.CableGame) { CableGame.setPark(items); close(true); } else if (mode === 'cable') location.reload(); else switchTo('cable'); };
  let open = null, pausedByMe = false, tricksDrawn = false, mustAck = false, loaded = false, started = false;
  // The menu is the title screen until the first ride, and the pause menu after it.
  function fillMenu() {
    $('m-state').textContent = started ? 'Paused' : MODES[mode].label;
    $('m-go').textContent = !loaded ? 'Loading' : started ? 'Resume' : 'Ride'; $('m-go').disabled = !loaded;
    $('m-restart').hidden = !started;
  }
  // The notes sheet has two uses. On load it shows what is new since the player last acknowledged, and only its
  // button closes it. From the menu it shows every version.
  function fillNotes(fresh) {
    mustAck = fresh;
    const last = (seen() || '').split(':')[0];
    const list = !fresh ? RELEASES : last ? RELEASES.filter(r => older(last, r.version) || r === NOW) : [NOW];
    $('notes-title').innerHTML = fresh ? 'What\u2019s <b>new</b>' : 'Release <b>notes</b>';
    $('notes-lead').textContent = fresh ? 'Wake was updated to version ' + NOW.version + '. Here is what changed.' : 'You are riding version ' + NOW.version + '.';
    $('notes-body').innerHTML = notesHtml(list);
    $('notes-ok').textContent = fresh ? 'Got it' : 'Ride';
    $('notes-menu').hidden = fresh;
  }

  // Pausing: the cable page has a Pause button of its own; the boat page offers BoatGame.pause.
  const pauseBtn = () => document.getElementById('pause');
  const hold = () => { const b = pauseBtn(); if (b) { if (b.getAttribute('aria-pressed') !== 'true') b.click(); } else if (self.BoatGame) BoatGame.pause(true); pausedByMe = true; };
  const letGo = () => { const b = pauseBtn(); if (b) { if (pausedByMe && b.getAttribute('aria-pressed') === 'true') b.click(); } else if (self.BoatGame) BoatGame.pause(false); pausedByMe = false; };
  const upright = matchMedia('(orientation:portrait) and (pointer:coarse)');
  const turned = () => { if (!loaded || open) return; if (upright.matches) hold(); else letGo(); };
  if (upright.addEventListener) upright.addEventListener('change', turned); else if (upright.addListener) upright.addListener(turned);

  function show(which) {
    if (!SHEETS[which]) return;
    if (which === 'editor' && (!self.WakeEditor || !self.CablePhysics)) return;
    if (loaded) hold();
    open = which;
    for (const k of ['menu', 'tricks', 'notes', 'editor']) SHEETS[k].hidden = which !== k;
    panel.hidden = SHEETS[which] !== panel;
    if (!panel.hidden) { panel.querySelector('#wg-title').textContent = which === 'settings' ? 'Settings' : 'Controls'; panel.querySelector('#wg-settings').hidden = which !== 'settings'; panel.querySelector('#wg-controls').hidden = which !== 'controls'; }
    if (which === 'menu') fillMenu();
    if (which === 'editor') { if (!ed) ed = WakeEditor.mount(editor, { ride: ridePark }); ed.open(); }
    if (which === 'tricks' && !tricksDrawn && self.WakeTricks) { WakeTricks.mount($('tricks-body')); tricksDrawn = true; }
    const sheet = SHEETS[which]; sheet.scrollTop = 0;
    const f = which === 'notes' ? $('notes-ok') : which === 'menu' ? $('m-go') : sheet.querySelector('button'); if (f) f.focus({ preventScroll: true });
    if (which === 'tricks' || which === 'editor') setHash(which); else if (PAGES[fromHash()]) setHash(mode);
  }
  function close(toRide) {
    if (!open) return;
    open = null; mustAck = false; menu.hidden = tricks.hidden = notes.hidden = editor.hidden = panel.hidden = true;
    if (PAGES[fromHash()]) setHash(mode);
    started = true;
    if (upright.matches) hold(); else if (toRide !== false) letGo();
    const v = document.getElementById('view'); if (v && v.focus) try { v.focus({ preventScroll: true }); } catch (e) {}   // the boat's view takes the keys
  }
  function restartRun() { const b = document.getElementById('restart'); if (b) b.click(); else if (self.BoatGame) BoatGame.restart(); close(true); }
  let quiet = false; const PAGES = { tricks: 1, editor: 1 };   // menu pages with their own address: #tricks, #editor
  function setHash(h) { quiet = true; try { history.replaceState(null, '', '#' + h); } catch (e) { location.hash = h; } setTimeout(() => quiet = false, 0); }
  function switchTo(m) {
    if (m === mode) { close(true); return; }
    remember(m);
    try { history.replaceState(null, '', '#' + m); } catch (e) { location.hash = m; }
    try { sessionStorage.setItem(RIDE, '1'); } catch (e) {}
    location.reload();
  }

  const clicked = e => {
    const b = e.target.closest('button'); if (!b || b.disabled) return;
    if (b.dataset.mode) switchTo(b.dataset.mode);
    else if (b.dataset.open) show(b.dataset.open);
    else if (b.dataset.act === 'resume') close(true);
    else if (b.dataset.act === 'restart') restartRun();
    else if (b.dataset.act === 'notes') { fillNotes(false); show('notes'); }
    else if (b.dataset.act === 'ack') { acknowledge(); if (started || rideNow) close(true); else { mustAck = false; show('menu'); } }
    else return;
    b.blur();
  };
  root.addEventListener('click', clicked); panel.addEventListener('click', clicked);
  // While a sheet is open the game must not hear the keys.
  addEventListener('keydown', e => {
    if (e.key === 'Escape') { if (mustAck) { e.preventDefault(); e.stopImmediatePropagation(); } else if (open) { close(true); e.preventDefault(); } else if (loaded) { show('menu'); e.preventDefault(); } return; }
    if (open === 'editor' && ed && ed.key(e)) e.preventDefault();
    if (open && e.key !== 'Tab' && e.key !== 'Enter' && e.key !== ' ') e.stopImmediatePropagation();
  }, true);
  addEventListener('keyup', e => { if (open) e.stopImmediatePropagation(); }, true);
  addEventListener('hashchange', () => {
    if (quiet) return;
    const h = fromHash();
    if (MODES[h] && h !== mode) switchTo(h); else if (mustAck) return; else if (PAGES[h]) show(h); else if (PAGES[open]) close(true);
  });

  // ---- load the mode --------------------------------------------------------------------------------------
  const base = mode + '/', into = document.getElementById('wg-mode');
  const loadScript = src => new Promise((ok, bad) => {
    const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = () => bad(new Error('Could not load ' + src));
    document.body.appendChild(s);
  });
  // The pause button at the top of the view (touch.js) opens the menu.
  function hookPads() {
    if (typeof TouchPad === 'undefined' || TouchPad.wgHooked) return;
    const mount = TouchPad.mount; TouchPad.wgHooked = true;
    TouchPad.mount = o => {
      const onMenu = o.onMenu;
      return mount(Object.assign({}, o, { onMenu() { if (onMenu) onMenu(); show('menu'); } }));
    };
  }
  async function load() {
    const res = await fetch(base + 'index.html' + STAMP); if (!res.ok) throw new Error(base + 'index.html: ' + res.status);
    const doc = new DOMParser().parseFromString(await res.text(), 'text/html');
    for (const st of doc.querySelectorAll('style')) { const c = document.createElement('style'); c.textContent = st.textContent; c.dataset.wgMode = mode; document.head.appendChild(c); }
    const scripts = [...doc.querySelectorAll('script')];
    for (const s of scripts) s.remove();
    for (const n of [...doc.body.childNodes]) into.appendChild(document.importNode(n, true));
    arrange(into);
    for (const s of scripts) {
      if (s.type === 'module') continue;                    // a page's own form-restore helper is not needed here
      if (s.getAttribute('src')) { await loadScript(base + s.getAttribute('src') + STAMP); hookPads(); }
      else if (s.textContent.trim()) { const c = document.createElement('script'); c.textContent = s.textContent; document.body.appendChild(c); }
    }
  }
  // What is up while the mode loads: new release notes first, until the player acknowledges them; a menu page asked
  // for by its address; straight to the water after a mode switch; otherwise the title screen.
  const fresh = NOW && seen() !== sigOf(NOW);
  if (fresh) { fillNotes(true); show('notes'); }
  else if (PAGES[fromHash()] && fromHash() === 'tricks') show('tricks');
  else if (!rideNow && !PAGES[fromHash()]) show('menu');
  load().then(() => {
    loaded = true;
    if (!open && PAGES[fromHash()]) show(fromHash());
    if (open) { hold(); if (open === 'menu') fillMenu(); } else { started = true; turned(); }
  }).catch(err => {
    into.innerHTML = '';
    $('m-state').textContent = 'The ' + MODES[mode].label.toLowerCase() + ' mode did not load. Reload to try again.'; $('m-go').textContent = 'Reload'; $('m-go').disabled = false; $('m-go').dataset.act = 'reload';
    if (!open || open === 'menu') { open = 'menu'; menu.hidden = false; }
    console.error(err);
  });
  root.addEventListener('click', e => { const b = e.target.closest('button'); if (b && b.dataset.act === 'reload') location.reload(); });

  self.WakeGame = { mode, show, close, version: NOW ? NOW.version : '' };
})();
