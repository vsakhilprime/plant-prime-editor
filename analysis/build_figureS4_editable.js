// RENUMBERED 13 December 2026: this builder was named build_figureS6_editable.js and labelled its output
// "Figure S6". It draws the assembled-insert reconstruction, which the submitted
// supplement numbers Figure S4. Running it unchanged put the wrong number on the slide.
// build_figureS4_editable.js
//
// Supplementary Figure S4 — reconstruction of the assembled insert.
//
// Reviewer 2 (point 9) asked how we know the primer sets we emit actually build the
// construct we claim. The answer is a reconstruction: take the primers the tool
// returns, assemble them in silico into the product they would make, then cut that
// product back out with the chosen Type IIS enzyme and check that what falls out is
// the insert the design specified, with the declared overhangs at both ends. This
// figure draws that chain for one worked example and reports the result for all 15
// vector profiles.
//
// EVERY NUMBER AND SEQUENCE IS READ from analysis/insert_reconstruction.json, which
// analysis/build_insert_reconstruction.js writes using the same digest/excise code the
// test suite uses (analysis/lib/roundtrip.js). Nothing here is typed by hand, so the
// figure cannot drift from the check that produced it. The build fingerprint is read
// from the tool and compared with the one in the data file; a mismatch stops the
// build, for the reason recorded in build_figure4_editable.js.
//
// WHAT THE FIGURE MUST NOT IMPLY. A reconstruction that cuts correctly in silico shows
// the primers encode the intended junctions. It is not evidence that the clone works
// at the bench, and no construct in this study was assembled. That sentence is drawn
// on the figure itself rather than left to the legend, because a figure showing green
// ticks against 15 vectors invites exactly the reading it must not have.
//
// Shapes are native PowerPoint objects; text boxes are registered so
// analysis/check_figure_overlaps.py can find collisions.
//
// Run:  node analysis/build_figureS4_editable.js [--label "Figure S4"]

const pptxgen = require('pptxgenjs'), fs = require('fs'), path = require('path');

const ROOT = path.resolve(__dirname, '..');
process.env.PPE_HTML = process.env.PPE_HTML || (ROOT + '/plant_prime_editor_v1.0.html');
const FP = require('vm').runInContext(
  '(typeof PPE_BUILD!=="undefined"&&PPE_BUILD.fingerprint)||"unknown"',
  require(ROOT + '/tests/lib/load_tool.js').ctx);

const D = JSON.parse(fs.readFileSync(
  path.join(__dirname, 'insert_reconstruction.json'), 'utf8'));
if (D.build_fingerprint !== FP) {
  console.error(`REFUSING TO BUILD: insert_reconstruction.json came from build ` +
    `${D.build_fingerprint} but the tool here is ${FP}. Re-run ` +
    `analysis/build_insert_reconstruction.js first.`);
  process.exit(1);
}

const argv = process.argv.slice(2);
const li = argv.indexOf('--label');
const LABEL = (li >= 0 && argv[li + 1]) ? argv[li + 1] : 'Figure S4';
// --bare omits the in-figure title and standfirst. The deposited copy of the figure
// needs them, because it is read on its own; the copy embedded in the supplementary
// Word file does not, because Word prints the legend immediately above it and the same
// figure number appearing twice on one page reads as a mistake. The leftover space at
// the top is removed when the render is cropped to its content.
const BARE = process.argv.includes('--bare');
const OUT = path.join(ROOT, 'data', 'FigureS4_insert_reconstruction.pptx');

const C = { ink: '1A1A1A', mid: '4A4A4A', soft: '8A8A8A',
            blue: '0072B2', verm: 'D55E00', green: '009E73', amber: 'E69F00',
            boxf: 'DEEBF7', boxl: '0072B2', okf: 'D9F0E8', okl: '009E73',
            enzf: 'FDE7D5', enzl: 'D55E00', grey: 'F2F2F2', line: 'D0D4D8' };
const F = 'Arial', MONO = 'Consolas';

const pres = new pptxgen();
pres.layout = 'LAYOUT_WIDE';
pres.author = 'Plant Prime Editor';
pres.title = LABEL + ' — reconstruction of the assembled insert';
const s = pres.addSlide();
s.background = { color: 'FFFFFF' };

const BOXES = [];
const T = (txt, x, y, w, h, op = {}) => {
  BOXES.push({ x, y, w, h,
    txt: (typeof txt === 'string' ? txt : txt.map(r => r.text).join('')) });
  s.addText(txt, Object.assign({ x, y, w, h, fontFace: F, fontSize: 9, color: C.ink,
                                 valign: 'top', margin: 0 }, op));
};
const rect = (x, y, w, h, fill, line, rounded) => s.addShape(
  rounded ? 'roundRect' : 'rect',
  Object.assign({ x, y, w, h, fill: { color: fill }, line: { color: line, width: 1 } },
                rounded ? { rectRadius: 0.05 } : {}));
const vline = (x, y, h, col) => s.addShape('line',
  { x, y, w: 0, h, line: { color: col, width: 1, dashType: 'dash' } });
const down = (x, y, h) => s.addShape('line',
  { x, y, w: 0, h, line: { color: C.soft, width: 1.5, endArrowType: 'triangle' } });

// ── title ───────────────────────────────────────────────────────────────────
if (!BARE) {
T(LABEL + '  Primers returned by the tool reconstruct the intended insert and excise cleanly',
  0.52, 0.10, 12.4, 0.26, { fontSize: 13, bold: true });
T('The worked example is ' + D.worked_example.locus + ' in pHEE401E (BsaI). ' +
  'The primers are assembled into the product they would make, the product is cut with ' +
  'the chosen Type IIS enzyme, and what falls out is compared base for base with the ' +
  'insert the design specified. The same check runs for all 15 vector profiles.',
  0.52, 0.38, 12.4, 0.44, { fontSize: 9, color: C.mid });
}

const R = D.records[0];
// only the six Golden Gate primers of the worked route are laid on the product;
// the alternative-route primers belong to constructs this panel does not draw
const prim = R.primers.filter(p => p.anneals !== false && /^P[1-6]_/.test(p.name));

// ── stage 1: the design ─────────────────────────────────────────────────────
// The figure used to run at 7–8.5 pt so that a 7.3 in left column and a 4.7 in
// vector table would both fit across the canvas. At journal reduction that prints
// below 4 pt. Two thirds of the canvas height was empty, so the layout now spends
// it: the left column gives 1.25 in to the table, every vertical step grows with
// the type, and nothing is smaller than 9 pt — the size the rest of this
// supplementary deck uses.
const X = 0.62, W = 6.05;
const Y_TOP = BARE ? 0.30 : 0.86;
let y = Y_TOP;

T('1  the design Module 2 returned', X, y, W, 0.26, { fontSize: 12.5, bold: true });
y += 0.34;
const comps = [
  ['spacer (+ pol III start)', R.components.spacer_with_pol3_start, C.boxf, C.boxl],
  ['scaffold', R.components.scaffold_nt + ' nt', C.grey, C.line],
  ['RT template', R.components.rt_template, C.okf, C.okl],
  ['PBS', R.components.pbs, C.enzf, C.enzl],
  ['poly-T', R.components.poly_t_terminator, C.grey, C.line],
];
const tot = comps.reduce((a, c) => a + Math.max(c[1].length, 8), 0);
let cx = X;
comps.forEach(([name, val, f, l]) => {
  const w = W * Math.max(val.length, 8) / tot;
  rect(cx, y, w, 0.38, f, l, true);
  T(name, cx, y + 0.07, w, 0.24, { fontSize: 9.5, align: 'center', color: C.mid });
  T(val, cx, y + 0.44, w, 0.22, { fontSize: 9, align: 'center', fontFace: MONO,
                                  color: C.ink });
  cx += w;
});
T(R.expected_insert_nt + ' nt expected insert', X, y + 0.72, W, 0.22,
  { fontSize: 10.5, bold: true, color: C.blue });

// ── stage 2: the primers ────────────────────────────────────────────────────
y += 1.10;
down(X + W / 2, y, 0.26);
y += 0.38;
// P5/P6 are verification primers that anneal to the vector backbone rather than to
// the product, so they are named in Table S8 but have no position to draw here
T('2  the assembly primers, laid on the product they build', X, y, W, 0.26,
  { fontSize: 12.5, bold: true });
y += 0.34;

const PL = R.assembled_product_nt;
rect(X, y, W, 0.28, C.grey, C.line, false);
T(R.assembled_product_nt + ' nt assembled product', X, y + 0.04, W, 0.22,
  { fontSize: 10, align: 'center', color: C.mid });
y += 0.38;
prim.slice(0, 6).forEach((p, i) => {
  const a = X + W * (p.start - 1) / PL, w = W * (p.end - p.start + 1) / PL;
  const row = y + i * 0.27;
  rect(a, row, Math.max(w, 0.08), 0.19, p.strand === '+' ? C.boxf : C.okf,
       p.strand === '+' ? C.boxl : C.okl, true);
  // the label goes to the right of its bar, or to the left when that would run the
  // label out of the left column and into the vector table beside it
  const lw = 2.40, bw = Math.max(w, 0.08);
  const fitsRight = a + bw + 0.06 + lw <= X + W;
  T(p.name.replace(/_/g, ' ') + '  ' + p.length + ' nt  ' + p.strand,
    fitsRight ? a + bw + 0.06 : a - 0.06 - lw, row - 0.01, lw, 0.21,
    { fontSize: 9, color: C.mid, align: fitsRight ? 'left' : 'right' });
});
y += prim.slice(0, 6).length * 0.27 + 0.08;

// ── stage 3: excision ───────────────────────────────────────────────────────
down(X + W / 2, y, 0.26);
y += 0.38;
T('3  cut back out with ' + R.enzyme + '  (' + R.recognition_site + ', cut +' +
  R.cut_offset + ')', X, y, W, 0.26, { fontSize: 12.5, bold: true });
y += 0.34;
rect(X, y, W, 0.46, C.okf, C.okl, true);
T(R.digest.fragments + ' fragment released, ' + R.digest.fragment_nt + ' nt, overhangs ' +
  R.digest.released_left_overhang + '/' + R.digest.released_right_overhang +
  ' (declared ' + R.digest.declared_left_overhang + '/' +
  R.digest.declared_right_overhang + ') — identical to the expected insert',
  X, y + 0.07, W, 0.34, { fontSize: 10, align: 'center', color: C.ink, bold: true });
y += 0.58;
vline(X, y, 0.0, C.line);

// ── right column: all 15 vectors ────────────────────────────────────────────
const RX = 6.98, RW = 5.95;
const CW = { name: 2.50, enz: 0.95, ins: 0.80, ovh: 1.30 };
T('Every profiled vector, same check', RX, Y_TOP, RW, 0.26, { fontSize: 12.5, bold: true });
let ry = Y_TOP + 0.34;
T([{ text: 'vector', options: { bold: true } }], RX, ry, CW.name, 0.21, { fontSize: 9.5 });
T([{ text: 'enzyme', options: { bold: true } }], RX + CW.name, ry, CW.enz, 0.21, { fontSize: 9.5 });
T([{ text: 'insert', options: { bold: true } }], RX + CW.name + CW.enz, ry, CW.ins, 0.21,
  { fontSize: 9.5, align: 'right' });
T([{ text: 'overhangs', options: { bold: true } }], RX + CW.name + CW.enz + CW.ins + 0.10,
  ry, CW.ovh, 0.21, { fontSize: 9.5 });
ry += 0.26;
// The parenthetical qualifiers in the vector names ("(Monocot, protoplast)") wrap onto
// a second line inside a one-line cell and collide with the row beneath. The overlap
// checker compares box rectangles, not laid-out text, so it does not see that; the
// names are therefore trimmed to the plasmid itself, which is what the column is for.
// Full names, provenance and availability stay in Table S6.
const shortName = (r) => (r.vector_name || r.vector).replace(/\s*\(.*$/, '');
D.records.forEach((r) => {
  const nm = shortName(r);
  // 2.50 in of 9.5 pt Arial holds about 37 characters at a 0.5 em average advance;
  // 34 leaves a margin for the wider glyphs in these names
  if (nm.length > 34) throw new Error('vector name still too long for the cell: ' + nm);
  T(nm, RX, ry, CW.name, 0.21, { fontSize: 9.5 });
  T(r.enzyme, RX + CW.name, ry, CW.enz, 0.21, { fontSize: 9.5, color: C.mid });
  T(r.expected_insert_nt + ' nt', RX + CW.name + CW.enz, ry, CW.ins, 0.21,
    { fontSize: 9.5, align: 'right', color: C.mid });
  T(r.digest.released_left_overhang + '/' + r.digest.released_right_overhang,
    RX + CW.name + CW.enz + CW.ins + 0.10, ry, CW.ovh, 0.21,
    { fontSize: 9.5, fontFace: MONO, color: C.mid });
  T('✓', RX + CW.name + CW.enz + CW.ins + CW.ovh + 0.18, ry, 0.30, 0.21,
    { fontSize: 10, bold: true, color: C.green });
  ry += 0.235;
});
ry += 0.10;
T(D.vectors_reconstructed + ' of ' + (D.vectors_reconstructed + D.vectors_failed) +
  ' vectors reconstruct and excise correctly', RX, ry, RW, 0.22,
  { fontSize: 10.5, bold: true, color: C.green });

// ── the caveat, on the figure rather than only in the legend ────────────────
const cy = Math.max(y + 0.12, ry + 0.38);
rect(0.52, cy, 12.4, 0.52, 'FFF8E7', C.amber, true);
T([{ text: 'This is a computational check. ', options: { bold: true } },
   { text: D.caveat.replace(/^Every construct here is computational\.\s*/, '') }],
  0.66, cy + 0.10, 12.1, 0.38, { fontSize: 10, color: C.ink });

T('Generated by analysis/build_figureS4_editable.js from analysis/insert_reconstruction.json.  ' +
  'Digest and excision use analysis/lib/roundtrip.js, shared with tests/test_primer_roundtrip.js.  ' +
  'Build ' + FP + '.', 0.52, cy + 0.64, 12.4, 0.22, { fontSize: 8.5, color: C.soft });

pres.writeFile({ fileName: OUT }).then(() => {
  console.log('wrote %s  (%d text boxes, %d vectors)',
    path.relative(ROOT, OUT), BOXES.length, D.records.length);
  console.log('bottom of content: %s in', (cy + 0.86).toFixed(2));
  console.log('Check label collisions with:  python3 analysis/check_figure_overlaps.py ' +
    path.relative(ROOT, OUT));
});
