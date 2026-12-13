import { draw, makeCylinder, type Shape3D } from "replicad";
import type { FitCtx } from "../hardware/library";
import { revolveRZ } from "./solids";
import { SLOPE } from "./print";

export const JOINT_L = 12; // how far one printed piece slides into the next

/** Slip-fit clearance on radius: half the hole compensation plus 0.1 mm. */
export const clearance = (ctx: FitCtx) => ctx.printer.holeComp / 2 + 0.1;
export const sleeveWall = (ctx: FitCtx) => Math.max(1.6, 2 * ctx.printer.minWall);

export { SLOPE } from "./print";

/**
 * Tube standing on z = top that slides into the next piece's bore of radius boreR (cable passes through it).
 * A cone ring under it reaches out into the bore's wall, so on a hollow piece the sleeve sits on a printable
 * 45° shelf (not on thin air); on a solid plate the ring just merges into the plate.
 */
export function sleeve(boreR: number, top: number, ctx: FitCtx, len = JOINT_L): Shape3D {
  const ro = boreR - clearance(ctx), ri = ro - sleeveWall(ctx), rw = boreR + 0.5;
  const tube = makeCylinder(ro, len, [0, 0, top]).cut(makeCylinder(ri, len + 2, [0, 0, top - 1]));
  return tube.fuse(revolveRZ([[ri, top], [rw, top - (rw - ri) / SLOPE], [rw, top]]));
}

/**
 * Horizontal hole along +x from `at`, round below and pointed above (roof 40° from vertical), so it prints without support.
 * Turn it with `.rotate(a, [0, 0, 0], [0, 0, 1])` for other directions before translating.
 */
export function teardrop(r: number, len: number): Shape3D {
  const b = (40 * Math.PI) / 180, c = Math.cos(b), s = Math.sin(b);
  const roof = draw([-r * c, r * s]).lineTo([r * c, r * s]).lineTo([0, r / s]).close().sketchOnPlane("YZ").extrude(len) as Shape3D;
  return makeCylinder(r, len, [0, 0, 0], [1, 0, 0]).fuse(roof);
}

/** Screw hole along Z through a plate z ∈ [0, t], countersunk on the z = t face for a flat-head screw. */
export function csHole(x: number, y: number, d: number, t: number, ctx: FitCtx): Shape3D {
  const c = ctx.printer.holeComp, r = (d + c) / 2;
  const depth = Math.min(d / 2, t - 0.6); // 90° countersink to a head Ø of about 2·d
  return makeCylinder(r, t + 2, [x, y, -1]).fuse(revolveRZ([[0, t - depth], [r, t - depth], [r + depth, t + 0.01], [r + depth, t + 1], [0, t + 1]]).translate([x, y, 0]));
}
