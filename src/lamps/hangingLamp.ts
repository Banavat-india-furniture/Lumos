import { makeCylinder, type Shape3D } from "replicad";
import { applyFit, fit } from "../hardware/features";
import { shadeMesh } from "../shapes/shade";
import { revolveRZ, shadeLoft } from "../shapes/solids";
import { bulbWarnings, makeSpider, shadeOf, shadeParams, spiderRingR, SPIDER_H } from "./common";
import type { LampType } from "./types";

// Pendant: canopy on the ceiling, cable drop, shade hanging from the holder by its spider (spider end up).
export const hangingLamp: LampType = {
  id: "hanging-lamp",
  label: "Hanging lamp",
  params: [
    { group: "Canopy", key: "canopyD", label: "Ceiling-side Ø", min: 60, max: 220, step: 1, default: 110, unit: "mm" },
    { group: "Canopy", key: "canopyH", label: "Height", min: 15, max: 80, step: 1, default: 35, unit: "mm" },
    { group: "Canopy", key: "canopyWall", label: "Wall", min: 1.6, max: 6, step: 0.1, default: 2.4, unit: "mm" },
    { group: "Canopy", key: "canopyPlate", label: "Ceiling plate", min: 3, max: 10, step: 0.1, default: 4, unit: "mm" },
    { group: "Canopy", key: "screwSpacing", label: "Bracket screw spacing (nominal, measure yours)", min: 20, max: 160, step: 0.5, default: 50, unit: "mm" },
    { group: "Canopy", key: "screwD", label: "Bracket screw Ø", min: 2.5, max: 6, step: 0.1, default: 4, unit: "mm" },
    { group: "Canopy", key: "drop", label: "Cable drop (preview only)", min: 50, max: 2000, step: 10, default: 500, unit: "mm" },
    ...shadeParams,
  ],
  build: (p, ctx) => {
    const R = p.canopyD / 2, R2 = R * 0.9, c = ctx.printer.holeComp;
    // Printed ceiling plate down: plate at z ∈ [0, canopyPlate], open rim at z = canopyH.
    let canopy: Shape3D = revolveRZ([[0, 0], [R, 0], [R2, p.canopyH], [R2 - p.canopyWall, p.canopyH], [R - p.canopyWall, p.canopyPlate], [0, p.canopyPlate]]);
    const d = ctx.holder.dims;
    // Cable passes through a threaded nipple / cord grip when the holder uses one, else a plain hole.
    canopy = d.nippleOD > 0 ? applyFit(canopy, fit({ ...ctx, mount: "nipple" }, p.canopyPlate)) : canopy.cut(makeCylinder((d.cable + c) / 2, p.canopyPlate + 2, [0, 0, -1]));
    for (const x of [-p.screwSpacing / 2, p.screwSpacing / 2]) {
      if (Math.abs(x) + p.screwD > R - p.canopyWall - 1) throw new Error(`Bracket screws need a canopy Ø of at least ${Math.ceil(2 * (Math.abs(x) + p.screwD + p.canopyWall + 1))} mm`);
      canopy = canopy.cut(makeCylinder((p.screwD + c) / 2, p.canopyPlate + 2, [x, 0, -1]));
    }
    const top = p.shadeH + p.drop + p.canopyH;
    return [
      { name: "canopy", shape: canopy, pose: { at: [0, 0, top], flip: true } },
      { name: "spider", shape: makeSpider(p, ctx), pose: { at: [0, 0, p.shadeH], flip: true } },
    ];
  },
  meshParts: (p) => [{ name: "shade", mesh: shadeMesh(shadeOf(p)), pose: { at: [0, 0, p.shadeH], flip: true } }],
  stepFor: (_name, p) => shadeLoft(shadeOf(p)),
  warn: bulbWarnings,
  size: (p, ctx) => {
    const r = spiderRingR(p, ctx);
    return { canopy: [p.canopyD, p.canopyD, p.canopyH], spider: [2 * r, 2 * r, SPIDER_H] };
  },
};
