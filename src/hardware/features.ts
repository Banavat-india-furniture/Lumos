import { drawPolysides, makeCylinder, makeBaseBox, type Shape3D } from "replicad";
import type { FitCtx } from "./library";

export type Fit = { add?: Shape3D; cut?: Shape3D; radius: number };

const PILOT = 2.5; // M3 self-tapping pilot
const BOSS_R = 3.5;

// Through hole on the Z axis, longer than the plate so the boolean is clean.
const hole = (d: number, t: number) => makeCylinder(d / 2, t + 2, [0, 0, -1]);
const union = (a: Shape3D | undefined, b: Shape3D) => (a ? a.fuse(b) : b);

/** Mount geometry in a local frame: axis +Z, plate occupies z ∈ [0, t], holder sits on top (z = t). */
export function fit({ holder, mount, printer }: FitCtx, t: number): Fit {
  const d = holder.dims;
  const c = printer.holeComp;
  const wall = Math.max(2, printer.minWall * 2);
  if (!holder.mounts.includes(mount)) throw new Error(`${holder.label} cannot use ${mount}`);

  if (mount === "shade-ring") return { cut: hole(d.skirt + c, t), radius: (d.skirt + c) / 2 };

  if (mount === "nipple") {
    const R = (d.nutAF + c) / Math.sqrt(3); // hex circumradius from across-flats
    const pocket = drawPolysides(R, 6).sketchOnPlane("XY", -1).extrude(Math.min(d.nutT, t - 1) + 1) as Shape3D;
    return { cut: hole(d.nippleOD + c, t).fuse(pocket), radius: R };
  }

  if (mount === "snap-cup") {
    const ri = (d.body - printer.interference) / 2;
    const h = d.length / 2;
    let cup: Shape3D = makeCylinder(ri + wall, h, [0, 0, t]).cut(makeCylinder(ri, h + 1, [0, 0, t]));
    // 4 slots in the upper 2/3 make flex fingers
    for (const a of [0, 90]) cup = cup.cut(makeBaseBox(2 * (ri + wall + 1), 2, h).rotate(a, [0, 0, 0], [0, 0, 1]).translate([0, 0, t + h / 3 + 0.01]));
    return { add: cup, cut: hole(d.cable + c, t), radius: ri + wall };
  }

  // screw bosses (+ optional lamp seat bore)
  let add: Shape3D | undefined;
  let cut: Shape3D = hole((d.seat || d.cable) + c, t);
  const r = d.boltCircle / 2;
  for (let i = 0; i < d.bossCount; i++) {
    const a = (2 * Math.PI * i) / d.bossCount;
    const [x, y] = [r * Math.cos(a), r * Math.sin(a)];
    add = union(add, makeCylinder(BOSS_R, 6, [x, y, t]));
    cut = cut.fuse(makeCylinder((PILOT + c) / 2, 6 + t, [x, y, 1]));
  }
  return { add, cut, radius: Math.max(r + BOSS_R, ((d.seat || d.cable) + c) / 2) };
}

/** Fuse/cut a fit into a body at a position (fit's local origin → `at`). */
export function applyFit(body: Shape3D, f: Fit, at: [number, number, number] = [0, 0, 0]): Shape3D {
  if (f.add) body = body.fuse(f.add.clone().translate(at));
  if (f.cut) body = body.cut(f.cut.clone().translate(at));
  return body;
}
