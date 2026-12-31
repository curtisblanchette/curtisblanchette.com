/* game.js: drawing, input and sliders. The physics is the shared engine (physics.js); wake-core.js adds the boat and wake. */
{
const C = WakeCore, { MPH, FT, LB, D2R, clamp, lerp } = C;
const cv = document.getElementById('view'), g = cv.getContext('2d');
const $ = id => document.getElementById(id);
const KEY = 'boat-wake-v2';
// Only what the sliders set is remembered. Every other value always comes from wake-core.js.
const KEEP = ['boardRockerType', 'boat', 'boatSpeed', 'ropeLength', 'ballast', 'wakeScale', 'wakeSpread', 'lipSharpness', 'edgeGrip', 'ropeEA', 'dupPeak'];

/* slider id -> param, with unit conversion */
const S = {
  speed:   { get: p => p.boatSpeed / MPH, set: (p, v) => p.boatSpeed = v * MPH, show: v => `${v.toFixed(1)} mph (${(v * 1.609).toFixed(0)} km/h)` },
  rope:    { get: p => p.ropeLength / FT, set: (p, v) => p.ropeLength = v * FT, show: v => `${v.toFixed(0)} ft (${(v * FT).toFixed(1)} m)`, reset: true },
  ballast: { get: p => p.ballast / LB, set: (p, v) => p.ballast = v * LB, show: v => `${Math.round(v).toLocaleString('en-US')} lb (${Math.round(v * LB).toLocaleString('en-US')} kg)` },
  wsize:   { get: p => p.wakeScale, set: (p, v) => p.wakeScale = v, show: v => `${Math.round(v * 100)}%` },
  wspread: { get: p => p.wakeSpread, set: (p, v) => p.wakeSpread = v, show: v => `${Math.round(v * 100)}%` },
  lip:     { get: p => p.lipSharpness, set: (p, v) => p.lipSharpness = v, show: v => `${Math.round(v * 100)}%` },
  dpeak:   { get: p => p.dupPeak, set: (p, v) => p.dupPeak = v, show: v => v ? `${Math.round(v * 100)}%` : 'off, plain sum of the waves' },
  bite:    { get: p => p.edgeGrip, set: (p, v) => p.edgeGrip = v, show: v => `${Math.round(v * 100)}%` },
  ea:      { get: p => p.ropeEA / 1000, set: (p, v) => p.ropeEA = v * 1000, show: (v, p) => `${(1000 / (v * 1000 / p.ropeLength) * 100).toFixed(0)} cm per 1,000 N` },
};
let saved = {};
try { saved = JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) {}
const hot = self.claude && self.claude.hot;
if (hot && hot.data && hot.data.p) saved = hot.data.p;
const kept = {}; for (const k of KEEP) if (saved && saved[k] !== undefined) kept[k] = saved[k];
if (kept.ropeEA === 120000) delete kept.ropeEA;   // the old default line, which stretched more than a real one: a saved copy of it gives way to the new default
/* The one rider (rider-settings.js): the same sliders and the same saved values as on the cable page. They go to the
   shared engine as they are (p.engine); the rider's weight is the boat core's own riderMass. */
const rider = RiderSettings.read(C.engine.DEFAULTS); let stance = RiderSettings.stance();
const riderEngine = () => { const o = { stance }; for (const k of RiderSettings.keys) if (k !== 'riderMass') o[k] = rider[k]; return o; };
kept.riderMass = rider.riderMass; kept.engine = riderEngine();
const sim = new C.Sim(kept);
const p = sim.p;
if (!C.BOATS[p.boat]) p.boat = 'g23';
sim.reset();

function tunables() { const o = {}; for (const k of KEEP) o[k] = p[k]; return o; }
function save() { try { localStorage.setItem(KEY, JSON.stringify(tunables())); } catch (e) {} }
if (hot && hot.snapshot) hot.snapshot(() => ({ p: tunables() }));

function syncUI() {
  $('boat').value = p.boat; $('rocker').value = String(p.boardRockerType ? 1 : 0);
  $('ballast').max = Math.round(C.BOATS[p.boat].maxBallast / LB / 50) * 50;
  p.ballast = Math.min(p.ballast, C.BOATS[p.boat].maxBallast);
  for (const id in S) { const v = S[id].get(p); $(id).value = v; $('o-' + id).textContent = S[id].show(+$(id).value, p); }
  for (const r of RiderSettings.ROWS) { $('p-' + r[0]).value = rider[r[0]]; $('o-' + r[0]).textContent = RiderSettings.shown(r, rider[r[0]]); }
  $('stance').textContent = stance > 0 ? 'Stance: regular' : 'Stance: goofy';
}
$('rider-tune').innerHTML = '<legend>Rider</legend>' + RiderSettings.ROWS.map(RiderSettings.rowHtml).join('');
const applyRider = () => { p.riderMass = rider.riderMass; p.engine = riderEngine(); sim.retune(); RiderSettings.write(rider); };
$('rider-tune').addEventListener('input', e => { const k = e.target.id.slice(2); if (!(k in rider)) return; rider[k] = +e.target.value; applyRider(); syncUI(); });
$('stance').addEventListener('click', e => { stance = -stance; RiderSettings.setStance(stance); applyRider(); syncUI(); e.currentTarget.blur(); });
for (const id in S) $(id).addEventListener('input', () => {
  S[id].set(p, +$(id).value); $('o-' + id).textContent = S[id].show(+$(id).value, p);
  if (id === 'rope') $('o-ea').textContent = S.ea.show(+$('ea').value, p);
  if (S[id].reset) restart(); else sim.retune();
  save();
});
$('boat').addEventListener('change', () => { p.boat = $('boat').value; syncUI(); restart(); save(); });
$('rocker').addEventListener('change', () => { p.boardRockerType = +$('rocker').value; syncUI(); restart(); save(); });   // boat boards come with either rocker line
$('defaults').addEventListener('click', () => { for (const k of KEEP) p[k] = C.DEFAULTS[k]; for (const k of RiderSettings.keys) rider[k] = C.engine.DEFAULTS[k]; applyRider(); syncUI(); restart(); save(); });

/* input */
const keys = {}; let pilot = null, slow = false, banner = null, best = null, toasts = [];
const MAP = { ArrowLeft: 'L', a: 'L', A: 'L', ArrowRight: 'R', d: 'R', D: 'R', ' ': 'P', w: 'N', W: 'N', ArrowUp: 'N', s: 'T', S: 'T', ArrowDown: 'T', q: 'SL', Q: 'SL', e: 'SR', E: 'SR', z: 'FB', Z: 'FB', x: 'FF', X: 'FF', i: 'GU', I: 'GU', k: 'GD', K: 'GD', j: 'GL', J: 'GL', l: 'GR', L: 'GR' };
let graph = [];   // line tension over the last eight seconds, for the HUD
function restart() { sim.reset(); pilot = null; banner = null; toasts = []; acc = 0; fx.reset(); shake = 0; hitStop = 0; graph = []; }
cv.addEventListener('keydown', e => {
  if (e.key === 'r' || e.key === 'R') { restart(); return; }
  if (e.key === 'u' || e.key === 'U') { doubleUp(); return; }
  const k = MAP[e.key]; if (!k) return;
  e.preventDefault(); keys[k] = true; pilot = null;
});
addEventListener('keyup', e => { const k = MAP[e.key]; if (k) keys[k] = false; });
addEventListener('blur', () => { for (const k in keys) keys[k] = false; });
/* thumb pads for phones: sideways is an analog edge, up and down shift weight to the nose or tail */
const pad = TouchPad.mount({ stage: $('stage'), up: 'Weight to nose', down: 'Weight to tail', spin: true, onTouch: () => pilot = null, buttons: [{ label: 'Restart', tap: () => restart() }, { label: 'Double up', tap: () => doubleUp() }] });   // full screen on a phone held sideways: Restart sits at the top of the view
$('reset').addEventListener('click', () => { restart(); cv.focus(); });
/* Double up: the driver turns, U-turns and comes back across the boat's own wake. The physics is in wake-core.js. */
function doubleUp() { pilot = null; sim.doubleUp(); }
$('dup').addEventListener('click', () => { doubleUp(); cv.focus(); });
$('slow').addEventListener('click', () => { slow = !slow; $('slow').textContent = 'Slow motion: ' + (slow ? 'on' : 'off'); });
cv.addEventListener('pointerdown', () => cv.focus());
/* The drawing buffer takes the shape of the view, so it can fill a phone screen held sideways. 1280 wide at least, as it always was. */
function fit() {
  const w = cv.clientWidth, h = cv.clientHeight; if (!w || !h) return;
  const bw = Math.round(Math.max(1280, w * Math.min(2, devicePixelRatio || 1))), bh = Math.round(bw * h / w);
  if (cv.width !== bw || cv.height !== bh) { cv.width = bw; cv.height = bh; }
}
new ResizeObserver(fit).observe(cv); fit();
const ctl = {}, gpad = {}; let ctlAt = -1e9;
function readInput(dt) {
  if (pilot) { const i = pilot.input(sim, dt); if (pilot.phase === 'done') pilot = null; return i; }
  // What the controls mean is the shared engine's business (CablePhysics.controls): the same keys, thumb pad and
  // game controller as on the cable page, read the same way.
  const now = performance.now(); if (now - ctlAt < 4) return ctl; ctlAt = now;   // read once a frame, not once a physics step
  return CablePhysics.controls(ctl, { left: keys.L, right: keys.R, crouch: keys.P, back: keys.T, fwd: keys.N, spinL: keys.SL, spinR: keys.SR, flipF: keys.FF, flipB: keys.FB, grabU: keys.GU, grabD: keys.GD, grabL: keys.GL, grabR: keys.GR },
    [{ x: pad.x, y: pad.ya || 0, yd: pad.y, crouch: pad.hold, spin: pad.spin, flip: pad.flip, gx: pad.gx, gy: pad.gy }, CablePhysics.readGamepad(gpad)]);
}

/* loop: fixed physics step, drawing whenever the browser is ready */
let last = 0, acc = 0, fallT = 0;
/* The slam: when the engine reports the fallen rider hitting the water (sim.s.rag.bangs), the player gets it too.
   The camera jolts, the game freezes for an instant, water goes up, and a phone that can buzz buzzes. */
let shake = 0, hitStop = 0, bangSeen = 0, bangDone = true;
function slam(dt) {
  const R = sim.s.rag; shake *= Math.exp(-dt * 7);
  fx.step(sim.s, dt);   // the board's trail and spray, the same code as the cable page (water-fx.js)
  if (!R) { bangSeen = 0; bangDone = true; return; }
  if (R.bangs !== bangSeen) { bangSeen = R.bangs; bangDone = false; }
    if (R.t - R.bangT < 0.15) shake = Math.max(shake, 0.35 + 0.65 * R.bang);   // the hit builds over a few frames
  if (!bangDone && R.t - R.bangT >= 0.04) {
    bangDone = true; const b = R.bang;
    shake = Math.max(shake, 0.35 + 0.65 * b); if (b > 0.3) hitStop = 0.03 + 0.07 * b;
    if (navigator.vibrate) try { navigator.vibrate(Math.round(25 + 150 * b)); } catch (e) {}
    const wl = sim.s.wl || 0, n = Math.round(50 + 200 * b);
    fx.burst(R.bx, R.by, wl, sim.s.vx, sim.s.vy, b);
  }
}
let paused = false; self.BoatGame = { pause(v) { paused = !!v; if (paused) for (const k in keys) keys[k] = false; }, restart: () => restart() };
function frame(now) {
  requestAnimationFrame(frame);
  const el = paused ? 0 : Math.min(0.05, (now - last) / 1000 || 0); last = now;   // paused by the game's menu (the Wake shell)
  if (hitStop > 0) hitStop -= el; else acc += el * (slow ? 0.25 : 1);   // a hard slam freezes the game for an instant
  while (acc >= C.STEP) { sim.step(readInput(C.STEP)); acc -= C.STEP; }
  graph.push([sim.s.time, sim.s.tension]); while (graph.length && sim.s.time - graph[0][0] > 8) graph.shift();
  for (const e of sim.events.splice(0)) {
    if (e.type === 'land' && e.jump.airtime > 0.35) {
      // Small stacked toasts (Curtis): a landing adds one and never wipes the one before, so the bounce on the flat
      // after a wake trick does not lose the trick. A nameless hop right after a landing is that bounce: not announced.
      const j = e.jump, last = toasts[toasts.length - 1];
      if (j.name || j.kind !== 'air' || !last || now - last.t > 2500) {
        let a = j.kind === 'wake to wake' ? 'Wake to wake' : j.kind === 'came up short' ? 'Came up short' : 'Air';
        if (j.doubleUp) a = 'Double up' + (j.kind === 'air' ? '' : ', ' + a.toLowerCase());
        if (j.name) a = (j.doubleUp ? 'Double up ' : '') + (j.kind === 'air' ? j.name : j.name + (j.kind === 'wake to wake' ? ', wake to wake' : ', came up short'));   // the proper name, built in the shared engine
        let b = `${ft(j.top)} high · ${j.airtime.toFixed(2)} s · ${ft(j.distance)} across`;
        if (j.passes) b += ` · ${j.passes} handle pass${j.passes > 1 ? 'es' : ''}`;
        if (j.asked && !j.spin && j.taut < 0.3) b += ' · line too slack to pull a spin';
        toasts.push({ a, b, t: now }); if (toasts.length > 4) toasts.shift();
      }
      if (e.jump.kind === 'wake to wake' && (!best || e.jump.top > best.top)) best = e.jump;
    }
    if (e.type === 'fall') { banner = { why: e.why, t: now }; fallT = now; }
  }
  if (sim.fallen && sim.s.fallTime > 3.5) restart();   // long enough to watch the fall play out, the same as on the cable page
  slam(el * (slow ? 0.25 : 1)); draw(now); readouts();
}

window.__boat = { get sim() { return sim; }, restart, get fx() { return fx; } };   // for scripted checks, like window.__cable

/* camera and projection. World: X forward, Y right, Z up, metres. */
const cam = { x: 0, y: 0, ly: 0, dup: 0, air: 0, z: 3, f: [1, 0, 0], r: [0, 1, 0], u: [0, 0, 1], F: 900, wide: 0 };
const WIDE_FROM = 0.2, WIDE_FULL = 0.55, WIDE_ZOOM = 0.16;   // sideways reach as a share of rope length where the zoom starts and tops out, and how much closer it gets
function aim() {
  const r = sim.rider, W = cv.width, H = cv.height, tow = sim.towPoint(), c = Math.cos(sim.yaw), sn = Math.sin(sim.yaw);
  // How far out to the side of the tow point the rider is, 0 behind the boat to 1 well outside the wake (Curtis:
  // "camera follow and zoom slight in when wide from the tow point"). Eased, so a quick cut does not pump the view.
  const wq = Math.min(1, Math.max(0, (Math.abs(r.ly) / p.ropeLength - WIDE_FROM) / (WIDE_FULL - WIDE_FROM)));
  cam.wide += (wq * wq * (3 - 2 * wq) - cam.wide) * 0.04;
  const wide = cam.wide;
  // The camera sits behind the rider in the boat's frame (l metres ahead of the tow point, y to its right), so when
  // the boat turns the view turns with it and left and right on the stick stay left and right on the screen.
  cam.ly += (r.ly * (0.8 + 0.17 * wide) - cam.ly) * 0.12;
  const jx = (Math.random() - 0.5) * 0.5 * shake * shake, jy = (Math.random() - 0.5) * 0.5 * shake * shake, jz = (Math.random() - 0.5) * 0.6 * shake * shake;   // the slam's jolt: this frame only
  // Double up (Curtis: "Help the rider see the upcoming rollers by changing the camera angle slightly"): as the boat
  // comes out of the U-turn the camera lifts and looks further ahead, so the rollers lying across the course show as
  // bands on the water beyond the boat. It settles back once they have gone by.
  // Then it comes back down as the first roller of a set nears the rider (Curtis: "move the camera back down to a
  // lower angle to help timing the rider as he rides over the rollers"): down by the time it is a second away, and
  // it stays down until that set has passed under the board.
  const pl = sim.plan; let look = pl && !sim.fallen && (pl.state === 'rollers' || (pl.phase === 2 && pl.left < 1.3)) ? 1 : 0;
  if (look && pl.r) { const ro = pl.r; look = 0; for (let k = 0; k < ro.d.length; k += ro.n) { if (ro.t[k + ro.n - 1] < -0.4) continue; look = Math.max(0, Math.min(1, (ro.t[k] - 1) / 1.6)); break; } }
  cam.dup += (look - cam.dup) * (look < cam.dup ? 0.05 : 0.025); const du = cam.dup * cam.dup * (3 - 2 * cam.dup);
  const cl = r.lx - 9 - 4 * du + jx, tl = r.lx + 16 + 8 * du, ty = r.ly * (0.3 + 0.5 * wide) + jy * 6; let tz = 0.6;
  // A big air (Curtis: "Rider needs to remain in frame for double up jumps. He's jumping out of sight"): above the
  // height of an ordinary wake jump the camera pulls back, rises a little and looks up with the rider.
  const hi = Math.max(0, sim.s.z - 3.0); cam.air += (hi - cam.air) * (hi > cam.air ? 0.2 : 0.08); const ar = cam.air;
  cam.x = tow.x + (cl - 1.1 * ar) * c - cam.ly * sn; cam.y = tow.y + (cl - 1.1 * ar) * sn + cam.ly * c; cam.z = 3.1 + 3.3 * du + 0.45 * ar + jz;
  const tx = tow.x + tl * c - ty * sn, tyw = tow.y + tl * sn + ty * c; tz += 1.4 * ar;
  let fx = tx - cam.x, fy = tyw - cam.y, fz = tz - cam.z; const n = Math.hypot(fx, fy, fz); fx /= n; fy /= n; fz /= n;
  const rl = Math.hypot(fx, fy), rx = -fy / rl, ry = fx / rl;
  cam.f = [fx, fy, fz]; cam.r = [rx, ry, 0]; cam.u = [-fz * ry, fz * rx, fx * ry - fy * rx];
  cam.F = W * 0.72 * (1 + WIDE_ZOOM * wide); cam.cx = W / 2; cam.cy = H * 0.42;
}
function P(x, y, z) {
  const dx = x - cam.x, dy = y - cam.y, dz = z - cam.z;
  const d = dx * cam.f[0] + dy * cam.f[1] + dz * cam.f[2]; if (d < 0.3) return null;
  return [cam.cx + cam.F * (dx * cam.r[0] + dy * cam.r[1]) / d, cam.cy - cam.F * (dx * cam.u[0] + dy * cam.u[1] + dz * cam.u[2]) / d, d];
}
function poly(pts, fill, stroke, w) {
  if (pts.some(q => !q)) return;
  g.beginPath(); g.moveTo(pts[0][0], pts[0][1]); for (let i = 1; i < pts.length; i++) g.lineTo(pts[i][0], pts[i][1]); g.closePath();
  if (fill) { g.fillStyle = fill; g.fill(); } if (stroke) { g.strokeStyle = stroke; g.lineWidth = w || 1; g.stroke(); }
}
function seg(a, b, col, w) { if (!a || !b) return; g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.strokeStyle = col; g.lineWidth = w; g.lineCap = 'round'; g.stroke(); }

/* water: a grid fixed to the lake, so it streams past and shows speed. The boat can turn, so the rows run along
 * whichever lake axis the camera is looking down, far rows first, and each row is centred on the line of sight.
 * Heights come from sim.sample: every wave near that spot of the lake added up. */
const DX = 0.75, DY = 0.6, HALF = 16.8, FAR = 76, WS = { wl: 0, foam: 0 };
const grid = { ax: 0, dir: 1, dR: DX, dC: DY, tan: 0, half: 28, hx: 1, hy: 0, camA: 0, lineA: null, lineB: null };
function newLine() { return { j0: 0, n: 0, z: new Float64Array(160), fm: new Float64Array(160), px: new Float64Array(160), py: new Float64Array(160), pd: new Float64Array(160) }; }
grid.lineA = newLine(); grid.lineB = newLine();
function gridAim() {
  const hl = Math.hypot(cam.f[0], cam.f[1]) || 1, hx = cam.f[0] / hl, hy = cam.f[1] / hl, G = grid;
  G.hx = hx; G.hy = hy; G.ax = Math.abs(hx) >= Math.abs(hy) ? 0 : 1;
  const fr = G.ax ? hy : hx, fc = G.ax ? hx : hy;
  G.dir = fr < 0 ? -1 : 1; G.dR = G.ax ? DY : DX; G.dC = G.ax ? DX : DY;
  G.tan = fc / Math.abs(fr); G.half = Math.min(70, Math.ceil(HALF / Math.abs(fr) / G.dC)); G.cdir = fc < 0 ? -1 : 1;
  G.camA = G.dir * (G.ax ? cam.y : cam.x); G.camC = G.ax ? cam.x : cam.y; G.far = G.camA + FAR * (1 + 0.6 * cam.dup) * Math.abs(fr);
}
const rowOf = (x, y) => grid.dir * (grid.ax ? y : x);   // how far along the row axis a point of the lake is: bigger is further from the camera
/* one line of grid corners at row coordinate A: heights, foam and screen points */
function gridLine(Ln, A) {
  const G = grid, cc = G.camC + (A - G.camA) * G.tan, j0 = Math.round(cc / G.dC) - G.half, n = 2 * G.half + 2, r = G.dir * A;
  Ln.j0 = j0; Ln.n = n;
  for (let q = 0; q < n; q++) {
    const cv_ = (j0 + q) * G.dC, x = G.ax ? cv_ : r, y = G.ax ? r : cv_;
    sim.sample(x, y, WS); Ln.z[q] = WS.wl; Ln.fm[q] = WS.foam;
    const pt = P(x, y, WS.wl); if (pt) { Ln.px[q] = pt[0]; Ln.py[q] = pt[1]; Ln.pd[q] = pt[2]; } else Ln.pd[q] = -1;
  }
}
/* draws the rows of cells from index mFrom down to mTo (a cell m lies between row coordinates m dR and (m + 1) dR) */
function waterRows(mFrom, mTo) {
  const G = grid; let A = G.lineA, B = G.lineB;
  if (mFrom < mTo) return;
  gridLine(A, (mFrom + 1) * G.dR);
  for (let m = mFrom; m >= mTo; m--) {
    gridLine(B, m * G.dR);
    const lo = Math.max(A.j0, B.j0), hi = Math.min(A.j0 + A.n, B.j0 + B.n) - 1, kL = G.dir > 0 ? m : -m - 1;
    for (let t = 0; t < hi - lo; t++) {
      const j = G.cdir > 0 ? hi - 1 - t : lo + t, a = j - A.j0, b = j - B.j0;   // far side of the row first
      if (A.pd[a] < 0 || A.pd[a + 1] < 0 || B.pd[b] < 0 || B.pd[b + 1] < 0) continue;
      const z00 = A.z[a], z01 = A.z[a + 1], z10 = B.z[b], z11 = B.z[b + 1];
      // slopes along the row axis and across it, turned into the camera's own forward and right, so a wave's face reads
      // the same whichever way the boat is heading
      const sr = (z00 - z10 + z01 - z11) / (2 * G.dR) * G.dir, sc = (z01 - z00 + z11 - z10) / (2 * G.dC);
      const gxw = G.ax ? sc : sr, gyw = G.ax ? sr : sc, sx = gxw * G.hx + gyw * G.hy, sy = -gxw * G.hy + gyw * G.hx;
      const lit = clamp(0.45 + 0.8 * sx - 0.6 * sy + 0.45 * (z00 + z11), 0, 1.2); // light from the right, low
      const foam = (A.fm[a] + A.fm[a + 1] + B.fm[b] + B.fm[b + 1]) / 4, chk = ((kL + j) & 1) ? 0.022 : 0;
      const far = clamp((A.pd[a] - 12) / (45 + 45 * cam.dup), 0, 1);   // the haze stands further off while the camera is up looking for rollers
      let R = lerp(12, 70, lit) , Gc = lerp(62, 150, lit), Bc = lerp(74, 165, lit);
      R = lerp(R, 236, foam * 0.85) + chk * 255; Gc = lerp(Gc, 246, foam * 0.85) + chk * 255; Bc = lerp(Bc, 248, foam * 0.85) + chk * 255;
      R = lerp(R, 150, far * 0.7); Gc = lerp(Gc, 196, far * 0.7); Bc = lerp(Bc, 206, far * 0.7);
      const col = `rgb(${R | 0},${Gc | 0},${Bc | 0})`;
      g.beginPath(); g.moveTo(A.px[a], A.py[a]); g.lineTo(A.px[a + 1], A.py[a + 1]); g.lineTo(B.px[b + 1], B.py[b + 1]); g.lineTo(B.px[b], B.py[b]); g.closePath();
      g.fillStyle = col; g.fill(); g.strokeStyle = col; g.lineWidth = 1; g.stroke();
    }
    const sw = A; A = B; B = sw;
  }
}
/* a point of the boat: l metres ahead of the tow point, y to the right, z up */
function BP(l, y, z) { const c = Math.cos(sim.yaw), sn = Math.sin(sim.yaw); return P(sim.boat.x + l * c - y * sn, sim.boat.y + l * sn + y * c, z); }
function drawBoat() {
  const b = C.BOATS[p.boat], tow = sim.towPoint(), x1 = -p.towToTransom, x0 = x1 + b.length, hw = b.beam / 2;
  const sink = p.towHeight - tow.z, top = 0.85 - sink, wl = -0.25;
  const hull = '#e9eef0', dark = '#16323a', acc = '#ff6a2b';
  poly([BP(x0, -hw * 0.5, top), BP(x0, hw * 0.5, top), BP(x1, hw, top), BP(x1, -hw, top)], '#cfd9dc');
  poly([BP(x1, -hw, top), BP(x0, -hw * 0.5, top), BP(x0, -hw * 0.5, wl), BP(x1, -hw, wl)], hull);
  poly([BP(x1, hw, top), BP(x0, hw * 0.5, top), BP(x0, hw * 0.5, wl), BP(x1, hw, wl)], hull);
  poly([BP(x1, -hw, top), BP(x1, hw, top), BP(x1, hw * 0.92, wl), BP(x1, -hw * 0.92, wl)], dark);
  poly([BP(x1 - 0.6, -hw * 0.8, 0.05), BP(x1 - 0.6, hw * 0.8, 0.05), BP(x1, hw * 0.8, 0.05), BP(x1, -hw * 0.8, 0.05)], '#8a6b4a');
  const wx = x1 + b.length * 0.55;
  poly([BP(wx, -hw * 0.85, top), BP(wx, hw * 0.85, top), BP(wx - 0.4, hw * 0.8, top + 0.55), BP(wx - 0.4, -hw * 0.8, top + 0.55)], 'rgba(30,60,70,.75)');
  const tb = 0.7;
  for (const sgn of [-1, 1]) seg(BP(tb, sgn * hw * 0.95, top), BP(0, sgn * hw * 0.8, tow.z), dark, 5), seg(BP(-1.2, sgn * hw * 0.95, top), BP(0, sgn * hw * 0.8, tow.z), dark, 4);
  seg(BP(0, -hw * 0.8, tow.z), BP(0, hw * 0.8, tow.z), dark, 6);
  const t = BP(0, 0, tow.z); if (t) { g.fillStyle = acc; g.beginPath(); g.arc(t[0], t[1], 4, 0, 7); g.fill(); }
}
/* The board and rider are drawn by rider-view.js: the one board and pose model shared with cable riding. */
const riderCam = { get x() { return cam.x; }, get y() { return cam.y; }, get z() { return cam.z; }, get f() { return cam.F; }, get fx() { return cam.f[0]; }, get fy() { return cam.f[1]; }, get fz() { return cam.f[2]; } };
const riderView = RiderView.create({ ctx: g, cam: riderCam, proj: P, groundAt: (x, y) => sim.surface(x, y) });
/* Water trail and spray: water-fx.js, shared with cable riding. The trail is drawn on the wake as it is now. */
const fx = WaterFX.create({ ctx: g, cam: riderCam, proj: P, levelAt: (x, y) => sim.surface(x, y) });
function drawRider() {
  const tow = sim.towPoint();
  riderView(sim.s, sim.ep, [tow.x, tow.y, tow.z], { stance });
}

/* heads up display: the cable page's HUD, panel for panel (Curtis: "Make the huds match, mirror cable"). Same places,
 * sizes, colours and type as drawHud in cable-riding/game.js; change the two together. Boat only: the Boat speed row,
 * the wake lines on the top view and the wake cross-section beside it. Sizes are in screen pixels. */
const HC = { rope: '#ffd23f', hot: '#ff5a36', paper: '#f4f8f7' }, DEG = Math.PI / 180;
const tensionColor = t => { const k = Math.min(1, t / sim.ep.gripLimit); return k < 0.03 ? '#9fb4bd' : k < 0.5 ? HC.rope : k < 0.8 ? '#ff9a3c' : HC.hot; };
function text(s, x, y, size, col, align, w) { g.font = `${w || 600} ${size}px "Barlow Condensed", "Arial Narrow", sans-serif`; g.textAlign = align || 'left'; g.fillStyle = col || HC.paper; g.fillText(s, x, y); }
const ft = m => (m / FT).toFixed(1) + ' ft';
function hud(now) {
  // Full screen on a phone the view runs under the camera cutout and home bar; the readouts step in clear of them.
  const big = cv.width / Math.max(1, cv.clientWidth), sf = pad.full && pad.safe || { l: 0, r: 0, t: 0, b: 0 }, W = cv.width / big - sf.l - sf.r, H = cv.height / big - sf.t - sf.b;
  g.save(); g.scale(big, big); g.translate(sf.l, sf.t);
  const s = sim.s, ep = sim.ep, o = sim.out, small = W < 560, hp = small ? 8 : 14, u = small ? 0.8 : 1, PANEL = 'rgba(8,32,41,.46)', full = pad.full;
  const loading = sim.onWater && !sim.fallen && (keys.P || pad.hold || (pilot && sim.rider.legRest < p.legStand - 0.05));
  // In the Wake game the ride shows a lean HUD, the same one as on cable: speed and the line at the top left, a small
  // top view at the top right under the buttons. The full readouts are the telemetry, switched on in Settings.
  const lean = !!(self.WakeHud && !self.WakeHud.telemetry), bw = Math.min(W * 0.36, 210), bx = hp, by = hp, slack = s.slack > 0.02, rw = small ? 100 : 124, rx = W - hp - rw;
  const glow = on => { g.shadowColor = on ? 'rgba(4,20,26,.6)' : 'transparent'; g.shadowBlur = on ? 5 * big : 0; g.shadowOffsetY = on ? big : 0; };
  if (lean) {
    const spd = (Math.hypot(s.vx, s.vy) / MPH).toFixed(0), lw = Math.min(W * 0.26, 170), ly = by + 40 * u, top = ep.gripLimit * 1.05;
    glow(true); text(spd, bx, by + 30 * u, 36 * u, HC.paper, 'left', 700); const sw = g.measureText(spd).width; text('MPH', bx + sw + 5, by + 30 * u, 12 * u, '#d7e4e8');
    glow(false); g.fillStyle = 'rgba(6,26,33,.5)'; g.fillRect(bx, ly, lw, 7);
    if (!slack) { g.fillStyle = tensionColor(s.tension); g.fillRect(bx, ly, lw * Math.min(1, s.tension / top), 7); }
    g.fillStyle = HC.hot; g.fillRect(bx + lw * ep.gripLimit / top - 1, ly - 2, 2, 11);
    glow(true); text(slack ? 'LINE SLACK' : 'LINE', bx, ly + 20 * u, 11 * u, slack ? '#ffb199' : '#d7e4e8'); glow(false);
  } else {
  g.fillStyle = PANEL; g.fillRect(bx, by, bw, 76 * u);
  text('Line tension', bx + 8, by + 15 * u, 12 * u, '#c3d6dc');
  text(slack ? 'Slack' : Math.round(s.tension) + ' N', bx + 8, by + 42 * u, 26 * u, slack ? '#9fb4bd' : tensionColor(s.tension), 'left', 700);
  text(slack ? s.slack.toFixed(2) + ' m loose' : '≈ ' + Math.round(s.tension / 9.81) + ' kg', bx + bw - 8, by + 42 * u, 13 * u, '#d7e4e8', 'right');
  const gx = bx + 8, gy = by + 49 * u, gw = bw - 16, gh = 21 * u, top = ep.gripLimit * 1.05;
  g.fillStyle = 'rgba(255,255,255,.07)'; g.fillRect(gx, gy, gw, gh);
  g.strokeStyle = HC.hot; g.lineWidth = 1; g.setLineDash([4, 4]); g.beginPath(); const ly = gy + gh - gh * ep.gripLimit / top; g.moveTo(gx, ly); g.lineTo(gx + gw, ly); g.stroke(); g.setLineDash([]);
  g.strokeStyle = HC.rope; g.lineWidth = 1.6; g.lineCap = 'round'; g.beginPath();
  for (let i = 0; i < graph.length; i++) { const x = gx + gw * (1 - (s.time - graph[i][0]) / 8), y = gy + gh - gh * Math.min(1, graph[i][1] / top); i ? g.lineTo(x, y) : g.moveTo(x, y); }
  g.stroke();
  // Speed, edge, drag, and how far out or how high.
  const rows = [['Speed', (Math.hypot(s.vx, s.vy) / MPH).toFixed(0) + ' mph'], ['Boat', (sim.boat.v / MPH).toFixed(0) + ' mph'],
                ['Edge', Math.abs(s.edge / DEG).toFixed(0) + '°' + (Math.abs(s.edge) > 0.03 ? (s.edge > 0 ? ' right' : ' left') : '')],
                ['Drag', Math.round(s.drag) + ' N'], [s.airborne ? 'Height' : 'Out from boat', s.airborne ? Math.max(0, s.zb).toFixed(2) + ' m' : Math.abs(sim.rider.ly).toFixed(1) + ' m']];
  g.fillStyle = PANEL; g.fillRect(rx, by, rw, (rows.length * 19 + 7) * u);
  rows.forEach((r, i) => { text(r[0], rx + 8, by + (19 + i * 19) * u, 12 * u, '#c3d6dc'); text(r[1], rx + rw - 8, by + (19 + i * 19) * u, 15 * u, HC.paper, 'right', 700); });
  // Gauges: leg load in body weights, and how far the legs are folded.
  const bwt = ep.riderMass * 9.81, gY = by + (rows.length * 19 + 7) * u, legG = Math.max(0, s.legForce) / bwt, fold = Math.max(0, Math.min(1, (0.84 - (s.z - s.zb)) / 0.31));
  g.fillStyle = PANEL; g.fillRect(rx, gY, rw, 46 * u);
  [['Leg load', legG / 6, legG.toFixed(1) + ' g', legG > 5], ['Crouch', fold, loading ? 'loaded' : '', false]].forEach((m, i) => {
    const y = gY + (11 + i * 21) * u;
    text(m[0], rx + 8, y, 11 * u, '#c3d6dc'); text(m[2], rx + rw - 8, y, 11 * u, HC.paper, 'right');
    g.fillStyle = 'rgba(255,255,255,.1)'; g.fillRect(rx + 8, y + 3 * u, rw - 16, 4 * u);
    g.fillStyle = m[3] ? '#ff8a5c' : HC.rope; g.fillRect(rx + 8, y + 3 * u, (rw - 16) * Math.max(0, Math.min(1, m[1])), 6 * u);
  });
  // Top view: tow point, rope and rider, with the two wake crests running back from the boat.
  // Full screen on a phone the thumb pads lie over the bottom corners, so the top view moves up beside the readouts.
  }
  const mw = lean ? (small ? 64 : 88) : small ? 74 : full ? 92 : 104, mx = lean ? W - hp - mw : full ? rx - 8 - mw : W - hp - mw, my = lean ? 60 : full ? by : H - hp - mw, sc = mw / 44;
  g.fillStyle = lean ? 'rgba(8,32,41,.34)' : PANEL; g.fillRect(mx, my, mw, mw);
  const ox = mx + mw / 2, oy = my + 14;
  g.strokeStyle = 'rgba(255,255,255,.35)'; g.lineWidth = 1; g.beginPath(); g.moveTo(ox, my + 4); g.lineTo(ox, my + mw - 4); g.stroke();
  g.save(); g.beginPath(); g.rect(mx, my, mw, mw); g.clip();
  g.strokeStyle = 'rgba(214,236,238,.45)'; g.lineWidth = 1;
  // The wake's crests lie along the boat's track, wherever it has been: after a turn the old ones show up here as the rollers.
  { const tr = sim.track, Lh = tr.len, LO = {};
    for (const side of [-1, 1]) { g.beginPath(); let pen = false;
      for (let i = tr.n - 1; i >= 0; i -= 2) {
        const d = Lh - tr.L[i] - p.towToTransom, yc = side * sim.wake.crestY(d); sim.local(tr.X[i] - tr.HY[i] * yc, tr.Y[i] + tr.HX[i] * yc, LO);
        const xx = ox + LO.y * sc, yy = oy + (LO.s + p.towToTransom) * sc, inside = Math.abs(LO.y) < 40 && LO.s > -20 && LO.s < 60;
        if (inside) { pen ? g.lineTo(xx, yy) : g.moveTo(xx, yy); } pen = inside;
      } g.stroke(); } }
  const mpx = ox + sim.rider.ly * sc, mpy = oy - sim.rider.lx * sc;
  g.strokeStyle = tensionColor(s.tension); g.lineWidth = 1.5; g.beginPath(); g.moveTo(ox, oy); g.lineTo(mpx, mpy); g.stroke();
  g.fillStyle = HC.paper; g.fillRect(ox - 3, oy - 3, 6, 6);
  g.save(); g.translate(mpx, mpy); g.rotate(s.yaw - sim.yaw); g.fillStyle = HC.hot; g.fillRect(-2.5, -7, 5, 14); g.restore();
  g.restore();
  if (!lean) text('Top view', mx + 6, my + mw - 7, 11 * u, '#a9c4cc', 'left', 500);
  // Boat only: a cross-section of the wake where the rider is, in the same panel style, beside the top view.
  const cw = !small && !lean && (!full || !pad.on && W > 900) ? Math.min(190, W * 0.22) : 0;
  if (cw) {
    const chh = 62, cx0 = mx - 8 - cw, cy0 = H - hp - chh, sb = o.s || 20, span = 11, mid = cy0 + 42, k = cw / (2 * span), vz = k * 1.6;
    g.fillStyle = PANEL; g.fillRect(cx0, cy0, cw, chh);
    g.beginPath(); g.moveTo(cx0, cy0 + chh);
    const WP = {}; for (let i = 0; i <= 80; i++) { const yy = -span + i / 80 * 2 * span; sim.world(sb, yy, WP); g.lineTo(cx0 + i / 80 * cw, mid - sim.surface(WP.x, WP.y) * vz); }   // the water as it is on a line across the boat's course at the rider: a roller crossing shows here
    g.lineTo(cx0 + cw, cy0 + chh); g.closePath(); g.fillStyle = 'rgba(47,127,149,.7)'; g.fill();
    const wx = cx0 + cw / 2 + clamp(sim.rider.ly, -span, span) * k, wz = Math.max(cy0 + 20, mid - s.zb * vz), leg = Math.max(0, s.z - s.zb) * vz;
    g.save(); g.translate(wx, wz); g.rotate(s.edge * 0.9); g.fillStyle = HC.hot; g.fillRect(-6, -2.5, 12, 2.5); g.fillStyle = HC.paper; g.fillRect(-1, -2.5 - leg, 2, leg); g.restore();
    text(`Wake ${ft(2 * o.crestY)} wide · ${ft(sim.wake.height(sb))} tall`, cx0 + 6, cy0 + 13, 11, '#a9c4cc', 'left', 500);
  }
  // Messages. A fall goes mid screen, as on cable.
  if (sim.fallen) { text(String(sim.fallen), W / 2, H * 0.4, 34 * u, HC.paper, 'center', 700); text(pad.on ? 'Tap Restart' : 'Press R or Restart', W / 2, H * 0.4 + 26 * u, 16 * u, '#d7e4e8', 'center'); }
  // Action notices sit on the bottom left edge (Curtis), out of the rider's way: what to do now in rope yellow,
  // and under it what just happened. Long results break into lines so they stay beside the panels on the right.
  const notes = [];
  if (loading) notes.push(['Loaded. Let go to pop', HC.rope]);
  else if (pilot) notes.push(['Demo riding', HC.rope]);
  if (sim.plan && !sim.fallen) {
    // Double up: what the boat is doing, then how long until each of the old wake's two rollers reaches the rider.
    const pl = sim.plan, ro = pl.r, way = pl.side < 0 ? 'left' : 'right';
    if (pl.state === 'turn' && !(ro && pl.left < 0.5)) notes.push([pl.phase < 2 || pl.left > 1.3 ? `Double up: boat turning ${way}` : `Double up: boat coming back round to cross its wake`, HC.rope]);
    else if (ro) {
      // Which roller is next, counted within its set of three, and the cue riders use: start the edge as the boat hits the second roller.
      let k = 0; while (k < ro.d.length && ro.t[k] <= 0.05) k++;
      if (k >= ro.d.length) notes.push(['Double up: rollers gone by', HC.rope]);
      else {
        const set = k < ro.n ? 0 : 1, num = k - set * ro.n + 1, second = set * ro.n + 1, boatOn = ro.d[second] - ro.lx;   // how far the boat still is from the second roller of this set
        const cue = k <= second && boatOn < 0 && boatOn > -14 ? 'Boat is on roller 2. Edge in' : `Roller ${num} of ${ro.n} in ${ro.t[k].toFixed(1)} s`;
        notes.push([`Double up${set ? ', far set' : ''}: ${cue}`, HC.rope]);
      }
    }
  }
  else if (sim.t < 6 && !sim.fallen) notes.push([pad.on ? 'Edge out with your left thumb' : lean ? 'Edge out with A or D' : 'Click here, then edge out with A or D', HC.rope]);
  while (toasts.length && now - toasts[0].t > 5500) toasts.shift();
  {
    const room = full ? Math.max(180, W * 0.36) : W - mw - (cw ? cw + 8 : 0) - 3 * hp - 16, F = '"Barlow Condensed", "Arial Narrow", sans-serif';
    const rows = notes.map(n => ({ a: n[0], b: '', col: n[1], al: 1, fs: (lean ? 15 : 14) * u }));
    for (let q = toasts.length - 1; q >= 0; q--) { const o = toasts[q], age = (now - o.t) / 1000; rows.push({ a: o.a, b: o.b, col: HC.paper, al: Math.min(1, age / 0.15, 5.5 - age), fs: (lean ? (q === toasts.length - 1 ? 17 : 13.5) : 11.5) * u }); }   // newest first, older ones under it
    let y = lean ? by + 70 * u : full ? by + 76 * u + 6 : H - hp;   // full screen: under the line tension panel, clear of the left thumb; otherwise up from the bottom left corner
    for (const r of rows) {
      const h = r.fs * 1.5; g.font = `600 ${r.fs}px ${F}`; const wa = g.measureText(r.a).width;
      g.font = `500 ${r.fs * 0.9}px ${F}`; let sub = r.b; while (sub && wa + 8 + g.measureText(sub).width > room) sub = sub.includes(' · ') ? sub.slice(0, sub.lastIndexOf(' · ')) : '';
      const w = wa + (sub ? 8 + g.measureText(sub).width : 0) + 14, top = full ? y : y - h;
      g.globalAlpha = Math.max(0, r.al); if (lean) glow(true); else { g.fillStyle = PANEL; g.fillRect(hp, top, w, h); }
      const tx = lean ? hp : hp + 7;
      text(r.a, tx, top + h * 0.72, r.fs, r.col, 'left', lean ? 700 : 600); if (sub) { g.globalAlpha = Math.max(0, r.al) * (lean ? 0.85 : 0.7); text(sub, tx + wa + 8, top + h * 0.72, r.fs * 0.9, r.col); }
      g.globalAlpha = 1; glow(false); y += (full ? 1 : -1) * (h + 3);
    }
  }
  g.restore();
}
function draw(now) {
  aim(); gridAim();
  const W = cv.width, H = cv.height, G = grid, hz = P(cam.x + 4000 * G.hx, cam.y + 4000 * G.hy, 0), hy = hz ? hz[1] : H * 0.3;
  const sky = g.createLinearGradient(0, 0, 0, hy); sky.addColorStop(0, '#7fb4c4'); sky.addColorStop(1, '#d6e8ec');
  g.fillStyle = sky; g.fillRect(0, 0, W, hy + 1);
  // The far shore: its outline belongs to the compass bearing, so it slides across as the boat turns.
  const bear = Math.atan2(G.hy, G.hx);
  g.fillStyle = '#35666b'; g.beginPath(); g.moveTo(0, hy + 1);
  for (let i = 0; i <= 80; i++) { const sx = i / 80 * W, b = bear + Math.atan((sx - cam.cx) / cam.F); g.lineTo(sx, hy - 8 - 10 * Math.abs(Math.sin(b * 56) * Math.cos(b * 20))); }
  g.lineTo(W, hy + 1); g.fill();
  g.fillStyle = '#96c4ce'; g.fillRect(0, hy, W, H - hy);
  // Far water first, then the boat and the rider each go in after the water behind them, whichever is further away first.
  const r = sim.rider, b = C.BOATS[p.boat], c = Math.cos(sim.yaw), sn = Math.sin(sim.yaw);
  let rear = 1e9;
  for (const l of [-p.towToTransom, b.length - p.towToTransom]) for (const y of [-b.beam / 2, b.beam / 2]) rear = Math.min(rear, rowOf(sim.boat.x + l * c - y * sn, sim.boat.y + l * sn + y * c));
  const things = [{ a: rear + 0.8, draw: drawBoat }, { a: rowOf(r.x, r.y) + 0.4, draw: drawRider }].sort((u, v) => v.a - u.a);
  let m = Math.floor(G.far / G.dR); const end = Math.floor((G.camA + 1) / G.dR);
  for (const th of things) { const to = Math.max(end, Math.floor(th.a / G.dR)); waterRows(m, to); m = to - 1; th.draw(); }
  waterRows(m, end);
  fx.draw(sim.s.time);   // the trail lies on the water in front of the camera, so it goes on after the nearest water
  hud(now);
}
let lastRead = 0;
function readouts() {
  const now = performance.now(); if (now - lastRead < 250) return; lastRead = now;
  const o = sim.out, w = sim.wake, s = o.s || 20, b = C.BOATS[p.boat];
  const rows = [
    ['Wake height at the rider', `${ft(w.height(s))} (${w.height(s).toFixed(2)} m)`],
    ['Wake width at the rider', `${ft(2 * w.crestY(s))} (${(2 * w.crestY(s)).toFixed(1)} m)`],
    ['Boat with ballast and crew', `${Math.round(w.mass / LB).toLocaleString('en-US')} lb`],
    ['Hardest pull this run', `${Math.round(sim.peakTension)} N`],
    ['Best wake to wake', best ? `${ft(best.top)} high, ${best.airtime.toFixed(2)} s` : 'none yet'],
  ];
  $('now').innerHTML = rows.map(r => `<dt>${r[0]}</dt><dd>${r[1]}</dd>`).join('');
}
syncUI();
self.__sim = sim; // for poking at the run from the browser console
requestAnimationFrame(frame);
}
