/**
 * Helpers for reading an NRM (non-reversible model) results document.
 *
 * NRM fits GTR, a strand-symmetric non-reversible model (NREV6), a general non-reversible model
 * (NREV12) and NREV12 with estimated root frequencies (NREV12+F). The JSON carries, per model,
 * the log likelihood, AICc, parameter count, equilibrium frequencies and the 4x4 rate matrix
 * ("Rate Distributions"), plus per-branch lengths under every model in "branch attributes".
 */

export interface NrmModel {
  name: string;
  logL: number;
  parameters: number;
  aicc: number;
  /** Sum of branch lengths under this model (subs/site); the root marker (-1) is skipped */
  treeLength: number;
  /** Equilibrium frequencies, in the order of `characters` */
  frequencies: number[];
  /** rates[i][j] is the relative rate from character i to character j (diagonal is null) */
  rates: (number | null)[][];
  deltaAicc: number;
}

export interface NrmTest {
  key: string;
  model1: string;
  model2: string;
  lrt: number;
  pvalue: number;
  correctedPvalue: number;
}

export interface NrmBranch {
  name: string;
  /** Branch length by model name */
  lengths: Record<string, number>;
  /** true for the two children of the root, whose lengths GTR cannot separate */
  rootChild: boolean;
}

export interface NrmResult {
  fileName: string;
  numberOfSequences: number | null;
  numberOfSites: number | null;
  characters: string[];
  /** Sorted by AICc, best first */
  models: NrmModel[];
  bestModel: string;
  tests: NrmTest[];
  branches: NrmBranch[];
  newick: string | null;
}

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/** Branch lengths are never negative; HyPhy writes -1 against the unnamed root node. */
const validLength = (v: unknown): v is number => isNum(v) && v >= 0;

export function isNrmResult(data: any): boolean {
  return !!(
    data &&
    data.fits &&
    typeof data.fits === 'object' &&
    Object.values(data.fits).some((f: any) => f && 'AIC-c' in f && 'Rate Distributions' in f)
  );
}

export function firstTree(data: any): string | null {
  const trees = data?.input?.trees;
  if (!trees) return null;
  if (typeof trees === 'string') return trees;
  const v = Array.isArray(trees) ? trees[0] : trees[Object.keys(trees)[0]];
  return typeof v === 'string' ? v : null;
}

/** Names of the nodes whose parent is the root of the newick string. */
export function rootChildNames(newick: string | null): Set<string> {
  const out = new Set<string>();
  if (!newick) return out;
  const s = newick.trim().replace(/;$/, '');
  if (!s.startsWith('(')) return out;
  let depth = 0;
  let start = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === '(') {
      depth++;
      if (depth === 1) start = i + 1;
    } else if (c === ')') {
      if (depth === 1) {
        pushChild(s.slice(start, i), out);
      }
      depth--;
    } else if (c === ',' && depth === 1) {
      pushChild(s.slice(start, i), out);
      start = i + 1;
    }
  }
  return out;
}

function pushChild(text: string, out: Set<string>) {
  // A child is either "name:len" or "(...)name:len"; the name sits just before the last colon
  const t = text.trim();
  const tail = t.slice(t.lastIndexOf(')') + 1);
  const name = tail.split(':')[0].trim();
  if (name) out.add(name);
}

export function parseNrm(data: any): NrmResult | null {
  if (!isNrmResult(data)) return null;

  const characters: string[] = data.characters?.[0] ?? ['A', 'C', 'G', 'T'];
  const branchAttrs = data['branch attributes']?.['0'] ?? {};
  const newick = firstTree(data);

  const fitNames = Object.keys(data.fits).filter((k) => isNum(data.fits[k]['AIC-c']));
  const models: NrmModel[] = fitNames
    .map((name) => {
      const fit = data.fits[name];
      const rm: number[][] = fit['Rate Distributions'] ?? [];
      let treeLength = 0;
      for (const b of Object.values<any>(branchAttrs)) if (validLength(b?.[name])) treeLength += b[name];
      return {
        name,
        logL: fit['Log Likelihood'],
        parameters: fit['estimated parameters'],
        aicc: fit['AIC-c'],
        treeLength,
        frequencies: fit['Equilibrium frequencies']?.[0] ?? [],
        rates: characters.map((_, i) => characters.map((__, j) => (i === j ? null : (rm[i]?.[j] ?? null)))),
        deltaAicc: 0
      };
    })
    .sort((a, b) => a.aicc - b.aicc);
  if (!models.length) return null;
  for (const m of models) m.deltaAicc = m.aicc - models[0].aicc;

  const tests: NrmTest[] = Object.entries<any>(data['test results'] ?? {}).map(([key, t]) => {
    const [model1, model2] = key.split(' vs ');
    return {
      key,
      model1,
      model2,
      lrt: t.LRT,
      pvalue: t['p-value'],
      correctedPvalue: t['Corrected P-value']
    };
  });

  const rootKids = rootChildNames(newick);
  const branches: NrmBranch[] = Object.entries<any>(branchAttrs)
    .filter(([, b]) => fitNames.some((m) => validLength(b?.[m])))
    .map(([name, b]) => ({
      name,
      lengths: Object.fromEntries(fitNames.filter((m) => validLength(b[m])).map((m) => [m, b[m]])),
      rootChild: rootKids.has(name)
    }));

  return {
    fileName: data.input?.['file name'] ?? '',
    numberOfSequences: data.input?.['number of sequences'] ?? null,
    numberOfSites: data.input?.['number of sites'] ?? null,
    characters,
    models,
    bestModel: models[0].name,
    tests,
    branches,
    newick
  };
}

export function getTest(result: NrmResult, m1: string, m2: string): NrmTest | null {
  return result.tests.find((t) => t.model1 === m1 && t.model2 === m2) ?? null;
}

/** Evidence wording used by DM2: significant at 0.05 on the corrected p-value. */
export function nrmEvidence(test: NrmTest | null): string {
  if (!test) return 'was no test';
  return test.correctedPvalue <= 0.05 ? 'is evidence' : 'is no evidence';
}

/**
 * Rewrite a newick string so each branch carries its length under one model. Branches whose
 * node has no length under that model keep the length from the input tree.
 */
export function newickWithModelLengths(newick: string, result: NrmResult, model: string): string {
  const byName = new Map(result.branches.map((b) => [b.name, b.lengths[model]]));
  return newick.replace(/([^(),:;]*):([-+0-9.eE]+)/g, (full, name: string, len: string) => {
    const v = byName.get(name.trim());
    return v === undefined ? full : `${name}:${v}`;
  });
}

export interface NrmFit {
  slope: number;
  intercept: number;
  r2: number;
}

/** Ordinary least squares of y on x, for the model-vs-model branch length plot. */
export function linearFit(points: { x: number; y: number }[]): NrmFit | null {
  const n = points.length;
  if (n < 2) return null;
  const mx = points.reduce((s, p) => s + p.x, 0) / n;
  const my = points.reduce((s, p) => s + p.y, 0) / n;
  let sxx = 0,
    sxy = 0,
    syy = 0;
  for (const p of points) {
    sxx += (p.x - mx) ** 2;
    sxy += (p.x - mx) * (p.y - my);
    syy += (p.y - my) ** 2;
  }
  if (sxx === 0) return null;
  const slope = sxy / sxx;
  return { slope, intercept: my - slope * mx, r2: syy === 0 ? 1 : (sxy * sxy) / (sxx * syy) };
}
