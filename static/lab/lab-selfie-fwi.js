// flexOPT Lab — task 8, SeLFiE: the mystery model, and a full-waveform inversion of the same data beside the attribute learning.
// Physics core only (no DOM): runs in the browser (window.SelfieCore) and in Node (tests). Claude-authored.
// FWI: SH, velocity c on the 48 × 28 grid, three norms (L2 waveform with the source amplitude projected out, normalised cross-correlation per trace,
// first-arrival cross-correlation time), smoothing (Tikhonov) or total-variation regularisation, projected L-BFGS with backtracking.
(function (root) {
  'use strict';
  const C = root.SelfieCore || (typeof require !== 'undefined' ? require('./lab-selfie-core.js') : null);
  const E = root.LabEngine || (typeof require !== 'undefined' ? require('./lab-engine.js') : null);
  const { NX, NZ, SHOTS, NT, G, REC, rng } = C, DT = C.DT, N = NX * NZ;

  // ---------------------------------------------------------------- mystery models: any family, the surprise family 'fast' included
  const MYST_FAMS = [['base', 0.5], ['plume', 0.125], ['two', 0.125], ['shallow', 0.125], ['fast', 0.125]];
  function mystery(n) { const seed = 900000 + (n >>> 0), r = rng(Math.imul(seed ^ 0x5bd1e995, 2654435761)); for (let k = 0; k < 8; k++) r(); let u = r(), fam = 'base';
    for (const [f, w] of MYST_FAMS) { if (u < w) { fam = f; break; } u -= w; }
    return C.draw(fam, seed); }
  // observed traces and attributes of a model in one band (2 % noise from the model's seed)
  function observeModel(p, band) { C.setBand(band); const f = C.forward(p, false), obs = C.observe(f.fw, p.seed); return { obs, x: C.featuresFrom(obs), c: f.c }; }

  // ---------------------------------------------------------------- simulation for a trial model
  function synth(c, src, store) { const S = C.makeSim(c), w = C.wavelet(src); return { S, fw: SHOTS.map(([i, j]) => E.runForward(S, [{ k: G.idx(i, j), w }], REC, NT, DT, store)) }; }
  const dot = (a, b, a0 = 0, a1 = a.length) => { let s = 0; for (let k = a0; k < a1; k++) s += a[k] * b[k]; return s; };
  function pickK(u) { return C.pick(u); }

  // ---------------------------------------------------------------- norms: J and its adjoint sources ∂J/∂u_k
  // every J is normalised by its value for a zero synthetic (L2) or by the number of traces (correlation, times), so that λ has one meaning
  function misfit(norm, syn, obs, info) { const nS = obs.length, nR = obs[0].length, adj = syn.map(() => []); let J = 0;
    if (norm === 'l2') { let sd = 0, ss = 0, dd = 0; for (let s = 0; s < nS; s++) for (let q = 0; q < nR; q++) { sd += dot(syn[s][q], obs[s][q]); ss += dot(syn[s][q], syn[s][q]); dd += dot(obs[s][q], obs[s][q]); }
      const a = info.fixAmp ? 1 : sd / Math.max(ss, 1e-300); info.a = a;      // variable projection: the amplitude that fits best (∂J/∂a = 0, so it drops out of the gradient)
      for (let s = 0; s < nS; s++) for (let q = 0; q < nR; q++) { const u = syn[s][q], d = obs[s][q], w = new Float64Array(u.length);
        for (let k = 0; k < u.length; k++) { const r = a * u[k] - d[k]; J += 0.5 * r * r / dd; w[k] = a * r / dd; } adj[s].push({ k: REC[q], w }); }
      return { J, adj }; }
    if (norm === 'ncc') { for (let s = 0; s < nS; s++) for (let q = 0; q < nR; q++) { const u = syn[s][q], d = obs[s][q], su = Math.sqrt(dot(u, u)) + 1e-300, sdn = Math.sqrt(dot(d, d)) + 1e-300, cc = dot(u, d) / (su * sdn);
        J += (1 - cc) / (nS * nR); const w = Float64Array.from(u, (v, k) => -(d[k] / (su * sdn) - cc * v / (su * su)) / (nS * nR)); adj[s].push({ k: REC[q], w }); }
      return { J, adj }; }
    // 'tt': first-arrival time, cross-correlation in a window that follows the observed pick; Δt = T_syn − T_obs
    const W1 = C.W1, Lmax = Math.round(0.8 * W1); info.dt = [];
    for (let s = 0; s < nS; s++) for (let q = 0; q < nR; q++) { const u = syn[s][q], d = obs[s][q], n = u.length, kp = pickK(d), a0 = Math.max(1, kp - Math.round(0.5 * W1)), a1 = Math.min(n - 1, kp + W1);
      const win = (k) => k >= a0 && k < a1 ? Math.sin(Math.PI * (k - a0) / (a1 - a0)) ** 2 : 0;
      let best = -1e300, L = 0; const cc = (l) => { let t = 0; for (let k = a0; k < a1; k++) { const kk = k - l; if (kk > 0 && kk < n) t += win(k) * d[k] * u[kk]; } return t; };
      const cs = []; for (let l = -Lmax; l <= Lmax; l++) { const v = cc(l); cs.push(v); if (v > best) { best = v; L = l; } }
      let frac = 0; const i0 = L + Lmax; if (i0 > 0 && i0 < cs.length - 1) { const y0 = cs[i0 - 1], y1 = cs[i0], y2 = cs[i0 + 1], den = y0 - 2 * y1 + y2; if (den < 0) frac = 0.5 * (y0 - y2) / den; }
      const dt = -(L + frac) * DT; info.dt.push(dt); J += 0.5 * dt * dt / (nS * nR);
      // implicit derivative of the lag that maximises the correlation: ∂l/∂u_m = −(w d)'(m + L) / Σ_k (w d)(k) ü(k − L)   (samples)
      const wd = (k) => k >= 0 && k < n ? win(k) * d[k] : 0, w = new Float64Array(n); let Nn = 0;
      for (let k = a0; k < a1; k++) { const j = k - L; if (j > 0 && j < n - 1) Nn += wd(k) * (u[j + 1] - 2 * u[j] + u[j - 1]); }
      if (Math.abs(Nn) > 1e-300) for (let m = 1; m < n - 1; m++) { const dl = -(wd(m + L + 1) - wd(m + L - 1)) / 2 / Nn; if (dl) w[m] = dt * (-DT * dl) / (nS * nR); }
      adj[s].push({ k: REC[q], w }); }
    return { J, adj }; }

  // ---------------------------------------------------------------- regularisation of the update c − c_start
  function regul(kind, c, c0) { const g = new Float64Array(N); let R = 0; if (kind === 'none') return { R, g };
    const at = (i, j) => c[i + j * NX] - c0[i + j * NX], eps = 0.01;
    for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) { const k = i + j * NX, dx = i < NX - 1 ? at(i + 1, j) - at(i, j) : 0, dz = j < NZ - 1 ? at(i, j + 1) - at(i, j) : 0;
      if (kind === 'tikh') { R += (dx * dx + dz * dz) / N * 100; const a = 200 / N;
        if (i < NX - 1) { g[k] -= a * dx; g[k + 1] += a * dx; } if (j < NZ - 1) { g[k] -= a * dz; g[k + NX] += a * dz; } }
      else { const m = Math.sqrt(dx * dx + dz * dz + eps * eps), a = 10 / N; R += a * m;
        if (i < NX - 1) { g[k] -= a * dx / m; g[k + 1] += a * dx / m; } if (j < NZ - 1) { g[k] -= a * dz / m; g[k + NX] += a * dz / m; } } }
    return { R, g }; }

  // ---------------------------------------------------------------- source estimation in the starting model: frequency (5 values), origin time (lag), amplitude (least squares)
  function estimateSource(c, obs, band) { C.setBand(band); let best = null;
    for (const f of [0.85, 0.925, 1, 1.075, 1.15]) { const syn = synth(c, { f, a: 1, t0: 0 }, false).fw.map(x => x.traces);
      const Lm = Math.round(9 / DT); let bl = 0, bv = -1e300;
      for (let L = 0; L <= Lm; L++) { let v = 0; for (let s = 0; s < obs.length; s++) for (let q = 0; q < obs[s].length; q++) { const u = syn[s][q], d = obs[s][q]; let t = 0, uu = 0;
            for (let k = L; k < d.length; k++) { t += d[k] * u[k - L]; uu += u[k - L] * u[k - L]; } v += t / Math.sqrt(uu * dot(d, d) + 1e-300); }
        if (v > bv) { bv = v; bl = L; } }
      if (!best || bv > best.v) best = { v: bv, f, t0: bl * DT, syn }; }
    let sd = 0, ss = 0; const L = Math.round(best.t0 / DT); for (let s = 0; s < obs.length; s++) for (let q = 0; q < obs[s].length; q++) { const u = best.syn[s][q], d = obs[s][q]; for (let k = L; k < d.length; k++) { sd += d[k] * u[k - L]; ss += u[k - L] ** 2; } }
    return { f: best.f, t0: best.t0, a: sd / Math.max(ss, 1e-300) }; }
  // starting model: 1-D, c = v0 (1 + 0.006 z); v0 chosen by the move-out of the first arrivals (independent of the origin time)
  const startModel = (v0, g = 0.006) => { const c = new Float64Array(N); for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) c[i + j * NX] = v0 * (1 + g * j); return c; };
  function estimateV0(obs, band) { C.setBand(band); const mo = (tr) => tr.map((sh, s) => sh.map(u => pickK(u) - pickK(sh[C.NEAR[s]])));
    const mObs = mo(obs); let best = null;
    for (let v = 0.8; v <= 1.25 + 1e-9; v += 0.025) { const m = mo(synth(startModel(v), { f: 1, a: 1, t0: 0 }, false).fw.map(x => x.traces)); let e = 0;
      m.forEach((sh, s) => sh.forEach((k, q) => { e += (k - mObs[s][q]) ** 2; })); if (!best || e < best.e) best = { e, v }; }
    return +best.v.toFixed(3); }

  // ---------------------------------------------------------------- one evaluation: J, gradient (dJ/dc), synthetics
  const mask = Float64Array.from({ length: N }, (_, k) => { const j = Math.floor(k / NX); return j < 3 ? 0 : j < 6 ? (j - 2) / 4 : 1; });   // no update right under the sources and receivers
  function evaluate(st, c, wantGrad) { C.setBand(st.band); const sim = synth(c, st.src, wantGrad), syn = sim.fw.map(x => x.traces), info = { fixAmp: st.srcKnown };
    const m = misfit(st.norm, syn, st.obs, info), r = regul(st.reg, c, st.c0); if (st.J0 === undefined) st.J0 = m.J || 1;
    const out = { Jd: m.J / st.J0, R: r.R, J: m.J / st.J0 + st.lam * r.R, syn, info };
    if (wantGrad) { const g = new Float64Array(N);
      sim.fw.forEach((fw, s) => { const gmu = E.runAdjoint(sim.S, m.adj[s], NT, DT, fw.hist, ['mu']).mu;
        for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) { const k = i + j * NX; g[k] += gmu[G.idx(i, j)] * 2 * c[k] / st.J0; } });
      for (let k = 0; k < N; k++) g[k] = g[k] * mask[k] + st.lam * r.g[k]; out.g = g; }
    return out; }

  // ---------------------------------------------------------------- projected L-BFGS (memory 5), backtracking (Armijo)
  function makeFWI(o) { const st = { band: o.band, obs: o.obs, norm: o.norm, reg: o.reg, lam: o.lam, src: o.src, srcKnown: !!o.srcKnown, c0: Float64Array.from(o.c0), c: Float64Array.from(o.c0), hist: [], mem: [], it: 0 };
    st.cur = evaluate(st, st.c, true); st.hist.push({ J: st.cur.J, Jd: st.cur.Jd });
    st.step = function () { const g = st.cur.g; let d = Float64Array.from(g, v => -v);
      if (st.mem.length) { const al = []; for (let m = st.mem.length - 1; m >= 0; m--) { const { s, y, rho } = st.mem[m], a = rho * dot(s, d); al[m] = a; for (let k = 0; k < N; k++) d[k] -= a * y[k]; }
        const { s, y } = st.mem[st.mem.length - 1], gam = dot(s, y) / dot(y, y); for (let k = 0; k < N; k++) d[k] *= gam;
        for (let m = 0; m < st.mem.length; m++) { const { s, y, rho } = st.mem[m], b = rho * dot(y, d); for (let k = 0; k < N; k++) d[k] += s[k] * (al[m] - b); } }
      else { let mx = 0; for (const v of d) mx = Math.max(mx, Math.abs(v)); for (let k = 0; k < N; k++) d[k] *= 0.04 / (mx || 1); }      // first step: 4 % of the velocity at most
      let gd = dot(g, d); if (gd >= 0) { st.mem = []; d = Float64Array.from(g, v => -v); let mx = 0; for (const v of d) mx = Math.max(mx, Math.abs(v)); for (let k = 0; k < N; k++) d[k] *= 0.04 / (mx || 1); gd = dot(g, d); }
      let al = 1, ok = null; for (let tr = 0; tr < 6; tr++) { const cn = Float64Array.from(st.c, (v, k) => Math.min(C.CMAX, Math.max(C.CMIN, v + al * d[k])));
        const ev = evaluate(st, cn, true); if (ev.J <= st.cur.J + 1e-4 * al * gd) { ok = { cn, ev }; break; } al *= 0.4; }
      st.it++; if (!ok) { if (st.mem.length) { st.mem = []; st.it--; return st.step(); } st.stalled = true; return false; }
      const s = Float64Array.from(ok.cn, (v, k) => v - st.c[k]), y = Float64Array.from(ok.ev.g, (v, k) => v - st.cur.g[k]), sy = dot(s, y);
      if (sy > 1e-12) { st.mem.push({ s, y, rho: 1 / sy }); if (st.mem.length > 5) st.mem.shift(); }
      st.c = ok.cn; st.cur = ok.ev; st.hist.push({ J: st.cur.J, Jd: st.cur.Jd }); return true; };
    return st; }

  root.SelfieFWI = { MYST_FAMS, mystery, observeModel, synth, misfit, regul, estimateSource, estimateV0, startModel, evaluate, makeFWI, mask };
})(typeof window !== 'undefined' ? window : globalThis);
if (typeof module !== 'undefined') module.exports = globalThis.SelfieFWI;
