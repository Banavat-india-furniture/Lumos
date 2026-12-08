import { makeCylinder, type Shape3D } from "replicad";
import { applyFit, fit, fitRadius } from "../hardware/features";
import type { FitCtx } from "../hardware/library";
import { innerRadius, shadeRadius, bulgeShapeOptions, patternOptions, reliefOptions, shadeBottomMinR, shadeExtent, shadeOptions, SIDES, sidesOptions, tierShapeOptions, waveOptions, type ShadeParams } from "../shapes/shade";
import { spider } from "../shapes/solids";
import type { Param, Params } from "./types";
import { FILAMENTS } from "../catalogue/filaments";

/**
 * Form tools for one surface (shade or decorative base). `k` maps a form field to its param key, so the shade keeps
 * its old keys (saved presets still load) and the base gets `base…` keys. `ends` names the z = 0 and far-end bands.
 */
const up = (s: string) => s[0].toUpperCase() + s.slice(1);
function formTools(k: (f: string) => string, g: string, ends: [string, string], d: Params): Param[] {
  const on = (f: string) => (p: Params) => (p[k(f)] ?? 0) > 0;
  const ribbed = (p: Params) => (p[k("ribs")] ?? 0) > 0;
  return [
    { group: g, key: k("bulgeAt"), label: "Bulge point (0 / 100 % = dome)", min: 0, max: 100, step: 1, default: 50, unit: "%", show: (p) => p[k("bulge")] !== 0 },
    { group: g, key: k("bulgeShape"), label: "Bulge shape", min: 0, max: 2, step: 1, default: 0, options: bulgeShapeOptions, show: (p) => p[k("bulge")] !== 0 },
    { group: g, key: k("wave"), label: "Rib shape", min: 0, max: 4, step: 1, default: 0, options: waveOptions, show: ribbed },
    { group: g, key: k("duty"), label: "Tooth / groove width", min: 5, max: 90, step: 1, default: 30, unit: "%", show: (p) => ribbed(p) && [2, 3].includes(p[k("wave")]) },
    { group: g, key: k("ribScale"), label: "Rib depth", min: 0, max: 1, step: 1, default: 0, options: ["Constant", "Follows the radius"], show: ribbed },
    { group: `${g} tiers & bands`, key: k("tiers"), label: "Tiers (stacked lobes)", min: 0, max: 12, step: 1, default: 0 },
    { group: `${g} tiers & bands`, key: k("tierDepth"), label: "Tier depth", min: -40, max: 40, step: 0.5, default: 12, unit: "mm", show: on("tiers") },
    { group: `${g} tiers & bands`, key: k("tierShape"), label: "Tier shape", min: 0, max: 3, step: 1, default: 0, options: tierShapeOptions, show: on("tiers") },
    { group: `${g} tiers & bands`, key: k("footH"), label: `${ends[0]} height`, min: 0, max: 80, step: 0.5, default: 0, unit: "mm" },
    { group: `${g} tiers & bands`, key: k("footD"), label: `${ends[0]} Ø`, min: 20, max: 400, step: 1, default: d.footD ?? 120, unit: "mm", show: on("footH") },
    { group: `${g} tiers & bands`, key: k("neckH"), label: "Neck height (above it)", min: 0, max: 200, step: 0.5, default: 0, unit: "mm" },
    { group: `${g} tiers & bands`, key: k("neckD"), label: "Neck Ø", min: 15, max: 400, step: 1, default: d.neckD ?? 50, unit: "mm", show: on("neckH") },
    { group: `${g} tiers & bands`, key: k("collarH"), label: `${ends[1]} height`, min: 0, max: 120, step: 0.5, default: 0, unit: "mm" },
    { group: `${g} tiers & bands`, key: k("collarD"), label: `${ends[1]} Ø`, min: 15, max: 400, step: 1, default: d.collarD ?? 60, unit: "mm", show: on("collarH") },
    { group: `${g} tiers & bands`, key: k("collarFlare"), label: `${ends[1]} flare (radius)`, min: -40, max: 60, step: 0.5, default: 0, unit: "mm", show: on("collarH") },
    { group: `${g} section & texture band`, key: k("sides"), label: "Cross-section (Ø across flats)", min: 0, max: SIDES.length - 1, step: 1, default: 0, options: sidesOptions },
    { group: `${g} section & texture band`, key: k("corner"), label: "Corner radius", min: 0, max: 100, step: 1, default: 5, unit: "%", show: on("sides") },
    { group: `${g} section & texture band`, key: k("sectionRot"), label: "Section rotation", min: 0, max: 180, step: 1, default: 0, unit: "°", show: on("sides") },
    { group: `${g} section & texture band`, key: k("texFrom"), label: "Ribs & relief from", min: 0, max: 100, step: 1, default: 0, unit: "%" },
    { group: `${g} section & texture band`, key: k("texTo"), label: "Ribs & relief to", min: 0, max: 100, step: 1, default: 100, unit: "%" },
    { group: `${g} relief (embossed)`, key: k("relief"), label: "Relief", min: 0, max: reliefOptions.length - 1, step: 1, default: 0, options: reliefOptions },
    { group: `${g} relief (embossed)`, key: k("reliefCols"), label: "Columns around", min: 4, max: 96, step: 1, default: 16, show: on("relief") },
    { group: `${g} relief (embossed)`, key: k("reliefRows"), label: "Rows", min: 1, max: 60, step: 1, default: 10, show: on("relief") },
    { group: `${g} relief (embossed)`, key: k("reliefDepth"), label: "Depth (− = sunk)", min: -5, max: 5, step: 0.1, default: 1.5, unit: "mm", show: on("relief") },
  ];
}

/** Form fields read from params through the key map (percentages → fractions, option index → sides). */
function formOf(p: Params, k: (f: string) => string): Omit<ShadeParams, "height" | "bottomD" | "topD" | "bulge" | "ribs" | "ribDepth" | "twist" | "style" | "wall"> {
  const v = (f: string, dflt = 0) => p[k(f)] ?? dflt;
  return {
    bulgeAt: v("bulgeAt", 50) / 100, bulgeShape: v("bulgeShape"), tiers: v("tiers"), tierDepth: v("tierDepth"), tierShape: v("tierShape"),
    footH: v("footH"), footD: v("footD", 120), neckH: v("neckH"), neckD: v("neckD", 50), collarH: v("collarH"), collarD: v("collarD", 60), collarFlare: v("collarFlare"),
    sides: SIDES[v("sides")] ?? 0, corner: v("corner", 5) / 100, sectionRot: v("sectionRot"), wave: v("wave"), duty: v("duty", 30) / 100, ribScale: v("ribScale"),
    texFrom: v("texFrom") / 100, texTo: v("texTo", 100) / 100, relief: v("relief"), reliefCols: v("reliefCols", 16), reliefRows: v("reliefRows", 10), reliefDepth: v("reliefDepth", 1.5),
  };
}

const shadeKey = (f: string) => (["bulge", "ribs", "ribDepth", "twist"].includes(f) ? f : `shade${up(f)}`);
export const baseKey = (f: string) => `base${up(f)}`;

// Shade params shared by every lamp with a decorative shade. "Spider end" is where the shade hangs on the holder.
export const shadeParams: Param[] = [
  { group: "Shade", key: "shadeStyle", label: "Print style", min: 0, max: 1, step: 1, default: 0, options: shadeOptions, show: (p) => !(p.pattern > 0) },
  { group: "Shade", key: "shadeH", label: "Height", min: 40, max: 400, step: 1, default: 180, unit: "mm" },
  { group: "Shade", key: "shadeEndD", label: "Spider-end Ø", min: 60, max: 400, step: 1, default: 150, unit: "mm" },
  { group: "Shade", key: "shadeOpenD", label: "Open-end Ø", min: 20, max: 400, step: 1, default: 110, unit: "mm" },
  { group: "Shade", key: "bulge", label: "Bulge", min: -40, max: 120, step: 1, default: 15, unit: "mm" },
  { group: "Shade", key: "ribs", label: "Ribs", min: 0, max: 120, step: 1, default: 24 },
  { group: "Shade", key: "ribDepth", label: "Rib depth", min: 0, max: 30, step: 0.1, default: 3, unit: "mm", show: (p) => p.ribs > 0 },
  { group: "Shade", key: "twist", label: "Twist", min: -360, max: 360, step: 1, default: 45, unit: "°", show: (p) => p.ribs > 0 || p.shadeSides > 0 || p.shadeRelief > 0 },
  { group: "Shade", key: "shadeWall", label: "Wall (walled style)", min: 0.8, max: 5, step: 0.1, default: 1.6, unit: "mm", show: (p) => p.shadeStyle === 1 || p.pattern > 0 },
  ...formTools(shadeKey, "Shade", ["Spider-end band", "Open-end collar"], { footD: 150, neckD: 120, collarD: 80 }),
  { group: "Shade pattern (holes print walled)", key: "pattern", label: "Holes", min: 0, max: 4, step: 1, default: 0, options: patternOptions },
  { group: "Shade pattern (holes print walled)", key: "patCols", label: "Columns around", min: 6, max: 72, step: 1, default: 24, show: (p) => p.pattern > 0 },
  { group: "Shade pattern (holes print walled)", key: "patRows", label: "Rows", min: 2, max: 40, step: 1, default: 8, show: (p) => p.pattern > 0 },
  { group: "Shade pattern (holes print walled)", key: "holeBottom", label: "Hole size, bottom row", min: 10, max: 85, step: 1, default: 55, unit: "%", show: (p) => p.pattern > 0 },
  { group: "Shade pattern (holes print walled)", key: "holeTop", label: "Hole size, top row", min: 10, max: 85, step: 1, default: 55, unit: "%", show: (p) => p.pattern > 0 },
  { group: "Shade pattern (holes print walled)", key: "stagger", label: "Layout", min: 0, max: 1, step: 1, default: 1, options: ["Grid", "Staggered"], show: (p) => p.pattern > 0 },
  { group: "Shade pattern (holes print walled)", key: "band", label: "Solid rim at each end", min: 3, max: 40, step: 0.5, default: 10, unit: "mm", show: (p) => p.pattern > 0 },
  { group: "Filament colours (preview)", key: "shadeColour", label: "Shade", min: 0, max: FILAMENTS.length - 1, step: 1, default: 0, options: FILAMENTS.map((f) => f.name) },
  { group: "Filament colours (preview)", key: "baseColour", label: "Base & other parts", min: 0, max: FILAMENTS.length - 1, step: 1, default: 0, options: FILAMENTS.map((f) => f.name) },
];

export const shadeOf = (p: Params): ShadeParams => ({
  height: p.shadeH, bottomD: p.shadeEndD, topD: p.shadeOpenD, bulge: p.bulge, ribs: p.ribs,
  ribDepth: p.ribDepth, twist: p.twist, style: p.shadeStyle, wall: p.shadeWall,
  pattern: p.pattern ?? 0, cols: p.patCols, rows: p.patRows, holeBottom: (p.holeBottom ?? 55) / 100, holeTop: (p.holeTop ?? 55) / 100, stagger: p.stagger, band: p.band,
  ...formOf(p, shadeKey),
});

/** Decorative base body: same tools as the shade, `base…` keys. Always walled (it carries the mount insert). */
export const baseFormParams = (show: (p: Params) => boolean): Param[] =>
  [
    { group: "Base form", key: "baseBulge", label: "Bulge", min: -60, max: 120, step: 1, default: 0, unit: "mm" },
    { group: "Base form", key: "baseRibs", label: "Ribs", min: 0, max: 120, step: 1, default: 0 },
    { group: "Base form", key: "baseRibDepth", label: "Rib depth", min: 0, max: 30, step: 0.1, default: 2, unit: "mm", show: (p: Params) => p.baseRibs > 0 },
    { group: "Base form", key: "baseTwist", label: "Twist", min: -360, max: 360, step: 1, default: 0, unit: "°", show: (p: Params) => p.baseRibs > 0 || p.baseSides > 0 || p.baseRelief > 0 },
    ...formTools(baseKey, "Base form", ["Foot", "Top collar"], { footD: 140, neckD: 40, collarD: 60 }),
  ].map((q) => ({ ...q, show: q.show ? (p: Params) => show(p) && q.show!(p) : show }));

export const baseFormOf = (p: Params): ShadeParams => ({
  height: p.baseH, bottomD: p.baseBottomD, topD: p.baseTopD, bulge: p.baseBulge ?? 0, ribs: p.baseRibs ?? 0, ribDepth: p.baseRibDepth ?? 0,
  twist: p.baseTwist ?? 0, style: 1, wall: p.baseWall, ...formOf(p, baseKey),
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
export const shadeMaxR = (p: Params) => shadeExtent(shadeOf(p)).max;

/** Bulb clearance in the shade (the holder top sits ~0.4 × body length past the spider). Warnings, not errors: the user may fit a smaller bulb. */
export function bulbWarnings(p: Params, ctx: FitCtx): string[] {
  const d = ctx.holder.dims;
  if (!d.bulbD || p.shadeH === undefined) return [];
  const s = shadeOf(p), R = shadeRadius(s), walled = s.style === 1 || perforatedP(p);
  const Ri = walled ? innerRadius(s, R) : (th: number, z: number) => R(th, z) - VASE_LINE;
  const br = d.bulbD / 2, z0 = Math.max(0, 0.4 * d.length), z1 = Math.min(s.height, z0 + d.bulbL), out: string[] = [];
  let gap = Infinity, open = Infinity;
  for (let i = 0; i < 72; i++) {
    const th = (2 * Math.PI * i) / 72;
    for (let z = z0; z <= z1; z += 2) gap = Math.min(gap, Ri(th, z) - br);
    open = Math.min(open, Ri(th, s.height));
  }
  if (gap < 5) out.push(gap < 0 ? `The bulb (Ø${d.bulbD}) is wider than the shade's inside: widen the shade or set a smaller bulb in Hardware.` : `The bulb is only ${gap.toFixed(1)} mm from the shade's inside: keep 5 mm or more (LED only, max 9 W).`);
  if (open < br + 1) out.push(`The open end (inner Ø${Math.floor(2 * open)}) is narrower than the bulb (Ø${d.bulbD}): the bulb can't be changed with the shade on. Use a smaller bulb or widen the open end.`);
  return out;
}
const perforatedP = (p: Params) => (p.pattern ?? 0) > 0;
