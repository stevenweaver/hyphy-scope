<script lang="ts">
  import {
    FADE_DEFAULT_BAYES_FACTOR,
    getFadeResidues,
    getFadeResidueCounts,
    getFadeSelectedSites,
    getFadeSiteRows,
    getFadeSummary
  } from './utils/fade-utils.js';

  export let data: any = null;
  export let bayesFactorThreshold: number = FADE_DEFAULT_BAYES_FACTOR;

  let selectedResidue = '';
  let initialisedFor: any = null;

  $: summary = data ? getFadeSummary(data) : null;
  $: residues = data ? getFadeResidues(data) : [];
  $: counts = data ? getFadeResidueCounts(data, bayesFactorThreshold) : [];

  // Start on the residue with the most supported sites once per result.
  $: if (data && data !== initialisedFor) {
    initialisedFor = data;
    const best = [...counts].sort((a, b) => b.sites - a.sites)[0];
    selectedResidue = best?.residue ?? residues[0] ?? '';
  }

  $: totalSites = counts.reduce((n, c) => n + c.sites, 0);
  $: selectedSites = data && selectedResidue ? getFadeSelectedSites(data, selectedResidue, bayesFactorThreshold) : [];
  $: testedSites = data && selectedResidue ? getFadeSiteRows(data, selectedResidue).length : 0;

  function fmt(value: number, digits = 3): string {
    return Number.isFinite(value) ? value.toFixed(digits) : '';
  }

  function fmtBayesFactor(value: number): string {
    if (!Number.isFinite(value)) return '';
    return value >= 1e6 ? value.toExponential(2) : value.toFixed(2);
  }
</script>

<div class="fade-visualization">
  {#if !data}
    <div class="loading">Loading FADE data...</div>
  {:else}
    <div class="analysis-info">
      <h2>FADE Analysis Results</h2>
      <p><strong>FUBAR Approach to Directional Evolution</strong> tests, for each amino acid, which sites of a protein alignment evolve toward that residue at accelerated rates.</p>
    </div>

    {#if summary}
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
          <div class="tile-number">{summary.residues}</div>
          <div class="tile-description">Residues tested</div>
        </div>
        <div class="tile">
          <div class="tile-number" style="color: {totalSites > 0 ? '#e3243b' : '#666'}">{totalSites}</div>
          <div class="tile-description">Site/residue pairs with BF &ge; {bayesFactorThreshold}</div>
        </div>
      </div>
      <p class="settings-line">
        {#if summary.model}Model: {summary.model}. {/if}{#if summary.method}Method: {summary.method}. {/if}{#if summary.gridSize !== null}Grid: {summary.gridSize} points per dimension.{/if}
      </p>
    {/if}

    <div class="controls">
      <label>
        Bayes factor threshold
        <input type="number" min="1" step="1" bind:value={bayesFactorThreshold} />
      </label>
      <label>
        Residue
        <select bind:value={selectedResidue}>
          {#each residues as residue}
            <option value={residue}>{residue}</option>
          {/each}
        </select>
      </label>
    </div>

    <div class="table-section">
      <h3>Sites per residue</h3>
      <table class="results-table">
        <thead>
          <tr><th>Residue</th><th>Sites with BF &ge; {bayesFactorThreshold}</th></tr>
        </thead>
        <tbody>
          {#each counts as c}
            <tr class:active={c.residue === selectedResidue} on:click={() => (selectedResidue = c.residue)}>
              <td>{c.residue}</td>
              <td>{c.sites}</td>
            </tr>
          {/each}
        </tbody>
      </table>
    </div>

    <div class="table-section">
      <h3>Directional selection toward {selectedResidue}</h3>
      {#if selectedSites.length === 0}
        <p class="empty">No sites (of {testedSites} tested) show directional selection toward {selectedResidue} at a Bayes factor of {bayesFactorThreshold} or higher.</p>
      {:else}
        <div class="table-scroll">
          <table class="results-table">
            <thead>
              <tr>
                <th>Site</th>
                <th>Rate</th>
                <th>Bias</th>
                <th>Prob[bias&gt;0]</th>
                <th>Bayes factor</th>
                <th>Composition</th>
                <th>Substitutions</th>
              </tr>
            </thead>
            <tbody>
              {#each selectedSites as row}
                <tr>
                  <td>{row.site}</td>
                  <td>{fmt(row.rate)}</td>
                  <td>{fmt(row.bias)}</td>
                  <td>{fmt(row.probability)}</td>
                  <td>{fmtBayesFactor(row.bayesFactor)}</td>
                  <td>{row.composition}</td>
                  <td>{row.substitutions}</td>
                </tr>
              {/each}
            </tbody>
          </table>
        </div>
      {/if}
    </div>

    <div class="citation">
      <h3>Citation</h3>
      <code>Kosakovsky Pond SL, Poon AFY, Leigh Brown AJ, Frost SDW. A maximum likelihood method for detecting directional evolution in protein sequences and its application to influenza A virus. Mol Biol Evol. 2008;25(9):1809-24.</code>
    </div>
  {/if}
</div>

<style>
  .fade-visualization {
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
    border-left: 4px solid #fd7e14;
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

  h2, h3 {
    margin: 0 0 1rem 0;
    color: #333;
  }
  .settings-line { color: #666; font-size: 0.9rem; margin: -1rem 0 1.5rem; }
  .controls { display: flex; flex-wrap: wrap; gap: 1.5rem; margin-bottom: 1.5rem; }
  .controls label { display: flex; flex-direction: column; font-size: 0.9rem; color: #333; gap: 0.25rem; }
  .table-section { margin-bottom: 2rem; }
  .table-scroll { overflow-x: auto; }
  .results-table { border-collapse: collapse; font-size: 0.9rem; }
  .results-table th, .results-table td { padding: 0.35rem 0.75rem; border-bottom: 1px solid #ddd; text-align: left; }
  .results-table tbody tr { cursor: default; }
  .results-table tbody tr.active { background: #fff3e6; }
  .empty { color: #666; }
</style>