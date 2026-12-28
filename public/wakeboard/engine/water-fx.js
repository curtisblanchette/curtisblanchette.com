/* Water trail and spray, shared by the cable and boat pages (like rider-view.js: one file, the SAME in both folders).
 * Cut out of the cable page's game.js so the board leaves the same trail and throws the same spray in both modes.
 *
 *   const fx = WaterFX.create({ ctx, cam, proj, levelAt });
 *   fx.step(state, dt)      once a frame: lays the trail, throws spray off the board, moves the drops
 *   fx.burst(x, y, wl, vx, vy, b)   a splash, b 0..1 (a slam)
 *   fx.draw(time)           trail on the water, then the drops
 *   fx.reset()
 *
 * cam: { x, y, z, f, fx, fy, fz } (position, focal length in pixels, forward). proj(x, y, z) gives [sx, sy, depth] or null.
 * levelAt(x, y), optional: the water's height there now. Given (a boat's moving wake) the trail is drawn on it and the
 * drops die on it; left out (cable) the trail keeps the level it was laid at, which is what a raised pool needs. */
(function (root) {
  function create(o) {
    const ctx = o.ctx, cam = o.cam, proj = o.proj, levelAt = o.levelAt || null;
    let trail = [], drops = [];
    const TRAIL_LIFE = 5, MAX_SPRAY = 420, MAX_ALL = 800;
    // A line that passes behind the camera is cut at the near plane instead of being dropped.
    const line = (a, b, width, color) => {
      const da = (a[0] - cam.x) * cam.fx + (a[1] - cam.y) * cam.fy + (a[2] - cam.z) * cam.fz;
      const db = (b[0] - cam.x) * cam.fx + (b[1] - cam.y) * cam.fy + (b[2] - cam.z) * cam.fz;
      if (da < 0.31 && db < 0.31) return;
      if (da < 0.31) { const t = (0.31 - da) / (db - da); a = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; }
      else if (db < 0.31) { const t = (0.31 - db) / (da - db); b = [b[0] + (a[0] - b[0]) * t, b[1] + (a[1] - b[1]) * t, b[2] + (a[2] - b[2]) * t]; }
      let p = proj(a[0], a[1], a[2]); if (!p) return;
      const x0 = p[0], y0 = p[1], d0 = p[2];
      p = proj(b[0], b[1], b[2]); if (!p) return;
      ctx.lineWidth = Math.max(1, width * cam.f / ((d0 + p[2]) / 2)); ctx.lineCap = 'round';
      ctx.strokeStyle = color; ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(p[0], p[1]); ctx.stroke();
    };
    function reset() { trail = []; drops = []; }
    function step(s, dt) {
      const wl = s.wl || 0, wet = s.zb < wl;                 // wl: the water level under the board (a pool, a wake)
      const last = trail[trail.length - 1];
      if (wet) trail.push({ x: s.x, y: s.y, z: wl, t: s.time, w: Math.min(1, s.drag / 600), gap: !last || last.air || (!levelAt && last.z !== wl) });
      else if (last && !last.air) trail.push({ x: s.x, y: s.y, t: s.time, w: 0, air: true, gap: true });
      while (trail.length && s.time - trail[0].t > TRAIL_LIFE) trail.shift();
      const n = wet ? Math.min(14, s.drag / 55 * dt * 60 * (0.4 + Math.random())) : 0, out = -Math.sign(s.edge) * Math.sin(Math.abs(s.edge));
      const ox = -Math.sin(s.yaw), oy = Math.cos(s.yaw);     // the board's right, so spray leaves the low edge whichever way it heads
      for (let i = 0; i < n && drops.length < MAX_SPRAY; i++) drops.push({ x: s.x - 0.4 + Math.random() * 0.8, y: s.y + (Math.random() - 0.5) * 0.3, z: wl + 0.02,
        vx: s.vx * (0.25 + Math.random() * 0.25) + ox * out * (2 + Math.random() * 5), vy: s.vy * 0.3 + oy * out * (2 + Math.random() * 5) + (Math.random() - 0.5) * 1.5, vz: 1 + Math.random() * 3 * Math.min(2, s.drag / 300), life: 0.5 + Math.random() * 0.5, r: 0.05 + Math.random() * 0.07 });
      // Drips off a board that is on plastic.
      if (s.contactN > 0 && drops.length < MAX_SPRAY && Math.random() < dt * 60 * 0.5) drops.push({ x: s.x + (Math.random() - 0.5) * 0.9, y: s.y + (Math.random() - 0.5) * 0.3, z: s.zb,
        vx: s.vx * 0.55, vy: s.vy * 0.55 + (Math.random() - 0.5) * 1.5, vz: 0.3 + Math.random(), life: 0.35 + Math.random() * 0.3, r: 0.035 + Math.random() * 0.03 });
      for (const d of drops) { d.vz -= 9.81 * dt; d.x += d.vx * dt; d.y += d.vy * dt; d.z += d.vz * dt; d.life -= dt; }
      drops = drops.filter(d => d.life > 0 && d.z > (levelAt ? levelAt(d.x, d.y) : 0) - 0.05);
    }
    function burst(x, y, wl, vx, vy, b) {
      const n = Math.round(50 + 200 * b);
      for (let i = 0; i < n && drops.length < MAX_ALL; i++) { const a = Math.random() * 6.283, sp = (1 + Math.random() * 4) * (0.5 + b);
        drops.push({ x: x + Math.cos(a) * 0.3, y: y + Math.sin(a) * 0.3, z: wl + 0.02, vx: vx * 0.5 + Math.cos(a) * sp, vy: vy * 0.5 + Math.sin(a) * sp, vz: (2 + Math.random() * 6) * (0.4 + b), life: 0.6 + Math.random() * 0.7, r: 0.05 + Math.random() * 0.1 }); }
    }
    function draw(time) {
      for (let i = 1; i < trail.length; i++) {
        const a = trail[i - 1], b = trail[i]; if (b.gap) continue;
        const age = (time - b.t) / TRAIL_LIFE; if (age > 1) continue;
        const za = levelAt ? levelAt(a.x, a.y) : a.z || 0, zb = levelAt ? levelAt(b.x, b.y) : b.z || 0;
        line([a.x, a.y, za + 0.01], [b.x, b.y, zb + 0.01], 0.06 + b.w * 0.3, 'rgba(255,255,255,' + (0.55 * (1 - age)).toFixed(3) + ')');
      }
      ctx.fillStyle = 'rgba(255,255,255,.8)';
      for (const d of drops) { const p = proj(d.x, d.y, d.z); if (p) { const r = Math.max(1, d.r * cam.f / p[2]); ctx.globalAlpha = Math.min(1, d.life * 2.5); ctx.fillRect(p[0] - r / 2, p[1] - r / 2, r, r); } }
      ctx.globalAlpha = 1;
    }
    return { step, burst, draw, reset, get drops() { return drops.length; }, get trail() { return trail.length; } };
  }
  root.WaterFX = { create };
})(typeof window !== 'undefined' ? window : globalThis);
