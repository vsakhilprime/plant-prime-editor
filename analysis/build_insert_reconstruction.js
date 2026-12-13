// build_insert_reconstruction.js
//
// Supplementary Table S8 / Figure S4 — the expected assembled insert, and the
// demonstration that the emitted primers reconstruct it.
//
// Reviewer 2, point 9: "The authors should provide representative examples showing the
// expected final assembled sequences and demonstrate that the software-generated primers
// can reconstruct those final constructs correctly."
//
// This runs the tool's real runPrimerDesign for a representative design in every profiled
// vector, then for each one reports:
//
//   * the complete expected assembled insert, written out in full;
//   * where each emitted primer sits on it, and in which orientation;
//   * the Type IIS sites the primers add, and the four-base overhangs the digest releases,
//     compared against the overhangs the vector record declares;
//   * that the insert excises cleanly — one spacer-bearing fragment, sites facing inward.
//
// The reconstruction and the digest are NOT implemented here. They come from
// analysis/lib/roundtrip.js, which tests/test_primer_roundtrip.js has used since this was
// a test rather than a table, so the supplementary item and the test are the same
// computation and cannot drift. Injecting a complemented BsaI recognition site into that
// module fails 15 of the test's 27 cases, which is what makes this a demonstration rather
// than a restatement.
//
// WHAT THIS IS NOT. Every construct here is computational. No plasmid in this study was
// assembled at the bench, and a reconstruction that cuts correctly in silico is evidence
// that the primers encode the intended junctions, not that the clone works.
//
// Run:  node analysis/build_insert_reconstruction.js [--json out.json]

const vm = require('vm'), fs = require('fs'), path = require('path');
const ROOT = path.resolve(__dirname, '..');
process.env.PPE_HTML = process.env.PPE_HTML || (ROOT + '/plant_prime_editor_v1.0.html');
const { ctx } = require(path.join(ROOT, 'tests', 'lib', 'load_tool.js'));
const q = e => vm.runInContext(e, ctx, { timeout: 20000 });
const { rc, excise } = require(path.join(__dirname, 'lib', 'roundtrip.js'));

const FP = q('(typeof PPE_BUILD!=="undefined"&&PPE_BUILD.fingerprint)||"unknown"');

// The worked example this paper runs on, so the table shows the design the rest of the
// figures show rather than a sequence invented for the table.
const W = JSON.parse(fs.readFileSync(path.join(__dirname, 'worked_example.json'), 'utf8'));
const SEQ = fs.readFileSync(path.join(ROOT, W.sequence_file), 'utf8').trim();

const built = JSON.parse(q(`
  (function(){
    var e  = [{ genomicPos: ${W.edit_pos0}, type:'SNP', ref: ${JSON.stringify(SEQ[W.edit_pos0])}, alt: ${JSON.stringify(W.edit_to)} }];
    var all = findSpacers(${JSON.stringify(SEQ)}, 'NGG', 20, ${W.edit_pos0}, e);
    var i = all.findIndex(function(s){ return s.spacer === ${JSON.stringify(W.spacer)}; });
    if (i < 0) throw new Error('worked-example spacer not among the candidates');
    var sp = all[i];
    var pb = genPBS(${JSON.stringify(SEQ)}, sp.nickPosGenomic, sp.strand, ${W.pbs_min}, ${W.pbs_max}, sp.spacer);
    var rt = genRT(${JSON.stringify(SEQ)}, sp.nickPosGenomic, e, sp.strand, ${W.rt_min}, ${W.rt_max}, sp.spacer, pb[0].seq);
    var nk = genNickSgRNA(${JSON.stringify(SEQ)}, sp.nickPosGenomic, sp.strand, e, 'NGG', 20) || [];
    return JSON.stringify({ spacer: sp.spacer, pbs: pb[0].seq, rt: rt[0].seq,
                     nick: nk.length ? nk[0].spacer : null });
  })()
`));

const SCAF = q('M3_SCAFFOLD'), POLYT = q('POLY_T_TERM'), TEVO = q('TEVO_preQ1');
const V = JSON.parse(q(`JSON.stringify(VECTORS.map(function(v){return {
  id:v.id, name:v.name, enzyme:v.enzyme, recog:v.enzyme_recog, offset:v.enzyme_cut_offset,
  oh5:v.overhang_5, oh3:v.overhang_3, pe:v.peSystems||[],
  supplies3:!!v.supplies_3prime, plant:v.plant };}))`));

function design(vecId, pe) {
  vm.runInContext(`
    selectedVec = VECTORS.find(function(v){ return v.id === ${JSON.stringify(vecId)}; });
    m2Data = { peSystem: ${JSON.stringify(pe)},
      spacer:{spacer:${JSON.stringify(built.spacer)}},
      rt:{seq:${JSON.stringify(built.rt)}}, pbs:{seq:${JSON.stringify(built.pbs)}},
      selectedNick:${built.nick ? `{spacer:${JSON.stringify(built.nick)},strand:'+'}` : 'null'},
      nickSgRNAs:${built.nick ? `[{spacer:${JSON.stringify(built.nick)},strand:'+'}]` : '[]'} };
    window._m3EditableSeqs = null; allPrimers.length = 0; selectedCloningStrategy = 'gg';
    try { runPrimerDesign(); } catch (e) { globalThis.__err = e.message; }
  `, ctx);
  const err = q('typeof __err !== "undefined" ? __err : ""');
  vm.runInContext('delete globalThis.__err;', ctx);
  const primers = JSON.parse(q(
    'JSON.stringify(allPrimers.map(function(p){return {name:p.name,seq:p.seq,role:p.role||"",len:(p.seq||"").length};}))'));
  return { err, primers };
}

const out = [];
let ok = 0, bad = 0;

V.forEach(v => {
  const pe = v.pe.indexOf('PE2') >= 0 ? 'PE2' : (v.pe[0] || 'PE2');
  const { err, primers } = design(v.id, pe);
  if (err) { console.log('  SKIP  %s: runPrimerDesign threw -> %s', v.id, err); bad++; return; }
  const get = n => { const p = primers.find(x => (x.name || '').indexOf(n) === 0);
                     return p ? p.seq.toUpperCase().replace(/[^ACGTN]/g, '') : null; };
  const p1 = get('P1'), p3 = get('P3');
  if (!p1 || !p3) { console.log('  SKIP  %s: no P1/P3 emitted', v.id); bad++; return; }

  const linker = q('m3_linker') || 'GCAAAAAAA';
  const r = excise({
    spacer: built.spacer, rt: built.rt, pbs: built.pbs, peSystem: pe,
    vec3p: v.supplies3, scaffold: SCAF, polyT: POLYT, tevo: TEVO, linker,
    p1, p3, enzyme: v.enzyme, oh5: v.oh5, oh3: v.oh3,
  });

  // where each primer sits on the reconstructed product
  const placed = primers.map(p => {
    const s = p.seq.toUpperCase().replace(/[^ACGTN]/g, '');
    let at = r.product.indexOf(s), strand = '+';
    if (at < 0) { at = r.product.indexOf(rc(s)); strand = '-'; }
    return { name: p.name, role: p.role, length: s.length, strand: at >= 0 ? strand : null,
             start: at >= 0 ? at + 1 : null, end: at >= 0 ? at + s.length : null,
             anneals: at >= 0, seq: s };
  });

  const rec = {
    vector: v.id, vector_name: v.name, plant: v.plant, pe_system: pe,
    enzyme: v.enzyme, recognition_site: v.recog, cut_offset: v.offset,
    supplies_3prime: v.supplies3,
    expected_insert: r.core,
    expected_insert_nt: r.core.length,
    assembled_product: r.product,
    assembled_product_nt: r.product.length,
    components: {
      spacer_with_pol3_start: r.spacerFP, scaffold_nt: SCAF.length,
      rt_template: built.rt, pbs: built.pbs,
      linker: r.isTevo ? linker : null, tevopreQ1: r.isTevo ? TEVO : null,
      poly_t_terminator: v.supplies3 ? null : POLYT,
    },
    primers: placed,
    digest: {
      fragments: r.nFragments,
      released_left_overhang: r.fragment ? r.fragment.left : null,
      released_right_overhang: r.fragment ? r.fragment.right : null,
      declared_left_overhang: v.oh5, declared_right_overhang: v.oh3,
      sites_face: r.fragment ? r.fragment.dirs : null,
      fragment_nt: r.fragment ? r.fragment.body.length : null,
    },
    reconstructs_correctly: r.ok,
    problem: r.ok ? null : r.why,
  };
  out.push(rec);
  r.ok ? ok++ : bad++;
  // Node's console.log has no printf padding -- %-24s is literal there, which is how an
  // earlier version of this line printed its own format string instead of the data.
  const pad = (x, n) => String(x).padEnd(n);
  console.log('  ' + (r.ok ? ' ok  ' : 'FAIL ') + pad(v.id, 24) + pad(v.enzyme, 7) +
    'insert ' + String(r.core.length).padStart(4) + ' nt   product ' +
    String(r.product.length).padStart(4) + ' nt   overhangs ' +
    rec.digest.released_left_overhang + '/' + rec.digest.released_right_overhang +
    ' (declared ' + v.oh5 + '/' + v.oh3 + ')' + (r.ok ? '' : '  ' + r.why));
});

const payload = {
  generated_by: 'analysis/build_insert_reconstruction.js',
  build_fingerprint: FP,
  worked_example: { locus: W.locus, spacer: built.spacer, pbs: built.pbs, rt: built.rt },
  shared_with: 'tests/test_primer_roundtrip.js via analysis/lib/roundtrip.js',
  caveat: 'Every construct here is computational. No plasmid in this study was assembled ' +
          'at the bench; a reconstruction that cuts correctly in silico shows the primers ' +
          'encode the intended junctions, not that the clone works.',
  vectors_reconstructed: ok, vectors_failed: bad,
  records: out,
};
const jf = process.argv.indexOf('--json');
const dest = jf >= 0 && process.argv[jf + 1] ? process.argv[jf + 1]
                                             : path.join(__dirname, 'insert_reconstruction.json');
fs.writeFileSync(dest, JSON.stringify(payload, null, 1));
console.log('\n%d of %d vectors reconstruct and excise correctly', ok, ok + bad);
console.log('wrote %s', path.relative(ROOT, dest));
if (bad) process.exit(1);
