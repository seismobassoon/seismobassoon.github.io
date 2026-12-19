// flexOPT Terrain — user interface. Everything runs in the browser: the raw files never leave the computer.
(function () {
  'use strict';
  const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
  // 10 languages, codes as on seismobassoon.github.io; FR/EN written in the code, the others from i18n.js (fallback: English)
  const LANGS = [['fr', 'Français'], ['en', 'English'], ['de', 'Deutsch'], ['es', 'Español'], ['it', 'Italiano'], ['pt', 'Português'], ['no', 'Norsk'], ['ru', 'Русский'], ['cn', '中文'], ['jp', '日本語']];
  const fromNav = { zh: 'cn', ja: 'jp', nb: 'no', nn: 'no' };
  const navL = (navigator.language || 'fr').slice(0, 2).toLowerCase();
  let LANG = LANGS.some(l => l[0] === navL) ? navL : (fromNav[navL] || 'en');
  try { LANG = localStorage.getItem('terrain.lang') || LANG; } catch (e) {}
  try { const q = new URLSearchParams(location.search).get('lang'); if (q && LANGS.some(l => l[0] === q)) LANG = q; } catch (e) {}
  const I18N = self.TI18N || { keys: [] }, I18X = new Map(I18N.keys.map((k, i) => [k, i]));
  const T = (fr, en) => { if (LANG === 'fr') return fr; if (LANG === 'en' || !I18N[LANG]) return en; const i = I18X.get(en); return i === undefined ? en : (I18N[LANG][i] || en); };
  const fmt = (v, d = 3) => (v === null || v === undefined || !isFinite(v)) ? '—' : Math.abs(v) >= 1e4 || (Math.abs(v) < 1e-3 && v !== 0) ? v.toExponential(2) : (+v.toPrecision(d)).toString();
  const esc = (s) => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  // ------------------------------------------------------------------ state
  const st = {
    tab: 'site', files: new Map(),   // name -> ArrayBuffer (raw files, kept for the zip and for IndexedDB)
    proj: { name: 'Stage terrain', lines: [], manips: [], site: 'vigne' },
    map: { view: null, mode: 'pan', pending: null, sel: 0 },
    seis: { shots: [], cur: 0, proc: { f1: 10, f2: 300, agc: 0, scale: 1.5, clip: 1, tmax: 0.25, disp: 'wig' }, mode: 'pick', picks: {}, dead: {}, mutes: {}, guide: [], snap: true, win: 6,
      tomo: { dx: 2, depth: 20, vtop: 300, vbot: 1500, lam: 20, zw: 0.3, sigma: 3, iters: 8, prior: null, pen: 2, pval: 1500, pconf: 1, paint: false, result: null, hist: [], rays: false, busy: false } },
    fwi: { kind: 'acoustic', h: 1, depth: 18, bands: '8-35, 8-55', iters: 4, every: 3, win: true, pre: 6, len: 40, to2D: true, f0: 30, tmax: 220, vpvs: 2, both: false, busy: false, msg: '', hist: [], res: null, shot: 0 },
    ert: { sets: [], cur: 0, mask: {}, inv: { lam: 20, zw: 0.5, err: 3, iters: 6, depth: 0 }, result: null, busy: false, prog: '' },
    gpr: { profs: [], cur: 0, proc: { dewow: 5, tzero: true, bgr: true, gain: 'agc', agcWin: 15, tpow: 1.5, f1: 0, f2: 0, clip: 3 }, v: 0.1, mode: 'look', pts: [], hyp: [] },
    dem: null,
  };

  // ------------------------------------------------------------------ colour maps
  const CM = {
    viridis: [[68, 1, 84], [72, 40, 120], [62, 74, 137], [49, 104, 142], [38, 130, 142], [31, 158, 137], [53, 183, 121], [109, 205, 89], [180, 222, 44], [253, 231, 37]],
    plasma_r: [[240, 249, 33], [252, 206, 37], [252, 166, 54], [242, 132, 75], [225, 100, 98], [204, 71, 120], [177, 42, 144], [143, 13, 164], [106, 0, 168], [13, 8, 135]],
    rainbow: [[48, 18, 59], [70, 107, 227], [40, 187, 236], [50, 241, 152], [164, 252, 60], [237, 208, 58], [251, 128, 34], [210, 49, 5], [122, 4, 3]],
  };
  CM.gray = [[20, 20, 20], [250, 250, 250]]; CM.rdbu = [[33, 102, 172], [146, 197, 222], [247, 247, 247], [244, 165, 130], [178, 24, 43]];
  CM.cividis = [[0, 34, 78], [53, 66, 108], [102, 105, 112], [149, 143, 120], [201, 184, 108], [254, 232, 56]];
  const CM_NAMES = () => [['viridis', 'viridis'], ['plasma_r', 'plasma'], ['rainbow', 'turbo'], ['cividis', 'cividis'], ['rdbu', 'RdBu'], ['gray', T('gris', 'grey')]];
  // a palette name ending in '~' is the same palette reversed
  function cmap(name, t) { const rev = name.endsWith('~'), c = CM[rev ? name.slice(0, -1) : name] || CM.viridis; t = Math.min(1, Math.max(0, isFinite(t) ? t : 0)); if (rev) t = 1 - t; t *= (c.length - 1); const i = Math.min(c.length - 2, Math.floor(t)), a = t - i; return [0, 1, 2].map(k => c[i][k] * (1 - a) + c[i + 1][k] * a); }
  function legend(name, lo, hi, unit, log = false, id = null) { const c = document.createElement('canvas'); c.width = 160; c.height = 10; const g = c.getContext('2d');
    for (let i = 0; i < 160; i++) { const [r, gg, b] = cmap(name, i / 159); g.fillStyle = `rgb(${r},${gg},${b})`; g.fillRect(i, 0, 1, 10); }
    const inner = `${fmt(lo)} <img src="${c.toDataURL()}" width="160" height="10" alt=""> ${fmt(hi)} ${unit}${log ? ' (log)' : ''}`;
    if (!id) return `<span class="legend">${inner}</span>`;
    const a = (st.cbarAuto[id] = st.cbarAuto[id] || {}); a.unit = unit; a.log = log;
    return `<button class="legend cbe" data-cb="${id}" title="${T('changer l\'échelle de couleurs', 'change the colour scale')}">${inner} <span class="k">✎</span></button>`; }
  // colour scales the student can change afterwards: per figure, min / max (in the figure's units) and palette
  st.cbar = st.cbar || {}; st.cbarAuto = {};
  function CB(id, lo, hi, cm, log = false) { st.cbarAuto[id] = { lo: log ? 10 ** lo : lo, hi: log ? 10 ** hi : hi, cm }; const o = st.cbar[id], r = { lo, hi, cm };
    if (o) { const tr = (v) => (log ? Math.log10(v) : v); if (isFinite(o.lo) && (!log || o.lo > 0)) r.lo = tr(o.lo); if (isFinite(o.hi) && (!log || o.hi > 0)) r.hi = tr(o.hi); if (o.cm) r.cm = o.cm; }
    return r; }
  function cbEditor(btn) { const id = btn.dataset.cb, a = st.cbarAuto[id] || {}, o = st.cbar[id] || {}, cur = (o.cm || a.cm || 'viridis'), base = cur.replace('~', '');
    $$('.cbpop').forEach(x => x.remove()); const pop = document.createElement('div'); pop.className = 'cbpop';
    pop.innerHTML = `<div class="two"><div class="f"><label>min (${esc(a.unit || '')})</label><input id="cbmin" type="number" step="any" value="${isFinite(o.lo) ? o.lo : ''}" placeholder="${fmt(a.lo)}"></div><div class="f"><label>max (${esc(a.unit || '')})</label><input id="cbmax" type="number" step="any" value="${isFinite(o.hi) ? o.hi : ''}" placeholder="${fmt(a.hi)}"></div></div>
      <div class="f"><label>${T('palette', 'palette')}</label><select id="cbcm">${CM_NAMES().map(([k, l]) => `<option value="${k}" ${k === base ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
      <label class="row hint"><input type="checkbox" id="cbrev" ${cur.endsWith('~') ? 'checked' : ''}> ${T('inverser les couleurs', 'reverse the colours')}</label>
      <p class="hint">${T('Case vide = valeur automatique (min et max du modèle). Les valeurs hors échelle prennent la couleur du bout.', 'Empty box = automatic value (model min and max). Values out of range take the end colour.')}</p>
      <div class="row" style="gap:6px"><button class="btn" id="cbok">${T('appliquer', 'apply')}</button><button class="btn alt" id="cbauto">${T('automatique', 'automatic')}</button><button class="btn alt" id="cbx">✕</button></div>`;
    document.body.appendChild(pop); const r = btn.getBoundingClientRect(); pop.style.top = Math.min(window.innerHeight - pop.offsetHeight - 8, r.bottom + 6) + 'px'; pop.style.left = Math.max(8, Math.min(window.innerWidth - pop.offsetWidth - 8, r.left)) + 'px';
    const apply = (auto) => { if (auto) delete st.cbar[id]; else { const lo = $('#cbmin', pop).value, hi = $('#cbmax', pop).value; st.cbar[id] = { lo: lo === '' ? NaN : +lo, hi: hi === '' ? NaN : +hi, cm: $('#cbcm', pop).value + ($('#cbrev', pop).checked ? '~' : '') }; }
      pop.remove(); render(); };
    $('#cbok', pop).onclick = () => apply(false); $('#cbauto', pop).onclick = () => apply(true); $('#cbx', pop).onclick = () => pop.remove();
    pop.onkeydown = (e) => { if (e.key === 'Enter') apply(false); if (e.key === 'Escape') pop.remove(); }; }
  document.addEventListener('click', (e) => { const b = e.target.closest('[data-cb]'); if (b) { e.preventDefault(); cbEditor(b); } else if (!e.target.closest('.cbpop')) $$('.cbpop').forEach(x => x.remove()); });

  // ------------------------------------------------------------------ plotting frame
  // frame(canvas, {x:[a,b], y:[a,b], xl, yl, flipY}) -> {X(x), Y(y), ix(px), iy(py), g, L,R,Tp,B}
  function frame(cv, o) {
    // enlarged figure: its card fills the window (class set before measuring, so the width is right at once)
    const big = st.big && st.big === cv.id; if (big) { const c = cv.closest('.card'); if (c && !c.classList.contains('big')) { c.classList.add('big'); document.body.classList.add('hasbig'); } }
    const dpr = window.devicePixelRatio || 1, W = cv.clientWidth || 800;
    let H = o.h || Math.round(W * (o.aspect || 0.5)); if (!o.h && W > 700) H = Math.max(H, Math.min(340, Math.round(W * 0.3)));   // on a computer, flat figures get some height
    if (big) H = Math.max(200, window.innerHeight - 120);
    cv.style.height = H + 'px'; cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
    const g = cv.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H);
    const L = o.L || 56, R = 12, Tp = 10, B = 38, [x0, x1] = o.x, [y0, y1] = o.y;
    const X = (x) => L + (x - x0) / (x1 - x0) * (W - L - R), Y = o.flipY ? (y) => Tp + (y - y0) / (y1 - y0) * (H - Tp - B) : (y) => H - B - (y - y0) / (y1 - y0) * (H - Tp - B);
    const ix = (px) => x0 + (px - L) / (W - L - R) * (x1 - x0), iy = o.flipY ? (py) => y0 + (py - Tp) / (H - Tp - B) * (y1 - y0) : (py) => y0 + (H - B - py) / (H - Tp - B) * (y1 - y0);
    const ink = getComputedStyle(document.body).color, line = getComputedStyle(document.documentElement).getPropertyValue('--line') || '#ccc';
    const axes = () => { g.strokeStyle = ink; g.lineWidth = 1; g.strokeRect(L, Tp, W - L - R, H - Tp - B); g.fillStyle = ink; g.font = '12px system-ui';
      const ticks = (a, b, n) => { const s = Math.pow(10, Math.floor(Math.log10(Math.abs(b - a) / n))), m = [1, 2, 5, 10].find(k => Math.abs(b - a) / (k * s) <= n) * s, out = [];
        for (let v = Math.ceil(Math.min(a, b) / m) * m; v <= Math.max(a, b) + 1e-9; v += m) out.push(+v.toPrecision(10)); return out; };
      g.textAlign = 'center'; g.textBaseline = 'top'; for (const v of ticks(x0, x1, Math.max(3, (W - L - R) / 70))) { const p = X(v); g.fillText(String(v), p, H - B + 4); g.beginPath(); g.moveTo(p, H - B); g.lineTo(p, H - B + 3); g.stroke(); }
      g.textAlign = 'right'; g.textBaseline = 'middle'; for (const v of ticks(y0, y1, Math.max(3, (H - Tp - B) / 40))) { const p = Y(v); g.fillText(String(v), L - 5, p); g.beginPath(); g.moveTo(L - 3, p); g.lineTo(L, p); g.stroke(); }
      g.textAlign = 'center'; g.textBaseline = 'bottom'; if (o.xl) g.fillText(o.xl, L + (W - L - R) / 2, H - 2);
      if (o.yl) { g.save(); g.translate(13, Tp + (H - Tp - B) / 2); g.rotate(-Math.PI / 2); g.textBaseline = 'middle'; g.fillText(o.yl, 0, 0); g.restore(); } };
    const clip = () => { g.save(); g.beginPath(); g.rect(L, Tp, W - L - R, H - Tp - B); g.clip(); };
    return { g, X, Y, ix, iy, W, H, L, R, Tp, B, axes, clip, ink, line };
  }
  // draw a nodal / cellular field as an image under a frame
  function drawGrid(F, vals, nx, nz, xEdges, zEdges, colour) {
    const { g, X, Y } = F;
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const v = vals[i + j * nx]; if (v === null || !isFinite(v)) continue;
      const [r, gg, b, a] = colour(v, i, j); g.fillStyle = `rgba(${r | 0},${gg | 0},${b | 0},${a ?? 1})`;
      const x0 = X(xEdges[i]), x1 = X(xEdges[i + 1]), y0 = Y(zEdges[j]), y1 = Y(zEdges[j + 1]); g.fillRect(Math.min(x0, x1), Math.min(y0, y1), Math.abs(x1 - x0) + 0.6, Math.abs(y1 - y0) + 0.6); }
  }
  // downloads: inside claude.ai the page must ask the platform (allowed extensions only); elsewhere (site, local) a plain <a download>
  let DL = null; const dlReady = (window.claude && window.claude.use) ? window.claude.use('downloads').then(d => { DL = d; }).catch(() => {}) : Promise.resolve();
  const OK_EXT = /\.(gif|png|jpe?g|webp|txt|json|md|csv|html|svg|pdf|zip)$/i;
  async function download(name, data, type = 'application/octet-stream') {
    let blob = data instanceof Blob ? data : new Blob([data], { type });
    if (window.claude && window.claude.use) { await dlReady;
      if (DL) { if (!OK_EXT.test(name)) { if (/^text|json|csv/.test(type)) name += '.txt'; else { blob = zipStore([[name, new Uint8Array(await blob.arrayBuffer())]]); name += '.zip'; } }
        try { await DL.save({ filename: name, data: blob }); } catch (e) { if (e && e.code !== 'declined') note((e && e.message) || 'download failed'); } return; } }
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  }
  const pngBtn = (id, name) => `<span class="row"><button class="btn alt" data-big="${id}" title="${T('agrandir / réduire', 'enlarge / shrink')}">${st.big === id ? '✕' : '⤢'}</button><button class="btn alt" data-png="${id}" data-name="${name}">PNG</button></span>`;
  function toggleBig(id) { st.big = st.big === id ? null : id; if (!st.big) { document.body.classList.remove('hasbig'); for (const c of $$('.card.big')) c.classList.remove('big'); } render(); if (st.big) { const c = $('#' + st.big); if (c) c.closest('.card').scrollTop = 0; } }
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && st.big) toggleBig(st.big); });
  window.addEventListener('resize', () => { clearTimeout(window.__rz); window.__rz = setTimeout(() => { if (!document.querySelector('input:focus,textarea:focus,select:focus')) render(); }, 250); });
  function bindPng() { for (const b of $$('[data-big]')) b.onclick = () => toggleBig(b.dataset.big); for (const b of $$('[data-png]')) b.onclick = () => { const c = $('#' + b.dataset.png); if (!c) return; try { c.toBlob(bl => download(`${b.dataset.name}.png`, bl), 'image/png'); } catch (e) { status(T('Image bloquée par le fond en ligne : choisissez le fond « LiDAR » pour l\'export.', 'Image blocked by the online background: choose the « LiDAR » background to export.'), true); } }; }

  // ------------------------------------------------------------------ files: drop zone, sniffing, loading
  const isSEG2 = (buf) => { const v = new DataView(buf); return buf.byteLength > 32 && (v.getUint16(0, true) === 0x3a55 || v.getUint16(0, false) === 0x3a55); };
  async function addFiles(list) {
    const arr = [...list], byBase = new Map(); let n = 0;
    for (const f of arr) { const name = f.webkitRelativePath || f.name; const buf = await f.arrayBuffer(); st.files.set(name, buf); byBase.set(name.replace(/\.[^.]+$/, ''), (byBase.get(name.replace(/\.[^.]+$/, '')) || []).concat([[name, buf]])); }
    for (const [name, buf] of [...st.files].filter(([k]) => arr.some(f => (f.webkitRelativePath || f.name) === k))) n += ingest(name, buf) ? 1 : 0;
    // MALA pairs
    for (const [base, items] of byBase) { const rad = items.find(([k]) => /\.rad$/i.test(k)), rd = items.find(([k]) => /\.rd[37]$/i.test(k)); if (rad && rd) { addGPR(base, new TextDecoder().decode(rad[1]), rd[1], /rd7$/i.test(rd[0]) ? 'rd7' : 'rd3'); n++; } }
    st.seis.shots.sort((a, b) => fileNum(a.name) - fileNum(b.name));
    status(`${n} ${T('fichier(s) reconnu(s)', 'file(s) recognised')}`); autoManips(); saveLocal(); render();
  }
  const fileNum = (s) => { const m = s.match(/(\d+)\.\w+$/); return m ? +m[1] : 0; };
  function ingest(name, buf) {
    try {
      if (/\.(dat|sg2|seg2)$/i.test(name) && isSEG2(buf)) { const s = TIO.parseSEG2(buf); if (st.seis.shots.some(x => x.name === name)) return true;
        st.seis.shots.push({ name, ...s, sx: s.srcX, folder: name.split('/').slice(-2, -1)[0] || '' }); return true; }
      if (/\.(dat|txt|csv)$/i.test(name)) { const txt = new TextDecoder('latin1').decode(buf); const e = TIO.parseERT(txt); if (!st.ert.sets.some(x => x.file === name)) st.ert.sets.push({ file: name, ...e }); return true; }
      if (/\.vs$/i.test(name)) { importPicks(TIO.parseVS(new TextDecoder().decode(buf))); return true; }
      if (/\.json$/i.test(name)) { const j = JSON.parse(new TextDecoder().decode(buf)); if (j.kind === 'carnet') mergeNotebook(j); else loadProject(j); return true; }
    } catch (e) { console.warn(name, e); status(`${name}: ${e.message}`, true); }
    return false;
  }
  function addGPR(base, radText, buf, ext) { if (st.gpr.profs.some(p => p.name === base)) return; const g = TIO.parseMALA(radText, buf, ext);
    const fromName = (base.match(/mala(\d+)/i) || [])[1]; const mhz = fromName ? +fromName : g.freqMHz;
    st.gpr.profs.push({ name: base, ...g, freqMHz: mhz, dxUser: g.dx || 0.05, az: +((base.match(/azimut(\d+)/i) || [])[1] ?? NaN) }); }
  function importPicks(shots) {   // .vs picks -> st.seis.picks keyed by source position (matched to loaded shots later)
    st.seis.vsPicks = shots; applyVSPicks(); }
  function applyVSPicks() { const vs = st.seis.vsPicks; if (!vs) return;
    st.seis.shots.forEach((s, k) => { const m = vs.find(v => Math.abs(v.sx - s.sx) < 0.01); if (!m) return; const p = getPicks(k);
      s.recX.forEach((x, i) => { const j = m.rx.findIndex(r => Math.abs(r - x) < 0.01); if (j >= 0 && m.t[j] > 0) p[i] = m.t[j] / 1000; }); }); }
  // public link (Dropbox, shared_for_website) to the zip of the 2026 raw data; the page can also take ?data=<link>
  const DATA_ZIP = 'https://www.dropbox.com/scl/fi/blutcsxcozi1h16asyuwy/stage_terrain_2026_donnees.zip?rlkey=oeftnpnandk2541pjr1rd3sqs&dl=1';
  async function loadDemo() {
    status(T('Téléchargement des données du stage 2026…', 'Downloading the 2026 field-camp data…'));
    try { let files = [];
      const man = new URLSearchParams(location.search).get('data') ? null : await fetch('data/stage2026_manifest.json').then(r => (r.ok ? r.json() : null)).catch(() => null);
      if (man) for (const p of man) { const r = await fetch('data/stage2026/' + p); if (!r.ok) throw new Error(p); const b = await r.blob(); files.push(Object.assign(new File([b], p.split('/').pop()), { _rel: 'stage2026/' + p })); }
      else { // on the website: one zip kept in Dropbox (shared_for_website), read here without unpacking anything on disk
        const url = new URLSearchParams(location.search).get('data') || DATA_ZIP; if (!url) throw new Error(T('pas de lien vers les données', 'no link to the data'));
        const direct = url.replace('://www.dropbox.com/', '://dl.dropboxusercontent.com/').replace(/[?&]dl=[01]/, '').replace(/[?&]st=[^&]*/, '');
        const r = await fetch(direct); if (!r.ok) throw new Error('HTTP ' + r.status);
        status(T('Lecture de l\'archive…', 'Reading the archive…'));
        for (const [name, data] of await readZip(await r.arrayBuffer())) files.push(Object.assign(new File([data], name.split('/').pop()), { _rel: 'stage2026/' + name.replace(/^[^/]*donnees_acquises_crues\//, '') })); }
      for (const f of files) Object.defineProperty(f, 'webkitRelativePath', { value: f._rel });
      await addFiles(files);
    } catch (e) { status(T('Données d\'exemple introuvables ici : déposez vos fichiers.', 'Example data not available here: drop your files.') + ' (' + e.message + ')', true);
      // if the browser could not read the archive directly, it can still be downloaded and dropped on the page
      const sEl = $('#status'), url = new URLSearchParams(location.search).get('data') || DATA_ZIP;
      if (sEl && url) sEl.innerHTML = `${T('Lecture directe impossible ici. Téléchargez', 'Direct reading not possible here. Download')} <a href="${esc(url.replace(/dl=0/, 'dl=1'))}" target="_blank" rel="noopener">stage_terrain_2026_donnees.zip</a> ${T('puis déposez le fichier sur cette page (sans le décompresser).', 'then drop the file on this page (no need to unzip it).')}`; }
  }
  const note = (m) => { status(m); };
  function status(msg, bad = false) { const s = $('#status'); if (s) { s.textContent = msg; s.className = 'status ' + (bad ? 'warn' : 'ok'); } }
  const dropHTML = () => `<div class="drop" id="drop">${T('Déposez ici vos fichiers ou un dossier entier (SEG-2 .dat, ERT .dat, radar .rd3 + .rad, pointés .vs, projet .json) — ou', 'Drop your files or a whole folder here (SEG-2 .dat, ERT .dat, radar .rd3 + .rad, picks .vs, project .json) — or')}
    <div class="row" style="justify-content:center;margin-top:6px"><label class="btn alt">${T('fichiers…', 'files…')}<input type="file" id="fin" multiple hidden></label><label class="btn alt">${T('dossier…', 'folder…')}<input type="file" id="din" webkitdirectory multiple hidden></label>
    <button class="btn alt" id="demo">${T('données du stage 2026', '2026 field-camp data')}</button></div></div><div class="status" id="status"></div>`;
  function bindDrop() { const d = $('#drop'); if (!d) return;
    d.ondragover = (e) => { e.preventDefault(); d.classList.add('over'); }; d.ondragleave = () => d.classList.remove('over');
    d.ondrop = async (e) => { e.preventDefault(); d.classList.remove('over'); const items = [...e.dataTransfer.items].map(i => i.webkitGetAsEntry && i.webkitGetAsEntry()).filter(Boolean);
      if (items.some(i => i.isDirectory)) { const files = []; const walk = (ent, path) => new Promise(res => { if (ent.isFile) ent.file(f => { Object.defineProperty(f, 'webkitRelativePath', { value: path + f.name }); files.push(f); res(); });
          else { const r = ent.createReader(); const all = []; const rd = () => r.readEntries(async es => { if (!es.length) { for (const c of all) await walk(c, path + ent.name + '/'); res(); } else { all.push(...es); rd(); } }); rd(); } });
        for (const it of items) await walk(it, ''); addFiles(files); } else addFiles(e.dataTransfer.files); };
    $('#fin').onchange = (e) => addFiles(e.target.files); $('#din').onchange = (e) => addFiles(e.target.files); $('#demo').onclick = loadDemo; }

  // ------------------------------------------------------------------ tabs
  const TABS = [['site', 'Site et manips', 'Site and surveys'], ['seis', 'Sismique', 'Seismic'], ['ert', 'Résistivité (ERT)', 'Resistivity (ERT)'], ['gpr', 'Radar (GPR)', 'Radar (GPR)'], ['water', 'Prélèvements d\'eau', 'Water samples'], ['joint', 'Interprétation conjointe', 'Joint interpretation'], ['save', 'Sauvegarder', 'Save'], ['help', 'Mode d\'emploi', 'How to']];
  function render() {
    document.documentElement.lang = ({ cn: 'zh', jp: 'ja', no: 'nb' })[LANG] || LANG; $('#lang').value = LANG;
    $('#sub').textContent = T('Données brutes du stage de terrain : lire, contrôler, pointer, inverser — tout dans le navigateur', 'Raw field-camp data: read, check, pick, invert — all in the browser');
    const back = $('#back'); back.textContent = T('← Retour à la page de Nobuaki Fuji', '← Back to Nobuaki Fuji\'s page'); back.href = 'https://seismobassoon.github.io/' + (LANG === 'en' ? '' : LANG + '/') + 'education/';
    $('#foot').textContent = T('Stage de terrain de géophysique — IPGP · MuseSeLFiE (médiation, IUF)', 'Geophysics field camp — IPGP · MuseSeLFiE (outreach, IUF)');
    document.body.classList.remove('hasbig');
    $('#tabs').innerHTML = TABS.map(([k, fr, en]) => `<button data-tab="${k}" aria-selected="${st.tab === k}">${T(fr, en)}</button>`).join('') + `<button id="sidetog" class="sidetog" title="${T('masquer / afficher le panneau de gauche (figures plus grandes)', 'hide / show the left panel (bigger figures)')}">${document.body.classList.contains('noctl') ? '⇥ ' + T('panneau', 'panel') : '⇤ ' + T('figures en grand', 'big figures')}</button>`;
    for (const b of $$('#tabs button[data-tab]')) b.onclick = () => { st.tab = b.dataset.tab; st.big = null; render(); };
    $('#sidetog').onclick = () => { document.body.classList.toggle('noctl'); render(); };
    ({ site: renderSite, seis: renderSeis, ert: renderERT, gpr: renderGPR, water: renderWater, joint: renderJoint, save: renderSave, help: renderHelp })[st.tab]();
    bindPng();
  }
  // ---------------- folding long things (mainly for phones): every card (h4) and every section of the left panel (h3) can be folded,
  // and long tables show their first rows with a « show all » button. The state is remembered per tab and per heading.
  let FOLD = {}; try { FOLD = JSON.parse(localStorage.getItem('terrain.fold') || '{}'); } catch (e) {}
  const saveFold = () => { try { localStorage.setItem('terrain.fold', JSON.stringify(FOLD)); } catch (e) {} };
  const headText = (h) => { const c = h.cloneNode(true); c.querySelectorAll('button,select,input,label,.row,.k').forEach(x => x.remove()); return c.textContent.replace(/\s+/g, ' ').trim().slice(0, 60); };
  let folding = false;
  function enhanceFold() { if (folding) return; folding = true; try {
    // left panel: wrap what follows each h3 (direct child) into a foldable block
    // h2 blocks first (they hold the h3 sections), then h3 blocks inside them
    const ctl = $('#ctl'); if (ctl) for (const lev of ['H2', 'H3']) for (const h of [...ctl.querySelectorAll(lev === 'H2' ? ':scope > h2' : ':scope > h3, :scope > .foldbox > h3')].filter(x => !x.dataset.fold)) {
      const key = st.tab + '|s|' + headText(h), box = document.createElement('div'); box.className = 'foldbox';
      let n = h.nextSibling; while (n && !(n.nodeType === 1 && (n.tagName === 'H2' || (lev === 'H3' && n.tagName === 'H3')))) { const nx = n.nextSibling; box.appendChild(n); n = nx; }
      h.after(box); h.dataset.fold = key; h.classList.add('foldh'); h.insertAdjacentHTML('afterbegin', '<span class="fold-ic"></span>');
      const set = (c) => { h.classList.toggle('folded', c); box.hidden = c; }; set(!!FOLD[key]);
      h.onclick = (e) => { if (e.target.closest('button,input,select,a,label')) return; FOLD[key] = !FOLD[key]; if (!FOLD[key]) delete FOLD[key]; saveFold(); set(!!FOLD[key]); }; }
    // cards
    for (const c of $$('#view .card, #ctl .card')) { const h = [...c.children].find(x => x.tagName === 'H4'); if (!h || h.dataset.fold) continue;
      const key = st.tab + '|c|' + headText(h); h.dataset.fold = key; h.classList.add('foldh'); h.insertAdjacentHTML('afterbegin', '<span class="fold-ic"></span>');
      const set = (v) => { c.classList.toggle('folded', v); h.classList.toggle('folded', v); }; set(!!FOLD[key]);
      h.onclick = (e) => { if (e.target.closest('button,input,select,a,label')) return; const v = !FOLD[key]; if (v) FOLD[key] = 1; else delete FOLD[key]; saveFold(); set(v); if (!v) render(); }; }
    // long tables: first rows only, unless unfolded
    for (const t of $$('#ctl table.t, #view table.t')) { if (t.dataset.fold) continue; const rows = [...t.querySelectorAll('tr')].slice(1); const N = 8; if (rows.length <= N + 2) continue;
      const hd = t.closest('.card, .foldbox, #ctl'), hh = hd && (hd.querySelector('h4') || (hd.previousElementSibling && hd.previousElementSibling.tagName === 'H3' ? hd.previousElementSibling : null));
      const key = st.tab + '|t|' + (t.id || (t.parentElement && t.parentElement.id) || '') + '|' + (hh ? headText(hh) : ''); t.dataset.fold = key;
      const btn = document.createElement('button'); btn.className = 'btn alt foldmore'; (t.closest('.scroll') || t).after(btn);
      const set = (all) => { rows.forEach((r, i) => { r.hidden = !all && i >= N && !r.querySelector('input:focus'); }); btn.textContent = all ? T('▲ réduire', '▲ show less') : `▼ ${T('tout afficher', 'show all')} (${rows.length} ${T('lignes', 'rows')})`; };
      set(!!FOLD[key]); btn.onclick = () => { const v = !FOLD[key]; if (v) FOLD[key] = 1; else delete FOLD[key]; saveFold(); set(v); }; }
  } finally { folding = false; } }
  new MutationObserver(() => { if (!folding) queueMicrotask(enhanceFold); }).observe(document.querySelector('main'), { childList: true, subtree: true });
  // back to the top (long pages on a phone)
  const topBtn = document.createElement('button'); topBtn.className = 'totop'; topBtn.textContent = '↑'; topBtn.title = T('haut de page', 'top of the page'); topBtn.onclick = () => window.scrollTo({ top: 0, behavior: 'smooth' }); document.body.appendChild(topBtn);
  window.addEventListener('scroll', () => { topBtn.classList.toggle('on', window.scrollY > window.innerHeight * 1.2); }, { passive: true });
  $('#lang').onchange = (e) => { LANG = e.target.value; try { localStorage.setItem('terrain.lang', LANG); } catch (er) {} render(); };

  // ================================================================== SITE
  async function loadDEM() { if (st.dem) return st.dem; try { const meta = await (await fetch('data/dem_lidar_2m.json')).json();   // elevation in dm packed in a PNG: R = high byte, G = low byte
      const img = new Image(); img.src = 'data/dem_lidar_2m.png'; await img.decode(); const c = document.createElement('canvas'); c.width = meta.nx; c.height = meta.ny;
      const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0); const px = g.getImageData(0, 0, meta.nx, meta.ny).data;
      const z = new Float32Array(meta.nx * meta.ny); for (let i = 0; i < z.length; i++) z[i] = (px[4 * i] * 256 + px[4 * i + 1]) / 10; st.dem = { ...meta, z }; } catch (e) { st.dem = null; } return st.dem; }
  const demAt = (E, N) => { const d = st.dem; if (!d) return NaN; const i = (E - d.x0) / d.dx, j = (d.y0 - N) / d.dx; if (i < 0 || j < 0 || i > d.nx - 1 || j > d.ny - 1) return NaN;
    const a = Math.floor(i), b = Math.floor(j), u = i - a, v = j - b, k = a + b * d.nx, a1 = Math.min(a + 1, d.nx - 1) - a, b1 = (Math.min(b + 1, d.ny - 1) - b) * d.nx;
    return (1 - u) * (1 - v) * d.z[k] + u * (1 - v) * d.z[k + a1] + (1 - u) * v * d.z[k + b1] + u * v * d.z[k + a1 + b1]; };
  // understands what one copies from Google Maps (« 48.72497, 2.20471 », a URL with @lat,lon or !3dlat!4dlon,
  // « 48°43'29.9"N 2°12'16.9"E »), decimal comma « 48,72497 2,20471 », and Lambert-93 « 641500 6847500 ». Returns [E, N] or null.
  function parsePlace(txt) {
    let t = String(txt || '').trim().replace(/[\u2032\u2019]/g, "'").replace(/[\u2033\u201d]/g, '"'); if (!t) return null;
    let m = t.match(/!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/) || t.match(/@(-?\d+(?:\.\d+)?),\s*(-?\d+(?:\.\d+)?)/) || t.match(/[?&](?:q|query|ll|center|destination)=(-?\d+(?:\.\d+)?)(?:,|%2C)\s*(-?\d+(?:\.\d+)?)/i);
    if (m) return TIO.L93.fwd(+m[2], +m[1]);
    const dms = [...t.matchAll(/(\d+(?:[.,]\d+)?)\s*°\s*(?:(\d+(?:[.,]\d+)?)\s*'\s*)?(?:(\d+(?:[.,]\d+)?)\s*"\s*)?([NSEWO])?/gi)];
    if (dms.length >= 2) { const v = dms.slice(0, 2).map(d => { const n = (x) => +(x || '0').replace(',', '.'); let x = n(d[1]) + n(d[2]) / 60 + n(d[3]) / 3600; if (/^[SWO]$/i.test(d[4] || '')) x = -x; return { x, h: (d[4] || '').toUpperCase() }; });
      let [a, b] = v; if (a.h === 'E' || a.h === 'W' || a.h === 'O') [a, b] = [b, a]; return TIO.L93.fwd(b.x, a.x); }
    t = t.replace(/(\d),(\d)(?=\d*\s+[-\d])/g, '$1.$2').replace(/(\d),(\d+)\s*$/, '$1.$2');   // decimal commas « 48,725 2,204 »
    const nums = (t.match(/-?\d+(?:\.\d+)?/g) || []).map(Number); if (nums.length < 2) return null; const [p, q] = nums;
    if (Math.abs(p) > 1000 && Math.abs(q) > 1000) return p > q ? [q, p] : [p, q];   // Lambert-93 (E ~ 1e5-1.2e6, N ~ 6e6-7.2e6)
    if (Math.abs(p) < 20 && q > 40 && q <= 90) return TIO.L93.fwd(p, q);   // « lon, lat » (GPS exports, GeoJSON order) in France
    if (Math.abs(p) <= 90 && Math.abs(q) <= 180) return TIO.L93.fwd(q, p);   // lat, lon (Google order)
    return null;
  }
  const SENS = [['geo-v', 'géophones verticaux', 'vertical geophones'], ['geo-3c', 'géophones 3 composantes', '3-component geophones'], ['elec', 'électrodes', 'electrodes'], ['ant', 'antenne radar (en continu)', 'radar antenna (continuous)'], ['other', 'autre', 'other']];
  function fixLine(l) { if (!l.sensors) l.sensors = { kind: { seis: 'geo-v', ert: 'elec', gpr: 'ant' }[l.method] || 'other', n: l.method === 'ert' ? 64 : 24, dx: l.method === 'ert' ? 0.6 : 5, x0: 0 };
    if (!l.topo) l.topo = { mode: 'lidar', pts: [] }; if (!l.log) l.log = []; return l; }
  const lineByName = (n) => st.proj.lines.find(l => l.name === n);
  // elevation along a line, as a function of the distance d from its start: typed table (absolute or relative heights) or LiDAR
  function topoFn(l) { if (!l) return null; fixLine(l); const T0 = l.topo;
    if ((T0.mode === 'table' || T0.mode === 'rel') && T0.pts.length >= 2) { const P = T0.pts.slice().sort((a, b) => a[0] - b[0]);
      return (d) => { if (d <= P[0][0]) return P[0][1]; for (let i = 1; i < P.length; i++) if (d <= P[i][0]) return P[i - 1][1] + (P[i][1] - P[i - 1][1]) * (d - P[i - 1][0]) / (P[i][0] - P[i - 1][0]); return P.at(-1)[1]; }; }
    if (T0.mode === 'lidar') { const L = lineLen(l); const f = (d) => demAt(...lineAt(l, Math.min(L, Math.max(0, d))));
      if (st.dem && isFinite(f(0))) return f; const g = ignFn(l); if (g) return g; }
    return null; }
  const nowHMS = () => { const d = new Date(), z = (n) => String(n).padStart(2, '0'); return `${z(d.getHours())}:${z(d.getMinutes())}:${z(d.getSeconds())}`; };
  const today = () => { const d = new Date(), z = (n) => String(n).padStart(2, '0'); return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}`; };
  const nextName = (s) => { const m = String(s || '').match(/^(.*?)(\d+)(\D*)$/); return m ? m[1] + String(+m[2] + 1).padStart(m[2].length, '0') + m[3] : ''; };
  // phone GPS (works on the site, refused inside the claude.ai viewer)
  // ---------------- position picker « like a ride-hailing pick-up point »: the pin stays in the middle, the student moves the map under it.
  // GPS fixes are averaged for a few seconds (weighted by 1/accuracy²) and the circle shows their accuracy. Resolves [E, N, label] or null.
  function pickPosition({ title = '', init = null, gps = true, line = null } = {}) { return new Promise((resolve) => {
    const ov = document.createElement('div'); ov.className = 'pick';
    ov.innerHTML = `<div class="pickbox"><div class="pickhd"><b>${esc(title)}</b><button class="chip" data-x="no">✕</button></div>
      <div class="pickmap"><canvas></canvas><svg class="pin" width="30" height="42" viewBox="0 0 30 42"><path d="M15 41 C15 41 2 24 2 15 A13 13 0 1 1 28 15 C28 24 15 41 15 41Z" fill="#c2412d" stroke="#fff" stroke-width="2"/><circle cx="15" cy="15" r="5" fill="#fff"/></svg></div>
      <div class="pickinfo" id="pkinfo"></div>
      <div class="row" style="gap:6px;flex-wrap:wrap"><select id="pkbase"><option value="ortho">${T('photo aérienne IGN', 'IGN aerial photo')}</option><option value="lidar">LiDAR</option><option value="osm">OpenStreetMap</option></select>
        <button class="btn alt" data-x="zin">+</button><button class="btn alt" data-x="zout">−</button>${gps ? `<button class="btn alt" data-x="gps">${T('recentrer sur le GPS', 'back to GPS')}</button>` : ''}</div>
      <p class="hint">${T('Faites glisser la carte pour mettre la pointe de l\'épingle exactement sur le capteur (piquet, géophone, électrode…), puis validez. Le cercle montre la précision du GPS.', 'Drag the map to put the tip of the pin exactly on the sensor (stake, geophone, electrode…), then confirm. The circle shows the GPS accuracy.')}</p>
      <div class="row" style="justify-content:flex-end;gap:8px"><button class="btn alt" data-x="no">${T('annuler', 'cancel')}</button><button class="btn" data-x="ok">${T('valider cette position', 'use this position')}</button></div></div>`;
    document.body.appendChild(ov); const cv = $('canvas', ov), info = $('#pkinfo', ov), base0 = st.map.base === 'osm' ? 'osm' : (/claude\.ai|claudeusercontent|claude\.site/.test(location.hostname) || window.__noTiles || st.map.base === 'lidar') ? 'lidar' : 'ortho';
    $('#pkbase', ov).value = base0; let base = base0;
    const lv = line ? lineAnchors(line) : null;
    let cE = init ? init[0] : null, cN = init ? init[1] : null, mpp = 0.15, moved = false, fixes = [], gE = null, gN = null, gAcc = null, watch = null, tq = 0;
    if (cE === null && st.map.view) { cE = (st.map.view[0] + st.map.view[1]) / 2; cN = (st.map.view[2] + st.map.view[3]) / 2; }
    const draw = () => { const W = cv.clientWidth || 340, H = cv.clientHeight || 340, dpr = window.devicePixelRatio || 1; if (cv.width !== Math.round(W * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
      const g = cv.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.fillStyle = '#d9d2c5'; g.fillRect(0, 0, W, H);
      const X = (E) => W / 2 + (E - cE) / mpp, Y = (N) => H / 2 - (N - cN) / mpp, view = [cE - W / 2 * mpp, cE + W / 2 * mpp, cN - H / 2 * mpp, cN + H / 2 * mpp];
      const F = { g, X, Y, W, L: 0, R: 0 }; g.save();
      if (base !== 'lidar') drawTiles(F, base, () => { clearTimeout(tq); tq = setTimeout(draw, 100); }, view);
      const d = st.dem; if (base === 'lidar' && d && d.shade) { g.imageSmoothingEnabled = true; g.drawImage(d.shade, X(d.x0 - d.dx / 2), Y(d.y0 + d.dx / 2), d.nx * d.dx / mpp, d.ny * d.dx / mpp); }
      if (line) { const pts = lv ? lv.map(a => [a.e, a.n]) : [[line.e0, line.n0], [line.e1, line.n1]]; g.strokeStyle = '#ff5c8a'; g.lineWidth = 3; g.beginPath(); pts.forEach(([e, n], k) => g[k ? 'lineTo' : 'moveTo'](X(e), Y(n))); g.stroke();
        const S0 = line.sensors, sp = line.spos || {}; for (let k = 0; k < S0.n; k++) { const [e, n] = sp[k] || lineAt(line, sensD(line, k)); g.beginPath(); g.arc(X(e), Y(n), sp[k] ? 4 : 2.5, 0, 7); g.fillStyle = sp[k] ? '#fff' : '#ff5c8a'; g.fill(); } }
      if (gE !== null) { g.beginPath(); g.arc(X(gE), Y(gN), Math.max(3, gAcc / mpp), 0, 7); g.fillStyle = 'rgba(40,120,255,0.15)'; g.fill(); g.strokeStyle = 'rgba(40,120,255,0.8)'; g.lineWidth = 1.5; g.stroke();
        g.beginPath(); g.arc(X(gE), Y(gN), 5, 0, 7); g.fillStyle = '#2878ff'; g.fill(); g.strokeStyle = '#fff'; g.lineWidth = 2; g.stroke(); }
      // scale bar
      const nice = [0.5, 1, 2, 5, 10, 20, 50, 100, 200, 500].find(v => v / mpp > 60) || 500; g.fillStyle = '#fff'; g.strokeStyle = '#000'; g.lineWidth = 3; g.font = '12px system-ui'; g.strokeRect(10, H - 16, nice / mpp, 5); g.fillRect(10, H - 16, nice / mpp, 5); g.strokeText(nice + ' m', 10, H - 22); g.fillText(nice + ' m', 10, H - 22);
      g.restore(); text(); };
    const text = () => { const [lo, la] = TIO.L93.inv(cE, cN); let t = `<b>${la.toFixed(6)}, ${lo.toFixed(6)}</b> · E ${cE.toFixed(1)} N ${cN.toFixed(1)} (Lambert-93)`;
      const z = demAt(cE, cN); if (isFinite(z)) t += ` · z ${z.toFixed(1)} m`;
      if (gE !== null) t += `<br>GPS : ${fixes.length} ${T('mesure(s)', 'fix(es)')}, ± ${gAcc.toFixed(1)} m · ${T('épingle à', 'pin at')} ${Math.hypot(cE - gE, cN - gN).toFixed(1)} m ${T('du GPS', 'from GPS')}`;
      else if (gps) t += `<br>${watch === -1 ? T('GPS indisponible ici : placez l\'épingle à la main.', 'GPS unavailable here: place the pin by hand.') : T('recherche du GPS…', 'looking for GPS…')}`;
      if (line) { const L = Math.hypot(line.e1 - line.e0, line.n1 - line.n0) || 1, ux = (line.e1 - line.e0) / L, uy = (line.n1 - line.n0) / L, a = (cE - line.e0) * ux + (cN - line.n0) * uy, c = -(cE - line.e0) * uy + (cN - line.n0) * ux;
        t += `<br>${T('ligne', 'line')} ${esc(line.name)} : ${a.toFixed(1)} m ${T('depuis le début', 'from the start')}, ${Math.abs(c).toFixed(1)} m ${c > 0 ? T('à gauche', 'to the left') : T('à droite', 'to the right')}`; }
      info.innerHTML = t; };
    // GPS: average the fixes of the first seconds, weighted by 1 / accuracy²
    if (gps && navigator.geolocation) { try { watch = navigator.geolocation.watchPosition((p) => { const [E, N] = TIO.L93.fwd(p.coords.longitude, p.coords.latitude); fixes.push([E, N, Math.max(1, p.coords.accuracy)]); if (fixes.length > 30) fixes.shift();
        let sw = 0, se = 0, sn = 0; for (const [e, n, a] of fixes) { const w = 1 / (a * a); sw += w; se += w * e; sn += w * n; } gE = se / sw; gN = sn / sw; gAcc = Math.min(...fixes.map(f => f[2])) / Math.sqrt(Math.min(fixes.length, 5));
        if (!moved) { cE = gE; cN = gN; } draw(); }, () => { watch = -1; text(); }, { enableHighAccuracy: true, maximumAge: 0, timeout: 30000 }); } catch (e) { watch = -1; } }
    else if (gps) watch = -1;
    if (cE === null) { cE = 641500; cN = 6847500; }
    const close = (v) => { if (watch !== null && watch !== -1) navigator.geolocation.clearWatch(watch); ov.remove(); resolve(v); };
    ov.addEventListener('click', (e) => { const b = e.target.closest('[data-x]'); if (!b) { if (e.target === ov) close(null); return; } const x = b.dataset.x;
      if (x === 'no') close(null); else if (x === 'ok') close([cE, cN, gE !== null ? `GPS ±${gAcc.toFixed(1)} m${moved ? ' ' + T('corrigé', 'corrected') : ''}` : T('carte', 'map')]);
      else if (x === 'zin') { mpp /= 1.6; draw(); } else if (x === 'zout') { mpp *= 1.6; draw(); } else if (x === 'gps' && gE !== null) { cE = gE; cN = gN; moved = false; draw(); } });
    $('#pkbase', ov).onchange = (e) => { base = e.target.value; draw(); };
    const ptr = new Map(); let last = null;
    cv.onpointerdown = (e) => { cv.setPointerCapture(e.pointerId); ptr.set(e.pointerId, [e.clientX, e.clientY]); last = null; };
    cv.onpointermove = (e) => { if (!ptr.has(e.pointerId)) return; const old = ptr.get(e.pointerId); ptr.set(e.pointerId, [e.clientX, e.clientY]);
      if (ptr.size === 1) { cE -= (e.clientX - old[0]) * mpp; cN += (e.clientY - old[1]) * mpp; moved = true; draw(); }
      else if (ptr.size === 2) { const [a, b] = [...ptr.values()], dd = Math.hypot(a[0] - b[0], a[1] - b[1]); if (last) { mpp *= last / dd; mpp = Math.min(20, Math.max(0.02, mpp)); draw(); } last = dd; } };
    cv.onpointerup = cv.onpointercancel = (e) => { ptr.delete(e.pointerId); last = null; };
    cv.onwheel = (e) => { e.preventDefault(); mpp *= e.deltaY > 0 ? 1.2 : 1 / 1.2; mpp = Math.min(20, Math.max(0.02, mpp)); draw(); };
    requestAnimationFrame(draw); }); }
  function gpsHere() { return new Promise((res, rej) => { if (!navigator.geolocation) return rej(new Error('no GPS'));
    navigator.geolocation.getCurrentPosition(p => res({ lat: p.coords.latitude, lon: p.coords.longitude, acc: p.coords.accuracy, alt: p.coords.altitude }), e => rej(e), { enableHighAccuracy: true, timeout: 20000, maximumAge: 0 }); }); }
  const lineGeom = (l) => { const L = Math.hypot(l.e1 - l.e0, l.n1 - l.n0), az = (Math.atan2(l.e1 - l.e0, l.n1 - l.n0) * 180 / Math.PI + 360) % 360; return { L, az }; };
  // optional coordinates of each sensor, for a bent line: l.spos = { index: [E, N, source] }.
  // Distances along the line stay those of the tape (x0 + i dx); the coordinates only say where the line goes.
  const sensD = (l, i) => l.sensors.x0 + i * l.sensors.dx;
  function lineAnchors(l) { fixLine(l); const S0 = l.sensors, sp = l.spos || {}, idx = Object.keys(sp).map(Number).filter(i => i >= 0 && i < S0.n).sort((a, b) => a - b);
    if (!idx.length) return null; const A = idx.map(i => ({ d: sensD(l, i), e: sp[i][0], n: sp[i][1], i }));
    if (A[0].d > 0.01) A.unshift({ d: 0, e: l.e0, n: l.n0, i: -1 });
    const b = A.at(-1), rest = Math.hypot(l.e1 - b.e, l.n1 - b.n); if (rest > 0.01) A.push({ d: b.d + rest, e: l.e1, n: l.n1, i: -2 });
    return A.length >= 2 ? A : null; }
  function lineAt(l, d) { const A = lineAnchors(l);
    if (!A) { const L = Math.hypot(l.e1 - l.e0, l.n1 - l.n0) || 1, t = d / L; return [l.e0 + t * (l.e1 - l.e0), l.n0 + t * (l.n1 - l.n0)]; }
    let k = 1; while (k < A.length - 1 && d > A[k].d) k++; const a = A[k - 1], b = A[k], t = (d - a.d) / ((b.d - a.d) || 1); return [a.e + t * (b.e - a.e), a.n + t * (b.n - a.n)]; }
  const lineLen = (l) => { const A = lineAnchors(l); return A ? A.at(-1).d : Math.hypot(l.e1 - l.e0, l.n1 - l.n0); };
  // absolute elevation of a point at distance d (NaN when unknown)
  function zAt(l, d) { const tf = topoFn(l); if (!tf) return NaN; return tf(d) + (l.topo.mode === 'rel' ? (demAt(l.e0, l.n0) || 0) - tf(0) : 0); }
  const METH = [['seis', 'sismique', 'seismic'], ['ert', 'ERT', 'ERT'], ['gpr', 'radar', 'radar'], ['mag', 'magnétisme', 'magnetics'], ['other', 'autre', 'other']];
  function renderSite() {
    const P = st.proj;
    $('#ctl').innerHTML = `<h2>${T('Projet', 'Project')}</h2>
      <div class="f"><label>${T('Nom du projet / binôme', 'Project / team name')}</label><input id="pname" value="${esc(P.name)}"></div>
      ${dropHTML()}
      <h2>${T('Lignes de mesure', 'Survey lines')}</h2>
      <div class="mode"><button data-mm="pan" aria-pressed="${st.map.mode === 'pan'}">${T('déplacer / zoomer', 'pan / zoom')}</button><button data-mm="line" aria-pressed="${st.map.mode === 'line'}">${T('tracer une ligne (2 clics)', 'draw a line (2 clicks)')}</button><button data-mm="sensor" aria-pressed="${st.map.mode === 'sensor'}">${T('placer les capteurs (clic = capteur suivant)', 'place the sensors (click = next sensor)')}</button><button data-mm="point" aria-pressed="${st.map.mode === 'point'}">${T('point (forage, photo…)', 'point (borehole, photo…)')}</button></div>
      <p class="hint">${T('En mode « déplacer », faites glisser les carrés blancs (début, fin) de la ligne choisie pour changer sa direction, ou les ronds blancs (capteurs placés) pour les corriger.', 'In « pan » mode, drag the white squares (start, end) of the selected line to change its direction, or the white dots (placed sensors) to correct them.')}</p>
      <p class="hint">${T('Cliquez le début puis la fin de chaque ligne sur la carte LiDAR, ou entrez les coordonnées (Lambert-93 ou GPS) dans le tableau. La longueur et l\'azimut se calculent seuls.', 'Click the start then the end of each line on the LiDAR map, or type the coordinates (Lambert-93 or GPS) in the table. Length and azimuth are computed.')}</p>
      <div class="f"><label>${T('Aller à un point : collez depuis Google Maps (coordonnées ou lien), ou lat, lon, ou Lambert-93', 'Go to a point: paste from Google Maps (coordinates or link), or lat, lon, or Lambert-93')}</label><div class="row"><input id="gll" placeholder="48.72497, 2.20471" style="flex:1"><button class="btn alt" id="ggo">OK</button></div></div>
      <p class="hint">${T('Fond : LiDAR HD IGN (relief ombré, 2 m), dalle de 1 km × 1 km du site d\'exemple ; ailleurs, photo IGN ou plan OSM. Sans LiDAR IGN, la topo se mesure aussi au téléphone (voir « Topographie » d\'une ligne).', 'Background: IGN LiDAR HD (hillshade, 2 m), 1 km × 1 km tile of the example site; elsewhere, IGN photo or OSM map. Without IGN LiDAR, topography can also be measured with a phone (see a line\'s « Topography »).')}</p>
      <h2>${T('Sur le terrain (téléphone)', 'In the field (phone)')}</h2>
      <p class="hint">${T('Ouvrez cette page sur le téléphone : lignes, capteurs, topo et carnet (fichiers, positions, heures) restent dans le téléphone, même hors réseau une fois la page chargée. Au gîte, envoyez le carnet à l\'ordinateur.', 'Open this page on the phone: lines, sensors, topography and log (files, positions, times) stay in the phone, even offline once the page is loaded. Back at the house, send the log to the computer.')}</p>
      <div class="row"><button class="btn alt" id="gpsP">${T('point = ma position GPS', 'point = my GPS position')}</button></div>
      <div class="row"><button class="btn" id="nbOut">${T('exporter le carnet (.json)', 'export the log (.json)')}</button><button class="btn alt" id="nbCopy">${T('copier en texte', 'copy as text')}</button></div>
      <div class="row"><button class="btn alt" id="gpOut">${T('capteurs et tirs → flexOPT.jl (GeoPoints)', 'sensors and shots → flexOPT.jl (GeoPoints)')}</button></div>
      <details><summary>${T('coller un carnet reçu (texte)', 'paste a received log (text)')}</summary><textarea id="nbTxt" rows="4" style="width:100%" placeholder='{"app":"flexOPT Terrain",…}'></textarea><button class="btn alt" id="nbIn">${T('fusionner', 'merge')}</button></details>
      <p class="hint">${T('Un carnet reçu (fichier .json déposé ou texte collé) est fusionné : les lignes de même nom sont remplacées, les manips et entrées du carnet ajoutées.', 'A received log (dropped .json or pasted text) is merged: lines with the same name are replaced, surveys and log entries added.')}</p>`;
    $('#view').innerHTML = `<div class="card"><h4>${T('Carte du site (Lambert-93)', 'Site map (Lambert-93)')} <span class="row"><select id="mbase" aria-label="fond">${[['lidar', T('LiDAR + photo', 'LiDAR + photo')], ['ortho', T('photo aérienne IGN', 'IGN aerial photo')], ['osm', T('plan OpenStreetMap', 'OpenStreetMap')]].map(([k, t]) => `<option value="${k}" ${(st.map.base || 'lidar') === k ? 'selected' : ''}>${t}</option>`).join('')}</select><button class="btn alt" id="zin" aria-label="zoom +">+</button><button class="btn alt" id="zout" aria-label="zoom −">−</button><button class="btn alt" id="zall">${T('tout', 'all')}</button>${pngBtn('cmap', 'carte_site')}</span></h4><canvas id="cmap"></canvas><p class="hint" id="mcur">${T('Molette, pincer à deux doigts, double-clic ou boutons + / − pour zoomer ; glisser pour se déplacer.', 'Wheel, two-finger pinch, double-click or the + / − buttons to zoom; drag to pan.')}</p></div>
      <div class="card"><h4>${T('Lignes', 'Lines')} <span class="row"><button class="btn alt" id="addl">+ ${T('ligne', 'line')}</button></span></h4><div id="ltab"></div></div>
      <div class="card"><h4>${T('Journal des manips (configuration de chaque acquisition)', 'Survey log (configuration of each acquisition)')} <span class="row"><button class="btn alt" id="addm">+ ${T('manip', 'survey')}</button><button class="btn alt" id="csvm">CSV</button></span></h4><div id="mtab"></div>
        <p class="hint">${T('Une ligne par acquisition : méthode, ligne, date et heure, fichiers, position du premier capteur sur la ligne et espacement, remarques (météo, problèmes…). Les fichiers chargés remplissent la date et l\'heure automatiquement.', 'One row per acquisition: method, line, date and time, files, position of the first sensor on the line and spacing, notes (weather, problems…). Loaded files fill in date and time automatically.')}</p></div>
      <div class="card" id="lcard"></div>
      <div class="card"><h4>${T('Profil topographique de la ligne choisie', 'Topographic profile of the selected line')} ${pngBtn('cprof', 'profil_topo')}</h4><canvas id="cprof"></canvas><p class="hint" id="profmsg"></p></div>`;
    $('#pname').onchange = (e) => { P.name = e.target.value; saveLocal(); };
    $('#gpOut').onclick = geopointsZip;
    for (const b of $$('[data-mm]')) b.onclick = () => { st.map.mode = b.dataset.mm; st.map.pending = null; for (const o of $$('[data-mm]')) o.setAttribute('aria-pressed', o === b); drawMap(); };
    const zoom = (f) => { const v = st.map.view, cx = (v[0] + v[1]) / 2, cy = (v[2] + v[3]) / 2; st.map.view = [cx + (v[0] - cx) * f, cx + (v[1] - cx) * f, cy + (v[2] - cy) * f, cy + (v[3] - cy) * f]; drawMap(); };
    $('#mbase').onchange = (e) => { st.map.base = e.target.value; drawMap(); };
    $('#zin').onclick = () => zoom(0.6); $('#zout').onclick = () => zoom(1 / 0.6);
    $('#zall').onclick = () => { const P = st.proj, d = st.dem; if (P.lines.length) { const E = P.lines.flatMap(l => [l.e0, l.e1]), N = P.lines.flatMap(l => [l.n0, l.n1]); st.map.view = [Math.min(...E) - 60, Math.max(...E) + 60, Math.min(...N) - 60, Math.max(...N) + 60]; }
      else if (d) st.map.view = [d.x0, d.x0 + d.nx * d.dx, d.y0 - d.ny * d.dx, d.y0]; drawMap(); };
    $('#addl').onclick = () => { const v = st.map.view || [641300, 641700, 6847300, 6847700]; const c = [(v[0] + v[1]) / 2, (v[2] + v[3]) / 2]; P.lines.push({ name: 'L' + (P.lines.length + 1), method: 'seis', e0: c[0] - 50, n0: c[1], e1: c[0] + 50, n1: c[1], notes: '' }); st.map.sel = P.lines.length - 1; saveLocal(); renderSite(); };
    $('#addm').onclick = () => { P.manips.push({ name: 'M' + (P.manips.length + 1), method: 'seis', line: P.lines[0]?.name || '', date: '', time: '', files: '', x0: 0, dx: 5, notes: '' }); saveLocal(); renderSite(); };
    $('#csvm').onclick = () => { const k = ['name', 'method', 'line', 'date', 'time', 'files', 'x0', 'dx', 'notes']; download('manips.csv', [k.join(';'), ...P.manips.map(m => k.map(q => String(m[q] ?? '').replace(/;/g, ',')).join(';'))].join('\n'), 'text/csv'); };
    const go = () => { const v = $('#gll').value, r = /goo\.gl|maps\.app/i.test(v) ? null : parsePlace(v);
      if (!r && /goo\.gl|maps\.app/i.test(v)) { status(T('Lien court Google (maps.app.goo.gl) : il ne contient pas les coordonnées et la page ne peut pas l\'ouvrir. Dans Google Maps, appui long sur le lieu → les coordonnées « 48.72…, 2.20… » s\'affichent en haut : copiez-les et collez-les ici. Sur ordinateur : clic droit sur le lieu → cliquer la première ligne (coordonnées), ou copier l\'adresse longue de la barre du navigateur.', 'Google short link (maps.app.goo.gl): it holds no coordinates and the page cannot open it. In Google Maps, long-press the place → the coordinates « 48.72…, 2.20… » show at the top: copy and paste them here. On a computer: right-click the place → click the first line (coordinates), or copy the long address from the browser bar.'), true); return; }
      if (!r) { status(T('Format non reconnu : collez « 48.72497, 2.20471 », un lien Google Maps, des degrés-minutes-secondes ou des coordonnées Lambert-93.', 'Format not recognised: paste « 48.72497, 2.20471 », a Google Maps link, degrees-minutes-seconds or Lambert-93 coordinates.'), true); return; }
      const [E, N] = r, [lo, la] = TIO.L93.inv(E, N); st.map.view = [E - 150, E + 150, N - 150, N + 150]; st.map.mark = [E, N]; drawMap(); status(`${la.toFixed(6)}, ${lo.toFixed(6)} · E ${E.toFixed(1)} N ${N.toFixed(1)}${isFinite(demAt(E, N)) ? '' : ' · ' + T('hors de la dalle LiDAR', 'outside the LiDAR tile')}`); };
    $('#gpsP').onclick = async () => { const r = await pickPosition({ title: T('Nouveau point', 'New point'), line: P.lines[st.map.sel] || null }); if (!r) return; const [E, N] = r; (P.points = P.points || []).push({ name: 'GPS' + ((P.points || []).length + 1), e: E, n: N, src: r[2], time: nowHMS() }); st.map.view = [E - 100, E + 100, N - 100, N + 100]; saveLocal(); drawMap(); };
    $('#nbOut').onclick = () => download(`${slug()}_carnet_${today()}.json`, JSON.stringify(notebookJSON(), null, 1), 'application/json');
    $('#nbCopy').onclick = async () => { try { await navigator.clipboard.writeText(JSON.stringify(notebookJSON())); status(T('Carnet copié : collez-le dans un mail ou un message à vous-même.', 'Log copied: paste it in an e-mail or message to yourself.')); } catch (e) { status(T('Copie refusée par le navigateur : utilisez l\'export .json.', 'Copy refused by the browser: use the .json export.'), true); } };
    $('#nbIn').onclick = () => { try { mergeNotebook(JSON.parse($('#nbTxt').value)); renderSite(); } catch (e) { status(e.message, true); } };
    $('#ggo').onclick = go; $('#gll').onkeydown = (e) => { if (e.key === 'Enter') go(); }; $('#gll').onpaste = () => setTimeout(go, 0);
    bindDrop(); lineTable(); manipTable(); lineCard(); loadDEM().then(() => { drawMap(); drawProfile(); });
  }
  function lineCard() { const el = $('#lcard'), P = st.proj, l = P.lines[st.map.sel]; if (!el) return;
    if (!l) { el.innerHTML = `<h4>${T('Ligne sélectionnée', 'Selected line')}</h4><p class="hint">${T('Choisissez ou tracez une ligne.', 'Pick or draw a line.')}</p>`; return; }
    fixLine(l); const S0 = l.sensors, g = lineGeom(l), last = S0.x0 + (S0.n - 1) * S0.dx, Tp = l.topo;
    const sopt = SENS.map(([k, fr, en]) => `<option value="${k}" ${k === S0.kind ? 'selected' : ''}>${T(fr, en)}</option>`).join('');
    el.innerHTML = `<h4>${T('Ligne', 'Line')} ${esc(l.name)} — ${g.L.toFixed(1)} m, az ${g.az.toFixed(0)}°${lineAnchors(l) ? ` · ${T('coudée', 'bent')} : ${lineLen(l).toFixed(1)} m` : ''} <span class="row"><button class="btn alt" id="gps0">${T('début = ma position', 'start = my position')}</button><button class="btn alt" id="gps1">${T('fin = ma position', 'end = my position')}</button></span></h4>
      <h3>${T('Capteurs', 'Sensors')}</h3>
      <div class="row" style="gap:10px;align-items:flex-end"><div class="f"><label>${T('type', 'kind')}</label><select data-s="kind">${sopt}</select></div>
        <div class="f"><label>${T('nombre', 'number')}</label><input data-s="n" type="number" value="${S0.n}" style="width:80px"></div>
        <div class="f"><label>Δx (m)</label><input data-s="dx" type="number" step="0.01" value="${S0.dx}" style="width:90px"></div>
        <div class="f"><label>${T('1er capteur à (m du début)', '1st sensor at (m from start)')}</label><input data-s="x0" type="number" step="0.1" value="${S0.x0}" style="width:110px"></div></div>
      <p class="hint">${T('Capteurs de', 'Sensors from')} ${S0.x0} ${T('à', 'to')} ${last.toFixed(2)} m${last > g.L + 0.01 ? ` · <span class="warn">${T('plus long que la ligne tracée', 'longer than the drawn line')} (${g.L.toFixed(1)} m)</span>` : ''}</p>
      ${sposHTML(l)}
      <h3>${T('Topographie', 'Topography')}</h3>
      <div class="row"><select id="tmode">${[['lidar', T('LiDAR (automatique)', 'LiDAR (automatic)')], ['table', T('altitudes mesurées (m)', 'measured elevations (m)')], ['rel', T('dénivelés relatifs (m)', 'relative heights (m)')], ['scan', T('scan 3D (téléphone, nuage de points)', '3-D scan (phone, point cloud)')], ['none', T('plate', 'flat')]].map(([k, t]) => `<option value="${k}" ${Tp.mode === k ? 'selected' : ''}>${t}</option>`).join('')}</select>
        ${Tp.mode === 'table' || Tp.mode === 'rel' ? `<button class="btn alt" id="tfill">${T('pré-remplir depuis le LiDAR, un point par capteur', 'pre-fill from LiDAR, one point per sensor')}</button>` : ''}</div>
      ${Tp.mode === 'table' || Tp.mode === 'rel' ? `<div class="f"><label>${T('distance depuis le début (m) et altitude, une paire par ligne (on peut coller depuis un tableur)', 'distance from start (m) and elevation, one pair per line (paste from a spreadsheet works)')}</label><textarea id="ttxt" rows="5">${Tp.pts.map(p => p.join('\t')).join('\n')}</textarea></div>` : ''}
      ${Tp.mode === 'scan' ? scanHTML(l) : ''}
      <h3>${T('Carnet de terrain de la ligne (en direct)', 'Field log of the line (live)')}</h3>
      <div class="scroll"><table class="t"><tr><th>${T('heure', 'time')}</th><th>${T('fichier', 'file')}</th><th>${T('position (m)', 'position (m)')}</th><th>${T('remarque', 'note')}</th><th></th></tr>
        ${l.log.map((r, i) => `<tr><td><input data-lg="${i}" data-k="time" value="${esc(r.time)}" style="width:86px"></td><td><input data-lg="${i}" data-k="file" value="${esc(r.file)}"></td><td><input data-lg="${i}" data-k="x" type="number" step="0.1" value="${r.x ?? ''}" style="width:86px"></td><td><input data-lg="${i}" data-k="note" value="${esc(r.note)}"></td><td><button class="chip" data-lgdel="${i}">✕</button></td></tr>`).join('')}</table></div>
      <div class="row" style="margin-top:6px"><button class="btn" id="lgadd">+ ${T('maintenant', 'now')}</button><span class="hint">${T('pré-remplit le fichier suivant et la position suivante (+ pas des tirs) ; tapez la remarque (tir décalé, bruit, voiture…).', 'pre-fills the next file and the next position (+ shot step); type the note (shifted shot, noise, car…).')}</span>
        <label class="hint">${T('pas des tirs (m)', 'shot step (m)')} <input id="lgstep" type="number" step="0.1" value="${l.shotStep ?? S0.dx}" style="width:70px"></label></div>`;
    for (const x of $$('[data-s]', el)) x.onchange = () => { setTimeout(() => { S0[x.dataset.s] = x.dataset.s === 'kind' ? x.value : +x.value; saveLocal(); lineCard(); drawProfile(); }, 0); };
    if (Tp.mode === 'scan') bindScan(l);
    $('#tmode').onchange = (e) => { setTimeout(() => { Tp.mode = e.target.value; saveLocal(); lineCard(); drawProfile(); }, 0); };
    if ($('#ttxt')) $('#ttxt').onchange = (e) => { setTimeout(() => { Tp.pts = e.target.value.split(/\n/).map(r => r.trim().replace(/(\d),(\d)/g, '$1.$2').split(/[\s;]+/).map(Number)).filter(r => r.length >= 2 && isFinite(r[0]) && isFinite(r[1])).map(r => [r[0], r[1]]); saveLocal(); drawProfile(); }, 0); };
    if ($('#tfill')) $('#tfill').onclick = () => { const f = (d) => demAt(...lineAt(l, d));
      const z0 = f(S0.x0); Tp.pts = Array.from({ length: S0.n }, (_, i) => { const d = S0.x0 + i * S0.dx, z = f(d); return [+d.toFixed(2), +(Tp.mode === 'rel' ? z - z0 : z).toFixed(2)]; }).filter(p => isFinite(p[1])); saveLocal(); lineCard(); drawProfile(); };
    for (const x of $$('[data-lg]', el)) x.onchange = () => { const r = l.log[+x.dataset.lg]; r[x.dataset.k] = x.dataset.k === 'x' ? (x.value === '' ? null : +x.value) : x.value; saveLocal(); };
    for (const x of $$('[data-lgdel]', el)) x.onclick = () => { l.log.splice(+x.dataset.lgdel, 1); saveLocal(); lineCard(); };
    $('#lgstep').onchange = (e) => { l.shotStep = +e.target.value; saveLocal(); };
    $('#lgadd').onclick = () => { const prev = l.log.at(-1), step = l.shotStep ?? S0.dx; l.log.push({ time: nowHMS(), date: today(), file: prev ? nextName(prev.file) : '1.dat', x: prev && isFinite(prev.x) ? +(prev.x + step).toFixed(2) : (l.method === 'seis' ? +(S0.x0 - step / 2).toFixed(2) : null), note: '' }); saveLocal(); lineCard(); const ins = $$('[data-k="note"]', el); if (ins.length) ins.at(-1).focus(); };
    const setEnd = async (k) => { const r = await pickPosition({ title: `${T('Ligne', 'Line')} ${l.name} : ${k ? T('fin', 'end') : T('début', 'start')}`, init: [l['e' + k], l['n' + k]], line: l }); if (!r) return; l['e' + k] = r[0]; l['n' + k] = r[1]; saveLocal(); lineTable(); lineCard(); drawMap(); drawProfile(); };
    $('#gps0').onclick = () => setEnd(0); $('#gps1').onclick = () => setEnd(1);
    bindSpos(l);
  }
  // ---------------- coordinates of each sensor (optional): GPS on the spot, a click on the map, or pasted from Google Maps
  function sposHTML(l) { const S0 = l.sensors, sp = l.spos || {}, idx = Object.keys(sp).map(Number).sort((a, b) => a - b), k = Math.min(S0.n - 1, st.map.sensK || 0);
    let prev = null; const rows = idx.map(i => { const [e, n, src] = sp[i], [lo, la] = TIO.L93.inv(e, n); let gap = '';
      if (prev !== null) { const dr = Math.hypot(e - sp[prev][0], n - sp[prev][1]), dn = (i - prev) * S0.dx; gap = `${dr.toFixed(2)} / ${dn.toFixed(2)} m${Math.abs(dr - dn) > Math.max(0.2 * dn, 0.3) ? ' <span class="warn">⚠</span>' : ''}`; }
      prev = i; return `<tr><td>${i + 1}</td><td>${sensD(l, i).toFixed(2)}</td><td><input data-spi="${i}" value="${la.toFixed(6)}, ${lo.toFixed(6)}" style="width:190px"></td><td>${esc(src || '')}</td><td>${gap}</td><td><button class="chip" data-spdel="${i}">✕</button></td></tr>`; }).join('');
    return `<h3>${T('Coordonnées des capteurs (optionnel)', 'Sensor coordinates (optional)')}</h3>
      <p class="hint">${T('Pour une ligne qui tourne : donnez la position de quelques capteurs (ou de tous). La ligne passe par eux ; les distances restent celles du décamètre (x<sub>0</sub> + i Δx). Le GPS du téléphone est à ± 3–5 m : pour des capteurs serrés, cliquez plutôt sur la photo ou le LiDAR, ou collez les coordonnées de Google Maps.', 'For a line that turns: give the position of some sensors (or all). The line goes through them; distances stay those of the tape (x<sub>0</sub> + i Δx). Phone GPS is ± 3–5 m: for closely spaced sensors, rather click on the photo or the LiDAR, or paste coordinates from Google Maps.')}</p>
      <div class="row" style="gap:8px;align-items:flex-end"><div class="f"><label>${T('capteur n°', 'sensor no.')}</label><input id="spk" type="number" min="1" max="${S0.n}" value="${k + 1}" style="width:70px"></div>
        <button class="btn" id="spgps">${T('= ma position GPS', '= my GPS position')}</button><button class="btn alt" id="spmap">${T('placer sur la carte', 'place on the map')}</button>
        <input id="sppaste" placeholder="${T('ou collez lat, lon', 'or paste lat, lon')}" style="flex:1;min-width:150px"></div>
      ${idx.length ? `<div class="scroll"><table class="t"><tr><th>n°</th><th>x (m)</th><th>lat, lon</th><th>${T('source', 'source')}</th><th>${T('écart mesuré / prévu', 'measured / expected gap')}</th><th></th></tr>${rows}</table></div>
      <div class="row"><button class="btn alt" id="spclr">${T('effacer les coordonnées des capteurs', 'clear the sensor coordinates')}</button></div>` : ''}`; }
  function bindSpos(l) { const S0 = l.sensors, P = st.proj, k = () => Math.min(S0.n - 1, Math.max(0, (+$('#spk').value || 1) - 1));
    const put = (i, E, N, src) => { (l.spos = l.spos || {})[i] = [+E.toFixed(2), +N.toFixed(2), src]; st.map.sensK = Math.min(S0.n - 1, i + 1); saveLocal(); lineCard(); drawMap(); drawProfile(); };
    $('#spk').onchange = () => { st.map.sensK = k(); };
    $('#spgps').onclick = async () => { const i = k(); const r = await pickPosition({ title: `${l.name} · ${T('capteur', 'sensor')} ${i + 1} (x = ${sensD(l, i).toFixed(2)} m)`, init: (l.spos || {})[i] || lineAt(l, sensD(l, i)), line: l }); if (r) put(i, r[0], r[1], r[2]); };
    $('#spmap').onclick = async () => { const i = k(); const r = await pickPosition({ title: `${l.name} · ${T('capteur', 'sensor')} ${i + 1} (x = ${sensD(l, i).toFixed(2)} m)`, init: (l.spos || {})[i] || lineAt(l, sensD(l, i)), line: l, gps: false }); if (r) put(i, r[0], r[1], r[2]); };
    $('#sppaste').onchange = (e) => { const v = e.target.value.trim(); if (!v) return; e.target.value = ''; const i0 = k(); setTimeout(() => { const r = parsePlace(v); if (!r) { status(T('Format non reconnu : collez « 48.72497, 2.20471 », un lien Google Maps, des degrés-minutes-secondes ou des coordonnées Lambert-93.', 'Format not recognised: paste « 48.72497, 2.20471 », a Google Maps link, degrees-minutes-seconds or Lambert-93 coordinates.'), true); return; } put(i0, r[0], r[1], 'Google Maps'); }, 0); };
    for (const x of $$('[data-spi]')) x.onchange = () => { setTimeout(() => { const r = parsePlace(x.value); if (r) put(+x.dataset.spi, r[0], r[1], l.spos[+x.dataset.spi][2]); }, 0); };
    for (const x of $$('[data-spdel]')) x.onclick = () => { delete l.spos[+x.dataset.spdel]; saveLocal(); lineCard(); drawMap(); drawProfile(); };
    if ($('#spclr')) $('#spclr').onclick = () => { l.spos = {}; saveLocal(); lineCard(); drawMap(); drawProfile(); };
  }
  // ---------------- export of every sensor, shot and point as geographic points for flexOPT.jl (GeoPoints / GeoPointSet)
  function geopointsZip() { const P = st.proj, rows = ['set,name,kind,lat,lon,alt_m,E_L93,N_L93,x_along_m,source'], f = (v, d) => (isFinite(v) ? (+v).toFixed(d) : '');
    const add = (set, name, kind, E, N, z, x, src) => { const [lo, la] = TIO.L93.inv(E, N); rows.push([set, name, kind, f(la, 8), f(lo, 8), f(z, 2), f(E, 2), f(N, 2), f(x, 2), src].map(v => String(v).replace(/,/g, ' ')).join(',')); };
    for (const l of P.lines) { fixLine(l); const S0 = l.sensors, sp = l.spos || {};
      for (let i = 0; i < S0.n; i++) { const d = sensD(l, i), [E, N] = sp[i] || lineAt(l, d); add(l.name, `${l.name}_${String(i + 1).padStart(3, '0')}`, S0.kind, E, N, zAt(l, d), d, sp[i] ? sp[i][2] : 'interpolated'); }
      for (const r of l.log) if (r.x !== null && isFinite(r.x)) { const [E, N] = lineAt(l, r.x); add(l.name + '_shots', (r.file || '').split('/').pop() || 'shot', 'shot', E, N, zAt(l, r.x), r.x, 'log'); } }
    for (const p of P.points || []) add('points', p.name, 'point', p.e, p.n, demAt(p.e, p.n), NaN, 'map');
    const csv = rows.join('\n') + '\n', base = slug() + '_geopoints';
    const jl = `# ${base}.jl — sensors, shots and points of flexOPT Terrain as flexOPT.jl GeoPointSets
# usage (Julia):  flexopt_root = "/path/to/flexopt.jl"; include("${base}.jl")
# alt_m is the NGF-IGN69 elevation (LiDAR or typed); GeoPoint takes a height above the ellipsoid:
# add the local geoid height (~ +45 m in the Paris basin) if absolute heights matter. Empty alt -> 0.0.
terrainLoadEnv = !@isdefined(GeoPoints)
terrainLoadEnv && !@isdefined(commonBatchs) && include(joinpath(flexopt_root, "src", "commonBatchs.jl"))
terrainLoadEnv && !@isdefined(planet1D) && include(joinpath(flexopt_root, "src", "planet1D.jl"))
terrainLoadEnv && planet1D.configure_input!()
terrainLoadEnv && include(joinpath(flexopt_root, "src", "GeoPoints.jl"))
using .GeoPoints
terrainCSV = joinpath(@__DIR__, "${base}.csv")
terrainRows = [split(r, ',') for r in eachline(terrainCSV)][2:end]
terrainSets = Dict{String,Vector{GeoPoint}}()
for r in terrainRows
    alt = isempty(r[6]) ? 0.0 : parse(Float64, r[6])
    push!(get!(terrainSets, String(r[1]), GeoPoint[]), GeoPoint(parse(Float64, r[4]), parse(Float64, r[5]); alt=alt))
end
terrainPointSets = [GeoPointSet(k, v) for (k, v) in sort(collect(terrainSets); by=first)]
println("flexOPT Terrain: ", join(["\$(s.name) (\$(length(s.points)))" for s in terrainPointSets], ", "))
`;
    download(base + '.zip', zipStore([[base + '.csv', new TextEncoder().encode(csv)], [base + '.jl', new TextEncoder().encode(jl)]]), 'application/zip'); }
  // ---------------- topography from a phone 3-D scan (iPhone / iPad Pro LiDAR, or photogrammetry): point cloud -> profile along the line
  function scanHTML(l) { const S2 = st.scan;
    return `<p class="hint">${T('Pas de LiDAR IGN sur votre site ? Un iPhone ou iPad « Pro » (capteur LiDAR, portée ~5 m) avec une appli de scan 3D (Polycam, Scaniverse, 3d Scanner App, SiteScape…) mesure la topo : marchez lentement le long de la ligne en scannant le sol, exportez en <b>PLY, LAS ou XYZ</b> (pas LAZ) et chargez le fichier ici. Un téléphone sans LiDAR peut faire de la photogrammétrie (plus lent). La dérive grandit avec la distance : posez 2 ou 3 repères visibles (piquets aux extrémités) pour contrôler.', 'No IGN LiDAR at your site? An iPhone or iPad « Pro » (LiDAR sensor, ~5 m range) with a 3-D scanning app (Polycam, Scaniverse, 3d Scanner App, SiteScape…) measures topography: walk slowly along the line scanning the ground, export as <b>PLY, LAS or XYZ</b> (not LAZ) and load the file here. A phone without LiDAR can do photogrammetry (slower). Drift grows with distance: place 2 or 3 visible markers (stakes at the ends) to check.')}</p>
      <div class="row"><label class="btn alt">${T('nuage de points…', 'point cloud…')}<input type="file" id="scanf" accept=".ply,.las,.xyz,.txt,.csv,.pts" hidden></label>
        <span class="hint">${S2 ? `${esc(S2.name)} · ${S2.pc.kind} · ${S2.pc.n.toLocaleString()} ${T('points', 'points')}${S2.pc.total > S2.pc.n ? ' (' + T('sous-échantillonné', 'subsampled') + ')' : ''}` : ''}</span></div>
      ${S2 ? `<div class="row" style="gap:10px;align-items:flex-end"><div class="f"><label>${T('axe vertical', 'up axis')}</label><select id="scup">${['z', 'y', 'x'].map(a => `<option ${S2.up === a ? 'selected' : ''}>${a}</option>`).join('')}</select></div>
        <div class="f"><label>${T('demi-largeur du couloir (m)', 'corridor half-width (m)')}</label><input id="scw" type="number" step="0.1" value="${S2.w}" style="width:90px"></div>
        <div class="f"><label>${T('le point A est à (m du début de ligne)', 'point A is at (m from line start)')}</label><input id="scdA" type="number" step="0.1" value="${S2.dA}" style="width:100px"></div></div>
        <p class="hint">${T('Vue de dessus : cliquez A (côté début de ligne) puis B le long de la ligne. Le profil est la médiane des hauteurs dans le couloir AB, tous les 0,25 m, en dénivelé relatif à A.', 'Top view: click A (line-start side) then B along the line. The profile is the median height in the AB corridor, every 0.25 m, relative to A.')}</p>
        <canvas id="cscan"></canvas><div class="row"><button class="btn" id="scgo" ${S2.A && S2.B ? '' : 'disabled'}>${T('profil → topographie de la ligne', 'profile → line topography')}</button><button class="btn alt" id="scclr">${T('recommencer A/B', 'restart A/B')}</button></div>` : ''}`; }
  const scanAxes = (up) => ({ z: ['x', 'y', 'z'], y: ['x', 'z', 'y'], x: ['y', 'z', 'x'] })[up];
  function bindScan(l) { const S2 = st.scan;
    $('#scanf').onchange = async (e) => { const f = e.target.files[0]; if (!f) return; try { const pc = TIO.parsePointCloud(await f.arrayBuffer(), f.name); st.scan = { name: f.name, pc, up: /PLY/.test(pc.kind) ? 'y' : 'z', w: 0.5, dA: fixLine(l).sensors.x0 || 0, A: null, B: null }; lineCard(); } catch (er) { status(er.message, true); } };
    if (!S2) return; const [ha, hb, va] = scanAxes(S2.up), H1 = S2.pc[ha], H2 = S2.pc[hb], V = S2.pc[va];
    $('#scup').onchange = (e) => { S2.up = e.target.value; S2.A = S2.B = null; lineCard(); };
    $('#scw').onchange = (e) => { S2.w = +e.target.value; drawScan(); }; $('#scdA').onchange = (e) => { S2.dA = +e.target.value; };
    $('#scclr').onclick = () => { S2.A = S2.B = null; lineCard(); };
    let lo = Infinity, hi = -Infinity, a0 = Infinity, a1 = -Infinity, b0 = Infinity, b1 = -Infinity; for (let i = 0; i < S2.pc.n; i++) { lo = Math.min(lo, V[i]); hi = Math.max(hi, V[i]); a0 = Math.min(a0, H1[i]); a1 = Math.max(a1, H1[i]); b0 = Math.min(b0, H2[i]); b1 = Math.max(b1, H2[i]); }
    const cv = $('#cscan'), pad = 0.03 * Math.max(a1 - a0, b1 - b0);
    function drawScan() { const W = cv.clientWidth || 600, asp = Math.min(1, Math.max(0.3, (b1 - b0) / ((a1 - a0) || 1))), F = frame(cv, { x: [a0 - pad, a1 + pad], y: [b0 - pad, b1 + pad], aspect: asp, xl: ha + ' (m)', yl: hb + ' (m)' }), g = F.g;
      F.clip(); const step = Math.max(1, Math.floor(S2.pc.n / 60000)); for (let i = 0; i < S2.pc.n; i += step) { const [r, gg, b] = cmap('viridis', (V[i] - lo) / ((hi - lo) || 1)); g.fillStyle = `rgb(${r | 0},${gg | 0},${b | 0})`; g.fillRect(F.X(H1[i]), F.Y(H2[i]), 1.6, 1.6); }
      if (S2.A && S2.B) { const ux = S2.B[0] - S2.A[0], uy = S2.B[1] - S2.A[1], L = Math.hypot(ux, uy) || 1, nx = -uy / L * S2.w, ny = ux / L * S2.w; g.strokeStyle = '#ff5c8a'; g.lineWidth = 1.5; g.beginPath(); [[S2.A[0] + nx, S2.A[1] + ny], [S2.B[0] + nx, S2.B[1] + ny], [S2.B[0] - nx, S2.B[1] - ny], [S2.A[0] - nx, S2.A[1] - ny]].forEach(([x, y], k) => g[k ? 'lineTo' : 'moveTo'](F.X(x), F.Y(y))); g.closePath(); g.stroke(); }
      for (const [k, P] of [['A', S2.A], ['B', S2.B]]) if (P) { g.fillStyle = '#ff5c8a'; g.beginPath(); g.arc(F.X(P[0]), F.Y(P[1]), 5, 0, 7); g.fill(); g.font = 'bold 13px system-ui'; g.fillText(k, F.X(P[0]) + 7, F.Y(P[1]) - 6); }
      g.restore(); F.axes();
      cv.onclick = (e) => { const r = cv.getBoundingClientRect(), P = [F.ix(e.clientX - r.left), F.iy(e.clientY - r.top)]; if (!S2.A || (S2.A && S2.B)) { S2.A = P; S2.B = null; } else S2.B = P; drawScan(); const b = $('#scgo'); if (b) b.disabled = !(S2.A && S2.B); }; }
    drawScan();
    $('#scgo').onclick = () => { const ux = S2.B[0] - S2.A[0], uy = S2.B[1] - S2.A[1], L = Math.hypot(ux, uy), ex = ux / L, ey = uy / L, bin = 0.25, nb = Math.ceil(L / bin) + 1, bins = Array.from({ length: nb }, () => []);
      for (let i = 0; i < S2.pc.n; i++) { const dx = H1[i] - S2.A[0], dy = H2[i] - S2.A[1], t = dx * ex + dy * ey, q = Math.abs(-dx * ey + dy * ex); if (t < -bin / 2 || t > L + bin / 2 || q > S2.w) continue; bins[Math.max(0, Math.min(nb - 1, Math.round(t / bin)))].push(V[i]); }
      const med = (a) => { const b = a.slice().sort((p, q) => p - q); return b[b.length >> 1]; }, prof = bins.map((b, k) => [k * bin, b.length >= 3 ? med(b) : NaN]).filter(p => isFinite(p[1]));
      if (prof.length < 2) return status(T('Trop peu de points dans le couloir : élargissez-le ou recliquez A et B.', 'Too few points in the corridor: widen it or click A and B again.'), true);
      const z0 = prof[0][1]; l.topo = { mode: 'rel', src: 'scan ' + S2.name, pts: prof.filter((_, k) => k % 2 === 0).map(([d, z]) => [+(S2.dA + d).toFixed(2), +(z - z0).toFixed(3)]) };
      saveLocal(); status(`${l.topo.pts.length} ${T('points de topo pris du scan', 'topography points taken from the scan')} (${(L).toFixed(1)} m)`); lineCard(); drawProfile(); };
  }
  function notebookJSON() { return { app: 'flexOPT Terrain', kind: 'carnet', saved: new Date().toISOString(), proj: st.proj }; }
  function mergeNotebook(j) { if (!j || j.app !== 'flexOPT Terrain' || !j.proj) throw new Error(T('pas un carnet flexOPT Terrain', 'not a flexOPT Terrain log')); const P = st.proj;
    for (const l of j.proj.lines || []) { const i = P.lines.findIndex(x => x.name === l.name); if (i >= 0) P.lines[i] = l; else P.lines.push(l); }
    for (const m of j.proj.manips || []) if (!P.manips.some(x => x.name === m.name && x.files === m.files)) P.manips.push(m);
    for (const p of j.proj.points || []) if (!(P.points || []).some(x => x.name === p.name)) (P.points = P.points || []).push(p);
    for (const w of j.proj.water || []) { P.water = P.water || []; const i = P.water.findIndex(x => x.id === w.id); if (i >= 0) P.water[i] = w; else P.water.push(w); }
    saveLocal(); status(T('Carnet fusionné.', 'Log merged.')); }
  function lineTable() { const P = st.proj; const opt = (v) => METH.map(([k, fr, en]) => `<option value="${k}" ${k === v ? 'selected' : ''}>${T(fr, en)}</option>`).join('');
    $('#ltab').innerHTML = P.lines.length ? `<table class="t"><tr><th></th><th>${T('nom', 'name')}</th><th>${T('méthode', 'method')}</th><th>E0</th><th>N0</th><th>E1</th><th>N1</th><th>${T('début (lat, lon)', 'start (lat, lon)')}</th><th>L (m)</th><th>az (°)</th><th></th></tr>
      ${P.lines.map((l, i) => { const g = lineGeom(l), [lo, la] = TIO.L93.inv(l.e0, l.n0); return `<tr><td><input type="radio" name="lsel" data-ls="${i}" ${st.map.sel === i ? 'checked' : ''}></td><td><input data-l="${i}" data-k="name" value="${esc(l.name)}"></td><td><select data-l="${i}" data-k="method">${opt(l.method)}</select></td>
        ${['e0', 'n0', 'e1', 'n1'].map(k => `<td><input data-l="${i}" data-k="${k}" type="number" step="0.1" value="${(+l[k]).toFixed(1)}"></td>`).join('')}<td><input data-ll="${i}" value="${la.toFixed(6)}, ${lo.toFixed(6)}"></td><td>${g.L.toFixed(1)}</td><td>${g.az.toFixed(0)}</td><td><button class="chip" data-ldel="${i}">✕</button></td></tr>`; }).join('')}</table>`
      : `<p class="hint">${T('Aucune ligne : tracez-en une sur la carte ou « + ligne ».', 'No line yet: draw one on the map or « + line ».')}</p>`;
    for (const el of $$('[data-l]')) el.onchange = () => { setTimeout(() => { const l = P.lines[+el.dataset.l], k = el.dataset.k; l[k] = /^[en][01]$/.test(k) ? +el.value : el.value; saveLocal(); lineTable(); drawMap(); drawProfile(); manipTable(); }, 0); };
    for (const el of $$('[data-ll]')) el.onchange = () => { setTimeout(() => { const l = P.lines[+el.dataset.ll], r = parsePlace(el.value); if (!r) return; const [E, N] = r, dE = E - l.e0, dN = N - l.n0; l.e0 += dE; l.n0 += dN; l.e1 += dE; l.n1 += dN; saveLocal(); lineTable(); drawMap(); drawProfile(); }, 0); };
    for (const el of $$('[data-ls]')) el.onchange = () => { setTimeout(() => { st.map.sel = +el.dataset.ls; drawMap(); drawProfile(); lineCard(); }, 0); };
    for (const el of $$('[data-ldel]')) el.onclick = () => { P.lines.splice(+el.dataset.ldel, 1); st.map.sel = 0; saveLocal(); renderSite(); };
  }
  function manipTable() { const P = st.proj; const opt = (v) => METH.map(([k, fr, en]) => `<option value="${k}" ${k === v ? 'selected' : ''}>${T(fr, en)}</option>`).join('');
    const lopt = (v) => ['<option value=""></option>', ...P.lines.map(l => `<option ${l.name === v ? 'selected' : ''}>${esc(l.name)}</option>`)].join('');
    $('#mtab').innerHTML = P.manips.length ? `<table class="t"><tr><th>${T('nom', 'name')}</th><th>${T('méthode', 'method')}</th><th>${T('ligne', 'line')}</th><th>date</th><th>${T('heure', 'time')}</th><th>${T('fichiers', 'files')}</th><th>${T('1er capteur (m)', '1st sensor (m)')}</th><th>${T('pas (m)', 'step (m)')}</th><th>${T('remarques', 'notes')}</th><th></th></tr>
      ${P.manips.map((m, i) => `<tr><td><input data-m="${i}" data-k="name" value="${esc(m.name)}"></td><td><select data-m="${i}" data-k="method">${opt(m.method)}</select></td><td><select data-m="${i}" data-k="line">${lopt(m.line)}</select></td>
        <td><input data-m="${i}" data-k="date" value="${esc(m.date)}"></td><td><input data-m="${i}" data-k="time" value="${esc(m.time)}"></td><td><input data-m="${i}" data-k="files" value="${esc(m.files)}"></td>
        <td><input data-m="${i}" data-k="x0" type="number" step="0.1" value="${m.x0}"></td><td><input data-m="${i}" data-k="dx" type="number" step="0.01" value="${m.dx}"></td><td><input data-m="${i}" data-k="notes" value="${esc(m.notes)}"></td><td><button class="chip" data-mdel="${i}">✕</button></td></tr>`).join('')}</table>`
      : `<p class="hint">${T('Aucune manip : « + manip », ou chargez des fichiers.', 'No survey yet: « + survey », or load files.')}</p>`;
    for (const el of $$('[data-m]')) el.onchange = () => { const m = P.manips[+el.dataset.m], k = el.dataset.k; m[k] = (k === 'x0' || k === 'dx') ? +el.value : el.value; saveLocal(); };
    for (const el of $$('[data-mdel]')) el.onclick = () => { P.manips.splice(+el.dataset.mdel, 1); saveLocal(); manipTable(); };
  }
  function autoManips() {   // one survey row per loaded folder / dataset, with date and time from the headers
    const P = st.proj, has = (files) => P.manips.some(m => m.files === files);
    const groups = new Map(); for (const s of st.seis.shots) { const k = s.folder || 'sismique'; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(s); }
    for (const [k, ss] of groups) { const files = `${k}/${ss[0].name.split('/').pop()} … ${ss.at(-1).name.split('/').pop()} (${ss.length})`; if (has(files)) continue;
      P.manips.push({ name: k, method: 'seis', line: '', date: ss[0].date, time: `${ss[0].time.slice(0, 5)}–${ss.at(-1).time.slice(0, 5)}`, files, x0: Math.min(...ss[0].recX), dx: ss[0].recX[1] - ss[0].recX[0], notes: `${ss[0].ntr} ${T('voies', 'channels')}, Δt = ${ss[0].dt * 1e3} ms, ${T('tirs de', 'shots from')} ${Math.min(...ss.map(s => s.sx))} ${T('à', 'to')} ${Math.max(...ss.map(s => s.sx))} m` }); }
    for (const e of st.ert.sets) { const f = e.file.split('/').pop(); if (has(f)) continue; const m = f.match(/(\d{4}-\d{2}-\d{2})-(\d{2})(\d{2})(\d{2})/);
      P.manips.push({ name: e.name.replace(/^Project\d+\s*/, ''), method: 'ert', line: '', date: m ? m[1] : '', time: m ? `${m[2]}:${m[3]}` : '', files: f, x0: Math.min(...e.data.map(d => Math.min(d.a, d.b, d.m, d.n))), dx: e.spacing, notes: `${e.data.length} ${T('mesures', 'readings')}` }); }
    for (const p of st.gpr.profs) { if (has(p.name)) continue; P.manips.push({ name: p.name.split('/').pop(), method: 'gpr', line: '', date: '', time: '', files: p.name.split('/').pop() + '.rd3', x0: 0, dx: p.dx, notes: `${p.freqMHz} MHz, ${p.ntr} traces, ${p.timeWindow.toFixed(0)} ns${isFinite(p.az) ? ', azimut ' + p.az + '°' : ''}` }); }
  }
  // web-map tiles (Web Mercator) drawn under the Lambert-93 map: at the scale of a site the two grids differ by < 1°, so each tile is placed by its corners
  const TILES = { ortho: (z, x, y) => `https://data.geopf.fr/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=ORTHOIMAGERY.ORTHOPHOTOS&STYLE=normal&TILEMATRIXSET=PM&TILEMATRIX=${z}&TILEROW=${y}&TILECOL=${x}&FORMAT=image/jpeg`,
    osm: (z, x, y) => `https://tile.openstreetmap.org/${z}/${x}/${y}.png` };
  const tileCache = new Map(); let tileFail = 0;
  function drawTiles(F, kind, onload, view) { const url = TILES[kind]; if (!url || /claude\.ai|claudeusercontent|claude\.site/.test(location.hostname) || window.__noTiles) return; const v = view || st.map.view, g = F.g;
    const ll = [[v[0], v[2]], [v[1], v[3]]].map(([E, N]) => TIO.L93.inv(E, N)), lat = (ll[0][1] + ll[1][1]) / 2, mpp = (v[1] - v[0]) / (F.W - F.L - F.R);
    const z = Math.max(5, Math.min(19, Math.round(Math.log2(156543.03 * Math.cos(lat * Math.PI / 180) / mpp)))), n = 2 ** z;
    const tx = (lon) => (lon + 180) / 360 * n, ty = (la) => (1 - Math.log(Math.tan(la * Math.PI / 180) + 1 / Math.cos(la * Math.PI / 180)) / Math.PI) / 2 * n;
    const lon2 = (x) => x / n * 360 - 180, lat2 = (y) => Math.atan(Math.sinh(Math.PI * (1 - 2 * y / n))) * 180 / Math.PI;
    const xa = Math.floor(tx(ll[0][0])), xb = Math.floor(tx(ll[1][0])), ya = Math.floor(ty(ll[1][1])), yb = Math.floor(ty(ll[0][1]));
    if ((xb - xa + 1) * (yb - ya + 1) > 80) return;
    // a level 2 zooms coarser is drawn first, so that tiles still loading leave no hole; tiles overlap by 1 px, so no seam
    const level = (zz) => { const m = 2 ** zz, s = m / n, lo2 = (x) => x / m * 360 - 180, la2 = (y) => Math.atan(Math.sinh(Math.PI * (1 - 2 * y / m))) * 180 / Math.PI;
      for (let x = Math.floor(xa * s); x <= Math.floor(xb * s); x++) for (let y = Math.floor(ya * s); y <= Math.floor(yb * s); y++) { const key = `${kind}/${zz}/${x}/${y}`; let im = tileCache.get(key);
        if (!im) { im = new Image(); im.crossOrigin = 'anonymous'; im.onload = () => onload(); im.onerror = () => { tileFail++; }; im.src = url(zz, x, y); tileCache.set(key, im); if (tileCache.size > 400) tileCache.delete(tileCache.keys().next().value); }
        if (!im.complete || !im.naturalWidth) continue;
        const [E0, N0] = TIO.L93.fwd(lo2(x), la2(y)), [E1, N1] = TIO.L93.fwd(lo2(x + 1), la2(y + 1)), px0 = Math.floor(F.X(E0)), py0 = Math.floor(F.Y(N0));
        g.drawImage(im, px0, py0, Math.ceil(F.X(E1)) - px0 + 1, Math.ceil(F.Y(N1)) - py0 + 1); } };
    if (z > 7) level(z - 2); level(z); }
  function drawMap() {
    const cv = $('#cmap'); if (!cv) return; const d = st.dem, P = st.proj;
    if (!st.map.view) { const l = P.lines[0]; st.map.view = l ? [Math.min(l.e0, l.e1) - 80, Math.max(l.e0, l.e1) + 80, Math.min(l.n0, l.n1) - 80, Math.max(l.n0, l.n1) + 80] : [641250, 641750, 6847250, 6847750]; }
    if (st.big === 'cmap') { const c = cv.closest('.card'); if (c && !c.classList.contains('big')) { c.classList.add('big'); document.body.classList.add('hasbig'); } }
    let [x0, x1, y0, y1] = st.map.view; const W = cv.clientWidth || 800, H = st.big === 'cmap' ? Math.max(300, window.innerHeight - 140) : Math.round(W * (W < 600 ? 1.05 : 0.62)), sc = Math.max((x1 - x0) / (W - 84), (y1 - y0) / (H - 48));
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2; x0 = cx - sc * (W - 84) / 2; x1 = cx + sc * (W - 84) / 2; y0 = cy - sc * (H - 48) / 2; y1 = cy + sc * (H - 48) / 2; st.map.view = [x0, x1, y0, y1];
    const F = frame(cv, { x: [x0, x1], y: [y0, y1], h: H, L: 72, xl: 'E (m, Lambert-93)', yl: 'N (m)' }), { g, X, Y } = F;
    const base = st.map.base || 'lidar'; F.clip(); let tq = 0;
    drawTiles(F, base === 'osm' ? 'osm' : 'ortho', () => { clearTimeout(tq); tq = setTimeout(() => { if ($('#cmap') === cv) drawMap(); }, 120); }); g.restore();
    if (d && base === 'lidar') { // hillshade + elevation tint, computed once per DEM into an image, then only scaled (fast pan / zoom)
      if (!d.shade) { const c = document.createElement('canvas'); c.width = d.nx; c.height = d.ny; const cg = c.getContext('2d'), im = cg.createImageData(d.nx, d.ny), Z = d.z, nx = d.nx, ny = d.ny;
        let lo = Infinity, hi = -Infinity; for (const v of Z) if (v > 0) { lo = Math.min(lo, v); hi = Math.max(hi, v); }
        for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const k = i + j * nx, z = Z[k], q = 4 * k; if (!(z > 0)) { im.data[q + 3] = 0; continue; }
          const zx = (Z[Math.min(i + 1, nx - 1) + j * nx] - Z[Math.max(i - 1, 0) + j * nx]), zy = (Z[i + Math.max(j - 1, 0) * nx] - Z[i + Math.min(j + 1, ny - 1) * nx]), nrm = Math.hypot(zx, zy, 2 * d.dx * 2);
          const sh = Math.max(0, (zx * 0.5 - zy * 0.5 + 2 * d.dx * 2 * 0.7) / nrm / Math.hypot(0.5, 0.5, 0.7)), [r, gg, b] = cmap('viridis', (z - lo) / ((hi - lo) || 1)), kk = 0.45 + 0.55 * sh;
          im.data[q] = r * kk; im.data[q + 1] = gg * kk; im.data[q + 2] = b * kk; im.data[q + 3] = 255; }
        cg.putImageData(im, 0, 0); d.shade = c; }
      F.clip(); g.imageSmoothingEnabled = true; g.drawImage(d.shade, X(d.x0 - d.dx / 2), Y(d.y0 + d.dx / 2), d.nx * d.dx / sc, d.ny * d.dx / sc); g.restore(); }
    F.axes(); F.clip();
    P.lines.forEach((l, i) => { const col = { seis: '#ff5c8a', ert: '#ffd23f', gpr: '#8fd3ff', mag: '#c084fc', other: '#ffffff' }[l.method] || '#fff';
      const A = lineAnchors(l), pts = A ? A.map(a => [a.e, a.n]) : [[l.e0, l.n0], [l.e1, l.n1]];
      g.strokeStyle = col; g.lineWidth = i === st.map.sel ? 4 : 2.5; g.beginPath(); pts.forEach(([e, n], k) => g[k ? 'lineTo' : 'moveTo'](X(e), Y(n))); g.stroke();
      if (i === st.map.sel) { fixLine(l); const S0 = l.sensors, sp = l.spos || {}, big = S0.dx / sc > 6; g.font = '11px system-ui';
        for (let k = 0; k < S0.n; k++) { const m = sp[k], [e, n] = m ? m : lineAt(l, sensD(l, k)); if (!m && !big) continue;
          g.beginPath(); g.arc(X(e), Y(n), m ? 4.5 : 2.5, 0, 7); g.fillStyle = m ? '#fff' : col; g.fill(); if (m) { g.strokeStyle = '#000'; g.lineWidth = 1.5; g.stroke(); g.fillStyle = '#fff'; g.strokeStyle = '#000'; g.lineWidth = 3; g.strokeText(k + 1, X(e) + 6, Y(n) + 4); g.fillText(k + 1, X(e) + 6, Y(n) + 4); } }
        g.fillStyle = '#fff'; g.strokeStyle = '#000'; g.lineWidth = 2; for (const [e, n] of [[l.e0, l.n0], [l.e1, l.n1]]) { g.beginPath(); g.rect(X(e) - 5, Y(n) - 5, 10, 10); g.fill(); g.stroke(); } }
      g.fillStyle = col; g.beginPath(); g.arc(X(l.e0), Y(l.n0), 4, 0, 7); g.fill(); g.font = 'bold 13px system-ui'; g.fillStyle = '#fff'; g.strokeStyle = '#000'; g.lineWidth = 3; g.strokeText(l.name, X(l.e0) + 6, Y(l.n0) - 6); g.fillText(l.name, X(l.e0) + 6, Y(l.n0) - 6); });
    (P.water || []).forEach(w => { if (!isFinite(w.e)) return; g.font = '15px system-ui'; g.fillText('💧', X(w.e) - 8, Y(w.n) + 6); g.font = '11px system-ui'; g.fillStyle = '#fff'; g.strokeStyle = '#000'; g.lineWidth = 3; g.strokeText(w.id, X(w.e) + 9, Y(w.n) + 4); g.fillText(w.id, X(w.e) + 9, Y(w.n) + 4); });
    (P.points || []).forEach(p => { g.fillStyle = '#fff'; g.strokeStyle = '#000'; g.lineWidth = 2; g.beginPath(); g.arc(X(p.e), Y(p.n), 5, 0, 7); g.fill(); g.stroke(); g.fillText(p.name, X(p.e) + 7, Y(p.n)); });
    if (st.map.pending) { g.fillStyle = '#ff5c8a'; g.beginPath(); g.arc(X(st.map.pending[0]), Y(st.map.pending[1]), 5, 0, 7); g.fill(); }
    if (st.map.mark) { g.strokeStyle = '#ff5c8a'; g.lineWidth = 2; g.beginPath(); g.arc(X(st.map.mark[0]), Y(st.map.mark[1]), 9, 0, 7); g.stroke(); }
    g.restore();
    const tilesBlocked = /claude\.ai|claudeusercontent|claude\.site/.test(location.hostname) || window.__noTiles;
    if (d && base === 'lidar' && !isFinite(demAt((x0 + x1) / 2, (y0 + y1) / 2))) { g.font = '13px system-ui'; g.textAlign = 'left'; g.textBaseline = 'alphabetic'; g.fillStyle = 'rgba(0,0,0,0.55)'; const msg = tilesBlocked ? T('Hors de la dalle LiDAR chargée. Fond photo IGN / plan OSM : sur la version du site (claude.ai bloque les images extérieures).', 'Outside the loaded LiDAR tile. IGN photo / OSM background: on the website version (claude.ai blocks outside images).') : T('Hors de la dalle LiDAR chargée : choisissez le fond « photo aérienne IGN » ou « plan OpenStreetMap ».', 'Outside the loaded LiDAR tile: choose the « IGN aerial photo » or « OpenStreetMap » background.'); g.fillRect(F.L + 8, F.Tp + 8, Math.min(F.W - F.L - F.R - 16, g.measureText(msg).width + 16), 24); g.fillStyle = '#fff'; g.fillText(msg, F.L + 16, F.Tp + 25, F.W - F.L - F.R - 32); }
    // scale bar and north arrow
    const sb = [10, 20, 50, 100, 200].find(v => v / sc > 70) || 200; g.fillStyle = '#fff'; g.strokeStyle = '#000'; g.lineWidth = 3; const bx = F.L + 12, by = H - F.B - 14; g.strokeRect(bx, by, sb / sc, 5); g.fillRect(bx, by, sb / sc, 5);
    g.font = '12px system-ui'; g.strokeText(sb + ' m', bx, by - 4); g.fillText(sb + ' m', bx, by - 4); g.strokeText('N ↑', W - F.R - 34, F.Tp + 18); g.fillText('N ↑', W - F.R - 34, F.Tp + 18);
    // interactions
    cv.onpointerdown = (e) => { const r = cv.getBoundingClientRect(), E = F.ix(e.clientX - r.left), N = F.iy(e.clientY - r.top);
      if (st.map.mode === 'line') { if (!st.map.pending) { st.map.pending = [E, N]; drawMap(); } else { const [e0, n0] = st.map.pending; P.lines.push({ name: 'L' + (P.lines.length + 1), method: 'seis', e0, n0, e1: E, n1: N, notes: '' }); st.map.sel = P.lines.length - 1; st.map.pending = null; saveLocal(); lineTable(); drawMap(); drawProfile(); lineCard(); } return; }
      if (st.map.mode === 'sensor') { const l = P.lines[st.map.sel]; if (!l) return; fixLine(l); const k = Math.min(l.sensors.n - 1, Math.max(0, st.map.sensK || 0)); (l.spos = l.spos || {})[k] = [+E.toFixed(2), +N.toFixed(2), 'carte'];
        st.map.sensK = Math.min(l.sensors.n - 1, k + 1); saveLocal(); drawMap(); drawProfile(); lineCard(); return; }
      if (st.map.mode === 'pan' && !(st.map._ptrs && st.map._ptrs.size)) { const l = P.lines[st.map.sel]; if (l) { const r2 = (e, n) => Math.hypot(X(e) - (e2x), Y(n) - (e2y)), e2x = e.clientX - r.left, e2y = e.clientY - r.top;
          let best = null, bd = 16; const test = (t, e, n) => { const dd = r2(e, n); if (dd < bd) { bd = dd; best = t; } };
          test({ k: 'e0' }, l.e0, l.n0); test({ k: 'e1' }, l.e1, l.n1); for (const [k, v] of Object.entries(l.spos || {})) test({ k: 's', i: +k }, v[0], v[1]);
          if (best) { st.map._edit = best; cv.setPointerCapture(e.pointerId); return; } } }
      if (st.map.mode === 'point') { let nm = 'P' + ((P.points || []).length + 1); try { nm = prompt(T('Nom du point', 'Point name'), nm) || nm; } catch (e) {} if (nm) { (P.points = P.points || []).push({ name: nm, e: E, n: N }); saveLocal(); drawMap(); } return; }
      const ps = st.map._ptrs = st.map._ptrs || new Map(); ps.set(e.pointerId, [e.clientX, e.clientY]); cv.setPointerCapture(e.pointerId);
      if (ps.size === 2) { const [a, b] = [...ps.values()]; st.map._pinch = { d: Math.hypot(a[0] - b[0], a[1] - b[1]), v: st.map.view.slice(), mx: (a[0] + b[0]) / 2, my: (a[1] + b[1]) / 2 }; st.map._drag = null; }
      else st.map._drag = { x: e.clientX, y: e.clientY, v: st.map.view.slice() }; };
    cv.ondblclick = (e) => { if (st.map.mode !== 'pan') return; const r = cv.getBoundingClientRect(), E = F.ix(e.clientX - r.left), N = F.iy(e.clientY - r.top), f = e.shiftKey ? 1 / 0.5 : 0.5, v = st.map.view;
      st.map.view = [E + (v[0] - E) * f, E + (v[1] - E) * f, N + (v[2] - N) * f, N + (v[3] - N) * f]; drawMap(); };
    cv.onpointermove = (e) => { const r = cv.getBoundingClientRect(), E = F.ix(e.clientX - r.left), N = F.iy(e.clientY - r.top), [lo, la] = TIO.L93.inv(E, N), z = demAt(E, N);
      $('#mcur').textContent = `E ${E.toFixed(1)}  N ${N.toFixed(1)}  ·  ${la.toFixed(6)}, ${lo.toFixed(6)}  ·  z ${fmt(z, 4)} m`;
      const ps = st.map._ptrs; if (ps && ps.has(e.pointerId)) ps.set(e.pointerId, [e.clientX, e.clientY]);
      const pin = st.map._pinch; if (pin && ps && ps.size === 2) { const [a, b] = [...ps.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]), f = pin.d / Math.max(10, d), v = pin.v;
        const E0 = v[0] + (pin.mx - r.left - F.L) * sc, N0 = v[3] - (pin.my - r.top - F.Tp) * sc; st.map.view = [E0 + (v[0] - E0) * f, E0 + (v[1] - E0) * f, N0 + (v[2] - N0) * f, N0 + (v[3] - N0) * f]; st.map._moving = true; drawMap(); return; }
      const ed = st.map._edit; if (ed) { const l = P.lines[st.map.sel]; if (ed.k === 's') l.spos[ed.i] = [+E.toFixed(2), +N.toFixed(2), 'carte']; else { l[ed.k] = E; l['n' + ed.k.slice(1)] = N; } st.map._moving = true; drawMap(); return; }
      const drag = st.map._drag; if (drag) { const dx = (e.clientX - drag.x) * sc, dy = (e.clientY - drag.y) * sc; st.map.view = [drag.v[0] - dx, drag.v[1] - dx, drag.v[2] + dy, drag.v[3] + dy]; st.map._moving = true; drawMap(); } };
    cv.onpointerup = cv.onpointercancel = (e) => { if (st.map._edit) { st.map._edit = null; st.map._moving = false; saveLocal(); drawMap(); lineTable(); lineCard(); drawProfile(); return; } const ps = st.map._ptrs; if (ps) ps.delete(e.pointerId); if (!ps || ps.size < 2) st.map._pinch = null; if (!ps || !ps.size) { st.map._drag = null; if (st.map._moving) { st.map._moving = false; drawMap(); } } };
    cv.onwheel = (e) => { e.preventDefault(); const r = cv.getBoundingClientRect(), E = F.ix(e.clientX - r.left), N = F.iy(e.clientY - r.top), f = e.deltaY > 0 ? 1.25 : 0.8, v = st.map.view;
      st.map.view = [E + (v[0] - E) * f, E + (v[1] - E) * f, N + (v[2] - N) * f, N + (v[3] - N) * f]; drawMap(); };
  }
  // ground elevation along the line from the IGN altimetry service (RGE ALTI, all of France), when the loaded LiDAR tile does not cover the line
  const IGN_ALTI = 'https://data.geopf.fr/altimetrie/1.0/calcul/alti/rest/elevation.json';
  const lineKey = (l) => { const A = lineAnchors(l); return [l.e0, l.n0, l.e1, l.n1].map(v => v.toFixed(1)).join(',') + (A ? '|' + A.map(a => a.e.toFixed(1) + ',' + a.n.toFixed(1)).join(';') : ''); };
  const coveredByDEM = (l) => st.dem && isFinite(demAt(l.e0, l.n0)) && isFinite(demAt(l.e1, l.n1));
  const ignBlocked = () => /claude\.ai|claudeusercontent|claude\.site/.test(location.hostname) || window.__noTiles;
  async function fetchIGNProfile(l) { const L = lineLen(l), n = Math.min(150, Math.max(10, Math.round(L / 0.5) + 1)), d = [], lo = [], la = [];
    for (let i = 0; i < n; i++) { const x = i / (n - 1) * L, [E, N] = lineAt(l, x), [ln, lt] = TIO.L93.inv(E, N); d.push(+x.toFixed(2)); lo.push(ln.toFixed(7)); la.push(lt.toFixed(7)); }
    const r = await fetch(`${IGN_ALTI}?lon=${lo.join('|')}&lat=${la.join('|')}&resource=ign_rgealti_world&zonly=true`); if (!r.ok) throw new Error('HTTP ' + r.status);
    const j = await r.json(), zz = (j.elevations || []).map(v => (typeof v === 'number' ? v : v && v.z)).map(v => (v > -1000 ? +v : NaN));
    if (zz.length !== n || !zz.some(isFinite)) throw new Error(T('réponse vide', 'empty answer'));
    l.topo.ign = { key: lineKey(l), d, z: zz }; saveLocal(); }
  function ignFn(l) { const g = l.topo && l.topo.ign; if (!g || g.key !== lineKey(l)) return null; const D = g.d, Z = g.z;
    return (x) => { if (x <= D[0]) return Z[0]; for (let i = 1; i < D.length; i++) if (x <= D[i]) return Z[i - 1] + (Z[i] - Z[i - 1]) * (x - D[i - 1]) / (D[i] - D[i - 1]); return Z.at(-1); }; }
  function drawProfile() { const cv = $('#cprof'), l = st.proj.lines[st.map.sel], msg = $('#profmsg'); if (!cv) return;
    const say = (t) => { cv.style.height = '0px'; if (msg) { msg.innerHTML = t; const b = $('#ignRetry', msg); if (b) b.onclick = () => { l._ignTry = false; l._ignErr = null; drawProfile(); }; } };
    if (!l) return say(T('Choisissez ou tracez une ligne.', 'Choose or draw a line.')); fixLine(l); if (msg) msg.textContent = '';
    const L = lineLen(l), mode = l.topo.mode; let ground = null, src = '';
    if (coveredByDEM(l)) { ground = (d) => demAt(...lineAt(l, Math.min(L, Math.max(0, d)))); src = T('LiDAR HD IGN (dalle chargée)', 'IGN LiDAR HD (loaded tile)'); }
    else if (ignFn(l)) { ground = ignFn(l); src = T('IGN RGE ALTI (service en ligne)', 'IGN RGE ALTI (online service)'); }
    else if (mode === 'lidar' && !ignBlocked() && !l._ignTry) { l._ignTry = true; say(T('Altitude IGN en cours de chargement…', 'Loading IGN elevation…'));
      fetchIGNProfile(l).then(() => { l._ignTry = false; drawProfile(); }).catch((e) => { l._ignErr = e.message; drawProfile(); }); return; }
    const tf = topoFn(l), S0 = l.sensors, off = mode === 'rel' ? ((ground ? ground(0) : demAt(l.e0, l.n0)) || 0) - (tf ? tf(0) : 0) : 0;
    if (!ground && !(tf && mode !== 'lidar')) {
      return say(`<b>${T('Pas de topographie pour cette ligne.', 'No topography for this line.')}</b> ${mode === 'lidar' ? (ignBlocked() ? T('La dalle LiDAR chargée ne couvre pas la ligne, et l\'altitude IGN en ligne n\'est disponible que sur la version du site.', 'The loaded LiDAR tile does not cover the line, and online IGN elevation is only available on the website version.') : T('La dalle LiDAR chargée ne couvre pas la ligne et le service d\'altitude IGN n\'a pas répondu', 'The loaded LiDAR tile does not cover the line and the IGN elevation service did not answer') + (l._ignErr ? ` (${esc(l._ignErr)})` : '') + ` <button class="chip" id="ignRetry">${T('réessayer', 'retry')}</button>.`) : ''}
        ${T('Sinon, dans la fiche de la ligne, « Topographie » : tapez les altitudes mesurées, des hauteurs relatives (niveau, décamètre), ou importez un scan 3-D du téléphone.', 'Otherwise, in the line card, « Topography »: type measured elevations, relative heights (level, tape), or import a 3-D phone scan.')}`); }
    const xs = [], zs = [], n = Math.max(2, Math.round(L / 0.5)); if (ground) for (let i = 0; i <= n; i++) { const d = i / n * L; xs.push(d); zs.push(ground(d)); }
    const pts = tf && mode !== 'lidar' ? l.topo.pts.map(([d, z]) => [d, z + off]) : [];
    const ok = [...zs.filter(isFinite), ...pts.map(p => p[1])]; if (!ok.length) return say(T('Pas d\'altitude utilisable.', 'No usable elevation.'));
    cv.style.height = ''; const z0 = Math.min(...ok), z1 = Math.max(...ok), pad = Math.max(1, (z1 - z0) * 0.2);
    const F = frame(cv, { x: [0, Math.max(L, ...pts.map(p => p[0]))], y: [z0 - pad, z1 + pad], aspect: 0.22, xl: T('distance le long de la ligne ' + l.name + ' (m)', 'distance along line ' + l.name + ' (m)'), yl: 'z (m)' }); F.axes(); F.clip();
    if (ground) { F.g.strokeStyle = '#ff5c8a'; F.g.lineWidth = 2; F.g.beginPath(); let first = true; xs.forEach((x, i) => { if (isFinite(zs[i])) { F.g[first ? 'moveTo' : 'lineTo'](F.X(x), F.Y(zs[i])); first = false; } }); F.g.stroke(); }
    if (pts.length) { F.g.fillStyle = '#2b5c9e'; for (const [d, z] of pts) { F.g.beginPath(); F.g.arc(F.X(d), F.Y(z), 3, 0, 7); F.g.fill(); } }
    const zSens = (d) => (tf && mode !== 'lidar' ? tf(d) + off : ground ? ground(d) : NaN);
    F.g.fillStyle = F.ink; for (let i = 0; i < S0.n; i++) { const d = S0.x0 + i * S0.dx, z = zSens(d); F.g.fillText('▼', F.X(d) - 4, (isFinite(z) ? F.Y(z) : F.Y(z0)) - 2); }
    for (const r of l.log) if (isFinite(r.x)) { F.g.fillStyle = '#ff5c8a'; F.g.fillText('★', F.X(r.x) - 4, F.Tp + 12); }
    F.g.restore();
    if (msg) msg.textContent = (ground ? `${T('trait rose', 'pink line')} : ${src}` : '') + (pts.length ? `${ground ? ' · ' : ''}${T('points bleus : altitudes de la fiche', 'blue dots: elevations from the line card')}` : '') + ` · ▼ ${T('capteurs', 'sensors')} · ★ ${T('tirs du carnet', 'shots from the log')}`; }

  // ================================================================== SEISMIC
  const curShot = () => st.seis.shots[st.seis.cur];
  const getPicks = (k) => { const s = st.seis.shots[k]; return st.seis.picks[s.name] || (st.seis.picks[s.name] = new Array(s.ntr).fill(NaN)); };
  const isDead = (k, i) => !!(st.seis.dead[st.seis.shots[k].name] || {})[i];
  const procCache = new Map();
  function pickTrace(k, i) {   // processed trace with the masked (muted) windows set to zero: used for automatic picking
    const s = st.seis.shots[k], y = procTrace(k, i), M = (st.seis.mutes[s.name] || []).filter(m => s.recX[i] >= Math.min(m.x0, m.x1) && s.recX[i] <= Math.max(m.x0, m.x1)); if (!M.length) return y;
    const z = Float32Array.from(y); for (const m of M) { const a = Math.max(0, Math.floor(Math.min(m.t0, m.t1) / 1000 / s.dt)), b = Math.min(z.length, Math.ceil(Math.max(m.t0, m.t1) / 1000 / s.dt)); z.fill(0, a, b); } return z; }
  function rawMuted(k, i) {   // raw trace (no display filter / AGC) with the masked windows set to zero: input of the FWI
    const s = st.seis.shots[k], z = Float32Array.from(s.traces[i]); for (const m of (st.seis.mutes[s.name] || [])) if (s.recX[i] >= Math.min(m.x0, m.x1) && s.recX[i] <= Math.max(m.x0, m.x1)) { const a = Math.max(0, Math.floor(Math.min(m.t0, m.t1) / 1000 / s.dt)), b = Math.min(z.length, Math.ceil(Math.max(m.t0, m.t1) / 1000 / s.dt)); z.fill(0, a, b); } return z; }
  function procTrace(k, i) { const s = st.seis.shots[k], p = st.seis.proc, key = `${s.name}|${i}|${p.f1}|${p.f2}|${p.agc}`; if (procCache.has(key)) return procCache.get(key);
    const y = TSEIS.process(s.traces[i], s.dt, { f1: p.f1, f2: p.f2, agc: p.agc / 1000 }); procCache.set(key, y); if (procCache.size > 2000) procCache.delete(procCache.keys().next().value); return y; }
  function renderSeis() {
    const S = st.seis, s = curShot(), P = S.proc, Tm = S.tomo;
    const md = (k, fr, en) => `<button data-sm="${k}" aria-pressed="${S.mode === k}">${T(fr, en)}</button>`;
    $('#ctl').innerHTML = `<h2>${T('Sismique réfraction', 'Refraction seismic')}</h2>${s ? '' : dropHTML()}
      ${s ? `<div class="f"><label>${T('Tir', 'Shot')} (${S.cur + 1}/${S.shots.length}) — ${T('flèches ← → du clavier', 'keyboard ← →')}</label><select id="shot">${S.shots.map((x, k) => `<option value="${k}" ${k === S.cur ? 'selected' : ''}>${esc(x.name.split('/').slice(-2).join('/'))} · x<sub>s</sub>=${x.sx} m · ${x.time.slice(0, 8)}</option>`).join('')}</select></div>
      <div class="two"><div class="f"><label>${T('position du tir x<sub>s</sub> (m)', 'shot position x<sub>s</sub> (m)')}</label><input id="sx" type="number" step="0.1" value="${s.sx}"></div><div class="f"><label>${T('premier géophone / pas (m)', 'first geophone / step (m)')}</label><div class="row"><input id="rx0" type="number" step="0.1" value="${s.recX[0]}" style="width:48%"><input id="rdx" type="number" step="0.1" value="${s.recX[1] - s.recX[0]}" style="width:48%"></div></div></div>
      <p class="hint">${T('Lu dans l\'en-tête SEG-2 ; corrigez si besoin (appliqué à ce tir, ou à tous avec le bouton).', 'Read from the SEG-2 header; correct if needed (this shot, or all with the button).')} <button class="chip" id="geoall">${T('géométrie → tous les tirs', 'geometry → all shots')}</button></p>
      <div class="f"><label>${T('Ligne de terrain de ces tirs', 'Field line of these shots')}</label><select id="sline"><option value="">—</option>${st.proj.lines.map(l => `<option ${l.name === S.line ? 'selected' : ''}>${esc(l.name)}</option>`).join('')}</select></div>
      <div class="row"><button class="btn alt" id="geoLine" ${seisLine() ? '' : 'disabled'}>${T('capteurs ← ligne', 'sensors ← line')}</button><button class="btn alt" id="geoLog" ${seisLine() && seisLine().log && seisLine().log.length ? '' : 'disabled'}>${T('tirs ← carnet', 'shots ← log')}</button><button class="btn alt" id="geoEst">${T('estimer les tirs', 'estimate the shots')}</button></div>
      <h3>${T('Affichage et filtre', 'Display and filter')}</h3>
      <div class="three"><div class="f"><label>f1 (Hz)</label><input id="f1" type="number" value="${P.f1}"></div><div class="f"><label>f2 (Hz)</label><input id="f2" type="number" value="${P.f2}"></div><div class="f"><label>AGC (ms)</label><input id="agc" type="number" value="${P.agc}"></div></div>
      <div class="three"><div class="f"><label>${T('gain', 'gain')}</label><input id="scale" type="number" step="0.1" value="${P.scale}"></div><div class="f"><label>t<sub>max</sub> (ms)</label><input id="tmax" type="number" value="${Math.round(P.tmax * 1000)}"></div><div class="f"><label>${T('tracé', 'plot')}</label><select id="disp"><option value="wig" ${P.disp === 'wig' ? 'selected' : ''}>wiggle</option><option value="vd" ${P.disp === 'vd' ? 'selected' : ''}>${T('densité', 'density')}</option></select></div></div>
      <h3>${T('Clic sur les traces', 'Click on the traces')}</h3>
      <div class="mode">${md('pick', 'pointer', 'pick')}${md('unpick', 'dépointer', 'unpick')}${md('guide', 'guide → auto', 'guide → auto')}${md('dead', 'trace morte', 'dead trace')}${md('mute', 'masquer (rectangle)', 'mask (rectangle)')}</div>
      <label class="row hint"><input type="checkbox" id="snap" ${S.snap ? 'checked' : ''}> ${T('aide au pointé (AIC) dans ±', 'picking aid (AIC) within ±')} <input id="win" type="number" value="${S.win}" style="width:56px"> ms</label>
      <p class="hint">${({ pick: T('Cliquez sur la première arrivée de chaque trace (clic glissé : plusieurs traces).', 'Click on the first arrival of each trace (drag: several traces).'), unpick: T('Cliquez une trace pour effacer son pointé.', 'Click a trace to delete its pick.'), guide: T('Cliquez 2 points ou plus le long des premières arrivées, puis « pointer le long du guide » : l\'AIC cherche l\'arrivée près du guide sur chaque trace.', 'Click 2 or more points along the first arrivals, then « pick along the guide »: AIC looks for the onset near the guide on every trace.'), dead: T('Cliquez une trace pour l\'exclure (bruit, géophone débranché).', 'Click a trace to exclude it (noise, unplugged geophone).'), mute: T('Glissez un rectangle sur une zone à masquer (bruit) ; clic droit dans un rectangle : l\'enlever.', 'Drag a rectangle over a zone to mask (noise); right-click inside one: remove it.') })[S.mode]}</p>
      ${S.mode === 'guide' ? `<div class="row"><button class="btn" id="gauto" ${S.guide.length < 2 ? 'disabled' : ''}>${T('pointer le long du guide', 'pick along the guide')}</button><button class="btn alt" id="gclr">${T('effacer le guide', 'clear guide')}</button><button class="btn alt" id="gall">${T('même guide → tous les tirs', 'same guide → all shots')}</button></div>` : ''}
      <div class="row"><button class="btn alt" id="pclr">${T('effacer les pointés du tir', 'clear this shot\'s picks')}</button></div>` : ''}
      <h2>${T('Tomographie des temps d\'arrivée', 'Travel-time tomography')}</h2>
      <div class="three"><div class="f"><label>${T('maille (m)', 'cell (m)')}</label><input id="tdx" type="number" step="0.5" value="${Tm.dx}"></div><div class="f"><label>${T('profondeur (m)', 'depth (m)')}</label><input id="tdep" type="number" value="${Tm.depth}"></div><div class="f"><label>${T('itérations', 'iterations')}</label><input id="tit" type="number" value="${Tm.iters}"></div></div>
      <div class="two"><div class="f"><label>${T('v en surface (m/s)', 'v at surface (m/s)')}</label><input id="vtop" type="number" value="${Tm.vtop}"></div><div class="f"><label>${T('v au fond (m/s)', 'v at depth (m/s)')}</label><input id="vbot" type="number" value="${Tm.vbot}"></div></div>
      <div class="three"><div class="f"><label>${T('lissage λ', 'smoothing λ')}</label><input id="lam" type="number" value="${Tm.lam}"></div><div class="f"><label>${T('poids vertical', 'vertical weight')}</label><input id="zw" type="number" step="0.05" value="${Tm.zw}"></div><div class="f"><label>${T('erreur pointé (ms)', 'pick error (ms)')}</label><input id="psig" type="number" step="0.5" value="${Tm.sigma}"></div></div>
      <details ${Tm.paint ? 'open' : ''} id="dprior"><summary>${T('Dessiner un a priori sur le modèle (zone humide, couche, mur…)', 'Draw a prior on the model (wet zone, layer, wall…)')}</summary>
        <div class="mode" style="margin-top:6px"><button data-tp="1" aria-pressed="${Tm.paint}">${T('pinceau actif', 'brush on')}</button>${[1, 2, 4, 8].map(n => `<button data-pen="${n}" aria-pressed="${Tm.pen === n}">${n}</button>`).join('')}<button data-pen="0" aria-pressed="${Tm.pen === 0}">${T('gomme', 'eraser')}</button></div>
        <div class="two"><div class="f"><label>${T('vitesse a priori (m/s)', 'prior velocity (m/s)')}</label><input id="pval" type="number" value="${Tm.pval}"></div><div class="f"><label>${T('confiance', 'confidence')}</label><select id="pconf">${[[0.3, T('faible', 'low')], [1, T('moyenne', 'medium')], [3, T('forte', 'strong')]].map(([v, l]) => `<option value="${v}" ${+Tm.pconf === v ? 'selected' : ''}>${l}</option>`).join('')}</select></div></div>
        <label class="row hint"><input type="checkbox" id="pstart" ${Tm.priorStart !== false ? 'checked' : ''}> ${T('aussi comme modèle de départ', 'also as starting model')}</label>
        <button class="btn alt" id="pclear">${T('effacer l\'a priori', 'clear the prior')}</button></details>
      <label class="row hint"><input type="checkbox" id="rays" ${Tm.rays ? 'checked' : ''}> ${T('afficher les rais', 'show rays')}</label>
      <label class="row hint"><input type="checkbox" id="utopo" ${Tm.useTopo ? 'checked' : ''} ${topoFn(seisLine()) ? '' : 'disabled'}> ${T('topographie de la ligne', 'line topography')} ${topoFn(seisLine()) ? '' : T('(choisissez une ligne avec topo)', '(choose a line with topography)')}</label>
      <h3>${T('Essayer un modèle à la main', 'Try a model by hand')}</h3>
      <p class="hint">${T('Dessinez le modèle que vous imaginez (pinceau ci-dessus, « confiance » sans effet ici), puis calculez les temps qu\'il prédit : ils s\'affichent en pointillés sur les tirs et les hodochrones, avec l\'écart RMS aux pointés. Corrigez le dessin jusqu\'à ce que ça colle — sans inversion.', 'Draw the model you have in mind (brush above, « confidence » has no effect here), then compute the times it predicts: they appear dashed on the shots and the travel-time curves, with the RMS misfit to the picks. Fix the drawing until it fits — no inversion.')}</p>
      <div class="row"><button class="btn alt" id="tsim">${T('simuler les temps de ce modèle', 'simulate the times of this model')}</button><label class="row hint"><input type="checkbox" id="tlive" ${Tm.live ? 'checked' : ''}> ${T('recalculer après chaque coup de pinceau', 'recompute after each brush stroke')}</label></div>
      <div class="row"><button class="btn" id="tgo" ${Tm.busy ? 'disabled' : ''}>${T('Lancer la tomographie', 'Run the tomography')}</button><button class="btn alt" id="tstop" ${Tm.busy ? '' : 'disabled'}>stop</button></div>
      <div class="status" id="tstat">${esc(Tm.msg || '')}</div>
      ${fwiCtl()}`;
    const nP = S.shots.reduce((a, x, k) => a + getPicks(k).filter(isFinite).length, 0);
    $('#view').innerHTML = s ? `<div class="card"><h4>${T('Tir', 'Shot')} ${esc(s.name.split('/').pop())} — ${T('source', 'source')} ${s.sx} m, ${s.ntr} ${T('traces', 'traces')}, Δt = ${s.dt * 1e3} ms, ${s.date} ${s.time.slice(0, 8)}, stack ${s.stack}
        <span class="row">${pngBtn('cg', 'tir_' + fileNum(s.name))}</span></h4><canvas id="cg" oncontextmenu="return false"></canvas></div>
      ${S.est ? `<div class="card"><h4>${T('Position des tirs : notée et estimée depuis les premières arrivées', 'Shot positions: noted and estimated from the first arrivals')} <span class="row"><button class="btn alt" id="estAll">${T('utiliser toutes les estimations', 'use all estimates')}</button><button class="btn alt" id="estClose">✕</button></span></h4>
        <div class="scroll"><table class="t"><tr><th>${T('fichier', 'file')}</th><th>${T('notée (m)', 'noted (m)')}</th><th>${T('estimée (m)', 'estimated (m)')}</th><th>Δ (m)</th><th>v ${T('proche', 'near')} (m/s)</th><th>RMS (ms)</th><th></th></tr>
        ${S.est.map(e => { const d = e.est ? e.est.xs - e.noted : NaN, dx = Math.abs(S.shots[e.k].recX[1] - S.shots[e.k].recX[0]), bad = Math.abs(d) > dx / 2; return `<tr><td>${esc(e.name.split('/').pop())}${S.shots[e.k].logNote ? ' <small class="k">' + esc(S.shots[e.k].logNote) + '</small>' : ''}</td><td>${fmt(e.noted)}</td><td>${e.est ? fmt(e.est.xs, 4) + (e.est.auto ? ' <small class="k">(auto)</small>' : '') : '—'}</td><td class="${bad ? 'warn' : ''}">${isFinite(d) ? d.toFixed(2) : '—'}${bad ? ' ⚠' : ''}</td><td>${e.est ? Math.round(e.est.v) : '—'}</td><td>${e.est ? (e.est.rms * 1e3).toFixed(1) : '—'}</td><td>${e.est ? `<button class="chip" data-use="${e.k}">${T('utiliser', 'use')}</button>` : ''}</td></tr>`; }).join('')}</table></div>
        <p class="hint">${T('Estimation : t = t₀ + |x − x<sub>s</sub>| / v ajusté sur les traces proches (≤ 20 m) des pointés (ou d\'un pointé automatique grossier, « auto »). ⚠ : écart de plus d\'un demi-pas : vérifier le carnet, le tir a peut-être été décalé. L\'estimation est un contrôle, pas une vérité : à côté d\'un bout de ligne elle est mal contrainte.', 'Estimate: t = t₀ + |x − x<sub>s</sub>| / v fitted on near traces (≤ 20 m) of the picks (or of a rough automatic pick, « auto »). ⚠: more than half a step off: check the log, the shot may have been moved. The estimate is a check, not the truth: near a line end it is poorly constrained.')}</p></div>` : ''}
      <div class="card"><h4>${T('Hodochrones : tous les pointés', 'Travel-time curves: all picks')} (${nP}) <span class="row"><button class="btn alt" id="xvs">.vs</button><button class="btn alt" id="xsgt">.sgt</button><button class="btn alt" id="xcsv">CSV</button>${pngBtn('chod', 'hodochrones')}</span></h4><canvas id="chod"></canvas>
        <p class="hint">${T('Clic sur une courbe : aller à ce tir. Après la tomographie, les temps calculés sont en pointillés : un pointé loin de sa courbe est suspect.', 'Click a curve: go to that shot. After the tomography, computed times are dashed: a pick far from its curve is suspicious.')}</p></div>
      <div class="card"><h4>${T('Modèle de vitesse', 'Velocity model')} <span class="row" id="tleg"></span><span class="row"><button class="btn alt" id="xmod">CSV</button>${pngBtn('cmod', 'tomo_vitesse')}</span></h4><canvas id="cmod"></canvas><p class="hint" id="tinfo"></p></div>
      <div class="card"><h4>${T('Convergence', 'Convergence')} ${pngBtn('cconv', 'tomo_convergence')}</h4><canvas id="cconv"></canvas></div>
      ${fwiView()}` : `<div class="card"><p>${T('Chargez des tirs SEG-2 (bouton à gauche ou onglet « Site et manips »).', 'Load SEG-2 shots (button on the left or « Site and surveys » tab).')}</p></div>`;
    bindDrop(); if (!s) return bindTomo();
    const num = (id, f) => { const el = $('#' + id); if (el) el.onchange = () => { f(+el.value); saveLocal(); }; };
    $('#shot').onchange = (e) => { S.cur = +e.target.value; S.guide = []; renderSeis(); };
    num('sx', v => { s.sx = v; renderSeis(); }); num('rx0', v => { const d = s.recX[1] - s.recX[0]; s.recX = s.recX.map((_, i) => v + i * d); renderSeis(); }); num('rdx', v => { const x0 = s.recX[0]; s.recX = s.recX.map((_, i) => x0 + i * v); renderSeis(); });
    $('#sline').onchange = (e) => { S.line = e.target.value; saveLocal(); renderSeis(); };
    if ($('#geoLine')) $('#geoLine').onclick = () => { const l = fixLine(seisLine()), S0 = l.sensors; let n = 0; for (const x of S.shots) if (x.ntr === S0.n || S0.kind === 'geo-3c') { x.recX = x.recX.map((_, i) => +(S0.x0 + (S0.kind === 'geo-3c' ? Math.floor(i / 3) : i) * S0.dx).toFixed(3)); n++; } saveLocal(); status2(`${n} ${T('tirs mis à jour', 'shots updated')}`); renderSeis(); };
    if ($('#geoLog')) $('#geoLog').onclick = () => { const l = seisLine(); let n = 0; const base = (f) => String(f || '').split(/[\\/]/).pop().replace(/\.\w+$/, '').toLowerCase();
      for (const x of S.shots) { const r = l.log.find(q => base(q.file) === base(x.name)); if (r && isFinite(r.x) && r.x !== null) { x.sx = r.x; x.logNote = r.note; n++; } } saveLocal(); status2(`${n} ${T('positions de tir prises dans le carnet', 'shot positions taken from the log')}`); renderSeis(); };
    $('#geoEst').onclick = () => { S.est = S.shots.map((x, k) => { const p = getPicks(k).map((t, i) => (isDead(k, i) ? NaN : t)); let r = TSEIS.estimateSource(x.recX, p, x.sx, { span: 3 * Math.abs(x.recX[1] - x.recX[0]) });
        if (!r) { const q = x.recX.map((rx, i) => { if (isDead(k, i)) return NaN; const y = pickTrace(k, i); return TSEIS.firstBreak(y, x.dt, 0, Math.min(0.08, x.ns * x.dt), 0.3); }); r = TSEIS.estimateSource(x.recX, q, x.sx, { span: 3 * Math.abs(x.recX[1] - x.recX[0]) }); if (r) r.auto = true; }
        return { k, name: x.name, noted: x.sx, est: r }; }); renderSeis(); };
    $('#geoall').onclick = () => { for (const x of S.shots) if (x.ntr === s.ntr) x.recX = s.recX.slice(); saveLocal(); renderSeis(); };
    num('f1', v => { P.f1 = v; drawGather(); }); num('f2', v => { P.f2 = v; drawGather(); }); num('agc', v => { P.agc = v; drawGather(); }); num('scale', v => { P.scale = v; drawGather(); }); num('tmax', v => { P.tmax = v / 1000; drawGather(); });
    $('#disp').onchange = (e) => { P.disp = e.target.value; drawGather(); };
    for (const b of $$('[data-sm]')) b.onclick = () => { S.mode = b.dataset.sm; renderSeis(); };
    $('#snap').onchange = (e) => { S.snap = e.target.checked; }; num('win', v => { S.win = v; });
    if ($('#gauto')) { $('#gauto').onclick = () => { guidePick(S.cur); drawGather(); drawHodo(); }; $('#gclr').onclick = () => { S.guide = []; renderSeis(); }; $('#gall').onclick = () => { S.shots.forEach((_, k) => guidePick(k, true)); drawGather(); drawHodo(); status2(T('guide appliqué à tous les tirs (décalé avec la position du tir)', 'guide applied to all shots (shifted with the shot position)')); }; }
    $('#pclr').onclick = () => { S.picks[s.name] = new Array(s.ntr).fill(NaN); saveLocal(); drawGather(); drawHodo(); };
    $('#xvs').onclick = () => download(`${slug()}_pointes.vs`, TIO.writeVS(pickShots(), s.recX[1] - s.recX[0]), 'text/plain');
    $('#xsgt').onclick = () => download(`${slug()}_pointes.sgt`, TIO.writeSGT(pickShots()), 'text/plain');
    $('#xcsv').onclick = () => download(`${slug()}_pointes.csv`, 'shot_file;x_source_m;x_receiver_m;t_ms\n' + S.shots.flatMap((x, k) => getPicks(k).map((t, i) => isFinite(t) && !isDead(k, i) ? `${x.name};${x.sx};${x.recX[i]};${(t * 1e3).toFixed(3)}` : null).filter(Boolean)).join('\n'), 'text/csv');
    document.onkeydown = (e) => { if (st.tab !== 'seis' || /input|select|textarea/i.test(document.activeElement.tagName)) return; if (e.key === 'ArrowRight' && S.cur < S.shots.length - 1) { S.cur++; S.guide = []; renderSeis(); } if (e.key === 'ArrowLeft' && S.cur > 0) { S.cur--; S.guide = []; renderSeis(); } };
    for (const b of $$('[data-use]')) b.onclick = () => { const e = S.est.find(q => q.k === +b.dataset.use); S.shots[e.k].sx = e.est.xs; e.noted = e.est.xs; saveLocal(); renderSeis(); };
    if ($('#estAll')) { $('#estAll').onclick = () => { for (const e of S.est) if (e.est) { S.shots[e.k].sx = e.est.xs; e.noted = e.est.xs; } saveLocal(); renderSeis(); }; $('#estClose').onclick = () => { S.est = null; renderSeis(); }; }
    drawGather(); drawHodo(); bindTomo(); drawModel(); drawConv(); bindFWI(); drawFWI();
  }
  const seisLine = () => (st.seis.line ? lineByName(st.seis.line) : null);
  const status2 = (m) => { const e = $('#tstat'); if (e) e.textContent = m; };
  const slug = () => (st.proj.name || 'projet').replace(/[^\w-]+/g, '_');
  function pickShots() { return st.seis.shots.map((s, k) => ({ sx: s.sx, rx: s.recX.slice(), t: getPicks(k).map((t, i) => isFinite(t) && !isDead(k, i) ? t * 1e3 : NaN) })); }
  function drawGather() {
    const S = st.seis, s = curShot(), P = S.proc, cv = $('#cg'); if (!cv || !s) return;
    const xs = s.recX, dxr = Math.abs(xs[1] - xs[0]) || 1, xr = [Math.min(...xs, s.sx) - dxr, Math.max(...xs, s.sx) + dxr], tmax = Math.min(P.tmax, s.ns * s.dt);
    const F = frame(cv, { x: xr, y: [0, tmax * 1e3], flipY: true, aspect: 0.62, xl: T('position (m)', 'position (m)'), yl: 't (ms)' }), { g, X, Y } = F;
    const ys = s.traces.map((_, i) => procTrace(S.cur, i)), nsMax = Math.min(s.ns, Math.ceil(tmax / s.dt));
    const muted = S.mutes[s.name] || [];
    const isMut = (i, t) => muted.some(m => xs[i] >= Math.min(m.x0, m.x1) && xs[i] <= Math.max(m.x0, m.x1) && t >= Math.min(m.t0, m.t1) && t <= Math.max(m.t0, m.t1));
    F.clip();
    ys.forEach((y, i) => { let mx = 0; for (let k = 0; k < nsMax; k++) mx = Math.max(mx, Math.abs(y[k])); const a = P.scale * dxr * 0.5 / (mx || 1), dead = isDead(S.cur, i);
      if (P.disp === 'vd') { const w = Math.abs(X(xs[i] + dxr / 2) - X(xs[i] - dxr / 2)); for (let k = 0; k < nsMax; k++) { let v = isMut(i, k * s.dt * 1e3) ? 0 : y[k] / (mx || 1) * P.scale; v = Math.max(-1, Math.min(1, v)); const c = v > 0 ? [255, 255 * (1 - v), 255 * (1 - v)] : [255 * (1 + v), 255 * (1 + v), 255]; g.fillStyle = `rgb(${c[0] | 0},${c[1] | 0},${c[2] | 0})`; g.fillRect(X(xs[i]) - w / 2, Y(k * s.dt * 1e3), w + 0.5, Math.abs(Y(s.dt * 1e3) - Y(0)) + 0.5); } return; }
      g.strokeStyle = dead ? '#999' : F.ink; g.lineWidth = 0.8; g.beginPath();
      for (let k = 0; k < nsMax; k++) { const t = k * s.dt * 1e3, v = isMut(i, t) ? 0 : Math.max(-dxr * 0.9, Math.min(dxr * 0.9, y[k] * a)); g[k ? 'lineTo' : 'moveTo'](X(xs[i] + v), Y(t)); } g.stroke();
      if (!dead) { g.fillStyle = 'rgba(30,30,30,0.55)'; g.beginPath(); g.moveTo(X(xs[i]), Y(0)); for (let k = 0; k < nsMax; k++) { const t = k * s.dt * 1e3, v = isMut(i, t) ? 0 : Math.max(0, Math.min(dxr * 0.9, y[k] * a)); g.lineTo(X(xs[i] + v), Y(t)); } g.lineTo(X(xs[i]), Y(tmax * 1e3)); g.closePath(); g.fill(); }
      if (dead) { g.strokeStyle = '#d33'; g.lineWidth = 2; g.beginPath(); g.moveTo(X(xs[i]) - 6, Y(0) + 4); g.lineTo(X(xs[i]) + 6, Y(0) + 16); g.moveTo(X(xs[i]) + 6, Y(0) + 4); g.lineTo(X(xs[i]) - 6, Y(0) + 16); g.stroke(); } });
    for (const m of muted) { g.fillStyle = 'rgba(255,92,138,0.18)'; g.strokeStyle = '#ff5c8a'; g.lineWidth = 1; const x0 = X(Math.min(m.x0, m.x1)), x1 = X(Math.max(m.x0, m.x1)), y0 = Y(Math.min(m.t0, m.t1)), y1 = Y(Math.max(m.t0, m.t1)); g.fillRect(x0, y0, x1 - x0, y1 - y0); g.strokeRect(x0, y0, x1 - x0, y1 - y0); }
    // shot marker
    g.fillStyle = '#ff5c8a'; g.font = '16px system-ui'; g.textAlign = 'center'; g.fillText('★', X(s.sx), Y(0) + 14);
    // computed times from the tomography
    const R = S.tomo.result; if (R && R.tcalcByShot && R.tcalcByShot[s.name]) { g.strokeStyle = '#2b5c9e'; g.setLineDash([5, 4]); g.lineWidth = 2; g.beginPath(); let first = true; xs.forEach((x, i) => { const t = R.tcalcByShot[s.name][i]; if (isFinite(t)) { g[first ? 'moveTo' : 'lineTo'](X(x), Y(t * 1e3)); first = false; } }); g.stroke(); g.setLineDash([]); }
    // picks
    const p = getPicks(S.cur); g.strokeStyle = '#e11d48'; g.lineWidth = 2.5; p.forEach((t, i) => { if (!isFinite(t)) return; const x = X(xs[i]), y = Y(t * 1e3); g.beginPath(); g.moveTo(x - 9, y); g.lineTo(x + 9, y); g.stroke(); });
    // guide
    if (S.guide.length) { g.strokeStyle = '#16a34a'; g.lineWidth = 2; g.beginPath(); S.guide.forEach(([x, t], k) => g[k ? 'lineTo' : 'moveTo'](X(x), Y(t * 1e3))); g.stroke(); S.guide.forEach(([x, t]) => { g.fillStyle = '#16a34a'; g.beginPath(); g.arc(X(x), Y(t * 1e3), 4, 0, 7); g.fill(); }); }
    g.restore(); F.axes();
    // interactions
    const near = (px) => { let best = 0; xs.forEach((x, i) => { if (Math.abs(X(x) - px) < Math.abs(X(xs[best]) - px)) best = i; }); return best; };
    const D = st.seis; // drag state survives the redraws (handlers are rebuilt on each draw)
    const pickAt = (px, py) => { const i = near(px), t = F.iy(py) / 1000; if (isDead(S.cur, i)) return; let tt = t;
      if (S.snap) { const w = S.win / 1000, k = TSEIS.aic(pickTrace(S.cur, i), Math.round((t - w) / s.dt), Math.round((t + w) / s.dt)); tt = k * s.dt; }
      getPicks(S.cur)[i] = tt; };
    cv.onpointerdown = (e) => { const r = cv.getBoundingClientRect(), px = e.clientX - r.left, py = e.clientY - r.top;
      if (e.button === 2 && S.mode === 'mute') { const x = F.ix(px), t = F.iy(py); S.mutes[s.name] = muted.filter(m => !(x >= Math.min(m.x0, m.x1) && x <= Math.max(m.x0, m.x1) && t >= Math.min(m.t0, m.t1) && t <= Math.max(m.t0, m.t1))); saveLocal(); drawGather(); return; }
      if (S.mode === 'pick') { pickAt(px, py); D._down = { pick: true }; cv.setPointerCapture(e.pointerId); drawGather(); }
      else if (S.mode === 'unpick') { getPicks(S.cur)[near(px)] = NaN; saveLocal(); drawGather(); drawHodo(); }
      else if (S.mode === 'dead') { const i = near(px), d = st.seis.dead[s.name] = st.seis.dead[s.name] || {}; d[i] = !d[i]; saveLocal(); drawGather(); drawHodo(); }
      else if (S.mode === 'guide') { S.guide.push([F.ix(px), F.iy(py) / 1000]); S.guide.sort((a, b) => a[0] - b[0]); renderSeis(); }
      else if (S.mode === 'mute') { D._down = { x0: F.ix(px), t0: F.iy(py) }; cv.setPointerCapture(e.pointerId); } };
    cv.onpointermove = (e) => { const down = D._down; if (!down) return; const r = cv.getBoundingClientRect(), px = e.clientX - r.left, py = e.clientY - r.top;
      if (down.pick) { pickAt(px, py); drawGather(); } else { drawGather(); const g2 = cv.getContext('2d'); g2.strokeStyle = '#ff5c8a'; g2.setLineDash([4, 3]); g2.strokeRect(X(down.x0), Y(down.t0), px - X(down.x0), py - Y(down.t0)); g2.setLineDash([]); } };
    cv.onpointerup = (e) => { const down = D._down; if (!down) return; const r = cv.getBoundingClientRect(), px = e.clientX - r.left, py = e.clientY - r.top;
      if (!down.pick) { (S.mutes[s.name] = S.mutes[s.name] || []).push({ x0: down.x0, x1: F.ix(px), t0: down.t0, t1: F.iy(py) }); procCache.clear(); }
      D._down = null; saveLocal(); drawGather(); drawHodo(); };
  }
  function guidePick(k, shifted = false) { const S = st.seis, s = S.shots[k]; if (S.guide.length < 2) return; const ref = curShot();
    const gx = S.guide.map(([x, t]) => [shifted ? s.sx + Math.abs(x - ref.sx) * Math.sign((x - ref.sx) || 1) : x, t]);
    // for another shot: use the guide as a function of offset |x - xs|
    const tOf = (x) => { const off = Math.abs(x - s.sx), pts = S.guide.map(([gx, t]) => [Math.abs(gx - ref.sx), t]).sort((a, b) => a[0] - b[0]);
      if (!shifted) { const q = S.guide; if (x <= q[0][0]) return q[0][1] + (q[1][1] - q[0][1]) / (q[1][0] - q[0][0]) * (x - q[0][0]); for (let j = 1; j < q.length; j++) if (x <= q[j][0]) return q[j - 1][1] + (q[j][1] - q[j - 1][1]) * (x - q[j - 1][0]) / (q[j][0] - q[j - 1][0]); const n = q.length; return q[n - 1][1] + (q[n - 1][1] - q[n - 2][1]) / (q[n - 1][0] - q[n - 2][0]) * (x - q[n - 1][0]); }
      if (off <= pts[0][0]) return pts[0][1] * off / (pts[0][0] || 1); for (let j = 1; j < pts.length; j++) if (off <= pts[j][0]) return pts[j - 1][1] + (pts[j][1] - pts[j - 1][1]) * (off - pts[j - 1][0]) / ((pts[j][0] - pts[j - 1][0]) || 1); const n = pts.length; return pts[n - 1][1] + (pts[n - 1][1] - pts[Math.max(0, n - 2)][1]) / ((pts[n - 1][0] - pts[Math.max(0, n - 2)][0]) || 1) * (off - pts[n - 1][0]); };
    const p = getPicks(k), w = S.win / 1000; void gx;
    s.recX.forEach((x, i) => { if (isDead(k, i)) return; const t = tOf(x); if (!(t > 0)) return; const y = pickTrace(k, i); const j = TSEIS.aic(y, Math.round((t - w) / s.dt), Math.round((t + w) / s.dt)); p[i] = j * s.dt; });
    saveLocal(); }
  function drawHodo() { const S = st.seis, cv = $('#chod'); if (!cv) return;
    const all = S.shots.flatMap((s, k) => getPicks(k).map((t, i) => (isFinite(t) && !isDead(k, i) ? [s.recX[i], t * 1e3] : null)).filter(Boolean)), xs = S.shots.flatMap(s => [...s.recX, s.sx]);
    const tm = Math.max(10, ...all.map(a => a[1])) * 1.08, F = frame(cv, { x: [Math.min(...xs) - 2, Math.max(...xs) + 2], y: [0, tm], flipY: true, aspect: 0.42, xl: T('position (m)', 'position (m)'), yl: 't (ms)' }), { g, X, Y } = F;
    F.clip(); const R = S.tomo.result;
    S.shots.forEach((s, k) => { const [r, gg, b] = cmap('rainbow', k / Math.max(1, S.shots.length - 1)), col = `rgb(${r | 0},${gg | 0},${b | 0})`, p = getPicks(k);
      g.strokeStyle = col; g.lineWidth = k === S.cur ? 3 : 1.2; g.beginPath(); let f = true; s.recX.forEach((x, i) => { if (isFinite(p[i]) && !isDead(k, i)) { g[f ? 'moveTo' : 'lineTo'](X(x), Y(p[i] * 1e3)); f = false; } }); g.stroke();
      if (R && R.tcalcByShot && R.tcalcByShot[s.name]) { g.setLineDash([3, 3]); g.lineWidth = 1; g.beginPath(); f = true; s.recX.forEach((x, i) => { const t = R.tcalcByShot[s.name][i]; if (isFinite(t)) { g[f ? 'moveTo' : 'lineTo'](X(x), Y(t * 1e3)); f = false; } }); g.stroke(); g.setLineDash([]); }
      g.fillStyle = col; g.fillText('★', X(s.sx) - 4, Y(0) + 12); });
    g.restore(); F.axes();
    cv.onclick = (e) => { const r = cv.getBoundingClientRect(), x = F.ix(e.clientX - r.left), t = F.iy(e.clientY - r.top) / 1000; let best = -1, bd = Infinity;
      S.shots.forEach((s, k) => getPicks(k).forEach((tt, i) => { if (!isFinite(tt)) return; const d = Math.hypot((s.recX[i] - x) / 5, (tt - t) * 200); if (d < bd) { bd = d; best = k; } })); if (best >= 0) { S.cur = best; renderSeis(); } };
  }
  // ---------------- full-waveform inversion (seismic)
  function fwiCtl() { const W = st.fwi, Tm = st.seis.tomo;
    const num = (id, v, step = 'any', w = '') => `<input id="${id}" type="number" step="${step}" value="${v}" ${w ? `style="width:${w}"` : ''}>`;
    return `<h2>${T('Inversion des formes d\'onde (FWI)', 'Full-waveform inversion (FWI)')}</h2>
      <p class="hint">${T('Part du modèle de la tomographie (sinon du gradient ci-dessus) et ajuste les formes d\'onde : ', 'Starts from the tomography model (else the gradient above) and fits the waveforms: ')}${Tm.result ? '<span class="ok">' + T('modèle de tomo disponible', 'tomography model available') + '</span>' : '<span class="warn">' + T('lancez d\'abord la tomographie', 'run the tomography first') + '</span>'}.${Tm.useTopo ? ' <span class="warn">' + T('La FWI suppose une surface plane : la topo n\'y est pas encore prise en compte.', 'FWI assumes a flat surface: topography is not used there yet.') + '</span>' : ''}</p>
      <div class="two"><div class="f"><label>${T('physique', 'physics')}</label><select id="wkind"><option value="acoustic" ${W.kind === 'acoustic' ? 'selected' : ''}>${T('acoustique', 'acoustic')}</option><option value="elastic" ${W.kind === 'elastic' ? 'selected' : ''}>${T('élastique P-SV (surface libre)', 'elastic P-SV (free surface)')}</option></select></div>
        <div class="f"><label>${T('bandes (Hz), étape par étape', 'bands (Hz), stage by stage')}</label><input id="wbands" value="${esc(W.bands)}"></div></div>
      <div class="three"><div class="f"><label>${T('maille (m)', 'cell (m)')}</label>${num('wh', W.h, 0.25)}</div><div class="f"><label>${T('profondeur (m)', 'depth (m)')}</label>${num('wdep', W.depth, 1)}</div><div class="f"><label>${T('itér. / bande', 'iter. / band')}</label>${num('wit', W.iters, 1)}</div></div>
      <div class="three"><div class="f"><label>${T('tirs : 1 sur', 'shots: 1 in')}</label>${num('wev', W.every, 1)}</div><div class="f"><label>t<sub>max</sub> (ms)</label>${num('wtm', W.tmax, 10)}</div><div class="f"><label>f₀ ${T('départ', 'start')} (Hz)</label>${num('wf0', W.f0, 1)}</div></div>
      <label class="row hint"><input type="checkbox" id="wwin" ${W.win ? 'checked' : ''}> ${T('fenêtre autour des premières arrivées pointées (de −', 'window around the picked first arrivals (from −')} ${num('wpre', W.pre, 1, '52px')} ${T('à +', 'to +')} ${num('wlen', W.len, 5, '60px')} ms)</label>
      <label class="row hint"><input type="checkbox" id="w2d" ${W.to2D ? 'checked' : ''}> ${T('correction 3-D → 2-D (source ponctuelle → source linéaire)', '3-D → 2-D correction (point source → line source)')}</label>
      ${W.kind === 'elastic' ? `<div class="two"><div class="f"><label>V<sub>p</sub>/V<sub>s</sub> ${T('de départ', 'start')}</label>${num('wvpvs', W.vpvs, 0.1)}</div><div class="f"><label>${T('inverser', 'invert')}</label><select id="wboth"><option value="0" ${!W.both ? 'selected' : ''}>V<sub>p</sub></option><option value="1" ${W.both ? 'selected' : ''}>V<sub>p</sub> ${T('et', 'and')} V<sub>s</sub></option></select></div></div>` : ''}
      <div class="row"><button class="btn alt" id="wsim" ${W.busy ? 'disabled' : ''}>${T('simuler les sismogrammes du modèle (sans inverser)', 'simulate the seismograms of the model (no inversion)')}</button></div>
      <p class="hint">${T('Le modèle simulé est le résultat de la tomographie, ou le modèle que vous avez dessiné. Les sismogrammes calculés (rose) se superposent aux observés (noir).', 'The simulated model is the tomography result, or the model you drew. Computed seismograms (pink) are overlaid on the observed ones (black).')}</p>
      <div class="row"><button class="btn" id="wgo" ${W.busy ? 'disabled' : ''}>${T('Lancer la FWI', 'Run the FWI')}</button><button class="btn alt" id="wstop" ${W.busy ? '' : 'disabled'}>stop</button></div>
      <div class="status" id="wstat">${esc(W.msg)}</div>
      <p class="hint">${T('Mesure de l\'écart : corrélation normalisée trace par trace (insensible au couplage des géophones). Ondelette estimée sur les données (filtre de Wiener). Densité : loi de Gardner. Calcul dans le navigateur : ~5 à 10 s par itération en acoustique pour 8 tirs, 3 à 5 fois plus en élastique.', 'Misfit: trace-by-trace normalised correlation (insensitive to geophone coupling). Wavelet estimated from the data (Wiener filter). Density: Gardner\'s law. Computed in the browser: ~5 to 10 s per iteration in acoustic for 8 shots, 3 to 5 times more in elastic.')}</p>`; }
  function fwiView() { const W = st.fwi; if (!W.res && !W.busy) return '';
    return `<div class="card"><h4>FWI — ${W.kind === 'elastic' ? 'V<sub>p</sub>' : T('vitesse', 'velocity')} <span class="row" id="wleg"></span><span class="row"><button class="btn alt" id="xwmod">CSV</button><button class="btn alt" id="xwhist">JSON</button>${pngBtn('cwvp', 'fwi_vp')}</span></h4><canvas id="cwvp"></canvas></div>
      ${W.kind === 'elastic' ? `<div class="card"><h4>FWI — V<sub>s</sub> <span class="row" id="wleg2"></span>${pngBtn('cwvs', 'fwi_vs')}</h4><canvas id="cwvs"></canvas></div>` : ''}
      <div class="card"><h4>${T('Formes d\'onde : observées (noir) et calculées (rose), dans la fenêtre', 'Waveforms: observed (black) and computed (pink), in the window')} <span class="row"><select id="wshot"></select>${pngBtn('cwav', 'fwi_formes_onde')}</span></h4><canvas id="cwav"></canvas></div>
      <div class="card"><h4>${T('Écart (1 − corrélation moyenne)', 'Misfit (1 − mean correlation)')} ${pngBtn('cwJ', 'fwi_convergence')}</h4><canvas id="cwJ"></canvas></div>`; }
  function bindFWI() { const W = st.fwi; const on = (id, f) => { const e = $('#' + id); if (e) e.onchange = () => { f(e); saveLocal(); }; };
    on('wkind', e => { W.kind = e.value; renderSeis(); }); on('wbands', e => { W.bands = e.value; }); on('wh', e => { W.h = +e.value; }); on('wdep', e => { W.depth = +e.value; }); on('wit', e => { W.iters = +e.value; });
    on('wev', e => { W.every = Math.max(1, +e.value); }); on('wtm', e => { W.tmax = +e.value; }); on('wf0', e => { W.f0 = +e.value; }); on('wwin', e => { W.win = e.checked; }); on('wpre', e => { W.pre = +e.value; }); on('wlen', e => { W.len = +e.value; });
    on('w2d', e => { W.to2D = e.checked; }); on('wvpvs', e => { W.vpvs = +e.value; }); on('wboth', e => { W.both = e.value === '1'; });
    if ($('#wgo')) $('#wgo').onclick = runFWI; if ($('#wsim')) $('#wsim').onclick = () => runFWI(true); if ($('#wstop')) $('#wstop').onclick = () => { if (fwiWorker) fwiWorker.terminate(); fwiWorker = null; W.busy = false; W.msg += ' · ' + T('arrêté', 'stopped'); renderSeis(); };
    if ($('#xwmod')) $('#xwmod').onclick = () => { const R = W.res; if (!R) return; let s = 'x_m;depth_m;vp_m_s' + (R.par.vs ? ';vs_m_s' : '') + '\n'; for (let j = 0; j < R.nz; j++) for (let i = 0; i < R.nx; i++) { const q = i + j * R.nx; s += `${(R.x0 + i * R.h).toFixed(2)};${(j * R.h).toFixed(2)};${R.par.vp[q].toFixed(1)}${R.par.vs ? ';' + R.par.vs[q].toFixed(1) : ''}\n`; } download(`${slug()}_fwi.csv`, s, 'text/csv'); };
    if ($('#xwhist')) $('#xwhist').onclick = () => download(`${slug()}_fwi_historique.json`, JSON.stringify({ settings: { ...W, res: undefined, hist: undefined }, history: W.hist, wavelet: W.res && W.res.wavelet }, null, 1), 'application/json'); }
  let fwiWorker = null;
  function runFWI(fwdOnly) { const S = st.seis, W = st.fwi, Tm = S.tomo; if (!S.shots.length) return;
    const xs = S.shots.flatMap(s => [...s.recX, s.sx]), x0 = Math.min(...xs) - 2, x1 = Math.max(...xs) + 2, h = W.h, nx = Math.round((x1 - x0) / h) + 1, nz = Math.round(W.depth / h) + 1;
    // starting model: tomography (depth below the local surface), else the gradient
    const R = Tm.result, vp = new Float64Array(nx * nz);
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const x = x0 + i * h, z = j * h; let v;
      if (R) { const gm = R.gm, zz = Math.min((gm.nz - 1) * gm.h, z + (gm.surf ? surfDepth(gm, x) : 0)); v = 1 / TSEIS.sampleN(gm, R.slow, Math.min(gm.x0 + (gm.nx - 1) * gm.h, Math.max(gm.x0, x)), zz); }
      else { if (!runFWI._gm) { runFWI._gm = tomoGrid(); runFWI._s = startModel(runFWI._gm); } const gm = runFWI._gm, zz = Math.min((gm.nz - 1) * gm.h, z + (gm.surf ? surfDepth(gm, x) : 0)); v = 1 / TSEIS.sampleN(gm, runFWI._s, Math.min(gm.x0 + (gm.nx - 1) * gm.h, Math.max(gm.x0, x)), zz); } vp[i + j * nx] = v; }
    runFWI._gm = null;
    const start = { vp }; if (W.kind === 'elastic') start.vs = vp.map(v => v / W.vpvs);
    const shots = S.shots.map((s, k) => ({ s, k })).filter(({ k }) => k % W.every === 0).map(({ s, k }) => ({ sx: s.sx, name: s.name, recs: s.recX.map((x, i) => ({ x, i, data: rawMuted(k, i), dt: s.dt, tpick: getPicks(k)[i] })).filter(r => !isDead(k, r.i) && Math.abs(r.x - s.sx) > 0.5 && (!W.win || isFinite(r.tpick))) })).filter(sh => sh.recs.length >= 4);
    if (!shots.length) { W.msg = T('Aucun tir utilisable (pointés manquants ?).', 'No usable shot (missing picks?).'); renderSeis(); return; }
    let stages = W.bands.split(/[,;]/).map(b => b.split(/[-–]/).map(Number)).filter(b => b.length === 2 && b.every(isFinite));
    if (fwdOnly === true && stages.length) stages = [[Math.min(...stages.map(b => b[0])), Math.max(...stages.map(b => b[1]))]];
    const cfg = { kind: W.kind, nx, nz, h, x0, pad: 14, start, shots: shots.map(sh => ({ sx: sh.sx, recs: sh.recs.map(r => ({ x: r.x, data: r.data, dt: r.dt, tpick: r.tpick })) })), stages, tmax: W.tmax / 1000, iters: fwdOnly === true ? 0 : W.iters, f0: W.f0,
      window: W.win ? { pre: W.pre / 1000, len: W.len / 1000 } : null, to2D: W.to2D, invert: W.kind === 'elastic' ? (W.both ? ['vp', 'vs'] : ['vp']) : ['vp'], vmin: 80, vmax: 4000, vref: 600, smooth: 2 };
    W.busy = true; W.hist = []; W.msg = T('préparation…', 'preparing…'); W.res = { nx, nz, h, x0, par: start, shots: shots.map(sh => ({ name: sh.name, sx: sh.sx, xs: sh.recs.map(r => r.x) })) }; W.shot = 0; renderSeis();
    const base = location.href.replace(/[^/]*$/, ''), src = `importScripts('${base}tseis.js','${base}lab-engine.js','${base}tfwi.js'); onmessage = (ev) => { try { for (const r of TFWI.invert(ev.data)) { if (r.type === 'iter') postMessage({ type: 'iter', stage: r.stage, it: r.it, J: r.J, stalled: !!r.stalled, par: r.par, syn: r.syn.map(s => s.map(t => Float32Array.from(t))), obs: r.obs.map(s => s.map(t => Float32Array.from(t))), win: r.win.map(s => s.map(w => w && Float32Array.from(w))) }); else postMessage(r); } postMessage({ type: 'done' }); } catch (e) { postMessage({ type: 'error', msg: e.message + ' ' + (e.stack || '').split(String.fromCharCode(10))[1] }); } };`;
    try { if (fwiWorker) fwiWorker.terminate(); fwiWorker = new Worker(URL.createObjectURL(new Blob([src], { type: 'text/javascript' }))); }
    catch (e) { W.busy = false; W.msg = T('Calcul en arrière-plan impossible ici.', 'Background computing unavailable here.'); renderSeis(); return; }
    fwiWorker.onmessage = (ev) => { const r = ev.data;
      if (r.type === 'stage') { W.res.dt = r.dt; W.res.wavelet = r.wavelet; W.msg = `${T('bande', 'band')} ${r.f1}–${r.f2} Hz · Δt = ${(r.dt * 1e3).toFixed(3)} ms · ${r.nt} ${T('pas', 'steps')} · ${T('ondelette estimée', 'wavelet estimated')}`; status3(W.msg); }
      else if (r.type === 'iter') { Object.assign(W.res, { par: r.par, syn: r.syn, obs: r.obs, win: r.win }); W.hist.push({ stage: r.stage, it: r.it, J: r.J }); W.msg = `${T('bande', 'band')} ${r.stage} · ${T('itération', 'iteration')} ${r.it} · ${T('écart', 'misfit')} ${r.J.toFixed(4)}${r.stalled ? ' · ' + T('plus de progrès', 'no more progress') : ''}`; status3(W.msg); drawFWI(); }
      else if (r.type === 'done') { W.busy = false; W.msg += ' · ' + T('terminé', 'done'); renderSeis(); }
      else if (r.type === 'error') { W.busy = false; W.msg = r.msg; renderSeis(); } };
    fwiWorker.onerror = (e) => { W.busy = false; W.msg = e.message; renderSeis(); };
    fwiWorker.postMessage(cfg);
  }
  const status3 = (m) => { const e = $('#wstat'); if (e) e.textContent = m; };
  function drawFWI() { const W = st.fwi, R = W.res; if (!R || !$('#cwvp')) return;
    const xE = [], zE = []; for (let i = 0; i <= R.nx; i++) xE.push(R.x0 + (i - 0.5) * R.h); for (let j = 0; j <= R.nz; j++) zE.push(Math.max(0, (j - 0.5) * R.h));
    const img = (id, a, leg) => { const cv = $('#' + id); if (!cv || !a) return; const cb = CB(id, Math.min(...a), Math.max(...a), 'plasma_r'), lo = cb.lo, hi = cb.hi; const F = frame(cv, { x: [xE[0], xE.at(-1)], y: [0, zE.at(-1)], flipY: true, aspect: Math.min(0.6, Math.max(0.22, zE.at(-1) / (xE.at(-1) - xE[0]) * 1.2)), xl: T('position (m)', 'position (m)'), yl: T('profondeur (m)', 'depth (m)') });
      drawGrid(F, a, R.nx, R.nz, xE, zE, (v) => cmap(cb.cm, (v - lo) / ((hi - lo) || 1))); F.g.fillStyle = '#ff5c8a'; for (const s of R.shots) F.g.fillText('★', F.X(s.sx) - 4, F.Y(0) + 10); F.axes(); $('#' + leg).innerHTML = legend(cb.cm, lo, hi, 'm/s', false, id); };
    img('cwvp', R.par.vp, 'wleg'); img('cwvs', R.par.vs, 'wleg2');
    const sel = $('#wshot'); if (sel && sel.options.length !== R.shots.length) { sel.innerHTML = R.shots.map((s, k) => `<option value="${k}" ${k === W.shot ? 'selected' : ''}>${esc(s.name.split('/').pop())} (${s.sx} m)</option>`).join(''); sel.onchange = () => { W.shot = +sel.value; drawFWI(); }; }
    const cv = $('#cwav'); if (cv && R.syn && R.obs) { const k = Math.min(W.shot, R.syn.length - 1), sy = R.syn[k], ob = R.obs[k], wn = R.win[k], xs = R.shots[k].xs, dt = R.dt, nt = ob[0].length, tm = nt * dt * 1e3;
      const dx = xs.length > 1 ? Math.abs(xs[1] - xs[0]) : 5, F = frame(cv, { x: [Math.min(...xs) - dx, Math.max(...xs) + dx], y: [0, tm], flipY: true, aspect: 0.6, xl: T('position (m)', 'position (m)'), yl: 't (ms)' }), g = F.g; F.clip();
      xs.forEach((x, r) => { const w = wn[r]; if (!w) return; const o = ob[r].map((v, n) => v * w[n]), s2 = sy[r].map((v, n) => v * w[n]), no = Math.max(...o.map(Math.abs)) || 1, ns = Math.max(...s2.map(Math.abs)) || 1;
        for (const [arr, nm, col] of [[o, no, F.ink], [s2, ns, '#ff5c8a']]) { g.strokeStyle = col; g.lineWidth = col === F.ink ? 1 : 1.4; g.beginPath(); for (let n = 0; n < nt; n++) g[n ? 'lineTo' : 'moveTo'](F.X(x + 0.45 * dx * arr[n] / nm), F.Y(n * dt * 1e3)); g.stroke(); } });
      g.restore(); F.axes(); }
    const cj = $('#cwJ'); if (cj && W.hist.length) { const H = W.hist, F = frame(cj, { x: [0, H.length - 1 || 1], y: [0, Math.max(...H.map(h => h.J)) * 1.1], aspect: 0.22, xl: T('itération (toutes bandes)', 'iteration (all bands)'), yl: '1 − corr' }); F.axes();
      F.g.strokeStyle = '#ff5c8a'; F.g.lineWidth = 2; F.g.beginPath(); H.forEach((h, k) => F.g[k ? 'lineTo' : 'moveTo'](F.X(k), F.Y(h.J))); F.g.stroke(); H.forEach((h, k) => { if (k && h.stage !== H[k - 1].stage) { F.g.setLineDash([3, 3]); F.g.strokeStyle = F.ink; F.g.beginPath(); F.g.moveTo(F.X(k), F.Y(0)); F.g.lineTo(F.X(k), F.Tp); F.g.stroke(); F.g.setLineDash([]); F.g.strokeStyle = '#ff5c8a'; } }); }
  }
  // ---------------- tomography
  const AIR = 10;   // m/s: nodes above the ground surface are 'air' (fixed, effectively blocking the rays)
  function tomoGrid() { const S = st.seis, Tm = S.tomo, xs = S.shots.flatMap(s => [...s.recX, s.sx]), x0 = Math.min(...xs), x1 = Math.max(...xs), h = Tm.dx, nx = Math.round((x1 - x0) / h) + 1;
    const tf = Tm.useTopo ? topoFn(seisLine()) : null;
    if (!tf) return { nx, nz: Math.round(Tm.depth / h) + 1, h, x0 };
    const zs = Array.from({ length: nx }, (_, i) => tf(x0 + i * h)), ztop = Math.max(...zs), zmin = Math.min(...zs), nz = Math.round((ztop - zmin + Tm.depth) / h) + 1;
    const surf = zs.map(z => ztop - z), fixed = new Uint8Array(nx * nz); for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) if (j * h < surf[i] - 0.5 * h) fixed[i + j * nx] = 1;
    return { nx, nz, h, x0, ztop, surf, fixed, topoKey: `${S.line}|${Tm.depth}` }; }
  const surfDepth = (gm, x) => { if (!gm.surf) return 0; const u = Math.min(gm.nx - 1, Math.max(0, (x - gm.x0) / gm.h)), i = Math.min(gm.nx - 2, Math.floor(u)), a = u - i; return gm.surf[i] * (1 - a) + gm.surf[i + 1] * a; };
  const sensorDepth = (gm, x) => { if (!gm.fixed) return 0; const u = Math.min(gm.nx - 1, Math.max(0, (x - gm.x0) / gm.h)), i = Math.min(gm.nx - 2, Math.floor(u)), first = (c) => { let j = 0; while (j < gm.nz - 1 && gm.fixed[c + j * gm.nx]) j++; return j * gm.h; }; return Math.max(first(i), first(i + 1)); };
  const gridKey = (gm) => `${gm.nx}|${gm.nz}|${gm.h}|${gm.x0}|${gm.topoKey || ''}`;
  function startModel(gm) { const Tm = st.seis.tomo, s = new Float64Array(gm.nx * gm.nz);
    const D = Tm.depth || 1; for (let j = 0; j < gm.nz; j++) for (let i = 0; i < gm.nx; i++) { const k = i + j * gm.nx, d = Math.max(0, j * gm.h - (gm.surf ? gm.surf[i] : 0));
      s[k] = gm.fixed && gm.fixed[k] ? 1 / AIR : 1 / (Tm.vtop + (Tm.vbot - Tm.vtop) * Math.min(1, d / D)); }
    // a model being edited by hand (e.g. a tomography result one paints on) replaces the gradient
    if (Tm.base && Tm.base.key === gridKey(gm)) s.set(Tm.base.slow);
    const pr = priorOn(gm); if (pr && Tm.priorStart !== false) for (let k = 0; k < s.length; k++) if (pr.w[k] > 0) s[k] = 1 / pr.v[k];
    return s; }
  function priorOn(gm) { const Tm = st.seis.tomo; if (!Tm.prior || Tm.prior.nx !== gm.nx || Tm.prior.nz !== gm.nz || Tm.prior.h !== gm.h) return null; return Tm.prior; }
  function bindTomo() { const S = st.seis, Tm = S.tomo; const num = (id, k, f = (v) => v) => { const el = $('#' + id); if (el) el.onchange = () => { Tm[k] = f(+el.value); saveLocal(); if (['dx', 'depth'].includes(k)) { Tm.result = null; drawModel(); } }; };
    num('tdx', 'dx'); num('tdep', 'depth'); num('tit', 'iters'); num('vtop', 'vtop'); num('vbot', 'vbot'); num('lam', 'lam'); num('zw', 'zw'); num('psig', 'sigma'); num('pval', 'pval');
    if ($('#pconf')) $('#pconf').onchange = (e) => { Tm.pconf = +e.target.value; };
    if ($('#pstart')) $('#pstart').onchange = (e) => { Tm.priorStart = e.target.checked; };
    for (const b of $$('[data-tp]')) b.onclick = () => { Tm.paint = !Tm.paint; renderSeis(); };
    for (const b of $$('[data-pen]')) b.onclick = () => { Tm.pen = +b.dataset.pen; Tm.paint = true; renderSeis(); };
    if ($('#pclear')) $('#pclear').onclick = () => { Tm.prior = null; Tm.base = null; if (Tm.result && Tm.result.sim) Tm.result = null; saveLocal(); drawModel(); drawHodo(); drawGather(); };
    if ($('#tsim')) $('#tsim').onclick = () => simTomo(true);
    if ($('#tlive')) $('#tlive').onchange = (e) => { Tm.live = e.target.checked; };
    if ($('#rays')) $('#rays').onchange = (e) => { Tm.rays = e.target.checked; drawModel(); };
    if ($('#utopo')) $('#utopo').onchange = (e) => { Tm.useTopo = e.target.checked; Tm.result = null; Tm.prior = null; saveLocal(); drawModel(); };
    if ($('#tgo')) $('#tgo').onclick = runTomo; if ($('#tstop')) $('#tstop').onclick = () => { Tm.stop = true; };
    if ($('#xmod')) $('#xmod').onclick = () => { const R = Tm.result; if (!R) return; const gm = R.gm; let s = 'x_m;depth_below_top_m;elevation_m;v_m_s;coverage_m\n'; for (let j = 0; j < gm.nz; j++) for (let i = 0; i < gm.nx; i++) { const k = i + j * gm.nx; if (gm.fixed && gm.fixed[k]) continue; s += `${(gm.x0 + i * gm.h).toFixed(2)};${(j * gm.h).toFixed(2)};${gm.ztop !== undefined ? (gm.ztop - j * gm.h).toFixed(2) : ''};${(1 / R.slow[k]).toFixed(1)};${R.cov[k].toFixed(3)}\n`; } download(`${slug()}_tomo.csv`, s, 'text/csv'); };
  }
  // forward only: travel times of the current (hand-drawn) model for every trace, compared with the picks
  function simTomo(loud) { const S = st.seis, Tm = S.tomo; if (!S.shots.length) return; const gm = tomoGrid(), slow = startModel(gm), picks = [];
    S.shots.forEach((s, k) => { const pk = getPicks(k); s.recX.forEach((rx, i) => { if (isDead(k, i) || Math.abs(rx - s.sx) < 0.01) return; picks.push({ sx: s.sx, rx, t: pk[i], shot: s.name, i }); }); });
    picks.forEach(p => { p.sz = sensorDepth(gm, p.sx); p.rz = sensorDepth(gm, p.rx); });
    const t0 = performance.now(), fw = TSEIS.forward(gm, slow, picks), tcalcByShot = {}; let n = 0, ss = 0;
    picks.forEach((p, q) => { (tcalcByShot[p.shot] = tcalcByShot[p.shot] || new Array(S.shots.find(x => x.name === p.shot).ntr).fill(NaN))[p.i] = fw.tcalc[q]; if (isFinite(p.t) && p.t > 0) { n++; ss += (fw.tcalc[q] - p.t) ** 2; } });
    const rms = n ? Math.sqrt(ss / n) : NaN, sig = Tm.sigma / 1000;
    Tm.result = { gm, slow, cov: TSEIS.coverage(gm, fw.G), tcalcByShot, picks: picks.filter(p => isFinite(p.t) && p.t > 0), fw, rms, chi2: rms * rms / (sig * sig), it: 0, sim: true };
    Tm.msg = `${T('modèle dessiné', 'hand-drawn model')} · ${n ? `RMS = ${(rms * 1e3).toFixed(2)} ms (${n} ${T('pointés', 'picks')})` : T('aucun pointé pour comparer', 'no picks to compare with')} · ${Math.round(performance.now() - t0)} ms`;
    status2(Tm.msg); drawModel(); drawHodo(); drawGather(); }
  async function runTomo() {
    const S = st.seis, Tm = S.tomo; const picks = [];
    S.shots.forEach((s, k) => getPicks(k).forEach((t, i) => { if (isFinite(t) && t > 0 && !isDead(k, i) && Math.abs(s.recX[i] - s.sx) > 0.01) picks.push({ sx: s.sx, rx: s.recX[i], t, shot: s.name, i }); }));
    const gm0 = tomoGrid(); picks.forEach(p => { p.sz = sensorDepth(gm0, p.sx); p.rz = sensorDepth(gm0, p.rx); });
    if (picks.length < 10) { status2(T('Pas assez de pointés (≥ 10).', 'Not enough picks (≥ 10).')); return; }
    const gm = gm0, pr = priorOn(gm); let slow = startModel(gm);
    Tm.busy = true; Tm.stop = false; Tm.hist = []; renderSeis();
    const opts = { lam: Tm.lam, zWeight: Tm.zw, sigma: Tm.sigma / 1000, iters: Tm.iters, vmin: 50, vmax: 7000, sRef: pr ? Float64Array.from(pr.v, v => 1 / v) : null, wPrior: pr ? pr.w : null, fixed: gm.fixed || null };
    const it = TSEIS.invert(gm, slow, picks, opts);
    const step = () => { if (Tm.stop) return finish(T('arrêté', 'stopped')); const r = it.next(); if (r.done) return finish();
      const v = r.value; Tm.hist.push({ it: v.it, chi2: v.chi2, rms: v.rms }); const tcalcByShot = {}; picks.forEach((p, n) => { (tcalcByShot[p.shot] = tcalcByShot[p.shot] || new Array(S.shots.find(x => x.name === p.shot).ntr).fill(NaN))[p.i] = v.fw.tcalc[n]; });
      Tm.result = { gm, slow: v.slow, cov: TSEIS.coverage(gm, v.fw.G), tcalcByShot, picks, fw: v.fw, chi2: v.chi2, rms: v.rms, it: v.it };
      Tm.msg = `${T('itération', 'iteration')} ${v.it} · RMS = ${(v.rms * 1e3).toFixed(2)} ms · χ² = ${v.chi2.toFixed(2)}${v.stalled ? ' · ' + T('plus de progrès', 'no more progress') : ''}`; status2(Tm.msg);
      drawModel(); drawConv(); drawHodo(); drawGather(); if (v.stalled) return finish(); setTimeout(step, 30); };
    const finish = (m) => { Tm.busy = false; if (m) Tm.msg = (Tm.msg || '') + ' · ' + m; renderSeis(); };
    setTimeout(step, 30);
  }
  function drawModel() { const S = st.seis, Tm = S.tomo, cv = $('#cmod'); if (!cv || !S.shots.length) return;
    const gm = Tm.result ? Tm.result.gm : tomoGrid(), N = gm.nx * gm.nz, slow = Tm.result ? Tm.result.slow : startModel(gm), v = Array.from(slow, s => 1 / s), cov = Tm.result ? Tm.result.cov : null;
    const xE = [], zE = []; for (let i = 0; i <= gm.nx; i++) xE.push(gm.x0 + (i - 0.5) * gm.h); for (let j = 0; j <= gm.nz; j++) zE.push(Math.max(0, (j - 0.5) * gm.h));
    const topo = !!gm.surf, ZE = topo ? zE.map(z => gm.ztop - z) : zE, vv = v.map((x, k) => (gm.fixed && gm.fixed[k] ? null : x)), ok = vv.filter(x => x !== null);
    const tcb = CB('cmod', Math.min(...ok), Math.max(...ok), 'plasma_r'), lo = tcb.lo, hi = tcb.hi, F = frame(cv, { x: [xE[0], xE.at(-1)], y: topo ? [ZE.at(-1), gm.ztop + gm.h / 2] : [0, zE.at(-1)], flipY: !topo, aspect: Math.min(0.6, Math.max(0.22, (zE.at(-1)) / (xE.at(-1) - xE[0]) * 1.2)), xl: T('position (m)', 'position (m)'), yl: topo ? T('altitude (m)', 'elevation (m)') : T('profondeur (m)', 'depth (m)') });
    const Zd = (z) => (topo ? gm.ztop - z : z);   // grid depth -> plotted coordinate
    drawGrid(F, vv, gm.nx, gm.nz, xE, ZE, (val, i, j) => { const c = cmap(tcb.cm, (val - lo) / ((hi - lo) || 1)); const cv2 = cov ? cov[i + j * gm.nx] : 1; return [...c, cov ? (cv2 > 0.05 * gm.h ? 1 : 0.25) : 1]; });
    const pr = priorOn(gm); if (pr) { F.g.strokeStyle = '#fff'; F.g.lineWidth = 1; for (let k = 0; k < N; k++) if (pr.w[k] > 0) { const i = k % gm.nx, j = (k / gm.nx) | 0; F.g.strokeRect(F.X(xE[i]) + 1, F.Y(ZE[j]) + 1, F.X(xE[i + 1]) - F.X(xE[i]) - 2, F.Y(ZE[j + 1]) - F.Y(ZE[j]) - 2); } }
    if (Tm.rays && Tm.result) { const R = Tm.result, paths = TSEIS.forward(gm, R.slow, R.picks, { rays: true }).paths; F.clip(); F.g.strokeStyle = 'rgba(0,0,0,0.35)'; F.g.lineWidth = 0.6; for (const p of paths) { F.g.beginPath(); p.forEach(([x, z], k) => F.g[k ? 'lineTo' : 'moveTo'](F.X(x), F.Y(Zd(z)))); F.g.stroke(); } F.g.restore(); }
    if (topo) { F.g.strokeStyle = F.ink; F.g.lineWidth = 1.5; F.g.beginPath(); gm.surf.forEach((d, i) => F.g[i ? 'lineTo' : 'moveTo'](F.X(gm.x0 + i * gm.h), F.Y(gm.ztop - d))); F.g.stroke(); }
    F.g.fillStyle = '#ff5c8a'; for (const s of S.shots) F.g.fillText('★', F.X(s.sx) - 4, F.Y(Zd(surfDepth(gm, s.sx))) - 2); F.axes();
    $('#tleg').innerHTML = legend(tcb.cm, lo, hi, 'm/s', false, 'cmod');
    $('#tinfo').textContent = Tm.result && Tm.result.sim ? T('Modèle dessiné à la main (pas d\'inversion). Zones pâles : traversées par aucun rai.', 'Hand-drawn model (no inversion). Pale zones: crossed by no ray.') : Tm.result ? T(`Zones pâles : peu ou pas de rais (non contraintes). ${Tm.result.picks.length} pointés, RMS ${(Tm.result.rms * 1e3).toFixed(2)} ms.`, `Pale zones: few or no rays (unconstrained). ${Tm.result.picks.length} picks, RMS ${(Tm.result.rms * 1e3).toFixed(2)} ms.`) : T('Modèle de départ (gradient). Lancez la tomographie.', 'Starting model (gradient). Run the tomography.');
    // painting the prior
    const paintAt = (e) => { const r = cv.getBoundingClientRect(), x = F.ix(e.clientX - r.left), z = Zd(F.iy(e.clientY - r.top)), i = Math.round((x - gm.x0) / gm.h), j = Math.round(z / gm.h);
      if (!Tm.prior || Tm.prior.nx !== gm.nx || Tm.prior.nz !== gm.nz || Tm.prior.h !== gm.h) Tm.prior = { nx: gm.nx, nz: gm.nz, h: gm.h, v: new Float64Array(N), w: new Float64Array(N) };
      const R2 = Math.max(Tm.pen, 1) / 2, rr = Math.ceil(R2); for (let jj = j - rr; jj <= j + rr; jj++) for (let ii = i - rr; ii <= i + rr; ii++) { if (ii < 0 || jj < 0 || ii >= gm.nx || jj >= gm.nz || (ii - i) ** 2 + (jj - j) ** 2 >= R2 * R2 + 0.25) continue; const k = ii + jj * gm.nx; if (Tm.pen === 0) { Tm.prior.w[k] = 0; } else { Tm.prior.v[k] = Tm.pval; Tm.prior.w[k] = Tm.pconf; } }
      if (Tm.result && !Tm.result.sim && !(Tm.base && Tm.base.key === gridKey(gm))) Tm.base = { key: gridKey(gm), slow: Float64Array.from(Tm.result.slow) };
      Tm.result = null; drawModel(); };
    cv.onpointerdown = (e) => { if (!Tm.paint) return; Tm._painting = true; cv.setPointerCapture(e.pointerId); paintAt(e); };
    cv.onpointermove = (e) => { if (Tm._painting) paintAt(e); }; cv.onpointerup = () => { if (Tm._painting) { Tm._painting = false; saveLocal(); if (Tm.live) simTomo(); else { drawHodo(); drawGather(); } } };
  }
  function drawConv() { const cv = $('#cconv'), H = st.seis.tomo.hist; if (!cv) return; if (!H.length) { cv.style.height = '30px'; return; }
    const F = frame(cv, { x: [0, Math.max(1, H.at(-1).it)], y: [0, Math.max(...H.map(h => h.rms * 1e3)) * 1.1], aspect: 0.22, xl: T('itération', 'iteration'), yl: 'RMS (ms)' }); F.axes();
    F.g.strokeStyle = '#ff5c8a'; F.g.lineWidth = 2; F.g.beginPath(); H.forEach((h, k) => F.g[k ? 'lineTo' : 'moveTo'](F.X(h.it), F.Y(h.rms * 1e3))); F.g.stroke();
    F.g.setLineDash([4, 4]); F.g.strokeStyle = F.ink; F.g.beginPath(); F.g.moveTo(F.X(0), F.Y(st.seis.tomo.sigma)); F.g.lineTo(F.X(H.at(-1).it || 1), F.Y(st.seis.tomo.sigma)); F.g.stroke(); F.g.setLineDash([]); }

  // ================================================================== ERT
  const curERT = () => st.ert.sets[st.ert.cur];
  const ertMask = (e) => st.ert.mask[e.file] || (st.ert.mask[e.file] = {});
  function renderERT() {
    const E = st.ert, e = curERT(), I = E.inv;
    $('#ctl').innerHTML = `<h2>${T('Tomographie de résistivité', 'Resistivity tomography')}</h2>${e ? '' : dropHTML()}
      ${e ? `<div class="f"><label>${T('Jeu de données', 'Dataset')}</label><select id="eset">${E.sets.map((x, k) => `<option value="${k}" ${k === E.cur ? 'selected' : ''}>${esc(x.file.split('/').pop())} (${x.data.length})</option>`).join('')}</select></div>
      <p class="hint">${T('Mesure', 'Readings')} : ${e.unit === 'R' ? T('résistance R (Ω), ρ<sub>a</sub> = K R', 'resistance R (Ω), ρ<sub>a</sub> = K R') : 'ρ<sub>a</sub> (Ω·m)'} · ${T('espacement', 'spacing')} ${e.spacing} m · ${new Set(e.data.flatMap(d => [d.a, d.b, d.m, d.n])).size} ${T('électrodes', 'electrodes')}</p>
      <h3>${T('Contrôle des données', 'Data control')}</h3>
      <p class="hint">${T('Cliquez un point de la pseudo-section pour le masquer / le rétablir. Les points masqués ne servent pas à l\'inversion.', 'Click a point of the pseudosection to mask / restore it. Masked points are not inverted.')}</p>
      <div class="row"><button class="btn alt" id="eauto">${T('masquer les aberrants', 'mask outliers')}</button><button class="btn alt" id="eunm">${T('tout rétablir', 'restore all')}</button></div>
      <div class="f"><label>${T('seuil (écart au voisinage, facteur)', 'threshold (deviation from neighbours, factor)')}</label><input id="ethr" type="number" step="0.1" value="${E.thr || 1.6}"></div>
      <h3>${T('Inversion', 'Inversion')}</h3>
      <div class="three"><div class="f"><label>${T('lissage λ', 'smoothing λ')}</label><input id="elam" type="number" value="${I.lam}"></div><div class="f"><label>${T('poids vertical', 'vertical weight')}</label><input id="ezw" type="number" step="0.05" value="${I.zw}"></div><div class="f"><label>${T('erreur (%)', 'error (%)')}</label><input id="eerr" type="number" step="0.5" value="${I.err}"></div></div>
      <div class="two"><div class="f"><label>${T('itérations', 'iterations')}</label><input id="eit" type="number" value="${I.iters}"></div><div class="f"><label>${T('profondeur (m, 0 = auto)', 'depth (m, 0 = auto)')}</label><input id="edep" type="number" value="${I.depth}"></div></div>
      <h3>${T('Essayer un modèle à la main', 'Try a model by hand')}</h3>
      <p class="hint">${T('Dessinez sur le modèle de résistivité (une couche conductrice, un bloc résistant…), puis calculez la pseudo-section qu\'il prédit et comparez-la aux mesures — sans inversion.', 'Draw on the resistivity model (a conductive layer, a resistive block…), then compute the pseudosection it predicts and compare it with the data — no inversion.')}</p>
      <div class="mode"><button data-ep="1" aria-pressed="${!!E.paint}">${T('pinceau actif', 'brush on')}</button>${[1, 2, 4, 8].map(n => `<button data-epen="${n}" aria-pressed="${(E.pen || 2) === n}">${n}</button>`).join('')}</div>
      <div class="two"><div class="f"><label>ρ ${T('du pinceau', 'of the brush')} (Ω·m)</label><input id="epval" type="number" value="${E.pval || 30}"></div><div class="f"><label>&nbsp;</label><button class="btn alt" id="ehom">${T('repartir d\'un sol homogène', 'start again from a uniform ground')}</button></div></div>
      <div class="row"><button class="btn alt" id="esim" ${E.busy ? 'disabled' : ''}>${T('simuler la pseudo-section de ce modèle', 'simulate the pseudosection of this model')}</button><label class="row hint"><input type="checkbox" id="estart" ${E.fromDrawn ? 'checked' : ''}> ${T('l\'inversion part du modèle dessiné', 'the inversion starts from the drawn model')}</label></div>
      <div class="row"><button class="btn" id="ego" ${E.busy ? 'disabled' : ''}>${T('Lancer l\'inversion', 'Run the inversion')}</button></div><div class="status" id="estat">${esc(E.prog)}</div>
      <p class="hint">${T('Modèle 2,5-D (lignes de courant 3-D, sous-sol invariant perpendiculairement à la ligne), différences finies, jacobien exact. Compter 5 à 15 s par itération.', '2.5-D model (3-D current flow, ground invariant across the line), finite volumes, exact Jacobian. About 5 to 15 s per iteration.')}</p>` : ''}`;
    $('#view').innerHTML = e ? `<div class="card"><h4>${T('Pseudo-section de ρ<sub>a</sub> observée', 'Observed ρ<sub>a</sub> pseudosection')} <span class="row" id="eleg"></span><span class="row"><button class="btn alt" id="xedat">CSV</button>${pngBtn('cps', 'ert_pseudosection')}</span></h4><canvas id="cps"></canvas><p class="hint" id="emsk"></p></div>
      <div class="card"><h4>${T('Modèle de résistivité', 'Resistivity model')} <span class="row" id="mleg"></span><span class="row"><button class="btn alt" id="xemod">CSV</button>${pngBtn('cem', 'ert_modele')}</span></h4><canvas id="cem"></canvas></div>
      <div class="card"><h4>${T('Pseudo-section calculée (même échelle de couleurs que l\'observée)', 'Computed pseudosection (same colour scale as the observed one)')} ${pngBtn('cpsc', 'ert_pseudosection_calculee')}</h4><canvas id="cpsc"></canvas></div>
      <div class="card"><h4>${T('Ajustement : ρ<sub>a</sub> calculée / observée', 'Fit: computed / observed ρ<sub>a</sub>')} ${pngBtn('cfit', 'ert_ajustement')}</h4><canvas id="cfit"></canvas></div>` : `<div class="card"><p>${T('Chargez un fichier ERT (format Res2DInv « general array », export Syscal / Prosys).', 'Load an ERT file (Res2DInv « general array » format, Syscal / Prosys export).')}</p></div>`;
    bindDrop(); if (!e) return;
    $('#eset').onchange = (ev) => { E.cur = +ev.target.value; E.result = null; renderERT(); };
    const num = (id, f) => { const el = $('#' + id); if (el) el.onchange = () => { f(+el.value); saveLocal(); }; };
    num('elam', v => I.lam = v); num('ezw', v => I.zw = v); num('eerr', v => I.err = v); num('eit', v => I.iters = v); num('edep', v => I.depth = v); num('ethr', v => E.thr = v);
    $('#eauto').onclick = () => { autoMaskERT(e, E.thr || 1.6); drawPseudo(); }; $('#eunm').onclick = () => { st.ert.mask[e.file] = {}; saveLocal(); drawPseudo(); };
    $('#ego').onclick = () => runERT(); $('#esim').onclick = () => { const D = ertDrawn(e); runERT({ mStart: D.m, iters: 0, sim: true }); };
    for (const b of $$('[data-ep]')) b.onclick = () => { E.paint = !E.paint; renderERT(); };
    for (const b of $$('[data-epen]')) b.onclick = () => { E.pen = +b.dataset.epen; E.paint = true; renderERT(); };
    $('#epval').onchange = (ev) => { E.pval = +ev.target.value; }; $('#estart').onchange = (ev) => { E.fromDrawn = ev.target.checked; };
    $('#ehom').onclick = () => { E.drawn = null; if (E.result && E.result.file === e.file) E.result = null; ertDrawn(e, true); drawERTModel(); };
    $('#xedat').onclick = () => { const m = ertMask(e); download(`${slug()}_ert_donnees.csv`, 'A_m;B_m;M_m;N_m;value;K;rhoa_ohm_m;masked\n' + e.data.map((d, i) => { const K = TIO.geomK(d.a, d.b, d.m, d.n); return `${d.a};${d.b};${d.m};${d.n};${d.v};${K.toFixed(4)};${(e.unit === 'R' ? K * d.v : d.v).toFixed(3)};${m[i] ? 1 : 0}`; }).join('\n'), 'text/csv'); };
    $('#xemod').onclick = () => { const R = E.result; if (!R) return; const ms = R.mesh; let s = 'x_left_m;x_right_m;z_top_m;z_bottom_m;rho_ohm_m\n'; for (let pz = 0; pz < ms.npz; pz++) for (let px = 0; px < ms.npx; px++) s += `${ms.pxEdges[px].toFixed(2)};${ms.pxEdges[px + 1].toFixed(2)};${ms.pzEdges[pz].toFixed(2)};${ms.pzEdges[pz + 1].toFixed(2)};${Math.exp(R.m[px + pz * ms.npx]).toFixed(2)}\n`; download(`${slug()}_ert_modele.csv`, s, 'text/csv'); };
    drawPseudo(); drawERTModel();
  }
  const rhoaOf = (e, d) => (e.unit === 'R' ? TIO.geomK(d.a, d.b, d.m, d.n) * d.v : d.v);
  function autoMaskERT(e, thr) { const m = ertMask(e), pts = e.data.map(d => ({ ...TERT.pseudo(d), r: rhoaOf(e, d) }));
    pts.forEach((p, i) => { if (!(p.r > 0) || !isFinite(p.r)) { m[i] = true; return; }
      const nb = pts.map((q, j) => [Math.hypot(q.x - p.x, 2 * (q.z - p.z)), j]).filter(([d, j]) => j !== i && pts[j].r > 0).sort((a, b) => a[0] - b[0]).slice(0, 8).map(([, j]) => Math.log(pts[j].r)).sort((a, b) => a - b);
      if (nb.length > 3 && Math.abs(Math.log(p.r) - nb[nb.length >> 1]) > Math.log(thr)) m[i] = true; }); saveLocal(); }
  function drawPseudo() { const e = curERT(), cv = $('#cps'); if (!cv || !e) return; const m = ertMask(e), pts = e.data.map(d => ({ ...TERT.pseudo(d), r: rhoaOf(e, d) }));
    const ok = pts.filter((p, i) => !m[i] && p.r > 0), lr = ok.map(p => Math.log10(p.r)), pcb = CB('cps', Math.min(...lr), Math.max(...lr), 'rainbow', true), lo = pcb.lo, hi = pcb.hi, xs = pts.map(p => p.x), zs = pts.map(p => p.z);
    const F = frame(cv, { x: [Math.min(...xs) - 1, Math.max(...xs) + 1], y: [0, Math.max(...zs) * 1.08], flipY: true, aspect: 0.4, xl: T('position du centre (m)', 'centre position (m)'), yl: T('pseudo-profondeur (m)', 'pseudo-depth (m)') }), { g, X, Y } = F;
    F.clip(); pts.forEach((p, i) => { const masked = m[i] || !(p.r > 0); if (masked) { g.strokeStyle = '#999'; g.lineWidth = 1; g.beginPath(); g.moveTo(X(p.x) - 3, Y(p.z) - 3); g.lineTo(X(p.x) + 3, Y(p.z) + 3); g.moveTo(X(p.x) + 3, Y(p.z) - 3); g.lineTo(X(p.x) - 3, Y(p.z) + 3); g.stroke(); return; }
      const [r, gg, b] = cmap(pcb.cm, (Math.log10(p.r) - lo) / ((hi - lo) || 1)); g.fillStyle = `rgb(${r | 0},${gg | 0},${b | 0})`; g.beginPath(); g.arc(X(p.x), Y(p.z), 4, 0, 7); g.fill(); }); g.restore(); F.axes();
    $('#eleg').innerHTML = legend(pcb.cm, 10 ** lo, 10 ** hi, 'Ω·m', true, 'cps');
    $('#emsk').textContent = `${Object.values(m).filter(Boolean).length} ${T('points masqués sur', 'masked points out of')} ${pts.length}`;
    cv.onclick = (ev) => { const r = cv.getBoundingClientRect(), px = ev.clientX - r.left, py = ev.clientY - r.top; let best = -1, bd = 12; pts.forEach((p, i) => { const d = Math.hypot(X(p.x) - px, Y(p.z) - py); if (d < bd) { bd = d; best = i; } }); if (best >= 0) { m[best] = !m[best]; saveLocal(); drawPseudo(); } }; }
  function drawPseudoCalc(R) { const e = curERT(), cv = $('#cpsc'); if (!cv || !e) return; if (!R || !R.qi) { cv.style.height = '30px'; return; }
    const m = ertMask(e), obs = e.data.map((d, i) => (m[i] ? NaN : rhoaOf(e, d))).filter(r => r > 0).map(Math.log10), pcb = CB('cps', Math.min(...obs), Math.max(...obs), 'rainbow', true), lo = pcb.lo, hi = pcb.hi;
    const all = e.data.map(d => TERT.pseudo(d)), xs = all.map(p => p.x), zs = all.map(p => p.z);
    const F = frame(cv, { x: [Math.min(...xs) - 1, Math.max(...xs) + 1], y: [0, Math.max(...zs) * 1.08], flipY: true, aspect: 0.4, xl: T('position du centre (m)', 'centre position (m)'), yl: T('pseudo-profondeur (m)', 'pseudo-depth (m)') }), { g, X, Y } = F;
    F.clip(); R.qi.forEach((qi, n) => { const p = all[qi], v = R.f[n] / Math.LN10, [r, gg, b] = cmap(pcb.cm, (v - lo) / ((hi - lo) || 1)); g.fillStyle = `rgb(${r | 0},${gg | 0},${b | 0})`; g.beginPath(); g.arc(X(p.x), Y(p.z), 4, 0, 7); g.fill(); }); g.restore(); F.axes(); }
  let ertWorker = null;
  // the hand-drawn ERT model: log rho on the inversion's parameter grid (same mesh as the inversion would build)
  function ertDrawn(e, reset) { const E = st.ert, I = E.inv, key = `${e.file}|${I.depth}`;
    if (!reset && E.drawn && E.drawn.key === key) return E.drawn;
    const { xs, a, quads } = TERT.setup(e), mesh = TERT.makeMesh(xs, a, { depth: I.depth > 0 ? I.depth : null }), R = E.result;
    let m; if (!reset && R && R.file === e.file && R.m.length === mesh.np) m = Float64Array.from(R.m);
    else { const l = quads.map(q => Math.log(q.rhoa)).sort((p, q) => p - q); m = new Float64Array(mesh.np).fill(l[l.length >> 1] || Math.log(100)); }
    E.drawn = { key, file: e.file, mesh, m }; return E.drawn; }
  function runERT(over = {}) { const E = st.ert, e = curERT(), I = E.inv, mask = new Set(Object.entries(ertMask(e)).filter(([, v]) => v).map(([k]) => +k));
    const opts = { lam: I.lam, zWeight: I.zw, relErr: I.err / 100, iters: I.iters, depth: I.depth > 0 ? I.depth : null };
    if (!over.sim && E.fromDrawn && E.drawn && E.drawn.file === e.file) opts.mStart = Array.from(E.drawn.m);
    if (over.sim) { opts.mStart = Array.from(over.mStart); opts.iters = 0; }
    E.busy = true; E.prog = T('préparation du maillage et des champs…', 'building the mesh and the fields…'); if (!over.sim) E.hist = []; renderERT();
    const onIt = (r) => { E.result = { ...r, file: e.file, sim: !!over.sim }; if (!over.sim) E.hist.push(r.chi2); E.prog = over.sim ? `${T('modèle dessiné', 'hand-drawn model')} · χ² = ${r.chi2.toFixed(2)} · ${T('écart RMS', 'RMS misfit')} ${(100 * Math.sqrt(r.f.reduce((s2, f, i) => s2 + (f - r.d[i]) ** 2, 0) / r.f.length)).toFixed(1)} %` : `${T('itération', 'iteration')} ${r.it} · χ² = ${r.chi2.toFixed(2)}${r.stalled ? ' · ' + T('plus de progrès', 'no more progress') : ''}`; const s = $('#estat'); if (s) s.textContent = E.prog; drawERTModel(); };
    const done = () => { E.busy = false; renderERT(); };
    try { // worker: keeps the page responsive during the 2.5-D solves
      const base = location.href.replace(/[^/]*$/, ''), src = `importScripts('${base}tio.js','${base}tert.js'); onmessage = (ev) => { const {ert, mask, opts} = ev.data; try { for (const r of TERT.invert(ert, {...opts, maskIdx: new Set(mask)})) postMessage({it: r.it, m: r.m, f: r.f, d: r.d, chi2: r.chi2, stalled: !!r.stalled, mesh: r.mesh, qi: r.quads.map(q => q.i)}); postMessage({done: true}); } catch (e) { postMessage({error: e.message}); } };`;
      if (ertWorker) ertWorker.terminate(); ertWorker = new Worker(URL.createObjectURL(new Blob([src], { type: 'text/javascript' })));
      ertWorker.onmessage = (ev) => { const r = ev.data; if (r.error) { E.prog = r.error; done(); } else if (r.done) done(); else onIt(r); };
      ertWorker.onerror = () => { ertWorker = null; inMain(); };
      ertWorker.postMessage({ ert: { unit: e.unit, spacing: e.spacing, data: e.data }, mask: [...mask], opts });
    } catch (err) { inMain(); }
    function inMain() { const it = TERT.invert(e, { ...opts, maskIdx: mask }); const step = () => { const r = it.next(); if (r.done) return done(); onIt({ ...r.value, qi: r.value.quads.map(q => q.i) }); setTimeout(step, 20); }; setTimeout(step, 50); }
  }
  function drawERTModel() { const E = st.ert, e = curERT(), cv = $('#cem'); if (!cv) return; let R = E.result && E.result.file === e.file ? E.result : null;
    const D = !R && (E.paint || (E.drawn && E.drawn.file === e.file)) ? ertDrawn(e) : null;
    if (!R && !D) { cv.style.height = '40px'; const c = $('#cfit'); if (c) c.style.height = '30px'; return; }
    const ms = R ? R.mesh : D.mesh, mm = R ? R.m : D.m, rho = Array.from(mm, Math.exp), lr = rho.map(Math.log10);
    const mcb = CB('cem', Math.min(...lr, Math.log10(E.pval || 30)), Math.max(...lr, Math.log10(E.pval || 30)), 'rainbow', true), lo = mcb.lo, hi = mcb.hi;
    const F = frame(cv, { x: [ms.pxEdges[0], ms.pxEdges.at(-1)], y: [0, ms.pzEdges.at(-1)], flipY: true, aspect: Math.min(0.6, Math.max(0.25, ms.pzEdges.at(-1) / (ms.pxEdges.at(-1) - ms.pxEdges[0]) * 1.4)), xl: T('position (m)', 'position (m)'), yl: T('profondeur (m)', 'depth (m)') });
    drawGrid(F, lr, ms.npx, ms.npz, ms.pxEdges, ms.pzEdges, (v) => cmap(mcb.cm, (v - lo) / ((hi - lo) || 1)));
    F.g.fillStyle = F.ink; for (const x of ms.elecX) { F.g.fillRect(F.X(x) - 1, F.Y(0), 2, 5); } F.axes();
    $('#mleg').innerHTML = legend(mcb.cm, 10 ** lo, 10 ** hi, 'Ω·m', true, 'cem') + (R && R.sim ? ' · ' + T('modèle dessiné', 'hand-drawn model') : !R ? ' · ' + T('modèle dessiné (pas encore simulé)', 'hand-drawn model (not simulated yet)') : '');
    // painting log rho on the parameter cells under the brush (radius = pen × half the electrode spacing)
    const paintAt = (ev) => { const r = cv.getBoundingClientRect(), x = F.ix(ev.clientX - r.left), z = F.iy(ev.clientY - r.top), DD = ertDrawn(e), M = DD.mesh, rad = (E.pen || 2) * (e.spacing || 1) / 2, lv = Math.log(Math.max(0.1, E.pval || 30));
      for (let pz = 0; pz < M.npz; pz++) { const zc = (M.pzEdges[pz] + M.pzEdges[pz + 1]) / 2; if (Math.abs(zc - z) > rad + (M.pzEdges[pz + 1] - M.pzEdges[pz]) / 2) continue;
        for (let px = 0; px < M.npx; px++) { const xc = (M.pxEdges[px] + M.pxEdges[px + 1]) / 2; if (Math.hypot(xc - x, zc - z) <= rad + 0.5 * Math.max(M.pxEdges[px + 1] - M.pxEdges[px], M.pzEdges[pz + 1] - M.pzEdges[pz])) DD.m[px + pz * M.npx] = lv; } }
      E.result = null; drawERTModel(); };
    cv.onpointerdown = (ev) => { if (!E.paint) return; E._painting = true; cv.setPointerCapture(ev.pointerId); paintAt(ev); };
    cv.onpointermove = (ev) => { if (E._painting) paintAt(ev); }; cv.onpointerup = () => { E._painting = false; };
    drawPseudoCalc(R);
    const c2 = $('#cfit'); if (!c2) return; if (!R) { c2.style.height = '30px'; return; } const o = R.d.map(Math.exp), c = R.f.map(Math.exp), all = [...o, ...c].filter(x => x > 0), a = Math.log10(Math.min(...all)), b = Math.log10(Math.max(...all));
    const G = frame(c2, { x: [a, b], y: [a, b], aspect: 0.32, xl: 'log₁₀ ρa ' + T('observée', 'observed'), yl: 'log₁₀ ρa ' + T('calculée', 'computed') }); G.axes(); G.clip();
    G.g.strokeStyle = G.ink; G.g.beginPath(); G.g.moveTo(G.X(a), G.Y(a)); G.g.lineTo(G.X(b), G.Y(b)); G.g.stroke(); G.g.fillStyle = 'rgba(255,92,138,0.6)';
    o.forEach((x, i) => { G.g.beginPath(); G.g.arc(G.X(Math.log10(x)), G.Y(Math.log10(c[i])), 2.5, 0, 7); G.g.fill(); }); G.g.restore();
  }

  // ================================================================== GPR
  const curGPR = () => st.gpr.profs[st.gpr.cur];
  let gprCache = null;
  function renderGPR() {
    const G = st.gpr, p = curGPR(), P = G.proc;
    $('#ctl').innerHTML = `<h2>${T('Géoradar', 'Ground-penetrating radar')}</h2>${p ? '' : dropHTML()}
      ${p ? `<div class="f"><label>${T('Profil', 'Profile')}</label><select id="gprof">${G.profs.map((x, k) => `<option value="${k}" ${k === G.cur ? 'selected' : ''}>${esc(x.name.split('/').pop())} · ${x.freqMHz} MHz · ${x.ntr} tr</option>`).join('')}</select></div>
      <p class="hint">${p.ns} ${T('échantillons', 'samples')}, Δt = ${p.dtns.toFixed(3)} ns, ${T('fenêtre', 'window')} ${p.timeWindow.toFixed(1)} ns · ${T('en-tête', 'header')} : ${esc(p.antenna)}</p>
      <div class="two"><div class="f"><label>${T('pas entre traces (m)', 'trace spacing (m)')}</label><input id="gdx" type="number" step="0.001" value="${p.dxUser}"></div><div class="f"><label>${T('fréquence antenne (MHz)', 'antenna frequency (MHz)')}</label><input id="gfr" type="number" value="${p.freqMHz}"></div></div>
      <h3>${T('Traitement', 'Processing')}</h3>
      <div class="two"><div class="f"><label>dewow (ns)</label><input id="gdw" type="number" value="${P.dewow}"></div><div class="f"><label>${T('gain', 'gain')}</label><select id="ggain">${[['none', T('aucun', 'none')], ['agc', 'AGC'], ['tpow', 't^p'], ['exp', 'exp(αt)']].map(([k, l]) => `<option value="${k}" ${P.gain === k ? 'selected' : ''}>${l}</option>`).join('')}</select></div></div>
      <div class="three"><div class="f"><label>AGC (ns)</label><input id="gagc" type="number" value="${P.agcWin}"></div><div class="f"><label>p (t^p)</label><input id="gtp" type="number" step="0.1" value="${P.tpow}"></div><div class="f"><label>${T('contraste', 'contrast')}</label><input id="gclip" type="number" step="0.5" value="${P.clip}"></div></div>
      <div class="two"><div class="f"><label>f1 (MHz)</label><input id="gf1" type="number" value="${P.f1}"></div><div class="f"><label>f2 (MHz)</label><input id="gf2" type="number" value="${P.f2}"></div></div>
      <label class="row hint"><input type="checkbox" id="gtz" ${P.tzero ? 'checked' : ''}> ${T('temps zéro automatique', 'automatic time zero')}</label>
      <label class="row hint"><input type="checkbox" id="gbg" ${P.bgr ? 'checked' : ''}> ${T('retirer le fond (trace moyenne)', 'remove the background (mean trace)')}</label>
      <h3>${T('Vitesse et profondeur', 'Velocity and depth')}</h3>
      <div class="two"><div class="f"><label>v (m/ns)</label><input id="gv" type="number" step="0.005" value="${G.v}"></div><div class="f"><label>ε<sub>r</sub> = (c/v)²</label><input disabled value="${((0.2998 / G.v) ** 2).toFixed(1)}"></div></div>
      <div class="mode"><button data-gm="look" aria-pressed="${G.mode === 'look'}">${T('regarder', 'look')}</button><button data-gm="hyp" aria-pressed="${G.mode === 'hyp'}">${T('ajuster une hyperbole', 'fit a hyperbola')}</button><button data-gm="mark" aria-pressed="${G.mode === 'mark'}">${T('marquer un réflecteur', 'mark a reflector')}</button></div>
      <p class="hint">${G.mode === 'hyp' ? T('Cliquez 4 à 8 points sur les deux branches d\'une hyperbole de diffraction (objet ponctuel : caillou, racine, tuyau), puis « ajuster ».', 'Click 4 to 8 points on both branches of a diffraction hyperbola (point object: stone, root, pipe), then « fit ».') : G.mode === 'mark' ? T('Cliquez le long d\'un réflecteur (nappe, interface, mur) ; « terminer » l\'enregistre.', 'Click along a reflector (water table, interface, wall); « finish » saves it.') : T('Survolez pour lire temps, profondeur et position.', 'Hover to read time, depth and position.')}</p>
      ${G.mode !== 'look' ? `<div class="row"><button class="btn" id="gfit" ${G.pts.length < (G.mode === 'hyp' ? 3 : 2) ? 'disabled' : ''}>${G.mode === 'hyp' ? T('ajuster', 'fit') : T('terminer', 'finish')}</button><button class="btn alt" id="gpclr">${T('effacer les clics', 'clear clicks')}</button></div>` : ''}
      <div class="status" id="gstat"></div>${gfwiCtl(p)}` : ''}`;
    $('#view').innerHTML = p ? `<div class="card"><h4>${esc(p.name.split('/').pop())} <span class="row"><span class="hint" id="gcur"></span><button class="btn alt" id="xgdat">${T('données traitées', 'processed data')}</button>${pngBtn('cgpr', 'radar_' + p.name.split('/').pop())}</span></h4><canvas id="cgpr"></canvas></div>
      <div class="card"><h4>${T('Hyperboles et réflecteurs', 'Hyperbolas and reflectors')} <span class="row"><button class="btn alt" id="xghyp">CSV</button></span></h4><div id="ghyp"></div></div>
      ${gfwiView()}` : `<div class="card"><p>${T('Chargez des profils MALA (.rd3 + .rad du même nom).', 'Load MALA profiles (.rd3 + .rad with the same name).')}</p></div>`;
    bindDrop(); if (!p) return;
    const num = (id, f) => { const el = $('#' + id); if (el) el.onchange = () => { f(+el.value); gprCache = null; saveLocal(); renderGPR(); }; };
    $('#gprof').onchange = (e) => { G.cur = +e.target.value; G.pts = []; gprCache = null; renderGPR(); };
    num('gdx', v => p.dxUser = v); num('gfr', v => p.freqMHz = v); num('gdw', v => P.dewow = v); num('gagc', v => P.agcWin = v); num('gtp', v => P.tpow = v); num('gclip', v => P.clip = v); num('gf1', v => P.f1 = v); num('gf2', v => P.f2 = v); num('gv', v => G.v = v);
    $('#ggain').onchange = (e) => { P.gain = e.target.value; gprCache = null; renderGPR(); }; $('#gtz').onchange = (e) => { P.tzero = e.target.checked; gprCache = null; renderGPR(); }; $('#gbg').onchange = (e) => { P.bgr = e.target.checked; gprCache = null; renderGPR(); };
    for (const b of $$('[data-gm]')) b.onclick = () => { G.mode = b.dataset.gm; G.pts = []; renderGPR(); };
    if ($('#gfit')) $('#gfit').onclick = () => { if (G.mode === 'hyp') { const f = TGPR.fitHyperbola(G.pts, p.separation || 0); if (f) { G.hyp.push({ prof: p.name, kind: 'hyperbole', ...f }); G.v = +f.v.toFixed(4); } }
      else G.hyp.push({ prof: p.name, kind: 'reflector', pts: G.pts.slice() }); G.pts = []; saveLocal(); renderGPR(); };
    if ($('#gpclr')) $('#gpclr').onclick = () => { G.pts = []; drawGPR(); };
    $('#xgdat').onclick = () => { const d = gprData(); const hdr = { name: p.name, ns: d.ns, ntr: d.ntr, dt_ns: d.dtns, dx_m: p.dxUser, t0_samples: d.t0, layout: 'float32, trace-major (data[trace*ns + sample])', processing: G.proc };
      const nm = p.name.split('/').pop(); download(`${nm}_traite.zip`, zipStore([[nm + '_traite.json', new TextEncoder().encode(JSON.stringify(hdr, null, 1))], [nm + '_traite.f32', new Uint8Array(d.data.buffer.slice(0))]]), 'application/zip'); };
    $('#xghyp').onclick = () => download(`${slug()}_radar_hyperboles.csv`, 'profile;kind;x0_m;t0_ns;depth_m;v_m_ns;eps_r;rms_ns;points\n' + G.hyp.map(h => `${h.prof};${h.kind};${fmt(h.x0)};${fmt(h.t0)};${fmt(h.depth)};${fmt(h.v)};${fmt(h.eps)};${fmt(h.rms)};${h.pts ? h.pts.map(q => q.x.toFixed(2) + ':' + q.t.toFixed(2)).join(' ') : ''}`).join('\n'), 'text/csv');
    drawGPR(); hypTable(); bindGFWI(p); drawGFWI();
  }
  function gprData() { const p = curGPR(); if (gprCache && gprCache.name === p.name) return gprCache; gprCache = { name: p.name, ...TGPR.processGPR(p, st.gpr.proc) }; return gprCache; }
  function drawGPR() { const G = st.gpr, p = curGPR(), cv = $('#cgpr'); if (!cv || !p) return; const d = gprData(), L = (d.ntr - 1) * p.dxUser, tmax = d.ns * d.dtns;
    const F = frame(cv, { x: [0, L], y: [0, tmax], flipY: true, aspect: 0.5, xl: T('distance (m)', 'distance (m)'), yl: T('temps double (ns)', 'two-way time (ns)') }), { g, X, Y } = F;
    // image: per-pixel nearest sample, robust scale = clip x std
    let s2 = 0, n = 0; for (let i = 0; i < d.data.length; i += 7) { s2 += d.data[i] ** 2; n++; } const sc = G.proc.clip * Math.sqrt(s2 / n) || 1;
    const x0 = X(0), x1 = X(L), y0 = Y(0), y1 = Y(tmax), w = Math.round(x1 - x0), h = Math.round(y1 - y0), img = g.createImageData(w * (window.devicePixelRatio || 1) | 0, h * (window.devicePixelRatio || 1) | 0), dpr = window.devicePixelRatio || 1;
    for (let py = 0; py < img.height; py++) for (let px = 0; px < img.width; px++) { const tr = Math.min(d.ntr - 1, Math.floor(px / img.width * d.ntr)), k = Math.min(d.ns - 1, Math.floor(py / img.height * d.ns)), v = Math.max(-1, Math.min(1, d.data[tr * d.ns + k] / sc)), c = 128 + 127 * v, o = 4 * (px + py * img.width); img.data[o] = img.data[o + 1] = img.data[o + 2] = c; img.data[o + 3] = 255; }
    g.putImageData(img, x0 * dpr, y0 * dpr); F.axes();
    // depth axis on the right
    g.fillStyle = F.ink; g.textAlign = 'left'; g.font = '11px system-ui'; for (let z = 0; z <= G.v * tmax / 2 + 1e-9; z += z < 2 ? 0.5 : 1) { const t = 2 * z / G.v; if (t > tmax) break; g.fillText(z + ' m', X(L) - 34, Y(t) + 4); }
    F.clip();
    for (const hh of G.hyp.filter(q => q.prof === p.name)) { g.strokeStyle = '#ff5c8a'; g.lineWidth = 2; g.beginPath();
      if (hh.kind === 'hyperbole') { let f = true; for (let x = Math.max(0, hh.x0 - 3); x <= Math.min(L, hh.x0 + 3); x += 0.05) { g[f ? 'moveTo' : 'lineTo'](X(x), Y(TGPR.hyper(x, hh.x0, hh.depth, hh.v, p.separation || 0))); f = false; } }
      else hh.pts.forEach((q, k) => g[k ? 'lineTo' : 'moveTo'](X(q.x), Y(q.t))); g.stroke(); }
    g.fillStyle = '#16a34a'; for (const q of G.pts) { g.beginPath(); g.arc(X(q.x), Y(q.t), 4, 0, 7); g.fill(); } g.restore();
    cv.onclick = (e) => { if (G.mode === 'look') return; const r = cv.getBoundingClientRect(); G.pts.push({ x: F.ix(e.clientX - r.left), t: F.iy(e.clientY - r.top) }); drawGPR(); const b = $('#gfit'); if (b) b.disabled = G.pts.length < (G.mode === 'hyp' ? 3 : 2); };
    cv.onmousemove = (e) => { const r = cv.getBoundingClientRect(), x = F.ix(e.clientX - r.left), t = F.iy(e.clientY - r.top); const c = $('#gcur'); if (c) c.textContent = `x ${x.toFixed(2)} m · t ${t.toFixed(1)} ns · z ≈ ${(G.v * t / 2).toFixed(2)} m (v = ${G.v} m/ns)`; };
  }
  function hypTable() { const G = st.gpr, el = $('#ghyp'); if (!el) return; const H = G.hyp.map((h, i) => [h, i]).filter(([h]) => h.prof === curGPR().name);
    el.innerHTML = H.length ? `<table class="t"><tr><th>${T('type', 'kind')}</th><th>x₀ (m)</th><th>t₀ (ns)</th><th>${T('prof.', 'depth')} (m)</th><th>v (m/ns)</th><th>ε<sub>r</sub></th><th>RMS (ns)</th><th></th></tr>${H.map(([h, i]) => `<tr><td>${h.kind === 'hyperbole' ? T('hyperbole', 'hyperbola') : T('réflecteur', 'reflector')}</td><td>${fmt(h.x0)}</td><td>${fmt(h.t0)}</td><td>${fmt(h.depth)}</td><td>${fmt(h.v)}</td><td>${fmt(h.eps)}</td><td>${fmt(h.rms)}</td><td><button class="chip" data-hdel="${i}">✕</button></td></tr>`).join('')}</table>`
      : `<p class="hint">${T('Aucune pour ce profil.', 'None for this profile.')}</p>`;
    for (const b of $$('[data-hdel]')) b.onclick = () => { G.hyp.splice(+b.dataset.hdel, 1); saveLocal(); renderGPR(); }; }

  // ---------------- radar full-waveform inversion on a window of a common-offset profile
  function gfwiCtl(p) { const G = st.gpr, W = G.fwi = G.fwi || { xa: 0, xb: 6, depth: 2, h: 0.04, every: 5, tmax: 60, mute: 10, sig: 5, iters: 4, bands: '', busy: false, msg: '', hist: [], res: null, tr: 0 };
    const L = ((p.ntr - 1) * p.dxUser).toFixed(1), fc = p.freqMHz || 250, num = (id, v, st2 = 'any') => `<input id="${id}" type="number" step="${st2}" value="${v}">`;
    return `<h2>${T('Inversion des formes d\'onde radar (FWI)', 'Radar full-waveform inversion (FWI)')}</h2>
      <p class="hint">${T('Sur une fenêtre du profil (0 à', 'On a window of the profile (0 to')} ${L} m). ${T('Chaque trace choisie est un couple émetteur–récepteur (écartement', 'Each chosen trace is a transmitter–receiver pair (offset')} ${p.separation || 0} m). ${T('Départ : ε<sub>r</sub> = (c/v)² avec la vitesse v ci-dessus (ajustez d\'abord une hyperbole), air au-dessus du sol. Calcul lourd : petite fenêtre, une trace sur 10 à 20.', 'Start: ε<sub>r</sub> = (c/v)² with the velocity v above (fit a hyperbola first), air above the ground. Heavy: small window, one trace in 10 to 20.')}</p>
      <div class="three"><div class="f"><label>x ${T('début', 'from')} (m)</label>${num('gwxa', W.xa, 0.5)}</div><div class="f"><label>x ${T('fin', 'to')} (m)</label>${num('gwxb', W.xb, 0.5)}</div><div class="f"><label>${T('profondeur', 'depth')} (m)</label>${num('gwdep', W.depth, 0.25)}</div></div>
      <div class="three"><div class="f"><label>${T('maille', 'cell')} (m)</label>${num('gwh', W.h, 0.01)}</div><div class="f"><label>${T('traces : 1 sur', 'traces: 1 in')}</label>${num('gwev', W.every, 1)}</div><div class="f"><label>t<sub>max</sub> (ns)</label>${num('gwtm', W.tmax, 5)}</div></div>
      <div class="three"><div class="f"><label>${T('ignorer avant', 'ignore before')} (ns)</label>${num('gwmu', W.mute, 1)}</div><div class="f"><label>σ ${T('du sol', 'of the ground')} (mS/m)</label>${num('gwsig', W.sig, 1)}</div><div class="f"><label>${T('itér. / bande', 'iter. / band')}</label>${num('gwit', W.iters, 1)}</div></div>
      <div class="f"><label>${T('bandes (MHz), étape par étape', 'bands (MHz), stage by stage')}</label><input id="gwb" value="${esc(W.bands || `${Math.round(fc * 0.25)}-${Math.round(fc * 0.6)}, ${Math.round(fc * 0.25)}-${Math.round(fc * 0.9)}`)}"></div>
      <label class="row hint"><input type="checkbox" id="gwbg" ${W.bgr !== false ? 'checked' : ''}> ${T('retirer la trace moyenne des données observées et calculées (supprime l\'onde directe et les résonances d\'antenne, garde réflexions et diffractions)', 'remove the mean trace from observed and computed data (removes the direct wave and antenna ringing, keeps reflections and diffractions)')}</label>
      <div class="row"><button class="btn" id="gwgo" ${W.busy ? 'disabled' : ''}>${T('Lancer la FWI radar', 'Run the radar FWI')}</button><button class="btn alt" id="gwstop" ${W.busy ? '' : 'disabled'}>stop</button></div><div class="status" id="gwstat">${esc(W.msg)}</div>`; }
  function gfwiView() { const W = st.gpr.fwi; if (!W || (!W.res && !W.busy)) return '';
    return `<div class="card"><h4>FWI radar — ε<sub>r</sub> <span class="row" id="gwleg"></span><span class="row"><button class="btn alt" id="xgwmod">CSV</button>${pngBtn('cgweps', 'fwi_radar_eps')}</span></h4><canvas id="cgweps"></canvas></div>
      <div class="card"><h4>${T('Traces observées (noir) et calculées (rose)', 'Observed (black) and computed (pink) traces')} ${pngBtn('cgwav', 'fwi_radar_traces')}</h4><canvas id="cgwav"></canvas></div>
      <div class="card"><h4>${T('Écart (1 − corrélation moyenne)', 'Misfit (1 − mean correlation)')} ${pngBtn('cgwJ', 'fwi_radar_convergence')}</h4><canvas id="cgwJ"></canvas></div>`; }
  function bindGFWI(p) { const W = st.gpr.fwi; if (!W) return; const on = (id, k, f = Number) => { const e = $('#' + id); if (e) e.onchange = () => { W[k] = f(e.value); saveLocal(); }; };
    on('gwxa', 'xa'); on('gwxb', 'xb'); on('gwdep', 'depth'); on('gwh', 'h'); on('gwev', 'every'); on('gwtm', 'tmax'); on('gwmu', 'mute'); on('gwsig', 'sig'); on('gwit', 'iters'); on('gwb', 'bands', String); const bg = $('#gwbg'); if (bg) bg.onchange = () => { W.bgr = bg.checked; saveLocal(); };
    if ($('#gwgo')) $('#gwgo').onclick = () => runGFWI(p); if ($('#gwstop')) $('#gwstop').onclick = () => { if (gfwiWorker) gfwiWorker.terminate(); gfwiWorker = null; W.busy = false; W.msg += ' · ' + T('arrêté', 'stopped'); renderGPR(); };
    if ($('#xgwmod')) $('#xgwmod').onclick = () => { const R = W.res; if (!R) return; let s = 'x_m;depth_m;eps_r;v_m_ns\n'; for (let j = R.air; j < R.nz; j++) for (let i = 0; i < R.nx; i++) { const e = R.par.epsr[i + j * R.nx]; s += `${(R.x0 + i * R.h).toFixed(3)};${((j - R.air) * R.h).toFixed(3)};${e.toFixed(2)};${(0.2998 / Math.sqrt(e)).toFixed(4)}\n`; } download(`${slug()}_fwi_radar.csv`, s, 'text/csv'); }; }
  let gfwiWorker = null;
  function runGFWI(p) { const G = st.gpr, W = G.fwi, d = TGPR.processGPR(p, { dewow: G.proc.dewow, tzero: G.proc.tzero }), dt = d.dtns * 1e-9, h = W.h, air = 6, sep = p.separation || 0;
    const xa = Math.max(0, Math.min(W.xa, W.xb)), xb = Math.min((p.ntr - 1) * p.dxUser, Math.max(W.xa, W.xb)), x0 = xa - 0.5, nx = Math.round((xb + 0.5 - x0) / h) + 1, nzg = Math.round(W.depth / h) + 1, nz = nzg + air;
    const er0 = (0.2998 / G.v) ** 2, epsr = new Float64Array(nx * nz), sig = new Float64Array(nx * nz); for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const q = i + j * nx; epsr[q] = j < air ? 1 : er0; sig[q] = j < air ? 0 : W.sig * 1e-3; }
    const shots = []; for (let i = Math.ceil(xa / p.dxUser); i * p.dxUser <= xb; i += Math.max(1, W.every)) { const x = i * p.dxUser; shots.push({ sx: x - sep / 2, sz: air * h, recs: [{ x: x + sep / 2, z: air * h, data: d.data.subarray(i * d.ns, (i + 1) * d.ns), dt, tpick: W.mute > 0 ? W.mute * 1e-9 : NaN }], xm: x }); }
    if (shots.length < 2) { W.msg = T('Fenêtre trop petite.', 'Window too small.'); renderGPR(); return; }
    const fcM = p.freqMHz || 250, stages = (W.bands || `${Math.round(fcM * 0.25)}-${Math.round(fcM * 0.6)}, ${Math.round(fcM * 0.25)}-${Math.round(fcM * 0.9)}`).split(/[,;]/).map(b => b.split(/[-–]/).map(v => +v * 1e6)).filter(b => b.length === 2 && b.every(isFinite));
    const cfg = { kind: 'gpr', nx, nz, h, x0, pad: 14, start: { epsr, sig }, shots: shots.map(({ xm, ...s }) => s), stages, tmax: W.tmax * 1e-9, iters: W.iters, f0: (p.freqMHz || 250) * 1e6 * 0.6,
      window: W.mute > 0 ? { pre: 0, len: 1 } : null, to2D: false, invert: ['epsr'], airRows: air, smooth: 1.5, removeMean: W.bgr !== false };
    W.busy = true; W.hist = []; W.msg = T('préparation…', 'preparing…'); W.res = { nx, nz, h, x0, air, par: { epsr }, xs: shots.map(s => s.xm) }; renderGPR();
    const base = location.href.replace(/[^/]*$/, ''), src = `importScripts('${base}tseis.js','${base}lab-engine.js','${base}tfwi.js'); onmessage = (ev) => { try { for (const r of TFWI.invert(ev.data)) { if (r.type === 'iter') postMessage({ type: 'iter', stage: r.stage, it: r.it, J: r.J, stalled: !!r.stalled, par: r.par, syn: r.syn.map(s => s.map(t => Float32Array.from(t))), obs: r.obs.map(s => s.map(t => Float32Array.from(t))), win: r.win.map(s => s.map(w => w && Float32Array.from(w))) }); else postMessage(r); } postMessage({ type: 'done' }); } catch (e) { postMessage({ type: 'error', msg: e.message }); } };`;
    try { if (gfwiWorker) gfwiWorker.terminate(); gfwiWorker = new Worker(URL.createObjectURL(new Blob([src], { type: 'text/javascript' }))); } catch (e) { W.busy = false; W.msg = e.message; renderGPR(); return; }
    const st4 = (m) => { const e = $('#gwstat'); if (e) e.textContent = m; };
    gfwiWorker.onmessage = (ev) => { const r = ev.data;
      if (r.type === 'stage') { W.res.dt = r.dt; W.msg = `${T('bande', 'band')} ${(r.f1 / 1e6).toFixed(0)}–${(r.f2 / 1e6).toFixed(0)} MHz · ${r.nt} ${T('pas', 'steps')}`; st4(W.msg); }
      else if (r.type === 'iter') { Object.assign(W.res, { par: { epsr: r.par.epsr }, syn: r.syn, obs: r.obs, win: r.win }); W.hist.push({ stage: r.stage, it: r.it, J: r.J }); W.msg = `${T('bande', 'band')} ${r.stage} · ${T('itération', 'iteration')} ${r.it} · ${T('écart', 'misfit')} ${r.J.toFixed(4)}${r.stalled ? ' · ' + T('plus de progrès', 'no more progress') : ''}`; st4(W.msg); drawGFWI(); }
      else if (r.type === 'done') { W.busy = false; W.msg += ' · ' + T('terminé', 'done'); renderGPR(); }
      else if (r.type === 'error') { W.busy = false; W.msg = r.msg; renderGPR(); } };
    gfwiWorker.postMessage(cfg); }
  function drawGFWI() { const W = st.gpr.fwi, R = W && W.res; if (!R || !$('#cgweps')) return;
    const xE = [], zE = []; for (let i = 0; i <= R.nx; i++) xE.push(R.x0 + (i - 0.5) * R.h); for (let j = 0; j <= R.nz - R.air; j++) zE.push(Math.max(0, (j - 0.5) * R.h));
    const e = R.par.epsr.slice(R.air * R.nx), gcb = CB('cgweps', Math.min(...e), Math.max(...e), 'viridis'), lo = gcb.lo, hi = gcb.hi, cv = $('#cgweps');
    const F = frame(cv, { x: [xE[0], xE.at(-1)], y: [0, zE.at(-1)], flipY: true, aspect: Math.min(0.6, Math.max(0.22, zE.at(-1) / (xE.at(-1) - xE[0]) * 1.3)), xl: T('distance (m)', 'distance (m)'), yl: T('profondeur (m)', 'depth (m)') });
    drawGrid(F, e, R.nx, R.nz - R.air, xE, zE, (v) => cmap(gcb.cm, (v - lo) / ((hi - lo) || 1))); F.axes(); $('#gwleg').innerHTML = legend(gcb.cm, lo, hi, 'ε_r', false, 'cgweps');
    const c2 = $('#cgwav'); if (c2 && R.syn) { const nt = R.obs[0][0].length, dt = R.dt * 1e9, xs = R.xs, dx = xs.length > 1 ? xs[1] - xs[0] : 0.5, G2 = frame(c2, { x: [xs[0] - dx, xs.at(-1) + dx], y: [0, nt * dt], flipY: true, aspect: 0.55, xl: T('distance (m)', 'distance (m)'), yl: 't (ns)' }), g = G2.g; G2.clip();
      xs.forEach((x, k) => { const w = R.win[k][0] || null, o = R.obs[k][0], s2 = R.syn[k][0], f = (a) => (w ? a.map((v, n) => v * w[n]) : a), oo = f(o), ss = f(s2), no = Math.max(...oo.map(Math.abs)) || 1, ns = Math.max(...ss.map(Math.abs)) || 1;
        for (const [arr, nm, col] of [[oo, no, G2.ink], [ss, ns, '#ff5c8a']]) { g.strokeStyle = col; g.lineWidth = 1.1; g.beginPath(); for (let n = 0; n < nt; n++) g[n ? 'lineTo' : 'moveTo'](G2.X(x + 0.45 * dx * arr[n] / nm), G2.Y(n * dt)); g.stroke(); } });
      g.restore(); G2.axes(); }
    const cj = $('#cgwJ'); if (cj && W.hist.length) { const H = W.hist, F2 = frame(cj, { x: [0, H.length - 1 || 1], y: [0, Math.max(...H.map(h => h.J)) * 1.1], aspect: 0.22, xl: T('itération', 'iteration'), yl: '1 − corr' }); F2.axes(); F2.g.strokeStyle = '#ff5c8a'; F2.g.lineWidth = 2; F2.g.beginPath(); H.forEach((h, k) => F2.g[k ? 'lineTo' : 'moveTo'](F2.X(k), F2.Y(h.J))); F2.g.stroke(); } }
  // ================================================================== JOINT INTERPRETATION (petrophysics + geological classes)
  const GEO_COL = ['#d9b26f', '#8c6d4f', '#6f8a73', '#9aa3ad', '#c46b4f', '#5b6b7d'];
  function jointState() { return st.joint = st.joint || { use: { seis: true, ert: true, gpr: true }, off: { seis: 0, ert: 0, gpr: 0 }, gprConst: false, dx: 0.5, depth: 0,
    a: 1, m: 2, n: 2, rhow: 10, alpha: 0.02, Tsurf: 6, Tdeep: 12, dT: 2.5, petro: 'topp', epsS: 5, vRock: 1800, vSoil: 800, k: 4, names: {}, map: 'classes' }; }
  // samplers of each method's model in its own x coordinate and depth below the surface; null when there is no model
  function samplers() { const S = st.seis, W = st.fwi, E2 = st.ert.result, G = st.gpr, out = {};
    if (W.res && W.hist && W.hist.length) { const R = W.res; out.seis = { name: 'FWI', x0: R.x0, x1: R.x0 + (R.nx - 1) * R.h, z1: (R.nz - 1) * R.h, f: (x, z) => { const i = (x - R.x0) / R.h, j = z / R.h; if (i < 0 || j < 0 || i > R.nx - 1 || j > R.nz - 1) return NaN; return R.par.vp[Math.round(i) + Math.round(j) * R.nx]; } }; }
    else if (S.tomo.result) { const R = S.tomo.result, gm = R.gm; out.seis = { name: 'tomo', x0: gm.x0, x1: gm.x0 + (gm.nx - 1) * gm.h, z1: (gm.nz - 1) * gm.h - (gm.surf ? Math.max(...gm.surf) : 0), f: (x, z) => { if (x < gm.x0 || x > gm.x0 + (gm.nx - 1) * gm.h) return NaN; const zz = z + (gm.surf ? surfDepth(gm, x) : 0); if (zz > (gm.nz - 1) * gm.h) return NaN;
      const cv = R.cov[Math.round((x - gm.x0) / gm.h) + Math.round(zz / gm.h) * gm.nx]; if (!(cv > 0.05 * gm.h)) return NaN; return 1 / TSEIS.sampleN(gm, R.slow, x, zz); } }; }
    if (E2) { const ms = E2.mesh, pe = ms.pxEdges, ze = ms.pzEdges; out.ert = { name: 'ERT', x0: pe[0], x1: pe.at(-1), z1: ze.at(-1), f: (x, z) => { if (x < pe[0] || x > pe.at(-1) || z > ze.at(-1)) return NaN; let px = 0; while (px < ms.npx - 1 && x > pe[px + 1]) px++; let pz = 0; while (pz < ms.npz - 1 && z > ze[pz + 1]) pz++; return Math.exp(E2.m[px + pz * ms.npx]); } }; }
    const GR = G.fwi && G.fwi.res && G.fwi.hist && G.fwi.hist.length ? G.fwi.res : null;
    if (GR) out.gpr = { name: 'FWI radar', x0: GR.x0, x1: GR.x0 + (GR.nx - 1) * GR.h, z1: (GR.nz - GR.air - 1) * GR.h, f: (x, z) => { const i = Math.round((x - GR.x0) / GR.h), j = Math.round(z / GR.h) + GR.air; if (i < 0 || i >= GR.nx || j >= GR.nz) return NaN; return GR.par.epsr[i + j * GR.nx]; } };
    else if (G.profs.length && jointState().gprConst) { const p = G.profs[G.cur], er = (0.2998 / G.v) ** 2, L = (p.ntr - 1) * p.dxUser, z1 = G.v * p.timeWindow / 2; out.gpr = { name: T('radar (v constante)', 'radar (constant v)'), x0: 0, x1: L, z1, f: (x, z) => (x >= 0 && x <= L && z <= z1 ? er : NaN) }; }
    return out; }
  const epsW = (T0) => 87.74 - 0.40008 * T0 + 9.398e-4 * T0 * T0 - 1.41e-6 * T0 ** 3;   // free water permittivity vs temperature (°C)
  function computeJoint() { const J = jointState(), sm = samplers(), use = Object.keys(sm).filter(k => J.use[k]); if (!use.length) return null;
    // the section covers the part of the line that all ticked methods see (else all of it)
    let xa = Math.max(...use.map(k => sm[k].x0 + J.off[k])), xb = Math.min(...use.map(k => sm[k].x1 + J.off[k]));
    if (!(xb - xa > 2 * J.dx)) { xa = Math.min(...use.map(k => sm[k].x0 + J.off[k])); xb = Math.max(...use.map(k => sm[k].x1 + J.off[k])); }
    const zb = J.depth > 0 ? J.depth : Math.min(...use.map(k => sm[k].z1)), h = J.dx;
    const nx = Math.max(2, Math.round((xb - xa) / h)), nz = Math.max(2, Math.round(zb / h)), N = nx * nz, F = { vp: new Float64Array(N).fill(NaN), rho: new Float64Array(N).fill(NaN), eps: new Float64Array(N).fill(NaN) };
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const x = xa + (i + 0.5) * h, z = (j + 0.5) * h, q = i + j * nx;
      if (use.includes('seis')) F.vp[q] = sm.seis.f(x - J.off.seis, z); if (use.includes('ert')) F.rho[q] = sm.ert.f(x - J.off.ert, z); if (use.includes('gpr')) F.eps[q] = sm.gpr.f(x - J.off.gpr, z); }
    // temperature with depth (seasonal wave damped over dT metres) and its effect on the pore water
    const Tz = (z) => J.Tdeep + (J.Tsurf - J.Tdeep) * Math.exp(-z / Math.max(0.1, J.dT)), P = { T: new Float64Array(N), thR: new Float64Array(N).fill(NaN), thE: new Float64Array(N).fill(NaN), phi: new Float64Array(N).fill(NaN), sw: new Float64Array(N).fill(NaN), rho25: new Float64Array(N).fill(NaN) };
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const q = i + j * nx, z = (j + 0.5) * h, Tq = Tz(z), rw = J.rhow * (1 + J.alpha * (25 - Tq)) / 1;   // rho_w(T) = rho_w(25) / (1 + alpha (T - 25)) ~ rho_w(25)(1 + alpha (25 - T))
      P.T[q] = Tq; const e = F.eps[q], r = F.rho[q];
      if (isFinite(e)) P.thR[q] = J.petro === 'topp' ? Math.max(0, -5.3e-2 + 2.92e-2 * e - 5.5e-4 * e * e + 4.3e-6 * e ** 3) : Math.max(0, (Math.sqrt(e) - Math.sqrt(J.epsS)) / (Math.sqrt(epsW(Tq)) - 1));   // Topp 1980, or CRIM with phi ~ theta bound
      if (isFinite(r)) { P.rho25[q] = r / (1 + J.alpha * (25 - Tq)); P.thE[q] = Math.min(1, Math.pow(J.a * rw / r, 1 / J.n)); }   // Archie with m = n: rho = a rho_w theta^-n
      if (isFinite(r) && isFinite(P.thR[q]) && P.thR[q] > 0 && J.m !== J.n) { const ph = Math.pow(r * P.thR[q] ** J.n / (J.a * rw), 1 / (J.n - J.m)); if (isFinite(ph)) { P.phi[q] = Math.min(0.7, Math.max(0.01, ph)); P.sw[q] = Math.min(1, P.thR[q] / P.phi[q]); } } }
    // geological classes: k-means on the standardised features that are present
    const feats = [['rho', (v) => Math.log10(v)], ['vp', (v) => v], ['eps', (v) => v]].filter(([k]) => (k === 'rho' && use.includes('ert')) || (k === 'vp' && use.includes('seis')) || (k === 'eps' && use.includes('gpr')));
    const idx = [], X = []; for (let q = 0; q < N; q++) { const row = feats.map(([k, f]) => f(F[k][q])); if (row.every(isFinite)) { idx.push(q); X.push(row); } }
    // a feature that is constant (e.g. radar with a single velocity) cannot separate classes: drop it from the clustering
    for (let c = feats.length - 1; c >= 0; c--) { let lo = Infinity, hi = -Infinity; for (const r of X) { lo = Math.min(lo, r[c]); hi = Math.max(hi, r[c]); } if (feats.length > 1 && !(hi - lo > 1e-9 * (Math.abs(hi) + 1))) { feats.splice(c, 1); X.forEach(r => r.splice(c, 1)); } }
    let cls = null, cent = [], stats = null;
    if (X.length > J.k * 5 && feats.length) { const d = feats.length, mu = Array(d).fill(0), sd = Array(d).fill(0); for (const r of X) r.forEach((v, c) => { mu[c] += v / X.length; }); for (const r of X) r.forEach((v, c) => { sd[c] += (v - mu[c]) ** 2 / X.length; }); sd.forEach((v, c) => { sd[c] = Math.sqrt(v) || 1; });
      const Z = X.map(r => r.map((v, c) => (v - mu[c]) / sd[c])), k = Math.min(J.k, 6);
      // k-means++ with a fixed seed (reproducible)
      let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647); const C = [Z[Math.floor(rnd() * Z.length)].slice()];
      while (C.length < k) { const dd = Z.map(z => Math.min(...C.map(c => c.reduce((s2, v, i) => s2 + (z[i] - v) ** 2, 0)))), tot = dd.reduce((a, b) => a + b, 0); let r = rnd() * tot, i = 0; while ((r -= dd[i]) > 0 && i < Z.length - 1) i++; C.push(Z[i].slice()); }
      const lab = new Int32Array(Z.length); for (let it = 0; it < 40; it++) { let ch = 0; Z.forEach((z, n) => { let b = 0, bd = Infinity; C.forEach((c, j) => { const dd = c.reduce((s2, v, i) => s2 + (z[i] - v) ** 2, 0); if (dd < bd) { bd = dd; b = j; } }); if (lab[n] !== b) { lab[n] = b; ch++; } });
        C.forEach((c, j) => { const m2 = Z.filter((_, n) => lab[n] === j); if (m2.length) c.forEach((_, i) => { c[i] = m2.reduce((s2, z) => s2 + z[i], 0) / m2.length; }); }); if (!ch) break; }
      // order classes by depth of their centre of mass (shallow first) so colours stay stable
      const zc = C.map((_, j) => { const qs = idx.filter((_, n) => lab[n] === j); return qs.reduce((s2, q) => s2 + Math.floor(q / nx), 0) / Math.max(1, qs.length); }), order = zc.map((v, j) => [v, j]).sort((a, b) => a[0] - b[0]).map(p => p[1]), rank = new Int32Array(k); order.forEach((j, r) => { rank[j] = r; });
      cls = new Int32Array(N).fill(-1); idx.forEach((q, n) => { cls[q] = rank[lab[n]]; });
      cent = order.map(j => { const o = {}; feats.forEach(([kk], i) => { const v = C[j][i] * sd[i] + mu[i]; o[kk] = kk === 'rho' ? 10 ** v : v; }); o.n = lab.filter(l => l === j).length; return o; });
      nameClasses(cent, J); stats = { feats: feats.map(f => f[0]), n: X.length }; }
    return { nx, nz, h, xa, F, P, cls, cent, stats, sm, use }; }
  // names from absolute thresholds first, then from contrasts between classes so that two classes never get the same name
  function nameClasses(cent, J) { const has = (c, k) => isFinite(c[k]), used = new Set();
    const absName = (c) => { if (has(c, 'vp') && c.vp >= J.vRock) return T('roche (calcaire, grès…)', 'rock (limestone, sandstone…)');
      if (has(c, 'rho') && c.rho < 20) return T('argile / sol saturé', 'clay / saturated soil');
      if (has(c, 'eps') && c.eps > 18) return T('sol très humide', 'very wet soil');
      if (has(c, 'rho') && c.rho > 300) return T('sable / graviers secs, remblai', 'dry sand / gravel, fill'); return null; };
    const rel = (c) => { const r = (k) => { const v = cent.filter(d => has(d, k)).map(d => d[k]).sort((a, b) => a - b); return v.length > 1 ? v.indexOf(c[k]) / (v.length - 1) : 0.5; };
      const rr = has(c, 'rho') ? r('rho') : 0.5, rv = has(c, 'vp') ? r('vp') : 0.5, re = has(c, 'eps') ? r('eps') : 0.5;
      if (rv >= 0.99 && rv > rr) return T('sol compact / roche altérée', 'compact soil / weathered rock');
      if (rr <= 0.01 || re >= 0.99) return T('limon argileux humide', 'wet clayey silt');
      if (rr >= 0.99) return T('sol sableux sec', 'dry sandy soil');
      if (rv <= 0.01) return T('sol meuble de surface', 'loose topsoil');
      return T('limon', 'silt'); };
    cent.forEach((c, i) => { let n = absName(c) || rel(c); if (used.has(n)) n = n + ' (' + (i + 1) + ')'; used.add(n); c.auto = n; }); }
  let JR = null;
  function renderJoint() { const J = jointState(), sm = samplers(), has = (k) => !!sm[k];
    const num = (id, v, step = 'any') => `<input id="${id}" type="number" step="${step}" value="${v}">`;
    const src = (k, fr, en) => `<div class="two"><label class="row hint"><input type="checkbox" data-ju="${k}" ${J.use[k] && has(k) ? 'checked' : ''} ${has(k) ? '' : 'disabled'}> ${T(fr, en)} ${has(k) ? '<span class="ok">(' + esc(sm[k].name) + ')</span>' : '<span class="warn">' + T('pas encore de modèle', 'no model yet') + '</span>'}</label><div class="f"><label>${T('début sur la ligne commune (m)', 'start on the common line (m)')}</label><input data-jo="${k}" type="number" step="0.5" value="${J.off[k]}"></div></div>`;
    $('#ctl').innerHTML = `<h2>${T('Interprétation conjointe', 'Joint interpretation')}</h2>
      <p class="hint">${T('Les trois méthodes voient la même chose sous trois angles : la vitesse sismique dépend de la rigidité (roche, compaction), la résistivité de l\'eau et de l\'argile, la permittivité radar presque uniquement de la quantité d\'eau. Mis sur une même ligne, on en tire teneur en eau, porosité, effet de la température, et une coupe par grands ensembles.', 'The three methods see the same ground from three angles: seismic velocity depends on stiffness (rock, compaction), resistivity on water and clay, radar permittivity almost only on the amount of water. Put on a common line, they give water content, porosity, the temperature effect, and a section by main units.')}</p>
      <h3>${T('Modèles utilisés', 'Models used')}</h3>${src('seis', 'sismique (V<sub>p</sub>)', 'seismic (V<sub>p</sub>)')}${src('ert', 'résistivité', 'resistivity')}${src('gpr', 'radar (ε<sub>r</sub>)', 'radar (ε<sub>r</sub>)')}
      <label class="row hint"><input type="checkbox" id="jgc" ${J.gprConst ? 'checked' : ''}> ${T('sans FWI radar : utiliser la vitesse des hyperboles (ε<sub>r</sub> constant)', 'without radar FWI: use the hyperbola velocity (constant ε<sub>r</sub>)')}</label>
      <p class="hint">${T('Les méthodes doivent être sur la même ligne (ou parallèles et proches) : donnez la position de leur début sur une ligne commune.', 'The methods must be on the same line (or close and parallel): give the position of their start on a common line.')}</p>
      <div class="two"><div class="f"><label>${T('maille (m)', 'cell (m)')}</label>${num('jdx', J.dx, 0.1)}</div><div class="f"><label>${T('profondeur (m, 0 = auto)', 'depth (m, 0 = auto)')}</label>${num('jdep', J.depth, 1)}</div></div>
      <h3>${T('Eau : radar', 'Water: radar')}</h3>
      <div class="two"><div class="f"><label>${T('loi', 'law')}</label><select id="jpet"><option value="topp" ${J.petro === 'topp' ? 'selected' : ''}>Topp (1980)</option><option value="crim" ${J.petro === 'crim' ? 'selected' : ''}>CRIM</option></select></div><div class="f"><label>ε<sub>r</sub> ${T('des grains (CRIM)', 'of the grains (CRIM)')}</label>${num('jes', J.epsS, 0.5)}</div></div>
      <h3>${T('Eau et argile : résistivité (Archie)', 'Water and clay: resistivity (Archie)')}</h3>
      <p class="hint">ρ = a ρ<sub>w</sub> φ<sup>−m</sup> S<sub>w</sub><sup>−n</sup> ; ${T('avec m = n : ρ = a ρ<sub>w</sub> θ<sup>−n</sup> (θ = φ S<sub>w</sub>). Si m ≠ n, radar + ERT donnent aussi φ et S<sub>w</sub>.', 'with m = n: ρ = a ρ<sub>w</sub> θ<sup>−n</sup> (θ = φ S<sub>w</sub>). If m ≠ n, radar + ERT also give φ and S<sub>w</sub>.')}</p>
      <div class="three"><div class="f"><label>a</label>${num('ja', J.a, 0.1)}</div><div class="f"><label>m</label>${num('jm', J.m, 0.1)}</div><div class="f"><label>n</label>${num('jn', J.n, 0.1)}</div></div>
      ${(st.proj.water || []).some(w => isFinite(cond25(w))) ? `<div class="row"><button class="btn alt" id="jrwW">ρ<sub>w</sub> ← ${T('prélèvements d\'eau (médiane)', 'water samples (median)')}</button></div>` : ''}
      <div class="two"><div class="f"><label>ρ<sub>w</sub> ${T('de l\'eau à 25 °C', 'of the water at 25 °C')} (Ω·m)</label>${num('jrw', J.rhow, 1)}</div><div class="f"><label>α (/°C)</label>${num('jal', J.alpha, 0.001)}</div></div>
      <p class="hint">${T('Attention : l\'argile conduit aussi par la surface de ses grains ; Archie surestime alors la teneur en eau (θ proche de 1 = signe d\'argile).', 'Beware: clay also conducts along its grain surfaces; Archie then overestimates the water content (θ near 1 = sign of clay).')}</p>
      <h3>${T('Température', 'Temperature')}</h3>
      <p class="hint">${T('L\'eau conduit ~2 % de mieux par °C : à 6 °C, ρ<sub>w</sub> est ~40 % plus forte qu\'à 25 °C. Onde saisonnière amortie avec la profondeur : T(z) = T<sub>prof</sub> + (T<sub>surf</sub> − T<sub>prof</sub>) e<sup>−z/d</sup>.', 'Water conducts ~2 % better per °C: at 6 °C, ρ<sub>w</sub> is ~40 % higher than at 25 °C. Seasonal wave damped with depth: T(z) = T<sub>deep</sub> + (T<sub>surf</sub> − T<sub>deep</sub>) e<sup>−z/d</sup>.')}</p>
      <div class="three"><div class="f"><label>T<sub>surf</sub> (°C)</label>${num('jts', J.Tsurf, 0.5)}</div><div class="f"><label>T<sub>prof</sub> (°C)</label>${num('jtd', J.Tdeep, 0.5)}</div><div class="f"><label>d (m)</label>${num('jdt', J.dT, 0.5)}</div></div>
      <h3>${T('Roche : sismique', 'Rock: seismic')}</h3>
      <div class="two"><div class="f"><label>${T('roche si V<sub>p</sub> ≥', 'rock if V<sub>p</sub> ≥')} (m/s)</label>${num('jvr', J.vRock, 50)}</div><div class="f"><label>${T('sol meuble si V<sub>p</sub> <', 'loose soil if V<sub>p</sub> <')} (m/s)</label>${num('jvs', J.vSoil, 50)}</div></div>
      <h3>${T('Grands ensembles', 'Main units')}</h3>
      <div class="f"><label>${T('nombre de classes', 'number of classes')}</label>${num('jk', J.k, 1)}</div>
      <button class="btn" id="jgo">${T('Calculer', 'Compute')}</button>`;
    $('#view').innerHTML = `<div class="card"><h4>${T('Coupe interprétée', 'Interpreted section')} <span class="row"><select id="jmap">${[['classes', T('grands ensembles', 'main units')], ['thR', T('teneur en eau θ (radar)', 'water content θ (radar)')], ['thE', T('teneur en eau θ (ERT, Archie)', 'water content θ (ERT, Archie)')], ['phi', T('porosité φ (radar + ERT)', 'porosity φ (radar + ERT)')], ['sw', T('saturation S<sub>w</sub>', 'saturation S<sub>w</sub>')], ['T', T('température T(z)', 'temperature T(z)')], ['rho25', T('résistivité ramenée à 25 °C', 'resistivity at 25 °C')], ['vp', 'V<sub>p</sub>'], ['rho', T('résistivité', 'resistivity')], ['eps', 'ε<sub>r</sub>']].map(([k, t]) => `<option value="${k}" ${J.map === k ? 'selected' : ''}>${t}</option>`).join('')}</select>${pngBtn('cjoint', 'coupe_interpretee')}</span></h4><canvas id="cjoint"></canvas><div id="jleg" class="hint"></div></div>
      <div class="card"><h4>${T('Diagramme croisé des propriétés', 'Cross-plot of the properties')} ${pngBtn('cjx', 'diagramme_croise')}</h4><canvas id="cjx"></canvas></div>
      <div class="card"><h4>${T('Les classes et leur nom', 'The classes and their names')} <span class="row"><button class="btn alt" id="xjcsv">CSV</button></span></h4><div id="jtab"></div><p class="hint">${T('Les noms sont proposés d\'après les valeurs typiques ; corrigez-les avec ce que vous avez vu sur le terrain (affleurement, tarière, puits…).', 'Names are suggested from typical values; correct them with what you saw in the field (outcrop, auger, well…).')}</p></div>`;
    const set = (id, k) => { const e = $('#' + id); if (e) e.onchange = () => { J[k] = e.type === 'number' ? +e.value : e.value; saveLocal(); go(); }; };
    [['jdx', 'dx'], ['jdep', 'depth'], ['jpet', 'petro'], ['jes', 'epsS'], ['ja', 'a'], ['jm', 'm'], ['jn', 'n'], ['jrw', 'rhow'], ['jal', 'alpha'], ['jts', 'Tsurf'], ['jtd', 'Tdeep'], ['jdt', 'dT'], ['jvr', 'vRock'], ['jvs', 'vSoil'], ['jk', 'k']].forEach(([a, b]) => set(a, b));
    for (const e of $$('[data-ju]')) e.onchange = () => { J.use[e.dataset.ju] = e.checked; saveLocal(); go(); };
    for (const e of $$('[data-jo]')) e.onchange = () => { J.off[e.dataset.jo] = +e.value; saveLocal(); go(); };
    $('#jgc').onchange = (e) => { J.gprConst = e.target.checked; saveLocal(); renderJoint(); };
    if ($('#jrwW')) $('#jrwW').onclick = () => { const v = (st.proj.water || []).map(cond25).filter(isFinite).map(c => 1e4 / c).sort((a, b) => a - b); J.rhow = +v[v.length >> 1].toFixed(1); saveLocal(); renderJoint(); };
    $('#jmap').onchange = (e) => { J.map = e.target.value; drawJoint(); }; $('#jgo').onclick = go;
    $('#xjcsv').onclick = () => { if (!JR) return; let s2 = 'x_m;depth_m;vp_m_s;rho_ohm_m;eps_r;theta_radar;theta_ert;porosity;saturation;T_C;class;class_name\n'; const f = (v, d = 3) => (isFinite(v) ? (+v).toFixed(d) : '');
      for (let j = 0; j < JR.nz; j++) for (let i = 0; i < JR.nx; i++) { const q = i + j * JR.nx, c = JR.cls ? JR.cls[q] : -1; s2 += `${(JR.xa + (i + 0.5) * JR.h).toFixed(2)};${((j + 0.5) * JR.h).toFixed(2)};${f(JR.F.vp[q], 0)};${f(JR.F.rho[q], 1)};${f(JR.F.eps[q], 2)};${f(JR.P.thR[q])};${f(JR.P.thE[q])};${f(JR.P.phi[q])};${f(JR.P.sw[q])};${f(JR.P.T[q], 1)};${c >= 0 ? c + 1 : ''};${c >= 0 ? (J.names[c] || JR.cent[c].auto) : ''}\n`; }
      download(`${slug()}_interpretation_conjointe.csv`, s2, 'text/csv'); };
    function go() { JR = computeJoint(); drawJoint(); }
    go(); bindPng();
  }
  function drawJoint() { const J = jointState(), cv = $('#cjoint'); if (!cv) return; const R = JR;
    if (!R) { cv.style.height = '60px'; $('#jleg').textContent = T('Aucun modèle : lancez une tomographie, une inversion ERT ou une FWI radar.', 'No model: run a tomography, an ERT inversion or a radar FWI.'); $('#jtab').innerHTML = ''; return; }
    const xE = [], zE = []; for (let i = 0; i <= R.nx; i++) xE.push(R.xa + i * R.h); for (let j = 0; j <= R.nz; j++) zE.push(j * R.h);
    const F = frame(cv, { x: [xE[0], xE.at(-1)], y: [0, zE.at(-1)], flipY: true, aspect: Math.min(0.6, Math.max(0.22, zE.at(-1) / (xE.at(-1) - xE[0]) * 1.4)), xl: T('position sur la ligne commune (m)', 'position on the common line (m)'), yl: T('profondeur (m)', 'depth (m)') });
    const pick = { vp: R.F.vp, rho: R.F.rho, eps: R.F.eps, thR: R.P.thR, thE: R.P.thE, phi: R.P.phi, sw: R.P.sw, T: R.P.T, rho25: R.P.rho25 };
    if (J.map === 'classes') { if (!R.cls) { $('#jleg').textContent = T('Pas assez de cellules couvertes par toutes les méthodes cochées : décochez-en une, ou recalez les débuts.', 'Not enough cells covered by all ticked methods: untick one, or adjust the starts.'); F.axes(); }
      else { drawGrid(F, Float64Array.from(R.cls, c => (c < 0 ? NaN : c)), R.nx, R.nz, xE, zE, (c) => [...hex(GEO_COL[c % GEO_COL.length]), 1]);
        F.axes();
        $('#jleg').innerHTML = R.cent.map((c, i) => `<span class="row" style="display:inline-flex;margin-right:14px"><span style="display:inline-block;width:14px;height:14px;border-radius:3px;background:${GEO_COL[i % GEO_COL.length]}"></span> ${esc(J.names[i] || c.auto)}</span>`).join(''); } }
    else { const a = pick[J.map], vals = Array.from(a).filter(isFinite); if (!vals.length) { $('#jleg').textContent = T('Pas de données pour cette carte (il faut les méthodes correspondantes).', 'No data for this map (the matching methods are needed).'); F.axes(); }
      else { const lg = J.map === 'rho' || J.map === 'rho25', tr = (v) => (lg ? Math.log10(v) : v), jcb = CB('cjoint_' + J.map, Math.min(...vals.map(tr)), Math.max(...vals.map(tr)), ['thR', 'thE', 'sw'].includes(J.map) ? 'viridis' : J.map === 'T' ? 'plasma_r' : lg ? 'rainbow' : 'plasma_r', lg), lo = jcb.lo, hi = jcb.hi, cm = jcb.cm;
        drawGrid(F, a, R.nx, R.nz, xE, zE, (v) => cmap(cm, (tr(v) - lo) / ((hi - lo) || 1))); F.axes(); const unit = { vp: 'm/s', rho: 'Ω·m', rho25: 'Ω·m', eps: '', thR: 'm³/m³', thE: 'm³/m³', phi: '', sw: '', T: '°C' }[J.map];
        $('#jleg').innerHTML = legend(cm, lg ? 10 ** lo : lo, lg ? 10 ** hi : hi, unit, lg, 'cjoint_' + J.map); } }
    // cross-plot
    const cx = $('#cjx'); if (cx) { const fs = R.stats ? R.stats.feats : []; if (fs.length < 2) { cx.style.height = '40px'; } else {
      const [fa, fb] = fs, tr = (k, v) => (k === 'rho' ? Math.log10(v) : v), xs = [], ys = [], cs = []; for (let q = 0; q < R.nx * R.nz; q++) { const u = R.F[fa][q], v = R.F[fb][q]; if (isFinite(u) && isFinite(v) && R.cls[q] >= 0) { xs.push(tr(fa, u)); ys.push(tr(fb, v)); cs.push(R.cls[q]); } }
      const lab = { rho: 'log₁₀ ρ (Ω·m)', vp: 'V_p (m/s)', eps: 'ε_r' }, G2 = frame(cx, { x: [Math.min(...xs), Math.max(...xs)], y: [Math.min(...ys), Math.max(...ys)], aspect: 0.4, xl: lab[fa], yl: lab[fb] }); G2.axes(); G2.clip();
      xs.forEach((x, n) => { G2.g.fillStyle = GEO_COL[cs[n] % GEO_COL.length]; G2.g.beginPath(); G2.g.arc(G2.X(x), G2.Y(ys[n]), 2.2, 0, 7); G2.g.fill(); }); G2.g.restore(); } }
    // class table
    const tb = $('#jtab'); if (tb) tb.innerHTML = R.cls ? `<div class="scroll"><table class="t"><tr><th></th><th>${T('nom', 'name')}</th><th>V<sub>p</sub> (m/s)</th><th>ρ (Ω·m)</th><th>ε<sub>r</sub></th><th>${T('cellules', 'cells')}</th></tr>${R.cent.map((c, i) => `<tr><td><span style="display:inline-block;width:14px;height:14px;border-radius:3px;background:${GEO_COL[i % GEO_COL.length]}"></span></td><td><input data-jn="${i}" value="${esc(J.names[i] || c.auto)}"></td><td>${fmt(c.vp, 3)}</td><td>${fmt(c.rho, 3)}</td><td>${fmt(c.eps, 3)}</td><td>${c.n}</td></tr>`).join('')}</table></div>` : '';
    for (const e of $$('[data-jn]')) e.onchange = () => { J.names[+e.dataset.jn] = e.value; saveLocal(); drawJoint(); };
  }
  const hex = (h) => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
  // ================================================================== SAVE / LOAD
  function projectJSON() { const S = st.seis;
    return { app: 'flexOPT Terrain', version: 1, saved: new Date().toISOString(), lang: LANG, proj: st.proj,
      seis: { shots: S.shots.map(s => ({ name: s.name, sx: s.sx, recX: s.recX })), picks: Object.fromEntries(Object.entries(S.picks).map(([k, v]) => [k, v.map(t => (isFinite(t) ? +t.toFixed(6) : null))])), dead: S.dead, mutes: S.mutes, proc: S.proc,
        tomo: { ...S.tomo, result: S.tomo.result ? { gm: S.tomo.result.gm, v: Array.from(S.tomo.result.slow, s => +(1 / s).toFixed(1)), rms: S.tomo.result.rms, chi2: S.tomo.result.chi2 } : null, prior: S.tomo.prior ? { ...S.tomo.prior, v: Array.from(S.tomo.prior.v), w: Array.from(S.tomo.prior.w) } : null, busy: false } },
      ert: { mask: st.ert.mask, inv: st.ert.inv, thr: st.ert.thr, result: st.ert.result ? { file: st.ert.result.file, rho: Array.from(st.ert.result.m, v => +Math.exp(v).toFixed(2)), pxEdges: st.ert.result.mesh.pxEdges, pzEdges: st.ert.result.mesh.pzEdges, chi2: st.ert.result.chi2 } : null },
      joint: st.joint || null, cbar: st.cbar || {},
      gpr: { proc: st.gpr.proc, v: st.gpr.v, hyp: st.gpr.hyp, profs: st.gpr.profs.map(p => ({ name: p.name, dxUser: p.dxUser, freqMHz: p.freqMHz })) } };
  }
  function loadProject(j) { if (!j || j.app !== 'flexOPT Terrain') throw new Error('not a flexOPT Terrain project');
    Object.assign(st.proj, j.proj || {}); const S = st.seis;
    if (j.seis) { S.picks = Object.fromEntries(Object.entries(j.seis.picks || {}).map(([k, v]) => [k, v.map(t => (t === null ? NaN : t))])); S.dead = j.seis.dead || {}; S.mutes = j.seis.mutes || {}; Object.assign(S.proc, j.seis.proc || {});
      const tm = j.seis.tomo || {}; Object.assign(S.tomo, { ...tm, result: null, prior: tm.prior ? { ...tm.prior, v: Float64Array.from(tm.prior.v), w: Float64Array.from(tm.prior.w) } : null, busy: false });
      S.pendingGeom = j.seis.shots; applyGeom(); }
    if (j.joint) st.joint = j.joint; if (j.cbar) st.cbar = j.cbar;
    if (j.ert) { st.ert.mask = j.ert.mask || {}; Object.assign(st.ert.inv, j.ert.inv || {}); st.ert.thr = j.ert.thr; }
    if (j.gpr) { Object.assign(st.gpr.proc, j.gpr.proc || {}); st.gpr.v = j.gpr.v || st.gpr.v; st.gpr.hyp = j.gpr.hyp || []; st.gpr.pendingProfs = j.gpr.profs; }
  }
  function applyGeom() { const g = st.seis.pendingGeom; if (!g) return; for (const s of st.seis.shots) { const m = g.find(x => x.name === s.name); if (m) { s.sx = m.sx; s.recX = m.recX; } } }
  let saveT = 0; function saveLocal() { clearTimeout(saveT); saveT = setTimeout(() => { try { localStorage.setItem('terrain.project', JSON.stringify(projectJSON())); } catch (e) {} }, 400); }
  // raw files in IndexedDB so that reopening the page restores everything
  const IDB = { open() { return new Promise((res, rej) => { const r = indexedDB.open('flexopt-terrain', 1); r.onupgradeneeded = () => r.result.createObjectStore('files'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }); },
    async putAll(map) { const db = await this.open(); const tx = db.transaction('files', 'readwrite'), s = tx.objectStore('files'); s.clear(); for (const [k, v] of map) s.put(v, k); return new Promise(r => { tx.oncomplete = r; }); },
    async getAll() { const db = await this.open(); return new Promise((res) => { const out = new Map(), tx = db.transaction('files'), cur = tx.objectStore('files').openCursor(); cur.onsuccess = () => { const c = cur.result; if (c) { out.set(c.key, c.value); c.continue(); } else res(out); }; }); } };
  function renderSave() {
    const S = st.seis; const nP = S.shots.reduce((a, x, k) => a + getPicks(k).filter(isFinite).length, 0);
    $('#ctl').innerHTML = `<h2>${T('Sauvegarder et reprendre', 'Save and resume')}</h2>
      <p class="hint">${T('Tout reste dans votre navigateur : rien n\'est envoyé sur un serveur. Pour continuer chez vous, téléchargez le projet complet (.zip) et rechargez-le ici.', 'Everything stays in your browser: nothing is sent to a server. To continue at home, download the full project (.zip) and load it here again.')}</p>
      <button class="btn" id="zall">${T('Tout télécharger (.zip)', 'Download everything (.zip)')}</button>
      <button class="btn alt" id="jproj">${T('Projet seul (.json, sans données brutes)', 'Project only (.json, no raw data)')}</button>
      <button class="btn alt" id="idbs">${T('Garder les données brutes dans ce navigateur', 'Keep the raw data in this browser')}</button>
      <button class="btn alt" id="idbl">${T('Restaurer depuis ce navigateur', 'Restore from this browser')}</button>
      ${dropHTML()}`;
    $('#view').innerHTML = `<div class="card"><h4>${T('Contenu du projet', 'Project contents')}</h4><table class="t">
      <tr><td>${T('lignes / manips', 'lines / surveys')}</td><td>${st.proj.lines.length} / ${st.proj.manips.length}</td></tr>
      <tr><td>${T('tirs sismiques, pointés', 'seismic shots, picks')}</td><td>${S.shots.length}, ${nP}</td></tr>
      <tr><td>${T('tomographie', 'tomography')}</td><td>${S.tomo.result ? `RMS ${(S.tomo.result.rms * 1e3).toFixed(2)} ms` : '—'}</td></tr>
      <tr><td>${T('jeux ERT, inversion', 'ERT datasets, inversion')}</td><td>${st.ert.sets.length}, ${st.ert.result ? 'χ² ' + st.ert.result.chi2.toFixed(2) : '—'}</td></tr>
      <tr><td>${T('profils radar, hyperboles', 'radar profiles, hyperbolas')}</td><td>${st.gpr.profs.length}, ${st.gpr.hyp.length}</td></tr>
      <tr><td>${T('fichiers bruts en mémoire', 'raw files in memory')}</td><td>${st.files.size} (${(([...st.files.values()].reduce((a, b) => a + b.byteLength, 0)) / 1e6).toFixed(1)} Mo)</td></tr></table>
      <p class="hint">${T('Le .zip contient : project.json (lignes, manips, pointés, masques, réglages, modèles), les fichiers bruts dans raw/, et les exports CSV (pointés .vs/.sgt, modèles).', 'The .zip holds: project.json (lines, surveys, picks, masks, settings, models), the raw files in raw/, and CSV exports (picks .vs/.sgt, models).')}</p></div>`;
    bindDrop();
    $('#jproj').onclick = () => download(`${slug()}_projet.json`, JSON.stringify(projectJSON(), null, 1), 'application/json');
    $('#zall').onclick = async () => { const files = [['project.json', new TextEncoder().encode(JSON.stringify(projectJSON(), null, 1))]];
      for (const [k, v] of st.files) files.push(['raw/' + k, new Uint8Array(v)]);
      if (S.shots.length) { files.push(['exports/pointes.vs', new TextEncoder().encode(TIO.writeVS(pickShots()))]); files.push(['exports/pointes.sgt', new TextEncoder().encode(TIO.writeSGT(pickShots()))]); }
      files.push(['carnet.json', new TextEncoder().encode(JSON.stringify(notebookJSON(), null, 1))]);
      for (const w of st.proj.water || []) for (const [i, pid] of (w.photos || []).entries()) { const b = await PH.get(pid); if (b) files.push([`photos/${w.id}_${i + 1}.jpg`, new Uint8Array(await b.arrayBuffer())]); }
      download(`${slug()}_terrain.zip`, zipStore(files), 'application/zip'); };
    $('#idbs').onclick = async () => { try { await IDB.putAll(st.files); note(T('Données gardées dans ce navigateur.', 'Data kept in this browser.')); } catch (e) { note(e.message); } };
    $('#idbl').onclick = restoreIDB;
  }
  async function restoreIDB() { try { const m = await IDB.getAll(); if (!m.size) return note(T('Rien de gardé dans ce navigateur.', 'Nothing kept in this browser.'));
      await addFiles([...m].map(([k, v]) => { const f = new File([v], k.split('/').pop()); Object.defineProperty(f, 'webkitRelativePath', { value: k }); return f; }));
      try { const j = JSON.parse(localStorage.getItem('terrain.project') || 'null'); if (j) loadProject(j); } catch (e) {} applyVSPicks(); render(); } catch (e) { note(e.message); } }
  // minimal ZIP writer (stored, no compression) with CRC-32
  function zipStore(files) { const crcT = new Uint32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
    const crc = (u) => { let c = 0xffffffff; for (let i = 0; i < u.length; i++) c = crcT[(c ^ u[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
    const parts = [], cen = []; let off = 0; const enc = new TextEncoder();
    for (const [name, data] of files) { const nm = enc.encode(name), c = crc(data), h = new DataView(new ArrayBuffer(30));
      h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x0800, true); h.setUint32(14, c, true); h.setUint32(18, data.length, true); h.setUint32(22, data.length, true); h.setUint16(26, nm.length, true);
      parts.push(new Uint8Array(h.buffer), nm, data); const ce = new DataView(new ArrayBuffer(46));
      ce.setUint32(0, 0x02014b50, true); ce.setUint16(4, 20, true); ce.setUint16(6, 20, true); ce.setUint16(8, 0x0800, true); ce.setUint32(16, c, true); ce.setUint32(20, data.length, true); ce.setUint32(24, data.length, true); ce.setUint16(28, nm.length, true); ce.setUint32(42, off, true);
      cen.push(new Uint8Array(ce.buffer), nm); off += 30 + nm.length + data.length; }
    const cs = cen.reduce((a, b) => a + b.length, 0), end = new DataView(new ArrayBuffer(22)); end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true); end.setUint32(12, cs, true); end.setUint32(16, off, true);
    return new Blob([...parts, ...cen, new Uint8Array(end.buffer)], { type: 'application/zip' }); }
  // reading a .zip back (stored or deflated with DecompressionStream)
  async function readZip(buf) { const dv = new DataView(buf); let e = buf.byteLength - 22; while (e >= 0 && dv.getUint32(e, true) !== 0x06054b50) e--; if (e < 0) throw new Error('zip');
    const n = dv.getUint16(e + 10, true); let p = dv.getUint32(e + 16, true); const out = [];
    for (let k = 0; k < n; k++) { const meth = dv.getUint16(p + 10, true), cs = dv.getUint32(p + 20, true), nl = dv.getUint16(p + 28, true), xl = dv.getUint16(p + 30, true), cl = dv.getUint16(p + 32, true), lo = dv.getUint32(p + 42, true);
      const name = new TextDecoder().decode(new Uint8Array(buf, p + 46, nl)); const lnl = dv.getUint16(lo + 26, true), lxl = dv.getUint16(lo + 28, true), d0 = lo + 30 + lnl + lxl; let data = buf.slice(d0, d0 + cs);
      if (meth === 8) data = await new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer();
      if (!name.endsWith('/')) out.push([name, data]); p += 46 + nl + xl + cl; }
    return out; }
  // a dropped .zip: unpack, then load project.json after the raw files
  const addFilesOrig = addFiles;
  addFiles = async function (list) { const later = [];   // notebook zips (carnet.json + photos): alone they are merged here; inside a full project zip they are merged after the project is loaded
    for (const f of [...list].filter(f => /\.zip$/i.test(f.name))) { const buf = await f.arrayBuffer(), names = (await readZip(buf)).map(([n]) => n); if (!names.includes('carnet.json')) continue;
      if (names.includes('project.json')) later.push(buf); else { try { await importWaterZip(buf); render(); } catch (e) { status(e.message, true); } list = [...list].filter(x => x !== f); } }
    const arr = [...list], zips = arr.filter(f => /\.zip$/i.test(f.name)), rest = arr.filter(f => !/\.zip$/i.test(f.name)); let proj = null;
    for (const z of zips) { for (const [name, data] of await readZip(await z.arrayBuffer())) { if (name === 'project.json') { proj = JSON.parse(new TextDecoder().decode(data)); continue; } if (name === 'carnet.json' || name.startsWith('photos/')) continue; if (name.endsWith('/') || /(^|\/)\.|__MACOSX\/|\.(csv|sgt|png|txt)$/i.test(name) && !name.startsWith('raw/')) continue; const rel = name.startsWith('raw/') ? name.slice(4) : 'stage2026/' + name.replace(/^[^/]*donnees_acquises_crues\//, ''); const f = new File([data], name.split('/').pop()); Object.defineProperty(f, 'webkitRelativePath', { value: rel }); rest.push(f); } }
    await addFilesOrig(rest); if (proj) { loadProject(proj); applyVSPicks(); saveLocal(); }
    for (const b of later) { try { await importWaterZip(b); } catch (e) { status(e.message, true); } } if (proj || later.length) render(); };

  // ================================================================== HELP
  // ================================================================== WATER SAMPLES (field notebook with photos, kept on the phone)
  // photos live in their own IndexedDB store (they are too big for localStorage); the notebook keeps only their ids
  const PH = { db: null, open() { return this.db || (this.db = new Promise((res, rej) => { const r = indexedDB.open('flexopt-terrain-photos', 1); r.onupgradeneeded = () => r.result.createObjectStore('photos'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); })); },
    async put(k, v) { const db = await this.open(); return new Promise((res, rej) => { const tx = db.transaction('photos', 'readwrite'); tx.objectStore('photos').put(v, k); tx.oncomplete = res; tx.onerror = () => rej(tx.error); }); },
    async get(k) { const db = await this.open(); return new Promise((res) => { const r = db.transaction('photos').objectStore('photos').get(k); r.onsuccess = () => res(r.result || null); r.onerror = () => res(null); }); },
    async del(k) { const db = await this.open(); return new Promise((res) => { const tx = db.transaction('photos', 'readwrite'); tx.objectStore('photos').delete(k); tx.oncomplete = res; }); } };
  const WKINDS = [['puits', 'puits', 'well'], ['piezo', 'forage / piézomètre', 'borehole / piezometer'], ['source', 'source', 'spring'], ['riviere', 'rivière / ruisseau', 'river / stream'], ['mare', 'mare / lac', 'pond / lake'], ['pluie', 'pluie', 'rain'], ['robinet', 'robinet (référence)', 'tap (reference)'], ['autre', 'autre', 'other']];
  const WFIELDS = [['depth', 'profondeur du prélèvement (m)', 'sampling depth (m)'], ['level', 'niveau d\'eau (m sous le repère)', 'water level (m below mark)'], ['T', 'température (°C)', 'temperature (°C)'], ['cond', 'conductivité (µS/cm)', 'conductivity (µS/cm)'], ['pH', 'pH', 'pH'], ['o2', 'O₂ dissous (mg/L)', 'dissolved O₂ (mg/L)']];
  // conductivity brought to 25 °C (linear, 2 %/°C) and the matching water resistivity
  const cond25 = (w) => (isFinite(w.cond) && w.cond > 0 ? w.cond / (1 + 0.02 * ((isFinite(w.T) ? w.T : 25) - 25)) : NaN);
  const nowISO = () => { const d = new Date(), z = (n) => String(n).padStart(2, '0'); return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}T${z(d.getHours())}:${z(d.getMinutes())}`; };
  async function shrinkPhoto(file) { // ≤ 1600 px, JPEG: a phone photo of 4–8 MB becomes ~300 kB
    try { const bmp = await createImageBitmap(file), k = Math.min(1, 1600 / Math.max(bmp.width, bmp.height)), c = document.createElement('canvas'); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
      c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height); return await new Promise(r => c.toBlob(r, 'image/jpeg', 0.82)); } catch (e) { return file; } }
  const thumbURL = new Map();
  async function photoURL(id) { if (thumbURL.has(id)) return thumbURL.get(id); const b = await PH.get(id); if (!b) return ''; const u = URL.createObjectURL(b); thumbURL.set(id, u); return u; }
  function renderWater() { const P = st.proj; P.water = P.water || []; const W = P.water, cur = W.find(w => w.id === st.wsel) || W.at(-1) || null;
    $('#ctl').innerHTML = `<h2>${T('Prélèvements d\'eau', 'Water samples')}</h2>
      <p class="hint">${T('Un carnet par prélèvement : position (GPS corrigé sur la carte), heure, type de point d\'eau, mesures sur place, numéro de flacon et photos. Tout reste dans le téléphone, même hors réseau ; « tout enregistrer » crée un .zip (carnet + photos) dans les Téléchargements / Fichiers du téléphone.', 'One notebook entry per sample: position (GPS corrected on the map), time, kind of water point, on-site measurements, bottle number and photos. Everything stays in the phone, even offline; « save everything » makes a .zip (notebook + photos) in the phone\'s Downloads / Files.')}</p>
      <div class="row"><button class="btn" id="wnew">+ ${T('nouveau prélèvement', 'new sample')}</button></div>
      <div class="scroll" style="margin-top:8px">${W.length ? `<table class="t"><tr><th>id</th><th>${T('heure', 'time')}</th><th>${T('type', 'kind')}</th><th>T</th><th>σ₂₅</th><th>📷</th></tr>${W.map(w => `<tr data-wsel="${esc(w.id)}" style="cursor:pointer;${cur && w.id === cur.id ? 'background:var(--peach)' : ''}"><td><b>${esc(w.id)}</b></td><td>${esc((w.time || '').replace('T', ' ').slice(5))}</td><td>${esc(T(...(WKINDS.find(k => k[0] === w.kind) || ['', '', '']).slice(1)))}</td><td>${isFinite(w.T) ? w.T : ''}</td><td>${isFinite(cond25(w)) ? Math.round(cond25(w)) : ''}</td><td>${(w.photos || []).length || ''}</td></tr>`).join('')}</table>` : `<p class="hint">${T('Aucun prélèvement pour l\'instant.', 'No sample yet.')}</p>`}</div>
      <h3>${T('Enregistrer', 'Save')}</h3>
      <div class="row"><button class="btn" id="wzip">${T('tout enregistrer (.zip)', 'save everything (.zip)')}</button><label class="btn alt">${T('ouvrir un .zip…', 'open a .zip…')}<input type="file" id="wimp" accept=".zip,.json" hidden></label><button class="btn alt" id="wcsv">CSV</button></div>
      <p class="hint">${T('Le .zip contient carnet.json (lignes, capteurs, carnet de terrain et prélèvements), prelevements.csv et les photos (photos/E01_1.jpg…). Ouvert ici ou déposé sur la page à l\'ordinateur, il remet tout en place.', 'The .zip holds carnet.json (lines, sensors, field log and samples), prelevements.csv and the photos (photos/E01_1.jpg…). Opened here or dropped on the page on the computer, it puts everything back.')}</p>`;
    $('#view').innerHTML = cur ? waterCard(cur) : `<div class="card"><p class="hint">${T('Créez un prélèvement avec « + nouveau prélèvement ».', 'Create a sample with « + new sample ».')}</p></div>`;
    bindWater(cur); }
  function waterCard(w) { const ll = isFinite(w.e) ? TIO.L93.inv(w.e, w.n) : null, c25 = cond25(w);
    return `<div class="card"><h4>💧 ${esc(w.id)} <span class="row"><button class="btn alt" id="wdel">${T('supprimer', 'delete')}</button></span></h4>
      <div class="two"><div class="f"><label>id</label><input id="wid" value="${esc(w.id)}"></div><div class="f"><label>${T('date et heure', 'date and time')}</label><input id="wtime" type="datetime-local" value="${esc(w.time || '')}"></div></div>
      <div class="f"><label>${T('position', 'position')}</label><div class="row" style="gap:6px;flex-wrap:wrap"><span>${ll ? `<b>${ll[1].toFixed(6)}, ${ll[0].toFixed(6)}</b> · E ${w.e.toFixed(1)} N ${w.n.toFixed(1)}${w.src ? ` · ${esc(w.src)}` : ''}${isFinite(demAt(w.e, w.n)) ? ` · z ${demAt(w.e, w.n).toFixed(1)} m` : ''}` : `<span class="warn">${T('pas encore de position', 'no position yet')}</span>`}</span>
        <button class="btn" id="wgps">📍 ${T('GPS + carte', 'GPS + map')}</button><input id="wpaste" placeholder="${T('ou collez lat, lon', 'or paste lat, lon')}" style="min-width:150px;flex:1"></div></div>
      <div class="two"><div class="f"><label>${T('type de point d\'eau', 'kind of water point')}</label><select id="wkind">${WKINDS.map(([k, fr, en]) => `<option value="${k}" ${k === w.kind ? 'selected' : ''}>${T(fr, en)}</option>`).join('')}</select></div><div class="f"><label>${T('n° de flacon', 'bottle no.')}</label><input id="wflask" value="${esc(w.flask || '')}"></div></div>
      <div class="three">${WFIELDS.map(([k, fr, en]) => `<div class="f"><label>${T(fr, en)}</label><input data-wf="${k}" type="number" step="any" inputmode="decimal" value="${isFinite(w[k]) ? w[k] : ''}"></div>`).join('')}</div>
      <p class="hint">${isFinite(c25) ? `${T('conductivité ramenée à 25 °C', 'conductivity at 25 °C')} : <b>${Math.round(c25)} µS/cm</b> → ρ<sub>w</sub>(25 °C) = <b>${(1e4 / c25).toFixed(1)} Ω·m</b> (${T('utilisable dans l\'interprétation conjointe', 'usable in the joint interpretation')})` : T('Avec la température et la conductivité, la page calcule ρ<sub>w</sub> de l\'eau pour la loi d\'Archie.', 'With temperature and conductivity, the page computes the water ρ<sub>w</sub> for Archie\'s law.')}</p>
      <div class="two"><div class="f"><label>${T('prélevé par', 'sampled by')}</label><input id="wwho" value="${esc(w.who || '')}"></div><div class="f"><label>${T('aspect de l\'eau (couleur, odeur, turbidité)', 'look of the water (colour, smell, turbidity)')}</label><input id="wlook" value="${esc(w.look || '')}"></div></div>
      <div class="f"><label>${T('notes', 'notes')}</label><textarea id="wnotes" rows="3" style="width:100%">${esc(w.notes || '')}</textarea></div>
      <h3>${T('Photos', 'Photos')}</h3>
      <div class="row" style="gap:6px;flex-wrap:wrap"><label class="btn">📷 ${T('prendre une photo', 'take a photo')}<input type="file" id="wcam" accept="image/*" capture="environment" hidden></label><label class="btn alt">${T('choisir des photos…', 'choose photos…')}<input type="file" id="wpick" accept="image/*" multiple hidden></label></div>
      <div class="wphotos" id="wphotos">${(w.photos || []).map((pid, i) => `<figure><img data-ph="${esc(pid)}" alt="${esc(w.id)} ${i + 1}"><figcaption>${esc(w.id)}_${i + 1} <button class="chip" data-phdel="${esc(pid)}">✕</button></figcaption></figure>`).join('')}</div>
      <p class="hint">${T('Une photo du point d\'eau dans son paysage, une du flacon avec son étiquette, et une de l\'appareil de mesure.', 'One photo of the water point in its surroundings, one of the bottle with its label, and one of the meter.')}</p></div>`; }
  function bindWater(w) { const P = st.proj, W = P.water, rr = () => { saveLocal(); renderWater(); };
    $('#wnew').onclick = async () => { let k = W.length + 1, id; do id = 'E' + String(k++).padStart(2, '0'); while (W.some(x => x.id === id));
      const nw = { id, time: nowISO(), kind: 'puits', photos: [] }; W.push(nw); st.wsel = id; rr();
      const r = await pickPosition({ title: `${T('Prélèvement', 'Sample')} ${id}`, line: null }); if (r) { nw.e = r[0]; nw.n = r[1]; nw.src = r[2]; rr(); } };
    for (const t of $$('[data-wsel]')) t.onclick = () => { st.wsel = t.dataset.wsel; renderWater(); };
    $('#wzip').onclick = waterZip; $('#wcsv').onclick = () => download(`${slug()}_prelevements.csv`, waterCSV(), 'text/csv');
    $('#wimp').onchange = async (e) => { const f = e.target.files[0]; if (!f) return; try { if (/\.json$/i.test(f.name)) mergeNotebook(JSON.parse(await f.text())); else await importWaterZip(await f.arrayBuffer()); renderWater(); } catch (er) { status(er.message, true); } };
    if (!w) return;
    const upd = (k, v) => { w[k] = v; saveLocal(); };
    $('#wid').onchange = (e) => { const v = e.target.value.trim(); if (v && !W.some(x => x !== w && x.id === v)) { w.id = v; st.wsel = v; } rr(); };
    $('#wtime').onchange = (e) => upd('time', e.target.value); $('#wkind').onchange = (e) => upd('kind', e.target.value); $('#wflask').onchange = (e) => upd('flask', e.target.value);
    $('#wwho').onchange = (e) => upd('who', e.target.value); $('#wlook').onchange = (e) => upd('look', e.target.value); $('#wnotes').onchange = (e) => upd('notes', e.target.value);
    for (const x of $$('[data-wf]')) x.onchange = () => { upd(x.dataset.wf, x.value === '' ? null : +x.value); if (x.dataset.wf === 'T' || x.dataset.wf === 'cond') setTimeout(renderWater, 0); };
    $('#wgps').onclick = async () => { const r = await pickPosition({ title: `${T('Prélèvement', 'Sample')} ${w.id}`, init: isFinite(w.e) ? [w.e, w.n] : null }); if (r) { w.e = r[0]; w.n = r[1]; w.src = r[2]; rr(); } };
    $('#wpaste').onchange = (e) => { const v = e.target.value.trim(); e.target.value = ''; const r = parsePlace(v); if (!r) { status(T('Format non reconnu : collez « 48.72497, 2.20471 », un lien Google Maps, des degrés-minutes-secondes ou des coordonnées Lambert-93.', 'Format not recognised: paste « 48.72497, 2.20471 », a Google Maps link, degrees-minutes-seconds or Lambert-93 coordinates.'), true); return; } w.e = r[0]; w.n = r[1]; w.src = 'Google Maps'; setTimeout(rr, 0); };
    $('#wdel').onclick = async () => { let ok = true; try { ok = confirm(T(`Supprimer ${w.id} et ses photos ?`, `Delete ${w.id} and its photos?`)); } catch (e) {} if (!ok) return; for (const pid of w.photos || []) await PH.del(pid); P.water = W.filter(x => x !== w); st.wsel = null; rr(); };
    const addPhotos = async (files) => { for (const f of files) { const pid = `${w.id}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`; await PH.put(pid, await shrinkPhoto(f)); (w.photos = w.photos || []).push(pid); } rr(); };
    $('#wcam').onchange = (e) => addPhotos([...e.target.files]); $('#wpick').onchange = (e) => addPhotos([...e.target.files]);
    for (const b of $$('[data-phdel]')) b.onclick = async () => { await PH.del(b.dataset.phdel); w.photos = w.photos.filter(x => x !== b.dataset.phdel); rr(); };
    for (const im of $$('[data-ph]')) photoURL(im.dataset.ph).then(u => { im.src = u; im.onclick = () => window.open(u, '_blank'); }); }
  function waterCSV() { const cols = ['id', 'time', 'lat', 'lon', 'E_L93', 'N_L93', 'z_m', 'position_source', 'kind', 'flask', 'depth_m', 'level_m', 'T_C', 'cond_uS_cm', 'cond25_uS_cm', 'rho_w25_ohm_m', 'pH', 'O2_mg_L', 'sampled_by', 'look', 'notes', 'photos'];
    const q = (v) => (v === undefined || v === null || (typeof v === 'number' && !isFinite(v)) ? '' : /[",;\n]/.test(String(v)) ? '"' + String(v).replace(/"/g, '""') + '"' : String(v));
    return cols.join(',') + '\n' + (st.proj.water || []).map(w => { const ll = isFinite(w.e) ? TIO.L93.inv(w.e, w.n) : [NaN, NaN], c = cond25(w);
      return [w.id, w.time, ll[1]?.toFixed?.(7), ll[0]?.toFixed?.(7), w.e?.toFixed?.(2), w.n?.toFixed?.(2), isFinite(w.e) ? demAt(w.e, w.n)?.toFixed?.(2) : '', w.src, w.kind, w.flask, w.depth, w.level, w.T, w.cond, isFinite(c) ? c.toFixed(1) : '', isFinite(c) ? (1e4 / c).toFixed(2) : '', w.pH, w.o2, w.who, w.look, w.notes, (w.photos || []).map((_, i) => `photos/${w.id}_${i + 1}.jpg`).join(' ')].map(q).join(','); }).join('\n') + '\n'; }
  async function waterZip() { const enc = new TextEncoder(), files = [['carnet.json', enc.encode(JSON.stringify(notebookJSON(), null, 1))], ['prelevements.csv', enc.encode(waterCSV())]];
    for (const w of st.proj.water || []) for (const [i, pid] of (w.photos || []).entries()) { const b = await PH.get(pid); if (b) files.push([`photos/${w.id}_${i + 1}.jpg`, new Uint8Array(await b.arrayBuffer())]); }
    const d = new Date(), stamp = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}_${String(d.getHours()).padStart(2, '0')}${String(d.getMinutes()).padStart(2, '0')}`;
    await download(`${slug()}_carnet_${stamp}.zip`, zipStore(files), 'application/zip'); status(T('Carnet et photos enregistrés (.zip).', 'Notebook and photos saved (.zip).')); }
  // a notebook zip: carnet.json merged, photos stored again under the names the merged entries refer to
  async function importWaterZip(buf) { const ent = await readZip(buf), map = new Map(ent); const cj = map.get('carnet.json'); if (!cj) throw new Error(T('pas de carnet.json dans ce .zip', 'no carnet.json in this .zip'));
    const j = JSON.parse(new TextDecoder().decode(cj)); for (const w of (j.proj && j.proj.water) || []) { const ids = []; for (const [i] of (w.photos || []).entries()) { const data = map.get(`photos/${w.id}_${i + 1}.jpg`); if (!data) continue; const pid = `${w.id}_imp${i + 1}_${Math.random().toString(36).slice(2, 6)}`; await PH.put(pid, new Blob([data], { type: 'image/jpeg' })); ids.push(pid); } w.photos = ids; }
    mergeNotebook(j); }
  function renderHelp() {
    $('#ctl').innerHTML = `<h2>${T('Mode d\'emploi', 'How to')}</h2><p class="hint">${T('Cette page lit vos fichiers bruts directement dans le navigateur. Rien n\'est installé, rien n\'est envoyé.', 'This page reads your raw files directly in the browser. Nothing is installed, nothing is uploaded.')}</p>`;
    $('#view').innerHTML = `<div class="card guide">${T(`
      <h3>1 · Site et manips</h3><ol><li>Nommez votre projet (binôme).</li><li>Tracez chaque ligne sur la carte LiDAR (2 clics) ou entrez ses coordonnées (Lambert-93, ou GPS « lat, lon » pour le début).</li><li>Pour chaque ligne : capteurs (type, nombre, Δx, position du premier) et topographie. Le LiDAR HD IGN suffit là où il existe ; sinon, mesurez au niveau, au GNSS, ou au téléphone : un iPhone ou iPad « Pro » avec une appli de scan 3D (Polycam, Scaniverse, 3d Scanner App…) donne un nuage de points (PLY, LAS, XYZ) dont la page tire le profil.</li><li>Déposez le dossier de données : le journal des manips se remplit (date, heure, nombre de tirs…). Complétez la ligne, la position du premier capteur, le pas et vos remarques de terrain.</li></ol>
      <h3>2 · Sismique réfraction</h3><ol><li>Vérifiez la géométrie de chaque tir (position de la source, premier géophone, pas).</li><li>Réglez le filtre et le gain pour voir les premières arrivées ; masquez les traces mortes ou les zones bruitées.</li><li>Pointez : à la main (clic, ou clic glissé sur plusieurs traces) avec l'aide AIC, ou avec un guide (2 clics ou plus) puis « pointer le long du guide ». Vérifiez toujours à l'œil.</li><li>Regardez les hodochrones : les courbes de tirs voisins doivent se ressembler ; les temps réciproques (A→B et B→A) doivent être égaux.</li><li>Tomographie : choisissez la maille, la profondeur, le modèle de départ (gradient), le lissage. Vous pouvez dessiner un a priori (zone humide plus lente, banc de grès plus rapide…) avec une confiance. Lancez, puis comparez temps calculés et pointés. Les zones pâles ne sont pas vues par les rais.</li><li>Inversion des formes d'onde (FWI, expérimental) : partant du modèle de tomo, elle ajuste les sismogrammes eux-mêmes (acoustique ou élastique avec surface libre), d'abord dans une fenêtre autour des premières arrivées et à basse fréquence, puis en élargissant la bande. Comparez formes d'onde observées et calculées : si elles sont décalées de plus d'une demi-période, revenez à la tomo (saut de cycle).</li></ol>
      <p><b>Sans inverser :</b> dessinez le modèle que vous imaginez (pinceau), puis « simuler les temps de ce modèle » ou « simuler les sismogrammes » : on compare directement calcul et mesures.</p>
      <h3>3 · Résistivité</h3><ol><li>Regardez la pseudo-section ; masquez les points aberrants (clic, ou automatique), par exemple une électrode mal plantée.</li><li>Inversez (2,5-D, lissage). Un χ² proche de 1 veut dire que le modèle explique les données à l'erreur près. Comparez Wenner et Schlumberger sur la même ligne.</li></ol>
      <p><b>Sans inverser :</b> pinceau sur le modèle de résistivité, puis « simuler la pseudo-section » : la pseudo-section calculée s'affiche avec la même échelle de couleurs que l'observée.</p>
      <h3>4 · Radar</h3><ol><li>Choisissez un profil, réglez dewow, temps zéro, retrait du fond et gain.</li><li>Ajustez des hyperboles de diffraction pour mesurer la vitesse v (et ε<sub>r</sub>), qui convertit le temps en profondeur.</li><li>Marquez les réflecteurs (nappe, interfaces, murs).</li><li>FWI radar (expérimental) : sur une petite fenêtre du profil, elle cherche la permittivité ε<sub>r</sub> (donc l'eau) qui explique les traces, en ignorant l'onde directe des premières nanosecondes.</li></ol>
      <h3>Prélèvements d'eau</h3><ol><li>« + nouveau prélèvement » : la fenêtre GPS s'ouvre, corrigez la position sur la carte puis validez.</li><li>Notez le type de point d'eau, le n° de flacon, la température et la conductivité (la page en tire ρ<sub>w</sub> pour Archie), le pH, et prenez les photos (point d'eau, flacon étiqueté, appareil).</li><li>« tout enregistrer (.zip) » met le carnet et les photos dans les Téléchargements / Fichiers du téléphone ; à l'ordinateur, déposez ce .zip sur la page.</li></ol>
      <h3>5 · Interprétation conjointe</h3><ol><li>Cochez les modèles disponibles (tomo ou FWI sismique, ERT, FWI radar ou vitesse radar constante) et placez-les sur une ligne commune.</li><li>Réglez la pétrophysique : Topp ou CRIM pour l'eau vue par le radar, Archie (a, m, n, ρ<sub>w</sub>) pour la résistivité, et la température qui change ρ<sub>w</sub> (~2 %/°C).</li><li>Regardez les cartes de teneur en eau, porosité, température ; la coupe en grands ensembles (classes k-moyennes) et le diagramme croisé.</li><li>Renommez les classes d'après vos observations de terrain, puis exportez PNG et CSV.</li></ol>
      <h3>6 · Sauvegarder</h3><p>Chaque figure a un bouton PNG ; chaque résultat a un export CSV. « Tout télécharger » crée un .zip à redéposer ici pour continuer chez vous. Le projet est aussi gardé automatiquement dans ce navigateur.</p>
      <h3>Et ensuite</h3><p>Interprétation conjointe : la vitesse sismique, la résistivité et la permittivité radar dépendent toutes de la porosité, de la teneur en eau et de l'argile (lois d'Archie, de Topp…). La prochaine étape de la plateforme les combinera.</p>`, `
      <h3>1 · Site and surveys</h3><ol><li>Name your project (team).</li><li>Draw each line on the LiDAR map (2 clicks) or type its coordinates (Lambert-93, or GPS « lat, lon » for the start).</li><li>For each line: sensors (kind, number, Δx, first position) and topography. IGN LiDAR HD is enough where it exists; otherwise level, GNSS, or a phone: an iPhone or iPad « Pro » with a 3-D scanning app (Polycam, Scaniverse, 3d Scanner App…) gives a point cloud (PLY, LAS, XYZ) from which the page extracts the profile.</li><li>Drop the data folder: the survey log fills in (date, time, number of shots…). Complete the line, first sensor position, spacing and your field notes.</li></ol>
      <h3>2 · Refraction seismic</h3><ol><li>Check the geometry of each shot (source position, first geophone, spacing).</li><li>Set filter and gain to see the first arrivals; mask dead traces or noisy zones.</li><li>Pick: by hand (click, or drag across traces) with the AIC aid, or with a guide (2+ clicks) then « pick along the guide ». Always check by eye.</li><li>Look at the travel-time curves: neighbouring shots should look alike; reciprocal times (A→B and B→A) must be equal.</li><li>Tomography: choose cell size, depth, starting model (gradient), smoothing. You can draw a prior (slower wet zone, faster sandstone bank…) with a confidence. Run, then compare computed and picked times. Pale zones are not sampled by rays.</li><li>Full-waveform inversion (FWI, experimental): starting from the tomography model, it fits the seismograms themselves (acoustic or elastic with a free surface), first in a window around the first arrivals and at low frequency, then widening the band. Compare observed and computed waveforms: if they are shifted by more than half a period, go back to the tomography (cycle skipping).</li></ol>
      <p><b>Without inverting:</b> draw the model you have in mind (brush), then « simulate the times of this model » or « simulate the seismograms »: you compare computation and data directly.</p>
      <h3>3 · Resistivity</h3><ol><li>Look at the pseudosection; mask outliers (click, or automatic), e.g. a badly planted electrode.</li><li>Invert (2.5-D, smoothing). χ² close to 1 means the model explains the data within their errors. Compare Wenner and Schlumberger on the same line.</li></ol>
      <p><b>Without inverting:</b> brush on the resistivity model, then « simulate the pseudosection »: the computed pseudosection appears with the same colour scale as the observed one.</p>
      <h3>4 · Radar</h3><ol><li>Pick a profile, set dewow, time zero, background removal and gain.</li><li>Fit diffraction hyperbolas to measure the velocity v (and ε<sub>r</sub>), which converts time to depth.</li><li>Mark reflectors (water table, interfaces, walls).</li><li>Radar FWI (experimental): on a small window of the profile, it looks for the permittivity ε<sub>r</sub> (hence water) that explains the traces, ignoring the direct wave of the first nanoseconds.</li></ol>
      <h3>Water samples</h3><ol><li>« + new sample »: the GPS window opens, correct the position on the map, then confirm.</li><li>Note the kind of water point, the bottle number, temperature and conductivity (the page derives ρ<sub>w</sub> for Archie), pH, and take the photos (water point, labelled bottle, meter).</li><li>« save everything (.zip) » puts the notebook and the photos in the phone's Downloads / Files; on the computer, drop that .zip on the page.</li></ol>
      <h3>5 · Joint interpretation</h3><ol><li>Tick the available models (seismic tomo or FWI, ERT, radar FWI or constant radar velocity) and place them on a common line.</li><li>Set the petrophysics: Topp or CRIM for the water seen by radar, Archie (a, m, n, ρ<sub>w</sub>) for resistivity, and the temperature that changes ρ<sub>w</sub> (~2 %/°C).</li><li>Look at the water content, porosity and temperature maps; the section in main units (k-means classes) and the cross-plot.</li><li>Rename the classes from your field observations, then export PNG and CSV.</li></ol>
      <h3>6 · Save</h3><p>Each figure has a PNG button; each result has a CSV export. « Download everything » makes a .zip to drop here again to continue at home. The project is also kept automatically in this browser.</p>
      <h3>Next</h3><p>Joint interpretation: seismic velocity, resistivity and radar permittivity all depend on porosity, water content and clay (Archie, Topp…). The next step of the platform will combine them.</p>`)}</div>`;
  }

  // ------------------------------------------------------------------ start
  try { const j = JSON.parse(localStorage.getItem('terrain.project') || 'null'); if (j) loadProject(j); } catch (e) {}
  // where the pale sky of the illustration ends, in the hero's text box (image 1600 x 501 px, horizon at y ~ 215, background-position center 62%, cover)
  function placeHorizon() { const h = document.querySelector('.hero'), box = h && h.firstElementChild; if (!box) return;
    const W = h.clientWidth, H = h.clientHeight, sc = Math.max(W / 1600, H / 501), off = (H - 501 * sc) * 0.62, y = off + 215 * sc - box.offsetTop;
    box.style.setProperty('--hz', Math.round(y) + 'px'); }
  placeHorizon(); window.addEventListener('resize', placeHorizon);
  window.addEventListener('resize', () => { clearTimeout(window.__rz); window.__rz = setTimeout(render, 200); });
  render();
  window.__terrain = st;   // for debugging and tests
})();
