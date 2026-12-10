import { draw, makeCylinder, makeBaseBox, getOC, Face, assembleWire, makeSolid, type Shape3D } from "replicad";
import { shadeRadius, surfaceGrid, type ShadeParams } from "./shade";

/** Revolve a closed (r, z) outline around the Z axis. */
export function revolveRZ(pts: [number, number][]): Shape3D {
  let pen = draw(pts[0]);
  for (const q of pts.slice(1)) pen = pen.lineTo(q);
  return pen.close().sketchOnPlane("XZ").revolve([0, 0, 1]) as Shape3D;
}

/** Hollow tapered body: open bottom, top plate of thickness `top`. z ∈ [0, h]. */
export const hollowBody = (rBottom: number, rTop: number, h: number, wall: number, top: number) =>
  revolveRZ([[rBottom - wall, 0], [rBottom, 0], [rTop, h], [0, h], [0, h - top], [rTop - wall, h - top]]);

/** Spider: hub (holder goes through) + `arms` spokes + outer ring the shade's floor rests on. Ring z ∈ [0, h], hub and spokes z ∈ [0, hubH]. */
export function spider(hubR: number, ringR: number, h: number, hubH: number, arms = 3): Shape3D {
  const ring = makeCylinder(ringR, h).cut(makeCylinder(ringR - 3, h + 2, [0, 0, -1]));
  let s: Shape3D = ring.fuse(makeCylinder(hubR, hubH));
  for (let k = 0; k < arms; k++) { const a = (360 * k) / arms; s = s.fuse(makeBaseBox(ringR - 1, 5, hubH).translate([(ringR - 1) / 2, 0, 0]).rotate(a, [0, 0, 0], [0, 0, 1])); }
  return s;
}

/** Washer (z ∈ [0, t]) with `n` square posts 3 mm wide at radius `postR`, `postH` tall above it. */
export function postRing(outerR: number, t: number, n: number, postR: number, postH: number): Shape3D {
  let s: Shape3D = makeCylinder(outerR, t);
  for (let k = 0; k < n; k++) s = s.fuse(makeBaseBox(3, 3, postH).translate([postR, 0, t]).rotate((360 * k) / n, [0, 0, 0], [0, 0, 1]));
  return s;
}

/** Exact outer form of a decorative shade, for STEP export (solid; shell it in CAD if needed). `range` exports one height section, moved down to z = 0. */
export function shadeLoft(p: ShadeParams, range?: [number, number]): Shape3D {
  const R = shadeRadius(p);
  const { sharp, nt, zs } = surfaceGrid(p);
  if (!range) return loft(R, nt, zs, sharp);
  const [a, b] = range;
  return loft((th, z) => R(th, z + a), nt, [a, ...zs.filter((z) => z > a + 0.01 && z < b - 0.01), b].map((z) => z - a), sharp);
}

/** Solid through r = R(θ, z) on a (θ, z) grid, flat caps at the end rows. */
export function loft(R: (th: number, z: number) => number, pts: number, zs: number[], sharp: boolean): Shape3D {
  const oc = getOC(), n = zs.length - 1;
  // One surface through the (θ, z) grid, periodic in θ (see surfaceGrid). Lofting fitted rings instead
  // crashed OCC (16 ribs, Ø140), took up to 17 min (square teeth) or wrote 70 MB files.
  const grid = new oc.NCollection_Array2_gp_Pnt(1, pts, 1, n + 1);
  for (let i = 0; i < pts; i++)
    for (let k = 0; k <= n; k++) {
      const th = (2 * Math.PI * i) / pts, z = zs[k], r = R(th, z);
      const q = new oc.gp_Pnt(r * Math.cos(th), r * Math.sin(th), z);
      grid.SetValue(i + 1, k + 1, q);
      q.delete();
    }
  let surface;
  if (sharp) {
    // degree 1 both ways: periodic in θ (knots 0..pts, mult 1), clamped in z (knots = row heights, end mult 2)
    const uk = new oc.NCollection_Array1_double(1, pts + 1), um = new oc.NCollection_Array1_int(1, pts + 1);
    for (let i = 0; i <= pts; i++) { uk.SetValue(i + 1, i); um.SetValue(i + 1, 1); }
    const vk = new oc.NCollection_Array1_double(1, n + 1), vm = new oc.NCollection_Array1_int(1, n + 1);
    for (let k = 0; k <= n; k++) { vk.SetValue(k + 1, zs[k]); vm.SetValue(k + 1, k === 0 || k === n ? 2 : 1); }
    surface = new oc.Geom_BSplineSurface(grid, uk, vk, um, vm, 1, 1, true, false);
    [uk, um, vk, vm].forEach((a) => a.delete());
  } else {
    const fit = new oc.GeomAPI_PointsToBSplineSurface();
    fit.Interpolate(grid, true);
    if (!fit.IsDone()) throw new Error("STEP surface fit failed");
    surface = fit.Surface();
    fit.delete();
  }
  grid.delete();
  const side = new Face(new oc.BRepBuilderAPI_MakeFace(surface, 1e-6).Face());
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
