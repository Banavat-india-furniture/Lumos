import { makeCylinder, type Shape3D } from "replicad";
import { applyFit, BOSS_R, fit, fitHeight } from "../hardware/features";
import { clearance, csHole, sleeveWall, SLOPE, teardrop } from "../shapes/joint";
import { revolveRZ } from "../shapes/solids";
import { BOX_SLACK, boxScrews, wallBoxParams } from "./common";
import type { LampType, Params, Vec3 } from "./types";

const LIP_H = 8, FLANGE = 2, PILOT = 2.5, SCREW = 3; // cover screws: M3 self-tapping into the lip
const lipZ = (p: Params) => p.rimH - LIP_H / 2; // screw height in the body

/**
 * Cover outline (r, z), printed front-down, that never overhangs past 45°: the dome is a quarter ellipse (R × H) that
 * turns into a 45° cone where it gets flatter than that, ending in a flat front disc on the bed. The inside follows the
 * outside `w` in, and meets the lip (inner radius `li`, at `zl`) through a 45° chamfer instead of a flat ceiling.
 * Returns the outside from the front centre out to the rim, and the inside from the lip back to the centre.
 */
export function coverProfile(dome: boolean, R: number, H: number, w: number, li: number, zl: number): [[number, number][], [number, number][]] {
  const curve = (Rx: number, Hz: number, z0: number): [number, number][] => {
    if (!dome) return [[0, z0], [Rx, z0], [Rx, z0 + Hz]];
    const a0 = Math.atan(Rx / (Hz * SLOPE)), rf = Math.hypot(Rx, SLOPE * Hz) - SLOPE * Hz, pts: [number, number][] = [[0, z0], [rf, z0]];
    for (let k = 0; k <= 32; k++) { const a = a0 + (k / 32) * (Math.PI / 2 - a0); pts.push([Rx * Math.sin(a), z0 + Hz * (1 - Math.cos(a))]); }
    return pts;
  };
  const outer = curve(R, H, 0);
  // inside: same construction w in (its slopes match the outside, so the wall stays about w thick)
  const ins = curve(R - w, H - w, w).filter(([, z]) => z <= zl);
  const rAt = (z: number) => { for (let i = 1; i < ins.length; i++) if (ins[i][1] >= z) { const [r0, z0] = ins[i - 1], [r1, z1] = ins[i]; return z1 > z0 ? r0 + ((r1 - r0) * (z - z0)) / (z1 - z0) : r1; } return ins[ins.length - 1][0]; };
  // chamfer from the lip down-out at just under 45° until it meets the inside wall
  let zc = zl;
  for (let i = 0; i < 4; i++) zc = zl - Math.max(0, rAt(zc) - li) / SLOPE;
  if (zc < w + 0.5) throw new Error(`Cover depth must be at least ${Math.ceil(H + w + 0.5 - zc)} mm`);
  const inner: [number, number][] = [[li, zl], [rAt(zc), zc], ...ins.filter(([, z]) => z < zc).reverse()];
  return [outer, inner];
}

// Flush wall / outdoor light: a body cup screwed to the junction box with the holder facing out, and a
// diffuser cover whose lip slides into the rim. Outdoor: O-ring groove in the rim face + drain hole at the bottom.
// Print orientation for both: z = out from the wall; body +y = up once hung (drain side is −y).
export const wallLight: LampType = {
  id: "wall-light",
  label: "Side wall / outdoor light",
  params: [
    { group: "Body", key: "bodyD", label: "Ø", min: 80, max: 320, step: 1, default: 150, unit: "mm" },
    { group: "Body", key: "rimH", label: "Depth", min: 15, max: 120, step: 1, default: 40, unit: "mm" },
    { group: "Body", key: "bodyWall", label: "Wall", min: 1.6, max: 8, step: 0.1, default: 2.4, unit: "mm" },
    { group: "Body", key: "plateT", label: "Back plate", min: 3, max: 10, step: 0.1, default: 4, unit: "mm" },
    ...wallBoxParams,
    { group: "Cover", key: "coverStyle", label: "Shape", min: 0, max: 1, step: 1, default: 0, options: ["Dome", "Flat front"] },
    { group: "Cover", key: "coverH", label: "Depth", min: 10, max: 200, step: 1, default: 60, unit: "mm" },
    { group: "Cover", key: "coverWall", label: "Wall", min: 0.8, max: 4, step: 0.1, default: 1.2, unit: "mm" },
    { group: "Outdoor", key: "outdoor", label: "Use", min: 0, max: 1, step: 1, default: 0, options: ["Indoor", "Outdoor (sealed)"] },
    { group: "Outdoor", key: "cord", label: "O-ring cord Ø", min: 1, max: 4, step: 0.1, default: 2, unit: "mm" },
  ],
  build: (p, ctx) => {
    const R = p.bodyD / 2, wb = p.bodyWall, t = p.plateT, c = ctx.printer.holeComp;
    // Outdoor: the top of the rim is thickened (45° step, prints without support) so the O-ring groove fits.
    const groove = p.cord + 0.2 + c, rimW = p.outdoor ? Math.max(wb, groove + 1.6) : wb;
    const minDepth = LIP_H + t + 3 + (rimW - wb) / SLOPE;
    if (p.rimH < minDepth) throw new Error(`Body depth must be at least ${Math.ceil(minDepth)} mm`);
    const f = fit(ctx, t);
    if (f.radius > R - wb - 1) throw new Error(`Body Ø must be at least ${Math.ceil(2 * (f.radius + wb + 1))} mm for ${ctx.holder.label}`);
    // Screw bosses are turned 90° to the screw line; then only the centre bore can clash with the screws.
    const dm = ctx.holder.dims, turn = p.boxVertical ? 0 : 90;
    const core = ctx.mount === "bosses" ? ((dm.seat || dm.cable) + c) / 2 : f.radius;
    const bosses = ctx.mount === "bosses" ? Array.from({ length: dm.bossCount }, (_, i) => (2 * Math.PI * i) / dm.bossCount + (turn * Math.PI) / 180).map((a) => [(dm.boltCircle / 2) * Math.cos(a), (dm.boltCircle / 2) * Math.sin(a)]) : [];
    for (const [x, y] of boxScrews(p)) {
      const d = Math.hypot(x, y);
      if (core + p.boxScrewD / 2 + 0.5 > d) throw new Error(`Mount is too wide for the screw spacing: spacing at least ${Math.ceil(2 * (core + p.boxScrewD / 2 + 0.5))} mm`);
      if (bosses.some(([bx, by]) => Math.hypot(bx - x, by - y) < BOSS_R + p.boxScrewD / 2 + 0.5)) throw new Error(`Screw bosses sit too close to the junction-box screws`);
      if (d + p.boxScrewD + 1 > R - rimW) throw new Error(`Body Ø must be at least ${Math.ceil(2 * (d + p.boxScrewD + 1 + rimW))} mm for the screw spacing`);
    }

    const zA = p.rimH - LIP_H - 1;
    let body: Shape3D = revolveRZ(rimW > wb
      ? [[0, 0], [R, 0], [R, p.rimH], [R - rimW, p.rimH], [R - rimW, zA], [R - wb, zA - (rimW - wb) / SLOPE], [R - wb, t], [0, t]]
      : [[0, 0], [R, 0], [R, p.rimH], [R - wb, p.rimH], [R - wb, t], [0, t]]);
    body = applyFit(body, { add: f.add?.rotate(turn, [0, 0, 0], [0, 0, 1]), cut: f.cut?.rotate(turn, [0, 0, 0], [0, 0, 1]), radius: f.radius });
    for (const [x, y] of boxScrews(p)) body = body.cut(csHole(x, y, p.boxScrewD, t, ctx));
    for (const s of [-1, 1]) body = body.cut(teardrop((SCREW + c) / 2, rimW + 2).translate([s > 0 ? R - rimW - 1 : -R - 1, 0, lipZ(p)]));
    if (p.outdoor) {
      const rm = R - rimW / 2, depth = 0.75 * p.cord; // ~25 % squeeze on the O-ring
      body = body.cut(makeCylinder(rm + groove / 2, depth + 1, [0, 0, p.rimH - depth]).cut(makeCylinder(rm - groove / 2, depth + 3, [0, 0, p.rimH - depth - 1])));
      body = body.cut(teardrop(2 + c / 2, wb + 2).rotate(90, [0, 0, 0], [0, 0, 1]).translate([0, -R - 1, t + 2.5])); // drain at the lowest point
    }

    // Cover, printed front-down: front at z = 0, flange on the rim at z = coverH, lip above it.
    const H = p.coverH, w = p.coverWall, lo = R - rimW - clearance(ctx), li = lo - sleeveWall(ctx);
    if (H < w + FLANGE + 2) throw new Error(`Cover depth must be at least ${Math.ceil(w + FLANGE + 2)} mm`);
    const [outer, inner] = coverProfile(p.coverStyle === 0, R, H, w, li, H - FLANGE);
    let cover = revolveRZ([...outer, [lo, H], [lo, H + LIP_H], [li, H + LIP_H], ...inner]);
    for (const s of [-1, 1]) cover = cover.cut(teardrop((PILOT + c) / 2, lo - li + 2).translate([s > 0 ? li - 1 : -lo - 1, 0, H + LIP_H / 2]));

    const Z0 = R + 10, rot: Vec3 = [90, 0, 0];
    return [
      { name: "body", shape: body, pose: { at: [0, 0, Z0], rot } },
      { name: "cover", shape: cover, pose: { at: [0, -p.rimH - H, Z0], rot: [-90, 0, 0] } },
    ];
  },
  assembly: (p) => { const z = p.bodyD / 2 + 10; return { seat: [0, -p.plateT, z], dir: [0, -1, 0], wire: [[0, -p.plateT, z], [0, 5, z]], lead: BOX_SLACK }; },
  size: (p, ctx) => ({ body: [p.bodyD, p.bodyD, Math.max(p.rimH, p.plateT + fitHeight(ctx))], cover: [p.bodyD, p.bodyD, p.coverH + LIP_H] }),
};
