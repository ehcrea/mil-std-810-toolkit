# MIL-STD-810 Vibration & Shock Selector

**Live:** https://tools.ehcrea.com/mil-std-810-toolkit/

A browser-based tool that turns a product's **life cycle** into a starting **MIL-STD-810H test plan**. Tick the phases the item will see (highway truck, military wheeled vehicle, loose cargo, jet cargo, helicopter, unknown environment, operational shock, crash hazard, transit drop, bench handling), enter distances, take-offs or flight hours, and it gives:

- A **test plan table**: every test with its Method 514.8 / 516.8 reference, level, axes and duration per axis and in total, plus the total shaker time
- A **profile viewer** with a log-log ASD chart (per axis or unknown-orientation envelope), breakpoint table with slopes, Grms, velocity and 3σ displacement, and **CSV export** for a vibration controller
- **Helicopter sine-on-random** (Category 14): tones f1…f4 from the rotor table or a custom rotor, amplitude laws for general, instrument panel, external stores and drive-system locations, and duration scaling from flight hours with the 0.5 h minimum and fatigue-equivalent level reduction
- A **shaker check**: force, stroke and velocity against your shaker's ratings
- **Shock and drop**: default SRS levels and terminal-peak sawtooth alternatives with ΔV, the transit drop height, count and orientations (logistic by mass and size, or a tactical / severe tactical scenario such as unpackaged man-carried equipment), and bench handling
- A **PSD calculator** for any breakpoint table (Grms, velocity, displacement, dB scaling) and a **test-time compression** calculator (Annex A, m = 7.5 random, m = 6 sine)

Version 1.1 adds a more visual, hands-on layer:

- An animated **life-cycle journey** (factory → handling → road → tactical → air → helicopter → service): click a stage to add or remove it, with one-click example life cycles
- A **time budget** bar showing each test's share of shaker time, and sparkline thumbnails of every profile in the test plan
- **Interactive charts**: curves draw in, hover or touch to read each axis's ASD, and an optional **energy-below-f** curve shows where the Grms comes from
- **See it move**: a Gaussian acceleration record synthesised from the viewed spectrum (random phases, FFT), with ±1σ / ±3σ bands and an animated shaker table, in slow motion or real time
- **Learn the essentials**: glossary cards with hover tips in the page, a map of all 25 Method 514.8 categories showing which this tool covers, and the life-cycle-to-test workflow
- Scroll-in reveals, all animation off when the system asks for reduced motion

Light and dark themes, printable to PDF, installable to a phone's home screen, and every input can be shared as a link.

> These are the standard's **default** levels for use when no measured data exist. MIL-STD-810 is a tailoring standard: measured platform data and the contract's tailoring take precedence. Confirm levels against the current revision before testing.

## Data

| Profile | MIL-STD-810H source | Printed rms |
|---|---|---|
| US highway truck (common carrier), V / T / L and envelope | Method 514.8 Annex C, Category 4, Figure 514.8C-2 / Table 514.8C-I; Table 514.8C-II | 1.08 / 0.21 / 0.76 g; 1.17 g |
| Composite wheeled vehicle, V / T / L and envelope | Annex C, Category 4, Figure 514.8C-6 / Table 514.8C-VII; Table 514.8C-VIII | 2.24 / 1.45 / 1.32 g; 2.24 g |
| Loose cargo | Annex C, Category 5 (Procedure II) | — |
| Jet aircraft cargo (general, C-5, KC-10, KC-135/E-3, C-17, T-43A) | Annex C, Category 7, Table 514.8C-IX | 4.02, 2.11, 2.38, 2.80, 4.43, 3.54 g |
| Helicopter sine-on-random | Annex D, Category 14, Figure 514.8D-4, Tables 514.8D-IIIa/IIIb | — |
| General minimum integrity | Annex E, Category 24, Figure 514.8E-1 | 7.7 g |
| Helicopter minimum integrity (swept sine) | Annex E, Figure 514.8E-2 | — |
| Shock: default SRS and effective durations | Method 516.8, Procedures I and V, Figure 516.8-2 / Table 516.8-III | — |
| Shock: terminal-peak sawtooth pulses | Procedure I, Table 516.8-IV; Procedure V, Table 516.8-XIII | — |
| Logistic transit drop | Procedure IV, Table 516.8-IX | — |
| Tactical transport drop (6 scenarios) | Procedure IV, Table 516.8-X | — |
| Severe tactical transport drop (6 scenarios) | Procedure IV, Table 516.8-XI | — |
| Standard drop orientations | Procedure IV, Table 516.8-XII | — |
| Bench handling | Procedure VI, paragraph 4.6.7 | — |

The 810H transport curves differ from 810G (the composite wheeled vehicle curve was replaced and the common carrier curves start at 5 Hz). The shock and drop values were checked against the 31 January 2019 text of Method 516.8. The two-wheeled trailer, propeller aircraft, jet operational, store and shipboard categories are not included yet.

## Method

Breakpoints are joined by straight lines on log-log axes and integrated exactly per segment, so Grms, velocity rms (÷(2πf)²) and displacement rms (÷(2πf)⁴) have no discretisation error. The tests check every transcribed curve against the rms value printed in the standard and reproduce the standard's own helicopter duration-scaling example (1.944 g → 1.432 g).

## Run it

Static site, no build step, no dependencies:

```bash
python3 -m http.server 8790
```

Then go to http://localhost:8790. It can be hosted on GitHub Pages as is.

## Tests

```bash
node tests/calc.test.js
```

## Project layout

| File | Purpose |
|---|---|
| `js/data.js` | MIL-STD-810H breakpoints, rotor table, amplitude laws, shock and drop tables |
| `js/calc.js` | PSD integration, helicopter spectrum, time compression, shaker check, shock helpers, cumulative energy, time-history synthesis |
| `js/visuals.js` | Journey, time budget, sparklines, chart hover, motion animation, glossary and learn tabs |
| `js/app.js` | Questionnaire, test plan, charts, CSV export, sharing and dialogs |
| `js/i18n.js`, `js/i18n/*.js` | Translation layer and the German, Dutch and Turkish texts (language pages only) |
| `css/style.css` | Styles (shared design with the other ehcrea calculators) |

## Languages

English is at the root; German, Dutch and Turkish are at `de/`, `nl/` and `tr/`. The app itself is written in English only. On a language page `js/i18n.js` translates every text as it reaches the page, using `js/i18n/<lang>.js`:

- `I18N_DICT`: the English text as key, with each number written as `#`; `{0}`, `{1}`, … put the numbers back in the translation.
- `I18N_PATTERNS`: texts built from other texts, such as `Loaded: {A}`; each part is looked up on its own.
- `I18N_WORDS`: words for references such as "Method 514.8, Annex C".

A text without an entry stays in English, so new texts need an entry in all three files. To list what is missing, set `window.I18N_MISSING = (key) => console.log(key)` before the scripts load.

`de/`, `nl/`, `tr/` and `sitemap.xml` are generated: after changing `index.html` or `tools/pages.config.js` (titles and descriptions), run `node tools/build-pages.js`, then `node tools/build-sw.js`. The tests fail if they are out of date.

## Install as an app and use it offline

The calculator is a Progressive Web App: after the first visit it works without an internet connection, in light and dark mode.

- **In the app:** the About page has an *Install app* button (and Chrome/Edge also show one in the toolbar); browsers without an install prompt get short instructions there instead.
- **Chrome or Edge (macOS, Windows, Linux):** click the install icon at the right of the address bar, or menu › *Cast, save and share* › *Install page as app*.
- **Safari on macOS (Sonoma or later):** *File* › *Add to Dock*.
- **iPhone / iPad:** Share › *Add to Home Screen*. **Android:** menu › *Install app*.

Updates install themselves: when you are online the newest version is always loaded, and the offline copy is refreshed in the background.

**Maintainers:** `sw.js` is generated. After changing, adding or removing any file of the site, run `node tools/build-sw.js` and commit `sw.js` (the cache version is a hash of all files, so this is what makes the update reach installed copies). The tests fail if it is out of date (`node tools/build-sw.js --check`).

## License

[MIT](LICENSE) © 2026 E. Tozlu · [ehcrea.com](https://ehcrea.com)
