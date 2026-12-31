// flexOPT Lab — Mars 1D: seismic travel times, synthetic seismograms, neutrino oscillations, mass and moment of inertia.
// Physics core only (no DOM), so it also runs in Node for tests. Claude-authored for the M2 « Problème inverse ».
(function (root) {
  'use strict';
  const R = 3389.5;                       // mean radius (km), NASA Mars fact sheet
  const MASS_OBS = 6.4169e23, MASS_SIG = 0.003e23;     // kg (fact sheet); σ: a tolerance chosen for the lab (GM is known far better)
  const MOI_OBS = 0.3640, MOI_SIG = 0.0010;           // C/MR², published values 0.3634–0.3645
  const INSIGHT = { lat: 4.502384, lon: 135.623447 }; // Golombek et al. (2020)
  const D2R = Math.PI / 180;

  // ---------------------------------------------------------------- model
  // Layers from the top; depths in km. Values: [top, bottom] linear in radius; zoa: Z/A of the layer.
  //   d1 crust base, d2 mantle transition, rc core radius, hm thickness of the molten silicate layer atop the core (0 = none)
  const LAYERS = ['crust', 'umantle', 'lmantle', 'molten', 'core'];
  function refModel() {                   // simplified published-type Mars (InSight era); rounded values, our pick
    return { d1: 40, d2: 1000, rc: 1650, hm: 150,
      L: { crust: { vp: [4.0, 6.2], vs: [2.3, 3.5], rho: [2.60, 2.95], zoa: 0.496 },
           umantle: { vp: [7.8, 8.4], vs: [4.40, 4.65], rho: [3.35, 3.64], zoa: 0.494 },
           lmantle: { vp: [8.9, 9.3], vs: [4.90, 5.10], rho: [3.84, 4.04], zoa: 0.494 },
           molten: { vp: [5.3, 5.5], vs: [0, 0], rho: [4.05, 4.10], zoa: 0.490 },
           core: { vp: [4.9, 5.3], vs: [0, 0], rho: [6.59, 6.94], zoa: 0.466 } } };
  }
  function startModel() {                 // what students start from: a plain, older-textbook Mars
    return { d1: 50, d2: 1000, rc: 1830, hm: 0,
      L: { crust: { vp: [5.5, 5.5], vs: [3.2, 3.2], rho: [2.9, 2.9], zoa: 0.5 },
           umantle: { vp: [8.0, 8.0], vs: [4.5, 4.5], rho: [3.5, 3.5], zoa: 0.5 },
           lmantle: { vp: [8.0, 8.0], vs: [4.5, 4.5], rho: [3.5, 3.5], zoa: 0.5 },
           molten: { vp: [5.0, 5.0], vs: [0, 0], rho: [4.0, 4.0], zoa: 0.5 },
           core: { vp: [5.0, 5.0], vs: [0, 0], rho: [6.0, 6.0], zoa: 0.5 } } };
  }
  const clone = (m) => JSON.parse(JSON.stringify(m));
  // radii of each layer: [rTop, rBottom]
  function bounds(m) { const r1 = R - m.d1, r2 = R - m.d2, rcm = m.rc + Math.max(0, m.hm);
    return { crust: [R, r1], umantle: [r1, r2], lmantle: [r2, rcm], molten: [rcm, m.rc], core: [m.rc, 0] }; }
  function check(m) { const b = bounds(m);
    return m.d1 > 1 && m.d2 > m.d1 + 1 && R - m.d2 > m.rc + m.hm + 1 && m.rc > 100 && m.hm >= 0; }
  // property at radius r (km); layer lookup from the top
  function layerAt(m, r) { const b = bounds(m); for (const k of LAYERS) { const [t, u] = b[k]; if (t - u > 1e-9 && r <= t + 1e-9 && r >= u - 1e-9) return k; } return 'core'; }
  function prop(m, r, key) { const k = layerAt(m, r), [t, u] = bounds(m)[k], v = m.L[k][key];
    if (key === 'zoa') return v; const f = t > u ? (t - r) / (t - u) : 0; return v[0] + (v[1] - v[0]) * Math.min(1, Math.max(0, f)); }

  // ---------------------------------------------------------------- mass and moment of inertia
  function massMoI(m) { let M = 0, I = 0; const n = 2000;
    for (let q = 0; q < n; q++) { const r = R * (q + 0.5) / n, dr = R / n, rho = prop(m, r, 'rho') * 1000, rr = r * 1000;
      M += 4 * Math.PI * rr * rr * rho * dr * 1000; I += 8 / 3 * Math.PI * rr ** 4 * rho * dr * 1000; }
    return { M, moi: I / (M * (R * 1000) ** 2) }; }

  // ---------------------------------------------------------------- rays in a sphere of constant-velocity shells
  // Shells of ~10 km (finer in the crust); each shell keeps vp, vs at its mid radius. Straight rays inside a shell:
  // with impact parameter b = p·v (p in s/rad), angle and time from r1 down to r2 are exact.
  function shells(m) { const b = bounds(m), out = [];
    for (const k of LAYERS) { const [t, u] = b[k]; if (t - u < 1e-6) continue; const dz = k === 'crust' ? 4 : 12, n = Math.max(1, Math.ceil((t - u) / dz));
      for (let q = 0; q < n; q++) { const r1 = t - (t - u) * q / n, r2 = t - (t - u) * (q + 1) / n, rm = (r1 + r2) / 2;
        out.push({ r1, r2: Math.max(r2, 0), vp: prop(m, rm, 'vp'), vs: prop(m, rm, 'vs'), k }); } }
    return out; }
  // first radius (from the top) where vs = 0: the reflector for ScS / PcP (top of the molten layer, or of the core)
  function fluidTop(m) { const b = bounds(m); return m.hm > 0 ? b.molten[0] : m.rc; }
  // integrate one leg from rFrom downward with ray parameter p and wave w ('P'|'S'|'K' = P in fluid), stopping at rStop
  // returns {d, t, turned, pts:[[r,Δ]]}; if the ray turns before rStop: turned = true (d, t to the turning point)
  function leg(sh, p, rFrom, rStop, wfun) { let d = 0, t = 0; const pts = [[rFrom, 0]];
    for (const s of sh) { if (s.r2 >= rFrom) continue; if (s.r1 <= rStop + 1e-9) break;
      const r1 = Math.min(s.r1, rFrom), r2 = Math.max(s.r2, rStop), v = wfun(s); if (!(v > 0)) return null;
      const b = p * v; if (b >= r1) return { d, t, turned: true, pts };
      const a1 = Math.acos(b / r1), c1 = Math.sqrt(r1 * r1 - b * b);
      if (b > r2) { d += a1; t += c1 / v; pts.push([b, d]); return { d, t, turned: true, pts }; }
      d += a1 - Math.acos(b / r2); t += (c1 - Math.sqrt(r2 * r2 - b * b)) / v; pts.push([r2, d]); }
    return { d, t, turned: false, pts }; }
  const WP = s => s.vp, WS = s => s.vs;
  // phases: legs as a list of [radius bound, wave] going down then mirrored up
  //   P, S: turn in the solid mantle (above the fluid top). PcP, ScS: reflect at the fluid top.
  //   PKP: P all the way and turns in the fluid. SKS: S in the mantle, P in the fluid. PP, SS: one surface bounce.
  const PHASES = ['P', 'S', 'PP', 'SS', 'PcP', 'ScS', 'PKP', 'SKS'];
  function phaseDT(sh, m, ph, p, rs) {
    const rf = fluidTop(m), mantleW = ph[0] === 'P' ? WP : WS;
    // down from rs and down from R (receiver at the surface); returns total {d, t}
    const dir = (rFrom) => {
      if (ph === 'P' || ph === 'S' || ph === 'PP' || ph === 'SS') { const a = leg(sh, p, rFrom, rf, mantleW); if (!a || !a.turned) return null; return a; }
      if (ph === 'PcP' || ph === 'ScS') { const a = leg(sh, p, rFrom, rf, mantleW); if (!a || a.turned) return null; return a; }
      const a = leg(sh, p, rFrom, rf, mantleW); if (!a || a.turned) return null;          // PKP, SKS
      const c = leg(sh, p, rf, 0, WP); if (!c || !c.turned) return null;
      return { d: a.d + c.d, t: a.t + c.t, pts: a.pts.concat(c.pts.slice(1).map(([r, x]) => [r, x + a.d])) }; };
    const A = dir(rs), B = dir(R); if (!A || !B) return null;
    const mult = (ph === 'PP' || ph === 'SS') ? 3 : 1;     // source leg + (3 legs from the surface)
    // SKS: mantle legs are S, fluid P: handled by WS for mantle and WP in the fluid
    return { d: A.d + mult * B.d, t: A.t + mult * B.t, A, B, mult }; }
  // table Δ(p), T(p) for a phase; branches are found by crossing the wanted distance
  // (kept for the last models: the same table serves every distance, and the view asks for it many times)
  const PT = new Map();
  function phaseTable(m, ph, rs, sh) { const key = JSON.stringify([m, ph, rs]); let tb = PT.get(key); if (!tb) { tb = phaseTable0(m, ph, rs, sh); if (PT.size > 300) PT.clear(); PT.set(key, tb); } return tb; }
  function phaseTable0(m, ph, rs, sh) { sh = sh || shells(m); const w = ph[0] === 'P' ? WP : WS, vtop = (() => { const k = layerAt(m, rs - 0.01), r = rs - 0.01; return w({ vp: prop(m, r, 'vp'), vs: prop(m, r, 'vs') }); })();
    const vsurf = w({ vp: prop(m, R - 0.01, 'vp'), vs: prop(m, R - 0.01, 'vs') }), pmax = Math.min(rs / vtop, R / vsurf) * 0.99999, n = 500, out = [];
    for (let q = 1; q <= n; q++) { const p = pmax * (q / n) ** 1.3, x = phaseDT(sh, m, ph, p, rs); if (x) out.push([p, x.d, x.t]); else out.push(null); }
    return out; }
  // arrivals of every phase at distance D (rad): [{ph, t, p, amp}]
  function arrivals(m, D, depth, phases) { const sh = shells(m), rs = R - depth, out = [];
    for (const ph of phases || PHASES) { const tb = phaseTable(m, ph, rs, sh);
      for (let q = 1; q < tb.length; q++) { const a = tb[q - 1], b = tb[q]; if (!a || !b) continue;
        for (const DD of [D, 2 * Math.PI - D]) if ((a[1] - DD) * (b[1] - DD) <= 0 && a[1] !== b[1]) { const f = (DD - a[1]) / (b[1] - a[1]);
          // refine p by bisection on Δ(p) = D within the bracket, so that T and the ray are exact for this p
          let pa = a[0], pb = b[0], da = a[1] - DD, p = a[0] + f * (b[0] - a[0]), t = a[2] + f * (b[2] - a[2]);
          for (let it = 0; it < 40; it++) { const pm = 0.5 * (pa + pb), x = phaseDT(sh, m, ph, pm, rs); if (!x) break; const dm = x.d - DD; p = pm; t = x.t;
            if (Math.abs(dm) < 1e-10) break; if ((dm < 0) === (da < 0)) { pa = pm; da = dm; } else pb = pm; }
          const dpdd = Math.abs((b[0] - a[0]) / (b[1] - a[1]));
          const amp = Math.min(2.5, Math.sqrt(dpdd * p / Math.max(0.05, Math.sin(D))) / 200);
          out.push({ ph, t, p, amp }); } } }
    // keep the first arrival of each phase, and the triplication branches only if 2 s apart
    out.sort((x, y) => x.t - y.t); const keep = []; for (const a of out) if (!keep.some(k => k.ph === a.ph && Math.abs(k.t - a.t) < 2)) keep.push(a);
    return keep; }
  // ray path for drawing: list of [r, Δ] from source to receiver
  function rayPath(m, ph, p, depth) { const sh = shells(m), rs = R - depth, x = phaseDT(sh, m, ph, p, rs); if (!x) return null;
    const A = x.A.pts, B = x.B.pts, ad = x.A.d, bd = x.B.d, path = A.slice();
    const mirror = (pts, off, dleg) => pts.slice().reverse().map(([r, d]) => [r, off + (dleg - d)]);
    let off = ad; path.push(...mirror(B, off, bd)); off += bd;
    if (x.mult === 3) { path.push(...B.map(([r, d]) => [r, off + d])); off += bd; path.push(...mirror(B, off, bd)); }
    return path; }

  // Fréchet derivative of a travel time with respect to the velocities, shell by shell: T = Σ t_k with t_k = s_k / v_k,
  // and at fixed ray (Fermat: the path does not change T to first order), ∂T/∂ln v_k = −t_k. Returns the time spent in each shell
  // (shells as given by shells(m)) and the wave type there.
  function shellTimes(m, ph, p, depth) { const sh = shells(m), rs = R - depth, rf = fluidTop(m), mantleW = ph[0] === 'P' ? WP : WS, t = new Float64Array(sh.length), wave = new Array(sh.length).fill('');
    const legT = (rFrom, rStop, wfun, mult) => { const w = wfun === WP ? 'P' : 'S';
      for (let q = 0; q < sh.length; q++) { const s = sh[q]; if (s.r2 >= rFrom) continue; if (s.r1 <= rStop + 1e-9) break;
        const r1 = Math.min(s.r1, rFrom), r2 = Math.max(s.r2, rStop), v = wfun(s); if (!(v > 0)) return; const b = p * v; if (b >= r1) return;
        const c1 = Math.sqrt(r1 * r1 - b * b); if (b > r2) { t[q] += mult * c1 / v; wave[q] = w; return; }
        t[q] += mult * (c1 - Math.sqrt(r2 * r2 - b * b)) / v; wave[q] = w; } };
    const dir = (rFrom, mult) => { legT(rFrom, rf, mantleW, mult); if (ph === 'PKP' || ph === 'SKS') legT(rf, 0, WP, mult); };
    dir(rs, 1); dir(R, (ph === 'PP' || ph === 'SS') ? 3 : 1);
    return { sh, t, wave }; }
  // neutrinos for one (direction, energy) bin, not normalised: [νμ-like, νe-like] rates for given segments
  function nuBinRates(m, c, e, seg) { const cz = -1 + (c + 0.5) / NU.cz, e1 = NU.eb[e], e2 = NU.eb[e + 1]; let sm = 0, se = 0;
    const X = seg.reduce((a, q) => a + q[0] * 1e5 * q[2], 0);
    for (let s = 0; s < NU.sub; s++) { const E = e1 * Math.pow(e2 / e1, (s + 0.5) / NU.sub), w = Math.pow(E, -3.7) * sigmaCC(E) * E * Math.log(e2 / e1) / NU.sub, surv = Math.exp(-sigmaCC(E) * N_A * X);
      for (const anti of [false, true]) { const f = anti ? 0.8 * 0.5 : 1, P = E > 300 ? [[1, 0, 0], [0, 1, 0], [0, 0, 1]] : probs(m, E, cz, anti, seg);
        sm += w * f * surv * (P[0][1] + 2 * P[1][1]); se += w * f * surv * (P[0][0] + 2 * P[1][0]); } }
    return [sm, se]; }
  // Fréchet derivative of the counts of one bin with respect to ln(ρ·Z/A) in radial bins (finite differences, segment by segment):
  // the oscillation probability is not linear in the density, so there is no closed form; returns {r: centres, K: δN/N per unit δln n_e}
  function nuKernel(m, c, e, nb, flavour) { const cz = -1 + (c + 0.5) / NU.cz, seg = segments(m, cz, 40), h = 0.03, k0 = flavour === 'e' ? 1 : 0, N0 = nuBinRates(m, c, e, seg)[k0], r = [], K = [];
    for (let b = 0; b < nb; b++) { const ra = R * b / nb, rb = R * (b + 1) / nb; r.push((ra + rb) / 2);
      if (!seg.some(q => q[3] >= ra && q[3] < rb)) { K.push(0); continue; }
      const s2 = seg.map(q => q[3] >= ra && q[3] < rb ? [q[0], q[1] * (1 + h), q[2], q[3]] : q); K.push((nuBinRates(m, c, e, s2)[k0] - N0) / (N0 * h)); }
    return { r, K }; }
  // Fréchet derivatives of the mass and of C/MR² with respect to ln ρ in radial bins (exact: both are linear in ρ)
  function geoKernels(m, nb) { const g = massMoI(m), r = [], KM = [], KI = [], Rm = R * 1000;
    for (let b = 0; b < nb; b++) { const ra = R * b / nb, rb = R * (b + 1) / nb, rm = (ra + rb) / 2; r.push(rm); let dM = 0, dI = 0; const n = 20;
      for (let q = 0; q < n; q++) { const rr = (ra + (rb - ra) * (q + 0.5) / n) * 1000, d = prop(m, rr / 1000, 'rho') * 1000, dr = (rb - ra) * 1000 / n;
        dM += 4 * Math.PI * rr * rr * d * dr; dI += 8 / 3 * Math.PI * rr ** 4 * d * dr; }
      KM.push(dM / g.M); KI.push(dI / (g.M * Rm * Rm) - g.moi * dM / g.M); }   // δ(I/MR²) = δI/MR² − (I/MR²) δM/M
    return { r, KM, KI, g }; }
  // ---------------------------------------------------------------- geography
  function dist(a, b) { const p1 = a.lat * D2R, p2 = b.lat * D2R, dl = (b.lon - a.lon) * D2R;
    return Math.acos(Math.min(1, Math.max(-1, Math.sin(p1) * Math.sin(p2) + Math.cos(p1) * Math.cos(p2) * Math.cos(dl)))); }
  function destination(a, D, az) { const p1 = a.lat * D2R, l1 = a.lon * D2R, z = az * D2R;
    const p2 = Math.asin(Math.sin(p1) * Math.cos(D) + Math.cos(p1) * Math.sin(D) * Math.cos(z));
    const l2 = l1 + Math.atan2(Math.sin(z) * Math.sin(D) * Math.cos(p1), Math.cos(D) - Math.sin(p1) * Math.sin(p2));
    return { lat: p2 / D2R, lon: ((l2 / D2R) % 360 + 360) % 360 }; }

  // ---------------------------------------------------------------- random numbers (seeded)
  function rng(seed) { let s = seed >>> 0 || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; }
  const gauss = (r) => { let u = 0, v = 0; while (!u) u = r(); v = r(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };

  // hidden model: a random Mars around the reference, with its core density set so that the mass is right
  function hiddenModel(seed) { const r = rng(seed * 7919 + 13), m = refModel(), U = (a, b) => a + (b - a) * r();
    m.d1 = Math.round(U(24, 72)); m.d2 = Math.round(U(880, 1120)); m.rc = Math.round(U(1600, 1850)); m.hm = r() < 0.65 ? Math.round(U(90, 200)) : 0;
    for (const k of ['crust', 'umantle', 'lmantle']) { const f = U(0.95, 1.05), g = U(0.95, 1.05), h = U(0.97, 1.03), L = m.L[k];
      L.vp = L.vp.map(v => +(v * f).toFixed(2)); L.vs = L.vs.map(v => +(v * g).toFixed(2)); L.rho = L.rho.map(v => +(v * h).toFixed(3)); }
    m.L.core.vp = m.L.core.vp.map(v => +(v * U(0.92, 1.06)).toFixed(2)); m.L.core.zoa = +U(0.455, 0.482).toFixed(3); m.L.molten.zoa = +U(0.48, 0.495).toFixed(3);
    // solve the core density offset for the observed mass
    const f0 = massMoI(m).M, c = clone(m); c.L.core.rho = c.L.core.rho.map(v => v + 1); const f1 = massMoI(c).M, dx = (MASS_OBS - f0) / (f1 - f0);
    m.L.core.rho = m.L.core.rho.map(v => +(v + dx).toFixed(3));
    if (!check(m)) return refModel(); return m; }

  // ---------------------------------------------------------------- synthetic seismograms
  // biquad Butterworth sections, zero phase (forward + backward)
  function biquad(x, b, a) { const y = new Float64Array(x.length); let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
    for (let i = 0; i < x.length; i++) { const v = b[0] * x[i] + b[1] * x1 + b[2] * x2 - a[1] * y1 - a[2] * y2; x2 = x1; x1 = x[i]; y2 = y1; y1 = v; y[i] = v; } return y; }
  function coef(type, fc, fs) { const w = Math.tan(Math.PI * fc / fs), q = Math.SQRT1_2, n = 1 / (1 + w / q + w * w);
    if (type === 'lp') { const b0 = w * w * n; return [[b0, 2 * b0, b0], [1, 2 * (w * w - 1) * n, (1 - w / q + w * w) * n]]; }
    const b0 = n; return [[b0, -2 * b0, b0], [1, 2 * (w * w - 1) * n, (1 - w / q + w * w) * n]]; }
  function bandpass(x, f1, f2, fs) { let y = x; const run = (z, [b, a]) => { let u = biquad(z, b, a); u.reverse(); u = biquad(u, b, a); u.reverse(); return u; };
    if (f1 > 0) y = run(y, coef('hp', f1, fs)); if (f2 < fs / 2) y = run(y, coef('lp', f2, fs)); return y; }
  // ev: {D (rad), depth, mag, kind:'quake'|'impact', seed}; returns {t0, dt, z, h, arr}
  function seismogram(m, ev, band, opts = {}) { const dt = 0.05, fs = 1 / dt, arr = arrivals(m, ev.D, ev.depth);
    const tFirst = arr.length ? arr[0].t : 0, t0 = Math.max(0, tFirst - 120), tEnd = (arr.length ? arr[arr.length - 1].t : 600) + 500, n = Math.round((tEnd - t0) / dt);
    const z = new Float64Array(n), h = new Float64Array(n), r = rng(ev.seed || 1);
    const M0 = Math.pow(10, 1.5 * ev.mag), A0 = Math.sqrt(M0) / 3e3;
    for (const a of arr) { const isP = a.ph[0] === 'P' && a.ph !== 'PKP' ? true : a.ph === 'PKP';
      const rad = ev.kind === 'impact' ? (isP ? 1 : 0.35) : (isP ? 0.7 : 1.2);
      const refl = { P: 1, S: 1, PP: 0.55, SS: 0.55, PcP: 0.25, ScS: 0.45, PKP: 0.35, SKS: 0.4 }[a.ph];
      const Q = isP ? 900 : 400, tstar = a.t / Q, sig = 0.06 + 0.35 * tstar;   // attenuation: wider pulses far away
      const amp = A0 * a.amp * rad * refl, cz = isP ? 1 : 0.35, ch = isP ? 0.3 : 1, i0 = (a.t - t0) / dt;
      const w = Math.ceil(5 * sig / dt);
      for (let k = Math.max(0, Math.floor(i0 - w)); k < Math.min(n, Math.ceil(i0 + w)); k++) { const s = (k - i0) * dt / sig, g = -s * Math.exp(-0.5 * s * s);
        z[k] += amp * cz * g; h[k] += amp * ch * g; }
      // scattering coda (Mars rings for a long time): exponential decay, random phases
      const tau = isP ? 150 : 250, ca = 0.25 * amp;
      for (let k = Math.max(0, Math.round(i0)); k < n; k++) { const e = Math.exp(-(k - i0) * dt / tau); if (e < 0.01) break; const g1 = gauss(r), g2 = gauss(r);
        z[k] += ca * e * g1 * (isP ? 0.8 : 0.4); h[k] += ca * e * g2 * (isP ? 0.4 : 0.9); } }
    // smooth the coda a little, then noise: low-frequency wind-like part plus white part
    const sm = (x) => { const y = new Float64Array(x.length); let acc = 0; const L = 4; for (let i = 0; i < x.length; i++) { acc += x[i] - (i >= L ? x[i - L] : 0); y[i] = acc / L; } return y; };
    const zz = sm(z), hh = sm(h); const nl = opts.noise ?? 0.02; let lz = 0, lh = 0;
    for (let k = 0; k < n; k++) { lz = 0.995 * lz + gauss(r); lh = 0.995 * lh + gauss(r); zz[k] += nl * (0.05 * lz + 0.4 * gauss(r)); hh[k] += nl * 1.6 * (0.05 * lh + 0.4 * gauss(r)); }
    return { t0, dt, z: bandpass(zz, band[0], band[1], fs), h: bandpass(hh, band[0], band[1], fs), arr }; }

  // ---------------------------------------------------------------- neutrinos: three flavours, constant-density segments
  // Same physics as flexOPT.jl's Neurthino module (src/Neurthino/Matter.jl): H = U diag(0, Δm²21, Δm²31) U† / 2E + diag(A, 0, 0),
  // A = √2 G_F N_A ρ (Z/A), ν̄: U → U*, A → −A. Parameters: set_oscillation_parameters(:normal) of flexOPT.jl.
  const OSC = { th12: 0.589, th13: 0.150, th23: 0.756, dcp: 3.700, dm21: 7.537e-5, dm32: 2.511e-3 };
  const G_F = 8.961877245622253e-38, N_A = 6.022e23, HBARC_KM = 1.97327e-10 * 1e-3 * 1e0;   // ħc in eV·km = 1.97327e-10 eV·m... see below
  const EVKM = 1 / 1.97327e-10;          // 1 eV = 1/(ħc) per metre → per km: ×1000; we use metres then ×1000
  const KM = 1000 / 1.97327e-7;          // phase per (eV · km): L[km]·1000 m / (ħc = 1.97327e-7 eV·m)
  // complex 3×3 as Float64Array(18): [re, im] row-major
  const cm = () => new Float64Array(18);
  function cmul(A, B) { const C = cm(); for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) { let re = 0, im = 0;
    for (let k = 0; k < 3; k++) { const ar = A[2 * (3 * i + k)], ai = A[2 * (3 * i + k) + 1], br = B[2 * (3 * k + j)], bi = B[2 * (3 * k + j) + 1]; re += ar * br - ai * bi; im += ar * bi + ai * br; }
    C[2 * (3 * i + j)] = re; C[2 * (3 * i + j) + 1] = im; } return C; }
  function pmns(anti) { const { th12, th13, th23 } = OSC, d = anti ? -OSC.dcp : OSC.dcp, s12 = Math.sin(th12), c12 = Math.cos(th12), s13 = Math.sin(th13), c13 = Math.cos(th13), s23 = Math.sin(th23), c23 = Math.cos(th23);
    const er = Math.cos(d), ei = Math.sin(d), U = cm(), set = (i, j, re, im) => { U[2 * (3 * i + j)] = re; U[2 * (3 * i + j) + 1] = im; };
    set(0, 0, c12 * c13, 0); set(0, 1, s12 * c13, 0); set(0, 2, s13 * er, -s13 * ei);
    set(1, 0, -s12 * c23 - c12 * s23 * s13 * er, -c12 * s23 * s13 * ei); set(1, 1, c12 * c23 - s12 * s23 * s13 * er, -s12 * s23 * s13 * ei); set(1, 2, s23 * c13, 0);
    set(2, 0, s12 * s23 - c12 * c23 * s13 * er, -c12 * c23 * s13 * ei); set(2, 1, -c12 * s23 - s12 * c23 * s13 * er, -s12 * c23 * s13 * ei); set(2, 2, c23 * c13, 0);
    return U; }
  // vacuum Hamiltonian ×2E in eV² (Hermitian), cached per anti
  const HV = {};
  function hvac(anti) { if (HV[anti]) return HV[anti]; const U = pmns(anti), D = cm(); D[2 * 4] = OSC.dm21; D[2 * 8] = OSC.dm21 + OSC.dm32;
    const Ud = cm(); for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) { Ud[2 * (3 * i + j)] = U[2 * (3 * j + i)]; Ud[2 * (3 * i + j) + 1] = -U[2 * (3 * j + i) + 1]; }
    return (HV[anti] = cmul(cmul(U, D), Ud)); }
  // evolution over L km in constant matter: exp(−i H L), Cayley–Hamilton form (Ohlsson & Snellman 2000), H in eV
  function evolve(E, rhoYe, L, anti) { const H2 = hvac(anti), s = 1 / (2 * E * 1e9), H = cm();
    for (let q = 0; q < 18; q++) H[q] = H2[q] * s; H[0] += (anti ? -1 : 1) * Math.SQRT2 * G_F * N_A * rhoYe;
    const tr = (H[0] + H[8] + H[16]) / 3, T = cm(); for (let q = 0; q < 18; q++) T[q] = H[q] * KM * L; T[0] -= tr * KM * L; T[8] -= tr * KM * L; T[16] -= tr * KM * L;   // T traceless, dimensionless (×L)
    const T2 = cmul(T, T), c1 = -0.5 * (T2[0] + T2[8] + T2[16]);
    // det T (Hermitian: real)
    const g = (i, j) => [T[2 * (3 * i + j)], T[2 * (3 * i + j) + 1]], mul = (a, b) => [a[0] * b[0] - a[1] * b[1], a[0] * b[1] + a[1] * b[0]], sub = (a, b) => [a[0] - b[0], a[1] - b[1]], add = (a, b) => [a[0] + b[0], a[1] + b[1]];
    const det = add(add(mul(g(0, 0), sub(mul(g(1, 1), g(2, 2)), mul(g(1, 2), g(2, 1)))), mul([-1, 0], mul(g(0, 1), sub(mul(g(1, 0), g(2, 2)), mul(g(1, 2), g(2, 0)))))), mul(g(0, 2), sub(mul(g(1, 0), g(2, 1)), mul(g(1, 1), g(2, 0)))))[0];
    const c0 = -det, out = cm();
    if (-c1 < 1e-30) { for (let i = 0; i < 3; i++) out[2 * (4 * i)] = 1; return out; }
    const sq = 2 * Math.sqrt(-c1 / 3), arg = Math.min(1, Math.max(-1, (3 * c0 / (2 * c1)) * Math.sqrt(-3 / c1))), ac = Math.acos(arg) / 3;
    for (let a = 0; a < 3; a++) { const lam = sq * Math.cos(ac - 2 * Math.PI * a / 3), den = 3 * lam * lam + c1, er = Math.cos(lam) / den, ei = -Math.sin(lam) / den;
      for (let q = 0; q < 9; q++) { const re = (q % 4 === 0 ? lam * lam + c1 : 0) + lam * T[2 * q] + T2[2 * q], im = lam * T[2 * q + 1] + T2[2 * q + 1];
        out[2 * q] += er * re - ei * im; out[2 * q + 1] += er * im + ei * re; } }
    return out; }
  // path segments for a neutrino arriving at the detector (r = R) from direction cosz (< 0: from below): [[L, ρ·Z/A]] source → detector
  function segments(m, cosz, maxLen = 600) { if (cosz >= 0) return []; const Ltot = -2 * R * cosz, b = bounds(m), cuts = [0, Ltot];
    for (const k of LAYERS) { const rb = b[k][1]; if (rb <= 0) continue; const disc = R * R * cosz * cosz - R * R + rb * rb;
      if (disc > 0) { const s = Math.sqrt(disc); for (const x of [-R * cosz - s, -R * cosz + s]) if (x > 0 && x < Ltot) cuts.push(x); } }
    cuts.sort((a, c) => a - c); const seg = [];
    for (let q = 0; q < cuts.length - 1; q++) { const a = cuts[q], c = cuts[q + 1]; if (c - a < 1e-6) continue; const ns = Math.max(1, Math.ceil((c - a) / maxLen));
      for (let u = 0; u < ns; u++) { const x = a + (c - a) * (u + 0.5) / ns, r = Math.sqrt(R * R + x * x + 2 * R * x * cosz);
        seg.push([(c - a) / ns, prop(m, r, 'rho') * prop(m, r, 'zoa'), prop(m, r, 'rho'), r]); } }
    return seg.reverse(); }      // x measured from the detector, so reverse to go source → detector
  // probabilities P[α][β] (α initial, β final) for one energy (GeV) and direction
  function probs(m, E, cosz, anti, seg) { seg = seg || segments(m, cosz); let S = cm(); S[0] = S[8] = S[16] = 1;
    for (const [L, ry] of seg) S = cmul(evolve(E, ry, L, anti), S);
    const P = [[0, 0, 0], [0, 0, 0], [0, 0, 0]]; for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) { const re = S[2 * (3 * b + a)], im = S[2 * (3 * b + a) + 1]; P[a][b] = re * re + im * im; }
    return P; }
  // detector: perfect (fictional) — tells νe-like from νμ-like, measures energy and direction exactly, sees ν and ν̄ together.
  // flux: Earth-like atmospheric shape (simplified, fictional on Mars): Φμ = 2 Φe ∝ E^−3.7, ν̄ = 0.8 ν; σ ∝ E (ν̄: ½).
  const NU = { cz: 10, eb: [1, 1.6, 2.5, 4, 6.3, 10, 16, 25, 40], sub: 6 };
  // energy ranges: oscillations (as Goos, Fuji et al. 2026 for the Earth: 1–40 GeV), wider, and absorption (TeV–PeV)
  const NU_RANGES = { osc: [1, 1.6, 2.5, 4, 6.3, 10, 16, 25, 40], wide: [1, 1.6, 2.5, 4, 6.3, 10, 16, 25, 40, 100, 250, 1000], abs: [1e3, 3e3, 1e4, 3e4, 1e5, 3e5, 1e6] };
  // ν–nucleon charged-current cross-section (cm²): ≈ 0.68e-38 E/GeV at low energy, bending to ∝ E^0.363 above ~10⁴ GeV (Gandhi et al. 1998 form)
  const sigmaCC = (E) => 0.68e-38 * E * Math.pow(1 + E / 3.8e4, -0.637);
  // MSW resonance energy (GeV) for the 1–3 mixing at electron-density proxy ρ·Z/A (g/cm³)
  const eRes = (rhoYe) => OSC.dm32 * Math.cos(2 * OSC.th13) / (2 * Math.SQRT2 * G_F * N_A * rhoYe) / 1e9;
  function nuExpected(m, exposure) { const nc = NU.cz, ne = NU.eb.length - 1, mu = new Float64Array(nc * ne), el = new Float64Array(nc * ne), mu0 = new Float64Array(nc * ne), el0 = new Float64Array(nc * ne);
    for (let c = 0; c < nc; c++) { const cz = -1 + (c + 0.5) / nc, seg = segments(m, cz);
      for (let e = 0; e < ne; e++) { const e1 = NU.eb[e], e2 = NU.eb[e + 1]; let sm = 0, se = 0, sm0 = 0, se0 = 0;
        const X = seg.reduce((a, q) => a + q[0] * 1e5 * q[2], 0);   // column density along the path (g/cm²)
        for (let s = 0; s < NU.sub; s++) { const E = e1 * Math.pow(e2 / e1, (s + 0.5) / NU.sub), w = Math.pow(E, -3.7) * sigmaCC(E) * E * Math.log(e2 / e1) / NU.sub;   // flux × σ × dE (dE = E dlnE)
          const surv = Math.exp(-sigmaCC(E) * N_A * X);   // absorption (CC only; no regeneration): negligible below ~1 TeV
          for (const anti of [false, true]) { const f = anti ? 0.8 * 0.5 : 1, P = E > 300 ? [[1, 0, 0], [0, 1, 0], [0, 0, 1]] : probs(m, E, cz, anti, seg), fe = 1, fm = 2;
            sm += w * f * surv * (fe * P[0][1] + fm * P[1][1]); se += w * f * surv * (fe * P[0][0] + fm * P[1][0]); sm0 += w * f * fm; se0 += w * f * fe; } }
        mu[c * ne + e] = sm; el[c * ne + e] = se; mu0[c * ne + e] = sm0; el0[c * ne + e] = se0; } }
    let tot = 0; for (let q = 0; q < mu0.length; q++) tot += mu0[q] + el0[q]; const k = exposure / tot;
    for (const a of [mu, el, mu0, el0]) for (let q = 0; q < a.length; q++) a[q] *= k;
    return { mu, el, mu0, el0, nc, ne }; }
  function poisson(lam, r) { if (lam < 30) { const L = Math.exp(-lam); let k = 0, p = 1; do { k++; p *= r(); } while (p > L); return k - 1; }
    return Math.max(0, Math.round(lam + Math.sqrt(lam) * gauss(r))); }

  root.MarsCore = { R, MASS_OBS, MASS_SIG, MOI_OBS, MOI_SIG, INSIGHT, LAYERS, PHASES, NU, OSC, refModel, startModel, hiddenModel, clone, bounds, check, prop, layerAt, fluidTop,
    massMoI, shells, arrivals, rayPath, phaseTable, seismogram, bandpass, dist, destination, rng, gauss, segments, probs, nuExpected, poisson, NU_RANGES, sigmaCC, eRes, shellTimes, nuBinRates, nuKernel, geoKernels };
})(typeof window !== 'undefined' ? window : globalThis);
if (typeof module !== 'undefined') module.exports = globalThis.MarsCore;
