import * as Plot from '@observablehq/plot';
import type { ContrastFelModel, ContrastFelSite } from './contrast-fel-utils.js';
import { OVERALL_P, isSignificant } from './contrast-fel-utils.js';

/** Rates above this are drawn at the cap; Contrast-FEL betas can reach 1e4 or more. */
const RATE_CAP = 10;

export const CONTRAST_FEL_PLOT_TYPES = ['Per-site rates', 'Per-site significance'] as const;

const PALETTE = ['#e15759', '#4e79a7', '#59a14f', '#b07aa1', '#edc948', '#76b7b2', '#ff9da7'];

export function groupColors(groups: string[]): Record<string, string> {
  const out: Record<string, string> = {};
  groups.forEach((g, i) => (out[g] = PALETTE[i % PALETTE.length]));
  out.alpha = '#7f7f7f';
  return out;
}

export function getContrastFelPlotDescription(type: string, p: number, q: number): string {
  if (type === 'Per-site significance')
    return `-log10 of the overall p-value at each site. Sites at or below the p-value threshold of ${p} are filled; sites at or below the q-value threshold of ${q} are outlined. The dashed line marks the p-value threshold.`;
  return `Synonymous rate (alpha) and non-synonymous rate (beta) for each branch group at every site. Rates are capped at ${RATE_CAP}. Sites differing between groups at q <= ${q} are marked along the top.`;
}

export function createContrastFelPlot(
  type: string,
  model: ContrastFelModel,
  pThreshold: number,
  qThreshold: number
): any {
  return type === 'Per-site significance'
    ? createSignificancePlot(model, pThreshold, qThreshold)
    : createRatesPlot(model, pThreshold, qThreshold);
}

export function createRatesPlot(model: ContrastFelModel, p: number, q: number): any {
  const colors = groupColors(model.groups);
  const series = ['alpha', ...model.groups];
  const points = model.sites.flatMap((s: ContrastFelSite) =>
    series.map((name) => ({
      site: s.site,
      series: name,
      rate: Math.min(name === 'alpha' ? s.alpha : s.betas[name], RATE_CAP)
    }))
  );
  const flagged = model.sites.filter((s) => isSignificant(s, p, q) === 'q');

  return Plot.plot({
    width: 900,
    height: 360,
    marginBottom: 40,
    x: { label: 'Site' },
    y: { label: 'Rate', grid: true, type: 'sqrt' },
    color: { domain: series, range: series.map((n) => colors[n]), legend: true },
    marks: [
      Plot.dot(points, { x: 'site', y: 'rate', fill: 'series', r: 2.5, fillOpacity: 0.8, tip: true }),
      Plot.dot(flagged, { x: 'site', y: () => RATE_CAP, symbol: 'triangle', fill: '#000', r: 3 })
    ]
  });
}

export function createSignificancePlot(model: ContrastFelModel, p: number, q: number): any {
  const points = model.sites.map((s) => {
    const pv = s.pvalues[OVERALL_P];
    return {
      site: s.site,
      score: -Math.log10(Math.max(pv, 1e-16)),
      sig: isSignificant(s, p, q)
    };
  });
  return Plot.plot({
    width: 900,
    height: 360,
    marginBottom: 40,
    x: { label: 'Site' },
    y: { label: '-log10(p-value, overall)', grid: true },
    marks: [
      Plot.ruleY([-Math.log10(Math.max(p, 1e-16))], { stroke: 'gray', strokeDasharray: '4 3' }),
      Plot.dot(points, {
        x: 'site',
        y: 'score',
        r: 3,
        fill: (d: any) => (d.sig ? '#e15759' : 'none'),
        stroke: (d: any) => (d.sig === 'q' ? '#000' : d.sig ? '#e15759' : '#999'),
        tip: true
      })
    ]
  });
}
