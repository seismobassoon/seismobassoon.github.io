// flexOPT Lab — task 8: SeLFiE. Data features measured on families of 2-D models, a small learner, permutation
// importance, an out-of-distribution « don't know » flag, and the sensitivity kernels of the same features.
// Physics core only (no DOM): runs in the browser (window.LabEngine) and in Node (tests, precomputed data set).
(function (root) {
  'use strict';
  const E = root.LabEngine || (typeof require !== 'undefined' ? require('./lab-engine.js') : null);
  const NX = 48, NZ = 28, H = 1, PAD = 15;
  const CMIN = 0.7, CMAX = 1.8;
  const SHOTS = [[8, 2], [39, 2]];
  const RECS = [...Array(8)].map((_, q) => [Math.round(4 + q * 40 / 7), 2]);
  const FTYPES = ['t1', 'amp', 'late'];          // first-arrival time, log peak amplitude, late / early energy (log)
  const FAMS = { train: ['layers', 'layersDisc'], unseen: ['dip', 'smooth', 'lvl'] };
  const TARGETS = ['vs', 'vd', 'zc', 'lat'];
  // regions used to compare kernels with targets (rows j, inclusive-exclusive)
  const REGION = { vs: [0, 7], vd: [18, NZ] };

  // ---------------------------------------------------------------- random numbers (seeded)
  function rng(seed) { let s = (seed >>> 0) || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; }
  const gauss = (r) => { let u = 0; while (!u) u = r(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * r()); };

  // ---------------------------------------------------------------- model families: velocity c(i, j), i horizontal, j depth
  function layered(r, nIf) { const z = [...Array(nIf)].map(() => 4 + Math.floor(20 * r())).sort((a, b) => a - b);
    let v = [...Array(nIf + 1)].map(() => 0.8 + 0.9 * r()); if (r() < 0.8) v.sort((a, b) => a - b);
    return (i, j) => { let k = 0; while (k < z.length && j >= z[k]) k++; return v[k]; }; }
  const GEN = {
    layers(r) { return layered(r, 1 + Math.floor(3 * r())); },
    layersDisc(r) { const f = layered(r, 1 + Math.floor(2 * r())), ic = 6 + 36 * r(), jc = 5 + 19 * r(), rad = 3 + 4 * r(), a = (r() < 0.5 ? -1 : 1) * (0.15 + 0.15 * r());
      return (i, j) => f(i, j) * ((i - ic) ** 2 + (j - jc) ** 2 < rad * rad ? 1 + a : 1); },
    dip(r) { const z0 = 8 + 12 * r(), s = Math.tan((r() * 50 - 25) * Math.PI / 180), v1 = 0.8 + 0.4 * r(), v2 = v1 + 0.2 + 0.5 * r();
      return (i, j) => (j >= z0 + s * (i - NX / 2) ? v2 : v1); },
    smooth(r) { const b = [...Array(4)].map(() => [NX * r(), NZ * r(), 4 + 6 * r(), 0.35 * (2 * r() - 1)]), g = 0.01 + 0.02 * r(), v0 = 0.8 + 0.3 * r();
      return (i, j) => v0 + g * j + b.reduce((s, [x, z, w, a]) => s + a * Math.exp(-((i - x) ** 2 + (j - z) ** 2) / (2 * w * w)), 0); },
    lvl(r) { const z1 = 5 + Math.floor(6 * r()), z2 = z1 + 3 + Math.floor(5 * r()), v1 = 1.0 + 0.3 * r(), vl = v1 * (0.65 + 0.15 * r()), v3 = v1 + 0.2 + 0.4 * r();
      return (i, j) => (j < z1 ? v1 : j < z2 ? vl : v3); },
  };
  function modelVel(fam, seed) { const r = rng(seed * 2654435761 + fam.length * 97), f = GEN[fam](r), c = new Float64Array(NX * NZ);
    for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) c[i + j * NX] = Math.min(CMAX, Math.max(CMIN, f(i, j))); return c; }

  // ---------------------------------------------------------------- physical properties (targets)
  function targets(c) { const prof = new Float64Array(NZ); let lat = 0;
    for (let j = 0; j < NZ; j++) { let s = 0, s2 = 0; for (let i = 0; i < NX; i++) { const v = c[i + j * NX]; s += v; s2 += v * v; } const m = s / NX; prof[j] = m; lat += Math.sqrt(Math.max(0, s2 / NX - m * m)) / m; }
    const mean = (a, b) => { let s = 0; for (let j = a; j < b; j++) s += prof[j]; return s / (b - a); };
    let zc = 1, gm = -1; for (let j = 1; j < NZ; j++) { const g = Math.abs(prof[j] - prof[j - 1]); if (g > gm) { gm = g; zc = j; } }
    return { vs: mean(...REGION.vs), vd: mean(...REGION.vd), zc, lat: lat / NZ }; }

  // ---------------------------------------------------------------- simulation (SH, free surface on top, same dt and length for every model)
  const G = E.makeGrid(NX, NZ, H, PAD);
  const DT = 0.9 * 0.5 * H / CMAX, F0 = CMIN / (10 * H), NT = Math.ceil((1.1 * Math.hypot(NX, NZ) * H / CMIN + 1.5 / F0) / DT);
  const WAV = E.wavelet(NT, DT, F0, 'ricker');
  function toModel(c) { const m = E.uniformModel(G, { rho: 1, mu: 1 });
    for (let j = -G.P; j < G.nz + G.P; j++) for (let i = -G.P; i < G.nx + G.P; i++) { const ii = Math.min(NX - 1, Math.max(0, i)), jj = Math.min(NZ - 1, Math.max(0, j)), v = c[ii + jj * NX]; m.mu[G.idx(i, j)] = v * v; }
    return m; }
  function makeSim(c) { return E.makeSim('SH', G, toModel(c), { form: 'div', scheme: 'OPT', bc: { top: 'free' }, spongeAmp: 3 * CMAX / (G.P * H) }); }
  const REC = Int32Array.from(RECS.map(([i, j]) => G.idx(i, j)));
  function forward(c, store) { const S = makeSim(c); return { S, fw: SHOTS.map(([i, j]) => E.runForward(S, [{ k: G.idx(i, j), w: WAV }], REC, NT, DT, store)) }; }

  // ---------------------------------------------------------------- features of one trace (noise added with a seed: real data are noisy)
  const W1 = Math.round(1.5 / F0 / DT);        // window after the first arrival (≈ 1.5 periods)
  function traceFeatures(tr, r, noise = 0.01) { const n = tr.length; let mx = 0; for (let k = 0; k < n; k++) mx = Math.max(mx, Math.abs(tr[k]));
    const u = new Float64Array(n); for (let k = 0; k < n; k++) u[k] = tr[k] + noise * mx * gauss(r);
    let k1 = 0; while (k1 < n - 1 && Math.abs(u[k1]) < 0.1 * mx) k1++;
    let pk = 0; for (let k = 0; k < n; k++) pk = Math.max(pk, Math.abs(u[k]));
    let e1 = 1e-30, e2 = 1e-30; for (let k = 0; k < n; k++) { const v = u[k] * u[k]; if (k >= k1 && k < k1 + W1) e1 += v; else if (k >= k1 + W1) e2 += v; }
    return { t1: k1 * DT, amp: Math.log10(pk), late: Math.log10(e2 / e1), k1 }; }
  // feature vector of a model: type-major, then shot, then receiver
  const FEAT_NAMES = []; for (const t of FTYPES) for (let s = 0; s < SHOTS.length; s++) for (let q = 0; q < RECS.length; q++) FEAT_NAMES.push({ t, s, q, off: RECS[q][0] - SHOTS[s][0] });
  function features(fws, seed) { const r = rng(seed * 7 + 3), x = new Float64Array(FEAT_NAMES.length), tf = [];
    for (let s = 0; s < fws.length; s++) for (let q = 0; q < RECS.length; q++) tf.push(traceFeatures(fws[s].traces[q], r));
    FEAT_NAMES.forEach((f, k) => { x[k] = tf[f.s * RECS.length + f.q][f.t]; }); return { x, tf }; }

  // ---------------------------------------------------------------- sensitivity kernels of the features (adjoint, exact for the discrete scheme)
  // t1  : cross-correlation travel-time kernel, adjoint source w·u̇ / ∫ w ü u       (δT)
  // amp : δ ln A ≈ ∫ w u δu / ∫ w u², window around the first arrival                (amplitude)
  // late: δ ln(E_late / E_early) = 2∫ w_l u δu / E_l − 2∫ w_e u δu / E_e               (energy ratio)
  function featureKernel(c, fk) { const f = FEAT_NAMES[fk], S = makeSim(c), [si, sj] = SHOTS[f.s];
    const fw = E.runForward(S, [{ k: G.idx(si, sj), w: WAV }], REC, NT, DT, true), u = fw.traces[f.q], n = u.length;
    const tf = traceFeatures(u, rng(1), 0), k1 = tf.k1, w = new Float64Array(n);
    for (let k = 0; k < n; k++) w[k] = k >= k1 && k < k1 + W1 ? Math.sin(Math.PI * (k - k1) / W1) ** 2 : 0;
    const ud = new Float64Array(n), udd = new Float64Array(n); for (let k = 1; k < n - 1; k++) { ud[k] = (u[k + 1] - u[k - 1]) / (2 * DT); udd[k] = (u[k + 1] - 2 * u[k] + u[k - 1]) / (DT * DT); }
    const adj = new Float64Array(n);
    if (f.t === 't1') { let N = 0; for (let k = 0; k < n; k++) N += w[k] * udd[k] * u[k] * DT; for (let k = 0; k < n; k++) adj[k] = -w[k] * ud[k] * DT / N; }
    else if (f.t === 'amp') { let N = 0; for (let k = 0; k < n; k++) N += w[k] * u[k] * u[k] * DT; for (let k = 0; k < n; k++) adj[k] = w[k] * u[k] * DT / N; }
    else { let El = 1e-30, Ee = 1e-30; for (let k = 0; k < n; k++) { if (k >= k1 + W1) El += u[k] * u[k] * DT; else if (k >= k1) Ee += u[k] * u[k] * DT; }
      for (let k = 0; k < n; k++) adj[k] = (k >= k1 + W1 ? 2 * u[k] / El : k >= k1 ? -2 * u[k] / Ee : 0) * DT / Math.LN10; }   // ∂F/∂u_k carries the Δt of the sums
    const g = E.runAdjoint(S, [{ k: REC[f.q], w: adj }], NT, DT, fw.hist, ['mu']).mu, K = new Float64Array(NX * NZ);
    // dF/dc = dF/dμ · 2 ρ c
    for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) K[i + j * NX] = g[G.idx(i, j)] * 2 * c[i + j * NX];
    return K; }
  function regionShare(K, tg) { const [a, b] = REGION[tg]; let s = 0, t = 0; for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) { const v = Math.abs(K[i + j * NX]); t += v; if (j >= a && j < b) s += v; } return t > 0 ? s / t : 0; }
  // reference model for the kernels: a typical training model (two layers)
  function refVel() { const c = new Float64Array(NX * NZ); for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) c[i + j * NX] = j < 12 ? 1.0 : 1.4; return c; }

  // ---------------------------------------------------------------- learners: random forest (regression) and ridge
  function fitForest(X, y, { nTree = 40, depth = 8, minLeaf = 3, mtry = 0, seed = 1 } = {}) { const n = X.length, p = X[0].length, r = rng(seed), mt = mtry || Math.max(1, Math.round(p / 3));
    const trees = [];
    function build(idx, d) { let m = 0; for (const i of idx) m += y[i]; m /= idx.length;
      if (d >= depth || idx.length < 2 * minLeaf) return { v: m };
      let best = null; const feats = []; while (feats.length < mt) { const f = Math.floor(r() * p); if (!feats.includes(f)) feats.push(f); }
      for (const f of feats) { const s = idx.slice().sort((a, b) => X[a][f] - X[b][f]); let sl = 0, sl2 = 0, st = 0, st2 = 0; for (const i of s) { st += y[i]; st2 += y[i] * y[i]; }
        for (let k = 0; k < s.length - 1; k++) { const v = y[s[k]]; sl += v; sl2 += v * v; const nl = k + 1, nr = s.length - nl; if (nl < minLeaf || nr < minLeaf || X[s[k]][f] === X[s[k + 1]][f]) continue;
          const sse = sl2 - sl * sl / nl + (st2 - sl2) - (st - sl) ** 2 / nr; if (!best || sse < best.sse) best = { sse, f, thr: (X[s[k]][f] + X[s[k + 1]][f]) / 2 }; } }
      if (!best) return { v: m };
      const L = idx.filter(i => X[i][best.f] <= best.thr), R = idx.filter(i => X[i][best.f] > best.thr);
      return { f: best.f, thr: best.thr, l: build(L, d + 1), r: build(R, d + 1) }; }
    for (let t = 0; t < nTree; t++) { const idx = [...Array(n)].map(() => Math.floor(r() * n)); trees.push(build(idx, 0)); }
    const one = (t, x) => { while (t.f !== undefined) t = x[t.f] <= t.thr ? t.l : t.r; return t.v; };
    return { kind: 'forest', predict: (x) => { let s = 0; for (const t of trees) s += one(t, x); return s / trees.length; },
      spread: (x) => { const v = trees.map(t => one(t, x)), m = v.reduce((a, b) => a + b, 0) / v.length; return Math.sqrt(v.reduce((a, b) => a + (b - m) ** 2, 0) / v.length); } }; }
  function fitRidge(X, y, lam = 1) { const n = X.length, p = X[0].length, A = [...Array(p + 1)].map(() => new Float64Array(p + 1)), b = new Float64Array(p + 1);
    for (let i = 0; i < n; i++) { const xi = [1, ...X[i]]; for (let a = 0; a <= p; a++) { b[a] += xi[a] * y[i]; for (let c = 0; c <= p; c++) A[a][c] += xi[a] * xi[c]; } }
    for (let a = 1; a <= p; a++) A[a][a] += lam;
    const M = A.map((row, i) => [...row, b[i]]), m = p + 1;
    for (let c = 0; c < m; c++) { let pv = c; for (let rr = c + 1; rr < m; rr++) if (Math.abs(M[rr][c]) > Math.abs(M[pv][c])) pv = rr; [M[c], M[pv]] = [M[pv], M[c]];
      for (let rr = c + 1; rr < m; rr++) { const f = M[rr][c] / M[c][c]; for (let k = c; k <= m; k++) M[rr][k] -= f * M[c][k]; } }
    const w = new Float64Array(m); for (let rr = m - 1; rr >= 0; rr--) { let s = M[rr][m]; for (let k = rr + 1; k < m; k++) s -= M[rr][k] * w[k]; w[rr] = s / M[rr][rr]; }
    return { kind: 'ridge', w, predict: (x) => { let s = w[0]; for (let k = 0; k < x.length; k++) s += w[k + 1] * x[k]; return s; }, spread: () => 0 }; }
  // standardisation and nearest-neighbour distance (for the « don't know » flag)
  function scaler(X) { const p = X[0].length, mu = new Float64Array(p), sd = new Float64Array(p);
    for (const x of X) for (let k = 0; k < p; k++) mu[k] += x[k] / X.length; for (const x of X) for (let k = 0; k < p; k++) sd[k] += (x[k] - mu[k]) ** 2 / X.length;
    for (let k = 0; k < p; k++) sd[k] = Math.sqrt(sd[k]) || 1; return (x) => Float64Array.from(x, (v, k) => (v - mu[k]) / sd[k]); }
  function knnDist(Xs, x, k = 5) { const d = Xs.map(z => { let s = 0; for (let q = 0; q < x.length; q++) s += (z[q] - x[q]) ** 2; return s; }).sort((a, b) => a - b);
    let s = 0; for (let q = 0; q < k; q++) s += Math.sqrt(d[q]); return s / k / Math.sqrt(x.length); }
  const rmse = (p, y) => Math.sqrt(p.reduce((s, v, i) => s + (v - y[i]) ** 2, 0) / Math.max(1, p.length));
  function permImportance(model, X, y, seed = 5) { const r = rng(seed), base = rmse(X.map(model.predict), y), p = X[0].length, out = new Float64Array(p);
    for (let f = 0; f < p; f++) { const col = X.map(x => x[f]); for (let i = col.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [col[i], col[j]] = [col[j], col[i]]; }
      const Xp = X.map((x, i) => { const z = Float64Array.from(x); z[f] = col[i]; return z; }); out[f] = rmse(Xp.map(model.predict), y) - base; }
    return { base, imp: out }; }
  function spearman(a, b) { const rk = (v) => { const o = v.map((x, i) => [x, i]).sort((p, q) => p[0] - q[0]), r = new Float64Array(v.length); o.forEach(([, i], k) => { r[i] = k; }); return r; };
    const ra = rk(a), rb = rk(b), n = a.length, ma = (n - 1) / 2; let s = 0, sa = 0, sb = 0; for (let i = 0; i < n; i++) { s += (ra[i] - ma) * (rb[i] - ma); sa += (ra[i] - ma) ** 2; sb += (rb[i] - ma) ** 2; } return s / Math.sqrt(sa * sb); }

  // ---------------------------------------------------------------- data set: quantised features (int16 per column), base64
  function packDataset(rows) { const p = rows[0].x.length, lo = new Float64Array(p).fill(Infinity), hi = new Float64Array(p).fill(-Infinity);
    for (const r of rows) for (let k = 0; k < p; k++) { lo[k] = Math.min(lo[k], r.x[k]); hi[k] = Math.max(hi[k], r.x[k]); }
    const q = new Int16Array(rows.length * p); rows.forEach((r, i) => { for (let k = 0; k < p; k++) q[i * p + k] = Math.round(((r.x[k] - lo[k]) / ((hi[k] - lo[k]) || 1)) * 65534 - 32767); });
    const b64 = (typeof Buffer !== 'undefined') ? Buffer.from(q.buffer).toString('base64') : btoa(String.fromCharCode(...new Uint8Array(q.buffer)));
    return { p, n: rows.length, lo: Array.from(lo, v => +v.toPrecision(7)), hi: Array.from(hi, v => +v.toPrecision(7)), q: b64, fam: rows.map(r => r.fam), seed: rows.map(r => r.seed),
      y: rows.map(r => TARGETS.map(t => +r.y[t].toFixed(4))) }; }
  function unpackDataset(D) { const bin = typeof atob !== 'undefined' ? Uint8Array.from(atob(D.q), ch => ch.charCodeAt(0)) : Uint8Array.from(Buffer.from(D.q, 'base64')), q = new Int16Array(bin.buffer);
    return D.fam.map((fam, i) => ({ fam, seed: D.seed[i], y: Object.fromEntries(TARGETS.map((t, k) => [t, D.y[i][k]])),
      x: Float64Array.from({ length: D.p }, (_, k) => D.lo[k] + (q[i * D.p + k] + 32767) / 65534 * (D.hi[k] - D.lo[k])) })); }

  root.SelfieCore = { NX, NZ, SHOTS, RECS, FTYPES, FAMS, TARGETS, REGION, FEAT_NAMES, DT, NT, F0, rng, gauss, modelVel, targets, forward, features, traceFeatures,
    featureKernel, regionShare, refVel, fitForest, fitRidge, scaler, knnDist, rmse, permImportance, spearman, packDataset, unpackDataset };
})(typeof window !== 'undefined' ? window : globalThis);
if (typeof module !== 'undefined') module.exports = globalThis.SelfieCore;
