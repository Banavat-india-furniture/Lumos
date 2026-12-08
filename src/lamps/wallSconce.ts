import { makeBaseBox, makeCylinder, type Shape3D } from "replicad";
import { applyFit, fit, fitHeight } from "../hardware/features";
import type { FitCtx } from "../hardware/library";
import { csHole } from "../shapes/joint";
import { shadeMesh } from "../shapes/shade";
import { hollowBody, shadeLoft } from "../shapes/solids";
import { bulbWarnings, boxScrews, makeSpider, shadeMaxR, shadeOf, shadeParams, spiderRingR, SPIDER_H, wallBoxParams } from "./common";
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
const upRot = (s: Shape3D) => s.rotate(-90, [0, 0, 0], [1, 0, 0]); // local +z → print +y (up)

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
    { group: "Arm", key: "riserH", label: "Riser height above arm", min: 10, max: 200, step: 1, default: 40, unit: "mm" },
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

    let s: Shape3D = makeBaseBox(p.plateW, p.plateH, t);
    s = s.fuse(makeCylinder(p.armD / 2, reach, [0, 0, 0.01]));
    const riserAt: Vec3 = [0, yb, reach];
    s = s.fuse(upRot(hollowBody(R, R, H, p.riserWall, p.holderPlate)).translate(riserAt));
    s = s.cut(upRot(makeCylinder(R - p.riserWall, H - p.holderPlate + 1, [0, 0, -1])).translate(riserAt)); // arm must not fill the riser
    s = s.cut(makeCylinder(boreR, reach, [0, 0, -1]));
    for (const [x, y] of boxScrews(p)) s = s.cut(csHole(x, y, p.boxScrewD, t, ctx));
    const m = fit(ctx, p.holderPlate), at: Vec3 = [0, yb + H - p.holderPlate, reach];
    s = applyFit(s, { add: m.add && upRot(m.add).translate(at), cut: m.cut && upRot(m.cut).translate(at), radius: m.radius });

    return [
      { name: "bracket", shape: s, pose: { at: [0, 0, p.plateH / 2], rot: POSE } },
      { name: "spider", shape: makeSpider(p, ctx), pose: { at: spiderAt(p, ctx) } },
    ];
  },
  meshParts: (p, ctx) => [{ name: "shade", mesh: shadeMesh(shadeOf(p)), pose: { at: spiderAt(p, ctx) } }],
  stepFor: (_name, p) => shadeLoft(shadeOf(p)),
  warn: bulbWarnings,
  size: (p, ctx) => {
    const r = spiderRingR(p, ctx);
    return { bracket: [p.plateW, p.plateH + p.riserH, p.plateT + p.armL + p.armD + fitHeight(ctx)], spider: [2 * r, 2 * r, SPIDER_H] };
  },
};
