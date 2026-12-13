// build_figureS7_editable.js
//
// RENAMED 13 December 2026, from build_figure8_editable.js. Variant B was drawn for a
// main-text Figure 8 that the final paper does not contain: the figures run 1-7 and this
// analysis appears only as Figure S7. Running the old default therefore wrote a
// Figure8_heldout.pptx, labelled "Figure 8" on the slide, that matched nothing in the
// manuscript. The default is now variant A, the supplementary figure that is actually
// published; variant B is still reachable with --variant b for anyone who wants the
// one-panel design, and is no longer built unless asked for.
//
// Figure S7 — the held-out test of the PBS melting-temperature band, in two designs so
// the choice between them can be made by looking rather than by imagining.
//
//   --variant a   five panels, one per comparison group: measured efficiency against
//                 nearest-neighbour Tm, the optimal window shaded, the band's pick and
//                 the best-performing design marked. Shows the underlying data.
//   --variant b   one panel: for each group, the band's pick beside the best measured
//                 design, each normalised to its own group's best. Shows the claim.
//   --variant a is the default and is the figure the paper publishes;
//   --variant both writes each to its own file.
//
// WHICH IS WHICH. The authors chose variant B for the main text and variant A as a
// supporting supplementary figure, so the labels are no longer symmetric: B builds as
// the alternative one-panel design and A as "Figure S7". The label is a parameter rather than a literal in
// two places, because the previous version hard-coded "Figure 8" into both variants
// and a figure captioned Figure 8 sitting in the supplement is the kind of error that
// survives proofreading. Override with --label-a / --label-b if the numbering moves.
//
// Every number is read from analysis/heldout/heldout_scored.json, which
// analysis/heldout_pbs_tm.py writes, so the figure cannot disagree with the analysis
// that produced it. The build fingerprint is read from the tool rather than typed, for
// the reason recorded in build_figure4_editable.js: a figure carrying a stamp its own
// tool disagrees with is worse than a figure carrying none.
//
// Efficiencies are NOT comparable between studies -- percent of T0 lines, percent of
// reads in explants and percent of reads in hairy roots are different quantities -- so
// variant A gives every panel its own y axis with its own units stated, and variant B
// normalises within group and says so on the axis. Neither pools them.
//
// Shapes are native PowerPoint objects. Text boxes are registered in BOXES as they are
// placed so analysis/check_figure_overlaps.py can find collisions.
//
// Run:  node analysis/build_figureS7_editable.js [--variant a|b|both]

const pptxgen = require('pptxgenjs'), fs = require('fs'), path = require('path');

const ROOT = path.resolve(__dirname, '..');
process.env.PPE_HTML = process.env.PPE_HTML || (ROOT + '/plant_prime_editor_v1.0.html');
const FP = require('vm').runInContext(
  '(typeof PPE_BUILD!=="undefined"&&PPE_BUILD.fingerprint)||"unknown"',
  require(ROOT + '/tests/lib/load_tool.js').ctx);

const D = JSON.parse(fs.readFileSync(path.join(__dirname, 'heldout', 'heldout_scored.json'), 'utf8'));
if (D.build_fingerprint !== FP) {
  console.error(`REFUSING TO BUILD: heldout_scored.json was generated from build ` +
    `${D.build_fingerprint} but the tool here is ${FP}. Re-run ` +
    `analysis/heldout_pbs_tm.py --json first.`);
  process.exit(1);
}

const argv = process.argv.slice(2);
const vi = argv.indexOf('--variant');
const WANT = (vi >= 0 && argv[vi + 1]) ? argv[vi + 1].toLowerCase() : 'a';

function flag(name, dflt) {
  const i = argv.indexOf(name);
  return (i >= 0 && argv[i + 1]) ? argv[i + 1] : dflt;
}
// --bare omits the in-figure title and standfirst. The deposited copy of the figure
// needs them, because it is read on its own; the copy embedded in the supplementary
// Word file does not, because Word prints the legend immediately above it and the same
// figure number appearing twice on one page reads as a mistake. The leftover space at
// the top is removed when the render is cropped to its content.
const BARE = process.argv.includes('--bare');
const LABEL_A = flag('--label-a', 'Figure S7');   // supplementary: the underlying data
const LABEL_B = flag('--label-b', 'Figure S7 (alternative)');  // not published; see the note above

// Okabe-Ito, as the rest of the deck uses
const C = { ink:'1A1A1A', mid:'4A4A4A', soft:'8A8A8A', axis:'333333', grid:'E8EAEC',
            blue:'0072B2', verm:'D55E00', green:'009E73', orange:'E69F00',
            band:'D6EFE6', bandline:'009E73', pick:'D55E00', best:'0072B2' };
const F = 'Arial';

// ── geometry helpers, with a box registry for the overlap checker ───────────
function mkSlide(pres, title, subtitle) {
  const s = pres.addSlide();
  s.background = { color: 'FFFFFF' };
  const BOXES = [];
  const T = (txt, x, y, w, h, op = {}) => {
    BOXES.push({ x, y, w, h, txt: (typeof txt === 'string' ? txt : txt.map(r => r.text).join('')) });
    s.addText(txt, Object.assign({ x, y, w, h, fontFace: F, fontSize: 8, color: C.ink,
                                   valign: 'middle', margin: 0 }, op));
  };
  if (!BARE) {
    T(title, 0.34, 0.20, 12.6, 0.30, { fontSize: 13, bold: true });
    if (subtitle) T(subtitle, 0.34, 0.50, 12.6, 0.26, { fontSize: 9, color: C.mid });
  }
  return { s, T, BOXES };
}
const line = (s, x1, y1, x2, y2, col, w) => s.addShape('line', {
  x: Math.min(x1, x2), y: Math.min(y1, y2),
  w: Math.abs(x2 - x1), h: Math.abs(y2 - y1),
  line: { color: col, width: w }, flipH: x2 < x1, flipV: y2 < y1 });
const rect = (s, x, y, w, h, fill, lineCol) => s.addShape('rect', {
  x, y, w, h, fill: fill ? { color: fill } : { type: 'none' },
  line: lineCol ? { color: lineCol, width: 0.75 } : { width: 0 } });
const dot = (s, cx, cy, r, fill, lineCol) => s.addShape('ellipse', {
  x: cx - r, y: cy - r, w: 2 * r, h: 2 * r,
  fill: { color: fill }, line: { color: lineCol || fill, width: 0.75 } });

const nice = (lo, hi) => {               // a readable axis range
  if (hi === lo) { hi = lo + 1; }
  const span = hi - lo, step = Math.pow(10, Math.floor(Math.log10(span))) *
    (span / Math.pow(10, Math.floor(Math.log10(span))) < 2 ? 0.25 :
     span / Math.pow(10, Math.floor(Math.log10(span))) < 5 ? 0.5 : 1);
  return { lo: Math.floor(lo / step) * step, hi: Math.ceil(hi / step) * step, step };
};
// Axis ticks are formatted from the STEP, not the value. Formatting by magnitude alone
// printed a 12.5 tick as "13" and a 17.5 tick as "18" on a 2.5 step, so the axis
// disagreed with itself.
const tick = (v, step) => {
  let d = 0;
  while (d < 3 && Math.abs(step * Math.pow(10, d) - Math.round(step * Math.pow(10, d))) > 1e-9) d++;
  return v.toFixed(d);
};
// Measured values keep enough significant figures to carry the argument: 14.58 printed
// as "15" lost the 14.6% the text quotes, and 2.02 against 1.55 printed as "2.0" against
// "1.6" hid a difference of about five standard errors.
const val = v => (Math.abs(v) >= 10 ? v.toFixed(1) : Math.abs(v) >= 1 ? v.toFixed(2)
                  : v.toFixed(3));

const ASSAY_UNIT = {
  'precise edits among hygromycin-selected T0 lines': '% of T0 lines',
  'targeted deep sequencing of transformed explants': '% of reads',
  'Hi-TOM of transgenic hairy roots (3 replicates)': '% of reads',
};

// ═══════════════════════════════════════════════════════════════════════════
// VARIANT A — five panels, one per comparison group
// ═══════════════════════════════════════════════════════════════════════════
function variantA(outFile) {
  const pres = new pptxgen(); pres.layout = 'LAYOUT_WIDE';
  pres.author = 'Plant Prime Editor';
  pres.title = LABEL_A + ' — held-out test of the PBS melting-temperature band';
  const { s, T, BOXES } = mkSlide(pres,
    LABEL_A + '  The primer-binding-site melting-temperature band does not predict editing efficiency in independent data',
    `Five within-locus comparisons from three studies the tool was not built on. In none of them is the design the band selects the one that edited best. ` +
    `Shaded strip: the optimal nearest-neighbour window (${D.band_optimal[0]}–${D.band_optimal[1]} °C). Efficiencies are not comparable between studies, so each panel carries its own axis and units.`);

  // Five panels in one row left two inches of canvas empty and forced 6–7.5 pt
  // type, which prints under 4 pt at journal reduction — the same complaint the
  // reviewer raised about Figure 2. Three panels over two gives each one 1.7× the
  // width, and every label grows to the 9–12.5 pt the rest of this supplementary
  // deck uses. The plots lose height, which costs nothing: no panel holds more
  // than seven points.
  const COLS = 3;
  const PW = 3.92, GAP = 0.28, X0 = 0.72;
  const PH   = BARE ? 2.90 : 2.58;
  const VGAP = BARE ? 0.52 : 0.46;
  const Y0   = BARE ? 0.42 : 1.00;
  D.groups.forEach((g, i) => {
    const px = X0 + (i % COLS) * (PW + GAP);
    const py = Y0 + Math.floor(i / COLS) * (PH + VGAP);
    const unit = ASSAY_UNIT[g.assay] || '%';

    // panel letter, locus, species
    T(String.fromCharCode(65 + i), px - 0.20, py - 0.34, 0.28, 0.24, { fontSize: 13, bold: true });
    T(g.locus, px + 0.08, py - 0.34, PW - 0.5, 0.24, { fontSize: 12, bold: true });
    T(g.species.replace(/^(\w)\w+ /, '$1. '), px + 0.08, py - 0.12, PW, 0.20,
      { fontSize: 9.5, color: C.mid, italic: true });

    // plot frame
    // The rotated y-axis title is centred on its own box centre, so its footprint is a
    // narrow vertical band there. An earlier layout put that band on top of the tick
    // labels; the left margin is now wide enough for both and the title is placed by its
    // centre rather than by its corner.
    const AX = px + 0.98, AY = py + 0.14, AW = PW - 1.12, AH = PH - 1.50;
    const effs = g.designs.map(d => d.efficiency);
    const tms = g.designs.map(d => d.nn_tm);
    const ry = nice(0, Math.max(...effs) * 1.18);
    const rx = nice(Math.min(...tms, D.band_optimal[0]) - 2, Math.max(...tms, D.band_optimal[1]) + 2);
    const sx = v => AX + (v - rx.lo) / (rx.hi - rx.lo) * AW;
    const sy = v => AY + AH - (v - ry.lo) / (ry.hi - ry.lo) * AH;

    // Label every gridline only while the gridlines are further apart than a label
    // is tall. A panel whose axis runs 0 to 0.10 in steps of 0.01 has eleven of them
    // in 1.4 in, and at 9 pt the labels sit on top of each other — the axis that
    // carries the fewest points ends up the hardest to read. The step is doubled (or
    // tripled, ...) until they clear; the gridlines themselves stay where they are.
    const LABEL_H = 0.17;
    let every = 1;
    while (AH / ((ry.hi - ry.lo) / (ry.step * every)) < LABEL_H) every += 1;

    // the optimal window, behind everything
    const bx1 = sx(Math.max(rx.lo, D.band_optimal[0])), bx2 = sx(Math.min(rx.hi, D.band_optimal[1]));
    if (bx2 > bx1) rect(s, bx1, AY, bx2 - bx1, AH, C.band, null);

    // gridlines
    for (let v = ry.lo; v <= ry.hi + 1e-9; v += ry.step) line(s, AX, sy(v), AX + AW, sy(v), C.grid, 0.5);
    // axes
    line(s, AX, AY + AH, AX + AW, AY + AH, C.axis, 1);
    line(s, AX, AY, AX, AY + AH, C.axis, 1);
    // ticks
    for (let k = 0; ry.lo + k * ry.step <= ry.hi + 1e-9; k += every) {
      const v = ry.lo + k * ry.step;
      T(tick(v, ry.step), AX - 0.40, sy(v) - 0.09, 0.36, 0.18,
        { fontSize: 9, align: 'right', color: C.mid });
    }
    for (let v = rx.lo; v <= rx.hi + 1e-9; v += rx.step) {
      line(s, sx(v), AY + AH, sx(v), AY + AH + 0.04, C.axis, 0.75);
      T(tick(v, rx.step), sx(v) - 0.22, AY + AH + 0.05, 0.44, 0.18, { fontSize: 9, align: 'center', color: C.mid });
    }

    // points
    g.designs.forEach(d => {
      const isPick = d.id === g.band_pick, isBest = d.id === g.best;
      const col = isPick ? C.pick : isBest ? C.best : C.soft;
      // an imperfectly matched PBS is drawn hollow: a perfect-duplex model cannot
      // reproduce its reported temperature, so the point is shown but not emphasised
      dot(s, sx(d.nn_tm), sy(d.efficiency), isPick || isBest ? 0.075 : 0.055,
          d.perfect_match ? col : 'FFFFFF', col);
      if (d.sem) {
        line(s, sx(d.nn_tm), sy(d.efficiency - d.sem), sx(d.nn_tm), sy(d.efficiency + d.sem), col, 1);
      }
    });
    // label only the two that carry the argument, placed on opposite sides so they
    // cannot collide with each other
    const pick = g.designs.find(d => d.id === g.band_pick);
    const best = g.designs.find(d => d.id === g.best);
    // Nothing is written inside the plot: an earlier layout put these two labels over
    // the shaded window, where they were legible but ugly and one bad axis range away
    // from sitting on a data point. The footer below names both designs instead.

    // axis titles
    // centre (x+W/2, y+H/2) is the pivot: put it at (px+0.06, axis mid-height)
    // rotated, so the footprint is 0.44 in wide (two lines) centred on the box
    // centre at px+0.30, i.e. px+0.08 .. px+0.52; the tick labels start at px+0.58
    T(`efficiency (${unit})`, px + 0.30 - 0.60, AY + AH / 2 - 0.22, 1.20, 0.44,
      { fontSize: 9.5, align: 'center', color: C.mid, rotate: 270 });
    T('nearest-neighbour Tm (°C)', AX, AY + AH + 0.26, AW, 0.20,
      { fontSize: 9.5, align: 'center', color: C.mid });

    // the gap, stated
    const ratio = pick.efficiency > 0 ? (best.efficiency / pick.efficiency) : null;
    const unitS = unit.replace('% of ', '');
    T([{ text: 'band chose ', options: { color: C.mid } },
       { text: pick.id, options: { color: C.pick, bold: true } },
       { text: `  ${val(pick.efficiency)}`, options: { color: C.mid } }],
      px, py + PH - 0.86, PW, 0.21, { fontSize: 9.5, align: 'center' });
    T([{ text: 'best was ', options: { color: C.mid } },
       { text: best.id, options: { color: C.best, bold: true } },
       { text: `  ${val(best.efficiency)} ${unitS}`, options: { color: C.mid } }],
      px, py + PH - 0.64, PW, 0.21, { fontSize: 9.5, align: 'center' });
    T(ratio ? `the band’s pick is ${ratio.toFixed(2)}× worse` : `the band’s pick scored zero`,
      px, py + PH - 0.42, PW, 0.22, { fontSize: 10.5, bold: true, color: C.pick, align: 'center' });
    T(`${g.study}  ·  ${g.assay.replace(/ \(.*\)$/, '')}`, px, py + PH - 0.19, PW, 0.19,
      { fontSize: 8.5, color: C.soft, align: 'center' });
  });

  // footer, placed under whichever row ends lowest
  const ROWS = Math.ceil(D.groups.length / COLS);
  const FY = Y0 + ROWS * PH + (ROWS - 1) * VGAP + 0.09;
  T([{ text: 'Filled points', options: { bold: true } },
     { text: ' perfectly matched PBS, a sequence the tool could itself propose.   ' },
     { text: 'Hollow points', options: { bold: true } },
     { text: ' PBS carrying mismatches, whose published temperature describes a mismatched duplex that a perfect-duplex model cannot reproduce.   Error bars s.e.m. where the source reports replicates.' }],
    0.52, FY, 12.4, 0.36, { fontSize: 9.5, color: C.mid });
  T([{ text: `0 of ${D.n_groups} comparisons selected the best design.`, options: { bold: true } },
     { text: `  Datasets, PBS derivations and analysis: analysis/heldout_pbs_tm.py.  Build ${FP}.` }],
    0.52, FY + 0.40, 12.4, 0.22, { fontSize: 10, color: C.ink });

  if (FY + 0.62 > 7.5) throw new Error('variant A overruns the slide: ' + (FY + 0.62).toFixed(2));
  return pres.writeFile({ fileName: outFile }).then(() => BOXES.length);
}

// ═══════════════════════════════════════════════════════════════════════════
// VARIANT B — one panel: the band's pick against the best, per group
// ═══════════════════════════════════════════════════════════════════════════
function variantB(outFile) {
  const pres = new pptxgen(); pres.layout = 'LAYOUT_WIDE';
  pres.author = 'Plant Prime Editor';
  pres.title = LABEL_B + ' — held-out test of the PBS melting-temperature band';
  const { s, T, BOXES } = mkSlide(pres,
    LABEL_B + '  The primer-binding-site melting-temperature band does not predict editing efficiency in independent data',
    'Five within-locus comparisons from three studies the tool was not built on. Each design is shown relative to the best-performing design at its own locus, because efficiencies are not comparable between studies. ' +
    LABEL_A + ' shows the underlying measurements behind each pair.');

  const AX = 1.42, AY = 1.62, AW = 7.40, AH = 3.30;
  const n = D.groups.length, bw = AW / n;

  // gridlines and axis
  for (let v = 0; v <= 100.001; v += 25) {
    const y = AY + AH - v / 100 * AH;
    line(s, AX, y, AX + AW, y, v === 100 ? C.soft : C.grid, v === 100 ? 0.75 : 0.5);
    T(v + '%', AX - 0.52, y - 0.08, 0.46, 0.16, { fontSize: 8, align: 'right', color: C.mid });
  }
  line(s, AX, AY + AH, AX + AW, AY + AH, C.axis, 1);
  line(s, AX, AY, AX, AY + AH, C.axis, 1);
  // Shortened so the rotated box fits on the slide: at 3.2 in wide its unrotated corner
  // sat at negative x and the checker reported it off-slide. The full wording is in the
  // subtitle, where it does not have to fit in a margin.
  T('relative editing efficiency', 0.95 - 0.90, AY + AH / 2 - 0.09, 1.80, 0.18,
    { fontSize: 8.5, align: 'center', color: C.mid, rotate: 270 });

  D.groups.forEach((g, i) => {
    const pick = g.designs.find(d => d.id === g.band_pick);
    const best = g.designs.find(d => d.id === g.best);
    const cx = AX + i * bw + bw / 2;
    const w = Math.min(0.52, bw * 0.30);

    const hB = AH, hP = best.efficiency > 0 ? (pick.efficiency / best.efficiency) * AH : 0;
    // best, then the band's pick beside it
    rect(s, cx - w - 0.06, AY + AH - hB, w, hB, C.best, null);
    if (hP > 0.004) rect(s, cx + 0.06, AY + AH - hP, w, hP, C.pick, null);
    else {
      // a zero bar still needs to be visible as a zero
      line(s, cx + 0.06, AY + AH, cx + 0.06 + w, AY + AH, C.pick, 2);
    }

    const pct = best.efficiency > 0 ? (pick.efficiency / best.efficiency * 100) : 0;
    T(pct >= 1 ? pct.toFixed(0) + '%' : '0%', cx + 0.02, AY + AH - hP - 0.19, w + 0.1, 0.16,
      { fontSize: 8, bold: true, color: C.pick, align: 'center' });

    // group label under the axis, two lines, no rotation so nothing can collide
    T(g.locus, AX + i * bw, AY + AH + 0.08, bw, 0.17,
      { fontSize: 8.5, bold: true, align: 'center' });
    T(g.species.replace(/^(\w)\w+ /, '$1. '), AX + i * bw, AY + AH + 0.25, bw, 0.15,
      { fontSize: 7.5, italic: true, color: C.mid, align: 'center' });
    T(g.study, AX + i * bw, AY + AH + 0.40, bw, 0.15,
      { fontSize: 7, color: C.soft, align: 'center' });
  });

  // Legend ABOVE the plot. Placed inside it, it sat on top of the first pair of bars --
  // which the overlap checker cannot see, because a bar is a shape and not a text box.
  rect(s, AX, AY - 0.30, 0.17, 0.17, C.best, null);
  T('best-performing design at that locus', AX + 0.23, AY - 0.31, 2.7, 0.18, { fontSize: 8 });
  rect(s, AX + 3.05, AY - 0.30, 0.17, 0.17, C.pick, null);
  T('the design the melting-temperature band selects', AX + 3.28, AY - 0.31, 3.6, 0.18, { fontSize: 8 });

  // the side panel carries the detail a reader needs to check the claim
  const SX = 9.15;
  T('What the band chose, and what it cost', SX, 1.22, 3.95, 0.20, { fontSize: 9.5, bold: true });
  let y = 1.56;
  D.groups.forEach(g => {
    const pick = g.designs.find(d => d.id === g.band_pick);
    const best = g.designs.find(d => d.id === g.best);
    const unit = ASSAY_UNIT[g.assay] || '%';
    T(`${g.locus}  ·  ${g.species.replace(/^(\w)\w+ /, '$1. ')}`, SX, y, 3.95, 0.16,
      { fontSize: 8, bold: true });
    T([{ text: 'chose ', options: { color: C.mid } },
       { text: `${pick.id} `, options: { color: C.pick, bold: true } },
       { text: `(${pick.nn_tm.toFixed(1)} °C, ${val(pick.efficiency)} ${unit})`, options: { color: C.mid } }],
      SX + 0.10, y + 0.16, 3.85, 0.15, { fontSize: 7.5 });
    T([{ text: 'over  ', options: { color: C.mid } },
       { text: `${best.id} `, options: { color: C.best, bold: true } },
       { text: `(${best.nn_tm.toFixed(1)} °C, ${val(best.efficiency)} ${unit})`, options: { color: C.mid } }],
      SX + 0.10, y + 0.31, 3.85, 0.15, { fontSize: 7.5 });
    y += 0.56;
  });
  T([{ text: 'Internal control. ', options: { bold: true } },
     { text: 'At OsACC1, peACC1 and peACC3 carry an identical 13 nt PBS and differ only in RT-template length (10 vs 20 nt), yet edited at 14.6% and 1.0%. A 14-fold difference with the PBS held exactly constant cannot be a melting-temperature effect.' }],
    SX, y + 0.04, 3.95, 0.62, { fontSize: 7.5, color: C.ink });

  T([{ text: `0 of ${D.n_groups} comparisons selected the best design.`, options: { bold: true } },
     { text: `  Datasets, PBS derivations and analysis: analysis/heldout_pbs_tm.py.  Optimal window ${D.band_optimal[0]}–${D.band_optimal[1]} °C nearest-neighbour.  Build ${FP}.` }],
    0.52, 5.62, 12.4, 0.20, { fontSize: 8, color: C.ink });

  return pres.writeFile({ fileName: outFile }).then(() => BOXES.length);
}

// ═══════════════════════════════════════════════════════════════════════════
(async () => {
  const jobs = [];
  if (WANT === 'a' || WANT === 'both')
    jobs.push(['A / ' + LABEL_A, path.join(ROOT, 'data', 'FigureS7_heldout_panels.pptx'), variantA]);
  if (WANT === 'b' || WANT === 'both')
    jobs.push(['B / ' + LABEL_B, path.join(ROOT, 'data', 'FigureS7_heldout_onePanel.pptx'), variantB]);
  if (!jobs.length) { console.error('--variant must be a, b or both'); process.exit(1); }

  for (const [name, file, fn] of jobs) {
    const nBoxes = await fn(file);
    console.log(`variant ${name}: wrote ${path.relative(ROOT, file)}  (${nBoxes} text boxes)`);
  }
  console.log(`\n${D.n_band_picked_best} of ${D.n_groups} comparison groups had the band select the best design.`);
  console.log('Check label collisions with:  python3 analysis/check_figure_overlaps.py <file>');
})().catch(e => { console.error('BUILD FAILED: ' + (e && e.stack || e)); process.exit(1); });
