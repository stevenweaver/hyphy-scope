<script lang="ts">
  import { onMount } from 'svelte';
  import * as Plot from "@observablehq/plot";
  import PhylogeneticTreeViewer from './PhylogeneticTreeViewer.svelte';
  import {
    getGardSummary,
    getGardFragments,
    getGardBreakpoints,
    getGardImprovements,
    getSiteSupport
  } from './utils/gard-utils.js';

  export let data: any;

  $: summary = data ? getGardSummary(data) : null;
  $: fragments = data ? getGardFragments(data) : [];
  $: breakpoints = data ? getGardBreakpoints(data) : [];
  $: improvements = data ? getGardImprovements(data) : [];
  $: siteSupport = data ? getSiteSupport(data) : [];

  // Per-fragment trees, handed to the shared tree viewer as its input.trees block.
  let selectedFragment = 0;
  $: if (selectedFragment >= fragments.length) selectedFragment = 0;
  $: treeData = {
    input: {
      trees: Object.fromEntries(
        fragments.filter((f) => f.tree).map((f) => [`Fragment ${f.index + 1}`, f.tree])
      )
    }
  };
  $: selectedFragmentInfo = fragments[selectedFragment];

  let supportContainer: HTMLDivElement;
  let improvementContainer: HTMLDivElement;

  function fmt(x: number | null, digits = 1): string {
    return x === null || x === undefined ? 'n/a' : x.toFixed(digits);
  }

  function fmtSupport(x: number | null): string {
    if (x === null) return 'n/a';
    return x !== 0 && x < 1e-4 ? x.toExponential(2) : x.toFixed(4);
  }

  function createSupportPlot(support: { site: number; support: number }[], bps: { position: number }[], totalSites: number): any {
    if (!support.length) return null;
    return Plot.plot({
      title: "Breakpoint support by site",
      width: 800,
      height: 300,
      x: { label: "Site", grid: true, domain: [0, totalSites || undefined] },
      y: { label: "Support", grid: true, domain: [0, 1] },
      marks: [
        Plot.ruleY([0]),
        Plot.dot(support, {
          x: "site",
          y: "support",
          r: 3,
          fill: "#6c757d",
          title: (d: any) => `Site ${d.site}\nSupport: ${d.support.toExponential(2)}`
        }),
        Plot.ruleX(bps, {
          x: "position",
          stroke: "#e3243b",
          strokeDasharray: "2,2"
        })
      ]
    });
  }

  function createImprovementPlot(items: { breakpoints: number; deltaAICc: number }[]): any {
    if (!items.length) return null;
    return Plot.plot({
      title: "Improvement in c-AIC as breakpoints are added",
      width: 800,
      height: 250,
      x: { label: "Breakpoints", tickFormat: "d", type: "band" },
      y: { label: "\u0394 c-AIC", grid: true },
      marks: [
        Plot.barY(items, { x: "breakpoints", y: "deltaAICc", fill: "#20c997" }),
        Plot.ruleY([0])
      ]
    });
  }

  let mounted = false;
  onMount(() => {
    mounted = true;
  });

  $: if (mounted) renderPlots(siteSupport, breakpoints, improvements, summary);

  function renderPlots(...deps: unknown[]) {
    void deps;
    if (supportContainer) {
      supportContainer.innerHTML = '';
      const plot = createSupportPlot(siteSupport, breakpoints, summary?.sites ?? 0);
      if (plot) supportContainer.appendChild(plot);
    }
    if (improvementContainer) {
      improvementContainer.innerHTML = '';
      const plot = createImprovementPlot(improvements);
      if (plot) improvementContainer.appendChild(plot);
    }
  }
</script>

<div class="gard-visualization">
  {#if !data}
    <div class="loading">Loading GARD data...</div>
  {:else}
    <div class="analysis-info">
      <h2>GARD Analysis Results</h2>
      <p><strong>Genetic Algorithm for Recombination Detection</strong> identifies recombination breakpoints in alignments.</p>
    </div>

    {#if summary}
      <div class="main-result">
        <p>
          GARD
          {#if summary.hasRecombination}
            <strong>found evidence</strong> of {summary.breakpoints}
            recombination breakpoint{summary.breakpoints === 1 ? '' : 's'}.
          {:else}
            <strong>found no evidence</strong> of recombination.
          {/if}
          {#if summary.modelsExamined !== null}
            GARD examined <b>{summary.modelsExamined}</b> models{#if summary.modelsPerSecond !== null}{' '}
              at a rate of <b>{fmt(summary.modelsPerSecond, 2)}</b> models per second{/if}.
          {/if}
          {#if summary.potentialBreakpoints !== null && summary.percentExplored !== null}
            The alignment contained <b>{summary.potentialBreakpoints}</b> potential breakpoints,
            a search space of <b>{summary.searchSpace}</b> models, of which
            <b>{fmt(summary.percentExplored, 2)}%</b> was explored by the genetic algorithm.
          {/if}
        </p>
      </div>

      <div class="summary-tiles">
        <div class="tile">
          <div class="tile-number">{summary.sequences}</div>
          <div class="tile-description">Sequences</div>
        </div>
        <div class="tile">
          <div class="tile-number">{summary.sites}</div>
          <div class="tile-description">Sites</div>
        </div>
        <div class="tile">
          <div class="tile-number" style="color: #e3243b">
            {summary.breakpoints}
          </div>
          <div class="tile-description">Breakpoints</div>
        </div>
        <div class="tile">
          <div class="tile-number" style="color: {summary.hasRecombination ? '#e3243b' : '#666'}">
            {summary.hasRecombination ? 'YES' : 'NO'}
          </div>
          <div class="tile-description">Recombination</div>
        </div>
        {#if summary.modelsExamined !== null}
          <div class="tile">
            <div class="tile-number">{summary.modelsExamined}</div>
            <div class="tile-description">Models examined</div>
          </div>
        {/if}
        {#if summary.deltaVsNull !== null}
          <div class="tile">
            <div class="tile-number">{fmt(summary.deltaVsNull)}</div>
            <div class="tile-description">&Delta; c-AIC vs the null model</div>
          </div>
        {/if}
        {#if summary.deltaVsSingleTree !== null && summary.hasRecombination}
          <div class="tile">
            <div class="tile-number">{fmt(summary.deltaVsSingleTree)}</div>
            <div class="tile-description">&Delta; c-AIC vs a single tree</div>
          </div>
        {/if}
      </div>

      {#if summary.maybeRateVariation !== null && summary.deltaVsSingleTree !== null}
        <div class="topology-report">
          <h3>Topological incongruence report</h3>
          <p>
            The best GARD model, which allows a different tree for each fragment, has a c-AIC of
            {fmt(summary.bestModelAICc)}. A model that uses one tree for all fragments but lets branch
            lengths differ between them has a c-AIC of {fmt(summary.singleTreeAICc)}.
            {#if summary.maybeRateVariation}
              The multiple-tree model cannot be preferred by an evidence ratio of 100 or greater, so
              <i>some or all of the breakpoints may reflect rate variation instead of topological incongruence</i>.
            {:else}
              The multiple-tree model is preferred by an evidence ratio of 100 or greater, so
              <i>at least one of the breakpoints reflects a true topological incongruence</i>.
            {/if}
          </p>
        </div>
      {/if}
    {/if}

    <div class="plot-section">
      <h3>Breakpoint Locations</h3>
      {#if breakpoints.length}
        <table class="gard-table" data-testid="gard-breakpoint-table">
          <thead>
            <tr><th>Breakpoint</th><th>After site</th><th>Support</th></tr>
          </thead>
          <tbody>
            {#each breakpoints as bp}
              <tr data-testid="gard-breakpoint-row">
                <td>{bp.index}</td>
                <td>{bp.position}</td>
                <td>{fmtSupport(bp.support)}</td>
              </tr>
            {/each}
          </tbody>
        </table>
      {:else}
        <p class="note">No breakpoints were inferred.</p>
      {/if}
      <div class="plot-container" bind:this={supportContainer}></div>
    </div>

    {#if improvements.length}
      <div class="plot-section">
        <h3>Model Improvement</h3>
        <div class="plot-container" bind:this={improvementContainer}></div>
      </div>
    {/if}

    <div class="plot-section">
      <h3>Fragments</h3>
      <table class="gard-table" data-testid="gard-fragment-table">
        <thead>
          <tr><th>Fragment</th><th>First site</th><th>Last site</th><th>Sites</th><th>Tree length</th></tr>
        </thead>
        <tbody>
          {#each fragments as f}
            <tr data-testid="gard-fragment-row">
              <td>{f.index + 1}</td>
              <td>{f.start}</td>
              <td>{f.end}</td>
              <td>{f.length}</td>
              <td>{fmt(f.treeLength, 3)}</td>
            </tr>
          {/each}
        </tbody>
      </table>
    </div>

    {#if fragments.some((f) => f.tree)}
      <div class="plot-section">
        <h3>Fragment Trees</h3>
        <label class="fragment-select">
          Fragment
          <select bind:value={selectedFragment}>
            {#each fragments as f}
              <option value={f.index}>
                {f.index + 1} (sites {f.start}-{f.end})
              </option>
            {/each}
          </select>
        </label>
        {#key selectedFragment}
          <PhylogeneticTreeViewer
            data={treeData}
            treeIndex={Math.max(
              Object.keys(treeData.input.trees).indexOf(`Fragment ${selectedFragment + 1}`),
              0
            )}
            width={800}
            height={600}
            branchLengthProperty="branch length"
            showScale={true}
            isRadial={false}
          />
        {/key}
        {#if selectedFragmentInfo}
          <p class="note">
            Tree for sites {selectedFragmentInfo.start} to {selectedFragmentInfo.end}.
          </p>
        {/if}
      </div>
    {/if}

    <div class="citation">
      <h3>Citation</h3>
      <code>Kosakovsky Pond SL, Posada D, Gravenor MB, Woelk CH, Frost SDW. GARD: a genetic algorithm for recombination detection. Bioinformatics. 2006;22(24):3096-8.</code>
    </div>
  {/if}
</div>

<style>
  .gard-visualization {
    font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
    max-width: 1200px;
    margin: 0 auto;
    padding: 1rem;
  }

  .loading {
    text-align: center;
    padding: 2rem;
    color: #666;
  }

  .summary-tiles {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
    gap: 1rem;
    margin-bottom: 2rem;
  }

  .tile {
    background: #fff;
    padding: 1rem;
    border-radius: 4px;
    box-shadow: 0 1px 3px rgba(0,0,0,0.1);
    text-align: center;
  }

  .tile-number {
    font-size: 1.5rem;
    font-weight: bold;
    color: #333;
  }

  .tile-description {
    font-size: 0.9rem;
    color: #666;
    margin-top: 0.5rem;
  }

  .analysis-info {
    background: #f8f9fa;
    padding: 1.5rem;
    border-radius: 4px;
    margin-bottom: 2rem;
    border-left: 4px solid #20c997;
  }

  .plot-section {
    margin-bottom: 2rem;
  }

  .plot-container {
    min-height: 300px;
    border: 1px solid #ddd;
    border-radius: 4px;
    padding: 1rem;
    overflow-x: auto;
  }

  .citation {
    margin-top: 2rem;
    padding-top: 2rem;
    border-top: 1px solid #ddd;
  }

  .citation code {
    background: #f4f4f4;
    padding: 1rem;
    border-radius: 4px;
    display: block;
    font-size: 0.9rem;
    line-height: 1.4;
  }


  .main-result {
    margin-bottom: 1.5rem;
    padding: 0.5rem 0;
    border-top: 1px solid #0d6efd;
    border-bottom: 1px solid #0d6efd;
  }

  .topology-report {
    margin-bottom: 2rem;
  }

  .gard-table {
    border-collapse: collapse;
    margin-bottom: 1rem;
  }

  .gard-table th,
  .gard-table td {
    padding: 0.35rem 0.9rem;
    text-align: right;
    border-bottom: 1px solid #ddd;
  }

  .note {
    color: #666;
    font-size: 0.9rem;
  }

  .fragment-select {
    display: block;
    margin-bottom: 0.75rem;
  }

  h2, h3 {
    margin: 0 0 1rem 0;
    color: #333;
  }
</style>