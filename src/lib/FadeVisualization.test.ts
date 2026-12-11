import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/svelte';
import FadeVisualization from './FadeVisualization.svelte';
import {
  getFadeResidues,
  getFadeResidueCounts,
  getFadeSiteRows,
  getFadeSummary
} from './utils/fade-utils.js';
import fadeData from '../test/fixtures/fade-cd2-protein.FADE.json';

// The fixture is the unedited output of HyPhy 2.5.101 FADE.bf run on a protein alignment.
describe('FADE utilities on real FADE.bf output', () => {
  it('reads the run summary from the keys FADE.bf writes', () => {
    const s = getFadeSummary(fadeData);
    expect(s.sequences).toBe(10);
    expect(s.sites).toBe(17);
    expect(s.partitions).toBe(1);
    expect(s.residues).toBe(20);
    expect(s.model).toBe('LG');
    expect(s.method).toBe('Variational-Bayes');
    expect(s.gridSize).toBe(20);
    expect(s.bayesFactor).toBe(100);
  });

  it('lists every residue with one row per site', () => {
    const residues = getFadeResidues(fadeData);
    expect(residues).toHaveLength(20);
    for (const r of residues) expect(getFadeSiteRows(fadeData, r)).toHaveLength(17);
  });

  it('numbers sites from the partition coverage and attaches annotations', () => {
    const rows = getFadeSiteRows(fadeData, 'A');
    expect(rows[0].site).toBe(1);
    expect(rows[16].site).toBe(17);
    expect(rows[0].composition).toBe('A7,D1,N2,S6,T1');
    expect(rows[0].bayesFactor).toBeCloseTo(0.9704856903982362);
  });

  it('counts sites against the Bayes factor threshold', () => {
    expect(getFadeResidueCounts(fadeData, 1e9).every((c) => c.sites === 0)).toBe(true);
    const low = getFadeResidueCounts(fadeData, 0);
    expect(low.every((c) => c.sites === 17)).toBe(true);
  });
});

describe('FadeVisualization on real FADE.bf output', () => {
  it('shows a loading state without data', () => {
    render(FadeVisualization, { props: { data: null } });
    expect(screen.getByText('Loading FADE data...')).toBeInTheDocument();
  });

  it('renders the summary tiles and a row per residue', () => {
    const { container } = render(FadeVisualization, { props: { data: fadeData } });
    expect(screen.getByText('Sequences').previousElementSibling?.textContent).toBe('10');
    expect(screen.getByText('Sites').previousElementSibling?.textContent).toBe('17');
    const tables = container.querySelectorAll('table');
    expect(tables[0].querySelectorAll('tbody tr')).toHaveLength(20);
  });

  it('renders site rows when the threshold admits them', () => {
    const { container } = render(FadeVisualization, {
      props: { data: fadeData, bayesFactorThreshold: 0 }
    });
    const tables = container.querySelectorAll('table');
    expect(tables).toHaveLength(2);
    expect(tables[1].querySelectorAll('tbody tr')).toHaveLength(17);
  });

  it('says so when no site passes the threshold', () => {
    render(FadeVisualization, { props: { data: fadeData } });
    expect(screen.getByText(/No sites \(of 17 tested\) show directional selection/)).toBeInTheDocument();
  });
});
