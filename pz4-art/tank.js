// Pz.Kpfw. IV Ausf. H — PvZ cartoon sprite in the same 3/4 top-down angle as the tank in the reference video.
// The tank is modelled as simple 3D solids (metres), projected orthographically with a fixed camera,
// and drawn as flat cel-shaded faces with thick outlines. Details/decals are 2D art mapped onto planes.
// +X forward (gun faces RIGHT, towards the zombies), +Y up, +Z towards the viewer.
//
// tankSVG({ wheel, track, recoil, flash, damaged, skirts })
//   wheel  – wheel rotation (deg)   track – track link scroll (px)   recoil – gun recoil (m, 0..0.35)
//   flash  – muzzle flash frame 0..2 or -1   damaged – dents/soot/smoke/lost plate   skirts – side armour plates (default true)
(function () {
  const S = 88;                                   // px per metre
  // cartoon oblique projection (like the video tank): depth goes up and slightly right, long axis stays horizontal
  const OA = 0.26, OB = 0.46;
  const R = [1, 0, -OA];                           // screen right  (x - OA*z)
  const U = [0, 1, -OB];                           // screen up     (y - OB*z)
  const V = norm([OA, OB, 1]);                     // towards the camera (for back-face culling)
  const LIGHT = norm([-0.45, 1, 0.5]);
  const OL = '#2a2410';                            // outline
  const OLIVE = '#8c8a3c', DARK = '#3b3a34', METAL = '#6b6a4a', WOOD = '#8a5a2b';
  let OX = 0, OY = 0;                              // screen offset (set from bounds)

  // ---------- math
  function norm(v) { const l = Math.hypot(...v); return v.map(c => c / l); }
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const P = p => [S * dot(p, R) + OX, -S * dot(p, U) + OY];
  const f1 = n => n.toFixed(1);
  function rng(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }

  function shade(hex, k) {
    const n = parseInt(hex.slice(1), 16), c = [n >> 16, (n >> 8) & 255, n & 255].map(v => Math.max(0, Math.min(255, Math.round(v * k))));
    return '#' + c.map(v => v.toString(16).padStart(2, '0')).join('');
  }
  function tone(n) { const d = dot(n, LIGHT); return d > 0.8 ? 1.22 : d > 0.45 ? 1.0 : d > 0.1 ? 0.84 : 0.7; }

  // ---------- meshes: faces with outward normals
  function centroid(pts) { const c = [0, 0, 0]; pts.forEach(p => { c[0] += p[0]; c[1] += p[1]; c[2] += p[2]; }); return c.map(v => v / pts.length); }
  function solid(faces, color, opt = {}) {
    const c = centroid(faces.flat());
    return { color, ...opt, faces: faces.map(f => {
      let n = norm(cross(sub(f[1], f[0]), sub(f[2], f[0])));
      if (dot(n, sub(centroid(f), c)) < 0) n = n.map(v => -v);
      return { pts: f, n };
    }) };
  }
  function box(x0, x1, y0, y1, z0, z1, color, opt) {
    const v = (x, y, z) => [x, y, z];
    return solid([
      [v(x0, y0, z1), v(x1, y0, z1), v(x1, y1, z1), v(x0, y1, z1)], [v(x0, y0, z0), v(x0, y1, z0), v(x1, y1, z0), v(x1, y0, z0)],
      [v(x0, y1, z0), v(x0, y1, z1), v(x1, y1, z1), v(x1, y1, z0)], [v(x0, y0, z0), v(x1, y0, z0), v(x1, y0, z1), v(x0, y0, z1)],
      [v(x1, y0, z0), v(x1, y1, z0), v(x1, y1, z1), v(x1, y0, z1)], [v(x0, y0, z0), v(x0, y0, z1), v(x0, y1, z1), v(x0, y1, z0)],
    ], color, opt);
  }
  function prismZ(prof, z0, z1, color, opt) {        // side profile (x,y) extruded along z
    const a = prof.map(([x, y]) => [x, y, z0]), b = prof.map(([x, y]) => [x, y, z1]);
    const f = [a.slice().reverse(), b];
    for (let i = 0; i < prof.length; i++) { const j = (i + 1) % prof.length; f.push([a[i], a[j], b[j], b[i]]); }
    return solid(f, color, opt);
  }
  function frustumY(poly, y0, y1, k, color, opt) {    // top-view polygon (x,z) extruded up, top shrunk -> sloped facets
    const c = poly.reduce((s, p) => [s[0] + p[0] / poly.length, s[1] + p[1] / poly.length], [0, 0]);
    const a = poly.map(([x, z]) => [x, y0, z]), b = poly.map(([x, z]) => [c[0] + (x - c[0]) * k, y1, c[1] + (z - c[1]) * k]);
    const f = [a.slice().reverse(), b];
    for (let i = 0; i < poly.length; i++) { const j = (i + 1) % poly.length; f.push([a[i], a[j], b[j], b[i]]); }
    return solid(f, color, opt);
  }
  function cyl(axis, c, r, len, color, n = 16, opt) { // c = centre of the base cap
    const ringAt = (t) => Array.from({ length: n }, (_, i) => {
      const a = i / n * 2 * Math.PI, u = Math.cos(a) * r, w = Math.sin(a) * r;
      return axis === 'x' ? [c[0] + t, c[1] + u, c[2] + w] : axis === 'y' ? [c[0] + u, c[1] + t, c[2] + w] : [c[0] + u, c[1] + w, c[2] + t];
    });
    const a = ringAt(0), b = ringAt(len), f = [a.slice().reverse(), b];
    for (let i = 0; i < n; i++) { const j = (i + 1) % n; f.push([a[i], a[j], b[j], b[i]]); }
    const capAxis = axis === 'x' ? [1, 0, 0] : axis === 'y' ? [0, 1, 0] : [0, 0, 1];
    return solid(f, color, { smooth: true, capAxis, ramp: cylRamp, ...opt });
  }
  function hullPts(pts) {
    pts = pts.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    const cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
    const lo = [], up = [];
    for (const p of pts) { while (lo.length >= 2 && cr(lo[lo.length - 2], lo[lo.length - 1], p) <= 0) lo.pop(); lo.push(p); }
    for (const p of pts.slice().reverse()) { while (up.length >= 2 && cr(up[up.length - 2], up[up.length - 1], p) <= 0) up.pop(); up.push(p); }
    return lo.slice(0, -1).concat(up.slice(0, -1));
  }
  // polygon with rounded corners (cartoon look)
  function rpath(pts, r) {
    const n = pts.length; let d = '';
    for (let i = 0; i < n; i++) {
      const p = pts[i], a = pts[(i - 1 + n) % n], c = pts[(i + 1) % n];
      const la = Math.hypot(a[0] - p[0], a[1] - p[1]) || 1, lc = Math.hypot(c[0] - p[0], c[1] - p[1]) || 1;
      const ta = Math.min(r / la, 0.45), tc = Math.min(r / lc, 0.45);
      const A = [p[0] + (a[0] - p[0]) * ta, p[1] + (a[1] - p[1]) * ta], C = [p[0] + (c[0] - p[0]) * tc, p[1] + (c[1] - p[1]) * tc];
      d += (i ? ' L' : 'M') + f1(A[0]) + ',' + f1(A[1]) + ` Q${f1(p[0])},${f1(p[1])} ${f1(C[0])},${f1(C[1])}`;
    }
    return d + ' Z';
  }
  function draw(m) {
    const vis = m.faces.filter(f => dot(f.n, V) > 1e-3).sort((a, b) => dot(centroid(a.pts), V) - dot(centroid(b.pts), V));
    if (!vis.length) return '';
    const sw = m.sw || 3, rad = m.r !== undefined ? m.r : Math.max(3, sw * 3.6);
    const hull = hullPts(vis.flatMap(f => f.pts.map(P)));
    let out = `<path d="${rpath(hull, rad * 1.3)}" fill="${shade(m.color, 0.62)}"/>`;   // backing = soft dark bevel between faces
    if (m.smooth) {
      const capN = m.capAxis;
      out += vis.map(f => { const fill = shade(m.color, m.ramp ? m.ramp(f.n) : tone(f.n)); const isCap = Math.abs(dot(f.n, capN)) > 0.99; const pp = f.pts.map(P);
        return isCap ? `<path d="${rpath(pp, rad * 0.6)}" fill="${fill}" stroke="${OL}" stroke-width="${f1(sw * 0.65)}"/>`
                     : `<polygon points="${pp.map(p => f1(p[0]) + ',' + f1(p[1])).join(' ')}" fill="${fill}" stroke="${fill}" stroke-width="1"/>`; }).join('');
    } else {
      out += vis.map(f => { const pp = f.pts.map(P), fill = shade(m.color, tone(f.n));
        return `<path d="${rpath(pp, rad)}" fill="${fill}" stroke="${OL}" stroke-width="${f1(sw * 0.6)}" stroke-linejoin="round"/>` +
               (tone(f.n) >= 1.2 ? `<path d="${rpath(pp, rad)}" fill="none" stroke="#fffbe0" stroke-opacity=".35" stroke-width="${f1(sw * 0.9)}" transform="translate(${f1(sw * 0.5)},${f1(sw * 0.5)})" clip-path="none"/>` : ''); }).join('');
    }
    return out + `<path d="${rpath(hull, rad * 1.3)}" fill="none" stroke="${OL}" stroke-width="${f1(sw * 1.25)}" stroke-linejoin="round"/>`;
  }
  // smooth cylinder shading ramp (lighter towards the light, soft bands)
  const cylRamp = n => { const d = dot(n, LIGHT); return d > 0.75 ? 1.3 : d > 0.45 ? 1.12 : d > 0.15 ? 0.95 : d > -0.2 ? 0.8 : 0.68; };
  // 2D art on a plane: local px (u along U3, v along V3) -> screen (orthographic => affine)
  function plane(O, U3, V3) {
    const o = P(O);
    return `matrix(${dot(U3, R).toFixed(4)} ${(-dot(U3, U)).toFixed(4)} ${dot(V3, R).toFixed(4)} ${(-dot(V3, U)).toFixed(4)} ${f1(o[0])} ${f1(o[1])})`;
  }
  const sidePlane = z => plane([0, 0, z], [1, 0, 0], [0, -1, 0]);      // local (x*S, -y*S)
  const topPlane = y => plane([0, y, 0], [1, 0, 0], [0, 0, 1]);       // local (x*S,  z*S)

  // ---------- track profile (side view) = hull of the wheel circles
  function hull2(pts) {
    pts = pts.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    const cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
    const lo = [], up = [];
    for (const p of pts) { while (lo.length >= 2 && cr(lo[lo.length - 2], lo[lo.length - 1], p) <= 0) lo.pop(); lo.push(p); }
    for (const p of pts.slice().reverse()) { while (up.length >= 2 && cr(up[up.length - 2], up[up.length - 1], p) <= 0) up.pop(); up.push(p); }
    return lo.slice(0, -1).concat(up.slice(0, -1));
  }
  const TRACK_C = [[-2.62, 0.5, 0.33], [2.62, 0.5, 0.33], [-1.74, 0.42, 0.37], [1.74, 0.42, 0.37]];
  const ring = (extra, n = 14) => hull2(TRACK_C.flatMap(([x, y, r]) => Array.from({ length: n }, (_, i) => { const a = i / n * 2 * Math.PI; return [x + Math.cos(a) * (r + extra), y + Math.sin(a) * (r + extra)]; })));
  const TRACK_OUT = ring(0.14), TRACK_IN = ring(0.0);
  const WHEELS = [-1.74, -0.87, 0, 0.87, 1.74];

  // ---------- 2D art (local px, mapped onto planes)
  const path2 = (pts) => 'M' + pts.map(([x, y]) => f1(x * S) + ',' + f1(-y * S)).join(' L') + ' Z';
  function wheelArt(x, y, r, rot, bolts = 8) {
    const X = x * S, Y = -y * S, Rr = r * S;
    let b = '';
    for (let i = 0; i < bolts; i++) { const a = (rot + i * 360 / bolts) * Math.PI / 180; b += `<circle cx="${f1(X + Math.cos(a) * Rr * 0.42)}" cy="${f1(Y + Math.sin(a) * Rr * 0.42)}" r="${f1(Rr * 0.07)}" fill="${OL}"/>`; }
    return `<circle cx="${f1(X)}" cy="${f1(Y)}" r="${f1(Rr)}" fill="#34332c" stroke="${OL}" stroke-width="3.6"/>
      <circle cx="${f1(X)}" cy="${f1(Y)}" r="${f1(Rr * 0.74)}" fill="${shade(OLIVE, 0.95)}" stroke="${OL}" stroke-width="2.6"/>
      <path d="M${f1(X - Rr * 0.62)},${f1(Y - Rr * 0.1)} A${f1(Rr * 0.64)},${f1(Rr * 0.64)} 0 0 1 ${f1(X + Rr * 0.1)},${f1(Y - Rr * 0.62)}" stroke="${shade(OLIVE, 1.35)}" stroke-width="3" fill="none" stroke-linecap="round"/>
      <circle cx="${f1(X)}" cy="${f1(Y)}" r="${f1(Rr * 0.55)}" fill="none" stroke="${shade(OLIVE, 0.7)}" stroke-width="2"/>
      ${b}<circle cx="${f1(X)}" cy="${f1(Y)}" r="${f1(Rr * 0.22)}" fill="${shade(OLIVE, 1.1)}" stroke="${OL}" stroke-width="2.2"/>`;
  }
  function sprocketArt(x, y, r, rot) {
    const X = x * S, Y = -y * S, Rr = r * S; let t = '';
    for (let i = 0; i < 12; i++) { const a = (rot + i * 30) * Math.PI / 180; t += `<circle cx="${f1(X + Math.cos(a) * Rr)}" cy="${f1(Y + Math.sin(a) * Rr)}" r="${f1(Rr * 0.17)}" fill="${shade(OLIVE, 0.75)}" stroke="${OL}" stroke-width="2"/>`; }
    return t + wheelArt(x, y, r * 0.92, rot, 6);
  }
  function cross2(x, y, s) {
    const arm = (len, th, c) => `<rect x="${f1(x - len)}" y="${f1(y - th)}" width="${f1(2 * len)}" height="${f1(2 * th)}" fill="${c}"/><rect x="${f1(x - th)}" y="${f1(y - len)}" width="${f1(2 * th)}" height="${f1(2 * len)}" fill="${c}"/>`;
    return arm(s + 2.5, s * 0.45 + 2.5, OL) + arm(s, s * 0.45, '#f2ecdc') + arm(s - 3, s * 0.2, '#16140f');
  }
  function dentArt(x, y, rad, seed) {
    const r = rng(seed); let cr = '';
    for (let k = 0; k < 4; k++) { let cx = x, cy = y, a = r() * 6.28, d = `M${f1(cx)},${f1(cy)}`; for (let j = 0; j < 3; j++) { a += (r() - 0.5) * 1.3; cx += Math.cos(a) * rad * 0.55; cy += Math.sin(a) * rad * 0.55; d += ` L${f1(cx)},${f1(cy)}`; } cr += `<path d="${d}" stroke="#16140f" stroke-width="2" fill="none" stroke-linecap="round"/>`; }
    return `<circle cx="${f1(x)}" cy="${f1(y)}" r="${f1(rad * 2)}" fill="url(#gSoot)"/>${cr}<circle cx="${f1(x)}" cy="${f1(y)}" r="${f1(rad * 0.45)}" fill="#3d3b1b" stroke="${OL}" stroke-width="1.6"/>
      <path d="M${f1(x - rad * 0.4)},${f1(y + rad * 0.15)} A${f1(rad * 0.45)},${f1(rad * 0.45)} 0 0 0 ${f1(x + rad * 0.15)},${f1(y + rad * 0.42)}" stroke="#d8d49a" stroke-width="1.8" fill="none"/>`;
  }

  // ---------- the tank
  function build(o) {
    const out = [], push = s => out.push(s);
    const TX = 0.15;                                     // turret position on the hull
    const rot = o.wheel || 0, sh = o.track || 0, rec = o.recoil || 0, skirts = o.skirts !== false;

    // far track + lower hull
    push(draw(prismZ(TRACK_OUT, -1.45, -1.0, DARK, { sw: 2.6 })));
    push(draw(box(-2.75, 2.3, 0.35, 1.0, -1.0, 1.0, OLIVE)));
    // muffler drum across the rear (like the drum on the video tank)
    push(draw(cyl('z', [-3.08, 0.92, -0.78], 0.24, 1.56, '#5d5a47', 18)));
    push(`<g transform="${sidePlane(0.78)}"><circle cx="${f1(-3.08 * S)}" cy="${f1(-0.92 * S)}" r="${f1(0.24 * S)}" fill="#4a483b" stroke="${OL}" stroke-width="3"/><circle cx="${f1(-3.08 * S)}" cy="${f1(-0.92 * S)}" r="${f1(0.1 * S)}" fill="#22201a" stroke="${OL}" stroke-width="2"/></g>`);
    [-0.45, 0.45].forEach(z => push(draw(cyl('z', [-3.08, 0.92, z - 0.04], 0.255, 0.08, WOOD, 18))));
    // fenders, superstructure, glacis
    push(draw(box(-2.9, 2.9, 0.98, 1.1, -1.5, 1.5, OLIVE, { sw: 2.8 })));
    [[-1.5, -1.02], [1.02, 1.5]].forEach(([z0, z1]) => {                                                      // mudguards over the tracks
      push(draw(prismZ([[2.9, 0.98], [3.22, 0.74], [3.26, 0.82], [2.9, 1.1]], z0, z1, OLIVE, { sw: 2.8 })));
      push(draw(prismZ([[-2.9, 0.98], [-2.9, 1.1], [-3.22, 0.84], [-3.18, 0.76]], z0, z1, OLIVE, { sw: 2.8 })));
    });
    push(draw(box(-2.85, 2.0, 1.07, 1.74, -1.18, 1.18, OLIVE)));
    push(draw(prismZ([[2.0, 1.07], [2.72, 1.07], [2.0, 1.45]], -1.0, 1.0, OLIVE)));
    push(draw(prismZ([[2.0, 0.34], [2.6, 0.34], [2.86, 0.62], [2.72, 1.07], [2.0, 1.07]], -1.0, 1.0, OLIVE)));
    // front details: driver visor, hull MG, spare track links on the glacis, headlight
    push(draw(box(2.0, 2.07, 1.5, 1.64, 0.25, 0.75, shade(OLIVE, 0.9), { sw: 2.2 })));
    push(draw(cyl('x', [2.0, 1.55, -0.5], 0.11, 0.12, shade(OLIVE, 0.95), 12, { sw: 2.2 })));
    push(draw(cyl('x', [2.1, 1.55, -0.5], 0.035, 0.28, DARK, 8, { sw: 2 })));
    for (let i = 0; i < 5; i++) { const z = -0.82 + i * 0.34; push(draw(prismZ([[2.18, 1.37], [2.36, 1.28], [2.4, 1.33], [2.22, 1.42]], z, z + 0.28, '#55534a', { sw: 2 }))); }
    push(draw(cyl('x', [2.45, 1.18, 0.95], 0.1, 0.18, shade(OLIVE, 1.05), 12, { sw: 2 })));
    // engine deck hatches + grilles, front hatches
    push(draw(box(-2.6, -1.75, 1.74, 1.79, -0.95, -0.1, OLIVE, { sw: 2.4 })));
    push(draw(box(-2.6, -1.75, 1.74, 1.79, 0.1, 0.95, OLIVE, { sw: 2.4 })));
    push(`<g transform="${topPlane(1.795)}">${[0, 1, 2, 3, 4, 5].map(i => `<rect x="${f1(-2.48 * S + i * 11)}" y="${f1(0.22 * S)}" width="6" height="${f1(0.6 * S)}" rx="2" fill="#2a2820"/>`).join('')}</g>`);
    push(draw(box(-1.55, -1.1, 1.74, 1.78, -0.95, 0.95, DARK, { sw: 2.2 })));
    push(draw(box(1.25, 1.85, 1.74, 1.8, 0.12, 0.8, OLIVE, { sw: 2.4 })));
    push(draw(box(1.25, 1.85, 1.74, 1.8, -0.8, -0.12, OLIVE, { sw: 2.4 })));
    { const a = P([-2.3, 1.74, -0.95]), b = P([-2.5, 3.0, -0.95]); push(`<line x1="${f1(a[0])}" y1="${f1(a[1])}" x2="${f1(b[0])}" y2="${f1(b[1])}" stroke="${OL}" stroke-width="2.6" stroke-linecap="round"/>`); }

    // near track: belt faces, cap ring with links, recess, wheels
    push(draw(prismZ(TRACK_OUT, 1.0, 1.45, DARK, { sw: 2.6 })));
    const capOut = path2(TRACK_OUT), capIn = path2(TRACK_IN);
    push(`<g transform="${sidePlane(1.45)}">
      <path d="${capOut} ${capIn}" fill-rule="evenodd" fill="${OL}" stroke="${OL}" stroke-width="3.5"/>
      <g clip-path="url(#capClip)">
        <path d="${path2(ring(0.07))}" fill="none" stroke="#5b5950" stroke-width="${f1(0.115 * S)}" stroke-dasharray="15 5" stroke-dashoffset="${-sh}"/>
        <path d="${path2(ring(0.1))}" fill="none" stroke="#8a877a" stroke-width="2.5" stroke-dasharray="9 11" stroke-dashoffset="${-sh - 3}"/>
      </g>
      <path d="${capIn}" fill="#24231e" stroke="${OL}" stroke-width="2.5"/>
    </g>`);
    push(`<g transform="${sidePlane(1.43)}">
      ${sprocketArt(2.62, 0.5, 0.3, rot)}${sprocketArt(-2.62, 0.5, 0.28, -rot)}
      ${WHEELS.map(x => wheelArt(x, 0.42, 0.36, rot)).join('')}
    </g>`);

    // Schuerzen (side armour plates) on the near side
    if (skirts) {
      push(draw(box(-2.62, 2.5, 1.66, 1.72, 1.2, 1.56, METAL, { sw: 2.2 })));
      const xs = [-2.58, -1.74, -0.9, -0.06, 0.78, 1.62], w = 0.82;
      xs.forEach((x, i) => {
        if (o.damaged && i === 1) return;                          // plate knocked off
        const y0 = 0.7, y1 = 1.7, z0 = 1.56, z1 = 1.6;
        const m = box(x, x + w, y0, y1, z0, z1, OLIVE, { sw: 2.8 });
        const crooked = o.damaged && i === 4;
        if (crooked) {                                             // hanging crooked from one bolt
          const a = 0.16, cx = x, cy = y1;
          m.faces.forEach(f => { f.pts = f.pts.map(([px, py, pz]) => [cx + (px - cx) * Math.cos(a) + (py - cy) * Math.sin(a), cy - (px - cx) * Math.sin(a) + (py - cy) * Math.cos(a), pz]); });
          m.faces.forEach(f => { let n = norm(cross(sub(f.pts[1], f.pts[0]), sub(f.pts[2], f.pts[0]))); if (dot(n, f.n) < 0) n = n.map(v => -v); f.n = n; });
        }
        push(draw(m));
        if (!crooked) {
          const X0 = x * S, Y0 = -y1 * S, Wp = w * S, Hp = (y1 - y0) * S;
          push(`<g transform="${sidePlane(z1)}">
            <rect x="${f1(X0 + 4)}" y="${f1(Y0 + 4)}" width="${f1(Wp - 8)}" height="5" fill="${shade(OLIVE, 1.25)}" opacity=".8"/>
            <rect x="${f1(X0 + 1.5)}" y="${f1(Y0 + Hp - 14)}" width="${f1(Wp - 3)}" height="12.5" fill="#6b5536" opacity=".5"/>
            ${[[X0 + 9, Y0 + 10], [X0 + Wp - 9, Y0 + 10]].map(([cx, cy]) => `<circle cx="${f1(cx)}" cy="${f1(cy)}" r="3" fill="${OL}"/>`).join('')}
            ${i === 3 ? cross2(X0 + Wp / 2, Y0 + Hp / 2, 15) : ''}
            ${o.damaged && i === 2 ? dentArt(X0 + Wp * 0.5, Y0 + Hp * 0.45, 13, 3) : ''}
            ${o.damaged && i === 5 ? dentArt(X0 + Wp * 0.4, Y0 + Hp * 0.55, 11, 5) : ''}
          </g>`);
        }
      });
    } else {
      push(`<g transform="${sidePlane(1.18)}">${cross2(0.2 * S, -1.42 * S, 15)}</g>`);
    }
    if (o.damaged) push(`<g transform="${sidePlane(1.18)}">${dentArt(-1.9 * S, -1.45 * S, 13, 7)}</g>`);

    // ---------- turret (+ Turmschuerzen), cupola, MG, mantlet, gun — whole turret scaled up by K
    const K = 1.18, TO = [TX, 1.74, 0];
    const sp = p => [TO[0] + (p[0] - TO[0]) * K, TO[1] + (p[1] - TO[1]) * K, TO[2] + (p[2] - TO[2]) * K];
    const tp = m => { m.faces.forEach(f => { f.pts = f.pts.map(sp); }); push(draw(m)); };
    const tPlane = z => `${sidePlane(z * K)} translate(${f1(TX * S * (1 - K))},${f1(-1.74 * S * (1 - K))}) scale(${K})`;
    const T = (x) => x + TX;
    const tPoly = [[T(1.0), -0.56], [T(1.0), 0.56], [T(0.62), 0.95], [T(-0.82), 0.95], [T(-1.02), 0.6], [T(-1.02), -0.6], [T(-0.82), -0.95], [T(0.62), -0.95]];
    const SK0 = 1.78, SK1 = 2.46;                         // turret skirt height (taller)
    tp(box(T(-1.6), T(-1.02), 1.86, 2.32, -0.6, 0.6, OLIVE));                          // rear stowage bin
    tp(box(T(-1.25), T(0.85), SK0, SK1 - 0.1, -1.2, -1.16, OLIVE, { sw: 2.6 }));        // far turret skirt
    tp(frustumY(tPoly, 1.74, 2.5, 0.76, OLIVE, { r: 11 }));
    tp(box(T(0.15), T(0.6), 2.5, 2.54, -0.6, -0.15, OLIVE, { sw: 2.2 }));               // roof hatch
    tp(cyl('y', [T(0.35), 2.5, 0.35], 0.09, 0.07, DARK, 12, { sw: 2 }));                // vent
    tp(box(T(-1.25), T(0.85), SK0, SK1, 1.16, 1.2, OLIVE, { sw: 2.8 }));               // near turret skirt
    const yy = y => f1(-y * S);
    push(`<g transform="${tPlane(1.2)}">
      <rect x="${f1(T(-1.21) * S)}" y="${yy(SK1 - 0.04)}" width="${f1(2.02 * S)}" height="4" fill="${shade(OLIVE, 1.25)}" opacity=".8"/>
      ${[[-1.17, SK1 - 0.08], [0.77, SK1 - 0.08], [-1.17, SK0 + 0.08], [0.77, SK0 + 0.08], [-0.2, SK1 - 0.08], [-0.2, SK0 + 0.08]].map(([x, y]) => `<circle cx="${f1(T(x) * S)}" cy="${yy(y)}" r="3" fill="${OL}"/>`).join('')}
      <rect x="${f1(T(-0.05) * S)}" y="${yy(SK1 - 0.14)}" width="${f1(0.36 * S)}" height="${f1(0.44 * S)}" rx="3" fill="${shade(OLIVE, 1.05)}" stroke="${OL}" stroke-width="2.4"/>
      <rect x="${f1(T(0.33) * S)}" y="${yy(SK1 - 0.14)}" width="${f1(0.36 * S)}" height="${f1(0.44 * S)}" rx="3" fill="${shade(OLIVE, 1.05)}" stroke="${OL}" stroke-width="2.4"/>
      <text x="${f1(T(-0.72) * S)}" y="${yy(SK0 + 0.24)}" font-family="Arial Black, Arial, sans-serif" font-weight="900" font-size="23" fill="#f2ecdc" stroke="${OL}" stroke-width="1.4" text-anchor="middle">424</text>
      ${o.damaged ? dentArt(T(-0.95) * S, -2.2 * S, 11, 11) : ''}
    </g>`);
    const cx = T(-0.6);                                   // commander cupola + MG34
    tp(cyl('y', [cx, 2.44, 0], 0.37, 0.24, OLIVE, 20));
    tp(cyl('y', [cx, 2.56, 0], 0.385, 0.06, DARK, 20, { sw: 2 }));
    tp(cyl('y', [cx, 2.68, 0], 0.31, 0.07, shade(OLIVE, 1.05), 20, { sw: 2.4 }));
    tp(cyl('y', [cx + 0.1, 2.72, 0.25], 0.025, 0.22, DARK, 6, { sw: 1.6 }));
    tp(box(cx - 0.12, cx + 0.32, 2.92, 3.02, 0.2, 0.3, '#3a3a33', { sw: 2 }));
    tp(cyl('x', [cx + 0.32, 2.97, 0.25], 0.025, 0.5, '#3a3a33', 6, { sw: 1.8 }));
    tp(box(cx - 0.3, cx - 0.12, 2.9, 2.99, 0.21, 0.29, WOOD, { sw: 1.8 }));
    // mantlet: armoured plate on the turret front + a thick round collar coaxial with the gun,
    // so the barrel visibly comes out of the centre of the collar's front face
    tp(box(T(0.96), T(1.08), 1.88, 2.38, -0.36, 0.46, OLIVE, { r: 9 }));
    const mc = sp([T(1.06), 2.13, 0.05]);                                        // collar start (on the plate)
    push(draw(cyl('x', mc, 0.25 * K, 0.26 * K, OLIVE, 28, { sw: 3 })));
    const xm = mc[0] + 0.26 * K, gy = mc[1], gz = mc[2];                         // centre of the collar front face
    { const c = P([xm, gy, gz]); push(`<ellipse cx="${f1(c[0])}" cy="${f1(c[1])}" rx="${f1(0.15 * K * S * 0.32)}" ry="${f1(0.15 * K * S * 0.95)}" fill="${shade(OLIVE, 0.7)}" opacity=".7"/>`); }
    const ge = xm + 3.05 - rec;                                                  // barrel end (moves back on recoil)
    const sl = Math.max(0.08, 0.42 * K - rec);                                   // sleeve slides into the mantlet
    push(draw(cyl('x', [xm, gy, gz], 0.16 * K, sl, OLIVE, 24, { sw: 2.8 })));                // sleeve
    push(draw(cyl('x', [xm + sl, gy, gz], 0.095 * K, ge - xm - sl, OLIVE, 24, { sw: 2.6 })));  // barrel starts at the sleeve's front face
    push(draw(cyl('x', [ge - 0.1, gy, gz], 0.18 * K, 0.2, OLIVE, 24, { sw: 2.6 })));
    push(draw(cyl('x', [ge + 0.09, gy, gz], 0.1 * K, 0.1, DARK, 12, { sw: 2 })));
    push(draw(cyl('x', [ge + 0.18, gy, gz], 0.18 * K, 0.2, OLIVE, 24, { sw: 2.6 })));

    return { svg: out.join('\n'), muzzle: P([ge + 0.38, gy, gz]) };
  }

  // ---------- effects (screen space)
  function flashArt(x, y, f) {
    const sc = [1, 1.3, 0.75][f] || 1, r = rng(5 + f); let rays = '';
    for (let i = 0; i < 7; i++) {
      const a = -0.85 + i / 6 * 1.7, len = (60 + r() * 45) * sc, w = 7 * sc, ax = Math.cos(a), ay = Math.sin(a) * 0.7;
      rays += `M${f1(x - ay * w)},${f1(y + ax * w * 0.4)} L${f1(x + ax * len)},${f1(y + ay * len)} L${f1(x + ay * w)},${f1(y - ax * w * 0.4)} Z `;
    }
    return `<ellipse cx="${f1(x + 44 * sc)}" cy="${f1(y)}" rx="${f1(56 * sc)}" ry="${f1(30 * sc)}" fill="url(#gFlash)"/>
      <path d="${rays}" fill="#ffd34d" opacity=".95"/><ellipse cx="${f1(x + 22 * sc)}" cy="${f1(y)}" rx="${f1(26 * sc)}" ry="${f1(11 * sc)}" fill="#fffbe6"/>
      <ellipse cx="${f1(x - 9)}" cy="${f1(y - 18 * sc)}" rx="${f1(7 * sc)}" ry="${f1(14 * sc)}" fill="#ffc04d"/><ellipse cx="${f1(x - 9)}" cy="${f1(y + 18 * sc)}" rx="${f1(7 * sc)}" ry="${f1(14 * sc)}" fill="#ffc04d"/>`;
  }
  // ---------- blood (zombie gore) — splatters mapped onto the tank surfaces, 3 cumulative stages
  function blobPath(cx, cy, rx, ry, r, n = 10, j = 0.55) {
    const p = [];
    for (let i = 0; i < n; i++) { const a = i / n * 2 * Math.PI, k = 1 - j / 2 + r() * j; p.push([cx + Math.cos(a) * rx * k, cy + Math.sin(a) * ry * k]); }
    let d = '';
    for (let i = 0; i < n; i++) { const q = p[i], w = p[(i + 1) % n], m = [(q[0] + w[0]) / 2, (q[1] + w[1]) / 2];
      if (!i) d += `M${f1((p[n - 1][0] + q[0]) / 2)},${f1((p[n - 1][1] + q[1]) / 2)}`;
      d += ` Q${f1(q[0])},${f1(q[1])} ${f1(m[0])},${f1(m[1])}`; }
    return d + 'Z';
  }
  const BL = { dark: '#6e0b0b', mid: '#a3161a', hi: '#e0503f', line: '#3d0606' };
  function splat(cx, cy, rad, r, drips = true) {
    let s = `<path d="${blobPath(cx, cy, rad, rad * 0.8, r, 11, 0.7)}" fill="${BL.mid}" stroke="${BL.line}" stroke-width="1.6"/>`;
    for (let k = 0; k < 5; k++) { const a = r() * 6.28, d = rad * (1.15 + r() * 0.9), rr = 1.5 + r() * rad * 0.22;
      s += `<circle cx="${f1(cx + Math.cos(a) * d)}" cy="${f1(cy + Math.sin(a) * d * 0.8)}" r="${f1(rr)}" fill="${BL.mid}" stroke="${BL.line}" stroke-width="1"/>`; }
    if (drips) for (let k = 0, n = 1 + Math.floor(r() * 2.5); k < n; k++) {
      const x = cx - rad * 0.55 + r() * rad * 1.1, len = 8 + r() * rad * 1.6, w = 3 + r() * 3;
      s += `<path d="M${f1(x - w / 2)},${f1(cy)} L${f1(x - w / 2)},${f1(cy + len)} A${f1(w * 0.75)},${f1(w * 0.75)} 0 1 0 ${f1(x + w / 2)},${f1(cy + len)} L${f1(x + w / 2)},${f1(cy)} Z" fill="${BL.mid}" stroke="${BL.line}" stroke-width="1.2"/>`;
    }
    s += `<path d="${blobPath(cx - rad * 0.2, cy - rad * 0.25, rad * 0.42, rad * 0.28, r, 8, 0.4)}" fill="${BL.hi}" opacity=".55"/>`;
    s += `<path d="${blobPath(cx + rad * 0.25, cy + rad * 0.2, rad * 0.4, rad * 0.3, r, 8, 0.5)}" fill="${BL.dark}" opacity=".6"/>`;
    return s;
  }
  // region: x0..x1, y0..y1 in local plane px; count per stage; bias towards the front (+x local)
  function splats(level, seed, x0, x1, y0, y1, counts, radR, drips = true, bias = 1.7) {
    const r = rng(seed); let s = '';
    const n = counts[Math.min(level, counts.length - 1)];
    for (let i = 0; i < n; i++) {
      const u = 1 - Math.pow(r(), bias), x = x0 + (x1 - x0) * u, y = y0 + (y1 - y0) * (0.1 + r() * 0.75);
      s += splat(x, y, radR[0] + r() * (radR[1] - radR[0]), r, drips);
    }
    return s;
  }
  let CLIPN = 0;
  function bloodLayer(o) {
    const lv = o.blood || 0; if (!lv) return '';
    const K = 1.18, TX = 0.15;
    const tPlane = z => `${sidePlane(z * K)} translate(${f1(TX * S * (1 - K))},${f1(-1.74 * S * (1 - K))}) scale(${K})`;
    const id = () => 'bc' + (CLIPN++);
    let out = '';
    // side skirts (or the hull side without skirts)
    if (o.skirts !== false) {
      const xs = [-2.58, -1.74, -0.9, -0.06, 0.78, 1.62], c = id();
      const rects = xs.map((x, i) => (o.damaged && (i === 1 || i === 4)) ? '' : `<rect x="${f1(x * S)}" y="${f1(-1.7 * S)}" width="${f1(0.82 * S)}" height="${f1(1.0 * S)}"/>`).join('');
      out += `<g transform="${sidePlane(1.605)}"><clipPath id="${c}">${rects}</clipPath><g clip-path="url(#${c})">${splats(lv, 101, -2.6 * S, 2.45 * S, -1.7 * S, -0.75 * S, [0, 4, 9, 15], [9, 19])}</g></g>`;
    } else {
      const c = id();
      out += `<g transform="${sidePlane(1.185)}"><clipPath id="${c}"><rect x="${f1(-2.85 * S)}" y="${f1(-1.74 * S)}" width="${f1(4.85 * S)}" height="${f1(0.67 * S)}"/></clipPath><g clip-path="url(#${c})">${splats(lv, 102, -2.85 * S, 2.0 * S, -1.74 * S, -1.1 * S, [0, 3, 6, 10], [8, 16])}</g></g>`;
    }
    // tracks + wheels
    { const c = id(); out += `<g transform="${sidePlane(1.46)}"><clipPath id="${c}"><path d="${path2(TRACK_OUT)}"/></clipPath><g clip-path="url(#${c})">${splats(lv, 103, -2.9 * S, 3.1 * S, -0.9 * S, -0.1 * S, [0, 3, 6, 10], [8, 17])}</g></g>`; }
    // turret skirt
    { const c = id(); out += `<g transform="${tPlane(1.205)}"><clipPath id="${c}"><rect x="${f1((TX - 1.25) * S)}" y="${f1(-2.46 * S)}" width="${f1(2.1 * S)}" height="${f1(0.68 * S)}"/></clipPath><g clip-path="url(#${c})">${splats(lv, 104, (TX - 1.25) * S, (TX + 0.85) * S, -2.46 * S, -1.8 * S, [0, 1, 3, 5], [7, 14])}</g></g>`; }
    // lower front plate (faces the zombies) and front of the hull roof
    { const c = id(); out += `<g transform="${plane([2.84, 0, 0], [0, 0, -1], [0, -1, 0])}"><clipPath id="${c}"><rect x="${f1(-1.0 * S)}" y="${f1(-1.05 * S)}" width="${f1(2.0 * S)}" height="${f1(0.7 * S)}"/></clipPath><g clip-path="url(#${c})">${splats(lv, 105, -1.0 * S, 1.0 * S, -1.05 * S, -0.4 * S, [0, 2, 4, 7], [8, 15], true, 1)}</g></g>`; }
    { const c = id(); out += `<g transform="${topPlane(1.81)}"><clipPath id="${c}"><rect x="${f1(1.0 * S)}" y="${f1(-1.15 * S)}" width="${f1(1.0 * S)}" height="${f1(2.3 * S)}"/></clipPath><g clip-path="url(#${c})">${splats(lv, 106, 1.0 * S, 2.0 * S, -1.1 * S, 1.1 * S, [0, 1, 2, 4], [7, 13], false)}</g></g>`; }
    return `<g id="blood">${out}</g>`;
  }
  // blood splash when the tank crushes / hits a zombie (screen space, 4 frames)
  function splashArt(k) {
    const c = P([3.0, 0.55, 0.9]), r = rng(77); let s = '';
    const fade = [1, 1, 0.85, 0.45][k], grow = [0.45, 0.8, 1, 1.05][k];
    s += `<path d="${blobPath(c[0], c[1], 34 * grow, 26 * grow, rng(5), 12, 0.7)}" fill="${BL.mid}" stroke="${BL.line}" stroke-width="2" opacity="${fade}"/>`;
    for (let i = 0; i < 16; i++) {
      const a = -Math.PI * (0.05 + r() * 1.1), sp = 0.6 + r() * 0.8, d = (18 + k * 34) * sp, gy = k * k * 6 * sp;
      const x = c[0] + Math.cos(a) * d, y = c[1] + Math.sin(a) * d * 0.9 + gy, rr = (3 + r() * 6) * (1 - k * 0.15);
      s += `<ellipse cx="${f1(x)}" cy="${f1(y)}" rx="${f1(rr * 1.25)}" ry="${f1(rr)}" transform="rotate(${f1(a * 57.3)} ${f1(x)} ${f1(y)})" fill="${i % 3 ? BL.mid : BL.dark}" stroke="${BL.line}" stroke-width="1.2" opacity="${fade}"/>`;
    }
    return `<g id="splash">${s}</g>`;
  }
  // cartoon smoke loop (8 frames) from the engine deck: clustered billowy puffs
  function smokeArt(frame) {
    const b = P([-2.25, 1.85, 0]); const s = [];
    for (let i = 0; i < 6; i++) {
      const t = ((frame / 8) + i / 6) % 1, r = rng(31 + i);
      const x = b[0] - 40 * t + Math.sin((t * 2 + i) * 3) * 7, y = b[1] - 150 * t, R = 12 + 30 * t;
      const op = t < 0.1 ? t / 0.1 : 1 - Math.pow((t - 0.1) / 0.9, 1.4);
      const dark = shade('#4a4742', 1 + t * 0.45), mid = shade('#5d5a54', 1 + t * 0.4), light = shade('#7f7b72', 1 + t * 0.3);
      const lumps = [[0, 0, 1], [-0.55, 0.25, 0.7], [0.55, 0.2, 0.72], [0.05, -0.45, 0.68]].map(([dx, dy, k]) => [x + dx * R * (0.9 + r() * 0.2), y + dy * R, R * k]);
      let g = lumps.map(([cx, cy, rr]) => `<circle cx="${f1(cx)}" cy="${f1(cy)}" r="${f1(rr + 2.2)}" fill="#2a2825"/>`).join('');   // outline
      g += lumps.map(([cx, cy, rr]) => `<circle cx="${f1(cx)}" cy="${f1(cy)}" r="${f1(rr)}" fill="${mid}"/>`).join('');
      g += lumps.map(([cx, cy, rr]) => `<circle cx="${f1(cx + rr * 0.25)}" cy="${f1(cy + rr * 0.3)}" r="${f1(rr * 0.6)}" fill="${dark}"/>`).join('');
      g += lumps.slice(0, 3).map(([cx, cy, rr]) => `<circle cx="${f1(cx - rr * 0.3)}" cy="${f1(cy - rr * 0.32)}" r="${f1(rr * 0.38)}" fill="${light}"/>`).join('');
      s.push([t, `<g opacity="${Math.max(0, op).toFixed(2)}">${g}</g>`]);
    }
    return s.sort((a, b) => b[0] - a[0]).map(v => v[1]).join('');
  }
  // light gun smoke after a shot (3 frames)
  function muzzleSmokeArt(muzzle, k) {
    const r = [14, 22, 30][k], op = [0.8, 0.6, 0.35][k];
    return [[0, 0], [16, -8], [30, 4]].map(([dx, dy], i) => `<circle cx="${f1(muzzle[0] + 8 + dx * (1 + k * 0.6))}" cy="${f1(muzzle[1] + dy - k * 8)}" r="${f1(r * (1 - i * 0.2))}" fill="#bdb9ae" stroke="#6d6a62" stroke-width="2" opacity="${op}"/>`).join('');
  }

  // fixed frame, fitted once to the static model
  const W = 1000, H = 480;
  (function fit() {
    const pts = [[-3.35, 0, -1.5], [3.3, 0, 1.6], [-3.35, 0, 1.6], [3.3, 0, -1.5], [-2.5, 3.0, -0.95], [-0.45, 3.3, 0.25], [4.95, 2.12, 0.05]].map(P);
    OX = 40 - Math.min(...pts.map(p => p[0]));
    OY = H - 30 - Math.max(...pts.map(p => p[1]));
  })();

  function tankSVG(o = {}) {
    const { svg, muzzle } = build(o);
    const only = o.only;                                   // 'blood' | 'smoke' | 'splash' -> render just that overlay layer
    const f = o.flash === undefined ? -1 : o.flash;
    const g = P([0, 0, 0.25]);
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="100%" height="100%">
      <defs>
        <radialGradient id="gShadow" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#000" stop-opacity=".35"/><stop offset="1" stop-color="#000" stop-opacity="0"/></radialGradient>
        <radialGradient id="gSoot" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#15130e" stop-opacity=".85"/><stop offset=".55" stop-color="#2a261b" stop-opacity=".45"/><stop offset="1" stop-color="#2a261b" stop-opacity="0"/></radialGradient>
        <radialGradient id="gSmoke" cx=".45" cy=".45" r=".55"><stop offset="0" stop-color="#6d6a62"/><stop offset=".7" stop-color="#55534c" stop-opacity=".85"/><stop offset="1" stop-color="#55534c" stop-opacity="0"/></radialGradient>
        <radialGradient id="gFlash" cx=".25" cy=".5" r=".75"><stop offset="0" stop-color="#fffef2"/><stop offset=".25" stop-color="#ffe066"/><stop offset=".6" stop-color="#ff9a2a" stop-opacity=".85"/><stop offset="1" stop-color="#ff6a00" stop-opacity="0"/></radialGradient>
        <clipPath id="capClip"><path d="${path2(TRACK_OUT)} ${path2(TRACK_IN)}" clip-rule="evenodd"/></clipPath>
      </defs>
      ${only ? '' : `<ellipse cx="${f1(g[0] - 10)}" cy="${f1(g[1] - 6)}" rx="330" ry="60" fill="url(#gShadow)"/>${svg}`}
      ${!only || only === 'blood' ? bloodLayer(o) : ''}
      ${(!only || only === 'smoke') && o.smoke >= 0 ? smokeArt(o.smoke) : ''}
      ${(!only || only === 'splash') && o.splash >= 0 ? splashArt(o.splash) : ''}
      ${!only && o.msmoke >= 0 ? muzzleSmokeArt(muzzle, o.msmoke) : ''}
      ${!only && f >= 0 ? flashArt(muzzle[0], muzzle[1], f) : ''}
    </svg>`;
  }
  window.tankSVG = tankSVG;
  window.TANK_ANCHORS = () => ({ frame: [W, H], muzzle: build({}).muzzle.map(v => Math.round(v)) });
})();
