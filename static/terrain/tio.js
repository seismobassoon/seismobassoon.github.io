// flexOPT Terrain — file readers and writers (SEG-2, MALA .rd3/.rd7 + .rad, Res2DInv / Syscal general array,
// first-break picks .vs / .sgt), Lambert-93 <-> WGS84. Pure functions, no DOM: usable in the browser and in node.
(function (root) {
  'use strict';

  // ------------------------------------------------------------------ SEG-2 (Geometrics Geode, …)
  function parseSEG2(buf) {
    const dv = new DataView(buf), u8 = new Uint8Array(buf);
    const id = dv.getUint16(0, true);
    let le = true; if (id !== 0x3a55) { if (dv.getUint16(0, false) === 0x3a55) le = false; else throw new Error('not a SEG-2 file'); }
    const szp = dv.getUint16(4, le), ntr = dv.getUint16(6, le);
    const ptr = []; for (let i = 0; i < ntr; i++) ptr.push(dv.getUint32(32 + 4 * i, le));
    const strings = (o, end) => { const out = {}; let i = o;
      while (i + 2 <= end) { const L = dv.getUint16(i, le); if (!L) break;
        let s = ''; for (let k = i + 2; k < i + L && u8[k]; k++) s += String.fromCharCode(u8[k]);
        const m = s.match(/^\s*(\S+)\s*([\s\S]*)$/); if (m) out[m[1]] = m[2].trim(); i += L; }
      return out; };
    const head = strings(32 + szp, ntr ? ptr[0] : buf.byteLength);
    const traces = [], th = [];
    for (let t = 0; t < ntr; t++) {
      const p = ptr[t]; if (dv.getUint16(p, le) !== 0x4422) throw new Error('bad trace block ' + t);
      const bs = dv.getUint16(p + 2, le), ns = dv.getUint32(p + 8, le), fmt = u8[p + 12];
      const h = strings(p + 32, p + bs); th.push(h);
      const d0 = p + bs, x = new Float32Array(ns);
      if (fmt === 4) for (let i = 0; i < ns; i++) x[i] = dv.getFloat32(d0 + 4 * i, le);
      else if (fmt === 5) for (let i = 0; i < ns; i++) x[i] = dv.getFloat64(d0 + 8 * i, le);
      else if (fmt === 2) for (let i = 0; i < ns; i++) x[i] = dv.getInt32(d0 + 4 * i, le);
      else if (fmt === 1) for (let i = 0; i < ns; i++) x[i] = dv.getInt16(d0 + 2 * i, le);
      else if (fmt === 3) {   // 20-bit floating point (SEG-2 rev 1): groups of 4 samples in 10 bytes
        for (let g = 0; g < ns / 4; g++) { const o = d0 + 10 * g, ex = dv.getUint16(o, le);
          for (let k = 0; k < 4 && 4 * g + k < ns; k++) { let m = dv.getUint16(o + 2 + 2 * k, le); const e = (ex >> (4 * k)) & 15;
            let v = m & 0x8000 ? m - 0x10000 : m; x[4 * g + k] = v * 2 ** (-e); } } }
      else throw new Error('SEG-2 data format ' + fmt + ' not supported');
      const scale = parseFloat(h.DESCALING_FACTOR); if (scale && isFinite(scale)) for (let i = 0; i < ns; i++) x[i] *= scale;
      traces.push(x);
    }
    const num = (s) => (s === undefined ? NaN : parseFloat(s));
    return { kind: 'seg2', ntr, ns: traces[0] ? traces[0].length : 0, dt: num(th[0] && th[0].SAMPLE_INTERVAL),
      delay: num(th[0] && th[0].DELAY) || 0, recX: th.map(h => num(h.RECEIVER_LOCATION)), srcX: num(th[0] && th[0].SOURCE_LOCATION),
      date: head.ACQUISITION_DATE || '', time: head.ACQUISITION_TIME || '', stack: num(th[0] && th[0].STACK), header: head, traceHeaders: th, traces };
  }

  // ------------------------------------------------------------------ MALA GPR: .rad (text header) + .rd3 (int16) / .rd7 (int32)
  function parseRAD(text) { const h = {}; for (const ln of text.split(/\r?\n/)) { const i = ln.indexOf(':'); if (i > 0) h[ln.slice(0, i).trim()] = ln.slice(i + 1).trim(); } return h; }
  function parseMALA(radText, buf, ext = 'rd3') {
    const h = parseRAD(radText), ns = parseInt(h.SAMPLES), bytes = ext === 'rd7' ? 4 : 2, dv = new DataView(buf);
    const ntr = Math.floor(buf.byteLength / (ns * bytes)), data = new Float32Array(ntr * ns);
    for (let i = 0; i < ntr * ns; i++) data[i] = bytes === 2 ? dv.getInt16(2 * i, true) : dv.getInt32(4 * i, true);
    const fs = parseFloat(h.FREQUENCY) * 1e6;   // MHz -> Hz
    return { kind: 'mala', ns, ntr, dt: 1 / fs, dtns: 1e9 / fs, dx: parseFloat(h['DISTANCE INTERVAL']) || 0, timeWindow: parseFloat(h.TIMEWINDOW),
      antenna: h.ANTENNAS || '', freqMHz: parseFloat(((h.ANTENNAS || '').match(/(\d+)\s*MHz/) || [])[1]) || NaN,
      separation: parseFloat(h['ANTENNA SEPARATION']) || 0, header: h, data };   // data[trace * ns + sample]
  }

  // ------------------------------------------------------------------ ERT: Res2DInv general array (Syscal Prosys export) and simple index lists
  // returns {name, spacing, unit:'R'|'rhoa', data:[{a,b,m,n,v}]} with electrode x positions in metres
  function parseERT(text) {
    const L = text.split(/\r?\n/).map(s => s.trim());
    // Res2DInv: name / spacing / array type / [subtype / type-of-measurement text / flag] / n / x-flag / IP-flag / rows
    const name = L[0], spacing = parseFloat(L[1]), type = parseInt(L[2]);
    let i = 3, unit = 'rhoa';
    if (type === 11) { i++;   // subtype
      if (/type of measurement/i.test(L[i])) { i++; unit = parseInt(L[i]) === 1 ? 'R' : 'rhoa'; i++; } }
    const n = parseInt(L[i]); i++; i++; /* x-location flag */ if (/^\d+$/.test(L[i])) i++;   // IP flag
    const data = [];
    for (; i < L.length && data.length < n; i++) {
      const v = L[i].split(/[\s,;]+/).map(Number); if (v.length < 10 || v.some(isNaN)) continue;
      // nElec ax az bx bz mx mz nx nz value
      data.push({ a: v[1], b: v[3], m: v[5], n: v[7], v: v[9], az: v[2], bz: v[4], mz: v[6], nz: v[8] });
    }
    if (!data.length) throw new Error('ERT: no data rows found (expected Res2DInv general array format)');
    return { kind: 'ert', name, spacing, type, unit, data };
  }
  const geomK = (a, b, m, n) => { const r = (p, q) => Math.max(Math.abs(p - q), 1e-9);
    return 2 * Math.PI / (1 / r(a, m) - 1 / r(b, m) - 1 / r(a, n) + 1 / r(b, n)); };   // half-space geometric factor

  // ------------------------------------------------------------------ first-break picks
  // .vs (SeisImager / Pickwin): header "x0 nshots dx" then for each shot "xs nrec 0" + nrec lines "xr t(ms) flag"
  function parseVS(text) {
    const rows = text.split(/\r?\n/).map(s => s.trim()).filter(Boolean).map(s => s.split(/\s+/).map(Number));
    const shots = []; let i = 0;
    if (rows[0] && rows[0].length >= 3 && rows[1] && rows[1].length >= 3 && rows[1][2] === 0 && rows[0][2] !== 0 && rows[0][2] !== 1) i = 1;   // file header
    while (i < rows.length) { const r = rows[i]; if (r.length < 3 || r[2] !== 0) { i++; continue; }
      const sx = r[0], n = r[1], s = { sx, rx: [], t: [] }; i++;
      for (let k = 0; k < n && i < rows.length; k++, i++) { const q = rows[i]; if (q.length < 2) break; s.rx.push(q[0]); s.t.push(q[1]); }
      shots.push(s); }
    return shots;
  }
  function writeVS(shots, dx = 5) {
    let s = `0 ${shots.length} ${dx.toFixed(6)}\n`;
    for (const sh of shots) { const ok = sh.t.map((t, i) => i).filter(i => isFinite(sh.t[i]));
      s += `${sh.sx.toFixed(6)} ${ok.length} 0.000000\n`; for (const i of ok) s += `${sh.rx[i].toFixed(6)} ${sh.t[i].toFixed(6)} 1\n`; }
    return s;
  }
  // pyGIMLi unified data format (.sgt): sensors (x z), then (s g t[s]) with t in seconds
  function writeSGT(shots, zOf = () => 0) {
    const xs = [...new Set(shots.flatMap(s => [s.sx, ...s.rx]))].sort((a, b) => a - b), id = new Map(xs.map((x, i) => [x, i + 1]));
    const rows = []; for (const s of shots) s.rx.forEach((x, i) => { if (isFinite(s.t[i])) rows.push(`${id.get(s.sx)} ${id.get(x)} ${(s.t[i] / 1000).toFixed(6)}`); });
    return `${xs.length} # sensors\n#x z\n${xs.map(x => `${x} ${zOf(x)}`).join('\n')}\n${rows.length} # measurements\n#s g t\n${rows.join('\n')}\n`;
  }

  // ------------------------------------------------------------------ Lambert-93 (EPSG:2154, GRS80; RGF93 ~ WGS84 at the metre level)
  const L93 = (() => { const a = 6378137, f = 1 / 298.257222101, e = Math.sqrt(f * (2 - f)), lon0 = 3 * Math.PI / 180, phi1 = 44 * Math.PI / 180, phi2 = 49 * Math.PI / 180, phi0 = 46.5 * Math.PI / 180, x0 = 700000, y0 = 6600000;
    const m = (p) => Math.cos(p) / Math.sqrt(1 - e * e * Math.sin(p) ** 2), t = (p) => Math.tan(Math.PI / 4 - p / 2) / ((1 - e * Math.sin(p)) / (1 + e * Math.sin(p))) ** (e / 2);
    const n = (Math.log(m(phi1)) - Math.log(m(phi2))) / (Math.log(t(phi1)) - Math.log(t(phi2))), F = m(phi1) / (n * t(phi1) ** n), r0 = a * F * t(phi0) ** n;
    return {
      fwd(lon, lat) { const p = lat * Math.PI / 180, r = a * F * t(p) ** n, th = n * (lon * Math.PI / 180 - lon0); return [x0 + r * Math.sin(th), y0 + r0 - r * Math.cos(th)]; },
      inv(x, y) { const dx = x - x0, dy = r0 - (y - y0), r = Math.sign(n) * Math.hypot(dx, dy), th = Math.atan2(dx, dy), tt = (r / (a * F)) ** (1 / n);
        let p = Math.PI / 2 - 2 * Math.atan(tt); for (let k = 0; k < 8; k++) p = Math.PI / 2 - 2 * Math.atan(tt * ((1 - e * Math.sin(p)) / (1 + e * Math.sin(p))) ** (e / 2));
        return [(th / n + lon0) * 180 / Math.PI, p * 180 / Math.PI]; } };
  })();

  // ------------------------------------------------------------------ point clouds (phone LiDAR / photogrammetry exports): XYZ/CSV, PLY (ascii, binary LE), LAS (uncompressed)
  function parsePointCloud(buf, name = '', maxN = 300000) {
    const u8 = new Uint8Array(buf), dv = new DataView(buf), out = [];
    const ext = (name.match(/\.(\w+)$/) || [])[1]?.toLowerCase();
    if (ext === 'laz') throw new Error('LAZ (compressé) non lu : exportez en LAS, PLY ou XYZ / LAZ (compressed) not read: export LAS, PLY or XYZ');
    if (String.fromCharCode(...u8.subarray(0, 4)) === 'LASF') {
      const off = dv.getUint32(96, true), fmt = dv.getUint8(104) & 0x3f, rec = dv.getUint16(105, true); let n = dv.getUint32(107, true);
      if (!n && buf.byteLength > 255) n = Number(dv.getBigUint64(247, true));
      const sx = dv.getFloat64(131, true), sy = dv.getFloat64(139, true), sz = dv.getFloat64(147, true), ox = dv.getFloat64(155, true), oy = dv.getFloat64(163, true), oz = dv.getFloat64(171, true);
      const step = Math.max(1, Math.ceil(n / maxN)), m = Math.floor(n / step), x = new Float64Array(m), y = new Float64Array(m), z = new Float64Array(m);
      for (let i = 0; i < m; i++) { const o = off + i * step * rec; x[i] = dv.getInt32(o, true) * sx + ox; y[i] = dv.getInt32(o + 4, true) * sy + oy; z[i] = dv.getInt32(o + 8, true) * sz + oz; }
      return { x, y, z, n: m, total: n, kind: 'LAS', fmt };
    }
    const head = new TextDecoder('latin1').decode(u8.subarray(0, Math.min(u8.length, 4096)));
    if (head.startsWith('ply')) {
      const end = head.indexOf('end_header'); if (end < 0) throw new Error('PLY: no end_header'); const hdr = head.slice(0, end).split(/\r?\n/);
      const fmt = (hdr.find(l => l.startsWith('format')) || '').split(/\s+/)[1]; let n = 0, inV = false; const props = [];
      for (const l of hdr) { const t = l.trim().split(/\s+/); if (t[0] === 'element') { inV = t[1] === 'vertex'; if (inV) n = +t[2]; } else if (t[0] === 'property' && inV) { if (t[1] === 'list') throw new Error('PLY: list property in vertex'); props.push([t[1], t[2]]); } }
      const SZ = { char: 1, uchar: 1, int8: 1, uint8: 1, short: 2, ushort: 2, int16: 2, uint16: 2, int: 4, uint: 4, int32: 4, uint32: 4, float: 4, float32: 4, double: 8, float64: 8 };
      const ix = props.findIndex(p => p[1] === 'x'), iy = props.findIndex(p => p[1] === 'y'), iz = props.findIndex(p => p[1] === 'z'); if (ix < 0 || iy < 0 || iz < 0) throw new Error('PLY: no x y z');
      const step = Math.max(1, Math.ceil(n / maxN)), m = Math.floor(n / step), x = new Float64Array(m), y = new Float64Array(m), z = new Float64Array(m);
      let p0 = head.indexOf('\n', end) + 1; // byte offset after the header (latin1: 1 char = 1 byte)
      if (fmt === 'ascii') { const lines = new TextDecoder('latin1').decode(u8.subarray(p0)).split(/\r?\n/); for (let i = 0, k = 0; i < n && k < m; i += step, k++) { const v = lines[i].trim().split(/\s+/).map(Number); x[k] = v[ix]; y[k] = v[iy]; z[k] = v[iz]; } }
      else { const le = fmt !== 'binary_big_endian', offs = []; let rec = 0; for (const [t] of props) { offs.push(rec); rec += SZ[t]; }
        const rd = (o, t) => ({ float: () => dv.getFloat32(o, le), float32: () => dv.getFloat32(o, le), double: () => dv.getFloat64(o, le), float64: () => dv.getFloat64(o, le), int: () => dv.getInt32(o, le), int32: () => dv.getInt32(o, le) }[t] || (() => dv.getFloat32(o, le)))();
        for (let k = 0; k < m; k++) { const o = p0 + k * step * rec; x[k] = rd(o + offs[ix], props[ix][0]); y[k] = rd(o + offs[iy], props[iy][0]); z[k] = rd(o + offs[iz], props[iz][0]); } }
      return { x, y, z, n: m, total: n, kind: 'PLY ' + fmt };
    }
    // text: any line with 3+ numbers (x y z [...]), comma or space or semicolon separated
    const txt = new TextDecoder('latin1').decode(u8), L = txt.split(/\r?\n/), rows = [];
    for (const l of L) { const v = l.trim().split(/[\s,;]+/).map(Number); if (v.length >= 3 && isFinite(v[0]) && isFinite(v[1]) && isFinite(v[2])) rows.push(v); }
    if (rows.length < 3) throw new Error('nuage de points non reconnu / point cloud not recognised');
    const step = Math.max(1, Math.ceil(rows.length / maxN)), m = Math.floor(rows.length / step), x = new Float64Array(m), y = new Float64Array(m), z = new Float64Array(m);
    for (let k = 0; k < m; k++) { const r = rows[k * step]; x[k] = r[0]; y[k] = r[1]; z[k] = r[2]; }
    return { x, y, z, n: m, total: rows.length, kind: 'XYZ' };
  }
  const api = { parsePointCloud, parseSEG2, parseMALA, parseRAD, parseERT, geomK, parseVS, writeVS, writeSGT, L93 };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.TIO = api;
})(typeof self !== 'undefined' ? self : this);
