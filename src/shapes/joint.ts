import { makeCylinder, type Shape3D } from "replicad";
import type { FitCtx } from "../hardware/library";
import { revolveRZ } from "./solids";

export const JOINT_L = 12; // how far one printed piece slides into the next

/** Slip-fit clearance on radius: half the hole compensation plus 0.1 mm. */
export const clearance = (ctx: FitCtx) => ctx.printer.holeComp / 2 + 0.1;
export const sleeveWall = (ctx: FitCtx) => Math.max(1.6, 2 * ctx.printer.minWall);

/** Tube standing on z = top that slides into the next piece's bore of radius boreR (cable passes through it). */
export function sleeve(boreR: number, top: number, ctx: FitCtx, len = JOINT_L): Shape3D {
  const ro = boreR - clearance(ctx);
  return makeCylinder(ro, len, [0, 0, top]).cut(makeCylinder(ro - sleeveWall(ctx), len + 2, [0, 0, top - 1]));
}

/** Screw hole along Z through a plate z ∈ [0, t], countersunk on the z = t face for a flat-head screw. */
export function csHole(x: number, y: number, d: number, t: number, ctx: FitCtx): Shape3D {
  const c = ctx.printer.holeComp, r = (d + c) / 2;
  const depth = Math.min(d / 2, t - 0.6); // 90° countersink to a head Ø of about 2·d
  return makeCylinder(r, t + 2, [x, y, -1]).fuse(revolveRZ([[0, t - depth], [r, t - depth], [r + depth, t + 0.01], [r + depth, t + 1], [0, t + 1]]).translate([x, y, 0]));
}
