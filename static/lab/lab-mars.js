// flexOPT Lab — task 7: Mars 1D, seismology (InSight) and neutrinos (a perfect, fictional detector at the same place).
// Uses window.MarsCore (lab-mars-core.js) and window.LabUI (T, Tt, setStatus, setOut) from lab-ui.js. Claude-authored.
(function () {
  'use strict';
  const C = window.MarsCore, $ = (s, r = document) => r.querySelector(s), D2R = Math.PI / 180;
  const U = () => window.LabUI, T = (a, b) => U().T(a, b), Tt = (a, b) => U().Tt(a, b);
  const tick = () => new Promise(r => setTimeout(r, 0));
  const PH_COL = { P: '#ff5c8a', S: '#2b8cbe', PP: '#e8833a', SS: '#6a5acd', PcP: '#c2185b', ScS: '#00838f', PKP: '#8d6e00', SKS: '#5d8a1a' };
  const LNAME = { crust: ['Croûte', 'Crust'], umantle: ['Manteau supérieur', 'Upper mantle'], lmantle: ['Manteau inférieur', 'Lower mantle'], molten: ['Couche silicatée fondue', 'Molten silicate layer'], core: ['Noyau', 'Core'] };

  // ---------------------------------------------------------------- events (positions: published distances from InSight; coordinates approximate)
  const EV0 = [
    { id: 'cf', lat: 9.0, lon: 164.0, depth: 30, mag: 3.5, kind: 'quake', name: ['Séisme de Cerberus Fossae (type)', 'Cerberus Fossae marsquake (typical)'],
      note: ['La région la plus active vue par InSight ; position approchée, à ~28° de la station.', 'The most active region seen by InSight; approximate position, ~28° from the station.'] },
    { id: 's1222a', lat: -3.0, lon: 171.9, depth: 22, mag: 4.7, kind: 'quake', name: ['S1222a — 4 mai 2022', 'S1222a — 4 May 2022'],
      note: ['Le plus grand séisme de la mission (M<sub>W</sub><sup>Ma</sup> 4,7), à 37° au sud-est, hors de Cerberus Fossae.', 'The largest marsquake of the mission (M<sub>W</sub><sup>Ma</sup> 4.7), 37° to the south-east, outside Cerberus Fossae.'] },
    { id: 's1094b', lat: 34.8, lon: 189.9, depth: 0, mag: 4.0, kind: 'impact', name: ['S1094b — impact du 24 déc. 2021', 'S1094b — impact, 24 Dec 2021'],
      note: ['Cratère de 150 m dans Amazonis Planitia, glace d\'eau excavée ; à 58,5° de la station (position du cratère approchée).', '150 m crater in Amazonis Planitia, water ice excavated; 58.5° from the station (crater position approximate).'] },
    { id: 's1000a', lat: 38.1, lon: 281.0, depth: 0, mag: 4.1, kind: 'impact', name: ['S1000a — impact de sept. 2021', 'S1000a — impact, Sept 2021'],
      note: ['Grappe de cratères (le plus grand > 130 m) à Tempe Terra, à 126,7° : dans l\'ombre du noyau pour P.', 'Crater cluster (largest > 130 m) in Tempe Terra, at 126.7°: in the core shadow for P.'] },
  ];
  // ---------------------------------------------------------------- state
  const FIT0 = { d1: 1, rc: 1, hm: 1, umvp: 1, umvs: 1, lmvp: 1, lmvs: 1, corerho: 1, corezoa: 1, mrho: 1 };
  const S = { mode: 'ref', seed: 1, truth: null, model: C.startModel(), events: [], sel: 's1222a', band: [0.1, 1.0], pickPh: 'P', picks: {}, expo: 1000000,
    nuObs: null, nuTrue: null, nuMod: null, reveal: false, rot: { lon: 160, lat: 15 }, win: null, colorBy: 'vp', nRand: 0, fitOn: { ...FIT0 },
    w: { seis: 1, wave: 0, nu: 1, geo: 1 }, showSyn: true, wmode: 'trace', inv: [], erange: 'osc', hist: [], busy: false, pred: {}, cache: {} };

  function newTruth() { S.truth = S.mode === 'ref' ? C.refModel() : C.hiddenModel(S.seed); S.cache = {}; S.hist = [];
    for (const e of S.events) initEvent(e); S.picks = {}; for (const e of S.events) autoPicks(e); makeNu(); }
  function initEvent(e) { e.D = C.dist(C.INSIGHT, e); e.seed = e.seed || Math.floor(Math.random() * 1e9);
    e.tarr = C.arrivals(S.truth, e.D, e.depth); e.t0 = Math.max(0, (e.tarr.length ? e.tarr[0].t : 0) - 120); }
  // picks of the "service" (like the Marsquake Service): P and S, or PP and SS when P is in the shadow; true times + noise
  function autoPicks(e) { const r = C.rng(e.seed + 17), p = (S.picks[e.id] = {}), sig = 0.8 * (1 + e.D / (Math.PI / 2));
    const first = (ph) => e.tarr.find(a => a.ph === ph);
    for (const pair of [['P', 'S'], ['PP', 'SS']]) { const a = first(pair[0]), b = first(pair[1]); if (a && b) { p[pair[0]] = a.t - e.t0 + sig * C.gauss(r); p[pair[1]] = b.t - e.t0 + 1.5 * sig * C.gauss(r); break; } } }
  function makeNu() { S.nuTrue = C.nuExpected(S.truth, S.expo); const r = C.rng(S.seed * 31 + 7), o = { mu: [], el: [] };
    for (const k of ['mu', 'el']) o[k] = Array.from(S.nuTrue[k], v => C.poisson(v, r)); S.nuObs = o; }
  function randomEvent(kind) { const r = C.rng(Date.now() & 0xffffff); let lat, lon;
    if (kind === 'quake' && r() < 0.6) { lat = 4 + 12 * r(); lon = 155 + 20 * r(); } else { lat = Math.asin(2 * r() - 1) / D2R; lon = 360 * r(); }
    const n = ++S.nRand, e = { id: 'r' + n + kind[0], lat, lon, depth: kind === 'quake' ? Math.round(10 + 40 * r()) : 0, mag: +(kind === 'quake' ? 2.8 + 1.4 * r() : 2.6 + 1.4 * r()).toFixed(1), kind,
      name: kind === 'quake' ? [`Séisme aléatoire n° ${n}`, `Random marsquake no. ${n}`] : [`Impact aléatoire n° ${n}`, `Random impact no. ${n}`], note: ['Événement fictif tiré au hasard.', 'Fictional random event.'], seed: Math.floor(r() * 1e9) };
    initEvent(e); S.events.push(e); autoPicks(e); S.sel = e.id; }

  // ---------------------------------------------------------------- forward predictions for the students' model
  function predict(m, phasesFor) { const out = {}; if (!C.check(m)) return null;
    for (const e of S.events) { const phs = phasesFor ? phasesFor(e) : C.PHASES; if (!phs.length) { out[e.id] = []; continue; } out[e.id] = C.arrivals(m, e.D, e.depth, phs); }
    return out; }
  // per event: origin time unknown → residuals with the mean removed
  function seisRes(m, pred) { const res = [], rows = [], shifts = {};
    for (const e of S.events) { const pk = S.picks[e.id] || {}, phs = Object.keys(pk); if (!phs.length) continue; const pr = pred[e.id] || [];
      const pairs = phs.map(ph => { const cand = pr.filter(a => a.ph === ph); if (!cand.length) return [ph, pk[ph], null];
        // the predicted branch closest to the pick (after a rough alignment on the first pick)
        return [ph, pk[ph], cand]; });
      const ok = pairs.filter(x => x[2]); let shift = 0;
      if (ok.length) { // first alignment with first branches, then choose branches
        shift = ok.reduce((s, x) => s + x[1] - x[2][0].t, 0) / ok.length;
        for (const x of ok) x[3] = x[2].reduce((b, a) => Math.abs(x[1] - a.t - shift) < Math.abs(x[1] - b.t - shift) ? a : b).t;
        shift = ok.reduce((s, x) => s + x[1] - x[3], 0) / ok.length; shifts[e.id] = shift; }
      for (const x of pairs) { const r = x[2] ? (x[1] - x[3] - shift) : NaN; rows.push({ e, ph: x[0], obs: x[1], pred: x[2] ? x[3] + shift : null, r });
        res.push(x[2] ? (ok.length > 1 ? r / 1.5 : 0) : 25); } }
    return { res, rows, shifts }; }
  function nuRes(nm) { const res = []; let dev = 0;
    for (const k of ['mu', 'el']) for (let q = 0; q < nm[k].length; q++) { const mu = Math.max(nm[k][q], 1e-9), n = S.nuObs[k][q];
      res.push((n - mu) / Math.sqrt(Math.max(mu, 1))); dev += 2 * (mu - n + (n > 0 ? n * Math.log(n / mu) : 0)); }
    return { res, dev, n: res.length }; }
  function geoRes(m) { const g = C.massMoI(m), gt = C.massMoI(S.truth);
    return { res: [(g.M - gt.M) / C.MASS_SIG, (g.moi - gt.moi) / C.MOI_SIG], g, gt }; }
  // waveform residuals: for each event, the synthetic seismograms of the model (no noise) against the observed ones, after the best time shift
  // (the origin time is unknown) and the best amplitude (magnitude and attenuation are not perfectly known); samples every 0.2 s from 20 s before the first arrival
  const synCache = new Map();
  function synth(m, e) { const key = JSON.stringify([m, e.id, S.band]); if (synCache.has(key)) return synCache.get(key); const sg = C.seismogram(m, e, S.band, { noise: 0 }); if (synCache.size > 400) synCache.clear(); synCache.set(key, sg); return sg; }
  // envelope: running RMS over 3 s, a smoother misfit than the raw traces (fewer cycle skips, less detail)
  const envOf = (x) => { const L = 15, y = new Float64Array(x.length); let acc = 0; for (let i = 0; i < x.length; i++) { acc += x[i] * x[i] - (i >= L ? x[i - L] * x[i - L] : 0); y[i] = Math.sqrt(Math.max(acc, 0) / Math.min(i + 1, L)); } return y; };
  function waveRes(m) { const res = [], fits = {}; let E = 0; const env = S.wmode === 'env';
    for (const e of S.events) { const ob = traces(e), sy = synth(m, e); if (!ob.arr.length || !sy.arr.length) continue; const dt = ob.dt, dec = 4, w0 = ob.arr[0].t - 20, w1 = Math.min(ob.t0 + ob.z.length * dt, w0 + 900);
      const at = (tr, t0, t) => { const x = (t - t0) / dt, i = Math.floor(x); if (i < 0 || i + 1 >= tr.length) return 0; const f = x - i; return tr[i] * (1 - f) + tr[i + 1] * f; };
      const ts = []; for (let t = w0; t < w1; t += dec * dt) ts.push(t); const tf = (a) => env ? envOf(a) : a;
      const oz = tf(Float64Array.from(ts, t => at(ob.z, ob.t0, t))), oh = tf(Float64Array.from(ts, t => at(ob.h, ob.t0, t)));
      const rms = Math.sqrt((oz.reduce((a, v) => a + v * v, 0) + oh.reduce((a, v) => a + v * v, 0)) / (2 * ts.length)) || 1;
      const synAt = (sh) => [tf(Float64Array.from(ts, t => at(sy.z, sy.t0, t - sh))), tf(Float64Array.from(ts, t => at(sy.h, sy.t0, t - sh)))];
      const cc = (sh) => { const [a, b] = synAt(sh); let s = 0; for (let q = 0; q < ts.length; q++) s += oz[q] * a[q] + oh[q] * b[q]; return s; };
      // origin time: the synthetic first arrival on the observed one, then the best shift within ± 60 s (2 s, then 0.4 s, then 0.2 s)
      const base = ob.arr[0].t - sy.arr[0].t; let best = base, bv = -1e300;
      for (let sh = base - 60; sh <= base + 60; sh += 2) { const v = cc(sh); if (v > bv) { bv = v; best = sh; } }
      for (const [w, st] of [[2, 0.4], [0.4, 0.2]]) { const c0 = best; for (let sh = c0 - w; sh <= c0 + w + 1e-9; sh += st) { const v = cc(sh); if (v > bv) { bv = v; best = sh; } } }
      const [sz, shh] = synAt(best); let num = 0, den = 0; for (let q = 0; q < ts.length; q++) { num += oz[q] * sz[q] + oh[q] * shh[q]; den += sz[q] * sz[q] + shh[q] * shh[q]; }
      const a = den > 0 ? Math.max(0, num / den) : 0, k = Math.sqrt(40 / ts.length) / rms; let e2 = 0;
      for (let q = 0; q < ts.length; q++) { const r1 = (oz[q] - a * sz[q]) * k, r2 = (oh[q] - a * shh[q]) * k; res.push(r1, r2); e2 += r1 * r1 + r2 * r2; }
      fits[e.id] = { shift: best, amp: a, e2 }; E += e2; }
    return { res, fits, E }; }
  function misfit(m, opts = {}) { if (!C.check(m)) return null;
    const pk = (e) => Object.keys(S.picks[e.id] || {}), pred = predict(m, pk), s = seisRes(m, pred), nm = opts.noNu || !S.w.nu ? null : C.nuExpected(m, S.expo), n = nm ? nuRes(nm) : { res: [], dev: 0, n: 0 }, g = geoRes(m), wv = S.w.wave ? waveRes(m) : { res: [], fits: {}, E: 0 };
    const sw = Math.sqrt(S.w.seis), nw = Math.sqrt(S.w.nu), gw = Math.sqrt(S.w.geo), ww = Math.sqrt(S.w.wave);
    const r = [...s.res.map(x => x * sw), ...wv.res.map(x => x * ww), ...n.res.map(x => x * nw), ...g.res.map(x => x * gw)];
    return { r, J: r.reduce((a, x) => a + x * x, 0) / 2, s, n, g, nm, wv }; }

  // ---------------------------------------------------------------- fit: Levenberg–Marquardt on named parameters, finite differences
  const PARS = [
    ['d1', ['Épaisseur de croûte (km)', 'Crust thickness (km)'], (m, x) => { m.d1 = x; }, m => m.d1, 2],
    ['d2', ['Profondeur de la transition du manteau (km)', 'Depth of the mantle transition (km)'], (m, x) => { m.d2 = x; }, m => m.d2, 10],
    ['rc', ['Rayon du noyau, donc profondeur de la CMB (km)', 'Core radius, hence depth of the CMB (km)'], (m, x) => { m.rc = x; }, m => m.rc, 10],
    ['hm', ['Épaisseur de la couche fondue (km)', 'Molten layer thickness (km)'], (m, x) => { m.hm = Math.max(0, x); }, m => m.hm, 10],
    ['umvp', ['V<sub>P</sub> manteau supérieur (×)', 'Upper-mantle V<sub>P</sub> (×)'], null, 'umantle.vp', 0.01],
    ['umvs', ['V<sub>S</sub> manteau supérieur (×)', 'Upper-mantle V<sub>S</sub> (×)'], null, 'umantle.vs', 0.01],
    ['lmvp', ['V<sub>P</sub> manteau inférieur (×)', 'Lower-mantle V<sub>P</sub> (×)'], null, 'lmantle.vp', 0.01],
    ['lmvs', ['V<sub>S</sub> manteau inférieur (×)', 'Lower-mantle V<sub>S</sub> (×)'], null, 'lmantle.vs', 0.01],
    ['mrho', ['ρ du manteau (×)', 'Mantle ρ (×)'], null, 'umantle.rho,lmantle.rho', 0.01],
    ['umrho', ['ρ du manteau supérieur (×)', 'Upper-mantle ρ (×)'], null, 'umantle.rho', 0.01],
    ['lmrho', ['ρ du manteau inférieur (×)', 'Lower-mantle ρ (×)'], null, 'lmantle.rho', 0.01],
    ['corerho', ['ρ du noyau (×)', 'Core ρ (×)'], null, 'core.rho', 0.01],
    ['corevp', ['V<sub>P</sub> du noyau (×)', 'Core V<sub>P</sub> (×)'], null, 'core.vp', 0.01],
    ['corezoa', ['Z/A du noyau', 'Core Z/A'], (m, x) => { m.L.core.zoa = x; }, m => m.L.core.zoa, 0.003],
  ];
  // apply a parameter vector (relative to a base model): absolute for depths and Z/A, multiplicative (stored as 1 + x) for the others
  function applyPars(base, keys, x) { const m = C.clone(base);
    keys.forEach((k, i) => { const p = PARS.find(q => q[0] === k); if (p[2]) p[2](m, x[i]); else for (const path of p[3].split(',')) { const [l, f] = path.split('.'); m.L[l][f] = base.L[l][f].map(v => v * x[i]); } });
    return m; }
  function x0Of(base, keys) { return keys.map(k => { const p = PARS.find(q => q[0] === k); return p[2] ? p[3](base) : 1; }); }
  function solve(A, b) { const n = b.length, M = A.map((r, i) => [...r, b[i]]);
    for (let c = 0; c < n; c++) { let piv = c; for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[piv][c])) piv = r; [M[c], M[piv]] = [M[piv], M[c]];
      if (Math.abs(M[c][c]) < 1e-300) return null; for (let r = c + 1; r < n; r++) { const f = M[r][c] / M[c][c]; for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k]; } }
    const x = Array(n).fill(0); for (let r = n - 1; r >= 0; r--) { let s = M[r][n]; for (let k = r + 1; k < n; k++) s -= M[r][k] * x[k]; x[r] = s / M[r][r]; } return x; }
  async function fit(nit) { const keys = PARS.map(p => p[0]).filter(k => S.fitOn[k]); if (!keys.length) return;
    const base = C.clone(S.model); let x = x0Of(base, keys), cur = misfit(applyPars(base, keys, x)); if (!cur) return; let lam = 1;
    S.hist = [cur.J]; showOut(cur);
    for (let it = 0; it < nit; it++) { U().setStatus(`${Tt('ajustement', 'fitting')} ${it + 1}/${nit} — J = ${cur.J.toFixed(1)}`); await tick();
      const Jc = []; for (let i = 0; i < keys.length; i++) { const h = PARS.find(q => q[0] === keys[i])[4], xp = x.slice(); xp[i] += h; const mp = misfit(applyPars(base, keys, xp));
        Jc.push(mp ? mp.r.map((v, q) => (v - cur.r[q]) / h) : cur.r.map(() => 0)); await tick(); }
      const n = keys.length, A = [...Array(n)].map((_, i) => [...Array(n)].map((_, j) => Jc[i].reduce((s, v, q) => s + v * Jc[j][q], 0))), g = Jc.map(c => c.reduce((s, v, q) => s + v * cur.r[q], 0));
      let ok = false;
      for (let tries = 0; tries < 6 && !ok; tries++) { const Ad = A.map((r, i) => r.map((v, j) => v + (i === j ? lam * (A[i][i] + 1e-9) : 0))), dx = solve(Ad, g.map(v => -v)); if (!dx) { lam *= 10; continue; }
        const xn = x.map((v, i) => v + dx[i]), mn = applyPars(base, keys, xn), t = C.check(mn) ? misfit(mn) : null;
        if (t && t.J < cur.J) { x = xn; cur = t; lam = Math.max(1e-4, lam / 3); ok = true; } else lam *= 5; }
      S.model = applyPars(base, keys, x); S.hist.push(cur.J); refresh(cur); if (!ok) break; }
    snapshot('fit', cur.J); U().setStatus(Tt('ajustement terminé', 'fit done')); }

  // gallery of inverted models: one snapshot per fit or scan, with the data used
  const INV_COL = ['#e8833a', '#6a5acd', '#00838f', '#c2185b', '#5d8a1a', '#8d6e00', '#2b5c9e', '#d81b60'];
  function dataLabel() { const w = S.w, d = [];
    if (w.seis) d.push(Tt('temps', 'times')); if (w.wave) d.push(S.wmode === 'env' ? Tt('enveloppes', 'envelopes') : Tt('formes d\'onde', 'waveforms'));
    if (w.nu) d.push(Tt('neutrinos', 'neutrinos') + ' 10<sup>' + Math.log10(S.expo).toFixed(1).replace(/\.0$/, '') + '</sup> (' + { osc: '1–40 GeV', wide: '1–1000 GeV', abs: '1 TeV–1 PeV' }[S.erange] + ')'); if (w.geo) d.push(Tt('masse et inertie', 'mass and inertia'));
    return d.join(' + ') || Tt('aucune donnée', 'no data'); }
  function snapshot(kind, J) { const n = (S.inv.length ? S.inv[S.inv.length - 1].n : 0) + 1;
    S.inv.push({ n, kind, data: dataLabel(), J, model: C.clone(S.model), col: INV_COL[(n - 1) % INV_COL.length] }); if (S.inv.length > 8) S.inv.shift(); drawInv(); }
  function drawInv() { const cv = $('#mI'), lg = $('#mIl'); if (!cv) return; const narrow = cv.parentElement.clientWidth < 620, nc = narrow ? 2 : 4, nr = narrow ? 2 : 1;
    const [c, W, H] = sizeCanvas(cv, narrow ? 520 : 300); c.fillStyle = PANEL(); c.fillRect(0, 0, W, H);
    const P = [['vp', 'V_P (km/s)', 0, 10], ['vs', 'V_S (km/s)', 0, 6], ['rho', 'ρ (g/cm³)', 0, 8], ['rz', 'ρ·Z/A (g/cm³)', 0, 4]], pw = W / nc, ph = H / nr;
    const start = C.startModel(), models = [[start, '#9aa3ad', [5, 4], 1.2], ...S.inv.map(v => [v.model, v.col, [], 2]), ...(S.reveal ? [[S.truth, INK(), [6, 3], 1.6]] : [])];
    P.forEach(([k, lab, v0, v1], i) => { const ox = (i % nc) * pw, oy = Math.floor(i / nc) * ph, L = ox + (i % nc ? 30 : 46), R = ox + pw - 8, T0 = oy + 22, B = oy + ph - 26;
      const X = v => L + (v - v0) / (v1 - v0) * (R - L), Y = d => T0 + d / C.R * (B - T0);
      c.strokeStyle = LINE(); c.lineWidth = 1; c.strokeRect(L, T0, R - L, B - T0); c.fillStyle = INK(); c.font = '600 12px Hanken Grotesk, sans-serif'; c.fillText(lab, L, T0 - 7);
      c.fillStyle = MUTE(); c.font = '11px Hanken Grotesk, sans-serif'; for (const v of [v0, (v0 + v1) / 2, v1]) c.fillText(String(v), X(v) - 6, B + 13);
      if (i % nc === 0) for (let d = 0; d <= 3000; d += 1000) c.fillText(String(d), ox + 4, Y(d) + 4);
      for (const [m, col, dash, lw] of models) { if (!m || !C.check(m)) continue; c.strokeStyle = col; c.lineWidth = lw; c.setLineDash(dash); c.beginPath();
        for (let q = 0; q <= 500; q++) { const d = C.R * q / 500, r = C.R - d - 1e-6, v = k === 'rz' ? C.prop(m, r, 'rho') * C.prop(m, r, 'zoa') : C.prop(m, r, k); c[q ? 'lineTo' : 'moveTo'](X(Math.min(v1, Math.max(v0, v))), Y(d)); } c.stroke(); }
      c.setLineDash([]); });
    c.fillStyle = MUTE(); c.font = '11px Hanken Grotesk, sans-serif'; c.fillText(Tt('↓ profondeur (km)', '↓ depth (km)'), 4, H - 4);
    if (lg) lg.innerHTML = `<div style="display:flex;flex-wrap:wrap;gap:4px 14px;font-size:13px;padding:4px 2px">
      <span><span style="display:inline-block;width:22px;border-top:2px dashed #9aa3ad;vertical-align:middle"></span> ${T('modèle de départ', 'starting model')}</span>
      ${S.reveal ? `<span><span style="display:inline-block;width:22px;border-top:2px dashed currentColor;vertical-align:middle"></span> ${T('modèle vrai', 'true model')} — CMB ${Math.round(C.R - S.truth.rc)} km</span>` : ''}</div>
      ${S.inv.length ? `<table class="mars-t" style="margin-top:4px"><tr><th></th><th>n°</th><th>${T('opération', 'operation')}</th><th>${T('données', 'data')}</th><th>J</th><th>${T('CMB (km)', 'CMB (km)')}</th><th>${T('couche fondue (km)', 'molten layer (km)')}</th><th></th></tr>
      ${S.inv.map((v, i) => `<tr><td><span style="display:inline-block;width:22px;border-top:3px solid ${v.col};vertical-align:middle"></span></td><td>${v.n}</td><td>${v.kind === 'scan' ? T('balayage', 'scan') : T('ajustement', 'fit')}</td><td>${v.data}</td><td>${v.J.toFixed(1)}</td><td>${Math.round(C.R - v.model.rc)}</td><td>${Math.round(v.model.hm)}</td><td><button class="btn alt" data-invload="${i}" style="min-height:28px;padding:0 8px">${T('reprendre', 'load')}</button></td></tr>`).join('')}</table>`
      : `<p class="hint">${T('Chaque ajustement ou balayage ajoute ici le modèle obtenu, avec les données utilisées. Cochez « montrer le modèle vrai » pour comparer.', 'Each fit or scan adds the model it found here, with the data used. Tick « show the true model » to compare.')}</p>`}`;
    if (lg) for (const b of lg.querySelectorAll('[data-invload]')) b.onclick = () => { const v = S.inv[+b.dataset.invload]; if (!v) return; S.model = C.clone(v.model); S.hist = []; update(); }; }
  // scan of the core radius with the current data weights, everything else fixed: shows the local minima (neutrino oscillations, cycle skipping)
  async function scanRc() { const xs = [], Js = []; const base = C.clone(S.model);
    for (let rc = 1400; rc <= 2000.1; rc += 20) { const m = C.clone(base); m.rc = rc; const f = C.check(m) ? misfit(m) : null; xs.push(rc); Js.push(f ? f.J : NaN);
      U().setStatus(`${Tt("balayage", "scan")} : ${rc} km`); await tick(); }
    let k = -1; Js.forEach((v, i) => { if (Number.isFinite(v) && (k < 0 || v < Js[k])) k = i; });
    S.scan = { xs, Js, cur: base.rc, best: k >= 0 ? xs[k] : null }; if (k >= 0) S.model.rc = xs[k]; S.hist = []; update(); if (k >= 0) snapshot('scan', Js[k]);
    U().setStatus(Tt('balayage terminé : le modèle prend le meilleur rayon', 'scan done: the model takes the best radius')); }
  function drawScan() { const cv = $('#mscanc'); if (!cv || !S.scan) return; const [c, W, H] = sizeCanvas(cv, 170), { xs, Js } = S.scan, L = 54, R = 10, top = 14, bot = 34;
    const ok = Js.filter(Number.isFinite); if (!ok.length) return; const lo = Math.min(...ok), hi = Math.max(...ok), lg = v => Math.log10(v - lo + 1), Y = v => top + (1 - lg(v) / (lg(hi) || 1)) * (H - top - bot), X = x => L + (x - xs[0]) / (xs[xs.length - 1] - xs[0]) * (W - L - R);
    c.fillStyle = PANEL(); c.fillRect(0, 0, W, H); c.strokeStyle = LINE(); c.beginPath(); c.moveTo(L, top); c.lineTo(L, H - bot); c.lineTo(W - R, H - bot); c.stroke();
    c.strokeStyle = INK(); c.lineWidth = 1.5; c.beginPath(); let f = true; xs.forEach((x, i) => { if (!Number.isFinite(Js[i])) { f = true; return; } const px = X(x), py = Y(Js[i]); if (f) { c.moveTo(px, py); f = false; } else c.lineTo(px, py); }); c.stroke();
    c.fillStyle = INK(); xs.forEach((x, i) => { if (Number.isFinite(Js[i])) { c.beginPath(); c.arc(X(x), Y(Js[i]), 2.2, 0, 7); c.fill(); } });
    const vline = (x, col, lab) => { if (x == null) return; c.strokeStyle = col; c.setLineDash([4, 3]); c.beginPath(); c.moveTo(X(x), top); c.lineTo(X(x), H - bot); c.stroke(); c.setLineDash([]); c.fillStyle = col; c.font = '11px Hanken Grotesk, sans-serif'; c.fillText(lab, X(x) + 3, top + 10); };
    vline(S.scan.cur, MUTE(), Tt('départ', 'start')); vline(S.scan.best, '#e8833a', Tt('meilleur', 'best')); if (S.reveal) vline(S.truth.rc, '#2b8cbe', Tt('vrai', 'true'));
    c.fillStyle = MUTE(); c.font = '12px Hanken Grotesk, sans-serif'; for (let x = 1400; x <= 2000; x += 100) { c.fillRect(X(x), H - bot, 1, 4); c.fillText(String(x), Math.min(X(x) - 14, W - 34), H - bot + 15); }
    c.fillText(Tt('rayon du noyau (km) ; coût J (échelle log, relatif au minimum)', 'core radius (km); cost J (log scale, relative to the minimum)'), L, H - 4); }
  // ---------------------------------------------------------------- drawing helpers
  function sizeCanvas(cv, h) { const w = Math.max(200, cv.parentElement.clientWidth), d = window.devicePixelRatio || 1; cv.width = Math.round(w * d); cv.height = Math.round(h * d); cv.style.height = h + 'px'; const c = cv.getContext('2d'); c.setTransform(d, 0, 0, d, 0, 0); return [c, w, h]; }
  const css = () => getComputedStyle(document.body);
  // colours read from rendered elements (the CSS variables use light-dark(), which a canvas cannot parse)
  const INK = () => css().color, PANEL = () => { const e = $('.mars-v .plot'); return e ? getComputedStyle(e).backgroundColor : '#f3f6fa'; },
    LINE = () => { const e = $('.mars-v .plot'); return e ? getComputedStyle(e).borderTopColor : '#d5dde8'; }, MUTE = () => { const e = $('.ctl p.hint'); return e ? getComputedStyle(e).color : '#5a6678'; };
  const SEQ = [[13, 8, 135], [126, 3, 168], [204, 71, 120], [248, 149, 64], [240, 249, 33]];
  const seq = (t) => { t = Math.min(1, Math.max(0, t)) * (SEQ.length - 1); const i = Math.min(SEQ.length - 2, Math.floor(t)), f = t - i; return SEQ[i].map((a, k) => Math.round(a + f * (SEQ[i + 1][k] - a))); };

  // ---- the planet: orthographic globe, procedural albedo after the large features of Mars (no image file)
  const FEAT = [[10, 70, 12, 10, -0.35], [46, 330, 15, 25, -0.25], [-25, 340, 12, 25, -0.25], [-2, 0, 6, 15, -0.3], [-20, 105, 10, 25, -0.22], [-25, 145, 10, 25, -0.22],
    [45, 110, 15, 25, -0.12], [-42, 70, 13, 18, 0.25], [-50, 317, 8, 10, 0.15], [0, 255, 25, 30, 0.12], [18.65, 226.2, 3.5, 4, 0.3], [-8.3, 239.3, 2, 2, 0.25], [1.5, 247, 2, 2, 0.25],
    [11.8, 255.5, 2, 2, 0.25], [25, 147, 3, 3, 0.2], [15, 200, 12, 18, 0.1], [-5.4, 137.8, 1.2, 1.2, -0.2]];
  for (let l = 285; l <= 318; l += 3) FEAT.push([-6 - 3 * Math.sin((l - 285) / 10), l, 1.3, 2.2, -0.35]);
  let TEX = null;
  function texture() { if (TEX) return TEX; const W = 720, H = 360, t = new Float32Array(W * H * 3);
    const hash = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
    const noise = (x, y) => { const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi, u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
      return (hash(xi, yi) * (1 - u) + hash(xi + 1, yi) * u) * (1 - v) + (hash(xi, yi + 1) * (1 - u) + hash(xi + 1, yi + 1) * u) * v; };
    for (let j = 0; j < H; j++) { const lat = 90 - (j + 0.5) * 180 / H; for (let i = 0; i < W; i++) { const lon = (i + 0.5) * 360 / W; let a = 0;
      for (const [fl, fo, rl, ro, d] of FEAT) { let dl = lon - fo; dl -= 360 * Math.round(dl / 360); const q = ((lat - fl) / rl) ** 2 + (dl / ro) ** 2; if (q < 4) a += d * Math.exp(-q * 1.2); }
      a += 0.18 * (noise(i / 18, j / 18) - 0.5) + 0.09 * (noise(i / 6, j / 6) - 0.5);
      let rgb = [193 * (1 + a), 108 * (1 + 1.1 * a), 68 * (1 + 1.2 * a)];
      const ice = Math.min(1, Math.max(0, (Math.abs(lat) - (lat > 0 ? 80 : 83)) / 4)); rgb = rgb.map((c, k) => c * (1 - ice) + [245, 240, 235][k] * ice);
      t.set(rgb, (j * W + i) * 3); } }
    return (TEX = { t, W, H }); }
  function proj(lat, lon, R0, cx, cy) { const p = lat * D2R, l = (lon - S.rot.lon) * D2R, p0 = S.rot.lat * D2R;
    const x = Math.cos(p) * Math.sin(l), y = Math.cos(p0) * Math.sin(p) - Math.sin(p0) * Math.cos(p) * Math.cos(l), z = Math.sin(p0) * Math.sin(p) + Math.cos(p0) * Math.cos(p) * Math.cos(l);
    return [cx + R0 * x, cy - R0 * y, z]; }
  function drawGlobe() { const cv = $('#mG'); if (!cv) return; const [c, W, H] = sizeCanvas(cv, 380), d = window.devicePixelRatio || 1, R0 = Math.min(W, H) / 2 - 22, cx = W / 2, cy = H / 2;
    c.fillStyle = '#050914'; c.fillRect(0, 0, W, H); const r = C.rng(5); c.fillStyle = '#fff'; for (let q = 0; q < 90; q++) { c.globalAlpha = 0.2 + 0.6 * r(); c.fillRect(r() * W, r() * H, 1, 1); } c.globalAlpha = 1;
    const tx = texture(), N = Math.round(2 * R0 * d), img = c.createImageData(N, N), p0 = S.rot.lat * D2R, sp = Math.sin(p0), cp = Math.cos(p0);
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const x = (i + 0.5) / N * 2 - 1, y = 1 - (j + 0.5) / N * 2, rr = x * x + y * y; if (rr > 1) continue; const z = Math.sqrt(1 - rr);
      const lat = Math.asin(y * cp + z * sp), lon = S.rot.lon + Math.atan2(x, z * cp - y * sp) / D2R;
      const ti = Math.floor(((lon % 360 + 360) % 360) / 360 * tx.W) % tx.W, tj = Math.min(tx.H - 1, Math.floor((90 - lat / D2R) / 180 * tx.H)), o = (tj * tx.W + ti) * 3;
      const sh = 0.35 + 0.75 * Math.max(0, -0.45 * x + 0.5 * y + 0.74 * z), q = (j * N + i) * 4;
      img.data[q] = Math.min(255, tx.t[o] * sh); img.data[q + 1] = Math.min(255, tx.t[o + 1] * sh); img.data[q + 2] = Math.min(255, tx.t[o + 2] * sh); img.data[q + 3] = 255; }
    const tmp = document.createElement('canvas'); tmp.width = N; tmp.height = N; tmp.getContext('2d').putImageData(img, 0, 0); c.drawImage(tmp, cx - R0, cy - R0, 2 * R0, 2 * R0);
    const glow = c.createRadialGradient(cx, cy, R0 * 0.98, cx, cy, R0 * 1.06); glow.addColorStop(0, 'rgba(255,170,120,.35)'); glow.addColorStop(1, 'rgba(255,170,120,0)'); c.fillStyle = glow; c.beginPath(); c.arc(cx, cy, R0 * 1.06, 0, 7); c.fill();
    // great-circle paths and events
    const st = C.INSIGHT; cv._hits = [];
    for (const e of S.events) { const sel = e.id === S.sel; c.strokeStyle = sel ? '#fff' : 'rgba(255,255,255,.35)'; c.lineWidth = sel ? 2 : 1; c.setLineDash(sel ? [] : [4, 4]); c.beginPath(); let pen = false;
      for (let q = 0; q <= 80; q++) { const az = azimuth(st, e), pt = C.destination(st, e.D * q / 80, az), [x, y, z] = proj(pt.lat, pt.lon, R0, cx, cy); if (z > 0) { c[pen ? 'lineTo' : 'moveTo'](x, y); pen = true; } else pen = false; }
      c.stroke(); c.setLineDash([]);
      const [x, y, z] = proj(e.lat, e.lon, R0, cx, cy); if (z <= 0) continue; cv._hits.push([x, y, e.id]);
      if (e.kind === 'impact') { c.strokeStyle = '#ffd54a'; c.lineWidth = 2; for (let a = 0; a < 8; a++) { const t = a * Math.PI / 4; c.beginPath(); c.moveTo(x + 4 * Math.cos(t), y + 4 * Math.sin(t)); c.lineTo(x + (sel ? 11 : 8) * Math.cos(t), y + (sel ? 11 : 8) * Math.sin(t)); c.stroke(); } }
      else { c.fillStyle = '#ff5c8a'; c.beginPath(); c.arc(x, y, sel ? 7 : 5, 0, 7); c.fill(); c.strokeStyle = '#fff'; c.lineWidth = 1.5; c.stroke(); }
      if (sel) { c.fillStyle = '#fff'; c.font = '12px Hanken Grotesk, sans-serif'; c.fillText(e.id === 'cf' ? 'Cerberus Fossae' : Tt(...e.name).split(' — ')[0], x + 10, y - 8); } }
    const [ix, iy, iz] = proj(st.lat, st.lon, R0, cx, cy);
    if (iz > 0) { c.fillStyle = '#8fd3ff'; c.beginPath(); c.moveTo(ix, iy - 9); c.lineTo(ix - 7, iy + 5); c.lineTo(ix + 7, iy + 5); c.closePath(); c.fill(); c.strokeStyle = '#0a2540'; c.lineWidth = 1.5; c.stroke();
      c.fillStyle = '#fff'; c.font = '600 12px Hanken Grotesk, sans-serif'; c.fillText('InSight', ix + 10, iy + 14); }
    c.fillStyle = 'rgba(255,255,255,.75)'; c.font = '12px Hanken Grotesk, sans-serif'; c.fillText(Tt('glisser pour tourner · cliquer un événement', 'drag to rotate · click an event'), 10, H - 10); }
  function azimuth(a, b) { const p1 = a.lat * D2R, p2 = b.lat * D2R, dl = (b.lon - a.lon) * D2R;
    return Math.atan2(Math.sin(dl) * Math.cos(p2), Math.cos(p1) * Math.sin(p2) - Math.sin(p1) * Math.cos(p2) * Math.cos(dl)) / D2R; }
  function bindGlobe() { const cv = $('#mG'); if (!cv) return; let drag = null, moved = false;
    cv.onpointerdown = (ev) => { drag = [ev.clientX, ev.clientY, S.rot.lon, S.rot.lat]; moved = false; try { cv.setPointerCapture(ev.pointerId); } catch (e) {} };
    cv.onpointermove = (ev) => { if (!drag) return; const dx = ev.clientX - drag[0], dy = ev.clientY - drag[1]; if (Math.abs(dx) + Math.abs(dy) > 4) moved = true; if (!moved) return;
      S.rot.lon = drag[2] - dx * 0.5; S.rot.lat = Math.max(-80, Math.min(80, drag[3] + dy * 0.5)); if (!cv._raf) cv._raf = requestAnimationFrame(() => { cv._raf = 0; drawGlobe(); }); };
    cv.onpointerup = (ev) => { const was = drag; drag = null; if (!was || moved) return; const r = cv.getBoundingClientRect(), x = ev.clientX - r.left, y = ev.clientY - r.top;
      let best = null, bd = 18; for (const [hx, hy, id] of cv._hits || []) { const d = Math.hypot(hx - x, hy - y); if (d < bd) { bd = d; best = id; } } if (best) { S.sel = best; S.win = null; show(); } }; }

  // ---- cross-section: layers coloured by V_P or ρ, rays of the predicted phases (students' model), neutrino paths
  function drawSection() { const cv = $('#mX'); if (!cv) return; const [c, W, H] = sizeCanvas(cv, 380), R0 = Math.min(W, H) / 2 - 18, cx = W / 2, cy = H / 2, m = S.model, e = S.events.find(x => x.id === S.sel);
    c.fillStyle = '#050914'; c.fillRect(0, 0, W, H); if (!C.check(m)) { c.fillStyle = '#fff'; c.fillText(Tt('modèle incohérent (profondeurs)', 'inconsistent model (depths)'), 20, 30); return; }
    const key = S.colorBy, vmax = key === 'vp' ? 10 : 8, img = c.createImageData(Math.round(2 * R0), Math.round(2 * R0)), N = img.width;
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const x = (i + 0.5) / N * 2 - 1, y = (j + 0.5) / N * 2 - 1, rr = Math.sqrt(x * x + y * y); if (rr > 1) continue;
      const v = C.prop(m, rr * C.R, key === 'vp' ? 'vp' : 'rho'), col = seq(v / vmax), q = (j * N + i) * 4; img.data[q] = col[0]; img.data[q + 1] = col[1]; img.data[q + 2] = col[2]; img.data[q + 3] = 255; }
    const tmp = document.createElement('canvas'); tmp.width = N; tmp.height = N; tmp.getContext('2d').putImageData(img, 0, 0); c.drawImage(tmp, cx - R0, cy - R0);
    const b = C.bounds(m); c.strokeStyle = 'rgba(255,255,255,.5)'; c.lineWidth = 1; for (const k of C.LAYERS) { const r = b[k][1]; if (r > 0) { c.beginPath(); c.arc(cx, cy, R0 * r / C.R, 0, 7); c.stroke(); } }
    // neutrino paths: one chord per direction bin, from below to InSight (at the top)
    c.strokeStyle = 'rgba(143,211,255,.28)'; for (let q = 0; q < C.NU.cz; q++) { const cz = -1 + (q + 0.5) / C.NU.cz, a = Math.PI - 2 * Math.acos(-cz);
      c.beginPath(); c.moveTo(cx, cy - R0); c.lineTo(cx + R0 * Math.sin(a), cy - R0 * Math.cos(a)); c.stroke(); }
    // rays: receiver at the top, source at angle −D (to the left)
    if (e) { const arr = C.arrivals(m, e.D, e.depth), toXY = (r, ang) => [cx + R0 * r / C.R * Math.sin(ang), cy - R0 * r / C.R * Math.cos(ang)];
      for (const a of arr) { const path = C.rayPath(m, a.ph, a.p, e.depth); if (!path) continue; const Dt = path[path.length - 1][1];
        c.strokeStyle = PH_COL[a.ph]; c.lineWidth = 1.8; c.beginPath(); path.forEach(([r, dd], k) => { const [x, y] = toXY(r, -(Dt - dd) * (e.D <= Math.PI ? 1 : 1)); c[k ? 'lineTo' : 'moveTo'](x, y); }); c.stroke(); }
      const [sx, sy] = toXY(C.R - e.depth, -e.D); if (e.kind === 'impact') { c.fillStyle = '#ffd54a'; c.beginPath(); c.arc(sx, sy, 6, 0, 7); c.fill(); } else { c.fillStyle = '#ff5c8a'; c.beginPath(); c.arc(sx, sy, 6, 0, 7); c.fill(); }
      c.fillStyle = '#8fd3ff'; c.beginPath(); c.moveTo(cx, cy - R0 - 2); c.lineTo(cx - 7, cy - R0 - 14); c.lineTo(cx + 7, cy - R0 - 14); c.closePath(); c.fill();
      c.font = '12px Hanken Grotesk, sans-serif'; let lx = 10; for (const a of arr) { if (lx > W - 40) break; c.fillStyle = PH_COL[a.ph]; c.fillText(a.ph, lx, H - 10); lx += c.measureText(a.ph).width + 10; } }
    c.fillStyle = '#fff'; c.font = '12px Hanken Grotesk, sans-serif'; c.fillText((key === 'vp' ? 'V_P 0–10 km/s' : 'ρ 0–8 g/cm³') + ' · ' + Tt('votre modèle', 'your model'), 10, 18);
    c.fillStyle = 'rgba(143,211,255,.9)'; c.fillText(Tt('— trajets des neutrinos', '— neutrino paths'), 10, 34); }

  // ---- seismograms of the selected event (data from the true model), picks, predictions of the students' model
  function traces(e) { const key = `${e.id}|${S.band}|${S.seed}|${S.mode}`; if (S.cache[key]) return S.cache[key]; return (S.cache[key] = C.seismogram(S.truth, e, S.band)); }
  function drawSeis() { const cv = $('#mS'); if (!cv) return; const [c, W, H] = sizeCanvas(cv, 300), e = S.events.find(x => x.id === S.sel); if (!e) return;
    const sg = traces(e), n = sg.z.length, tmax = n * sg.dt; if (!S.win) S.win = [0, tmax]; const [a, b] = S.win, L = 46, Rr = 12, top = 24, bot = 30, X = t => L + (t - a) / (b - a) * (W - L - Rr);
    c.fillStyle = PANEL(); c.fillRect(0, 0, W, H);
    const rows = [['Z', sg.z], ['H', sg.h]], rh = (H - top - bot) / 2;
    rows.forEach(([lab, tr], q) => { const y0 = top + rh * (q + 0.5); let mx = 1e-30; for (let k = 0; k < n; k++) mx = Math.max(mx, Math.abs(tr[k])); c.fillStyle = INK(); c.font = '600 13px Hanken Grotesk, sans-serif'; c.fillText(lab, 12, y0 + 4);
      c.strokeStyle = q ? '#2b5c9e' : INK(); c.lineWidth = 1; c.beginPath(); const k0 = Math.max(0, Math.floor(a / sg.dt)), k1 = Math.min(n - 1, Math.ceil(b / sg.dt)), step = Math.max(1, Math.floor((k1 - k0) / (W * 2)));
      for (let k = k0; k <= k1; k += step) { let lo = tr[k], hi = tr[k]; for (let u = k; u < Math.min(k + step, n); u++) { lo = Math.min(lo, tr[u]); hi = Math.max(hi, tr[u]); }
        const x = X(k * sg.dt); c.moveTo(x, y0 - hi / mx * rh * 0.48); c.lineTo(x, y0 - lo / mx * rh * 0.48); } c.stroke(); });
    // the synthetic of the students' model, shifted and scaled like in the waveform misfit (orange)
    if (S.showSyn && C.check(S.model)) { const fit1 = waveRes(S.model).fits[e.id], sy = synth(S.model, e); if (fit1) rows.forEach(([lab, tr], q) => { const st = q ? sy.h : sy.z, y0 = top + rh * (q + 0.5); let mx = 1e-30; for (let k = 0; k < n; k++) mx = Math.max(mx, Math.abs(tr[k]));
      c.strokeStyle = 'rgba(232,131,58,.85)'; c.lineWidth = 1; c.beginPath(); let first = true; for (let px = L; px <= W - Rr; px += 1) { const tl = a + (px - L) / (W - L - Rr) * (b - a), tab = sg.t0 + tl, x = (tab - fit1.shift - sy.t0) / sy.dt, i = Math.floor(x); if (i < 0 || i + 1 >= st.length) { first = true; continue; }
        const v = fit1.amp * (st[i] * (1 - (x - i)) + st[i + 1] * (x - i)); const y = y0 - v / mx * rh * 0.48; if (first) { c.moveTo(px, y); first = false; } else c.lineTo(px, y); } c.stroke(); }); }
    // axis
    c.strokeStyle = LINE(); c.beginPath(); c.moveTo(L, H - bot); c.lineTo(W - Rr, H - bot); c.stroke(); c.fillStyle = MUTE(); c.font = '12px Hanken Grotesk, sans-serif';
    const span = b - a, stp = [1, 2, 5, 10, 20, 50, 100, 200, 500].find(s => span / s < 10) || 1000; for (let t = Math.ceil(a / stp) * stp; t <= b; t += stp) { const x = X(t); c.fillRect(x, H - bot, 1, 4); c.fillText(String(t), x - 8, H - bot + 16); }
    c.fillText(Tt('temps depuis le début de l\'enregistrement (s) — l\'heure origine est inconnue', 'time since the start of the record (s) — the origin time is unknown'), L, 16);
    // predictions of the students' model, aligned on the picks (origin time removed)
    const pk = S.picks[e.id] || {}, pr = S.pred[e.id] || [], off = seisRes(S.model, { [e.id]: pr }).shifts[e.id];
    if (off != null) for (const x of pr) { const t = x.t + off; if (t < a || t > b) continue; const xx = X(t); c.strokeStyle = PH_COL[x.ph]; c.setLineDash([5, 4]); c.lineWidth = 1.2; c.beginPath(); c.moveTo(xx, top); c.lineTo(xx, H - bot); c.stroke(); c.setLineDash([]);
      c.fillStyle = PH_COL[x.ph]; c.font = '11px Hanken Grotesk, sans-serif'; c.fillText(x.ph + '?', xx + 2, H - bot - 4); }
    for (const [ph, t] of Object.entries(pk)) { if (t < a || t > b) continue; const xx = X(t); c.strokeStyle = PH_COL[ph] || '#000'; c.lineWidth = 2.5; c.beginPath(); c.moveTo(xx, top); c.lineTo(xx, H - bot); c.stroke();
      c.fillStyle = PH_COL[ph]; c.font = '600 13px Hanken Grotesk, sans-serif'; c.fillText(ph, xx + 3, top + 12); }
    cv._X = X; cv._inv = (x) => a + (x - L) / (W - L - Rr) * (b - a); cv._tmax = tmax; }
  function bindSeis() { const cv = $('#mS'); if (!cv) return;
    cv.onclick = (ev) => { const e = S.events.find(x => x.id === S.sel); if (!e || !cv._inv) return; const r = cv.getBoundingClientRect(), t = cv._inv(ev.clientX - r.left); if (t < 0 || t > cv._tmax) return;
      const pk = (S.picks[e.id] = S.picks[e.id] || {});
      if (ev.shiftKey || S.pickPh === 'del') { let best = null, bd = Infinity; for (const [ph, tt] of Object.entries(pk)) if (Math.abs(tt - t) < bd) { bd = Math.abs(tt - t); best = ph; } if (best) delete pk[best]; }
      else pk[S.pickPh] = +t.toFixed(2); update(); };
    cv.onwheel = (ev) => { if (!S.win) return; ev.preventDefault(); const r = cv.getBoundingClientRect(), t = cv._inv(ev.clientX - r.left), f = ev.deltaY > 0 ? 1.25 : 0.8, [a, b] = S.win;
      S.win = clampWin([t - (t - a) * f, t + (b - t) * f], cv._tmax); drawSeis(); }; }
  const clampWin = ([a, b], tmax) => { const w = Math.min(tmax, Math.max(5, b - a)); a = Math.max(0, Math.min(a, tmax - w)); return [a, a + w]; };
  function zoom(f) { const cv = $('#mS'); if (!cv || !S.win) return; const [a, b] = S.win, mid = (a + b) / 2; S.win = clampWin([mid - (b - a) * f / 2, mid + (b - a) * f / 2], cv._tmax); drawSeis(); }
  function pan(f) { const cv = $('#mS'); if (!cv || !S.win) return; const [a, b] = S.win, w = b - a; S.win = clampWin([a + f * w, b + f * w], cv._tmax); drawSeis(); }

  // ---- neutrinos: counts / no-oscillation counts, data and model, νμ-like and νe-like
  function drawNu() { const cv = $('#mN'); if (!cv) return; const [c, W, H] = sizeCanvas(cv, 230), nm = S.nuMod, o = S.nuObs, t = S.nuTrue; if (!o) return;
    c.fillStyle = PANEL(); c.fillRect(0, 0, W, H);
    const panels = [['mu', o.mu, Tt('νμ — données', 'νμ — data')], ['mu', nm && nm.mu, Tt('νμ — votre modèle', 'νμ — your model')], ['el', o.el, Tt('νe — données', 'νe — data')], ['el', nm && nm.el, Tt('νe — votre modèle', 'νe — your model')]];
    const pw = (W - 60) / 4, ph = H - 62, nc = C.NU.cz, ne = C.NU.eb.length - 1;
    panels.forEach(([k, arr, lab], q) => { const x0 = 40 + q * pw, y0 = 22; c.fillStyle = INK(); c.font = '12px Hanken Grotesk, sans-serif'; c.fillText(lab, x0, 14); if (!arr) return;
      for (let i = 0; i < nc; i++) for (let j = 0; j < ne; j++) { const ref = t[k + '0'][i * ne + j], v = arr[i * ne + j] / Math.max(ref, 1e-9), d = Math.max(-1, Math.min(1, v - 1));
        const col = d < 0 ? [255 + d * (255 - 43), 255 + d * (255 - 140), 255 + d * (255 - 190)] : [255, 255 - d * (255 - 92), 255 - d * (255 - 138)];
        c.fillStyle = `rgb(${col.map(Math.round).join(',')})`; c.fillRect(x0 + i * (pw - 8) / nc, y0 + (ne - 1 - j) * ph / ne, (pw - 8) / nc + 0.5, ph / ne + 0.5); }
      c.strokeStyle = LINE(); c.strokeRect(x0, y0, pw - 8, ph); c.fillStyle = MUTE(); c.fillText('−1', x0, y0 + ph + 13); c.fillText('cos z', x0 + (pw - 8) / 2 - 12, y0 + ph + 13); c.fillText('0', x0 + pw - 14, y0 + ph + 13); });
    c.fillStyle = MUTE(); c.save(); c.translate(12, 22 + ph); c.rotate(-Math.PI / 2); const eb = C.NU.eb, fe = v => v >= 1e3 ? (v / 1e3) + ' TeV' : v + ' GeV'; c.fillText(`E : ${fe(eb[0])} → ${fe(eb[eb.length - 1])}`, 0, 0); c.restore();
    c.fillText(Tt('couleur : comptes / comptes sans oscillation (bleu < 1 < rouge) · cos z = −1 : à travers le centre de Mars', 'colour: counts / counts without oscillation (blue < 1 < red) · cos z = −1: through the centre of Mars'), 40, H - 8); }

  // ---- profiles V_P, V_S, ρ, ρ·Z/A (your model; true one when revealed)
  function drawProf() { const cv = $('#mP'); if (!cv) return; const [c, W, H] = sizeCanvas(cv, 320), L = 52, Rr = 14, top = 26, bot = 36, X = v => L + v / 10 * (W - L - Rr), Y = d => top + d / C.R * (H - top - bot);
    c.fillStyle = PANEL(); c.fillRect(0, 0, W, H); c.strokeStyle = LINE(); c.strokeRect(L, top, W - L - Rr, H - top - bot);
    c.fillStyle = MUTE(); c.font = '12px Hanken Grotesk, sans-serif'; for (let v = 0; v <= 10; v += 2) c.fillText(String(v), X(v) - 4, H - bot + 15); for (let d = 0; d <= 3000; d += 500) c.fillText(String(d), 8, Y(d) + 4);
    c.fillText(Tt('profondeur (km)', 'depth (km)'), 4, 14); c.fillText('km/s · g/cm³', W - 100, H - 6);
    const curves = [['vp', '#ff5c8a', 'V_P'], ['vs', '#2b8cbe', 'V_S'], ['rho', '#1a8f5a', 'ρ'], ['rz', '#8d6e00', 'ρ·Z/A']];
    const draw = (m, dashed, alpha) => { if (!m || !C.check(m)) return; for (const [k, col] of curves) { c.strokeStyle = col; c.globalAlpha = alpha; c.lineWidth = dashed ? 1.3 : 2.2; c.setLineDash(dashed ? [5, 4] : k === 'rz' ? [2, 3] : []); c.beginPath();
      for (let q = 0; q <= 700; q++) { const d = C.R * q / 700, r = C.R - d - 1e-6, v = k === 'rz' ? C.prop(m, r, 'rho') * C.prop(m, r, 'zoa') : C.prop(m, r, k); c[q ? 'lineTo' : 'moveTo'](X(v), Y(d)); } c.stroke(); } c.setLineDash([]); c.globalAlpha = 1; };
    if (S.reveal) draw(S.truth, true, 0.85); draw(S.model, false, 1);
    let lx = L + 8; c.font = '12px Hanken Grotesk, sans-serif'; for (const [, col, lab] of curves) { c.fillStyle = col; c.fillText(lab, lx, top + 14); lx += c.measureText(lab).width + 14; }
    c.fillStyle = MUTE(); c.fillText(S.reveal ? Tt('trait plein : votre modèle · tirets : modèle vrai', 'solid: your model · dashed: true model') : Tt('votre modèle', 'your model'), lx + 6, top + 14); }

  // ---------------------------------------------------------------- model editor (in the main view)
  function editorHTML() { const m = S.model, f = (k, v, st, w) => `<input type="number" data-mk="${k}" value="${v}" step="${st}" style="width:${w || 74}px">`;
    let h = `<div class="mars-ed"><div class="row2" style="gap:14px;align-items:end">
      <label>${T('Base de la croûte (km)', 'Crust base (km)')}<br>${f('d1', m.d1, 1)}</label><label>${T('Transition du manteau (km)', 'Mantle transition (km)')}<br>${f('d2', m.d2, 10)}</label>
      <label>${T('Rayon du noyau (km)', 'Core radius (km)')}<br>${f('rc', m.rc, 10)}</label><label>${T('Profondeur de la CMB (km)', 'Depth of the CMB (km)')}<br><input type="number" id="mcmb" value="${Math.round(C.R - m.rc)}" step="10" style="width:74px"></label><label>${T('Couche fondue (km, 0 = aucune)', 'Molten layer (km, 0 = none)')}<br>${f('hm', m.hm, 10)}</label></div>
      <div style="overflow-x:auto"><table class="mars-t"><tr><th></th><th>V<sub>P</sub> ${T('haut', 'top')}</th><th>V<sub>P</sub> ${T('bas', 'bottom')}</th><th>V<sub>S</sub> ${T('haut', 'top')}</th><th>V<sub>S</sub> ${T('bas', 'bottom')}</th><th>ρ ${T('haut', 'top')}</th><th>ρ ${T('bas', 'bottom')}</th><th>Z/A</th></tr>`;
    for (const k of C.LAYERS) { const L = m.L[k]; h += `<tr><td>${T(...LNAME[k])}</td>${[0, 1].map(i => `<td>${f(k + '.vp.' + i, L.vp[i], 0.05, 64)}</td>`).join('')}${[0, 1].map(i => `<td>${f(k + '.vs.' + i, L.vs[i], 0.05, 64)}</td>`).join('')}${[0, 1].map(i => `<td>${f(k + '.rho.' + i, L.rho[i], 0.01, 64)}</td>`).join('')}<td>${f(k + '.zoa', L.zoa, 0.001, 70)}</td></tr>`; }
    return h + `</table></div><p class="hint">${T('km/s et g/cm³ ; les valeurs varient linéairement en rayon dans chaque couche. V<sub>S</sub> = 0 : couche liquide.', 'km/s and g/cm³; values vary linearly in radius inside each layer. V<sub>S</sub> = 0: liquid layer.')}</p></div>`; }
  function bindEditor() { const cmb = $('#mcmb'); if (cmb) cmb.onchange = () => { const v = +cmb.value; if (!Number.isFinite(v)) return; S.model.rc = C.R - v; update(); };
    for (const el of document.querySelectorAll('[data-mk]')) el.onchange = () => { const k = el.dataset.mk.split('.'), v = +el.value; if (!Number.isFinite(v)) return;
    if (k.length === 1) S.model[k[0]] = v; else if (k.length === 2) S.model.L[k[0]].zoa = v; else S.model.L[k[0]][k[1]][+k[2]] = v; update(); }; }
  function syncEditor() { for (const el of document.querySelectorAll('[data-mk]')) { const k = el.dataset.mk.split('.'), v = k.length === 1 ? S.model[k[0]] : k.length === 2 ? S.model.L[k[0]].zoa : S.model.L[k[0]][k[1]][+k[2]]; el.value = +(+v).toFixed(k[0] === 'd1' || k.length === 1 ? 0 : 3); } const cmb = $('#mcmb'); if (cmb) cmb.value = Math.round(C.R - S.model.rc); }

  // ---------------------------------------------------------------- misfit summary
  function showOut(mf) { if (!mf) return U().setOut(`<p class="bad">${T('Modèle incohérent : vérifiez les profondeurs (croûte < transition < couche fondue < noyau).', 'Inconsistent model: check the depths (crust < transition < molten layer < core).')}</p>`);
    const rows = mf.s.rows.map(r => `<tr><td>${Tt(...r.e.name)}</td><td style="color:${PH_COL[r.ph]};font-weight:600">${r.ph}</td><td>${r.obs.toFixed(1)}</td><td>${r.pred == null ? '—' : r.pred.toFixed(1)}</td><td class="${r.pred == null ? 'bad' : Math.abs(r.r) > 3 ? 'bad' : 'good'}">${r.pred == null ? T('absente du modèle', 'missing in the model') : (r.r >= 0 ? '+' : '') + r.r.toFixed(1)}</td></tr>`).join('');
    const g = mf.g; const dof = mf.n.n;
    U().setOut(`<table><tr><th>${T('Événement', 'Event')}</th><th>${T('Phase', 'Phase')}</th><th>${T('pointé (s)', 'pick (s)')}</th><th>${T('prédit (s)', 'predicted (s)')}</th><th>${T('résidu (s)', 'residual (s)')}</th></tr>${rows}</table>
      <p class="hint" style="margin:6px 0">${T('Heure origine inconnue : pour chaque événement, les résidus sont centrés. Un seul pointé ne contraint donc rien ; il faut au moins deux phases.', 'Unknown origin time: for each event the residuals are centred. A single pick constrains nothing; you need at least two phases.')}</p>
      <table><tr><th></th><th>${T('votre modèle', 'your model')}</th><th>${T('observé', 'observed')}</th></tr>
      <tr><td>${T('Masse (10²³ kg)', 'Mass (10²³ kg)')}</td><td>${(g.g.M / 1e23).toFixed(4)}</td><td>${(g.gt.M / 1e23).toFixed(4)} ± ${(C.MASS_SIG / 1e23).toFixed(3)} (${T('tolérance du TP', 'lab tolerance')})</td></tr>
      <tr><td>${T('Moment d\'inertie C/MR²', 'Moment of inertia C/MR²')}</td><td>${g.g.moi.toFixed(4)}</td><td>${g.gt.moi.toFixed(4)} ± ${C.MOI_SIG.toFixed(4)}</td></tr>
      <tr><td>${T('Profondeur de la CMB (km)', 'Depth of the CMB (km)')}</td><td>${Math.round(C.R - S.model.rc)}</td><td>${S.reveal ? Math.round(C.R - S.truth.rc) : T('cochez « montrer le modèle vrai »', 'tick « show the true model »')}</td></tr>
      ${S.w.wave ? `<tr><td>${T('Formes d\'onde : écart (Σ r²)', 'Waveforms: misfit (Σ r²)')}</td><td>${mf.wv.E.toFixed(1)}</td><td>${T('0 si les synthétiques collent aux traces (au bruit près)', '0 if the synthetics match the traces (up to the noise)')}</td></tr>` : ''}
      <tr><td>${T('Neutrinos : déviance de Poisson', 'Neutrinos: Poisson deviance')}</td><td>${mf.n.dev.toFixed(1)}</td><td>≈ ${dof} ${T('si le modèle est juste', 'if the model is right')}</td></tr>
      <tr><td><b>${T('Coût total J', 'Total cost J')}</b></td><td><b>${mf.J.toFixed(1)}</b></td><td>${S.hist.length > 1 ? T('ajustement', 'fit') + ' : ' + S.hist.map(x => x.toFixed(0)).join(' → ') : ''}</td></tr></table>
      ${S.scan ? `<p class="hint" style="margin:8px 0 2px">${T('Balayage du rayon du noyau (autres paramètres fixés) :', 'Scan of the core radius (other parameters fixed):')}</p><canvas id="mscanc" style="width:100%"></canvas>` : ''}`); drawScan(); }

  // ---------------------------------------------------------------- update cycle
  let pending = 0;
  function update() { clearTimeout(pending); pending = setTimeout(() => { if (!C.check(S.model)) { showOut(null); drawProf(); drawSection(); return; }
    S.pred = predict(S.model); const mf = misfit(S.model); S.nuMod = mf ? mf.nm : null; refresh(mf); }, 60); }
  function refresh(mf) { if (mf) { S.pred = predict(S.model); S.nuMod = mf.nm; } syncEditor(); drawSection(); drawSeis(); drawNu(); drawProf(); drawInv(); showOut(mf || misfit(S.model)); }
  function redraw() { drawGlobe(); drawSection(); drawSeis(); drawNu(); drawProf(); drawInv(); }

  // ---------------------------------------------------------------- controls (left panel) and view
  function evListHTML() { return S.events.map(e => `<label class="ck"><input type="radio" name="mev" value="${e.id}" ${e.id === S.sel ? 'checked' : ''}> <span><b>${Tt(...e.name)}</b> · ${(e.D / D2R).toFixed(1)}°${e.kind === 'quake' ? ` · M ${e.mag}` : ''}<br><small class="hint">${T(...e.note)}</small></span></label>`).join(''); }
  function renderCtlList() { const el = $('#mevl'); if (el) { el.innerHTML = evListHTML(); for (const r of document.querySelectorAll('[name=mev]')) r.onchange = () => { S.sel = r.value; S.win = null; show(); }; } }
  function ctl() { const ph = [...C.PHASES, 'del']; if (!S.truth) { S.events = EV0.map(e => ({ ...e })); newTruth(); }
    return `<h2>${T('Mars en 1D : sismologie et neutrinos', 'Mars in 1D: seismology and neutrinos')}</h2>
      <p class="hint">${T('Une station : le sismomètre d\'InSight à Elysium Planitia (4,50° N, 135,62° E). Au même endroit, un détecteur de neutrinos parfait — <b>fictif</b>. Retrouvez la structure de Mars (V<sub>P</sub>, V<sub>S</sub>, ρ, Z/A).', 'One station: InSight\'s seismometer in Elysium Planitia (4.50° N, 135.62° E). At the same place, a perfect neutrino detector — <b>fictional</b>. Find the structure of Mars (V<sub>P</sub>, V<sub>S</sub>, ρ, Z/A).')} ${T('Sources des faits : en bas de la fiche de TP.', 'Sources of the facts: at the end of the lab sheet.')}</p>
      <div class="f"><label for="mmode">${T('Planète « vraie »', '"True" planet')}</label><select id="mmode"><option value="ref" ${S.mode === 'ref' ? 'selected' : ''}>${Tt('Mars de référence (modèle publié simplifié)', 'Reference Mars (simplified published model)')}</option><option value="hidden" ${S.mode === 'hidden' ? 'selected' : ''}>${Tt('Modèle caché tiré au hasard', 'Hidden random model')}</option></select></div>
      ${S.mode === 'hidden' ? `<div class="row2"><button class="btn alt" id="mseed">${T('Nouveau tirage', 'New draw')}</button></div>` : ''}
      <div class="f"><label class="ck"><input type="checkbox" id="mrev" ${S.reveal ? 'checked' : ''}> ${T('Montrer le modèle vrai (profils en tirets)', 'Show the true model (dashed profiles)')}</label></div>
      <div class="f"><label>${T('Événements', 'Events')}</label><div id="mevl" style="display:grid;gap:6px"></div>
        <div class="row2"><button class="btn alt" id="mq">${T('+ séisme aléatoire', '+ random marsquake')}</button><button class="btn alt" id="mi">${T('+ impact aléatoire', '+ random impact')}</button></div></div>
      <div class="two"><div class="f"><label for="mf1">${T('f min (Hz)', 'f min (Hz)')} = <b id="mf1v">${S.band[0]}</b></label><input id="mf1" type="range" min="0.02" max="1" step="0.01" value="${S.band[0]}"></div>
        <div class="f"><label for="mf2">${T('f max (Hz)', 'f max (Hz)')} = <b id="mf2v">${S.band[1]}</b></label><input id="mf2" type="range" min="0.2" max="8" step="0.1" value="${S.band[1]}"></div></div>
      <div class="f"><label for="mph">${T('Pointer la phase (clic sur la trace ; Maj + clic : effacer)', 'Pick the phase (click on the trace; Shift + click: delete)')}</label><select id="mph">${ph.map(p => `<option value="${p}" ${p === S.pickPh ? 'selected' : ''}>${p === 'del' ? Tt('effacer le pointé le plus proche', 'delete the nearest pick') : p}</option>`).join('')}</select></div>
      <div class="f"><label for="mexp">${T('Neutrinos : nombre d\'événements attendus', 'Neutrinos: expected number of events')} = <b id="mexpv">${S.expo}</b></label><p class="hint">${T('Sur Mars, les trajets sont courts et l\'effet de matière est faible : avec 10⁶ événements, le modèle de départ et le vrai sont presque indiscernables (χ² ≈ 4 sur 160 cases). Pour une inversion avec les neutrinos seuls, montez à 10⁹ – 10¹⁰ : c\'est irréaliste, et c\'est voulu.', 'On Mars the paths are short and the matter effect is weak: with 10⁶ events the starting and the true models are almost indistinguishable (χ² ≈ 4 over 160 bins). For an inversion with the neutrinos alone, go up to 10⁹ – 10¹⁰: it is unrealistic, on purpose.')}</p><input id="mexp" type="range" min="4" max="11" step="0.1" value="${Math.log10(S.expo)}"></div>
      <div class="f"><label for="meran">${T('Neutrinos : gamme d\'énergie', 'Neutrinos: energy range')}</label><select id="meran">${[['osc', ['oscillations : 1 – 40 GeV', 'oscillations: 1 – 40 GeV']], ['wide', ['plus large : 1 – 1000 GeV', 'wider: 1 – 1000 GeV']], ['abs', ['absorption : 1 TeV – 1 PeV', 'absorption: 1 TeV – 1 PeV']]].map(([k, l]) => `<option value="${k}" ${S.erange === k ? 'selected' : ''}>${Tt(...l)}</option>`).join('')}</select>
        <p class="hint">${T(`Pour la Terre, Goos, Fuji et al. (2026) trouvent la sensibilité entre 1 et 11 GeV environ, avec la résonance MSW vers 3 GeV dans le noyau externe et 7 GeV dans le manteau, et l\'absorption au-delà de ~1 TeV. Sur Mars, la densité d\'électrons est plus faible, donc la résonance monte : E<sub>rés</sub> ∝ 1/(ρ·Z/A), soit ~${C.eRes(1.75).toFixed(0)} GeV dans le manteau et ~${C.eRes(3.07).toFixed(0)} GeV dans le noyau. Au-delà du TeV, les oscillations disparaissent et c\'est l\'absorption qui parle : elle voit ρ (le nombre de nucléons), pas ρ·Z/A. Le nombre d\'événements est compté dans la gamme choisie ; le vrai flux atmosphérique chute vite (∝ E<sup>−1,7</sup> par décade d\'énergie en événements).`, `For the Earth, Goos, Fuji et al. (2026) find the sensitivity between about 1 and 11 GeV, with the MSW resonance near 3 GeV in the outer core and 7 GeV in the mantle, and absorption above ~1 TeV. On Mars the electron density is lower, so the resonance moves up: E<sub>res</sub> ∝ 1/(ρ·Z/A), i.e. ~${C.eRes(1.75).toFixed(0)} GeV in the mantle and ~${C.eRes(3.07).toFixed(0)} GeV in the core. Above a TeV the oscillations vanish and absorption takes over: it sees ρ (the number of nucleons), not ρ·Z/A. The number of events is counted within the chosen range; the real atmospheric flux falls fast (∝ E<sup>−1.7</sup> per energy decade in events).`)}</p></div>
      <details class="adv" open><summary>${T('Ajustement (Gauss-Newton amorti)', 'Fit (damped Gauss-Newton)')}</summary>
        <p class="hint">${T('Paramètres libres :', 'Free parameters:')}</p>
        <div style="display:grid;gap:2px">${PARS.map(p => `<label class="ck"><input type="checkbox" data-fp="${p[0]}" ${S.fitOn[p[0]] ? 'checked' : ''}> ${T(...p[1])}</label>`).join('')}</div>
        <div class="f"><label>${T('Poids des données', 'Data weights')}</label>
          <div class="row2" style="flex-wrap:wrap;gap:4px">${[['all', ['temps + neutrinos + masse', 'times + neutrinos + mass']], ['times', ['temps seuls', 'times only']], ['wave', ['formes d\'onde seules', 'waveforms only']], ['nu', ['neutrinos seuls', 'neutrinos only']]].map(([k, l]) => `<button class="btn alt" data-wp="${k}">${T(...l)}</button>`).join('')}</div>
          ${[['seis', ['temps sismiques', 'seismic times']], ['wave', ['formes d\'onde', 'waveforms']], ['nu', ['neutrinos', 'neutrinos']], ['geo', ['masse et inertie', 'mass and inertia']]].map(([k, l]) => `<label style="display:flex;gap:8px;align-items:center">${T(...l)} <input type="range" data-w="${k}" min="0" max="2" step="0.1" value="${S.w[k]}" style="flex:1"> <b id="mw${k}">${S.w[k]}</b></label>`).join('')}</div>
        <div class="f"><label for="mwm">${T('Écart en formes d\'onde', 'Waveform misfit')}</label><select id="mwm"><option value="trace" ${S.wmode === 'trace' ? 'selected' : ''}>${Tt('traces brutes (détaillé, sauts de cycle)', 'raw traces (detailed, cycle skipping)')}</option><option value="env" ${S.wmode === 'env' ? 'selected' : ''}>${Tt('enveloppes (RMS glissante sur 3 s, plus lisse)', 'envelopes (running RMS over 3 s, smoother)')}</option></select></div>
        <label class="ck"><input type="checkbox" id="msyn" ${S.showSyn ? 'checked' : ''}> ${T('Superposer le synthétique de votre modèle (orange)', 'Overlay the synthetic of your model (orange)')}</label>
        <p class="hint">${T('Neutrinos seuls : ils ne voient que la densité d\'électrons n<sub>e</sub> ∝ ρ·Z/A le long du trajet. ρ et Z/A du noyau sont donc dégénérés (cochez les deux pour le voir) ; le préréglage libère le rayon du noyau, l\'épaisseur de la couche fondue, ρ de chaque manteau et ρ du noyau. Les oscillations rendent le coût très ondulé : depuis le modèle de départ, Gauss-Newton tombe dans un minimum local. Balayez d\'abord le rayon du noyau, puis ajustez. Avec le modèle de référence, les neutrinos seuls placent le « noyau » vers 1 790 km : le haut de la couche fondue, pas la CMB (1 650 km). C\'est l\'histoire d\'InSight : un noyau de ~1 830 km (Stähler et al. 2021), puis une couche silicatée fondue au-dessus d\'un noyau plus petit (Khan et al. 2023 ; Samuel et al. 2023).', 'Neutrinos only: they see only the electron density n<sub>e</sub> ∝ ρ·Z/A along the path. Core ρ and Z/A are therefore degenerate (tick both to see it); the preset frees the core radius, the molten-layer thickness, the ρ of each mantle and core ρ. Oscillations make the cost very wavy: from the starting model Gauss-Newton falls into a local minimum. Scan the core radius first, then fit. With the reference model, neutrinos alone put the « core » near 1,790 km: the top of the molten layer, not the CMB (1,650 km). This is the InSight story: a ~1,830 km core (Stähler et al. 2021), then a molten silicate layer above a smaller core (Khan et al. 2023; Samuel et al. 2023).')}</p>
        <p class="hint">${T('Formes d\'onde : heure origine et amplitude ajustées pour chaque événement. Partez d\'un modèle déjà ajusté sur les temps, sinon gare aux sauts de cycle. Même ainsi, le coût baisse sans atteindre celui du modèle vrai : une seule station, et des couches dont les paramètres ne peuvent qu\'être mis à l\'échelle (le gradient du manteau ne change pas).', 'Waveforms: origin time and amplitude fitted for each event. Start from a model already fitted on the times, otherwise beware of cycle skipping. Even so, the cost drops without reaching that of the true model: a single station, and layers whose parameters can only be scaled (the mantle gradient does not change).')}</p>
        <div class="row2"><button class="btn" id="mfit">${T('Ajuster (8 itérations)', 'Fit (8 iterations)')}</button><button class="btn alt" id="mscan">${T('Balayer le rayon du noyau', 'Scan the core radius')}</button><button class="btn alt" id="mreset">${T('Repartir du modèle de départ', 'Back to the starting model')}</button></div></details>
      <div class="row2"><button class="btn alt" id="mdl">${T('Télécharger les données (CSV)', 'Download the data (CSV)')}</button><button class="btn alt" id="mdm">${T('Télécharger le modèle (JSON)', 'Download the model (JSON)')}</button></div>`; }
  function viewHTML() { return `<div class="mars-v">
      <div class="mars-2"><div class="plot"><canvas id="mG"></canvas></div><div class="plot"><canvas id="mX"></canvas></div></div>
      <div class="plot"><div class="row2" style="padding:6px 8px;gap:6px;align-items:center"><b id="mstit"></b><span style="flex:1"></span>
        <button class="btn alt" data-z="0.5">＋</button><button class="btn alt" data-z="2">－</button><button class="btn alt" data-p="-0.5">◀</button><button class="btn alt" data-p="0.5">▶</button><button class="btn alt" data-z="all">${T('tout', 'all')}</button>
        <label class="ck" style="align-items:center"><input type="radio" name="mcol" value="vp" ${S.colorBy === 'vp' ? 'checked' : ''}> V<sub>P</sub></label><label class="ck" style="align-items:center"><input type="radio" name="mcol" value="rho" ${S.colorBy === 'rho' ? 'checked' : ''}> ρ</label></div>
        <canvas id="mS"></canvas></div>
      <div class="plot"><canvas id="mN"></canvas></div>
      <div class="mars-2"><div class="plot"><canvas id="mP"></canvas></div><div class="plot" style="padding:8px 10px">${editorHTML()}</div></div>
      <div class="plot" style="padding:6px 8px"><div class="row2" style="gap:6px;align-items:center"><b>${T('Modèles inversés', 'Inverted models')}</b><span style="flex:1"></span><button class="btn alt" id="minvclr" style="margin-right:40px">${T('effacer', 'clear')}</button></div><canvas id="mI"></canvas><div id="mIl" style="overflow-x:auto"></div></div></div>`; }
  function style() { if ($('#marsCSS')) return; const s = document.createElement('style'); s.id = 'marsCSS';
    s.textContent = `.mars-v{display:grid;gap:10px}.mars-2{display:grid;grid-template-columns:repeat(auto-fit,minmax(300px,1fr));gap:10px}.mars-v .plot canvas{display:block;width:100%}
      .mars-v .btn.alt{min-height:34px;padding:2px 10px}.mars-t{border-collapse:collapse;font-size:13px}.mars-t td,.mars-t th{padding:2px 4px;text-align:left}.mars-t input,.mars-ed input{min-height:32px;border:1px solid var(--line);border-radius:5px;background:var(--bg);padding:2px 4px;font-size:14px}
      .mars-ed label{font-size:13px;color:var(--mute)}#mG{cursor:grab;touch-action:none}#mS{cursor:crosshair}`; document.head.appendChild(s); }
  function show() { style(); if (!S.truth) { S.events = EV0.map(e => ({ ...e })); newTruth(); }
    $('#view').className = 'view'; $('#view').innerHTML = viewHTML(); $('#vtitle').innerHTML = T('Mars : une station, des séismes, des impacts et des neutrinos', 'Mars: one station, marsquakes, impacts and neutrinos');
    const e = S.events.find(x => x.id === S.sel); $('#mstit').innerHTML = e ? T(...e.name) + ` — Δ = ${(e.D / D2R).toFixed(1)}° — ${S.band[0]}–${S.band[1]} Hz` : '';
    renderCtlList(); bindGlobe(); bindSeis(); bindEditor(); { const cl = $('#minvclr'); if (cl) cl.onclick = () => { S.inv = []; drawInv(); }; }
    for (const b of document.querySelectorAll('[data-z]')) b.onclick = () => { if (b.dataset.z === 'all') { S.win = null; drawSeis(); } else zoom(+b.dataset.z); };
    for (const b of document.querySelectorAll('[data-p]')) b.onclick = () => pan(+b.dataset.p);
    for (const r of document.querySelectorAll('[name=mcol]')) r.onchange = () => { S.colorBy = r.value; drawSection(); };
    const dl = $('#dl'); if (dl) dl.innerHTML = '';
    redraw(); update(); }
  function bind() { renderCtlList(); const on = (id, ev, fn) => { const el = $('#' + id); if (el) el[ev] = fn; };
    on('mmode', 'onchange', e => { S.mode = e.target.value; newTruth(); U().rerender(); show(); });
    on('mseed', 'onclick', () => { S.seed++; newTruth(); show(); });
    on('mrev', 'onchange', e => { S.reveal = e.target.checked; drawProf(); drawInv(); });
    on('mq', 'onclick', () => { randomEvent('quake'); renderCtlList(); show(); });
    on('mi', 'onclick', () => { randomEvent('impact'); renderCtlList(); show(); });
    const band = (id, i) => on(id, 'onchange', e => { S.band[i] = +e.target.value; if (S.band[0] >= S.band[1]) S.band[i ? 0 : 1] = i ? Math.max(0.02, S.band[1] / 2) : Math.min(8, S.band[0] * 2); $('#mf1v').textContent = S.band[0]; $('#mf2v').textContent = S.band[1]; show(); });
    band('mf1', 0); band('mf2', 1);
    on('mph', 'onchange', e => { S.pickPh = e.target.value; });
    on('mexp', 'oninput', e => { $('#mexpv').textContent = Math.round(10 ** +e.target.value); });
    on('mexp', 'onchange', e => { S.expo = Math.round(10 ** +e.target.value); makeNu(); update(); });
    for (const c of document.querySelectorAll('[data-fp]')) c.onchange = () => { S.fitOn[c.dataset.fp] = c.checked ? 1 : 0; };
    for (const r of document.querySelectorAll('[data-w]')) r.oninput = () => { S.w[r.dataset.w] = +r.value; $('#mw' + r.dataset.w).textContent = r.value; update(); };
    const PRE = { all: [{ seis: 1, wave: 0, nu: 1, geo: 1 }, FIT0], times: [{ seis: 1, wave: 0, nu: 0, geo: 0 }, FIT0], wave: [{ seis: 0, wave: 1, nu: 0, geo: 0 }, FIT0],
      nu: [{ seis: 0, wave: 0, nu: 1, geo: 0 }, { rc: 1, hm: 1, umrho: 1, lmrho: 1, corerho: 1 }] };
    for (const b of document.querySelectorAll('[data-wp]')) b.onclick = () => { const [w, f] = PRE[b.dataset.wp]; Object.assign(S.w, w); S.fitOn = { ...f }; if (b.dataset.wp === 'nu' && S.expo < 1e9) { S.expo = 1e9; makeNu(); } U().rerender(); show(); update(); };
    on('meran', 'onchange', e => { S.erange = e.target.value; C.NU.eb = C.NU_RANGES[S.erange]; makeNu(); S.hist = []; update(); });
    on('mwm', 'onchange', e => { S.wmode = e.target.value; S.hist = []; update(); });
    on('msyn', 'onchange', e => { S.showSyn = e.target.checked; drawSeis(); });
    on('mfit', 'onclick', async () => { if (S.busy) return; S.busy = true; const b = $('#mfit'); b.disabled = true; try { await fit(8); } finally { S.busy = false; b.disabled = false; } });
    on('mscan', 'onclick', async () => { if (S.busy) return; S.busy = true; try { await scanRc(); } finally { S.busy = false; } });
    on('mreset', 'onclick', () => { S.model = C.startModel(); S.hist = []; update(); });
    on('mdl', 'onclick', () => download('mars_data.csv', dataCSV(), 'text/csv'));
    on('mdm', 'onclick', () => download('mars_model.json', JSON.stringify(S.model, null, 1), 'application/json')); }
  function dataCSV() { let s = `# flexOPT Lab — Mars. ${Tt('Données synthétiques', 'Synthetic data')} (${S.mode}). InSight ${C.INSIGHT.lat}N ${C.INSIGHT.lon}E\n# picks: event,distance_deg,depth_km,phase,t_since_record_start_s\n`;
    for (const e of S.events) for (const [ph, t] of Object.entries(S.picks[e.id] || {})) s += `${e.id},${(e.D / D2R).toFixed(2)},${e.depth},${ph},${t.toFixed(2)}\n`;
    s += `# neutrinos (perfect fictional detector): flavour,cosz_min,cosz_max,E_min_GeV,E_max_GeV,counts,expected_without_oscillation\n`;
    const nc = C.NU.cz, ne = C.NU.eb.length - 1; for (const k of ['mu', 'el']) for (let i = 0; i < nc; i++) for (let j = 0; j < ne; j++)
      s += `${k === 'mu' ? 'numu' : 'nue'},${(-1 + i / nc).toFixed(2)},${(-1 + (i + 1) / nc).toFixed(2)},${C.NU.eb[j]},${C.NU.eb[j + 1]},${S.nuObs[k][i * ne + j]},${S.nuTrue[k + '0'][i * ne + j].toFixed(2)}\n`;
    const g = C.massMoI(S.truth); return s + `# mass_kg,${g.M.toExponential(5)},${C.MASS_SIG.toExponential(1)}\n# moment_of_inertia,${g.moi.toFixed(4)},${C.MOI_SIG}\n`; }
  function download(name, text, type) { try { U().keepFile(name, new Blob([text], { type })); } catch (e) {} const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); }

  // ---------------------------------------------------------------- lab sheet
  function guide(c) { const T = c.T;
    return `<h3>${T('Objectif', 'Goal')}</h3><p>${T('Retrouver un modèle 1D de Mars (V<sub>P</sub>, V<sub>S</sub>, ρ, Z/A en fonction de la profondeur) à partir de trois jeux de données de natures différentes : temps d\'arrivée des ondes sismiques à une seule station, comptages de neutrinos atmosphériques ayant traversé la planète, masse et moment d\'inertie.', 'Recover a 1-D model of Mars (V<sub>P</sub>, V<sub>S</sub>, ρ, Z/A versus depth) from three very different data sets: seismic arrival times at a single station, counts of atmospheric neutrinos that crossed the planet, and the mass and moment of inertia.')}</p>
      <h3>${T('Ce qui est réel, ce qui est fictif', 'What is real, what is fictional')}</h3><ul>
      <li>${T('Réels : la position d\'InSight (4,5024° N, 135,6234° E, Golombek et al. 2020), les distances des événements S1222a (37°), S1094b (58,5°), S1000a (126,7°), la masse de Mars et l\'ordre de grandeur de son moment d\'inertie (0,363–0,365).', 'Real: InSight\'s position (4.5024° N, 135.6234° E, Golombek et al. 2020), the distances of the events S1222a (37°), S1094b (58.5°), S1000a (126.7°), the mass of Mars and the range of its moment of inertia (0.363–0.365).')}</li>
      <li>${T('Simplifiés : le modèle de référence (arrondi, inspiré des résultats d\'InSight : noyau d\'environ 1650 km de rayon sous une couche silicatée fondue d\'environ 150 km), les sismogrammes (rais dans des coquilles de vitesse constante, impulsions et coda synthétiques, bruit) et le flux de neutrinos (forme du flux atmosphérique terrestre).', 'Simplified: the reference model (rounded, inspired by InSight results: a core of about 1650 km radius beneath a molten silicate layer about 150 km thick), the seismograms (rays in constant-velocity shells, synthetic pulses and coda, noise) and the neutrino flux (shape of the Earth\'s atmospheric flux).')}</li>
      <li>${T('Fictif : le détecteur de neutrinos parfait (il distingue νe et νμ, mesure exactement l\'énergie et la direction).', 'Fictional: the perfect neutrino detector (it tells νe from νμ and measures the energy and direction exactly).')}</li></ul>
      <h3>${T('Rappel', 'Reminder')}</h3><p>${T('Temps de trajet d\'un rai de paramètre p dans une Terre sphérique :', 'Travel time of a ray with parameter p in a spherical planet:')}</p>
      <div class="eq">p = r sin i / v,&nbsp;&nbsp; Δ(p) = 2∫ p v / (r √(r² − p²v²)) dr,&nbsp;&nbsp; T(p) = 2∫ r / (v √(r² − p²v²)) dr</div>
      <p>${T('Neutrinos : trois saveurs, segments de densité constante, comme le module Neurthino de flexOPT.jl. Le terme de matière ne dépend que de la densité d\'électrons :', 'Neutrinos: three flavours, constant-density segments, as in flexOPT.jl\'s Neurthino module. The matter term depends only on the electron density:')}</p>
      <div class="eq">H = U diag(0, Δm²₂₁, Δm²₃₁) U† / 2E + diag(√2 G<sub>F</sub> N<sub>A</sub> ρ Z/A, 0, 0)</div>
      <p>${T('Les ondes sismiques voient V<sub>P</sub> et V<sub>S</sub>, les neutrinos voient ρ·Z/A, la gravité voit ρ. Aucune donnée seule ne suffit.', 'Seismic waves see V<sub>P</sub> and V<sub>S</sub>, neutrinos see ρ·Z/A, gravity sees ρ. No data set is enough on its own.')}</p>
      <h3>${T('À faire', 'To do')}</h3><ol>
      <li>${T('Choisissez S1222a. Avec les pointés P et S fournis, comparez les arrivées prédites par le modèle de départ (tirets) aux données. Modifiez les vitesses du manteau dans le tableau.', 'Pick S1222a. With the P and S picks provided, compare the arrivals predicted by the starting model (dashed) with the data. Change the mantle velocities in the table.')}</li>
      <li>${T('Changez la bande de fréquence : où voyez-vous le mieux P, S, ScS ? Pointez d\'autres phases (clic sur la trace).', 'Change the frequency band: where do you see P, S, ScS best? Pick more phases (click on the trace).')}</li>
      <li>${T('S1000a est à 126,7° : pourquoi n\'y a-t-il pas de P ? Quelles phases restent ?', 'S1000a is at 126.7°: why is there no P? Which phases remain?')}</li>
      <li>${T('Regardez les neutrinos : à quelles directions et énergies votre modèle s\'écarte-t-il des données ? Changez le rayon et le Z/A du noyau.', 'Look at the neutrinos: at which directions and energies does your model depart from the data? Change the core radius and Z/A.')}</li>
      <li>${T('Lancez l\'ajustement avec les trois données, puis avec une seule à la fois (poids à 0). Qu\'est-ce qui reste mal contraint ?', 'Run the fit with the three data sets, then with one at a time (weights at 0). What remains poorly constrained?')}</li>
      <li>${T('Neutrinos seuls : bouton « neutrinos seuls » (10⁹ événements, irréaliste). Ajustez depuis le modèle de départ, puis balayez le rayon du noyau et ajustez à nouveau. Quelle profondeur de CMB trouvez-vous ? Montrez le modèle vrai : qu\'ont vu les neutrinos ?', 'Neutrinos only: button « neutrinos only » (10⁹ events, unrealistic). Fit from the starting model, then scan the core radius and fit again. Which CMB depth do you find? Show the true model: what did the neutrinos see?')}</li>
      <li>${T('Énergies plus hautes : refaites l\'inversion neutrinos seuls en gamme « absorption ». Quel paramètre devient contraint, et pourquoi ρ et Z/A du noyau ne sont-ils plus dégénérés si l\'on combine les deux gammes ?', 'Higher energies: redo the neutrinos-only inversion in the « absorption » range. Which parameter becomes constrained, and why are core ρ and Z/A no longer degenerate if both ranges are combined?')}</li>
      <li>${T('Formes d\'onde : ajustez d\'abord les temps, puis « formes d\'onde seules », en traces brutes puis en enveloppes, à 0,1–1 Hz puis 0,05–0,3 Hz. Comparez les synthétiques (orange) aux traces. Le coût baisse-t-il jusqu\'à celui du modèle vrai ?', 'Waveforms: first fit the times, then « waveforms only », with raw traces then envelopes, at 0.1–1 Hz then 0.05–0.3 Hz. Compare the synthetics (orange) with the traces. Does the cost go down to that of the true model?')}</li>
      <li>${T('Passez au modèle caché tiré au hasard et retrouvez-le. Comparez avec le modèle vrai à la fin.', 'Switch to the hidden random model and recover it. Compare with the true model at the end.')}</li></ol>
      <h3>${T('Pour le compte rendu', 'For the report')}</h3><ul>
      <li>${T('Pourquoi un seul pointé par événement ne contraint-il rien, et pourquoi S − P est-il une donnée robuste ?', 'Why does a single pick per event constrain nothing, and why is S − P a robust datum?')}</li>
      <li>${T('Quelle combinaison de paramètres les neutrinos contraignent-ils ? Et la masse avec le moment d\'inertie ?', 'Which combination of parameters do the neutrinos constrain? And the mass with the moment of inertia?')}</li>
      <li>${T('Pourquoi un ajustement local (Gauss-Newton) se bloque-t-il avec les neutrinos seuls et avec les formes d\'onde, mais pas avec les temps d\'arrivée ?', 'Why does a local fit (Gauss-Newton) get stuck with neutrinos alone and with waveforms, but not with arrival times?')}</li>
      <li>${T('Le nombre d\'événements neutrinos nécessaire pour voir le noyau : combien d\'années faudrait-il avec un vrai détecteur ?', 'The number of neutrino events needed to see the core: how many years would a real detector need?')}</li></ul>
      <h3>${T('Sources', 'Sources')}</h3><ul>
      <li>${T('Position d\'InSight', 'InSight\'s landing position')} — <a href="https://pmc.ncbi.nlm.nih.gov/articles/PMC7583488" target="_blank" rel="noopener">Golombek et al. (2020), Nature Communications</a></li>
      <li>${T('S1222a : magnitude, date, distance (37°)', 'S1222a: magnitude, date, distance (37°)')} — <a href="https://spiral.imperial.ac.uk/bitstream/10044/1/113193/5/Geophysical%20Research%20Letters%20-%202023%20-%20Fernando%20-%20A%20Tectonic%20Origin%20for%20the%20Largest%20Marsquake%20Observed%20by%20InSight.pdf" target="_blank" rel="noopener">Kawamura et al. (2023), Geophysical Research Letters · Fernando et al. (2023), Geophysical Research Letters</a></li>
      <li>${T('Impacts S1094b et S1000a : cratères, distances', 'Impacts S1094b and S1000a: craters, distances')} — <a href="https://www.usgs.gov/publications/largest-recent-impact-craters-mars-orbital-imaging-and-surface-seismic-co" target="_blank" rel="noopener">Posiolova et al. (2022), Science</a></li>
      <li>${T('Catalogue des séismes de la mission', 'Marsquake catalogue of the mission')} — <a href="https://aminer.org/pub/648ce6bed68f896efa8adf97/the-marsquake-service-since-the-insight-mission-to-mars" target="_blank" rel="noopener">InSight Marsquake Service (2023)</a></li>
      <li>${T('Sensibilité des oscillations à l\'intérieur de la Terre (gammes d\'énergie, résonances MSW)', 'Sensitivity of oscillations to the Earth\'s interior (energy ranges, MSW resonances)')} — <a href="https://doi.org/10.1016/j.epsl.2026.120354" target="_blank" rel="noopener">Goos, Fuji, Durand, Van Elewyck, Coelho, Mittelstaedt &amp; Deniz (2026), Earth and Planetary Science Letters 696, 120354</a></li>
      <li>${T('Section efficace ν–nucléon aux hautes énergies', 'High-energy ν–nucleon cross-section')} — <a href="https://doi.org/10.1103/PhysRevD.58.093009" target="_blank" rel="noopener">Gandhi, Quigg, Reno &amp; Sarcevic (1998), Physical Review D</a></li>
      <li>${T('Premier rayon du noyau (~1 830 km)', 'First core radius (~1,830 km)')} — <a href="https://doi.org/10.1126/science.abi7730" target="_blank" rel="noopener">Stähler et al. (2021), Science</a></li>
      <li>${T('Rayon du noyau et couche silicatée fondue', 'Core radius and molten silicate layer')} — <a href="https://www.nature.com/articles/s41586-023-06586-4" target="_blank" rel="noopener">Khan et al. (2023), Nature · Samuel et al. (2023), Nature</a></li>
      <li>${T('Masse et rayon de Mars', 'Mass and radius of Mars')} — <a href="https://nssdc.gsfc.nasa.gov/planetary/factsheet/marsfact.html" target="_blank" rel="noopener">NASA, Mars Fact Sheet</a></li>
      <li>${T('Moment d\'inertie de Mars', 'Moment of inertia of Mars')} — <a href="https://arxiv.org/abs/1811.09198" target="_blank" rel="noopener">arXiv:1811.09198</a></li>
      <li>${T('Oscillations des neutrinos : flexOPT.jl, module Neurthino (src/Neurthino/Matter.jl, NeurthinoRelated.jl) ; paramètres de set_oscillation_parameters(:normal).', 'Neutrino oscillations: flexOPT.jl, Neurthino module (src/Neurthino/Matter.jl, NeurthinoRelated.jl); parameters of set_oscillation_parameters(:normal).')}</li>
      <li>${T('Exponentielle d\'une matrice 3 × 3 sans diagonalisation', 'Exponential of a 3 × 3 matrix without diagonalisation')} — Ohlsson & Snellman (2000), Journal of Mathematical Physics 41, 2768</li></ul>
      <p class="hint">${T('Nos choix, qui ne viennent d\'aucun article : le modèle de référence arrondi, le modèle de départ, les modèles cachés aléatoires, les sismogrammes synthétiques, le flux de neutrinos, le détecteur parfait et la tolérance sur la masse. Les positions de Cerberus Fossae et des deux cratères sont approchées pour retrouver les distances publiées.', 'Our choices, taken from no paper: the rounded reference model, the starting model, the random hidden models, the synthetic seismograms, the neutrino flux, the perfect detector and the tolerance on the mass. The positions of Cerberus Fossae and of the two craters are approximate, placed to match the published distances.')}</p>`; }

  window.LabMars = { ctl, bind, show, redraw, guide, state: S, dbg: { misfit, waveRes, C, fit } };
})();
