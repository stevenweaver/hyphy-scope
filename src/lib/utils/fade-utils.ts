/**
 * Readers for the JSON that HyPhy's FADE.bf writes.
 *
 * The per-site results live under `MLE.content[residue][partition]`, one row per site in the
 * partition, with the columns named by `MLE.headers`:
 *   rate, bias, Prob[bias>0], BayesFactor[bias>0]
 * The sites of a partition are listed in `data partitions[partition].coverage[0]`, and the
 * composition and substitution history of each site in
 * `site annotations['site annotations'][partition]`.
 */

export const FADE_DEFAULT_BAYES_FACTOR = 100;

export interface FadeSummary {
  sequences: number;
  sites: number;
  partitions: number;
  residues: number;
  method: string;
  model: string;
  gridSize: number | null;
  bayesFactor: number;
}

export interface FadeSiteRow {
  site: number;
  partition: string;
  rate: number;
  bias: number;
  probability: number;
  bayesFactor: number;
  composition: string;
  substitutions: string;
}

export interface FadeResidueCount {
  residue: string;
  sites: number;
}

function column(data: any, name: string, fallback: number): number {
  const headers: any[] = data?.MLE?.headers;
  if (!Array.isArray(headers)) return fallback;
  const index = headers.findIndex((h) => (Array.isArray(h) ? h[0] : h) === name);
  return index >= 0 ? index : fallback;
}

/** Residues that have results, in alphabetical order. */
export function getFadeResidues(data: any): string[] {
  return Object.keys(data?.MLE?.content ?? {}).sort();
}

export function getFadeSummary(data: any): FadeSummary {
  const settings = data?.settings ?? {};
  const fits = data?.fits ?? {};
  const bayesFactor = Number(settings['bayes factor']);
  return {
    sequences: data?.input?.['number of sequences'] ?? 0,
    sites: data?.input?.['number of sites'] ?? 0,
    partitions: data?.input?.['partition count'] ?? Object.keys(data?.['data partitions'] ?? {}).length,
    residues: getFadeResidues(data).length,
    method: settings.method ?? '',
    model: Object.keys(fits)[0] ?? '',
    gridSize: typeof settings['grid size'] === 'number' ? settings['grid size'] : null,
    bayesFactor: Number.isFinite(bayesFactor) && bayesFactor > 0 ? bayesFactor : FADE_DEFAULT_BAYES_FACTOR
  };
}

/** All sites tested for `residue`, whatever their Bayes factor. */
export function getFadeSiteRows(data: any, residue: string): FadeSiteRow[] {
  const byPartition = data?.MLE?.content?.[residue];
  if (!byPartition) return [];
  const rateCol = column(data, 'rate', 0);
  const biasCol = column(data, 'bias', 1);
  const probCol = column(data, 'Prob[bias>0]', 2);
  const bfCol = column(data, 'BayesFactor[bias>0]', 3);
  const annotations = data?.['site annotations']?.['site annotations'] ?? {};
  const rows: FadeSiteRow[] = [];

  for (const partition of Object.keys(byPartition)) {
    const coverage: number[] | undefined = data?.['data partitions']?.[partition]?.coverage?.[0];
    const partitionRows: number[][] = byPartition[partition] ?? [];
    partitionRows.forEach((row, i) => {
      const note = annotations[partition]?.[i] ?? [];
      rows.push({
        site: (coverage?.[i] ?? i) + 1,
        partition,
        rate: row[rateCol],
        bias: row[biasCol],
        probability: row[probCol],
        bayesFactor: row[bfCol],
        composition: note[0] ?? '',
        substitutions: note[1] ?? ''
      });
    });
  }
  return rows;
}

/** Sites with Bayes factor at or above `threshold`, strongest evidence first. */
export function getFadeSelectedSites(data: any, residue: string, threshold: number): FadeSiteRow[] {
  return getFadeSiteRows(data, residue)
    .filter((r) => r.bayesFactor >= threshold)
    .sort((a, b) => b.bayesFactor - a.bayesFactor);
}

/** Number of sites above the Bayes factor threshold, for every residue. */
export function getFadeResidueCounts(data: any, threshold: number): FadeResidueCount[] {
  return getFadeResidues(data).map((residue) => ({
    residue,
    sites: getFadeSiteRows(data, residue).filter((r) => r.bayesFactor >= threshold).length
  }));
}
