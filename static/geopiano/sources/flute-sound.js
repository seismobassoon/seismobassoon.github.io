{ // block: keeps names private when loaded as a plain script
// Played flute: resonator computed by flexOPT (OPT3), driven by a jet-drive model.
// Port of flexOPT dev/geodynamica_dec2026/stages/flute_time.jl (playNote), v3-2026-12-19.
// Jet model: Verge et al. 1997 (JASA 101, 2914); Auvray, Fabre & Lagrée 2012 (JASA 131, 1574).
//
// FINGERINGS: [f, Q] of the first three resonances, cache flutetune_cd02eba7 (tuned flute, A4 = 440 Hz).
// Semitones 1, 3, 6, 8, 10: only f1 was computed by OPT; there f2/f1, f3/f1 and Q are
// interpolated between the two neighbouring notes (flag "i").
const COMPUTED = {
  0: [[260.68057, 32.3684], [521.95892, 32.5101], [778.61424, 26.0358]],
  2: [[292.46201, 31.8489], [585.25544, 32.5358], [871.45312, 29.3513]],
  4: [[328.31209, 32.1307], [656.98795, 32.5372], [979.20445, 29.1582]],
  5: [[347.69519, 32.0823], [695.82056, 32.5446], [1037.66882, 28.7934]],
  7: [[390.35602, 31.9432], [781.27086, 32.5575], [1166.31303, 28.1494]],
  9: [[437.99134, 32.2199], [876.83799, 32.5784], [1310.11115, 32.4033]],
  11: [[491.99250, 32.1984], [985.33976, 32.5832], [1473.73137, 31.3322]],
  12: [[521.41172, 32.3799], [1044.58668, 32.5530], [1563.34539, 30.3815]],
};
const F1_ONLY = { 1: 276.30, 3: 309.80, 6: 368.37, 8: 413.47, 10: 464.34 };
const FINGERINGS = [];
for (let n = 0; n <= 12; n++) {
  if (COMPUTED[n]) { FINGERINGS.push(COMPUTED[n]); continue; }
  const a = COMPUTED[n - 1], b = COMPUTED[n + 1], f1 = F1_ONLY[n];
  FINGERINGS.push([0, 1, 2].map(m => [
    f1 * (a[m][0] / a[0][0] + b[m][0] / b[0][0]) / 2, (a[m][1] + b[m][1]) / 2]));
}

const JET = { h: 1e-3, W: 7e-3, Sw: 10e-3 * 12e-3, y0: 0.1, ftau: 0.72, ftauOver: 0.375, sgn: -1, rho: 1.2, c: 343,
  attack: 0.06, release: 0.08 };

// One flute. key 0..12: that fingering, normal jet. key 13..24: fingering key-12, blown harder (octave).
class Flute {
  constructor(key, rate, opt = {}) {
    const J = JET, over = key > 12, modes = FINGERINGS[over ? key - 12 : key];
    this.key = key; this.over = over; this.os = opt.os || 8; this.dt = 1 / (rate * this.os);
    this.f1 = modes[0][0];
    this.w2 = modes.map(m => (2 * Math.PI * m[0]) ** 2);
    this.g = modes.map(m => 2 * Math.PI * m[0] / m[1]);
    this.v = [0, 0, 0]; this.w = [0, 0, 0];
    this.b = 2 * J.h / 5; this.dd = 4 / Math.PI * Math.sqrt(2 * J.h * J.W);
    this.amp = Math.exp(0.4 / J.h * J.W);
    this.a = 2 * Math.PI * 9.5e-3 ** 2 / (J.rho * J.c / (2 * this.f1) * J.Sw);
    this.hist = new Float64Array(8192); this.n = 0;   // v(t - tau), 8192 steps is > 20 ms at 384 kHz
    this.noise = opt.noise ?? 1e-9; this.attack = opt.attack ?? J.attack;
    this.env = 0; this.gate = true; this.T = 0; this.P = 0; this.vt = 0; this.first = true;
    // Not in flute_time.jl: "tongue" = the resonator starts with a small oscillation instead of rest,
    // so that a key answers at once (from rest, C4 needs about 0.6 s). 0 = original behaviour.
    const kick = (opt.tongue ?? 0) * J.W * this.f1 / (0.4 * (over ? J.ftauOver : J.ftau));
    if (kick) {
      const m = over ? 1 : 0, om = Math.sqrt(this.w2[m]);
      this.w[m] = kick * om;
      for (let i = 1; i < this.hist.length; i++) this.hist[this.hist.length - i] = -kick * Math.sin(om * i * this.dt);
    }
    this.peak = [0, 0, 0]; this.count = 0; this.last = 0; this.z0 = null; this.z1 = 0; this.nz = 0; this.rate = rate;
    this.breath = 1; this.setBreath(opt.breath ?? 1); this.breath = this.target;
  }
  setBreath(s) { this.target = s; }                  // jet speed relative to the nominal one
  render(out, from, to) {
    const J = JET, { dt, os, a, b, w2, g, v, w, hist } = this, mask = hist.length - 1;
    const base = this.over ? J.ftauOver : J.ftau, up = dt / this.attack, down = dt / J.release;
    for (let i = from; i < to; i++) {
      this.breath += (this.target - this.breath) * 0.002;
      const Uj = J.W * this.f1 / (0.4 * base) * this.breath;
      const nd = Math.max(1, Math.min(mask, J.W / (0.4 * Uj) / dt)), k = Math.floor(nd), fr = nd - k;
      const eta0 = J.h / Uj * this.amp, src = J.sgn * J.rho * this.dd * b / J.W / dt;
      let acc = 0;
      for (let o = 0; o < os; o++) {
        this.env = this.gate ? Math.min(1, this.env + up) : Math.max(0, this.env - down);
        const U = Uj * Math.sqrt(this.env + 1e-6);
        const vd = (1 - fr) * hist[(this.n - k) & mask] + fr * hist[(this.n - k - 1) & mask];
        const eta = eta0 * vd + this.noise * (2 * Math.random() - 1) * 1.73;
        const T = Math.tanh((eta - J.y0 * J.h) / b), dT = this.first ? 0 : T - this.T;
        this.T = T; this.first = false;
        const q = this.vt / 0.6, P = src * U * dT - J.rho / 2 * q * Math.abs(q), dP = P - this.P;
        this.P = P;
        let s = 0;
        for (let m = 0; m < 3; m++) {
          w[m] += a * dP - dt * (g[m] * w[m] + w2[m] * v[m]);
          v[m] += dt * w[m]; s += v[m];
        }
        acc += J.Sw * (s - this.vt) / dt;              // radiated sound ~ d(Sw v)/dt
        this.vt = s; hist[this.n & mask] = s; this.n++;
      }
      for (let m = 0; m < 3; m++) this.peak[m] = Math.max(this.peak[m], Math.abs(v[m]));
      if (this.last < 0 && this.vt >= 0) {             // pitch meter: upward zero crossings of v
        const t = this.count + this.last / (this.last - this.vt);
        if (this.z0 === null) this.z0 = t; else { this.z1 = t; this.nz++; }
      }
      this.last = this.vt; this.count++;
      out[i] += acc / os;
    }
  }
  meter() {                                          // since the last call: sounding frequency, amplitude of each mode
    const r = { key: this.key, f: this.nz > 3 ? this.nz / (this.z1 - this.z0) * this.rate : 0, modes: this.peak, nominal: this.f1 };
    this.peak = [0, 0, 0]; this.z0 = null; this.nz = 0;
    return r;
  }
  get silent() { return !this.gate && this.env === 0 && Math.abs(this.v[0]) + Math.abs(this.v[1]) + Math.abs(this.v[2]) < 1e-5; }
}
// Steady rms of each key at nominal breath, to play all keys equally loud (each .wav was normalised too).
const RMS = [.060, .075, .089, .11, .13, .15, .18, .21, .25, .30, .35, .42, .49, .29, .34, .40, .48, .56, .66, .78, .92, 1.1, 1.3, 1.5, 1.7];

// Several flutes at once, one per key held.
class Bank {
  constructor(rate) { this.rate = rate; this.voices = []; this.breath = 1; this.since = 0; this.tmp = new Float32Array(4096); }
  message(m) {
    if (m.on !== undefined) {
      for (const x of this.voices) if (x.key === m.on) x.gate = false;
      if (this.voices.length >= 8) this.voices.splice(Math.max(0, this.voices.findIndex(x => !x.gate)), 1);
      this.voices.push(new Flute(m.on, this.rate, this.slow
        ? { breath: this.breath }                                    // exactly flute_time.jl
        : { tongue: 0.05, noise: 1e-6, attack: 0.02, breath: this.breath }));
    }
    if (m.off !== undefined) for (const x of this.voices) if (x.key === m.off) x.gate = false;
    if (m.slow !== undefined) this.slow = m.slow;
    if (m.allOff) for (const x of this.voices) x.gate = false;
    if (m.breath) { this.breath = m.breath; for (const x of this.voices) x.setBreath(m.breath); }
  }
  render(out) {                                      // returns a meter reading about 12 times per second
    out.fill(0);
    for (const x of this.voices) {
      const t = this.tmp, n = out.length; t.fill(0, 0, n); x.render(t, 0, n);
      const g = 0.16 / RMS[x.key]; for (let i = 0; i < n; i++) out[i] += g * t[i];
    }
    for (let i = 0; i < out.length; i++) out[i] = Math.tanh(out[i]);   // soft ceiling for chords
    this.voices = this.voices.filter(x => !x.silent);
    if ((this.since += out.length) < this.rate / 12) return null;
    this.since = 0;
    const x = this.voices[this.voices.length - 1];
    return x ? x.meter() : { key: -1 };
  }
}
if (typeof registerProcessor !== "undefined") registerProcessor("flute", class extends AudioWorkletProcessor {
  constructor() { super(); this.bank = new Bank(sampleRate); this.port.onmessage = e => this.bank.message(e.data); }
  process(_, [out]) {
    const r = this.bank.render(out[0]); for (let c = 1; c < out.length; c++) out[c].set(out[0]);
    if (r) this.port.postMessage(r);
    return true;
  }
});
if (typeof module !== "undefined") module.exports = { Flute, Bank, FINGERINGS, JET };
globalThis.FluteBank = Bank;
}
