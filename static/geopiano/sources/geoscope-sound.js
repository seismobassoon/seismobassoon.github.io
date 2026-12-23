{ // block: keeps names private when loaded as a plain script
// Seismic piano: each key is a string excited by a real seismogram, sped up.
// Loaded both as an AudioWorklet and as a plain script (fallback, tests).
// Records come at 10 samples per second of ground motion; the central C (key 12) plays them 2048 times faster,
// the other keys faster or slower by the ratio of their pitch.
const RATE = 20480, LOW = 130.8128;                 // samples per second at key 12; pitch of key 0 (C3, "Do2" in French)

// Record -> excitation: spectral tilt, then a partial levelling so that faint P waves are heard beside surface waves.
function prepare(x, loop) {
  const n = x.length, d = new Float32Array(n), W = 400, L = 0.65;
  for (let i = 1; i < n; i++) d[i] = x[i] - 0.9 * x[i - 1];
  const cum = new Float64Array(n + 1);
  for (let i = 0; i < n; i++) cum[i + 1] = cum[i] + d[i] * d[i];
  const all = Math.sqrt(cum[n] / n) || 1; let e = 0;
  for (let i = 0; i < n; i++) {
    const a = Math.max(0, i - W), b = Math.min(n, i + W);
    d[i] /= Math.pow(Math.sqrt((cum[b] - cum[a]) / (b - a)) + 0.003 * all, L); e += d[i] * d[i];
  }
  const s = 1 / (Math.sqrt(e / n) || 1); for (let i = 0; i < n; i++) d[i] *= s;
  if (!loop) return d;
  const X = 3000, m = n - X, y = d.slice(0, m);     // calm day: seamless loop, end cross-faded into the start
  for (let i = 0; i < X; i++) { const u = i / X; y[i] = d[i] * Math.sqrt(u) + d[m + i] * Math.sqrt(1 - u); }
  return y;
}
const cubic = (a, b, c, d, t) => b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)));

class Voice {
  constructor(key, sr, rec, note) {
    this.key = key; this.rec = rec; this.x = rec.x; this.loop = rec.loop; this.sr = sr; this.note = note;
    const f = LOW * 2 ** (key / 12); this.f = f;
    this.step = RATE * 2 ** ((key - 12) / 12) / sr;
    this.T = 2.4 * Math.sqrt(LOW / f);              // ringing time of the string (-60 dB), s
    this.g = 10 ** (-3 / (f * this.T)); this.a = Math.sqrt(1 - this.g * this.g);
    this.D = sr / f - 1;                            // the 3-point damping filter adds exactly one sample
    this.h = new Float32Array(4096); this.n = 0; this.u1 = 0; this.u2 = 0;
    this.gate = true; this.env = 1; this.low = 0; this.level = 1;
    this.pos = this.loop ? Math.random() * this.x.length : 0;
    if (!this.loop) {                               // plucked: the string starts with the shape of the first P waves
      const m = Math.ceil(this.D) + 4; let e = 0, mean = 0; const w = [];
      for (let i = 0; i < m; i++) { w.push(this.read(75 + i * this.step)); mean += w[i] / m; }
      for (const v of w) e += (v - mean) ** 2 / m;
      const s = 1.5 / (Math.sqrt(e) || 1);
      for (let i = 0; i < m; i++) this.h[i] = (w[i] - mean) * s;
      this.n = m;
    } else this.env = 0;
  }
  read(p) {
    const x = this.x, n = x.length, i = Math.floor(p), t = p - i;
    if (this.loop) return cubic(x[(i - 1 + n) % n], x[i % n], x[(i + 1) % n], x[(i + 2) % n], t);
    return i < 1 || i > n - 3 ? 0 : cubic(x[i - 1], x[i], x[i + 1], x[i + 2], t);
  }
  render(out, tone, pedal) {
    const h = this.h, k = Math.floor(this.D), t = this.D - k, wet = Math.sin(tone * Math.PI / 2), dry = 0.8 * Math.cos(tone * Math.PI / 2);
    const on = this.gate || pedal, up = 1 / (0.12 * this.sr), off = Math.exp(-1 / (0.09 * this.sr)); let pk = 0;
    for (let i = 0; i < out.length; i++) {
      const e = this.read(this.pos); this.pos += this.step; if (this.loop && this.pos >= this.x.length) this.pos -= this.x.length;
      if (on) this.env = Math.min(1, this.env + up); else this.env *= off;
      const n = this.n, r = j => h[(n - j) & 4095];
      const u = cubic(r(k - 1), r(k), r(k + 1), r(k + 2), t);
      const y = this.a * e + this.g * (0.9 * this.u1 + 0.05 * (u + this.u2));
      this.u2 = this.u1; this.u1 = u; h[n & 4095] = y; this.n++;
      const o = this.env * (wet * y + dry * e); out[i] += o; pk = Math.max(pk, Math.abs(o));
    }
    this.level = pk;
  }
  get done() { return this.env < 1e-3 && !this.gate || !this.loop && this.pos > this.x.length && this.level < 1e-3; }
}

class Bank {
  constructor(sr) { this.sr = sr; this.recs = {}; this.cur = null; this.v = []; this.tone = 0.85; this.pedal = false; this.since = 0; }
  message(m) {
    if (m.load) this.recs[m.load] = { id: m.load, loop: m.loop, x: prepare(m.x, m.loop) };
    if (m.play) this.cur = m.play;
    if (m.tone !== undefined) this.tone = m.tone;
    if (m.pedal !== undefined) this.pedal = m.pedal;
    if (m.on !== undefined && this.recs[this.cur]) {
      for (const v of this.v) if (v.key === m.on) { v.gate = false; v.cut = true; }
      if (this.v.length >= 12) this.v.shift();
      this.v.push(new Voice(m.on, this.sr, this.recs[this.cur]));
    }
    if (m.off !== undefined) for (const v of this.v) if (v.key === m.off) v.gate = false;
    if (m.allOff) for (const v of this.v) { v.gate = false; v.cut = true; }
  }
  render(out) {                                      // returns about 30 times a second where the newest note is in its record
    out.fill(0);
    for (const v of this.v) v.render(out, this.tone, this.pedal && !v.cut);
    for (let i = 0; i < out.length; i++) out[i] = Math.tanh(0.22 * out[i]);
    this.v = this.v.filter(v => !v.done);
    if ((this.since += out.length) < this.sr / 30) return null;
    this.since = 0; const v = this.v[this.v.length - 1];
    return v ? { id: v.rec.id, t: v.pos / 10, level: Math.min(1, v.level / 3) } : { id: null };
  }
}
if (typeof registerProcessor !== 'undefined') registerProcessor('seismic', class extends AudioWorkletProcessor {
  constructor() { super(); this.bank = new Bank(sampleRate); this.port.onmessage = e => this.bank.message(e.data); }
  process(_, [out]) {
    const r = this.bank.render(out[0]); for (let c = 1; c < out.length; c++) out[c].set(out[0]);
    if (r) this.port.postMessage(r);
    return true;
  }
});
if (typeof module !== 'undefined') module.exports = { Voice, Bank, prepare };
globalThis.GeoscopeBank = Bank;
}
