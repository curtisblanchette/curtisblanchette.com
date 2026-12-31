/* wake-core.js: the boat side of the shared physics engine. No drawing, no DOM.
 *
 * The rider, rope and board are NOT modelled here any more. They run on the same engine as cable riding
 * (physics.js, CablePhysics) in its boat mode. This file supplies what is particular to a boat: the boats, the
 * wake as waves the boat leaves in the lake (Track: they stay where they were made, keep spreading, and add up
 * where they cross, which is what makes a double up), the boat's driving (straight, or the turns that set up a
 * double up), the boat page's settings, and a thin Sim wrapper that steps the engine and reports jumps the way
 * the boat page shows them.
 *
 * Units are SI (m, kg, s, N, rad). Axes match Unreal: X forward (boat travel), Y right, Z up.
 * Unreal port: positions x 100 to get cm, no axis flip. Still water is z = 0.
 * Step with a fixed dt of 1/480 s (see STEP). Same inputs give the same run every time.
 *
 * Tags on numbers: [S] taken from a source, [D] derived from a source, [G] guess to tune by feel.
 */
(function (root) {
'use strict';
const E = root.CablePhysics || (typeof require !== 'undefined' ? require('./physics.js') : null);   // the shared engine
const G = 9.81, RHO = 1000, RHO_AIR = 1.2, STEP = E.STEP, D2R = Math.PI / 180;
const MPH = 0.44704, FT = 0.3048, LB = 0.45359237;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

const BOATS = {
  g23:  { name: 'Nautique G23', length: 7.09, beam: 2.59, dryMass: 2858, maxBallast: 1633 }, // [S] nautique.com
  t250: { name: 'Axis T250',    length: 7.62, beam: 2.59, dryMass: 2495, maxBallast: 2436 }, // [S] axiswake.com
};

const DEFAULTS = {
  boat: 'g23',
  boatSpeed: 22.5 * MPH,       // [S] 21-23 mph for jumping, advanced riders a little over
  ropeLength: 80 * FT,       // [S] intermediate 65-75 ft, advanced 75-85 ft. Tow point to handle
  ballast: 3600 * LB,        // [S] the G23's most ballast with extra tanks. The wake height tests carried 2,850 lb
  crewMass: 240,             // [G] three people
  riderMass: E.DEFAULTS.riderMass,             // [G]
  // rope
  ropeEA: 250000,            // [D] N. A Dyneema wakeboard line: 2,000 lb break (Airhead Dyneema line), stretching like 12-strand Dyneema, 0.46% at 10% of break and 0.70% at 20% (Samson AmSteel-Blue). About 10 cm per 1,000 N on an 80 ft line. Was 120000 ("plus arms"), which stretched 1.6 times a real line (Curtis: "check the line isn't stretching more than a true wake line")
  ropeDamping: 800,          // [G] N s/m. High, so the line and arms soak up a snatch and do not sling the rider
  handleLimit: 3500,         // [G] N, the handle is ripped away above this
  towHeight: 2.3,            // [G] m above the water at zero ballast
  towToTransom: 3.0,         // [G] m, tow point ahead of the transom
  // board
  boardLength: 1.42, boardWidth: 0.432, boardMass: 8, // [S] boat board: 142 cm, 17.0 in wide (Ronix One 142); mass includes boots and feet
  boardRocker: 0.061, boardRockerType: 1, boardFlex: 9, // [S] three-stage rocker, 2.4 in; stiff, so it barely hinges in a press (cable board 26 deg)
  trim: 6 * D2R,             // [G] running trim
  maxEdge: 45 * D2R,         // [G] full lean, the same as on cable (was 55 before the one edge model)
  turnRate: 4.5,             // [G] 1/s, how fast the board swings to a new heading
  maxHeading: 42 * D2R,      // [G] board heading the rider turns in to at once
  attack: 6 * D2R, headingLimit: 52 * D2R, // [G] angle the board leads the travel direction by on edge, and the most it can point across
  edgeBite0: 0.6, edgeBuild: 2.0, // [G] share of full lean reached at once, then seconds to build the rest
  edgeGrip: 0.85,             // [G] scales the push from lean
  driveAngle: 50 * D2R,      // [G] share of the lean push that drives the rider across, as an angle off the rope line
  liftShare: 1.0,            // [G] how much of the push is plain sideways lift, against the part aimed off the rope line
  loadCap: 1.3,              // [G] the most load, in body weights, the lean push can use (limits the spike on the wake's ramp)
  finDamp: 80,               // [G] N s/m, a flat board's resistance to sliding sideways
  edgeDrag: 0.3,             // [G] drag from spray off the edge, as a share of the lean push
  // legs
  legStand: 0.95, legCrouch: 0.58, legExtend: 1.08, // [G] m, board to centre of mass
  legK: 14000, legC: 1300,   // [G] N/m, N s/m
  absorb: 1.0, absorbTime: 0.5, // [G] how much of a bump the knees soak up (0 to 1), and the averaging time in s
  crouchSpeed: 0.8,          // [G] m/s, slow enough that bending the knees does not unweight the board
  popSpeed: 2.5,             // [G] m/s, how fast the legs can push out
  spinRate: 7.5,             // [G] rad/s a spin starts with off a fully tight line
  spinSlack: 100, spinTaut: 500, // [G] N of line tension that gives no spin, and a full one
  popHold: 0.3,              // [G] s, how long the legs stay pushed out after a pop
  popTrim: 14 * D2R, popTrimRate: 30, popTrimFade: 1.0, // [G] tail kick on a pop: extra nose-up angle, how fast it comes on (1/s), and the water rise speed (m/s) at which it is gone
  popBuffer: 0.3, popLead: 0.14, // [G] s, timing help for the pop, see step()
  // wake tuning
  wakeScale: 1.35, lipSharpness: 1.0,
  troughShare: 0.06,         // [G] share of wake height that sits below still water, beside the crest
  innerRise: 0.4, innerWidth: 0.8, // [G] climb from the belly to the crest as a share of wake height, and the inside face's width as a share of the crest's distance from the middle
  innerSharpness: 0,         // [G] 0 is a plain straight-ish inside face, 1 makes the inside face as sharp as the outside
  wakeSpread: 1.0,           // [G] 1.0 is the angle worked out from the 2.0 s period; Curtis settled on it at 22.5 mph
  // double up: the boat draws a P, one loop of 270 degrees back across its own wake at 90 degrees (Curtis; crossing angle [S] monstertower.com)
  dupAhead: 60,             // [G] m ahead of the boat that the first roller lies at the press: about 7 s before it reaches the rider
  dupAge: 280,              // [G] m the other boat has travelled since it crossed: old enough for three rollers per set, the same age the boat's own turn used to give
  rollerAmp: [0.5, 0.8, 1.0],  // [G] an old wake crest spreads into a set of three rollers one wavelength apart: their heights as shares of the crest's, outermost first. Riders call the third the steepest [S] alliancewake.com, wakeboardingmag.com
  rollerGap: [1.25, 1.1],      // [G] gaps between the rollers of a set, in wavelengths, outermost gap first. Wider than one wavelength, and widest on the outside: in an old wake the longer waves have run ahead of the shorter ones (Curtis, on even 6.6 m gaps: "They feel too tight slightly"). Now about 8.2 m and 7.2 m
  dupPeak: 1.0,              // [G] how much two crossing crests pile up beyond the plain sum of their heights; 0 is the plain sum. 1 makes the peak about twice the wake
  dupYawAccel: 0.5,          // [G] rad/s2, how fast the driver winds the wheel on and off
};

/* ---------- wake: the cross-section of the boat's waves, s metres back along the boat's track and y metres to the side ----------
 * Behind a boat running straight this is the whole wake, and it is fixed in the boat's frame. Track (below) lays the
 * same cross-section along wherever the boat has been, so the waves stay in the lake and carry on spreading. */
class Wake {
  constructor(p, boatSpeed) { this.set(p, boatSpeed); }
  set(p, U) {
    const b = BOATS[p.boat];
    U = Math.max(U, 4);
    this.U = U; this.p = p;
    this.mass = b.dryMass + p.ballast + p.crewMass;
    // 2.0 s period behind a G23 [S], so a 6.24 m deep water wavelength [D]. Scaled with hull length [G].
    this.lambda = G * 4 / (2 * Math.PI) * (b.length / 7.09);
    const c = Math.sqrt(G * this.lambda / (2 * Math.PI)), cg = c / 2;
    const cosN = Math.min(0.95, c / U), sinN = Math.sqrt(1 - cosN * cosN);
    this.tanSpread = p.wakeSpread * cg * sinN / (U - cg * cosN);     // [D] wave group angle: faster boat, narrower wake
    this.lambdaY = this.lambda / sinN;                // wavelength along a sideways cut
    this.rollOff = [0]; this.rollW = [this.lambdaY]; for (let k = 1; k < this.p.rollerAmp.length; k++) { const g = (this.p.rollerGap[k - 1] || 1) * this.lambdaY; this.rollOff.push(this.rollOff[k - 1] + g); this.rollW.push(g); }   // where each roller of an old set sits inside the crest line, and how wide it is
    this.y0 = 0.3 * b.beam;                           // [G] half width at the transom
    // 1.1 ft at 100 ft for a G23 with 2,850 lb at 21-23 mph [S]; decay with distance^(-1/3) [S];
    // height in proportion to boat weight (linear waves) [D]; slow shrink with speed [G].
    const refMass = 2858 + 2850 * LB + 240;
    this.hRef = 0.335 * p.wakeScale * (this.mass / refMass) * Math.sqrt(22.2 * MPH / U);
    this.firm = smooth(17 * MPH, 22 * MPH, U);        // [S] mushy below about 21 mph; the curve is a guess
    this.washStart = 24 * Math.pow(U / (23 * MPH), 1.5); // [G] metres behind the transom before the lip crumbles
  }
  crestY(s) { return this.y0 + Math.max(0, s) * this.tanSpread; }
  height(s) { return this.hRef * Math.cbrt(30.48 / Math.max(1, this.crestY(s))) * smooth(-1, 6, s); }
  clean(s) { return this.firm * (1 - 0.8 * smooth(this.washStart, this.washStart + 10, s)); }
  /* water height at s metres behind the transom and y metres to the right */
  z(s, y) {
    if (s < -1) return 0;
    const z0 = this.z1(s, y), m = smooth(40, 90, s);
    if (m <= 0) return z0;
    // An old crest is a group of waves, and a group spreads out as it travels: by the time the boat comes back to it,
    // it is a set of rollers a wavelength apart, the outermost on the old crest line and the rest inside it.
    const A = this.p.rollerAmp, yc = this.crestY(s), L = this.lambdaY, n = Math.abs(y) - yc, top = (1 - this.p.troughShare) * this.height(s);
    let z = z0 * lerp(1, A[0], m);
    for (let k = 1; k < A.length; k++) {
      const Wk = this.rollW[k], d = n + this.rollOff[k]; if (d <= -Wk / 2 || d >= Wk / 2) continue;
      const c = Math.cos(Math.PI * d / Wk); z += m * A[k] * top * c * c * smooth(0, L, yc - this.rollOff[k] - 0.5 * L);   // no room for it until the wake is wide enough
    }
    return z;
  }
  /* the single crest: all there is behind the boat, out to where a rider goes */
  z1(s, y) {
    const yc = this.crestY(s), H = this.height(s), q = this.clean(s);
    const n = Math.abs(y) - yc, r = lerp(0.3, 0.1, q);
    const m = Math.sqrt(n * n + r * r) - r;           // rounds the lip
    const pow = lerp(1.4, 2.6, q) * this.p.lipSharpness;  // [G] higher puts more of the rise next to the lip
    const top = (1 - this.p.troughShare) * H, low = -this.p.troughShare * H;
    if (n >= 0) {                                     // outer face: the ramp you ride up
      const u = m / (0.5 * this.lambdaY);
      if (u < 1) return top - H * (1 - Math.pow(1 - u, pow));
      const e = u - 1;
      return low * (1 - smooth(0, 1.5, e));             // the trough fades back to flat water, no second roller
    }
    // inside: a gentle face down to the belly between the two crests. The belly sits innerRise of the
    // wake's height below the crest, so breaking out from the middle is a shorter climb than the outside ramp.
    // Far behind the boat the raised table between the two crests has drained away, and each crest is a roller by itself.
    const wi = Math.min(this.p.innerWidth * yc, 0.45 * this.lambdaY), u = m / wi, rise = lerp(this.p.innerRise * H, top, smooth(40, 90, s));
    if (u < 1) return top - rise * (1 - Math.pow(1 - u, 1 + (pow - 1) * this.p.innerSharpness)) * smooth(0, 1, u) - rise * u * (1 - smooth(0, 1, u));
    return top - rise;
  }
  /* 0 clean water .. 1 white water */
  foam(s, y) {
    if (s < -1) return 0;
    const yc = this.crestY(s), a = Math.abs(y), n = a - yc;
    const prop = Math.exp(-Math.pow(a / (0.8 + 0.03 * s), 2)) * Math.exp(-s / 22);
    const curl = Math.exp(-Math.pow((n - 0.5) / 0.7, 2)) * (1 - smooth(4, 15, s));
    // An old roller is smooth again. What shows is the light catching the crest of each roller of the set, so they can be read from a distance.
    const m = smooth(40, 90, s), A = this.p.rollerAmp; let lip = Math.exp(-Math.pow(n / 0.5, 2)) * (1 - this.clean(s)) * (1 - m);
    if (m > 0) for (let k = 0; k < A.length; k++) { if (yc - this.rollOff[k] - 0.5 * this.lambdaY > 0) lip = Math.max(lip, m * 0.5 * A[k] * Math.exp(-Math.pow((n + this.rollOff[k]) / 0.7, 2))); }
    return clamp(Math.max(prop, curl, lip), 0, 1);
  }
}

/* ---------- track: where the boat has been, which is where its waves are ----------
 * Wave physics, kept to what a rider feels. A boat's wake is the edge of the waves it has made: each stretch of water
 * the boat passes sends a wave out to each side, which travels on across the lake at the group speed whatever the
 * boat does next. Behind a straight running boat those waves line up into the two wake crests, at the angle Wake
 * works out. So the wake is not attached to the boat: it lies along the boat's track, s metres of boat travel old,
 * with its crests crestY(s) out to each side and still spreading. When the boat turns and crosses its own track, the
 * old crests are still there as rollers. Waves this small pass through each other and their heights add (linear
 * superposition), so where an old roller runs through the new wake the two stack up: a double up.
 * The track is a line of samples; a point's water height is the sum over every stretch of track that passes near it. */
const T_DS = 2.5, T_CAP = 180, T_COARSE = 4, T_MAXB = 6;   // a sample every 2.5 m of boat travel, 450 m kept (45 s at 22.5 mph)
class Track {
  constructor(x, y, yaw) {
    this.X = new Float64Array(T_CAP + 2); this.Y = new Float64Array(T_CAP + 2); this.HX = new Float64Array(T_CAP + 2); this.HY = new Float64Array(T_CAP + 2);
    this.L = new Float64Array(T_CAP + 2); this.K = new Float64Array(T_CAP + 2); this.D2 = new Float64Array(T_CAP + 2);
    this.bS = new Float64Array(T_MAXB); this.bY = new Float64Array(T_MAXB); this.bHx = new Float64Array(T_MAXB); this.bHy = new Float64Array(T_MAXB); this.bW = new Float64Array(T_MAXB);
    // As if the boat had been running straight for a long while: the wake is already there at the start of a run.
    const hx = Math.cos(yaw), hy = Math.sin(yaw); this.n = T_CAP;
    for (let i = 0; i < T_CAP; i++) { const d = (T_CAP - 1 - i) * T_DS; this.X[i] = x - hx * d; this.Y[i] = y - hy * d; this.HX[i] = hx; this.HY[i] = hy; this.L[i] = -d; this.K[i] = 0; }
    this.span = (T_CAP - 1) * T_DS;
  }
  get len() { return this.L[this.n - 1]; }             // metres the boat has travelled; the last sample is the boat itself
  /* the boat is now at x, y heading yaw; curv is its turn in rad per metre, positive to the right */
  advance(x, y, yaw, curv) {
    let n = this.n;
    if (Math.hypot(x - this.X[n - 2], y - this.Y[n - 2]) >= T_DS) {   // the live sample is left behind as a fixed one, and a new live one starts
      if (n > T_CAP) { for (const a of [this.X, this.Y, this.HX, this.HY, this.L, this.K]) a.copyWithin(0, 1, n); n--; }
      this.n = ++n;
    }
    const k = n - 1; this.X[k] = x; this.Y[k] = y; this.HX[k] = Math.cos(yaw); this.HY[k] = Math.sin(yaw); this.L[k] = this.L[k - 1] + Math.hypot(x - this.X[k - 1], y - this.Y[k - 1]); this.K[k] = curv;
  }
  /* Every stretch of track near the point: how far back along the track it is (bS, from the boat), how far to the
   * side (bY, right is positive), the track's direction there (bHx, bHy) and a weight (bW). Returns how many. */
  find(px, py, y0, tan) {
    const N = this.n, X = this.X, Y = this.Y, HX = this.HX, HY = this.HY, L = this.L, D2 = this.D2, Lh = L[N - 1];
    let nb = 0, pp = 1e30, p = 1e30, pi = -1;
    // coarse pass from the old end to the boat; a stretch of track shows up as a dip in the distance
    for (let i = (N - 1) % T_COARSE; ; i += T_COARSE) {
      let d = 1e30;
      if (i < N) { const dx = px - X[i], dy = py - Y[i]; d = dx * dx + dy * dy; }
      if (pi >= 0 && p <= pp && p < d) {
        const reach = y0 + (Lh - L[pi]) * tan + 16;
        if (p < reach * reach && nb < T_MAXB) {
          // the nearest sample of this stretch, then the exact foot of the perpendicular on the segment beside it
          let j = pi, bd = p;
          for (let q = Math.max(0, pi - T_COARSE + 1); q <= Math.min(N - 1, pi + T_COARSE - 1); q++) { const dx = px - X[q], dy = py - Y[q], e = dx * dx + dy * dy; if (e < bd) { bd = e; j = q; } }
          let a = (px - X[j]) * HX[j] + (py - Y[j]) * HY[j], A = a >= 0 ? j : j - 1;
          let hx = 0, hy = 0, qx = 0, qy = 0, Lp = 0, kk = 0, ok = true;
          if (A >= N - 1) { hx = HX[j]; hy = HY[j]; qx = X[j] + hx * a; qy = Y[j] + hy * a; Lp = L[j] + a; kk = this.K[j]; }   // ahead of the boat: straight on
          else if (A < 0) ok = false;
          else {
            const B = A + 1, aA = (px - X[A]) * HX[A] + (py - Y[A]) * HY[A], aB = (px - X[B]) * HX[B] + (py - Y[B]) * HY[B], sl = L[B] - L[A] || 1e-9;
            let u = aA - aB > 1e-9 ? aA / (aA - aB) : 0.5; u = u < 0 ? 0 : u > 1 ? 1 : u;
            for (let it = 0; it < 2; it++) {
              hx = HX[A] + (HX[B] - HX[A]) * u; hy = HY[A] + (HY[B] - HY[A]) * u; const hn = Math.hypot(hx, hy) || 1; hx /= hn; hy /= hn;
              qx = X[A] + (X[B] - X[A]) * u; qy = Y[A] + (Y[B] - Y[A]) * u;
              if (it) break;
              u += ((px - qx) * hx + (py - qy) * hy) / sl; u = u < 0 ? 0 : u > 1 ? 1 : u;
            }
            Lp = L[A] + sl * u; kk = this.K[A] + (this.K[B] - this.K[A]) * u;
          }
          if (ok) {
            const s = Lh - Lp, yl = -(px - qx) * hy + (py - qy) * hx;
            let dup = false; for (let b = 0; b < nb; b++) if (Math.abs(this.bS[b] - s) < 4) dup = true;
            // Inside a turn the waves run together toward the middle of the circle; this simple picture has no answer
            // there, so a wave fades out before it gets that far in. Very old waves fade out at the end of the track.
            const w = (1 - smooth(0.6, 0.95, yl * kk)) * (1 - smooth(0.86 * this.span, 0.97 * this.span, s));
            if (!dup && w > 0 && Math.abs(yl) < y0 + Math.max(0, s) * tan + 12) { this.bS[nb] = s; this.bY[nb] = yl; this.bHx[nb] = hx; this.bHy[nb] = hy; this.bW[nb] = w; nb++; }
          }
        }
      }
      if (i >= N) break;
      pp = p; p = d; pi = i;
    }
    // A second wake laid across this one (Sim.doubleUp): its stretches near the point join the boat's own, so they add up,
    // pile at the crossing and are counted as rollers by the same code.
    const o = this.other;
    if (o) { const m = o.find(px, py, y0, tan); for (let b = 0; b < m && nb < T_MAXB; b++, nb++) { this.bS[nb] = o.bS[b]; this.bY[nb] = o.bY[b]; this.bHx[nb] = o.bHx[b]; this.bHy[nb] = o.bHy[b]; this.bW[nb] = o.bW[b]; } }
    return nb;
  }
}

/* ---------- simulation: the shared engine in boat mode ---------- */
// Engine settings for boat riding. Everything not listed here is the engine's own default, shared with cable.
function engineParams(p, wake) {
  const b = BOATS[p.boat], sink = p.ballast / (RHO * b.length * b.beam * 0.8);
  // One rider for both modes (Curtis, 2026-12-25). The boat sets only its board, its tow point, its rope, the rider's
  // weight and its setting. Every rider value (legs, crouch, pop, grip, spin, raley, edge) is the engine's own.
  return Object.assign({}, E.DEFAULTS, {
    boat: 1, features: 0, lineUp: 0, twoTower: 0, circle: 0,                                  // the setting: open water behind a boat
    cableSpeed: p.boatSpeed * 3.6, cableHeight: p.towHeight - sink,                           // tow point
    ropeLength: p.ropeLength, ropeK: p.ropeEA / p.ropeLength, ropeC: p.ropeDamping,           // rope
    boardMass: p.boardMass, boardLength: p.boardLength, boardWidth: p.boardWidth, boardRocker: p.boardRocker, boardRockerType: p.boardRockerType, boardFlex: p.boardFlex, fins: 1, finHold: 0.6,   // board: finned, so it tracks
    riderMass: p.riderMass,
    // Feel sliders on the boat page. Their defaults are the engine's values; they are tuning tools, not a second rider.
    edgeBite0: p.edgeBite0, edgeBuild: p.edgeBuild, turnRate: p.turnRate, maxHeading: p.maxHeading / D2R, headingLead: p.attack / D2R, headingLimit: p.headingLimit / D2R,
    leanGrip: p.edgeGrip, driveAngle: p.driveAngle / D2R, liftShare: p.liftShare, loadCap: p.loadCap, finDamp: p.finDamp, edgeDrag: p.edgeDrag,
    boardTrim: p.trim / D2R, edgeMax: p.maxEdge / D2R,
  }, p.engine || {});
}
class Sim {
  constructor(params) {
    this.p = Object.assign({}, DEFAULTS, params);
    this.input = E.createInput(); this._l = {}; this._w = {}; this._z = new Float64Array(8); this._r = new Float64Array(8);
    this.reset();
  }
  reset() {
    const p = this.p;
    this.wake = new Wake(p, p.boatSpeed);
    this.ep = engineParams(p, this.wake);
    // The water as the engine sees it: height, slope, and how fast the height is changing at that spot (wZt), since
    // the waves move. `ahead` asks for the water that many seconds from now (the pop timing help looks ahead).
    const self = this;
    this.track = null; this.yaw = 0; this.yawRate = 0; this.plan = null;
    this.surfaceFn = (o, x, y, ahead) => {
      const tr = self.track;
      // The engine has already moved the tow point this step; the track's last sample is one step behind it.
      const lead = tr && o.cx !== undefined ? (o.cx - tr.X[tr.n - 1]) * tr.HX[tr.n - 1] + ((o.cy === undefined ? tr.Y[tr.n - 1] : o.cy) - tr.Y[tr.n - 1]) * tr.HY[tr.n - 1] : 0;
      self.water(x, y, tr ? lead + (ahead || 0) * p.boatSpeed : o.cx - x, o, true);
      o.wVx = p.boatSpeed * Math.cos(self.yaw); o.wVy = p.boatSpeed * Math.sin(self.yaw);
    };
    this.s = E.createSettledState(this.ep, this.surfaceFn);
    this.track = new Track(this.s.cx, 0, 0);
    this.t = 0; this.boat = { x: 0, y: 0, yaw: 0, v: p.boatSpeed };
    this.rider = { legRest: p.legStand }; this.out = { tension: 0, slack: false, foam: 0 };
    this.air = null; this.onWater = true; this.fallen = null; this.jumps = this.s.jumps;
    this.events = []; this.lastJump = null; this.peakTension = 0;
    this.sync();
  }
  /* call after changing speed, ballast, boat or wake tuning. Rope length can change live. */
  retune() { this.wake.set(this.p, this.p.boatSpeed); Object.assign(this.ep, engineParams(this.p, this.wake)); }
  /* The water at a point of the lake: every stretch of the boat's track near it adds its wave (Track). Fills o with
   * the height wl and, when `slopes` is set, the slopes wGx, wGy and the rate of change wZt; when `foam` is set, o.foam.
   * `lead` is how far the boat is ahead of the track's last sample (before the track exists: how far the point is
   * behind the tow point of a boat running straight along x). */
  water(x, y, lead, o, slopes, foam) {
    const w = this.wake, tr = this.track, tT = this.p.towToTransom, U = this.p.boatSpeed, e = 0.02;
    let wl = 0, gx = 0, gy = 0, zt = 0, fm = 0, old = 0;
    const nb = tr ? tr.find(x, y, w.y0, w.tanSpread) : 1;
    for (let b = 0; b < nb; b++) {
      const sb = (tr ? tr.bS[b] + lead : lead) - tT, yl = tr ? tr.bY[b] : y, hx = tr ? tr.bHx[b] : 1, hy = tr ? tr.bHy[b] : 0, k = tr ? tr.bW[b] : 1;
      wl += k * w.z(sb, yl); old = Math.max(old, k * smooth(40, 90, sb));
      if (slopes) {
        const zs = k * (w.z(sb + e, yl) - w.z(sb - e, yl)) / (2 * e), zy = k * (w.z(sb, yl + e) - w.z(sb, yl - e)) / (2 * e);
        gx += -zs * hx - zy * hy; gy += -zs * hy + zy * hx; zt += U * zs;   // further back along the track is older water: the pattern follows the boat
      }
      if (foam) fm = Math.max(fm, k * w.foam(sb, yl));
    }
    // Two crests crossing. Their heights add (above); steep crests also pile up into a peak where they meet, the V a
    // rider aims for [S] surfertoday.com: the double up is far bigger than the wake. That part is a guess, scaled by dupPeak.
    if (nb > 1 && this.p.dupPeak > 0) {
      const pk = this.peak(nb, lead); wl += pk;
      if (slopes && pk > 1e-4) {
        const d = 0.05, dl = 0.05;
        gx += (this.peakAt(x + d, y, lead) - this.peakAt(x - d, y, lead)) / (2 * d); gy += (this.peakAt(x, y + d, lead) - this.peakAt(x, y - d, lead)) / (2 * d);
        zt += U * (this.peakAt(x, y, lead + dl) - this.peakAt(x, y, lead - dl)) / (2 * dl);
      }
    }
    o.wOld = old;   // how much of the water here is an old wake that has spread into rollers (0 to 1): the rider pumps those, not the boat's own wake
    o.wl = wl; if (slopes) { o.wGx = gx; o.wGy = gy; o.wZt = zt; } if (foam) o.foam = fm;
    return wl;
  }
  /* the extra height where crests cross, from the stretches of track the last find() left: for each pair, the mean of
   * the two heights times how near each is to its own crest, so it is only there at the crossing of two crests */
  peak(nb, lead) {
    const w = this.wake, tr = this.track, tT = this.p.towToTransom, Z = this._z, R = this._r; let sum = 0;
    for (let b = 0; b < nb; b++) { const sb = tr.bS[b] + lead - tT, z = tr.bW[b] * w.z(sb, tr.bY[b]), H = (1 - this.p.troughShare) * w.height(sb); Z[b] = z > 0 ? z : 0; R[b] = H > 0.02 ? Math.min(1, Z[b] / H) : 0; }
    for (let a = 0; a < nb; a++) for (let b = a + 1; b < nb; b++) sum += Math.sqrt(Z[a] * Z[b]) * R[a] * R[b];
    return this.p.dupPeak * sum;
  }
  peakAt(x, y, lead) { const w = this.wake, nb = this.track.find(x, y, w.y0, w.tanSpread); return nb > 1 ? this.peak(nb, lead) : 0; }
  /* Boat frame: how far a point is behind the transom along the boat's heading (s), and how far to its right (y). */
  local(x, y, o) {
    const c = Math.cos(this.yaw), sn = Math.sin(this.yaw), dx = x - this.s.cx, dy = y - this.s.cy;
    o = o || {}; o.s = -(dx * c + dy * sn) - this.p.towToTransom; o.y = -dx * sn + dy * c; return o;
  }
  world(s, y, o) {   // the other way: from the boat frame to the lake
    const c = Math.cos(this.yaw), sn = Math.sin(this.yaw), f = -(s + this.p.towToTransom);
    o = o || {}; o.x = this.s.cx + f * c - y * sn; o.y = this.s.cy + f * sn + y * c; return o;
  }
  sOf(x, y) { return this.local(x, y === undefined ? this.s.cy : y, this._l).s; }
  surface(x, y) { return this.water(x, y, 0, this._w); }
  sample(x, y, o) { this.water(x, y, 0, o, false, true); return o; }   // height and foam together, for drawing
  towPoint() { return { x: this.s.cx, y: this.s.cy, z: this.ep.cableHeight }; }
  /* ---- double up ----
   * Curtis, 2026-12-31: "Remove the boat turn and just send wake rollers at the rider at 90 when pushing the button".
   * The boat drives straight on. The press lays a second wake across the lake ahead, at 90 degrees to the boat's line:
   * the wake of a boat like this one that crossed there a while ago (dupAge metres of travel since), so it has spread
   * into its sets of three rollers. It is a Track like the boat's own and goes through the same sums, so the rollers
   * keep travelling, add to the boat's wake and pile up where the crests cross. The boat reaches the first roller about
   * dupAhead metres on.
   * side: which way that other boat went, -1 to the left across the bow, 1 to the right; left out, toward the rider's side. */
  doubleUp(side) {
    if (this.plan || this.fallen) return false;
    side = side || (this.rider.ly > 1 ? 1 : -1);
    const p = this.p, c = Math.cos(this.yaw), sn = Math.sin(this.yaw), hx = -sn * side, hy = c * side;   // across the boat's line
    const far = p.dupAhead + this.wake.crestY(p.dupAge) + this.wake.rollOff[this.wake.rollOff.length - 1];   // the other boat's line: beyond its nearest roller
    const gx = this.s.cx + c * far + hx * p.dupAge, gy = this.s.cy + sn * far + hy * p.dupAge;
    const g = new Track(gx, gy, Math.atan2(hy, hx)); g.hx = hx; g.hy = hy;
    this.track.other = g;
    this.plan = { side, dir: 0, phase: 3, left: 0, t: 0, state: 'rollers', yaw0: this.yaw, r: null };
    this.events.push({ type: 'doubleup', side });
    return true;
  }
  drive(dt) {
    const pl = this.plan, p = this.p; this.yawRate = 0; if (!pl) return;
    pl.t += dt;
    // the other boat keeps going, so its wake keeps ageing and its rollers keep spreading,
    // until it nears the age where the Track lets old waves fade: the far set must still be there when the rider gets to it
    const g = this.track.other; if (g && pl.t * p.boatSpeed < 0.84 * g.span - p.dupAge) { const k = g.n - 1, d = p.boatSpeed * dt; g.advance(g.X[k] + g.hx * d, g.Y[k] + g.hy * d, Math.atan2(g.hy, g.hx), 0); }
    // Over once both sets of rollers are behind the rider.
    const r = this.rollers(); pl.r = r;
    if (pl.t > 60 || (pl.t > 3 && (!r || r.d[r.d.length - 1] < -12))) { this.plan = null; this.endT = 0; }
  }
  /* true when the rider is on one of the old wake's rollers (within 3 m of its crest) */
  onRoller() { const r = this.plan && this.plan.state === 'rollers' && this.rollers(); return !!r && r.d.some(v => Math.abs(v) < 3); }
  /* The old wake's two crests, as the rider meets them after the turn: metres still to go (d) and seconds (t) for each,
   * nearest first, and their height (h). Negative once passed. Null when no old wake lies across the boat's course. */
  rollers() {
    const tr = this.track, w = this.wake, s = this.s, c = Math.cos(this.yaw), sn = Math.sin(this.yaw), A = this.p.rollerAmp, L = w.lambdaY;
    const nb = tr.find(s.x, s.y, w.y0, w.tanSpread + 0.5);   // reach well past the old crests
    let best = null;
    for (let b = 0; b < nb; b++) {
      const dir = -tr.bHy[b] * c + tr.bHx[b] * sn;           // how squarely the boat is crossing that stretch of track: 1 or -1 is 90 degrees
      if (tr.bS[b] < 60 || Math.abs(dir) < 0.6) continue;
      const sb = tr.bS[b] - this.p.towToTransom, yc = w.crestY(sb), g = Math.sign(dir), yl = tr.bY[b] * g;   // g: which way across the old track the boat is heading
      if (best && sb >= best.s) continue;
      const cg = w.tanSpread * this.p.boatSpeed, v = Math.max(3, s.vx * c + s.vy * sn), H = w.height(sb) * tr.bW[b], d = [], t = [], h = [];
      // the near set comes toward the rider outermost roller first; the far set is caught up from behind, innermost first
      for (let k = 0; k < A.length; k++) { d.push(-yc + w.rollOff[k] - yl); t.push(d[k] / (v + cg)); h.push(H * A[k]); }
      for (let k = A.length - 1; k >= 0; k--) { const q = yc - w.rollOff[k] - yl; d.push(q); t.push(q / Math.max(1, v - cg)); h.push(H * A[k]); }
      best = { d, t, h, s: sb, n: A.length, lx: -this.rider.lx };
    }
    return best;
  }

  // Copy the engine's state into the names the boat page reads.
  sync() {
    const s = this.s, r = this.rider, o = this.out;
    this.boat.x = s.cx; this.boat.y = s.cy; this.boat.yaw = this.yaw; this.boat.v = Math.hypot(s.vcx, s.vcy);
    // Boat frame: ly is metres to the right of the boat's line, vly the speed that way. On a straight run from the start these are y and vy.
    const bc = Math.cos(this.yaw), bs = Math.sin(this.yaw);
    r.ly = -(s.x - s.cx) * bs + (s.y - s.cy) * bc; r.vly = -s.vx * bs + s.vy * bc; r.lx = (s.x - s.cx) * bc + (s.y - s.cy) * bs;
    r.x = s.x; r.y = s.y; r.z = s.z; r.bz = s.zb; r.vx = s.vx; r.vy = s.vy; r.vz = s.vz; r.bvz = s.vbz;
    r.heading = s.yaw; r.edge = s.edge; r.trim = s.pitch === undefined ? s.trim : s.pitch; r.spin = s.spin; r.spinV = s.spinV;
    r.passT = s.passT === undefined ? 9 : s.passT; r.poke = s.pokeB || 0; r.handOff = s.handOff || 0; r.pullBack = s.pullBack || 0;
    o.tension = s.tension; o.slack = s.slack > 0; o.normal = s.waterLoad; o.drag = s.drag; o.legForce = s.legForce;
    o.depth = s.wl - s.zb; o.surface = s.wl; o.speed = Math.hypot(s.vx, s.vy); o.legLength = s.z - s.zb;
    o.s = -r.lx - this.p.towToTransom; o.crestY = this.wake.crestY(o.s); o.foam = this.wake.foam(o.s, r.ly);
    o.spinTaut = clamp((s.tension - this.ep.spinSlack) / (this.ep.spinTaut - this.ep.spinSlack), 0, 1);
    this.onWater = !s.airborne; this.fallen = s.fallen || null;
  }
  /* input: edge -1..1 (left..right), load bool (bend knees; letting go is the pop), trim -1..1 (nose..tail), spin -1..1 */
  step(input, dt = STEP) {
    const s = this.s, i = this.input, ep = this.ep, p = this.p, edge = clamp(input.edge || 0, -1, 1), trim = clamp(input.trim || 0, -1, 1);
    if (input.steer !== undefined) Object.assign(i, input);   // the engine's own input, from CablePhysics.controls: passed whole, so a new control (grabs were lost here) reaches the rider in both modes
    else {                                            // the demo pilot's and the tests' older names for the same things
      i.steer = edge; i.crouch = !!input.load; i.spin = clamp(input.spin || 0, -1, 1); i.flip = clamp(input.flip || 0, -1, 1);
      i.weight = trim;                                  // nose foot or tail foot: a press or a manual, as on cable
      i.lean = trim;                                    // with an edge held, back is pulling against the rope, forward eases off
    }
    ep.cableSpeed = this.p.boatSpeed * 3.6; ep.ropeLength = this.p.ropeLength; ep.ropeK = this.p.ropeEA / this.p.ropeLength;
    const wasAir = s.airborne, wasFallen = !!s.fallen, jumps = s.jumps;
    this.drive(dt); s.towYaw = this.yaw;                 // the driver: straight on, or the turns of a double up
    E.step(s, i, ep, dt);
    this.track.advance(s.cx, s.cy, this.yaw, 0);
    if (!this.plan && this.track.other) { this.endT = (this.endT || 0) + dt; if (this.endT > 6) this.track.other = null; }   // the crossing wake is left in the lake a little longer, then is far behind and forgotten
    this.t += dt; this.sync();
    const r = this.rider, o = this.out;
    if (o.tension > this.peakTension) this.peakTension = o.tension;
    /* take off, landing and falls, reported the way the boat page shows them */
    if (s.airborne && !wasFallen) {                  // a fallen rider tumbling over the water is not a jump
      if (!this.air) this.air = { t: 0, dup: this.onRoller(), y: r.ly, yc: o.crestY, vy: r.vly, top: 0, clear: 0, tension: s.takeoffTension, asked: i.spin };
      const a = this.air; a.t = s.airTime; a.top = Math.max(a.top, r.bz); a.clear = Math.max(a.clear, -o.depth);
    } else if (this.air) {
      const a = this.air; this.air = null;
      if (!wasFallen && (s.jumps > jumps || a.t > 0.3)) {
        const side = Math.sign(a.y) || 1, end = r.ly * side, fromWake = Math.abs(a.y) > a.yc - 1.6 && Math.abs(a.y) < a.yc + 1.2;
        let kind = 'air';
        if (fromWake && a.vy * side < 0) kind = end < -(o.crestY - 0.15) ? 'wake to wake' : 'came up short';
        const spin = s.last.spin || 0;
        const j = { kind, doubleUp: fromWake && a.dup, spin, flip: s.last.flip || 0, flipKind: s.last.flipKind || '', raley: s.last.raley || 0, name: s.last.name || '', passes: Math.floor(Math.abs(spin) / 360), asked: a.asked, taut: clamp((a.tension - ep.spinSlack) / (ep.spinTaut - ep.spinSlack), 0, 1),
          airtime: a.t, top: a.top, clear: a.clear, distance: Math.abs(r.ly - a.y), lateral: Math.abs(a.vy), impact: s.impactSpeed, takeoffY: a.y, landY: r.ly, crestY: o.crestY, peakLeg: 0, t: this.t };
        const keep = kind === 'air' && this.lastJump && this.lastJump.kind !== 'air' && this.t - this.lastJump.t < 2;
        if (!keep) this.lastJump = j;
        this.events.push({ type: 'land', jump: j });
      }
    }
    if (s.fallen && !wasFallen) this.events.push({ type: 'fall', why: s.fallen });
  }
}

/* ---------- a scripted rider that uses the same inputs as a player ---------- */
class DemoPilot {
  constructor(side = 1, wide = 10.5, release = 0.18, cutEdge = 1) { this.side = side; this.wide = wide; this.release = release; this.cutEdge = cutEdge; this.phase = 'out'; this.t = 0; }
  input(sim, dt) {
    const r = sim.rider, y = r.ly * this.side, vy = -r.vly * this.side, yc = sim.out.crestY || 4;
    this.t += dt;
    const go = ph => { this.phase = ph; this.t = 0; };
    if (this.phase === 'out') {
      if (y > this.wide || (this.t > 6 && y > yc + 3)) go('turn');
      return { edge: this.side * 0.55 };
    }
    if (this.phase === 'turn') { if (this.t > 0.8) go('cut'); return { edge: 0 }; }
    if (this.phase === 'cut') {
      const toLip = (y - yc) / Math.max(1, vy);
      if (toLip < this.release) go('pop');
      return { edge: -this.side * this.cutEdge * lerp(0.45, 1, Math.min(1, this.t / 0.9)), load: this.release > 0 && toLip < this.release + 0.5 };
    }
    if (this.phase === 'pop') { if (y < yc - 0.3 || this.t > 0.7) go('fly'); return { edge: -this.side * this.cutEdge }; }
    if (this.phase === 'fly') { if (this.t > 0.3 && sim.onWater && y < 0) go('ride'); return { edge: 0 }; }
    if (this.t > 1.6) go('done');
    return { edge: 0 };
  }
}

const api = { Sim, Wake, Track, engineParams, engine: E, DemoPilot, BOATS, DEFAULTS, STEP, MPH, FT, LB, G, D2R, clamp, lerp, smooth };
if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.WakeCore = api;
})(typeof self !== 'undefined' ? self : this);
