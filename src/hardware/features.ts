import { drawPolysides, makeCylinder, makeBaseBox, type Shape3D } from "replicad";
import type { FitCtx } from "./library";
import { revolveRZ } from "../shapes/solids";
import { SLOPE } from "../shapes/joint";

export type Fit = { add?: Shape3D; cut?: Shape3D; radius: number };

const PILOT = 2.5; // M3 self-tapping pilot
export const BOSS_R = 3.5;

// Through hole on the Z axis, longer than the plate so the boolean is clean.
const hole = (d: number, t: number) => makeCylinder(d / 2, t + 2, [0, 0, -1]);
const union = (a: Shape3D | undefined, b: Shape3D) => (a ? a.fuse(b) : b);

const wallOf = (ctx: FitCtx) => Math.max(2, ctx.printer.minWall * 2);

/** Footprint radius of a mount, without building geometry (used for sizing and instant preview). */
export function fitRadius({ holder: { dims: d }, mount, printer }: FitCtx): number {
  const c = printer.holeComp;
  if (mount === "shade-ring") return (d.skirt + c) / 2;
  if (mount === "nipple") return (d.nutAF + c) / Math.sqrt(3);
  if (mount === "snap-cup") return (d.body - printer.interference) / 2 + wallOf({ printer } as FitCtx);
  return Math.max(d.boltCircle / 2 + BOSS_R, ((d.seat || d.cable) + c) / 2);
}

/** Radius of the hole a mount cuts through its plate (the nut pocket, for a nipple): a body's ceiling cone ends here. */
export function fitHoleR({ holder: { dims: d }, mount, printer }: FitCtx): number {
  const c = printer.holeComp;
  if (mount === "shade-ring") return (d.skirt + c) / 2;
  if (mount === "nipple") return (d.nutAF + c) / Math.sqrt(3);
  if (mount === "snap-cup") return (d.cable + c) / 2;
  return ((d.seat || d.cable) + c) / 2;
}

/** How far a mount stands above its plate (snap cup / bosses). */
export const fitHeight = ({ holder, mount }: FitCtx) => (mount === "snap-cup" ? holder.dims.length / 2 : mount === "bosses" ? 6 : 0);

/** Mount geometry in a local frame: axis +Z, plate occupies z ∈ [0, t], holder sits on top (z = t). */
export function fit(ctx: FitCtx, t: number): Fit {
  const { holder, mount, printer } = ctx;
  const d = holder.dims;
  const c = printer.holeComp;
  const wall = wallOf(ctx);
  const radius = fitRadius(ctx);
  if (!holder.mounts.includes(mount)) throw new Error(`${holder.label} cannot use ${mount}`);

  if (mount === "shade-ring") return { cut: hole(d.skirt + c, t), radius };

  if (mount === "nipple") {
    const R = (d.nutAF + c) / Math.sqrt(3); // hex circumradius from across-flats
    const pocket = drawPolysides(R, 6).sketchOnPlane("XY", -1).extrude(Math.min(d.nutT, t - 1) + 1) as Shape3D;
    return { cut: hole(d.nippleOD + c, t).fuse(pocket), radius };
  }

  if (mount === "snap-cup") {
    const ri = (d.body - printer.interference) / 2;
    const h = fitHeight(ctx);
    let cup: Shape3D = makeCylinder(ri + wall, h, [0, 0, t]).cut(makeCylinder(ri, h + 1, [0, 0, t]));
    // 4 slots in the upper 2/3 make flex fingers
    for (const a of [0, 90]) cup = cup.cut(makeBaseBox(2 * (ri + wall + 1), 2, h).rotate(a, [0, 0, 0], [0, 0, 1]).translate([0, 0, t + h / 3 + 0.01]));
    return { add: cup, cut: hole(d.cable + c, t), radius };
  }

  // screw bosses (+ optional lamp seat bore)
  let add: Shape3D | undefined;
  let cut: Shape3D = hole((d.seat || d.cable) + c, t);
  const r = d.boltCircle / 2;
  for (let i = 0; i < d.bossCount; i++) {
    const a = (2 * Math.PI * i) / d.bossCount;
    const [x, y] = [r * Math.cos(a), r * Math.sin(a)];
    add = union(add, makeCylinder(BOSS_R, fitHeight(ctx), [x, y, t]));
    const pr = (PILOT + c) / 2, zt = 6 + t;
    // drill-point tip (a 0.3 mm flat keeps the mesh closed; a point on the axis does not)
    cut = cut.fuse(revolveRZ([[0, 1], [pr, 1], [pr, zt - (pr - 0.3) / SLOPE], [0.3, zt], [0, zt]]).translate([x, y, 0]));
  }
  return { add, cut, radius };
}

/** Fuse/cut a fit into a body at a position (fit's local origin → `at`). */
export function applyFit(body: Shape3D, f: Fit, at: [number, number, number] = [0, 0, 0]): Shape3D {
  if (f.add) body = body.fuse(f.add.clone().translate(at));
  if (f.cut) body = body.cut(f.cut.clone().translate(at));
  return body;
}
