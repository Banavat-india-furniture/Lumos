import { buildDesign, DEFAULT_DESIGN } from "../designer/design";
import { floorWire, PLUG_LEAD } from "./common";
import type { LampType, Vec3 } from "./types";

/** A point in a step's frame placed like the step: turned about X, then Y, then Z (degrees), then moved to x/y/z. */
function place(q: Vec3, v: Record<string, number>): Vec3 {
  let [x, y, z] = q;
  const [a, b, c] = [v.rx, v.ry, v.rz].map((d) => ((d || 0) * Math.PI) / 180);
  [y, z] = [y * Math.cos(a) - z * Math.sin(a), y * Math.sin(a) + z * Math.cos(a)];
  [x, z] = [x * Math.cos(b) + z * Math.sin(b), -x * Math.sin(b) + z * Math.cos(b)];
  [x, y] = [x * Math.cos(c) - y * Math.sin(c), x * Math.sin(c) + y * Math.cos(c)];
  return [x + (v.x || 0), y + (v.y || 0), z + (v.z || 0)];
}

// Free-form modelling: the steps live in App state, not in numeric params.
export const designer: LampType = {
  id: "designer",
  label: "Light Designer",
  params: [],
  build: (_p, ctx, design) => buildDesign(design ?? DEFAULT_DESIGN, ctx),
  // The first holder mount: the holder stands on its plate; the cable runs down to the floor and out.
  assembly: (_p, _ctx, design) => {
    const f = (design ?? DEFAULT_DESIGN).find((s) => s.kind === "holder");
    if (!f) return undefined;
    const seat = place([0, 0, f.v.t], f.v), up = place([0, 0, 1], { ...f.v, x: 0, y: 0, z: 0 });
    return { seat, dir: up, wire: seat[2] > 3 ? floorWire(seat, 100) : [], lead: PLUG_LEAD };
  },
};
