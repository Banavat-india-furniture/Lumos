import { draw, makeCylinder, makeBaseBox, getOC, Face, assembleWire, makeSolid, type Shape3D } from "replicad";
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

/** Exact outer form of a decorative shade, for STEP export (solid; shell it in CAD if needed). */
export function shadeLoft(p: ShadeParams): Shape3D {
  const oc = getOC(), R = shadeRadius(p);
  const ledges = p.footH || p.neckH || p.collarH || p.tiers;
  const n = Math.min(120, Math.max(16, Math.round(p.height / (ledges ? 3 : 8)), (p.tiers ?? 0) * 8)), pts = Math.min(360, Math.max(48, p.ribs * ((p.wave ?? 0) > 0 ? 10 : 6), (p.sides ?? 0) * 12));
  // One cubic surface interpolated through the (θ, z) grid, periodic in θ. Lofting fitted rings instead
  // crashed OCC (16 ribs, Ø140), took up to 17 min (square teeth) or wrote 70 MB files.
  const grid = new oc.NCollection_Array2_gp_Pnt(1, pts, 1, n + 1);
  for (let i = 0; i < pts; i++)
    for (let k = 0; k <= n; k++) {
      const th = (2 * Math.PI * i) / pts, z = (p.height * k) / n, r = R(th, z);
      const q = new oc.gp_Pnt(r * Math.cos(th), r * Math.sin(th), z);
      grid.SetValue(i + 1, k + 1, q);
      q.delete();
    }
  const fit = new oc.GeomAPI_PointsToBSplineSurface();
  fit.Interpolate(grid, true);
  grid.delete();
  if (!fit.IsDone()) throw new Error("STEP surface fit failed");
  const side = new Face(new oc.BRepBuilderAPI_MakeFace(fit.Surface(), 1e-6).Face());
  fit.delete();
  // Caps: the two boundary loops (the seam edge runs up z), each on its plane.
  const caps = side.edges
    .filter((e) => Math.abs(e.startPoint.z - e.endPoint.z) < 1e-6)
    .map((e) => {
      const f = new oc.BRepBuilderAPI_MakeFace(new oc.gp_Pln(new oc.gp_Pnt(0, 0, e.startPoint.z), new oc.gp_Dir(0, 0, 1)), assembleWire([e]).wrapped, true);
      if (!f.IsDone()) throw new Error("STEP cap failed");
      return new Face(f.Face());
    });
  return makeSolid([side, ...caps]) as Shape3D;
}
