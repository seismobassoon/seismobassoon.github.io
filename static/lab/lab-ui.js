// flexOPT Lab — interface (Claude-authored). Uses window.LabEngine.
{
  const E = window.LabEngine;
  const $ = (s, r = document) => r.querySelector(s);
  const tick = () => new Promise(r => setTimeout(r, 0));

  // ------------------------------------------------------------------ language
  const LANGS = { fr: ['Français', 'fr'], en: ['English', 'en'], bi: ['Français + English', 'fr'], de: ['Deutsch', 'de'], es: ['Español', 'es'], it: ['Italiano', 'it'], pt: ['Português', 'pt'], no: ['Bokmål', 'nb'], ru: ['Русский', 'ru'], cn: ['中國話', 'zh-Hant'], jp: ['日本語', 'ja'] };
  let LANG = 'fr';                                      // ?lang=xx (links from the site) wins over the last choice
  try { const v = localStorage.getItem('flexoptlab-lang'); if (LANGS[v]) LANG = v; } catch (e) {}
  { const same = { ja: 'jp', zh: 'cn' }, q = new URLSearchParams(location.search).get('lang'), l = same[q] || q; if (LANGS[l]) LANG = l; }
  // translations (lab-i18n.js) are found by the English text; {0}, {1}… in a key match the values already put in the text
  const I18N = self.LABI18N || { keys: [] }, I18X = new Map(I18N.keys.map((k, i) => [k, i]));
  const esc = (x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const PATTERNS = I18N.keys.map((k, i) => ({ k, i })).filter(o => /\{0\}/.test(o.k)).sort((a, b) => b.k.length - a.k.length)
    .map(({ k, i }) => ({ i, re: new RegExp('^' + k.split(/\{\d\}/).map(esc).join('([\\s\\S]*?)') + '$'), order: k.match(/\{\d\}/g).map(x => +x[1]) }));
  const PIECES = I18N.keys.filter(k => /^(: <b class="bad">|, and Δt)/.test(k));      // bits that occur inside a value
  function tr(en) {
    const D = I18N[LANG]; if (!D) return en;
    const i = I18X.get(en); if (i !== undefined) return D[i] || en;
    for (const p of PATTERNS) { const m = p.re.exec(en); if (!m || !D[p.i]) continue;
      const v = {}; p.order.forEach((n, q) => { let x = m[q + 1]; const e = I18X.get(x); if (e !== undefined) x = D[e] || x; else for (const k of PIECES) x = x.split(k).join(D[I18X.get(k)] || k); v[n] = x; });
      return D[p.i].replace(/\{(\d)\}/g, (_, n) => v[n]); }
    return en;
  }
  const Tt = (fr, en) => LANG === 'fr' || LANG === 'bi' ? fr : LANG === 'en' ? en : tr(en);       // plain text (menus, canvas labels, file contents)
  const T = (fr, en) => LANG === 'bi' ? `${fr}<span class="en">${en}</span>` : Tt(fr, en);
  function applyStatic() {
    document.documentElement.lang = LANGS[LANG][1];
    for (const el of document.querySelectorAll('[data-fr]')) el.innerHTML = T(el.dataset.fr, el.dataset.en);
    $('#lang').value = LANG;
    $('#home').href = 'https://seismobassoon.github.io/' + (LANG === 'en' ? '' : LANG === 'bi' ? 'fr/' : LANG + '/');
    $('#home').textContent = Tt('← Retour à la page de Nobuaki Fuji', '← Back to Nobuaki Fuji\'s page');
  }
  $('#lang').innerHTML = Object.keys(LANGS).map(k => `<option value="${k}">${LANGS[k][0]}</option>`).join('');
  $('#lang').onchange = (e) => { LANG = e.target.value; try { localStorage.setItem('flexoptlab-lang', LANG); } catch (er) {}
    try { const u = new URL(location.href); u.searchParams.delete('lang'); history.replaceState(null, '', u); } catch (er) {}      // so that a reload keeps this choice
    applyStatic(); renderCtl(); redrawAll(); };

  // ------------------------------------------------------------------ catalogue
  const PDE_TXT = {
    SH: ['Ondes acoustiques / SH', 'Acoustic / SH waves', 'ρ ∂t²u − ∇·(μ∇u) = f'],
    GPR: ['Radar géologique (Maxwell TE)', 'Ground-penetrating radar (Maxwell TE)', 'ε ∂t²E + σ ∂tE − ∇·(ν∇E) = f'],
    diffusion: ['Diffusion (chaleur, nappe)', 'Diffusion (heat, groundwater)', 'c ∂tu − ∇·(K∇u) = f'],
    advdiff: ['Advection–diffusion (méthane)', 'Advection–diffusion (methane)', '∂tC + v·∇C − ∇·(K∇C) = f'],
    elastic: ['Ondes élastiques P-SV', 'Elastic P-SV waves', 'ρ ∂t²u − ∇·(C:∇u) = F'],
    helmholtz: ['Helmholtz (fréquence)', 'Helmholtz (frequency)', 'ρω²u + ∇·(μ∇u) = f'],
    static: ['Élastostatique (InSAR)', 'Elastostatics (InSAR)', '−∇·(C:∇u) = F'],
  };
  const BASE = { SH: { rho: 1, mu: 1 }, GPR: { eps: 1, sig: 0.02, nu: 1 }, diffusion: { c: 1, K: 1 }, advdiff: { K: 0.5, vx: 0.8, vz: 0 },
    elastic: { rho: 1, lam: 1, mu: 1 }, helmholtz: { rho: 1, mu: 1 }, static: { lam: 1, mu: 1 } };
  // realistic SI presets (and grid spacing) — the grid-unit values above stay the default
  const BASE_GRID = JSON.parse(JSON.stringify(BASE));
  const EPS0 = 8.854e-12, MU0 = 4e-7 * Math.PI;
  const BASE_SI = { SH: { rho: 2000, mu: 2000 * 1500 ** 2 }, GPR: { eps: 9 * EPS0, sig: 1e-3, nu: 1 / MU0 }, diffusion: { c: 1, K: 1e-6 },
    advdiff: { K: 1, vx: 2, vz: 0 }, elastic: { rho: 2500, lam: 2500 * (3000 ** 2 - 2 * 1500 ** 2), mu: 2500 * 1500 ** 2 }, helmholtz: { rho: 2000, mu: 2000 * 1500 ** 2 },
    static: { lam: 3e10, mu: 3e10 } };
  const H_SI = { SH: 10, GPR: 0.05, diffusion: 0.01, advdiff: 5, elastic: 10, helmholtz: 10, static: 100 };
  const UNIT = { rho: 'kg/m³', mu: 'Pa', lam: 'Pa', eps: 'F/m', sig: 'S/m', nu: 'm/H', K: 'm²/s', c: '—', vx: 'm/s', vz: 'm/s' };
  function setUnits(u) { st.units = u; const src = u === 'SI' ? BASE_SI : BASE_GRID; for (const k of Object.keys(BASE)) BASE[k] = { ...src[k] }; st.h = u === 'SI' ? H_SI[st.pde] : 1; st.dtUser = 0; st.tmaxUser = 0; st.f0User = 0; }
  // the background speed (or diffusivity) used to scale ω and to label things
  function c0() { const b = BASE[st.pde];
    if (b.mu !== undefined && b.rho !== undefined) return Math.sqrt((st.pde === 'elastic' ? b.mu : b.mu) / b.rho);
    if (b.nu !== undefined) return Math.sqrt(b.nu / b.eps); return 1; }
  const omegaPhys = (w = st.omega) => w * c0() / st.h;
  const mkSim = (pde, g, m, opts = {}) => E.makeSim(pde, g, m, { bc: { ...st.bc }, ...opts });
  const ANOM = { SH: ['mu', 1.44], GPR: ['eps', 2.0], diffusion: ['K', 4], advdiff: ['K', 3], elastic: ['mu', 1.44], helmholtz: ['mu', 1.44], static: ['mu', 0.4] };
  const FORMS = { div: ['div : ∇·(μ∇u)', 'div: ∇·(μ∇u)'], expanded: ['développée : μ∇²u + ∇μ·∇u', 'expanded: μ∇²u + ∇μ·∇u'], frozen: ['figée : μ∇²u (playground)', 'frozen: μ∇²u (playground)'] };
  const TASKS = [['bayes', '0 · Bayes', '0 · Bayes'], ['tomo', '1 · Tomographie de rais', '1 · Ray tomography'], ['sim', '2 · Simulation', '2 · Simulation'], ['rec', '3 · Réciprocité', '3 · Reciprocity'], ['ker', '4 · Noyau de Fréchet', '4 · Fréchet kernel'],
    ['inv', '5 · Problème inverse', '5 · Inverse problem'], ['val', '6 · Validation', '6 · Validation'], ['opt', '7 · Optimiseurs', '7 · Optimisers'], ['mars', '8 · Mars', '8 · Mars'], ['selfie', '9 · SeLFiE', '9 · SeLFiE']];
  const PROBS = {
    fwi_ac: ['Inversion de formes d\'onde acoustique', 'Acoustic waveform inversion'],
    fwi_el: ['Inversion de formes d\'onde élastique (Vs)', 'Elastic waveform inversion (Vs)'],
    gpr: ['Radar géologique : permittivité', 'GPR: permittivity'],
    sar: ['SAR = migration (rétroprojection)', 'SAR = migration (back-projection)'],
    insar: ['InSAR : source de Mogi (Metropolis–Hastings, Gauss–Newton)', 'InSAR: Mogi source (Metropolis–Hastings, Gauss–Newton)'],
    methane: ['Méthane : localiser et quantifier une fuite', 'Methane: locate and quantify a leak'],
  };

  // ------------------------------------------------------------------ state
  const st = { task: 'sim', pde: 'SH', form: 'div', scheme: 'OPT', nx: 100, nz: 60, shape: 'circle', view: null, mode: 'src',
    srcs: [[20, 12]], recs: [[80, 12], [60, 40]], lineStep: 3, lineStart: null,
    img: null, word: 'IPGP', seed: 1, fLo: 0.7, fHi: 1.4, invert: false, hidden: false, invModel: 'preset', invAcq: 'preset', pen: 2, invPaint: {}, invEdit: 'acq', invStart: 'homog', user: null, acqEdit: {},
    units: 'grid', h: 1, dtUser: 0, tmaxUser: 0, f0User: 0, stf: 'ricker', bc: { top: 'absorb', bottom: 'absorb', left: 'absorb', right: 'absorb' },
    fsum: false, wmin: 0.05, wmax: 1.9, nw: 120, fdisc: true, kerMode: 'energy', kerRec: 0, win: [0.25, 0.55], winAuto: true, nFrames: 40, paintVal: 1.2, omega: 0.5, prob: 'fwi_ac', iters: 12, checker: 12, noise: 0.03, hetero: false, insarData: 'ana',
    busy: false, last: null };
  Object.defineProperty(st, 'src', { get() { return this.srcs[0]; }, set(v) { if (this.srcs.length) this.srcs[0] = v; else this.srcs.push(v); } });
  let G = null, M = null;               // grid, model (padded)
  const physMat = () => E.PDES[st.pde].vars;

  function makeGridFor(pde) { const P = E.PDES[pde].kind === 'static' ? 0 : 15; return E.makeGrid(st.nx, st.nz, st.h, P); }
  function buildModel() {
    G = makeGridFor(st.pde); M = E.uniformModel(G, BASE[st.pde]);
    const [v, f] = ANOM[st.pde], pic = picture(G.nx, G.nz);
    for (let j = -G.P; j < G.nz + G.P; j++) for (let i = -G.P; i < G.nx + G.P; i++) {
      const k = G.idx(i, j), ii = Math.min(G.nx - 1, Math.max(0, i)), jj = Math.min(G.nz - 1, Math.max(0, j));
      let on = false;
      if (st.shape === 'circle') on = (ii - G.nx * 0.5) ** 2 + (jj - G.nz * 0.55) ** 2 < (Math.min(G.nx, G.nz) * 0.16) ** 2;
      if (st.shape === 'layer') on = jj > G.nz * 0.6;
      if (st.shape === 'topLayer') on = jj < G.nz * 0.25;
      if (st.shape === 'checker') on = (Math.floor(ii / st.checker) + Math.floor(jj / st.checker)) % 2 === 0;
      if (on) M[v][k] *= f;
      if (pic) M[v][k] *= st.fLo + (st.fHi - st.fLo) * pic[ii + jj * G.nx];
    }
    if (st.pde === 'static') { st.srcs = [[Math.round(G.nx * 0.55), Math.round(G.nz * 0.3)]]; st.recs = [[Math.round(G.nx * 0.3), 0]]; }
    else if (st.recs.length === 0) st.recs = [[Math.round(G.nx * 0.8), Math.round(G.nz * 0.2)]];
    st.view = st.view && physMat().includes(st.view) ? st.view : ANOM[st.pde][0];
    st.last = null; snapUser();
  }
  // picture-based models: photo, word or random "mystery" blobs → grey level in [0, 1] on the nx × nz grid
  function picture(nx, nz) {
    if (!['photo', 'text', 'blobs'].includes(st.shape)) return null;
    const c = document.createElement('canvas'); c.width = nx; c.height = nz; const x = c.getContext('2d', { willReadFrequently: true });
    x.fillStyle = '#000'; x.fillRect(0, 0, nx, nz);
    if (st.shape === 'photo') { if (!st.img) return null; const im = st.img, r = Math.max(nx / im.width, nz / im.height), w = im.width * r, h = im.height * r; x.drawImage(im, (nx - w) / 2, (nz - h) / 2, w, h); }
    if (st.shape === 'text') { x.fillStyle = '#fff'; x.textAlign = 'center'; x.textBaseline = 'middle'; let fs = nz * 0.7; x.font = `800 ${fs}px Hanken Grotesk, sans-serif`;
      const tw = x.measureText(st.word || ' ').width; if (tw > nx * 0.9) { fs *= nx * 0.9 / tw; x.font = `800 ${fs}px Hanken Grotesk, sans-serif`; } x.fillText(st.word || ' ', nx / 2, nz * 0.55); }
    if (st.shape === 'blobs') { let sd = st.seed * 9301 + 49297; const rnd = () => (sd = (sd * 16807) % 2147483647) / 2147483647;
      const n = 3 + Math.floor(rnd() * 4); for (let q = 0; q < n; q++) { const cx = nx * (0.15 + 0.7 * rnd()), cz = nz * (0.2 + 0.7 * rnd()), rr = Math.min(nx, nz) * (0.06 + 0.12 * rnd());
        const gr = x.createRadialGradient(cx, cz, 0, cx, cz, rr); const lv = Math.round(120 + 135 * rnd()); gr.addColorStop(0, `rgb(${lv},${lv},${lv})`); gr.addColorStop(0.7, `rgba(${lv},${lv},${lv},.9)`); gr.addColorStop(1, 'rgba(0,0,0,0)');
        x.fillStyle = gr; x.fillRect(cx - rr, cz - rr, 2 * rr, 2 * rr); }
      if (rnd() < 0.6) { const z0 = nz * (0.55 + 0.35 * rnd()); x.fillStyle = 'rgba(160,160,160,.8)'; x.beginPath(); x.moveTo(0, z0); for (let i = 0; i <= nx; i += 4) x.lineTo(i, z0 + nz * 0.08 * Math.sin(i / nx * 6.28 * (1 + 2 * rnd()))); x.lineTo(nx, nz); x.lineTo(0, nz); x.fill(); } }
    const d = x.getImageData(0, 0, nx, nz).data, out = new Float64Array(nx * nz);
    for (let k = 0; k < nx * nz; k++) { const L = (0.2126 * d[4 * k] + 0.7152 * d[4 * k + 1] + 0.0722 * d[4 * k + 2]) / 255; out[k] = st.invert ? 1 - L : L; }
    return out;
  }
  // the student's own model and acquisition (tasks 1–3), kept for the inverse problems ("my model", "my acquisition")
  function snapUser() {
    if (!G || !M || st.task === 'inv' || st.task === 'val') return;
    const v = st.view || ANOM[st.pde][0], b = BASE[st.pde][v], fac = new Float64Array(G.nx * G.nz);
    for (let j = 0; j < G.nz; j++) for (let i = 0; i < G.nx; i++) fac[i + j * G.nx] = M[v][G.idx(i, j)] / b;
    st.user = { fac, nx: G.nx, nz: G.nz, srcs: st.srcs.map(p => p.slice()), recs: st.recs.map(p => p.slice()) };
  }
  function clampPts() { const c = ([i, j]) => [Math.min(G.nx - 1, Math.max(0, i)), Math.min(G.nz - 1, Math.max(0, j))]; st.srcs = st.srcs.map(c); st.recs = st.recs.map(c); }

  // ------------------------------------------------------------------ drawing
  function sizeCanvas(cv, w, h) { cv.width = w; cv.height = h; return cv.getContext('2d'); }
  // resolved theme colours for canvas (CSS light-dark() cannot be given to a canvas directly)
  function themeColors() { const p = document.createElement('div'); p.className = 'plot'; p.style.cssText = 'position:absolute;visibility:hidden'; p.innerHTML = '<span class="status">x</span>'; document.body.appendChild(p);
    const cs = getComputedStyle(p), c = { bg: cs.backgroundColor, ink: getComputedStyle(document.body).color, mute: getComputedStyle(p.firstChild).color }; p.remove(); return c; }
  const SEQ = [[13, 8, 135], [84, 2, 163], [139, 10, 165], [185, 50, 137], [219, 92, 104], [244, 136, 73], [254, 188, 43], [240, 249, 33]]; // plasma-like
  function seq(t) { t = Math.min(1, Math.max(0, t)) * (SEQ.length - 1); const i = Math.min(SEQ.length - 2, Math.floor(t)), f = t - i; return SEQ[i].map((a, k) => a + f * (SEQ[i + 1][k] - a)); }
  function div(t) { t = Math.max(-1, Math.min(1, t)); return t < 0 ? [255 + t * (255 - 33), 255 + t * (255 - 102), 255 + t * (255 - 172)] : [255 - t * (255 - 178), 255 - t * (255 - 24), 255 - t * (255 - 43)]; }
  // draw an inner (physical) field; arr on padded grid (or inner if inner=true)
  function drawField(cv, arr, { diverging = false, clip = null, label = '', inner = false, g = G, marks = true, vmin = null, vmax = null, secret = false } = {}) {
    const W = g.nx, H = g.nz, ctx = sizeCanvas(cv, W, H), img = ctx.createImageData(W, H);
    if (secret && st.hidden) {   // "mystery mode": the true model is not shown
      for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { const o = 4 * (i + j * W), c = ((i + j) >> 2) % 2 ? 70 : 84; img.data[o] = c; img.data[o + 1] = c + 6; img.data[o + 2] = c + 16; img.data[o + 3] = 255; }
      ctx.putImageData(img, 0, 0); cv._marks = marks; cv._g = g;
      const tag = cv.parentElement.querySelector('.tag'); if (tag) tag.textContent = Tt('? modèle caché', '? hidden model');
      overlayMarks(cv); return;
    }
    const at = (i, j) => inner ? arr[i + j * W] : arr[g.idx(i, j)];
    let lo = Infinity, hi = -Infinity, am = 0;
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { const v = at(i, j); lo = Math.min(lo, v); hi = Math.max(hi, v); am = Math.max(am, Math.abs(v)); }
    if (vmin !== null) lo = vmin; if (vmax !== null) hi = vmax;
    const sc = clip || am || 1;
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
      const v = at(i, j), c = diverging ? div(v / sc) : seq(hi > lo ? (v - lo) / (hi - lo) : 0.5), o = 4 * (i + j * W);
      img.data[o] = c[0]; img.data[o + 1] = c[1]; img.data[o + 2] = c[2]; img.data[o + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
    cv._marks = marks; cv._g = g;
    const tag = cv.parentElement.querySelector('.tag'); if (tag) tag.textContent = label + (diverging ? `  ±${fmt(sc)}` : `  ${fmt(lo)} … ${fmt(hi)}`);
    overlayMarks(cv);
  }
  // source ★ and receivers ▲ are drawn on a transparent overlay canvas at screen resolution (crisp at any zoom)
  function drawMarksOn(ctx, g, W, H, srcs, recs, px = 1) {
    const sx = W / g.nx, sy = H / g.nz, X = (i) => (i + 0.5) * sx, Y = (j) => (j + 0.5) * sy;
    ctx.save(); ctx.lineJoin = 'round';
    const many = srcs.length > 1, every = recs.length > 20 ? 5 : 1;
    srcs.forEach(([i, j], n) => { const x = X(i), y = Y(j), R = 11 * px, r = 4.6 * px; ctx.beginPath();
      for (let a = 0; a < 10; a++) { const rr = a % 2 ? r : R, t = a * Math.PI / 5 - Math.PI / 2; ctx.lineTo(x + rr * Math.cos(t), y + rr * Math.sin(t)); }
      ctx.closePath(); ctx.fillStyle = '#ff5c8a'; ctx.fill(); ctx.lineWidth = 1.6 * px; ctx.strokeStyle = '#fff'; ctx.stroke();
      if (many) { ctx.font = `600 ${11 * px}px Hanken Grotesk, sans-serif`; ctx.textBaseline = 'middle'; ctx.lineWidth = 3 * px; ctx.strokeStyle = 'rgba(10,37,64,.85)'; ctx.strokeText(String(n + 1), x - R - 9 * px, y); ctx.fillStyle = '#ffd1df'; ctx.fillText(String(n + 1), x - R - 9 * px, y); } });
    if (st.lineStart && st.mode === 'line') { ctx.strokeStyle = '#8fd3ff'; ctx.lineWidth = 2 * px; ctx.beginPath(); ctx.arc(X(st.lineStart[0]), Y(st.lineStart[1]), 7 * px, 0, 7); ctx.stroke(); }
    ctx.font = `600 ${12 * px}px Hanken Grotesk, sans-serif`; ctx.textBaseline = 'middle';
    recs.forEach(([i, j], n) => { const x = X(i), y = Y(j), s = (recs.length > 40 ? 5.5 : 7.5) * px; ctx.beginPath(); ctx.moveTo(x, y - s); ctx.lineTo(x + s * 0.95, y + s * 0.7); ctx.lineTo(x - s * 0.95, y + s * 0.7); ctx.closePath();
      ctx.fillStyle = '#8fd3ff'; ctx.fill(); ctx.lineWidth = 1.4 * px; ctx.strokeStyle = '#0a2540'; ctx.stroke();
      if ((n + 1) % every && n) return; const lab = String(n + 1), tx = x + s + 3 * px; ctx.lineWidth = 3 * px; ctx.strokeStyle = 'rgba(10,37,64,.85)'; ctx.strokeText(lab, tx, y); ctx.fillStyle = '#fff'; ctx.fillText(lab, tx, y); });
    ctx.restore();
  }
  function overlayMarks(cv) {
    const ov = cv.parentElement && cv.parentElement.querySelector('canvas.ov'); if (!ov) return;
    const w = cv.clientWidth, h = cv.clientHeight, dpr = window.devicePixelRatio || 1;
    if (!w || !h) return;      // folded or hidden: the ResizeObserver below and setFold draw it once it shows again
    ov.width = Math.round(w * dpr); ov.height = Math.round(h * dpr); const ctx = ov.getContext('2d'); ctx.clearRect(0, 0, ov.width, ov.height);
    if (!cv._marks) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0); drawMarksOn(ctx, cv._g || G, w, h, cv._srcs || st.srcs, cv._recs || st.recs);
  }
  new ResizeObserver(() => { for (const c of document.querySelectorAll('#view .cv canvas:not(.ov)')) overlayMarks(c); }).observe(document.getElementById('view'));
  const fmt = (v) => { const a = Math.abs(v); return a === 0 ? '0' : a >= 1e3 || a < 1e-2 ? v.toExponential(2) : v.toPrecision(3); };
  // wiggle traces: raw amplitudes, one common gain (no per-trace normalisation)
  function drawWiggles(cv, traces, dt, { labels = [], colors = [], overlay = null, title = '', win = null, cursor = null } = {}) {
    if (cv && title) cv.dataset.title = title;
    if (traces.length > 24) { const k = Math.ceil(traces.length / 24), keep = (_, r) => r % k === 0;   // too many: show one trace in k (the CSV has them all)
      labels = (labels.length ? labels : traces.map((_, r) => `#${r + 1}`)).filter(keep); colors = colors.filter(keep); overlay = overlay && overlay.filter(keep); traces = traces.filter(keep);
      title += Tt(` — 1 trace sur ${k}`, ` — 1 trace in ${k}`); }
    const W = 900, nT = traces.length, H = Math.max(160, 40 + 34 * nT), ctx = sizeCanvas(cv, W, H), TC = themeColors(), css = { color: TC.ink };
    ctx.fillStyle = TC.bg; ctx.fillRect(0, 0, W, H);
    const all = overlay ? traces.concat(overlay) : traces; let am = 0; for (const t of all) for (const v of t) am = Math.max(am, Math.abs(v));
    const L = 60, R = 12, top = 22, bot = 26, n = traces[0] ? traces[0].length : 1, gap = (H - top - bot) / Math.max(1, nT), gain = am ? 0.9 * gap / am : 1;
    const X = (k) => L + (W - L - R) * k / Math.max(1, n - 1);
    if (win) { ctx.fillStyle = 'rgba(255,184,77,.22)'; ctx.fillRect(X(win[0]), top - 4, X(win[1]) - X(win[0]), H - top - bot + 4); }
    if (cursor !== null) { ctx.strokeStyle = '#ff5c8a'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(X(cursor), top - 4); ctx.lineTo(X(cursor), H - bot); ctx.stroke(); ctx.lineWidth = 1; }
    ctx.fillStyle = css.color; ctx.font = '13px Hanken Grotesk, sans-serif'; ctx.fillText(title, L, 15);
    ctx.strokeStyle = '#9aa7b8'; ctx.beginPath(); ctx.moveTo(L, H - bot); ctx.lineTo(W - R, H - bot); ctx.stroke();
    for (let q = 0; q <= 4; q++) { const k = Math.round(q * (n - 1) / 4); ctx.fillText(fmt(k * dt), X(k) - 10, H - 8); }
    const plot = (t, y0, col, w) => { ctx.strokeStyle = col; ctx.lineWidth = w; ctx.beginPath(); t.forEach((v, k) => ctx[k ? 'lineTo' : 'moveTo'](X(k), y0 - v * gain)); ctx.stroke(); };
    traces.forEach((t, r) => { const y0 = top + gap * (r + 0.5); ctx.fillStyle = css.color; ctx.fillText(labels[r] || `#${r + 1}`, 6, y0 + 4);
      plot(t, y0, colors[r] || TC.ink, 1.4); if (overlay && overlay[r]) plot(overlay[r], y0, '#ff5c8a', 1.2); });
    ctx.fillStyle = TC.mute; ctx.textAlign = 'right'; ctx.fillText(Tt(`max ${fmt(am)} (gain commun)`, `max ${fmt(am)} (common gain)`), W - R, 15); ctx.textAlign = 'left';
  }
  function drawCurves(cv, xs, series, { title = '', xl = '', logy = false, points = null } = {}) {
    if (cv && title) cv.dataset.title = title;
    const W = 900, H = 300, ctx = sizeCanvas(cv, W, H), TC = themeColors(), css = { color: TC.ink };
    ctx.fillStyle = TC.bg; ctx.fillRect(0, 0, W, H);
    const f = logy ? (v) => Math.log10(Math.max(v, 1e-300)) : (v) => v;
    let x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Infinity, y1 = -Infinity;
    for (const s of series) for (const v of s.y) if (Number.isFinite(v)) { y0 = Math.min(y0, f(v)); y1 = Math.max(y1, f(v)); }
    if (points) for (const p of points) { y0 = Math.min(y0, f(p[1])); y1 = Math.max(y1, f(p[1])); }
    if (y1 === y0) { y1 += 1; y0 -= 1; } const pad = 0.06 * (y1 - y0); y0 -= pad; y1 += pad; if (x1 === x0) x1 += 1;
    const L = 70, R = 16, top = 24, bot = 30, X = (x) => L + (W - L - R) * (x - x0) / (x1 - x0), Y = (y) => H - bot - (H - top - bot) * (f(y) - y0) / (y1 - y0);
    ctx.fillStyle = css.color; ctx.font = '13px Hanken Grotesk, sans-serif'; ctx.fillText(title, L, 16);
    ctx.strokeStyle = '#9aa7b8'; ctx.beginPath(); ctx.moveTo(L, top); ctx.lineTo(L, H - bot); ctx.lineTo(W - R, H - bot); ctx.stroke();
    for (let q = 0; q <= 4; q++) { const yy = y0 + (y1 - y0) * q / 4; ctx.fillText(logy ? `1e${yy.toFixed(1)}` : fmt(yy), 4, H - bot - (H - top - bot) * q / 4 + 4);
      const xx = x0 + (x1 - x0) * q / 4; ctx.fillText(fmt(xx), X(xx) - 10, H - 10); }
    ctx.fillText(xl, W - R - 60, H - 10);
    for (const s of series) { ctx.strokeStyle = s.c; ctx.lineWidth = s.w || 2; ctx.setLineDash(s.dash || []); ctx.beginPath();
      s.y.forEach((v, k) => { if (Number.isFinite(v)) ctx[k ? 'lineTo' : 'moveTo'](X(xs[k]), Y(v)); }); ctx.stroke(); }
    ctx.setLineDash([]);
    if (points) { ctx.fillStyle = TC.ink; for (const [x, y] of points) { ctx.beginPath(); ctx.arc(X(x), Y(y), 2.5, 0, 7); ctx.fill(); } }
  }
  function drawScatter(cv, pts, { xl, yl, title, path = null, truth = null } = {}) {
    const W = 640, H = 460, ctx = sizeCanvas(cv, W, H), TC = themeColors(), css = { color: TC.ink };
    ctx.fillStyle = TC.bg; ctx.fillRect(0, 0, W, H);
    const xs = pts.map(p => p[0]).concat(path ? path.map(p => p[0]) : []), ys = pts.map(p => p[1]).concat(path ? path.map(p => p[1]) : []);
    if (truth) { xs.push(truth[0]); ys.push(truth[1]); }
    let x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys); const px = 0.06 * (x1 - x0 || 1), py = 0.06 * (y1 - y0 || 1);
    x0 -= px; x1 += px; y0 -= py; y1 += py;
    const L = 64, R = 14, top = 26, bot = 40, X = (x) => L + (W - L - R) * (x - x0) / (x1 - x0), Y = (y) => H - bot - (H - top - bot) * (y - y0) / (y1 - y0);
    ctx.fillStyle = css.color; ctx.font = '13px Hanken Grotesk, sans-serif'; ctx.fillText(title, L, 16);
    ctx.strokeStyle = '#9aa7b8'; ctx.beginPath(); ctx.moveTo(L, top); ctx.lineTo(L, H - bot); ctx.lineTo(W - R, H - bot); ctx.stroke();
    for (let q = 0; q <= 4; q++) { ctx.fillText(fmt(y0 + (y1 - y0) * q / 4), 4, Y(y0 + (y1 - y0) * q / 4) + 4); ctx.fillText(fmt(x0 + (x1 - x0) * q / 4), X(x0 + (x1 - x0) * q / 4) - 12, H - bot + 16); }
    ctx.fillText(xl, W - R - 120, H - 6); ctx.save(); ctx.translate(14, top + 120); ctx.rotate(-Math.PI / 2); ctx.fillText(yl, 0, 0); ctx.restore();
    ctx.fillStyle = 'rgba(255,92,138,.25)'; for (const [x, y] of pts) ctx.fillRect(X(x) - 1, Y(y) - 1, 2.5, 2.5);
    if (path) { ctx.strokeStyle = '#2b5c9e'; ctx.lineWidth = 2; ctx.beginPath(); path.forEach(([x, y], k) => ctx[k ? 'lineTo' : 'moveTo'](X(x), Y(y))); ctx.stroke();
      ctx.fillStyle = '#2b5c9e'; for (const [x, y] of path) { ctx.beginPath(); ctx.arc(X(x), Y(y), 3, 0, 7); ctx.fill(); } }
    if (truth) { ctx.fillStyle = TC.ink; ctx.font = '20px sans-serif'; ctx.fillText('★', X(truth[0]) - 7, Y(truth[1]) + 7); }
  }

  // ------------------------------------------------------------------ view scaffolding
  function view(layout) {   // layout: list of {id, kind:'cv'|'plot', tag}
    const v = $('#view'); v.className = 'view' + (layout.filter(l => l.kind === 'cv').length > 1 ? ' pair' : '');
    v.innerHTML = layout.map(l => l.kind === 'cv' ? `<div class="cv"><canvas id="${l.id}"></canvas><canvas class="ov" aria-hidden="true"></canvas><span class="tag"></span></div>` : `<div class="plot" style="grid-column:1/-1"><canvas id="${l.id}"></canvas></div>`).join('');
    for (const l of layout) if (l.kind === 'cv') { const c = $('#' + l.id); c.style.touchAction = PAINTING() ? 'none' : ''; c.addEventListener('click', onCanvasClick); c.addEventListener('mousemove', onCanvasHover);
      c.addEventListener('pointerdown', ev => { c._skipClick = false; if (!PAINTING() || !c._paintAt || st.busy) return; c._painting = true; c._lastCell = null; c._lastIJ = null; try { c.setPointerCapture(ev.pointerId); } catch (e) {} paintEv(c, ev); ev.preventDefault(); });
      c.addEventListener('pointermove', ev => { if (c._painting) paintEv(c, ev); });
      const stop = () => { if (!c._painting) return; c._painting = false; c._skipClick = true; if (c._paintEnd) c._paintEnd(); };
      c.addEventListener('pointerup', stop); c.addEventListener('pointercancel', stop); }
  }
  // ------------------------------------------------------------------ paint tool: pen sizes, value palette, eraser, drag
  const PAINTING = () => st.mode === 'paint' || st.mode === 'erase';
  const PAL = [0.5, 0.7, 0.85, 1, 1.2, 1.5, 2, 3];
  // cells covered by a pen of size s (1 = one cell, 2 = a cross, 4 and 8 = discs of radius 2 and 4)
  function brush(i, j, nx, nz, fn) { const R = st.pen / 2, R2 = R * R + 0.25, r = Math.ceil(R);
    for (let jj = j - r; jj <= j + r; jj++) for (let ii = i - r; ii <= i + r; ii++) if ((ii - i) ** 2 + (jj - j) ** 2 < R2 && ii >= 0 && jj >= 0 && ii < nx && jj < nz) fn(ii, jj); }
  function paintEv(c, ev) { const r = c.getBoundingClientRect(), g = c._g || G;
    const i = Math.floor((ev.clientX - r.left) / r.width * g.nx), j = Math.floor((ev.clientY - r.top) / r.height * g.nz);
    if (i < 0 || j < 0 || i >= g.nx || j >= g.nz) return; const key = i + ',' + j; if (c._lastCell === key) return;
    const last = c._lastIJ, n = last ? Math.max(Math.abs(i - last[0]), Math.abs(j - last[1])) : 0; c._lastCell = key; c._lastIJ = [i, j];
    for (let q = 1; q <= n; q++) c._paintAt(Math.round(last[0] + (i - last[0]) * q / n), Math.round(last[1] + (j - last[1]) * q / n));   // no gaps on a fast stroke
    if (!n) c._paintAt(i, j); if (c._paintRedraw) c._paintRedraw(); }
  const paintFactor = () => (st.mode === 'erase' ? 1 : st.paintVal);
  // control block: pens, palette (coloured like the map, labelled with the value), slider for any value
  // while painting, map and palette share one colour scale: 0.3 … 3 × background (wider if the model already is)
  function paintRange(arr, base) { let lo = 0.3 * base, hi = 3 * base;
    if (arr) for (let j = 0; j < G.nz; j++) for (let i = 0; i < G.nx; i++) { const x = arr[G.idx(i, j)]; lo = Math.min(lo, x); hi = Math.max(hi, x); }
    return [lo, hi]; }
  function paintCtl(arr, v, base, range) {
    const [lo, hi] = range || paintRange(arr, base);
    const unit = st.units === 'SI' && UNIT[v] ? ' ' + UNIT[v] : '';
    const sw = PAL.map(f => { const c = seq((f * base - lo) / ((hi - lo) || 1)), dark = 0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2] < 140;
      return `<button class="sw" data-pf="${f}" aria-pressed="${Math.abs(st.paintVal - f) < 1e-9 && st.mode === 'paint'}" title="${f} × ${Tt('fond', 'background')} = ${fmt(f * base)}${unit}" style="background:rgb(${c.map(Math.round).join(',')});color:${dark ? '#fff' : '#111'}">${f === 1 ? Tt('fond', 'bkg') : f + '×'}<small>${fmt(f * base)}</small></button>`; }).join('');
    return `<div class="f"><label>${T('Taille du stylo (mailles)', 'Pen size (cells)')}</label><div class="mode">${[1, 2, 4, 8].map(n => `<button data-pen="${n}" aria-pressed="${st.pen === n}">${n}</button>`).join('')}
        <button data-m="erase" aria-pressed="${st.mode === 'erase'}">${T('gomme (→ fond)', 'eraser (→ background)')}</button></div></div>
      <div class="f"><label>${T('Palette', 'Palette')} : ${SYM[v] || v}${unit ? ' (' + unit.trim() + ')' : ''}</label><div class="pal">${sw}</div></div>
      <div class="f"><label for="pv">${T('Valeur peinte', 'Painted value')} = <b id="pvv">${st.paintVal}</b> × ${T('fond', 'background')} = <b id="pvu">${fmt(st.paintVal * base)}</b>${unit}</label><input id="pv" type="range" min="0.3" max="3" step="0.05" value="${st.paintVal}"></div>
      <p class="hint">${T('Cliquez ou glissez sur la carte pour peindre.', 'Click or drag on the map to paint.')}</p>`;
  }
  // ------------------------------------------------------------------ material values: table and hover readout
  const SYM = { rho: 'ρ', mu: 'μ', eps: 'ε', sig: 'σ', nu: 'ν', lam: 'λ', K: 'K', c: 'c', vx: 'vₓ', vz: 'v_z' };
  function derived(pde, get) {        // physical quantities students can reason with, at one cell
    const out = [];
    if (pde === 'SH' || pde === 'helmholtz') out.push([T('vitesse c = √(μ/ρ)', 'speed c = √(μ/ρ)'), Math.sqrt(get('mu') / get('rho'))]);
    if (pde === 'GPR') out.push([T('vitesse c = √(ν/ε)', 'speed c = √(ν/ε)'), Math.sqrt(get('nu') / get('eps'))]);
    if (pde === 'elastic') { out.push(['V<sub>S</sub> = √(μ/ρ)', Math.sqrt(get('mu') / get('rho'))]); out.push(['V<sub>P</sub> = √((λ+2μ)/ρ)', Math.sqrt((get('lam') + 2 * get('mu')) / get('rho'))]); }
    if (pde === 'diffusion') out.push([T('diffusivité K/c', 'diffusivity K/c'), get('K') / get('c')]);
    if (pde === 'advdiff') out.push([T('vent |v|', 'wind |v|'), Math.hypot(get('vx'), get('vz'))]);
    if (pde === 'static') out.push([T('coefficient de Poisson ν = λ/(2(λ+μ))', 'Poisson ratio ν = λ/(2(λ+μ))'), get('lam') / (2 * (get('lam') + get('mu')))]);
    return out;
  }
  function matTable(extra = '') {
    const vars = physMat(), rows = [];
    const range = (f) => { let lo = Infinity, hi = -Infinity; for (let j = 0; j < G.nz; j++) for (let i = 0; i < G.nx; i++) { const x = f(G.idx(i, j)); lo = Math.min(lo, x); hi = Math.max(hi, x); } return [lo, hi]; };
    const bg = (v) => BASE[st.pde][v];
    for (const v of vars) { const [lo, hi] = range(k => M[v][k]); rows.push([(SYM[v] || v) + (st.units === 'SI' ? ` (${UNIT[v]})` : ''), bg(v), lo, hi]); }
    const d0 = derived(st.pde, bg);
    d0.forEach(([name], q) => { const [lo, hi] = range(k => derived(st.pde, v => M[v][k])[q][1]); rows.push([name, d0[q][1], lo, hi]); });
    const hidden = st.hidden && st.task !== 'inv' && st.task !== 'val';
    return `<table><tr><th>${T('paramètre', 'parameter')}</th><th>${T('fond', 'background')}</th><th>min</th><th>max</th></tr>` +
      rows.map(([n, b, lo, hi]) => `<tr><td>${n}</td><td>${fmt(b)}</td><td>${hidden ? '?' : fmt(lo)}</td><td>${hidden ? '?' : fmt(hi)}</td></tr>`).join('') + `</table>` +
      `<p class="status">${st.units === 'SI' ? T(`Unités SI : Δx = Δz = ${fmt(G.h)} m, domaine ${fmt(G.nx * G.h)} × ${fmt(G.nz * G.h)} m.`, `SI units: Δx = Δz = ${fmt(G.h)} m, domain ${fmt(G.nx * G.h)} × ${fmt(G.nz * G.h)} m.`) : T('Unités de grille : Δx = Δz = 1.', 'Grid units: Δx = Δz = 1.')} ${T('Survolez la carte pour lire les valeurs en un point.', 'Hover over the map to read the values at a point.')}${extra}</p>`;
  }
  function onCanvasHover(ev) {
    const cv = ev.currentTarget, r = cv.getBoundingClientRect(), g = cv._g || G, h = $('#hover'); if (!h || g !== G || !M) return;
    const i = Math.floor((ev.clientX - r.left) / r.width * g.nx), j = Math.floor((ev.clientY - r.top) / r.height * g.nz);
    if (i < 0 || j < 0 || i >= G.nx || j >= G.nz) return;
    if (st.hidden && st.task !== 'sim') { h.textContent = `x = ${i}, z = ${j}`; return; }
    const k = G.idx(i, j), get = v => M[v][k];
    const vals = st.hidden ? ['?'] : physMat().map(v => `${SYM[v] || v} = ${fmt(get(v))}`).concat(derived(st.pde, get).map(([n, x]) => `${n.replace(/<[^>]+>/g, '').replace(/ = .*/, '')} = ${fmt(x)}`));
    h.textContent = `x = ${i}, z = ${j} · ` + vals.join(' · ');
  }
  const setStatus = (s) => { $('#status').textContent = s; };
  const setOut = (html) => { const o = $('#out'); o.hidden = !html; o.innerHTML = html || ''; };
  window.LabUI = { renderSteps, applyStepFilter, curStep, T: (a, b) => T(a, b), Tt: (a, b) => Tt(a, b), setStatus: (x) => setStatus(x), setOut: (x) => setOut(x), rerender: () => renderCtl(), keepFile: (n, b) => keepFile(n, b) };
  function onCanvasClick(ev) {
    if (st.busy) return;
    const cv = ev.currentTarget, r = cv.getBoundingClientRect(), g = cv._g || G;
    if (cv._skipClick) { cv._skipClick = false; return; }
    if (PAINTING() && cv._paintAt) return;
    const i = Math.floor((ev.clientX - r.left) / r.width * g.nx), j = Math.floor((ev.clientY - r.top) / r.height * g.nz);
    if (cv._onPick) return cv._onPick(i, j);
    if (st.task === 'inv' || st.task === 'val') { st.last = null; renderCtl(); return; }   // back to the editable acquisition
    if (st.mode === 'src') { st.srcs.push([i, j]); if (st.srcs.length > 60) st.srcs.shift(); }
    else if (st.mode === 'rec') { st.recs.push([i, j]); if (st.recs.length > 400) st.recs.shift(); }
    else if (st.mode === 'line') {
      if (!st.lineStart) { st.lineStart = [i, j]; overlayMarks(cv); return; }
      const [i0, j0] = st.lineStart, L = Math.hypot(i - i0, j - j0), n = Math.max(1, Math.floor(L / st.lineStep));
      for (let q = 0; q <= n; q++) { const p = [Math.round(i0 + (i - i0) * q / n), Math.round(j0 + (j - j0) * q / n)]; if (!st.recs.some(r => r[0] === p[0] && r[1] === p[1])) st.recs.push(p); }
      st.recs = st.recs.slice(-400); st.lineStart = null; }
    else if (st.mode === 'del') { let best = null, bd = 6;
      for (const [arr, name] of [[st.srcs, 'srcs'], [st.recs, 'recs']]) arr.forEach((p, n) => { const d = Math.hypot(p[0] - i, p[1] - j); if (d < bd) { bd = d; best = [name, n]; } });
      if (best) st[best[0]].splice(best[1], 1); }
    else if (st.mode === 'clr') { st.recs = []; st.srcs = []; }
    st.last = null; snapUser(); showModel();
  }
  function extendPad(a) { for (let j = -G.P; j < G.nz + G.P; j++) for (let i = -G.P; i < G.nx + G.P; i++) if (i < 0 || j < 0 || i >= G.nx || j >= G.nz)
    a[G.idx(i, j)] = a[G.idx(Math.min(G.nx - 1, Math.max(0, i)), Math.min(G.nz - 1, Math.max(0, j)))]; }
  function showModel() {
    view([{ id: 'cvA', kind: 'cv' }]); $('#vtitle').innerHTML = T('Modèle', 'Model') + ` — ${st.view}`;
    const cv = $('#cvA'), pr = () => (PAINTING() ? paintRange(M[st.view], BASE[st.pde][st.view]) : [null, null]), rng = pr();
    drawField(cv, M[st.view], { label: st.view, secret: true, vmin: rng[0], vmax: rng[1] });
    cv._paintAt = (i, j) => { const v = st.view, b = BASE[st.pde][v], f = paintFactor(); brush(i, j, G.nx, G.nz, (ii, jj) => { M[v][G.idx(ii, jj)] = b * f; }); };
    cv._paintRedraw = () => drawField(cv, M[st.view], { label: st.view, secret: true, vmin: rng[0], vmax: rng[1] });
    cv._paintEnd = () => { extendPad(M[st.view]); st.last = null; snapUser(); showModel(); };
    setOut(`<p class="status">${T(`${st.srcs.length} source(s) ★ · ${st.recs.length} récepteur(s) ▲`, `${st.srcs.length} source(s) ★ · ${st.recs.length} receiver(s) ▲`)}</p>` + matTable()); renderDownloads();
  }
  function redrawAll() { if (st.task === 'tomo' && window.LabTomo) return window.LabTomo.show(); if (st.task === 'bayes' && window.LabBayes) return window.LabBayes.show(); if (st.task === 'mars' && window.LabMars) return window.LabMars.show(); if (st.task === 'selfie' && window.LabSelfie) return window.LabSelfie.show(); if (st.last && st.last.redraw) st.last.redraw(); else showModel(); }

  // ------------------------------------------------------------------ simulation helpers
  const pickF0 = (S) => { const v = E.vmaxOf(S) || 1; let vmin = Infinity; const m = S.model;
    if (S.P.elastic && S.P.kind === 'time') for (let k = 0; k < S.g.n; k++) vmin = Math.min(vmin, Math.sqrt(m.mu[k] / m.rho[k]));
    else if (S.P.wave) for (let k = 0; k < S.g.n; k++) vmin = Math.min(vmin, Math.sqrt(m[S.P.coef][k] / m[S.P.a][k]));
    return (Number.isFinite(vmin) ? vmin : v) / (10 * S.g.h); };
  function makeTimeSim(model = M, form = st.form, pde = st.pde) {
    const S = mkSim(pde, G, model, { form, scheme: st.scheme });
    S.dtStable = E.stableDt(S); const dt = st.dtUser > 0 ? st.dtUser : 0.9 * S.dtStable; S.opts.decayAmp = 0.3 / dt;
    S.opts.spongeAmp = st.fixedSponge || 3 * E.vmaxOf(S) / (G.P * G.h); S.setModel(model);
    const diag = Math.hypot(G.nx, G.nz) * G.h; let nt;
    if (S.P.wave) { const f0 = st.f0User > 0 ? st.f0User : pickF0(S); S.f0 = f0; let vmin = Infinity; for (let k = 0; k < G.n; k++) { const m = S.model; const c = S.P.elastic ? Math.sqrt(m.mu[k] / m.rho[k]) : Math.sqrt(m[S.P.coef][k] / m[S.P.a][k]); vmin = Math.min(vmin, c); }
      nt = Math.ceil((1.1 * diag / vmin + 1.5 / f0) / dt); S.wav = E.wavelet(nt, dt, f0, st.stf); }
    else if (pde === 'advdiff') { nt = Math.ceil(1.2 * G.nx * G.h / Math.max(1e-9, Math.hypot(BASE.advdiff.vx, BASE.advdiff.vz)) / dt); S.wav = new Float64Array(nt).fill(1); }
    else { const K = BASE.diffusion.K / BASE.diffusion.c; nt = Math.ceil(((0.5 * G.nx * G.h) ** 2 / (4 * K)) / dt); S.f0 = 4 / (nt * dt); S.wav = E.wavelet(nt, dt, S.f0, 'gauss'); }
    if (st.tmaxUser > 0) { nt = Math.ceil(st.tmaxUser / dt); if (S.P.wave) S.wav = E.wavelet(nt, dt, S.f0, st.stf); else if (pde === 'advdiff') S.wav = new Float64Array(nt).fill(1); else S.wav = E.wavelet(nt, dt, S.f0, 'gauss'); }
    nt = Math.min(nt, 6000); S.dt = dt; S.nt = nt; S.wav = S.wav.subarray(0, nt);
    return S;
  }
  const comp = () => (E.PDES[st.pde].fields > 1 ? G.n : 0);     // vertical component for elastic
  const srcList = (S, at = st.src, w = S.wav) => [{ k: comp() + G.idx(...at), w }];
  const allSrc = (S, w = S.wav) => st.srcs.map(p => ({ k: comp() + G.idx(...p), w }));      // all ★ fire together
  const recIdx = (recs = st.recs) => Int32Array.from(recs.map(r => comp() + G.idx(...r)));

  async function runTime(S, src, rec, { store = false, show = null, every = 10, frames = null } = {}) {
    const gen = E.forwardGen(S, src, rec, S.nt, S.dt, store, null, every); let r = gen.next();
    while (!r.done) {
      if (show) show(r.value, gen); setStatus(`${Tt('pas', 'step')} ${r.value} / ${S.nt}`);
      await tick(); r = gen.next();
    }
    return r.value;
  }

  // ------------------------------------------------------------------ task 2: simulation
  async function taskSim() {
    const P = E.PDES[st.pde];
    if (P.kind === 'freq') return st.fsum ? simFreqSum() : simFreq();
    if (P.kind === 'static') return simStatic();
    view([{ id: 'cvA', kind: 'cv' }, { id: 'tr', kind: 'plot' }]);
    $('#vtitle').innerHTML = T('Propagation du champ', 'Field propagation') + ` — ${PDE_TXT[st.pde][2]}`;
    const S = makeTimeSim(); const rec = recIdx(); const cv = $('#cvA');
    const frames = [], every = Math.max(1, Math.round(S.nt / 240)), N0 = comp();
    let amax = 0; const fieldOf = (u) => { const f = new Float32Array(G.nx * G.nz); for (let j = 0; j < G.nz; j++) for (let i = 0; i < G.nx; i++) { const v = u[N0 + G.idx(i, j)]; f[i + j * G.nx] = v; amax = Math.max(amax, Math.abs(v)); } return f; };
    let lastU = null;
    const gen = E.forwardGen(S, allSrc(S), rec, S.nt, S.dt, false, (n, u) => { if (n % every === 0) { frames.push(fieldOf(u)); lastU = u; } }, every * 2);
    let r = gen.next();
    while (!r.done) { const f = frames[frames.length - 1]; if (f) drawField(cv, f, { inner: true, diverging: true, clip: 0.15 * amax, label: Tt('champ', 'field') });
      setStatus(`${Tt('pas', 'step')} ${r.value} / ${S.nt}`); await tick(); r = gen.next(); }
    const res = r.value;
    st.last = { kind: 'sim', S, frames, amax, traces: res.traces, dt: S.dt, labels: st.recs.map((p, n) => `#${n + 1}`),
      redraw() { view([{ id: 'cvA', kind: 'cv' }, { id: 'tr', kind: 'plot' }]); $('#vtitle').innerHTML = T('Propagation du champ', 'Field propagation') + ` — ${PDE_TXT[st.pde][2]}`;
        drawField($('#cvA'), frames[Math.floor(frames.length * 0.6)] || frames[0], { inner: true, diverging: true, clip: 0.15 * amax, label: Tt('instantané', 'snapshot') });
        drawWiggles($('#tr'), this.traces, this.dt, { labels: this.labels, title: Tt('Sismogrammes aux récepteurs (amplitudes brutes)', 'Receiver traces (raw amplitudes)') });
        const tExtra = S.P.wave ? T(` Source : ${lt(...STF.find(x => x[0] === st.stf).slice(1))}, f₀ = ${fmt(S.f0)}, longueur d'onde ≈ c/f₀. Δt = ${fmt(S.dt)}, ${S.nt} pas, durée ${fmt(S.nt * S.dt)}.`, ` Source: ${lt(...STF.find(x => x[0] === st.stf).slice(1))}, f₀ = ${fmt(S.f0)}, wavelength ≈ c/f₀. Δt = ${fmt(S.dt)}, ${S.nt} steps, duration ${fmt(S.nt * S.dt)}.`)
          : T(` Δt = ${fmt(S.dt)}, ${S.nt} pas, durée ${fmt(S.nt * S.dt)}.`, ` Δt = ${fmt(S.dt)}, ${S.nt} steps, duration ${fmt(S.nt * S.dt)}.`);
        setOut(playerHTML(frames.length) + matTable(tExtra)); bindPlayer(this, every); renderDownloads(); } };
    st.last.redraw(); setStatus(`${S.nt} ${Tt('pas', 'steps')} · dt = ${fmt(S.dt)} · ${Tt('forme', 'form')} ${st.form}`);
    const pl = $('#pl'); if (pl) { $('#pfr').value = 0; pl.click(); }       // replay once at the chosen speed
  }
  // replay of the stored frames at a chosen speed (the computation itself runs as fast as it can)
  let playTimer = null;
  const playerHTML = (n) => `<div class="player"><button class="btn alt" id="pl">▶ ${T('Rejouer', 'Replay')}</button>
    <label>${T('vitesse', 'speed')} <select id="psp">${[0.25, 0.5, 1, 2, 4].map(v => `<option value="${v}" ${v === (st.playSpeed || 0.5) ? 'selected' : ''}>${v}×</option>`).join('')}</select></label>
    <input id="pfr" type="range" min="0" max="${n - 1}" value="${Math.floor(n * 0.6)}" aria-label="${Tt('instant', 'time')}"><span id="pt"></span></div>`;
  function bindPlayer(L, every) {
    const cv = $('#cvA'), fr = $('#pfr'), pt = $('#pt'), pl = $('#pl');
    const show = (f) => { drawField(cv, L.frames[f], { inner: true, diverging: true, clip: 0.15 * L.amax, label: Tt('champ', 'field') }); fr.value = f; pt.textContent = ` t = ${fmt(f * every * L.dt)}`; };
    const stop = () => { if (playTimer) cancelAnimationFrame(playTimer); playTimer = null; pl.innerHTML = '▶ ' + T('Rejouer', 'Replay'); };
    fr.oninput = () => { stop(); show(+fr.value); };
    $('#psp').onchange = (e) => { st.playSpeed = +e.target.value; };
    pl.onclick = () => {
      if (playTimer) return stop();
      let f = +fr.value >= L.frames.length - 1 ? 0 : +fr.value, t0 = performance.now(), f0 = f; pl.innerHTML = '⏸ ' + T('Pause', 'Pause');
      const step = (now) => { if (!cv.isConnected) return stop();
        f = Math.min(L.frames.length - 1, f0 + Math.max(0, Math.floor((now - t0) / 1000 * 24 * (st.playSpeed || 0.5))));
        show(f); if (f >= L.frames.length - 1) return stop(); playTimer = requestAnimationFrame(step); };
      playTimer = requestAnimationFrame(step);
    };
    show(+fr.value);
  }
  function simFreq() {
    const S = mkSim('helmholtz', G, M, { form: st.form, scheme: st.scheme });
    const LP = E.assembleBand(S, omegaPhys(), false), u = E.bandSolve(LP, S, st.srcs.map(p => ({ k: G.idx(...p), re: 1 })));
    st.last = { kind: 'freq', u, redraw() {
      view([{ id: 'cvA', kind: 'cv' }, { id: 'cvB', kind: 'cv' }]); $('#vtitle').innerHTML = T('Champ monochromatique', 'Monochromatic field') + ` — ω = ${fmt(omegaPhys())} rad/s`;
      drawField($('#cvA'), u.re, { diverging: true, label: 'Re u' }); const ab = u.re.map((v, i) => Math.hypot(v, u.im[i]));
      drawField($('#cvB'), ab, { label: '|u|' });
      setOut(`<table><tr><th>${T('récepteur', 'receiver')}</th><th>Re u</th><th>Im u</th><th>|u|</th></tr>${st.recs.map((r, n) => { const k = G.idx(...r); return `<tr><td>#${n + 1}</td><td>${fmt(u.re[k])}</td><td>${fmt(u.im[k])}</td><td>${fmt(Math.hypot(u.re[k], u.im[k]))}</td></tr>`; }).join('')}</table>` + matTable(T(` ω = ${fmt(omegaPhys())} rad/s : longueur d'onde 2πc/ω ≈ ${fmt(2 * Math.PI * c0() / omegaPhys())} dans le fond (${fmt(2 * Math.PI / st.omega)} mailles).`, ` ω = ${fmt(omegaPhys())} rad/s: wavelength 2πc/ω ≈ ${fmt(2 * Math.PI * c0() / omegaPhys())} in the background (${fmt(2 * Math.PI / st.omega)} cells).`)));
      renderDownloads(); } };
    st.last.redraw(); setStatus(Tt('résolu (LU bande)', 'solved (banded LU)'));
  }
  // Fourier synthesis: u(x,t) = (1/π) Re Σ_ω U(x,ω) W(ω) e^{iωt} Δω, compared with the time-domain solution of the same model
  async function simFreqSum() {
    const St = makeTimeSim(M, st.form, 'SH'), nt = St.nt, dt = St.dt, wav = St.wav, spAmp = St.opts.spongeAmp, rec = recIdx(st.recs.length ? st.recs : [st.src]);
    setStatus(Tt('domaine temporel…', 'time domain…'));
    const tt = (await runTime(St, allSrc(St, wav), rec, { every: 100 })).traces;
    const Sf = mkSim('helmholtz', G, M, { form: st.form, scheme: st.scheme });
    const nw = Math.max(2, st.nw), w0n = Math.max(1e-3, Math.min(st.wmin, st.wmax - 1e-3)), w0 = omegaPhys(w0n), w1 = omegaPhys(Math.max(st.wmax, w0n + 1e-3)), dw = (w1 - w0) / (nw - 1);
    const fs = [...rec].map(() => new Float64Array(nt + 1));
    const spec = [], ws = [];
    for (let q = 0; q < nw; q++) {
      const om = w0 + q * dw, wq = (q === 0 || q === nw - 1 ? 0.5 : 1) * dw;     // trapezoid weights
      let Wr = 0, Wi = 0; for (let n = 0; n < nt; n++) { Wr += wav[n] * Math.cos(om * n * dt) * dt; Wi -= wav[n] * Math.sin(om * n * dt) * dt; }
      ws.push(om); spec.push(Math.hypot(Wr, Wi));
      const ext = st.fdisc ? { w2: (2 * Math.sin(om * dt / 2) / dt) ** 2, w1: Math.sin(om * dt) / dt, spAmp } : { w2: om * om, w1: om, spAmp };
      const u = E.bandSolve(E.assembleBand(Sf, om, false, ext), Sf, st.srcs.map(p => ({ k: G.idx(...p), re: Wr, im: Wi })));
      [...rec].forEach((k, r) => { const a = u.re[k], b = u.im[k]; for (let n = 0; n <= nt; n++) { const c = Math.cos(om * n * dt), sn = Math.sin(om * n * dt); fs[r][n] += (a * c - b * sn) * wq / Math.PI; } });
      if (q % 4 === 0) { setStatus(`ω ${q + 1} / ${nw}`); await tick(); }
    }
    // reference spectrum on a fine axis, to show which part of the band was kept
    const wf = [], sf = []; for (let q = 0; q <= 200; q++) { const om = q * 2.5 * Math.max(w1, 6 * St.f0) / 200; let Wr = 0, Wi = 0; for (let n = 0; n < nt; n++) { Wr += wav[n] * Math.cos(om * n * dt) * dt; Wi -= wav[n] * Math.sin(om * n * dt) * dt; } wf.push(om); sf.push(Math.hypot(Wr, Wi)); }
    const Trec = nt * dt, Tper = 2 * Math.PI / dw, mis = tt.map((t, r) => { let d = 0, a = 0; for (let n = 0; n <= nt; n++) { d = Math.max(d, Math.abs(t[n] - fs[r][n])); a = Math.max(a, Math.abs(t[n])); } return d / (a || 1); });
    const labels = [...rec].map((_, r) => `#${r + 1}`);
    st.last = { kind: 'fsum', traces: tt.concat(fs), csvLabels: labels.map(l => l + '_time').concat(labels.map(l => l + '_freqsum')), dt, redraw() {
      view([{ id: 'cvA', kind: 'cv' }, { id: 'tr', kind: 'plot' }, { id: 'tr2', kind: 'plot' }]);
      $('#vtitle').innerHTML = T('Somme de fréquences contre domaine temporel', 'Frequency sum versus time domain') + ` — ${nw} ω`;
      drawField($('#cvA'), M[st.view], { label: st.view, secret: true });
      drawWiggles($('#tr'), tt, dt, { labels, overlay: fs, title: Tt('Temporel (noir) et somme de Helmholtz (rose)', 'Time domain (black) and Helmholtz sum (pink)') });
      const inBand = wf.map((w, k) => (w >= w0 && w <= w1 ? sf[k] : NaN));
      drawCurves($('#tr2'), wf, [{ y: sf, c: '#9aa7b8' }, { y: inBand, c: '#ff5c8a', w: 3 }], { title: Tt('|W(ω)| de l\'ondelette : bande sommée en rose, points = fréquences calculées', '|W(ω)| of the wavelet: summed band in pink, dots = computed frequencies'), xl: 'ω', points: ws.map((w, k) => [w, spec[k]]) });
      setOut(`<table><tr><th>${T('récepteur', 'receiver')}</th><th>max|u<sub>t</sub> − u<sub>ω</sub>| / max|u<sub>t</sub>|</th></tr>${(mis.length > 8 ? [[T('médiane', 'median'), [...mis].sort((a, b) => a - b)[mis.length >> 1]], [T('pire', 'worst'), Math.max(...mis)]] : mis.map((m, r) => [`#${r + 1}`, m])).map(([l, m]) => `<tr><td>${l}</td><td class="${m < 0.02 ? 'good' : 'bad'}">${m.toExponential(2)}</td></tr>`).join('')}</table>` +
        `<p>${T(`Δω = ${fmt(dw)} : la somme est périodique de période 2π/Δω = ${fmt(Tper)} ; durée enregistrée ${fmt(Trec)}.`, `Δω = ${fmt(dw)}: the sum is periodic with period 2π/Δω = ${fmt(Tper)}; recorded length ${fmt(Trec)}.`)} ` +
        (Tper < Trec ? `<b class="bad">${T('Période trop courte : repliement temporel (les arrivées tardives reviennent au début).', 'Period too short: time aliasing (late arrivals wrap around to the start).')}</b>` : `<span class="good">${T('Pas de repliement temporel.', 'No time aliasing.')}</span>`) + `</p>` +
        `<p class="status">${T(st.fdisc ? 'ω « numérique » : −ω² → −(2 sin(ωΔt/2)/Δt)², iω → i sin(ωΔt)/Δt, la même équation discrète que le schéma saute-mouton : l\'écart restant ne vient que de la bande de fréquences coupée.' : 'ω continu : la dispersion numérique du schéma temporel n\'est pas la même, un léger décalage de phase s\'accumule avec le temps.', st.fdisc ? '"Numerical" ω: −ω² → −(2 sin(ωΔt/2)/Δt)², iω → i sin(ωΔt)/Δt, the same discrete equation as the leapfrog scheme: the remaining misfit only comes from the truncated frequency band.' : 'Continuous ω: the numerical dispersion of the time scheme differs, a small phase shift builds up with time.')}</p>`);
      renderDownloads(); } };
    st.last.redraw(); setStatus(`${nw} ${Tt('résolutions de Helmholtz', 'Helmholtz solves')} + 1 ${Tt('simulation temporelle', 'time simulation')}`);
  }
  function mogiRHS(g, at, P = 1) { const [i0, j0] = at; return [{ k: g.idx(i0 + 1, j0), re: P }, { k: g.idx(i0 - 1, j0), re: -P }, { k: g.n + g.idx(i0, j0 + 1), re: P }, { k: g.n + g.idx(i0, j0 - 1), re: -P }]; }
  function simStatic() {
    const S = mkSim('static', G, M, { form: st.form }); const LP = E.assembleBand(S, 0, false);
    const srcs = st.srcs.map(p => [Math.min(G.nx - 2, Math.max(1, p[0])), Math.min(G.nz - 2, Math.max(1, p[1]))]), src = srcs[0];
    const u = E.bandSolve(LP, S, srcs.flatMap(q => mogiRHS(G, q)));
    const xs = [...Array(G.nx).keys()], uz = xs.map(i => -u.re[G.n + G.idx(i, 0)]), ux = xs.map(i => u.re[G.idx(i, 0)]);
    const sc = uz[src[0]] / E.mogi2D(0, 0, src[1], 1).uz, ana = xs.map(i => srcs.reduce((a, q) => a + sc * E.mogi2D(i, q[0], q[1], 1).uz, 0)), anx = xs.map(i => srcs.reduce((a, q) => a + sc * E.mogi2D(i, q[0], q[1], 1).ux, 0));
    st.last = { kind: 'static', u, xs, uz, ux, redraw() {
      view([{ id: 'cvA', kind: 'cv' }, { id: 'tr', kind: 'plot' }]); $('#vtitle').innerHTML = T('Déplacement statique (source dilatante)', 'Static displacement (dilating source)');
      const cvA = $('#cvA'); cvA._srcs = srcs; cvA._recs = [];
      drawField(cvA, u.re.subarray(G.n).map(v => -v), { diverging: true, label: Tt('soulèvement −uz', 'uplift −uz') });
      drawCurves($('#tr'), xs, [{ y: uz, c: themeColors().ink }, { y: ux, c: '#2b5c9e' }, { y: ana, c: '#ff5c8a', dash: [6, 4] }, { y: anx, c: '#ff5c8a', dash: [2, 4] }],
        { title: Tt('Surface : uz (noir), ux (bleu) ; tirets : Mogi 2-D analytique (milieu homogène infini)', 'Surface: uz (black), ux (blue); dashed: analytic 2-D Mogi (infinite homogeneous)'), xl: 'x' });
      renderDownloads(); } };
    st.last.redraw(); setStatus(Tt('résolu', 'solved'));
  }

  // ------------------------------------------------------------------ task 3: reciprocity
  async function taskRec() {
    const P = E.PDES[st.pde]; if (!st.recs.length) st.recs = [[Math.round(G.nx * 0.8), Math.round(G.nz * 0.3)]];
    const A = st.srcs[st.srcs.length - 1], B = st.recs[st.recs.length - 1], rows = [];   // the most recently placed ★ and ▲
    for (const form of (P.kind === 'static' ? ['div'] : P.elastic ? ['div', 'frozen'] : ['div', 'expanded', 'frozen'])) {
      let ab, ba, rel, ratio = null;
      if (P.kind === 'time') {
        const S = makeTimeSim(M, form);
        ab = (await runTime(S, srcList(S, A), recIdx([B]), { every: 100 })).traces[0];
        ba = (await runTime(S, srcList(S, B), recIdx([A]), { every: 100 })).traces[0];
        let d = 0, s = 0, na = 0, nb = 0; for (let n = 0; n < ab.length; n++) { d = Math.max(d, Math.abs(ab[n] - ba[n])); s = Math.max(s, Math.abs(ab[n]), Math.abs(ba[n])); na += ab[n] * ab[n]; nb += ab[n] * ba[n]; } rel = d / (s || 1);
        if (form === 'frozen' && !P.elastic && !P.adv) ratio = na / (nb || 1);
        if (form === st.form) st.recTr = { ab, ba, dt: S.dt };
      } else {
        const S = mkSim(st.pde, G, M, { form }), LP = E.assembleBand(S, omegaPhys(), false), c = comp();
        const uA = E.bandSolve(LP, S, [{ k: c + G.idx(...A), re: 1 }]), uB = E.bandSolve(LP, S, [{ k: c + G.idx(...B), re: 1 }]);
        const a = [uA.re[c + G.idx(...B)], uA.im[c + G.idx(...B)]], b = [uB.re[c + G.idx(...A)], uB.im[c + G.idx(...A)]];
        rel = Math.hypot(a[0] - b[0], a[1] - b[1]) / Math.max(Math.hypot(...a), Math.hypot(...b)); ab = a; ba = b;
      }
      if (form === 'frozen' && P.kind !== 'time' && !P.elastic) ratio = Math.hypot(...ab) / Math.hypot(...ba);
      rows.push([form, rel, ratio]);
    }
    const ok = (v) => v < 1e-10;
    st.last = { kind: 'rec', rows, redraw() {
      const time = P.kind === 'time';
      view(time ? [{ id: 'cvA', kind: 'cv' }, { id: 'tr', kind: 'plot' }] : [{ id: 'cvA', kind: 'cv' }]);
      $('#vtitle').innerHTML = T('Réciprocité : A → B contre B → A', 'Reciprocity: A → B versus B → A');
      const cvA = $('#cvA'); cvA._srcs = [A]; cvA._recs = [B]; drawField(cvA, M[st.view], { label: st.view, secret: true });
      if (time && st.recTr) drawWiggles($('#tr'), [st.recTr.ab], st.recTr.dt, { labels: ['A→B'], overlay: [st.recTr.ba], title: Tt(`Forme ${st.form} : noir A→B, rose B→A`, `Form ${st.form}: black A→B, pink B→A`) });
      setOut(`<table><tr><th>${T('forme', 'form')}</th><th>max|AB − BA| / max|AB|</th><th></th></tr>` + rows.map(([f, r]) =>
        `<tr><td>${T(...FORMS[f])}</td><td>${r.toExponential(2)}</td><td class="${ok(r) ? 'good' : 'bad'}">${ok(r) ? T('réciproque', 'reciprocal') : T('non réciproque', 'not reciprocal')}</td></tr>`).join('') + '</table>' +
        (() => { const fr = rows.find(r => r[0] === 'frozen' && r[2] !== null); if (!fr) return ''; const c = E.PDES[st.pde].coef, cA = M[c][G.idx(...A)], cB = M[c][G.idx(...B)];
          return `<p>${T(`Forme figée : G(A,B)/G(B,A) = ${fmt(fr[2])} et ${c}(B)/${c}(A) = ${fmt(cB / cA)}. L'opérateur μ∇²u est symétrique pour le produit scalaire pondéré par 1/μ : la réciprocité ne tient qu'à ce facteur près, et exactement si A et B sont dans le même matériau.`, `Frozen form: G(A,B)/G(B,A) = ${fmt(fr[2])} and ${c}(B)/${c}(A) = ${fmt(cB / cA)}. The operator μ∇²u is symmetric for the inner product weighted by 1/μ: reciprocity holds only up to this factor, and exactly when A and B sit in the same material.`)}</p>`; })() +
        `<p class="status">${T('Auto-adjoint ⇔ matrice K symétrique ⇔ G(A,B) = G(B,A). Avec un modèle homogène, les trois formes coïncident : placez A ou B dans une hétérogénéité.', 'Self-adjoint ⇔ symmetric K ⇔ G(A,B) = G(B,A). In a homogeneous model the three forms coincide: put A or B inside a heterogeneity.')}</p>`);
      renderDownloads(); } };
    st.last.redraw(); setStatus(Tt('fait', 'done'));
  }

  // ------------------------------------------------------------------ task 4: kernels, Born vs adjoint
  async function taskKer() {
    const P = E.PDES[st.pde], v = st.view; if (!st.recs.length) st.recs = [[Math.round(G.nx * 0.8), Math.round(G.nz * 0.3)]];
    let K, Jf;
    if (P.kind === 'time' && st.kerMode !== 'energy') return kerTimeWindow();
    if (P.kind === 'time') {
      const S = makeTimeSim(), recK = recIdx(st.recs);
      const fw = await runTime(S, allSrc(S), recK, { store: true, every: 50 });
      const tr = fw.traces[0];
      // J = ½ Σ_r Σ_t u_r(t)²  (energy at all receivers): adjoint source at receiver r = u_r(t)
      const gen = E.adjointGen(S, [...recK].map((k, r) => ({ k, w: fw.traces[r] })), S.nt, S.dt, fw.hist, [v], null, 50); let r = gen.next();
      while (!r.done) { setStatus(`${Tt('adjoint, pas', 'adjoint, step')} ${r.value}`); await tick(); r = gen.next(); }
      K = r.value[v];
      Jf = async (mm) => { const S2 = mkSim(st.pde, G, mm, { form: st.form, scheme: st.scheme, decayAmp: S.opts.decayAmp, spongeAmp: S.opts.spongeAmp }); S2.wav = S.wav; S2.nt = S.nt; S2.dt = S.dt;
        const ts = (await runTime(S2, allSrc(S2, S.wav), recK, { every: 400 })).traces; let j = 0; for (const t of ts) for (const x of t) j += 0.5 * x * x; return { j, t: ts[0] }; };
      st.kerTr = { tr, dt: S.dt };
    } else {
      const S = mkSim(st.pde, G, M, { form: st.form }), c = comp(), kB = st.recs.map(r => c + G.idx(...r));
      const rhs = P.kind === 'static' ? st.srcs.flatMap(q => mogiRHS(G, q)) : st.srcs.map(q => ({ k: c + G.idx(...q), re: 1 }));
      const u = E.bandSolve(E.assembleBand(S, omegaPhys(), false), S, rhs);
      const lam = E.bandSolve(E.assembleBand(S, omegaPhys(), true), S, kB.map(k => ({ k, re: u.re[k], im: -u.im[k] })));
      K = E.gradBand(S, omegaPhys(), u, lam, [v])[v];
      Jf = async (mm) => { const S2 = mkSim(st.pde, G, mm, { form: st.form }); const w = E.bandSolve(E.assembleBand(S2, omegaPhys(), false), S2, rhs); return { j: kB.reduce((a, k) => a + 0.5 * (w.re[k] ** 2 + w.im[k] ** 2), 0) }; };
    }
    const born = [];
    st.last = { kind: 'ker', K, born, redraw() {
      view([{ id: 'cvA', kind: 'cv' }, { id: 'cvB', kind: 'cv' }].concat(P.kind === 'time' ? [{ id: 'tr', kind: 'plot' }] : []));
      $('#vtitle').innerHTML = T(`Noyau ∂J/∂${v}, J = ½ Σ<sub>r</sub> Σ<sub>t</sub> u<sub>r</sub>²`, `Kernel ∂J/∂${v}, J = ½ Σ<sub>r</sub> Σ<sub>t</sub> u<sub>r</sub>²`);
      let am = 0; for (let j = 0; j < G.nz; j++) for (let i = 0; i < G.nx; i++) am = Math.max(am, Math.abs(K[G.idx(i, j)]));
      drawField($('#cvA'), M[v], { label: v, secret: true });
      const cvB = $('#cvB'); drawField(cvB, K, { diverging: true, clip: 0.3 * am, label: Tt('noyau adjoint (cliquez : test de Born)', 'adjoint kernel (click: Born test)') });
      cvB._onPick = async (i, j) => { if (st.busy) return; st.busy = true; try {
        const k = G.idx(i, j), eps = 1e-4 * BASE[st.pde][v]; const mp = E.cloneModel(M), mn = E.cloneModel(M); mp[v][k] += eps; mn[v][k] -= eps;
        const a = await Jf(mp), b = await Jf(mn); const fd = (a.j - b.j) / (2 * eps);
        born.push({ i, j, adj: K[k], fd, dtr: a.t ? a.t.map((x, n) => (x - b.t[n]) / (2 * eps)) : null }); this.redraw(); } finally { st.busy = false; } };
      if (P.kind === 'time' && st.kerTr) { const last = born[born.length - 1];
        drawWiggles($('#tr'), [st.kerTr.tr].concat(last && last.dtr ? [last.dtr.map(x => x * BASE[st.pde][v] * 0.1)] : []), st.kerTr.dt,
          { labels: ['u₁', 'δu₁'], colors: [themeColors().ink, '#2b5c9e'], title: Tt('Trace au récepteur 1 et sismogramme de Born δu₁ pour δm = 10 % au point cliqué', 'Trace at receiver 1 and Born seismogram δu₁ for a 10 % δm at the clicked point') }); }
      setOut(born.length ? `<table><tr><th>${T('point', 'point')}</th><th>${T('adjoint', 'adjoint')}</th><th>${T('Born (différences finies)', 'Born (finite differences)')}</th><th>${T('rapport', 'ratio')}</th></tr>` +
        born.map(b => `<tr><td>(${b.i}, ${b.j})</td><td>${fmt(b.adj)}</td><td>${fmt(b.fd)}</td><td>${(b.adj / b.fd).toFixed(6)}</td></tr>`).join('') + '</table>'
        : T('Cliquez sur le noyau pour comparer, en un point, le gradient adjoint et la dérivée par perturbation (Born) — sans aucun facteur empirique.', 'Click on the kernel to compare, at one point, the adjoint gradient and the perturbation (Born) derivative — no empirical factor.'));
      renderDownloads(); } };
    st.last.redraw(); setStatus(Tt('noyau calculé', 'kernel computed'));
  }

  // ------------------------------------------------------------------ task 3b: partial-derivative movie and travel-time kernel
  // Both use one receiver r and a time window [n1, n2] of its trace u_r(t).
  //  movie:  K_n(x) = ∂u_r(t_n)/∂m(x)   (adjoint source = a discrete delta at t_n, one adjoint run per frame)
  //  travel time (cross-correlation, Marquering et al. 1999, Tromp et al. 2005):
  //     δT = −Σ_n w_n u̇_n δu_n Δt / Σ_n w_n u̇_n² Δt   ⇒   K_T(x) = Σ_n a_n K_n(x),  a_n = −w_n u̇_n / Σ w u̇² Δt
  //     i.e. the window integral of the movie weighted by the velocity, obtained with ONE adjoint run (source a_n).
  async function kerTimeWindow() {
    const v = st.view, S = makeTimeSim(), r = Math.min(st.kerRec, st.recs.length - 1), recK = recIdx([st.recs[r]]);
    const fw = await runTime(S, allSrc(S), recK, { store: true, every: 50 });
    const u = fw.traces[0], nt = u.length, dt = S.dt;
    if (st.winAuto) {   // default window: around the first arrival (onset − 1 period, onset + 2 periods)
      let am = 0; for (const x of u) am = Math.max(am, Math.abs(x)); let n0 = 0; while (n0 < nt - 1 && Math.abs(u[n0]) < 0.05 * am) n0++;
      const Pn = S.f0 ? Math.round(1 / (S.f0 * dt)) : Math.round(0.1 * nt);
      st.win = [Math.max(1, n0 - Pn) / (nt - 1), Math.min(nt - 2, n0 + 2 * Pn) / (nt - 1)];
      for (const [id, x] of [['w1', st.win[0]], ['w2', st.win[1]]]) { const el = $('#' + id + 's'); if (el) { el.value = Math.round(100 * x); $('#' + id + 'v').textContent = Math.round(100 * x); } }
    }
    const n1 = Math.max(1, Math.floor(st.win[0] * (nt - 1))), n2 = Math.min(nt - 2, Math.max(n1 + 2, Math.floor(st.win[1] * (nt - 1))));
    const w = new Float64Array(nt); for (let n = n1; n <= n2; n++) { const x = (n - n1) / (n2 - n1); w[n] = Math.sin(Math.PI * x) ** 2; }   // Hann taper
    const ud = new Float64Array(nt); for (let n = 1; n < nt - 1; n++) ud[n] = (u[n + 1] - u[n - 1]) / (2 * dt);
    const adjRun = async (src, nEnd, label) => { const gen = E.adjointGen(S, [{ k: recK[0], w: src }], nEnd, dt, fw.hist, [v], null, 100); let q = gen.next();
      while (!q.done) { setStatus(label + ` · ${q.value}`); await tick(); q = gen.next(); } return q.value[v]; };
    const tLabel = Tt('fenêtre', 'window') + ` [${fmt(n1 * dt)}, ${fmt(n2 * dt)}]`;
    if (st.kerMode === 'tt') {
      let Nn = 0; for (let n = 0; n < nt; n++) Nn += w[n] * ud[n] * ud[n] * dt;
      if (!(Nn > 0)) { setStatus(Tt('fenêtre vide : déplacez-la sur une arrivée', 'empty window: move it onto an arrival')); return; }
      const a = new Float64Array(nt); for (let n = 0; n < nt; n++) a[n] = -w[n] * ud[n] * dt / Nn;
      const KT = await adjRun(a, nt - 1, Tt('adjoint (temps de trajet)', 'adjoint (travel time)'));
      const dT = (tr) => { let s = 0; for (let n = 0; n < nt; n++) s += a[n] * (tr[n] - u[n]); return s; };     // linearised δT of a perturbed trace
      const runP = async (mm) => { const S2 = mkSim(st.pde, G, mm, { form: st.form, scheme: st.scheme, decayAmp: S.opts.decayAmp, spongeAmp: S.opts.spongeAmp }); S2.wav = S.wav; S2.nt = S.nt; S2.dt = S.dt;
        return (await runTime(S2, allSrc(S2, S.wav), recK, { every: 400 })).traces[0]; };
      const born = [];
      st.last = { kind: 'kerT', K: KT, traces: [u], dt, csvLabels: [`u_rec${r + 1}`], redraw() {
        view([{ id: 'cvA', kind: 'cv' }, { id: 'cvB', kind: 'cv' }, { id: 'tr', kind: 'plot' }]);
        $('#vtitle').innerHTML = T(`Noyau de temps de trajet ∂T/∂${v} (corrélation croisée), récepteur ${r + 1}`, `Travel-time kernel ∂T/∂${v} (cross-correlation), receiver ${r + 1}`);
        let am = 0; for (let j = 0; j < G.nz; j++) for (let i = 0; i < G.nx; i++) am = Math.max(am, Math.abs(KT[G.idx(i, j)]));
        drawField($('#cvA'), M[v], { label: v, secret: true });
        const cvB = $('#cvB'); cvB._recs = [st.recs[r]]; drawField(cvB, KT, { diverging: true, clip: 0.4 * am, label: Tt('∂T/∂m (cliquez : test)', '∂T/∂m (click: test)') });
        cvB._onPick = async (i, j) => { if (st.busy) return; st.busy = true; try {
          const k = G.idx(i, j), eps = 1e-4 * BASE[st.pde][v]; const mp = E.cloneModel(M), mn = E.cloneModel(M); mp[v][k] += eps; mn[v][k] -= eps;
          const fd = (dT(await runP(mp)) - dT(await runP(mn))) / (2 * eps); born.push({ i, j, adj: KT[k], fd }); this.redraw(); } finally { st.busy = false; } };
        drawWiggles($('#tr'), [u], dt, { labels: [`#${r + 1}`], win: [n1, n2], title: Tt(`Trace du récepteur ${r + 1} et ${tLabel} (Hann)`, `Trace of receiver ${r + 1} and ${tLabel} (Hann)`) });
        setOut(`<p>${T('δT = −∫ w(t) u̇(t) δu(t) dt / ∫ w(t) u̇(t)² dt : un retard est positif. Le noyau est l\'intégrale, sur la fenêtre, du film des dérivées partielles pondéré par −w u̇ / N — calculée ici en une seule simulation adjointe.', 'δT = −∫ w(t) u̇(t) δu(t) dt / ∫ w(t) u̇(t)² dt: a delay is positive. The kernel is the window integral of the partial-derivative movie weighted by −w u̇ / N — computed here with a single adjoint simulation.')}</p>` +
          (born.length ? `<table><tr><th>${T('point', 'point')}</th><th>${T('adjoint', 'adjoint')}</th><th>${T('différences finies', 'finite differences')}</th><th>${T('rapport', 'ratio')}</th></tr>` + born.map(b => `<tr><td>(${b.i}, ${b.j})</td><td>${fmt(b.adj)}</td><td>${fmt(b.fd)}</td><td>${(b.adj / b.fd).toFixed(6)}</td></tr>`).join('') + '</table>'
            : `<p class="status">${T('Cliquez sur le noyau : δT linéarisé par différences finies contre le noyau adjoint.', 'Click on the kernel: linearised δT by finite differences against the adjoint kernel.')}</p>`));
        renderDownloads(); } };
      st.last.redraw(); setStatus(Tt('noyau de temps de trajet calculé', 'travel-time kernel computed'));
      return;
    }
    // partial-derivative movie
    const nf = Math.max(4, st.nFrames), ns = [...new Set(Array.from({ length: nf }, (_, q) => Math.round(n1 + (n2 - n1) * q / (nf - 1))))];
    const frames = []; let am = 0;
    for (let q = 0; q < ns.length; q++) {
      const d = new Float64Array(nt); d[ns[q]] = 1;
      const Kn = await adjRun(d, ns[q], `${Tt('film', 'movie')} ${q + 1}/${ns.length}`);
      const f = new Float32Array(G.nx * G.nz); for (let j = 0; j < G.nz; j++) for (let i = 0; i < G.nx; i++) { const x = Kn[G.idx(i, j)]; f[i + j * G.nx] = x; am = Math.max(am, Math.abs(x)); }
      frames.push(f);
    }
    st.last = { kind: 'kerMovie', frames, amax: am, traces: [u], dt, csvLabels: [`u_rec${r + 1}`], redraw() {
      view([{ id: 'cvA', kind: 'cv' }, { id: 'tr', kind: 'plot' }]);
      $('#vtitle').innerHTML = T(`Film des dérivées partielles ∂u<sub>${r + 1}</sub>(t)/∂${v}(x)`, `Movie of the partial derivatives ∂u<sub>${r + 1}</sub>(t)/∂${v}(x)`);
      const cv = $('#cvA'); cv._recs = [st.recs[r]];
      setOut(moviePlayerHTML(frames.length) + `<p>${T('Chaque image est la dérivée de la trace au temps t par rapport au modèle en chaque point : une simulation adjointe dont la source est un Dirac en t au récepteur. Les zones de Fresnel s\'élargissent avec t ; l\'intégrale sur la fenêtre, pondérée par −w u̇ / N, donne le noyau de temps de trajet.', 'Each image is the derivative of the trace at time t with respect to the model at each point: an adjoint simulation whose source is a Dirac at t at the receiver. The Fresnel zones widen with t; the window integral, weighted by −w u̇ / N, gives the travel-time kernel.')}</p>`);
      const fr = $('#mfr'), pl = $('#mpl');
      const show = (f) => { drawField(cv, frames[f], { inner: true, diverging: true, clip: 0.4 * am, label: `∂u/∂${v}` }); fr.value = f; $('#mpt').textContent = ` t = ${fmt(ns[f] * dt)}`;
        drawWiggles($('#tr'), [u], dt, { labels: [`#${r + 1}`], win: [n1, n2], cursor: ns[f], title: Tt(`Trace du récepteur ${r + 1} : ${tLabel}, curseur = instant de l'image`, `Trace of receiver ${r + 1}: ${tLabel}, cursor = time of the image`) }); };
      let timer = null; const stop = () => { if (timer) clearInterval(timer); timer = null; pl.innerHTML = '▶ ' + T('Lire', 'Play'); };
      fr.oninput = () => { stop(); show(+fr.value); };
      pl.onclick = () => { if (timer) return stop(); let f = +fr.value >= frames.length - 1 ? 0 : +fr.value; pl.innerHTML = '⏸ ' + T('Pause', 'Pause');
        timer = setInterval(() => { if (!cv.isConnected) return stop(); show(f); if (++f >= frames.length) stop(); }, 1000 / (8 * (st.playSpeed || 0.5) * 2)); };
      $('#msp').onchange = (e) => { st.playSpeed = +e.target.value; };
      show(0); renderDownloads(); } };
    st.last.redraw(); setStatus(`${ns.length} ${Tt('simulations adjointes', 'adjoint simulations')}`);
  }
  const moviePlayerHTML = (n) => `<div class="player"><button class="btn alt" id="mpl">▶ ${T('Lire', 'Play')}</button>
    <label>${T('vitesse', 'speed')} <select id="msp">${[0.25, 0.5, 1, 2, 4].map(x => `<option value="${x}" ${x === (st.playSpeed || 0.5) ? 'selected' : ''}>${x}×</option>`).join('')}</select></label>
    <input id="mfr" type="range" min="0" max="${n - 1}" value="0" aria-label="${Tt('image', 'frame')}"><span id="mpt"></span></div>`;

  // ------------------------------------------------------------------ task 7: optimisers (gradient descent, L-BFGS, Gauss-Newton with the full Hessian)
  // Same data, same unknowns (velocity on blocks of bs×bs cells), same starting model: only the way of using the derivatives changes.
  //  · gradient descent and L-BFGS: gradient by the adjoint (per iteration: 1 forward + 1 adjoint per shot, plus forwards for the line search)
  //  · Gauss-Newton: the full Jacobian J = ∂d/∂q (one forward per block and per shot), H = JᵀJ, then (H + λ D) δq = −Jᵀ r.
  //    The rows of J are the sensitivity kernels ∂d_sr(t)/∂q: the kernel movie shows them for one source–receiver pair.
  const OPT_M = [['gd', 'Descente de gradient', 'Gradient descent', '#2b8cbe'], ['lbfgs', 'L-BFGS', 'L-BFGS', '#ff5c8a'], ['gn', 'Gauss-Newton (hessien complet)', 'Gauss-Newton (full Hessian)', '#1a8f5a']];
  st.opt = { ns: 3, nr: 10, bs: 4, it: 8, use: { gd: true, lbfgs: true, gn: true }, ks: 0, kr: 4 };
  function optCtl() { const O = st.opt;
    return `<h2>${T('Comparer les optimiseurs', 'Compare the optimisers')}</h2>
      <p class="hint">${T('Ondes acoustiques (SH), grille 48 × 28. Même modèle vrai (un disque rapide, un disque lent, une couche profonde), mêmes données, mêmes inconnues (la vitesse par blocs), même modèle de départ homogène : seule la façon d\'utiliser les dérivées change.', 'Acoustic (SH) waves, 48 × 28 grid. Same true model (a fast disc, a slow disc, a deep layer), same data, same unknowns (velocity on blocks), same homogeneous starting model: only the way the derivatives are used changes.')}</p>
      <div class="f"><label>${T('Méthodes', 'Methods')}</label>${OPT_M.map(([k, fr, en, c]) => `<label class="ck"><input type="checkbox" data-om="${k}" ${O.use[k] ? 'checked' : ''}> <span style="color:${c};font-weight:600">■</span> ${T(fr, en)}</label>`).join('')}</div>
      <div class="two"><div class="f"><label for="ons">${T('Sources ★ (au plus 3)', 'Sources ★ (at most 3)')} = <b id="onsv">${O.ns}</b></label><input id="ons" type="range" min="1" max="3" step="1" value="${O.ns}"></div>
        <div class="f"><label for="onr">${T('Récepteurs ▲ (au plus 10)', 'Receivers ▲ (at most 10)')} = <b id="onrv">${O.nr}</b></label><input id="onr" type="range" min="3" max="10" step="1" value="${O.nr}"></div></div>
      <div class="two"><div class="f"><label for="obs">${T('Taille des blocs (mailles)', 'Block size (cells)')} = <b id="obsv">${O.bs}</b></label><input id="obs" type="range" min="3" max="8" step="1" value="${O.bs}"></div>
        <div class="f"><label for="oit">${T('Itérations', 'Iterations')} = <b id="oitv">${O.it}</b></label><input id="oit" type="range" min="1" max="15" step="1" value="${O.it}"></div></div>
      <p class="hint" id="ocost"></p>
      <div class="f"><label class="ck"><input type="checkbox" id="hid" ${st.hidden ? 'checked' : ''}> ${T('Cacher le modèle vrai', 'Hide the true model')}</label></div>
      <div class="row2"><button class="btn" id="go">${T('Lancer la comparaison', 'Run the comparison')}</button></div>`; }
  function optCost() { const O = st.opt, nb = Math.ceil(48 / O.bs) * Math.ceil(28 / O.bs);
    return T(`${nb} inconnues. Par itération : descente de gradient et L-BFGS ≈ ${O.ns} directes + ${O.ns} adjointes (+ ${O.ns} directes par essai de pas) ; Gauss-Newton ≈ ${nb * O.ns} directes pour le jacobien (une par bloc et par tir) + ${O.ns} par essai. Le hessien complet coûte cher : c'est la question de cette tâche.`,
      `${nb} unknowns. Per iteration: gradient descent and L-BFGS ≈ ${O.ns} forward + ${O.ns} adjoint (+ ${O.ns} forward per step trial); Gauss-Newton ≈ ${nb * O.ns} forward for the Jacobian (one per block and per shot) + ${O.ns} per trial. The full Hessian is expensive: that is the question of this task.`); }
  function bindOptCtl() { const O = st.opt, sl = (id, k) => { const el = $('#' + id); if (!el) return; el.oninput = () => { O[k] = +el.value; $('#' + id + 'v').textContent = el.value; $('#ocost').innerHTML = optCost(); }; };
    sl('ons', 'ns'); sl('onr', 'nr'); sl('obs', 'bs'); sl('oit', 'it'); $('#ocost').innerHTML = optCost();
    for (const c of document.querySelectorAll('[data-om]')) c.onchange = () => { O.use[c.dataset.om] = c.checked; };
    const h = $('#hid'); if (h) h.onchange = (e) => { st.hidden = e.target.checked; redrawAll(); }; }
  async function taskOpt() {
    const O = st.opt; st.pde = 'SH'; st.form = 'div'; if (st.units === 'SI') st.h = H_SI.SH; st.nx = 48; st.nz = 28; G = makeGridFor('SH');
    const base = BASE.SH, mTrue = E.uniformModel(G, base), m0 = E.uniformModel(G, base);
    const fac = (i, j) => (((i - 15) ** 2 + (j - 12) ** 2 < 16) ? 1.25 : ((i - 33) ** 2 + (j - 14) ** 2 < 16) ? 0.8 : 1) * (j > 21 ? 1.15 : 1);
    for (let j = -G.P; j < G.nz + G.P; j++) for (let i = -G.P; i < G.nx + G.P; i++) { const ii = Math.min(G.nx - 1, Math.max(0, i)), jj = Math.min(G.nz - 1, Math.max(0, j)); mTrue.mu[G.idx(i, j)] *= fac(ii, jj) ** 2; }
    M = mTrue; st.view = 'mu';
    const ns = O.ns, nr = O.nr, shots = [...Array(ns)].map((_, q) => [Math.round((q + 0.5) * G.nx / ns), 2]), recs = [...Array(nr)].map((_, q) => [Math.round(2 + (G.nx - 5) * q / (nr - 1)), 2]);
    st.srcs = shots; st.recs = recs;
    const bs = O.bs, nbx = Math.ceil(G.nx / bs), nbz = Math.ceil(G.nz / bs), nb = nbx * nbz, blk = (i, j) => Math.floor(i / bs) + Math.floor(j / bs) * nbx;
    const S = makeTimeSim(mTrue, 'div'), nt = S.nt, dt = S.dt, wav = S.wav, decay = S.opts.decayAmp, sponge = S.opts.spongeAmp, rec = recIdx(recs);
    const sim = (m) => { const Sx = mkSim('SH', G, m, { form: 'div', scheme: st.scheme, decayAmp: decay, spongeAmp: sponge }); Object.assign(Sx, { nt, dt, wav }); return Sx; };
    const c0 = Math.sqrt(base.mu / base.rho);
    const toQ = (q) => { const p = new Float64Array(G.n); for (let j = 0; j < G.nz; j++) for (let i = 0; i < G.nx; i++) p[G.idx(i, j)] = q[blk(i, j)]; padCopy(p); return p; };
    const modelOf = (q) => toModel(toQ(q), 'SH', m0);
    setStatus(Tt('données observées…', 'observed data…'));
    const obs = []; for (const sh of shots) obs.push((await runTime(S, srcList(S, sh, wav), rec, { every: 400 })).traces);
    // counters shared by the three methods (reset for each)
    let cnt = null; const t0 = () => ({ fwd: 0, adj: 0, ms: 0 });
    async function forwardAll(q, store) { const Sx = sim(modelOf(q)), fws = []; let J = 0; const tA = performance.now();
      for (let s = 0; s < ns; s++) { const fw = E.runForward(Sx, srcList(Sx, shots[s], wav), rec, nt, dt, store); fws.push(fw); cnt.fwd++;
        for (let r = 0; r < nr; r++) for (let n = 0; n <= nt; n++) { const x = fw.traces[r][n] - obs[s][r][n]; J += 0.5 * x * x; } await tick(); }
      cnt.ms += performance.now() - tA; return { q, Sx, fws, J }; }
    async function gradOf(e) { const tA = performance.now(), gq = new Float64Array(nb), m = modelOf(e.q), p = toQ(e.q);
      for (let s = 0; s < ns; s++) { const adj = [...rec].map((k, r) => ({ k, w: e.fws[s].traces[r].map((v, n) => v - obs[s][r][n]) }));
        const g = E.runAdjoint(e.Sx, adj, nt, dt, e.fws[s].hist, ['mu']); cnt.adj++; const gc = chain(g, p, m, 'SH');
        for (let j = 0; j < G.nz; j++) for (let i = 0; i < G.nx; i++) gq[blk(i, j)] += gc[G.idx(i, j)] * Math.min(1, j / 5); await tick(); }   // same surface taper as task 5 (sources and receivers at j = 2)
      e.fws.forEach(f => { f.hist = null; }); cnt.ms += performance.now() - tA; e.g = gq; return gq; }
    const dotq = (a, b) => { let x = 0; for (let k = 0; k < a.length; k++) x += a[k] * b[k]; return x; };
    const clampQ = (q) => q.map(x => Math.min(3 * c0, Math.max(0.3 * c0, x)));
    const runs = {}; const q0 = new Float64Array(nb).fill(c0); const qTrue = new Float64Array(nb), cntB = new Float64Array(nb);
    for (let j = 0; j < G.nz; j++) for (let i = 0; i < G.nx; i++) { qTrue[blk(i, j)] += Math.sqrt(mTrue.mu[G.idx(i, j)] / mTrue.rho[G.idx(i, j)]); cntB[blk(i, j)]++; } for (let b = 0; b < nb; b++) qTrue[b] /= cntB[b];
    const err = (q) => { let a = 0, b = 0; for (let k = 0; k < nb; k++) { a += (q[k] - qTrue[k]) ** 2; b += (q0[k] - qTrue[k]) ** 2; } return Math.sqrt(a / b); };
    let kernel = null, hess = null;
    const view6 = () => { st.last.redraw(); };
    st.last = { kind: 'opt', redraw() {
      view([{ id: 'cvA', kind: 'cv' }, ...OPT_M.filter(([k]) => runs[k]).map(([k]) => ({ id: 'cv_' + k, kind: 'cv' })), ...(kernel ? [{ id: 'cvK', kind: 'cv' }] : []), { id: 'tr', kind: 'plot' }, ...(hess ? [{ id: 'hs', kind: 'plot' }] : [])]);
      $('#vtitle').innerHTML = T('Optimiseurs : même problème, trois façons de descendre', 'Optimisers: same problem, three ways down');
      const pT = fromModel(mTrue, 'SH'); let lo = Math.min(...pT), hi = Math.max(...pT);
      const a = $('#cvA'); a._srcs = shots; a._recs = recs; drawField(a, pT, { label: Tt('vitesse vraie', 'true velocity'), vmin: lo, vmax: hi, secret: true });
      for (const [k, fr, en] of OPT_M) if (runs[k]) { const c = $('#cv_' + k); c._srcs = shots; c._recs = recs; drawField(c, toQ(runs[k].q), { label: Tt(fr, en) + ` · ${runs[k].it} it.`, vmin: lo, vmax: hi }); }
      // convergence against the number of simulations (forward + adjoint)
      drawMultiCurves($('#tr'), OPT_M.filter(([k]) => runs[k]).map(([k, fr, en, c]) => ({ x: runs[k].hist.map(h => h.sims), y: runs[k].hist.map(h => h.J), c, label: Tt(fr, en) })),
        { title: Tt('Coût J / J₀ (log) en fonction du nombre de simulations (directes + adjointes, échelle log)', 'Misfit J / J₀ (log) against the number of simulations (forward + adjoint, log scale)'), xl: Tt('simulations', 'simulations'), logy: true, logx: true });
      if (hess) { $('#hs').style.maxWidth = '560px'; $('#hs').parentElement.style.justifySelf = 'start'; } if (hess) drawMatrix($('#hs'), hess.H, nb, Tt(`Hessien de Gauss-Newton JᵀJ (${nb} × ${nb} blocs, |valeurs| normalisées, log) : la diagonale = éclairage, hors diagonale = compromis entre blocs`, `Gauss-Newton Hessian JᵀJ (${nb} × ${nb} blocks, normalised |values|, log): diagonal = illumination, off-diagonal = trade-offs between blocks`));
      let tab = `<table><tr><th>${T('méthode', 'method')}</th><th>${T('itérations', 'iterations')}</th><th>${T('directes', 'forward')}</th><th>${T('adjointes', 'adjoint')}</th><th>${T('temps', 'time')}</th><th>J / J₀</th><th>${T('erreur du modèle', 'model error')}</th></tr>`;
      for (const [k, fr, en, c] of OPT_M) if (runs[k]) { const R = runs[k], L = R.hist.at(-1); tab += `<tr><td><span style="color:${c}">■</span> ${T(fr, en)}</td><td>${R.it}</td><td>${R.cnt.fwd}</td><td>${R.cnt.adj}</td><td>${(R.cnt.ms / 1000).toFixed(1)} s</td><td>${fmt(L.J)}</td><td>${st.hidden ? '?' : fmt(err(R.q))}</td></tr>`; }
      tab += '</table>';
      const kHTML = kernel ? `<h3 style="margin:10px 0 4px">${T('Film des noyaux (lignes du jacobien)', 'Kernel movie (rows of the Jacobian)')}</h3>
        <div class="two"><div class="f"><label for="oks">★</label><select id="oks">${shots.map((_, q) => `<option value="${q}" ${q === O.ks ? 'selected' : ''}>★ ${q + 1}</option>`).join('')}</select></div><div class="f"><label for="okr">▲</label><select id="okr">${recs.map((_, q) => `<option value="${q}" ${q === O.kr ? 'selected' : ''}>▲ ${q + 1}</option>`).join('')}</select></div></div>` + moviePlayerHTML(kernel.nf)
        + `<p class="hint">${T('Chaque image : ∂d(t)/∂q, la dérivée de la trace ▲ au temps t par rapport à la vitesse de chaque bloc, dans le modèle de départ. Ce sont les colonnes du jacobien calculées pour Gauss-Newton, relues ligne par ligne : on voit la zone sensible (la « banane ») s\'ouvrir puis rebondir sur la couche.', 'Each frame: ∂d(t)/∂q, the derivative of the ▲ trace at time t with respect to the velocity of each block, in the starting model. These are the Jacobian columns computed for Gauss-Newton, read row by row: one sees the sensitive zone (the « banana ») open and then bounce off the layer.')}</p>` : '';
      setOut(tab + `<p>${T('À comparer : le coût d\'une itération (colonnes « directes » et « adjointes ») et ce qu\'elle rapporte (J / J₀). Gauss-Newton descend en très peu d\'itérations mais chacune coûte des centaines de simulations ; L-BFGS approche la courbure avec les gradients successifs, pour presque rien.', 'Compare the cost of an iteration (« forward » and « adjoint » columns) with what it buys (J / J₀). Gauss-Newton goes down in very few iterations but each costs hundreds of simulations; L-BFGS approximates the curvature from successive gradients, almost for free.')}</p>` + kHTML);
      if (kernel) { const cK = $('#cvK'), fr = $('#mfr'), pl = $('#mpl');
        const frameOf = (f) => { const s = +O.ks, r = +O.kr, n = kernel.ns[f], out = new Float32Array(G.nx * G.nz); let am = 0;
          for (let b = 0; b < nb; b++) am = Math.max(am, Math.abs(kernel.J[(b * ns + s) * nr * (nt + 1) + r * (nt + 1) + n]));
          for (let j = 0; j < G.nz; j++) for (let i = 0; i < G.nx; i++) { // bilinear between block centres, for a smooth picture
            const x = (i + 0.5) / bs - 0.5, z = (j + 0.5) / bs - 0.5, i0 = Math.max(0, Math.min(nbx - 1, Math.floor(x))), j0 = Math.max(0, Math.min(nbz - 1, Math.floor(z))), i1 = Math.min(nbx - 1, i0 + 1), j1 = Math.min(nbz - 1, j0 + 1), fx = Math.min(1, Math.max(0, x - i0)), fz = Math.min(1, Math.max(0, z - j0));
            const v = (bi, bj) => kernel.J[((bi + bj * nbx) * ns + s) * nr * (nt + 1) + r * (nt + 1) + n];
            out[i + j * G.nx] = (1 - fz) * ((1 - fx) * v(i0, j0) + fx * v(i1, j0)) + fz * ((1 - fx) * v(i0, j1) + fx * v(i1, j1)); }
          return { out, am }; };
        const show = (f) => { const { out, am } = frameOf(f); cK._srcs = [shots[O.ks]]; cK._recs = [recs[O.kr]]; drawField(cK, out, { inner: true, diverging: true, clip: Math.max(1e-30, am), label: `∂d(t)/∂q · t = ${fmt(kernel.ns[f] * dt)}` }); fr.value = f; $('#mpt').textContent = ` t = ${fmt(kernel.ns[f] * dt)}`; };
        let timer = null; const stop = () => { if (timer) clearInterval(timer); timer = null; pl.innerHTML = '▶ ' + T('Lire', 'Play'); };
        fr.oninput = () => { stop(); show(+fr.value); };
        pl.onclick = () => { if (timer) return stop(); let f = +fr.value >= kernel.nf - 1 ? 0 : +fr.value; pl.innerHTML = '⏸ ' + T('Pause', 'Pause'); timer = setInterval(() => { if (!cK.isConnected) return stop(); show(f); if (++f >= kernel.nf) stop(); }, 1000 / (8 * (st.playSpeed || 0.5) * 2)); };
        $('#msp').onchange = (e) => { st.playSpeed = +e.target.value; }; $('#oks').onchange = (e) => { O.ks = +e.target.value; show(+fr.value); }; $('#okr').onchange = (e) => { O.kr = +e.target.value; show(+fr.value); };
        show(Math.min(kernel.nf - 1, Math.round(kernel.nf * 0.3))); }
      renderDownloads(); } };
    view6();
    for (const [k, fr, en] of OPT_M) { if (!O.use[k]) continue; cnt = t0(); const R = runs[k] = { q: Float64Array.from(q0), hist: [], it: 0, cnt };
      const lab = Tt(fr, en); let cur = await forwardAll(q0, k !== 'gn'); const J0 = cur.J; const rec1 = () => R.hist.push({ sims: cnt.fwd + cnt.adj, J: cur.J / J0 }); rec1();
      if (k !== 'gn') { // ---- gradient descent and L-BFGS
        let g = await gradOf(cur), alpha = 0, mem = [];
        for (let it = 0; it < O.it; it++) {
          let d = Float64Array.from(g, x => -x);
          if (k === 'lbfgs' && mem.length) { const qv = Float64Array.from(g), al = []; for (let m = mem.length - 1; m >= 0; m--) { const { s, y, r } = mem[m]; al[m] = r * dotq(s, qv); for (let i = 0; i < nb; i++) qv[i] -= al[m] * y[i]; }
            const { s, y } = mem[mem.length - 1], gam = dotq(s, y) / dotq(y, y); for (let i = 0; i < nb; i++) qv[i] *= gam;
            for (let m = 0; m < mem.length; m++) { const { s, y, r } = mem[m], b = r * dotq(y, qv); for (let i = 0; i < nb; i++) qv[i] += (al[m] - b) * s[i]; } d = qv.map(x => -x); }
          let dmax = 0; for (const x of d) dmax = Math.max(dmax, Math.abs(x));
          if (k === 'lbfgs' && mem.length) alpha = 1; else if (!alpha) alpha = 0.1 * c0 / dmax;
          let trial = null, qn = null;
          for (let ls = 0; ls < 6; ls++) { qn = clampQ(R.q.map((x, i) => x + alpha * d[i])); trial = await forwardAll(qn, true); setStatus(`${lab} · ${Tt('itération', 'iteration')} ${it + 1} · α = ${fmt(alpha)} · J/J₀ = ${fmt(trial.J / J0)}`); if (trial.J < cur.J) break; alpha *= 0.4; }
          if (!(trial.J < cur.J)) break;
          const gn = await gradOf(trial), sv = qn.map((x, i) => x - R.q[i]), yv = gn.map((x, i) => x - g[i]), sy = dotq(sv, yv);
          if (k === 'lbfgs' && sy > 0) { mem.push({ s: sv, y: yv, r: 1 / sy }); if (mem.length > 5) mem.shift(); }
          if (k === 'gd') alpha *= 1.5;
          R.q = qn; cur = trial; g = gn; R.it = it + 1; rec1(); view6(); await tick(); }
      } else { // ---- Gauss-Newton with the full Jacobian (finite differences, one forward per block and per shot)
        let lam = null;
        for (let it = 0; it < O.it; it++) {
          const D = (nt + 1) * nr * ns, Jm = new Float64Array(nb * D), r0 = new Float64Array(D), eps = 1e-3 * c0;
          for (let s = 0; s < ns; s++) for (let r = 0; r < nr; r++) for (let n = 0; n <= nt; n++) r0[s * nr * (nt + 1) + r * (nt + 1) + n] = cur.fws[s].traces[r][n] - obs[s][r][n];
          for (let b = 0; b < nb; b++) { const qb = Float64Array.from(R.q); qb[b] += eps; const Sx = sim(modelOf(qb)), tA = performance.now();
            for (let s = 0; s < ns; s++) { const fw = E.runForward(Sx, srcList(Sx, shots[s], wav), rec, nt, dt, false); cnt.fwd++;
              for (let r = 0; r < nr; r++) for (let n = 0; n <= nt; n++) Jm[(b * ns + s) * nr * (nt + 1) + r * (nt + 1) + n] = (fw.traces[r][n] - cur.fws[s].traces[r][n]) / eps; }
            cnt.ms += performance.now() - tA; if (b % 4 === 3) { setStatus(`${lab} · ${Tt('itération', 'iteration')} ${it + 1} · ${Tt('jacobien', 'Jacobian')} ${b + 1}/${nb}`); await tick(); } }
          // H = JᵀJ (nb × nb), g = Jᵀ r
          const H = new Float64Array(nb * nb), g = new Float64Array(nb), tB = performance.now();
          for (let a = 0; a < nb; a++) { const A = Jm.subarray(a * D, (a + 1) * D); let x = 0; for (let q = 0; q < D; q++) x += A[q] * r0[q]; g[a] = x;
            for (let b = a; b < nb; b++) { const B = Jm.subarray(b * D, (b + 1) * D); let y = 0; for (let q = 0; q < D; q++) y += A[q] * B[q]; H[a * nb + b] = H[b * nb + a] = y; } }
          cnt.ms += performance.now() - tB;
          if (it === 0) { const nst = Math.max(1, Math.round(nt / 60)), nsamp = []; for (let n = nst; n <= nt; n += nst) nsamp.push(n); kernel = { J: Jm, ns: nsamp, nf: nsamp.length }; hess = { H: Float64Array.from(H) }; }
          let dmean = 0; for (let a = 0; a < nb; a++) dmean += H[a * nb + a] / nb; if (lam === null) lam = 0.3 * dmean;
          let trial = null, qn = null;
          for (let ls = 0; ls < 6; ls++) { const A = Float64Array.from(H); for (let a = 0; a < nb; a++) A[a * nb + a] += lam;
            const dq = cholSolveDense(A, g.map(x => -x), nb); qn = clampQ(R.q.map((x, i) => x + dq[i])); trial = await forwardAll(qn, false);
            setStatus(`${lab} · ${Tt('itération', 'iteration')} ${it + 1} · λ = ${fmt(lam / dmean)} · J/J₀ = ${fmt(trial.J / J0)}`); if (trial.J < cur.J) { lam /= 3; break; } lam *= 5; }
          if (!(trial.J < cur.J)) break;
          R.q = qn; cur = trial; R.it = it + 1; rec1(); view6(); await tick(); }
      }
      view6(); }
    setStatus(Tt('comparaison terminée', 'comparison done'));
  }
  function cholSolveDense(A, b, n) { const L = Float64Array.from(A);
    for (let j = 0; j < n; j++) { let d = L[j * n + j]; for (let k = 0; k < j; k++) d -= L[j * n + k] ** 2; d = Math.sqrt(Math.max(d, 1e-300)); L[j * n + j] = d;
      for (let i = j + 1; i < n; i++) { let s = L[i * n + j]; for (let k = 0; k < j; k++) s -= L[i * n + k] * L[j * n + k]; L[i * n + j] = s / d; } }
    const y = new Float64Array(n); for (let i = 0; i < n; i++) { let s = b[i]; for (let k = 0; k < i; k++) s -= L[i * n + k] * y[k]; y[i] = s / L[i * n + i]; }
    const x = new Float64Array(n); for (let i = n - 1; i >= 0; i--) { let s = y[i]; for (let k = i + 1; k < n; k++) s -= L[k * n + i] * x[k]; x[i] = s / L[i * n + i]; } return x; }
  function drawMultiCurves(cv, series, { title = '', xl = '', logy = false, logx = false } = {}) {
    const W = 900, H = 300, ctx = sizeCanvas(cv, W, H), TC = themeColors(); ctx.fillStyle = TC.bg; ctx.fillRect(0, 0, W, H);
    const f = logy ? (v) => Math.log10(Math.max(v, 1e-300)) : (v) => v, gx = logx ? (x) => Math.log10(Math.max(1, x)) : (x) => x; let x0 = logx ? Infinity : 0, x1 = 1, y0 = Infinity, y1 = -Infinity;
    for (const s of series) { for (const x of s.x) { x1 = Math.max(x1, gx(x)); if (logx) x0 = Math.min(x0, gx(x)); } for (const v of s.y) if (Number.isFinite(v)) { y0 = Math.min(y0, f(v)); y1 = Math.max(y1, f(v)); } }
    if (!(y1 > y0)) { y1 = (y0 || 0) + 1; y0 = y1 - 2; } const pad = 0.06 * (y1 - y0); y0 -= pad; y1 += pad; if (!(x1 > x0)) x1 = x0 + 1;
    const L = 70, R = 16, top = 24, bot = 30, X = (x) => L + (W - L - R) * (gx(x) - x0) / (x1 - x0), Y = (v) => H - bot - (H - top - bot) * (f(v) - y0) / (y1 - y0);
    ctx.fillStyle = TC.ink; ctx.font = '13px Hanken Grotesk, sans-serif'; ctx.fillText(title, L, 16);
    ctx.strokeStyle = '#9aa7b8'; ctx.beginPath(); ctx.moveTo(L, top); ctx.lineTo(L, H - bot); ctx.lineTo(W - R, H - bot); ctx.stroke();
    for (let q = 0; q <= 4; q++) { const yy = y0 + (y1 - y0) * q / 4; ctx.fillText(logy ? `1e${yy.toFixed(1)}` : fmt(yy), 4, H - bot - (H - top - bot) * q / 4 + 4); const xx = x0 + (x1 - x0) * q / 4, xv = logx ? 10 ** xx : xx; ctx.fillText(Math.round(xv), X(xv) - 10, H - 10); }
    ctx.fillText(xl, W - R - 80, H - 10);
    series.forEach((s, q) => { ctx.strokeStyle = ctx.fillStyle = s.c; ctx.lineWidth = 2; ctx.beginPath(); s.y.forEach((v, k) => ctx[k ? 'lineTo' : 'moveTo'](X(s.x[k]), Y(v))); ctx.stroke();
      for (let k = 0; k < s.y.length; k++) { ctx.beginPath(); ctx.arc(X(s.x[k]), Y(s.y[k]), 3, 0, 7); ctx.fill(); }
      ctx.fillText('■ ' + s.label, W - R - 300, top + 14 + 16 * q); }); }
  function drawMatrix(cv, H, n, title) { const S = 480, ctx = sizeCanvas(cv, S + 40, S + 40), TC = themeColors(); ctx.fillStyle = TC.bg; ctx.fillRect(0, 0, S + 40, S + 40);
    let mx = 0; for (const v of H) mx = Math.max(mx, Math.abs(v)); const c = S / n;
    for (let a = 0; a < n; a++) for (let b = 0; b < n; b++) { const t = Math.max(0, 1 + Math.log10(Math.abs(H[a * n + b]) / mx + 1e-12) / 4), col = seq(t); ctx.fillStyle = `rgb(${col[0]},${col[1]},${col[2]})`; ctx.fillRect(20 + b * c, 30 + a * c, Math.ceil(c), Math.ceil(c)); }
    ctx.fillStyle = TC.ink; ctx.font = '12px Hanken Grotesk, sans-serif'; const words = title.split(' '); let line = '', y = 14; ctx.fillText(title.length > 90 ? title.slice(0, 90) + '…' : title, 6, 16); }

  // ------------------------------------------------------------------ task 5/5: inverse problems
  const INV = {};
  function presetPDE(p) { return { fwi_ac: 'SH', fwi_el: 'elastic', gpr: 'GPR', sar: 'SH', insar: 'static', methane: 'advdiff' }[p]; }
  // paintable parameter of each inverse problem (true model; the starting model only where it is the inversion's unknown)
  const PAINTV = { fwi_ac: 'mu', fwi_el: 'mu', gpr: 'eps', sar: 'mu' }, START_OK = { fwi_ac: 1, fwi_el: 1, gpr: 1 };
  function applyPaint(m, v, F, b) { for (let j = 0; j < G.nz; j++) for (let i = 0; i < G.nx; i++) m[v][G.idx(i, j)] = b * F[i + j * G.nx]; extendPad(m[v]); }
  const INVPAINT = () => (st.task === 'inv' || st.task === 'val') && PAINTV[st.prob] && ((st.invEdit === 'true' && st.task === 'inv') || (st.invEdit === 'start' && START_OK[st.prob]));
  function invPaintCtl() { const v = PAINTV[st.prob], pde = presetPDE(st.prob), IP = st.invPaint[st.prob] || {};
    return `<div class="f"><div class="mode"><button data-m="paint" aria-pressed="${st.mode === 'paint'}">${T('pinceau', 'brush')}</button><button id="pclr">${T('effacer ce dessin', 'clear this drawing')}</button></div></div>` +
      paintCtl(null, v, BASE[pde][v], st.paintRng) + (IP[st.invEdit] ? '' : `<p class="hint">${T('Le premier coup de pinceau part du modèle affiché.', 'The first brush stroke starts from the model shown.')}</p>`); }
  function invSetup(checker) {
    const p = st.prob, pde = presetPDE(p); st.pde = pde; if (st.units === 'SI') st.h = H_SI[pde];
    const nx = p === 'insar' ? 120 : p === 'fwi_el' ? 60 : p === 'methane' ? 100 : 80, nz = p === 'insar' ? 60 : p === 'fwi_el' ? 36 : p === 'methane' ? 50 : 44;
    st.nx = nx; st.nz = nz; G = makeGridFor(pde);
    const base = BASE[pde], mTrue = E.uniformModel(G, base), m0 = E.uniformModel(G, base);
    const set = (m, v, fn) => { for (let j = -G.P; j < G.nz + G.P; j++) for (let i = -G.P; i < G.nx + G.P; i++) { const ii = Math.min(G.nx - 1, Math.max(0, i)), jj = Math.min(G.nz - 1, Math.max(0, j)); m[v][G.idx(i, j)] *= fn(ii, jj); } };
    const chk = (i, j) => (Math.floor(i / st.checker) + Math.floor(j / st.checker)) % 2 ? 0.94 : 1.06;
    if (p === 'fwi_ac') { set(mTrue, 'mu', checker ? (i, j) => chk(i, j) ** 2 : (i, j) => ((i - 40) ** 2 + (j - 24) ** 2 < 64 ? 1.2 ** 2 : 1) * (j > 34 ? 1.15 ** 2 : 1)); }
    if (p === 'fwi_el') { set(mTrue, 'mu', checker ? (i, j) => chk(i, j) ** 2 : (i, j) => ((i - 30) ** 2 + (j - 18) ** 2 < 36 ? 1.25 ** 2 : 1)); }
    if (p === 'gpr') { set(mTrue, 'eps', checker ? (i, j) => chk(i, j) ** -2 : (i, j) => (((i - 28) ** 2 + (j - 20) ** 2 < 9) ? 3 : ((i - 54) ** 2 + (j - 26) ** 2 < 9) ? 0.6 : 1)); }
    if (p === 'sar') { set(mTrue, 'mu', (i, j) => ([[25, 20], [40, 30], [58, 22]].some(([a, b]) => (i - a) ** 2 + (j - b) ** 2 <= 2) ? 1.5 : 1)); }
    if (p === 'insar' && st.insarData === 'numHet') { set(mTrue, 'mu', (i, j) => (j < 12 ? 0.4 : 1)); set(mTrue, 'lam', (i, j) => (j < 12 ? 0.4 : 1)); }
    // the student's own model (painted, photo, word, mystery) and acquisition from tasks 1–3, resampled on this grid
    const U = st.user, cfg = { p, pde, mTrue, m0, acq: null, userPat: null, mine: false };
    if (U && !checker && st.invModel === 'mine' && p !== 'insar') {
      const fu = (i, j) => U.fac[Math.min(U.nx - 1, Math.floor(i * U.nx / G.nx)) + Math.min(U.nz - 1, Math.floor(j * U.nz / G.nz)) * U.nx];
      const v = { fwi_ac: 'mu', fwi_el: 'mu', gpr: 'eps', sar: 'mu' }[p];
      if (v) { mTrue[v] = Float64Array.from(m0[v]); set(mTrue, v, fu); }
      else { let lo = Infinity, hi = -Infinity; for (const x of U.fac) { lo = Math.min(lo, x); hi = Math.max(hi, x); }
        if (hi > lo) { cfg.userPat = new Float64Array(G.n); for (let j = 0; j < G.nz; j++) for (let i = 0; i < G.nx; i++) cfg.userPat[G.idx(i, j)] = (fu(i, j) - lo) / (hi - lo); } }
      cfg.mine = true;
    }
    if (U && st.invAcq === 'mine' && p !== 'insar') {
      const sc = ([i, j]) => [Math.min(G.nx - 1, Math.max(0, Math.round(i * (G.nx - 1) / Math.max(1, U.nx - 1)))), Math.min(G.nz - 1, Math.max(0, Math.round(j * (G.nz - 1) / Math.max(1, U.nz - 1))))];
      const shots = U.srcs.map(sc), recs = U.recs.map(sc);
      if ((shots.length || p === 'methane') && (recs.length || p === 'sar')) cfg.acq = { shots, recs };
    }
    const PV = PAINTV[p], IP = st.invPaint[p];   // models painted on this map (true and starting)
    if (PV && IP) {
      if (!checker && st.invModel === 'paint' && IP.true && IP.true.length === G.nx * G.nz) { applyPaint(mTrue, PV, IP.true, base[PV]); cfg.mine = true; }
      if (START_OK[p] && st.invStart === 'paint' && IP.start && IP.start.length === G.nx * G.nz) { applyPaint(m0, PV, IP.start, base[PV]); cfg.paintedStart = true; }
    }
    const vp2 = p === 'fwi_el' ? (base.lam + 2 * base.mu) / base.rho : 0;
    if (p === 'fwi_el') { mTrue.lam = mTrue.rho.map((r, k) => r * vp2 - 2 * mTrue.mu[k]); m0.lam = m0.rho.map((r, k) => r * vp2 - 2 * m0.mu[k]); }   // vp fixed
    M = mTrue; st.view = { fwi_ac: 'mu', fwi_el: 'mu', gpr: 'eps', sar: 'mu', insar: 'mu', methane: 'K' }[p];
    return cfg;
  }
  function smooth(a, g, sig = 1.5) {   // separable Gaussian on the physical grid (padded array, pad untouched)
    const R = Math.ceil(2.5 * sig), w = [...Array(2 * R + 1)].map((_, q) => Math.exp(-((q - R) ** 2) / (2 * sig * sig))), out = Float64Array.from(a), tmp = Float64Array.from(a);
    for (let j = 0; j < g.nz; j++) for (let i = 0; i < g.nx; i++) { let s = 0, ws = 0; for (let q = -R; q <= R; q++) { const ii = i + q; if (ii < 0 || ii >= g.nx) continue; s += w[q + R] * a[g.idx(ii, j)]; ws += w[q + R]; } tmp[g.idx(i, j)] = s / ws; }
    for (let j = 0; j < g.nz; j++) for (let i = 0; i < g.nx; i++) { let s = 0, ws = 0; for (let q = -R; q <= R; q++) { const jj = j + q; if (jj < 0 || jj >= g.nz) continue; s += w[q + R] * tmp[g.idx(i, jj)]; ws += w[q + R]; } out[g.idx(i, j)] = s / ws; }
    return out;
  }
  // parameter p (velocity) on the padded grid  <->  model
  function toModel(p, pde, m0) { const m = E.cloneModel(m0), n = G.n;
    if (pde === 'SH') for (let k = 0; k < n; k++) m.mu[k] = m.rho[k] * p[k] * p[k];
    if (pde === 'GPR') for (let k = 0; k < n; k++) m.eps[k] = m.nu[k] / (p[k] * p[k]);
    if (pde === 'elastic') { const vp2 = (BASE.elastic.lam + 2 * BASE.elastic.mu) / BASE.elastic.rho; for (let k = 0; k < n; k++) { m.mu[k] = m.rho[k] * p[k] * p[k]; m.lam[k] = m.rho[k] * vp2 - 2 * m.mu[k]; } }
    return m; }
  function fromModel(m, pde) { const n = G.n, p = new Float64Array(n);
    for (let k = 0; k < n; k++) p[k] = pde === 'GPR' ? Math.sqrt(m.nu[k] / m.eps[k]) : Math.sqrt(m.mu[k] / m.rho[k]); return p; }
  function chain(gr, p, m, pde) { const n = G.n, g = new Float64Array(n);
    for (let k = 0; k < n; k++) { if (pde === 'SH') g[k] = gr.mu[k] * 2 * m.rho[k] * p[k];
      if (pde === 'GPR') g[k] = gr.eps[k] * (-2 * m.nu[k] / p[k] ** 3);
      if (pde === 'elastic') g[k] = gr.mu[k] * 2 * m.rho[k] * p[k] + gr.lam[k] * (-4 * m.rho[k] * p[k]); }
    // pad → nearest physical node (the pad copies it), then zero the pad
    for (let j = -G.P; j < G.nz + G.P; j++) for (let i = -G.P; i < G.nx + G.P; i++) if (i < 0 || j < 0 || i >= G.nx || j >= G.nz) {
      const k = G.idx(i, j), q = G.idx(Math.min(G.nx - 1, Math.max(0, i)), Math.min(G.nz - 1, Math.max(0, j))); g[q] += g[k]; g[k] = 0; }
    return g; }
  function padCopy(p) { for (let j = -G.P; j < G.nz + G.P; j++) for (let i = -G.P; i < G.nx + G.P; i++) if (i < 0 || j < 0 || i >= G.nx || j >= G.nz)
    p[G.idx(i, j)] = p[G.idx(Math.min(G.nx - 1, Math.max(0, i)), Math.min(G.nz - 1, Math.max(0, j)))]; return p; }

  async function taskInv(checker = false) {
    const cfg = invSetup(checker);
    if (cfg.p !== 'insar') { const A = chosenAcq(cfg); cfg.acq = A;
      if (cfg.p !== 'sar' && cfg.p !== 'methane' && (!A.shots.length || !A.recs.length)) { setStatus(Tt('il faut au moins une ★ et un ▲', 'at least one ★ and one ▲ are needed')); return; }
      if (cfg.p === 'sar' && !A.shots.length) { setStatus(Tt('placez au moins une position d\'antenne ★', 'place at least one antenna position ★')); return; }
      if (cfg.p === 'methane' && !A.recs.length) { setStatus(Tt('placez au moins un capteur ▲', 'place at least one sensor ▲')); return; } }
    renderCtl();
    if (cfg.p === 'insar') return invInSAR(cfg);
    if (cfg.p === 'methane') return invMethane(cfg, checker);
    if (cfg.p === 'sar') return invSAR(cfg);
    return invFWI(cfg, checker);
  }
  // the acquisition the inversion will use, on the inversion grid
  function defaultAcq(p) {
    if (p === 'sar') { const shots = []; for (let i = 2; i < G.nx - 2; i += 4) shots.push([i, 1]); return { shots, recs: [] }; }
    if (p === 'methane') { const recs = []; for (let j = 3; j < G.nz - 3; j += 4) recs.push([Math.round(G.nx * 0.75), j]); return { shots: [], recs }; }
    return acquisition(p);
  }
  function chosenAcq(cfg) {
    if (st.invAcq === 'edit') { if (!st.acqEdit[cfg.p]) st.acqEdit[cfg.p] = JSON.parse(JSON.stringify(cfg.acq || defaultAcq(cfg.p))); return st.acqEdit[cfg.p]; }
    return cfg.acq || defaultAcq(cfg.p);
  }
  // before running: the true model (or "hidden") with the acquisition, editable by clicking
  function invPreview() {
    if (st.busy || !(st.task === 'inv' || st.task === 'val') || st.prob === 'insar') return;
    const cfg = invSetup(st.task === 'val'), A = chosenAcq(cfg);
    view([{ id: 'cvA', kind: 'cv' }]); $('#vtitle').innerHTML = T('Avant l\'inversion : modèle vrai et acquisition', 'Before the inversion: true model and acquisition');
    const PV = PAINTV[st.prob], tgt = PV && st.invEdit !== 'acq' && !(st.invEdit === 'true' && st.task === 'val') && !(st.invEdit === 'start' && !START_OK[st.prob]) ? st.invEdit : 'acq';
    const disp = tgt === 'start' ? cfg.m0[PV] : tgt === 'true' ? cfg.mTrue[PV] : M[st.view], lab = tgt === 'start' ? Tt('modèle de départ', 'starting model') + ' — ' + PV : tgt === 'true' ? Tt('modèle vrai', 'true model') + ' — ' + PV : st.view;
    if (tgt === 'start') $('#vtitle').innerHTML = T('Avant l\'inversion : modèle de départ (peignez-le)', 'Before the inversion: starting model (paint it)');
    else if (tgt === 'true') $('#vtitle').innerHTML = T('Avant l\'inversion : modèle vrai (peignez-le)', 'Before the inversion: true model (paint it)');
    const cv = $('#cvA'); cv._srcs = A.shots; cv._recs = A.recs; const rng = tgt !== 'acq' ? paintRange(disp, BASE[cfg.pde][PV]) : [null, null], redraw = () => drawField(cv, disp, { label: lab, secret: tgt !== 'start', vmin: rng[0], vmax: rng[1] }); redraw(); st.paintRng = rng;
    if (tgt !== 'acq') {
      const b = BASE[cfg.pde][PV], IP = st.invPaint[st.prob] = st.invPaint[st.prob] || {};
      cv._paintAt = (i, j) => {
        if (!IP[tgt] || IP[tgt].length !== G.nx * G.nz) { IP[tgt] = new Float64Array(G.nx * G.nz); for (let jj = 0; jj < G.nz; jj++) for (let ii = 0; ii < G.nx; ii++) IP[tgt][ii + jj * G.nx] = disp[G.idx(ii, jj)] / b; }
        if (tgt === 'true') st.invModel = 'paint'; else st.invStart = 'paint';
        const f = paintFactor(); brush(i, j, G.nx, G.nz, (ii, jj) => { IP[tgt][ii + jj * G.nx] = f; disp[G.idx(ii, jj)] = b * f; }); };
      cv._paintRedraw = redraw; cv._paintEnd = () => { st.last = null; renderCtl(); };
    }
    cv._onPick = (i, j) => { if (tgt !== 'acq') return;
      if (st.invAcq !== 'edit') { st.acqEdit[st.prob] = JSON.parse(JSON.stringify(A)); st.invAcq = 'edit'; }
      const E2 = st.acqEdit[st.prob];
      if (st.mode === 'src' && st.prob !== 'methane') E2.shots.push([i, j]);
      else if (st.mode === 'rec' && st.prob !== 'sar') E2.recs.push([i, j]);
      else if (st.mode === 'line' && st.prob !== 'sar') {
        if (!st.lineStart) { st.lineStart = [i, j]; overlayMarks(cv); return; }
        const [i0, j0] = st.lineStart, n = Math.max(1, Math.floor(Math.hypot(i - i0, j - j0) / st.lineStep));
        for (let q = 0; q <= n; q++) { const p = [Math.round(i0 + (i - i0) * q / n), Math.round(j0 + (j - j0) * q / n)]; if (!E2.recs.some(r => r[0] === p[0] && r[1] === p[1])) E2.recs.push(p); }
        st.lineStart = null; }
      else if (st.mode === 'del') { let best = null, bd = 6;
        for (const name of ['shots', 'recs']) E2[name].forEach((p, n) => { const d = Math.hypot(p[0] - i, p[1] - j); if (d < bd) { bd = d; best = [name, n]; } });
        if (best) E2[best[0]].splice(best[1], 1); }
      E2.shots = E2.shots.slice(-40); E2.recs = E2.recs.slice(-400);
      renderCtl();
    };
    const nS = A.shots.length, nR = A.recs.length, cost = st.prob === 'sar' ? nS : st.prob === 'methane' ? 2 : 2 * Math.max(1, nS);
    setOut(`<p>${T(`${nS} ★ · ${nR} ▲ — environ ${cost} simulations par itération.`, `${nS} ★ · ${nR} ▲ — about ${cost} simulations per iteration.`)}</p>` +
      (st.prob !== 'sar' && st.prob !== 'methane' && (!nS || !nR) ? `<p class="bad">${T('Il faut au moins une ★ et un ▲.', 'At least one ★ and one ▲ are needed.')}</p>` : ''));
    st.last = { kind: 'invprev', redraw: invPreview }; renderDownloads();
  }
  function acquisition(p) {
    const nS = p === 'fwi_el' ? 3 : 5, shots = [...Array(nS)].map((_, s) => [Math.round((s + 0.5) * G.nx / nS), 2]);
    const recs = []; for (let i = 1; i < G.nx - 1; i += 3) recs.push([i, 2]);
    return { shots, recs };
  }
  async function invFWI(cfg, checker) {
    const { pde, mTrue, m0, p } = cfg, acq = cfg.acq || acquisition(p);
    const S = makeTimeSim(mTrue, 'div'); const nt = S.nt, dt = S.dt, wav = S.wav, decay = S.opts.decayAmp;    const rec = recIdx(acq.recs), obs = [];
    for (const s of acq.shots) obs.push((await runTime(S, srcList(S, s, wav), rec, { every: 200 })).traces);
    const sponge = S.opts.spongeAmp, sim = (m) => mkSim(pde, G, m, { form: st.form, scheme: st.scheme, decayAmp: decay, spongeAmp: sponge });
    async function evalJ(m, grad) {
      const Sx = sim(m); let J = 0; const gsum = {}; let synth0 = null; const synth = [];
      for (let s = 0; s < acq.shots.length; s++) {
        const fw = await runTime(Object.assign(Sx, { nt, dt, wav }), srcList(Sx, acq.shots[s], wav), rec, { store: grad, every: 200 });
        if (s === 0) synth0 = fw.traces; synth.push(fw.traces);
        const adj = [...rec].map((k, r) => ({ k, w: fw.traces[r].map((v, n) => v - obs[s][r][n]) }));
        for (const a of adj) for (const x of a.w) J += 0.5 * x * x;
        if (grad) { const gen = E.adjointGen(Sx, adj, nt, dt, fw.hist, E.PDES[pde].vars.filter(v => v !== 'rho' && v !== 'sig' && v !== 'nu'), null, 200); let r = gen.next();
          while (!r.done) { await tick(); r = gen.next(); } for (const [v, a] of Object.entries(r.value)) { gsum[v] = gsum[v] || new Float64Array(G.n); for (let k = 0; k < G.n; k++) gsum[v][k] += a[k]; } }
      }
      return { J, g: gsum, synth0, synth };
    }
    let pcur = fromModel(m0, pde); const pTrue = fromModel(mTrue, pde), hist = [], mem = [], pScale = fromModel(E.uniformModel(G, BASE[pde]), pde)[G.idx(0, 0)] || 1;
    let cur = await evalJ(toModel(pcur, pde, m0), true); hist.push(cur.J);
    const J0 = cur.J; let gp = null, step = null;
    const v0 = { SH: 'mu', elastic: 'mu', GPR: 'eps' }[pde];
    const H = histMeta({ problem: p, pde, form_inversion: st.form, form_data: 'div', dt, shots: acq.shots, receivers: acq.recs, parameter: Tt('vitesse', 'velocity'),
      observed: obs.map(sh => sh.map(rt)), true_velocity: st.hidden ? null : inner(pTrue), my_model: !!cfg.mine, my_acquisition: !!cfg.acq });
    const record = (it, alpha) => H.iterations.push({ iter: it, J: r5(cur.J), J_over_J0: r5(cur.J / J0), step: alpha === null ? null : r5(alpha), velocity: inner(pcur),
      [v0]: inner(toModel(pcur, pde, m0)[v0]), gradient: inner(smooth(chain(cur.g, pcur, toModel(pcur, pde, m0), pde), G, 1.5)), synthetic: cur.synth.map(sh => sh.map(rt)) });
       record(0, null);
    const draw = () => { st.last.redraw(); };
    st.last = { kind: 'inv', history: H, redraw() {
      view([{ id: 'cvA', kind: 'cv' }, { id: 'cvB', kind: 'cv' }, { id: 'tr', kind: 'plot' }, { id: 'tr2', kind: 'plot' }]);
      $('#vtitle').innerHTML = T(...PROBS[p]) + (checker ? T(' — test en damier', ' — checkerboard test') : '');
      const lo = Math.min(...pTrue), hi = Math.max(...pTrue), a = $('#cvA'), b = $('#cvB'); a._srcs = b._srcs = acq.shots; a._recs = b._recs = acq.recs;
      drawField(a, pTrue, { label: Tt('vitesse vraie', 'true velocity'), vmin: lo, vmax: hi, secret: true }); drawField(b, pcur, { label: Tt('vitesse inversée', 'inverted velocity'), vmin: lo, vmax: hi });
      drawCurves($('#tr'), hist.map((_, k) => k), [{ y: hist.map(v => v / J0), c: '#ff5c8a' }], { title: Tt('Coût J / J₀ (log)', 'Misfit J / J₀ (log)'), xl: Tt('itération', 'iteration'), logy: true, points: hist.map((v, k) => [k, v / J0]) });
      drawWiggles($('#tr2'), obs[0].filter((_, r) => r % 4 === 0), dt, { overlay: cur.synth0.filter((_, r) => r % 4 === 0), labels: acq.recs.filter((_, r) => r % 4 === 0).map(r => `x=${r[0]}`), title: Tt('Tir 1 : observé (noir), calculé (rose)', 'Shot 1: observed (black), computed (pink)') });
      renderDownloads(); } };
    draw();
    for (let it = 0; it < st.iters; it++) {
      // descent direction: L-BFGS (5 pairs) on the smoothed, source-tapered gradient
      let g = smooth(chain(cur.g, pcur, toModel(pcur, pde, m0), pde), G, 1.5);
      for (let j = 0; j < Math.min(5, G.nz); j++) for (let i = 0; i < G.nx; i++) g[G.idx(i, j)] *= j / 5;
      let d = Float64Array.from(g, x => -x);
      if (mem.length) { const q = Float64Array.from(g), al = []; for (let m = mem.length - 1; m >= 0; m--) { const { s, y, r } = mem[m]; const a = r * dot(s, q); al[m] = a; axpy(-a, y, q); }
        const { s, y } = mem[mem.length - 1]; const gam = dot(s, y) / dot(y, y); for (let k = 0; k < q.length; k++) q[k] *= gam;
        for (let m = 0; m < mem.length; m++) { const { s, y, r } = mem[m]; const b = r * dot(y, q); axpy(al[m] - b, s, q); } d = q.map(x => -x); }
      let dmax = 0; for (const x of d) dmax = Math.max(dmax, Math.abs(x));
      let alpha = mem.length ? 1 : 0.08 * pScale / dmax, trial = null, pnew = null;
      for (let ls = 0; ls < 5; ls++) {
        pnew = padCopy(pcur.map((x, k) => Math.max(0.3 * pScale, x + alpha * d[k])));
        trial = await evalJ(toModel(pnew, pde, m0), true); setStatus(`${Tt('itération', 'iteration')} ${it + 1} · α = ${fmt(alpha)} · J/J₀ = ${fmt(trial.J / J0)}`);
        if (trial.J < cur.J) break; alpha *= 0.4;
      }
      if (!(trial.J < cur.J)) { setStatus(Tt('la recherche linéaire a échoué : arrêt', 'line search failed: stop')); break; }
      const sv = pnew.map((x, k) => x - pcur[k]), gnew = smooth(chain(trial.g, pnew, toModel(pnew, pde, m0), pde), G, 1.5);
      for (let j = 0; j < Math.min(5, G.nz); j++) for (let i = 0; i < G.nx; i++) gnew[G.idx(i, j)] *= j / 5;
      const yv = gnew.map((x, k) => x - g[k]), sy = dot(sv, yv); if (sy > 0) { mem.push({ s: sv, y: yv, r: 1 / sy }); if (mem.length > 5) mem.shift(); }
           pcur = pnew; cur = trial; hist.push(cur.J); record(it + 1, alpha); draw(); await tick();
    }
    st.last.model = pcur; st.last.truth = pTrue; setStatus(`${Tt('fini', 'done')} · J/J₀ = ${fmt(cur.J / J0)}`);
  }
  // per-iteration export helpers (physical grid only, 5 significant digits)
  const r5 = (x) => (Number.isFinite(x) ? +(+x).toPrecision(5) : null);
  const rt = (t) => Array.from(t, r5);
  function inner(a) { const out = new Array(G.nx * G.nz); for (let j = 0; j < G.nz; j++) for (let i = 0; i < G.nx; i++) out[i + j * G.nx] = r5(a[G.idx(i, j)]); return out; }
  function histMeta(meta) { return { about: Tt('flexOPT Lab — historique de l\'inversion. Tableaux de modèle : nx × nz, indice i + j·nx (i horizontal, j profondeur), Δx = 1. Traces : [tir][récepteur][pas de temps].', 'flexOPT Lab — inversion history. Model arrays: nx × nz, index i + j·nx (i horizontal, j depth), Δx = 1. Traces: [shot][receiver][time step].'),
    nx: G.nx, nz: G.nz, noise: st.noise, ...meta, iterations: [] }; }
  const dot = (a, b) => { let s = 0; for (let k = 0; k < a.length; k++) s += a[k] * b[k]; return s; };
  const axpy = (a, x, y) => { for (let k = 0; k < y.length; k++) y[k] += a * x[k]; };

  async function invSAR(cfg) {
    const { mTrue, m0 } = cfg; const S = makeTimeSim(mTrue), nt = S.nt, dt = S.dt, wav = S.wav;
    const S0 = mkSim('SH', G, m0, { form: st.form, scheme: st.scheme, decayAmp: S.opts.decayAmp, spongeAmp: S.opts.spongeAmp });
    const pos = cfg.acq ? cfg.acq.shots : []; if (!pos.length) for (let i = 2; i < G.nx - 2; i += 4) pos.push([i, 1]);
    const H = histMeta({ problem: 'sar', dt, positions: pos, true_mu: st.hidden ? null : inner(mTrue.mu) });
    const Kimg = new Float64Array(G.nx * G.nz), grad = new Float64Array(G.n); const data = [];
    for (let q = 0; q < pos.length; q++) {
      setStatus(`${Tt('position', 'position')} ${q + 1} / ${pos.length}`);
      const r1 = recIdx([pos[q]]), obs = (await runTime(S, srcList(S, pos[q], wav), r1, { every: 400 })).traces[0];
      const fw = await runTime(Object.assign(S0, { nt, dt, wav }), srcList(S0, pos[q], wav), r1, { store: true, every: 400 });
      const res = fw.traces[0].map((v, n) => v - obs[n]); data.push(res.map(x => -x));
      H.iterations.push({ position: pos[q], observed: rt(obs), background: rt(fw.traces[0]), scattered: rt(res.map(x => -x)) });
      const gen = E.adjointGen(S0, [{ k: r1[0], w: res }], nt, dt, fw.hist, ['mu'], null, 400); let r = gen.next(); while (!r.done) { await tick(); r = gen.next(); }
      for (let k = 0; k < G.n; k++) grad[k] += r.value.mu[k];
      // Kirchhoff back-projection of the scattered trace (two-way time, c = 1): I(x) = Σ s(t = 2|x − x_k|)
      const sc = res.map(x => -x), t0 = 1.2 / S.f0;
      for (let j = 0; j < G.nz; j++) for (let i = 0; i < G.nx; i++) { const t = 2 * Math.hypot(i - pos[q][0], j - pos[q][1]) + t0, n = t / dt, n0 = Math.floor(n);
        if (n0 + 1 < sc.length) Kimg[i + j * G.nx] += sc[n0] * (n0 + 1 - n) + sc[n0 + 1] * (n - n0); }
      await tick();
    }
    const gimg = new Float64Array(G.nx * G.nz); for (let j = 0; j < G.nz; j++) for (let i = 0; i < G.nx; i++) gimg[i + j * G.nx] = -grad[G.idx(i, j)];
    for (let j = 0; j < 4; j++) for (let i = 0; i < G.nx; i++) { Kimg[i + j * G.nx] = 0; gimg[i + j * G.nx] = 0; }
    H.backprojection = Array.from(Kimg, r5); H.adjoint_image = Array.from(gimg, r5);
    st.last = { kind: 'sar', history: H, redraw() {
      view([{ id: 'cvA', kind: 'cv' }, { id: 'cvB', kind: 'cv' }, { id: 'cvC', kind: 'cv' }, { id: 'tr', kind: 'plot' }]);
      $('#vtitle').innerHTML = T(...PROBS.sar);
      const a = $('#cvA'); a._srcs = pos; a._recs = []; drawField(a, mTrue.mu, { label: cfg.mine ? Tt('μ vrai (le vôtre)', 'true μ (yours)') : Tt('μ vrai (3 diffractants)', 'true μ (3 scatterers)'), secret: true });
      const amx = (x) => x.reduce((s, v) => Math.max(s, Math.abs(v)), 0);
      drawField($('#cvB'), Kimg, { inner: true, diverging: true, clip: 0.6 * amx(Kimg), label: Tt('rétroprojection Σ s(2|x−xₖ|)', 'back-projection Σ s(2|x−xₖ|)'), marks: false });
      drawField($('#cvC'), gimg, { inner: true, diverging: true, clip: 0.6 * amx(gimg), label: Tt('−∂J/∂μ (adjoint) = Aᵀδd', '−∂J/∂μ (adjoint) = Aᵀδd'), marks: false });
      drawWiggles($('#tr'), data.filter((_, q) => q % 3 === 0), dt, { labels: pos.filter((_, q) => q % 3 === 0).map(p => `x=${p[0]}`), title: Tt('Échos diffractés (données − fond), offset nul', 'Scattered echoes (data − background), zero offset') });
      setOut(T('Les deux images sont le même calcul, Aᵀδd : la rétroprojection SAR est le premier gradient d\'une inversion de Born (la migration sismique). L\'adjoint contient en plus la bonne amplitude et le filtrage de la physique.', 'Both images are the same calculation, Aᵀδd: SAR back-projection is the first gradient of a Born inversion (seismic migration). The adjoint also carries the right amplitudes and the filtering of the physics.'));
      renderDownloads(); } };
    st.last.redraw(); setStatus(Tt('fait', 'done'));
  }

  async function invInSAR(cfg) {
    const { mTrue } = cfg, g = G, x0t = 66, dTrue = 16;
    const S = mkSim('static', g, mTrue, { form: st.form }), LP = E.assembleBand(S, 0, false);
    const u = E.bandSolve(LP, S, mogiRHS(g, [x0t, dTrue]));
    // calibration P → ΔA with a homogeneous solve
    const Sh = mkSim('static', g, E.uniformModel(g, BASE.static), { form: 'div' }), uh = E.bandSolve(E.assembleBand(Sh, 0, false), Sh, mogiRHS(g, [x0t, dTrue]));
    const kap = -uh.re[g.n + g.idx(x0t, 0)] / E.mogi2D(0, 0, dTrue, 1).uz, num = st.insarData !== 'ana';
    const xs = [], uzO = [], uxO = []; let seed = 11; const rn = () => { let s = 0; for (let q = 0; q < 6; q++) { seed = (seed * 16807) % 2147483647; s += seed / 2147483647; } return s - 3; };
    const clean = (i) => num ? [-u.re[g.n + g.idx(i, 0)] / kap, u.re[g.idx(i, 0)] / kap] : [E.mogi2D(i, x0t, dTrue, 1).uz, E.mogi2D(i, x0t, dTrue, 1).ux];
    let amax = 0; for (let i = 2; i < g.nx - 2; i += 2) amax = Math.max(amax, Math.abs(clean(i)[0]));
    const sig = st.noise * amax;
    for (let i = 2; i < g.nx - 2; i += 2) { const [z, x] = clean(i); xs.push(i); uzO.push(z + sig * rn()); uxO.push(x + sig * rn()); }
    const mis = ([x0, d, dA]) => { if (d <= 1 || dA <= 0) return Infinity; let s = 0; xs.forEach((x, q) => { const a = E.mogi2D(x, x0, d, dA); s += (a.uz - uzO[q]) ** 2 + (a.ux - uxO[q]) ** 2; }); return 0.5 * s / (sig * sig); };
    // Metropolis–Hastings
    let m = [30, 35, 0.3], Em = mis(m); const chain = [], N = 20000; let acc = 0; seed = 5; const ru = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let n = 0; n < N; n++) { const sc = n < 3000 ? 4 : 1, q = [m[0] + 0.3 * sc * rn() / 1.4, m[1] + 0.45 * sc * rn() / 1.4, m[2] * Math.exp(0.02 * sc * rn() / 1.4)];
      const Eq = mis(q); if (Math.log(ru()) < Em - Eq) { m = q; Em = Eq; acc++; } if (n % 4 === 0) chain.push(m.slice()); if (n % 4000 === 0) { setStatus(`MH ${n} / ${N}`); await tick(); } }
    // Gauss–Newton with numerical Jacobian of the analytic model
    let p = [30, 35, 0.3]; const path = [p.slice()];
    for (let it = 0; it < 12; it++) {
      const r0 = [], Jm = [], f = (pp) => xs.flatMap(x => { const a = E.mogi2D(x, pp[0], pp[1], pp[2]); return [a.uz, a.ux]; }), obs = xs.flatMap((x, q) => [uzO[q], uxO[q]]);
      const f0 = f(p); f0.forEach((v, k) => r0.push(obs[k] - v));
      for (let c = 0; c < 3; c++) { const h = 1e-4 * Math.max(1, Math.abs(p[c])), pp = p.slice(); pp[c] += h; const f1 = f(pp); Jm.push(f1.map((v, k) => (v - f0[k]) / h)); }
      const A = [[0, 0, 0], [0, 0, 0], [0, 0, 0]], b = [0, 0, 0];
      for (let a = 0; a < 3; a++) { for (let c = 0; c < 3; c++) A[a][c] = dot(Jm[a], Jm[c]); b[a] = dot(Jm[a], r0); A[a][a] *= 1.0001; }
      const dp = solve3(A, b); let lam = 1; let pn; do { pn = p.map((v, k) => v + lam * dp[k]); lam *= 0.5; } while ((pn[1] <= 1 || pn[2] <= 0) && lam > 1e-3);
      p = pn; path.push(p.slice());
    }
    const H = histMeta({ problem: 'insar', x: xs, uz_observed: uzO.map(r5), ux_observed: uxO.map(r5), sigma: r5(sig), data: st.insarData, truth: st.hidden ? null : { x0: x0t, d: dTrue, dA: 1 } });
    H.mh_chain = chain.map(q => q.map(r5)); H.mh_acceptance = r5(acc / N);
    H.iterations = path.map((q, it) => ({ iter: it, x0: r5(q[0]), d: r5(q[1]), dA: r5(q[2]), uz_predicted: xs.map(x => r5(E.mogi2D(x, q[0], q[1], q[2]).uz)), ux_predicted: xs.map(x => r5(E.mogi2D(x, q[0], q[1], q[2]).ux)) }));
    const burn = chain.slice(chain.length >> 2), mean = [0, 1, 2].map(c => burn.reduce((s, q) => s + q[c], 0) / burn.length), sd = [0, 1, 2].map(c => Math.sqrt(burn.reduce((s, q) => s + (q[c] - mean[c]) ** 2, 0) / burn.length));
    st.last = { kind: 'insar', xs, uzO, uxO, history: H, redraw() {
      view([{ id: 'cvA', kind: 'cv' }, { id: 'sc', kind: 'plot' }, { id: 'tr', kind: 'plot' }]);
      $('#vtitle').innerHTML = T(...PROBS.insar);
      const a = $('#cvA'); a._srcs = [[x0t, dTrue]]; a._recs = []; drawField(a, u.re.subarray(g.n).map(v => -v / kap), { diverging: true, label: Tt('soulèvement −uz (solveur)', 'uplift −uz (solver)') + (st.insarData === 'numHet' ? Tt(' — couche molle z < 12', ' — soft layer z < 12') : '') });
      drawScatter($('#sc'), burn.map(q => [q[1], q[2]]), { xl: Tt('profondeur d', 'depth d'), yl: 'ΔA', title: Tt('Échantillons MH (rose), Gauss–Newton (bleu), vrai ★', 'MH samples (pink), Gauss–Newton (blue), true ★'), path: path.map(q => [q[1], q[2]]), truth: [dTrue, 1] });
      const fit = (pp) => xs.map(x => E.mogi2D(x, pp[0], pp[1], pp[2]).uz);
      drawCurves($('#tr'), xs, [{ y: fit(mean), c: '#ff5c8a' }, { y: fit(p), c: '#2b5c9e', dash: [6, 4] }], { title: Tt('uz observé (points), moyenne MH (rose), Gauss–Newton (bleu)', 'observed uz (dots), MH mean (pink), Gauss–Newton (blue)'), xl: 'x', points: xs.map((x, q) => [x, uzO[q]]) });
      setOut(`<table><tr><th></th><th>x₀</th><th>d</th><th>ΔA</th></tr><tr><td>${T('vrai', 'true')}</td><td>${x0t}</td><td>${dTrue}</td><td>1</td></tr>` +
        `<tr><td>${T('MH moyenne ± écart-type', 'MH mean ± s.d.')}</td>${mean.map((v, c) => `<td>${fmt(v)} ± ${fmt(sd[c])}</td>`).join('')}</tr><tr><td>Gauss–Newton</td>${p.map(v => `<td>${fmt(v)}</td>`).join('')}</tr></table>` +
        `<p class="status">${T(`Taux d'acceptation ${(100 * acc / N).toFixed(0)} %. Données : ${num ? `solveur élastostatique numérique (boîte finie${st.insarData === 'numHet' ? ', couche molle' : ''})` : 'formule analytique'} + bruit ${Math.round(100 * st.noise)} % ; modèle d'inversion : formule analytique (demi-espace homogène infini).${num ? ' Le biais sur d est une erreur de théorie : la physique des données n\'est pas celle de l\'inversion.' : ''}`, `Acceptance ${(100 * acc / N).toFixed(0)} %. Data: ${num ? `numerical elastostatic solver (finite box${st.insarData === 'numHet' ? ', soft layer' : ''})` : 'analytic formula'} + ${Math.round(100 * st.noise)} % noise; inversion model: analytic formula (infinite homogeneous half-space).${num ? ' The bias on d is a theory error: the physics of the data is not that of the inversion.' : ''}`)}</p>`);
      renderDownloads(); } };
    st.last.redraw(); setStatus(Tt('fait', 'done'));
  }
  function solve3(A, b) { const M3 = A.map((r, i) => [...r, b[i]]); for (let c = 0; c < 3; c++) { let p = c; for (let r = c + 1; r < 3; r++) if (Math.abs(M3[r][c]) > Math.abs(M3[p][c])) p = r; [M3[c], M3[p]] = [M3[p], M3[c]];
      for (let r = 0; r < 3; r++) if (r !== c) { const f = M3[r][c] / M3[c][c]; for (let k = c; k < 4; k++) M3[r][k] -= f * M3[c][k]; } } return M3.map((r, i) => r[3] / r[i]); }

  async function invMethane(cfg, checker) {
    const { mTrue } = cfg; const S = makeTimeSim(mTrue); const nt = S.nt, dt = S.dt, decay = S.opts.decayAmp;
    // true source: two leaks (or a checkerboard of sources inside a box)
    const sTrue = new Float64Array(G.n);
    for (let j = 0; j < G.nz; j++) for (let i = 0; i < G.nx; i++) { let v = 0;
      if (checker) v = (i > 10 && i < 50 && j > 8 && j < 42) ? ((Math.floor(i / st.checker) + Math.floor(j / st.checker)) % 2 ? 1 : 0) : 0;
      else v = Math.exp(-((i - 22) ** 2 + (j - 18) ** 2) / 8) + 0.6 * Math.exp(-((i - 34) ** 2 + (j - 34) ** 2) / 8);
      sTrue[G.idx(i, j)] = v; }
    if (cfg.userPat) for (let k = 0; k < G.n; k++) sTrue[k] = cfg.userPat[k];
    const sensors = cfg.acq && cfg.acq.recs.length ? cfg.acq.recs : []; if (!sensors.length) for (let j = 3; j < G.nz - 3; j += 4) sensors.push([Math.round(G.nx * 0.75), j]);
    const rec = recIdx(sensors);
    // forward with a distributed, constant-in-time source: f^n = s
    async function forward(s, store) { return runTime(Object.assign(S, { nt, dt }), [{ vec: s, w: new Float64Array(nt).fill(1) }], rec, { store, every: 200 }); }
    async function AT(res) { const acc = new Float64Array(G.n), z = new Float32Array(S.N), hist = []; for (let n = 0; n <= nt; n++) hist.push(z);
      const gen = E.adjointGen(S, [...rec].map((k, r) => ({ k, w: res[r] })), nt, dt, hist, [], (m, L) => { for (let k = 0; k < G.n; k++) acc[k] += L[k]; }, 200); let r = gen.next(); while (!r.done) { await tick(); r = gen.next(); }
      for (let j = -G.P; j < G.nz + G.P; j++) for (let i = -G.P; i < G.nx + G.P; i++) if (i < 0 || j < 0 || i >= G.nx || j >= G.nz) acc[G.idx(i, j)] = 0; return acc; }
    const obsT = (await forward(sTrue, false)).traces; let am = 0; for (const t of obsT) for (const v of t) am = Math.max(am, Math.abs(v));
    let seed = 3; const rn = () => { let s = 0; for (let q = 0; q < 6; q++) { seed = (seed * 16807) % 2147483647; s += seed / 2147483647; } return s - 3; };
    const obs = obsT.map(t => t.map(v => v + st.noise * am * rn()));
    // CGNR on A s = d with a small Tikhonov term ε‖s‖²
    let s = new Float64Array(G.n), r = obs.map(t => Float64Array.from(t)), z = await AT(r), pdir = Float64Array.from(z), zz = dot(z, z); const z0 = zz, hist = [1];
    const eps = 1e-3 * Math.sqrt(z0);
    const H = histMeta({ problem: 'methane', dt, sensors, observed: obs.map(rt), true_source: st.hidden ? null : inner(sTrue) });
    const record = (it) => H.iterations.push({ iter: it, rel_grad: r5(zz / z0), source: inner(s), synthetic: obs.map((t, k) => rt(t.map((v, n) => v - r[k][n]))) });
    record(0);
    st.last = { kind: 'methane', history: H, redraw() {
      view([{ id: 'cvA', kind: 'cv' }, { id: 'cvB', kind: 'cv' }, { id: 'tr', kind: 'plot' }]);
      $('#vtitle').innerHTML = T(...PROBS.methane) + (checker ? T(' — damier', ' — checkerboard') : '');
      const a = $('#cvA'), b = $('#cvB'); a._srcs = b._srcs = []; a._recs = b._recs = sensors;
      const pos = Float64Array.from(s, v => Math.max(0, v));
      drawField(a, sTrue, { label: Tt('source vraie (vent →)', 'true source (wind →)'), vmin: 0, vmax: 1, secret: true }); drawField(b, pos, { label: Tt('source inversée (≥ 0)', 'inverted source (≥ 0)'), vmin: 0, vmax: 1 });
      drawCurves($('#tr'), hist.map((_, k) => k), [{ y: hist, c: '#ff5c8a' }], { title: Tt('‖Aᵀ r‖² relatif (gradient conjugué)', 'relative ‖Aᵀ r‖² (conjugate gradient)'), xl: Tt('itération', 'iteration'), logy: true });
      setOut(T('Problème linéaire en la source : gradient conjugué, une simulation directe et une adjointe par itération. L\'adjoint transporte les résidus contre le vent : seules les zones en amont des capteurs sont vues.', 'Linear in the source: conjugate gradient, one forward and one adjoint simulation per iteration. The adjoint carries the residuals against the wind: only areas upwind of the sensors are seen.'));
      renderDownloads(); } };
    st.last.redraw();
    for (let it = 0; it < Math.max(st.iters, 10); it++) {
      const q = (await forward(pdir, false)).traces; const qq = q.reduce((a, t) => a + dot(t, t), 0) + eps * dot(pdir, pdir);
      const alpha = zz / qq; axpy(alpha, pdir, s); r = r.map((t, k) => t.map((v, n) => v - alpha * q[k][n]));
      const zn = await AT(r); axpy(-eps, s, zn); const zzn = dot(zn, zn), beta = zzn / zz; zz = zzn; pdir = zn.map((v, k) => v + beta * pdir[k]);
      hist.push(zz / z0); record(it + 1); setStatus(`CG ${it + 1}`); st.last.redraw(); await tick();
    }
    setStatus(Tt('fait', 'done'));
  }

  // ------------------------------------------------------------------ downloads

  // ------------------------------------------------------------------ « all the figures and videos generated »: the last version of every figure seen, by exercise, in one zip
  // (a figure redrawn replaces the earlier one under the same name; videos and files downloaded are kept too). A discreet MuseSeLFiE logo goes on every exported figure.
  const KEEP = new Map(), LOGO = new Image(); LOGO.src = 'img/logo_museselfie.png';
  const folderOf = (task) => { const t = TASKS.find(x => x[0] === task) || [task, task, task]; const lab = Tt(t[1], t[2]), m = lab.match(/^(\d+)\s*·\s*(.*)$/);
    return (m ? m[1].padStart(2, '0') + '_' + m[2] : lab).replace(/[\\/:*?"<>|]/g, '').replace(/\s+/g, '_'); };
  function keepFile(name, blob, task = st.task) { KEEP.set(`${folderOf(task)}/${name}`, blob); renderDlAll(); }
  function stamped(cv) { const W = cv.width, H = cv.height, ok = LOGO.complete && LOGO.naturalWidth, lh = ok ? Math.max(14, Math.min(36, Math.round(W * 0.03))) : 0, band = ok ? lh + 8 : 0;
    const out = document.createElement('canvas'); out.width = W; out.height = H + band; const c = out.getContext('2d'); c.fillStyle = '#fff'; c.fillRect(0, 0, W, H + band); c.drawImage(cv, 0, 0);
    if (ok) { const lw = lh * LOGO.naturalWidth / LOGO.naturalHeight; c.globalAlpha = 0.55; c.drawImage(LOGO, W - lw - 6, H + 4, lw, lh); c.globalAlpha = 1; }      // in a thin band under the figure: it never covers the content
    return out; }
  const visCanvases = () => [...document.querySelectorAll('#view canvas')].filter(c => !c.classList.contains('ov') && !c.closest('[hidden]') && c.width > 2 && c.height > 2 && c.offsetParent !== null);
  const figName = (cv, i) => `${Tt('etape', 'step')}${String(curStep()).padStart(2, '0')}_${cv.id || 'figure' + (i + 1)}.png`;
  // the copies are drawn and named at once, so that a click on a tab or a step need not wait for the PNG encoding
  function captureView() { const task = st.task, jobs = visCanvases().map((cv, i) => new Promise(res => { try { const nm = figName(cv, i); stamped(cv).toBlob(b => { if (b) keepFile(nm, b, task); res(); }, 'image/png'); } catch (e) { res(); } })); return Promise.all(jobs); }
  const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return (u) => { let c = 0xFFFFFFFF; for (let i = 0; i < u.length; i++) c = t[(c ^ u[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }; })();
  async function zip(files) { const enc = new TextEncoder(), parts = [], central = []; let off = 0;      // a plain zip (stored, no compression: PNG and WebM are compressed already), UTF-8 names
    for (const [name, blob] of files) { const data = new Uint8Array(await blob.arrayBuffer()), nm = enc.encode(name), crc = CRC(data), h = new DataView(new ArrayBuffer(30));
      h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x0800, true); h.setUint16(8, 0, true); h.setUint32(14, crc, true); h.setUint32(18, data.length, true); h.setUint32(22, data.length, true); h.setUint16(26, nm.length, true);
      parts.push(new Uint8Array(h.buffer), nm, data); const c = new DataView(new ArrayBuffer(46)); c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x0800, true); c.setUint32(16, crc, true); c.setUint32(20, data.length, true); c.setUint32(24, data.length, true); c.setUint16(28, nm.length, true); c.setUint32(42, off, true);
      central.push(new Uint8Array(c.buffer), nm); off += 30 + nm.length + data.length; }
    const csize = central.reduce((s, a) => s + a.length, 0), e = new DataView(new ArrayBuffer(22)); e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true); e.setUint32(12, csize, true); e.setUint32(16, off, true);
    return new Blob([...parts, ...central, new Uint8Array(e.buffer)], { type: 'application/zip' }); }
  async function downloadAll() { await captureView(); if (!KEEP.size) return setStatus(Tt('aucune figure pour l\'instant', 'no figure yet'));
    const readme = Tt(`flexOPT Lab — toutes les figures et vidéos générées pendant cette séance, rangées par exercice.\n« Toutes » sauf les écrasées : pour chaque graphique de chaque étape, seule la dernière version affichée est gardée (une figure redessinée remplace la précédente). Pour garder une version précise, téléchargez-la tout de suite avec le bouton ⬇ de la figure.\nLes vidéos et les fichiers que vous avez téléchargés (CSV, JSON, scripts) sont aussi dans le dossier de leur exercice.\nIPGP · MuseSeLFiE`,
      `flexOPT Lab — all the figures and videos generated during this session, sorted by exercise.\n« All » except the overwritten ones: for each graph of each step, only the last version displayed is kept (a redrawn figure replaces the earlier one). To keep a given version, download it at once with the ⬇ button of the figure.\nThe videos and the files you downloaded (CSV, JSON, scripts) are also in the folder of their exercise.\nIPGP · MuseSeLFiE`);
    const files = [[Tt('LISEZ-MOI.txt', 'README.txt'), new Blob([readme], { type: 'text/plain' })], ...[...KEEP.entries()].sort((a, b) => a[0].localeCompare(b[0]))];
    setStatus(Tt('préparation du zip…', 'preparing the zip…')); const z = await zip(files); setStatus('');
    const a = document.createElement('a'); a.href = URL.createObjectURL(z); a.download = 'flexOPT_Lab_figures.zip'; document.body.appendChild(a); a.click(); a.remove(); setStatus(`${KEEP.size} ${Tt('fichiers dans le zip', 'files in the zip')}`); }
  // a small ⬇ on every figure (PNG with the logo), added whenever the view changes
  function addFigButtons() { visCanvases().forEach((cv, i) => { const p = cv.parentElement; if (!p || p.querySelector(':scope > .figdl')) return; if (getComputedStyle(p).position === 'static') p.style.position = 'relative';
      const b = document.createElement('button'); b.className = 'figdl'; b.type = 'button'; b.textContent = '⬇'; b.title = Tt('Télécharger cette figure (PNG)', 'Download this figure (PNG)'); b.setAttribute('aria-label', b.title);
      b.onclick = (e) => { e.stopPropagation(); const c2 = p.querySelector('canvas:not(.ov)'); if (!c2) return; stamped(c2).toBlob(bl => { if (!bl) return; const nm = figName(c2, i); keepFile(nm, bl); const a = document.createElement('a'); a.href = URL.createObjectURL(bl); a.download = `${folderOf(st.task)}_${nm}`; document.body.appendChild(a); a.click(); a.remove(); }, 'image/png'); };
      p.appendChild(b); }); }
  // every box of the view (figures, panels, the results table, the step sheet) can be folded to its title line, so that a phone
  // shows only what one works on; the state is kept per exercise and box in localStorage, and one button folds or unfolds them all
  // names of the figures whose title is drawn inside the canvas, shown on the line of a folded box
  const FIGT = { bW: ['Le radar et la cible', 'The radar and the target'], bE: ['Équation de Bayes', 'Bayes\' equation'], bH: ['Histogramme a posteriori', 'Posterior histogram'], bJ: ['Densité conjointe', 'Joint density'],
    bM: ['Chaîne de Monte-Carlo', 'Monte Carlo chain'], bR: ['Chaîne de Metropolis-Hastings', 'Metropolis-Hastings chain'], bF: ['Images du film', 'Frames of the film'], bG: ['Algorithme génétique', 'Genetic algorithm'],
    bG2: ['Évolution de la population', 'Evolution of the population'], bG3: ['Paysage du coût', 'Cost landscape'],
    tP: ['Le modèle (image)', 'The model (picture)'], tR: ['Les rais', 'The rays'], tG: ['La matrice G', 'The matrix G'], tS: ['La solution', 'The solution'], tV: ['Valeurs et vecteurs singuliers', 'Singular values and vectors'],
    tQ: ['Matrice de résolution', 'Resolution matrix'], tL: ['Courbe en L', 'L-curve'],
    mG: ['Mars : la station et les événements', 'Mars: the station and the events'], mX: ['Coupe de Mars et rais', 'Section of Mars and rays'], mN: ['Neutrinos : observés / prédits', 'Neutrinos: observed / predicted'], mP: ['Profils du modèle', 'Model profiles'],
    sW: ['Sismogrammes', 'Seismograms'], sG: ['Galerie des modèles', 'Gallery of models'], sS: ['Résultat', 'Result'], sI: ['Importance des attributs', 'Importance of the attributes'], sK: ['Noyau', 'Kernel'], sR: ['Partage', 'Split'],
    sP: ['Le jeu d\'entraînement', 'The training set'], sM: ['Le modèle mystère', 'The mystery model'], sV: ['Verdict', 'Verdict'], sC: ['Fiabilité', 'Reliability'], sF: ['FWI', 'FWI'], tr: ['Traces et courbes', 'Traces and curves'], tr2: ['Spectre', 'Spectrum'], hs: ['Matrice', 'Matrix'], sc: ['Échantillons', 'Samples'], sH: ['Histoire de la FWI', 'History of the FWI'], sT: ['Le vrai modèle', 'The true model'] };
  const FOLD = (() => { try { return new Set(JSON.parse(localStorage.getItem('lab.boxFold') || '[]')); } catch (e) { return new Set(); } })();
  const saveFold = () => { try { localStorage.setItem('lab.boxFold', JSON.stringify([...FOLD])); } catch (e) {} };
  const foldBoxes = () => [...document.querySelectorAll('#steps, #view .plot, #view .cv, #out')].filter(b => !b.hidden && !b.closest('[hidden]') && !(b.parentElement && b.parentElement.closest('#view .plot, #view .cv')));
  function boxHead(b) { if (b.id === 'steps') return b.querySelector(':scope > .stepchips'); if (b.classList.contains('cv')) return b.querySelector(':scope > .tag');
    const f = [...b.children].find(c => !c.classList.contains('bxf') && !c.classList.contains('figdl') && !c.classList.contains('bx-gen'));
    if (f && /^(B|STRONG|H2|H3|H4|SUMMARY)$/.test(f.tagName)) return f; if (f && f.firstElementChild && /^(B|STRONG)$/.test(f.firstElementChild.tagName) && f.textContent.trim().length < 140) return f; return null; }
  function boxKey(b, i) { const h = boxHead(b), c = b.querySelector('canvas:not(.ov)'); return `${st.task}|${b.id || (c && c.id) || (h ? h.textContent.trim().slice(0, 60) : 'box' + i)}`; }
  const genName = (b) => { const c = b.querySelector('canvas:not(.ov)'); return b.dataset.ftitle || (c && (c.dataset.title || (FIGT[c.id] && Tt(...FIGT[c.id])))) || `${Tt('figure', 'figure')} ${b.dataset.bxi || ''}`; };
  function setFold(b, v) { b.classList.toggle('bx-folded', v); const g = b.querySelector(':scope > .bx-gen'); if (g && v) g.textContent = genName(b); const btn = b.querySelector(':scope > .bxf'); if (btn) { btn.textContent = v ? '▾' : '▴'; btn.title = v ? Tt('Déplier', 'Unfold') : Tt('Replier', 'Fold'); btn.setAttribute('aria-label', btn.title); btn.setAttribute('aria-expanded', String(!v)); }
    if (!v) for (const c of b.querySelectorAll('canvas:not(.ov)')) overlayMarks(c); }
  function addFoldButtons() { const boxes = foldBoxes();
    boxes.forEach((b, i) => { if (b.querySelector(':scope > .bxf')) return; if (getComputedStyle(b).position === 'static') b.style.position = 'relative';
      const key = boxKey(b, i); b.dataset.bxk = key; const hd = boxHead(b); if (hd) { hd.classList.add('bx-head'); if (!/^(B|STRONG|H2|H3|H4|SUMMARY)$/.test(hd.tagName) && hd.parentElement === b && !hd.classList.contains('tag') && !hd.classList.contains('stepchips')) hd.classList.add('bx-row'); }
      if (!boxHead(b) && !b.querySelector(':scope > .bx-gen')) { const g = document.createElement('div'); g.className = 'bx-gen'; const c = b.querySelector('canvas:not(.ov)');
        b.dataset.bxi = i + 1; b.prepend(g); }
      const btn = document.createElement('button'); btn.type = 'button'; btn.className = 'bxf' + (b.querySelector(':scope > canvas, :scope > .figdl') || b.classList.contains('cv') ? ' withdl' : '');
      btn.onclick = (e) => { e.stopPropagation(); const v = !b.classList.contains('bx-folded'); setFold(b, v); v ? FOLD.add(b.dataset.bxk) : FOLD.delete(b.dataset.bxk); saveFold(); renderFoldAll(); };
      b.appendChild(btn); setFold(b, FOLD.has(key)); });
    renderFoldAll(); }
  function renderFoldAll() { let bar = $('#bxall'); const v = $('#view'); if (!v) return;
    if (!bar) { bar = document.createElement('div'); bar.id = 'bxall'; bar.className = 'bxbar'; const steps = $('#steps'); (steps || v).before(bar); }
    const boxes = foldBoxes(), nf = boxes.filter(b => b.classList.contains('bx-folded')).length; bar.hidden = boxes.length < 2;
    // the bar is written only when something changes: rewriting it each time woke the MutationObserver below, which called this again
    // (every 120 ms, for ever) and replaced the buttons under the finger, so that clicks were lost
    if (bar._lang !== LANG) { bar._lang = LANG;
      bar.innerHTML = `<button type="button" class="btn alt" id="bxF">▴ ${T('Tout replier', 'Fold all')}</button><button type="button" class="btn alt" id="bxU">▾ ${T('Tout déplier', 'Unfold all')}</button><span class="hint"></span>`;
      const all = (val) => { for (const b of foldBoxes()) { if (b.id === 'steps' && val) continue; setFold(b, val); const k = b.dataset.bxk; if (k) val ? FOLD.add(k) : FOLD.delete(k); } saveFold(); renderFoldAll(); };
      $('#bxF').onclick = () => all(true); $('#bxU').onclick = () => all(false); }
    const txt = `${nf}/${boxes.length} ${T('boîtes repliées', 'boxes folded')}`, hint = bar.lastElementChild; if (hint._txt !== txt) { hint._txt = txt; hint.innerHTML = txt; } }
  // phone: long explanations are cut to three lines, with « read more » (desktop: shown in full)
  function clampHints() { for (const h of document.querySelectorAll('#ctl .hint, #view .hint, #out .hint, #out p, #ctl p, #view p, #ctl .f > span, #ctl .f > div:not(.row2)')) {
      if (h.dataset.cl || h.closest('.guide, #steps')) continue; h.dataset.cl = '1'; if ((h.textContent.trim().length < 230 && !(h.offsetParent && h.getBoundingClientRect().height > 100)) || h.querySelector('input, select, button, canvas, textarea')) continue;
      h.classList.add('longhint'); const b = document.createElement('button'); b.type = 'button'; b.className = 'morebtn';
      const lab = () => { b.textContent = h.classList.contains('open') ? '▴ ' + Tt('réduire', 'less') : '▾ ' + Tt('lire la suite', 'read more'); }; lab();
      b.onclick = (e) => { e.stopPropagation(); h.classList.toggle('open'); lab(); }; h.after(b); } }
  let figObsT = 0; new MutationObserver(() => { clearTimeout(figObsT); figObsT = setTimeout(() => { addFigButtons(); addFoldButtons(); clampHints(); }, 120); }).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden'] });
  function renderDlAll() { const el = $('#dlallh'); if (!el) return; const n = KEEP.size;
    el.innerHTML = `⬇ ${T('Toutes les figures (.zip)', 'All figures (.zip)')}<span class="n">${n}</span>`;
    el.title = Tt('Toutes les figures et vidéos générées, rangées par numéro d\'exercice ; « toutes » sauf les écrasées : seule la dernière version de chaque figure est gardée.', 'All the figures and videos generated, sorted by exercise number; « all » except the overwritten ones: only the last version of each figure is kept.');
    el.onclick = downloadAll; }
  let DL = null; (async () => { try { DL = window.claude && window.claude.use ? await window.claude.use('downloads') : null; } catch (e) { DL = null; } renderDownloads(); })();
  async function save(name, data) {
    keepFile(name, data instanceof Blob ? data : new Blob([data]));
    try { if (DL) { await DL.save({ filename: name, data }); setStatus(Tt('enregistré : ', 'saved: ') + name); return; } } catch (e) { setStatus(`${Tt('non enregistré', 'not saved')} (${e.code || e.message})`); return; }
    const a = document.createElement('a'); a.href = URL.createObjectURL(data instanceof Blob ? data : new Blob([data])); a.download = name.replace(/\.jl\.txt$/, '.jl'); document.body.appendChild(a); a.click(); a.remove();
  }
  const stamp = () => `${st.pde}_${st.form}`;
  function csvTraces() { const L = st.last; if (!L || !L.traces) return null; const n = L.traces[0].length;
    let s = 't,' + L.traces.map((_, r) => L.csvLabels ? L.csvLabels[r] : st.recs[r] ? `rec${r + 1}_x${st.recs[r][0]}_z${st.recs[r][1]}` : `trace${r + 1}`).join(',') + '\n';
    for (let k = 0; k < n; k++) s += (k * L.dt).toPrecision(6) + ',' + L.traces.map(t => t[k].toPrecision(7)).join(',') + '\n'; return s; }
  function modelJSON() { const inner = {}; for (const v of physMat()) { const a = []; for (let j = 0; j < G.nz; j++) for (let i = 0; i < G.nx; i++) a.push(+M[v][G.idx(i, j)].toPrecision(6)); inner[v] = a; }
    return JSON.stringify({ pde: st.pde, form: st.form, scheme: st.scheme, nx: G.nx, nz: G.nz, h: G.h, source: st.src, sources: st.srcs, receivers: st.recs, omega: st.omega, model: inner }); }
  function juliaScript() {
    const time = E.PDES[st.pde].kind === 'time';
    return `# flexOPT.jl — ${PDE_TXT[st.pde][2]}  (${Tt('forme', 'form')} ${st.form})
# ${Tt('Généré par flexOPT Lab. À lancer depuis la racine du dépôt flexOPT.jl.', 'Generated by flexOPT Lab. Run from the root of the flexOPT.jl repository.')}
include("dev/common/devBootstrap.jl"); include(joinpath(flexopt_root, "src", "commonBatchs.jl")); using .commonBatchs
include(joinpath(flexopt_root, "src", "batchFiles", "batchGPU.jl")); include(joinpath(flexopt_root, "src", "flexOPT.jl")); using .flexOPT
flexOPT.set_default_form!(:weak)
include(joinpath(flexopt_root, "helpers", "labEquations.jl")); include(joinpath(flexopt_root, "helpers", "famousOperators.jl"))

recipe = famousOperator("lab2D_${st.pde}_${st.form}_OPT3")     # ${Tt('recette OPT3 stockée (ou construite une fois)', 'stored OPT3 recipe (or built once)')}
using JSON
lab = JSON.parsefile("model_${stamp()}.json")                  # ${Tt('modèle téléchargé depuis flexOPT Lab', 'model downloaded from flexOPT Lab')}
nx, nz = lab["nx"], lab["nz"]
${physMat().map(v => `${v} = reshape(Float64.(lab["model"]["${v}"]), nx, nz)`).join('\n')}
src = Tuple(lab["source"]) .+ 1; recs = [Tuple(r) .+ 1 for r in lab["receivers"]]
# ${time ? Tt('Marche en temps : numericalOperatorConstruction + propagateLinearSystem (voir dev/freeSurfacePointSource/run.jl)', 'Time marching: numericalOperatorConstruction + propagateLinearSystem (see dev/freeSurfacePointSource/run.jl)') : Tt('Système linéaire : numericalOperatorConstruction puis résolution directe', 'Linear system: numericalOperatorConstruction then direct solve')}
`; }
  function renderDownloads() {
    const d = $('#dl'); if (!d) return;
    const b = [['png', T('Figure (PNG)', 'Figure (PNG)')], ['csv', T('Données (CSV)', 'Data (CSV)')], ['json', T('Modèle (JSON)', 'Model (JSON)')], ['hist', T('Itérations : modèles + données (JSON)', 'Iterations: models + data (JSON)')], ['webm', T('Vidéo (WebM, ~20 s)', 'Video (WebM, ~20 s)')], ['jl', T('Script flexOPT.jl', 'flexOPT.jl script')]];
    d.innerHTML = b.map(([k, l]) => `<button class="btn alt" data-dl="${k}" ${k === 'csv' && !(st.last && st.last.traces) ? 'disabled' : ''} ${k === 'webm' && !(st.last && st.last.frames) ? 'disabled' : ''} ${k === 'hist' && !(st.last && st.last.history) ? 'disabled' : ''} ${k === 'json' && st.hidden ? 'disabled' : ''}>${l}</button>`).join('');
    for (const el of d.querySelectorAll('[data-dl]')) el.onclick = () => doDownload(el.dataset.dl);
  }
  async function doDownload(k) {
    if (k === 'csv') { const c = csvTraces(); if (c) save(`traces_${stamp()}.csv`, c); }
    if (k === 'json') save(`model_${stamp()}.json`, modelJSON());
    if (k === 'hist' && st.last && st.last.history) save(`iterations_${st.last.history.problem}_${st.form}.json`, JSON.stringify(st.last.history));
    if (k === 'jl') save(`run_${stamp()}.jl.txt`, juliaScript());
    if (k === 'png') { const cvs = [...document.querySelectorAll('#view canvas:not(.ov)')]; const W = 1200, parts = cvs.map(c => [c, W, Math.round(W * c.height / c.width)]); const H = parts.reduce((s, p) => s + p[2] + 10, 0);
      const out = document.createElement('canvas'); out.width = W; out.height = H; const ctx = out.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, W, H); ctx.imageSmoothingEnabled = false;
      let y = 0; for (const [c, w, h] of parts) { ctx.drawImage(c, 0, y, w, h); if (c._marks && c.closest('.cv')) { ctx.save(); ctx.translate(0, y); drawMarksOn(ctx, c._g || G, w, h, c._srcs || st.srcs, c._recs || st.recs, w / 600); ctx.restore(); } y += h + 10; } out.toBlob(bl => save(`figure_${stamp()}.png`, bl), 'image/png'); }
    if (k === 'webm') await recordVideo();
  }
  async function recordVideo() {
    const L = st.last; if (!L || !L.frames || !window.MediaRecorder) return setStatus(Tt('vidéo indisponible dans ce navigateur', 'video unavailable in this browser'));
    const cv = document.createElement('canvas'), sc = Math.max(1, Math.floor(720 / G.nx)); cv.width = G.nx * sc; cv.height = G.nz * sc; const ctx = cv.getContext('2d'); ctx.imageSmoothingEnabled = false;
    const tmp = document.createElement('canvas'); const holder = document.createElement('div'); holder.appendChild(tmp);
    const stream = cv.captureStream(30), rec = new MediaRecorder(stream, { mimeType: MediaRecorder.isTypeSupported('video/webm;codecs=vp9') ? 'video/webm;codecs=vp9' : 'video/webm' }), chunks = [];
    rec.ondataavailable = e => chunks.push(e.data); const done = new Promise(r => rec.onstop = r); rec.start();
    const per = 20000 / L.frames.length; const t0 = performance.now();
    for (let f = 0; f < L.frames.length; f++) { drawField(tmp, L.frames[f], { inner: true, diverging: true, clip: 0.15 * L.amax, marks: false });
      ctx.drawImage(tmp, 0, 0, cv.width, cv.height); drawMarksOn(ctx, G, cv.width, cv.height, st.srcs, st.recs, cv.width / 600); setStatus(`${Tt('vidéo', 'video')} ${Math.round(100 * f / L.frames.length)} %`);
      const wait = t0 + (f + 1) * per - performance.now(); await new Promise(r => setTimeout(r, Math.max(0, wait))); }
    rec.stop(); await done; save(`movie_${stamp()}.webm`, new Blob(chunks, { type: 'video/webm' }));
  }

  // ------------------------------------------------------------------ lab sheet (explanations, after the Colab notebook)
  // phone: the settings panel and the lab sheet can be folded (state kept in localStorage)
  function ctlFold() { const b = $('#ctlfold'), c = $('#ctl'); if (!b) return; let f = false; try { f = localStorage.getItem('lab.ctlFold') === '1'; } catch (e) {}
    const set = (v) => { c.classList.toggle('folded', v); b.setAttribute('aria-expanded', String(!v)); b.innerHTML = `<span>${Tt('Réglages', 'Settings')}</span><span>${v ? '▾ ' + Tt('afficher', 'show') : '▴ ' + Tt('replier', 'fold')}</span>`; try { localStorage.setItem('lab.ctlFold', v ? '1' : '0'); } catch (e) {} };
    set(f); b.onclick = () => set(!c.classList.contains('folded')); }
  function renderGuide() {
    const g = $('#guide'); if (!g || !window.LabGuide) return;
    const n = TASKS.find(t => t[0] === st.task);
    $('#gsum').innerHTML = T(`Fiche de TP complète — ${n[1]}`, `Full lab sheet — ${n[2]}`);
    $('#gbody').innerHTML = window.LabGuide.html(st.task, { T, pde: st.pde, form: st.form, prob: st.prob, fsum: st.fsum });
    renderSteps(); renderDlAll();
  }
  // ------------------------------------------------------------------ step by step: the « À faire » items of the sheet, one at a time, right above the figure
  // (a task may give its own steps: window.LabX.steps() → [{ title, html }], and mark controls and plots with data-step="1 2" to show them only at those steps)
  const stepIdx = (() => { try { return JSON.parse(localStorage.getItem('lab.steps') || '{}'); } catch (e) { return {}; } })();
  const OWN = () => ({ mars: window.LabMars, selfie: window.LabSelfie, bayes: window.LabBayes, tomo: window.LabTomo });
  function sheetSteps() { const own = OWN()[st.task]; if (own && own.steps) return own.steps();
    const box = document.createElement('div'); box.innerHTML = $('#gbody').innerHTML; let secs = [...box.querySelectorAll('section')].filter(x => !x.parentElement.closest('section'));
    if (!secs.length) { secs = []; let cur = null; for (const n of [...box.childNodes]) { if (n.nodeName === 'H3' || !cur) { cur = document.createElement('section'); secs.push(cur); } cur.appendChild(n); } }
    const isT = (sec, fr, en) => { const h = sec.querySelector('h3'); return h && h.textContent.trim().startsWith(Tt(fr, en)); };
    const iT = secs.findIndex(x => isT(x, 'À faire', 'To do')), iR = secs.findIndex(x => isT(x, 'Pour le compte rendu', 'For the report'));
    if (iT < 0) return [];
    const body = (sec) => { const c = sec.cloneNode(true); const h = c.querySelector('h3'); if (h) h.remove(); return c.innerHTML; };
    const pre = secs.slice(0, iT), first = pre[0] ? body(pre[0]) : '', rest = pre.slice(1).map(x => x.outerHTML).join('');
    const out = [{ title: Tt('Le principe', 'The idea'), html: first + (rest ? `<details class="stepmore"><summary>${T('Rappel', 'Reminder')}</summary>${rest}</details>` : '') }];
    const list = secs[iT].querySelector('ol, ul'); const items = list ? [...list.children] : [];
    items.forEach((li, k) => out.push({ title: `${Tt('Étape', 'Step')} ${k + 1}`, html: li.innerHTML }));
    const more = secs.filter((x, i) => i > iT && i !== iR).map(x => x.outerHTML).join('');
    if (iR >= 0 || more) out.push({ report: true, title: Tt('Compte rendu', 'Report'), html: (iR >= 0 ? body(secs[iR]) : '') + (more ? `<details class="stepmore"><summary>${T('Pour aller plus loin', 'Going further')}</summary>${more}</details>` : '') });
    return out; }
  function renderSteps() { const box = $('#steps'); if (!box) return; const S = sheetSteps(); if (!S.length) { box.hidden = true; applyStepFilter(-1); return; }
    box.hidden = false; let k = Math.min(S.length - 1, Math.max(0, stepIdx[st.task] || 0)); stepIdx[st.task] = k;
    box.innerHTML = `<div class="stepchips" role="tablist">${S.map((x, i) => `${x.section && (i === 0 || S[i - 1].section !== x.section) ? `<span class="stepsec">${x.section.split(' · ')[0]}</span>` : ''}<button role="tab" aria-selected="${i === k}" data-sk="${i}" title="${((x.section ? x.section + ' — ' : '') + x.title).replace(/"/g, '&quot;')}">${x.chip || (i === 0 ? '○' : x.report ? '✎' : i)}</button>`).join('')}</div>
      <div class="stepbody">${S[k].section ? `<div class="stepsectitle">${S[k].section}</div>` : ''}<h3>${k > 0 && !S[k].report && !S[k].title.startsWith(Tt('Étape', 'Step')) ? k + ' · ' : ''}${S[k].title}</h3>${S[k].html}</div>
      <div class="stepbtns"><button class="btn alt" data-sgo="-1" ${k === 0 ? 'disabled' : ''}>◀ ${T('Précédent', 'Previous')}</button><span class="hint">${k < S.length - 1 ? `${T('suivant', 'next')} : ${S[k + 1].title}` : ''}</span><button class="btn" data-sgo="1" ${k === S.length - 1 ? 'disabled' : ''}>${T('Suivant', 'Next')} ▶</button></div>`;
    const go = async (n) => { captureView(); stepIdx[st.task] = n; try { localStorage.setItem('lab.steps', JSON.stringify(stepIdx)); } catch (e) {} renderSteps(); const own = OWN()[st.task]; if (own && own.onStep) own.onStep(n); };
    for (const b of box.querySelectorAll('[data-sk]')) b.onclick = () => go(+b.dataset.sk);
    for (const b of box.querySelectorAll('[data-sgo]')) b.onclick = () => go(k + +b.dataset.sgo);
    applyStepFilter(k); }
  function applyStepFilter(k) { for (const el of document.querySelectorAll('#ctl [data-step], #view [data-step], #out [data-step]')) el.hidden = k >= 0 && !el.dataset.step.split(' ').includes(String(k)); }
  function curStep() { return stepIdx[st.task] || 0; }
  // ------------------------------------------------------------------ units, grid spacing, time step, boundaries
  const opt = (arr, cur) => arr.map(([v, l]) => `<option value="${v}" ${v === cur ? 'selected' : ''}>${l}</option>`).join('');
  const lt = Tt;
  const BCS = [['absorb', 'absorbant', 'absorbing'], ['free', 'libre', 'free'], ['rigid', 'rigide (u = 0)', 'rigid (u = 0)']];
  function stabilityInfo() {
    const P = E.PDES[st.pde]; if (P.kind !== 'time' || !G || !M) return '';
    let S; try { S = mkSim(st.pde, G, M, { form: 'div', scheme: st.scheme }); } catch (e) { return ''; }
    const dS = E.stableDt(S), dt = st.dtUser > 0 ? st.dtUser : 0.9 * dS, ok = dt <= dS * 1.0001, h = G.h;
    let txt;
    if (P.wave) { const vmax = E.vmaxOf(S), f0 = st.f0User > 0 ? st.f0User : pickF0(S); let vmin = Infinity; const m = S.model;
      for (let k = 0; k < G.n; k++) vmin = Math.min(vmin, P.elastic ? Math.sqrt(m.mu[k] / m.rho[k]) : Math.sqrt(m[P.coef][k] / m[P.a][k]));
      const ppw = vmin / (f0 * h);
      txt = T(`Courant c<sub>max</sub>Δt/Δx = <b class="${ok ? 'good' : 'bad'}">${fmt(vmax * dt / h)}</b> (stable si ≤ ${fmt(vmax * dS / h)}) · Δt = ${fmt(dt)}${ok ? '' : ' : <b class="bad">instable, le calcul va diverger</b>'} · f₀ = ${fmt(f0)}, λ<sub>min</sub> = v<sub>min</sub>/f₀ = ${fmt(vmin / f0)} = <b class="${ppw >= 6 ? 'good' : 'bad'}">${fmt(ppw)}</b> mailles (≥ 6 conseillé)`,
        `Courant c<sub>max</sub>Δt/Δx = <b class="${ok ? 'good' : 'bad'}">${fmt(vmax * dt / h)}</b> (stable if ≤ ${fmt(vmax * dS / h)}) · Δt = ${fmt(dt)}${ok ? '' : ': <b class="bad">unstable, the run will blow up</b>'} · f₀ = ${fmt(f0)}, λ<sub>min</sub> = v<sub>min</sub>/f₀ = ${fmt(vmin / f0)} = <b class="${ppw >= 6 ? 'good' : 'bad'}">${fmt(ppw)}</b> cells (≥ 6 advised)`); }
    else txt = T(`Δt = ${fmt(dt)} (stable si ≤ ${fmt(dS)} : K Δt/Δx² ≤ 0.2${P.adv ? ', et Δt ≤ 2K/v²' : ''})${ok ? '' : ' : <b class="bad">instable</b>'}`, `Δt = ${fmt(dt)} (stable if ≤ ${fmt(dS)}: K Δt/Δx² ≤ 0.2${P.adv ? ', and Δt ≤ 2K/v²' : ''})${ok ? '' : ': <b class="bad">unstable</b>'}`);
    return `<p class="hint" id="cfl">${txt}</p>`;
  }
  // source time function: choice, f0 (automatic or given) and a thumbnail of s(t) and |S(f)|
  const STF = [['ricker', 'Ricker (dérivée seconde de gaussienne)', 'Ricker (second derivative of a Gaussian)'], ['gauss', 'gaussienne', 'Gaussian'], ['box', 'fonction indicatrice (créneau)', 'indicator function (boxcar)']];
  function stfCtl(SI, num) {
    let f0 = st.f0User, auto = !(f0 > 0);
    if (auto) { try { const S = mkSim(st.pde, G, M, { form: st.form }); f0 = pickF0(S); } catch (e) { f0 = 0; } }
    return `<div class="f"><label for="stf">${T('Fonction source', 'Source function')}</label><select id="stf">${opt(STF.map(([k, fr, en]) => [k, lt(fr, en)]), st.stf)}</select></div>
      <div class="f"><label for="f0u">f₀${SI ? ' (Hz)' : ''} ${auto && f0 ? `<span class="hint">(auto ${fmt(f0)})</span>` : ''}</label>${num('f0u', st.f0User || '', 'auto')}</div>
      ${f0 ? stfThumb(f0) : ''}`;
  }
  function stfThumb(f0) {   // s(t) over 3/f0 and |S(f)| up to 4 f0, as a small inline SVG
    const n = 240, dt = 3 / f0 / n, w = E.wavelet(n, dt, f0, st.stf), nf = 80, fmax = 4 * f0, sp = [];
    for (let q = 0; q < nf; q++) { const f = fmax * q / (nf - 1); let re = 0, im = 0; for (let k = 0; k < n; k++) { re += w[k] * Math.cos(2 * Math.PI * f * k * dt); im -= w[k] * Math.sin(2 * Math.PI * f * k * dt); } sp.push(Math.hypot(re, im)); }
    const W = 130, H = 54, mx = Math.max(...w.map(Math.abs)) || 1, ms = Math.max(...sp) || 1;
    const pt = Array.from(w, (v, k) => `${(k / (n - 1) * W).toFixed(1)},${(H / 2 - v / mx * (H / 2 - 4)).toFixed(1)}`).join(' ');
    const ps = sp.map((v, q) => `${(q / (nf - 1) * W).toFixed(1)},${(H - 4 - v / ms * (H - 10)).toFixed(1)}`).join(' ');
    const x0 = (W / 4).toFixed(1);
    return `<div class="stf"><figure><svg viewBox="0 0 ${W} ${H}" width="100%"><line x1="0" x2="${W}" y1="${H / 2}" y2="${H / 2}" class="ax"/><polyline points="${pt}"/></svg><figcaption>s(t), 0 … ${fmt(3 / f0)}</figcaption></figure>
      <figure><svg viewBox="0 0 ${W} ${H}" width="100%"><line x1="0" x2="${W}" y1="${H - 4}" y2="${H - 4}" class="ax"/><line x1="${x0}" x2="${x0}" y1="0" y2="${H}" class="f0"/><polyline points="${ps}"/></svg><figcaption>|S(f)|, 0 … 4 f₀</figcaption></figure></div>
      <p class="hint">${T(...{ ricker: ['Moyenne nulle, pic du spectre à f₀ : l\'ondelette standard.', 'Zero mean, spectrum peaks at f₀: the standard wavelet.'],
        gauss: ['Moyenne non nulle : le spectre est maximal à f = 0, d\'où un déplacement permanent derrière le front (en 2-D, une queue lente).', 'Non-zero mean: the spectrum is largest at f = 0, hence a permanent offset behind the front (in 2-D, a slow tail).'],
        box: ['Bords francs : le spectre (un sinus cardinal) ne s\'arrête jamais, la grille ne peut pas le représenter : dispersion numérique, vagues parasites derrière le front.', 'Sharp edges: the spectrum (a sinc) never stops, the grid cannot represent it: numerical dispersion, spurious ripples behind the front.'] }[st.stf])}</p>`;
  }
  function physCtl(inv = false) {
    const P = E.PDES[st.pde], SI = st.units === 'SI', u = (v) => (SI ? ` (${UNIT[v] || ''})` : '');
    const num = (id, val, ph = '') => `<input id="${id}" type="number" step="any" ${val ? `value="${val}"` : ''} placeholder="${ph}">`;
    let h = inv ? '' : `<div class="f"><label for="units">${T('Unités', 'Units')}</label><select id="units">${opt([['grid', lt('sans dimension (Δx = 1)', 'dimensionless (Δx = 1)')], ['SI', lt('SI, valeurs réalistes', 'SI, realistic values')]], st.units)}</select></div>
      ${P.wave ? stfCtl(SI, num) : ''}
      <details class="adv" ${st.openPhys ? 'open' : ''} id="dphys"><summary>${T('Unités et bords : valeurs physiques, Δx, Δt', 'Units and boundaries: physical values, Δx, Δt')}</summary>
      <div class="two"><div class="f"><label for="hx">Δx = Δz${SI ? ' (m)' : ''}</label>${num('hx', st.h)}</div>
      ${P.kind === 'time' ? `<div class="f"><label for="dtu">Δt${SI ? ' (s)' : ''}</label>${num('dtu', st.dtUser || '', 'auto')}</div>` : '<div></div>'}</div>
      ${P.kind === 'time' ? `<div class="two"><div class="f"><label for="tmx">${T('durée', 'duration')}${SI ? ' (s)' : ''}</label>${num('tmx', st.tmaxUser || '', 'auto')}</div>
        <div></div></div>` : ''}
      <p class="hint">${T('Fond (avant l\'hétérogénéité) :', 'Background (before the heterogeneity):')}</p>
      <div class="two">${P.vars.map(v => `<div class="f"><label for="bv_${v}">${SYM[v] || v}${u(v)}</label>${num('bv_' + v, BASE[st.pde][v])}</div>`).join('')}</div>
      ${stabilityInfo()}</details>`;
    if (inv && P.wave) h += stfCtl(SI, num);
    if (st.pde !== 'static') h += `<div class="f"><label>${T('Bords', 'Boundaries')}</label><div class="bcgrid">${['top', 'left', 'right', 'bottom'].map(sd => `<label>${T({ top: 'haut', left: 'gauche', right: 'droite', bottom: 'bas' }[sd], sd)} <select data-bc="${sd}">${opt(BCS.map(([k, fr, en]) => [k, lt(fr, en)]), st.bc[sd])}</select></label>`).join('')}</div></div>`;
    return h;
  }
  function bindPhys(on) {
    const rebuild = () => { buildModel(); clampPts(); renderCtl(); showModel(); };
    on('units', 'onchange', e => { setUnits(e.target.value); st.openPhys = true; rebuild(); });
    on('hx', 'onchange', e => { const v = +e.target.value; if (v > 0) { st.h = v; rebuild(); } });
    on('dtu', 'onchange', e => { st.dtUser = Math.max(0, +e.target.value || 0); renderCtl(); });
    on('tmx', 'onchange', e => { st.tmaxUser = Math.max(0, +e.target.value || 0); });
    on('f0u', 'onchange', e => { st.f0User = Math.max(0, +e.target.value || 0); renderCtl(); });
    on('stf', 'onchange', e => { st.stf = e.target.value; st.last = null; renderCtl(); });
    for (const v of E.PDES[st.pde].vars) on('bv_' + v, 'onchange', e => { const x = +e.target.value; if (Number.isFinite(x)) { BASE[st.pde][v] = x; rebuild(); } });
    const d = $('#dphys'); if (d) d.ontoggle = () => { st.openPhys = d.open; };
    for (const el of document.querySelectorAll('[data-bc]')) el.onchange = () => { st.bc[el.dataset.bc] = el.value; st.last = null; if (st.task === 'inv' || st.task === 'val') renderCtl(); else showModel(); };
  }
  // ------------------------------------------------------------------ controls
  function renderCtl() {
    $('#tabs').innerHTML = TASKS.map(([k, fr, en]) => `<button role="tab" aria-selected="${st.task === k}" data-t="${k}">${Tt(fr, en)}</button>`).join('');
    for (const b of document.querySelectorAll('#tabs button')) b.onclick = () => { captureView(); const was = st.task; st.task = b.dataset.t;
      if ((st.task === 'inv' || st.task === 'val') && was !== st.task) st.last = null; renderCtl();
      const own = { mars: window.LabMars, selfie: window.LabSelfie, bayes: window.LabBayes, tomo: window.LabTomo };
      if (own[st.task]) own[st.task].show(); else if (own[was]) { setOut(''); st.last = null; if (st.task !== 'inv' && st.task !== 'val') showModel(); } };
    const P = E.PDES[st.pde], forms = P.kind === 'static' ? ['div'] : P.elastic ? ['div', 'frozen'] : ['div', 'expanded', 'frozen'];
    const opt = (arr, cur) => arr.map(([v, l]) => `<option value="${v}" ${v === cur ? 'selected' : ''}>${l}</option>`).join('');
    const inv = st.task === 'inv' || st.task === 'val';
    const lt = Tt;
    let h = '';
    if (st.task === 'tomo') h = window.LabTomo.ctl(); else if (st.task === 'bayes') h = window.LabBayes.ctl(); else if (st.task === 'selfie') h = window.LabSelfie.ctl(); else if (st.task === 'mars') h = window.LabMars.ctl(); else if (st.task === 'opt') h = optCtl(); else
    if (!inv) {
      h += `<h2>${T('Équation', 'Equation')}</h2>
      <div class="f"><label for="pde">${T('EDP', 'PDE')}</label><select id="pde">${opt(Object.keys(PDE_TXT).map(k => [k, `${lt(PDE_TXT[k][0], PDE_TXT[k][1])} — ${PDE_TXT[k][2]}`]), st.pde)}</select></div>
      <div class="f"><label for="form">${T('Forme des dérivées du matériau', 'Form of the material derivatives')}</label><select id="form">${opt(forms.map(f => [f, lt(...FORMS[f])]), st.form)}</select></div>
      ${P.elastic || P.kind !== 'time' ? '' : `<div class="f"><label for="scheme">${T('Schéma spatial', 'Spatial scheme')}</label><select id="scheme">${opt([['OPT', lt('OPT (3×3 isotrope)', 'OPT (isotropic 3×3)')], ['CONV', 'CONV (5 points)']], st.scheme)}</select></div>`}
      ${P.kind === 'freq' ? `<div class="f"><label class="ck"><input type="checkbox" id="fsum" ${st.fsum ? 'checked' : ''}> ${T('Sommer sur les fréquences → sismogrammes (comparés au domaine temporel)', 'Sum over frequencies → seismograms (compared with the time domain)')}</label></div>` +
        (st.fsum ? `<div class="two"><div class="f"><label for="w0">ω<sub>min</sub> = <b id="w0v">${st.wmin}</b></label><input id="w0" type="range" min="0.01" max="1.5" step="0.01" value="${st.wmin}"></div>
          <div class="f"><label for="w1">ω<sub>max</sub> = <b id="w1v">${st.wmax}</b></label><input id="w1" type="range" min="0.2" max="3" step="0.05" value="${st.wmax}"></div></div>
          <div class="f"><label for="nw">${T('Nombre de fréquences', 'Number of frequencies')} = <b id="nwv">${st.nw}</b></label><input id="nw" type="range" min="8" max="400" step="4" value="${st.nw}"></div>
          <div class="f"><label class="ck"><input type="checkbox" id="fdisc" ${st.fdisc ? 'checked' : ''}> ${T('ω « numérique » du schéma temporel (saute-mouton)', '"Numerical" ω of the time scheme (leapfrog)')}</label></div>`
        : `<div class="f"><label for="om">ω·Δx/c = <b id="omv">${st.omega}</b> (ω = ${fmt(omegaPhys())} rad/s)</label><input id="om" type="range" min="0.1" max="1.2" step="0.05" value="${st.omega}"></div>`) : ''}
      <h2>${T('Modèle', 'Model')}</h2>
      <div class="two"><div class="f"><label for="nx">nx</label><input id="nx" type="number" min="30" max="160" value="${st.nx}"></div><div class="f"><label for="nz">nz</label><input id="nz" type="number" min="20" max="100" value="${st.nz}"></div></div>
      ${physCtl()}
      <div class="f"><label for="shape">${T('Hétérogénéité', 'Heterogeneity')} (${ANOM[st.pde][0]})</label><select id="shape">${opt([['homog', lt('aucune (homogène)', 'none (homogeneous)')], ['circle', lt('disque', 'disc')], ['layer', lt('couche profonde', 'deep layer')], ['topLayer', lt('couche superficielle', 'top layer')], ['checker', lt('damier', 'checkerboard')], ['photo', lt('photo (la vôtre)', 'photo (yours)')], ['text', lt('un mot', 'a word')], ['blobs', lt('mystère (aléatoire)', 'mystery (random)')]], st.shape)}</select></div>
      ${st.shape === 'photo' ? `<div class="f"><label for="img">${T('Image (niveaux de gris → modèle ; elle reste dans votre navigateur)', 'Image (grey levels → model; it stays in your browser)')}</label><input id="img" type="file" accept="image/*"></div>` : ''}
      ${st.shape === 'text' ? `<div class="f"><label for="word">${T('Mot', 'Word')}</label><input id="word" type="text" maxlength="12" value="${(st.word || '').replace(/"/g, '&quot;')}"></div>` : ''}
      ${st.shape === 'blobs' ? `<div class="row2"><button class="btn alt" id="reroll">${T('Nouveau tirage', 'New draw')}</button></div>` : ''}
      ${['photo', 'text', 'blobs'].includes(st.shape) ? `<div class="two"><div class="f"><label for="flo">${T('noir', 'black')} = <b id="flov">${st.fLo}</b> × ${T('fond', 'bg')}</label><input id="flo" type="range" min="0.3" max="1.5" step="0.05" value="${st.fLo}"></div>
        <div class="f"><label for="fhi">${T('blanc', 'white')} = <b id="fhiv">${st.fHi}</b> × ${T('fond', 'bg')}</label><input id="fhi" type="range" min="0.5" max="3" step="0.05" value="${st.fHi}"></div></div>
        <div class="f"><label class="ck"><input type="checkbox" id="inv" ${st.invert ? 'checked' : ''}> ${T('inverser les niveaux', 'invert the levels')}</label></div>` : ''}
      <div class="f"><label class="ck"><input type="checkbox" id="hid" ${st.hidden ? 'checked' : ''}> ${T('Cacher le modèle (mode énigme : à retrouver par l\'imagerie)', 'Hide the model (mystery mode: find it by imaging)')}</label></div>
      <div class="f"><label for="vw">${T('Variable affichée / peinte', 'Variable shown / painted')}</label><select id="vw">${opt(physMat().map(v => [v, v]), st.view)}</select></div>
      <div class="f"><label>${T('Clic sur la carte', 'Click on the map')}</label><div class="mode">${[['src', lt('+ source ★', '+ source ★')], ['rec', lt('+ récepteur ▲', '+ receiver ▲')], ['line', lt('ligne de ▲', 'line of ▲')], ['del', lt('retirer', 'remove')], ['paint', lt('peindre', 'paint')]].map(([k, l]) => `<button data-m="${k}" aria-pressed="${st.mode === k}">${l}</button>`).join('')}<button id="clrall">${T('tout effacer', 'clear all')}</button></div></div>
      ${st.mode === 'line' ? `<div class="f"><label for="lst">${T('Deux clics : début et fin de la ligne ; pas', 'Two clicks: start and end of the line; spacing')} = <b id="lstv">${st.lineStep}</b></label><input id="lst" type="range" min="1" max="12" step="1" value="${st.lineStep}"></div>` : ''}
      ${PAINTING() && M ? paintCtl(M[st.view], st.view, BASE[st.pde][st.view]) : ''}`;
      if (st.task === 'ker' && E.PDES[st.pde].kind === 'time') h += `<div class="f"><label for="kmode">${T('Quantité', 'Quantity')}</label><select id="kmode">${opt([['energy', lt('énergie J = ½ Σ u² (tous les ▲)', 'energy J = ½ Σ u² (all ▲)')], ['movie', lt('film des dérivées partielles ∂u(t)/∂m', 'movie of the partial derivatives ∂u(t)/∂m')], ['tt', lt('temps de trajet (corrélation croisée)', 'travel time (cross-correlation)')]], st.kerMode)}</select></div>` +
        (st.kerMode !== 'energy' ? `<div class="f"><label for="krec">${T('Récepteur', 'Receiver')}</label><select id="krec">${opt(st.recs.map((_, n) => [n, '▲ ' + (n + 1)]), st.kerRec)}</select></div>
        <div class="two"><div class="f"><label for="w1s">${T('fenêtre : début', 'window: start')} = <b id="w1v">${Math.round(100 * st.win[0])}</b> %</label><input id="w1s" type="range" min="0" max="95" step="1" value="${Math.round(100 * st.win[0])}"></div>
        <div class="f"><label for="w2s">${T('fin', 'end')} = <b id="w2v">${Math.round(100 * st.win[1])}</b> %</label><input id="w2s" type="range" min="5" max="100" step="1" value="${Math.round(100 * st.win[1])}"></div></div>
        <p class="hint">${st.winAuto ? T('Fenêtre automatique : autour de la première arrivée. Déplacez les curseurs pour en choisir une autre.', 'Automatic window: around the first arrival. Move the sliders to choose another one.') : `<button class="btn alt" id="wauto">${T('Fenêtre automatique', 'Automatic window')}</button>`}</p>` +
        (st.kerMode === 'movie' ? `<div class="f"><label for="nfr">${T('Images (une simulation adjointe chacune)', 'Frames (one adjoint simulation each)')} = <b id="nfrv">${st.nFrames}</b></label><input id="nfr" type="range" min="8" max="120" step="4" value="${st.nFrames}"></div>` : '') : '');
      const help = { sim: ['Autant de ★ et de ▲ que vous voulez : toutes les sources tirent ensemble (superposition). Retirer : cliquez près d\'un symbole.', 'As many ★ and ▲ as you like: all sources fire together (superposition). Remove: click near a symbol.'],
        rec: ['A = la dernière ★ placée, B = le dernier ▲ placé : A → B puis B → A, pour les trois formes.', 'A = the last ★ placed, B = the last ▲ placed: A → B then B → A, for the three forms.'],
        ker: ['J = ½ Σ<sub>r</sub> Σ<sub>t</sub> u<sub>r</sub>² sur tous les ▲, toutes les ★ ensemble ; noyau ∂J/∂m par l\'adjoint (deux simulations), puis test de Born en cliquant sur le noyau.', 'J = ½ Σ<sub>r</sub> Σ<sub>t</sub> u<sub>r</sub>² over all ▲, all ★ together; kernel ∂J/∂m by the adjoint (two simulations), then a Born test by clicking on the kernel.'] }[st.task];
      h += `<p class="hint">${T(...help)}</p><div class="row2"><button class="btn" id="go">${T(...{ sim: ['Lancer', 'Run'], rec: ['Tester la réciprocité', 'Test reciprocity'], ker: ['Calculer le noyau', 'Compute the kernel'] }[st.task])}</button><button class="btn alt" id="reset">${T('Réinitialiser', 'Reset')}</button></div>`;
    } else {
      h += `<h2>${st.task === 'val' ? T('Validation', 'Validation') : T('Problème inverse', 'Inverse problem')}</h2>
      <div class="f"><label for="prob">${T('Problème', 'Problem')}</label><select id="prob">${opt(Object.keys(PROBS).filter(k => st.task === 'inv' || ['fwi_ac', 'fwi_el', 'gpr', 'methane'].includes(k)).map(k => [k, lt(...PROBS[k])]), st.prob)}</select></div>
      <div class="f"><label for="form">${T('Forme', 'Form')}</label><select id="form">${opt(['div', 'frozen'].map(f => [f, lt(...FORMS[f])]), st.form === 'expanded' ? 'div' : st.form)}</select></div>
      <div class="f"><label for="it">${T('Itérations', 'Iterations')} = <b id="itv">${st.iters}</b></label><input id="it" type="range" min="1" max="30" step="1" value="${st.iters}"></div>
      <div class="f"><label for="nz2">${T('Bruit', 'Noise')} = <b id="nzv">${Math.round(st.noise * 100)} %</b></label><input id="nz2" type="range" min="0" max="0.2" step="0.01" value="${st.noise}"></div>
      ${st.prob === 'insar' ? `<div class="f"><label for="idat">${T('Données synthétiques', 'Synthetic data')}</label><select id="idat">${opt([['ana', lt('formule analytique (théorie exacte)', 'analytic formula (exact theory)')], ['num', lt('solveur numérique, homogène', 'numerical solver, homogeneous')], ['numHet', lt('solveur numérique, couche molle', 'numerical solver, soft layer')]], st.insarData)}</select></div>` : ''}
      ${st.prob !== 'insar' ? `<div class="f"><label for="imod">${T('Modèle vrai', 'True model')}</label><select id="imod" ${st.task === 'val' ? 'disabled' : ''}>${opt([['preset', lt('préréglé', 'preset')], ['mine', lt('le mien (tâche 2 : peint, photo, mot, mystère)', 'mine (task 2: painted, photo, word, mystery)')]].concat(PAINTV[st.prob] ? [['paint', lt('peint ici, sur la carte', 'painted here, on the map')]] : []), st.task === 'val' ? 'preset' : st.invModel)}</select></div>
        ${START_OK[st.prob] ? `<div class="f"><label for="istart">${T('Modèle de départ', 'Starting model')}</label><select id="istart">${opt([['homog', lt('homogène (valeur de fond)', 'homogeneous (background value)')], ['paint', lt('peint ici, sur la carte', 'painted here, on the map')]], st.invStart)}</select></div>` : ''}
        ${PAINTV[st.prob] ? `<div class="f"><label for="iedit">${T('La carte modifie', 'The map edits')}</label><select id="iedit">${opt([['acq', lt('l\'acquisition (★, ▲)', 'the acquisition (★, ▲)')]].concat(st.task === 'val' ? [] : [['true', lt('le modèle vrai (pinceau)', 'the true model (brush)')]]).concat(START_OK[st.prob] ? [['start', lt('le modèle de départ (pinceau)', 'the starting model (brush)')]] : []), st.invEdit)}</select></div>` : ''}
        <div class="f"><label for="iacq">${T('Acquisition', 'Acquisition')}</label><select id="iacq">${opt([['preset', lt('préréglée', 'preset')], ['edit', lt(`placée ici, sur la carte (${st.acqEdit[st.prob] ? st.acqEdit[st.prob].shots.length + ' ★, ' + st.acqEdit[st.prob].recs.length + ' ▲' : '—'})`, `placed here, on the map (${st.acqEdit[st.prob] ? st.acqEdit[st.prob].shots.length + ' ★, ' + st.acqEdit[st.prob].recs.length + ' ▲' : '—'})`)], ['mine', lt(`la mienne (★ = tirs successifs, ▲ = récepteurs : ${st.user ? st.user.srcs.length + ' ★, ' + st.user.recs.length + ' ▲' : '—'})`, `mine (★ = successive shots, ▲ = receivers: ${st.user ? st.user.srcs.length + ' ★, ' + st.user.recs.length + ' ▲' : '—'})`)]], st.invAcq)}</select></div>` : ''}
      ${INVPAINT() ? invPaintCtl() : ''}${st.prob !== 'insar' && !INVPAINT() ? `<div class="f"><label>${T('Clic sur la carte : acquisition', 'Click on the map: acquisition')}</label><div class="mode">${[['src', lt(st.prob === 'methane' ? '★ (sans objet)' : '+ tir ★', st.prob === 'methane' ? '★ (n/a)' : '+ shot ★')], ['rec', lt(st.prob === 'sar' ? '▲ (sans objet)' : '+ récepteur ▲', st.prob === 'sar' ? '▲ (n/a)' : '+ receiver ▲')], ['line', lt('ligne de ▲', 'line of ▲')], ['del', lt('retirer', 'remove')]].map(([k, l]) => `<button data-m="${k}" aria-pressed="${st.mode === k}">${l}</button>`).join('')}<button id="aclr">${T('tout effacer', 'clear all')}</button><button id="areset">${T('préréglée', 'preset')}</button></div></div>
        ${st.mode === 'line' ? `<div class="f"><label for="lst">${T('Deux clics : début et fin ; pas', 'Two clicks: start and end; spacing')} = <b id="lstv">${st.lineStep}</b></label><input id="lst" type="range" min="1" max="12" step="1" value="${st.lineStep}"></div>` : ''}
        <p class="hint">${T(st.prob === 'sar' ? 'SAR : chaque ★ est une position de l\'antenne (émet et reçoit).' : st.prob === 'methane' ? 'Méthane : la source est l\'inconnue ; placez les capteurs ▲.' : '★ = tirs successifs, ▲ = récepteurs communs à tous les tirs. Plus de tirs et de récepteurs = plus de données… et plus de calcul.', st.prob === 'sar' ? 'SAR: each ★ is an antenna position (emits and receives).' : st.prob === 'methane' ? 'Methane: the source is the unknown; place the ▲ sensors.' : '★ = successive shots, ▲ = receivers shared by all shots. More shots and receivers = more data… and more computing.')}</p>` : ''}
      ${st.prob !== 'insar' ? physCtl(true) : ''}
      <div class="f"><label class="ck"><input type="checkbox" id="hid" ${st.hidden ? 'checked' : ''}> ${T('Cacher le modèle vrai (décochez pour révéler)', 'Hide the true model (untick to reveal)')}</label></div>
      ${st.task === 'val' ? `<div class="f"><label for="ck">${T('Taille des cases', 'Square size')} = <b id="ckv">${st.checker}</b></label><input id="ck" type="range" min="4" max="24" step="1" value="${st.checker}"></div>` : ''}
      <p class="hint">${T(...(st.task === 'val' ? ['Même acquisition, même inversion, mais un modèle vrai en damier : ce qui est retrouvé est résolu.', 'Same acquisition, same inversion, but a checkerboard true model: what is recovered is resolved.']
        : ['Données synthétiques calculées avec le modèle vrai, puis inversion depuis le modèle de départ. Chaque itération : une simulation directe et une adjointe par tir.', 'Synthetic data computed with the true model, then inversion from the starting model. Each iteration: one forward and one adjoint simulation per shot.']))}</p>
      <div class="row2"><button class="btn" id="go">${T('Lancer l\'inversion', 'Run the inversion')}</button></div>`;
    }
    $('#ctl').innerHTML = `<button class="foldbtn" id="ctlfold" aria-expanded="true"></button>` + h; renderGuide(); ctlFold(); if (st.task === 'opt') bindOptCtl(); if (st.task === 'mars') window.LabMars.bind(); if (st.task === 'selfie') window.LabSelfie.bind(); if (st.task === 'bayes') window.LabBayes.bind(); if (st.task === 'tomo') window.LabTomo.bind(); for (const c of document.querySelectorAll('#view canvas')) c.style.touchAction = PAINTING() ? 'none' : ''; if (st.busy && $('#go')) $('#go').disabled = true;
    const on = (id, ev, fn) => { const el = $('#' + id); if (el) el[ev] = fn; };
    on('pde', 'onchange', e => { st.pde = e.target.value; st.form = 'div'; if (st.units === 'SI') st.h = H_SI[st.pde]; st.dtUser = 0; st.f0User = 0; st.tmaxUser = 0; buildModel(); renderCtl(); showModel(); });
    on('form', 'onchange', e => { st.form = e.target.value; });
    on('scheme', 'onchange', e => { st.scheme = e.target.value; });
    on('om', 'oninput', e => { st.omega = +e.target.value; $('#omv').textContent = st.omega; });
    on('nx', 'onchange', e => { const v = Math.max(30, Math.min(160, +e.target.value)); if (v === st.nx && G && G.nx === v) return; st.nx = v; buildModel(); clampPts(); showModel(); });
    on('nz', 'onchange', e => { const v = Math.max(20, Math.min(100, +e.target.value)); if (v === st.nz && G && G.nz === v) return; st.nz = v; buildModel(); clampPts(); showModel(); });
    on('shape', 'onchange', e => { st.shape = e.target.value; buildModel(); renderCtl(); showModel(); });
    on('vw', 'onchange', e => { st.view = e.target.value; showModel(); });
    on('pv', 'oninput', e => { st.paintVal = +e.target.value; $('#pvv').textContent = st.paintVal; const u = $('#pvu'); if (u) u.textContent = fmt(st.paintVal * (BASE[st.pde][(st.task === 'inv' || st.task === 'val') ? PAINTV[st.prob] || st.view : st.view] || 1)); if (st.mode === 'erase') { st.mode = 'paint'; renderCtl(); } });
    for (const b of document.querySelectorAll('[data-pen]')) b.onclick = () => { st.pen = +b.dataset.pen; renderCtl(); };
    for (const b of document.querySelectorAll('[data-pf]')) b.onclick = () => { st.paintVal = +b.dataset.pf; st.mode = 'paint'; renderCtl(); };
    on('prob', 'onchange', e => { st.prob = e.target.value; st.last = null; renderCtl(); });
    on('it', 'oninput', e => { st.iters = +e.target.value; $('#itv').textContent = st.iters; });
    on('nz2', 'oninput', e => { st.noise = +e.target.value; $('#nzv').textContent = Math.round(st.noise * 100) + ' %'; });
    on('ck', 'oninput', e => { st.checker = +e.target.value; $('#ckv').textContent = st.checker; });
    on('idat', 'onchange', e => { st.insarData = e.target.value; });
    on('reset', 'onclick', () => { buildModel(); showModel(); });
    bindPhys(on);
    on('fsum', 'onchange', e => { st.fsum = e.target.checked; renderCtl(); });
    on('kmode', 'onchange', e => { st.kerMode = e.target.value; renderCtl(); });
    on('krec', 'onchange', e => { st.kerRec = +e.target.value; });
    on('wauto', 'onclick', () => { st.winAuto = true; renderCtl(); });
    on('w1s', 'oninput', e => { st.winAuto = false; st.win[0] = Math.min(+e.target.value / 100, st.win[1] - 0.03); $('#w1v').textContent = Math.round(100 * st.win[0]); });
    on('w2s', 'oninput', e => { st.winAuto = false; st.win[1] = Math.max(+e.target.value / 100, st.win[0] + 0.03); $('#w2v').textContent = Math.round(100 * st.win[1]); });
    on('nfr', 'oninput', e => { st.nFrames = +e.target.value; $('#nfrv').textContent = st.nFrames; });
    on('w0', 'oninput', e => { st.wmin = +e.target.value; $('#w0v').textContent = st.wmin; });
    on('w1', 'oninput', e => { st.wmax = +e.target.value; $('#w1v').textContent = st.wmax; });
    on('nw', 'oninput', e => { st.nw = +e.target.value; $('#nwv').textContent = st.nw; });
    on('fdisc', 'onchange', e => { st.fdisc = e.target.checked; });
    on('img', 'onchange', e => { const f = e.target.files[0]; if (!f) return; const im = new Image(); im.onload = () => { st.img = im; buildModel(); showModel(); }; im.src = URL.createObjectURL(f); });
    on('word', 'onchange', e => { st.word = e.target.value; buildModel(); showModel(); });
    on('reroll', 'onclick', () => { st.seed++; buildModel(); showModel(); });
    on('flo', 'onchange', e => { st.fLo = +e.target.value; $('#flov').textContent = st.fLo; buildModel(); showModel(); });
    on('fhi', 'onchange', e => { st.fHi = +e.target.value; $('#fhiv').textContent = st.fHi; buildModel(); showModel(); });
    on('inv', 'onchange', e => { st.invert = e.target.checked; buildModel(); showModel(); });
    on('hid', 'onchange', e => { st.hidden = e.target.checked; redrawAll(); renderDownloads(); });
    on('lst', 'oninput', e => { st.lineStep = +e.target.value; $('#lstv').textContent = st.lineStep; });
    on('clrall', 'onclick', () => { st.srcs = []; st.recs = []; st.lineStart = null; st.last = null; snapUser(); showModel(); });
    on('imod', 'onchange', e => { st.invModel = e.target.value; invPreview(); });
    on('iacq', 'onchange', e => { st.invAcq = e.target.value; invPreview(); });
    on('istart', 'onchange', e => { st.invStart = e.target.value; st.last = null; invPreview(); });
    on('iedit', 'onchange', e => { st.invEdit = e.target.value; st.mode = st.invEdit === 'acq' ? 'src' : 'paint'; st.lineStart = null; st.last = null; renderCtl(); });
    on('pclr', 'onclick', () => { const IP = st.invPaint[st.prob]; if (IP) delete IP[st.invEdit]; if (st.invEdit === 'true') st.invModel = 'preset'; else st.invStart = 'homog'; st.last = null; renderCtl(); });
    on('aclr', 'onclick', () => { st.acqEdit[st.prob] = { shots: [], recs: [] }; st.invAcq = 'edit'; renderCtl(); });
    on('areset', 'onclick', () => { delete st.acqEdit[st.prob]; st.invAcq = 'preset'; renderCtl(); });
    for (const b of document.querySelectorAll('[data-m]')) b.onclick = () => { st.mode = b.dataset.m; st.lineStart = null; renderCtl(); if (st.task !== 'inv' && st.task !== 'val' && !st.last) showModel(); };
    on('go', 'onclick', async () => {
      if (st.busy) return; st.busy = true; const btn = $('#go'); btn.disabled = true;
      if (!st.srcs.length) st.srcs = [[Math.round(G.nx * 0.2), Math.round(G.nz * 0.2)]];
      if (!st.recs.length && st.task !== 'sim') st.recs = [[Math.round(G.nx * 0.8), Math.round(G.nz * 0.2)]];
      try { if (st.task === 'sim') await taskSim(); if (st.task === 'rec') await taskRec(); if (st.task === 'ker') await taskKer();
        if (st.task === 'inv') await taskInv(false); if (st.task === 'val') await taskInv(true); if (st.task === 'opt') await taskOpt(); }
      catch (err) { setStatus('Erreur / error: ' + err.message); console.error(err); }
      finally { st.busy = false; const b2 = $('#go'); if (b2) b2.disabled = false; }
    });
    if ((st.task === 'inv' || st.task === 'val') && !st.busy && (!st.last || st.last.kind === 'invprev')) invPreview();
  }

  if (window.matchMedia && window.matchMedia('(max-width:820px)').matches) $('#guide').removeAttribute('open');   // phone: the lab sheet starts folded
  applyStatic(); buildModel(); renderCtl(); showModel();
}
