<script lang="ts">
  import { onMount } from 'svelte';
  import * as Plot from '@observablehq/plot';
  import PhylogeneticTreeViewer from './PhylogeneticTreeViewer.svelte';
  import {
    parseNrm,
    getTest,
    nrmEvidence,
    newickWithModelLengths,
    linearFit,
    type NrmResult
  } from './utils/nrm-utils.js';

  export let data: any = null;

  let mounted = false;
  let scatterContainer: HTMLDivElement;
  let freqContainer: HTMLDivElement;

  $: result = parseNrm(data) as NrmResult | null;
  $: best = result?.models[0] ?? null;
  $: modelNames = result ? result.models.map((m) => m.name) : [];

  let rateModel = '';
  let treeModel = '';
  let plotX = '';
  let plotY = '';
  $: if (result && !modelNames.includes(rateModel)) rateModel = result.bestModel;
  $: if (result && !modelNames.includes(treeModel)) treeModel = result.bestModel;
  $: if (result && !modelNames.includes(plotX)) plotX = result.bestModel;
  $: if (result && (!modelNames.includes(plotY) || plotY === plotX)) {
    plotY = modelNames.includes('GTR') && plotX !== 'GTR' ? 'GTR' : (modelNames.find((m) => m !== plotX) ?? '');
  }

  $: gtrVsNrev = result ? getTest(result, 'GTR', 'NREV12') : null;
  $: rootFreq = result ? getTest(result, 'NREV12', 'NREV12+F') : null;

  $: rateModelFit = result?.models.find((m) => m.name === rateModel) ?? null;
  $: maxRate = rateModelFit
    ? Math.max(0, ...rateModelFit.rates.flatMap((r) => r.map((v) => v ?? 0)))
    : 0;

  $: scatterPoints =
    result && plotX && plotY
      ? result.branches
          .filter((b) => !b.rootChild && b.lengths[plotX] !== undefined && b.lengths[plotY] !== undefined)
          .map((b) => ({ name: b.name, x: b.lengths[plotX], y: b.lengths[plotY] }))
      : [];
  $: scatterFit = linearFit(scatterPoints);

  $: treeData =
    result && result.newick
      ? {
          input: { trees: { '0': newickWithModelLengths(result.newick, result, treeModel) } },
          // Only real branch lengths: HyPhy's -1 against the root would stretch the colour scale
          'branch attributes': {
            '0': Object.fromEntries(result.branches.map((b) => [b.name, b.lengths]))
          }
        }
      : null;

  function fmt(v: number | null | undefined, digits = 3): string {
    if (v === null || v === undefined || !Number.isFinite(v)) return 'N/A';
    if (v !== 0 && Math.abs(v) < 0.001) return v.toExponential(2);
    return v.toFixed(digits);
  }

  function fmtP(v: number | null | undefined): string {
    if (v === null || v === undefined || !Number.isFinite(v)) return 'N/A';
    if (v === 0) return '< 1e-16';
    return v < 0.0001 ? v.toExponential(2) : v.toFixed(4);
  }

  function rateColor(v: number | null): string {
    if (v === null || !maxRate) return 'transparent';
    return `rgba(230, 126, 34, ${0.12 + 0.7 * Math.min(1, v / maxRate)})`;
  }

  $: if (mounted && scatterContainer) {
    scatterContainer.innerHTML = '';
    if (scatterPoints.length) {
      try {
        const marks: any[] = [
          Plot.dot(scatterPoints, { x: 'x', y: 'y', fill: '#888', fillOpacity: 0.6, title: (d: any) => d.name })
        ];
        if (scatterFit) {
          const hi = Math.max(...scatterPoints.map((p) => p.x));
          marks.push(
            Plot.line(
              [
                { x: 0, y: scatterFit.intercept },
                { x: hi, y: scatterFit.intercept + scatterFit.slope * hi }
              ],
              { x: 'x', y: 'y', stroke: 'firebrick' }
            )
          );
        }
        scatterContainer.appendChild(
          Plot.plot({
            width: 480,
            height: 420,
            x: { label: `${plotX} branch length`, grid: false },
            y: { label: `${plotY} branch length`, grid: false },
            marks
          }) as any
        );
      } catch (error) {
        console.error('Error creating NRM branch length plot:', error);
        scatterContainer.innerHTML = '<p class="error">Error rendering plot</p>';
      }
    }
  }

  $: if (mounted && freqContainer) {
    freqContainer.innerHTML = '';
    if (result) {
      try {
        const rows = result.models.flatMap((m) =>
          result!.characters.map((c, i) => ({ model: m.name, base: c, freq: m.frequencies[i] }))
        );
        freqContainer.appendChild(
          Plot.plot({
            width: 560,
            height: 300,
            marginLeft: 50,
            marginTop: 30,
            x: { label: null, domain: result.characters },
            y: { label: 'Equilibrium frequency', grid: true },
            fx: { label: null, domain: result.models.map((m) => m.name) },
            color: { legend: true, domain: result.models.map((m) => m.name) },
            marks: [
              Plot.barY(rows, { x: 'base', y: 'freq', fill: 'model', fx: 'model', title: (d: any) => `${d.model} ${d.base}: ${d.freq.toFixed(4)}` }),
              Plot.ruleY([0])
            ]
          }) as any
        );
      } catch (error) {
        console.error('Error creating NRM frequency plot:', error);
        freqContainer.innerHTML = '<p class="error">Error rendering plot</p>';
      }
    }
  }

  onMount(() => {
    mounted = true;
  });
</script>

<div class="nrm-visualization">
  {#if !data}
    <div class="loading">Loading NRM data...</div>
  {:else if !result || !best}
    <div class="loading">This file does not look like an NRM result.</div>
  {:else}
    <div class="summary-tiles">
      {#if result.numberOfSequences !== null}
        <div class="tile">
          <div class="tile-number">{result.numberOfSequences}</div>
          <div class="tile-description">sequences in the alignment</div>
        </div>
      {/if}
      {#if result.numberOfSites !== null}
        <div class="tile">
          <div class="tile-number">{result.numberOfSites}</div>
          <div class="tile-description">sites in the alignment</div>
        </div>
      {/if}
      <div class="tile">
        <div class="tile-number">{fmt(best.treeLength)}</div>
        <div class="tile-description">tree length (subs/site) under {best.name}</div>
      </div>
      <div class="tile">
        <div class="tile-number" data-testid="best-model">{best.name}</div>
        <div class="tile-description">best model (AIC-c)</div>
      </div>
      {#if gtrVsNrev}
        <div class="tile">
          <div class="tile-number">{fmtP(gtrVsNrev.correctedPvalue)}</div>
          <div class="tile-description">p-value, non-reversible</div>
        </div>
      {/if}
      {#if rootFreq}
        <div class="tile">
          <div class="tile-number">{fmtP(rootFreq.correctedPvalue)}</div>
          <div class="tile-description">p-value, root frequencies</div>
        </div>
      {/if}
    </div>

    <div class="summary">
      <p>
        Model comparison was run on <code>{result.fileName.split('/').pop()}</code>. The best-fitting model
        (based on AIC-c) is <strong>{result.bestModel}</strong>.
      </p>
      {#if gtrVsNrev}
        <p data-testid="nonrev-summary">
          Based on the comparison of the general reversible (GTR) and non-reversible (NREV12) models, there
          <strong>{nrmEvidence(gtrVsNrev)}</strong> (p = {fmtP(gtrVsNrev.correctedPvalue)}) for the
          <strong>non-reversibility of the evolutionary process</strong>.
        </p>
      {/if}
      {#if rootFreq}
        <p data-testid="rootfreq-summary">
          Based on the comparison of the non-reversible model that estimates root character frequencies
          (NREV12+F) and the model that assumes they equal the empirical frequencies (NREV12), there
          <strong>{nrmEvidence(rootFreq)}</strong> (p = {fmtP(rootFreq.correctedPvalue)}) for a
          <strong>difference in root character frequencies from the distribution implied by the sequences</strong>.
        </p>
      {/if}
    </div>

    <div class="section">
      <h3>Table 1</h3>
      <p class="description">
        Fitted models, ordered by AIC-c, with overall tree length (subs/site) and equilibrium frequencies. The
        GTR model has the same equilibrium frequencies as the base composition of the alignment.
      </p>
      <div class="table-container">
        <table data-testid="model-table">
          <thead>
            <tr>
              <th>Model</th>
              <th>Log L</th>
              <th>Parameters</th>
              <th>AIC-c</th>
              <th>&Delta; AIC-c</th>
              <th>Tree length</th>
              {#each result.characters as c}<th>f({c})</th>{/each}
            </tr>
          </thead>
          <tbody>
            {#each result.models as m}
              <tr class:best={m.name === result.bestModel}>
                <td>{m.name}</td>
                <td>{fmt(m.logL, 2)}</td>
                <td>{m.parameters}</td>
                <td>{fmt(m.aicc, 2)}</td>
                <td>{fmt(m.deltaAicc, 2)}</td>
                <td>{fmt(m.treeLength)}</td>
                {#each m.frequencies as f}<td>{fmt(f, 4)}</td>{/each}
              </tr>
            {/each}
          </tbody>
        </table>
      </div>
    </div>

    {#if result.tests.length}
      <div class="section">
        <h3>Table 2</h3>
        <p class="description">
          Likelihood ratio tests between nested models. The corrected p-value is the one used for the
          conclusions above.
        </p>
        <div class="table-container">
          <table data-testid="test-table">
            <thead>
              <tr><th>Test</th><th>LRT</th><th>p-value</th><th>Corrected p-value</th></tr>
            </thead>
            <tbody>
              {#each result.tests as t}
                <tr class:best={t.correctedPvalue <= 0.05}>
                  <td>{t.model1} vs {t.model2}</td>
                  <td>{fmt(t.lrt, 2)}</td>
                  <td>{fmtP(t.pvalue)}</td>
                  <td>{fmtP(t.correctedPvalue)}</td>
                </tr>
              {/each}
            </tbody>
          </table>
        </div>
      </div>
    {/if}

    <div class="section">
      <h3>Rate matrix</h3>
      <div class="controls-section">
        <div class="control-group">
          <label for="nrm-rate-model">Substitution model:</label>
          <select id="nrm-rate-model" bind:value={rateModel}>
            {#each modelNames as n}<option value={n}>{n}</option>{/each}
          </select>
        </div>
      </div>
      {#if rateModelFit}
        <div class="table-container">
          <table class="matrix" data-testid="rate-matrix">
            <thead>
              <tr>
                <th>From / To</th>
                {#each result.characters as c}<th>{c}</th>{/each}
              </tr>
            </thead>
            <tbody>
              {#each result.characters as from, i}
                <tr>
                  <th>{from}</th>
                  {#each rateModelFit.rates[i] as v}
                    <td style="background: {rateColor(v)}">{v === null ? '' : fmt(v, 3)}</td>
                  {/each}
                </tr>
              {/each}
            </tbody>
          </table>
        </div>
        <p class="description">
          Rate matrix (Q) for <code>{rateModel}</code>; rows are the character substituted from, columns the
          character substituted to. The A&rarr;G rate is fixed at 1.0 for identifiability; cell shading is
          proportional to the rate.
        </p>
      {/if}
    </div>

    <div class="section">
      <h3>Equilibrium frequencies</h3>
      <p class="description">Base frequencies implied by each model.</p>
      <div class="plot-container" bind:this={freqContainer} data-testid="freq-plot"></div>
    </div>

    <div class="section">
      <h3>Branch lengths by model</h3>
      <div class="controls-section">
        <div class="control-group">
          <label for="nrm-plot-x">x:</label>
          <select id="nrm-plot-x" bind:value={plotX}>
            {#each modelNames as n}<option value={n}>{n}</option>{/each}
          </select>
        </div>
        <div class="control-group">
          <label for="nrm-plot-y">y:</label>
          <select id="nrm-plot-y" bind:value={plotY}>
            {#each modelNames.filter((n) => n !== plotX) as n}<option value={n}>{n}</option>{/each}
          </select>
        </div>
        {#if scatterFit}
          <span class="fit" data-testid="scatter-fit">
            y = {fmt(scatterFit.intercept, 4)} + {fmt(scatterFit.slope, 4)}x; R&sup2; = {scatterFit.r2.toFixed(2)}
          </span>
        {/if}
      </div>
      <p class="description">
        Branch length estimates compared between two models. The two branches descending from the root are
        left out because GTR cannot estimate their relative lengths.
      </p>
      <div class="plot-container" bind:this={scatterContainer} data-testid="branch-plot"></div>
    </div>

    <div class="section">
      <h3>Tree</h3>
      <div class="controls-section">
        <div class="control-group">
          <label for="nrm-tree-model">Substitution model:</label>
          <select id="nrm-tree-model" bind:value={treeModel}>
            {#each modelNames as n}<option value={n}>{n}</option>{/each}
          </select>
        </div>
      </div>
      <p class="description">
        Tree with branch lengths under <code>{treeModel}</code>; branch colour also follows that length.
      </p>
      {#if treeData}
        {#key treeModel}
          <PhylogeneticTreeViewer
            data={treeData}
            width={900}
            height={Math.max(400, (result.numberOfSequences ?? 20) * 18)}
            branchLengthProperty={treeModel}
            colorBranches="branch length"
            showScale={true}
            isRadial={false}
          />
        {/key}
      {:else}
        <p class="no-data">No tree is present in this result.</p>
      {/if}
    </div>

    {#if data.analysis?.authors}
      <div class="citation">
        <h3>About</h3>
        <code>NRM analysis by {data.analysis.authors}.</code>
      </div>
    {/if}
  {/if}
</div>

<style>
  .nrm-visualization {
    font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
    max-width: 1200px;
    margin: 0 auto;
    padding: 1rem;
  }
  .loading { text-align: center; padding: 2rem; color: #666; }
  .summary-tiles {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
    gap: 1rem;
    margin-bottom: 1.5rem;
  }
  .tile { background: #fff; padding: 1rem; border-radius: 4px; box-shadow: 0 1px 3px rgba(0,0,0,0.1); text-align: center; }
  .tile-number { font-size: 1.5rem; font-weight: bold; color: #333; }
  .tile-description { font-size: 0.9rem; color: #666; margin-top: 0.5rem; }
  .summary p { margin: 0.5rem 0; }
  .section, .citation { margin-bottom: 2rem; }
  .description { color: #666; font-size: 0.9rem; }
  .controls-section { background: #f8f9fa; padding: 0.75rem 1rem; border-radius: 4px; margin-bottom: 1rem; display: flex; flex-wrap: wrap; gap: 1rem; align-items: center; }
  .control-group { display: flex; align-items: center; gap: 0.5rem; }
  .fit { color: firebrick; font-size: 0.9rem; }
  .plot-container, .table-container { overflow-x: auto; }
  table { border-collapse: collapse; width: 100%; font-size: 0.85rem; }
  th, td { padding: 0.4rem 0.6rem; border-bottom: 1px solid #e5e5e5; text-align: right; white-space: nowrap; }
  th:first-child, td:first-child { text-align: left; }
  tr.best { background: #fdf2e9; font-weight: 600; }
  table.matrix td, table.matrix th { text-align: center; }
  .no-data { color: #666; }
  .citation code { display: block; font-size: 0.85rem; white-space: normal; }
</style>
