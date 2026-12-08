// Decorative shade surface as a pure function: r(θ, z). Meshed directly in JS (instant), lofted to B-rep only for STEP export.
export type ShadeParams = {
  height: number;
  bottomD: number;
  topD: number;
  bulge: number; // mm added to the radius at mid-height (negative = waist)
  ribs: number; // rib count, 0 = smooth
  ribDepth: number; // mm, peak-to-centre
  twist: number; // degrees the ribs turn from bottom to top
  style: number; // 0 = vase mode (closed solid for spiral printing), 1 = walled
  wall: number; // mm, walled style only
};

export type Mesh = { vertices: number[]; triangles: number[] };

export const shadeOptions = ["Vase mode (spiral print)", "Walled"];

export function shadeRadius(p: ShadeParams) {
  const rb = p.bottomD / 2, rt = p.topD / 2, tw = (p.twist * Math.PI) / 180;
  return (th: number, z: number) => {
    const u = z / p.height;
    const base = rb + (rt - rb) * u + p.bulge * Math.sin(Math.PI * u);
    return base + (p.ribs > 0 ? p.ribDepth * Math.cos(p.ribs * (th + tw * u)) : 0);
  };
}

/** Smallest radius at the bottom edge (spider ring must fit inside it). */
export const shadeBottomMinR = (p: ShadeParams) => p.bottomD / 2 - (p.ribs > 0 ? p.ribDepth : 0);

/** Throws a readable error for shapes that would fold through themselves. */
export function checkShade(p: ShadeParams) {
  const minBase = Math.min(p.bottomD, p.topD) / 2 + Math.min(0, p.bulge);
  const inner = p.style === 1 ? p.wall : 0;
  if (minBase - (p.ribs > 0 ? p.ribDepth : 0) - inner < 3) throw new Error("Shade ribs/waist are too deep for its diameter: reduce rib depth or bulge");
}

const resolution = (p: ShadeParams) => ({ nt: Math.min(720, Math.max(96, p.ribs * 12)), nz: Math.max(24, Math.min(240, Math.round(p.height / 1.5))) });

export function shadeMesh(p: ShadeParams): Mesh {
  checkShade(p);
  const R = shadeRadius(p);
  const { nt, nz } = resolution(p);
  const vertices: number[] = [];
  const triangles: number[] = [];
  const ring = (dr: number) => {
    const start = vertices.length / 3;
    for (let k = 0; k <= nz; k++) {
      const z = (p.height * k) / nz;
      for (let i = 0; i < nt; i++) {
        const th = (2 * Math.PI * i) / nt;
        const r = R(th, z) - dr;
        vertices.push(r * Math.cos(th), r * Math.sin(th), z);
      }
    }
    return start;
  };
  const at = (s: number, k: number, i: number) => s + k * nt + (i % nt);
  // Quad strip between rows; `out` picks winding so normals face away from the material.
  const surface = (s: number, out: boolean) => {
    for (let k = 0; k < nz; k++)
      for (let i = 0; i < nt; i++) {
        const a = at(s, k, i), b = at(s, k, i + 1), c = at(s, k + 1, i + 1), d = at(s, k + 1, i);
        if (out) triangles.push(a, b, c, a, c, d);
        else triangles.push(a, c, b, a, d, c);
      }
  };
  const outer = ring(0);
  surface(outer, true);
  if (p.style === 1) {
    const inner = ring(p.wall);
    surface(inner, false);
    for (let i = 0; i < nt; i++) {
      // bottom and top annuli join outer and inner rows
      triangles.push(at(outer, 0, i), at(inner, 0, i), at(inner, 0, i + 1), at(outer, 0, i), at(inner, 0, i + 1), at(outer, 0, i + 1));
      triangles.push(at(outer, nz, i), at(outer, nz, i + 1), at(inner, nz, i + 1), at(outer, nz, i), at(inner, nz, i + 1), at(inner, nz, i));
    }
  } else {
    const cap = (k: number, z: number, up: boolean) => {
      const c = vertices.length / 3;
      vertices.push(0, 0, z);
      for (let i = 0; i < nt; i++) up ? triangles.push(c, at(outer, k, i), at(outer, k, i + 1)) : triangles.push(c, at(outer, k, i + 1), at(outer, k, i));
    };
    cap(0, 0, false);
    cap(nz, p.height, true);
  }
  return { vertices, triangles };
}
