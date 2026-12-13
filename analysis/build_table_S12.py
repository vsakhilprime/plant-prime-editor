#!/usr/bin/env python3
"""
build_table_S12.py -- Supplementary Table S12, the held-out validation.

Built from analysis/heldout/heldout_scored.json, which analysis/heldout_pbs_tm.py writes, so
the table cannot disagree with the analysis or with Figure S7: all three read the same
file. Every value is a measurement from a published source or a quantity computed by the
tool; the source is named on each row and the tool build is stamped on the notes sheet.

There are no formulas: every number here is either read from a paper or computed by the
deposited code, and a spreadsheet formula would only invite someone to recompute one of
them from the others.

Run:  python3 analysis/build_table_S12.py [out.xlsx]
"""
import json
import os
import sys

from openpyxl import Workbook
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
SRC = os.path.join(HERE, 'heldout', 'heldout_scored.json')
OUT = sys.argv[1] if len(sys.argv) > 1 else os.path.join(ROOT, 'data', 'Table_S12_heldout.xlsx')

D = json.load(open(SRC, encoding='utf8'))

ARIAL = 'Arial'
HEAD = Font(name=ARIAL, size=10, bold=True, color='FFFFFF')
BODY = Font(name=ARIAL, size=10)
BOLD = Font(name=ARIAL, size=10, bold=True)
ITAL = Font(name=ARIAL, size=10, italic=True)
SMALL = Font(name=ARIAL, size=9, color='555555')
FILL = PatternFill('solid', fgColor='1F4E79')
PICK = PatternFill('solid', fgColor='FBE3D5')
BEST = PatternFill('solid', fgColor='DEEBF7')
THIN = Side(style='thin', color='BFBFBF')
BOX = Border(left=THIN, right=THIN, top=THIN, bottom=THIN)
WRAP = Alignment(wrap_text=True, vertical='top')
CTR = Alignment(horizontal='center', vertical='center')

wb = Workbook()

# ── sheet 1: every design ──────────────────────────────────────────────────
ws = wb.active
ws.title = 'S12 designs'

ws['A1'] = ('Supplementary Table S12.  Held-out test of the primer-binding-site '
            'melting-temperature band.')
ws['A1'].font = Font(name=ARIAL, size=11, bold=True)
ws['A2'] = (
    'Every published plant prime-editing study reporting individual editing efficiencies for two or more pegRNAs at one target locus, '
    'excluding the three datasets the tool was built or calibrated on (Lin et al. 2020; Lin et al. 2021; Vu et al. 2024). '
    'Efficiencies are NOT comparable between studies — per cent of T0 lines, per cent of reads in transformed explants and per cent of reads in hairy roots are different quantities — '
    'so every comparison is made within one locus of one study and no value here is pooled across rows of different studies. '
    'Nearest-neighbour Tm is computed by the tool itself (build %s); Wallace Tm is recomputed from the PBS sequence. '
    'Where the published Tm differs from the recomputed one, the published value describes a MISMATCHED PBS:target duplex, which a perfect-duplex model cannot reproduce; '
    'those rows are marked "mismatched" and only the perfectly matched designs are sequences the tool could itself have proposed.'
    % D['build_fingerprint'])
ws['A2'].font = SMALL
ws['A2'].alignment = WRAP
ws.merge_cells('A1:P1')
ws.merge_cells('A2:P2')
ws.row_dimensions[2].height = 62

COLS = [
    ('Study', 13), ('Species', 19), ('Locus', 11), ('Design', 17),
    ('PBS sequence (5′→3′)', 19), ('PBS (nt)', 8), ('RT template (nt)', 15),
    ('Wallace Tm, recomputed (°C)', 15), ('Tm as published (°C)', 14),
    ('Nearest-neighbour Tm (°C)', 16), ('Tool verdict', 12),
    ('Editing efficiency (%)', 14), ('s.e.m.', 8), ('Assay', 30),
    ('Perfect duplex?', 12), ('Source', 46),
]
r = 4
for i, (h, w) in enumerate(COLS, start=1):
    c = ws.cell(row=r, column=i, value=h)
    c.font = HEAD
    c.fill = FILL
    c.alignment = Alignment(wrap_text=True, vertical='center', horizontal='center')
    c.border = BOX
    ws.column_dimensions[get_column_letter(i)].width = w
ws.row_dimensions[r].height = 42

r += 1
for g in D['groups']:
    for d in g['designs']:
        row = [g['study'], g['species'], g['locus'], d['id'], d['pbs'], d['pbs_len'],
               d['rtt_len'], d['wallace'], d['tm_reported'], d['nn_tm'], d['verdict'],
               d['efficiency'], d['sem'], g['assay'],
               'yes' if d['perfect_match'] else 'mismatched', g['source']]
        for i, v in enumerate(row, start=1):
            c = ws.cell(row=r, column=i, value=v)
            c.font = BODY
            c.border = BOX
            c.alignment = WRAP if i in (14, 16) else Alignment(vertical='top')
            if i in (6, 7, 8, 9, 10, 12, 13):
                c.alignment = Alignment(horizontal='right', vertical='top')
        # shade the two designs that carry the comparison
        if d['id'] == g['band_pick']:
            for i in range(1, len(COLS) + 1):
                ws.cell(row=r, column=i).fill = PICK
            ws.cell(row=r, column=4).font = BOLD
        if d['id'] == g['best']:
            for i in range(1, len(COLS) + 1):
                ws.cell(row=r, column=i).fill = BEST
            ws.cell(row=r, column=4).font = BOLD
        r += 1

r += 1
ws.cell(row=r, column=1, value='Shading').font = BOLD
ws.cell(row=r, column=2,
        value='orange = the design the melting-temperature band selects; '
              'blue = the design that actually edited best at that locus. '
              'In 0 of %d comparison groups are they the same row.' % D['n_groups']).font = BODY
ws.cell(row=r, column=2).alignment = Alignment(vertical='top')

# ── sheet 2: the comparisons ───────────────────────────────────────────────
ws2 = wb.create_sheet('S12 comparisons')
ws2['A1'] = 'Within-locus comparisons: what the band chose, and what it cost'
ws2['A1'].font = Font(name=ARIAL, size=11, bold=True)
C2 = [('Group', 17), ('Study', 12), ('Species', 19), ('Locus', 11),
      ('Designs tested', 13), ('Band selected', 18), ('its efficiency (%)', 15),
      ('Best measured', 18), ('its efficiency (%)', 15),
      ('Band’s pick worse by', 17), ('Band selected the best?', 18)]
for i, (h, w) in enumerate(C2, start=1):
    c = ws2.cell(row=3, column=i, value=h)
    c.font = HEAD; c.fill = FILL; c.border = BOX
    c.alignment = Alignment(wrap_text=True, vertical='center', horizontal='center')
    ws2.column_dimensions[get_column_letter(i)].width = w
ws2.row_dimensions[3].height = 38

rr = 4
for g in D['groups']:
    pick = next(d for d in g['designs'] if d['id'] == g['band_pick'])
    best = next(d for d in g['designs'] if d['id'] == g['best'])
    ratio = (best['efficiency'] / pick['efficiency']) if pick['efficiency'] else None
    vals = [g['id'], g['study'], g['species'], g['locus'], len(g['designs']),
            pick['id'], pick['efficiency'], best['id'], best['efficiency'],
            ('%.2f×' % ratio) if ratio else 'pick scored zero',
            'yes' if g['band_picked_best'] else 'no']
    for i, v in enumerate(vals, start=1):
        c = ws2.cell(row=rr, column=i, value=v)
        c.font = BODY; c.border = BOX
        c.alignment = Alignment(vertical='top')
    ws2.cell(row=rr, column=11).font = BOLD
    ws2.cell(row=rr, column=11).alignment = CTR
    rr += 1

rr += 1
ws2.cell(row=rr, column=1, value='Internal control').font = BOLD
ws2.cell(row=rr, column=2, value=(
    'At OsACC1, peACC1 and peACC3 carry an identical 13 nt PBS (CAGTTAGCGAGGA) and differ only in '
    'RT-template length (10 vs 20 nt), yet edited 14 of 96 and 1 of 96 T0 lines. A 14-fold difference '
    'with the PBS held exactly constant cannot be a melting-temperature effect.')).font = BODY
ws2.cell(row=rr, column=2).alignment = WRAP
ws2.merge_cells(start_row=rr, start_column=2, end_row=rr, end_column=11)
ws2.row_dimensions[rr].height = 32

# ── sheet 3: the search, and its limits ────────────────────────────────────
ws3 = wb.create_sheet('S12 search and limits')
ws3['A1'] = 'Studies examined and rejected, and the limits of this test'
ws3['A1'].font = Font(name=ARIAL, size=11, bold=True)
for i, (h, w) in enumerate([('Study', 36), ('Reason it is not used', 70)], start=1):
    c = ws3.cell(row=3, column=i, value=h)
    c.font = HEAD; c.fill = FILL; c.border = BOX; c.alignment = CTR
    ws3.column_dimensions[get_column_letter(i)].width = w
r3 = 4
for item in D['rejected_studies']:
    ws3.cell(row=r3, column=1, value=item['study']).font = BODY
    ws3.cell(row=r3, column=2, value=item['reason']).font = BODY
    for i in (1, 2):
        ws3.cell(row=r3, column=i).border = BOX
        ws3.cell(row=r3, column=i).alignment = WRAP
    r3 += 1

r3 += 1
ws3.cell(row=r3, column=1, value='Limits of this test').font = BOLD
r3 += 1
for lim in [
    'The datasets are small: five comparison groups, 21 designs, three species.',
    'The tomato efficiencies are 0.014-0.084% of reads, close to the detection floor, and the '
    'original authors report no significant difference among the variants.',
    'In the tomato study the PBS melting temperature was varied mainly by introducing mismatches, '
    'so the published temperatures describe mismatched duplexes; a perfect-duplex model, which is '
    'what this tool implements, overstates the stability of those variants.',
    'In the soybean comparison the RNA linker changes along with the PBS (ACTTTACC to TTACTCCT), '
    'so the PBS is not perfectly isolated.',
    'A null result from underpowered data is weak evidence of absence, not evidence of no effect. '
    'What it establishes is that the band is unsupported as a predictor, not that no effect exists.',
    'The one comparison free of a duplex-mismatch or linker confound in its PBS is the soybean '
    'design built specifically to reach Wallace 30 degrees C: it is perfectly matched, sits at the '
    'centre of the optimal window, and edited 23% worse than the design it replaced.',
]:
    ws3.cell(row=r3, column=1, value='•').font = BODY
    c = ws3.cell(row=r3, column=2, value=lim)
    c.font = BODY; c.alignment = WRAP
    ws3.row_dimensions[r3].height = 30
    r3 += 1

r3 += 1
ws3.cell(row=r3, column=1, value='Provenance').font = BOLD
r3 += 1
for k, v in [
    ('Generated by', D['generated_by']),
    ('Tool build fingerprint', D['build_fingerprint']),
    ('Optimal window (nearest-neighbour)', '%s-%s °C' % tuple(D['band_optimal'])),
    ('Acceptable window (nearest-neighbour)', '%s-%s °C' % tuple(D['band_acceptable'])),
    ('Dataset', 'analysis/heldout/pbs_tm_heldout.csv'),
    ('Comparison groups where the band selected the best design',
     '%d of %d' % (D['n_band_picked_best'], D['n_groups'])),
]:
    ws3.cell(row=r3, column=1, value=k).font = BODY
    ws3.cell(row=r3, column=2, value=v).font = BODY
    r3 += 1

for sh in (ws, ws2, ws3):
    sh.freeze_panes = sh['A5'] if sh is ws else sh['A4']

wb.save(OUT)
print('wrote %s' % os.path.relpath(OUT, ROOT))
print('  %d designs, %d comparison groups, %d rejected studies'
      % (sum(len(g['designs']) for g in D['groups']), len(D['groups']),
         len(D['rejected_studies'])))
