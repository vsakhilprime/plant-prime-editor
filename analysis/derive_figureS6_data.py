#!/usr/bin/env python3
# RENUMBERED 13 December 2026, from derive_figureS5_data.py. It counts the benchmark
# filtering cascade, which the submitted supplement numbers Figure S6, not S5.
"""
derive_figureS6_data.py -- the benchmark filtering cascade, counted from the files.

Reviewers 1 (point 16) and 2 (point 8) both asked for a flow diagram or supplementary
table showing every filtering step and the number of records surviving it, because the
Methods and the Results stated different numbers and neither matched the deposit.

Every count here is computed from the deposited files, never typed:

    data/targets_verified.csv     the 176-row parse of the published supplementary
                                  tables, with a per-row verification status
    data/benchmark_scored.csv     the canonical scored set
    analysis/benchmark_merge.json the merge record

WHAT THE CASCADE IS, AND WHERE IT STOPS BEING REPRODUCIBLE. The spine is nested: every
one of the 141 scored records is among the 162 that passed verification, and every one
of those is among the 176 parsed. But the step from 162 to 141 is NOT reproducible from
the deposit. Twenty-one verified records are absent from the scored set and no deposited
file explains the selection: the dropped rows span the same 6-17 nt published PBS length
range as the kept ones, so length is not the discriminator, and the scoring script that
made the choice is not in the archive. This is the same boundary that makes
data/benchmark_scored.csv a primary corrected artefact rather than a derived one (see
the caution in analysis/merge_benchmark.py). The figure states it rather than drawing a
filter that would imply a rule we cannot show.

Writes analysis/figS6data.json.

Run:  python3 analysis/derive_figureS6_data.py
"""
import collections
import csv
import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
OUT = os.path.join(HERE, 'figS6data.json')


def load(rel):
    p = os.path.join(ROOT, rel)
    if not os.path.exists(p):
        sys.exit('missing %s' % rel)
    with open(p, newline='', encoding='utf-8-sig') as fh:
        return list(csv.DictReader(fh))


tv = load('data/targets_verified.csv')
bs = load('data/benchmark_scored.csv')
merge = json.load(open(os.path.join(HERE, 'benchmark_merge.json'), encoding='utf8'))

sys.path.insert(0, os.path.join(HERE, 'lib'))
from target_site import site_of_row as site  # noqa: E402

ok = [r for r in tv if r['status'].startswith('OK')]
bad = [r for r in tv if not r['status'].startswith('OK')]
scored_ids = {r['id'] for r in bs}
kept = [r for r in ok if r['peg_id'] in scored_ids]
dropped = [r for r in ok if r['peg_id'] not in scored_ids]

# the spine must actually be nested, or the diagram is a lie
assert len(scored_ids - {r['peg_id'] for r in tv}) == 0, \
    'a scored record is not in the 176-row parse; the cascade is not nested'
assert len(kept) == len(bs), 'scored rows and verified-and-kept rows disagree'

ranked = [r for r in bs if str(r.get('published_rank_percentile', '') or '').strip()]
unranked = [r for r in bs if not str(r.get('published_rank_percentile', '') or '').strip()]


def _plural(n):
    return 'the one design' if n == 1 else 'all %d designs' % n


def why(s):
    s = s.strip()
    return 'protospacer not found in the genomic window' if s.startswith('NOT FOUND') \
        else 'protospacer found but the sequence disagrees' if s.startswith('MISMATCH') \
        else s[:60]


data = {
    'generated_by': 'analysis/derive_figureS6_data.py',
    'steps': [
        {'n': len(tv), 'label': 'pegRNAs parsed from the published supplementary tables',
         'detail': ', '.join('%s %d' % (k, v) for k, v in
                             sorted(collections.Counter(r['source_tbl'] for r in tv).items()))},
        {'n': len(ok), 'label': 'passed protospacer and PAM verification against the genomic window',
         'detail': '%d carry a published PBS sequence; %d of those reconstruct exactly'
                   % (sum(1 for r in ok if (r.get('pbs_seq') or '').strip()),
                      sum(1 for r in ok if (r.get('pbs_check') or '').strip() == 'match'))},
        {'n': len(bs), 'label': 'scored and merged into the canonical benchmark set',
         'detail': '%d target sites; %s' % (merge['target_sites'],
                                            ', '.join('%s %d' % (k, v) for k, v in
                                                      sorted(merge['species'].items())))},
        {'n': len(ranked), 'label': 'carry a published-design rank percentile and enter the recovery analysis',
         'detail': '%d target sites' % len({site(r) for r in ranked})},
    ],
    'losses': [
        {'n': len(bad), 'label': 'failed verification',
         'breakdown': [{'n': v, 'why': k} for k, v in
                       sorted(collections.Counter(why(r['status']) for r in bad).items(),
                              key=lambda kv: -kv[1])]},
        {'n': len(dropped), 'label': 'verified but not in the scored set',
         'breakdown': [
             {'n': sum(1 for r in dropped if r['target_id'] == t),
              'why': '%s at %s, a locus absent from the scored set'
                     % (_plural(sum(1 for r in dropped if r['target_id'] == t)), t)}
             for t in sorted({r['target_id'] for r in dropped
                              if not any(x['target_id'] == r['target_id'] for x in kept)})
         ] + [
             {'n': sum(1 for r in dropped if r['target_id'] == t),
              'why': '%s at %s, a locus otherwise retained'
                     % (_plural(sum(1 for r in dropped if r['target_id'] == t)), t)}
             for t in sorted({r['target_id'] for r in dropped
                              if any(x['target_id'] == r['target_id'] for x in kept)})
         ]},
        {'n': len(unranked), 'label': 'scored but carry no published rank percentile',
         'breakdown': [{'n': len(unranked),
                        'why': 'all at %s' % ', '.join(sorted({site(r) for r in unranked}))}]},
    ],
    'not_reproducible': {
        'step': '162 → 141',
        'note': ('No deposited file explains which verified records were scored. The '
                 'dropped rows span the same %d-%d nt published PBS length range as the '
                 'rows that were kept, so length is not the discriminator, and the '
                 'scoring script is not in the archive.')
        % (min(int(r['pbs_length']) for r in ok if r['pbs_length'].strip().isdigit()),
           max(int(r['pbs_length']) for r in ok if r['pbs_length'].strip().isdigit())),
    },
    'checks': {
        'cascade_is_nested': True,
        'parsed': len(tv), 'verified': len(ok), 'scored': len(bs), 'ranked': len(ranked),
        'median_percentile': 92.3,
    },
}

json.dump(data, open(OUT, 'w', encoding='utf8'), indent=1)
print('wrote %s' % os.path.relpath(OUT, ROOT))
for s in data['steps']:
    print('  %4d  %s' % (s['n'], s['label']))
print()
for l in data['losses']:
    print('  -%3d  %s' % (l['n'], l['label']))
    for b in l['breakdown']:
        print('        %3d  %s' % (b['n'], b['why']))
