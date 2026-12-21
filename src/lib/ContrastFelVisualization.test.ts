import { describe, it, expect } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/svelte';
import ContrastFelVisualization from './ContrastFelVisualization.svelte';
import {
  parseContrastFel,
  countSignificantByP,
  countSignificantByQ,
  highestBetaGroup
} from './utils/contrast-fel-utils';
// Real HyPhy output: three groups run with HyPhy 2.5.101 on a 10-sequence alignment; and the HIV-1
// RT two-group result shipped with hyphy-vision (older header set, 10 columns).
import threeGroup from '../test/fixtures/contrast-fel-three-group.json';
import hivRt from '../test/fixtures/contrast-fel-hiv-rt.json';

describe('parseContrastFel', () => {
  it('accepts the lowercase overall header written by older HyPhy releases', () => {
    // Contrast-FEL 0.2 wrote 'p-value (overall)'; current releases write 'P-value (overall)'.
    const legacy = JSON.parse(JSON.stringify(threeGroup));
    legacy.MLE.headers = legacy.MLE.headers.map(([h, d]: [string, string]) => [
      h === 'P-value (overall)' ? 'p-value (overall)' : h,
      d
    ]);
    const current = parseContrastFel(threeGroup)!;
    const m = parseContrastFel(legacy);
    expect(m, 'a legacy-header file was rejected').not.toBeNull();
    expect(m!.tests.map((t) => t.label)).toEqual(current.tests.map((t) => t.label));
    expect(m!.sites.map((s) => s.pvalues['P-value (overall)'])).toEqual(
      current.sites.map((s) => s.pvalues['P-value (overall)'])
    );
    expect(countSignificantByP(m!, 0.05)).toEqual(countSignificantByP(current, 0.05));
  });

  it('finds every column by header, for three groups', () => {
    const m = parseContrastFel(threeGroup)!;
    expect(m.groups).toEqual(['A', 'B', 'C']);
    expect(m.hasBackground).toBe(true);
    expect(m.tests.map((t) => t.label)).toEqual(['Overall', 'A vs B', 'A vs C', 'B vs C']);
    expect(m.sites).toHaveLength(42);
    expect(m.hasQvalue && m.hasPermutation && m.hasTotalBranchLength).toBe(true);
    expect(m.branchCounts).toMatchObject({ A: 6, B: 3, C: 3 });
    // Row values are the HyPhy values, not re-derived
    const row = (threeGroup as any).MLE.content['0'][5];
    expect(m.sites[5].alpha).toBe(row[0]);
    expect(m.sites[5].betas.B).toBe(row[2]);
    expect(m.sites[5].pvalues['P-value for B vs C']).toBe(row[12]);
    expect(m.sites[5].qOverall).toBe(row[9]);
  });

  it('handles the two-group result with only an overall test', () => {
    const m = parseContrastFel(hivRt)!;
    expect(m.groups).toEqual(['TREATED', 'NAIVE']);
    expect(m.tests.map((t) => t.label)).toEqual(['Overall']);
    expect(m.sites).toHaveLength(335);
    expect(m.sites[334].site).toBe(335);
  });

  it('counts sites at the thresholds from the raw rows', () => {
    const m = parseContrastFel(hivRt)!;
    const rows = (hivRt as any).MLE.content['0'] as number[][];
    expect(countSignificantByP(m, 0.1)[0].count).toBe(rows.filter((r) => r[6] <= 0.1).length);
    expect(countSignificantByQ(m, 0.2)).toBe(rows.filter((r) => r[7] <= 0.2).length);
    expect(countSignificantByQ(m, 0.2)).toBeGreaterThan(0);
  });

  it('treats a permutation p-value of -1 as not computed', () => {
    const m = parseContrastFel(hivRt)!;
    const rows = (hivRt as any).MLE.content['0'] as number[][];
    const i = rows.findIndex((r) => r[8] === -1);
    expect(i).toBeGreaterThanOrEqual(0);
    expect(m.sites[i].permutationP).toBeNull();
  });

  it('names the group with the higher beta', () => {
    const m = parseContrastFel(hivRt)!;
    const s = m.sites.find((x) => x.betas.TREATED !== x.betas.NAIVE)!;
    const expected = s.betas.TREATED > s.betas.NAIVE ? 'TREATED' : 'NAIVE';
    expect(highestBetaGroup(s, m.groups)).toBe(expected);
  });

  it('returns null for a non Contrast-FEL document', () => {
    expect(parseContrastFel({ MLE: { headers: [['alpha', ''], ['beta', '']], content: {} } })).toBeNull();
    expect(parseContrastFel(null)).toBeNull();
  });
});

describe('ContrastFelVisualization', () => {
  it('shows a loading state without data', () => {
    render(ContrastFelVisualization, { props: { data: null } });
    expect(screen.getByText('Loading Contrast-FEL data...')).toBeInTheDocument();
  });

  it('summarises differing sites at the thresholds and updates when they change', async () => {
    const m = parseContrastFel(hivRt)!;
    const atP = countSignificantByP(m, 0.1)[0].count;
    const atQ = countSignificantByQ(m, 0.2);
    render(ContrastFelVisualization, { props: { data: hivRt } });
    expect(screen.getByTestId('p-summary').textContent).toContain(`${atP} sites have different Overall`);
    expect(screen.getByTestId('q-summary').textContent).toContain(`${atQ} sites differ`);

    await fireEvent.input(screen.getByLabelText('q-value threshold:'), { target: { value: '0.0001' } });
    const strict = countSignificantByQ(m, 0.0001);
    expect(strict).toBeLessThan(atQ);
    expect(screen.getByTestId('q-summary').textContent).toContain(`${strict} site`);
  });

  it('lists a p-value summary per pairwise test for three groups', () => {
    render(ContrastFelVisualization, { props: { data: threeGroup } });
    const text = screen.getAllByTestId('p-summary').map((e) => e.textContent).join('|');
    expect(text).toContain('Overall');
    expect(text).toContain('A vs B');
    expect(text).toContain('B vs C');
  });

  it('renders per-group beta, tests and q-value columns and the first page of sites', () => {
    const { container } = render(ContrastFelVisualization, { props: { data: threeGroup } });
    const heads = [...container.querySelectorAll('th')].map((h) => h.textContent!.trim());
    for (const h of ['beta (A)', 'beta (B)', 'beta (C)', 'p (A vs C)', 'q (overall)']) {
      expect(heads.some((t) => t.startsWith(h))).toBe(true);
    }
    expect(container.querySelectorAll('tbody tr')).toHaveLength(25);
    expect(container.querySelector('svg')).not.toBeNull();
  });

  it('filters to significant sites and sorts by q-value', async () => {
    const m = parseContrastFel(hivRt)!;
    const { container } = render(ContrastFelVisualization, { props: { data: hivRt } });
    await fireEvent.click(screen.getByLabelText('Only significant sites'));
    const sig = m.sites.filter((s) => s.pvalues['P-value (overall)'] <= 0.1 || (s.qOverall ?? 1) <= 0.2);
    expect(container.querySelectorAll('tbody tr')).toHaveLength(Math.min(25, sig.length));

    const qHead = [...container.querySelectorAll('th')].find((h) => h.textContent!.startsWith('q (overall)'))!;
    await fireEvent.click(qHead);
    const firstQ = container.querySelector('tbody tr')!.children;
    const minQ = Math.min(...sig.map((s) => s.qOverall!));
    const qIndex = [...container.querySelectorAll('th')].indexOf(qHead);
    const shown = firstQ[qIndex].textContent!;
    expect(Number(shown)).toBeCloseTo(minQ, 3);
  });

  it('draws the significance plot too', () => {
    const { container } = render(ContrastFelVisualization, {
      props: { data: hivRt, plotType: 'Per-site significance' }
    });
    expect(container.querySelector('.plot-container svg')).not.toBeNull();
  });
});
