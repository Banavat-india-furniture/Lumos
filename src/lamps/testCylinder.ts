import { makeCylinder } from "replicad";
import type { LampType } from "./types";

// Phase-1 placeholder: open-top cylindrical shade with a floor and a centre cord/neck hole.
export const testCylinder: LampType = {
  id: "test-cylinder",
  label: "Test cylinder",
  params: [
    { key: "diameter", label: "Outer diameter", min: 40, max: 300, step: 1, default: 120, unit: "mm" },
    { key: "height", label: "Height", min: 20, max: 400, step: 1, default: 160, unit: "mm" },
    { key: "wall", label: "Wall thickness", min: 0.8, max: 10, step: 0.1, default: 2, unit: "mm" },
    { key: "floor", label: "Floor thickness", min: 1, max: 10, step: 0.1, default: 3, unit: "mm" },
    { key: "hole", label: "Centre hole Ø", min: 0, max: 60, step: 0.1, default: 10.2, unit: "mm" },
  ],
  build: (p) => {
    const r = p.diameter / 2;
    const wall = Math.min(p.wall, r - 1);
    let body = makeCylinder(r, p.height).cut(makeCylinder(r - wall, p.height, [0, 0, p.floor]));
    if (p.hole > 0) body = body.cut(makeCylinder(Math.min(p.hole, p.diameter - 2 * wall - 2) / 2, p.floor + 2, [0, 0, -1]));
    return [{ name: "shade", shape: body }];
  },
};
