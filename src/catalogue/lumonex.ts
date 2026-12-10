// Lumonex 2026 catalogue, all 72 designs, rebuilt from Lumos tools. Proportions are read from the catalogue photos
// (not measured): pick a size, then calibrate with the sliders. Table-lamp heights are the overall lamp height.
import { SIDES } from "../shapes/shade";
import { lampById } from "../lamps";
import { SPIDER_H } from "../lamps/common";
import { defaults, type Params } from "../lamps/types";
import { filament } from "./filaments";

type Wave = "flute" | "pleat" | "tooth" | "groove" | "scallop";
type Relief = "diamonds" | "scales" | "chevron" | "bands" | "studs";
/** One surface, in short names (mm unless noted; at/duty/corner/from/to in %). */
type F = {
  end?: number; open?: number; bulge?: number; at?: number; shape?: "sine" | "round" | "straight";
  ribs?: number; depth?: number; wave?: Wave; duty?: number; scale?: boolean; twist?: number;
  tiers?: number; tdepth?: number; tshape?: "bubble" | "zigzag" | "saw" | "step";
  footH?: number; footD?: number; neckH?: number; neckD?: number; colH?: number; colD?: number; flare?: number;
  sides?: number; corner?: number; from?: number; to?: number;
  relief?: Relief; rcols?: number; rrows?: number; rdepth?: number;
};
type Kind = "Table" | "Pendant";
export type Design = { code: string; name: string; family: string; kind: Kind; heights: Partial<Record<Size, number>>; colours: [string, string]; params: Params };
export type Size = "S" | "M" | "L" | "XL";
export const SIZES: Size[] = ["S", "M", "L", "XL"];

const WAVES: Wave[] = ["flute", "pleat", "tooth", "groove", "scallop"];
const RELIEFS: (Relief | "none")[] = ["none", "diamonds", "scales", "chevron", "bands", "studs"];

function form(f: F, k: (s: string) => string, d: { end: string; open: string; bulge: string; ribs: string; depth: string; twist: string }): Params {
  const o: Params = {};
  const set = (key: string, v: number | undefined) => { if (v !== undefined) o[key] = v; };
  set(d.end, f.end); set(d.open, f.open); set(d.bulge, f.bulge ?? 0); set(d.ribs, f.ribs ?? 0); set(d.depth, f.depth); set(d.twist, f.twist ?? 0);
  set(k("BulgeAt"), f.at); set(k("BulgeShape"), f.shape && ["sine", "round", "straight"].indexOf(f.shape));
  set(k("Wave"), f.wave && WAVES.indexOf(f.wave)); set(k("Duty"), f.duty); set(k("RibScale"), f.scale ? 1 : undefined);
  set(k("Tiers"), f.tiers); set(k("TierDepth"), f.tdepth); set(k("TierShape"), f.tshape && ["bubble", "zigzag", "saw", "step"].indexOf(f.tshape));
  set(k("FootH"), f.footH); set(k("FootD"), f.footD); set(k("NeckH"), f.neckH); set(k("NeckD"), f.neckD);
  set(k("CollarH"), f.colH); set(k("CollarD"), f.colD); set(k("CollarFlare"), f.flare);
  set(k("Sides"), f.sides && SIDES.indexOf(f.sides)); set(k("Corner"), f.corner); set(k("TexFrom"), f.from); set(k("TexTo"), f.to);
  set(k("Relief"), f.relief && RELIEFS.indexOf(f.relief)); set(k("ReliefCols"), f.rcols); set(k("ReliefRows"), f.rrows); set(k("ReliefDepth"), f.rdepth);
  return o;
}
const shadeF = (f: F) => form(f, (s) => `shade${s}`, { end: "shadeEndD", open: "shadeOpenD", bulge: "bulge", ribs: "ribs", depth: "ribDepth", twist: "twist" });
const baseF = (f: F) => form(f, (s) => `base${s}`, { end: "baseBottomD", open: "baseTopD", bulge: "baseBulge", ribs: "baseRibs", depth: "baseRibDepth", twist: "baseTwist" });

const HOLDER_TOP = 36 + SPIDER_H; // spider sits 0.6 × the E27 body length (60 mm) above the holder seat, the shade on top of it
type Sizes = [number, number, number?, number?];
const sizes = ([S, M, L, XL]: Sizes) => ({ S, M, ...(L ? { L } : {}), ...(XL ? { XL } : {}) });

/** Table lamp: base takes `bf` of the height; the holder sinks `recess` mm so the shade sits on the base. */
function table(code: string, name: string, family: string, h: Sizes, colours: [string, string], bf: number, recess: number, s: F, b: F, extra: Params = {}): Design {
  const H = h[1], baseH = Math.round(bf * H), tripod = extra.baseStyle === 2;
  const shadeH = Math.round(H - (baseH - (tripod ? 0 : recess) + HOLDER_TOP));
  return {
    code, name, family, kind: "Table", heights: sizes(h), colours,
    params: { baseStyle: 1, baseRecess: recess, baseH, shadeH, shadeStyle: 0, ...shadeF(s), ...baseF(b), ...extra, shadeColour: filament(colours[0]), baseColour: filament(colours[1]) },
  };
}
function pendant(code: string, name: string, h: Sizes, colour: string, s: F, hf = 1): Design {
  return {
    code, name, family: "Pendants", kind: "Pendant", heights: sizes(h), colours: [colour, "Matte · Black"],
    params: { shadeH: Math.round(h[1] * hf), drop: 150, shadeStyle: 0, ...shadeF(s), shadeColour: filament(colour), baseColour: filament("Matte · Black") },
  };
}

const FL = "Fluted columns", PL = "Pleats & cones", GL = "Glow orbs", MU = "Mushrooms & blooms", ST = "Stacks & accordions", LA = "Lattice & pattern";

export const DESIGNS: Design[] = [
  // 01 Fluted columns
  table("LX-02", "Colonna", FL, [180, 240, 300, 360], ["PLA+ · Terracotta", "PLA+ · Terracotta"], 0.48, 33,
    { end: 150, open: 150, ribs: 48, depth: 3, wave: "pleat" }, { end: 92, open: 92, ribs: 36, depth: 2.5, wave: "pleat", footH: 8, footD: 80, from: 8 }),
  table("LX-04", "Doric", FL, [165, 220, 275, 330], ["Matte · Navy", "Matte · Navy"], 0.45, 33,
    { end: 160, open: 160, ribs: 60, depth: 2.5, wave: "pleat" }, { end: 95, open: 95, ribs: 40, depth: 2, wave: "pleat" }),
  table("LX-21", "Flute Sand", FL, [270, 360, 450], ["Matte · Skin", "Wood · Natural"], 0.38, 33,
    { end: 140, open: 140, ribs: 64, depth: 2.5, wave: "tooth", duty: 35 }, { end: 120, open: 85 }),
  table("LX-07", "Flare", FL, [190, 250, 310, 375], ["PLA+ · Outrageous Orange", "PLA+ · Apricot"], 0.56, 30,
    { end: 160, open: 160, ribs: 20, depth: 8, wave: "tooth", duty: 45 }, { end: 110, open: 65, footH: 6, footD: 130 }),
  table("LX-11", "Cog", FL, [220, 295, 370, 440], ["PLA+ · Terracotta", "PLA+ · Terracotta"], 0.5, 30,
    { end: 170, open: 170, ribs: 22, depth: 10, wave: "tooth", duty: 50 }, { end: 140, open: 60 }),
  table("LX-28", "Spool", FL, [170, 225, 280, 340], ["PLA+ · Rust Copper", "PLA+ · Rust Copper"], 0.42, 33,
    { end: 135, open: 135, ribs: 36, depth: 17.5, wave: "tooth", duty: 25 }, { end: 135, open: 135, ribs: 36, depth: 17.5, wave: "tooth", duty: 25, colH: 40, colD: 80, to: 58 }),
  table("LX-30", "Corolla", FL, [190, 250, 310, 375], ["PETG Translucent · Yellow", "PETG Translucent · Yellow"], 0.42, 33,
    { end: 150, open: 150, ribs: 48, depth: 12, wave: "tooth", duty: 30 }, { end: 92, open: 92, ribs: 36, depth: 8, wave: "tooth", duty: 30, colH: 12, colD: 70, to: 88 }),
  table("LX-44", "Chalice", FL, [165, 220, 275, 330], ["Matte · Navy", "Matte · Navy"], 0.42, 25,
    { end: 130, open: 130, ribs: 16, depth: 20, wave: "tooth", duty: 32 }, { end: 120, open: 70, ribs: 16, depth: 16, wave: "tooth", duty: 32, scale: true, colH: 25, colD: 70, to: 72 }),
  table("LX-47", "Hourglass", FL, [170, 230, 290, 345], ["Wood · Natural", "Wood · Natural"], 0.4, 30,
    { end: 125, open: 135, bulge: 22, shape: "round", ribs: 60, depth: 1.5, wave: "pleat" }, { end: 115, open: 90, bulge: 18, shape: "round", ribs: 60, depth: 1.5, wave: "pleat", colH: 14, colD: 90, to: 85 }),
  table("LX-27", "Lilac Column", FL, [250, 330, 410], ["Matte · Lilac", "Matte · Lilac"], 0.6, 20,
    { end: 220, open: 110 }, { end: 110, open: 110, ribs: 40, depth: 2.5, wave: "pleat", colH: 18, colD: 60, to: 90 }),
  table("LX-35", "Obsidian", FL, [270, 360, 450], ["Matte · Black", "Silk · Antique Gold"], 0.32, 15,
    { end: 150, open: 150 }, { end: 122, open: 122, ribs: 36, depth: 14, wave: "tooth", duty: 30, colH: 14, colD: 70, to: 85 }),
  table("LX-34", "Cobalt Tube", FL, [210, 280, 350, 420], ["PETG Translucent · Blue", "Matte · Moon Gray"], 0.54, 20,
    { end: 110, open: 110, ribs: 60, depth: 0.6 }, { end: 85, open: 85, ribs: 20, depth: 3, wave: "tooth", duty: 50, footH: 15, footD: 75, colH: 20, colD: 62, from: 12, to: 85 }),
  table("LX-29", "Crown Silver", FL, [200, 270, 340, 405], ["PETG Translucent · Arctic", "Silk · Silver"], 0.55, 30,
    { end: 150, open: 170, ribs: 28, depth: 5, wave: "pleat" }, { end: 80, open: 80, ribs: 24, depth: 3, wave: "tooth", duty: 50, footH: 12, footD: 85, from: 10 }),

  // 02 Pleats & cones
  table("LX-01", "Pagoda", PL, [265, 355, 445], ["Matte · Beige", "Matte · Beige"], 0.55, 30,
    { end: 280, open: 90, colH: 15, colD: 90, flare: 25 }, { end: 90, open: 90, tiers: 6, tdepth: 20, tshape: "saw" }),
  table("LX-25", "Origa Table", PL, [220, 290, 360, 435], ["PLA+ · Terracotta", "PLA+ · Terracotta"], 0.57, 30,
    { end: 210, open: 80, ribs: 32, depth: 6, wave: "pleat", scale: true }, { end: 70, open: 70, bulge: 35, at: 55, shape: "straight", ribs: 32, depth: 4, wave: "pleat", scale: true }),
  table("LX-40", "Parasol", PL, [220, 290, 360, 435], ["Matte · Beige", "Wood · Natural"], 0.48, 30,
    { end: 230, open: 70, ribs: 40, depth: 5, wave: "pleat", scale: true, colH: 12, colD: 72 }, { end: 100, open: 75, ribs: 60, depth: 0.8 }),
  table("LX-18", "Kirie Amber", PL, [200, 265, 330, 400], ["PETG Translucent · Orange", "Matte · Beige"], 0.6, 30,
    { end: 210, open: 110, ribs: 28, depth: 5, wave: "pleat", scale: true }, { end: 75, open: 100, footH: 6, footD: 130, neckH: 25, neckD: 45 }),
  table("LX-39", "Kirie Mist", PL, [165, 220, 275, 330], ["PETG Translucent · Arctic", "Matte · Moon Gray"], 0.55, 30,
    { end: 200, open: 84, ribs: 40, depth: 5, wave: "pleat", scale: true, colH: 15, colD: 84 }, { end: 100, open: 75, ribs: 32, depth: 2, wave: "pleat", footH: 8, footD: 150, neckH: 18, neckD: 55, from: 25 }),
  table("LX-24", "Prism Azure", PL, [195, 260, 325, 390], ["PETG Translucent · Blue", "Matte · Moon Gray"], 0.58, 30,
    { end: 230, open: 150, ribs: 40, depth: 5, wave: "pleat", scale: true }, { end: 40, open: 100, bulge: 32, at: 75, shape: "straight", ribs: 32, depth: 6, wave: "pleat", scale: true }),
  table("LX-19", "Plissé Rosa", PL, [170, 230, 290, 345], ["Matte · Sakura", "Matte · Sakura"], 0.55, 30,
    { end: 190, open: 110, ribs: 22, depth: 8, wave: "pleat", scale: true }, { end: 120, open: 60 }),
  table("LX-43", "Facet", PL, [190, 250, 310, 375], ["Silk · Silver", "PETG Translucent · Orange"], 0.52, 30,
    { end: 140, open: 140, ribs: 14, depth: 5, wave: "pleat" }, { end: 120, open: 80, ribs: 16, depth: 5, wave: "pleat", scale: true, footH: 4, footD: 110, from: 4 }),
  table("LX-59", "Saucer", PL, [165, 220, 275, 330], ["PETG Translucent · Orange", "Matte · White"], 0.51, 30,
    { end: 230, open: 140, ribs: 28, depth: 4 }, { end: 150, open: 175, footH: 45, footD: 55, neckH: 8, neckD: 250, colH: 30, colD: 85 }),
  table("LX-66", "Kite", PL, [165, 220, 275, 330], ["Matte · Ruby Red", "Matte · White"], 0.52, 30,
    { end: 170, open: 100, sides: 4, corner: 3, ribs: 32, depth: 1.2 }, { end: 80, open: 110, sides: 4, corner: 3, footH: 15, footD: 70 }),
  table("LX-14", "Halo Silver", PL, [195, 260, 325, 390], ["Silk · Silver", "Matte · White"], 0.62, 30,
    { end: 240, open: 110 }, { end: 60, open: 60, bulge: 55, shape: "round", ribs: 16, depth: 3, wave: "groove", duty: 12, footH: 12, footD: 60, from: 12, to: 90 }),
  table("LX-16", "Bloom Blue", PL, [165, 220, 275, 330], ["Matte · Ice Blue", "Matte · Navy"], 0.48, 30,
    { end: 200, open: 120 }, { end: 90, open: 70, bulge: 35, at: 45, shape: "round", ribs: 14, depth: 3, wave: "groove", duty: 12, to: 90 }),
  table("LX-26", "Bell Noir", PL, [190, 255, 320, 380], ["Silk · Antique Gold", "Matte · Black"], 0.63, 30,
    { end: 190, open: 120 }, { end: 90, open: 80, bulge: 25, shape: "round", ribs: 24, depth: 3, wave: "tooth", duty: 55, footH: 25, footD: 45, colH: 10, colD: 62, from: 18, to: 90 }),

  // 03 Glow orbs
  table("LX-12", "Vortex Azure", GL, [180, 240, 300, 360], ["PETG Translucent · Ice Blue", "Stone · White"], 0.5, 33,
    { end: 140, open: 140, bulge: 35, shape: "round", ribs: 16, depth: 3, twist: 120 }, { end: 100, open: 100, footH: 6, footD: 95 }),
  table("LX-15", "Vortex Ember", GL, [165, 220, 275, 330], ["PETG Translucent · Orange", "Matte · Black"], 0.45, 33,
    { end: 140, open: 135, bulge: 30, shape: "round", ribs: 16, depth: 3, twist: 120 }, { end: 80, open: 80 }),
  table("LX-63", "Helix Amber", GL, [230, 305, 380, 460], ["PETG Translucent · Orange", "Matte · Black"], 0.55, 33,
    { end: 170, open: 170, ribs: 24, depth: 2.5, twist: 90 }, { end: 110, open: 70 }),
  table("LX-61", "Helix Lime", GL, [165, 220, 275, 330], ["PETG Translucent · Green", "Matte · Black"], 0.5, 33,
    { end: 190, open: 190, ribs: 30, depth: 2.5, twist: 60 }, { end: 80, open: 80, footH: 25, footD: 110 }),
  table("LX-42", "Ice Orb", GL, [200, 270, 340, 405], ["PETG Translucent · Ice Blue", "Stone · White"], 0.45, 30,
    { end: 120, open: 130, bulge: 40, shape: "round", ribs: 48, depth: 1.2 }, { end: 60, open: 62, bulge: 30, shape: "round" }),
  table("LX-41", "Coral Orb", GL, [165, 220, 275, 330], ["PETG Translucent · Red", "Stone · White"], 0.5, 30,
    { end: 110, open: 110, bulge: 22, shape: "round", ribs: 32, depth: 1.5 }, { end: 40, open: 70, bulge: 35, at: 45, shape: "round", footH: 6, footD: 25 }),
  table("LX-46", "Cobalt Orb", GL, [165, 220, 275, 330], ["PETG Translucent · Blue", "Matte · Moon Gray"], 0.5, 30,
    { end: 160, open: 160, bulge: 15, shape: "round", ribs: 48, depth: 1.5 }, { end: 80, open: 70, bulge: 32, shape: "round", ribs: 28, depth: 1.5, wave: "groove", duty: 15, footH: 15, footD: 110, from: 15, to: 92 }),
  table("LX-54", "Bloom Azure", GL, [195, 260, 325, 390], ["PETG Translucent · Blue", "Matte · Moon Gray"], 0.45, 30,
    { end: 130, open: 110, bulge: 55, at: 40, ribs: 48, depth: 2 }, { end: 130, open: 70 }),
  table("LX-06", "Bulb Verde", GL, [210, 280, 350, 420], ["PETG Translucent · Green", "Stone · White"], 0.45, 33,
    { end: 120, open: 120, bulge: 25, shape: "round", ribs: 24, depth: 2, wave: "tooth", duty: 50 }, { end: 120, open: 120, relief: "bands", rcols: 4, rrows: 2, rdepth: -0.6 }),
  table("LX-08", "Lumen", GL, [220, 290, 360, 435], ["PETG Translucent · Arctic", "Matte · Black"], 0.3, 33,
    { end: 130, open: 120, bulge: 30, shape: "round", ribs: 40, depth: 1.2 }, { end: 140, open: 140 }),
  table("LX-20", "Ribb Aqua", GL, [180, 240, 300, 360], ["PETG Translucent · Ice Blue", "Matte · Black"], 0.4, 33,
    { end: 170, open: 170, ribs: 72, depth: 1 }, { end: 140, open: 85, footH: 10, footD: 190 }),
  table("LX-51", "Ripple Coral", GL, [180, 240, 300, 360], ["PETG Translucent · Red", "Matte · Black"], 0.55, 0,
    { end: 210, open: 210, ribs: 9, depth: 8, wave: "scallop" }, { end: 70, open: 70 }),

  // 04 Mushrooms & blooms
  table("LX-38", "Fungi Terra", MU, [170, 230, 290, 345], ["PLA+ · Terracotta", "PLA+ · Terracotta"], 0.55, 30,
    { end: 100, open: 100, bulge: 65, at: 0, shape: "round", ribs: 72, depth: 2 }, { end: 120, open: 80, ribs: 48, depth: 2, wave: "pleat" }),
  table("LX-32", "Fungi Sage", MU, [185, 245, 305, 370], ["Matte · Mint", "Matte · Mint"], 0.45, 30,
    { end: 170, open: 110, bulge: 25, at: 30, shape: "round", ribs: 16, depth: 5 }, { end: 90, open: 75, bulge: 25, shape: "round", ribs: 16, depth: 4, to: 90 }),
  table("LX-65", "Morel Mint", MU, [220, 295, 370, 440], ["Matte · Mint", "Matte · Mint"], 0.55, 30,
    { end: 72, open: 72, bulge: 74, at: 0, shape: "round", ribs: 60, depth: 1.5 }, { end: 75, open: 75, bulge: 6, ribs: 30, depth: 2, wave: "pleat", colH: 15, colD: 58, to: 88 }),
  table("LX-37", "Morel", MU, [200, 270, 340, 405], ["PETG Translucent · Orange", "Matte · Beige"], 0.5, 30,
    { end: 90, open: 90, bulge: 75, at: 0, shape: "round", ribs: 40, depth: 2 }, { end: 100, open: 75, ribs: 36, depth: 2, wave: "pleat", footH: 12, footD: 90, from: 10 }),
  table("LX-22", "Moss", MU, [195, 260, 325, 390], ["PLA+ · Army Green", "PLA+ · Army Green"], 0.62, 30,
    { end: 140, open: 140 }, { end: 85, open: 85, footH: 50, footD: 55, colH: 20, colD: 62 }),
  table("LX-53", "Gourd Silver", MU, [180, 240, 300, 360], ["Silk · Silver", "PLA+ · Outrageous Orange"], 0.48, 30,
    { end: 120, open: 90, bulge: 50, at: 45, shape: "round", ribs: 60, depth: 1.5, colH: 15, colD: 85 }, { end: 95, open: 95, footH: 10, footD: 110, neckH: 45, neckD: 40, ribs: 40, depth: 2, wave: "tooth", duty: 50, from: 50 }),

  // 05 Stacks & accordions
  table("LX-03", "Totem Trio", ST, [230, 310, 390, 465], ["PETG Translucent · Orange", "Wood · Natural"], 0.36, 0,
    { end: 150, open: 150, tiers: 4, tdepth: 18, ribs: 16, depth: 2 }, {}, { baseStyle: 2, legs: 3, legSplay: 15, legD: 18, hubD: 100 }),
  table("LX-09", "Totem Mist", ST, [165, 220, 275, 330], ["PETG Translucent · Arctic", "Matte · Moon Gray"], 0.4, 30,
    { end: 140, open: 140, tiers: 4, tdepth: 15, ribs: 24, depth: 2 }, { end: 110, open: 70, ribs: 40, depth: 1.5, wave: "tooth", duty: 30 }),
  table("LX-52", "Cascade", ST, [165, 220, 275, 330], ["PLA+ · Rust Copper", "PLA+ · Rust Copper"], 0.42, 30,
    { end: 180, open: 180, ribs: 9, depth: 15, wave: "scallop" }, { end: 95, open: 95, ribs: 9, depth: 10, wave: "scallop" }),
  table("LX-48", "Accordion", ST, [165, 220, 275, 330], ["PETG Translucent · Green", "Matte · Moon Gray"], 0.42, 30,
    { end: 150, open: 150, tiers: 3, tdepth: 22, tshape: "zigzag", ribs: 40, depth: 3, wave: "pleat" }, { end: 120, open: 75 }),
  table("LX-49", "Accordion Amber", ST, [165, 220, 275, 330], ["PETG Translucent · Yellow", "Matte · Beige"], 0.45, 30,
    { end: 150, open: 150, tiers: 3, tdepth: 20, tshape: "zigzag", ribs: 40, depth: 3, wave: "pleat" }, { end: 120, open: 80, footH: 8, footD: 200 }),
  table("LX-05", "Lantern Cube", ST, [190, 250, 310, 375], ["PETG Translucent · Yellow", "Matte · Beige"], 0.38, 33,
    { end: 130, open: 130, sides: 4, corner: 3, ribs: 40, depth: 1 }, { end: 115, open: 115, sides: 4, corner: 10 }),
  table("LX-57", "Strata Cube", ST, [220, 290, 360, 435], ["PETG Translucent · Orange", "Matte · White"], 0.45, 30,
    { end: 160, open: 160, sides: 4, corner: 2, relief: "bands", rcols: 4, rrows: 12, rdepth: 1.5 }, { end: 125, open: 125, sides: 4, corner: 8, colH: 25, colD: 60 }),
  table("LX-62", "Quill Noir", ST, [195, 260, 325, 390], ["Matte · Black", "Matte · Black"], 0.45, 20,
    { end: 230, open: 80, relief: "studs", rcols: 48, rrows: 10, rdepth: 2, from: 3, to: 97 }, { end: 80, open: 115, colH: 50, colD: 58 }),

  // 06 Lattice & pattern
  table("LX-23", "Rhombo", LA, [235, 315, 395, 470], ["PETG Translucent · Arctic", "Stone · White"], 0.6, 30,
    { end: 230, open: 230, relief: "diamonds", rcols: 12, rrows: 3, rdepth: 2 }, { end: 120, open: 120, colH: 20, colD: 80 }),
  table("LX-56", "Lattice", LA, [180, 240, 300, 360], ["PETG Translucent · Arctic", "Stone · White"], 0.32, 33,
    { end: 120, open: 120, bulge: 15, shape: "round", relief: "diamonds", rcols: 10, rrows: 5, rdepth: 1.5 }, { end: 110, open: 110 }),
  table("LX-55", "Rhombo Amber", LA, [165, 220, 275, 330], ["PETG Translucent · Orange", "PLA+ · Terracotta"], 0.38, 33,
    { end: 110, open: 110, bulge: 15, shape: "round", relief: "diamonds", rcols: 8, rrows: 4, rdepth: 2.5 }, { end: 70, open: 70 }),
  table("LX-68", "Frost Tube", LA, [165, 220, 275, 330], ["PETG Translucent · Arctic", "Matte · White"], 0.5, 33,
    { end: 120, open: 120 }, { end: 115, open: 115, footH: 8, footD: 105, relief: "scales", rcols: 20, rrows: 9, rdepth: 1.5, from: 18 }),
  table("LX-70", "Amphora", LA, [170, 230, 290, 345], ["PETG Translucent · Yellow", "Wood · Natural"], 0.36, 33,
    { end: 150, open: 120, bulge: 25, at: 45, shape: "round" }, { end: 130, open: 130, relief: "scales", rcols: 40, rrows: 10, rdepth: 1 }),

  // 07 Pendants (z = 0 is the top, where the spider and cord are)
  pendant("LX-13", "Luna", [205, 275, 345, 410], "Matte · White", { end: 90, open: 150, bulge: 85, shape: "round", ribs: 20, depth: 4, wave: "groove", duty: 8 }),
  pendant("LX-45", "Luna Terra", [185, 245, 305, 370], "PLA+ · Terracotta", { end: 90, open: 170, bulge: 75, at: 45, shape: "round", ribs: 48, depth: 2.5, wave: "tooth", duty: 50 }),
  pendant("LX-17", "Origa", [160, 210, 260, 315], "PLA+ · Terracotta", { end: 100, open: 200, bulge: 20, at: 70, shape: "straight", ribs: 22, depth: 12, wave: "pleat", scale: true }),
  pendant("LX-58", "Chevron", [200, 270, 340, 405], "Matte · Beige", { end: 170, open: 170, sides: 4, corner: 2, relief: "chevron", rcols: 8, rrows: 9, rdepth: 4 }),
  pendant("LX-72", "Spira", [165, 220, 275, 330], "Wood · Natural", { end: 110, open: 200, bulge: 30, at: 75, shape: "straight", footH: 30, footD: 100, ribs: 48, depth: 3, wave: "pleat", twist: 40, from: 15 }),
  pendant("LX-69", "Scala", [245, 325, 405], "PLA+ · Terracotta", { end: 210, open: 210, colH: 6, colD: 220, relief: "scales", rcols: 18, rrows: 14, rdepth: 3, to: 96 }),
  pendant("LX-31", "Colonna Pendant", [280, 375, 470], "PLA+ · Teal Blue", { end: 180, open: 180, ribs: 28, depth: 8, wave: "tooth", duty: 45 }),
  pendant("LX-50", "Strata", [210, 280, 350, 420], "PLA+ · Teal Blue", { end: 120, open: 150, tiers: 3, tdepth: 25, tshape: "zigzag", ribs: 60, depth: 3, wave: "pleat" }),
  pendant("LX-60", "Plisse", [155, 205, 255, 310], "PLA+ · Teal Blue", { end: 90, open: 280, ribs: 28, depth: 7, wave: "pleat", scale: true }),
  pendant("LX-36", "Corona", [135, 180, 225, 270], "Matte · Ruby Red", { end: 110, open: 300, bulge: -20, shape: "straight", footH: 30, footD: 110, ribs: 40, depth: 6, wave: "pleat", scale: true }, 0.6),
  pendant("LX-33", "Dome Sol", [170, 230, 290, 345], "Matte · Sunshine", { end: 110, open: 110, bulge: 65, at: 100, shape: "round", footH: 45, footD: 110, ribs: 72, depth: 1.5 }),
  pendant("LX-64", "Bell", [175, 235, 295, 350], "PLA+ · Apricot", { end: 90, open: 90, bulge: 70, at: 100, ribs: 60, depth: 2, wave: "pleat" }),
  pendant("LX-71", "Dome Lime", [160, 210, 260, 315], "PLA+ · Grass Green", { end: 75, open: 75, bulge: 95, at: 100, ribs: 24, depth: 4 }),
  pendant("LX-10", "Gear", [205, 275, 345, 410], "PLA+ · Outrageous Orange", { end: 170, open: 170, ribs: 16, depth: 10, wave: "tooth", duty: 45 }),
  pendant("LX-67", "Facet Noir", [170, 230, 290, 345], "Matte · Black", { end: 110, open: 200, bulge: 40, at: 70, shape: "straight", footH: 20, footD: 80, ribs: 12, depth: 12, wave: "pleat", scale: true, from: 8 }),
].sort((a, b) => a.code.localeCompare(b.code));

export const FAMILIES = [FL, PL, GL, MU, ST, LA, "Pendants"];

// Mount-critical sizes stay put when a design is scaled: they follow the hardware, not the look.
const FIXED = new Set(["topPlate", "baseWall", "shadeWall", "legD", "hubH", "baseRecess", "canopyD", "canopyH", "canopyWall", "canopyPlate", "screwSpacing", "screwD", "drop"]);

// Openings that hold the holder or spider don't shrink below their M size: the hardware stays the same size.
const HOLDS = new Set(["shadeEndD", "shadeFootD", "baseTopD", "baseCollarD", "hubD"]);

/** Lamp type and full params for a design at a catalogue size: every length scales with the height. */
export function designParams(d: Design, size: Size): { typeId: string; params: Params } {
  const typeId = d.kind === "Table" ? "table-lamp" : "hanging-lamp", t = lampById(typeId);
  const k = (d.heights[size] ?? d.heights.M!) / d.heights.M!;
  const p: Params = { ...defaults(t), ...d.params };
  for (const q of t.params) if (q.unit === "mm" && !FIXED.has(q.key) && p[q.key] !== undefined) p[q.key] = Math.min(q.max, Math.max(q.min, HOLDS.has(q.key) && k < 1 ? p[q.key] : Math.round(p[q.key] * k * 10) / 10));
  return { typeId, params: p };
}
