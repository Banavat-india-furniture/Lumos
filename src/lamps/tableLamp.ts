import { makeCylinder } from "replicad";
import { applyFit, fit, fitHeight } from "../hardware/features";
import { shadeMesh } from "../shapes/shade";
import { hollowBody, shadeLoft } from "../shapes/solids";
import { makeSpider, shadeOf, shadeParams, spiderRingR, SPIDER_H } from "./common";
import type { LampType, Params } from "./types";
import type { FitCtx } from "../hardware/library";

// Where the spider sits above the base: the shade ring is near the top of the holder body.
const spiderZ = (p: Params, ctx: FitCtx) => p.baseH + ctx.holder.dims.length * 0.6;

export const tableLamp: LampType = {
  id: "table-lamp",
  label: "Table lamp",
  params: [
    { group: "Base", key: "baseH", label: "Height", min: 40, max: 400, step: 1, default: 120, unit: "mm" },
    { group: "Base", key: "baseBottomD", label: "Bottom Ø", min: 60, max: 300, step: 1, default: 130, unit: "mm" },
    { group: "Base", key: "baseTopD", label: "Top Ø", min: 40, max: 300, step: 1, default: 80, unit: "mm" },
    { group: "Base", key: "baseWall", label: "Wall", min: 1.2, max: 8, step: 0.1, default: 2.4, unit: "mm" },
    { group: "Base", key: "topPlate", label: "Top plate", min: 3, max: 10, step: 0.1, default: 5, unit: "mm" },
    ...shadeParams,
  ],
  build: (p, ctx) => {
    const rb = p.baseBottomD / 2, rt = p.baseTopD / 2;
    const f = fit(ctx, p.topPlate);
    if (f.radius > rt - p.baseWall - 1) throw new Error(`${ctx.holder.label} mount needs a base top Ø of at least ${Math.ceil(2 * (f.radius + p.baseWall + 1))} mm`);
    let base = applyFit(hollowBody(rb, rt, p.baseH, p.baseWall, p.topPlate), f, [0, 0, p.baseH - p.topPlate]);
    base = base.cut(makeCylinder(4 + ctx.printer.holeComp / 2, rb + 10, [0, 0, 3], [1, 0, 0])); // cable exit arch at the bottom edge
    return [
      { name: "base", shape: base },
      { name: "spider", shape: makeSpider(p, ctx), pose: { at: [0, 0, spiderZ(p, ctx)] } },
    ];
  },
  meshParts: (p, ctx) => [{ name: "shade", mesh: shadeMesh(shadeOf(p)), pose: { at: [0, 0, spiderZ(p, ctx)] } }],
  stepFor: (_name, p) => shadeLoft(shadeOf(p)),
  size: (p, ctx) => {
    const r = spiderRingR(p, ctx), w = Math.max(p.baseBottomD, p.baseTopD);
    return { base: [w, w, p.baseH + fitHeight(ctx)], spider: [2 * r, 2 * r, SPIDER_H] };
  },
};
