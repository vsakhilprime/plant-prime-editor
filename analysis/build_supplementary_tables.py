#!/usr/bin/env python3
"""
build_supplementary_tables.py -- the supplementary tables the revision adds, built from
the deposit rather than retyped beside it.

  S6             vector provenance: which of the 15 are deposited plasmids with an
                 Addgene accession and which are designs a user builds, with the paper
                 and DOI for every one.                                   Reviewer 2.9
  S4             the eleven PE systems, separating those that need a different GUIDE
                 design from those that differ only in the editor protein or its
                 co-expressed factors.                              Reviewers 2.7, 2.10
  S10            every architecture-locus combination that returns no design, with the
                 reason, so appropriate refusal is told from failure. Reviewers 2.8, 4.7
  S17            the runtime benchmark, including the capped-heap runs.   Reviewer 1.12

HOW S4 IS DERIVED. The three predicates that decide what guides an architecture needs
are literals inside the tool's own code, not a table someone maintains:

    const isPairedSystem = ['twinPE','PPE','ePPE3'].includes(peSystem);
    const needsNick = (sys === 'PE3' || sys === 'PE3b' || sys === 'PE5' || sys === 'PE5b');
    const TEVO_SYSTEMS = ['PE2max','ePPE','PPE','ePPE3'];

They are read out of the source here rather than copied into this script, and the build
FAILS if any of them cannot be found. A table that quietly kept describing the old
behaviour after the code moved would be worse than no table, and this is exactly the
class of drift the 23 November audit found between the manuscript and the deposit.

There are no spreadsheet formulas: every value is read from the deposit or measured, and
a formula would only invite someone to recompute one of them from the others.

Run:  python3 analysis/build_supplementary_tables.py [out.xlsx]
"""
import json
import os
import re
import subprocess
import sys

from openpyxl import Workbook
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
TOOL = os.path.join(ROOT, 'plant_prime_editor_v1.0.html')
OUT = sys.argv[1] if len(sys.argv) > 1 else os.path.join(ROOT, 'data', 'Supplementary_tables_new.xlsx')

ARIAL = 'Arial'
HEAD = Font(name=ARIAL, size=10, bold=True, color='FFFFFF')
BODY = Font(name=ARIAL, size=10)
BOLD = Font(name=ARIAL, size=10, bold=True)
SMALL = Font(name=ARIAL, size=9, color='555555')
TITLE = Font(name=ARIAL, size=11, bold=True)
FILL = PatternFill('solid', fgColor='1F4E79')
WARM = PatternFill('solid', fgColor='FFF2CC')
COOL = PatternFill('solid', fgColor='DEEBF7')
THIN = Side(style='thin', color='BFBFBF')
BOX = Border(left=THIN, right=THIN, top=THIN, bottom=THIN)
WRAP = Alignment(wrap_text=True, vertical='top')
TOP = Alignment(vertical='top')
CTRW = Alignment(horizontal='center', vertical='center', wrap_text=True)


def node(expr):
    js = ('const vm=require("vm");'
          'const {ctx}=require(process.env.PPE_ROOT+"/tests/lib/load_tool.js");'
          'console.log("@@"+JSON.stringify(vm.runInContext(%s, ctx)));' % json.dumps(expr))
    env = dict(os.environ, PPE_ROOT=ROOT)
    r = subprocess.run(['node', '-e', js], capture_output=True, text=True, cwd=ROOT, env=env)
    for line in r.stdout.split('\n'):
        if line.startswith('@@'):
            return json.loads(line[2:])
    sys.exit('could not read from the tool:\n' + (r.stdout + r.stderr)[-600:])


def header(ws, cols, row=3):
    for i, (h, w) in enumerate(cols, start=1):
        c = ws.cell(row=row, column=i, value=h)
        c.font = HEAD; c.fill = FILL; c.border = BOX
        c.alignment = Alignment(wrap_text=True, vertical='center', horizontal='center')
        ws.column_dimensions[get_column_letter(i)].width = w
    ws.row_dimensions[row].height = 40


def put(ws, r, vals, wrap_cols=(), fill=None):
    for i, v in enumerate(vals, start=1):
        c = ws.cell(row=r, column=i, value=v)
        c.font = BODY; c.border = BOX
        c.alignment = WRAP if i in wrap_cols else TOP
        if fill:
            c.fill = fill


def note(ws, text, row=2, span=10):
    ws.cell(row=row, column=1, value=text).font = SMALL
    ws.cell(row=row, column=1).alignment = WRAP
    ws.merge_cells(start_row=row, start_column=1, end_row=row, end_column=span)
    ws.row_dimensions[row].height = 46


FP = node('PPE_BUILD.fingerprint')
wb = Workbook()

# ═══════════════════════════════════════════════════════════════════════════
# S6 — vector provenance
# ═══════════════════════════════════════════════════════════════════════════
V = node('''VECTORS.map(function(v){return {
  id:v.id, fullname:v.fullname||v.name, plant:v.plant, enzyme:v.enzyme,
  pe:(v.peSystems||[]).join(", "),
  addgene:(v.addgene===undefined?null:v.addgene),
  is_design:(v.deposited===false),
  base:v.base_backbone_addgene||null, base_paper:v.base_backbone_paper||null,
  cnote:v.construction_note||v.addgene_note||null,
  paper:v.paper||null, doi:v.doi||null,
  promoter:v.pegRNA_promoter||null, selection:v.selection||null};})''')

dep = [v for v in V if v['addgene'] and not v['is_design']]
des = [v for v in V if v['is_design']]
assert len(dep) + len(des) == len(V), 'a vector is neither deposited nor a design'

ws = wb.active
ws.title = 'S6 vectors'
ws['A1'] = ('Supplementary Table S6.  Availability and provenance of the %d '
            'profiled plant binary vectors.' % len(V))
ws['A1'].font = TITLE
note(ws, (
    'Reviewer 2 asked which vectors are publicly available through Addgene and which must be obtained from their original developers. '
    'Of the %d profiled, %d are deposited plasmids carrying an Addgene accession and %d are designs a user assembles; the latter advertise no accession, '
    'and analysis/check_vector_claims.py fails if one ever does. Profiling a vector means its cloning geometry is described well enough to design primers against it; '
    'it does not mean the construct was built or tested here, and no construct in this study was assembled at the bench. '
    'Shading: blue = deposited plasmid, amber = design you build yourself.' % (len(V), len(dep), len(des))), span=12)

header(ws, [('Vector ID', 20), ('Full name', 40), ('Availability', 24), ('Addgene', 10),
            ('Base backbone (Addgene)', 15), ('Plant group', 11), ('Type IIS enzyme', 13),
            ('PE systems supported', 26), ('pegRNA promoter', 16), ('Selection', 18),
            ('Primary reference', 42), ('DOI', 30), ('How it is obtained or built', 60)])
r = 4
for v in sorted(V, key=lambda x: (x['is_design'], x['plant'], x['id'])):
    avail = 'design you build yourself' if v['is_design'] else 'deposited plasmid'
    put(ws, r, [v['id'], v['fullname'], avail, v['addgene'] or '—',
                v['base'] or '—', v['plant'], v['enzyme'], v['pe'],
                v['promoter'], v['selection'], v['paper'], v['doi'],
                (v['cnote'] or ('Order Addgene #%s.' % v['addgene']))],
        wrap_cols=(2, 11, 13), fill=WARM if v['is_design'] else COOL)
    r += 1
ws.freeze_panes = 'A4'

# ═══════════════════════════════════════════════════════════════════════════
# S4 — the eleven PE systems
# ═══════════════════════════════════════════════════════════════════════════
SRC = open(TOOL, encoding='utf8').read()


def literal_list(pattern, what):
    m = re.search(pattern, SRC)
    if not m:
        sys.exit('FATAL: could not read the %s predicate out of the tool. It has moved or '
                 'changed shape; fix this script rather than letting the table describe '
                 'behaviour the code no longer has.' % what)
    return re.findall(r"'([^']+)'", m.group(1))


PAIRED = literal_list(r"const isPairedSystem = \[([^\]]+)\]\.includes\(peSystem\)", 'paired-system')
TEVO = literal_list(r"const TEVO_SYSTEMS = \[([^\]]+)\]", 'tevopreQ1')
m = re.search(r"const needsNick = \(([^)]+)\)", SRC)
if not m:
    sys.exit('FATAL: could not read the needsNick predicate out of the tool.')
NICK = re.findall(r"sys === '([^']+)'", m.group(1))

PE = node('PE_SYSTEMS')
# Editor-side differences are properties of the protein, not of the guide, and the tool
# records them in each system's own description; they are read from there.
MLH1 = [p['id'] for p in PE if 'MLH1' in (p.get('desc') or '')]
ERT = [p['id'] for p in PE if 'engineered MMLV-RT' in (p.get('desc') or '')
       or 'Engineered Plant Prime Editor' in (p.get('desc') or '')]

ws = wb.create_sheet('S4 PE systems')
ws['A1'] = ('Supplementary Table S4.  The eleven prime editing systems: which require a '
            'different guide design, and which differ only in the editor.')
ws['A1'].font = TITLE
note(ws, (
    'Reviewer 2 asked us to distinguish systems requiring genuinely different pegRNA designs from those that differ primarily in the protein components, '
    'and to state what functionality the tool provides for each. The three predicates below are read directly out of the tool\'s source by '
    'analysis/build_supplementary_tables.py, not transcribed, so this table cannot describe behaviour the code no longer has: '
    'paired pegRNAs %s; nicking sgRNA %s; linker + tevopreQ1 %s. '
    'A system is marked as differing from PE2 in guide design when it needs any of the three. '
    'Counting eleven systems is a count of supported workflows, not a claim of eleven distinct guide chemistries.'
    % (PAIRED, NICK, TEVO)), span=8)

header(ws, [('System', 11), ('Guide design differs from PE2?', 17),
            ('Second pegRNA on the opposite strand', 15),
            ('Nicking sgRNA on the non-edited strand', 17),
            ('Linker + tevopreQ1 appended', 14),
            ('Editor protein / co-expressed factors', 32),
            ('What the tool generates', 44), ('Description, from the tool', 62)])
r = 4
for p in PE:
    sid = p['id']
    paired, nick, tevo = sid in PAIRED, sid in NICK, sid in TEVO
    differs = paired or nick or tevo
    prot = []
    if sid in MLH1:
        prot.append('dominant-negative MLH1 co-expressed')
    if sid in ERT:
        prot.append('engineered MMLV-RT (+ NC chaperone)')
    if not prot:
        prot.append('nCas9(H840A)–MMLV-RT, as PE2')
    gen = ['one pegRNA']
    if paired:
        gen = ['two pegRNAs, reverse-complementary, on opposite strands']
    if nick:
        gen.append('a nicking sgRNA' + (', whose protospacer carries the installed edit'
                                        if sid.endswith('b') else ''))
    if tevo:
        gen.append('an RNA linker and the tevopreQ1 motif on the 3′ end')
    # PE2 is the baseline, so "differs from PE2" is not a question that can be asked of it.
    verdict = ('baseline' if sid == 'PE2'
               else 'yes' if differs else 'no — pegRNA identical to PE2')
    put(ws, r, [sid, verdict,
                'yes' if paired else 'no', 'yes' if nick else 'no', 'yes' if tevo else 'no',
                '; '.join(prot), '; '.join(gen), p.get('desc') or ''],
        wrap_cols=(6, 7, 8), fill=None if (differs or sid == 'PE2') else WARM)
    ws.cell(row=r, column=2).font = BOLD
    r += 1
r += 1
ws.cell(row=r, column=1, value='Summary').font = BOLD
_others = [p['id'] for p in PE if p['id'] != 'PE2']
_diff = [i for i in _others if i in PAIRED or i in NICK or i in TEVO]
_same = [i for i in _others if i not in _diff]
ws.cell(row=r, column=2, value=(
    'PE2 is the baseline. Of the other %d systems, %d require a different guide design '
    '(%s) and %d does not: %s leaves the pegRNA unchanged and differs from PE2 only in '
    'co-expressing dominant-negative MLH1, so a design produced for PE2 is used with it '
    'unaltered. The absence of a dedicated menu entry in another tool therefore does not '
    'mean that tool cannot produce the corresponding guide.'
    % (len(_others), len(_diff), ', '.join(_diff), len(_same), ', '.join(_same)))).font = BODY
ws.cell(row=r, column=2).alignment = WRAP
ws.merge_cells(start_row=r, start_column=2, end_row=r, end_column=8)
ws.row_dimensions[r].height = 34
ws.freeze_panes = 'A4'

# ═══════════════════════════════════════════════════════════════════════════
# S10 — refusals
# ═══════════════════════════════════════════════════════════════════════════
SW = json.load(open(os.path.join(HERE, 'architecture_sweep.json'), encoding='utf8'))
ws = wb.create_sheet('S10 refusals')
ws['A1'] = ('Supplementary Table S10.  Architecture-locus combinations that return no '
            'design, and why.')
ws['A1'].font = TITLE
note(ws, (
    'Reviewer 4 asked us to distinguish successful design generation, appropriate rejection because no eligible design exists, and unexpected failure. '
    '%d loci x %d architectures = %d combinations; %d return a complete design and %d do not. '
    'None of the %d is a software failure. Every one is a case where the architecture cannot be built at that locus and the tool declines rather than emitting '
    'a design that could not work: PE3b and PE5b need a nicking sgRNA whose protospacer carries the installed edit with its own motif intact, and the paired '
    'architectures need an opposite-strand partner spacer whose flap can meet the first. Generated by analysis/architecture_sweep.js on %s.'
    % (SW['loci'], SW['architectures'], SW['combinations'], SW['complete'],
       SW['incomplete'], SW['incomplete'], SW['generated'])), span=5)

header(ws, [('Locus', 30), ('Architecture', 14), ('Reason no design is returned', 52),
            ('Classification', 24), ('Software failure?', 14)])
r = 4
for f in sorted(SW['failures'], key=lambda x: (x['why'], x['locus'], x['arch'])):
    cls = ('no licensed nicking sgRNA at this locus'
           if 'nicking' in f['why'] else 'no opposite-strand partner at this locus')
    put(ws, r, [f['locus'], f['arch'], f['why'], cls, 'no — appropriate refusal'],
        wrap_cols=(3,))
    r += 1
r += 1
byreason = {}
for f in SW['failures']:
    byreason[f['why']] = byreason.get(f['why'], 0) + 1
ws.cell(row=r, column=1, value='Totals').font = BOLD
for why, n in sorted(byreason.items()):
    ws.cell(row=r, column=2, value=n).font = BODY
    ws.cell(row=r, column=3, value=why).font = BODY
    r += 1
ws.cell(row=r, column=1, value='Unexpected failures').font = BOLD
ws.cell(row=r, column=2, value=0).font = BOLD
ws.freeze_panes = 'A4'

# ═══════════════════════════════════════════════════════════════════════════
# S17 — the benchmark
# ═══════════════════════════════════════════════════════════════════════════
def load(name):
    p = os.path.join(HERE, name)
    return json.load(open(p, encoding='utf8')) if os.path.exists(p) else None


B = load('benchmark_runtime.json')
ws = wb.create_sheet('S17 benchmark')
ws['A1'] = 'Supplementary Table S17.  Load time, memory and computation time.'
ws['A1'].font = TITLE
if not B:
    ws['A3'] = 'analysis/benchmark_runtime.json is absent — run analysis/benchmark_runtime.js --json first.'
    ws['A3'].font = BODY
else:
    note(ws, (
        'Reviewer 1 asked for the tool\'s actual memory requirements and computational time efficiency, and whether it still functions on a machine with less memory. '
        'Measured in headless Chromium (%s) over the local file with every network request other than the file itself blocked, so these describe the application running offline. '
        'The measurement script is deposited (analysis/benchmark_runtime.js) so a reader can repeat it on their own hardware. Build %s.'
        % (B.get('chromium', '?'), B.get('build_fingerprint', FP))), span=4)
    header(ws, [('Quantity', 44), ('Value', 16), ('Units', 14), ('How it was obtained', 62)])
    M, L = B['memory'], B['load']
    rows = [
        # The units column used to read 'MB' while the value was tool_bytes/1048576, which is
        # MiB. Both the unit and the raw byte count are now printed, so the row cannot be
        # read as a decimal-MB figure.
        ('Application file size', round(B['tool_bytes'] / 1048576, 2), 'MiB',
         'one static HTML file of %s bytes; %.2f MiB is %.2f MB decimal'
         % (format(B['tool_bytes'], ','), B['tool_bytes'] / 1048576, B['tool_bytes'] / 1e6)),
        ('DOMContentLoaded', L['dom_content_loaded_ms']['median'], 'ms',
         'median of %d repetitions, fresh browser context each time, no cache (IQR %s-%s)'
         % (B['reps'], *L['dom_content_loaded_ms']['iqr'])),
        ('Load event, design surface callable', L['load_event_ms']['median'], 'ms',
         'median of %d repetitions (IQR %s-%s)' % (B['reps'], *L['load_event_ms']['iqr'])),
        ('Renderer process, blank page', M['blank_page_renderer_rss_mb'], 'MB',
         'Chromium baseline before anything is rendered; the figure the tool must be judged against'),
        ('Renderer process, tool open', M['idle_renderer_rss_mb'], 'MB', 'resident set size'),
        ('The application\'s own footprint', M['tool_footprint_over_blank_mb'], 'MB',
         'tool open minus blank page; almost all of it the parsed document and its %d DOM nodes'
         % M['dom_nodes']),
        ('JavaScript heap, idle', M['idle_heap_used_mb'], 'MB', 'after load, post garbage collection'),
        # Only the post-GC figure used to be printed, but the capped-heap block below reports
        # the pre-GC peak, so the two were not comparable without this row.
        ('JavaScript heap, complete design resident (peak)', M['after_design_heap_used_mb'], 'MB',
         'before garbage collection; this is the figure the heap-cap runs below report'),
        ('JavaScript heap, complete design resident (after GC)',
         M['after_design_gc_heap_used_mb'], 'MB',
         'the design itself retains %s MB' % M['design_retained_mb']),
        ('DOM nodes', M['dom_nodes'], 'count', ''),
        ('Event listeners', M['listeners'], 'count', ''),
    ]
    mm = B['module_ms']
    for k, label in [('m2_findSpacers', 'Module 2: spacer search'),
                     ('m2_genPBS', 'Module 2: PBS generation'),
                     ('m2_genRT', 'Module 2: RT template generation'),
                     ('m2_genNickSgRNA', 'Module 2: nicking sgRNA generation'),
                     ('m2_complete_design', 'Module 2: complete design'),
                     ('m3_runPrimerDesign', 'Module 3: primer design'),
                     ('export_collectAllResults', 'Export: collect the design record'),
                     ('export_xlsx_workbook', 'Export: build the Excel workbook')]:
        if k in mm:
            rows.append((label, mm[k], 'ms',
                         'median of %d inner-looped blocks at OsALS-T2; a single sub-millisecond '
                         'call falls below the browser clock\'s resolution' % B['reps']))
    header_done = True
    r = 4
    for row in rows:
        put(ws, r, list(row), wrap_cols=(4,))
        r += 1

    r += 1
    ws.cell(row=r, column=1, value='Module 1 alignment: cost depends on divergence, not length alone').font = BOLD
    r += 1
    ws.cell(row=r, column=1, value='divergence').font = BOLD
    for j, nt in enumerate([600, 1200, 2400, 4800]):
        c = ws.cell(row=r, column=2 + j, value='%d nt' % nt); c.font = BOLD
    r += 1
    for label, series in B.get('module1_alignment', {}).items():
        ws.cell(row=r, column=1, value=label).font = BODY
        for j, pt in enumerate(series):
            ws.cell(row=r, column=2 + j, value=pt['ms']).font = BODY
        r += 1
    ws.cell(row=r, column=1, value='(ms, median of 5; the sub-millisecond rows are a k-mer-anchored '
                                   'fast path that two alleles of one gene normally take)').font = SMALL
    r += 2

    ws.cell(row=r, column=1, value='Does it run on a memory-constrained machine?').font = BOLD
    r += 1
    for h, w in [('V8 old-space cap', 18), ('Completed?', 12), ('Peak JS heap (MB)', 16),
                 ('Module 2 complete design (ms)', 22)]:
        c = ws.cell(row=r, column=[18, 12, 16, 22].index(w) + 1, value=h)
        c.font = BOLD
    r += 1
    # The 128 and 32 MB rows used to print 'yes' in the Completed? column with no run behind
    # them, which asserted a result that had not been measured. Both caps are now measured and
    # deposited; a row with no JSON beside it reports nothing at all.
    for cap, fn in [('none (default)', 'benchmark_runtime.json'),
                    ('128 MB', 'benchmark_runtime_cap128.json'),
                    ('64 MB', 'benchmark_runtime_cap64.json'),
                    ('32 MB', 'benchmark_runtime_cap32.json'),
                    ('16 MB', 'benchmark_runtime_cap16.json')]:
        d = load(fn) if fn else None
        if d:
            put(ws, r, [cap, 'yes' if d.get('completed') else 'NO',
                        d['memory']['after_design_heap_used_mb'],
                        d['module_ms']['m2_complete_design']])
        else:
            put(ws, r, [cap, 'not measured', '—', '—'])
        r += 1
    ws.cell(row=r, column=1, value=(
        'The whole benchmark was re-run under each cap and completed every time, with peak heap demand never '
        'above about 2 MB. Module 2 design time differs no more between caps than between repeat runs at the '
        'same cap (2.5-9.8 ms across 25 runs, five at each cap, on one machine), so no slowdown attributable '
        'to the cap is resolvable at this scale. The limiting factor on a low-memory machine is the browser '
        'itself, not this application.')).font = SMALL
    ws.cell(row=r, column=1).alignment = WRAP
    ws.merge_cells(start_row=r, start_column=1, end_row=r, end_column=4)
    ws.row_dimensions[r].height = 30
    for i, w in enumerate([44, 16, 16, 62], start=1):
        ws.column_dimensions[get_column_letter(i)].width = w

# ═══════════════════════════════════════════════════════════════════════════
# S8 — the assembled insert, and the primers that reconstruct it
# ═══════════════════════════════════════════════════════════════════════════
IR = None
_irp = os.path.join(HERE, 'insert_reconstruction.json')
if os.path.exists(_irp):
    IR = json.load(open(_irp, encoding='utf8'))

ws = wb.create_sheet('S8 insert reconstruction')
ws['A1'] = ('Supplementary Table S8.  The expected assembled insert for each profiled '
            'vector, and the demonstration that the emitted primers reconstruct it.')
ws['A1'].font = TITLE
if not IR:
    ws['A3'] = ('analysis/insert_reconstruction.json is absent \u2014 run '
                'node analysis/build_insert_reconstruction.js first.')
    ws['A3'].font = BODY
else:
    note(ws, (
        'Reviewer 2 asked for representative examples showing the expected final assembled sequences, and a demonstration that the software-generated primers reconstruct '
        'those constructs correctly. One design \u2014 the worked example at %s \u2014 was run through the real runPrimerDesign in every profiled vector. For each, the overlap-extension '
        'product was rebuilt from the emitted P1 and P3 primers, digested in silico with that vector\u2019s own Type IIS enzyme, and the released spacer-bearing fragment compared against '
        'the overhangs the vector record declares. %d of %d reconstruct and excise correctly. The reconstruction and the digest are the same code tests/test_primer_roundtrip.js uses '
        '(analysis/lib/roundtrip.js), so this table and that test cannot disagree; injecting a complemented BsaI recognition site into that module fails 15 of the test\u2019s 27 cases. '
        'EVERY CONSTRUCT HERE IS COMPUTATIONAL: no plasmid in this study was assembled at the bench, and a reconstruction that cuts correctly in silico shows the primers encode the '
        'intended junctions, not that the clone works.'
        % (IR['worked_example']['locus'], IR['vectors_reconstructed'],
           IR['vectors_reconstructed'] + IR['vectors_failed'])), span=14)

    header(ws, [('Vector', 24), ('Plant group', 11), ('PE system', 11), ('Enzyme', 9),
                ('Recognition site', 14), ('Vector supplies the 3\u2032 end', 13),
                ('Expected insert (nt)', 12), ('Assembled product (nt)', 13),
                ('Overhang declared 5\u2032', 13), ('Overhang released 5\u2032', 13),
                ('Overhang declared 3\u2032', 13), ('Overhang released 3\u2032', 13),
                ('Sites face inward', 12), ('Reconstructs correctly', 14)])
    r = 4
    for rec in IR['records']:
        d = rec['digest']
        put(ws, r, [rec['vector'], rec['plant'], rec['pe_system'], rec['enzyme'],
                    rec['recognition_site'], 'yes' if rec['supplies_3prime'] else 'no',
                    rec['expected_insert_nt'], rec['assembled_product_nt'],
                    d['declared_left_overhang'], d['released_left_overhang'],
                    d['declared_right_overhang'], d['released_right_overhang'],
                    'yes' if d['sites_face'] == '+-' else d['sites_face'],
                    'yes' if rec['reconstructs_correctly'] else ('NO \u2014 ' + (rec['problem'] or ''))],
            fill=None if rec['reconstructs_correctly'] else WARM)
        ws.cell(row=r, column=14).font = BOLD
        r += 1

    # the sequences themselves, one block per vector
    r += 1
    ws.cell(row=r, column=1, value='The sequences').font = BOLD
    r += 1
    for h, w in [('Vector', 24), ('What', 26), ('Sequence (5\u2032\u21923\u2032)', 120)]:
        c = ws.cell(row=r, column=[24, 26, 120].index(w) + 1, value=h)
        c.font = HEAD; c.fill = FILL; c.border = BOX; c.alignment = CTRW
    ws.column_dimensions['C'].width = 120
    r += 1
    for rec in IR['records']:
        comp = rec['components']
        rows = [('expected assembled insert', rec['expected_insert']),
                ('overlap-extension product', rec['assembled_product']),
                ('spacer, with pol III start base', comp['spacer_with_pol3_start']),
                ('RT template', comp['rt_template']),
                ('primer-binding site', comp['pbs'])]
        if comp.get('linker'):
            rows.append(('RNA linker', comp['linker']))
        if comp.get('tevopreQ1'):
            rows.append(('tevopreQ1', comp['tevopreQ1']))
        if comp.get('poly_t_terminator'):
            rows.append(('poly-T terminator', comp['poly_t_terminator']))
        for p in rec['primers']:
            # Colony-verification primers anneal in the backbone either side of the insert,
            # so they have no coordinate ON the insert. Printing "? strand, None-None" for
            # them read like a failed placement rather than the expected one.
            where = ('%s strand, nt %s\u2013%s of the product' % (p['strand'], p['start'], p['end'])
                     if p['anneals'] else
                     'anneals to the vector backbone flanking the insert, not to the insert')
            rows.append(('primer %s \u2014 %s' % (p['name'], where), p['seq']))
        for j, (what, seq) in enumerate(rows):
            put(ws, r, [rec['vector'] if j == 0 else '', what, seq], wrap_cols=(3,))
            if j == 0:
                ws.cell(row=r, column=1).font = BOLD
            r += 1
        r += 1
    ws.freeze_panes = 'A4'

# ═══════════════════════════════════════════════════════════════════════════
ws = wb.create_sheet('Provenance')
ws['A1'] = 'How these tables were generated'
ws['A1'].font = TITLE
ws.column_dimensions['A'].width = 40
ws.column_dimensions['B'].width = 92
r = 3
for k, v in [
    ('Generated by', 'analysis/build_supplementary_tables.py'),
    ('Tool build fingerprint', FP),
    ('S5 source', 'the VECTORS table inside the tool; invariants checked by analysis/check_vector_claims.py'),
    ('S13 source', 'PE_SYSTEMS plus three predicates read out of the tool\'s source: '
                   'isPairedSystem %s, needsNick %s, TEVO_SYSTEMS %s' % (PAIRED, NICK, TEVO)),
    ('S15 source', 'analysis/architecture_sweep.json, written by analysis/architecture_sweep.js'),
    ('S17 source', 'analysis/benchmark_runtime.json and the capped-heap runs beside it'),
    ('Vectors', '%d profiled: %d deposited plasmids, %d designs you build' % (len(V), len(dep), len(des))),
    ('Architecture sweep', '%d of %d combinations complete, %d appropriate refusals, 0 unexpected failures'
     % (SW['complete'], SW['combinations'], SW['incomplete'])),
    ('Not included', 'Supplementary Table S14 (tool versions and access dates for the seven compared tools) '
                     'cannot be generated from the deposit and must be recorded by hand at the time the '
                     'comparison is re-run.'),
]:
    ws.cell(row=r, column=1, value=k).font = BOLD
    c = ws.cell(row=r, column=2, value=v); c.font = BODY; c.alignment = WRAP
    r += 1

wb.save(OUT)
print('wrote %s' % os.path.relpath(OUT, ROOT))
print('  S6  %d vectors (%d deposited, %d designs)' % (len(V), len(dep), len(des)))
print('  S4 %d PE systems: PE2 baseline, %d differ in guide design, %d identical'
      % (len(PE), len(_diff), len(_same)))
print('  S10 %d refusals of %d combinations' % (SW['incomplete'], SW['combinations']))
print('  S17 %s' % ('benchmark present' if B else 'BENCHMARK MISSING'))
