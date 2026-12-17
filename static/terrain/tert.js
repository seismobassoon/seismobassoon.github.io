// flexOPT Terrain — electrical resistivity tomography: 2.5-D finite-volume forward model (node potentials, cell
// conductivities, line of electrodes at the surface), exact discrete Jacobian by reciprocity, smoothness-constrained
// Gauss-Newton inversion of log apparent resistivity for log resistivity.
(function (root) {
  'use strict';
  const TIO = (typeof module !== 'undefined' && module.exports) ? require('./tio.js') : root.TIO;

  // ------------------------------------------------------------------ wavenumber quadrature for phi = (2/pi) int_0^inf phi~(k) dk
  function I0s(x) { const y = (x / 3.75) ** 2; return 1 + y * (3.5156229 + y * (3.0899424 + y * (1.2067492 + y * (0.2659732 + y * (0.0360768 + y * 0.0045813))))); }
  function K0(x) { if (x <= 2) { const y = x * x / 4; return -Math.log(x / 2) * I0s(x) + (-0.57721566 + y * (0.42278420 + y * (0.23069756 + y * (0.03488590 + y * (0.00262698 + y * (0.00010750 + y * 0.0000074)))))); }
    const y = 2 / x; return Math.exp(-x) / Math.sqrt(x) * (1.25331414 + y * (-0.07832358 + y * (0.02189568 + y * (-0.01062446 + y * (0.00587872 + y * (-0.00251540 + y * 0.00053208)))))); }
  // log-spaced k with least-squares weights so that sum w K0(k r) = pi/(2r) for r in [rmin, rmax] (Xu et al. 2000 idea)
  function kQuad(rmin, rmax, nk = 8) {
    const ks = []; for (let i = 0; i < nk; i++) ks.push(Math.exp(Math.log(0.05 / rmax) + (Math.log(5 / rmin) - Math.log(0.05 / rmax)) * i / (nk - 1)));
    const rs = []; for (let r = rmin; r <= rmax * 1.001; r *= 1.08) rs.push(r);
    const N = nk, M = Array.from({ length: N }, () => new Float64Array(N)), v = new Float64Array(N);
    for (const r of rs) { const a = ks.map(k => K0(k * r) * 2 * r / Math.PI); for (let p = 0; p < N; p++) { v[p] += a[p]; for (let q = 0; q < N; q++) M[p][q] += a[p] * a[q]; } }
    const w = gaussSolve(M, v); return { ks, ws: w.map(x => x * 2 / Math.PI) };   // includes the 2/pi factor
  }
  function gaussSolve(M, v) { const N = v.length; M = M.map(r => Float64Array.from(r)); v = Float64Array.from(v);
    for (let p = 0; p < N; p++) { let mx = p; for (let r = p + 1; r < N; r++) if (Math.abs(M[r][p]) > Math.abs(M[mx][p])) mx = r; [M[p], M[mx]] = [M[mx], M[p]]; [v[p], v[mx]] = [v[mx], v[p]];
      for (let r = p + 1; r < N; r++) { const f = M[r][p] / M[p][p]; for (let q = p; q < N; q++) M[r][q] -= f * M[p][q]; v[r] -= f * v[p]; } }
    const x = new Float64Array(N); for (let p = N - 1; p >= 0; p--) { let s = v[p]; for (let q = p + 1; q < N; q++) s -= M[p][q] * x[q]; x[p] = s / M[p][p]; } return Array.from(x); }

  // ------------------------------------------------------------------ mesh
  // electrodes on a regular line (spacing a). Inner node spacing a/2, geometric padding; parameter cells = 2x2 inner cells
  function makeMesh(elecX, a, { depth = null, padN = 14, padF = 1.45, zF = 1.08 } = {}) {
    const x0 = Math.min(...elecX), x1 = Math.max(...elecX), L = x1 - x0, dzi = a / 4, zinv = depth || Math.max(3 * a, L / 5);
    const xs = []; for (let x = x0 - 2 * a; x <= x1 + 2 * a + 1e-9; x += a / 2) xs.push(+x.toFixed(9));
    let d = a / 2; const left = [], right = []; for (let i = 0; i < padN; i++) { d *= padF; left.unshift((left[0] ?? xs[0]) - d); right.push((right.at(-1) ?? xs.at(-1)) + d); }
    const X = [...left, ...xs, ...right];
    const Z = [0]; let dz = dzi; while (Z.at(-1) < zinv) { Z.push(Z.at(-1) + dz); dz *= zF; } const nzInv = Z.length - 1;
    for (let i = 0; i < padN; i++) { dz *= padF; Z.push(Z.at(-1) + dz); }
    const nx = X.length, nz = Z.length, iL = left.length, nxi = xs.length - 1;   // inner cells in x: iL .. iL+nxi-1
    // parameter grid: pairs of inner cells in x, pairs of cells in z down to zinv; outside cells map to the nearest parameter
    const npx = Math.ceil(nxi / 2), npz = Math.ceil(nzInv / 2), cellP = new Int32Array((nx - 1) * (nz - 1));
    for (let j = 0; j < nz - 1; j++) for (let i = 0; i < nx - 1; i++) { const px = Math.min(npx - 1, Math.max(0, Math.floor((i - iL) / 2))), pz = Math.min(npz - 1, Math.floor(j / 2)); cellP[i + j * (nx - 1)] = px + pz * npx; }
    const pxEdges = [], pzEdges = []; for (let p = 0; p <= npx; p++) pxEdges.push(X[Math.min(iL + 2 * p, iL + nxi)]); for (let p = 0; p <= npz; p++) pzEdges.push(Z[Math.min(2 * p, nzInv)]);
    const elecNode = elecX.map(x => { let best = 0; X.forEach((v, i) => { if (Math.abs(v - x) < Math.abs(X[best] - x)) best = i; }); return best; });
    return { X, Z, nx, nz, cellP, npx, npz, np: npx * npz, pxEdges, pzEdges, elecX, elecNode, a, zinv };
  }

  // ------------------------------------------------------------------ banded SPD Cholesky (lower band, half-bandwidth b)
  function cholBand(n, b, get) {   // returns factor L as Float64Array n*(b+1), L[i][i-k] at i*(b+1)+k
    const L = new Float64Array(n * (b + 1));
    for (let i = 0; i < n; i++) for (let k = 0; k <= Math.min(b, i); k++) L[i * (b + 1) + k] = get(i, i - k);
    for (let j = 0; j < n; j++) {
      let d = L[j * (b + 1)]; for (let k = 1; k <= Math.min(b, j); k++) d -= L[j * (b + 1) + k] ** 2; d = Math.sqrt(d); L[j * (b + 1)] = d;
      for (let i = j + 1; i <= Math.min(n - 1, j + b); i++) { let s = L[i * (b + 1) + (i - j)];
        for (let k = 1; k <= Math.min(b, j) && i - j + k <= b; k++) s -= L[i * (b + 1) + (i - j + k)] * L[j * (b + 1) + k];
        L[i * (b + 1) + (i - j)] = s / d; } }
    return { n, b, L };
  }
  function cholSolve(F, rhs) { const { n, b, L } = F, y = Float64Array.from(rhs);
    for (let i = 0; i < n; i++) { let s = y[i]; for (let k = 1; k <= Math.min(b, i); k++) s -= L[i * (b + 1) + k] * y[i - k]; y[i] = s / L[i * (b + 1)]; }
    for (let i = n - 1; i >= 0; i--) { let s = y[i]; for (let k = 1; k <= Math.min(b, n - 1 - i); k++) s -= L[(i + k) * (b + 1) + k] * y[i + k]; y[i] = s / L[i * (b + 1)]; }
    return y; }

  // ------------------------------------------------------------------ forward problem
  // cell contributions (per cell c of size hx x hz, conductivity s): horizontal edges sigma*(hz/2)/hx, vertical edges sigma*(hx/2)/hz,
  // and k^2 sigma hx hz / 4 on each corner node. Nodes on left, right and bottom boundaries: Dirichlet 0. Top: natural (no flux).
  function assembleK(mesh, sig, k) {
    const { X, Z, nx, nz } = mesh, n = nx * nz, D = new Float64Array(n), E = new Float64Array(n), S = new Float64Array(n);   // diag, east coupling (i,i+1), south coupling (i,i+nx)
    for (let j = 0; j < nz - 1; j++) for (let i = 0; i < nx - 1; i++) {
      const c = i + j * (nx - 1), s = sig[c], hx = X[i + 1] - X[i], hz = Z[j + 1] - Z[j], ax = s * hz / 2 / hx, az = s * hx / 2 / hz, m = k * k * s * hx * hz / 4;
      const n00 = i + j * nx, n10 = n00 + 1, n01 = n00 + nx, n11 = n01 + 1;
      // x-edges (top and bottom of cell)
      for (const [p, q] of [[n00, n10], [n01, n11]]) { D[p] += ax; D[q] += ax; E[p] -= ax; }
      for (const [p, q] of [[n00, n01], [n10, n11]]) { D[p] += az; D[q] += az; S[p] -= az; }
      D[n00] += m; D[n10] += m; D[n01] += m; D[n11] += m; }
    const fixed = (p) => { const i = p % nx, j = (p / nx) | 0; return i === 0 || i === nx - 1 || j === nz - 1; };
    const get = (r, c) => { if (fixed(r) || fixed(c)) return r === c ? 1 : 0; if (r === c) return D[r]; const lo = Math.min(r, c), d = Math.abs(r - c); if (d === 1 && (lo % nx) !== nx - 1) return E[lo]; if (d === nx) return S[lo]; return 0; };
    return cholBand(n, nx, get);
  }
  // potentials for unit current at each electrode, for each k. Returns fields[k][e] (Float64Array of nodes)
  function fields(mesh, sig, quad) {
    const out = [];
    for (const k of quad.ks) { const F = assembleK(mesh, sig, k), row = [];
      for (const nd of mesh.elecNode) { const rhs = new Float64Array(mesh.nx * mesh.nz); rhs[nd] = 0.5; row.push(cholSolve(F, rhs)); }
      out.push(row); }
    return out;
  }
  // transfer resistance R = V_MN / I for each quadrupole (electrode indices)
  function resistances(mesh, U, quad, quads) {
    return quads.map(({ A, B, M, N }) => { let v = 0;
      quad.ws.forEach((w, q) => { const nM = mesh.elecNode[M], nN = mesh.elecNode[N], uA = U[q][A], uB = U[q][B]; v += w * ((uA[nM] - uB[nM]) - (uA[nN] - uB[nN])); }); return v; });
  }
  // d R / d log(sigma_param) for each datum, by reciprocity: dR/dsig_c = - sum_k w_k u_AB^T (dK/dsig_c) u_MN
  function jacobian(mesh, sig, U, quad, quads) {
    const { X, Z, nx, nz, cellP, np } = mesh, J = quads.map(() => new Float64Array(np));
    quad.ws.forEach((w, q) => { const k = quad.ks[q];
      quads.forEach(({ A, B, M, N }, d) => { const uA = U[q][A], uB = U[q][B], uM = U[q][M], uN = U[q][N], row = J[d];
        for (let j = 0; j < nz - 1; j++) for (let i = 0; i < nx - 1; i++) {
          const c = i + j * (nx - 1), hx = X[i + 1] - X[i], hz = Z[j + 1] - Z[j], ax = hz / 2 / hx, az = hx / 2 / hz, m = k * k * hx * hz / 4;
          const n00 = i + j * nx, n10 = n00 + 1, n01 = n00 + nx, n11 = n01 + 1;
          const s = (p) => uA[p] - uB[p], t = (p) => uM[p] - uN[p];
          const g = ax * ((s(n10) - s(n00)) * (t(n10) - t(n00)) + (s(n11) - s(n01)) * (t(n11) - t(n01))) + az * ((s(n01) - s(n00)) * (t(n01) - t(n00)) + (s(n11) - s(n10)) * (t(n11) - t(n10)))
            + m * (s(n00) * t(n00) + s(n10) * t(n10) + s(n01) * t(n01) + s(n11) * t(n11));
          row[cellP[c]] -= 2 * w * g * sig[c];   // u_MN was computed with a 1/2 source: factor 2; chain rule: d/dlog(sigma) = sigma d/dsigma
        } }); });
    return J;
  }

  // ------------------------------------------------------------------ inversion
  // data: [{a,b,m,n (x), v}], unit 'R' (Ohm) or 'rhoa' (Ohm.m). Returns generator of iterations.
  function setup(ert, { maskIdx = null } = {}) {
    const xs = [...new Set(ert.data.flatMap(d => [d.a, d.b, d.m, d.n]))].sort((p, q) => p - q), id = new Map(xs.map((x, i) => [x, i]));
    const keep = ert.data.map((d, i) => i).filter(i => !(maskIdx && maskIdx.has(i)));
    const quads = keep.map(i => { const d = ert.data[i]; return { A: id.get(d.a), B: id.get(d.b), M: id.get(d.m), N: id.get(d.n), K: TIO.geomK(d.a, d.b, d.m, d.n), v: d.v, i }; });
    quads.forEach(q => { q.rhoa = ert.unit === 'R' ? q.K * q.v : q.v; });
    const a = ert.spacing || (xs[1] - xs[0]); return { xs, quads: quads.filter(q => q.rhoa > 0 && isFinite(q.rhoa)), a };
  }
  function* invert(ert, o = {}) {
    const { xs, quads, a } = setup(ert, o), mesh = makeMesh(xs, a, o), quad = kQuad(a, (xs.at(-1) - xs[0]) * 1.2, 8);
    const d = quads.map(q => Math.log(q.rhoa)), err = quads.map(() => o.relErr || 0.03), np = mesh.np, nc = (mesh.nx - 1) * (mesh.nz - 1);
    // homogeneous correction: numerical / analytic factor from a half-space of the median rhoa
    const rho0 = Math.exp(d.slice().sort((p, q) => p - q)[d.length >> 1]);
    const U0 = fields(mesh, new Float64Array(nc).fill(1 / rho0), quad), R0 = resistances(mesh, U0, quad, quads), corr = quads.map((q, i) => (rho0 / q.K) / R0[i]);
    let m = new Float64Array(np).fill(Math.log(rho0)); if (o.mStart) m = Float64Array.from(o.mStart);
    const sigOf = (m) => { const s = new Float64Array(nc); for (let c = 0; c < nc; c++) s[c] = Math.exp(-m[mesh.cellP[c]]); return s; };
    const fwd = (m, wantJ) => { const sig = sigOf(m), U = fields(mesh, sig, quad), R = resistances(mesh, U, quad, quads);
      const f = R.map((r, i) => Math.log(Math.max(1e-12, q2(i, r)))); function q2(i, r) { return r * corr[i] * quads[i].K; }
      let J = null; if (wantJ) { const Jr = jacobian(mesh, sig, U, quad, quads); J = Jr.map((row, i) => { const s = -1 / R[i]; return row.map(v => v * s); }); }   // d log rhoa / d log rho = -dlogR/dlogsigma
      return { f, J }; };
    const chi = (f) => f.reduce((s, fi, i) => s + ((d[i] - fi) / err[i]) ** 2, 0) / f.length;
    let cur = fwd(m, true), phi = chi(cur.f), lam = o.lam ?? 20; const zW = o.zWeight ?? 0.5;
    yield { it: 0, m, f: cur.f, d, chi2: phi, mesh, quads };
    // smoothness pairs on the parameter grid, weighted by cell sizes
    const pairs = []; for (let pz = 0; pz < mesh.npz; pz++) for (let px = 0; px < mesh.npx; px++) { const p = px + pz * mesh.npx; if (px < mesh.npx - 1) pairs.push([p, p + 1, 1]); if (pz < mesh.npz - 1) pairs.push([p, p + mesh.npx, zW]); }
    const mRef = o.mRef || null, wRef = o.wRef || null;
    for (let it = 1; it <= (o.iters || 8); it++) {
      const ND = d.length, J = cur.J, r = d.map((di, i) => (di - cur.f[i]) / err[i]);
      const refIdx = []; if (mRef && wRef) for (let p = 0; p < np; p++) if (wRef[p] > 0) refIdx.push(p);
      const Mt = ND + pairs.length + refIdx.length;
      const Ax = (x) => { const y = new Float64Array(Mt); for (let i = 0; i < ND; i++) { let s = 0; const row = J[i]; for (let p = 0; p < np; p++) s += row[p] * x[p]; y[i] = s / err[i]; }
        pairs.forEach(([p, q, w], k) => { y[ND + k] = lam * w * (x[q] - x[p]); }); refIdx.forEach((p, k) => { y[ND + pairs.length + k] = lam * wRef[p] * x[p]; }); return y; };
      const ATy = (y) => { const x = new Float64Array(np); for (let i = 0; i < ND; i++) { const c = y[i] / err[i], row = J[i]; for (let p = 0; p < np; p++) x[p] += row[p] * c; }
        pairs.forEach(([p, q, w], k) => { const v = lam * w * y[ND + k]; x[q] += v; x[p] -= v; }); refIdx.forEach((p, k) => { x[p] += lam * wRef[p] * y[ND + pairs.length + k]; }); return x; };
      const b = new Float64Array(Mt); r.forEach((v, i) => { b[i] = v; }); pairs.forEach(([p, q, w], k) => { b[ND + k] = -lam * w * (m[q] - m[p]); }); refIdx.forEach((p, k) => { b[ND + pairs.length + k] = -lam * wRef[p] * (m[p] - mRef[p]); });
      const dm = cgls(Ax, ATy, b, np, 200);
      let step = 1, ok = false, next, mN;
      for (let ls = 0; ls < 4; ls++) { mN = m.map((v, p) => Math.max(Math.log(0.1), Math.min(Math.log(1e5), v + step * dm[p]))); next = fwd(mN, false); if (chi(next.f) < phi) { ok = true; break; } step /= 2; }
      if (!ok) { yield { it, m, f: cur.f, d, chi2: phi, mesh, quads, stalled: true }; break; }
      m = mN; cur = fwd(m, true); phi = chi(cur.f); yield { it, m, f: cur.f, d, chi2: phi, mesh, quads, step };
      if (phi < 1) break; if (o.cool) lam *= o.cool;
    }
  }
  function cgls(Ax, ATy, b, n, iters = 200, tol = 1e-8) {
    const x = new Float64Array(n); let r = Float64Array.from(b), s = ATy(r), p = Float64Array.from(s), gamma = dot(s, s); const g0 = gamma;
    for (let it = 0; it < iters && gamma > tol * tol * g0; it++) { const q = Ax(p), al = gamma / (dot(q, q) || 1e-300);
      for (let i = 0; i < n; i++) x[i] += al * p[i]; for (let i = 0; i < r.length; i++) r[i] -= al * q[i];
      s = ATy(r); const gn = dot(s, s), be = gn / gamma; gamma = gn; for (let i = 0; i < n; i++) p[i] = s[i] + be * p[i]; }
    return x; }
  const dot = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * b[i]; return s; };
  // pseudosection position: midpoint of the quadrupole and a pseudo-depth (median depth of investigation ~ 0.19 * max spacing for dipole-dipole, 0.17 L Schlumberger/Wenner)
  function pseudo(d) { const xs = [d.a, d.b, d.m, d.n], mid = xs.reduce((p, q) => p + q, 0) / 4, L = Math.max(...xs) - Math.min(...xs); return { x: mid, z: 0.17 * L }; }

  const api = { K0, kQuad, makeMesh, assembleK, fields, resistances, jacobian, setup, invert, pseudo, cholBand, cholSolve };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.TERT = api;
})(typeof self !== 'undefined' ? self : this);
