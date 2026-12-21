<script lang="ts">
  import { onMount } from 'svelte';
  import {
    parseContrastFel,
    countSignificantByP,
    countSignificantByQ,
    isSignificant,
    highestBetaGroup,
    OVERALL_P,
    type ContrastFelModel,
    type ContrastFelSite
  } from './utils/contrast-fel-utils.js';
  import {
    CONTRAST_FEL_PLOT_TYPES,
    createContrastFelPlot,
    getContrastFelPlotDescription
  } from './utils/contrast-fel-plots.js';

  export let data: any = null;
  export let pvalueThreshold: number = 0.1;
  export let qvalueThreshold: number = 0.2;
  export let plotType: string = CONTRAST_FEL_PLOT_TYPES[0];
  export let itemsPerPage: number = 25;

  let plotContainer: HTMLDivElement;
  let mounted = false;
  let sortColumn = 'site';
  let sortDirection: 'asc' | 'desc' = 'asc';
  let currentPage = 1;
  let onlySignificant = false;

  $: model = parseContrastFel(data) as ContrastFelModel | null;
  $: pCounts = model ? countSignificantByP(model, pvalueThreshold) : [];
  $: qCount = model ? countSignificantByQ(model, qvalueThreshold) : 0;

  $: rows = model
    ? model.sites.filter(
        (s) => !onlySignificant || isSignificant(s, pvalueThreshold, qvalueThreshold) !== null
      )
    : [];

  function sortValue(s: ContrastFelSite, col: string): number {
    if (col === 'site') return s.site;
    if (col === 'alpha') return s.alpha;
    if (col === 'q') return s.qOverall ?? Infinity;
    if (col === 'perm') return s.permutationP ?? Infinity;
    if (col === 'tbl') return s.totalBranchLength ?? -Infinity;
    if (col.startsWith('beta:')) return s.betas[col.slice(5)];
    if (col.startsWith('subs:')) return s.subs[col.slice(5)];
    if (col.startsWith('p:')) return s.pvalues[col.slice(2)];
    return 0;
  }

  $: sorted = [...rows].sort((a, b) => {
    const d = sortValue(a, sortColumn) - sortValue(b, sortColumn);
    return sortDirection === 'asc' ? d : -d;
  });
  $: totalPages = Math.max(1, Math.ceil(sorted.length / itemsPerPage));
  $: if (currentPage > totalPages) currentPage = totalPages;
  $: pageRows = sorted.slice((currentPage - 1) * itemsPerPage, currentPage * itemsPerPage);

  function handleSort(col: string) {
    if (sortColumn === col) sortDirection = sortDirection === 'asc' ? 'desc' : 'asc';
    else {
      sortColumn = col;
      sortDirection = 'asc';
    }
    currentPage = 1;
  }

  $: plotDescription = getContrastFelPlotDescription(plotType, pvalueThreshold, qvalueThreshold);

  $: if (mounted && plotContainer && model) {
    plotContainer.innerHTML = '';
    try {
      plotContainer.appendChild(
        createContrastFelPlot(plotType, model, pvalueThreshold, qvalueThreshold)
      );
    } catch (error) {
      console.error('Error creating Contrast-FEL plot:', error);
      plotContainer.innerHTML = '<p class="error">Error rendering plot</p>';
    }
  }

  onMount(() => {
    mounted = true;
  });

  function num(v: number | null | undefined, digits = 3): string {
    if (v === null || v === undefined || !Number.isFinite(v)) return 'N/A';
    if (v !== 0 && Math.abs(v) < 0.001) return v.toExponential(1);
    return v.toFixed(digits);
  }

  const sortMark = (col: string) =>
    sortColumn === col ? (sortDirection === 'asc' ? '↑' : '↓') : '↕';
</script>

<div class="contrast-fel-visualization">
  {#if !data}
    <div class="loading">Loading Contrast-FEL data...</div>
  {:else if !model}
    <div class="loading">This file does not look like a Contrast-FEL result.</div>
  {:else}
    <div class="summary-tiles">
      {#if model.numberOfSequences !== null}
        <div class="tile">
          <div class="tile-number">{model.numberOfSequences}</div>
          <div class="tile-description">sequences in the alignment</div>
        </div>
      {/if}
      <div class="tile">
        <div class="tile-number">{model.numberOfSites}</div>
        <div class="tile-description">codon sites in the alignment</div>
      </div>
      {#each model.groups as g}
        <div class="tile">
          <div class="tile-number">{model.branchCounts[g] ?? 0}</div>
          <div class="tile-description">branches in group {g}</div>
        </div>
      {/each}
    </div>

    <div class="summary">
      <p>
        Contrast-FEL tested whether the non-synonymous rate differs between
        <strong>{model.groups.join(', ')}</strong> branches at each site.
      </p>
      {#if model.hasQvalue}
        <p data-testid="q-summary">
          <span class="highlight">{qCount}</span>
          {qCount === 1 ? 'site differs' : 'sites differ'} between groups (overall test) at a q-value
          of {qvalueThreshold} or lower.
        </p>
      {/if}
      {#each pCounts as c}
        <p data-testid="p-summary">
          <span class="highlight">{c.count}</span>
          {c.count === 1 ? 'site has' : 'sites have'} different <strong>{c.test.label}</strong> dN/dS
          at p &le; {pvalueThreshold}.
        </p>
      {/each}
    </div>

    <div class="controls-section">
      <div class="control-group">
        <label for="cfel-pvalue">p-value threshold:</label>
        <input id="cfel-pvalue" type="number" bind:value={pvalueThreshold} min="0" max="1" step="0.01" />
      </div>
      {#if model.hasQvalue}
        <div class="control-group">
          <label for="cfel-qvalue">q-value threshold:</label>
          <input id="cfel-qvalue" type="number" bind:value={qvalueThreshold} min="0" max="1" step="0.01" />
        </div>
      {/if}
      <div class="control-group">
        <label for="cfel-plot">Plot:</label>
        <select id="cfel-plot" bind:value={plotType}>
          {#each CONTRAST_FEL_PLOT_TYPES as t}
            <option value={t}>{t}</option>
          {/each}
        </select>
      </div>
      <div class="control-group">
        <label class="checkbox-label">
          <input type="checkbox" bind:checked={onlySignificant} on:change={() => (currentPage = 1)} />
          Only significant sites
        </label>
      </div>
    </div>

    <div class="plot-section">
      <h3>Figure 1</h3>
      <p class="plot-description">{plotDescription}</p>
      <div class="plot-container" bind:this={plotContainer}></div>
    </div>

    <div class="table-section">
      <h3>Table 1</h3>
      <p class="table-description">
        Per-site rates and tests. Rows shaded dark pass the q-value threshold; rows shaded light pass
        only the overall p-value threshold.
      </p>
      {#if sorted.length > 0}
        <div class="table-container">
          <table>
            <thead>
              <tr>
                <th class="sortable" on:click={() => handleSort('site')}>Site {sortMark('site')}</th>
                <th class="sortable" title="Synonymous substitution rate at a site" on:click={() => handleSort('alpha')}>alpha {sortMark('alpha')}</th>
                {#each model.groups as g}
                  <th class="sortable" title="Non-synonymous rate for {g} branches" on:click={() => handleSort('beta:' + g)}>beta ({g}) {sortMark('beta:' + g)}</th>
                {/each}
                {#if model.hasBackground}
                  <th class="sortable" title="Non-synonymous rate for background branches" on:click={() => handleSort('beta:background')}>beta (background) {sortMark('beta:background')}</th>
                {/if}
                {#each model.groups as g}
                  <th class="sortable" title="Substitutions mapped to {g} branches" on:click={() => handleSort('subs:' + g)}>subs ({g}) {sortMark('subs:' + g)}</th>
                {/each}
                {#each model.tests as t}
                  <th class="sortable" title={t.description} on:click={() => handleSort('p:' + t.key)}>p ({t.label}) {sortMark('p:' + t.key)}</th>
                {/each}
                {#if model.hasQvalue}
                  <th class="sortable" title="Q-value for the overall test" on:click={() => handleSort('q')}>q (overall) {sortMark('q')}</th>
                {/if}
                {#if model.hasPermutation}
                  <th class="sortable" title="Label permutation test for significant sites" on:click={() => handleSort('perm')}>Permutation p {sortMark('perm')}</th>
                {/if}
                {#if model.hasTotalBranchLength}
                  <th class="sortable" title="Total length of the branches contributing to inference at this site" on:click={() => handleSort('tbl')}>Total branch length {sortMark('tbl')}</th>
                {/if}
                {#if model.groups.length > 0}
                  <th title="Group with the highest beta at this site">Highest beta</th>
                {/if}
              </tr>
            </thead>
            <tbody>
              {#each pageRows as s (s.partition + ':' + s.site)}
                {@const sig = isSignificant(s, pvalueThreshold, qvalueThreshold)}
                <tr class:sig-q={sig === 'q'} class:sig-p={sig === 'p'}>
                  <td>{s.site}</td>
                  <td>{num(s.alpha)}</td>
                  {#each model.groups as g}<td>{num(s.betas[g])}</td>{/each}
                  {#if model.hasBackground}<td>{num(s.betas.background)}</td>{/if}
                  {#each model.groups as g}<td>{s.subs[g]}</td>{/each}
                  {#each model.tests as t}<td>{num(s.pvalues[t.key])}</td>{/each}
                  {#if model.hasQvalue}<td>{num(s.qOverall)}</td>{/if}
                  {#if model.hasPermutation}<td>{num(s.permutationP)}</td>{/if}
                  {#if model.hasTotalBranchLength}<td>{num(s.totalBranchLength)}</td>{/if}
                  <td>{sig ? (highestBetaGroup(s, model.groups) ?? 'tie') : ''}</td>
                </tr>
              {/each}
            </tbody>
          </table>
          {#if totalPages > 1}
            <div class="pagination">
              <div class="pagination-info">
                Showing {(currentPage - 1) * itemsPerPage + 1}-{Math.min(currentPage * itemsPerPage, sorted.length)} of {sorted.length} sites
              </div>
              <div class="pagination-controls">
                <button class="page-btn" disabled={currentPage === 1} on:click={() => currentPage--}>Previous</button>
                <span class="page-label">Page {currentPage} of {totalPages}</span>
                <button class="page-btn" disabled={currentPage === totalPages} on:click={() => currentPage++}>Next</button>
              </div>
            </div>
          {/if}
        </div>
      {:else}
        <p class="no-data">No sites match the current filter criteria.</p>
      {/if}
    </div>

    <div class="citation">
      <h3>Citation</h3>
      <code>
        Kosakovsky Pond SL, Frost SDW, Grossman Z, Gravenor MB, Richman DD, Leigh Brown AJ. Adaptation
        to different human populations by HIV-1 revealed by codon-based analyses. PLoS Comput Biol.
        2006;2(6):e62.
      </code>
    </div>
  {/if}
</div>

<style>
  .contrast-fel-visualization {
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
  .summary { margin-bottom: 1.5rem; }
  .summary p { margin: 0.35rem 0; }
  .highlight { font-weight: bold; color: #c0392b; }
  .controls-section { background: #f8f9fa; padding: 1rem; border-radius: 4px; margin-bottom: 2rem; display: flex; flex-wrap: wrap; gap: 1rem; align-items: center; }
  .control-group { display: flex; align-items: center; gap: 0.5rem; }
  .control-group input[type='number'] { width: 80px; padding: 0.25rem 0.5rem; }
  .plot-section, .table-section, .citation { margin-bottom: 2rem; }
  .plot-description, .table-description { color: #666; font-size: 0.9rem; }
  .plot-container { overflow-x: auto; }
  .table-container { overflow-x: auto; }
  table { border-collapse: collapse; width: 100%; font-size: 0.85rem; }
  th, td { padding: 0.4rem 0.6rem; border-bottom: 1px solid #e5e5e5; text-align: right; white-space: nowrap; }
  th:first-child, td:first-child { text-align: left; }
  th.sortable { cursor: pointer; user-select: none; }
  tr.sig-q { background: #fadbd8; }
  tr.sig-p { background: #fdf2e9; }
  .pagination { display: flex; justify-content: space-between; align-items: center; margin-top: 1rem; flex-wrap: wrap; gap: 0.5rem; }
  .pagination-controls { display: flex; align-items: center; gap: 0.5rem; }
  .page-btn { padding: 0.25rem 0.75rem; border: 1px solid #ccc; background: #fff; border-radius: 3px; cursor: pointer; }
  .page-btn:disabled { opacity: 0.5; cursor: default; }
  .no-data { color: #666; }
  .citation code { display: block; font-size: 0.85rem; white-space: normal; }
</style>
