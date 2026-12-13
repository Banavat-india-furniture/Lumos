import { drawCircle, drawPolysides, makeCylinder, type Shape3D } from "replicad";
import { applyFit, fit, fitHeight, fitHoleR } from "../hardware/features";
import type { FitCtx } from "../hardware/library";
import { clearance, JOINT_L, sleeve, sleeveWall, teardrop } from "../shapes/joint";
import { hollowBody } from "../shapes/solids";
import type { LampType, Params, Part, Vec3 } from "./types";
import { floorWire, PLUG_LEAD } from "./common";

const CAP_T = 3, PLUG_L = 8;
const segments = (p: Params, ctx: FitCtx) => {
  const n = Math.ceil(p.colH / (ctx.printer.bed[2] - JOINT_L));
  return { n, L: p.colH / n };
};
const round = (p: Params) => p.sides < 3;
/** Inscribed radius of the column's bore: what a round sleeve must fit inside. */
const boreR = (p: Params) => (round(p) ? p.colD / 2 : (p.colD / 2) * Math.cos(Math.PI / p.sides)) - p.colWall;
/** Column cross-section, outer radius r (across corners for polygons). */
const outline = (p: Params, r: number) => (round(p) ? drawCircle(r) : drawPolysides(r, p.sides));
const prism = (p: Params, h: number, twist: number) => {
  const R = p.colD / 2, Ri = round(p) ? R - p.colWall : R - p.colWall / Math.cos(Math.PI / p.sides); // even wall on every face
  return outline(p, R).cut(outline(p, Ri)).sketchOnPlane("XY").extrude(h, round(p) ? {} : { twistAngle: twist }) as Shape3D;
};

// Light column: holder in the base points up into a stack of thin, printable column pieces closed by a cap.
export const totemLamp: LampType = {
  id: "totem-lamp",
  label: "Totem lamp",
  params: [
    { group: "Base", key: "baseD", label: "Ø", min: 60, max: 400, step: 1, default: 150, unit: "mm" },
    { group: "Base", key: "baseH", label: "Height", min: 25, max: 200, step: 1, default: 50, unit: "mm" },
    { group: "Base", key: "baseWall", label: "Wall", min: 1.6, max: 8, step: 0.1, default: 2.4, unit: "mm" },
    { group: "Base", key: "basePlate", label: "Holder plate", min: 3, max: 10, step: 0.1, default: 5, unit: "mm" },
    { group: "Column", key: "colD", label: "Ø across corners", min: 60, max: 400, step: 1, default: 130, unit: "mm" },
    { group: "Column", key: "colH", label: "Height", min: 100, max: 1600, step: 5, default: 600, unit: "mm" },
    { group: "Column", key: "sides", label: "Sides", min: 0, max: 12, step: 1, default: 6 },
    { group: "Column", key: "twist", label: "Twist over full height", min: -360, max: 360, step: 1, default: 60, unit: "°" },
    { group: "Column", key: "colWall", label: "Wall", min: 0.8, max: 5, step: 0.1, default: 1.6, unit: "mm" },
  ],
  build: (p, ctx: FitCtx) => {
    const bR = boreR(p), f = fit(ctx, p.basePlate);
    const sleeveIn = bR - clearance(ctx) - sleeveWall(ctx);
    if (f.radius > sleeveIn - 0.5) throw new Error(`${ctx.holder.label} mount is too wide for the column: column Ø at least ${Math.ceil(2 * (f.radius + 0.5 + sleeveWall(ctx) + clearance(ctx) + p.colWall) / (round(p) ? 1 : Math.cos(Math.PI / p.sides)))} mm`);
    const minH = ctx.holder.dims.length + fitHeight(ctx) + 60;
    if (p.colH < minH) throw new Error(`Column must be at least ${Math.ceil(minH)} mm tall to clear the holder and bulb`);
    const rb = p.baseD / 2;
    if (rb - p.baseWall < f.radius + 1) throw new Error(`Base Ø must be at least ${Math.ceil(2 * (f.radius + p.baseWall + 1))} mm`);

    let base = applyFit(hollowBody(rb, rb, p.baseH, p.baseWall, p.basePlate, fitHoleR(ctx)), f, [0, 0, p.baseH - p.basePlate]).fuse(sleeve(bR, p.baseH, ctx));
    base = base.cut(teardrop(4 + ctx.printer.holeComp / 2, rb + 10).translate([0, 0, 3])); // cable exit

    const { n, L } = segments(p, ctx), tw = p.twist / n;
    const pieces: Part[] = Array.from({ length: n }, (_, i) => {
      let s = prism(p, L, tw).rotate(i * tw, [0, 0, 0], [0, 0, 1]); // twist continues across joints
      if (i < n - 1) s = s.fuse(sleeve(bR, L, ctx));
      return { name: `column-${i + 1}`, shape: s, pose: { at: [0, 0, p.baseH + i * L] } };
    });
    // Cap prints flat; flipped on top, its own rotation mirrors, so build it at −twist.
    const cap = (outline(p, p.colD / 2).sketchOnPlane("XY").extrude(CAP_T) as Shape3D).rotate(-p.twist, [0, 0, 0], [0, 0, 1]).fuse(sleeve(bR, CAP_T, ctx, PLUG_L));
    return [
      { name: "base", shape: base },
      ...pieces,
      { name: "cap", shape: cap, pose: { at: [0, 0, p.baseH + p.colH + CAP_T], flip: true } },
    ];
  },
  assembly: (p) => { const seat: Vec3 = [0, 0, p.baseH]; return { seat, dir: [0, 0, 1], wire: floorWire(seat, p.baseD / 2), lead: PLUG_LEAD }; },
  size: (p, ctx) => {
    const { n, L } = segments(p, ctx);
    const s: Record<string, [number, number, number]> = { base: [p.baseD, p.baseD, p.baseH + Math.max(JOINT_L, fitHeight(ctx))], cap: [p.colD, p.colD, CAP_T + PLUG_L] };
    for (let i = 0; i < n; i++) s[`column-${i + 1}`] = [p.colD, p.colD, L + (i < n - 1 ? JOINT_L : 0)];
    return s;
  },
};
