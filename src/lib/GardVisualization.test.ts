import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/svelte';
import GardVisualization from './GardVisualization.svelte';

// Real GARD.bf output (HyPhy 2.5.103 and an older release), not hand-written.
import noBreakpoints from '../test/fixtures/gard/gard-aa-no-breakpoints.json';
import oneBreakpoint from '../test/fixtures/gard/gard-nuc-one-breakpoint.json';
import twoBreakpoints from '../test/fixtures/gard/gard-flu-two-breakpoints.json';

vi.mock('./PhylogeneticTreeViewer.svelte', async () => ({
  default: (await import('../test/stubs/TreeViewerStub.svelte')).default
}));

vi.mock('@observablehq/plot', () => ({
  plot: vi.fn(() => {
    const div = document.createElement('div');
    div.innerHTML = '<svg><text>Mock GARD Plot</text></svg>';
    return div;
  }),
  dot: vi.fn(),
  line: vi.fn(),
  lineY: vi.fn(),
  barY: vi.fn(),
  ruleX: vi.fn(),
  ruleY: vi.fn(),
  text: vi.fn()
}));

function tile(label: string): string {
  const desc = screen.getByText(label, { selector: '.tile-description' });
  return desc.previousElementSibling!.textContent!.trim();
}

describe('GardVisualization with real GARD.bf output', () => {
  it('shows a loading state without data', () => {
    render(GardVisualization, { props: { data: null } });
    expect(screen.getByText('Loading GARD data...')).toBeInTheDocument();
  });

  it('reads the input block as GARD.bf writes it', () => {
    render(GardVisualization, { props: { data: twoBreakpoints } });
    expect(tile('Sequences')).toBe('21');
    expect(tile('Sites')).toBe('1698');
  });

  it('reports the breakpoints found in a two-breakpoint result', () => {
    render(GardVisualization, { props: { data: twoBreakpoints } });
    expect(tile('Breakpoints')).toBe('2');
    expect(tile('Recombination')).toBe('YES');
    expect(tile('Models examined')).toBe('1579');
    expect(screen.getByText(/found evidence/i)).toBeInTheDocument();
  });

  it('reports a single breakpoint', () => {
    render(GardVisualization, { props: { data: oneBreakpoint } });
    expect(tile('Breakpoints')).toBe('1');
    expect(tile('Recombination')).toBe('YES');
  });

  it('lists one row per fragment with its site range', () => {
    render(GardVisualization, { props: { data: twoBreakpoints } });
    const rows = screen.getAllByTestId('gard-fragment-row');
    expect(rows).toHaveLength(3);
    expect(rows[0].textContent).toContain('1');
    expect(rows[0].textContent).toContain('696');
    expect(rows[1].textContent).toContain('697');
    expect(rows[1].textContent).toContain('1250');
    expect(rows[2].textContent).toContain('1698');
  });

  it('shows breakpoint support from siteBreakPointSupport', () => {
    render(GardVisualization, { props: { data: oneBreakpoint } });
    const rows = screen.getAllByTestId('gard-breakpoint-row');
    expect(rows).toHaveLength(1);
    // lysin breakpoint at 245 carries support 0.6546
    expect(rows[0].textContent).toContain('0.65');
  });

  it('offers a tree for every fragment', () => {
    render(GardVisualization, { props: { data: twoBreakpoints } });
    const select = screen.getByLabelText(/fragment/i) as HTMLSelectElement;
    expect(select.options).toHaveLength(3);
    const viewer = screen.getByTestId('tree-viewer');
    expect(viewer.getAttribute('data-tree')).toBe('Fragment 1');
    // the tree handed to the viewer is the first fragment's Newick string from `trees`
    expect(viewer.textContent).toBe(twoBreakpoints.trees['0'].newickString);
  });

  it('switches the viewer to the selected fragment', async () => {
    render(GardVisualization, { props: { data: twoBreakpoints } });
    const select = screen.getByLabelText(/fragment/i) as HTMLSelectElement;
    await fireEvent.change(select, { target: { value: '2' } });
    const viewer = screen.getByTestId('tree-viewer');
    expect(viewer.getAttribute('data-tree')).toBe('Fragment 3');
    expect(viewer.textContent).toBe(twoBreakpoints.trees['2'].newickString);
  });

  it('shows the single tree of a zero-breakpoint result', () => {
    render(GardVisualization, { props: { data: noBreakpoints } });
    const viewer = screen.getByTestId('tree-viewer');
    expect(viewer.textContent).toBe(noBreakpoints.trees.newickString);
  });

  it('reports no recombination when GARD finds no breakpoints', () => {
    render(GardVisualization, { props: { data: noBreakpoints } });
    expect(tile('Breakpoints')).toBe('0');
    expect(tile('Recombination')).toBe('NO');
    expect(screen.getByText(/found no evidence/i)).toBeInTheDocument();
    expect(screen.getAllByTestId('gard-fragment-row')).toHaveLength(1);
    expect(screen.queryAllByTestId('gard-breakpoint-row')).toHaveLength(0);
  });

  it('does not mutate the result it is given', () => {
    const copy = JSON.parse(JSON.stringify(noBreakpoints));
    render(GardVisualization, { props: { data: noBreakpoints } });
    expect(noBreakpoints).toEqual(copy);
  });
});
