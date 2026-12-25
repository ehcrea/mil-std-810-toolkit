/*
 * Run with: node tests/calc.test.js
 * Checks every transcribed profile against the overall rms printed in
 * MIL-STD-810H, the helicopter worked example in Annex D, and the
 * calculation helpers.
 */
'use strict';
require('../js/data.js');
require('../js/calc.js');
const D = globalThis.MIL_DATA, M = globalThis.MIL;

let pass = 0, fail = 0;
function ok(cond, msg) { if (cond) pass++; else { fail++; console.error('FAIL:', msg); } }
const near = (a, b, tol) => Math.abs(a - b) <= tol * Math.abs(b);

// 1. Every curve: increasing frequencies, positive PSD, rms within 1 % (or the
//    print rounding of ±0.005 g) of the printed value.
function checkCurve(name, c) {
  ok(c.pts.length >= 2, name + ' has breakpoints');
  for (let i = 1; i < c.pts.length; i++) ok(c.pts[i].f > c.pts[i - 1].f, `${name} frequency increases at ${c.pts[i].f} Hz`);
  ok(c.pts.every((p) => p.w > 0), name + ' PSD positive');
  const g = M.grms(c.pts);
  ok(near(g, c.rms, 0.01) || Math.abs(g - c.rms) <= 0.005, `${name}: computed ${g.toFixed(3)} g vs printed ${c.rms} g`);
}
for (const p of Object.values(D.PROFILES)) {
  if (p.axes) for (const [a, c] of Object.entries(p.axes)) checkCurve(`${p.id} ${a}`, c);
  if (p.envelope) checkCurve(`${p.id} envelope`, p.envelope);
  if (p.variants) for (const [a, c] of Object.entries(p.variants)) checkCurve(`${p.id} ${a}`, c);
  if (p.single) checkCurve(p.id, p.single);
}

// Envelope must cover every axis at every frequency.
for (const id of ['commonCarrier', 'cwv']) {
  const p = D.PROFILES[id];
  for (const [a, c] of Object.entries(p.axes)) {
    for (let f = 5; f <= 500; f *= 1.01) {
      ok(M.psdAt(p.envelope.pts, f) >= M.psdAt(c.pts, f) * 0.999, `${id} envelope covers ${a} at ${f.toFixed(1)} Hz`);
    }
  }
}

// 2. Helicopter: Annex D worked example. AH-64 blade-passage tone 19.44 Hz = 1.944 g;
//    50 flight hours -> 0.08 h, raised to the 0.5 h minimum -> 1.432 g.
const ah64 = D.HELI.aircraft.find((a) => a.id === 'ah64l');
let h = M.helicopter(D.HELI, { location: 'general', aircraft: ah64, sources: ['main'], flightHours: 2500 });
ok(near(h.tones[1].f, 19.44, 1e-6) && near(h.tones[1].A, 1.944, 1e-6), 'AH-64 f2 = 19.44 Hz at 1.944 g');
ok(h.hours === 4, 'full life = 4 h per axis');
h = M.helicopter(D.HELI, { location: 'general', aircraft: ah64, sources: ['main'], flightHours: 50 });
ok(h.hours === 0.5, '50 flight hours -> 0.5 h minimum');
ok(near(h.tones[1].A, 1.432, 0.001), `scaled f2 amplitude ${h.tones[1].A.toFixed(3)} g = 1.432 g`);
h = M.helicopter(D.HELI, { location: 'general', aircraft: ah64, sources: ['main'], flightHours: 1250 });
ok(h.hours === 2 && h.sineFactor === 1, '1250 flight hours -> 2 h, unscaled levels');
// Amplitude laws are continuous at the band edges. (The drive-system law steps
// from 5.0 g to 5.5 g at 50 Hz exactly as tabulated, so it is not checked.)
for (const [k, loc] of Object.entries(D.HELI.locations)) {
  if (k === 'drive') continue;
  for (const f of [25, 40, 50]) {
    ok(Math.abs(loc.amp(f - 1e-9) - loc.amp(f + 1e-9)) < 1e-6, `${k} amplitude continuous at ${f} Hz`);
  }
}
const drive = M.helicopter(D.HELI, { location: 'drive', aircraft: ah64, sources: ['main'], shaftHz: 100 });
ok(drive.tones.map((t) => t.f).join() === '100,200,300,400', 'drive tones 1S..4S');
ok(near(drive.tones[0].A, 6.0, 1e-9), 'drive amplitude at 100 Hz = 5 + 0.01·100 = 6 g');

// 3. Helicopter MIT crossovers: 5.1 mm DA at 14 Hz ≈ 2 g, 0.91 mm DA at 33 Hz ≈ 2 g and at 52.1 Hz ≈ 5 g.
const [s1, , s3] = D.HELI_MIT.segments;
ok(near(M.heliMitAmp(s1, 14), 2, 0.02), 'helicopter MIT: 5.1 mm DA at 14 Hz = 2 g');
ok(near(M.heliMitAmp(s3, 33), 2, 0.03), 'helicopter MIT: 0.91 mm DA at 33 Hz = 2 g');
ok(near(M.heliMitAmp(s3, 52.1), 5, 0.03), 'helicopter MIT: 0.91 mm DA at 52.1 Hz = 5 g');

// 4. PSD statistics against closed-form results for a flat spectrum.
const flat = [{ f: 10, w: 0.01 }, { f: 100, w: 0.01 }];
const st = M.psdStats(flat);
ok(near(st.grms, Math.sqrt(0.9), 1e-9), 'flat PSD Grms');
const vExact = Math.sqrt(0.01 / (4 * Math.PI ** 2) * (1 / 10 - 1 / 100)) * M.G0;
ok(near(st.vrms, vExact, 1e-9), 'flat PSD velocity rms');
const dExact = Math.sqrt(0.01 / (16 * Math.PI ** 4) * (1 / (3 * 1000) - 1 / (3 * 1e6))) * M.G0;
ok(near(st.drms, dExact, 1e-9), 'flat PSD displacement rms');
ok(near(M.slopeDb({ f: 1000, w: 0.04 }, { f: 2000, w: 0.01 }), -6.02, 0.001), '−6 dB/oct slope');

// 5. Time compression: random and sine, and the inverse.
const c = M.compress({ t1: 4, t2: 1, m: 7.5, type: 'random' });
ok(near(c.levelRatio, Math.pow(4, 2 / 7.5), 1e-12), 'random compression ratio');
ok(near(M.timeForLevel({ t1: 4, ratio: c.levelRatio, m: 7.5, type: 'random' }), 1, 1e-9), 'random inverse');
const cs = M.compress({ t1: 0.08, t2: 0.5, m: 6, type: 'sine' });
ok(near(1.944 * cs.levelRatio, 1.432, 0.001), 'sine compression reproduces Annex D example');

// 6. Shock helpers.
ok(near(M.pulse({ shape: 'sawtooth', g: 20, ms: 11 }).dv, 0.5 * 20 * M.G0 * 0.011, 1e-12), 'sawtooth ΔV');
const td = (kg, cm) => M.transitDrop(D.SHOCK, kg, cm).cm;
ok(td(10, 50) === 122 && td(10, 100) === 76 && td(60, 50) === 76 && td(60, 100) === 61 && td(200, 50) === 61 && td(800, 200) === 46, 'transit drop heights');
// Table 516.8-IX: number of drops, inclusive mass limits.
const drops = (kg, cm) => Number(/— (\d+) drops/.exec(M.transitDrop(D.SHOCK, kg, cm).desc)[1]);
ok(drops(10, 50) === 26 && drops(10, 100) === 26 && drops(60, 50) === 8 && drops(200, 50) === 8 && drops(200, 200) === 8 && drops(800, 50) === 5, 'transit drop counts');
ok(td(45.4, 50) === 76 && td(90.8, 50) === 76 && td(454, 200) === 61 && td(454.1, 200) === 46, 'transit drop mass limits');
ok(D.SHOCK.drop.every((r) => r.drops === Number(/— (\d+) drops/.exec(r.desc)[1])), 'transit drop counts match the text');
// Tables 516.8-X and XI: id, height (m, ft), velocity (m/s, ft/s), drops ("3+" = minimum of 3), configuration, surface.
const TABLES = {
  X: ['ship 1.5 5 5.4 17.7 3+ P steel', 'manCarried 1.5 5 5.4 17.7 5 U steel', 'packaged 2.1 7 6.4 21 5 P steel', 'heliSlung 2.1 7 6.4 21 1 P steel', 'paraLow 3.8 12.6 8.7 28.5 1 P concrete', 'paraHigh 38.1 125 27.3 90 1 P concrete'],
  XI: ['sevHeli 2.1 7 6.4 21 5 U steel', 'sevLand 3.05 10 7.7 25.3 5 U steel', 'sevAircraft 3.05 10 7.7 25.3 5 U steel', 'sevCrane 12.2 40 15.5 50.9 5 P steel', 'sevShip 12.2 40 15.5 50.9 3+ P steel', 'sevCarrier 25 82 22.1 72.5 5 P steel'],
};
const ORIENT = { 1: 'Flat bottom', 3: 'Flat bottom and two faces', 5: 'Flat bottom, two faces and two edges' };
ok(D.SHOCK.dropTables.map((t) => t.id).join() === 'X,XI', 'tactical drop tables present');
for (const t of D.SHOCK.dropTables) {
  const got = t.rows.map((r) => `${r.id} ${r.m} ${r.ft} ${r.v} ${r.fps} ${r.drops}${r.min ? '+' : ''} ${r.config[0]} ${r.surface}`);
  ok(got.join('|') === TABLES[t.id].join('|'), `Table 516.8-${t.id} rows`);
  for (const r of t.rows) {
    // The printed velocity is the free-fall velocity from the printed height.
    ok(near(r.v, Math.sqrt(2 * M.G0 * r.m), 0.01), `${r.id}: impact velocity matches the height`);
    ok(near(r.m, r.ft * 0.3048, 0.02), `${r.id}: metres match feet`);
    ok(near(r.v, r.fps * 0.3048, 0.01), `${r.id}: m/s match ft/s`);
    ok(r.orient === ORIENT[r.drops] && D.SHOCK.dropOrientations.filter((o) => o.n <= r.drops).length === r.drops, `${r.id}: one orientation per drop`);
    ok(r.notes.every((n) => t.notes[n]), `${r.id}: notes exist`);
    ok(r.notes.some((n) => /no more than 2 drops per item/.test(t.notes[n])), `${r.id}: at most 2 drops per item`);
    ok(M.dropTest(D.SHOCK, r.id, 3, 40).row === r, `${r.id}: selected by id`);
  }
}
const ids = D.SHOCK.dropTables.flatMap((t) => t.rows.map((r) => r.id));
ok(new Set(ids).size === ids.length && !ids.includes('logistic'), 'drop scenario ids are unique');
const man = M.dropTest(D.SHOCK, 'manCarried', 3, 40);
ok(man.height === '1.5 m (5 ft)' && man.count === '5 drops' && man.items === 3 && man.row.config === 'Unpackaged' && man.ref === 'Table 516.8-X', 'man-carried drop: 1.5 m, 5 drops, 3 items');
ok(M.dropTest(D.SHOCK, 'ship', 3, 40).count === 'min. 3 drops' && M.dropTest(D.SHOCK, 'ship', 3, 40).items === 2 && M.dropTest(D.SHOCK, 'heliSlung', 3, 40).count === '1 drop', 'minimum and single drop labels');
const plate = (id, kg) => M.dropTest(D.SHOCK, id, kg, 40).plateCm;
ok(plate('ship', 453.9) === 2.5 && plate('ship', 454) === 7.6 && plate('paraLow', 10) === null && plate('sevCrane', 10) === null, 'steel plate thickness (Table 516.8-X note 8)');
for (const sc of ['logistic', undefined, 'nonsense']) {
  const l = M.dropTest(D.SHOCK, sc, 10, 50);
  ok(l.id === 'logistic' && l.height === '122 cm (48 in)' && l.count === '26 drops' && l.ref === 'Table 516.8-IX', `drop scenario ${sc} -> logistic`);
}
ok(M.dropTest(D.SHOCK, 'logistic', 60, 50).orient === 'Corners', 'logistic 45–91 kg: corner drops');
// The laptop / handheld example uses the unpackaged man-carried scenario.
const appSrc = require('fs').readFileSync(require('path').join(__dirname, '..', 'js', 'app.js'), 'utf8');
ok(/name: 'Rugged laptop \/ handheld'.*dropSc: 'manCarried'/.test(appSrc), 'laptop example: man-carried drop');
// Table 516.8-III: Te = 2.5 / fmin, TE = 2 / Fco.
for (const r of D.SHOCK.srs) ok(r.te === 2500 / D.SHOCK.fmin && r.tE === Math.round(2000 / r.fx), `${r.id}: effective durations`);
// Tables 516.8-III, IV and XIII agree on the peak of each test.
const lv = D.SHOCK.srs.map((r) => { const s = D.SHOCK.sawtooth.find((x) => x.id === r.id); return `${r.peak}/${r.fx} ${s.g}/${s.ms}`; }).join(', ');
ok(lv === '20/45 20/11, 40/45 40/11, 40/45 40/11, 75/80 75/6', 'default shock levels');
ok(D.SHOCK.shocks.func.max === 18 && D.SHOCK.shocks.crash.max === 12, 'shock counts');

// 7. Durations scale with distance and events.
ok(M.profileMinutes(D.PROFILES.commonCarrier, 3218) === 120, 'truck 3218 km -> 120 min/axis');
ok(M.profileMinutes(D.PROFILES.cwv, 804) === 40, 'CWV 804 km -> 40 min/axis');
ok(M.profileMinutes(D.PROFILES.jetCargo, 10) === 10, 'jet 10 take-offs -> 10 min/axis');
ok(M.profileMinutes(D.PROFILES.mitGeneral, 999) === 60, 'MIT fixed 60 min/axis');

// 8. Cumulative Grms ends at the overall Grms and never decreases.
for (const [name, pts] of [['truck V', D.PROFILES.commonCarrier.axes.V.pts], ['CWV T', D.PROFILES.cwv.axes.T.pts], ['MIT', D.PROFILES.mitGeneral.single.pts]]) {
  const cu = M.cumulative(pts);
  ok(near(cu[cu.length - 1].g, M.grms(pts), 1e-9), `${name}: cumulative ends at Grms`);
  ok(cu.every((p, i) => !i || p.g >= cu[i - 1].g - 1e-12), `${name}: cumulative is monotonic`);
}

// 9. Synthesised time history: rms matches the PSD, record is real and Gaussian-like.
for (const [name, pts] of [['truck V', D.PROFILES.commonCarrier.axes.V.pts], ['MIT', D.PROFILES.mitGeneral.single.pts]]) {
  const s = M.synth(pts);
  ok(near(s.rms, M.grms(pts), 0.03), `${name}: synthesised rms ${s.rms.toFixed(3)} vs Grms ${M.grms(pts).toFixed(3)}`);
  ok(s.crest > 2.5 && s.crest < 5.5, `${name}: crest factor ${s.crest.toFixed(2)} is Gaussian-like`);
  ok(s.acc.every(Number.isFinite) && s.disp.every(Number.isFinite), `${name}: finite samples`);
}
// A single 10 Hz, 1 g tone gives 1/√2 g rms and 2.48 mm peak displacement.
const tone = M.synth([], { tones: [{ f: 10, A: 1 }], fs: 1024, n: 1024 });
ok(near(tone.rms, Math.SQRT1_2, 1e-6), 'tone rms = A/√2');
ok(near(Math.max(...tone.disp), 1000 * M.G0 / Math.pow(2 * Math.PI * 10, 2), 1e-3), 'tone displacement amplitude');

// 10. Language pages: up to date, and the same texts and numbers in every language.
{
  const fs = require('fs'), path = require('path'), root = path.join(__dirname, '..');
  const run = require('child_process').spawnSync(process.execPath, [path.join(root, 'tools/build-pages.js'), '--check']);
  ok(run.status === 0, 'language pages are up to date (node tools/build-pages.js)');
  const dict = {};
  for (const l of ['de', 'nl', 'tr']) {
    const w = {};
    new Function('window', fs.readFileSync(path.join(root, 'js/i18n', l + '.js'), 'utf8'))(w);
    dict[l] = w.I18N_DICT;
    const bad = [...Object.entries(w.I18N_DICT), ...w.I18N_PATTERNS].filter(([k, t]) => [...t.matchAll(/\{(\d+)\}/g)].some((m) => +m[1] >= k.split('#').length - 1));
    ok(!bad.length, `${l}: every number in a translation exists in the English text ${bad.length ? bad[0][0] : ''}`);
  }
  const keys = (l) => Object.keys(dict[l]).sort().join('\n');
  ok(keys('de') === keys('nl') && keys('de') === keys('tr'), 'the three languages have the same texts');
}

console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
