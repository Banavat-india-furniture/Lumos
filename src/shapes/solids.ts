import { draw, drawPointsInterpolation, makeCylinder, makeBaseBox, type Sketch, type Shape3D } from "replicad";
import { shadeRadius, type ShadeParams } from "./shade";

/** Revolve a closed (r, z) outline around the Z axis. */
export function revolveRZ(pts: [number, number][]): Shape3D {
  let pen = draw(pts[0]);
  for (const q of pts.slice(1)) pen = pen.lineTo(q);
  return pen.close().sketchOnPlane("XZ").revolve([0, 0, 1]) as Shape3D;
}

/** Hollow tapered body: open bottom, top plate of thickness `top`. z ∈ [0, h]. */
export const hollowBody = (rBottom: number, rTop: number, h: number, wall: number, top: number) =>
  revolveRZ([[rBottom - wall, 0], [rBottom, 0], [rTop, h], [0, h], [0, h - top], [rTop - wall, h - top]]);

/** Spider: hub (holder goes through) + 3 spokes + outer ring that sits inside the shade's edge. Ring z ∈ [0, h], hub and spokes z ∈ [0, hubH]. */
export function spider(hubR: number, ringR: number, h: number, hubH: number): Shape3D {
  const ring = makeCylinder(ringR, h).cut(makeCylinder(ringR - 3, h + 2, [0, 0, -1]));
  let s: Shape3D = ring.fuse(makeCylinder(hubR, hubH));
  for (const a of [0, 120, 240]) s = s.fuse(makeBaseBox(ringR - 1, 5, hubH).translate([(ringR - 1) / 2, 0, 0]).rotate(a, [0, 0, 0], [0, 0, 1]));
  return s;
}

/** Exact lofted outer form of a decorative shade, for STEP export (solid; shell it in CAD if needed). */
export function shadeLoft(p: ShadeParams): Shape3D {
  const R = shadeRadius(p);
  const ledges = p.footH || p.neckH || p.collarH || p.tiers;
  const round = !p.ribs && !p.sides; // plain round rings: smooth spline loft, as editable CAD
  const n = Math.min(100, Math.max(16, Math.round(p.height / (ledges ? 3 : 8)), (p.tiers ?? 0) * 8)), pts = round ? 48 : Math.min(360, Math.max(180, p.ribs * ((p.wave ?? 0) > 0 ? 10 : 6), (p.sides ?? 0) * 12));
  // Otherwise polygon rings + ruled loft: spline-fitting rib rings crashed OCC (16 ribs, Ø140) or took minutes (square teeth); facets are ≤ 0.03 mm off at 180+ points.
  const sk = Array.from({ length: n + 1 }, (_, k) => {
    const z = (p.height * k) / n;
    if (round) return drawPointsInterpolation(Array.from({ length: pts }, (_, i) => { const th = (2 * Math.PI * i) / pts; return [R(th, z) * Math.cos(th), R(th, z) * Math.sin(th)] as [number, number]; }), undefined, { closeShape: true }).sketchOnPlane("XY", z) as Sketch;
    let pen = draw([R(0, z), 0]);
    for (let i = 1; i < pts; i++) {
      const th = (2 * Math.PI * i) / pts;
      pen = pen.lineTo([R(th, z) * Math.cos(th), R(th, z) * Math.sin(th)]);
    }
    return pen.close().sketchOnPlane("XY", z) as Sketch;
  });
  return sk[0].loftWith(sk.slice(1), { ruled: !round }) as Shape3D;
}
