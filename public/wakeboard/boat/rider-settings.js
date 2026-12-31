/* rider-settings.js: the one rider's settings, shared by cable and boat riding.
 *
 * Curtis: "the engine should run both modes, only boards, tow height and rope variables change the ride", and
 * "Grip strength and other rider settings should also apply to boat". So every rider slider is listed here once,
 * both pages draw the same Rider section from this list, and there is ONE saved value per setting: change grip
 * strength behind the boat and it is changed on the cable too. Stance is kept the same way.
 *
 * A new rider slider goes in ROWS (its key must be a CablePhysics.DEFAULTS key) and shows up in both modes. Sliders
 * for the tow, the rope, the board, the wake or the park stay in each page's own list.
 *
 * The same file sits in cable-riding and boat-wake, like physics.js. Keep the two copies identical.
 */
const RiderSettings = (() => {
  const KEY = 'wake-rider-v1', STANCE = 'cable-stance';
  // key, label, min, max, step, unit, group, basis (S source, D derived, G guess), why, link
  const ROWS = [
    ['riderMass', 'Rider mass', 45, 115, 1, 'kg', 'Rider', 'G', 'Middle of the 54 to 95 kg bands for 142 to 147 cm boards.', 'https://www.evo.com/pages/liquid-force-wakeboard-size-chart-2025'],
    ['gripLimit', 'Grip strength', 800, 4000, 50, 'N', 'Rider', 'G', 'Line load that rips the handle out of his hands.'],
    ['popForce', 'Pop strength', 0, 1800, 20, 'N', 'Rider', 'G', 'Leg push above body weight. 800 N gives about 0.5 m off flat water.'],
    ['ollieKick', 'Ollie tail stamp', 0, 26, 1, '°', 'Rider', 'G', 'How far the nose snaps up when you let go of a crouch on the water. More gives a higher ollie.'],
    ['legStiffness', 'Leg stiffness', 3000, 20000, 250, 'N/m', 'Rider', 'G', 'How stiffly the legs hold the riding height.'],
    ['legDamping', 'Leg damping', 0.1, 1.2, 0.05, '', 'Rider', 'G', 'How much a landing is soaked up.'],
    ['surfaceSpin', 'Spin speed on water', 2, 9, 0.5, 'rad/s', 'Rider', 'G', 'How fast the board turns on the water while a spin is held. A finned boat board still tracks more than a cable board.'],
    ['railStickTop', 'Rail spin speed (tight line)', 3.6, 9, 0.1, 'rad/s', 'Rider', 'G', 'How fast a full push on the stick spins him off a tight line on a rail or box. The low end is a 180 in a little over a second; the top is about twice as quick.'],
    ['catchGrace', 'Edge catch delay', 0.1, 1, 0.05, 's', 'Rider', 'G', 'How long the board can sit across the travel with nothing held before the edge bites.'],
    ['pressTrim', 'Press angle', 4, 24, 1, '°', 'Rider', 'G', 'How far the free end comes up when the rider is fully poked out over the nose or tail.'],
    ['rampAbsorb', 'Knees give on a ramp', 0, 0.3, 0.01, 's', 'Rider', 'G', 'How much the legs fold as a rail ramp comes up, so the board stays on it.']
  ];
  const BASIS = { S: 'Sourced', D: 'Derived', G: 'Guess' }, keys = ROWS.map(r => r[0]);
  const store = k => { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } };
  const fmt = (v, step) => (+v).toFixed((String(step).split('.')[1] || '').length);
  /* The rider's values: the engine's defaults, with what the player saved on top. Before this file each page kept its
     own copy. The first time through, the cable page's saved rider values are taken (it has had the most riding), then
     the boat page's rider weight if the cable had none, and from then on there is only the one saved set. */
  function read(defaults) {
    const out = {}; for (const r of ROWS) out[r[0]] = defaults[r[0]];
    let o = store(KEY);
    if (!o) { const c = store('cable-greybox-v1') || {}, b = store('boat-wake-v2') || {}; o = {}; for (const k of keys) if (typeof c[k] === 'number') o[k] = c[k]; if (o.riderMass === undefined && typeof b.riderMass === 'number') o.riderMass = b.riderMass; }
    for (const r of ROWS) if (typeof o[r[0]] === 'number' && isFinite(o[r[0]])) out[r[0]] = Math.min(r[3], Math.max(r[2], o[r[0]]));
    return out;
  }
  function write(values) { const o = {}; for (const k of keys) if (typeof values[k] === 'number') o[k] = values[k]; try { localStorage.setItem(KEY, JSON.stringify(o)); } catch (e) {} }
  const stance = () => { try { return localStorage.getItem(STANCE) === 'goofy' ? -1 : 1; } catch (e) { return 1; } };
  const setStance = v => { try { localStorage.setItem(STANCE, v > 0 ? 'regular' : 'goofy'); } catch (e) {} };
  // One slider, drawn the same on both pages. Its input is #p-<key> and its readout #o-<key>.
  const rowHtml = r => `<label for="p-${r[0]}" title="${r[8]}"><span>${r[1]} <i class="b${r[7]}">${BASIS[r[7]]}</i></span><output id="o-${r[0]}"></output>
     <input type="range" id="p-${r[0]}" min="${r[2]}" max="${r[3]}" step="${r[4]}"></label>`;
  const shown = (r, v) => fmt(v, r[4]) + (r[5] ? ' ' + r[5] : '');
  return { KEY, ROWS, BASIS, keys, read, write, stance, setStance, rowHtml, shown };
})();
if (typeof module !== 'undefined') module.exports = RiderSettings;
