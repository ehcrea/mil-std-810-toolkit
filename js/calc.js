/*
 * Calculations: PSD integration (acceleration, velocity, displacement),
 * helicopter sine-on-random, test-time compression, shaker checks, shock
 * pulses and transit drop selection. No DOM access, so it runs in Node too.
 */
(function (root) {
  'use strict';
  const G0 = 9.80665; // m/s² per g

  // ---- PSD basics (straight lines on log-log axes between breakpoints) ----

  // Slope of a segment in dB/octave.
  function slopeDb(a, b) {
    return 10 * Math.log10(b.w / a.w) / Math.log2(b.f / a.f);
  }

  // Exact area under one log-log segment: ∫ w1 (f/f1)^n df.
  function segArea(a, b) {
    if (a.w <= 0 || b.w <= 0 || b.f <= a.f) return 0;
    const n = Math.log(b.w / a.w) / Math.log(b.f / a.f);
    if (Math.abs(n + 1) < 1e-9) return a.w * a.f * Math.log(b.f / a.f);
    return a.w * a.f / (n + 1) * (Math.pow(b.f / a.f, n + 1) - 1);
  }

  // Overall acceleration rms in g.
  function grms(pts) {
    let s = 0;
    for (let i = 1; i < pts.length; i++) s += segArea(pts[i - 1], pts[i]);
    return Math.sqrt(s);
  }

  // PSD value at f (log-log interpolation), 0 outside the curve.
  function psdAt(pts, f) {
    if (!pts.length || f < pts[0].f || f > pts[pts.length - 1].f) return 0;
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], b = pts[i];
      if (f <= b.f) {
        if (b.f === a.f) return b.w;
        const n = Math.log(b.w / a.w) / Math.log(b.f / a.f);
        return a.w * Math.pow(f / a.f, n);
      }
    }
    return pts[pts.length - 1].w;
  }

  // Area of w(f)·(2πf)^-k over one segment (k = 2 velocity, 4 displacement).
  function segAreaWeighted(a, b, k) {
    if (b.f <= a.f) return 0;
    // w(f)·(2πf)^-k = base·(f/a.f)^n with n = (log-log slope) − k.
    const n = Math.log(b.w / a.w) / Math.log(b.f / a.f) - k;
    const base = a.w / Math.pow(2 * Math.PI * a.f, k);
    if (Math.abs(n + 1) < 1e-9) return base * a.f * Math.log(b.f / a.f);
    return base * a.f / (n + 1) * (Math.pow(b.f / a.f, n + 1) - 1);
  }

  // rms velocity (m/s) and displacement (m) of a random acceleration PSD in g²/Hz.
  function psdStats(pts) {
    let a = 0, v = 0, d = 0;
    for (let i = 1; i < pts.length; i++) {
      a += segArea(pts[i - 1], pts[i]);
      v += segAreaWeighted(pts[i - 1], pts[i], 2);
      d += segAreaWeighted(pts[i - 1], pts[i], 4);
    }
    const g = Math.sqrt(a);
    const vel = Math.sqrt(v) * G0;
    const disp = Math.sqrt(d) * G0;
    return {
      grms: g,
      vrms: vel, // m/s
      drms: disp, // m
      dpp3: 6 * disp, // 3σ peak-to-peak displacement, m
      fmin: pts[0].f,
      fmax: pts[pts.length - 1].f,
    };
  }

  // Slopes (dB/oct) for display.
  function withSlopes(pts) {
    return pts.map((p, i) => ({ ...p, slope: i ? slopeDb(pts[i - 1], p) : null }));
  }

  // Envelope (maximum) of several curves on a common log grid, for plotting.
  function scalePsd(pts, factor) {
    return pts.map((p) => ({ f: p.f, w: p.w * factor }));
  }

  // ---- Sine helpers ----
  // Peak displacement (m) and velocity (m/s) of a sine of A g peak at f Hz.
  function sineMotion(f, Ag) {
    const w = 2 * Math.PI * f;
    const a = Ag * G0;
    return { v: a / w, d: a / (w * w), dpp: 2 * a / (w * w) };
  }

  // Helicopter minimum integrity sine: peak acceleration (g) at f.
  function heliMitAmp(seg, f) {
    if (seg.type === 'acc') return seg.g;
    const w = 2 * Math.PI * f;
    return (seg.da_mm / 2000) * w * w / G0;
  }

  // ---- Category 14 helicopter ----
  function heliTones(ac, source, shaftHz) {
    if (source === 'drive') {
      const s = shaftHz;
      return [1, 2, 3, 4].map((k, i) => ({ name: 'f' + (i + 1), label: k + 'S', f: k * s }));
    }
    if (source === 'tail') {
      return [
        { name: 'f1', label: '1T', f: ac.t },
        { name: 'f2', label: ac.m + '·1T', f: ac.m * ac.t },
        { name: 'f3', label: 2 * ac.m + '·1T', f: 2 * ac.m * ac.t },
        { name: 'f4', label: 3 * ac.m + '·1T', f: 3 * ac.m * ac.t },
      ];
    }
    return [
      { name: 'f1', label: '1P', f: ac.p },
      { name: 'f2', label: ac.n + '·1P', f: ac.n * ac.p },
      { name: 'f3', label: 2 * ac.n + '·1P', f: 2 * ac.n * ac.p },
      { name: 'f4', label: 3 * ac.n + '·1P', f: 3 * ac.n * ac.p },
    ];
  }

  // Build the sine-on-random spectrum. flightHours scales the duration using
  // the 2500 h = 4 h relation, with the 0.5 h minimum and level increase.
  function helicopter(H, opts) {
    const loc = H.locations[opts.location];
    const sources = opts.location === 'drive' ? ['drive'] : opts.sources;
    let tones = [];
    for (const src of sources) {
      for (const t of heliTones(opts.aircraft, src, opts.shaftHz)) tones.push({ ...t, source: src });
    }
    const fMin = loc.fLow;
    tones = tones.map((t) => ({ ...t, inBand: t.f >= fMin && t.f <= loc.ft, A: loc.amp(t.f) }));

    // Duration scaling.
    const life = opts.flightHours > 0 ? opts.flightHours : H.lifeHours;
    const raw = H.baseHours * life / H.lifeHours;
    const hours = Math.max(raw, H.minHours);
    // If the minimum duration governs, reduce levels so damage stays equal.
    const sineFactor = hours > raw ? Math.pow(raw / hours, 1 / H.mSine) : 1;
    const randFactor = hours > raw ? Math.pow(raw / hours, 2 / H.mRandom) : 1;
    const w0 = loc.w0 * randFactor, w1 = loc.w1 * randFactor;
    const pts = [
      { f: loc.fLow, w: w0 }, { f: loc.fSplit, w: w0 },
      { f: loc.fSplit, w: w1 }, { f: loc.ft, w: w1 },
    ];
    tones = tones.map((t) => ({ ...t, A: t.A * sineFactor, ...sineMotion(t.f, t.A * sineFactor) }));
    const rand = grms(pts);
    const sineRms2 = tones.filter((t) => t.inBand).reduce((s, t) => s + t.A * t.A / 2, 0);
    return {
      loc, pts, tones, hours, rawHours: raw, sineFactor, randFactor,
      randomGrms: rand, totalGrms: Math.sqrt(rand * rand + sineRms2),
      peakSine: Math.max(0, ...tones.filter((t) => t.inBand).map((t) => t.A)),
    };
  }

  // ---- Test-time compression (Annex A fatigue relation) ----
  // Random: W2/W1 = (T1/T2)^(2/m); sine: A2/A1 = (T1/T2)^(1/m).
  function compress({ t1, t2, m, type }) {
    const r = t1 / t2;
    if (type === 'sine') return { levelRatio: Math.pow(r, 1 / m), db: 20 * Math.log10(Math.pow(r, 1 / m)) };
    const wr = Math.pow(r, 2 / m);
    return { levelRatio: wr, grmsRatio: Math.sqrt(wr), db: 10 * Math.log10(wr) };
  }
  // Inverse: time ratio for a given PSD (random) or amplitude (sine) ratio.
  function timeForLevel({ t1, ratio, m, type }) {
    const r = type === 'sine' ? Math.pow(ratio, m) : Math.pow(ratio, m / 2);
    return t1 / r;
  }

  // ---- Shaker check ----
  // Random: required force rms = total moving mass · Grms · g.
  function shakerCheck({ stats, massKg, shaker }) {
    const force = massKg * stats.grms * G0;
    const res = {
      force,
      forceOk: shaker.forceN ? force <= shaker.forceN : null,
      forceUse: shaker.forceN ? force / shaker.forceN : null,
      stroke: stats.dpp3,
      strokeOk: shaker.strokeMm ? stats.dpp3 * 1000 <= shaker.strokeMm : null,
      strokeUse: shaker.strokeMm ? stats.dpp3 * 1000 / shaker.strokeMm : null,
      vel: 3 * stats.vrms,
      velOk: shaker.velMs ? 3 * stats.vrms <= shaker.velMs : null,
      velUse: shaker.velMs ? 3 * stats.vrms / shaker.velMs : null,
    };
    return res;
  }

  // ---- Shock ----
  // Terminal-peak sawtooth: ΔV = ½·A·T; half-sine: 2AT/π; trapezoid (rise/fall
  // each 10 % of T): 0.9·A·T.
  function pulse({ shape, g, ms }) {
    const A = g * G0, T = ms / 1000;
    const dv = shape === 'halfsine' ? 2 * A * T / Math.PI : shape === 'trapezoid' ? 0.9 * A * T : 0.5 * A * T;
    return { dv, dropEq: dv * dv / (2 * G0) };
  }

  function transitDrop(SHOCK, massKg, dimCm) {
    const fits = (r) => massKg < r.maxKg || (r.incl && massKg === r.maxKg);
    return SHOCK.drop.find((r) => fits(r) && dimCm < r.dimMax) || SHOCK.drop[SHOCK.drop.length - 1];
  }

  // Procedure IV drop test for a scenario: 'logistic' (Table 516.8-IX, by mass
  // and size) or a row id of Table 516.8-X / XI. Unknown ids give 'logistic'.
  // `items` is the fewest test items allowed (at most 2 drops each in X and XI).
  function dropTest(SHOCK, scenario, massKg, dimCm) {
    for (const table of SHOCK.dropTables) {
      const row = table.rows.find((r) => r.id === scenario);
      if (!row) continue;
      return {
        id: row.id, table, row, ref: table.ref, height: `${row.m} m (${row.ft} ft)`, short: `${row.m} m`,
        drops: row.drops, count: `${row.min ? 'min. ' : ''}${row.drops} drop${row.drops > 1 ? 's' : ''}`, orient: row.orient,
        items: Math.ceil(row.drops / SHOCK.dropMaxPerItem), notes: row.notes.map((n) => ({ n, text: table.notes[n] })),
        // Note 8 of Table 516.8-X only.
        plateCm: table.id === 'X' && row.surface === 'steel' ? (massKg < 454 ? 2.5 : 7.6) : null,
      };
    }
    const row = transitDrop(SHOCK, massKg, dimCm);
    return { id: 'logistic', table: null, row, ref: 'Table 516.8-IX', height: `${row.cm} cm (${Math.round(row.cm / 2.54)} in)`, short: `${row.cm} cm`,
      drops: row.drops, count: `${row.drops} drops`, orient: row.orient, items: 1, notes: [], plateCm: null };
  }

  // ---- Duration for distance-based profiles ----
  function profileMinutes(prof, qty) {
    const d = prof.duration;
    if (d.fixed) return d.minutes;
    if (d.perEvent) return d.minutes * Math.max(1, qty || 1);
    return d.minutes * (qty || d.perKm) / d.perKm;
  }

  // ---- Cumulative Grms: where the energy sits in the spectrum ----
  // Returns [{f, g}] on a log grid, g = sqrt(area from fmin to f).
  function cumulative(pts, n = 160) {
    const out = [];
    if (pts.length < 2) return out;
    const f0 = pts[0].f, f1 = pts[pts.length - 1].f;
    let i = 1, done = 0;
    for (let k = 0; k <= n; k++) {
      const f = f0 * Math.pow(f1 / f0, k / n);
      while (i < pts.length && pts[i].f <= f) { done += segArea(pts[i - 1], pts[i]); i++; }
      let part = 0;
      if (i < pts.length && f > pts[i - 1].f) part = segArea(pts[i - 1], { f, w: psdAt(pts, f) });
      out.push({ f, g: Math.sqrt(done + part) });
    }
    return out;
  }

  // ---- Time-history synthesis (for the "see it move" animation) ----
  // Seeded random numbers so a profile always gives the same record.
  function rng(seed) {
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // In-place radix-2 complex FFT (sign = +1 gives the unscaled inverse).
  function fft(re, im, sign) {
    const n = re.length;
    for (let i = 1, j = 0; i < n; i++) {
      let bit = n >> 1;
      for (; j & bit; bit >>= 1) j ^= bit;
      j ^= bit;
      if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; }
    }
    for (let len = 2; len <= n; len <<= 1) {
      const ang = sign * 2 * Math.PI / len, wr = Math.cos(ang), wi = Math.sin(ang);
      for (let i = 0; i < n; i += len) {
        let cr = 1, ci = 0;
        for (let k = 0; k < len / 2; k++) {
          const ar = re[i + k + len / 2] * cr - im[i + k + len / 2] * ci;
          const ai = re[i + k + len / 2] * ci + im[i + k + len / 2] * cr;
          re[i + k + len / 2] = re[i + k] - ar; im[i + k + len / 2] = im[i + k] - ai;
          re[i + k] += ar; im[i + k] += ai;
          const t = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = t;
        }
      }
    }
  }

  // Gaussian random acceleration record matching a PSD (random phases,
  // deterministic amplitudes), plus optional sine tones. Returns acceleration
  // in g and displacement in mm. The record loops seamlessly.
  function synth(pts, opts = {}) {
    const tones = opts.tones || [];
    const fmax = Math.max(pts.length ? pts[pts.length - 1].f : 0, ...tones.map((t) => t.f), 10);
    const fs = opts.fs || Math.pow(2, Math.ceil(Math.log2(2.2 * fmax)));
    const n = opts.n || 8192;
    const df = fs / n;
    const rand = rng(opts.seed || 810);
    const ar = new Float64Array(n), ai = new Float64Array(n), dr = new Float64Array(n), di = new Float64Array(n);
    const put = (k, amp, ph) => {
      const f = k * df, c = n * amp / 2;
      const xr = c * Math.cos(ph), xi = c * Math.sin(ph);
      ar[k] += xr; ai[k] += xi; ar[n - k] += xr; ai[n - k] -= xi;
      const s = -G0 * 1000 / Math.pow(2 * Math.PI * f, 2); // g -> mm
      dr[k] += xr * s; di[k] += xi * s; dr[n - k] += xr * s; di[n - k] -= xi * s;
    };
    for (let k = 1; k < n / 2; k++) {
      const w = psdAt(pts, k * df);
      if (w > 0) put(k, Math.sqrt(2 * w * df), rand() * 2 * Math.PI);
    }
    for (const t of tones) {
      const k = Math.round(t.f / df);
      if (k >= 1 && k < n / 2) put(k, t.A, rand() * 2 * Math.PI);
    }
    fft(ar, ai, 1); fft(dr, di, 1);
    const acc = new Float32Array(n), disp = new Float32Array(n);
    let s2 = 0, peak = 0;
    for (let i = 0; i < n; i++) {
      acc[i] = ar[i] / n; disp[i] = dr[i] / n;
      s2 += acc[i] * acc[i]; peak = Math.max(peak, Math.abs(acc[i]));
    }
    const rms = Math.sqrt(s2 / n);
    return { acc, disp, fs, n, rms, peak, crest: peak / rms };
  }

  root.MIL = {
    cumulative, synth, fft, rng,
    G0, slopeDb, segArea, grms, psdAt, psdStats, withSlopes, scalePsd,
    sineMotion, heliMitAmp, heliTones, helicopter, compress, timeForLevel,
    shakerCheck, pulse, transitDrop, dropTest, profileMinutes,
  };
})(typeof window !== 'undefined' ? window : globalThis);
