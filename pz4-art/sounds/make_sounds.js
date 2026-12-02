// Procedural sound effects for the Pz.Kpfw. IV mod (no external samples).
// Usage: node sounds/make_sounds.js   -> writes sounds/*.wav (44.1 kHz, 16-bit, mono)
const fs = require('fs'), path = require('path');
const SR = 44100, OUT = __dirname;
const ALL = {};

// ---------- helpers
let seed = 12345;
const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
const noise = () => rnd() * 2 - 1;
const buf = sec => new Float32Array(Math.round(sec * SR));
const env = (t, a, d) => (t < a ? t / a : Math.exp(-(t - a) / d));                 // attack, exp decay
function biquad(type, f, q = 0.7) {                                                  // RBJ cookbook
  const w = 2 * Math.PI * f / SR, c = Math.cos(w), s = Math.sin(w), al = s / (2 * q);
  let b0, b1, b2, a0, a1, a2;
  if (type === 'lp') { b0 = (1 - c) / 2; b1 = 1 - c; b2 = (1 - c) / 2; }
  if (type === 'hp') { b0 = (1 + c) / 2; b1 = -(1 + c); b2 = (1 + c) / 2; }
  if (type === 'bp') { b0 = al; b1 = 0; b2 = -al; }
  a0 = 1 + al; a1 = -2 * c; a2 = 1 - al;
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  return x => { const y = (b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2) / a0; x2 = x1; x1 = x; y2 = y1; y1 = y; return y; };
}
function echo(b, delay, fb, mix) {
  const d = Math.round(delay * SR), o = Float32Array.from(b);
  for (let i = d; i < o.length; i++) o[i] += o[i - d] * fb;
  for (let i = 0; i < o.length; i++) o[i] = b[i] * (1 - mix) + o[i] * mix;
  return o;
}
function clang(b, t0, freqs, decay, amp) {                                           // inharmonic metal ring
  const i0 = Math.round(t0 * SR);
  for (let i = i0; i < b.length; i++) {
    const t = (i - i0) / SR; let v = 0;
    freqs.forEach((f, k) => { v += Math.sin(2 * Math.PI * f * t) * Math.exp(-t / (decay * (1 - k * 0.12))) / (k + 1); });
    v += (t < 0.004 ? noise() * (1 - t / 0.004) : 0) * 1.5;                           // strike click
    b[i] += v * amp;
  }
}
function dcBlock(b) {                                                                // 1-pole high-pass ~15 Hz: removes DC offset (clicks)
  const R = 1 - 2 * Math.PI * 15 / SR; let x1 = 0, y1 = 0;
  for (let i = 0; i < b.length; i++) { const y = b[i] - x1 + R * y1; x1 = b[i]; y1 = y; b[i] = y; }
  return b;
}
function normalize(b, peak = 0.89) {
  dcBlock(b);
  let m = 0; for (const v of b) m = Math.max(m, Math.abs(v));
  if (m > 0) for (let i = 0; i < b.length; i++) b[i] *= peak / m;
  const fi = Math.round(0.003 * SR), fo = Math.min(b.length, Math.round(0.06 * SR)); // soft start + smooth tail -> no clicks
  for (let i = 0; i < fi; i++) b[i] *= i / fi;
  for (let i = 0; i < fo; i++) b[b.length - 1 - i] *= Math.pow(i / fo, 2);
  return b;
}
function loopify(b, xf = 0.25) {                                                     // crossfade the end into the start
  const n = Math.round(xf * SR), L = b.length - n, o = new Float32Array(L);
  for (let i = 0; i < L; i++) o[i] = b[i];
  for (let i = 0; i < n; i++) { const k = i / n; o[i] = b[i] * k + b[L + i] * (1 - k); }
  return o;
}
function save(name, b, loop = false) {
  if (!loop) b = normalize(b);
  else {                                                                              // loop: remove DC (constant -> loop stays seamless), scale
    let mean = 0; for (const v of b) mean += v / b.length;
    let m = 0; for (let i = 0; i < b.length; i++) { b[i] -= mean; m = Math.max(m, Math.abs(b[i])); }
    for (let i = 0; i < b.length; i++) b[i] *= 0.8 / m;
  }
  ALL[name] = b;
  const data = Buffer.alloc(44 + b.length * 2);
  data.write('RIFF', 0); data.writeUInt32LE(36 + b.length * 2, 4); data.write('WAVE', 8);
  data.write('fmt ', 12); data.writeUInt32LE(16, 16); data.writeUInt16LE(1, 20); data.writeUInt16LE(1, 22);
  data.writeUInt32LE(SR, 24); data.writeUInt32LE(SR * 2, 28); data.writeUInt16LE(2, 32); data.writeUInt16LE(16, 34);
  data.write('data', 36); data.writeUInt32LE(b.length * 2, 40);
  for (let i = 0; i < b.length; i++) data.writeInt16LE(Math.round(Math.max(-1, Math.min(1, b[i])) * 32767), 44 + i * 2);
  fs.writeFileSync(path.join(OUT, name), data);
  console.log(name, (b.length / SR).toFixed(2) + 's');
}

// ---------- 1. cannon shot: crack + low boom + rumble tail + echo
{
  const b = buf(2.2), lp = biquad('lp', 900), lp2 = biquad('lp', 180), hp = biquad('hp', 1500);
  let ph = 0;
  for (let i = 0; i < b.length; i++) {
    const t = i / SR;
    const crack = hp(noise()) * env(t, 0.001, 0.018) * 1.6;
    const f = 35 + 95 * Math.exp(-t / 0.09); ph += 2 * Math.PI * f / SR;
    const boom = Math.sin(ph) * env(t, 0.003, 0.35) * 1.3;
    const body = lp(noise()) * env(t, 0.002, 0.22) * 1.4;
    const rumble = lp2(noise()) * env(t, 0.05, 0.7) * 2.2;
    b[i] = Math.tanh((crack + boom + body + rumble) * 1.6);
  }
  save('tank_shot.wav', echo(b, 0.19, 0.16, 0.3));
}
// ---------- 2. reload: breech clank + shell ring
{
  const b = buf(1.1);
  clang(b, 0.05, [380, 1020, 1710, 2630], 0.07, 0.9);
  clang(b, 0.42, [520, 1380, 2290, 3410], 0.12, 0.7);
  clang(b, 0.62, [300, 760, 1490], 0.05, 1.0);
  save('tank_reload.wav', b);
}
// ---------- 3. engine idle loop (Maybach V12 rumble): integer cycles in 2 s + crossfade
function engine(sec, f0, amp, clatter) {
  const b = buf(sec + 0.25), lp = biquad('lp', 260), lpN = biquad('lp', 120), bp = biquad('bp', 2400, 3);
  let ph = 0;
  for (let i = 0; i < b.length; i++) {
    const t = i / SR, f = f0 * (1 + 0.015 * Math.sin(2 * Math.PI * 0.5 * t));
    ph += f / SR; const p = ph % 1;
    let firing = 0; for (let h = 1; h <= 10; h++) firing += Math.sin(2 * Math.PI * h * ph) / h * (h % 2 ? 1 : 0.6);
    const pulse = Math.exp(-p * 9) * 1.2;                                             // combustion thumps
    const am = 0.75 + 0.25 * Math.sin(2 * Math.PI * (f0 / 4) * t);
    let v = lp(firing * 0.6 + pulse) * am * amp + lpN(noise()) * 1.5;
    if (clatter) {                                                                     // track links: periodic metallic ticks + squeak
      const tp = (t * clatter) % 1;
      v += bp(noise()) * Math.exp(-tp * 40) * 0.9;
      v += Math.sin(2 * Math.PI * 1900 * t + Math.sin(2 * Math.PI * 3 * t) * 4) * 0.03 * (0.5 + 0.5 * Math.sin(2 * Math.PI * 0.5 * t));
    }
    b[i] = Math.tanh(v * 1.4);
  }
  dcBlock(b);
  return loopify(b, 0.25);
}
save('engine_idle_loop.wav', engine(2.0, 32, 1.0, 0), true);
save('engine_drive_loop.wav', engine(2.0, 48, 1.3, 10), true);
// ---------- 4. zombie hits the armour: dull thud + metal bonk
{
  const b = buf(0.8), lp = biquad('lp', 300);
  for (let i = 0; i < b.length; i++) { const t = i / SR; b[i] += (lp(noise()) * 3 + Math.sin(2 * Math.PI * 70 * t) * 0.8) * env(t, 0.002, 0.07); }
  clang(b, 0.004, [240, 610, 1150, 1890], 0.11, 0.55);
  save('zombie_hit_metal.wav', b);
}
// ---------- 5. blood splat: wet squelch (swept bandpass) + bubbly blips
{
  const b = buf(0.6);
  // time-varying band-pass (coefficients swept, filter state kept -> no clicks)
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < b.length; i++) {
    const t = i / SR, f = 1400 * Math.exp(-t / 0.12) + 260, q = 2.5;
    const w = 2 * Math.PI * f / SR, c = Math.cos(w), al = Math.sin(w) / (2 * q), a0 = 1 + al;
    const x = noise(), y = (al * x - al * x2 + 2 * c * y1 - (1 - al) * y2) / a0;
    x2 = x1; x1 = x; y2 = y1; y1 = y;
    b[i] = y * env(t, 0.003, 0.09) * 3;
  }
  [[0.03, 520], [0.07, 380], [0.12, 300], [0.18, 240]].forEach(([t0, f]) => {
    const i0 = Math.round(t0 * SR);
    for (let i = i0; i < Math.min(b.length, i0 + 0.06 * SR); i++) { const t = (i - i0) / SR; b[i] += Math.sin(2 * Math.PI * f * (1 - t * 4) * t) * env(t, 0.002, 0.018) * 0.6; }
  });
  save('blood_splat.wav', b);
}
// ---------- 6. damage hit: explosion boom + debris crackle + metal rattle
{
  const b = buf(1.8), lp = biquad('lp', 400), lp2 = biquad('lp', 90), hp = biquad('hp', 2500);
  for (let i = 0; i < b.length; i++) {
    const t = i / SR;
    const boom = lp(noise()) * env(t, 0.004, 0.25) * 2.5 + lp2(noise()) * env(t, 0.02, 0.6) * 4;
    const crackle = (rnd() < 0.002 * Math.exp(-t / 0.5) ? 1 : 0) * hp(noise()) * 6;
    b[i] = Math.tanh(boom + crackle);
  }
  clang(b, 0.05, [330, 870, 1510], 0.15, 0.4);
  clang(b, 0.3, [450, 1240], 0.08, 0.25);
  save('tank_damage.wav', echo(b, 0.21, 0.25, 0.3));
}

// ---------- embed all sounds as base64 WAV for gapless Web Audio playback from file:// (preview.html)
{
  const out = {};
  for (const n of Object.keys(ALL)) out[n.replace('.wav', '')] = fs.readFileSync(path.join(OUT, n)).toString('base64');
  fs.writeFileSync(path.join(OUT, 'sounds_data.js'), 'window.SOUND_DATA = ' + JSON.stringify(out) + ';\n');
  console.log('sounds_data.js', Object.keys(out).length, 'sounds');
}
