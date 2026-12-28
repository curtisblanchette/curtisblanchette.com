/* wake-core.js: the boat side of the shared physics engine. No drawing, no DOM.
 *
 * The rider, rope and board are NOT modelled here any more. They run on the same engine as cable riding
 * (physics.js, CablePhysics) in its boat mode. This file supplies what is particular to a boat: the boats, the
 * wake as a water surface that travels with the boat, the boat page's settings, and a thin Sim wrapper that
 * steps the engine and reports jumps the way the boat page shows them.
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
  ropeEA: 120000,            // [G] N. Low stretch line plus arms: 1,000 N gives about 0.2 m on an 80 ft line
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
  popBuffer: 1.2, popLead: 0.14, // [G] s, timing help for the pop, see step()
  // wake tuning
  wakeScale: 1.35, lipSharpness: 1.0,
  troughShare: 0.06,         // [G] share of wake height that sits below still water, beside the crest
  innerRise: 0.4, innerWidth: 0.8, // [G] climb from the belly to the crest as a share of wake height, and the inside face's width as a share of the crest's distance from the middle
  innerSharpness: 0,         // [G] 0 is a plain straight-ish inside face, 1 makes the inside face as sharp as the outside
  wakeSpread: 1.0,           // [G] 1.0 is the angle worked out from the 2.0 s period; Curtis settled on it at 22.5 mph
};

/* ---------- wake: a surface that is fixed in the boat's frame ---------- */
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
    const wi = Math.min(this.p.innerWidth * yc, 0.45 * this.lambdaY), u = m / wi, rise = this.p.innerRise * H;
    if (u < 1) return top - rise * (1 - Math.pow(1 - u, 1 + (pow - 1) * this.p.innerSharpness)) * smooth(0, 1, u) - rise * u * (1 - smooth(0, 1, u));
    return top - rise;
  }
  /* 0 clean water .. 1 white water */
  foam(s, y) {
    if (s < -1) return 0;
    const yc = this.crestY(s), a = Math.abs(y), n = a - yc;
    const prop = Math.exp(-Math.pow(a / (0.8 + 0.03 * s), 2)) * Math.exp(-s / 22);
    const curl = Math.exp(-Math.pow((n - 0.5) / 0.7, 2)) * (1 - smooth(4, 15, s));
    const lip = Math.exp(-Math.pow(n / 0.5, 2)) * (1 - this.clean(s));
    return clamp(Math.max(prop, curl, lip), 0, 1);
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
    this.input = E.createInput();
    this.reset();
  }
  reset() {
    const p = this.p;
    this.wake = new Wake(p, p.boatSpeed);
    this.ep = engineParams(p, this.wake);
    // The wake as the engine's water surface: height, slope, and the speed the whole shape travels at.
    const wake = this.wake, e = 0.02, self = this;
    this.surfaceFn = (s, x, y) => {
      const sb = s.cx - p.towToTransom - x;
      s.wl = wake.z(sb, y);
      s.wGx = -(wake.z(sb + e, y) - wake.z(sb - e, y)) / (2 * e);
      s.wGy = (wake.z(sb, y + e) - wake.z(sb, y - e)) / (2 * e);
      s.wVx = s.vcx;
    };
    this.s = E.createSettledState(this.ep, this.surfaceFn);
    this.t = 0; this.boat = { x: 0, v: p.boatSpeed };
    this.rider = { legRest: p.legStand }; this.out = { tension: 0, slack: false, foam: 0 };
    this.air = null; this.onWater = true; this.fallen = null; this.jumps = this.s.jumps;
    this.events = []; this.lastJump = null; this.peakTension = 0;
    this.sync();
  }
  /* call after changing speed, ballast, boat or wake tuning. Rope length can change live. */
  retune() { this.wake.set(this.p, this.p.boatSpeed); Object.assign(this.ep, engineParams(this.p, this.wake)); }
  sOf(x) { return this.boat.x - this.p.towToTransom - x; }
  surface(x, y) { return this.wake.z(this.sOf(x), y); }
  towPoint() { return { x: this.s.cx, y: 0, z: this.ep.cableHeight }; }
  // Copy the engine's state into the names the boat page reads.
  sync() {
    const s = this.s, r = this.rider, o = this.out;
    this.boat.x = s.cx; this.boat.v = s.vcx;
    r.x = s.x; r.y = s.y; r.z = s.z; r.bz = s.zb; r.vx = s.vx; r.vy = s.vy; r.vz = s.vz; r.bvz = s.vbz;
    r.heading = s.yaw; r.edge = s.edge; r.trim = s.pitch === undefined ? s.trim : s.pitch; r.spin = s.spin; r.spinV = s.spinV;
    r.passT = s.passT === undefined ? 9 : s.passT; r.poke = s.pokeB || 0; r.handOff = s.handOff || 0; r.pullBack = s.pullBack || 0;
    o.tension = s.tension; o.slack = s.slack > 0; o.normal = s.waterLoad; o.drag = s.drag; o.legForce = s.legForce;
    o.depth = s.wl - s.zb; o.surface = s.wl; o.speed = Math.hypot(s.vx, s.vy); o.legLength = s.z - s.zb;
    o.s = this.sOf(s.x); o.crestY = this.wake.crestY(o.s); o.foam = this.wake.foam(o.s, s.y);
    o.spinTaut = clamp((s.tension - this.ep.spinSlack) / (this.ep.spinTaut - this.ep.spinSlack), 0, 1);
    this.onWater = !s.airborne; this.fallen = s.fallen || null;
  }
  /* input: edge -1..1 (left..right), load bool (bend knees; letting go is the pop), trim -1..1 (nose..tail), spin -1..1 */
  step(input, dt = STEP) {
    const s = this.s, i = this.input, ep = this.ep, edge = clamp(input.edge || 0, -1, 1), trim = clamp(input.trim || 0, -1, 1);
    if (input.steer !== undefined) Object.assign(i, input);   // the engine's own input, from CablePhysics.controls: passed whole, so a new control (grabs were lost here) reaches the rider in both modes
    else {                                            // the demo pilot's and the tests' older names for the same things
      i.steer = edge; i.crouch = !!input.load; i.spin = clamp(input.spin || 0, -1, 1); i.flip = clamp(input.flip || 0, -1, 1);
      i.weight = trim;                                  // nose foot or tail foot: a press or a manual, as on cable
      i.lean = trim;                                    // with an edge held, back is pulling against the rope, forward eases off
    }
    ep.cableSpeed = this.p.boatSpeed * 3.6; ep.ropeLength = this.p.ropeLength; ep.ropeK = this.p.ropeEA / this.p.ropeLength;
    const wasAir = s.airborne, wasFallen = !!s.fallen, jumps = s.jumps;
    E.step(s, i, ep, dt);
    this.t += dt; this.sync();
    const r = this.rider, o = this.out;
    if (o.tension > this.peakTension) this.peakTension = o.tension;
    /* take off, landing and falls, reported the way the boat page shows them */
    if (s.airborne && !wasFallen) {                  // a fallen rider tumbling over the water is not a jump
      if (!this.air) this.air = { t: 0, y: r.y, yc: o.crestY, vy: r.vy, top: 0, clear: 0, tension: s.takeoffTension, asked: i.spin };
      const a = this.air; a.t = s.airTime; a.top = Math.max(a.top, r.bz); a.clear = Math.max(a.clear, -o.depth);
    } else if (this.air) {
      const a = this.air; this.air = null;
      if (!wasFallen && (s.jumps > jumps || a.t > 0.3)) {
        const side = Math.sign(a.y) || 1, end = r.y * side, fromWake = Math.abs(a.y) > a.yc - 1.6 && Math.abs(a.y) < a.yc + 1.2;
        let kind = 'air';
        if (fromWake && a.vy * side < 0) kind = end < -(o.crestY - 0.15) ? 'wake to wake' : 'came up short';
        const spin = s.last.spin || 0;
        const j = { kind, spin, flip: s.last.flip || 0, flipKind: s.last.flipKind || '', raley: s.last.raley || 0, name: s.last.name || '', passes: Math.floor(Math.abs(spin) / 360), asked: a.asked, taut: clamp((a.tension - ep.spinSlack) / (ep.spinTaut - ep.spinSlack), 0, 1),
          airtime: a.t, top: a.top, clear: a.clear, distance: Math.abs(r.y - a.y), lateral: Math.abs(a.vy), impact: s.impactSpeed, takeoffY: a.y, landY: r.y, crestY: o.crestY, peakLeg: 0, t: this.t };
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
    const r = sim.rider, y = r.y * this.side, vy = -r.vy * this.side, yc = sim.out.crestY || 4;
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

const api = { Sim, Wake, engineParams, engine: E, DemoPilot, BOATS, DEFAULTS, STEP, MPH, FT, LB, G, D2R, clamp, lerp, smooth };
if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.WakeCore = api;
})(typeof self !== 'undefined' ? self : this);
