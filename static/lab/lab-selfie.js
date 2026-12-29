// flexOPT Lab — task 8: SeLFiE (learning which data features are sensitive, and comparing with kernels). Claude-authored.
// Uses window.SelfieCore (lab-selfie-core.js), window.SELFIE_DATA (lab-selfie-data.js) and window.LabUI from lab-ui.js.
(function () {
  'use strict';
  const C = window.SelfieCore, $ = (s, r = document) => r.querySelector(s);
  const U = () => window.LabUI, T = (a, b) => U().T(a, b), Tt = (a, b) => U().Tt(a, b);
  const tick = () => new Promise(r => setTimeout(r, 0));
  const FAMN = { layers: ['couches planes', 'flat layers'], layersDisc: ['couches + disque', 'layers + disc'], dip: ['interface pentée', 'dipping interface'], smooth: ['champ lisse aléatoire', 'smooth random field'], lvl: ['couche lente cachée', 'hidden low-velocity layer'] };
  const FTN = { t1: ['temps de 1ʳᵉ arrivée', 'first-arrival time'], amp: ['amplitude maximale (log)', 'peak amplitude (log)'], late: ['énergie tardive / précoce (log)', 'late / early energy (log)'] };
  const TGN = { vs: ['vitesse proche de la surface (lignes 0–6)', 'near-surface velocity (rows 0–6)'], vd: ['vitesse profonde (lignes 18–27)', 'deep velocity (rows 18–27)'], zc: ['profondeur du plus fort contraste (mailles)', 'depth of the strongest contrast (cells)'], lat: ['hétérogénéité latérale (écart-type relatif)', 'lateral heterogeneity (relative std)'] };
  const FTC = { t1: '#ff5c8a', amp: '#2b8cbe', late: '#1a8f5a' };
  const S = { rows: null, fams: { layers: true, layersDisc: true }, ft: { t1: true, amp: true, late: true }, tg: 'vd', learner: 'forest', unseen: 'dip', sel: null,
    res: null, kfeat: { t: 't1', s: 0, q: 7 }, K: null, busy: false };

  // ---------------------------------------------------------------- colours and canvases (the CSS variables use light-dark(): read rendered elements)
  const INK = () => getComputedStyle(document.body).color, PANEL = () => { const e = $('.sel-v .plot'); return e ? getComputedStyle(e).backgroundColor : '#f3f6fa'; },
    LINE = () => { const e = $('.sel-v .plot'); return e ? getComputedStyle(e).borderTopColor : '#d5dde8'; }, MUTE = () => { const e = $('.ctl p.hint'); return e ? getComputedStyle(e).color : '#5a6678'; };
  function sizeCanvas(cv, h) { const w = Math.max(200, cv.parentElement.clientWidth), d = window.devicePixelRatio || 1; cv.width = Math.round(w * d); cv.height = Math.round(h * d); cv.style.height = h + 'px'; const c = cv.getContext('2d'); c.setTransform(d, 0, 0, d, 0, 0); return [c, w, h]; }
  const SEQ = [[13, 8, 135], [126, 3, 168], [204, 71, 120], [248, 149, 64], [240, 249, 33]];
  const seq = (t) => { t = Math.min(1, Math.max(0, t)) * (SEQ.length - 1); const i = Math.min(SEQ.length - 2, Math.floor(t)), f = t - i; return SEQ[i].map((a, k) => Math.round(a + f * (SEQ[i + 1][k] - a))); };
  const div = (t) => { t = Math.max(-1, Math.min(1, t)); return t < 0 ? [255 + t * (255 - 43), 255 + t * (255 - 140), 255 + t * (255 - 190)] : [255, 255 - t * (255 - 200), 255 - t * (255 - 92)]; };
  function img(c, x0, y0, w, h, f) { const N = C.NX, M = C.NZ, im = c.createImageData(N, M); for (let j = 0; j < M; j++) for (let i = 0; i < N; i++) { const col = f(i, j), q = (j * N + i) * 4; im.data[q] = col[0]; im.data[q + 1] = col[1]; im.data[q + 2] = col[2]; im.data[q + 3] = 255; }
    const t = document.createElement('canvas'); t.width = N; t.height = M; t.getContext('2d').putImageData(im, 0, 0); c.imageSmoothingEnabled = false; c.drawImage(t, x0, y0, w, h); c.imageSmoothingEnabled = true; }
  function marks(c, x0, y0, w, h, shot, rec) { const sx = w / C.NX, sz = h / C.NZ;
    for (const [q, [i, j]] of C.SHOTS.entries()) { if (shot != null && shot !== q) continue; c.fillStyle = '#ff2d7a'; c.font = `${Math.max(9, sx * 3)}px sans-serif`; c.fillText('★', x0 + (i + 0.5) * sx - 5, y0 + (j + 1) * sz); }
    for (const [q, [i, j]] of C.RECS.entries()) { if (rec != null && rec !== q) continue; c.fillStyle = '#8fd3ff'; c.beginPath(); c.moveTo(x0 + (i + 0.5) * sx, y0 + (j + 0.2) * sz); c.lineTo(x0 + (i + 0.5) * sx - 3, y0 + (j + 1.2) * sz); c.lineTo(x0 + (i + 0.5) * sx + 3, y0 + (j + 1.2) * sz); c.fill(); } }

  // ---------------------------------------------------------------- gallery of the families, and one gather
  const velCache = {}; const vel = (fam, seed) => velCache[fam + seed] || (velCache[fam + seed] = C.modelVel(fam, seed));
  function drawGallery() { const cv = $('#sG'); if (!cv) return; const fams = [...C.FAMS.train, ...C.FAMS.unseen], col = fams.length, W0 = Math.max(200, cv.parentElement.clientWidth), tw = (W0 - 20) / col - 8, th = tw * C.NZ / C.NX, [c, W, H] = sizeCanvas(cv, Math.round(34 + 3 * (th + 6) + 18));
    c.fillStyle = PANEL(); c.fillRect(0, 0, W, H); cv._hits = [];
    fams.forEach((fam, a) => { const x0 = 10 + a * (tw + 8), ex = S.rows.filter(r => r.fam === fam).slice(0, 3); c.fillStyle = C.FAMS.train.includes(fam) ? INK() : '#c2185b'; c.font = '600 12px Hanken Grotesk, sans-serif';
      c.fillText(Tt(...FAMN[fam]), x0, 14); c.fillStyle = MUTE(); c.font = '11px Hanken Grotesk, sans-serif'; c.fillText(C.FAMS.train.includes(fam) ? Tt('apprentissage', 'training') : Tt('jamais vue', 'never seen'), x0, 27);
      ex.forEach((r, b) => { const y0 = 34 + b * (th + 6), v = vel(fam, r.seed); img(c, x0, y0, tw, th, (i, j) => seq((v[i + j * C.NX] - 0.7) / 1.1));
        if (S.sel && S.sel.seed === r.seed) { c.strokeStyle = '#ffd54a'; c.lineWidth = 3; c.strokeRect(x0 - 1, y0 - 1, tw + 2, th + 2); } cv._hits.push([x0, y0, tw, th, r]); }); });
    c.fillStyle = MUTE(); c.font = '11px Hanken Grotesk, sans-serif'; c.fillText(Tt('vitesse 0,7 → 1,8 · cliquer un modèle pour voir ses données', 'velocity 0.7 → 1.8 · click a model to see its data'), 10, H - 6);
    cv.onclick = (ev) => { const R = cv.getBoundingClientRect(), x = ev.clientX - R.left, y = ev.clientY - R.top; for (const [x0, y0, w, h, r] of cv._hits) if (x >= x0 && x <= x0 + w && y >= y0 && y <= y0 + h) { S.sel = r; drawGallery(); drawGather(); return; } }; }
  function drawGather() { const cv = $('#sW'); if (!cv) return; const [c, W, H] = sizeCanvas(cv, 280); c.fillStyle = PANEL(); c.fillRect(0, 0, W, H); const r = S.sel; if (!r) return;
    const v = vel(r.fam, r.seed), f = C.forward(v, false), mw = 150, mh = mw * C.NZ / C.NX;
    img(c, 10, 30, mw, mh, (i, j) => seq((v[i + j * C.NX] - 0.7) / 1.1)); marks(c, 10, 30, mw, mh);
    c.fillStyle = INK(); c.font = '12px Hanken Grotesk, sans-serif'; c.fillText(Tt(...FAMN[r.fam]), 10, 20);
    const y = r.y; c.fillStyle = MUTE(); [`vs = ${y.vs.toFixed(2)}`, `vd = ${y.vd.toFixed(2)}`, `zc = ${y.zc}`, `lat = ${y.lat.toFixed(3)}`].forEach((s, k) => c.fillText(s, 10, 30 + mh + 16 + k * 15));
    const pw = (W - mw - 40) / 2; f.fw.forEach((fw, s) => { const x0 = mw + 30 + s * pw, top = 24, h = H - 46, n = fw.traces[0].length; c.fillStyle = INK(); c.fillText(`★ ${s + 1}`, x0, 16);
      fw.traces.forEach((tr, q) => { let mx = 1e-30; for (const a of tr) mx = Math.max(mx, Math.abs(a)); const xc = x0 + (q + 0.5) * (pw - 10) / 8, sc = 0.45 * (pw - 10) / 8 / mx, tf = C.traceFeatures(tr, C.rng(1), 0);
        c.strokeStyle = INK(); c.lineWidth = 0.8; c.beginPath(); for (let k = 0; k < n; k++) { const yy = top + k / n * h; c[k ? 'lineTo' : 'moveTo'](xc + tr[k] * sc, yy); } c.stroke();
        const y1 = top + tf.k1 / n * h; c.strokeStyle = FTC.t1; c.lineWidth = 2; c.beginPath(); c.moveTo(xc - 6, y1); c.lineTo(xc + 6, y1); c.stroke(); });
      c.fillStyle = MUTE(); c.fillText(Tt('temps ↓', 'time ↓'), x0, H - 6); }); }

  // ---------------------------------------------------------------- training, validation, never-seen family
  function activeFeat() { return C.FEAT_NAMES.map((f, k) => [f, k]).filter(([f]) => S.ft[f.t]).map(([, k]) => k); }
  async function run() { const keep = activeFeat(); if (!keep.length) return U().setStatus(Tt('choisissez au moins un type de caractéristique', 'choose at least one feature type'));
    const fams = C.FAMS.train.filter(f => S.fams[f]); if (!fams.length) return U().setStatus(Tt('choisissez au moins une famille', 'choose at least one family'));
    U().setStatus(Tt('apprentissage…', 'training…')); await tick();
    const pick = (r) => keep.map(k => r.x[k]), rr = C.rng(11), tr = S.rows.filter(r => fams.includes(r.fam)).map(r => ({ r, u: rr() }));
    const A = tr.filter(z => z.u < 0.8).map(z => z.r), V = tr.filter(z => z.u >= 0.8).map(z => z.r), Uf = S.rows.filter(r => r.fam === S.unseen);
    const sc = C.scaler(A.map(pick)), XA = A.map(r => sc(pick(r))), XV = V.map(r => sc(pick(r))), XU = Uf.map(r => sc(pick(r))), tg = S.tg;
    const yA = A.map(r => r.y[tg]), yV = V.map(r => r.y[tg]), yU = Uf.map(r => r.y[tg]);
    const model = S.learner === 'forest' ? C.fitForest(XA, yA) : C.fitRidge(XA, yA, 3); await tick();
    U().setStatus(Tt('importance par permutation…', 'permutation importance…')); await tick();
    const pi = C.permImportance(model, XV, yV);
    const dV = XV.map(x => C.knnDist(XA, x)).sort((a, b) => a - b), thr = dV[Math.floor(0.95 * (dV.length - 1))];
    const pV = XV.map(model.predict), pU = XU.map(model.predict), flag = XU.map(x => C.knnDist(XA, x) > thr);
    const mean = yA.reduce((a, b) => a + b, 0) / yA.length, sd = Math.sqrt(yV.reduce((s, v) => s + (v - mean) ** 2, 0) / yV.length);
    const conf = pU.map((_, i) => i).filter(i => !flag[i]);
    S.res = { keep, tg, yV, pV, yU, pU, flag, imp: pi.imp, base: pi.base, sd, nA: A.length, nV: V.length, rU: C.rmse(pU, yU), rUc: C.rmse(conf.map(i => pU[i]), conf.map(i => yU[i])), nFlag: flag.filter(Boolean).length };
    U().setStatus(Tt('fait', 'done')); drawScatter(); drawImp(); drawShare(); showOut(); }

  function drawScatter() { const cv = $('#sS'); if (!cv) return; const [c, W, H] = sizeCanvas(cv, 320); c.fillStyle = PANEL(); c.fillRect(0, 0, W, H); const R = S.res; if (!R) { c.fillStyle = MUTE(); c.fillText(Tt('lancez l\'apprentissage', 'run the training'), 20, 30); return; }
    const all = [...R.yV, ...R.pV, ...R.yU, ...R.pU]; let lo = Math.min(...all), hi = Math.max(...all); const pd = 0.05 * (hi - lo || 1); lo -= pd; hi += pd;
    const L = 48, B = 36, Tp = 22, Rr = 12, X = v => L + (v - lo) / (hi - lo) * (W - L - Rr), Y = v => H - B - (v - lo) / (hi - lo) * (H - B - Tp);
    c.strokeStyle = LINE(); c.strokeRect(L, Tp, W - L - Rr, H - B - Tp); c.beginPath(); c.moveTo(X(lo), Y(lo)); c.lineTo(X(hi), Y(hi)); c.stroke();
    c.fillStyle = MUTE(); c.font = '11px Hanken Grotesk, sans-serif'; for (let k = 0; k <= 4; k++) { const v = lo + (hi - lo) * k / 4; c.fillText(v.toPrecision(3), X(v) - 10, H - B + 14); c.fillText(v.toPrecision(3), 4, Y(v) + 4); }
    c.fillText(Tt('vrai', 'true') + ' : ' + Tt(...TGN[R.tg]), L, H - 6); c.save(); c.translate(12, Tp + 150); c.rotate(-Math.PI / 2); c.fillText(Tt('prédit', 'predicted'), 0, 0); c.restore();
    R.yV.forEach((y, i) => { c.fillStyle = 'rgba(43,140,190,.75)'; c.beginPath(); c.arc(X(y), Y(R.pV[i]), 3.2, 0, 7); c.fill(); });
    R.yU.forEach((y, i) => { if (R.flag[i]) { c.strokeStyle = '#999'; c.lineWidth = 1.2; c.beginPath(); c.arc(X(y), Y(R.pU[i]), 4, 0, 7); c.stroke(); c.fillStyle = '#999'; c.font = '10px sans-serif'; c.fillText('?', X(y) + 4, Y(R.pU[i]) - 3); }
      else { c.fillStyle = 'rgba(232,131,58,.9)'; c.beginPath(); c.rect(X(y) - 3, Y(R.pU[i]) - 3, 6, 6); c.fill(); } });
    c.font = '12px Hanken Grotesk, sans-serif'; c.fillStyle = '#2b8cbe'; c.fillText('● ' + Tt('validation (familles apprises)', 'validation (learned families)'), L + 6, Tp + 14);
    c.fillStyle = '#e8833a'; c.fillText('■ ' + Tt(...FAMN[S.unseen]) + ' (' + Tt('jamais vue', 'never seen') + ')', L + 6, Tp + 30); c.fillStyle = '#888'; c.fillText('○? ' + Tt('« ne sait pas »', '« don\'t know »'), L + 6, Tp + 46); }
  function drawImp() { const cv = $('#sI'); if (!cv) return; const [c, W, H] = sizeCanvas(cv, 320); c.fillStyle = PANEL(); c.fillRect(0, 0, W, H); const R = S.res; if (!R) return;
    const groups = C.FTYPES.filter(t => S.ft[t]), mx = Math.max(1e-12, ...R.imp), L = 40, B = 46, Tp = 26, gw = (W - L - 10) / groups.length;
    c.fillStyle = INK(); c.font = '12px Hanken Grotesk, sans-serif'; c.fillText(Tt('Importance par permutation (hausse de l\'erreur)', 'Permutation importance (rise of the error)'), L, 16);
    groups.forEach((t, a) => { const x0 = L + a * gw; c.fillStyle = FTC[t]; c.fillText(Tt(...FTN[t]), x0 + 4, H - 8);
      for (let s = 0; s < 2; s++) for (let q = 0; q < 8; q++) { const k = C.FEAT_NAMES.findIndex(f => f.t === t && f.s === s && f.q === q), ii = R.keep.indexOf(k); if (ii < 0) continue;
        const v = Math.max(0, R.imp[ii]), bw = (gw - 16) / 17, x = x0 + 4 + (s * 8 + q + s) * bw, h = v / mx * (H - B - Tp);
        c.fillStyle = s ? FTC[t] + 'aa' : FTC[t]; c.fillRect(x, H - B - h, bw - 1, h); }
      c.fillStyle = MUTE(); c.font = '10px Hanken Grotesk, sans-serif'; c.fillText('★1 ▲1→8', x0 + 4, H - B + 12); c.fillText('★2 ▲1→8', x0 + 4 + 9 * (gw - 16) / 17, H - B + 12); c.font = '12px Hanken Grotesk, sans-serif'; }); }

  // ---------------------------------------------------------------- kernels: one feature, and kernel share in the target region against importance
  async function computeKernel() { const f = S.kfeat, k = C.FEAT_NAMES.findIndex(z => z.t === f.t && z.s === +f.s && z.q === +f.q); U().setStatus(Tt('noyau (une directe, une adjointe)…', 'kernel (one forward, one adjoint)…')); await tick();
    S.K = { k, K: C.featureKernel(C.refVel(), k) }; U().setStatus(Tt('fait', 'done')); drawKernel(); }
  function drawKernel() { const cv = $('#sK'); if (!cv) return; const [c, W, H] = sizeCanvas(cv, 300); c.fillStyle = PANEL(); c.fillRect(0, 0, W, H); if (!S.K) { c.fillStyle = MUTE(); c.fillText(Tt('choisissez une caractéristique et calculez son noyau', 'choose a feature and compute its kernel'), 20, 30); return; }
    const f = C.FEAT_NAMES[S.K.k], K = S.K.K; let am = 0; for (const v of K) am = Math.max(am, Math.abs(v)); const w = W - 20, h = w * C.NZ / C.NX, hh = Math.min(h, H - 50), ww = hh * C.NX / C.NZ;
    img(c, 10, 28, ww, hh, (i, j) => div(K[i + j * C.NX] / am / 0.5)); marks(c, 10, 28, ww, hh, f.s, f.q);
    if (C.REGION[S.tg]) { const [a, b] = C.REGION[S.tg]; c.strokeStyle = '#ffd54a'; c.setLineDash([5, 4]); c.lineWidth = 2; c.strokeRect(10, 28 + a * hh / C.NZ, ww, (b - a) * hh / C.NZ); c.setLineDash([]); }
    c.fillStyle = INK(); c.font = '12px Hanken Grotesk, sans-serif'; c.fillText(`∂(${Tt(...FTN[f.t])})/∂c · ★${f.s + 1} ▲${f.q + 1} · ${Tt('modèle de référence à deux couches', 'two-layer reference model')}`, 10, 18);
    if (C.REGION[S.tg]) { c.fillStyle = MUTE(); c.fillText(`${Tt('part du noyau dans la région cible', 'kernel share in the target region')} : ${(C.regionShare(K, S.tg) * 100).toFixed(0)} %`, 10, 28 + hh + 16); } }
  function drawShare() { const cv = $('#sR'); if (!cv) return; const [c, W, H] = sizeCanvas(cv, 300); c.fillStyle = PANEL(); c.fillRect(0, 0, W, H); const R = S.res, D = window.SELFIE_DATA;
    if (!R || !D.share[R.tg]) { c.fillStyle = MUTE(); c.font = '12px Hanken Grotesk, sans-serif'; c.fillText(R ? Tt('pas de région unique pour cette propriété : comparez les noyaux à l\'œil', 'no single region for this property: compare the kernels by eye') : '', 20, 30); return; }
    const sh = R.keep.map(k => D.share[R.tg][k]), im = R.keep.map((_, i) => Math.max(0, R.imp[i])), mx = Math.max(1e-12, ...im), L = 48, B = 36, Tp = 24, Rr = 12;
    const X = v => L + v * (W - L - Rr), Y = v => H - B - v / mx * (H - B - Tp);
    c.strokeStyle = LINE(); c.strokeRect(L, Tp, W - L - Rr, H - B - Tp); c.fillStyle = MUTE(); c.font = '11px Hanken Grotesk, sans-serif'; for (let k = 0; k <= 4; k++) c.fillText(`${k * 25} %`, X(k / 4) - 10, H - B + 14);
    c.fillText(Tt('part du noyau dans la région cible (modèle de référence)', 'kernel share in the target region (reference model)'), L, H - 6);
    R.keep.forEach((k, i) => { c.fillStyle = FTC[C.FEAT_NAMES[k].t]; c.beginPath(); c.arc(X(sh[i]), Y(im[i]), 3.5, 0, 7); c.fill(); });
    c.fillStyle = INK(); c.font = '12px Hanken Grotesk, sans-serif'; c.fillText(`${Tt('importance ↑', 'importance ↑')} · ρ (Spearman) = ${C.spearman(im, sh).toFixed(2)}`, L, 16); }

  function showOut() { const R = S.res; if (!R) return U().setOut('');
    U().setOut(`<table><tr><th></th><th>${T('erreur (RMS)', 'error (RMS)')}</th><th></th></tr>
      <tr><td>${T('écart-type de la propriété (rien appris)', 'standard deviation of the property (nothing learned)')}</td><td>${R.sd.toPrecision(3)}</td><td></td></tr>
      <tr><td>${T('validation (familles apprises)', 'validation (learned families)')}</td><td><b>${R.base.toPrecision(3)}</b></td><td>${R.nA} ${T('modèles appris', 'training models')}, ${R.nV} ${T('en validation', 'for validation')}</td></tr>
      <tr><td>${Tt(...FAMN[S.unseen])} : ${T('tous', 'all')}</td><td>${R.rU.toPrecision(3)}</td><td>${R.yU.length} ${T('modèles', 'models')}</td></tr>
      <tr><td>${Tt(...FAMN[S.unseen])} : ${T('sans les « ne sait pas »', 'without the « don\'t know »')}</td><td>${R.rUc.toPrecision(3)}</td><td>${R.nFlag} ${T('« ne sait pas »', '« don\'t know »')} (${(100 * R.nFlag / R.yU.length).toFixed(0)} %)</td></tr></table>
      <p class="hint">${T('« Ne sait pas » : les caractéristiques du modèle sont plus loin de celles des modèles appris (5 plus proches voisins, variables centrées réduites) que 95 % des modèles de validation. Ce drapeau ne voit que ce que les caractéristiques montrent : une famille nouvelle peut lui échapper.', '« Don\'t know »: the features of the model are farther from those of the training models (5 nearest neighbours, standardised variables) than 95 % of the validation models. The flag only sees what the features show: a new family can slip past it.')}</p>`); }

  // ---------------------------------------------------------------- controls, view, sheet
  function ctl() { if (!S.rows) S.rows = C.unpackDataset(window.SELFIE_DATA);
    const ck = (grp, k, lab) => `<label class="ck"><input type="checkbox" data-${grp}="${k}" ${S[grp === 'fam' ? 'fams' : 'ft'][k] ? 'checked' : ''}> ${lab}</label>`;
    return `<h2>${T('SeLFiE : quelles données comptent ?', 'SeLFiE: which data matter?')}</h2>
      <p class="hint">${T('Des familles de modèles 2D (ondes SH, surface libre), deux tirs et huit récepteurs. On mesure 48 caractéristiques des sismogrammes ; une petite forêt aléatoire apprend à prédire une propriété physique ; on regarde quelles caractéristiques elle utilise, puis on la teste sur une famille jamais vue.', 'Families of 2-D models (SH waves, free surface), two shots and eight receivers. We measure 48 features of the seismograms; a small random forest learns to predict a physical property; we look at which features it uses, then test it on a family it has never seen.')}</p>
      <div class="f"><label>${T('Familles d\'apprentissage', 'Training families')}</label>${C.FAMS.train.map(f => ck('fam', f, T(...FAMN[f]))).join('')}</div>
      <div class="f"><label>${T('Caractéristiques mesurées', 'Measured features')}</label>${C.FTYPES.map(t => ck('ft', t, `<span style="color:${FTC[t]}">■</span> ${T(...FTN[t])}`)).join('')}</div>
      <div class="f"><label for="stg">${T('Propriété à prédire', 'Property to predict')}</label><select id="stg">${C.TARGETS.map(t => `<option value="${t}" ${t === S.tg ? 'selected' : ''}>${Tt(...TGN[t])}</option>`).join('')}</select></div>
      <div class="f"><label for="slr">${T('Apprenant', 'Learner')}</label><select id="slr"><option value="forest" ${S.learner === 'forest' ? 'selected' : ''}>${Tt('forêt aléatoire (40 arbres)', 'random forest (40 trees)')}</option><option value="ridge" ${S.learner === 'ridge' ? 'selected' : ''}>${Tt('régression linéaire (ridge)', 'linear regression (ridge)')}</option></select></div>
      <div class="f"><label for="sun">${T('Famille jamais vue', 'Never-seen family')}</label><select id="sun">${C.FAMS.unseen.map(f => `<option value="${f}" ${f === S.unseen ? 'selected' : ''}>${Tt(...FAMN[f])}</option>`).join('')}</select></div>
      <div class="row2"><button class="btn" id="srun">${T('Apprendre et tester', 'Train and test')}</button></div>
      <div class="f"><label>${T('Noyau d\'une caractéristique', 'Kernel of one feature')}</label><div class="two" style="grid-template-columns:2fr 1fr 1fr">
        <select id="skt">${C.FTYPES.map(t => `<option value="${t}" ${t === S.kfeat.t ? 'selected' : ''}>${Tt(...FTN[t])}</option>`).join('')}</select>
        <select id="sks">${[0, 1].map(s => `<option value="${s}" ${s === +S.kfeat.s ? 'selected' : ''}>★ ${s + 1}</option>`).join('')}</select>
        <select id="skq">${[...Array(8)].map((_, q) => `<option value="${q}" ${q === +S.kfeat.q ? 'selected' : ''}>▲ ${q + 1}</option>`).join('')}</select></div>
        <div class="row2"><button class="btn alt" id="sker">${T('Calculer le noyau', 'Compute the kernel')}</button></div></div>
      <p class="hint">${T('Données précalculées : 500 modèles d\'apprentissage, 3 × 60 modèles jamais vus (114 ko). Le noyau est calculé en direct (une simulation directe, une adjointe).', 'Precomputed data: 500 training models, 3 × 60 never-seen models (114 kB). The kernel is computed live (one forward, one adjoint simulation).')}</p>`; }
  function viewHTML() { return `<div class="sel-v"><div class="plot"><canvas id="sG"></canvas></div><div class="plot"><canvas id="sW"></canvas></div>
      <div class="sel-2"><div class="plot"><canvas id="sS"></canvas></div><div class="plot"><canvas id="sI"></canvas></div></div>
      <div class="sel-2"><div class="plot"><canvas id="sK"></canvas></div><div class="plot"><canvas id="sR"></canvas></div></div></div>`; }
  function style() { if ($('#selCSS')) return; const s = document.createElement('style'); s.id = 'selCSS';
    s.textContent = `.sel-v{display:grid;gap:10px}.sel-2{display:grid;grid-template-columns:repeat(auto-fit,minmax(320px,1fr));gap:10px}.sel-v .plot canvas{display:block;width:100%}#sG{cursor:pointer}`; document.head.appendChild(s); }
  function show() { style(); if (!S.rows) S.rows = C.unpackDataset(window.SELFIE_DATA); if (!S.sel) S.sel = S.rows.find(r => r.fam === 'layersDisc');
    $('#view').className = 'view'; $('#view').innerHTML = viewHTML(); $('#vtitle').innerHTML = T('SeLFiE : apprendre quelles caractéristiques des données sont sensibles', 'SeLFiE: learning which data features are sensitive');
    const dl = $('#dl'); if (dl) dl.innerHTML = ''; redraw(); showOut(); }
  function redraw() { drawGallery(); drawGather(); drawScatter(); drawImp(); drawKernel(); drawShare(); }
  function bind() { const on = (id, ev, fn) => { const el = $('#' + id); if (el) el[ev] = fn; };
    for (const el of document.querySelectorAll('[data-fam]')) el.onchange = () => { S.fams[el.dataset.fam] = el.checked; };
    for (const el of document.querySelectorAll('[data-ft]')) el.onchange = () => { S.ft[el.dataset.ft] = el.checked; };
    on('stg', 'onchange', e => { S.tg = e.target.value; drawKernel(); });
    on('slr', 'onchange', e => { S.learner = e.target.value; });
    on('sun', 'onchange', e => { S.unseen = e.target.value; });
    on('skt', 'onchange', e => { S.kfeat.t = e.target.value; }); on('sks', 'onchange', e => { S.kfeat.s = +e.target.value; }); on('skq', 'onchange', e => { S.kfeat.q = +e.target.value; });
    on('srun', 'onclick', async () => { if (S.busy) return; S.busy = true; try { await run(); } finally { S.busy = false; } });
    on('sker', 'onclick', async () => { if (S.busy) return; S.busy = true; try { await computeKernel(); } finally { S.busy = false; } }); }
  function guide(c) { const T = c.T;
    return `<h3>${T('Objectif', 'Goal')}</h3><p>${T('Au lieu de calculer un noyau de sensibilité pour chaque donnée, peut-on apprendre, à partir de beaucoup de modèles simulés, quelles caractéristiques des données renseignent sur une propriété physique ? Et l\'apprentissage dit-il la même chose que les noyaux ?', 'Instead of computing a sensitivity kernel for each datum, can we learn, from many simulated models, which data features inform a physical property? And does learning say the same thing as the kernels?')}</p>
      <h3>${T('Rappel', 'Reminder')}</h3><ul>
      <li>${T('Importance par permutation : on mélange une caractéristique entre les modèles de validation et on mesure la hausse de l\'erreur. Elle dit ce que <i>ce</i> modèle appris utilise, pas ce que la physique permet.', 'Permutation importance: shuffle one feature across the validation models and measure the rise of the error. It says what <i>this</i> learned model uses, not what the physics allows.')}</li>
      <li>${T('Noyau d\'une caractéristique F : δF = ∫ K(x) δc(x) dx, calculé exactement par l\'adjoint du schéma (une directe, une adjointe). Temps : noyau de corrélation croisée ; amplitude : δ ln A ; énergie tardive : δ ln(E<sub>tardive</sub>/E<sub>précoce</sub>).', 'Kernel of a feature F: δF = ∫ K(x) δc(x) dx, computed exactly by the adjoint of the scheme (one forward, one adjoint). Time: cross-correlation kernel; amplitude: δ ln A; late energy: δ ln(E<sub>late</sub>/E<sub>early</sub>).')}</li>
      <li>${T('« Ne sait pas » : distance aux 5 plus proches voisins dans l\'espace des caractéristiques, comparée à celle des modèles de validation.', '« Don\'t know »: distance to the 5 nearest neighbours in feature space, compared with that of the validation models.')}</li></ul>
      <h3>${T('À faire', 'To do')}</h3><ol>
      <li>${T('Prédisez la vitesse proche de la surface, puis la vitesse profonde. Quelles caractéristiques comptent ? Comparez la forêt et la régression linéaire.', 'Predict the near-surface velocity, then the deep velocity. Which features matter? Compare the forest and the linear regression.')}</li>
      <li>${T('Calculez le noyau des caractéristiques les plus importantes. Sont-elles sensibles à la région cible (cadre jaune) ? Que dit le nuage « importance contre part du noyau » ?', 'Compute the kernel of the most important features. Are they sensitive to the target region (yellow frame)? What does the « importance against kernel share » cloud say?')}</li>
      <li>${T('Retirez un type de caractéristiques : l\'erreur monte-t-elle ? Une caractéristique importante peut-elle être remplacée par une autre ?', 'Remove one feature type: does the error rise? Can an important feature be replaced by another?')}</li>
      <li>${T('Testez les trois familles jamais vues. Où la prédiction échoue-t-elle ? Le drapeau « ne sait pas » l\'a-t-il vu ?', 'Test the three never-seen families. Where does the prediction fail? Did the « don\'t know » flag see it?')}</li>
      <li>${T('L\'hétérogénéité latérale n\'est presque pas apprise : pourquoi, avec ces familles d\'apprentissage ?', 'The lateral heterogeneity is hardly learned: why, with these training families?')}</li></ol>
      <h3>${T('Pour le compte rendu', 'For the report')}</h3><ul>
      <li>${T('Une importance forte veut-elle dire une sensibilité physique forte ? Donnez un exemple où les deux divergent, et expliquez (corrélations entre caractéristiques, familles d\'apprentissage).', 'Does a high importance mean a high physical sensitivity? Give an example where the two diverge, and explain (correlations between features, training families).')}</li>
      <li>${T('Que faudrait-il ajouter aux familles d\'apprentissage pour que la couche lente cachée soit bien prédite ?', 'What should be added to the training families for the hidden low-velocity layer to be well predicted?')}</li></ul>
      <p class="hint">${T('Tout est synthétique : modèles, sismogrammes (avec 1 % de bruit), apprentissage. Le jeu de données est produit par lab-selfie-core.js, le même code que celui du navigateur.', 'Everything is synthetic: models, seismograms (with 1 % noise), learning. The data set is produced by lab-selfie-core.js, the same code as in the browser.')}</p>`; }

  window.LabSelfie = { ctl, bind, show, redraw, guide, state: S };
})();
