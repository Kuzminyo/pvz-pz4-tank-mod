// Extra art for the in-game mod (same cartoon style as tank.js): oil pump, oil drop, cards, oil bank, tank shell.
// modArt(name, params) -> SVG string. Each piece has its own fixed frame (see SIZES).
(function () {
  const OL = '#2a2410';
  const SIZES = { pump: [100, 100], drop: [36, 42], bank: [72, 86], card: [50, 70], shell: [26, 12], blank: [8, 8] };
  function shade(hex, k) {
    const n = parseInt(hex.slice(1), 16), c = [n >> 16, (n >> 8) & 255, n & 255].map(v => Math.max(0, Math.min(255, Math.round(v * k))));
    return '#' + c.map(v => v.toString(16).padStart(2, '0')).join('');
  }
  const f1 = n => (+n).toFixed(1);
  const drop = (cx, cy, s, sw = 2.5) => `
    <path d="M${cx},${cy - 17 * s} C${cx + 3 * s},${cy - 10 * s} ${cx + 13 * s},${cy - 2 * s} ${cx + 13 * s},${cy + 7 * s} A${13 * s},${13 * s} 0 0 1 ${cx - 13 * s},${cy + 7 * s} C${cx - 13 * s},${cy - 2 * s} ${cx - 3 * s},${cy - 10 * s} ${cx},${cy - 17 * s} Z"
      fill="#1d1a16" stroke="${OL}" stroke-width="${sw}" stroke-linejoin="round"/>
    <path d="M${cx + 7 * s},${cy + 3 * s} A${8 * s},${8 * s} 0 0 1 ${cx - 2 * s},${cy + 14 * s}" stroke="#3b362e" stroke-width="${3 * s}" fill="none" stroke-linecap="round"/>
    <ellipse cx="${cx - 5 * s}" cy="${cy + 2 * s}" rx="${3.2 * s}" ry="${5.5 * s}" fill="#d9d4c8" opacity=".85" transform="rotate(20 ${cx - 5 * s} ${cy + 2 * s})"/>
    <circle cx="${cx - 2.5 * s}" cy="${cy - 6 * s}" r="${1.6 * s}" fill="#fff" opacity=".8"/>`;

  function pump(frame) {                  // pumpjack, 8-frame rocking loop, sits in one lawn cell
    const a = Math.sin(frame / 8 * 2 * Math.PI) * 15, crank = frame / 8 * 360;
    const W = '#9b6a3a', Wd = '#6e4724', M = '#d1a23a', Md = '#9c7420', G = '#5e5b52';
    // wooden platform (seen slightly from above)
    let s = `<ellipse cx="50" cy="90" rx="44" ry="8" fill="#000" opacity=".2"/>
      <path d="M8,78 L92,78 L96,88 L4,88 Z" fill="${Wd}" stroke="${OL}" stroke-width="2.4" stroke-linejoin="round"/>
      <path d="M12,70 L88,70 L92,78 L8,78 Z" fill="${W}" stroke="${OL}" stroke-width="2.4" stroke-linejoin="round"/>
      ${[30, 50, 70].map(x => `<line x1="${x}" y1="70" x2="${x + 2}" y2="78" stroke="${OL}" stroke-width="1.6"/>`).join('')}`;
    // well head + barrel
    s += `<rect x="16" y="54" width="10" height="17" rx="2" fill="${G}" stroke="${OL}" stroke-width="2.2"/>
      <rect x="13" y="52" width="16" height="5" rx="2" fill="${shade(G, 1.3)}" stroke="${OL}" stroke-width="2"/>
      <rect x="74" y="50" width="16" height="21" rx="3" fill="#7a2b22" stroke="${OL}" stroke-width="2.2"/>
      <path d="M74,56 h16 M74,64 h16" stroke="${OL}" stroke-width="1.6"/><ellipse cx="82" cy="50" rx="8" ry="2.5" fill="#9a3a2f" stroke="${OL}" stroke-width="1.8"/>`;
    // A-frame (samson post)
    s += `<path d="M42,71 L52,30 L62,71" fill="none" stroke="${OL}" stroke-width="7" stroke-linejoin="round"/>
      <path d="M42,71 L52,30 L62,71" fill="none" stroke="${M}" stroke-width="4" stroke-linejoin="round"/>
      <path d="M46,56 L58,56" stroke="${OL}" stroke-width="5"/><path d="M46,56 L58,56" stroke="${Md}" stroke-width="2.5"/>`;
    // crank + counterweight (rotating) at the back
    const cr = crank * Math.PI / 180, cx = 66, cy = 60, px = cx + Math.cos(cr) * 7, py = cy + Math.sin(cr) * 7;
    s += `<circle cx="${cx}" cy="${cy}" r="8" fill="${G}" stroke="${OL}" stroke-width="2.2"/>
      <path d="M${cx},${cy} L${f1(px)},${f1(py)}" stroke="${OL}" stroke-width="6" stroke-linecap="round"/>
      <path d="M${cx},${cy} L${f1(px)},${f1(py)}" stroke="${shade(G, 1.4)}" stroke-width="3" stroke-linecap="round"/>`;
    // walking beam (rocks around the post top) with horse head on the left, pitman arm to the crank
    const beam = `<g transform="rotate(${f1(a)} 52 30)">
        <rect x="20" y="25" width="56" height="10" rx="3" fill="${M}" stroke="${OL}" stroke-width="2.4"/>
        <path d="M22,27 h50" stroke="${shade(M, 1.3)}" stroke-width="2" stroke-linecap="round"/>
        <path d="M20,22 Q8,24 9,38 Q10,46 18,48 L22,35 Z" fill="${M}" stroke="${OL}" stroke-width="2.4" stroke-linejoin="round"/>
        <circle cx="52" cy="30" r="3.5" fill="${G}" stroke="${OL}" stroke-width="1.8"/>
      </g>`;
    // pitman arm: from beam right end to crank pin
    const ar = a * Math.PI / 180, bx = 52 + Math.cos(ar) * 22 - Math.sin(ar) * 5, by = 30 + Math.sin(ar) * 22 + Math.cos(ar) * 5;
    s += `<path d="M${f1(bx)},${f1(by)} L${f1(px)},${f1(py)}" stroke="${OL}" stroke-width="5" stroke-linecap="round"/>
      <path d="M${f1(bx)},${f1(by)} L${f1(px)},${f1(py)}" stroke="${shade(G, 1.4)}" stroke-width="2.4" stroke-linecap="round"/>`;
    // polished rod from horse head down to the well head
    const hx = 52 + Math.cos(ar) * -32 - Math.sin(ar) * 12, hy = 30 + Math.sin(ar) * -32 + Math.cos(ar) * 12;
    s += `<path d="M${f1(hx)},${f1(hy)} L21,53" stroke="${OL}" stroke-width="3.4"/><path d="M${f1(hx)},${f1(hy)} L21,53" stroke="#c9c4b8" stroke-width="1.4"/>`;
    s += beam;
    return s;
  }

  function card(kind) {                   // seed-packet-like card, cost drawn by the game
    const bg = kind === 'pump' ? '#f3e7b9' : '#e9dfb8';
    let icon = '';
    if (kind === 'pump') icon = `<g transform="translate(3,6) scale(.44)">${pump(2)}</g>`;
    if (kind === 'tank') icon = `<image href="TANKICON" x="2" y="10" width="46" height="24"/>`;
    if (kind === 'gas') icon = `<g transform="translate(13,9)">
        <path d="M2,8 L8,2 L22,2 L24,4 L24,34 Q24,36 22,36 L4,36 Q2,36 2,34 Z" fill="#b8262a" stroke="${OL}" stroke-width="2.2" stroke-linejoin="round"/>
        <path d="M6,12 L20,30 M20,12 L6,30" stroke="#7d1518" stroke-width="2.4"/>
        <rect x="9" y="-2" width="8" height="5" rx="1.5" fill="#d0cbbf" stroke="${OL}" stroke-width="1.6"/>
        <path d="M5,6 L10,2" stroke="#e05a5c" stroke-width="2" stroke-linecap="round"/></g>`;
    if (kind === 'shells') icon = `<g transform="translate(8,8)">${[0, 1, 2].map(i => `<g transform="translate(${i * 11},${i % 2 ? 4 : 0})">
        <rect x="0" y="12" width="10" height="22" rx="1.5" fill="#c99a37" stroke="${OL}" stroke-width="1.8"/>
        <path d="M0,12 L0,8 Q5,-4 10,8 L10,12 Z" fill="#6b6a5a" stroke="${OL}" stroke-width="1.8" stroke-linejoin="round"/>
        <rect x="-1" y="30" width="12" height="4" rx="1" fill="#a87c25" stroke="${OL}" stroke-width="1.4"/>
        <path d="M2.5,14 v16" stroke="#f0cf7a" stroke-width="1.8" stroke-linecap="round"/></g>`).join('')}</g>`;
    return `<rect x="1.5" y="1.5" width="47" height="67" rx="5" fill="${bg}" stroke="${OL}" stroke-width="2.6"/>
      <rect x="4" y="4" width="42" height="44" rx="3" fill="${shade(bg, 0.86)}" stroke="${shade(bg, 0.6)}" stroke-width="1.2"/>
      ${icon}
      <rect x="4" y="51" width="42" height="15" rx="3" fill="#fbf6e3" stroke="${shade(bg, 0.6)}" stroke-width="1.2"/>
      ${kind === 'pump' ? `<circle cx="10" cy="58.5" r="4.6" fill="#ffd93b" stroke="#c98a12" stroke-width="1.4"/>` : `<g transform="translate(-6,0)">${drop(16, 58.5, 0.32, 1.4)}</g>`}`;
  }

  function bank() {                       // oil counter slot next to the seed bank (number drawn by the game)
    return `<rect x="2" y="2" width="68" height="82" rx="7" fill="#7b5230" stroke="${OL}" stroke-width="3"/>
      <rect x="7" y="7" width="58" height="50" rx="5" fill="#5c3a1e" stroke="${OL}" stroke-width="1.8"/>
      <rect x="9" y="61" width="54" height="19" rx="4" fill="#f5ecd2" stroke="${OL}" stroke-width="1.8"/>
      ${drop(36, 32, 1.05, 2.6)}`;
  }
  function shell() {
    return `<rect x="2" y="3" width="14" height="6" rx="1" fill="#c99a37" stroke="${OL}" stroke-width="1.6"/>
      <path d="M16,3 L20,3 Q25,6 20,9 L16,9 Z" fill="#6b6a5a" stroke="${OL}" stroke-width="1.6" stroke-linejoin="round"/>
      <path d="M4,4.5 h10" stroke="#f0cf7a" stroke-width="1.2"/>`;
  }

  function modArt(name, p = {}) {
    const [w, h] = SIZES[name];
    let body = '';
    if (name === 'pump') body = pump(p.frame || 0);
    if (name === 'drop') body = drop(18, 22, 1.0, 2.6);
    if (name === 'bank') body = bank();
    if (name === 'card') body = card(p.kind);
    if (name === 'shell') body = shell();
    return { w, h, svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}">${body}</svg>` };
  }
  window.modArt = modArt;
})();
