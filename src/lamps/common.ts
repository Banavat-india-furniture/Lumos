import { makeCylinder, type Shape3D } from "replicad";
import { applyFit, fit, fitRadius } from "../hardware/features";
import type { FitCtx } from "../hardware/library";
import { patternOptions, shadeBottomMinR, shadeOptions, type ShadeParams } from "../shapes/shade";
import { spider } from "../shapes/solids";
import type { Param, Params } from "./types";

// Shade params shared by every lamp with a decorative shade. "Spider end" is where the shade hangs on the holder.
export const shadeParams: Param[] = [
  { group: "Shade", key: "shadeStyle", label: "Print style", min: 0, max: 1, step: 1, default: 0, options: shadeOptions },
  { group: "Shade", key: "shadeH", label: "Height", min: 40, max: 400, step: 1, default: 180, unit: "mm" },
  { group: "Shade", key: "shadeEndD", label: "Spider-end Ø", min: 60, max: 400, step: 1, default: 150, unit: "mm" },
  { group: "Shade", key: "shadeOpenD", label: "Open-end Ø", min: 40, max: 400, step: 1, default: 110, unit: "mm" },
  { group: "Shade", key: "bulge", label: "Bulge", min: -40, max: 60, step: 1, default: 15, unit: "mm" },
  { group: "Shade", key: "ribs", label: "Ribs", min: 0, max: 60, step: 1, default: 24 },
  { group: "Shade", key: "ribDepth", label: "Rib depth", min: 0, max: 15, step: 0.1, default: 3, unit: "mm" },
  { group: "Shade", key: "twist", label: "Twist", min: -360, max: 360, step: 1, default: 45, unit: "°" },
  { group: "Shade", key: "shadeWall", label: "Wall (walled style)", min: 0.8, max: 5, step: 0.1, default: 1.6, unit: "mm" },
  { group: "Shade pattern (holes print walled)", key: "pattern", label: "Holes", min: 0, max: 4, step: 1, default: 0, options: patternOptions },
  { group: "Shade pattern (holes print walled)", key: "patCols", label: "Columns around", min: 6, max: 72, step: 1, default: 24 },
  { group: "Shade pattern (holes print walled)", key: "patRows", label: "Rows", min: 2, max: 40, step: 1, default: 8 },
  { group: "Shade pattern (holes print walled)", key: "holeBottom", label: "Hole size, bottom row", min: 10, max: 85, step: 1, default: 55, unit: "%" },
  { group: "Shade pattern (holes print walled)", key: "holeTop", label: "Hole size, top row", min: 10, max: 85, step: 1, default: 55, unit: "%" },
  { group: "Shade pattern (holes print walled)", key: "stagger", label: "Layout", min: 0, max: 1, step: 1, default: 1, options: ["Grid", "Staggered"] },
  { group: "Shade pattern (holes print walled)", key: "band", label: "Solid rim at each end", min: 3, max: 40, step: 0.5, default: 10, unit: "mm" },
];

export const shadeOf = (p: Params): ShadeParams => ({
  height: p.shadeH, bottomD: p.shadeEndD, topD: p.shadeOpenD, bulge: p.bulge, ribs: p.ribs,
  ribDepth: p.ribDepth, twist: p.twist, style: p.shadeStyle, wall: p.shadeWall,
  pattern: p.pattern ?? 0, cols: p.patCols, rows: p.patRows, holeBottom: (p.holeBottom ?? 55) / 100, holeTop: (p.holeTop ?? 55) / 100, stagger: p.stagger, band: p.band,
});

const VASE_LINE = 0.5; // typical vase-mode line width: the spider ring must clear the printed wall
export const SPIDER_H = 8;
const HUB_H = 4;

/** Ring radius of the spider that sits inside the shade's spider end. */
export const spiderRingR = (p: Params, ctx: FitCtx) =>
  shadeBottomMinR(shadeOf(p)) - (p.shadeStyle === 1 || p.pattern > 0 ? p.shadeWall : VASE_LINE) - ctx.printer.holeComp / 2 - 0.2;

/** Spider: hub clamped by the holder's shade ring (or slipped over the body when the holder has no skirt). */
export function makeSpider(p: Params, ctx: FitCtx): Shape3D {
  const d = ctx.holder.dims;
  const ringR = spiderRingR(p, ctx);
  const ringCtx: FitCtx = { ...ctx, mount: "shade-ring" };
  const holeR = d.skirt > 0 ? fitRadius(ringCtx) : (d.body + ctx.printer.holeComp) / 2;
  const hubR = holeR + 5;
  if (ringR - 3 < hubR + 2) throw new Error(`Shade spider end needs to be at least ${Math.ceil(2 * (hubR + 5 + 3))} mm for ${ctx.holder.label}`);
  const s = spider(hubR, ringR, SPIDER_H, HUB_H);
  return d.skirt > 0 ? applyFit(s, fit(ringCtx, HUB_H)) : s.cut(makeCylinder(holeR, HUB_H + 2, [0, 0, -1]));
}

// Wall-mounted lamps screw to the junction box behind them.
export const wallBoxParams: Param[] = [
  { group: "Wall plate", key: "boxSpacing", label: "Junction-box screw spacing (60.3 India/UK, 83.3 US)", min: 30, max: 120, step: 0.1, default: 60.3, unit: "mm" },
  { group: "Wall plate", key: "boxVertical", label: "Screw direction", min: 0, max: 1, step: 1, default: 0, options: ["Side by side", "One above the other"] },
  { group: "Wall plate", key: "boxScrewD", label: "Screw Ø", min: 2.5, max: 6, step: 0.1, default: 3.5, unit: "mm" },
];

/** Junction-box screw positions on a plate whose up direction is +y. */
export const boxScrews = (p: Params): [number, number][] =>
  p.boxVertical ? [[0, -p.boxSpacing / 2], [0, p.boxSpacing / 2]] : [[-p.boxSpacing / 2, 0], [p.boxSpacing / 2, 0]];

/** Largest radius a decorative shade reaches (for clearance checks). */
export const shadeMaxR = (p: Params) => Math.max(p.shadeEndD, p.shadeOpenD) / 2 + Math.max(0, p.bulge) + (p.ribs > 0 ? p.ribDepth : 0);
