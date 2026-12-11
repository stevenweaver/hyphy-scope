/**
 * Reads the JSON written by HyPhy's GARD.bf.
 *
 * Top-level keys GARD.bf writes: input ("number of sequences", "number of
 * sites", ...), potentialBreakpoints, baselineScore, bestModelAICc (2.5.55+),
 * singleTreeAICc, totalModelCount, timeElapsed, improvements, trees,
 * breakpointData and siteBreakPointSupport.
 *
 * Shapes that differ between HyPhy releases and are handled here:
 *  - with no breakpoints, `trees` is {"newickString": ...} rather than
 *    {"0": {"newickString": ...}} and `improvements` holds one placeholder
 *    entry, {"0": {"breakpoints": null, "deltaAICc": 0}};
 *  - `bps` coordinates can be strings ([["1","187"]]);
 *  - older files have no bestModelAICc;
 *  - before HyPhy 2.5.102 the `bps` ranges were one site short of the
 *    partitions GARD actually fit (the NEXUS it wrote, e.g. 1-149 while bps said
 *    [1,148]; fixed in HyPhy PR #2010). The breakpoint list in `improvements`
 *    ("last site left of the breakpoint", 0-based) is correct in every release,
 *    so fragment ranges are rebuilt from it when it is available.
 */

export interface GardFragment {
  index: number;
  start: number;
  end: number;
  length: number;
  tree: string | null;
  treeLength: number | null;
}

export interface GardBreakpoint {
  index: number;
  /** Last site (1-based) of the fragment to the left of the breakpoint. */
  position: number;
  /** Probability mass GARD gave the breakpoint, or null when not reported. */
  support: number | null;
}

export interface GardImprovement {
  breakpoints: number;
  deltaAICc: number;
}

export interface GardSummary {
  sequences: number;
  sites: number;
  breakpoints: number;
  hasRecombination: boolean;
  modelsExamined: number | null;
  potentialBreakpoints: number | null;
  searchSpace: number | null;
  percentExplored: number | null;
  modelsPerSecond: number | null;
  timeElapsed: number | null;
  baselineScore: number | null;
  bestModelAICc: number | null;
  singleTreeAICc: number | null;
  deltaVsNull: number | null;
  deltaVsSingleTree: number | null;
  /** True when a single tree with per-fragment branch lengths is not clearly worse. */
  maybeRateVariation: boolean | null;
}

const isNumber = (x: unknown): x is number => typeof x === 'number' && isFinite(x);

function toNumber(x: unknown): number | null {
  if (isNumber(x)) return x;
  if (typeof x === 'string' && x.trim() !== '' && isFinite(+x)) return +x;
  return null;
}

function sortedKeys(obj: any): string[] {
  return Object.keys(obj || {}).sort((a, b) => +a - +b);
}

function binomial(n: number, k: number): number {
  let c = 1;
  for (let i = 1; i <= k; i++) c = (c * (n - k + i)) / i;
  return c;
}

/** Sum of the branch lengths of a Newick string. */
export function newickTreeLength(newick: string | null | undefined): number | null {
  if (!newick) return null;
  let total = 0;
  let found = false;
  for (const m of newick.matchAll(/:(-?\d+(?:\.\d+)?(?:[eE][-+]?\d+)?)/g)) {
    total += parseFloat(m[1]);
    found = true;
  }
  return found ? total : null;
}

/** The `trees` block as an ordered list of Newick strings. */
function treeList(data: any): (string | null)[] {
  const trees = data?.trees;
  if (!trees || typeof trees !== 'object') return [];
  if (typeof trees.newickString === 'string') return [trees.newickString];
  return sortedKeys(trees).map((k) => trees[k]?.newickString ?? null);
}

/**
 * 0-based index of the last site left of each breakpoint in the best model,
 * from the `improvements` entry that has that many breakpoints.
 */
function bestModelCuts(data: any, breakpointCount: number): number[] | null {
  if (breakpointCount < 1) return null;
  const entry = data?.improvements?.[String(breakpointCount - 1)];
  const bps = entry?.breakpoints;
  if (!Array.isArray(bps) || bps.length !== breakpointCount) return null;
  const cuts = bps.map((b: unknown) => toNumber(Array.isArray(b) ? b[0] : b));
  if (cuts.some((c) => c === null)) return null;
  return cuts as number[];
}

/** One entry per fragment (partition) of the best model, in alignment order. */
export function getGardFragments(data: any): GardFragment[] {
  const bd = data?.breakpointData;
  const trees = treeList(data);
  const fragments: GardFragment[] = [];

  for (const k of sortedKeys(bd)) {
    const entry = bd[k];
    const range = Array.isArray(entry?.bps?.[0]) ? entry.bps[0] : entry?.bps;
    const start = toNumber(range?.[0]);
    const end = toNumber(range?.[1]);
    if (start === null || end === null) continue;
    const idx = fragments.length;
    const tree = (typeof entry.tree === 'string' && entry.tree) || trees[idx] || null;
    fragments.push({
      index: idx,
      start,
      end,
      length: end - start + 1,
      tree,
      treeLength: newickTreeLength(tree)
    });
  }

  const cuts = bestModelCuts(data, fragments.length - 1);
  if (cuts) {
    const lastSite = toNumber(data?.input?.['number of sites']) ?? fragments[fragments.length - 1].end;
    fragments.forEach((f, i) => {
      f.start = i === 0 ? 1 : cuts[i - 1] + 2;
      f.end = i < cuts.length ? cuts[i] + 1 : lastSite;
      f.length = f.end - f.start + 1;
    });
  }

  if (!fragments.length && trees.length) {
    // No breakpointData: fall back to the trees alone.
    const sites = toNumber(data?.input?.['number of sites']);
    trees.forEach((tree, idx) =>
      fragments.push({
        index: idx,
        start: 1,
        end: sites ?? 0,
        length: sites ?? 0,
        tree,
        treeLength: newickTreeLength(tree)
      })
    );
  }
  return fragments;
}

/** Breakpoints between consecutive fragments, with their site support. */
export function getGardBreakpoints(data: any): GardBreakpoint[] {
  const fragments = getGardFragments(data);
  const support = data?.siteBreakPointSupport || {};
  const out: GardBreakpoint[] = [];
  for (let i = 0; i < fragments.length - 1; i++) {
    const position = fragments[i].end;
    // siteBreakPointSupport is keyed by the 0-based index of the last site left of the breakpoint.
    const value = toNumber(support[position - 1]);
    out.push({
      index: i + 1,
      position,
      support: value
    });
  }
  return out;
}

/** Support for every candidate site, sorted by site, for plotting. */
export function getSiteSupport(data: any): { site: number; support: number }[] {
  const support = data?.siteBreakPointSupport || {};
  return sortedKeys(support)
    .map((k) => ({ site: +k, support: toNumber(support[k]) }))
    .filter((d): d is { site: number; support: number } => d.support !== null);
}

/** Cumulative c-AIC improvement for 0, 1, 2... breakpoints. */
export function getGardImprovements(data: any): GardImprovement[] {
  const imp = data?.improvements;
  const out: GardImprovement[] = [];
  for (const k of sortedKeys(imp)) {
    const bps = imp[k]?.breakpoints;
    if (!Array.isArray(bps) || bps.length === 0) continue; // placeholder entry
    out.push({ breakpoints: bps.length, deltaAICc: toNumber(imp[k].deltaAICc) ?? 0 });
  }
  return out;
}

export function getGardSummary(data: any): GardSummary {
  const fragments = getGardFragments(data);
  const breakpoints = Math.max(fragments.length - 1, 0);
  const num = (k: string) => toNumber(data?.[k]);
  const baselineScore = num('baselineScore');
  const singleTreeAICc = num('singleTreeAICc');

  let bestModelAICc = num('bestModelAICc');
  if (bestModelAICc === null && baselineScore !== null) {
    const total = getGardImprovements(data).reduce((t, d) => t + d.deltaAICc, 0);
    bestModelAICc = baselineScore - total;
  }

  const potentialBreakpoints = num('potentialBreakpoints');
  const modelsExamined = num('totalModelCount');
  const timeElapsed = num('timeElapsed');
  let searchSpace: number | null = null;
  if (potentialBreakpoints !== null) {
    searchSpace = 0;
    for (let k = 0; k < fragments.length; k++) searchSpace += binomial(potentialBreakpoints, k + 1);
  }

  // The search space is sized from the breakpoints found, so a run that finds none
  // (or few) can have examined more models than that space holds. A share above 100%
  // is meaningless, so it is reported as unavailable.
  const rawExplored =
    modelsExamined !== null && searchSpace ? (100 * modelsExamined) / searchSpace : null;
  const percentExplored = rawExplored !== null && rawExplored <= 100 ? rawExplored : null;

  const deltaVsNull =
    baselineScore !== null && bestModelAICc !== null ? baselineScore - bestModelAICc : null;
  const deltaVsSingleTree =
    singleTreeAICc !== null && bestModelAICc !== null ? singleTreeAICc - bestModelAICc : null;

  return {
    sequences: toNumber(data?.input?.['number of sequences']) ?? 0,
    sites: toNumber(data?.input?.['number of sites']) ?? 0,
    breakpoints,
    hasRecombination: breakpoints > 0,
    modelsExamined,
    potentialBreakpoints,
    searchSpace,
    percentExplored,
    modelsPerSecond:
      modelsExamined !== null && timeElapsed ? modelsExamined / timeElapsed : null,
    timeElapsed,
    baselineScore,
    bestModelAICc,
    singleTreeAICc,
    deltaVsNull,
    deltaVsSingleTree,
    // evidence ratio exp(0.5 * (best - singleTree)) as in DM2's topology report
    maybeRateVariation:
      breakpoints > 0 && deltaVsSingleTree !== null ? Math.exp(-0.5 * deltaVsSingleTree) > 0.01 : null
  };
}
