/* sound.js: every sound in Wake, made in the browser (Web Audio), no sound files.
 *
 * Nothing here is a canned clip per trick. Each frame it reads the rider state the engine already publishes
 * ("Outputs for drawing, sound and tuning" in physics.js) and sets a handful of voices from it:
 *
 *   water rush   wetted length of the board and speed over the water
 *   spray        drag and edge angle (a hard cut or a sideways butter hisses, a flat board does not)
 *   wind         speed, louder off the water
 *   line         rope tension: a low thrum that tightens in pitch as the load builds; a snap when slack comes tight
 *   slide        board on plastic: load on the feature and speed; rails and pipes ring hollow, kickers are wetter
 *   boat         engine note from boat speed, pulled down a little by the load on the line; wash behind it
 *   cable        carrier whirr from carrier speed; a clack through each tower
 *   one-shots    pop (take-off speed and line load), landing (impact speed; water or plastic), slam (the ragdoll's bang)
 *
 * It does not touch the games: it reads window.__cable.state or window.__boat.sim.s, which both pages already
 * expose. A stopped clock (pause, a menu, the slam's freeze) fades the ride out. The switch and the volume are added
 * to the Settings screen from here (first section of #wg-panel), kept in localStorage wake-game-sound and
 * wake-game-volume. Browsers only start audio after a tap or a key, so the first touch starts it.
 *
 * WakeSound.debug gives the last levels and a count of each one-shot, for scripted checks. */
(function (root) {
  'use strict';
  const KEY = 'wake-game-sound', VKEY = 'wake-game-volume';
  let on = true, vol = 0.8;
  try { on = localStorage.getItem(KEY) !== '0'; const v = parseFloat(localStorage.getItem(VKEY)); if (v >= 0 && v <= 1) vol = v; } catch (e) {}

  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
  const debug = { levels: {}, shots: {}, running: false };
  let ac = null, master, bus, V = null, whiteBuf, pinkBuf;

  function buffers() {
    const n = ac.sampleRate * 3;
    whiteBuf = ac.createBuffer(1, n, ac.sampleRate); pinkBuf = ac.createBuffer(1, n, ac.sampleRate);
    const w = whiteBuf.getChannelData(0), p = pinkBuf.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0;
    for (let i = 0; i < n; i++) {
      const x = Math.random() * 2 - 1; w[i] = x;
      b0 = 0.99765 * b0 + x * 0.0990460; b1 = 0.96300 * b1 + x * 0.2965164; b2 = 0.57000 * b2 + x * 1.0526913;
      p[i] = (b0 + b1 + b2 + x * 0.1848) * 0.22;
    }
  }
  const noise = (buf, rate) => { const s = ac.createBufferSource(); s.buffer = buf; s.loop = true; s.playbackRate.value = rate || 1; s.start(0, Math.random() * 2); return s; };
  const filt = (type, f, q) => { const n = ac.createBiquadFilter(); n.type = type; n.frequency.value = f; if (q) n.Q.value = q; return n; };
  const gain = v => { const g = ac.createGain(); g.gain.value = v; return g; };
  const osc = (type, f) => { const o = ac.createOscillator(); o.type = type; o.frequency.value = f; o.start(); return o; };
  const chain = (...n) => { for (let i = 1; i < n.length; i++) n[i - 1].connect(n[i]); return n[n.length - 1]; };
  const to = (param, v, tc) => param.setTargetAtTime(v, ac.currentTime, tc || 0.06);

  function build() {
    const AC = root.AudioContext || root.webkitAudioContext; if (!AC) return false;
    ac = new AC({ latencyHint: 'interactive' });
    // On an iPhone, play even with the ring switch on silent: a game with a Sound switch of its own.
    try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch (e) {}
    buffers();
    const comp = ac.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 5; comp.attack.value = 0.004; comp.release.value = 0.2;
    master = gain(on ? vol : 0); bus = gain(0);
    chain(bus, master, comp, ac.destination);
    V = {};
    // Water under the board.
    V.rushF = filt('lowpass', 900, 0.4); V.rush = gain(0); chain(noise(pinkBuf), V.rushF, V.rush, bus);
    // Spray off the edge.
    V.sprayF = filt('highpass', 2400, 0.5); V.spray = gain(0); chain(noise(whiteBuf, 1.13), V.sprayF, V.spray, bus);
    // Wind.
    V.windF = filt('bandpass', 480, 0.5); V.wind = gain(0); chain(noise(pinkBuf, 0.8), V.windF, V.wind, bus);
    // Board on plastic: a scrape, and the hollow ring of a rail or pipe.
    V.slideF = filt('bandpass', 1200, 1.1); V.slide = gain(0); chain(noise(whiteBuf, 0.9), V.slideF, V.slide, bus);
    V.ringF = filt('bandpass', 240, 7); V.ring = gain(0); chain(noise(whiteBuf, 0.7), V.ringF, V.ring, bus);
    // The line under load.
    V.ropeO = osc('sawtooth', 60); V.ropeF = filt('bandpass', 140, 2.5); V.rope = gain(0); chain(V.ropeO, V.ropeF, V.rope, bus);
    // Boat: an inboard V8 heard from the end of the rope, and the wash it leaves.
    V.eng = gain(0); V.engF = filt('lowpass', 260, 0.8);
    V.e1 = osc('sawtooth', 60); V.e2 = osc('sawtooth', 90); V.e3 = osc('square', 30);
    const g2 = gain(0.5), g3 = gain(0.6); V.e1.connect(V.engF); chain(V.e2, g2, V.engF); chain(V.e3, g3, V.engF);
    V.lump = gain(1); V.lfo = osc('sine', 12); V.lfoG = gain(0.28); chain(V.lfo, V.lfoG, V.lump.gain);   // the lumpy firing
    chain(V.engF, V.lump, V.eng, bus);
    V.wash = gain(0); chain(noise(pinkBuf, 0.6), filt('lowpass', 420, 0.3), V.wash, bus);
    // Cable: the carrier running along the wire overhead.
    V.carO = osc('triangle', 300); V.car = gain(0); chain(V.carO, filt('lowpass', 1400), V.car, bus);
    V.wireF = filt('bandpass', 3200, 5); V.wire = gain(0); chain(noise(whiteBuf, 1.3), V.wireF, V.wire, bus);
    debug.running = true;
    return true;
  }

  /* One-shots. k is 0..1, how hard. */
  function burst(buf, type, f0, f1, q, level, dur, at) {
    const t = ac.currentTime + (at || 0), s = ac.createBufferSource(), f = filt(type, f0, q), g = gain(0);
    s.buffer = buf; s.loop = true;
    f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t + dur);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(level, t + 0.006); g.gain.exponentialRampToValueAtTime(0.0006, t + dur);
    chain(s, f, g, bus); s.start(t, Math.random() * 2); s.stop(t + dur + 0.05);
  }
  function tone(type, f0, f1, level, dur, at) {
    const t = ac.currentTime + (at || 0), o = ac.createOscillator(), g = gain(0);
    o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(level, t + 0.004); g.gain.exponentialRampToValueAtTime(0.0006, t + dur);
    chain(o, g, bus); o.start(t); o.stop(t + dur + 0.05);
  }
  const shot = name => { debug.shots[name] = (debug.shots[name] || 0) + 1; };
  const shots = {
    pop(k) { shot('pop'); burst(whiteBuf, 'bandpass', 1100, 2200, 0.7, 0.03 + 0.10 * k, 0.09 + 0.08 * k); tone('sine', 130, 70, 0.02 + 0.06 * k, 0.07); },   // leaving the water: a light release, not a hit
    release(k) { shot('release'); burst(whiteBuf, 'bandpass', 1500, 900, 1.2, 0.06 + 0.12 * k, 0.07); },
    splash(k) { shot('splash'); burst(whiteBuf, 'lowpass', 2600, 500, 0.5, 0.04 + 0.17 * k, 0.25 + 0.4 * k); burst(pinkBuf, 'lowpass', 800, 200, 0.5, 0.06 + 0.17 * k, 0.2 + 0.3 * k); tone('sine', 100, 45, 0.03 + 0.12 * k, 0.14 + 0.08 * k); },
    thunk(k) { shot('thunk'); tone('sine', 200, 92, 0.15 + 0.5 * k, 0.10 + 0.06 * k); tone('triangle', 420, 210, 0.05 + 0.15 * k, 0.06); burst(whiteBuf, 'bandpass', 1900, 1200, 1.5, 0.08 + 0.25 * k, 0.05); },
    snap(k) { shot('snap'); tone('sawtooth', 240, 105, 0.05 + 0.2 * k, 0.08); burst(whiteBuf, 'bandpass', 2600, 1400, 2, 0.04 + 0.12 * k, 0.04); },
    clack() { shot('clack'); for (const at of [0, 0.11]) { burst(whiteBuf, 'bandpass', 2600, 2000, 3, 0.09, 0.03, at); tone('sine', 1850, 1700, 0.035, 0.09, at); } },
    // A slam is a body hitting water at speed: a flat smack, then the water it threw coming back down. No pitched
    // boom (Curtis: the first one, a falling tone under a long roar, "sounds stupid").
    slam(b, dry) { shot('slam');
      if (dry) { burst(pinkBuf, 'lowpass', 260, 140, 0.7, 0.35 + 0.3 * b, 0.12); burst(whiteBuf, 'bandpass', 1300, 900, 1.2, 0.10 + 0.14 * b, 0.05); return; }
      burst(whiteBuf, 'bandpass', 2200, 1500, 0.8, 0.14 + 0.22 * b, 0.045 + 0.03 * b);            // the smack
      burst(pinkBuf, 'lowpass', 300, 150, 0.7, 0.16 + 0.22 * b, 0.10 + 0.05 * b);                 // the body's weight, unpitched
      burst(whiteBuf, 'lowpass', 2400, 700, 0.4, 0.05 + 0.10 * b, 0.35 + 0.35 * b, 0.03);         // spray falling back
    }
  };

  /* Reading the ride. */
  let prev = null, clockAt = 0, lastTime = -1, airFor = 0, busOn = 0;
  function reading() {
    try {
      if (root.__cable && root.__cable.state) return { s: root.__cable.state, p: root.__cable.params, boat: null };
      if (root.__boat && root.__boat.sim) { const m = root.__boat.sim; return { s: m.s, p: m.ep, boat: m }; }
    } catch (e) {}
    return null;
  }
  function tick(now) {
    requestAnimationFrame(tick);
    if (!ac || ac.state !== 'running') return;
    const r = reading(), L = debug.levels;
    if (!r || !r.s) { if (busOn) { busOn = 0; to(bus.gain, 0, 0.08); } return; }
    const s = r.s;
    if (s.time !== lastTime) { if (s.time < lastTime) prev = null; lastTime = s.time; clockAt = now; }
    const live = now - clockAt < 180 ? 1 : 0;                 // the clock stops in a menu, on pause, and for a slam's freeze
    if (live !== busOn) { busOn = live; to(bus.gain, live, live ? 0.05 : 0.09); }
    if (!live) return;

    const v = Math.hypot(s.vx, s.vy), wl = s.wl || 0, down = !!s.fallen;
    const onPlastic = s.contactN > 0, air = !!s.airborne && !onPlastic;
    const wet = !air && !onPlastic && s.zb < wl + 0.03 && !down;
    const sp = clamp(v / 11, 0, 1.6);                         // 11 m/s is about 25 mph

    // Water rush: more board in the water and more speed, more sound; it brightens with speed.
    const wetK = wet ? clamp((s.wetLength || 0.6) / 0.9, 0.25, 1.2) : 0;
    L.rush = 0.30 * wetK * Math.pow(sp, 1.6);
    to(V.rush.gain, L.rush, 0.07); to(V.rushF.frequency, 500 + 1900 * sp, 0.1);
    // Spray: drag is what throws water. An edge throws it as a sheet (brighter).
    const dragK = clamp((s.drag || 0) / 650, 0, 1.4), edgeK = Math.abs(Math.sin(s.edge || 0));
    L.spray = wet ? 0.22 * dragK * (0.35 + 0.9 * edgeK) * clamp(sp * 1.5, 0, 1) : 0;
    to(V.spray.gain, L.spray, 0.05); to(V.sprayF.frequency, 1800 + 2200 * edgeK, 0.1);
    // Wind.
    L.wind = (air ? 0.085 : 0.03) * sp * sp * (down ? 0.3 : 1);
    to(V.wind.gain, L.wind, air ? 0.12 : 0.25); to(V.windF.frequency, 380 + 380 * sp + (air ? 160 : 0), 0.2);
    // Line: silent when slack, a thrum that tightens as the load builds toward the grip limit.
    const lim = (r.p && r.p.gripLimit) || 3000, ten = down ? 0 : clamp((s.tension || 0) / lim, 0, 1.2);
    L.rope = s.slack > 0.02 ? 0 : 0.16 * Math.pow(ten, 1.2);
    to(V.rope.gain, L.rope, 0.04); to(V.ropeO.frequency, 46 + 62 * Math.sqrt(ten), 0.05); to(V.ropeF.frequency, 110 + 260 * ten, 0.06);
    // Slide: speed across the plastic and how hard the board is pressed on it.
    const loadK = onPlastic ? clamp(s.contactN / 900, 0.25, 1.3) : 0, rail = s.sType === 2;
    L.slide = down ? 0 : 0.20 * loadK * clamp(sp * 1.3, 0, 1.2) * (rail ? 1 : 0.7);
    L.ring = rail && !down ? 0.5 * loadK * clamp(sp, 0, 1.2) : 0;
    to(V.slide.gain, L.slide, 0.03); to(V.slideF.frequency, (rail ? 1500 : 800) + 500 * sp, 0.08);
    to(V.ring.gain, L.ring, 0.04); to(V.ringF.frequency, s.railKind === 'pipe' ? 190 : 270, 0.1);
    // Boat or cable.
    if (r.boat) {
      const U = (r.boat.boat && r.boat.boat.v) || (r.p.cableSpeed / 3.6) || 10, f = (34 + U * 4.3) * (1 - 0.05 * clamp(ten, 0, 1));
      to(V.e1.frequency, f, 0.15); to(V.e2.frequency, f * 1.5 + 0.7, 0.15); to(V.e3.frequency, f / 2, 0.15); to(V.lfo.frequency, f / 4, 0.2);
      L.engine = 0.085 + 0.03 * clamp(ten, 0, 1);
      to(V.eng.gain, L.engine, 0.2); to(V.engF.frequency, 210 + 12 * U + 160 * clamp(ten, 0, 1), 0.2); to(V.wash.gain, 0.05 * clamp(U / 10, 0, 1.4), 0.3);
      to(V.car.gain, 0, 0.1); to(V.wire.gain, 0, 0.1); L.carrier = 0;
    } else {
      const cv = Math.abs(s.vcx || 0), ck = clamp(cv / 9, 0, 1.3);
      L.carrier = 0.012 * ck;
      to(V.car.gain, L.carrier, 0.15); to(V.carO.frequency, 170 + 24 * cv, 0.15); to(V.wire.gain, 0.02 * ck, 0.15); to(V.wireF.frequency, 2400 + 110 * cv, 0.2);
      to(V.eng.gain, 0, 0.1); to(V.wash.gain, 0, 0.1); L.engine = 0;
    }

    // One-shots, from what changed since the last frame.
    const q = prev;
    if (q) {
      if (air) airFor += 1 / 60;
      if (air && !q.air && !down) { const k = clamp(Math.max(s.vz, 0) / 4.5 * 0.7 + (s.takeoffTension || 0) / lim * 0.4, 0.08, 1); q.plastic ? shots.release(k) : shots.pop(k); airFor = 0; }
      if (!air && q.air && !down) {
        const k = clamp((s.impactSpeed > 0 ? s.impactSpeed : -q.vz) / 6, 0.05, 1);
        if (airFor > 0.1 || k > 0.25) onPlastic ? shots.thunk(k) : shots.splash(k * 0.75);
      } else if (onPlastic && !q.plastic && !q.air && !down) shots.thunk(0.2);      // riding up onto a feature
      if (q.slack > 0.12 && s.slack < 0.02 && s.tension > 500 && !down) shots.snap(clamp(s.tension / lim, 0.1, 1));
      if (!r.boat && ((s.turns || 0) > q.turns || (s.seg || 0) !== q.seg)) shots.clack();
      const R = s.rag;
      if (R && R.bangs !== q.bangs && R.bangs > 0) shots.slam(clamp(R.bang || 0.3, 0.15, 1), R.bz > wl + 0.6);
      else if (down && !q.down && !R) shots.slam(0.3, false);
    }
    prev = { air, plastic: onPlastic, vz: s.vz, slack: s.slack || 0, turns: s.turns || 0, seg: s.seg || 0, down, bangs: s.rag ? s.rag.bangs : 0 };
  }

  /* Starting, the switch and the volume. */
  function wake() {
    if (!on) return;
    if (!ac && !build()) return;
    if (ac.state !== 'running') ac.resume().catch(() => {});
  }
  for (const ev of ['pointerdown', 'pointerup', 'touchend', 'click', 'keydown']) root.addEventListener(ev, wake, { capture: true, passive: true });
  document.addEventListener('visibilitychange', () => { if (!ac) return; if (document.hidden) ac.suspend().catch(() => {}); else if (on) ac.resume().catch(() => {}); });

  function setOn(v) {
    on = !!v; try { localStorage.setItem(KEY, on ? '1' : '0'); } catch (e) {}
    if (on) wake(); if (ac) to(master.gain, on ? vol : 0, 0.05);
  }
  function setVolume(v) {
    vol = clamp(+v || 0, 0, 1); try { localStorage.setItem(VKEY, String(vol)); } catch (e) {}
    if (ac && on) to(master.gain, vol, 0.05);
  }

  // The Settings screen is built by shell.js; the sound switch joins its first section when it exists.
  function settings() {
    const tele = document.getElementById('wg-tele'); if (!tele || document.getElementById('wg-sound')) return !!tele;
    const sec = tele.closest('section'), lab = document.createElement('label'); lab.className = 'wg-check';
    lab.innerHTML = '<input type="checkbox" id="wg-sound"><span><b>Sound</b><small>Water, spray, the line, slides, landings, the boat and the cable. Starts with your first tap.</small></span>';
    const row = document.createElement('label'); row.className = 'wg-check'; row.style.cursor = 'default';
    row.innerHTML = '<span style="flex:none;width:24px"></span><span style="flex:1;max-width:420px"><b>Volume</b><input type="range" id="wg-volume" min="0" max="1" step="0.05" style="display:block;width:100%;height:32px;margin:4px 0 0;accent-color:#ffd23f"></span>';
    sec.insertBefore(row, tele.closest('label')); sec.insertBefore(lab, row);
    const box = lab.querySelector('input'), rng = row.querySelector('input');
    box.checked = on; rng.value = vol; rng.disabled = !on;
    box.addEventListener('change', () => { setOn(box.checked); rng.disabled = !on; });
    rng.addEventListener('input', () => setVolume(rng.value));
    return true;
  }
  if (!settings()) { const mo = new MutationObserver(() => { if (settings()) mo.disconnect(); }); mo.observe(document.documentElement, { childList: true, subtree: true }); }

  requestAnimationFrame(tick);
  root.WakeSound = { get on() { return on; }, set on(v) { setOn(v); }, get volume() { return vol; }, set volume(v) { setVolume(v); }, shots, debug, get context() { return ac; }, get master() { return master; } };
})(typeof window !== 'undefined' ? window : globalThis);
