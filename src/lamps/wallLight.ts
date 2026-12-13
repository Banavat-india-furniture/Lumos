import { makeCylinder, type Shape3D } from "replicad";
import { applyFit, BOSS_R, fit, fitHeight } from "../hardware/features";
import { clearance, csHole, sleeveWall } from "../shapes/joint";
import { revolveRZ } from "../shapes/solids";
import { boxScrews, wallBoxParams } from "./common";
import type { LampType, Params, Vec3 } from "./types";

const LIP_H = 8, FLANGE = 2, PILOT = 2.5, SCREW = 3; // cover screws: M3 self-tapping into the lip
const lipZ = (p: Params) => p.rimH - LIP_H / 2; // screw height in the body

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
    const minDepth = LIP_H + t + 3 + (rimW - wb);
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
      ? [[0, 0], [R, 0], [R, p.rimH], [R - rimW, p.rimH], [R - rimW, zA], [R - wb, zA - (rimW - wb)], [R - wb, t], [0, t]]
      : [[0, 0], [R, 0], [R, p.rimH], [R - wb, p.rimH], [R - wb, t], [0, t]]);
    body = applyFit(body, { add: f.add?.rotate(turn, [0, 0, 0], [0, 0, 1]), cut: f.cut?.rotate(turn, [0, 0, 0], [0, 0, 1]), radius: f.radius });
    for (const [x, y] of boxScrews(p)) body = body.cut(csHole(x, y, p.boxScrewD, t, ctx));
    for (const s of [-1, 1]) body = body.cut(makeCylinder((SCREW + c) / 2, rimW + 2, [s > 0 ? R - rimW - 1 : -R - 1, 0, lipZ(p)], [1, 0, 0]));
    if (p.outdoor) {
      const rm = R - rimW / 2, depth = 0.75 * p.cord; // ~25 % squeeze on the O-ring
      body = body.cut(makeCylinder(rm + groove / 2, depth + 1, [0, 0, p.rimH - depth]).cut(makeCylinder(rm - groove / 2, depth + 3, [0, 0, p.rimH - depth - 1])));
      body = body.cut(makeCylinder(2 + c / 2, wb + 2, [0, -R - 1, t + 2.5], [0, 1, 0])); // drain at the lowest point
    }

    // Cover, printed front-down: front at z = 0, flange on the rim at z = coverH, lip above it.
    const H = p.coverH, w = p.coverWall, lo = R - rimW - clearance(ctx), li = lo - sleeveWall(ctx);
    if (H < w + FLANGE + 2) throw new Error(`Cover depth must be at least ${Math.ceil(w + FLANGE + 2)} mm`);
    const N = 32, outer: [number, number][] = [], inner: [number, number][] = [];
    if (p.coverStyle === 0) {
      // k = 1 is pulled onto the tip plane: a small flat disc there meshes cleanly (a slanted segment into the axis does not) and helps bed contact.
      for (let k = 0; k <= N; k++) { const a = (k / N) * (Math.PI / 2); outer.push([R * Math.sin(a), k === 1 ? 0 : H * (1 - Math.cos(a))]); }
      const aEnd = Math.acos(Math.min(1, FLANGE / (H - w)));
      for (let k = N; k >= 0; k--) { const a = (k / N) * aEnd; inner.push([(R - w) * Math.sin(a), k === 1 ? w : H - (H - w) * Math.cos(a)]); }
    } else {
      outer.push([0, 0], [R, 0], [R, H]);
      inner.push([R - w, H - FLANGE], [R - w, w], [0, w]);
    }
    let cover = revolveRZ([...outer, [lo, H], [lo, H + LIP_H], [li, H + LIP_H], [li, H - FLANGE], ...inner.slice(inner[0][0] === li ? 1 : 0)]);
    for (const s of [-1, 1]) cover = cover.cut(makeCylinder((PILOT + c) / 2, lo - li + 2, [s > 0 ? li - 1 : -lo - 1, 0, H + LIP_H / 2], [1, 0, 0]));

    const Z0 = R + 10, rot: Vec3 = [90, 0, 0];
    return [
      { name: "body", shape: body, pose: { at: [0, 0, Z0], rot } },
      { name: "cover", shape: cover, pose: { at: [0, -p.rimH - H, Z0], rot: [-90, 0, 0] } },
    ];
  },
  assembly: (p) => { const z = p.bodyD / 2 + 10; return { seat: [0, -p.plateT, z], dir: [0, -1, 0], wire: [[0, -p.plateT, z], [0, 5, z]] }; },
  size: (p, ctx) => ({ body: [p.bodyD, p.bodyD, Math.max(p.rimH, p.plateT + fitHeight(ctx))], cover: [p.bodyD, p.bodyD, p.coverH + LIP_H] }),
};
