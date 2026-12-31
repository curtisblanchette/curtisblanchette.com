/* shell.js: the one page that holds both riding modes.
 *
 * cable/ and boat/ are plain copies of the cable and boat pages (see sync.sh). This file loads one of them into
 * the page: it fetches that mode's index.html, takes its styles and markup, then runs its scripts in order. Only
 * one mode is ever loaded, so the two games never share globals or element ids. Switching mode reloads the page.
 *
 * The shell draws a bar at the top and a menu (Cable park, Boat, Trick list). Both live in a shadow root so the
 * modes' page styles cannot reach them. On a phone held sideways the games run full screen over the bar; the
 * Menu button the thumb pads already put at the top of the view opens this menu.
 *
 * Plain static files, no build step: it runs from any web host.
 */
(() => {
  const MODES = { cable: { label: 'Cable park', blurb: 'Two tower cable with spines, rails, pipes and a raised pool' },
                  boat:  { label: 'Boat', blurb: 'Cut in behind the boat and jump wake to wake' } };
  const KEY = 'wake-game-mode';
  // Every file this script loads itself (the mode's index.html and that page's scripts) gets this on the end of its
  // address. A publisher that stamps files against caching sets it here, for example '?v=3f2a'.
  const STAMP = '?v=002c34d6';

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

  // ---- bar and menu ---------------------------------------------------------------------------------------
  const host = document.getElementById('wg-shell'), root = host.attachShadow({ mode: 'open' });
  root.innerHTML = `<style>
:host{--bg:#082029;--panel:#0e2f3b;--line:#1f4a58;--ink:#f4f8f7;--dim:#a9c4cc;--rope:#ffd23f;--hot:#ff5a36;
  /* layout: a slim bar in the page; the menu and the trick list are full-window sheets over the game */
  --display:"Barlow Condensed","Arial Narrow",sans-serif;--body:Barlow,system-ui,sans-serif;
  display:block;color:var(--ink);font:16px/1.5 var(--body);color-scheme:dark}
*{box-sizing:border-box;min-width:0}
button{font:600 17px/1 var(--display);letter-spacing:.02em;color:var(--ink);background:transparent;border:1px solid var(--line);
  border-radius:6px;min-height:40px;padding:0 14px;cursor:pointer;-webkit-tap-highlight-color:transparent}
button:hover{border-color:var(--rope)}
button:focus-visible{outline:2px solid var(--rope);outline-offset:2px}
.bar{display:flex;align-items:center;gap:8px 12px;flex-wrap:wrap;padding:calc(8px + env(safe-area-inset-top,0px)) calc(16px + env(safe-area-inset-right,0px)) 8px calc(16px + env(safe-area-inset-left,0px));background:#061a21;border-bottom:1px solid var(--line)}
.mark{font:700 22px/1 var(--display);letter-spacing:.14em;text-transform:uppercase;margin-right:auto}
.mark b{color:var(--rope);font-weight:700}
.seg{display:inline-flex}
.seg button{border-radius:0}.seg button:first-child{border-radius:6px 0 0 6px}.seg button+button{margin-left:-1px}.seg button:last-child{border-radius:0 6px 6px 0}
button[aria-current=true],button[aria-pressed=true]{background:var(--ink);color:var(--bg);border-color:var(--ink)}
.sheet{position:fixed;inset:0;z-index:100000;background:#061a21;overflow:auto;overscroll-behavior:contain;
  padding:calc(16px + env(safe-area-inset-top,0px)) calc(16px + env(safe-area-inset-right,0px)) calc(24px + env(safe-area-inset-bottom,0px)) calc(16px + env(safe-area-inset-left,0px))}
.sheet[hidden]{display:none}
.menu{max-width:720px;margin:0 auto;display:grid;gap:10px}
.menu h2{font:700 34px/1 var(--display);letter-spacing:.14em;text-transform:uppercase;margin:4px 0 6px}
.menu h2 b{color:var(--rope)}
.items{display:grid;gap:10px;grid-template-columns:repeat(auto-fit,minmax(200px,1fr))}
.item{display:grid;gap:4px;align-content:start;text-align:left;min-height:76px;padding:12px 14px;background:var(--panel);border-radius:8px}
.item strong{font:700 24px/1 var(--display)}
.item span{font:400 14px/1.3 var(--body);color:var(--dim);letter-spacing:0}
.item[aria-current=true]{background:var(--panel);color:var(--ink);border-color:var(--rope);box-shadow:inset 4px 0 0 var(--rope)}
.item em{font:600 12px/1 var(--body);font-style:normal;color:var(--rope);text-transform:uppercase;letter-spacing:.08em}
.row{display:flex;gap:10px;flex-wrap:wrap}
.go{background:var(--rope);color:var(--bg);border-color:var(--rope)}
.top{display:flex;gap:10px;align-items:center;flex-wrap:wrap;max-width:1100px;margin:0 auto 6px}
.top h2{font:700 30px/1 var(--display);margin:0 auto 0 0}
.ver{font:600 13px/1 var(--body);color:var(--dim);letter-spacing:.04em;text-transform:none}
.notes{max-width:680px}
.notes p{margin:0;color:var(--dim)}
.rel{background:var(--panel);border:1px solid var(--line);border-radius:8px;padding:14px 16px}
.rel h3{font:700 24px/1.1 var(--display);margin:0;display:flex;gap:10px;align-items:baseline;flex-wrap:wrap}
.rel h3 small{font:500 14px/1 var(--body);color:var(--dim);letter-spacing:0}
.rel h4{font:600 12px/1 var(--body);color:var(--rope);text-transform:uppercase;letter-spacing:.08em;margin:14px 0 6px}
.rel ul{margin:0;padding-left:20px;display:grid;gap:6px}
.rel li{font:400 16px/1.4 var(--body)}
.notes .row{position:sticky;bottom:calc(-24px - env(safe-area-inset-bottom,0px));margin:0 -4px;padding:18px 4px calc(24px + env(safe-area-inset-bottom,0px));background:linear-gradient(rgba(6,26,33,0),#061a21 16px)}
.notes .go{min-height:48px;padding:0 22px;font-size:19px}
${self.WakeTricks ? WakeTricks.css : ''}
${self.WakeEditor ? WakeEditor.css : ''}
</style>
<div class="bar" part="bar">
  <span class="mark">Wake${NOW ? ` <span class="ver">v${esc(NOW.version)}</span>` : ''}</span>
  <span class="seg" role="group" aria-label="Riding mode">
    ${Object.keys(MODES).map(k => `<button data-mode="${k}" aria-current="${k === mode}">${MODES[k].label}</button>`).join('')}
  </span>
  <button data-open="tricks">Trick list</button>
  ${self.WakeEditor ? '<button data-open="editor">Park editor</button>' : ''}
</div>
<div class="sheet" id="menu" hidden role="dialog" aria-modal="true" aria-label="Menu">
  <div class="menu">
    <h2>Wake</h2>
    <div class="items">
      ${Object.keys(MODES).map(k => `<button class="item" data-mode="${k}" aria-current="${k === mode}"><strong>${MODES[k].label}</strong><span>${MODES[k].blurb}</span>${k === mode ? '<em>Riding now</em>' : ''}</button>`).join('')}
      <button class="item" data-open="tricks"><strong>Trick list</strong><span>Every trick as a stick dial: where the thumb starts and where it goes</span></button>
      ${self.WakeEditor ? '<button class="item" data-open="editor"><strong>Park editor</strong><span>Lay out the cable park from above: add features, drag them into place, turn them, then ride it</span></button>' : ''}
      <button class="item" data-act="tune"><strong>Tuning and help</strong><span>Sliders, key list and notes under the view</span></button>
      ${NOW ? `<button class="item" data-act="notes"><strong>Release notes</strong><span>What changed in each version</span><em>Version ${esc(NOW.version)}</em></button>` : ''}
    </div>
    <div class="row"><button class="go" data-act="resume">Back to riding</button></div>
  </div>
</div>
<div class="sheet" id="notes" hidden role="dialog" aria-modal="true" aria-labelledby="notes-title">
  <div class="menu notes">
    <h2 id="notes-title"></h2>
    <p id="notes-lead"></p>
    <div id="notes-body" class="menu"></div>
    <div class="row"><button class="go" data-act="ack" id="notes-ok"></button><button data-open="menu" id="notes-menu">Menu</button></div>
  </div>
</div>
<div class="sheet" id="tricks" hidden role="dialog" aria-modal="true" aria-label="Trick list">
  <div class="top"><h2>Trick list</h2><button data-open="menu">Menu</button><button class="go" data-act="resume">Back to riding</button></div>
  <div id="tricks-body"></div>
</div>
<div class="sheet" id="editor" hidden role="dialog" aria-modal="true" aria-label="Park editor"></div>`;

  const $ = id => root.getElementById(id), menu = $('menu'), tricks = $('tricks'), notes = $('notes'), editor = $('editor');
  // The park editor (editor.js). Its park is ridden at once when the cable is the mode on the page; from the boat the
  // page switches to the cable, which reads the saved park as it loads.
  let ed = null;
  const ridePark = items => { if (mode === 'cable' && self.CableGame) { CableGame.setPark(items); close(true); } else if (mode === 'cable') location.reload(); else switchTo('cable'); };
  let open = null, pausedByMe = false, wasFull = false, tricksDrawn = false, mustAck = false;
  // The notes sheet has two uses. On load it shows what is new since the player last acknowledged, and only its
  // button closes it. From the menu it shows every version.
  function fillNotes(fresh) {
    mustAck = fresh;
    const last = (seen() || '').split(':')[0];
    const list = !fresh ? RELEASES : last ? RELEASES.filter(r => older(last, r.version) || r === NOW) : [NOW];
    $('notes-title').innerHTML = fresh ? 'What\u2019s <b>new</b>' : 'Release <b>notes</b>';
    $('notes-lead').textContent = fresh ? 'Wake was updated to version ' + NOW.version + '. Here is what changed.' : 'You are riding version ' + NOW.version + '.';
    $('notes-body').innerHTML = notesHtml(list);
    $('notes-ok').textContent = fresh ? 'Got it, let\u2019s ride' : 'Back to riding';
    $('notes-menu').hidden = fresh;
  }

  const pauseBtn = () => document.getElementById('pause');   // the cable page has one; the boat page does not
  const hold = () => { const b = pauseBtn(); if (b && b.getAttribute('aria-pressed') !== 'true') { b.click(); pausedByMe = true; } };
  const letGo = () => { const b = pauseBtn(); if (pausedByMe && b && b.getAttribute('aria-pressed') === 'true') b.click(); pausedByMe = false; };

  function show(which) {
    if (!open) { hold(); }
    open = which;
    menu.hidden = which !== 'menu'; tricks.hidden = which !== 'tricks'; notes.hidden = which !== 'notes'; editor.hidden = which !== 'editor';
    if (which === 'editor') { if (!self.WakeEditor || !self.CablePhysics) { editor.hidden = true; open = null; return; } if (!ed) ed = WakeEditor.mount(editor, { ride: ridePark }); ed.open(); }
    if (which === 'tricks' && !tricksDrawn && self.WakeTricks) { WakeTricks.mount($('tricks-body')); tricksDrawn = true; }
    const sheet = which === 'menu' ? menu : which === 'notes' ? notes : which === 'editor' ? editor : tricks; sheet.scrollTop = 0;
    const f = which === 'notes' ? $('notes-ok') : sheet.querySelector('button'); if (f) f.focus({ preventScroll: true });
    if (which === 'tricks' || which === 'editor') setHash(which); else if (PAGES[fromHash()]) setHash(mode);
  }
  function close(toFull) {
    if (!open) return;
    open = null; mustAck = false; menu.hidden = tricks.hidden = notes.hidden = editor.hidden = true;
    if (PAGES[fromHash()]) setHash(mode);
    // On a phone held sideways the Menu button left full screen; go back the way the Full screen button does.
    const go = document.querySelector('.tp-top .tp-go');
    if (toFull && wasFull && go) go.click();
    wasFull = false;
    if (toFull) letGo(); else pausedByMe = false;
  }
  let quiet = false; const PAGES = { tricks: 1, editor: 1 };   // menu pages with their own address: #tricks, #editor
  function setHash(h) { quiet = true; try { history.replaceState(null, '', '#' + h); } catch (e) { location.hash = h; } setTimeout(() => quiet = false, 0); }
  function switchTo(m) {
    if (m === mode) { close(true); return; }
    remember(m);
    try { history.replaceState(null, '', '#' + m); } catch (e) { location.hash = m; }
    location.reload();
  }

  root.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.mode) switchTo(b.dataset.mode);
    else if (b.dataset.open) show(b.dataset.open);
    else if (b.dataset.act === 'resume') close(true);
    else if (b.dataset.act === 'notes') { fillNotes(false); show('notes'); }
    else if (b.dataset.act === 'ack') { acknowledge(); close(true); }
    else if (b.dataset.act === 'tune') { close(false); const t = document.querySelector('#wg-mode main, #wg-mode aside'); if (t) t.scrollIntoView({ block: 'start' }); }
    b.blur();
  });
  // While a sheet is open the game must not hear the keys.
  addEventListener('keydown', e => {
    if (e.key === 'Escape') { if (mustAck) { e.preventDefault(); e.stopImmediatePropagation(); } else if (open) { close(true); e.preventDefault(); } else if (!/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) { show('menu'); e.preventDefault(); } return; }
    if (open === 'editor' && ed && ed.key(e)) e.preventDefault();
    if (open && e.key !== 'Tab' && e.key !== 'Enter' && e.key !== ' ') e.stopImmediatePropagation();
  }, true);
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
  // The thumb pads' own Menu button (top of the full screen view) opens this menu as well as leaving full screen.
  function hookPads() {
    if (typeof TouchPad === 'undefined' || TouchPad.wgHooked) return;
    const mount = TouchPad.mount; TouchPad.wgHooked = true;
    TouchPad.mount = o => {
      const onMenu = o.onMenu;
      return mount(Object.assign({}, o, { onMenu() { if (onMenu) onMenu(); wasFull = true; show('menu'); } }));
    };
  }
  async function load() {
    const res = await fetch(base + 'index.html' + STAMP); if (!res.ok) throw new Error(base + 'index.html: ' + res.status);
    const doc = new DOMParser().parseFromString(await res.text(), 'text/html');
    for (const st of doc.querySelectorAll('style')) { const c = document.createElement('style'); c.textContent = st.textContent; c.dataset.wgMode = mode; document.head.appendChild(c); }
    const scripts = [...doc.querySelectorAll('script')];
    for (const s of scripts) s.remove();
    for (const n of [...doc.body.childNodes]) into.appendChild(document.importNode(n, true));
    const t = doc.querySelector('title'); if (t) document.title = t.textContent + ' · Wake';
    for (const s of scripts) {
      if (s.type === 'module') continue;                    // a page's own form-restore helper is not needed here
      if (s.getAttribute('src')) { await loadScript(base + s.getAttribute('src') + STAMP); hookPads(); }
      else if (s.textContent.trim()) { const c = document.createElement('script'); c.textContent = s.textContent; document.body.appendChild(c); }
    }
  }
  // New notes go up at once, over the game while it loads, and stay until the player acknowledges them.
  const fresh = NOW && seen() !== sigOf(NOW);
  if (fresh) { fillNotes(true); show('notes'); }
  load().then(() => { if (open === 'notes') hold(); else if (PAGES[fromHash()]) show(fromHash()); }).catch(err => {
    into.innerHTML = '<p style="color:#f4f8f7;font:16px/1.5 Barlow,system-ui,sans-serif;padding:24px 16px;max-width:60ch">The ' + MODES[mode].label.toLowerCase() +
      ' mode did not load. Reload the page to try again. If this page was opened straight from a folder, it needs to be served by a web server.</p>';
    console.error(err);
  });

  self.WakeGame = { mode, show, close, version: NOW ? NOW.version : '' };
})();
