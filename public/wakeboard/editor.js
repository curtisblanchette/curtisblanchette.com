/* editor.js: the park editor, a page of the menu.
 *
 * A top-down map of the 2 tower cable. Features are picked from a palette, dragged into place, turned, copied and
 * removed. The park is plain data, one entry per feature:
 *
 *   { kind, x, y, a }    kind: one of KINDS below
 *                        x: metres along the run from tower A's turning point, to the feature's middle
 *                        y: metres across from the cable line (+ is the rider's right on the way out)
 *                        a: degrees, the way the feature is ridden (0 = toward tower B, 180 = back toward A)
 *   spine: ext 1 | -1    a taller extension on its right or left side
 *   pool:  side 1 | -1   a hubba ledge on its right or left side (0 or missing: no ledge)
 *   arch:  turn 1 | -1   which way it curves
 *
 * The engine (physics.js: layoutFeatures reads p.park, parkOf writes one out) builds the real features from that
 * list, so the map draws exactly what will be ridden. With no saved park the built-in layout is shown, and it
 * stays the park until something is changed. A changed park is kept in localStorage under KEY, where the cable
 * page reads it when it loads.
 *
 * To add a feature type: teach layoutFeatures' place() to build it, then add a line to KINDS.
 */
self.WakeEditor = (() => {
  const KEY = 'wake-game-park', TUNE = 'cable-greybox-v1', DEG = Math.PI / 180;
  const KINDS = [['spine', 'Spine'], ['kicker', 'Kicker'], ['box', 'Box'], ['rail', 'Rail'], ['long', 'Long rail'], ['skinny', 'Skinny rail'],
                 ['battleship', 'Battleship'], ['pipe', 'Pipe'], ['rainbow', 'Rainbow pipe'], ['double', 'Double pipe'], ['pool', 'Raised pool'], ['arch', 'Arch rail']];
  const NAMES = Object.fromEntries(KINDS);
  const SNAP = 0.5, TURN = 15, EASY = 0.75, SETUP = 60;   // m, degrees; share of the rope's limit that is an easy reach; m of water a loaded cut needs after a turn

  const norm = a => ((Math.round(a) % 360) + 360) % 360;
  const r2 = v => Math.round(v * 100) / 100;
  // Any park text or object, made safe: unknown kinds and broken numbers are dropped.
  function clean(o) {
    const list = Array.isArray(o) ? o : o && Array.isArray(o.items) ? o.items : null; if (!list) return null;
    const out = [];
    for (const it of list) {
      if (!it || !NAMES[it.kind] || !isFinite(+it.x) || !isFinite(+it.y)) continue;
      const n = { kind: it.kind, x: r2(+it.x), y: r2(+it.y), a: norm(+it.a || 0) };
      if (it.kind === 'spine' && it.ext) n.ext = it.ext < 0 ? -1 : 1;
      if (it.kind === 'pool') n.side = it.side > 0 ? 1 : it.side < 0 ? -1 : 0;
      if (it.kind === 'arch') n.turn = it.turn < 0 ? -1 : 1;
      out.push(n);
    }
    return out.slice(0, 80);
  }
  const saved = () => { try { return clean(JSON.parse(localStorage.getItem(KEY) || 'null')); } catch (e) { return null; } };

  const css = `
#editor:not([hidden]){display:flex;flex-direction:column;padding:0;overflow:hidden}
.ed-top{display:flex;gap:8px;align-items:center;flex-wrap:wrap;padding:calc(8px + env(safe-area-inset-top,0px)) calc(12px + env(safe-area-inset-right,0px)) 8px calc(12px + env(safe-area-inset-left,0px));border-bottom:1px solid var(--line)}
.ed-top h2{font:700 26px/1 var(--display);margin:0}
.ed-state{font:500 14px/1.2 var(--body);color:var(--dim);margin-right:auto}
.ed-state b{color:var(--rope);font-weight:600}
.ed-stage{position:relative;flex:1 1 0;min-height:120px;background:#0b3340}
.ed-stage canvas{position:absolute;inset:0;width:100%;height:100%;display:block;touch-action:none;cursor:grab}
.ed-info{position:absolute;left:calc(10px + env(safe-area-inset-left,0px));top:8px;right:120px;margin:0;font:500 14px/1.35 var(--body);color:var(--ink);text-shadow:0 1px 2px #061a21,0 0 6px #061a21;pointer-events:none}
.ed-info small{display:block;font-size:13px;color:var(--rope)}
.ed-zoom{position:absolute;right:calc(10px + env(safe-area-inset-right,0px));top:8px;display:flex;gap:6px}
.ed-zoom button,.ed-sel button{background:rgba(6,26,33,.86)}
.ed-zoom button{min-width:40px;padding:0 10px}
.ed-sel{position:absolute;left:calc(10px + env(safe-area-inset-left,0px));right:calc(10px + env(safe-area-inset-right,0px));bottom:8px;display:flex;gap:6px;flex-wrap:wrap;justify-content:center;pointer-events:none}
.ed-sel[hidden]{display:none}
.ed-sel button{pointer-events:auto}
.ed-sel .rm{border-color:var(--hot);color:#ffb4a3}
.ed-pal{display:flex;gap:6px;align-items:center;overflow-x:auto;padding:8px calc(12px + env(safe-area-inset-right,0px)) calc(8px + env(safe-area-inset-bottom,0px)) calc(12px + env(safe-area-inset-left,0px));border-top:1px solid var(--line);scrollbar-width:thin}
.ed-pal span{font:600 12px/1 var(--body);color:var(--rope);text-transform:uppercase;letter-spacing:.08em;flex:none}
.ed-pal button{flex:none;white-space:nowrap}
.ed-share{position:absolute;inset:0;background:rgba(6,26,33,.94);display:grid;align-content:center;justify-items:center;padding:16px;gap:10px}
.ed-share[hidden]{display:none}
.ed-share p{margin:0;max-width:60ch;color:var(--dim);font:400 14px/1.4 var(--body)}
.ed-share textarea{width:min(640px,100%);height:min(40vh,220px);background:var(--panel);color:var(--ink);border:1px solid var(--line);border-radius:6px;padding:10px;font:13px/1.4 ui-monospace,Menlo,monospace}
.ed-share div{display:flex;gap:8px;flex-wrap:wrap;justify-content:center}
button:disabled{opacity:.4;cursor:default}
`;

  function mount(el, api) {
    const P = self.CablePhysics;
    el.innerHTML = `<div class="ed-top"><h2>Park editor</h2><span class="ed-state" id="ed-state"></span>
<button data-ed="undo">Undo</button><button data-ed="share">Share</button><button data-ed="reset">Built-in park</button><button data-open="menu">Menu</button><button class="go" data-ed="ride">Ride this park</button></div>
<div class="ed-stage"><canvas aria-label="Map of the cable park from above"></canvas>
<p class="ed-info" id="ed-info"></p>
<div class="ed-zoom"><button data-ed="zout" aria-label="Zoom out">\u2212</button><button data-ed="zin" aria-label="Zoom in">+</button><button data-ed="fit">Fit</button></div>
<div class="ed-sel" id="ed-sel" hidden><button data-ed="ccw">Turn left</button><button data-ed="cw">Turn right</button><button data-ed="flip">Flip</button><button data-ed="opt" id="ed-opt" hidden></button><button data-ed="copy">Copy</button><button data-ed="rm" class="rm">Remove</button></div>
<div class="ed-share" id="ed-share" hidden><p>This is the park as text. Copy it to keep or send a layout. To load one, paste it here and press Load.</p><textarea id="ed-text" spellcheck="false" aria-label="Park as text"></textarea><div><button data-ed="copytext">Copy</button><button data-ed="loadtext" class="go">Load</button><button data-ed="closeshare">Close</button></div><p id="ed-share-msg" role="status"></p></div>
</div>
<div class="ed-pal" role="toolbar" aria-label="Add a feature"><span>Add</span>${KINDS.map(([k, n]) => `<button data-add="${k}">${n}</button>`).join('')}</div>`;
    const q = s => el.querySelector(s), cv = q('canvas'), ctx = cv.getContext('2d'), stage = q('.ed-stage');
    const elState = q('#ed-state'), elInfo = q('#ed-info'), elSel = q('#ed-sel'), elOpt = q('#ed-opt'), elShare = q('#ed-share'), elText = q('#ed-text'), elMsg = q('#ed-share-msg');

    // ---- the cable this park is on ------------------------------------------------------------------------
    let params, A = 0, len = 200, builtIn = [], builtInText = '', limit = 16, easy = 12;
    let items = [], feats = [], sel = -1, history = [], custom = false;
    const view = { x: 100, y: 0, k: 4 }; let W = 0, H = 0, fitted = false;

    function readCable() {
      params = Object.assign({}, P.DEFAULTS, { twoTower: 1, circle: 0, park: null });
      try {
        const o = JSON.parse(localStorage.getItem(TUNE) || '{}');
        for (const k of ['towerSpan', 'kickerHeight', 'kickerLength', 'kickerWidth', 'railHeight', 'railLength', 'railWidth', 'featureOut', 'ropeLength', 'cableHeight'])
          if (typeof o[k] === 'number' && isFinite(o[k]) && !(k === 'towerSpan' && o.layout !== 2)) params[k] = o[k];
      } catch (e) {}
      const s0 = P.createSettledState(params);
      A = s0.endA; len = s0.endB - s0.endA;
      builtIn = clean(P.parkOf(s0)) || []; builtInText = JSON.stringify(builtIn);
      const drop = params.cableHeight - 1;                       // the handle is about a metre off the water
      limit = Math.sqrt(Math.max(1, params.ropeLength * params.ropeLength - drop * drop)); easy = limit * EASY;
    }
    // The engine builds the real features from the list; each carries the index of the entry it came from.
    function rebuild() {
      const s = { features: [], endA: A, endB: A + len };
      P.layoutFeatures(s, Object.assign({}, params, { park: items }));
      feats = s.features;
    }
    function store() {
      custom = JSON.stringify(items) !== builtInText;
      try { if (custom) localStorage.setItem(KEY, JSON.stringify({ v: 1, items })); else localStorage.removeItem(KEY); } catch (e) {}
    }
    function changed() { rebuild(); store(); ui(); draw(); }
    const remember = () => { history.push(JSON.stringify(items)); if (history.length > 60) history.shift(); };

    // ---- map ----------------------------------------------------------------------------------------------
    const sx = x => W / 2 + (x - view.x) * view.k, sy = y => H / 2 + (y - view.y) * view.k;
    const wx = px => view.x + (px - W / 2) / view.k, wy = py => view.y + (py - H / 2) / view.k;
    function fit() { view.k = Math.max(1.2, Math.min((W - 36) / (len + 44), (H - 110) / (limit * 2 + 6))); view.x = len / 2; view.y = 0; }
    function size() {
      const r = stage.getBoundingClientRect(), d = Math.min(3, self.devicePixelRatio || 1);
      if (!r.width || !r.height) return;
      W = r.width; H = r.height; cv.width = Math.round(W * d); cv.height = Math.round(H * d); ctx.setTransform(d, 0, 0, d, 0, 0);
      if (!fitted) { fit(); fitted = true; }
      draw();
    }
    const mainOf = i => feats.find(g => g.park === i && g.type === 3) || feats.find(g => g.park === i);
    const pt = (g, al, ac) => { const p = P.featAt(g, al, ac); return [sx(p[0] - A), sy(p[1])]; };
    function centre(g, a0, a1, width, colour) {
      const n = g.R ? Math.max(8, Math.round(g.L / 0.8)) : 1;
      ctx.beginPath();
      for (let i = 0; i <= n; i++) { const p = pt(g, a0 + (a1 - a0) * i / n, 0); i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]); }
      ctx.lineWidth = width; ctx.strokeStyle = colour; ctx.lineCap = 'butt'; ctx.lineJoin = 'round'; ctx.stroke();
    }
    function handleAt(i) {                                       // the turning handle sits past the feature's far end
      const it = items[i], g = mainOf(i); if (!g) return null;
      const d = Math.min(g.L / 2, 14) * view.k + 30, a = it.a * DEG;
      return [sx(it.x) + Math.cos(a) * d, sy(it.y) + Math.sin(a) * d];
    }
    let raf = 0;
    const draw = () => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; paint(); }); };
    function paint() {
      if (!W) return;
      const k = view.k;
      ctx.clearRect(0, 0, W, H); ctx.fillStyle = '#0b3340'; ctx.fillRect(0, 0, W, H);
      // The water the rope can reach, each side of the cable.
      ctx.fillStyle = 'rgba(255,255,255,.035)'; ctx.fillRect(sx(-limit), sy(-limit), (len + 2 * limit) * k, 2 * limit * k);
      ctx.fillStyle = 'rgba(255,255,255,.045)'; ctx.fillRect(sx(-easy), sy(-easy), (len + 2 * easy) * k, 2 * easy * k);
      // Grid: a line every 10 m along the run, numbered from tower A.
      const step = k < 2.2 ? 50 : k < 5 ? 20 : 10;
      ctx.font = '500 11px Barlow,system-ui,sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'top';
      for (let x = Math.ceil(wx(0) / 10) * 10; x <= wx(W); x += 10) {
        const on = x % step === 0; ctx.fillStyle = on ? 'rgba(255,255,255,.10)' : 'rgba(255,255,255,.04)'; ctx.fillRect(sx(x), 0, 1, H);
        if (on && x >= 0 && x <= len) { ctx.fillStyle = 'rgba(169,196,204,.75)'; ctx.fillText(x + ' m', sx(x), sy(limit) + 5); }
      }
      for (let y = Math.ceil(wy(0) / 5) * 5; y <= wy(H); y += 5) { ctx.fillStyle = 'rgba(255,255,255,.04)'; ctx.fillRect(0, sy(y), W, 1); }
      // Rope's limit and the easy reach.
      ctx.setLineDash([6, 6]); ctx.lineWidth = 1; ctx.strokeStyle = 'rgba(255,210,63,.45)';
      for (const sg of [-1, 1]) { ctx.beginPath(); ctx.moveTo(sx(0), sy(sg * limit)); ctx.lineTo(sx(len), sy(sg * limit)); ctx.stroke(); }
      ctx.setLineDash([]);
      ctx.textAlign = 'left'; ctx.textBaseline = 'bottom'; ctx.fillStyle = 'rgba(255,210,63,.8)';
      if (k > 1.6) { ctx.fillText('Rope\u2019s limit, ' + limit.toFixed(0) + ' m out', sx(0) + 4, sy(-limit) - 3); ctx.fillStyle = 'rgba(169,196,204,.75)'; ctx.fillText('Easy reach, ' + easy.toFixed(0) + ' m', sx(0) + 4, sy(-easy) - 3); }
      // Set-up water: a loaded cut needs about this much after each turn.
      ctx.strokeStyle = 'rgba(255,90,54,.6)'; ctx.lineWidth = 2;
      for (const [x0, x1] of [[0, Math.min(SETUP, len / 2)], [len, Math.max(len - SETUP, len / 2)]]) { ctx.beginPath(); ctx.moveTo(sx(x0), sy(0) - 7); ctx.lineTo(sx(x0), sy(0) + 7); ctx.moveTo(sx(x0), sy(0) + 5); ctx.lineTo(sx(x1), sy(0) + 5); ctx.lineTo(sx(x1), sy(0) + 1); ctx.stroke(); }
      if (k > 2.4) { ctx.fillStyle = 'rgba(255,150,120,.85)'; ctx.textBaseline = 'top'; ctx.fillText('Set-up water: a loaded cut needs about ' + SETUP + ' m after a turn', sx(0) + 6, sy(0) + 9); ctx.textAlign = 'right'; ctx.fillText('Set-up water', sx(len) - 6, sy(0) + 9); }
      // The cable and its two turning points.
      ctx.strokeStyle = '#ffd23f'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(sx(0), sy(0)); ctx.lineTo(sx(len), sy(0)); ctx.stroke();
      ctx.fillStyle = '#ffd23f'; ctx.textBaseline = 'bottom';
      for (const [x, name, al] of [[0, 'Tower A', 'right'], [len, 'Tower B', 'left']]) { ctx.fillRect(sx(x) - 4, sy(0) - 4, 8, 8); ctx.textAlign = al; ctx.font = '600 12px Barlow,system-ui,sans-serif'; ctx.fillText(name, sx(x) + (al === 'right' ? -8 : 8), sy(0) + 6); }
      ctx.font = '500 11px Barlow,system-ui,sans-serif'; ctx.textAlign = 'center'; ctx.fillStyle = 'rgba(169,196,204,.75)';
      if (k > 1.6) { ctx.textBaseline = 'bottom'; ctx.fillText('Left side going out', sx(len / 2), sy(-limit) - 3); ctx.textBaseline = 'top'; ctx.fillText('Right side going out', sx(len / 2), sy(limit) + 19); }

      // Features, the chosen one last so it is on top.
      const order = feats.map((g, i) => i).sort((a, b) => (feats[a].park === sel) - (feats[b].park === sel) || (feats[b].type === 3) - (feats[a].type === 3) || (feats[b].twin ? 1 : 0) - (feats[a].twin ? 1 : 0));
      for (const pass of [0, 1]) for (const i of order) {
        const g = feats[i], on = g.park === sel, w = Math.max(g.W * k, 3);
        if (!pass) { if (on) centre(g, -3 / k, g.L + 3 / k, w + 6, '#ffd23f'); continue; }
        if (g.type === 3) { centre(g, 0, g.L, w, '#f4f1e6'); centre(g, g.ramp, g.L - g.ramp, Math.max(1, w - 3), '#3f9fc0'); }
        else if (g.type === 1) { centre(g, 0, g.L, w, g.ext ? '#dcd8c8' : '#f4f1e6'); const m = g.spine ? g.L / 2 : g.L - 0.15, a = pt(g, m, -g.W / 2), b = pt(g, m, g.W / 2); ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.lineWidth = 2; ctx.strokeStyle = '#ff5a36'; ctx.stroke(); }
        else if (g.twin) centre(g, 0, g.L, w, 'rgba(201,214,219,.35)');
        else centre(g, 0, g.L, w, g.kind === 'hubba' ? '#e6d9a8' : g.round ? '#ffffff' : '#d5dde0');
      }
      // Which way each one is ridden: an arrow just before its start.
      for (let i = 0; i < items.length; i++) {
        const g = mainOf(i); if (!g) continue;
        const a = P.featHeading(g, g.x, g.y), p = pt(g, 0, 0), c = Math.cos(a), s = Math.sin(a), d = 9, hw = 5;
        ctx.fillStyle = i === sel ? '#ffd23f' : 'rgba(244,248,247,.7)'; ctx.beginPath();
        ctx.moveTo(p[0] - c * 3, p[1] - s * 3); ctx.lineTo(p[0] - c * (3 + d) - s * hw, p[1] - s * (3 + d) + c * hw); ctx.lineTo(p[0] - c * (3 + d) + s * hw, p[1] - s * (3 + d) - c * hw); ctx.fill();
      }
      if (sel >= 0 && items[sel]) {
        const h = handleAt(sel), it = items[sel];
        if (h) { ctx.strokeStyle = 'rgba(255,210,63,.7)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(sx(it.x), sy(it.y)); ctx.lineTo(h[0], h[1]); ctx.stroke();
          ctx.fillStyle = '#061a21'; ctx.strokeStyle = '#ffd23f'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(h[0], h[1], 9, 0, 7); ctx.fill(); ctx.stroke();
          ctx.beginPath(); ctx.arc(h[0], h[1], 4, -2.4, 1.6); ctx.stroke(); }
      }
    }

    // ---- words --------------------------------------------------------------------------------------------
    function ui() {
      elState.innerHTML = (custom ? '<b>Your park</b>' : 'Built-in park') + ' \u00b7 ' + items.length + (items.length === 1 ? ' feature' : ' features');
      q('[data-ed=undo]').disabled = !history.length; q('[data-ed=reset]').disabled = !custom;
      const it = items[sel]; elSel.hidden = !it;
      if (!it) { elInfo.textContent = items.length ? 'Tap a feature to choose it, then drag it. Drag the water to move the map, pinch or scroll to zoom.' : 'The park is empty. Add a feature from the row below.'; return; }
      const opt = it.kind === 'spine' ? 'Extension: ' + (it.ext > 0 ? 'right' : it.ext < 0 ? 'left' : 'none') : it.kind === 'pool' ? 'Ledge: ' + (it.side > 0 ? 'right' : it.side < 0 ? 'left' : 'none') : it.kind === 'arch' ? 'Curves: ' + (it.turn < 0 ? 'right' : 'left') : '';
      elOpt.hidden = !opt; elOpt.textContent = opt;
      const g = mainOf(sel), out = Math.abs(it.y), way = it.a === 0 ? 'ridden toward tower B' : it.a === 180 ? 'ridden back toward tower A' : 'turned ' + it.a + '\u00b0';
      const notes = [];
      if (g) {
        const far = out + g.W / 2, c = Math.cos(it.a * DEG), start = it.x - c * g.L / 2;
        if (far > limit) notes.push('Past the rope\u2019s limit: he cannot get out this far.');
        else if (far > easy) notes.push('Past easy reach: it takes a hard edge to get out here.');
        if (it.x < 0 || it.x > len) notes.push('Beyond the end of the cable run.');
        else if ((c > 0.5 && start < SETUP) || (c < -0.5 && start > len - SETUP)) notes.push('Inside the set-up water: he meets it ' + Math.max(0, Math.round(c > 0 ? start : len - start)) + ' m after the turn.');
      }
      elInfo.innerHTML = NAMES[it.kind] + ' \u00b7 ' + it.x.toFixed(1) + ' m from tower A \u00b7 ' + (out < 0.05 ? 'on the cable line' : out.toFixed(1) + ' m out on the ' + (it.y > 0 ? 'right' : 'left')) + ' \u00b7 ' + way + (notes.length ? '<small>' + notes.join(' ') + '</small>' : '');
    }

    // ---- picking and moving -------------------------------------------------------------------------------
    function pick(px, py, reach) {
      let best = -1, bd = reach;
      for (const g of feats) {
        const n = Math.max(2, Math.ceil(g.L)); let d = 1e9;
        for (let i = 0; i <= n; i++) { const p = pt(g, g.L * i / n, 0); d = Math.min(d, Math.hypot(p[0] - px, p[1] - py)); }
        d = Math.max(0, d - g.W * view.k / 2);
        if (d < bd || (d === bd && g.park === sel)) { bd = d; best = g.park; }
      }
      return best;
    }
    const snap = v => Math.round(v / SNAP) * SNAP;
    const touches = new Map(); let drag = null;
    const at = e => { const r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    cv.addEventListener('pointerdown', e => {
      const [px, py] = at(e), coarse = e.pointerType !== 'mouse';
      touches.set(e.pointerId, [px, py]); try { cv.setPointerCapture(e.pointerId); } catch (err) {}
      if (touches.size === 2) { const [a, b] = [...touches.values()]; drag = { mode: 'pinch', d: Math.hypot(a[0] - b[0], a[1] - b[1]), k: view.k, mx: wx((a[0] + b[0]) / 2), my: wy((a[1] + b[1]) / 2) }; return; }
      const h = sel >= 0 ? handleAt(sel) : null;
      if (h && Math.hypot(h[0] - px, h[1] - py) < (coarse ? 24 : 13)) { drag = { mode: 'turn', moved: false }; return; }
      const hit = pick(px, py, coarse ? 22 : 9);
      if (hit >= 0) { if (hit !== sel) { sel = hit; ui(); draw(); } drag = { mode: 'move', px, py, ox: items[hit].x - wx(px), oy: items[hit].y - wy(py), moved: false }; }
      else drag = { mode: 'pan', px, py, vx: view.x, vy: view.y, moved: false };
      e.preventDefault();
    });
    cv.addEventListener('pointermove', e => {
      if (!touches.has(e.pointerId) || !drag) return;
      const [px, py] = at(e); touches.set(e.pointerId, [px, py]);
      if (drag.mode === 'pinch') {
        if (touches.size < 2) return;
        const [a, b] = [...touches.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]), cx = (a[0] + b[0]) / 2, cy = (a[1] + b[1]) / 2;
        view.k = Math.max(1.2, Math.min(60, drag.k * d / Math.max(20, drag.d))); view.x = drag.mx - (cx - W / 2) / view.k; view.y = drag.my - (cy - H / 2) / view.k; draw(); return;
      }
      if (drag.mode === 'turn') {
        const it = items[sel], a = norm(Math.round(Math.atan2(py - sy(it.y), px - sx(it.x)) / DEG / 5) * 5);
        if (a !== it.a) { if (!drag.moved) { remember(); drag.moved = true; } it.a = a; changed(); }
        return;
      }
      if (!drag.moved && Math.hypot(px - drag.px, py - drag.py) < 5) return;
      if (drag.mode === 'move') {
        const it = items[sel], x = snap(wx(px) + drag.ox), y = snap(wy(py) + drag.oy);
        if (!drag.moved) { remember(); drag.moved = true; }
        if (x !== it.x || y !== it.y) { it.x = x; it.y = y; changed(); }
      } else { drag.moved = true; view.x = drag.vx - (px - drag.px) / view.k; view.y = drag.vy - (py - drag.py) / view.k; draw(); }
    });
    const up = e => {
      if (!touches.has(e.pointerId)) return;
      touches.delete(e.pointerId);
      if (drag && drag.mode === 'pinch') { if (!touches.size) drag = null; return; }
      if (drag && drag.mode === 'pan' && !drag.moved && sel >= 0) { sel = -1; ui(); draw(); }
      drag = null;
    };
    cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
    function zoom(f, px = W / 2, py = H / 2) { const mx = wx(px), my = wy(py); view.k = Math.max(1.2, Math.min(60, view.k * f)); view.x = mx - (px - W / 2) / view.k; view.y = my - (py - H / 2) / view.k; draw(); }
    cv.addEventListener('wheel', e => { const [px, py] = at(e); zoom(Math.exp(-e.deltaY * 0.0015), px, py); e.preventDefault(); }, { passive: false });

    // ---- buttons ------------------------------------------------------------------------------------------
    function edit(fn) { remember(); fn(); changed(); }
    function add(kind) {
      let y = snap(Math.max(-limit, Math.min(limit, view.y))); const x = snap(Math.max(0, Math.min(len, view.x)));
      for (let n = 0; n < 12 && items.some(o => Math.hypot(o.x - x, o.y - y) < 1.5); n++) y += 3;   // not on top of the last one added
      const it = { kind, x, y, a: 0 };
      if (kind === 'pool') it.side = y > 0 ? 1 : -1;             // the ledge starts on the side away from the cable
      if (kind === 'arch') it.turn = 1;
      edit(() => { items.push(it); sel = items.length - 1; });
    }
    function act(a) {
      const it = items[sel];
      if (a === 'zin') zoom(1.4); else if (a === 'zout') zoom(1 / 1.4); else if (a === 'fit') { fit(); draw(); }
      else if (a === 'undo') { if (history.length) { items = clean(JSON.parse(history.pop())) || []; sel = -1; changed(); } }
      else if (a === 'reset') edit(() => { items = JSON.parse(builtInText); sel = -1; });
      else if (a === 'ride') api.ride(custom ? JSON.parse(JSON.stringify(items)) : null);
      else if (a === 'share') { elText.value = JSON.stringify({ v: 1, items }, null, 1).replace(/\{\s+"kind"/g, '{ "kind"').replace(/,\s+"(x|y|a|ext|side|turn)"/g, ', "$1"').replace(/\s+\}/g, ' }'); elMsg.textContent = ''; elShare.hidden = false; }
      else if (a === 'closeshare') elShare.hidden = true;
      else if (a === 'copytext') { elText.select(); let ok = false; try { ok = document.execCommand('copy'); } catch (e) {} if (navigator.clipboard) navigator.clipboard.writeText(elText.value).then(() => elMsg.textContent = 'Copied.', () => elMsg.textContent = ok ? 'Copied.' : 'Select the text and copy it by hand.'); else elMsg.textContent = ok ? 'Copied.' : 'Select the text and copy it by hand.'; }
      else if (a === 'loadtext') { let list = null; try { list = clean(JSON.parse(elText.value)); } catch (e) {} if (!list) { elMsg.textContent = 'That text is not a park. Nothing was changed.'; return; } edit(() => { items = list; sel = -1; }); elShare.hidden = true; }
      else if (!it) return;
      else if (a === 'cw') edit(() => it.a = norm(it.a + TURN)); else if (a === 'ccw') edit(() => it.a = norm(it.a - TURN)); else if (a === 'flip') edit(() => it.a = norm(it.a + 180));
      else if (a === 'opt') edit(() => { if (it.kind === 'spine') { const n = it.ext > 0 ? -1 : it.ext < 0 ? 0 : 1; if (n) it.ext = n; else delete it.ext; } else if (it.kind === 'pool') it.side = it.side > 0 ? -1 : it.side < 0 ? 0 : 1; else if (it.kind === 'arch') it.turn = it.turn < 0 ? 1 : -1; });
      else if (a === 'copy') edit(() => { items.push(Object.assign({}, it, { x: it.x + 4, y: it.y + 3 })); sel = items.length - 1; });
      else if (a === 'rm') edit(() => { items.splice(sel, 1); sel = -1; });
    }
    el.addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.add) add(b.dataset.add); else if (b.dataset.ed) act(b.dataset.ed); });
    // Keys, handed over by the shell while the editor is open. Returns true when one was used.
    function key(e) {
      if (!elShare.hidden) return e.key !== 'Escape';           // typing in the text box is the browser's business
      const it = items[sel], k = e.key;
      if ((e.metaKey || e.ctrlKey) && k.toLowerCase() === 'z') { act('undo'); return true; }
      if (e.metaKey || e.ctrlKey || e.altKey) return false;
      if (k === '+' || k === '=') { act('zin'); return true; } if (k === '-') { act('zout'); return true; } if (k === '0') { act('fit'); return true; }
      if (!it) return false;
      const d = { ArrowLeft: [-SNAP, 0], ArrowRight: [SNAP, 0], ArrowUp: [0, -SNAP], ArrowDown: [0, SNAP] }[k];
      if (d) { edit(() => { it.x = r2(it.x + d[0]); it.y = r2(it.y + d[1]); }); return true; }
      if (k === 'r' || k === 'R') { act(e.shiftKey ? 'ccw' : 'cw'); return true; }
      if (k === 'f' || k === 'F') { act('flip'); return true; }
      if (k === 'd' || k === 'D') { act('copy'); return true; }
      if (k === 'Delete' || k === 'Backspace') { act('rm'); return true; }
      return false;
    }

    // Called each time the editor is shown: the cable's size or the saved park may have changed since.
    function open() {
      readCable();
      items = saved() || JSON.parse(builtInText); sel = -1; history = []; elShare.hidden = true;
      rebuild(); custom = JSON.stringify(items) !== builtInText; ui();
      requestAnimationFrame(size);
    }
    if (self.ResizeObserver) new ResizeObserver(size).observe(stage); else addEventListener('resize', size);
    return { open, key, get items() { return items; }, get view() { return view; }, toScreen: (x, y) => [sx(x), sy(y)], handle: () => sel >= 0 ? handleAt(sel) : null };
  }

  return { css, mount, saved, clean, KEY, KINDS };
})();
