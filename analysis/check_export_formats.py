#!/usr/bin/env python3
"""
check_export_formats.py -- read the workbook back with an independent implementation.

WHY THIS EXISTS. analysis/check_export_formats.js verifies that the workbook the tool
emits carries the same cells as the CSV. It cannot verify that the file opens, because
it is the same code that wrote it: a ZIP whose own writer can describe it is not yet a
ZIP that Excel accepts. This reads analysis/_export_check.xlsx with openpyxl, which
knows nothing about the writer, and checks that every value arrived with the right TYPE
as well as the right text -- a writer that emits every number as a string passes a text
comparison and still produces a workbook nobody can compute with.

It also checks the cases a hand-written writer gets wrong and a happy-path test misses:
columns past Z, Excel's 31-character sheet-name limit, and numbers in the candidate
tables that must remain numbers for a user to sort or filter on them.

Run:  python3 analysis/check_export_formats.py
      (run analysis/check_export_formats.js first -- it writes the workbook)
"""
import os
import re
import sys
import warnings

try:
    import openpyxl
except ImportError:
    sys.exit('openpyxl is not installed: pip install openpyxl')

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
XLSX = os.path.join(ROOT, 'analysis', '_export_check.xlsx')

if not os.path.exists(XLSX):
    sys.exit('%s is absent -- run analysis/check_export_formats.js first' % XLSX)

P = [0]
F = []


def ck(name, cond, detail=''):
    if cond:
        P[0] += 1
    else:
        F.append(name)
    print('%s %-58s %s' % ('  PASS ' if cond else '* FAIL*', name, detail))


# A warning on open is a defect a user would report, so treat warnings as failures.
with warnings.catch_warnings(record=True) as caught:
    warnings.simplefilter('always')
    wb = openpyxl.load_workbook(XLSX)
    msgs = [str(w.message) for w in caught]
ck('workbook opens with no warnings', not msgs, '; '.join(msgs)[:70])

print('\nsheets (%d): %s\n' % (len(wb.sheetnames), ', '.join(wb.sheetnames)))

ck('Provenance is the first sheet', wb.sheetnames[0] == 'Provenance')
prov = {r[0]: r[1] for r in wb['Provenance'].iter_rows(min_row=2, max_col=2, values_only=True) if r[0]}
ck('provenance names the tool', prov.get('tool') == 'Plant Prime Editor', str(prov.get('tool')))
fp = str(prov.get('design_parameter_fingerprint') or '')
ck('provenance carries an 8-hex fingerprint', bool(re.fullmatch(r'[0-9a-f]{8}', fp)), fp)
ck('provenance carries a version', bool(prov.get('version')), str(prov.get('version')))

ck('every sheet name is within Excel\'s 31-character limit',
   all(len(n) <= 31 for n in wb.sheetnames),
   'longest %d' % max(len(n) for n in wb.sheetnames))
ck('no sheet name carries Excel\'s forbidden punctuation',
   not any(c in n for n in wb.sheetnames for c in ':\\/?*[]'))

# ── the candidate tables: numbers must still be numbers ────────────────────
NUMERIC = {
    'ALL SPACER CANDIDATES': ['gc_pct', 'nick_to_edit_nt', 'score', 'dG_worst'],
    'ALL PBS CANDIDATES': ['length', 'tm_nearest_neighbour_C', 'tm_wallace_C', 'score'],
    'ALL RT TEMPLATE CANDIDATES': ['length', 'homology_3prime_of_edit_nt', 'score'],
    'PRIMERS': ['length_nt'],
}
for sheet, cols in NUMERIC.items():
    if sheet not in wb.sheetnames:
        ck('sheet present: %s' % sheet, False)
        continue
    ws = wb[sheet]
    header = [c.value for c in ws[1]]
    ck('%s: %d data rows' % (sheet, ws.max_row - 1), ws.max_row > 1, 'dims %s' % ws.dimensions)
    ck('%s: header row is bold' % sheet, ws['A1'].font.bold is True)
    for col in cols:
        if col not in header:
            ck('%s.%s present' % (sheet, col), False, 'header: %s' % header)
            continue
        idx = header.index(col) + 1
        vals = [ws.cell(row=r, column=idx).value
                for r in range(2, ws.max_row + 1)]
        present = [v for v in vals if v is not None]
        bad = [v for v in present if not isinstance(v, (int, float))]
        ck('%s.%s stays numeric' % (sheet, col), present and not bad,
           '%d values, %d non-numeric%s' % (len(present), len(bad),
                                            ('  e.g. %r' % bad[0]) if bad else ''))

# ── columns past Z, which is where naive A1 arithmetic breaks ──────────────
widest = max(wb.sheetnames, key=lambda n: wb[n].max_column)
ws = wb[widest]
ck('widest sheet has a full header row (%s, %d cols)' % (widest, ws.max_column),
   all(c.value not in (None, '') for c in ws[1]),
   'blank headers: %d' % sum(1 for c in ws[1] if c.value in (None, '')))
if ws.max_column > 26:
    ck('column past Z is readable (%s)' % openpyxl.utils.get_column_letter(ws.max_column),
       ws.cell(row=1, column=ws.max_column).value not in (None, ''))
else:
    print('  note   no sheet exceeds 26 columns in this design; the >Z path is covered by '
          'the writer\'s own unit check')

# ── no sheet is silently empty ─────────────────────────────────────────────
empty = [n for n in wb.sheetnames if wb[n].max_row < 1 or
         all(c.value in (None, '') for c in wb[n][1])]
ck('no sheet is silently empty', not empty, ', '.join(empty))

print('\n%d passed, %d failed' % (P[0], len(F)))
sys.exit(1 if F else 0)
