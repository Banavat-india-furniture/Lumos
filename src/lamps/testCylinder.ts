import { makeCylinder } from "replicad";
import { applyFit, fit } from "../hardware/features";
import type { LampType } from "./types";

// Phase-1 placeholder: open-top cylindrical shade whose floor takes the chosen holder mount.
export const testCylinder: LampType = {
  id: "test-cylinder",
  label: "Test cylinder",
  params: [
    { key: "diameter", label: "Outer diameter", min: 60, max: 300, step: 1, default: 120, unit: "mm" },
    { key: "height", label: "Height", min: 20, max: 400, step: 1, default: 160, unit: "mm" },
    { key: "wall", label: "Wall thickness", min: 0.8, max: 10, step: 0.1, default: 2, unit: "mm" },
    { key: "floor", label: "Floor thickness", min: 2, max: 10, step: 0.1, default: 4, unit: "mm" },
  ],
  build: (p, ctx) => {
    const r = p.diameter / 2;
    const wall = Math.min(p.wall, r - 1);
    const f = fit(ctx, p.floor);
    if (f.radius > r - wall - 1)
      throw new Error(`${ctx.holder.label} mount needs an outer diameter of at least ${Math.ceil(2 * (f.radius + wall + 1))} mm`);
    const shell = makeCylinder(r, p.height).cut(makeCylinder(r - wall, p.height, [0, 0, p.floor]));
    return [{ name: "shade", shape: applyFit(shell, f) }];
  },
  assembly: (p) => ({ seat: [0, 0, p.floor], dir: [0, 0, 1], wire: [] }),
  size: (p) => ({ shade: [p.diameter, p.diameter, p.height] }),
};
