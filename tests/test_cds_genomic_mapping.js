// CDS-to-genomic mapping: the step that turns a coding position from Module 1 into the
// genomic coordinate every pegRNA component is then built around.
//
// WHY THIS TEST EXISTS. swAlign() filled three matrices (H, E, F) but recorded a single
// pointer per cell, over H, and the traceback walked it with no memory of which matrix it
// was in: a gap closed as soon as the next cell's H pointer read "diagonal", even though
// the recurrence that produced the score had kept it open. The score was never affected —
// on the shipped demo the shredded path and the true path both score 318.48 — but the
// reconstructed alignment came back as dozens of one- and two-base blocks scattered
// through the introns, and the coordinate walked through it was wrong: CDS 45 mapped to
// genomic 172 instead of 163 on the demo gene, and +996 nt out on a 600 nt intron. A
// construct built from that design installs the edit in the wrong codon.
//
// Nothing in the suite exercised the aligner, which is why it survived. These checks are
// written against exon structures that are known by construction, so the expected
// coordinate is arithmetic, not another alignment's opinion.
const { ctx } = require('./probe.js');
const vm = require('vm');
const run = (e, a) => { ctx.__a = a; return vm.runInContext(e, ctx, { timeout: 60000 }); };

let P = 0, F = 0;
const ck = (n, c, d) => { c ? P++ : F++; console.log((c ? '  PASS  ' : '* FAIL *') + ' ' + n.padEnd(58) + (d || '')); };

// Deterministic filler, so a failure is reproducible.
let _s = 42;
const rnd = n => { let o = ''; for (let i = 0; i < n; i++) { _s = (_s * 1103515245 + 12345) & 0x7fffffff; o += 'ACGT'[_s % 4]; } return o; };

const CDS = 'ATGGCGACCGTCAAGCTGCACAACGACTTCAAGCGCATCGCCGAGCTGCGCAAGACCCACATCGAGGTCGTGG' +
            'ACGCGATCAAGCAGCTGCCGATCGAGAACATCGACCTGGACGAGTTCAAGAACAAGGACCTGACCGTCAACGT' +
            'CAAGAAGGCGCTGCAG';
const E1 = CDS.slice(0, 58), E2 = CDS.slice(58, 117), E3 = CDS.slice(117);

// Exon blocks exactly as the interface derives them from the returned alignment.
function blocks(r) {
  let g = r.genomicStart, c = 0; const out = []; let cur = null;
  for (let k = 0; k < r.alignedRef.length; k++) {
    const a = r.alignedRef[k], q = r.alignedQuery[k];
    if (a !== '-' && q !== '-') { g++; c++; if (!cur) cur = [g, g, c, c]; else { cur[1] = g; cur[3] = c; } }
    else if (q === '-') { g++; if (cur) { out.push(cur); cur = null; } }
    else { c++; if (cur) { out.push(cur); cur = null; } }
  }
  if (cur) out.push(cur);
  return out;
}
const mapCds = (r, pos) => {
  for (const [gs, , cs, ce] of blocks(r)) if (cs <= pos && pos <= ce) return gs + (pos - cs);
  return null;
};
const align = (g, q) => run('swAlign(__a.g, __a.q)', { g, q });

// ── 1. the gene that ships with the tool ────────────────────────────────────
// Three exons, two canonical GT..AG introns. Verified here by exact substring match,
// independently of any alignment, so the expected coordinate cannot drift with the aligner.
const DEMO = 'TAATACGACTCACTATAGGGTTATCGATCGATCGATCGCTAGCGCTAGCTAGCTAGCTAGCTAGCTAGCATGCATGCGAATCGATCG' +
             'TTGACCGTAACGATCGTAACGATCGTATCGAATGGCGACCGTCAAGCTGCACAACGACTTCAAGCGCATCGCCGAGCTGCGCAAGAC' +
             'CCGTAAGTATCGATCGATCGATCGATCGATCGATCGATCAGACATCGAGGTCGTGGACGCGATCAAGCAGCTGCCGATCGAGAACAT' +
             'CGACCTGGACGAGGTAAGTCGATCGATCGATCGATCGATCGATCGATCAGTTCAAGAACAAGGACCTGACCGTCAACGTCAAGAAGG' +
             'CGCTGCAGTGAAATCGATCGATCGATCGATCGCTAGCTAGCTAGCTAGCATGCATGCGAATCGATCGTTGACCGTAACGATCGTAAC' +
             'GATCGTATCGAATCGATCGATCGATCGATCGCTAGCTAGCTAGCTA';
ck('demo gene: exon 1 is an exact substring', DEMO.slice(118, 176) === CDS.slice(0, 58));
ck('demo gene: exon 2 is an exact substring', DEMO.slice(215, 274) === CDS.slice(58, 117));
ck('demo gene: exon 3 is an exact substring', DEMO.slice(311, 356) === CDS.slice(117, 162));
ck('demo gene: both introns are GT..AG',
   DEMO.slice(176, 178) === 'GT' && DEMO.slice(213, 215) === 'AG' &&
   DEMO.slice(274, 276) === 'GT' && DEMO.slice(309, 311) === 'AG');

{
  const r = align(DEMO, CDS), b = blocks(r);
  ck('demo gene aligns as 3 blocks, not a shredded path', b.length === 3, b.length + ' blocks');
  ck('demo gene: first block is the whole of exon 1',
     b[0] && b[0][0] === 119 && b[0][1] === 176 && b[0][2] === 1 && b[0][3] === 58,
     b[0] ? 'genomic ' + b[0][0] + '-' + b[0][1] + ' / cds ' + b[0][2] + '-' + b[0][3] : '');
  // Exons 2 and 3: the gap on either side of them can sit in several equal-scoring
  // places, so these also check that the intron was snapped to its GT..AG boundary.
  ck('demo gene: second block is the whole of exon 2',
     b[1] && b[1][0] === 216 && b[1][1] === 274 && b[1][2] === 59 && b[1][3] === 117,
     b[1] ? 'genomic ' + b[1][0] + '-' + b[1][1] + ' / cds ' + b[1][2] + '-' + b[1][3] : '');
  ck('demo gene: third block is the whole of exon 3',
     b[2] && b[2][0] === 312 && b[2][1] === 356 && b[2][2] === 118 && b[2][3] === 162,
     b[2] ? 'genomic ' + b[2][0] + '-' + b[2][1] + ' / cds ' + b[2][2] + '-' + b[2][3] : '');
  ck('demo gene: CDS 45 maps to genomic 163', mapCds(r, 45) === 163, 'got ' + mapCds(r, 45));
  ck('demo gene: CDS 117, the last base of exon 2, maps to genomic 274',
     mapCds(r, 117) === 274, 'got ' + mapCds(r, 117));
  ck('demo gene: CDS 118, the first base of exon 3, maps to genomic 312',
     mapCds(r, 118) === 312, 'got ' + mapCds(r, 118));
  ck('demo gene: CDS 1 maps to genomic 119', mapCds(r, 1) === 119, 'got ' + mapCds(r, 1));
  ck('demo gene: CDS 162 maps to genomic 356', mapCds(r, 162) === 356, 'got ' + mapCds(r, 162));
}

// ── 2. introns of several lengths, in sequence that is not repetitive ───────
for (const L of [40, 120, 600, 2000]) {
  const lead = rnd(100);
  const g = lead + E1 + 'GT' + rnd(L - 4) + 'AG' + E2 + 'GT' + rnd(L - 4) + 'AG' + E3 + rnd(80);
  const r = align(g, CDS), b = blocks(r);
  ck(`${L} nt introns: 3 blocks`, b.length === 3, b.length + ' blocks');
  ck(`${L} nt introns: CDS 45 -> genomic ${100 + 45}`, mapCds(r, 45) === 145, 'got ' + mapCds(r, 45));
  ck(`${L} nt introns: CDS 120 lands in exon 3`,
     mapCds(r, 120) === 100 + 58 + L + 59 + L + 3, 'got ' + mapCds(r, 120));
}

// ── 3. an intronless input must not grow gaps ───────────────────────────────
{
  const g = rnd(100) + CDS + rnd(80);
  const r = align(g, CDS), b = blocks(r);
  ck('no intron: a single block', b.length === 1, b.length + ' blocks');
  ck('no intron: CDS 45 -> genomic 145', mapCds(r, 45) === 145, 'got ' + mapCds(r, 45));
}

// ── 4. the case the DP is kept for: a CDS carrying variants ─────────────────
// A user's CDS differs from the reference gene by the very edits they intend to make.
{
  const v = CDS.split(''); v[10] = 'A'; v[70] = 'T'; v[130] = 'G';
  const g = rnd(100) + E1 + 'GT' + rnd(116) + 'AG' + E2 + 'GT' + rnd(116) + 'AG' + E3 + rnd(80);
  const r = align(g, v.join('')), b = blocks(r);
  ck('CDS with 3 substitutions: 3 blocks', b.length === 3, b.length + ' blocks');
  ck('CDS with 3 substitutions: CDS 45 -> genomic 145', mapCds(r, 45) === 145, 'got ' + mapCds(r, 45));
}

// ── 5. the k-mer path, above the DP's size limit ────────────────────────────
// It must be right when it answers, and refuse rather than answer with shifted
// coordinates when the seed chain cannot account for every CDS base.
{
  const pad = 400000;
  const g = rnd(pad) + E1 + 'GT' + rnd(116) + 'AG' + E2 + 'GT' + rnd(116) + 'AG' + E3 + rnd(80);
  const r = align(g, CDS);
  ck('400 kb gene uses the k-mer mapper', r.method === 'kmer-anchored', r.method);
  ck('400 kb gene: CDS 45 -> genomic ' + (pad + 45), mapCds(r, 45) === pad + 45, 'got ' + mapCds(r, 45));

  const v = CDS.split(''); v[10] = 'A'; v[70] = 'T'; v[130] = 'G';
  const r2 = align(g, v.join(''));
  const m2 = mapCds(r2, 45);
  ck('400 kb gene, CDS with substitutions: refused, not mis-mapped',
     r2.method !== 'kmer-anchored' || m2 === pad + 45,
     r2.method + ', CDS 45 -> ' + m2);
}

console.log(`\n${P} passed, ${F} failed`);
process.exit(F ? 1 : 0);
