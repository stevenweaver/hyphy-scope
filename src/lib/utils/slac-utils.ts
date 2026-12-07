// Helpers for reading SLAC by-site output. Columns are located by header name
// (MLE.headers) so a change in column order cannot swap the two directional
// p-values; the positions below are only a fallback for files without headers.

export interface SlacSite {
  site: number;
  partition: number;
  dS: number;
  dN: number;
  dNdS: number;
  normalizedDiff: number;
  pPositive: number; // P[dN/dS > 1]
  pNegative: number; // P[dN/dS < 1]
}

export type SlacSelection = 'positive' | 'negative' | 'none';

const FALLBACK_COLUMNS: Record<string, number> = {
  dS: 5,
  dN: 6,
  'dN-dS': 7,
  'P[dN/dS>1]': 8,
  'P[dN/dS<1]': 9
};

const squash = (s: unknown) => String(s).replace(/\s+/g, '');

function columnIndex(headers: any[] | undefined, name: string): number {
  if (Array.isArray(headers)) {
    const idx = headers.findIndex((h) => squash(Array.isArray(h) ? h[0] : h) === name);
    if (idx >= 0) return idx;
  }
  return FALLBACK_COLUMNS[name];
}

// Same default as hyphy-vision: resolved ambiguities, falling back to averaged.
function bySiteRows(partition: any): any[][] {
  const bySite = partition?.['by-site'];
  if (Array.isArray(bySite)) return bySite;
  return bySite?.RESOLVED || bySite?.AVERAGED || [];
}

export function parseSlacSites(data: any): SlacSite[] {
  const mle = data?.MLE;
  const content = mle?.content;
  if (!content || typeof content !== 'object') return [];

  const col = {
    dS: columnIndex(mle.headers, 'dS'),
    dN: columnIndex(mle.headers, 'dN'),
    diff: columnIndex(mle.headers, 'dN-dS'),
    pPos: columnIndex(mle.headers, 'P[dN/dS>1]'),
    pNeg: columnIndex(mle.headers, 'P[dN/dS<1]')
  };

  const sites: SlacSite[] = [];
  Object.keys(content)
    .sort((a, b) => Number(a) - Number(b))
    .forEach((key) => {
      for (const row of bySiteRows(content[key])) {
        const dS = row[col.dS] ?? 0;
        const dN = row[col.dN] ?? 0;
        sites.push({
          site: sites.length + 1,
          partition: Number(key) + 1,
          dS,
          dN,
          dNdS: dS > 0 ? dN / dS : 0,
          normalizedDiff: row[col.diff] ?? dN - dS,
          pPositive: row[col.pPos] ?? 1,
          pNegative: row[col.pNeg] ?? 1
        });
      }
    });
  return sites;
}

// Positive selection uses P[dN/dS > 1], negative selection P[dN/dS < 1]. When a
// large threshold makes both tests pass, the smaller p-value decides.
export function classifySite(site: SlacSite, threshold: number): SlacSelection {
  const pos = site.pPositive <= threshold;
  const neg = site.pNegative <= threshold;
  if (pos && neg) return site.pPositive <= site.pNegative ? 'positive' : 'negative';
  if (pos) return 'positive';
  if (neg) return 'negative';
  return 'none';
}

export function countSelection(sites: SlacSite[], threshold: number) {
  let positive = 0;
  let negative = 0;
  for (const s of sites) {
    const c = classifySite(s, threshold);
    if (c === 'positive') positive++;
    else if (c === 'negative') negative++;
  }
  return { positive, negative };
}
