/* releases.js: the game's version and its release notes, newest first.
 *
 * The first entry is the version a player is riding. shell.js shows its notes when the game loads and the player
 * has to acknowledge them once; the menu's "Release notes" item shows every version.
 *
 * How to keep it:
 *   - A change a player would notice gets one plain line in the FIRST entry, under features or fixes. Say what
 *     the player can now do or what no longer goes wrong, not how it was built.
 *   - The first entry is the next website release while its date is ''. When it is deployed to the website it
 *     gets its date, and the next change after that starts a new entry above it with the next number.
 *   - Numbers: 0.MINOR.PATCH. New things to ride or do raise MINOR; a release of fixes only raises PATCH.
 */
self.WakeReleases = [
  { version: '0.7.0', date: '2026-12-31',
    features: [
      'Wake is now one game screen. The ride fills the whole window on a phone, tablet or computer, and nothing scrolls. It opens on a title screen: pick cable or boat and press Ride.',
      'Pause menu: the pause button at the top right of the ride (or Escape) opens it, with Resume, Restart, the trick list, the park editor, settings, controls and release notes.',
      'Settings screen: the tuning sliders, cable type, stance, camera and slow motion have moved here from under the ride.',
      'Cleaner view while riding: speed and a line tension bar at the top left, a small map at the top right, trick names under the speed, and nothing over the rider or the water ahead. The full readouts are still there: switch on Telemetry readouts in Settings.',
      'One rider for cable and boat: Settings has the same Rider section in both modes, with grip strength, pop, legs, spin and press settings and your stance. They are saved once, so a change behind the boat is a change on the cable too. The boat can now be ridden goofy.',
      'Controls screen: the basics for thumbs, keyboard and controller on one page.',
      'On a phone the game is played sideways. Held upright, it asks you to turn the phone.',
      'New setting on cable, Rail spin speed (tight line): how fast a push on the stick spins him on a rail or box. It starts a little quicker than before, and the slowest setting is the old speed.',
      'Sound. The water under the board, spray off an edge, the line as it loads up, pops and landings, boards sliding on rails and boxes, slams, the boat\'s engine and the cable carrier, all following what the rider is actually doing. It starts with your first tap, and Settings has a Sound switch and a volume.'
    ],
    fixes: [
      'The heelside front roll and front flip had each other\'s rotation. The front roll now rolls forward over his toes instead of going over like a tantrum, and the front flip goes end over end over the nose. Stick directions and names are the same.'
    ] },
  { version: '0.6.1', date: '2026-12-31',
    features: [],
    fixes: [
      'Double up: the rollers are spaced a little wider, with the widest gap on the outside, so there is more room between them.',
      'Double up: the boat no longer turns. Press Double up and it keeps driving straight while a set of rollers comes across the lake at 90 degrees to its wake. They reach you a few seconds after the press and stack up on the wake as before.',
      'Cutting in toward the boat or the cable: letting the stick off for a moment no longer throws away the edge you have built. Short pushes to hold your spot now add up, so the cut that follows starts deeper.'
    ] },
  { version: '0.6.0', date: '2026-12-31',
    features: [
      'Park editor: open it from the menu to lay out the cable park from above. Add spines, kickers, rails, pipes and pools, drag them into place, turn them, then ride your park. Your park is kept on your device.',
      'Cable: the hubba ledge is now on the far side of the raised pool and follows it as three flat faces: straight up, level, straight down, right beside the pool. The pool ramps are straight too. Edge out past the pool and ride up it from the lake.',
      'Cable: the double pipe has moved. It is on the way back after the spine, a little nearer the cable. The spine extension is gone.',
      'Cable: the pipe is now a plain floating cylinder with 45 degree ends. Ride straight at an end and he bumps up onto it, knees giving, and rolls down the far end.',
      'Presses follow the rider: stick up presses the foot that leads the way you are going and stick back presses your back foot, so it works the same riding switch. On the water, switch, stick back now gives the manual.'
    ],
    fixes: [
      'A spin brought onto a rail stops at the quarter turn you land on, even with your thumb still on the stick. To spin again on the rail, bring the stick back to the middle and push again.',
      'Spinning on a rail with the stick is slower, and one push turns him half a turn at most. Holding the stick no longer winds him round and round.',
      'Bouncing or hopping on a rail, box or pipe in the middle of a spin no longer whips the board back the other way at full speed. He stops on the quarter turn he comes down on.',
      'Hopping onto a rail with the stick already up or back no longer throws a flip. He knows the rail is coming and sets his weight for the press. Flips still throw when the jump is not heading onto a rail.',
      'On a heel edge, riding flat and crouched he holds the handle low at his waist with his elbows down, not up by his chin.'
    ]
  },
  { version: '0.5.0', date: '2026-12-30',
    features: [
      'Phone held sideways: the view now runs to every edge of the screen, under the camera cutout and home bar, with the sticks and readouts kept clear of them. Add the game to your home screen and it opens with no browser bars at all.',
      'Rails: in a 50-50 or a boardslide, push the left stick left or right and the rider pulls a spin off the handle. It needs a tight line. Stick up or back puts his weight over the nose or the tail, in a boardslide too.'
    ],
    fixes: [
      'Boat: the tow line stretches like a real Dyneema wakeboard line now. It was giving about half as much again under a hard cut and a pop.',
      'Double up: the boat draws a P again, with a wider loop that winds in, so it runs straight for much longer before the first rollers reach you. There is time to get out wide and set up your cut.',
      'On a toeside edge his chest turns the way he is going and the handle sits in front of it, with both elbows down by his sides.',
      'Riding switch on a toeside edge, he no longer twists his shoulders back toward the camera with the line running through his hip.'
    ] },
  { version: '0.4.0', date: '2026-12-30',
    features: [
      'Wrap control: on a hard toeside cut, let the edge off for a moment and set it again to switch between the tucked hold and the wrapped hold. It is no longer random.',
      'Blind landings: a backside spin that lands a half turn round is ridden away with the handle behind the back in the rear hand.'
    ],
    fixes: [
      'On a toeside edge both hands hold the handle in front of the lead hip at the waist, elbows bent and chest turned the way he is going. It no longer sits behind him.',
      'The wrapped hold no longer sticks on: it lasts for the toeside cut you switched it on in, and easing your thumb off part way does not switch it.',
      'Double up: the boat turns away, runs straight, then makes a U-turn back across its wake, so it is running straight for a few seconds before the first rollers reach you.',
      'Double up: the rider soaks up the rollers with his legs only. The whole-body pump is gone, so riding the first two rollers and timing the third is back in your hands.'
    ] },
  { version: '0.3.0', date: '2026-12-30',
    features: [
      'Boat double up: press Double up (U on a keyboard) and the driver loops back across the boat\'s own wake. The old wake comes at you as three rollers. The rider pumps over them with his whole body and stays on the water, so you can hold your cut through the first two and pop off the third, the biggest air in the game.',
      'The wake is now real waves left in the lake behind the boat, so crossing wakes stack up where they meet.',
      'The camera lifts to show the rollers coming, drops low to help you time the pop, and pulls back to keep you in frame on big airs.',
      'Cable park: the raised pool is bigger, and its hubba ledge is taller and longer. You now ollie onto the ledge from the pool and drop off its end.',
      'Cable park: the first spine has a taller, wider extension on its outside edge for more air.',
      'Rewinds: spin one way, reverse it in the air, and the landing is named as a rewind. It is in the trick list too.',
      'Release notes: this screen, and a version number in the menu.'
    ],
    fixes: [
      'Landing on a rail no longer spins the board on to 270 when you let go of the stick just before touching down.',
      'Ollies back in toward the wake pop when you let go, with no delay from the pop timing help.',
      'Grabs: the legs bring the board up to the hand, in place of the rider squatting down to it.',
      'Arms no longer pass through the chest, and the tucked hold on a hard toeside edge has both arms long and low at the hip.',
      'On a phone, Restart and the other buttons at the top of the view now work while a thumb is resting on a stick.'
    ] },
  { version: '0.2.2', date: '2026-12-29',
    features: [],
    fixes: ['Removed the wake to wake demo button from boat mode.'] },
  { version: '0.2.1', date: '2026-12-29',
    features: [],
    fixes: ['Thumb sticks on a phone no longer freeze after a lost or cancelled touch.'] },
  { version: '0.2.0', date: '2026-12-29',
    features: [
      'Boat and cable are one game, with a menu to switch between them.',
      'Trick list: every trick drawn as a stick dial, showing where to throw each thumb.',
      'Tantrums: a wider throw zone at the bottom of the stick, and the rider squares up to the wake on the pop.'
    ],
    fixes: ['A backflip thrown off a toeside edge is a toeside backroll, not a tantrum.'] },
  { version: '0.1.0', date: '2026-12-28',
    features: ['First playable build: boat mode and cable mode, on a keyboard, a controller or a phone.'],
    fixes: [] }
];
