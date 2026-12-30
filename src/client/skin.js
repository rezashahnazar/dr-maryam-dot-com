/* Skin atlas: a schematic cross-section, drawn in code, showing where each treatment works.
   World is 1520 x 1150 units. The surface sits at y=270; dermis to 650, fat to 866, muscle to 1014. */
export const SkinAtlas = (() => {
  const X0 = -260, X1 = 1260, Y1 = 1150, YS = 270, DZ = 650, TAU = Math.PI * 2, DUR = 7.4;
  const clamp = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
  const ease = (a, b, t) => { const k = clamp((t - a) / (b - a)); return k * k * (3 - 2 * k); };
  const lerp = (a, b, k) => a + (b - a) * k;
  const g = (d, w) => Math.exp(-(d * d) / (w * w));
  const rand = seed => () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const surf = x => YS + 4.5 * Math.sin(x / 41) + 2.6 * Math.sin(x / 14.3 + 1.7) + 1.3 * Math.sin(x / 7.1);
  const dej = x => surf(x) + 46 + 22 * Math.pow(0.5 + 0.5 * Math.sin(x / 12.5 + 1.8 * Math.sin(x / 61)), 1.7);

  /* ---------- the still tissue, painted once ---------- */
  function paintTissue(k) {
    const w = Math.round((X1 - X0) * k), h = Math.round(Y1 * k);
    // In a worker there is no document, and a canvas of its own kind.
    const cv = typeof document === 'undefined' ? new OffscreenCanvas(w, h) : Object.assign(document.createElement('canvas'), { width: w, height: h });
    const c = cv.getContext('2d');
    c.setTransform(k, 0, 0, k, -X0 * k, 0);
    c.lineCap = 'round';
    const r = rand(11), R = (a, b) => a + r() * (b - a);
    const band = (top, bottom, fill) => {
      c.beginPath();
      c.moveTo(X0, top(X0));
      for (let x = X0; x <= X1; x += 3) c.lineTo(x, top(x));
      for (let x = X1; x >= X0; x -= 3) c.lineTo(x, bottom(x));
      c.closePath(); c.fillStyle = fill; c.fill();
    };
        const oval = (x, y, rx, ry, rot, fill, stroke, lw) => {
      c.beginPath(); c.ellipse(x, y, rx, ry, rot, 0, TAU);
      if (fill) { c.fillStyle = fill; c.fill(); }
      if (stroke) { c.strokeStyle = stroke; c.lineWidth = lw; c.stroke(); }
    };
    const line = (fn, from, to, w, style, step = 4) => {
      c.beginPath(); c.moveTo(from, fn(from));
      for (let x = from + step; x <= to; x += step) c.lineTo(x, fn(x));
      c.lineWidth = w; c.strokeStyle = style; c.stroke();
    };
    const fatTop = x => 652 + 9 * Math.sin(x / 57), fatEnd = x => 868 + 6 * Math.sin(x / 83);

    /* dermis */
    band(dej, fatTop, '#e9c6c3');
    for (let i = 0; i < 1700; i++) {
      const x = R(X0, X1), y = dej(x) + R(4, 82), a = R(-1.1, 1.1), L = R(8, 19);
      c.beginPath(); c.moveTo(x, y);
      c.quadraticCurveTo(x + Math.cos(a) * L * 0.5 + R(-4, 4), y + Math.sin(a) * L * 0.5 + R(-4, 4), x + Math.cos(a) * L, y + Math.sin(a) * L);
      c.strokeStyle = `rgba(146,54,80,${R(0.14, 0.34)})`; c.lineWidth = R(0.8, 1.5); c.stroke();
    }
    for (let i = 0; i < 330; i++) {
      const x = R(X0 - 80, X1), y = R(418, 640), L = R(70, 180), slope = R(-0.22, 0.22), amp = R(-18, 18), n = 3 + Math.floor(r() * 3);
      for (let j = 0; j < n; j++) {
        const o = (j - n / 2) * R(3, 4.6);
        const draw = (dy, style, w) => {
          c.beginPath(); c.moveTo(x, y + o + dy);
          c.bezierCurveTo(x + L * 0.33, y + o + amp + dy, x + L * 0.66, y + o - amp + dy, x + L, y + o + slope * L + dy);
          c.strokeStyle = style; c.lineWidth = w; c.stroke();
        };
        draw(0, `rgba(138,48,76,${R(0.11, 0.28)})`, R(1.1, 2.6));
        if (j % 2) draw(-1.8, 'rgba(255,238,233,.42)', 0.9);
      }
    }
    for (let i = 0; i < 260; i++) oval(R(X0, X1), R(372, 640), R(5, 8), R(1.3, 2.2), R(-0.45, 0.45), 'rgba(101,29,50,.48)');

    /* vessels */
    const tube = (fn, w, col) => { line(fn, X0, X1, w, col); line(x => fn(x) - w * 0.2, X0, X1, w * 0.24, 'rgba(255,214,210,.55)'); };
    for (let x0 = X0 + 90; x0 < X1; x0 += 230) {
      c.beginPath(); c.moveTo(x0, 625);
      c.bezierCurveTo(x0 + 34, 560, x0 - 30, 480, x0 + 8, 410);
      c.strokeStyle = 'rgba(146,48,76,.72)'; c.lineWidth = 4.2; c.stroke();
    }
    tube(x => 614 + 11 * Math.sin(x / 83 + 2), 10.5, '#ac6880');
    tube(x => 630 + 9 * Math.sin(x / 70), 8.5, '#8c2442');
    tube(x => 401 + 7 * Math.sin(x / 53 + 2), 4.6, '#b16f86');
    tube(x => 413 + 6 * Math.sin(x / 47), 3.8, '#99324f');
    for (let x = X0 + 20; x < X1; x += R(30, 46)) {
      const top = dej(x) + 11;
      c.beginPath(); c.moveTo(x - 7, 408);
      c.bezierCurveTo(x - 8, top - 14, x + 1, top - 2, x + 1, top);
      c.bezierCurveTo(x + 8, top + 4, x + 6, 380, x + 9, 405);
      c.strokeStyle = 'rgba(142,36,66,.55)'; c.lineWidth = 1.7; c.stroke();
    }

    /* fat */
    band(fatTop, fatEnd, '#f0dacf');
    for (let row = 0, y = 676; y < 862; y += 36, row++) {
      for (let x = X0 + (row % 2) * 21; x < X1; x += 42) {
        const px = x + R(-6, 6), py = y + R(-5, 5), rx = R(19, 24), ry = R(16, 21);
        oval(px, py, rx, ry, R(-0.4, 0.4), '#fbefe8', 'rgba(156,78,86,.34)', 1.3);
        const a = R(0, TAU);
        oval(px + Math.cos(a) * rx * 0.8, py + Math.sin(a) * ry * 0.8, 4, 2, a + Math.PI / 2, 'rgba(101,29,50,.52)');
      }
    }
    for (let x0 = X0 + 150; x0 < X1; x0 += R(220, 300)) {
      const lean = R(-70, 70);
      for (let j = 0; j < 6; j++) {
        c.beginPath(); c.moveTo(x0 + R(-8, 8), 650);
        c.bezierCurveTo(x0 + 30 + R(-10, 10), 720, x0 + lean - 30 + R(-10, 10), 800, x0 + lean + R(-8, 8), 870);
        c.strokeStyle = j ? 'rgba(148,64,88,.24)' : 'rgba(216,170,166,.6)'; c.lineWidth = j ? 1.3 : 12; c.stroke();
      }
    }

    /* fascia and muscle */
    line(fatEnd, X0, X1, 5, 'rgba(140,52,76,.5)');
    line(x => fatEnd(x) + 7, X0, X1, 3.2, 'rgba(255,236,230,.85)');
    const musTop = x => fatEnd(x) + 9, musEnd = x => 1016 + 8 * Math.sin(x / 97);
    band(musTop, musEnd, '#963b54');
    for (let row = 0, y = 888; y < 1010; y += 20.5, row++) {
      let x = X0 - R(0, 200);
      while (x < X1) {
        const L = R(190, 420), yy = y + 6 * Math.sin((x + L / 2) / 83), sag = R(-6, 6), dy = R(-3, 3);
        const path = o => { c.beginPath(); c.moveTo(x, yy + o); c.quadraticCurveTo(x + L / 2, yy + sag + o, x + L, yy + dy + o); c.stroke(); };
        c.strokeStyle = row % 2 ? '#a84a62' : '#94374f'; c.lineWidth = 16.5; path(0);
        c.strokeStyle = 'rgba(255,218,210,.24)'; c.lineWidth = 2.6; path(-4.6);
        x += L + R(9, 18);
      }
    }
    for (let x = X0; x < X1; x += 8.5) {
      c.beginPath(); c.moveTo(x, musTop(x) + 4); c.lineTo(x + 2.5, musEnd(x) - 4);
      c.strokeStyle = 'rgba(255,226,220,.12)'; c.lineWidth = 2.3; c.stroke();
    }
    for (let i = 0; i < 150; i++) oval(R(X0, X1), R(888, 1004), R(6, 9), 2.3, R(-0.08, 0.08), 'rgba(46,6,18,.46)');
    band(musEnd, () => Y1, '#ecd2cb');

    /* epidermis */
    band(surf, dej, '#bf7486');
    for (let x = X0; x < X1; x += 11.4) {
      const top = surf(x) + 13, bot = dej(x) - 12;
      for (let y = top; y < bot; y += 10.4) {
        const d = (y - top) / Math.max(1, bot - top), px = x + R(-3, 3), py = y + R(-2, 2);
        oval(px, py, R(5.1, 6.4), lerp(2.7, 4.9, d), R(-0.2, 0.2), `rgba(244,212,212,${R(0.34, 0.6)})`, 'rgba(126,42,68,.28)', 0.8);
        oval(px, py, 1.9, lerp(1.1, 1.9, d), 0, 'rgba(101,29,50,.6)');
      }
    }
    for (let x = X0; x < X1; x += 8.3) oval(x, dej(x) - 6.5, 3, 6.1, Math.atan2(dej(x + 3) - dej(x - 3), 6) * 0.6, 'rgba(94,20,44,.8)');
    for (let i = 0; i < 820; i++) {
      const x = R(X0, X1), y = surf(x) + R(1.5, 10), L = R(9, 22);
      c.beginPath(); c.moveTo(x, y); c.lineTo(x + L, surf(x + L) + y - surf(x) + R(-2, 2));
      c.strokeStyle = r() < 0.55 ? 'rgba(255,232,228,.66)' : 'rgba(116,36,58,.55)'; c.lineWidth = 1.5; c.stroke();
    }
    line(surf, X0, X1, 2.3, '#76253e', 2);
    line(dej, X0, X1, 1.4, 'rgba(101,29,50,.5)', 2);

    /* sweat glands */
    for (const x of [96, 1072]) {
      const duct = (w, col) => {
        c.beginPath(); c.moveTo(x, 610);
        for (let y = 610; y > 345; y -= 5) c.lineTo(x + 7 * Math.sin(y / 27), y);
        for (let y = 345; y > surf(x); y -= 2) c.lineTo(x + 5 * Math.sin(y / 5.6), y);
        c.strokeStyle = col; c.lineWidth = w; c.stroke();
      };
      const coil = (w, col) => {
        c.beginPath();
        for (let a = 0; a < TAU * 5.2; a += 0.18) {
          const px = x + Math.cos(a) * 21 + (a / (TAU * 5.2) - 0.5) * 34, py = 630 + Math.sin(a) * 13 + Math.sin(a * 0.37) * 12;
          a ? c.lineTo(px, py) : c.moveTo(px, py);
        }
        c.strokeStyle = col; c.lineWidth = w; c.stroke();
      };
      coil(8.5, '#ad5f74'); coil(3, '#f1d4d0'); duct(6.2, '#ad5f74'); duct(2.2, '#f1d4d0');
    }

    /* grain */
    for (let i = 0; i < 16000; i++) {
      const x = R(X0, X1), y = R(surf(x) + 3, 1014);
      c.fillStyle = r() < 0.5 ? 'rgba(101,29,50,.09)' : 'rgba(255,255,255,.16)';
      c.fillRect(x, y, 1.3, 1.3);
    }
    return cv;
  }

  /* ---------- moving parts ---------- */
  const rrect = (c, x, y, w, h, r) => {
    c.beginPath(); c.moveTo(x + r, y);
    c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r);
    c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath();
  };
  const dot = (c, x, y, r, fill) => { c.beginPath(); c.arc(x, y, Math.max(0, r), 0, TAU); c.fillStyle = fill; c.fill(); };
  function halo(c, x, y, r, rgb, a) {
    if (a <= 0 || r <= 0) return;
    dot(c, x, y, r * 0.72, `rgba(${rgb},${a * 0.42})`);
  }
  function drop(c, x, y, r, a = 1) {
    if (a <= 0 || r <= 0.3) return;
    c.save(); c.globalAlpha *= a;
    dot(c, x, y, r, '#ffeadb');
    c.strokeStyle = 'rgba(101,29,50,.75)'; c.lineWidth = 1.3; c.stroke();
    c.restore();
  }
  function needle(c, tx, ty, ang, a = 1, blunt = false, len = 210) {
    if (a <= 0) return;
    c.save(); c.globalAlpha *= a; c.translate(tx, ty); c.rotate(ang);
    c.fillStyle = '#cbbabe'; c.beginPath();
    if (blunt) { c.moveTo(-len, -3.8); c.lineTo(-4, -3.8); c.arc(-4, 0, 3.8, -Math.PI / 2, Math.PI / 2); c.lineTo(-len, 3.8); }
    else { c.moveTo(0, 0); c.lineTo(-20, -4.1); c.lineTo(-len, -4.1); c.lineTo(-len, 4.1); c.lineTo(-11, 4.1); }
    c.closePath(); c.fill(); c.strokeStyle = 'rgba(50,8,22,.4)'; c.lineWidth = 0.9; c.stroke();
    rrect(c, -len - 32, -10, 34, 20, 4); c.fillStyle = '#f6e8e3'; c.fill(); c.stroke();
    rrect(c, -len - 112, -15, 82, 30, 8); c.fillStyle = '#651d32'; c.fill();
    c.fillStyle = 'rgba(255,255,255,.26)'; c.fillRect(-len - 104, -10, 66, 4);
    c.restore();
  }
  /* a tool that travels along its own axis: k=0 is `from`, k=1 is the target */
  function travel(c, from, to, k, a, blunt) {
    const ang = Math.atan2(to[1] - from[1], to[0] - from[0]);
    const tip = [lerp(from[0], to[0], k), lerp(from[1], to[1], k)];
    needle(c, tip[0], tip[1], ang, a, blunt);
    return tip;
  }
  function bez(c, p, k, w, col) {
    if (k <= 0) return;
    const at = u => { const v = 1 - u; return [v * v * v * p[0] + 3 * v * v * u * p[2] + 3 * v * u * u * p[4] + u * u * u * p[6], v * v * v * p[1] + 3 * v * v * u * p[3] + 3 * v * u * u * p[5] + u * u * u * p[7]]; };
    c.beginPath(); c.moveTo(p[0], p[1]);
    for (let i = 1; i <= 22; i++) c.lineTo(...at((i / 22) * Math.min(1, k)));
    c.strokeStyle = col; c.lineWidth = w; c.lineCap = 'round'; c.stroke();
  }
  function follicle(c, f, Y) {
    const w = f.w, sx = f.x, sy = Y(sx, surf(sx) + 2), bx = sx - (f.depth - YS) * 0.2, by = Y(bx, f.depth);
    const path = () => { c.beginPath(); c.moveTo(sx, sy); c.bezierCurveTo(sx - 4, sy + (by - sy) * 0.3, bx + 14, by - (by - sy) * 0.34, bx, by); };
    c.lineCap = 'round';
    path(); c.strokeStyle = '#9c4a61'; c.lineWidth = 30 * w; c.stroke();
    path(); c.strokeStyle = '#d79ba4'; c.lineWidth = 19 * w; c.stroke();
    path(); c.strokeStyle = '#4a1224'; c.lineWidth = 7.5 * w; c.stroke();
    c.beginPath(); c.ellipse(bx - 1, by + 4 * w, 23 * w, 30 * w, 0.2, 0, TAU);
    c.fillStyle = '#86324d'; c.fill(); c.strokeStyle = '#651d32'; c.lineWidth = 2; c.stroke();
    c.beginPath(); c.ellipse(bx - 2, by + 17 * w, 9 * w, 15 * w, 0.2, 0, TAU); c.fillStyle = '#f0d0c8'; c.fill();
    /* sebaceous gland and the small muscle that lifts the hair */
    const gx = sx - 34 * w - 6, gy = Y(gx, surf(sx) + 118);
    c.beginPath(); c.moveTo(gx - 6, gy + 20); c.lineTo(gx - 82 * w, Y(gx - 82 * w, dej(gx - 82 * w) + 6));
    c.strokeStyle = 'rgba(152,62,86,.75)'; c.lineWidth = 6 * w; c.stroke();
    for (const [dx, dy, rr] of [[0, 0, 17], [-18, -9, 12], [-13, 15, 12], [6, 22, 10], [8, -17, 10]]) {
      c.beginPath(); c.arc(gx + dx * w, gy + dy * w, rr * w, 0, TAU);
      c.fillStyle = '#f7e0d2'; c.fill(); c.strokeStyle = 'rgba(128,52,66,.65)'; c.lineWidth = 1.4; c.stroke();
      dot(c, gx + dx * w, gy + dy * w, 2.3 * w, 'rgba(101,29,50,.6)');
    }
    /* the hair above the surface, tapering */
    const L = f.hair, n = 16;
    let px = sx, py = sy;
    for (let i = 1; i <= n; i++) {
      const u = i / n, x = sx + L * (0.16 * u + 0.34 * u * u), y = sy - L * (u - 0.2 * u * u);
      c.beginPath(); c.moveTo(px, py); c.lineTo(x, y);
      c.strokeStyle = '#3a0d1b'; c.lineWidth = Math.max(0.8, 8 * w * (1 - u * 0.82)); c.stroke();
      px = x; py = y;
    }
  }
  const FACE = [{ x: 822, depth: 548, w: 0.55, hair: 46 }];
  const SCALP = [372, 556, 740].map((x, i) => ({ x, depth: 742 - (i % 2) * 34, w: 1, hair: 190 - (i % 2) * 36 }));
  const scalp = (depth, w, hair) => SCALP.map((f, i) => ({ x: f.x, depth: lerp(470 + i * 8, f.depth, depth), w: lerp(0.46, f.w, w), hair: lerp(62, f.hair, hair) }));

  /* one stitch seen from the side: a loop through the skin, tied on top */
  function suture(c, x, half, depth, a) {
    const y = surf(x), col = `rgba(46,8,20,${a})`;
    c.beginPath(); c.moveTo(x, y - 9);
    c.bezierCurveTo(x - half * 0.8, y - 12, x - half, y + 6, x - half * 0.8, y + depth * 0.55);
    c.bezierCurveTo(x - half * 0.55, y + depth * 1.08, x + half * 0.55, y + depth * 1.08, x + half * 0.8, y + depth * 0.55);
    c.bezierCurveTo(x + half, y + 6, x + half * 0.8, y - 12, x, y - 9);
    c.strokeStyle = col; c.lineWidth = 2.6; c.stroke();
    dot(c, x, y - 10, 4.6, col);
    bez(c, [x, y - 10, x - 6, y - 22, x - 14, y - 26, x - 20, y - 24], 1, 2.2, col);
    bez(c, [x, y - 10, x + 5, y - 24, x + 10, y - 30, x + 18, y - 31], 1, 2.2, col);
  }

  /* random sets, fixed for the life of the page */
  const q = rand(5), Q = (a, b) => a + q() * (b - a);
  const inOval = (cx, cy, rx, ry) => { const a = Q(0, TAU), d = Math.sqrt(q()); return [cx + Math.cos(a) * rx * d, cy + Math.sin(a) * ry * d, q()]; };
  const PLLA = Array.from({ length: 74 }, () => inOval(500, 604, 196, 42));
  const FIBRES = Array.from({ length: 62 }, () => { const [x, y, k] = inOval(500, 590, 205, 66); const L = Q(30, 70), a = Q(-0.55, 0.55); return [[x, y, x + L * 0.3, y + a * L + Q(-14, 14), x + L * 0.66, y - a * 14 + Q(-14, 14), x + L, y + a * L * 0.6], k]; });
  const MELANIN = Array.from({ length: 330 }, () => { const x = 500 + (Q(-1, 1) + Q(-1, 1) + Q(-1, 1)) * 46, deep = q() < 0.12; return [x, deep ? Q(372, 412) : lerp(surf(x) + 14, dej(x) - 3, Math.pow(q(), 0.55)), q(), Q(1.8, 4.2)]; });
  const NEVUS = Array.from({ length: 170 }, () => inOval(500, 346, 52, 62));
  const PLATELETS = Array.from({ length: 34 }, () => inOval(612, 505, 130, 112));

  /* ---------- scenes. t runs 0..1 and loops ---------- */
  const out = t => 1 - ease(0.93, 1, t);
  const S = {};

  S.botox = {
    box: [480, 600, 560, 790], layer: 'mus',
    squeeze: t => (1 - ease(0.5, 0.7, t) * out(t)) * (0.5 - 0.5 * Math.cos(t * TAU * 8)),
    off(x, t) { const s = this.squeeze(t), calm = ease(0.52, 0.74, t) * out(t); return (24 * (1 - calm) + 38 * s) * g(x - 500, 26) - (6 * (1 - calm) + 11 * s) * g(Math.abs(x - 500) - 58, 32); },
    draw(c, t) {
      const s = this.squeeze(t), blocked = ease(0.5, 0.68, t) * out(t);
      for (const side of [-1, 1]) for (let i = 0; i < 4; i++) {
        const u = (t * 8 + i / 4) % 1, x = 500 + side * (250 - 220 * u);
        halo(c, x, 946, 58, '255,224,206', 0.55 * s * (1 - u * 0.4));
      }
      const nerve = [168, 690, 250, 800, 330, 850, 452, 898];
      bez(c, nerve, 1, 9, '#7a2a40'); bez(c, nerve, 1, 5, '#f6dfc4');
      const tips = [[486, 926], [506, 898], [468, 936]];
      for (const [x, y] of tips) { bez(c, [452, 898, 462, 906, x - 8, y - 6, x, y], 1, 3.6, '#f6dfc4'); dot(c, x, y, 6.5, '#f6dfc4'); }
      for (let i = 0; i < 3; i++) {
        const u = (t * 11 + i / 3) % 1, v = 1 - u;
        const x = v * v * v * nerve[0] + 3 * v * v * u * nerve[2] + 3 * v * u * u * nerve[4] + u * u * u * nerve[6];
        const y = v * v * v * nerve[1] + 3 * v * v * u * nerve[3] + 3 * v * u * u * nerve[5] + u * u * u * nerve[7];
        halo(c, x, y, 26, '255,214,160', 0.95); dot(c, x, y, 5, '#fffaf2');
      }
      if (blocked > 0) for (const [x, y] of tips) { c.beginPath(); c.arc(x, y, 13, 0, TAU); c.strokeStyle = `rgba(255,250,246,${blocked})`; c.lineWidth = 3; c.stroke(); }
      else for (const [x, y] of tips) halo(c, x, y, 30, '255,206,150', s * 0.9);
      const k = ease(0.28, 0.42, t) - ease(0.56, 0.66, t);
      travel(c, [770, 40], [508, 914], k, ease(0.25, 0.3, t) * (1 - ease(0.62, 0.68, t)));
      const fill = ease(0.42, 0.55, t), fade = 1 - ease(0.66, 0.86, t);
      for (let i = 0; i < 13; i++) {
        const a = i * 2.4, d = 8 + (i % 5) * 9;
        drop(c, 508 + Math.cos(a) * d * 1.6 * fill, 916 + Math.sin(a) * d * 0.55 * fill, (4 + (i % 3) * 1.6) * fill, fade);
      }
      halo(c, 505, 916, 92, '255,240,226', 0.6 * fill * fade);
    }
  };

  S.filler = {
    box: [498, 505, 580, 600], layer: 'fat',
    full: t => ease(0.42, 0.68, t) * out(t),
    off(x, t) { const f = this.full(t); return 46 * g(x - 500, 118) * (1 - f) - 9 * f * g(x - 500, 150); },
    draw(c, t, Y) {
      const f = this.full(t);
      if (f > 0.01) {
        const cy = 652, rx = 168 * Math.sqrt(f), ry = 44 * f;
        c.beginPath();
        for (let i = 0; i <= 48; i++) {
          const a = (i / 48) * TAU, w = 1 + 0.05 * Math.sin(3 * a + t * 9) + 0.035 * Math.sin(5 * a - t * 7);
          const x = 500 + Math.cos(a) * rx * w, y = cy + Math.sin(a) * ry * w;
          i ? c.lineTo(x, y) : c.moveTo(x, y);
        }
        c.fillStyle = '#fbe3d8'; c.fill(); c.strokeStyle = 'rgba(101,29,50,.6)'; c.lineWidth = 1.8; c.stroke();
        c.beginPath(); c.ellipse(500 - rx * 0.12, cy - ry * 0.18, rx * 0.66, ry * 0.52, 0, Math.PI * 1.08, Math.PI * 1.72);
        c.strokeStyle = 'rgba(255,255,255,.95)'; c.lineWidth = 5 * f; c.stroke();
        for (const [dx, dy, rr] of [[-0.45, 0.2, 7], [0.2, 0.32, 5], [0.52, -0.1, 4], [-0.1, -0.25, 3]]) drop(c, 500 + dx * rx, cy + dy * ry, rr * f, 0.8);
      }
      const k = ease(0.24, 0.42, t) - 0.55 * ease(0.46, 0.64, t);
      travel(c, [110, 686], [566, 654], k, ease(0.2, 0.26, t) * (1 - ease(0.66, 0.74, t)), true);
    }
  };

  S.booster = {
    box: [500, 420, 520, 470], layer: 'derm',
    wet: t => ease(0.45, 0.82, t) * out(t),
    off(x) { return 0; },
    offAt(x, t) { return (1 - this.wet(t)) * (7 * Math.sin(x / 19) + 5 * Math.sin(x / 8.7 + 2) + 5) * g(x - 500, 230); },
    draw(c, t, Y) {
      const xs = [352, 426, 500, 574, 648];
      halo(c, 500, Y(500, 452), 250, '255,247,238', 0.5 * this.wet(t));
      xs.forEach((x, i) => {
        const at = 0.3 + i * 0.066, born = ease(at + 0.03, at + 0.1, t), spread = ease(at + 0.08, at + 0.34, t);
        halo(c, x, Y(x, 452), 26 + 40 * spread, '255,244,230', 0.95 * born * out(t) * (1 - spread * 0.45));
        drop(c, x, Y(x, 452), 14 * born * (1 - spread * 0.35), out(t));
      });
      const i = clamp(Math.floor((t - 0.29) / 0.066), 0, 4), u = clamp((t - 0.29 - i * 0.066) / 0.066);
      const k = Math.sin(u * Math.PI);
      travel(c, [xs[i] + 150, 90], [xs[i] + 4, Y(xs[i], 446)], 0.55 + 0.45 * k, ease(0.25, 0.29, t) * (1 - ease(0.62, 0.66, t)));
      const s = ease(0.74, 0.86, t) * out(t);
      for (const x of [392, 500, 602]) halo(c, x, surf(x) - 2, 30, '255,255,255', 0.9 * s);
    }
  };

  S.plla = {
    box: [500, 505, 600, 590], layer: 'derm',
    firm: t => ease(0.52, 0.88, t) * out(t),
    off(x, t) { const f = this.firm(t); return (13 + 5 * Math.sin(x / 34)) * g(x - 500, 190) * (1 - f) - 14 * f * g(x - 500, 200); },
    draw(c, t, Y) {
      for (const [p, k] of FIBRES) {
        const grow = ease(0.48 + k * 0.2, 0.68 + k * 0.22, t);
        c.globalAlpha *= out(t) || 0.001;
        bez(c, p, grow, 4.6, 'rgba(122,30,62,.85)'); bez(c, p, grow, 1.3, 'rgba(255,226,220,.9)');
        c.globalAlpha /= out(t) || 0.001;
      }
      for (const [x, y, k] of PLLA) {
        const born = ease(0.28 + k * 0.18, 0.34 + k * 0.18, t), gone = ease(0.72, 0.95, t) * 0.5;
        if (born <= 0) continue;
        const s = (4 + k * 5) * born * (1 - gone);
        c.save(); c.translate(x, y); c.rotate(k * 9);
        c.beginPath(); c.moveTo(s, 0); c.lineTo(s * 0.1, s * 0.75); c.lineTo(-s, s * 0.15); c.lineTo(-s * 0.25, -s * 0.8); c.closePath();
        c.fillStyle = '#fffaf4'; c.globalAlpha *= out(t); c.fill(); c.strokeStyle = '#651d32'; c.lineWidth = 1.2; c.stroke(); c.restore();
      }
      const k = ease(0.2, 0.34, t) - 0.3 * ease(0.34, 0.48, t);
      travel(c, [880, 160], [560, 600], k, ease(0.17, 0.22, t) * (1 - ease(0.46, 0.54, t)), true);
    }
  };

  S.meso = {
    box: [500, 385, 500, 420], layer: 'derm',
    off() { return 0; },
    draw(c, t) {
      const xs = [338, 392, 446, 500, 554, 608, 662];
      xs.forEach((x, i) => {
        const at = 0.3 + i * 0.045, born = ease(at + 0.02, at + 0.06, t), spread = ease(at + 0.05, at + 0.4, t);
        halo(c, x, 378, 16 + 62 * spread, '255,246,228', born * (1 - spread * 0.62) * out(t));
        drop(c, x, 378, 9.5 * born * (1 - spread * 0.65), out(t));
        for (let j = 0; j < 6; j++) { const a = j * 1.05 + i; drop(c, x + Math.cos(a) * 34 * spread, 380 + Math.sin(a) * 24 * spread, 3 * born, spread * (1 - ease(0.82, 0.95, t))); }
      });
      const i = clamp(Math.floor((t - 0.29) / 0.045), 0, 6), u = clamp((t - 0.29 - i * 0.045) / 0.045);
      travel(c, [xs[i] + 165, 110], [xs[i] + 3, 374], 0.62 + 0.38 * Math.sin(u * Math.PI), ease(0.25, 0.29, t) * (1 - ease(0.61, 0.65, t)));
    }
  };

  S.prp = {
    box: [590, 478, 560, 560], layer: 'derm',
    off() { return 0; },
    follicles: t => { const k = ease(0.6, 0.92, t) * out(t); return [{ x: 704, depth: 672 + 26 * k, w: 0.76 + 0.24 * k, hair: 160 + 46 * k }]; },
    draw(c, t) {
      for (const [x, y, k] of PLATELETS) {
        const born = ease(0.34 + k * 0.14, 0.44 + k * 0.14, t);
        if (born <= 0) continue;
        const px = lerp(636, x, born), py = lerp(520, y, born) + 4 * Math.sin(t * 22 + k * 9);
        const rel = ease(0.6 + k * 0.1, 0.9, t);
        if (rel > 0 && k < 0.55) { c.beginPath(); c.arc(px, py, 9 + 34 * rel, 0, TAU); c.strokeStyle = `rgba(122,30,62,${0.7 * (1 - rel) * out(t)})`; c.lineWidth = 1.8; c.stroke(); }
        c.save(); c.globalAlpha *= out(t) * born;
        c.beginPath(); c.ellipse(px, py, 8, 5.6, k * 6, 0, TAU); c.fillStyle = '#ffe9d2'; c.fill(); c.strokeStyle = '#7a2440'; c.lineWidth = 1.3; c.stroke();
        dot(c, px - 2, py - 0.6, 1.4, '#9b3f58'); dot(c, px + 2.2, py + 1.2, 1.2, '#9b3f58');
        c.restore();
      }
      halo(c, 560, 650, 130, '255,226,190', 0.75 * ease(0.62, 0.8, t) * out(t));
      const k = ease(0.24, 0.36, t) - ease(0.5, 0.6, t);
      travel(c, [890, 130], [640, 516], k, ease(0.2, 0.26, t) * (1 - ease(0.56, 0.62, t)));
    }
  };

  const columns = [368, 403, 438, 473, 508, 543, 578, 613];
  function laser(c, t, start, end, heal, depth) {
    const step = (end - start) / columns.length;
    columns.forEach((x, i) => {
      const at = start + i * step, fired = ease(at, at + step * 0.6, t), beam = fired * (1 - ease(at + step * 0.9, at + step * 2.1, t));
      const top = surf(x);
      if (fired > 0) {
        const open = fired * (1 - heal);
        if (open > 0.01) {
          c.beginPath(); c.moveTo(x - 9 * open, top - 3); c.quadraticCurveTo(x - 5 * open, top + depth * 0.6, x, top + depth * open); c.quadraticCurveTo(x + 5 * open, top + depth * 0.6, x + 9 * open, top - 3); c.closePath();
          c.fillStyle = '#fbf1ec'; c.fill(); c.strokeStyle = `rgba(255,214,168,${open})`; c.lineWidth = 7; c.stroke(); c.strokeStyle = `rgba(101,29,50,${0.8 * open})`; c.lineWidth = 1.4; c.stroke();
        }
      }
      if (beam > 0.01) {
        c.save();
        c.fillStyle = `rgba(240,150,104,${0.85 * beam})`; c.fillRect(x - 4.5, 40, 9, top + depth * fired - 40);
        c.fillStyle = `rgba(255,255,255,${beam})`; c.fillRect(x - 1.4, 40, 2.8, top + depth * fired - 40);
        c.restore();
        halo(c, x, top, 36, '255,224,190', beam);
      }
    });
  }
  const pits = x => 17 * g(x - 412, 22) + 22 * g(x - 508, 27) + 14 * g(x - 592, 19);

  S.laser = {
    box: [492, 370, 500, 430], layer: 'epi',
    heal: t => ease(0.64, 0.86, t) * out(t),
    off(x, t) { return (pits(x) + 2.5 * Math.sin(x / 9) * g(x - 500, 170)) * (1 - 0.82 * this.heal(t)); },
    draw(c, t, Y) {
      laser(c, t, 0.26, 0.6, ease(0.66, 0.86, t), 128);
      const n = clamp((t - 0.26) / 0.34), hx = lerp(columns[0], columns[columns.length - 1], n), a = ease(0.2, 0.26, t) * (1 - ease(0.62, 0.68, t));
      if (a > 0) {
        c.save(); c.globalAlpha *= a;
        rrect(c, hx - 34, 66, 68, 66, 12); c.fillStyle = '#651d32'; c.fill();
        rrect(c, hx - 15, 128, 30, 24, 5); c.fillStyle = '#c9b7bc'; c.fill(); c.strokeStyle = 'rgba(50,8,22,.5)'; c.lineWidth = 1; c.stroke();
        c.fillStyle = 'rgba(255,255,255,.26)'; c.fillRect(hx - 25, 74, 50, 5);
        c.restore();
      }
      for (const x of [412, 508, 592]) halo(c, x, Y(x, 405), 62, '255,246,238', 0.8 * ease(0.68, 0.84, t) * out(t));
    }
  };

  const BANDS = [[424, 0.36], [466, 0.41], [502, 0.45], [540, 0.49], [578, 0.54]];
  S.subcision = {
    box: [494, 455, 540, 530], layer: 'derm',
    freed: t => BANDS.reduce((s, [, at]) => s + ease(at, at + 0.08, t) / BANDS.length, 0) * out(t),
    off(x, t) { return 54 * g(x - 500, 66) * (1 - 0.86 * this.freed(t)); },
    draw(c, t, Y) {
      for (const [x, at] of BANDS) {
        const cut = ease(at, at + 0.07, t) * out(t), tx = 500 + (x - 500) * 0.35, top = Y(tx, dej(tx) + 6), bx = x + (x - 500) * 0.5;
        const paint = (p) => { bez(c, p, 1, 9, '#7a1f3c'); bez(c, p, 1, 2.4, 'rgba(255,222,216,.85)'); };
        if (cut <= 0.001) paint([tx, top, tx - 8, top + 80, bx + 10, 560, bx, 648]);
        else {
          paint([tx, top, tx - 8, top + 60, lerp(x, x - 30, cut), lerp(505, 440, cut), lerp(x, x + 14, cut), lerp(522, 470, cut)]);
          paint([lerp(x, x - 14, cut), lerp(522, 582, cut), lerp(x, x + 30, cut), lerp(545, 610, cut), bx + 10, 600, bx, 648]);
          halo(c, x, 522, 34, '255,236,214', (1 - ease(at + 0.03, at + 0.12, t)) * out(t));
        }
      }
      const k = ease(0.28, 0.6, t);
      travel(c, [170, 540], [600, 520], k, ease(0.24, 0.3, t) * (1 - ease(0.63, 0.68, t)), true);
      if (t > 0.68) laser(c, t, 0.69, 0.82, ease(0.83, 0.92, t), 92);
    }
  };

  /* removals */
  S.mole = {
    box: [500, 335, 430, 420], layer: 'epi',
    gone: t => ease(0.42, 0.5, t),
    off(x, t) { const g1 = this.gone(t) * out(t); return -34 * g(x - 500, 46) * (1 - g1); },
    draw(c, t, Y) {
      const lift = ease(0.44, 0.62, t), away = ease(0.56, 0.68, t), back = ease(0.94, 1, t);
      const here = lift > 0 ? (1 - away) : 1, dy = -96 * lift;
      const cells = a => { for (const [x, y, k] of NEVUS) dot(c, x, Y(x, y), 3 + k * 4, `rgba(${62 - k * 20},12,26,${(0.62 + 0.3 * k) * a})`); };
      const wound = ease(0.44, 0.5, t) * (1 - ease(0.58, 0.76, t));
      if (wound > 0.01) {
        c.beginPath(); c.moveTo(500 - 76 * wound, surf(424) - 4); c.quadraticCurveTo(500 - 30 * wound, 440, 500, 440); c.quadraticCurveTo(500 + 30 * wound, 440, 500 + 76 * wound, surf(576) - 4); c.closePath();
        c.fillStyle = '#f7e9e4'; c.fill(); c.strokeStyle = '#8c2a46'; c.lineWidth = 3; c.stroke();
      }
      if (t < 0.44) cells(1); else if (t > 0.93) cells(back);
      if (lift > 0 && here > 0) {
        c.save(); c.globalAlpha *= here; c.translate(500, 350 + dy); c.rotate(-0.22 * lift); c.translate(-500, -350);
        c.beginPath(); c.moveTo(424, surf(424)); c.quadraticCurveTo(500, 200, 576, surf(576)); c.quadraticCurveTo(540, 440, 500, 440); c.quadraticCurveTo(460, 440, 424, surf(424)); c.closePath();
        c.fillStyle = '#dca7ac'; c.fill(); c.strokeStyle = '#651d32'; c.lineWidth = 2; c.stroke();
        for (const [x, y, k] of NEVUS) dot(c, x, y - 16 * g(x - 500, 46), 3 + k * 4, `rgba(${62 - k * 20},12,26,${0.62 + 0.3 * k})`);
        c.restore();
      }
      const mark = ease(0.2, 0.36, t) * (1 - ease(0.4, 0.45, t));
      if (mark > 0) {
        c.save(); c.setLineDash([11, 9]); c.lineDashOffset = -t * 260; c.strokeStyle = `rgba(101,29,50,${mark})`; c.lineWidth = 3;
        c.beginPath(); c.moveTo(424, surf(424) - 4); c.quadraticCurveTo(460, 448, 500, 448); c.quadraticCurveTo(540, 448, 576, surf(576) - 4); c.stroke(); c.restore();
      }
      const stitch = ease(0.68, 0.76, t) * (1 - ease(0.84, 0.9, t));
      if (stitch > 0) suture(c, 500, 44, 118, stitch);
      const scar = ease(0.76, 0.86, t) * out(t);
      if (scar > 0) { c.beginPath(); c.moveTo(500, surf(500)); c.lineTo(500, 418); c.strokeStyle = `rgba(255,244,240,${0.9 * scar})`; c.lineWidth = 3.4; c.stroke(); }
    }
  };

  S.tag = {
    box: [506, 268, 400, 400], layer: 'epi',
    off() { return 0; },
    draw(c, t) {
      const cut = ease(0.46, 0.68, t), back = ease(0.93, 1, t), sway = 0.05 * Math.sin(t * TAU * 3) * (1 - ease(0.3, 0.4, t));
      const tag = (dx, dy, rot, a) => {
        if (a <= 0) return;
        c.save(); c.globalAlpha *= a; c.translate(500 + dx, surf(500) + 6 + dy); c.rotate(rot);
        const body = () => { c.beginPath(); c.moveTo(-15, 0); c.bezierCurveTo(-4, -34, -30, -58, -40, -92); c.bezierCurveTo(-52, -150, 62, -170, 62, -104); c.bezierCurveTo(62, -62, 6, -46, 15, 0); c.closePath(); };
        body(); c.fillStyle = '#e6bcbc'; c.fill();
        c.save(); body(); c.clip();
        for (let i = 0; i < 80; i++) { const x = -38 + ((i * 47) % 96), y = -140 + ((i * 31) % 128); bez(c, [x, y, x + 5, y - 6, x + 11, y + 4, x + 17, y], 1, 1.6, 'rgba(122,36,62,.45)'); }
        bez(c, [0, 4, -2, -40, -12, -76, 14, -106], 1, 5, '#99324f'); bez(c, [6, 4, 8, -46, 30, -66, 26, -112], 1, 4, '#b16f86');
        body(); c.strokeStyle = '#b96b80'; c.lineWidth = 26; c.stroke();
        body(); c.setLineDash([2.5, 6]); c.strokeStyle = 'rgba(94,20,44,.7)'; c.lineWidth = 19; c.stroke(); c.setLineDash([]);
        c.restore();
        body(); c.strokeStyle = '#76253e'; c.lineWidth = 2.4; c.stroke();
        c.restore();
      };
      tag(150 * cut, -90 * cut, sway + 0.9 * cut, 1 - ease(0.56, 0.68, t));
      tag(0, 0, sway, back);
      const blade = ease(0.34, 0.46, t), shown = ease(0.3, 0.34, t) * (1 - ease(0.48, 0.54, t));
      if (shown > 0) {
        const x = lerp(330, 540, blade), y = surf(500) - 3;
        c.save(); c.globalAlpha *= shown;
        c.beginPath(); c.moveTo(x, y); c.lineTo(x - 96, y - 8); c.lineTo(x - 112, y + 2); c.lineTo(x - 18, y + 8); c.closePath(); c.fillStyle = '#e9dde0'; c.fill(); c.strokeStyle = '#5d4a50'; c.lineWidth = 1.2; c.stroke();
        rrect(c, x - 228, y - 9, 120, 15, 6); c.fillStyle = '#651d32'; c.fill(); c.restore();
      }
      halo(c, 500, surf(500), 48, '255,240,228', ease(0.46, 0.52, t) * (1 - ease(0.7, 0.86, t)));
    }
  };

  S.biopsy = {
    box: [462, 360, 520, 560], layer: 'derm',
    off() { return 0; },
    draw(c, t, Y, tex, k) {
      const down = ease(0.22, 0.36, t), up = ease(0.4, 0.52, t), move = ease(0.56, 0.74, t), fade = 1 - ease(0.9, 0.97, t);
      const x = 532, w = 62, top = surf(x + w / 2) - 6, bottom = 545, H = bottom - top;
      halo(c, x + w / 2, 322, 56, '70,8,30', 0.55 * (1 - up));
      const took = up > 0;
      const hole = took ? (1 - ease(0.7, 0.84, t)) : 0;
      if (hole > 0.01) { const hw = w * hole; c.beginPath(); c.moveTo(x + (w - hw) / 2, top); c.lineTo(x + (w - hw) / 2, bottom - 10); c.quadraticCurveTo(x + w / 2, bottom + 14, x + (w + hw) / 2, bottom - 10); c.lineTo(x + (w + hw) / 2, top); c.closePath(); c.fillStyle = '#f7e9e4'; c.fill(); c.strokeStyle = '#8c2a46'; c.lineWidth = 2.6; c.stroke(); }
      const slide = ease(0.5, 0.6, t) * fade;
      if (slide > 0) { c.save(); c.globalAlpha *= slide; rrect(c, 236, 122, 190, 70, 8); c.fillStyle = 'rgba(255,255,255,.75)'; c.fill(); c.strokeStyle = 'rgba(101,29,50,.45)'; c.lineWidth = 2; c.stroke(); c.fillStyle = 'rgba(101,29,50,.2)'; c.fillRect(368, 128, 50, 58); c.restore(); }
      if (took && fade > 0) {
        const lx = lerp(x, 290, move), ly = lerp(top - 120 * up, 126, move), sc = lerp(1, 0.22, move);
        c.save(); c.globalAlpha *= fade;
        c.translate(lx + w / 2, ly + H * sc / 2); c.rotate(-Math.PI / 2 * move); c.translate(-w * lerp(1, 0.9, move) / 2, -H * sc / 2);
        const cw = w * lerp(1, 0.9, move), ch = H * lerp(1, 0.34, move);
        c.drawImage(tex, (x - X0) * k, top * k, w * k, H * k, 0, 0, cw, ch);
        c.strokeStyle = '#651d32'; c.lineWidth = 2.4; c.strokeRect(0, 0, cw, ch);
        c.restore();
      }
      const shown = ease(0.17, 0.22, t) * (1 - ease(0.52, 0.58, t));
      if (shown > 0) {
        const y = lerp(lerp(90, bottom, down), 120, up);
        c.save(); c.globalAlpha *= shown;
        const q2 = '#a08a92';
        c.strokeStyle = q2; c.lineWidth = 7; c.beginPath(); c.moveTo(x - 4, y - 330); c.lineTo(x - 4, y); c.moveTo(x + w + 4, y - 330); c.lineTo(x + w + 4, y); c.stroke();
        c.fillStyle = q2; c.globalAlpha *= 0.34; c.fillRect(x - 4, y - 330, w + 8, 330); c.globalAlpha /= 0.34;
        rrect(c, x - 14, y - 398, w + 28, 72, 12); c.fillStyle = '#651d32'; c.fill();
        c.restore();
      }
      const stitch = ease(0.82, 0.9, t) * out(t);
      if (stitch > 0) suture(c, x + w / 2, 30, 74, stitch);
    }
  };

  S.acne = {
    box: [478, 390, 440, 470], layer: 'derm',
    sore: t => (0.55 + 0.45 * ease(0, 0.22, t)) * (1 - ease(0.36, 0.78, t) * out(t)),
    off(x, t) { return -30 * g(x - 500, 54) * this.sore(t); },
    follicles: () => [{ x: 512, depth: 566, w: 1.12, hair: 58 }],
    draw(c, t, Y) {
      const s = this.sore(t);
      halo(c, 484, 420, 138, '150,14,52', 0.66 * s);
      for (let i = 0; i < 26; i++) { const a = i * 2.39, d = 34 + (i * 17) % 72; const x = 486 + Math.cos(a + t * 2) * d, y = 420 + Math.sin(a + t * 2) * d * 0.8; dot(c, x, y, 5.4 * s, 'rgba(255,240,236,.95)'); dot(c, x + 1, y, 2.2 * s, '#7a1f3c'); }
      const plug = s;
      c.save(); c.globalAlpha *= clamp(plug * 1.5);
      c.beginPath(); c.moveTo(503, Y(503, surf(503) - 2)); c.bezierCurveTo(470, 318, 452, 388, 478, 424); c.bezierCurveTo(504, 448, 528, 390, 521, Y(521, surf(521) - 2)); c.closePath();
      c.fillStyle = '#ffe6bd'; c.fill(); c.strokeStyle = '#7a2440'; c.lineWidth = 2.4; c.stroke();
      dot(c, 512, Y(512, surf(512) - 2), 9 * plug, '#5a2a22');
      for (let i = 0; i < 12; i++) dot(c, 486 + (i * 13) % 30, 352 + (i * 23) % 70, 2.6, 'rgba(140,70,50,.6)');
      c.restore();
      const lift = ease(0.38, 0.7, t);
      for (let i = 0; i < 16; i++) { const u = clamp(lift * 1.6 - i * 0.04); if (u <= 0 || u >= 1) continue; dot(c, 508 + Math.sin(i * 3) * 46 * u, lerp(360, 170, u) + (i % 4) * 8, 6 * (1 - u), '#f0c58f'); }
      halo(c, 512, surf(512), 56, '255,248,236', ease(0.7, 0.84, t) * out(t));
    }
  };

  S.melasma = {
    box: [500, 320, 470, 400], layer: 'epi',
    off() { return 0; },
    draw(c, t) {
      const less = ease(0.34, 0.76, t) * out(t);
      halo(c, 500, 372, 150, '146,88,46', 0.3 * (1 - 0.8 * less));
      c.lineCap = 'round';
      for (let x = 356; x < 644; x += 6) { const a = g(x - 500, 84) * (0.9 - 0.68 * less); c.beginPath(); c.moveTo(x, surf(x) + 2); c.lineTo(x + 6.5, surf(x + 6.5) + 2); c.strokeStyle = `rgba(128,76,40,${a})`; c.lineWidth = 9; c.stroke(); }
      for (const x of [436, 500, 562]) {
        const y = dej(x) - 8, quiet = 1 - 0.55 * less;
        for (let i = 0; i < 5; i++) { const a = -Math.PI / 2 + (i - 2) * 0.55; bez(c, [x, y, x + Math.cos(a) * 12, y + Math.sin(a) * 7, x + Math.cos(a) * 20, y + Math.sin(a) * 22, x + Math.cos(a) * 30 * quiet, y + Math.sin(a) * 36 * quiet], 1, 2.6 * quiet, '#6e3a1c'); }
        dot(c, x, y, 8.5, '#7a4322'); dot(c, x, y, 3.2, '#f0d2c6');
      }
      for (const [x, y, k, s] of MELANIN) {
        const a = 1 - ease(k * 0.8, k * 0.8 + 0.2, less) * (k < 0.82 ? 1 : 0);
        if (a > 0.01) dot(c, x, y, s * 0.74 * (1 - 0.25 * less), `rgba(112,62,28,${0.82 * a})`);
      }
      const sun = ease(0.66, 0.76, t) * out(t);
      if (sun > 0) {
        c.save(); c.globalAlpha *= sun;
        c.beginPath(); c.moveTo(318, 236); c.quadraticCurveTo(500, 184, 682, 236); c.strokeStyle = 'rgba(255,252,246,.95)'; c.lineWidth = 9; c.stroke(); c.strokeStyle = 'rgba(101,29,50,.6)'; c.lineWidth = 1.6; c.stroke();
        for (let i = 0; i < 5; i++) {
          const u = (t * 9 + i * 0.21) % 1, x = 366 + i * 66, y = lerp(60, 204, u);
          if (u < 0.86) { c.beginPath(); c.moveTo(x + 22 - 22 * u, y - 34); c.lineTo(x + 22 - 22 * u - 8, y); c.strokeStyle = '#d98a58'; c.lineWidth = 3.4; c.stroke(); }
          else halo(c, x, 208, 30, '255,190,130', (1 - u) * 6);
        }
        c.restore();
      }
    }
  };

  S.hairloss = {
    box: [506, 446, 640, 690], layer: '',
    off() { return 0; },
    follicles: t => { const k = ease(0.46, 0.9, t) * out(t); return scalp(k, k, k); },
    draw(c, t) {
      const k = ease(0.46, 0.9, t) * out(t), sig = ease(0.3, 0.44, t) * (1 - ease(0.82, 0.92, t));
      scalp(k, k, k).forEach((f, i) => {
        const bx = f.x - (f.depth - YS) * 0.2, pulse = 0.5 + 0.5 * Math.sin(t * 46 - i);
        halo(c, bx, f.depth + 8, 56 + 30 * pulse, '255,222,178', sig * 0.85);
        for (let j = 0; j < 3; j++) { const u = (t * 5 + j / 3 + i * 0.13) % 1; drop(c, bx + Math.cos(j * 2.1 + i) * 70 * (1 - u), f.depth + Math.sin(j * 2.1 + i) * 60 * (1 - u), 6 * sig, sig * u); }
      });
    }
  };

  S.hairfiller = {
    box: [506, 440, 640, 680], layer: 'derm',
    off() { return 0; },
    follicles: t => { const k = ease(0.56, 0.92, t) * out(t); return scalp(0.45 + 0.3 * k, 0.4 + 0.4 * k, 0.4 + 0.35 * k); },
    draw(c, t) {
      const xs = [300, 440, 626, 780];
      xs.forEach((x, i) => {
        const at = 0.3 + i * 0.08, born = ease(at + 0.03, at + 0.08, t), spread = ease(at + 0.07, at + 0.34, t);
        halo(c, x, 452, 24 + 78 * spread, '255,238,216', born * (1 - spread * 0.55) * out(t));
        drop(c, x, 452, 13 * born * (1 - spread * 0.4), out(t));
      });
      const i = clamp(Math.floor((t - 0.29) / 0.08), 0, 3), u = clamp((t - 0.29 - i * 0.08) / 0.08);
      travel(c, [xs[i] + 180, 100], [xs[i] + 3, 446], 0.6 + 0.4 * Math.sin(u * Math.PI), ease(0.25, 0.29, t) * (1 - ease(0.6, 0.65, t)));
    }
  };

  /* ---------- the engine ---------- */
  return Object.assign(function (canvas, ui) {
    const ctx = canvas.getContext('2d');
    let W = 0, H = 0, dpr = 1, k = 0, tex = null, need = 0, asked = 0, waiting = 0, slow = 0, coarse = false;
    let cur = S.botox, prev = null, prevT = 0, mix = 1, t = 0, last = 0, raf = 0, playing = true, seen = false, phase = -1;
    const cam = { x: cur.box[0], y: cur.box[1], w: cur.box[2], h: cur.box[3] };
    const offOf = (s, time) => (s.offAt ? x => s.offAt(x, time) : x => s.off(x, time));

    function resize() {
      W = canvas.clientWidth; H = canvas.clientHeight;
      if (!W || !H) return;
      dpr = Math.min(window.devicePixelRatio || 1, coarse ? 1.5 : 2);
      canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
      const want = clamp((W * dpr) / 520, 1, 1.8);
      if (!need || (!coarse && Math.abs(want - need) > 0.25)) { need = want; if (seen) weave(); else tex = null; }
      draw();
    }
    /* The tissue takes a tenth of a second or more to paint, and `k` is how finely the present one was. Where the page can have
       it painted beside its own work, the empty ground stands until it comes, or the one before it. */
    function weave() {
      const n = ++asked, at = waiting = need, take = t => { if (n === asked) { tex = t; k = at; waiting = 0; } };
      if (ui.paint) ui.paint(at).then(t => { take(t); draw(); }); else take(paintTissue(at));
    }

    function draw() {
      if (!W || !seen) return;
      if (!tex) { if (waiting !== need) weave(); if (!tex) return; }
      const m = ease(0, 1, mix), now = offOf(cur, t), was = prev && mix < 1 ? offOf(prev, prevT) : null;
      const off = was ? x => lerp(was(x), now(x), m) : now;
      const Y = (x, y) => (y >= DZ ? y : y < YS ? y + off(x) : y + (off(x) * (DZ - y)) / (DZ - YS));

      const s = Math.max(Math.min(W / cam.w, H / cam.h), W / (X1 - X0)), vw = W / s, vh = H / s;
      const x0 = clamp(cam.x - vw / 2, X0, Math.max(X0, X1 - vw));
      const y0 = vh >= Y1 ? (Y1 - vh) / 2 : clamp(cam.y - vh / 2, 0, Y1 - vh);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.setTransform(s * dpr, 0, 0, s * dpr, -x0 * s * dpr, -y0 * s * dpr);

      /* tissue: below the deforming zone in one piece, above it column by column */
      const left = Math.max(X0, Math.floor(x0 - 2)), right = Math.min(X1, Math.ceil(x0 + vw + 2));
      ctx.drawImage(tex, (left - X0) * k, DZ * k, (right - left) * k, (Y1 - DZ) * k, left, DZ, right - left, Y1 - DZ);
      const step = coarse ? 5 : 2.5;
      let from = left;
      const still = to => { if (to > from) ctx.drawImage(tex, (from - X0) * k, 0, Math.min(to - from + 0.7, X1 - from) * k, DZ * k + 1, from, 0, Math.min(to - from + 0.7, X1 - from), DZ + 1 / k); };
      for (let x = left; x < right; x += step) {
        const o = off(x + step / 2);
        // Only the columns that bend are drawn one by one. Whatever stands still between them goes in one piece.
        if (Math.abs(o) < 0.2) continue;
        still(x); from = x + step;
        const top = (o * DZ) / (DZ - YS), w = Math.min(step, right - x);
        ctx.drawImage(tex, (x - X0) * k, 0, w * k, DZ * k, x, top, w + 0.7, DZ - top + 0.7);
      }
      still(right);

      const layer = (scene, time, alpha) => {
        if (alpha <= 0.01) return;
        ctx.save(); ctx.globalAlpha = alpha; ctx.lineCap = 'round';
        for (const f of scene.follicles ? scene.follicles(time) : FACE) follicle(ctx, f, Y);
        scene.draw(ctx, time, Y, tex, k);
        ctx.restore();
      };
      if (was) layer(prev, prevT, 1 - m);
      layer(cur, t, was ? m : 1);

      ui.depth(y => (y - y0) * s, H, cur.layer);
      const p = t < 0.28 ? 0 : t < 0.66 ? 1 : 2;
      ui.progress(t);
      if (p !== phase) { phase = p; ui.caption(p); }
    }

    function step(now) {
      raf = 0;
      const gap = now - last;
      // Where frames keep coming late, the drawing asks for less: fewer pixels, and a third of the frames. It moves as fast as before.
      if (!coarse) { slow = gap > 24 && gap < 400 ? slow + 1 : Math.max(0, slow - 1); if (slow > 8) lighten(); }
      else if (gap < 48) { run(); return; }
      const dt = Math.min(coarse ? 0.12 : 0.05, gap / 1000 || 0.016);
      last = now;
      if (playing) t = (t + dt / DUR) % 1;
      mix = Math.min(1, mix + dt / 0.6);
      const f = 1 - Math.exp(-dt * 3.4), b = cur.box;
      cam.x = lerp(cam.x, b[0], f); cam.y = lerp(cam.y, b[1], f); cam.w = lerp(cam.w, b[2], f); cam.h = lerp(cam.h, b[3], f);
      draw();
      run();
    }
    function run() {
      const settling = mix < 1 || Math.abs(cam.h - cur.box[3]) > 0.5 || Math.abs(cam.y - cur.box[1]) > 0.5;
      if (!raf && seen && (playing || settling) && !document.hidden) raf = requestAnimationFrame(step);
    }
    const lighten = () => { coarse = true; resize(); };
    const wake = () => { last = performance.now(); run(); };
    document.addEventListener('visibilitychange', wake);
    const observer = new ResizeObserver(resize);
    observer.observe(canvas);

    return {
      destroy() { seen = false; asked++; if (raf) cancelAnimationFrame(raf); raf = 0; observer.disconnect(); document.removeEventListener('visibilitychange', wake); tex = null; },
      set(id) {
        const next = S[id];
        if (!next || next === cur) return;
        // Out of view there is nothing to cross-fade from, so a page opens straight on its own scene.
        prev = seen ? cur : null; prevT = t; cur = next; mix = seen ? 0 : 1; t = playing ? 0 : 0.8; phase = -1;
        if (!seen) Object.assign(cam, { x: cur.box[0], y: cur.box[1], w: cur.box[2], h: cur.box[3] });
        draw(); run();
      },
      play(on) { playing = on; last = performance.now(); if (!on) { t = 0.8; mix = 1; phase = -1; Object.assign(cam, { x: cur.box[0], y: cur.box[1], w: cur.box[2], h: cur.box[3] }); draw(); } else run(); },
      see(on) { if (on && !seen && !coarse && ui.byHand?.()) coarse = true; seen = on; if (on) { last = performance.now(); resize(); run(); } else if (raf) { cancelAnimationFrame(raf); raf = 0; } },
      seek(time) { playing = false; t = time; mix = 1; phase = -1; Object.assign(cam, { x: cur.box[0], y: cur.box[1], w: cur.box[2], h: cur.box[3] }); draw(); }
    };
  }, { tissue: paintTissue });
})();
