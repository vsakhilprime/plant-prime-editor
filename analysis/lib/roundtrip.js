// roundtrip.js — building a cloning product from the emitted primers, and cutting it back out.
//
// WHY THIS IS A MODULE. tests/test_primer_roundtrip.js has done this since it was written:
// build the overlap-extension product from the primers the tool actually emits, digest it
// in silico with the vector's own enzyme, and check the released fragment carries the
// overhangs the vector declares. It exists because P3 was once wrong in three independent
// ways at once — complemented recognition site, complemented overhang, enzyme taken from
// the strategy rather than the vector — none of which reading the sequence would catch.
//
// Reviewer 2 (point 9) asked for the expected assembled sequences and a demonstration that
// the primers reconstruct them. That is the same computation, reported rather than merely
// asserted. Reimplementing it beside the test would create exactly the drift this deposit
// keeps finding — a supplementary table and a test that agree until one of them is edited —
// so the test and the reporter now share this file and cannot disagree.
//
// Nothing here reads the tool; callers pass in what the tool emitted.

const ENZ = { BsaI: ['GGTCTC', 1, 5], BsmBI: ['CGTCTC', 1, 5],
              Esp3I: ['CGTCTC', 1, 5], BbsI: ['GAAGAC', 2, 6] };

const rc = s => s.split('').reverse()
  .map(c => ({ A: 'T', T: 'A', G: 'C', C: 'G', N: 'N' }[c] || c)).join('');

// Every fragment between consecutive Type IIS cuts, with the single-stranded overhang each
// end carries and which way the two sites face. `dirs` of '+-' means they cut inward, which
// is what releases an insert; anything else means the product cannot be excised.
function digest(top, enz) {
  const spec = ENZ[enz === 'Esp3I' ? 'BsmBI' : enz];
  if (!spec) throw new Error('unknown enzyme: ' + enz);
  const [rec, n1, n2] = spec;
  const cuts = [];
  let m, re = new RegExp(rec, 'g');
  while ((m = re.exec(top))) cuts.push({ site: m.index, top: m.index + rec.length + n1,
                                         bot: m.index + rec.length + n2, dir: '+' });
  re = new RegExp(rc(rec), 'g');
  while ((m = re.exec(top))) cuts.push({ site: m.index, top: m.index - n2,
                                         bot: m.index - n1, dir: '-' });
  cuts.sort((a, b) => a.top - b.top);
  if (cuts.length < 2) return null;
  const out = [];
  for (let i = 0; i + 1 < cuts.length; i++) {
    out.push({
      left:  top.slice(cuts[i].top, cuts[i].bot),
      body:  top.slice(cuts[i].bot, cuts[i + 1].top),
      right: rc(top.slice(cuts[i + 1].top, cuts[i + 1].bot)),
      dirs:  cuts[i].dir + cuts[i + 1].dir,
      from:  cuts[i].top, to: cuts[i + 1].bot,
      leftSite: cuts[i].site, rightSite: cuts[i + 1].site,
    });
  }
  return out;
}

// Reconstruct the overlap-extension product from P1 and P3 around the guide core.
//
// `vec3p` marks the three acceptors that already carry the linker, tevopreQ1 and the Pol III
// terminator: for those the insert stops at the PBS, and reconstructing it with a terminator
// it does not have is how a product can look right and be 6 nt long in the wrong place.
function buildCore(o) {
  const spacerFP = (o.spacer[0] === 'G' ? '' : 'G') + o.spacer;
  const isTevo = !o.vec3p && ['PE2max', 'ePPE', 'PPE', 'ePPE3'].indexOf(o.peSystem) >= 0;
  return {
    spacerFP,
    isTevo,
    seq: spacerFP + o.scaffold + o.rt + o.pbs +
         (isTevo ? (o.linker + o.tevo) : '') + (o.vec3p ? '' : o.polyT),
  };
}

function buildProduct(o) {
  const core = buildCore(o);
  const tailMark = o.vec3p ? o.pbs : o.polyT;
  const p1Tail = o.p1.slice(0, Math.max(0, o.p1.indexOf(core.spacerFP)));
  const p3top = rc(o.p3);
  const k = p3top.lastIndexOf(tailMark);
  const p3Tail = k >= 0 ? p3top.slice(k + tailMark.length) : '';
  return {
    product: p1Tail + core.seq + p3Tail,
    core: core.seq,
    isTevo: core.isTevo,
    spacerFP: core.spacerFP,
    p1Tail,
    p3Tail,
    coreStart: p1Tail.length,
    coreEnd: p1Tail.length + core.seq.length,
  };
}

// The whole question in one call: does the product the primers make release an insert with
// the overhangs this vector declares?
function excise(o) {
  const built = buildProduct(o);
  const frags = digest(built.product, o.enzyme);
  if (!frags) return Object.assign(built, { ok: false, why: 'no usable ' + o.enzyme + ' pair in the product' });
  const ins = frags.find(f => f.body.indexOf(o.spacer) >= 0);
  if (!ins) return Object.assign(built, { ok: false, why: 'the spacer-bearing fragment is not released' });
  const problems = [];
  if (ins.left !== o.oh5) problems.push('left overhang ' + ins.left + ' != declared ' + o.oh5);
  if (ins.right !== o.oh3) problems.push('right overhang ' + ins.right + ' != declared ' + o.oh3);
  if (ins.dirs !== '+-') problems.push('sites face ' + ins.dirs + ', must be +- to cut inward');
  return Object.assign(built, {
    ok: problems.length === 0, why: problems.join('; '),
    fragment: ins, nFragments: frags.length,
  });
}

module.exports = { ENZ, rc, digest, buildCore, buildProduct, excise };
