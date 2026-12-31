/* touch.js: thumb pads for phones and tablets. The same file is used by the cable, boat and park grey-boxes.
 *
 * Left pad: a stick that centres where the thumb lands. Sideways is the edge, and it is analog, so a small
 * push is a light edge. Up and down are two extra actions that each game names.
 * Right pad: hold to crouch, let go to pop. With spin on it is also the flick: slide the thumb while holding and
 * let go, and the direction of the slide is the throw. Sideways is a spin, down is a back flip, up is a front
 * flip, a diagonal is both. The throw carries through the pop. Two small buttons spin without crouching.
 *
 * The pads only report state. Each game merges that state with its keyboard input.
 *
 *   const pad = TouchPad.mount({ stage, up: 'Handle in', down: 'Weight back', spin: false, onChange, onTouch });
 *   pad.x     -1 to 1, right is positive
 *   pad.y     -1, 0 or 1, up is positive
 *   pad.hold  true while the pop pad is held
 *   pad.spin  -1, 0 or 1, right is positive
 *   pad.flip  -1, 0 or 1: the flick was down (back flip) or up (front flip)
 *   pad.on    true once touch mode is showing
 *   pad.full  true while the view fills the screen with the pads drawn over it (touch mode, phone held sideways)
 *
 * Full screen: in touch mode and landscape the stage covers the whole window and the pads become see-through
 * halves of the screen on top of the view. Two small buttons sit at the top: Menu leaves full screen so the
 * rest of the page (sliders, help) can be reached, and each game can add its own (buttons: [{ label, tap }]).
 * A Full screen button on the view goes back. Upright, the pads stay under the view as before.
 */
const TouchPad = (() => {
  const RADIUS = 46;        // px of thumb travel for a full edge
  const DEAD = 0.14;        // sideways dead zone, as a share of the travel
  const UPDOWN = 0.6;       // how far up or down counts as the extra action
  const SPIN_DRAG = 26;     // px of slide on the pop pad that counts as a flick that way
  const SPIN_CARRY = 450;   // ms a slide spin lasts after letting go, so it is still there at takeoff

  const CSS = `
.tp-pad{display:none}
.tp-only{display:none}
.tp-on .tp-only{display:revert}
.tp-on .tp-hide{display:none!important}
.tp-on .tp-stage{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);grid-template-areas:"view view" "left right"}
.tp-on .tp-stage>canvas{grid-area:view}
.tp-on .tp-pad{display:block;position:relative;height:176px;overflow:hidden;background:#061a21;color:#cfe3e6;
  font:600 13px/1.15 Barlow,system-ui,sans-serif;touch-action:none;user-select:none;-webkit-user-select:none;
  -webkit-touch-callout:none;-webkit-tap-highlight-color:transparent;cursor:pointer}
.tp-left{grid-area:left;border-right:1px solid rgba(255,255,255,.14)}
.tp-right{grid-area:right}
.tp-pad span,.tp-pad i,.tp-pad b{position:absolute;pointer-events:none;font-style:normal;padding:0;color:inherit}
.tp-pad span,.tp-pad i{background:none}
.tp-tag{left:0;right:0;text-align:center;opacity:.75;transition:opacity .1s,color .1s}
.tp-up{top:9px}.tp-down{bottom:9px}
.tp-l,.tp-r{top:50%;transform:translateY(-50%);font-size:16px;opacity:.5}
.tp-l{left:10px}.tp-r{right:10px}
.tp-tag.tp-lit,.tp-l.tp-lit,.tp-r.tp-lit{opacity:1;color:var(--tp-acc,#ffd23f)}
.tp-ring{left:50%;top:50%;width:${RADIUS * 2}px;height:${RADIUS * 2}px;margin:-${RADIUS}px 0 0 -${RADIUS}px;border-radius:50%;
  border:2px solid rgba(255,255,255,.28);background:rgba(255,255,255,.04)}
.tp-knob{left:50%;top:50%;width:46px;height:46px;margin:-23px 0 0 -23px;border-radius:50%;background:#cfe3e6;
  box-shadow:0 2px 6px rgba(0,0,0,.4)}
.tp-live .tp-knob{background:var(--tp-acc,#ffd23f)}
.tp-live .tp-ring{border-color:rgba(255,255,255,.5)}
.tp-btn{left:50%;top:50%;width:104px;height:104px;margin:-52px 0 0 -52px;border-radius:50%;border:2px solid var(--tp-acc,#ffd23f);
  display:grid;place-items:center;font:700 24px/1 "Barlow Condensed","Arial Narrow",sans-serif;letter-spacing:.04em;color:var(--tp-acc,#ffd23f)!important}
.tp-live .tp-btn{background:var(--tp-acc,#ffd23f)!important;color:#061a21!important;transform:translate(var(--tp-fx,0px),var(--tp-fy,0px)) scale(.94)}
.tp-btn{white-space:pre;text-align:center;font-size:21px}
.tp-has-spin .tp-btn{top:calc(50% + 14px);width:92px;height:92px;margin:-46px 0 0 -46px}
.tp-has-spin .tp-down{display:none}
.tp-flick{display:none;bottom:5px;font-size:12px}
.tp-has-spin .tp-flick{display:block}
.tp-spin{position:absolute;top:6px;width:calc(50% - 9px);height:46px;border-radius:8px;border:1px solid rgba(255,255,255,.28);
  background:rgba(255,255,255,.05);color:#cfe3e6;font:600 14px/1 Barlow,system-ui,sans-serif;display:grid;place-items:center;
  touch-action:none;user-select:none;-webkit-user-select:none;min-height:0;padding:0}
.tp-spin-l{left:6px}.tp-spin-r{right:6px}
.tp-spin.tp-lit{background:var(--tp-acc,#ffd23f);border-color:var(--tp-acc,#ffd23f);color:#061a21}
.tp-on .tp-stage{position:relative}
.tp-top{display:none}
.tp-top button{min-height:0;height:34px;padding:0 12px;border-radius:17px;border:1px solid rgba(255,255,255,.4);background:rgba(6,26,33,.5);
  color:#eaf6f7;font:600 14px/1 Barlow,system-ui,sans-serif;touch-action:none;user-select:none;-webkit-user-select:none;-webkit-tap-highlight-color:transparent}
.tp-full .tp-top,.tp-wide:not(.tp-full) .tp-top{display:flex;gap:6px;position:absolute;z-index:3;top:calc(8px + env(safe-area-inset-top,0px));white-space:nowrap;left:50%;transform:translateX(-50%)}
.tp-full .tp-go,.tp-wide:not(.tp-full) .tp-top button:not(.tp-go){display:none}
.tp-full,.tp-full body{overflow:hidden!important;overscroll-behavior:none}
.tp-full .tp-stage{display:block!important;position:fixed!important;inset:0;z-index:1000;margin:0!important;border-radius:0!important;overflow:hidden}
.tp-full .tp-stage>canvas{position:absolute;left:0;top:0;width:100%!important;height:100%!important;min-height:0!important;max-height:none!important;aspect-ratio:auto!important}
.tp-full .tp-pad{position:absolute;z-index:2;top:0;bottom:0;width:50%;height:auto;min-height:0;background:none;border:0;overflow:visible;
  text-shadow:0 1px 3px rgba(0,0,0,.75)}
.tp-full .tp-left{left:0}.tp-full .tp-right{right:0}
.tp-full .tp-l,.tp-full .tp-r{display:none}
.tp-full .tp-ring,.tp-full .tp-knob{left:calc(112px + env(safe-area-inset-left,0px));top:calc(100% - 104px - env(safe-area-inset-bottom,0px))}
.tp-full .tp-ring{background:rgba(6,26,33,.28);border-color:rgba(255,255,255,.5)}
.tp-full .tp-knob{background:rgba(232,243,245,.8)}
.tp-full .tp-live .tp-knob{background:var(--tp-acc,#ffd23f)}
.tp-full .tp-left .tp-tag{left:calc(112px + env(safe-area-inset-left,0px));right:auto;transform:translate(calc(-50% + var(--tp-ox,0px)),var(--tp-oy,0px));white-space:nowrap;opacity:.9}
.tp-full .tp-left .tp-up{top:auto;bottom:calc(158px + env(safe-area-inset-bottom,0px))}
.tp-full .tp-left .tp-down{bottom:calc(34px + env(safe-area-inset-bottom,0px))}
.tp-full .tp-btn,.tp-full .tp-has-spin .tp-btn{left:auto;top:auto;margin:0;right:calc(64px + env(safe-area-inset-right,0px));bottom:calc(56px + env(safe-area-inset-bottom,0px));
  width:96px;height:96px;background:rgba(6,26,33,.4)}
.tp-full .tp-right .tp-tag{left:auto;right:calc(112px + env(safe-area-inset-right,0px));transform:translateX(50%);white-space:nowrap;bottom:calc(34px + env(safe-area-inset-bottom,0px));opacity:.9}
.tp-full .tp-spin{top:auto;bottom:calc(164px + env(safe-area-inset-bottom,0px));width:92px;height:40px;border-radius:20px;background:rgba(6,26,33,.4);
  border-color:rgba(255,255,255,.5);color:#eaf6f7;text-shadow:none}
.tp-full .tp-spin-l{left:auto;right:calc(116px + env(safe-area-inset-right,0px))}.tp-full .tp-spin-r{right:calc(16px + env(safe-area-inset-right,0px))}
.tp-full .tp-spin.tp-lit{background:var(--tp-acc,#ffd23f);color:#061a21}
/* Game screen (always full): the buttons are round icons in the top right corner, pause outermost, and the pad
   labels fade once the player has had time to read them. */
.tp-game .tp-top{left:auto!important;transform:none!important;right:calc(10px + env(safe-area-inset-right,0px));flex-direction:row-reverse;gap:8px!important}
.tp-game .tp-top button{height:42px;min-width:42px;border-radius:21px;padding:0 15px;font:600 16px/1 "Barlow Condensed","Arial Narrow",sans-serif;letter-spacing:.04em;text-transform:uppercase;
  background:rgba(6,26,33,.42);border-color:rgba(255,255,255,.45);cursor:pointer;display:grid;place-items:center}
.tp-game .tp-top button.tp-icon{padding:0;font-size:22px}
.tp-game .tp-top button.tp-go{display:none}
.tp-game .tp-top button:active{background:var(--tp-acc,#ffd23f);color:#061a21;border-color:var(--tp-acc,#ffd23f)}
.tp-pause{display:block;width:12px;height:14px;border:solid currentColor;border-width:0 4px;pointer-events:none}
.tp-game .tp-pad .tp-tag{animation:tp-fade 1s 14s forwards}
.tp-game.tp-tele .tp-top{left:50%!important;right:auto;transform:translateX(-50%)!important;flex-direction:row}
@keyframes tp-fade{to{opacity:0}}
@media (orientation:landscape) and (max-height:560px){
  .tp-on .tp-stage{grid-template-columns:clamp(128px,21vw,190px) minmax(0,1fr) clamp(128px,21vw,190px);grid-template-areas:"left view right"}
  .tp-on .tp-pad{height:auto;min-height:176px}
  .tp-left{border-right:0}
}`;

  // One thumb on one pad. The thumb is followed two ways at once, by pointer events and by touch events, because a
  // phone can drop either: the lift can go missing, or the system can cancel the pointer while the thumb is still
  // down (a gesture, a banner, the window losing focus). Either would leave the stick frozen, so:
  //   - a lift seen by either kind of event lets go;
  //   - a thumb that is still down and moving after the pad let go of it is picked up again where it is;
  //   - a new press on a pad that still thinks it is held, with no finger left on it, takes the pad over.
  function track(el, on) {
    let id = null, tid = null;      // the pointer being followed, or, after a pick-up, the touch being followed
    let fingers = 0, startedAt = -1e9, heldAt = -1e9;   // touches on this pad as the last touch event saw them, when one last landed, and when the pad was last taken hold of
    const held = () => id !== null || tid !== null;
    const drop = e => { id = tid = null; on.up(e); };
    const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
    el.addEventListener('pointerdown', e => {
      if (held()) {
        // Only a touch can take over, and only when no other finger is on the pad: the old hold is a lift that went missing.
        const others = fingers - (now() - startedAt < 120 ? 1 : 0);
        if (e.pointerType !== 'touch' || others > 0) return;
        drop();
      }
      id = e.pointerId; heldAt = now(); try { el.setPointerCapture(id); } catch (err) { /* older browsers */ }
      e.preventDefault(); e.stopPropagation(); on.down(e);
    });
    el.addEventListener('pointermove', e => { if (e.pointerId === id && on.move) on.move(e); });
    const end = e => { if (e.pointerId !== id) return; drop(e); };
    for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) el.addEventListener(n, end);
    // Stops the page scrolling, zooming or opening the text loupe under a held thumb.
    el.addEventListener('touchstart', e => {
      fingers = e.targetTouches.length; startedAt = now(); e.preventDefault();
      // This is the only finger on the pad, yet the pad has been held since before it landed: that hold is a lift that went missing.
      if (held() && fingers === 1 && startedAt - heldAt > 120 && e.changedTouches.length) { drop(); tid = e.changedTouches[0].identifier; heldAt = startedAt; on.down(e.changedTouches[0]); }
    }, { passive: false });
    el.addEventListener('touchmove', e => {
      fingers = e.targetTouches.length;
      if (id !== null) return;                                  // the pointer is being followed: nothing to do
      const list = e.changedTouches;
      if (tid === null) { if (!list.length) return; tid = list[0].identifier; heldAt = now(); on.down(list[0], true); if (on.move) on.move(list[0]); return; }   // still down after the pad let go: pick it up, from where the stick was centred if it can
      for (let i = 0; i < list.length; i++) if (list[i].identifier === tid && on.move) on.move(list[i]);
    }, { passive: true });
    const lifted = e => {
      fingers = e.targetTouches.length;
      if (!held()) return;
      let mine = fingers === 0;                                 // no finger left on the pad: whatever was held is gone
      for (let i = 0; i < e.changedTouches.length; i++) if (e.changedTouches[i].identifier === tid) mine = true;
      if (mine) drop();
    };
    el.addEventListener('touchend', lifted); el.addEventListener('touchcancel', lifted);
    el.addEventListener('contextmenu', e => e.preventDefault());
    return () => { if (held()) drop(); };
  }

  function mount(o) {
    const root = document.documentElement, stage = o.stage;
    // always: the page is a game screen (the Wake shell sets self.WakeAlwaysFull). The view fills the window on every
    // device and at every angle, the top buttons always show, and Menu opens the game's menu without leaving the view.
    const always = !!(o.always || (typeof self !== 'undefined' && self.WakeAlwaysFull));
    const state = { x: 0, y: 0, ya: 0, hold: false, spin: 0, flip: 0, gx: 0, gy: 0, on: false, full: false, safe: { l: 0, r: 0, t: 0, b: 0 } };   // ya: up and down as a smooth amount, -1 down .. +1 up
    let ready = false;                                     // the game only hears from the pads once mount has returned
    const changed = () => { if (ready && o.onChange) o.onChange(state); };
    const touched = () => { if (o.onTouch) o.onTouch(state); };

    const style = document.createElement('style'); style.textContent = CSS; document.head.appendChild(style);
    stage.classList.add('tp-stage');
    const left = document.createElement('div'), right = document.createElement('div');
    left.className = 'tp-pad tp-left'; right.className = 'tp-pad tp-right' + (o.spin ? ' tp-has-spin' : '');
    left.setAttribute('aria-label', 'Steering pad'); right.setAttribute('aria-label', 'Crouch and pop pad');
    left.innerHTML = `<span class="tp-tag tp-up"></span><span class="tp-tag tp-down"></span><i class="tp-l">◀</i><i class="tp-r">▶</i><b class="tp-ring"></b><b class="tp-knob"></b>`;
    right.innerHTML = `<span class="tp-tag tp-down">Hold to crouch, let go to pop</span><span class="tp-tag tp-flick">Hold, let go to pop. In the air: grab</span><b class="tp-btn">POP</b>`;
    left.querySelector('.tp-up').textContent = o.up ? '▲ ' + o.up : '';
    left.querySelector('.tp-down').textContent = o.down ? '▼ ' + o.down : '';
    stage.prepend(left); stage.append(right);
    const q = (el, s) => el.querySelector(s);
    const ring = q(left, '.tp-ring'), knob = q(left, '.tp-knob');
    const lit = (el, v) => el.classList.toggle('tp-lit', !!v);

    // ----- left pad: floating stick -----
    // The ring rests in the middle of the pad, or in the bottom corner when the pads lie over a full screen view.
    let ox = 0, oy = 0, was = null;                        // was: where the stick was centred when it was last let go, for a thumb that turns out to be still down
    const home = () => [ring.offsetLeft + RADIUS, ring.offsetTop + RADIUS];
    const place = (dx, dy) => { knob.style.transform = `translate(${ox + dx}px,${oy + dy}px)`; ring.style.transform = `translate(${ox}px,${oy}px)`;
      left.style.setProperty('--tp-ox', ox + 'px'); left.style.setProperty('--tp-oy', oy + 'px'); };   // the labels follow the ring over a full screen view
    const stick = e => {
      const r = left.getBoundingClientRect(), h = home();
      let dx = e.clientX - (r.left + h[0]) - ox, dy = e.clientY - (r.top + h[1]) - oy;
      const d = Math.hypot(dx, dy); if (d > RADIUS) { dx *= RADIUS / d; dy *= RADIUS / d; }
      place(dx, dy);
      const nx = dx / RADIUS, ny = -dy / RADIUS;
      state.x = Math.abs(nx) < DEAD ? 0 : Math.sign(nx) * (Math.abs(nx) - DEAD) / (1 - DEAD);
      state.y = ny > UPDOWN ? 1 : ny < -UPDOWN ? -1 : 0;
      state.ya = Math.abs(ny) < DEAD ? 0 : Math.sign(ny) * (Math.abs(ny) - DEAD) / (1 - DEAD);
      lit(q(left, '.tp-up'), state.y > 0); lit(q(left, '.tp-down'), state.y < 0);
      lit(q(left, '.tp-l'), state.x < 0); lit(q(left, '.tp-r'), state.x > 0);
      changed();
    };
    const dropStick = track(left, {
      down(e, again) {
        const r = left.getBoundingClientRect(), m = RADIUS + 6, h = home();
        const lim = (v, at, size) => Math.max(Math.min(0, m - at), Math.min(Math.max(0, size - m - at), v));
        ox = lim(e.clientX - (r.left + h[0]), h[0], r.width); oy = lim(e.clientY - (r.top + h[1]), h[1], r.height);
        // Picked up again while still down: keep the old centre if the thumb is still near it, so a held edge carries on.
        if (again && was && Math.hypot(e.clientX - (r.left + h[0]) - was[0], e.clientY - (r.top + h[1]) - was[1]) < RADIUS * 2.5) { ox = was[0]; oy = was[1]; }
        left.classList.add('tp-live'); touched(); stick(e);
      },
      move: stick,
      up() {
        was = [ox, oy]; ox = oy = 0; place(0, 0); left.classList.remove('tp-live'); state.x = state.y = state.ya = 0;
        for (const s of ['.tp-up', '.tp-down', '.tp-l', '.tp-r']) lit(q(left, s), false);
        changed();
      }
    });

    // ----- right pad: hold to crouch, let go to pop -----
    let slide = 0, flick = 0, cSpin = 0, cFlip = 0, button = 0, startX = 0, startY = 0, carry = 0, bl = null, br = null;
    const btn = q(right, '.tp-btn');
    const spinNow = () => {
      state.spin = button; state.flip = 0; state.gx = slide; state.gy = flick;   // the slide is the grab now (Curtis: right stick directions are grabs); flips and spins are thrown with the left stick   // a throw just let go of carries to the take-off, even if the thumb is back down to tuck
      if (bl) { lit(bl, state.spin < 0); lit(br, state.spin > 0); }
      // The button names the throw the thumb is holding, so the flick can be learned by looking.
      btn.textContent = Math.hypot(slide, flick) > 0.5 ? 'GRAB' : 'POP';
    };
    const nudge = (dx, dy) => { const d = Math.hypot(dx, dy), k = d > 46 ? 46 / d : 1; right.style.setProperty('--tp-fx', dx * k + 'px'); right.style.setProperty('--tp-fy', dy * k + 'px'); };
    // The right pad is a stick (Curtis: "So it's not a joystick?"): the thumb's offset is a smooth direction and amount, with a
    // dead middle so a plain hold is still the crouch.
    const GRAB_R = 52, aim = (dx, dy) => { const d = Math.hypot(dx, dy), m = Math.max(0, Math.min(1, (d - 12) / (GRAB_R - 12))); slide = d > 0 ? Math.round(dx / d * m * 100) / 100 : 0; flick = d > 0 ? Math.round(-dy / d * m * 100) / 100 : 0; };
    const dropPop = track(right, {
      down(e) { slide = flick = 0; startX = e.clientX; startY = e.clientY; nudge(0, 0);
        // A touch beside the button is a direction straight away, measured from the button: let go of the pop, then hit a direction for the grab.
        if (o.spin) { const r = btn.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2, dx = e.clientX - cx, dy = e.clientY - cy, d = Math.hypot(dx, dy);
          if (r.width > 0 && d > Math.max(r.width, r.height) / 2 + 6) { startX = cx; startY = cy; aim(dx, dy); nudge(dx, dy); } } state.hold = true; right.classList.add('tp-live'); touched(); spinNow(); changed(); },
      move(e) {
        if (!o.spin) return;
        // Eight ways: a slide counts along an axis once it is long enough and not more than about 60 degrees off it.
        const dx = e.clientX - startX, dy = e.clientY - startY, s0 = slide, f0 = flick;
        aim(dx, dy); nudge(dx, dy);
        if (s0 !== slide || f0 !== flick) { spinNow(); changed(); }
      },
      up() {
        state.hold = false; right.classList.remove('tp-live');
        if (slide || flick) { clearTimeout(carry); cSpin = slide; cFlip = flick; carry = setTimeout(() => { cSpin = cFlip = 0; spinNow(); changed(); }, SPIN_CARRY); }
        slide = flick = 0; nudge(0, 0); spinNow();
        changed();
      }
    });
    const drops = [dropStick, dropPop];
    if (o.spin) {
      const make = (cls, text, dir) => {
        const b = document.createElement('button'); b.type = 'button'; b.className = 'tp-spin ' + cls; b.textContent = text;
        right.append(b);
        drops.push(track(b, { down() { button = dir; touched(); spinNow(); changed(); }, up() { if (button === dir) button = 0; spinNow(); changed(); } }));
        return b;
      };
      // No spin buttons (Curtis: "Remove the spin left and right buttons"): spins are the left stick.
    }

    // ----- when to show the pads -----
    const enable = () => {
      if (state.on) return;
      state.on = true; root.classList.add('tp-on'); fullNow();
    };
    addEventListener('pointerdown', e => { if (e.pointerType === 'touch') enable(); }, true);
    // ----- full screen: touch mode, held sideways -----
    const top = document.createElement('div'); top.className = 'tp-top'; stage.append(top);
    const tapBtn = (label, cls, fn, icon) => {
      const b = document.createElement('button'); b.type = 'button'; b.textContent = label; if (cls) b.className = cls; top.append(b);
      if (icon && always) { b.setAttribute('aria-label', label); b.title = label; b.classList.add('tp-icon'); b.innerHTML = icon; }
      // A phone only sends a click for a tap made with no other finger on the screen, so with a thumb resting on a pad
      // these buttons did nothing. The tap is taken from the finger lifting on the button; a click still works for a
      // mouse or a keyboard, and one tap never counts twice.
      let pid = null, at = -1e9;
      const inside = e => { const r = b.getBoundingClientRect(), m = 10; return e.clientX >= r.left - m && e.clientX <= r.right + m && e.clientY >= r.top - m && e.clientY <= r.bottom + m; };
      const fire = () => { const t = Date.now(); if (t - at < 500) return; at = t; fn(); b.blur(); };
      b.addEventListener('pointerdown', e => { pid = e.pointerId; e.preventDefault(); e.stopPropagation(); });
      b.addEventListener('pointerup', e => { if (e.pointerId !== pid) return; pid = null; e.stopPropagation(); if (inside(e)) fire(); });
      b.addEventListener('pointercancel', e => { if (e.pointerId === pid) pid = null; });
      b.addEventListener('touchstart', e => e.stopPropagation(), { passive: true });
      b.addEventListener('touchend', e => { e.stopPropagation(); if (e.cancelable) e.preventDefault(); const t = e.changedTouches[0]; if (t && inside(t)) fire(); });   // no late click either: it could land on whatever the tap just opened
      b.addEventListener('click', e => { e.stopPropagation(); fire(); });
    };
    const side = matchMedia('(orientation:landscape)');
    // What the screen's camera cutout, rounded corners and home bar cover, in px. The view runs under them to every
    // edge; only the pads (in the CSS) and each game's readouts (state.safe) step in by this much.
    const probe = document.createElement('div');
    probe.style.cssText = 'position:fixed;left:0;top:0;width:0;height:0;visibility:hidden;pointer-events:none;padding:env(safe-area-inset-top,0px) env(safe-area-inset-right,0px) env(safe-area-inset-bottom,0px) env(safe-area-inset-left,0px)';
    stage.append(probe);
    const measure = () => { const c = getComputedStyle(probe), n = v => parseFloat(v) || 0; state.safe = { l: n(c.paddingLeft), r: n(c.paddingRight), t: n(c.paddingTop), b: n(c.paddingBottom) }; };
    // True full screen, with no browser bars, where the browser lets a page ask for it (Android phones, tablets).
    // An iPhone does not, so there the view fills the page's own window. Asked for on a touch, as browsers require.
    const fsEl = document.documentElement, fsAsk = fsEl.requestFullscreen || fsEl.webkitRequestFullscreen;
    const fsOn = () => document.fullscreenElement || document.webkitFullscreenElement;
    let fsNo = !fsAsk || !matchMedia('(pointer:coarse)').matches;
    const goFs = () => {
      if (!state.full || fsNo || fsOn() || !(document.fullscreenEnabled || document.webkitFullscreenEnabled)) return;
      try { const r = fsAsk.call(fsEl, { navigationUI: 'hide' }); if (r && r.catch) r.catch(() => { fsNo = true; }); } catch (e) { fsNo = true; }
    };
    addEventListener('pointerup', goFs, true);
    for (const n of ['fullscreenchange', 'webkitfullscreenchange']) document.addEventListener(n, () => { if (!fsOn()) fsNo = true; measure(); });   // the player left it: do not pull them back in
    let menu = false;                                      // true after Menu, until Full screen is tapped or the phone is turned again
    const fullNow = () => {
      const f = always || state.on && side.matches && !menu;
      measure();
      root.classList.toggle('tp-wide', state.on && side.matches);
      if (f === state.full) return;
      state.full = f; root.classList.toggle('tp-full', f);
      release(); if (f) scrollTo(0, 0);
      if (ready && o.onFull) o.onFull(f);
    };
    tapBtn('Menu', '', () => { menu = !always; fullNow(); if (o.onMenu) o.onMenu(); }, '<i class="tp-pause"></i>');
    for (const b of o.buttons || []) tapBtn(b.label, '', b.tap, b.label === 'Restart' ? '\u21bb' : '');
    tapBtn('Full screen', 'tp-go', () => { menu = false; fsNo = !fsAsk || !matchMedia('(pointer:coarse)').matches; fullNow(); });
    const turned = () => { if (!side.matches) menu = false; fullNow(); };
    if (side.addEventListener) side.addEventListener('change', turned); else if (side.addListener) side.addListener(turned);
    addEventListener('resize', fullNow);
    const release = () => { clearTimeout(carry); slide = flick = cSpin = cFlip = button = 0; for (const d of drops) d(); spinNow(); changed(); };
    addEventListener('blur', release);
    document.addEventListener('visibilitychange', () => { if (document.hidden) release(); });
    if (always) { root.classList.add('tp-game'); fullNow(); }
    if (matchMedia('(pointer:coarse)').matches || o.force) enable();
    // Turning the phone sideways puts the pads beside the view, so bring the view on screen.
    const wide = matchMedia('(orientation:landscape) and (max-height:560px)');
    const centre = () => { if (state.on && wide.matches && !state.full) setTimeout(() => stage.scrollIntoView({ block: 'center' }), 250); };
    if (wide.addEventListener) wide.addEventListener('change', centre);
    ready = true;
    return state;
  }
  return { mount };
})();
if (typeof module !== 'undefined') module.exports = TouchPad;
