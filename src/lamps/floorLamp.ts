import { makeCylinder } from "replicad";
import { applyFit, fit, fitHeight, fitRadius } from "../hardware/features";
import type { FitCtx } from "../hardware/library";
import { JOINT_L, sleeve, sleeveWall, clearance } from "../shapes/joint";
import { shadeMesh } from "../shapes/shade";
import { hollowBody, shadeLoft } from "../shapes/solids";
import { bulbWarnings, makeSpider, shadeOf, shadeParams, spiderRingR, SPIDER_H } from "./common";
import type { LampType, Params, Part } from "./types";

// Stem pieces are cut to fit the printer; each piece ends in a sleeve that slides into the next one's bore.
const segments = (p: Params) => {
  const n = Math.ceil(p.stemH / (p.maxSeg - JOINT_L));
  return { n, L: p.stemH / n };
};
const headR = (p: Params, f: { radius: number }) => Math.max(p.stemD / 2, f.radius + p.stemWall + 1);
const headTop = (p: Params) => p.baseH + p.stemH + p.headH;
const spiderZ = (p: Params, ctx: FitCtx) => headTop(p) + ctx.holder.dims.length * 0.6;

export const floorLamp: LampType = {
  id: "floor-lamp",
  label: "Floor lamp (multi-part)",
  params: [
    { group: "Base", key: "baseD", label: "Ø", min: 150, max: 450, step: 1, default: 280, unit: "mm" },
    { group: "Base", key: "baseH", label: "Height", min: 20, max: 150, step: 1, default: 45, unit: "mm" },
    { group: "Base", key: "baseWall", label: "Wall", min: 1.6, max: 8, step: 0.1, default: 3, unit: "mm" },
    { group: "Stem", key: "stemD", label: "Ø", min: 20, max: 80, step: 0.5, default: 32, unit: "mm" },
    { group: "Stem", key: "stemWall", label: "Wall", min: 2, max: 8, step: 0.1, default: 3, unit: "mm" },
    { group: "Stem", key: "stemH", label: "Length", min: 300, max: 1800, step: 10, default: 1200, unit: "mm" },
    { group: "Stem", key: "maxSeg", label: "Max piece height (your printer)", min: 100, max: 500, step: 5, default: 250, unit: "mm" },
    { group: "Head", key: "headH", label: "Height", min: 25, max: 150, step: 1, default: 45, unit: "mm" },
    { group: "Head", key: "headPlate", label: "Holder plate", min: 3, max: 10, step: 0.1, default: 5, unit: "mm" },
    ...shadeParams,
  ],
  build: (p, ctx) => {
    const bore = p.stemD / 2 - p.stemWall;
    const sleeveIn = bore - clearance(ctx) - sleeveWall(ctx);
    if (sleeveIn * 2 < ctx.holder.dims.cable + ctx.printer.holeComp + 1)
      throw new Error(`Stem bore too small for the cable: stem Ø at least ${Math.ceil(2 * (p.stemWall + clearance(ctx) + sleeveWall(ctx)) + ctx.holder.dims.cable + 2)} mm`);
    if (p.headH < JOINT_L + p.headPlate + 5) throw new Error(`Head height must be at least ${Math.ceil(JOINT_L + p.headPlate + 5)} mm`);
    const rb = p.baseD / 2, top = Math.max(5, p.baseWall);

    let base = hollowBody(rb, rb * 0.95, p.baseH, p.baseWall, top).fuse(sleeve(bore, p.baseH, ctx));
    base = base.cut(makeCylinder(sleeveIn, top + 2, [0, 0, p.baseH - top - 1]));
    base = base.cut(makeCylinder(4 + ctx.printer.holeComp / 2, rb + 10, [0, 0, 3], [1, 0, 0])); // cable exit at the floor

    const { n, L } = segments(p);
    const stems: Part[] = Array.from({ length: n }, (_, i) => ({
      name: `stem-${i + 1}`,
      shape: makeCylinder(p.stemD / 2, L).cut(makeCylinder(bore, L + 2, [0, 0, -1])).fuse(sleeve(bore, L, ctx)),
      pose: { at: [0, 0, p.baseH + i * L] },
    }));

    // Head: socket for the last sleeve, hollow inside (nut / wire access), holder plate on top.
    const f = fit(ctx, p.headPlate), R = headR(p, f);
    let head = makeCylinder(R, p.headH).cut(makeCylinder(bore, JOINT_L + 1.5, [0, 0, -1]));
    head = head.cut(makeCylinder(Math.max(bore, R - p.stemWall), p.headH - p.headPlate - JOINT_L - 0.5, [0, 0, JOINT_L + 0.5]));
    head = applyFit(head, f, [0, 0, p.headH - p.headPlate]);

    return [
      { name: "base", shape: base },
      ...stems,
      { name: "head", shape: head, pose: { at: [0, 0, p.baseH + p.stemH] } },
      { name: "spider", shape: makeSpider(p, ctx), pose: { at: [0, 0, spiderZ(p, ctx)] } },
    ];
  },
  meshParts: (p, ctx) => [{ name: "shade", mesh: shadeMesh(shadeOf(p)), pose: { at: [0, 0, spiderZ(p, ctx)] } }],
  stepFor: (_name, p) => shadeLoft(shadeOf(p)),
  warn: bulbWarnings,
  size: (p, ctx) => {
    const { n, L } = segments(p), r = spiderRingR(p, ctx);
    const hd = 2 * headR(p, { radius: fitRadius(ctx) });
    const s: Record<string, [number, number, number]> = { base: [p.baseD, p.baseD, p.baseH + JOINT_L], spider: [2 * r, 2 * r, SPIDER_H], head: [hd, hd, p.headH + fitHeight(ctx)] };
    for (let i = 0; i < n; i++) s[`stem-${i + 1}`] = [p.stemD, p.stemD, L + JOINT_L];
    return s;
  },
};
