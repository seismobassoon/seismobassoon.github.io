// flexOPT Terrain — ground-penetrating radar processing: dewow, time zero, background removal, gain, band-pass,
// hyperbola (diffraction) fitting for the velocity, time -> depth conversion.
(function (root) {
  'use strict';
  const TS = (typeof module !== 'undefined' && module.exports) ? require('./tseis.js') : root.TSEIS;
  // data: Float32Array ntr*ns (trace-major). Returns a processed copy.
  function processGPR(g, o = {}) {
    const { ns, ntr } = g; let d = Float32Array.from(g.data);
    const tr = (i) => d.subarray(i * ns, (i + 1) * ns);
    if (o.dewow > 0) { const w = Math.max(3, Math.round(o.dewow / g.dtns));   // running mean (ns window) removed
      for (let i = 0; i < ntr; i++) { const x = tr(i), c = new Float64Array(ns + 1); for (let k = 0; k < ns; k++) c[k + 1] = c[k] + x[k];
        const y = new Float32Array(ns); for (let k = 0; k < ns; k++) { const a = Math.max(0, k - (w >> 1)), b = Math.min(ns, k + (w >> 1) + 1); y[k] = x[k] - (c[b] - c[a]) / (b - a); } x.set(y); } }
    let t0 = 0;
    if (o.tzero) { // time zero: median over traces of the first sample above 20 % of the trace maximum, minus a quarter period
      const f = []; for (let i = 0; i < ntr; i += Math.max(1, ntr >> 6)) { const x = tr(i); let mx = 0; for (const v of x) mx = Math.max(mx, Math.abs(v)); for (let k = 0; k < ns; k++) if (Math.abs(x[k]) > 0.2 * mx) { f.push(k); break; } }
      f.sort((a, b) => a - b); t0 = f[f.length >> 1] || 0;
      const per = g.freqMHz > 0 ? 1e3 / g.freqMHz / g.dtns : 4; t0 = Math.max(0, Math.round(t0 - per / 4)); }
    if (t0 > 0) { const nd = new Float32Array(ntr * ns); for (let i = 0; i < ntr; i++) nd.set(d.subarray(i * ns + t0, (i + 1) * ns), i * ns); d = nd; }
    if (o.bgr) { const m = new Float64Array(ns); for (let i = 0; i < ntr; i++) { const x = tr(i); for (let k = 0; k < ns; k++) m[k] += x[k] / ntr; }
      for (let i = 0; i < ntr; i++) { const x = tr(i); for (let k = 0; k < ns; k++) x[k] -= m[k]; } }
    if (o.f1 > 0 || o.f2 > 0) for (let i = 0; i < ntr; i++) { const x = tr(i); x.set(TS.bandpass(x, g.dtns * 1e-9, (o.f1 || 0) * 1e6, (o.f2 || 0) * 1e6)); }
    if (o.gain === 'agc') for (let i = 0; i < ntr; i++) { const x = tr(i); x.set(TS.agc(x, Math.max(3, Math.round((o.agcWin || 10) / g.dtns)))); }
    else if (o.gain === 'tpow') for (let i = 0; i < ntr; i++) { const x = tr(i); for (let k = 0; k < ns; k++) x[k] *= (k * g.dtns) ** (o.tpow || 1.5); }
    else if (o.gain === 'exp') for (let i = 0; i < ntr; i++) { const x = tr(i); for (let k = 0; k < ns; k++) x[k] *= Math.exp((o.alpha || 0.03) * k * g.dtns); }
    return { ...g, data: d, t0 };
  }
  // two-way time of a point diffractor at (x0, depth z0) seen at x, for velocity v (m/ns) and antenna offset s
  const hyper = (x, x0, z0, v, s = 0) => (Math.hypot(x - x0 - s / 2, z0) + Math.hypot(x - x0 + s / 2, z0)) / v;
  // fit (x0, t0 apex two-way time, v) to clicked points [{x, t}] by a small grid + Gauss-Newton search
  function fitHyperbola(pts, s = 0) {
    if (pts.length < 3) return null; const ap = pts.reduce((a, p) => (p.t < a.t ? p : a));
    let best = null;
    for (let v = 0.04; v <= 0.3; v += 0.0025) for (let dx = -1; dx <= 1; dx += 0.05) { const x0 = ap.x + dx * 0.5, z0 = Math.max(0.01, v * ap.t / 2);
      const e = pts.reduce((a, p) => a + (hyper(p.x, x0, z0, v, s) - p.t) ** 2, 0); if (!best || e < best.e) best = { x0, z0, v, e }; }
    const rms = Math.sqrt(best.e / pts.length); return { x0: best.x0, t0: 2 * best.z0 / best.v, depth: best.z0, v: best.v, eps: (0.2998 / best.v) ** 2, rms };
  }
  const api = { processGPR, hyper, fitHyperbola };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.TGPR = api;
})(typeof self !== 'undefined' ? self : this);
