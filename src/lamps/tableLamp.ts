import { makeCylinder, type Shape3D } from "replicad";
import { applyFit, fit, fitHeight } from "../hardware/features";
import { innerRadius, shadeMesh, shadeRadius, type ShadeParams } from "../shapes/shade";
import { hollowBody, revolveRZ, shadeLoft } from "../shapes/solids";
import { clearance, sleeveWall } from "../shapes/joint";
import { baseFormOf, baseFormParams, bulbWarnings, makeSpider, shadeOf, shadeParams, spiderRingR, SPIDER_H } from "./common";
import type { LampType, Params, Pose, Vec3 } from "./types";
import type { FitCtx } from "../hardware/library";

// Where the spider sits above the base: the shade ring is near the top of the holder body.
const recess = (p: Params) => (p.baseStyle === 1 && (p.baseRecess ?? 0) > p.topPlate ? p.baseRecess : 0);
const spiderZ = (p: Params, ctx: FitCtx) => p.baseH - recess(p) + ctx.holder.dims.length * 0.6;

const PLUG_L = 12; // how far the formed base's mount insert drops into the shell
const NOTCH = { w: 12, h: 10 }; // cable arch in the shell's bottom edge
const SOCKET_L = 15; // tripod leg socket depth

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
  const rs = hubR - sockR - 3, hubZ0 = p.baseH - p.hubH;
  const L = hubZ0 / Math.cos(a) + SOCKET_L;
  return { a, hubR, legR, sockR, rs, hubZ0, L };
}

export const tableLamp: LampType = {
  id: "table-lamp",
  label: "Table lamp",
  params: [
    { group: "Base", key: "baseStyle", label: "Base style", min: 0, max: 2, step: 1, default: 0, options: ["Plain", "Formed shell", "Tripod"],
      hints: ["Exact CAD body; the holder fits straight into its top plate.", "Decorative printed shell; an exact mount insert drops into its top.", "Hub with 3 or 4 legs: printed, or wooden dowels in sockets."] },
    { group: "Base", key: "baseH", label: "Height", min: 40, max: 400, step: 1, default: 120, unit: "mm" },
    { group: "Base", key: "baseBottomD", label: "Bottom Ø", min: 30, max: 300, step: 1, default: 130, unit: "mm", show: (p) => !tripod(p) },
    { group: "Base", key: "baseTopD", label: "Top Ø", min: 30, max: 300, step: 1, default: 80, unit: "mm", show: (p) => !tripod(p) },
    { group: "Base", key: "baseWall", label: "Wall", min: 1.2, max: 8, step: 0.1, default: 2.4, unit: "mm", show: (p) => !tripod(p) },
    { group: "Base", key: "topPlate", label: "Top plate", min: 3, max: 10, step: 0.1, default: 5, unit: "mm" },
    { group: "Base", key: "baseRecess", label: "Holder sunk into the base (shade sits lower)", min: 0, max: 80, step: 0.5, default: 0, unit: "mm", show: formed },
    { group: "Base", key: "legs", label: "Legs", min: 3, max: 4, step: 1, default: 3, show: tripod },
    { group: "Base", key: "legSplay", label: "Leg splay", min: 0, max: 30, step: 0.5, default: 12, unit: "°", show: tripod },
    { group: "Base", key: "legD", label: "Leg Ø (dowel: measure yours)", min: 8, max: 40, step: 0.1, default: 18, unit: "mm", show: tripod },
    { group: "Base", key: "legKind", label: "Legs are", min: 0, max: 1, step: 1, default: 0, options: ["Printed", "Wooden dowels"],
      hints: ["Legs print as separate parts and push into the hub sockets.", "Only the hub prints; cut dowels to the length shown under Checks."], show: tripod },
    { group: "Base", key: "hubD", label: "Hub Ø", min: 40, max: 250, step: 1, default: 100, unit: "mm", show: tripod },
    { group: "Base", key: "hubH", label: "Hub height", min: 18, max: 60, step: 0.5, default: 26, unit: "mm", show: tripod },
    ...baseFormParams(formed),
    ...shadeParams,
  ],
  build: (p, ctx) => {
    const f = fit(ctx, p.topPlate);
    const spider = { name: "spider", shape: makeSpider(p, ctx), pose: { at: [0, 0, spiderZ(p, ctx)] } as Pose };
    if (formed(p)) {
      const { plugR, flangeR, shellH } = insertDims(p, ctx), w = sleeveWall(ctx), T = p.topPlate, rc = recess(p);
      if (f.radius > plugR - w - 1) throw new Error(`${ctx.holder.label} mount needs the base's top opening Ø at least ${Math.ceil(2 * (f.radius + w + 1 + clearance(ctx) + p.baseWall))} mm`);
      if (rc && plugR - w < ctx.holder.dims.body / 2 + 1) throw new Error(`A sunk ${ctx.holder.label} needs the base's top opening Ø at least ${Math.ceil(ctx.holder.dims.body + 2 * (w + 1 + clearance(ctx) + p.baseWall))} mm`);
      // Local frame: shell rim at z = 0. Flange rests on the rim; a tube drops into the shell; the mount plate is at the tube top (flush) or sunk by `rc`.
      const L = Math.max(PLUG_L, rc), a = plugR - w;
      const outline: [number, number][] = rc
        ? [[a, -L], [plugR, -L], [plugR, 0], [flangeR, 0], [flangeR, T], [a, T], [a, T - rc], [0, T - rc], [0, -rc], [a, -rc]]
        : [[a, -L], [plugR, -L], [plugR, 0], [flangeR, 0], [flangeR, T], [0, T], [0, 0], [a, 0]];
      const insert = applyFit(revolveRZ(outline), f, [0, 0, rc ? -rc : 0]).translate([0, 0, L]);
      return [{ name: "insert", shape: insert, pose: { at: [0, 0, shellH - L] } }, spider];
    }
    if (tripod(p)) {
      const g = tripodGeom(p, ctx);
      if (f.radius > g.rs - g.sockR - 2) throw new Error(`${ctx.holder.label} mount needs a hub Ø of at least ${Math.ceil(2 * (f.radius + 2 * g.sockR + 5))} mm`);
      if (p.hubH < SOCKET_L + p.topPlate + 1) throw new Error(`Hub is too low for the leg sockets: hub height at least ${Math.ceil(SOCKET_L + p.topPlate + 1)} mm`);
      if (g.hubZ0 < 20) throw new Error("Base is too low for its hub: height at least hub height + 20 mm");
      let hub: Shape3D = applyFit(makeCylinder(g.hubR, p.hubH), f, [0, 0, p.hubH - p.topPlate]);
      hub = hub.cut(makeCylinder((ctx.holder.dims.cable + ctx.printer.holeComp) / 2, p.hubH, [0, 0, -1]));
      const dir: [number, number, number] = [-Math.sin(g.a), 0, Math.cos(g.a)];
      for (let i = 0; i < p.legs; i++) {
        const sock = makeCylinder(g.sockR, SOCKET_L + 2, [g.rs - dir[0] * 2, 0, -2], dir).rotate((360 * i) / p.legs, [0, 0, 0], [0, 0, 1]);
        hub = hub.cut(sock);
      }
      const parts = [{ name: "hub", shape: hub, pose: { at: [0, 0, g.hubZ0] } as Pose }, spider];
      if (!p.legKind)
        for (let i = 0; i < p.legs; i++) {
          const phi = (2 * Math.PI * i) / p.legs, S = [g.rs * Math.cos(phi) - Math.sin(g.a) * SOCKET_L * Math.cos(phi), g.rs * Math.sin(phi) - Math.sin(g.a) * SOCKET_L * Math.sin(phi), g.hubZ0 + Math.cos(g.a) * SOCKET_L];
          const u = [-Math.sin(g.a) * Math.cos(phi), -Math.sin(g.a) * Math.sin(phi), Math.cos(g.a)];
          const leg = revolveRZ([[0, 0], [g.legR * 0.75, 0], [g.legR - 0.15, g.L - SOCKET_L], [g.legR - 0.15, g.L], [0, g.L]]); // tapered, slip-fit top
          parts.push({ name: `leg-${i + 1}`, shape: leg, pose: { at: [S[0] - g.L * u[0], S[1] - g.L * u[1], S[2] - g.L * u[2]], rot: legRot(phi, -g.a) } });
        }
      return parts;
    }
    const rb = p.baseBottomD / 2, rt = p.baseTopD / 2;
    if (f.radius > rt - p.baseWall - 1) throw new Error(`${ctx.holder.label} mount needs a base top Ø of at least ${Math.ceil(2 * (f.radius + p.baseWall + 1))} mm`);
    let base = applyFit(hollowBody(rb, rt, p.baseH, p.baseWall, p.topPlate), f, [0, 0, p.baseH - p.topPlate]);
    base = base.cut(makeCylinder(4 + ctx.printer.holeComp / 2, rb + 10, [0, 0, 3], [1, 0, 0])); // cable exit arch at the bottom edge
    return [{ name: "base", shape: base }, spider];
  },
  meshParts: (p, ctx) => [
    ...(formed(p) ? [{ name: "base", mesh: shadeMesh(shellOf(p), NOTCH) }] : []),
    { name: "shade", mesh: shadeMesh(shadeOf(p)), pose: { at: [0, 0, spiderZ(p, ctx)] } },
  ],
  stepFor: (name, p) => shadeLoft(name === "base" ? shellOf(p) : shadeOf(p)),
  size: (p, ctx): Record<string, Vec3> => {
    const r = spiderRingR(p, ctx), w = Math.max(p.baseBottomD, p.baseTopD), spider = [2 * r, 2 * r, SPIDER_H] as [number, number, number];
    if (formed(p)) { const { flangeR } = insertDims(p, ctx); return { insert: [2 * flangeR, 2 * flangeR, Math.max(PLUG_L, recess(p)) + p.topPlate + fitHeight(ctx)], spider }; }
    if (tripod(p)) return { hub: [p.hubD, p.hubD, p.hubH + fitHeight(ctx)], spider, ...(p.legKind ? {} : Object.fromEntries(Array.from({ length: p.legs }, (_, i) => [`leg-${i + 1}`, [p.legD, p.legD, tripodGeom(p, ctx).L] as Vec3]))) };
    return { base: [w, w, p.baseH + fitHeight(ctx)], spider };
  },
  warn: (p, ctx) => [...bulbWarnings(p, ctx), ...(tripod(p) && p.legKind ? [`Cut ${p.legs} dowels Ø${p.legD} mm to ${tripodGeom(p, ctx).L.toFixed(1)} mm (${SOCKET_L} mm goes into the hub).`] : [])],
};
