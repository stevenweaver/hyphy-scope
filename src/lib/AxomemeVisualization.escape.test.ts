import { describe, it, expect, vi, afterEach } from "vitest";
import { render, cleanup } from "@testing-library/svelte";

// A failure while drawing a plot is reported inside the viewer. The message can quote values from
// the result (here the reference sequence name), so it has to be shown as text.
const PAYLOAD = "<img src=x onerror=window.__xss=1>";

vi.mock("./utils/axomeme-plots.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./utils/axomeme-plots.js")>()),
  createAxomemePlot: () => {
    throw new Error(`cannot plot reference ${PAYLOAD}`);
  },
}));

import AxomemeVisualization from "./AxomemeVisualization.svelte";

const sites = Array.from({ length: 5 }, (_, i) => ({
  site: i + 1,
  refCodon: "ATG",
  refAa: "M",
  isVariable: true,
  lrt: (i + 1) / 10,
  logLrt: Math.log1p((i + 1) / 10),
  alphaDs: 0.4,
  betaPosDn: 1.1,
  pPos: 0.9,
  zScore: 0.5,
  percentile: i + 1,
  call: "Neutral",
}));

afterEach(cleanup);

describe("AxomemeVisualization plot error message", () => {
  it("shows a message that quotes the result as text, not markup", () => {
    const { container } = render(AxomemeVisualization, {
      props: {
        data: {
          modelVersion: "2.0",
          sites,
          summary: { callMode: "percentile", referenceSequence: PAYLOAD },
        },
        onlyCalled: false,
      },
    });
    const error = container.querySelector(".axomeme-error");
    expect(error).not.toBeNull();
    expect(error!.textContent).toContain(PAYLOAD);
    expect(container.querySelectorAll("img").length).toBe(0);
    expect(window.__xss).toBeUndefined();
  });
});

declare global {
  interface Window {
    __xss?: number;
  }
}
