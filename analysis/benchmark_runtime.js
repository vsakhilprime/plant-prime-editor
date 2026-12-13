// benchmark_runtime.js
//
// Reviewer 1 point 12: "if the user's laptop has a smaller memory capacity, will the
// author's tool still function properly? This remains unknown. Therefore, it is
// recommended that the author conduct a case study to add information on the actual
// memory requirements and computational time efficiency of this tool."
//
// It was unknown because we had never measured it. This measures it.
//
// WHY IN A BROWSER. The tool is a single static HTML file whose analysis runs entirely
// in the user's browser, so the quantity that matters is renderer-process cost, not the
// cost of the same functions under Node. Everything here is measured in headless
// Chromium over the file:// URL -- which is also how a reader who downloads the deposit
// runs it -- with every request other than the file itself blocked, so the JavaScript
// path is measured genuinely offline.
//
// WORST CASE, NOT BEST CASE. An earlier version of this script timed Module 1 on
// near-identical sequence pairs and reported sub-millisecond alignments that scaled
// SUBLINEARLY with length. That was a measurement artefact: runJSAnalysis takes a
// k-mer-anchored fast path when the two sequences share long exact anchors, which two
// alleles of the same gene usually do. The honest figure is the cost when they do not,
// so Module 1 is now measured across a divergence x length matrix that includes
// unrelated sequences of equal length -- the case with no anchors at all.
//
// THE LOW-MEMORY QUESTION is answered by re-running under a hard V8 old-space cap:
//   node analysis/benchmark_runtime.js --heap-cap 64
// A tool that needs more than the cap throws or is killed; one that completes has shown
// it fits. Reported alongside the renderer process's resident set size, which is the
// number that decides whether a machine can run it at all.
//
// WHAT IS NOT CLAIMED. These are one machine's numbers. They are reported so a reader
// can judge the order of magnitude and re-measure on their own hardware, which is why
// this script is deposited rather than only its output. Absolute times scale with CPU;
// the memory figures are the more transferable number.
//
// Run:  node analysis/benchmark_runtime.js [--reps 11] [--pyodide] [--heap-cap MB]
//       node analysis/benchmark_runtime.js --json > analysis/benchmark_runtime.json

const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');

const ROOT = path.join(__dirname, '..');
const TOOL = path.join(ROOT, 'plant_prime_editor_v1.0.html');

const argv = process.argv.slice(2);
const opt = (name, dflt) => { const i = argv.indexOf('--' + name);
  return i >= 0 && argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : dflt; };
const flag = name => argv.includes('--' + name);

const REPS = parseInt(opt('reps', '11'), 10);
const HEAP_CAP = opt('heap-cap', null);
const WANT_PYODIDE = flag('pyodide');
const AS_JSON = flag('json');

const W = JSON.parse(fs.readFileSync(path.join(ROOT, 'analysis', 'worked_example.json'), 'utf8'));
const SEQ = fs.readFileSync(path.join(ROOT, W.sequence_file), 'utf8').trim();

const log = (...a) => { if (!AS_JSON) console.log(...a); };
const MB = b => (b / 1048576);
const f1 = x => (Number.isFinite(x) ? x.toFixed(1) : 'n/a');
const f2 = x => (Number.isFinite(x) ? x.toFixed(2) : 'n/a');

const median = xs => { const s = [...xs].sort((a, b) => a - b);
  return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2; };
const iqr = xs => { const s = [...xs].sort((a, b) => a - b);
  const qq = p => s[Math.min(s.length - 1, Math.floor(p * (s.length - 1)))];
  return [qq(0.25), qq(0.75)]; };

// Deterministic synthetic sequences: composition and divergence fixed, length varied.
function synth(n, seed) {
  let s = seed >>> 0, out = '';
  for (let i = 0; i < n; i++) { s = (s * 1664525 + 1013904223) >>> 0; out += 'ACGT'[(s >>> 16) & 3]; }
  return out;
}
function subs(seq, k, seed) {
  let s = seed >>> 0; const a = seq.split('');
  for (let i = 0; i < k; i++) {
    s = (s * 1664525 + 1013904223) >>> 0; const p = s % a.length;
    s = (s * 1664525 + 1013904223) >>> 0; a[p] = 'ACGT'[(s >>> 16) & 3];
  }
  return a.join('');
}

// Resident set size of a Chromium child process, read from /proc on Linux. CDP exposes
// cpuTime per process but not memory, and RSS is the figure that decides whether a
// low-memory machine can run the page at all.
function rssMB(pid) {
  try {
    const st = fs.readFileSync('/proc/' + pid + '/status', 'utf8');
    const m = st.match(/^VmRSS:\s+(\d+)\s+kB/m);
    return m ? Number(m[1]) / 1024 : NaN;
  } catch (e) { return NaN; }
}

(async () => {
  const args = ['--no-sandbox', '--disable-dev-shm-usage', '--enable-precise-memory-info'];
  if (HEAP_CAP) args.push('--js-flags=--max-old-space-size=' + HEAP_CAP);
  // Only the optional Pyodide measurement needs the network, and only that measurement
  // needs a proxy. Sections A-D block every non-file request regardless.
  const launch = { headless: true, args };
  if (WANT_PYODIDE && process.env.HTTPS_PROXY) {
    launch.proxy = { server: process.env.HTTPS_PROXY };
    launch.ignoreHTTPSErrors = true;
    args.push('--ignore-certificate-errors');
  }
  const browser = await chromium.launch(launch);

  const result = {
    measured: new Date().toISOString(),
    tool_bytes: fs.statSync(TOOL).size,
    reps: REPS,
    heap_cap_mb: HEAP_CAP ? Number(HEAP_CAP) : null,
    chromium: browser.version(),
    node: process.version,
    platform: process.platform + '/' + process.arch,
  };

  log('Plant Prime Editor — runtime benchmark');
  log('  file            %s MB (%d bytes)', MB(result.tool_bytes).toFixed(2), result.tool_bytes);
  log('  chromium        %s   (%s)', result.chromium, result.platform);
  log('  V8 old-space    %s', HEAP_CAP ? HEAP_CAP + ' MB (capped)' : 'default');
  log('  reps            %d', REPS);
  log('  network         blocked except the file itself\n');

  // ── A. cold load ─────────────────────────────────────────────────────────
  log('A.  COLD LOAD  (fresh browser context each rep, no cache)\n');
  const dcl = [], ld = [], ready = [];
  for (let i = 0; i < REPS; i++) {
    const cx = await browser.newContext();
    const pg = await cx.newPage();
    await pg.route('**', r => r.request().url().startsWith('file:') ? r.continue() : r.abort());
    await pg.goto('file://' + TOOL, { waitUntil: 'load' });
    const t = await pg.evaluate(() => {
      const n = performance.getEntriesByType('navigation')[0];
      const names = ['findSpacers', 'genPBS', 'genRT', 'genNickSgRNA', 'runPrimerDesign',
                     'collectAllResults', 'runJSAnalysis'];
      const missing = names.filter(x => typeof window[x] !== 'function');
      return { dcl: n.domContentLoadedEventEnd - n.startTime,
               load: n.loadEventEnd - n.startTime, missing };
    });
    if (t.missing.length) throw new Error('not callable after load: ' + t.missing.join(', '));
    dcl.push(t.dcl); ld.push(t.load); ready.push(t.load);
    await cx.close();
  }
  const rep = (label, xs, unit) => {
    const [a, b] = iqr(xs);
    log('    %s median %s %s   IQR %s–%s', label.padEnd(32),
      f1(median(xs)).padStart(7), unit, f1(a), f1(b));
    return { median: +f1(median(xs)), iqr: [+f1(a), +f1(b)] };
  };
  result.load = {
    dom_content_loaded_ms: rep('DOMContentLoaded', dcl, 'ms'),
    load_event_ms: rep('load event, design surface live', ld, 'ms'),
  };

  // ── B. memory ────────────────────────────────────────────────────────────
  // Baseline first. A renderer process costs well over a hundred megabytes before it
  // has been given anything to render, so the tool's own footprint is the DIFFERENCE
  // from a blank page in the same browser. Reporting the absolute RSS alone would
  // attribute Chromium's own cost to the tool.
  let rssBlank = NaN;
  try {
    const cxb = await browser.newContext();
    const pgb = await cxb.newPage();
    await pgb.goto('about:blank', { waitUntil: 'load' });
    const bsb = await browser.newBrowserCDPSession();
    const { processInfo } = await bsb.send('SystemInfo.getProcessInfo');
    const rs = processInfo.filter(p => p.type === 'renderer');
    if (rs.length) rssBlank = rssMB(rs[rs.length - 1].id);
    await cxb.close();
  } catch (e) { /* not available on this build */ }

  const cx = await browser.newContext();
  const page = await cx.newPage();
  await page.route('**', r => r.request().url().startsWith('file:') ? r.continue() : r.abort());
  await page.goto('file://' + TOOL, { waitUntil: 'load' });
  const cdp = await cx.newCDPSession(page);
  await cdp.send('Performance.enable');
  await cdp.send('HeapProfiler.enable');
  const gc = () => cdp.send('HeapProfiler.collectGarbage');
  const heap = async () => {
    const { metrics } = await cdp.send('Performance.getMetrics');
    const g = n => (metrics.find(x => x.name === n) || {}).value;
    return { used: g('JSHeapUsedSize'), total: g('JSHeapTotalSize') };
  };
  const counters = () => cdp.send('Memory.getDOMCounters');

  // the renderer's own pid, so RSS can be read from /proc
  let rendererPid = null;
  try {
    const bs = await browser.newBrowserCDPSession();
    const { processInfo } = await bs.send('SystemInfo.getProcessInfo');
    const r = processInfo.filter(p => p.type === 'renderer');
    rendererPid = r.length ? r[r.length - 1].id : null;
  } catch (e) { /* not available on this build */ }

  await gc();
  const h0 = await heap();
  const c0 = await counters();
  const rss0 = rendererPid ? rssMB(rendererPid) : NaN;
  const limit = await page.evaluate(() =>
    (performance.memory ? performance.memory.jsHeapSizeLimit : null));

  log('\nB.  MEMORY\n');
  log('    after load, idle, post-GC        %s MB JS heap used, %s MB allocated',
      f1(MB(h0.used)), f1(MB(h0.total)));
  if (Number.isFinite(rssBlank)) log('    blank-page renderer RSS          %s MB   (Chromium baseline)', f1(rssBlank));
  if (Number.isFinite(rss0)) log('    renderer RSS with the tool open  %s MB', f1(rss0));
  if (Number.isFinite(rss0) && Number.isFinite(rssBlank))
    log('    the tool\'s own footprint         %s MB over a blank page', f1(rss0 - rssBlank));
  log('    DOM                              %d nodes, %d documents, %d listeners',
      c0.nodes, c0.documents, c0.jsEventListeners);
  if (limit) log('    V8 heap limit this run           %s MB', f1(MB(limit)));

  // run a complete design, then re-measure
  // The module state (m2Data, selectedVec, allPrimers, selSpacer, peSystem …) is declared
  // with top-level `let`, so it lives in the global LEXICAL environment, not on `window`.
  // Assigning window.m2Data creates a shadowed own property and leaves the binding
  // runPrimerDesign closes over still null -- which is how an earlier version of this
  // script failed. Assign the bare names so they resolve to the real bindings.
  await page.evaluate(({ seq, W }) => {
    window.__seq = seq; window.__W = W;
    const e = [{ genomicPos: W.edit_pos0, type: 'SNP', ref: seq[W.edit_pos0], alt: W.edit_to }];
    const all = findSpacers(seq, 'NGG', 20, W.edit_pos0, e);
    const i = all.findIndex(s => s.spacer === W.spacer);
    if (i < 0) throw new Error('the worked-example spacer is not among the candidates');
    const sp = all[i];
    const pb = genPBS(seq, sp.nickPosGenomic, sp.strand, W.pbs_min, W.pbs_max, sp.spacer);
    const rt = genRT(seq, sp.nickPosGenomic, e, sp.strand, W.rt_min, W.rt_max, sp.spacer, pb[0].seq);
    const nk = genNickSgRNA(seq, sp.nickPosGenomic, sp.strand, e, 'NGG', 20) || [];
    designResult = { spacers: all, pbsCandidates: pb, rtCandidates: rt, nickSgRNAs: nk,
      genomicSeq: seq, genomicEditPos: W.edit_pos0, allEdits: e,
      geneLength: seq.length, target: { seq_name: 'OsALS' } };
    window.designResult = designResult;
    selSpacer = i; selPBS = 0; selRT = 0;
    peSystem = W.pe_system; selectedPAM = 'NGG'; plantType = 'rice';
    selectedVec = VECTORS.find(v => v.id === W.vector_id);
    if (!selectedVec) throw new Error('worked-example vector not in VECTORS: ' + W.vector_id);
    m2Data = { peSystem: W.pe_system, spacer: sp, rt: rt[0], pbs: pb[0],
      genomicSeq: seq, nickSgRNAs: nk, selectedNick: nk.length ? nk[0] : null };
    window._m3EditableSeqs = null; allPrimers.length = 0;
    selectedCloningStrategy = 'gg';
    runPrimerDesign();
    if (!allPrimers.length) throw new Error('runPrimerDesign produced no primers');
    window.__design = { spacers: all.length, pbs: pb.length, rt: rt.length,
                        nick: nk.length, primers: allPrimers.length };
  }, { seq: SEQ, W });

  const h1 = await heap();
  await gc();
  const h2 = await heap();
  const rss1 = rendererPid ? rssMB(rendererPid) : NaN;
  const design = await page.evaluate(() => window.__design);

  log('    after a complete design          %s MB JS heap used', f1(MB(h1.used)));
  log('    same, post-GC                    %s MB JS heap used', f1(MB(h2.used)));
  log('    the design itself retains        %s MB', f1(MB(h2.used - h0.used)));
  if (Number.isFinite(rss1)) log('    renderer RSS after the design    %s MB', f1(rss1));
  log('    (%d spacers, %d PBS, %d RT, %d nick sgRNA, %d primers)',
      design.spacers, design.pbs, design.rt, design.nick, design.primers);

  result.memory = {
    idle_heap_used_mb: +f1(MB(h0.used)),
    idle_heap_total_mb: +f1(MB(h0.total)),
    blank_page_renderer_rss_mb: Number.isFinite(rssBlank) ? +f1(rssBlank) : null,
    idle_renderer_rss_mb: Number.isFinite(rss0) ? +f1(rss0) : null,
    tool_footprint_over_blank_mb: (Number.isFinite(rss0) && Number.isFinite(rssBlank))
      ? +f1(rss0 - rssBlank) : null,
    after_design_heap_used_mb: +f1(MB(h1.used)),
    after_design_gc_heap_used_mb: +f1(MB(h2.used)),
    design_retained_mb: +f1(MB(h2.used - h0.used)),
    after_design_renderer_rss_mb: Number.isFinite(rss1) ? +f1(rss1) : null,
    v8_heap_limit_mb: limit ? +f1(MB(limit)) : null,
    dom_nodes: c0.nodes, documents: c0.documents, listeners: c0.jsEventListeners,
    design_sizes: design,
  };

  // ── C. per-module wall clock ─────────────────────────────────────────────
  // performance.now() is coarse in Chromium, so each operation runs in an inner loop
  // long enough to clear the clock's resolution and the per-call cost is divided out.
  // Timing a sub-millisecond call directly reports 0.00 ms, which an earlier version
  // of this script did for collectAllResults.
  log('\nC.  PER-MODULE WALL CLOCK  (inner-looped past clock resolution; median of %d)\n', REPS);
  const timings = await page.evaluate(({ reps }) => {
    const seq = window.__seq, W = window.__W;
    const e = [{ genomicPos: W.edit_pos0, type: 'SNP', ref: seq[W.edit_pos0], alt: W.edit_to }];
    const all = findSpacers(seq, 'NGG', 20, W.edit_pos0, e);
    const sp = all[all.findIndex(s => s.spacer === W.spacer)];
    const pb = genPBS(seq, sp.nickPosGenomic, sp.strand, W.pbs_min, W.pbs_max, sp.spacer);
    const rt = genRT(seq, sp.nickPosGenomic, e, sp.strand, W.rt_min, W.rt_max, sp.spacer, pb[0].seq);

    const out = {};
    const time = (name, fn) => {
      // grow the inner loop until one block exceeds 20 ms
      let k = 1;
      while (k < 1e6) {
        const t0 = performance.now();
        for (let j = 0; j < k; j++) fn();
        if (performance.now() - t0 >= 20) break;
        k *= 4;
      }
      const per = [];
      for (let i = 0; i < reps; i++) {
        const t0 = performance.now();
        for (let j = 0; j < k; j++) fn();
        per.push((performance.now() - t0) / k);
      }
      per.sort((a, b) => a - b);
      out[name] = { ms: per[(per.length - 1) >> 1], inner_loop: k };
    };

    time('m2_findSpacers', () => findSpacers(seq, 'NGG', 20, W.edit_pos0, e));
    time('m2_genPBS', () => genPBS(seq, sp.nickPosGenomic, sp.strand, W.pbs_min, W.pbs_max, sp.spacer));
    time('m2_genRT', () => genRT(seq, sp.nickPosGenomic, e, sp.strand, W.rt_min, W.rt_max, sp.spacer, pb[0].seq));
    time('m2_genNickSgRNA', () => genNickSgRNA(seq, sp.nickPosGenomic, sp.strand, e, 'NGG', 20));
    time('m3_runPrimerDesign', () => runPrimerDesign());
    time('export_collectAllResults', () => collectAllResults());
    if (typeof _ppeXlsxBytes === 'function') time('export_xlsx_workbook', () => _ppeXlsxBytes());
    return out;
  }, { reps: REPS });

  const order = ['m2_findSpacers', 'm2_genPBS', 'm2_genRT', 'm2_genNickSgRNA',
                 'm3_runPrimerDesign', 'export_collectAllResults', 'export_xlsx_workbook'];
  order.filter(k => k in timings).forEach(k =>
    log('    %s %s ms   (x%d per block)', k.padEnd(28),
        f2(timings[k].ms).padStart(8), timings[k].inner_loop));
  const m2total = ['m2_findSpacers', 'm2_genPBS', 'm2_genRT', 'm2_genNickSgRNA']
    .reduce((a, k) => a + (timings[k] ? timings[k].ms : 0), 0);
  log('    %s %s ms', 'Module 2, complete design'.padEnd(28), f2(m2total).padStart(8));
  result.module_ms = {};
  Object.keys(timings).forEach(k => { result.module_ms[k] = +timings[k].ms.toFixed(3); });
  result.module_ms.m2_complete_design = +m2total.toFixed(3);

  // ── D. Module 1: divergence x length ────────────────────────────────────
  log('\nD.  MODULE 1 ALIGNMENT  (synthetic pairs, fixed seed; worst case included)\n');
  const lengths = [600, 1200, 2400, 4800];
  const kinds = [
    ['identical', (a, n) => a],
    ['1% substitutions', (a, n) => subs(a, Math.max(1, Math.round(n * 0.01)), 11 + n)],
    ['10% substitutions', (a, n) => subs(a, Math.round(n * 0.10), 13 + n)],
    ['30% substitutions', (a, n) => subs(a, Math.round(n * 0.30), 17 + n)],
    ['30 nt deletion', (a, n) => a.slice(0, Math.floor(n / 2)) + a.slice(Math.floor(n / 2) + 30)],
    ['unrelated (no anchors)', (a, n) => synth(n, 99991 + n)],
  ];
  const cases = [];
  lengths.forEach(n => { const a = synth(n, 7 + n);
    kinds.forEach(([label, make]) => cases.push({ label, n, a, b: make(a, n) })); });

  const align = await page.evaluate(({ cases }) => {
    const out = [];
    for (const c of cases) {
      const ts = []; let nv = 0, err = '';
      for (let i = 0; i < 5; i++) {
        const t0 = performance.now();
        try {
          const r = runJSAnalysis([{ name: 'Ref', seq: c.a }, { name: 'Var', seq: c.b }], 0, false);
          nv = r && r.nt_variants ? r.nt_variants.length : 0;
        } catch (e) { err = e.message; }
        ts.push(performance.now() - t0);
      }
      ts.sort((x, y) => x - y);
      out.push({ label: c.label, nt: c.n, ms: ts[2], variants: nv, err });
    }
    return out;
  }, { cases });

  log('    %s%s   variants', 'divergence'.padEnd(24),
      lengths.map(n => (n + ' nt').padStart(11)).join(''));
  const matrix = {};
  kinds.forEach(([label]) => {
    const row = align.filter(a => a.label === label).sort((x, y) => x.nt - y.nt);
    log('    %s%s   %s', label.padEnd(24),
        row.map(o => (o.err ? 'ERR' : f1(o.ms) + ' ms').padStart(11)).join(''),
        String(row[row.length - 1].variants).padStart(5));
    matrix[label] = row.map(o => ({ nt: o.nt, ms: +o.ms.toFixed(2), variants: o.variants,
                                    error: o.err || null }));
  });
  const worst = align.reduce((a, b) => (b.ms > a.ms ? b : a));
  log('\n    worst case measured: %s at %d nt -> %s ms', worst.label, worst.nt, f1(worst.ms));
  log('    The sub-millisecond rows are a k-mer-anchored fast path that two alleles of one');
  log('    gene will normally take. The slow rows are the cost when no anchor exists.');
  result.module1_alignment = matrix;
  result.module1_worst_case = { case: worst.label, nt: worst.nt, ms: +worst.ms.toFixed(2) };

  await gc();
  const h3 = await heap();
  const rss2 = rendererPid ? rssMB(rendererPid) : NaN;
  log('\n    after the whole run, post-GC: %s MB JS heap%s',
      f1(MB(h3.used)), Number.isFinite(rss2) ? ', ' + f1(rss2) + ' MB renderer RSS' : '');
  result.memory.after_everything_gc_heap_used_mb = +f1(MB(h3.used));
  result.memory.after_everything_renderer_rss_mb = Number.isFinite(rss2) ? +f1(rss2) : null;
  result.completed = true;

  // ── E. optional Pyodide path ─────────────────────────────────────────────
  if (WANT_PYODIDE) {
    log('\nE.  OPTIONAL PYTHON RUNTIME  (Pyodide 0.25.1 + Biopython, fetched from CDN)\n');
    const cx2 = await browser.newContext({ ignoreHTTPSErrors: true });
    const pg2 = await cx2.newPage();
    let bytes = 0;
    pg2.on('response', async r => {
      if (/pyodide|micropip|biopython/i.test(r.url())) {
        const len = Number(r.headers()['content-length'] || 0);
        if (len) bytes += len;
      }
    });
    const t0 = Date.now();
    await pg2.goto('file://' + TOOL, { waitUntil: 'load' });
    const cdp2 = await cx2.newCDPSession(pg2);
    await cdp2.send('Performance.enable');
    let ok = false, ms = null;
    try {
      await pg2.waitForFunction(() => window.pyReady === true, null, { timeout: 60000 });
      ms = Date.now() - t0; ok = true;
    } catch (e) {
      // Not reaching the CDN is not a failure of this measurement; it IS the fallback
      // test. The question a reviewer is really asking -- what happens to a user who
      // cannot load the optional runtime -- is answered by whether the tool still works.
      const fellBack = await pg2.evaluate(() => {
        if (window.pyReady === true) return null;
        try {
          const r = runJSAnalysis([{ name: 'a', seq: 'ATGAAACCCGGGTTTAAA' },
                                   { name: 'b', seq: 'ATGAAACCCGGGTTTAAT' }], 0, false);
          return { callable: typeof runJSAnalysis === 'function',
                   variants: r && r.nt_variants ? r.nt_variants.length : 0 };
        } catch (err) { return { callable: false, error: err.message }; }
      });
      const ok2 = !!(fellBack && fellBack.callable && fellBack.variants === 1);
      log('    Python runtime did not become ready (%s)', e.message.split('\n')[0].replace(/^page\.waitForFunction: /, ''));
      log('    this is the fallback test, not a failed measurement:');
      log('      JavaScript engine still callable        %s', fellBack && fellBack.callable ? 'YES' : 'NO');
      log('      and it still calls the variant correctly %s',
          ok2 ? 'YES (1 SNP, as expected)' : 'NO' + (fellBack && fellBack.error ? ' — ' + fellBack.error : ''));
      log('    A user who cannot reach the CDN therefore keeps the whole workflow; the');
      log('    optional runtime buys Biopython, not the ability to use the tool.');
      result.pyodide = { reached_ready: false, js_fallback_available: !!(fellBack && fellBack.callable),
                         js_fallback_correct: ok2,
                         note: 'the CDN was not reachable from this environment within the ' +
                               'timeout, so no Pyodide load time is reported; what is reported ' +
                               'is that the JavaScript fallback engages and still works' };
    }
    if (ok) {
      const { metrics } = await cdp2.send('Performance.getMetrics');
      const used = (metrics.find(x => x.name === 'JSHeapUsedSize') || {}).value;

      let rssPyodide = NaN;
      try {
        const bs2 = await browser.newBrowserCDPSession();
        const { processInfo } = await bs2.send('SystemInfo.getProcessInfo');
        const rs = processInfo.filter(p => p.type === 'renderer');
        if (rs.length) rssPyodide = rssMB(rs[rs.length - 1].id);
      } catch (e) { /* unavailable */ }
      log('    time to Python ready             %s s   (network-dependent, not a tool property)', f1(ms / 1000));
      log('    declared payload downloaded      %s MB', f1(MB(bytes)));
      log('    JS heap with Pyodide resident    %s MB', f1(MB(used)));
      if (Number.isFinite(rssPyodide))
        log('    renderer RSS with Pyodide        %s MB', f1(rssPyodide));
      log('    over the JavaScript-only path    +%s MB JS heap', f1(MB(used - h0.used)));
      result.pyodide = { reached_ready: true, time_to_ready_s: +f1(ms / 1000),
                         declared_download_mb: +f1(MB(bytes)),
                         heap_used_mb: +f1(MB(used)),
                         renderer_rss_mb: Number.isFinite(rssPyodide) ? +f1(rssPyodide) : null,
                         over_js_only_mb: +f1(MB(used - h0.used)),
                         note: 'time to ready depends on the user network and the CDN; ' +
                               'measured here through a proxy, so treat it as an upper bound ' +
                               'on this connection rather than a property of the tool' };
    }
    await cx2.close();
  } else {
    log('\nE.  OPTIONAL PYTHON RUNTIME: not measured (pass --pyodide; needs network)');
    result.pyodide = null;
  }

  await cx.close();
  await browser.close();

  log('\nSections A–D used no network: every request other than the file itself was');
  log('blocked for the duration of the measurement.');
  if (HEAP_CAP) log('Completed with the V8 old space capped at %s MB.', HEAP_CAP);

  if (AS_JSON) process.stdout.write(JSON.stringify(result, null, 2) + '\n');
})().catch(e => { console.error('\nBENCHMARK FAILED: ' + ((e && e.stack) || e)); process.exit(1); });
