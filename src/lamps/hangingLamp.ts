import { makeCylinder, type Shape3D } from "replicad";
import { fit } from "../hardware/features";
import { revolveRZ } from "../shapes/solids";
import { BOX_SLACK, bulbWarnings, mountParts, mountSize, shadeParts, shadeParams, shadeStep } from "./common";
import type { LampType, Params, Vec3 } from "./types";
import type { FitCtx } from "../hardware/library";

/** Holder's cable end: the shade's mount anchor is 0.6 × the holder length below it. */
const holderTopZ = (p: Params, ctx: FitCtx) => p.shadeH + 0.6 * ctx.holder.dims.length;
/** The preview keeps the canopy just above the holder so both stay in view; `drop` is the cable length to cut. */
const canopyTop = (p: Params, ctx: FitCtx) => holderTopZ(p, ctx) + Math.min(p.drop, 40) + p.canopyH;

// Pendant: canopy on the ceiling, cable drop, shade hanging from the holder by its spider (spider end up).
export const hangingLamp: LampType = {
  id: "hanging-lamp",
  label: "Hanging lamp",
  params: [
    { group: "Canopy", key: "canopyD", label: "Ceiling-side Ø", min: 60, max: 220, step: 1, default: 110, unit: "mm" },
    { group: "Canopy", key: "canopyH", label: "Height", min: 15, max: 80, step: 1, default: 35, unit: "mm" },
    { group: "Canopy", key: "canopyWall", label: "Wall", min: 1.6, max: 6, step: 0.1, default: 2.4, unit: "mm" },
    { group: "Canopy", key: "canopyPlate", label: "Ceiling plate", min: 3, max: 10, step: 0.1, default: 4, unit: "mm" },
    { group: "Canopy", key: "screwSpacing", label: "Bracket screw spacing", min: 20, max: 160, step: 0.5, default: 50, unit: "mm" },
    { group: "Canopy", key: "screwD", label: "Bracket screw Ø", min: 2.5, max: 6, step: 0.1, default: 4, unit: "mm" },
    { group: "Canopy", key: "drop", label: "Cable drop", min: 50, max: 2000, step: 10, default: 500, unit: "mm" },
    ...shadeParams,
  ],
  build: (p, ctx) => {
    const R = p.canopyD / 2, R2 = R * 0.9, c = ctx.printer.holeComp;
    // Printed ceiling plate down: plate at z ∈ [0, canopyPlate], open rim at z = canopyH.
    let canopy: Shape3D = revolveRZ([[0, 0], [R, 0], [R2, p.canopyH], [R2 - p.canopyWall, p.canopyH], [R - p.canopyWall, p.canopyPlate], [0, p.canopyPlate]]);
    const d = ctx.holder.dims;
    // Cable passes through a threaded nipple / cord grip when the holder uses one, else a plain hole.
    // The nut pocket faces into the canopy (turned over): it opens upward as printed, and the nut is reached from inside.
    const nip = d.nippleOD > 0 ? fit({ ...ctx, mount: "nipple" }, p.canopyPlate).cut : undefined;
    canopy = canopy.cut(nip ? nip.rotate(180, [0, 0, 0], [1, 0, 0]).translate([0, 0, p.canopyPlate]) : makeCylinder((d.cable + c) / 2, p.canopyPlate + 2, [0, 0, -1]));
    for (const x of [-p.screwSpacing / 2, p.screwSpacing / 2]) {
      if (Math.abs(x) + p.screwD > R - p.canopyWall - 1) throw new Error(`Bracket screws need a canopy Ø of at least ${Math.ceil(2 * (Math.abs(x) + p.screwD + p.canopyWall + 1))} mm`);
      canopy = canopy.cut(makeCylinder((p.screwD + c) / 2, p.canopyPlate + 2, [x, 0, -1]));
    }
    const top = canopyTop(p, ctx);
    return [
      { name: "canopy", shape: canopy, pose: { at: [0, 0, top], flip: true } },
      ...mountParts(p, ctx, [0, 0, p.shadeH], true),
    ];
  },
  meshParts: (p, ctx) => shadeParts(p, ctx, [0, 0, p.shadeH], true),
  stepFor: shadeStep,
  warn: bulbWarnings,
  assembly: (p, ctx) => { const seat: Vec3 = [0, 0, holderTopZ(p, ctx)]; return { seat, dir: [0, 0, -1], wire: [seat, [0, 0, canopyTop(p, ctx)]], lead: p.drop - Math.min(p.drop, 40) + BOX_SLACK }; },
  size: (p, ctx) => ({ canopy: [p.canopyD, p.canopyD, p.canopyH], ...mountSize(p, ctx) }),
};
