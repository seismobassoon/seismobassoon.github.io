// flexOPT Lab — task 8: SeLFiE v2. Does a deep object exist? Square or round? Sharp or smooth edge? Is the deep discontinuity
// sharp or smooth? Which attributes of the data answer, when the mean velocity, the source and the origin time are unknown? Claude-authored.
// Uses window.SelfieCore (lab-selfie-core.js), window.SELFIE_DATA (lab-selfie-data.js) and window.LabUI from lab-ui.js.
(function () {
  'use strict';
  const C = window.SelfieCore, F = window.SelfieFWI, $ = (s, r = document) => r.querySelector(s);
  const U = () => window.LabUI, T = (a, b) => U().T(a, b), Tt = (a, b) => U().Tt(a, b);
  const tick = () => new Promise(r => setTimeout(r, 0));
  const QN = { exists: ['Un objet profond existe-t-il ?', 'Does a deep object exist?'], shape: ['L\'objet est-il carré ou rond ?', 'Is the object square or round?'],
    edge: ['Le bord de l\'objet est-il brutal ou lisse ?', 'Is the edge of the object sharp or smooth?'], disc: ['La discontinuité profonde est-elle brutale ou lisse ?', 'Is the deep discontinuity sharp or smooth?'],
    v0: ['Vitesse moyenne (une valeur, pour comparer)', 'Mean velocity (a value, for comparison)'] };
  const CLS = { exists: [['non', 'no'], ['oui', 'yes']], shape: [['rond', 'round'], ['carré', 'square']], edge: [['brutal', 'sharp'], ['lisse', 'smooth']], disc: [['brutale', 'sharp'], ['lisse', 'smooth']] };
  const FAMN = { base: ['apprentissage', 'training'], plume: ['panache posé sur la discontinuité', 'plume resting on the discontinuity'], two: ['deux petits objets', 'two small objects'], shallow: ['forte hétérogénéité superficielle', 'strong shallow heterogeneity'], fast: ['objet rapide (famille surprise)', 'fast object (surprise family)'] };
  const AN = { dt1: ['temps de 1ʳᵉ arrivée (relatif)', 'first-arrival time (relative)'], amp: ['amplitude (rapport)', 'amplitude (ratio)'], late: ['énergie tardive / précoce', 'late / early energy'],
    zc: ['zigzags (passages par zéro)', 'zigzags (zero crossings)'], kurt: ['kurtosis', 'kurtosis'], skew: ['asymétrie (skewness)', 'skewness'], fc: ['fréquence moyenne (rapport)', 'mean frequency (ratio)'],
    deriv: ['énergie de la dérivée', 'energy of the derivative'], integ: ['énergie de l\'intégrale', 'energy of the integral'], coda: ['durée de la coda', 'coda duration'], tmax: ['temps de l\'arrivée tardive la plus forte', 'time of the strongest late arrival'] };
  const AC = { dt1: '#ff5c8a', amp: '#2b8cbe', late: '#1a8f5a', zc: '#e8833a', kurt: '#6a5acd', skew: '#8d6e00', fc: '#00838f', deriv: '#c2185b', integ: '#5d8a1a', coda: '#7b5e3b', tmax: '#3f6fd8' };
  const CLASSIC = ['dt1', 'amp', 'late'];
  const S = { data: {}, band: 'low', q: 'exists', at: Object.fromEntries(C.ATYPES.map(t => [t, true])), form: 'trace', nTrain: 400, learner: 'linear', unseen: 'plume', sel: null, res: null,
    kfeat: { t: 'coda', s: 0, q: 6 }, K: null, busy: false,
    tr: { fams: { base: true, plume: false, two: false, shallow: false }, pi: 0, restr: 'none' }, my: { n: 1, cache: {}, res: null, shown: false },
    fw: { norm: 'l2', reg: 'tikh', lam: 0.01, v0: 0, srcKnown: false, nit: 15, run: null, stop: false, hist: [] } };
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
    items.forEach(([lab, r], k) => { const a = k % col, b = Math.floor(k / col), x0 = 10 + a * (tw + 8), y0 = 8 + b * (th + 34), unseen = !S.tr.fams[r.fam];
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
  // ---------------------------------------------------------------- the training models are the students' hypotheses: families, proportion of « yes », restrictions
  const pcache = {}; const parOf = (r) => pcache[r.fam + r.seed] || (pcache[r.fam + r.seed] = C.draw(r.fam, r.seed));
  const RESTR = { none: [['aucune', 'none'], () => true], v0lo: [['seulement v0 < 1,0 (fond lent)', 'only v0 < 1.0 (slow background)'], p => p.v0 < 1.0],
    v0hi: [['seulement v0 > 1,05 (fond rapide)', 'only v0 > 1.05 (fast background)'], p => p.v0 > 1.05], big: [['seulement de gros objets (rayon > 5)', 'only big objects (radius > 5)'], p => !p.objs.length || p.objs[0].rad > 5],
    strong: [['seulement des contrastes forts (> 22 %)', 'only strong contrasts (> 22 %)'], p => !p.objs.length || -p.objs[0].amp > 0.22], quiet: [['sans couches superficielles', 'no shallow layers'], p => !p.shallow.length],
    srcfix: [['source presque connue (fréquence ± 5 %)', 'source almost known (frequency ± 5 %)'], p => Math.abs(p.src.f - 1) < 0.05] };
  const okQ = (r, q) => C.DEFINED[r.fam].includes(q) && (!(q === 'shape' || q === 'edge') || r.y.exists === 1);
  function pool(q) { const R = rows(), rr = C.rng(11), f = RESTR[S.tr.restr][1], cls = C.QUESTIONS[q] === 'class';
    const all = R.map(r => ({ r, u: rr() })).filter(z => S.tr.fams[z.r.fam] && okQ(z.r, q) && f(parOf(z.r))).sort((a, b) => a.u - b.u);
    let A = all.filter(z => z.u < 0.8).map(z => z.r), V = all.filter(z => z.u >= 0.8).map(z => z.r);
    if (cls && S.tr.pi > 0) { const pi = S.tr.pi / 100, sub = (L) => { const y1 = L.filter(r => r.y[q] === 1), y0 = L.filter(r => r.y[q] === 0), n = Math.floor(Math.min(y1.length / pi, y0.length / (1 - pi))), n1 = Math.round(n * pi);
        const keep = new Set([...y1.slice(0, n1), ...y0.slice(0, n - n1)]); return L.filter(r => keep.has(r)); }; A = sub(A); V = sub(V); }
    return { A: A.slice(0, S.nTrain), V, nPool: A.length }; }
  const vecOf = (cols) => (r) => { const g = S.form !== 'trace' ? (r.g || (r.g = agg(r.x))) : null; return cols.map(c => c.kind === 'trace' ? r.x[c.k] : g[c.a]); };
  function fitOne(Ar, q, cols, seed = 1) { const cls = C.QUESTIONS[q] === 'class', vec = vecOf(cols), sc = C.scaler(Ar.map(vec)), XA = Ar.map(r => sc(vec(r))), yA = Ar.map(r => r.y[q]);
    const model = S.learner === 'forest' ? C.fitForest(XA, yA, cls, { seed }) : C.fitLinear(XA, yA, cls, Math.max(3, cols.length / 15)); return { model, sc, XA, yA, vec }; }
  function unseenFams() { return C.FAMS.all.filter(f => !S.tr.fams[f]); }
  async function run() { const cols = columns(); if (!cols.length) return U().setStatus(Tt('choisissez au moins un type d\'attribut', 'choose at least one attribute type'));
    const q = S.q, cls = C.QUESTIONS[q] === 'class', { A: Ar, V: Vr } = pool(q);
    if (Ar.length < 10 || Vr.length < 5) return U().setStatus(Tt('trop peu de modèles d\'apprentissage : élargissez vos hypothèses (étape 3)', 'too few training models: widen your hypotheses (step 3)'));
    U().setStatus(Tt('apprentissage…', 'training…')); await tick();
    if (!unseenFams().includes(S.unseen)) S.unseen = unseenFams()[0] || null;
    const Ur = S.unseen ? rows().filter(r => r.fam === S.unseen && okQ(r, q)) : [];
    const fit = fitOne(Ar, q, cols), { model, sc, XA, yA, vec } = fit, XV = Vr.map(r => sc(vec(r))), XU = Ur.map(r => sc(vec(r))), yV = Vr.map(r => r.y[q]), yU = Ur.map(r => r.y[q]); await tick();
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
  function showOut() { const el = $('#sOut'); if (!el) return; const R = S.res; if (!R) { el.innerHTML = ''; return; }
    const un = R.unseen ? Tt(...FAMN[R.unseen]) : '';
    el.innerHTML = `<table><tr><th>${T(...QN[R.q])}</th><th>${R.cls ? T('réussite', 'accuracy') : T('erreur (RMS)', 'error (RMS)')}</th><th></th></tr>
      <tr><td>${R.cls ? T('au hasard (classe majoritaire)', 'by chance (majority class)') : T('écart-type (rien appris)', 'standard deviation (nothing learned)')}</td><td>${fmt(R, R.chance)}</td><td>${R.band === 'high' ? T('haute fréquence', 'high frequency') : T('basse fréquence', 'low frequency')}</td></tr>
      <tr><td>${T('validation', 'validation')}</td><td><b>${fmt(R, R.sV)}</b></td><td>${R.nA} ${T('modèles appris', 'training models')}, ${R.nV} ${T('en validation', 'for validation')}, ${R.cols.length} ${T('attributs', 'attributes')}</td></tr>
      ${R.unseen ? `<tr><td>${un} : ${T('tous', 'all')}</td><td>${fmt(R, R.sU)}</td><td>${R.yU.length} ${T('modèles', 'models')}</td></tr>
      <tr><td>${un} : ${T('sans les « ne sait pas »', 'without the « don\'t know »')}</td><td>${fmt(R, R.sUc)}</td><td>${R.flag.filter(Boolean).length} ${T('« ne sait pas »', '« don\'t know »')}</td></tr>` : `<tr><td colspan="3">${T('Toutes les familles sont dans l\'apprentissage : aucune famille jamais vue à tester.', 'All the families are in the training: no never-seen family to test.')}</td></tr>`}</table>
      <p class="hint">${T('« Ne sait pas » : les attributs du modèle sont plus loin de ceux des modèles appris (5 plus proches voisins, variables centrées réduites) que 95 % des modèles de validation. Ce drapeau ne voit que ce que les attributs montrent : une famille nouvelle peut lui échapper.', '« Don\'t know »: the attributes of the model are farther from those of the training models (5 nearest neighbours, standardised variables) than for 95 % of the validation models. The flag only sees what the attributes show: a new family can escape it.')}</p>`; }

  // ---------------------------------------------------------------- step 3: what the training set (your hypotheses) contains
  function drawPool() { const cv = $('#sP'); if (!cv) return; const q = S.q, cls = C.QUESTIONS[q] === 'class', { A, V } = pool(q), [c, W, H] = sizeCanvas(cv, 250); c.fillStyle = PANEL(); c.fillRect(0, 0, W, H);
    c.fillStyle = INK(); c.font = '12px Hanken Grotesk, sans-serif'; c.fillText(`${Tt('Vos hypothèses', 'Your hypotheses')} : ${A.length} ${Tt('modèles d\'apprentissage', 'training models')} + ${V.length} ${Tt('en validation', 'for validation')}`, 10, 16, W - 20);
    const fams = C.FAMS.all, L = Math.min(170, W * 0.32), bw = Math.min(260, W - L - 30), mx = Math.max(1, ...fams.map(f => A.filter(r => r.fam === f).length));
    fams.forEach((f, k) => { const y = 30 + k * 26, sub = A.filter(r => r.fam === f), n1 = cls ? sub.filter(r => r.y[q] === 1).length : sub.length;
      c.fillStyle = S.tr.fams[f] ? INK() : MUTE(); c.font = '11px Hanken Grotesk, sans-serif'; c.fillText(Tt(...FAMN[f]), 10, y + 13, L - 14);
      c.fillStyle = '#2b8cbe'; c.fillRect(L, y + 3, n1 / mx * bw, 14); c.fillStyle = '#e8833a'; c.fillRect(L + n1 / mx * bw, y + 3, (sub.length - n1) / mx * bw, 14);
      c.fillStyle = MUTE(); c.fillText(sub.length ? String(sub.length) : Tt('exclue', 'excluded'), L + sub.length / mx * bw + 6, y + 14); });
    if (cls) { const n1 = A.filter(r => r.y[q] === 1).length; c.font = '11px Hanken Grotesk, sans-serif'; c.fillStyle = '#2b8cbe'; c.fillText(`■ ${Tt(...CLS[q][1])}`, L, 30 + fams.length * 26 + 12); c.fillStyle = '#e8833a'; c.fillText(`■ ${Tt(...CLS[q][0])}`, L + 90, 30 + fams.length * 26 + 12);
      c.fillStyle = INK(); c.fillText(`${Tt('proportion de', 'proportion of')} « ${Tt(...CLS[q][1])} » π = ${A.length ? Math.round(100 * n1 / A.length) : 0} %`, L + 180, 30 + fams.length * 26 + 12, W - L - 190); }
    const th = 46, tw = th * C.NX / C.NZ, n = Math.max(1, Math.min(8, Math.floor((W - 20) / (tw + 6)))), y0 = H - th - 8;
    A.slice(0, n).forEach((r, k) => img(c, 10 + k * (tw + 6), y0, tw, th, vimg(vel(r.fam, r.seed))));
    c.fillStyle = MUTE(); c.font = '10px Hanken Grotesk, sans-serif'; c.fillText(Tt('quelques modèles de votre apprentissage', 'a few models of your training'), 10, y0 - 4); }

  // ---------------------------------------------------------------- step 7: the mystery model, its data, and what SeLFiE concludes
  function myst() { if (!S.my.p || S.my.pn !== S.my.n) { S.my.p = F.mystery(S.my.n); S.my.pn = S.my.n; S.my.cache = {}; S.my.res = null; S.my.shown = false; S.fw.hist = []; S.fw.run = null; } return S.my.p; }
  const mObs = (band) => { const p = myst(); return S.my.cache[band] || (S.my.cache[band] = F.observeModel(p, band)); };
  const logit = (p) => { p = Math.min(1 - 1e-3, Math.max(1e-3, p)); return Math.log(p / (1 - p)); }, sig = (z) => 1 / (1 + Math.exp(-z));
  function platt(pV, yV) { let a = 1, b = 0; const z = pV.map(logit);      // calibration: y ≈ σ(a·logit p + b), fitted on the validation models (Newton, slight ridge)
    for (let it = 0; it < 25; it++) { let ga = 0.01 * (a - 1), gb = 0.01 * b, haa = 0.01, hab = 0, hbb = 0.01;
      z.forEach((zi, i) => { const p = sig(a * zi + b), r = p - yV[i], w = p * (1 - p); ga += r * zi; gb += r; haa += w * zi * zi; hab += w * zi; hbb += w; });
      const det = haa * hbb - hab * hab; if (Math.abs(det) < 1e-12) break; a -= (hbb * ga - hab * gb) / det; b -= (haa * gb - hab * ga) / det; }
    return (p) => sig(a * logit(p) + b); }
  async function evaluate() { const cols = columns(); if (!cols.length) return U().setStatus(Tt('choisissez au moins un type d\'attribut', 'choose at least one attribute type'));
    const q = S.q, cls = C.QUESTIONS[q] === 'class', { A, V } = pool(q);
    if (A.length < 10 || V.length < 5) return U().setStatus(Tt('trop peu de modèles d\'apprentissage : élargissez vos hypothèses (étape 3)', 'too few training models: widen your hypotheses (step 3)'));
    U().setStatus(Tt('données du modèle mystère…', 'data of the mystery model…')); await tick(); const o = mObs(S.band), xo = { x: o.x };
    U().setStatus(Tt('apprentissage…', 'training…')); await tick();
    const main = fitOne(A, q, cols), XV = V.map(r => main.sc(main.vec(r))), yV = V.map(r => r.y[q]), pV = XV.map(main.model.predict), xs = main.sc(main.vec(xo)), p = main.model.predict(xs);
    const dV = XV.map(x => C.knnDist(main.XA, x)).sort((a, b) => a - b), thr = dV[Math.floor(0.95 * (dV.length - 1))], dO = C.knnDist(main.XA, xs), rank = dV.filter(d => d < dO).length / dV.length;
    const B = S.learner === 'forest' ? 6 : 10, pb = [], r0 = C.rng(S.my.n * 13 + 5);
    for (let b = 0; b < B; b++) { U().setStatus(`${Tt('bootstrap', 'bootstrap')} ${b + 1} / ${B}…`); await tick(); const Ab = A.map(() => A[Math.floor(r0() * A.length)]); const f = fitOne(Ab, q, cols, b + 2); pb.push(f.model.predict(f.sc(f.vec(xo)))); }
    const res = { q, cls, band: S.band, nA: A.length, nV: V.length, ncol: cols.length, p, pb: pb.sort((a, b) => a - b), dO, thr, rank, out: dO > thr, n: S.my.n };
    if (cls) { const cal = platt(pV, yV), pi = main.yA.reduce((a, b) => a + b, 0) / main.yA.length, odds = (x) => { x = Math.min(1 - 1e-3, Math.max(1e-3, x)); return x / (1 - x); };
      const pc = cal(p), pcb = res.pb.map(cal), lo = pcb[Math.floor(0.1 * (B - 1))], hi = pcb[Math.ceil(0.9 * (B - 1))];
      const bins = [0, 1, 2, 3, 4].map(k => { const idx = pV.map((v, i) => i).filter(i => pV[i] >= k / 5 && (pV[i] < (k + 1) / 5 || k === 4)); return { n: idx.length, pm: idx.reduce((s, i) => s + pV[i], 0) / Math.max(1, idx.length), fy: idx.reduce((s, i) => s + yV[i], 0) / Math.max(1, idx.length) }; });
      const kk = 15, d = main.XA.map((x, i) => { let s = 0; for (let k = 0; k < x.length; k++) s += (x[k] - xs[k]) ** 2; return [s, main.yA[i]]; }).sort((a, b) => a[0] - b[0]).slice(0, kk);
      const n1 = d.filter(z => z[1] === 1).length, N1 = main.yA.filter(v => v === 1).length, N0 = main.yA.length - N1;
      Object.assign(res, { pc, lo, hi, pi, lbf: Math.log10(odds(pc) / odds(pi)), lbfLo: Math.log10(odds(lo) / odds(pi)), lbfHi: Math.log10(odds(hi) / odds(pi)), bins, brier: C.brier(pV, yV), brierC: C.brier(pV.map(cal), yV),
        lbfK: Math.log10(((n1 + 0.5) / (N1 + 1)) / ((kk - n1 + 0.5) / (N0 + 1))), n1, kk }); }
    else { const yA = main.yA, m = yA.reduce((a, b) => a + b, 0) / yA.length; Object.assign(res, { lo: res.pb[Math.floor(0.1 * (B - 1))], hi: res.pb[Math.ceil(0.9 * (B - 1))], rmse: C.rmse(pV, yV), sd: Math.sqrt(yA.reduce((s, v) => s + (v - m) ** 2, 0) / yA.length) }); }
    S.my.res = res; U().setStatus(Tt('fait', 'done')); drawVerdict(); drawReliab(); mOut(); }
  function jeffreys(l) { const a = Math.abs(l), side = l > 0 ? 'yes' : 'no';
    const lev = a < 0.5 ? ['pas d\'indice (BF < 3)', 'no evidence (BF < 3)'] : a < 1 ? ['indice modéré (3 à 10)', 'moderate evidence (3 to 10)'] : a < 1.5 ? ['indice fort (10 à 30)', 'strong evidence (10 to 30)'] : a < 2 ? ['indice très fort (30 à 100)', 'very strong evidence (30 to 100)'] : ['indice décisif (> 100)', 'decisive evidence (> 100)'];
    return { lev, side, none: a < 0.5 }; }
  function wiggles(c, x0, top, pw, h, traces, col, mxs, lw = 0.8) { const n = traces[0].length;
    traces.forEach((tr, q) => { let mx = mxs ? mxs[q] : 1e-30; if (!mxs) for (const a of tr) mx = Math.max(mx, Math.abs(a)); const xc = x0 + (q + 0.5) * pw / traces.length, sc = 0.45 * pw / traces.length / mx;
      c.strokeStyle = col; c.lineWidth = lw; c.beginPath(); for (let k = 0; k < n; k++) c[k ? 'lineTo' : 'moveTo'](xc + tr[k] * sc, top + k / n * h); c.stroke(); }); }
  function drawMyst() { const cv = $('#sM'); if (!cv) return; const [c, W, H] = sizeCanvas(cv, 240); c.fillStyle = PANEL(); c.fillRect(0, 0, W, H); myst(); const o = mObs(S.band);
    c.fillStyle = INK(); c.font = '12px Hanken Grotesk, sans-serif'; c.fillText(`${Tt('Modèle mystère n°', 'Mystery model no.')} ${S.my.n} · ${Tt('données observées', 'observed data')} · ${S.band === 'high' ? Tt('haute fréquence', 'high frequency') : Tt('basse fréquence', 'low frequency')}`, 10, 16, W - 20);
    const pw = (W - 30) / 2; o.obs.forEach((sh, s) => { c.fillStyle = INK(); c.fillText(`★ ${s + 1}`, 10 + s * (pw + 10), 32); wiggles(c, 10 + s * (pw + 10), 38, pw, H - 56, sh, INK()); });
    c.fillStyle = MUTE(); c.font = '11px Hanken Grotesk, sans-serif'; c.fillText(Tt('temps ↓ (chaque trace normalisée) · le modèle reste caché jusqu\'à l\'étape « Conclure »', 'time ↓ (each trace normalised) · the model stays hidden until the « Conclude » step'), 10, H - 5, W - 20); }
  function drawVerdict() { const cv = $('#sV'); if (!cv) return; const [c, W, H] = sizeCanvas(cv, 250); c.fillStyle = PANEL(); c.fillRect(0, 0, W, H); const R = S.my.res;
    c.fillStyle = INK(); c.font = '12px Hanken Grotesk, sans-serif';
    if (!R || R.n !== S.my.n) { c.fillStyle = MUTE(); c.fillText(Tt('réglez vos hypothèses et vos attributs, puis « Évaluer l\'hypothèse »', 'set your hypotheses and attributes, then « Evaluate the hypothesis »'), 12, 24, W - 24); return; }
    c.fillText(`${Tt(...QN[R.q])} · ${R.nA} ${Tt('modèles appris', 'training models')}, ${R.ncol} ${Tt('attributs', 'attributes')}`, 12, 16, W - 24);
    c.font = '11px Hanken Grotesk, sans-serif'; c.fillStyle = R.out ? '#d33' : '#1a8f5a';
    c.fillText(R.out ? `⚠ ${Tt('hors du nuage : ces données ne ressemblent à aucun de vos modèles (plus loin que', 'out of the cloud: these data look like none of your models (farther than')} ${Math.round(100 * R.rank)} % ${Tt('des validations). Aucune probabilité n\'a de sens : élargissez vos hypothèses.', 'of the validation models). No probability makes sense: widen your hypotheses.')}`
      : `✓ ${Tt('dans le nuage : plus près de vos modèles que', 'in the cloud: closer to your models than')} ${Math.round(100 * (1 - R.rank))} % ${Tt('des validations', 'of the validation models')}`, 12, 34, W - 24);
    const L = 20, Wb = W - 40, dim = R.out ? 0.35 : 1; c.globalAlpha = dim;
    if (!R.cls) { const lo = 0.8, hi = 1.25, X = v => L + (v - lo) / (hi - lo) * Wb, y = 90; c.strokeStyle = LINE(); c.beginPath(); c.moveTo(L, y); c.lineTo(L + Wb, y); c.stroke();
      c.fillStyle = 'rgba(43,140,190,.3)'; c.fillRect(X(R.lo), y - 8, X(R.hi) - X(R.lo), 16); c.fillStyle = '#2b8cbe'; c.beginPath(); c.arc(X(R.p), y, 5, 0, 7); c.fill();
      c.fillStyle = MUTE(); for (let v = 0.8; v <= 1.25 + 1e-9; v += 0.1) c.fillText(v.toFixed(1), X(v) - 8, y + 22);
      c.fillStyle = INK(); c.font = '12px Hanken Grotesk, sans-serif'; c.fillText(`v0 ≈ ${R.p.toFixed(3)} (${R.lo.toFixed(3)} – ${R.hi.toFixed(3)}, bootstrap) · ${Tt('erreur de validation', 'validation error')} ${R.rmse.toFixed(3)}, ${Tt('sans rien apprendre', 'learning nothing')} ${R.sd.toFixed(3)}`, 12, 140, W - 24); c.globalAlpha = 1; return; }
    // probability of « yes »: raw, calibrated, bootstrap range; prior π
    let y = 64; const X = p => L + p * Wb; c.fillStyle = MUTE(); c.font = '11px Hanken Grotesk, sans-serif'; c.fillText(`${Tt('probabilité de', 'probability of')} « ${Tt(...CLS[R.q][1])} »`, L, y - 6);
    c.strokeStyle = LINE(); c.strokeRect(L, y, Wb, 16); c.fillStyle = 'rgba(43,140,190,.3)'; c.fillRect(X(R.lo), y, X(R.hi) - X(R.lo), 16);
    c.fillStyle = MUTE(); c.fillRect(X(R.pi) - 1, y - 3, 2, 22); c.fillText('π', X(R.pi) - 3, y + 30);
    c.strokeStyle = '#2b8cbe'; c.lineWidth = 2; c.beginPath(); c.arc(X(R.p), y + 8, 5, 0, 7); c.stroke(); c.fillStyle = '#2b8cbe'; c.beginPath(); c.arc(X(R.pc), y + 8, 5, 0, 7); c.fill(); c.lineWidth = 1;
    c.fillStyle = MUTE(); [0, 0.5, 1].forEach(v => c.fillText(String(v), X(v) - 4, y + 30));
    // Bayes factor on the Jeffreys scale (log10)
    y = 128; const lx = (l) => L + (Math.max(-2.5, Math.min(2.5, l)) + 2.5) / 5 * Wb; c.fillStyle = MUTE(); c.fillText(`${Tt('rapport de Bayes (log₁₀)', 'Bayes factor (log₁₀)')} · ← « ${Tt(...CLS[R.q][0])} » · « ${Tt(...CLS[R.q][1])} » →`, L, y - 6, Wb);
    [[-2.5, -2, '#c2185b'], [-2, -1, '#e57399'], [-1, -0.5, '#f3c1d1'], [-0.5, 0.5, '#e8e8e8'], [0.5, 1, '#c6dbef'], [1, 2, '#6baed6'], [2, 2.5, '#2171b5']].forEach(([a, b, col]) => { c.fillStyle = col; c.fillRect(lx(a), y, lx(b) - lx(a), 16); });
    c.fillStyle = 'rgba(0,0,0,.25)'; c.fillRect(lx(R.lbfLo), y + 6, Math.max(2, lx(R.lbfHi) - lx(R.lbfLo)), 4);
    c.fillStyle = INK(); c.beginPath(); c.moveTo(lx(R.lbf), y + 16); c.lineTo(lx(R.lbf) - 6, y + 26); c.lineTo(lx(R.lbf) + 6, y + 26); c.fill();
    c.strokeStyle = '#e8833a'; c.lineWidth = 2; c.beginPath(); c.moveTo(lx(R.lbfK), y - 2); c.lineTo(lx(R.lbfK), y + 18); c.stroke(); c.lineWidth = 1;
    c.fillStyle = MUTE(); [-2, -1, 0, 1, 2].forEach(v => c.fillText(String(v), lx(v) - 4, y + 38));
    const j = jeffreys(R.lbf); c.globalAlpha = 1; c.fillStyle = INK(); c.font = '600 13px Hanken Grotesk, sans-serif';
    c.fillText(R.out ? Tt('Conclusion : hors de vos hypothèses, pas de verdict.', 'Conclusion: outside your hypotheses, no verdict.') : j.none ? `${Tt('Conclusion', 'Conclusion')} : ${Tt('les données ne tranchent pas', 'the data do not decide')} (BF ≈ ${(10 ** R.lbf).toFixed(1)})`
      : `${Tt('Conclusion', 'Conclusion')} : ${Tt(...j.lev)} ${Tt('en faveur de', 'for')} « ${Tt(...CLS[R.q][j.side === 'yes' ? 1 : 0])} » (BF ≈ ${R.lbf > 0 ? (10 ** R.lbf).toFixed(1) : '1/' + (10 ** -R.lbf).toFixed(1)})`, 12, 196, W - 24);
    c.font = '11px Hanken Grotesk, sans-serif'; c.fillStyle = MUTE();
    c.fillText(`○ ${Tt('brute', 'raw')} · ● ${Tt('calibrée', 'calibrated')} · ${Tt('bande : bootstrap 10–90 %', 'band: bootstrap 10–90 %')} · ▲ ${Tt('apprenant', 'learner')} · │ ${Tt('voisins (ABC)', 'neighbours (ABC)')} ${R.n1}/${R.kk}`, 12, 216, W - 24);
    c.fillText(Tt('BF = [p / (1 − p)] / [π / (1 − π)] : de combien les données ont déplacé la balance, quelle que soit la proportion π de vos hypothèses.', 'BF = [p / (1 − p)] / [π / (1 − π)]: how far the data moved the balance, whatever the proportion π in your hypotheses.'), 12, 234, W - 24); }
  function drawReliab() { const cv = $('#sC'); if (!cv) return; const [c, W, H] = sizeCanvas(cv, 250); c.fillStyle = PANEL(); c.fillRect(0, 0, W, H); const R = S.my.res;
    c.fillStyle = INK(); c.font = '12px Hanken Grotesk, sans-serif'; c.fillText(Tt('Calibration (modèles de validation)', 'Calibration (validation models)'), 10, 16, W - 20);
    if (!R || !R.cls || R.n !== S.my.n) return; const s = Math.min(W - 60, H - 60), L = 40, Tp = 26, X = v => L + v * s, Y = v => Tp + s - v * s;
    c.strokeStyle = LINE(); c.strokeRect(L, Tp, s, s); c.setLineDash([4, 4]); c.beginPath(); c.moveTo(X(0), Y(0)); c.lineTo(X(1), Y(1)); c.stroke(); c.setLineDash([]);
    const nm = Math.max(1, ...R.bins.map(b => b.n)); c.fillStyle = '#2b8cbe'; R.bins.forEach(b => { if (!b.n) return; c.beginPath(); c.arc(X(b.pm), Y(b.fy), 3 + 6 * Math.sqrt(b.n / nm), 0, 7); c.fill(); });
    c.fillStyle = MUTE(); c.font = '10px Hanken Grotesk, sans-serif'; c.fillText(Tt('probabilité annoncée →', 'announced probability →'), L, Tp + s + 14); c.save(); c.translate(L - 8, Tp + s); c.rotate(-Math.PI / 2); c.fillText(Tt('fréquence réelle →', 'actual frequency →'), 0, 0); c.restore();
    c.fillText(`Brier ${R.brier.toFixed(3)} → ${Tt('calibré', 'calibrated')} ${R.brierC.toFixed(3)}`, L + s + 6 > W - 80 ? L : L + s + 8, L + s + 6 > W - 80 ? Tp + s + 28 : Tp + 20, 140); }
  function mOut() { const el = $('#mOut'); if (!el) return; const R = S.my.res; if (!R || R.n !== S.my.n) { el.innerHTML = ''; return; } const pc = (v) => `${Math.round(100 * v)} %`;
    el.innerHTML = R.cls ? `<table><tr><th>${T(...QN[R.q])}</th><th></th></tr>
      <tr><td>${T('distance aux modèles appris', 'distance to the training models')}</td><td>${R.out ? '<b class="bad">' + T('hors du nuage', 'out of the cloud') + '</b>' : T('dans le nuage', 'in the cloud')} (${T('seuil', 'threshold')} 95 %)</td></tr>
      <tr><td>p ${T('brute', 'raw')} · ${T('calibrée', 'calibrated')}</td><td>${pc(R.p)} · <b>${pc(R.pc)}</b> (bootstrap ${pc(R.lo)} – ${pc(R.hi)})</td></tr>
      <tr><td>π (${T('vos hypothèses', 'your hypotheses')})</td><td>${pc(R.pi)}</td></tr>
      <tr><td>log₁₀ BF ${T('(apprenant)', '(learner)')}</td><td><b>${R.lbf.toFixed(2)}</b> (${R.lbfLo.toFixed(2)} … ${R.lbfHi.toFixed(2)})</td></tr>
      <tr><td>log₁₀ BF ${T('(15 plus proches voisins, ABC)', '(15 nearest neighbours, ABC)')}</td><td>${R.lbfK.toFixed(2)}</td></tr></table>` :
      `<table><tr><td>v0</td><td><b>${R.p.toFixed(3)}</b> (${R.lo.toFixed(3)} – ${R.hi.toFixed(3)})</td></tr><tr><td>${T('distance aux modèles appris', 'distance to the training models')}</td><td>${R.out ? T('hors du nuage', 'out of the cloud') : T('dans le nuage', 'in the cloud')}</td></tr></table>`; }

  // ---------------------------------------------------------------- step 8: full-waveform inversion of the same data
  const NORMN = { l2: ['formes d\'onde (L2, amplitude ajustée)', 'waveforms (L2, amplitude fitted)'], ncc: ['corrélation normalisée par trace (sans amplitude)', 'normalised correlation per trace (no amplitude)'], tt: ['temps des premières arrivées', 'first-arrival times'] };
  const REGN = { none: ['aucune', 'none'], tikh: ['lissage (Tikhonov)', 'smoothing (Tikhonov)'], tv: ['variation totale (TV)', 'total variation (TV)'] };
  const LAMS = [0, 0.001, 0.003, 0.01, 0.03, 0.1, 0.3, 1];
  async function runFWI() { const R0 = S.fw.run; if (R0 && R0.going) return; const band = S.band, o = mObs(band); S.fw.stop = false;
    U().setStatus(Tt('FWI : modèle de départ (vitesse moyenne par le move-out des premières arrivées)…', 'FWI: starting model (mean velocity from the first-arrival move-out)…')); await tick();
    const v0 = S.fw.v0 > 0 ? S.fw.v0 : F.estimateV0(o.obs, band), c0 = F.startModel(v0);
    U().setStatus(Tt('FWI : estimation de la source (fréquence, temps origine, amplitude)…', 'FWI: source estimation (frequency, origin time, amplitude)…')); await tick();
    const src = S.fw.srcKnown ? myst().src : F.estimateSource(c0, o.obs, band), lam = S.fw.reg === 'none' ? 0 : S.fw.lam;
    const label = `${Tt(...NORMN[S.fw.norm]).split(' (')[0]} · ${Tt(...REGN[S.fw.reg]).split(' (')[0]}${lam ? ' λ=' + lam : ''} · ${band === 'high' ? Tt('haute fréq.', 'high freq.') : Tt('basse fréq.', 'low freq.')}${S.fw.srcKnown ? ' · ' + Tt('source connue', 'known source') : ''}`;
    const R = { band, v0, src, label, going: true, st: F.makeFWI({ band, obs: o.obs, norm: S.fw.norm, reg: S.fw.reg, lam, src, srcKnown: S.fw.srcKnown, c0 }) }; S.fw.run = R; drawFWI();
    for (let i = 0; i < S.fw.nit && !S.fw.stop; i++) { U().setStatus(`FWI : ${Tt('itération', 'iteration')} ${i + 1} / ${S.fw.nit}`); await tick(); const ok = R.st.step(); drawFWI(); if (!ok) break; }
    R.going = false; S.fw.hist.unshift({ c: Float64Array.from(R.st.c), c0, label, Jd: R.st.cur.Jd, it: R.st.it }); S.fw.hist = S.fw.hist.slice(0, 4);
    U().setStatus(R.st.stalled ? Tt('FWI arrêtée : plus de descente possible', 'FWI stopped: no more descent') : Tt('fait', 'done')); drawFWI(); drawHist(); }
  const dimg = (d, a = 0.3) => (i, j) => div(d[i + j * C.NX] / a);
  function drawFWI() { const cv = $('#sF'); if (!cv) return; const W0 = Math.max(200, cv.parentElement.clientWidth), ncol = W0 < 560 ? 2 : 3, mw = (W0 - 20 - (ncol - 1) * 10) / ncol, mh = mw * C.NZ / C.NX;
    const rowsN = Math.ceil(3 / ncol), [c, W, H] = sizeCanvas(cv, Math.round(rowsN * (mh + 22) + 200)); c.fillStyle = PANEL(); c.fillRect(0, 0, W, H); const R = S.fw.run;
    if (!R) { c.fillStyle = MUTE(); c.font = '12px Hanken Grotesk, sans-serif'; c.fillText(Tt('choisissez la norme et la régularisation, puis « Lancer la FWI »', 'choose the norm and the regularisation, then « Run the FWI »'), 12, 24, W - 24); return; }
    const st = R.st, dif = Float64Array.from(st.c, (v, k) => v - st.c0[k]);
    [[`${Tt('départ', 'start')} (v0 = ${R.v0})`, vimg(st.c0)], [`${Tt('modèle de la FWI', 'FWI model')} · ${st.it} it.`, vimg(st.c)], [`${Tt('FWI − départ', 'FWI − start')} · ${Tt('bleu : plus lent, orange : plus rapide', 'blue: slower, orange: faster')}`, dimg(dif)]].forEach(([lab, f], k) => {
      const x0 = 10 + (k % ncol) * (mw + 10), y0 = 6 + Math.floor(k / ncol) * (mh + 22); c.fillStyle = INK(); c.font = '11px Hanken Grotesk, sans-serif'; c.fillText(lab, x0, y0 + 10, mw); img(c, x0, y0 + 14, mw, mh, f); marks(c, x0, y0 + 14, mw, mh); });
    const y1 = 6 + rowsN * (mh + 22) + 6, hw = (W - 30) / 2, hh = H - y1 - 24, Hs = st.hist.map(h => h.Jd), mx = Math.max(...Hs, 1e-9);
    c.strokeStyle = LINE(); c.strokeRect(10, y1, hw, hh); c.strokeStyle = '#2b8cbe'; c.lineWidth = 2; c.beginPath(); Hs.forEach((v, k) => c[k ? 'lineTo' : 'moveTo'](10 + k / Math.max(1, Hs.length - 1) * hw, y1 + hh - v / mx * (hh - 6))); c.stroke(); c.lineWidth = 1;
    c.fillStyle = MUTE(); c.font = '11px Hanken Grotesk, sans-serif'; c.fillText(`${Tt('écart aux données', 'data misfit')} J/J₀ : ${Hs[Hs.length - 1].toFixed(3)} · ${R.label}`, 10, y1 + hh + 14, W - 20);
    const o = st.obs[0], sy = st.cur.syn[0], a = st.norm === 'l2' && st.cur.info.a ? st.cur.info.a : 1, mxs = o.map(tr => { let m = 1e-30; for (const v of tr) m = Math.max(m, Math.abs(v)); return m; });
    const syn = st.norm === 'l2' ? sy.map(tr => tr.map(v => v * a)) : sy.map((tr, q) => { const so = Math.sqrt(tr.reduce((s, v) => s + v * v, 0)) || 1, oo = Math.sqrt(o[q].reduce((s, v) => s + v * v, 0)); return tr.map(v => v * oo / so); });
    wiggles(c, 20 + hw, y1, hw, hh, o, INK(), mxs, 0.8); wiggles(c, 20 + hw, y1, hw, hh, syn, '#e8833a', mxs, 1);
    c.fillStyle = MUTE(); c.fillText(`★1 : ${Tt('observé (noir), FWI (orange)', 'observed (black), FWI (orange)')}`, 20 + hw, y1 - 2 + 12, hw); }
  function drawHist() { const cv = $('#sH'); if (!cv) return; const Hs = S.fw.hist, W0 = Math.max(200, cv.parentElement.clientWidth), ncol = W0 < 560 ? 2 : 4, mw = (W0 - 20 - (ncol - 1) * 10) / ncol, mh = mw * C.NZ / C.NX;
    const [c, W, H] = sizeCanvas(cv, Math.round(Math.max(1, Math.ceil(Math.max(1, Hs.length) / ncol)) * (mh + 36) + 30)); c.fillStyle = PANEL(); c.fillRect(0, 0, W, H);
    c.fillStyle = INK(); c.font = '12px Hanken Grotesk, sans-serif'; c.fillText(Tt('Vos dernières FWI (FWI − départ ; bleu : plus lent, orange : plus rapide) : l\'image change-t-elle avec la norme et λ ?', 'Your last FWIs (FWI − start; blue: slower, orange: faster): does the image change with the norm and λ?'), 10, 16, W - 20);
    if (!Hs.length) { c.fillStyle = MUTE(); c.font = '11px Hanken Grotesk, sans-serif'; c.fillText(Tt('aucune FWI pour l\'instant', 'no FWI yet'), 10, 36); return; }
    Hs.forEach((h, k) => { const x0 = 10 + (k % ncol) * (mw + 10), y0 = 26 + Math.floor(k / ncol) * (mh + 36); img(c, x0, y0, mw, mh, dimg(Float64Array.from(h.c, (v, q) => v - h.c0[q])));
      c.fillStyle = MUTE(); c.font = '10px Hanken Grotesk, sans-serif'; c.fillText(h.label, x0, y0 + mh + 12, mw); c.fillText(`J/J₀ = ${h.Jd.toFixed(3)} · ${h.it} it.`, x0, y0 + mh + 25, mw); }); }
  // ---------------------------------------------------------------- step 9: the truth
  function drawTruth() { const cv = $('#sT'); if (!cv) return; const W0 = Math.max(200, cv.parentElement.clientWidth), mw0 = Math.min(W0 * 0.45, 320); const [c, W, H] = sizeCanvas(cv, S.my.shown ? Math.round(mw0 * C.NZ / C.NX + 130) : 60); c.fillStyle = PANEL(); c.fillRect(0, 0, W, H); const p = myst();
    if (!S.my.shown) { c.fillStyle = MUTE(); c.font = '12px Hanken Grotesk, sans-serif'; c.fillText(Tt('Concluez d\'abord (BF, images de FWI), puis « Révéler le modèle ».', 'Conclude first (BF, FWI images), then « Reveal the model ».'), 12, 24, W - 24); return; }
    const v = C.velOf(p), mw = Math.min(W * 0.45, 320), mh = mw * C.NZ / C.NX, R = S.fw.run;
    c.fillStyle = INK(); c.font = '12px Hanken Grotesk, sans-serif'; c.fillText(`${Tt('Le vrai modèle', 'The true model')} n° ${S.my.n} : ${p.fam === 'base' ? Tt('famille de base', 'base family') : Tt(...FAMN[p.fam])}`, 10, 16, W - 20); img(c, 10, 24, mw, mh, vimg(v)); marks(c, 10, 24, mw, mh);
    if (R) { const d = Float64Array.from(v, (x, k) => x - R.st.c0[k]); c.fillStyle = MUTE(); c.font = '11px Hanken Grotesk, sans-serif'; c.fillText(`${Tt('vrai − départ de la dernière FWI', 'true − start of the last FWI')}`, mw + 24, 20, W - mw - 30); img(c, mw + 24, 24, Math.min(mw, W - mw - 34), Math.min(mw, W - mw - 34) * C.NZ / C.NX, dimg(d)); }
    const y = answersOf(p), lines = [`${Tt('objet', 'object')} : ${y.exists ? Tt('oui', 'yes') : Tt('non', 'no')}${p.fam === 'fast' ? ' (' + Tt('rapide !', 'fast!') + ')' : ''}`, y.exists && p.fam !== 'plume' ? `${Tt('forme', 'shape')} : ${y.shape ? Tt('carré', 'square') : Tt('rond', 'round')}` : '', y.exists ? `${Tt('bord', 'edge')} : ${y.edge ? Tt('lisse', 'smooth') : Tt('brutal', 'sharp')}` : '',
      `${Tt('discontinuité', 'discontinuity')} : ${y.disc ? Tt('lisse', 'smooth') : Tt('brutale', 'sharp')}`, `v0 = ${y.v0.toFixed(3)} · source f × ${p.src.f.toFixed(2)}, ${Tt('amplitude', 'amplitude')} × ${p.src.a.toFixed(2)}, t0 = ${p.src.t0.toFixed(1)}`].filter(Boolean);
    c.fillStyle = INK(); c.font = '12px Hanken Grotesk, sans-serif'; lines.forEach((s, k) => c.fillText(s, 10, 24 + mh + 18 + k * 16, W - 20)); }
  const answersOf = (p) => C.answers(p);

  // ---------------------------------------------------------------- controls (each block belongs to one or more steps: data-step)
  function ctl() { const R = rows(), nmax = Math.max(20, Math.round(0.8 * R.filter(r => S.tr.fams[r.fam]).length)); S.nTrain = Math.min(S.nTrain, nmax);
    const un = unseenFams(); if (!un.includes(S.unseen)) S.unseen = un[0] || null; const lamI = Math.max(0, LAMS.indexOf(S.fw.lam));
    const nAt = C.ATYPES.filter(t => S.at[t]).length, formN = { trace: ['trace par trace', 'trace by trace'], agg: ['moyennés', 'averaged'], both: ['les deux', 'both'] }[S.form];
    return `<h2>${T('SeLFiE : quels attributs regarder ?', 'SeLFiE: which attributes to look at?')}</h2>
      <div class="f"><label for="sq">${T('Question', 'Question')}</label><select id="sq">${Object.keys(QN).map(q => `<option value="${q}" ${q === S.q ? 'selected' : ''}>${Tt(...QN[q])}</option>`).join('')}</select></div>
      <div class="f"><label>${T('Fréquence de la source', 'Source frequency')}</label><div class="two">${['low', 'high'].map(b => `<label class="ck"><input type="radio" name="sband" value="${b}" ${S.band === b ? 'checked' : ''}> ${b === 'low' ? T('basse (λ ≈ 11 mailles)', 'low (λ ≈ 11 cells)') : T('haute (λ ≈ 7 mailles)', 'high (λ ≈ 7 cells)')}</label>`).join('')}</div></div>
      <p class="hint" data-step="0 1">${T('Cliquez sur un modèle de la galerie pour voir ses données.', 'Click a model of the gallery to see its data.')}</p>
      <div data-step="2"><div class="f"><label>${T('Attributs mesurés sur chaque trace', 'Attributes measured on each trace')}</label>
        <div class="row2" style="gap:6px"><button class="btn alt" data-aset="all">${T('tous', 'all')}</button><button class="btn alt" data-aset="classic">${T('les 3 classiques', 'the 3 classic ones')}</button><button class="btn alt" data-aset="none">${T('aucun', 'none')}</button></div>
        <div style="display:grid;gap:2px">${C.ATYPES.map(t => `<label class="ck"><input type="checkbox" data-at="${t}" ${S.at[t] ? 'checked' : ''}> <span style="color:${AC[t]}">■</span> ${T(...AN[t])}</label>`).join('')}</div></div>
      <div class="f"><label for="sform">${T('Comment les utiliser', 'How to use them')}</label><select id="sform"><option value="trace" ${S.form === 'trace' ? 'selected' : ''}>${Tt('trace par trace (16 par attribut)', 'trace by trace (16 per attribute)')}</option><option value="agg" ${S.form === 'agg' ? 'selected' : ''}>${Tt('moyennés : moyenne, tendance avec le déport, différence entre tirs', 'averaged: mean, trend with offset, difference between shots')}</option><option value="both" ${S.form === 'both' ? 'selected' : ''}>${Tt('les deux', 'both')}</option></select></div></div>
      <p class="hint" data-step="3 4 5 6 7">${T('Attributs', 'Attributes')} : ${nAt} ${T('types', 'types')}, ${Tt(...formN)} · ${T('Apprenant', 'Learner')} : ${S.learner === 'forest' ? Tt('forêt aléatoire', 'random forest') : Tt('linéaire', 'linear')} · ${T('Familles dans vos hypothèses', 'Families in your hypotheses')} : ${C.FAMS.all.filter(f => S.tr.fams[f]).length} / 4</p>
      <div data-step="3"><div class="f"><label>${T('Familles de modèles que vous jugez possibles', 'Families of models you consider possible')}</label><div style="display:grid;gap:2px">${C.FAMS.all.map(f => `<label class="ck"><input type="checkbox" data-fam="${f}" ${S.tr.fams[f] ? 'checked' : ''}> ${T(...FAMN[f])}</label>`).join('')}</div></div>
        <div class="f"><label for="spi">${T('Proportion de « oui » dans l\'apprentissage', 'Proportion of « yes » in the training')} : <b id="spiv">${S.tr.pi ? S.tr.pi + ' %' : Tt('comme tirée', 'as drawn')}</b></label><input id="spi" type="range" min="0" max="90" step="10" value="${S.tr.pi}"></div>
        <div class="f"><label for="srs">${T('Restriction (une hypothèse de plus)', 'Restriction (one more hypothesis)')}</label><select id="srs">${Object.entries(RESTR).map(([k, v]) => `<option value="${k}" ${k === S.tr.restr ? 'selected' : ''}>${Tt(...v[0])}</option>`).join('')}</select></div>
        <div class="f"><label for="sn">${T('Modèles d\'apprentissage', 'Training models')} ≤ <b id="snv">${S.nTrain}</b> (${T('peu de données ?', 'few data?')})</label><input id="sn" type="range" min="20" max="${nmax}" step="10" value="${S.nTrain}"></div></div>
      <div data-step="4"><div class="f"><label for="slr">${T('Apprenant', 'Learner')}</label><select id="slr"><option value="linear" ${S.learner === 'linear' ? 'selected' : ''}>${Tt('linéaire (logistique / ridge)', 'linear (logistic / ridge)')}</option><option value="forest" ${S.learner === 'forest' ? 'selected' : ''}>${Tt('forêt aléatoire (50 arbres)', 'random forest (50 trees)')}</option></select></div>
        <div class="row2"><button class="btn" id="srun">${T('Apprendre et tester', 'Train and test')}</button></div></div>
      <div data-step="5"><div class="f"><label>${T('Noyau d\'un attribut', 'Kernel of one attribute')}</label><div class="two" style="grid-template-columns:2fr 1fr 1fr">
        <select id="skt">${C.ATYPES.map(t => `<option value="${t}" ${t === S.kfeat.t ? 'selected' : ''}>${Tt(...AN[t])}</option>`).join('')}</select>
        <select id="sks">${[0, 1].map(s => `<option value="${s}" ${s === +S.kfeat.s ? 'selected' : ''}>★ ${s + 1}</option>`).join('')}</select>
        <select id="skq">${[...Array(8)].map((_, q) => `<option value="${q}" ${q === +S.kfeat.q ? 'selected' : ''}>▲ ${q + 1}</option>`).join('')}</select></div>
        <div class="row2"><button class="btn alt" id="sker">${T('Calculer le noyau', 'Compute the kernel')}</button></div></div></div>
      <div data-step="6"><div class="f"><label for="sun">${T('Famille jamais vue', 'Never-seen family')}</label>${un.length ? `<select id="sun">${un.map(f => `<option value="${f}" ${f === S.unseen ? 'selected' : ''}>${Tt(...FAMN[f])}</option>`).join('')}</select>` : `<p class="hint">${T('Toutes les familles sont dans vos hypothèses (étape 3).', 'All the families are in your hypotheses (step 3).')}</p>`}</div>
        <div class="row2"><button class="btn" id="srun6">${T('Apprendre et tester', 'Train and test')}</button></div></div>
      <div data-step="7 8 9"><div class="f"><label for="smn">${T('Modèle mystère n°', 'Mystery model no.')}</label><div class="two" style="grid-template-columns:1fr auto"><input id="smn" type="number" min="1" max="9999" step="1" value="${S.my.n}"><button class="btn alt" id="smr">${T('au hasard', 'random')}</button></div></div></div>
      <div data-step="7"><div class="row2"><button class="btn" id="sev">${T('Évaluer l\'hypothèse', 'Evaluate the hypothesis')}</button></div></div>
      <div data-step="8"><div class="f"><label for="fnm">${T('Norme (comment comparer les données)', 'Norm (how to compare the data)')}</label><select id="fnm">${Object.entries(NORMN).map(([k, v]) => `<option value="${k}" ${k === S.fw.norm ? 'selected' : ''}>${Tt(...v)}</option>`).join('')}</select></div>
        <div class="f"><label for="frg">${T('Régularisation', 'Regularisation')}</label><select id="frg">${Object.entries(REGN).map(([k, v]) => `<option value="${k}" ${k === S.fw.reg ? 'selected' : ''}>${Tt(...v)}</option>`).join('')}</select></div>
        <div class="f"><label for="flm">λ = <b id="flmv">${S.fw.lam}</b></label><input id="flm" type="range" min="0" max="${LAMS.length - 1}" step="1" value="${lamI}"></div>
        <div class="f"><label for="fv0">${T('Vitesse du modèle de départ v0', 'Starting-model velocity v0')} : <b id="fv0v">${S.fw.v0 > 0 ? S.fw.v0.toFixed(3) : Tt('estimée', 'estimated')}</b></label><input id="fv0" type="range" min="0" max="16" step="1" value="${S.fw.v0 > 0 ? Math.round((S.fw.v0 - 0.8) / 0.025) + 0 : 0}"></div>
        <label class="ck"><input type="checkbox" id="fsk" ${S.fw.srcKnown ? 'checked' : ''}> ${T('source connue (on triche)', 'known source (cheating)')}</label>
        <div class="f"><label for="fit">${T('Itérations', 'Iterations')} = <b id="fitv">${S.fw.nit}</b></label><input id="fit" type="range" min="5" max="40" step="5" value="${S.fw.nit}"></div>
        <div class="row2"><button class="btn" id="frun">${T('Lancer la FWI', 'Run the FWI')}</button><button class="btn alt" id="fstop">${T('Arrêter', 'Stop')}</button></div>
        <p class="hint">${T('Environ 1 s par itération. Même données, même bande que l\'étape 7.', 'About 1 s per iteration. Same data, same band as step 7.')}</p></div>
      <div data-step="9"><div class="row2"><button class="btn" id="srev">${S.my.shown ? T('Cacher le modèle', 'Hide the model') : T('Révéler le modèle', 'Reveal the model')}</button></div></div>
      <p class="hint">${T('Données précalculées : 2 bandes × (600 modèles de base + 3 familles × 160), 176 attributs chacun (560 ko). Noyaux, modèle mystère et FWI calculés en direct.', 'Precomputed data: 2 bands × (600 base models + 3 families × 160), 176 attributes each (560 kB). Kernels, mystery model and FWI computed live.')}</p>`; }
  function viewHTML() { return `<div class="sel-v"><div class="plot" data-step="0 1"><canvas id="sG"></canvas></div><div class="plot" data-step="1 2"><canvas id="sW"></canvas></div>
      <div class="plot" data-step="3"><canvas id="sP"></canvas></div>
      <div class="plot" data-step="4 6"><canvas id="sS"></canvas></div><div class="out" id="sOut" data-step="4 6"></div>
      <div class="plot" data-step="5"><canvas id="sI"></canvas></div><div class="sel-2" data-step="5"><div class="plot"><canvas id="sK"></canvas></div><div class="plot"><canvas id="sR"></canvas></div></div>
      <div class="plot" data-step="7"><canvas id="sM"></canvas></div><div class="sel-2" data-step="7 9"><div class="plot"><canvas id="sV"></canvas></div><div class="plot" data-step="7"><canvas id="sC"></canvas></div></div><div class="out" id="mOut" data-step="7 9"></div>
      <div class="plot" data-step="9"><canvas id="sT"></canvas></div>
      <div class="plot" data-step="8"><canvas id="sF"></canvas></div><div class="plot" data-step="8 9"><canvas id="sH"></canvas></div></div>`; }
  function style() { if ($('#selCSS')) return; const s = document.createElement('style'); s.id = 'selCSS';
    s.textContent = `.sel-v{display:grid;gap:10px}.sel-2{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(320px,100%),1fr));gap:10px}.sel-v .plot canvas{display:block;width:100%}#sG{cursor:pointer}.sel-v [hidden]{display:none!important}.sel-v .out{display:block}`; document.head.appendChild(s); }
  function show() { style(); if (!S.sel) S.sel = rows().find(r => r.fam === 'base' && r.y.exists);
    $('#view').className = 'view'; $('#view').innerHTML = viewHTML(); $('#vtitle').innerHTML = T('SeLFiE : quels attributs des données répondent à la question ?', 'SeLFiE: which attributes of the data answer the question?');
    const dl = $('#dl'); if (dl) dl.innerHTML = ''; U().setOut(''); U().applyStepFilter(U().curStep()); redraw(); showOut(); mOut(); }
  function redraw() { const k = U().curStep(), vis = (id) => { const e = $('#' + id); return e && !e.closest('[hidden]'); };
    const D = { sG: drawGallery, sW: drawGather, sP: drawPool, sS: drawResult, sI: drawImp, sK: drawKernel, sR: drawShare, sM: drawMyst, sV: drawVerdict, sC: drawReliab, sT: drawTruth, sF: drawFWI, sH: drawHist };
    for (const [id, f] of Object.entries(D)) if (vis(id)) f(); }
  function onStep() { U().rerender(); U().applyStepFilter(U().curStep()); redraw(); }
  function bind() { const on = (id, ev, fn) => { const el = $('#' + id); if (el) el[ev] = fn; }, busy = async (fn) => { if (S.busy) return; S.busy = true; try { await fn(); } finally { S.busy = false; } };
    on('sq', 'onchange', e => { S.q = e.target.value; S.res = null; redraw(); showOut(); });
    for (const el of document.querySelectorAll('[name=sband]')) el.onchange = () => { S.band = el.value; S.res = null; S.K = null; S.sel = null; S.my.res = null; U().rerender(); show(); };
    for (const el of document.querySelectorAll('[data-at]')) el.onchange = () => { S.at[el.dataset.at] = el.checked; };
    for (const el of document.querySelectorAll('[data-aset]')) el.onclick = () => { const m = el.dataset.aset; for (const t of C.ATYPES) S.at[t] = m === 'all' || (m === 'classic' && CLASSIC.includes(t)); for (const c of document.querySelectorAll('[data-at]')) c.checked = S.at[c.dataset.at]; };
    on('sform', 'onchange', e => { S.form = e.target.value; });
    for (const el of document.querySelectorAll('[data-fam]')) el.onchange = () => { S.tr.fams[el.dataset.fam] = el.checked; if (!C.FAMS.all.some(f => S.tr.fams[f])) { S.tr.fams.base = true; } U().rerender(); U().applyStepFilter(U().curStep()); drawPool(); };
    on('spi', 'oninput', e => { S.tr.pi = +e.target.value; $('#spiv').textContent = S.tr.pi ? S.tr.pi + ' %' : Tt('comme tirée', 'as drawn'); drawPool(); });
    on('srs', 'onchange', e => { S.tr.restr = e.target.value; drawPool(); });
    on('sn', 'oninput', e => { S.nTrain = +e.target.value; $('#snv').textContent = S.nTrain; drawPool(); });
    on('slr', 'onchange', e => { S.learner = e.target.value; });
    on('sun', 'onchange', e => { S.unseen = e.target.value; });
    on('skt', 'onchange', e => { S.kfeat.t = e.target.value; }); on('sks', 'onchange', e => { S.kfeat.s = +e.target.value; }); on('skq', 'onchange', e => { S.kfeat.q = +e.target.value; });
    on('srun', 'onclick', () => busy(run)); on('srun6', 'onclick', () => busy(run)); on('sker', 'onclick', () => busy(computeKernel)); on('sev', 'onclick', () => busy(evaluate));
    const setN = (n) => { S.my.n = Math.max(1, Math.min(9999, Math.round(n) || 1)); myst(); U().rerender(); U().applyStepFilter(U().curStep()); redraw(); mOut(); };
    on('smn', 'onchange', e => setN(+e.target.value)); on('smr', 'onclick', () => setN(1 + Math.floor(Math.random() * 9999)));
    on('fnm', 'onchange', e => { S.fw.norm = e.target.value; }); on('frg', 'onchange', e => { S.fw.reg = e.target.value; });
    on('flm', 'oninput', e => { S.fw.lam = LAMS[+e.target.value]; $('#flmv').textContent = S.fw.lam; });
    on('fv0', 'oninput', e => { const k = +e.target.value; S.fw.v0 = k ? 0.8 + 0.025 * k : 0; $('#fv0v').textContent = S.fw.v0 ? S.fw.v0.toFixed(3) : Tt('estimée', 'estimated'); });
    on('fsk', 'onchange', e => { S.fw.srcKnown = e.target.checked; }); on('fit', 'oninput', e => { S.fw.nit = +e.target.value; $('#fitv').textContent = S.fw.nit; });
    on('frun', 'onclick', () => busy(runFWI)); on('fstop', 'onclick', () => { S.fw.stop = true; });
    on('srev', 'onclick', () => { S.my.shown = !S.my.shown; U().rerender(); U().applyStepFilter(U().curStep()); drawTruth(); }); }
  // ---------------------------------------------------------------- the ten steps (text shown right above the figures of the step)
  function steps() { const P = (fr, en) => `<p>${T(fr, en)}</p>`, L = (items) => `<ul>${items.map(([fr, en]) => `<li>${T(fr, en)}</li>`).join('')}</ul>`;
    return [
      { title: Tt('Le principe', 'The idea'), html: P('Sous l\'Afrique et le Pacifique, deux grandes provinces de faible vitesse (LLVP) : thermiques ou chimiques ? Ici, une version simple qu\'on peut poser sur des modèles : un objet lent existe-t-il en profondeur ? Est-il carré ou rond, son bord est-il brutal ou lisse ? La discontinuité profonde est-elle brutale ou lisse ?', 'Under Africa and the Pacific, two large low-velocity provinces (LLVPs): thermal or chemical? Here, a simple version that can be asked on models: does a slow object exist at depth? Is it square or round, is its edge sharp or smooth? Is the deep discontinuity sharp or smooth?')
          + P('L\'imagerie (tomographie, FWI) répond par une image, et une image a toujours une forme : la régularisation en choisit une. SeLFiE pose la question autrement : quels attributs des données sont sensibles à la propriété cherchée, et quelle plausibilité les données donnent-elles à chaque hypothèse, même sans connaître la vitesse moyenne ni la source ? Vous suivrez les deux chemins sur les mêmes données (étapes 7 et 8).', 'Imaging (tomography, FWI) answers with an image, and an image always has a shape: the regularisation picks one. SeLFiE asks the question differently: which attributes of the data are sensitive to the property sought, and what plausibility do the data give to each hypothesis, even without knowing the mean velocity or the source? You will follow both paths on the same data (steps 7 and 8).')
          + P('Choisissez la question et la bande de fréquence à gauche, puis « Suivant ».', 'Choose the question and the frequency band on the left, then « Next ».') },
      { title: Tt('Les données', 'The data'), html: P('Ondes SH, deux tirs (★) et huit récepteurs (▲) en surface, 2 % de bruit. Pour chaque modèle, la vitesse moyenne, son gradient, les couches superficielles, la fréquence, l\'amplitude et le temps origine de la source changent : ce sont des inconnues gênantes.', 'SH waves, two shots (★) and eight receivers (▲) at the surface, 2 % noise. For each model, the mean velocity, its gradient, the shallow layers, the frequency, amplitude and origin time of the source change: they are nuisance unknowns.')
          + P('Cliquez sur les modèles de la galerie et comparez leurs sismogrammes. Qu\'est-ce qui change quand l\'objet est là ? Quand seule la vitesse moyenne change ? Pouvez-vous voir à l\'œil un bord lisse ?', 'Click the models of the gallery and compare their seismograms. What changes when the object is there? When only the mean velocity changes? Can you see a smooth edge by eye?') },
      { title: Tt('Les attributs', 'The attributes'), html: P('On ne compare pas les traces brutes (la source est inconnue) : on mesure sur chaque trace des attributs relatifs à la trace la plus proche du tir. Les temps sont pris par rapport à cette trace, les amplitudes et les fréquences sont des rapports.', 'We do not compare raw traces (the source is unknown): on each trace we measure attributes relative to the trace nearest the shot. Times are taken relative to that trace, amplitudes and frequencies are ratios.')
          + L([['Classiques : temps de première arrivée, amplitude, énergie tardive / précoce.', 'Classic: first-arrival time, amplitude, late / early energy.'], ['Autres : zigzags (passages par zéro), kurtosis, asymétrie, fréquence moyenne, énergies de la dérivée et de l\'intégrale, durée de la coda, temps de la plus forte arrivée tardive.', 'Others: zigzags (zero crossings), kurtosis, skewness, mean frequency, energies of the derivative and of the integral, coda duration, time of the strongest late arrival.'], ['Trace par trace (16 valeurs par attribut) ou moyennés sur les récepteurs (moyenne, tendance avec le déport, différence entre tirs).', 'Trace by trace (16 values per attribute) or averaged over the receivers (mean, trend with offset, difference between shots).']])
          + P('Choisissez votre jeu d\'attributs à gauche. Le trait rouge sur chaque trace est le pointé de la première arrivée.', 'Choose your set of attributes on the left. The red tick on each trace is the first-arrival pick.') },
      { title: Tt('Vos hypothèses', 'Your hypotheses'), html: P('Les modèles d\'apprentissage sont vos hypothèses : ce que vous jugez possible avant de regarder les données. Choisissez les familles de modèles, la proportion de « oui », une éventuelle restriction (par exemple « fond lent seulement »).', 'The training models are your hypotheses: what you consider possible before looking at the data. Choose the families of models, the proportion of « yes », a possible restriction (for instance « slow background only »).')
          + P('Toute plausibilité calculée plus loin est conditionnelle à ce choix. Une hypothèse trop étroite donne des réponses très sûres… et fausses dès que la Terre sort de ce cadre : vous le testerez aux étapes 6 et 7.', 'Every plausibility computed later is conditional on this choice. Too narrow a hypothesis gives very confident answers… which are wrong as soon as the Earth leaves that frame: you will test it in steps 6 and 7.') },
      { title: Tt('Apprendre et tester', 'Train and test'), html: P('Un apprenant (linéaire ou forêt aléatoire) apprend à prédire la réponse à partir des attributs. On le teste sur des modèles de validation qu\'il n\'a pas vus, tirés des mêmes hypothèses.', 'A learner (linear or random forest) learns to predict the answer from the attributes. It is tested on validation models it has not seen, drawn from the same hypotheses.')
          + L([['Comparez la réussite au hasard (classe majoritaire).', 'Compare the accuracy with chance (majority class).'], ['Chaque point est un modèle : sa probabilité prédite, rangé selon la vraie réponse. Rouge : erreur.', 'Each dot is a model: its predicted probability, sorted by the true answer. Red: wrong.'], ['Essayez les 3 attributs classiques puis tous ; basse puis haute fréquence ; moins de modèles d\'apprentissage.', 'Try the 3 classic attributes, then all; low then high frequency; fewer training models.']]) },
      { title: Tt('Quels attributs comptent', 'Which attributes matter'), html: P('Importance par permutation : de combien l\'erreur augmente si l\'on mélange un attribut entre les modèles de validation. Le noyau d\'un attribut (δF = ∫ K δc dx) dit où dans le modèle il est sensible : une directe, une adjointe, en dérivant l\'attribut lui-même.', 'Permutation importance: how much the error grows when one attribute is shuffled between the validation models. The kernel of an attribute (δF = ∫ K δc dx) says where in the model it is sensitive: one forward, one adjoint, by differentiating the attribute itself.')
          + L([['Les attributs importants regardent-ils la région cible (cadre jaune) ?', 'Do the important attributes look at the target region (yellow frame)?'], ['Les zigzags ne sont pas dérivables : leur noyau est nul presque partout. Peuvent-ils quand même être importants ? Pourquoi ?', 'Zigzags are not differentiable: their kernel is zero almost everywhere. Can they still be important? Why?']]) },
      { title: Tt('Familles jamais vues', 'Never-seen families'), html: P('Testez l\'apprenant sur une famille qui n\'est pas dans vos hypothèses : panache posé sur la discontinuité, deux petits objets, forte hétérogénéité superficielle. Le drapeau « ne sait pas » (gris) signale les modèles dont les attributs sont loin de tout ce qui a été appris.', 'Test the learner on a family that is not in your hypotheses: plume resting on the discontinuity, two small objects, strong shallow heterogeneity. The « don\'t know » flag (grey) marks the models whose attributes are far from everything learned.')
          + P('Puis ajoutez cette famille à vos hypothèses (étape 3) et recommencez : qu\'est-ce qui change ?', 'Then add this family to your hypotheses (step 3) and start again: what changes?') },
      { title: Tt('Le modèle mystère', 'The mystery model'), html: P('Voici les données d\'un modèle caché. Il peut venir de n\'importe quelle famille, y compris d\'une famille surprise qui n\'est dans aucune hypothèse. Quatre vérifications avant de conclure :', 'Here are the data of a hidden model. It can come from any family, including a surprise family that is in no hypothesis. Four checks before concluding:')
          + `<ol><li>${T('Dans le nuage ? Si ses attributs sont plus loin de vos modèles que 95 % des validations, aucune probabilité n\'a de sens : élargissez vos hypothèses.', 'In the cloud? If its attributes are farther from your models than 95 % of the validation models, no probability makes sense: widen your hypotheses.')}</li>
            <li>${T('Rapport de Bayes BF = [p/(1 − p)] / [π/(1 − π)] : de combien les données ont déplacé la balance. Échelle de Jeffreys : BF < 3 pas d\'indice, 3 à 10 modéré, au-delà de 10 fort.', 'Bayes factor BF = [p/(1 − p)] / [π/(1 − π)]: how far the data moved the balance. Jeffreys scale: BF < 3 no evidence, 3 to 10 moderate, above 10 strong.')}</li>
            <li>${T('Calibration : parmi les modèles où l\'apprenant annonce 80 %, environ 80 % doivent être « oui » (points sur la diagonale). On corrige p par une calibration de Platt, et l\'intervalle vient du bootstrap.', 'Calibration: among the models where the learner announces 80 %, about 80 % must be « yes » (dots on the diagonal). p is corrected by Platt calibration, and the interval comes from the bootstrap.')}</li>
            <li>${T('Robustesse : changez d\'attributs, de bande, d\'hypothèses. Le rapport de Bayes par voisins (ABC, trait orange) est un second avis indépendant de l\'apprenant. Une conclusion qui change avec le regard n\'est pas une conclusion.', 'Robustness: change attributes, band, hypotheses. The neighbour Bayes factor (ABC, orange tick) is a second opinion independent of the learner. A conclusion that changes with the point of view is not a conclusion.')}</li></ol>` },
      { title: Tt('La FWI des mêmes données', 'The FWI of the same data'), html: P('Maintenant l\'imagerie : une inversion de formes d\'onde (L-BFGS, gradient adjoint) des mêmes sismogrammes. Le modèle de départ est 1-D ; sa vitesse et la source (fréquence, temps origine, amplitude) sont estimées à partir des données, comme pour de vraies données.', 'Now imaging: a full-waveform inversion (L-BFGS, adjoint gradient) of the same seismograms. The starting model is 1-D; its velocity and the source (frequency, origin time, amplitude) are estimated from the data, as for real data.')
          + L([['Changez la norme : formes d\'onde, corrélation sans amplitude, temps des premières arrivées. Que voit chacune ?', 'Change the norm: waveforms, correlation without amplitude, first-arrival times. What does each see?'], ['Changez la régularisation et λ : le bord de l\'objet paraît-il lisse ou brutal ? Est-ce la Terre ou λ ?', 'Change the regularisation and λ: does the edge of the object look smooth or sharp? Is it the Earth or λ?'], ['Les quatre dernières FWI restent affichées pour les comparer.', 'The last four FWIs stay on display for comparison.']]) },
      { report: true, chip: '✎', title: Tt('Conclure', 'Conclude'), html: P('Écrivez d\'abord votre conclusion : quelle hypothèse est plausible, avec quel rapport de Bayes, sous quelles hypothèses ? Que montrent les images de FWI, et qu\'est-ce qui dans ces images vient de la régularisation ? Puis révélez le modèle.', 'Write your conclusion first: which hypothesis is plausible, with which Bayes factor, under which hypotheses? What do the FWI images show, and what in these images comes from the regularisation? Then reveal the model.')
          + `<h3>${T('Pour le compte rendu', 'For the report')}</h3>` + L([['Pour chaque question, la meilleure combinaison (attributs, bande, moyenne) et sa fiabilité. Laquelle est sans espoir avec ces données, et pourquoi ?', 'For each question, the best combination (attributes, band, averaging) and its reliability. Which one is hopeless with these data, and why?'],
            ['Sur trois modèles mystères : votre rapport de Bayes, la vérité, et ce que la FWI montrait. Une fois au moins, l\'image de FWI suggère-t-elle une forme ou un bord que les données ne justifient pas ?', 'On three mystery models: your Bayes factor, the truth, and what the FWI showed. At least once, does the FWI image suggest a shape or an edge that the data do not justify?'],
            ['Un modèle « hors du nuage » : qu\'auriez-vous dû ajouter à vos hypothèses ?', 'A model « out of the cloud »: what should you have added to your hypotheses?']]) }]; }
  function guide(c) { const T = c.T;
    return `<h3>${T('Objectif', 'Goal')}</h3><p>${T('Répondre à une question sur la Terre (existence, forme, netteté d\'un objet ou d\'une discontinuité) sans passer par une image : choisir les attributs des données sensibles à la propriété, puis donner la plausibilité de chaque hypothèse. Comparer avec ce que montre une inversion de formes d\'onde des mêmes données.', 'Answer a question about the Earth (existence, shape, sharpness of an object or a discontinuity) without going through an image: choose the attributes of the data sensitive to the property, then give the plausibility of each hypothesis. Compare with what a waveform inversion of the same data shows.')}</p>
      <h3>${T('Rappel', 'Reminder')}</h3><ul>
      <li>${T('Bayes : p(H | d) / p(non H | d) = BF × p(H) / p(non H). L\'apprenant donne p(H | d) sous vos hypothèses ; le rapport de Bayes enlève l\'effet de la proportion π des hypothèses.', 'Bayes: p(H | d) / p(not H | d) = BF × p(H) / p(not H). The learner gives p(H | d) under your hypotheses; the Bayes factor removes the effect of the proportion π of the hypotheses.')}</li>
      <li>${T('Une probabilité n\'est utile que calibrée (diagramme de fiabilité) et que si les données ressemblent aux modèles appris (contrôle « dans le nuage »).', 'A probability is only useful if calibrated (reliability diagram) and if the data look like the training models (the « in the cloud » check).')}</li>
      <li>${T('FWI : minimiser J(c) = écart aux données + λ R(c). Le terme R choisit, parmi les modèles qui expliquent les données, celui qu\'on affiche : lisse pour Tikhonov, par morceaux pour la variation totale.', 'FWI: minimise J(c) = data misfit + λ R(c). The term R chooses, among the models that explain the data, the one that is displayed: smooth for Tikhonov, piecewise for total variation.')}</li></ul>
      <h3>${T('Sources', 'Sources')}</h3><ul>
      <li>T. Franken, J. J. Armitage, N. Fuji, A. Fournier (2020), ${T('Seismic wave-based constraints on geodynamical processes: an application to partial melting beneath the Réunion island', 'Seismic wave-based constraints on geodynamical processes: an application to partial melting beneath the Réunion island')}, <i>Geochemistry, Geophysics, Geosystems</i> 21.</li>
      <li>N. Fuji, J.-A. Olive, J. Hernlund (2023), Editorial: Collaborative exploration of Earth's deep interiors (CLEEDI), <i>Frontiers in Earth Science</i> 11:1220375. ${T('Ateliers CLEEDI 2021, 2023, 2025 et 2026.', 'CLEEDI workshops 2021, 2023, 2025 and 2026.')}</li>
      <li>${T('Projet MuseSeLFiE (IPGP, équipe Sismologie).', 'MuseSeLFiE project (IPGP, Seismology team).')}</li></ul>
      <p class="hint">${T('Tout est synthétique (bruit de 2 %). Le jeu de données est produit par lab-selfie-core.js, le même code que celui du navigateur ; la FWI par lab-selfie-fwi.js (gradient adjoint vérifié par différences finies).', 'Everything is synthetic (2 % noise). The data set is produced by lab-selfie-core.js, the same code as in the browser; the FWI by lab-selfie-fwi.js (adjoint gradient checked by finite differences).')}</p>`; }

  window.LabSelfie = { ctl, bind, show, redraw, guide, steps, onStep, state: S };
})();
