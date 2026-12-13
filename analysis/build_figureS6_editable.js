// RENUMBERED 13 December 2026: this builder was named build_figureS5_editable.js and labelled its output
// "Figure S5". It draws the benchmark filtering cascade, which the submitted
// supplement numbers Figure S6. Running it unchanged put the wrong number on the slide.
// build_figureS6_editable.js
//
// Supplementary Figure S6 — the benchmark filtering cascade.
//
// Reviewers 1 (point 16) and 2 (point 8) both asked for a flow diagram showing every
// filtering step and the number of records surviving it, because the Methods and the
// Results stated different numbers and neither matched the deposit.
//
// Every number is read from analysis/figS6data.json, which
// analysis/derive_figureS6_data.py computes from the deposited files. That script
// asserts the cascade is genuinely nested — every scored record is among the verified,
// every verified record among the parsed — and refuses to write if it is not, because a
// flow diagram whose arrows do not describe real subsets is worse than none.
//
// The 162 -> 141 step is drawn differently from the others, and deliberately. It is the
// one transition the deposit cannot reproduce: no deposited file explains which verified
// records were scored, the dropped rows span the same published PBS length range as the
// kept ones, and the scoring script is not in the archive. Drawing it as an ordinary
// filter would imply a rule we cannot show.
//
// Shapes are native PowerPoint objects; text boxes are registered so
// analysis/check_figure_overlaps.py can find collisions.
//
// Run:  node analysis/build_figureS6_editable.js

const pptxgen = require('pptxgenjs'), fs = require('fs'), path = require('path');

const ROOT = path.resolve(__dirname, '..');
process.env.PPE_HTML = process.env.PPE_HTML || (ROOT + '/plant_prime_editor_v1.0.html');
const FP = require('vm').runInContext(
  '(typeof PPE_BUILD!=="undefined"&&PPE_BUILD.fingerprint)||"unknown"',
  require(ROOT + '/tests/lib/load_tool.js').ctx);

const D = JSON.parse(fs.readFileSync(path.join(__dirname, 'figS6data.json'), 'utf8'));
const OUT = path.join(ROOT, 'data', 'FigureS6_filtering_cascade.pptx');

// --bare omits the in-figure title and standfirst. The deposited copy of the figure
// needs them, because it is read on its own; the copy embedded in the supplementary
// Word file does not, because Word prints the legend immediately above it and the same
// figure number appearing twice on one page reads as a mistake. The leftover space at
// the top is removed when the render is cropped to its content.
const BARE = process.argv.includes('--bare');

const C = { ink:'1A1A1A', mid:'4A4A4A', soft:'8A8A8A', axis:'333333',
            blue:'0072B2', verm:'D55E00', amber:'E69F00',
            box:'DEEBF7', boxline:'0072B2', loss:'FBE3D5', lossline:'D55E00',
            gap:'FFF2CC', gapline:'E69F00' };
const F = 'Arial';

const pres = new pptxgen();
pres.layout = 'LAYOUT_WIDE';
pres.author = 'Plant Prime Editor';
pres.title = 'Supplementary Figure S6 — benchmark filtering cascade';
const s = pres.addSlide();
s.background = { color: 'FFFFFF' };

const BOXES = [];
const T = (txt, x, y, w, h, op = {}) => {
  BOXES.push({ x, y, w, h, txt: (typeof txt === 'string' ? txt : txt.map(r => r.text).join('')) });
  s.addText(txt, Object.assign({ x, y, w, h, fontFace: F, fontSize: 9, color: C.ink,
                                 valign: 'top', margin: 0 }, op));
};
const rect = (x, y, w, h, fill, line, rounded) => s.addShape(rounded ? 'roundRect' : 'rect',
  Object.assign({ x, y, w, h, fill: { color: fill },
                  line: { color: line, width: 1 } }, rounded ? { rectRadius: 0.06 } : {}));
const arrow = (x, y, w, h, col) => s.addShape('line', {
  x, y, w, h, line: { color: col, width: 1.5, endArrowType: 'triangle' } });

if (!BARE) {
T('Supplementary Figure S6  The benchmark filtering cascade, from the published tables to the recovery analysis',
  0.34, 0.20, 12.6, 0.28, { fontSize: 13, bold: true });
T('Every count is computed from the deposited files by analysis/derive_figureS6_data.py, which also asserts that the cascade is nested: every scored record is among the verified, and every verified record among the parsed. '
  + 'Records leaving at each step are shown below the spine.',
  0.34, 0.50, 12.6, 0.30, { fontSize: 9, color: C.mid });
}

// ── the spine ───────────────────────────────────────────────────────────────
// The cascade used to run left to right across the 13.33 in canvas: four 2.72 in
// nodes with their loss boxes underneath. That fitted, but it forced 7–8.5 pt type,
// which prints at 3.5–4.5 pt once the figure is reduced to a journal page — the
// reviewer's complaint about Figure 2 applies to a supplementary figure just as
// much. Turning the spine on its side spends the 2 in of unused canvas height and
// the four nodes' worth of width on type instead: nodes are now 5.2 in wide and the
// loss boxes 6.95 in, so nothing is smaller than 8.5 pt and the body runs at
// 9.5–11 pt, which is the size the rest of this supplementary deck uses.
const NW = 5.20, X0 = 0.52;
const NH    = BARE ? 1.15 : 1.10;
const PITCH = BARE ? 1.45 : 1.36;
const Y0    = BARE ? 0.18 : 0.62;
const SPINE = X0 + 1.55;                 // x of the vertical cascade arrow
const gapCentre = i => Y0 + i * PITCH + NH + (PITCH - NH) / 2;

D.steps.forEach((st, i) => {
  const y = Y0 + i * PITCH;
  rect(X0, y, NW, NH, C.box, C.boxline, true);
  T(String(st.n), X0 + 0.12, y + 0.11, 1.30, 0.56,
    { fontSize: 34, bold: true, color: C.blue, align: 'left' });
  T(st.label, X0 + 1.52, y + 0.10, NW - 1.66, 0.58, { fontSize: 11, color: C.ink });
  T(st.detail, X0 + 0.12, y + NH - 0.40, NW - 0.26, 0.34, { fontSize: 9.5, color: C.mid });
  if (i < D.steps.length - 1) {
    arrow(SPINE, y + NH + 0.03, 0, PITCH - NH - 0.06, i === 1 ? C.amber : C.boxline);
  }
});

// ── what leaves, at each transition ─────────────────────────────────────────
const BX = 6.05, BW = 6.95;
// Each box would like to sit centred on the transition it describes, but the middle
// one is three times the height of the others, so the ideal positions leave the first
// two edge to edge. Lay them out ideally, then push them apart to a 0.14 in gutter —
// a separation pass, not hand-placed offsets, so the figure survives the data
// changing. The connector still points at the box's own centre.
const GUT = 0.14;
const geom = D.losses.map((ls, i) => {
  const rows = ls.breakdown.slice(0, 6);
  // the overflow line is a row too: leaving it out of the height pushed it outside
  // the rounded rectangle, which the overlap checker cannot see because the border
  // is a shape and not a text box
  const extra = ls.breakdown.length > rows.length ? 1 : 0;
  const bh = 0.42 + (rows.length + extra) * 0.22;
  return { rows, bh, by: gapCentre(i) - bh / 2 };
});
for (let i = 1; i < geom.length; i++) {
  const floor = geom[i - 1].by + geom[i - 1].bh + GUT;
  if (geom[i].by < floor) geom[i].by = floor;
}
for (let i = geom.length - 2; i >= 0; i--) {          // then back up, if that pushed past the end
  const ceil = geom[i + 1].by - GUT - geom[i].bh;
  if (geom[i].by > ceil) geom[i].by = ceil;
}
D.losses.forEach((ls, i) => {
  const isGap = (i === 1);
  const { rows, bh, by } = geom[i];
  rect(BX, by, BW, bh, isGap ? C.gap : C.loss, isGap ? C.gapline : C.lossline, true);
  T([{ text: '−' + ls.n + '  ', options: { bold: true, color: isGap ? C.amber : C.verm } },
     { text: ls.label, options: { color: C.ink } }],
    BX + 0.12, by + 0.09, BW - 0.24, 0.21, { fontSize: 10.5 });
  rows.forEach((b, j) => {
    T([{ text: String(b.n).padStart(3) + '  ', options: { color: isGap ? C.amber : C.verm } },
       { text: b.why, options: { color: C.mid } }],
      BX + 0.28, by + 0.35 + j * 0.22, BW - 0.44, 0.21, { fontSize: 9.5 });
  });
  if (ls.breakdown.length > rows.length) {
    T('and %d more'.replace('%d', ls.breakdown.length - rows.length),
      BX + 0.28, by + 0.35 + rows.length * 0.22, BW - 0.44, 0.21,
      { fontSize: 9.5, color: C.soft });
  }
  // branch off the spine, out to the box it describes
  const ay = Math.max(gapCentre(i), by + 0.18);
  arrow(SPINE + 0.04, ay, BX - SPINE - 0.08, 0, isGap ? C.gapline : C.lossline);
});

// ── the step the deposit cannot reproduce ───────────────────────────────────
const GY = Y0 + 3 * PITCH + NH + 0.20;
rect(0.52, GY, 12.48, 0.72, C.gap, C.gapline, true);
T([{ text: 'The ' + D.not_reproducible.step + ' step is not reproducible from this deposit.  ',
     options: { bold: true, color: C.amber } },
   { text: D.not_reproducible.note + '  data/benchmark_scored.csv is therefore a primary corrected artefact '
         + 'rather than a derived one, and analysis/merge_benchmark.py now refuses to overwrite it; the other three transitions '
         + 'recompute exactly from the files named above.',
     options: { color: C.ink } }],
  0.66, GY + 0.10, 12.20, 0.54, { fontSize: 9.5 });

T([{ text: 'Recovery analysis.  ', options: { bold: true } },
   { text: 'The ' + D.checks.ranked + ' ranked records give a median published-spacer percentile of '
         + D.checks.median_percentile + '. That is a check that the scoring system does not rank '
         + 'experimentally validated designs away, not a demonstration that it finds efficient ones: a tool '
         + 'enumerating every PAM-adjacent spacer contains the published spacer almost by construction.',
     options: { color: C.mid } }],
  0.52, GY + 0.84, 12.48, 0.44, { fontSize: 9.5 });

T('Generated by analysis/build_figureS6_editable.js from analysis/figS6data.json.  Build ' + FP + '.',
  0.52, GY + 1.32, 12.48, 0.20, { fontSize: 8.5, color: C.soft });

pres.writeFile({ fileName: OUT }).then(() => {
  console.log('wrote %s  (%d text boxes)', path.relative(ROOT, OUT), BOXES.length);
  console.log('cascade: %s', D.steps.map(x => x.n).join(' → '));
  console.log('check label collisions with:  python3 analysis/check_figure_overlaps.py ' +
              path.relative(ROOT, OUT));
}).catch(e => { console.error('BUILD FAILED: ' + (e && e.stack || e)); process.exit(1); });
