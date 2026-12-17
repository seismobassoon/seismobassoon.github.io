// flexOPT Terrain — seismic: trace processing, first-break picking, travel-time tomography
// (eikonal by fast sweeping, rays by back-tracing -grad T, damped and smoothed Gauss-Newton with an optional painted prior).
(function (root) {
  'use strict';

  // ------------------------------------------------------------------ FFT (radix 2, in place) and processing
  function fft(re, im, inv = false) {
    const n = re.length;
    for (let i = 1, j = 0; i < n; i++) { let b = n >> 1; for (; j & b; b >>= 1) j ^= b; j ^= b; if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; } }
    for (let len = 2; len <= n; len <<= 1) { const a = (inv ? 2 : -2) * Math.PI / len, wr = Math.cos(a), wi = Math.sin(a);
      for (let i = 0; i < n; i += len) { let cr = 1, ci = 0;
        for (let k = 0; k < len / 2; k++) { const p = i + k, q = p + len / 2, tr = re[q] * cr - im[q] * ci, ti = re[q] * ci + im[q] * cr;
          re[q] = re[p] - tr; im[q] = im[p] - ti; re[p] += tr; im[p] += ti; const nr = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = nr; } } }
    if (inv) for (let i = 0; i < n; i++) { re[i] /= n; im[i] /= n; }
  }
  // zero-phase band-pass with cosine tapers: pass [f1, f2] Hz, tapers of width w = f1 below and 0.25 f2 above
  function bandpass(x, dt, f1, f2) {
    if (!(f1 > 0) && !(f2 > 0)) return Float32Array.from(x);
    let n = 1; while (n < 2 * x.length) n <<= 1;
    const re = new Float64Array(n), im = new Float64Array(n); let mean = 0; for (const v of x) mean += v; mean /= x.length;
    for (let i = 0; i < x.length; i++) re[i] = x[i] - mean;
    fft(re, im); const df = 1 / (n * dt);
    for (let k = 0; k < n; k++) { const f = Math.min(k, n - k) * df; let g = 1;
      if (f1 > 0) { if (f < f1 / 2) g = 0; else if (f < f1) g *= 0.5 - 0.5 * Math.cos(Math.PI * (f - f1 / 2) / (f1 / 2)); }
      if (f2 > 0) { const w = 0.25 * f2; if (f > f2 + w) g = 0; else if (f > f2) g *= 0.5 + 0.5 * Math.cos(Math.PI * (f - f2) / w); }
      re[k] *= g; im[k] *= g; }
    fft(re, im, true); return Float32Array.from(re.subarray(0, x.length));
  }
  function agc(x, win) {   // automatic gain control, window in samples
    const n = x.length, y = new Float32Array(n), h = Math.max(1, win >> 1); let s = 0, c = 0;
    const e = new Float64Array(n + 1); for (let i = 0; i < n; i++) e[i + 1] = e[i] + Math.abs(x[i]);
    for (let i = 0; i < n; i++) { const a = Math.max(0, i - h), b = Math.min(n, i + h + 1); const m = (e[b] - e[a]) / (b - a); y[i] = m > 0 ? x[i] / m : 0; }
    return y;
  }
  // processing chain applied to one trace (all options optional)
  function process(x, dt, o = {}) {
    let y = (o.f1 > 0 || o.f2 > 0) ? bandpass(x, dt, o.f1, o.f2) : demean(x);
    if (o.agc > 0) y = agc(y, Math.round(o.agc / dt));
    if (o.tpow > 0) for (let i = 0; i < y.length; i++) y[i] *= (i * dt) ** o.tpow;
    return y;
  }
  const demean = (x) => { let m = 0; for (const v of x) m += v; m /= x.length; return Float32Array.from(x, v => v - m); };

  // ------------------------------------------------------------------ first-break picking
  // modified energy ratio (Wong et al. 2009): (E_after / E_before)^3 * |x|^3, sharp at the onset
  function mer(x, L) {
    const n = x.length, c = new Float64Array(n + 1); for (let i = 0; i < n; i++) c[i + 1] = c[i] + x[i] * x[i];
    const r = new Float64Array(n), eps = 1e-12 * (c[n] / n + 1e-30);
    for (let i = L; i < n - L; i++) { const b = c[i] - c[i - L], a = c[i + L] - c[i]; r[i] = ((a + eps) / (b + eps)) ** 3 * Math.abs(x[i]) ** 3; }
    return r;
  }
  // best onset in a time window [t0, t1] (s); L = energy window (s)
  function autoPick(x, dt, t0, t1, L = 0.004) {
    const Ls = Math.max(3, Math.round(L / dt)), r = mer(x, Ls), a = Math.max(Ls, Math.floor(t0 / dt)), b = Math.min(x.length - Ls - 1, Math.ceil(t1 / dt));
    let best = -1, bi = -1; for (let i = a; i <= b; i++) if (r[i] > best) { best = r[i]; bi = i; }
    return bi < 0 ? NaN : bi * dt;
  }

  // AIC onset (Maeda 1985) inside [a, b] samples: minimises k log var(x[a..k]) + (n-k) log var(x[k..b])
  function aic(x, a, b) { a = Math.max(0, a); b = Math.min(x.length - 1, b); const n = b - a + 1; if (n < 8) return a;
    const c1 = new Float64Array(n + 1), c2 = new Float64Array(n + 1); for (let i = 0; i < n; i++) { const v = x[a + i]; c1[i + 1] = c1[i] + v; c2[i + 1] = c2[i] + v * v; }
    let best = Infinity, bk = a; for (let k = 3; k < n - 3; k++) { const v1 = c2[k] / k - (c1[k] / k) ** 2, m2 = n - k, s1 = c1[n] - c1[k], v2 = (c2[n] - c2[k]) / m2 - (s1 / m2) ** 2;
      const A = k * Math.log(v1 + 1e-30) + m2 * Math.log(v2 + 1e-30); if (A < best) { best = A; bk = a + k; } } return bk; }
  // first break: first sample in [t0, t1] where |x| exceeds frac x max(|x| in window), refined by AIC just before it
  function firstBreak(x, dt, t0, t1, frac = 0.1, back = 0.01) {
    const a = Math.max(0, Math.floor(t0 / dt)), b = Math.min(x.length - 1, Math.ceil(t1 / dt)); let mx = 0; for (let i = a; i <= b; i++) mx = Math.max(mx, Math.abs(x[i]));
    let c = -1; for (let i = a; i <= b; i++) if (Math.abs(x[i]) > frac * mx) { c = i; break; } if (c < 0) return NaN;
    const k = aic(x, c - Math.round(back / dt), c + Math.round(0.002 / dt)); return k * dt; }
  // ------------------------------------------------------------------ eikonal (fast sweeping, Zhao 2005) on a regular grid
  // grid: nx * nz nodes, spacing h, x from x0, z from 0 (down). slow[i + j*nx]. Source (xs, zs) anywhere.
  function eikonal(g, slow, xs, zs) {
    const { nx, nz, h, x0 } = g, T = new Float64Array(nx * nz).fill(Infinity);
    const si = (xs - x0) / h, sj = zs / h, R = 3;
    for (let j = Math.max(0, Math.floor(sj - R)); j <= Math.min(nz - 1, Math.ceil(sj + R)); j++)
      for (let i = Math.max(0, Math.floor(si - R)); i <= Math.min(nx - 1, Math.ceil(si + R)); i++) {
        const d = Math.hypot(i - si, j - sj) * h; if (d <= R * h) { const k = i + j * nx; T[k] = d * slow[k]; } }
    const upd = (i, j) => { const k = i + j * nx; if (!isFinite(T[k]) && false) return;
      const a = Math.min(i > 0 ? T[k - 1] : Infinity, i < nx - 1 ? T[k + 1] : Infinity), b = Math.min(j > 0 ? T[k - nx] : Infinity, j < nz - 1 ? T[k + nx] : Infinity);
      const f = slow[k] * h; let t;
      if (!isFinite(a) && !isFinite(b)) return;
      if (Math.abs(a - b) >= f) t = Math.min(a, b) + f; else t = 0.5 * (a + b + Math.sqrt(2 * f * f - (a - b) ** 2));
      if (t < T[k]) T[k] = t; };
    for (let it = 0; it < 6; it++) {
      const old = T.slice();
      for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) upd(i, j);
      for (let j = 0; j < nz; j++) for (let i = nx - 1; i >= 0; i--) upd(i, j);
      for (let j = nz - 1; j >= 0; j--) for (let i = 0; i < nx; i++) upd(i, j);
      for (let j = nz - 1; j >= 0; j--) for (let i = nx - 1; i >= 0; i--) upd(i, j);
      let ch = 0; for (let k = 0; k < T.length; k++) if (isFinite(T[k])) ch = Math.max(ch, Math.abs(old[k] - T[k]) / (T[k] + 1e-12)); if (it > 1 && ch < 1e-6) break;
    }
    return T;
  }
  function sampleN(g, f, x, z) {   // bilinear interpolation of a nodal field
    const { nx, nz, h, x0 } = g; let u = (x - x0) / h, v = z / h; u = Math.min(Math.max(u, 0), nx - 1.000001); v = Math.min(Math.max(v, 0), nz - 1.000001);
    const i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, k = i + j * nx;
    return (1 - a) * (1 - b) * f[k] + a * (1 - b) * f[k + 1] + (1 - a) * b * f[k + nx] + a * b * f[k + nx + 1];
  }
  // ray from (xr, zr) back to the source (xs, zs) along -grad T; returns polyline and distributes length bilinearly to model nodes
  function traceRay(g, T, xs, zs, xr, zr, acc) {
    const { nx, nz, h, x0 } = g, step = h / 4, pts = [[xr, zr]]; let x = xr, z = zr;
    const gradAt = (x, z) => { const e = h * 0.5;
      const tx = (sampleN(g, T, x + e, z) - sampleN(g, T, x - e, z)) / (2 * e), tz = (sampleN(g, T, x, Math.min(z + e, (nz - 1) * h)) - sampleN(g, T, x, Math.max(z - e, 0))) / (Math.min(z + e, (nz - 1) * h) - Math.max(z - e, 0));
      return [tx, tz]; };
    for (let it = 0; it < 20 * (nx + nz) * 4; it++) {
      const d = Math.hypot(x - xs, z - zs); let nxp, nzp;
      if (d <= 1.5 * h) { nxp = xs; nzp = zs; } else { const [gx, gz] = gradAt(x, z), n = Math.hypot(gx, gz) || 1; nxp = x - step * gx / n; nzp = Math.max(0, Math.min((nz - 1) * h, z - step * gz / n)); }
      const L = Math.hypot(nxp - x, nzp - z); if (acc) depositLen(g, acc, 0.5 * (x + nxp), 0.5 * (z + nzp), L);
      x = nxp; z = nzp; pts.push([x, z]); if (x === xs && z === zs) break;
    }
    return pts;
  }
  function depositLen(g, acc, x, z, L) { const { nx, h, x0, nz } = g; let u = (x - x0) / h, v = z / h; u = Math.min(Math.max(u, 0), nx - 1.000001); v = Math.min(Math.max(v, 0), nz - 1.000001);
    const i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, k = i + j * nx;
    acc.add(k, (1 - a) * (1 - b) * L); acc.add(k + 1, a * (1 - b) * L); acc.add(k + nx, (1 - a) * b * L); acc.add(k + nx + 1, a * b * L); }
  // sparse row accumulator
  class Row { constructor() { this.m = new Map(); } add(k, v) { this.m.set(k, (this.m.get(k) || 0) + v); } }

  // forward: travel times (s) and sensitivity rows for all picks. picks: [{sx, rx, t (s), w}]
  // model slowness on the model grid gm; eikonal on a grid refined by factor r
  function forward(gm, slowM, picks, { r = 2, rays = false } = {}) {
    const gf = { nx: (gm.nx - 1) * r + 1, nz: (gm.nz - 1) * r + 1, h: gm.h / r, x0: gm.x0 }, slowF = new Float64Array(gf.nx * gf.nz);
    // fine-grid slowness: bilinear, but air nodes (gm.fixed) never leak into the ground: a fine node takes the air value only when its nearest model node is air
    const fx = gm.fixed;
    for (let j = 0; j < gf.nz; j++) for (let i = 0; i < gf.nx; i++) { const x = gf.x0 + i * gf.h, z = j * gf.h;
      if (!fx) { slowF[i + j * gf.nx] = sampleN(gm, slowM, x, z); continue; }
      let u = (x - gm.x0) / gm.h, v = z / gm.h; u = Math.min(Math.max(u, 0), gm.nx - 1.000001); v = Math.min(Math.max(v, 0), gm.nz - 1.000001);
      const a = Math.floor(u), b = Math.floor(v), fu = u - a, fv = v - b, ks = [a + b * gm.nx, a + 1 + b * gm.nx, a + (b + 1) * gm.nx, a + 1 + (b + 1) * gm.nx], ws = [(1 - fu) * (1 - fv), fu * (1 - fv), (1 - fu) * fv, fu * fv];
      const near = ks[ws.indexOf(Math.max(...ws))]; if (fx[near]) { slowF[i + j * gf.nx] = slowM[near]; continue; }
      let sw = 0, sv = 0; ks.forEach((k, q) => { if (!fx[k]) { sw += ws[q]; sv += ws[q] * slowM[k]; } }); slowF[i + j * gf.nx] = sv / sw; }
    const bySrc = new Map(); picks.forEach((p, n) => { const key = p.sx + ',' + (p.sz || 0); if (!bySrc.has(key)) bySrc.set(key, []); bySrc.get(key).push(n); });
    const tcalc = new Float64Array(picks.length), G = new Array(picks.length), paths = rays ? new Array(picks.length) : null;
    for (const [key, list] of bySrc) { const sx = picks[list[0]].sx, sz = picks[list[0]].sz || 0, T = eikonal(gf, slowF, sx, sz);
      for (const n of list) { const p = picks[n]; tcalc[n] = sampleN(gf, T, p.rx, p.rz || 0); const row = new Row();
        const pts = traceRay(gf, T, sx, sz, p.rx, p.rz || 0, { add: (k, v) => { /* fine-grid node -> model nodes */ const i = k % gf.nx, j = (k / gf.nx) | 0; depositLen(gm, row, gf.x0 + i * gf.h, j * gf.h, v); } });
        G[n] = row; if (paths) paths[n] = pts; } }
    return { tcalc, G, paths };
  }

  // CGLS for min ||A x - b||^2 with A given as a function pair (A x, A^T y)
  function cgls(Ax, ATy, b, n, iters = 200, tol = 1e-8) {
    const x = new Float64Array(n); let r = Float64Array.from(b), s = ATy(r), p = Float64Array.from(s), gamma = dot(s, s); const g0 = gamma;
    for (let it = 0; it < iters && gamma > tol * tol * g0; it++) { const q = Ax(p), alpha = gamma / (dot(q, q) || 1e-300);
      for (let i = 0; i < n; i++) x[i] += alpha * p[i]; for (let i = 0; i < r.length; i++) r[i] -= alpha * q[i];
      s = ATy(r); const gn = dot(s, s), beta = gn / gamma; gamma = gn; for (let i = 0; i < n; i++) p[i] = s[i] + beta * p[i]; }
    return x;
  }
  const dot = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * b[i]; return s; };

  // one Gauss-Newton step on slowness with smoothing (lam, zWeight) and an optional prior (sPrior, wPrior per node)
  function gnStep(gm, slow, picks, fw, { lam = 10, zWeight = 0.3, sRef = null, wPrior = null, sigma = 1e-3, vmin = 100, vmax = 6000, fixed = null } = {}) {
    const N = gm.nx * gm.nz, M = picks.length, rows = fw.G.map(r => [...r.m].filter(([k]) => !(fixed && fixed[k]))), w = picks.map(p => (p.w ?? 1) / (p.err || sigma));
    const res = picks.map((p, n) => p.t - fw.tcalc[n]);
    // regularisation operators on (slow + dx): first differences in x and z, scaled by mean slowness
    let sc = 0, nf = 0; for (let k = 0; k < N; k++) if (!(fixed && fixed[k])) { sc += slow[k]; nf++; } sc /= Math.max(1, nf); const ax = lam / sc, az = lam * zWeight / sc;
    const pairs = []; for (let j = 0; j < gm.nz; j++) for (let i = 0; i < gm.nx; i++) { const k = i + j * gm.nx, fx = (q) => fixed && fixed[q]; if (fx(k)) continue; if (i < gm.nx - 1 && !fx(k + 1)) pairs.push([k, k + 1, ax]); if (j < gm.nz - 1 && !fx(k + gm.nx)) pairs.push([k, k + gm.nx, az]); }
    const priorIdx = []; if (wPrior && sRef) for (let k = 0; k < N; k++) if (wPrior[k] > 0) priorIdx.push(k);
    const Mtot = M + pairs.length + priorIdx.length, b = new Float64Array(Mtot);
    for (let n = 0; n < M; n++) b[n] = w[n] * res[n];
    pairs.forEach(([k, l, a], q) => { b[M + q] = -a * (slow[l] - slow[k]); });
    priorIdx.forEach((k, q) => { b[M + pairs.length + q] = -wPrior[k] * lam / sc * (slow[k] - sRef[k]); });
    const Ax = (x) => { const y = new Float64Array(Mtot);
      for (let n = 0; n < M; n++) { let s = 0; for (const [k, v] of rows[n]) s += v * x[k]; y[n] = w[n] * s; }
      pairs.forEach(([k, l, a], q) => { y[M + q] = a * (x[l] - x[k]); });
      priorIdx.forEach((k, q) => { y[M + pairs.length + q] = wPrior[k] * lam / sc * x[k]; }); return y; };
    const ATy = (y) => { const x = new Float64Array(N);
      for (let n = 0; n < M; n++) { const c = w[n] * y[n]; for (const [k, v] of rows[n]) x[k] += v * c; }
      pairs.forEach(([k, l, a], q) => { x[l] += a * y[M + q]; x[k] -= a * y[M + q]; });
      priorIdx.forEach((k, q) => { x[k] += wPrior[k] * lam / sc * y[M + pairs.length + q]; }); return x; };
    const dx = cgls(Ax, ATy, b, N, 300);
    const out = new Float64Array(N); for (let k = 0; k < N; k++) out[k] = fixed && fixed[k] ? slow[k] : Math.min(1 / vmin, Math.max(1 / vmax, slow[k] + dx[k]));
    return out;
  }
  // Gauss-Newton iterations with a backtracking line search on the data misfit + regularisation; yields after each iteration
  function* invert(gm, slow0, picks, o = {}) {
    let slow = Float64Array.from(slow0), fw = forward(gm, slow, picks), phi = chi2(picks, fw.tcalc, o.sigma);
    yield { it: 0, slow, fw, chi2: phi, rms: rms(picks, fw.tcalc) };
    for (let it = 1; it <= (o.iters || 8); it++) {
      const full = gnStep(gm, slow, picks, fw, o); let a = 1, ok = false, cand, fwc, phic;
      for (let ls = 0; ls < 5; ls++) { cand = slow.map((s, k) => s + a * (full[k] - s)); fwc = forward(gm, cand, picks); phic = chi2(picks, fwc.tcalc, o.sigma);
        if (phic < phi) { ok = true; break; } a *= 0.5; }
      if (!ok) { yield { it, slow, fw, chi2: phi, rms: rms(picks, fw.tcalc), stalled: true }; break; }
      slow = cand; fw = fwc; phi = phic; yield { it, slow, fw, chi2: phi, rms: rms(picks, fw.tcalc), step: a };
      if (phi < 1) break;
    }
  }
  const chi2 = (picks, tcalc, sigma = 1e-3) => { let s = 0, n = 0; picks.forEach((p, i) => { const e = (p.err || sigma); s += ((p.t - tcalc[i]) / e) ** 2; n++; }); return s / Math.max(1, n); };
  const rms = (picks, tcalc) => Math.sqrt(picks.reduce((a, p, i) => a + (p.t - tcalc[i]) ** 2, 0) / Math.max(1, picks.length));
  function coverage(gm, G) { const c = new Float64Array(gm.nx * gm.nz); for (const r of G) for (const [k, v] of r.m) c[k] += v; return c; }

  // estimate the source position from first breaks: grid search on xs, linear least squares for (t0, slowness) on near offsets
  function estimateSource(rx, t, guess, { maxOff = 20, span = 15, step = 0.05 } = {}) {
    const ok = rx.map((x, i) => [x, t[i]]).filter(([, tt]) => isFinite(tt) && tt > 0); if (ok.length < 4) return null;
    let best = null;
    for (let xs = guess - span; xs <= guess + span + 1e-9; xs += step) {
      const use = ok.filter(([x]) => Math.abs(x - xs) <= maxOff); if (use.length < 4) continue;
      let n = 0, sa = 0, sb = 0, saa = 0, sab = 0; for (const [x, tt] of use) { const a = Math.abs(x - xs); n++; sa += a; sb += tt; saa += a * a; sab += a * tt; }
      const den = n * saa - sa * sa; if (Math.abs(den) < 1e-12) continue; const p = (n * sab - sa * sb) / den, t0 = (sb - p * sa) / n; if (p <= 0) continue;
      let e = 0; for (const [x, tt] of use) e += (tt - t0 - p * Math.abs(x - xs)) ** 2; e /= use.length;
      if (!best || e < best.e) best = { xs: +xs.toFixed(2), v: 1 / p, t0, e, n: use.length };
    }
    if (best) best.rms = Math.sqrt(best.e); return best;
  }
  const api = { estimateSource, fft, bandpass, agc, process, mer, autoPick, aic, firstBreak, eikonal, sampleN, traceRay, forward, gnStep, invert, cgls, chi2, rms, coverage };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.TSEIS = api;
})(typeof self !== 'undefined' ? self : this);
