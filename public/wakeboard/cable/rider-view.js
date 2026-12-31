/* rider-view.js: the one board and rider drawing for both game modes (cable and boat).
 *
 * The board's shape (rocker, waist, tips, press flex) and the rider's rig (fixed bone lengths, knees and elbows
 * solved, poses eased between frames, presses, handle passes, the handle and rope) are drawn here from the
 * shared physics engine's state. Each page supplies its own camera and canvas:
 *
 *   const drawRider = RiderView.create({ ctx, cam, proj, groundAt, colors });
 *   drawRider(state, params, car, { stance });
 *
 * A fall is drawn from the engine's ragdoll (state.rag). While riding, each frame's joints are left on state.pose so
 * the ragdoll starts from the pose the rider was in.
 *
 * cam needs x, y, z, f (focal length in px), fx, fy, fz (forward). proj(x, y, z) gives [screen x, screen y, depth]
 * or null behind the camera. groundAt(x, y) is the height of whatever is under a point, for the board's shadow.
 * car is the point the rope runs to: the cable carrier or the boat's tow point.
 */
(function (root) {
  'use strict';
  const COLORS = { ink: '#082029', rope: '#ffd23f', hot: '#ff5a36', body: '#f1ebdd', skin: '#c9977a', legs: '#e9a3b4', head: '#16191b', board: '#f4f4f0', boardTip: '#e2e0d6', vest: '#1f4e5f', boot: '#22303a', shorts: '#2c3e50', shirt: '#e8e2d2', helmet: '#d8d4c8', hair: '#3a2a20' };
  function create(env) {
  const ctx = env.ctx, cam = env.cam, proj = env.proj, groundAt = env.groundAt || (() => 0), C = Object.assign({}, COLORS, env.colors || {});
  const rig = {};                                                        // the rider's eased pose, kept between frames
  let state, params, stance = 1;
  const tensionColor = t => { const k = Math.min(1, t / params.gripLimit); return k < 0.03 ? '#9fb4bd' : k < 0.5 ? C.rope : k < 0.8 ? '#ff9a3c' : C.hot; };
  const add = (a, b, k) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], len = v => Math.hypot(v[0], v[1], v[2]), unit = v => { const n = len(v) || 1; return [v[0] / n, v[1] / n, v[2] / n]; };
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], mix = (a, b, k) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  // A flip or a raley turns the whole rider and board about a point. xf, when set, is that turn; every point drawn
  // goes through it. The rope's far end, the carrier and the shadow's ground height do not.
  let xf = null;
  const tx = a => xf ? xf(a, 1) : a, rv = v => xf ? xf(v, 0) : v;
  const turn = (axis, ang, piv, inner) => {
    const c = Math.cos(ang), sn = Math.sin(ang), [kx, ky, kz] = axis;
    return (a, pt) => {
      if (inner) a = inner(a, pt);
      const x = pt ? a[0] - piv[0] : a[0], y = pt ? a[1] - piv[1] : a[1], z = pt ? a[2] - piv[2] : a[2], d = (kx * x + ky * y + kz * z) * (1 - c);
      const r = [x * c + (ky * z - kz * y) * sn + kx * d, y * c + (kz * x - kx * z) * sn + ky * d, z * c + (kx * y - ky * x) * sn + kz * d];
      return pt ? [r[0] + piv[0], r[1] + piv[1], r[2] + piv[2]] : r;
    };
  };
  // The same turn, but by an angle that depends on how high up the body the point is (heights above z0, as he stands):
  // the body bends as it turns. Directions (the board's) turn with the feet.
  const bend = (axis, piv, z0, steps, inner) => {
    const at = h => { if (h <= steps[0][0]) return steps[0][1]; for (let i = 1; i < steps.length; i++) if (h <= steps[i][0]) { const u = (h - steps[i - 1][0]) / (steps[i][0] - steps[i - 1][0]); return steps[i - 1][1] + (steps[i][1] - steps[i - 1][1]) * u; } return steps[steps.length - 1][1]; };
    return (a, pt) => turn(axis, at(pt ? a[2] - z0 : 0), piv, inner)(a, pt);
  };
  const pj = a => { a = tx(a); return proj(a[0], a[1], a[2]); };
  const line = (a, b, width, color) => {
    a = tx(a); b = tx(b);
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
    ctx.beginPath();
    for (let i = 0; i < pts.length; i++) { const p = pj(pts[i]); if (!p) return; i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]); }
    ctx.closePath(); ctx.fillStyle = fill; ctx.fill();
  };

  const mix3 = (a, b, k) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
  // ---- The rider's body: solid shapes, not lines -----------------------------------------
  // Every part is a small mesh: a tube with its own width and depth at each end (so a torso is wide across the
  // shoulders and thinner front to back, a thigh tapers to the knee, a boot is long and flat), or a ball. Each
  // face is lit by one light from above and to the side, faces turned away from the camera are dropped, and
  // everything is drawn far to near. The standing rig and the fallen rider are built from the same joints.
  // There are no markers: which way the rider faces reads from the shape.
  const LIGHT = (() => { const v = [-0.4, -0.5, 0.77], n = Math.hypot(v[0], v[1], v[2]); return [v[0] / n, v[1] / n, v[2] / n]; })();
  const shades = {};
  const shade = (hex, k) => {
    const key = hex + (k * 24 | 0); if (shades[key]) return shades[key];
    const n = parseInt(hex.slice(1), 16), f = v => Math.max(0, Math.min(255, Math.round(v * k)));
    return shades[key] = `rgb(${f(n >> 16)},${f(n >> 8 & 255)},${f(n & 255)})`;
  };
  const perp = (d, hint) => {                                             // the direction nearest hint that is square to d
    let k = dot(hint, d), v = [hint[0] - d[0] * k, hint[1] - d[1] * k, hint[2] - d[2] * k];
    if (len(v) < 1e-3) { const h2 = Math.abs(d[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0]; k = dot(h2, d); v = [h2[0] - d[0] * k, h2[1] - d[1] * k, h2[2] - d[2] * k]; }
    return unit(v);
  };
  // A tube from A to B. ra and rb are [half width, half depth] at each end; ua and ub say which way "width" runs
  // at each end, so the tube can twist (hips to shoulders). cap: 1 closes A, 2 closes B, 3 both.
  const tube = (items, A, B, ua, ra, rb, color, cap, ub, n) => {
    const d = unit(sub(B, A)), u1 = perp(d, ua), v1 = cross(d, u1), u2 = perp(d, ub || ua), v2 = cross(d, u2), N = n || 8, pa = [], pb = [];
    for (let i = 0; i < N; i++) {
      const a = i / N * 2 * Math.PI, c = Math.cos(a), sn = Math.sin(a);
      pa.push([A[0] + u1[0] * c * ra[0] + v1[0] * sn * ra[1], A[1] + u1[1] * c * ra[0] + v1[1] * sn * ra[1], A[2] + u1[2] * c * ra[0] + v1[2] * sn * ra[1]]);
      pb.push([B[0] + u2[0] * c * rb[0] + v2[0] * sn * rb[1], B[1] + u2[1] * c * rb[0] + v2[1] * sn * rb[1], B[2] + u2[2] * c * rb[0] + v2[2] * sn * rb[1]]);
    }
    const mid = mix3(A, B, 0.5);
    for (let i = 0; i < N; i++) {
      const k = (i + 1) % N, pts = [pa[i], pa[k], pb[k], pb[i]], c = [(pts[0][0] + pts[1][0] + pts[2][0] + pts[3][0]) / 4, (pts[0][1] + pts[1][1] + pts[2][1] + pts[3][1]) / 4, (pts[0][2] + pts[1][2] + pts[2][2] + pts[3][2]) / 4];
      let nn = cross(sub(pts[1], pts[0]), sub(pts[3], pts[0])); if (len(nn) < 1e-9) nn = cross(sub(pts[2], pts[1]), sub(pts[3], pts[1]));
      nn = unit(nn); if (dot(nn, sub(c, mid)) < 0) nn = [-nn[0], -nn[1], -nn[2]];
      items.push({ pts, c, n: nn, color });
    }
    if (cap & 1) items.push({ pts: pa, c: A, n: [-d[0], -d[1], -d[2]], color });
    if (cap & 2) items.push({ pts: pb, c: B, n: d, color });
  };
  const orb = (items, c, r, color) => items.push({ ball: r, c, color });
  // Sizes in metres, for a rider about 1.8 m tall.
  function buildBody(J, lid) {
    const it = [], spine = unit(sub(J.sho, J.seat)), SL = len(sub(J.sho, J.seat)), hipD = unit(sub(J.hpA, J.hpB)), shD = unit(sub(J.shA, J.shB));
    const at = t => add(J.seat, spine, t), acr = k => mix3(hipD, shD, k);
    // Trunk, hips to shoulders: wide and shallow, twisting from the hip line to the shoulder line.
    tube(it, at(-0.07), at(0.06), acr(0), [0.165, 0.105], [0.155, 0.1], C.shorts, 1, acr(0.15), 10);                       // pelvis, in the shorts
    tube(it, at(0.06), at(0.16), acr(0.15), [0.155, 0.1], [0.142, 0.092], C.shirt, 0, acr(0.35), 10);                      // waist
    tube(it, at(0.16), at(0.36), acr(0.35), [0.15, 0.1], [0.178, 0.118], C.vest, 0, acr(0.8), 10);                         // ribs, in the vest
    tube(it, at(0.36), at(SL - 0.03), acr(0.8), [0.178, 0.118], [0.19, 0.098], C.vest, 0, acr(1), 10);                     // chest up to the shoulders
    tube(it, at(SL - 0.03), at(SL + 0.045), acr(1), [0.19, 0.098], [0.075, 0.06], C.vest, 2, acr(1), 10);                  // shoulder slope
    // Neck and head. The head is a little longer than it is wide; the helmet or hair sits over the top and back.
    const hs = unit(sub(J.head, J.sho));
    tube(it, at(SL + 0.02), add(J.head, hs, -0.1), shD, [0.06, 0.058], [0.054, 0.054], C.skin, 0, shD, 7);
    // The face is on the side the rider is looking (J.face); the helmet or hair covers the top and the whole back of
    // the head, so from behind there is no face to see. Without this the head was skin all the way round under the
    // lid and read as a face turned to the chase camera (Curtis: "Rider keeps looking back at the camera").
    const fc = J.face || [0, 0, 0];
    orb(it, add(add(J.head, hs, -0.04), fc, 0.03), 0.1, C.skin); orb(it, add(add(J.head, hs, 0.004), fc, -0.028), 0.122, lid);
    // Arms: shoulder, sleeve, upper arm, elbow, forearm, hand.
    for (const [sh, el, hand] of [[J.shA, J.elA, J.haA], [J.shB, J.elB, J.haB]]) {
      const half = mix3(sh, el, 0.5);
      orb(it, sh, 0.068, C.shirt);
      tube(it, sh, half, spine, [0.064, 0.064], [0.06, 0.06], C.shirt, 2, spine, 7);
      tube(it, half, el, spine, [0.054, 0.054], [0.045, 0.045], C.skin, 0, spine, 7);
      orb(it, el, 0.045, C.skin);
      tube(it, el, hand, spine, [0.047, 0.047], [0.034, 0.034], C.skin, 0, spine, 7);
      orb(it, hand, 0.047, C.skin);
    }
    // Legs: thigh in the shorts, knee, calf, then the boot: a cuff up the shin and a long flat foot on the deck.
    for (const [hp, kn, an, toe, up] of [[J.hpA, J.knA, J.anA, J.toeA, J.upA], [J.hpB, J.knB, J.anB, J.toeB, J.upB]]) {
      const hem = mix3(hp, kn, 0.74), th = unit(sub(kn, hp)), sh = unit(sub(kn, an));
      orb(it, hp, 0.098, C.shorts);
      tube(it, hp, hem, hipD, [0.102, 0.102], [0.09, 0.09], C.shorts, 2, hipD, 8);
      tube(it, add(hem, th, -0.02), kn, hipD, [0.074, 0.074], [0.062, 0.062], C.skin, 0, hipD, 7);
      orb(it, kn, 0.062, C.skin);
      tube(it, kn, mix3(kn, an, 0.4), hipD, [0.06, 0.062], [0.064, 0.068], C.skin, 0, hipD, 7);                           // calf: fuller below the knee
      tube(it, mix3(kn, an, 0.4), add(an, sh, 0.12), hipD, [0.064, 0.068], [0.052, 0.054], C.skin, 0, hipD, 7);   // the rest of the shin is inside the boot
      tube(it, add(an, sh, 0.19), add(an, sh, -0.02), toe, [0.076, 0.08], [0.07, 0.082], C.boot, 1, toe, 8);            // cuff
      const side = cross(toe, up), sole = add(an, up, -0.055);
      tube(it, add(sole, toe, -0.105), add(sole, toe, 0.185), side, [0.056, 0.05], [0.05, 0.042], C.boot, 3, side, 8);    // foot, heel to toe
      tube(it, add(add(an, up, -0.098), toe, -0.13), add(add(an, up, -0.098), toe, 0.2), side, [0.078, 0.012], [0.072, 0.012], '#3d4b55', 3, side, 6);   // binding plate under it
    }
    return it;
  }
  // Draw a built body, far to near. alphaOf, if given, fades parts that are under the water.
  function drawBody(items, alphaOf) {
    const out = [];
    for (const m of items) {
      const cT = tx(m.c), pr = proj(cT[0], cT[1], cT[2]); if (!pr) continue;
      const p0 = [pr[0], pr[1], pr[2]];                                   // proj hands back one shared array, so keep a copy
      if (m.ball) { out.push({ d: p0[2], ball: m.ball, p0, color: shade(m.color, 0.9), a: alphaOf ? alphaOf(m.c) : 1 }); continue; }
      const nT = rv(m.n);
      if (nT[0] * (cam.x - cT[0]) + nT[1] * (cam.y - cT[1]) + nT[2] * (cam.z - cT[2]) <= 0) continue;                      // facing away
      const pp = []; let ok = true;
      for (const q0 of m.pts) { const q1 = pj(q0); if (!q1) { ok = false; break; } pp.push([q1[0], q1[1]]); }
      if (ok) out.push({ d: p0[2], pp, color: shade(m.color, 0.58 + 0.5 * Math.max(0, dot(nT, LIGHT)) + 0.1 * Math.max(0, nT[2])), a: alphaOf ? alphaOf(m.c) : 1 });
    }
    out.sort((a, b) => b.d - a.d);
    ctx.lineJoin = 'round';
    for (const o of out) {
      ctx.globalAlpha = o.a; ctx.fillStyle = o.color; ctx.beginPath();
      if (o.ball) { ctx.arc(o.p0[0], o.p0[1], Math.max(1, o.ball * cam.f / o.p0[2]), 0, 7); ctx.fill(); continue; }
      for (let i = 0; i < o.pp.length; i++) i ? ctx.lineTo(o.pp[i][0], o.pp[i][1]) : ctx.moveTo(o.pp[i][0], o.pp[i][1]);
      ctx.closePath(); ctx.fill(); ctx.strokeStyle = o.color; ctx.lineWidth = 0.8; ctx.stroke();                            // the hairline closes the seams between faces
    }
    ctx.globalAlpha = 1;
  }
  const lidOf = p => p.boat ? C.hair : C.head;                          // cable riders wear a helmet

  function drawRider(car) {
    const s = state, p = params;
    const ya = s.yaw + (s.spin || 0) + (s.sqOff || 0), hd = [Math.cos(ya), Math.sin(ya), 0], rt = [-hd[1], hd[0], 0];   // board heading plus any spin
    // On a rail or box the rider stands square to the obstacle: no edge, so almost no lean.
    // A slow backside spin in the air is ridden crabbed (Curtis): hunched and compact over the board, knees up,
    // handle in tight, the board tweaked. The slower the spin the more of it; a fast one stays tall and snappy.
    // Backside is the way round that turns the rider's back to the rope first.
    let crabWant = 0;
    if (s.airborne && !s.fallen && !s.flipKind && !(s.raley > 0.05) && Math.abs(s.wrap || 0) > 0.2) {
      const w = s.wrap, a0 = s.yaw + (s.spin || 0) - w, tx0 = -Math.sin(a0) * stance, ty0 = Math.cos(a0) * stance;    // where the toes pointed before the spin
      const rx = car[0] - s.x, ry = car[1] - s.y, back = (tx0 * ry - ty0 * rx) * w < 0, aw = Math.abs(w);
      const slow = Math.max(0, Math.min(1, (5 - Math.abs(s.spinV || 0)) / 2.5));
      if (back) crabWant = slow * Math.min(1, (aw - 0.2) / 0.5) * Math.max(0, Math.min(1, (3.6 - aw) / 0.5));
    }
    { const nowC = performance.now(), dtc = Math.min(0.05, (nowC - (rig.crabT || nowC)) / 1000); rig.crabT = nowC; rig.crab = (rig.crab || 0) + (crabWant - (rig.crab || 0)) * (1 - Math.exp(-dtc / 0.09)); }
    const crab = rig.crab;
    // Coming down, the rider opens up and reaches for the water before the board touches, so the tuck is already
    // unfolding at touchdown instead of snapping open after it (Curtis: "Aerial landing poses don't transition back
    // to water smoothly").
    const nowL = performance.now(), dtL = Math.min(0.05, (nowL - (rig.landT || nowL)) / 1000); rig.landT = nowL;
    const hAbove = Math.max(0, s.zb - groundAt(s.x, s.y)), ttl = s.airborne && s.vbz < 0 ? hAbove / Math.max(0.5, -s.vbz) : 9, openUp = Math.max(0, Math.min(1, (0.32 - ttl) / 0.2));
    const tkWant = s.fallen ? 0 : Math.max(s.tuck || 0, 0.85 * crab, 0.6 * (s.flipTuck || 0), (s.grabTilt === undefined ? 0.9 : 0.25) * (s.grabK || 0)) * (1 - openUp);
    rig.tk = s.fallen || rig.tk === undefined ? tkWant : rig.tk + (tkWant - rig.tk) * (1 - Math.exp(-dtL / 0.07));
    const tk = rig.tk;        // tucked in the air: the board comes up under the hips, knees to the chest
    const toeKnee = s.fallen || s.airborne || s.onFeature ? 0 : (rig.toe || 0) * (p.toeKnee === undefined ? 0.16 : p.toeKnee);   // his toeside photos: knees bent over the toes, not stood tall (drawn only: the hips sit lower)
    const L = (s.z - s.zb) * (1 - 0.42 * tk) * (1 - toeKnee), lean = s.fallen ? 1.1 : s.edge * 0.85 * (1 - 0.85 * (s.onFeature === 2 ? s.grip || 0 : 0)) * (1 - 0.6 * (s.sqUp || 0)), sl = Math.sin(lean), cl = Math.cos(lean);
    // The lean and the low edge follow the direction of travel, not the way the board points, so riding
    // switch after a 180 still leans and edges to the side you steer.
    const rt0 = [-Math.sin(s.yaw), Math.cos(s.yaw), 0], flip = Math.cos(s.spin || 0);
    const up = [rt0[0] * sl, rt0[1] * sl, cl];                            // body axis, leaning into the turn
    // On water the board carves out from under a leaning body. On plastic the board stays where it is, flat on
    // the surface, and the body leans above it.
    const g = s.fallen ? 0 : (s.grip || 0);
    const hip = [s.x + up[0] * L * g, s.y + up[1] * L * g, s.z];
    let bc = add(hip, up, -L); bc[2] = s.zb;                              // board sits outside the lean
    // Fallen: the engine's ragdoll (thirteen points, see ragStart in physics.js) is the rider. The board is strapped to its feet.
    let rag = null;
    if (s.fallen && s.rag) { const P = s.rag.p; rag = []; for (let i = 0; i < 14; i++) rag.push([P[i * 3], P[i * 3 + 1], P[i * 3 + 2]]); }
    // In a press on the water the board hinges at the pressed foot and that end lies flat on the surface. The straight
    // board line would put it under water, so the board is drawn raised until the flat end sits on the water.
    const E = root.CablePhysics, hinge = rag ? 0 : s.bend || 0, pressedFlat = !s.onFeature && !s.airborne && !s.fallen && hinge > 0 && E;
    if (pressedFlat) bc[2] += Math.max(0, ((s.wl || 0) - 0.02) - (s.zb - Math.sin(hinge) * (E.HINGE_AT + E.HINGE_LEN / 2))) * Math.min(1, hinge / 0.1);
    // Edge slide: the board rides on the feature's corner, so it is drawn with its middle on the corner, tipped over it.
    if (s.onFeature === 2 && (s.edgeK || s.onEdge) && s.features && s.features[s.rfi] && !s.fallen) { const f = s.features[s.rfi], eK = s.edgeK === undefined ? s.onEdge : s.edgeK, k = ((eK < 0 ? -1 : 1) * f.W / 2 - s.railOff) * g * Math.abs(eK), fh = E && E.featHeading ? E.featHeading(f, s.x, s.y) : f.a; bc[0] += -Math.sin(fh) * k; bc[1] += Math.cos(fh) * k; }
    // A thrown flip turns everything about a point near the hips, on the level axis it was thrown about. A raley
    // swings the body up behind the handle until it lies along the rope, board at the back and above the head.
    xf = null; let cgPiv = null;
    const cg = params.cgRot && root.CablePhysics && root.CablePhysics.comZ;   // trial: every turn in the air is about his centre of mass
    if (!s.fallen && s.airborne) {
      rig.flipLeft = 0; rig.ralLeft = 0;
      cgPiv = cg ? [s.x, s.y, root.CablePhysics.comZ(s)] : null;
      if (s.flip) { xf = turn([s.flipAx, s.flipAy, 0], s.flip, cgPiv || [s.x, s.y, (s.z + s.zb) / 2 + 0.2]); rig.flipLeft = Math.atan2(Math.sin(s.flip), Math.cos(s.flip)); rig.flipAxis = [s.flipAx, s.flipAy, 0]; }
      // A raley is not the standing rider turned like a plank. He hangs from the handle and the line swings him up
      // behind it: the turn is about his shoulders, the legs and board whip up first and furthest (back arched, board
      // above his head), the chest follows, and the head stays up looking down the line. Coming back the chest comes
      // upright first and the board swings under last. Each height of the body turns by its own angle (bend).
      // Coming back in he pulls the handle down to his hips (Curtis), and that pull is what brings him upright: the
      // arms go first, the chest follows the hands, the knees bend and the board swings under last. So the drawn
      // lay-out follows the engine's with a little weight of its own instead of tracking it frame for frame.
      const rNow = s.raley || 0; rig.ralMax = Math.max(rig.ralMax || 0, rNow);
      rig.ralIn = rig.ralMax > 0.3 && rNow < rig.ralMax - 0.02;                                   // he has started to pull in
      rig.ralS = (rig.ralS || 0) + (rNow - (rig.ralS || 0)) * (1 - Math.exp(-dtL / (rig.ralIn ? 0.07 : 0.035)));
      rig.ralF = (rig.ralF || 0) + (rNow - (rig.ralF || 0)) * (1 - Math.exp(-dtL / (rig.ralIn ? 0.13 : 0.025)));   // the legs and board: first up, last down
      if (rig.ralS > 0.005 || rig.ralF > 0.005) {
        const rx = car[0] - s.x, ry = car[1] - s.y, n = Math.hypot(rx, ry) || 1, sm = v => v * v * (3 - 2 * v);
        const kT = sm(rig.ralS), kF = sm(Math.min(1, rig.ralF * 1.15)), hip = Math.max(0.5, s.z - s.zb);
        xf = bend([-ry / n, rx / n, 0], [s.x, s.y, cg ? root.CablePhysics.comZ(s) + 0.12 : s.z + 0.4], s.zb, [[0.12, 2.05 * kF], [hip, 1.7 * (0.5 * kF + 0.5 * kT)], [hip + 0.5, 1.42 * kT], [hip + 0.72, 1.32 * kT]], xf);
        rig.ralLeft = kT * 1.42; rig.ralAxis = [-ry / n, rx / n, 0];
      }
    } else if (!s.fallen) {
      // Landed a little short of, or past, upright: the body rolls the rest of the way up over the board in the first
      // moments on the water instead of jumping there in one frame.
      rig.ralMax = 0; rig.ralS = 0; rig.ralF = 0;
      const fade = Math.exp(-dtL / 0.09); rig.flipLeft = (rig.flipLeft || 0) * fade; rig.ralLeft = (rig.ralLeft || 0) * fade;
      if (Math.abs(rig.flipLeft) > 0.01) xf = turn(rig.flipAxis, rig.flipLeft, [s.x, s.y, s.zb + 0.05]);
      if (rig.ralLeft > 0.01) xf = turn(rig.ralAxis, rig.ralLeft, [s.x, s.y, s.zb + 0.05], xf);
    } else { rig.flipLeft = 0; rig.ralLeft = 0; }

    // Board: a tilted plank.
    const pitch = (s.pitch === undefined ? s.trim * flip : s.pitch) + 0.1 * crab + (s.grabTilt || 0) * (1 - openUp),   // in a grab the leg under the hand pulls its end of the board up and the other leg pokes its end away
     gOut = (s.grabOut || 0) * (1 - openUp), rollB = (s.roll === undefined ? s.edge : s.roll) * flip - 0.3 * crab * stance - gOut * stance * (p.indySign || 1);   // crabbed: nose up a little and the base shown, heels dropped
    const ct = Math.cos(pitch), st = Math.sin(pitch), ce = Math.cos(rollB), se = Math.sin(rollB);
    let ax = [hd[0] * ct, hd[1] * ct, st], wd = [rt[0] * ce, rt[1] * ce, -se];
    if (gOut > 0) { bc = add(bc, [rt[0] * stance * (p.indySign || 1), rt[1] * stance * (p.indySign || 1), 0], 0.8 * Math.sin(gOut)); bc[2] += 0.8 * (1 - Math.cos(gOut)); }   // an indy: both legs straight out in front, the board swung up with them
    if (s.grabShift) bc = add(bc, ax, s.grabShift * (1 - openUp));   // a poked grab: the board is pushed out under the straight leg
    // A wakeboard is not a plank: it has continuous rocker (tips about 7 cm above the middle), a waist that
    // narrows to rounded tips, and some thickness. Drawn as slices along its length, far end first.
    let nr = [ax[1] * wd[2] - ax[2] * wd[1], ax[2] * wd[0] - ax[0] * wd[2], ax[0] * wd[1] - ax[1] * wd[0]]; if (nr[2] < 0) nr = nr.map(v => -v);
    if (rag) {
      // The board runs from foot to foot, with its toe edge towards the ragdoll's board point. It can end up any way round, base to the sky included.
      ax = unit(sub(rag[11], rag[12]));
      const mid = mix(rag[11], rag[12], 0.5), w0 = sub(rag[13], mid), k = dot(w0, ax);
      wd = unit([w0[0] - ax[0] * k, w0[1] - ax[1] * k, w0[2] - ax[2] * k]); nr = cross(ax, wd); bc = add(add(mid, nr, -0.1), wd, 0.04 * stance);   // the board hangs from the boots: ankles are 10 cm above the deck
    }
    // Under load on plastic the rocker flattens a little. In a press the pressed end lies flat and the rest lifts.
    const ROCKER = (p.boardRocker || 0.07) * (1 - 0.35 * g * Math.min(1, (s.contactN || 0) / 2500)), THICK = 0.025, half = p.boardLength / 2;
    const bendAt = i => E ? E.pressShape(i * half, s.bendSide || 0, hinge, half, ROCKER, p.boardRockerType) : 0;   // pressed end flat, the rest lifted
    const wAt = i => p.boardWidth / 2 * (Math.abs(i) < 0.72 ? 1 - 0.12 * i * i : (1 - 0.12 * 0.5184) * Math.sqrt(Math.max(0, 1 - ((Math.abs(i) - 0.72) / 0.28) ** 2 * 0.62)));
    const q = (i, j, dz) => add(add(add(bc, ax, i * half), wd, j * wAt(i)), nr, ROCKER * (E ? E.rockerShape(i, p.boardRockerType) : i * i) + bendAt(i) + (dz || 0));
    // The board's shadow lies on whatever is under it, kicker, rail or water: tight and dark when the board is
    // touching, wider and fainter as it lifts. This is what ties the board to the feature.
    { const lift = Math.max(0, bc[2] - groundAt(bc[0], bc[1])), spread = 1 + Math.min(0.5, lift * 0.25), pts = [];
      for (let k = 0; k <= 8; k++) { const a = tx(q((-1 + k / 4) * spread, -spread)); pts.push([a[0], a[1], groundAt(a[0], a[1]) + 0.012]); }
      for (let k = 8; k >= 0; k--) { const a = tx(q((-1 + k / 4) * spread, spread)); pts.push([a[0], a[1], groundAt(a[0], a[1]) + 0.012]); }
      const keep = xf; xf = null; poly(pts, `rgba(8,32,41,${(0.5 / (1 + lift * 1.6)).toFixed(3)})`); xf = keep; }
    const NS = 12, stn = k => -1 + 2 * k / NS, order = [...Array(NS).keys()];
    const tipFar = pj(q(1, 0)), tipNear = pj(q(-1, 0)); if (tipFar && tipNear && tipFar[2] < tipNear[2]) order.reverse();   // far slices first
    const bcT = tx(bc), nrT = rv(nr), wdT = rv(wd);
    const seenFromAbove = (cam.x - bcT[0]) * nrT[0] + (cam.y - bcT[1]) * nrT[1] + (cam.z - bcT[2]) * nrT[2] > 0;
    const nearSide = (cam.x - bcT[0]) * wdT[0] + (cam.y - bcT[1]) * wdT[1] + (cam.z - bcT[2]) * wdT[2] > 0 ? 1 : -1;
    order.reverse();
    // Three passes so one slice's underside never paints over its neighbour's top.
    const zTop = seenFromAbove ? 0 : -THICK;
    // Seen from above, the board goes down first and the rider stands on it. Seen from below (edged hard towards
    // the camera, or upside down in a flip) the rider is on the far side of it, so the board is drawn last and
    // hides the feet and bindings behind its base.
    const drawBoard = () => {
    if (seenFromAbove) for (const k of order) { const a = stn(k), b = stn(k + 1); poly([q(a, -1, -THICK), q(a, 1, -THICK), q(b, 1, -THICK), q(b, -1, -THICK)], '#10242c'); }
    for (const k of order) { const a = stn(k), b = stn(k + 1); poly([q(a, nearSide, -THICK), q(a, nearSide), q(b, nearSide), q(b, nearSide, -THICK)], '#8a9498'); }   // side wall
    const rim = []; for (let k = 0; k <= NS; k++) rim.push(q(stn(k), -1, zTop)); for (let k = NS; k >= 0; k--) rim.push(q(stn(k), 1, zTop));
    poly(rim, seenFromAbove ? C.board : C.hot);                           // top sheet in one piece, or the bright base from below
    for (let k = 0; k < NS; k++) for (const sd2 of [-1, 1]) line(q(stn(k), sd2), q(stn(k + 1), sd2), 0.012, '#10242c');     // rail outline
    line(q(-1, -1), q(-1, 1), 0.012, '#10242c'); line(q(1, -1), q(1, 1), 0.012, '#10242c');
    };
    if (seenFromAbove) drawBoard();
    if (rag) { drawRag(rag, car, wd); if (!seenFromAbove) drawBoard(); return; }
    // ---- Rider: a rig with fixed bone lengths -------------------------------------------
    // The pose is a handful of eased numbers (crouch, heel or toe lean, poke, hand off). The pelvis is placed from
    // them and pulled back if a leg would have to stretch; knees and elbows are solved from bone lengths, the
    // handle is kept within arm's reach, and nothing moves faster than a body can.
    // The rider stands sideways on the board and faces its toe edge. Regular: left foot forward, so the chest
    // faces the board's right. Heelside is leaning back, away from the toes; toeside is leaning onto them.
    const fr = [rt[0] * stance, rt[1] * stance, 0];                       // the way the chest and toes point
    const fwd = [Math.cos(s.yaw), Math.sin(s.yaw), 0], tailWay = [-fwd[0], -fwd[1], 0];
    const nowT = performance.now(), fresh = rig.time === undefined || s.time < rig.time || nowT - rig.t > 400;
    const dtp = Math.min(0.05, (nowT - (rig.t || nowT)) / 1000); rig.t = nowT; rig.time = s.time;
    const ease = (key, target, tc) => { rig[key] = fresh || rig[key] === undefined ? target : rig[key] + (target - rig[key]) * (1 - Math.exp(-dtp / tc)); return rig[key]; };
    const clamp01 = v => Math.max(0, Math.min(1, v));
    const THIGH = 0.46, SHIN = 0.46, SPINE = 0.5, NECK = 0.2, UPPER = 0.3, FORE = 0.29, SHOULDER = 0.19, HIPW = 0.09, FOOT = 0.29;                 // FOOT: each boot's distance from the middle of the board, so the stance is 58 cm
    const fallen = !!s.fallen;
    const fold = ease('fold', fallen ? 0 : clamp01((0.84 - L) / 0.31), 0.05);
    const rx0 = car[0] - hip[0], ry0 = car[1] - hip[1], rn = Math.hypot(rx0, ry0) || 1, toRope = [rx0 / rn, ry0 / rn, 0];
    const leanSide = (rt0[0] * fr[0] + rt0[1] * fr[1]) * sl;
    const toe = ease('toe', clamp01(leanSide / 0.4), 0.12), heel = ease('heel', clamp01(-leanSide / 0.4), 0.12);
    const poke = ease('poke', fallen ? 0 : s.pokeB || 0, 0.06), tailEnd = [-hd[0], -hd[1], 0],   // poke is in the board's frame: + over the tail foot, wherever the board points
          tailS = ease('tail', fallen ? 0 : s.tail || 0, 0.07), handOff = ease('hand', fallen ? 0 : s.handOff || 0, 0.1);
    const air = ease('air', s.airborne && !fallen ? 1 : 0, 0.12);
    // Feet are strapped to the board. Two-bone solver: the joint sits off the line between the ends, towards the pole.
    // Boots: bolted to the deck where bindings go. Each sits centred across the board's width, 29 cm from the
    // middle, ducked out 12 degrees (front toes a little to the nose, back toes a little to the tail), with its
    // sole flat on the deck right there: the deck's own slope from rocker, flex and a press is followed.
    const toeW = [wd[0] * stance, wd[1] * stance, wd[2] * stance];         // heel to toe across the deck, tilted with the board
    const DUCK = 12 * Math.PI / 180, boots = {};
    for (const side of [1, -1]) {
      const i0 = side * FOOT / half, tan = unit(sub(q(i0 + 0.06, 0), q(i0 - 0.06, 0))), deck = q(i0, 0);
      let upL = cross(tan, wd); if (dot(upL, nr) < 0) upL = [-upL[0], -upL[1], -upL[2]]; upL = unit(upL);
      const toe = unit([toeW[0] * Math.cos(DUCK) + tan[0] * side * Math.sin(DUCK), toeW[1] * Math.cos(DUCK) + tan[1] * side * Math.sin(DUCK), toeW[2] * Math.cos(DUCK) + tan[2] * side * Math.sin(DUCK)]);
      boots[side] = { toe, up: upL, ankle: add(add(deck, upL, 0.1), toe, -0.04) };   // the ankle is 10 cm above the deck and a little behind the boot's middle
    }
    const footAt = side => boots[side].ankle;
    const solve = (a, c, l1, l2, pole) => {
      let d = sub(c, a), n = len(d); const max = l1 + l2 - 0.004, min = Math.abs(l1 - l2) + 0.05;
      if (n > max || n < min) { const m = Math.max(min, Math.min(max, n)); c = add(a, unit(d), m); d = sub(c, a); n = m; }
      const dh = [d[0] / n, d[1] / n, d[2] / n], x = (l1 * l1 - l2 * l2 + n * n) / (2 * n), h = Math.sqrt(Math.max(0, l1 * l1 - x * x));
      const pd = dot(pole, dh), pp = unit([pole[0] - dh[0] * pd, pole[1] - dh[1] * pd, pole[2] - dh[2] * pd]);
      return [add(add(a, dh, x), pp, h), c];
    };
    // Pelvis: from the physics hip, back over the heels in a crouch (less on a toeside), along the board for an
    // ollie or a press, and lower the further the rider pokes. Then kept where both legs can reach it.
    // In a nose or tail slide the hips go along the board to over where the rail or box is holding it up, as far as just past that foot.
    const pk0 = (poke < 0 ? 0.3 : 0.22) * poke + 0.12 * poke * Math.abs(poke), over = ease('slideOver', fallen || s.onFeature !== 2 ? 0 : Math.min(0.46, s.slideOver || 0), 0.08);
    const pkShift = Math.abs(poke) > 0.05 && over > Math.abs(pk0) ? (poke < 0 ? -1 : 1) * (Math.abs(pk0) + (over - Math.abs(pk0)) * Math.min(1, (Math.abs(poke) - 0.05) / 0.15)) : pk0;
    let seat = add(add(add(hip, fr, -0.2 * fold * (1 - 0.75 * toe) * (1 - Math.abs(tailS) * 0.6) + 0.05 * toe), tailWay, 0.22 * tailS), tailEnd, pkShift);
    seat[2] -= 0.05 * Math.max(Math.abs(tailS), Math.abs(poke)) + 0.08 * poke * poke;
    if (!fallen) for (let pass = 0; pass < 3; pass++) for (const side of [1, -1]) {
      const hj = add(seat, ax, side * HIPW), f = footAt(side), d = sub(hj, f), n = len(d), max = THIGH + SHIN - 0.02, min = 0.4;
      if (n > max) seat = add(seat, unit(d), max - n); else if (n < min) seat = add(seat, unit(d), min - n);
    }
    // Spine: along the lean, chest forward over the knees in a crouch, and tipped a little with a press.
    // In a press the whole body leans out over the pressing foot, more the longer it is held: head past the foot at full poke.
    const pl = 0.1 * poke + 0.34 * poke * Math.abs(poke);
    const pb = ease('pb', fallen ? 0 : Math.max(0, s.pullBack || 0), 0.1);   // pulling back against the rope in a cut: shoulders go further away from it
    // On the water that lean is always against the rope; on a rail or box it is along the board, either way.
    const against = unit([tailEnd[0] * 0.6 - toRope[0] * 0.4 * Math.sign(poke || 1), tailEnd[1] * 0.6 - toRope[1] * 0.4 * Math.sign(poke || 1), 0]), leanWay = mix(against, tailEnd, g);
    const spine = unit([up[0] + fr[0] * (0.3 * fold * (1 - toe) + 0.75 * tk) + leanWay[0] * pl - toRope[0] * 0.22 * pb, up[1] + fr[1] * (0.3 * fold * (1 - toe) + 0.75 * tk) + leanWay[1] * pl - toRope[1] * 0.22 * pb, up[2]]);   // tucked, the chest folds down over the knees
    const sho = add(seat, spine, SPINE);
    // Shoulders: square to the board when riding flat. Heelside they open to the cable, chest turned to the pull
    // and a little down the line. Toeside they stay closed, back to the cable, and the arms cross the body to the lead hip.
    const cfx = ease('cfx', fr[0] + (toRope[0] + fwd[0] * 0.5) * heel + tailWay[0] * 0.3 * toe, 0.14), cfy = ease('cfy', fr[1] + (toRope[1] + fwd[1] * 0.5) * heel + tailWay[1] * 0.3 * toe, 0.14), cfn = Math.hypot(cfx, cfy) || 1;
    const cf = [cfx / cfn, cfy / cfn, 0], sd = (-cf[1] * hd[0] + cf[0] * hd[1]) >= 0 ? 1 : -1, sa = [-cf[1] * sd, cf[0] * sd, 0];   // shoulder line, lead shoulder first
    // Head: on the neck, looking where the rider is going.
    const look = 0.25 + 0.55 * crab;                                      // crabbed, the head cranes round over the shoulder to spot the landing
    const head = add(sho, unit([spine[0] + fwd[0] * look, spine[1] + fwd[1] * look, spine[2]]), NECK + 0.06);
    let shA = add(sho, sa, SHOULDER), shB = add(sho, sa, -SHOULDER);
    // Scarecrow: he starts it by looking down under his lead shoulder (Curtis), and the roll and the turn to switch follow the head.
    if (s.scare && s.flipKind && !s.fallen) { const fa = Math.abs(s.flip || 0) * 57.2958, k = Math.max(0, Math.min(1, fa / 25, (170 - fa) / 60)) * 0.7;
      for (let i = 0; i < 3; i++) head[i] += (shA[i] + fwd[i] * 0.14 - spine[i] * 0.03 - head[i]) * k; }
    const u = unit(sub(car, sho));
    // The face looks where the rider is going, as far round from the chest as a neck turns.
    const cfDotF = cf[0] * fwd[0] + cf[1] * fwd[1], faceK = 0.5 + Math.max(0, -cfDotF) * 1.2, face = unit([fwd[0] + cf[0] * faceK, fwd[1] + cf[1] * faceK, -0.12]);
    const gone = fallen && (s.fallen === 'Handle ripped away' || s.fallTime > 0.15);
    // Handle: out along the rope at arm's length, lower and closer in a crouch, at the lead hip on a toeside. Never
    // further than straight arms can hold it, never inside the chest.
    let handle, cT = 1, sT = 0, spinAct = 0, backK = 0, backS = 1, hard = 0, wrapK = 0, blindK = 0, leadPt = null, wrapVia = null, shW = null, chestT = null;
    const DEGV = Math.PI / 180, uhn = Math.hypot(u[0], u[1]) || 1, uh = [u[0] / uhn, u[1] / uhn, 0];   // the way to the cable, level
    if (gone) handle = add(car, [-1, 0, -1.2], Math.min(p.ropeLength, 4 + s.fallTime * 6));
    else {
      const hi = add(add(sho, spine, -0.14 - 0.26 * fold), u, s.reach + 0.05 + 0.06 * fold), loHeel = p.heelLow === false ? add(add(seat, spine, 0.12), u, 0.2 + s.reach * 0.45) : add(add(add(seat, spine, p.heelUp === undefined ? 0.16 : p.heelUp), uh, p.heelOut === undefined ? 0.36 : p.heelOut), fwd, 0.08),   /* Curtis, 2026-12-31: "Heel side edges have the elbow issue". The heelside hold followed the rope up from the shoulders, so on the cable's steep rope the handle sat at his chin with both elbows up at shoulder height. Leaning back against the rope he holds it low, out in front of the lead hip, arms long and elbows down */
            loToe = add(add(add(seat, spine, 0.03), fwd, 0.27), cf, 0.2),   // toeside: in at the lead hip, just in front of it, so the rope runs past the lead side and no arm goes through the body
            lo = mix(loHeel, loToe, toe);
      // The same fault riding flat and crouched: the hold followed the rope up from the shoulders, which on the cable put
      // the handle above his shoulders with the elbows level with them. On the water or a rail he carries it at his
      // waist, out toward the rope, elbows hanging. In the air the old hold stays (the rope does lift the arms there).
      const gndK = ease('gndK', p.heelLow === false || (s.airborne && !s.railFloat) ? 0 : 1, 0.12), hiG = gndK > 0 ? mix(hi, add(add(seat, spine, p.flatUp === undefined ? 0.2 : p.flatUp), uh, p.flatOut === undefined ? 0.4 : p.flatOut), gndK) : hi;
      handle = mix(hiG, lo, Math.max(toe, heel * (p.heelLow === false ? 0.6 : 1), tk * 0.9));   // tucked, the handle is pulled in to the hips
      // Turned away from the cable, the handle sits in the small of the back, where it is passed from hand to hand.
      // A spin turns the body inside the rope, so the handle travels round the waist: from in front, to the hip on
      // the rope's side, to the small of the back, to the other hip, and round to the front again. cT and sT say
      // where the rope is from the rider's own point of view: in front or behind, and off which shoulder.
      cT = cf[0] * uh[0] + cf[1] * uh[1]; sT = sa[0] * uh[0] + sa[1] * uh[1];
      { const saW = clamp01((Math.abs(s.wrap || 0) / DEGV - 25) / 40); spinAct = ease('spinAct', saW, saW < (rig.spinAct || 0) ? 0.2 : 0.06); }   // lets go slowly: after a landing the hands come back round to the riding hold, they do not snap there   // how much of a spin this is; nothing when riding straight or switch
      // Riding with the back to the cable and not in a spin (out wide on the toe side, flat or edging): the handle is
      // held at the hip nearest the rope, beside the body, so the rope runs past that hip and nothing goes through the
      // trunk. The bar lies front to back there in the near hand; the far hand cannot reach it without going through the
      // body, so it lets go and hangs by the thigh.
      backK = ease('back', clamp01((-cT - 0.1) / 0.4) * (1 - spinAct), 0.1); backS = ease('backS', Math.max(-1, Math.min(1, sT * 4 + 1.3 * Math.max(-1, Math.min(1, (sa[0] * fwd[0] + sa[1] * fwd[1]) * 3)))), 0.1);   // Curtis, 2026-12-31: "He's still winding up his shoulders counter clockwise and passing the line through his hip". With the rope square off his back this always picked the same shoulder, which is the leading one riding regular but the trailing one riding switch: switch, his chest turned back toward the camera and the rope ran through him. It now picks the shoulder that leads the way he is going.
      // Holding a hard toe edge there, the handle is tucked into the front of that hip with both hands: the shoulders
      // turn so the far one comes forward and its arm reaches across in front of the belly. Flat or on a light edge
      // the far hand can come off.
      hard = clamp01((toe - 0.55) / 0.35);
      // Curtis, 2026-12-31: "His shoulders are all pronated forward. Keep his elbows down by his sides. That is physically
      // impossible shoulder rotation". Both hands were being sent out to the lead hip while the chest stayed side on, so the
      // rear arm had to roll in across the front. Now the chest itself turns toward the lead side (the way he is going) and
      // the handle is held straight out in front of that turned chest at the bottom of the ribs: upper arms hang down the
      // sides, elbows by the ribs, forearms forward to the bar. The rope still leaves past the lead hip.
      const twN = (p.toeTwist === undefined ? 0.95 : p.toeTwist) * (0.5 + 0.5 * hard), sgnB = Math.max(-1, Math.min(1, backS * 3));
      chestT = [cf[0] * Math.cos(twN) + sa[0] * sgnB * Math.sin(twN), cf[1] * Math.cos(twN) + sa[1] * sgnB * Math.sin(twN), 0];
      { const d = chestT[0] * spine[0] + chestT[1] * spine[1]; chestT = unit([chestT[0] - spine[0] * d, chestT[1] - spine[1] * d, -spine[2] * d]); }   // square to his own leaned spine, not to the water
      if (backK > 0) handle = mix(handle, p.toeTuckOld ? add(add(add(seat, spine, 0.1 + 0.02 * hard), sa, backS * (0.25 - 0.05 * hard)), cf, 0.03 + 0.1 * hard)
        : add(add(seat, spine, p.toeUp === undefined ? 0.15 : p.toeUp), chestT, p.toeReach === undefined ? 0.25 : p.toeReach), backK);   /* 2026-12-31, his two boat stills: from the chase camera the handle still sat on his backside with both arms down to it. It is held well in front of the lead hip at hip-bone height, on a light edge too */   // Curtis, later the same day: "On a hard toe edge the riders handle and hands end up in his lower back": it had been put beside and just behind the hip. It is at the front of the lead hip, low   // Curtis, 2026-12-30: "Review the hard toeside edge. His arms look stupid": the handle was held out in front of the belly with the rope coming from behind him, so the rope ran through his body. Tucked it sits at the side of the lead hip, where the rope clears his back
      // Or the same hard edge is held wrapped: the handle in the small of the back towards the far hip, in the far
      // hand, with the near hand off. Which of the two is picked once as the hard edge starts and kept until it ends.
      // THE ONE PLACE THAT CHOOSES: a wrap control only has to set s.wrapHold (true or false); until there is one it is random.
      const hardBack = clamp01((-cT - 0.1) / 0.4) > 0.5 && leanSide > 0.3 && !fallen;
      rig.wrapPick = !!s.wrapHold;   // Curtis, 2026-12-30: not random. The engine switches s.wrapHold when the edge is let off briefly on the cut
      if (hardBack) s.toeBackT = s.time;
      if (hardBack && s.blind && !s.airborne && hard > 0.5) s.wrapHold = true;   // a hard toe edge straight from a blind landing is the wrapped hold, for that cut
      rig.hardBack = hardBack;
      const wrapRaw = ease('wrapK', rig.wrapPick ? 1 : 0, 0.12) * backK * hard;
      // Curtis: holding the crouch while wrapped keeps the wrap on through the cut that follows. It lets go once the
      // crouch is released and the pop is over.
      const loaded = !!s.wasCrouch || s.popTime >= 0;
      if (fallen || !loaded) rig.wrapStick = false; else if (wrapRaw > 0.5) rig.wrapStick = true;
      wrapK = Math.max(wrapRaw, ease('wrapSt', rig.wrapStick ? 1 : 0, 0.1));
      if (s.airborne && s.unwindDir) { rig.wrapStick = false; wrapK *= 1 - ease('unw', 1, 0.07); } else ease('unw', 0, 0.01);   // launched wrapped: the front hand is off the line and he is unwinding
      wrapK *= 1 - Math.min(1, (s.airborne ? s.raley || 0 : 0) * 3);   // laid out in a raley both hands are on the handle, nothing wrapped
      // Wrapped, the lead hand is on the line at the lead hip, and the rope runs from there round the small of the
      // back to the handle, which the back hand holds behind the far hip.
      leadPt = add(add(add(seat, spine, 0.12), sa, backS * 0.26), cf, -0.04 + 0.14 * clamp01((cT + 0.2) / 0.6));
      wrapVia = add(add(add(seat, spine, 0.13), sa, backS * 0.2), cf, -0.14);
      // Blind: the same place behind the back, in the rear hand alone, with the lead hand off (not on the line).
      if (s.blind && !s.airborne && (wrapK > 0.6 || cT > 0.45 || heel > 0.7)) s.blind = false;   // the wrap has taken it over, or he has turned to face the rope
      blindK = ease('blindK', s.blind && !fallen ? 1 : 0, s.blind ? 0.1 : 0.16) * (1 - wrapK);
      if (wrapK + blindK > 0) handle = mix(handle, add(add(add(seat, spine, 0.14), cf, -0.14), sa, -backS * 0.18), Math.min(1, wrapK + blindK));
      const tw = (p.toeTuckOld ? 0.6 * hard : twN) * backK * (1 - wrapK) * (1 - blindK),   /* his three photos of real toeside riding: the chest is turned toward the way he is going, both hands in front at the waist, elbows bent */ twc = Math.cos(tw), tws = Math.sin(tw) * Math.max(-1, Math.min(1, backS * 3)); shW = [sa[0] * twc - cf[0] * tws, sa[1] * twc - cf[1] * tws, 0];
      if (tw > 0.01 && !p.toeTuckOld) { const d = shW[0] * spine[0] + shW[1] * spine[1]; shW = unit([shW[0] - spine[0] * d, shW[1] - spine[1] * d, -spine[2] * d]); }   // the chest turns about his own leaned spine, so the shoulder line stays square to it
      shA = add(sho, shW, SHOULDER); shB = add(sho, shW, -SHOULDER);
      const round = spinAct * clamp01((0.8 - cT) / 0.5);
      const behind = ease('behind', round, 0.06);
      if (behind > 0) handle = mix(handle, add(add(add(add(seat, spine, 0.17), cf, cT * 0.21), sa, sT * 0.25), uh, 0.04), behind);
      // Laid out: arms straight past the head, along the rope. Pulling in: both hands bring the handle down to the lead
      // hip, ahead of the body, and it stays there until he has landed.
      const pull = ease('ralPull', s.airborne && rig.ralIn ? 1 : 0, s.airborne ? 0.1 : 0.25), ral = ease('ralArm', s.airborne ? s.raley || 0 : 0, 0.05) * (1 - pull);
      if (ral > 0) handle = mix(handle, add(add(sho, spine, UPPER + FORE + 0.1), cf, 0.04), ral);
      if (pull > 0) handle = mix(handle, add(add(add(seat, spine, 0.1), cf, 0.2), sa, 0.1), pull);
      // Stopping a flip to spin: the same pull, handle in to the hip.
      const stopK = ease('flipStop', s.airborne && s.flipKind ? s.flipBrake || 0 : 0, 0.08);
      if (stopK > 0) handle = mix(handle, add(add(add(seat, spine, 0.1), cf, 0.2), sa, 0.1), stopK * 0.85);
      // Sliding a rail or box the line is light and he is not edging against it: the handle rides out in front of him,
      // toward the cable at belly height, not pulled into the hips (Curtis: "the handle is inside his hips, it should in out in front of him").
      { const rk = ease('railHold', s.onFeature === 2 && !s.airborne ? 1 - spinAct : 0, 0.08);
        if (rk > 0) { const side = sT >= 0 ? 1 : -1, fr0 = clamp01((cT + 0.35) / 0.5), tgt = add(add(add(add(seat, spine, 0.2), uh, 0.2 + 0.2 * fr0), cf, 0.16 * (1 - fr0) + 0.08), sa, side * 0.22 * (1 - fr0)); handle = mix(handle, tgt, rk * (1 - wrapK)); } }
      const chest = add(sho, spine, -0.12), d = sub(handle, chest), n = len(d), far = UPPER + FORE - 0.03 - 0.06 * handOff + 0.12 * ral;   // laid out the arms are dead straight past the head
      handle = add(chest, unit(d), Math.max(0.22, Math.min(far, n)));
    }
    // In a flip or roll he turns round the handle: it is held in at the middle of his body, on the line he turns about,
    // a forearm's length toward the cable. A point on that line does not move as he turns, so the handle and the rope
    // stay put and his body and board go round them.
    { const on = !fallen && s.airborne && s.flipKind && s.flipOnLine && cgPiv ? 1 : 0, k = ease('flipHub', on, on ? 0.09 : 0.14);
      if (k > 0.01 && handle && cgPiv) {
        const rx = car[0] - s.x, ry = car[1] - s.y, n = Math.hypot(rx, ry) || 1;
        const hr = 0.36 + 0.08 * (s.flipTuck || 0);   // knees in, the handle sits a little further out so they pass inside it
        let hub = [cgPiv[0] + rx / n * hr, cgPiv[1] + ry / n * hr, cgPiv[2] + 0.04];
        // Turning square to the line, the point that stays put is out along his axis instead: the handle is tugged in
        // beside the hip and held there, his head goes over it one way and the board comes round the other, and the
        // line runs past beside him, not through him.
        if (s.flipPerp) { const off = p.hubOff || 0.5, sdE = ease('hubSide', rig.hubSd || 1, 0.12);
          hub = [cgPiv[0] + s.flipAx * sdE * off + rx / n * 0.12, cgPiv[1] + s.flipAy * sdE * off + ry / n * 0.12, cgPiv[2] + 0.02]; }
        if (s.flip) hub = turn([s.flipAx, s.flipAy, 0], -s.flip, cgPiv)(hub, 1);            // where that point is before the turn is applied
        const d = sub(hub, sho), dn = len(d), reach = (UPPER + FORE - 0.02) + (p.hubReach || (s.flipPerp ? 0.3 : 0));   // beside the hip it is held in the near hand, which reaches further than the middle of the shoulders does if (dn > reach) hub = add(sho, unit(d), reach);
        handle = mix(handle, hub, k); wrapK *= 1 - k;
      } }
    if (handle && chestT && !gone && !p.toeTuckOld) { const k = backK * clamp01(toe / 0.5) * (1 - wrapK) * (1 - blindK) * (1 - spinAct); if (k > 0) handle = mix(handle, add(add(seat, spine, p.toeUp === undefined ? 0.15 : p.toeUp), chestT, p.toeReach === undefined ? 0.25 : p.toeReach), k); }   // the toeside hold is exactly in front of the turned chest (the reach limits above had pushed it up and to one side, which sent one elbow forward and up)
    if (handle && p.dbgHandle) { const dh = sub(handle, seat), dt = (a, b) => a[0]*b[0]+a[1]*b[1]+a[2]*b[2]; s.dbgH = { f: dt(dh, cf), sd: dt(dh, sa), up: dt(dh, spine), backK, backS, hard, wrapK, blindK, toe, cT, sT, spinAct }; }
    s.wrapNow = wrapK > 0.5;   // told to the engine only so a trick thrown from a wrap can be named as one
    const col = tensionColor(s.tension), ropeFrom = wrapK > 0 && leadPt ? mix(handle, leadPt, wrapK) : handle;   // wrapped, the line to the cable leaves from the lead hand
    if (s.slack > 0.02 && !gone) {                                        // slack rope sags
      const sag = Math.min(3, Math.sqrt(s.slack * p.ropeLength) * 0.45);
      const hT = tx(ropeFrom), keep = xf; xf = null;
      let a = hT;
      for (let i = 1; i <= 12; i++) { const k = i / 12, b = [hT[0] + (car[0] - hT[0]) * k, hT[1] + (car[1] - hT[1]) * k, hT[2] + (car[2] - hT[2]) * k - sag * 4 * k * (1 - k)]; line(a, b, 0.03, col); a = b; }
      xf = keep;
    } else { const hT = tx(ropeFrom), keep = xf; xf = null; line(hT, car, 0.03, col); xf = keep; }
    const cp = proj(car[0], car[1], car[2]); if (cp) { ctx.fillStyle = C.ink; ctx.fillRect(cp[0] - 3, cp[1] - 2, 6, 5); }
    // Legs: knees go towards the toes and a little apart.
    const joints = {};                                                    // where each joint was drawn, for the ragdoll to start from
    for (const side of [1, -1]) {
      const foot = footAt(side), hj = add(seat, ax, side * HIPW);
      const [kn] = solve(foot, hj, SHIN, THIGH, [fr[0] + ax[0] * side * 0.35, fr[1] + ax[1] * side * 0.35, 0.15]);
      joints[side] = [hj, kn, foot];
    }
    // Arms: both hands on the handle, elbows low and a little out. Fully poked, the hand nearest the pressed end
    // lets go and reaches out over that end. With the handle gone the arms hang.
    const freeSh = (sa[0] * tailEnd[0] + sa[1] * tailEnd[1]) * poke > 0 ? shA : shB;
    const pressWay = poke >= 0 ? tailEnd : [hd[0], hd[1], 0];
    // Hand to hand: with the rope out in front both hands are on the handle. As it goes round to one side the
    // hand on the other side lets go, and the near hand carries the handle to the small of the back. There the
    // free hand reaches behind and takes it, the first hand lets go, and it comes back round the front to rejoin
    // once the rope is in front again. Nothing is pressed for this: it follows from where the rope is.
    const frontBoth = 1 - spinAct * (1 - clamp01((cT - 0.25) / 0.45));
    const gripOf = out => Math.max(frontBoth, clamp01(0.5 + out * sT * 2.4));
    const bk = backK * (1 - wrapK) * (1 - blindK), ba0 = unit([sa[0] * (1 - bk) - cf[0] * backS * bk, sa[1] * (1 - bk) - cf[1] * backS * bk, 0]),
          bodyLine = unit(sub(sho, bc)), barK = p.barLevel || fallen ? 0 : bk * clamp01(toe / 0.5),
          // His three photos of real toeside riding (2026-12-31, "No it's not matching the ref photos"): the bar lies
          // across the front of the stomach at the lead hip, square to his body line so it tilts as he leans, with the
          // end toward the way he is going a little lower. Not level with the water, not along his body, not end-on.
          baX = (() => { const sw = shW || sa, dp = (p.toeBarDrop === undefined ? 15 : p.toeBarDrop) * Math.PI / 180 * backS, a = [sw[0], sw[1], 0],   /* riding switch the bar used to be turned end for end, which crossed his hands and threw the elbows up; each hand keeps its own end and only the slant changes side */ d = a[0] * bodyLine[0] + a[1] * bodyLine[1], q = unit([a[0] - bodyLine[0] * d, a[1] - bodyLine[1] * d, -bodyLine[2] * d]);
            return unit([q[0] * Math.cos(dp) - bodyLine[0] * Math.sin(dp), q[1] * Math.cos(dp) - bodyLine[1] * Math.sin(dp), q[2] * Math.cos(dp) - bodyLine[2] * Math.sin(dp)]); })(),
          ba = unit([ba0[0] * (1 - barK) + baX[0] * barK, ba0[1] * (1 - barK) + baX[1] * barK, ba0[2] * (1 - barK) + baX[2] * barK]);   // the way the bar lies, lead hand's end first
    const want = {};
    const arm = sh => {
      const out = sh === shA ? 1 : -1, gk = out > 0 ? 'gripA' : 'gripB', gw = gripOf(out), grip = gone ? 1 : ease(gk, gw, !s.airborne && gw > (rig[gk] === undefined ? 1 : rig[gk]) ? 0.11 : 0.035)   /* on the water a free hand comes back to the handle unhurried */, two = gone ? 1 : Math.min(1, frontBoth + (1 - Math.abs(sT) * 2.4 > 0 ? 1 - Math.abs(sT) * 2.4 : 0));
      let hand = gone ? add(add(sh, spine, -0.5), cf, 0.15) : add(handle, ba, out * 0.1 * two * (1 - backK * (1 - hard)) * (1 - wrapK) * (1 - blindK));
      // The free hand swings low round the front of the body, leading the turn, until it is time to take the handle.
      if (grip < 1) hand = mix(add(add(add(sh, spine, -0.34), cf, 0.26), sa, out * 0.16), hand, grip * grip * (3 - 2 * grip));
      const farK = gone ? 0 : backK * clamp01(-out * backS) * (1 - hard) * (1 - blindK), fwdEl = gone ? 0 : backK * clamp01(-out * backS) * hard * (1 - wrapK), offK = gone ? 0 : wrapK * clamp01(out * backS);
      if (offK > 0) hand = mix(hand, leadPt, offK);                       // wrapped: the lead hand holds the line at the lead hip               // back to the cable: the hand furthest from the rope is off the handle, hanging loose a little out from the thigh
      if (blindK > 0 && !gone) hand = mix(hand, add(add(add(sh, spine, -0.4), cf, 0.2), sa, out * 0.2), blindK * clamp01(out * backS));   // blind: the lead hand is off, low and a little out in front for balance
      if (farK > 0) hand = mix(hand, add(add(add(sh, spine, -0.47), cf, 0.14), sa, out * 0.13), farK);
      // A grab: this hand comes off the handle and takes the board where the engine says (along it and across it).
      if (!gone && (s.grabK || 0) > 0.01 && (s.grabArm > 0 ? sh === shA : sh === shB)) {
        const al = Math.max(-0.96, Math.min(0.96, s.grabAlong || 0)), gp = add(add(add(bc, ax, al * half), wd, stance * (s.grabAcross || 0) * wAt(al)), nr, 0.03);
        const gk = s.grabK * s.grabK * (3 - 2 * s.grabK); hand = mix(hand, gp, gk); rig.grabGap = len(sub(gp, sh)) - (UPPER + FORE);
      }
      if (!gone && sh === freeSh && handOff > 0.01) hand = mix(hand, add(add(add(sh, pressWay, 0.4), [0, 0, 1], 0.18), cf, -0.22), handOff);
      const elK = p.toeTuckOld || gone ? 0 : backK * clamp01(toe / 0.5) * (1 - wrapK) * (1 - blindK), fe = p.toeTuckOld ? fwdEl : 0, po = 0.6 - 0.3 * elK; rig.elKv = elK;   // Curtis, 2026-12-31: "Elbows down": on the toeside hold both elbows hang down close to his sides, not winged out or up
      { const sw = shW || sa, cT2 = chestT || cf, ct = [cf[0] * (1 - elK) + cT2[0] * elK, cf[1] * (1 - elK) + cT2[1] * elK, (cT2[2] || 0) * elK], bk2 = 0.3 - 0.8 * fe + 0.25 * elK;   // elbows: down, a little out and back, in the turned chest's own frame
        want[sh === shA ? 'a' : 'b'] = { hand, pole: [sw[0] * out * po - spine[0] * (1 + 0.6 * elK) - ct[0] * bk2, sw[1] * out * po - spine[1] * (1 + 0.6 * elK) - ct[1] * bk2, -spine[2] * (1 + 0.6 * elK) - ct[2] * bk2] }; }
    };
    // Painter's order: whatever is on the far side of the body from the camera goes down first.
    const toCam = (v) => { v = rv(v); return -(v[0] * cam.fx + v[1] * cam.fy + v[2] * (cam.fz || 0)); };               // positive when v points at the camera
    const armsFirst = toCam(sub(handle, add(seat, spine, 0.25))) < 0;     // the handle is on the far side of the body from the camera
    // Each arm is placed by where its own hand is, so in a pass one can be behind the body and the other in front.
    // Reaching for a grab he folds toward the board: what the arm cannot cover, the shoulders and head make up.
    if (!gone && (s.grabK || 0) > 0.01) {
      const al = Math.max(-0.96, Math.min(0.96, s.grabAlong || 0)), gp = add(add(add(bc, ax, al * half), wd, stance * (s.grabAcross || 0) * wAt(al)), nr, 0.03);
      const shG = s.grabArm > 0 ? shA : shB, d = sub(gp, shG), gap = len(d) - (UPPER + FORE - 0.04), gk = s.grabK * s.grabK * (3 - 2 * s.grabK);
      if (gap > 0) { const m = Math.min(gap, 0.34) * gk, u = unit(d); for (const [v, k] of [[shG, 1], [s.grabArm > 0 ? shB : shA, 0.55], [sho, 0.8], [head, 0.75]]) { v[0] += u[0] * m * k; v[1] += u[1] * m * k; v[2] += u[2] * m * k; } }
    }
    arm(shA); arm(shB);
    // Curtis, 2026-12-29: "His arms are in many poses are going inside his chest". Measured: with the handle out to one
    // side the far arm went straight through the top of the chest to reach it, up to 14 cm deep, most of the time.
    // The trunk is a solid shape (wide across the shoulders, shallow front to back). No part of an arm may be inside
    // it: a hand is brought out to its surface, an elbow that would cut through goes round the front (or the back,
    // if the hand is behind him), and when the arm is too stretched to get round, the shoulders turn toward the
    // handle until it can, the way a rider opens up to a handle held across the body.
    { const tAx = unit(sub(sho, seat)), SLn = len(sub(sho, seat)), ac0 = unit(sub(shA, shB)), dp0 = unit(cross(tAx, ac0)), frontS = dot(dp0, cf) >= 0 ? 1 : -1;
      rig.armBack = rig.armBack || {}; for (const key of ['a', 'b']) { const hy = dot(sub(want[key].hand, seat), dp0) * frontS; rig.armBack[key] = rig.armBack[key] ? hy < -0.04 : hy < -0.2; }   // which way round an arm goes does not flip back and forth
      const fit = phi => { const c = Math.cos(phi), sn = Math.sin(phi), tAc = unit([ac0[0] * c + dp0[0] * sn, ac0[1] * c + dp0[1] * sn, ac0[2] * c + dp0[2] * sn]), tDp = unit(cross(tAx, tAc));
        const tors = (P, r) => { const d = sub(P, seat), t = dot(d, tAx); if (t < -0.12 || t > SLn + 0.07) return null;
          const k = clamp01(t / SLn), A = 0.15 + 0.035 * k + r, B = 0.1 + 0.012 * k + r, x = dot(d, tAc), y = dot(d, tDp), q = Math.hypot(x / A, y / B);
          if (q >= 1) return null; const g = q < 1e-4 ? [0, B * frontS] : [x / q, y / q];
          return { depth: (1 - q) * B, to: add(add(add(seat, tAx, t), tAc, g[0]), tDp, g[1]) }; };
        const res = { pen: 0, tAc };
        for (const key of ['a', 'b']) { const S = add(sho, tAc, key === 'a' ? SHOULDER : -SHOULDER); let hand = want[key].hand; const h0 = tors(hand, 0.05); if (h0) hand = h0.to;
          const pen = (el, hnd) => { let m = 0; for (const [P, r] of [[hnd, 0.04], [el, 0.045], [mix(el, hnd, 0.5), 0.04], [mix(S, el, 0.75), 0.045], [mix(S, el, 0.45), 0.02]]) { const h = tors(P, r); if (h && h.depth > m) m = h.depth; } return m; };
          let best = solve(S, hand, UPPER, FORE, want[key].pole), bp = pen(best[0], best[1]);
          if (bp > 0.004) { const side = rig.armBack[key] ? -frontS : frontS, out = key === 'a' ? 1 : -1;
            for (const [kd, ku, ko, ab] of (p.toeElAlt !== false && rig.elKv > 0.5 ? [[-0.3, -1, 0.35, 1], [-0.15, -1, 0.5, 1], [0, -1, 0.7, 1], [-0.6, -1, 0.5, 1]] : []).concat(p.elDownFirst === false ? [] : [[0.2, -1, 0.8], [0, -1, 1.2], [0.5, -1, 1]]).concat([[1, -0.5, 0.3], [1, -0.5, 0], [1, 0, 0], [1, 0.5, 0], [1, -1, 0.6], [0.5, -1, 1]]))   /* an arm that has to go round the trunk tries elbow down and out before elbow forward, which stuck up level with the shoulder */ { const pl = [0, 1, 2].map(i => tDp[i] * (ab ? frontS : side) * kd + tAx[i] * ku + tAc[i] * out * ko),   /* toeside hold: first try the elbow down beside the ribs, a little out and back */ c2 = solve(S, hand, UPPER, FORE, pl), p2 = pen(c2[0], c2[1]); if (p2 < bp - 0.002) { best = c2; bp = p2; if (bp <= 0.004) break; } } }
          res[key] = best; res.S = res.S || {}; res.S[key] = S; res.pen = Math.max(res.pen, bp); res['p' + key] = bp; }
        return res; };
      let r0 = fit(0), phi = 0;
      if (!p.armsThroughChest && !fallen && !gone && r0.pen > 0.004) {
        // He turns whichever way clears the arms with the least turning, and does not swap sides for a small gain.
        const prev = (rig.shTurn || 0) * 57.2958; let bestC = 1e9;
        for (let deg = -72; deg <= 72; deg += 6) { const r = fit(deg * Math.PI / 180), c = Math.max(r.pen, 0.004) + 0.00015 * Math.abs(deg - prev) + 0.00005 * Math.abs(deg); if (c < bestC) { bestC = c; phi = deg * Math.PI / 180; } }
      }
      phi = ease('shTurn', fallen || gone ? 0 : phi, 0.1);
      const use = p.armsThroughChest || fallen ? null : fit(phi);
      if (use) { for (let i = 0; i < 3; i++) { shA[i] = use.S.a[i]; shB[i] = use.S.b[i]; } joints.a = use.a; joints.b = use.b; s.armIn = use.pen; }
      else { joints.a = solve(shA, want.a.hand, UPPER, FORE, want.a.pole); joints.b = solve(shB, want.b.hand, UPPER, FORE, want.b.pole); s.armIn = r0.pen; }
      if (p.dbgHandle && s.dbgH && joints.a && joints.b) { const dt3 = (v, w) => v[0]*w[0]+v[1]*w[1]+v[2]*w[2], rel = q => [dt3(sub(q, seat), cf), dt3(sub(q, seat), sa), dt3(sub(q, seat), spine)]; { const up = unit(sub(sho, seat)), ax = unit(sub(shA, shB)), fw = unit(cross(ax, up)), fr2 = (dt3(fw, cf) < 0 && Math.abs(dt3(fw, cf)) > 0.2) ? [-fw[0], -fw[1], -fw[2]] : fw, q = (S, J, o) => J.map(P => [dt3(sub(P, S), fr2), dt3(sub(P, S), ax) * o, -dt3(sub(P, S), up)].map(v => Math.round(v * 100))); s.dbgH.armA = q(shA, joints.a, 1); s.dbgH.armB = q(shB, joints.b, -1); s.dbgH.hnd = q(sho, [handle, want.a.hand, want.b.hand], 1); s.dbgH.fwcf = dt3(fw, cf); }
      s.dbgH.A = joints.a.map(rel); s.dbgH.B = joints.b.map(rel); s.dbgH.shTurn = rig.shTurn; s.dbgH.heel = heel; s.dbgH.barTilt = Math.asin(Math.max(-1, Math.min(1, ba[2]))) * 57.3; s.dbgH.lean = Math.acos(Math.max(-1, Math.min(1, bodyLine[2]))) * 57.3; }
      { const tAc = unit(sub(shA, shB)), tDp = unit(cross(tAx, tAc)), u = unit(sub(car, handle)); let m = 0;      // how deep the rope runs inside the trunk on its way from the handle, for checks
        for (let t = 0.06; t <= 0.7; t += 0.04) { const d = sub(add(handle, u, t), seat), z = dot(d, tAx); if (z < -0.1 || z > SLn + 0.05) continue; const k = clamp01(z / SLn), q = Math.hypot(dot(d, tAc) / (0.15 + 0.035 * k), dot(d, tDp) / (0.1 + 0.012 * k)); if (q < 1) m = Math.max(m, (1 - q) * 0.1); }
        s.ropeIn = gone || wrapK > 0.3 ? 0 : m; }
    }
    const front = toCam(cf) > 0;                                          // chest faces the camera
    const bar = () => { if (!gone) line(add(handle, ba, 0.14), add(handle, ba, -0.14), 0.045, C.rope); };
    const wrapRope = () => { if (wrapK > 0.3 && !gone) { line(leadPt, wrapVia, 0.03, col); line(wrapVia, handle, 0.03, col); } };   // the turn of rope round the back
    const backToCam = toCam(cf) < 0;
    if (armsFirst) bar(); if (!backToCam) wrapRope();
    drawBody(buildBody({ seat, sho, head, face, shA, shB, hpA: joints[1][0], hpB: joints[-1][0], elA: joints.a[0], haA: joints.a[1], elB: joints.b[0], haB: joints.b[1],
      knA: joints[1][1], anA: joints[1][2], toeA: boots[1].toe, upA: boots[1].up, knB: joints[-1][1], anB: joints[-1][2], toeB: boots[-1].toe, upB: boots[-1].up }, lidOf(p)));
    if (!armsFirst) bar(); if (backToCam) wrapRope();
    // Left on the state for the engine: if the rider falls now, the ragdoll starts from exactly this pose.
    if (!fallen) s.pose = { t: s.time, sd, pts: [head, shA, shB, joints[1][0], joints[-1][0], joints.a[0], joints.b[0], joints.a[1], joints.b[1], joints[1][1], joints[-1][1], joints[1][2], joints[-1][2], add(add(bc, wd, 0.2), nr, 0.04)].map(tx), rope: tx(ropeFrom), car: [car[0], car[1], car[2]], board: [tx(add(bc, ax, 0.68)), tx(add(bc, ax, -0.68)), tx(add(add(bc, ax, 0.5), wd, 0.2)), tx(add(add(bc, ax, 0.5), wd, -0.2)), tx(add(add(bc, ax, -0.5), wd, 0.2)), tx(add(add(bc, ax, -0.5), wd, -0.2)), tx(bc)] };   // rope and board too, for checks that nothing passes through the line
    rig.handle = tx(handle); rig.handleV = [s.vx, s.vy, s.vz];
    if (!seenFromAbove) drawBoard();
  }

  // The fallen rider: the same body, drawn straight from the ragdoll's points. Whatever is under the water shows only faintly through it.
  const WP = { wl: 0, wGx: 0, wGy: 0, wVx: 0, cx: 0, vcx: 0 };
  function drawRag(R, car, wd) {
    const s = state, p = params, E = root.CablePhysics;
    const [head, shA, shB, hpA, hpB, elA, elB, haA, haB, knA, knB, ftA, ftB] = R;
    const seat = mix(hpA, hpB, 0.5), sho = mix(shA, shB, 0.5), spine = unit(sub(sho, seat));
    const cf = s.rag.cf, fr = [wd[0] * stance, wd[1] * stance, wd[2] * stance];
    WP.cx = s.cx; WP.vcx = s.vcx;
    const under = pt => (s.surface ? (s.surface(WP, pt[0], pt[1]), WP.wl) : E && s.features && s.features.length ? E.waterAt(s, pt[0], pt[1]) : 0) - pt[2];   // how far below the water a point is
    const DEEP = 0.3;
    const wline = (a, b, width, color) => {
      const da = under(a), db = under(b);
      if (da <= 0 && db <= 0) { line(a, b, width, color); return; }
      if (da > 0 && db > 0) { ctx.globalAlpha = DEEP; line(a, b, width, color); ctx.globalAlpha = 1; return; }
      const m = mix(a, b, da / (da - db));
      ctx.globalAlpha = DEEP; line(da > 0 ? a : b, m, width, color); ctx.globalAlpha = 1; line(da > 0 ? b : a, m, width, color);
    };
    const ball = (pt, rad, color) => { const q = pj(pt); if (!q) return; const d = under(pt); ctx.globalAlpha = d > rad ? DEEP : d > -rad ? 1 - (1 - DEEP) * (d + rad) / (2 * rad) : 1; ctx.fillStyle = color; ctx.beginPath(); ctx.arc(q[0], q[1], Math.max(1, rad * cam.f / q[2]), 0, 7); ctx.fill(); ctx.globalAlpha = 1; };
    // The handle has been let go: it carries on from the hands and is towed away.
    const away = add(car, [-1, 0, -1.2], Math.min(p.ropeLength, 4 + s.fallTime * 6)), k = Math.min(1, s.fallTime / 0.7), from = rig.handle ? add(rig.handle, rig.handleV, s.fallTime) : away;
    const handle = mix(from, away, k * k * (3 - 2 * k));
    line(handle, car, 0.03, tensionColor(0)); line(add(handle, [0, 1, 0], 0.14), add(handle, [0, 1, 0], -0.14), 0.045, C.rope);
    const cp = proj(car[0], car[1], car[2]); if (cp) { ctx.fillStyle = C.ink; ctx.fillRect(cp[0] - 3, cp[1] - 2, 6, 5); }
    const toCam = v => -(v[0] * cam.fx + v[1] * cam.fy + v[2] * (cam.fz || 0));
    const nrm = unit(cross(unit(sub(ftA, ftB)), wd));
    drawBody(buildBody({ seat, sho, head, shA, shB, hpA, hpB, elA, haA, elB, haB, knA, anA: ftA, toeA: fr, upA: nrm, knB, anB: ftB, toeB: fr, upB: nrm }, lidOf(p)),
      c => { const d = under(c); return d > 0.08 ? DEEP : d > -0.08 ? 1 - (1 - DEEP) * (d + 0.08) / 0.16 : 1; });
  }
  const draw = (s, p, car, o) => { state = s; params = p; stance = (o && o.stance) || 1; drawRider(car); draw.handle = s.pose && s.pose.rope ? s.pose.rope.slice() : null; };   // draw.handle: where the handle was drawn, for a page that wants to look down the rope
  return draw;
  }
  root.RiderView = { create, COLORS };
})(typeof self !== 'undefined' ? self : this);
