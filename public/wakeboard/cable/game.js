/* Drawing, input and tuning panel for the cable grey-box.
 * All physics lives in physics.js. This file only reads the state it returns. */
{
  const P = CablePhysics, DEG = P.DEG;
  const SRC = {
    wiki: 'https://en.wikipedia.org/wiki/Cable_skiing',
    rixen: 'https://pdf.nauticexpo.com/pdf/rixen-cableway-gmbh/basic-info-full-size-cable/194184-127759.html',
    ski: 'https://iwwf.sport/wp-content/uploads/2026/09/2026-IWWF-World-Cableski-Technical-Rules.pdf',
    wake: 'https://www.cablewakeboard.net/wp-content/uploads/2026/03/IWWF_Cablewakeboard-World-Rule-Book-V12_2026.pdf',
    lf: 'https://www.evo.com/pages/liquid-force-wakeboard-size-chart-2025',
    draw: 'https://www.guldborgsund.dk/media/udna4w0p/ws_nykobing_falster_260121_1-2.pdf',
    two: 'https://www.nauticexpo.com/prod/industry-wake/product-194185-524617.html'
  };
  // key, label, min, max, step, unit, group, basis (S source, D derived, G guess), why, link
  // The rider's own sliders are not in this list: they are RiderSettings.ROWS (rider-settings.js), shared with the boat
  // page and saved once for both. They are added to SPEC below so everything here treats them like any other row.
  const SPEC = [
    ['cableSpeed', 'Cable speed', 20.1168, 45.0616, 0.804672, 'mph', 'Cable', 'S', 'Most common running speed is about 19 mph (31 km/h). Full-size cables run 0 to 36 mph. The slider moves in half miles per hour.', SRC.wiki],
    ['cableHeight', 'Cable height', 6, 12, 0.5, 'm', 'Cable', 'S', 'One maker gives 10 to 11 m, a general reference gives 7.9 to 9.1 m.', SRC.rixen],
    ['cableGive', 'Cable stiffness', 150, 1500, 10, 'N/m', 'Cable', 'D', 'Mid-span give of a 150 m span at 16 kN tension. Both inputs are weak.', SRC.draw],
    ['carrierDamping', 'Cable damping', 0.1, 1.5, 0.05, '', 'Cable', 'D', 'A long steel cable carries a tug away as a wave, so it barely rings.'],
    ['towerSpan', '2 tower: span', 60, 230, 5, 'm', 'Cable', 'S', 'Tower to tower. The maker gives spans up to 230 m, so the run starts at the longest.', SRC.two],
    ['turnBrake', '2 tower: brake into the tower', 2, 16, 0.5, 'm/s²', 'Cable', 'G', 'How hard the carrier brakes at a tower. Higher holds full speed closer in, so the line pulls longer into the turn. No figure found.'],
    ['turnAccel', '2 tower: pull away', 2, 8, 0.25, 'm/s²', 'Cable', 'G', 'How hard the carrier pulls away from a tower. No figure found.'],
    ['lapLength', 'Full circle: lap', 300, 900, 10, 'm', 'Cable', 'G', 'Once round the loop. No figure checked yet.'],
    ['loopTowers', 'Full circle: towers', 3, 6, 1, '', 'Cable', 'G', 'Corner towers. Fewer towers means sharper corners.'],
    ['ropeLength', 'Rope length', 12, 22, 0.25, 'm', 'Rope', 'S', 'Cableski line is 18.25 m. Wakeboard rules ask for at least 17.80 m.', SRC.wake],
    ['ropeStretch', 'Rope stretch at 115 kg', 0.5, 8, 0.1, '%', 'Rope', 'D', 'Rule limits are 7% for standard line and 3.2% for low-stretch line.', SRC.ski],
    ['ropeDamping', 'Rope damping', 0, 0.6, 0.02, '', 'Rope', 'G', 'No figure found.'],
    ['boardLength', 'Board length', 1.2, 1.6, 0.01, 'm', 'Board', 'S', 'Cable boards on maker charts run 134 to 152 cm.', SRC.lf],
    ['boardWidth', 'Board width', 0.36, 0.48, 0.005, 'm', 'Board', 'G', 'Typical centre width. Not on the charts I could read.'],
    ['boardTrim', 'Nose-up angle', 2, 12, 0.5, '°', 'Board', 'G', 'A general explainer gives about 10° for towed boards.'],
    ['edgeMax', 'Hardest edge', 20, 65, 1, '°', 'Board', 'G', 'Board roll at full stick. 45° is a 1 g carve.'],
    ['edgeRate', 'Edge roll speed', 40, 300, 5, '°/s', 'Board', 'G', 'How fast the rider gets onto an edge.'],
    ['edgeLead', 'Nose lead on edge', 0, 25, 0.5, '°', 'Board', 'G', 'How far the nose points across the flow when edging.'],
    ['dragOffEdge', 'Drag, board flat', 0, 0.3, 0.01, '× load', 'Board', 'G', 'Extra drag as a share of the water load.'],
    ['dragOnEdge', 'Drag, on edge', 0.05, 1.2, 0.01, '× load', 'Board', 'G', 'The spray wall. Sets how far out a held edge takes you.'],
    ['flatGrip', 'Flat board grip', 0, 0.6, 0.01, '', 'Board', 'G', 'Sideways hold from fins and channels.'],
    ['catchSlip', 'Edge catch speed', 0.5, 6, 0.1, 'm/s', 'Board', 'G', 'Sideways slide onto the low rail that trips the board.'],
    ['boardFlex', 'Board flex in a press', 0, 35, 1, 'deg', 'Board', 'G', 'The most the board can hinge at the pressed foot. In a press that end lies flat on the surface and the rest of the board lifts.'],
    ['boardRocker', 'Rocker', 0, 0.1, 0.005, 'm', 'Board', 'G', 'Tips above the middle. The board rocks on this curve on a box.'],
    ['featureOut', 'Features out from cable', 3, 13, 0.5, 'm', 'Features', 'G', 'How far out from the cable line the kickers and rails sit. Further out means a harder edge and more line load to reach them.'],
    ['kickerHeight', 'Spine height', 0.6, 2.2, 0.05, 'm', 'Features', 'G', 'Height of the ridge above the water. Taller throws you higher and lands harder.'],
    ['kickerLength', 'Spine length, each side', 3.5, 10, 0.1, 'm', 'Features', 'G', 'The way up and the way down are each this long. Shorter is steeper for the same height.'],
    ['kickerWidth', 'Spine width', 1.5, 6, 0.1, 'm', 'Features', 'G', 'Wider is easier to hit from a cut.'],
    ['railHeight', 'Rail height', 0.3, 1.5, 0.05, 'm', 'Features', 'G', 'Top of the standard rail. The box is 0.6 of this and the long rail 1.25.'],
    ['railLength', 'Rail length', 8, 24, 1, 'm', 'Features', 'G', 'Standard rail, ramp included. The box is 0.67 of this and the long rail 1.3.'],
    ['railWidth', 'Rail top width', 0.2, 1.8, 0.05, 'm', 'Features', 'G', 'Standard rail. The box is 2.6 times this and the long rail 0.7. Narrow is harder to balance on.'],
    ['railRamp', 'Ramp onto the rail', 0, 1, 1, '', 'Features', 'G', '1 has a ramp. 0 means you ollie on.'],
    ['plasticFriction', 'Friction on plastic', 0.02, 0.4, 0.01, 'μ', 'Features', 'G', 'How much a kicker or rail slows the board.'],
    ['balanceHelp', 'Balance help', 0, 1, 0.05, '', 'Assists', 'G', 'Game assist. How much the rider balances on a rail without you.'],
    ['lockOn', 'Lock-on strength', 0, 1, 0.05, '', 'Assists', 'G', 'Game assist. Pulls the hips over the rail for the first half second.'],
    ['lineUp', 'Line-up help', 0, 1, 0.05, '', 'Assists', 'G', 'Game assist. With no steer held, eases onto the next feature once you are within 4.5 m of its line.']
  ];
  SPEC.unshift(...RiderSettings.ROWS);
  const BASIS = { S: 'Sourced', D: 'Derived', G: 'Guess' }, RIDER = new Set(RiderSettings.keys);
  const KEY = 'cable-greybox-v1';
  const $ = id => document.getElementById(id);
  const fmt = (v, step) => (+v).toFixed((String(step).split('.')[1] || '').length);

  // ---- Parameters, saved between visits -------------------------------------------
  // The page opens on the 2 tower cable. The endless straight run stays as a test track.
  const params = Object.assign({}, P.DEFAULTS, { twoTower: 1 });
  const load = o => { if (o && (o.twoTower === 0 || o.twoTower === 1)) { params.twoTower = o.twoTower; params.circle = o.circle === 1 && !o.twoTower ? 1 : 0; } for (const r of SPEC) if (!(r[0] === 'towerSpan' && o?.layout !== 2) && !(r[0] === 'boardFlex' && o?.[r[0]] < 1) && typeof o?.[r[0]] === 'number' && isFinite(o[r[0]])) params[r[0]] = Math.min(r[3], Math.max(r[2], o[r[0]])); };
  try { load(JSON.parse(localStorage.getItem(KEY) || '{}')); } catch (e) {}
  load(window.claude?.hot?.data);
  Object.assign(params, RiderSettings.read(P.DEFAULTS));   // the one rider: the same saved values behind the boat
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(tuned())); } catch (e) {} RiderSettings.write(params); };
  const tuned = () => Object.assign(Object.fromEntries(SPEC.map(r => [r[0], params[r[0]]])), { twoTower: params.twoTower, circle: params.circle, layout: 2 });
  window.claude?.hot?.snapshot?.(tuned);

  // ---- Simulation state -----------------------------------------------------------
  let state, input = P.createInput(), paused = false, acc = 0, last = 0;
  let corners = [];                                    // full circle: where the corner pulleys are
  // Run log: the last five jumps, slides and falls, newest first. Text is built here from numbers only.
  const VIEWS = [['chase', 0, 8.5], ['side', Math.PI / 2, 6], ['front', Math.PI, 6.5], ['three quarter', Math.PI * 0.3, 6.5]]; let view = 0;
  let stance = RiderSettings.stance();                                   // 1 regular (left foot forward), -1 goofy; one saved stance for cable and boat
  const showStance = () => { const el = $('stance'); if (el) el.textContent = stance > 0 ? 'Stance: regular' : 'Stance: goofy'; };
  const runLog = []; let shownFall = false, shownPasses = 0, manualFor = 0, manualNose = false, manualPeak = 0, shownSurf = 0;
  function note(html, cls) { runLog.unshift([cls || '', html]); runLog.length = Math.min(runLog.length, 5); const el = $('log'); if (el) el.innerHTML = runLog.map(([c, t]) => `<li class="${c}">${t}</li>`).join(''); }
  let graph = [], toasts = [], addToast = (a, b, life) => { toasts.push({ a, b: b || '', t: life, life }); if (toasts.length > 4) toasts.shift(); }, shownJumps = 0, peakT = 0, shownTurns = 0, shownSlides = 0;
  const cam = { x: 0, y: 0, z: 3.2, fx: 1, fy: 0, fz: 0, rx: 0, ry: 1, ux: 0, uy: 0, uz: 1, f: 1, cy: 0, yaw: 0, wide: 0 };
  const reset = () => {
    state = P.createSettledState(params); waterFx.reset(); graph = []; shownJumps = 0; peakT = 0; acc = 0; shownTurns = 0; shownSlides = 0; shownSurf = 0; cam.yaw = 0;
    corners = params.circle ? P.loopCorners(state, params) : [];
  };
  // A park laid out in the park editor (the combined page's menu) replaces the built-in 2 tower layout. It is kept as
  // { v: 1, items: [...] } under this key; the editor can also hand one over while the page is open.
  try { const o = JSON.parse(localStorage.getItem('wake-game-park') || 'null'); if (o && Array.isArray(o.items)) params.park = o.items; } catch (e) {}
  self.CableGame = { setPark(items) { params.park = Array.isArray(items) ? items : null; if (params.park && !params.twoTower) { params.twoTower = 1; params.circle = 0; showType(); save(); } reset(); } };

  // ---- Tuning panel ---------------------------------------------------------------
  const groups = [...new Set(SPEC.map(r => r[6]))];
  $('tune').innerHTML = groups.map(g => `<fieldset><legend>${g}</legend>` + SPEC.filter(r => r[6] === g).map(r =>
    `<label for="p-${r[0]}" title="${r[8]}"><span>${r[1]} <i class="b${r[7]}">${BASIS[r[7]]}</i></span><output id="o-${r[0]}"></output>
     <input type="range" id="p-${r[0]}" min="${r[2]}" max="${r[3]}" step="${r[4]}"></label>`).join('') + '</fieldset>').join('');
  // Speeds are kept in km/h for the physics and shown in mph.
  const MPH = 1.609344, shown = (r, v) => r[5] === 'mph' ? (v / MPH).toFixed(1) : fmt(v, r[4]);
  const show = () => { for (const r of SPEC) { $('p-' + r[0]).value = params[r[0]]; $('o-' + r[0]).textContent = shown(r, params[r[0]]) + (r[5] ? ' ' + r[5] : ''); } };
  $('tune').addEventListener('input', e => {
    const k = e.target.id.slice(2); if (!(k in params)) return;
    params[k] = +e.target.value; show(); save();
    if (/^(kicker|rail|featureOut)/.test(k)) P.layoutFeatures(state, params);
    if ((k === 'towerSpan' && params.twoTower) || ((k === 'lapLength' || k === 'loopTowers') && params.circle)) reset();
  });
  $('tune').addEventListener('change', e => e.target.blur());
  $('defaults').addEventListener('click', () => { Object.assign(params, P.DEFAULTS, { twoTower: params.twoTower, circle: params.circle }); show(); save(); reset(); });
  // Cable type: 2 tower back and forth, a full circle loop, or the endless straight test run.
  const showType = () => { $('type-two').setAttribute('aria-pressed', !!params.twoTower); $('type-circle').setAttribute('aria-pressed', !!params.circle); $('type-straight').setAttribute('aria-pressed', !params.twoTower && !params.circle); };
  for (const [id, two, circle] of [['type-two', 1, 0], ['type-circle', 0, 1], ['type-straight', 0, 0]]) $(id).addEventListener('click', () => { params.twoTower = two; params.circle = circle; showType(); save(); reset(); setPaused(false); });
  $('copy').addEventListener('click', async () => {
    const text = JSON.stringify(tuned(), null, 1);
    try { await navigator.clipboard.writeText(text); $('copy').textContent = 'Copied'; }
    catch (e) { $('values').hidden = false; $('values').value = text; $('values').select(); }
    setTimeout(() => $('copy').textContent = 'Copy values', 1500);
  });
  $('notes-table').innerHTML = SPEC.map(r => `<tr><td>${r[1]}</td><td>${shown(r, P.DEFAULTS[r[0]])} ${r[5]}</td><td><i class="b${r[7]}">${BASIS[r[7]]}</i></td><td>${r[8]}${r[9] ? ` <a href="${r[9]}">Source</a>` : ''}</td></tr>`).join('');

  // ---- Input ----------------------------------------------------------------------
  const held = {};
  const MAP = { ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right', Space: 'crouch',
                ArrowUp: 'fwd', KeyW: 'fwd', KeyF: 'pull', ShiftLeft: 'pull', ShiftRight: 'pull', ArrowDown: 'back', KeyS: 'back', KeyQ: 'spinL', KeyE: 'spinR', KeyZ: 'flipB', KeyX: 'flipF', KeyI: 'grabU', KeyK: 'grabD', KeyJ: 'grabL', KeyL: 'grabR' };
  // Keys and the thumb pads add up. The pad's sideways value is analog, so a small push is a light edge.
  // A game controller, if one is connected: left stick steers and leans, A or right trigger crouches, the
  // bumpers spin, X pulls the handle in. Read once a frame.
  const padIn = { x: 0, y: 0, crouch: false, spin: 0, pull: false, flip: 0, flickSpin: 0 };
  const readPad = () => { P.readGamepad(padIn); };   // the controller is read by the shared engine, the same on every page
  const sync = () => {
    // What the controls mean is the engine's business (CablePhysics.controls), the same for every mode.
    P.controls(input, held, [{ x: thumbs.x, y: thumbs.ya || 0, yd: thumbs.y, crouch: thumbs.hold, spin: thumbs.spin, flip: thumbs.flip, gx: thumbs.gx, gy: thumbs.gy }, padIn]);
    params.stance = stance;                               // the engine needs to know which edge is the toes
  };
  const thumbs = TouchPad.mount({ stage: $('stage'), up: 'Nose press', down: 'Tail press', spin: true, onChange: () => sync(), onTouch: () => setPaused(false),
    buttons: [{ label: 'Restart', tap: () => { reset(); setPaused(false); } }], onMenu: () => setPaused(true) });   // full screen on a phone held sideways: these sit at the top of the view
  const setPaused = v => { paused = v; $('pause').setAttribute('aria-pressed', paused); $('pause').textContent = paused ? 'Resume' : 'Pause'; };
  addEventListener('keydown', e => {
    if (/^(text|search|number)$/.test(e.target.type) || e.target.tagName === 'TEXTAREA' || e.metaKey || e.ctrlKey) return;
    if (e.code === 'KeyR') reset();
    if (e.code === 'KeyP') setPaused(!paused);
    if (MAP[e.code]) { held[MAP[e.code]] = true; sync(); e.preventDefault(); }
  });
  addEventListener('keyup', e => { if (MAP[e.code]) { held[MAP[e.code]] = false; sync(); } });
  addEventListener('blur', () => { for (const k in held) held[k] = false; sync(); });
  $('restart').addEventListener('click', () => { reset(); setPaused(false); });
  $('pause').addEventListener('click', () => setPaused(!paused));
  $('viewcam').addEventListener('click', e => { view = (view + 1) % VIEWS.length; e.currentTarget.textContent = 'View: ' + VIEWS[view][0]; e.currentTarget.blur(); });
  $('stance').addEventListener('click', e => { stance = -stance; RiderSettings.setStance(stance); showStance(); e.currentTarget.blur(); });
  showStance();

  // ---- Camera and projection ------------------------------------------------------
  const cv = $('view'), ctx = cv.getContext('2d');
  let W = 0, H = 0, dpr = 1;
  const fit = () => {
    dpr = Math.min(2, devicePixelRatio || 1);
    W = cv.clientWidth; H = cv.clientHeight;
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
  };
  const ro = new ResizeObserver(fit); ro.observe(cv);
  const WIDE_FROM = 0.2, WIDE_FULL = 0.6, WIDE_ZOOM = 0.16;   // sideways reach as a share of rope length where the zoom starts and tops out, and how much closer it gets
  const aim = dt => {
    const s = state, k = Math.min(1, dt * 2.5);
    let fx, fy, fz;
    cam.z = 3.1 + Math.max(0, s.zb) * 0.5;
    // How far out to the side of the carrier the rider is, 0 under the cable to 1 well out on the rope (Curtis:
    // "camera follow and zoom slight in when wide from the tow point"). Eased, so a quick cut does not pump the view.
    const ca = params.circle ? s.pa : 0, lat = Math.abs(-(s.x - s.cx) * Math.sin(ca) + (s.y - s.cy) * Math.cos(ca)) / params.ropeLength;
    const wq = view ? 0 : Math.min(1, Math.max(0, (lat - WIDE_FROM) / (WIDE_FULL - WIDE_FROM)));
    cam.wide += (wq * wq * (3 - 2 * wq) - cam.wide) * Math.min(1, dt * 2.2);
    const wide = cam.wide;
    if (params.twoTower || params.circle || view) {
      // Chase camera: it swings round behind the rider as they come about at a tower, so left and right
      // on the controls stay left and right on screen. Sideways travel counts for less, so a cut does not swing it.
      if (Math.hypot(s.vx, s.vy) > 1.5) {
        // Follow the travel direction, but only a third of any swing across the cable's own direction.
        const base = params.circle ? s.pa : 0, cb = Math.cos(base), sb = Math.sin(base);
        let d = base + Math.atan2((-s.vx * sb + s.vy * cb) * 0.35, s.vx * cb + s.vy * sb) - cam.yaw; d -= 2 * Math.PI * Math.round(d / (2 * Math.PI));
        cam.yaw += d * Math.min(1, dt * 1.8);
      }
      // The view can be swung round the rider (side, front) to judge a pose. Steering stays in the chase frame.
      const va = cam.yaw + VIEWS[view][1], vd = VIEWS[view][2], c = Math.cos(va), sn = Math.sin(va);
      if (view) cam.z = 1.6 + Math.max(0, s.zb) * 0.8;
      cam.x = s.x - vd * c; cam.y = s.y - vd * sn;
      fx = 10 * c; fy = 10 * sn; fz = (view ? 0.9 + Math.max(0, s.zb) * 0.8 : 1.0) - cam.z;
    } else {
      // Wide of the carrier the camera goes out with the rider instead of hanging back toward the cable.
      cam.cy += (s.y * (0.72 + 0.2 * wide) - cam.cy) * k;
      cam.x = s.x - 8.5; cam.y = cam.cy; cam.yaw = 0;
      fx = 10; fy = s.y * (0.9 + 0.1 * wide) + s.cy * 0.1 * (1 - wide) - cam.y; fz = 1.0 - cam.z;
    }
    const n = Math.hypot(fx, fy, fz); fx /= n; fy /= n; fz /= n;
    const h = Math.hypot(fx, fy);
    Object.assign(cam, { fx, fy, fz, rx: -fy / h, ry: fx / h, ux: -fx * fz / h, uy: -fy * fz / h, uz: h, f: Math.max(W * 0.62, H * 0.95) * (1 + WIDE_ZOOM * wide) });
  };
  const out = [0, 0, 0];
  const proj = (x, y, z) => {
    const dx = x - cam.x, dy = y - cam.y, dz = z - cam.z;
    const d = dx * cam.fx + dy * cam.fy + dz * cam.fz;
    if (d < 0.3) return null;
    out[0] = W / 2 + cam.f * (dx * cam.rx + dy * cam.ry) / d;
    out[1] = H * 0.42 - cam.f * (dx * cam.ux + dy * cam.uy + dz * cam.uz) / d;
    out[2] = d;
    return out;
  };
  const add = (a, b, k) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
  const line = (a, b, width, color) => {
    // A line that passes behind the camera is cut at the near plane instead of being dropped.
    const da = (a[0] - cam.x) * cam.fx + (a[1] - cam.y) * cam.fy + (a[2] - cam.z) * cam.fz;
    const db = (b[0] - cam.x) * cam.fx + (b[1] - cam.y) * cam.fy + (b[2] - cam.z) * cam.fz;
    if (da < 0.31 && db < 0.31) return;
    if (da < 0.31) a = add(a, [b[0] - a[0], b[1] - a[1], b[2] - a[2]], (0.31 - da) / (db - da));
    else if (db < 0.31) b = add(b, [a[0] - b[0], a[1] - b[1], a[2] - b[2]], (0.31 - db) / (da - db));
    let p = proj(a[0], a[1], a[2]); if (!p) return;
    const x0 = p[0], y0 = p[1], d0 = p[2];
    p = proj(b[0], b[1], b[2]); if (!p) return;
    ctx.lineWidth = Math.max(1, width * cam.f / ((d0 + p[2]) / 2));
    ctx.strokeStyle = color; ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(p[0], p[1]); ctx.stroke();
  };
  const poly = (pts, fill) => {
    // A face that reaches behind the camera is cut at the near plane, not dropped, so walls stay solid up close.
    const dOf = q => (q[0] - cam.x) * cam.fx + (q[1] - cam.y) * cam.fy + (q[2] - cam.z) * cam.fz, NEAR = 0.32, cut = [];
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i], b = pts[(i + 1) % pts.length], da = dOf(a), db = dOf(b);
      if (da >= NEAR) cut.push(a);
      if ((da >= NEAR) !== (db >= NEAR)) { const t = (NEAR - da) / (db - da); cut.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]); }
    }
    if (cut.length < 3) return;
    ctx.beginPath();
    for (let i = 0; i < cut.length; i++) { const p = proj(cut[i][0], cut[i][1], cut[i][2] ) || proj(cut[i][0] + cam.fx * 0.03, cut[i][1] + cam.fy * 0.03, cut[i][2] + cam.fz * 0.03); if (!p) return; i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]); }
    ctx.closePath(); ctx.fillStyle = fill; ctx.fill();
    ctx.strokeStyle = fill; ctx.lineWidth = 1; ctx.lineJoin = 'round'; ctx.stroke();   // closes the hairline seams between neighbouring faces
  };

  // ---- Scene ----------------------------------------------------------------------
  const C = { sky0: '#8fb9cf', sky1: '#f3d9b1', water0: '#236a80', water1: '#134253', tree: '#345e4c', treeFar: '#7fa08c', grid: 'rgba(214,236,238,.10)',
              ink: '#082029', rope: '#ffd23f', hot: '#ff5a36', body: '#f1ebdd', skin: '#c9977a', legs: '#e9a3b4', head: '#16191b', board: '#f4f4f0', boardTip: '#e2e0d6', steel: '#3e5a63', paper: '#f4f8f7' };
  const tensionColor = t => {
    const k = Math.min(1, t / params.gripLimit);
    return k < 0.03 ? '#9fb4bd' : k < 0.5 ? C.rope : k < 0.8 ? '#ff9a3c' : C.hot;
  };

  function drawWorld() {
    const s = state, fh = Math.hypot(cam.fx, cam.fy), hz = proj(cam.x + 4000 * cam.fx / fh, cam.y + 4000 * cam.fy / fh, 0)[1];
    let g = ctx.createLinearGradient(0, 0, 0, hz); g.addColorStop(0, C.sky0); g.addColorStop(1, C.sky1);
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, hz + 1);
    // Far bank: a band of trees that slides with sideways camera movement.
    for (const [hh, col, fq, ph] of [[0.085, C.treeFar, 1.3, 1.7], [0.055, C.tree, 2.1, 0]]) {      // the nearer band is darker
      ctx.fillStyle = col; ctx.beginPath(); ctx.moveTo(0, hz + 1);
      for (let i = 0; i <= 80; i++) {
        const x = i / 80 * W, q = (x / W * 9 + (params.twoTower || params.circle ? cam.yaw * 6.6 : cam.y * 0.012 + s.x * 0.0006)) * fq + ph;
        ctx.lineTo(x, hz - H * hh * (0.62 + 0.2 * Math.sin(q * 3.1) + 0.13 * Math.sin(q * 7.7 + 1) + 0.05 * Math.sin(q * 17.3)));
      }
      ctx.lineTo(W, hz + 1); ctx.fill();
    }
    g = ctx.createLinearGradient(0, hz, 0, H); g.addColorStop(0, '#4f93a3'); g.addColorStop(0.35, C.water0); g.addColorStop(1, C.water1);
    ctx.fillStyle = g; ctx.fillRect(0, hz, W, H - hz);
    ctx.fillStyle = 'rgba(243,217,177,.35)'; ctx.fillRect(0, hz, W, 2);
    // Glass water has no texture, so a faint 5 m grid carries the sense of speed.
    const h = params.cableHeight, car = [s.cx, s.cy, h + s.cz];
    if (params.twoTower || params.circle) {
      // The camera can face either way, so the grid, buoys and towers are placed in the world, not ahead of the camera.
      const gx0 = Math.round(cam.x / 5) * 5, gy0 = Math.round(cam.y / 5) * 5;
      for (let i = -30; i <= 30; i++) line([gx0 + i * 5, cam.y - 150, 0], [gx0 + i * 5, cam.y + 150, 0], 0.03, C.grid);
      for (let j = -30; j <= 30; j++) line([cam.x - 150, gy0 + j * 5, 0], [cam.x + 150, gy0 + j * 5, 0], 0.03, gy0 + j * 5 === 0 && params.twoTower ? 'rgba(255,255,255,.3)' : C.grid);
      if (params.circle) {
        // Corner towers stand outside the loop, each with an arm out to its pulley. The cable runs pulley to pulley.
        const n = corners.length, next = ((s.seg % n) + n) % n;
        for (let i = 0; i < n; i++) {
          const c = corners[i], d = corners[(i + 1) % n], mx = c.x + c.ox * 7, my2 = c.y + c.oy * 7;
          line([mx, my2, 0], [mx, my2, h + 2], 0.4, C.steel); line([mx, my2, h + 1.6], [c.x, c.y, h + 0.3], 0.16, C.steel);
          line([mx, my2, h + 2], [mx + c.ox * 9, my2 + c.oy * 9, 0], 0.05, C.steel);
          const p = proj(c.x, c.y, h + 0.3); if (p) { ctx.fillStyle = C.rope; ctx.beginPath(); ctx.arc(p[0], p[1], Math.max(2, 0.9 * cam.f / p[2]), 0, 7); ctx.fill(); }
          if ((i + 1) % n === next) { line([c.x, c.y, h + 0.3], car, 0.035, C.ink); line(car, [d.x, d.y, h + 0.3], 0.035, C.ink); }
          else line([c.x, c.y, h + 0.3], [d.x, d.y, h + 0.3], 0.035, C.ink);
        }
        return car;
      }
      const ta = s.endA - params.endMargin, tb = s.endB + params.endMargin;
      for (let bx = ta; bx <= tb + 1; bx += 25) for (const side of [-15, 15]) {
        const p = proj(bx, side, 0.15); if (!p) continue;
        ctx.fillStyle = C.hot; ctx.beginPath(); ctx.arc(p[0], p[1], Math.max(1.5, 0.22 * cam.f / p[2]), 0, 7); ctx.fill();
      }
      // Two towers, each an A-frame over the cable line, with a turn buoy under it.
      for (const tx of [ta, tb]) {
        line([tx, -3.5, 0], [tx, 0, h + 1], 0.3, C.steel); line([tx, 3.5, 0], [tx, 0, h + 1], 0.3, C.steel);
        line([tx, -1.6, h * 0.55], [tx, 1.6, h * 0.55], 0.16, C.steel);
        const out = tx === ta ? -1 : 1;
        line([tx, 0, h + 1], [tx + out * 9, 0, 0], 0.05, C.steel);
        const p = proj(tx, 0, 0.3); if (p) { ctx.fillStyle = C.rope; ctx.beginPath(); ctx.arc(p[0], p[1], Math.max(2, 0.4 * cam.f / p[2]), 0, 7); ctx.fill(); }
      }
      line([ta, 0, h + 0.4], car, 0.035, C.ink); line(car, [tb, 0, h + 0.4], 0.035, C.ink);
      return car;
    }
    const x0 = Math.floor(cam.x / 5) * 5;
    for (let i = 1; i < 40; i++) line([x0 + i * 5, cam.y - 90, 0], [x0 + i * 5, cam.y + 90, 0], 0.03, C.grid);
    const y0 = Math.round(cam.y / 5) * 5;
    for (let j = -14; j <= 14; j++) line([cam.x + 1, y0 + j * 5, 0], [cam.x + 200, y0 + j * 5, 0], 0.03, y0 + j * 5 === 0 ? 'rgba(255,255,255,.3)' : C.grid);
    // Marker buoys every 25 m, 15 m either side of the cable line.
    const b0 = Math.floor(cam.x / 25) * 25;
    for (let i = 8; i >= 0; i--) for (const side of [-15, 15]) {
      const p = proj(b0 + i * 25, side, 0.15); if (!p) continue;
      ctx.fillStyle = C.hot; ctx.beginPath(); ctx.arc(p[0], p[1], Math.max(1.5, 0.22 * cam.f / p[2]), 0, 7); ctx.fill();
    }
    // Masts every 150 m, and the cable itself, pulled out of line at the carrier.
    const m0 = Math.floor(cam.x / 150) * 150;
    for (let i = 2; i >= 0; i--) {
      const mx = m0 + i * 150;
      line([mx, -7, 0], [mx, -7, h + 1.5], 0.35, C.steel); line([mx, -7, h + 1.2], [mx, 0.8, h + 0.1], 0.14, C.steel);
    }
    line([cam.x + 1, 0, h], car, 0.035, C.ink); line(car, [s.cx + 260, 0, h], 0.035, C.ink);
    return car;
  }

  // Kicker and rail. Each is drawn in its own frame: along its heading, across, and up.
  // Every feature is white plastic, solid from its top down into the water, as on the parks in Curtis's reference photos
  // (2026-12-28): two close whites for the panels of the top, and a shaded white for the walls.
  const KICK = ['#f3f5f3', '#e6eae9', '#c9d2d5'], RAIL = ['#f7f8f6', '#eceeed', '#cdd6d9'];
  const POOLWATER = ['#2f8098', '#2a768e'], LEDGE = ['#eef0ee', '#eef0ee', '#c9d2d5'];   // the hubba ledge is part of the pool: same concrete, plain top
  const PIPE = ['#f2c744', '#e0b233', '#b98a1f', '#8a6417'];   // a pipe: crown, shoulder, side, and the stand under it
  function featureHeight(f, al) {
    const p = params;
    if (f.type === 1) {                                                  // kicker, or a spine: the same arc up and its mirror back down
      const Lk = f.spine ? f.L / 2 : f.L, e = al > Lk ? f.L - al : al, sink = e < 1.2 ? p.rampSink * (1 - e / 1.2) : 0;
      const ang = 2 * Math.atan(f.H / Lk), R = Lk / Math.sin(ang); return Math.max(0, R - Math.sqrt(Math.max(0, R * R - e * e)) - sink);
    }
    const sink = al < 1.2 ? p.rampSink * (1 - al / 1.2) : 0;             // the ramp starts under the water
    if (f.type === 3) {                                                  // raised pool: a ramp at each end, water at f.H between them
      const e = Math.min(al, f.L - al); if (e >= f.ramp) return f.H;
      const t = e / f.ramp, top = f.H - 0.05 + p.rampSink; return Math.max(0, top * t - p.rampSink);   // straight ramps
    }
    if (f.follow) { const w = f.follow, a2 = al - w.lead, sm = u => u * u * (3 - 2 * u); const up = w.lead + w.ramp, full = w.above + w.top; if (al < up) return Math.max(0, full * al / up - sink); return al > f.L - w.ramp ? w.above + w.top * Math.max(0, f.L - al) / w.ramp : full; }   // a ledge that follows its pool's ramps
    const rl = f.noRamp ? 0 : f.rampL ? f.rampL : p.railRamp ? Math.min(f.H * 8.5, f.L * 0.45) : 0, t = rl ? Math.min(1, al / rl) : 1;   // ramp at the entry end only, unless it is an arch
    if (f.down && al > f.L - f.down) { const u = Math.max(0, (f.L - al) / f.down), e0 = f.downTo || 0.12; return e0 + (f.H - e0) * (f.downLin ? u : u * u * (3 - 2 * u)); }   // battleship, arch, rainbow: down a ramp at the far end
    if (f.rampLin) return f.H * t;   // a 45 degree end: one straight face
    return Math.max(0, f.H * t * t * (3 - 2 * t) - (rl ? sink : 0));
  }
  // The deck between a double pipe's two pipes: under their crowns, meeting them at the water.
  const deckHeight = (f, al) => { const h = featureHeight(f, al); return h > 2 * f.twin.deck ? h - f.twin.deck : h / 2; };
  // A point in a feature's own frame (along, across), and where a point sits in it. Curved features bend the frame.
  const inFrame = (f, x, y) => { const F = P.featFrame(f, x, y); return [F.al, F.ac, F.c, F.s]; };
  // Height of whatever is under a point: a feature's surface, or the water.
  function groundAt(x, y) {
    for (const f of state.features) {
      const [al, ac] = inFrame(f, x, y);
      if (f.twin) { if (al >= 0 && al <= f.L && Math.abs(ac) <= (f.twin.sep - f.twin.pw) / 2) return deckHeight(f, al); continue; }
      if (al >= 0 && al <= f.L && Math.abs(ac) <= f.W / 2) { const r = f.W / 2; return featureHeight(f, al) - (f.round ? r - Math.sqrt(r * r - ac * ac) : 0); }
    }
    return 0;
  }
  // Draws a feature, or the part of it from a0 to a1 along its length (a curved rail is drawn in pieces, so that
  // each piece can go in front of or behind the rider by itself).
  function drawFeature(f, a0 = 0, a1 = f.L) {
    const p = params, kick = f.type === 1, whole = a0 <= 0 && a1 >= f.L;
    const pool = f.type === 3, ledge = f.kind === 'hubba', L = f.L, hw = f.W / 2, col = ledge ? LEDGE : kick || pool ? KICK : RAIL;
    const nAll = kick ? (f.spine ? 16 : 8) : pool ? Math.round(f.L) : f.R ? Math.round(f.L / 0.8) : f.down ? 20 : 12, n = Math.max(1, Math.round(nAll * (a1 - a0) / L)), i0 = Math.round(nAll * a0 / L);
    const at = (al, ac, z) => { const q = P.featAt(f, al, ac); return [q[0], q[1], z]; };
    // A solid block: the top, then only the faces that look toward the camera (a wall seen from inside the shape
    // would paint over the top, which is what made features clip when ridden at straight on). Each wall is one
    // piece from the water up to the top's profile.
    const am = (a0 + a1) / 2, mq = P.featAt(f, am, 0), mh = P.featHeading(f, mq[0], mq[1]), c = Math.cos(mh), sn = Math.sin(mh);
    const camAc = -(cam.x - mq[0]) * sn + (cam.y - mq[1]) * c, camAl = am + (cam.x - mq[0]) * c + (cam.y - mq[1]) * sn, camEnd = camAl > am;
    const WALL = col[2], END = '#b9c3c7', m = n * 2, A = i => a0 + (a1 - a0) * i;
    // The ledge stands against the pool: on that side its wall only shows above the pool's water and ramp.
    const host = ledge && state.features.find(g => g.type === 3 && g.park === f.park), hostSide = host ? Math.sign(-(host.x + Math.cos(host.a) * host.L / 2 - f.x) * sn + (host.y + Math.sin(host.a) * host.L / 2 - f.y) * c) : 0;
    const baseAt = (al, side) => { if (!host || side !== hostSide) return 0; const q = at(al, 0, 0), pa = (q[0] - host.x) * Math.cos(host.a) + (q[1] - host.y) * Math.sin(host.a); return pa >= 0 && pa <= host.L ? Math.min(featureHeight(host, pa), featureHeight(f, al)) : 0; };
    const wall = (side, w = hw, drop = 0, fill = WALL) => { const pts = []; for (let i = 0; i <= m; i++) { const al = A(i / m); pts.push(at(al, side * w, baseAt(al, side))); } for (let i = m; i >= 0; i--) { const al = A(i / m); pts.push(at(al, side * w, Math.max(0, featureHeight(f, al) - drop))); } poly(pts, fill); };
    const top = () => { for (let k = 0; k < n; k++) { const i = camEnd ? k : n - 1 - k, b0 = A(i / n), b1 = A((i + 1) / n); poly([at(b0, -hw, featureHeight(f, b0)), at(b0, hw, featureHeight(f, b0)), at(b1, hw, featureHeight(f, b1)), at(b1, -hw, featureHeight(f, b1))], pool && b0 >= f.ramp - 0.01 && b1 <= L - f.ramp + 0.01 ? POOLWATER[(i0 + i) % 2] : col[(i0 + i) % 2]); }
      if (pool) for (const sd of [-1, 1]) line(at(f.ramp, sd * hw, f.H + 0.03), at(L - f.ramp, sd * hw, f.H + 0.03), 0.1, KICK[0]); };   // the pool's rim
    const endFace = al => { const h = featureHeight(f, al); if (h > 0.02) poly([at(al, -hw, 0), at(al, hw, 0), at(al, hw, h), at(al, -hw, h)], END); };
    if (f.twin) {
      // A double pipe's base: the deck between the two pipes (they are drawn as pipes of their own) and its end.
      const dw = (f.twin.sep - f.twin.pw) / 2 + 0.03;
      for (let k = 0; k < n; k++) { const i = camEnd ? k : n - 1 - k, b0 = A(i / n), b1 = A((i + 1) / n); poly([at(b0, -dw, deckHeight(f, b0)), at(b0, dw, deckHeight(f, b0)), at(b1, dw, deckHeight(f, b1)), at(b1, -dw, deckHeight(f, b1))], KICK[(i0 + i) % 2 + 1]); }
      const de = al => { const h = deckHeight(f, al); if (h > 0.02) poly([at(al, -dw, 0), at(al, dw, 0), at(al, dw, h), at(al, -dw, h)], END); };
      if (camAl > a1 && a1 >= L) de(L); else if (camAl < a0 && a0 <= 0) de(0);
      return;
    }
    if (f.round) {
      // A pipe, as the parks build it (Curtis's reference photos): a rounded crown on straight side walls that run
      // down into the water, with a flat end. The crown is many narrow strips, each shaded by how it faces the
      // light, so it reads as smooth and round (Curtis: "not octagonal").
      const sd = camAc >= 0 ? 1 : -1, NS = 18, th = j => (j / NS - 0.5) * Math.PI;
      const crown = (al, j) => at(al, sd * Math.sin(th(j)) * hw, Math.max(0, featureHeight(f, al) - hw + Math.cos(th(j)) * hw));
      const hex = v => Math.round(v).toString(16).padStart(2, '0'), mix = (a, b, u) => '#' + [0, 1, 2].map(q => hex(a[q] + (b[q] - a[q]) * u)).join('');
      const DARK = [176, 188, 193], MID = [233, 237, 237], LIGHT = [255, 255, 255];   // white (Curtis: "Make pipes white")
      const tone = j => { const b = 0.5 + 0.5 * Math.cos(sd * th(j + 0.5) - 0.5); return b < 0.6 ? mix(DARK, MID, b / 0.6) : mix(MID, LIGHT, (b - 0.6) / 0.4); };   // lit from above and a little to one side
      if (Math.abs(camAc) > hw) wall(sd, hw, hw, sd > 0 ? '#d3dbdd' : '#c4cdd1');
      for (let k = 0; k < n; k++) { const i = camEnd ? k : n - 1 - k, b0 = A(i / n), b1 = A((i + 1) / n);
        const up = cam.z - (featureHeight(f, (b0 + b1) / 2) - hw), out = Math.abs(camAc);                       // only the strips that face the camera
        for (let j = 0; j < NS; j++) { const tm = th(j + 0.5); if (Math.sin(tm) * out + Math.cos(tm) * up > 0) poly([crown(b0, j), crown(b0, j + 1), crown(b1, j + 1), crown(b1, j)], tone(j)); } }
      const cap = al => { if (featureHeight(f, al) > 0.05) poly([at(al, -sd * hw, 0), ...Array.from({ length: NS + 1 }, (q, j) => crown(al, j)), at(al, sd * hw, 0)], END); };
      if (camAl > a1 && a1 >= L) cap(L); else if (camAl < a0 && a0 <= 0) cap(0);
      return;
    }
    top();
    if (camAl > a1 && a1 >= L) endFace(L); else if (camAl < a0 && a0 <= 0) endFace(0);
    if (camAc > hw) wall(1); else if (camAc < -hw) wall(-1);
    if (kick) { const lip = f.spine ? L / 2 : L; line(at(lip, -hw, f.H), at(lip, hw, f.H), 0.06, C.hot); }
    // Rounded coping along both top edges of anything wide enough to have an edge to slide.
    if (ledge || (f.type === 2 && f.W >= 0.45)) for (const sd of [-1, 1]) for (let i = 0; i < m; i++) line(at(L * i / m, sd * hw, featureHeight(f, L * i / m) + 0.01), at(L * (i + 1) / m, sd * hw, featureHeight(f, L * (i + 1) / m) + 0.01), 0.07, '#ffffff');
  }
  // Features further away than the rider go under the rider, nearer ones over.
  function drawFeatures(near) {
    const s = state, depth = (x, y) => (x - cam.x) * cam.fx + (y - cam.y) * cam.fy, mine = depth(s.x, s.y);
    // A feature the rider is over always goes under the rider.
    const over = (f, a0 = 0, a1 = f.L) => { const w = f.W / 2 + 0.6, [al, ac] = inFrame(f, s.x, s.y); return al > a0 - (a0 <= 0 ? 1 : 0.3) && al < a1 + (a1 >= f.L ? 1.5 : 0.3) && Math.abs(ac) < w; };
    // The pool and its ledge are one structure: sorted together, the pool first and the ledge on top of it.
    const hostOf = f => s.features.find(g => g.type === 3 && g.park === f.park), mid = (f, a0 = 0, a1 = f.L) => { const q = P.featAt(f, (a0 + a1) / 2, 0); return depth(q[0], q[1]); };
    // Is this feature between the camera and the rider? A rail is long, so its middle says little: riding beside
    // one, its middle can be nearer the camera while the rider is on the camera's side of it (Curtis: "Sometimes the
    // rails appear over the rider"). Beside a feature, it is in front only when the camera is on its other side.
    // Past its ends, the end nearest the rider decides.
    const front = (f, a0 = 0, a1 = f.L) => { const hw = f.W / 2, [al, ac] = inFrame(f, s.x, s.y), cac = inFrame(f, cam.x, cam.y)[1];
      if (al > a0 - 0.5 && al < a1 + 0.5 && Math.abs(cac) > hw && !f.R) return cac * ac < 0 && Math.abs(ac) > hw;
      const e = Math.max(a0, Math.min(a1, al)), q = P.featAt(f, e, 0); return depth(q[0], q[1]) < mine; };
    const list = [];
    for (const f of s.features) {
      if (f.R) { const k = Math.ceil(f.L / 4); for (let i = 0; i < k; i++) { const a0 = f.L * i / k, a1 = f.L * (i + 1) / k; list.push({ f, a0, a1, d: mid(f, a0, a1), fr: front(f, a0, a1), ov: over(f, a0, a1) }); } continue; }
      if (f.twin || f.pairOf) {   // a double pipe is one structure: far pipe, then the deck, then the near pipe, all on the same side of the rider
        const b = f.twin ? f : s.features.find(g => g.twin && Math.hypot(g.x - f.x, g.y - f.y) < g.twin.sep), nearer = f.twin ? 0 : Math.abs(inFrame(f, cam.x, cam.y)[1]) < Math.abs(inFrame(b, cam.x, cam.y)[1]) ? -0.02 : 0.02;
        list.push({ f, a0: 0, a1: f.L, d: mid(b) + nearer, fr: front(b), ov: over(b) }); continue; }
      const host = hostOf(f), led = f.kind === 'hubba' && host, grp = led || f.type === 3;
      list.push({ f, a0: 0, a1: f.L, d: led ? mid(host) - 0.01 : mid(f), fr: grp ? (led ? mid(host) - 0.01 : mid(f)) < mine : front(f), ov: grp ? s.features.some(g => (g.type === 3 || g.kind === 'hubba') && over(g)) : over(f) });
    }
    for (const o of list.filter(o => o.d > -12 && o.d < 260 && ((o.fr && !o.ov) === near)).sort((a, b) => b.d - a.d)) drawFeature(o.f, o.a0, o.a1);
  }

  // The trail and spray live in water-fx.js, shared with the boat page.
  const waterFx = WaterFX.create({ ctx, cam, proj });
  function drawTrail() { waterFx.draw(state.time); }

  // The board and rider are drawn by rider-view.js, the one board and pose model shared with boat riding.
  const riderView = RiderView.create({ ctx, cam, proj, groundAt: (x, y) => groundAt(x, y), colors: C });
  function drawRider(car) { riderView(state, params, car, { stance }); }

  // ---- Readouts -------------------------------------------------------------------
  const text = (t, x, y, size, color, align, weight) => { ctx.font = `${weight || 600} ${size}px "Barlow Condensed", "Arial Narrow", sans-serif`; ctx.textAlign = align || 'left'; ctx.fillStyle = color; ctx.fillText(t, x, y); };
  function drawHud() {
    const s = state, p = params, small = W < 560, pad = small ? 8 : 14, u = small ? 0.8 : 1, PANEL = 'rgba(8,32,41,.46)';   // small, see-through panels kept to the corners
    // In the Wake game the ride shows a lean HUD (Curtis: "Use game hud theory"): speed and the line at the top left,
    // a small map at the top right under the buttons, and nothing over the rider or the water ahead. The full
    // readouts below are the telemetry, switched on in Settings. Standing alone, this page always shows them.
    const lean = !!(self.WakeHud && !self.WakeHud.telemetry), by = pad, bx = pad, bw = Math.min(W * 0.36, 210), rw = small ? 100 : 124, rx = W - pad - rw;
    const glow = on => { ctx.shadowColor = on ? 'rgba(4,20,26,.6)' : 'transparent'; ctx.shadowBlur = on ? 5 : 0; ctx.shadowOffsetY = on ? 1 : 0; };
    if (lean) {
      const spd = (Math.hypot(s.vx, s.vy) * 3.6 / MPH).toFixed(0), slack = s.slack > 0.02, lw = Math.min(W * 0.26, 170), ly = by + 40 * u, top = p.gripLimit * 1.05;
      glow(true); text(spd, bx, by + 30 * u, 36 * u, C.paper, 'left', 700); const sw = ctx.measureText(spd).width; text('MPH', bx + sw + 5, by + 30 * u, 12 * u, '#d7e4e8');
      glow(false); ctx.fillStyle = 'rgba(6,26,33,.5)'; ctx.fillRect(bx, ly, lw, 7);
      if (!slack) { ctx.fillStyle = tensionColor(s.tension); ctx.fillRect(bx, ly, lw * Math.min(1, s.tension / top), 7); }
      ctx.fillStyle = C.hot; ctx.fillRect(bx + lw * p.gripLimit / top - 1, ly - 2, 2, 11);
      glow(true); text(slack ? 'LINE SLACK' : 'LINE', bx, ly + 20 * u, 11 * u, slack ? '#ffb199' : '#d7e4e8'); glow(false);
    } else {
    ctx.fillStyle = PANEL; ctx.fillRect(bx, by, bw, 76 * u);
    text('Line tension', bx + 8, by + 15 * u, 12 * u, '#c3d6dc');
    text(s.slack > 0.02 ? 'Slack' : Math.round(s.tension) + ' N', bx + 8, by + 42 * u, 26 * u, s.slack > 0.02 ? '#9fb4bd' : tensionColor(s.tension), 'left', 700);
    text(s.slack > 0.02 ? s.slack.toFixed(2) + ' m loose' : '≈ ' + Math.round(s.tension / 9.81) + ' kg', bx + bw - 8, by + 42 * u, 13 * u, '#d7e4e8', 'right');
    const gx = bx + 8, gy = by + 49 * u, gw = bw - 16, gh = 21 * u, top = p.gripLimit * 1.05;
    ctx.fillStyle = 'rgba(255,255,255,.07)'; ctx.fillRect(gx, gy, gw, gh);
    ctx.strokeStyle = C.hot; ctx.lineWidth = 1; ctx.setLineDash([4, 4]); ctx.beginPath(); const ly = gy + gh - gh * p.gripLimit / top; ctx.moveTo(gx, ly); ctx.lineTo(gx + gw, ly); ctx.stroke(); ctx.setLineDash([]);
    ctx.strokeStyle = C.rope; ctx.lineWidth = 1.6; ctx.beginPath();
    for (let i = 0; i < graph.length; i++) { const x = gx + gw * (1 - (s.time - graph[i][0]) / 8), y = gy + gh - gh * Math.min(1, graph[i][1] / top); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); }
    ctx.stroke();
    // Speed, edge, height.
    const rows = [['Speed', (Math.hypot(s.vx, s.vy) * 3.6 / MPH).toFixed(0) + ' mph'], ['Edge', Math.abs(s.edge / DEG).toFixed(0) + '°' + (Math.abs(s.edge) > 0.03 ? (s.edge > 0 ? ' right' : ' left') : '')],
                  ['Drag', Math.round(s.drag) + ' N'], [s.airborne ? 'Height' : 'Out from cable', s.airborne ? Math.max(0, s.zb).toFixed(2) + ' m' : Math.abs(p.circle ? -(s.x - s.px) * Math.sin(s.pa) + (s.y - s.py) * Math.cos(s.pa) : s.y).toFixed(1) + ' m']];
    ctx.fillStyle = PANEL; ctx.fillRect(rx, by, rw, (rows.length * 19 + 7) * u);
    rows.forEach((r, i) => { text(r[0], rx + 8, by + (19 + i * 19) * u, 12 * u, '#c3d6dc'); text(r[1], rx + rw - 8, by + (19 + i * 19) * u, 15 * u, C.paper, 'right', 700); });
    // Gauges from the demo: leg load in body weights, and how far the legs are folded.
    const bwt = p.riderMass * 9.81, gY = by + (rows.length * 19 + 7) * u, legG = Math.max(0, s.legForce) / bwt, fold = Math.max(0, Math.min(1, (0.84 - (s.z - s.zb)) / 0.31));   // 0.85 m standing, 0.53 m crouched
    ctx.fillStyle = PANEL; ctx.fillRect(rx, gY, rw, 46 * u);
    [['Leg load', legG / 6, legG.toFixed(1) + ' g', legG > 5], ['Crouch', fold, input.crouch ? 'loaded' : '', false]].forEach((m, i) => {
      const y = gY + (11 + i * 21) * u;
      text(m[0], rx + 8, y, 11 * u, '#c3d6dc'); text(m[2], rx + rw - 8, y, 11 * u, C.paper, 'right');
      ctx.fillStyle = 'rgba(255,255,255,.1)'; ctx.fillRect(rx + 8, y + 3 * u, rw - 16, 4 * u);
      ctx.fillStyle = m[3] ? '#ff8a5c' : C.rope; ctx.fillRect(rx + 8, y + 3 * u, (rw - 16) * Math.max(0, Math.min(1, m[1])), 6 * u);
    });
    // Top view: carrier, rope and rider, so the angle out from the cable is readable.
    // Full screen on a phone the thumb pads lie over the bottom corners, so the top view moves up beside the readouts.
    }
    const full = thumbs.full, mw = lean ? (small ? 64 : 88) : small ? 74 : full ? 92 : 104, mx = lean ? W - pad - mw : full ? rx - 8 - mw : W - pad - mw, my = lean ? 60 : full ? by : H - pad - mw, sc = mw / 44;
    ctx.fillStyle = lean ? 'rgba(8,32,41,.34)' : PANEL; ctx.fillRect(mx, my, mw, mw);
    const ox = mx + mw / 2, oy = my + 14;
    ctx.strokeStyle = 'rgba(255,255,255,.35)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(ox, my + 4); ctx.lineTo(ox, my + mw - 4); ctx.stroke();
    if (p.circle && corners.length) {
      // The whole loop from above, start straight at the bottom running left to right.
      let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
      for (const c of corners) { x0 = Math.min(x0, c.x); x1 = Math.max(x1, c.x); y0 = Math.min(y0, c.y); y1 = Math.max(y1, c.y); }
      const k2 = (mw - 34) / Math.max(x1 - x0, y1 - y0), X = x => mx + mw / 2 + (x - (x0 + x1) / 2) * k2, Y = y => my + mw / 2 + 4 + (y - (y0 + y1) / 2) * k2;
      ctx.strokeStyle = 'rgba(255,255,255,.4)'; ctx.lineWidth = 1; ctx.beginPath();
      corners.forEach((c, i) => i ? ctx.lineTo(X(c.x), Y(c.y)) : ctx.moveTo(X(c.x), Y(c.y))); ctx.closePath(); ctx.stroke();
      ctx.fillStyle = C.rope; for (const c of corners) ctx.fillRect(X(c.x) - 2, Y(c.y) - 2, 4, 4);
      for (const f of s.features) { ctx.fillStyle = f.type === 1 ? '#f4f1e6' : '#c9c6b8'; ctx.fillRect(X(f.x) - 1.5, Y(f.y) - 1.5, 3, 3); }
      ctx.strokeStyle = tensionColor(s.tension); ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(X(s.cx), Y(s.cy)); ctx.lineTo(X(s.x), Y(s.y)); ctx.stroke();
      ctx.fillStyle = C.paper; ctx.fillRect(X(s.cx) - 2.5, Y(s.cy) - 2.5, 5, 5);
      ctx.fillStyle = C.hot; ctx.beginPath(); ctx.arc(X(s.x), Y(s.y), 3, 0, 7); ctx.fill();
      if (!lean) text('Lap map', mx + 6, my + 13 * u, 11 * u, '#a9c4cc', 'left', 500);
    } else if (p.twoTower) {
      // Whole lake: tower A at the bottom, tower B at the top, so the next turn can be timed.
      const ta = s.endA - p.endMargin, tb = s.endB + p.endMargin, k2 = (mw - 30) / (tb - ta), Y = x => my + mw - 16 - (x - ta) * k2;
      ctx.fillStyle = C.rope; for (const tx of [ta, tb]) ctx.fillRect(ox - 4, Y(tx) - 1.5, 8, 3);
      for (const f of s.features) { if (f.twin) continue; ctx.strokeStyle = f.type === 1 ? '#f4f1e6' : f.round ? '#ffffff' : '#c9c6b8'; ctx.lineWidth = f.R ? 2 : f.pairOf ? 2 : 4; ctx.beginPath(); const k = f.R ? 16 : 1; for (let i = 0; i <= k; i++) { const q = P.featAt(f, f.L * i / k, 0), px = ox + q[1] * k2, py = Y(q[0]) + (k === 1 && Math.abs(f.L) * k2 < 3 ? (i ? 1.5 : -1.5) : 0); i ? ctx.lineTo(px, py) : ctx.moveTo(px, py); } ctx.stroke(); }
      const cxp = ox + s.cy * k2, cyp = Y(s.cx), rxp = ox + s.y * k2, ryp = Y(s.x);
      ctx.strokeStyle = tensionColor(s.tension); ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(cxp, cyp); ctx.lineTo(rxp, ryp); ctx.stroke();
      ctx.fillStyle = C.paper; ctx.fillRect(cxp - 2.5, cyp - 2.5, 5, 5);
      ctx.fillStyle = C.hot; ctx.beginPath(); ctx.arc(rxp, ryp, 3, 0, 7); ctx.fill();
      if (!lean) text('Tower to tower', mx + 5, my + 11 * u, 10 * u, '#c3d6dc', 'left', 500);
    } else {
    const px = ox + (s.y - s.cy) * sc, py = oy + (s.cx - s.x) * sc;
    ctx.strokeStyle = tensionColor(s.tension); ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(ox + s.cy * sc, oy); ctx.lineTo(px, py); ctx.stroke();
    ctx.fillStyle = C.paper; ctx.fillRect(ox + s.cy * sc - 3, oy - 3, 6, 6);
    ctx.save(); ctx.translate(px, py); ctx.rotate(s.yaw); ctx.fillStyle = C.hot; ctx.fillRect(-2.5, -7, 5, 14); ctx.restore();
    if (!lean) text('Top view', mx + 6, my + mw - 7, 11 * u, '#a9c4cc', 'left', 500);
    }
    // Messages.
    if (s.fallen) { text(s.fallen, W / 2, H * 0.4, 34 * u, C.paper, 'center', 700); text(thumbs.on ? 'Tap Restart' : 'Press R or Restart', W / 2, H * 0.4 + 26 * u, 16 * u, '#d7e4e8', 'center'); }
    if (s.onFeature === 2 && !s.fallen && Math.abs(Math.sin(s.spin)) <= 0.6) {   // balance: hips over the rail. Not in a boardslide: there is no balancing there (Curtis, 2026-12-25), his weight sits on the foot over the rail
      const bw = small ? W - mw - 3 * pad - 16 : Math.max(160, Math.min(300, W * 0.4)), bx = small ? pad + 8 : W / 2 - bw / 2, by = H - pad - 12 * u, rw2 = (state.features[s.rfi] || state.features[0]).W, half = rw2 / 2 + p.railMargin;
      const fh = P.featHeading(state.features[s.rfi] || state.features[0], s.x, s.y), flip = Math.cos(fh) * Math.cos(cam.yaw) + Math.sin(fh) * Math.sin(cam.yaw) < 0 ? -1 : 1;
      ctx.fillStyle = PANEL; ctx.fillRect(bx - 8, by - 24 * u, bw + 16, 24 * u + 18);
      text(small ? 'Hips over the rail' : 'Balance: keep your hips over the rail', bx + bw / 2, by - 7 * u, 13 * u, C.paper, 'center');
      ctx.fillStyle = '#eeeee8'; ctx.fillRect(bx + bw / 2 - bw * rw2 / half / 4, by, bw * rw2 / half / 2, 8);
      ctx.fillStyle = C.hot; ctx.fillRect(bx + bw / 2 + Math.max(-1, Math.min(1, flip * s.railOff / half)) * bw / 2 - 3, by - 3, 6, 14);
    }
    if (paused && !lean) text('Paused', W / 2, H * 0.3, 30 * u, C.paper, 'center', 700);
    // Action notices sit on the bottom left edge (Curtis), out of the rider's way: what to do now in rope yellow,
    // and under it what just happened. Long results break into lines so they stay beside the top view.
    const notes = [];
    if (input.crouch && !s.airborne && !s.fallen) notes.push(['Loaded. Let go to pop', C.rope]);
    else if (p.circle && !s.fallen && !paused) {
      const tip = s.turnClock < 1.6 && s.turns ? 'Follow it round' : s.toCorner < 45 ? 'Corner ahead. Edge to the outside' : '';
      if (tip) notes.push([tip, C.rope]);
    }
    else if (p.twoTower && !s.fallen && !paused) {
      const toEnd = s.dir > 0 ? s.endB - s.cx : s.cx - s.endA;
      const tip = s.turnClock < 2.2 && s.turns ? 'Carve back around' : toEnd < 14 ? 'Carve back around' : toEnd < 50 ? 'Tower ahead. Edge out wide' : '';
      if (tip) notes.push([tip, C.rope]);
    }
    {
      // Small stacked toasts (Curtis): each result adds one and never wipes the one before.
      const room = full ? Math.max(180, W * 0.36) : W - mw - 3 * pad - 16, F = '"Barlow Condensed", "Arial Narrow", sans-serif';
      const rows = notes.map(n => ({ a: n[0], b: '', col: n[1], al: 1, fs: (lean ? 15 : 14) * u }));
      // Lean: the trick's name reads first, with its height, time and spin; the take-off and landing loads are telemetry.
      const brief = b => lean ? b.split(' · ').filter(t => !/^(take-off|landing|line peaked)/.test(t)).join(' · ') : b;
      for (let q = toasts.length - 1; q >= 0; q--) { const o = toasts[q]; rows.push({ a: o.a, b: brief(o.b), col: C.paper, al: Math.min(1, (o.life - o.t) / 0.15, o.t), fs: (lean ? (q === toasts.length - 1 ? 17 : 13.5) : 11.5) * u }); }   // newest first, older ones under it
      const lift = small && s.onFeature === 2 && !s.fallen ? 24 * u + 24 : 0;   // on a phone the balance bar has the corner while on a rail
      let y = lean ? by + 70 * u : full ? by + 76 * u + 6 : H - pad - lift;   // full screen: under the line tension panel, clear of the left thumb
      for (const r of rows) {
        const h = r.fs * 1.5; ctx.font = `600 ${r.fs}px ${F}`; const wa = ctx.measureText(r.a).width;
        ctx.font = `500 ${r.fs * 0.9}px ${F}`; let sub = r.b; while (sub && wa + 8 + ctx.measureText(sub).width > room) sub = sub.includes(' · ') ? sub.slice(0, sub.lastIndexOf(' · ')) : '';
        const w = wa + (sub ? 8 + ctx.measureText(sub).width : 0) + 14, top = full ? y : y - h;
        ctx.globalAlpha = Math.max(0, r.al); if (lean) glow(true); else { ctx.fillStyle = PANEL; ctx.fillRect(pad, top, w, h); }
        const tx = lean ? pad : pad + 7;
        text(r.a, tx, top + h * 0.72, r.fs, r.col, 'left', lean ? 700 : 600); if (sub) { ctx.globalAlpha = Math.max(0, r.al) * (lean ? 0.85 : 0.7); text(sub, tx + wa + 8, top + h * 0.72, r.fs * 0.9, r.col); }
        ctx.globalAlpha = 1; glow(false); y += (full ? 1 : -1) * (h + 3);
      }
    }
  }

  // ---- Effects driven by the state ------------------------------------------------
  // The slam: when the engine reports the fallen rider hitting the water or a feature (state.rag.bangs), the player
  // gets it too. The camera jolts, the game freezes for an instant, water goes up, and a phone that can buzz buzzes.
  let shake = 0, hitStop = 0, bangSeen = 0, bangDone = true;
  function slam(dt) {
    const R = state.rag; shake *= Math.exp(-dt * 7);
    if (!R) { bangSeen = 0; bangDone = true; return; }
    if (R.bangs !== bangSeen) { bangSeen = R.bangs; bangDone = false; }
    if (R.t - R.bangT < 0.15) shake = Math.max(shake, 0.35 + 0.65 * R.bang);   // the hit builds over a few frames
    if (!bangDone && R.t - R.bangT >= 0.04) {
      bangDone = true; const b = R.bang;
      shake = Math.max(shake, 0.35 + 0.65 * b); if (b > 0.3) hitStop = 0.03 + 0.07 * b;
      if (navigator.vibrate) try { navigator.vibrate(Math.round(25 + 150 * b)); } catch (e) {}
      const wl = state.wl || 0, n = Math.round(50 + 200 * b);
      if (R.bz < wl + 0.6) waterFx.burst(R.bx, R.by, wl, state.vx, state.vy, b);
    }
  }
  function effects(dt) {
    const s = state, wl = s.wl || 0, wet = s.zb < wl;      // wl: the water level here, above 0 in a raised pool
    waterFx.step(s, dt);
    graph.push([s.time, s.tension]); while (graph.length && s.time - graph[0][0] > 8) graph.shift();
    if (s.jumps > shownJumps && s.landClock > 0.45) {
      shownJumps = s.jumps; const j = s.last;
      const trick = j.name || '';   // the proper name, built in the engine from stance, edge, spin way and invert
      const spun = j.spin ? ` · ${Math.abs(j.spin)}° ${j.spin > 0 ? 'right' : 'left'}${j.passes ? (j.passes > 1 ? `, ${j.passes} handle passes` : ', handle pass') : ''}` : '';
{ const lastT = toasts[toasts.length - 1];
        if (trick || j.height > 0.3 || !lastT || lastT.life - lastT.t > 2.5) addToast(trick || 'Air', `${j.height.toFixed(2)} m · ${j.time.toFixed(2)} s${spun} · take-off ${Math.round(j.load)} N · landing ${j.impact.toFixed(1)} × body weight`, 5.5); }
      if (j.height > 0.3 || j.spin) note(`<b>${trick ? trick + ', ' : ''}${j.from === 1 ? (trick ? 'spine' : 'Spine') : j.from === 2 ? (trick ? 'off the rail' : 'Off the rail') : (trick ? 'ollie' : 'Ollie')} ${j.height.toFixed(1)} m</b>, ${j.time.toFixed(1)} s in the air, ${j.spin ? Math.abs(j.spin) + '° ' + (j.spin > 0 ? 'right' : 'left') + (j.passes ? (j.passes > 1 ? ' with ' + j.passes + ' handle passes' : ' with a handle pass') : '') : 'no spin'}. Landing ${j.impact.toFixed(1)} g.`);
    }
    if (s.turns > shownTurns && s.turnClock > 4 && !s.fallen) {
      shownTurns = s.turns;
      addToast(params.circle ? `Corner ${s.turns}` : `Turn ${s.turns}`, `line peaked at ${Math.round(s.turnPeak)} N`, 4);
    }
    if (s.slides > shownSlides) { shownSlides = s.slides; const how = (s.lastEdge > 0.5 ? 'on the edge, ' : '') + (s.lastTurn > 60 ? s.lastName.toLowerCase() : s.lastPress > 0.5 ? (s.lastLow > 0.5 ? 'low ' : 'tall ') + s.lastName.toLowerCase() + (s.lastTweak > 0.9 ? ', poked right out' : s.lastTweak < 0.5 ? ', light' : '') : s.lastTurn > 25 ? `board turned ${Math.round(s.lastTurn)}°` : s.lastName.toLowerCase());
      const what = { box: 'Box', rail: 'Rail', long: 'Long rail', skinny: 'Skinny rail', battleship: 'Battleship rail', hubba: 'Hubba ledge', arch: 'Arch rail', pipe: 'Pipe', rainbow: 'Rainbow pipe', double: 'Double pipe' }[s.lastKind] || 'Rail';
      addToast(`${what} slide ${s.lastSlide.toFixed(1)} m`, how, 4.5); note(`<b>${what} ${s.lastSlide.toFixed(1)} m</b>, ${how}.`); }
    if ((s.passes || 0) > shownPasses) { shownPasses = s.passes; if (!s.airborne) note(`<b>Handle pass</b> ${s.onFeature === 2 ? 'on the rail' : 'on the water'}.`); } else if ((s.passes || 0) < shownPasses) shownPasses = s.passes || 0;
    if (s.pressing && !s.onFeature) { manualFor += dt; manualNose = (s.pokeB < 0) === ((s.leadEnd || 1) > 0); manualPeak = Math.max(manualPeak, Math.abs(s.pokeB)); } else { if (manualFor > 1) note(`<b>${manualNose ? 'Nose press' : 'Manual'}</b> on the water held for ${manualFor.toFixed(1)} s${manualPeak > 0.9 ? ', poked right out' : ''}.`); manualFor = 0; manualPeak = 0; }
    if (s.surface180s > shownSurf) { shownSurf = s.surface180s; note(`<b>Surface 180</b>, now riding ${s.half % 2 ? 'switch' : 'regular'}.`); }
    if (s.fallen && !shownFall) { shownFall = true; note('Fell. ' + s.fallen + '.', 'bail'); }
    if (!s.fallen) shownFall = false;
    for (const o of toasts) o.t -= dt; toasts = toasts.filter(o => o.t > 0);
  }

  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min(0.05, (now - last) / 1000 || 0); last = now;
    if (!W) fit(); if (!W) return;
    if (!paused) {
      if (hitStop > 0) hitStop -= dt; else acc += dt;      // a hard slam freezes the game for an instant
      // On a rail or box, pushing forward is a nose press, not a handle pull.
      readPad(); sync();
      while (acc >= P.STEP) { P.step(state, input, params, P.STEP); acc -= P.STEP; }
      effects(dt); slam(dt);
      if (state.fallen && state.fallTime > 3.5) reset();
    }
    aim(dt);
    if (shake > 0.01) { const k = shake * shake; cam.x += (Math.random() - 0.5) * 0.5 * k; cam.y += (Math.random() - 0.5) * 0.5 * k; cam.z += (Math.random() - 0.5) * 0.6 * k; }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.lineCap = 'round';
    const car = drawWorld(); drawFeatures(false); drawTrail(); drawRider(car); drawFeatures(true);
    // Full screen on a phone the view runs under the camera cutout and home bar; the readouts step in clear of them.
    const sf = thumbs.full && thumbs.safe, W0 = W, H0 = H;
    if (sf) { ctx.save(); ctx.translate(sf.l, sf.t); W -= sf.l + sf.r; H -= sf.t + sf.b; }
    try { drawHud(); } finally { if (sf) { ctx.restore(); W = W0; H = H0; } }
  }
  window.__cable = { get state() { return state; }, input, params, reset, held, sync, setView: v => { view = v; } };
  show(); showType(); reset(); fit(); aim(1);
  document.fonts?.ready.then(() => 0);
  requestAnimationFrame(frame);
}
