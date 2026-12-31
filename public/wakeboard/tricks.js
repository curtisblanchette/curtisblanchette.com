/* tricks.js: the trick list, drawn as stick dials.
 *
 * Each trick shows the stick as a clock: where the throw starts (hollow dot, the middle), the way it is thrown (line and
 * arrow), and the zone it has to end in (yellow). Everything is written for a regular rider (toes on the right of
 * the clock) and mirrored for goofy, the same way the engine turns the stick into "toward the toes".
 *
 * The zones copy what CablePhysics.throwFlip and the grab code read (physics.js, shared engine). If those rules
 * change, change the numbers here:
 *   THROW_AT      p.stickFlipAt: how far up or down the left stick must go to count as a throw
 *   STRAIGHT      how far sideways still counts as straight up or straight back (tantrum, front roll)
 *   GRAB_END      degrees either side of 12 and 6 that are the nose and tail grab
 *   TANT_*        tantrumZone: degrees of thumb round from 6 o'clock that are still the tantrum. Heel edge or no edge only (off the toes a
 *                 throw back is always the toeside backroll). NEAR is the side he
 *                 is cutting on, FAR the other side, OFF with no edge (engine params tantrumNear, tantrumFar and
 *                 tantrumOff are the same angles as the engine reads the stick, which rounds the corners)
 */
self.WakeTricks = (() => {
  const THROW_AT = 0.42, STRAIGHT = 0.3, GRAB_END = 25, TANT_NEAR = 50, TANT_FAR = 25, TANT_OFF = 40;
  const H = 10;   // half width of "straight" in degrees of thumb. The engine rounds the stick's corners, so its 0.3 sideways (STRAIGHT) is about 10 degrees of thumb, not asin(0.3)
  const W = Math.round(Math.acos(THROW_AT) * 180 / Math.PI);          // how far round from 12 or 6 a full push is still a throw

  // Angles are degrees clockwise from 12 o'clock, regular stance. path: 'c' is the middle of the stick.
  const zBackHeel = [[180 - W, 180 - TANT_FAR], [180 + TANT_NEAR, 180 + W]], zBackToe = [[180 - W, 180 + W]], zFwdSide = [[H, W], [360 - W, 360 - H]];
  const GROUPS = [
    { id: 'basics', title: 'Riding', note: 'Left stick. Steering follows the camera: push the way you want to go.', tricks: [
      { name: 'Cut', how: 'Push sideways to edge. A small push is a light edge.', dials: [{ stick: 'L', path: ['c', 90], zones: [[60, 120]] }] },
      { name: 'Lean against the rope', how: 'While cutting, roll the thumb back toward 4 or 8 o\'clock. The rider leans harder away from the rope and the line loads up. Roll it forward to ease off.', dials: [{ stick: 'L', path: [90, 125], zones: [[100, 150]] }] },
      { name: 'Ollie', how: 'Hold the right thumb (or Space, or A) to crouch, let go to pop. It goes higher off a loaded edge.', dials: [{ stick: 'R', press: 'POP' }] },
      { name: 'Tail press or manual', how: 'Stick straight back with no edge held. The longer the hold, the further the rider pokes out over the tail.', dials: [{ stick: 'L', hold: 180, zones: [[180 - H, 180 + H]] }] },
      { name: 'Nose press', how: 'Stick straight up. On a rail or box any time; on the water only once the board is buttered round. Cable boards only do this easily, boat boards have fins.', dials: [{ stick: 'L', hold: 0, zones: [[-H, H]] }] },
    ] },
    { id: 'inverts', title: 'Flips and rolls', note: 'Left stick, thrown as you let go of the pop. Throw the stick straight at the zone from wherever it is: it does not have to be rolled there. The edge you cut in on and where the stick ends pick the trick. A flick counts. Holding the stick to the landing over-rotates.', tricks: [
      { name: 'Tantrum', edge: 'Heelside or no edge', how: 'Come off the heel edge just before the lip and push back. The rider squares up to the wake and the edge catching on the lip kicks the backflip. The zone is the bottom of the stick, wider on the side you cut in on. Off a toeside edge a push back is never a tantrum: it is the toeside backroll.', dials: [{ stick: 'L', path: ['c', 180], zones: [[180 - TANT_OFF, 180 + TANT_OFF]] }] },
      { name: 'Backroll', edge: 'Heelside', how: 'Cut in on the heels, then throw the stick back and across to the far side as you pop, 7 or 8 o\'clock riding goofy, 4 or 5 regular. Thrown to the bottom it is a tantrum.', dials: [{ stick: 'L', path: ['c', 130], zones: zBackHeel }] },
      { name: 'Toeside backroll', edge: 'Toeside', how: 'Cut in on the toes and throw back as you pop: straight back or back to either side. Any throw back off the toes is this roll.', dials: [{ stick: 'L', path: ['c', 180], zones: zBackToe }] },
      { name: 'Front roll', edge: 'Heelside', how: 'Cut in on the heels and throw the stick straight up to 12 as you pop. He rolls forward over his toes.', dials: [{ stick: 'L', path: ['c', 0], zones: [[-H, H]] }] },
      { name: 'Front flip', edge: 'Heelside', how: 'Cut in hard on the heels, then throw the stick up and to one side. End over end over the nose.', dials: [{ stick: 'L', path: ['c', 315], zones: zFwdSide }] },
      { name: 'Toeside front roll', edge: 'Toeside', how: 'Cut in on the toes and throw the stick up to 12, or up and toward the heels.', dials: [{ stick: 'L', path: ['c', 0], zones: [[360 - W, 360 + H]] }] },
      { name: 'Scarecrow', edge: 'Toeside', how: 'Cut in on the toes, then throw the stick up and toward the toes. The rider looks under the lead shoulder, rolls forward and lands switch.', dials: [{ stick: 'L', path: ['c', 45], zones: [[H, W]] }] },
      { name: 'Raley', edge: 'Loaded line', how: 'No throw. Lean back against the rope through the whole cut and keep the stick back as you pop: the rider lays out. Ease the stick forward to bring the board back under.', dials: [{ stick: 'L', hold: 240, zones: [[180 + TANT_FAR, 180 + W]] }] },
    ] },
    { id: 'spins', title: 'Spins', note: 'Left stick in the air. Let the stick come back to the middle after take-off, then push sideways and hold. A light push is a slow spin. Let go to stop. Handle passes happen by themselves.', tricks: [
      { name: 'Frontside 180, 360, 540', how: 'Push toward the heels and hold. The chest turns to face the way you are going first.', dials: [{ stick: 'L', path: ['c', 270], zones: [[240, 300]] }] },
      { name: 'Backside 180, 360, 540', how: 'Push toward the toes and hold. The back turns to the way you are going first. A slow one comes round late and compact.', dials: [{ stick: 'L', path: ['c', 90], zones: [[60, 120]] }] },
      { name: 'Rewind', how: 'Spin at least a half one way, then push the stick the other way and bring it back at least a half in the same air. Named by the first spin: Frontside 180 rewind.', dials: [{ stick: 'L', path: ['c', 270], zones: [[240, 300]] }, { stick: 'L', path: ['c', 90], zones: [[60, 120]] }] },
      { name: 'Blind landing', how: 'Any spin thrown backside that ends a half turn round (180, 540): he lands with his back to the wake, the handle behind his back in the rear hand and the lead hand off. Thrown frontside the same half turn is a revert, handle in front. A hard toe edge straight from a blind landing holds it wrapped.', dials: [{ stick: 'L', path: ['c', 90], zones: [[60, 120]] }] },
      { name: 'Wrap (hard toeside cut)', how: 'On a hard toeside cut with your back to the rope, let the edge off for a moment (under half a second) and set it again: the hold switches between tucked at the lead hip and wrapped behind the back. The stick has to come back to the middle for the let-off to count. The wrap lasts for that cut: let the edge go for longer, change edge or leave the water and the next toe cut starts tucked. Holding the pop while wrapped keeps the wrap through the next cut.', dials: [] },
      { name: 'Surface 180 and butters', how: 'On the water the spin is Q and E on the keys or the bumpers on a controller. The phone has no control for this yet.', dials: [] },
    ] },
    { id: 'mobes', title: 'Flip plus spin', note: 'Throw the flip, bring the stick back to the middle, then add the spin in the air.', table: [
      ['Backroll', 'Roll to revert', 'Roll to blind', 'Mobius', 'KGB'],
      ['Toeside backroll', 'Toeside roll to revert', 'Toeside backroll to blind', 'Pete Rose', 'Blind Pete'],
      ['Tantrum', 'Tantrum to revert', 'Tantrum to blind', 'Tantrum frontside 360', 'Moby Dick'],
      ['Toeside front roll', 'Scarecrow', 'Tootsie roll', 'Crow mobe', 'Dum dum'],
      ['Front flip', '', '', 'Slim chance', 'Special K'],
      ['Raley', 'Krypt', 'Blind judge', '313', ''],
    ] },
    { id: 'grabs', title: 'Grabs', note: 'Right stick, in the air. Let go of the pop first, then push a direction and hold it. Top half is the front hand, bottom half the rear hand. On the phone, tap beside the POP button. No crouch: the leg under that hand pulls its end of the board up to the hand and the other leg pokes its end out.', tricks: [
      { name: 'Nose grab', how: 'Straight up.', dials: [{ stick: 'R', path: ['c', 0], zones: [[-GRAB_END, GRAB_END]] }] },
      { name: 'Mute', how: 'Top half, toward the toes. Front hand.', dials: [{ stick: 'R', path: ['c', 60], zones: [[GRAB_END, 90]] }] },
      { name: 'Melon', how: 'Top half, toward the heels. Front hand.', dials: [{ stick: 'R', path: ['c', 300], zones: [[270, 360 - GRAB_END]] }] },
      { name: 'Indy', how: 'Bottom half, toward the toes. Rear hand.', dials: [{ stick: 'R', path: ['c', 125], zones: [[90, 180 - GRAB_END]] }] },
      { name: 'Stalefish', how: 'Bottom half, toward the heels. Rear hand.', dials: [{ stick: 'R', path: ['c', 235], zones: [[180 + GRAB_END, 270]] }] },
      { name: 'Tail grab', how: 'Straight down.', dials: [{ stick: 'R', path: ['c', 180], zones: [[180 - GRAB_END, 180 + GRAB_END]] }] },
    ] },
    { id: 'rails', title: 'Rails and boxes', note: 'Cable park. Left stick. Land with the line tight; the slide you get comes from how the board lands.', tricks: [
      { name: '50-50', how: 'Ollie on straight and ride it. No stick needed.', dials: [{ stick: 'R', press: 'POP' }] },
      { name: 'Nose press', how: 'On a rail, stick up presses the foot that leads the way you are going, riding regular or switch. Further up is a deeper press.', dials: [{ stick: 'L', hold: 0, zones: [[-H, H]] }] },
      { name: 'Tail press', how: 'On a rail, stick back presses your back foot, riding regular or switch. Further back is a deeper press.', dials: [{ stick: 'L', hold: 180, zones: [[180 - H, 180 + H]] }] },
      { name: 'Boardslide', how: 'Ollie at the rail, then a light sideways push in the air. A slow spin settles and holds at 90. Cutting in at about 45 degrees and jumping at it spanks the edge into a boardslide or lipslide.', dials: [{ stick: 'L', path: ['c', 90], zones: [[60, 120]], light: true }] },
      { name: 'Nose slide and tail slide', how: 'In a boardslide, stick up moves his weight onto the foot that led as he came on and stick back onto the other. Land nose or tail first and the rider leans into the press by himself.', dials: [{ stick: 'L', hold: 0, zones: [[-H, H]] }, { stick: 'L', hold: 180, zones: [[180 - H, 180 + H]] }] },
      { name: 'Spin on the rail', how: 'In a 50-50 or a boardslide, push the stick left or right and he pulls a spin off the handle. It needs a tight line: a slack line gives nothing. A light push turns slowly. Let go and the board settles on the quarter turn it is heading for. Bring the stick back to the middle between a spin and a press.', dials: [{ stick: 'L', hold: 90, zones: [[60, 120]] }, { stick: 'L', hold: 270, zones: [[240, 300]] }] },
      { name: 'Spin on, 270 out', how: 'A spin brought onto the rail carries on and fades slowly. To start or stop one on the rail, push sideways off a tight line.', dials: [] },
    ] },
  ];

  // ---- drawing ------------------------------------------------------------------------------------------
  const R = 40, C = 50;
  const pt = (a, r) => { const t = a * Math.PI / 180; return [C + r * Math.sin(t), C - r * Math.cos(t)]; };
  const f = n => n.toFixed(1);
  function wedge(a0, a1) {
    const ri = R * THROW_AT * 0.9, [x0, y0] = pt(a0, R), [x1, y1] = pt(a1, R), [x2, y2] = pt(a1, ri), [x3, y3] = pt(a0, ri), big = a1 - a0 > 180 ? 1 : 0;
    return `<path class="zone" d="M${f(x0)} ${f(y0)}A${R} ${R} 0 ${big} 1 ${f(x1)} ${f(y1)}L${f(x2)} ${f(y2)}A${f(ri)} ${f(ri)} 0 ${big} 0 ${f(x3)} ${f(y3)}Z"/>`;
  }
  function dial(d, flip) {
    const m = a => flip ? -a : a, tag = d.stick === 'R' ? 'Right stick' : 'Left stick';
    if (d.press) return `<figure class="dial"><svg viewBox="0 0 100 100" role="img" aria-label="${tag}: hold, then let go"><circle class="btn" cx="50" cy="50" r="30"/><text class="btnt" x="50" y="56" text-anchor="middle">${d.press}</text></svg><figcaption>Hold, let go</figcaption></figure>`;
    let s = '';
    for (const z of d.zones || []) { const a = m(z[0]), b = m(z[1]); s += wedge(Math.min(a, b), Math.max(a, b)); }
    s += `<circle class="ring" cx="50" cy="50" r="${R}"/>`;
    for (const h of [0, 90, 180, 270]) { const [x0, y0] = pt(h, R - 4), [x1, y1] = pt(h, R); s += `<line class="tick" x1="${f(x0)}" y1="${f(y0)}" x2="${f(x1)}" y2="${f(y1)}"/>`; }
    for (const [h, n] of [[0, '12'], [90, '3'], [180, '6'], [270, '9']]) { const [x, y] = pt(h, R + 7); s += `<text class="hr" x="${f(x)}" y="${f(y + 3)}" text-anchor="middle">${n}</text>`; }
    const rr = R * (d.light ? 0.5 : 0.78);
    let end = null, words = '';
    if (d.path) {
      const pts = []; let from = null;
      for (let i = 0; i < d.path.length; i++) {
        const v = d.path[i];
        if (v === 'c') { pts.push([C, C]); continue; }
        const a = m(v), prev = d.path[i - 1];
        if (typeof prev === 'number') { const a0 = m(prev); for (let k = 1; k <= 16; k++) pts.push(pt(a0 + (a - a0) * k / 16, rr)); }
        else pts.push(pt(a, rr));
        if (from === null && d.path[0] !== 'c') from = a;
      }
      const [sx, sy] = pts[0], n = pts.length, [ex, ey] = pts[n - 1], [px, py] = pts[n - 2], ang = Math.atan2(ey - py, ex - px), ah = 7;
      s += `<polyline class="path" points="${pts.map(p => f(p[0]) + ',' + f(p[1])).join(' ')}"/>`;
      s += `<path class="head" d="M${f(ex + 2 * Math.cos(ang))} ${f(ey + 2 * Math.sin(ang))}L${f(ex - ah * Math.cos(ang - 0.5))} ${f(ey - ah * Math.sin(ang - 0.5))}L${f(ex - ah * Math.cos(ang + 0.5))} ${f(ey - ah * Math.sin(ang + 0.5))}Z"/>`;
      s += `<circle class="start" cx="${f(sx)}" cy="${f(sy)}" r="4.5"/>`;
      end = m(d.path[d.path.length - 1]);
      words = d.path[0] === 'c' ? `middle to ${clock(end)}` : `${clock(m(d.path[0]))} to ${clock(end)}`;
    } else if (d.hold !== undefined) {
      const [x, y] = pt(m(d.hold), rr); s += `<circle class="holdr" cx="${f(x)}" cy="${f(y)}" r="9"/><circle class="knob" cx="${f(x)}" cy="${f(y)}" r="5"/>`;
      words = `hold at ${clock(m(d.hold))}`;
    }
    return `<figure class="dial"><svg viewBox="0 0 100 100" role="img" aria-label="${tag}: ${words}">${s}</svg><figcaption>${tag === 'Right stick' ? 'Right' : 'Left'}: ${words}</figcaption></figure>`;
  }
  function clock(a) {
    a = ((a % 360) + 360) % 360; const h = Math.round(a / 15) / 2 || 12, w = Math.floor(h) || 12;
    return h % 1 ? `${w}:30` : `${w}`;
  }

  let stance = 'regular', filter = 'all';
  try { const s = localStorage.getItem('cable-stance'); if (s === 'goofy') stance = 'goofy'; } catch (e) {}

  function html() {
    const flip = stance === 'goofy', toes = flip ? 'left (9)' : 'right (3)', heels = flip ? 'right (3)' : 'left (9)';
    let s = `<div class="tl">
<p class="lede">The stick is drawn as a clock. The line is the way the stick is thrown and the yellow zone is where it has to end. A throw goes straight there from wherever the thumb is; nothing has to be rolled. This is what the engine reads today, on both cable and boat.</p>
<div class="ctl"><span class="seg" role="group" aria-label="Stance"><button data-stance="regular" aria-pressed="${!flip}">Regular</button><button data-stance="goofy" aria-pressed="${flip}">Goofy</button></span>
<span class="sides">Riding forward: toes are ${toes}, heels are ${heels}. Riding switch they swap.</span></div>
<div class="chips" role="group" aria-label="Show">${[['all', 'All']].concat(GROUPS.map(g => [g.id, g.title])).map(c => `<button data-filter="${c[0]}" aria-pressed="${filter === c[0]}">${c[1]}</button>`).join('')}</div>`;
    for (const g of GROUPS) {
      if (filter !== 'all' && filter !== g.id) continue;
      s += `<section><h3>${g.title}</h3><p class="note">${g.note}</p>`;
      if (g.table) {
        s += `<div class="scroll"><table><thead><tr><th>Thrown as</th><th>Frontside 180</th><th>Backside 180</th><th>Frontside 360</th><th>Backside 360</th></tr></thead><tbody>${g.table.map(r => `<tr>${r.map((c, i) => i ? `<td>${c || '<span class="no">spelled out</span>'}</td>` : `<th>${c}</th>`).join('')}</tr>`).join('')}</tbody></table></div>`;
      } else {
        s += `<div class="cards">${g.tricks.map(t => `<article class="card"><div class="dials">${t.dials.map(d => dial(d, flip)).join('')}</div><div class="txt"><h4>${t.name}</h4>${t.edge ? `<span class="edge">${t.edge}</span>` : ''}<p>${t.how}</p></div></article>`).join('')}</div>`;
      }
      s += `</section>`;
    }
    return s + `<p class="foot">Keys: A and D edge, W and S are stick up and back, Space is the pop, I J K L are the grab stick, Q and E spin. Trick names come from the engine's own table; a few (Slim chance, Special K, Blind Pete, Dum dum) are not confirmed against a source yet.</p></div>`;
  }
  function mount(el) {
    const draw = () => { el.innerHTML = html(); };
    el.addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.stance) { stance = b.dataset.stance; draw(); } else if (b.dataset.filter) { filter = b.dataset.filter; draw(); }
    });
    draw();
  }

  const css = `
.tl{max-width:1100px;margin:0 auto;display:grid;gap:14px}
.tl .lede{margin:0;color:var(--dim);max-width:68ch}
.tl .ctl{display:flex;gap:10px 16px;flex-wrap:wrap;align-items:center}
.tl .sides{color:var(--dim);font-size:15px}
.tl .chips{display:flex;gap:8px;flex-wrap:wrap}
.tl .chips button{border-radius:20px;min-height:36px;font-size:16px}
.tl section{display:grid;gap:8px;margin-top:6px}
.tl h3{font:700 26px/1.1 var(--display);margin:0;color:var(--rope);text-wrap:balance}
.tl .note{margin:0;color:var(--dim);max-width:72ch;font-size:15px}
.tl .cards{display:grid;gap:10px;grid-template-columns:repeat(auto-fill,minmax(290px,1fr))}
.tl .card{display:flex;gap:12px;align-items:flex-start;background:var(--panel);border:1px solid var(--line);border-radius:8px;padding:12px}
.tl .dials{display:flex;gap:6px;flex:none}
.tl .dial{margin:0;width:96px}
.tl .dials:empty{display:none}
.tl .dial svg{display:block;width:96px;height:96px;overflow:visible}
.tl figcaption{font-size:12px;line-height:1.25;color:var(--dim);text-align:center;margin-top:2px}
.tl h4{font:700 21px/1.1 var(--display);margin:0}
.tl .txt{display:grid;gap:4px;justify-items:start}
.tl .txt p{margin:0;font-size:14px;line-height:1.4;color:var(--dim)}
.tl .edge{font:600 11px/1 var(--body);letter-spacing:.07em;text-transform:uppercase;color:var(--bg);background:var(--dim);border-radius:3px;padding:3px 6px}
.tl .ring{fill:rgba(255,255,255,.03);stroke:var(--dim);stroke-width:1.2}
.tl .tick{stroke:var(--dim);stroke-width:1.2}
.tl .hr{font:600 8px var(--body);fill:var(--dim)}
.tl .zone{fill:var(--rope);opacity:.45}
.tl .path{fill:none;stroke:var(--ink);stroke-width:2.6;stroke-linecap:round;stroke-linejoin:round}
.tl .head{fill:var(--ink)}
.tl .start{fill:var(--panel);stroke:var(--ink);stroke-width:2}
.tl .knob{fill:var(--ink)}.tl .holdr{fill:none;stroke:var(--ink);stroke-width:1.4;stroke-dasharray:3 2.5}
.tl .btn{fill:none;stroke:var(--rope);stroke-width:2}.tl .btnt{font:700 17px var(--display);fill:var(--rope);letter-spacing:.04em}
.tl .scroll{overflow-x:auto}
.tl table{border-collapse:collapse;width:100%;font-size:15px;min-width:560px}
.tl th,.tl td{text-align:left;padding:7px 12px 7px 0;border-top:1px solid var(--line);vertical-align:top}
.tl thead th{color:var(--dim);font:600 15px var(--display);border-top:0}
.tl tbody th{font:700 17px var(--display)}
.tl .no{color:var(--dim);font-size:13px}
.tl .foot{color:var(--dim);font-size:14px;max-width:80ch;margin:8px 0 0}
@media(max-width:380px){.tl .card{flex-direction:column}}
`;
  return { mount, css, GROUPS };
})();
