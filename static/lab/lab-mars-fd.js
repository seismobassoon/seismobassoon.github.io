// flexOPT Lab — Mars: full waveforms (SH and P-SV) by finite differences in a 2-D polar slice of a 1-D planet.
// Claude-authored for the M2 « Problème inverse ». Runs as a Web Worker (postMessage) or directly (Node, tests).
//
// The slice through the centre of a spherically symmetric planet contains every ray of a 1-D model, so the
// travel times are those of the sphere; the amplitudes are those of a line source (2-D spreading, ~1/√r not
// 1/r) and the pulse has a 45° phase shift: compare times and shapes, not absolute amplitudes.
//
// Velocity-stress, 2nd order, staggered (Virieux 1986) in (r, θ), r decreasing with the index i:
//   σrr, σθθ, vy at (i, j);  vr, σry at (i+½, j);  vθ, σθy at (i, j+½);  σrθ at (i+½, j+½)
//   ρ ∂t vr = ∂r σrr + (1/r) ∂θ σrθ + (σrr − σθθ)/r        ρ ∂t vθ = ∂r σrθ + (1/r) ∂θ σθθ + 2 σrθ/r
//   ∂t σrr = (λ+2μ) ∂r vr + λ (∂θ vθ + vr)/r                 ∂t σθθ = λ ∂r vr + (λ+2μ) (∂θ vθ + vr)/r
//   ∂t σrθ = μ ((1/r) ∂θ vr + ∂r vθ − vθ/r)
//   ρ ∂t vy = ∂r σry + (1/r) ∂θ σθy + σry/r                 ∂t σry = μ ∂r vy,   ∂t σθy = μ (1/r) ∂θ vy
// Free surface: vacuum formulation (two rows of zero moduli above r = R). θ = 0 and θ = π are mirror lines
// (source on the axis). A sponge damps the waves below r_in, where the grid is cut (the arc spacing there
// would force a tiny time step).
(function (root) {
  'use strict';
  function run(P, progress) {
    const R = P.R, dr = P.dr, rin = P.rin, air = 2;
    const nr = Math.ceil((R - rin) / dr) + 1 + air, nth = Math.round(Math.PI * R / dr) + 1, dth = Math.PI / (nth - 1);
    const rI = i => R - (i - air) * dr;                    // radius of integer rows
    // material from the sampled profile P.prof = {r:[], vp:[], vs:[], rho:[]} (r decreasing)
    const pr = P.prof, at = (r, key) => { if (r > R) return 0; let k = 0; while (k < pr.r.length - 1 && pr.r[k + 1] > r) k++;
      const a = pr.r[k], b = pr.r[Math.min(k + 1, pr.r.length - 1)], f = a > b ? Math.min(1, Math.max(0, (a - r) / (a - b))) : 0; return pr[key][k] * (1 - f) + pr[key][Math.min(k + 1, pr.r.length - 1)] * f; };
    const lam = new Float64Array(nr), mu = new Float64Array(nr), rho = new Float64Array(nr), rhoH = new Float64Array(nr), muH = new Float64Array(nr);
    let vmax = 0;
    for (let i = 0; i < nr; i++) { const r = rI(i); if (i < air) { rho[i] = pr.rho[0]; continue; }
      const vp = at(r, 'vp'), vs = at(r, 'vs'), d = at(r, 'rho'); rho[i] = d; mu[i] = d * vs * vs; lam[i] = d * vp * vp - 2 * mu[i]; vmax = Math.max(vmax, vp); }
    for (let i = 0; i < nr - 1; i++) { rhoH[i] = 0.5 * (rho[i] + rho[i + 1]); muH[i] = (mu[i] > 0 && mu[i + 1] > 0) ? 2 / (1 / mu[i] + 1 / mu[i + 1]) : 0; }
    rhoH[nr - 1] = rho[nr - 1];
    // time step: CFL of the 2-D staggered scheme, at every row (the arc spacing shrinks with depth)
    let dt = 1e9; for (let i = air; i < nr; i++) { const r = Math.max(rI(i), 1), h = 1 / Math.sqrt(1 / (dr * dr) + 1 / (r * dth) ** 2), vp = Math.sqrt((lam[i] + 2 * mu[i]) / rho[i]) || vmax; dt = Math.min(dt, 0.9 * h / vp); }
    const nt = Math.ceil(P.tmax / dt), N = nr * nth;
    const vr = new Float32Array(N), vt = new Float32Array(N), srr = new Float32Array(N), stt = new Float32Array(N), srt = new Float32Array(N);
    const vy = new Float32Array(N), sry = new Float32Array(N), sty = new Float32Array(N);
    // sponge: the last nsp rows (inside the planet, below r_in)
    const nsp = Math.min(25, Math.floor(nr / 4)), damp = new Float32Array(nr).fill(1);
    for (let q = 0; q < nsp; q++) { const i = nr - 1 - q, x = (nsp - q) / nsp; damp[i] = Math.exp(-0.3 * x * x); }
    // source: at depth P.depth on the axis (j = 0), dominant period T0. P-SV moments on the axis (the mirror allows only Mrr and Mθθ):
    // 'mrr' Mrr = 1 (P at every take-off angle, SV ∝ sin 2i); 'exp' explosion Mrr = Mθθ = 1 (P only);
    // 'dc' Mrr = 1, Mθθ = −1 (P ∝ cos 2i: a node near 45°, SV ∝ sin 2i). SH: Mry.
    const MS = { mrr: [1, 0], exp: [1, 1], dc: [1, -1] }[P.src || 'mrr'] || [1, 0];
    // moment rate = integral of a Ricker, so that the far-field velocity is a Ricker centred on the arrival
    const is = air + Math.round(P.depth / dr), T0 = P.T0, t0 = 1.2 * T0, stf = t => { const a = Math.PI * (t - t0) / T0; return (t - t0) * Math.exp(-a * a); };
    // receivers: every surface node (row air), decimated in time to ~ P.dtRec
    const dec = Math.max(1, Math.round((P.dtRec || 1) / dt)), nrec = Math.floor(nt / dec), ir = air;
    const recZ = new Float32Array(nrec * nth), recR = new Float32Array(nrec * nth), recT = new Float32Array(nrec * nth);
    const nsnap = P.nsnap || 0, snapEvery = nsnap ? Math.floor(nt / nsnap) : 0, sDec = 3, snaps = [];
    const S = (i, j) => i * nth + j;
    const t1 = Date.now();
    for (let n = 0; n < nt; n++) {
      // ---- velocities
      for (let i = 0; i < nr - 1; i++) { const r = rI(i) - 0.5 * dr, ir2 = 1 / Math.max(r, 1), b = 1 / rhoH[i], dm = damp[i];
        for (let j = 0; j < nth; j++) { const k = S(i, j), k1 = k + nth;
          // vr at (i+½, j): σrθ(i+½, j±½) with mirror (σrθ odd) at the axes
          const sm = j > 0 ? srt[k - 1] : -srt[k], sp = j < nth - 1 ? srt[k] : -srt[k - 1];
          vr[k] = dm * (vr[k] + dt * b * ((srr[k] - srr[k1]) / dr + ir2 * (sp - sm) / dth + ir2 * 0.5 * (srr[k] + srr[k1] - stt[k] - stt[k1])));
          // σry at (i+½, j) -> vy uses it below; SH velocity vy at (i, j)
        } }
      for (let i = 1; i < nr - 1; i++) { const r = rI(i), ir2 = 1 / Math.max(r, 1), b = 1 / rho[i], dm = damp[i];
        for (let j = 0; j < nth - 1; j++) { const k = S(i, j);
          // vθ at (i, j+½): σrθ(i∓½, j+½), σθθ(i, j), (i, j+1)
          vt[k] = dm * (vt[k] + dt * b * ((srt[k - nth] - srt[k]) / dr + ir2 * (stt[k + 1] - stt[k]) / dth + ir2 * (srt[k - nth] + srt[k])));
        }
        for (let j = 0; j < nth; j++) { const k = S(i, j);
          const tm = j > 0 ? sty[k - 1] : -sty[k], tp = j < nth - 1 ? sty[k] : -sty[k - 1];
          vy[k] = dm * (vy[k] + dt * b * ((sry[k - nth] - sry[k]) / dr + ir2 * (tp - tm) / dth + ir2 * 0.5 * (sry[k - nth] + sry[k])));
        } }
      // ---- stresses
      for (let i = 1; i < nr - 1; i++) { const r = rI(i), ir2 = 1 / Math.max(r, 1), L = lam[i], M = mu[i], L2 = L + 2 * M, dm = damp[i];
        for (let j = 0; j < nth; j++) { const k = S(i, j);
          const vtm = j > 0 ? vt[k - 1] : -vt[k], vtp = j < nth - 1 ? vt[k] : -vt[k - 1];
          const drv = (vr[k - nth] - vr[k]) / dr, hoop = ir2 * ((vtp - vtm) / dth + 0.5 * (vr[k - nth] + vr[k]));
          srr[k] = dm * (srr[k] + dt * (L2 * drv + L * hoop)); stt[k] = dm * (stt[k] + dt * (L * drv + L2 * hoop));
        } }
      for (let i = 0; i < nr - 1; i++) { const r = rI(i) - 0.5 * dr, ir2 = 1 / Math.max(r, 1), M = muH[i], dm = damp[i];
        if (M === 0) { for (let j = 0; j < nth; j++) { srt[S(i, j)] = 0; sry[S(i, j)] = 0; } continue; }
        for (let j = 0; j < nth - 1; j++) { const k = S(i, j), k1 = k + nth;
          srt[k] = dm * (srt[k] + dt * M * (ir2 * (vr[k + 1] - vr[k]) / dth + (vt[k] - vt[k1]) / dr - ir2 * 0.5 * (vt[k] + vt[k1])));
        }
        for (let j = 0; j < nth; j++) { const k = S(i, j); sry[k] = dm * (sry[k] + dt * M * (vy[k] - vy[k + nth]) / dr); }
      }
      for (let i = 1; i < nr - 1; i++) { const r = rI(i), ir2 = 1 / Math.max(r, 1), M = (mu[i] > 0 && mu[i] > 0) ? mu[i] : 0, dm = damp[i]; if (M === 0) continue;
        for (let j = 0; j < nth - 1; j++) { const k = S(i, j); sty[k] = dm * (sty[k] + dt * M * ir2 * (vy[k + 1] - vy[k]) / dth); } }
      // ---- source (moment-rate added to the stresses on the axis)
      const s = stf((n + 0.5) * dt) * dt / (dr * dr), ks = S(is, 0);
      srr[ks] += MS[0] * s; stt[ks] += MS[1] * s; sry[ks] += s; sry[ks - nth] += s;
      // ---- record
      if (n % dec === 0 && n / dec < nrec) { const o = (n / dec) * nth;
        for (let j = 0; j < nth; j++) { const k = S(ir, j); recZ[o + j] = 0.5 * (vr[k] + vr[k - nth]); recR[o + j] = j < nth - 1 ? vt[k] : 0; recT[o + j] = vy[k]; } }
      if (snapEvery && n % snapEvery === 0 && n > 0) { const ns = Math.floor(nr / sDec), ms = Math.floor(nth / sDec), a = new Float32Array(ns * ms), b2 = new Float32Array(ns * ms), dv = new Float32Array(ns * ms), cu = new Float32Array(ns * ms);
        for (let p = 0; p < ns; p++) for (let q = 0; q < ms; q++) { const i = p * sDec, j = q * sDec, k = S(i, j); a[p * ms + q] = Math.hypot(vr[k], vt[k]); b2[p * ms + q] = vy[k];
          // P and S parts of the P-SV field: V_P·div v and V_S·rot v (both ≈ ω × amplitude for a plane wave, so comparable)
          if (i >= 1 && i < nr - 1 && j < nth - 1) { const r = Math.max(rI(i), 1), vtm = j > 0 ? vt[k - 1] : -vt[k];
            dv[p * ms + q] = Math.sqrt((lam[i] + 2 * mu[i]) / rho[i]) * ((vr[k - nth] - vr[k]) / dr + ((vt[k] - vtm) / dth + 0.5 * (vr[k - nth] + vr[k])) / r);
            const rh = r - 0.5 * dr; cu[p * ms + q] = Math.sqrt(mu[i] / rho[i]) * ((vr[k + 1] - vr[k]) / dth / rh - (vt[k] - vt[k + nth]) / dr - 0.5 * (vt[k] + vt[k + nth]) / rh); } }
        snaps.push({ t: n * dt, ns, ms, psv: a, sh: b2, div: dv, curl: cu }); }
      if (progress && n % 50 === 0) progress(n / nt, (Date.now() - t1) / 1000);
    }
    return { nth, dth, nrec, dtRec: dec * dt, dt, nt, nr, dr, rin, R, recZ, recR, recT, snaps, secs: (Date.now() - t1) / 1000, T0, t0 };
  }
  const api = { run };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else if (typeof WorkerGlobalScope !== 'undefined' && root instanceof WorkerGlobalScope) {
    root.onmessage = (e) => { const out = run(e.data, (f, s) => root.postMessage({ progress: f, secs: s }));
      const tr = [out.recZ.buffer, out.recR.buffer, out.recT.buffer]; for (const s of out.snaps) tr.push(s.psv.buffer, s.sh.buffer, s.div.buffer, s.curl.buffer);
      root.postMessage({ done: true, out }, tr); };
  } else root.MarsFD = api;
})(typeof self !== 'undefined' ? self : this);
