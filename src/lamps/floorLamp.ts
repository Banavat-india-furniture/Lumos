import { makeBaseBox, makeCylinder } from "replicad";
import { applyFit, fit, fitHeight, fitHoleR, fitRadius } from "../hardware/features";
import type { FitCtx } from "../hardware/library";
import { JOINT_L, SLOPE, sleeve, sleeveWall, clearance } from "../shapes/joint";
import { revolveRZ } from "../shapes/solids";
import { bulbWarnings, floorWire, PLUG_LEAD, mountParts, mountSize, shadeParts, shadeParams, shadeStep } from "./common";
import type { LampType, Params, Part, Vec3 } from "./types";

// Stem pieces are cut to fit the printer; each piece ends in a sleeve that slides into the next one's bore.
// The first piece also fills the base's socket (JOINT_L deep).
const segments = (p: Params, ctx: FitCtx) => {
  const total = p.stemH + JOINT_L, n = Math.ceil(total / (ctx.printer.bed[2] - JOINT_L));
  return { n, L: total / n };
};
const SOCKET_WALL = 3;
const headR = (p: Params, f: { radius: number }) => Math.max(p.stemD / 2, f.radius + p.stemWall + 1);
const headTop = (p: Params) => p.baseH + p.stemH + p.headH;
const spiderZ = (p: Params, ctx: FitCtx) => headTop(p) + ctx.holder.dims.length * 0.6;

export const floorLamp: LampType = {
  id: "floor-lamp",
  label: "Floor lamp",
  params: [
    { group: "Base", key: "baseD", label: "Ø", min: 150, max: 450, step: 1, default: 220, unit: "mm" },
    { group: "Base", key: "baseH", label: "Height", min: 20, max: 150, step: 1, default: 45, unit: "mm" },
    { group: "Base", key: "baseWall", label: "Wall", min: 1.6, max: 8, step: 0.1, default: 3, unit: "mm" },
    { group: "Stem", key: "stemD", label: "Ø", min: 20, max: 80, step: 0.5, default: 32, unit: "mm" },
    { group: "Stem", key: "stemWall", label: "Wall", min: 2, max: 8, step: 0.1, default: 3, unit: "mm" },
    { group: "Stem", key: "stemH", label: "Length", min: 300, max: 1800, step: 10, default: 1200, unit: "mm" },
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

    // Base printed upside down: its top face on the bed, the open floor side up, so the wide hollow needs no support.
    // The stem's first piece sits JOINT_L deep in a socket that stops on a cone (a printable ceiling) around the cable hole.
    const c = ctx.printer.holeComp, H = p.baseH, w = p.baseWall, rs = p.stemD / 2 + clearance(ctx), ro = rs + SOCKET_WALL;
    const rc = (ctx.holder.dims.cable + c) / 2 + 1, zc = JOINT_L + (rs - rc) / SLOPE, zb = zc + 2;
    if (H < zb + 3) throw new Error(`Base height must be at least ${Math.ceil(zb + 3)} mm for the stem socket`);
    if (ro + 2 > rb * 0.95 - w) throw new Error(`Base Ø must be at least ${Math.ceil(2 * (ro + 2 + w) / 0.95)} mm for the stem socket`);
    let base = revolveRZ([[rs, 0], [rb * 0.95, 0], [rb, H], [rb - w, H], [rb * 0.95 - w, top], [ro, top], [ro, zb], [rc, zb], [rc, zc], [rs, JOINT_L]]);
    const ru = 4 + c / 2; // cable exit: a U slot from the floor edge (an arch once the base is turned over)
    base = base.cut(makeCylinder(ru, rb + 10, [0, 0, H - 3], [1, 0, 0]).fuse(makeBaseBox(rb + 10, 2 * ru, 5).translate([(rb + 10) / 2, 0, H - 3])));

    const { n, L } = segments(p, ctx);
    const stems: Part[] = Array.from({ length: n }, (_, i) => ({
      name: `stem-${i + 1}`,
      shape: makeCylinder(p.stemD / 2, L).cut(makeCylinder(bore, L + 2, [0, 0, -1])).fuse(sleeve(bore, L, ctx)),
      pose: { at: [0, 0, p.baseH - JOINT_L + i * L] },
    }));

    // Head: socket for the last sleeve, hollow inside (nut / wire access), holder plate on top.
    const f = fit(ctx, p.headPlate), R = headR(p, f);
    let head = makeCylinder(R, p.headH).cut(makeCylinder(bore, JOINT_L + 1.5, [0, 0, -1]));
    // Hollow inside (nut / wire access) under a cone that rises to the mount hole: no flat ceiling to print.
    const rv = Math.max(bore, R - p.stemWall), z0 = JOINT_L + 0.5, z1 = p.headH - p.headPlate, hr = Math.min(fitHoleR(ctx), rv);
    head = head.cut(revolveRZ([[0, z0 - 0.01], [rv, z0 - 0.01], [rv, Math.max(z0, z1 - (rv - hr) / SLOPE)], [hr, z1], [0, z1]]));
    head = applyFit(head, f, [0, 0, p.headH - p.headPlate]);

    return [
      { name: "base", shape: base, pose: { at: [0, 0, p.baseH], flip: true } },
      ...stems,
      { name: "head", shape: head, pose: { at: [0, 0, p.baseH + p.stemH] } },
      ...mountParts(p, ctx, [0, 0, spiderZ(p, ctx)], false),
    ];
  },
  meshParts: (p, ctx) => shadeParts(p, ctx, [0, 0, spiderZ(p, ctx)], false),
  stepFor: shadeStep,
  warn: bulbWarnings,
  assembly: (p) => { const seat: Vec3 = [0, 0, headTop(p)]; return { seat, dir: [0, 0, 1], wire: floorWire(seat, p.baseD / 2), lead: PLUG_LEAD }; },
  size: (p, ctx) => {
    const { n, L } = segments(p, ctx);
    const hd = 2 * headR(p, { radius: fitRadius(ctx) });
    const s: Record<string, [number, number, number]> = { base: [p.baseD, p.baseD, p.baseH], ...mountSize(p, ctx), head: [hd, hd, p.headH + fitHeight(ctx)] };
    for (let i = 0; i < n; i++) s[`stem-${i + 1}`] = [p.stemD, p.stemD, L + JOINT_L];
    return s;
  },
};
