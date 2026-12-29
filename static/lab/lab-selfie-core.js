// flexOPT Lab — task 8: SeLFiE. Which attributes of the data tell whether a deep object exists, whether it is square or round,
// whether its edge (or a deep discontinuity) is sharp or smooth — when the mean velocity, the source and the origin time are unknown?
// Physics core only (no DOM): runs in the browser (window.LabEngine) and in Node (tests, precomputed data set). Claude-authored.
(function (root) {
  'use strict';
  const E = root.LabEngine || (typeof require !== 'undefined' ? require('./lab-engine.js') : null);
  const NX = 48, NZ = 28, H = 1, PAD = 15, CMIN = 0.6, CMAX = 1.9;
  const SHOTS = [[8, 2], [39, 2]];
  const RECS = [...Array(8)].map((_, q) => [Math.round(4 + q * 40 / 7), 2]);
  // attribute types measured on each trace (see attr)
  const ATYPES = ['dt1', 'amp', 'late', 'zc', 'kurt', 'skew', 'fc', 'deriv', 'integ', 'coda', 'tmax'];
  const QUESTIONS = { exists: 'class', shape: 'class', edge: 'class', disc: 'class', v0: 'value' };
  const FAMS = { train: ['base'], unseen: ['plume', 'two', 'shallow'], all: ['base', 'plume', 'two', 'shallow'] };
  // which questions have an answer in each family (plume: no square / round)
  const DEFINED = { base: ['exists', 'shape', 'edge', 'disc', 'v0'], plume: ['exists', 'edge', 'disc', 'v0'], two: ['exists', 'shape', 'edge', 'disc', 'v0'], shallow: ['exists', 'shape', 'edge', 'disc', 'v0'], fast: ['exists', 'shape', 'edge', 'disc', 'v0'] };
  // regions for the kernel comparison (rows j, from–to)
  const REGION = { exists: [10, 20], shape: [10, 20], edge: [10, 20], disc: [18, 27] };

  function rng(seed) { let s = (seed >>> 0) || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; }
  const gauss = (r) => { let u = 0; while (!u) u = r(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * r()); };

  // ---------------------------------------------------------------- models
  // nuisance (unknown): mean velocity v0, gradient, shallow layering; source frequency, amplitude, origin time.
  // structure (the questions): a deep discontinuity (sharp or smooth), and maybe a slow object above it (square or round, sharp or smooth edge).
  const edgeW = (d, smooth) => smooth ? 0.5 * (1 - Math.tanh(d / 2.2)) : (d < 0 ? 1 : 0);      // smooth edge: ≈ 5 cells, half a wavelength
  function draw(fam, seed) { const r = rng(seed * 2654435761 + 977 * fam.length), U = (a, b) => a + (b - a) * r();
    const v0 = U(0.85, 1.2), g = U(0, 0.01), zd = U(19, 23), jump = U(0.2, 0.35), dSmooth = r() < 0.5 ? 1 : 0;
    const shallow = []; const ns = fam === 'shallow' ? 6 : Math.floor(2 * r());
    for (let k = 0; k < ns; k++) shallow.push(fam === 'shallow' ? { blob: true, x: U(0, NX), z: U(2, 10), w: U(2, 5), a: U(-0.3, 0.3) } : { z: U(3, 9), a: U(-0.06, 0.06) });
    const exists = fam === 'base' ? (r() < 0.6 ? 1 : 0) : 1, square = r() < 0.5 ? 1 : 0, eSmooth = r() < 0.5 ? 1 : 0, rad = U(4, 6), amp = -U(0.15, 0.3);   // slow object (LLVP-like)
    const objs = []; if (exists) { if (fam === 'two') { for (let k = 0; k < 2; k++) objs.push({ x: U(8, 40), z: U(11, 17), rad: rad * 0.7, amp }); } else objs.push({ x: U(18, 30), z: fam === 'plume' ? zd - rad : U(11, 15), rad, amp }); }
    const src = { f: U(0.85, 1.15), a: Math.exp(U(Math.log(0.3), Math.log(3))), t0: U(0, 8) };
    if (fam === 'fast') for (const o of objs) o.amp = -o.amp;      // surprise family (mystery models only, never in the data set): a fast object
    return { fam, seed, v0, g, zd, jump, dSmooth, shallow, exists, square, eSmooth, objs, src }; }
  function velOf(p) { const c = new Float64Array(NX * NZ), sub = [-1 / 3, 0, 1 / 3];
    for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) { let acc = 0;
      for (const di of sub) for (const dj of sub) { const x = i + di, z = j + dj; let v = p.v0 * (1 + p.g * z);
        for (const s of p.shallow) v *= s.blob ? 1 + s.a * Math.exp(-((x - s.x) ** 2 + (z - s.z) ** 2) / (2 * s.w * s.w)) : (z >= s.z ? 1 + s.a : 1);
        v *= 1 + p.jump * (p.dSmooth ? Math.min(1, Math.max(0, (z - p.zd + 4) / 8)) : (z >= p.zd ? 1 : 0));
        for (const o of p.objs) { let d;
          if (p.fam === 'plume') { const dz = Math.max(0, o.z - z); d = z > p.zd ? 9 : Math.hypot(x - o.x, dz) - o.rad; }
          else if (p.square) d = Math.max(Math.abs(x - o.x), Math.abs(z - o.z)) - o.rad * Math.sqrt(Math.PI) / 2;      // same area as the disc
          else d = Math.hypot(x - o.x, z - o.z) - o.rad;
          v *= 1 + o.amp * edgeW(d, p.eSmooth); }
        acc += v; }
      c[i + j * NX] = Math.min(CMAX, Math.max(CMIN, acc / 9)); }
    return c; }
  function answers(p) { return { exists: p.exists, shape: p.square, edge: p.eSmooth, disc: p.dSmooth, v0: p.v0 }; }

  // ---------------------------------------------------------------- simulation (SH, free surface on top)
  const G = E.makeGrid(NX, NZ, H, PAD);
  // two source bands: low (λ ≈ 11 cells, the object is about one wavelength) and high (λ ≈ 7 cells)
  const BANDS = { low: 0.09, high: 0.14 }; let F0 = BANDS.low; const DT = 0.45 * H / CMAX, NT = Math.ceil(110 / DT);
  function setBand(b) { F0 = BANDS[b] || BANDS.low; W1 = Math.round(1.5 / F0 / DT); }
  function wavelet(src) { const w0 = E.wavelet(NT, DT, F0 * src.f, 'ricker'), w = new Float64Array(NT), n0 = Math.round(src.t0 / DT);
    for (let n = n0; n < NT; n++) w[n] = src.a * w0[n - n0]; return w; }
  function toModel(c) { const m = E.uniformModel(G, { rho: 1, mu: 1 });
    for (let j = -G.P; j < G.nz + G.P; j++) for (let i = -G.P; i < G.nx + G.P; i++) { const v = c[Math.min(NX - 1, Math.max(0, i)) + Math.min(NZ - 1, Math.max(0, j)) * NX]; m.mu[G.idx(i, j)] = v * v; }
    return m; }
  const makeSim = (c) => E.makeSim('SH', G, toModel(c), { form: 'div', scheme: 'OPT', bc: { top: 'free' }, spongeAmp: 3 * CMAX / (G.P * H) });
  const REC = Int32Array.from(RECS.map(([i, j]) => G.idx(i, j)));
  function forward(p, store) { const c = velOf(p), S = makeSim(c), w = wavelet(p.src);
    return { c, S, fw: SHOTS.map(([i, j]) => E.runForward(S, [{ k: G.idx(i, j), w }], REC, NT, DT, store)) }; }

  // ---------------------------------------------------------------- attributes of one trace, relative to the nearest trace of the same shot
  // (the origin time and the source amplitude are unknown: times are taken from the nearest trace's first arrival, amplitudes are ratios)
  let W1 = Math.round(1.5 / F0 / DT);
  function pick(u) { let mx = 0; for (const v of u) mx = Math.max(mx, Math.abs(v)); let k = 0; while (k < u.length - 1 && Math.abs(u[k]) < 0.1 * mx) k++; return k; }
  function noisy(tr, r, lvl = 0.02) { let mx = 0; for (const v of tr) mx = Math.max(mx, Math.abs(v)); return Float64Array.from(tr, v => v + lvl * mx * gauss(r)); }
  // every attribute is a function of (u, ref, k1, kr) with the picks k1 (this trace) and kr (nearest trace) held fixed, so it can be differentiated
  function moments(u, a, b) { let s1 = 0, s2 = 0, s3 = 0, s4 = 0, n = 0; for (let k = a; k < b; k++) { s1 += u[k]; n++; } const m = s1 / n;
    for (let k = a; k < b; k++) { const d = u[k] - m; s2 += d * d; s3 += d * d * d; s4 += d * d * d * d; } s2 /= n; s3 /= n; s4 /= n; return { m, s2, skew: s3 / Math.pow(s2 + 1e-300, 1.5), kurt: s4 / (s2 * s2 + 1e-300) }; }
  const smax = (u, a, b, p = 8) => { let s = 0; for (let k = a; k < b; k++) s += Math.pow(Math.abs(u[k]) + 1e-300, p); return Math.pow(s, 1 / p); };   // smooth max (differentiable)
  function centroid(u, a, b) { let e = 1e-300, d = 0; for (let k = Math.max(a, 1); k < Math.min(b, u.length - 1); k++) { e += u[k] * u[k]; const q = (u[k + 1] - u[k - 1]) / (2 * DT); d += q * q; } return Math.sqrt(d / e); }
  function attr(type, u, ref, k1, kr) { const n = u.length, a = Math.min(n - 2, k1 + W1), w0 = 2 * Math.PI * F0;
    switch (type) {
      case 'dt1': return (k1 - kr) * DT;                                                       // first-arrival time minus that of the nearest trace
      case 'amp': return Math.log10(smax(u, k1, Math.min(n, k1 + W1)) / smax(ref, kr, Math.min(n, kr + W1)));
      case 'late': { let e1 = 1e-300, e2 = 1e-300; for (let k = k1; k < n; k++) { if (k < a) e1 += u[k] * u[k]; else e2 += u[k] * u[k]; } return Math.log10(e2 / e1); }
      case 'zc': { let z = 0; for (let k = a + 1; k < n; k++) if (u[k] * u[k - 1] < 0) z++; return z / ((n - a) * DT); }      // zigzags per unit time (not differentiable)
      case 'kurt': return Math.log10(moments(u, a, n).kurt);
      case 'skew': return moments(u, a, n).skew;
      case 'fc': return Math.log10(centroid(u, k1, n) / centroid(ref, kr, n));                // mean frequency, relative to the nearest trace
      case 'deriv': { let e = 1e-300, d = 0; for (let k = Math.max(a, 1); k < n - 1; k++) { e += u[k] * u[k]; d += ((u[k + 1] - u[k - 1]) / (2 * DT)) ** 2; } return Math.log10(Math.sqrt(d / e) / w0); }
      case 'integ': { let e = 1e-300, s = 0, I = 0; for (let k = a; k < n; k++) { I += u[k] * DT; s += I * I; e += u[k] * u[k]; } return Math.log10(Math.sqrt(s / e) * w0); }
      case 'coda': { let e = 1e-300, te = 0; for (let k = k1; k < n; k++) { const v = u[k] * u[k]; e += v; te += v * (k - k1) * DT; } return te / e; }
      case 'tmax': { let e = 1e-300, te = 0; for (let k = a; k < n; k++) { const v = Math.pow(u[k] * u[k], 4); e += v; te += v * (k - k1) * DT; } return te / e; }    // soft arg-max of the late energy
    } }
  const NEAR = SHOTS.map(([si]) => RECS.reduce((b, [i], q) => Math.abs(i - si) < Math.abs(RECS[b][0] - si) ? q : b, 0));
  const FEAT_NAMES = []; for (const t of ATYPES) for (let s = 0; s < SHOTS.length; s++) for (let q = 0; q < RECS.length; q++) FEAT_NAMES.push({ t, s, q, off: RECS[q][0] - SHOTS[s][0] });
  // observed traces: the synthetics plus 2 % noise, drawn from the model's seed (the same traces for the attributes and for the FWI)
  function observe(fws, seed, clean = false) { const r = rng(seed * 7 + 3); return fws.map(fw => fw.traces.map(tr => clean ? tr : noisy(tr, r))); }
  function featuresFrom(Uu) { const K = Uu.map(sh => sh.map(pick)); return Float64Array.from(FEAT_NAMES, f => attr(f.t, Uu[f.s][f.q], Uu[f.s][NEAR[f.s]], K[f.s][f.q], K[f.s][NEAR[f.s]])); }
  function features(fws, seed, clean = false) { return featuresFrom(observe(fws, seed, clean)); }

  // ---------------------------------------------------------------- kernel of any attribute: ∂F/∂u by differentiating the attribute itself, then one adjoint
  // (picks held fixed; dt1 uses the cross-correlation travel-time kernel; zc is not differentiable: its kernel is zero almost everywhere)
  function featureKernel(p, fk) { const f = FEAT_NAMES[fk], c = velOf(p), S = makeSim(c), [si, sj] = SHOTS[f.s], w = wavelet(p.src);
    const fw = E.runForward(S, [{ k: G.idx(si, sj), w }], REC, NT, DT, true), u = fw.traces[f.q], q0 = NEAR[f.s], ref = fw.traces[q0], k1 = pick(u), kr = pick(ref), n = u.length;
    const srcs = [];
    if (f.t === 'dt1') { if (f.q !== q0) for (const [tr, kk, sg, rq] of [[u, k1, 1, f.q], [ref, kr, -1, q0]]) {
        const win = Float64Array.from(tr, (_, k) => k >= kk && k < kk + W1 ? Math.sin(Math.PI * (k - kk) / W1) ** 2 : 0); let N = 0; const a = new Float64Array(n);
        for (let k = 1; k < n - 1; k++) N += win[k] * (tr[k + 1] - 2 * tr[k] + tr[k - 1]) / (DT * DT) * tr[k] * DT;
        for (let k = 1; k < n - 1; k++) a[k] = -sg * win[k] * (tr[k + 1] - tr[k - 1]) / (2 * DT) * DT / N;
        srcs.push({ k: REC[rq], w: a }); } }
    else if (f.t !== 'zc') { const F = (uu, rr) => attr(f.t, uu, rr, k1, kr); let mx = 0; for (const v of u) mx = Math.max(mx, Math.abs(v)); const h = 1e-5 * mx;
      const grad = (which) => { const a = new Float64Array(n), uu = Float64Array.from(u), rr = Float64Array.from(ref), x = which ? rr : uu;
        for (let k = 0; k < n; k++) { const o = x[k]; x[k] = o + h; const fp = F(uu, rr); x[k] = o - h; const fm = F(uu, rr); x[k] = o; a[k] = (fp - fm) / (2 * h); } return a; };
      if (f.q === q0) { const a = grad(0), b = grad(1); srcs.push({ k: REC[f.q], w: a.map((v, k) => v + b[k]) }); }
      else { srcs.push({ k: REC[f.q], w: grad(0) }); srcs.push({ k: REC[q0], w: grad(1) }); } }
    const K = new Float64Array(NX * NZ); if (!srcs.length) return { K, zero: true };
    const gmu = E.runAdjoint(S, srcs, NT, DT, fw.hist, ['mu']).mu;
    for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) K[i + j * NX] = gmu[G.idx(i, j)] * 2 * c[i + j * NX];
    return { K, zero: false }; }
  function regionShare(K, q) { const R = REGION[q]; if (!R) return null; let s = 0, t = 0; for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) { const v = Math.abs(K[i + j * NX]); t += v; if (j >= R[0] && j < R[1]) s += v; } return t > 0 ? s / t : 0; }
  // reference model for the kernels: a round, sharp, slow object above a sharp discontinuity; mid-range nuisance
  function refParams() { return { fam: 'base', seed: 0, v0: 1.05, g: 0.006, zd: 21, jump: 0.22, dSmooth: 0, shallow: [], exists: 1, square: 0, eSmooth: 0, objs: [{ x: 24, z: 15, rad: 4, amp: -0.15 }], src: { f: 1, a: 1, t0: 2 } }; }

  // ---------------------------------------------------------------- learners: forests (classification with Gini, values with variance), logistic and ridge
  function fitForest(X, y, cls, { nTree = 50, depth = 7, minLeaf = 3, seed = 1 } = {}) { const n = X.length, p = X[0].length, r = rng(seed), mt = Math.max(2, Math.round(cls ? Math.sqrt(p) : p / 3));
    const imp = (s1, s2, m) => cls ? m * (1 - (s1 / m) ** 2 - (1 - s1 / m) ** 2) : s2 - s1 * s1 / m;   // y ∈ {0,1}: Gini × m; else SSE
    function build(idx, d) { let s1 = 0; for (const i of idx) s1 += y[i]; const m = s1 / idx.length;
      if (d >= depth || idx.length < 2 * minLeaf || (cls && (m === 0 || m === 1))) return { v: m };
      let best = null; const feats = new Set(); while (feats.size < Math.min(mt, p)) feats.add(Math.floor(r() * p));
      for (const f of feats) { const s = idx.slice().sort((a, b) => X[a][f] - X[b][f]); let a1 = 0, a2 = 0, t1 = 0, t2 = 0; for (const i of s) { t1 += y[i]; t2 += y[i] * y[i]; }
        for (let k = 0; k < s.length - 1; k++) { const v = y[s[k]]; a1 += v; a2 += v * v; const nl = k + 1, nr = s.length - nl; if (nl < minLeaf || nr < minLeaf || X[s[k]][f] === X[s[k + 1]][f]) continue;
          const sc = imp(a1, a2, nl) + imp(t1 - a1, t2 - a2, nr); if (!best || sc < best.sc) best = { sc, f, thr: (X[s[k]][f] + X[s[k + 1]][f]) / 2 }; } }
      if (!best) return { v: m };
      return { f: best.f, thr: best.thr, l: build(idx.filter(i => X[i][best.f] <= best.thr), d + 1), r: build(idx.filter(i => X[i][best.f] > best.thr), d + 1) }; }
    const trees = []; for (let t = 0; t < nTree; t++) trees.push(build([...Array(n)].map(() => Math.floor(r() * n)), 0));
    const one = (t, x) => { while (t.f !== undefined) t = x[t.f] <= t.thr ? t.l : t.r; return t.v; };
    return { predict: (x) => { let s = 0; for (const t of trees) s += one(t, x); return s / trees.length; } }; }
  function solve(A, b) { const m = b.length, M = A.map((r, i) => [...r, b[i]]);
    for (let c = 0; c < m; c++) { let pv = c; for (let r = c + 1; r < m; r++) if (Math.abs(M[r][c]) > Math.abs(M[pv][c])) pv = r; [M[c], M[pv]] = [M[pv], M[c]]; if (Math.abs(M[c][c]) < 1e-300) return null;
      for (let r = c + 1; r < m; r++) { const f = M[r][c] / M[c][c]; for (let k = c; k <= m; k++) M[r][k] -= f * M[c][k]; } }
    const x = new Float64Array(m); for (let r = m - 1; r >= 0; r--) { let s = M[r][m]; for (let k = r + 1; k < m; k++) s -= M[r][k] * x[k]; x[r] = s / M[r][r]; } return x; }
  function fitLinear(X, y, cls, lam = 3) { const n = X.length, p = X[0].length; let w = new Float64Array(p + 1);
    if (!cls) { const A = [...Array(p + 1)].map(() => new Float64Array(p + 1)), b = new Float64Array(p + 1);
      for (let i = 0; i < n; i++) { const xi = [1, ...X[i]]; for (let a = 0; a <= p; a++) { b[a] += xi[a] * y[i]; for (let c = 0; c <= p; c++) A[a][c] += xi[a] * xi[c]; } } for (let a = 1; a <= p; a++) A[a][a] += lam;
      w = solve(A, b) || w; return { predict: (x) => { let s = w[0]; for (let k = 0; k < p; k++) s += w[k + 1] * x[k]; return s; } }; }
    for (let it = 0; it < 12; it++) { const A = [...Array(p + 1)].map(() => new Float64Array(p + 1)), g = new Float64Array(p + 1);     // logistic regression, L2, Newton steps
      for (let i = 0; i < n; i++) { const xi = [1, ...X[i]]; let z = 0; for (let k = 0; k <= p; k++) z += w[k] * xi[k]; const pr = 1 / (1 + Math.exp(-z)), wt = Math.max(1e-6, pr * (1 - pr));
        for (let a = 0; a <= p; a++) { g[a] += (pr - y[i]) * xi[a]; for (let c = 0; c <= p; c++) A[a][c] += wt * xi[a] * xi[c]; } }
      for (let a = 1; a <= p; a++) { A[a][a] += lam; g[a] += lam * w[a]; } A[0][0] += 1e-6; const d = solve(A, g); if (!d) break; for (let k = 0; k <= p; k++) w[k] -= d[k]; }
    return { predict: (x) => { let z = w[0]; for (let k = 0; k < p; k++) z += w[k + 1] * x[k]; return 1 / (1 + Math.exp(-z)); } }; }
  function scaler(X) { const p = X[0].length, mu = new Float64Array(p), sd = new Float64Array(p);
    for (const x of X) for (let k = 0; k < p; k++) mu[k] += x[k] / X.length; for (const x of X) for (let k = 0; k < p; k++) sd[k] += (x[k] - mu[k]) ** 2 / X.length;
    for (let k = 0; k < p; k++) sd[k] = Math.sqrt(sd[k]) || 1; return (x) => Float64Array.from(x, (v, k) => (v - mu[k]) / sd[k]); }
  function knnDist(Xs, x, k = 5) { const d = Xs.map(z => { let s = 0; for (let q = 0; q < x.length; q++) s += (z[q] - x[q]) ** 2; return s; }).sort((a, b) => a - b);
    let s = 0; const kk = Math.min(k, d.length); for (let q = 0; q < kk; q++) s += Math.sqrt(d[q]); return s / kk / Math.sqrt(x.length); }
  const brier = (p, y) => p.reduce((s, v, i) => s + (v - y[i]) ** 2, 0) / Math.max(1, p.length);
  const acc = (p, y) => p.reduce((s, v, i) => s + ((v >= 0.5 ? 1 : 0) === y[i] ? 1 : 0), 0) / Math.max(1, p.length);
  const rmse = (p, y) => Math.sqrt(brier(p, y));
  function permImportance(model, X, y, cls, seed = 5, reps = 2) { const r = rng(seed), sc = cls ? brier : rmse, base = sc(X.map(model.predict), y), p = X[0].length, out = new Float64Array(p);
    for (let f = 0; f < p; f++) { let s = 0; for (let rep = 0; rep < reps; rep++) { const col = X.map(x => x[f]); for (let i = col.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [col[i], col[j]] = [col[j], col[i]]; }
        s += sc(X.map((x, i) => { const z = Float64Array.from(x); z[f] = col[i]; return model.predict(z); }), y) - base; } out[f] = s / reps; }
    return { base, imp: out }; }
  function spearman(a, b) { const rk = (v) => { const o = v.map((x, i) => [x, i]).sort((p, q) => p[0] - q[0]), r = new Float64Array(v.length); o.forEach(([, i], k) => { r[i] = k; }); return r; };
    const ra = rk(a), rb = rk(b), n = a.length, m = (n - 1) / 2; let s = 0, sa = 0, sb = 0; for (let i = 0; i < n; i++) { s += (ra[i] - m) * (rb[i] - m); sa += (ra[i] - m) ** 2; sb += (rb[i] - m) ** 2; } return s / Math.sqrt(sa * sb); }

  // ---------------------------------------------------------------- data set: features quantised on 8 bits per column (robust range), base64
  const b64 = (u8) => typeof Buffer !== 'undefined' ? Buffer.from(u8).toString('base64') : btoa(Array.from(u8, c => String.fromCharCode(c)).join(''));
  const unb64 = (s) => typeof atob !== 'undefined' ? Uint8Array.from(atob(s), ch => ch.charCodeAt(0)) : Uint8Array.from(Buffer.from(s, 'base64'));
  function packDataset(rows) { const p = rows[0].x.length, lo = new Float64Array(p), hi = new Float64Array(p);
    for (let k = 0; k < p; k++) { const v = rows.map(r => r.x[k]).sort((a, b) => a - b); lo[k] = v[Math.floor(0.005 * v.length)]; hi[k] = v[Math.ceil(0.995 * v.length) - 1]; }
    const q = new Uint8Array(rows.length * p); rows.forEach((r, i) => { for (let k = 0; k < p; k++) q[i * p + k] = Math.max(0, Math.min(255, Math.round((r.x[k] - lo[k]) / ((hi[k] - lo[k]) || 1) * 255))); });
    return { p, n: rows.length, lo: Array.from(lo, v => +v.toPrecision(6)), hi: Array.from(hi, v => +v.toPrecision(6)), q: b64(q), fam: rows.map(r => r.fam), seed: rows.map(r => r.seed),
      y: rows.map(r => [r.y.exists, r.y.shape, r.y.edge, r.y.disc, +r.y.v0.toFixed(3)]) }; }
  function unpackDataset(D) { const q = unb64(D.q);
    return D.fam.map((fam, i) => ({ fam, seed: D.seed[i], y: { exists: D.y[i][0], shape: D.y[i][1], edge: D.y[i][2], disc: D.y[i][3], v0: D.y[i][4] },
      x: Float64Array.from({ length: D.p }, (_, k) => D.lo[k] + q[i * D.p + k] / 255 * (D.hi[k] - D.lo[k])) })); }

  root.SelfieCore = { BANDS, setBand, get F0() { return F0; }, NX, NZ, SHOTS, RECS, ATYPES, QUESTIONS, FAMS, DEFINED, REGION, FEAT_NAMES, NEAR, DT, NT, rng, gauss, draw, velOf, answers, forward, features, observe, featuresFrom, attr, G, REC, DT_: DT, makeSim, wavelet, CMIN, CMAX, get W1() { return W1; }, pick, noisy,
    featureKernel, regionShare, refParams, fitForest, fitLinear, scaler, knnDist, brier, acc, rmse, permImportance, spearman, packDataset, unpackDataset };
})(typeof window !== 'undefined' ? window : globalThis);
if (typeof module !== 'undefined') module.exports = globalThis.SelfieCore;
