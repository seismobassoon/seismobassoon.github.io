// flexOPT Terrain — full-waveform inversion of field data with the flexOPT lab engine (exact discrete adjoint):
// acoustic or elastic P-SV seismic (free surface) and GPR (TE Maxwell). Runs in a Web Worker or in node.
// Robust choices for real data: per-trace normalised zero-lag correlation misfit (insensitive to coupling and
// amplitude), optional early-arrival windows around the picks, source wavelet estimated from the data, 3-D -> 2-D
// correction (sqrt(t) and (i omega)^(-1/2)), multiscale frequency stages, L-BFGS with backtracking.
(function (root) {
  'use strict';
  const isNode = typeof module !== 'undefined' && module.exports;
  const E = isNode ? require('./lab-engine.js') : root.LabEngine, TS = isNode ? require('./tseis.js') : root.TSEIS;
  const EPS0 = 8.8541878128e-12, MU0 = 4e-7 * Math.PI;

  // ------------------------------------------------------------------ signal helpers
  function resample(x, dtIn, nt, dt, t0 = 0) { const y = new Float64Array(nt + 1);
    for (let n = 0; n <= nt; n++) { const t = n * dt + t0, u = t / dtIn, i = Math.floor(u); if (i < 0 || i >= x.length - 1) continue; const a = u - i; y[n] = (1 - a) * x[i] + a * x[i + 1]; } return y; }
  function to2D(x, dt) {   // line-source correction of point-source data: sqrt(t) then 1/sqrt(t) convolution == (i w)^(-1/2) up to a constant
    let n = 1; while (n < 2 * x.length) n <<= 1; const re = new Float64Array(n), im = new Float64Array(n);
    for (let i = 0; i < x.length; i++) re[i] = x[i] * Math.sqrt(i * dt); TS.fft(re, im);
    for (let k = 1; k < n; k++) { const f = (k <= n / 2 ? k : k - n) / (n * dt), w = 2 * Math.PI * Math.abs(f), a = 1 / Math.sqrt(w), s = Math.sign(f);   // (i w)^(-1/2) = w^(-1/2) e^{-i pi/4 sign}
      const c = Math.SQRT1_2, sn = -s * Math.SQRT1_2, r = re[k], q = im[k]; re[k] = a * (r * c - q * sn); im[k] = a * (r * sn + q * c); }
    re[0] = 0; im[0] = 0; TS.fft(re, im, true); return Float64Array.from(re.subarray(0, x.length)); }
  const bp = (x, dt, f1, f2) => Float64Array.from(TS.bandpass(Float32Array.from(x), dt, f1, f2));
  function taperWin(nt, dt, t0, t1, tp) { const w = new Float64Array(nt + 1); for (let n = 0; n <= nt; n++) { const t = n * dt;
    w[n] = t < t0 - tp || t > t1 + tp ? 0 : t < t0 ? 0.5 - 0.5 * Math.cos(Math.PI * (t - t0 + tp) / tp) : t > t1 ? 0.5 + 0.5 * Math.cos(Math.PI * (t - t1) / tp) : 1; } return w; }
  const dot = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * b[i]; return s; };
  // Wiener estimate of a wavelet correction: W(f) = sum conj(G) D / (sum |G|^2 + eps)
  function wienerWavelet(syn, obs, dt) { let n = 1; while (n < 2 * syn[0].length) n <<= 1; const nr = new Float64Array(n), ni = new Float64Array(n), dd = new Float64Array(n);
    for (let r = 0; r < syn.length; r++) { const gr = new Float64Array(n), gi = new Float64Array(n), or = new Float64Array(n), oi = new Float64Array(n); gr.set(syn[r]); or.set(obs[r]); TS.fft(gr, gi); TS.fft(or, oi);
      for (let k = 0; k < n; k++) { nr[k] += gr[k] * or[k] + gi[k] * oi[k]; ni[k] += gr[k] * oi[k] - gi[k] * or[k]; dd[k] += gr[k] * gr[k] + gi[k] * gi[k]; } }
    const mx = Math.max(...dd), wr = new Float64Array(n), wi = new Float64Array(n); for (let k = 0; k < n; k++) { const d = dd[k] + 1e-3 * mx; wr[k] = nr[k] / d; wi[k] = ni[k] / d; }
    return { wr, wi, n }; }
  function applyFilter(x, F) { const re = new Float64Array(F.n), im = new Float64Array(F.n); re.set(x.subarray(0, Math.min(x.length, F.n))); TS.fft(re, im);
    for (let k = 0; k < F.n; k++) { const a = re[k], b = im[k]; re[k] = a * F.wr[k] - b * F.wi[k]; im[k] = a * F.wi[k] + b * F.wr[k]; } TS.fft(re, im, true); return Float64Array.from(re.subarray(0, x.length)); }

  // ------------------------------------------------------------------ the inversion
  // cfg: { kind: 'acoustic'|'elastic'|'gpr', nx, nz, h, x0, pad, start: {vp|vs|epsr|sig: Float64Array(nx*nz)}, rho (kg/m3) or rhoGardner,
  //        shots: [{ sx, sz?, recs: [{ x, data: Float32Array, dt, t0?, tpick? }] }], stages: [[f1,f2],...], tmax, iters, f0,
  //        window: {pre, len} or null, to2D, invert: ['vp'] | ['vp','vs'] | ['epsr'], vmin, vmax, smooth (cells) }
  function* invert(cfg) {
    const pde = cfg.kind === 'gpr' ? 'GPR' : cfg.kind === 'elastic' ? 'elastic' : 'SH';
    const g = E.makeGrid(cfg.nx, cfg.nz, cfg.h, cfg.pad || 14), Ninner = cfg.nx * cfg.nz, P = E.PDES[pde];
    const inner = (k) => { const i = k % g.NX - g.P, j = ((k / g.NX) | 0) - g.P; return [Math.min(cfg.nx - 1, Math.max(0, i)), Math.min(cfg.nz - 1, Math.max(0, j))]; };
    const ext = (a) => { const o = new Float64Array(g.n); for (let k = 0; k < g.n; k++) { const [i, j] = inner(k); o[k] = a[i + j * cfg.nx]; } return o; };
    // parameters (inner grid) and their physical model
    let par = {}; for (const v of cfg.invert) par[v] = Float64Array.from(cfg.start[v]);
    const fixedPar = Object.fromEntries(Object.entries(cfg.start).filter(([k]) => !cfg.invert.includes(k)));
    const rhoOf = (vp) => cfg.rho || 310 * Math.pow(Math.max(vp, 100), 0.25);   // Gardner (kg/m3) if no density given
    function model(pp) { const get = (v) => pp[v] || fixedPar[v];
      if (pde === 'SH') { const vp = ext(get('vp')), rho = vp.map(rhoOf); return { rho, mu: vp.map((v, k) => rho[k] * v * v) }; }
      if (pde === 'elastic') { const vp = ext(get('vp')), vs = ext(get('vs')), rho = vp.map(rhoOf); return { rho, lam: vp.map((v, k) => rho[k] * (v * v - 2 * vs[k] * vs[k])), mu: vs.map((v, k) => rho[k] * v * v) }; }
      const er = ext(get('epsr')), sg = ext(get('sig') || new Float64Array(Ninner).fill(1e-3)); return { eps: er.map(e => e * EPS0), sig: sg, nu: new Float64Array(g.n).fill(1 / MU0) }; }
    // chain rule: engine gradients (on padded grid) -> inner parameters
    function chain(gr, pp) { const out = {}; const get = (v) => pp[v] || fixedPar[v];
      for (const v of cfg.invert) out[v] = new Float64Array(Ninner);
      for (let j = 0; j < cfg.nz; j++) for (let i = 0; i < cfg.nx; i++) { const k = g.idx(i, j), q = i + j * cfg.nx;
        if (pde === 'SH') { const vp = get('vp')[q], rho = rhoOf(vp); out.vp[q] = (gr.mu ? gr.mu[k] : 0) * 2 * rho * vp; }
        else if (pde === 'elastic') { const vp = get('vp')[q], vs = get('vs')[q], rho = rhoOf(vp), gl = gr.lam ? gr.lam[k] : 0, gm = gr.mu ? gr.mu[k] : 0;
          if (out.vp) out.vp[q] = gl * 2 * rho * vp; if (out.vs) out.vs[q] = gm * 2 * rho * vs - gl * 4 * rho * vs; }
        else { if (out.epsr) out.epsr[q] = (gr.eps ? gr.eps[k] : 0) * EPS0; if (out.sig) out.sig[q] = gr.sig ? gr.sig[k] : 0; } }
      return out; }
    const opts = { bc: cfg.kind === 'gpr' ? { top: 'absorb' } : { top: 'free' } };
    let S = E.makeSim(pde, g, model(par), opts);
    const dt = 0.45 * E.stableDt(S, 1), nt = Math.ceil(cfg.tmax / dt), comp = P.fields > 1 ? g.n : 0;
    const node = (x, z = 0) => g.idx(Math.min(cfg.nx - 1, Math.max(0, Math.round((x - cfg.x0) / cfg.h))), Math.min(cfg.nz - 1, Math.max(0, Math.round(z / cfg.h))));
    const shots = cfg.shots.map(s => ({ src: comp + node(s.sx, s.sz || 0), rec: Int32Array.from(s.recs.map(r => comp + node(r.x, r.z || 0))), recs: s.recs }));
    const wants = pde === 'SH' ? ['mu'] : pde === 'elastic' ? ['lam', 'mu'] : ['eps', 'sig'];
    let wav0 = E.wavelet(nt + 1, dt, cfg.f0, 'ricker');
    const history = []; let stageNo = 0;
    for (const [f1, f2] of cfg.stages) { stageNo++;
      // observed data for this stage: resample, (3-D -> 2-D), band-pass, window
      const obs = shots.map((s, si) => s.recs.map(r => { let x = resample(r.data, r.dt, nt, dt, r.t0 || 0); if (cfg.to2D) x = to2D(x, dt); return bp(x, dt, f1, f2); }));
      const win = shots.map(s => s.recs.map(r => (cfg.window && isFinite(r.tpick) ? taperWin(nt, dt, r.tpick - cfg.window.pre, r.tpick + cfg.window.len, Math.max(3 * dt, 0.25 / Math.max(f2, 1))) : cfg.window ? null : new Float64Array(nt + 1).fill(1))));
      // source wavelet for this stage: band-passed Ricker corrected by a Wiener filter estimated on all shots
      const wavS = bp(wav0, dt, f1, f2); S.setModel(model(par)); const syn0 = [], ob0 = [];
      for (let si = 0; si < shots.length; si++) { const fw = E.runForward(S, [{ k: shots[si].src, w: wavS }], shots[si].rec, nt, dt, false);
        fw.traces.forEach((t, r) => { const w = win[si][r]; if (!w) return; syn0.push(Float64Array.from(t, (v, n) => v * w[n])); ob0.push(Float64Array.from(obs[si][r], (v, n) => v * w[n])); }); }
      const F = wienerWavelet(syn0, ob0, dt), wav = bp(applyFilter(Float64Array.from(wavS), F), dt, f1, f2);
      yield { type: 'stage', stage: stageNo, f1, f2, dt, nt, wavelet: Array.from(wav) };
      // misfit and gradient over all shots
      // misfit: per-trace normalised zero-lag correlation of windowed traces; with cfg.removeMean (GPR background removal) the mean
      // trace over all shots is removed from observed and computed data alike (a linear, symmetric operator: its adjoint is itself)
      const obsW = obs.map((o, si) => o.map((d, r) => { const w = win[si][r]; return w ? Float64Array.from(d, (v, n) => v * w[n]) : null; }));
      const meanOf = (list) => { let m = null, c = 0; for (const a of list) if (a) { if (!m) m = new Float64Array(a.length); for (let n = 0; n < a.length; n++) m[n] += a[n]; c++; } if (m) for (let n = 0; n < m.length; n++) m[n] /= c; return m; };
      const obsMean = cfg.removeMean ? meanOf(obsW.flat()) : null, obsD = obsW.map(sh => sh.map(d => (d && obsMean ? d.map((v, n) => v - obsMean[n]) : d)));
      const evalJ = (pp, grad) => { S.setModel(model(pp)); let J = 0, ntr = 0; const gsum = {}, illum = new Float64Array(g.n);
        const twoPass = !!cfg.removeMean, raw = [], fws = [];
        for (let si = 0; si < shots.length; si++) { const fw = E.runForward(S, [{ k: shots[si].src, w: wav }], shots[si].rec, nt, dt, grad && !twoPass); raw.push(fw.traces.map(t => Float64Array.from(t))); fws.push(grad && !twoPass ? fw : null); }
        const synW = raw.map((sh, si) => sh.map((t, r) => { const w = win[si][r]; return w ? t.map((v, n) => v * w[n]) : null; }));
        const synMean = cfg.removeMean ? meanOf(synW.flat()) : null, synD = synW.map(sh => sh.map(s2 => (s2 && synMean ? s2.map((v, n) => v - synMean[n]) : s2)));
        const adjD = synD.map((sh, si) => sh.map((s2, r) => { if (!s2) return null; const d = obsD[si][r];
          const ns = Math.sqrt(dot(s2, s2)) || 1e-30, nd = Math.sqrt(dot(d, d)) || 1e-30, c = dot(s2, d) / (ns * nd); J += 1 - c; ntr++;
          return s2.map((v, n) => -(d[n] / nd - c * v / ns) / ns); }));   // dJ/ds' = -(d/|d| - c s/|s|)/|s|
        const adjMean = cfg.removeMean ? meanOf(adjD.flat()) : null;
        if (grad) for (let si = 0; si < shots.length; si++) { const sh = shots[si], adj = [];
          adjD[si].forEach((a, r) => { if (!a) return; const w = win[si][r]; adj.push({ k: sh.rec[r], w: a.map((v, n) => (v - (adjMean ? adjMean[n] : 0)) * w[n]) }); });
          if (!adj.length) continue; const fw = fws[si] || E.runForward(S, [{ k: sh.src, w: wav }], sh.rec, nt, dt, true);
          const gr = E.runAdjoint(S, adj, nt, dt, fw.hist, wants); for (const [v, a] of Object.entries(gr)) { gsum[v] = gsum[v] || new Float64Array(g.n); for (let k = 0; k < g.n; k++) gsum[v][k] += a[k]; }
          for (let n = 1; n < fw.hist.length; n += 2) { const u = fw.hist[n]; for (let k = 0; k < g.n; k++) { const v = u[comp + k]; illum[k] += v * v; } } fws[si] = null; }
        return { J: J / Math.max(1, ntr), g: grad ? chain(gsum, pp) : null, illum, syn: cfg.removeMean ? synD : raw, ntr }; };
      // gradient conditioning: divide by sqrt(illumination), Gaussian smoothing, mute a few cells around the sources and at the edges
      const condition = (gp, illum) => { const out = {}, ill = new Float64Array(Ninner); let im = 0;
        for (let j = 0; j < cfg.nz; j++) for (let i = 0; i < cfg.nx; i++) { const q = i + j * cfg.nx; ill[q] = Math.sqrt(illum[g.idx(i, j)]); im = Math.max(im, ill[q]); }
        for (const [v, a] of Object.entries(gp)) { let b = a.map((x, q) => x / (ill[q] + 0.02 * im)); b = smooth(b, cfg.nx, cfg.nz, cfg.smooth || 2); if (cfg.airRows) b.fill(0, 0, cfg.airRows * cfg.nx);
          const j0 = cfg.airRows || 0; for (const s of cfg.shots) { const si = Math.round((s.sx - cfg.x0) / cfg.h); for (let j = j0; j < j0 + 3; j++) for (let i = si - 3; i <= si + 3; i++) if (i >= 0 && i < cfg.nx) b[i + j * cfg.nx] *= (Math.hypot(i - si, j - j0) / 3.2) ** 2; }
          out[v] = b; } return out; };
      let cur = evalJ(par, true); history.push({ stage: stageNo, it: 0, J: cur.J }); yield { type: 'iter', stage: stageNo, it: 0, J: cur.J, par, syn: cur.syn, obs: cfg.removeMean ? obsD : obs, win: cfg.removeMean ? win.map(sh => sh.map(w => w && w.map(() => 1))) : win };
      const mem = []; let gc = condition(cur.g, cur.illum);
      for (let it = 1; it <= cfg.iters; it++) {
        const flat = (o) => { const a = new Float64Array(Ninner * cfg.invert.length); cfg.invert.forEach((v, m) => a.set(o[v], m * Ninner)); return a; };
        const gv = flat(gc); let d = gv.map(x => -x);
        if (mem.length) { const q = Float64Array.from(gv), al = []; for (let m = mem.length - 1; m >= 0; m--) { const { s, y, r } = mem[m]; al[m] = r * dot(s, q); for (let k = 0; k < q.length; k++) q[k] -= al[m] * y[k]; }
          const { s, y } = mem[mem.length - 1], ga = dot(s, y) / dot(y, y); for (let k = 0; k < q.length; k++) q[k] *= ga;
          for (let m = 0; m < mem.length; m++) { const { s, y, r } = mem[m], b = r * dot(y, q); for (let k = 0; k < q.length; k++) q[k] += (al[m] - b) * s[k]; } d = q.map(x => -x); }
        if (dot(d, gv) >= 0) { d = gv.map(x => -x); mem.length = 0; }
        let dmax = 0; for (const x of d) dmax = Math.max(dmax, Math.abs(x)); const scale = cfg.kind === 'gpr' ? 1 : (cfg.vref || 500);
        let alpha = mem.length ? 1 : (cfg.kind === "gpr" ? 0.5 : 0.1 * scale) / (dmax || 1), ok = false, trial, pn;
        const xv = flat(par);
        for (let ls = 0; ls < 6; ls++) { pn = {}; cfg.invert.forEach((v, m) => { const lo = v === 'epsr' ? 1 : v === 'sig' ? 0 : cfg.vmin, hi = v === 'epsr' ? 81 : v === 'sig' ? 0.5 : cfg.vmax; pn[v] = new Float64Array(Ninner);
            for (let q = 0; q < Ninner; q++) pn[v][q] = Math.min(hi, Math.max(lo, xv[m * Ninner + q] + alpha * d[m * Ninner + q])); });
          if (cfg.airRows && pn.epsr) pn.epsr.fill(1, 0, cfg.airRows * cfg.nx);
          if (pde === 'elastic' && pn.vs) for (let q = 0; q < Ninner; q++) { const vp = (pn.vp || fixedPar.vp)[q]; pn.vs[q] = Math.min(pn.vs[q], vp / 1.45); }
          trial = evalJ(pn, true); if (trial.J < cur.J) { ok = true; break; } alpha *= 0.4; }
        if (!ok) { yield { type: 'iter', stage: stageNo, it, J: cur.J, par, syn: cur.syn, obs: cfg.removeMean ? obsD : obs, win: cfg.removeMean ? win.map(sh => sh.map(w => w && w.map(() => 1))) : win, stalled: true }; break; }
        const gn = condition(trial.g, trial.illum), s = flat(pn).map((x, k) => x - xv[k]), y = flat(gn).map((x, k) => x - gv[k]), sy = dot(s, y);
        if (sy > 1e-30) { mem.push({ s, y, r: 1 / sy }); if (mem.length > 5) mem.shift(); }
        par = pn; cur = trial; gc = gn; history.push({ stage: stageNo, it, J: cur.J });
        yield { type: 'iter', stage: stageNo, it, J: cur.J, par, syn: cur.syn, obs: cfg.removeMean ? obsD : obs, win: cfg.removeMean ? win.map(sh => sh.map(w => w && w.map(() => 1))) : win, step: alpha };
      }
    }
    return { par, history };
  }
  function smooth(a, nx, nz, r) { if (!(r > 0)) return a; const w = []; const R = Math.ceil(2 * r); for (let k = -R; k <= R; k++) w.push(Math.exp(-0.5 * (k / r) ** 2));
    const t = new Float64Array(a.length), o = new Float64Array(a.length);
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { let s = 0, ws = 0; for (let k = -R; k <= R; k++) { const ii = i + k; if (ii < 0 || ii >= nx) continue; s += w[k + R] * a[ii + j * nx]; ws += w[k + R]; } t[i + j * nx] = s / ws; }
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { let s = 0, ws = 0; for (let k = -R; k <= R; k++) { const jj = j + k; if (jj < 0 || jj >= nz) continue; s += w[k + R] * t[i + jj * nx]; ws += w[k + R]; } o[i + j * nx] = s / ws; }
    return o; }

  const api = { invert, resample, to2D, wienerWavelet, smooth };
  if (isNode) module.exports = api; else root.TFWI = api;
})(typeof self !== 'undefined' ? self : this);
