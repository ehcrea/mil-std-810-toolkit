/*
 * Visual layer: life-cycle journey, time budget, count-up numbers, sparklines,
 * chart hover read-outs, the "see it move" animation, glossary tips, the learn
 * tabs and scroll reveals. Pure presentation: every number comes from calc.js.
 */
(function () {
  'use strict';
  const M = window.MIL;
  const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const reduced = () => window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const cssVar = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim() || '#888';

  // ---------------------------------------------------------------------------
  // Icons (24 × 24, stroked)
  // ---------------------------------------------------------------------------
  const ICON = {
    factory: '<path d="M3 21h18M5 21V11l4 3v-3l4 3v-3l4 3V5h2v16"/>',
    handle: '<path d="M7 3h10v8H7zM12 14v6M9 17l3 3 3-3"/>',
    road: '<path d="M2 7h11v9H2zM13 10h4l3 3v3h-7z"/><circle cx="6" cy="17.5" r="1.8"/><circle cx="16.5" cy="17.5" r="1.8"/>',
    field: '<path d="M2 10h12v6H2zM4 10V7h8v3M14 11h4l3 3v2h-7z"/><circle cx="5" cy="17.5" r="1.8"/><circle cx="10" cy="17.5" r="1.8"/><circle cx="18" cy="17.5" r="1.8"/>',
    air: '<path d="M21 15.5l-8-4.5V5a1.5 1.5 0 0 0-3 0v6l-8 4.5V17l8-2.5V19l-2 1.5V22l3.5-1 3.5 1v-1.5L13 19v-4.5l8 2.5z"/>',
    heli: '<path d="M3 5h16M11 5v3M5 12a4 4 0 0 1 4-4h4a5 5 0 0 1 0 10H9a4 4 0 0 1-4-4zM18 12h4M22 10v4M8 18l-1 3h9l-1-3"/>',
    use: '<path d="M13 2L4 14h7l-1 8 9-12h-7z"/>',
  };
  const svgIcon = (k) => `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${ICON[k]}</svg>`;

  const STAGES = [
    { id: 'start', label: 'Factory', icon: 'factory', phases: [] },
    { id: 'handle', label: 'Handling', icon: 'handle', phases: ['drop'], toggle: 'drop', tip: 'Transit drops while loading, carrying and unloading' },
    { id: 'road', label: 'Road', icon: 'road', phases: ['truck', 'loose'], toggle: 'truck', tip: 'Commercial truck on highways (and loose cargo)' },
    { id: 'field', label: 'Tactical', icon: 'field', phases: ['cwv'], toggle: 'cwv', tip: 'Military wheeled vehicles, off-road' },
    { id: 'air', label: 'Air cargo', icon: 'air', phases: ['jet'], toggle: 'jet', tip: 'Jet aircraft cargo floor' },
    { id: 'heli', label: 'Helicopter', icon: 'heli', phases: ['heli'], toggle: 'heli', tip: 'Installed in or carried on a helicopter' },
    { id: 'use', label: 'In service', icon: 'use', phases: ['func', 'crash', 'bench', 'mit'], toggle: 'func', tip: 'Operational shock, crash hazard, bench handling' },
  ];

  function journey(el, plan, on, onToggle) {
    const byId = {};
    plan.vib.forEach((v) => (byId[v.id === 'mitHeli' ? 'mit' : v.id] = v));
    plan.shock.forEach((s) => (byId[s.id] = s));
    const fmt = (x, d) => x.toLocaleString('en-US', { maximumFractionDigits: d });
    const summary = (st) => {
      const out = [];
      for (const ph of st.phases) {
        const t = byId[ph];
        if (!t) continue;
        if (t.level) out.push(fmt(t.level, 2) + ' Grms');
        else if (t.saw) { const prev = out.findIndex((x) => / g shock$/.test(x)); if (prev >= 0) out[prev] = out[prev].replace(' g shock', ' / ' + t.saw.g + ' g shock'); else out.push(t.saw.g + ' g shock'); }
        else if (t.drop) out.push(t.drop.cm + ' cm drop');
        else if (t.id === 'bench') out.push('bench drops');
        else if (t.id === 'loose') out.push('bounce');
        else if (t.id === 'mitHeli') out.push('swept sine');
      }
      return out.slice(0, 2).join(' · ');
    };
    const active = STAGES.map((st) => st.id === 'start' || st.phases.some((p) => on.includes(p)));
    let html = '';
    STAGES.forEach((st, i) => {
      if (i) {
        const flow = active[i] && active.slice(0, i).some(Boolean);
        html += `<div class="j-link${flow ? ' live' : ''}" aria-hidden="true"><i></i></div>`;
      }
      const isOn = active[i];
      const sub = st.id === 'start' ? 'start' : isOn ? summary(st) || 'selected' : 'add';
      html += st.toggle
        ? `<button type="button" class="j-node${isOn ? ' on' : ''}" data-toggle="${st.toggle}" data-stage="${st.id}" aria-pressed="${isOn}" title="${esc(st.tip)}"><span class="j-ic">${svgIcon(st.icon)}</span><span class="j-lb">${esc(st.label)}</span><span class="j-sub">${esc(sub)}</span></button>`
        : `<div class="j-node on start"><span class="j-ic">${svgIcon(st.icon)}</span><span class="j-lb">${esc(st.label)}</span><span class="j-sub">${esc(sub)}</span></div>`;
    });
    el.innerHTML = html;
    el.onclick = (e) => {
      const b = e.target.closest('[data-toggle]');
      if (!b) return;
      const st = STAGES.find((s) => s.id === b.dataset.stage);
      const isOn = st.phases.some((p) => on.includes(p));
      onToggle(st, !isOn);
    };
  }

  // ---------------------------------------------------------------------------
  // Hero: count-up and time budget
  // ---------------------------------------------------------------------------
  const counters = new WeakMap();
  function countUp(el, value, format) {
    const prev = counters.get(el);
    const from = prev == null ? 0 : prev;
    counters.set(el, value);
    if (reduced() || !Number.isFinite(value) || from === value) { el.textContent = format(value); return; }
    const t0 = performance.now(), T = 650;
    const step = (t) => {
      const k = Math.min(1, (t - t0) / T), e = 1 - Math.pow(1 - k, 3);
      el.textContent = format(from + (value - from) * e);
      if (k < 1 && counters.get(el) === value) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }

  const SERIES = ['var(--s1)', 'var(--s2)', 'var(--s3)', 'var(--s4)', 'var(--s5)'];
  function timeBudget(el, items, dur) {
    const tot = items.reduce((s, x) => s + x.min, 0);
    if (!tot) { el.innerHTML = ''; return; }
    el.innerHTML = `<div class="tb-bar" role="img" aria-label="Shaker time per test">${items.map((x, i) => `<span style="flex-grow:${x.min};background:${SERIES[i % 5]}" title="${esc(x.name)}: ${esc(dur(x.min))}"></span>`).join('')}</div>
      <div class="tb-legend">${items.map((x, i) => `<span><i style="background:${SERIES[i % 5]}"></i>${esc(x.short)} <b>${esc(dur(x.min))}</b> <small>${Math.round(x.min / tot * 100)} %</small></span>`).join('')}</div>`;
    if (!reduced()) {
      const bar = el.querySelector('.tb-bar');
      bar.classList.add('grow');
      requestAnimationFrame(() => requestAnimationFrame(() => bar.classList.remove('grow')));
    }
  }

  // ---------------------------------------------------------------------------
  // Sparklines (log-log)
  // ---------------------------------------------------------------------------
  function spark(curves, color) {
    const W = 96, H = 30, all = curves.flat();
    if (!all.length) return '';
    const f0 = Math.log10(Math.min(...all.map((p) => p.f))), f1 = Math.log10(Math.max(...all.map((p) => p.f)));
    const w0 = Math.log10(Math.min(...all.map((p) => p.w))), w1 = Math.log10(Math.max(...all.map((p) => p.w)));
    const X = (f) => 2 + (Math.log10(f) - f0) / (f1 - f0 || 1) * (W - 4);
    const Y = (w) => 2 + (w1 - Math.log10(w)) / (w1 - w0 || 1) * (H - 4);
    const paths = curves.map((pts, i) => `<path d="${pts.map((p, j) => (j ? 'L' : 'M') + X(p.f).toFixed(1) + ' ' + Y(p.w).toFixed(1)).join('')}" style="stroke:${curves.length > 1 ? SERIES[i] : color}"/>`).join('');
    return `<svg class="spark" viewBox="0 0 ${W} ${H}" aria-hidden="true">${paths}</svg>`;
  }
  function sparkPulse(g, gMax) {
    const h = 4 + 22 * g / gMax;
    return `<svg class="spark" viewBox="0 0 96 30" aria-hidden="true"><path d="M4 28H20L56 ${28 - h}L60 28H92" style="stroke:var(--s2)"/></svg>`;
  }

  // ---------------------------------------------------------------------------
  // Chart hover: crosshair, values per series, cumulative Grms
  // ---------------------------------------------------------------------------
  function chartHover(el, sc) {
    const svg = el.querySelector('svg');
    if (!svg) return;
    let tip = el.querySelector('.chart-tip');
    if (!tip) { tip = document.createElement('div'); tip.className = 'chart-tip'; el.appendChild(tip); }
    const ns = 'http://www.w3.org/2000/svg';
    const line = document.createElementNS(ns, 'line');
    line.setAttribute('class', 'xhair'); line.setAttribute('y1', sc.mt); line.setAttribute('y2', sc.H - sc.mb);
    svg.appendChild(line);
    const dots = sc.series.map((s) => {
      const c = document.createElementNS(ns, 'circle');
      c.setAttribute('r', 4); c.setAttribute('class', 'xdot'); c.style.fill = s.color;
      svg.appendChild(c); return c;
    });
    const cums = sc.series.map((s) => ({ g: M.grms(s.pts), pts: s.pts }));
    const hide = () => { tip.hidden = true; line.style.opacity = 0; dots.forEach((d) => (d.style.opacity = 0)); };
    hide();
    const move = (ev) => {
      const r = svg.getBoundingClientRect();
      const x = (ev.clientX - r.left) / r.width * sc.W;
      if (x < sc.ml || x > sc.W - sc.mr) return hide();
      const f = sc.Xinv(x);
      line.setAttribute('x1', x); line.setAttribute('x2', x); line.style.opacity = 1;
      let rows = '';
      sc.series.forEach((s, i) => {
        const w = M.psdAt(s.pts, f);
        if (w > 0) {
          dots[i].setAttribute('cx', x); dots[i].setAttribute('cy', sc.Y(w)); dots[i].style.opacity = 1;
          const part = M.cumulative(s.pts.filter((p) => p.f <= f).concat([{ f, w }]), 1);
          const cg = part.length ? part[part.length - 1].g : 0;
          const pct = cums[i].g ? Math.round(cg * cg / (cums[i].g * cums[i].g) * 100) : 0;
          rows += `<div><i style="background:${s.color}"></i>${esc(s.name)} <b>${w.toPrecision(3)}</b> g²/Hz <small>${pct} % of energy below</small></div>`;
        } else dots[i].style.opacity = 0;
      });
      if (!rows) rows = '<div><small>outside the profile band</small></div>';
      tip.innerHTML = `<div class="ct-f">${f < 100 ? f.toFixed(1) : Math.round(f)} Hz</div>${rows}`;
      tip.hidden = false;
      const left = (x / sc.W) * r.width;
      tip.style.left = Math.min(Math.max(left + 14, 0), r.width - tip.offsetWidth - 4) + 'px';
      if (left + 14 + tip.offsetWidth > r.width) tip.style.left = Math.max(0, left - tip.offsetWidth - 14) + 'px';
    };
    svg.addEventListener('pointermove', move);
    svg.addEventListener('pointerdown', move);
    svg.addEventListener('pointerleave', hide);
  }

  // ---------------------------------------------------------------------------
  // "See it move"
  // ---------------------------------------------------------------------------
  const Motion = {
    rig: null, trace: null, metrics: null, src: null, rec: null, key: '',
    playing: false, speed: 10, t: 0, last: 0, visible: true, raf: 0, colors: null, user: false,
    init(rig, trace, metrics, playBtn) {
      Object.assign(this, { rig, trace, metrics, playBtn });
      const io = 'IntersectionObserver' in window ? new IntersectionObserver((es) => {
        this.visible = es[0].isIntersecting;
        if (this.visible && !this.user && !reduced() && !this.playing) this.play();
        if (!this.visible) this.stopLoop();
        else if (this.playing) this.loop();
      }, { threshold: 0.25 }) : null;
      if (io) io.observe(rig.closest('.card'));
      playBtn.addEventListener('click', () => { this.user = true; this.playing ? this.pause() : this.play(); });
      matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', () => { this.colors = null; this.draw(); });
      new MutationObserver(() => { this.colors = null; this.draw(); }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    },
    setSpeed(s) { this.speed = s; this.updateMetrics(); },
    set(src, fmt) {
      this.fmt = fmt;
      const key = src ? JSON.stringify([src.pts, (src.tones || []).map((t) => [t.f, t.A])]) : '';
      this.src = src;
      if (key !== this.key) {
        this.key = key;
        this.rec = src ? M.synth(src.pts, { tones: src.tones }) : null;
        if (this.rec) {
          let s2 = 0; for (const d of this.rec.disp) s2 += d * d;
          this.rec.drms = Math.sqrt(s2 / this.rec.n);
          this.t = 0;
        }
      }
      this.updateMetrics();
      this.draw();
    },
    play() { this.playing = true; this.playBtn.textContent = 'Pause'; this.playBtn.setAttribute('aria-pressed', 'true'); this.last = performance.now(); this.loop(); },
    pause() { this.playing = false; this.playBtn.textContent = 'Play'; this.playBtn.setAttribute('aria-pressed', 'false'); this.stopLoop(); },
    stopLoop() { cancelAnimationFrame(this.raf); this.raf = 0; },
    loop() {
      if (this.raf || !this.visible) return;
      const tick = (now) => {
        this.raf = 0;
        if (!this.playing || !this.visible) return;
        const dt = Math.min(0.05, (now - this.last) / 1000); this.last = now;
        if (this.rec) this.t = (this.t + dt / this.speed) % (this.rec.n / this.rec.fs);
        this.draw();
        this.raf = requestAnimationFrame(tick);
      };
      this.raf = requestAnimationFrame(tick);
    },
    updateMetrics() {
      if (!this.metrics) return;
      const r = this.rec, f = this.fmt;
      if (!r) { this.metrics.innerHTML = ''; return; }
      const m = (k, v, s) => `<div class="metric"><div class="k">${esc(k)}</div><div class="v">${esc(v)}</div>${s ? `<div class="s">${esc(s)}</div>` : ''}</div>`;
      this.metrics.innerHTML = m('Record rms', f(r.rms, 2) + ' g', this.src.target ? `spectrum: ${f(this.src.target, 2)} g` : '')
        + m('Largest peak', f(r.peak, 2) + ' g', `${f(r.crest, 1)} σ — crest factor`)
        + m('Table motion', f(6 * r.drms, 2) + ' mm p-p', '3σ displacement')
        + m('Record', f(r.n / r.fs, 1) + ' s, looped', `${r.fs} samples/s · ${this.speed === 1 ? 'real time' : this.speed + '× slower'}`);
    },
    palette() {
      if (!this.colors) this.colors = { text: cssVar('--text'), text3: cssVar('--text-3'), grid: cssVar('--grid'), border: cssVar('--border-strong'), s1: cssVar('--s1'), s2: cssVar('--s2'), surface: cssVar('--surface-2'), accentSoft: cssVar('--accent-soft') };
      return this.colors;
    },
    fit(cv) {
      const dpr = window.devicePixelRatio || 1, w = cv.clientWidth, h = cv.clientHeight;
      if (!w || !h) return null;
      if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); }
      const c = cv.getContext('2d'); c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, w, h);
      return { c, w, h };
    },
    sample(arr, t) {
      const r = this.rec, x = t * r.fs, i = Math.floor(x), k = x - i;
      const a = arr[((i % r.n) + r.n) % r.n], b = arr[(((i + 1) % r.n) + r.n) % r.n];
      return a + (b - a) * k;
    },
    draw() {
      if (!this.rig || !this.rec) return;
      const P = this.palette(), r = this.rec;
      // ---- trace ----
      const T = this.fit(this.trace);
      if (T) {
        const { c, w, h } = T, sig = r.rms, win = 0.25, pad = 34;
        const Y = (a) => h / 2 - a / (4.5 * sig) * (h / 2 - 10);
        c.fillStyle = P.accentSoft; c.globalAlpha = 0.55; c.fillRect(pad, Y(sig), w - pad, Y(-sig) - Y(sig)); c.globalAlpha = 1;
        c.strokeStyle = P.grid; c.lineWidth = 1; c.beginPath(); c.moveTo(pad, h / 2); c.lineTo(w, h / 2); c.stroke();
        c.setLineDash([5, 4]); c.strokeStyle = P.s2;
        for (const s of [3, -3]) { c.beginPath(); c.moveTo(pad, Y(s * sig)); c.lineTo(w, Y(s * sig)); c.stroke(); }
        c.setLineDash([]);
        c.font = '11px system-ui, sans-serif'; c.fillStyle = P.text3; c.textAlign = 'right';
        c.fillText('+3σ', pad - 6, Y(3 * sig) + 4); c.fillText('−3σ', pad - 6, Y(-3 * sig) + 4);
        c.fillText('+1σ', pad - 6, Y(sig) + 4); c.fillText('0', pad - 6, h / 2 + 4);
        c.textAlign = 'left'; c.fillText(`${(win * 1000).toFixed(0)} ms window`, pad + 6, h - 8);
        c.strokeStyle = P.s1; c.lineWidth = 1.6; c.beginPath();
        const N = Math.min(900, Math.round(win * r.fs * 2));
        for (let i = 0; i <= N; i++) {
          const tt = this.t - win + win * i / N, x = pad + (w - pad - 8) * i / N, y = Y(this.sample(r.acc, tt));
          i ? c.lineTo(x, y) : c.moveTo(x, y);
        }
        c.stroke();
        const a = this.sample(r.acc, this.t);
        c.fillStyle = P.s1; c.beginPath(); c.arc(w - 8, Y(a), 4, 0, 7); c.fill();
        c.fillStyle = P.text; c.font = '600 12px system-ui, sans-serif'; c.textAlign = 'right';
        c.fillText(`${a >= 0 ? '+' : ''}${a.toFixed(2)} g`, w - 16, 16);
      }
      // ---- rig ----
      const R = this.fit(this.rig);
      if (R) {
        // Draw in a fixed 220 × 260 frame, scaled to fit the canvas.
        const sc = Math.min(R.w / 220, R.h / 260), c = R.c, w = 220, h = 260;
        c.translate((R.w - w * sc) / 2, (R.h - h * sc) / 2); c.scale(sc, sc);
        const d = this.sample(r.disp, this.t), d3 = 3 * r.drms || 1;
        const px = Math.max(-1.25, Math.min(1.25, d / d3)) * 34;
        const cx = w / 2, baseY = h - 46;
        // base / body
        c.fillStyle = P.surface; c.strokeStyle = P.border; c.lineWidth = 1.5;
        roundRect(c, cx - 70, baseY, 140, 34, 6); c.fill(); c.stroke();
        c.fillStyle = P.text3; c.font = '11px system-ui, sans-serif'; c.textAlign = 'center'; c.fillText('shaker', cx, baseY + 21);
        // limit marks
        c.setLineDash([4, 4]); c.strokeStyle = P.s2; c.lineWidth = 1;
        for (const s of [-1, 1]) { c.beginPath(); c.moveTo(cx - 92, baseY - 78 - s * 34); c.lineTo(cx + 92, baseY - 78 - s * 34); c.stroke(); }
        c.setLineDash([]); c.fillStyle = P.s2; c.textAlign = 'right'; c.fillText('±3σ', cx + 92, baseY - 116);
        // armature + table
        const ty = baseY - 70 - px;
        c.fillStyle = P.border; c.fillRect(cx - 8, ty + 8, 16, baseY - ty - 8);
        c.fillStyle = P.text3; roundRect(c, cx - 64, ty, 128, 10, 3); c.fill();
        // test item
        c.fillStyle = P.s1; c.globalAlpha = 0.9; roundRect(c, cx - 36, ty - 46, 72, 46, 6); c.fill(); c.globalAlpha = 1;
        c.fillStyle = '#fff'; c.font = '600 12px system-ui, sans-serif'; c.textAlign = 'center'; c.fillText('ITEM', cx, ty - 19);
        // readout
        c.fillStyle = P.text; c.font = '600 12px system-ui, sans-serif'; c.textAlign = 'center';
        c.fillText(`${d >= 0 ? '+' : ''}${d.toFixed(2)} mm`, cx, 16);
        c.fillStyle = P.text3; c.font = '11px system-ui, sans-serif'; c.fillText('motion scaled to ±3σ', cx, 30);
      }
    },
  };
  function roundRect(c, x, y, w, h, r) { c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); }

  // ---------------------------------------------------------------------------
  // Glossary and learn tabs
  // ---------------------------------------------------------------------------
  const TERMS = {
    asd: ['ASD / PSD', 'Acceleration spectral density: the mean-square acceleration per hertz, in g²/Hz. It says how the vibration energy is spread over frequency.'],
    grms: ['Grms', 'Overall root-mean-square acceleration: the square root of the area under the ASD curve. One number for the severity of a random test.'],
    db: ['dB/octave', 'Slope between two breakpoints. +3 dB/oct doubles the ASD for each doubling of frequency; −6 dB/oct quarters it.'],
    sigma: ['3σ', 'For Gaussian random vibration, 99.7 % of instantaneous values stay within ±3 × rms. Stroke and force checks use this.'],
    sor: ['Sine-on-random', 'Discrete sine tones on top of a random background, e.g. rotor-blade tones in a helicopter.'],
    lcep: ['LCEP', 'Life Cycle Environmental Profile: every phase from factory to disposal with its platform, duration and environment. The basis of tailoring.'],
    tailor: ['Tailoring', 'Adapting test methods, levels and durations to the real life cycle instead of applying fixed numbers. The core idea of MIL-STD-810.'],
    srs: ['SRS', 'Shock response spectrum: the peak response of a set of single-degree-of-freedom oscillators (usually Q = 10) to a shock, plotted against their natural frequency.'],
    te: ['Te and TE', 'Effective durations used with an SRS. Te is the overall length of the shock; TE is the shorter interval that holds the highest concentration of energy.'],
    saw: ['Terminal-peak sawtooth', 'A classical shock pulse that ramps up to its peak and drops quickly to zero. Used when an SRS cannot be reproduced.'],
    comp: ['Time compression', 'Shortening a test by raising its level so the fatigue damage stays equal, using an S–N exponent m (7.5 random, 6 sine).'],
    mit: ['Minimum integrity', 'A generic baseline test for when the life cycle is unknown. It shows a minimum ruggedness, not suitability for a specific platform.'],
  };

  // Method 514.8, Table 514.8-I (names shortened). Annex in the last field.
  const CATS = [
    [1, 'Manufacturing and maintenance processes', 'other', 'Annex B'], [2, 'Shipping and handling', 'other', 'Annex B'], [3, 'Environmental stress screening (ESS)', 'other', 'Annex B'],
    [4, 'Truck / trailer — secured cargo', 'in', 'Annex C · highway truck and composite wheeled vehicle'], [5, 'Truck / trailer — loose cargo', 'in', 'Annex C · Procedure II'],
    [6, 'Truck / trailer — large assembly transport', 'other', 'Annex C · Procedure III'], [7, 'Jet aircraft cargo', 'in', 'Annex C'], [8, 'Propeller aircraft cargo', 'plan', 'Annex C'],
    [9, 'Helicopter cargo', 'plan', 'Annex C'], [10, 'Marine vehicles (cargo)', 'other', 'Annex C · Navy ships: Method 528.1'], [11, 'Train (rail cargo)', 'plan', 'Annex C'],
    [12, 'Jet aircraft — installed materiel', 'plan', 'Annex D'], [13, 'Propeller aircraft — installed materiel', 'plan', 'Annex D'], [14, 'Helicopter — installed materiel', 'in', 'Annex D'],
    [15, 'Jet aircraft stores — assembled', 'other', 'Annex D · Procedure IV'], [16, 'Jet aircraft stores — materiel installed in store', 'other', 'Annex D'], [17, 'Propeller aircraft stores', 'other', 'Annex D'],
    [18, 'Helicopter stores', 'other', 'Annex D'], [19, 'Tactical missiles (free flight)', 'other', 'Annex D · Procedure IV'], [20, 'Ground vehicles — installed materiel', 'other', 'Annex D · wheeled, tracked, trailers'],
    [21, 'Marine vehicles — installed materiel', 'other', 'Annex D'], [22, 'Turbine engines — installed materiel', 'other', 'Annex D'], [23, 'Personnel — materiel carried by people', 'other', 'Annex D'],
    [24, 'Minimum integrity', 'in', 'Annex E · life cycle not defined'], [25, 'Cantilevered external items (antennas, masts, airfoils)', 'other', 'Annex E'],
  ];
  const STATUS = { in: ['In this tool', 'ok'], plan: ['Planned', 'plan'], other: ['Use the standard', 'muted'] };

  const FLOW = [
    ['Describe the life cycle', 'List every transport, storage and operating phase with its platform and duration (the LCEP).'],
    ['Look for measured data', 'Data from the real vehicle, aircraft or ship always beats a default curve.'],
    ['No data? Start from the defaults', 'Pick the matching category in Method 514.8 / 516.8. That is what this tool does.'],
    ['Scale the duration', 'Distance, take-offs or flight hours set the test time; time compression shortens it at higher levels.'],
    ['Check the lab can run it', 'Shaker force, stroke and velocity, fixture resonances, control strategy.'],
    ['Write the test plan', 'Levels, durations, axes, tolerances and pass/fail criteria, agreed before testing.'],
  ];

  function learn(el, tab) {
    if (tab === 'map') {
      el.innerHTML = `<p class="card-note">Method 514.8 sorts vibration environments into categories. The defaults in this tool cover the ones marked green; the rest need measured data, formulas from the annexes or a related standard.</p>
        <div class="cat-grid">${CATS.map(([n, name, st, note]) => `<div class="cat ${STATUS[st][1]}"><span class="cat-n">${n}</span><span class="cat-t">${esc(name)}${note ? `<small>${esc(note)}</small>` : ''}</span><span class="cat-s">${STATUS[st][0]}</span></div>`).join('')}</div>`;
    } else if (tab === 'flow') {
      el.innerHTML = `<ol class="flow">${FLOW.map(([t, d], i) => `<li style="--i:${i}"><span class="flow-n">${i + 1}</span><div><b>${esc(t)}</b><p>${esc(d)}</p></div></li>`).join('')}</ol>`;
    } else {
      el.innerHTML = `<div class="terms">${Object.values(TERMS).map(([t, d]) => `<div class="term-card"><b>${esc(t)}</b><p>${esc(d)}</p></div>`).join('')}</div>`;
    }
  }

  function termTips(tip) {
    const show = (t) => {
      const k = t.dataset.term, d = TERMS[k];
      if (!d) return;
      tip.innerHTML = `<b>${esc(d[0])}</b>${esc(d[1])}`;
      tip.hidden = false;
      const r = t.getBoundingClientRect();
      const left = Math.min(Math.max(8, r.left + r.width / 2 - tip.offsetWidth / 2), innerWidth - tip.offsetWidth - 8);
      const top = r.top - tip.offsetHeight - 8 < 8 ? r.bottom + 8 : r.top - tip.offsetHeight - 8;
      tip.style.left = left + 'px'; tip.style.top = top + 'px';
    };
    const hide = () => (tip.hidden = true);
    document.addEventListener('pointerover', (e) => { const t = e.target.closest('.term'); t ? show(t) : hide(); });
    document.addEventListener('focusin', (e) => { const t = e.target.closest('.term'); t ? show(t) : hide(); });
    document.addEventListener('scroll', hide, { passive: true });
  }
  const term = (key, text) => `<abbr class="term" data-term="${key}" tabindex="0">${esc(text)}</abbr>`;

  // ---------------------------------------------------------------------------
  // Scroll reveal
  // ---------------------------------------------------------------------------
  function reveal(els) {
    if (reduced() || !('IntersectionObserver' in window)) return;
    const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } }), { rootMargin: '0px 0px -40px 0px' });
    els.forEach((el) => { if (el.getBoundingClientRect().top > innerHeight) { el.classList.add('reveal'); io.observe(el); } });
  }

  window.MILV = { journey, countUp, timeBudget, spark, sparkPulse, chartHover, Motion, learn, termTips, term, reveal, reduced };
})();
