import { makeCylinder, type Shape3D } from "replicad";
import { applyFit, fit, fitHeight, fitHoleR } from "../hardware/features";
import { innerRadius, shadeMesh, shadeRadius, type ShadeParams } from "../shapes/shade";
import { hollowBody, revolveRZ, shadeLoft } from "../shapes/solids";
import { clearance, SLOPE, sleeveWall, teardrop } from "../shapes/joint";
import { baseFormOf, baseFormParams, bulbWarnings, floorWire, PLUG_LEAD, mountParts, mountSize, shadeParts, shadeParams, shadeStep } from "./common";
import type { LampType, Params, Part, Pose, Vec3 } from "./types";
import type { FitCtx } from "../hardware/library";

// Where the spider sits above the base: the shade ring is near the top of the holder body.
const recess = (p: Params) => (p.baseStyle === 1 && (p.baseRecess ?? 0) > p.topPlate ? p.baseRecess : 0);
const spiderZ = (p: Params, ctx: FitCtx) => p.baseH - recess(p) + ctx.holder.dims.length * 0.6;

const PLUG_L = 12; // how far the formed base's mount insert drops into the shell
const NOTCH = { w: 12, h: 10 }; // cable arch in the shell's bottom edge

const formed = (p: Params) => p.baseStyle === 1;
const tripod = (p: Params) => p.baseStyle === 2;

/** Formed base: decorative shell (mesh) under an exact mount insert whose plate tops the base at baseH. */
const shellOf = (p: Params): ShadeParams => ({ ...baseFormOf(p), height: p.baseH - p.topPlate });
function insertDims(p: Params, ctx: FitCtx) {
  const s = shellOf(p), R = shadeRadius(s), Ri = innerRadius(s, R);
  let rIn = Infinity, rOut = Infinity;
  for (let i = 0; i < 180; i++) {
    const th = (2 * Math.PI * i) / 180;
    rOut = Math.min(rOut, R(th, s.height));
    for (let z = Math.max(0, s.height - Math.max(PLUG_L, recess(p))); z <= s.height; z += 2) rIn = Math.min(rIn, Ri(th, z));
  }
  return { plugR: rIn - clearance(ctx), flangeR: rOut, shellH: s.height };
}

/** Euler XYZ (degrees) of Rz(φ)·Ry(β): a leg tilted by β in the plane at azimuth φ. */
function legRot(phi: number, beta: number): [number, number, number] {
  const cf = Math.cos(phi), sf = Math.sin(phi), cb = Math.cos(beta), sb = Math.sin(beta), deg = 180 / Math.PI;
  return [Math.atan2(-sf * sb, cb) * deg, Math.asin(cf * sb) * deg, Math.atan2(sf, cf * cb) * deg];
}
function tripodGeom(p: Params, ctx: FitCtx) {
  const a = (p.legSplay * Math.PI) / 180, hubR = p.hubD / 2, legR = p.legD / 2, sockR = legR + ctx.printer.holeComp / 2;
  // Leg sockets go right through the hub (a blind end would be a flat ceiling): leg tops finish flush with the hub top.
  const rs = hubR - sockR - 3, hubZ0 = p.baseH - p.hubH, sl = p.hubH / Math.cos(a);
  const L = hubZ0 / Math.cos(a) + sl;
  return { a, hubR, legR, sockR, rs, hubZ0, L, sl };
}

export const tableLamp: LampType = {
  id: "table-lamp",
  label: "Table lamp",
  params: [
    { group: "Base", key: "baseStyle", label: "Base style", min: 0, max: 2, step: 1, default: 0, options: ["Plain", "Formed shell", "Tripod"] },
    { group: "Base", key: "baseH", label: "Height", min: 40, max: 400, step: 1, default: 120, unit: "mm" },
    { group: "Base", key: "baseBottomD", label: "Bottom Ø", min: 30, max: 300, step: 1, default: 130, unit: "mm", show: (p) => !tripod(p) },
    { group: "Base", key: "baseTopD", label: "Top Ø", min: 30, max: 300, step: 1, default: 80, unit: "mm", show: (p) => !tripod(p) },
    { group: "Base", key: "baseWall", label: "Wall", min: 1.2, max: 8, step: 0.1, default: 2.4, unit: "mm", show: (p) => !tripod(p) },
    { group: "Base", key: "topPlate", label: "Top plate", min: 3, max: 10, step: 0.1, default: 5, unit: "mm" },
    { group: "Base", key: "baseRecess", label: "Holder sunk into base", min: 0, max: 80, step: 0.5, default: 0, unit: "mm", show: formed },
    { group: "Base", key: "legs", label: "Legs", min: 3, max: 4, step: 1, default: 3, show: tripod },
    { group: "Base", key: "legSplay", label: "Leg splay", min: 0, max: 30, step: 0.5, default: 12, unit: "°", show: tripod },
    { group: "Base", key: "legD", label: "Leg Ø", min: 8, max: 40, step: 0.1, default: 18, unit: "mm", show: tripod },
    { group: "Base", key: "legKind", label: "Legs are", min: 0, max: 1, step: 1, default: 0, options: ["Printed", "Wooden dowels"], show: tripod },
    { group: "Base", key: "hubD", label: "Hub Ø", min: 40, max: 250, step: 1, default: 105, unit: "mm", show: tripod },
    { group: "Base", key: "hubH", label: "Hub height", min: 18, max: 60, step: 0.5, default: 26, unit: "mm", show: tripod },
    ...baseFormParams(formed),
    ...shadeParams,
  ],
  build: (p, ctx) => {
    const f = fit(ctx, p.topPlate);
    const spider = mountParts(p, ctx, [0, 0, spiderZ(p, ctx)], false);
    if (formed(p)) {
      const { plugR, flangeR, shellH } = insertDims(p, ctx), w = sleeveWall(ctx), T = p.topPlate, rc = recess(p);
      if (f.radius > plugR - w - 1) throw new Error(`${ctx.holder.label} mount needs the base's top opening Ø at least ${Math.ceil(2 * (f.radius + w + 1 + clearance(ctx) + p.baseWall))} mm`);
      if (rc && plugR - w < ctx.holder.dims.body / 2 + 1) throw new Error(`A sunk ${ctx.holder.label} needs the base's top opening Ø at least ${Math.ceil(ctx.holder.dims.body + 2 * (w + 1 + clearance(ctx) + p.baseWall))} mm`);
      // Local frame: shell rim at z = 0. Flange rests on the rim; a tube drops into the shell; the mount plate is at the tube top (flush) or sunk by `rc`.
      const L = Math.max(PLUG_L, rc), a = plugR - w;
      // Under the mount plate: a cone from the mount hole out to the tube (prints without a flat ceiling), stopping at the tube's end.
      const hr = Math.min(fitHoleR(ctx), a), zb = rc ? -rc : 0, zc = zb - (a - hr) / SLOPE;
      const under: [number, number][] = zc >= -L ? [[0, zb], [hr, zb], [a, zc]] : [[0, zb], [hr, zb], [hr + (L + zb) * SLOPE, -L]];
      const outline: [number, number][] = rc
        ? [[a, -L], [plugR, -L], [plugR, 0], [flangeR, 0], [flangeR, T], [a, T], [a, T - rc], [0, T - rc], ...under]
        : [[a, -L], [plugR, -L], [plugR, 0], [flangeR, 0], [flangeR, T], [0, T], ...under];
      const insert = applyFit(revolveRZ(outline), f, [0, 0, rc ? -rc : 0]).translate([0, 0, L]);
      return [{ name: "insert", shape: insert, pose: { at: [0, 0, shellH - L] } }, ...spider];
    }
    if (tripod(p)) {
      const g = tripodGeom(p, ctx);
      const inset = p.hubH * Math.tan(g.a); // sockets lean in towards the top
      if (f.radius > g.rs - inset - g.sockR - 0.5) throw new Error(`${ctx.holder.label} mount needs a hub Ø of at least ${Math.ceil(2 * (f.radius + inset + 2 * g.sockR + 3.5))} mm`);
      if (g.hubZ0 < 20) throw new Error("Base is too low for its hub: height at least hub height + 20 mm");
      let hub: Shape3D = applyFit(makeCylinder(g.hubR, p.hubH), f, [0, 0, p.hubH - p.topPlate]);
      hub = hub.cut(makeCylinder((ctx.holder.dims.cable + ctx.printer.holeComp) / 2, p.hubH, [0, 0, -1]));
      const dir: [number, number, number] = [-Math.sin(g.a), 0, Math.cos(g.a)];
      for (let i = 0; i < p.legs; i++) {
        const sock = makeCylinder(g.sockR, g.sl + 4, [g.rs - dir[0] * 2, 0, -2], dir).rotate((360 * i) / p.legs, [0, 0, 0], [0, 0, 1]);
        hub = hub.cut(sock);
      }
      const parts: Part[] = [{ name: "hub", shape: hub, pose: { at: [0, 0, g.hubZ0] } as Pose }, ...spider];
      if (!p.legKind)
        for (let i = 0; i < p.legs; i++) {
          const phi = (2 * Math.PI * i) / p.legs, S = [g.rs * Math.cos(phi) - Math.sin(g.a) * g.sl * Math.cos(phi), g.rs * Math.sin(phi) - Math.sin(g.a) * g.sl * Math.sin(phi), g.hubZ0 + Math.cos(g.a) * g.sl];
          const u = [-Math.sin(g.a) * Math.cos(phi), -Math.sin(g.a) * Math.sin(phi), Math.cos(g.a)];
          const leg = revolveRZ([[0, 0], [g.legR * 0.75, 0], [g.legR - 0.15, g.L - g.sl], [g.legR - 0.15, g.L], [0, g.L]]); // tapered, slip-fit top
          parts.push({ name: `leg-${i + 1}`, shape: leg, pose: { at: [S[0] - g.L * u[0], S[1] - g.L * u[1], S[2] - g.L * u[2]], rot: legRot(phi, -g.a) } });
        }
      return parts;
    }
    const rb = p.baseBottomD / 2, rt = p.baseTopD / 2;
    if (f.radius > rt - p.baseWall - 1) throw new Error(`${ctx.holder.label} mount needs a base top Ø of at least ${Math.ceil(2 * (f.radius + p.baseWall + 1))} mm`);
    let base = applyFit(hollowBody(rb, rt, p.baseH, p.baseWall, p.topPlate, fitHoleR(ctx)), f, [0, 0, p.baseH - p.topPlate]);
    base = base.cut(teardrop(4 + ctx.printer.holeComp / 2, rb + 10).translate([0, 0, 3])); // cable exit arch at the bottom edge
    return [{ name: "base", shape: base }, ...spider];
  },
  meshParts: (p, ctx) => [
    ...(formed(p) ? [{ name: "base", mesh: shadeMesh(shellOf(p), NOTCH) }] : []),
    ...shadeParts(p, ctx, [0, 0, spiderZ(p, ctx)], false),
  ],
  stepFor: (name, p, ctx) => (name === "base" ? shadeLoft(shellOf(p)) : shadeStep(name, p, ctx)),
  size: (p, ctx): Record<string, Vec3> => {
    const w = Math.max(p.baseBottomD, p.baseTopD), spider = mountSize(p, ctx);
    if (formed(p)) { const { flangeR } = insertDims(p, ctx); return { insert: [2 * flangeR, 2 * flangeR, Math.max(PLUG_L, recess(p)) + p.topPlate + fitHeight(ctx)], ...spider }; }
    if (tripod(p)) return { hub: [p.hubD, p.hubD, p.hubH + fitHeight(ctx)], ...spider, ...(p.legKind ? {} : Object.fromEntries(Array.from({ length: p.legs }, (_, i) => [`leg-${i + 1}`, [p.legD, p.legD, tripodGeom(p, ctx).L] as Vec3]))) };
    return { base: [w, w, p.baseH + fitHeight(ctx)], ...spider };
  },
  assembly: (p, ctx) => {
    const seat: Vec3 = [0, 0, p.baseH - recess(p)];
    return { seat, dir: [0, 0, 1], wire: floorWire(seat, tripod(p) ? p.hubD / 2 + p.baseH * Math.tan((p.legSplay * Math.PI) / 180) : Math.max(p.baseBottomD, p.baseTopD) / 2), lead: PLUG_LEAD };
  },
  warn: (p, ctx) => [...bulbWarnings(p, ctx), ...(tripod(p) && p.legKind ? [`Cut ${p.legs} dowels Ø${p.legD} mm to ${tripodGeom(p, ctx).L.toFixed(1)} mm (${tripodGeom(p, ctx).sl.toFixed(1)} mm goes through the hub).`] : [])],
};
