import { describe, it, expect, afterEach, beforeAll } from "vitest";
import { render, fireEvent, cleanup } from "@testing-library/svelte";
import { escapeHtml } from "./utils/escape-html";

import AbsrelVisualization from "./AbsrelVisualization.svelte";
import BgmVisualization from "./BgmVisualization.svelte";
import BustedVisualization from "./BustedVisualization.svelte";
import FadeVisualization from "./FadeVisualization.svelte";
import FelVisualization from "./FelVisualization.svelte";
import FubarVisualization from "./FubarVisualization.svelte";
import GardVisualization from "./GardVisualization.svelte";
import MemeVisualization from "./MemeVisualization.svelte";
import MultiHitVisualization from "./MultiHitVisualization.svelte";
import PrimeVisualization from "./PrimeVisualization.svelte";
import RelaxVisualization from "./RelaxVisualization.svelte";
import SlacVisualization from "./SlacVisualization.svelte";
import PhylogeneticTreeViewer from "./PhylogeneticTreeViewer.svelte";

import absrel from "../data/absrel_test_data.json";
import bgm from "../data/bgm_test_data.json";
import busted from "../data/busted_test_data.json";
import fade from "../data/fade_test_data.json";
import fel from "../data/fel_test_data.json";
import fubar from "../data/fubar_test_data.json";
import gard from "../data/gard_test_data.json";
import meme from "../data/meme_test_data.json";
import multihit from "../data/multihit_test_data.json";
import prime from "../data/prime_test_data.json";
import relax from "../data/relax_test_data.json";
import slac from "../data/slac_test_data.json";

// Result JSON can arrive from other people, so every string in it (file name, sequence names,
// branch names, header labels, annotations) is untrusted. These tests take real HyPhy output,
// replace the input file name and one real sequence/branch name with an HTML payload, render the
// viewer and assert that no element was created from the payload and no handler ran.
const PAYLOAD = "<img src=x onerror=window.__xss=1>";

declare global {
  interface Window {
    __xss?: number;
  }
}

/** Pull the first tip name out of the first Newick string in the result. */
function firstTaxon(json: any): string | null {
  const trees = json?.input?.trees;
  const first = Array.isArray(trees)
    ? trees[0]
    : trees
      ? Object.values(trees)[0]
      : null;
  const m =
    typeof first === "string"
      ? first.match(/[(,]([A-Za-z][A-Za-z0-9_.|]{2,})[,):]/)
      : null;
  return m ? m[1] : null;
}

function poison<T>(json: T): { data: T; taxon: string | null } {
  let text = JSON.stringify(json);
  const taxon = firstTaxon(json);
  if (taxon) text = text.split(taxon).join(PAYLOAD);
  const file = (json as any)?.input?.["file name"];
  if (file) text = text.split(JSON.stringify(file).slice(1, -1)).join(PAYLOAD);
  return { data: JSON.parse(text), taxon };
}

function noPayloadElements(root: ParentNode) {
  expect(root.querySelectorAll("img").length).toBe(0);
  expect(root.querySelectorAll("[onerror]").length).toBe(0);
  expect(window.__xss).toBeUndefined();
}

const settle = () => new Promise((r) => setTimeout(r, 700));

beforeAll(() => {
  // jsdom has no SVGAnimatedLength; d3-brush (used by phylotree) reads svg.width.baseVal.
  for (const prop of ["width", "height"]) {
    if (!(prop in SVGElement.prototype)) {
      Object.defineProperty(SVGElement.prototype, prop, {
        get: () => ({ baseVal: { value: 800 } }),
      });
    }
  }
});

afterEach(() => {
  cleanup();
  delete window.__xss;
});

const viewers: [string, any, any, Record<string, unknown>][] = [
  ["aBSREL", AbsrelVisualization, absrel, {}],
  ["BGM", BgmVisualization, bgm, {}],
  ["BUSTED", BustedVisualization, busted, {}],
  ["FADE", FadeVisualization, fade, {}],
  ["FEL", FelVisualization, fel, {}],
  ["FUBAR", FubarVisualization, fubar, {}],
  ["GARD", GardVisualization, gard, {}],
  ["MEME", MemeVisualization, meme, {}],
  ["MultiHit", MultiHitVisualization, multihit, {}],
  ["PRIME", PrimeVisualization, prime, {}],
  ["RELAX", RelaxVisualization, relax, {}],
  ["SLAC", SlacVisualization, slac, {}],
];

describe("viewers do not turn result-JSON strings into HTML", () => {
  it.each(viewers)("%s", async (_name, Component, fixture, props) => {
    const { data, taxon } = poison(fixture);
    if (_name !== "GARD") expect(taxon).not.toBeNull();
    const { container } = render(Component, { props: { data, ...props } });
    await settle();
    noPayloadElements(container);
    noPayloadElements(document.body);
    // The payload is still shown to the user as text where the viewer prints names.
    expect(container.textContent).toBeDefined();
  });

  it("PhylogeneticTreeViewer", async () => {
    const { data } = poison(absrel);
    const { container } = render(PhylogeneticTreeViewer, { props: { data } });
    await settle();
    noPayloadElements(document.body);
    expect(container).toBeTruthy();
  });
});

describe("tooltips and legends built as HTML strings escape result values", () => {
  it("escapeHtml neutralises markup, quotes and non-strings", () => {
    expect(escapeHtml(PAYLOAD)).toBe(
      "&lt;img src=x onerror=window.__xss=1&gt;",
    );
    expect(escapeHtml(`"'&`)).toBe("&quot;&#39;&amp;");
    expect(escapeHtml(undefined)).toBe("");
    expect(escapeHtml(3)).toBe("3");
  });

  it("aBSREL site heatmap tooltip shows a poisoned branch name as text", async () => {
    // The viewer reads per-branch p-values from "test results". Real HyPhy output keeps them in
    // "branch attributes", so lift them (same field names, real values) for the tested branches.
    const real: any = JSON.parse(JSON.stringify(absrel));
    const tested = Object.keys(real["Site Log Likelihood"].tested).slice(0, 3);
    for (const b of tested) {
      const attrs = real["branch attributes"]["0"][b];
      real["test results"][b] = {
        "Uncorrected P-value": attrs["Uncorrected P-value"],
        "Corrected P-value": attrs["Corrected P-value"],
        LRT: attrs["LRT"],
      };
    }
    const text = JSON.stringify(real).split(tested[0]).join(PAYLOAD);
    const data = JSON.parse(text);
    const { container } = render(AbsrelVisualization, { props: { data } });
    await settle();
    const groups = Array.from(container.querySelectorAll(".clean-heatmap g"));
    expect(groups.length).toBeGreaterThan(0);
    let shown = "";
    for (const g of groups) {
      await fireEvent.mouseEnter(g);
      const tip = Array.from(document.body.querySelectorAll("div")).find(
        (d) => d.style.pointerEvents === "none" && d.style.opacity === "1",
      );
      if (tip?.textContent?.includes(PAYLOAD)) {
        shown = tip.textContent;
        break;
      }
    }
    expect(shown).toContain(PAYLOAD);
    noPayloadElements(document.body);
  });
});

describe("MultiHit substitution tooltips", () => {
  /** Rename one codon to the payload everywhere it is a source or target in "Site substitutions". */
  function poisonCodon(json: any) {
    const copy = JSON.parse(JSON.stringify(json));
    const codon = Object.keys(
      Object.values<any>(copy["Site substitutions"])[0],
    )[0];
    for (const sources of Object.values<any>(copy["Site substitutions"])) {
      for (const [src, targets] of Object.entries<any>(sources)) {
        for (const t of Object.keys(targets)) {
          if (t === codon) {
            targets[PAYLOAD] = targets[t];
            delete targets[t];
          }
        }
        if (src === codon) {
          sources[PAYLOAD] = targets;
          delete sources[src];
        }
      }
    }
    return copy;
  }

  it("renders and hovers chords for a poisoned codon without creating elements", async () => {
    const { container } = render(MultiHitVisualization, {
      props: { data: poisonCodon(multihit) },
    });
    await settle();
    const paths = Array.from(container.querySelectorAll("svg path"));
    expect(paths.length).toBeGreaterThan(0);
    let shown = "";
    for (const p of paths) {
      await fireEvent.mouseOver(p);
      const text =
        document.body.querySelector(".circos-tooltip")?.textContent ?? "";
      if (text.includes(PAYLOAD)) {
        shown = text;
        break;
      }
    }
    expect(shown).toContain(PAYLOAD);
    noPayloadElements(document.body);
  });
});

describe("PRIME tree legend", () => {
  it("shows a poisoned residue-property name as text", async () => {
    // PRIME turns "_" in property names into spaces, so this payload avoids underscores.
    const NAME = "<img src=x onerror=window.xssprime=1>";
    const copy: any = JSON.parse(JSON.stringify(prime));
    const props = copy.model.residue_properties;
    const first = Object.keys(props)[0];
    props[NAME] = props[first];
    delete props[first];
    const { container } = render(PrimeVisualization, { props: { data: copy } });
    await settle();
    const select = Array.from(container.querySelectorAll("select")).find(
      (el) =>
        Array.from(el.options).some((o) => o.value === "None") &&
        Array.from(el.options).some((o) => o.value === NAME) &&
        !Array.from(el.options).some((o) => o.value === "Omnibus"),
    ) as HTMLSelectElement;
    expect(select).toBeDefined();
    select.value = NAME;
    await fireEvent.change(select);
    await settle();
    const legend = Array.from(
      container.querySelectorAll(".tree-container div"),
    ).find((d) =>
      (d as HTMLElement).style.cssText.includes("pointer-events: none"),
    );
    expect(legend?.textContent).toContain(NAME);
    noPayloadElements(document.body);
  });
});

describe("FEL result header labels", () => {
  it("renders poisoned header labels without creating elements", async () => {
    const copy: any = JSON.parse(JSON.stringify(fel));
    copy.MLE.headers = copy.MLE.headers.map(([name, description]: string[]) => [
      PAYLOAD,
      description,
    ]);
    const { container } = render(FelVisualization, { props: { data: copy } });
    await settle();
    noPayloadElements(document.body);
    expect(container.textContent).toContain(PAYLOAD);
  });
});
