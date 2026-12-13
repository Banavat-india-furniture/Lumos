import { makeBaseBox, makeCylinder, type Shape3D } from "replicad";
import { applyFit, fit, fitHeight, fitHoleR, fitRadius } from "../hardware/features";
import type { FitCtx } from "../hardware/library";
import { clearance, csHole, SLOPE, teardrop } from "../shapes/joint";
import { hollowBody } from "../shapes/solids";
import { BOX_SLACK, bulbWarnings, boxScrews, mountParts, mountSize, shadeMaxR, shadeParts, shadeParams, shadeStep, wallBoxParams } from "./common";
import type { LampType, Params, Vec3 } from "./types";

// Built in print orientation: wall plate flat on the bed (z = away from the wall), +y = up once hung.
// Arm runs out from the plate; a riser at its end turns up and carries the holder. Wire runs inside both.
const POSE: Vec3 = [90, 0, 0]; // print → wall: +z goes out from the wall (world −y), +y goes up
const riserR = (p: Params, fitR: number) => Math.max(fitR + p.riserWall + 1, p.armD / 2 + 2);
const riserBottom = (p: Params) => -(p.armD / 2 + 3);
/** World position of the holder plate top (z up, y out from the wall at −y). */
const holderTop = (p: Params): Vec3 => [0, -(p.plateT + p.armL), p.plateH / 2 + p.riserH];
const spiderAt = (p: Params, ctx: FitCtx): Vec3 => {
  const [x, y, z] = holderTop(p);
  return [x, y, z + ctx.holder.dims.length * 0.6];
};

export const wallSconce: LampType = {
  id: "wall-sconce",
  label: "Wall sconce",
  params: [
    { group: "Wall plate", key: "plateW", label: "Width", min: 50, max: 250, step: 1, default: 90, unit: "mm" },
    { group: "Wall plate", key: "plateH", label: "Height", min: 50, max: 300, step: 1, default: 120, unit: "mm" },
    { group: "Wall plate", key: "plateT", label: "Thickness", min: 3, max: 12, step: 0.1, default: 5, unit: "mm" },
    ...wallBoxParams,
    { group: "Arm", key: "armD", label: "Ø", min: 16, max: 50, step: 0.5, default: 22, unit: "mm" },
    { group: "Arm", key: "armL", label: "Reach from plate", min: 30, max: 350, step: 1, default: 110, unit: "mm" },
    { group: "Arm", key: "riserH", label: "Riser height above arm", min: 10, max: 200, step: 1, default: 50, unit: "mm" },
    { group: "Arm", key: "riserWall", label: "Riser wall", min: 1.6, max: 6, step: 0.1, default: 2.4, unit: "mm" },
    { group: "Arm", key: "holderPlate", label: "Holder plate", min: 3, max: 10, step: 0.1, default: 4, unit: "mm" },
    ...shadeParams,
  ],
  build: (p, ctx) => {
    const c = ctx.printer.holeComp, t = p.plateT;
    const boreR = (ctx.holder.dims.cable + c) / 2 + 0.5;
    if (p.armD / 2 - boreR < 1.6) throw new Error(`Arm Ø must be at least ${Math.ceil(2 * (boreR + 1.6))} mm for the cable`);
    const reach = t + p.armL, need = shadeMaxR(p) + 5;
    if (reach < need) throw new Error(`Arm is too short for the shade: reach at least ${Math.ceil(need - t)} mm`);
    for (const [x, y] of boxScrews(p)) {
      if (Math.abs(x) + p.boxScrewD + 3 > p.plateW / 2 || Math.abs(y) + p.boxScrewD + 3 > p.plateH / 2) throw new Error(`Wall plate is too small for the junction-box screws`);
      if (Math.hypot(x, y) < p.armD / 2 + p.boxScrewD + 1) throw new Error(`Arm Ø is too big for the screw spacing`);
    }
    const f = fit(ctx, p.holderPlate), R = riserR(p, f.radius), yb = riserBottom(p), H = p.riserH - yb;

    // Bracket: wall plate flat on the bed, the arm standing straight up to the riser's axis (its end slides into the riser).
    let s: Shape3D = makeBaseBox(p.plateW, p.plateH, t);
    s = s.fuse(makeCylinder(p.armD / 2, reach, [0, 0, 0.01]));
    s = s.cut(makeCylinder(boreR, reach + 2, [0, 0, -1]));
    for (const [x, y] of boxScrews(p)) s = s.cut(csHole(x, y, p.boxScrewD, t, ctx));

    // Riser: printed upright like a little base (open bottom, cone under the holder plate); the arm enters through a teardrop socket.
    const ri = R - p.riserWall, zArm = -yb, rh = p.armD / 2 + clearance(ctx);
    const ceilAtWall = H - p.holderPlate - (ri - Math.min(fitHoleR(ctx), ri)) / SLOPE; // lowest point of the ceiling cone
    if (zArm + rh + 1 > ceilAtWall) throw new Error(`Riser is too short for the arm: riser height at least ${Math.ceil(p.riserH + zArm + rh + 1 - ceilAtWall)} mm`);
    let riser = applyFit(hollowBody(R, R, H, p.riserWall, p.holderPlate, fitHoleR(ctx)), f, [0, 0, H - p.holderPlate]);
    riser = riser.cut(teardrop(rh, R - ri + 2).rotate(90, [0, 0, 0], [0, 0, 1]).translate([0, ri - 1, zArm])); // socket in the wall that faces the wall plate (+y)

    return [
      { name: "bracket", shape: s, pose: { at: [0, 0, p.plateH / 2], rot: POSE } },
      { name: "riser", shape: riser, pose: { at: [0, -reach, p.plateH / 2 + yb] } },
      ...mountParts(p, ctx, spiderAt(p, ctx), false),
    ];
  },
  meshParts: (p, ctx) => shadeParts(p, ctx, spiderAt(p, ctx), false),
  stepFor: shadeStep,
  warn: bulbWarnings,
  assembly: (p) => {
    const seat = holderTop(p), z = p.plateH / 2;
    return { seat, dir: [0, 0, 1], wire: [seat, [0, seat[1], z], [0, 5, z]], lead: BOX_SLACK };
  },
  size: (p, ctx) => {
    const d = 2 * riserR(p, fitRadius(ctx));
    return { bracket: [p.plateW, p.plateH, p.plateT + p.armL], riser: [d, d, p.riserH - riserBottom(p) + fitHeight(ctx)], ...mountSize(p, ctx) };
  },
};
