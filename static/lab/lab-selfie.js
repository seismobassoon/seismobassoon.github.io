// flexOPT Lab — task 8: SeLFiE v2. Does a deep object exist? Square or round? Sharp or smooth edge? Is the deep discontinuity
// sharp or smooth? Which attributes of the data answer, when the mean velocity, the source and the origin time are unknown? Claude-authored.
// Uses window.SelfieCore (lab-selfie-core.js), window.SELFIE_DATA (lab-selfie-data.js) and window.LabUI from lab-ui.js.
(function () {
  'use strict';
  const C = window.SelfieCore, $ = (s, r = document) => r.querySelector(s);
  const U = () => window.LabUI, T = (a, b) => U().T(a, b), Tt = (a, b) => U().Tt(a, b);
  const tick = () => new Promise(r => setTimeout(r, 0));
  const QN = { exists: ['Un objet profond existe-t-il ?', 'Does a deep object exist?'], shape: ['L\'objet est-il carré ou rond ?', 'Is the object square or round?'],
    edge: ['Le bord de l\'objet est-il brutal ou lisse ?', 'Is the edge of the object sharp or smooth?'], disc: ['La discontinuité profonde est-elle brutale ou lisse ?', 'Is the deep discontinuity sharp or smooth?'],
    v0: ['Vitesse moyenne (une valeur, pour comparer)', 'Mean velocity (a value, for comparison)'] };
  const CLS = { exists: [['non', 'no'], ['oui', 'yes']], shape: [['rond', 'round'], ['carré', 'square']], edge: [['brutal', 'sharp'], ['lisse', 'smooth']], disc: [['brutale', 'sharp'], ['lisse', 'smooth']] };
  const FAMN = { base: ['apprentissage', 'training'], plume: ['panache posé sur la discontinuité', 'plume resting on the discontinuity'], two: ['deux petits objets', 'two small objects'], shallow: ['forte hétérogénéité superficielle', 'strong shallow heterogeneity'] };
  const AN = { dt1: ['temps de 1ʳᵉ arrivée (relatif)', 'first-arrival time (relative)'], amp: ['amplitude (rapport)', 'amplitude (ratio)'], late: ['énergie tardive / précoce', 'late / early energy'],
    zc: ['zigzags (passages par zéro)', 'zigzags (zero crossings)'], kurt: ['kurtosis', 'kurtosis'], skew: ['asymétrie (skewness)', 'skewness'], fc: ['fréquence moyenne (rapport)', 'mean frequency (ratio)'],
    deriv: ['énergie de la dérivée', 'energy of the derivative'], integ: ['énergie de l\'intégrale', 'energy of the integral'], coda: ['durée de la coda', 'coda duration'], tmax: ['temps de l\'arrivée tardive la plus forte', 'time of the strongest late arrival'] };
  const AC = { dt1: '#ff5c8a', amp: '#2b8cbe', late: '#1a8f5a', zc: '#e8833a', kurt: '#6a5acd', skew: '#8d6e00', fc: '#00838f', deriv: '#c2185b', integ: '#5d8a1a', coda: '#7b5e3b', tmax: '#3f6fd8' };
  const CLASSIC = ['dt1', 'amp', 'late'];
  const S = { data: {}, band: 'low', q: 'exists', at: Object.fromEntries(C.ATYPES.map(t => [t, true])), form: 'trace', nTrain: 400, learner: 'linear', unseen: 'plume', sel: null, res: null,
    kfeat: { t: 'coda', s: 0, q: 6 }, K: null, busy: false };
  const rows = () => S.data[S.band] || (S.data[S.band] = C.unpackDataset(window.SELFIE_DATA[S.band]));

  // ---------------------------------------------------------------- colours, canvases
  const INK = () => getComputedStyle(document.body).color, PANEL = () => { const e = $('.sel-v .plot'); return e ? getComputedStyle(e).backgroundColor : '#f3f6fa'; },
    LINE = () => { const e = $('.sel-v .plot'); return e ? getComputedStyle(e).borderTopColor : '#d5dde8'; }, MUTE = () => { const e = $('.ctl p.hint'); return e ? getComputedStyle(e).color : '#5a6678'; };
  function sizeCanvas(cv, h) { const w = Math.max(200, cv.parentElement.clientWidth), d = window.devicePixelRatio || 1; cv.width = Math.round(w * d); cv.height = Math.round(h * d); cv.style.height = h + 'px'; const c = cv.getContext('2d'); c.setTransform(d, 0, 0, d, 0, 0); return [c, w, h]; }
  const SEQ = [[13, 8, 135], [126, 3, 168], [204, 71, 120], [248, 149, 64], [240, 249, 33]];
  const seq = (t) => { t = Math.min(1, Math.max(0, t)) * (SEQ.length - 1); const i = Math.min(SEQ.length - 2, Math.floor(t)), f = t - i; return SEQ[i].map((a, k) => Math.round(a + f * (SEQ[i + 1][k] - a))); };
  const div = (t) => { t = Math.max(-1, Math.min(1, t)); return t < 0 ? [255 + t * (255 - 43), 255 + t * (255 - 140), 255 + t * (255 - 190)] : [255, 255 - t * (255 - 200), 255 - t * (255 - 92)]; };
  function img(c, x0, y0, w, h, f) { const N = C.NX, M = C.NZ, im = c.createImageData(N, M); for (let j = 0; j < M; j++) for (let i = 0; i < N; i++) { const col = f(i, j), q = (j * N + i) * 4; im.data[q] = col[0]; im.data[q + 1] = col[1]; im.data[q + 2] = col[2]; im.data[q + 3] = 255; }
    const t = document.createElement('canvas'); t.width = N; t.height = M; t.getContext('2d').putImageData(im, 0, 0); c.imageSmoothingEnabled = false; c.drawImage(t, x0, y0, w, h); c.imageSmoothingEnabled = true; }
  function marks(c, x0, y0, w, h, shot, recs) { const sx = w / C.NX, sz = h / C.NZ; c.font = `${Math.max(9, sx * 3)}px sans-serif`;
    C.SHOTS.forEach(([i, j], q) => { if (shot != null && shot !== q) return; c.fillStyle = '#ff2d7a'; c.fillText('★', x0 + (i + 0.5) * sx - 5, y0 + (j + 1) * sz); });
    C.RECS.forEach(([i, j], q) => { if (recs && !recs.includes(q)) return; c.fillStyle = '#8fd3ff'; c.beginPath(); c.moveTo(x0 + (i + 0.5) * sx, y0 + (j + 0.2) * sz); c.lineTo(x0 + (i + 0.5) * sx - 3, y0 + (j + 1.2) * sz); c.lineTo(x0 + (i + 0.5) * sx + 3, y0 + (j + 1.2) * sz); c.fill(); }); }
  const velCache = {}; const vel = (fam, seed) => velCache[fam + seed] || (velCache[fam + seed] = C.velOf(C.draw(fam, seed)));
  const vimg = (v) => (i, j) => seq((v[i + j * C.NX] - 0.6) / 1.2);

  // ---------------------------------------------------------------- gallery and one gather
  function galleryItems() { const R = rows(), pickB = (f) => R.find(r => r.fam === 'base' && f(r.y)), out = [];
    out.push([Tt('sans objet', 'no object'), pickB(y => !y.exists)], [Tt('rond, bord brutal', 'round, sharp edge'), pickB(y => y.exists && !y.shape && !y.edge)],
      [Tt('carré, bord lisse', 'square, smooth edge'), pickB(y => y.exists && y.shape && y.edge)], [Tt('discontinuité lisse', 'smooth discontinuity'), pickB(y => y.disc && !y.exists)]);
    for (const f of C.FAMS.unseen) out.push([Tt(...FAMN[f]), R.find(r => r.fam === f)]); return out.filter(x => x[1]); }
  function drawGallery() { const cv = $('#sG'); if (!cv) return; const items = galleryItems(), W0 = Math.max(200, cv.parentElement.clientWidth), col = W0 < 600 ? 3 : items.length, tw = (W0 - 20) / col - 8, th = tw * C.NZ / C.NX;
    const nrow = Math.ceil(items.length / col), [c, W, H] = sizeCanvas(cv, Math.round(nrow * (th + 34) + 20)); c.fillStyle = PANEL(); c.fillRect(0, 0, W, H); cv._hits = [];
    items.forEach(([lab, r], k) => { const a = k % col, b = Math.floor(k / col), x0 = 10 + a * (tw + 8), y0 = 8 + b * (th + 34), unseen = r.fam !== 'base';
      c.fillStyle = unseen ? '#c2185b' : INK(); c.font = '600 11px Hanken Grotesk, sans-serif'; c.fillText(lab, x0, y0 + 10, tw); c.fillStyle = MUTE(); c.font = '10px Hanken Grotesk, sans-serif'; c.fillText(unseen ? Tt('jamais vue', 'never seen') : Tt('apprentissage', 'training'), x0, y0 + 22);
      img(c, x0, y0 + 26, tw, th, vimg(vel(r.fam, r.seed))); if (S.sel && S.sel.seed === r.seed && S.sel.fam === r.fam) { c.strokeStyle = '#ffd54a'; c.lineWidth = 3; c.strokeRect(x0 - 1, y0 + 25, tw + 2, th + 2); } cv._hits.push([x0, y0 + 26, tw, th, r]); });
    c.fillStyle = MUTE(); c.font = '10px Hanken Grotesk, sans-serif'; c.fillText(Tt('vitesse 0,6 → 1,8 · vitesse moyenne, source et temps origine différents pour chaque modèle · cliquer pour voir les données', 'velocity 0.6 → 1.8 · mean velocity, source and origin time differ for each model · click to see the data'), 10, H - 5, W - 20);
    cv.onclick = (ev) => { const R = cv.getBoundingClientRect(), x = ev.clientX - R.left, y = ev.clientY - R.top; for (const [x0, y0, w, h, r] of cv._hits) if (x >= x0 && x <= x0 + w && y >= y0 && y <= y0 + h) { S.sel = r; drawGallery(); drawGather(); return; } }; }
  function drawGather() { const cv = $('#sW'); if (!cv) return; const [c, W, H] = sizeCanvas(cv, 260); c.fillStyle = PANEL(); c.fillRect(0, 0, W, H); const r = S.sel; if (!r) return;
    C.setBand(S.band); const p = C.draw(r.fam, r.seed), f = C.forward(p, false), v = vel(r.fam, r.seed), mw = Math.min(150, W * 0.3), mh = mw * C.NZ / C.NX;
    img(c, 8, 26, mw, mh, vimg(v)); marks(c, 8, 26, mw, mh); c.fillStyle = INK(); c.font = '12px Hanken Grotesk, sans-serif'; c.fillText(Tt(...FAMN[r.fam]), 8, 16);
    c.fillStyle = MUTE(); c.font = '11px Hanken Grotesk, sans-serif'; const y = r.y;
    [`${Tt('objet', 'object')} : ${y.exists ? Tt('oui', 'yes') : Tt('non', 'no')}`, y.exists && r.fam !== 'plume' ? `${Tt('forme', 'shape')} : ${y.shape ? Tt('carré', 'square') : Tt('rond', 'round')}` : '', y.exists ? `${Tt('bord', 'edge')} : ${y.edge ? Tt('lisse', 'smooth') : Tt('brutal', 'sharp')}` : '',
      `${Tt('discontinuité', 'discontinuity')} : ${y.disc ? Tt('lisse', 'smooth') : Tt('brutale', 'sharp')}`, `v0 = ${y.v0.toFixed(2)}`].filter(Boolean).forEach((s, k) => c.fillText(s, 8, 26 + mh + 15 + k * 14));
    const pw = (W - mw - 26) / 2; f.fw.forEach((fw, s) => { const x0 = mw + 18 + s * pw, top = 22, h = H - 40, n = fw.traces[0].length; c.fillStyle = INK(); c.font = '12px Hanken Grotesk, sans-serif'; c.fillText(`★ ${s + 1}`, x0, 14);
      fw.traces.forEach((tr, q) => { let mx = 1e-30; for (const a of tr) mx = Math.max(mx, Math.abs(a)); const xc = x0 + (q + 0.5) * (pw - 6) / 8, sc = 0.45 * (pw - 6) / 8 / mx, k1 = C.pick(tr);
        c.strokeStyle = INK(); c.lineWidth = 0.7; c.beginPath(); for (let k = 0; k < n; k++) c[k ? 'lineTo' : 'moveTo'](xc + tr[k] * sc, top + k / n * h); c.stroke();
        c.strokeStyle = AC.dt1; c.lineWidth = 2; c.beginPath(); c.moveTo(xc - 5, top + k1 / n * h); c.lineTo(xc + 5, top + k1 / n * h); c.stroke(); });
      c.fillStyle = MUTE(); c.font = '11px Hanken Grotesk, sans-serif'; c.fillText(Tt('temps ↓ (chaque trace normalisée)', 'time ↓ (each trace normalised)'), x0, H - 5, pw - 8); }); }

  // ---------------------------------------------------------------- attributes used: per trace, averaged over the receivers, or both
  function agg(x) { const out = []; C.ATYPES.forEach((t, a) => { const v = (s, q) => x[a * 16 + s * 8 + q]; let m1 = 0, m2 = 0;
    for (let q = 0; q < 8; q++) { m1 += v(0, q) / 8; m2 += v(1, q) / 8; }
    out.push((m1 + m2) / 2, (v(0, 7) + v(1, 0)) / 2 - (v(0, C.NEAR[0]) + v(1, C.NEAR[1])) / 2, m1 - m2); }); return out; }
  function columns() { const cols = [];
    if (S.form !== 'agg') C.FEAT_NAMES.forEach((f, k) => { if (S.at[f.t]) cols.push({ t: f.t, kind: 'trace', k, s: f.s, q: f.q }); });
    if (S.form !== 'trace') C.ATYPES.forEach((t, a) => { if (S.at[t]) for (let g = 0; g < 3; g++) cols.push({ t, kind: 'agg', a: a * 3 + g, g }); });
    return cols; }
  async function run() { const cols = columns(); if (!cols.length) return U().setStatus(Tt('choisissez au moins un type d\'attribut', 'choose at least one attribute type'));
    U().setStatus(Tt('apprentissage…', 'training…')); await tick();
    const q = S.q, cls = C.QUESTIONS[q] === 'class', R = rows(), ok = (r) => C.DEFINED[r.fam].includes(q) && (!(q === 'shape' || q === 'edge') || r.y.exists === 1);
    const vec = (r) => { const g = S.form !== 'trace' ? (r.g || (r.g = agg(r.x))) : null; return cols.map(c => c.kind === 'trace' ? r.x[c.k] : g[c.a]); };
    const rr = C.rng(11), base = R.filter(r => r.fam === 'base' && ok(r)).map(r => ({ r, u: rr() }));
    const Vr = base.filter(z => z.u >= 0.8).map(z => z.r), Ar = base.filter(z => z.u < 0.8).map(z => z.r).slice(0, S.nTrain), Ur = R.filter(r => r.fam === S.unseen && ok(r));
    const sc = C.scaler(Ar.map(vec)), XA = Ar.map(r => sc(vec(r))), XV = Vr.map(r => sc(vec(r))), XU = Ur.map(r => sc(vec(r)));
    const yA = Ar.map(r => r.y[q]), yV = Vr.map(r => r.y[q]), yU = Ur.map(r => r.y[q]);
    const model = S.learner === 'forest' ? C.fitForest(XA, yA, cls) : C.fitLinear(XA, yA, cls, Math.max(3, cols.length / 15)); await tick();
    U().setStatus(Tt('importance par permutation…', 'permutation importance…')); await tick();
    const pi = C.permImportance(model, XV, yV, cls, 5, 1);
    const dV = XV.map(x => C.knnDist(XA, x)).sort((a, b) => a - b), thr = dV[Math.floor(0.95 * (dV.length - 1))];
    const pV = XV.map(model.predict), pU = XU.map(model.predict), flag = XU.map(x => C.knnDist(XA, x) > thr), conf = pU.map((_, i) => i).filter(i => !flag[i]);
    const score = (p, y) => cls ? C.acc(p, y) : C.rmse(p, y), mean = yA.reduce((a, b) => a + b, 0) / Math.max(1, yA.length);
    const chance = cls ? Math.max(mean, 1 - mean) : Math.sqrt(yV.reduce((s, v) => s + (v - mean) ** 2, 0) / Math.max(1, yV.length));
    S.res = { q, cls, cols, yV, pV, yU, pU, flag, imp: pi.imp, nA: Ar.length, nV: Vr.length, sV: score(pV, yV), sU: Ur.length ? score(pU, yU) : NaN, sUc: conf.length ? score(conf.map(i => pU[i]), conf.map(i => yU[i])) : NaN, chance, band: S.band, unseen: S.unseen };
    U().setStatus(Tt('fait', 'done')); drawResult(); drawImp(); drawShare(); showOut(); }

  // ---------------------------------------------------------------- results: probabilities (yes / no questions) or predicted vs true (value)
  function drawResult() { const cv = $('#sS'); if (!cv) return; const [c, W, H] = sizeCanvas(cv, 300); c.fillStyle = PANEL(); c.fillRect(0, 0, W, H); const R = S.res;
    if (!R) { c.fillStyle = MUTE(); c.font = '12px Hanken Grotesk, sans-serif'; c.fillText(Tt('choisissez une question et lancez l\'apprentissage', 'choose a question and run the training'), 16, 28, W - 30); return; }
    c.fillStyle = INK(); c.font = '12px Hanken Grotesk, sans-serif'; c.fillText(Tt(...QN[R.q]), 12, 16, W - 24);
    if (!R.cls) { const all = [...R.yV, ...R.pV, ...R.yU, ...R.pU]; const lo = Math.min(...all), hi = Math.max(...all), L = 44, B = 30, Tp = 26, X = v => L + (v - lo) / (hi - lo) * (W - L - 10), Y = v => H - B - (v - lo) / (hi - lo) * (H - B - Tp);
      c.strokeStyle = LINE(); c.strokeRect(L, Tp, W - L - 10, H - B - Tp); c.beginPath(); c.moveTo(X(lo), Y(lo)); c.lineTo(X(hi), Y(hi)); c.stroke();
      R.yV.forEach((y, i) => { c.fillStyle = 'rgba(43,140,190,.75)'; c.beginPath(); c.arc(X(y), Y(R.pV[i]), 3, 0, 7); c.fill(); });
      R.yU.forEach((y, i) => { c.fillStyle = R.flag[i] ? '#aaa' : 'rgba(232,131,58,.9)'; c.fillRect(X(y) - 3, Y(R.pU[i]) - 3, 6, 6); });
      c.fillStyle = MUTE(); c.font = '11px Hanken Grotesk, sans-serif'; c.fillText(Tt('vrai', 'true') + ' → · ' + Tt('prédit', 'predicted') + ' ↑', L, H - 8); return; }
    const L = Math.min(130, W * 0.3), Rr = 14, X = p => L + p * (W - L - Rr), lanes = [[Tt('validation', 'validation'), R.yV, R.pV, null], [Tt('jamais vue', 'never seen'), R.yU, R.pU, R.flag]], rowH = (H - 60) / 4;
    c.strokeStyle = LINE(); c.beginPath(); c.moveTo(X(0.5), 26); c.lineTo(X(0.5), H - 30); c.stroke();
    lanes.forEach(([lab, y, p, fl], a) => [0, 1].forEach(cl => { const yc = 34 + (a * 2 + cl) * rowH + rowH / 2, r0 = C.rng(a * 7 + cl + 1);
      c.fillStyle = MUTE(); c.font = '11px Hanken Grotesk, sans-serif'; c.fillText(`${lab} · ${Tt(...CLS[R.q][cl])}`, 8, yc + 4, L - 12);
      y.forEach((yy, i) => { if (yy !== cl) return; const jit = (r0() - 0.5) * rowH * 0.7, right = (p[i] >= 0.5 ? 1 : 0) === cl; c.fillStyle = fl && fl[i] ? '#aaa' : right ? (a ? 'rgba(232,131,58,.85)' : 'rgba(43,140,190,.8)') : '#d33';
        c.beginPath(); c.arc(X(p[i]), yc + jit, 3, 0, 7); c.fill(); }); }));
    c.fillStyle = MUTE(); c.font = '11px Hanken Grotesk, sans-serif'; c.fillText(`${Tt('probabilité prédite de', 'predicted probability of')} « ${Tt(...CLS[R.q][1])} » : 0 → 1 · ${Tt('rouge : erreur · gris : « ne sait pas »', 'red: wrong · grey: « don\'t know »')}`, 8, H - 10, W - 16); }
  // importance: one row per attribute type; bar = summed importance; cells = per trace (16) and averaged (3)
  function drawImp() { const cv = $('#sI'); if (!cv) return; const types = C.ATYPES.filter(t => S.at[t]), [c, W, H] = sizeCanvas(cv, Math.max(150, 30 + types.length * 22)); c.fillStyle = PANEL(); c.fillRect(0, 0, W, H); const R = S.res; if (!R) return;
    const byT = {}, cell = {}; R.cols.forEach((col, i) => { const v = Math.max(0, R.imp[i]); byT[col.t] = (byT[col.t] || 0) + v; cell[col.kind === 'trace' ? `${col.t}|${col.s}|${col.q}` : `${col.t}|a${col.g}`] = v; });
    const mx = Math.max(1e-12, ...Object.values(byT)), mc = Math.max(1e-12, ...Object.values(cell)), Lb = Math.min(190, W * 0.36), bw = Math.min(110, W * 0.2), cw = (W - Lb - bw - 24) / 20;
    c.fillStyle = INK(); c.font = '12px Hanken Grotesk, sans-serif'; c.fillText(Tt('Importance par permutation', 'Permutation importance'), 8, 14);
    c.fillStyle = MUTE(); c.font = '10px Hanken Grotesk, sans-serif'; c.fillText('★1 ▲1→8', Lb + bw + 12, 14); c.fillText('★2', Lb + bw + 12 + 8.5 * cw, 14); c.fillText(Tt('moy.', 'avg'), Lb + bw + 12 + 17 * cw, 14);
    types.forEach((t, a) => { const y = 22 + a * 22; c.fillStyle = AC[t]; c.font = '11px Hanken Grotesk, sans-serif'; c.fillText(Tt(...AN[t]), 8, y + 13, Lb - 12);
      c.fillRect(Lb, y + 3, (byT[t] || 0) / mx * bw, 13);
      for (let s = 0; s < 2; s++) for (let q = 0; q < 8; q++) { const v = cell[`${t}|${s}|${q}`]; if (v === undefined) continue; c.fillStyle = `rgb(${seq(v / mc)})`; c.fillRect(Lb + bw + 12 + (s * 8.5 + q) * cw, y + 2, cw - 1, 16); }
      for (let g = 0; g < 3; g++) { const v = cell[`${t}|a${g}`]; if (v === undefined) continue; c.fillStyle = `rgb(${seq(v / mc)})`; c.fillRect(Lb + bw + 12 + (17 + g) * cw, y + 2, cw - 1, 16); } }); }

  // ---------------------------------------------------------------- kernels
  async function computeKernel() { const f = S.kfeat, k = C.FEAT_NAMES.findIndex(z => z.t === f.t && z.s === +f.s && z.q === +f.q); C.setBand(S.band);
    U().setStatus(Tt('noyau (une directe, une adjointe)…', 'kernel (one forward, one adjoint)…')); await tick(); S.K = { k, band: S.band, ...C.featureKernel(C.refParams(), k) }; U().setStatus(Tt('fait', 'done')); drawKernel(); }
  function drawKernel() { const cv = $('#sK'); if (!cv) return; const [c, W, H] = sizeCanvas(cv, 280); c.fillStyle = PANEL(); c.fillRect(0, 0, W, H);
    if (!S.K) { c.fillStyle = MUTE(); c.font = '12px Hanken Grotesk, sans-serif'; c.fillText(Tt('choisissez un attribut et calculez son noyau', 'choose an attribute and compute its kernel'), 16, 28, W - 30); return; }
    const f = C.FEAT_NAMES[S.K.k], K = S.K.K; let am = 1e-300; for (const v of K) am = Math.max(am, Math.abs(v)); const hh = Math.min(H - 54, (W - 20) * C.NZ / C.NX), ww = hh * C.NX / C.NZ;
    img(c, 10, 26, ww, hh, (i, j) => div(K[i + j * C.NX] / am / 0.5)); const ref = C.velOf(C.refParams());
    c.fillStyle = 'rgba(0,0,0,.45)'; for (let j = 1; j < C.NZ; j++) for (let i = 1; i < C.NX; i++) { const a = ref[i + j * C.NX], b = ref[i - 1 + j * C.NX], d = ref[i + (j - 1) * C.NX]; if (Math.abs(a - b) > 0.08 || Math.abs(a - d) > 0.08) c.fillRect(10 + (i + 0.4) * ww / C.NX, 26 + (j + 0.4) * hh / C.NZ, 1.5, 1.5); }
    marks(c, 10, 26, ww, hh, f.s, [f.q, C.NEAR[f.s]]);
    const reg = C.REGION[S.q]; if (reg) { c.strokeStyle = '#ffd54a'; c.setLineDash([5, 4]); c.lineWidth = 2; c.strokeRect(10, 26 + reg[0] * hh / C.NZ, ww, (reg[1] - reg[0]) * hh / C.NZ); c.setLineDash([]); }
    c.fillStyle = INK(); c.font = '12px Hanken Grotesk, sans-serif'; c.fillText(`∂(${Tt(...AN[f.t])})/∂c · ★${f.s + 1} ▲${f.q + 1} · ${S.K.band === 'high' ? Tt('haute fréquence', 'high frequency') : Tt('basse fréquence', 'low frequency')}`, 10, 16, W - 20);
    c.fillStyle = MUTE(); c.font = '11px Hanken Grotesk, sans-serif';
    c.fillText(S.K.zero ? Tt('attribut non dérivable : son noyau est nul presque partout — il peut pourtant être utile', 'attribute not differentiable: its kernel is zero almost everywhere — yet it can be useful') : reg ? `${Tt('part du noyau dans la région cible', 'kernel share in the target region')} : ${(C.regionShare(K, S.q) * 100).toFixed(0)} %` : '', 10, 26 + hh + 16, W - 20); }
  function drawShare() { const cv = $('#sR'); if (!cv) return; const [c, W, H] = sizeCanvas(cv, 280); c.fillStyle = PANEL(); c.fillRect(0, 0, W, H); const R = S.res, D = window.SELFIE_DATA[S.band];
    const key = { exists: 'obj', shape: 'obj', edge: 'obj', disc: 'disc' }[R ? R.q : S.q];
    if (!R || !key) { c.fillStyle = MUTE(); c.font = '12px Hanken Grotesk, sans-serif'; c.fillText(R ? Tt('pas de région cible pour cette question', 'no target region for this question') : '', 16, 28, W - 30); return; }
    const pts = R.cols.map((col, i) => col.kind === 'trace' ? [D.share[key][col.k], Math.max(0, R.imp[i]), col.t] : null).filter(Boolean);
    if (!pts.length) { c.fillStyle = MUTE(); c.font = '12px Hanken Grotesk, sans-serif'; c.fillText(Tt('attributs moyennés seulement : pas de noyau par trace', 'averaged attributes only: no kernel per trace'), 16, 28, W - 30); return; }
    const mx = Math.max(1e-12, ...pts.map(p => p[1])), L = 44, B = 30, Tp = 22, X = v => L + v * (W - L - 10), Y = v => H - B - v / mx * (H - B - Tp);
    c.strokeStyle = LINE(); c.strokeRect(L, Tp, W - L - 10, H - B - Tp); c.fillStyle = MUTE(); c.font = '10px Hanken Grotesk, sans-serif'; for (let k = 0; k <= 4; k++) c.fillText(`${k * 25} %`, X(k / 4) - 8, H - B + 12);
    c.fillText(Tt('part du noyau dans la région cible (modèle de référence)', 'kernel share in the target region (reference model)'), L, H - 6, W - L - 10);
    for (const [s, v, t] of pts) { c.fillStyle = AC[t]; c.beginPath(); c.arc(X(s), Y(v), 3, 0, 7); c.fill(); }
    c.fillStyle = INK(); c.font = '12px Hanken Grotesk, sans-serif'; c.fillText(`${Tt('importance ↑', 'importance ↑')} · ρ (Spearman) = ${C.spearman(pts.map(p => p[1]), pts.map(p => p[0])).toFixed(2)}`, L, 15, W - L - 10); }

  function fmt(R, v) { return isNaN(v) ? '—' : R.cls ? `${Math.round(100 * v)} %` : v.toPrecision(3); }
  function showOut() { const R = S.res; if (!R) return U().setOut('');
    U().setOut(`<table><tr><th>${T(...QN[R.q])}</th><th>${R.cls ? T('réussite', 'accuracy') : T('erreur (RMS)', 'error (RMS)')}</th><th></th></tr>
      <tr><td>${R.cls ? T('au hasard (classe majoritaire)', 'by chance (majority class)') : T('écart-type (rien appris)', 'standard deviation (nothing learned)')}</td><td>${fmt(R, R.chance)}</td><td>${R.band === 'high' ? T('haute fréquence', 'high frequency') : T('basse fréquence', 'low frequency')}</td></tr>
      <tr><td>${T('validation', 'validation')}</td><td><b>${fmt(R, R.sV)}</b></td><td>${R.nA} ${T('modèles appris', 'training models')}, ${R.nV} ${T('en validation', 'for validation')}, ${R.cols.length} ${T('attributs', 'attributes')}</td></tr>
      <tr><td>${T(...FAMN[R.unseen])} : ${T('tous', 'all')}</td><td>${fmt(R, R.sU)}</td><td>${R.yU.length} ${T('modèles', 'models')}</td></tr>
      <tr><td>${T(...FAMN[R.unseen])} : ${T('sans les « ne sait pas »', 'without the « don\'t know »')}</td><td>${fmt(R, R.sUc)}</td><td>${R.flag.filter(Boolean).length} ${T('« ne sait pas »', '« don\'t know »')}</td></tr></table>
      <p class="hint">${T('« Ne sait pas » : les attributs du modèle sont plus loin de ceux des modèles appris (5 plus proches voisins, variables centrées réduites) que 95 % des modèles de validation. Ce drapeau ne voit que ce que les attributs montrent : une famille nouvelle peut lui échapper.', '« Don\'t know »: the attributes of the model are farther from those of the training models (5 nearest neighbours, standardised variables) than 95 % of the validation models. The flag only sees what the attributes show: a new family can slip past it.')}</p>`); }

  // ---------------------------------------------------------------- controls, view, sheet
  function ctl() { const R = rows(), nmax = Math.max(20, Math.round(0.8 * R.filter(r => r.fam === 'base').length)); S.nTrain = Math.min(S.nTrain, nmax);
    return `<h2>${T('SeLFiE : quels attributs regarder ?', 'SeLFiE: which attributes to look at?')}</h2>
      <p class="hint">${T('Un objet lent existe-t-il en profondeur ? Est-il carré ou rond, son bord est-il brutal ou lisse ? Et la discontinuité profonde ? La vitesse moyenne, la source et le temps origine sont inconnus et changent d\'un modèle à l\'autre. On mesure des attributs des sismogrammes, un apprenant cherche ceux qui répondent.', 'Does a slow object exist at depth? Is it square or round, is its edge sharp or smooth? And the deep discontinuity? The mean velocity, the source and the origin time are unknown and change from one model to the next. We measure attributes of the seismograms, and a learner looks for those that answer.')}</p>
      <div class="f"><label for="sq">${T('Question', 'Question')}</label><select id="sq">${Object.keys(QN).map(q => `<option value="${q}" ${q === S.q ? 'selected' : ''}>${Tt(...QN[q])}</option>`).join('')}</select></div>
      <div class="f"><label>${T('Fréquence de la source', 'Source frequency')}</label><div class="two">${['low', 'high'].map(b => `<label class="ck"><input type="radio" name="sband" value="${b}" ${S.band === b ? 'checked' : ''}> ${b === 'low' ? T('basse (λ ≈ 11 mailles)', 'low (λ ≈ 11 cells)') : T('haute (λ ≈ 7 mailles)', 'high (λ ≈ 7 cells)')}</label>`).join('')}</div></div>
      <div class="f"><label>${T('Attributs mesurés sur chaque trace', 'Attributes measured on each trace')}</label>
        <div class="row2" style="gap:6px"><button class="btn alt" data-aset="all">${T('tous', 'all')}</button><button class="btn alt" data-aset="classic">${T('les 3 classiques', 'the 3 classic ones')}</button><button class="btn alt" data-aset="none">${T('aucun', 'none')}</button></div>
        <div style="display:grid;gap:2px">${C.ATYPES.map(t => `<label class="ck"><input type="checkbox" data-at="${t}" ${S.at[t] ? 'checked' : ''}> <span style="color:${AC[t]}">■</span> ${T(...AN[t])}</label>`).join('')}</div></div>
      <div class="f"><label for="sform">${T('Comment les utiliser', 'How to use them')}</label><select id="sform"><option value="trace" ${S.form === 'trace' ? 'selected' : ''}>${Tt('trace par trace (16 par attribut)', 'trace by trace (16 per attribute)')}</option><option value="agg" ${S.form === 'agg' ? 'selected' : ''}>${Tt('moyennés : moyenne, tendance avec le déport, différence entre tirs', 'averaged: mean, trend with offset, difference between shots')}</option><option value="both" ${S.form === 'both' ? 'selected' : ''}>${Tt('les deux', 'both')}</option></select></div>
      <div class="f"><label for="sn">${T('Modèles d\'apprentissage', 'Training models')} = <b id="snv">${S.nTrain}</b> (${T('peu de données ?', 'few data?')})</label><input id="sn" type="range" min="20" max="${nmax}" step="10" value="${S.nTrain}"></div>
      <div class="f"><label for="slr">${T('Apprenant', 'Learner')}</label><select id="slr"><option value="linear" ${S.learner === 'linear' ? 'selected' : ''}>${Tt('linéaire (logistique / ridge)', 'linear (logistic / ridge)')}</option><option value="forest" ${S.learner === 'forest' ? 'selected' : ''}>${Tt('forêt aléatoire (50 arbres)', 'random forest (50 trees)')}</option></select></div>
      <div class="f"><label for="sun">${T('Famille jamais vue', 'Never-seen family')}</label><select id="sun">${C.FAMS.unseen.map(f => `<option value="${f}" ${f === S.unseen ? 'selected' : ''}>${Tt(...FAMN[f])}</option>`).join('')}</select></div>
      <div class="row2"><button class="btn" id="srun">${T('Apprendre et tester', 'Train and test')}</button></div>
      <div class="f"><label>${T('Noyau d\'un attribut', 'Kernel of one attribute')}</label><div class="two" style="grid-template-columns:2fr 1fr 1fr">
        <select id="skt">${C.ATYPES.map(t => `<option value="${t}" ${t === S.kfeat.t ? 'selected' : ''}>${Tt(...AN[t])}</option>`).join('')}</select>
        <select id="sks">${[0, 1].map(s => `<option value="${s}" ${s === +S.kfeat.s ? 'selected' : ''}>★ ${s + 1}</option>`).join('')}</select>
        <select id="skq">${[...Array(8)].map((_, q) => `<option value="${q}" ${q === +S.kfeat.q ? 'selected' : ''}>▲ ${q + 1}</option>`).join('')}</select></div>
        <div class="row2"><button class="btn alt" id="sker">${T('Calculer le noyau', 'Compute the kernel')}</button></div></div>
      <p class="hint">${T('Données précalculées : 2 bandes × (600 modèles d\'apprentissage + 3 × 40 modèles jamais vus), 176 attributs chacun (380 ko). Le noyau est calculé en direct.', 'Precomputed data: 2 bands × (600 training models + 3 × 40 never-seen models), 176 attributes each (380 kB). The kernel is computed live.')}</p>`; }
  function viewHTML() { return `<div class="sel-v"><div class="plot"><canvas id="sG"></canvas></div><div class="plot"><canvas id="sW"></canvas></div>
      <div class="sel-2"><div class="plot"><canvas id="sS"></canvas></div><div class="plot"><canvas id="sI"></canvas></div></div>
      <div class="sel-2"><div class="plot"><canvas id="sK"></canvas></div><div class="plot"><canvas id="sR"></canvas></div></div></div>`; }
  function style() { if ($('#selCSS')) return; const s = document.createElement('style'); s.id = 'selCSS';
    s.textContent = `.sel-v{display:grid;gap:10px}.sel-2{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(320px,100%),1fr));gap:10px}.sel-v .plot canvas{display:block;width:100%}#sG{cursor:pointer}`; document.head.appendChild(s); }
  function show() { style(); if (!S.sel) S.sel = rows().find(r => r.fam === 'base' && r.y.exists);
    $('#view').className = 'view'; $('#view').innerHTML = viewHTML(); $('#vtitle').innerHTML = T('SeLFiE : quels attributs des données répondent à la question ?', 'SeLFiE: which attributes of the data answer the question?');
    const dl = $('#dl'); if (dl) dl.innerHTML = ''; redraw(); showOut(); }
  function redraw() { drawGallery(); drawGather(); drawResult(); drawImp(); drawKernel(); drawShare(); }
  function bind() { const on = (id, ev, fn) => { const el = $('#' + id); if (el) el[ev] = fn; };
    on('sq', 'onchange', e => { S.q = e.target.value; drawKernel(); });
    for (const el of document.querySelectorAll('[name=sband]')) el.onchange = () => { S.band = el.value; S.res = null; S.K = null; S.sel = null; U().rerender(); show(); };
    for (const el of document.querySelectorAll('[data-at]')) el.onchange = () => { S.at[el.dataset.at] = el.checked; };
    for (const el of document.querySelectorAll('[data-aset]')) el.onclick = () => { const m = el.dataset.aset; for (const t of C.ATYPES) S.at[t] = m === 'all' || (m === 'classic' && CLASSIC.includes(t)); for (const c of document.querySelectorAll('[data-at]')) c.checked = S.at[c.dataset.at]; };
    on('sform', 'onchange', e => { S.form = e.target.value; });
    on('sn', 'oninput', e => { S.nTrain = +e.target.value; $('#snv').textContent = S.nTrain; });
    on('slr', 'onchange', e => { S.learner = e.target.value; });
    on('sun', 'onchange', e => { S.unseen = e.target.value; });
    on('skt', 'onchange', e => { S.kfeat.t = e.target.value; }); on('sks', 'onchange', e => { S.kfeat.s = +e.target.value; }); on('skq', 'onchange', e => { S.kfeat.q = +e.target.value; });
    on('srun', 'onclick', async () => { if (S.busy) return; S.busy = true; try { await run(); } finally { S.busy = false; } });
    on('sker', 'onclick', async () => { if (S.busy) return; S.busy = true; try { await computeKernel(); } finally { S.busy = false; } }); }
  function guide(c) { const T = c.T;
    return `<h3>${T('Objectif', 'Goal')}</h3><p>${T('Sous l\'Afrique et le Pacifique, deux grandes provinces de faible vitesse (LLVP) : thermiques ou chimiques ? Une question plus simple, qu\'on peut se poser sur des modèles : un objet lent existe-t-il en profondeur, est-il carré ou rond, son bord est-il brutal ou lisse, et la discontinuité profonde est-elle brutale ou lisse ? Quels signaux portent la réponse, quand on ne connaît ni la vitesse moyenne ni la source ?', 'Under Africa and the Pacific, two large low-velocity provinces (LLVPs): thermal or chemical? A simpler question, which can be asked on models: does a slow object exist at depth, is it square or round, is its edge sharp or smooth, and is the deep discontinuity sharp or smooth? Which signals carry the answer, when neither the mean velocity nor the source is known?')}</p>
      <p>${T('Le piège : une inversion de formes d\'onde peut montrer un objet aux bords lisses parce que la régularisation lisse tout. Si l\'on regarde de mauvais attributs, la « tomographie » semble marcher et l\'on conclut à tort.', 'The trap: a waveform inversion can show an object with smooth edges because the regularisation smooths everything. With the wrong attributes, the « tomography » seems to work and one concludes wrongly.')}</p>
      <h3>${T('Rappel', 'Reminder')}</h3><ul>
      <li>${T('Inconnues gênantes, différentes pour chaque modèle : vitesse moyenne et gradient, couches superficielles, fréquence et amplitude de la source, temps origine. Les attributs sont donc relatifs : temps par rapport à la trace la plus proche, rapports d\'amplitude et de fréquence.', 'Nuisance unknowns, different for each model: mean velocity and gradient, shallow layers, source frequency and amplitude, origin time. The attributes are therefore relative: times with respect to the nearest trace, ratios of amplitude and frequency.')}</li>
      <li>${T('Onze attributs par trace : temps, amplitude, énergie tardive / précoce, zigzags, kurtosis, asymétrie, fréquence moyenne, énergie de la dérivée et de l\'intégrale, durée de la coda, temps de l\'arrivée tardive la plus forte. On peut aussi les moyenner sur les récepteurs.', 'Eleven attributes per trace: time, amplitude, late / early energy, zigzags, kurtosis, skewness, mean frequency, energy of the derivative and of the integral, coda duration, time of the strongest late arrival. They can also be averaged over the receivers.')}</li>
      <li>${T('Noyau d\'un attribut F : δF = ∫ K δc dx. Le Lab dérive l\'attribut lui-même par rapport à la trace, puis fait une simulation adjointe (exact, vérifié à 1 % près par différences finies). Les zigzags ne sont pas dérivables : leur noyau est nul presque partout.', 'Kernel of an attribute F: δF = ∫ K δc dx. The Lab differentiates the attribute itself with respect to the trace, then runs one adjoint simulation (exact, checked to 1 % by finite differences). Zigzags are not differentiable: their kernel is zero almost everywhere.')}</li>
      <li>${T('Importance par permutation : hausse de l\'erreur (score de Brier pour les questions oui / non) quand on mélange un attribut entre les modèles de validation.', 'Permutation importance: rise of the error (Brier score for yes / no questions) when one attribute is shuffled across the validation models.')}</li></ul>
      <h3>${T('À faire', 'To do')}</h3><ol>
      <li>${T('« Un objet existe-t-il ? », basse fréquence : avec les 3 attributs classiques, puis avec tous. Lesquels comptent ?', '« Does an object exist? », low frequency: with the 3 classic attributes, then with all. Which ones matter?')}</li>
      <li>${T('« Bord brutal ou lisse ? » en basse puis en haute fréquence. Pourquoi la bande change-t-elle tout ? Réduisez le nombre de modèles d\'apprentissage : à partir de combien la réponse devient-elle fiable ?', '« Sharp or smooth edge? » at low, then high frequency. Why does the band change everything? Reduce the number of training models: from how many does the answer become reliable?')}</li>
      <li>${T('« Carré ou rond ? » : que peut-on conclure si aucun réglage ne dépasse le hasard ? Que vaut alors une image d\'inversion qui montre un carré ?', '« Square or round? »: what can be concluded if no setting beats chance? What is an inversion image showing a square worth, then?')}</li>
      <li>${T('Comparez attributs trace par trace et moyennés. Quand la moyenne aide-t-elle ?', 'Compare attributes trace by trace and averaged. When does averaging help?')}</li>
      <li>${T('Calculez le noyau des attributs importants : regardent-ils la région cible (cadre jaune) ? Un attribut important au noyau nul (zigzags) : comment est-ce possible ?', 'Compute the kernel of the important attributes: do they look at the target region (yellow frame)? An important attribute with a zero kernel (zigzags): how is that possible?')}</li>
      <li>${T('Testez les familles jamais vues : panache posé sur la discontinuité, deux petits objets, forte hétérogénéité superficielle. Le drapeau « ne sait pas » réagit-il ?', 'Test the never-seen families: plume resting on the discontinuity, two small objects, strong shallow heterogeneity. Does the « don\'t know » flag react?')}</li></ol>
      <h3>${T('Pour le compte rendu', 'For the report')}</h3><ul>
      <li>${T('Pour chaque question, la meilleure combinaison (attributs, bande, moyenne) et sa fiabilité. Laquelle est sans espoir avec ces données, et pourquoi ?', 'For each question, the best combination (attributes, band, averaging) and its reliability. Which one is hopeless with these data, and why?')}</li>
      <li>${T('Une importance forte veut-elle dire une sensibilité physique forte ? Que proposeriez-vous de mesurer (ou de changer dans la norme d\'une inversion) pour trancher entre bord brutal et lisse ?', 'Does a high importance mean a high physical sensitivity? What would you measure (or change in the norm of an inversion) to decide between a sharp and a smooth edge?')}</li></ul>
      <p class="hint">${T('Tout est synthétique (bruit de 2 %). Le jeu de données est produit par lab-selfie-core.js, le même code que celui du navigateur.', 'Everything is synthetic (2 % noise). The data set is produced by lab-selfie-core.js, the same code as in the browser.')}</p>`; }

  window.LabSelfie = { ctl, bind, show, redraw, guide, state: S };
})();
