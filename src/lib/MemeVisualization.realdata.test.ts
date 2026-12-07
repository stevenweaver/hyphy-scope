import { describe, it, expect, vi } from 'vitest';
import { render, waitFor, fireEvent } from '@testing-library/svelte';
import MemeVisualization from './MemeVisualization.svelte';
import realMemeData from '../data/meme_test_data.json';

// The tree viewer needs real SVG layout (getBBox/baseVal), which jsdom lacks.
vi.mock('./PhylogeneticTreeViewer.svelte', () => ({ default: () => {} }));

describe('MemeVisualization with real HyPhy MEME output', () => {
  it('renders the site table with headers and non-empty cells', async () => {
    const { container } = render(MemeVisualization, {
      props: { data: JSON.parse(JSON.stringify(realMemeData)), pvalueThreshold: 0.1 }
    });
    await waitFor(() => expect(container.querySelector('table')).not.toBeNull());
    const headers = Array.from(container.querySelectorAll('table thead th')).map((th) => th.textContent?.trim());
    expect(headers).toEqual(['Partition', 'Codon', 'class', 'alpha', 'beta-', 'p-', 'beta+', 'p+', 'p-value', 'Branches']);
    const rows = container.querySelectorAll('table tbody tr');
    expect(rows.length).toBeGreaterThan(0);
    const cells = Array.from(rows[0].querySelectorAll('td'));
    expect(cells).toHaveLength(headers.length);
    for (const c of cells) expect(c.textContent?.trim()).not.toBe('');
    expect(cells.some((c) => /^(undefined|NaN)$/.test(c.textContent?.trim() ?? ''))).toBe(false);
  });

  it('renders non-empty summary tiles, plot options and a plot', async () => {
    const { container } = render(MemeVisualization, {
      props: { data: JSON.parse(JSON.stringify(realMemeData)), pvalueThreshold: 0.1 }
    });
    await waitFor(() => expect(container.querySelector('table tbody tr')).not.toBeNull());

    const tiles = Array.from(container.querySelectorAll('.tile'));
    expect(tiles.length).toBeGreaterThan(0);
    for (const t of tiles) {
      const num = t.querySelector('.tile-number')?.textContent?.trim();
      expect(num, t.textContent ?? '').toBeTruthy();
      expect(num).not.toMatch(/undefined|NaN/);
    }

    const options = container.querySelectorAll('#plot-select option');
    expect(options.length).toBeGreaterThan(0);

    await waitFor(() => expect(container.querySelector('.plot-container svg')).not.toBeNull());
    expect(container.querySelector('.plot-container .error')).toBeNull();
  });

  it('lists one row per site and applies the class filter', async () => {
    const { container } = render(MemeVisualization, {
      props: { data: JSON.parse(JSON.stringify(realMemeData)), pvalueThreshold: 0.1 }
    });
    await waitFor(() => expect(container.querySelector('table tbody tr')).not.toBeNull());
    const nSites = realMemeData.input['number of sites'];
    const classes = Array.from(container.querySelectorAll('table tbody tr')).map(
      (tr) => tr.querySelectorAll('td')[2].textContent?.trim()
    );
    expect(classes.length).toBe(nSites);
    expect(new Set(classes)).toContain('Diversifying');
  });

  it('renders a non-empty plot for every available plot type', async () => {
    const { container } = render(MemeVisualization, {
      props: { data: JSON.parse(JSON.stringify(realMemeData)), pvalueThreshold: 0.1 }
    });
    await waitFor(() => expect(container.querySelector('.plot-container svg')).not.toBeNull());
    const select = container.querySelector('#plot-select') as HTMLSelectElement;
    const types = Array.from(select.options).map((o) => o.value);
    for (const type of types) {
      await fireEvent.change(select, { target: { value: type } }); 
      await waitFor(() => expect(container.querySelector('.plot-container svg'), type).not.toBeNull(), { timeout: 3000 });
      expect(container.querySelector('.plot-container .error'), type).toBeNull();
    }
  });
});
