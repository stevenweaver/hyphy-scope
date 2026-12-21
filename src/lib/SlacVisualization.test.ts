import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/svelte';
import SlacVisualization from './SlacVisualization.svelte';
import { parseSlacSites, countSelection } from './utils/slac-utils';
import yokoyama from '../test/fixtures/slac-yokoyama.json';
import cd2 from '../test/fixtures/slac-cd2.json';
import partitioned from '../test/fixtures/slac-partitioned.json';

vi.mock('@observablehq/plot', () => ({
  plot: vi.fn(() => document.createElement('div')),
  dot: vi.fn(), line: vi.fn(), ruleY: vi.fn(), ruleX: vi.fn(), barX: vi.fn(), barY: vi.fn(),
  text: vi.fn(), axisY: vi.fn(), axisX: vi.fn()
}));

// Expected counts come from hyphy-vision's dm_countSites on the same files:
// positive = rows of by-site.RESOLVED with P[dN/dS > 1] <= 0.1 (column 8),
// negative = rows with P[dN/dS < 1] <= 0.1 (column 9), summed over partitions.
const cases: [string, any, number, number, number][] = [
  ['yokoyama.rh1 (HyPhy SLAC output)', yokoyama, 330, 1, 209],
  ['CD2 (HyPhy SLAC output)', cd2, 187, 0, 11],
  ['two-partition simulated data', partitioned, 40, 0, 6]
];

function tile(label: string): string {
  const desc = screen
    .getAllByText(label)
    .find((el) => el.classList.contains('tile-description'))!;
  return desc.parentElement!.querySelector('.tile-number')!.textContent!.trim();
}

describe('SLAC selection counts', () => {
  it('fixture headers place the directional p-values at columns 8 and 9', () => {
    const h = (yokoyama as any).MLE.headers.map((x: any) => x[0].replace(/\s+/g, ''));
    expect(h[8]).toBe('P[dN/dS>1]');
    expect(h[9]).toBe('P[dN/dS<1]');
  });

  it.each(cases)('%s: counts match hyphy-vision', (_n, d, sites, pos, neg) => {
    const parsed = parseSlacSites(d);
    expect(parsed).toHaveLength(sites);
    expect(countSelection(parsed, 0.1)).toEqual({ positive: pos, negative: neg });
  });

  it.each(cases)('%s: summary tiles show the same counts', (_n, d, sites, pos, neg) => {
    render(SlacVisualization, { props: { data: d } });
    expect(tile('Sites')).toBe(String(sites));
    expect(tile('Positive Selection')).toBe(String(pos));
    expect(tile('Negative Selection')).toBe(String(neg));
    expect(tile('Significant Sites')).toBe(String(pos + neg));
  });

  it('classifies by the matching column even when headers are reordered', () => {
    const swapped = JSON.parse(JSON.stringify(cd2));
    const h = swapped.MLE.headers;
    [h[8], h[9]] = [h[9], h[8]];
    for (const p of Object.values<any>(swapped.MLE.content))
      for (const k of Object.keys(p['by-site']))
        p['by-site'][k] = p['by-site'][k].map((r: number[]) => {
          const c = [...r];
          [c[8], c[9]] = [c[9], c[8]];
          return c;
        });
    expect(countSelection(parseSlacSites(swapped), 0.1)).toEqual({ positive: 0, negative: 11 });
  });

  it('counts a site with p-value 0 as significant', () => {
    const d = JSON.parse(JSON.stringify(cd2));
    const row = d.MLE.content['0']['by-site'].RESOLVED[0];
    row[9] = 0;
    row[8] = 1;
    const sites = parseSlacSites(d);
    expect(sites[0].pNegative).toBe(0);
    expect(countSelection(sites, 0.1).negative).toBeGreaterThanOrEqual(1);
  });
});

describe('SLAC plot selector', () => {
  it('draws the plots that become visible when the selector changes', async () => {
    const { container } = render(SlacVisualization, { props: { data: cd2 } });
    const select = container.querySelector('#visualization-type') as HTMLSelectElement;
    await fireEvent.change(select, { target: { value: 'all' } });
    await waitFor(() => {
      const plots = container.querySelectorAll('.plot-container');
      expect(plots).toHaveLength(3);
      plots.forEach((p) => expect(p.children.length).toBeGreaterThan(0));
    });
  });
});
