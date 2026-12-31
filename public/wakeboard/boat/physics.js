/* Wakeboard physics engine: one rider, rope and board model for both game modes.
 *
 * Cable mode: the rope hangs from a carrier on an overhead cable (straight, 2 tower or full circle).
 * Boat mode (boat: 1): the rope comes from a tow point that moves along x at the tow speed, and the water
 * is a moving surface handed in by the caller (the boat's wake), see createState(p, surface).
 * Everything about the rider is shared: edging, pop, presses, spins off a tight line, handle passes, falls.
 * A fall is a ragdoll (see ragStart): points and fixed bones with a body's joint limits, carried on from the pose and speed of the fall.
 *
 *
 * No drawing, no browser calls, no allocation inside step() (bar the ragdoll's arrays, once per fall), so it can move to
 * Unreal C++ almost line for line (Params, Input and State become USTRUCTs,
 * step() becomes a fixed-timestep substep).
 *
 * Units: metres, kilograms, seconds, newtons, radians. Angles in Params are in degrees.
 * Axes:  x = along the cable, y = to the rider's right when heading +x, z = up. Water surface is z = 0.
 *        Same handedness as Unreal, so the port only multiplies lengths by 100 (cm).
 *
 * [S] = from a source, [D] = derived from a sourced figure, [G] = guess to be tuned.
 * Sources are listed in the design note that goes with this prototype.
 */
(function (root) {
  'use strict';

  const G = 9.81;       // m/s2
  const RHO = 1000;     // fresh water, kg/m3
  const RHO_AIR = 1.2;  // kg/m3
  const DEG = Math.PI / 180;

  // One rider for both modes (Curtis, 2026-12-25: "the engine should run both modes, only boards, tow height and rope
  // variables change the ride"). Everything about the rider below (legs, crouch, pop, grip, spin, edge, raley) has one
  // value. A mode may only set: the board (size, mass, fins, finHold), the tow point (boat, cableHeight, cableSpeed),
  // the rope (ropeLength, ropeK, ropeC), the rider's weight, and its setting (features, towers, the water surface).
  const DEFAULTS = {
    // Cable
    cableSpeed: 30,       // km/h  [S] common wakeboard speed is about 30 to 31
    cableHeight: 10,      // m     [S] full-size cables sit about 10 to 11 m up
    cableGive: 430,       // N/m   [D] rough: 4 x 16 kN cable tension / 150 m span [G]
    carrierMass: 15,      // kg    [G] carrier plus the share of cable that moves with it
    carrierDamping: 0.8,  // ratio [D] a long cable carries a tug away as a wave, so it barely rings
    // Tow. 0 is an overhead cable (below). 1 is a boat: a rigid tow point cableHeight above the water moving
    // along x at cableSpeed. The caller supplies the wake as a water surface.
    boat: 0,
    ropeK: 0,             // N/m   0 works the rope spring out from ropeStretch; a value sets it directly
    ropeC: 0,             // N s/m 0 works the rope damping out from ropeDamping; a value sets it directly
    // How an edge holds the water: one model for both modes (2).
    // Edging away from the line the edged board tips its lift sideways, a carve, which loads the line (cable's edge).
    // Turning back toward the line a carve would lean the rider toward the rope and let it go slack, so there the
    // rider leans against the rope instead: the board points where they want to go, the lean pushes on the water
    // mostly straight away from the tow point, and the rope pulls them along the board's track. Cutting in therefore
    // always adds tension, and it builds all the way to a wake. s.cutIn (0..1) says which of the two is in play.
    // 0 and 1 force one or the other everywhere (the two separate models from before the merge), for comparison.
    edgeModel: 2,
    cutInSide: 0.08,      //       [G] how far off to the side the tow point must be (sine of the angle) before turning toward it counts fully as cutting in
    edgeBite0: 0.6, edgeBuild: 2.0, edgeKeep: 1.5, // [G] cutting in: share of full lean reached at once, then seconds to build the rest
    turnRate: 4.5,        // 1/s   [G] cutting in: how fast the board swings to a new heading
    maxHeading: 42, headingLead: 6, headingLimit: 52, // deg [G] cutting in: heading turned in to at once, lead over the travel direction, and the most across
    leanGrip: 0.85,       //       [G] cutting in: scales the push from lean
    driveAngle: 50,       // deg   [G] cutting in: share of the lean push that drives the rider across, as an angle off the rope line
    liftShare: 1.0,       //       [G] cutting in: how much of the push is plain sideways lift
    giveFrom: 0.45, giveFull: 0.75, giveEdge: 0.9,   // [G] carving away: share of the grip limit where the rider starts to let the edge off, where it is fully let off, and how much of the edge goes
    loadCap: 1.3,         //       [G] cutting in: most load, in body weights, the lean push can use
    finDamp: 80,          // N s/m [G] cutting in: a flat finned board's resistance to sliding sideways
    edgeDrag: 0.3,        //       [G] cutting in: spray drag as a share of the lean push
    crouchSpeed: 0.8,       // m/s   [G] how fast the knees bend into a crouch; 0 is at once (cable), the boat uses a slow bend
    rollAbsorb: 1.0, rollAbsorbTime: 0.7, rollAbsorbRate: 5,   // [G] legs ride over a roller: share of a short bump in the water the knees take up (0 off), how long a bump counts as short (s), and how fast the legs can follow (m/s)
    waveAbsorb: 0.2,        // s     [G] how much the knees give per m/s of water rising under the board (a wake), unless loading or popping
    stickSpin: 1,         // -     [G] 1: the left stick, pushed fresh in the air, pulls a spin. 0 turns it off
    railLockV: 3, railLockAt: 35,   // rad/s and deg [G] on a rail, a board turning slower than this and within this of sideways locks in at 90
    stickSpinSnap: 110,   // rad/s2 [G] how quickly the turn picks up to the speed the stick asks for
    landStopSpin: true,   // [G] a stick spin already let go of in the air keeps stopping when it touches down on a rail, instead of counting as a spin carried on
    stickStop: 22, stickSquare: 45,   // 1/s and deg [G] how fast the turn stops when the stick is let go, and how close to a quarter turn the board must be to ease onto it
    stickSlow: 0.62, stickLockOut: 0.3,   // - and s [G] a push under this share of full speed is a slow spin, which locks on a quarter turn when let go; how long before a water landing a board locked sideways is brought round to straight
    stickSpinFresh: 0.3,  // s     [G] how long a push held on the water still counts as a fresh push, not an edge
    stickSpinKick: 0.6, stickSpinFloor: 0.45,   // - [G] share of the top speed the spin has the moment the stick bites; least line tightness the pull is given
    stickSpinPull: 30, stickSpinMax: 7,   // rad/s2 and rad/s [G] how hard the stick pull winds the spin up, and the most it reaches, off a tight line
    stickSpinArm: 0.25,   // -     [G] the stick must come back inside this before an air push counts
    stickSpinAt: 0.35,    // -     [G] how far sideways the stick must go to pull
    floatHold: 100,       // deg   [G] where a floated backside spin is held: a little past sideways
    floatFinish: 0.36,    // s     [G] how long before landing the last of the half turn is brought round
    airSpinPull: 6,       // rad/s2 [G] spin the rider can add in the air by pulling on the handle, off a tight line
    // Flips and the raley. A flip is thrown at take-off (input.flip), never started in the air. Which flip it is
    // comes from the edge the rider is on and whether it is held through the lip. A raley comes from the rope:
    // popping while pulled back against a loaded line.
    stance: 1,            //       1 regular (left foot forward), -1 goofy: decides which edge is the toes
    flipRate: 6,          // rad/s [G] how fast a thrown flip turns with the body open: once round in a little over a second
    flipTuck: 1.45,       //       [G] how much faster it turns tucked (crouch held in the air), the same as a spin
    flipCatch: 55,        // deg   [G] how far short of, or past, upright a flip can land
    raleyLoad: 950,       // N     [G] line tension at take-off that lays the rider out into a raley
    raleyIn: 2.8,         // 1/s   [G] how fast he comes back under once he pulls the handle in to his hips: slower than the lay-out
    raleyRate: 4,         // 1/s   [G] how fast the body lays out, and comes back under
    // Cable type. 0 is an endless straight run, a stand-in for the straights of a full circle cable.
    // 1 is a 2 tower system: one carrier runs back and forth and reverses at each tower.
    twoTower: 0,
    towerSpan: 230,       // m     [S] maker says spans up to 230 m, so this is the longest run
    turnAccel: 4,         // m/s2  [G] how hard the carrier pulls away from a tower
    turnBrake: 10,        // m/s2  [G] how hard it brakes into a tower. Curtis: the cable should pull longer into the corner, so it brakes late: 3.3 m from its stop, not 8.2
    endMargin: 6,         // m     [G] how far short of each tower the carrier reverses
    // Full circle: 1 runs the carrier round a closed loop of corner towers at constant speed.
    circle: 0,
    loopTowers: 5,        //       [G] corner towers; full-size cables have about 4 to 6
    lapLength: 600,       // m     [G] once round the loop
    pulleyRadius: 2,      // m     [G] the wheel the cable runs round at each corner
    // Park features, with the shapes and sizes of the kicker and rail demo. A kicker is a circular arc, flat
    // where it meets the water. A rail has a ramp at the entry end only and a square drop at the far end.
    features: 1,          //       1 puts kickers and rails on the 2 tower run and the full circle
    featureOut: 9,        // m     [G] how far out from the cable line the features sit, so the rider edges out and loads the line to reach them
    kickerHeight: 1.3,    // m     [S] in the demo
    kickerLength: 5,      // m     [S] in the demo
    kickerWidth: 4,       // m     [G] wide enough to hit from a cut
    railHeight: 0.75,     // m     [S] in the demo
    railLength: 18,       // m     [S] in the demo
    railWidth: 0.5,       // m     0.5 is a rail, 1.5 is a box
    railRamp: 1,          //       1 = ramp onto the rail, 0 = you must ollie on
    railMargin: 0.12,     // m     [G] how far the hips can hang outside the rail before the board slips off
    railHold: 5, railTaut: 150, railSlackRun: 1,   // m/s2, N, m  [G] on a rail the rider sits back against the handle until the line is tight again: braking at most this hard, until the line carries this much, after this much slide (Curtis: slack as he gets on is normal, but it should pick up quickly)
    slideShift: 0.35, slideShiftRate: 1.2,   // m, m/s  [G] in a boardslide, how far off the middle the stick puts the rail under the pressed foot, and how fast the board slides across to get there
    railStickArm: 0.15, railSettleTime: 0.6, railSettleK: 70, railSettleC: 15,   // - , s, 1/s2, 1/s  [G] the stick has to come back inside this before it balances or presses on a rail; how a spin let go of on a rail settles onto its quarter
    readPress: 0.45,       // -    [G] how far over an end he has to have leaned for the landing for it to be a press he holds
    readAhead: 0.4, readFree: 0.12, readLean: 1.8,   // s, -, -  [G] how long before touching down he starts to move his weight; how far off the middle of the board the rail has to be going to sit before he leans at all, and how hard he leans for it
    ropeAxis: true, crouchSink: true, grabs: true, grabFresh: true, grabHold: 0.2, grabKnees: 0.42, grabPull: true, grabLegs: 0.72, grabLegsSide: 0.64, grabTiltDeg: 38, grabPoke: 0.22, grabIndyLegs: 0.88, grabIndyDeg: 55, flipSquareTo: true, rollOnRope: true, lookTurn: true, lookShare: 0.4, backrollOffMin: 0.2, backrollOffMax: 0.45, wrapUnwind: true, unwindSpin: 7, flipLegs: true, flipSelf: true, flipSelfRate: 16, flipKnees: 0.6, flipLegOpen: 0.24,       //       [G] flips and rolls turn about the tow line, round the handle. false: about the board's own axes, as before
    cgRot: true, flipTorque: 20, flipGripFloor: 0.3, flipThrowTime: 0.18, flipTuckI: 0.22, flipTuckTime: 0.2, flipSpinStop: 9, flipLegI: 0.45, flipLaidI: 0.6,   // trial: flips as carried turn about the centre of mass. rad/s2 the stick adds off a tight line; share of it left on a slack line; s after leaving when the throw is still off the water; how much tucking, reaching legs and a laid out body change how spread out he is
    flipStickMax: 8.5, flipStickKick: 0.7, flipOpen: 1.2, flipSquare: 35, flipLate: 0.3,   // rad/s, -, rad/s, deg, s  [G] a stick flip: fastest turn at full stick, share of it he has at the throw, how slowly it drifts opened up, how near his feet an open body squares up, how long after leaving a push still throws
    stickFlip: true, stickFlipAt: 0.42, stickFlipTilt: 0.4,   // -, -, rad  [G] left stick up and down throws flips at take-off; how far it has to be pushed; how far full sideways tips the flip's axis
    slideHomeMax: 0.5,     // m    [G] how far from the middle of the board the rail can sit in a boardslide and the rider stay there
    plasticFriction: 0.08, //      [G] sliding friction of a wet board on plastic
    rampEdgeFree: 0.3, rampSlipTime: 0.3,   // [G] kicker: share of full lean that still holds; seconds of full lean at 18 mph before the board is gone
    plasticGrip: 0.35,    //       [G] most side force on plastic, times the load on the board
    copReach: 0.12,       // m     [G] how far the rider can shift pressure across the board
    slipAngle: 0.6,       // rad   [G] lean on a rail at which the board slips out
    balanceHelp: 0.55,    //       game assist: 0 none .. 1 a lot
    railKnees: 0.48,      // m     [G] how short the legs go when the rider sucks the board up onto a rail
    bumpKnees: true, bumpMax: 0.42, bumpHold: 0.25, bumpRise: 0.9,   // [G] knees giving up a 45 degree end: on, the most they give (m), how long they stay soft after the face (s), how fast he stands back up (m/s)
    spankFrom: 1.5, spankMax: 9.5,   // m/s [G] speed across a rail, landing on it out of the air, that the legs soak up: from, and the most they can take
    spankStop: 0.1, spankGrip: 6500, // s, N [G] how fast the rail's edge takes the sideways speed out, and the most it can push
    spankTime: 0.45, spankSquat: 0.2, spankUp: 0.6,   // s, m, m/s [G] how long the knees stay soft, how far they give, and the most the hit may throw the rider upward
    lockOn: 0.5,          //       game assist: pulls the hips over the rail for the first half second
    spinRate: 4.2,        // rad/s [G] spin a popped take-off starts with, as in the demo
    fins: 0,              //       [S] Curtis: cable boards have no fins, boat boards do. 0 lets the board spin on the water
    surfaceSpin: 5,       // rad/s [G] how fast the board turns on the water with no fins
    butterDrag: 0.35,     //       [G] extra drag, share of water load, with the board sideways
    catchGrace: 0.4,      // s     [G] how long the board can sit across the travel, with nothing held, before the edge bites
    catchAngle: 55,       // deg   [G] board angle across the travel direction that catches on landing
    lineUp: 0.6,          //       game assist: steers gently at the next feature when no steer is held
    sinkGrace: 6,         // s     [G] how long a 2 tower rider can wallow before it counts as a fall
    // Rope
    ropeLength: 18.25,    // m     [S] cableski line; wakeboard rule minimum is 17.80
    ropeStretch: 4,       // % at 115 kg [D] rule limits: 7 standard line, 3.2 low-stretch line
    ropeDamping: 0.12,    // ratio [G]
    // Rider
    riderMass: 75,        // kg    [G] mid-range for a 142 board on maker size charts
    boardMass: 7,         // kg    [G] board, boots and feet
    legStiffness: 9000,   // N/m   [G]
    legDamping: 0.45,     // ratio [G]
    lineHold: 3,        // 1/s   [G] how fast the line-up assist leans in against the rope to hold a feature's centre line
    ropeBrace: 1.15,         // 0..1  [G] share of the rope's sideways pull the rider leans against without being asked, on a rail
    minHang: 0.3,       // m     [G] how far the hips can hang off the centre of even the thinnest rail while leaning on the rope
    pressByRider: true,    // [G] stick up presses the foot that leads the way he is going, down the back foot (false: up is always the board's nose)
    railCarryStop: true, railHopReset: true, railNoFlip: true, frontRollNose: 80, frontFlipNose: true,   // [G] a spin brought onto a rail stops at the quarter turn he lands on, thumb still held or not
    railStickSpin: true, railStickAt: 0.3, railStickTop: 4.5, railPullTurn: 180,   // rad/s the fastest a full push turns him on a rail; deg one push can turn him before the stick has to come back to the middle   // [G] on a rail left and right on the stick pull a spin off the tight line, up and down press the nose or tail; - how far out the stick has to be
    railSpinPull: 11, railSpinDrag: 1.1, spinTaut: 120, spinSlack: 15,   // rad/s2 at a tight line; 1/s fade with nothing held; N of line tension for a full pull and for none
    minReach: 0.18,       // m     [G] least room to balance with on any rail: on a thin pipe the rider balances with the upper body too
    slideReach: 0.3,      // m     [G] extra room to balance with the board turned across a rail
    edgeBlend: true, pressRise: 1.6, pressLowKeep: 0.15, tantrumWide: true, tantrumHeelOnly: true, tantrumNear: 57.5, tantrumOff: 53.5, tantrumFar: 40, tantrumSquare: 30, tantrumTrip: true, returnOnRail: true, footLean: true, footHalf: 0.29, tipSlip: true, tipSlipHold: 0.25, tipReach: 0.28, tipOnly: 0.66, oneHandPress: false, edgeHang: 0.35,       // m     [G] how far outside a ledge or rail's corner the hips can hang while sliding its 90 degree edge
    edgeBand: 0.1,        // m     [G] how close to the corner the hips must be for the board to drop onto the edge
    edgeRoll: 24,         // deg   [G] how far the board tips over the corner in an edge slide
    passAt: 190,          // deg   [G] how far round the body turns before the handle goes behind the back to the other hand
    slideLeanFree: 0.08,  // m     [G] boardslide: how far off the middle of the board the rail can be before the rider leans onto that end
    slideLeanFull: 0.3,   // m     [G] and how much further until that lean is as far as it goes by itself
    slideLeanAuto: 0.8,   // 0..1  [G] how poked that automatic lean gets; the stick takes it the rest of the way
    pressLandTip: 6,      // deg   [G] landing on a rail with only the nose or tail touching and the board tipped this far: he presses that end by himself
    pressDepthRate: 1.2,  // 1/s   [G] stick up or down in a press that started by itself: how fast it deepens or eases back
    pressLandRate: 5,     // 1/s   [G] landing on a rail with a press held: how fast the body drops into the full press
    pressRate: 1.6,       // 1/s   [G] how fast the body gets onto the pressing foot at the start of a press
    pressBase: 0.45,      // 0..1  [G] how far poked the rider is once on that foot; from there it builds with hold time
    pressBuild: 0.22,     // 1/s   [G] how fast the lean keeps growing while the press is held: full poke after about 2.5 s more
    pressSquat: 0.2,      // m     [G] how much lower the hips ride in a low, bent-knee press
    tweakAt: 0.8,         // 0..1  [G] how far poked out before the rider drops a hand to tweak it further
    pressTrim: 17,        // deg   [G] extra nose-up in a manual or tail press
    ollieLoad: 5,         // deg   [G] extra nose-up while crouched with the weight on the back foot
    ollieKick: 16,        // deg   [G] extra nose-up when the tail is stamped down
    ollieSnap: 260,       // deg/s [G] how fast the tail goes down
    ollieLevel: 0.2,      // s     [G] time in the air before the front foot levels the board
    popForce: 800,        // N     [G] leg push above body weight
    popSwing0: 1.9, popSwing1: 2.2, popHoldSlow: 0.15, popHoldMid: 0.3,   // m/s, m/s, s, s  [G] boat: sideways speeds between which a drift becomes a swing, the longest a pop is held for the lip on a drift, and on a slow swing (popBuffer from popSwing1 + 0.25)
    // Curtis, 2026-12-29: "The re entry Ollie's get stuck by the wake pop helper still", "The game needs to feel playfull". The helper
    // used to sit on a pop for up to 1.2 s waiting for the lip. Now it only tidies a release that was a touch early (0.3 s).
    wrapBlip: 0.45, blindHold: 2.5,   // s: how long the edge may be let off on a hard toe cut to switch the wrap; how long he rides away blind before passing the handle round
    popLead: 0.14, popBuffer: 0.3,   // s [G] boat: fire a pop this long before the top of a wake; and how early a release is still held for it (0 lead = off)
    finHold: 0,           // 0..1  [G] how much fins hold a buttered board: slower to break loose, quicker back to straight
    gripLimit: 3000,      // N     [G] line tension that rips the handle away
    airDragArea: 0.6,     // m2    [G] drag coefficient times frontal area
    armOut: 0.6,          // m     [G] hands to body, arms long
    armIn: 0.2,           // m     [G] hands to body, handle at the hip
    // Board
    // The board is one of the few things a mode sets (Curtis, 2026-12-25): cable boards are longer and a bit wider with
    // continuous rocker and more flex; boat boards have boat rocker types (three-stage here) and are stiffer. These
    // defaults are the cable board. Sizes from maker charts (Ronix): park boards run to 150 cm and over, about 17.6 in wide.
    boardLength: 1.50,    // m     [S] cable board
    boardWidth: 0.447,    // m     [S] 17.6 in
    flexPop: 1.1,         // m/s   [G] extra upward speed a fully loaded 26 degree flex board gives an ollie as it snaps straight
    stagePop: 0.35,       //       [G] extra pop a three-stage rocker gives off a rising face
    boardRockerType: 0,   //       [S] 0 continuous (one smooth curve), 1 three-stage (flat middle, kicked tips)
    boardTrim: 6,         // deg   [G] nose-up angle while riding
    pullBackEdge: 0.3,    //       [G] how much deeper the edge goes with the stick pulled right back in a cut
    easeOffEdge: 0.35,    //       [G] how much the edge flattens with the stick pushed forward in a cut
    pullBackTrim: 5,      // deg   [G] extra nose-up from the weight going onto the back foot when pulling back in a cut
    edgeMax: 45,          // deg   [G] steepest board roll the rider can hold
    edgeRate: 100,        // deg/s [G] how fast the rider rolls onto an edge
    edgeLead: 13,         // deg   [G] how far the nose points across the flow on full edge
    yawTime: 0.14,        // s     [G]
    yawTimeAir: 0.7,      // s     [G] how slowly the board squares up in the air
    skinFriction: 0.004,  //       [G] turbulent flat-plate order of magnitude
    dragOffEdge: 0.06,    //       [G] extra drag, share of water load, board flat
    dragOnEdge: 0.45,     //       [G] extra drag, share of water load, board on edge
    flatGrip: 0.12,       //       [G] sideways hold of a flat board (fins, channels)
    catchSlip: 2.0,       // m/s   [G] sideways slide onto the low rail that trips the board
    // How the board meets plastic. It touches at points along its length, so it pitches up a kicker,
    // rocks on its rocker on a box and tips off the end of a rail, instead of resting on one point.
    boardRocker: 0.074,   // m     [S] tips above the middle: 2.9 in, a continuous park rocker
    contactStiff: 45000,  // N/m   [G] plastic under each contact point
    contactDamp: 1300,    // N s/m [G]
    boardPitchInertia: 2.5, // kg m2 [G] board, boots and feet turning nose-up or nose-down
    ankleStiff: 3000,     // N m/rad [G] how hard the feet hold the board at the angle the rider wants
    ankleDamp: 60,        // N m s/rad [G]
    ankleMax: 300,        // N m   [G] most twist the feet can put in: front foot pulling up, back foot pushing down
    weightShift: 0.45,    // m     [G] how far along the board the rider can move their weight
    boardFlex: 26,        // deg   [G] the most a board can hinge at the pressed foot in a press, so the pressed end lies flat while the rest lifts
    rampAbsorb: 0.14,     // s     [G] how much the knees give per m/s of ramp coming up under the board
    rampSink: 0.12        // m     [G] how far the start of a kicker or rail ramp sits under the water
  };

  // Leg lengths: board to centre of mass, metres. All [G].
  const LEG = { ride: 0.92, crouch: 0.6, full: 1.02, tuck: 0.72, land: 0.92, min: 0.3 };

  function createInput() {
    return { steer: 0,     // -1 left .. +1 right
             crouch: false, // hold to load the legs, let go to pop
             lean: 0,       // stick back (+1) .. forward (-1): in a cut, pull back against the rope or ease off it
             pull: false,   // pull the handle in
             weight: 0,     // -1 front foot .. +1 back foot
             spin: 0,       // -1 left .. +1 right: turns the board in the air and on a rail
             flip: 0 };     // the throw at take-off: -1 head back (backroll, tantrum), +1 forward (front roll, front flip)
  }

  // surface (optional): a function (s, x, y) that writes the water under that point into s: its height s.wl, its
  // slope s.wGx, s.wGy and how fast the shape itself travels along x, s.wVx. Without one the lake is flat at 0.
  // A surface whose waves do not all travel together (a boat crossing its own old wake) also writes s.wZt, how fast
  // the height at that spot is changing, and s.wVy; it is then asked with a fourth argument, seconds ahead of now.
  function createState(p, surface) {
    const s = {
      surface: surface || null, wl: 0, wGx: 0, wGy: 0, wVx: 0, wRise: 0,
      time: 0,
      x: 0, y: 0, vx: p.cableSpeed / 3.6, vy: 0,       // board and body share these
      z: 0.86, vz: 0,                                  // centre of mass
      zb: -0.03, vbz: 0,                               // board
      edge: 0, yaw: 0, trim: p.boardTrim * DEG,
      reach: p.armOut, wasCrouch: false, popTime: -1,
      cx: 0, cy: 0, cz: 0, vcy: 0, vcz: 0,             // carrier, cy and cz are deflections
      vcx: p.cableSpeed / 3.6, dir: 1,                 // carrier speed along the cable, and which way it is heading
      endA: -Infinity, endB: Infinity, turns: 0, turnPeak: 0, turnClock: 1e9, // 2 tower: where the carrier reverses
      loopX: 0, cu: 0, cl: 0, vcl: 0, px: 0, py: 0, pa: 0, seg: 0, toCorner: 1e9, // full circle: place on the loop, sideways give
      features: [], sType: 0, sH: 0, sGx: 0, sGy: 0,     // park features, and what is under the board: 0 water, 1 kicker, 2 rail
      onFeature: 0, offFeature: 1e9, slide: 0, slides: 0, lastSlide: 0, cop: 0, lockTime: 0, railOff: 0, railRoll: 0, fi: -1,
      // Outputs for drawing, sound and tuning
      tension: 0, slack: 0, waterLoad: 0, drag: 0, legForce: 0, wetLength: 0, attack: 0,
      fx: 0, fy: 0, fz: 0,                             // rope pull on the rider
      airborne: false, airTime: 0, dryTime: 0, peakHeight: 0, takeoffTension: 0, recentPeak: 0,
      jumps: 0, last: { height: 0, time: 0, load: 0, impact: 0, spin: 0, from: 0, flip: 0, flipKind: '', raley: 0 },
      pitch: p.boardTrim * DEG, pitchV: 0, pressDir: 0, absorb: 0, riseRate: 0, bend: 0, bendSide: 0, nosePressed: 0, roll: 0, loadAt: 0, grip: 0, contactN: 0, noseN: 0, tailN: 0, touchH: 0,
      spin: 0, spinV: 0, half: 0, spinStart: 0, popT: 1e9, ollied: false, tail: 0, pressing: false, pressSlide: 0, lastPress: 0, railKind: '', lastKind: '', rfi: 0, surface180s: 0, acrossT: 0, bumped: -9, slideTurn: 0, lastTurn: 0,   // board angle on top of the heading; half counts 180s (odd = switch)
      flip: 0, flipV: 0, flipKind: '', flipAx: 0, flipAy: 0, steerHeld: 0, flipSpent: false, tuck: 0, raley: 0, raleyOn: false, raleyPeak: 0,   // a thrown flip: angle, rate, which one, and the level axis it turns about; how laid out a raley is
      landClock: 1e9, landPeak: 0, impactSpeed: 0,
      catchTime: 0, sinkTime: 0, overGrip: 0, fallen: '', fallTime: 0
    };
    const drop = p.cableHeight - s.z;
    const len = p.ropeLength + s.reach;
    s.cx = Math.sqrt(Math.max(1, len * len - drop * drop));
    return s;
  }

  // A rider already riding in balance, so play does not start with a jolt.
  function createSettledState(p, surface) {
    const s = createState(p, surface), input = createInput();
    for (let i = 0; i < 6 * 960; i++) step(s, input, p, 1 / 960);
    s.cx -= s.x; s.x = 0; s.time = 0; s.jumps = 0; s.recentPeak = s.tension;
    if (p.circle) {                                    // the run starts 20 m into the first straight of the loop
      s.cu = 20; s.loopX = s.cx - 20; s.cl = s.cy; s.vcl = s.vcy; loopAt(s, p, s.cu);
    } else if (p.twoTower) {                           // the run starts with the rider just clear of the first tower
      s.endA = s.cx - 25; s.endB = s.endA + Math.max(30, p.towerSpan - 2 * p.endMargin);
    }
    layoutFeatures(s, p);
    return s;
  }

  /* The shape of a board in a press (Curtis: the lifted end comes up and the pressed end goes flat against the
   * water). The board hinges just inside the pressed foot: from there out to the tip it bends back through the
   * press angle, and its rocker presses out, so that whole end lies flat on the surface while the rest of the board
   * rises from the foot to the lifted tip. Returns how far a point u metres along the board (+ toward the nose) sits
   * above the straight, pitched board line. side: +1 the nose end is pressed, -1 the tail end. ang: the hinge angle,
   * rad. half: half the board's length. rocker: the tip rocker, m. Used for contact on plastic and for drawing. */
  // Rocker line: how high the base sits at i (-1 tail tip .. 1 nose tip), as a share of the tip rocker. Continuous is
  // one smooth curve. Three-stage is a flat middle third with the ends kicked up at an angle, blended over a short bend.
  const STAGE_FLAT = 0.33, STAGE_BEND = 0.14;
  function rockerShape(i, type) {
    const a = Math.abs(i);
    if (!type) return a * a;
    const d = a - STAGE_FLAT; if (d <= 0) return 0;
    const run = d < STAGE_BEND ? d * d / (2 * STAGE_BEND) : d - STAGE_BEND / 2;
    return run / (1 - STAGE_FLAT - STAGE_BEND / 2);
  }
  const EDGE_MIN_W = 0.45;   // m: a rail thinner than this has no flat top to tell from its edge
  const HINGE_AT = 0.12, HINGE_LEN = 0.22;   // m from the middle where the bend starts, and the length it bends over
  function pressShape(u, side, ang, half, rocker, type) {
    if (!side || !(ang > 0)) return 0;
    const d = u * side - HINGE_AT; if (d <= 0) return 0;
    const run = d < HINGE_LEN ? d * d / (2 * HINGE_LEN) : d - HINGE_LEN / 2, i = u / half, k = Math.min(1, ang / (8 * DEG)) * Math.min(1, d / HINGE_LEN);
    return Math.tan(ang) * run - rocker * rockerShape(i, type) * k;
  }
  // A flip is over: cleared the way a clean landing clears it, so the next throw starts fresh. The landing code calls
  // this; the practice page calls it in its hang once a flip has settled (it does no judging and records no trick).
  function endFlip(s) { s.scare = false; s.lookOn = false; s.hipSwitch = 0; s.flip = 0; s.flipV = 0; s.flipKind = ''; s.flipL = null; s.flipGoal = 0; s.flipDone = false; s.flipBrake = 0; s.flipOnLine = false; s.flipSpent = false; }
  function approach(a, b, maxStep) {
    return a < b ? Math.min(b, a + maxStep) : Math.max(b, a - maxStep);
  }

  function ropeStiffness(p) {              // N/m from "stretch % at 115 kg"
    if (p.ropeK) return p.ropeK;
    return 115 * G / (p.ropeStretch / 100) / p.ropeLength;
  }

  /* Lift of a flat planing plate, Savitsky's fit:
   *   C = a^1.1 (0.0120 L^0.5 + 0.0055 L^2.5 / Cv^2),  force = q b^2 C
   * a = angle of attack in degrees (fit covers 2 to 15), L = wetted length / width,
   * Cv = V / sqrt(g b). Above 15 degrees (hard landings) this is extrapolated, up to 35. */
  function planingForce(speed, attackDeg, ratio, width) {
    if (attackDeg <= 0 || ratio <= 0 || speed < 0.1) return 0;
    const a = Math.min(attackDeg, 35);
    const cv2 = speed * speed / (G * width);
    const c = Math.pow(a, 1.1) * (0.0120 * Math.sqrt(ratio) + 0.0055 * Math.pow(ratio, 2.5) / cv2);
    return 0.5 * RHO * speed * speed * width * width * c;
  }

  /* Full circle loop: equal straights joined by short arcs round a pulley, turning left at every tower
   * (toward -y when heading +x), which is the usual running direction. u is metres along the loop.
   * Writes the point on the cable (px, py), its heading pa, the count of corners passed (seg) and the
   * distance to the next corner (toCorner). */
  function loopShape(p) {
    const n = Math.max(3, Math.round(p.loopTowers)), th = 2 * Math.PI / n, cut = p.pulleyRadius * Math.tan(th / 2);
    return { n, th, straight: Math.max(10, p.lapLength / n - 2 * cut), arc: p.pulleyRadius * th };
  }
  function loopAt(s, p, u) {
    const g = loopShape(p), R = p.pulleyRadius, each = g.straight + g.arc;
    const k = Math.floor(u / each), w = u - k * each;
    let x = s.loopX, y = 0, a = 0;
    for (let i = 0, m = ((k % g.n) + g.n) % g.n; i < m; i++) {            // walk the corners already passed this lap
      x += g.straight * Math.cos(a); y += g.straight * Math.sin(a);
      const cx = x + R * Math.sin(a), cy = y - R * Math.cos(a); a -= g.th;
      x = cx - R * Math.sin(a); y = cy + R * Math.cos(a);
    }
    if (w <= g.straight) { x += w * Math.cos(a); y += w * Math.sin(a); s.toCorner = g.straight - w; }
    else {
      x += g.straight * Math.cos(a); y += g.straight * Math.sin(a);
      const cx = x + R * Math.sin(a), cy = y - R * Math.cos(a); a -= (w - g.straight) / R;
      x = cx - R * Math.sin(a); y = cy + R * Math.cos(a); s.toCorner = 0;
    }
    s.px = x; s.py = y; s.pa = a; s.seg = k + (w > g.straight ? 1 : 0);
  }
  // Corner points of the loop, for drawing only: where each pulley sits, and the way out of the loop from it.
  function loopCorners(s, p) {
    const g = loopShape(p), R = p.pulleyRadius, out = [], t = { loopX: s.loopX };
    for (let i = 0; i < g.n; i++) {
      loopAt(t, p, i * (g.straight + g.arc) + g.straight + g.arc / 2);
      out.push({ x: t.px, y: t.py, ox: -Math.sin(t.pa), oy: Math.cos(t.pa) });
    }
    return out;
  }

  /* A feature's own frame. Most are straight: a start point (x, y) and a heading a. One with R is curved in plan: an
   * arc of radius R that turns left (turn +1) or right (-1) as it is ridden, with L measured round the arc.
   * frame() writes how far along a point is (FR.al), how far across to the left (FR.ac), and the way the feature
   * points there (FR.c, FR.s). Everything that meets a feature goes through it, so a curved rail is ridden, slid,
   * pressed and fallen on by the same code as a straight one. */
  const FR = { al: 0, ac: 0, c: 1, s: 0 };
  function frame(f, x, y) {
    const c = Math.cos(f.a), sn = Math.sin(f.a), dx = x - f.x, dy = y - f.y;
    if (!f.R) { FR.al = dx * c + dy * sn; FR.ac = -dx * sn + dy * c; FR.c = c; FR.s = sn; return FR; }
    const t = f.turn, px = dx + t * f.R * sn, py = dy - t * f.R * c;          // from the centre of the arc
    let th = t * (Math.atan2(py, px) - Math.atan2(-t * c, t * sn));           // angle travelled round it
    th -= 2 * Math.PI * Math.round((th - f.L / (2 * f.R)) / (2 * Math.PI));
    const h = f.a + t * th;
    FR.al = th * f.R; FR.ac = t * (f.R - Math.sqrt(px * px + py * py)); FR.c = Math.cos(h); FR.s = Math.sin(h); return FR;
  }
  // The point al along a feature and ac across it, and the way the feature points at (x, y).
  function featAt(f, al, ac) {
    const c = Math.cos(f.a), sn = Math.sin(f.a);
    if (!f.R) return [f.x + al * c - ac * sn, f.y + al * sn + ac * c];
    const t = f.turn, h = f.a + t * al / f.R, r = f.R - t * ac;
    return [f.x - t * f.R * sn + r * t * Math.sin(h), f.y + t * f.R * c - r * t * Math.cos(h)];
  }
  function featHeading(f, x, y) { if (!f.R) return f.a; frame(f, x, y); return Math.atan2(FR.s, FR.c); }

  /* Where the features sit. Each has a start point (x, y) and a heading a: it is entered at the start
   * point travelling along a. Sideways offsets put a kicker on the rider's right for the way it faces. */
  // Rail sizes, as multiples of the slider values, so the sliders still scale the whole set.
  const PIPE_H = 0.6;   // the floating pipe: 0.45 m out of the water at the defaults, half of its 0.9 m width, so the knees can take the bump up its 45 degree end (it was 1.333, 1 m, on walls)
  const RAILS = { box: { h: 0.6, l: 0.67, w: 2.6 },       // low, short and wide: 0.45 m high, 12 m long, 1.3 m wide at the defaults
                  rail: { h: 1, l: 1, w: 1 },             // the demo's rail: 0.75 m high, 18 m long, 0.5 m wide
                  long: { h: 1.25, l: 1.3, w: 0.7 },      // tall, long and narrow: 0.94 m high, 23 m long, 0.35 m wide
                  skinny: { h: 1, l: 1.67, w: 0.3 },
                  battleship: { h: 1, l: 1.45, w: 0.3, down: 1 },
                  // Pipes: round on top, so there is no flat to stand on and no corner to slide, only the crown.
                  pipe: { h: PIPE_H, l: 1.111, w: 1.8, round: 1, down: 1, bevel: 1 },     // a plain floating cylinder, level, each end cut at 45 degrees, so it can be met from either way: 0.45 m to its crown, 20 m long, 0.9 m across
                  rainbow: { h: 2, l: 1, w: 1.8, round: 1, over: 1 } };        // the same pipe bent up and over like a rainbow: 1.5 m at the top, 18 m long, 0.9 m across   // skinny, and shaped like a ship's deck: up a ramp, flat along the top, down a ramp at the far end. 0.75 m high, 26 m long, 0.15 m wide    // a long skinny pipe to test balance on: 0.75 m high, 30 m long, 0.15 m wide
  function layoutFeatures(s, p) {
    const f = s.features; f.length = 0;
    if (!p.features) return;
    // A spine: two kickers back to back. Up the same arc as before to a ridge, then the mirror of it back down to the water.
    const kicker = (x, y, a) => f.push({ type: 1, x, y, a, L: p.kickerLength * 2, W: p.kickerWidth, H: p.kickerHeight, kind: 'spine', spine: 1 });
    // An arch rail for the turn: curved round in plan, and a rainbow in height. It climbs for the first half and
    // comes back down for the second, so the top of the arch is at the far point of the turn.
    const arch = (x, y, a, turn) => f.push({ type: 2, x, y, a, R: ARCH.R, turn, L: ARCH.R * ARCH.sweep, W: ARCH.W, H: ARCH.H, kind: 'arch', rampL: ARCH.R * ARCH.sweep / 2, down: ARCH.R * ARCH.sweep / 2 });
    // A raised pool: a ramp up into water held above the lake, and a ramp back down at the far end. Beside its last few
    // metres, on the side away from the cable, a hubba ledge climbs from the lake, runs level and then slopes down past the end of the pool.
    const pool = (x, y, a, side) => {
      const P = { type: 3, x, y, a, L: POOL.ramp * 2 + POOL.water, W: POOL.W, H: POOL.H, ramp: POOL.ramp, kind: 'pool' };
      const al = -HUBBA.lead, ac = side * (POOL.W / 2 + HUBBA.W / 2), c = Math.cos(a), sn = Math.sin(a);
      f.push({ type: 2, x: x + al * c - ac * sn, y: y + al * sn + ac * c, a, L: HUBBA.lead + P.L, W: HUBBA.W, H: POOL.H + HUBBA.above, kind: 'hubba', noRamp: 1, noLine: 1, follow: { lead: HUBBA.lead, above: HUBBA.above, ramp: POOL.ramp, top: POOL.H } });
      f.push(P);
    };
    // A double pipe (Curtis's reference photo, 2026-12-28: "Ditch the rainbow for it"): two thin pipes side by side on a
    // ramped base, far enough apart that a board turned across them rests on both, a foot just inside each. Three
    // pieces: the pair (what a board across them sits on: only the two crowns hold it, the gap between holds nothing;
    // straight on, it is the low deck between the pipes) and then each pipe by itself, for riding one of them.
    const dbl = (x, y, a) => { const L = p.railLength * DBL.l, H = p.railHeight * DBL.h, down = Math.min(H * 8.5, L * 0.3), c = Math.cos(a), sn = Math.sin(a);
      f.push({ type: 2, x, y, a, L, W: DBL.sep + DBL.pw, H, kind: 'double', down, rampL: 0, round: 0, Wb: DBL.pw, twin: DBL });
      for (const sd of [-1, 1]) f.push({ type: 2, x: x - sd * DBL.sep / 2 * sn, y: y + sd * DBL.sep / 2 * c, a, L, W: DBL.pw, H, kind: 'double', down, rampL: 0, round: 1, Wb: DBL.pw * ROUND_TOP, pairOf: 1, noLine: 1 }); };
    const rail = (kind, x, y, a) => { const r = RAILS[kind], L = p.railLength * r.l, W = p.railWidth * r.w; f.push({ type: 2, x, y, a, L, W, H: p.railHeight * r.h, kind, down: r.over ? L / 2 : r.down ? Math.min(p.railHeight * r.h * 8.5, L * 0.3) : 0, rampL: r.over ? L / 2 : 0, round: r.round || 0, Wb: r.round ? W * ROUND_TOP : 0 });
      // A floating cylinder: level end to end, and each end cut at 45 degrees from the waterline to the top (Curtis, 2026-12-30: "just a
      // floating cylinder, no fancy curves. The ends are 45deg angles the rider can bump up with and transition down").
      if (r.bevel) { const g = f[f.length - 1]; g.rampL = g.down = g.H; g.rampLin = g.downLin = 1; g.downTo = 0.01; g.bevel = 1; } };
    // A park laid out in the editor is plain data, one entry per feature: { kind, x, y, a } with x in metres along the run
    // from tower A's turning point and y across from the cable line, both to the feature's middle, and a in degrees (0 is
    // ridden toward tower B). A spine may have ext (1 or -1: an extension on its right or left), a pool side (a ledge on
    // its right or left, 0 for none), an arch turn. Each feature built carries park, the index of its entry.
    const place = (it, i, A) => {
      const n0 = f.length, a = (+it.a || 0) * DEG, k = it.kind;
      if (k === 'spine') { kicker(0, 0, a); if (it.ext) { const d = (it.ext < 0 ? -1 : 1) * (p.kickerWidth / 2 + SPINE_EXT.W / 2); f.push({ type: 1, x: -d * Math.sin(a), y: d * Math.cos(a), a, L: p.kickerLength * 2, W: SPINE_EXT.W, H: p.kickerHeight + SPINE_EXT.up, kind: 'spine', spine: 1, ext: 1 }); } }
      else if (k === 'kicker') f.push({ type: 1, x: 0, y: 0, a, L: p.kickerLength, W: p.kickerWidth, H: p.kickerHeight, kind: 'kicker' });
      else if (k === 'pool') { pool(0, 0, a, it.side < 0 ? -1 : 1); if (!it.side) for (let j = f.length - 1; j >= n0; j--) if (f[j].kind === 'hubba') f.splice(j, 1); }
      else if (k === 'double') dbl(0, 0, a);
      else if (k === 'arch') arch(0, 0, a, it.turn < 0 ? -1 : 1);
      else if (RAILS[k]) rail(k, 0, 0, a);
      else return;
      const m = f.slice(n0).find(g => g.type === 3) || f[n0], q = featAt(m, m.L / 2, 0), dx = A + (+it.x || 0) - q[0], dy = (+it.y || 0) - q[1];
      for (let j = n0; j < f.length; j++) { f[j].x += dx; f[j].y += dy; f[j].park = i; }
    };
    if (p.circle) {
      const g = loopShape(p), t = { loopX: s.loopX }, kinds = ['box', 'long', 'rail'];
      for (let i = 0; i < g.n; i++) {                    // kicker and rail turn about, one per straight, all on the outside of the loop
        const isRail = i % 2 === 1, kind = kinds[((i - 1) / 2 | 0) % 3], len = isRail ? p.railLength * RAILS[kind].l : p.kickerLength, off = p.featureOut;
        loopAt(t, p, i * (g.straight + g.arc) + g.straight * 0.55 - len / 2);
        const x = t.px - Math.sin(t.pa) * off, y = t.py + Math.cos(t.pa) * off;
        if (isRail) rail(kind, x, y, t.pa); else kicker(x, y, t.pa);
      }
    } else if (p.twoTower) {
      // For each way along the run: a spine out on the rider's right, then rails out on the left. The spines sit over a
      // quarter of the run from the towers (Curtis: "Bring the spines further from the tower so the rider has time to edge into
      // one"), and the rails are spaced so that a landing off a spine has clear water in front of it.
      const len = s.endB - s.endA, o = p.featureOut, A = s.endA;
      if (p.park) { p.park.forEach((it, i) => { if (it) place(it, i, A); }); return; }   // a park from the editor replaces the built-in layout below
      // The kicker comes first with a long gap after it, because the next feature is 18 m across on the other side.
      kicker(A + len * 0.28, o, 0);
      const extAt = [A + len * 0.28, o + p.kickerWidth / 2 + SPINE_EXT.W / 2];   // the first spine's extension, added last so the others keep their places
      rail('battleship', A + len * 0.42, -o, 0);
      // The long rail is off this run: with the spines moved in there is no stretch left for it that keeps the water each side of a tower clear for a cut. rail('long', x, -o, 0) puts it back.
      kicker(A + len * (1 - 0.28), -o, Math.PI);
      // The way back has the standard rail first to line up on, then the long skinny rail about 19 m after it.
      rail('rail', A + len * 0.717, o, Math.PI);
      rail('skinny', A + len * 0.58, o, Math.PI);
      // The raised pool is just past the first kicker on the other side, in line with the battleship: take one or the other.
      // It is last in the list so the others keep their places.
      pool(A + len * 0.221, -o - POOL.out, 0, -1);   // 10 m further along than it was (0.175): the ledge now starts where the pool does, and the rope only lets him out to its line about 45 m from the tower  //   // the ledge is on the pool's far side from the cable now
      // Pipes: a straight one out on the left late on the way out, and a rainbow on the way back. The arch rails that
      // curved round each turn are gone (Curtis: "Remove the arc curved rails"); arch() and curved features still work.
      rail('pipe', A + len * 0.772, -o, 0);   // in line with the way back's spine: it has a ramp at each end, so a rider heading back early along that line rides it, where a rail's square end would stop him
      // Curtis, 2026-12-29: "give a spine an extension, another 4ft wider and 2ft taller added onto the wide side of the
      // spine". A second, taller spine joined to the first one's side away from the cable, the same length, ridges in line.
      // The extension is off the run (Curtis, 2026-12-30: "And remove the spine extension"). This line puts it back:
      // f.push({ type: 1, x: extAt[0], y: extAt[1], a: 0, L: p.kickerLength * 2, W: SPINE_EXT.W, H: p.kickerHeight + SPINE_EXT.up, kind: 'spine', spine: 1, ext: 1 });
      dbl(A + len * 0.579, -o + DBL.inn, Math.PI);   // moved 2026-12-30 (Curtis: "Move the double pipe somewhere else"): way back, after the spine and 3.5 m nearer the cable than the other features, so spine landings come down outside it. It was at 0.40 on the features' line, which is where the pool and ledge now end  //       // where the rainbow pipe was (Curtis: "Ditch the rainbow for it"); rail('rainbow', ...) still works
    }
  }
  // The park on the 2 tower run as plain data, the form layoutFeatures takes in p.park (see place there). This is how
  // the built-in layout is handed to the park editor.
  function parkOf(s) {
    const out = [], A = s.endA || 0, r = v => Math.round(v * 100) / 100, F = s.features;
    const side = (g, h) => Math.sign(-(h.x + Math.cos(h.a) * h.L / 2 - g.x) * Math.sin(g.a) + (h.y + Math.sin(h.a) * h.L / 2 - g.y) * Math.cos(g.a));
    for (const g of F) {
      if (g.kind === 'hubba' || g.pairOf || g.ext) continue;
      const q = featAt(g, g.L / 2, 0), it = { kind: g.type === 1 && !g.spine ? 'kicker' : g.kind, x: r(q[0] - A), y: r(q[1]), a: ((Math.round(g.a / DEG) % 360) + 360) % 360 };
      if (g.type === 3) { const h = F.filter(e => e.kind === 'hubba' && (e.park === g.park) && Math.hypot(e.x - g.x, e.y - g.y) < g.L + 12)[0]; it.side = h ? side(g, h) : 0; }
      if (g.spine) { const e = F.find(e => e.ext && e.park === g.park && Math.hypot(e.x - g.x, e.y - g.y) < g.W); if (e) it.ext = side(g, e); }
      if (g.R) it.turn = g.turn;
      out.push(it);
    }
    return out;
  }
  const ARCH = { R: 10, sweep: Math.PI, W: 0.5, H: 0.6, back: 16 };   // m, rad: the arch rail's radius and how far round it goes, its width and top height, and how far short of the carrier's turning point its centre sits
  const DBL = { inn: 3.5, h: 1, l: 0.89, pw: 0.3, sep: 0.9, deck: 0.25, deckW: 0.4 };   // double pipe: 0.75 m to the crowns and 16 m long at the defaults; m: each pipe's width, their centres apart, how far the deck between them sits under the crowns, and how much of it can be ridden straight on
  let CONTACT = false;     // true while surfaceAt is asked what holds the board up, point by point along it
  const ROUND_TOP = 0.35;  // share of a pipe's width that the board can balance across: the crown
  const DOWN_END = 0.12;   // m, height of the end of a down ramp above the water
  // Raised pool and its hubba ledge, in metres.
  const POOL = { ramp: 5, water: 16, W: 7, H: 0.6, lip: 0.05, out: -1.5 };   // out -1.5 since 2026-12-30: the pool sits 1.5 m nearer the cable than the other features, so that the ledge on its far side is within the rope's reach (11.4 m out); it was 1 m further out  //   // bigger (Curtis, 2026-12-29: "the raised pool can be bigger"; now 16 m of water and 7 m wide; it was 12 and 5); out: its middle sits this much further from the cable than the other features, so the cable-side wall stays where it was  //   // the plastic of each ramp stops 5 cm under the pool's water
  const HUBBA = { lead: 3.75, W: 0.8, above: 0.45 };   // follows the pool since 2026-12-30: lead is the short ramp out of the lake before the pool starts; above is its height over the pool edge all the way along. Before that it had its own sections: { up: 9, flat: 9, down: 11, end: 0.4 }  //   // up: a ramp up from the lake at its start, so it is up, flat, down (Curtis, 2026-12-30: "Put the hubba ledge on the other side of the raised pool. And make it an up, flat, down")  //   // end: the down section is one straight slope and stops this far above the lake (Curtis: "a straight flat down not all the way into the water")  //       // level beside the pool, 45 cm above its water (1.05 m above the lake), then down: 20 m in all (Curtis, 2026-12-29: "Make the pool hubba ledge taller and longer"; it was 6 + 9 m and 15 cm)
  const SPINE_EXT = { W: 1.22, up: 0.61 };                        // m: the extension on a spine's wide side, 4 ft wide and 2 ft taller (Curtis)
  // Water level at (x, y): the lake is 0, a pool's water is higher.
  function waterAt(s, x, y) {
    for (let i = 0; i < s.features.length; i++) {
      const f = s.features[i]; if (f.type !== 3) continue;
      const c = Math.cos(f.a), sn = Math.sin(f.a), al = (x - f.x) * c + (y - f.y) * sn, ac = -(x - f.x) * sn + (y - f.y) * c;
      if (al >= f.ramp && al <= f.L - f.ramp && Math.abs(ac) <= f.W / 2) return f.H;
    }
    return 0;
  }
  function rampLength(p, f) { return f.noRamp ? 0 : f.rampL ? f.rampL : p.railRamp ? Math.min(f.H * 8.5, f.L * 0.45) : 0; }
  // Height and slope of whatever is under (x, y). Writes sType, sH and the slope (sGx, sGy).
  function surfaceAt(s, p, x, y) {
    s.sType = 0; s.sH = 0; s.sGx = 0; s.sGy = 0; s.fi = -1;
    for (let i = 0; i < s.features.length; i++) {
      const f = s.features[i]; frame(f, x, y);
      const c = FR.c, sn = FR.s, al = FR.al, ac = FR.ac;
      let H = 0, sl = 0;
      if (f.type === 1) {
        if (al < 0 || al > f.L || Math.abs(ac) > f.W / 2) continue;
        // A spine is the kicker's arc up to the ridge and its mirror back down: e is the distance in from the nearer end.
        const Lk = f.spine ? f.L / 2 : f.L, far = al > Lk, e = far ? f.L - al : al, sg = far ? -1 : 1;
        const ang = 2 * Math.atan(f.H / Lk), R = Lk / Math.sin(ang), q = Math.sqrt(R * R - e * e);
        H = R - q; sl = sg * e / q;
        if (e < 1.2) { H -= p.rampSink * (1 - e / 1.2); sl += sg * p.rampSink / 1.2; }   // the ramp starts under the water
      } else if (f.type === 3) {
        // Pool: plastic ramps at each end, open water between them (nothing solid there, see waterAt).
        if (al < 0 || al > f.L || Math.abs(ac) > f.W / 2) continue;
        const e = Math.min(al, f.L - al), sg = al < f.L / 2 ? 1 : -1; if (e >= f.ramp) continue;
        const t = e / f.ramp, top = f.H - POOL.lip + p.rampSink;
        H = top * t - p.rampSink; sl = sg * top / f.ramp;   // one straight slope, like the ledge beside it (it was a smooth S curve: top * t * t * (3 - 2 * t))
        s.sType = 1; s.sH = H; s.sGx = sl * c; s.sGy = sl * sn; s.fi = i; s.railOff = ac;
        return;
      } else {
        const acr = (f.twin || f.pairOf) && Math.abs(Math.sin(s.yaw + s.spin - Math.atan2(sn, c))) > 0.6;   // double pipe with the board across it
        if (f.pairOf && acr) continue;                                    // the pair holds a board that is across; one pipe alone holds a board that runs along it
        if (f.twin && !acr && Math.abs(ac) > f.twin.deckW / 2) continue;  // straight on, the pair is only the deck between the pipes
        let tw = 0; if (acr) { tw = Math.abs(ac) - f.twin.sep / 2; if (CONTACT && Math.abs(tw) > f.twin.pw / 2) continue; }   // across: only the two crowns hold the board up, the gap between them and the water outside hold nothing
        if (al < 0 || al > f.L || Math.abs(ac) > Math.max(p.minHang, f.W / 2 + ((f.Wb || f.W) >= EDGE_MIN_W ? p.edgeHang : p.railMargin), p.footLean && Math.abs(Math.sin(s.yaw + s.spin - Math.atan2(sn, c))) > 0.6 ? f.W / 2 + p.footHalf + p.tipReach : 0)) continue;   // board across it: he is on it as long as a foot is over it
        const rl = rampLength(p, f);
        H = f.H;
        if (al < rl) { const t = al / rl; if (f.rampLin) { H *= t; sl = f.H / rl; } else { H *= t * t * (3 - 2 * t); sl = 6 * f.H / rl * t * (1 - t); } }
        if (rl && al < 1.2 && !f.rampLin) { H -= p.rampSink * (1 - al / 1.2); sl += p.rampSink / 1.2; }
        // A battleship comes back down a ramp at the far end, to just above the water.
        if (f.down && al > f.L - f.down) { const t = (f.L - al) / f.down, e0 = f.downTo || DOWN_END, drop = f.H - e0; if (f.downLin) { H = e0 + drop * t; sl = -drop / f.down; } else { H = e0 + drop * t * t * (3 - 2 * t); sl = -6 * drop / f.down * t * (1 - t); } }
        // A pipe's top falls away to each side of its crown. Only the height is used: what tips the rider off is the
        // narrow crown he has to balance on, in the rail balance, not a second push from the slope here.
        // A ledge that follows its pool (Curtis, 2026-12-30: "make the ledge properly follow the pool profile"): a short ramp out of the lake
        // to its height above the pool's edge, then up, flat and down exactly where the pool's ramps and water are, that same height above them.
        if (f.follow) { const w = f.follow, a2 = al - w.lead;
          // Three flat faces with a kink between them (Curtis: "The ledge has to be flat up flat across flat down"): one straight slope from the
          // lake to the top of the pool's ramp, level beside the water, one straight slope down beside the far ramp.
          const up = w.lead + w.ramp, dn = f.L - w.ramp, full = w.above + w.top;
          if (al < up) { H = full * al / up; sl = full / up; if (al < 1.2) { H -= p.rampSink * (1 - al / 1.2); sl += p.rampSink / 1.2; } }
          else if (al > dn) { H = w.above + w.top * (f.L - al) / w.ramp; sl = -w.top / w.ramp; }
          else { H = full; sl = 0; } }
        if (f.round) { const r = f.W / 2; H -= r - Math.sqrt(Math.max(0, r * r - ac * ac)); }
        if (f.twin) { if (!acr) { if (H > 2 * f.twin.deck) H -= f.twin.deck; else { H /= 2; sl /= 2; } }      // the deck, which meets the pipes at the water
          else if (CONTACT) { const r = f.twin.pw / 2; H -= r - Math.sqrt(Math.max(0, r * r - tw * tw)); } }
      }
      s.sType = f.type; s.sH = H; s.sGx = sl * c; s.sGy = sl * sn; s.fi = i; s.railOff = ac;
      return;
    }
  }

  // Game assist: with no steer held, ease onto the centre line of the next feature that faces the rider.
  function lineUp(s, p) {
    const v = Math.hypot(s.vx, s.vy); if (v < 2) return 0;
    const hx = s.vx / v, hy = s.vy / v;
    for (const f of s.features) {
      const c = Math.cos(f.a), sn = Math.sin(f.a); if (f.noLine || c * hx + sn * hy < 0.5) continue;
      const ahead = -((s.x - f.x) * c + (s.y - f.y) * sn), off = (s.x - f.x) * sn - (s.y - f.y) * c;   // feature is off to the right when positive
      const voff = -s.vx * sn + s.vy * c;
      if (ahead > -1 && ahead < 48 && Math.abs(off) < 4.5) {
        // Close in, the assist also leans against the steady pull of the rope, so it settles on the centre line
        // instead of a hand's width to the cable side. A thin rail needs that.
        s.lineBias = Math.abs(off) < 1 ? Math.max(-0.3, Math.min(0.3, (s.lineBias || 0) + off * p.lineHold * (1 / 960))) : 0;
        return Math.max(-0.7, Math.min(0.7, off * 0.9 - voff * 0.75 + s.lineBias));
      }
    }
    return 0;
  }

  function fall(s, why) {
    if (!s.fallen) { s.fallen = why; s.fallTime = 0; s.fallWx = (s.flipAx || 0) * (s.flipV || 0); s.fallWy = (s.flipAy || 0) * (s.flipV || 0); }   // the flip it was turning with goes into the ragdoll
  }

  // ---- Ragdoll: what the rider's body does once a fall has started --------------------------------------------
  // Fourteen points joined by bones of fixed length: head, shoulders, hips, elbows, hands, knees, feet, and one point on
  // the board's toe edge, so the board is a rigid plate strapped to the feet. From the instant of the fall the rider
  // has let go of the handle and steers nothing. The body is not a rope puppet though: joints only bend the way and
  // as far as a body's do, boots hold the shins near square to the board, and a little muscle tone eases the limbs
  // into a loose brace (knees and elbows a bit bent, arms in front). It carries on from the pose, speed, spin and flip
  // of the fall. Water slaps hard at speed and then drags; the board drags most broadside on. Kickers, rails and ledges
  // are solid blocks: a hit stops what hit them and the rest of the body carries on over. The same in both modes.
  // Points: 0 head, 1 2 shoulders, 3 4 hips, 5 6 elbows, 7 8 hands, 9 10 knees, 11 12 feet (odd = nose side), 13 board toe edge.
  const RAG_H = 1 / 240, RAG_N = 14;
  const RAG_MASS = [5, 13, 13, 11, 11, 2.2, 2.2, 1.2, 1.2, 5, 5, 3, 3, 0.5];                 // kg for a 75 kg rider; the board's own mass is shared over 11 to 13
  const RAG_RAD = [0.12, 0.13, 0.13, 0.12, 0.12, 0.05, 0.05, 0.05, 0.05, 0.07, 0.07, 0.05, 0.05, 0.03];   // m
  const RAG_FLOAT = [1.2, 1.6, 1.6, 1.15, 1.15, 1.0, 1.0, 1.0, 1.0, 1.0, 1.0, 1.4, 1.4, 1.4]; // lift under water as a share of weight: the vest floats the chest, the board floats the feet
  const RAG_DRAG = [1.6, 2.0, 2.0, 2.0, 2.0, 1.2, 1.2, 1.2, 1.2, 1.4, 1.4, 0, 0, 0];          // 1/s, how hard still water holds each body part (the board is a plate, see RAG_PLATE)
  const RAG_PLATE = { flat: 26, plane: 30, edge: 1.6, across: 10, dig: 2.2, lift: 2 };                                                  // water on the board: pushed flat through it (1/s, plus 1/m with speed: a moving board still planes), sliced nose or tail first (1/s), and sideways, where with nobody holding an edge the leading rail digs in (1/s, plus 1/m with speed)
  const RAG_BONES = [[1, 2, 0.38], [3, 4, 0.18], [1, 3, 0.51], [2, 4, 0.51], [1, 4, 0.573], [2, 3, 0.573], [0, 1, 0.322], [0, 2, 0.322], [0, 3, 0.765], [0, 4, 0.765],
                     [1, 5, 0.3], [5, 7, 0.29], [2, 6, 0.3], [6, 8, 0.29], [3, 9, 0.46], [9, 11, 0.46], [4, 10, 0.46], [10, 12, 0.46], [11, 12, 0.54], [11, 13, 0.336], [12, 13, 0.336]];
  // How far each joint can go: the nearest and furthest two points may be.
  const RAG_RANGE = [[9, 13, 0.45, 0.67], [10, 13, 0.45, 0.67], [9, 12, 0.58, 0.83], [10, 11, 0.58, 0.83],   // ankles: boots keep the shins within about 25 degrees of square to the board
                     [3, 11, 0.38, 0.9], [4, 12, 0.38, 0.9], [1, 7, 0.2, 0.575], [2, 8, 0.2, 0.575],          // knees and elbows: never folded flat, never locked past straight
                     [1, 9, 0.32, 0.95], [2, 10, 0.32, 0.95], [9, 10, 0.14, 0.75], [0, 9, 0.26, 9], [0, 10, 0.26, 9],   // hips fold only so far; knees stay off the face
                     [7, 4, 0.15, 9], [8, 3, 0.15, 9], [7, 3, 0.11, 9], [8, 4, 0.11, 9], [5, 4, 0.16, 9], [6, 3, 0.16, 9], [7, 0, 0.15, 9], [8, 0, 0.15, 9], [7, 8, 0.06, 9]];
  // Muscle tone: a loose brace the limbs ease towards. [a, b, distance].
  const RAG_TONE = [[3, 11, 0.62], [4, 12, 0.62], [1, 9, 0.7], [2, 10, 0.7], [1, 7, 0.42], [2, 8, 0.42]];   // the legs give way: knees and hips fold
  const RAG_TONE_K = 0.004, RAG_DAMP = 0.02, RAG_WHIP = 0.3;            // per step: how firmly the brace is held, and how fast limbs stop flailing against each other; s: how long a caught edge keeps the body stiff
  const RAG_PROBE = { features: null, sType: 0, sH: 0, sGx: 0, sGy: 0, fi: -1, railOff: 0, wl: 0, wGx: 0, wGy: 0, wVx: 0, cx: 0, vcx: 0 };
  const RAG_HIT = { n: [0, 0, 1], d: 0 };
  // One pass over every bone and joint limit. e runs 0 to 1 over the first moments of the fall: the body starts in
  // exactly the pose it was drawn in, and its bones and limits ease to their true lengths, so nothing snaps.
  function ragSolve(R, e) {
    const P = R.p, W = R.w, nb = RAG_BONES.length, nr = RAG_RANGE.length;
    for (let b = 0; b < nb + nr; b++) {
      const hard = b < nb, B = hard ? RAG_BONES[b] : RAG_RANGE[b - nb], i = B[0] * 3, j = B[1] * 3, d0 = R.d0[b];
      const dx = P[j] - P[i], dy = P[j + 1] - P[i + 1], dz = P[j + 2] - P[i + 2], d = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-6;
      let want;
      if (hard) want = d0 + (B[2] - d0) * e;
      else { const lo = Math.min(B[2], d0) + (B[2] - Math.min(B[2], d0)) * e, hi = Math.max(B[3], d0) + (B[3] - Math.max(B[3], d0)) * e; if (d >= lo && d <= hi) continue; want = d < lo ? lo : hi; }
      const wi = W[B[0]], wj = W[B[1]], k = (d - want) / d / (wi + wj);
      P[i] += dx * k * wi; P[i + 1] += dy * k * wi; P[i + 2] += dz * k * wi;
      P[j] -= dx * k * wj; P[j + 1] -= dy * k * wj; P[j + 2] -= dz * k * wj;
    }
  }
  // Which way the chest faces: square to the shoulder line and the spine.
  function ragFacing(R) {
    const P = R.p, sx = (P[3] + P[6]) / 2 - (P[9] + P[12]) / 2, sy = (P[4] + P[7]) / 2 - (P[10] + P[13]) / 2, sz = (P[5] + P[8]) / 2 - (P[11] + P[14]) / 2;
    const ax = P[3] - P[6], ay = P[4] - P[7], az = P[5] - P[8];
    let cx = (ay * sz - az * sy) * R.sd, cy = (az * sx - ax * sz) * R.sd, cz = (ax * sy - ay * sx) * R.sd; const cn = Math.sqrt(cx * cx + cy * cy + cz * cz) || 1;
    R.cf[0] = cx / cn; R.cf[1] = cy / cn; R.cf[2] = cz / cn;
  }
  // The solid thing, if any, that a ball of radius r at (x, y, z) is inside: writes the way out (RAG_HIT.n) and how deep (d).
  function ragSolid(s, p, R, x, y, z, r) {
    RAG_HIT.d = 0;
    for (let i = 0; i < s.features.length; i++) {
      const f = s.features[i]; frame(f, x, y); const c = FR.c, sn = FR.s, al = FR.al, ac = FR.ac, hw = f.W / 2;
      if (al < -r || al > f.L + r || Math.abs(ac) > hw + r) continue;
      const cl = Math.max(0.01, Math.min(f.L - 0.01, al)), cc = Math.max(-hw, Math.min(hw, ac)), cp = featAt(f, cl, cc);
      surfaceAt(RAG_PROBE, p, cp[0], cp[1]);
      if (RAG_PROBE.fi !== i) continue;
      const H = RAG_PROBE.sH, top = H + r - z; if (top <= 0) continue;
      const gx = RAG_PROBE.sGx, gy = RAG_PROBE.sGy, gn = Math.sqrt(1 + gx * gx + gy * gy);
      let d = top / gn, nx = -gx / gn, ny = -gy / gn, nz = 1 / gn;
      const side = hw + r - Math.abs(ac);
      if (f.type !== 3 && side < d) { const sg = ac < 0 ? -1 : 1; d = side; nx = -sn * sg; ny = c * sg; nz = 0; }
      if (f.type !== 3 && R.h0[i] > 0.15 && al + r < d) { d = al + r; nx = -c; ny = -sn; nz = 0; }                // a square front face
      if (f.type !== 3 && R.h1[i] > 0.15 && f.L + r - al < d) { d = f.L + r - al; nx = c; ny = sn; nz = 0; }       // the drop off the far end
      if (d > RAG_HIT.d) { RAG_HIT.d = d; RAG_HIT.n[0] = nx; RAG_HIT.n[1] = ny; RAG_HIT.n[2] = nz; }
    }
    return RAG_HIT.d > 0;
  }
  function ragStart(s, p) {
    const nf = s.features.length, nc = RAG_BONES.length + RAG_RANGE.length;
    const R = s.rag = { p: new Float64Array(RAG_N * 3), v: new Float64Array(RAG_N * 3), o: new Float64Array(RAG_N * 3), w: new Float64Array(RAG_N), m: new Float64Array(RAG_N),
                        d0: new Float64Array(nc), t0: new Float64Array(RAG_TONE.length), h0: new Float64Array(nf), h1: new Float64Array(nf),
                        cf: [0, 0, 0], sd: -1, acc: 0, t: 0, wet: 0, hit: 0, slap: 0, drag: 0, cx: 0, cy: 0, cz: 0,
                        caught: 0, plant: '', bangs: 0, bang: 0, jolt: 0, bangT: -1, bx: 0, by: 0, bz: 0, peakG: 0 };
    const P = R.p, V = R.v, pose = s.pose;
    RAG_PROBE.features = s.features;
    for (let i = 0; i < RAG_N; i++) { R.m[i] = RAG_MASS[i] * p.riderMass / 75 + (i > 10 ? p.boardMass / 3 : 0); R.w[i] = 1 / R.m[i]; }
    const ya = s.yaw + (s.spin || 0), hx = Math.cos(ya), hy = Math.sin(ya);
    if (pose && pose.pts && pose.pts.length === RAG_N && s.time - pose.t >= 0 && s.time - pose.t < 0.08) {
      // The pose the rider was last drawn in (rider-view.js leaves it on the state), carried on to this instant.
      const age = s.time - pose.t; R.sd = pose.sd || -1;
      for (let i = 0; i < RAG_N; i++) { P[i * 3] = pose.pts[i][0] + s.vx * age; P[i * 3 + 1] = pose.pts[i][1] + s.vy * age; P[i * 3 + 2] = pose.pts[i][2] + s.vz * age; }
    } else {
      // Nothing drawn (a scripted run): a plain standing pose over the board.
      const set = (i, al, ac, z) => { P[i * 3] = s.x + hx * al - hy * ac; P[i * 3 + 1] = s.y + hy * al + hx * ac; P[i * 3 + 2] = z; };
      const zf = s.zb + 0.04, zh = Math.max(s.z, zf + 0.45), zs = zh + 0.5;
      set(0, 0, 0, zs + 0.26); set(1, 0.19, 0, zs); set(2, -0.19, 0, zs); set(3, 0.09, 0, zh); set(4, -0.09, 0, zh);
      set(5, 0.22, 0.05, zs - 0.29); set(6, -0.22, 0.05, zs - 0.29); set(7, 0.1, 0.3, zs - 0.36); set(8, -0.1, 0.3, zs - 0.36);
      set(9, 0.2, 0.2, (zh + zf) / 2); set(10, -0.2, 0.2, (zh + zf) / 2); set(11, 0.27, 0, zf); set(12, -0.27, 0, zf); set(13, 0, 0.2, zf);
    }
    const dist = (a, b) => Math.sqrt((P[a * 3] - P[b * 3]) ** 2 + (P[a * 3 + 1] - P[b * 3 + 1]) ** 2 + (P[a * 3 + 2] - P[b * 3 + 2]) ** 2);
    for (let b = 0; b < nc; b++) { const B = b < RAG_BONES.length ? RAG_BONES[b] : RAG_RANGE[b - RAG_BONES.length]; R.d0[b] = dist(B[0], B[1]); }
    for (let b = 0; b < RAG_TONE.length; b++) R.t0[b] = dist(RAG_TONE[b][0], RAG_TONE[b][1]);
    for (let i = 0; i < nf; i++) {                       // how tall each feature's front and far end stand: a ramp starts at the water, a ledge is a wall
      const f = s.features[i], e0 = featAt(f, 0.01, 0), e1 = featAt(f, f.L - 0.01, 0);
      surfaceAt(RAG_PROBE, p, e0[0], e0[1]); R.h0[i] = RAG_PROBE.fi === i ? RAG_PROBE.sH : 0;
      surfaceAt(RAG_PROBE, p, e1[0], e1[1]); R.h1[i] = RAG_PROBE.fi === i ? RAG_PROBE.sH : 0;
    }
    ragFacing(R);
    // Every point starts with the body's own speed, plus whatever spin and flip it was turning with.
    const cxm = (P[9] + P[12]) / 2, cym = (P[10] + P[13]) / 2, czm = (P[11] + P[14]) / 2;
    const wx = s.fallWx || 0, wy = s.fallWy || 0, wz = s.spinV || 0;
    const zf = (P[35] + P[38]) / 2, span = Math.max(0.3, czm - zf), vfz = Math.max(s.vz - 3, Math.min(s.vz + 3, s.vbz));   // the board's own bounce on the legs, within reason
    for (let i = 0; i < RAG_N; i++) {
      const rx = P[i * 3] - cxm, ry = P[i * 3 + 1] - cym, rz = P[i * 3 + 2] - czm, k = Math.max(0, Math.min(1, (P[i * 3 + 2] - zf) / span));
      V[i * 3] = s.vx + wy * rz - wz * ry; V[i * 3 + 1] = s.vy + wz * rx - wx * rz; V[i * 3 + 2] = vfz + (s.vz - vfz) * k + wx * ry - wy * rx;
    }
    // A caught edge is the hardest slam there is. The edge that leads the slide bites and the board stops dead across
    // itself; the rider, still braced against the pull, has no time to let go of anything and is whipped over that
    // edge at full speed. Sliding toes first that is a faceplant, heels first a back plant. If the chest stops in the
    // water while the legs are still coming over, they fold up over the back: a scorpion.
    if (/^Caught|slipped/.test(s.fallen)) {
      let ex = P[39] - (P[33] + P[36]) / 2, ey = P[40] - (P[34] + P[37]) / 2; const en = Math.sqrt(ex * ex + ey * ey) || 1; ex /= en; ey /= en;
      const slide = s.vx * ex + s.vy * ey, lead = (s.vx * R.cf[0] + s.vy * R.cf[1]);
      R.caught = 1; R.plant = lead >= 0 ? 'face' : 'back';
      for (let i = 11; i < 14; i++) { const across = V[i * 3] * ex + V[i * 3 + 1] * ey; V[i * 3] = (V[i * 3] - 0.95 * across * ex) * 0.6; V[i * 3 + 1] = (V[i * 3 + 1] - 0.95 * across * ey) * 0.6; V[i * 3 + 2] = Math.min(V[i * 3 + 2], 0); }
      // A board that was running straight when it caught (a rail slip, a landing only a little across) still trips: the nose or the edge digs.
      if (Math.abs(slide) < 2) for (let i = 11; i < 14; i++) { V[i * 3] *= 0.4; V[i * 3 + 1] *= 0.4; }
    }
    return R;
  }
  function ragStep(s, p) {
    const R = s.rag, P = R.p, V = R.v, O = R.o, M = R.m, h = RAG_H;
    RAG_PROBE.features = s.features; RAG_PROBE.cx = s.cx; RAG_PROBE.cy = s.cy; RAG_PROBE.vcx = s.vcx;
    R.t += h;
    const e = Math.min(1, R.t / 0.3), ease = e * e * (3 - 2 * e);
    // The board's deck normal, for the water on it.
    const bax = P[33] - P[36], bay = P[34] - P[37], baz = P[35] - P[38], bwx = P[39] - (P[33] + P[36]) / 2, bwy = P[40] - (P[34] + P[37]) / 2, bwz = P[41] - (P[35] + P[38]) / 2;
    let bnx = bay * bwz - baz * bwy, bny = baz * bwx - bax * bwz, bnz = bax * bwy - bay * bwx; const bn = Math.sqrt(bnx * bnx + bny * bny + bnz * bnz) || 1; bnx /= bn; bny /= bn; bnz /= bn;
    const ban = Math.sqrt(bax * bax + bay * bay + baz * baz) || 1, uax = bax / ban, uay = bay / ban, uaz = baz / ban;   // nose to tail
    let wet = 0, slap = 0, drag = 0, sx0 = 0, sy0 = 0, sw0 = 0;
    for (let i = 0; i < RAG_N; i++) {
      const a = i * 3, r = RAG_RAD[i];
      let wl = 0;
      if (s.surface) { s.surface(RAG_PROBE, P[a], P[a + 1]); wl = RAG_PROBE.wl; }
      else if (s.features.length) wl = waterAt(s, P[a], P[a + 1]);
      let az = -G;
      const depth = wl - (P[a + 2] - r);
      if (depth > 0) {
        const sub = Math.min(1, depth / (2 * r)), hs = Math.sqrt(V[a] * V[a] + V[a + 1] * V[a + 1]), vx0 = V[a], vy0 = V[a + 1], vz0 = V[a + 2];
        az += G * RAG_FLOAT[i] * sub;
        if (i > 10) {
          // The board is a plate: water stops it hard flat on, and lets it slice edge on.
          const vn = V[a] * bnx + V[a + 1] * bny + V[a + 2] * bnz, va = V[a] * uax + V[a + 1] * uay + V[a + 2] * uaz;
          const sx = V[a] - vn * bnx - va * uax, sy = V[a + 1] - vn * bny - va * uay, sz = V[a + 2] - vn * bnz - va * uaz, vs = Math.sqrt(sx * sx + sy * sy + sz * sz);
          const kn = Math.exp(-(RAG_PLATE.flat + RAG_PLATE.plane * hs) * sub * h), ka = Math.exp(-(RAG_PLATE.edge + 0.1 * hs) * sub * h), ks = Math.exp(-(RAG_PLATE.across + RAG_PLATE.dig * vs) * (R.caught && R.t < 0.5 ? 5 : 1) * sub * h);   // a caught edge stays buried
          V[a] = vn * bnx * kn + va * uax * ka + sx * ks; V[a + 1] = vn * bny * kn + va * uay * ka + sy * ks; V[a + 2] = vn * bnz * kn + va * uaz * ka + sz * ks;
          az += Math.min(140, RAG_PLATE.lift * hs * hs * sub) * Math.abs(bnz);                 // a board still moving fast and lying flat rides up on the water; it sinks as it slows
        } else {
          // Water at speed is hard: going in, the faster the body is travelling the harder it is stopped (the slap). It
          // does not throw the body back up. Along the surface it drags, harder the faster.
          const kh = Math.exp(-(RAG_DRAG[i] + 0.25 * hs) * sub * h), kz = Math.exp(-(6 + (vz0 < 0 ? 4.5 * hs : 0)) * sub * h);
          V[a] *= kh; V[a + 1] *= kh; V[a + 2] *= kz;
        }
        const dvx = V[a] - vx0, dvy = V[a + 1] - vy0, dvz = V[a + 2] - vz0, f = M[i] * Math.sqrt(dvx * dvx + dvy * dvy + dvz * dvz) / h;
        drag += f; if (dvz > 0 && i < 11) { slap += M[i] * dvz / h; if (i < 5) { sx0 += P[a] * M[i] * dvz; sy0 += P[a + 1] * M[i] * dvz; sw0 += M[i] * dvz; } }
        wet += sub / RAG_N;
      }
      V[a + 2] += az * h;
      O[a] = P[a]; O[a + 1] = P[a + 1]; O[a + 2] = P[a + 2];
      P[a] += V[a] * h; P[a + 1] += V[a + 1] * h; P[a + 2] += V[a + 2] * h;
    }
    // Muscle tone, once a step: limbs ease towards a loose brace, knees fold to the chest side, arms stay in front.
    ragFacing(R);
    const cfx = R.cf[0], cfy = R.cf[1], cfz = R.cf[2];
    const braced = R.caught && R.t < RAG_WHIP;            // a caught edge gives no time to go limp: the body is still stiff as it goes over
    for (let b = 0; b < RAG_TONE.length; b++) {
      const B = RAG_TONE[b], i = B[0] * 3, j = B[1] * 3, dx = P[j] - P[i], dy = P[j + 1] - P[i + 1], dz = P[j + 2] - P[i + 2], d = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-6;
      const want = braced ? R.t0[b] : R.t0[b] + (B[2] - R.t0[b]) * (R.caught ? Math.min(1, (R.t - RAG_WHIP) / 0.3) : ease), wi = R.w[B[0]], wj = R.w[B[1]], k = (braced ? 0.05 : RAG_TONE_K) * (d - want) / d / (wi + wj);
      P[i] += dx * k * wi; P[i + 1] += dy * k * wi; P[i + 2] += dz * k * wi; P[j] -= dx * k * wj; P[j + 1] -= dy * k * wj; P[j + 2] -= dz * k * wj;
    }
    for (let side = 0; side < 2; side++) {
      const hp = (3 + side) * 3, kn = (9 + side) * 3, ft = (11 + side) * 3, sh = (1 + side) * 3, el = (5 + side) * 3, ha = (7 + side) * 3;
      let d = (P[kn] - (P[hp] + P[ft]) / 2) * cfx + (P[kn + 1] - (P[hp + 1] + P[ft + 1]) / 2) * cfy + (P[kn + 2] - (P[hp + 2] + P[ft + 2]) / 2) * cfz;
      if (d < 0.04) { const k = (0.04 - d) * 0.3 * ease; P[kn] += cfx * k; P[kn + 1] += cfy * k; P[kn + 2] += cfz * k; }       // a knee never bends backwards
      d = (P[kn] - P[hp]) * cfx + (P[kn + 1] - P[hp + 1]) * cfy + (P[kn + 2] - P[hp + 2]) * cfz;
      if (d < -0.3) { const k = (-0.3 - d) * 0.2 * ease; P[kn] += cfx * k; P[kn + 1] += cfy * k; P[kn + 2] += cfz * k; }     // and a hip only arches back so far: far enough for the legs to come over in a scorpion
      d = (P[el] - (P[sh] + P[ha]) / 2) * cfx + (P[el + 1] - (P[sh + 1] + P[ha + 1]) / 2) * cfy + (P[el + 2] - (P[sh + 2] + P[ha + 2]) / 2) * cfz;
      if (d > -0.02) { const k = (d + 0.02) * 0.3 * ease; P[el] -= cfx * k; P[el + 1] -= cfy * k; P[el + 2] -= cfz * k; }      // an elbow folds the hand forwards, not back
      d = (P[ha] - P[sh]) * cfx + (P[ha + 1] - P[sh + 1]) * cfy + (P[ha + 2] - P[sh + 2]) * cfz;
      if (d < 0.1) { const k = (0.1 - d) * 0.012 * ease; P[ha] += cfx * k; P[ha + 1] += cfy * k; P[ha + 2] += cfz * k; }       // arms drift to the front of the body
    }
    for (let it = 0; it < 6; it++) ragSolve(R, ease);
    // Speeds from where the points ended up. Then limbs stop flailing against each other: each point's speed is eased
    // towards what it would be if the whole body were turning as one piece.
    let mt = 0, cx = 0, cy = 0, cz = 0, ux = 0, uy = 0, uz = 0;
    for (let i = 0; i < RAG_N; i++) {
      const a = i * 3; V[a] = (P[a] - O[a]) / h; V[a + 1] = (P[a + 1] - O[a + 1]) / h; V[a + 2] = (P[a + 2] - O[a + 2]) / h;
      mt += M[i]; cx += M[i] * P[a]; cy += M[i] * P[a + 1]; cz += M[i] * P[a + 2]; ux += M[i] * V[a]; uy += M[i] * V[a + 1]; uz += M[i] * V[a + 2];
    }
    cx /= mt; cy /= mt; cz /= mt; ux /= mt; uy /= mt; uz /= mt; R.cx = cx; R.cy = cy; R.cz = cz;
    let lx = 0, ly = 0, lz = 0, ixx = 0, iyy = 0, izz = 0, ixy = 0, ixz = 0, iyz = 0;
    for (let i = 0; i < RAG_N; i++) {
      const a = i * 3, m = M[i], rx = P[a] - cx, ry = P[a + 1] - cy, rz = P[a + 2] - cz, vx = V[a] - ux, vy = V[a + 1] - uy, vz = V[a + 2] - uz;
      lx += m * (ry * vz - rz * vy); ly += m * (rz * vx - rx * vz); lz += m * (rx * vy - ry * vx);
      ixx += m * (ry * ry + rz * rz); iyy += m * (rx * rx + rz * rz); izz += m * (rx * rx + ry * ry); ixy -= m * rx * ry; ixz -= m * rx * rz; iyz -= m * ry * rz;
    }
    const c00 = iyy * izz - iyz * iyz, c01 = ixz * iyz - ixy * izz, c02 = ixy * iyz - ixz * iyy, det = ixx * c00 + ixy * c01 + ixz * c02;
    const damp = braced ? 0.08 : RAG_DAMP;
    if (Math.abs(det) > 1e-6) {
      const c11 = ixx * izz - ixz * ixz, c12 = ixy * ixz - ixx * iyz, c22 = ixx * iyy - ixy * ixy;
      const ox = (c00 * lx + c01 * ly + c02 * lz) / det, oy = (c01 * lx + c11 * ly + c12 * lz) / det, oz = (c02 * lx + c12 * ly + c22 * lz) / det;
      for (let i = 0; i < RAG_N; i++) {
        const a = i * 3, rx = P[a] - cx, ry = P[a + 1] - cy, rz = P[a + 2] - cz;
        V[a] += damp * (ux + oy * rz - oz * ry - V[a]); V[a + 1] += damp * (uy + oz * rx - ox * rz - V[a + 1]); V[a + 2] += damp * (uz + ox * ry - oy * rx - V[a + 2]);
      }
    }
    // Kickers, rails, ledges and the pool's ramps are solid. Whatever part meets one loses its speed into it, and rubs
    // along it. The part is eased back out, never thrown: no speed is made by being inside something.
    let hit = 0;
    if (s.features.length) for (let i = 0; i < RAG_N; i++) {
      const a = i * 3;
      if (!ragSolid(s, p, R, P[a], P[a + 1], P[a + 2], RAG_RAD[i])) continue;
      const nx = RAG_HIT.n[0], ny = RAG_HIT.n[1], nz = RAG_HIT.n[2], out = Math.min(RAG_HIT.d, 0.012);
      P[a] += nx * out; P[a + 1] += ny * out; P[a + 2] += nz * out;
      const vn = V[a] * nx + V[a + 1] * ny + V[a + 2] * nz;
      if (vn < 0) {
        V[a] -= 1.05 * vn * nx; V[a + 1] -= 1.05 * vn * ny; V[a + 2] -= 1.05 * vn * nz;
        const tx = V[a] - (V[a] * nx + V[a + 1] * ny + V[a + 2] * nz) * nx, ty = V[a + 1] - (V[a] * nx + V[a + 1] * ny + V[a + 2] * nz) * ny, tz = V[a + 2] - (V[a] * nx + V[a + 1] * ny + V[a + 2] * nz) * nz;
        const ts = Math.sqrt(tx * tx + ty * ty + tz * tz), rub = ts > 1e-6 ? Math.min(1, 0.22 * -vn / ts) : 0;            // wet plastic is slick
        V[a] -= tx * rub; V[a + 1] -= ty * rub; V[a + 2] -= tz * rub;
        hit = Math.max(hit, M[i] * -vn / h);
      }
    }
    for (let i = 0; i < RAG_N * 3; i++) if (V[i] > 30) V[i] = 30; else if (V[i] < -30) V[i] = -30;
    R.wet = wet; R.drag += (drag - R.drag) * 0.1; R.hit = Math.max(hit, R.hit * 0.97); R.slap = Math.max(slap, R.slap * 0.97);
    // A bang: the instant the body slams the water or a feature. Pages read bangs (a count), bang (0 to 1, how hard)
    // and where, for the jolt, the splash and the buzz. peakG is the hardest stop so far, in g on the whole rider.
    const g = Math.max(slap, hit * 0.25) / (mt * G);
    R.peakG = Math.max(R.peakG, g); R.jolt *= 0.985;
    if (g > 1.2 && R.t - R.bangT > 0.25) { R.bangT = R.t; R.bangs++; R.bang = Math.min(1, g / (R.caught ? 4 : 5.5)); R.jolt = Math.max(R.jolt, R.bang); if (sw0 > 0 && slap >= hit * 0.25) { R.bx = sx0 / sw0; R.by = sy0 / sw0; } else { R.bx = cx; R.by = cy; } R.bz = cz; }
    else if (g > 1.2 && R.t - R.bangT < 0.12) { R.bang = Math.max(R.bang, Math.min(1, g / (R.caught ? 4 : 5.5))); R.jolt = Math.max(R.jolt, R.bang); }
  }
  // The engine's own body and board follow the ragdoll, so the camera, spray and anything else that reads the state stays with the rider.
  function ragFollow(s) {
    const R = s.rag, P = R.p, V = R.v;
    s.x = R.cx || s.x; s.y = R.cy || s.y; s.z = (P[11] + P[14]) / 2;
    if (s.surface) s.surface(s, s.x, s.y); else s.wl = s.features.length ? waterAt(s, s.x, s.y) : 0;
    s.zb = Math.max(s.wl - 0.3, Math.min((P[35] + P[38]) / 2 - 0.04, R.cz - 0.5));
    s.vx = (V[9] + V[12]) / 2; s.vy = (V[10] + V[13]) / 2; s.vz = (V[11] + V[14]) / 2; s.vbz = 0;
    s.tension = 0; s.slack = 0; s.fx = 0; s.fy = 0; s.fz = 0; s.legForce = 0; s.waterLoad = 0; s.contactN = 0; s.wetLength = 0;
    s.drag = Math.min(450, R.drag * 0.3); s.airborne = false; s.onFeature = 0; s.edge *= 0.98;
  }

  // Seconds until the board reaches the top of a rise in the water ahead on its present course (a wake), or null if
  // there is none within `within` seconds. Looks along the board's travel over the moving water surface.
  const PROBE = { wl: 0, wGx: 0, wGy: 0, wVx: 0 };
  function crestTime(s, within) {
    PROBE.cx = s.cx; PROBE.vcx = s.vcx;                      // the surface is asked through a stand-in that sits where the tow point is
    PROBE.cy = s.cy; PROBE.wZt = undefined;
    s.surface(PROBE, s.x, s.y, 0); const own = PROBE.wZt !== undefined, h0 = PROBE.wl, rvx = own ? s.vx : s.vx - (PROBE.wVx || 0); let best = h0, bt = 0;   // own: the surface moves its waves itself when asked ahead
    for (let t = 0.03; t <= within + 0.15; t += 0.03) { s.surface(PROBE, s.x + rvx * t, s.y + s.vy * t, t); if (PROBE.wl > best + 0.003) { best = PROBE.wl; bt = t; } else if (t - bt > 0.1) break; }
    return best - h0 > 0.12 && bt <= within ? bt : null;
  }
  function step(s, input, p, dt) {
    if (s.airborne && input.grabOnPad) input.crouch = false;
    // The pop is let go, then the thumb comes straight back for the grab direction, usually before the board has left the
    // water. A touch in that moment is not a new crouch: it must not kill the pop he just asked for.
    if (!s.airborne && !s.wasCrouch && s.popT < 0.45 && input.crouch) input.crouch = false;
    // Pop timing help (boat): a crouch let go a little early on the way into a wake is held until just before the
    // lip, so the legs fire up the face instead of on the flat in front of it. Late is still late.
    if (p.popLead > 0 && s.surface) {
      if (s.heldCrouch && !input.crouch && !s.airborne) {
        // The hold is for a rider swinging in, who meets the lip a moment later. Drifting up the wake without a swing
        // (a re-entry air) the lip is a long way off in time, and holding only made the pop lag. So the slower he crosses,
        // the shorter the hold may be; if the lip is further off than that, the pop fires at once.
        const v = Math.abs(s.vy), k = Math.max(0, Math.min(1, (v - p.popSwing0) / (p.popSwing1 - p.popSwing0))), q = Math.max(0, Math.min(1, (v - p.popSwing1) * 4));
        s.popWait = p.popHoldSlow + (p.popHoldMid - p.popHoldSlow) * k + (p.popBuffer - p.popHoldMid) * q;
        const tl = crestTime(s, p.popBuffer); if (tl !== null && tl - p.popLead > s.popWait) s.popWait = 0;
      }
      s.heldCrouch = !!input.crouch;
      if (s.popWait > 0) { s.popWait -= dt; const tc = s.airborne || input.crouch ? null : crestTime(s, p.popBuffer); if (tc !== null && tc > p.popLead) input = Object.assign({}, input, { crouch: 1 }); else s.popWait = 0; }
    }
    s.time += dt;
    const M = p.riderMass + p.boardMass;
    const down = !!s.fallen;

    // ---- 1. Rider inputs become body targets -------------------------------------
    const planar0 = Math.hypot(s.vx, s.vy);
    let steer = down ? 0 : input.steer;
    if (!steer && !down && !s.airborne && !s.onFeature && p.lineUp > 0 && s.features.length) steer = lineUp(s, p) * p.lineUp;
    // One push of the stick means one thing (Curtis: pressing, balancing and turning were interfering when spinning
    // into slides). A push that began before the board was on the rail, as the spin or as an edge, stays that: it
    // does not also become balance in a 50-50 or a press in a boardslide the moment the board touches down. On a
    // rail the stick balances and presses only after it has been back through the middle.
    // Going light on a rail is not being in the air. Over a bump or the top of a ramp the board can leave the plastic
    // for a tenth of a second without him having jumped; a stick push begun then is still a push on the rail (a press),
    // not an air spin. A pop, a hop of any height, or leaving the rail's end is the air as before.
    s.railFloat = s.airborne && s.onFeature === 2 && s.sType === 2 && !(s.popTime >= 0) && s.time - (s.popAt === undefined ? -9 : s.popAt) > 0.8 && s.zb - s.sH < 0.12 && s.airTime < 0.3;
    if (Math.abs(input.steer || 0) < p.railStickArm) { if (s.stickRailOk === false && s.onFeature === 2 && Math.abs(s.spinV || 0) > 0.5 && !(p.railCarryStop && s.carryDone)) { s.railSettle = p.railSettleTime; s.railSettleTo = (Math.PI / 2) * Math.round((s.spin + s.spinV * (p.landStopSpin ? Math.min(0.12, 1 / p.stickStop + Math.max(0, s.time - (s.airAt === undefined ? -9 : s.airAt) - 0.05) * 0.3) : 0.12)) / (Math.PI / 2)); } s.stickRailOk = true; }
    else if (s.onFeature !== 2 || (s.airborne && !s.railFloat)) s.stickRailOk = false;
    // Curtis, 2026-12-31: "The spinning glitch happened predominantly on the pipe". A hop on a rail (an ollie let go on
    // the pipe's ramp, or the board leaving its round top) is air again and the stick spins him at the air's rate, but
    // the rail still counted the landing as the same visit: the spin was not stopped a second time, and a quarter turn
    // chosen before the hop was still being pulled to, which whipped the board back more than a third of a turn at
    // full speed and then let it run on. Leaving the rail's surface ends the visit: the next touch picks its own quarter.
    // A spin still turning when he comes down from such a hop with the stick let go is stopped the same way (over a
    // rail the air's quick stop does not run, so it used to land turning and coast on round).
    if (s.onFeature !== 2) { s.carryDone = false; s.railTouched = false; s.railHop = false; }
    else if (p.railHopReset && s.airborne && !s.railFloat) { s.railAirT = (s.railAirT || 0) + dt; if (s.stickSpin || s.railAirT > 0.15) { s.carryDone = false; s.railSettle = 0; if (s.railTouched) s.railHop = true; } }   // a landing's small bounce is not a hop: it keeps the quarter already chosen
    else s.railAirT = 0;
    const steerR = s.stickRailOk === false ? 0 : steer;
    // Curtis, 2026-12-30: "When board sliding or 5050, and the line is tight. The rider doesn't spin when pushing the
    // left stick left or right", and "When boardsliding, pushing up or down can move him to nose or tail". On a rail
    // the stick is now: left and right pull a spin off the handle (it needs the tight line), up and down put his
    // weight over the nose or the tail, in a 50-50 and in a boardslide alike. One push means one thing: whichever
    // way the stick went out first owns that push until it comes back to the middle.
    const onRailNow = s.onFeature === 2 && (!s.airborne || s.railFloat) && !down;
    { const ax = Math.abs(input.steer || 0), ay = Math.max(Math.abs(input.lean || 0), input.weight ? 1 : 0);
      const xr = Math.hypot(0.6 * ax, ay) >= ax ? 0.6 * ax : Math.sqrt(Math.max(0, ax * ax - ay * ay));   // the stick's own sideways travel (controls() rounds its corners)
      if (!onRailNow || Math.max(ax, ay) < p.railStickArm) { s.railAxis = 0; s.pullSpent = false; }
      else if (!s.railAxis && (xr > 0.18 || ay > 0.3)) s.railAxis = xr > ay ? 1 : 2; }
    const rss = p.railStickSpin && onRailNow, wIn = rss && s.railAxis !== 2 ? 0 : input.weight, lnR = rss && s.railAxis === 2 ? (input.lean || 0) || input.weight : 0;
    const pullWas = s.railStick || 0;
    s.railStick = rss && s.railAxis === 1 && s.stickRailOk !== false && !s.pullSpent && Math.abs(input.steer || 0) > p.railStickAt ? Math.sign(input.steer) * (0.25 + 0.75 * Math.min(1, (Math.abs(input.steer) - p.railStickAt) / (0.9 - p.railStickAt))) : 0;
    // One push is one pull off the handle: it turns him up to half a turn, and then the stick has to come back to the
    // middle before he can pull again. Held, it used to wind him round and round (290 degrees in 1.2 s).
    if (s.railStick && !pullWas) s.pullFrom = s.spin;
    if (s.railStick && Math.abs(s.spin - s.pullFrom) + Math.abs(s.spinV || 0) * 0.12 >= p.railPullTurn * DEG) { s.pullSpent = true; s.railStick = 0; }
    // Letting go of a pull: the board comes to rest on the quarter it is turning into, like a spin carried on.
    if (pullWas && !s.railStick && onRailNow && !input.spin && Math.abs(s.spinV || 0) > 0.5) { s.railSettle = p.railSettleTime; s.railSettleTo = (Math.PI / 2) * Math.round((s.spin + s.spinV * 0.12) / (Math.PI / 2)); }
    // The stick is not only left and right. While cutting, rolling it back (left then round to 8 o'clock) is the
    // rider pulling back against the rope: they lean further away from it, the edge goes deeper and the weight
    // settles onto the back foot, so the line loads up harder. Rolling it forward eases off the rope.
    const cutting = !down && !s.airborne && !s.onFeature ? Math.min(1, Math.abs(input.steer) / 0.5) : 0;
    s.pullBack = approach(s.pullBack || 0, cutting * Math.max(-1, Math.min(1, (input.lean || 0) / 0.7)), 4 * dt);
    let edgeTarget = s.onFeature === 2 ? s.railRoll : steer * p.edgeMax * DEG * (s.airborne ? 0.5 : s.onFeature ? 0.25 : 1) * (1 + (s.pullBack > 0 ? p.pullBackEdge : p.easeOffEdge) * s.pullBack);   // on a rail the lean is the balance
    const cw = p.edgeModel === 1 ? 1 : p.edgeModel === 0 ? 0 : (s.cutIn || 0);   // 0 carving away from the line .. 1 cutting in against the rope
    // The rider gives before the handle goes. Carving away from the tow point loads the line; as the load nears what
    // the hands can hold the rider lets the edge off, so the board flattens and slides instead of the handle being
    // ripped away. This is what saves a landing in the flats with the edge still held from the cut. Cutting in is left
    // alone: there the lean against the rope is the point, and its load is capped by loadCap.
    const giveAim = s.onFeature === 2 || s.airborne ? 0 : Math.max(0, Math.min(1, (s.tension / p.gripLimit - p.giveFrom) / (p.giveFull - p.giveFrom))) * (1 - (s.cutIn || 0));
    s.give = giveAim > (s.give || 0) ? approach(s.give || 0, giveAim, 12 * dt) : approach(s.give || 0, giveAim, 1.5 * dt);
    // Curtis, 2026-12-30: "make the wrap toggle on off when unsetting your edge briefly on a hard cut. Not random".
    // On a hard toeside cut with the back to the rope (the pose reports it in s.toeBackT), letting the edge off and
    // setting it again within wrapBlip seconds switches the hold between tucked and wrapped. The hold stays as it
    // is until it is switched again. Crouching, changing edge or a longer let-off is not a switch.
    { const toeIn = (input.steer || 0) * Math.cos(s.spin) * (p.stance < 0 ? -1 : 1), okT = !s.airborne && !s.onFeature && !down && !input.crouch;
      if (s.wrapHold === undefined) s.wrapHold = false;
      // Curtis, 2026-12-31: "Toeside hard cuts are still showing him cuffed": the wrap had stuck on (after a blind
      // landing, or a thumb easing off mid cut) and every toe cut after it was wrapped. It now lasts for the cut it was
      // switched on in: it is off again once the toe edge has been let go for longer than the blip, on a change to the
      // heels, and in the air. The let-off has to come back to the middle of the stick to count.
      if (toeIn > 0.3) s.wtOff = 0; else s.wtOff = (s.wtOff || 0) + dt;
      if (s.airborne || toeIn < -0.15 || s.wtOff > p.wrapBlip) s.wrapHold = false;
      if (!okT || toeIn < -0.15) { s.wtHeld = 0; s.wtDrop = -1; }
      else if (toeIn > 0.6) {
        if (s.wtDrop >= 0 && s.time - s.wtDrop < p.wrapBlip && s.time - (s.toeBackT === undefined ? -9 : s.toeBackT) < p.wrapBlip + 0.3) { s.wrapHold = !s.wrapHold; s.wrapFlip = s.time; }
        s.wtDrop = -1; s.wtHeld = (s.wtHeld || 0) + dt;
      } else if (toeIn < 0.12) { if (s.wtHeld >= 0.25 && !(s.wtDrop >= 0)) s.wtDrop = s.time; s.wtHeld = 0; if (s.wtDrop >= 0 && s.time - s.wtDrop >= p.wrapBlip) s.wtDrop = -1; }
    }
    edgeTarget *= 1 - p.giveEdge * s.give;
    const edge0 = approach(s.edge, edgeTarget, p.edgeRate * DEG * dt * (1 + 3 * s.give));
    if (cw > 0 && !s.onFeature) {
      // Progressive edge: the lean bites quickly to edgeBite0 of full, then builds over edgeBuild seconds while
      // it is held, so the pull builds with it. Letting off is quick.
      // Curtis, 2026-12-31: "It feels like the edge is being restricted or aided", worst on the double up approach; and
      // "These things are helping the ride outside of double ups". The build stays. What it no longer does is start
      // again from the first bite after a brief let-off: holding a spot with short pushes he never got past 60% of his
      // edge, and the cut that mattered began from there. What he has built on this side he keeps for edgeKeep
      // seconds off the stick, then it fades over a second. Changing edge, or leaving the water, starts fresh.
      { const sg = Math.sign(edgeTarget), fullK = p.edgeMax * DEG, held = !s.airborne && sg !== 0 && sg === (s.buildSide || 0);
        if (sg !== 0 && sg !== (s.buildSide || 0)) { s.buildSide = sg; s.buildKeep = 0; }
        if (s.airborne || !(p.edgeKeep > 0)) s.buildKeep = 0;
        else if (held && cw < 0.95) { /* not yet leaning on the rope: nothing built, nothing lost */ }
        else if (held) s.buildKeep = Math.max(s.buildKeep || 0, Math.min(1, (Math.abs(s.edge) / fullK - p.edgeBite0) / (1 - p.edgeBite0)) * Math.min(1, Math.abs(edgeTarget) / fullK));
        else { s.buildOff = (held ? 0 : (s.buildOff || 0) + dt); if (s.buildOff > p.edgeKeep) s.buildKeep = Math.max(0, (s.buildKeep || 0) - dt); }
        if (held) s.buildOff = 0; }
      const bite0 = p.edgeBite0 + (1 - p.edgeBite0) * Math.max(0, s.buildKeep || 0);
      const wet1 = !s.airborne, full = p.edgeMax * DEG, goal = edgeTarget, quick = s.edge + (goal - s.edge) * Math.min(1, dt * (wet1 ? 6 : 3));
      const deeper = wet1 && goal * s.edge >= 0 && Math.abs(goal) > Math.abs(s.edge) && Math.abs(s.edge) >= (s.buildKeep > 0 ? bite0 * full - 0.01 : p.edgeBite0 * full);
      let e1 = s.edge;
      if (deeper) e1 += Math.sign(goal) * Math.min((1 - p.edgeBite0) * full / p.edgeBuild * dt, Math.abs(goal - s.edge));
      else e1 = Math.abs(quick) > Math.abs(goal) || goal * s.edge < 0 || Math.abs(quick) <= bite0 * full || !wet1 ? quick : Math.sign(goal) * Math.min(Math.abs(quick), Math.max(Math.abs(s.edge), bite0 * full));
      s.edge = edge0 + (e1 - edge0) * cw;
    } else s.edge = edge0;
    // Ollie, like on a skateboard: crouching puts the weight over the back foot and the nose comes up a little.
    // Letting go stamps the tail down, so the nose snaps up and the water pushes back hard against the steep
    // board. In the air the front foot levels the board out. Only on water: plastic gives nothing to stamp against.
    const onWater = !s.airborne && !s.onFeature && !down;
    // Weight back, held: a manual on the water and a tail press on a rail. The nose comes well up and the
    // rider sits over the back foot. On water the steeper board carries the load on less of its length and drags more.
    const canPress = !down && !s.airborne;
    // In the air he reads where the board will come down and gets his weight over that part of it before it touches.
    if (s.airborne && !down) { const r = landRead(s, p); const want = r && Math.abs(r.u) > p.readFree ? Math.max(-1, Math.min(1, r.u * p.readLean)) : 0; s.antic = (s.antic || 0) + (want - (s.antic || 0)) * Math.min(1, dt / 0.06); s.anticT = r ? r.t : 9; }
    else if (s.landClock > 0.3 || down) s.antic = 0;
    // Curtis's rules: buttering or pressing on the water, the rider always leans against the rope, never toward
    // it, so on water only the trailing end of the board can be pressed. A nose press on the water is therefore
    // something you do in a butter: turn the board yourself until the nose is across or trailing, then press it.
    // Nothing turns the board for you. Only on a rail or box can the rider press the leading end.
    const onWaterNow = canPress && !s.onFeature;
    // Boardslide (Curtis: sliding across a rail the rider "should automatically lean into the tail or nose as it gets
    // over top of the rail. A dead center board slide can be leaned toward the nose or tail when balancing to push the
    // board into a press"). Across a rail the board's length is what the rider balances along. So where the rail sits
    // under the board leans the body onto that end by itself, and the balance stick, which already moves the weight
    // across the rail, leans it toward whichever end of the board points that way. slideLean: + toward the nose.
    // Curtis, 2026-12-30: "Make nose and tail presses relative to the rider". Up on the stick is the foot that leads the
    // way he is going and down is his back foot, riding regular or switch. Which foot leads is read while the board
    // points along his line and kept through a press and while the board is across (a boardslide: the foot that led
    // as he came on), so a press never changes feet because the board turns under him.
    if (s.leadEnd === undefined) s.leadEnd = 1;
    if (!s.pressing && Math.abs(Math.cos(s.spin)) > 0.6) s.leadEnd = Math.cos(s.spin) > 0 ? 1 : -1;
    const leadE = p.pressByRider ? s.leadEnd : 1;
    let slideLean = 0, inSlide = false, leanAsked = false;
    if (canPress && s.onFeature === 2 && s.time - (s.slideOffT === undefined ? -9 : s.slideOffT) < 0.1 && Math.abs(Math.sin(s.spin)) > 0.6 && s.features[s.rfi]) {
      inSlide = true;
      const f = s.features[s.rfi], bh = s.yaw + s.spin, fh = featHeading(f, s.x, s.y), noseAc = -Math.cos(bh) * Math.sin(fh) + Math.sin(bh) * Math.cos(fh);
      const u = -s.slideOff / noseAc;                                          // where the middle of the rail is along the board, + toward the nose
      // The same reading he made in the air, now of where the board really sits: his weight goes over the part of it that is on the rail.
      const ov = boardOver(s, p, f, 0, 0), uu = ov ? ov[1] : 0, auto = Math.abs(uu) > p.readFree ? Math.max(-1, Math.min(1, uu * p.readLean)) / p.slideLeanAuto : 0;
      // Curtis, 2026-12-28: "A boardslide that lands with a foot over the rail should be leaning the weight on that foot
      // to hold the slide". Which feet have the rail under them: one foot on it and the other not is all his weight on that foot.
      let autoF = auto * p.slideLeanAuto;
      // A double pipe: with the board reaching both pipes he stands between two supports, a foot by each, so there is
      // no one foot to put his weight on and the board sits flat (the stick can still lean it). With only one pipe
      // under the board it is read as a rail of that pipe's width, where that pipe is.
      const tw2 = f.twin ? twinUnder(f, s.slideOff, p.boardLength / 2 * Math.abs(noseAc)) : null;
      if (tw2) autoF = 0;                                  // the reading of the pair as one wide box does not apply
      if (tw2 && tw2.both) autoF = 0;
      else if (p.footLean) { const fw = tw2 ? f.twin.pw : f.W, u = tw2 ? -(s.slideOff - tw2.at) / noseAc : -s.slideOff / noseAc, hw = fw / 2 / Math.max(0.3, Math.abs(noseAc)), cov = e => Math.max(0, Math.min(1, (hw - Math.abs(e * p.footHalf - u) + 0.08) / 0.16)), fl = (cov(1) - cov(-1)) * Math.max(0, Math.min(1, (Math.abs(u) - 0.04) / 0.06));   /* dead centre stays flat, his to lean with the stick */ if (Math.abs(fl) > Math.abs(autoF)) autoF = fl; }
      const dirn = Math.cos(fh) * Math.cos(s.yaw) + Math.sin(fh) * Math.sin(s.yaw) < 0 ? -1 : 1;
      const stIn = p.railStickSpin ? lnR : steerR, st = Math.abs(stIn) > 0.15 ? Math.sign(stIn) * (Math.abs(stIn) - 0.15) / 0.85 : 0;   // how far the stick is pushed is how deep the press goes
      const stLean = p.railStickSpin ? -st * leadE : -st * dirn * Math.sign(noseAc); leanAsked = st !== 0;   // up is the nose foot, down the tail foot
      // Pressing an end the rail is not under see-sawed the board over the rail and hopped it. So leaning on the stick
      // also slides the board across until the rail is under that foot (the balance code moves the hips there).
      // Across both pipes of a double pipe the same push puts his weight toward that end: the board slides across only
      // until the pipe on that side is under that foot, and it is that pipe he presses on while the other end lifts.
      const twB = tw2 && tw2.both;
      s.slideHomeWant = leanAsked ? (twB ? stLean * (f.twin.sep / 2 - p.footHalf) * noseAc : -stLean * p.slideShift * noseAc) : undefined;
      // One thing picks the end at a time. The stick, when it is pushed, says which end and how deep; the lean from
      // where the rail sits only fills in when the stick is left alone. Added together they used to cancel and swap
      // ends in the middle of a slide.
      const under = Math.max(0.35, Math.min(1, 0.35 + 0.65 * (twB ? p.footHalf + 0.26 - (u * Math.sign(stLean) + f.twin.sep / 2) : u * Math.sign(stLean) + 0.24) / 0.5));   // how much of that press the rail is in place for yet: it deepens as the board slides across
      slideLean = Math.max(-1, Math.min(1, leanAsked ? stLean * under : autoF * Math.max(0, Math.min(1, 1 - (Math.abs(s.spinV || 0) - 0.5) / 1.5))));   // no leaning onto an end while the board is still turning under him: the rail passes under both ends in turn
    }
    const slidePress = Math.abs(slideLean) > (s.slideWasPress ? 0.03 : 0.1); s.slideWasPress = slidePress;   // a little slack between starting and stopping, so it does not flicker on the line
    // A press that started by itself from the landing holds until the player does something else: steers, spins,
    // presses either end themselves, crouches for a pop, or the board leaves the rail.
    if (s.autoPress && ((s.airborne && s.airTime > 0.15) || s.onFeature !== 2 || down || input.spin || input.crouch || s.popTime >= 0 || Math.abs(steerR) > 0.3 || slidePress)) s.autoPress = 0;
    const landPress = s.autoPress || 0;
    // Stick up and down (Curtis liked this): once the rider is in a press that started by itself on a rail, up and down
    // set how deep it goes. Up is always the nose foot and down the tail foot, so pushing toward the pressed end pokes
    // it further and pushing the other way eases it back, stopping at flat: it never rolls over into the other press.
    // In a boardslide up and down no longer start a press of their own (left and right lean does that). In a 50-50
    // with no press on, on the water and in a cut they do what they always did.
    const autoEnd = slidePress ? (slideLean > 0 ? -1 : 1) : landPress, wSign = (wIn > 0 ? 1 : wIn < 0 ? -1 : 0) * leadE;
    let autoMag = 0;
    if (autoEnd) {
      const base = slidePress ? Math.abs(slideLean) : (s.autoDepth || 1);
      s.depthAdj = Math.max(-base, Math.min(1 - base, (s.depthAdj || 0) + wSign * autoEnd * p.pressDepthRate * dt));
      autoMag = base + s.depthAdj;
      if (!slidePress && autoMag <= 0.001 && !wSign) { s.autoPress = 0; s.depthAdj = 0; }   // eased right back to flat and let go: the press is over
    } else s.depthAdj = 0;
    const wantEnd = autoEnd ? autoEnd : inSlide ? 0 : wSign;          // +1 the board's own tail, -1 its nose
    // Curtis: "The nose foot is always the nose when in a stance." A press belongs to a foot and an end of the
    // board, not to whichever end happens to be in front: forward is always the nose foot, back always the tail
    // foot, riding regular or switch, and a press that is held stays on its foot while the board spins under it.
    const samePress = s.pressing && wantEnd === s.pressEnd;                    // already on this foot: keep it there
    // On the water a press is for when the stick is near straight back or forward. With a cut held, back means
    // pulling against the rope instead (above), so the two never fight.
    const notCutting = !onWaterNow || Math.abs(input.steer) < (s.pressing ? 0.55 : 0.3);
    const tailPress = canPress && notCutting && wantEnd > 0 && s.onFeature !== 1 && (!onWaterNow || samePress || Math.cos(s.spin) > -0.3);
    // Weight forward on a rail or box is a nose press: the rider sits over the front foot, the nose tip stays
    // planted, the board bows under the front foot and the tail lifts, with the back leg poked out straight.
    const nosePress = canPress && notCutting && wantEnd < 0 && s.onFeature !== 1 && (!onWaterNow || samePress || -Math.cos(s.spin) > -0.3);
    const press = tailPress || nosePress;
    // The press comes from where the body is. The rider moves their hips out over the tail or the nose, and the
    // board follows that weight: the further out they get, the harder the press. A light push on the stick is a
    // light press. Holding a key keeps the hips moving out until the rider is fully poked, with one hand off.
    s.pressEnd = press ? wantEnd : 0;
    // s.pokeB is how far out the body is, in the board's own frame: +1 over the tail foot, -1 over the nose foot.
    // Landing into a press: the rider drops straight into the full press position over that end as the legs soak the
    // landing up, rather than building it slowly, and holds it there for as long as the press is held.
    if (!(s.spank > 0) || s.airborne) s.soak = 0;
    const soaking = press && s.soak > 0 && s.onFeature === 2 && !(autoEnd && s.depthAdj < 0) && (!slidePress || leanAsked);   // the lean that only follows where the rail sits stays as light as it is: landing a boardslide a hand off centre used to slam into a full press
    let pokeWant = press ? wantEnd * (soaking && !(landPress && !wSign) ? 1 : autoEnd ? autoMag : Math.min(1, Math.abs(wIn))) : 0;
    if (s.airborne && !down && Math.abs(s.antic) > 0.02 && s.anticT < p.readAhead) pokeWant = -s.antic;   // nose is + along the board, and over the nose foot is - in the body's own count
    // It builds in two stages: the rider gets onto the foot quickly (pressBase), then keeps leaning further out
    // over it for as long as the press is held, so a long hold ends far more poked than a tap.
    const pk0 = s.pokeB || 0, settling = press && pk0 * pokeWant > 0 && Math.abs(pk0) >= p.pressBase;
    s.pokeB = approach(pk0, pokeWant, (!press ? 3 : soaking ? p.pressLandRate : autoEnd ? 3 : settling ? p.pressBuild : p.pressRate) * dt);   // a press that follows the body's lean or the depth stick keeps up with it
    // s.poke is the same thing seen along the direction of travel: + over the trailing end, - over the leading end.
    s.poke = s.pokeB * Math.max(-1, Math.min(1, Math.cos(s.spin) * 3));
    // How the rider came into the press decides its height. Legs already bent when it starts (a landing being
    // soaked up, a crouch, knees giving up a ramp) make a low press with bent knees; coming in standing makes a
    // tall, clean one. It is read as the press starts and for a moment after, then held until the press ends.
    s.pressT = press ? (s.pressT || 0) + dt : 0;
    if (press) {
      const bent = Math.max(0, Math.min(1, (0.84 - (s.z - s.zb)) / 0.18)), hit = s.landClock < 0.45 ? Math.max(0, Math.min(1, s.impactSpeed / 2.5)) : 0;
      // The legs are read once, as the press starts (the press itself moves them afterwards). A landing or a crouch
      // that arrives in the first moments of the press still counts.
      if (s.pressT <= dt) s.pressLow = Math.max(bent, hit, input.crouch ? 1 : 0); else if (s.pressT < 0.35) s.pressLow = Math.max(s.pressLow, hit, input.crouch ? 1 : 0);
      // Curtis, 2026-12-28: "Some nose and tail slides look like he is squatting instead of pressing". The bend that
      // soaked up the landing used to be held for the whole press. Now it is only the landing: once it is soaked he
      // stands back up into the press, leaning over the pressed end. Holding crouch keeps the low press.
      if (p.pressRise && s.pressT >= 0.35 && !input.crouch) s.pressLow = approach(s.pressLow, Math.min(s.pressLow, p.pressLowKeep), p.pressRise * dt);
      s.pressLowPeak = Math.max(s.pressLowPeak || 0, s.pressLow);
    } else s.pressLow = approach(s.pressLow || 0, 0, 2 * dt);
    s.handOff = approach(s.handOff || 0, p.oneHandPress && press && Math.abs(s.pokeB) > p.tweakAt ? 1 : 0, 4 * dt);   // off: both hands stay on the handle in a press (Curtis: "Get rid of the one handed pose it looks silly")
    if (press) s.pressPeak = Math.max(s.pressPeak || 0, Math.abs(s.pokeB));
    s.pressDir = s.poke > 0.02 ? 1 : s.poke < -0.02 ? -1 : 0;
    // On the water a nose press rides on the nose's rocker, which still meets the water nose-up, so it planes
    // like a slightly shallower tail press while the board as a whole tips forward (s.pitch below).
    let trimWant = p.boardTrim + p.pressTrim * (s.poke > 0 ? s.poke : -0.7 * s.poke) * (s.onFeature === 1 ? 0 : 1) + p.pullBackTrim * Math.max(0, s.pullBack || 0), trimRate = 60;
    // On a wake's face the water is already rising under the board and does the kicking, so the tail stamp fades out there.
    if (onWater && s.popTime >= 0) { trimWant = p.boardTrim + p.ollieKick * (1 - Math.max(0, Math.min(1, (s.wRise || 0) / 1.0))); trimRate = p.ollieSnap; }
    else if (onWater && input.crouch) { trimWant = p.boardTrim + p.ollieLoad; trimRate = 25; }
    else if (s.airborne && s.ollied) { trimWant = s.airTime < p.ollieLevel ? p.boardTrim + p.ollieKick * 0.7 : 2; trimRate = 140; }
    s.trim = approach(s.trim, trimWant * DEG, trimRate * DEG * dt);
    s.pressing = press; if (press && s.onFeature === 2) { s.pressSlide += planar0 * dt; s.pokeSlide = (s.pokeSlide || 0) + Math.abs(s.pokeB) * planar0 * dt; s.nosePressed += nosePress === (leadE > 0) ? planar0 * dt : 0; }
    s.tail = approach(s.tail, onWater && !press && (input.crouch || s.popTime >= 0) ? 1 : s.airborne && s.ollied && s.airTime < p.ollieLevel ? 0.6 : 0, 5 * dt);   // how far the hips sit over the back foot, for drawing
    s.reach = approach(s.reach, input.pull ? p.armIn : p.armOut, 2.0 * dt);

    // The board bends while the rider sits into the tail, quickly: a tap loads most of it. It stays bent through the pop.
    if (s.popTime < 0) s.flexLoad = approach(s.flexLoad || 0, input.crouch && !s.airborne && !s.onFeature && !down ? 1 : 0, (input.crouch ? 7 : 3) * dt);
    if (s.wasCrouch && !input.crouch && !s.airborne && !down) { s.popAt = s.time; s.popTime = 0; s.popT = 0; s.ollied = !s.onFeature; s.flexSpent = false; }
    if (!s.airborne && s.popTime < 0 && s.landClock > 0.2 && s.landClock < 1e8) s.ollied = false;
    s.wasCrouch = input.crouch;
    if (s.popTime >= 0) { s.popTime += dt; if (s.popTime > 0.3) s.popTime = -1; }

    // ---- 2. Rope: a spring that can only pull -------------------------------------
    const rx = s.cx - s.x, ry = s.cy - s.y, rz = p.cableHeight + s.cz - s.z;
    const dist = Math.sqrt(rx * rx + ry * ry + rz * rz);
    const ux = rx / dist, uy = ry / dist, uz = rz / dist;
    const stretch = dist - (p.ropeLength + s.reach);
    const V0 = p.cableSpeed / 3.6;
    const rate = (s.vcx - s.vx) * ux + (s.vcy - s.vy) * uy + (s.vcz - s.vz) * uz;
    const k = ropeStiffness(p);
    const c = p.ropeC || 2 * p.ropeDamping * Math.sqrt(k * M);
    let T = 0;
    if (stretch > 0 && !s.rag && s.fallen !== 'Handle ripped away') {   // a fallen rider has let go
      T = Math.max(0, k * stretch + c * rate);
    }
    s.tension = T; s.slack = Math.max(0, -stretch);
    s.fx = T * ux; s.fy = T * uy; s.fz = T * uz;
    s.recentPeak = Math.max(T, s.recentPeak - 900 * dt);
    s.overGrip = T > p.gripLimit ? s.overGrip + dt : 0;
    if (s.overGrip > 0.06) fall(s, 'Handle ripped away');

    // ---- 3. Cable: runs along x, springy sideways and vertically --------------------
    // Straight cable: constant speed. 2 tower: the carrier brakes into each tower, stops and pulls away
    // the other way, so the rider has to carve around the end to keep the line tight.
    const cc = 2 * p.carrierDamping * Math.sqrt(p.cableGive * p.carrierMass);
    if (p.boat) {
      // Boat: far heavier than the rider, on speed control. The tow point does not give. It runs straight along x
      // unless its driver turns it: s.towYaw is the boat's heading, set by the caller (0 is along x, positive to the right).
      const by = s.towYaw || 0;
      s.vcx = V0 * Math.cos(by); s.vcy = by ? V0 * Math.sin(by) : 0; s.vcz = 0; s.cx += s.vcx * dt; s.cy += s.vcy * dt; s.cz = 0;
    } else if (p.circle && s.cu > 0) {
      // Full circle: the carrier holds its speed round the loop and swings through each corner in a fraction
      // of a second. The cable still gives sideways, measured across the direction it is running.
      const was = s.seg;
      s.cu += V0 * dt; loopAt(s, p, s.cu);
      if (s.seg !== was) { s.turns++; s.turnClock = 0; s.turnPeak = 0; }
      s.turnClock += dt; if (s.turnClock < 4) s.turnPeak = Math.max(s.turnPeak, T);
      const tx = Math.cos(s.pa), ty = Math.sin(s.pa), nx = -ty, ny = tx;
      s.vcl += (-T * (ux * nx + uy * ny) - p.cableGive * s.cl - cc * s.vcl) / p.carrierMass * dt;
      s.vcz += (-T * uz - p.cableGive * s.cz - cc * s.vcz) / p.carrierMass * dt;
      s.cl += s.vcl * dt; s.cz += s.vcz * dt;
      s.cx = s.px + nx * s.cl; s.cy = s.py + ny * s.cl;
      s.vcx = tx * V0 + nx * s.vcl; s.vcy = ty * V0 + ny * s.vcl;
    } else {
    if (p.twoTower) {
      let toEnd = s.dir > 0 ? s.endB - s.cx : s.cx - s.endA;
      if (toEnd <= 0) { s.dir = -s.dir; s.turns++; s.turnClock = 0; s.turnPeak = 0; toEnd = s.endB - s.endA; }
      // The carrier holds full speed until it has just enough room left to stop, so the line keeps pulling the
      // rider in towards the tower. It brakes hard and late (turnBrake) and pulls away more gently (turnAccel).
      const brake = p.turnBrake || p.turnAccel, want = s.dir * Math.min(V0, Math.sqrt(2 * brake * toEnd) + 0.2);
      s.vcx = approach(s.vcx, want, (want * s.vcx > 0 && Math.abs(want) < Math.abs(s.vcx) ? brake : p.turnAccel) * dt);
      s.turnClock += dt;
      if (s.turnClock < 4) s.turnPeak = Math.max(s.turnPeak, T);
    } else s.vcx = V0;
    s.vcy += (-T * uy - p.cableGive * s.cy - cc * s.vcy) / p.carrierMass * dt;
    s.vcz += (-T * uz - p.cableGive * s.cz - cc * s.vcz) / p.carrierMass * dt;
    s.cx += s.vcx * dt; s.cy += s.vcy * dt; s.cz += s.vcz * dt;
    }

    // Fallen: the rider is a ragdoll from here on, stepped at its own fixed rate. The tow carries on without them.
    if (s.rag) {
      s.fallTime += dt; s.rag.acc += dt;
      while (s.rag.acc >= RAG_H) { ragStep(s, p); s.rag.acc -= RAG_H; }
      ragFollow(s);
      return s;
    }

    // ---- 4. Water on the board ----------------------------------------------------
    let wx = 0, wy = 0, wz = 0;
    // The lake is 0; over a raised pool the water is higher; behind a boat it is the wake, a sloped surface that
    // travels with the boat, so it also rises or falls under a board that moves across it.
    let wl = 0, gx = 0, gy = 0, rise = 0;
    if (s.surface) { s.surface(s, s.x, s.y); wl = s.wl; gx = s.wGx; gy = s.wGy; rise = s.wZt !== undefined ? gx * s.vx + gy * s.vy + s.wZt : gx * (s.vx - s.wVx) + gy * s.vy; }
    else if (s.features.length) wl = waterAt(s, s.x, s.y);
    s.wRise = rise;
    const vbr = s.vbz - rise, gl = Math.sqrt(1 + gx * gx + gy * gy);   // board's vertical speed relative to the water under it
    const depth = wl - s.zb;
    // Riding into the outside of a pool: the water level steps up further than a board can climb.
    if (wl - (s.wl || 0) > 0.3 && depth > 0.35 && !down) fall(s, 'Hit the side of the pool');
    s.wl = wl;
    const planar = Math.sqrt(s.vx * s.vx + s.vy * s.vy);
    const speed = Math.sqrt(planar * planar + vbr * vbr);
    s.waterLoad = 0; s.drag = 0; s.wetLength = 0; s.attack = 0;

    // Nose follows the direction of travel, and leads across the flow on edge.
    // Below walking pace there is no clear direction of travel, so the board holds its heading.
    const course = planar > 0.5 ? Math.atan2(s.vy, s.vx) : s.yaw;
    const lead = planar > 0.5 ? p.edgeLead * DEG * (s.edge / (p.edgeMax * DEG)) : 0;
    // In the air the board keeps its heading unless the rider turns it, so a jump
    // that drifts sideways lands with the board across its direction of travel.
    let turn = course + lead - s.yaw;                 // shortest way round, so the board can come about at a tower
    turn -= 2 * Math.PI * Math.round(turn / (2 * Math.PI));
    // Which of the two is in play: turning toward the side the tow point is on, with it well off to that side.
    // Sides are judged across the way the tow point is travelling, so the answer does not change as the rider's own
    // track swings in toward the line.
    const tc = Math.hypot(s.vcx, s.vcy) > 0.5 ? Math.atan2(s.vcy, s.vcx) : s.yaw, ct = Math.cos(tc), stc = Math.sin(tc);
    const hl0 = Math.hypot(rx, ry) || 1, mSide = -(rx / hl0) * stc + (ry / hl0) * ct, withTow = Math.cos(course - tc) >= 0 ? 1 : -1;
    const toward = !down && !s.onFeature && steer * withTow * mSide > 0 ? Math.min(1, Math.abs(steer) / 0.3) * Math.min(1, Math.abs(mSide) / p.cutInSide) : 0;
    s.cutIn = approach(s.cutIn || 0, toward, 3 * dt);
    const yaw0 = turn * Math.min(1, dt / (s.airborne ? p.yawTimeAir : p.yawTime));
    if (cw > 0) {
      // Cutting in, the board turns in as soon as the rider asks, ahead of the lean, and then keeps leading the travel
      // direction, so the edge keeps biting and the pull keeps building as speed comes up. Angles are measured from
      // the way the tow point is travelling.
      const want = down ? 0 : steer * withTow, travel = Math.atan2(-s.vx * stc + s.vy * ct, Math.max(1, s.vx * ct + s.vy * stc)), lead1 = want * travel + p.headingLead * DEG;
      const headWant = want ? Math.sign(want) * Math.max(0, Math.min(p.headingLimit * DEG, Math.max(Math.abs(want) * p.maxHeading * DEG, lead1))) : travel;
      let t1 = tc + headWant - s.yaw; t1 -= 2 * Math.PI * Math.round(t1 / (2 * Math.PI));
      s.yaw += yaw0 * (1 - cw) + t1 * Math.min(1, dt * (s.airborne ? 2 : p.turnRate)) * cw;
    } else s.yaw += yaw0;

    let ax = 0, ay = 0, az = 0, aN = 0, aDrag = 0;
    const wetNow = depth > 0 && speed > 0.1, sinkAfter = p.twoTower ? p.sinkGrace : p.boat ? 0.6 : 0.35;
    if (wetNow && cw > 0) {
      // Lean against the rope. The water holds the rider up with N, and a rider leaning away from the rope by the
      // lean angle pushes on the water with N tan(lean) sideways. Most of that push points straight away from the
      // tow point, so it goes into the line as tension. The rest points across, to the side being edged to.
      const q = 0.5 * RHO * speed * speed, B = p.boardWidth, vn = vbr / gl;
      const tau = Math.max(0, Math.min(35 * DEG, s.trim + Math.atan2(-vn, Math.max(speed, 2))));
      const wet = Math.min(p.boardLength, depth / Math.sin(Math.max(s.trim, 2 * DEG))), lam = wet / B;
      const CL = 0.012 * Math.pow(tau / DEG, 1.1) * lam / Math.sqrt(lam + 0.2);   // Savitsky flat plate, softened at first touch
      const N = q * B * B * CL + RHO * G * 0.5 * wet * depth * B;
      s.nHold = (s.nHold || 0) + (N - (s.nHold || 0)) * Math.min(1, dt / 0.2);     // legs even out short dips in load
      const W = M * G, Ng = Math.max(W, Math.min(p.loadCap * W, Math.max(N, s.nHold)));
      const hl = Math.hypot(rx, ry) || 1, rhx = rx / hl, rhy = ry / hl;           // toward the tow point, level
      const sgn = Math.sign(s.edge), tx = -sgn * rhy, ty = sgn * rhx;             // across the rope, to the edged side
      const bite = Math.min(1, q / (0.5 * RHO * 36));                             // no hold below about 6 m/s
      const S = Math.tan(Math.abs(s.edge)) * p.leanGrip * Ng * bite;
      const cb = Math.cos(p.driveAngle * DEG), sb = Math.sin(p.driveAngle * DEG), spd = Math.max(planar, 0.5);
      const lsx = -sgn * s.vy / spd, lsy = sgn * s.vx / spd;
      let lx = -rhx * cb + tx * sb + lsx * p.liftShare, ly = -rhy * cb + ty * sb + lsy * p.liftShare;
      const ln = S / (Math.hypot(lx, ly) || 1); lx *= ln; ly *= ln;
      const fwd = (lx * s.vx + ly * s.vy) / spd;                                  // never thrust
      if (fwd > 0) { lx -= fwd * s.vx / spd; ly -= fwd * s.vy / spd; }
      // a flat board resists sliding sideways across the rope, which settles the rider behind the boat
      const vt = -(s.vx - s.vcx) * rhy + (s.vy - s.vcy) * rhx, flatness = 1 - Math.abs(s.edge) / (p.edgeMax * DEG);
      const D = N * Math.tan(s.trim) + q * p.skinFriction * wet * B + p.edgeDrag * S + N * p.butterDrag * Math.sin(s.spin) * Math.sin(s.spin);
      wx = lx + p.finDamp * vt * flatness * rhy - D * s.vx / spd - N * gx / gl;
      wy = ly - p.finDamp * vt * flatness * rhx - D * s.vy / spd - N * gy / gl;
      wz = N / gl;
      if (down) { wx -= 220 * (s.vx - s.wVx); wy -= 220 * (s.vy - (s.wVy || 0)); wz -= 500 * vbr; }
      s.waterLoad = N; s.wetLength = wet; s.attack = tau / DEG; s.sideLoad = S;
      s.drag = -(wx * s.vx + wy * s.vy) / Math.max(0.1, planar);
      ax = wx; ay = wy; az = wz; aN = N; aDrag = s.drag; wx = 0; wy = 0; wz = 0;
      if (cw >= 1) { s.catchTime = 0; s.sinkTime = depth > 0.4 ? s.sinkTime + dt : 0; if (s.sinkTime > sinkAfter && !down) fall(s, 'Sank, not enough speed'); }
    }
    if (wetNow && cw < 1) {
      const cy = Math.cos(s.yaw), sy = Math.sin(s.yaw);
      const ce = Math.cos(s.edge), se = Math.sin(s.edge);
      const ct = Math.cos(s.trim), st = Math.sin(s.trim);
      // Normal of the board's top face: tipped back by trim, sideways by edge.
      const nx = -ce * st * cy - se * sy;
      const ny = -ce * st * sy + se * cy;
      const nz = ce * ct;
      const intoBase = -(s.vx * nx + s.vy * ny + vbr * nz) / speed;
      const attack = Math.asin(Math.max(-1, Math.min(1, intoBase))) / DEG;
      const wet = Math.min(p.boardLength, depth / Math.sin(Math.max(s.trim, 2 * DEG)));
      let N = planingForce(speed, attack, wet / p.boardWidth, p.boardWidth);
      // Board fully wetted: the fit stops growing, so keep the load rising with depth. [G]
      const fullDepth = p.boardLength * Math.sin(Math.max(s.trim, 2 * DEG));
      if (depth > fullDepth) N *= depth / fullDepth;
      const q = 0.5 * RHO * speed * speed;
      const area = wet * p.boardWidth;

      // Drag along the direction of travel. The backward tilt of N is drag as well.
      const across = Math.sin(s.spin) * Math.sin(s.spin);               // 0 board straight .. 1 board sideways to the travel
      const D = q * p.skinFriction * area + N * (p.dragOffEdge * ce * ce + p.dragOnEdge * se * se + p.butterDrag * across);
      // Sideways hold of a flat board.
      const slip = -s.vx * sy + s.vy * cy;
      const side = -q * area * p.flatGrip * ce * slip / speed;

      // A sloped surface pushes out of its face, so a wake's ramp both lifts the board and pushes it back down the slope.
      wx = N * nx - D * s.vx / speed - side * sy - N * nz * gx / gl;
      wy = N * ny - D * s.vy / speed + side * cy - N * nz * gy / gl;
      wz = N * nz / gl - D * vbr / speed;
      if (down) { wx -= 220 * s.vx; wy -= 220 * s.vy; wz -= 500 * vbr; }

      s.waterLoad = N; s.wetLength = wet; s.attack = attack;
      s.drag = -(wx * s.vx + wy * s.vy) / Math.max(0.1, planar);

      // Water on the top face of an edged board: a caught edge.
      // Caught edge: the board is sliding towards the rail that is dug in.
      const caught = cw < 0.5 && slip * s.edge > 0 && Math.abs(slip) > p.catchSlip &&
                     Math.abs(s.edge) > 10 * DEG && depth > 0.01;
      s.catchTime = caught ? s.catchTime + dt : 0;
      if (s.catchTime > 0.05) fall(s, 'Caught an edge');
      s.sinkTime = depth > 0.4 ? s.sinkTime + dt : 0;
      // On a 2 tower cable a slow rider sinks for a moment at the turn and the carrier pulls them back out.
      if (s.sinkTime > sinkAfter && !down) fall(s, 'Sank, not enough speed');
      if (cw > 0) { wx += (ax - wx) * cw; wy += (ay - wy) * cw; wz += (az - wz) * cw; s.waterLoad += (aN - s.waterLoad) * cw; s.drag += (aDrag - s.drag) * cw; }
    } else if (wetNow) { wx = ax; wy = ay; wz = az; }
    else s.catchTime = 0;

    // ---- 4b. Kicker or rail under the board ---------------------------------------
    // Plastic is a stiff, slippery surface. It pushes straight out of its face, so a kicker's slope turns
    // forward speed into height and takes some speed away. There is almost no sideways hold on it.
    let support = false;
    if (s.features.length) {
      // The board touches at seven points along its length, each a stiff spring against the surface under it.
      // Their heights follow the board's pitch and its rocker, so the nose climbs a kicker before the feet do,
      // the tail is the last thing on the lip, and a board on a flat box sits on its belly and can rock.
      const bh = s.yaw + s.spin, bcx = Math.cos(bh), bsy = Math.sin(bh), cp = Math.cos(s.pitch), sp = Math.sin(s.pitch);
      const hl = p.boardLength / 2 * 0.9;
      let Nn = 0, tq = 0, cen = 0, cx3 = 0, cy3 = 0, cz3 = 0, tType = 0, tFi = -1, slope = 0, slopeW = 0, nose = 0, tail = 0, topH = 0;
      if (!down) for (let i = -3; i <= 3; i++) {
        const u = hl * i / 3;
        CONTACT = true; surfaceAt(s, p, s.x + u * cp * bcx, s.y + u * cp * bsy); CONTACT = false;
        if (!s.sType) continue;
        const along = s.sGx * bcx + s.sGy * bsy;                        // slope of the surface along the board
        slope += along; slopeW++;
        // A pressed board bends: the pressed tip stays planted and the rider's weight pushes the board down inside it, so that end bows upward (more rocker).
        const fb = pressShape(u, s.bendSide, s.bend, p.boardLength / 2, p.boardRocker, p.boardRockerType);
        const zi = s.zb + u * sp + (p.boardRocker * rockerShape(u / (p.boardLength / 2), p.boardRockerType) + fb) * cp, pn = s.sH - zi;
        if (pn <= 0 || pn > (s.onFeature ? 0.45 : 0.3)) continue;        // a deep overlap is the side or end wall, judged below
        const rise = s.sGx * s.vx + s.sGy * s.vy, nz = 1 / Math.sqrt(1 + s.sGx * s.sGx + s.sGy * s.sGy);
        const Ni = Math.max(0, p.contactStiff * Math.min(pn, 0.15) - p.contactDamp * (s.vbz + s.pitchV * u * cp - rise));
        if (Ni <= 0) continue;
        cx3 -= Ni * s.sGx * nz; cy3 -= Ni * s.sGy * nz; cz3 += Ni * nz;
        tq += Ni * nz * u * cp; cen += Ni * u; Nn += Ni; topH = Math.max(topH, s.sH);
        if (i > 0) nose += Ni; else if (i < 0) tail += Ni;
        tType = s.sType; tFi = s.fi;
      }
      // Only the very tip on a rail or box, with his weight out past it: nothing can hold him up there (Curtis: the nose
      // and tail were "acting like a spring on some tip of board landings on rails"). The feet used to lever the board
      // level about that tip and throw him up off it. Now the tip carries only a little and scrapes off: he misses the rail.
      if (p.tipSlip && Nn > 0 && tType === 2 && Math.abs(cen / Nn) > p.tipOnly * p.boardLength / 1.5) { const cap = p.tipSlipHold * (p.riderMass + p.boardMass) * 9.81, k = Math.min(1, cap / Nn); Nn *= k; tq *= k; cen *= k; cx3 *= k; cy3 *= k; cz3 *= k; nose *= k; tail *= k; s.tipSlipT = (s.tipSlipT || 0) + dt; } else s.tipSlipT = 0;
      // The same for a board across a rail with no foot over it at all: it cannot ride along level on its tip with him out beside the rail.
      if (p.footLean && p.tipSlip && Nn > 0 && tType === 2 && !s.tipSlipT) { const f = s.features[tFi]; frame(f, s.x, s.y); if (Math.abs(Math.sin(bh - Math.atan2(FR.s, FR.c))) > 0.6 && FR.al > 0 && FR.al < f.L && Math.abs(FR.ac) > f.W / 2 + p.footHalf + p.tipReach) { const cap = p.tipSlipHold * (p.riderMass + p.boardMass) * 9.81, k = Math.min(1, cap / Nn); Nn *= k; tq *= k; cen *= k; cx3 *= k; cy3 *= k; cz3 *= k; nose *= k; tail *= k; s.tipSlipT = dt; } }
      s.contactN = Nn; s.noseN = nose; s.tailN = tail;
      surfaceAt(s, p, s.x, s.y);
      s.riseRate = s.sType === 2 || (s.fi >= 0 && s.features[s.fi].type === 3) ? s.sGx * s.vx + s.sGy * s.vy : 0;
      const pen = s.sH - s.zb;
      if (Nn > 0 && !s.sType) { s.sType = tType; s.fi = tFi; s.sH = topH; s.railOff = 0; s.onEdge = 0; s.edgeK = 0; }   // only the nose or tail is on it
      const centreOn = s.fi >= 0 && tFi === s.fi && Nn > 0 && pen > -0.3;
      // The rider keeps their weight over whatever part of the board is touching, and moves it back for a
      // press. The feet also twist the board towards the angle the rider wants, within what ankles can do.
      if (Nn > 0) {
        const sw = s.pokeB > 0.02 ? 1 : s.pokeB < -0.02 ? -1 : 0;     // +1 presses the board's own tail end, -1 its nose end
        const pk = s.pokeB;                             // how far out over that end the body is
        const want = cen / Nn - 0.36 * pk;
        s.loadAt = approach(s.loadAt, Math.max(-p.weightShift, Math.min(p.weightShift, want)), 4 * dt);
        const flat = slopeW ? Math.atan(slope / slopeW) : 0;
        // The board's angle follows the body out, so a press never snaps on (that levered the board up and threw the rider).
        const aim = flat + p.pressTrim * DEG * pk;
        if (sw) s.bendSide = -sw;
        s.bend = approach(s.bend, sw ? Math.min(p.boardFlex * DEG, Math.abs(s.pitch - flat)) : 0, 1.5 * dt);   // the hinge angle follows how far the board is tipped off the surface
        const ankle = Math.max(-p.ankleMax, Math.min(p.ankleMax, p.ankleStiff * (aim - s.pitch) - p.ankleDamp * s.pitchV));
        s.pitchV += (tq - Math.max(0, s.legForce) * s.loadAt * cp + ankle) / p.boardPitchInertia * dt;
        s.pitch += s.pitchV * dt;
      }
      if (s.sType && (pen > 0 || Nn > 0) && !down) {
        const f0 = s.features[s.fi], f0h = featHeading(f0, s.x, s.y), f0c = Math.cos(f0h), f0s = Math.sin(f0h), vacross = -s.vx * f0s + s.vy * f0c;
        if (pen > 0.35 && !s.onFeature && Math.abs(s.railOff) > f0.W / 2 - 0.25 && s.railOff * vacross < 0 && Math.abs(vacross) < 2.5 && s.sType === 2) {
          // Brushed the side at a shallow angle: the board glances off and slides along it, as in the demo.
          const push = (Math.max(p.minHang, f0.W / 2 + p.railMargin) + 0.03) * Math.sign(s.railOff) - s.railOff, k = -1.3 * vacross;
          s.x += -f0s * push; s.y += f0c * push;
          s.vx += -f0s * k; s.vy += f0c * k; s.bumped = s.time;
        }
        else if (pen > 0.35 && !s.onFeature) fall(s, f0.type === 3 ? 'Hit the pool' : s.sType === 1 ? (f0.spine ? 'Hit the spine' : 'Hit the kicker') : f0.kind === 'hubba' ? 'Hit the ledge' : 'Hit the rail');
        else if (Nn > 0) {
          const f = s.features[s.fi], fc = f0c, fs = f0s;
          const mu = p.plasticFriction * Nn / Math.max(0.5, planar);

          const vac = -s.vx * fs + s.vy * fc;              // speed across the feature
          let Fa;
          if (s.sType === 2 && centreOn) {
            // Rail: an upside-down pendulum across it. The pressure point under the feet can only move as far
            // as the rail and board allow, so a narrow rail gives less to balance with than a wide box.
            s.railKind = f.kind; s.rfi = s.fi;
            // A new landing on this rail starts the balance afresh. The board chatters on plastic, losing touch for a
            // frame or two many times a second, and that must not count as landing again: it kept throwing the
            // pressure point back toward the middle, which fought an edge slide (Curtis: the 50-50 on rail edges
            // "gets glitchy like it can't choose which to do").
            const fresh = !(s.railSeenFi === s.fi && s.time - (s.railSeenT || 0) < 0.2);
            s.railSeenFi = s.fi; s.railSeenT = s.time;
            if (fresh) { s.lockTime = 0; s.cop = Math.max(-0.2, Math.min(0.2, s.railOff)); }
            const leg = Math.max(0.4, s.z - s.zb), w = Math.sqrt(G / leg), off = s.railOff;
            s.slideOff = off; s.slideOffT = s.time;
            const dirn = fc * Math.cos(s.yaw) + fs * Math.sin(s.yaw) < 0 ? -1 : 1;   // steer is board-right
            // A board turned across the rail has its whole length to balance along, so a boardslide is the steady
            // way to sit on a rail, and spinning onto one does not tip the rider off.
            const reach = Math.max(p.minReach, Math.min((f.Wb || f.W) / 2, 0.21) + 0.04) + Math.abs(Math.sin(s.spin)) * p.slideReach;
            const auto = p.balanceHelp * (1.6 * off + 1.3 * vac / w);
            // Curtis: "Get rid of boardslide balancing". With the board across the rail there is no side to side balance
            // to manage: left and right no longer move the weight across the rail, they press the end of the board on
            // that side (see the press section), the hips are held over the rail, and the board cannot slip out.
            const bslide = Math.abs(Math.sin(s.spin)) > 0.6, steerB = bslide || p.railStickSpin ? 0 : steerR;
            // In a boardslide the hips stay where they came down along the board (within reach of the rail), so a slide
            // landed with the rail under the nose or tail stays a nose or tail slide. They used to be pulled back to the
            // middle in about a second, and the press faded out by itself.
            if (bslide && !s.wasBslide) s.slideHome = Math.max(-p.slideHomeMax, Math.min(p.slideHomeMax, off));
            const home0 = s.slideHome || 0;
            if (bslide && s.slideHomeWant !== undefined) s.slideHome = approach(s.slideHome, s.slideHomeWant, p.slideShiftRate * dt);
            const homeV = bslide ? ((s.slideHome || 0) - home0) / dt : 0;
            s.wasBslide = bslide; const home = bslide ? s.slideHome : 0;
            // A nose or tail slide: where along the board the feature is holding him up, from the middle of the board.
            // His weight has to be over that (Curtis: "the press pose needs to be over that end of the board").
            { const bh = p.boardLength / 2, t2 = f.twin ? twinUnder(f, off, bh * Math.abs(Math.sin(s.spin))) : null, fw = t2 ? f.twin.pw / 2 : f.W / 2, o2 = t2 ? off - t2.at : off, lo = Math.max(o2 - bh, -fw), hi = Math.min(o2 + bh, fw); s.slideOver = approach(s.slideOver || 0, bslide && hi > lo && !(t2 && t2.both) ? Math.abs((lo + hi) / 2 - o2) : 0, 3 * dt); }
            let goal = bslide ? off : Math.max(-reach, Math.min(reach, auto - steerB * dirn * p.copReach));
            // Edge slide (Curtis: the 90 degree edge of ledges and rails can be slid, not just the flat top). With the
            // hips out by the corner the board drops onto the corner and tips over it: the corner is then the only
            // support, so there is little to balance with, like a thin rail, and the rider leans on the rope. Bringing
            // the hips back over the top puts the board flat again.
            const hw = f.W / 2, edgy = (f.Wb || f.W) >= EDGE_MIN_W, aoff = Math.abs(off);
            const band = Math.min(p.edgeBand, hw * 0.3);
            // How far onto the corner he is comes from where his weight is, a little at a time (Curtis: the 50-50 was
            // "locking between the edge and the top of the rail"). It used to be a switch with two poses 24 degrees and
            // several centimetres apart, flipped at one line and back at another, and everything else switched with it.
            // Now s.edgeK runs from 0, flat on top, to 1, fully over the corner, as the hips move out across the last of
            // the top, and the tip of the board, the support point, the bracing and the centring all follow it.
            const eRaw = !edgy || bslide ? 0 : Math.max(0, Math.min(1, (aoff - (hw - band - 0.06)) / 0.09)), eWant = eRaw * eRaw * (3 - 2 * eRaw) * (off < 0 ? -1 : 1);
            s.edgeK = p.edgeBlend ? approach(s.edgeK || 0, eWant, 5 * dt) : (!edgy || bslide || aoff < hw - band - 0.06 ? 0 : aoff > hw - band ? Math.sign(off) : s.onEdge || 0);
            const ek = Math.abs(s.edgeK), eSide = s.edgeK < 0 ? -1 : 1; s.onEdge = ek > 0.5 ? eSide : 0;
            if (ek > 0) { const c0 = eSide * hw, want = auto - steerB * dirn * p.copReach, gEdge = Math.max(c0 - 0.06, Math.min(c0 + 0.06, want)); goal += (gEdge - goal) * ek; s.edgeSlide = (s.edgeSlide || 0) + planar * dt * ek; }
            s.cop = bslide ? off : approach(s.cop, goal, 2.5 * dt);   // across the rail in a boardslide the feet are either side of it: nothing to topple over
            Fa = Math.max(-p.plasticGrip * Nn, Math.min(p.plasticGrip * Nn, Nn * (off - s.cop) / leg));
            // The rider braces against the rope's sideways pull by leaning away from it, as far as the plastic will hold.
            // Only on thin rails: on a wide rail or box the feet do that work and it is the player's to hold.
            const thin = Math.max(0, 1 - (f.Wb || f.W) / 0.5), brace = p.ropeBrace * (thin + (1 - thin) * ek) * (-s.fx * fs + s.fy * fc);
            Fa -= Math.max(-p.plasticGrip * Nn, Math.min(p.plasticGrip * Nn, brace));
            // A curved rail: he leans into the bend for the side push that takes him round it, as far as the plastic
            // will hold. Faster than that and he drifts to the outside of the bend and off.
            const val = s.vx * fc + s.vy * fs, bend = f.R ? Math.max(-p.plasticGrip * Nn, Math.min(p.plasticGrip * Nn, f.turn * M * val * val / f.R)) : 0;
            Fa += bend;
            s.lockTime += dt;
            const fade = Math.max(0, Math.min(1, 1 - (s.lockTime - 0.25) / 0.25));
            // The assist that keeps the hips over the rail: full for the first half second, and after that for as long
            // as the stick is left alone, so a hands-off 50-50 sits on top. Steering lets go of it, which is how the
            // rider moves out to an edge on purpose, and on an edge it is off once the landing has settled, so the two never pull against each other.
            const keep = bslide ? 1 : Math.max(fade, (1 - ek) * (1 - Math.min(1, Math.abs(steerR) / 0.3)));
            // The pull to the middle is for a board flat on top. Landed out on the corner he is not dragged back over the top
            // (that was the lock: on the edge, hauled flat within half a second, then out to the edge again); only the
            // sideways movement of the landing is steadied, and where his weight is decides which way he settles.
            Fa += p.lockOn * Math.max(-900, Math.min(900, -2600 * (off - home) * keep * (p.edgeBlend && !bslide ? 1 - ek : 1) - 900 * (vac - homeV) * keep));
            s.railRoll = Math.atan2(off - s.cop, leg);
            s.bendLean = f.R ? Math.atan2(bend, M * G) : 0;
            // On the edge the board is already tipped over the corner, so a lean out past it loads the base squarely for that much longer.
            if (Math.abs(s.railRoll) - (s.railRoll * s.edgeK > 0 ? p.edgeRoll * DEG * ek : 0) > p.slipAngle && !bslide) fall(s, 'Board slipped out on the rail');
          } else if (s.sType === 1) {
            // Wet plastic gives an edge nothing to bite (Curtis: "Edging on a ramp slides you out in real life"). Ridden
            // flat a kicker holds the line a little. With a lean held on it, by the stick or carried in off the cut, the
            // board starts to slide out from under the rider: slowly for a light lean, at once for a full one, and
            // sooner the faster the ramp is taken. A light steer, a spin or a press is not an edge and does not count.
            const lean = Math.max(Math.abs(steer), Math.abs(s.edge) / (p.edgeMax * DEG)), over = Math.max(0, (lean - p.rampEdgeFree) / (1 - p.rampEdgeFree));
            const rate = over * Math.max(0.5, Math.min(1.5, planar / 8)) / p.rampSlipTime;
            s.rampSlip = over > 0 ? Math.min(1, (s.rampSlip || 0) + rate * dt) : approach(s.rampSlip || 0, 0, 2 * dt);
            const dirn1 = fc * Math.cos(s.yaw) + fs * Math.sin(s.yaw) < 0 ? -1 : 1, side = Math.sign(Math.abs(steer) > 0.05 ? steer : s.edge) * dirn1;   // which way the rider leans, across the ramp
            Fa = Math.max(-p.plasticGrip * Nn, Math.min(p.plasticGrip * Nn, -500 * vac)) * (1 - s.rampSlip) - side * p.plasticGrip * Nn * s.rampSlip;   // the hold goes and the board shoots out the other way
            if (s.rampSlip >= 1) fall(s, 'Slid out edging on the ' + (f.type === 3 ? 'ramp' : f.spine ? 'spine' : 'kicker'));
          }
          else Fa = 0;
          // Spanking the rail (Curtis: a rider who cuts in at about 45 degrees and jumps at a rail is going for a
          // boardslide or lipslide, and soaks the hit up with the legs "rather than always bouncing off"). When the
          // board comes out of the air onto a rail while still travelling across it, the knees give and the rail's
          // edge takes the sideways speed out of the rider, so they stay on and slide. Too fast across and it is
          // more than legs can take: then nothing is absorbed and the board bounces off as before.
          if (s.sType === 2 && s.airborne && s.onFeature !== 2 && !(s.spank > 0) && (Math.abs(vac) > p.spankFrom || pen > 0.04) && Math.abs(vac) < p.spankMax) { s.spank = 1; s.spankV = Math.abs(vac); s.spanks = (s.spanks || 0) + 1; }   // also when the board comes in a little under the top and is knocked up onto it
          // Any landing out of the air onto a rail or box is soaked up the same way (Curtis: landing in a tail or nose
          // slide "the rider springs off the rail like a trampoline, he needs to lean into full press position to
          // absorb the spring and hold a press"). The legs give instead of pushing straight back off the plastic.
          if (s.justLanded > 0 && s.sType === 2) { if (!(s.spank > 0) && Math.abs(vac) < p.spankMax) { s.spank = 1; s.spankV = Math.abs(vac); } s.soak = 1; s.justLanded = 0;
            // Landed nose or tail first (only that end touching, the board clearly tipped): the rider goes into that
            // press by himself (Curtis: "Yes he goes into press by himself"). A flat landing stays flat.
            const tip = (s.pitch - (slopeW ? Math.atan(slope / slopeW) : 0)) / DEG, c0 = cen / Nn;
            // The press he lands in is the one he set up in the air from reading the landing, as deep as he leaned
            // for it. It is no longer decided here from which end touched and how far the board was tipped.
            const an = s.antic || 0; s.autoPress = Math.abs(an) > p.readPress && Math.abs(Math.sin(s.spin)) <= 0.6 ? (an > 0 ? -1 : 1) : 0; s.autoDepth = Math.abs(an); s.antic = 0; }
          if (s.spank > 0 && s.sType === 2) Fa += Math.max(-p.spankGrip, Math.min(p.spankGrip, -M * vac / p.spankStop)) * Math.min(1, s.spank * 3);
          // Keeping the line tight on a rail. He gets on a little faster than the cable and plastic hardly slows him, so
          // the line used to hang slack for most of a slide, and with nothing to pull on no spin would start. After the
          // first metre he sits back against the handle: the board drags until the line is carrying weight again.
          // Sitting back only tightens a line whose carrier is running on ahead while he gains on it. Into a turn the
          // carrier slows, stops and comes back, and on a rail that bends away from it the gap is already opening: that
          // slack takes itself up, and dragging the board would only stop him on the rail.
          const cdx = s.cx - s.x, cdy = s.cy - s.y, cdn = Math.sqrt(cdx * cdx + cdy * cdy) || 1, away = Math.max(0, Math.min(1, ((s.vcx * cdx + s.vcy * cdy) / cdn / (p.cableSpeed / 3.6) - 0.5) / 0.25)) * Math.max(0, Math.min(1, (((s.vx - s.vcx) * cdx + (s.vy - s.vcy) * cdy) / cdn + 1) / 0.5));
          const hold = s.sType === 2 && s.onFeature === 2 && s.slide > p.railSlackRun ? away * M * p.railHold * Math.max(0, 1 - s.tension / p.railTaut) / Math.max(0.5, planar) : 0;
          wx += cx3 - (mu + hold) * s.vx - Fa * fs;
          wy += cy3 - (mu + hold) * s.vy + Fa * fc;
          wz += cz3;
          s.waterLoad = Nn; support = true;
        }
      }
      s.centreWas = support && s.sType === 2 && s.fi >= 0 && tFi === s.fi && pen > -0.3;
      if (support) { s.onFeature = s.sType; s.offFeature = 0; if (s.sType === 2) { if (!s.slide) { const f = s.features[s.fi]; s.slideHalf = s.half; s.slideAng = s.spin; const fh = f ? featHeading(f, s.x, s.y) : s.yaw; s.slideAcross = f ? -s.vx * Math.sin(fh) + s.vy * Math.cos(fh) : 0; s.slideAxis = fh; } s.slide += planar * dt; } }
      else {
        s.offFeature += dt;
        if (s.offFeature > 0.08 && s.onFeature && !(s.onFeature === 2 && s.sType === 2 && s.offFeature < 1)) {   // a hop above the same rail is still the same slide
          if (s.onFeature === 2 && s.slide > 1) { s.lastSlide = s.slide; s.lastKind = s.railKind; s.lastTurn = s.slideTurn; { const st = p.stance < 0 ? -1 : 1, ha = s.yaw + s.slideAng, on = Math.abs(s.slideAng - s.slideHalf * Math.PI) / DEG; s.lastName = slideName({ turn: s.slideTurn, press: s.slideTurn > 60 ? (s.pokeSlide || 0) / s.slide / 1.2 : s.pressSlide / s.slide, nose: s.nosePressed > s.pressSlide / 2, sw: s.slideTurn > 60 ? s.slideHalf & 1 : Math.abs(Math.round(s.slideAng / Math.PI)) & 1, fs: Math.cos(s.slideAng + st * Math.PI / 2) > 0 ? 1 : -1, lip: Math.abs(s.slideAcross) > 1 && s.slideAcross * Math.sin(ha - s.slideAxis) < 0, on }); } s.lastEdge = (s.edgeSlide || 0) / s.slide; s.lastPress = s.pressSlide / s.slide; s.lastNose = s.nosePressed > s.pressSlide / 2; s.lastTweak = s.pressPeak || 0; s.lastLow = s.pressLowPeak || 0; s.slides++; }
          if (s.onFeature === 2) { s.spank = 0; s.soak = 0; s.wasBslide = false; }   // the soft knees of a rail landing end with the rail: they used to carry onto the water and sink him
          s.pressSlide = 0; s.pokeSlide = 0; s.nosePressed = 0; s.pressPeak = 0; s.pressLowPeak = 0;
          s.slideTurn = 0; s.edgeSlide = 0; s.onEdge = 0; s.edgeK = 0; s.slideOver = 0;
          s.onFeature = 0; s.slide = 0;
        }
      }
    }

    // Off the plastic the feet set the board angle directly: quickly on the water, where the planing model
    // above owns the trim, and more slowly in the air, so the board leaves a lip at the lip's angle.
    if (!(s.contactN > 0)) {
      const wet = !s.airborne && !s.onFeature, np = wet && s.poke < 0 ? -s.poke : 0;
      // Pressed on the water the board flexes just as it does on plastic: the pressed tip stays in the water and that end bows up.
      const wsw = s.pokeB > 0.02 ? 1 : s.pokeB < -0.02 ? -1 : 0;
      if (wet && wsw) s.bendSide = -wsw;
      s.pitchV = 0; s.loadAt = approach(s.loadAt, 0, 3 * dt); s.bend = approach(s.bend, wet && wsw ? Math.min(p.boardFlex * DEG, Math.abs(s.pitch)) : 0, 1.5 * dt);
      // A nose press tips the whole board forward: tail in the air, nose in the water.
      const want = np ? (p.boardTrim * (1 - np) - p.pressTrim * 0.8 * np) * DEG : s.trim;
      s.pitch = approach(s.pitch, want * Math.cos(s.spin), (s.airborne || s.onFeature ? 70 : 500) * DEG * dt);
    }
    // A board on plastic sits flat on it while the body leans above. On water the board rolls with the edge.
    let edgeTip = 0;
    if (s.onFeature === 2 && s.edgeK && s.features[s.rfi]) { const f = s.features[s.rfi], fh = featHeading(f, s.x, s.y); edgeTip = s.edgeK * p.edgeRoll * DEG * (Math.cos(fh) * Math.cos(s.yaw) + Math.sin(fh) * Math.sin(s.yaw)); }
    s.roll = approach(s.roll, s.onFeature === 2 ? (edgeTip || Math.max(-0.1, Math.min(0.1, (s.railRoll + (s.bendLean || 0)) * 0.3))) : s.edge, (p.edgeBlend ? 6 : edgeTip ? 2.5 : 4) * dt);
    s.grip = approach(s.grip, s.contactN > 0 ? 1 : 0, 8 * dt);        // 0 on water or in the air .. 1 sitting on plastic, for drawing
    s.touchH = s.contactN > 0 ? s.sH : s.touchH;

    // ---- 5. Legs: a spring and damper between board and body ----------------------
    const L = s.z - s.zb, dL = s.vz - s.vbz;
    let legTarget = LEG.ride;
    if (s.airborne) legTarget = s.raley > 0.3 && (input.lean || 0) > 0.3 ? LEG.full - 0.04 : s.vz > -0.5 ? LEG.tuck : LEG.land;
    if (p.flipLegs && s.airborne && s.flipKind && !(s.raley > 0.3) && Math.abs(s.flip || 0) > 1.0 && !(s.flipTuck > 0.5)) legTarget = LEG.full - 0.03;   // opened up out of a flip he reaches long, which is what slows it   // laid out in a raley the legs are long
    else if (input.crouch) legTarget = LEG.crouch;
    // In a flip or roll the legs are part of the turn: the knees draw in as he goes over, which is what brings the board
    // round behind him, and they stay in until the landing is about a quarter of a second away by his own rotation (or the
    // water is nearly there), when he opens up to put the board down. Opening spreads him out, so it also slows the turn
    // (flipInertia). The crouch is still the player's deeper, faster tuck on top of this.
    let flipIn = 0;
    if (p.flipLegs && s.airborne && s.flipKind && !(s.raley > 0.3) && !s.fallen) {
      const a = Math.abs(s.flip || 0), v = Math.abs(s.flipV || 0), rem = p.flipSelf && s.flipGoal ? Math.max(0, s.flipGoal - a) : 2 * Math.PI - (a % (2 * Math.PI)), fall = s.zb - (s.sH || 0);
      const G = p.g || 9.81, tw = s.airHold > 0 ? s.airHold : (s.vz + Math.sqrt(s.vz * s.vz + 2 * G * Math.max(0, fall))) / G;      // s until the board is back down
      // He spots the landing: if he would come round in time even opened up, he opens now and floats the rest.
      const vOpen = v * flipInertia(s, p) / (1 + p.flipLegI);
      const open = (v < 1.2 && !p.flipSelf) || rem <= 0.05 || tw < p.flipLegOpen * 0.7 || (a > 1.6 && rem / v < p.flipLegOpen) || (a > 1.0 && rem / vOpen < tw);
      flipIn = open ? 0 : Math.max(0, Math.min(1, (a - 0.12) / 0.6));
    }
    s.flipTuck = approach(s.flipTuck || 0, flipIn, (flipIn > (s.flipTuck || 0) ? 6 : 5) * dt);
    if (s.airborne && s.flipTuck > 0 && !(s.raley > 0.3)) legTarget = Math.min(legTarget + (LEG.tuck - legTarget) * Math.min(1, s.flipTuck * 2), LEG.tuck) - (LEG.tuck - p.flipKnees) * s.flipTuck - 0.07 * (s.tuck || 0) * s.flipTuck;
    // Curtis, 2026-12-30: "Grabs aren't executed by crouching. Legs pull the tail or nose up to get the reach and poking
    // for style". He does not squat down to the board. The leg under the grabbing hand bends and brings that end of the
    // board up to the hand (s.grabTilt), the other leg pushes its end away (the poke), and the hips stay about where
    // they were. A grab on the side of the board needs the knees a little more than one on the nose or tail.
    if (s.airborne && s.grabK > 0 && p.grabPull) { const ends = Math.abs(s.grabAlong || 0); legTarget = Math.min(legTarget, LEG.tuck - (LEG.tuck - (p.grabLegsSide + (p.grabLegs - p.grabLegsSide) * ends)) * s.grabK); }
    else if (s.airborne && s.grabK > 0) legTarget = Math.min(legTarget, LEG.tuck - (LEG.tuck - p.grabKnees) * s.grabK);   // he brings the board up to his hand
    // Curtis, 2026-12-29: "Indy's aren't nose or tail boned but a good one both legs are straight out in front of him".
    // In an indy neither end is pulled up: both legs go out straight and the board swings up in front of him (s.grabPike).
    s.grabPike = approach(s.grabPike || 0, p.grabPull && s.airborne && s.grab === 'Indy' && s.grabK > 0 ? 1 : 0, 6 * dt);
    if (s.airborne && s.grabPike > 0 && s.grabK > 0) legTarget = legTarget + (Math.max(legTarget, p.grabIndyLegs) - legTarget) * s.grabPike;
    s.grabOut = s.grabPike * p.grabIndyDeg * DEG * Math.min(1, (s.grabK || 0) * 1.5);   // how far the legs and board are swung out in front
    s.grabTilt = p.grabPull && s.airborne ? (s.grabArm || 0) * p.grabTiltDeg * DEG * (s.grabK || 0) * (1 - (s.grabPike || 0)) : 0;
    s.grabShift = p.grabPull && s.airborne ? -(s.grabArm || 0) * p.grabPoke * (s.grabK || 0) * (1 - (s.grabPike || 0)) : 0;   // Curtis: "Poke them even more so that straighter leg is poked straighter": the board is pushed out along itself under the poking leg, so that leg is straight and the hips sit over the grabbed end
    // Jumping at a rail the rider sucks the knees up to get the board onto it, instead of reaching the legs down
    // for a landing and catching the side of the rail with the board.
    let railNear = false;
    if (s.airborne && !down && !(s.raley > 0.3) && s.features && s.features.length) {
      const sp = Math.hypot(s.vx, s.vy) || 1, nx = -s.vy / sp, ny = s.vx / sp; RAG_PROBE.features = s.features;
      for (let k = 1; k <= 3 && !railNear; k++) for (let j = -1; j <= 1 && !railNear; j++) { surfaceAt(RAG_PROBE, p, s.x + s.vx * 0.09 * k + nx * j * 0.55, s.y + s.vy * 0.09 * k + ny * j * 0.55); railNear = RAG_PROBE.sType === 2 && RAG_PROBE.sH > s.zb + 0.05 && RAG_PROBE.sH < s.zb + 0.6; }
    }
    s.kneesUp = approach(s.kneesUp || 0, railNear ? 1 : 0, (railNear ? 9 : 3) * dt);
    if (s.airborne && s.kneesUp > 0) legTarget = Math.min(legTarget, LEG.tuck - (LEG.tuck - p.railKnees) * s.kneesUp);
    if (s.airborne && !railNear && !down && s.sType === 2 && s.zb > s.sH && s.zb < s.sH + 0.5 && s.vz < 0.3 && Math.abs(-s.vx * Math.sin(featHeading(s.features[s.fi], s.x, s.y)) + s.vy * Math.cos(featHeading(s.features[s.fi], s.x, s.y))) > p.spankFrom) legTarget = LEG.land;   // over the rail and still crossing it: put the board down on it now
    // Riding up the ramp of a rail the knees give as the surface comes up and open again over the top, so the
    // board stays on the plastic instead of being thrown off the crest. A kicker is ridden tall for the pop.
    s.absorb = approach(s.absorb, !s.airborne && !input.crouch && s.popTime < 0 ? Math.max(0, Math.min(0.3, p.rampAbsorb * (s.riseRate || 0) + p.waveAbsorb * Math.max(0, s.wRise || 0))) : 0, 1.6 * dt);
    legTarget -= s.absorb;
    if (s.spank > 0) { legTarget -= p.spankSquat * Math.min(1, s.spank * 2); s.spank = Math.max(0, s.spank - dt / p.spankTime); }   // the knees give into the hit, then come back up
    // In a press the middle of the board lifts as it pivots on one end. The rider sinks over that end by the
    // same amount, so the hips stay level instead of being carried up.
    s.pressSit = approach(s.pressSit || 0, s.pressing && s.onFeature === 2 && s.contactN > 0 ? Math.max(0, Math.min(0.22, s.zb - s.sH)) : 0, 0.6 * dt);
    legTarget -= s.pressSit;
    if (!input.crouch) legTarget -= p.pressSquat * (s.pressLow || 0) * Math.min(1, Math.abs(s.pokeB || 0) / p.pressBase);   // a low press stays low
    if (down) legTarget = 0.45;
    // Bending the knees takes time. Dropping faster than the board can follow unweights it, and an unweighted board
    // has no edge, so the line would go soft just as the rider loads up for the wake. crouchSpeed 0 is instant.
    if (p.crouchSpeed > 0 && !s.airborne && !down) {
      const lr = s.legRest === undefined ? legTarget : s.legRest;
      s.legRest = legTarget < lr && s.popTime < 0 ? Math.max(legTarget, lr - p.crouchSpeed * dt) : legTarget;
      legTarget = s.legRest;
    } else s.legRest = legTarget;
    // A 45 degree end (the floating pipe): the board is knocked up the face and the knees give by that much at once, so the
    // rider bumps up onto the top instead of being launched off it like a kicker (Curtis: "45deg angles the rider can bump up with").
    { const bf = s.sType === 2 && s.features[s.fi] && s.features[s.fi].bevel;
      s.bumpFace = !!(bf && p.bumpKnees && !down && s.popTime < 0 && !input.crouch && Math.hypot(s.sGx, s.sGy) > 0.5 && s.vx * s.sGx + s.vy * s.sGy > 0 && s.zb < s.sH + 0.15);
      if (s.bumpFace) { s.bump = Math.min(p.bumpMax, Math.max(s.bump || 0, s.sH)); s.bumpT = p.bumpHold; }
      else { s.bumpT = Math.max(0, (s.bumpT || 0) - dt); if (!(s.bumpT > 0)) s.bump = approach(s.bump || 0, 0, p.bumpRise * dt); }
      legTarget -= s.bump || 0; }
    // Rollers (Curtis: "When cutting through rollers the rider should absorb them with his legs until the pop. This
    // allows him to skip the first second and boost the third"). The legs follow a short bump in the water: they fold
    // as it comes up under the board and reach down its back, so the body carries on level and the board stays on the
    // water, crouched or not. A bump is what the water does faster than rollAbsorbTime; a slow rise is just higher
    // water. The moment the pop is let go the legs stop giving and push, so the roller that is under the board then
    // throws the rider. Only on moving water handed in by the caller (behind a boat).
    if (s.surface && p.rollAbsorb > 0) {
      s.wlAvg = s.wlAvg === undefined ? wl : s.wlAvg + (wl - s.wlAvg) * Math.min(1, dt / p.rollAbsorbTime);
      const bump = !s.airborne && !down && s.popTime < 0 ? Math.max(-0.2, Math.min(0.32, (wl - s.wlAvg) * p.rollAbsorb)) : 0;
      s.rollAbs = approach(s.rollAbs || 0, bump, p.rollAbsorbRate * dt);
      legTarget = Math.max(Math.min(legTarget, 0.56), legTarget - Math.max(0, s.rollAbs - s.absorb) - Math.min(0, s.rollAbs));   // not on top of what the knees already gave for rising water; never folded past 0.46 m
    }
    let F;
    // A pop needs something to push against. Once the board has left the water or the lip there is nothing
    // under it, and pushing on would only fire the light board away from the rider.
    // The legs still finish their jump in the air, as a normal leg spring reaching to full length, not as a shove.
    const popAir = s.popTime >= 0 && s.waterLoad <= 0 && s.zb > wl + 0.02;
    if (popAir) legTarget = LEG.full - 0.04;
    if (s.popTime >= 0 && !popAir && L < LEG.full - 0.02) {
      // A three-stage board's kicked tips throw the rider more upward off a rising face (a wake); on flat water the
      // two rocker lines pop the same. That is the board, not the rider.
      // A flexy board is a spring (Curtis: "Cable boards should have higher Ollie's due to flex and riding style").
      // Pressing into the tail before an ollie bends the board; letting go, it snaps straight and throws the rider up
      // on top of the leg push. How much is the board's flex, so the stiff boat board gets little of it. Only in an
      // ollie off the water (s.ollied), and like the tail kick it fades on a rising wake face. It is given as the
      // board leaves the water (section 7): pushed through the legs it would only sink the board deeper.
      F = p.riderMass * G + p.popForce * (1 + p.stagePop * (p.boardRockerType || 0) * Math.max(0, Math.min(1, (s.wRise || 0) / 1.0)));
    } else {
      const lc = 2 * p.legDamping * Math.sqrt(p.legStiffness * p.riderMass);
      F = p.legStiffness * (legTarget - L) - lc * dL;
      if (s.popTime >= 0 && !popAir && L >= LEG.full - 0.02) s.popTime = -1;
    }
    if (s.bumpT > 0) F = Math.min(F, p.riderMass * G * 1.25);   // soft knees over the bump: they carry his weight and no more
    F = Math.max(-900, Math.min(6000, F));           // bindings can pull, legs have a limit
    // Loading up on the water he sinks onto the board, he does not pick it up with his feet. Under a heavy line that is
    // carrying most of his weight (a hard cut leaned back on the rope) the old pull lifted the board clean off the water
    // for the whole crouch and left nothing to pop from.
    if (p.crouchSink && !s.airborne && input.crouch && F < 0) F = 0;
    if (L > LEG.full) F -= 60000 * (L - LEG.full) + 1500 * Math.max(0, dL);   // legs are only so long: hard stop at full stretch
    if (L < LEG.min) {                               // knees to chest: hard stop
      F += 60000 * (LEG.min - L);
      if (!down && s.landClock < 0.6 && !(s.spank > 0) && !(s.bumpT > 0)) fall(s, 'Legs buckled on landing');   // not while the knees are giving into a rail on purpose
    }
    s.legForce = F;

    // ---- 6. Air drag, then integrate (semi-implicit Euler) ------------------------
    const air = 0.5 * RHO_AIR * p.airDragArea * planar;
    s.vx += (s.fx + wx - air * s.vx) / M * dt;
    s.vy += (s.fy + wy - air * s.vy) / M * dt;
    s.vz += ((s.fz + F) / p.riderMass - G) * dt;
    s.vbz += ((wz - F) / p.boardMass - G) * dt;
    if (down && s.zb < wl - 0.3) { s.zb = wl - 0.3; s.vbz = Math.max(0, s.vbz); }
    if (s.popTime >= 0) { s.spank = 0; s.soak = 0; }   // a pop the player asks for is never soaked up
    if (s.bumpT > 0 && !s.bumpFace && !down) { const k = Math.min(1, 30 * dt); if (s.vbz > p.spankUp) s.vbz -= (s.vbz - p.spankUp) * k; if (s.vz > p.spankUp) s.vz -= (s.vz - p.spankUp) * k; }   // over the top of the bump: the feet keep the board down on the pipe
    if (s.spank > 0 && !down) {                        // soaked up: the hit does not throw the board or the body back up
      const k = Math.min(1, 30 * dt);
      if (s.vbz > p.spankUp) s.vbz -= (s.vbz - p.spankUp) * k;
      if (s.vz > p.spankUp) s.vz -= (s.vz - p.spankUp) * k;
    }
    s.x += s.vx * dt; s.y += s.vy * dt; s.z += s.vz * dt; s.zb += s.vbz * dt;

    // ---- 6b. Spin: the board angle on top of the heading (from the kicker and rail demo) ----
    s.popT += dt;
    // In the air the left stick has no edging job, so pushed sideways it pulls a spin off the handle (Curtis,
    // 2026-12-25: holding a spin during an aerial should pull a spin, and it has to work on a phone, where the
    // right thumb is busy tucking). The push must be fresh: a stick still held over from the cut does not count
    // until it has been back through the middle, so holding an edge for a backroll does not spin by accident.
    if (s.vSteerT > 0) { s.vSteerT -= dt; if (s.vSteerT <= 0 && Math.abs(input.steer || 0) > 0.25) { s.stickArm = false; s.stickDir = Math.sign(input.steer); } }   // the throw's own turn is done: a stick still out where it threw is not a new spin
    const throwing = !s.airborne && !input.crouch && s.popT < 0.6 && s.leanArm && (Math.abs(input.lean || 0) > p.stickFlipAt || (s.throwAmt > 0 && Math.abs(input.lean || 0) > 0.3)) && p.stickFlip;   // a throw in the pop: its sideways part waits for the take-off to say what it is
    const st0 = throwing ? 0 : s.vSteerT > 0 && s.airborne ? s.vSteer : input.steer || 0;   // vSteer: the sideways part of a throw already let go of
    // Fresh means: the stick was in the middle a moment ago. On the water a push only goes stale once it has been
    // held for stickSpinFresh seconds (then it is an edge), so a quick push just before or during the pop of an
    // ollie carries into the air and spins at once. In the air, the middle or a swap to the other side re-arms it.
    // The legs take about 0.4 s to push the board off the water after the crouch is let go. That time does not
    // count against a push, and a fresh push spins from the moment of the release, not only once the board is clear.
    s.stickPop = input.crouch ? 0 : Math.min(9, (s.stickPop == null ? 9 : s.stickPop) + dt);
    const popping = !s.airborne && (input.crouch ? false : s.stickPop < 0.6);
    if (down) { s.stickArm = false; s.stickHeldT = 0; }
    else if (Math.abs(st0) < p.stickSpinArm) { s.stickArm = true; s.stickHeldT = 0; s.stickDir = 0; }
    else if ((s.airborne && !s.railFloat) || popping) { if (s.stickDir && Math.sign(st0) !== s.stickDir) { s.stickArm = true; s.stickDir = 0; } }
    else { if (s.stickDir && Math.sign(st0) !== s.stickDir) { s.stickHeldT = 0; s.stickArm = true; }   // swapped sides: a new push
      s.stickHeldT = (s.stickHeldT || 0) + dt; s.stickDir = Math.sign(st0); if (s.stickHeldT > p.stickSpinFresh) s.stickArm = false; }
    // The throw is one gesture: while the stick is still out where it threw (a roll that ends at 7 or 8 o'clock), its
    // sideways part is the throw, not a spin. Back to the middle, or up and down let go, and a new push spins.
    if (s.throwOut) { if (s.flipKind && s.flipByStick && Math.abs(input.lean || 0) > 0.3) { if (Math.abs(st0) >= p.stickSpinArm && !(s.vSteerT > 0)) { s.stickArm = false; s.stickDir = Math.sign(st0); } } else s.throwOut = false; }
    s.stickSpin = p.stickSpin && ((s.airborne && !s.railFloat) || popping) && s.stickArm && !(s.raley > 0.05) && Math.abs(st0) > p.stickSpinAt ? Math.sign(st0) * (0.25 + 0.75 * Math.min(1, (Math.abs(st0) - p.stickSpinAt) / (0.9 - p.stickSpinAt))) : 0;   // how far the stick is pushed is how fast the spin goes: a light push turns the board slowly (Curtis: slow spins for boardslides)
    if (s.stickSpin) { s.stickPeak = Math.max(Math.abs(s.stickSpin), (s.stickPeak || 0) - 4 * dt); s.stickSlow = s.stickPeak < p.stickSlow; } else s.stickPeak = 0;
    if (s.stickSpin) { if (s.stickTurn !== Math.sign(s.stickSpin)) s.stickFrom = Math.PI * Math.round(s.spin / Math.PI); s.stickTurn = Math.sign(s.stickSpin); } else if (input.spin || down || (!s.airborne && !popping)) s.stickTurn = 0;
    const spinIn = down ? 0 : (input.spin || s.stickSpin || s.railStick || 0), wrapHalf = a => a - Math.PI * Math.round(a / Math.PI);
    if (s.airborne) {
      if (spinIn) s.floating = false;
      if (!s.railFloat) s.airAt = s.time;
      { const r = s.spin - (s.spinStart || 0); const k = s.spinPk || 0; if (Math.abs(r) > Math.abs(k) && (Math.abs(k) < 130 * DEG || r * k > 0)) s.spinPk = r; }   // the furthest he has turned this air, for a rewind
      if (s.stickSpin && !input.spin) {                   // the stick pull: the rider hauls the handle in to the hip. It is only as strong as the line was tight off the top, so a weak cut gives a weak spin
        const taut = Math.max(p.stickSpinFloor, Math.min(1, (Math.max(s.takeoffTension || 0, s.tension) - p.spinSlack) / (p.spinTaut - p.spinSlack))), top = p.stickSpinMax * taut * Math.abs(s.stickSpin), d = Math.sign(s.stickSpin);
        if (s.spinV * d < top) s.spinV = d * Math.min(top, s.spinV * d + p.stickSpinSnap * dt);   // the turn follows the stick almost at once, so the angle is simply how hard and how long it was pushed
        else s.spinV = d * Math.max(top, s.spinV * d - 14 * dt);   // easing the stick off slows the spin down
      } else
      if (spinIn) s.spinV = Math.max(-9, Math.min(9, s.spinV + spinIn * p.airSpinPull * Math.max(0, Math.min(1, (s.tension - p.spinSlack) / (p.spinTaut - p.spinSlack))) * dt));   // more spin in the air comes off the handle too
      else {
        // A backside spin that is let go of is floated (Curtis: slow backside 180s are crabbed, floating the turn
        // late). The rider lets the board drift round to about sideways, holds it there, and brings the last of
        // the half turn round just before landing. Backside is the way that turns the back to the rope first.
        // A spin that is held stays a fast spin, and frontside is as before.
        const w = s.wrap || 0, aw = Math.abs(w), a0 = s.yaw + s.spin - w, st = p.stance < 0 ? -1 : 1;
        const back = (-Math.sin(a0) * ry - Math.cos(a0) * rx) * st * w < 0;
        s.floating = back && !s.stickTurn && !s.flipKind && s.raley < 0.05 && s.last.from !== 2 && aw > 0.9 && aw < 3.05 && (s.floating || aw < 2.6);
        if (!s.floating) s.floatAt = 0; else if (!s.floatAt) s.floatAt = Math.max(p.floatHold * DEG, aw);   // never wind the board back
        if (s.floating) {
          const h = Math.max(0, s.zb - wl), tl = (s.vbz + Math.sqrt(s.vbz * s.vbz + 2 * G * h)) / G, dir = Math.sign(w);
          const want = tl > p.floatFinish ? (dir * s.floatAt - w) * 3.5 : (dir * Math.PI - w) / Math.max(0.07, tl - 0.07);
          s.spinV += (Math.max(-11, Math.min(11, want)) - s.spinV) * Math.min(1, 9 * dt);
        } else if (s.stickTurn && s.last.from !== 2) {
          // Letting go of the stick stops the turn where it is (Curtis: the stick has to be precise enough to stop
          // at 90 on purpose, "not just aim bot"). The board stops within a few degrees and, like any open spin
          // squaring up, eases onto the quarter turn it is nearest if it is within stickSquare of one. Which
          // quarter that is, is the player's timing: nothing looks at what is ahead or finishes the spin for them.
          const Q = Math.PI / 2, e = s.spin - Q * Math.round(s.spin / Q);
          // One thing the rider does unasked: nobody lands sideways on open water on purpose, so a board left
          // sideways with only water to come down on is brought on round to straight just before it lands. With a
          // rail or box under the flight path it is left sideways.
          const q = Math.round(s.spin / Q), d = s.stickTurn, h = Math.max(0, s.zb - wl), tl = (s.vbz + Math.sqrt(s.vbz * s.vbz + 2 * G * h)) / G;
          let rail = false;
          if ((q & 1) && tl < p.stickLockOut && s.features && s.features.length) { RAG_PROBE.features = s.features; const sp = Math.hypot(s.vx, s.vy) || 1, nx = -s.vy / sp, ny = s.vx / sp;
            for (let k = 0; k <= 1.01 && !rail; k += 0.25) for (let j = -1; j <= 1 && !rail; j++) { surfaceAt(RAG_PROBE, p, s.x + s.vx * tl * k + nx * j * 0.55, s.y + s.vy * tl * k + ny * j * 0.55); rail = RAG_PROBE.sType >= 2 && RAG_PROBE.sType !== 3; } }
          if ((q & 1) && !rail && tl < p.stickLockOut && Math.abs(e) < 0.8) {
            const rem = (q + d) * Q - s.spin;
            s.spinV += (Math.max(-11, Math.min(11, rem / Math.max(0.06, tl - 0.06))) - s.spinV) * Math.min(1, 12 * dt);
          } else {
            s.spinV *= Math.exp(-p.stickStop * dt);
            s.spinStopT = s.time;   // he is stopping this spin (see the rail branch)
            if (Math.abs(e) < p.stickSquare * DEG) s.spin -= e * 6 * dt;
          }
        } else {                                          // opening up stops the spin and squares the board
          s.spinV *= Math.exp(-5 * dt);
          const e = wrapHalf(s.spin); if (Math.abs(e) < 0.9 && s.last.from !== 2) s.spin -= e * 4 * dt;
        }
      }
      // Leaving the water wrapped (Curtis): the front hand lets go of the line and the rope round his back unwinds
      // him at once, half a turn, backside. It is the line doing it, so it scales with how tight the line was. Going
      // for the same spin he is already moving, so it starts faster; with a flip thrown it is a mobe from the lip.
      if (s.unwindLeft > 0 && !s.airborne) s.unwindLeft = 0;
      if (s.unwindLeft > 0) {
        const g = Math.max(0.5, Math.min(1, ((s.takeoffTension || 0) - p.spinSlack) / (p.spinTaut - p.spinSlack))), d = s.unwindDir, v = p.unwindSpin * g * Math.min(1, 0.35 + s.airTime / 0.1);
        if (s.spinV * d < v) s.spinV = d * v;
        s.unwindLeft -= Math.max(0, s.spinV * d) * (input.crouch ? 1.45 : 1) * dt;
        if (s.unwindLeft <= 0) { s.unwindLeft = 0; if (!s.stickSpin && !input.spin) { s.stickTurn = 0; } }
      }
      // A turn the body makes with a flip (Curtis: "The spin rotation is partially initiated by the looking head direction,
      // and completed by the handle switching lead hip"). Looking under the lead shoulder brings him part of the way round
      // through the first half of the flip; the handle going across to the hip that will lead brings the rest in the second
      // half. A spin he asks for himself takes over from wherever this has got to.
      if (s.lookOn) {
        if (!s.airborne || !s.flipKind || s.fallen) s.lookOn = false;
        else if (Math.max(Math.abs(s.stickSpin || 0), Math.abs(input.spin || 0)) > 0) s.lookOn = false;
        else { const f = Math.min(1, Math.abs(s.flip) / (s.flipGoal || 2 * Math.PI)), sm = (a, b, x) => { const u = Math.max(0, Math.min(1, (x - a) / (b - a))); return u * u * (3 - 2 * u); };
          s.hipSwitch = sm(0.5, 0.92, f);
          const want = s.lookRef + s.lookDir * Math.PI * (p.lookShare * sm(0, 0.45, f) + (1 - p.lookShare) * s.hipSwitch);
          s.spinV = Math.max(-9, Math.min(9, (want - s.spin) * 14)) / (input.crouch ? 1.45 : 1); }
      }
      s.spin += s.spinV * (input.crouch ? 1.45 : 1) * dt;  // a tucked body spins faster
      // A flip only turns with what it was thrown with. Tucking speeds it up; opening up slows it, and close to
      // upright the open body settles there, the way an open spin squares up. Anywhere else it lands as it is.
      // A flip thrown with the left stick is turned by the stick, the way a spin is (Curtis: flips thrown once and left
      // to play out "look like triggered animations"). How far the stick is held is how hard he is pulling himself
      // round; easing off slows it; letting go he opens up and it all but stops, squaring to his feet only if he is
      // already nearly there. Getting round, or not, is in the player's hand. A throw let go of at once is not gone for.
      // A late push, just after leaving, still counts as the throw.
      // Curtis, 2026-12-31: "What happened to rider awareness? Coming into a rail and pulling back or forward early in
      // 5050 shouldn't throw a flip". The same reading of the flight that leans him for the landing (landRead) says
      // whether this jump comes down on a rail. If it does, stick up or back is him setting his weight for the press
      // he lands in, not a throw. A jump that clears the rail or lands short of it still flips. The flip button is as before.
      if (p.stickFlip && !s.flipKind && !s.raleyOn && s.last.from !== 2 && s.airTime < p.flipLate && !s.flipSpent && s.leanArm && Math.abs(input.lean || 0) > p.stickFlipAt && !input.flip && !(p.railNoFlip && railLanding(s, p))) {
        const fl = input.lean > 0 ? -1 : 1; s.flipSpent = true; throwFlip(s, p, input, fl, input.steer || 0, Math.abs(input.lean || 0)); throwSpinStart(s, input.steer || 0, p); s.flipByStick = true; s.flipDir = fl; s.flip = 0; s.flipV = p.flipStickMax * p.flipStickKick * Math.min(1, Math.abs(input.lean)); s.flipL = null;
      }
      // Trial (Curtis: "Feeling the rotations around the riders centre of gravity is key"): a flip is one amount of
      // turn he carries (s.flipL) about his centre of mass, not a speed the stick sets. The stick adds to it or takes
      // from it by pulling on the line, so it bites at take-off and off a tight line and does little once the line is
      // slack. How fast he turns is that amount over how spread out he is (flipInertia): tucked he turns faster, legs
      // reaching for the landing or laid out he turns slower. Nothing stops it or squares it for him.
      if (p.cgRot && s.flipKind) {
        if (s.flipOnLine && s.tension > p.spinSlack) ropeAxis(s);
        const ln = input.lean || 0, push = s.flipByStick ? Math.max(0, -ln * s.flipDir) : 0, against = s.flipByStick ? Math.max(0, ln * s.flipDir) : 0;
        if (s.flipL == null) { s.flipL = s.flipV; s.flipAbort = false; s.flipI = 0; s.flipBrake = 0; s.flipGoal = 2 * Math.PI; s.flipDone = false; }
        const grip = s.airTime < p.flipThrowTime ? 1 : Math.max(p.flipGripFloor, Math.min(1, (s.tension - p.spinSlack) / (p.spinTaut - p.spinSlack)));
        {
          // Curtis: "the flip should come around itself after throwing the direction. Too fine of stick control makes
          // it unplayable", and holding the rotation for a double needs a signal: the crouch. So once thrown he brings
          // one turn round for the landing himself (s.flipGoal), pacing it to the air he has. Crouch still held as he
          // comes up to three quarters of it means keep going: the goal moves on a whole turn. The stick no longer
          // trims the flip in the air.
          if (p.flipSelf) {
            const sp = Math.max(Math.abs(s.stickSpin || 0), Math.abs(input.spin || 0)) > 0 && !(s.vSteerT > 0);
            // Curtis: "Spinning late is a signal to bring the feet down to the water, not stop the flip for spin
            // completely". Going for the spin finishes the turn he is in (no more doubles) and the spin rides on it.
            if (sp) s.flipDone = true;
            // Crouch held is the signal to hold the rotation: he goes for one more turn, if there is the air to bring
            // it round tucked. Let go before the last turn and he drops back to finishing the one he is in.
            const G = p.g || 9.81, fall = Math.max(0, s.zb - (s.sH || 0)), tw = s.airHold > 0 ? s.airHold : (s.vz + Math.sqrt(s.vz * s.vz + 2 * G * fall)) / G, T2 = 2 * Math.PI;   // s.airHold: only the practice page's hang sets it, as the air he has left
            const more = input.crouch && !s.flipDone;
            if (more && s.flipGoal - s.flip <= T2 && (s.flipGoal + T2 - s.flip) / Math.max(0.1, tw - 0.05) <= p.flipStickMax / 0.8) s.flipGoal += T2;
            else if (!more && s.flipGoal - s.flip > T2 + 0.3) s.flipGoal -= T2;
            const rem = s.flipGoal - s.flip;
            const wantL = rem <= 0 ? 0.2 : Math.max(0.5, Math.min(p.flipStickMax, rem / Math.max(0.12, tw - 0.05) * (s.flipI || 1)));
            s.flipL = approach(s.flipL, wantL, p.flipSelfRate * dt);
          }
          if (!p.flipSelf && push > 0.3) s.flipL = Math.min(p.flipStickMax, s.flipL + p.flipTorque * grip * Math.min(1, (push - 0.3) / 0.6) * dt);
          if (!p.flipSelf && against > 0.3) s.flipL = Math.max(0.5, s.flipL - p.flipTorque * grip * Math.min(1, (against - 0.3) / 0.6) * dt);
          // Going for a spin part way round (Curtis): he pulls the handle in to his hip to turn, and that same pull
          // on the line takes the flip out. The flip stops over the next part of a turn and the spin is the rest of
          // the trick. How hard the stick is pushed, and how tight the line is, is how fast it stops.
          const spinAsk = (push > 0.3 && !p.flipSelf) || s.vSteerT > 0 ? 0 : Math.max(Math.abs(s.stickSpin || 0), Math.abs(input.spin || 0));
          s.flipBrake = approach(s.flipBrake || 0, spinAsk > 0 ? 1 : 0, 8 * dt);
          if (spinAsk > 0 && !p.flipSelf) s.flipL *= Math.exp(-p.flipSpinStop * spinAsk * Math.max(0.5, grip) * dt);
          // Tucking does not change his speed at once: he draws in over a moment (flipTuckTime).
          const I = flipInertia(s, p); s.flipI = s.flipI ? s.flipI + (I - s.flipI) * Math.min(1, dt / p.flipTuckTime) : I;
          s.flipV = Math.max(0.001, s.flipL / s.flipI); s.flip += s.flipV * dt;
        }
      } else if (s.flipKind && s.flipByStick) {
        const ln = input.lean || 0, push = Math.max(0, -ln * s.flipDir), against = Math.max(0, ln * s.flipDir);
        if (push <= 0.3 && s.flip < 1.0) { s.flipV = 0.001; s.flip -= s.flip * 6 * dt; if (s.flip < 0.03) { s.flip = 0; s.flipV = 0; s.flipKind = ''; } }
        else {
          const want = push > 0.3 ? p.flipStickMax * (0.35 + 0.65 * Math.min(1, (push - 0.3) / 0.6)) : p.flipOpen * (1 - against);
          s.flipV += (want - s.flipV) * Math.min(1, dt / (push > 0.3 ? 0.12 : 0.18));
          const e = s.flip - 2 * Math.PI * Math.round(s.flip / (2 * Math.PI));
          if (push <= 0.3 && s.flip > Math.PI && Math.abs(e) < p.flipSquare * DEG) { s.flipV *= Math.exp(-6 * dt); s.flip -= e * 5 * dt; }
          s.flip += Math.max(0.001, s.flipV) * (input.crouch ? p.flipTuck : 1) * dt; s.flipV = Math.max(0.001, s.flipV);
        }
      } else if (s.flipV) {
        if (input.crouch) s.flip += s.flipV * p.flipTuck * dt;
        else {
          const e = s.flip - 2 * Math.PI * Math.round(s.flip / (2 * Math.PI));
          if (s.flip > Math.PI && Math.abs(e) < 1.1) { s.flipV *= Math.exp(-3 * dt); s.flip -= e * 4 * dt; }
          s.flip += s.flipV * dt;
        }
      }
      // A raley lasts while the stick is held back against the rope. Easing it forward pulls the handle to the
      // hips and the board swings back under.
      { const out = s.raleyOn && (input.lean || 0) > 0.3; s.raley = approach(s.raley, out ? 1 : 0, (out ? p.raleyRate : p.raleyIn) * dt); }
      if (s.raley > s.raleyPeak) s.raleyPeak = s.raley;
    } else if (s.onFeature === 2) {   // not only while touching: the board chatters on plastic, and in the frames between it used to be turned back to straight by the rule for water
      // On plastic the board keeps the turn it has: a spin brought onto the rail (off an ollie, or pre-spun on the water)
      // carries on by itself and only fades with friction, so it cannot be stopped dead. To start or stop one on the
      // rail the rider pulls against the handle, frontside or backside, and that only works off a tight line: the
      // turning push scales with the line tension, and a slack line gives nothing to pull on. (Curtis)
      // Curtis, 2026-12-28: "Sometimes pre spinning onto a rail locks into the rail and spins the rider around quickly".
      // A pre-spin let go of on the water is the board coming back to straight, as fast as 286 deg/s. Arriving on the
      // rail in the middle of that, the speed used to count as a spin carried on: it ran on through straight, a quarter
      // turn the other way, and locked there. Coming back to straight is something he is doing, not a spin he threw:
      // he finishes it on the rail and stops at the straight he was coming back to.
      // Curtis, 2026-12-30: "He's still spinning like a madman. After doing a spin onto a rail". A stick spin from the air
      // used to carry on along the rail for as long as the thumb stayed out, at the speed it had in the air. A spin
      // brought on now stops at the quarter turn he lands on, thumb held or not. Turning again on the rail is a new
      // push: stick back to the middle, then out, with the line tight. The spin button is as before.
      const carried = p.railCarryStop && s.stickRailOk === false && !input.spin, spinR = carried ? 0 : spinIn;
      if (carried && !s.carryDone && !s.airborne) { s.carryDone = true; if (Math.abs(s.spinV) > 0.5 && !(s.railSettle > 0)) { s.railSettle = p.railSettleTime; s.railSettleTo = (Math.PI / 2) * Math.round((s.spin + s.spinV / p.stickStop) / (Math.PI / 2)); } }
      if (!s.airborne) { s.railTouched = true; if (s.railHop) { s.railHop = false; if (!spinR && !input.spin && Math.abs(s.spinV) > 0.5 && !(s.railSettle > 0)) { s.railSettle = p.railSettleTime; s.railSettleTo = (Math.PI / 2) * Math.round((s.spin + s.spinV / p.stickStop) / (Math.PI / 2)); } } }
      if (p.returnOnRail && s.spinBackT !== undefined && s.time - s.spinBackT < 0.15) { s.spinBackT = undefined; if (!spinR && Math.abs(s.spinV) > 0.3 && s.spinV * wrapHalf(s.spin) < 0) { s.railSettle = p.railSettleTime + 0.3; s.railSettleTo = s.spin - wrapHalf(s.spin); } }
      // Curtis, 2026-12-29: "Landing on rails sometimes produces a spinning glitch". A stick spin let go of in the air
      // stops within a tenth of a second (stickStop). Let go in the last tenth before touching down, it was still
      // turning as it landed, and on the rail that speed counted as a spin carried on, which only fades with friction:
      // a board landed at 93 deg ran on round to 270. Letting go is him stopping the spin, and he goes on stopping it
      // on the rail: it comes to rest on the quarter turn it was stopping at. A spin still held as it lands is still
      // carried on (his 2026-12-24 rule). Letting go in the first moments on the rail stops as short as in the air.
      if (p.landStopSpin && s.spinStopT !== undefined) { if (s.time - s.spinStopT < 0.05 && !spinR && Math.abs(s.spinV) > 0.5 && !(s.railSettle > 0)) { s.railSettle = p.railSettleTime; s.railSettleTo = (Math.PI / 2) * Math.round((s.spin + s.spinV / p.stickStop) / (Math.PI / 2)); } s.spinStopT = undefined; }
      s.spinTaut = Math.max(0, Math.min(1, (s.tension - p.spinSlack) / (p.spinTaut - p.spinSlack)));
      if (spinR && (s.railStick && !input.spin ? s.spinV * Math.sign(spinR) < p.railStickTop * Math.abs(spinR) : s.spinV * spinR < 5)) s.spinV += spinR * p.railSpinPull * (s.railStick && !input.spin ? Math.max(1, p.railStickTop / 3.6) : 1) * s.spinTaut * dt;   // a faster top speed pulls harder to get there (Curtis: "Make rail slides with a tight line spin speed a setting")
      s.spinV *= Math.exp(-(spinR ? 0.3 : p.railSpinDrag) * dt);
      // Letting go of a spin that was carried onto the rail: he stops pulling and the board comes to rest on the
      // quarter it is turning into, over a third of a second or so. Not dead at once, but where it was let go.
      if (s.railSettle > 0) { if (spinR) s.railSettle = 0; else { s.railSettle -= dt; if (p.railHopReset) { if (Math.abs(s.spin - s.railSettleTo) > 1.75) s.railSettleTo = (Math.PI / 2) * Math.round((s.spin + s.spinV / p.stickStop) / (Math.PI / 2)); if (s.railSettle <= 0 && carried && Math.abs(s.spinV) > 1) s.railSettle = 0.1; } const e = s.spin - s.railSettleTo; s.spinV += (-p.railSettleK * e - p.railSettleC * s.spinV) * dt; } }
      // Locking in a boardslide (Curtis: spins need to be able to go slow so you can lock into 90). A board that is
      // turning slowly, with nothing held, settles on sideways when it is near it and stays there. A fast spin has
      // too much momentum for that and carries on through, as before.
      if (!spinR && Math.abs(s.spinV) < p.railLockV) { const Q = Math.PI / 2, q = Math.round(s.spin / Q), e = s.spin - q * Q; if ((q & 1) && Math.abs(e) < p.railLockAt * DEG) s.spinV += (-e * 8 - s.spinV) * Math.min(1, 10 * dt); }
      s.spin += s.spinV * dt;
      if (Math.abs(wrapHalf(s.spin)) / DEG > s.slideTurn) s.slideAng = s.spin;
      s.slideTurn = Math.max(s.slideTurn, Math.abs(wrapHalf(s.spin)) / DEG);
    } else if ((!p.fins || p.finHold < 1) && !down) {
      // Cable boards have no fins, so the board turns freely on the water and on a kicker: surface spins,
      // a pre-spin up the ramp, a butter out of a sideways landing. Let go and it settles to the nearest
      // straight, forwards or switch. A boat board (fins: 1) is held straight instead.
      // A finned boat board can butter too, but it tracks (Curtis): the fins make it slower to break loose and to
      // turn, and they pull it back to straight harder the moment the spin is let go. finHold 0 is the loose cable board.
      const fh = p.fins ? p.finHold : 0;
      if (s.stickSpin && popping && !input.spin) s.spinV = approach(s.spinV, s.stickSpin * p.stickSpinMax, p.stickSpinSnap * dt);   // during the pop the stick turns the board at the same rate as in the air
      else if (!spinIn && s.stickTurn && popping) s.spinV = approach(s.spinV, 0, p.stickSpinSnap * dt);   // a stick turn let go of during the pop stays where it was left
      else if (spinIn) s.spinV = approach(s.spinV, spinIn * p.surfaceSpin * (1 - 0.45 * fh), 30 * (1 - 0.75 * fh) * dt);
      else if (s.pressing && !fh) s.spinV = approach(s.spinV, 0, 30 * dt);     // a held press keeps the board where it is: a butter slide
      else if (s.pressing) { const e = wrapHalf(s.spin); s.spinV = approach(s.spinV, Math.max(-5, Math.min(5, -e * 3 * fh)), 30 * dt); }   // with fins a pressed board still creeps back to straight
      else { s.spinBackT = s.time; const e = wrapHalf(s.spin), k = 1 + 1.5 * fh; s.spinV = approach(s.spinV, Math.max(-5 * k, Math.min(5 * k, -e * 10 * k)), 60 * k * dt); }
      s.spin += s.spinV * dt;
      const h2 = Math.round(s.spin / Math.PI);
      if (h2 !== s.half && Math.abs(wrapHalf(s.spin)) < 0.35) { s.half = h2; if (s.landClock > 0.6) s.surface180s++; }
      // Curtis's rule: an edge can still catch, but only when you are not actively buttering. Holding a spin
      // or a press keeps the board loose. Let go with the board well across the travel and it bites.
      const buttering = !!spinIn || s.pressing || (s.stickTurn && popping);
      s.acrossT = !buttering && !s.onFeature && Math.abs(wrapHalf(s.spin)) / DEG > p.catchAngle ? s.acrossT + dt : 0;
      if (s.acrossT > p.catchGrace) fall(s, 'Caught an edge. Board was ' + Math.round(Math.abs(wrapHalf(s.spin)) / DEG) + '° across with no butter held');
    } else { s.spinV = 0; s.spin += (s.half * Math.PI - s.spin) * Math.min(1, 10 * dt); }

    // ---- 6b. The handle and the spin ----------------------------------------------
    // Handle passes are a pose, not a control (Curtis). s.wrap is how far the body has turned since the handle was
    // last square in front. Half a turn needs nothing: you land switch with the handle in front again. As a spin
    // goes past that, the rider passes the handle behind the back to the other hand by themselves, which takes a
    // whole turn out of the wrap. Nothing here changes the spin; it only counts passes and times the hand change.
    if (s.wrapRef === undefined) { s.wrapRef = s.half * Math.PI; s.passes = 0; s.airPasses = 0; s.passT = 9; }
    const settledStraight = !s.airborne && !spinIn && Math.abs(wrapHalf(s.spin)) < 0.3 && Math.abs(s.spinV) < 1.5;
    if (settledStraight || down) s.wrapRef = Math.round(s.spin / Math.PI) * Math.PI;      // handle square in front again
    s.wrap = s.spin - s.wrapRef; s.passT += dt;
    // Blind (Curtis, 2026-12-30): a backside spin that lands with the back to the wake, "landing wrapped one hand":
    // the handle is behind the back in the rear hand and the lead hand is off. It is on its way there in the air once
    // the backside turn is past a third of a turn. On the water it ends when the board is turned again, he falls, or
    // after blindHold seconds (he passes it round to the front); a hard toe edge from it is the wrapped hold.
    if (s.airborne) { const c0 = Math.cos(s.spinStart || 0) * (p.stance < 0 ? -1 : 1), rel = s.spin - (s.spinStart || 0);
      const b = s.last.from !== 2 && Math.abs(c0) >= 0.5 && rel * c0 > 0 && Math.abs(s.wrap) > 110 * DEG && Math.abs(s.wrap) < 250 * DEG;
      if (b) { s.blind = true; s.blindT = 0; } else if (Math.abs(rel) > 0.5) s.blind = false; }   // a bounce after a blind landing (no turn in it) keeps the hold
    else if (s.blind) { s.blindT = (s.blindT || 0) + dt; if (down || s.onFeature === 2 || Math.abs(wrapHalf(s.spin)) > 0.6 || s.blindT > p.blindHold) s.blind = false; }
    if (!down && Math.abs(s.wrap) > p.passAt * DEG && s.wrap * s.spinV > 0) {
      s.passDir = Math.sign(s.wrap); s.wrapRef += s.passDir * 2 * Math.PI; s.wrap = s.spin - s.wrapRef;
      s.passes++; s.passT = 0; if (s.airborne) s.airPasses++;
    }

    // ---- 7. Take-off and landing bookkeeping --------------------------------------
    // Whether the edge was held through the lip is judged over the last moment on the water, not one instant.
    if (!input.flip && !(p.stickFlip && Math.abs(input.lean || 0) > p.stickFlipAt)) s.flipSpent = false;
    // Is the stick's up or down a throw, or a lean on the rope? Fresh, or held through the crouch, it is a throw.
    // A fresh push during the pop is remembered as the throw until the board leaves (or the pop is over).
    { const lnS = input.lean || 0, popping = !input.crouch && !s.airborne && s.popT < 0.6;
      if (popping && s.leanArm && Math.abs(lnS) > p.stickFlipAt) { s.throwSx = input.steer || 0; s.throwMag = Math.max(s.throwAmt > 0 ? s.throwMag || 0 : 0, Math.min(1, Math.hypot(lnS, input.steer || 0))); if (Math.abs(lnS) >= (s.throwAmt || 0)) { s.throwAmt = Math.abs(lnS); s.throwDir = lnS > 0 ? -1 : 1; } }   // where the stick ends up is where he threw: a roll round the bottom counts by its end
      else if (!popping && !s.airborne) s.throwAmt = 0; }
    // Squaring up for the tantrum (Curtis: "the rider pose needs to square up with the wake on the pop to initiate the
    // backflip"). With the stick thrown back in the tantrum's part of the stick during the pop, he comes off his edge
    // and turns his back to the way he is going, heel edge leading, so that edge is what meets the lip. s.sqOff is how
    // far the board and body are turned for that; it comes back to straight as the flip comes round.
    { const lnS = input.lean || 0, popping = !input.crouch && !s.airborne && s.popT < 0.6, armed = p.tantrumSquare && popping && s.throwAmt > 0 && s.throwDir < 0 && tantrumZone(s, p, s.throwSx, s.throwAmt);
      if (armed && !(s.sqUp > 0)) s.sqWay = (p.stance < 0 ? -1 : 1) * (Math.cos(s.spin) < 0 ? -1 : 1);
      const hold = s.airborne && s.flipKind === 'tantrum' && Math.abs(s.flip || 0) < Math.PI;
      s.sqUp = approach(s.sqUp || 0, armed || hold ? 1 : 0, (armed ? 5 : hold ? 0 : 2.2) * dt);
      s.sqOff = (s.sqUp || 0) * p.tantrumSquare * DEG * (s.sqWay || 0);
      // Curtis, 2026-12-31: "His herlside front roll is throwing a tantrum". A front roll goes round the rope, and the
      // board left the water pointing mostly along the rope, so going round it took him sideways over his heels: the
      // tantrum's motion under the front roll's name. A front roll goes over the nose. As he throws it he brings the
      // nose round to lead across the line, the way his head is going, and lets it come back as the roll comes round.
      const fr = p.frontRollNose && s.airborne && !s.scare && s.flipKind === 'front flip' && s.flipOnLine;   // the front flip only, since the swap below
      if (fr && !s.frOn) { const na = s.yaw + s.spin + (Math.cos(s.spin) < 0 ? Math.PI : 0); let d = Math.atan2(-s.flipAx, s.flipAy) - na; d = Math.atan2(Math.sin(d), Math.cos(d)); s.frTo = Math.max(-p.frontRollNose * DEG, Math.min(p.frontRollNose * DEG, d)); s.frOn = true; }
      if (!s.airborne || !s.flipKind) s.frOn = false;
      s.frUp = approach(s.frUp || 0, fr && Math.abs(s.flip || 0) < Math.PI ? 1 : 0, (fr && Math.abs(s.flip || 0) < Math.PI ? 5 : 2.2) * dt);
      if (!(s.frUp > 0)) s.frTo = 0;
      s.sqOff += s.frUp * (s.frTo || 0); }
    // A lean held on the rope becomes a throw again when his weight goes across: the stick rolled from the side he is
    // cutting on, round the bottom or the top, to the other side (Curtis: a heelside backroll goofy is the stick
    // rolled from 3 or 4 round to 7 or 8 o'clock, "that would match the weight transition for that trick").
    { const sd = Math.abs(input.steer || 0) > 0.3 ? Math.sign(input.steer) : 0;
      if (!s.leanArm && sd && s.leanSide && sd !== s.leanSide && Math.abs(input.lean || 0) > 0.3) { s.leanArm = true; s.leanHeldT = 0; s.leanSide = sd; }
      if (sd && (!s.leanArm || Math.abs(input.lean || 0) < 0.3)) s.leanSide = sd; }
    { const ln = Math.abs(input.lean || 0); if (ln < 0.3) { s.leanArm = true; s.leanHeldT = 0; } else if (ln > p.stickFlipAt && !input.crouch && !s.airborne && s.onFeature !== 1 && (s.stickPop == null || s.stickPop > 0.6)) { s.leanHeldT = (s.leanHeldT || 0) + dt; if (s.leanHeldT > 0.35) s.leanArm = false; } }
    // How tucked the body is, for the pose: crouch held in the air pulls the knees up to the chest. Not in a raley.
    s.tuck = approach(s.tuck, s.airborne && input.crouch && !s.fallen && s.raley < 0.3 ? 1 : 0, (s.airborne ? 7 : 12) * dt);
    // Grabs (Curtis: "Right stick directions will become grabs also relative to rider stance", "Top half of the clock
    // is front hand bottom half of the clock is rear hand"). In the air the right stick points at the part of the
    // board he takes hold of, in his own frame as he left the water: up is the end that is leading, down the end
    // trailing, and the side is his toe or heel edge whichever stance he rides and whether or not he is switch.
    { const gx = input.grabX || 0, gy = input.grabY || 0, gm = Math.hypot(gx, gy), ready = s.grabReady = !s.airborne && (input.crouch || s.wasCrouch) ? false : s.grabReady || gm < 0.3, can = p.grabs && s.airborne && (ready || !p.grabFresh) && !s.fallen && !(s.raley > 0.3) && s.airTime > 0.1;   // a grab is a fresh direction after the pop is let go, on the water or in the air: one held from the crouch is not a grab (Curtis)
      let on = false;
      if (can && gm > 0.5) { const st = p.stance < 0 ? -1 : 1, cs0 = Math.abs(Math.round((s.spinStart || 0) / Math.PI)) & 1 ? -1 : 1, toe = gx * st * cs0, th = Math.atan2(toe, gy), a = Math.abs(th) / DEG, c = Math.cos(th), sn = Math.sin(th);
        on = true; s.grab = a < 25 ? 'Nose grab' : a > 155 ? 'Tail grab' : a <= 90 ? (toe > 0 ? 'Mute' : 'Melon') : (toe > 0 ? 'Indy' : 'Stalefish');
        s.grabAlong = c * Math.abs(c) * cs0; s.grabAcross = Math.sign(sn) * Math.min(1, Math.abs(sn) * 1.6); s.grabArm = (gy >= 0 ? 1 : -1) * cs0; }
      s.grabK = approach(s.grabK || 0, on ? 1 : 0, (on ? 7 : 6) * dt); if (!on && s.grabK <= 0) s.grab = '';
      if (!s.airborne) { s.grabCur = ''; s.grabCurT = 0; }
      else if (s.grabK > 0.85 && on) { if (s.grab !== s.grabCur) { s.grabCur = s.grab; s.grabCurT = 0; } s.grabCurT += dt; if (s.grabCurT > (s.grabBestT || 0)) { s.grabBestT = s.grabCurT; s.grabBest = s.grab; } } }
    if (!s.airborne) s.steerHeld += (Math.abs(input.steer) - s.steerHeld) * Math.min(1, dt * 6);
    if (!s.airborne) s.edgeCut = (s.edgeCut || 0) + (s.edge * Math.cos(s.spin) * (p.stance < 0 ? -1 : 1) - (s.edgeCut || 0)) * Math.min(1, dt * 1.6);   // the edge of the approach: slower, so a flick across in the pop does not change which side he cut on
    if (!s.airborne) s.edgeMem = (s.edgeMem || 0) + (s.edge * Math.cos(s.spin) * (p.stance < 0 ? -1 : 1) - (s.edgeMem || 0)) * Math.min(1, dt * 5);   // which edge he has been on lately, for the trick's name: + toes, - heels
    if (s.zb > wl && !support) {
      s.dryTime += dt;
      if (s.dryTime <= dt * 1.5) { s.takeoffTension = s.recentPeak; s.peakHeight = 0; }
      if (s.dryTime <= dt * 1.5) { s.grabBest = ''; s.grabBestT = 0; s.unwindLeft = 0; s.unwindDir = 0;
        if (p.wrapUnwind && s.wrapNow && s.last.from !== 2 && !s.raleyOn) { const st = p.stance < 0 ? -1 : 1, cs = Math.abs(Math.round((s.spinStart || 0) / Math.PI)) & 1 ? -1 : 1; s.unwindDir = st * cs; s.unwindLeft = Math.PI; s.wrapRef = s.spin + s.unwindDir * Math.PI; } }   // the way he was riding, not where a push in the pop has got the board to
      // The flex snap of an ollie: given once, as the board comes off the water (see the note where the pop starts).
      if (s.dryTime <= dt * 1.5 && s.ollied && s.popT < 0.6 && !s.flexSpent) { const dv = p.flexPop * (p.boardFlex / 26) * (s.flexLoad || 0) * (1 - Math.max(0, Math.min(1, (s.wRise || 0) / 1.0))); s.vz += dv; s.vbz += dv; s.flexSpent = true; s.flexLoad = 0; }
      if (s.dryTime > 0.06 && !s.airborne) {
        s.airborne = true; s.airPasses = 0; s.last.from = s.onFeature; s.spinStart = s.onFeature === 2 ? s.spin : s.half * Math.PI; s.spinPk = 0;
        s.last.edge = s.onFeature === 2 ? 0 : s.edgeMem > 0.05 ? 1 : s.edgeMem < -0.05 ? -1 : 0; s.last.sw = Math.abs(Math.round(s.spinStart / Math.PI)) & 1; s.last.wrapped = !!s.wrapNow;   // for the trick's name
        if (s.onFeature !== 2) {                          // a popped take-off spins harder, and a pre-spin carries into the air
          // A spin is pulled off the handle as the board leaves, so it needs a tight line (Curtis): the tighter the
          // line at take-off, the faster the spin, and a slack line gives none.
          const taut = Math.max(0, Math.min(1, (Math.max(s.takeoffTension, s.tension) - p.spinSlack) / (p.spinTaut - p.spinSlack)));
          const boost = spinIn * p.spinRate * (s.popT < 0.3 ? 1 : 0.55) * taut;
          s.spinV = p.fins ? boost : spinIn ? Math.sign(spinIn) * Math.max(Math.abs(boost), s.spinV * Math.sign(spinIn)) : s.spinV;
        }
        // The throw. The flick says which way the head and shoulders go; the edge says what that becomes.
        //   back, edge held through the lip: heelside backroll (a backward cartwheel, nose up and over), or from
        //   the toes a toeside backroll. Back with the edge let go: tantrum (squared up, straight back over the heels).
        //   forward: toeside front roll (over the toes), or from a held heelside edge a front flip (tail up and over).
        const live = (s.flipKind || s.raleyOn) && s.popT < 0.6;   // already thrown, a skip of the board ago
        if (!live) { endFlip(s); s.raley = 0; s.raleyOn = false; s.raleyPeak = 0; }
        // Trying the left stick as all of the body (Curtis: "flips forward and back when pushing up and down. Left /
        // right spin, so slight off axis spins are possible too"). Stick back as the board leaves throws him back,
        // forward throws him forward, the same throw the right pad gives, and which flip it becomes is still decided
        // by the edge. A stick that has only been leaning on the rope for a while is not a throw, and back off a
        // heavily loaded line is still the raley. Turn off with stickFlip: false.
        // The board leaves the water about 0.4 s after the crouch is let go, and a thumb throws as it lets go. So a
        // push made at any moment of the pop is the throw (s.throwDir, s.throwAmt), whether or not it is still held
        // when the board leaves: a flick counts. What separates the raley from a roll is not the load but the hand:
        // a stick that has been leaning back on the rope through the cut and is still there is the raley; a fresh
        // push back is a roll, however hard the line is pulling.
        const ln = input.lean || 0, heldNow = Math.abs(ln) > p.stickFlipAt, leaning = !s.leanArm;
        const dirT = heldNow ? (leaning ? 0 : ln > 0 ? -1 : 1) : (s.throwAmt > 0 ? s.throwDir : 0), amtT = heldNow ? Math.min(1, Math.hypot(ln, input.steer || 0)) : s.throwMag || s.throwAmt || 0;   // how hard: how far the stick went, whichever way
        const stickFl = p.stickFlip ? dirT : 0, lnAmt = s.throwAmt || 0; s.throwAmt = 0;
        const fl = live || down || s.onFeature === 2 || s.landClock < 0.3 || s.flipSpent || (p.railNoFlip && !input.flip && stickFl && railLanding(s, p)) ? 0 : Math.sign(input.flip || stickFl);   // one throw per flick: a throw still held after the landing does not go again
        if (fl) s.flipSpent = true;
        if (fl) {
          { const sxT = input.flip || heldNow ? input.steer || 0 : s.throwSx || 0; throwFlip(s, p, input, fl, sxT, input.flip ? 0 : heldNow ? Math.abs(ln) : lnAmt); throwSpinStart(s, sxT, p); } s.flipByStick = !input.flip; s.flipDir = fl;
          s.flipV = s.flipByStick ? p.flipStickMax * p.flipStickKick * Math.min(1, amtT) : p.flipRate; s.flipL = null;
          // The tantrum is not thrown, it is tripped (Curtis: "It's the edge catching on the lip that kicks the rider
          // into the flip"). Squared up, his heel edge meets the water and the lip side on; how fast it is carried into
          // them, over the height of his weight above the board, is the turn it kicks into him. Riding straight at
          // nothing there is little to trip on and the flip starts slow.
          if (p.tantrumTrip && s.flipKind === 'tantrum' && s.flipByStick) { const st = p.stance < 0 ? -1 : 1, ha = s.yaw + s.spin + (s.sqOff || 0), heelIn = (s.vx * Math.sin(ha) - s.vy * Math.cos(ha)) * st;
            s.tripV = Math.max(0, heelIn) + Math.max(0, s.vz) * 0.8; s.flipV *= 0.4 + 0.6 * Math.min(1, (s.tripV / 0.9) / (p.flipStickMax * p.flipStickKick)); }
        } else if (!live && !down && s.onFeature !== 2 && s.popT < 0.5 && (input.lean || 0) > 0.5 && (leaning || !p.stickFlip) && Math.max(s.takeoffTension, s.tension) > p.raleyLoad) s.raleyOn = true;
      }
      s.peakHeight = Math.max(s.peakHeight, s.zb - wl);
      s.airTime = s.dryTime;
    } else {
      if (s.airborne && !down && s.dryTime > 0.2) {
        s.jumps++;
        s.last.height = s.peakHeight; s.last.time = s.dryTime;
        s.last.load = s.takeoffTension; s.last.impact = 0;
        s.landClock = 0; s.impactSpeed = -s.vz; s.justLanded = 0.2;
      }
      if (s.airborne && !down) {
        if (!support) {                                   // onto water: the board must be close to straight, either way round
          const err = Math.abs(wrapHalf(s.spin)) / DEG;
          if (err > p.catchAngle && ((p.fins && p.finHold >= 1) || !(spinIn || input.weight > 0))) fall(s, 'Caught an edge. Board landed ' + Math.round(err) + '° across');
        }
        if (!(support && s.onFeature === 2)) s.half = Math.round(s.spin / Math.PI);
        const hop = s.dryTime <= 0.2;                     // the board skipping off the water for a moment is not a landing: a throw stays live through it
        if (!hop) { s.last.flip = 0; s.last.flipKind = ''; s.last.raley = s.raleyPeak > 0.6 ? 1 : 0; }
        if (hop) s.flip = 0;
        else if (s.flipKind) {                                 // a flip has to come round to its feet
          const turns = Math.round(s.flip / (2 * Math.PI)), short = (s.flip - 2 * Math.PI * turns) / DEG;
          const deg = Math.round(s.flip / DEG);
          if (turns < 1 || (turns === 1 && short < -p.flipCatch)) fall(s, 'Under-rotated the ' + s.flipKind + '. Got ' + deg + '° round');
          else if (Math.abs(short) > p.flipCatch) fall(s, 'Over-rotated the ' + s.flipKind + '. Went ' + (deg - 360 * (short > 0 ? turns : turns - 1)) + '° past');
          else { s.last.flip = turns; s.last.flipKind = s.flipKind; }
        }
        if (!hop && s.raley > 0.5) fall(s, 'Landed laid out. Ease the stick forward to bring the board back under');
        if (!hop) { endFlip(s); s.raley = 0; s.raleyOn = false; }
        const q = s.last.from === 2 || (support && s.onFeature === 2) ? 90 : 180;
        s.last.spin = Math.round((s.spin - s.spinStart) / DEG / q) * q; s.last.passes = s.airPasses || 0;
        // Curtis, 2026-12-29: "spin in one direction, then reverse the spin is called a rewind". He turned at least a half
        // one way and came back at least a half the other way in the same air. It is named by the spin he threw first.
        s.last.rewind = 0;
        { const pk = s.spinPk || 0, rel = s.spin - s.spinStart, out = Math.round(Math.abs(pk) / DEG / 180) * 180, back = Math.round((pk - rel) * Math.sign(pk) / DEG / 180) * 180;
          if (out >= 180 && back >= 180 && Math.abs(pk) >= 130 * DEG && (pk - rel) * Math.sign(pk) >= 130 * DEG) { s.last.rewind = back; s.last.spin = Math.sign(pk) * out; } }
        { const c0 = Math.cos(s.spinStart) * (p.stance < 0 ? -1 : 1); s.last.fs = Math.abs(c0) < 0.5 || !s.last.spin ? 0 : Math.sign(s.last.spin) * c0 < 0 ? 1 : -1; }   // frontside: the chest turns to face the way he is going first
        { const c0 = Math.cos(s.spinStart) * (p.stance < 0 ? -1 : 1), net = Math.round((s.spin - s.spinStart) / DEG / 180);
          const hop = net === 0 && s.blind && (s.airTime || 0) < 0.9;   // the bounce on the flat after a blind landing
          if (!hop) { s.blind = q === 180 && Math.abs(c0) >= 0.5 && (Math.abs(net) & 1) === 1 && net * c0 > 0; s.blindT = 0; } }
        s.last.name = trickName(s.last);
        s.last.grab = s.grabBestT >= p.grabHold ? s.grabBest : '';     // held long enough to count
        if (s.last.grab) s.last.name = s.last.name ? s.last.grab.replace(' grab', '') + ' ' + s.last.name.charAt(0).toLowerCase() + s.last.name.slice(1) : s.last.grab;
      }
      s.airborne = false; s.dryTime = 0; s.airTime = 0;
      s.floating = false;
      if (s.popT > 0.6 && (s.flipKind || s.raleyOn)) { endFlip(s); s.raley = 0; s.raleyOn = false; }
    }
    s.landClock += dt; if (s.justLanded > 0) s.justLanded -= dt;
    if (s.landClock < 0.5) s.last.impact = Math.max(s.last.impact, s.legForce / (p.riderMass * G));
    if (down) s.fallTime += dt;
    if (s.fallen && !s.rag) { ragStart(s, p); ragFollow(s); }   // from here on the fall is a ragdoll
    return s;
  }

  /* Reading the landing (Curtis: the rider "is more aware of the way he's approaching an obstacle and knows if his
     approach and landing are going to land in a nose press for example, he angles his body accordingly over the nose").
     Nothing here knows a trick or a kind of rail. From the flight alone (where the board is, how fast it is moving,
     falling and turning) it works out which part of the board will be on a rail when it comes down, and gives where
     the middle of that part is along the board: +1 the nose tip, -1 the tail tip, 0 the board will sit on it evenly.
     null when the board is not coming down onto a rail within the next 0.6 s. */
  /* The rider's controls, for every mode. A page hands over what is held on the keyboard and any sticks (thumb pad,
   * game controller) and this turns them into the engine's input, so a control means the same thing on every page
   * and a new mechanic never has to be wired up page by page. A stick is { x, y (up is +), yd (up, down as -1, 0, 1,
   * if it has its own steps), crouch, pull, spin, flip }; keys is { left, right, fwd, back, crouch, pull, spinL,
   * spinR, flipF, flipB }. */
  function controls(input, keys, sticks) {
    const cl = v => Math.max(-1, Math.min(1, v)), k = keys || {};
    // A stick pushed all the way out is a full cut anywhere from 7 to 11 o'clock (or 1 to 5), so rolling it back
    // from 9 to 8 keeps the cut and adds the pull back, instead of trading one for the other.
    const round = (x, y) => { const r = Math.hypot(x, y); return r > 0.01 ? Math.sign(x) * r * Math.min(1, Math.abs(x) / (r * 0.6)) : 0; };
    let steer = (k.right ? 1 : 0) - (k.left ? 1 : 0), lean = (k.back ? 1 : 0) - (k.fwd ? 1 : 0), spin = (k.spinR ? 1 : 0) - (k.spinL ? 1 : 0), flip = (k.flipF ? 1 : 0) - (k.flipB ? 1 : 0);
    let crouch = !!k.crouch, pull = !!k.pull, weight = k.back ? 1 : k.fwd ? -1 : 0;
    let gx = (k.grabR ? 1 : 0) - (k.grabL ? 1 : 0), gy = (k.grabU ? 1 : 0) - (k.grabD ? 1 : 0), padCrouch = false, otherCrouch = !!k.crouch;   // the right stick: in the air its direction is the grab
    for (const st of sticks || []) {
      if (!st) continue;
      const x = st.x || 0, y = st.y || 0, yd = st.yd === undefined ? (y < -0.6 ? -1 : y > 0.6 ? 1 : 0) : st.yd;
      steer += round(x, y); lean -= y; spin += st.spin || 0; flip += st.flip || 0; crouch = crouch || !!st.crouch; pull = pull || !!st.pull;
      gx += st.gx || 0; gy += st.gy || 0; if (st.crouch) { if (Math.hypot(st.gx || 0, st.gy || 0) > 0.5) padCrouch = true; else otherCrouch = true; }
      if (!weight && yd) weight = yd < 0 ? 1 : -1;
    }
    input.steer = cl(steer); input.crouch = crouch; input.pull = pull; input.weight = weight;
    input.lean = cl(lean);                      // back and forward as a smooth amount: in a cut it pulls back against the rope or eases off it
    input.spin = cl(spin); input.flip = cl(flip);
    input.grabX = cl(gx); input.grabY = cl(gy);
    input.grabOnPad = padCrouch && !otherCrouch;   // on a phone the grab is a slide on the pad that is also the crouch: in the air that hold is the grab, not a tuck
    return input;
  }
  // A game controller, if one is connected, as a stick for controls(): left stick steers and leans, A or right
  // trigger crouches, the bumpers spin, X pulls the handle in, and the right stick picks a grab in the air.
  function readGamepad(out) {
    out = out || {};
    const gp = typeof navigator !== 'undefined' && navigator.getGamepads ? Array.from(navigator.getGamepads()).find(g => g && g.connected) : null;
    const dz = v => Math.abs(v) < 0.15 ? 0 : Math.sign(v) * (Math.abs(v) - 0.15) / 0.85, b = i => !!(gp && gp.buttons[i] && gp.buttons[i].pressed);
    out.x = gp ? dz(gp.axes[0] || 0) : 0; out.y = gp ? -dz(gp.axes[1] || 0) : 0;
    out.crouch = b(0) || b(7); out.pull = b(2);
    const fx = gp ? gp.axes[2] || 0 : 0, fy = gp ? gp.axes[3] || 0 : 0, fd = Math.hypot(fx, fy), on = fd > 0.5;
    out.gx = on ? fx : 0; out.gy = on ? -fy : 0; out.flip = 0; out.flickSpin = 0;   // the right stick is the grab (Curtis); flips and rolls are thrown with the left stick
    out.spin = Math.max(-1, Math.min(1, (b(5) ? 1 : 0) - (b(4) ? 1 : 0) + out.flickSpin));
    return out;
  }

  // Height of the rider's centre of mass with the board on: trunk, head and arms 60% a little above the hips (lower
  // tucked), legs 30% halfway to the board, board and bindings 10%.
  function comZ(s) { return 0.6 * (s.z + 0.28 - 0.1 * (s.tuck || 0)) + 0.3 * (s.z + s.zb) / 2 + 0.1 * s.zb; }

  // How spread out he is about the level axis through his centre of mass, against standing loose in the air (1):
  // tucked is compact, legs reaching down or a laid out body is spread.
  function flipInertia(s, p) {
    const L = s.z - s.zb, legs = Math.max(0, Math.min(1, (L - LEG.tuck) / (LEG.full - LEG.tuck)));
    return Math.max(0.4, 1 - p.flipTuckI * (s.tuck || 0) + p.flipLegI * legs * legs + p.flipLaidI * (s.raley || 0));
  }

  // The throw: which flip a throw back (fl -1) or forward (+1) becomes, from the edge he is on, and the level axis it turns about.
  // What the sideways part of a throw does to the spin. A scarecrow's push turns him too, even if the thumb has
  // already let go (s.vSteer stands in for the stick for a moment). A front flip's sideways push was the throw
  // itself, so it is not also a spin: the stick has to come back to the middle before it spins.
  // The flip's axis follows the line while it is tight (the handle is the middle of the turn).
  function ropeAxis(s) {
    const rx = s.cx - s.x, ry = s.cy - s.y, n = Math.hypot(rx, ry) || 1, a = s.flipTiltA || 0, c = Math.cos(a), sn = Math.sin(a), ax = s.flipSgn * (s.flipPerp ? -ry : rx) / n, ay = s.flipSgn * (s.flipPerp ? rx : ry) / n;
    s.flipAx = ax * c - ay * sn; s.flipAy = ax * sn + ay * c;
  }
  function throwSpinStart(s, sx, p) {
    if (s.throwSpin > -2 && s.throwSpin !== 0) { s.stickArm = true; s.stickDir = 0;
      if (p.lookTurn) { s.lookOn = true; s.lookDir = s.throwSpin; s.lookRef = s.spin; s.hipSwitch = 0; }   // the body brings him round: head first, then the handle to the new lead hip
      else { s.vSteer = s.throwSpin * Math.max(0.6, Math.abs(sx)); s.vSteerT = 0.18; } }
    else if (Math.abs(sx) > 0.25) { s.stickArm = false; s.stickDir = Math.sign(sx); s.vSteerT = 0; }   // the sideways part of any other throw is where he threw himself, not a spin
    s.throwOut = true;
  }
  // Is a back throw the tantrum? Curtis, 2026-12-29: "Tantrums need a larger stick area at the bottom". It was 10 deg
  // of thumb either side of 6 o'clock. Now it is the bottom of the stick out to about 50 deg on the side he is cutting
  // on, 40 deg with no edge, and 25 deg on the far side: rolled on across to 7 or 8 o'clock is still the backroll (his weight going over).
  function tantrumZone(s, p, sx, mag) {
    const st = p.stance < 0 ? -1 : 1, cs = Math.cos(s.spin) < 0 ? -1 : 1, tw = (sx || 0) * st * cs, k = Math.atan2(tw, Math.max(0.3, mag || 1)) / DEG;   // degrees round from straight back, as the engine reads the stick (it rounds the corners: 25 deg of thumb reads 38, 45 reads 55)
    const ec = s.edgeCut || 0, e = Math.abs(ec) > 0.1 && ec * (s.edgeMem || 0) < 0 ? ec : s.edgeMem || 0, side = e > 0.05 ? 1 : e < -0.05 ? -1 : 0;
    // Curtis, same day: "A toeside edge of wake jump backflip isn't a tantrum, it's a toeside back roll". Off his toes a
    // throw back is always the toeside backroll, wherever the stick ends at the bottom: no tantrum and no squaring up.
    if (p.tantrumHeelOnly && side > 0) return false;
    if (!p.tantrumWide) return Math.abs(tw) <= 0.3;
    if (!side) return Math.abs(k) <= p.tantrumOff;
    return k * side >= 0 ? Math.abs(k) <= p.tantrumNear : Math.abs(k) <= p.tantrumFar;
  }
  function throwFlip(s, p, input, fl, sx, mag) {
    const tant = fl < 0 && tantrumZone(s, p, sx, mag);
    const ha = s.yaw + s.spin + (tant ? s.sqOff || 0 : 0), hx = Math.cos(ha), hy = Math.sin(ha), st = p.stance < 0 ? -1 : 1, tx = -hy * st, ty = hx * st;   // heading, and the way the toes point
    /* The trick is where he throws his body, from the edge he is on (Curtis's rules, 2026-12-27). He stands sideways
     * on the board, so over his toes or heels is a flip and over the nose or tail is a roll:
     *   back, straight, off the edge        tantrum: backwards over his heels
     *   back, still leaning on the edge     backroll (heels) or toeside backroll: over the tail
     *   forward off his heels               front roll: over the nose
     *   forward and toward his toes, heels  front flip: chest first over his toes
     *   forward off his toes                toeside front roll: over the nose. Thrown toward his toes as well, the
     *                                       same push turns him and it is a scarecrow.
     * sx is the stick's sideways part when he threw. */
    const cs = Math.cos(s.spin) < 0 ? -1 : 1, tw = (sx || 0) * st * cs, ec = s.edgeCut || 0, e = Math.abs(ec) > 0.1 && ec * (s.edgeMem || 0) < 0 ? ec : s.edgeMem || 0, onToes = e > 0.05, onHeels = e < -0.05;
    s.scare = false; s.throwSpin = 0;   // e: the edge he cut in on wins over a flick across in the pop (Curtis: "A scarecrow is always toeside"). Rolls go over the end that is leading or trailing as he rides, so riding switch they turn the other way about the board (cs)
    if (tant) { s.flipKind = 'tantrum'; s.flipAx = ty; s.flipAy = -tx; }
    // Back and round to one side is the roll over the tail, and the edge he came off says which one (Curtis: a
    // heelside backroll goofy is the stick rolled from 3 round the bottom to 7 or 8 o'clock). With no edge it is the
    // side he threw to.
    else if (fl < 0 && (onHeels || (!onToes && tw < 0))) { s.flipKind = 'backroll'; s.flipAx = hy * cs; s.flipAy = -hx * cs; }
    else if (fl < 0) { s.flipKind = 'toeside backroll'; s.flipAx = hy * cs; s.flipAy = -hx * cs; }
    else if (onToes) { s.flipKind = 'toeside front roll'; s.flipAx = -hy * cs; s.flipAy = hx * cs; if (tw > 0.3) { s.throwSpin = -st * cs; s.scare = true; } }   // the roll off his toes brings him round frontside: chest to the way he is going
    else if (Math.abs(tw) > 0.3 || !onHeels) { s.flipKind = 'front flip'; if (p.frontFlipNose) { s.flipAx = -hy * cs; s.flipAy = hx * cs; } else { s.flipAx = -ty; s.flipAy = tx; } if (onHeels) s.throwSpin = -2; }   // Curtis: "Heel side it's a front flip over the nose"; 2026-12-31 "Switch front roll and front flip are doing opposite rotations": it was thrown over his toes, which off a heelside cut is back against the way he is going, the opposite way round to the front roll   // -2: this sideways push was the throw, not a spin
    else { s.flipKind = 'front roll'; if (p.frontFlipNose) { s.flipAx = -ty; s.flipAy = tx; } else { s.flipAx = -hy * cs; s.flipAy = hx * cs; } }   // Curtis, 2026-12-31: "Switch front roll and front flip are doing opposite rotations" (swap them): the front roll rolls over his toes, the front flip goes end over end over the nose
    // Sideways on the stick with the throw tips the axis that way: an off-axis flip, with the spin the same push pulls.
    /* He turns round the handle (Curtis: "The way a rider flips needs to be centralize perpendicular to the rope";
     * the coaching says the same: rotate around the handle, handle in the centre of the body, no slack). A taut line
     * runs through the middle of every flip and roll, so the axis he turns about IS the line, and he goes round it,
     * never through it. Which trick it is still comes from the throw above; it only decides which way round the
     * line he goes, and how the board sits to the line when he leaves (across it: a roll; along it: a flip). */
    s.flipTiltA = !input.flip && s.stickSpin && s.throwSpin !== -2 ? p.stickFlipTilt * s.stickSpin * -fl : 0;   // sideways with the throw tips the axis off the line: off-axis
    if (p.ropeAxis && s.cx !== undefined) {
      // Which way he goes over is his own: his stance, the edge he left and the way he is heading give the axis above
      // (Curtis: "The sticks flip direction has to be relative to the riders stance edge and direction"). The line
      // only squares it up, to whichever is nearer: about the line, or square to it with his head going over the
      // handle toward the tow or back away from it. Never more than an eighth of a turn from what he threw, and never
      // the other way round. (Forced onto the line every time, a backroll thrown heading at the cable went over his
      // toes like a front flip.)
      const rx = s.cx - s.x, ry = s.cy - s.y, n = Math.hypot(rx, ry) || 1, d = (s.flipAx * rx + s.flipAy * ry) / n, e = (-s.flipAx * ry + s.flipAy * rx) / n;
      s.flipPerp = !!p.flipSquareTo && Math.abs(e) > Math.abs(d); s.flipSgn = (s.flipPerp ? e : d) < 0 ? -1 : 1;
      // Rolls go round the rope whichever way he is heading (Curtis: "Rolls are still passing the board through the rope.
      // The front roll axis is a front flip around the rope axis, a back roll the rider leans back toward the tail of
      // the board and is off axis from the rope"). Squared the other way, the board swept through the line.
      const roll = s.flipKind === 'backroll' || s.flipKind === 'toeside backroll' || s.flipKind === 'front roll' || s.flipKind === 'toeside front roll';
      if (roll && p.rollOnRope) {
        const back = fl < 0; let sg = d;
        if (Math.abs(d) < 0.2) sg = ((back ? ty : -ty) * rx + (back ? -tx : tx) * ry) / n || d;   // heading straight along the line: back over his heels, forward over his toes
        s.flipPerp = false; s.flipSgn = sg < 0 ? -1 : 1;
        if (back) {   // leaning back to the tail tips the backroll off the line, the way his own roll axis lies from it
          const bx = s.flipSgn * rx / n, by = s.flipSgn * ry / n, del = Math.atan2(bx * s.flipAy - by * s.flipAx, bx * s.flipAx + by * s.flipAy), sgd = del < 0 ? -1 : 1;
          s.flipTiltA += sgd * Math.max(p.backrollOffMin, Math.min(p.backrollOffMax, Math.abs(del) > Math.PI / 2 ? 0 : Math.abs(del)));
        }
      }
      s.flipOnLine = true; ropeAxis(s);
    } else { s.flipOnLine = false; const a = s.flipTiltA, c = Math.cos(a), sn = Math.sin(a), ax = s.flipAx, ay = s.flipAy; s.flipAx = ax * c - ay * sn; s.flipAy = ax * sn + ay * c; }
  }

  // Which part of the board is over a rail a moment tj from now, carried on along its way and turned on for spinT:
  // how many of nine points along it, and where their middle is (+1 the nose tip, -1 the tail tip). null if none.
  // A double pipe under a board whose middle is off across the pair's centre line and which reaches half across:
  // whether it reaches both pipes, and otherwise where (across) the one it is on, or nearest to, sits.
  function twinUnder(f, off, half) {
    const c = f.twin.sep / 2, r = f.twin.pw / 2, on = q => Math.abs(q - off) < half + r - 0.05;
    return { both: on(c) && on(-c), at: on(c) === on(-c) ? (off < 0 ? -c : c) : on(c) ? c : -c };
  }
  function boardOver(s, p, f, tj, spinT) {
    const h = p.boardLength / 2, m = p.boardWidth ? p.boardWidth / 2 : 0.2;
    frame(f, s.x + s.vx * tj, s.y + s.vy * tj);
    const al = FR.al, ac = FR.ac, th = s.yaw + s.spin + (s.spinV || 0) * spinT - Math.atan2(FR.s, FR.c), ct = Math.cos(th), sn = Math.sin(th);
    let n = 0, sum = 0; for (let k = -4; k <= 4; k++) { const sb = k / 4 * h, pa = al + sb * ct, pc = ac + sb * sn; if (pa >= -m && pa <= f.L + m && (f.twin ? Math.abs(Math.abs(pc) - f.twin.sep / 2) <= f.twin.pw / 2 : Math.abs(pc) <= f.W / 2 + 0.05)) { n++; sum += sb; } }
    return n ? [n, sum / n / h] : null;
  }
  // Is this jump heading onto a rail? His path as it is now (speed over the water, height, rise or fall, turn): true
  // when the board comes over a rail within the next 0.6 s and is not passing well above it then. Unlike landRead this
  // looks from the take-off on, while he is still below a rail he is hopping or bumping up onto. A jump that lands
  // short of the rail, or clears it by a metre, is not heading onto it.
  function railLanding(s, p) {
    const vb = s.vz;
    for (const f of s.features) {
      if (f.type !== 2) continue;
      for (let tj = 0; tj <= 0.6; tj += 0.03) if (boardOver(s, p, f, tj, tj)) { if (s.zb + vb * tj - 0.5 * G * tj * tj < f.H + 1) return true; break; }
    }
    return false;
  }
  function landRead(s, p) {
    const vb = s.vz, h = p.boardLength / 2, m = p.boardWidth ? p.boardWidth / 2 : 0.2; let best = null;
    for (const f of s.features) {
      if (f.type !== 2) continue;
      const dz = s.zb - (f.H - 0.05), disc = vb * vb + 2 * G * dz; if (dz < -0.4) continue;   // too far under it to get on
      const tb = dz < 0 || disc < 0 ? 0 : (vb + Math.sqrt(disc)) / G; if (!(tb >= 0 && tb < 0.6)) continue;        // when the board is down at its height (now, if it is coming in low and the nose will ride up onto it)
      const over = tj => boardOver(s, p, f, tj, Math.min(tj, tb + 0.05));
      let t0 = -1; for (let tj = tb; tj < 0.6; tj += 0.03) if (over(tj)) { t0 = tj; break; }
      if (t0 < 0 || (best && t0 >= best.t)) continue;
      // Not only the instant of touching: the board carries on along its way, so an end that is alone on the rail
      // for a moment as he arrives (coming onto the start of it) is not a press, and an end that stays alone on it is.
      let u0 = 0, uMin = 9; for (let j = 0; j < 4; j++) { const o = over(t0 + j * 0.08); if (o) { if (j === 0) u0 = o[1]; if (Math.abs(o[1]) < Math.abs(uMin)) uMin = o[1]; } }
      best = { t: t0, u: 0.2 * u0 + 0.8 * uMin };
    }
    return best;
  }

  /* Trick names. What the rider did, said the way wakeboarders say it: stance (switch), approach edge (heelside or
     toeside), spin way (frontside: the chest turns to face the way he is going first; backside: the back does) and
     degrees, the invert's own name, and wrapped when he left the water with the rope round his back. One table for
     both modes. j: { spin (deg, + is clockwise from above), flip, flipKind, raley, edge (+1 toes, -1 heels, 0 flat),
     sw (switch), fs (+1 frontside, -1 backside, 0 unknown), wrapped, from (2 = off a rail) }. '' when it was no trick. */
  const INVERTS = {
    'backroll': { 0: 'Backroll', f180: 'Roll to revert', b180: 'Roll to blind', f360: 'Mobius', b360: 'KGB', f540: 'Mobius 5', b540: 'KGB 5' },
    'toeside backroll': { 0: 'Toeside backroll', f180: 'Toeside roll to revert', b180: 'Toeside backroll to blind', f360: 'Pete Rose', b360: 'Blind Pete', f540: 'Pete Rose 5' },
    'tantrum': { 0: 'Tantrum', f180: 'Tantrum to revert', b180: 'Tantrum to blind', b360: 'Moby Dick', b540: 'Moby Dick 5' },
    'toeside front roll': { 0: 'Toeside front roll', f180: 'Scarecrow', b180: 'Tootsie roll', f360: 'Crow mobe', b360: 'Dum dum', f540: 'Crow mobe 5' },
    'front roll': { 0: 'Front roll', f180: 'Front roll to revert', b180: 'Front roll to blind' },
    'front flip': { 0: 'Front flip', f360: 'Slim chance', b360: 'Special K' },
    'raley': { 0: 'Raley', f180: 'Krypt', b180: 'Blind judge', f360: '313' },
    'toeside raley': { 0: 'Toeside raley', f180: 'Toeside krypt', b180: 'Toeside blind judge' },
  };
  function trickName(j) {
    const q = Math.abs(j.spin || 0), way = j.fs > 0 ? 'frontside' : j.fs < 0 ? 'backside' : '';
    const inv = j.raley ? (j.edge > 0 ? 'toeside raley' : 'raley') : j.flipKind || '';
    const cap = t => t ? t[0].toUpperCase() + t.slice(1) : t;
    const pre = (j.wrapped && q >= 180 ? 'wrapped ' : '') + (j.sw ? 'switch ' : '');
    if (j.rewind) { const n = trickName(Object.assign({}, j, { rewind: 0 })); return n + ' rewind' + (j.rewind !== q ? ' ' + j.rewind : ''); }
    if (inv) {
      const T = INVERTS[inv] || { 0: cap(inv) }, key = q ? (j.fs > 0 ? 'f' : j.fs < 0 ? 'b' : '') + q : 0;
      if (j.sw && inv === 'backroll' && key === 'f180' && !(j.flip > 1)) return (j.wrapped ? 'Wrapped half' : 'Half') + ' cab roll';
      let n = T[key] || T[0] + (q ? (way ? ' ' + way : '') + ' ' + q : '');
      if (j.flip > 1) n = (j.flip === 2 ? 'double ' : j.flip + ' × ') + n[0].toLowerCase() + n.slice(1);
      return cap(pre + (pre || j.flip > 1 ? n.replace(/^(Toeside|Roll|Backroll|Tantrum|Front|Raley|Half|Scarecrow|Tootsie|Crow|Dum|Slim|Special|Krypt|Blind judge|Mobius)/, m => m.toLowerCase()) : n));
    }
    if (!q) return '';
    if (j.from === 2) return cap(pre + (way ? way + ' ' : '') + q + ' out');
    return cap(pre + (j.edge > 0 ? 'toeside ' : j.edge < 0 ? 'heelside ' : '') + (way ? way + ' ' : '') + q);
  }
  /* A slide on a rail or box. k: { turn (most the board was turned, deg), press (share of the slide pressed), nose,
     sw, fs (+1 chest down the rail, -1 back down the rail), lip (the tail went over the rail), on (deg spun on) }. */
  function slideName(k) {
    const sw = k.sw ? 'switch ' : '', cap = t => t[0].toUpperCase() + t.slice(1);
    if (k.turn > 60) {
      const way = k.fs > 0 ? 'frontside ' : k.fs < 0 ? 'backside ' : '';
      const what = k.press > 0.5 ? (k.nose ? 'nose slide' : 'tail slide') : k.lip ? 'lipslide' : 'boardslide';
      return cap(sw + (k.on >= 225 ? '270 ' : '') + way + what);
    }
    if (k.press > 0.5) return cap(sw + (k.nose ? 'nose press' : 'tail press'));
    return k.turn > 25 ? '' : cap(sw + '50-50');
  }

  const api = { controls, readGamepad, comZ, endFlip, trickName, slideName, DEFAULTS, LEG, G, DEG, createInput, createState, createSettledState, step, ropeStiffness, planingForce, loopCorners, layoutFeatures, parkOf, surfaceAt, featFrame: frame, featAt, featHeading, waterAt, pressShape, rockerShape, HINGE_AT, HINGE_LEN, RAG_BONES,
                STEP: 1 / 960 };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.CablePhysics = api;
})(typeof self !== 'undefined' ? self : this);
