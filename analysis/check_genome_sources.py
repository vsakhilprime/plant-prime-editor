#!/usr/bin/env python3
"""
check_genome_sources.py -- Module 1's genome resources, asked mechanically.

WHY THIS EXISTS. Reviewer 1 point 4 asked for more genome resources in Module 1.
Checking whether the existing ones worked, before adding more, found a wrong-locus bug
and five identifier examples the interface advertised that no longer resolve. Nothing
had ever tested them, because testing them means asking an external service whether an
identifier still means what the interface claims.

This has two halves, and the first needs no network.

OFFLINE (always runs). The locus-verification guard is exercised directly against
synthetic records: a wheat identifier naming chromosome 1A paired with a record on 1B
must be refused; a cultivar-assembly record for a TraesCS identifier must be refused; a
record whose returned id is a different gene must be refused; and correct records for
Arabidopsis, rice, maize, soybean and cucumber must pass. A guard that accepts
everything would pass a test that only ever feeds it good input, so most of these cases
are bad input.

LIVE (skipped without --live). Every identifier the interface advertises in a hint or
placeholder is resolved against the endpoint that tab routes to, and the result is
compared with what the tab claims. This is the check that catches an external database
renaming its identifiers under us, which is what had already happened to maize GRMZM*,
barley HORVU*Hr*, and tomato Solyc*.

FAILS ON THE PRE-FIX BUILD: _enVerifyRecord does not exist there, and the first
assertion says so rather than passing vacuously.

Run:  python3 analysis/check_genome_sources.py          # offline guard tests
      python3 analysis/check_genome_sources.py --live   # also resolve advertised IDs
"""
import json
import os
import re
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
LIVE = '--live' in sys.argv

P = [0]
F = []


def ck(name, ok, detail=''):
    if ok:
        P[0] += 1
    else:
        F.append(name)
    print('%s %-62s %s' % ('  ok  ' if ok else ' FAIL ', name, detail))


def node(expr):
    """Evaluate an expression inside the loaded tool and return its JSON.

    The expression text is handed to vm.runInContext so it evaluates in the TOOL's
    sandbox. An earlier version interpolated it into the Node script directly, where it
    evaluated in Node's own scope instead: every `typeof` came back "undefined" and the
    checker reported that the build had no locus verification when it has.
    """
    js = ('const vm=require("vm");'
          'const {ctx}=require(process.env.PPE_ROOT+"/tests/lib/load_tool.js");'
          'console.log("@@"+JSON.stringify(vm.runInContext(%s, ctx)));' % json.dumps(expr))
    env = dict(os.environ, PPE_ROOT=ROOT)
    r = subprocess.run(['node', '-e', js], capture_output=True, text=True, cwd=ROOT, env=env)
    for line in r.stdout.split('\n'):
        if line.startswith('@@'):
            return json.loads(line[2:])
    sys.exit('could not evaluate in the tool context:\n' + (r.stdout + r.stderr)[-700:])


print('Module 1 genome resources\n')

present = node('({v: typeof _enVerifyRecord, c: typeof _enChromFromId, '
               'd: typeof _enParseDesc})')
ck('the locus-verification guard exists', present['v'] == 'function', present['v'])
if present['v'] != 'function':
    print('\nthis build has no locus verification; nothing further to check')
    sys.exit(1)
ck('the identifier chromosome parser exists', present['c'] == 'function')
ck('the desc parser exists', present['d'] == 'function')

# ── 1. chromosome encoded in the identifier ─────────────────────────────────
print('\n1.  CHROMOSOME READ FROM THE IDENTIFIER\n')
CHROM_CASES = [
    ('TraesCS1A02G000100', '1A'),
    ('TraesCS3B02G079600', '3B'),
    ('TraesCS7D02G100100', '7D'),
    ('HORVU.MOREX.r3.1HG0005200', '1H'),
    ('HORVU1Hr1G000010', '1H'),
    ('AT1G01010', None),            # nothing else encodes its chromosome
    ('Zm00001eb000250', None),
    ('GLYMA_01G000100', None),
    ('Csa_1G000010', None),
    ('Os01g0100100', None),
]
got = node('[%s].map(function(x){return _enChromFromId(x);})'
           % ','.join(json.dumps(c[0]) for c in CHROM_CASES))
for (ident, want), g in zip(CHROM_CASES, got):
    ck('%-28s -> %s' % (ident, 'chromosome %s' % want if want else 'no chromosome encoded'),
       g == want, '' if g == want else 'got %r' % g)

# ── 2. the guard refuses what it must ───────────────────────────────────────
print('\n2.  THE GUARD, FED BAD RECORDS (each of these MUST be refused)\n')
BAD = [
    ('wheat 1A identifier, record on 1B',
     'TraesCS1A02G000100', ['TraesCS1A02G000100'],
     {'id': 'TraesCS1A02G000100', 'species': 'triticum_aestivum_alchemy',
      'desc': 'primary_assembly:GCA951799155v1:1B:63290173:63326822:1'}),
    ('wheat identifier, right chromosome but a cultivar assembly',
     'TraesCS3B02G079600', ['TraesCS3B02G079600'],
     {'id': 'TraesCS3B02G079600', 'species': 'triticum_aestivum_alchemy',
      'desc': 'primary_assembly:GCA951799155v1:3B:47024019:47027355:1'}),
    ('a different gene returned than the one requested',
     'AT1G01010', ['AT1G01010'],
     {'id': 'AT1G99999', 'species': 'arabidopsis_thaliana',
      'desc': 'chromosome:TAIR10:1:3631:5899:1'}),
    ('barley 1H identifier, record on 5H',
     'HORVU.MOREX.r3.1HG0005200', ['HORVU.MOREX.r3.1HG0005200'],
     {'id': 'HORVU.MOREX.r3.1HG0005200', 'species': 'hordeum_vulgare',
      'desc': 'chromosome:MorexV3_pseudomolecules_assembly:5H:1000:2000:1'}),
]
for label, req, cands, rec in BAD:
    msg = node('_enVerifyRecord(%s,%s,%s)'
               % (json.dumps(req), json.dumps(cands), json.dumps(rec)))
    ck('refused: ' + label, bool(msg),
       (msg or 'ACCEPTED -- the guard let it through')[:46] + ('…' if msg and len(msg) > 46 else ''))

print('\n3.  THE GUARD, FED CORRECT RECORDS (each of these MUST pass)\n')
GOOD = [
    ('Arabidopsis AT1G01010 on TAIR10 chr 1',
     'AT1G01010', ['AT1G01010'],
     {'id': 'AT1G01010', 'species': 'arabidopsis_thaliana',
      'desc': 'chromosome:TAIR10:1:3631:5899:1'}),
    ('rice Os01g0100100 on IRGSP-1.0 chr 1',
     'Os01g0100100', ['Os01g0100100'],
     {'id': 'Os01g0100100', 'species': 'oryza_sativa',
      'desc': 'chromosome:IRGSP-1.0:1:2983:10815:1'}),
    ('maize Zm00001eb000250 on B73 v5 chr 1',
     'Zm00001eb000250', ['Zm00001eb000250'],
     {'id': 'Zm00001eb000250', 'species': 'zea_mays',
      'desc': 'chromosome:Zm-B73-REFERENCE-NAM-5.0:1:34617:40204:1'}),
    ('soybean GLYMA_01G000100 on Glycine_max_v2.1',
     'Glyma.01G000100', ['GLYMA_01G000100'],
     {'id': 'GLYMA_01G000100', 'species': 'glycine_max',
      'desc': 'chromosome:Glycine_max_v2.1:1:27355:28320:-1'}),
    ('cucumber Csa_1G000010 on ASM407v2',
     'Csa_1G000010', ['Csa_1G000010'],
     {'id': 'Csa_1G000010', 'species': 'cucumis_sativus',
      'desc': 'chromosome:ASM407v2:1:2952:4284:-1'}),
    ('tomato, resolved through the gene- prefixed candidate',
     'Solyc01g006370.3', ['Solyc01g006370.3', 'gene-Solyc01g006370.3'],
     {'id': 'gene-Solyc01g006370.3', 'species': 'solanum_lycopersicum_gca000188115v5cm',
      'desc': 'chromosome:SL4.0:CM001064.4:1:22386:1'}),
    ('barley on its own chromosome',
     'HORVU.MOREX.r3.1HG0005200', ['HORVU.MOREX.r3.1HG0005200'],
     {'id': 'HORVU.MOREX.r3.1HG0005200', 'species': 'hordeum_vulgare',
      'desc': 'chromosome:MorexV3_pseudomolecules_assembly:1H:1000:2191:1'}),
    ('wheat on the IWGSC reference, not a cultivar',
     'TraesCS1A02G002000', ['TraesCS1A02G002000'],
     {'id': 'TraesCS1A02G002000', 'species': 'triticum_aestivum',
      'desc': 'chromosome:IWGSC:1A:1251000:1253000:1'}),
]
for label, req, cands, rec in GOOD:
    msg = node('_enVerifyRecord(%s,%s,%s)'
               % (json.dumps(req), json.dumps(cands), json.dumps(rec)))
    ck('passed: ' + label, msg is None, '' if msg is None else 'REFUSED: ' + str(msg)[:44])

# ── 4. the identifier forms ensemblFetch will try ──────────────────────────
print('\n4.  IDENTIFIER FORMS TRIED (tomato needs the gene- prefix AND the version)\n')
src = open(os.path.join(ROOT, 'plant_prime_editor_v1.0.html'), encoding='utf8').read()
ck('ensemblFetch no longer strips the version unconditionally',
   "const id = geneId.trim().replace(/\\.\\d+$/, '')" not in src)
ck('ensemblFetch builds a candidate list', 'const _cands = [];' in src)
ck("a gene- prefixed candidate is tried", "_push('gene-' + raw);" in src)
ck('solFetch keeps the version suffix',
   "async function solFetch(itag) {\n  // Ensembl needs the version suffix" in src)

# ── 5. every tab the interface offers has a route ──────────────────────────
print('\n5.  EVERY TAB HAS A ROUTE\n')
tabs = node('Object.keys(DB_CONFIGS)')
print('    %d tabs: %s\n' % (len(tabs), ', '.join(tabs)))
for t in tabs:
    ck('tab "%s" is dispatched' % t, ("_activeDB === '%s'" % t) in src)
cfg = node('DB_CONFIGS')
for t in tabs:
    c = cfg[t]
    ck('tab "%s" states a hint and a placeholder' % t,
       bool(c.get('hint')) and bool(c.get('placeholder')))

# ── 6. no retired identifier is still advertised ───────────────────────────
print('\n6.  RETIRED IDENTIFIERS MUST NOT BE ADVERTISED AS EXAMPLES\n')
# These no longer resolve anywhere. Each was advertised in a placeholder or named as an
# example until 24 November 2026. They may still be MENTIONED, as long as the text says
# they are retired -- so this checks placeholders, and hints only outside such a mention.
RETIRED = ['GRMZM2G171612', 'HORVU1Hr1G000010', 'Solyc01g005000.3', 'Solyc07g062650.3']
for r in RETIRED:
    in_ph = [t for t in tabs if r in (cfg[t].get('placeholder') or '')]
    ck('not offered in any placeholder: %s' % r, not in_ph, ', '.join(in_ph))
mentions = {t: cfg[t]['hint'] for t in tabs
            if 'GRMZM' in (cfg[t].get('hint') or '') or 'HORVU*Hr' in (cfg[t].get('hint') or '')}
for t, h in mentions.items():
    ck('tab "%s" says GRMZM/HORVU*Hr are retired where it names them' % t,
       'retire' in h.lower() or 'older' in h.lower() or 'not in the current' in h.lower(),
       h[:52])

# ── 7. live resolution ─────────────────────────────────────────────────────
print('\n7.  LIVE RESOLUTION OF EVERY ADVERTISED IDENTIFIER\n')
if not LIVE:
    print('    skipped (pass --live). This is the half that catches an external')
    print('    database renaming its identifiers; it needs network access.')
else:
    import time
    import urllib.error
    import urllib.request

    # Tabs that route to Ensembl, and so can be resolved this way. The others route to
    # NCBI (ncbi, rapdb, rgap) or are deliberate link-outs (phytozome, wheaturgi,
    # legumeinfo) and are not resolvable here.
    ENS_TABS = {'ensembl', 'sol', 'tair', 'gramene', 'soybase', 'maizegdb', 'cugendb'}
    TOKEN = re.compile(
        r'\b(?:gene-Solyc\d{2}g\d{6}\.\d|Solyc\d{2}g\d{6}(?:\.\d)?|AT[1-5CM]G\d{5}'
        r'|Os\d{2}g\d{7}|Zm\d{5}\w+|TraesCS\w+|HORVU[\w.]*\d+|SORBI_\w+|Bradi\w+'
        r'|GLYMA_\w+|Glyma\.\w+|Cla97C\w+|Csa_\w+|GRMZM\w+)\b')

    def resolve(ident):
        u = ('https://rest.ensembl.org/sequence/id/'
             + urllib.parse.quote(ident, safe='')
             + '?content-type=application/json&type=genomic')
        try:
            d = json.loads(urllib.request.urlopen(u, timeout=30).read().decode())
        except urllib.error.HTTPError as e:
            try:
                d = json.loads(e.read().decode())
            except Exception:
                d = {'error': 'HTTP %s' % e.code}
        except Exception as e:
            return None, str(e)[:40]
        if 'error' in d:
            return None, str(d['error'])[:46]
        return d, None

    import urllib.parse
    checked = 0
    for t in tabs:
        if t not in ENS_TABS:
            continue
        text = (cfg[t].get('hint') or '') + ' ' + (cfg[t].get('placeholder') or '')
        # Scan with positions so a wildcard STEM can be told from an identifier. A hint
        # that reads "maize (Zm00001eb*)" or "barley (HORVU.MOREX.r3.*)" names a family,
        # not a gene, and an earlier version of this loop sent those stems to Ensembl and
        # reported the tool at fault when they did not resolve.
        idents = []
        for m in TOKEN.finditer(text):
            tail = text[m.end():m.end() + 3]
            if tail.lstrip('.').startswith('*'):
                continue                      # a family stem, not an identifier
            if m.group(0) not in idents:
                idents.append(m.group(0))
        for ident in idents:
            # A hint may name a retired identifier in order to say it is retired.
            if ident in RETIRED or ident == 'GRMZM2G171612':
                continue
            checked += 1
            # Probe the way the TAB does: ensemblFetch tries the identifier as given, with
            # the version stripped, and with a "gene-" prefix, so an input that only
            # resolves in its prefixed form still works in the interface. Testing the bare
            # form alone reported the Sol Genomics tab as broken when it resolves.
            cand_list = node('(function(raw){var c=[];var p=function(x){'
                             'if(x&&c.indexOf(x)<0)c.push(x);};p(raw);'
                             'p(raw.replace(/\\.\\d+$/,""));'
                             'if(!/^gene-/i.test(raw)){p("gene-"+raw);'
                             'p("gene-"+raw.replace(/\\.\\d+$/,""));}return c;})(%s)'
                             % json.dumps(ident))
            if t == 'soybase':
                cand_list = [ident.upper().replace('GLYMA.', 'GLYMA_')] + cand_list
            d, err, probe = None, None, ident
            for c in cand_list:
                d, err = resolve(c)
                if d is not None:
                    probe = c
                    break
                time.sleep(0.15)
            if d is None:
                ck('%-10s %-30s resolves' % (t, ident), False,
                   '%s  (tried %s)' % (err or 'no record', ', '.join(cand_list)))
            else:
                parts = (d.get('desc') or '').split(':')
                asm = parts[1] if len(parts) > 1 else '?'
                chrom = parts[2] if len(parts) > 2 else '?'
                # and the guard must accept what came back
                msg = node('_enVerifyRecord(%s,%s,%s)'
                           % (json.dumps(ident), json.dumps([probe, ident]),
                              json.dumps({'id': d.get('id'), 'species': d.get('species'),
                                          'desc': d.get('desc')})))
                if t == 'gramene' and ident.startswith('TraesCS'):
                    # the known case: this MUST be refused, not accepted
                    ck('%-10s %-30s correctly refused' % (t, ident), bool(msg),
                       '%s chr %s' % (asm, chrom))
                else:
                    ck('%-10s %-30s resolves and verifies' % (t, ident), msg is None,
                       '%s chr %s %d nt%s' % (asm, chrom, len(d.get('seq', '')),
                                              '' if msg is None else '  REFUSED'))
            time.sleep(0.25)
    print('\n    %d advertised identifier(s) resolved live' % checked)

print('\n%d passed, %d failed' % (P[0], len(F)))
for f in F:
    print('   FAILED: %s' % f)
sys.exit(1 if F else 0)
