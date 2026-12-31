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
  { version: '0.4.0', date: '2026-12-30',
    features: [
      'Wrap control: on a hard toeside cut, let the edge off for a moment and set it again to switch between the tucked hold and the wrapped hold. It is no longer random.',
      'Blind landings: a backside spin that lands a half turn round is ridden away with the handle behind the back in the rear hand.'
    ],
    fixes: [
      'On a hard toeside edge the handle is held low at the front of the lead hip, not round by the lower back.',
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
