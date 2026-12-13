import { makeBaseBox } from "replicad";
import { applyFit, fit, fitHeight, fitRadius } from "../hardware/features";
import type { LampType } from "./types";

// Small square plate with one mount: print it first to check a holder fits before printing a whole lamp.
export const fitTest: LampType = {
  id: "fit-test",
  label: "Fit-test coupon",
  params: [
    { key: "plate", label: "Plate thickness", min: 2, max: 10, step: 0.1, default: 4, unit: "mm" },
    { key: "margin", label: "Margin around mount", min: 3, max: 30, step: 1, default: 6, unit: "mm" },
  ],
  build: (p, ctx) => {
    const f = fit(ctx, p.plate);
    const side = 2 * (f.radius + p.margin);
    return [{ name: "coupon", shape: applyFit(makeBaseBox(side, side, p.plate), f) }];
  },
  assembly: (p) => ({ seat: [0, 0, p.plate], dir: [0, 0, 1], wire: [] }),
  size: (p, ctx) => {
    const side = 2 * (fitRadius(ctx) + p.margin);
    return { coupon: [side, side, p.plate + fitHeight(ctx)] };
  },
};
