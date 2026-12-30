// flexOPT Lab — task 0: Bayes before inverting waves. 0a a speed camera (Doppler radar or average-speed section): data, forward equation,
// data and theory errors, prior, evidence ρ(d) = ∫ ρ(d|m) ρ(m) dm, posterior and decision. 0b Monte Carlo and Metropolis–Hastings on (speed, angle),
// with the jump rule chosen by the students. 0c a film of conditional realisations: all fit the points equally, their mean is the smooth map.
// Uses window.LabUI from lab-ui.js. Claude-authored.
(function () {
  'use strict';
  const $ = (s, r = document) => r.querySelector(s), U = () => window.LabUI, T = (a, b) => U().T(a, b), Tt = (a, b) => U().Tt(a, b);
  const INK = () => getComputedStyle(document.body).color, PANEL = () => { const e = $('.bay-v .plot'); return e ? getComputedStyle(e).backgroundColor : '#f3f6fa'; },
    LINE = () => { const e = $('.bay-v .plot'); return e ? getComputedStyle(e).borderTopColor : '#d5dde8'; }, MUTE = () => { const e = $('.ctl p.hint'); return e ? getComputedStyle(e).color : '#5a6678'; };
  function sizeCanvas(cv, h) { const w = Math.max(200, cv.parentElement.clientWidth), d = window.devicePixelRatio || 1; cv.width = Math.round(w * d); cv.height = Math.round(h * d); cv.style.height = h + 'px'; const c = cv.getContext('2d'); c.setTransform(d, 0, 0, d, 0, 0); return [c, w, h]; }
  const SEQ = [[13, 8, 135], [126, 3, 168], [204, 71, 120], [248, 149, 64], [240, 249, 33]];
  const seq = (t) => { t = Math.min(1, Math.max(0, t)) * (SEQ.length - 1); const i = Math.min(SEQ.length - 2, Math.floor(t)), f = t - i; return SEQ[i].map((a, k) => Math.round(a + f * (SEQ[i + 1][k] - a))); };
  const DIV = (t) => { t = Math.max(-1, Math.min(1, t)); return t < 0 ? [Math.round(255 + t * 212), Math.round(255 + t * 155), Math.round(255 + t * 65)] : [Math.round(255 - t * 25), Math.round(255 - t * 175), Math.round(255 - t * 190)]; };
  function rng(seed) { let s = (seed >>> 0) || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; }
  const gauss = (r) => { let u = 0; while (!u) u = r(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * r()); };
  const npdf = (x, m, s) => Math.exp(-0.5 * ((x - m) / s) ** 2) / (s * Math.sqrt(2 * Math.PI));
  const BLUE = '#2b8cbe', ORANGE = '#e8833a', RED = '#d6336c', GREEN = '#1a8f5a';
  const tick = () => new Promise(r => setTimeout(r, 0));

  // ---------------------------------------------------------------- state
  const S = { dev: 'doppler', vTrue: 96, snr: 0.5, T: 0.005, th0: 25, thTrue: 25, sth: 1, lim: 90, radar: 'fixe', prior: 'traffic', pm: 82, ps: 12,
    L: 2000, sT: 0.3, drift: 2, seed: 1, meas: null, rep: null,
    mc: { N: 3000, sthP: 6, res: null }, mh: { sv: 4, sth: 1.5, n: 4000, burn: 400, rule: 'metro', temp: 1, v0: 50, t0: 10, chain: null, playing: false },
    ga: { pop: 30, gens: 30, pm: 0.15, cx: 'uniform', tk: 3, elite: 2, noise: 3, dmin: 0, dmax: 120, hours: 'all', inc: [true, true], vpn: [true, true, true, true, true], nmax: 10,
      mom: [45, 20, 0, 3, 1], dad: [10, 9, 1, 1, 2], useParents: true, popu: null, hist: [], gen: 0, shown: false, running: false },
    fm: { npts: 25, len: 6, lenTrue: 6, cov: 'exp', noise: 0.1, seedTrue: 7, real: null, sum: null, n: 0, playing: false, shown: false } };
  const F0 = 24.125e9, CL = 3e8, FS = 40000;      // a generic K-band Doppler radar (24.125 GHz), beat signal sampled at 40 kHz
  // forward problems: Doppler shift of the beat signal (Hz), or travel time over the section (s)
  const gDop = (v, th) => 2 * F0 * (v / 3.6) * Math.cos(th * Math.PI / 180) / CL;
  const gSec = (v) => S.L / Math.max(v, 1e-3) * 3.6;
  const g = (v, th = S.th0) => S.dev === 'doppler' ? gDop(v, th) : gSec(v);
  const vOf = (d) => S.dev === 'doppler' ? d * CL * 3.6 / (2 * F0 * Math.cos(S.th0 * Math.PI / 180)) : 3.6 * S.L / d;      // the speed the device reports (inverse of g)
  // data error (one standard deviation, in the units of d): Cramér–Rao bound for the frequency of a sinusoid in noise, or the clock error
  const sigD = () => S.dev === 'doppler' ? Math.sqrt(12) / (2 * Math.PI * S.T) / (S.snr * Math.sqrt(S.T * FS)) : S.sT;
  // theory error: the angle is only known to ± σθ (Doppler), or the speed varies by ± drift % along the section (mean ≠ instantaneous)
  const sigTh = (v) => S.dev === 'doppler' ? gDop(v, S.th0) * Math.tan(S.th0 * Math.PI / 180) * S.sth * Math.PI / 180 : gSec(v) * S.drift / 100;
  const VG = Array.from({ length: 801 }, (_, k) => k * 0.25);      // speed grid 0–200 km/h
  function priorV(v) { if (S.prior === 'unif') return v >= 0 && v <= 200 ? 1 / 200 : 0; return v < 0 ? 0 : npdf(v, S.pm, S.ps); }
  const like = (d, v) => { const s = Math.hypot(sigD(), sigTh(v)); return npdf(d, g(v), s); };

  // ---------------------------------------------------------------- one measurement: the beat waveform and its picked frequency (or two time stamps)
  function waveform(v, r) { const n = Math.round(S.T * FS), f = gDop(v, S.thTrue), ph = 2 * Math.PI * r(), u = new Float64Array(n);
    for (let k = 0; k < n; k++) u[k] = Math.cos(2 * Math.PI * f * k / FS + ph) + gauss(r) / S.snr; return u; }
  function power(u, f) { let a = 0, b = 0; for (let k = 0; k < u.length; k++) { const w = 2 * Math.PI * f * k / FS; a += u[k] * Math.cos(w); b += u[k] * Math.sin(w); } return a * a + b * b; }
  function pickF(u) { const df = 1 / (3 * S.T); let bf = 0, bp = -1; for (let f = 200; f < 12000; f += df) { const p = power(u, f); if (p > bp) { bp = p; bf = f; } }
    let a = bf - df, b = bf + df; for (let it = 0; it < 30; it++) { const m1 = a + (b - a) * 0.382, m2 = a + (b - a) * 0.618; if (power(u, m1) > power(u, m2)) b = m2; else a = m1; } return 0.5 * (a + b); }
  function measure(seed) { const r = rng(seed * 7919 + 13);
    if (S.dev === 'doppler') { const u = waveform(S.vTrue, r); return { u, d: pickF(u) }; }
    const drift = 1 + S.drift / 100 * gauss(r), t = gSec(S.vTrue) * drift + S.sT * gauss(r); return { d: t }; }
  const meas = () => S.meas || (S.meas = measure(S.seed));
  async function repeat() { const out = []; for (let k = 0; k < 200; k++) { out.push(measure(S.seed * 1000 + k + 1).d); if (k % 20 === 19) await tick(); } S.rep = out; }

  // ---------------------------------------------------------------- the PDFs on the speed grid, and the decision
  function bayes1() { const d = meas().d, pr = VG.map(priorV), li = VG.map(v => like(d, v)), dv = 0.25;
    const ev = pr.reduce((s, p, k) => s + p * li[k] * dv, 0), post = pr.map((p, k) => p * li[k] / (ev || 1e-300));
    const pAbove = (x) => post.reduce((s, p, k) => s + (VG[k] > x ? p * dv : 0), 0);
    const vm = vOf(d), marg = S.radar === 'fixe' ? (vm <= 100 ? 5 : Math.ceil(0.05 * vm)) : (vm <= 100 ? 10 : Math.ceil(0.1 * vm)), vr = Math.floor(vm) - marg;
    let cum = 0, q = [null, null, null]; const qs = [0.025, 0.5, 0.975]; post.forEach((p, k) => { const c0 = cum; cum += p * dv; qs.forEach((qq, i) => { if (q[i] === null && cum >= qq) q[i] = VG[k]; }); });
    return { d, pr, li, ev, post, vm, marg, vr, flash: vr > S.lim, pLim: pAbove(S.lim), pVr: pAbove(vr), q }; }
  const dRange = () => { if (S.dev === 'doppler') return [0, gDop(200, S.th0) * 1.08]; const d = meas().d; return [Math.max(0, 3.6 * S.L / 200 * 0.9), Math.min(3.6 * S.L / 20, Math.max(d * 1.6, 3.6 * S.L / 40))]; };

  // ---------------------------------------------------------------- drawings for 0a
  function drawScene() { const cv = $('#bW'); if (!cv) return; const [c, W, H] = sizeCanvas(cv, 270); c.fillStyle = PANEL(); c.fillRect(0, 0, W, H); const m = meas();
    c.fillStyle = INK(); c.font = '12px Hanken Grotesk, sans-serif';
    const sw = Math.min(W * 0.42, 330), y0 = 34, rh = 120;      // left: the scene seen from above
    c.fillStyle = '#9aa3ad'; c.fillRect(10, y0 + 30, sw, 60); c.strokeStyle = '#fff'; c.setLineDash([10, 8]); c.beginPath(); c.moveTo(10, y0 + 60); c.lineTo(10 + sw, y0 + 60); c.stroke(); c.setLineDash([]);
    const car = (x, y, col) => { c.fillStyle = col; c.beginPath(); c.roundRect ? c.roundRect(x - 18, y - 9, 36, 18, 5) : c.rect(x - 18, y - 9, 36, 18); c.fill(); c.fillStyle = '#cfe8ff'; c.fillRect(x + 4, y - 7, 8, 14); };
    if (S.dev === 'doppler') { const rx = 10 + sw * 0.85, ry = y0 + 6, cx = 10 + sw * 0.4, cy = y0 + 75; car(cx, cy, '#e8833a');
      c.fillStyle = INK(); c.fillRect(rx - 6, ry - 6, 12, 12); c.fillText('📡', rx - 8, ry - 10);
      c.strokeStyle = 'rgba(214,51,108,.6)'; c.beginPath(); c.moveTo(rx, ry); c.lineTo(cx, cy); c.stroke();
      c.fillStyle = INK(); c.fillText(`θ = ${S.thTrue}°`, (rx + cx) / 2 + 6, (ry + cy) / 2 - 4); c.fillText(`v = ? → ${T('sens de la route', 'road direction')}`, 14, y0 + 110, sw); c.fillText('📷', rx + 10, ry + 6); }
    else { car(10 + sw * 0.5, y0 + 75, '#e8833a'); [0.12, 0.88].forEach((f, k) => { const x = 10 + sw * f; c.fillStyle = INK(); c.fillRect(x - 2, y0 + 20, 4, 80); c.fillText(`📷 ${k + 1}`, x - 14, y0 + 16); });
      c.fillText(`L = ${S.L} m`, 10 + sw * 0.4, y0 + 112); }
    c.fillStyle = MUTE(); c.font = '11px Hanken Grotesk, sans-serif';
    c.fillText(S.dev === 'doppler' ? T('vue de dessus · la photo identifie la voiture, le radar mesure la vitesse', 'top view · the photo identifies the car, the radar measures the speed') : T('vue de dessus · deux photos horodatées : t = L / v', 'top view · two time-stamped photos: t = L / v'), 10, y0 + 140, sw);
    const x1 = 30 + sw, w1 = W - x1 - 10;      // right: the data themselves
    if (S.dev === 'doppler') { const u = m.u, n = u.length, mx = Math.max(...u.map(Math.abs)), hh = 90;
      c.fillStyle = INK(); c.font = '12px Hanken Grotesk, sans-serif'; c.fillText(`${T('la donnée brute : le signal de battement', 'the raw data: the beat signal')} (${(S.T * 1000).toFixed(0)} ms)`, x1, 18, w1);
      c.strokeStyle = INK(); c.lineWidth = 0.8; c.beginPath(); const nn = Math.min(n, 400); for (let k = 0; k < nn; k++) c[k ? 'lineTo' : 'moveTo'](x1 + k / (nn - 1) * w1, 30 + hh / 2 - u[k] / mx * hh / 2); c.stroke();
      if (nn < n) { c.fillStyle = MUTE(); c.fillText(`(${T('premiers', 'first')} ${nn} ${T('échantillons', 'samples')})`, x1 + w1 - 140, 28); }
      const fmax = Math.max(gDop(200, S.th0), m.d * 1.3), NF = 300, ps = Array.from({ length: NF }, (_, k) => power(u, 200 + k / (NF - 1) * (fmax - 200))), pm = Math.max(...ps), y2 = 140, h2 = H - y2 - 30;
      c.fillStyle = INK(); c.fillText(T('son spectre et la fréquence pointée (la donnée d)', 'its spectrum and the picked frequency (the datum d)'), x1, y2 - 6, w1);
      c.strokeStyle = BLUE; c.beginPath(); ps.forEach((p, k) => c[k ? 'lineTo' : 'moveTo'](x1 + k / (NF - 1) * w1, y2 + h2 - p / pm * h2)); c.stroke();
      const xd = x1 + (m.d - 200) / (fmax - 200) * w1; c.strokeStyle = RED; c.lineWidth = 2; c.beginPath(); c.moveTo(xd, y2); c.lineTo(xd, y2 + h2); c.stroke(); c.lineWidth = 1;
      c.fillStyle = RED; c.fillText(`d = ${m.d.toFixed(0)} Hz`, Math.min(xd + 4, x1 + w1 - 80), y2 + 12); c.fillStyle = MUTE(); c.fillText(`0,2 – ${(fmax / 1000).toFixed(1)} kHz`, x1, y2 + h2 + 14); }
    else { c.fillStyle = INK(); c.font = '12px Hanken Grotesk, sans-serif'; c.fillText(T('les données : deux horodatages', 'the data: two time stamps'), x1, 18, w1);
      c.font = '20px Hanken Grotesk, sans-serif'; c.fillText(`t = ${m.d.toFixed(2)} s`, x1, 70); c.font = '12px Hanken Grotesk, sans-serif'; c.fillStyle = MUTE();
      c.fillText(`${T('erreur d\'horloge', 'clock error')} ± ${S.sT} s · ${T('vitesse variable le long du tronçon', 'speed varying along the section')} ± ${S.drift} %`, x1, 96, w1); }
    c.fillStyle = INK(); c.font = '12px Hanken Grotesk, sans-serif'; const v = vOf(m.d);
    c.fillText(`${T('vitesse affichée par l\'appareil', 'speed reported by the device')} : ${v.toFixed(1)} km/h`, 10, H - 10, W - 20); }
  function drawEq() { const cv = $('#bE'); if (!cv) return; const [c, W, H] = sizeCanvas(cv, 250); c.fillStyle = PANEL(); c.fillRect(0, 0, W, H); const L = 50, Tp = 30, w = W - L - 20, h = H - Tp - 40, [d0, d1] = dRange();
    const X = v => L + v / 200 * w, Y = d => Tp + h - (d - d0) / (d1 - d0) * h; c.strokeStyle = LINE(); c.strokeRect(L, Tp, w, h);
    c.fillStyle = INK(); c.font = '12px Hanken Grotesk, sans-serif'; c.fillText(S.dev === 'doppler' ? `d = g(m) : Δf = 2 f₀ v cos θ / c   (f₀ = 24,125 GHz, θ = ${S.th0}°)` : `d = g(m) : t = L / v   (L = ${S.L} m)`, L, 18, w);
    const curve = (th, col, dash) => { c.strokeStyle = col; c.lineWidth = 2; c.setLineDash(dash); c.beginPath(); for (let v = 1; v <= 200; v += 1) { const dd = S.dev === 'doppler' ? gDop(v, th) : gSec(v); const y = Y(dd); if (y < Tp - 2 || y > Tp + h + 2) { c.moveTo(X(v), Math.max(Tp, Math.min(Tp + h, y))); continue; } c.lineTo(X(v), y); } c.stroke(); c.setLineDash([]); c.lineWidth = 1; };
    curve(S.th0, RED, []); if (S.dev === 'doppler' && S.thTrue !== S.th0) curve(S.thTrue, ORANGE, [6, 4]);
    c.fillStyle = MUTE(); c.font = '11px Hanken Grotesk, sans-serif'; [0, 50, 100, 150, 200].forEach(v => c.fillText(String(v), X(v) - 8, Tp + h + 14)); c.fillText('m = v (km/h) →', L + w - 90, Tp + h + 28);
    c.fillText(S.dev === 'doppler' ? 'd (Hz)' : 'd (s)', 6, Tp + 10);
    if (S.dev === 'doppler' && S.thTrue !== S.th0) { c.fillStyle = ORANGE; c.fillText(`${T('angle réel', 'real angle')} ${S.thTrue}° : ${T('même v, autre d → l\'appareil se trompe de', 'same v, another d → the device is off by')} ${(100 * (Math.cos(S.thTrue * Math.PI / 180) / Math.cos(S.th0 * Math.PI / 180) - 1)).toFixed(1)} %`, L + 6, Tp + 14, w - 12); } }
  function drawHist() { const cv = $('#bH'); if (!cv) return; const [c, W, H] = sizeCanvas(cv, 200); c.fillStyle = PANEL(); c.fillRect(0, 0, W, H); c.fillStyle = INK(); c.font = '12px Hanken Grotesk, sans-serif';
    if (!S.rep) { c.fillStyle = MUTE(); c.fillText(T('« Refaire 200 mesures » : la même voiture, le même radar, d\'autres bruits.', '« Repeat 200 measurements »: the same car, the same radar, other noises.'), 12, 24, W - 24); return; }
    const r = S.rep, m = r.reduce((a, b) => a + b, 0) / r.length, sd = Math.sqrt(r.reduce((s, x) => s + (x - m) ** 2, 0) / (r.length - 1)), s0 = sigD(), lo = m - 4.5 * Math.max(sd, s0), hi = m + 4.5 * Math.max(sd, s0), nb = 30, bins = new Array(nb).fill(0);
    r.forEach(x => { const k = Math.floor((x - lo) / (hi - lo) * nb); if (k >= 0 && k < nb) bins[k]++; }); const L = 30, Tp = 24, w = W - 50, h = H - 60, bm = Math.max(...bins, 1);
    c.fillText(`${T('200 mesures répétées de d', '200 repeated measurements of d')} : ${T('moyenne', 'mean')} ${m.toFixed(S.dev === 'doppler' ? 0 : 2)}, ${T('écart-type', 'standard deviation')} ${sd.toPrecision(2)} · ${T('théorie (borne de Cramér–Rao / horloge)', 'theory (Cramér–Rao bound / clock)')} σ_d = ${s0.toPrecision(2)}`, 10, 16, W - 20);
    c.fillStyle = 'rgba(43,140,190,.5)'; bins.forEach((b, k) => c.fillRect(L + k / nb * w, Tp + h - b / bm * h, w / nb - 1, b / bm * h));
    c.strokeStyle = RED; c.lineWidth = 2; c.beginPath(); for (let k = 0; k <= 100; k++) { const x = lo + k / 100 * (hi - lo), y = npdf(x, m, s0) * r.length * (hi - lo) / nb; c[k ? 'lineTo' : 'moveTo'](L + k / 100 * w, Tp + h - y / bm * h); } c.stroke(); c.lineWidth = 1;
    c.fillStyle = MUTE(); c.font = '11px Hanken Grotesk, sans-serif'; c.fillText(lo.toFixed(S.dev === 'doppler' ? 0 : 2), L, Tp + h + 14); c.fillText(hi.toFixed(S.dev === 'doppler' ? 0 : 2), L + w - 40, Tp + h + 14);
    c.fillText(T('barres : les mesures · courbe rouge : ρ(d | m) de l\'erreur de mesure seule', 'bars: the measurements · red curve: ρ(d | m) from the measurement error alone'), L, Tp + h + 30, w); }
  // the joint plot: d against m, with the band ρ(d|m), the prior on top, ρ(d) on the right, the posterior below (what is drawn depends on the step)
  function drawJoint(mode) { const cv = $('#bJ'); if (!cv) return; const W0 = Math.max(200, cv.parentElement.clientWidth), [c, W, H] = sizeCanvas(cv, Math.min(520, Math.round(W0 * 0.75) + 120)); c.fillStyle = PANEL(); c.fillRect(0, 0, W, H);
    const R = bayes1(), side = mode >= 5 ? 80 : 0, top = mode >= 4 ? 60 : 0, bot = mode >= 6 ? 80 : 0, L = 54, Tp = 26 + top, w = W - L - 16 - side, h = H - Tp - 40 - bot, [d0, d1] = dRange();
    const X = v => L + v / 200 * w, Y = d => Tp + h - (d - d0) / (d1 - d0) * h, NX = 200, NY = 240, im = c.createImageData(NX, NY);
    let mx = 0; const val = []; for (let j = 0; j < NY; j++) { const d = d1 - (j + 0.5) / NY * (d1 - d0); for (let i = 0; i < NX; i++) { const v = (i + 0.5) / NX * 200; let p = like(d, v); if (mode >= 5) p *= priorV(v); else p *= Math.hypot(sigD(), sigTh(v)); val.push(p); if (p > mx) mx = p; } }
    val.forEach((p, q) => { const col = seq(Math.pow(p / (mx || 1), 0.5)), t = p / (mx || 1) < 0.003; im.data[q * 4] = t ? 255 : col[0]; im.data[q * 4 + 1] = t ? 255 : col[1]; im.data[q * 4 + 2] = t ? 255 : col[2]; im.data[q * 4 + 3] = t ? 0 : 255; });
    const tc = document.createElement('canvas'); tc.width = NX; tc.height = NY; tc.getContext('2d').putImageData(im, 0, 0); c.drawImage(tc, L, Tp, w, h); c.strokeStyle = LINE(); c.strokeRect(L, Tp, w, h);
    c.strokeStyle = '#fff'; c.lineWidth = 1.5; c.setLineDash([5, 4]); c.beginPath(); for (let v = 1; v <= 200; v++) { const y = Y(g(v)); if (y >= Tp && y <= Tp + h) c.lineTo(X(v), y); else c.moveTo(X(v), Math.max(Tp, Math.min(Tp + h, y))); } c.stroke(); c.setLineDash([]); c.lineWidth = 1;
    const yo = Y(R.d); if (mode >= 5 && yo >= Tp && yo <= Tp + h) { c.strokeStyle = RED; c.lineWidth = 2; c.beginPath(); c.moveTo(L, yo); c.lineTo(L + w + side, yo); c.stroke(); c.lineWidth = 1; c.fillStyle = RED; c.font = '11px Hanken Grotesk, sans-serif'; c.fillText(`d_obs`, L + 4, yo - 4); }
    c.fillStyle = INK(); c.font = '12px Hanken Grotesk, sans-serif';
    c.fillText(mode >= 5 ? T('ρ(d | m) ρ(m) : la probabilité jointe', 'ρ(d | m) ρ(m): the joint probability') : T('ρ(d | m) : erreur de mesure + erreur de théorie autour de d = g(m) (tirets)', 'ρ(d | m): measurement error + theory error around d = g(m) (dashes)'), L, 16, W - L - 10);
    c.fillStyle = MUTE(); c.font = '11px Hanken Grotesk, sans-serif'; [0, 50, 100, 150, 200].forEach(v => c.fillText(String(v), X(v) - 8, Tp + h + 14)); c.fillText('m = v (km/h)', L + w - 70, Tp + h + 28); c.fillText(S.dev === 'doppler' ? 'd (Hz)' : 'd (s)', 6, Tp + 10);
    if (mode >= 4) { const pm = Math.max(...R.pr, 1e-30); c.strokeStyle = GREEN; c.lineWidth = 2; c.beginPath(); R.pr.forEach((p, k) => c[k ? 'lineTo' : 'moveTo'](X(VG[k]), Tp - 8 - p / pm * (top - 18))); c.stroke(); c.lineWidth = 1;
      c.fillStyle = GREEN; c.fillText(`${T('a priori', 'prior')} ρ(m)`, L + 4, Tp - top + 12); }
    if (mode >= 5) { const NDs = 160, ev = []; for (let k = 0; k < NDs; k++) { const d = d0 + (k + 0.5) / NDs * (d1 - d0); let s = 0; for (let q = 0; q < VG.length; q += 2) s += like(d, VG[q]) * priorV(VG[q]) * 0.5; ev.push([d, s]); }
      const em = Math.max(...ev.map(e => e[1]), 1e-30); c.strokeStyle = BLUE; c.lineWidth = 2; c.beginPath(); ev.forEach(([d, s], k) => c[k ? 'lineTo' : 'moveTo'](L + w + 8 + s / em * (side - 16), Y(d))); c.stroke(); c.lineWidth = 1;
      c.fillStyle = BLUE; c.save(); c.translate(L + w + side - 4, Tp + h); c.rotate(-Math.PI / 2); c.fillText('ρ(d) = ∫ ρ(d|m) ρ(m) dm', 0, 0); c.restore(); }
    if (mode >= 6) { const yb = Tp + h + 36, pm = Math.max(...R.post, 1e-30); c.fillStyle = 'rgba(214,51,108,.25)'; c.beginPath(); c.moveTo(X(0), yb + bot - 12); R.post.forEach((p, k) => c.lineTo(X(VG[k]), yb + bot - 12 - p / pm * (bot - 20))); c.lineTo(X(200), yb + bot - 12); c.fill();
      c.strokeStyle = RED; c.lineWidth = 2; c.beginPath(); R.post.forEach((p, k) => c[k ? 'lineTo' : 'moveTo'](X(VG[k]), yb + bot - 12 - p / pm * (bot - 20))); c.stroke(); c.lineWidth = 1;
      const xl = X(S.lim); c.strokeStyle = INK(); c.setLineDash([4, 3]); c.beginPath(); c.moveTo(xl, Tp); c.lineTo(xl, yb + bot - 10); c.stroke(); c.setLineDash([]);
      c.fillStyle = INK(); c.fillText(`${T('limite', 'limit')} ${S.lim}`, xl + 3, yb + 4); c.fillStyle = RED; c.fillText(`${T('a posteriori', 'posterior')} ρ(m | d)`, L + 4, yb + 4); } }
  function verdict() { const el = $('#bOut'); if (!el) return; const R = bayes1(), pc = (x) => (x > 0.999 ? '> 99,9' : 100 * x < 0.1 && x > 0 ? '< 0,1' : (100 * x).toFixed(1)) + ' %';
    el.innerHTML = `<table><tr><td>${T('vitesse mesurée par l\'appareil', 'speed measured by the device')}</td><td><b>${R.vm.toFixed(1)} km/h</b></td></tr>
      <tr><td>${T('marge technique', 'technical margin')} (${S.radar === 'fixe' ? T('radar fixe', 'fixed radar') : T('radar mobile', 'mobile radar')})</td><td>${R.marg} km/h → ${T('vitesse retenue', 'speed retained')} <b>${R.vr} km/h</b></td></tr>
      <tr><td>${T('flashé ?', 'flashed?')} (${T('limite', 'limit')} ${S.lim} km/h)</td><td><b>${R.flash ? T('oui', 'yes') : T('non', 'no')}</b></td></tr>
      <tr><td>${T('a posteriori : intervalle à 95 %', 'posterior: 95 % interval')}</td><td>${R.q[0]} – ${R.q[2]} km/h (${T('médiane', 'median')} ${R.q[1]})</td></tr>
      <tr><td>P(v ${T('vraie', 'true')} > ${T('limite', 'limit')} | d)</td><td><b>${pc(R.pLim)}</b></td></tr>
      <tr><td>P(v ${T('vraie', 'true')} > ${T('vitesse retenue', 'speed retained')} | d)</td><td>${pc(R.pVr)}</td></tr>
      <tr><td>${T('vraie vitesse (cachée en vrai !)', 'true speed (hidden in real life!)')}</td><td>${S.vTrue} km/h</td></tr></table>
      <p class="hint">${T('Marge technique en France (arrêté du 4 juin 2009) : radar fixe 5 km/h jusqu\'à 100 km/h, 5 % au-delà ; radar mobile 10 km/h et 10 %.', 'Technical margin in France (decree of 4 June 2009): fixed radar 5 km/h up to 100 km/h, 5 % above; mobile radar 10 km/h and 10 %.')}</p>`; }

  // ---------------------------------------------------------------- 0b: two parameters (speed, angle), one Doppler datum; the angle is no longer a theory error but a parameter
  const PV = [30, 170], PT = [0, 50], NGV = 141, NGT = 101;
  const prior2 = (v, th) => (v < PV[0] || v > PV[1] || th < PT[0] || th > PT[1]) ? 0 : priorV(v) * npdf(th, S.th0, S.mc.sthP);
  const like2 = (v, th) => { if (S.dev !== 'doppler') return npdf(meas().d, gSec(v), Math.hypot(sigD(), gSec(v) * S.drift / 100)); const gg = gDop(v, th); return npdf(meas().d, gg, Math.hypot(sigD(), 0.01 * gg)); };      // 1 % of theory error left (speed not constant, other echoes)
  const post2 = (v, th) => prior2(v, th) * like2(v, th);
  let GRID = null; function grid2() { const key = [S.dev, S.seed, S.prior, S.pm, S.ps, S.mc.sthP, S.th0, S.thTrue, S.vTrue, S.snr, S.T, S.L, S.sT, S.drift].join(); if (GRID && GRID.key === key) return GRID;
    const P = new Float64Array(NGV * NGT); let mx = 0; for (let j = 0; j < NGT; j++) for (let i = 0; i < NGV; i++) { const v = PV[0] + i / (NGV - 1) * (PV[1] - PV[0]), th = PT[0] + j / (NGT - 1) * (PT[1] - PT[0]); const p = post2(v, th); P[i + j * NGV] = p; if (p > mx) mx = p; }
    const mv = new Float64Array(NGV); for (let i = 0; i < NGV; i++) for (let j = 0; j < NGT; j++) mv[i] += P[i + j * NGV]; const sm = mv.reduce((a, b) => a + b, 0) || 1; for (let i = 0; i < NGV; i++) mv[i] /= sm * (PV[1] - PV[0]) / (NGV - 1);
    let mean = 0, m2 = 0; for (let i = 0; i < NGV; i++) { const v = PV[0] + i / (NGV - 1) * (PV[1] - PV[0]), w = mv[i] * (PV[1] - PV[0]) / (NGV - 1); mean += w * v; m2 += w * v * v; }
    return (GRID = { key, P, mx, mv, mean, sd: Math.sqrt(Math.max(0, m2 - mean * mean)) }); }
  function runMC() { const r = rng(S.seed * 31 + S.mc.N), G = grid2(), pts = []; let acc = 0, Lmax = 0;
    const smp = []; for (let k = 0; k < S.mc.N; k++) { let v; if (S.prior === 'unif') v = PV[0] + r() * (PV[1] - PV[0]); else { do v = S.pm + S.ps * gauss(r); while (v < PV[0] || v > PV[1]); } const th = S.th0 + S.mc.sthP * gauss(r); smp.push([v, th, (th < PT[0] || th > PT[1]) ? 0 : like2(v, th)]); }
    for (const s of smp) Lmax = Math.max(Lmax, s[2]); for (const s of smp) { const a = r() < s[2] / (Lmax || 1); if (a) acc++; pts.push([s[0], s[1], a]); }
    S.mc.res = { pts, acc, N: S.mc.N }; }
  function runMH() { const r = rng(S.seed * 97 + S.mh.n + Math.round(S.mh.sv * 10)), ch = []; let v = S.mh.v0, th = S.mh.t0, p = post2(v, th), acc = 0;
    for (let k = 0; k < S.mh.n; k++) { const v1 = v + S.mh.sv * gauss(r), t1 = th + S.mh.sth * gauss(r), p1 = post2(v1, t1); let a;
      const ratio = p > 0 ? p1 / p : (p1 > 0 ? Infinity : 1);
      if (S.mh.rule === 'metro') a = r() < Math.min(1, ratio); else if (S.mh.rule === 'greedy') a = ratio >= 1; else if (S.mh.rule === 'temp') a = r() < Math.min(1, Math.pow(ratio, 1 / S.mh.temp)); else a = true;
      if (a) { v = v1; th = t1; p = p1; acc++; } ch.push([v, th, a]); }
    S.mh.chain = { ch, acc }; }
  function stats(ch, burn) { const xs = ch.slice(burn).map(c => c[0]); if (!xs.length) return null; const m = xs.reduce((a, b) => a + b, 0) / xs.length, sd = Math.sqrt(xs.reduce((s, x) => s + (x - m) ** 2, 0) / Math.max(1, xs.length - 1));
    let tau = 1; for (let lag = 1; lag < Math.min(500, xs.length / 2); lag++) { let s = 0; for (let k = 0; k + lag < xs.length; k++) s += (xs[k] - m) * (xs[k + lag] - m); const rho = s / ((xs.length - lag) * sd * sd || 1); if (rho < 0.05) break; tau += 2 * rho; }
    return { m, sd, n: xs.length, ess: xs.length / tau }; }
  function drawPlane(which) { const cv = $(which === 'mc' ? '#bM' : '#bR'); if (!cv) return; const [c, W, H] = sizeCanvas(cv, 380); c.fillStyle = PANEL(); c.fillRect(0, 0, W, H); const G = grid2();
    const pw = Math.min(W * (W < 600 ? 1 : 0.55), 520), ph = W < 600 ? 220 : H - 60, L = 44, Tp = 22, X = v => L + (v - PV[0]) / (PV[1] - PV[0]) * (pw - L - 6), Y = th => Tp + ph - (th - PT[0]) / (PT[1] - PT[0]) * ph;
    const im = c.createImageData(NGV, NGT); for (let j = 0; j < NGT; j++) for (let i = 0; i < NGV; i++) { const t = G.P[i + (NGT - 1 - j) * NGV] / (G.mx || 1), col = seq(Math.sqrt(t)), q = (j * NGV + i) * 4; im.data[q] = t < 0.002 ? 250 : col[0]; im.data[q + 1] = t < 0.002 ? 250 : col[1]; im.data[q + 2] = t < 0.002 ? 250 : col[2]; im.data[q + 3] = t < 0.002 ? 0 : 150; }
    const tc = document.createElement('canvas'); tc.width = NGV; tc.height = NGT; tc.getContext('2d').putImageData(im, 0, 0); c.drawImage(tc, L, Tp, pw - L - 6, ph); c.strokeStyle = LINE(); c.strokeRect(L, Tp, pw - L - 6, ph);
    c.fillStyle = MUTE(); c.font = '11px Hanken Grotesk, sans-serif'; [40, 80, 120, 160].forEach(v => c.fillText(String(v), X(v) - 8, Tp + ph + 14)); [0, 10, 20, 30, 40, 50].forEach(t => c.fillText(t + '°', 6, Y(t) + 4)); c.fillText('v (km/h)', pw - 60, Tp + ph + 28);
    c.fillStyle = INK(); c.font = '12px Hanken Grotesk, sans-serif'; c.fillText(T('a posteriori exact ρ(v, θ | d) (fond) et vos tirages', 'exact posterior ρ(v, θ | d) (background) and your samples'), L, 14, pw - L);
    let xs = [], acc = '', st2 = null;
    if (which === 'mc') { const R = S.mc.res; if (R) { for (const [v, th, a] of R.pts) { if (v < PV[0] || v > PV[1]) continue; c.fillStyle = a ? 'rgba(214,51,108,.8)' : 'rgba(120,130,140,.18)'; c.fillRect(X(v) - 1.5, Y(th) - 1.5, 3, 3); } xs = R.pts.filter(p => p[2]).map(p => p[0]); acc = `${R.acc} / ${R.N} ${T('acceptés', 'accepted')} (${(100 * R.acc / R.N).toFixed(1)} %)`; } }
    else { const R = S.mh.chain; if (R) { const ch = R.ch, b = Math.min(S.mh.burn, ch.length); c.strokeStyle = 'rgba(120,130,140,.5)'; c.beginPath(); ch.slice(0, b).forEach((p, k) => c[k ? 'lineTo' : 'moveTo'](X(p[0]), Y(p[1]))); c.stroke();
      c.strokeStyle = 'rgba(214,51,108,.45)'; c.beginPath(); ch.slice(b).forEach((p, k) => c[k ? 'lineTo' : 'moveTo'](X(p[0]), Y(p[1]))); c.stroke(); c.fillStyle = INK(); c.beginPath(); c.arc(X(S.mh.v0), Y(S.mh.t0), 4, 0, 7); c.fill();
      xs = ch.slice(b).map(p => p[0]); st2 = stats(ch, b); acc = `${T('taux d\'acceptation', 'acceptance rate')} ${(100 * R.acc / ch.length).toFixed(1)} % · ${T('rodage', 'burn-in')} ${b}`; } }
    // marginal of v: histogram of the samples against the exact marginal
    const x2 = W < 600 ? L : pw + 20, y2 = W < 600 ? Tp + ph + 44 : Tp, w2 = W < 600 ? W - L - 10 : W - pw - 30, h2 = W < 600 ? H - y2 - 40 : ph - 60;
    c.strokeStyle = LINE(); c.strokeRect(x2, y2, w2, h2); const nb = 40, bins = new Array(nb).fill(0); xs.forEach(v => { const k = Math.floor((v - PV[0]) / (PV[1] - PV[0]) * nb); if (k >= 0 && k < nb) bins[k]++; });
    const dens = bins.map(b => b / Math.max(1, xs.length) / ((PV[1] - PV[0]) / nb)), mx = Math.max(...G.mv, ...dens, 1e-9);
    c.fillStyle = 'rgba(214,51,108,.45)'; dens.forEach((d, k) => c.fillRect(x2 + k / nb * w2, y2 + h2 - d / mx * h2, w2 / nb - 1, d / mx * h2));
    c.strokeStyle = INK(); c.lineWidth = 2; c.beginPath(); G.mv.forEach((d, i) => c[i ? 'lineTo' : 'moveTo'](x2 + i / (NGV - 1) * w2, y2 + h2 - d / mx * h2)); c.stroke(); c.lineWidth = 1;
    c.fillStyle = INK(); c.font = '11px Hanken Grotesk, sans-serif'; c.fillText(T('ρ(v | d) : exact (trait), vos tirages (barres)', 'ρ(v | d): exact (line), your samples (bars)'), x2, y2 - 4, w2);
    c.fillStyle = MUTE(); c.fillText(acc, x2, y2 + h2 + 14, w2);
    const mm = xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : NaN; c.fillText(`${T('moyenne', 'mean')} : ${isNaN(mm) ? '—' : mm.toFixed(1)} (${T('exacte', 'exact')} ${G.mean.toFixed(1)})${st2 ? ` · ${T('échantillons indépendants ≈', 'independent samples ≈')} ${Math.round(st2.ess)}` : ''}`, x2, y2 + h2 + 28, w2);
    if (which === 'mh' && S.mh.chain && W >= 600) { const ch = S.mh.chain.ch, y3 = y2 + h2 + 40, h3 = H - y3 - 8; if (h3 > 30) { c.strokeStyle = LINE(); c.strokeRect(x2, y3, w2, h3); c.strokeStyle = BLUE; c.beginPath(); ch.forEach((p, k) => c[k ? 'lineTo' : 'moveTo'](x2 + k / (ch.length - 1) * w2, y3 + h3 - (p[0] - PV[0]) / (PV[1] - PV[0]) * h3)); c.stroke();
      const xb = x2 + Math.min(S.mh.burn, ch.length) / ch.length * w2; c.strokeStyle = INK(); c.setLineDash([3, 3]); c.beginPath(); c.moveTo(xb, y3); c.lineTo(xb, y3 + h3); c.stroke(); c.setLineDash([]); c.fillStyle = MUTE(); c.fillText(T('trace de v au fil des itérations', 'trace of v along the iterations'), x2 + 4, y3 + 12); } } }

  // ---------------------------------------------------------------- 0c: a film of conditional realisations (random field with an exponential or Gaussian covariance, conditioned by kriging)
  const NG = 48;
  const covF = (h, Lc) => S.fm.cov === 'gauss' ? Math.exp(-(h * h) / (Lc * Lc)) : Math.exp(-h / Lc);
  function unconditional(r, Lc) { const M = 300, ks = [], z = new Float64Array(NG * NG);      // spectral method: a sum of random cosines whose wavenumbers follow the spectral density of the covariance
    for (let m = 0; m < M; m++) { let k; if (S.fm.cov === 'gauss') { k = [gauss(r) * Math.SQRT2 / Lc, gauss(r) * Math.SQRT2 / Lc]; } else { const u = r(), kk = Math.sqrt(Math.pow(1 - u, -2) - 1) / Lc, a = 2 * Math.PI * r(); k = [kk * Math.cos(a), kk * Math.sin(a)]; } ks.push([k[0], k[1], 2 * Math.PI * r()]); }
    const A = Math.sqrt(2 / M); for (let j = 0; j < NG; j++) for (let i = 0; i < NG; i++) { let s = 0; for (const [kx, kz, ph] of ks) s += Math.cos(kx * i + kz * j + ph); z[i + j * NG] = A * s; } return z; }
  function solve(Aa, b) { const n = b.length, A = Aa.map(r => r.slice()), x = b.slice();      // Gaussian elimination with partial pivoting (n ≤ 80)
    for (let k = 0; k < n; k++) { let p = k; for (let i = k + 1; i < n; i++) if (Math.abs(A[i][k]) > Math.abs(A[p][k])) p = i; [A[k], A[p]] = [A[p], A[k]]; [x[k], x[p]] = [x[p], x[k]];
      for (let i = k + 1; i < n; i++) { const f = A[i][k] / A[k][k]; for (let j = k; j < n; j++) A[i][j] -= f * A[k][j]; x[i] -= f * x[k]; } }
    for (let k = n - 1; k >= 0; k--) { let s = x[k]; for (let j = k + 1; j < n; j++) s -= A[k][j] * x[j]; x[k] = s / A[k][k]; } return x; }
  let FM = null; function fmSetup() { const key = [S.fm.npts, S.fm.len, S.fm.lenTrue, S.fm.cov, S.fm.noise, S.fm.seedTrue].join(); if (FM && FM.key === key) return FM;
    const r = rng(S.fm.seedTrue * 101 + 3), truth = unconditional(r, S.fm.lenTrue), pts = [], used = new Set();
    while (pts.length < S.fm.npts) { const i = Math.floor(r() * NG), j = Math.floor(r() * NG); if (used.has(i + j * NG)) continue; used.add(i + j * NG); pts.push([i, j, truth[i + j * NG] + S.fm.noise * gauss(r)]); }
    const n = pts.length, Lc = S.fm.len, Cpp = pts.map(([i, j]) => pts.map(([a, b], q) => covF(Math.hypot(i - a, j - b), Lc) + (q === pts.findIndex(p => p[0] === i && p[1] === j) ? S.fm.noise ** 2 : 0)));
    // weights for every cell: w(x) = C_pp⁻¹ c_p(x); kriging mean and standard deviation
    const Wt = new Array(NG * NG), km = new Float64Array(NG * NG), ksd = new Float64Array(NG * NG), alpha = solve(Cpp, pts.map(p => p[2]));
    const Cinv = []; for (let q = 0; q < n; q++) { const e = new Array(n).fill(0); e[q] = 1; Cinv.push(solve(Cpp, e)); }
    for (let x = 0; x < NG * NG; x++) { const i = x % NG, j = Math.floor(x / NG), cp = pts.map(([a, b]) => covF(Math.hypot(i - a, j - b), Lc)), w = new Float64Array(n);
      for (let q = 0; q < n; q++) { let s = 0; for (let k = 0; k < n; k++) s += Cinv[q][k] * cp[k]; w[q] = s; } Wt[x] = w; km[x] = cp.reduce((s, c, k) => s + c * alpha[k], 0); ksd[x] = Math.sqrt(Math.max(0, 1 - cp.reduce((s, c, k) => s + c * w[k], 0))); }
    S.fm.sum = null; S.fm.n = 0; S.fm.real = null; return (FM = { key, truth, pts, Wt, km, ksd }); }
  function realisation() { const F = fmSetup(), r = rng(S.fm.seedTrue * 7 + 1000 + S.fm.n * 13 + 1), zu = unconditional(r, S.fm.len), res = F.pts.map(([i, j, d]) => d - zu[i + j * NG] - S.fm.noise * gauss(r)), z = new Float64Array(NG * NG);
    for (let x = 0; x < NG * NG; x++) { const w = F.Wt[x]; let s = 0; for (let q = 0; q < w.length; q++) s += w[q] * res[q]; z[x] = zu[x] + s; }
    const mis = F.pts.reduce((s, [i, j, d]) => s + ((z[i + j * NG] - d) / Math.max(S.fm.noise, 1e-3)) ** 2, 0) / F.pts.length;
    if (!S.fm.sum) S.fm.sum = new Float64Array(NG * NG); for (let x = 0; x < NG * NG; x++) S.fm.sum[x] += z[x]; S.fm.n++; S.fm.real = { z, mis }; }
  function fieldImg(c, x0, y0, s, f, div) { const im = c.createImageData(NG, NG); for (let x = 0; x < NG * NG; x++) { const col = div ? DIV(f[x] / 2.2) : seq(f[x]), q = x * 4; im.data[q] = col[0]; im.data[q + 1] = col[1]; im.data[q + 2] = col[2]; im.data[q + 3] = 255; }
    const t = document.createElement('canvas'); t.width = NG; t.height = NG; t.getContext('2d').putImageData(im, 0, 0); c.imageSmoothingEnabled = false; c.drawImage(t, x0, y0, s, s); c.imageSmoothingEnabled = true; }
  function drawFilm() { const cv = $('#bF'); if (!cv) return; const W0 = Math.max(200, cv.parentElement.clientWidth), nc = W0 < 560 ? 2 : 3, s = Math.floor((W0 - 20 - (nc - 1) * 10) / nc), nr = Math.ceil(6 / nc); const [c, W, H] = sizeCanvas(cv, nr * (s + 34) + 20); c.fillStyle = PANEL(); c.fillRect(0, 0, W, H);
    const F = fmSetup(), dots = (x0, y0) => { for (const [i, j, d] of F.pts) { c.fillStyle = '#000'; c.beginPath(); c.arc(x0 + (i + 0.5) / NG * s, y0 + (j + 0.5) / NG * s, 3.2, 0, 7); c.fill(); c.fillStyle = `rgb(${DIV(d / 2.2).join(',')})`; c.beginPath(); c.arc(x0 + (i + 0.5) / NG * s, y0 + (j + 0.5) / NG * s, 2.2, 0, 7); c.fill(); } };
    const mean = S.fm.sum ? Float64Array.from(S.fm.sum, v => v / S.fm.n) : null, blank = new Float64Array(NG * NG).fill(0);
    const panels = [[T('les données : quelques points', 'the data: a few points'), blank, true, true],
      [S.fm.real ? `${T('réalisation', 'realisation')} n° ${S.fm.n} · χ²/n = ${S.fm.real.mis.toFixed(2)}` : T('« Lecture » : une réalisation par image', '« Play »: one realisation per frame'), S.fm.real ? S.fm.real.z : blank, true, false],
      [mean ? `${T('moyenne de', 'mean of')} ${S.fm.n} ${T('réalisations', 'realisations')}` : T('moyenne des réalisations', 'mean of the realisations'), mean || blank, true, false],
      [T('krigeage (la moyenne exacte)', 'kriging (the exact mean)'), F.km, true, false], [T('écart-type a posteriori', 'posterior standard deviation'), F.ksd.map(v => v * 2.2), true, false],
      [S.fm.shown ? T('la vraie Terre', 'the true Earth') : T('la vraie Terre (cachée)', 'the true Earth (hidden)'), S.fm.shown ? F.truth : blank, true, false]];
    panels.forEach(([lab, f, dv, withDots], k) => { const x0 = 10 + (k % nc) * (s + 10), y0 = 18 + Math.floor(k / nc) * (s + 34); c.fillStyle = INK(); c.font = '11px Hanken Grotesk, sans-serif'; c.fillText(lab, x0, y0 - 4, s);
      if (k === 4) { const im = c.createImageData(NG, NG); for (let x = 0; x < NG * NG; x++) { const col = seq(F.ksd[x]), q = x * 4; im.data[q] = col[0]; im.data[q + 1] = col[1]; im.data[q + 2] = col[2]; im.data[q + 3] = 255; } const t = document.createElement('canvas'); t.width = NG; t.height = NG; t.getContext('2d').putImageData(im, 0, 0); c.imageSmoothingEnabled = false; c.drawImage(t, x0, y0, s, s); c.imageSmoothingEnabled = true; }
      else fieldImg(c, x0, y0, s, f, dv); c.strokeStyle = LINE(); c.strokeRect(x0, y0, s, s); if (withDots || k === 3) dots(x0, y0); }); }
  async function play() { if (S.fm.playing) { S.fm.playing = false; return; } S.fm.playing = true; U().rerender(); U().applyStepFilter(U().curStep());
    while (S.fm.playing && $('#bF') && !$('#bF').closest('[hidden]')) { realisation(); drawFilm(); await new Promise(r => setTimeout(r, 140)); }
    S.fm.playing = false; if ($('#bplay')) $('#bplay').textContent = Tt('Lecture ▶', 'Play ▶'); }


  // ---------------------------------------------------------------- 0d: a genetic algorithm for the cheapest Christmas train ticket (departure 23 December).
  // Genes: [days before departure D, hour of purchase, incognito 0/1, number of searches before buying, VPN country]. The weekday of purchase follows from D.
  // The price function is MADE UP for the exercise (it is not any railway's real pricing): the students search for its minimum without seeing it.
  const VPN = [['aucun', 'none'], ['France', 'France'], ['Allemagne', 'Germany'], ['Espagne', 'Spain'], ['Japon', 'Japan']];
  const WD = [['dim.', 'Sun'], ['lun.', 'Mon'], ['mar.', 'Tue'], ['mer.', 'Wed'], ['jeu.', 'Thu'], ['ven.', 'Fri'], ['sam.', 'Sat']];
  const weekday = (D) => { const d = new Date(Date.UTC(2026, 11, 23)); d.setUTCDate(d.getUTCDate() - D); return d.getUTCDay(); };
  const buyDate = (D) => { const d = new Date(Date.UTC(2026, 11, 23)); d.setUTCDate(d.getUTCDate() - D); return `${d.getUTCDate()}/${d.getUTCMonth() + 1}`; };
  function price(gn, r) { const [D, h, inc, n, vpn] = gn; if (D > 92) return 149;      // sales open 92 days before departure
    let p = 79 * (1 + 0.9 * Math.exp(-D / 9) + 0.25 * Math.max(0, (D - 75) / 17) ** 2);
    p *= [1.08, 1.0, 0.94, 0.97, 1.0, 1.06, 1.04][weekday(D)];
    p *= 1 + 0.06 * Math.cos(2 * Math.PI * (h - 20) / 24);
    if (!inc) p *= 1 + 0.035 * (n - 1);
    p *= [1, 1, inc ? 0.95 : 1.01, 1.02, 1.06][vpn];
    return Math.round((p + (r ? S.ga.noise * gauss(r) : 0)) * 100) / 100; }
  const PRICE_TEXT = ['prix = 79 € × [1 + 0,9 e^(−D/9) + 0,25 max(0, (D − 75)/17)²] (pas de vente à plus de 92 jours : 149 €) × jour d\'achat (mar. 0,94 … dim. 1,08) × [1 + 0,06 cos(2π (h − 20)/24)] × (sans navigation privée : 1 + 0,035 (n − 1)) × VPN (Allemagne 0,95 seulement en navigation privée, Japon 1,06) + bruit',
    'price = 79 € × [1 + 0.9 e^(−D/9) + 0.25 max(0, (D − 75)/17)²] (no sale more than 92 days ahead: 149 €) × purchase day (Tue 0.94 … Sun 1.08) × [1 + 0.06 cos(2π (h − 20)/24)] × (without private browsing: 1 + 0.035 (n − 1)) × VPN (Germany 0.95 only in private browsing, Japan 1.06) + noise'];
  const hoursOK = () => S.ga.hours === 'day' ? Array.from({ length: 13 }, (_, k) => k + 8) : S.ga.hours === 'night' ? [22, 23, 0, 1, 2, 3, 4, 5, 6] : Array.from({ length: 24 }, (_, k) => k);
  const allele = (k, r, cur) => { const G = S.ga; if (k === 0) return cur == null || r() < 0.3 ? G.dmin + Math.floor(r() * (G.dmax - G.dmin + 1)) : Math.max(G.dmin, Math.min(G.dmax, Math.round(cur + 8 * gauss(r))));
    if (k === 1) { const H = hoursOK(); return H[Math.floor(r() * H.length)]; } if (k === 2) { const I = [0, 1].filter(v => G.inc[v]); return I[Math.floor(r() * I.length)]; }
    if (k === 3) return 1 + Math.floor(r() * G.nmax); const V = [0, 1, 2, 3, 4].filter(v => G.vpn[v]); return V[Math.floor(r() * V.length)]; };
  const legal = (gn) => { const G = S.ga; return gn[0] >= G.dmin && gn[0] <= G.dmax && hoursOK().includes(gn[1]) && G.inc[gn[2]] && gn[3] <= G.nmax && G.vpn[gn[4]]; };
  let GAR = null; const gaR = () => GAR || (GAR = rng(S.seed * 1009 + 17));
  function gaInit() { const r = (GAR = rng(S.seed * 1009 + 17)), G = S.ga, pop = []; let id = 0;
    if (G.useParents) for (const [gn, who] of [[G.mom, 'mom'], [G.dad, 'dad']]) if (legal(gn)) pop.push({ gn: gn.slice(), id: id++, who, par: null, mut: [] });
    while (pop.length < G.pop) { const gn = [0, 1, 2, 3, 4].map(k => allele(k, r)); pop.push({ gn, id: id++, par: null, mut: [] }); }
    pop.forEach(o => { o.p = price(o.gn, r); }); pop.sort((a, b) => a.p - b.p); G.popu = pop; G.nextId = id; G.gen = 0; G.hist = [{ best: pop[0].p, mean: pop.reduce((s, o) => s + o.p, 0) / pop.length }]; G.snaps = [snap(pop)]; }
  const snap = (pop) => pop.map(o => ({ gn: o.gn.slice(), p: o.p, t: price(o.gn, null) }));
  // the true optimum: the hidden function without noise, tried on every possible ticket (121 × 24 × 2 × 10 × 5 = 290 400), in the whole space and in the students' gene pool
  let OPT = null; function optimum() { const G = S.ga, key = [G.dmin, G.dmax, G.hours, G.inc.join(), G.nmax, G.vpn.join()].join('|'); if (OPT && OPT.key === key) return OPT;
    let all = null, pool = null; for (let D = 0; D <= 120; D++) for (let h = 0; h < 24; h++) for (let inc = 0; inc < 2; inc++) for (let n = 1; n <= 10; n++) for (let v = 0; v < 5; v++) { const gn = [D, h, inc, n, v], p = price(gn, null);
      if (!all || p < all.p) all = { gn, p }; if (legal(gn) && (!pool || p < pool.p)) pool = { gn, p }; }
    return (OPT = { key, all, pool }); }
  function gaStep() { const G = S.ga, r = gaR(); if (!G.popu) gaInit(); const P = G.popu, pick = () => { let b = null; for (let k = 0; k < G.tk; k++) { const o = P[Math.floor(r() * P.length)]; if (!b || o.p < b.p) b = o; } return b; };
    const next = P.slice(0, G.elite).map(o => ({ ...o, gn: o.gn.slice(), elite: true }));
    while (next.length < G.pop) { const m = pick(), f = pick(), cut = 1 + Math.floor(r() * 4), gn = [0, 1, 2, 3, 4].map(k => G.cx === 'uniform' ? (r() < 0.5 ? m.gn[k] : f.gn[k]) : (k < cut ? m.gn[k] : f.gn[k])), mut = [];
      for (let k = 0; k < 5; k++) if (r() < G.pm) { gn[k] = allele(k, r, gn[k]); mut.push(k); }
      next.push({ gn, id: G.nextId++, par: [m.id, f.id], mut, elite: false }); }
    next.forEach(o => { o.p = price(o.gn, r); }); next.sort((a, b) => a.p - b.p); G.popu = next; G.gen++; G.hist.push({ best: next[0].p, mean: next.reduce((s, o) => s + o.p, 0) / next.length }); G.snaps.push(snap(next)); }
  async function gaRun() { const G = S.ga; if (G.running) { G.running = false; return; } G.running = true; if (!G.popu) gaInit();
    for (let k = 0; k < G.gens && G.running; k++) { gaStep(); drawGA(); drawEvo(); await new Promise(res => setTimeout(res, 60)); } G.running = false; drawGA(); }
  const geneTxt = (gn) => `J−${gn[0]} (${Tt(...WD[weekday(gn[0])])} ${buyDate(gn[0])}) · ${gn[1]} h · ${gn[2] ? Tt('privé', 'private') : Tt('normal', 'normal')} · ${gn[3]} ${Tt('rech.', 'search.')} · VPN ${Tt(...VPN[gn[4]])}`;
  function drawGA() { const cv = $('#bG'); if (!cv) return; const [c, W, H] = sizeCanvas(cv, 300); c.fillStyle = PANEL(); c.fillRect(0, 0, W, H); const G = S.ga; if (!G.popu) gaInit();
    const half = W < 600 ? W - 20 : (W - 30) / 2, L = 44, h = W < 600 ? 120 : H - 60, Tp = 24; c.fillStyle = INK(); c.font = '12px Hanken Grotesk, sans-serif';
    c.fillText(`${T('génération', 'generation')} ${G.gen} · ${T('meilleur prix', 'best price')} ${G.popu[0].p.toFixed(2)} €`, 10, 16, W - 20);
    const Hs = G.hist, mx = Math.max(...Hs.map(x => x.mean)), mn = Math.min(...Hs.map(x => x.best)), X = k => L + k / Math.max(1, Hs.length - 1) * (half - L), Y = v => Tp + h - (v - mn) / Math.max(1e-9, mx - mn) * h;
    c.strokeStyle = LINE(); c.strokeRect(L, Tp, half - L, h); [[x => x.mean, BLUE], [x => x.best, RED]].forEach(([f, col]) => { c.strokeStyle = col; c.lineWidth = 2; c.beginPath(); Hs.forEach((x, k) => c[k ? 'lineTo' : 'moveTo'](X(k), Y(f(x)))); c.stroke(); }); c.lineWidth = 1;
    c.fillStyle = MUTE(); c.font = '11px Hanken Grotesk, sans-serif'; c.fillText(`${mx.toFixed(0)} €`, 4, Tp + 8); c.fillText(`${mn.toFixed(0)} €`, 4, Tp + h); c.fillText(T('rouge : meilleur · bleu : moyenne de la population', 'red: best · blue: population mean'), L, Tp + h + 14, half - L);
    // population in the plane (days before, hour), coloured by price
    const x2 = W < 600 ? L : half + 30, y2 = W < 600 ? Tp + h + 40 : Tp, w2 = W < 600 ? W - L - 10 : W - half - 40, h2 = W < 600 ? H - y2 - 24 : h, ps = G.popu.map(o => o.p), pmx = Math.max(...ps), pmn = Math.min(...ps);
    if (h2 > 40) { c.strokeStyle = LINE(); c.strokeRect(x2, y2, w2, h2); for (const o of G.popu) { const t = (o.p - pmn) / Math.max(1e-9, pmx - pmn), col = seq(1 - t); c.fillStyle = `rgb(${col.join(',')})`; c.beginPath(); c.arc(x2 + o.gn[0] / 120 * w2, y2 + h2 - o.gn[1] / 23 * h2, o.gn[2] ? 5 : 3.5, 0, 7); c.fill(); if (o.gn[2]) { c.strokeStyle = INK(); c.stroke(); } }
      c.fillStyle = MUTE(); c.fillText(T('jours avant le départ →', 'days before departure →'), x2 + w2 - 140, y2 + h2 + 14); c.fillText(T('heure ↑ · cerclé : navigation privée · jaune : pas cher', 'hour ↑ · circled: private browsing · yellow: cheap'), x2, y2 - 4, w2); } }

  // evolution of the population, generation by generation
  function drawEvo() { const cv = $('#bG2'); if (!cv) return; const G = S.ga; if (!G.popu) gaInit(); const Sn = G.snaps, ng = Sn.length, O = optimum(), Wd = Math.max(200, cv.parentElement.clientWidth), one = Wd < 600;
    const ph = 130, nP = 5, [c, W, H] = sizeCanvas(cv, (one ? nP : Math.ceil(nP / 2)) * (ph + 40) + 20); c.fillStyle = PANEL(); c.fillRect(0, 0, W, H);
    const pw = one ? W - 60 : (W - 90) / 2, box = (q) => ({ x: 44 + (one ? 0 : (q % 2) * (pw + 46)), y: 24 + (one ? q : Math.floor(q / 2)) * (ph + 40) }), X = (b, g) => b.x + (ng > 1 ? g / (ng - 1) : 0.5) * pw;
    const title = (b, t) => { c.fillStyle = INK(); c.font = '11px Hanken Grotesk, sans-serif'; c.fillText(t, b.x, b.y - 6, pw); c.strokeStyle = LINE(); c.strokeRect(b.x, b.y, pw, ph); };
    const xlab = (b) => { c.fillStyle = MUTE(); c.font = '10px Hanken Grotesk, sans-serif'; c.fillText('0', b.x, b.y + ph + 12); c.fillText(`${T('génération', 'generation')} ${ng - 1}`, b.x + pw - 70, b.y + ph + 12); };
    // 1. every ticket of every generation (noisy price), best without noise, true optimum
    let b = box(0); title(b, T('prix de chaque billet par génération · vert : vrai optimum (sans bruit)', 'price of every ticket per generation · green: true optimum (no noise)')); xlab(b);
    const all = Sn.flat().map(o => o.p), srt = all.slice().sort((x, y) => x - y), pmx = Math.min(148, srt[Math.floor(0.95 * (srt.length - 1))] + 3), pmn = Math.min(O.all.p, ...all) - 2, Y = v => b.y + ph - (Math.min(pmx, v) - pmn) / (pmx - pmn) * ph;
    c.fillStyle = 'rgba(43,140,190,.35)'; Sn.forEach((pop, g) => pop.forEach(o => c.fillRect(X(b, g) - 1, Y(o.p) - 1, 2, 2)));
    c.strokeStyle = RED; c.lineWidth = 2; c.beginPath(); Sn.forEach((pop, g) => c[g ? 'lineTo' : 'moveTo'](X(b, g), Y(pop[0].t))); c.stroke(); c.lineWidth = 1;
    [[O.all.p, GREEN, []], [O.pool.p, GREEN, [5, 4]]].forEach(([v, col, dash]) => { c.strokeStyle = col; c.setLineDash(dash); c.beginPath(); c.moveTo(b.x, Y(v)); c.lineTo(b.x + pw, Y(v)); c.stroke(); c.setLineDash([]); });
    c.fillStyle = MUTE(); c.font = '10px Hanken Grotesk, sans-serif'; c.fillText(`${pmx.toFixed(0)} €`, b.x - 40, b.y + 8); c.fillText(`${pmn.toFixed(0)} €`, b.x - 40, b.y + ph);
    c.fillStyle = RED; c.fillText(T('rouge : vrai prix du meilleur', 'red: true price of the best'), b.x + 4, b.y + 12); if (O.pool.p > O.all.p + 0.005) { c.fillStyle = GREEN; c.fillText(T('tirets : optimum de votre réservoir', 'dashes: optimum of your gene pool'), b.x + 4, b.y + 24); }
    // 2–3. heat maps of the genes « days before » and « hour » along the generations
    const heat = (q, lab, nb, val, optv) => { const bb = box(q); title(bb, lab); xlab(bb); const cw = pw / Math.max(1, ng), rh = ph / nb;
      Sn.forEach((pop, g) => { const cnt = new Array(nb).fill(0); pop.forEach(o => { cnt[Math.min(nb - 1, val(o.gn))]++; }); cnt.forEach((n, k) => { if (!n) return; const col = seq(n / pop.length * 2.5); c.fillStyle = `rgb(${col.join(',')})`; c.fillRect(bb.x + g * cw, bb.y + ph - (k + 1) * rh, Math.ceil(cw), Math.ceil(rh)); }); });
      c.strokeStyle = GREEN; c.lineWidth = 2; c.setLineDash([5, 3]); const yo = bb.y + ph - (optv + 0.5) * rh; c.beginPath(); c.moveTo(bb.x, yo); c.lineTo(bb.x + pw, yo); c.stroke(); c.setLineDash([]); c.lineWidth = 1; return bb; };
    b = heat(1, T('gène « jours avant le départ » (0 en bas, 120 en haut) · vert : optimum', 'gene « days before departure » (0 at the bottom, 120 at the top) · green: optimum'), 25, gn => Math.floor(gn[0] / 5), Math.floor(O.pool.gn[0] / 5));
    b = heat(2, T('gène « heure » (0 h en bas, 23 h en haut) · vert : optimum', 'gene « hour » (0 h at the bottom, 23 h at the top) · green: optimum'), 24, gn => gn[1], O.pool.gn[1]);
    // 4. shares: private browsing, mean number of searches, VPN
    b = box(3); title(b, T('parts dans la population : navigation privée, VPN · recherches (moyenne / 10)', 'shares in the population: private browsing, VPN · searches (mean / 10)')); xlab(b);
    const VC = ['#888', '#3f6fd8', '#e8833a', '#c2185b', '#1a8f5a'], Yf = v => b.y + ph - v * ph;
    VC.forEach((col, v) => { c.strokeStyle = col; c.lineWidth = 1.5; c.beginPath(); Sn.forEach((pop, g) => c[g ? 'lineTo' : 'moveTo'](X(b, g), Yf(pop.filter(o => o.gn[4] === v).length / pop.length))); c.stroke(); });
    c.strokeStyle = INK(); c.lineWidth = 2.5; c.beginPath(); Sn.forEach((pop, g) => c[g ? 'lineTo' : 'moveTo'](X(b, g), Yf(pop.filter(o => o.gn[2]).length / pop.length))); c.stroke();
    c.setLineDash([2, 3]); c.beginPath(); Sn.forEach((pop, g) => c[g ? 'lineTo' : 'moveTo'](X(b, g), Yf(pop.reduce((s, o) => s + o.gn[3], 0) / pop.length / 10))); c.stroke(); c.setLineDash([]); c.lineWidth = 1;
    c.font = '10px Hanken Grotesk, sans-serif'; let lx = b.x + 4; [[INK(), Tt('privé', 'private')], ...VPN.map((v, k) => [VC[k], 'VPN ' + Tt(...v)])].forEach(([col, t]) => { c.fillStyle = col; c.fillText('■ ' + t, lx, b.y + ph + 24); lx += c.measureText('■ ' + t).width + 10; });
    // 5. diversity: distinct genomes, and the mean distance to the best
    b = box(4); title(b, T('diversité : génomes différents (trait) · distance moyenne au meilleur (tirets)', 'diversity: distinct genomes (line) · mean distance to the best (dashes)')); xlab(b);
    const dist = (a, q) => Math.abs(a[0] - q[0]) / 120 + Math.min(Math.abs(a[1] - q[1]), 24 - Math.abs(a[1] - q[1])) / 12 + (a[2] !== q[2]) + Math.abs(a[3] - q[3]) / 9 + (a[4] !== q[4]);
    c.strokeStyle = BLUE; c.lineWidth = 2; c.beginPath(); Sn.forEach((pop, g) => c[g ? 'lineTo' : 'moveTo'](X(b, g), b.y + ph - new Set(pop.map(o => o.gn.join())).size / pop.length * ph)); c.stroke();
    c.setLineDash([5, 3]); c.strokeStyle = ORANGE; c.beginPath(); Sn.forEach((pop, g) => c[g ? 'lineTo' : 'moveTo'](X(b, g), b.y + ph - pop.reduce((s, o) => s + dist(o.gn, pop[0].gn), 0) / pop.length / 5 * ph * 2)); c.stroke(); c.setLineDash([]); c.lineWidth = 1;
    c.fillStyle = MUTE(); c.font = '10px Hanken Grotesk, sans-serif'; c.fillText(T('100 % : tous différents · 0 : tous des clones', '100 %: all different · 0: all clones'), b.x + 4, b.y + 12); }
  // slices of the hidden function through the optimum (shown once the function is revealed)
  function drawLand() { const cv = $('#bG3'); if (!cv) return; const G = S.ga; if (!G.shown) { const [c, W, H] = sizeCanvas(cv, 40); c.fillStyle = PANEL(); c.fillRect(0, 0, W, H); c.fillStyle = MUTE(); c.font = '12px Hanken Grotesk, sans-serif'; c.fillText(T('« Révéler la fonction cachée » pour voir son paysage et son vrai minimum.', '« Reveal the hidden function » to see its landscape and its true minimum.'), 12, 24, W - 24); return; }
    const O = optimum(), best = G.popu ? G.popu[0].gn : O.all.gn, o = O.all.gn, Wd = Math.max(200, cv.parentElement.clientWidth), one = Wd < 600, ph = 120, [c, W, H] = sizeCanvas(cv, (one ? 4 : 2) * (ph + 44) + 20); c.fillStyle = PANEL(); c.fillRect(0, 0, W, H);
    const pw = one ? W - 60 : (W - 90) / 2, box = (q) => ({ x: 44 + (one ? 0 : (q % 2) * (pw + 46)), y: 24 + (one ? q : Math.floor(q / 2)) * (ph + 44) });
    const curve = (q, lab, xs, f, mark, best1, fmt) => { const b = box(q), vals = xs.map(f), mx = Math.max(...vals.filter(v => v < 149), o ? O.all.p + 1 : 0), mn = O.all.p - 1, Y = v => b.y + ph - (Math.min(mx, v) - mn) / (mx - mn) * ph, X = i => b.x + i / (xs.length - 1) * pw;
      c.fillStyle = INK(); c.font = '11px Hanken Grotesk, sans-serif'; c.fillText(lab, b.x, b.y - 6, pw); c.strokeStyle = LINE(); c.strokeRect(b.x, b.y, pw, ph);
      c.strokeStyle = BLUE; c.lineWidth = 2; c.beginPath(); vals.forEach((v, i) => c[i ? 'lineTo' : 'moveTo'](X(i), Y(v))); c.stroke(); c.lineWidth = 1;
      const im = xs.indexOf(mark), ib = xs.indexOf(best1); c.fillStyle = GREEN; c.beginPath(); c.arc(X(im), Y(vals[im]), 5, 0, 7); c.fill(); if (ib >= 0) { c.strokeStyle = RED; c.lineWidth = 2; c.beginPath(); c.arc(X(ib), Y(vals[ib]), 7, 0, 7); c.stroke(); c.lineWidth = 1; }
      c.fillStyle = MUTE(); c.font = '10px Hanken Grotesk, sans-serif'; c.fillText(fmt(xs[0]), b.x, b.y + ph + 12); c.fillText(fmt(xs[xs.length - 1]), b.x + pw - 30, b.y + ph + 12); c.fillText(`${mx.toFixed(0)} €`, b.x - 40, b.y + 8); c.fillText(`${mn.toFixed(0)} €`, b.x - 40, b.y + ph); };
    const at = (k, v) => { const g = o.slice(); g[k] = v; return price(g, null); };
    curve(0, T('prix selon les jours avant le départ (autres gènes à l\'optimum) · vert : optimum, rouge : votre meilleur', 'price vs days before departure (other genes at the optimum) · green: optimum, red: your best'), Array.from({ length: 121 }, (_, i) => i), D => at(0, D), o[0], best[0], v => 'J−' + v);
    curve(1, T('prix selon l\'heure d\'achat', 'price vs hour of purchase'), Array.from({ length: 24 }, (_, i) => i), h => at(1, h), o[1], best[1], v => v + ' h');
    curve(2, T('prix selon le nombre de recherches, navigation normale (avec la navigation privée, il ne change pas)', 'price vs number of searches, normal browsing (with private browsing it does not change)'), Array.from({ length: 10 }, (_, i) => i + 1), n => { const g = o.slice(); g[2] = 0; g[3] = n; return price(g, null); }, o[2] ? 1 : o[3], best[2] ? -1 : best[3], v => String(v));
    const b = box(3); c.fillStyle = INK(); c.font = '11px Hanken Grotesk, sans-serif'; c.fillText(T('prix selon le VPN : navigation normale (clair), privée (foncé)', 'price vs VPN: normal browsing (light), private (dark)'), b.x, b.y - 6, pw); c.strokeStyle = LINE(); c.strokeRect(b.x, b.y, pw, ph);
    const vals = [0, 1].map(inc => [0, 1, 2, 3, 4].map(v => { const g = o.slice(); g[2] = inc; g[3] = 1; g[4] = v; return price(g, null); })), mx = Math.max(...vals.flat()), mn = O.all.p - 2, bw = pw / 5;
    vals.forEach((row, inc) => row.forEach((v, k) => { c.fillStyle = inc ? '#2b8cbe' : 'rgba(43,140,190,.35)'; const hh = (v - mn) / (mx - mn) * ph; c.fillRect(b.x + k * bw + 6 + inc * (bw / 2 - 6), b.y + ph - hh, bw / 2 - 8, hh); }));
    c.fillStyle = MUTE(); c.font = '10px Hanken Grotesk, sans-serif'; VPN.forEach((v, k) => c.fillText(Tt(...v), b.x + k * bw + 6, b.y + ph + 12, bw - 8)); }
  function optText() { const O = optimum(), G = S.ga; if (!G.popu) gaInit(); const b = G.popu[0], bt = price(b.gn, null);
    return `<table><tr><td>${T('vrai optimum (fonction sans bruit, 290 400 billets essayés)', 'true optimum (noise-free function, 290,400 tickets tried)')}</td><td><b>${O.all.p.toFixed(2)} €</b> · ${geneTxt(O.all.gn)}</td></tr>
      ${O.pool.p > O.all.p + 0.005 ? `<tr><td>${T('optimum de votre réservoir de gènes', 'optimum of your gene pool')}</td><td><b>${O.pool.p.toFixed(2)} €</b> · ${geneTxt(O.pool.gn)}</td></tr>` : ''}
      <tr><td>${T('meilleur billet de l\'algorithme', 'best ticket of the algorithm')} (${T('génération', 'generation')} ${G.gen})</td><td>${T('prix affiché', 'displayed price')} ${b.p.toFixed(2)} € · ${T('vrai prix', 'true price')} <b>${bt.toFixed(2)} €</b> · ${T('écart à l\'optimum', 'gap to the optimum')} ${(bt - O.pool.p).toFixed(2)} €</td></tr></table>`; }
  function gaAll() { drawGA(); gaTable(); drawEvo(); drawLand(); }
  function gaTable() { const el = $('#bGt'); if (!el) return; const G = S.ga; if (!G.popu) gaInit(); const ids = new Map(G.popu.map(o => [o.id, o]));
    el.innerHTML = `<table><tr><th>#</th><th>${T('prix', 'price')}</th><th>${T('gènes', 'genes')}</th><th>${T('parents', 'parents')}</th></tr>` + G.popu.slice(0, 8).map((o, k) => {
      const g = geneTxt(o.gn).split(' · ').map((t, q) => o.mut.includes(q === 0 ? 0 : q) ? `<b style="color:${RED}">${t}</b>` : t).join(' · ');
      return `<tr><td>${k + 1}</td><td><b>${o.p.toFixed(2)} €</b></td><td>${g}</td><td>${o.who === 'mom' ? T('votre mère', 'your mother') : o.who === 'dad' ? T('votre père', 'your father') : o.elite ? T('élite (copiée)', 'elite (copied)') : o.par ? `${T('mère', 'mother')} n° ${o.par[0]}, ${T('père', 'father')} n° ${o.par[1]}` : T('au hasard', 'random')}</td></tr>`; }).join('') + `</table>
      <p class="hint">${T('En rouge : gènes mutés. Le prix est bruité : le même billet ne coûte pas toujours la même chose.', 'In red: mutated genes. The price is noisy: the same ticket does not always cost the same.')}</p>
      ${G.shown ? `<p class="hint"><b>${T('La fonction cachée (inventée pour l\'exercice) :', 'The hidden function (made up for the exercise):')}</b> ${Tt(...PRICE_TEXT)}</p>` + optText() : ''}`; }

  // ---------------------------------------------------------------- controls (data-step: which steps show them)
  function ctl() { const D = S.dev === 'doppler', sel = (id, opts, cur) => `<select id="${id}">${opts.map(([v, l]) => `<option value="${v}" ${String(v) === String(cur) ? 'selected' : ''}>${l}</option>`).join('')}</select>`;
    const rg = (id, lab, v, min, max, step, unit = '') => `<div class="f"><label for="${id}">${lab} : <b id="${id}v">${v}${unit}</b></label><input id="${id}" type="range" min="${min}" max="${max}" step="${step}" value="${v}"></div>`;
    return `<h2>${T('0 · Bayes avant les ondes', '0 · Bayes before the waves')}</h2>
      <div data-step="1 2 3 4 5 6 7 8"><div class="f"><label for="bdev">${T('Appareil', 'Device')}</label>${sel('bdev', [['doppler', Tt('radar Doppler (vitesse instantanée)', 'Doppler radar (instantaneous speed)')], ['section', Tt('radar tronçon (vitesse moyenne, t = L / v)', 'section control (mean speed, t = L / v)')]], S.dev)}</div></div>
      <div data-step="1 2 3 6">${rg('bvt', T('Vraie vitesse de la voiture', 'True speed of the car'), S.vTrue, 30, 170, 1, ' km/h')}</div>
      <div data-step="1 3">${D ? rg('bsnr', T('Rapport signal / bruit', 'Signal-to-noise ratio'), S.snr, 0.05, 2, 0.05) + rg('bT', T('Durée du signal', 'Signal duration'), S.T * 1000, 1, 20, 1, ' ms') : rg('bsT', T('Erreur d\'horloge', 'Clock error'), S.sT, 0.05, 2, 0.05, ' s')}
        <div class="row2"><button class="btn alt" id="bnew">${T('Nouvelle mesure', 'New measurement')}</button></div></div>
      <div data-step="2 3">${D ? rg('bth0', T('Angle supposé par l\'appareil θ', 'Angle assumed by the device θ'), S.th0, 10, 40, 1, '°') + rg('btht', T('Angle réel (la voiture change de voie…)', 'Real angle (the car changes lane…)'), S.thTrue, 10, 40, 1, '°') : rg('bL', T('Longueur du tronçon', 'Length of the section'), S.L, 500, 10000, 500, ' m')}</div>
      <div data-step="3">${D ? rg('bsth', T('Incertitude sur l\'angle σθ (erreur de théorie)', 'Uncertainty on the angle σθ (theory error)'), S.sth, 0, 5, 0.25, '°') : rg('bdr', T('Variation de vitesse sur le tronçon (erreur de théorie)', 'Speed variation along the section (theory error)'), S.drift, 0, 10, 0.5, ' %')}
        <div class="row2"><button class="btn alt" id="brep">${T('Refaire 200 mesures', 'Repeat 200 measurements')}</button></div></div>
      <div data-step="4 5 6 7 8"><div class="f"><label for="bpr">${T('A priori sur la vitesse', 'Prior on the speed')}</label>${sel('bpr', [['traffic', Tt('le trafic observé sur cette route (gaussienne)', 'the traffic observed on this road (Gaussian)')], ['unif', Tt('uniforme de 0 à 200 km/h', 'uniform from 0 to 200 km/h')]], S.prior)}</div>
        ${S.prior === 'traffic' ? rg('bpm', T('Moyenne du trafic', 'Mean of the traffic'), S.pm, 30, 150, 1, ' km/h') + rg('bps', T('Écart-type du trafic', 'Standard deviation of the traffic'), S.ps, 2, 40, 1, ' km/h') : ''}</div>
      <div data-step="6">${rg('blim', T('Vitesse limite', 'Speed limit'), S.lim, 30, 130, 10, ' km/h')}<div class="f"><label for="brad">${T('Type de radar', 'Type of radar')}</label>${sel('brad', [['fixe', Tt('fixe (marge 5 km/h ou 5 %)', 'fixed (margin 5 km/h or 5 %)')], ['mobile', Tt('mobile (marge 10 km/h ou 10 %)', 'mobile (margin 10 km/h or 10 %)')]], S.radar)}</div></div>
      <div data-step="7 8">${rg('bsp', T('A priori sur l\'angle : écart-type', 'Prior on the angle: standard deviation'), S.mc.sthP, 1, 15, 1, '°')}</div>
      <div data-step="7">${rg('bN', T('Nombre de tirages', 'Number of draws'), S.mc.N, 200, 20000, 200)}<div class="row2"><button class="btn" id="bmc">${T('Tirer au hasard', 'Draw at random')}</button></div></div>
      <div data-step="8"><div class="f"><label for="brule">${T('Règle du saut', 'Jump rule')}</label>${sel('brule', [['metro', Tt('Metropolis : accepter avec la probabilité min(1, ρ₁/ρ₀)', 'Metropolis: accept with probability min(1, ρ₁/ρ₀)')], ['greedy', Tt('glouton : accepter seulement si c\'est mieux', 'greedy: accept only if it is better')], ['temp', Tt('avec température : min(1, (ρ₁/ρ₀)^(1/T))', 'with temperature: min(1, (ρ₁/ρ₀)^(1/T))')], ['all', Tt('accepter toujours', 'always accept')]], S.mh.rule)}</div>
        ${S.mh.rule === 'temp' ? rg('btemp', T('Température T', 'Temperature T'), S.mh.temp, 0.25, 10, 0.25) : ''}
        ${rg('bsv', T('Taille du saut en vitesse', 'Jump size in speed'), S.mh.sv, 0.25, 40, 0.25, ' km/h')}${rg('bst', T('Taille du saut en angle', 'Jump size in angle'), S.mh.sth, 0.1, 15, 0.1, '°')}
        ${rg('bv0', T('Départ : vitesse', 'Start: speed'), S.mh.v0, 30, 170, 1, ' km/h')}${rg('bt0', T('Départ : angle', 'Start: angle'), S.mh.t0, 0, 50, 1, '°')}
        ${rg('bn', T('Itérations', 'Iterations'), S.mh.n, 200, 20000, 200)}${rg('bburn', T('Rodage (burn-in) écarté', 'Burn-in discarded'), S.mh.burn, 0, 5000, 100)}
        <div class="row2"><button class="btn" id="bmh">${T('Lancer la chaîne', 'Run the chain')}</button></div></div>
      <div data-step="9">${rg('bnp', T('Nombre de points de données', 'Number of data points'), S.fm.npts, 3, 80, 1)}${rg('blen', T('Longueur de corrélation de vos hypothèses', 'Correlation length of your hypotheses'), S.fm.len, 1, 20, 1, ' ' + Tt('mailles', 'cells'))}
        ${rg('blt', T('Longueur de corrélation de la vraie Terre', 'Correlation length of the true Earth'), S.fm.lenTrue, 1, 20, 1, ' ' + Tt('mailles', 'cells'))}
        <div class="f"><label for="bcov">${T('Covariance', 'Covariance')}</label>${sel('bcov', [['exp', Tt('exponentielle (rugueuse)', 'exponential (rough)')], ['gauss', Tt('gaussienne (lisse)', 'Gaussian (smooth)')]], S.fm.cov)}</div>
        ${rg('bnoi', T('Bruit sur les points', 'Noise on the points'), S.fm.noise, 0.01, 0.5, 0.01)}
        <div class="row2"><button class="btn" id="bplay">${S.fm.playing ? Tt('Pause ❚❚', 'Pause ❚❚') : Tt('Lecture ▶', 'Play ▶')}</button><button class="btn alt" id="breset">${T('Remettre la moyenne à zéro', 'Reset the mean')}</button></div>
        <div class="row2"><button class="btn alt" id="btruth">${S.fm.shown ? T('Cacher la vraie Terre', 'Hide the true Earth') : T('Montrer la vraie Terre', 'Show the true Earth')}</button><button class="btn alt" id="bnewt">${T('Nouvelle Terre', 'New Earth')}</button></div></div>
      <div data-step="10">${rg('gpop', T('Taille de la population', 'Population size'), S.ga.pop, 6, 80, 2)}${rg('ggen', T('Générations par lancement', 'Generations per run'), S.ga.gens, 1, 100, 1)}
        ${rg('gpm', T('Taux de mutation par gène', 'Mutation rate per gene'), S.ga.pm, 0, 0.6, 0.01)}
        <div class="f"><label for="gcx">${T('Croisement', 'Crossover')}</label>${sel('gcx', [['uniform', Tt('uniforme : chaque gène de la mère ou du père', 'uniform: each gene from the mother or the father')], ['onept', Tt('en un point : le début de la mère, la fin du père', 'one point: the start of the mother, the end of the father')]], S.ga.cx)}</div>
        ${rg('gtk', T('Sélection : taille du tournoi', 'Selection: tournament size'), S.ga.tk, 1, 8, 1)}${rg('gel', T('Élitisme : meilleurs copiés tels quels', 'Elitism: best copied as they are'), S.ga.elite, 0, 6, 1)}
        ${rg('gno', T('Bruit sur les prix', 'Noise on the prices'), S.ga.noise, 0, 15, 0.5, ' €')}
        <div class="f"><label>${T('Votre réservoir de gènes', 'Your gene pool')}</label>
          ${rg('gdmin', T('Jours avant le départ : au moins', 'Days before departure: at least'), S.ga.dmin, 0, 120, 1)}${rg('gdmax', T('Jours avant le départ : au plus', 'Days before departure: at most'), S.ga.dmax, 0, 120, 1)}
          ${sel('ghr', [['all', Tt('toutes les heures', 'all hours')], ['day', Tt('seulement de 8 h à 20 h', 'only 8 am to 8 pm')], ['night', Tt('seulement la nuit (22 h – 6 h)', 'only at night (10 pm – 6 am)')]], S.ga.hours)}
          <div class="two"><label class="ck"><input type="checkbox" data-ginc="0" ${S.ga.inc[0] ? 'checked' : ''}> ${T('navigation normale', 'normal browsing')}</label><label class="ck"><input type="checkbox" data-ginc="1" ${S.ga.inc[1] ? 'checked' : ''}> ${T('navigation privée', 'private browsing')}</label></div>
          ${rg('gnm', T('Recherches avant d\'acheter : au plus', 'Searches before buying: at most'), S.ga.nmax, 1, 10, 1)}
          <div style="display:flex;flex-wrap:wrap;gap:4px 10px">VPN : ${VPN.map((v, k) => `<label class="ck"><input type="checkbox" data-gvpn="${k}" ${S.ga.vpn[k] ? 'checked' : ''}> ${Tt(...v)}</label>`).join('')}</div></div>
        <div class="f"><label class="ck"><input type="checkbox" id="gpar" ${S.ga.useParents ? 'checked' : ''}> ${T('Mettre vos deux parents dans la population de départ', 'Put your two parents in the starting population')}</label>
          ${[['mom', T('Mère', 'Mother')], ['dad', T('Père', 'Father')]].map(([w, lab]) => `<div class="two" style="grid-template-columns:auto 1fr 1fr 1fr 1fr 1fr;gap:3px;align-items:center"><span>${lab}</span>
            <input type="number" min="0" max="120" value="${S.ga[w][0]}" data-gp="${w}" data-gk="0" title="J−" aria-label="J−">
            <input type="number" min="0" max="23" value="${S.ga[w][1]}" data-gp="${w}" data-gk="1" title="h" aria-label="h">
            <select data-gp="${w}" data-gk="2">${[0, 1].map(v => `<option value="${v}" ${S.ga[w][2] === v ? 'selected' : ''}>${v ? Tt('privé', 'private') : Tt('normal', 'normal')}</option>`).join('')}</select>
            <input type="number" min="1" max="10" value="${S.ga[w][3]}" data-gp="${w}" data-gk="3" title="n" aria-label="n">
            <select data-gp="${w}" data-gk="4">${VPN.map((v, k) => `<option value="${k}" ${S.ga[w][4] === k ? 'selected' : ''}>${Tt(...v)}</option>`).join('')}</select></div>`).join('')}
          <p class="hint">${T('jours avant le départ, heure, navigation, recherches, VPN', 'days before departure, hour, browsing, searches, VPN')}</p></div>
        <div class="row2"><button class="btn alt" id="gone">${T('Une génération', 'One generation')}</button><button class="btn" id="grun">${S.ga.running ? Tt('Pause ❚❚', 'Pause ❚❚') : T('Lancer', 'Run')}</button></div>
        <div class="row2"><button class="btn alt" id="gres">${T('Recommencer', 'Start again')}</button><button class="btn alt" id="gshow">${S.ga.shown ? T('Cacher la fonction', 'Hide the function') : T('Révéler la fonction cachée', 'Reveal the hidden function')}</button></div></div>`; }
  function viewHTML() { return `<div class="bay-v"><div class="plot" data-step="0 1"><canvas id="bW"></canvas></div><div class="plot" data-step="2"><canvas id="bE"></canvas></div><div class="plot" data-step="3"><canvas id="bH"></canvas></div>
      <div class="plot" data-step="3 4 5 6"><canvas id="bJ"></canvas></div><div class="out" id="bOut" data-step="6"></div>
      <div class="plot" data-step="7"><canvas id="bM"></canvas></div><div class="plot" data-step="8"><canvas id="bR"></canvas></div><div class="plot" data-step="9"><canvas id="bF"></canvas></div>
      <div class="plot" data-step="10"><canvas id="bG"></canvas></div><div class="out" id="bGt" data-step="10"></div>
      <div class="plot" data-step="10"><canvas id="bG2"></canvas></div><div class="plot" data-step="10"><canvas id="bG3"></canvas></div></div>`; }
  function style() { if ($('#bayCSS')) return; const s = document.createElement('style'); s.id = 'bayCSS'; s.textContent = `.bay-v{display:grid;gap:10px}.bay-v .plot canvas{display:block;width:100%}.bay-v [hidden]{display:none!important}`; document.head.appendChild(s); }
  function show() { style(); $('#view').className = 'view'; $('#view').innerHTML = viewHTML(); $('#vtitle').innerHTML = T('Bayes avant les ondes : un radar, des tirages, un film', 'Bayes before the waves: a radar, random draws, a film');
    const dl = $('#dl'); if (dl) dl.innerHTML = ''; U().setOut(''); U().applyStepFilter(U().curStep()); redraw(); }
  function redraw() { const k = U().curStep(), vis = (id) => { const e = $('#' + id); return e && !e.closest('[hidden]'); };
    if (vis('bW')) drawScene(); if (vis('bE')) drawEq(); if (vis('bH')) drawHist(); if (vis('bJ')) drawJoint(k); if (vis('bOut')) verdict(); if (vis('bM')) drawPlane('mc'); if (vis('bR')) drawPlane('mh'); if (vis('bF')) drawFilm(); if (vis('bG')) gaAll(); }
  function onStep() { if (S.fm.playing) S.fm.playing = false; S.ga.running = false; U().rerender(); U().applyStepFilter(U().curStep()); redraw(); }
  function bind() { const on = (id, ev, fn) => { const el = $('#' + id); if (el) el[ev] = fn; };
    const rng2 = (id, set, fmt = (v) => v, re = false) => on(id, 'oninput', e => { const v = +e.target.value; set(v); const o = $('#' + id + 'v'); if (o) o.textContent = fmt(v); if (re) { S.meas = null; S.rep = null; } redraw(); });
    on('bdev', 'onchange', e => { S.dev = e.target.value; S.meas = null; S.rep = null; S.mc.res = null; S.mh.chain = null; U().rerender(); U().applyStepFilter(U().curStep()); redraw(); });
    rng2('bvt', v => { S.vTrue = v; }, v => v + ' km/h', true); rng2('bsnr', v => { S.snr = v; }, v => v, true); rng2('bT', v => { S.T = v / 1000; }, v => v + ' ms', true); rng2('bsT', v => { S.sT = v; }, v => v + ' s', true);
    rng2('bth0', v => { S.th0 = v; }, v => v + '°'); rng2('btht', v => { S.thTrue = v; }, v => v + '°', true); rng2('bL', v => { S.L = v; }, v => v + ' m', true);
    rng2('bsth', v => { S.sth = v; }, v => v + '°'); rng2('bdr', v => { S.drift = v; }, v => v + ' %', true);
    on('bnew', 'onclick', () => { S.seed++; S.meas = null; S.rep = null; S.mc.res = null; S.mh.chain = null; redraw(); });
    on('brep', 'onclick', async () => { U().setStatus(Tt('200 mesures…', '200 measurements…')); await repeat(); U().setStatus(''); redraw(); });
    on('bpr', 'onchange', e => { S.prior = e.target.value; U().rerender(); U().applyStepFilter(U().curStep()); redraw(); }); rng2('bpm', v => { S.pm = v; }, v => v + ' km/h'); rng2('bps', v => { S.ps = v; }, v => v + ' km/h');
    rng2('blim', v => { S.lim = v; }, v => v + ' km/h'); on('brad', 'onchange', e => { S.radar = e.target.value; redraw(); });
    rng2('bsp', v => { S.mc.sthP = v; S.mc.res = null; S.mh.chain = null; }, v => v + '°'); rng2('bN', v => { S.mc.N = v; }, v => v);
    on('bmc', 'onclick', () => { runMC(); redraw(); });
    on('brule', 'onchange', e => { S.mh.rule = e.target.value; U().rerender(); U().applyStepFilter(U().curStep()); });
    rng2('btemp', v => { S.mh.temp = v; }); rng2('bsv', v => { S.mh.sv = v; }, v => v + ' km/h'); rng2('bst', v => { S.mh.sth = v; }, v => v + '°');
    rng2('bv0', v => { S.mh.v0 = v; }, v => v + ' km/h'); rng2('bt0', v => { S.mh.t0 = v; }, v => v + '°'); rng2('bn', v => { S.mh.n = v; }); rng2('bburn', v => { S.mh.burn = v; });
    on('bmh', 'onclick', () => { runMH(); redraw(); });
    const fmr = (id, set, fmt) => on(id, 'oninput', e => { set(+e.target.value); const o = $('#' + id + 'v'); if (o) o.textContent = fmt(+e.target.value); FM = null; S.fm.sum = null; S.fm.n = 0; S.fm.real = null; drawFilm(); });
    fmr('bnp', v => { S.fm.npts = v; }, v => v); fmr('blen', v => { S.fm.len = v; }, v => v + ' ' + Tt('mailles', 'cells')); fmr('blt', v => { S.fm.lenTrue = v; }, v => v + ' ' + Tt('mailles', 'cells')); fmr('bnoi', v => { S.fm.noise = v; }, v => v);
    on('bcov', 'onchange', e => { S.fm.cov = e.target.value; FM = null; drawFilm(); });
    on('bplay', 'onclick', () => play()); on('breset', 'onclick', () => { S.fm.sum = null; S.fm.n = 0; S.fm.real = null; drawFilm(); });
    on('btruth', 'onclick', () => { S.fm.shown = !S.fm.shown; U().rerender(); U().applyStepFilter(U().curStep()); drawFilm(); });
    on('bnewt', 'onclick', () => { S.fm.seedTrue++; FM = null; drawFilm(); });
    const gaRe = () => { S.ga.popu = null; gaAll(); };
    const grg = (id, set, fmt = v => v, reset = false) => on(id, 'oninput', e => { set(+e.target.value); const o = $('#' + id + 'v'); if (o) o.textContent = fmt(+e.target.value); if (reset) gaRe(); });
    grg('gpop', v => { S.ga.pop = v; }, v => v, true); grg('ggen', v => { S.ga.gens = v; }); grg('gpm', v => { S.ga.pm = v; }); grg('gtk', v => { S.ga.tk = v; }); grg('gel', v => { S.ga.elite = v; }); grg('gno', v => { S.ga.noise = v; }, v => v + ' €');
    grg('gdmin', v => { S.ga.dmin = Math.min(v, S.ga.dmax); }, v => v, true); grg('gdmax', v => { S.ga.dmax = Math.max(v, S.ga.dmin); }, v => v, true); grg('gnm', v => { S.ga.nmax = v; }, v => v, true);
    on('gcx', 'onchange', e => { S.ga.cx = e.target.value; }); on('ghr', 'onchange', e => { S.ga.hours = e.target.value; gaRe(); });
    for (const el of document.querySelectorAll('[data-ginc]')) el.onchange = () => { S.ga.inc[+el.dataset.ginc] = el.checked; if (!S.ga.inc.some(Boolean)) { S.ga.inc[+el.dataset.ginc] = true; el.checked = true; } gaRe(); };
    for (const el of document.querySelectorAll('[data-gvpn]')) el.onchange = () => { S.ga.vpn[+el.dataset.gvpn] = el.checked; if (!S.ga.vpn.some(Boolean)) { S.ga.vpn[+el.dataset.gvpn] = true; el.checked = true; } gaRe(); };
    on('gpar', 'onchange', e => { S.ga.useParents = e.target.checked; gaRe(); });
    for (const el of document.querySelectorAll('[data-gp]')) el.onchange = () => { const lim = [[0, 120], [0, 23], [0, 1], [1, 10], [0, 4]][+el.dataset.gk]; S.ga[el.dataset.gp][+el.dataset.gk] = Math.max(lim[0], Math.min(lim[1], Math.round(+el.value) || 0)); gaRe(); };
    on('gone', 'onclick', () => { gaStep(); gaAll(); });
    on('grun', 'onclick', async () => { const was = S.ga.running; const b = $('#grun'); if (b) b.textContent = was ? Tt('Lancer', 'Run') : Tt('Pause ❚❚', 'Pause ❚❚'); await gaRun(); gaAll(); const b2 = $('#grun'); if (b2) b2.textContent = Tt('Lancer', 'Run'); });
    on('gres', 'onclick', () => { S.seed++; GAR = null; gaRe(); }); on('gshow', 'onclick', () => { S.ga.shown = !S.ga.shown; U().rerender(); U().applyStepFilter(U().curStep()); gaAll(); }); }

  // ---------------------------------------------------------------- steps and sheet
  function steps() { const P = (fr, en) => `<p>${T(fr, en)}</p>`, L = (it) => `<ul>${it.map(([fr, en]) => `<li>${T(fr, en)}</li>`).join('')}</ul>`;
    return [
      { title: Tt('Le principe', 'The idea'), html: P('Avant d\'inverser des ondes, Bayes sur un problème que tout le monde connaît : un radar flashe une voiture. Les données sont le signal radar (une forme d\'onde !) et la photo ; le paramètre du modèle est la vitesse.', 'Before inverting waves, Bayes on a problem everyone knows: a radar flashes a car. The data are the radar signal (a waveform!) and the photo; the model parameter is the speed.')
          + `<p class="eq">ρ(m | d) = ρ(d | m) ρ(m) / ρ(d),   ρ(d) = ∫ ρ(d | m) ρ(m) dm</p>` + P('0a (étapes 1 à 6) : chaque morceau de cette formule, un par un. 0b (étapes 7 et 8) : quand on ne peut plus tout calculer, on tire au hasard (Monte Carlo, Metropolis–Hastings). 0c (étape 9) : le film des réalisations. 0d (étape 10) : un algorithme génétique pour le billet de train de Noël le moins cher.', '0a (steps 1 to 6): each piece of this formula, one by one. 0b (steps 7 and 8): when everything can no longer be computed, draw at random (Monte Carlo, Metropolis–Hastings). 0c (step 9): the film of realisations. 0d (step 10): a genetic algorithm for the cheapest Christmas train ticket.') },
      { section: Tt('0a · Le radar flasheur', '0a · The speed camera'), title: Tt('Les données', 'The data'), html: P('Le radar envoie une onde à 24 GHz ; l\'écho de la voiture revient décalé en fréquence (effet Doppler). Mélangé à l\'onde émise, il donne un signal de battement : c\'est la donnée brute. On en tire une donnée d : la fréquence du pic du spectre. La photo, elle, sert à identifier la voiture, pas à mesurer la vitesse.', 'The radar sends a wave at 24 GHz; the echo of the car comes back shifted in frequency (Doppler effect). Mixed with the emitted wave, it gives a beat signal: that is the raw data. From it we take one datum d: the frequency of the peak of the spectrum. The photo identifies the car, it does not measure the speed.')
          + L([['Baissez le rapport signal / bruit et la durée : le pic reste-t-il net ?', 'Lower the signal-to-noise ratio and the duration: does the peak stay sharp?'], ['Passez au radar tronçon : les données sont deux horodatages, d = t.', 'Switch to the section control: the data are two time stamps, d = t.']]) },
      { section: Tt('0a · Le radar flasheur', '0a · The speed camera'), title: Tt('L\'équation', 'The equation'), html: P('Le problème direct d = g(m) : Δf = 2 f₀ v cos θ / c pour le Doppler, t = L / v pour le tronçon. Chaque équation a ses limites :', 'The forward problem d = g(m): Δf = 2 f₀ v cos θ / c for the Doppler, t = L / v for the section. Each equation has its limits:')
          + L([['v ≪ c, vitesse constante pendant la mesure, une seule cible (pas l\'écho d\'un camion voisin).', 'v ≪ c, constant speed during the measurement, a single target (not the echo of a nearby truck).'], ['Effet cosinus : l\'appareil suppose l\'angle θ. Si la voiture change de voie, l\'angle réel diffère : environ 1 % de vitesse par degré.', 'Cosine effect: the device assumes the angle θ. If the car changes lane, the real angle differs: about 1 % of speed per degree.'], ['Tronçon : t = L / v donne la vitesse moyenne, pas la vitesse à chaque instant.', 'Section: t = L / v gives the mean speed, not the speed at each moment.']]) },
      { section: Tt('0a · Le radar flasheur', '0a · The speed camera'), title: Tt('Erreurs : données et théorie', 'Errors: data and theory'), html: P('Refaites 200 fois la même mesure : les d se dispersent, c\'est l\'erreur de mesure (en rouge, la borne théorique). Mais la théorie aussi est imparfaite (l\'angle n\'est connu qu\'à σθ près) : ρ(d | m) n\'est pas une courbe d = g(m) mais une bande autour d\'elle.', 'Repeat the same measurement 200 times: the d scatter, that is the measurement error (in red, the theoretical bound). But the theory is imperfect too (the angle is only known to within σθ): ρ(d | m) is not a curve d = g(m) but a band around it.')
          + L([['Laquelle domine ici : l\'erreur de mesure ou l\'erreur de théorie ?', 'Which one dominates here: the measurement error or the theory error?'], ['Pourquoi la bande s\'élargit-elle pour les grandes vitesses ?', 'Why does the band widen for high speeds?']]) },
      { section: Tt('0a · Le radar flasheur', '0a · The speed camera'), title: Tt('L\'a priori', 'The prior'), html: P('ρ(m) : ce qu\'on sait de la vitesse avant la mesure. Ici, la distribution des vitesses du trafic sur cette route, ou rien (uniforme). En vert au-dessus du graphe.', 'ρ(m): what is known about the speed before the measurement. Here, the distribution of the speeds of the traffic on this road, or nothing (uniform). In green above the graph.')
          + P('Est-il juste qu\'un conducteur soit jugé en partie sur la vitesse des autres ? Gardez la question pour l\'étape 6.', 'Is it fair that a driver is judged partly on the speed of the others? Keep the question for step 6.') },
      { section: Tt('0a · Le radar flasheur', '0a · The speed camera'), title: Tt('ρ(d) = ∫ ρ(d|m) ρ(m) dm', 'ρ(d) = ∫ ρ(d|m) ρ(m) dm'), html: P('Multipliez la bande ρ(d | m) par ρ(m) colonne par colonne : c\'est la probabilité jointe ρ(d, m). En sommant chaque ligne sur toutes les vitesses, on obtient ρ(d) (en bleu à droite) : la probabilité d\'observer chaque donnée, toutes vitesses confondues. C\'est le dénominateur de Bayes.', 'Multiply the band ρ(d | m) by ρ(m) column by column: that is the joint probability ρ(d, m). Summing each row over all speeds gives ρ(d) (in blue on the right): the probability of observing each datum, whatever the speed. It is the denominator of Bayes.')
          + L([['Changez l\'a priori : comment ρ(d) change-t-il ?', 'Change the prior: how does ρ(d) change?'], ['La ligne rouge d_obs est-elle dans une zone où ρ(d) est grand ? Sinon, que dire de vos hypothèses ?', 'Is the red line d_obs in a region where ρ(d) is large? If not, what can be said about your hypotheses?']]) },
      { section: Tt('0a · Le radar flasheur', '0a · The speed camera'), title: Tt('A posteriori et décision', 'Posterior and decision'), html: P('Coupez la probabilité jointe le long de la ligne d_obs et divisez par ρ(d) : c\'est l\'a posteriori ρ(m | d) (en rouge). De là, P(v > limite | d).', 'Cut the joint probability along the line d_obs and divide by ρ(d): that is the posterior ρ(m | d) (in red). From it, P(v > limit | d).')
          + L([['La loi retire une marge fixe (5 km/h ou 5 %) à la vitesse mesurée. Comparez avec l\'intervalle a posteriori : la marge couvre-t-elle l\'incertitude ?', 'The law removes a fixed margin (5 km/h or 5 %) from the measured speed. Compare with the posterior interval: does the margin cover the uncertainty?'], ['Mettez un angle réel différent de l\'angle supposé : l\'a posteriori est-il encore juste ?', 'Set a real angle different from the assumed one: is the posterior still right?'], ['Prenez l\'a priori uniforme : la décision change-t-elle ?', 'Take the uniform prior: does the decision change?']]) },
      { section: Tt('0b · Monte Carlo et Metropolis–Hastings', '0b · Monte Carlo and Metropolis–Hastings'), title: Tt('Monte Carlo', 'Monte Carlo'), html: P('Maintenant l\'angle n\'est plus une erreur de théorie mais un second paramètre : m = (v, θ). Une seule donnée (avec 1 % d\'erreur de théorie restante) pour deux inconnues : l\'a posteriori est une crête (v cos θ ≈ constante) que seul l\'a priori sur θ borne.', 'Now the angle is no longer a theory error but a second parameter: m = (v, θ). One datum (with 1 % of theory error left) for two unknowns: the posterior is a ridge (v cos θ ≈ constant) bounded only by the prior on θ.')
          + P('Monte Carlo par rejet : tirer m dans l\'a priori, l\'accepter avec la probabilité ρ(d | m) / max ρ(d | m). Les points acceptés suivent l\'a posteriori. Combien en garde-t-on ? Que se passe-t-il avec un a priori large ?', 'Rejection Monte Carlo: draw m from the prior, accept it with probability ρ(d | m) / max ρ(d | m). The accepted points follow the posterior. How many are kept? What happens with a wide prior?') },
      { section: Tt('0b · Monte Carlo et Metropolis–Hastings', '0b · Monte Carlo and Metropolis–Hastings'), title: Tt('Metropolis–Hastings', 'Metropolis–Hastings'), html: P('Une marche au hasard : de m₀, proposer m₁ = m₀ + un saut, l\'accepter avec la probabilité min(1, ρ(m₁ | d) / ρ(m₀ | d)). Ni ρ(d) ni la normalisation ne sont nécessaires : seulement des rapports.', 'A random walk: from m₀, propose m₁ = m₀ + a jump, accept it with probability min(1, ρ(m₁ | d) / ρ(m₀ | d)). Neither ρ(d) nor the normalisation is needed: only ratios.')
          + L([['Sauts trop petits, trop grands : taux d\'acceptation, nombre d\'échantillons indépendants ?', 'Jumps too small, too large: acceptance rate, number of independent samples?'], ['Règle gloutonne : la chaîne trouve le maximum mais n\'échantillonne plus. Pourquoi ?', 'Greedy rule: the chain finds the maximum but no longer samples. Why?'], ['Accepter toujours : que décrit alors la chaîne ? Et une température T > 1 ?', 'Always accept: what does the chain describe then? And a temperature T > 1?'], ['Partez loin (v = 160, θ = 45°) : combien d\'itérations de rodage faut-il écarter ?', 'Start far away (v = 160, θ = 45°): how many burn-in iterations must be discarded?']]) },
      { section: Tt('0c · Le film des réalisations', '0c · The film of realisations'), title: Tt('Le film des réalisations', 'The film of realisations'), html: P('Quelques points mesurés dans un champ (une carte de vitesse, une teneur…). Chaque image du film est une réalisation du champ, tirée de vos hypothèses (covariance, longueur de corrélation) et passant par les points : toutes expliquent les données aussi bien (χ²/n ≈ 1).', 'A few points measured in a field (a velocity map, a grade…). Each frame of the film is a realisation of the field, drawn from your hypotheses (covariance, correlation length) and passing through the points: all explain the data equally well (χ²/n ≈ 1).')
          + L([['La moyenne des réalisations converge vers la carte lisse du krigeage. Mais la moyenne n\'est aucune des réalisations : la vraie Terre ressemble-t-elle plutôt à la moyenne ou à une réalisation ?', 'The mean of the realisations converges to the smooth kriging map. But the mean is none of the realisations: does the true Earth look more like the mean or like a realisation?'], ['Une longueur de corrélation fausse (différente de la vraie Terre) : que deviennent les réalisations et l\'écart-type ?', 'A wrong correlation length (different from the true Earth): what becomes of the realisations and of the standard deviation?'], ['Lien avec SeLFiE : une image lisse de tomographie est une moyenne ; une propriété (rugosité, bord) se lit sur les réalisations.', 'Link with SeLFiE: a smooth tomography image is a mean; a property (roughness, edge) is read on the realisations.']]) },
      { section: Tt('0d · Algorithme génétique', '0d · Genetic algorithm'), title: Tt('Algorithme génétique : le billet de Noël', 'Genetic algorithm: the Christmas ticket'), html: P('Départ le 23 décembre. Un billet est un individu ; ses gènes : combien de jours avant le départ on achète (donc quel jour de la semaine), à quelle heure, en navigation privée ou non, après combien de recherches, avec quel VPN. Le prix vient d\'une fonction cachée, inventée pour l\'exercice (ce n\'est pas la vraie tarification d\'une compagnie), et un peu bruitée.', 'Departure on 23 December. A ticket is an individual; its genes: how many days before departure it is bought (hence which weekday), at what time, in private browsing or not, after how many searches, with which VPN. The price comes from a hidden function, made up for the exercise (it is not any company\'s real pricing), and slightly noisy.')
          + L([['À chaque génération : sélection par tournoi (les moins chers gagnent), croisement d\'une mère et d\'un père, mutations au hasard, élitisme.', 'At each generation: tournament selection (the cheapest win), crossover of a mother and a father, random mutations, elitism.'], ['Choisissez vos parents et votre réservoir de gènes : excluez la navigation privée, ou n\'achetez que de jour. Trouvez-vous encore le minimum ?', 'Choose your parents and your gene pool: exclude private browsing, or buy only during the day. Do you still find the minimum?'], ['Sans mutation, avec beaucoup de mutations, sans élitisme : que se passe-t-il ?', 'Without mutation, with many mutations, without elitism: what happens?'], ['Avec le bruit sur les prix, le « meilleur » billet est-il vraiment le meilleur ? Comparez avec la fonction cachée.', 'With the noise on the prices, is the « best » ticket really the best? Compare with the hidden function.'], ['Connaît-on le vrai optimum ? Ici oui : sans bruit, on peut essayer les 290 400 billets possibles. En vrai, c\'est impossible, d\'où l\'algorithme. Suivez génération par génération comment les gènes convergent, et quand la diversité s\'effondre.', 'Do we know the true optimum? Here yes: without noise, all 290,400 possible tickets can be tried. For real, it is impossible, hence the algorithm. Follow generation by generation how the genes converge, and when the diversity collapses.']]) },
      { report: true, title: Tt('Compte rendu', 'Report'), html: L([['Écrivez la formule de Bayes pour le radar et nommez chaque terme avec vos mots, unités comprises.', 'Write Bayes\' formula for the radar and name each term in your own words, units included.'], ['Une situation où la marge légale ne suffit pas, et une où elle est très prudente.', 'A situation where the legal margin is not enough, and one where it is very cautious.'], ['Monte Carlo par rejet contre Metropolis–Hastings : coût, efficacité, ce qu\'il faut connaître de ρ.', 'Rejection Monte Carlo against Metropolis–Hastings: cost, efficiency, what must be known about ρ.'], ['Pourquoi la carte moyenne est-elle plus lisse que toutes les réalisations ? Qu\'est-ce que cela dit d\'une image de tomographie ?', 'Why is the mean map smoother than all the realisations? What does it say about a tomography image?'], ['Algorithme génétique contre Metropolis–Hastings : l\'un optimise, l\'autre échantillonne. Lequel donne une incertitude ?', 'Genetic algorithm against Metropolis–Hastings: one optimises, the other samples. Which one gives an uncertainty?']]) }]; }
  function guide(c) { const T = c.T;
    return `<h3>${T('Objectif', 'Goal')}</h3><p>${T('Comprendre chaque terme de la formule de Bayes sur un exemple concret (un radar de vitesse), puis l\'échantillonnage (Monte Carlo, Metropolis–Hastings) et les réalisations conditionnelles, avant les problèmes inverses d\'ondes des tâches suivantes.', 'Understand each term of Bayes\' formula on a concrete example (a speed radar), then sampling (Monte Carlo, Metropolis–Hastings) and conditional realisations, before the wave inverse problems of the next tasks.')}</p>
      <h3>${T('Rappel', 'Reminder')}</h3><ul><li>${T('Bayes : ρ(m | d) = ρ(d | m) ρ(m) / ρ(d), avec ρ(d) = ∫ ρ(d | m) ρ(m) dm.', 'Bayes: ρ(m | d) = ρ(d | m) ρ(m) / ρ(d), with ρ(d) = ∫ ρ(d | m) ρ(m) dm.')}</li>
      <li>${T('Erreurs de mesure et de théorie gaussiennes indépendantes : leurs variances s\'ajoutent (Tarantola).', 'Independent Gaussian measurement and theory errors: their variances add up (Tarantola).')}</li>
      <li>${T('Metropolis : la chaîne a pour loi stationnaire l\'a posteriori, car les rapports ρ(m₁ | d) / ρ(m₀ | d) ne demandent pas ρ(d).', 'Metropolis: the chain has the posterior as stationary law, because the ratios ρ(m₁ | d) / ρ(m₀ | d) do not need ρ(d).')}</li>
      <li>${T('Réalisations conditionnelles : champ gaussien (méthode spectrale) conditionné aux points par krigeage ; leur moyenne est le krigeage.', 'Conditional realisations: Gaussian field (spectral method) conditioned on the points by kriging; their mean is the kriging.')}</li></ul>
      <h3>${T('Sources', 'Sources')}</h3><ul><li>A. Tarantola (2005), <i>Inverse Problem Theory and Methods for Model Parameter Estimation</i>, SIAM.</li><li>K. Mosegaard, A. Tarantola (1995), Monte Carlo sampling of solutions to inverse problems, <i>J. Geophys. Res.</i> 100, 12431–12447.</li>
      <li>${T('Arrêté du 4 juin 2009 relatif aux cinémomètres de contrôle routier (marges techniques).', 'Decree of 4 June 2009 on road-traffic speed meters (technical margins), France.')}</li></ul>
      <p class="hint">${T('Radar Doppler générique en bande K (24,125 GHz) ; les vrais appareils diffèrent dans le détail.', 'Generic K-band Doppler radar (24.125 GHz); real devices differ in detail.')}</p>`; }

  window.LabBayes = { ctl, bind, show, redraw, guide, steps, onStep, state: S };
})();
