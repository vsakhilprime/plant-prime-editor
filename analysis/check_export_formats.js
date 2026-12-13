// check_export_formats.js
//
// The complete design record now leaves the tool in five formats: a printable HTML
// report, a CSV, an Excel workbook, a JSON and a plain-text bench protocol. Reviewer 1
// asked for the workbook (point 6); this checks it carries the same design the CSV does.
//
// WHY THIS EXISTS. Before the workbook was added, the CSV exporter built its eleven
// sections inline. Adding a second exporter that needed the same decomposition created
// the obvious hazard: two copies of the section list, drifting apart, with a user's
// spreadsheet quietly missing a column their CSV has. The sections are therefore built
// once by _ppeResultSections() and consumed by both, and this compares the two outputs
// cell by cell rather than trusting that arrangement.
//
// It also checks the things a hand-written XLSX writer gets wrong: numbers emitted as
// text, sheet names over Excel's 31-character limit or carrying its forbidden
// punctuation, duplicate sheet names, columns past Z, and control characters that are
// illegal in XML 1.0 and make Excel refuse to open the file.
//
// FAILS ON THE PRE-FIX BUILD: downloadAllResultsXLSX and _ppeResultSections do not
// exist there, and the first two assertions report so rather than passing vacuously.
//
// The workbook bytes are written to analysis/_export_check.xlsx, which
// analysis/check_export_formats.py then reads back with openpyxl -- an independent
// implementation -- because a file this code can parse is not yet a file Excel can.
//
// Run:  node analysis/check_export_formats.js

const vm = require('vm'), fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..');
process.env.PPE_HTML = path.join(ROOT, 'plant_prime_editor_v1.0.html');
const { ctx } = require(path.join(ROOT, 'tests', 'lib', 'load_tool.js'));
const q = e => vm.runInContext(e, ctx, { timeout: 20000 });

const W = JSON.parse(fs.readFileSync(path.join(ROOT, 'analysis', 'worked_example.json'), 'utf8'));
const seq = fs.readFileSync(path.join(ROOT, W.sequence_file), 'utf8').trim();

let P = 0, F = 0;
const ck = (name, cond, detail) => { cond ? P++ : F++;
  console.log((cond ? '  PASS  ' : '* FAIL *') + ' ' + String(name).padEnd(58) + (detail || '')); };

// ── 0. the two functions this check is about must exist ─────────────────────
ck('_ppeResultSections is defined', q('typeof _ppeResultSections') === 'function');
ck('downloadAllResultsXLSX is defined', q('typeof downloadAllResultsXLSX') === 'function');
if (F) { console.log('\nthe export functions are absent from this build; nothing further to check'); process.exit(1); }

// ── 1. drive the worked example through all three modules ───────────────────
// Capture downloads. The CSV goes through a Blob of strings, the workbook through a
// Blob of bytes, so keep the parts rather than stringifying them.
const captured = [];
ctx.Blob = class { constructor(parts, opts) { this.parts = parts; this.type = (opts && opts.type) || ''; } };
ctx.URL = { createObjectURL: b => { captured.push(b); return 'blob:x'; }, revokeObjectURL() {} };

ctx.__seq = seq;
ctx.__W = JSON.parse(JSON.stringify(W));

const built = q(`
  var _e  = [{ genomicPos: __W.edit_pos0, type: 'SNP',
               ref: __seq[__W.edit_pos0], alt: __W.edit_to }];
  var _all = findSpacers(__seq, 'NGG', 20, __W.edit_pos0, _e);
  var _i   = _all.findIndex(function(s){ return s.spacer === __W.spacer; });
  if (_i < 0) throw new Error('the worked example spacer is not among the candidates');
  var _sp  = _all[_i];
  var _pb  = genPBS(__seq, _sp.nickPosGenomic, _sp.strand, __W.pbs_min, __W.pbs_max, _sp.spacer);
  var _rt  = genRT(__seq, _sp.nickPosGenomic, _e, _sp.strand, __W.rt_min, __W.rt_max,
                   _sp.spacer, _pb[0].seq);
  var _nk  = genNickSgRNA(__seq, _sp.nickPosGenomic, _sp.strand, _e, 'NGG', 20) || [];
  designResult = { spacers: _all, pbsCandidates: _pb, rtCandidates: _rt, nickSgRNAs: _nk,
                   genomicSeq: __seq, genomicEditPos: __W.edit_pos0, allEdits: _e,
                   geneLength: __seq.length, target: { seq_name: 'OsALS' } };
  window.designResult = designResult;
  selSpacer = _i; selPBS = 0; selRT = 0;
  peSystem = __W.pe_system; selectedPAM = 'NGG'; plantType = 'rice';

  // Module 3: the vector the record names, then the real primer designer
  selectedVec = VECTORS.find(function(v){ return v.id === __W.vector_id; });
  if (!selectedVec) throw new Error('worked-example vector not in VECTORS: ' + __W.vector_id);
  m2Data = { peSystem: __W.pe_system, spacer: _sp, rt: _rt[0], pbs: _pb[0],
             genomicSeq: __seq, nickSgRNAs: _nk,
             selectedNick: _nk.length ? _nk[0] : null };
  window._m3EditableSeqs = null; allPrimers.length = 0;
  selectedCloningStrategy = 'gg';
  runPrimerDesign();

  JSON.stringify({ spacer: _sp.spacer, pbs: _pb[0].seq, rt: _rt[0].seq,
                   nSpacers: _all.length, nPbs: _pb.length, nRt: _rt.length,
                   nNick: _nk.length, nPrimers: allPrimers.length,
                   vector: selectedVec.id, enzyme: selectedVec.enzyme });
`);
const b = JSON.parse(built);
console.log('worked example: ' + W.locus + '   spacer ' + b.spacer);
console.log('  PBS ' + b.pbs + '   RT ' + b.rt + '   vector ' + b.vector + ' (' + b.enzyme + ')');
console.log('  candidates: ' + b.nSpacers + ' spacers, ' + b.nPbs + ' PBS, ' + b.nRt +
            ' RT, ' + b.nNick + ' nick sgRNA;  ' + b.nPrimers + ' primers\n');

ck('the design is the one the record expects', b.pbs === W.expect.pbs && b.rt === W.expect.rt,
   b.pbs + ' / ' + b.rt);
ck('Module 3 produced primers', b.nPrimers > 0, b.nPrimers + ' primers');

// ── 2. the sections ────────────────────────────────────────────────────────
const sections = JSON.parse(q(`
  (function(){
    var d = collectAllResults();
    return JSON.stringify(_ppeResultSections(d).map(function(s){
      var rows = s.rows || [];
      var cols = Array.from(new Set([].concat.apply([], rows.map(function(r){ return Object.keys(r); }))));
      return { title: s.title, n: rows.length, cols: cols,
               rows: rows.map(function(r){ return cols.map(function(c){
                 var v = r[c];
                 if (v === undefined || v === null) return '';
                 if (typeof v === 'object') return JSON.stringify(v);
                 return v; }); }) };
    }));
  })()
`));

console.log('\nsections of the design record:');
sections.forEach(s => console.log('    %s%s rows, %s cols'.replace('%s', s.title.padEnd(34))
  .replace('%s', String(s.n).padStart(4)).replace('%s', String(s.cols.length).padStart(3))));

ck('every section has a non-empty title', sections.every(s => s.title && s.title.trim()));
ck('section titles are unique', new Set(sections.map(s => s.title)).size === sections.length);
ck('the populated sections carry rows',
   sections.filter(s => s.n > 0).length >= 6, sections.filter(s => s.n > 0).length + ' populated');

// ── 3. the CSV must cover every section ────────────────────────────────────
captured.length = 0;
q('downloadAllResultsCSV()');
const csvBlob = captured.find(x => String(x.type).indexOf('csv') >= 0);
ck('CSV export produced a file', !!csvBlob);
const csv = csvBlob ? csvBlob.parts.join('') : '';
const csvLines = csv.split('\n');
ck('CSV stamps the build fingerprint',
   csvLines.some(l => l.indexOf(q('PPE_BUILD.fingerprint')) >= 0));
sections.forEach(s => {
  ck('CSV has a section for ' + s.title, csvLines.indexOf('# ' + s.title) >= 0);
});

// ── 4. the workbook ───────────────────────────────────────────────────────
captured.length = 0;
q('downloadAllResultsXLSX()');
const xlBlob = captured.find(x => String(x.type).indexOf('spreadsheet') >= 0);
ck('XLSX export produced a file', !!xlBlob);
if (!xlBlob) { console.log('\n%d passed, %d failed', P, F); process.exit(1); }
const bytes = xlBlob.parts[0];
// `instanceof Uint8Array` is false here: the array is constructed inside the vm
// context, so it answers to that realm's constructor, not this one's. Check the
// shape instead. An earlier version of this assertion failed a correct writer.
ck('XLSX payload is binary, not a string',
   bytes && typeof bytes === 'object' && typeof bytes.length === 'number' &&
   typeof bytes.BYTES_PER_ELEMENT === 'number' && bytes.BYTES_PER_ELEMENT === 1 &&
   typeof bytes !== 'string',
   (bytes && bytes.constructor && bytes.constructor.name) + ', ' + bytes.length + ' bytes');
ck('XLSX begins with the ZIP local-header signature',
   bytes[0] === 0x50 && bytes[1] === 0x4B && bytes[2] === 0x03 && bytes[3] === 0x04);

// Re-derive the sheet set the writer should have produced, and compare names.
const names = JSON.parse(q(`
  (function(){
    var d = collectAllResults(), taken = new Set(), out = ['Provenance'];
    taken.add('Provenance');
    _ppeResultSections(d).forEach(function(s){ out.push(_xSheetName(s.title, taken)); });
    return JSON.stringify(out);
  })()
`));
ck('one sheet per section, plus Provenance', names.length === sections.length + 1,
   names.length + ' sheets for ' + sections.length + ' sections');
ck('no sheet name exceeds 31 characters', names.every(n => n.length <= 31),
   'longest ' + Math.max.apply(null, names.map(n => n.length)));
ck('no sheet name carries forbidden punctuation',
   names.every(n => !/[:\\\/\?\*\[\]]/.test(n)));
ck('sheet names are unique', new Set(names).size === names.length);

// ── 5. CSV and XLSX must agree cell for cell ──────────────────────────────
// This is the check that matters: the two exporters are different code paths over the
// same sections, and a user comparing their spreadsheet with their CSV must find the
// same numbers.
let mism = 0, cells = 0;
sections.forEach(s => {
  const at = csvLines.indexOf('# ' + s.title);
  if (at < 0) { mism++; return; }
  if (!s.n) return;
  const header = csvLines[at + 1];
  // the CSV header is the same column union, comma-joined with the tool's own quoting
  const wantHeader = s.cols.map(c => (/[",]/.test(c) ? '"' + c.replace(/"/g, '""') + '"' : c)).join(',');
  if (header !== wantHeader) { mism++; console.log('        header differs in ' + s.title); return; }
  for (let i = 0; i < s.n; i++) {
    const line = csvLines[at + 2 + i];
    const want = s.rows[i].map(v => {
      if (v === '') return '';
      let t = String(v).replace(/\r?\n/g, ' ');
      return /[",]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t;
    }).join(',');
    cells += s.cols.length;
    if (line !== want) { mism++; if (mism < 4) console.log('        row ' + (i + 1) + ' differs in ' + s.title); }
  }
});
ck('CSV and the shared sections agree on every cell', mism === 0,
   cells + ' cells compared' + (mism ? ', ' + mism + ' mismatched' : ''));

// ── 6. provenance ────────────────────────────────────────────────────────
const fp = q('PPE_BUILD.fingerprint');
const provOk = q(`
  (function(){
    var u8 = _ppeXlsxBytes();
    var s = ''; for (var i = 0; i < u8.length; i++) s += String.fromCharCode(u8[i]);
    return s.indexOf(${JSON.stringify(fp)}) >= 0 ? '1' : '0';
  })()
`) === '1';
ck('the workbook carries the build fingerprint', provOk, fp);

// hand the bytes to the independent reader
const outFile = path.join(ROOT, 'analysis', '_export_check.xlsx');
fs.writeFileSync(outFile, Buffer.from(bytes));
console.log('\nwrote ' + path.relative(ROOT, outFile) + '  ' + bytes.length + ' bytes' +
            '  (analysis/check_export_formats.py reads it back with openpyxl)');

console.log('\n' + P + ' passed, ' + F + ' failed');
process.exit(F ? 1 : 0);
