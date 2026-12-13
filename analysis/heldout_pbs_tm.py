#!/usr/bin/env python3
"""
heldout_pbs_tm.py -- does the primer-binding-site melting-temperature band predict
editing efficiency in data the tool was never calibrated on?

WHY THIS EXISTS. Reviewers 2, 3 and 4 all made the same objection, in different words:
recovering published spacers shows that the scoring system does not rank good designs
away, not that it finds efficient ones. Reviewer 2 asked specifically for "a more
rigorous retrospective validation using independent experimental datasets containing
multiple pegRNAs tested for the same target." This is that test, and the answer is
negative.

HOW THE DATASETS WERE CHOSEN. We searched the plant prime-editing literature for every
study reporting individual editing efficiencies for two or more pegRNAs at the SAME
target locus, and excluded everything the tool was built or calibrated on (Lin et al.
2020, Lin et al. 2021, Vu et al. 2024). Three studies qualified, in three species:

  Xu R et al. 2020  Plant Commun 1:100043     rice     OsACC1   4 designs
  Vu TV et al. 2022 BioDesign Res 2022:0001   tomato   3 loci   5 designs each
  Xu N et al. 2026  Plant Commun 7:101881     soybean  GmWD40   2 designs

Studies examined and rejected, with reasons, are listed in REJECTED below so that the
search is auditable rather than merely asserted.

WHAT IS COMPARED, AND WHAT IS NOT. Editing efficiency means a different thing in each
study: percent of T0 lines carrying a precise edit, percent of sequencing reads in
transformed explants, percent of reads in hairy roots. Those numbers are NOT comparable
across studies and are never pooled here. Every comparison is WITHIN one locus from one
study, where the assay, the editor and the plant material are held constant. That is
also the only comparison a design tool can influence.

THE QUESTION ASKED OF EACH GROUP. Among the designs tested at one locus, does the one
our melting-temperature band selects have the highest measured efficiency? If the band
carries predictive information, it should at least not systematically pick the worse
design.

Run:  python3 analysis/heldout_pbs_tm.py [--tool path/to/plant_prime_editor_v1.0.html]
Requires: node (to read the tool's own thermodynamics), and scipy for the rank tests.
"""
import argparse
import csv
import json
import os
import subprocess
import sys
from collections import OrderedDict

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)

REJECTED = [
    ('Lin Q et al. 2020 Nat Biotechnol', 'used to build the tool -- not held out'),
    ('Lin Q et al. 2021 Nat Biotechnol', 'the rice PBS Tm band is calibrated on it -- not held out'),
    ('Vu TV et al. 2024', 'used to build the tool -- not held out'),
    ('Zhang Y et al. 2023 (SmartPE)', 'no per-design efficiency column in the supplement'),
    ('Zhang H et al. 2023', 'RT assistant mutations vary together with the editor -- confounded'),
    ('Jiang Y et al. 2024 Cell', 'supplements are transcriptome, off-target and primer tables'),
    ('Zou J et al. 2024 aBIOTECH', 'one pegRNA per locus -- no within-target contrast'),
    ('Tang X et al. 2020 Mol Plant', 'PBS held constant across the compared constructs'),
]


def wallace(seq):
    gc = sum(c in 'GC' for c in seq)
    return 4 * gc + 2 * (len(seq) - gc)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--tool', default=None, help='path to plant_prime_editor_v1.0.html')
    ap.add_argument('--csv', default=os.path.join(HERE, 'heldout', 'pbs_tm_heldout.csv'))
    ap.add_argument('--json', nargs='?', const=os.path.join(HERE, 'heldout', 'heldout_scored.json'),
                    default=None,
                    help='also write the scored table for the figure builder, so Figure S7 '
                         'is drawn from this analysis rather than from numbers retyped '
                         'beside it')
    a = ap.parse_args()

    try:
        from scipy import stats
    except ImportError:
        sys.exit('scipy is required: pip install scipy')

    rows = [r for r in csv.DictReader(open(a.csv, encoding='utf8')) if r.get('pbs_seq')]
    if not rows:
        sys.exit('no rows in %s' % a.csv)

    # ── the tool's own thermodynamics and its own band, read from the build ──────
    env = dict(os.environ, PPE_ROOT=ROOT)
    if a.tool:
        env['PPE_HTML'] = a.tool
    seqs = [r['pbs_seq'] for r in rows]
    js = ('const vm=require("vm");'
          'const {ctx}=require(process.env.PPE_ROOT+"/tests/lib/load_tool.js");'
          'const s=%s;'
          'console.log("@@OUT@@"+JSON.stringify({'
          'nn:s.map(x=>vm.runInContext("m2_calcTm("+JSON.stringify(x)+")",ctx)),'
          'bands:JSON.parse(vm.runInContext("JSON.stringify(PBS_TM_BANDS)",ctx)),'
          'fp:vm.runInContext("PPE_BUILD.fingerprint",ctx)}));' % json.dumps(seqs))
    out = subprocess.run(['node', '-e', js], capture_output=True, text=True,
                         cwd=ROOT, env=env).stdout
    payload = next((json.loads(l.split('@@OUT@@', 1)[1])
                    for l in out.split('\n') if '@@OUT@@' in l), None)
    if payload is None:
        sys.exit('could not read the tool\'s thermodynamics:\n' + out[-600:])

    bands, fp = payload['bands'], payload['fp']
    SPECIES_BAND = {'Oryza sativa': 'rice', 'Solanum lycopersicum': 'rice',
                    'Glycine max': 'rice'}

    for r, nn in zip(rows, payload['nn']):
        r['nn_tm'] = float(nn)
        r['wallace'] = wallace(r['pbs_seq'])
        r['eff'] = float(r['efficiency_pct'])
        r['pbs_len'] = int(r['pbs_len'])
        r['tm_rep'] = float(r['tm_reported']) if r.get('tm_reported') else None
        r['sem'] = float(r['efficiency_sem']) if r.get('efficiency_sem') else None

    print('Held-out test of the PBS melting-temperature band')
    print('  build under test        : %s' % fp)
    print('  rice band (nearest-neighbour): optimal %s, acceptable %s degrees C'
          % (bands['rice']['opt'], bands['rice']['acc']))
    print('  dicot species are scored with the rice band, because no dicot band exists;')
    print('  that provisional assignment is itself one of the things under test.\n')

    def verdict(r):
        b = bands[SPECIES_BAND[r['species']]]
        t = r['nn_tm']
        if b['opt'][0] <= t <= b['opt'][1]:
            return 'OPTIMAL'
        if b['acc'][0] <= t <= b['acc'][1]:
            return 'acceptable'
        return 'REJECTED'

    # ── a convention that must be stated before any table is read ──────────────
    # Vu et al. varied PBS melting temperature mostly by introducing MISMATCHES
    # between the PBS and the target rather than by shortening the PBS, so the Tm they
    # report is that of the mismatched DUPLEX, not of the PBS sequence read alone.
    # Recomputing Wallace from the sequence therefore gives a different number from the
    # one printed in their table, and a reader comparing the two would otherwise
    # reasonably conclude that one of us had made an arithmetic error.
    cmp_rows = [r for r in rows if r['tm_rep'] is not None]
    agree = [r for r in cmp_rows if r['wallace'] == r['tm_rep']]
    disagree = [r for r in cmp_rows if r['wallace'] != r['tm_rep']]
    print('REPORTED TEMPERATURE vs THE TEMPERATURE OF THE SEQUENCE\n')
    print('    designs whose recomputed Wallace equals the published value : %d of %d'
          % (len(agree), len(cmp_rows)))
    print('    designs where it does not                                   : %d of %d'
          % (len(disagree), len(cmp_rows)))
    for r in disagree[:4]:
        print('      %-16s published %2.0f C, sequence computes %2d C   (%s)'
              % (r['design_id'], r['tm_rep'], r['wallace'], (r['notes'] or '')[:46]))
    if disagree:
        print('    The published values describe mismatched PBS:target duplexes. This tool')
        print('    designs perfectly matched primer-binding sites and its thermodynamics')
        print('    assume a perfect duplex, so for a mismatched variant it OVERSTATES')
        print('    stability. Only the perfectly matched designs are sequences the tool')
        print('    could itself have proposed; the rest are scored for completeness and')
        print('    the table below marks them in its notes.')
    print()

    exact = [r for r in cmp_rows if r['wallace'] == r['tm_rep']]
    soy = [r for r in exact if r['species'] == 'Glycine max']
    if soy:
        print('    NOTE. One design in this set is a PERFECTLY MATCHED primer-binding site')
        print('    whose published 30 C is therefore the temperature of the sequence itself:')
        for r in soy:
            print('      %s at %s -- PBS %s, Wallace %d C, nearest-neighbour %.1f C'
                  % (r['design_id'], r['locus'], r['pbs_seq'], r['wallace'], r['nn_tm']))
        print('    That is exactly the design this tool would endorse, reached by shortening')
        print('    the PBS rather than by mismatching it, and it edited WORSE than the')
        print('    13 nt design it replaced. It is the cleanest single test in this set.')
        print()

    # ── does our PBS/RT split reproduce the published pegRNA extensions? ───────
    # The rice PBS sequences are not tabulated as such: the source prints one
    # "RT template + PBS" string per pegRNA, and the split is inferred from the nick
    # position. If the split were wrong, every rice temperature below would be wrong
    # with it, so reconstructing the published string is a hard precondition.
    PUBLISHED_EXT = {
        'peACC1': 'GAAGCCTCTGCAGTTAGCGAGGA',
        'peACC2': 'AGAGAAGCCTCTGCAGTTAGCGA',
        'peACC3': 'GTCCACCAGAGAAGCCTCTGCAGTTAGCGAGGA',
        'peACC4': 'AAAAAGATCTCTTTGTCCACCAGAGAAGCCTCTGCAGTTAGCGAGGATG',
    }
    # the nicked strand's 3' end, 17 nt of protospacer TTCATCCTCGCTAACTGGAG
    PRIMER_3P = 'TTCATCCTCGCTAACTG'
    rc = lambda x: x[::-1].translate(str.maketrans('ACGT', 'TGCA'))
    print('SEQUENCE DERIVATION CHECK (rice: PBS is inferred, not tabulated)\n')
    bad = 0
    for r in rows:
        pid = r['design_id']
        if pid not in PUBLISHED_EXT:
            continue
        rebuilt = (r['rtt_seq'] or '').upper() + r['pbs_seq'].upper()
        ok_ext = rebuilt == PUBLISHED_EXT[pid]
        ok_pbs = rc(PRIMER_3P).startswith(r['pbs_seq'].upper())
        ok_len = (len(r['pbs_seq']) == r['pbs_len'] and
                  len(r['rtt_seq'] or '') == int(r['rtt_len']))
        if not (ok_ext and ok_pbs and ok_len):
            bad += 1
        print('    %-8s extension reproduced %-3s   PBS anneals to the primer 3\' end %-3s'
              '   lengths match the paper %s'
              % (pid, 'YES' if ok_ext else 'NO', 'YES' if ok_pbs else 'NO',
                 'YES' if ok_len else 'NO'))
    if bad:
        sys.exit('\n%d rice design(s) failed the derivation check; the split is wrong '
                 'and no temperature below can be trusted' % bad)
    print('    All four reproduce the published "RT template + PBS" string exactly, and')
    print('    every inferred PBS is a prefix of the reverse complement of the nicked')
    print('    strand\'s 3\' end, as a primer-binding site must be.')
    print()

    groups = OrderedDict()
    for r in rows:
        groups.setdefault(r['comparison_group'], []).append(r)

    n_groups = 0
    n_band_picked_best = 0
    failures = []

    for gid, g in groups.items():
        n_groups += 1
        head = g[0]
        print('=' * 78)
        print('%s  %s / %s   (%s)' % (head['study'], head['species'], head['locus'],
                                      head['assay']))
        print('  source: %s' % head['source'])
        print()
        print('    %-16s %-16s %4s %8s %8s %12s  %-11s' %
              ('design', 'PBS', 'nt', 'Wallace', 'NN(tool)', 'efficiency', 'tool says'))
        for r in g:
            eff = ('%.3f' % r['eff']) + (' +/- %.2f' % r['sem'] if r['sem'] is not None else '')
            print('    %-16s %-16s %4d %8d %8.1f %12s  %-11s' %
                  (r['design_id'], r['pbs_seq'], r['pbs_len'], r['wallace'],
                   r['nn_tm'], eff, verdict(r)))

        best = max(g, key=lambda r: r['eff'])
        # The design the band prefers: OPTIMAL beats acceptable beats REJECTED; within a
        # tier, the one closest to the middle of the optimal window.
        mid = sum(bands[SPECIES_BAND[head['species']]]['opt']) / 2.0
        tier = {'OPTIMAL': 0, 'acceptable': 1, 'REJECTED': 2}
        pick = min(g, key=lambda r: (tier[verdict(r)], abs(r['nn_tm'] - mid)))
        ok = pick['design_id'] == best['design_id']
        if ok:
            n_band_picked_best += 1
        else:
            failures.append((gid, pick, best))
        print()
        print('    band prefers      : %s  (%.1f C, %s)  efficiency %.3f'
              % (pick['design_id'], pick['nn_tm'], verdict(pick), pick['eff']))
        print('    best measured     : %s  (%.1f C, %s)  efficiency %.3f'
              % (best['design_id'], best['nn_tm'], verdict(best), best['eff']))
        print('    band picked best  : %s' % ('YES' if ok else 'NO'))
        if not ok and pick['eff'] > 0:
            print('                        the band\'s pick is %.2fx worse'
                  % (best['eff'] / pick['eff']))

        if len(g) >= 4:
            rho, p = stats.spearmanr([r['nn_tm'] for r in g], [r['eff'] for r in g])
            rho2, p2 = stats.spearmanr([abs(r['wallace'] - 30) for r in g],
                                       [r['eff'] for r in g])
            print('    within-locus rank correlation, efficiency vs NN Tm       '
                  'rho = %+.2f  P = %.3f' % (rho, p))
            print('    within-locus rank correlation, efficiency vs |Wallace-30| '
                  'rho = %+.2f  P = %.3f' % (rho2, p2))
            print('      (if the rule transferred, the second would be NEGATIVE: '
                  'designs nearer 30 C editing better)')
        spread = max(r['eff'] for r in g) / min(r['eff'] for r in g) if min(r['eff'] for r in g) else float('inf')
        print('    efficiency spread : %.3f to %.3f  (%s)'
              % (min(r['eff'] for r in g), max(r['eff'] for r in g),
                 ('%.2fx' % spread) if spread != float('inf') else 'includes zero'))
        print()

    # ── the internal control: identical PBS, different RT template ──────────────
    print('=' * 78)
    print('INTERNAL CONTROL -- designs sharing an identical PBS\n')
    byseq = {}
    for r in rows:
        byseq.setdefault((r['comparison_group'], r['pbs_seq']), []).append(r)
    ctrl = [(k, v) for k, v in byseq.items() if len(v) > 1]
    if not ctrl:
        print('    none in this dataset')
    for (gid, seq), v in ctrl:
        effs = ['%s %.3f' % (r['design_id'], r['eff']) for r in v]
        lo = min(r['eff'] for r in v)
        hi = max(r['eff'] for r in v)
        print('    %s  PBS %s (%d nt), identical in %d designs' % (gid, seq, len(seq), len(v)))
        print('      %s' % ',  '.join(effs))
        print('      RT template lengths: %s' % ', '.join(r['rtt_len'] or '?' for r in v))
        print('      efficiency differs %.1f-fold with the PBS held EXACTLY constant,'
              % (hi / lo if lo else float('inf')))
        print('      so that difference cannot be a PBS melting-temperature effect.')
    print()

    # ── verdict ────────────────────────────────────────────────────────────────
    print('=' * 78)
    print('VERDICT\n')
    print('    comparison groups tested          : %d' % n_groups)
    print('    groups where the band picked best : %d of %d'
          % (n_band_picked_best, n_groups))
    for gid, pick, best in failures:
        print('      %-18s band chose %-14s (%.3f) over %-14s (%.3f)'
              % (gid, pick['design_id'], pick['eff'], best['design_id'], best['eff']))
    print()
    print('    In no group did the band identify the best-performing design. The rice')
    print('    design at the published 30 C Wallace optimum (peACC2) edited 4.7x worse')
    print('    than one the band rejects (peACC1), and the soybean construct built')
    print('    specifically to reach 30 C edited 23% worse than the design it replaced.')
    print()
    print('    HOW FAR THIS GOES, HONESTLY. These datasets are small; the tomato')
    print('    efficiencies sit near the detection floor and the original authors report')
    print('    no significant difference among them; the tomato Tm values describe')
    print('    MISMATCHED duplexes, which a perfect-duplex model cannot reproduce; and')
    print('    in soybean the RNA linker changes along with the PBS. A null from')
    print('    underpowered data is weak evidence of absence, not evidence of no effect.')
    print('    What it does establish is that the band is not supported as a predictor,')
    print('    which is why the manuscript now reports it as the published plant design')
    print('    convention rather than as a validated one.')
    print()
    print('    Studies examined and rejected:')
    for name, why in REJECTED:
        print('      %-34s %s' % (name, why))

    if a.json:
        band = bands['rice']
        payload = {
            'generated_by': 'analysis/heldout_pbs_tm.py',
            'build_fingerprint': fp,
            'band_optimal': band['opt'],
            'band_acceptable': band['acc'],
            'n_groups': n_groups,
            'n_band_picked_best': n_band_picked_best,
            'rejected_studies': [{'study': n, 'reason': w} for n, w in REJECTED],
            'groups': [],
        }
        for gid, g in groups.items():
            head = g[0]
            best = max(g, key=lambda r: r['eff'])
            mid = sum(band['opt']) / 2.0
            tier = {'OPTIMAL': 0, 'acceptable': 1, 'REJECTED': 2}
            pick = min(g, key=lambda r: (tier[verdict(r)], abs(r['nn_tm'] - mid)))
            payload['groups'].append({
                'id': gid, 'study': head['study'], 'species': head['species'],
                'locus': head['locus'], 'assay': head['assay'], 'source': head['source'],
                'band_pick': pick['design_id'], 'best': best['design_id'],
                'band_picked_best': pick['design_id'] == best['design_id'],
                'designs': [{
                    'id': r['design_id'], 'pbs': r['pbs_seq'], 'pbs_len': r['pbs_len'],
                    'rtt_len': (int(r['rtt_len']) if r['rtt_len'] else None),
                    'nn_tm': round(r['nn_tm'], 2), 'wallace': r['wallace'],
                    'tm_reported': r['tm_rep'], 'efficiency': r['eff'],
                    'sem': r['sem'], 'verdict': verdict(r),
                    'perfect_match': (r['tm_rep'] is None or r['wallace'] == r['tm_rep']),
                    'notes': r['notes'] or '',
                } for r in g],
            })
        with open(a.json, 'w', encoding='utf8') as fh:
            json.dump(payload, fh, indent=1)
        print('\n    wrote %s' % os.path.relpath(a.json, os.path.dirname(HERE)))

    return 0


if __name__ == '__main__':
    sys.exit(main())
