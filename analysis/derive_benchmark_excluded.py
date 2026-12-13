#!/usr/bin/env python3
"""
derive_benchmark_excluded.py -- the 21 verified records that were never scored.

WHAT THIS IS, AND WHAT IT IS NOT. The benchmark cascade runs 176 parsed -> 162
verified -> 141 scored -> 136 ranked. Three of those transitions regenerate from
the deposited files. The 162 -> 141 step does not: the 141 come from two primary
scoring passes (data/scored_rice_wheat.csv, 134 rows, and data/scored_tomato.csv,
7 rows) and the pass that produced them is not in this archive, so no file here
records which verified records were put through it.

This script therefore does NOT reconstruct that selection, and nothing in the
deposit can. What it does is name the records the selection left out, as a set
difference between two deposited files, and record for each one what the deposit
can actually show: that it passed verification, which study table it came from,
its published PBS and RT-template lengths, and whether its target site was scored
under some other label. The set difference is reproducible; the reason for it is
not, and the `reason_recorded_by_authors` column is left empty for exactly that
reason. An empty cell there means no reason is recorded anywhere -- it is not a
placeholder for a reason that can be derived later from these files.

Writing a script that reproduced 141 from 162 would mean hard-coding these 21
identifiers and presenting a replayed list as a derivation. That is why this file
produces an exclusion record instead.

Reads   data/targets_verified.csv       the 176-row parse, with verification status
        data/benchmark_scored.csv       the 141 canonical scored records
        analysis/target_sites.json      label -> genomic site, for the alias check
Writes  data/benchmark_excluded.csv     the 21 records, with their verification state

Run:  python3 analysis/derive_benchmark_excluded.py
"""
import csv
import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
OUT = os.path.join(ROOT, 'data', 'benchmark_excluded.csv')

EXPECT_VERIFIED = 162
EXPECT_SCORED = 141
EXPECT_EXCLUDED = 21


def load(rel):
    p = os.path.join(ROOT, rel)
    if not os.path.exists(p):
        sys.exit('missing %s' % rel)
    with open(p, newline='', encoding='utf-8-sig') as fh:
        return list(csv.DictReader(fh))


tv = load('data/targets_verified.csv')
bs = load('data/benchmark_scored.csv')
sites = json.load(open(os.path.join(HERE, 'target_sites.json'), encoding='utf8'))
label_to_site = sites['label_to_site']

verified = [r for r in tv if r['status'].startswith('OK')]
scored_ids = {r['id'] for r in bs}
scored_labels = {r['locus'] for r in bs}
scored_sites = {label_to_site.get(l, l) for l in scored_labels}
excluded = [r for r in verified if r['peg_id'] not in scored_ids]

# the counts the manuscript and Figure S6 state; if the inputs ever change, this
# stops rather than quietly writing a file that disagrees with the figure
if len(verified) != EXPECT_VERIFIED:
    sys.exit('expected %d verified records, found %d' % (EXPECT_VERIFIED, len(verified)))
if len(bs) != EXPECT_SCORED:
    sys.exit('expected %d scored records, found %d' % (EXPECT_SCORED, len(bs)))
if len(excluded) != EXPECT_EXCLUDED:
    sys.exit('expected %d excluded records, found %d' % (EXPECT_EXCLUDED, len(excluded)))
if not scored_ids <= {r['peg_id'] for r in tv}:
    sys.exit('a scored record is absent from the parse; the cascade is not nested')


def classify(label):
    """What the deposit can say about why this record has no score."""
    if label in scored_labels:
        return ('design not scored',
                'the target label was scored; this individual design was not')
    site = label_to_site.get(label, label)
    if site in scored_sites:
        other = sorted(l for l in scored_labels if label_to_site.get(l, l) == site)
        return ('site scored under another label',
                'the same genomic site was scored under the label %s' % ', '.join(other))
    return ('site not scored',
            'no design at this genomic site appears in either scoring pass')


rows = []
for r in sorted(excluded, key=lambda r: (r['source_tbl'], r['target_id'], r['peg_id'])):
    kind, note = classify(r['target_id'])
    rows.append({
        'peg_id': r['peg_id'],
        'source_table': r['source_tbl'],
        'target_label': r['target_id'],
        'gene': r['gene'],
        'published_pbs_nt': r['pbs_length'],
        'published_rt_nt': r['rt_length'],
        'verification': 'passed: protospacer %s mismatches, PAM %s, PBS %s'
                        % (r['spacer_mismatches'], r['pam_check'], r['pbs_check']),
        'exclusion_class': kind,
        'what_the_deposit_shows': note,
        'reason_recorded_by_authors': '',
    })

with open(OUT, 'w', newline='', encoding='utf8') as fh:
    w = csv.DictWriter(fh, fieldnames=list(rows[0]))
    w.writeheader()
    w.writerows(rows)

print('wrote %s' % os.path.relpath(OUT, ROOT))
print('  %d verified, %d scored, %d excluded' % (len(verified), len(bs), len(excluded)))
by = {}
for r in rows:
    by[r['exclusion_class']] = by.get(r['exclusion_class'], 0) + 1
for k, v in sorted(by.items()):
    print('  %-32s %d' % (k, v))
print('  every excluded record passed verification: %s'
      % all('passed' in r['verification'] for r in rows))
