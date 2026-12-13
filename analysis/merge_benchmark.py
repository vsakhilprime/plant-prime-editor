#!/usr/bin/env python3
"""
Plant Prime Editor — assemble the canonical scored benchmark.

The rice and wheat rows and the tomato rows were scored in two passes and lived in
two files. Every statistic the manuscript reports about the benchmark must come from
one file, so this merges them.

CAUTION (25 November 2026). The two inputs are PRE-CORRECTION and nothing in this
deposit regenerates them -- they are primary files. The canonical set was corrected
downstream of this merge (the minus-strand edit-encoding repair, whose provenance lives
in the edit_from_top / edit_to_top / edit_strand_note columns) and the inputs were never
refreshed, so re-running this no longer reproduces data/benchmark_scored.csv: it reverts
it, losing those three columns, changing 54 RT templates at the edited base, and taking
the ranked count from 136 to 135. This script therefore now compares what it would write
against what is on disk and REFUSES unless --force. data/benchmark_scored.csv is, for
the moment, a primary corrected artefact rather than a derived one.

    python3 analysis/merge_benchmark.py

Reads   data/scored_rice_wheat.csv   (Lin et al. 2020, Lin et al. 2021)
        data/scored_tomato.csv       (Vu et al. 2024)
Writes  data/benchmark_scored.csv    the canonical set
        analysis/benchmark_merge.json  a record of what went in and what came out

The tomato pass carried three extra columns (n_edits, bases_validated, edit_text);
they are preserved and left empty for the rice and wheat rows rather than dropped,
so nothing scored is silently discarded.
"""
import sys as _s; _s.dont_write_bytecode = True   # a deposit should not ship __pycache__
import sys                                       # the overwrite guard below reads sys.argv
import csv, json, os, collections

HERE = os.path.dirname(os.path.abspath(__file__))
DATA = os.path.join(HERE, '..', 'data')
SRC = [
    ('rice_wheat', os.path.join(DATA, 'scored_rice_wheat.csv')),
    ('tomato',     os.path.join(DATA, 'scored_tomato.csv')),
]
OUT = os.path.join(DATA, 'benchmark_scored.csv')

parts, cols = [], []
for tag, path in SRC:
    with open(path, newline='', encoding='utf-8-sig') as fh:
        rows = list(csv.DictReader(fh))
    for r in rows:
        r['_source_pass'] = tag
    parts.append((tag, path, rows))
    for c in (rows[0].keys() if rows else []):
        if c not in cols:
            cols.append(c)
if '_source_pass' not in cols:
    cols.append('_source_pass')

merged = [r for _, _, rows in parts for r in rows]

# a pegRNA id must not appear twice
ids = collections.Counter(r.get('id', '') for r in merged)
dupes = [k for k, v in ids.items() if v > 1 and k]
if dupes:
    raise SystemExit('duplicate pegRNA ids across the two passes: %s' % dupes[:10])

# ── Would this overwrite a canonical set we cannot reproduce? ────────────────
# The two inputs are PRE-CORRECTION and nothing in the deposit regenerates them, so the
# merge stopped reproducing its own output once the benchmark was corrected downstream.
# Writing anyway reverts that correction silently -- it did, on 25 November 2026, taking
# the ranked count from 136 to 135 and failing 5 of 96 manuscript checks, with the merge
# exiting 0 throughout. Compare first, and refuse rather than revert.
def _compare_with_existing(path, cols, rows):
    if not os.path.exists(path):
        return None
    with open(path, newline='', encoding='utf-8-sig') as fh:
        old = list(csv.DictReader(fh))
    if not old:
        return None
    oldcols = list(old[0].keys())
    lost = [c for c in oldcols if c not in cols]
    byid_old = {r.get('id', ''): r for r in old}
    byid_new = {r.get('id', ''): r for r in rows}
    gone = sorted(set(byid_old) - set(byid_new))
    added = sorted(set(byid_new) - set(byid_old))
    changed = {}
    for i in set(byid_old) & set(byid_new):
        for c in oldcols:
            if c in lost:
                continue
            if str(byid_old[i].get(c, '') or '').strip() != str(byid_new[i].get(c, '') or '').strip():
                changed.setdefault(c, []).append(i)
    def _ranked(rs):
        return sum(1 for r in rs if str(r.get('published_rank_percentile', '') or '').strip())
    if not (lost or gone or added or changed):
        return None
    return {'lost_columns': lost, 'rows_removed': gone, 'rows_added': added,
            'changed': changed, 'ranked_before': _ranked(old), 'ranked_after': _ranked(rows)}


_delta = _compare_with_existing(OUT, cols, merged)
if _delta and '--force' not in sys.argv:
    print('REFUSING TO OVERWRITE %s' % os.path.relpath(OUT, os.path.dirname(HERE)))
    print()
    print('  What is on disk is not what this merge produces, so writing would revert a')
    print('  correction rather than reproduce it. The two input files are pre-correction')
    print('  and nothing in this deposit regenerates them.')
    print()
    if _delta['lost_columns']:
        print('  columns that would be LOST : %s' % ', '.join(_delta['lost_columns']))
    if _delta['rows_removed']:
        print('  rows that would disappear  : %s' % ', '.join(_delta['rows_removed'][:8]))
    if _delta['rows_added']:
        print('  rows that would appear     : %s' % ', '.join(_delta['rows_added'][:8]))
    for _c, _ids in sorted(_delta['changed'].items(), key=lambda kv: -len(kv[1]))[:8]:
        print('  %-26s %4d row(s) would change, e.g. %s' % (_c, len(_ids), _ids[0]))
    if _delta['ranked_before'] != _delta['ranked_after']:
        print()
        print('  pegRNAs carrying a rank percentile: %d on disk -> %d from this merge'
              % (_delta['ranked_before'], _delta['ranked_after']))
        print('  analysis/verify_manuscript_numbers.py checks that number and will fail.')
    print()
    print('  To refresh the canonical set you must first re-score the inputs with the')
    print('  corrected top-strand edit encoding. Pass --force only when you have.')
    raise SystemExit(1)

with open(OUT, 'w', newline='', encoding='utf-8') as fh:
    w = csv.DictWriter(fh, fieldnames=cols, extrasaction='ignore')
    w.writeheader()
    for r in merged:
        w.writerow({c: r.get(c, '') for c in cols})

loci = collections.Counter(r['locus'] for r in merged)
# Labels are not sites: key on the protospacer (analysis/target_sites.json).
import sys as _sys, os as _os
_sys.path.insert(0, _os.path.join(_os.path.dirname(_os.path.abspath(__file__)), 'lib'))
from target_site import site_of_row as _site  # noqa: E402
sites = sorted({_site(r) for r in merged})
spec = collections.Counter(r['species'] for r in merged)
withpct = [r for r in merged if str(r.get('published_rank_percentile', '')).strip()]

rec = {
    'generated': __import__('datetime').datetime.utcnow().isoformat() + 'Z',
    'inputs': [{'pass': t, 'file': os.path.basename(p), 'rows': len(rows)} for t, p, rows in parts],
    'output_file': os.path.basename(OUT),
    'pegRNAs': len(merged),
    'target_labels': len(loci),
    'target_sites': len(sites),
    'species': dict(spec),
    'pegRNAs_with_a_rank_percentile': len(withpct),
    'sites': sites,
    'labels': sorted(loci),
}
json.dump(rec, open(os.path.join(HERE, 'benchmark_merge.json'), 'w'), indent=2)

print('\nCANONICAL BENCHMARK SET')
for t, p, rows in parts:
    print('  %-11s %3d pegRNAs   %s' % (t, len(rows), os.path.basename(p)))
print('  ' + '-' * 46)
print('  merged      %3d pegRNAs at %d target sites (%d labels)'
      % (len(merged), len(sites), len(loci)))
print('  species     %s' % ', '.join('%s %d' % (k, v) for k, v in sorted(spec.items())))
print('  with a published-design rank percentile: %d' % len(withpct))
print('\nwrote data/%s and analysis/benchmark_merge.json' % os.path.basename(OUT))
