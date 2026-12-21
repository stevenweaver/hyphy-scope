/**
 * Helpers for reading a Contrast-FEL results document.
 *
 * Contrast-FEL writes one row per site under MLE.content[partition], and MLE.headers names the
 * columns. The number of columns depends on how many branch groups were tested, so every column
 * is located by its header text rather than by position:
 *
 *   alpha, beta (<group>)..., beta (background), subs (<group>)...,
 *   P-value (overall), Q-value (overall), P-value for <A> vs <B>..., Permutation p-value,
 *   Total branch length
 */

export interface ContrastFelTest {
  /** Column header, e.g. "P-value for A vs B" or "P-value (overall)" */
  key: string;
  /** Short label for display: "Overall" or "A vs B" */
  label: string;
  /** Present for pairwise tests */
  groups?: [string, string];
  /** Index into the per-site row */
  index: number;
  description: string;
}

export interface ContrastFelSite {
  /** 1-based alignment codon position */
  site: number;
  partition: number;
  alpha: number;
  /** beta by group name; includes "background" when HyPhy reports it */
  betas: Record<string, number>;
  subs: Record<string, number>;
  /** P-value for every test column, keyed by test key */
  pvalues: Record<string, number>;
  qOverall: number | null;
  /** HyPhy writes -1 when the permutation test was not run for the site */
  permutationP: number | null;
  totalBranchLength: number | null;
}

export interface ContrastFelModel {
  groups: string[];
  hasBackground: boolean;
  tests: ContrastFelTest[];
  hasQvalue: boolean;
  hasPermutation: boolean;
  hasTotalBranchLength: boolean;
  sites: ContrastFelSite[];
  /** group name -> number of branches in it, from the "tested" block */
  branchCounts: Record<string, number>;
  numberOfSequences: number | null;
  numberOfSites: number;
}

export const OVERALL_P = 'P-value (overall)';
export const OVERALL_Q = 'Q-value (overall)';

// Header capitalisation has changed between HyPhy releases (older Contrast-FEL wrote
// 'p-value (overall)'), so column names are matched without regard to case.
const BETA = /^beta \((.+)\)$/i;
const SUBS = /^subs \((.+)\)$/i;
const PAIR = /^P-value for (.+) vs (.+)$/i;
const sameHeader = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

function finite(v: unknown): number | null {
  return typeof v === 'number' && Number.isFinite(v) ? v : null;
}

/** Parse a Contrast-FEL JSON document into a flat, column-name-independent model. */
export function parseContrastFel(json: any): ContrastFelModel | null {
  const headers: [string, string][] | undefined = json?.MLE?.headers;
  const content: Record<string, number[][]> | undefined = json?.MLE?.content;
  if (!Array.isArray(headers) || !content) return null;

  const index = (name: string) => headers.findIndex(([h]) => typeof h === 'string' && sameHeader(h, name));
  const alphaIdx = index('alpha');
  const pOverallIdx = index(OVERALL_P);
  if (alphaIdx < 0 || pOverallIdx < 0) return null;

  const betaCols: { name: string; index: number }[] = [];
  const subsCols: { name: string; index: number }[] = [];
  const tests: ContrastFelTest[] = [];
  headers.forEach(([h, description], i) => {
    let m: RegExpMatchArray | null;
    if ((m = h.match(BETA))) betaCols.push({ name: m[1], index: i });
    else if ((m = h.match(SUBS))) subsCols.push({ name: m[1], index: i });
    else if (sameHeader(h, OVERALL_P))
      // keyed by the canonical name, which the plots and significance checks look up
      tests.push({ key: OVERALL_P, label: 'Overall', index: i, description });
    else if ((m = h.match(PAIR)))
      tests.push({ key: h, label: `${m[1]} vs ${m[2]}`, groups: [m[1], m[2]], index: i, description });
  });
  // Overall first, then pairwise tests in file order
  tests.sort((a, b) => Number(!!a.groups) - Number(!!b.groups));

  const qIdx = index(OVERALL_Q);
  const permIdx = index('Permutation p-value');
  const tblIdx = index('Total branch length');

  const hasBackground = betaCols.some((c) => c.name === 'background');
  const groups = betaCols.map((c) => c.name).filter((n) => n !== 'background');

  const sites: ContrastFelSite[] = [];
  let offset = 0;
  Object.keys(content)
    .sort((a, b) => Number(a) - Number(b))
    .forEach((part) => {
      const rows = content[part] ?? [];
      // coverage lists the 0-based alignment codons of this partition, in row order
      const coverage: number[] | undefined = json?.['data partitions']?.[part]?.coverage?.[0];
      rows.forEach((row, r) => {
        const betas: Record<string, number> = {};
        betaCols.forEach((c) => (betas[c.name] = row[c.index]));
        const subs: Record<string, number> = {};
        subsCols.forEach((c) => (subs[c.name] = row[c.index]));
        const pvalues: Record<string, number> = {};
        tests.forEach((t) => (pvalues[t.key] = row[t.index]));
        const perm = permIdx >= 0 ? finite(row[permIdx]) : null;
        sites.push({
          site: coverage && coverage[r] !== undefined ? coverage[r] + 1 : offset + r + 1,
          partition: Number(part) + 1,
          alpha: row[alphaIdx],
          betas,
          subs,
          pvalues,
          qOverall: qIdx >= 0 ? finite(row[qIdx]) : null,
          permutationP: perm !== null && perm >= 0 ? perm : null,
          totalBranchLength: tblIdx >= 0 ? finite(row[tblIdx]) : null
        });
      });
      offset += rows.length;
    });

  const branchCounts: Record<string, number> = {};
  const tested = json?.tested?.['0'] ?? json?.tested?.[0];
  if (tested && typeof tested === 'object') {
    Object.values(tested as Record<string, string>).forEach((g) => {
      branchCounts[g] = (branchCounts[g] ?? 0) + 1;
    });
  }

  return {
    groups,
    hasBackground,
    tests,
    hasQvalue: qIdx >= 0,
    hasPermutation: permIdx >= 0,
    hasTotalBranchLength: tblIdx >= 0,
    sites,
    branchCounts,
    numberOfSequences: finite(json?.input?.['number of sequences']),
    numberOfSites: sites.length
  };
}

export interface ContrastFelCount {
  test: ContrastFelTest;
  count: number;
}

/** Number of sites whose p-value for each test is at or below the threshold. */
export function countSignificantByP(model: ContrastFelModel, pThreshold: number): ContrastFelCount[] {
  return model.tests.map((test) => ({
    test,
    count: model.sites.filter((s) => s.pvalues[test.key] <= pThreshold).length
  }));
}

/** Number of sites whose overall q-value is at or below the threshold. */
export function countSignificantByQ(model: ContrastFelModel, qThreshold: number): number {
  return model.sites.filter((s) => s.qOverall !== null && s.qOverall <= qThreshold).length;
}

export function isSignificant(
  site: ContrastFelSite,
  pThreshold: number,
  qThreshold: number
): 'q' | 'p' | null {
  if (site.qOverall !== null && site.qOverall <= qThreshold) return 'q';
  if (site.pvalues[OVERALL_P] <= pThreshold) return 'p';
  return null;
}

/** Group with the largest beta at a site, or null when betas are all equal. */
export function highestBetaGroup(site: ContrastFelSite, groups: string[]): string | null {
  let best: string | null = null;
  let bestVal = -Infinity;
  let tie = false;
  for (const g of groups) {
    const v = site.betas[g];
    if (v > bestVal) {
      best = g;
      bestVal = v;
      tie = false;
    } else if (v === bestVal) tie = true;
  }
  return tie ? null : best;
}
