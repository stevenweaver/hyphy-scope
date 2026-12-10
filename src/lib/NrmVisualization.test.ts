import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/svelte';
// phylotree needs real SVG layout, which jsdom lacks; the tree is checked in a browser instead
vi.mock('./PhylogeneticTreeViewer.svelte', () => ({ default: () => {} }));
import NrmVisualization from './NrmVisualization.svelte';
import {
  parseNrm,
  isNrmResult,
  getTest,
  rootChildNames,
  newickWithModelLengths,
  linearFit
} from './utils/nrm-utils';
// Real HyPhy NRM output: a 10-sequence primate alignment run through the datamonkey backend, and
// the 24-sequence example shipped in src/data.
import primates from '../test/fixtures/nrm-primates.NRM.json';
import plasmodium from '../data/nrm_test_data.json';

describe('parseNrm', () => {
  it('rejects documents that are not NRM results', () => {
    expect(isNrmResult({ MLE: {} })).toBe(false);
    expect(parseNrm(null)).toBeNull();
  });

  it('reads the fit statistics straight from the JSON and sorts by AICc', () => {
    const r = parseNrm(primates)!;
    const raw = (primates as any).fits;
    expect(r.models.map((m) => m.name)).toEqual(['NREV6', 'GTR', 'NREV12', 'NREV12+F']);
    expect(r.bestModel).toBe('NREV6');
    for (const m of r.models) {
      expect(m.aicc).toBe(raw[m.name]['AIC-c']);
      expect(m.logL).toBe(raw[m.name]['Log Likelihood']);
      expect(m.parameters).toBe(raw[m.name]['estimated parameters']);
      expect(m.frequencies).toEqual(raw[m.name]['Equilibrium frequencies'][0]);
    }
    expect(r.models[0].deltaAicc).toBe(0);
    expect(r.models[1].deltaAicc).toBeCloseTo(598.3752422862322 - 594.6381034469524, 9);
  });

  it('sums branch lengths per model and ignores the -1 root marker', () => {
    const r = parseNrm(primates)!;
    const attrs = (primates as any)['branch attributes']['0'];
    expect(attrs.Node16.GTR).toBe(-1);
    const expected = Object.values<any>(attrs)
      .map((b) => b.GTR)
      .filter((v) => v >= 0)
      .reduce((a, b) => a + b, 0);
    expect(r.models.find((m) => m.name === 'GTR')!.treeLength).toBeCloseTo(expected, 12);
    expect(r.branches.find((b) => b.name === 'Node16')).toBeUndefined();
  });

  it('puts null on the rate matrix diagonal and keeps HyPhy off-diagonal values', () => {
    const r = parseNrm(primates)!;
    const m = r.models.find((x) => x.name === 'NREV12')!;
    const raw = (primates as any).fits.NREV12['Rate Distributions'];
    expect(m.rates[0][0]).toBeNull();
    expect(m.rates[0][1]).toBe(raw[0][1]);
    expect(m.rates[2][0]).toBe(raw[2][0]);
    expect(m.rates[0][2]).toBe(1);
  });

  it('exposes the LRT results with raw and corrected p-values', () => {
    const r = parseNrm(primates)!;
    const t = getTest(r, 'GTR', 'NREV12')!;
    expect(t.lrt).toBe(11.00437145007436);
    expect(t.pvalue).toBe(0.08824142134412549);
    expect(t.correctedPvalue).toBe(0.352965685376502);
    expect(r.tests).toHaveLength(4);
  });

  it('finds the root children of the tree', () => {
    const r = parseNrm(primates)!;
    expect(rootChildNames(r.newick)).toEqual(new Set(['Node1', 'Rat', 'Mouse']));
    expect(r.branches.filter((b) => b.rootChild).map((b) => b.name).sort()).toEqual(['Mouse', 'Node1', 'Rat']);
  });

  it('rewrites tree branch lengths with the lengths under the chosen model', () => {
    const r = parseNrm(primates)!;
    const out = newickWithModelLengths(r.newick!, r, 'NREV6');
    const attrs = (primates as any)['branch attributes']['0'];
    expect(out).toContain(`Cat:${attrs.Cat.NREV6}`);
    expect(out).toContain(`Node1:${attrs.Node1.NREV6}`);
    expect(out).not.toContain('Cat:0.264806');
  });

  it('keeps the root marker out of the branch table used for colouring', () => {
    const r = parseNrm(primates)!;
    for (const b of r.branches) for (const v of Object.values(b.lengths)) expect(v).toBeGreaterThanOrEqual(0);
  });

  it('parses the larger example too', () => {
    const r = parseNrm(plasmodium)!;
    expect(r.models).toHaveLength(4);
    expect(r.numberOfSequences).toBe(24);
  });
});

describe('linearFit', () => {
  it('recovers an exact line', () => {
    const f = linearFit([{ x: 0, y: 1 }, { x: 1, y: 3 }, { x: 2, y: 5 }])!;
    expect(f.slope).toBeCloseTo(2);
    expect(f.intercept).toBeCloseTo(1);
    expect(f.r2).toBeCloseTo(1);
  });
});

describe('NrmVisualization', () => {
  it('shows a loading message without data', () => {
    render(NrmVisualization, { props: { data: null } });
    expect(screen.getByText(/Loading NRM data/)).toBeTruthy();
  });

  it('says so for a non-NRM document', () => {
    render(NrmVisualization, { props: { data: { MLE: {} } } });
    expect(screen.getByText(/does not look like an NRM result/)).toBeTruthy();
  });

  it('renders the model table, test table, summary and rate matrix', async () => {
    const { container } = render(NrmVisualization, { props: { data: primates } });
    expect(screen.getByTestId('best-model').textContent).toBe('NREV6');
    const rows = container.querySelectorAll('[data-testid="model-table"] tbody tr');
    expect(rows).toHaveLength(4);
    expect(rows[0].textContent).toContain('594.64');
    expect(container.querySelectorAll('[data-testid="test-table"] tbody tr')).toHaveLength(4);
    expect(screen.getByTestId('nonrev-summary').textContent).toContain('is no evidence');
    expect(screen.getByTestId('nonrev-summary').textContent).toContain('0.3530');
    // 4 rows x 4 cols of rate matrix, diagonal empty
    const cells = container.querySelectorAll('[data-testid="rate-matrix"] tbody td');
    expect(cells).toHaveLength(16);
    expect(cells[0].textContent).toBe('');

    // Switching model changes the matrix
    const before = cells[1].textContent;
    await fireEvent.change(container.querySelector('#nrm-rate-model')!, { target: { value: 'GTR' } });
    expect(container.querySelectorAll('[data-testid="rate-matrix"] tbody td')[1].textContent).not.toBe(before);
  });

  it('reports evidence when the corrected p-value is significant', () => {
    render(NrmVisualization, { props: { data: plasmodium } });
    expect(screen.getByTestId('nonrev-summary').textContent).toContain('is evidence');
  });
});
